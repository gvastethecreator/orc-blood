import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { flatten, measure, numbers, readGlb } from '../lib/glb.mjs';
import { assemble } from '../lib/new.mjs';
import { judgeClang, runBlood } from '../lib/tools.mjs';
import { game } from './kit.mjs';

const clang = judgeClang(), skip = !clang.ok && `needs ${clang.need}`;

test('the cat has a coat, four moving paws and a tail', { skip }, async (t) => {
  const cat = fs.readFileSync(new URL('../../carve/example/models/cat.blood', import.meta.url), 'utf8');
  assert.doesNotMatch(cat, /fn (bones|names|pose|clips)\(/);
  const g = game(({ write }) => write('models/cat.blood', cat));
  t.after(() => g.end());
  const { code, json } = await g.orc('make', 'cat', '--draft', '--json');
  assert.equal(code, 0, JSON.stringify(json.problems));
  const file = readGlb(g.read('assets/cat.glb'));
  assert.equal(measure(file).facts.openEdges, 0);
  const coat = file.json.materials[0];
  assert.ok(coat.normalTexture && coat.pbrMetallicRoughness.baseColorTexture);
  assert.deepEqual(json.speeds, { Walk: 0.53, Trot: 1.16 });
  for (const clip of ['Walk', 'Trot', 'Pounce']) {
    for (const joint of ['tail.1', 'front.L.blade', 'front.R.blade', 'front.L.foot', 'front.R.foot', 'hind.L.foot', 'hind.R.foot']) {
      assert.ok(json.moves[clip].includes(joint), clip + ' ' + joint);
    }
  }

  // Read the hips from the finished file. A sit is deeper than a crouch, and the pounce starts low.
  const { json: doc } = file;
  const track = (name, joint, path) => {
    const clip = doc.animations.find((a) => a.name === name);
    const channel = clip.channels.find(({ target: t }) => t.path === path && doc.nodes[t.node].name === joint);
    return channel && numbers(file, clip.samplers[channel.sampler].output, joint).out;
  };
  const heights = (name) => track(name, 'hips', 'translation').filter((_, i) => i % 3 === 1);
  const sit = heights('Sit'), low = heights('Crouch'), leap = heights('Pounce');
  assert.ok(Math.min(...sit) < Math.min(...low) - 0.03);
  assert.ok(Math.min(...low) < low[0] - 0.05);
  assert.ok(Math.abs(low.at(-1) - leap[0]) < 0.001);
  const top = leap.indexOf(Math.max(...leap));
  assert.ok(leap[top] > low[0] + 0.17);
  assert.ok(Math.min(...leap.slice(0, top)) < low[0] - 0.05);
  assert.ok(Math.min(...leap.slice(top)) < low[0] - 0.05);

  // Follow a point up the chain through the turn and shift of the hips.
  function place(clip, joint, frame, point = [0, 0, 0]) {
    let j = doc.nodes.findIndex((n) => n.name === joint);
    while (j >= 0) {
      const { name, translation } = doc.nodes[j];
      const [x, y, z, w] = track(clip, name, 'rotation')?.slice(4 * frame) ?? [0, 0, 0, 1];
      const [a, b, c] = point;
      const u = 2 * (y * c - z * b), v = 2 * (z * a - x * c), r = 2 * (x * b - y * a);
      const offset = track(clip, name, 'translation')?.slice(3 * frame) ?? translation;
      point = [a + w * u + y * r - z * v, b + w * v + z * u - x * r, c + w * r + x * v - y * u].map((n, k) => n + offset[k]);
      if (name === 'hips') return point;
      j = doc.nodes.findIndex((n) => n.children?.includes(j));
    }
    assert.fail(joint);
  }
  // The tail tip comes down last. Leave room for the fur as the hips settle.
  for (let frame = 20; frame <= 66; frame++) {
    const tip = place('Sit', 'tail.9', frame, [-0.012, 0.031, -0.050]);
    assert.ok(tip[1] > -0.001, 'tail below the floor at ' + frame);
  }
  // Beside the right hind paw the tail lies low and curls forward.
  for (const frame of [36, 47, 60]) {
    const [x, y, z] = place('Sit', 'tail.9', frame);
    const foot = place('Sit', 'hind.R.foot', frame);
    assert.ok(x < foot[0] - 0.035 && z > foot[2], 'tail beside the paw');
    assert.ok(y >= 0.016 && y < 0.055, 'room for the fur under the tail at frame ' + frame);
  }
  for (const clip of ['Idle', 'Sit']) {
    const breath = track(clip, 'chest', 'rotation').filter((_, i) => i % 4 === 0);
    assert.ok(Math.max(...breath) - Math.min(...breath) > 0.01, clip + ' breath');
  }
  const flick = track('Sit', 'tail.9', 'rotation');
  assert.ok(Math.abs(flick[4 * 56 + 1] - flick[4 * 45 + 1]) > 0.06, 'tip flick while seated');
  const chest = track('Idle', 'chest', 'rotation');
  assert.ok(Math.abs(chest[4 * 76] - chest[4 * 60]) > 0.008, 'still breathing after the glance');
  const paw = (joint, frame, point) => place('Pounce', joint, frame, point);
  for (const side of ['L', 'R']) {
    // At rest the elbow points back and the wrist comes forward.
    const lean = (end) => {
      const [, y, z] = doc.nodes.find((n) => n.name === `front.${side}.${end}`).translation;
      return Math.atan2(z, -y) * 180 / Math.PI;
    };
    const elbow = lean('heel') - lean('lower');
    assert.ok(elbow >= 25 && elbow <= 35, 'elbow bend ' + elbow);
    assert.ok(lean('heel') - lean('foot') > 5, 'wrist bend');
    const print = (i) => place('Sit', `front.${side}.foot`, i);
    const start = print(0);
    for (const i of [21, 36, 47, 66]) {
      assert.ok(Math.hypot(...print(i).map((x, j) => x - start[j])) < 0.001, 'front paw held in Sit');
    }
    const front = (frame) => paw(`front.${side}.foot`, frame);
    const hind = (frame) => paw(`hind.${side}.foot`, frame);
    // The front paws rise first and meet the ground first. Stay long through the arc.
    const toe = (i) => paw(`hind.${side}.foot`, i, [0, -0.011, 0.021]);
    assert.ok(hind(20)[1] > hind(18)[1] + 0.006);
    assert.ok(Math.abs(toe(20)[1]) < 0.005 && Math.abs(toe(20)[2] - toe(18)[2]) < 0.005);
    const wrist = paw(`front.${side}.heel`, top);
    const hock = paw(`hind.${side}.heel`, top);
    assert.ok(front(top)[2] - wrist[2] > 0.032 && hock[2] - hind(top)[2] > 0.05);
    assert.ok(front(20)[1] > 0.1 && hind(20)[1] < 0.025);
    for (let frame = top - 3; frame <= top + 3; frame++) {
      assert.ok(front(frame)[2] - hind(frame)[2] > 0.68, `reach on ${side} at ${frame}`);
    }
    assert.ok(front(32)[1] < 0.05 && hind(32)[1] > 0.075);
    assert.ok(hind(36)[1] < 0.025);
  }
  const carriage = (clip) => track(clip, 'tail.1', 'rotation')[0];
  assert.ok(carriage('Walk') > carriage('Trot') + 0.18);
  const sway = track('Trot', 'tail.2', 'rotation').filter((_, i) => i % 4 === 1);
  assert.ok(Math.max(...sway) - Math.min(...sway) > 0.2);
  for (const brow of ['brow.L', 'brow.R']) assert.ok(track('Sit', brow, 'rotation'));
  // The whiskers can break into closed pieces. Join copies of a point on a texture seam.
  const { points, triangles } = flatten(file);
  const copies = new Map(points.map((p, i) => [p.join(), i]));
  const links = points.map((p) => copies.get(p.join()));
  function root(i) {
    while (links[i] !== i) i = links[i];
    return i;
  }
  for (const [a, b, c] of triangles) {
    links[root(a)] = root(b);
    links[root(c)] = root(b);
  }
  assert.equal(new Set(links.map(root)).size, 1, 'one connected skin');
  for (const side of [-1, 1]) {
    assert.ok(points.some(([x, , z]) => side * x > 0.075 && z > 0.26), 'whiskers');
  }

  // Sample the carving itself. The draft picture loses detail at this scale.
  fs.appendFileSync(g.file('.orc/make/models/cat.blood'), `
test "tufts follow the cheek and ear on both sides" {
    let cat = Cat {}
    for sign in [-1.0f32, 1.0f32] {
        assert cat.body(carve.at3(0.070 * sign, 0.307, 0.218)) < 0.0
        assert cat.body(carve.at3(0.067 * sign, 0.390, 0.211)) < 0.0
        assert cat.body(carve.at3(0.079 * sign, 0.307, 0.218)) > 0.0
    }
}

test "the belly rises from the ribs towards the hind legs" {
    let cat = Cat {}
    assert cat.body(carve.at3(0.0, 0.173, 0.069)) < 0.0
    assert cat.body(carve.at3(0.0, 0.181, -0.036)) > 0.0
    // A long lock here stretches into a spike as the thigh folds against the belly.
    for side in [-1.0f32, 1.0f32] {
        assert cat.body(carve.at3(0.027 * side, 0.177, -0.025)) > 0.0
    }
}

test "the eye sits under the brow and the nostrils are dark" {
    assert face(carve.at3(25.0, 329.0, 282.0)) > 0.0
    assert face(carve.at3(25.0, 329.0, 278.0)) < 0.0
    assert coat(carve.at3(5.5, 310.0, 305.8)).color.x < 0.4 * coat(carve.at3(0.0, 310.0, 307.0)).color.x
}

test "the fur runs down the foreleg and stays off the eye" {
    assert fur(carve.at3(25.0, 329.0, 281.0)) == 0.0
    let (along, across) = (0.0f32, 0.0f32)
    for i in 0..16u32 { for j in 0..16u32 {
        let p = carve.at3(67.0, 143.0 + i.to_f32(), 94.0 + j.to_f32())
        along += (fur(p) - fur(p.add(carve.at3(0.0, 0.5, 0.0)))).abs()
        across += (fur(p) - fur(p.add(carve.at3(0.0, 0.0, 0.5)))).abs()
    } }
    assert across > 2.0 * along
}
`);
  const samples = await runBlood(['test', 'models'], { cwd: g.file('.orc/make') });
  assert.equal(samples.code, 0, samples.out + samples.err);
});

test('the cat in the game keeps up with the ground', { skip }, async (t) => {
  const g = game();
  t.after(() => g.end());
  assemble(path.join(import.meta.dirname, '../../kit/example'), g.at, 'Cat');
  fs.copyFileSync(new URL('../../carve/example/game/cat.blood', import.meta.url), g.file('game/cat.blood'));
  fs.writeFileSync(g.file('game/game_tests.blood'), `namespace game

test "the cat goes forward at the speed of its steps and only crosses the last gap in the air" {
    let a = kit.actor("cat.glb", 2.45, kit.Vec3 {})
    let z = -14.0f32
    for i in 0..901u32 {
        let eye = cat(mut a, i.to_f32() * kit.STEP)
        let now = a.seen(1.0)
        let speed = if i > 90 && i <= 282 { 0.53f32 } else if i > 282 && i <= 390 { 1.16 } else if i > 760 && i <= 784 { 1.75 } else { 0.0 }
        assert (now.at.z - z - 6.05 * speed * kit.STEP).abs() < 0.0001
        z = now.at.z
        if i == 150 { assert now.clips[0].clip == "Walk" }
        if i == 330 { assert now.clips[0].clip == "Trot" }
        if i == 480 { assert now.clips[0].clip == "Sit" }
        if i == 660 { assert now.clips[0].clip == "Crouch" }
        if i == 772 {
            assert now.clips[0].clip == "Pounce"
            // Leave room for the ears at the top of the leap.
            let ears = kit.vec3(0.0, 3.55, z + 1.4).minus(eye.at)
            assert ears.dot(eye.up) < ears.dot(eye.ahead) * (eye.lens * 0.5).tan()
        }
    }
}
`);
  const { code, text } = await g.orc('check', '--tests');
  assert.equal(code, 0, text);
});
