// Pipelines that are made beside the game (their shader says `// beside: -N` or `+N`, or names each in `// meanwhile: N>M`), and those that are made
// side by side before the first picture, with a pretended card. Needs no tools.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Host } from '../web/host.js';

const kept = {};
before(() => {
  for (const [name, value] of Object.entries({ navigator: { gpu: { getPreferredCanvasFormat: () => 'bgra8unorm' } }, GPUTextureUsage: { COPY_DST: 2 }, GPUShaderStage: { VERTEX: 1, FRAGMENT: 2 } })) {
    kept[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
  }
});
after(() => { for (const [name, was] of Object.entries(kept)) if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name]; });

const spec = (shader) => [shader, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const words = (...all) => new Uint8Array(new Uint32Array(all.flatMap(([op, ...a]) => [op, a.length, ...a])).buffer);
const shader = (id, text = '') => { const b = Buffer.from(text), full = Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4)]); return [8, id, b.length, ...new Uint32Array(new Uint8Array(full).buffer)]; };
const pipeline = (id, by) => [11, id, ...spec(by)];
const target = [4, 50, 8, 8, 1, 1, 1, 0x10], picture = (...ids) => [[12, 1, 0, 50, 0, 0, 0, 0, 0, 0, 0, 0], ...ids.map((id) => [13, id]), [19]];

/** A host whose card makes pipelines beside the game only when the test says so. */
function stage(beside, older = null) {
  const s = { used: [], bound: [], waits: [], told: [] };
  let layouts = 0;
  const device = {
    addEventListener() {},
    createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
    createTexture: () => ({ depthOrArrayLayers: 1, mipLevelCount: 1, createView: () => ({}), destroy() {} }),
    createPipelineLayout: () => ({}),
    createBindGroupLayout: () => ({ n: ++layouts }),
    createBindGroup: ({ layout }) => ({ layout }),
    createRenderPipeline: ({ vertex }) => ({ at: 'once', module: vertex.module }),
    createRenderPipelineAsync: () => new Promise((ok, no) => { s.waits.push({ ok: () => ok({ at: 'beside', n: s.waits.length }), no }); }),
    createCommandEncoder: () => ({ beginRenderPass: () => ({ setPipeline: (p) => s.used.push(p.at), setBindGroup: (_, g) => s.bound.push(g.layout.n), end() {} }), finish: () => ({}) }),
    queue: { submit() {} },
  };
  s.host = new Host(device, null, (p) => s.told.push(p), older);
  s.host.beside = beside;
  s.draw = (...ids) => { s.used = []; s.host.run(words(...picture(...ids))); return s.used; };
  s.host.run(words(target, shader(1), shader(2, '// beside: -10\nfn a() {}'), pipeline(10, 1), pipeline(11, 1), pipeline(20, 2), pipeline(21, 2)));
  // each picture begins one of them
  s.begin = () => { while (s.host.queue.length) s.host.run(words()); };
  return s;
}
const soon = () => new Promise((ok) => { setImmediate(ok); });

test('the game goes on with the usual pipelines until all are there, then they change together', async () => {
  const s = stage(true);
  assert.deepEqual(s.draw(20, 21), ['once', 'once']);
  assert.equal(s.waits.length, 2);
  s.waits[1].ok();
  await soon();
  assert.deepEqual(s.draw(20, 21), ['once', 'once']);
  s.waits[0].ok();
  await soon();
  assert.deepEqual(s.draw(20, 21, 10), ['beside', 'beside', 'once']);
  // one more that comes later waits for itself only
  s.host.run(words(pipeline(12, 1), pipeline(22, 2)));
  assert.deepEqual(s.draw(20, 22), ['beside', 'once']);
  s.waits[2].ok();
  await soon();
  assert.deepEqual(s.draw(20, 22), ['beside', 'beside']);
  assert.deepEqual(s.told, []);
});
test('it goes the other way round, too: the usual one made later, the painted one drawn meanwhile', async () => {
  const s = stage(true);
  s.host.run(words(shader(4, '// beside: +10\n'), pipeline(13, 1), pipeline(3, 4)));
  assert.deepEqual(s.draw(3), ['once']);
  s.begin();
  for (const one of s.waits) one.ok();
  await soon();
  assert.deepEqual(s.draw(3), ['beside']);
});
test('the tools have them at once', () => {
  const s = stage(false);
  assert.equal(s.waits.length, 0);
  const made = s.host.objects.get(20).pipeline;
  assert.equal(made.module, s.host.objects.get(2).module);
  s.draw(20);
  assert.equal(s.host.missing, 0);
});
test('if one can not be made, the game keeps its usual light and the page hears of it', async () => {
  const s = stage(true);
  s.begin();
  s.waits[0].ok();
  s.waits[1].no(new Error('no such entry point'));
  await soon();
  assert.deepEqual(s.draw(20, 21), ['once', 'once']);
  assert.deepEqual(s.told, [{ kind: 'card', text: 'no such entry point' }]);
});
test('what was still being made for a game that is over touches the next one in nothing', async () => {
  const s = stage(true);
  s.begin();
  const old = s.waits.slice();
  s.host.clear();
  s.host.run(words(target, shader(1), shader(2, '// beside: -10\n'), pipeline(10, 1), pipeline(20, 2)));
  old[0].ok();
  old[1].no(new Error('too late'));
  await soon();
  assert.deepEqual(s.draw(20), ['once']);
  assert.deepEqual(s.told, []);
  s.waits[2].ok();
  await soon();
  assert.deepEqual(s.draw(20), ['beside']);
});
test('only the first line of a shader counts', () => {
  const s = stage(true);
  s.host.run(words(shader(3, 'fn a() {}\n// beside: -10\n'), pipeline(23, 3)));
  s.begin();
  assert.equal(s.waits.length, 2);
  assert.deepEqual(s.draw(23), ['once']);
});
test('a pipeline that has nothing to be drawn with meanwhile is refused', () => {
  const s = stage(true);
  assert.throws(() => s.host.run(words(pipeline(29, 2))), /it uses the pipeline 19, and there is none/);
});
test('one with a layout of its own names what stands for it, and its group is exchanged as long', async () => {
  const s = stage(true);
  const layout = (id) => [9, id, 0], group = (id, of) => [10, id, of], bind = (id) => [14, 0, id];
  const draw = (...what) => { s.used = []; s.bound = []; const [begin, end] = picture(); s.host.run(words(begin, ...what, end)); return [s.used, s.bound]; };
  s.host.run(words(layout(60), layout(61), group(62, 60), group(63, 61), shader(5, '// meanwhile: 40>10 63>62\n'), pipeline(40, 5), pipeline(41, 5)));
  // the first with its stand-in and that one's group; the second isn't named, so it is made at once
  assert.deepEqual(draw([13, 40], bind(63), [13, 41], bind(63), [13, 10], bind(62)), [['once', 'once', 'once'], [1, 2, 1]]);
  // one that is to be drawn with 40 meanwhile gets what stands for 40, and the group with it
  s.host.run(words(shader(6, '// beside: +10\n'), pipeline(30, 6)));
  assert.deepEqual(draw([13, 30], bind(63)), [['once'], [1]]);
  // no pass goes on with what the one before exchanged
  assert.deepEqual(draw(bind(63)), [[], [2]]);
  s.begin();
  for (const one of s.waits) one.ok();
  await soon();
  assert.deepEqual(draw([13, 40], bind(63), [13, 30], bind(63)), [['beside', 'beside'], [2, 2]]);
  assert.deepEqual(s.told, []);
});

/** The same card, and a game that asks for two pipelines before its first picture, which wants a third. */
function early(older = null) {
  const s = stage(true, older);
  s.host.clear();
  s.waits.length = 0;
  s.host.together = [];
  s.host.run(words(target, shader(1), pipeline(10, 1), pipeline(11, 1)));
  const [begin, end] = picture();
  s.first = words(begin, [13, 10], end, shader(3), pipeline(12, 3), begin, [13, 11], [13, 12], end);
  s.show = async (stream = s.first) => { const left = await s.host.ahead(stream); s.used = []; s.host.run(stream, left); return s.used; };
  return s;
}
test('before the first picture all are asked for at once, its own as well, and it waits for the last', async () => {
  const s = early();
  let seen = null;
  const shown = s.show().then((used) => { seen = used; });
  assert.equal(s.waits.length, 3, 'none waits for another');
  s.waits[2].ok();
  s.waits[1].ok();
  await soon();
  assert.equal(seen, null);
  s.waits[0].ok();
  await shown;
  assert.deepEqual(seen, ['beside', 'beside', 'beside']);
  // a later picture can't wait
  s.host.run(words(pipeline(13, 1)));
  assert.equal(s.waits.length, 3);
  assert.deepEqual(s.draw(13), ['once']);
});
test('one that is refused then is made in the usual way, so the browser says what is wrong with it, and the page goes on', async () => {
  const s = early(), shown = s.show();
  s.waits[0].no(new Error('no such entry point'));
  s.waits[1].ok();
  s.waits[2].ok();
  assert.deepEqual(await shown, ['once', 'beside', 'beside']);
  assert.deepEqual(s.told, []);
});
test('a pass that comes before they are there is drawn all the same', async () => {
  const s = early();
  assert.deepEqual(s.draw(10), ['once']);
  const shown = s.show();
  for (const one of s.waits) one.ok();
  assert.deepEqual(await shown, ['once', 'beside', 'beside'], 'it is not exchanged once more');
});
test('a number in it that nothing has is told at its command, as always', () => {
  const wrong = pipeline(12, 3).with(11, 1);      // one layout
  assert.throws(() => early().host.run(words(shader(3), [...wrong, 99])), /drawing command pipeline can't be followed/);
});
const OLDER = { olderShader: (code) => code }, five = [12, 13, 14, 15, 16].map((id) => pipeline(id, 3));
test('on an older phone no more than four are under way at once, and one that is there, refused or wanted sooner makes room for the next', async () => {
  const s = early(OLDER), [begin, end] = picture(), shown = s.show(words(shader(3), ...five, begin, ...[10, 11, 12, 13, 14, 15, 16].map((id) => [13, id]), end));
  assert.equal(s.waits.length, 4);
  assert.deepEqual(s.draw(16), ['once'], 'a pass can not wait for the last in the line');
  s.waits[1].no(new Error('no such entry point'));
  await soon();
  assert.equal(s.waits.length, 5);
  for (const i of [0, 2, 3, 4, 5]) { s.waits[i].ok(); await soon(); }
  assert.equal(s.waits.length, 6, 'and that one is not asked for a second time');
  assert.deepEqual(await shown, ['beside', 'once', 'beside', 'beside', 'beside', 'beside', 'once']);
  assert.deepEqual(s.told, []);
});
test('a number that the first picture frees and gives anew stays in its order', async () => {
  const s = early(), [begin, end] = picture(), shown = s.show(words(begin, [13, 10], end, [2, 10], pipeline(10, 1), begin, [13, 10], [13, 11], end));
  for (const one of s.waits) one.ok();
  assert.deepEqual(await shown, ['beside', 'once', 'beside']);
});
test('what stands in for a pipeline beside the game may itself be one of those', async () => {
  const s = early();
  s.host.run(words(shader(2, '// beside: -10\n'), pipeline(20, 2), shader(4, '// beside: +10\n'), pipeline(9, 1), pipeline(21, 2)));
  assert.equal(s.waits.length, 4, 'of the two beside the game only one is begun');
  const shown = s.show();
  for (const i of [0, 1, 2, 4]) s.waits[i].ok();      // all but those two
  await shown;
  assert.deepEqual(s.draw(20, 21), ['beside', 'beside']);
  const late = s.host.objects.get(20);
  assert.equal(late.pipeline, null, 'it is on its way still');
  assert.equal(late.instead.pipeline, s.host.objects.get(10).pipeline);
  s.waits[3].ok();
  s.waits[5].ok();
  await soon();
  assert.notEqual(late.pipeline, null);
  assert.deepEqual(s.told, []);
});
test('a game that ends meanwhile leaves the next one alone', async () => {
  const s = early(), old = s.waits.slice();
  s.host.clear();
  s.host.run(words(target, shader(1), pipeline(10, 1)));
  for (const one of old) one.ok();
  await soon();
  assert.deepEqual(s.draw(10), ['once']);
  // those that still wait for a place are not asked for any more, and whoever waits for them doesn't hang
  const p = early(OLDER), ahead = p.host.ahead(words(shader(3), ...five));
  p.host.clear();
  for (const one of p.waits) one.ok();
  await ahead;
  assert.equal(p.waits.length, 4);
  assert.deepEqual(p.told, []);
});
test('one that is described wrongly is refused before anything waits for it', async () => {
  const s = stage(true);
  assert.throws(() => s.host.run(words(pipeline(12, 1), [11, 22, 2, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 99])), /pipeline can't be followed/);
  assert.equal(s.host.missing, 2);
  assert.equal(s.host.objects.has(22), false);
  s.begin();
  for (const one of s.waits) one.ok();
  await soon();
  assert.deepEqual(s.draw(20, 21), ['beside', 'beside']);
});
test('each picture begins only one of them, and the card reads a shader only for its first pipeline', async () => {
  const s = stage(true), read = [];
  const { createShaderModule } = s.host.device;
  s.host.device.createShaderModule = (what) => { read.push(what.code.slice(0, 15)); return createShaderModule(what); };
  s.begin();
  const had = s.waits.length;
  s.host.run(words(shader(7, '// beside: -10\nfn b() {}'), shader(8, '// beside: -10\nfn c() {}'), shader(9), pipeline(24, 1), pipeline(34, 7), pipeline(25, 1), pipeline(35, 8)));
  // the plain one at once; of the two others the first
  assert.deepEqual(read, ['', '// beside: -10\n']);
  assert.equal(s.waits.length, had + 1);
  assert.equal(s.host.missing, had + 2);
  assert.deepEqual(s.draw(34, 35), ['once', 'once']);
  assert.equal(read.length, 3);
  assert.equal(s.waits.length, had + 2);
  for (const one of s.waits) one.ok();
  await soon();
  assert.deepEqual(s.draw(34, 35), ['beside', 'beside']);
  // behind the loading page all at once
  s.host.run(words(...[51, 52, 53, 54, 55].flatMap((id) => [pipeline(id - 10, 1), pipeline(id, 7)])));
  assert.equal(s.waits.length, had + 3);
  s.host.beginAll();
  assert.equal(s.waits.length, had + 7);
  assert.equal(s.host.queue.length, 0);
  // what a game that is over hadn't begun yet is never begun
  s.host.run(words(pipeline(26, 1), pipeline(36, 7), pipeline(27, 1), pipeline(37, 7)));
  s.host.clear();
  assert.equal(s.host.queue.length, 0);
});
