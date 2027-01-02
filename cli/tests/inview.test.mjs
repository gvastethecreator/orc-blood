// The remark of `orc check` and `orc see` when somebody plays and nothing of the game is in the picture.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { MOMENT, Nothing, nothingHint, nothingIn, nothingInPictures } from '../lib/inview.mjs';
import { AIR, LIGHT, OPS, OWN_LIGHT, PIPELINES } from '../lib/seen.mjs';
import { onlyBackground } from '../web/unseen.js';

const ORC = path.join(import.meta.dirname, '../orc.mjs');
const orc = (cwd, ...args) => new Promise((done) => {
  execFile(process.execPath, [ORC, ...args, '--json'], { cwd, maxBuffer: 1 << 26 }, (_, out) => { let json = null; try { json = JSON.parse(out); } catch { /* then the test says what came */ } done({ json, out }); });
});
const stream = (...all) => { const w = all.flatMap(([op, ...words]) => [op, words.length, ...words]); return new Uint8Array(new Uint32Array(w).buffer); };

test('only the sky, smoke and sparks are background, and only in the main picture', () => {
  // the numbers are held against the painter's own in sense.test.mjs
  const pass = (to) => [OPS.PASS, 1, 1, to, 0, 0, 1, 0, 0, 0, 0, 1, 50, 0, 0, 0], use = (n) => [OPS.USE_PIPELINE, n], full = [OPS.DRAW, 3, 1, 0, 0];
  const bare = (...more) => onlyBackground(stream([OPS.PASS, 0, 1, 1, 901, 2, 1, 0], [OPS.DRAW_INDEXED, 36, 5, 0, 0, 2], pass(LIGHT), use(233), full, ...more, pass(58), [OPS.DRAW_INDEXED, 36, 1, 0, 0, 0]));
  assert.equal(bare(), true);
  for (const n of [AIR.SMOKE, AIR.SPARK]) for (const more of [0, OWN_LIGHT]) assert.equal(bare(use(PIPELINES + n + more), [OPS.DRAW, 6, 200, 0, 0]), true);
  assert.equal(bare([OPS.DRAW_INDEXED, 36, 1, 0, 0, 0]), false, 'a shape, a figure, somebody in a crowd');
  assert.equal(bare(use(PIPELINES + AIR.SEA), [OPS.DRAW, 6, 1, 0, 0]), false, 'open water');
  assert.equal(onlyBackground(stream(pass(58), full)), false, 'a picture that isn\'t the kit\'s: nobody knows');
});
test('a flat game, a menu and an end have nothing to show, and a short moment is none', () => {
  assert.deepEqual([[true, { total: 9, seen: 0 }, 'playing'], [true, { total: 9, seen: 1 }, 'playing'], [true, { total: 0, seen: 0 }, 'playing'], [true, undefined, 'playing'], [false, { total: 9, seen: 0 }, 'playing'], [true, { total: 9, seen: 0 }, 'menu'], [true, { total: 9, seen: 0 }, 'lost']].map((a) => nothingIn(...a)), [true, false, false, false, false, false, false]);
  const told = (...spans) => { const n = new Nothing(); for (let step = 0; step <= 1200; step += 5) n.at(step, spans.some(([a, b]) => step >= a && step <= b), { total: 9 }, () => ({ eye: [1, -88.625, step], ahead: [0, 0, -1] })); return n.told(); };
  assert.deepEqual(told([100, 100 + MOMENT - 5], [600, 640]), []);
  assert.deepEqual(told([100, 100 + MOMENT]).map((s) => [s.from, s.to, s.camera.eye[2]]), [[100, 100 + MOMENT, 100 + MOMENT]]);
  const hint = nothingHint('plays/win.play', told([0, 120], [300, 900], [1000, 1200]), (step) => `orc see plays/win.play --at ${step}`);
  assert.equal(hint.what, 'from 5.0s to 15.0s none of the 9 things of the game is in view, only the background, and so it is 2 times more');
  assert.match(hint.fix, /^The camera is at 1, -88\.6[23], 420 and looks along 0, 0, -1\. .* orc see plays\/win\.play --at 600\. If nothing is to be seen there on purpose, leave it\.$/);
  assert.equal(nothingHint('x', [], () => ''), null);
  // a camera that can't be had costs the remark and nothing else
  const blind = new Nothing(), at = (step) => blind.at(step, true, { total: 9 }, () => { throw Error('orc_camera gave 0 numbers'); });
  for (let step = 0; step <= 2 * MOMENT; step += 5) try { at(step); } catch { /* as run.mjs does */ }
  assert.equal(nothingHint('x', blind.told(), () => ''), null);
  assert.equal(nothingInPictures('strip.png', 1, { eye: [0, 0, 0], ahead: [0, 0, 1] }, 3, 12).what, 'the one thing of the game isn\'t in view in 3 of the 12 pictures, only the background');
});

// Seed 1 looks from below the ground, 2 from above it, and 3 draws only words.
const PLACE = `
namespace game
pub struct Play { t: f32, seed: u64 }
impl kit.Game for Play {
    fn about() -> kit.About { kit.about("In view") }
    fn meshes(_level: u32) -> Vec<kit.Mesh> { [] }
    fn start(seed: u64, _level: u32) -> Self { Play { t: 0.0, seed } }
    fn step(mut g: Self, _i: kit.Input, mut _s: kit.Sound) { g.t += 1.0 / 60.0 }
    fn draw(g: Self, mut p: kit.Picture) {
        let high: f32 = if g.seed == 1 { -88.0 } else { 2.0 }
        p.camera = kit.camera(kit.vec3(0.0, high, 10.0), kit.vec3(0.0, high - 1.0, 0.0), 50.0)
        p.words.text(.TopLeft, 3.0, 3.0, 5.0, kit.rgb(0xFFFFFF), "Find the lantern")
        if g.seed == 3 { return }
        p.box(kit.vec3(0.0, -0.5, 0.0), kit.vec3(60.0, 1.0, 60.0), kit.rgb(0x808080))
        p.box(kit.vec3(0.0, 1.5, 0.0), kit.vec3(5.0, 3.0, 0.4), kit.rgb(0xC08040))
    }
    fn state(_g: Self) -> kit.State { .Playing }
    fn numbers(g: Self, mut n: kit.Numbers) { n.number("t", g.t) }
    fn auto(_g: Self) -> Option<kit.Moves> { .None }
}
`;
const said = (r) => (r.json?.hints ?? []).filter((h) => /in view/.test(h.what));
async function inPlace(work) {
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-inview-')), dir = path.join(at, 'in-view');
  try {
    const made = await orc(at, 'new', dir, '--from', 'space');
    assert.equal(made.json?.verdict, 'pass', made.out);
    for (const f of fs.readdirSync(path.join(dir, 'game'))) if (f.endsWith('.blood') && f !== 'web.blood' && f !== 'package.blood') fs.rmSync(path.join(dir, 'game', f));
    fs.writeFileSync(path.join(dir, 'game/game.blood'), PLACE);
    fs.rmSync(path.join(dir, 'plays'), { recursive: true, force: true });
    fs.mkdirSync(path.join(dir, 'plays'));
    for (const [n, name] of ['below', 'above', 'words'].entries()) fs.writeFileSync(path.join(dir, `plays/${name}.play`), `seed ${n + 1}\nwait 4s\nexpect t > 3\n`);
    await work(dir);
  } finally { fs.rmSync(at, { recursive: true, force: true }); }
}
test('a play below the ground passes with a remark that names the camera, and the others get none', () => inPlace(async (dir) => {
  const played = await orc(dir, 'play', 'plays/below.play', 'plays/above.play', 'plays/words.play');
  assert.equal(played.json?.verdict, 'pass', played.out);
  const check = await orc(dir, 'check');
  assert.equal(check.json?.verdict, 'pass', check.out);
  assert.deepEqual(said(check).map((h) => h.where), ['plays/below.play'], check.out);
  assert.match(said(check)[0].what, /^from 0\.0s to [34]\.\ds none of the 2 things of the game is in view, only the background$/);
  assert.match(said(check)[0].fix, /^The camera is at 0, -88, 10 and looks along .*orc see plays\/below\.play --at 1[12]\d --level medium\. /);
}));
test('orc see says it of a picture, a strip and a film', () => inPlace(async (dir) => {
  const see = async (...args) => { const r = await orc(dir, 'see', ...args, '--size', '320x180'); assert.equal(r.json?.verdict, 'pass', r.out); return said(r).map((h) => h.what); };
  assert.deepEqual(await see('below', '--at', '2s'), ['none of the 2 things of the game is in view, only the background']);
  assert.deepEqual(await see('above', '--at', '2s'), []);
  assert.deepEqual(await see('below', '--strip', '3'), ['none of the 2 things of the game is in view in 3 of the 3 pictures, only the background']);
  const [film, ...more] = await see('below', '--film', '--for', '3s');
  assert.match(film, /^from 0\.0s to [23]\.\ds none of the 2 things of the game is in view, only the background$/);
  assert.deepEqual([more, await see('words', '--at', '2s')], [[], []]);
}));
