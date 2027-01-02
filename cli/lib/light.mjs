// How light a point of the picture is, worked out from the game's own drawing commands: sun, sky, lamps, haze, exposure and the tone curve, by the sums of
// kit/plain (thing.wgsl, air.wgsl, spot.wgsl, finish.wgsl) and packages/sun (light.wgsl). The sun's shadows are worked out
// from what the game draws into its maps, a surface has the colour of its picture. Left out are the shadows of lamps, relief, gloss and the glow round bright things.
// So it is a guess with an error, and is only asked whether a thing stands out from what is behind it.
import { CORNER_BYTES, FRAME, paint, posed } from './seen.mjs';

/** The buffer with sun and sky (plain.blood), and where in it and in the frame, in numbers, stands what is needed here. */
export const SUN = 900;
export const IN_SUN = { to: 0, light: 4, up: 8, down: 12, toward: 16, far: 20, side: 24, cool: 32, warm: 36, maps: 52, cascades: 56 };
export const IN_LIGHT = { up: 20, ahead: 24, sun: 28, sunColor: 32, sky: 36, more: 44, tone: 48, nebula: 52, lamps: 68, painted: 348, filter: 416, cones: 428, soft: 492, room: 564 };
/** One row more behind the last, only in some games: how far away it is sharp, and how much of the heat view (plain.blood). */
const FOCUS = IN_LIGHT.room + 4;

const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
function tone(c, vivid) {
  const bend = (v, top, bent) => { const over = top - bent, white = 1 - Math.exp(-0.16 * over * over / (over + 4)); return v.map((x) => x * bent / top * (1 - white) + bent * white); };
  const first = Math.max(...c), knee = 0.76, a = first <= knee ? c : bend(c, first, 1 - (1 - knee) * Math.exp((knee - first) / (1 - knee)));
  if (vivid <= 0) return a;
  const least = Math.min(...c), toe = least < 0.08 ? least - 6.25 * least * least : 0.04, low = c.map((x) => x - toe), top = Math.max(...low), d = 1 - knee, b = top < knee ? low : bend(low, top, 1 - d * d / (top + d - knee));
  return a.map((x, i) => x + (b[i] - x) * vivid);
}

/** The light of the last picture, or null where no picture said it. */
export function lightOf(reader) {
  const bytes = reader.buffers.get(FRAME), sunny = reader.buffers.get(SUN), I = IN_LIGHT, S = IN_SUN;
  if (!bytes || !sunny || bytes.length < (I.soft + 64) * 4 || sunny.length < (S.warm + 4) * 4) return null;
  const f = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length >> 2), s = new Float32Array(sunny.buffer, sunny.byteOffset, sunny.length >> 2), three = (a, k) => [a[k], a[k + 1], a[k + 2]];
  // the heat view shows warmth and no light, and what it says of it stands in the colours: then nobody is judged by them
  if (f[FOCUS + 1] > 0) return null;
  const [edges, grey, tinted, night] = f.subarray(I.filter, I.filter + 4);
  const sky = three(f, I.sky), bright = 0.3 * sky[0] + 0.5 * sky[1] + 0.2 * sky[2], cool = sky.map((x) => Math.min(1 + (x / Math.max(bright, 0.004) - 1) * 0.62, 1.9));
  const to = three(s, S.to), flat = Math.hypot(to[0], to[2]) || 1, lamps = [];
  for (let i = 0; i < Math.min(f[I.nebula + 3], 16); i++) lamps.push({ at: three(f, I.lamps + i * 8), reach: f[I.lamps + i * 8 + 3], light: three(f, I.lamps + i * 8 + 4), size: f[I.lamps + i * 8 + 7], aim: three(f, I.cones + i * 4), outer: f[I.cones + i * 4 + 3], inner: f[I.soft + i * 4] });
  const maps = Array.from({ length: Math.min(s[S.maps], 8) }, (_, c) => ({ rows: Array.from(s.subarray(S.cascades + c * 16, S.cascades + c * 16 + 12)), texel: s[S.cascades + c * 16 + 12], layer: s[S.cascades + c * 16 + 14] }));
  return { maps, to, sun: three(s, S.light), up: three(s, S.up), down: three(s, S.down), toward: three(s, S.toward), far: three(s, S.far), side: three(s, S.side), flat: [to[0] / flat, to[2] / flat], cool, lamps,
    haze: f[I.more + 1], mist: f[I.ahead + 3], mistAt: f[I.sun + 3], mistThins: f[I.sunColor + 3], top: three(s, S.warm + 4), air: [three(s, S.cool), three(s, S.warm), s[S.warm + 3]], painted: f[I.painted] > 0 ? { much: f[I.painted], turned: f[I.painted + 1], round: Array.from({ length: 16 }, (_, i) => three(f, I.painted + 4 + i * 4)) } : null, exposure: f[I.tone] * (1 + 9 * night), vivid: f[I.up + 3], ahead: three(f, I.ahead), filter: edges + grey + tinted + night > 0 ? { edges, grey, tinted, night, rim: three(f, I.filter + 4), tint: three(f, I.filter + 8) } : null };
}

/** What comes back to the eye from a matt surface: linear, before the exposure. `place` from the eye, `n` its normal, `paint` its colour. `sunny`: how much of the sun and the lamps gets there. */
function seenFrom(light, place, n, paint, sunny = 1, lampy = 1, open = 1) {
  const { to, up, down, toward, far, side, flat, cool } = light, s = n[0] * flat[0] + n[2] * flat[1], ny = n[1] * n[1], across = Math.max(1 - ny - s * s, 0), face = Math.max(n[0] * to[0] + n[1] * to[1] + n[2] * to[2], 0);
  const given = [0, 0, 0];
  for (const l of light.lamps) {
    const x = l.at[0] - place[0], y = l.at[1] - place[1], z = l.at[2] - place[2], d2 = x * x + y * y + z * z;
    if (d2 >= l.reach * l.reach) continue;
    const d = Math.max(Math.sqrt(d2), 0.001), along = (x * n[0] + y * n[1] + z * n[2]) / d;
    if (along <= 0) continue;
    let weight = 1;
    // one without a direction shines all round: a game without cones of light says nothing of them
    if (l.outer > -1.5 && (l.aim[0] || l.aim[1] || l.aim[2])) { const c = -(x * l.aim[0] + y * l.aim[1] + z * l.aim[2]) / d, t = clamp((c - l.outer) / Math.max(l.inner - l.outer, 1e-4)); weight = t * t * (3 - 2 * t); }
    const left = clamp(1 - (d / l.reach) ** 4), much = weight * left * left / (d2 + l.size * l.size + 0.15) * along / Math.PI * lampy;
    for (let i = 0; i < 3; i++) given[i] += l.light[i] * much;
  }
  const even = 0.33 * (given[0] + given[1] + given[2]), mixed = given.map((g) => g + (even - g) * 0.42), less = 1 + Math.max(...mixed) / 0.34;
  return paint.map((c, i) => {
    const around = (n[1] > 0 ? up : down)[i] * ny + (s > 0 ? toward : far)[i] * s * s + side[i] * across;
    // less light from everywhere comes into a hollow, and what comes back out of it has its colour
    const bounce = Math.max(open, ((open * (2.0404 * c - 0.3324) + (-4.7951 * c + 0.6417)) * open + (2.7552 * c + 0.6903)) * open);
    return c * (0.96 * around * cool[i] * bounce + light.sun[i] * face * sunny / Math.PI + mixed[i] / less * (0.3 + 0.7 * open)) + 0.02 * around * open;
  });
}
/** What the distance fades into that way: the engine's own air, or that of the game's own sky (air_color in air.wgsl). */
function airAt(light, way) {
  const long = Math.hypot(...way) || 1, [cold, warm, narrow] = light.air, glow = clamp((way[0] * light.to[0] + way[1] * light.to[1] + way[2] * light.to[2]) / long) ** narrow, own = cold.map((c, i) => c + (warm[i] - c) * glow);
  if (!light.painted) return own;
  const { much, turned, round } = light.painted, turn = Math.atan2(way[0], -way[2]) / 6.2831853 + 0.5 + turned, x = (turn - Math.floor(turn)) * 16 + 15.5, i = Math.floor(x), m = x - i;
  return own.map((c, k) => c + (round[i & 15][k] * (1 - m) + round[(i + 1) & 15][k] * m - c) * much);
}
/** The same through the air between, as the screen shows it. */
function onScreen(light, place, c, edge = 1) {
  const long = Math.hypot(...place), far = long * light.haze;
  let mist = 0;
  if (light.mist > 0) { const rise = Math.abs(place[1]) * light.mistThins, low = Math.exp(Math.min((light.mistAt - Math.min(place[1], 0)) * light.mistThins, 3)); mist = Math.min(light.mist * low * (rise < 0.001 ? 1 : (1 - Math.exp(-rise)) / rise) * long, 20); }
  const much = 1 - Math.exp(-far * far - mist), air = airAt(light, place);
  const out = tone(c.map((x, i) => Math.max((x + (air[i] - x) * much) * light.exposure * edge, 0)), light.vivid).map((x) => clamp(x));
  return light.filter ? filtered(light.filter, out, (1 - edge) / 0.45) : out;
}
/** The game's filter over the whole picture (filter.wgsl), without its grain and the rain on the lens. `off`: how far from the middle, squared. */
function filtered({ edges, grey, tinted, night, rim, tint }, c, off) {
  const luma = (v) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2], to = (v, other, much) => v.map((x, i) => x + (other[i] - x) * much);
  if (night > 0) { const l = luma(c); c = to(c, (tint.every((x) => x === 1) ? [0.12, 1, 0.23] : tint).map((x) => x * l), night); }
  c = to(c, Array(3).fill(luma(c)), grey);
  const t = clamp((off - 0.055) / 0.325);
  return to(to(c, tint, tinted), rim, t * t * (3 - 2 * t) * edges);
}

const CORNER = CORNER_BYTES / 4, LINEAR = Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
/** What one sees at a point of the picture of names: { place, n, paint, glow }, from the eye, or null where there is nothing. */
function surfaceAt(reader, pic, p, near = pic.near[p], one = pic.parts[pic.part[p]], k = pic.from[p]) {
  if (!one || !near) return null;
  const { v } = pic, x = (p % v.wide + 0.5 - v.wide / 2) / v.fx / near, y = (v.high / 2 - (Math.floor(p / v.wide) + 0.5)) / v.fx / near, place = [0, 1, 2].map((i) => v.right[i] * x + v.up[i] * y + v.ahead[i] / near);
  const faces = one.faces ??= new Map();
  let face = faces.get(k);
  if (!face) {
    const { corners, indices } = reader.mesh(one.draw), r = one.rows, at = [0, 1, 2].map((i) => (indices[k + i] + one.draw.base) * CORNER);
    const [a, b, c] = at.map((o) => [0, 4, 8].map((i) => r[i] * corners[o] + r[i + 1] * corners[o + 1] + r[i + 2] * corners[o + 2])), e = b.map((q, i) => q - a[i]), g = c.map((q, i) => q - a[i]);
    const n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]], long = Math.hypot(...n) || 1, own = one.look ?? [1, 1, 1, 0], plain = corners[at[0] + 11] < 0;
    const paint = [0, 1, 2].map((i) => at.reduce((sum, o) => sum + corners[o + 8 + i], 0) / 3 * own[i]), shine = [0, 1, 2].map((i) => at.reduce((sum, o) => sum + Math.max(corners[o + 12 + i], 0), 0) / 3);
    const uv = at.map((o) => [corners[o + 6], corners[o + 7]]), world = [a, b, c].map((q) => [q[0] + r[3], q[1] + r[7], q[2] + r[11]]);
    faces.set(k, face = { world, uv, area: n, sq: long * long, n: n.map((q) => q / long), paint, glow: plain ? paint.map((q) => q * Math.max(own[3], 0)) : shine.map((q, i) => (corners[at[0] + 12] < 0 ? 0 : q * own[i] * 4 * Math.max(1 + own[3], 0))) });
  }
  // either side of a leaf or a cloth is lit as the one that is seen
  const back = face.n[0] * place[0] + face.n[1] * place[1] + face.n[2] * place[2] > 0;
  // where in its pictures the point lies
  const spread = (i, j) => { const e = face.world[i].map((q, o) => q - place[o]), g = face.world[j].map((q, o) => q - place[o]); return ((e[1] * g[2] - e[2] * g[1]) * face.area[0] + (e[2] * g[0] - e[0] * g[2]) * face.area[1] + (e[0] * g[1] - e[1] * g[0]) * face.area[2]) / (face.sq || 1); };
  const s0 = spread(1, 2), s1 = spread(2, 0), u = s0 * face.uv[0][0] + s1 * face.uv[1][0] + (1 - s0 - s1) * face.uv[2][0], w = s0 * face.uv[0][1] + s1 * face.uv[1][1] + (1 - s0 - s1) * face.uv[2][1];
  const [colour, , like, shine] = (reader.surfaces.get(one.draw.surface) ?? []).map((id) => reader.textures.get(id)), dot = (of) => { if (!of) return null; const o = (Math.min(of.high - 1, Math.floor((w - Math.floor(w)) * of.high)) * of.wide + Math.min(of.wide - 1, Math.floor((u - Math.floor(u)) * of.wide))) * 4; return [of.dots[o], of.dots[o + 1], of.dots[o + 2]]; };
  const c = dot(colour), g = dot(shine), l = dot(like);
  // a picture gets a little darker towards its corners (finish.wgsl)
  const off = ((p % v.wide + 0.5) / v.wide - 0.5) ** 2 + ((Math.floor(p / v.wide) + 0.5) / v.high - 0.5) ** 2;
  return { edge: 1 - 0.45 * off, place, n: back ? face.n.map((q) => -q) : face.n, paint: c ? face.paint.map((q, i) => q * LINEAR[c[i]]) : face.paint, glow: g ? face.glow.map((q, i) => q * LINEAR[g[i]]) : face.glow, open: l ? l[0] / 255 : 1,
    // what has happened to it lies over its surface, and embers glow in the dark: which of the harmed it is stands in twos above its roughness (plain.blood)
    burnt: !one.draw.body && one.look?.[4] >= 2 };
}
/** The colour of the screen there, in the eye's own measure (Lab): two colours that are 5 apart can be told from each other. */
function labOf(c) {
  const f = (x) => (x > 0.008856 ? Math.cbrt(x) : 7.787 * x + 16 / 116), x = f((0.4124 * c[0] + 0.3576 * c[1] + 0.1805 * c[2]) / 0.95047), y = f(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]), z = f((0.0193 * c[0] + 0.1192 * c[1] + 0.9505 * c[2]) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const shown = (light, s, sunny) => labOf(onScreen(light, s.place, seenFrom(light, s.place, s.n, s.paint, sunny, 1, s.open).map((c, i) => c + s.glow[i]), s.edge));
/** The colour of the open sky that way, on the screen: without its clouds and stars. */
function skyAt(light, way, edge) {
  const low = airAt(light, way), k = clamp((way[1] / Math.hypot(...way) - 0.02) / 0.58), high = light.painted ? 0 : k * k * (3 - 2 * k);
  return labOf(onScreen({ ...light, haze: 0, mist: 0 }, way, low.map((c, i) => c + (light.top[i] - c) * high), edge));
}
/** Two colours that are so far apart can be told from each other; and nearer than that nobody can, even if the sums are a little wrong. */
const APART = 5, ALIKE = 2;
/** So many points of the picture of names have to stand out for a thing to be made out: 640 on a screen of 1280 x 720. And under so many it is surely too dark. */
const ENOUGH = 40, HARDLY = 25;
/** So many points of a thing are looked at, and no more. */
const LOOKS_AT = 160;
/** For each of these things whether it stands out from what is behind it: 'seen', 'dark' (hardly a point of it does, even with the error that the sums have) or 'unsure' between the two.
 *  Null where the commands don't say what light there is. `passing`: a glance on the way, which takes every place for shady instead of working the shade out: as a rule it sees less than a look that works it out. */
export function standsOut(reader, pic, light, things, nameOf, holesOf, passing = false) {
  const asked = things.map((t) => {
    // who is only a box here has no surface that one could look at
    if (!light || t.parts.some((one) => one.draw.mesh && !one.draw.body)) return null;
    const { ks, points } = t, step = Math.max(1, Math.floor(points / LOOKS_AT)), both = [], [x0, y0, x1, y1] = t.box;
    let n = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const p = y * pic.wide + x;
      if (!ks.has(pic.who[p]) || n++ % step) continue;
      const a = surfaceAt(reader, pic, p), b = surfaceAt(reader, pic, p, pic.back.near[p], pic.parts[pic.back.part[p]], pic.back.from[p]);
      if (a) both.push([a, b]);
    }
    if (!both.length) return null;
    const pairs = (sunny) => { let i = 0; return both.map(([a, b]) => [shown(light, a, sunny(i++)), b ? shown(light, b, sunny(i++)) : skyAt(light, a.place, a.edge)]); };
    const count = (sunny) => { const far = pairs(sunny).map(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])), many = (least) => far.filter((d) => d >= least).length / both.length * points; return [many(APART), many(ALIKE)]; };
    // where it is plain in the sun and in the shade, nobody has to know which of them it is
    const shady = count(() => 0), least = Math.min(count(() => 1)[0], shady[0]);
    return { count, glows: both.some((two) => two.some((x) => x?.burnt)), points: t.points, at: shady, sure: passing || least >= 2 * ENOUGH, places: both.flat().filter(Boolean) };
  });
  const open = asked.filter((x) => x && !x.sure), lit = open.length ? sunAt(reader, light, open.flatMap((x) => x.places), nameOf, holesOf) : [];
  let from = 0;
  for (const x of open) { const at = from; from += x.places.length; const sunny = (i) => lit[at + i] ?? 0; x.at = x.count(sunny); }
  return asked.map((x) => x && (x.at[0] >= Math.min(ENOUGH, x.points * 0.6) ? 'seen' : !x.glows && x.at[1] < Math.min(HARDLY, x.points * 0.4) ? 'dark' : 'unsure'));
}

/** The colour of a thing as such, whatever light it stands in: the mean over some of its points. Null for what is only a box here. */
export function paintOf(reader, pic, { ks, points, box: [x0, y0, x1, y1], parts }) {
  if (parts.some((one) => one.draw.mesh && !one.draw.body)) return null;
  const step = Math.max(1, Math.floor(points / 12)), all = [];
  for (let y = y0, n = 0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const p = y * pic.wide + x; if (ks.has(pic.who[p]) && n++ % step === 0) { const s = surfaceAt(reader, pic, p); if (s) all.push(s.paint); } }
  return all.length ? [0, 1, 2].map((i) => all.reduce((sum, c) => sum + c[i], 0) / all.length) : null;
}
/** Whether something of this paint would plainly be seen at `place` (from the eye), before what is at point `p` of the picture: in the sun as in the shade, whichever way it
 *  faces. False in any doubt, and it asks nothing about what really is there. */
export function wouldStandOut(reader, pic, light, p, place, paint) {
  if (!light || !paint) return false;
  const back = surfaceAt(reader, pic, p), x = p % pic.wide + 0.5, y = Math.floor(p / pic.wide) + 0.5, edge = 1 - 0.45 * ((x / pic.wide - 0.5) ** 2 + (y / pic.high - 0.5) ** 2), long = Math.hypot(...place);
  const behind = back ? [0, 1].map((sunny) => shown(light, back, sunny)) : [skyAt(light, place, edge)];
  return [[0, 1, 0], place.map((q) => -q / long), ...(back ? [back.n] : [])].every((n) => [0, 1].every((sunny) => {
    const a = shown(light, { place, n, paint, glow: [0, 0, 0], open: 1, edge }, sunny);
    return behind.every((b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) >= APART);
  }));
}

// The sun's shade is worked out as the card does it, from what the game draws into the sun's maps, but only round the points that are asked for.
const AWAY = 4000, MOST = 768, SOFT = [[0, 0], [1, 0.4], [-0.4, 1], [-1, -0.4], [0.4, -1]];
/** The ball a placed shape fits in, from the eye: its middle and how far it reaches. */
function ballOf(reader, { rows: r, draw }) {
  const key = `${draw.corners} ${draw.from} ${draw.count} ${draw.base}`, kept = reader.balls.get(draw.indices) ?? new Map(), now = reader.written.get(draw.corners);
  // a shape whose corners were written anew has another ball
  if (kept.get(key)?.[2] !== now || !kept.has(key)) {
    const { corners, indices } = reader.mesh(draw), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = draw.from; k < draw.from + draw.count; k++) for (let a = 0; a < 3; a++) { const x = corners[(indices[k] + draw.base) * CORNER + a]; if (x < lo[a]) lo[a] = x; if (x > hi[a]) hi[a] = x; }
    kept.set(key, [lo.map((x, a) => (x + hi[a]) / 2), Math.hypot(...lo.map((x, a) => hi[a] - x)) / 2, now]);
    reader.balls.set(draw.indices, kept);
  }
  const [m, wide] = kept.get(key);
  // a little more for what the wind bends
  return [[0, 4, 8].map((o) => r[o] * m[0] + r[o + 1] * m[1] + r[o + 2] * m[2] + r[o + 3]), 1.05 * wide * Math.max(...[0, 1, 2].map((a) => Math.hypot(r[a], r[a + 4], r[a + 8])))];
}
/** How much of the sun reaches each of these places, 0 to 1: [{ place, n }]. Null where this picture doesn't say it. */
export function sunAt(reader, light, points, nameOf, holesOf) {
  const out = new Array(points.length).fill(1), { to } = light, by = new Map();
  if (Math.max(...light.sun) <= 0) return out;
  // the nearest map that knows the place; beyond all of them it is light (sun_shadow_by in shadow.wgsl)
  points.forEach((p, i) => { const k = light.maps.findIndex(({ rows: r }) => [0, 4, 8].every((o) => { const q = p.place[0] * r[o] + p.place[1] * r[o + 1] + p.place[2] * r[o + 2] + r[o + 3]; return o === 8 ? q < 0.999 : Math.abs(q) < 0.92; })); if (k >= 0) by.set(k, [...by.get(k) ?? [], i]); });
  const right = (() => { const x = Math.abs(to[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0], r = [x[1] * to[2] - x[2] * to[1], x[2] * to[0] - x[0] * to[2], x[0] * to[1] - x[1] * to[0]], l = Math.hypot(...r); return r.map((q) => q / l); })();
  const up = [to[1] * right[2] - to[2] * right[1], to[2] * right[0] - to[0] * right[2], to[0] * right[1] - to[1] * right[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const [k, mine] of by) {
    const map = light.maps[k], cast = reader.casts.get(map.layer);
    if (!cast) { for (const i of mine) out[i] = null; continue; }
    const at = mine.map((i) => { const { place, n } = points[i], lift = map.texel * (0.8 + 2 * (1 - clamp(dot(n, to)))); return place.map((q, a) => q + n[a] * lift); }), x = at.map((q) => dot(q, right)), y = at.map((q) => dot(q, up));
    const mid = [(Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2], half = Math.max(Math.max(...x) - mid[0], Math.max(...y) - mid[1], 0.5) + 0.3, eye = [0, 1, 2].map((a) => right[a] * mid[0] + up[a] * mid[1] + to[a] * AWAY);
    // as fine as the game's own map, and no finer
    const fine = Math.min(MOST, Math.max(64, Math.ceil(2 * half / map.texel))), v = { ahead: to.map((q) => -q), right: right.map((q) => -q), up, fx: fine / 2 / half * AWAY, near: 1, wide: fine, high: fine }, near = new Float64Array(fine * fine);
    const all = cast.all ??= [...reader.placed(nameOf, cast.draws).map((one) => (one.draw.loose ? { ...one, holes: holesOf(one.name) } : one)), ...posed(reader, nameOf, cast.people).map((p) => ({ rows: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], draw: p.draw, ball: [[0, 1, 2].map((a) => (p.lo[a] + p.hi[a]) / 2), Math.hypot(...[0, 1, 2].map((a) => p.hi[a] - p.lo[a])) / 2] }))].map((one) => ({ one, ball: one.ball ?? ballOf(reader, one) }));
    const low = Math.min(...at.map((q) => dot(q, to)));
    for (const { one, ball: [c, wide] } of all) {
      // what stands beside the way of the light, or behind all of these places, throws no shade on them
      if (Math.abs(dot(c, right) - mid[0]) > half + wide || Math.abs(dot(c, up) - mid[1]) > half + wide || dot(c, to) + wide < low) continue;
      const r = Array.from(one.rows); for (let a = 0; a < 3; a++) r[a * 4 + 3] -= eye[a]; paint(reader, { ...one, rows: r, sway: null, opens: false }, v, (p, d) => { if (d > near[p]) near[p] = d; });
    }
    const size = 2 * half / fine, soft = Math.max(1, 2.2 * map.texel / size / 1.5);
    mine.forEach((i, j) => {
      const q = at[j], deep = AWAY - dot(q, to) - 0.6 * map.texel;
      // the picture's right is the other way round, as it looks along the light
      const px = fine / 2 - (x[j] - mid[0]) / size, py = fine / 2 - (y[j] - mid[1]) / size;
      let lit = 0;
      for (const [a, b] of SOFT) { const u = Math.floor(px + a * soft), w = Math.floor(py + b * soft), d = u >= 0 && w >= 0 && u < fine && w < fine ? near[w * fine + u] : 0; if (!d || 1 / d >= deep - 0.02) lit += 1 / SOFT.length; }
      out[i] = lit;
    });
  }
  return out;
}
