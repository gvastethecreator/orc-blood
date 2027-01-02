// What the player has before them, in words: in a small game that says what its things are. (One that says nothing: sense-silent.test.mjs.)
// Needs what `orc doctor --install` brings, but no browser.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { throwAway } from '../lib/cache.mjs';
import { build } from '../lib/project.mjs';
import { CORNER_BYTES, CUTS, LAID, LIGHT, OPENS, OPS, OWN_LIGHT, Reader, THINGS, THING_BYTES, PIPELINES, AIR, boxed, measures, rests } from '../lib/seen.mjs';
import { crossing, Session, act, apart, belongs, calledHere, darkness, gather, inWords, lies, middleOf, moment, plainName, sameAs, screenOf, seat } from '../lib/sensing.mjs';
import { Game } from '../web/game.js';
import { kitGame } from './kit-game.mjs';

const REPO = path.join(import.meta.dirname, '../..'), at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-sense-'));
after(() => throwAway(at));

// A room with a wall across it. Behind the wall stands a lamp, on this side a lever that opens a gate, a key to take, and a stone that is a secret.
const ROOM = `namespace game
const AHEAD: u32 = 0
const BACK: u32 = 1
const USE: u32 = 2
const LEVER: kit.Vec3 = kit.Vec3 { x: 3.0, y: 0.0, z: -4.0 }
const KEY: kit.Vec3 = kit.Vec3 { x: -3.0, y: 0.0, z: -3.0 }
const STONE: kit.Vec3 = kit.Vec3 { x: -1.0, y: 0.0, z: -5.0 }
const DOOR: kit.Vec3 = kit.Vec3 { x: -4.5, y: 0.0, z: -6.4 }
const BELL: kit.Vec3 = kit.Vec3 { x: 3.5, y: 4.6, z: -6.0 }
const WELL: kit.Vec3 = kit.Vec3 { x: 0.0, y: 0.0, z: 9.0 }
const LAMP: kit.Vec3 = kit.Vec3 { x: 0.0, y: 0.0, z: -9.0 }

pub struct Play { hero: kit.Walker, yaw: f32, tilt: f32, pulled: bool, moved: u32, key: bool, tried: bool, uses: u32 }
fn near(at: kit.Vec3, to: kit.Vec3) -> bool { at.minus(to).length() < 1.5 }

impl kit.Game for Play {
    fn about() -> kit.About { kit.about("Room").action("ahead", ["KeyW"]).action("back", ["KeyS"]).action("use", ["KeyE"]).mouse(.Look) }
    fn meshes(_level: u32) -> Vec<kit.Mesh> {
        let rod = kit.box_mesh()
        rod.called("iron_rod")
        [rod]
    }
    fn start(_seed: u64, _level: u32) -> Self { Play { hero: kit.walker(kit.Vec3 {}), yaw: 0.0, tilt: 0.0, pulled: false, moved: 0, key: false, tried: false, uses: 0 } }
    fn step(mut g: Self, i: kit.Input, mut _s: kit.Sound) {
        g.yaw -= i.now.look_x
        g.tilt = (g.tilt + i.now.look_y).clamp(-1.4, 1.4)
        g.hero.step(kit.wish(0.0, i.axis(BACK, AHEAD), g.yaw), false, false, [kit.block(kit.vec3(0.0, -0.5, 0.0), kit.vec3(40.0, 1.0, 40.0)), wall()])
        if i.pressed(USE) {
            g.uses += 1
            if near(g.hero.at, LEVER) { g.pulled = true }
            if near(g.hero.at, KEY) { g.key = true }
            if near(g.hero.at, DOOR) { g.tried = true }
        }
        if g.pulled { g.moved += 1 }
    }
    fn draw(g: Self, mut p: kit.Picture) {
        let eye = g.hero.at.plus(kit.vec3(0.0, 1.6, 0.0))
        p.camera = kit.camera(eye, eye.plus(kit.way_of(g.yaw, g.tilt)), 60.0)
        p.solid(kit.block(kit.vec3(0.0, -0.5, 0.0), kit.vec3(40.0, 1.0, 40.0)), kit.rgb(0x6F9A57))
        p.solid(wall(), kit.rgb(0x808080))
        p.box(LEVER.plus(kit.vec3(0.0, 0.5, 0.0)), kit.vec3(0.3, 1.0, 0.3), kit.rgb(0x8C7AB8))
        if !g.key { p.box(KEY.plus(kit.vec3(0.0, 0.5, 0.0)), kit.vec3(0.4, 1.0, 0.4), kit.rgb(0xFFC928)) }
        p.box(STONE.plus(kit.vec3(0.0, 0.3, 0.0)), kit.vec3(0.6, 0.6, 0.6), kit.rgb(0x555555))
        p.box(LAMP.plus(kit.vec3(0.0, 0.5, 0.0)), kit.vec3(0.5, 1.0, 0.5), kit.rgb(0xFFFFFF))
        p.box(DOOR.plus(kit.vec3(0.0, 1.0, 0.0)), kit.vec3(1.0, 2.0, 0.2), kit.rgb(0x704020))
        p.box(BELL.plus(kit.vec3(0.0, 0.3, 0.0)), kit.vec3(0.6, 0.6, 0.6), kit.rgb(0xC0A040))
        p.box(WELL.plus(kit.vec3(0.0, 0.5, 0.0)), kit.vec3(1.4, 1.0, 1.4), kit.rgb(0x909090))
        // it hangs in the air
        p.add(kit.Thing { shape: .Own(0), at: kit.vec3(1.0, 1.5, -5.0), size: kit.vec3(0.4, 0.4, 0.4) })
        p.words.text(.TopLeft, 3.0, 3.0, 5.0, kit.rgb(0xFFFFFF), if g.pulled { "The gate is open" } else { "Find the lever" })
    }
    fn state(_g: Self) -> kit.State { .Playing }
    fn numbers(g: Self, mut n: kit.Numbers) { n.count("uses", g.uses.to_i64()) ; n.place("hero", g.hero.at) ; n.flag("mimic", true) }
    fn auto(_g: Self) -> Option<kit.Moves> { .None }
    fn senses(g: Self, mut s: kit.Senses) {
        s.me(g.hero.at, g.yaw)
        let lever = kit.sensed("rusty lever", LEVER, 1.0).is_now(if !g.pulled { "up" } else if g.moved < 90 { "sinking" } else { "down" })
        s.thing(if g.pulled { lever } else { lever.can("pull", USE, 1.5) })
        if !g.key { s.thing(kit.sensed("key", KEY, 1.0).can("take", USE, 1.5)) }
        let door = kit.sensed("cellar door", DOOR, 2.0).is_now(if g.tried { "locked" } else { "closed" })
        s.thing(if g.tried { door.cannot("open", USE, 1.4, "a key") } else { door.can("open", USE, 1.4) })
        s.thing(kit.sensed("bell", BELL, 0.6).can("ring", USE, 1.4))
        s.thing(kit.sensed("well", WELL, 1.0))
        s.thing(kit.sensed("mimic", STONE, 0.6).is_now("asleep").hidden())
        s.thing(kit.sensed("lamp", LAMP, 1.0).is_now("lit").cannot("light", USE, 1.5, "a match"))
    }
}
fn wall() -> kit.Solid { kit.block(kit.vec3(0.0, 2.0, -7.0), kit.vec3(12.0, 4.0, 0.5)) }
`;
let room, module;
const orc = (...args) => { const r = spawnSync(process.execPath, [path.join(REPO, 'cli/orc.mjs'), 'sense', ...args], { cwd: room, encoding: 'utf8' }); return { code: r.status, text: r.stdout + r.stderr }; };
const asJson = (...args) => { const { code, text } = orc(...args, '--json'); return { code, ...JSON.parse(text) }; };
before(async () => { room = kitGame(at, 'room', (_, game) => fs.writeFileSync(path.join(game, 'game/game.blood'), ROOM)); const b = await build(room); assert.deepEqual(b.problems, []); module = b.module; });

test('the drawing commands still lie as orc sense reads them', () => {
  const read = (f) => fs.readFileSync(path.join(REPO, f), 'utf8'), plain = read('kit/plain/plain.blood'), commands = read('packages/render/commands.blood');
  for (const [name, n] of Object.entries({ LIGHT, THINGS, CORNER_BYTES, THING_BYTES, PIPELINES, ...AIR })) assert.match(plain, new RegExp(`const ${name}: u32 = ${n}\\b`), `${name} is another number in kit/plain/plain.blood: change cli/lib/seen.mjs with it`);
  assert.ok(plain.includes(`if t.opens { ${OPENS}.0 }`), 'a thing says in another way that it opens: change cli/lib/seen.mjs with it');
  const cut = read('kit/plain/cut.blood') + read('kit/plain/season.blood') + read('kit/plain/own_light.blood');
  for (const [name, n] of Object.entries({ ...CUTS, OWN_LIGHT })) assert.match(cut, new RegExp(`const ${name}: u32 = ${n}\\b`), `the pipelines ${name} begin elsewhere: change cli/lib/seen.mjs with it`);
  const laid = ['screens', 'decals', 'signs', 'surf', 'meadow'].map((f) => read(`kit/plain/${f}.blood`)).join('\n');
  for (const [name, n] of Object.entries(LAID)) assert.match(laid, new RegExp(`const ${name}: u32 = ${n}\\b`), `${name} is another number: change cli/lib/seen.mjs with it`);
  for (const [name, n] of Object.entries(OPS)) assert.match(commands, new RegExp(`const OP_${name}: u32 = ${n}\\b`), `OP_${name} is another number in packages/render/commands.blood: change cli/lib/seen.mjs with it`);
});

test('marks, signs and what a monitor shows are named, for they can\'t be read', () => {
  const words = (...all) => new Uint8Array(Uint32Array.from(all.flatMap(([op, ...more]) => [op, more.length, ...more])).buffer);
  const pass = (texture) => [OPS.PASS, 1, 0, texture, 0, 0, 0, 0, 0, 0, 0, 0], marks = [[OPS.USE_PIPELINE, LAID.DECAL_PIPELINE], [OPS.DRAW, 36, 1, 0, 0]], r = new Reader();
  r.feed(words(pass(LIGHT), ...marks, [OPS.USE_PIPELINE, LAID.SCREEN_PIPELINE], [OPS.DRAW, 6, 1, 0, 0], [OPS.USE_PIPELINE, 1], [OPS.DRAW, 3, 1, 0, 0],
    // blades of grass have a list of corners, and are no thing for all that
    [OPS.VERTICES, 1, THINGS, 0], [OPS.VERTICES, 0, 766, 0], [OPS.USE_PIPELINE, LAID.MEADOW_LIGHT], [OPS.DRAW_INDEXED, 30, 4, 0, 0, 0]));
  assert.deepEqual([...r.laid], ['marks that lie on things', 'what a monitor shows', 'grass']);
  assert.deepEqual([r.draws.length, r.passed.size], [0, 0]);
  // a picture of its own, such as a monitor's, isn't what the player has before them, and the next picture begins anew
  r.feed(words(pass(LIGHT), pass(LIGHT + 1), ...marks));
  assert.deepEqual([...r.laid], []);
});
test('the place of a button shows nothing, and one types only to who has a line on the screen', async () => {
  const words = ['text tl 3 3 5 FFFFFFFF Ask for bread', 'tap b 0 4 90 6.5 3 Bread, please', 'field b 0 14 90 5 runa Ask Runa anything'].join('\n'), { words: shown, field } = screenOf(words);
  assert.deepEqual(shown.map((w) => w.says), ['Ask for bread']);
  assert.deepEqual([field.who, field.says], ['runa', 'Ask Runa anything']);
  assert.equal(screenOf('').field, null);
  const played = [], s = { view: { field }, told: () => [], g: { steps: 0 }, line: async (t) => { played.push(t); return []; } };
  assert.equal((await act(s, 'type runa How old are you?')).missed, null);
  await assert.rejects(act(s, 'type baker Hello'), /no line now in which one could type to baker/);
  await assert.rejects(act({ ...s, view: { field: null } }, 'leave runa'), /no line now/);
  assert.deepEqual(played, ['type runa How old are you?']);
});
test('old corners that a smaller shape left in its buffer don\'t count', () => {
  const size = CORNER_BYTES / 4, corners = new Float32Array(4 * size), indices = new Uint32Array([0, 1, 2, 0, 0, 3]);
  for (const [k, at] of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 50, 0]].entries()) corners.set(at, k * size);
  const thing = { parts: [{ rows: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], draw: { from: 0, count: 3, base: 0 } }] };
  assert.deepEqual(measures({ mesh: () => ({ corners, indices }) }, thing, [0, 0, 0]).hi, [1, 1, 0]);
  // nor does one between them that no triangle has
  const odd = { parts: [{ ...thing.parts[0], draw: { from: 0, count: 3, base: 0 } }] };
  corners.set([0, 50, 0], size);
  corners.set([2, 0, 0], 3 * size);
  assert.deepEqual(measures({ mesh: () => ({ corners, indices: new Uint32Array([0, 2, 3]) }) }, odd, [0, 0, 0]).hi, [2, 1, 0]);
});
test('a shape whose triangles are sent anew is measured anew', () => {
  const size = CORNER_BYTES / 4, corners = new Float32Array(4 * size), feed = (r, ...all) => r.feed(new Uint8Array(Uint32Array.from(all.flatMap(([op, ...more]) => [op, more.length, ...more])).buffer));
  for (const [k, at] of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 7, 0]].entries()) corners.set(at, k * size);
  const r = new Reader(), high = () => measures(r, { parts: [{ rows: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], draw: { corners: 90, indices: 91, from: 0, count: 3, base: 0 } }] }, [0, 0, 0]).hi[1];
  feed(r, [OPS.BUFFER, 90, corners.byteLength], [OPS.BUFFER, 91, 12], [OPS.WRITE_BUFFER, 90, 0, corners.byteLength, ...new Uint32Array(corners.buffer)], [OPS.WRITE_BUFFER, 91, 0, 12, 0, 1, 2]);
  assert.deepEqual([high(), high()], [1, 1]);
  feed(r, [OPS.WRITE_BUFFER, 91, 0, 12, 0, 1, 3]);
  assert.equal(high(), 7);
});
test('smoke, fire, open water and beams of light are named, for they can\'t be read', () => {
  const words = (...all) => new Uint8Array(Uint32Array.from(all.flatMap(([op, ...more]) => [op, more.length, ...more])).buffer), r = new Reader();
  r.feed(words([OPS.PASS, 1, 0, LIGHT, 0, 0, 0, 0, 0, 0, 0, 0], ...['SEA', 'BEAMS_ON', 'SMOKE', 'SPARK'].flatMap((n) => [[OPS.USE_PIPELINE, PIPELINES + AIR[n]], [OPS.DRAW, 6, 1, 0, 0]])));
  assert.deepEqual([...r.laid], ['open water', 'beams of light', 'smoke', 'fire and sparks']);
});
test('what stands in, round, on legs or on a slope of something has it under it, and what hangs has not', () => {
  const size = CORNER_BYTES / 4, corners = new Float32Array(8 * size), faces = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]];
  for (let k = 0; k < 8; k++) corners.set([k & 1, k >> 1 & 1, k >> 2 & 1], k * size);
  const cube = { corners, indices: new Uint32Array(faces.flatMap(([a, b, c, d]) => [a, b, c, a, c, d])) }, reader = { mesh: (d) => d.mesh ?? cube };
  // boxes from their lowest to their highest corner; `lean` lets the top and the bottom rise with x
  const part = ([x, y, z], [X, Y, Z], lean = 0) => ({ rows: [X - x, 0, 0, x, lean * (X - x), Y - y, 0, y + lean * x, 0, 0, Z - z, z], draw: { from: 0, count: 36, base: 0 } });
  const thing = (name, ...parts) => ({ name, parts, unsure: false }), gap = (one, ...others) => { const low = rests(reader, null, one, others); return low && [Math.round(low.gap * 100) / 100, low.name]; };
  const floor = thing('floor', part([-9, -1, -9], [9, 0, 9])), box = thing('box', part([0, 2, 0], [1, 3, 1]));
  assert.deepEqual(gap(box, floor), [2, 'floor']);
  assert.equal(gap(box), null);
  // set a quarter into its plinth, and nearly half
  assert.deepEqual(gap(box, floor, thing('plinth', part([-1, 0, -1], [2, 2.25, 2]))), [-0.25, 'plinth']);
  assert.deepEqual(gap(box, floor, thing('plinth', part([-1, 0, -1], [2, 2.45, 2]))), [-0.45, 'plinth']);
  // round a hole that goes down to the floor
  assert.deepEqual(gap(box, floor, thing('collar', part([-1, 1, -1], [0.2, 2.05, 2]), part([0.8, 1, -1], [2, 2.05, 2]))), [-0.05, 'collar']);
  // a table on thin legs, and one that stands on a single leg
  const table = (short) => thing('table', part([0, 1, 0], [2, 1.1, 1]), ...[[0, 0], [1.96, 0], [0, 0.96], [1.96, 0.96]].map(([x, z], i) => part([x, i ? short : 0, z], [x + 0.04, 1, z + 0.04])));
  assert.deepEqual(gap(table(0), floor), [0, 'floor']);
  assert.deepEqual(gap(table(0.5), floor), [0, 'floor']);
  // on narrow wheels, which stand between all places where one asks
  assert.deepEqual(gap(box, floor, thing('wheels', part([0.13, 0, 0.13], [0.15, 2.05, 0.15]), part([0.85, 0, 0.85], [0.87, 2.05, 0.87]))), [-0.05, 'wheels']);
  // on a slope its upper edge touches
  assert.equal(gap(box, thing('hill', part([-3, 0, -3], [3, 1.6, 3], 0.5)))[0] < 0, true);
  // what it hangs from, and what stands beside it, carry nothing from below
  assert.deepEqual(gap(box, floor, thing('ceiling', part([-1, 2.9, -1], [2, 4, 2]))), [2, 'floor']);
  assert.deepEqual(gap(box, floor, thing('wall', part([1, 0, -1], [2, 4, 2]))), [2, 'floor']);
  // nor does what comes down into it from above: the thigh over a boot in a leap, whether its middle reaches into the boot or only its corners
  // (a cube whose six sides say where they face)
  const sides = new Float32Array(24 * size), faced = { corners: sides, indices: new Uint32Array(faces.flatMap((_, f) => [0, 1, 2, 0, 2, 3].map((i) => f * 4 + i))) };
  faces.forEach((side, f) => side.forEach((k, i) => sides.set([k & 1, k >> 1 & 1, k >> 2 & 1, ...[[0, 0, -1], [0, 0, 1], [0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0]][f]], (f * 4 + i) * size)));
  const solid = (...a) => { const p = part(...a); return { ...p, draw: { ...p.draw, mesh: faced } }; };
  for (const [lo, hi] of [[[-0.5, 2.1, -0.5], [1.5, 3.4, 1.5]], [[-0.5, 2.1, -0.5], [1.5, 9, 1.5]], [[0.13, 2.1, 0.13], [0.15, 3.4, 0.15]]]) {
    assert.deepEqual(gap(box, floor, thing('thigh', solid(lo, hi))), [2, 'floor']);
    assert.equal(gap(box, thing('thigh', solid(lo, hi))), null);
    // mirrored it is the same
    assert.equal(gap(box, thing('thigh', solid([hi[0], lo[1], lo[2]], [lo[0], hi[1], hi[2]]))), null);
  }
  // nor the tail of a coat that flies up: it lies on the top of a boot whose heel stands back, and comes from higher up
  const boot = thing('boot', part([0, 2, 0], [0.5, 3, 1]), part([0.5, 2.6, 0], [1, 3, 1])), hem = { ...solid([0.6, 2.61, -0.5], [1.5, 4.5, 1.5]) };
  hem.rows = [...hem.rows]; hem.rows[1] = -0.5;
  const tail = part([0.6, 2.55, -0.5], [1.5, 2.59, 1.5]), up = part([1.4, 2.4, -0.5], [1.5, 4.5, 1.5]);
  for (const coat of [[hem], [tail, up]]) assert.deepEqual(gap(boot, floor, thing('coat', ...coat)), [2, 'floor']);
  // a head carries the hat that it reaches into
  assert.deepEqual(gap(thing('hat', part([0, 2, 0], [0.1, 3, 1]), part([0, 2.9, 0], [1, 3, 1])), floor, thing('head', solid([0.2, 1, 0.2], [0.8, 2.91, 0.8]))), [-0.01, 'head']);
  // also when a board far over it is drawn with the head, and when it hangs on a stand that goes on higher up beside it
  const hat = thing('hat', part([0, 2, 0], [0.1, 3, 1]), part([0, 2.9, 0], [1, 3, 1])), post = solid([0.2, 1, 0.2], [0.8, 2.91, 0.8]), board = solid([-1, 3.2, -1], [2, 3.3, 2]);
  assert.deepEqual(gap(hat, floor, thing('head', post, board)), [-0.01, 'head']);
  assert.deepEqual(gap(hat, floor, thing('stand', post, solid([-1, 0.9, -1], [2, 1, 2]), solid([1.5, 0.9, 0], [1.6, 4, 1]))), [-0.01, 'stand']);
  // and when that is so broad that all its corners are beside the hat
  for (const broad of [solid([0.2, 1, -0.1], [0.8, 2.91, 1.1]), solid([-0.1, 1, -0.1], [1.1, 2.91, 1.1])]) assert.deepEqual(gap(hat, floor, thing('stand', broad, solid([-1, 0.9, -1], [2, 1, 2]), solid([1.5, 0.9, 0], [1.6, 4, 1]))), [-0.01, 'stand']);
  // but a shelf carries, also when the next board is drawn with it, and a cup that one stands in
  assert.deepEqual(gap(box, floor, thing('shelf', solid([-1, 1.9, -1], [2, 2, 2]), solid([-1, 3.2, -1], [2, 3.3, 2]))), [0, 'shelf']);
  assert.deepEqual(gap(box, floor, thing('cup', solid([-0.1, 1.9, -0.1], [1.1, 2.01, 1.1]), solid([-0.2, 1.9, -0.2], [-0.1, 2.9, 1.1]))), [-0.01, 'cup']);
});
test('go and face take the one in sight, though another one from before is nearer', async () => {
  const at = (x, z, step) => ({ name: 'birch', at: [x, 0, z], step, told: false }), orders = [];
  const s = { seen: new Map([['a', at(0, 3, 10)], ['b', at(0, -40, 90)], ['c', at(9, -40, 90)]]), view: { step: 90, now: [] }, told: () => [], me: () => ({ at: [0, 0, 0], eye: [0, 1.6, 0], way: 0, tilt: 0 }), g: { steps: 90, about: { mouse: 'look', actions: [] } }, line: async (t) => { orders.push(t); return []; }, look: async () => ({ fresh: [] }) };
  await act(s, 'face birch');
  assert.ok(orders.every((o) => /look -?0 /.test(o)), orders.join());
  // none is in sight: the nearest from before, behind one's back
  s.view.step = 91;
  orders.length = 0;
  await act(s, 'face birch');
  assert.match(orders.join(), /look -?(180|3) /);
});
test('where a text stands is where one sees it, and not from where it is measured', () => {
  const at = (corner, x, y, size, says) => lies({ corner, x, y, size, says });
  assert.equal(at('tl', 3, 3, 5, 'Find the lever'), 'top left');
  assert.equal(at('l', 6, 26, 4, 'Press any of these keys to begin'), 'bottom left');
  assert.equal(at('l', 72, 13, 4, 'Jump'), 'middle');
  assert.equal(at('t', 0, 6, 5, 'Coins 3'), 'top');
  assert.equal(at('br', 3, 3, 5, 'R to begin again'), 'bottom right');
  assert.equal(at('c', 0, -40, 9, 'You won'), 'top');
});
test('the wall beside a door, the floor and a rug are not the door, its planks are', () => {
  const door = { at: [2, 0, -4], high: 2 }, is = (lo, hi) => belongs(lo, hi, door);
  for (let k = 0; k < 5; k++) assert.ok(is([1.4 + k * 0.24, 0, -4.03], [1.64 + k * 0.24, 2.05, -3.97]), `plank ${k}`);
  assert.ok(is([1.5, 0.5, -4.05], [2.5, 0.6, -3.95]), 'an iron band');
  assert.ok(!is([2.6, 0, -4.2], [4, 2.5, -3.8]), 'the wall on its right');
  assert.ok(!is([-3, 0, -4.2], [1.4, 2.5, -3.8]), 'the wall on its left');
  assert.ok(!is([1.4, 2.1, -4.2], [2.6, 4, -3.8]), 'what is over it');
  assert.ok(!is([-9, -1, -9], [9, 0, 9]), 'the floor');
  assert.ok(!is([-1, 0, -7], [5, 0.02, -1]), 'a rug');
  assert.ok(!is([3.1, 0, -3], [3.2, 0.7, -2.9]), 'the leg of a table');
  assert.ok(belongs([-0.7, 0, 8.3], [0.7, 1, 9.7], { at: [0, 0, 9], high: 1 }), 'a well, broader than high');
});
test('directions go by the picture, and steps by the game, when the camera looks past the middle', async () => {
  const s = new Session(room, module, { seed: 1 }), own = s.g.inspect.bind(s.g), a = 20 * Math.PI / 180;
  const lever = async () => (await moment(s)).inSight.find((t) => t.name === 'rusty lever');
  assert.equal((await lever()).turn, 37);
  s.g.inspect = () => { const v = own(), [x, y, z] = s.g.camera().ahead; return { ...v, camera: { ...s.g.camera(), ahead: [x * Math.cos(a) - z * Math.sin(a), y, z * Math.cos(a) + x * Math.sin(a)] } }; };
  const beside = await lever(), at = (t) => t.at.map((x) => Math.round(x));
  assert.deepEqual([beside.turn, at(beside)], [17, [3, 0, -4]]);
  assert.equal((await act(s, 'go rusty lever')).missed, null);
  await s.look();
  assert.ok(Math.abs((await lever()).turn) <= 2, 'and in the end one looks at it');
});
test('a secret is not told by what it hides, nor by what stands on it', async () => {
  const s = new Session(room, module, { seed: 1 }), own = s.g.senses.bind(s.g), rod = [1, 1.5, -5];
  await s.look();
  const k = () => s.view.pic.things.find((t) => t.name === 'iron_rod').k;
  assert.equal(calledHere(s, k()), 'iron rod');
  s.g.senses = () => { const t = own(); t.things.push({ name: 'trap', at: rod, high: 0.4, state: '', secret: true, can: [] }); return t; };
  await s.look();
  // others have the same file, or had it: then it is one of them, and nothing marks it
  assert.equal(calledHere(s, k()), 'iron rod');
  const first = new Session(room, module, { seed: 1 }), its = first.g.senses.bind(first.g);
  first.g.senses = () => { const t = its(); t.things.push({ name: 'trap', at: rod, high: 0.4, state: '', secret: true, can: [] }); return t; };
  await first.look();
  assert.equal(calledHere(first, first.view.pic.things.find((t) => t.name === 'iron_rod').k), 'shapes without a name');
  const said = JSON.stringify(await moment(first));
  for (const no of ['iron rod', 'iron_rod', 'trap', 'something']) assert.ok(!said.includes(no), no);
});
test('a secret that is drawn before the others of its file is one of them at the first look, and not new at the second', async () => {
  const s = new Session(room, module, { seed: 1 }), own = s.g.senses.bind(s.g), placed = s.reader.placed.bind(s.reader);
  s.g.senses = () => { const t = own(); t.things.push({ name: 'trap', at: [1, 1.5, -5], high: 0.4, state: '', secret: true, can: [] }); return t; };
  // two more of them, behind it in the list
  s.reader.placed = (...a) => [...placed(...a)].flatMap((p) => (p.name !== 'iron_rod' ? [p] : [0, 1, 2].map((k) => ({ ...p, from: p.from.map((x, i) => (i ? x : x - k)), rows: p.rows.map((x, i) => (i === 3 ? x - k : x)) }))));
  for (const look of ['first', 'second']) {
    await s.look();
    assert.equal(s.view.now.filter((g) => g.name === 'iron rod').length, 3, look);
    assert.ok(!s.view.groups.some((g) => g.name === 'model'), look);
    if (look === 'second') assert.deepEqual(s.view.fresh, []);
  }
});
test('a secret keeps what it is called when another of its file is drawn later', async () => {
  const s = new Session(room, module, { seed: 1 }), own = s.g.senses.bind(s.g), placed = s.reader.placed.bind(s.reader);
  let many = [0];
  s.g.senses = () => { const t = own(); t.things.push({ name: 'trap', at: [1, 1.5, -5], high: 0.4, state: '', secret: true, can: [] }); return t; };
  s.reader.placed = (...a) => [...placed(...a)].flatMap((p) => (p.name !== 'iron_rod' ? [p] : many.map((k) => ({ ...p, from: p.from.map((x, i) => (i ? x : x - k)), rows: p.rows.map((x, i) => (i === 3 ? x - k : x)) }))));
  const rods = () => s.view.now.filter((g) => g.name === 'iron rod').map((g) => Math.round(g.at[0])).sort();
  await s.look();
  assert.deepEqual(rods(), []);
  // now two others come into sight. It stays a shape without a name, and only those two are new
  many = [0, 1, 2];
  await s.look();
  assert.deepEqual(rods(), [-1, 0]);
  assert.equal(s.view.fresh.length, 2);
  many = [0];
  await s.look();
  assert.deepEqual(rods(), []);
  // and the other way round: one of three at first, it keeps the name when it is alone
  const t = new Session(room, module, { seed: 1 }), its = t.g.senses.bind(t.g), all = t.reader.placed.bind(t.reader);
  let others = [0, 1];
  t.g.senses = () => { const v = its(); v.things.push({ name: 'trap', at: [1, 1.5, -5], high: 0.4, state: '', secret: true, can: [] }); return v; };
  t.reader.placed = (...a) => [...all(...a)].flatMap((p) => (p.name !== 'iron_rod' ? [p] : others.map((k) => ({ ...p, from: p.from.map((x, i) => (i ? x : x - k)), rows: p.rows.map((x, i) => (i === 3 ? x - k : x)) }))));
  for (const k of [[0, 1], [0]]) { others = k; await t.look(); assert.equal(t.view.now.filter((g) => g.name === 'iron rod').length, k.length); }
});
test('of a secret with two models only the one that others have, too, gets their name', async () => {
  const s = new Session(room, module, { seed: 1 }), own = s.g.senses.bind(s.g), placed = s.reader.placed.bind(s.reader);
  s.g.senses = () => { const t = own(); t.things.push({ name: 'trap', at: [1, 1.5, -5], high: 0.4, state: '', secret: true, can: [] }); return t; };
  const aside = (p, dx, name = p.name) => ({ ...p, name, from: p.from.map((x, i) => (i ? x : x + dx)), rows: p.rows.map((x, i) => (i === 3 ? x + dx : x)) });
  s.reader.placed = (...a) => [...placed(...a)].flatMap((p) => (p.name !== 'iron_rod' ? [p] : [p, aside(p, 0.2, 'mimic_teeth'), aside(p, -1.5)]));
  for (const look of ['first', 'second']) {
    const said = JSON.stringify(await moment(s));
    assert.ok(s.view.pic.things.some((t) => t.name === 'mimic_teeth' && t.points > 0), 'the teeth are drawn');
    assert.equal(s.view.now.filter((g) => g.name === 'iron rod').length, 2, look);
    for (const no of ['teeth', 'mimic', 'trap']) assert.ok(!said.includes(no), `${look}: ${no}`);
  }
});
/** The room at its start, whose things say something else. */
const other = async (say) => { const s = new Session(room, module, { seed: 1 }), own = s.g.senses.bind(s.g); s.g.senses = () => { const t = own(); say(t.things); return t; }; await s.look(); return s; };
test('what walks and says nothing of itself is one, and not a new one at every metre', () => {
  const it = (x, step) => ({ name: 'guard', at: [x, 0, -5], step, told: false }), t = { name: 'guard', at: [1.4, 0, -5] }, all = () => true;
  assert.equal(sameAs(new Map([['a', it(0, 60)]]), t, [t], 60, 120, all), 'a');
  assert.equal(sameAs(new Map([['a', it(-9, 60)]]), t, [t], 60, 120, all), null, 'too far for a second');
  assert.equal(sameAs(new Map([['a', it(0, 0)]]), t, [t], 60, 120, all), null, 'it was gone before');
  assert.equal(sameAs(new Map([['a', it(0, 60)]]), t, [t, { name: 'guard', at: [0, 0, -5] }], 60, 120, all), null, 'the other one stands there still');
  assert.equal(sameAs(new Map([['a', it(0, 60)]]), t, [t], 60, 120, () => false), null, 'nobody sees whether it stands there still');
});
test('a thing\'s own verb goes before a line of a play that begins with the same word', async () => {
  const s = await other((all) => { for (const x of all) if (x.name === 'rusty lever' && x.can.length) x.can[0].verb = 'leave'; });
  assert.equal((await act(s, 'leave rusty lever')).missed, null);
  assert.equal(s.g.numbers().uses, 1);
});
test('a key whose effect is elsewhere was no failure, and one without any was', async () => {
  const s = await other((all) => { for (const x of all) if (x.name === 'rusty lever') Object.assign(x, { state: '', can: [{ verb: 'pull', action: 2, reach: 1.5, lacks: '' }] }); });
  const pulled = await act(s, 'pull rusty lever');
  assert.equal(pulled.missed, null);
  assert.equal(pulled.note, 'the key was pressed; the rusty lever itself shows no change');
  assert.match((await act(s, 'pull rusty lever')).missed, /nothing about the rusty lever changed/);
});
test('what went out of sight is looked for where it was seen, and its new place isn\'t told', async () => {
  let gone = false;
  const s = await other((all) => { if (gone) all.find((x) => x.name === 'rusty lever').at = [19, 0, -4]; });
  gone = true;
  assert.match((await act(s, 'pull rusty lever')).missed, /out of reach/);
  const { eye, way } = s.me(), to = Math.atan2(3 - eye[0], 4 + eye[2]) * 180 / Math.PI;
  assert.ok(Math.abs(way - to) < 5, `it looks ${way}, and the lever was at ${to}`);
});
test('with a camera that goes round the hero, face looks again, and says so when the view holds still', async () => {
  const s = new Session(room, module, { seed: 1 }), own = s.g.camera.bind(s.g), inspect = s.g.inspect.bind(s.g);
  await s.look();
  const behind = (c) => c && { ...c, eye: c.eye.map((x, i) => x - 4 * c.ahead[i]) };
  s.g.camera = () => behind(own());
  s.g.inspect = () => { const v = inspect(); return v && { ...v, camera: behind(v.camera) }; };
  assert.equal((await act(s, 'face key')).missed, null);
  const m = s.me(), to = Math.atan2(-3 - m.eye[0], 3 + m.eye[2]) * 180 / Math.PI;
  assert.ok(Math.abs(m.way - to) <= 1.5, `it looks ${m.way}, and the key is at ${to}`);
  const held = new Session(room, module, { seed: 1 }), first = held.g.camera();
  await held.look();
  held.g.camera = () => first;
  assert.match((await act(held, 'face key')).missed, /the view is still \d+ degrees beside it/);
});
test('with a camera that goes round the hero, go does not say done when the last turn took it away again', async () => {
  // the post is a step ahead, on the ground. Looking down at it swings the camera to the other side of who plays, 14 m off, or it stays
  const post = { name: 'post', at: [0, 0, -1], step: 90, told: false }, went = async (off) => {
    let me = { at: [0, 0, 0], eye: [0, 1.6, 0], way: 0, on: 0, tilt: 0 };
    const s = { seen: new Map([['a', post]]), view: { step: 90, now: [post] }, told: () => [], me: () => me, g: { steps: 90, numbers: () => ({ state: 'play' }), about: { mouse: 'look', actions: [{ name: 'ahead', keys: ['KeyW'] }] } }, look: async () => ({ fresh: [] }), keep: () => me, back: (k) => { me = k; },
      line: async (l) => { const tilt = Number(/look \S+ (\S+)/.exec(l)?.[1] ?? 0); me = { ...me, at: [0, 0, off], eye: [0, 1.6, off], tilt: off ? -5 : tilt }; return []; } };
    return (await act(s, 'go post')).missed;
  };
  assert.equal(await went(0), null);
  assert.match(await went(13), /after turning to it one is 14 m from it/);
});
test('where one stands is the middle of the circle that the view goes on, if it is one', () => {
  const rad = Math.PI / 180, at = [3, 0, -5], look = (way, back, side) => ({ way, eye: [at[0] - back * Math.sin(way * rad) + side * Math.cos(way * rad), 2.5, at[2] + back * Math.cos(way * rad) + side * Math.sin(way * rad)] });
  for (const [back, side] of [[8.2, 0], [3, 0.6]]) {
    const m = middleOf([20, 60, -20].map((w) => look(w, back, side)));
    assert.ok(Math.hypot(m.at[0] - 3, m.at[2] + 5) < 1e-6 && Math.abs(m.back - back) < 1e-6 && Math.abs(m.side - side) < 1e-6, JSON.stringify(m));
  }
  assert.equal(middleOf([20, 60, -20].map((w) => look(w, 0, 0))), null, 'one\'s own eyes');
  assert.equal(middleOf([20, 20, 20].map((w) => look(w, 8, 0))), null, 'a view that holds still');
  assert.equal(middleOf([look(20, 8, 0), look(60, 8, 0), look(-20, 5, 0)]), null, 'a wall at its back');
});
for (const wall of [true, false]) test(`who means to do something with a thing gets there, though the view goes round them${wall ? ' and is pushed nearer by a wall' : ''}`, async () => {
  // a camera 2 m behind who plays and round them, in a game that doesn't say where they stand. 4 m a second, a chest at 5 m. With the wall it is no circle,
  // so the turn takes one away from the chest, and it is tried a second time. Without it the camera lags behind while one walks
  const rad = Math.PI / 180, C = [3, 0, -5], can = (near) => [{ verb: 'open', action: 1, reach: 1.5, near, lacks: '' }];
  let held = [0, 0], h = { x: 0, z: 0, seen: [0, 0], way: 0, tilt: -12, open: false };
  const close = () => Math.hypot(h.x - C[0], h.z - C[2]) <= 1.5, back = () => (wall ? 2 - 0.3 * Math.sin(h.way * rad * 3) : 2), eye = () => [h.seen[0] - Math.sin(h.way * rad) * Math.cos(h.tilt * rad) * back(), 1.5 - Math.sin(h.tilt * rad) * 2, h.seen[1] + Math.cos(h.way * rad) * Math.cos(h.tilt * rad) * back()];
  const g = { steps: 0, begun: {}, about: { mouse: 'look', actions: [{ name: 'ahead', keys: ['KeyW'] }, { name: 'use', keys: ['KeyE'] }] }, words: () => '', numbers: () => ({ state: 'play' }) };
  const chest = () => ({ name: 'chest', at: C, high: 0.55, state: h.open ? 'open' : 'closed', secret: false, meant: close(), can: can(close()) });
  const s = { g, told: () => [chest()], me: () => { const e = eye(); return { at: e, eye: e, body: [e[1] - 1.7, e[1]], way: h.way, on: h.way, tilt: h.tilt }; },
    seen: new Map([['chest', { name: 'chest', at: C, step: 1, told: true }]]), view: { step: 1, now: [{ name: 'chest', at: C, told: true }], words: [], field: null }, looked: [], look: async () => ({ fresh: [] }),
    keep: () => JSON.stringify([h, g.steps]), back: (k) => { [h, g.steps] = JSON.parse(k); },
    line: async (l) => {
      const [what, a, b] = l.split(' '), n = what === 'hold' ? Number(b) : what === 'wait' ? Number(a) : 1, [, turn, tilt] = / look (\S+) (\S+)/.exec(l) ?? [0, 0, 0];
      h.way = (h.way + Number(turn) + 540) % 360 - 180; h.tilt = Math.max(-60, Math.min(60, h.tilt + Number(tilt))); g.steps += n;
      if (what === 'hold') { const m = 4 * (n - Math.max(0, Math.min(g.steps, held[1]) - Math.max(g.steps - n, held[0]))) / 60; h.x += Math.sin(h.way * rad) * m; h.z -= Math.cos(h.way * rad) * m; }
      // half a walk ago it was where who plays is now
      const late = wall ? 0 : what === 'hold' ? 20 / n * (1 - Math.exp(-n / 20)) : Math.exp(-n / 20);
      h.seen = [h.x - (h.x - h.seen[0]) * late, h.z - (h.z - h.seen[1]) * late];
      if (what === 'tap' && close()) h.open = true;
      return [];
    } };
  const { missed } = await act(s, 'open chest');
  assert.equal(missed, null);
  assert.ok(h.open);
  // and "go" says done only where one really stands
  if (wall) return;
  h = { x: 6, z: 3, seen: [6, 3], way: 100, tilt: 20, open: false };
  // nearly there a blow holds one up for a third of a second: a way round as long as anywhere would lead past it
  const from = g.steps, walked = (done) => done.reduce((n, l) => n + (/^hold/.test(l) ? Number(l.split(' ')[2]) : 0), 0);
  held = [from + 90, from + 108];
  const { missed: none, done } = await act(s, 'go chest');
  assert.equal(none, null);
  // 7.2 m at 4 m a second and the blow, and not past it and back
  assert.ok(walked(done) < 150, `${walked(done)} steps`);
  assert.ok(Math.hypot(h.x - C[0], h.z - C[2]) <= 1.5, `it stands at ${h.x}, ${h.z}`);
});
/** Who plays in a passage, in a game that is only these rules: 4 m a second, one's way in degrees. `slow(step)`: how much of a step one gets on; `says(step)`: its state. */
const passage = ({ me = true, back = 0, slow = () => 1, says = () => 'play', carried = () => 0, glides = 0, beside = () => 0 } = {}) => {
  const rad = Math.PI / 180, g = { steps: 0, about: { mouse: 'look', actions: [{ name: 'ahead', keys: ['KeyW'] }] }, numbers: () => ({ state: says(g.steps) }) };
  let h = { x: 0, z: 0, way: 0, tilt: 0 };
  const real = () => [h.x, 0, h.z + carried(g.steps)], eye = () => { const [x, , z] = real(), far = typeof back === 'function' ? back(h.way, h) : back, by = beside(h.way); return [x - Math.sin(h.way * rad) * far + Math.cos(h.way * rad) * by, 1.6, z + Math.cos(h.way * rad) * far + Math.sin(h.way * rad) * by]; };
  if (me) g.senses = () => ({ me: real(), things: [] });
  const s = { g, real, told: () => [], seen: new Map(), view: { step: 0, now: [], words: [], field: null }, look: async () => ({ fresh: [] }), keep: () => JSON.stringify([h, g.steps]), back: (k) => { [h, g.steps] = JSON.parse(k); },
    me: () => ({ at: me ? real() : eye(), eye: eye(), body: [0, 1.6], way: h.way, on: h.way, tilt: h.tilt }),
    line: async (l) => {
      const [what, a, b] = l.split(' '), [, turn, tilt] = / look (\S+) (\S+)/.exec(l) ?? [0, 0, 0];
      h.way = (h.way + Number(turn) + 540) % 360 - 180; h.tilt += Number(tilt);
      for (let n = Number(what === 'hold' ? b : a); n > 0; n--) { if (what === 'hold') { const m = 4 / 60 * slow(g.steps, h); h.x += Math.sin(h.way * rad) * m; h.z -= Math.cos(h.way * rad) * m; h.runs = [Math.sin(h.way * rad) * m, -Math.cos(h.way * rad) * m]; } else if (h.runs) { h.runs = h.runs.map((v) => v * glides); h.x += h.runs[0]; h.z += h.runs[1]; } g.steps += 1; }
      return [];
    } };
  return s;
};
test('who is carried along is there only when that time is really played', async () => {
  const world = { me: false, back: 2, carried: (step) => -1.2 * Math.min(step, 10) / 10 }, s = passage(world), { missed, done } = await act(s, 'go 0,-1.6');
  assert.equal(missed, null);
  assert.ok(Math.hypot(s.real()[0], s.real()[2] + 1.6) <= 0.7, `it stands at ${s.real()}`);
  assert.ok(s.g.steps >= 10, `${s.g.steps} steps`);
  // and the lines it tells bring one to the same place
  const again = passage(world);
  for (const l of done) await again.line(l);
  assert.equal(again.g.steps, s.g.steps);
  assert.ok(again.real().every((x, i) => Math.abs(x - s.real()[i]) < 1e-3), `${again.real()} and not ${s.real()}`);
});
test('what holds one up for a moment in a passage is no wall', async () => {
  for (const until of [46, 66, 80, 100]) {
    const s = passage({ slow: (step, { way }) => (Math.abs(way) > 5 || step >= 30 && step < until ? 0 : 1) });
    assert.equal((await act(s, 'go 0,-4')).missed, null, `held up until ${until}`);
    assert.ok(Math.abs(s.real()[2] + 4) <= 0.6, `held up until ${until} it stands at ${s.real()}`);
  }
  const walled = passage({ slow: (step) => (step < 30 ? 1 : 0) });
  const tried = [], play = walled.line;
  walled.line = (l) => { tried.push(`${walled.g.steps} ${l}`); return play(l); };
  assert.match((await act(walled, 'go 0,-4')).missed, /^stopped 2 m before it/);
  assert.equal(new Set(tried).size, tried.length, 'at a wall nothing is tried twice');
});
test('where one stands is found though walls push the camera nearer, each way by another length', async () => {
  // what it looks past who plays stands 9 degrees beside them, and two of the looks go wrong
  const at = [5, 7], looks = (wrong, arm = (i) => 0.5 + (i * 7 % 5) * 0.7) => [0, 40, -40, 80, -80, 20, -20, 120, -120].map((turn, i) => { const way = 30 + turn, r = (way + 9 + (wrong.includes(i) ? 15 : 0)) * Math.PI / 180; return { way, eye: [at[0] - arm(i) * Math.sin(r), 2, at[1] + arm(i) * Math.cos(r)] }; });
  for (const wrong of [[], [0], [2, 5]]) { const found = crossing(looks(wrong)); assert.ok(found && Math.hypot(found.at[0] - at[0], found.at[2] - at[1]) < 0.03, `${wrong}: ${found?.at}`); }
  // far away half a degree is much: 20 m off, and what it looks past who plays stands 9.5 degrees beside them
  const looksPast = (ways, by, arm) => ways.map((way, i) => { const r = (way + by) * Math.PI / 180; return { way, eye: [at[0] - arm(way, i) * Math.sin(r), 2, at[1] + arm(way, i) * Math.cos(r)] }; });
  const wide = crossing(looksPast([0, 40, -40, 80, -80, 20, -20, 120, -120], 9.5, (_, i) => (i ? 20 : 21)));
  assert.ok(wide && Math.hypot(wide.at[0] - at[0], wide.at[2] - at[1]) < 0.03, `far away: ${wide?.at}`);
  // the camera that stays 0.6 m to the side, and is nearer the more it looks to one side
  const beside = [0, 40, -40, 80, -80, 20, -20, 120, -120].map((way) => { const r = way * Math.PI / 180, arm = way < 0 ? 0.4 - way / 60 : 2; return { way, eye: [at[0] - arm * Math.sin(r) - 0.6 * Math.cos(r), 2, at[1] + arm * Math.cos(r) - 0.6 * Math.sin(r)] }; }), still = crossing(beside);
  assert.ok(still && Math.hypot(still.at[0] - at[0], still.at[2] - at[1]) < 0.03, `as far to the side as before: ${still?.at}`);
  // a view with a stop at 20 degrees looks the same way again and again: that is no proof, not for nine looks and not for three
  const stop = [0, 20, -20, 20, -20, 20, -20, 20, -20];
  assert.equal(crossing(looksPast(stop, 9, (way) => 2 + way / 20)), null);
  assert.equal(middleOf(looksPast([0, 40, 0], 9, (way) => 2 + way / 20)), null);
  // and where they tell nothing, it says nothing
  assert.equal(crossing(looks([0, 1, 2, 3, 4, 5, 6, 7, 8].filter((i) => i % 2)).map((l, i) => ({ ...l, eye: [i * i % 7, 2, i * 5 % 9] }))), null);
  // a wall on its right, and a hero that glides on: one gets there, and there it's true
  const wall = (way, { x }) => Math.max(0.4, Math.min(3.6, way < 0 && way > -180 ? (1.2 - x) / Math.max(0.05, Math.sin(-way * Math.PI / 180)) : 3.6));
  for (const goal of [[0, -4], [0.3, -9], [-2, -3], [0.5, 2]]) {
    const s = passage({ me: false, back: wall, glides: 0.9 }), { missed } = await act(s, `go ${goal}`);
    assert.equal(missed, null, `${goal}`);
    assert.ok(Math.hypot(s.real()[0] - goal[0], s.real()[2] - goal[1]) <= 0.7, `to ${goal}, and it stands at ${s.real()}`);
  }
  // who glides on for long comes to rest first, and then goes the little that is left
  for (const goal of [[0, -2], [1, -2]]) assert.equal((await act(passage({ me: false, back: 3, glides: 0.93 }), `go ${goal}`)).missed, null, `gliding to ${goal}`);
  // a view that tells nothing of it: then it says so, and names no distance
  const lost = await act(passage({ me: false, back: 2, beside: (way) => 1.5 * Math.sin(way * way) }), 'go 0,-4');
  assert.match(lost.missed, /^where one stands can't be measured here/);
});
test('an arm that was measured before is never vouched for', async () => {
  const off = (s, [x, z]) => Math.hypot(s.real()[0] - x, s.real()[2] - z), near = (_, h) => (h.z < -1 ? 0.1 : 2);
  // the camera is pushed into the head, or comes out of it, or comes nearer all the time: DONE only where one really is
  for (const back of [near, (_, h) => (h.z < -1 ? 0 : 2), (_, h) => Math.max(0.1, 3 + h.z), (_, h) => (h.z < -1 ? 3 : 0.1)]) for (const goal of [[0, -4], [1, -3]]) {
    const s = passage({ me: false, back }), { missed } = await act(s, `go ${goal}`);
    assert.equal(missed, null, `${back} to ${goal}`);
    assert.ok(off(s, goal) <= 0.7, `${back} to ${goal}, and it stands at ${s.real()}`);
  }
  // nothing can be measured any more on the way: it doesn't say that it is there, and names no distance
  const s = passage({ me: false, back: 2, beside: (way) => (s.real()[2] < -1 ? 1.5 * Math.sin(way * way) : 0) }), lost = await act(s, 'go 0,-4');
  assert.match(lost.missed, /^where one stands can't be measured here/);
  // the game begins to say itself where one stands: from then on only that counts
  const told = passage({ me: false, back: 2, beside: (way) => (told.real()[2] < -1 ? 1.5 * Math.sin(way * way) : 0) }), by = told.me, me = () => (told.real()[2] < -1 ? told.real() : undefined);
  told.g.senses = () => ({ me: me(), things: [] }); told.me = () => ({ ...by(), at: me() ?? by().eye });
  assert.equal((await act(told, 'go 0,-4')).missed, null);
  assert.ok(off(told, [0, -4]) <= 0.7, `it stands at ${told.real()}`);
});
test('where one is going to stand is not where one stands: what moves only in a wait that is taken back', async () => {
  // a platform that sets off a moment after one has come to rest on it, early, late, and far
  for (const [from, far] of [[40, 1.6], [40, -1.6], [45, 1.6], [50, 1], [60, 1.6], [70, 0.5], [90, 2]]) {
    const game = () => passage({ me: false, back: 2, carried: (n) => -far * Math.max(0, Math.min(1, (n - from) / 10)) }), s = game(), { missed, done } = await act(s, 'go 0,-4'), again = game();
    assert.equal(missed, null, `from ${from}, ${far} m`);
    assert.ok(Math.abs(s.real()[2] + 4) <= 0.7, `from ${from}, ${far} m: it stands at ${s.real()}`);
    // and who plays the same lines stands in the same place
    for (const l of done) await again.line(l);
    assert.ok(Math.hypot(again.real()[0] - s.real()[0], again.real()[2] - s.real()[2]) < 0.01, `played again it stands at ${again.real()}, and not at ${s.real()}`);
  }
  // and with a camera that swings for half a second after each turn, so that not every look takes as long
  for (let from = 48; from < 110; from += 6) for (const far of [-1.6, 1.6]) {
    const s = passage({ me: false, back: (way, h) => { if (h.was !== way) { h.was = way; h.turned = s.g.steps; } return 2 + 0.5 * Math.max(0, 1 - (s.g.steps - h.turned) / 30); }, carried: (n) => far * Math.max(0, Math.min(1, (n - from) / 8)) }), { missed } = await act(s, 'go 0,-4');
    if (!missed) assert.ok(Math.abs(s.real()[2] + 4) <= 0.9, `swinging, from ${from}, ${far} m: it stands at ${s.real()}`);
  }
  // one that never rests: it may say that it can't tell, but never that one is there when one isn't
  for (const pace of [0.01, 0.03, 0.06]) {
    const s = passage({ me: false, back: 2, carried: (n) => pace * n }), { missed } = await act(s, 'go 0,-4');
    if (!missed) assert.ok(Math.abs(s.real()[2] + 4) <= 1, `carried off at ${pace}, it stands at ${s.real()}`);
  }
});
test('what was measured in a try is taken back with it', async () => {
  // one can't go ahead at all, and only the tries last until the view goes wild: where one stands is known, and how far it is
  const s = passage({ me: false, back: 2, slow: () => 0, beside: (way) => (s.g.steps >= 100 ? 1.5 * Math.sin(way * 3.7 + 1) : 0) }), { missed } = await act(s, 'go 0,-4');
  assert.match(missed, /^stopped 4 m before it: something stands in the way/);
});
test('no distance is told from a place that was not measured where one stands', async () => {
  const told = async (s, goal) => { const { missed } = await act(s, `go ${goal}`), far = Math.hypot(s.real()[0] - goal[0], s.real()[2] - goal[1]); assert.ok(Math.abs(Number(/^stopped ([\d.]+) m/.exec(missed)?.[1]) - far) < 0.3, `${missed}, and it is ${far}`); };
  // the camera was in the head when one set out, and has gone back since
  await told(passage({ me: false, back: (_, h) => (h.z < -1 ? 1 : 0.1), slow: (n) => (n < 30 ? 1 : 0) }), [0, -4]);
  // the camera stays as far to the side as before when it's pushed nearer, and each way by another length
  await told(passage({ me: false, back: (way) => (way < 0 ? 0.4 - way / 60 : 2), beside: () => -0.6, slow: (n) => (n < 28 ? 1 : 0), glides: 0.93 }), [-1.96, -3.85]);
  // the camera draws its shoulder in first, each way by another length: only four of nine looks go past who plays in the same way
  const drawn = (way) => (Math.abs(way) < 50 ? -0.2 - Math.abs(way + 7) ** 1.5 / 1500 : -0.6);
  await told(passage({ me: false, back: 3.6, beside: drawn, slow: (n) => (n < 28 ? 1 : 0) }), [0, -4]);
  // the game says only for a while where one stands, and that while is over, or has not come
  const s = passage({ me: false, back: (_, h) => (h.z < -0.78 ? 2 : 3.6), slow: (n) => (n < 50 ? 1 : 0), glides: 0.93 }), by = s.me, me = () => (s.g.steps >= 54 && s.g.steps < 104 ? s.real() : undefined);
  s.g.senses = () => ({ me: me(), things: [] }); s.me = () => ({ ...by(), at: me() ?? by().eye });
  await told(s, [-1.08, -5.72]);
});
test('two strong answers that say different places are no answer, however many looks each one has', async () => {
  // made so that nine lines turned by one angle meet in (0, -1), while eight of them pass the real place, (0, 0), at the same distance. And with every look there is: 15 and 14
  const r = Math.PI / 180, side = (way) => (Math.abs(way) < 10 ? -0.5 : -1.1), back = (way) => (-Math.sin((way + 20) * r) - side(way) * Math.cos(20 * r)) / Math.sin(20 * r);
  for (const goal of [[-0.5, -1.2], [0, -1], [0.3, -1.3]]) {
    const s = passage({ me: false, back, beside: side, slow: () => 0 }), { missed } = await act(s, `go ${goal}`), far = Math.hypot(s.real()[0] - goal[0], s.real()[2] - goal[1]), told = /^stopped ([\d.]+) m/.exec(missed ?? '');
    assert.ok(missed, `to ${goal}: it says that it is there, and it is ${far} m away`);
    assert.ok(told ? Math.abs(told[1] - far) < 0.3 : /^where one stands can't be measured here/.test(missed), `${missed}, and it is ${far}`);
  }
  // both answers from lines turned by the same 10 degrees: seven meet at the real place, eight a metre beside it
  const long = (way) => 2 + Math.abs(way) / 100, off = (way) => (Math.abs(way) > 60 ? 1 : 0), arm = (way) => long(way) * Math.cos(10 * r) - off(way) * Math.cos(way * r), by = (way) => -long(way) * Math.sin(10 * r) - off(way) * Math.sin(way * r);
  const all = [0, 40, -40, 80, -80, 20, -20, 120, -120, 60, -60, 100, -100, 140, -140].map((way) => ({ way, eye: [-Math.sin(way * r) * arm(way) + Math.cos(way * r) * by(way), 1.6, Math.cos(way * r) * arm(way) + Math.sin(way * r) * by(way)] }));
  assert.equal(crossing(all), null);
  const s = passage({ me: false, back: arm, beside: by, slow: () => 0 });
  const { missed } = await act(s, 'go -0.35,-1.3'), far = Math.hypot(s.real()[0] + 0.35, s.real()[2] + 1.3), told = /^stopped ([\d.]+) m/.exec(missed ?? '');
  assert.ok(missed, `it says that it is there, and it is ${far} m away`);
  assert.ok(told ? Math.abs(told[1] - far) < 0.3 : /^where one stands can't be measured here/.test(missed), `${missed}, and it is ${far}`);
});
test('a try that gets there counts before one that only gets nearer', async () => {
  const s = passage({ slow: (n, { way }) => (Math.abs(way) > 5 || n < 40 || n >= 61 ? 0 : 0.15) }), { missed } = await act(s, 'go 0,-0.8');
  assert.equal(missed, null);
  assert.ok(Math.abs(s.real()[2] + 0.8) <= 0.6, `it stands at ${s.real()}`);
});
test('a game that goes to another state on the way is told of wherever one stands', async () => {
  const says = (step) => (step < 30 ? 'play' : 'lost'), how = 'on the way the game went from "play" to "lost"';
  for (const more of [{}, { me: false, back: 2 }]) {
    const near = await act(passage({ says, ...more }), 'go 0,-4');
    assert.deepEqual([near.missed, near.note], [null, `done, and ${how}`]);
    const early = await act(passage({ says, ...more, slow: (step) => (step < 30 ? 1 : 0) }), 'go 0,-4');
    assert.match(early.missed, /^stopped /);
    assert.ok(early.missed.endsWith(`; ${how}`), early.missed);
  }
  assert.equal((await act(passage(), 'go 0,-4')).note, null);
  // who stands there already waits once to be sure, and not a second time
  const there = passage({ me: false, back: 2, says: (step) => (step < 15 ? 'play' : 'lost') });
  assert.deepEqual([(await act(there, 'go 0,-0.4')).note, there.g.steps], [null, 10]);
});
test('a file that only a look to the side asks for is no fault of the game, until the game really asks', async () => {
  const s = new Session(room, module, { seed: 1 }), own = s.g.senses.bind(s.g), line = s.line.bind(s);
  await s.look();
  s.g.senses = () => ({ ...own(), me: undefined });
  let probes = 0;
  s.line = async (l, how) => { if (/ look 40 /.test(l)) { probes += 1; s.files.read('far/behind.glb'); } return line(l, how); };
  const { at } = s.me(), from = s.g.steps;
  await act(s, `go ${at[0].toFixed(3)},${(at[2] - 0.3).toFixed(3)}`);
  assert.ok(probes > 0);
  assert.deepEqual([s.files.missing, s.g.steps - from < 60], [[], true]);
  s.files.read('far/behind.glb');
  assert.deepEqual(s.files.missing, ['far/behind.glb']);
});
test('a chest is in sight by its own parts only, and what hangs over it is not one of them, whether that has a name or not', async () => {
  for (const named of [false, true]) for (const hide of ['nothing', 'the trunk', 'what hangs over it']) {
    const s = new Session(room, module, { seed: 1 }), own = s.g.senses.bind(s.g), placed = s.reader.placed.bind(s.reader);
    await s.look();
    const { eye } = s.view.camera, x = eye[0], z = eye[2] - 3, y = eye[1] - 1.6, put = (name, lo, hi) => boxed(name, [[x + lo[0], y + lo[1], z + lo[2]], [x + hi[0], y + hi[1], z + hi[2]]], eye);
    s.g.senses = () => { const t = own(); t.things.push({ name: 'chest', at: [x, y, z], high: 0.55, state: '', secret: false, can: [] }); return t; };
    const over = named ? put('lantern.glb', [0.1, 0.85, -0.1], [0.3, 1.05, 0.1]) : put('box', [-0.1, 0.75, -0.1], [0.1, 0.95, 0.1]);
    const board = { 'nothing': [], 'the trunk': [put('screen.glb', [-0.7, 0, 1.5], [0.7, 1.08, 1.55])], 'what hangs over it': [put('screen.glb', [-0.7, 1.12, 1.5], [0.7, 1.5, 1.55])] }[hide];
    s.reader.placed = (...a) => [...placed(...a), over, put('box', [-0.5, 0, -0.35], [0.5, 0.4, 0.35]), ...board];
    await s.look();
    const now = s.view.now.map((g) => g.name), chest = s.view.groups.find((g) => g.name === 'chest'), why = `${named ? 'named' : 'plain'}, hidden: ${hide}: ${now}`;
    assert.equal(now.includes('chest'), hide !== 'the trunk', why);
    assert.equal(chest?.ks.size, 1, why);
    if (named) assert.equal(now.includes('lantern'), hide !== 'what hangs over it', why);
  }
});
test('what is no longer where it was seen is told as not sure', async () => {
  const s = new Session(room, module, { seed: 1 });
  await s.look();
  s.seen.set('ghost', { name: 'ghost', at: [2, 0, -4], step: 0, told: false });
  for (const order of ['face ghost', 'go ghost']) { const r = await act(s, order); assert.equal(r.missed, null); assert.match(r.note, /not sure: this is where the ghost was seen, and none is in sight there now/); }
  assert.equal((await act(s, 'face rusty lever')).note, null);
});
test('a panel covers what lies under it, point by point, and two panels are added', async () => {
  const s = new Session(room, module, { seed: 1 });
  await s.look();
  const lever = s.view.now.find((g) => g.name === 'rusty lever'), [l, u, r, d] = lever.box, { pic } = s.view, m = 100 / pic.high, half = (l + r + 1) / 2 + 0.25;      // not on the middle of a point
  const panel = (x0, x1) => ({ corner: 'tl', x: x0 * m, y: (u - 1) * m, w: (x1 - x0) * m, h: (d - u + 3) * m, colour: '#000000ff', says: undefined });
  const share = async (...panels) => { s.view.words = panels.map((p) => ({ ...p, w: Math.max(p.w, 0), h: p.h })); return gather(s, 25).inSight.find((t) => t.name === 'rusty lever').underPanel; };
  // wide enough to count as panels, and only their edge matters
  const left = await share(panel(half - 80, half)), both = await share(panel(half - 80, half), panel(half, half + 80));
  assert.ok(left > 0.35 && left < 0.65, `${left}`);
  assert.ok(both > 0.98, `${both}`);
});
test('grass and moss round a chest are not the chest, and a ring round a well without a body is the well', () => {
  const chest = { at: [0, 0, 0], high: 0.55 }, wide = (x, y, z, up = 0, aside = 0) => [[aside - x / 2, up, aside - z / 2], [aside + x / 2, up + y, aside + z / 2]];
  assert.ok(belongs(...wide(1.04, 0.4, 0.94), chest, true), 'its largest box');
  assert.ok(belongs(...wide(0.2, 0.05, 0.1, 0.3), chest, true), 'its lock');
  assert.ok(belongs([-0.23, 0.35, -0.05], [0.68, 0.92, 0.7], chest, true), 'its open lid');
  assert.ok(!belongs([-0.23, 0, -0.05], [0.68, 0.5, 0.7], chest, true), 'grass at the same place');
  assert.ok(!belongs(...wide(1.3, 0.44, 1.33, 0, 0.1), chest, true), 'high grass');
  for (const body of [true, false]) assert.ok(!belongs(...wide(0.8, 0.11, 0.95), chest, body), 'moss');
  assert.ok(belongs(...wide(1.4, 1, 1.4), { at: [0, 0, 0], high: 1 }), 'the ring of a well');
});
test('a box on the shelf beside a chest is not the chest, its lid and its lock are', () => {
  const chest = { at: [0, 0, 0], high: 0.55 }, part = (lo, hi, plain = true) => ({ box: [lo, hi], plain });
  const trunk = part([-0.5, 0, -0.35], [0.5, 0.4, 0.35]), lid = part([-0.5, 0.42, -0.4], [0.5, 0.95, 0.1]), lock = part([-0.05, 0.3, 0.35], [0.05, 0.4, 0.4]), knob = part([-0.02, 0.33, 0.45], [0.02, 0.36, 0.55]), box = part([0.35, 0.62, 0.25], [0.55, 0.8, 0.45]);
  assert.ok(belongs(...box.box, chest, true), 'by its place alone it would be the chest');
  assert.deepEqual([...apart([box, knob, lid, trunk, lock], chest)], [0]);
  // what hangs over it is no body of it, with a name or without, and then it doesn't push out the real one
  for (const plain of [true, false]) assert.deepEqual([...apart([part([-0.1, 0.75, -0.1], [0.1, 0.95, 0.1], plain), trunk], chest)], [0]);
  // the same when the chest is a model of its own, wherever its origin lies
  assert.deepEqual([...apart([box, part([0.1, 0, -0.35], [0.5, 0.4, 0.35], false), lock], { at: [-0.3, 0, 0], high: 0.55 })], [0]);
  // and a thing that has nothing at its own place, such as a ring of stones, keeps what lies round it
  assert.deepEqual([...apart([part([0.4, 0, -0.1], [0.6, 0.2, 0.1]), part([-0.6, 0, -0.1], [-0.4, 0.2, 0.1])], chest)], []);
});
test('a small thing is told when the game says that one stands before it', async () => {
  for (const meant of [false, true]) {
    const s = await other((all) => all.push({ name: 'coin', at: [1, 1.5, -5], high: 0.4, state: '', secret: false, can: [], meant }));
    await s.line('hold back 180');
    await s.look();
    const { points } = s.view.groups.find((g) => g.name === 'coin');
    assert.ok(points > 0 && points < 40, `${points} points`);
    assert.equal(s.view.now.some((g) => g.name === 'coin'), meant);
  }
});
test('of two things at one place a model is the one that is as high', async () => {
  for (const turn of [false, true]) {
    const two = [['bowl', 0.4], ['ring', 0.02]].map(([name, high]) => ({ name, at: [1, 1.5, -5], high, state: '', secret: false, can: [] }));
    const s = await other((all) => all.push(...(turn ? two.reverse() : two)));
    assert.ok(s.view.groups.some((g) => g.name === 'bowl') && !s.view.groups.some((g) => g.name === 'ring'));
    if (turn) two.reverse();
  }
});
test('a picture that waited for a file is drawn again', async () => {
  const s = new Session(room, module, { seed: 1 }), draw = s.g.draw.bind(s.g);
  let drawn = 0, lacks = 1;
  s.g.draw = (...a) => { drawn += 1; return draw(...a); };
  s.g.lacks = () => lacks;
  s.settle = async () => { lacks = 0; };
  await s.look();
  assert.equal(drawn, 2);
});
test('of two verbs on one key only the first is done, so the second is not said to be', async () => {
  const s = new Session(room, module, { seed: 1 }), own = s.g.senses.bind(s.g);
  let first = '';
  s.g.senses = () => { const t = own(), lever = t.things.find((x) => x.name === 'rusty lever'); if (lever.can.length) lever.can.unshift({ verb: 'oil', action: lever.can[0].action, reach: 1.5, lacks: first }); return t; };
  await s.look();
  assert.match((await act(s, 'pull rusty lever')).missed, /the same key would "oil" the rusty lever instead, so it wasn't pressed/);
  assert.equal(s.g.numbers().uses, 0);
  // what can't be done now leaves the key to the next
  first = 'a can';
  assert.equal((await act(s, 'pull rusty lever')).missed, null);
});
test('a place that is no number is no place', async () => {
  const s = { seen: new Map(), view: { step: 0 }, me: () => ({ at: [0, 0, 0] }), told: () => [], g: { about: { mouse: 'look', actions: [] } } };
  for (const order of ['go .,0', 'go 1.2.3,0', 'go -,-']) await assert.rejects(act(s, order), /have not seen/, order);
});
test('a model is where one sees it, though its origin lies elsewhere', () => {
  assert.deepEqual(seat([1, 0, 1], [0, 0, 0], [4, 2, 2]), [1, 0, 1]);
  assert.deepEqual(seat([0, 0, 0], [5, 0.5, -1], [7, 2, 1]), [6, 0.5, 0]);
});
test('two calls at once lose nothing of each other', async () => {
  const go = (order) => new Promise((done) => { const p = spawn(process.execPath, [path.join(REPO, 'cli/orc.mjs'), 'sense', 'both', '--do', order], { cwd: room }); let text = ''; for (const o of [p.stdout, p.stderr]) o.on('data', (d) => { text += d; }); p.on('close', (code) => done({ code, text })); });
  for (const { code, text } of await Promise.all([go('wait 7'), go('wait 9')])) assert.equal(code, 0, text);
  const play = fs.readFileSync(path.join(room, 'plays/both.play'), 'utf8');
  assert.match(play, /^wait 7$/m);
  assert.match(play, /^wait 9$/m);
  assert.equal(play.match(/^seed/mg).length, 1);
});
test('a sound that is ended in the step in which it began was not heard', async () => {
  const s = { heard: [], settle() {}, beat() {}, g: { steps: 0, heard: '', step() { this.steps += 1; }, problem: () => '' } }, hear = async (...lines) => { s.g.heard = lines.join('\n'); await Session.prototype.step.call(s, {}); };
  await hear('play shot 1 1 who=3');
  await hear('play shot 1 1 who=3', 'play shot 1 1 2 0 -4 20 who=4', 'play step 1 1', 'hush 3');
  assert.deepEqual(s.heard.map((h) => [h.step, h.name, h.who, h.at]), [[1, 'shot', '3', null], [2, 'shot', '4', [2, 0, -4]], [2, 'step', undefined, null]]);
});

test('it tells what is in sight, its state and what one can do, and no secret', () => {
  const { code, text } = orc();
  assert.equal(code, 0, text);
  assert.match(text, /rusty lever +5 m, 37 right .*up; pull: use, from 1\.5 m/);
  assert.match(text, /key +4\.2 m, 45 left/);
  // a secret without a name of its own is a shape like the wall and the floor
  assert.ok(!text.includes('something'), text);
  assert.match(text, /On the screen: "Find the lever" \(top left\)/);
  assert.match(text, /iron rod .* has nothing under it for 1\.3 m, then shapes without a name/);
  // the lamp stands behind the wall, the mimic is a secret, and numbers are no part of the picture
  for (const no of ['lamp', 'mimic', 'asleep', 'uses', 'EVERYTHING']) assert.ok(!text.includes(no), `the player can't know "${no}":\n${text}`);
  assert.match(text, /\nNot known from here: colour, light, surfaces, movement, whether it is too dark to see, what a narrower screen than 16:9 leaves out at the sides, whether it looks right\. For these: orc see\.\nPASS\n$/);
});
test('--all tells the rest, under a head that says so', () => {
  const { text } = orc('--all'), [player, all] = text.split('EVERYTHING');
  assert.ok(all, text);
  for (const no of ['lamp', 'mimic', 'uses']) { assert.ok(!player.includes(no)); assert.ok(all.includes(no), `--all leaves out "${no}"`); }
  assert.match(all, /mimic \(secret\): asleep/);
  const j = asJson('--all');
  assert.ok(j.everything.numbers.mimic && !JSON.stringify({ ...j, everything: 0, lines: 0 }).includes('mimic'));
});
test('an order goes by the thing\'s own words, and what it did is a play that orc play can run', () => {
  const first = orc('walk', '--do', 'pull rusty lever');
  assert.equal(first.code, 0, first.text);
  assert.match(first.text, /the rusty lever was up, and is down now/, 'it waits until the lever rests, and doesn\'t say "sinking"');
  assert.match(first.text, /the screen says "The gate is open"/);
  const file = path.join(room, 'plays/walk.play'), text = fs.readFileSync(file, 'utf8');
  assert.match(text, /^# Written by orc sense.*\nseed 1\n# pull rusty lever\n[^#]*\n# orc sense looked at steps [\d ]+\n/);
  // it goes on from there, and what is taken is gone
  const second = orc('walk', '--do', 'look round', '--do', 'take key');
  assert.equal(second.code, 0, second.text);
  assert.match(second.text, /the key is no longer there/);
  fs.appendFileSync(file, 'expect uses = 2\n');
  const r = spawnSync(process.execPath, [path.join(REPO, 'cli/orc.mjs'), 'play', 'walk'], { cwd: room, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
test('what could not be done ends with 1, and nothing after it is tried', () => {
  for (const [order, why] of [['open lamp', /have not seen "lamp"/], ['push rusty lever', /One can: pull/], ['dance', /known what "dance" means/], ['go nowhere', /not seen "nowhere"/]]) {
    const { code, text } = orc('--do', order, '--do', 'wait 1s');
    assert.equal(code, 1, text);
    assert.match(text, why);
    assert.match(text, /Not tried after that: "wait 1s"/);
  }
  assert.equal(orc('--do', 'expect uses = 9').code, 1);
  // what was held on the way is written, and what didn't come true isn't: the play goes on from there
  assert.equal(orc('stuck', '--do', 'until uses = 9 within 1s hold back look 20 0').code, 1);
  assert.match(fs.readFileSync(path.join(room, 'plays/stuck.play'), 'utf8'), /\nhold back 60 look 20 0\n# orc sense looked at steps [\d ]+\n$/);
  assert.equal(orc('stuck', '--do', 'wait 10').code, 0);
});
test('a door that turns out to be locked was tried, and not opened', () => {
  const { code, text } = orc('door', '--do', 'open cellar door', '--do', 'wait 1s');
  assert.equal(code, 1, text);
  assert.match(text, /NOT DONE, it was tried, and the cellar door is locked now: it needs a key/);
  assert.match(text, /cellar door .*locked; open: needs a key/);
  const again = orc('door', '--do', 'open cellar door');
  assert.equal(again.code, 1);
  assert.match(again.text, /can't "open" the cellar door now: it needs a key/);
});
test('a bell on a gallery is out of reach, however near one stands under it', () => {
  const r = asJson('--do', 'ring bell', '--all');
  assert.equal(r.exit, 1);
  assert.match(r.did[0].note, /out of reach, 4\.6 m up/);
  assert.equal(r.everything.numbers.uses, 0, 'the key was pressed for nothing');
  const bell = r.everything.things.find((t) => t.name === 'bell');
  assert.ok(bell.far < 1.4 && bell.can[0].inReach === false, JSON.stringify(bell));
});
test('what one call has seen, the next one on the same play knows', () => {
  // the well stands behind the player: in sight only for a moment in the middle of the order
  const first = orc('round', '--do', 'look round');
  assert.match(first.text, /seen before: .*well \(9 m, behind you\)/);
  const second = orc('round', '--do', 'go well');
  assert.equal(second.code, 0, second.text);
});
test('every statement is there as data, for one moment and without a word printed', async () => {
  const s = new Session(room, module, { seed: 1 }), d = await moment(s), lever = d.inSight.find((t) => t.name === 'rusty lever');
  assert.deepEqual(Object.keys(d).toSorted(), ['before', 'game', 'heard', 'inSight', 'keys', 'known', 'mouse', 'notSure', 'odd', 'screen', 'seconds', 'shapes', 'small', 'state', 'step', 'unknown', 'you']);
  assert.deepEqual(Object.keys(lever).toSorted(), ['at', 'behind', 'can', 'far', 'hidden', 'hiddenSure', 'many', 'name', 'runsOut', 'share', 'shareSure', 'state', 'turn', 'underPanel', 'up']);
  assert.deepEqual([lever.at, lever.far, lever.turn, lever.state, lever.can], [[3, 0, -4], 5, 37, 'up', [{ verb: 'pull', action: 'use', reach: 1.5, inReach: false }]]);
  assert.deepEqual(d.odd.map(({ what, name, gap, over, sure }) => ({ what, name, gap, over, sure })), [{ what: 'nothing under it', name: 'iron rod', gap: 1.3, over: 'shapes without a name', sure: true }, { what: 'nothing under it', name: 'bell', gap: 4.6, over: 'shapes without a name', sure: true }]);
  // CONTRACT.md lists them
  const contract = fs.readFileSync(path.join(REPO, 'cli/CONTRACT.md'), 'utf8').split('## What `orc sense` says')[1].split('\n## ')[0];
  for (const k of [...Object.keys(d), ...Object.keys(lever), 'verb', 'action', 'reach', 'inReach', 'near', 'lacks', 'meant: true']) assert.ok(contract.includes(`\`${k}\``), `CONTRACT.md doesn't name ${k}`);
});
test('the game\'s own word about near and meant counts, and none of it means that it isn\'t known', async () => {
  const fresh = async (say) => { const s = new Session(room, module, { seed: 1 }), own = s.g.senses.bind(s.g); s.g.senses = () => { const t = own(); for (const x of t.things) say(x); return t; }; await s.look(); return s; };
  const meant = await fresh((x) => { if (x.name === 'key') x.meant = true; });
  assert.equal((await moment(meant)).inSight.find((t) => t.name === 'key').meant, true);
  const a = await act(meant, 'pull rusty lever');
  assert.match(a.missed, /the key would take "key" instead, so it wasn't pressed/);
  assert.equal(meant.g.numbers().uses, 0);
  // near without a step made, though it is 5 m away
  const near = await fresh((x) => { for (const c of x.can) c.near = true; if (x.name === 'rusty lever') x.meant = true; });
  await act(near, 'pull rusty lever');
  assert.equal(near.g.numbers()['hero.z'], 0);
  assert.equal(near.g.numbers().uses, 1);
  // It walks there and looks at it, and still the game says no: the reason, and no key pressed. The data has both, what is measured and what is said.
  const never = await fresh((x) => { for (const c of x.can) c.near = false; }), c = await act(never, 'pull rusty lever'), d = await moment(never);
  assert.equal(c.missed, 'it is in reach, but not looked at, something is in between, or a menu is open, so the key wasn\'t pressed');
  assert.equal(never.g.numbers().uses, 0);
  assert.deepEqual(d.inSight.find((t) => t.name === 'rusty lever').can, [{ verb: 'pull', action: 'use', reach: 1.5, inReach: true, near: false }]);
  assert.match(inWords(d).join('\n'), /pull: use, in reach, but not looked at, something is in between, or a menu is open/);
  const nothing = await fresh((x) => { for (const c of x.can) c.near = true; });
  assert.match((await act(nothing, 'pull rusty lever')).missed, /the game doesn't mean it, so the key wasn't pressed/);
  assert.equal(nothing.g.numbers().uses, 0);
  // somebody stands in the door's way: it was tried, and isn't done
  const held = await fresh((x) => { if (x.state === 'locked') { x.state = 'blocked'; x.can[0].lacks = ''; } });
  assert.equal((await act(held, 'open cellar door')).missed, 'it was tried, and the cellar door is blocked now');
  assert.equal(held.g.numbers().uses, 1);
});
test('near is asked after the turn: that nobody looked at it yet sends nobody nearer', async () => {
  // as a kit.Focus says it: in reach and before the player, and the first such thing is meant
  const s = new Session(room, module, { seed: 1 }), own = s.g.senses.bind(s.g);
  s.g.senses = () => {
    const t = own(), { ahead } = s.g.camera(), before = (x) => { const d = [x.at[0] - t.me[0], x.at[2] - t.me[2]], far = Math.hypot(...d); return (d[0] * ahead[0] + d[1] * ahead[2]) / far / Math.hypot(ahead[0], ahead[2]) > 0.9 ? far : Infinity; };
    for (const x of t.things) for (const c of x.can) { c.near = before(x) <= c.reach; if (c.near && !t.things.some((o) => o.meant)) x.meant = true; }
    return t;
  };
  const far = () => { const n = s.g.numbers(); return Math.hypot(3 - n['hero.x'], -4 - n['hero.z']); };
  await s.look();
  assert.equal((await act(s, 'go rusty lever')).missed, null);
  await s.line('wait 30 look 180 0');
  const stood = far(), r = await act(s, 'pull rusty lever');
  assert.equal(r.missed, null);
  assert.match(r.note, /was up, and is down now/);
  assert.equal(s.g.numbers().uses, 1);
  assert.ok(Math.abs(far() - stood) < 0.01, `it went from ${stood} m to ${far()} m, though it stood near enough`);
});
test('a leaf that has its origin at the hinge is the door, and a barn round the door is not', async () => {
  const look = async (change) => {
    const s = new Session(room, module, { seed: 1 }), placed = s.reader.placed.bind(s.reader);
    s.reader.placed = (nameOf) => placed(nameOf).map((x) => (Math.hypot(x.from[0] + 4.5, x.from[2] + 6.4) < 0.01 ? { ...x, from: [x.from[0] - 0.5, -1.6, x.from[2]], ...change(x.rows) } : x));
    return (await moment(s)).inSight.map((t) => t.name);
  };
  const leaf = await look(() => ({ name: 'oak_leaf.glb' }));
  assert.ok(leaf.includes('cellar door') && !leaf.includes('oak leaf'), leaf.join());
  const barn = await look((r) => ({ name: 'barn.glb', rows: [3, 0, 0, r[3], 0, 6, 0, 1.4, 0, 0, 0.2, r[11]] }));
  assert.ok(barn.includes('barn') && !barn.includes('cellar door'), barn.join());
});
test('leaves are no wall: what stands behind them is told as not sure', async () => {
  // a bush of leaves before the key, made of the first box there is: `wide` hides half of it or all
  let wide = 0.2;
  const s = new Session(room, module, { seed: 1 }), placed = s.reader.placed.bind(s.reader);
  s.reader.placed = (nameOf) => { const all = placed(nameOf), rows = [wide, 0, 0, -2.2, 0, 1.4, 0, -0.8, 0, 0, 0.1, -2.2]; return wide ? [...all, { ...all[0], name: 'bush.glb', rows, from: [-2.2, -0.8, -2.2], draw: { ...all[0].draw, loose: true } }] : all; };
  const half = await moment(s), key = half.inSight.find((t) => t.name === 'key');
  assert.equal(half.inSight.find((t) => t.name === 'bush').shareSure, false);
  assert.ok(key.hidden > 0.25 && key.hiddenSure === false && key.behind[0] === 'bush', JSON.stringify(key));
  assert.match(inWords(half).join('\n'), /key .*at most \d+ % of it behind bush, not sure/);
  wide = 3;
  await s.line('wait 1');
  const all = await moment(s), before = all.before.find((t) => t.name === 'key');
  assert.equal(before?.perhaps, true, JSON.stringify(all.before));
  assert.match(inWords(all).join('\n'), /key \(4\.2 m, 45 left; not sure, it may show through leaves/);
});
test('when hardly any light comes from sun and sky, it names what no lamp reaches', async () => {
  const night = { sun: [0, 1, 0], sunColor: '000000FF', sky: '05080CFF', horizon: '05080CFF', shade: 0.05, exposure: 1, painted: false }, lamp = { at: [0, 2, 0], reach: 4, selected: true };
  const things = [{ name: 'chest', at: [2, 0, 0], high: 1 }, { name: 'well', at: [9, 0, 0], high: 1 }];
  assert.match(darkness(night, [lamp], things), /no lamp reaches well$/);
  assert.match(darkness(night, [{ ...lamp, selected: false }], things), /no lamp reaches chest, well$/);
  assert.equal(darkness(night, [{ ...lamp, reach: 20 }], things), null);
  for (const day of [{ sunColor: 'FFEED2FF' }, { shade: 0.45 }, { painted: true }, { exposure: 40 }]) assert.equal(darkness({ ...night, ...day }, [], things), null);
  assert.equal(darkness(undefined, [], things), null);
  // the room lies in the sun
  const d = await moment(new Session(room, module, { seed: 1 }));
  assert.ok(!d.notSure.some((x) => x.includes('hardly any light')), d.notSure.join());
});
test('a play that somebody wrote is never changed', () => {
  const file = path.join(room, 'plays/mine.play');
  fs.writeFileSync(file, 'seed 1\nwait 10\n');
  const { code, text } = orc('mine', '--do', 'wait 1s');
  assert.notEqual(code, 0);
  assert.match(text, /was not written by orc sense/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'seed 1\nwait 10\n');
  assert.equal(orc('mine', '--do', 'wait 1s', '--write', 'plays/longer.play').code, 0);
  assert.match(fs.readFileSync(path.join(room, 'plays/longer.play'), 'utf8'), /wait 10\nwait 1s\n# orc sense looked at steps 10 70\n$/);
});
test('--try says what each key does, and takes it back', () => {
  const { code, text } = orc('--try');
  assert.equal(code, 0, text);
  assert.match(text, /ahead +moves [\d.]+ m, 0 degrees from ahead/);
  assert.match(text, /use +nothing that one would notice/);
  assert.ok(!/uses/.test(text), 'a number of the game is told only with --all');
  assert.match(orc('--try', '--all').text, /use +uses 0 -> 1/);
});
test('--find and --map know only what was seen', () => {
  assert.match(orc('--find', 'lever').text, /Every "lever" seen so far: 1/);
  assert.match(orc('--find', 'lev').text, /Every "lev" seen so far: 0/);
  assert.match(orc('--find', 'lamp').text, /Every "lamp" seen so far: 0/);
  const { text } = orc('--map');
  assert.match(text, /@ you/);
  assert.ok(!/lamp|mimic/.test(text));
});

test('to ask changes nothing: numbers and drawing commands stay the same to the bit', () => {
  const games = [0, 1].map(() => new Game(module, { seed: 1 }));
  const drawn = games.map((g) => { let all = Buffer.alloc(0); g.flush = (s) => { all = Buffer.concat([all, s]); }; return () => { const s = Buffer.concat([all, g.draw(320, 180, 1)]); all = Buffer.alloc(0); return s; }; });
  for (let n = 0; n < 120; n++) {
    for (const g of games) g.step({ held: n % 3 ? 1 : 4, look: [0.01, 0], point: [0, 0], wheel: 0 });
    games[1].senses();
    if (n % 30 === 0) { const [a, b] = drawn.map((d) => d()); assert.ok(a.equals(b), `other drawing commands after ${n} steps`); }
  }
  assert.equal(games[0].numbersText(), games[1].numbersText());
});
test('a game that doesn\'t build, and a play that can\'t be read, end with the same last line', () => {
  fs.writeFileSync(path.join(room, 'plays/bad.play'), 'seed 1\njump high\n');
  const { code, text } = orc('bad'), j = asJson('bad');
  assert.equal(code, 1);
  assert.match(text, /Not known from here: colour/);
  assert.match(j.unknown, /orc see/);
});
test('wrong words from a game are told, and never passed on', () => {
  const g = Object.create(Game.prototype), says = (v) => { g.i = { has: () => true, text: () => (typeof v === 'string' ? v : JSON.stringify(v)) }; g.about = { actions: [{ name: 'use' }] }; return () => g.senses(); };
  const thing = { name: 'door', at: [0, 0, 0], high: 2, state: '', secret: false, can: [] };
  assert.deepEqual(says({ things: [thing] })(), { things: [thing] });
  assert.throws(says('{'), /not JSON/);
  assert.throws(says({ wrong: 'two things are called "door"', things: [] }), /two things are called/);
  assert.throws(says({ things: [thing, { ...thing }] }), /two things are called "door"/);
  assert.throws(says({ things: [{ ...thing, name: 'door\nPASS' }] }), /control sign or a line end/);
  // a secret isn't named, not even where something is wrong with it
  for (const all of [[thing, { ...thing, secret: true }], [{ ...thing, secret: true, can: [{ verb: 'bite', action: 7, reach: 1, lacks: '' }] }]]) assert.throws(says({ things: all }), (e) => /secret thing/.test(e.message) && !/door|bite/.test(e.message));
  assert.deepEqual(says({ things: [{ ...thing, meant: true, can: [{ verb: 'open', action: 0, reach: 1, lacks: '', near: false }] }] })().things[0].can[0].near, false);
  for (const bad of [{}, { things: [{ ...thing, meant: 'yes' }] }, { things: [{ ...thing, meant: true }, { ...thing, name: 'gate', meant: true }] }, { things: [{ ...thing, at: [0, 0] }] }, { things: [{ ...thing, secret: 1 }] }, { me: [0, 0], things: [] }]) assert.throws(says(bad), /form of the contract/);
  assert.throws(says({ things: [{ ...thing, can: [{ verb: 'open', action: 7, reach: 1, lacks: '' }] }] }), /is action 7, and the game has 1/);
});
test('a file\'s name becomes a word', () => {
  for (const [file, word] of [['birch_a_far.glb', 'birch'], ['birch_b.glb', 'birch'], ['props/old_well.glb', 'old well'], ['crate_02.glb', 'crate'], ['a.glb', 'a'], ['gate 1', 'gate 1'], ['gate_2', 'gate 2'], ['iron_rod', 'iron rod']]) assert.equal(plainName(file), word);
});
