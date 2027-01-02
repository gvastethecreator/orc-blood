// orc see: what the game looks like, without a window and without a graphics card, and in numbers why it looks like that.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { STEPS } from '../web/game.js';
import { LEVELS, longest, steps as readSteps } from '../web/play.js';
import { canonicalPath, checkOutputTarget, indexBaselines, parseThreshold, readPicture, readValidatedPng, samePath, worstTile, writeSafeOutput } from './compare.mjs';
import { buildDebugDrawList, enrichInspect, formatInspectLine, parseDebugModes } from './debug.mjs';
import { inLine } from './line.mjs';
import { POINTS, areasOf, differences, figureOf, horizonOf, lookOf, lost, matchLines, measure, pictureKind, readable, viewsOf } from './match.mjs';
import { move, removeFile } from './move.mjs';
import { badLines, loadPlay } from './play.mjs';
import { build, findGame, onPage, short } from './project.mjs';
import { noLink, options, stopped, tell } from './say.mjs';
import { Stage } from './stage.mjs';
import { Nothing, nothingHint, nothingIn, nothingInPictures } from './inview.mjs';
import { byKind, unseenLines } from './unseen.mjs';
import { webm } from './webm.mjs';
import { formatMemoryLine, heaviestModels, weighModels } from './weight.mjs';

export const help = `orc see [PLAY] [--at TIME] [--from X,Y,Z --to X,Y,Z [--lens DEGREES]] [--size 1280x720] [--no-words] [--out FILE] [--inspect] [--debug lights,bounds,solids,rays|all] [--left-out|--whole] [--unseen] [--compare BASELINE.png [--diff-out DIFF.png] [--threshold N] [--tile-threshold N]] [--match TARGET.jpg] [--json]
orc see [PLAY] --strip 12 [--at TIME] [--for TIME]   so many pictures on one sheet, from the beginning to the end
orc see [PLAY] --film [--sound] [--sound-events FILE] [--at TIME] [--for TIME]
                                                     a film, 30 pictures a second (.webm), silent unless --sound is given.
                                                     It says how long it takes, and when ended early, what is there stays as a film
  One picture after the play has ended, or at the time --at. Without a play nobody touches the keys, and it is taken after 1s.
  SEVERAL IN ONE RUN, much quicker than one by one: --at 3s --at 16s, and --from .. --to .. as often as you like. Each camera
  takes each moment, and --from eyes is the player's own view among them:
    orc see win --at 3s --at 16s --from eyes --from 26,16,22 --to 0,1,-6
  A strip or a film begins at --at and is --for long: --strip 12 --at 7.6s --for 1s shows how feet go.
  --sound        with --film: mix synchronized game audio offline (Opus track) on the replay clock (mixed at the end; a film ended early has no sound)
  --sound-events with --film: write the timestamped sound-event log (plays, loops, and channel mix changes) as JSON to FILE (written at the end)
  --inspect      capture a read-only scene snapshot (placed camera + ground footprint, flags, things, animated actors, ranked lights + shadow slots, debug solids, debug rays, top triangles)
  --debug MODES  draw 3D-projected X-ray debug wireframes onto the PNG (comma-separated: lights, bounds, solids, rays, or all); emptiness and --compare check the clean rendered pixels before the overlay
  --compare FILE compare a single rendered picture against a baseline PNG; fails if pixel diff fraction exceeds --threshold (default 0), or any 64 by 64 square exceeds --tile-threshold when that is given
  --diff-out FILE with --compare: write an amplified visual diff PNG highlighting changed pixels
  --threshold N  with --compare: allowed changed-pixel fraction from 0 to 1 (default 0)
  --tile-threshold N  with --compare: allowed changed-pixel fraction in any 64 by 64 square, from 0 to 1; both limits have to hold
  --match FILE   how near the picture's MOOD is to a target picture (.png, .jpg or .webp: a photo, a painting, one picture of a film). It says in
                 numbers what differs in brightness, shadows, warmth, colour, sky and far away, the biggest first, and which setting most
                 likely moves it. The two may show different things and have different sizes. "Not near" is no fault: it still says PASS.
                 LOST says that what is near has become hard to see since the first picture: stop there
                 The target stays where it is: orc never copies, uploads or packs it
  --from, --to   a free camera there that looks there; without them the player's own eyes. It moves only the camera: what draw()
                 leaves out because the player can't see it is missing here, and the player's own hand hangs in the air
  --left-out     with --from: the free camera looks, and the player's own eyes still decide what is painted. So one sees from outside what
                 the engine leaves out, and that nothing is missing where the player looks
  --whole        leaves out nothing, for a comparison: orc see --out a.png, then orc see --whole --compare a.png has to say 0.00%
  --unseen       counts what went to the graphics card and never became a point of the picture: things and triangles, for the picture and for
                 the shadows. One picture; it takes from half a minute to some minutes
  --no-words     leaves out what the game writes over its picture
  --level low|medium|high   also with a play; low is the quickest
  --seed N       only without a play, which says its own
  --scene NAME   begin in one of the game's named scenes; only without a play, which says its own
  Pictures go to .orc/see/ in the game's folder. --json tells the camera, what was drawn, the game's numbers and every error.
  It is drawn in software: good for looks and errors, and it says nothing about speed.`;

const place = (word, name) => {
  const v = (word ?? '').split(',').map(Number);
  if (v.length !== 3 || v.some((x) => !Number.isFinite(x)) || word.split(',').some((x) => !x.trim())) throw stopped(`--${name} ${word} is no place`, `Write three numbers in metres: --${name} 0,2,8`);
  return v;
};
const round = (x) => Math.round(x * 1000) / 1000;
const triple = (v) => v.map(round).join(', ');

/** Why there may be nothing to see. */
export function emptiness(seen, look) {
  const { camera: c, drawn: d } = seen;
  if (d.draws && look.colours > 1) return null;
  const base = `${d.words ? 'without the words on top ' : ''}the whole picture is one colour, ${look.most}`;
  if (!d.draws) return { what: 'the game drew nothing, only the background', fix: 'orc_draw wrote no draw command. Look whether it waits for something, such as a file, or whether its list of things is empty.' };
  if (d.things?.total && !d.things.seen) return { what: `${base}: ${d.things.total === 1 ? 'the one thing' : `all ${d.things.total} things`} of the game ${d.things.total === 1 ? 'stands' : 'stand'} outside of it`, fix: `The camera is at ${triple(c.eye)} and looks along ${triple(c.ahead)}. A free camera helps: orc see --from 0,20,30 --to 0,0,0` };
  return { what: `${base}, though ${d.triangles} triangles were drawn`, fix: `They are not where the camera looks: it is at ${triple(c.eye)} and looks along ${triple(c.ahead)}. Or they are behind the near distance (${round(c.near)}), seen from the back (front faces are counter-clockwise), have the same colour as the background, or the depth is the wrong way round (it is reversed: clear to 0, compare Greater). A free camera helps: orc see --from 0,20,30 --to 0,0,0` };
}

/** A share from 0 to 1 as a percent without a trailing .0, for the square's limit in the compare line. */
const limitPct = (n) => {
  const s = (n * 100).toFixed(1);
  return s.endsWith('.0') ? s.slice(0, -2) : s;
};

/** Second half of the compare line: the worst 64 by 64 square, and "above N%" when that square fails. */
function worstPhrase(worst, tileThreshold) {
  const changed = worst.diffFraction * 100, limit = tileThreshold * 100;
  let pct = changed.toFixed(1), threshold = limitPct(tileThreshold);
  if (changed > 0 && (+pct === 0 || (changed > limit && +pct <= +threshold))) {
    pct = changed.toFixed(4);
    threshold = String(+limit.toFixed(4));
    if (changed > limit && +pct <= +threshold) {
      pct = String(changed);
      threshold = String(limit);
    }
  }
  const over = worst.diffFraction > tileThreshold ? `, above ${threshold}%` : '';
  return `worst square: ${pct}% at ${worst.x},${worst.y} (${worst.width} x ${worst.height})${over}`;
}

/** The cameras asked for: [eye, aim, lens] each, or null for the player's own eyes. */
export function cameras({ from = [], to = [], lens = [] }) {
  const free = from.filter((f) => f !== 'eyes');
  if (free.length !== to.length) throw stopped('--from and --to go together', 'Say where the camera is and what it looks at: --from 0,20,30 --to 0,0,0');
  if (lens.length > 1 && lens.length !== free.length) throw stopped(`there are ${lens.length} --lens for ${free.length} cameras`, 'Give one for all of them, or one for each --from in the same order.');
  const angles = lens.map(Number);
  if (free.length && angles.some((x) => !(x > 0 && x < 180))) throw stopped('--lens is an angle between 0 and 180 degrees', 'For example: --lens 60');
  let n = 0;
  return from.length ? from.map((f) => (f === 'eyes' ? null : [place(f, 'from'), place(to[n], 'to'), angles[angles.length > 1 ? n++ : (n++, 0)] ?? 60])) : [null];
}

export async function see(argv) {
  const { named, plain } = options(argv, { at: 'many', from: 'many', to: 'many', lens: 'many', size: true, out: true, strip: true, film: false, sound: false, 'sound-events': true, for: true, seed: true, level: true, scene: true, 'no-words': false, 'left-out': false, whole: false, unseen: false, inspect: false, debug: true, compare: true, 'diff-out': true, threshold: true, 'tile-threshold': true, match: true });
  const game = findGame();
  if (plain.length > 1) throw stopped('orc see looks at one play at a time', 'Name only one.');
  if (named.strip !== undefined && named.film) throw stopped('--strip and --film don\'t go together', 'Use one of them.');
  if (named.sound && !named.film) throw stopped('--sound goes only with --film', 'Write: orc see --film --sound');
  if (named['sound-events'] !== undefined && !named.film) throw stopped('--sound-events goes only with --film', 'Write: orc see --film --sound-events events.json');
  if (named['diff-out'] !== undefined && named.compare === undefined) throw stopped('--diff-out goes only with --compare', 'Write: orc see --compare baseline.png --diff-out diff.png');
  if (named.threshold !== undefined && named.compare === undefined) throw stopped('--threshold goes only with --compare', 'Write: orc see --compare baseline.png --threshold 0.01');
  if (named['tile-threshold'] !== undefined && named.compare === undefined) throw stopped('--tile-threshold goes only with --compare', 'Write: orc see --compare baseline.png --tile-threshold 0.2');
  const threshold = parseThreshold(named.threshold);
  const tileThreshold = named['tile-threshold'] !== undefined ? parseThreshold(named['tile-threshold'], 'tile-threshold') : null;
  const debugModes = named.debug !== undefined ? parseDebugModes(named.debug) : null;
  const eventsTarget = named['sound-events'] !== undefined ? path.resolve(named['sound-events']) : null;
  if (eventsTarget && fs.existsSync(eventsTarget) && fs.statSync(eventsTarget).isDirectory()) throw stopped(`${named['sound-events']} is a folder`, 'Name a file: --sound-events events.json');
  const many = named.strip !== undefined || named.film, time = (k, word) => (word === undefined ? null : /^0+(\.0+)?s?$/.test(word) ? 0 : readSteps(word) ?? (() => { throw stopped(`--${k} ${word} is no time`, 'Write steps, such as 60, or seconds, such as 1.5s.'); })());
  const count = named.strip === undefined ? 0 : Number(named.strip);
  if (named.strip !== undefined && !(Number.isInteger(count) && count >= 2 && count <= 60)) throw stopped('--strip needs a number from 2 to 60', 'For example: --strip 12');
  if (!many && named.for !== undefined) throw stopped('--for is for a strip or a film', 'Use --at TIME to say when the picture is taken.');
  if (time('for', named.for) === 0) throw stopped('--for has to be longer than nothing', 'For example: --for 1s');
  const size = /^(\d+)x(\d+)$/.exec(named.size ?? (named.film ? '640x360' : many ? '480x270' : '1280x720'))?.slice(1).map(Number);
  if (!size || size.some((n) => n < 64 || n > 4096)) throw stopped('--size is written as 1280x720, from 64 to 4096', 'For example: --size 640x360');
  const eyes = cameras(named), moments = [...new Set((named.at ?? []).map((w) => time('at', w)))].sort((a, b) => a - b);
  if (many && (eyes.length > 1 || moments.length > 1)) throw stopped(`a ${named.film ? 'film' : 'strip'} has one beginning and one camera`, 'Several --at or --from are for single pictures: leave --strip or --film away.');
  if (many && (named.inspect || debugModes)) throw stopped('--inspect and --debug are for single pictures', 'Leave --strip and --film away.');
  const pictures = eyes.length * Math.max(1, moments.length);
  if (named['left-out'] && named.whole) throw stopped('--left-out and --whole don\'t go together', 'Use one of them.');
  if (named['left-out'] && !eyes.some(Boolean)) throw stopped('--left-out needs a camera beside the player\'s own', 'For example from above: --left-out --from 0,60,0.1 --to 0,0,0');
  if (named.unseen && (many || pictures > 1)) throw stopped('--unseen counts one picture at a time', 'Leave --strip, --film and several --at or --from away.');
  if (pictures > 60) throw stopped(`that is ${pictures} pictures`, 'At most 60 in one run.');
  const comparePath = named.compare !== undefined ? path.resolve(named.compare) : null;
  const diffOut = named['diff-out'] !== undefined ? path.resolve(named['diff-out']) : null;
  if (comparePath) {
    if (many || pictures > 1) throw stopped('--compare is for one picture at a time', 'Leave --strip, --film and multiple --at/--from away.');
    const baseIdx = indexBaselines([comparePath]);
    if (baseIdx.dangling.length) throw stopped(`${short(game, comparePath)} is a dangling symbolic link`, 'Point --compare at an existing regular baseline PNG file.');
    const outTarget = named.out ? path.resolve(named.out) : path.join(game, '.orc/see/picture.png');
    const outChk = checkOutputTarget(outTarget, baseIdx, short(game, outTarget));
    if (outChk.error) throw stopped(outChk.error, 'Write the rendered picture to another regular file path with --out so the baseline stays untouched.');
    if (diffOut) {
      const diffChk = checkOutputTarget(diffOut, indexBaselines([comparePath, outTarget]), short(game, diffOut));
      if (diffChk.error) throw stopped(diffChk.error, 'Choose a distinct regular file path for --diff-out so the baseline and output picture stay untouched.');
    }
  }
  const target = named.match !== undefined ? targetOf(game, named, many || pictures > 1) : null;
  const play = plain.length ? loadPlay(game, plain[0]) : null;
  if (play && named.seed !== undefined) throw stopped('a play says its own seed', 'Write it into its first lines: seed 7');
  if (play && named.scene !== undefined) throw stopped('a play says its own scene', 'Write it into its first lines: scene NAME');
  if (named.level !== undefined && !(named.level in LEVELS)) throw stopped('a level is low, medium or high', 'For example: --level low');
  if (named.seed !== undefined && !/^\d+$/.test(named.seed)) throw stopped('a seed is a whole number', 'For example: --seed 7');
  if (play && named.level !== undefined) play.level = LEVELS[named.level];
  if (play?.wrong.length) return { verdict: 'fail', problems: badLines(play), lines: [] };

  return inLine(game, 'orc see', async (ended) => {
    const { bytes, module, problems } = await build(game);
    if (!module) return { verdict: 'fail', problems, lines: ['The game doesn\'t build, so there is nothing to see.'] };
    const [width, height] = size, seed = play?.seed ?? BigInt(named.seed ?? 1), level = play ? Object.keys(LEVELS)[play.level] : named.level ?? 'medium', scene = play?.scene ?? named.scene ?? null;
    const stage = await Stage.open(game, bytes, { width, height, seed, level, scene, ownEnd: named.film, prices: !!named.unseen });
    try { return await look(stage, { game, play, scene, seed, eyes, width, height, level, count, film: named.film, sound: named.sound, soundEvents: named['sound-events'], plain: named['no-words'], moments, long: time('for', named.for), out: named.out, inspect: named.inspect, leaves: named['left-out'] ? 3 : named.whole ? 4 : 0, unseen: !!named.unseen, debugModes, comparePath, diffOut, threshold, tileThreshold, target, ended }); } finally { await stage.close(); }
  });
}

/** The target picture, looked at before anything is built: a wrong name is said at once. */
function targetOf(game, named, several) {
  const name = named.match;
  if (/^https?:/i.test(name)) throw stopped('--match takes a picture on this computer, not an address', 'Save the picture first, outside of the game\'s folder, and name the file.');
  if (several) throw stopped('--match is for one picture at a time', 'Leave --strip, --film and several --at or --from away.');
  if (named.compare !== undefined) throw stopped('--match and --compare don\'t go together', '--compare looks for changed points in the same picture, --match compares the mood with another one. Use one of them.');
  const file = path.resolve(name), label = path.basename(file), read = readPicture(file, label);   // only its name is said, never its folder
  if (read.error) throw stopped(read.error, 'Name a .png, .jpg or .webp on this computer: orc see --match ../target.jpg');
  const kind = pictureKind(read.bytes, label);
  if (kind.error) throw stopped(kind.error, kind.film ? 'Save one picture of it as .png or .jpg, a moment with the mood that is meant, and name that file.' : 'Name a .png, .jpg or .webp, such as: orc see --match ../target.jpg');
  const out = named.out ? path.resolve(named.out) : path.join(game, '.orc/see/picture.png');
  if (samePath(out, file)) throw stopped(`${label} is where this picture would be written`, 'Name another file with --out, so that the target stays as it is.');
  const free = checkOutputTarget(out, [], path.basename(out));
  if (free.error) throw stopped(free.error, 'Name another file with --out.');
  const inside = path.relative(canonicalPath(path.join(game, 'assets')), canonicalPath(file));
  return { file, label, bytes: read.bytes, type: kind.type, packed: inside.startsWith('..') || path.isAbsolute(inside) ? null : `assets/${inside.split(path.sep).join('/')}` };
}

async function look(stage, { game, play, scene = null, seed = 1, eyes, width, height, level = 'medium', count, film, sound = false, soundEvents = undefined, plain, moments, long, out, inspect = false, leaves = 0, unseen = false, debugModes = null, comparePath = null, diffOut = null, threshold = 0, tileThreshold = null, target = null, ended }) {
  const taken = [], lines = [], empties = [], hints = [], inspectProblems = [], [eye] = eyes, at = moments[0] ?? null;
  const wantInspect = Boolean(inspect || debugModes);
  let last = null, step = 0, over = false, judged = [], cachedKey = null, cachedHeavy = [], missingInspectTold = false, settings = null, figure = null;
  const finish = async (more = {}) => {
    const problems = [...await stage.problems(), ...inspectProblems, ...(more.problems ?? [])];
    return { verdict: problems.length ? 'fail' : 'pass', ...more, ...(play && { expected: judged }), problems, ...(hints.length && { hints }), lines };
  };
  const go = async (n) => {
    const r = await stage.do('go', n);
    if (!r) return false;
    step += r.gone;
    over = r.over;
    judged = r.judged;
    return true;
  };
  const take = async () => {
    last = await stage.do('draw', { inspect: Boolean(wantInspect || target), bare: Boolean(play) });
    if (!last) return null;
    // For --match only the settings of light and air are read; a game without them is told so in the answer.
    settings = target ? lookOf(last.inspect?.look, last.inspect?.lamps) : null;
    figure = null;
    if (target && last.inspect) try { figure = figureOf(enrichInspect(last.inspect, width, height).actors, width, height); } catch { /* a snapshot that isn't whole: then no figure is known */ }
    if (!wantInspect) { delete last.inspect; delete last.hasInspect; }
    if (last.drawn?.memory) {
      const files = last.files ?? [], key = files.join('\0');
      if (key !== cachedKey) { cachedKey = key; cachedHeavy = heaviestModels(weighModels(game, files), level, 5); }
      last.drawn.memory.heaviestModels = cachedHeavy;
    }
    if (wantInspect) {
      if (!last.hasInspect) {
        if (!missingInspectTold) {
          missingInspectTold = true;
          inspectProblems.push({
            where: 'orc_inspect',
            what: 'this game does not export orc_inspect, so --inspect and --debug cannot read its scene',
            fix: 'Run orc upgrade or add @export("orc_inspect") pub fn orc_inspect(h: u64, mode: u32, mut out: [u8]) -> u32 { plain.inspect<Play>(h, mode, mut out) } to game/web.blood.',
          });
        }
        last.inspect = null;
      } else if (!last.inspect) {
        if (!missingInspectTold) {
          missingInspectTold = true;
          inspectProblems.push({
            where: 'orc_inspect',
            what: 'orc_inspect returned no scene data (0 bytes), so --inspect and --debug could not inspect this frame',
            fix: 'Ensure orc_inspect arms capture on mode 1, populates the snapshot during orc_draw, and returns valid JSON on mode 2 (CONTRACT.md).',
          });
        }
        last.inspect = null;
      } else {
        try {
          last.inspect = enrichInspect(last.inspect, width, height);
        } catch (e) {
          inspectProblems.push({
            where: 'orc_inspect',
            what: e.message,
            fix: e.fix ?? 'Return a valid orc_inspect JSON object matching cli/CONTRACT.md.',
          });
          last.inspect = null;
        }
      }
    }
    if (last.problem) stage.found.push({ kind: 'game', text: `the game says: ${last.problem}` });
    return plain ? stage.bare() : stage.picture();
  };
  if (!stage.stands) return finish();
  if (play && !await stage.do('start', onPage(play))) return finish();
  if (leaves && !await stage.do('leaves', leaves)) return finish();
  if (film && (sound || soundEvents) && !await stage.do('listen', true)) return finish();
  if (eyes.length === 1 && eye && !await stage.do('look', ...eye)) return finish();
  const folder = path.join(game, '.orc/see'), file = out ? path.resolve(out) : path.join(folder, film ? 'film.webm' : count ? 'strip.png' : 'picture.png');
  // the file itself, too, but for a comparison: that has a word of its own for it (compare.mjs)
  noLink(game, comparePath || target ? path.dirname(file) : file);
  fs.mkdirSync(path.dirname(file), { recursive: true });

  /** One picture in words, `last` being how it was drawn. */
  const tellOf = (file, look, what = `${width} x ${height}, `, numbers = true) => {
    const { camera, drawn } = last;
    lines.push(`${short(game, file)}: ${what}after ${step} steps (${(step / STEPS).toFixed(2)}s)`);
    lines.push(`camera at ${triple(camera.eye)}, looks along ${triple(camera.ahead)}, lens ${round(camera.lens)} degrees`);
    const lights = drawn.lights ? `, ${drawn.lights.selected}/${drawn.lights.total} lights (cap ${drawn.lights.cap}${drawn.lights.rejected ? `, ${drawn.lights.rejected} left out` : ''}${drawn.lights.priorityRejected ? `, ${drawn.lights.priorityRejected} priority left out` : ''})` : '';
    const things = drawn.things ? `, ${drawn.things.seen}/${drawn.things.total} things in sight` : '';
    lines.push(`drawn: ${drawn.triangles} triangles in ${drawn.draws} draws and ${drawn.passes} passes${things}, ${drawn.words} words and boxes${lights}; ${look.colours} colours without the words, ${Math.round(look.share * 100)}% of it is ${look.most}`);
    if (drawn.memory) lines.push(formatMemoryLine(drawn.memory));
    if (inspect && last.inspect) lines.push(formatInspectLine(last.inspect, drawn));
    if (numbers) lines.push(`numbers: ${Object.entries(last.numbers).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  };
  const missing = () => { const missed = judged.filter((j) => !j.ok); if (missed.length) lines.push(`On the way ${missed.length} expected things did not come true; orc play says which.`); };
  let png = null, look = null, audioInfo = null, eventsFile = null;
  if (!film && !count) {
    const several = eyes.length > 1 || moments.length > 1, looks = [], told = new Set(), { dir, name, ext } = path.parse(file);
    for (const until of moments.length ? moments : [play ? Infinity : STEPS]) {
      // In pieces, so that a long play doesn't look like one that hangs.
      while (step < until && !over) if (!await go(Math.min(300, until - step))) return finish();
      if (several && step < until && Number.isFinite(until)) hints.push({ where: `--at ${round(until / STEPS)}s`, what: `the play is over after ${(step / STEPS).toFixed(2)}s, and the last picture is of its end`, fix: 'Take an earlier time.' });
      if (looks.at(-1)?.step === step) continue;
      for (const [i, eye] of eyes.entries()) {
        if (eyes.length > 1 && !await stage.do('look', ...(eye ?? [null, null]))) return finish();
        png = await take();
        if (!png) return finish();
        const to = several ? path.join(dir, `${name}-${(step / STEPS).toFixed(2)}s${eyes.length > 1 ? `-${eye ? `camera${eyes.slice(0, i + 1).filter(Boolean).length}` : 'eyes'}` : ''}${ext}`) : file;
        // Emptiness checks always inspect original rendered pixels before any --debug overlay is composited.
        look = await stage.colours(plain ? png : await stage.bare());
        const outPng = debugModes && last.inspect ? await stage.debugOverlay(png, buildDebugDrawList(last.inspect, debugModes, width, height)) : png;
        if (comparePath || target) {
          const wr = target ? writeSafeOutput(to, outPng, [target.file], path.basename(to)) : writeSafeOutput(to, outPng, [comparePath], short(game, to));
          if (wr.error) throw stopped(target ? wr.error.replace(target.file, target.label) : wr.error, `Write the rendered picture to another regular file path with --out so the ${target ? 'target' : 'baseline'} stays untouched.`);
        } else {
          noLink(game, to);
          fs.writeFileSync(to, outPng);
        }
        // The words are the same for every camera. One whose numbers run on is told once.
        if (!plain && !i) for (const t of await stage.overrun()) {
          const key = `${t.kind ?? 'text'}:${t.says.replace(/\d+/g, '0')}`;
          if (told.has(key)) continue;
          told.add(key);
          const where = several ? short(game, to) : `the picture after ${step} steps`;
          if (t.kind === 'image' || t.kind === 'icon') {
            hints.push({ where, what: `${t.kind === 'image' ? `the image ${JSON.stringify(t.says)}` : 'an icon'} runs ${t.over} out of the picture`, fix: 'Move it, or make it smaller. It is measured in hundredths of the picture\'s shorter side, as the game writes it.' });
          } else {
            hints.push({ where, what: `the words ${JSON.stringify(t.says.length > 60 ? `${t.says.slice(0, 57)}...` : t.says)} run ${t.over} out of ${t.box ? 'the box they begin in' : 'the picture'}`, fix: `${t.box ? 'Make the box wider, the letters smaller or the words shorter' : 'Move them, or make them smaller or shorter'}. It is measured in hundredths of the picture's shorter side, as the game writes it.` });
          }
        }
        const empty = emptiness(last, look);
        if (empty) empties.push({ where: several ? short(game, to) : `the picture after ${step} steps`, ...empty });
        else if (play && !eye && nothingIn(last.drawn.bare, last.drawn.things, last.numbers.state)) hints.push(nothingInPictures(several ? short(game, to) : `the picture after ${step} steps`, last.drawn.things.total, last.camera));
        looks.push({ file: short(game, to), step, seconds: round(step / STEPS), camera: last.camera, drawn: last.drawn, ...(wantInspect && { inspect: last.inspect ?? null }), ...(debugModes && { debug: debugModes }), look, numbers: last.numbers });
        // The game's numbers are the same for every camera.
        tellOf(to, look, undefined, i === eyes.length - 1);
      }
    }
    let seenOf = null;
    if (unseen) {
      tell('counting what nobody sees');
      if (!await stage.do('freeze')) return finish();
      const counted = await stage.do('unseen', {});
      if (!counted) return finish();
      seenOf = byKind(counted.passes);
      lines.push(...unseenLines(seenOf));
    }
    missing();
    let compareInfo = null, matchInfo = null;
    const compareProblems = [];
    if (comparePath && png) {
      const baseName = short(game, comparePath);
      const base = readValidatedPng(comparePath, baseName);
      if (base.error) {
        compareInfo = { baseline: baseName, threshold, passed: false, error: base.error };
        compareProblems.push({ where: baseName, what: base.error, fix: base.missing ? 'Check the baseline path, or save one first with: orc see --out BASELINE.png' : 'Provide a valid PNG baseline of at most 8192 per side.' });
        lines.push(`compare: FAIL against ${baseName} (${base.error})`);
      } else {
        const cmp = await stage.compare(png, base.bytes, { writeDiff: Boolean(diffOut) });
        if (cmp.error) {
          compareInfo = { baseline: baseName, threshold, passed: false, error: cmp.error };
          compareProblems.push({ where: baseName, what: cmp.error, fix: 'Ensure the baseline is a valid, undamaged PNG file.' });
          lines.push(`compare: FAIL against ${baseName} (${cmp.error})`);
        } else if (cmp.sizeMismatch) {
          const { rendered: r, baseline: b } = cmp.sizeMismatch;
          compareInfo = { baseline: baseName, threshold, passed: false, sizeMismatch: cmp.sizeMismatch };
          compareProblems.push({ where: baseName, what: `rendered picture (${r[0]} x ${r[1]}) does not match baseline dimensions (${b[0]} x ${b[1]})`, fix: `Render at the baseline size with --size ${b[0]}x${b[1]}, or regenerate the baseline.` });
          lines.push(`compare: FAIL against ${baseName} (size ${r[0]}x${r[1]} != baseline ${b[0]}x${b[1]})`);
        } else {
          const worst = cmp.tileCounts ? worstTile(cmp.tileCounts, cmp.width, cmp.height) : null;
          const globalFail = cmp.diffFraction > threshold;
          const tileFail = tileThreshold != null && worst && worst.diffFraction > tileThreshold;
          const passed = !globalFail && !tileFail;
          let diffFile = null;
          if (diffOut && cmp.diffPng) {
            noLink(game, path.dirname(diffOut));
            const wr = writeSafeOutput(diffOut, cmp.diffPng, [comparePath, file], short(game, diffOut));
            if (wr.error) {
              compareProblems.push({ where: short(game, diffOut), what: wr.error, fix: 'Choose another regular file path for --diff-out.' });
            } else {
              diffFile = short(game, diffOut);
            }
          }
          compareInfo = {
            baseline: baseName, diffFraction: cmp.diffFraction, changedPixels: cmp.changedPixels, totalPixels: cmp.totalPixels, maxChannelDelta: cmp.maxChannelDelta, threshold, passed,
            ...(tileThreshold != null && worst && { tileThreshold, worstTile: { x: worst.x, y: worst.y, width: worst.width, height: worst.height, changedPixels: worst.changedPixels, diffFraction: worst.diffFraction } }),
            ...(diffFile && { diffFile }),
          };
          const pct = (cmp.diffFraction * 100).toFixed(2), limPct = (threshold * 100).toFixed(2);
          const failBit = passed ? 'PASS' : globalFail ? `FAIL (above threshold ${limPct}%)` : 'FAIL';
          const tileBit = tileThreshold != null && worst ? `; ${worstPhrase(worst, tileThreshold)}` : '';
          lines.push(`compare: ${pct}% pixels differ (${cmp.changedPixels}/${cmp.totalPixels}, max delta ${cmp.maxChannelDelta}/255) against ${baseName} — ${failBit}${tileBit}${diffFile ? `; diff: ${diffFile}` : ''}`);
          if (!passed) {
            const globalWhat = `by ${pct}% (${cmp.changedPixels}/${cmp.totalPixels} pixels, max delta ${cmp.maxChannelDelta}/255), above threshold ${limPct}%`;
            const what = tileThreshold != null && worst
              ? (globalFail && tileFail ? `rendered picture differs from ${baseName} ${globalWhat}; ${worstPhrase(worst, tileThreshold)}`
                : globalFail ? `rendered picture differs from ${baseName} ${globalWhat}`
                  : `rendered picture differs from ${baseName}: ${worstPhrase(worst, tileThreshold)}`)
              : `rendered picture differs from ${baseName} ${globalWhat}`;
            compareProblems.push({
              where: short(game, file),
              what,
              fix: diffFile ? `Inspect ${diffFile} to see changed pixels, or update the baseline if the visual change is intended.` : 'Re-run with --diff-out diff.png to inspect changed pixels, or update the baseline if intended.',
            });
          }
        }
      }
    }
    if (target && png && !empties.length) {
      const bare = plain ? png : await stage.bare(), [own, wanted] = [await stage.small(bare, 'image/png', POINTS), await stage.small(target.bytes, target.type, POINTS)];
      if (wanted.error) throw stopped(`${target.label} can't be opened: ${wanted.error}`, 'Save it anew as .png or .jpg, and look whether another program shows it.');
      if (own.error) throw stopped(`the game's own picture can't be opened: ${own.error}`, 'Run the command again.');
      const mine = measure(own.data, own.width, own.height, { horizon: settings?.sunColor === 0 ? 0 : horizonOf(last.camera) }), theirs = measure(wanted.data, wanted.width, wanted.height);
      const { near, distance, differences: list, notes } = differences(mine, theirs, settings);
      if (wanted.clear > 0.01) notes.push(`${Math.round(wanted.clear * 100)}% of the target is see-through and counts as black.`);
      if (!settings) notes.push('This game doesn\'t tell its settings of light, so they stand here without numbers. orc upgrade brings that.');
      // The first picture of this view with this target is remembered, numbers only: without it nobody could say what was lost on the way.
      const now = readable(own.data, own.width, own.height, figure), book = path.join(game, '.orc/see/match.json');
      const key = crypto.createHash('sha256').update(target.bytes).update(JSON.stringify([play?.name ?? null, step, eye ?? null, width, height, level, scene, String(seed)])).digest('hex');
      let views = {};
      try { views = viewsOf(fs.readFileSync(book, 'utf8')); } catch { /* none yet: this is the first */ }
      const known = views[key] ?? null;
      const first = known?.first ?? { distance, readable: now };
      delete views[key];      // the view of this run goes to the end, and of the older ones the latest nineteen stay
      try {
        noLink(game, path.dirname(book));
        fs.mkdirSync(path.dirname(book), { recursive: true });
// Beside it first and then in its place: so it is never half written, and a link there is replaced and not followed.
        removeFile(`${book}.new`);
        fs.writeFileSync(`${book}.new`, `${JSON.stringify({ views: Object.fromEntries([...Object.entries(views).slice(-19), [key, { first, last: { distance } }]]) })}\n`, { flag: 'wx' });
        move(`${book}.new`, book);
      } catch { notes.push('This picture could not be remembered, so the next run can\'t say what was lost since.'); }
      matchInfo = { target: target.label, near, distance, ...(known && { before: { first: first.distance, last: known.last.distance } }), lost: lost(now, known ? first.readable : null), readable: { now, ...(known && { first: first.readable }) }, differences: list, areas: { game: areasOf(mine), target: areasOf(theirs) }, notes };
      lines.push(...matchLines(matchInfo));
      if (target.packed) hints.push({ where: target.packed, what: 'the target lies in the game\'s assets/, and orc publish packs what lies there', fix: 'Put it outside of the game\'s folder and name it there: orc see --match ../target.jpg' });
    } else if (target) lines.push('match: not compared, for there is nothing to see in the game\'s picture');
    return finish({ ...(several ? { looks } : looks[0]), width, height, pictures: looks.length, ...(seenOf && { unseen: seenOf }), ...(compareInfo && { compare: compareInfo }), ...(matchInfo && { match: matchInfo }), problems: [...empties, ...compareProblems], drawnIn: 'software' });
  } else {
    // How long it is shows only at its end: a play may wait for something. So a strip takes too many and drops some.
    const begin = at ?? 0, most = Math.min(begin + (long ?? Infinity), play ? longest(play) : begin + (long ?? 5 * STEPS));
    const reel = film ? await stage.film({ width, height, rate: STEPS / 2 }) : null, coded = [], all = Math.floor((most - begin) / 2) + 1;
    // The film so far lies there whole at any time: a kill that nobody can hear leaves it, too.
    let kept = 0, saved = 0, halted = false, savedAudio = false, wholeSaved = false;
    const save = (audio = null) => { removeFile(`${file}.new`); fs.writeFileSync(`${file}.new`, webm(coded, { width, height, long: coded.length * 2000 / STEPS, audio })); move(`${file}.new`, file); [kept, saved] = [coded.length, performance.now()]; };
    const cut = film && new Promise((done) => { ended(() => { if (coded.length) save(); halted = true; done('cut'); }); });
    let whole = most, expected = null;
    if (count && play) {
      // First without pictures, to learn how long it really is.
      while (!over && step < most) if (!await go(Math.min(300, most - step))) return finish();
      whole = step;
      expected = judged;      // the second time ends before the lines after the last step
      if (!await stage.do('again', onPage(play, scene))) return finish();
      if (leaves && !await stage.do('leaves', leaves)) return finish();
      if (eye && !await stage.do('look', ...eye)) return finish();
      [step, over] = [0, false];
    }
    // The first one is the beginning and the last one the very end.
    const stops = count ? [...new Set(Array.from({ length: count }, (_, i) => Math.round(begin + i * (whole - begin) / (count - 1))))] : null, blank = [], nothing = new Nothing(), bare = [];
    /** Takes them all. It gives an answer only when something went wrong. Once it is cut off, it writes and says nothing more. */
    const shoot = async () => {
      if (!await go(0)) return finish();      // files come before the first picture too
      while (step < begin && !over) if (!await go(Math.min(300, begin - step))) return finish();
      if (begin && over) throw stopped(`the play is over after ${(step / STEPS).toFixed(2)}s, and --at is ${(begin / STEPS).toFixed(2)}s`, 'Begin earlier.');
      const began = performance.now();
      for (let n = 0; ; n++) {
        png = await take();
        if (!png) return finish();
        // A film's pictures are too many to look at each one's colours; whether anything was drawn is known of all.
        if (count || !last.drawn.draws) { const e = emptiness(last, count ? await stage.colours(plain ? png : await stage.bare()) : { colours: 1, most: '' }); if (e) blank.push({ step, ...e }); }
        if (play && !eye) { const empty = nothingIn(last.drawn.bare, last.drawn.things, last.numbers.state); nothing.at(step, empty, last.drawn.things, () => last.camera); if (empty) bare.push(last); }
        const parts = reel ? await reel.add(png) : [];
        if (halted) return null;
        coded.push(...parts);
        if (!reel) taken.push({ png, step, label: `${step}  ${(step / STEPS).toFixed(2)}s  ${last.numbers.state}` });
        if (film && coded.length && performance.now() - saved > 2000) save();
        if (film && (n === 9 || n % 150 === 149) && n + 1 < all) {
          const each = (performance.now() - began) / (n + 1), left = each * (all - n - 1) / 1000, name = short(game, file);
          tell(`${n + 1} pictures in ${Math.round(each * (n + 1) / 1000)}s: ${play ? 'at most ' : ''}${all - n - 1} more, about ${left < 90 ? `${Math.ceil(left)}s` : `${Math.round(left / 60)} minutes`}. ${name} grows as it goes and can be played whenever you end this.${n === 9 && left > 30 ? ' Quicker: --level low, --size 320x180, or --for 2s.' : ''}`);
        }
        if (count ? n === stops.length - 1 : over || step >= most) break;
        if (!await go(count ? stops[n + 1] - step : Math.min(2, most - step))) return finish();
      }
      look = await stage.colours(plain ? png : await stage.bare());
      if (reel) {
        const parts = await reel.end();
        if (halted) return null;
        coded.push(...parts);
        let audio = null;
        const duration = coded.length * 2 / STEPS;
        if (sound) {
          audio = await stage.mixAudio({ begin, duration });
          if (halted) return null;
          if (!audio) return finish();
          if (audio.hints?.length) hints.push(...audio.hints);
          audioInfo = { events: audio.events.length, clipEvents: audio.clipEvents, hasSounds: audio.hasSounds, packets: audio.packets.length, sampleRate: audio.rate, channels: audio.channels };
        }
        save(audio);
        savedAudio = Boolean(audio);
        wholeSaved = true;
        ended(null);      // it is whole now, so there is nothing left to save
        if (soundEvents) {
          const rec = audio ?? await stage.do('soundEvents');
          if (halted) return null;
          if (!rec) return finish();
          const target = path.resolve(soundEvents);
          noLink(game, target);
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, `${JSON.stringify({ begin, end: step, stepRate: STEPS, clipBeginSeconds: round(begin / STEPS), clipDurationSeconds: round(duration), events: rec.events, ...(rec.clipped && { clipped: rec.clipped }) }, null, 2)}\n`);
          eventsFile = short(game, target);
        }
      }
      return null;
    };
    // Whoever ends orc often ends its browser in the same moment, and which of the two is heard first is chance.
    const moment = () => new Promise((done) => { setTimeout(done, 500); });
    const early = cut ? await Promise.race([shoot().catch(async (e) => {
      if (await Promise.race([cut, moment()]) === 'cut') return 'cut';
      if (e.name !== 'Stopped' && (stage.gone || !stage.browser?.isConnected())) return 'died';
      throw e;
    }), cut]) : await shoot();
    if (early === 'cut') {
      stage.hangs = true;      // it may be in the middle of a picture: nobody waits for that
      const name = short(game, file);
      const silentNote = kept && sound ? ', without sound (sound is mixed at the end)' : '';
      const eventsNote = soundEvents ? '; no --sound-events file was written' : '';
      lines.push(kept ? `CUT OFF after ${kept} of ${play ? 'at most ' : ''}${all} pictures: ${name} is a film of the first ${(kept * 2 / STEPS).toFixed(2)}s and can be played${silentNote}${eventsNote}` : `CUT OFF before the first picture was ready: there is no film${eventsNote}`);
      return { verdict: 'void', cut: true, ...(kept && { file: name, width, height }), ...(sound && { sound: false, soundOmitted: 'ended early before audio mix' }), ...(soundEvents && { soundEventsWritten: false }), pictures: kept, problems: [], lines };
    }
    if (early === 'died') {
      ended(null);
      if (!wholeSaved && coded.length > kept) save();
      stage.hangs = true;
      const name = short(game, file);
      const silentNote = kept && sound && !savedAudio ? ', without sound (sound is mixed at the end)' : '';
      const eventsNote = soundEvents ? '; no --sound-events file was written' : '';
      const what = wholeSaved
        ? `the browser ended before --sound-events was written; ${name} holds the whole film of ${(kept * 2 / STEPS).toFixed(2)}s (${kept} pictures)`
        : kept
          ? `the browser ended before the film was finished; ${name} holds the first ${(kept * 2 / STEPS).toFixed(2)}s (${kept} of ${play ? 'at most ' : ''}${all} pictures) and can be played${silentNote}${eventsNote}`
          : `the browser ended before the first picture was ready: there is no film${eventsNote}`;
      return { verdict: 'void', ...(kept && { file: name, width, height }), ...(sound && !savedAudio && { sound: false, soundOmitted: 'browser ended before audio mix' }), ...(soundEvents && { soundEventsWritten: false }), pictures: kept, problems: [{ where: 'browser', what, fix: 'Run the command again, or try a smaller --size, --level low, or --for to use less memory.' }], lines };
    }
    if (early) return early;
    if (expected) judged = expected;
    if (blank.length) empties.push({ where: `${blank.length} of the pictures, first after ${blank[0].step} steps`, what: blank[0].what, fix: blank[0].fix });
    // a film shows how long it is, and a strip has only single moments
    else if (film) { const hint = nothingHint(short(game, file), nothing.told()); if (hint) hints.push(hint); } else if (bare.length) hints.push(nothingInPictures(short(game, file), bare[0].drawn.things.total, bare[0].camera, bare.length, taken.length));
    if (reel) taken.length = coded.length;
    else fs.writeFileSync(file, await stage.sheet(taken, { width, height, columns: Math.min(taken.length, Math.ceil(Math.sqrt(taken.length))) }));
  }
  const empty = empties.length ? null : emptiness(last, look), { camera, drawn, numbers } = last;
  tellOf(file, look, `${taken.length} pictures of ${width} x ${height}, ${at ? `from step ${at} (${(at / STEPS).toFixed(2)}s) on, ` : ''}the last one `);
  if (audioInfo) {
    const rateKhz = `${audioInfo.sampleRate / 1000} kHz ${audioInfo.channels === 2 ? 'stereo' : `${audioInfo.channels} ch`}`;
    lines.push(!audioInfo.hasSounds ? `sound: the game has no sounds (${rateKhz} silent track)`
      : !audioInfo.clipEvents ? `sound: nothing was heard in this part (${rateKhz} silent track)`
        : `sound: ${audioInfo.clipEvents} ${audioInfo.clipEvents === 1 ? 'event' : 'events'} in clip (${audioInfo.events} total), ${rateKhz}`);
  }
  if (eventsFile) lines.push(`sound events: ${eventsFile}`);
  missing();
  return finish({ file: short(game, file), step, seconds: round(step / STEPS), width, height, pictures: taken.length, ...(audioInfo && { sound: audioInfo }), ...(eventsFile && { soundEvents: eventsFile }), camera, drawn, look, numbers, problems: empty ? [{ where: `the picture after ${step} steps`, ...empty }] : empties, drawnIn: 'software' });
}
