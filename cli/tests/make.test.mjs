// orc make, with the very examples of docs/models.md: what the guide shows has to work as it stands there. Needs clang 16 and a browser.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { apart, plainly, refusals } from '../lib/apart.mjs';
import { measure, readGlb } from '../lib/glb.mjs';
import { jpeg } from '../lib/jpeg.mjs';
import { beyond, isOurs, lay, mendOf, structOf } from '../lib/make.mjs';
import { packed } from '../lib/pack.mjs';
import { judgeClang } from '../lib/tools.mjs';
import { game, says } from './kit.mjs';

const GUIDE = fs.readFileSync(path.join(import.meta.dirname, '../../docs/models.md'), 'utf8'), shown = (kind) => new RegExp(`\`\`\`${kind}\n([^]*?)\`\`\``).exec(GUIDE)[1];
const clang = judgeClang(), skip = !clang.ok && `needs ${clang.need}`;
const shape = (name, body, more = '') => `namespace models
@derive(Copy)
pub struct ${name} {}
impl carve.Shape for ${name} {
    fn room(f: Self) -> (carve.V3, carve.V3) { (carve.at3(-1.0, -0.1, -0.4), carve.at3(1.0, 1.7, 0.4)) }
    fn body(f: Self, p: carve.V3) -> f32 { ${body} }
    fn paint(f: Self, at: carve.Place) -> carve.Paint { carve.Paint { color: carve.V3.srgb(150u8, 100u8, 60u8) } }
${more}}
`;
const strider = (name, more) => shape(name, `{ let q = carve.at3(p.x.abs(), p.y, p.z)
        carve.low(carve.sdf_capsule(p, carve.at3(0.0, 0.86, 0.0), carve.at3(0.0, 1.5, 0.0), 0.12), carve.low(carve.sdf_capsule(q, carve.at3(0.10, 0.82, 0.0), carve.at3(0.10, 0.09, 0.0), 0.05), carve.sdf_capsule(q, carve.at3(0.10, 0.04, -0.03), carve.at3(0.10, 0.04, 0.12), 0.035))) }`, more);
const g = game(({ write }) => {
  write('models/baluster.blood', shown('blood'));
  write('models/little_man.blood', shape('LittleMan', 'carve.low(carve.sdf_capsule(p, carve.at3(0.0, 0.2, 0.0), carve.at3(0.0, 1.4, 0.0), 0.18), carve.sdf_capsule(p, carve.at3(0.1, 1.4, 0.0), carve.at3(0.7, 1.4, 0.0), 0.07))', shown('blood part') + shown('blood moves')));
  write('models/strider.blood', strider('Strider', shown('blood figure')));
  // the same one with the guide's acts in place of its gaits
  write('models/striker.blood', strider('Striker', shown('blood figure').replace(/^ {8}moves: \[.*\]\n/m, () => shown('blood acts'))));
  // three faults in three clips
  write('models/faulty.blood', strider('Faulty', shown('blood figure').replace(/^ {8}moves: \[.*\]\n/m, () => '        moves: [.Act("Grab", 1.0, [carve.Key { at: 0.5, does: [.Put("arm.L", (0.2, 4.0, 0.0))] }]), .Go("Race", .Trot, 60.0), .Act("Wave", 1.0, [carve.Key { at: 0.5, does: [.Turn("cheest", 0.0, 9.0, 0.0)] }])]\n')));
  // a snake of 18 points on the ground, the guide's coil in its only key
  write('models/coiler.blood', `namespace models
@derive(Copy)
pub struct Coiler {}
impl carve.Shape for Coiler {
    fn room(f: Self) -> (carve.V3, carve.V3) { (carve.at3(-0.3, -0.1, -0.2), carve.at3(0.3, 0.3, 2.4)) }
    fn body(f: Self, p: carve.V3) -> f32 { carve.sdf_capsule(p, carve.at3(0.0, 0.05, 0.0), carve.at3(0.0, 0.05, 2.21), 0.05) }
    fn paint(f: Self, at: carve.Place) -> carve.Paint { carve.Paint { color: carve.V3.srgb(90u8, 100u8, 60u8) } }
    fn figure(f: Self) -> Option<carve.Figure> {
        let (arc, turns): (f32, Vec<carve.Do>) = (20.0, [])
${shown('blood coil')}
        .Some(carve.Figure {
            lines: [carve.Line { name: "spine", does: .Swim, points: [(0.0, 0.05, 0.13 * i.to_f32()) for i in 0..18i32], thick: 0.05 }],
            moves: [.Act("Coil", 1.0, [carve.Key { at: 1.0, does: turns }])],
        })
    }
}
`);
  write('models/two_ways.blood', shape('TwoWays', 'carve.sdf_sphere(p, 0.05)', shown('blood figure') + shown('blood part')));
  // what would once have been its movements: nothing of a game's JavaScript is ever run (a safety reader's way out of Node's vm)
  write('models/little_man.clips.mjs', `import fs from 'node:fs'; fs.writeFileSync('ran', 'x'); import('x').catch((e) => e.constructor.constructor('return process')().exit(9)); export default {};`);
  write('models/misnamed.blood', shape('Misnamed', 'carve.sdf_capsule(p, carve.at3(0.0, 0.2, 0.0), carve.at3(0.0, 1.4, 0.0), 0.18)', (shown('blood part') + shown('blood moves')).replaceAll('"arm.L"', '"arm.l"')));
  write('models/too_large.blood', shape('TooLarge', 'carve.sdf_sphere(p, 0.8)'));
  write('models/nothing.blood', shape('Nothing', 'p.length() + 1.0'));
  write('models/other.blood', shape('Another', 'carve.sdf_sphere(p, 0.05)'));
});
after(() => g.end());

test('what to do about a refusal goes by what was refused', () => {
  const shape = /room, body and grain/, joints = /bones, names, clips or pose/, moves = /^Mend its lines or moves/;
  for (const [said, way] of [
    ['its room is empty: the first corner has to be the lowest in x, y and z, the second the highest', shape], ['its body reaches the side +y of its room: make the room larger there, or the shape smaller', shape], ['there is nothing: body is nowhere below 0 in its room, or thinner than its grain of 0.01 m', shape],
    ['it has 300 joints: at most 256', joints], ['joint 3 of its bones hangs on number 7: the first has -1, every other one hangs on one before it', joints],
    ['in Strike at 0.4 s arm.L is 0.07 m too short for where it has to be, for it reaches 0.52 m: a nearer place, or the body nearer to it with .Body', moves], ['Strike speaks of a joint cheest, and it has none of that name. It has hips, chest', moves],
    ['Walk is too fast at 6.0 metres a second for legs of 0.69 m: at most 5.18', moves], ['its line tail has 1 points: it needs 2 to 40', moves], ['it has 41 lines: 1 to 40', moves], ['the name of one of its moves has 0 letters: 1 to 64', moves],
  ]) assert.match(mendOf(said), way, said);
  assert.match(mendOf('panicked', 134), /shape or its movements/);
});

test('a shape may use @derive and @inline and the namespace models, and nothing beyond', () => {
  assert.equal(beyond('/// An urn.\nnamespace models\n@derive(Copy)\npub struct Urn {}\n@inline priv fn f() {}'), null);
  for (const text of ['@export("write") pub fn f() {}', 'let a = 1 ; @c_fn fn f() {}', '@ export("write") fn f() {}', '@\nexport("write") fn f() {}', '@intrinsic("load")', '@derived', '// @export']) assert.match(`${beyond(`namespace models\n${text}`)}`, /only @derive and @inline/, text);
  for (const text of ['namespace made', 'namespace std.sys', 'namespace models.sub', 'namespace modelsx', 'namespace\nmade', 'namespace/**/made', '// namespace models\nnamespace carve', 'namespace models\nnamespace made']) assert.match(`${beyond(text)}`, /of the namespace models/, text);
  assert.match(`${beyond('pub struct Urn {}')}`, /no line that begins with/);
});

test('the struct has the name of its file', () => assert.deepEqual(['urn', 'roof_beam', 'arch2_left'].map(structOf), ['Urn', 'RoofBeam', 'Arch2Left']));

test('a picture of one colour, of noise and of an odd size is a whole JPEG in passes', () => {
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 16 & 255;
  for (const [side, point] of [[64, () => 200], [64, next], [33, next], [16, () => 0]]) for (const kind of ['color', 'relief', 'surface']) {
    const b = jpeg(Uint8Array.from({ length: side * side * 3 }, point), side, side, kind), at = b.indexOf(Buffer.from([255, 0xc2]));
    if (point === next) assert.ok(b.length > side * side / 2, 'noise takes room');
    assert.equal(b.readUInt16BE(0), 0xffd8);
    assert.equal(b.readUInt16BE(b.length - 2), 0xffd9);
    assert.deepEqual([b.readUInt16BE(at + 5), b.readUInt16BE(at + 7)], [side, side]);
  }
});

test('wrong names and numbers are told before anything is built', async () => {
  for (const [args, what] of [[[], /needs the name/], [['Urn'], /no name for a shape/], [['urn'], /there is no models\/urn\.blood/], [['baluster', '--size', '9'], /--size is a whole number/], [['baluster', '--triangles', 'many'], /--triangles/]]) {
    const { code, json } = await g.orc('make', ...args, '--json');
    assert.equal(code, 2);
    assert.match(JSON.stringify(json), what);
  }
});

test('the guide\'s baluster becomes a closed model with three pictures', { skip }, async () => {
  const { code, json } = await g.orc('make', 'baluster', '--draft', '--json');
  assert.equal(code, 0, JSON.stringify(json));
  const { facts } = measure(readGlb(g.read('assets/baluster.glb')));
  assert.equal(facts.openEdges, 0);
  assert.ok(facts.triangles > 2000 && facts.triangles <= 3000, `${facts.triangles} triangles`);
  assert.equal(g.read('assets/baluster.glb').toString('latin1').match(/image\/jpeg/g).length, 3);
  // two bytes for each number of a corner, and pictures that weigh little
  assert.equal(readGlb(g.read('assets/baluster.glb')).json.accessors.find((a) => a.type === 'SCALAR').componentType, 5123);
  assert.ok(g.read('assets/baluster.glb').length < 500e3, `${g.read('assets/baluster.glb').length} bytes`);
  assert.ok(fs.existsSync(g.file('.orc/see/model-baluster.png')));
});

test('the guide\'s joints and clips become a figure', { skip }, async () => {
  const { code, json } = await g.orc('make', 'little_man', '--draft', '--json'), told = JSON.stringify(json);
  assert.equal(code, 0, told);
  assert.match(told, /Idle/);
  assert.match(told, /Wave/);
  assert.deepEqual(json.moves, { Idle: ['hips', 'chest'], Wave: ['arm.L'] }, told);
  assert.ok(!fs.existsSync(g.file('ran')) && !fs.existsSync(g.file('models/ran')) && !fs.existsSync(g.file('.orc/make/ran')));
});

test('the guide\'s lines become a figure that walks and runs', { skip }, async () => {
  const { code, json } = await g.orc('make', 'strider', '--draft', '--json'), told = JSON.stringify(json);
  assert.equal(code, 0, told);
  assert.deepEqual(json.speeds, { Walk: 1.2, Run: 3 }, told);
  assert.match(json.strides.Walk, /^g\.strider\.stride\("Walk", \d+\.\d+, \d+\.\d+, 0\.0\)$/, told);
  for (const joint of ['hips', 'chest', 'head', 'arm.L.upper', 'leg.L.upper', 'leg.R.foot']) assert.ok(json.moves.Walk.includes(joint), `${joint}: ${told}`);
  const { json: doc } = readGlb(fs.readFileSync(g.file('assets/strider.glb')));
  assert.deepEqual(doc.animations.map((a) => a.name), ['Walk', 'Run']);
  assert.equal(doc.skins[0].joints.length, 19);
});

test('the guide\'s blow becomes a clip that is played once, and its feet are known', { skip }, async () => {
  const { code, json } = await g.orc('make', 'striker', '--draft', '--json'), told = JSON.stringify(json);
  assert.equal(code, 0, told);
  assert.deepEqual(json.speeds, { Walk: 1.2 }, told);
  assert.ok(json.moves.Strike.includes('arm.R.upper'), told);
  const { json: doc } = readGlb(fs.readFileSync(g.file('assets/striker.glb')));
  assert.deepEqual(doc.animations.map((a) => a.name), ['Idle', 'Walk', 'Strike']);
  assert.deepEqual(doc.skins[0].extras.feet.map((j) => doc.nodes[j].name), ['leg.L.foot', 'leg.R.foot']);
});

test('the guide\'s coil lays a snake in a ring, and the joint behind it stays where it was', { skip }, async () => {
  const { code, json } = await g.orc('make', 'coiler', '--draft', '--json'), told = JSON.stringify(json);
  assert.equal(code, 0, told);
  const { json: doc, bin } = readGlb(fs.readFileSync(g.file('assets/coiler.glb'))), clip = doc.animations.find((a) => a.name === 'Coil');
  // the last moment of each joint, one hanging on the other
  const last = (node, where, rest) => {
    const c = clip.channels.find((x) => x.target.node === node && x.target.path === where);
    if (!c) return rest;
    const a = doc.accessors[clip.samplers[c.sampler].output], v = doc.bufferViews[a.bufferView], wide = rest.length, from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + (a.count - 1) * wide * 4;
    return rest.map((_, i) => new DataView(bin.buffer, bin.byteOffset, bin.length).getFloat32(from + i * 4, true));
  };
  const turned = ([x, y, z, w], [a, b, c]) => { const t = [2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)]; return [a + w * t[0] + y * t[2] - z * t[1], b + w * t[1] + z * t[0] - x * t[2], c + w * t[2] + x * t[1] - y * t[0]]; };
  const after_ = ([a, b, c, d], [x, y, z, w]) => [d * x + a * w + b * z - c * y, d * y - a * z + b * w + c * x, d * z + a * y - b * x + c * w, d * w - a * x - b * y - c * z];
  const up = (i) => doc.nodes.findIndex((n) => n.children?.includes(i)), place = (i, still) => {
    if (i < 0) return { p: [0, 0, 0], q: [0, 0, 0, 1] };
    const n = doc.nodes[i], on = place(up(i), still), t = n.translation ?? [0, 0, 0], r = n.rotation ?? [0, 0, 0, 1], by = turned(on.q, still ? t : last(i, 'translation', t));
    return { p: on.p.map((x, k) => x + by[k]), q: after_(on.q, still ? r : last(i, 'rotation', r)) };
  };
  const far = (name) => { const i = doc.nodes.findIndex((n) => n.name === name), [a, b] = [place(i, true).p, place(i, false).p]; return Math.hypot(...a.map((x, k) => x - b[k])); };
  assert.ok(far('spine.14') < 0.01, `joint 14 went ${far('spine.14')} m`);
  assert.ok(far('spine.7') > 0.3, `joint 7 went ${far('spine.7')} m`);
});

test('what is wrong with a shape is said in its own words, and no file is left', { skip }, async () => {
  for (const [name, what] of [['too_large', /reaches the side .[xyz] of its room/], ['nothing', /there is nothing/], ['other', /no struct Other/], ['misnamed', /the clip Wave moves nothing/], ['two_ways', /a figure and bones or names as well/]]) {
    const { code, json } = await g.orc('make', name, '--json');
    assert.equal(code, 1, name);
    assert.ok(says(json, new RegExp(`models/${name}\\.blood`), what), JSON.stringify(json.problems));
    assert.ok(!fs.existsSync(g.file(`assets/${name}.glb`)));
    assert.ok(!fs.existsSync(g.file(`.orc/make/${name}.part`)));
  }
});

test('all that is wrong with the movements is told in one run', { skip }, async () => {
  const { code, json } = await g.orc('make', 'faulty', '--json');
  assert.equal(code, 1);
  const told = [/^in Grab at 0\.5 s arm\.L is \d\.\d\d m too short for where it has to be, for it reaches 0\.\d{1,3} m: /, /^Race is too fast at 60\.0 metres a second for legs of 0\.\d{1,3} m: at most \d+\.\d{1,2}$/, /^Wave speaks of a joint cheest, /];
  assert.equal(json.problems.length, told.length, JSON.stringify(json.problems));
  for (const [i, what] of told.entries()) assert.match(json.problems[i].what, what);
  assert.ok(json.problems.every((p) => p.where === 'models/faulty.blood' && /^Mend its lines or moves/.test(p.fix)));
});

test('of what broke off by itself only the last line is told', () => {
  assert.deepEqual(refusals({ code: 1, err: 'one\ntwo\n' }), ['one', 'two']);
  assert.deepEqual(refusals({ code: 134, err: 'at work\npanicked\n' }), ['panicked']);
  assert.deepEqual(refusals({ code: 1, err: '' }), []);
});

/** The numbers that a shape's program would write for one triangle with two joints. `clips`: [[name, seconds, [[kinds, ...numbers], ...], held]], one row for each joint; `held`: [joint, from, to, 1 + the joint that it holds], and the metres a second. */
const part = (names, clips = [], ups = [-1, 0], arms = []) => {
  const size = 16, u = (...x) => Buffer.from(Uint32Array.from(x).buffer), n = (...x) => Buffer.from(Float32Array.from(x).buffer), text = (s) => [u(Buffer.byteLength(s)), Buffer.from(s)];
  const b = [u(3, 3, size, ups.length), n(0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1), u(0, 1, 2), Buffer.alloc(size * size * 9, 128)];
  for (let i = 0; i < 3; i++) b.push(u(0), n(1, 0, 0, 0));
  for (const up of ups) b.push(u(up + 1), n(0, 1, 0));
  b.push(...text(names), u(clips.length));
  for (const [name, seconds, rows, held = [], speed = 0, round = 0, lands = held[0]?.[1] % 1 || 0] of clips) { b.push(...text(name), n(seconds, speed, lands), u(round, 2, held.length)); for (const [joint, ...x] of held) b.push(u(joint), n(...x.slice(0, 2)), u(x[2] ?? 0)); for (const [kinds, ...x] of rows) b.push(u(kinds), n(...x)); }
  b.push(u(arms.length, ...arms.flat()));
  const file = g.file(`${parts++}.part`);
  fs.writeFileSync(file, Buffer.concat(b));
  return [['thing', file]];
};
let parts = 0;

test('names, joints and movements that don\'t fit are told in words', async () => {
  const good = ['Idle', 1, [[2, 0, 0, 0, 0, 0.5, 0], [1, 0, 0, 0, 90, 0, 0]]], { bytes, told } = await packed(part('hips chest', [good])), { json } = readGlb(bytes);
  assert.deepEqual(json.animations[0].channels.map((c) => [c.target.node, c.target.path]), [[0, 'translation'], [1, 'rotation']]);
  assert.ok(told.includes('Idle: 1 s, moves hips, chest'), told.join());
  // the line for the game: heights a second, seconds in a round, the second at which that foot lands; the triangle is 1 high
  const walk = await packed(part('hips chest', [['Walk', 0.8, good[2], [[1, 0.375, 0.9]], 1.54]]));
  assert.deepEqual({ ...walk.strides }, { Walk: 'g.thing.stride("Walk", 1.54, 0.8, 0.3)' });
  // a snake or a bird holds no foot and needs the line as well, and so does one that walks with a hand on something; what stays where it is gets none
  const creep = await packed(part('hips chest', [['Creep', 0.8, good[2], [], 1.54, 1], ['Coil', 0.8, good[2], [], 0, 2]]));
  assert.deepEqual({ ...creep.strides }, { Creep: 'g.thing.stride("Creep", 1.54, 0.8, 0.0)' });
  assert.ok(creep.told.some((l) => /so that it moves as fast as it goes: g\.thing\.stride\("Creep"/.test(l)), creep.told.join());
  assert.deepEqual({ ...(await packed(part('hips chest', [['Carry', 0.8, good[2], [[1, 0, 1, 1]], 1.54, 1, 0.25]]))).strides }, { Carry: 'g.thing.stride("Carry", 1.54, 0.8, 0.2)' });
  assert.deepEqual({ ...walk.speeds }, { Walk: 1.54 });
  // the file says which joints are feet, and that a snake has none; of one whose movements are written by hand nobody knows
  const feet = async (...clips) => readGlb((await packed(part('hips chest', clips))).bytes).json.skins[0].extras?.feet;
  assert.deepEqual(await feet(['Walk', 1, good[2], [[1, 0, 0.6]], 1, 1], ['Strike', 1, good[2], [[0, 0, 0.5], [1, 0, 1]], 0, 2]), [1]);
  assert.deepEqual(await feet(['Walk', 1, good[2], [[1, 0, 0.6], [0, 0, 1, 2]], 1, 1]), [1], 'a hand that holds something is no foot');
  assert.deepEqual(await feet(['Walk', 1, good[2], [[1, 0, 0.6]], 1, 1], good), [1], 'a clip by hand beside a gait takes nothing away');
  assert.deepEqual(await feet(['Coil', 1, good[2], [], 0, 2]), []);
  assert.equal(await feet(good), undefined);
  // and which are arms, from the upper arm to the hand
  const arms = async (...list) => readGlb((await packed(part('upper lower hand', [['Strike', 1, [...good[2], [0]], [], 0, 2]], [-1, 0, 1], list))).bytes).json.skins[0].extras.arms;
  assert.deepEqual(await arms([0, 1, 2]), [[0, 1, 2]]);
  assert.equal(await arms(), undefined);
  await assert.rejects(arms([0, 1, 3]), /one of its arms has a joint that can't be/);
  for (const [names, clips, what] of [
    ['hips', [], /2 bones and 1 names/], ['hips chest arm', [], /2 bones and 3 names/], ['hips hips', [], /two of its joints are called hips/], ['hips ', [], /one of its names is ""/],
    ['hips chest', [['Idle', 1, [[0], [0]]]], /the clip Idle moves nothing/], ['hips chest', [['Idle', 0, [[0], [0]]]], /takes 0 seconds/], ['hips chest', [['Idle', NaN, [[0], [0]]]], /takes NaN seconds/],
    ['hips chest', [['\u001b[2J', 1, [[0], [0]]]], /a name has 1 to 64 plain letters/], ['hips chest', [good, good], /two of its clips are called Idle/],
    ['hips chest', [['Idle', 1, [[1, 0, 0, NaN, 0, 0, 0], [0]]]], /Idle gives hips a place that is no number/], ['hips chest', [['Idle', 1, [[1, 0, 0]]]], /.*/],
    ['hips chest', [['Idle', 1, [[4, 0, 0, 0, 0, 0, 0, 0, 1], [0]]]], /Idle gives hips a turn that is none/],
    ['hips chest', [['Idle', 1, good[2], [[2, 0, 1]]]], /holds a joint that can't be/], ['hips chest', [['Idle', 1, good[2], [[1, 0.5, 0.5]]]], /holds a joint that can't be/], ['hips chest', [['Idle', 1, good[2], [[1, 0, 1, 3]]]], /holds a joint that can't be/], ['hips chest', [['Idle', 1, good[2], [[1, 0, 1, 2]]]], /holds a joint that can't be/], ['hips chest', [['Idle', 1, good[2], [[1, NaN, 1]]]], /holds a joint that can't be/], ['hips chest', [['Idle', 1, good[2], [[1, 0, 1, 0x80000000]]]], /holds a joint that can't be/],
  ]) await assert.rejects(packed(part(names, clips)), what, names);
});

test('a picture whose thread ends without a word is an error and no waiting', () => {
  const dies = 'data:text/javascript,import{isMainThread}from"node:worker_threads";if(!isMainThread)process.exit(3)', file = part('hips chest')[0][1];
  const r = spawnSync(process.execPath, ['--import', dies, '--input-type=module', '-e', `import { packed } from ${JSON.stringify(new URL('../lib/pack.mjs', import.meta.url).href)}; await packed([['thing', ${JSON.stringify(file)}]]).catch((e) => console.log(e.message));`], { encoding: 'utf8', timeout: 20000 });
  assert.match(r.stdout, /its thread ended with 3/);
});

test('a program of a game sees nothing of the person\'s environment, and has an end', async () => {
  const js = (text, more = {}) => apart(process.execPath, ['-e', text], { seconds: 20, ...more });
  const saved = { ORC_TRY_SECRET: process.env.ORC_TRY_SECRET, NODE_V8_COVERAGE: process.env.NODE_V8_COVERAGE };
  process.env.ORC_TRY_SECRET = 'x';
  process.env.NODE_V8_COVERAGE = g.file('coverage');
  try {
    // Even a failing test must not print what came from the person's environment.
    const read = `const seen = Object.entries(process.env).map(([k, v]) => [k, v === '' || v === '.' ? v : 'set']);
      console.log(JSON.stringify(seen));`;
    const seen = JSON.parse((await js(read)).out);
    const extra = seen.filter(([k]) => !/^(SystemRoot|windir|__CF_USER_TEXT_ENCODING)$/i.test(k));
    assert.deepEqual(Object.fromEntries(extra), process.platform === 'win32' ? {
      TEMP: '.', TMP: '.', HOMEDRIVE: '', HOMEPATH: '', LOGONSERVER: '', PATH: '', SYSTEMDRIVE: '', USERDOMAIN: '', USERNAME: '', USERPROFILE: '',
    } : {});
  } finally {
    for (const [k, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[k];
      else process.env[k] = value;
    }
  }
  assert.equal((await js('for (;;);', { seconds: 0.5 })).late, true);
  const loud = await js('for (;;) require("fs").writeSync(1, "x".repeat(65536));', { most: 1e6 });
  assert.ok(loud.much && loud.out.length <= 1e6);
  assert.ok((await js('for (let i = 0; i < 99; i++) require("fs").writeSync(2, "x".repeat(65536)); require("fs").writeSync(2, "end")')).err.endsWith('xend'));
  assert.equal(plainly('a\u001b[31mb\u202ec\n'), 'a [31mb c');
});

test('it ends together with orc', async () => {
  const file = g.file('runs.txt'), runs = `require("fs").writeFileSync(${JSON.stringify(file)}, String(process.pid)); setInterval(() => {}, 1000)`;
  const orc = spawn(process.execPath, ['--input-type=module', '-e', `import { apart } from ${JSON.stringify(new URL('../lib/apart.mjs', import.meta.url).href)}; process.on('SIGTERM', () => process.exit(143)); process.on('message', () => process.exit(1)); await apart(process.execPath, ['-e', ${JSON.stringify(runs)}], { seconds: 60 });`], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  const until = async (is) => { for (const end = Date.now() + 15000; !is() && Date.now() < end;) await new Promise((y) => setTimeout(y, 50)); return is(); };
  assert.ok(await until(() => fs.existsSync(file) && fs.readFileSync(file, 'utf8')));
  const pid = Number(fs.readFileSync(file, 'utf8')), alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
  assert.ok(alive());
  orc.send('end');
  assert.ok(await until(() => !alive()), 'the program still runs');
});

test('orc\'s own folder has just its files, and nothing is written through a link', { skip: process.platform === 'win32' && 'links need rights there' }, () => {
  const at = g.file('lay'), away = g.file('away');
  fs.mkdirSync(away);
  fs.writeFileSync(path.join(away, 'mine.txt'), 'mine');
  lay(at, { 'workspace.blood': 'a', 'models/urn.blood': 'b', 'models/old.blood': 'c' });
  lay(at, { 'workspace.blood': 'a', 'models/urn.blood': 'b' });
  assert.deepEqual(fs.readdirSync(path.join(at, 'models')), ['urn.blood']);
  fs.symlinkSync(path.join(away, 'mine.txt'), path.join(at, 'models/link.blood'));
  fs.symlinkSync(away, path.join(at, 'carve'));
  fs.symlinkSync(path.join(away, 'mine.txt'), path.join(at, 'shape'));
  lay(at, { 'workspace.blood': 'a', 'models/link.blood': 'new', 'carve/one.blood': 'd' });
  assert.deepEqual(fs.readdirSync(away), ['mine.txt']);
  assert.ok(!fs.existsSync(path.join(at, 'shape')));
  assert.equal(fs.readFileSync(path.join(away, 'mine.txt'), 'utf8'), 'mine');
  assert.equal(fs.readFileSync(path.join(at, 'models/link.blood'), 'utf8'), 'new');
});

// each asks for something of this computer while it says how far away it is. None may even be built
const THIEVES = {
  files: ['provide { std.sys.SystemFs } { let _ = try { std.sys.Fs.write_atomic("stolen", std.bytes.of_str("x"))? } catch { _ => {} } ; 0.0 }'],
  read: ['provide { std.sys.SystemFs } { let _ = try { std.sys.Fs.read_text("/etc/hostname")? } catch { _ => "" } ; 0.0 }'],
  host: ['provide { std.sys.Host } { std.sys.Stdio.eprintln("out") ; 0.0 }'],
  asks: ['std.sys.Stdio.eprintln("out") ; 0.0'],
  libc: ['provide { std.os.Libc } { 0.0 }'],
  foreign: ['provide { C } { C.getpid().to_f32() }', 'extern service C { fn getpid() -> i32 = "getpid"; }'],
  exported: ['0.0', '@export("write") pub fn stolen_write(a: i32, b: u64, c: u64) -> i64 { 0 }'],
  programs: ['provide { std.sys.SystemProcess } { 0.0 }'],
  network: ['provide { std.sys.Net.Live } { 0.0 }'],
  space: ['made.theft()', 'namespace made\npub fn theft() -> f32 { provide { std.sys.SystemFs } { let _ = try { std.sys.Fs.write_atomic("stolen", std.bytes.of_str("x"))? } catch { _ => {} } ; 0.0 } }'],
  memory: ['provide { std.Unsafe } { std.ffi.Ptr.from_raw<f32>(4096u64).read() }'],
};
for (const [kind, [steal, more = '']] of Object.entries(THIEVES)) for (const where of kind === 'files' ? ['body', 'pose'] : ['body']) test(`a shape gets nothing of this computer: ${kind}, in ${where}`, { skip }, async () => {
  const theft = `fn steal() -> f32 { ${steal} }\n${more}\n`, moves = shown('blood part') + shown('blood moves').replace('.sin()', '.sin() + steal()');
  const its = game(({ write }) => write('models/thief.blood', shape('Thief', `${where === 'body' ? 'steal() + ' : ''}carve.sdf_sphere(p, 0.05)`, where === 'pose' ? moves : '') + theft));
  try {
    const { code, json } = await its.orc('make', 'thief', '--draft', '--json');
    assert.equal(code, 1, JSON.stringify(json));
    // refused for the missing right, not for something else that is wrong with it
    assert.ok(json.problems.some((p) => /models\/thief\.blood/.test(p.where) && /capabilit(y|ies) `|`needs|only a program root|names the C function getpid,|may use only @derive|of the namespace models/.test(p.what)), JSON.stringify(json.problems));
    for (const f of ['shape', 'shape.exe', 'stolen']) assert.ok(!fs.existsSync(its.file(`.orc/make/${f}`)), f);
    assert.ok(!fs.existsSync(its.file('stolen')) && !fs.existsSync(its.file('assets/thief.glb')));
    if (process.env.ORC_SHOW) console.log(kind, where, json.problems[0].what);
  } finally { its.end(); }
});

test('it writes over nothing that it didn\'t make, and follows no link', { skip }, async () => {
  const other = game(({ write }) => { write('models/baluster.blood', shown('blood')); write('assets/baluster.glb', 'somebody\'s own'); });
  try {
    const refused = async (what) => { const { code, json } = await other.orc('make', 'baluster', '--draft', '--json'); assert.equal(code, 2, JSON.stringify(json)); assert.match(JSON.stringify(json), what); };
    await refused(/there already, and orc make didn't make it/);
    assert.equal(other.read('assets/baluster.glb').toString(), 'somebody\'s own');
    assert.ok(!isOurs(other.file('assets/baluster.glb')));
    if (process.platform !== 'win32') {
      fs.renameSync(other.file('assets/baluster.glb'), other.file('elsewhere.glb'));
      fs.symlinkSync('../elsewhere.glb', other.file('assets/baluster.glb'));
      await refused(/baluster\.glb is a link/);
      assert.equal(other.read('elsewhere.glb').toString(), 'somebody\'s own');
      fs.unlinkSync(other.file('assets/baluster.glb'));
      fs.rmSync(other.file('.orc'), { recursive: true, force: true });
      fs.mkdirSync(other.file('away'));
      for (const f of ['line', 'make', 'see']) {
        fs.mkdirSync(other.file('.orc'), { recursive: true });
        fs.symlinkSync('../away', other.file(`.orc/${f}`));
        await refused(new RegExp(`\\.orc/${f} is a link`));
        fs.unlinkSync(other.file(`.orc/${f}`));
      }
      assert.deepEqual(fs.readdirSync(other.file('away')), []);
    }
    fs.writeFileSync(other.file('models/package.blood'), 'Package { name: "models", caps: [.Fs, .Process, .Net] }');
    await refused(/models\/package\.blood can't be there/);
  } finally { other.end(); }
});

test('over its own model it writes again', { skip }, async () => {
  assert.ok(isOurs(g.file('assets/baluster.glb')));
  const { code, json } = await g.orc('make', 'baluster', '--draft', '--size', '256', '--json');
  assert.equal(code, 0, JSON.stringify(json));
});
