// orc make for figures out of drawings. The drawings are made here from a doll whose true shape is known, seen from a known place: so what comes back can be measured.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import zlib from 'node:zlib';
import { flatten, measure, readGlb } from '../lib/glb.mjs';
import { SHEETS, isDrawn, mendOf } from '../lib/make.mjs';
import { dotsOf } from '../lib/png.mjs';
import { judgeClang } from '../lib/tools.mjs';
import { game, says } from './kit.mjs';

const GUIDE = fs.readFileSync(path.join(import.meta.dirname, '../../docs/models.md'), 'utf8'), ORC = /```blood drawn\n([^]*?)```/.exec(GUIDE)[1], clang = judgeClang(), skip = !clang.ok && `needs ${clang.need}`;
const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const chunk = (name, body) => { const b = Buffer.concat([Buffer.from(name, 'latin1'), body]), size = Buffer.alloc(4), sum = Buffer.alloc(4); size.writeUInt32BE(body.length); let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); sum.writeUInt32BE((c ^ 0xffffffff) >>> 0); return Buffer.concat([size, b, sum]); };
/** A PNG whose rows go through the filters 0 to 4 in turn. `n`: 3 channels or 4. */
function pngOf(wide, high, dots, n = 3, bits = 8) {
  const head = Buffer.alloc(13), raw = Buffer.alloc((wide * n + 1) * high), v = (x, y, c) => x < 0 || y < 0 ? 0 : c === 3 ? 200 : dots[(y * wide + x) * 3 + c];
  head.writeUInt32BE(wide, 0); head.writeUInt32BE(high, 4); head[8] = bits; head[9] = n === 4 ? 6 : 2;
  for (let y = 0; y < high; y++) {
    const how = y % 5, row = y * (wide * n + 1);
    raw[row] = how;
    for (let x = 0; x < wide; x++) for (let c = 0; c < n; c++) {
      const a = v(x - 1, y, c), b = v(x, y - 1, c), d = x && y ? v(x - 1, y - 1, c) : 0, p = a + b - d, [pa, pb, pd] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - d)];
      raw[row + 1 + x * n + c] = v(x, y, c) - [0, a, b, (a + b) >> 1, pa <= pb && pa <= pd ? a : pb <= pd ? b : d][how];
    }
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// a doll of 1.8 m with its arms straight out: red before, green behind, blue legs
const stick = ([x, y, z], [ax, ay, az], [bx, by, bz], r) => { const u = [x - ax, y - ay, z - az], v = [bx - ax, by - ay, bz - az], t = Math.min(1, Math.max(0, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (v[0] ** 2 + v[1] ** 2 + v[2] ** 2))); return Math.hypot(u[0] - v[0] * t, u[1] - v[1] * t, u[2] - v[2] * t) - r; };
const doll = ([x, y, z]) => { const q = [Math.abs(x), y, z]; return Math.min(stick(q, [0, 0.98, 0], [0, 1.30, 0], 0.17), stick(q, [0, 1.4, 0], [0, 1.52, 0], 0.07), stick(q, [0, 1.66, 0], [0, 1.68, 0], 0.12), stick(q, [0.1, 1.40, 0], [0.80, 1.40, 0], 0.06), stick(q, [0.12, 0.9, 0], [0.12, 0.1, 0], 0.08), stick(q, [0.12, 0.05, -0.04], [0.12, 0.05, 0.15], 0.05)); };
const EYE = 1.35, AWAY = 8;
function sheets(side = 1) {
  const w = 240, h = 270, wide = w * 4, high = h * 2, s = 130 * side, body = Buffer.alloc(wide * high * 3), relief = Buffer.alloc(wide * high * 3);
  for (let k = 0; k < 8; k++) for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
    const o = (((k >> 2) * h + v) * wide + (k % 4) * w + u) * 3, a = k * Math.PI / 4, sn = Math.sin(a), cs = Math.cos(a), X = (u + 0.5 - w / 2) / s, Y = EYE - (v + 0.5 - 18 - (1.8 - EYE) * s) / s;
    // one straight line of sight from the eye through the picture, which stands at the figure's axis
    let hit = null;
    for (let z = 1.1; z > -1.1;) { const f = 1 - z / AWAY, p = [cs * X * f + sn * z, EYE + (Y - EYE) * f, cs * z - sn * X * f], d = doll(p); if (d < 0.001) { hit = p; break; } z -= d * 0.95; }
    body.set([31, 63, 208], o); relief.set([128, 128, 255], o);
    if (!hit) continue;
    const e = 0.002, n = [0, 1, 2].map((c) => { const m = [...hit], q = [...hit]; m[c] += e; q[c] -= e; return doll(m) - doll(q); }), l = Math.hypot(...n), way = [(cs * n[0] - sn * n[2]) / l, n[1] / l, (sn * n[0] + cs * n[2]) / l];
    body.set(hit[1] < 0.86 ? [120, 120, 40] : hit[2] > 0 ? [190, 40, 30] : [40, 150, 40], o);
    relief.set(way.map((x) => Math.round(128 + 127 * x)), o);
  }
  return { wide, high, body, relief };
}
const S = sheets(), BLUE = (w, h) => Buffer.alloc(w * h * 3, Buffer.from([31, 63, 208]));
const g = game(({ write }) => {
  const words = (name, more = '') => `namespace models\npub fn ${name}() -> carve.Drawn { carve.Drawn { tall: 1.8, moves: [.Rest("Idle"), .Go("Walk", .Walk, 1.2)]${more} } }\n`;
  write('models/doll.blood', words('doll'));
  write('models/looks/doll/body.png', pngOf(S.wide, S.high, S.body));
  write('models/looks/doll/body_relief.png', pngOf(S.wide, S.high, S.relief, 4));
  write('models/bare.blood', words('bare'));
  write('models/blank.blood', words('blank'));
  write('models/looks/blank/body.png', pngOf(512, 288, BLUE(512, 288)));
  write('models/broken.blood', words('broken'));
  write('models/looks/broken/body.png', pngOf(S.wide, S.high, S.body).subarray(0, 4000));
});
after(() => g.end());

test('a drawn figure is known by its function, and its words lead to the guide', () => {
  assert.ok(isDrawn('orc', ORC));
  for (const text of ['pub struct Orc {}', '// pub fn orc() -> carve.Drawn', 'pub fn orcs() -> carve.Drawn {', 'pub fn orc() -> carve.Tree {']) assert.ok(!isDrawn('orc', text), text);
  for (const said of ['body: there is no figure on its side 3', 'head_relief: it isn\'t whole', 'tall has to be metres']) assert.match(mendOf(said), /out of drawings/);
  assert.deepEqual(SHEETS, ['body', 'body_relief', 'head', 'head_relief']);
});
test('a PNG comes back dot for dot, with all five filters, with and without a fourth channel', () => {
  const small = Buffer.from(Array.from({ length: 23 * 11 * 3 }, (_, i) => (i * 7919 + (i >> 3) * 31) & 255));
  for (const n of [3, 4]) { const back = dotsOf(pngOf(23, 11, small, n)); assert.equal(back.wide, 23); assert.equal(back.high, 11); assert.ok(back.dots.equals(small), `${n} channels`); }
});
test('what is no whole PNG in colour is refused with words, and nothing huge is unpacked', () => {
  const small = Buffer.alloc(16 * 16 * 3, 90), whole = pngOf(16, 16, small), hurt = Buffer.from(whole);
  hurt[45] ^= 1;
  assert.throws(() => dotsOf(Buffer.from('hello, no picture here, but long enough to be looked at by it')), /no PNG/);
  assert.throws(() => dotsOf(whole.subarray(0, whole.length - 20)), /breaks off/);
  assert.throws(() => dotsOf(hurt), /damaged/);
  assert.throws(() => dotsOf(pngOf(16, 16, small, 3, 16)), /8 bits/);
  assert.throws(() => dotsOf(whole, 100), /at most 100/);
});
test('a doll out of its drawings: as tall, as wide and as deep as the true one, on its soles, and it walks', { skip }, async () => {
  const { code, text, said } = await g.orc('make', 'doll', '--draft');
  assert.equal(code, 0, `${text}\n${said}`);
  const file = readGlb(g.read('assets/doll.glb')), { problems } = measure(file), { points: all } = flatten(file);
  assert.deepEqual(problems, []);
  const ends = [0, 1, 2].map((c) => [Math.min(...all.map((p) => p[c])), Math.max(...all.map((p) => p[c]))]);
  const near = (is, want, by, what) => assert.ok(Math.abs(is - want) < by, `${what}: ${is.toFixed(3)} for ${want}`);
  near(ends[1][0], 0, 0.02, 'its soles');
  near(ends[1][1], 1.8, 0.02, 'its crown');
  near(ends[2][1], 0.2, 0.03, 'its toes');
  // hands of our own take the place of the round ends, so its reach may differ by a little more
  near(ends[0][1], 0.86, 0.06, 'its left hand');
  near(ends[0][0], -0.86, 0.06, 'its right hand');
  // the belly is round, though no drawing says so
  const belly = all.filter((p) => p[1] > 1.1 && p[1] < 1.2 && Math.abs(p[0]) < 0.3);
  near(Math.max(...belly.map((p) => p[2])), 0.17, 0.02, 'its belly');
  near(Math.min(...belly.map((p) => p[2])), -0.17, 0.02, 'its back');
  assert.deepEqual(file.json.animations.map((a) => a.name), ['Idle', 'Walk']);
  // they were seen from 8 m away, 1.35 m high
  const from = /seen from ([\d.]+) m away, ([\d.]+) m high/.exec(text);
  assert.ok(from, text);
  near(+from[1], AWAY, 2, 'how far away the eye was');
  near(+from[2], EYE, 0.25, 'how high it was');
  assert.ok(!fs.readdirSync(g.file('.orc/make')).some((f) => f.endsWith('.dots')), 'its dots are gone');
});
test('drawings that are missing, empty or broken are told with their path, and nothing is written', { skip }, async () => {
  for (const [name, what] of [['bare', /not there/], ['blank', /no figure on its side 1/], ['broken', /breaks off|damaged/]]) {
    const { code, json } = await g.orc('make', name, '--json');
    assert.notEqual(code, 0, name);
    assert.ok(says(json, new RegExp(name), what), JSON.stringify(json.problems));
    assert.ok(!fs.existsSync(g.file(`assets/${name}.glb`)), name);
  }
});
