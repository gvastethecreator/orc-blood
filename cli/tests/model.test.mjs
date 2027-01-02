// orc model: each fault it knows, in made-up models, and the starters' real ones, which have none.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { lookAt, measure, pictureSize, readGlb } from '../lib/glb.mjs';
import { raised } from '../lib/clips.mjs';
import { moments } from '../lib/figure.mjs';
import { clipLine } from '../lib/model.mjs';
import { HOME } from '../lib/tools.mjs';
import { Instance } from '../web/game.js';
import { png } from '../lib/png.mjs';
import { block, glb } from './glb.mjs';
import { game } from './kit.mjs';

const look = (parts, change) => measure(readGlb(glb(parts, change))), has = (list, where, what) => list.find((p) => where.test(p.where) && what.test(p.what));
const good = block([-1, 0, -2], [1, 1, 2]);

test('a good block: its measures, and nothing to complain about', () => {
  const { facts, problems, hints } = look([good]);
  assert.deepEqual([facts.size, facts.triangles, facts.openEdges, facts.lowest, facts.seenThrough], [{ x: 2, y: 1, z: 4 }, 12, 0, 0, 0]);
  assert.deepEqual([problems, hints], [[], []]);
});

test('places, sizes and mirrored parts are followed', () => {
  const { facts, problems } = look([block([-1, -1, -1], [1, 1, 1], { at: [0, 1, 0], scale: [-1, 1, 2] })]);
  assert.deepEqual(facts.size, { x: 2, y: 2, z: 4 });
  assert.equal(facts.lowest, 0);
  assert.deepEqual(problems, [], 'a mirrored part is not inside out');
});

test('without scenes, a part below another one is found once', () => {
  const { facts, problems } = look([good, good], (j) => { delete j.scenes; delete j.scene; j.nodes[0].children = [1]; j.nodes[1].translation = [5, 0, 0]; });
  assert.equal(facts.triangles, 24);
  assert.equal(facts.size.x, 7);
  assert.deepEqual(problems, []);
});

test('each fault is found, with what to do', () => {
  const inside = { ...good, triangles: good.triangles.map(([a, b, c]) => [a, c, b]) }, outward = look([good]).flat.normals, one = { ...good, triangles: good.triangles.map((t, i) => (i ? t : [t[0], t[2], t[1]])), normals: outward };
  for (const [name, r, where, what] of [
    ['inside out, normals as well', look([inside]), /holes/, /sees through 100% of it/],
    ['inside out', look([{ ...inside, normals: outward }]), /order/, /inside out/],
    ['one the wrong way', look([one]), /order/, /1 of 12 triangles run against/],
    ['no normals', look([{ ...good, normals: null }]), /normals/, /have none/],
    ['normals of length 0', look([{ ...good, normals: Array(36).fill([0, 0, 0]) }]), /normals/, /not of length 1/],
    ['an open side', look([{ ...good, triangles: good.triangles.slice(2) }]), /holes/, /looking along 0, 0, 1.*4 edges are open/],
    ['in millimetres', look([block([-1000, 0, -2000], [1000, 900, 2000])]), /size/, /4000 m/],
    ['a tiny one', look([block([0, 0, 0], [0.002, 0.002, 0.002])]), /size/, /0\.002 m/],
    ['compressed', look([good], (j) => { j.extensionsUsed = ['KHR_draco_mesh_compression']; }), /file/, /KHR_draco/],
    ['lines', look([good, block([0, 0, 0], [1, 1, 1])], (j) => { j.meshes[1].primitives[0].mode = 1; }), /triangles/, /lines or points/],
    ['no number', look([block([0, 0, 0], [1, NaN, 1])]), /triangles/, /no real place/],
    ['needs what is not read', look([good], (j) => { j.extensionsRequired = ['EXT_meshopt_compression']; }), /file/, /EXT_meshopt/],
    ['a camera', look([good], (j) => { j.cameras = [{}]; }), /file/, /camera/],
    ['two scenes', look([good], (j) => { j.scenes.push({ nodes: [] }); }), /file/, /2 scenes/],
    ['nothing', look([good], (j) => { j.scenes[0].nodes = []; }), /file/, /no triangle/],
  ]) { const p = has(r.problems, where, what); assert.ok(p, `${name}: ${JSON.stringify(r.problems)}`); assert.ok(p.fix.length > 20, name); }
});

test('what may be meant so is a hint and no fault', () => {
  const nose = [block([-3, 0, -0.5], [1, 1, 0.5]), block([1, 0.4, -0.1], [3, 0.6, 0.1], { name: 'nose' })];
  for (const [name, r, where, what] of [
    ['looks to the side', look(nose), /front/, /look to the side/],
    ['far from its origin', look([block([10, 0, 10], [11, 1, 11])]), /origin/, /outside of it/],
    ['a sheet', look([block([-1, 0, -1], [1, 0, 1])]), /thin/, /is a sheet/],
    ['no area', look([{ ...good, triangles: [...good.triangles, [0, 0, 1]], normals: Array(39).fill([0, 1, 0]) }]), /thin/, /1 triangles have no area/],
    ['white', look([{ ...good, colour: [1, 1, 1, 1] }]), /colours/, /no colour of its own/],
    ['joints', look([good, block([-0.1, 0, -0.1], [0.1, 1, 0.1], { name: 'arm', at: [1, 1, 0] })]), /parts/, /2 parts have origins of their own/],
    ['movements', look([good], (j) => { j.animations = [{ name: 'walk', channels: [], samplers: [] }]; }), /parts/, /walk/],
  ]) assert.ok(has(r.hints, where, what), `${name}: ${JSON.stringify(r.hints)}`);
});

test('broken files say so and nothing breaks', () => {
  const b = glb([good]);
  for (const [bytes, what] of [[Buffer.from('hello'), /no \.glb/], [b.subarray(0, 300), /cut off/], [glb([good], (j) => { j.accessors[0].count = 1e6; }), /past the end/], [glb([good], (j) => { j.nodes[0].children = [0]; }), /in a ring/], [glb([good], (j) => { j.nodes[0].mesh = 7; }), /isn't there/],
    [glb([good], (j) => { j.buffers = 'bad'; }), /buffers are no list/], [glb([good], (j) => { j.accessors[0].count = -1; }), /impossible sizes/], [glb([good], (j) => { j.accessors[0].count = 1e8; delete j.accessors[0].bufferView; }), /times nothing/], [glb([good], (j) => { j.bufferViews[0].byteOffset = -100; }), /impossible sizes/],
    [glb([good], (j) => { Object.assign(j.accessors[2], { componentType: 5122, bufferView: 0 }); }), /names a corner that isn't there/], [glb([good], (j) => { delete j.meshes[0].primitives; }), /no places/], [glb([good], (j) => { delete j.meshes[0].primitives[0].attributes; }), /no places/], [glb([good], (j) => { j.skins = [{}]; }), /bones are broken/],
    [glb([good], (j) => { j.nodes[0].translation = ['a', 0, 0]; }), /translation of the part/], [glb([good], (j) => { j.nodes = [null]; }), /nodes are no list/], [glb([good], (j) => { j.scenes[0].nodes = 'x'; }), /order of its parts/]]) assert.throws(() => measure(readGlb(bytes)), (e) => e.name === 'Stopped' && what.test(e.message), String(what));
});

test('the outline and the pictures\' sizes', () => {
  const v = lookAt(look([good]).flat, [0, 0, 1], 100), at = (x, y) => v.mask[y * 100 + x], small = png(3, 2, (x) => x * 100);
  assert.deepEqual([at(50, 50), at(50, 5), at(5, 50)], [1, 0, 0]);
  assert.deepEqual(pictureSize(small), [3, 2]);
  assert.deepEqual(pictureSize(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 20, 0, 30, 3, 0, 0])), [30, 20]);
  assert.deepEqual(pictureSize(Buffer.from([0xff, 0xd8, 0xff, 0x01, 0xff, 0xff, 0xff, 0xc0, 0, 11, 8, 0, 20, 0, 30, 3, 0, 0])), [30, 20], 'filled up');
});

const at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-model-')), models = path.join(import.meta.dirname, '../../starters/space/assets');
after(() => fs.rmSync(at, { recursive: true, force: true }));
const orc = (...args) => { const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'model', ...args, '--json'], { cwd: at, encoding: 'utf8' }); return { code: r.status, json: JSON.parse(r.stdout) }; };

test('the starters\' own models have no fault', () => {
  for (const f of fs.readdirSync(models).filter((n) => n.endsWith('.glb'))) assert.deepEqual(measure(readGlb(fs.readFileSync(path.join(models, f)))).problems, [], f);
});

test('the command: a sheet, exit codes, and what nobody looked at', () => {
  const a = orc(path.join(models, 'kestrel.glb'), '--out', 'sheet.png');
  assert.equal(a.code, 0, JSON.stringify(a.json.problems));
  assert.deepEqual(a.json.size, { x: 2.4, y: 0.691, z: 2.1 });
  assert.equal(a.json.sheet, 'sheet.png');
  assert.ok(fs.readFileSync(path.join(at, 'sheet.png')).readUInt32BE(16) > 1400);
  assert.deepEqual(a.json.unchecked.length, 1, `only whether the front is the front: ${a.json.unchecked}`);
  fs.writeFileSync(path.join(at, 'bad.glb'), 'no');
  assert.equal(orc('bad.glb').code, 1);
  assert.equal(orc('none.glb').code, 2);
  assert.equal(orc().code, 2);
});

test('--measure: many at once, without the engine and without a browser, and it says that nobody has seen them', () => {
  const empty = path.join(at, 'no-tools'), run = (...a) => { const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'model', '--measure', ...a, '--json'], { cwd: at, encoding: 'utf8', env: { ...process.env, ORC_HOME: empty } }); return { code: r.status, json: JSON.parse(r.stdout) }; };
  fs.writeFileSync(path.join(at, 'fine.glb'), glb([good]));
  fs.writeFileSync(path.join(at, 'torn.glb'), 'no');
  fs.writeFileSync(path.join(at, 'boned.glb'), glb([good], (j) => { j.skins = [{ joints: [0] }]; }));
  const one = run('fine.glb'), kestrel = path.join(models, 'kestrel.glb');
  assert.equal(one.code, 0, JSON.stringify(one.json));
  assert.deepEqual([one.json.models[0].size, one.json.sheet], [measure(readGlb(glb([good]))).facts.size, undefined]);
  assert.match(one.json.unchecked[0], /with --measure nobody has seen it/);
  const all = run('fine.glb', 'torn.glb', 'boned.glb', kestrel);
  assert.deepEqual([all.code, all.json.models.map((m) => m.verdict)], [1, ['pass', 'fail', 'void', 'pass']], JSON.stringify(all.json.problems));
  assert.ok(has(all.json.problems, /^torn\.glb$/, /./) && all.json.problems.length === 1 && all.json.unchecked.some((u) => /^boned\.glb: with bones/.test(u)), JSON.stringify(all.json));
  assert.deepEqual(all.json.models[3].size, { x: 2.4, y: 0.691, z: 2.1 });
  assert.equal(run('boned.glb').code, 2, 'only bones: that is no pass');
  assert.deepEqual([run().code, run('none.glb').code, run('fine.glb', '--out', 'x.png').code], [2, 2, 2]);
  assert.ok(!fs.existsSync(empty), 'nothing was fetched, built or kept');
});

test('--measure --max-triangles: exactly the count passes, one less fails, and refused numbers stop before a file is read', () => {
  const empty = path.join(at, 'no-tools-max'), run = (...a) => { const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'model', '--measure', ...a, '--json'], { cwd: at, encoding: 'utf8', env: { ...process.env, ORC_HOME: empty } }); return { code: r.status, json: JSON.parse(r.stdout) }; };
  fs.writeFileSync(path.join(at, 'light.glb'), glb([good]));
  fs.writeFileSync(path.join(at, 'heavy.glb'), glb([
    { ...good, name: 'Handle', triangles: [...good.triangles, ...good.triangles, ...good.triangles] },
    { ...good, name: 'Cup', triangles: [...good.triangles, ...good.triangles] },
    { ...good, name: 'Lid' },
    { ...good, name: 'Knob', triangles: good.triangles.slice(0, 2) },
  ]));
  fs.writeFileSync(path.join(at, 'max-boned.glb'), glb([good], (j) => { j.skins = [{ joints: [0] }]; }));
  fs.writeFileSync(path.join(at, 'max-torn.glb'), 'no');
  fs.writeFileSync(path.join(at, 'camera.glb'), glb([good], (j) => { j.cameras = [{}]; }));
  const n = measure(readGlb(fs.readFileSync(path.join(at, 'light.glb')))).facts.triangles;
  const without = run('light.glb'), exact = run('--max-triangles', String(n), 'light.glb');
  assert.equal(without.code, 0, JSON.stringify(without.json));
  assert.equal('maxTriangles' in without.json, false);
  assert.equal(exact.code, 0, JSON.stringify(exact.json));
  assert.equal(exact.json.maxTriangles, n);
  const { maxTriangles, ...rest } = exact.json;
  assert.deepEqual(rest, without.json);
  const over = run('--max-triangles', String(n - 1), 'light.glb');
  assert.equal(over.code, 1);
  assert.equal(over.json.models[0].verdict, 'fail');
  assert.ok(has(over.json.problems, /^light\.glb$/, new RegExp(`it has ${n} triangles, and --max-triangles allows ${n - 1}`)), JSON.stringify(over.json.problems));
  const many = run('--max-triangles', String(n), 'light.glb', 'heavy.glb', 'max-boned.glb', 'max-torn.glb');
  assert.deepEqual([many.code, many.json.models.map((m) => m.verdict)], [1, ['pass', 'fail', 'void', 'fail']], JSON.stringify(many.json));
  assert.equal(many.json.maxTriangles, n);
  const heavy = has(many.json.problems, /^heavy\.glb$/, /--max-triangles/);
  assert.ok(heavy && /Handle 36, Cup 24, Lid 12/.test(heavy.fix) && !/Knob/.test(heavy.fix), JSON.stringify(many.json.problems));
  assert.ok(has(many.json.problems, /^max-torn\.glb$/, /./) && !many.json.problems.some((p) => /triangle/i.test(p.what) && /max-torn/.test(p.where)), JSON.stringify(many.json.problems));
  assert.ok(many.json.unchecked.some((u) => /max-boned\.glb: with bones/.test(u) && /triangles weren't compared/.test(u)), JSON.stringify(many.json.unchecked));
  assert.equal(run('--max-triangles', String(n), 'max-boned.glb').code, 2, 'only bones: that is no pass');
  const both = run('--max-triangles', String(n - 1), 'camera.glb');
  assert.equal(both.code, 1);
  assert.ok(has(both.json.problems, /camera\.glb/, /camera/) && has(both.json.problems, /^camera\.glb$/, /--max-triangles/), JSON.stringify(both.json.problems));
  for (const word of ['0', '-5', '2.5', '20k']) {
    const r = run('--max-triangles', word, 'light.glb');
    assert.equal(r.code, 2, word);
    assert.equal(r.json.verdict, 'void', word);
    assert.match(r.json.problems[0].what, /--max-triangles/, word);
    assert.match(r.json.problems[0].fix, /--max-triangles 20000/, word);
    assert.ok(!r.json.models && !/light\.glb/.test(JSON.stringify(r.json)), word);
  }
  const none = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'model', 'light.glb', '--max-triangles', String(n), '--json'], { cwd: at, encoding: 'utf8', env: { ...process.env, ORC_HOME: empty } });
  const refused = JSON.parse(none.stdout);
  assert.equal(none.status, 2);
  assert.match(refused.problems[0].what, /--max-triangles/);
  assert.match(refused.problems[0].fix, /--measure/);
  assert.ok(!fs.existsSync(empty), 'nothing was fetched, built or kept');
});

test('a model the engine can\'t read is a fault, in the engine\'s own words', () => {
  fs.writeFileSync(path.join(at, 'bones.glb'), glb([good], (j) => { j.nodes[0].matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }));
  const r = orc('bones.glb');
  assert.equal(r.code, 1);
  assert.ok(has(r.json.problems, /^file$/, /matrices/));
  assert.ok(has(r.json.problems, /^the engine$/, /./), JSON.stringify(r.json.problems));
});

test('a sheet with one side: from behind nothing is to be seen, and that is said', () => {
  fs.writeFileSync(path.join(at, 'one.glb'), glb([{ ...block([-1, 0, 0], [1, 1, 0]), triangles: [[0, 2, 1], [0, 3, 2]] }]));
  const { json } = orc('one.glb');
  assert.ok(has(json.hints, /^the views$/, /nothing of it is to be seen from .*"back"/), JSON.stringify(json.hints));
  assert.ok(!(json.hints ?? []).some((h) => /"front"/.test(h.what)));
});

test('a broken engine is not the model\'s fault and no pass either', () => {
  const root = path.join(import.meta.dirname, '../..'), engine = path.join(at, 'engine');
  for (const f of ['packages', 'kit', 'figure', 'workspace.blood', 'docs', 'LICENSE-MIT', 'LICENSE-APACHE', 'THIRD-PARTY-NOTICES.md', 'package.lock', 'cli/CONTRACT.md', 'starters/art/sculpt.mjs', 'starters/art/jpeg.mjs', 'starters/art/milestone.mjs']) fs.cpSync(path.join(root, f), path.join(engine, f), { recursive: true });
  fs.appendFileSync(path.join(engine, 'kit/plain/plain.blood'), '\npub fn broken( {\n');
  fs.writeFileSync(path.join(at, 'good.glb'), glb([good]));
  fs.writeFileSync(path.join(at, 'inside.glb'), glb([{ ...good, triangles: good.triangles.map(([a, b, c]) => [a, c, b]) }]));
  const run = (file) => { const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'model', file, '--json'], { cwd: at, encoding: 'utf8', env: { ...process.env, ORC_REPO: engine } }); return { code: r.status, json: JSON.parse(r.stdout) }; };
  const a = run('good.glb');
  assert.deepEqual([a.code, a.json.verdict], [2, 'void'], JSON.stringify(a.json.problems));
  assert.ok(has(a.json.problems, /^the engine$/, /doesn't build/));
  assert.equal(run('inside.glb').code, 1, 'a fault that was counted stays one');
  fs.rmSync(path.join(engine, 'kit/example'), { recursive: true });
  assert.deepEqual([run('good.glb').code, has(run('good.glb').json.problems, /^the engine$/, /not complete/) !== undefined], [2, true]);
});

const FIGURES = path.join(import.meta.dirname, '../../figure/files'), STRIDER = path.join(FIGURES, 'strider.glb');
/** The made-up creature with something about its file changed. `add(bytes)` lays more data into it and gives its bufferView. */
function changed(name, change) {
  const b = fs.readFileSync(STRIDER), long = b.readUInt32LE(12), json = JSON.parse(b.toString('utf8', 20, 20 + long)), bins = [b.subarray(28 + long)];
  const size = () => bins.reduce((n, x) => n + x.length, 0), add = (bytes) => { json.bufferViews.push({ buffer: 0, byteOffset: size(), byteLength: bytes.length }); bins.push(bytes, Buffer.alloc((4 - bytes.length % 4) % 4)); return json.bufferViews.length - 1; };
  change(json, add);
  json.buffers[0].byteLength = size();
  const raw = Buffer.from(JSON.stringify(json)), text = Buffer.concat([raw, Buffer.alloc((4 - raw.length % 4) % 4, 32)]), u32 = (...v) => Buffer.from(Uint32Array.from(v).buffer);
  fs.writeFileSync(path.join(at, name), Buffer.concat([u32(0x46546c67, 2, 28 + text.length + size(), text.length, 0x4e4f534a), text, u32(size(), 0x004e4942), ...bins]));
  return orc(name, '--quick');
}

test('a clip in one line: its seconds, how fast its feet go, and what it moves', () => {
  assert.equal(clipLine({ name: 'Walk', seconds: '0.8', goes: '1.62', moves: ['chest', 'hip.L', 'hip.R', 'tail'] }), 'Walk (0.8 s, its feet go 1.62 heights a second, 2.92 m/s when 1.8 m tall: pace = speed / (1.62 * tall); moves chest, hip.L, hip.R, tail)');
  // Who falls doesn't walk: no pace for that.
  assert.equal(clipLine({ name: 'Fall', seconds: '1', goes: '0.06', moves: ['hips'] }), 'Fall (1 s, moves hips)');
  assert.equal(clipLine({ name: 'Wave', seconds: '1.5', goes: '', moves: ['shoulder.R'] }), 'Wave (1.5 s, moves shoulder.R)');
  assert.equal(clipLine({ name: 'Still', seconds: '3' }), 'Still (3 s)');
  // Two feet that land together are one moment, and a whole number is written as Blood wants it.
  assert.equal(clipLine({ name: 'Trot', seconds: '0.7', goes: '2', lands: ['0.1333', '0.1333', '0.6', '0.6'], stands: '0.7333' }), 'Trot (0.7 s, its feet go 2 heights a second, 3.6 m/s when 1.8 m tall: pace = speed / (2.0 * tall); a foot comes down at 0.13, 0.6 s; stands at 0.73 s)');
  assert.equal(clipLine({ name: 'clip 1', seconds: '2', stands: '', between: ['0.6667', '1'] }), 'clip 1 (2 s, never stands: halfway with stay_between("clip 1", 0.67, 1.0))');
  assert.equal(clipLine({ name: 'Idle', seconds: '1', goes: '', lands: [], stands: '0', moves: [] }), 'Idle (1 s, stands at 0 s)');
  assert.match(clipLine({ name: 'All', seconds: '1', moves: ['a', 'b', 'c', 'd', 'e', 'f'] }), /moves a, b, c, d, and 2 more\)$/);
});

test('the clip length in the card and the line keeps footsteps in time', () => {
  const length = Math.fround(20 / 30);
  const { json } = changed('run.glb', (j, add) => {
    const walk = j.animations.find((a) => a.name === 'Walk');
    for (const i of new Set(walk.samplers.map((s) => s.input))) {
      const a = j.accessors[i], times = Float32Array.from({ length: a.count }, (_, k) => length * k / (a.count - 1));
      a.bufferView = add(Buffer.from(times.buffer));
      a.max = [length];
    }
  });
  const walk = json.figure.clips.find((c) => c.name === 'Walk');
  assert.equal(Math.fround(Number(walk.seconds)), length);
  assert.ok(clipLine(walk).startsWith(`Walk (${walk.seconds} s,`));
});

test('a figure with bones: the engine\'s own card, and none of the rules for stiff things', () => {
  const make = (name, ...how) => { const r = spawnSync(process.execPath, [path.join(FIGURES, 'make.mjs'), path.join(at, name), ...how], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return orc(name, '--out', `${name}.png`, '--quick'); };
  const { code, json } = orc(STRIDER, '--out', 'strider.png', '--quick');
  assert.equal(json.clipSheet, undefined);
  assert.equal(code, 0, JSON.stringify(json.problems));
  assert.equal(json.figure.faces, '+z');
  for (const name of ['Walk', 'Stand', 'Wave']) assert.ok(json.figure.clips.some((c) => c.name === name && Number(c.seconds) > 0), JSON.stringify(json.figure.clips));
  assert.ok(json.figure.joints.includes('hand.R'));
  assert.deepEqual(json.figure.clips.find((c) => c.name === 'Wave').moves, ['shoulder.R']);
  const [walk, stand] = ['Walk', 'Stand'].map((n) => json.figure.clips.find((c) => c.name === n));
  assert.ok(Number(walk.goes) > 0.5 && !Number(stand.goes), JSON.stringify([walk, stand]));
  assert.ok(walk.lands.length > 1 && !stand.lands.length && Number(walk.stands) > 0, JSON.stringify([walk, stand]));
  assert.equal(json.size.y, Number(json.figure.tall));
  assert.ok(!(json.hints ?? []).some((h) => ['size', 'front', 'origin', 'parts'].includes(h.where)), JSON.stringify(json.hints));
  // Two files that differ only in the way they face give the same sheet: the front is the figure's own.
  const back = make('back.glb', '--back');
  assert.deepEqual([back.code, back.json.figure.faces, back.json.size], [0, '-z', json.size]);
  // An actor takes +z for the front, so a file that looks the other way has to be told of.
  assert.ok(back.json.hints.some((h) => h.where === 'front' && /front = kit\.vec3\(0\.0, 0\.0, -1\.0\)/.test(h.what)), JSON.stringify(back.json.hints));
  const [one, two] = ['strider.png', 'back.glb.png'].map((f) => fs.readFileSync(path.join(at, f)).length);
  assert.ok(Math.abs(one - two) < one * 0.02, `${one} and ${two} bytes`);
  const unbound = make('unbound.glb', '--unbound');
  if (unbound.json.bones || unbound.json.problems) { assert.equal(unbound.code, 1); assert.ok(has(unbound.json.problems, /^the figure$/, /./), JSON.stringify(unbound.json.problems)); }
  assert.equal(make('plain.glb', '--plain').json.figure, undefined, 'without bones it is a thing like others');
});

test('a figure that names its feet itself: by those it goes, and of one without any nothing is said of feet', () => {
  const feet = (name, list) => { const { code, json } = changed(name, (j) => { j.skins[0].extras = { feet: list }; }); assert.equal(code, 0, JSON.stringify(json.problems)); return json; };
  const guessed = changed('guessed.glb', () => {}).json, walk = ({ figure }) => figure.clips.find((c) => c.name === 'Walk');
  assert.ok(walk(guessed).lands.length > 1);
  const joints = guessed.figure.joints.length, none = feet('feetless.glb', []);
  assert.deepEqual([walk(none).goes, walk(none).lands, walk(none).stands, walk(none).between, none.figure.faces], ['', [], '', [], '']);
  assert.match(none.unchecked.join(' '), /It has no feet that would show which way it faces/);
  assert.ok(!(none.hints ?? []).some((h) => /slide|ground/.test(h.what)), JSON.stringify(none.hints));
  // anything may stand there in a file from elsewhere: what can't be feet is passed over
  for (const [i, odd] of [[-1], [joints + 999], [0.5], ['1'], 'all', { 0: 1 }, Array(257).fill(1)].entries()) assert.deepEqual(walk(feet(`odd${i}.glb`, odd)), walk(guessed), JSON.stringify(odd).slice(0, 40));
});

test('a figure from anywhere: whatever the engine takes is no fault, and it is drawn as it stands at rest', () => {
  // All at once: a camera, an extension that is only used, a matrix, a second scene, lines beside the body, and no normals.
  const loose = changed('loose.glb', (j) => {
    j.cameras = [{ type: 'perspective', perspective: { yfov: 1, znear: 0.1 } }];
    j.extensionsUsed = ['KHR_materials_ior'];
    j.nodes.find((n) => n.mesh !== undefined).matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    j.scenes.push({ nodes: [] });
    for (const m of j.meshes) { for (const p of m.primitives) delete p.attributes.NORMAL; m.primitives.push({ ...m.primitives[0], mode: 1 }); }
  });
  assert.equal(loose.code, 0, JSON.stringify(loose.json.problems));
  assert.ok(loose.json.figure.joints.includes('hand.R') && loose.json.sheet);

  // Its hips make it a ten thousandth as big: the mesh alone doesn't show that, and near a camera it would be cut away.
  const tiny = changed('tiny.glb', (j) => { const hips = j.nodes.find((n) => n.name === 'hips'); hips.scale = [0.0001, 0.0001, 0.0001]; });
  assert.equal(tiny.code, 0, JSON.stringify(tiny.json.problems));
  assert.ok(Number(tiny.json.figure.tall) < 0.1 && Math.abs(tiny.json.size.y / Number(tiny.json.figure.tall) - 1) < 0.01, JSON.stringify([tiny.json.size, tiny.json.figure.tall]));

  // Hips that mirror it turn every triangle over, and one picture is its colour and its roughness at once.
  const pictured = (j, add, set = 0) => {
    j.images = [{ mimeType: 'image/png', bufferView: add(png(8, 8, (x, y) => (x + y) * 16)) }];
    j.textures = [{ source: 0 }];
    for (const m of j.meshes) for (const p of m.primitives) {
      const { count } = j.accessors[p.attributes.POSITION];
      j.accessors.push({ bufferView: add(Buffer.alloc(count * 8)), componentType: 5126, count, type: 'VEC2' });
      p.attributes[`TEXCOORD_${set}`] = j.accessors.length - 1;
    }
    for (const m of j.materials) m.pbrMetallicRoughness = { ...m.pbrMetallicRoughness, baseColorTexture: { index: 0, texCoord: set }, metallicRoughnessTexture: { index: 0, texCoord: set } };
  };
  const odd = changed('odd.glb', (j, add) => { j.nodes.find((n) => n.name === 'hips').scale = [-1, 1, 1]; pictured(j, add); });
  assert.equal(odd.code, 0, JSON.stringify(odd.json.problems));
  assert.deepEqual([odd.json.wrongWayRound, odd.json.pictures.length], [0, 1]);

  // Places on a picture are asked for in the set that it uses, and only where a triangle of it is shown.
  const second = changed('second.glb', (j, add) => pictured(j, add, 1));
  assert.equal(second.code, 0, JSON.stringify(second.json.problems));
  const beside = changed('beside.glb', (j, add) => {
    pictured(j, add);
    const [first] = j.meshes[0].primitives, bare = { ...first, attributes: { ...first.attributes } };
    delete bare.attributes.TEXCOORD_0;
    j.meshes[0].primitives.push({ ...bare, mode: 1 });
    j.meshes.push({ primitives: [{ attributes: { POSITION: bare.attributes.POSITION }, indices: bare.indices, material: bare.material }] });
    j.nodes.push({ mesh: j.meshes.length - 1 });
    j.scenes.push({ nodes: [j.nodes.length - 1] });
  });
  assert.equal(beside.code, 0, JSON.stringify(beside.json.problems));
  const lost = changed('lost.glb', (j, add) => { pictured(j, add); for (const m of j.materials) m.pbrMetallicRoughness.baseColorTexture.texCoord = 1; });
  assert.equal(lost.code, 1);
  assert.ok(lost.json.problems.some((p) => /TEXCOORD_1/.test(JSON.stringify(p))), JSON.stringify(lost.json.problems));

  // Turned an eighth of the way round its feet point between two axes: that its front is assumed stands in both answers.
  const askew = changed('askew.glb', (j) => { const s = j.scenes[j.scene ?? 0]; j.nodes.push({ children: s.nodes, rotation: [0, Math.sin(Math.PI / 8), 0, Math.cos(Math.PI / 8)] }); s.nodes = [j.nodes.length - 1]; });
  const assumed = (r) => r.json.unchecked.some((u) => /\+z is assumed.*front = kit\.vec3/.test(u));
  assert.deepEqual([askew.code, askew.json.figure.faces, assumed(askew), assumed(tiny)], [0, '', true, false], JSON.stringify(askew.json));

  // Bones without a single one: the engine says so, and nothing else is said.
  const none = changed('none.glb', (j) => { j.skins = [{ joints: [] }]; });
  assert.equal(none.code, 1);
  assert.deepEqual(none.json.problems.map((p) => p.where), ['the figure']);
});

test('the clips of a figure on a sheet: twelve moments each, one of them alone, and what makes no sense is told', () => {
  const picture = (f) => { const b = fs.readFileSync(path.join(at, f)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  const all = orc(STRIDER, '--out', 'figure-all.png');
  assert.equal(all.code, 0, JSON.stringify(all.json.problems));
  assert.equal(all.json.clipSheet, 'figure-all-clips.png');
  assert.deepEqual(all.json.clipsShown.map((c) => [c.name, c.seconds.length, c.seconds[0]]), [['Walk', 12, 0], ['Stand', 12, 0], ['Wave', 12, 0]]);
  for (const c of all.json.clipsShown) assert.ok(Math.abs(c.seconds[11] - Number(all.json.figure.clips.find((x) => x.name === c.name).seconds)) < 0.001, JSON.stringify(c));
  // Its tail makes it long: six beside each other, and two rows for each clip.
  assert.deepEqual(picture('figure-all-clips.png'), [6 * 334 - 4, 6 * 274 - 4]);
  const [wave, stand] = ['Wave', 'Stand'].map((clip) => orc(STRIDER, '--clip', clip, '--out', `figure-${clip}.png`));
  assert.deepEqual([wave.code, wave.json.clipsShown.map((c) => c.name), picture('figure-Wave-clips.png')], [0, ['Wave'], [4 * 364 - 4, 3 * 274 - 4]]);
  assert.equal(stand.code, 0);
  assert.ok(!fs.readFileSync(path.join(at, 'figure-Wave-clips.png')).equals(fs.readFileSync(path.join(at, 'figure-Stand-clips.png'))), 'each clip looks its own way');
  fs.writeFileSync(path.join(at, 'no-bones.glb'), glb([good]));
  const none = orc(STRIDER, '--clip', 'Wlak'), stiff = orc('no-bones.glb', '--clip', 'Walk');
  assert.ok(none.code === 2 && /no clip Wlak/.test(JSON.stringify(none.json)) && /Walk, Stand, Wave/.test(JSON.stringify(none.json)), JSON.stringify(none.json));
  assert.ok(stiff.code === 2 && /no bones/.test(JSON.stringify(stiff.json)), JSON.stringify(stiff.json));
  assert.equal(orc(STRIDER, '--clip', 'Walk', '--quick').code, 2);
});
test('what has no feet is drawn above the ground, and by how much is said; with feet one has to see what goes in', () => {
  const clip = (...lows) => ({ name: 'Fly', all: lows.map((y, k) => ({ second: k, lo: [0, y, 0], hi: [1, y + 1, 1] })) });
  const [fly, creep, still] = raised([clip(0.2, -0.5, 0), clip(0, -0.005, 0), clip(0, -1e-8, 0)], 1);
  assert.deepEqual([fly.up, fly.all.map((m) => [m.lo[1], m.hi[1]]), creep.up, still.up], [0.5, [[0.7, 1.7], [0, 1], [0.5, 1.5]], 0.005, undefined]);
  // the hips of the made-up creature let it down by 40 of its 199 units, once as a figure that says it has no feet and once as one that says nothing
  const sunk = (name, feet) => {
    changed(name, (j, add) => {
      if (feet) j.skins[0].extras = { feet };
      const wave = j.animations.find((a) => a.name === 'Wave'), put = (list, type) => j.accessors.push({ bufferView: add(Buffer.from(Float32Array.from(list).buffer)), componentType: 5126, count: list.length / (type === 'VEC3' ? 3 : 1), type }) - 1;
      wave.channels.push({ sampler: wave.samplers.push({ input: put([0, 1], 'SCALAR'), output: put([0, 95, 0, 0, 55, 0], 'VEC3'), interpolation: 'LINEAR' }) - 1, target: { node: j.nodes.findIndex((n) => n.name === 'hips'), path: 'translation' } });
    });
    const { code, json } = orc(name, '--clip', 'Wave', '--out', `${name}.png`);
    assert.equal(code, 0, JSON.stringify(json.problems));
    return json.clipsShown[0].raised;
  };
  assert.ok(Math.abs(sunk('flies.glb', []) - 40) <= 1);
  assert.equal(sunk('walks.glb'), undefined);
});

test('a clip that carries it away: at its end it is there, and not at the beginning again', () => {
  const b = fs.readFileSync(STRIDER), long = b.readUInt32LE(12), json = JSON.parse(b.toString('utf8', 20, 20 + long)), bin = b.subarray(28 + long), hips = json.nodes.findIndex((n) => n.name === 'hips'), at0 = json.nodes[hips].translation ?? [0, 0, 0];
  const more = Buffer.from(Float32Array.from([0, 1, ...at0, at0[0], at0[1], at0[2] + 1000]).buffer), views = json.bufferViews.length, n = json.accessors.length;
  json.bufferViews.push({ buffer: 0, byteOffset: bin.length, byteLength: 8 }, { buffer: 0, byteOffset: bin.length + 8, byteLength: 24 });
  json.accessors.push({ bufferView: views, componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [1] }, { bufferView: views + 1, componentType: 5126, count: 2, type: 'VEC3' });
  json.animations = [{ name: 'Dash', samplers: [{ input: n, output: n + 1 }], channels: [{ sampler: 0, target: { node: hips, path: 'translation' } }] }];
  json.buffers[0].byteLength = bin.length + more.length;
  const words = Buffer.from(JSON.stringify(json)), pad = Buffer.concat([words, Buffer.alloc((4 - words.length % 4) % 4, 32)]), u32 = (...v) => Buffer.from(Uint32Array.from(v).buffer);
  const file = Buffer.concat([u32(0x46546c67, 2, 28 + pad.length + bin.length + more.length, pad.length, 0x4e4f534a), pad, u32(bin.length + more.length, 0x004e4942), bin, more]);
  fs.writeFileSync(path.join(at, 'dash.glb'), file);
  const dash = orc('dash.glb', '--out', 'dash.png');
  assert.deepEqual([dash.code, dash.json.clipsShown?.map((c) => c.seconds.length)], [0, [12]], JSON.stringify(dash.json.problems));
  const viewer = new Instance(new WebAssembly.Module(fs.readFileSync(path.join(HOME, 'viewer/figure/game/.orc/game.wasm')))), here = viewer.alloc(file.length);
  viewer.bytes(here, file.length).set(file);
  const [all12] = moments(Uint8Array.from(viewer.receive('orc_moments', 0, 1, here, file.length)), 1, (p) => p);
  assert.deepEqual(all12.map((m) => Math.round((m.lo[2] - all12[0].lo[2]) / 1000 * 11)), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
});

test('in a game a file is found by the name that the game gives it', async () => {
  const g = game(({ write }) => write('assets/ship.glb', glb([good])));
  try {
    const [short, long, none] = await Promise.all(['ship.glb', 'assets/ship.glb', 'shp.glb'].map((f) => g.orc('model', f, '--out', `${f.replace('/', '-')}.png`, '--json')));
    assert.deepEqual([short.code, short.json.triangles, long.code, none.code], [0, long.json.triangles, 0, 2], JSON.stringify([short.json.problems, none.json.problems]));
  } finally { g.end(); }
});
