// A still .glb gets joints, a skin and weights: where every corner ends up, what is told, and what is refused.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { numbers, readGlb } from '../lib/glb.mjs';
import { applyMoves, readSkeleton } from '../lib/skeleton.mjs';
import { gridStep, pointsList, pointsPicture } from '../lib/points.mjs';
import { GATE, UNSURE, asJoints, decodeStill, dressed, encodeSkin, figureText, inOrder, misplaced, putUp, standing, unseen } from '../lib/still.mjs';
import { makeGlb } from './skeleton.test.mjs';

const POST = [0, 0, 0, 1, 0, 0, 0, 2, 0, 1, 2, 0], TRIANGLES = [0, 1, 2, 2, 1, 3];
/** One flat post in as many places as there are nodes. */
function still({ nodes = [{ name: 'post', mesh: 0 }], more = {}, primitive = {} } = {}) {
  const bin = Buffer.concat([Buffer.from(new Float32Array(POST).buffer), Buffer.from(new Uint16Array(TRIANGLES).buffer)]);
  return makeGlb({
    asset: { version: '2.0', copyright: 'somebody' }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes,
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, ...primitive }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [0, 0, 0], max: [1, 2, 0] }, { bufferView: 1, componentType: 5123, count: 6, type: 'SCALAR' }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 48 }, { buffer: 0, byteOffset: 48, byteLength: 12 }], buffers: [{ byteLength: bin.length }], ...more,
  }, bin);
}
/** What carve.moved_still would write for it. */
function answer({ corners, quarter = 0, size = 1, lift = 0, joints = [[-1, [0, 0.5, 0], 'hips'], [0, [0, 1.5, 0], 'chest']], outside = [], loose = 0, hole = 0, askew = 0, which = () => [0, 0, 0, 0], much = () => [1, 0, 0, 0] }) {
  const parts = [], u32 = (x) => { const b = Buffer.alloc(4); b.writeUInt32LE(x >>> 0); parts.push(b); }, f32 = (x) => { const b = Buffer.alloc(4); b.writeFloatLE(x); parts.push(b); }, text = (t) => { u32(t.length); parts.push(Buffer.from(t)); };
  u32(quarter); f32(size); f32(lift); u32(joints.length);
  for (const [up, at, name] of joints) { u32(up + 1); at.forEach(f32); text(name); }
  u32(outside.length); outside.forEach((x) => u32(x)); u32(loose); f32(hole); u32(askew);
  u32(corners);
  for (let i = 0; i < corners; i++) parts.push(Buffer.from(which(i)));
  for (let i = 0; i < corners; i++) much(i).forEach(f32);
  return Buffer.concat(parts);
}
const read = (bytes) => readSkeleton(bytes, { still: true });
/** Where each corner stands at rest, as an engine reckons it: through its joints. */
function atRest(bytes) {
  const glb = readGlb(bytes), { json } = glb, up = new Map(json.nodes.flatMap((n, i) => (n.children ?? []).map((c) => [c, i]))), out = [];
  const place = (i) => { const t = json.nodes[i].translation ?? [0, 0, 0], on = up.has(i) ? place(up.get(i)) : [0, 0, 0]; return t.map((x, k) => x + on[k]); };
  for (const node of json.nodes) {
    if (node.skin === undefined) continue;
    const skin = json.skins[node.skin], bind = numbers(glb, skin.inverseBindMatrices, 'binds').out;
    for (const p of json.meshes[node.mesh].primitives) {
      const [at, j, w] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0'].map((k) => numbers(glb, p.attributes[k], k).out);
      for (let i = 0; i < at.length / 3; i++) {
        const q = [0, 0, 0];
        for (let k = 0; k < 4; k++) { const s = j[i * 4 + k], on = place(skin.joints[s]), m = bind.subarray(s * 16); for (let r = 0; r < 3; r++) q[r] += w[i * 4 + k] * (m[r] * at[i * 3] + m[4 + r] * at[i * 3 + 1] + m[8 + r] * at[i * 3 + 2] + m[12 + r] + on[r]); }
        out.push(q);
      }
    }
  }
  return out;
}
const near = (a, b) => a.every((p, i) => p.every((x, k) => Math.abs(x - b[i][k]) < 1e-5));

test('without the word a still file is refused as before', () => {
  assert.throws(() => readSkeleton(still()), /no skeleton/);
  assert.equal(read(still()).still, true);
});

test('at rest every corner stands where the figure\'s program had it, whatever turn, size and lift', () => {
  const file = read(still({ nodes: [{ name: 'post', mesh: 0, translation: [0, -1, 3], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], scale: [2, 2, 2] }] })), skin = encodeSkin(file);
  assert.equal(skin.bytes.readUInt32LE(0), 4);
  assert.equal(skin.bytes.readUInt32LE(4), 6);
  const seen = Array.from({ length: 4 }, (_, i) => [0, 1, 2].map((k) => skin.bytes.readFloatLE(8 + i * 12 + k * 4)));
  for (const [quarter, turn] of [[0, ([x, y, z]) => [x, y, z]], [1, ([x, y, z]) => [z, y, -x]], [2, ([x, y, z]) => [-x, y, -z]], [3, ([x, y, z]) => [-z, y, x]]]) {
    const it = decodeStill(answer({ corners: 4, quarter, size: 0.5, lift: 0.5, which: (i) => [i % 2, 1 - (i % 2), 0, 0], much: () => [0.75, 0.25, 0, 0] }), 4), made = dressed(file, skin.parts, it);
    assert.ok(near(atRest(made.bytes), seen.map((p) => turn(p).map((x, k) => x * 0.5 + (k === 1 ? 0.5 : 0)))), `quarter ${quarter}`);
    // it goes through the strict reader like any file that had a skeleton from the start
    assert.deepEqual(readSkeleton(made.bytes).joints.map((j) => j.name), ['hips', 'chest']);
  }
});

test('one shape in two places goes with other joints in each, and the source stays as it was', () => {
  const bytes = still({ nodes: [{ name: 'left', mesh: 0 }, { name: 'right', mesh: 0, translation: [5, 0, 0] }] }), before = Buffer.from(bytes), file = read(bytes), skin = encodeSkin(file);
  const made = dressed(file, skin.parts, decodeStill(answer({ corners: 8, which: (i) => [i < 4 ? 0 : 1, 0, 0, 0] }), 8)), glb = readGlb(made.bytes);
  const worn = glb.json.nodes.filter((n) => n.skin !== undefined).map((n) => numbers(glb, glb.json.meshes[n.mesh].primitives[0].attributes.JOINTS_0, 'joints').out[0]);
  assert.deepEqual(worn, [0, 1]);
  assert.ok(near(atRest(made.bytes), [0, 5].flatMap((x) => [[x, 0, 0], [x + 1, 0, 0], [x, 2, 0], [x + 1, 2, 0]])));
  assert.ok(before.equals(bytes));
  assert.equal(glb.json.asset.copyright, 'somebody');
});

test('a part with the name of a joint gives way, and movements of whole parts are left out, both told', () => {
  const bytes = still({ nodes: [{ name: 'hips', mesh: 0 }], more: { animations: [{ name: 'Spin', samplers: [{ input: 0, output: 0 }], channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }] }] } });
  const file = read(bytes), skin = encodeSkin(file), made = dressed(file, skin.parts, decodeStill(answer({ corners: 4 }), 4)), { json } = readGlb(made.bytes);
  assert.equal(json.nodes.filter((n) => n.name === 'hips').length, 1);
  assert.equal(json.animations, undefined);
  assert.match(made.told.join('\n'), /hips-part/);
  assert.match(made.told.join('\n'), /left out/);
});

test('weights left over from a skeleton that is gone don\'t pull at the new skin', () => {
  const file = read(still()), skin = encodeSkin(file);
  Object.assign(file.json.meshes[0].primitives[0].attributes, { JOINTS_0: 0, WEIGHTS_0: 0, JOINTS_1: 0, WEIGHTS_1: 0 });
  const { json } = readGlb(dressed(file, skin.parts, decodeStill(answer({ corners: 4 }), 4)).bytes);
  assert.deepEqual(Object.keys(json.meshes[0].primitives[0].attributes).sort(), ['JOINTS_0', 'POSITION', 'WEIGHTS_0']);
});

test('it says in one sentence what it read and what it made of it', () => {
  const said = putUp({ quarter: 3, size: 0.47, lift: 0, joints: [1, 2, 3] }, { lo: [-0.5, 0, -0.12], hi: [0.5, 0.66, 0.12] });
  assert.match(said, /1 wide, 0\.66 high and 0\.24 long/);
  assert.match(said, /from \+x to \+z, made 0\.47 times as large/);
  assert.match(said, /now 0\.113 m wide, 0\.31 m high, 0\.47 m long, with 3 joints/);
});

test('what can\'t be worn is refused in words', () => {
  assert.throws(() => encodeSkin(read(still({ nodes: [{ name: 'post', mesh: 0, scale: [-1, 1, 1] }] }))), /mirrored/);
  assert.throws(() => encodeSkin(read(still({ primitive: { mode: 1 } }))), /lines, points or strips/);
  assert.throws(() => encodeSkin(read(still({ nodes: [{ name: 'nothing' }] }))), /nothing to see/);
});

test('a broken answer of the figure\'s program is never believed', () => {
  const good = answer({ corners: 4 });
  assert.ok(decodeStill(good, 4));
  for (let n = 0; n < good.length; n += 3) assert.throws(() => decodeStill(good.subarray(0, n), 4));
  assert.throws(() => decodeStill(good, 5));
  assert.throws(() => decodeStill(answer({ corners: 4, which: () => [9, 0, 0, 0] }), 4));
  assert.throws(() => decodeStill(answer({ corners: 4, joints: [[0, [0, 0, 0], 'a']] }), 4));
  assert.throws(() => decodeStill(answer({ corners: 4, size: NaN }), 4));
  for (const w of [NaN, -0.5, 7]) assert.throws(() => decodeStill(answer({ corners: 4, much: () => [w, 0, 0, 0] }), 4));
});

test('the picture stands the skin just where the weights were reckoned', () => {
  const file = read(still({ nodes: [{ name: 'post', mesh: 0, translation: [1, -1, 3] }] })), skin = encodeSkin(file);
  for (const quarter of [0, 1, 2, 3]) {
    const it = decodeStill(answer({ corners: 4, quarter, size: 0.5, lift: 0.5 }), 4), { places, corners } = standing(skin, it);
    assert.ok(near(atRest(dressed(file, skin.parts, it).bytes), [0, 1, 2, 3].map((i) => [...places.subarray(i * 3, i * 3 + 3)])));
    assert.deepEqual([...corners], TRIANGLES);
  }
});

test('the points picture is a PNG of a sane size, also for tiny, huge and flat things and for a point far off', () => {
  for (const k of [0.001, 1, 5000]) for (const joints of [[], [{ up: -1, at: [0, k, 0], name: 'hips' }, { up: 0, at: [900 * k, k, 0], name: 'chest' }]]) {
    const { bytes, width, height } = pointsPicture(Float32Array.from(POST, (x) => x * k), TRIANGLES, joints);
    assert.equal(bytes.toString('latin1', 1, 4), 'PNG');
    assert.ok(width > 200 && width < 4600 && height > 200 && height < 4600, `${width} x ${height}`);
  }
  // every joint stands in every picture where its numbers say: from the side ahead is to the right, from the front its left is to the right, from above its left is up
  const { drawn, width, height } = pointsPicture(Float32Array.from([-1, 0, -2, 1, 0, 2, -1, 2, 2]), [0, 1, 2], [[0, 1, 0], [0, 1, 1], [0.5, 1, 0], [0, 1.5, 0], [0, 1, 900]].map((at, i) => ({ up: i ? 0 : -1, at, name: `j${i}` })));
  assert.deepEqual(drawn.map((all) => all.length), [5, 5, 5]);
  assert.ok(drawn.flat(2).every((x) => x >= 0 && x <= Math.max(width, height)));
  const [side, front, above] = drawn, way = (all, i) => all[i].map((x, k) => Math.sign(Math.round(x - all[0][k])));
  assert.deepEqual([way(side, 1), way(front, 1), way(above, 1)], [[1, 0], [0, 0], [1, 0]]);
  assert.deepEqual([way(side, 2), way(front, 2), way(above, 2)], [[0, 0], [1, 0], [0, -1]]);
  assert.deepEqual([way(side, 3), way(front, 3), way(above, 3)], [[0, -1], [0, -1], [0, 0]]);
  assert.deepEqual([0.31, 1, 2.6, 5.2].map((x) => +gridStep(x).toPrecision(3)), [0.02, 0.1, 0.2, 0.5]);
  assert.match(pointsList([{ name: 'hips', at: [0, 1, 0] }])[0], /1 hips +0\.000 +1\.000 +0\.000/);
});

test('each movement goes to its own joint, also where limbs branch off and the reader numbers them otherwise', () => {
  const joints = [[-1, [0, 1, 0], 'hips'], [0, [0, 1.5, 0], 'chest'], [1, [0, 2, 0], 'head'], [0, [0.3, 0.9, 0], 'leg.L'], [3, [0.3, 0.1, 0], 'foot.L'], [0, [-0.3, 0.9, 0], 'leg.R'], [5, [-0.3, 0.1, 0], 'foot.R']];
  const file = read(still()), skin = encodeSkin(file), it = decodeStill(answer({ corners: 4, joints }), 4), plain = readSkeleton(dressed(file, skin.parts, it).bytes), skeleton = inOrder(plain, it);
  // without this the test would prove nothing
  assert.notDeepEqual(plain.joints.map((j) => j.name), joints.map((j) => j[2]));
  assert.deepEqual(skeleton.joints.map((j) => [j.up, j.name, j.index]), joints.map(([up, , name], i) => [up, name, i]));
  // one clip of two moments in which every joint is lifted by a height of its own
  const parts = [], u32 = (...all) => all.forEach((x) => { const b = Buffer.alloc(4); b.writeUInt32LE(x); parts.push(b); }), f32 = (...all) => all.forEach((x) => { const b = Buffer.alloc(4); b.writeFloatLE(x); parts.push(b); });
  u32(1, 4); parts.push(Buffer.from('Lift')); f32(1, 0, 0); u32(2, 2, 0, joints.length);
  joints.forEach(([, [x, y, z]], i) => { u32(i, 3); f32(x, y, z, x, y + (i + 1) / 100, z, 0, 0, 0, 1, 0, 0, 0, 1); });
  u32(0);
  const glb = readGlb(applyMoves(skeleton, Buffer.concat(parts)).bytes), { json } = glb, up = new Map(json.nodes.flatMap((n, i) => (n.children ?? []).map((c) => [c, i]))), [clip] = json.animations;
  const end = (i) => { const c = clip.channels.find((x) => x.target.node === i && x.target.path === 'translation'), t = c ? numbers(glb, clip.samplers[c.sampler].output, 'moves').out.slice(-3) : json.nodes[i].translation, on = up.has(i) ? end(up.get(i)) : [0, 0, 0]; return [...t].map((x, k) => x + on[k]); };
  for (const [i, [, [x, y, z], name]] of joints.entries()) assert.ok(near([end(json.nodes.findIndex((n) => n.name === name))], [[x, y + (i + 1) / 100, z]]), name);
});

test('joints outside the body are told in one sentence, and with most of them outside it is no figure', () => {
  const joints = Array.from({ length: 10 }, (_, i) => [i - 1, [0, i, 0], `back.${i}`]), it = (outside, loose = 0, hole = 0) => misplaced(decodeStill(answer({ corners: 4, joints, outside, loose, hole }), 4), 'points.png');
  assert.deepEqual(it([]), { hints: [] });
  assert.match(it([3]).hints[0].what, /lies back\.3$/);
  assert.equal(it([1, 2, 3]).hints.length, 1);
  assert.match(it([1], 2).hints[1].what, /2 of its pieces are seen by no joint/);
  assert.match(it([], 0, 0.03).hints[0].what, /has a hole, and only cells 3 cm wide close it/);
  assert.match(it([], 0, -1).hints[0].what, /stands wide open/);
  const limbs = [[-1, [0, 1, 0], 'hips'], ...['L', 'R'].flatMap((s) => ['upper', 'lower', 'foot'].map((x, i) => [i ? i + (s === 'L' ? 0 : 3) : 0, [0, 1, 0], `leg.${s}.${x}`])), [0, [0, 1, 0], 'chest'], [0, [0, 1, 0], 'neck.1']];
  assert.match(misplaced(decodeStill(answer({ corners: 4, joints: limbs, outside: [1, 2, 3, 4] }), 4), 'p').hints[0].what, /lie all of leg\.L, leg\.R\.upper$/);
  const most = it([0, 1, 2, 3, 4, 5, 6, 7]);
  assert.match(most.problem.what, /8 of its 10 joints lie outside the body: back\.0, .* and 2 more/);
  assert.match(most.problem.fix, /points\.png.*faces or tall/);
  assert.throws(() => it([10]));
});

/** Runs it, wants a sentence and no crash, and that within a moment. */
const told = (work, what) => { const from = performance.now(); assert.throws(work, (e) => { assert.equal(e.name, 'Stopped', `${e.name}: ${e.message}`); assert.match(e.message, what); return true; }); assert.ok(performance.now() - from < 3000, `${Math.round(performance.now() - from)} ms`); };

test('whatever a strange file says of its scene, parts and numbers, it is a sentence and no crash', () => {
  const word = { toString: 1 };
  for (const [change, what] of [
    [(j) => { j.scene = 7; }, /scene/], [(j) => { j.scene = word; }, /scene/], [(j) => { j.scenes[0].nodes = 'all'; }, /names a part/], [(j) => { j.scenes[0].nodes = [0, 99]; }, /names a part/],
    [(j) => { j.nodes[0].mesh = 5; }, /mesh/], [(j) => { j.nodes[0].mesh = 'constructor'; }, /mesh/], [(j) => { delete j.meshes; }, /mesh/], [(j) => { j.nodes[0].skin = 0; }, /skin/],
    [(j) => { j.meshes[0].primitives = word; }, /mesh/], [(j) => { j.meshes[0].primitives = [null]; }, /mesh/], [(j) => { j.meshes[0].primitives = []; }, /mesh/], [(j) => { delete j.meshes[0].primitives[0].attributes; }, /mesh/],
    [(j) => { j.meshes[0].primitives[0].attributes.POSITION = word; }, /places/], [(j) => { j.meshes[0].primitives[0].attributes.POSITION = 1; }, /places/], [(j) => { j.meshes[0].primitives[0].indices = 0; }, /triangles/], [(j) => { j.meshes[0].primitives[0].indices = 44; }, /triangles/],
    [(j) => { j.accessors[0].sparse = { count: 1 }; }, /sparse/], [(j) => { delete j.accessors[1].bufferView; }, /not at all/], [(j) => { j.accessors[1].normalized = true; }, /triangles/], [(j) => { j.accessors[0].count = 0; }, /places/],
  ]) { const file = read(still()); change(file.json); told(() => encodeSkin(file), what); }
  // a name that is no text is no name
  const odd = read(still());
  odd.json.nodes[0].name = word;
  assert.equal(encodeSkin(odd).parts[0].name, 'part 0');
  for (const x of [NaN, Infinity, 1e30, 20000]) { const file = read(still()); file.bin.writeFloatLE(x, 0); told(() => encodeSkin(file), /no number, or further/); }
});

test('a small file that says it is a big one gets no room for it', () => {
  // one shape in a thousand places, one accessor that claims five million numbers, and one long shape that would be copied for each place
  const many = read(still({ nodes: Array.from({ length: 1000 }, (_, i) => ({ name: `n${i}`, mesh: 0 })) }));
  told(() => encodeSkin(many), /more than 256 parts/);
  for (const [k, type] of [[0, 'VEC3'], [1, 'SCALAR']]) { const file = read(still()); Object.assign(file.json.accessors[k], { count: 5_000_000, type }); told(() => encodeSkin(file), /has more than/); }
  const heavy = read(still({ nodes: Array.from({ length: 200 }, () => ({ mesh: 0 })) }));
  heavy.json.meshes[0].extras = 'x'.repeat(1e6);
  const skin = encodeSkin(heavy);
  told(() => dressed(heavy, skin.parts, decodeStill(answer({ corners: 800 }), 800)), /too many times/);
});

test('the points picture comes to an end, also with triangles by the hundred thousand over the whole of it', () => {
  const from = performance.now(), corners = Array.from({ length: 200_000 }, () => TRIANGLES).flat();
  const { bytes } = pointsPicture(Float32Array.from(POST), corners, [{ up: -1, at: [0, 0, 0], name: 'hips' }, { up: 0, at: [1e6, -1e6, 1e6], name: 'far' }]);
  assert.equal(bytes.toString('latin1', 1, 4), 'PNG');
  assert.ok(performance.now() - from < 15000, `${Math.round(performance.now() - from)} ms`);
});

test('a figure without lines yet comes back with how it was put up, and with the lines that were found', () => {
  const u32 = (...xs) => Buffer.from(new Uint32Array(xs).buffer), f32 = (...xs) => Buffer.from(new Float32Array(xs).buffer), up = answer({ corners: 0, quarter: 3, size: 0.5, lift: 0.1, joints: [] }).subarray(0, 16);
  // no more turn, unsure, one leg, no hooves, no lines
  const it = decodeStill(Buffer.concat([up, u32(0, 0, 1, 0, 0)]), 4);
  assert.deepEqual([it.quarter, it.size, it.joints, it.legs, it.lines], [3, 0.5, [], 1, []]);
  const found = Buffer.concat([up, u32(2, 1, 4, 1, 1), u32(6), Buffer.from('hind.L'), u32(2, 2), f32(0.5, 1, -0.25), u32(0), f32(0.5, 0, -0.25), u32(1)]), leg = decodeStill(found, 4);
  assert.deepEqual([it.hoofed, leg.turn, leg.sure, leg.legs, leg.hoofed], [false, 2, true, 4, true]);
  assert.deepEqual(leg.lines, [{ name: 'hind.L', does: 'Leg', points: [{ at: [0.5, 1, -0.25], seen: false }, { at: [0.5, 0, -0.25], seen: true }] }]);
  for (let n = 0; n < found.length; n += 3) assert.throws(() => decodeStill(found.subarray(0, n), 4));
  assert.deepEqual(asJoints(leg.lines).guessed, ['hind.L 1']);
  assert.match(putUp(it, { lo: [0, 0, 0], hi: [2, 1, 1] }), /from \+x to \+z, made 0\.5 times as large.*now 0\.5 m wide, 0\.5 m high, 1 m long$/);
});

test('lines across the body are named and refuse nothing, lines the wrong way round are named, and a guessed front is called a guess', () => {
  const said = (askew) => misplaced(decodeStill(answer({ corners: 4, askew }), 4), 'points.png');
  assert.equal(said(0).problem, undefined);
  assert.equal(said(1).problem, undefined);
  assert.ok(said(1).hints.some((h) => /lie across the body/.test(h.what)));
  assert.equal(said(2).problem, undefined);
  assert.ok(said(2).hints.some((h) => /head seems to be where the lines have the tail/.test(h.what)));
  assert.ok(figureText('Cow', 1.4, [], '+z', false).includes(UNSURE));
  assert.ok(!figureText('Cow', 1.4, []).includes(UNSURE));
});

test('a figure that nobody has looked at stays locked, whatever stands above that line', () => {
  const written = figureText('Cow', 1.4, [{ name: 'back', does: 'Back', points: [[0, 1, -0.4], [0, 1, 0.4]].map((at) => ({ at })) }]), open = written.replace(`${GATE}\n`, '');
  assert.ok(unseen(written) && unseen(`// made for our farm, MIT\n\n${written}`) && unseen(`\r\n  ${written}`) && unseen(written.replaceAll('\n', '\r\n')));
  assert.ok(!unseen(open) && !unseen(`${open}// the first line said "// Not looked at yet"\n`));
});

test('the file of an animal on hooves says so, and no other one does', () => {
  const lines = [{ name: 'back', does: 'Back', points: [{ at: [0, 1, 0] }, { at: [0, 1, 1] }] }], text = (hoofed) => figureText('Cow', 1.4, lines, '+z', true, hoofed);
  assert.match(text(true), /carve\.Figure \{\n {8}like: \.Hoofed, \/\/ .*\n {8}lines: \[/);
  assert.equal(text(true).replace(/ +like: .*\n/, ''), text(false));
  assert.equal(figureText('Cow', 1.4, [], '+z', true, true), figureText('Cow', 1.4, []));
});
