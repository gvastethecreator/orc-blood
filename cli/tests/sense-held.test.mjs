// Who holds what in scenes where that is known beforehand, drawn by the engine itself. Needs what `orc doctor --install` brings, but no browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { throwAway } from '../lib/cache.mjs';
import { build } from '../lib/project.mjs';
import { Session, gather, inWords, calledHere, limbOf } from '../lib/sensing.mjs';
import { kitGame } from './kit-game.mjs';

const REPO = path.join(import.meta.dirname, '../..'), at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-held-'));
after(() => throwAway(at));
const GAME = `/// Who holds what, known beforehand at every step: a scene for each seed.
namespace game

const SWORD: u32 = 0
const LANTERN: u32 = 1
const CRATE: u32 = 2
const TABLE: kit.Vec3 = kit.Vec3 { x: -1.9, y: 0.8, z: 0.75 }
const OTHER: kit.Vec3 = kit.Vec3 { x: 3.0, y: 0.8, z: 0.75 }

pub struct Play {
    seed: u64
    t: u32 = 0
    ann: kit.Actor
    bob: kit.Actor
    h: kit.Heap
    arms: Vec<kit.LostLimb> = []
}
fn way(t: u32, from: u32, to: u32, a: f32, b: f32) -> f32 { let k = ((t.to_f32() - from.to_f32()) / (to - from).to_f32()).clamp(0.0, 1.0) ; a + (b - a) * k }
/// Where Ann is along the room.
fn goes(t: u32) -> f32 { if t < 180 { way(t, 60, 120, -3.0, -1.9) } else if t < 540 { way(t, 180, 480, -1.9, 3.0) } else { way(t, 540, 720, 3.0, 0.0) } }
fn walks(t: u32) -> bool { (t >= 60 && t < 120) || (t >= 180 && t < 480) || (t >= 540 && t < 720) }
/// The lift, and a cart on it that turns.
fn lift(t: u32) -> f32 { 0.5 - 0.5 * (t.to_f32() * 0.01).cos() }

impl kit.Game for Play {
    fn about() -> kit.About { kit.about("Hands").action("go", ["KeyW"]).model("sword.glb").model("lantern.glb").model("crate.glb") }
    fn figures() -> Vec<str> { ["ann.glb", "bob.glb"] }
    fn severs() -> bool { true }
    fn meshes(_level: u32) -> Vec<kit.Mesh> { [] }
    fn start(seed: u64, _detail: u32) -> Self {
        let two = seed == 2
        Play { seed, h: kit.heap(8), ann: kit.actor("ann.glb", 1.8, kit.vec3(-3.0, 0.0, 0.0)), bob: kit.actor(if two { "ann.glb" } else { "bob.glb" }, 1.8, kit.vec3(0.5, 0.0, -0.6)) }
    }
    fn step(mut g: Self, _i: kit.Input, mut _s: kit.Sound) {
        g.t += 1
        let t = g.t
        if g.seed >= 4 { g.ann.play("Walk") ; g.ann.step(kit.Vec3 {}, kit.vec3(1.0, 0.0, 0.0)) }
        // from 10 on Ann loses the arm with the sword at 100. In 11 and 12 the light goes out at 250, and in 12 the arm is taken away then
        if g.seed >= 10 {
            if t == 100 && g.ann.sever(mut g.h, "shoulder.R", kit.vec3(0.3, 1.1, 0.0), kit.vec3(0.16, 0.7, 0.16), kit.vec3(0.3, 0.0, 1.5)) is .Some(arm) { g.arms.push(arm) }
            if t == 251 && g.seed == 12 { g.arms.clear() }
            g.h.step()
        }
        if g.seed == 1 {
            g.ann.play(if walks(t) { "Walk" } else if t >= 120 && t < 180 { "Wave" } else { "Stand" })
            g.ann.step(kit.vec3(goes(t), 0.0, 0.0), if t >= 540 { kit.vec3(-1.0, 0.0, 0.0) } else { kit.vec3(1.0, 0.0, 0.0) })
            g.bob.play("Wave")
            g.bob.step(kit.vec3(0.5, 0.0, -0.6), kit.vec3(0.0, 0.0, 1.0))
        }
        if g.seed == 2 {
            // in step with each other, 0.5 m apart
            let x = (t.to_f32() * 0.01).sin() * 1.5
            let to = kit.vec3(if (t.to_f32() * 0.01).cos() > 0.0 { 1.0 } else { -1.0 }, 0.0, 0.0)
            g.ann.play("Walk") ; g.ann.step(kit.vec3(x, 0.0, 0.0), to)
            g.bob.play("Walk") ; g.bob.step(kit.vec3(x, 0.0, -0.5), to)
        }
        if g.seed == 3 {
            let a = t.to_f32() * 0.01
            g.ann.play("Stand") ; g.ann.step(kit.vec3(0.0, lift(t) + 0.1, 0.0), kit.vec3(a.sin(), 0.0, a.cos()))
            g.bob.play("Wave") ; g.bob.step(kit.vec3(a.cos() * 0.9, lift(t) + 0.1, -a.sin() * 0.9), kit.vec3(a.sin(), 0.0, a.cos()))
        }
    }
    fn numbers(g: Self, mut n: kit.Numbers) { n.count("step", g.t.to_i64()) }
    fn auto(_g: Self) -> Option<kit.Moves> { .None }
    fn state(_g: Self) -> kit.State { .Playing }
    fn draw(g: Self, mut p: kit.Picture) {
        let t = g.t
        p.camera = kit.camera(kit.vec3(0.0, 2.2, 6.5), kit.vec3(0.0, 0.9, 0.0), 50.0)
        p.sun = kit.vec3(0.4, 0.8, 0.6)
        // in 4 and 5 the light goes out, in 6 and 7 it stays, in 8 and 9 one looks from far away; in 5, 7 and 9 the sword on the table is taken away then
        if (g.seed == 8 || g.seed == 9) && t > 100 { p.camera = kit.camera(kit.vec3(0.0, 4.0, 22.0), kit.vec3(0.0, 0.9, 0.0), 50.0) }
        if ((g.seed == 4 || g.seed == 5) && t > 100) || (g.seed > 10 && t > 250) { p.sun_color = kit.rgb(0) ; p.sky = kit.rgb(0) ; p.horizon = kit.rgb(0) ; p.shade = 0.0 }
        p.add(kit.Thing { shape: .Box, at: kit.vec3(0.0, -0.5, 0.0), size: kit.vec3(14.0, 1.0, 10.0), color: kit.rgb(0x9AA58C) })
        let sword = kit.Thing { shape: .Model(SWORD), at: kit.Vec3 {}, size: kit.vec3(0.7, 2.5, 0.7), turn: kit.turn_about(kit.vec3(1.0, 0.0, 0.0), kit.degrees(90.0)) }
        let lying = kit.Thing { turn: kit.turn_about(kit.vec3(0.0, 0.0, 1.0), kit.degrees(90.0)), ..sword }
        let lantern = kit.Thing { shape: .Model(LANTERN), at: kit.vec3(0.0, -0.45, 0.0), size: kit.vec3(0.18, 0.18, 0.18) }
        let crate = kit.Thing { shape: .Model(CRATE), at: kit.Vec3 {}, size: kit.vec3(0.5, 0.5, 0.5) }
        if g.seed == 1 {
            for at in [TABLE, OTHER] { p.add(kit.Thing { shape: .Box, at: at.minus(kit.vec3(0.0, 0.44, 0.0)), size: kit.vec3(1.0, 0.72, 0.5), color: kit.rgb(0x7A5A3C) }) }
            p.actor(g.ann) ; p.actor(g.bob)
            if t >= 150 && t < 510 { p.held(g.ann, "hand.R", sword) } else { p.add(kit.Thing { at: if t < 150 { TABLE } else { OTHER }, ..lying }) }
            p.hangs(g.ann, "hand.L", lantern)
            // it stands between Bob's feet and Ann's way
            p.add(kit.Thing { at: kit.vec3(0.5, 0.13, -0.3), ..crate })
        }
        if g.seed == 2 {
            p.actor(g.ann) ; p.actor(g.bob)
            p.held(if t < 300 { g.ann } else { g.bob }, "hand.R", sword)
            p.hangs(g.bob, "hand.L", lantern)
        }
        if g.seed == 3 {
            // all of it rides: the deck, a crate at a foot, a lantern on the deck, and one on a pole under a hand that waves
            let a = t.to_f32() * 0.01
            let all = kit.turn_about(kit.UP, a)
            let at = kit.vec3(0.0, lift(t), 0.0)
            p.add(kit.Thing { shape: .Box, at, size: kit.vec3(3.0, 0.2, 3.0), turn: all, color: kit.rgb(0x55606A) })
            p.actor(g.ann) ; p.actor(g.bob)
            p.add(kit.Thing { at: at.plus(all.apply(kit.vec3(0.3, 0.23, 0.1))), turn: all, ..crate })
            p.add(kit.Thing { at: at.plus(all.apply(kit.vec3(-0.35, 0.17, 0.1))), turn: all, ..lantern })
            p.add(kit.Thing { at: at.plus(all.apply(kit.vec3(1.2, 1.0, 0.2))), turn: all, ..lantern })
        }
        if g.seed >= 4 {
            p.actor(g.ann)
            p.held(g.ann, "hand.R", sword)
            if g.seed >= 10 { p.hangs(g.ann, "hand.L", lantern) ; for arm in g.arms { p.limb(arm, g.h) } ; p.add(kit.Thing { at: kit.vec3(0.1, 0.35, 0.7), size: kit.vec3(1.4, 1.4, 1.4), ..crate }) }
            p.add(kit.Thing { shape: .Box, at: OTHER.minus(kit.vec3(0.0, 0.44, 0.0)), size: kit.vec3(1.0, 0.72, 0.5), color: kit.rgb(0x7A5A3C) })
            if t < 110 || g.seed % 2 == 0 || g.seed >= 10 { p.add(kit.Thing { at: OTHER, ..lying }) }
        }
        // a ring under Ann's feet and a mark over their head go with them
        {
            let at = if g.seed == 1 { kit.vec3(goes(t), 0.0, 0.0) } else if g.seed == 2 { kit.vec3((t.to_f32() * 0.01).sin() * 1.5, 0.0, 0.0) } else { kit.vec3(0.0, lift(t) + 0.1, 0.0) }
            p.add(kit.Thing { shape: .Cylinder, at: at.plus(kit.vec3(0.0, 0.01, 0.0)), size: kit.vec3(0.9, 0.01, 0.9), color: kit.rgb(0xFFD060) })
            p.add(kit.Thing { shape: .Ball, at: at.plus(kit.vec3(0.0, 2.1, 0.0)), size: kit.vec3(0.15, 0.15, 0.15), color: kit.rgb(0xFFD060) })
        }
    }
}
`;

let folder, module;
before(async () => {
  folder = kitGame(at, 'hands', (_, g) => {
    for (const f of fs.readdirSync(path.join(g, 'game'))) if (!['package.blood', 'web.blood'].includes(f)) fs.rmSync(path.join(g, 'game', f), { recursive: true });
    fs.writeFileSync(path.join(g, 'game/game.blood'), GAME);
    fs.mkdirSync(path.join(g, 'assets'), { recursive: true });
    for (const name of ['ann', 'bob']) fs.copyFileSync(path.join(REPO, 'figure/files/strider.glb'), path.join(g, `assets/${name}.glb`));
    for (const [name, from] of [['sword', 'sleeve'], ['lantern', 'brazier'], ['crate', 'boot']]) fs.copyFileSync(path.join(REPO, `starters/arena/assets/${from}.glb`), path.join(g, `assets/${name}.glb`));
  });
  const built = await build(folder);
  assert.deepEqual(built.problems, []);
  ({ module } = built);
});
/** Plays a scene and looks every `every` steps: [step, name of the thing, who is said to hold it, the session], what nobody holds too. */
async function seen(seed, every, last, told, says) {
  const s = new Session(folder, module, { seed }), its = s.g.senses.bind(s.g);
  if (says) s.g.senses = () => ({ ...its(), things: says(s.g.steps) });
  await s.settle();
  await s.look();
  while (s.g.steps < last) {
    await s.step({ held: 0, look: [0, 0], point: [0, 0], wheel: 0 });
    if (s.g.steps % every) continue;
    await s.look(true);
    for (const g of s.view.groups) told(s.g.steps, g, s);
  }
  return s;
}

test('somebody picks a sword up, carries it past another one and puts it down', async () => {
  const held = { sword: [], lantern: [] };
  let inSight = 0;
  await seen(1, 30, 690, (step, g, s) => {
    if (!g.by) return;
    assert.ok(g.name === 'lantern' || (g.name === 'sword' && step >= 150 && step < 510), `${g.name} is held at ${step}`);
    assert.equal(g.by.name, 'ann', `${g.name} at ${step}`);
    held[g.name].push(step);
    if (g.name !== 'sword' || !s.view.now.includes(g)) return;
    inSight++;
    // one sees the table where it lay, and that it lies there no longer
    assert.deepEqual([...s.seen.values()].filter((o) => o.name === 'sword' && o.step !== step), [], `${step}`);
    assert.match(inWords(gather(s)).join('\n'), /\n {2}sword .*held or worn by ann/);
  });
  assert.ok(inSight >= 8, `${inSight}`);
  // two looks at most until both are known, from then on at each
  assert.ok(held.sword[0] <= 210 && held.sword.length === (480 - held.sword[0]) / 30 + 1, `${held.sword}`);
  assert.ok(held.lantern[0] <= 120 && held.lantern.length === (690 - held.lantern[0]) / 30 + 1, `${held.lantern}`);
});
test('of two who walk in step close together each holds what is theirs, and a sword that goes over goes over', async () => {
  const held = { sword: [], lantern: [] };
  await seen(2, 30, 480, (step, g) => {
    if (!g.by) return;
    // both are ann.glb: one walks at z 0, the other 0.5 m behind
    const behind = g.by.at[2] < -0.25;
    assert.equal(behind, g.name === 'lantern' || step >= 300, `${g.name} at ${step}`);
    held[g.name].push(step);
  });
  for (const [name, steps] of Object.entries(held)) assert.ok(steps[0] <= 90 && steps.length === (480 - steps[0]) / 30 + 1, `${name} ${steps}`);
});
test('on a lift that turns nobody holds the crate at their foot or the lantern under their hand', async () => {
  let many = 0;
  await seen(3, 30, 480, (step, g) => { many += /^(crate|lantern)$/.test(g.name); assert.equal(g.by, undefined, `${g.name} at ${step}`); });
  assert.ok(many > 30, `${many}`);
});
test('a sword that is taken away in the dark or far off is told like one that still lies there, and in the light it is gone', async () => {
  const told = {};
  for (const seed of [4, 5, 6, 7, 8, 9]) {
    told[seed] = [];
    const s = await seen(seed, 30, 240, (step, g, s) => { if (told[seed].at(-1)?.[0] !== step) told[seed].push([step, [...s.seen.values()].filter((o) => o.name === 'sword' && !o.by).map((o) => o.step), gather(s), s.view.groups.filter((t) => t.stands === 'dark').length]); });
    assert.ok(s.borne.has('sword'), `${seed}: the one in the hand was seen`);
  }
  const places = (seed, from) => told[seed].filter(([step]) => step >= from).map(([, all]) => all.length);
  // the picture is dark, and it was seen before that
  assert.deepEqual(places(4, 0).slice(0, 3), [1, 1, 1]);
  // also where a nearer sword is the one that `before` names
  const named = (seed) => told[seed].filter(([step]) => step >= 120).map((x) => x.slice(0, 3));
  assert.deepEqual(named(5), named(4));
  assert.deepEqual(named(9), named(8));
  assert.ok(told[4].at(-1)[3] > told[5].at(-1)[3], 'it lies there in the dark, and is gone in the other');
  assert.ok(named(4).every(([, , { before }]) => before.some((b) => b.name === 'sword')), JSON.stringify(named(4)));
  assert.ok(places(4, 120).every((n) => n === 1), 'and the old place stays');
  assert.ok(places(6, 120).every((n) => n === 1) && places(7, 120).every((n) => n === 0), `${places(6, 120)} ${places(7, 120)}`);
});
test('an arm that came off is a thing of its own on the ground, and the sword in its hand is held no longer', async () => {
  let arms = 0;
  await seen(10, 30, 390, (step, g, s) => {
    if (g.name === 'sword' && step > 100) assert.equal(g.by, undefined, `the sword at ${step}`);
    if (g.name === 'lantern' && step > 120) assert.equal(g.by?.name, 'ann', `the lantern at ${step}`);
    if (g.name === 'ann') assert.ok(s.view.groups.filter((x) => x.name === 'ann').length === 1, `${step}`);
    if (step < 240 || g.name !== 'arm of ann') return;
    arms += 1;
    const row = gather(s).inSight.find((r) => r.name === 'arm of ann');
    assert.ok(row && row.many === 1 && row.lies === 'on the ground', JSON.stringify(row));
    // it flew towards the camera from the shoulder, and Ann stands where they stood
    assert.ok(Math.hypot(row.at[0], row.at[2]) < 2 && row.at[2] > 0.5 && row.at[1] < 0.3 && row.far > 2, JSON.stringify(row));
    assert.match(inWords(gather(s)).join('\n'), /\n {2}arm of ann .*on the ground/);
  });
  assert.equal(arms, 6);
});
test('in the dark an arm on the ground is told like one that was taken away', async () => {
  const told = {};
  for (const seed of [11, 12]) {
    told[seed] = [];
    const s = await seen(seed, 30, 390, (step, g, s) => { if (step > 250 && told[seed].at(-1)?.[0] !== step) told[seed].push([step, gather(s), inWords(gather(s))]); });
    assert.ok([...s.seen.values()].some((o) => o.name === 'arm of ann'), `${seed}: it was seen in the light`);
  }
  assert.equal(told[11].length, 5);
  assert.deepEqual(told[12], told[11]);
});
test('a limb is called by the joint it hung on, in the words of several programs', () => {
  const names = { 'shoulder.R': 'arm', 'mixamorig:LeftArm': 'arm', 'mixamorig:LeftForeArm': 'arm', LeftHand: 'hand', 'DEF-thigh.L': 'leg', 'hip.L': 'leg', RightFoot: 'foot', Head: 'head', neck: 'head', 'tail.tip': 'part', tail: 'tail', 'wing.L': 'wing', 'Bone.012': 'part', '': 'part', upperarm_l: 'arm', 'Bip01 L UpperArm': 'arm', RArm: 'arm', LeftUpLeg: 'leg', toe_end: 'foot', armor_plate: 'part', whip: 'whip', handle: 'handle', shipwheel: 'shipwheel' };
  for (const [joint, name] of Object.entries(names)) assert.equal(limbOf(joint), name, joint);
});
/** Ann as the game itself may speak of them: at 0, but for the start. */
const ann = (step, name, secret = false) => ({ name, at: [step ? 0 : -3, 0, 0], high: 1.8, state: '', secret, can: [] });
test('the arm of a secret is a shape without a name, from the first look to the last', async () => {
  let arms = 0;
  // from 300 on the game says nothing of it any more
  const s = await seen(10, 30, 390, (step, g, s) => {
    if (step < 120 || g.parts[0].limb === undefined) return;
    arms += 1;
    assert.equal(g.name, 'model', `${step}`);
    for (const k of g.ks) assert.equal(calledHere(s, k), 'shapes without a name', `${step}`);
    const all = gather(s);
    if (step < 300) assert.doesNotMatch(`${JSON.stringify(all)} ${inWords(all).join(' ')}`, /\bann\b|trap/, `${step}`);
    assert.doesNotMatch(JSON.stringify(all), /\barm\b/, `${step}`);
    if (step >= 240) assert.ok(all.inSight.find((r) => r.name === 'crate')?.behind.includes('shapes without a name'), inWords(all).join('\n'));
  }, (step) => (step < 300 ? [ann(step, 'trap', true)] : []));
  assert.equal(arms, 10);
  assert.ok([...s.seen.values()].every((o) => !/^(arm|part) of/.test(o.name)));
});
test('an arm goes by the name that the game gives to whoever lost it', async () => {
  const names = async (says) => { const out = []; const s = await seen(10, 30, 390, (step, g, s) => { if (step >= 240 && g.limb !== undefined) out.push(g.name); }, says); return [[...new Set(out)], [...s.seen.values()].map((o) => o.name).filter((n) => / of /.test(n))]; };
  assert.deepEqual(await names((step) => [ann(step, 'old man')]), [['arm of old man'], ['arm of old man']]);
  // the file's own name only where the game gives this one none
  assert.deepEqual(await names((step) => [{ ...ann(step, 'lever'), at: [30, 0, 0] }]), [['arm of ann'], ['arm of ann']]);
  // and before anybody with that file was made out
  assert.equal(new Session(folder, module, { seed: 10 }).limbName({ limb: 'arm', file: 'ann.glb' }), 'arm of somebody');
  // two with one file: whose it is nobody knows, and what was seen before is no second arm
  assert.deepEqual(await names((step) => [ann(step, step < 300 ? 'old man' : 'guard')]), [['arm of old man', 'arm of somebody'], ['arm of somebody']]);
});
