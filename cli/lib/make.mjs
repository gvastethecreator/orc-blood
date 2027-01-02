// orc make: a model out of a shape in the game's folder models/. The shape is a small Blood program for this computer (carve/), and never part of the game.
import fs from 'node:fs';
import path from 'node:path';
import { apart, plainly, refusals } from './apart.mjs';
import { readGlb } from './glb.mjs';
import { inLine } from './line.mjs';
import { model } from './model.mjs';
import { move, remove, removeFile } from './move.mjs';
import { GENERATOR, packed } from './pack.mjs';
import { filesIn, findGame, fromBlood } from './project.mjs';
import { options, stopped, tell } from './say.mjs';
import { dotsOf } from './png.mjs';
import { planted } from './tree.mjs';
import { BLOOD, clangHints, installs, judgeClang, runBlood } from './tools.mjs';
import { REPO } from './version.mjs';

const CARVE = path.join(REPO, 'carve'), MOST = 15 * 60;      // seconds that a shape's program may take: the largest pictures on a slow computer take some minutes
export { CARVE, MOST };
export const help = `orc make NAME [--draft] [--size 1024] [--triangles 9000] [--json]
  Makes assets/NAME.glb out of models/NAME.blood: a shape written as formulas, without any other program. Then it judges the
  file as orc model does, with eight pictures on a sheet. Look at the sheet, change the shape, make it again.
  The file has a struct with the file's name, Urn for urn.blood and RoofBeam for roof_beam.blood:
      @derive(Copy)
      pub struct Urn {}
      impl carve.Shape for Urn { fn room(..) .. fn body(..) .. fn paint(..) .. }
  A file with pub fn NAME() -> carve.Drawn makes a figure out of drawings instead: pictures of one character from eight sides,
  in models/looks/NAME (engine/docs/models.md, "A figure out of drawings"). Without --triangles it gets 20000.
  It runs what lies in models/ as a program on this computer: not in a game that you don't trust.
  engine/docs/models.md has a whole one and everything it can use. A figure's joints and movements stand in the same file.
  Of a figure it says in words what is wrong with how it moves, joint and second: a foot that slides while it stands, skin that tears, a jump at the seam.
  --draft        pictures of 512 and a third of the triangles: some seconds instead of half a minute, for finding the shape
  --size         points along one side of its pictures, 256 to 2048. A game shows 512 on low, 1024 on medium and 2048 on high
  --triangles    at most so many: 1000 for a small thing, 9000 for a pillar that one stands before, 25000 for a figure`;

/** The struct that a file has to have: roof_beam.blood gives RoofBeam. */
export const structOf = (name) => name.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join('');

/** Whether a file in models/ gives the numbers of a tree and no shape: `pub fn oak() -> carve.Tree`. */
export const isTree = (name, text) => new RegExp(`^pub fn ${name}\\(\\) *-> *carve\\.Tree\\b`, 'm').test(text);
/** Whether it gives the words to a figure out of drawings: `pub fn orc() -> carve.Drawn`. */
export const isDrawn = (name, text) => new RegExp(`^pub fn ${name}\\(\\) *-> *carve\\.Drawn\\b`, 'm').test(text);
export const SHEETS = ['body', 'body_relief', 'head', 'head_relief'];
/** The drawings of a figure as plain dots: [{ name, wide, high, dots }], or { problem }. */
export function sheetsOf(game, name) {
  const out = [], at = `models/looks/${name}`;
  for (const n of SHEETS) {
    const where = `${at}/${n}.png`;
    // no link in any of the folders either: what lies elsewhere is not the game's
    for (const f of ['models/looks', at, where]) if (kindOf(path.join(game, f))?.isSymbolicLink()) return { problem: { where: f, what: 'it is a link to somewhere else', fix: 'Put the folder or the file itself there.' } };
    const kind = kindOf(path.join(game, where));
    if (!kind) { if (n === 'body') return { problem: { where, what: 'it is not there, and this figure is cut out of it', fix: 'Draw it from eight sides: engine/docs/models.md, "A figure out of drawings".' } }; continue; }
    if (!kind.isFile() || kind.size > 64 * 1024 * 1024) return { problem: { where, what: 'it is no file, or larger than 64 MB', fix: 'Put a PNG there.' } };
    try { out.push({ name: n, ...dotsOf(fs.readFileSync(path.join(game, where)), 8192 * 4096) }); } catch (e) { return { problem: { where, what: plainly(e.message.split('\n')[0]), fix: 'Save it as a PNG in colour, 8 bits a channel, not interlaced.' } }; }
  }
  return { sheets: out };
}
/** The same small program for drawings: it reads their dots, which orc laid beside it, and nothing else. */
const FROM_DRAWINGS = (name, sheets, size, triangles) => `/// Written by orc make: cuts one figure out of its drawings, and writes one file, beside itself.
namespace made
pub fn main() -> u8 {
    provide { std.tasks.PoolTasks, std.sys.SystemFs, std.sys.SystemStdio } {
        try {
            let it = carve.drawn(models.${name}(), [${sheets.map((s) => `carve.Sheet { name: "${s.name}", wide: ${s.wide}, high: ${s.high}, dots: std.sys.Fs.read("${s.name}.dots")? }`).join(', ')}], ${size}, ${triangles}u32)?
            std.sys.Fs.write_atomic("${name}.part", it.part.view_of())?
            std.sys.Stdio.eprintln(it.said)
            0u8
        } catch {
            carve.Error { detail, .. } => { std.sys.Stdio.eprintln(detail) ; 1u8 },
            std.sys.IoError { .. } => { std.sys.Stdio.eprintln("its numbers can't be written: is there room on the disk?") ; 1u8 },
        }
    }
}
`;
const MAIN = (made, part) => `/// Written by orc make: makes one shape, and writes one file, beside itself. All it needs to know stands in here, so it asks for no arguments and no environment.
namespace made
pub fn main() -> u8 {
    // the game's shape is asked here, and only the cores of this computer are at hand
    let it = try { provide { std.tasks.PoolTasks } { ${made} } } catch {
        carve.Error { detail, .. } => { provide { std.sys.SystemStdio } { std.sys.Stdio.eprintln(detail) } ; return 1u8 }
    }
    provide { std.sys.SystemFs, std.sys.SystemStdio } {
        try { std.sys.Fs.write_atomic("${part}", it.part.view_of())? ; std.sys.Stdio.eprintln(it.said) ; 0u8 } catch {
            std.sys.IoError { .. } => { std.sys.Stdio.eprintln("its numbers can't be written: is there room on the disk?") ; 1u8 }
        }
    }
}
`;
/** What is in a shape's file that may not be there, whatever Blood says of its rights, or null. Every way to foreign code and to the names of C begins with
 *  an @ of its own, and a shape needs only two of them. And a file that gave itself the namespace of orc's own program would stand among its functions.
 *  Comments count too: so nobody has to know where one ends. */
export function beyond(text) {
  const at = /@(?!(?:derive|inline)\b).{0,20}/.exec(text), space = /\bnamespace\b(?!\s+models(?![\w.])).{0,20}/.exec(text);
  if (at) return [`it has ${plainly(at[0])} in it, and of the words with an @ a shape may use only @derive and @inline`, 'Leave it out, in comments too. A shape only reckons: engine/docs/models.md.'];
  if (space) return [`it has ${plainly(space[0])} in it, and every file in models/ is of the namespace models`, 'Begin the file with: namespace models. And use that word nowhere else, not in a comment either.'];
  return /^\s*namespace\s+models\b/m.test(text) ? null : ['it has no line that begins with: namespace models', 'Write it above everything but comments.'];
}
/** What to do about it when a shape's program ends with a word of its own. The words come from carve: make.blood and unwrapped.blood speak of the shape and of joints by hand, figure.blood and act.blood
 *  of lines and moves. `code` 1: it refused. Anything else: it broke off, and nobody knows in which part. */
export function mendOf(said, code = 1) {
  if (code !== 1) return 'Mend the shape or its movements. engine/docs/models.md shows both.';
  if (/^its numbers can't be written/.test(said)) return 'Make room there, and make it once more.';
  if (/^(?:its (?:room|grain|body|surface) |there is nothing:|sdf_v2:)/.test(said)) return 'Mend the shape. engine/docs/models.md says what room, body and grain have to be.';
  if (/^(?:(?:body|head)(?:_relief)?: |it has no sheet named body|tall has to be)/.test(said)) return 'Mend that drawing or number. engine/docs/models.md, "A figure out of drawings", says what a sheet has to be.';
  if (/^its tree /.test(said)) return 'Mend that number. engine/docs/models.md, "A tree", says what each of them is.';
  if (/^(?:it has a figure and bones or names|it has \d+ (?:joints|clips|bones)\b|its names are|the name of one of its clips|joint \d+ of its bones)/.test(said)) return 'Mend its bones, names, clips or pose. engine/docs/models.md shows all four.';
  return 'Mend its lines or moves. engine/docs/models.md says what each of them can do: "A figure that walks", and for blows and leaps "Blows, leaps, and things that open".';
}
const kindOf = (f) => fs.lstatSync(f, { throwIfNoEntry: false });
/** Whether a model is one that `generator` wrote (default: orc make). */
export const isOurs = (file, generator = GENERATOR) => {
  try {
    const st = fs.lstatSync(file);
    if (!st.isFile() || st.size > 128 * 1024 * 1024) return false;
    return readGlb(fs.readFileSync(file)).json.asset.generator === generator;
  } catch { return false; }
};
/** Refuses symlinks on orc's own paths and refuses to overwrite a target .glb not made by this command. */
export function ownTarget(game, name, { workDir = '.orc/make', generator = GENERATOR, command = 'orc make' } = {}) {
  const target = path.join(game, 'assets', `${name}.glb`);
  for (const f of ['.orc', '.orc/line', workDir, '.orc/see', `.orc/see/model-${name}.png`, `.orc/see/model-${name}-clips.png`, `.orc/see/points-${name}.png`, 'assets', `assets/${name}.glb`, 'models', `models/${name}.blood`]) {
    if (kindOf(path.join(game, f))?.isSymbolicLink()) throw stopped(`${f} is a link to somewhere else`, 'Put the folder or the file itself there.', f);
  }
  const old = kindOf(target);
  if (old && !(old.isFile() && isOurs(target, generator))) {
    throw stopped(`assets/${name}.glb is there already, and ${command} didn't make it`, 'It writes only over its own models. Give the shape another name, or move that file elsewhere.', `assets/${name}.glb`);
  }
  return target;
}
/** Brings a folder of orc's own to just these files. Only what changed is written, so that Blood builds only that anew; what was left by another
 *  orc or by a shape that is gone goes away. Never through a link. */
export function lay(at, files) {
  const folders = new Set(Object.keys(files).filter((f) => f.includes('/')).map((f) => f.split('/')[0]));
  for (const d of folders) {
    const folder = path.join(at, d);
    if (kindOf(folder) && !kindOf(folder).isDirectory()) removeFile(folder);
    fs.mkdirSync(folder, { recursive: true });
    for (const f of fs.readdirSync(folder)) if (!(`${d}/${f}` in files)) remove(path.join(folder, f));
  }
  // whatever else lies there, Blood and the shape's program must not follow it to somewhere else
  for (const f of fs.readdirSync(at)) if (kindOf(path.join(at, f)).isSymbolicLink()) remove(path.join(at, f));
  for (const [f, text] of Object.entries(files)) {
    const to = path.join(at, f), kind = kindOf(to);
    if (kind && !kind.isFile()) remove(to); else if (kind && fs.readFileSync(to).equals(Buffer.from(text))) continue;
    fs.writeFileSync(to, text);
  }
}

export async function make(argv) {
  const { named, plain } = options(argv, { draft: false, size: true, triangles: true }), game = findGame(), [name] = plain;
  const there = filesIn(path.join(game, 'models')).filter((f) => /^[a-z][a-z0-9_]*\.blood$/.test(f)).map((f) => f.slice(0, -6));
  if (plain.length !== 1) throw stopped('it needs the name of one shape', there.length ? `models/ has: ${there.join(', ')}. For example: orc make ${there[0]}` : 'Write one first: models/urn.blood. engine/docs/models.md shows how.');
  if (!/^[a-z][a-z0-9_]*$/.test(name) || /__|_$/.test(name)) throw stopped(`${name} is no name for a shape`, 'Small letters, digits and _, as in roof_beam. Without .blood.');
  if (there.includes('package')) throw stopped('models/package.blood can\'t be there', 'orc make writes that file itself. A shape needs another name.', 'models/package.blood');
  if (!there.includes(name)) throw stopped(`there is no models/${name}.blood`, there.length ? `models/ has: ${there.join(', ')}.` : 'Write it first. engine/docs/models.md shows how.');
  const whole = (k, from, to, other) => { const n = named[k] === undefined ? other : Number(named[k]); if (!Number.isInteger(n) || n < from || n > to) throw stopped(`--${k} is a whole number from ${from} to ${to}`, `For example: --${k} ${other}`); return n; };
  const words = fs.readFileSync(path.join(game, 'models', `${name}.blood`), 'utf8'), drawn = isDrawn(name, words);
  const many = whole('triangles', 100, 200000, drawn ? 20000 : 9000), size = whole('size', 256, 2048, named.draft ? 512 : 1024), triangles = named.draft ? Math.max(100, Math.round(many / 3)) : many;
  const clang = judgeClang();
  if (!clang.ok) throw stopped(`making a model needs ${clang.need}, and ${clang.found ? `this computer has ${clang.found}` : 'this computer has none'}`, `Install it: ${installs('clang')}`, 'clang');

  // refused before anything is built: what orc would have to follow, or write over
  const tree = isTree(name, words);
  if (tree && (named.triangles !== undefined || named.size !== undefined || named.draft)) throw stopped(`${name} is a tree, and --draft, --size and --triangles are for shapes`, 'Say it in the file: twigs, cards and card. engine/docs/models.md, "A tree".');
  const files = tree ? [name, `${name}_leaf`, `${name}_litter`] : [name], target = path.join(game, 'assets', `${name}.glb`), own = () => { for (const f of files) ownTarget(game, f); };

  own();
  const made = await inLine(game, 'orc make', async () => {
    own();      // it may have waited long for its turn
    const at = path.join(game, '.orc/make'), program = path.join(at, process.platform === 'win32' ? 'shape.exe' : 'shape'), part = path.join(at, `${name}.part`);
    // read once: what is looked through is what is built. All of them, for all are built together
    const shapes = there.map((n) => [`models/${n}.blood`, fs.readFileSync(path.join(game, 'models', `${n}.blood`), 'utf8')]);
    for (const [where, text] of shapes) { const wrong = beyond(text); if (wrong) return { problems: [{ where, what: wrong[0], fix: wrong[1] }] }; }
    const art = drawn ? sheetsOf(game, name) : { sheets: [] };
    if (art.problem) return { problems: [art.problem] };
    lay(at, {
      'workspace.blood': `Workspace {\n    toolchain: "${BLOOD}"\n    members: ["carve", "models", "made"]\n}\n`,
      ...Object.fromEntries(filesIn(CARVE).filter((f) => /^\w+\.blood$/.test(f) && !f.endsWith('_tests.blood')).map((f) => [`carve/${f}`, fs.readFileSync(path.join(CARVE, f))])),
      // the shapes may reckon, and nothing else: Blood refuses to build one that takes itself more than this
      'models/package.blood': 'Package {\n    name: "models"\n    caps: [.Clock, .Scheduler]\n    deps: [Dep { name: "carve", caps: [.Clock, .Scheduler] }]\n}\n',
      ...Object.fromEntries(shapes),
      // this one is orc's, and the only one that may write a file
      'made/package.blood': 'Package {\n    name: "made"\n    caps: [.Fs, .Stdio, .Clock, .Scheduler]\n    deps: [Dep { name: "carve", caps: [.Clock, .Scheduler] }, Dep { name: "models", caps: [.Clock, .Scheduler] }]\n}\n',
      'made/main.blood': drawn ? FROM_DRAWINGS(name, art.sheets, size, triangles) : MAIN(tree ? `carve.planted(models.${name}())?` : `carve.made(models.${structOf(name)} {}, ${size}, ${triangles}u32)?`, `${name}.part`),
    });
    for (const f of [program, part]) removeFile(f);
    const r = await runBlood(['--json', 'build', 'made.main', '--release', '-o', program], { cwd: at });
    if (r.code !== 0 || !fs.existsSync(program)) {
      const said = fromBlood(at, r);
      if (!tree && !drawn && !new RegExp(`struct ${structOf(name)}\\b`).test(fs.readFileSync(path.join(game, 'models', `${name}.blood`), 'utf8'))) return { problems: [{ where: `models/${name}.blood`, what: `it has no struct ${structOf(name)}`, fix: `Write: @derive(Copy) pub struct ${structOf(name)} {} and impl carve.Shape for ${structOf(name)}. See engine/docs/models.md.` }] };
      return { problems: said };
    }
    // its numbers can be large: they never stay, whatever happens
    try {
      for (const s of art.sheets) { const f = path.join(at, `${s.name}.dots`); removeFile(f); fs.writeFileSync(f, s.dots); }
      const from = performance.now(), ran = await apart(program, [], { cwd: at, seconds: MOST });
      if (ran.late) return { problems: [{ where: `models/${name}.blood`, what: `its program wasn't through after ${MOST / 60} minutes, so orc ended it`, fix: 'Look for a loop without an end in the shape. Or make its grain coarser, or try --draft.' }] };
      if (ran.code !== 0) {
        const said = refusals(ran);
        return { problems: (said.length ? said : [`the shape's program ended with ${ran.code ?? ran.signal}`]).map((what) => ({ where: `models/${name}.blood`, what, fix: mendOf(what, ran.code) })) };
      }
      if (tree) {
        let made;
        try { made = planted(name, fs.readFileSync(part), [path.join(game, 'models/looks', name), path.join(game, 'models/looks'), path.join(CARVE, 'looks/oak')]); } catch (e) { return { problems: [{ where: `models/${name}.blood`, what: plainly(e.message.split('\n')[0]), fix: 'Mend its numbers, or its pictures in models/looks. engine/docs/models.md, "A tree".' }] }; }
        own();
        fs.mkdirSync(path.dirname(target), { recursive: true });
        for (const f of made) { const fresh = path.join(at, `${f.name}.glb`); removeFile(fresh); fs.writeFileSync(fresh, f.bytes); move(fresh, path.join(game, 'assets', `${f.name}.glb`)); }
        tell(`made assets/${name}.glb, ${name}_leaf.glb and ${name}_litter.glb in ${((performance.now() - from) / 1000).toFixed(1)}s`);
        return { file: target, moved: {}, speeds: {}, hints: clangHints(`${r.err}\n${r.out}`), lines: made.flatMap((f) => f.told) };
      }
      let glb;
      try { glb = await packed([[name, part]]); } catch (e) {
        return { problems: [{ where: `models/${name}.blood`, what: plainly(e.message.split('\n')[0]), fix: 'Mend its bones, names, clips or pose. engine/docs/models.md shows all four.' }] };
      }
      // once more, for building took a while; and whole or not at all
      own();
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const fresh = path.join(at, `${name}.glb`);
      removeFile(fresh);
      fs.writeFileSync(fresh, glb.bytes);
      move(fresh, target);
      tell(`made assets/${name}.glb in ${((performance.now() - from) / 1000).toFixed(1)}s`);
      return { file: target, moved: glb.moved, speeds: glb.speeds, strides: glb.strides, clips: glb.clips, hints: clangHints(`${r.err}\n${r.out}`), lines: [...ran.err.split('\n').filter((l) => /made into/.test(l)).map((l) => plainly(l)), ...glb.told] };
    } finally { removeFile(part); for (const s of art.sheets) removeFile(path.join(at, `${s.name}.dots`)); }
  });
  if (made.problems) return { verdict: 'fail', problems: made.problems, lines: [] };
  // its own turn in the line: it draws with the viewer
  const answer = await model([made.file], { clips: made.clips });
  return { ...answer, hints: [...made.hints, ...(answer.hints ?? [])], file: `assets/${name}.glb`, ...(Object.keys(made.moved).length && { moves: made.moved }), ...(Object.keys(made.speeds).length && { speeds: made.speeds, strides: made.strides }), lines: [...made.lines, ...(answer.lines ?? [])] };
}
