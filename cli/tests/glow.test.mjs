// What glows in a shape of orc make gets a picture of its own in the file; what doesn't has none.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { packed } from '../lib/pack.mjs';

/** One triangle with pictures of 16 points, as carve/painted.blood writes it. `glow`: how much each point glows, or null. `bare`: how many columns no triangle covers. */
function part(glow, bare = 0) {
  const size = 16, head = Buffer.alloc(16), corners = Buffer.alloc(3 * 32), order = Buffer.alloc(12), art = Buffer.alloc(size * size * 9);
  [3, 3, size + (glow ? 65536 : 0), 0].forEach((x, i) => head.writeUInt32LE(x, i * 4));
  [[0, 0, 0, 0, 0, 1, 0, 0], [1, 0, 0, 0, 0, 1, 1, 0], [0, 1, 0, 0, 0, 1, 0, 1]].forEach((c, i) => c.forEach((x, j) => corners.writeFloatLE(x, i * 32 + j * 4)));
  [0, 1, 2].forEach((x, i) => order.writeUInt32LE(x, i * 4));
  for (let i = 0; i < size * size; i++) if (i % size >= bare) [200, 100, 50, 128, 128, 255, 255, 180, 0].forEach((x, j) => { art[i * 9 + j] = x; });
  return Buffer.concat([head, corners, order, art, ...(glow ? [Buffer.from(Array.from({ length: size * size }, (_, i) => (i % size >= bare ? glow : 0)))] : [])]);
}
async function made(t, bytes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-glow-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'a.part'), bytes);
  return (await packed([['a', path.join(dir, 'a.part')]])).bytes;
}
const said = (glb) => JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
const file = async (t, bytes) => said(await made(t, bytes));
/** The pictures in a file, as they are packed. */
const pictures = (glb) => { const it = said(glb), from = 28 + glb.readUInt32LE(12); return it.images.map(({ bufferView }) => { const v = it.bufferViews[bufferView]; return glb.subarray(from + v.byteOffset, from + v.byteOffset + v.byteLength); }); };

test('only what glows has a picture of its light', async (t) => {
  const [dark, lit] = [await file(t, part(null)), await file(t, part(255))];
  assert.equal(dark.images.length, 3);
  assert.equal(dark.materials[0].emissiveTexture, undefined);
  assert.equal(dark.materials[0].emissiveFactor, undefined);
  assert.equal(lit.images.length, 4);
  assert.deepEqual(lit.materials[0].emissiveTexture, { index: 3 });
  assert.deepEqual(lit.materials[0].emissiveFactor, [1, 1, 1]);
});
test('the glow goes on beside what the triangles cover, as the colour does, or a dark line would show along every seam', async (t) => {
  const [whole, bare] = [pictures(await made(t, part(255))), pictures(await made(t, part(255, 7)))];
  assert.ok(whole[0].equals(bare[0]), 'the colour');
  assert.ok(whole[3].equals(bare[3]), 'the glow');
  assert.ok(!whole[3].equals(pictures(await made(t, part(128)))[3]), 'half a glow is another picture');
});
test('a file that says it glows and ends too early is refused', async (t) => {
  await assert.rejects(file(t, part(255).subarray(0, -1)), /is not whole/);
});

/** Several of them in one file, as carve/make.blood writes a shape that lies on several sheets. */
const several = (...parts) => { const word = (x) => { const b = Buffer.alloc(4); b.writeUInt32LE(x); return b; }; return Buffer.concat([word(0xffffffff), word(parts.length), ...parts.flatMap((p) => [word(p.length), p])]); };
test('a shape on several sheets has its pictures and a material for each', async (t) => {
  const it = await file(t, several(part(null), part(255)));
  assert.equal(it.materials.length, 2);
  assert.equal(it.images.length, 7);
  assert.equal(it.materials[0].emissiveTexture, undefined);
  assert.deepEqual(it.materials[1].emissiveTexture, { index: 6 });
  assert.equal(it.nodes.length, 1);
  assert.deepEqual(it.meshes.map((m) => m.primitives.map((p) => p.material)), [[0, 1]]);
});
test('sheets that end too early, or have something behind them, are refused', async (t) => {
  const whole = several(part(null), part(null));
  await assert.rejects(file(t, whole.subarray(0, -1)), /is not whole/);
  await assert.rejects(file(t, Buffer.concat([whole, Buffer.alloc(4)])), /is not whole/);
  await assert.rejects(file(t, several()), /is not whole/);
});
