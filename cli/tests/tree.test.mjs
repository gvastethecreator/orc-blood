// orc make for trees, with the example of docs/models.md: three files that the engine takes, near, middle and far in one, and numbers that make no tree are told.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { flatten, measure, nearestOnly, numbers, readGlb } from '../lib/glb.mjs';
import { isTree, mendOf } from '../lib/make.mjs';
import { judgeClang } from '../lib/tools.mjs';
import { formsIn } from '../lib/tree.mjs';
import { game, says } from './kit.mjs';

const GUIDE = fs.readFileSync(path.join(import.meta.dirname, '../../docs/models.md'), 'utf8'), OAK = /```blood tree\n([^]*?)```/.exec(GUIDE)[1], clang = judgeClang(), skip = !clang.ok && `needs ${clang.need}`;
const g = game(({ write }) => {
  write('models/oak.blood', OAK);
  write('models/facets.blood', 'namespace models\npub fn facets() -> carve.Tree { carve.Tree { seed: 2, high: 6.0, wide: 6.0, clear: 1.2, thick: 0.4, twigs: 200, cards: 150, flat: true } }\n');
  write('models/nothing.blood', 'namespace models\npub fn nothing() -> carve.Tree { carve.Tree { high: 0.0 } }\n');
});
after(() => g.end());

test('a tree is known by its function, and nothing else is one', () => {
  assert.ok(isTree('oak', OAK));
  for (const text of ['pub struct Oak {}', 'pub fn oak() -> f32 { 1.0 }', '// pub fn oak() -> carve.Tree', 'pub fn oaks() -> carve.Tree {']) assert.ok(!isTree('oak', text), text);
  assert.match(mendOf('its tree has high 0: it goes from 1 to 60'), /A tree/);
});
test('numbers that are not whole are refused', () => {
  const b = Buffer.alloc(16); b.writeUInt32LE(1, 8);
  assert.throws(() => formsIn(b), /not whole/);
  assert.throws(() => formsIn(Buffer.alloc(3)), /not whole/);
});
test('the tree of the guide: three files, forms that share their pictures, both sides of its leaves', { skip }, async () => {
  const { code, json: said } = await g.orc('make', 'oak', '--json'), file = (n) => readGlb(g.read(`assets/${n}.glb`));
  assert.equal(code, 0, JSON.stringify(said.problems));
  const oak = file('oak'), { json } = oak;
  assert.deepEqual(json.nodes.map((n) => n.name), ['form_0', 'form_28', 'form_70']);
  assert.equal(json.images.length, 5);
  const leaves = json.materials.find((m) => /^season_leaves_[0-9a-f]{6}$/.test(m.name));
  assert.ok(leaves.alphaMode === 'MASK' && leaves.doubleSided && leaves.pbrMetallicRoughness.metallicFactor === 0);
  // whoever multiplies by the corner's colour still sees each leaf
  for (const m of json.meshes) for (const p of m.primitives) { const c = numbers(oak, p.attributes.COLOR_0, 'its colours').out; for (let i = 3; i < c.length; i += 4) assert.ok(c[i] >= 0.59); }
  const { problems, facts } = measure(oak);
  assert.deepEqual(problems, []);
  // only the near form counts, for only one is ever drawn
  const all = json.meshes.flatMap((m) => m.primitives).reduce((s, p) => s + json.accessors[p.indices].count / 3, 0);
  assert.ok(flatten(oak).triangles.length < all && facts.triangles === flatten(oak).triangles.length);
  for (const n of ['oak_leaf', 'oak_litter']) assert.deepEqual(measure(file(n)).problems, [], n);
});
test('a tree of facets has no picture on its wood and says the wind where one would lie', { skip }, async () => {
  assert.equal((await g.orc('make', 'facets')).code, 0);
  const { json } = readGlb(g.read('assets/facets.glb')), solid = json.materials.findIndex((m) => m.name === 'solid');
  assert.ok(solid >= 0 && !json.materials[solid].pbrMetallicRoughness.baseColorTexture);
  for (const m of json.meshes) for (const p of m.primitives) assert.equal(p.material === solid, p.attributes.TEXCOORD_1 === undefined);
});
test('numbers that make no tree are told with words, and nothing is written', { skip }, async () => {
  const { json } = await g.orc('make', 'nothing', '--json');
  assert.ok(says(json, /nothing/, /its tree has high 0\.0: it goes from 1\.0 to 60\.0/), JSON.stringify(json.problems));
  assert.ok(!fs.existsSync(g.file('assets/nothing.glb')));
  assert.ok(says((await g.orc('make', 'oak', '--draft', '--json')).json, null, /for shapes/));
});
test('a picture of a tree shows its near form, however far away it is drawn', { skip }, async () => {
  const bytes = g.read('assets/oak.glb'), { json } = readGlb(nearestOnly(bytes));
  assert.deepEqual(json.nodes.map((n) => [n.name, n.mesh]), [['shown', 0], ['shown', undefined], ['shown', undefined]]);
  assert.equal(nearestOnly(g.read('assets/oak_leaf.glb')).length, g.read('assets/oak_leaf.glb').length);
});
