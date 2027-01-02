// WebGPU's compatibility mode, for older phones (web/older.js): one game with every effect draws the same in it as everywhere.
// Our Chrome enforces the mode's rules in software. How fast an old phone is, and what its driver does, only such a phone tells.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { throwAway } from '../lib/cache.mjs';
import { create } from '../lib/new.mjs';
import { png } from '../lib/png.mjs';
import { build } from '../lib/project.mjs';
import { Stage } from '../lib/stage.mjs';
import { olderEntry, olderLimits, olderShader } from '../web/older.js';

const REPO = path.join(import.meta.dirname, '../..'), at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-older-'));
after(() => throwAway(at));

/** A .glb with its materials changed. */
function changed(from, to, change) {
  const b = fs.readFileSync(path.join(REPO, from)), end = 20 + b.readUInt32LE(12), doc = JSON.parse(b.subarray(20, end));
  for (const m of doc.materials) change(m);
  let text = Buffer.from(JSON.stringify(doc));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)]);
  const out = Buffer.concat([b.subarray(0, 20), text, b.subarray(end)]);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(text.length, 12);
  fs.writeFileSync(to, out);
}
const GAME = `namespace game
pub struct Play { clock: u32 = 0, walker: kit.Actor, holes: kit.Actor }
impl kit.Game for Play {
    fn about() -> kit.About { kit.about("Every effect").sky("sky.png").reflection("room.png").model("leaf.glb").model("pane.glb").model("crown.glb") }
    fn harms() -> bool { true }
    fn decals() -> bool { true }
    fn cones() -> bool { true }
    fn lit_smoke() -> bool { true }
    fn soft_shadows() -> bool { true }
    fn pools() -> bool { true }
    fn ripples() -> bool { true }
    fn meadows() -> bool { true }
    fn rooms() -> bool { true }
    fn monitors() -> bool { true }
    fn wall_mirrors() -> bool { true }
    fn refracts() -> bool { true }
    fn filters() -> bool { true }
    fn depth_of_field() -> bool { true }
    fn highlights() -> bool { true }
    fn severs() -> bool { true }
    fn meshes(_level: u32) -> Vec<kit.Mesh> { [] }
    fn figures() -> Vec<str> { ["strider.glb", "holes.glb"] }
    fn crowds() -> Vec<(str, str)> { [("strider.glb", "Walk")] }
    fn start(_seed: u64, _level: u32) -> Self {
        Play { walker: kit.actor("strider.glb", 1.8, kit.vec3(-1.2, 0.0, 0.0)), holes: kit.actor("holes.glb", 1.8, kit.vec3(1.2, 0.0, 0.0)) }
    }
    fn step(mut g: Self, _i: kit.Input, mut _s: kit.Sound) {
        g.clock += 1
        g.walker.play("Walk")
        g.walker.step(kit.vec3(-1.2, 0.0, 0.0), kit.vec3(0.0, 0.0, 1.0))
        g.holes.play("Stand")
        g.holes.step(kit.vec3(1.2, 0.0, 0.0), kit.vec3(0.0, 0.0, 1.0))
    }
    fn draw(g: Self, mut p: kit.Picture) {
        p.camera = kit.camera(kit.vec3(0.0, 2.6, 7.0), kit.vec3(0.0, 1.0, -2.0), 60.0)
        p.time = g.clock.to_f32() * kit.STEP
        p.sharp_at = 7.0
        p.add(kit.Thing { shape: .Box, at: kit.vec3(0.0, -0.5, -8.0), size: kit.vec3(16.0, 1.0, 24.0), color: kit.rgb(0x8C8478), stuff: .Brick })
        p.add(kit.Thing { shape: .Box, at: kit.vec3(-3.4, 1.0, -1.0), size: kit.vec3(0.6, 2.0, 0.6), color: kit.rgb(0xB0A890), stuff: .Limestone, harm: kit.Harm { burnt: 0.6, embers: 0.5, wet: 0.4, frost: 0.3 } })
        p.add(kit.Thing { shape: .Ball, at: kit.vec3(3.4, 0.7, 0.4), size: kit.vec3(1.2, 1.2, 1.2), color: kit.rgb(0xD0D4DA), metal: 1.0, rough: 0.1 })
        p.add(kit.Thing { shape: .Model(0), at: kit.vec3(0.0, 1.2, -1.6) })
        p.add(kit.Thing { shape: .Model(1), at: kit.vec3(0.0, 0.8, 1.6) })
        p.add(kit.Thing { shape: .Model(2), at: kit.vec3(-2.2, 1.4, 1.2), size: kit.vec3(2.0, 2.0, 2.0), sway: 0.25, season: 0.7 })
        p.wind = kit.Wind { strong: 0.5 }
        p.precipitation(5, .Rain, p.camera.at, kit.vec3(16.0, 10.0, 16.0), 200, kit.vec3(1.0, 0.0, 0.0), kit.rgb(0xBECFE0))
        p.cloud_shade = .Some(kit.CloudShade { much: 0.45 })
        // after half a second in the light that a game may ask for
        p.painted_light = g.clock > 30
        p.sea = .Some(kit.Sea { level: -0.4, below: true, caustics: 0.5 })
        p.pool(kit.Liquid { at: kit.vec3(1.1, 0.02, 2.0), color: kit.rgb(0x296A70) })
        p.rings.push(kit.Ripple { at: kit.vec3(1.1, 0.02, 2.0), radius: 0.6, long: 0.4, steep: 0.2, foam: 0.3 })
        p.wet = .Some(kit.Wet { level: 0.0, much: 0.45 })
        p.beams = .Some(kit.Beams { much: 0.04, reach: 18.0 })
        p.reflect = .Some(kit.Reflect { map: 0, room: .Some(kit.ReflectionRoom { low: kit.vec3(-8.0, 0.0, -20.0), high: kit.vec3(8.0, 4.0, 4.0), at: kit.vec3(0.0, 1.5, -2.0) }) })
        p.lamps.push(kit.Lamp { at: kit.vec3(-2.4, 1.8, 0.8), color: kit.rgb(0xFFA048), reach: 5.0, bright: 1.5, casts: true })
        p.lamps.push(kit.Lamp { at: kit.vec3(2.0, 2.8, 1.0), way: kit.vec3(-0.5, -0.8, -1.0), cone: 1.0, beam: 0.3, size: 0.2, color: kit.rgb(0xFFE7C4), reach: 6.0, bright: 1.2, casts: true })
        p.stream(3, "smoke", kit.vec3(2.4, 0.1, -1.0), kit.Burst { look: .Smoke, size: 0.5, falls: -0.6, bright: 1.0 })
        p.stream(4, "sparks", kit.vec3(-2.4, 0.4, 0.6), kit.Burst {})
        p.sign(kit.Sign { at: kit.vec3(0.0, 2.6, -1.0), wide: 1.6, high: 0.4, back: .Some(kit.rgb(0x0B1520)), text: "101.3 kPa" })
        p.screen(kit.Screen { at: kit.vec3(2.2, 2.7, 2.0), wide: 1.6, high: 0.9, camera: kit.camera(kit.vec3(-4.0, 2.0, 4.0), kit.vec3(0.0, 0.6, -1.0), 60.0), scanlines: 0.25 })
        p.mirror(kit.WallMirror { at: kit.vec3(-2.2, 2.9, 2.0), turn: kit.turn_about(kit.RIGHT, 0.7), wide: 1.4, high: 1.0, rough: 0.2, crack: 0.7 })
        let grass = kit.meadow(kit.vec3(3.6, 0.0, 1.0), 3.0, 4.0, { (x: f32, z: f32) -> kit.Turf => kit.Turf { high: 0.4 } })
        grass.press(kit.vec3(4.6, 0.0, 3.0), 0.5)
        p.meadow(grass)
        p.decal(kit.Decal { at: kit.vec3(-0.6, 0.0, 3.0), size: kit.vec3(1.6, 0.3, 1.6), color: kit.rgb(0x8A1010) })
        p.add(kit.Thing { shape: .Ball, at: kit.vec3(0.9, 1.6, 3.4), size: kit.vec3(0.9, 0.9, 0.9), color: kit.rgb(0xDDF2FF), refract: 0.35 })
        p.warp(kit.Warp { at: kit.vec3(-0.8, 2.0, 3.6), kind: .Lens, radius: 0.35, strength: 0.8 })
        p.warp(kit.Warp { at: kit.vec3(-2.4, 1.2, 1.4), radius: 0.5, tall: 1.8 })
        p.filter = .Some(kit.ScreenFilter { vignette: 0.6, vignette_color: kit.rgb(0x901818), desaturate: 0.2, raindrops: 0.5 })
        // a warm ball that the box hides shows its shape through it, and so does what of the walker is behind something
        p.thermal = 0.5
        p.add(kit.Thing { shape: .Ball, at: kit.vec3(-4.4, 0.5, -3.4), size: kit.vec3(0.5, 0.5, 0.5), heat: 0.9, highlight: .Some(kit.rgb(0xFF8030)) })
        let warm = g.walker.clone()
        warm.heat = 0.8
        warm.highlight = .Some(kit.rgb(0x40C0FF))
        p.actor(warm)
        p.actor(g.holes)
        let cloaked = kit.actor("strider.glb", 1.8, kit.vec3(2.4, 0.0, -1.6))
        cloaked.opacity = 0.5
        cloaked.tint_part("hide", kit.rgb(0xFF6040))
        p.actor(cloaked)
        let people: Vec<kit.Person> = []
        for i in 0..900u32 {
            let (row, col) = (i / 30, i % 30)
            people.push(kit.Person { at: kit.vec3(col.to_f32() * 0.5 - 7.25, 0.0, -3.0 - row.to_f32() * 0.55), phase: i.to_f32() * 0.37, tall: 1.7 })
        }
        p.crowd(0, move people)
    }
    fn state(_g: Self) -> kit.State { .Playing }
    fn numbers(g: Self, mut n: kit.Numbers) { n.count("clock", g.clock.to_i64()) }
    fn auto(_g: Self) -> Option<kit.Moves> { .None }
}
`;
let made = null;
const every = () => (made ??= (async () => {
  const game = path.join(at, 'every'), mk = await create([game, '--from', 'space']);
  assert.equal(mk.verdict, 'pass', JSON.stringify(mk));
  for (const f of fs.readdirSync(path.join(game, 'game'))) if (f.endsWith('.blood') && f !== 'web.blood' && f !== 'package.blood') fs.rmSync(path.join(game, 'game', f));
  fs.writeFileSync(path.join(game, 'game/game.blood'), GAME);
  const to = (f) => path.join(game, 'assets', f);
  changed('starters/arena/assets/frond.glb', to('leaf.glb'), (m) => { m.alphaMode = 'MASK'; });
  changed('starters/arena/assets/beam.glb', to('pane.glb'), (m) => { m.alphaMode = 'BLEND'; m.pbrMetallicRoughness = { baseColorFactor: [0.6, 0.8, 0.9, 0.3], roughnessFactor: 0.05 }; });
  // any model with pictures, by the name that makes leaves of the seasons of it
  changed('starters/arena/assets/scarf.glb', to('crown.glb'), (m) => { m.alphaMode = 'MASK'; m.name = 'season_leaves_c98a2b'; });
  fs.copyFileSync(path.join(REPO, 'figure/files/strider.glb'), to('strider.glb'));
  changed('figure/files/strider.glb', to('holes.glb'), (m) => { m.alphaMode = 'MASK'; });
  fs.writeFileSync(to('sky.png'), png(512, 128, (x, y) => 90 + y + (((x >> 5) & 1) * 20)));
  fs.writeFileSync(to('room.png'), png(256, 128, (x, y) => 60 + (y >> 1) + (((x >> 4) & 1) * 60)));
  const { bytes, problems } = await build(game);
  assert.deepEqual(problems, []);
  return { game, bytes };
})());

/** In the page: a browser that finds nothing but the compatibility mode, on a chip that isn't more than that. */
const onlyOlder = (storage) => {
  const ask = GPU.prototype.requestAdapter, make = GPUAdapter.prototype.requestDevice;
  window.asked = [];
  // Chrome's own chip here can do more, and the page would take that.
  const has = GPUSupportedFeatures.prototype.has;
  GPUSupportedFeatures.prototype.has = function hides(f) { return !(f === 'core-features-and-limits' && this.ofChip) && has.call(this, f); };
  const features = Object.getOwnPropertyDescriptor(GPUAdapter.prototype, 'features').get;
  Object.defineProperty(GPUAdapter.prototype, 'features', { get() { return Object.assign(features.call(this), { ofChip: true }); } });
  GPU.prototype.requestAdapter = async function requestAdapter(o) { return o?.featureLevel === 'compatibility' ? ask.call(this, o) : null; };
  GPUAdapter.prototype.requestDevice = async function requestDevice(o) { const d = await make.call(this, o); window.asked.push({ core: d.features.has('core-features-and-limits'), storage: d.limits.maxStorageBuffersInVertexStage, side: d.limits.maxTextureDimension2D }); return d; };
  if (storage !== null) Object.defineProperty(GPUSupportedLimits.prototype, 'maxStorageBuffersInVertexStage', { get: () => storage });
};

/** The page as orc publish hands it out, without the mark that it is on its maker's computer. */
const asPublished = (page) => page.route((u) => u.pathname === '/', async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace('<meta name="orc-dev" content="1">', '') }); });

for (const name of ['low', 'medium', 'high']) for (const [light, steps] of [['usual', 20], ['painted', 40]]) test(`every effect draws in the compatibility mode as it does everywhere: ${name}, ${light} light`, async (t) => {
  const { game, bytes } = await every(), stage = await Stage.open(game, bytes, { width: 320, height: 180, level: name });
  try {
    const page = await stage.browser.newPage({ viewport: { width: 320, height: 180 }, deviceScaleFactor: 1 }), pages = [stage.page, page];
    await page.addInitScript(onlyOlder, null);
    await page.goto(`${stage.address}/?tool&seed=1&level=${name}`);
    assert.deepEqual(await page.evaluate(() => window.orc.then((x) => x.wrong ?? null)), null);
    assert.deepEqual(await page.evaluate(() => window.asked), [{ core: false, storage: 2, side: 4096 }], 'this Chrome gave the mode');
    const seen = await Promise.all(pages.map((p) => p.evaluate(async (steps) => { const o = await window.orc; for (const r of [await o.go(steps), await o.draw()]) if (r.wrong) return r.wrong; return o.problems; }, steps)));
    assert.deepEqual(seen, [[], []]);
    const [full, older] = await Promise.all(pages.map((p) => p.screenshot({ type: 'png' })));
    if (process.env.ORC_KEEP) for (const [n, b] of [['full', full], ['older', older]]) fs.writeFileSync(path.join(process.env.ORC_KEEP, `${name}-${light}-${n}.png`), b);
    const apart = await stage.differ(full, older);
    t.diagnostic(`${apart} apart`);
    assert.ok(apart < 0.002, `${apart} of the picture looks different`);
    const [usual, less] = await Promise.all(pages.map((p) => p.evaluate(() => performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname))));
    assert.ok(usual.includes('/main.js') && !usual.includes('/older.js'), `who has all of WebGPU loads nothing for it: ${usual}`);
    assert.ok(less.includes('/older.js'), `${less}`);
  } finally { await stage.close(); }
});

test('a chip that lacks what the figures need says so, no page gets larger than such a chip takes, and its pipelines are made side by side', async () => {
  const { game, bytes } = await every(), stage = await Stage.open(game, bytes, { width: 320, height: 180, level: 'low' });
  try {
    const page = await stage.browser.newPage({ viewport: { width: 320, height: 180 } });
    await page.addInitScript(onlyOlder, 0);
    await asPublished(page);
    await page.goto(`${stage.address}/?level=low`);
    await page.locator('#stop').waitFor({ state: 'visible', timeout: 30000 });
    assert.match((await page.locator('#stop').innerText()).replaceAll('\n', ' '), /(can’t start here|The game stopped).*(graphics card|This device)/);
    await page.close();
    // Whoever makes the game and has it open with orc open sees the fault itself and no such notice.
    const maker = await stage.browser.newPage({ viewport: { width: 320, height: 180 } }), said = [];
    maker.on('console', (m) => said.push(m.text()));
    await maker.addInitScript(onlyOlder, 0);
    await maker.goto(`${stage.address}/?level=low`);
    await maker.waitForFunction(() => !document.querySelector('#loading'), null, { timeout: 30000 });
    assert.ok(await maker.locator('#stop').isHidden());
    assert.match(said.join('\n'), /storage|visib/i);
    await maker.close();
    const wide = await stage.browser.newPage({ viewport: { width: 2000, height: 40 }, deviceScaleFactor: 2 });
    await wide.addInitScript(onlyOlder, null);
    await wide.addInitScript(() => { const D = GPUDevice.prototype; window.made = { alone: 0, together: 0 }; for (const [how, name] of [['alone', 'createRenderPipeline'], ['together', 'createRenderPipelineAsync']]) { const own = D[name]; D[name] = function counted(d) { if (!performance.getEntriesByName('orc-first-picture').length) window.made[how] += 1; return own.call(this, d); }; } });
    await wide.goto(`${stage.address}/?level=low`);
    await wide.waitForFunction(() => performance.getEntriesByName('orc-first-picture').length || !document.querySelector('#stop').hidden, null, { timeout: 60000 });
    assert.deepEqual(await wide.evaluate(() => [document.querySelector('canvas').width, document.querySelector('#stop').hidden]), [2730, true]);
    // One after the other they would keep whoever comes for the first time waiting for many seconds.
    const { alone, together } = await wide.evaluate(() => window.made);
    assert.ok(together > 50 && !alone, `before the first picture ${together} pipelines are made together and ${alone} alone`);
  } finally { await stage.close(); }
});

test('a game without figures or crowds draws on a chip that has no storage for corners, harm and all', async () => {
  const game = path.join(at, 'space'), mk = await create([game, '--from', 'space']);
  assert.equal(mk.verdict, 'pass', JSON.stringify(mk));
  const file = path.join(game, 'game/game.blood'), code = fs.readFileSync(file, 'utf8'), before = '        race(mut p, g)\n';
  assert.equal(code.split(before).length, 2);
  const says = 'impl kit.Game for Play {\n';
  assert.equal(code.split(says).length, 2);
  fs.writeFileSync(file, code.replace(says, `${says}    fn harms() -> bool { true }\n`).replace(before, `${before}        p.add(kit.Thing { shape: .Box, at: p.camera.at.plus(p.camera.ahead.times(3.0)), harm: kit.Harm { burnt: 0.5, frost: 0.4 } })\n`));
  const { bytes, problems } = await build(game);
  assert.deepEqual(problems, []);
  const stage = await Stage.open(game, bytes, { width: 320, height: 180, level: 'low' });
  try {
    const page = await stage.browser.newPage({ viewport: { width: 320, height: 180 }, deviceScaleFactor: 1 });
    await page.addInitScript(onlyOlder, 0);
    await page.goto(`${stage.address}/?tool&seed=1&level=low`);
    assert.deepEqual(await page.evaluate(async () => { const o = await window.orc; if (o.wrong) return o.wrong; await o.go(30); const r = await o.draw(); return r.wrong ?? o.problems; }), []);
    assert.deepEqual(await page.evaluate(() => window.asked.map((a) => a.core)), [false]);
    await stage.do('go', 30);
    await stage.do('draw');
    assert.ok(await stage.differ(await stage.page.screenshot({ type: 'png' }), await page.screenshot({ type: 'png' })) < 0.002);
  } finally { await stage.close(); }
});

test('a shader keeps its meaning on the way there', () => {
  const code = '@group(1) @binding(2) var depth: texture_depth_2d;\nvar maps: texture_depth_2d_array;\n@location(3) @interpolate(flat) kind: u32,\nlet d = textureLoad(depth, vec2i(min(p.xy, size(1))), 0) * 2.0;\nlet e = textureLoad( depth , q, 0);\nlet f = textureLoad(depths, q, 0);';
  const out = olderShader(code);
  assert.equal(out, code.replace('var depth: texture_depth_2d;', 'var depth: texture_2d<f32>;').replace('(flat)', '(flat, either)').replace('size(1))), 0)', 'size(1))), 0).x').replace('( depth , q, 0)', '( depth , q, 0).x'));
  assert.equal(olderShader('fn a() {}'), 'fn a() {}');
  assert.equal(olderShader('@interpolate(flat, first) a: u32, @interpolate(flat, either) b: u32'), '@interpolate(flat, either) a: u32, @interpolate(flat, either) b: u32');
  assert.equal(olderShader('dpdxFine(a) + dpdyFine(b) + fwidthFine(c) + dpdx(d) + dpdyCoarse(e)'), 'dpdx(a) + dpdy(b) + fwidth(c) + dpdx(d) + dpdyCoarse(e)');
  const plain = '// var depth: texture_depth_2d;\nvar depth: texture_2d<f32>;\nlet d = textureLoad(depth, q, 0);';
  assert.equal(olderShader(plain), plain, 'what stands in a comment is no declaration');
  assert.deepEqual([undefined, 0, 1, 8].map((n) => olderLimits({ limits: { maxStorageBuffersInVertexStage: n } })?.requiredLimits.maxStorageBuffersInVertexStage), [undefined, undefined, 1, 2]);
  const depth = { binding: 0, texture: { sampleType: 'depth', viewDimension: '2d' } }, maps = { binding: 1, texture: { sampleType: 'depth', viewDimension: '2d-array' } };
  const some = { maxStorageBuffersInVertexStage: 2 }, none = { maxStorageBuffersInVertexStage: 0 }, rows = { binding: 1, visibility: 3, buffer: { type: 'read-only-storage' } }, frame = { binding: 0, visibility: 3, buffer: { type: 'uniform' } };
  assert.deepEqual([olderEntry(depth, some).texture.sampleType, olderEntry(maps, some)], ['unfilterable-float', maps]);
  globalThis.GPUShaderStage ??= { VERTEX: 1, FRAGMENT: 2 };
  assert.deepEqual([olderEntry(rows, some).visibility, olderEntry(rows, none).visibility, olderEntry(frame, none).visibility], [3, 2, 3]);
});
