// orc model: is this .glb fit for a game, and what does it look like? Numbers and mistakes by counting (glb.mjs), eight
// views drawn by the engine itself, and the outline in black: a model that can't be told by its outline can't be read in
// a game either.
import fs from 'node:fs';
import path from 'node:path';
import { plainly } from './apart.mjs';
import { lookAt, measure, nearestOnly, reach, readGlb } from './glb.mjs';
import { CLI } from './browser.mjs';
import { HEIGHT, LENS, MOST_CLIPS, WIDTH, hold, raised, strips } from './clips.mjs';
import { atRest, moments, numbered } from './figure.mjs';
import { inLine } from './line.mjs';
import { move, remove } from './move.mjs';
import { feetSaid, movesCheck, paces } from './moves-check.mjs';
import { assemble } from './new.mjs';
import { png } from './png.mjs';
import { Instance } from '../web/game.js';
import { build, findGame, short } from './project.mjs';
import { noLink, options, stopped } from './say.mjs';
import { Stage } from './stage.mjs';
import { HOME, PARTS, wrong } from './tools.mjs';

/** The engine itself is broken: that says nothing about the model, for better or worse. */
const fault = (what) => Object.assign(stopped(what, 'This is a fault of the engine and not of the model. Bring its repository up to date.', 'the engine'), { engine: true });

export const help = `orc model FILE.glb [--clip NAME | --quick] [--out SHEET.png] [--json]
orc model --measure FILE.glb [FILE.glb ...] [--max-triangles N] [--json]      only the measures, of many at once, in a moment
  Measures a model and says what is wrong with it and what to do: size in metres, which way up and forward, triangles and
  their order, holes, thin faces, normals, colours, pictures and parts. Then one sheet shows it from eight sides, drawn by
  the engine, and its outline in black from four. Look at the sheet: front has to be the front.
  The front looks to -z, up is +y, one unit is a metre, and the kit moves whole files: a part that moves is a file of its
  own, with its origin at the joint. A golem or a robot is such files that hang on each other: engine/docs/looks.md.
  A file with bones is a figure: the kit gives it its size and turns it, so those rules don't hold for it. It says its
  clips, its joints and which way it seems to face, and the sheet shows it at rest, two metres long, its front to you.
  Of each clip it says how fast its feet go, in heights a second: with the pace that stands there they keep up with the
  ground, speed in metres a second, tall in metres, rough for a run. When a foot comes down, for the sound of a step. At
  which second it stands with all feet down, for stay, or which two to stand halfway between, for stay_between. And the
  uppermost joints that it moves, for play_on: what hangs on them moves along.
  LOOK at a clip says what one sees when it plays: feet that seem to slide or go into the ground, skin that is torn or folded, a round that jumps where
  it begins anew. That is reckoned from the file, at 60 moments a second; whether it moves well nobody has judged then.
  A second sheet shows up to eight clips at 12 moments from beginning to end, seen from its right, the second under each
  picture: for stay, and to see its feet. --clip NAME shows only that one, larger; --quick leaves this sheet out, for each
  picture takes a while.
  --measure builds nothing and draws nothing: size, triangles, holes and the like, for trying things out. Nobody has seen
  the model then, and the engine hasn't loaded it. A file with bones it can't measure: only the engine reads those.
  --max-triangles N  with --measure, fail a file that has more triangles than N. Exactly N passes. A file with bones is
                     not compared. --json has maxTriangles when the option is given.
  WRONG makes it fail. LOOK may be meant so.`;

// Where the eye is, seen from the model's middle. The front looks to -z, so the eye that sees it stands there.
const VIEWS = [
  ['front', [0, 0, -1]], ['its left', [-1, 0, 0]], ['back', [0, 0, 1]], ['its right', [1, 0, 0]],
  ['above', [0, 1, 0]], ['below', [0, -1, 0]], ['front, from its left above', [-1, 0.7, -1]], ['back, from its right above', [1, 0.7, 1]],
];
const OUTLINES = [0, 1, 4, 6];
const FRONTS = ['+z', '-z', '+x', '-x'];

/** The viewer for a model or for a figure, built once for each state of the engine. */
async function viewer(kind) {
  const home = path.join(HOME, 'viewer', kind), stage = path.join(home, 'new'), game = path.join(home, 'game');
  const web = path.join(process.env.ORC_REPO ? path.resolve(process.env.ORC_REPO) : path.join(CLI, '..'), 'kit/example/game/web.blood');
  remove(stage);
  fs.mkdirSync(stage, { recursive: true });
  try {
    assemble(path.join(CLI, 'viewer', kind), stage, 'viewer');
    fs.copyFileSync(web, path.join(stage, 'game/web.blood'));      // the same in every game
  } catch (e) { throw fault(`the engine is not complete: ${e.message}`); }
  // The files go over the old ones, so that Blood builds only what is new.
  for (const f of ['engine', 'game']) remove(path.join(game, f));
  fs.cpSync(stage, game, { recursive: true });
  const made = await build(game);
  if (!made.module) throw fault(`its viewer doesn't build: ${made.problems[0].where ?? ''} ${made.problems[0].what}`);
  return { game, bytes: made.bytes, module: made.module };
}

const back = (eye) => eye.map((x) => -x);
/** Metres from the middle of every picture to its upper edge: one for all, so that they can be compared. */
const tall = (flat) => Math.max(...VIEWS.map(([, eye]) => { const [x, y] = reach(flat, back(eye)); return Math.max(y, x * HEIGHT / WIDTH); })) * 1.15 || 1;

const outline = (flat, eye, half) => {
  // As wide as the picture, and twice as fine.
  const { size, mask } = lookAt(flat, back(eye), WIDTH * 2, half * WIDTH / HEIGHT), above = (WIDTH - HEIGHT) / 2;
  return png(WIDTH, HEIGHT, (x, y) => {
    const u = x * 2, v = (y + above) * 2;
    return 255 - Math.round((mask[v * size + u] + mask[v * size + u + 1] + mask[(v + 1) * size + u] + mask[(v + 1) * size + u + 1]) * 255 / 4);
  });
};

/** What the engine says about a figure: { card } with { tall, lowest, faces, resting, clips, joints, shapes }, and { found,
 *  scale, tall, feet }, the same measured at rest and how an actor stands there, and `moments(first, many)` of its clips. Or { no }, why
 *  it takes the file for none. */
function asFigure(module, file, whole) {
  const known = feetSaid(whole);
  const ask = (name, read) => { const i = new Instance(module), at = i.alloc(file.length); i.bytes(at, file.length).set(file); return read(i, name, at, file.length); };
  try {
    const card = JSON.parse(ask('orc_card', (i, name, ...a) => { const list = new Uint8Array(Uint32Array.from(known ?? []).buffer), at = i.alloc(Math.max(4, list.length)); i.bytes(at, list.length).set(list); return i.text(name, known ? 1 : 0, at, list.length / 4, ...a); }));
    if (known && !known.length) card.feetless = true;
    if (card.what) return { no: { where: 'the figure', what: card.what, fix: card.fix } };
    const rest = atRest(ask('orc_at_rest', (i, ...a) => Uint8Array.from(i.receive(...a))), card.faces);
    if (!rest) return { card, no: { where: 'the figure', what: 'at rest nothing of it has any size', fix: 'Look for a joint whose size is 0, and for a mesh without triangles.' } };
    const { scale, tall: high, feet, there } = rest;
    return { card, scale, tall: high, feet, found: measure(readGlb(rest.glb), whole), moments: (first, many) => moments(ask('orc_moments', (i, name, ...a) => Uint8Array.from(i.receive(name, first, many, ...a))), many, there) };
  } catch (e) { throw fault(`it can't read the figure: ${e.message}`); }
}

/** Eight pictures by the engine, or why there are none; and of a figure `clips`, one of them larger if it is `alone`. `name`: the file's. */
async function views({ game, bytes: wasm }, bytes, flat, { figure, clips, alone, name }) {
  const { lo, hi } = flat.box, half = tall(flat), stage = await Stage.open(game, wasm, { width: WIDTH, height: HEIGHT, level: figure ? 'low' : 'medium', files: figure ? { 'figure.glb': numbered(bytes) } : { 'model.glb': nearestOnly(bytes) } });
  try {
    const middle = lo.map((x, k) => (x + hi[k]) / 2), radius = Math.hypot(...lo.map((x, k) => hi[k] - x)) / 2, far = half / Math.tan(LENS / 2 * Math.PI / 180) + radius * 0.5, taken = [], unseen = [];
    let refused = null;
    const shoot = async (way) => {
      const long = Math.hypot(...way), eye = middle.map((x, k) => x + way[k] / long * far);
      // From straight above, up on the picture has to be some side: a hair's breadth off the vertical decides it.
      if (!way[0] && !way[2]) eye[2] += far * 0.0005 * way[1];
      const seen = await stage.do('look', eye, middle, LENS) && await stage.do('draw');
      if (seen?.problem) { refused = seen.problem; return null; }
      return seen ? stage.bare() : null;
    };
    const play = (...orders) => stage.do('start', { seed: '1', level: 1, orders });
    if (stage.stands && (!figure || await play(hold('size', figure.feet, [Math.max(0, FRONTS.indexOf(figure.card.faces)), 0], figure.tall)))) await stage.do('go', 1);
    for (const [label, way] of VIEWS) { const shot = await shoot(way); if (!shot) break; taken.push({ png: shot, label }); }
    // Once more without the model: what is the same then was never the model.
    if (taken.length === VIEWS.length && await play(hold('hide')) && await stage.do('go', 1)) {
      for (const [i, [label, way]] of VIEWS.entries()) { const shot = await shoot(way); if (!shot) break; if (await stage.differ(taken[i].png, shot) < 0.0005) unseen.push(label); }
    }
    let moved = [];
    if (!refused && taken.length === VIEWS.length && clips.length) ({ moved, refused } = await strips(stage, play, clips, alone));
    const own = await stage.problems(), broken = own[0];
    // Whether the file is refused, the engine says in a sentence. Everything else that goes wrong here is its own fault.
    if (broken) throw fault(`it can't draw the model: ${broken.where ? `${broken.where}: ` : ''}${broken.what.split('\n')[0]}`);
    if (refused) return { taken: [], moved: [], hints: [], problems: [{ where: 'the engine', what: refused.replaceAll('assets/figure.glb', name), fix: 'That is what the engine says when it loads the file. Export it so that it fits.' }] };
    const what = `nothing of it is to be seen from ${unseen.length === VIEWS.length ? 'any side' : unseen.map((v) => `"${v}"`).join(', ')}`, fix = 'The backs of faces aren\'t drawn. Look at the order of its triangles and its size, or give a sheet a second side.';
    return { taken, moved, problems: unseen.length === VIEWS.length ? [{ where: 'the views', what, fix }] : [], hints: unseen.length && unseen.length < VIEWS.length ? [{ where: 'the views', what, fix }] : [] };
  } finally { await stage.close(); }
}

/** A clip in one line. `goes`: heights a second; `lands`: the seconds at which a foot comes down; `stands`: the one at which all are down; `between`:
 *  two to stand halfway between, when there is none. All as text, and empty where the engine can't tell. */
export function clipLine({ name, seconds, goes, lands = [], stands, between = [], moves = [] }) {
  const short = (x) => String(Number(Number(x).toFixed(2))), whole = (x) => (/\./.test(short(x)) ? short(x) : `${short(x)}.0`);      // Blood wants 1.0 beside an f32
  const down = [...new Set(lands.map(short))], parts = [];
  // Slower than that nobody walks: it is a fall, or a blow with a foot that is set down.
  if (Number(goes) >= 0.1) parts.push(`its feet go ${short(goes)} heights a second, ${short(Number(goes) * 1.8)} m/s when 1.8 m tall: pace = speed / (${whole(goes)} * tall)`);
  if (down.length) parts.push(`a foot comes down at ${down.slice(0, 8).join(', ')}${down.length > 8 ? ', ..' : ''} s`);
  if (stands) parts.push(`stands at ${short(stands)} s`);
  else if (between.length === 2) parts.push(`never stands: halfway with stay_between(${JSON.stringify(name)}, ${between.map(whole).join(', ')})`);
  if (moves.length) parts.push(`moves ${moves.slice(0, 4).join(', ')}${moves.length > 4 ? `, and ${moves.length - 4} more` : ''}`);
  return `${name} (${seconds} s${parts.length ? `, ${parts.join('; ')}` : ''})`;
}

/** The measures of a stiff model as one reads them. */
const measures = (file, { size: { x, y, z }, ...facts }) => [
  `${file}: ${x} m wide (x), ${y} m high (y), ${z} m deep (z), its lowest place at y ${facts.lowest}`,
  `${facts.triangles} triangles, ${facts.materials} materials${facts.paintedCorners ? ', painted corners' : ''}, ${facts.pictures.length} pictures, ${facts.openEdges} open edges, left and right ${Math.round(facts.alike['left and right'] * 100)}% alike`,
];
const MOST_TRIANGLES = 9007199254740991n;

/** N is a whole number of triangles from 1 to 9007199254740991. Anything else stops before a file is read. */
function readMaxTriangles(word) {
  const n = /^\d+$/.test(word) ? BigInt(word) : -1n;
  if (n < 1n || n > MOST_TRIANGLES) throw stopped(`--max-triangles ${word} is no number of triangles`, 'A whole number from 1: --max-triangles 20000');
  return Number(n);
}

/** The problem when a file has more triangles than the limit, or null. Exactly `limit` triangles pass. */
function tooMany(facts, limit, where) {
  const n = facts.triangles ?? 0;
  if (n <= limit) return null;
  const named = (facts.parts ?? []).filter((p) => p.name)
    .sort((a, b) => b.triangles - a.triangles || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .slice(0, 3);
  const extra = named.length ? ` Its heaviest parts: ${named.map((p) => `${p.name} ${p.triangles}`).join(', ')}.` : '';
  return {
    where,
    what: `it has ${n} triangles, and --max-triangles allows ${limit}`,
    fix: `Use a simpler one, or thin it out in the program it was made in.${extra}`,
  };
}

/** Many files, measured and not drawn: neither the engine nor a browser is asked. */
function onlyMeasure(files, maxTriangles = null) {
  const lines = [], problems = [], hints = [], bones = [], models = files.map(({ name, file }) => {
    const at = (list) => list.map((p) => ({ ...p, where: `${name}${p.where && p.where !== name ? `, ${p.where}` : ''}` }));
    let found;
    try {
      const glb = readGlb(fs.readFileSync(file));
      if (glb.json.skins?.length) { bones.push(name); lines.push(`${name}: it has bones, not measured`); return { file: name, verdict: 'void' }; }
      found = measure(glb);
    } catch (e) {
      if (e.name !== 'Stopped') throw e;
      problems.push({ where: name, what: e.message, fix: e.fix });
      return { file: name, verdict: 'fail' };
    }
    const over = maxTriangles !== null && tooMany(found.facts, maxTriangles, name);
    if (over) found.problems.push(over);
    if (found.facts.size) lines.push(...measures(name, found.facts).map((l, i) => (i ? `  ${l}` : l)));
    problems.push(...at(found.problems));
    hints.push(...at(found.hints));
    return { file: name, verdict: found.problems.length ? 'fail' : 'pass', ...found.facts };
  });
  const unchecked = [`how ${files.length === 1 ? 'it looks' : 'they look'}, and whether the engine loads ${files.length === 1 ? 'it' : 'them'}: with --measure nobody has seen ${files.length === 1 ? 'it' : 'them'}. Before you use one: orc model FILE.glb, and look at its sheet`];
  if (bones.length) unchecked.push(`${bones.join(', ')}: with bones, and only the engine reads those. Without --measure it is looked at${maxTriangles !== null ? '. Its triangles weren\'t compared' : ''}`);
  return { verdict: problems.length ? 'fail' : bones.length === files.length ? 'void' : 'pass', models, problems, hints, unchecked, lines, ...(maxTriangles !== null && { maxTriangles }) };
}

// Keep the file's clip numbers for the viewer. Replacements can be anywhere among the old clips.
function sheetClips(figure, names, own, single) {
  const indices = single === undefined ? names.map((_, i) => i) : [names.indexOf(single)];
  if (own && indices.length > MOST_CLIPS) {
    const written = new Set(own.map((c) => c.name));
    indices.sort((a, b) => Number(written.has(names[b])) - Number(written.has(names[a])));
  }
  const picked = indices.slice(0, MOST_CLIPS), clips = [];
  // Ask the engine once per contiguous run, and only for the rows we will draw.
  for (let i = 0; i < picked.length;) {
    const first = picked[i];
    let many = 1;
    while (picked[i + many] === first + many) many++;
    figure.moments(first, many).forEach((all, k) => {
      if (all.length) clips.push({ name: names[first + k], index: first + k, all });
    });
    i += many;
  }
  return clips;
}

/** `clips`: what orc make or orc move knows of the movements it has just written. */
export async function model(argv, { clips: own = null } = {}) {
  const { named, plain } = options(argv, { out: true, clip: true, quick: false, measure: false, 'max-triangles': true }), alone = named.clip !== undefined;
  if (named.measure) for (const k of ['clip', 'quick', 'out']) if (named[k]) throw stopped(`--measure and --${k} don't go together`, '--measure draws nothing, so there is no sheet.');
  if (named['max-triangles'] !== undefined && !named.measure) throw stopped('--max-triangles goes only with --measure', 'For example: orc model --measure --max-triangles 20000 FILE.glb');
  const maxTriangles = named['max-triangles'] === undefined ? null : readMaxTriangles(named['max-triangles']);
  if (alone && named.quick) throw stopped('--clip and --quick don\'t go together', 'Use one of them.');
  if (named.measure ? !plain.length : plain.length !== 1) throw stopped(named.measure ? 'it needs a file' : 'it needs one file', plain.length > 1 ? 'One after the other, or only their measures: orc model --measure FILE.glb FILE.glb' : 'For example: orc model assets/ship.glb');
  let game = null;
  try { game = findGame(); } catch { /* it may lie anywhere */ }
  // A game names its files from assets/ on, so that name does here, too.
  const is = (f) => fs.existsSync(f) && fs.statSync(f).isFile(), find = (name) => {
    const here = path.resolve(name), file = !is(here) && game && is(path.join(game, 'assets', name)) ? path.join(game, 'assets', name) : here;
    if (!is(file)) throw stopped(`there is no file ${name}`, 'Models are .glb files, in a game below assets/.');
    return file;
  };
  if (named.measure) return onlyMeasure(plain.map((name) => ({ name, file: find(name) })), maxTriangles);
  const file = find(plain[0]);
  const bytes = fs.readFileSync(file), name = path.basename(file).replace(/\.glb$/i, '');
  const missing = Object.keys(PARTS).map((p) => [PARTS[p].name, wrong(p)]).filter(([, w]) => w).map((x) => x.join(' ')).join(', ');
  let found = null, whole = null;
  try { const glb = readGlb(bytes); if (glb.json.skins?.length) whole = glb.json; else found = measure(glb); } catch (e) {
    if (e.name !== 'Stopped') throw e;
    return { verdict: 'fail', file: plain[0], problems: [{ where: plain[0], what: e.message, fix: e.fix }], lines: [] };
  }
  if (alone && !whole) throw stopped(`${plain[0]} has no bones, and so no clips`, 'Leave --clip out.');
  // Where the corners of a figure stand, only the engine works out.
  if (whole && missing) return { verdict: 'void', file: plain[0], problems: [{ where: 'the engine', what: `it has to read a figure, and there is missing: ${missing}`, fix: 'Run: orc doctor --install' }], lines: [] };
  const out = named.out ? path.resolve(named.out) : path.join(game ?? HOME, game ? '.orc/see' : 'models', `model-${name}.png`), shown = game && !named.out ? short(game, out) : named.out ?? out;
  let sheet = null, broken = null, figure = null, clips = [], clipSheet = null, seen = { taken: [], moved: [], problems: [], hints: [] };
  const drawable = () => found?.facts.triangles && !found.flat.bad;
  if (!missing && (whole || drawable())) try {
    await inLine(path.join(HOME, 'viewer'), 'orc model', async () => {
      const made = await viewer(whole ? 'figure' : 'model');
      if (whole) { figure = asFigure(made.module, bytes, whole); found = figure.found ?? null; }
      if (figure?.moments) {
        const names = figure.card.clips.map((c) => c.name);
        if (alone && !names.includes(named.clip)) throw stopped(`the figure has no clip ${named.clip}`, `It has: ${names.join(', ') || 'none'}.`);
        if (!named.quick) clips = sheetClips(figure, names, own, named.clip);
        if (figure.card.feetless) clips = raised(clips, figure.tall);
      }
      if (drawable()) seen = await views(made, bytes, found.flat, { figure, clips, alone, name: path.basename(file) });
    });
  } catch (e) { if (!e.engine) throw e; broken = e; }
  const problems = [...(figure?.no ? [figure.no] : []), ...(found?.problems ?? [])], hints = [...(found?.hints ?? [])], unchecked = [], lines = [], facts = found?.facts ?? {}, card = figure?.card;
  // in the file's own units
  const higher = ({ up }) => Number((up / figure.scale).toPrecision(2));
  if (figure?.scale) {
    // In the file's own units, seen from its front. Where its lowest place is, the card says.
    const { x, y, z } = facts.size ?? {}, own = (v) => Number((v / figure.scale).toPrecision(4));
    if (facts.size) facts.size = { x: own(x), y: own(y), z: own(z) };
    delete facts.middle;
    delete facts.lowest;
    facts.parts = facts.parts?.map(({ name: part, triangles }) => ({ name: part, triangles }));
  }
  if (drawable()) {
    const { flat } = found, half = tall(flat);
    if (missing) unchecked.push(`how the engine draws it, and whether it loads: ${missing}. Run: orc doctor --install`);
    problems.push(...seen.problems);
    hints.push(...seen.hints);
    const all = [...seen.taken, ...OUTLINES.map((i) => ({ png: outline(flat, VIEWS[i][1], half), label: `outline: ${VIEWS[i][0]}` }))];
    const paper = missing ? null : await Stage.paper();
    if (paper) try {
      if (game) noLink(game, path.dirname(out));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      // Whole or not at all: two may look at the same model.
      const put = async (to, pictures, how) => { const next = `${to}.${process.pid}`; remove(next); fs.writeFileSync(next, await paper.sheet(pictures, { width: WIDTH, height: HEIGHT, ...how })); move(next, to); };
      await put(out, all, { columns: 4 });
      sheet = shown;
      if (seen.moved.length) {
        const beside = (f) => f.replace(/(\.png)?$/i, '-clips.png'), [{ width, columns }] = seen.moved;
        await put(beside(out), seen.moved.flatMap((m) => m.taken), { width, columns });
        clipSheet = beside(shown);
      }
    } finally { await paper.close(); }
  }
  if (facts.size) {
    const { x, y, z } = facts.size, [first, second] = measures(plain[0], facts);
    lines.push(card ? `${plain[0]}: at rest ${x} wide, ${y} high and ${z} deep, in the file's own units` : first, second);
    lines.push(`parts: ${facts.parts.slice(0, 12).map((p) => `${p.name} (${p.triangles})`).join(', ')}${facts.parts.length > 12 ? `, and ${facts.parts.length - 12} more` : ''}`);
    if (sheet) lines.push(`sheet: ${sheet}`);
    unchecked.push(card ? `whether the front on the sheet is its front, and whether it is what you wanted: look at it${card.faces ? '' : `. ${card.feetless ? 'It has no feet that would show which way it faces' : 'Its feet don\'t show which way it faces'}, so +z is assumed, as in the kit. If the sheet shows another side as its front, say so on its actor, for example: fox.front = kit.vec3(0.0, 0.0, -1.0)`}` : 'whether the front looks to -z and whether it is what you wanted: look at the sheet');
  }
  // An actor takes +z for the front, whatever the feet say: without a word it would walk backwards, or to the side.
  const front = { '-z': '0.0, 0.0, -1.0', '+x': '1.0, 0.0, 0.0', '-x': '-1.0, 0.0, 0.0' }[card?.faces];
  if (front) hints.push({ where: 'front', what: `it seems to face ${card.faces}, and an actor takes +z for its front: without a word it goes ${card.faces === '-z' ? 'backwards' : 'sideways'}. Where the game makes the actor, write for example: fox.front = kit.vec3(${front})`, fix: 'If its front is +z after all, leave it out.' });
  if (card) {
    const some = (all, most) => `${all.slice(0, most).join(', ') || 'none'}${all.length > most ? `, and ${all.length - most} more` : ''}`;
    lines.push(`a figure, ${card.tall} tall, its lowest place at ${card.lowest}. ${card.faces ? `It seems to face ${card.faces}, so that is the front on the sheet` : `${card.feetless ? 'It has no feet' : 'Which way it faces can\'t be read from its feet'}: +z is assumed, and is the front on the sheet`}. The kit gives it its size and turns it`);
    lines.push(...(card.clips.length ? ['clips:', ...card.clips.slice(0, 24).map((c) => `  ${clipLine(c)}`)] : ['clips: none']));
    if (card.clips.length > 24) lines.push(`  and ${card.clips.length - 24} more, all in --json`);
    if (card.clips.some((c) => c.lands?.length) && !card.resting && !card.clips.some((c) => c.stands || c.between?.length)) lines.push('  No moment with all feet down: to stand it needs a clip for standing.');
    lines.push(`joints: ${some(card.joints, 40)}`);
    if (card.shapes.length) lines.push(`shapes: ${some(card.shapes, 24)}`);
    if (clipSheet) {
      const left = card.clips.length - seen.moved.length;
      lines.push(`its clips: ${clipSheet}: ${seen.moved.map((m) => m.name).join(', ')}, from beginning to end, the second under each picture, seen from its right${alone ? '' : `. ${left > 0 ? `${left} more, or one of them larger` : 'One of them larger'}: --clip NAME`}`);
      // a bird does so in the air; a snake that does it sinks
      for (const c of seen.moved) if (c.up) lines.push(`  ${plainly(c.name, 64)} goes ${higher(c)} deeper than its lowest place at rest, in the file's own units, so the sheet shows it that much higher. If it is to lie on the ground, it sinks in there`);
    }
    if (card.clips.length) unchecked.push(clipSheet ? 'how its clips look: look at their sheet. What lies between two of its moments is not on it' : 'how its clips look: the sheet shows it at rest');
  }
  if (whole) {
    const moves = movesCheck(bytes, { clips: own });
    problems.push(...moves.problems);
    hints.push(...moves.hints, ...paces(own, card));
    unchecked.push(...moves.unchecked);
  }
  // With a fault of its own the model fails; else a broken engine can't say anything about it.
  const verdict = problems.length ? 'fail' : broken ? 'void' : 'pass';
  if (broken) problems.push({ where: broken.where, what: broken.message, fix: broken.fix });
  return { verdict, file: plain[0], ...(sheet && { sheet }), ...(clipSheet && { clipSheet, clipsShown: seen.moved.map((m) => ({ name: m.name, seconds: m.seconds, ...(m.up && { raised: higher(m) }) })) }), ...facts, ...(card && { figure: card }), problems, hints, unchecked, lines };
}
