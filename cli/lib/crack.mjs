// orc crack: prepares the pieces of a thing that can break. Nothing is cut while a game runs: it happens here, once.
// The solid is clipped by the planes between seeds. Every cut is closed at once, corner by corner, so a closed solid gives closed pieces.
import fs from 'node:fs';
import path from 'node:path';
import { numbers, readGlb } from './glb.mjs';
import { filesIn, findGame, sum } from './project.mjs';
import { options, stopped, tell } from './say.mjs';

export const KINDS = {
  // kg a cubic metre; what its inside looks like. The words `stone` and `wood` in a name give the kit's own pattern
  clay: { dense: 1900, pieces: 26, inside: { name: 'clay inside', color: [0.30, 0.15, 0.09], rough: 0.95 } },
  stone: { dense: 2600, pieces: 22, inside: { name: 'broken stone', color: [0.47, 0.44, 0.38], rough: 1.0 } },
  wood: { dense: 600, pieces: 28, inside: { name: 'split wood', color: [0.63, 0.46, 0.27], rough: 0.9 } },
  glass: { dense: 2500, pieces: 40, inside: { name: 'glass edge', color: [0.60, 0.85, 0.78], rough: 0.1 } },
};
const LIMITS = { triangles: 60000, pieces: 60 };
// so many real corners of each piece stand in the rules: WRECK_CORNERS in kit/wreck.blood
const CORNERS = 32;
// a shard of a pane larger than this share of its square can break once more where it lands
const SECOND = 0.075;
const no = (what, fix) => Object.assign(stopped(what, fix), { what });

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mixed = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
// one by one, for a list of 100,000 is too long for one call of Math.min
const lowest = (l) => l.reduce((a, b) => Math.min(a, b), Infinity), highest = (l) => l.reduce((a, b) => Math.max(a, b), -Infinity);
export const dice = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** From -1 to 1, by chance, the same for the same three whole numbers. */
function wavyAt([x, y, z], own) { let h = Math.imul(x, 0x2c1b3c6d) ^ Math.imul(y, 0x297a2d39) ^ Math.imul(z + own * 101, 0x1b56c4e9); h = Math.imul(h ^ (h >>> 15), 0x35a7bd43); h ^= h >>> 13; return (h & 0xffff) / 32767.5 - 1; }
/** From -1 to 1, smooth, and a little over one wave for each whole step of a place. */
function wavy(p, own = 0) {
  const c = p.map(Math.floor), f = p.map((x, k) => { const d = x - c[k]; return d * d * (3 - 2 * d); });
  let all = 0;
  for (let i = 0; i < 8; i++) { const o = [i & 1, (i >> 1) & 1, i >> 2]; all += o.reduce((s, x, k) => s * (x ? f[k] : 1 - f[k]), 1) * wavyAt([c[0] + o[0], c[1] + o[1], c[2] + o[2]], own); }
  return all;
}

/** How high a broken stone stands at a place, from -1 to 1 or so: small flat bits, each tilted its own way, with an edge where two meet. */
function ledges(p, own) {
  const c = p.map(Math.floor), chance = (q, k) => wavyAt(q, own * 8 + k);
  let best = Infinity, high = 0;
  for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) {
    const q = [c[0] + x, c[1] + y, c[2] + z], d = q.map((e, k) => p[k] - e - 0.5 - 0.42 * chance(q, k)), far = dot(d, d);
    if (far < best) { best = far; high = 0.45 * chance(q, 3) + 1.3 * (d[0] * chance(q, 4) + d[1] * chance(q, 5) + d[2] * chance(q, 6)); }
  }
  return high;
}

// ---- reading: every triangle where its node puts it. at: the places, joined where they are the same. A triangle: { v: three of them, n, uv, m: material, cut: -1 }
const times = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const matrixOf = ({ matrix, translation: t = [0, 0, 0], rotation: [x, y, z, w] = [0, 0, 0, 1], scale: s = [1, 1, 1] }) => matrix ?? [
  (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0, 2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
  2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1];
function solidOf(glb) {
  const { json } = glb, packed = (json.extensionsRequired ?? []).filter((e) => /draco|meshopt/i.test(String(e)));
  if (packed.length) throw no(`its triangles are packed (${packed.join(', ')})`, 'Export it without compression.');
  if (json.skins?.length) throw no('it has a skeleton', 'Only things that stand stiff can be cracked: export it without its skeleton.');
  const raw = [], seen = new Set(), first = json.scenes?.[json.scene ?? 0]?.nodes ?? (json.nodes ?? []).map((_, i) => i);
  const walk = (i, up) => {
    const node = json.nodes?.[i];
    if (!node || seen.has(i)) return;
    seen.add(i);
    const w = times(up, matrixOf(node)), [a, b, c] = [w.slice(0, 3), w.slice(4, 7), w.slice(8, 11)], mirrored = dot(a, cross(b, c)) < 0, bend = [cross(b, c), cross(c, a), cross(a, b)].map((v) => v.map((x) => (mirrored ? -x : x)));
    for (const p of json.meshes?.[node.mesh]?.primitives ?? []) {
      if ((p.mode ?? 4) !== 4) throw no('a part of it is made of lines, points or strips', 'Export it as plain triangles.');
      const at = numbers(glb, p.attributes.POSITION, 'its places').out, n = p.attributes.NORMAL === undefined ? null : numbers(glb, p.attributes.NORMAL, 'its normals').out, uv = p.attributes.TEXCOORD_0 === undefined ? null : numbers(glb, p.attributes.TEXCOORD_0, 'its picture places').out;
      const order = p.indices === undefined ? Array.from({ length: at.length / 3 }, (_, k) => k) : numbers(glb, p.indices, 'its triangles').out;
      for (let t = 0; t + 2 < order.length; t += 3) {
        const own = mirrored ? [order[t], order[t + 2], order[t + 1]] : [order[t], order[t + 1], order[t + 2]];
        if (own.some((k) => !(k * 3 + 2 < at.length))) throw no('a triangle names a corner that isn\'t there', 'Export the file again.');
        const places = own.map((k) => [0, 1, 2].map((r) => w[r] * at[k * 3] + w[4 + r] * at[k * 3 + 1] + w[8 + r] * at[k * 3 + 2] + w[12 + r])), flat = unit(cross(sub(places[1], places[0]), sub(places[2], places[0])));
        if (places.flat().some((x) => !Number.isFinite(x))) throw no('one of its corners is no number', 'Export the file again.');
        raw.push({ places, n: own.map((k) => (n ? unit([0, 1, 2].map((r) => bend[0][r] * n[k * 3] + bend[1][r] * n[k * 3 + 1] + bend[2][r] * n[k * 3 + 2])) : flat)), uv: own.map((k) => (uv ? [uv[k * 2], uv[k * 2 + 1]] : [0, 0])), m: p.material ?? -1 });
      }
    }
    for (const k of node.children ?? []) walk(k, w);
  };
  for (const i of first) walk(i, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  if (!raw.length) throw no('there is nothing to see in it', 'Export the model with its mesh.');
  if (raw.length > LIMITS.triangles) throw no(`it has ${raw.length} triangles`, `At most ${LIMITS.triangles}: 5000 are plenty for a thing that breaks.`);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const t of raw) for (const p of t.places) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  const size = Math.max(...sub(hi, lo)), grid = size * 1e-5, known = new Map(), at = [];
  // a seam of the pictures has its corners twice, at the same place: here they are one
  const idOf = (p) => { const key = p.map((x) => Math.round(x / grid)).join(); let i = known.get(key); if (i === undefined) { i = at.length; known.set(key, i); at.push(p); } return i; };
  const tris = raw.map((t) => ({ v: t.places.map(idOf), n: t.n, uv: t.uv, m: t.m, cut: -1 })).filter(({ v: [a, b, c] }) => a !== b && b !== c && c !== a);
  return { at, tris, lo, hi, size };
}

// ---- closed or not. An edge is right when as many triangles go along it one way as the other
function openEdges(tris) {
  const n = new Map();
  for (const { v } of tris) for (let k = 0; k < 3; k++) { const x = v[k], y = v[(k + 1) % 3], key = x < y ? `${x},${y}` : `${y},${x}`; n.set(key, (n.get(key) ?? 0) + (x < y ? 1 : -1)); }
  const out = [];
  for (const [key, many] of n) for (let i = 0; i < Math.abs(many); i++) { const [x, y] = key.split(',').map(Number); out.push(many > 0 ? [x, y] : [y, x]); }
  return out;
}
const volumeOf = (at, tris) => { let v = 0; for (const { v: [a, b, c] } of tris) v += dot(at[a], cross(at[b], at[c])); return v / 6; };

/** Loops out of steps from corner to corner. As many come in as go out everywhere, so it always closes. */
function loopsOf(steps) {
  const out = new Map(), all = [];
  for (const [a, b] of steps) { if (!out.has(a)) out.set(a, []); out.get(a).push(b); }
  for (const [first, list] of out) while (list.length) {
    const loop = [];
    let at = first;
    do { loop.push(at); const next = out.get(at); if (!next?.length) return null; at = next.pop(); } while (at !== first);
    all.push(loop);
  }
  return all;
}
const side2 = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
/** The same surface with its inner edges turned until no triangle is thinner than it has to be (Delaunay). A cut is bent in the end: three neighbouring corners of its rim would
 *  lie in the surface of the piece beside it there, and a flap of broken stuff would show through paint that nobody has hit. */
function plump(tris, flat) {
  const over = new Map(), name = (a, b) => `${a},${b}`, place = (t, i) => { for (let k = 0; k < 3; k++) over.set(name(t[k], t[(k + 1) % 3]), i); }, left = [];
  tris.forEach(place);
  for (const t of tris) for (let k = 0; k < 3; k++) if (t[k] < t[(k + 1) % 3]) left.push([t[k], t[(k + 1) % 3]]);
  const angle = (o, a, b) => { const [p, q, r] = [flat(o), flat(a), flat(b)]; return Math.atan2(Math.abs(side2(p, q, r)), (q[0] - p[0]) * (r[0] - p[0]) + (q[1] - p[1]) * (r[1] - p[1])); };
  for (let turns = 40 * tris.length; left.length && turns > 0; turns--) {
    const [a, b] = left.pop(), i = over.get(name(a, b)), j = over.get(name(b, a));
    if (i === undefined || j === undefined || i === j) continue;
    const c = tris[i].find((x) => x !== a && x !== b), d = tris[j].find((x) => x !== a && x !== b);
    if (c === d || over.has(name(c, d)) || over.has(name(d, c)) || angle(c, a, b) + angle(d, a, b) < Math.PI + 1e-9) continue;
    const [A, B, C, D] = [a, b, c, d].map(flat);
    if (!(side2(C, A, D) > 0 && side2(D, B, C) > 0)) continue;
    over.delete(name(a, b)); over.delete(name(b, a));
    tris[i] = [c, a, d]; tris[j] = [d, b, c];
    place(tris[i], i); place(tris[j], j);
    left.push([a, d], [d, b], [b, c], [c, a]);
  }
  return tris;
}
/** After `plump`, which sees wood with its grain shortened: there a hair along a rim may look well shaped. This one goes by what a triangle is in metres. An edge is turned only when the
 *  thinner one of its two triangles gets thicker by it, so it comes to an end; and the thinnest goes first, by its place, so both sides of a crack do the same. */
function thicker(tris, flat, at, thin) {
  const over = new Map(), name = (a, b) => `${a},${b}`, place = (t, i) => { for (let k = 0; k < 3; k++) over.set(name(t[k], t[(k + 1) % 3]), i); };
  const high = ([a, b, c]) => { const [u, v, w] = [sub(at[b], at[a]), sub(at[c], at[b]), sub(at[a], at[c])]; return len(cross(u, v)) / (Math.max(len(u), len(v), len(w)) || 1); };
  const spot = (t) => t.map((i) => at[i].map((x) => Math.round(x * 1e6)).join()).sort().join(' ');
  tris.forEach(place);
  for (let turn = 0, more = true; more && turn < 30; turn++) {
    more = false;
    const list = tris.map((t, i) => ({ i, t, h: Math.round(high(t) * 1e8) })).filter((x) => x.h < thin * 1e8).map((x) => ({ ...x, s: spot(x.t) })).sort((x, y) => x.h - y.h || (x.s < y.s ? -1 : x.s > y.s ? 1 : 0));
    for (const { i, t } of list) {
      if (tris[i] !== t) continue;
      let best = null;
      for (let k = 0; k < 3; k++) {
        const [a, b, c] = [t[k], t[(k + 1) % 3], t[(k + 2) % 3]], j = over.get(name(b, a));
        if (j === undefined || j === i) continue;
        const d = tris[j].find((x) => x !== a && x !== b), [A, B, C, D] = [a, b, c, d].map(flat);
        if (c === d || over.has(name(c, d)) || over.has(name(d, c)) || !(side2(C, A, D) > 0 && side2(D, B, C) > 0)) continue;
        const now = Math.min(high(t), high(tris[j])), then = Math.min(high([c, a, d]), high([d, b, c]));
        if (then > now * 1.01 + 1e-9 && then > (best?.then ?? 0)) best = { a, b, c, d, j, then };
      }
      if (!best) continue;
      const { a, b, c, d, j } = best;
      over.delete(name(a, b)); over.delete(name(b, a));
      tris[i] = [c, a, d]; tris[j] = [d, b, c];
      place(tris[i], i); place(tris[j], j);
      more = true;
    }
  }
  return tris;
}
/** Triangles over loops that lie flat, with holes. A corner stays who it is, so the rim fits the net, however the triangles inside turn out. */
function covered(rings, place) {
  const placed = new Map(), flat = (i) => { let p = placed.get(i); if (!p) { p = place(i); placed.set(i, p); } return p; };
  const area = (l) => { let s = 0; for (let i = 0; i < l.length; i++) { const p = flat(l[i]), q = flat(l[(i + 1) % l.length]); s += p[0] * q[1] - p[1] * q[0]; } return s / 2; };
  const within = (p, l) => { let odd = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const a = flat(l[i]), b = flat(l[j]); if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) odd = !odd; } return odd; };
  const outer = [], holes = [], out = [];
  for (const l of rings) if (l.length > 2) { const a = area(l); (a >= 0 ? outer : holes).push({ l, a, holes: [] }); }
  for (const h of holes) { const own = outer.filter((o) => within(flat(h.l[0]), o.l)).sort((x, y) => x.a - y.a)[0]; if (own) own.holes.push(h.l); else outer.push(h); }
  for (const o of outer) {
    let l = [...o.l];
    for (const h of o.holes) {
      // joined by the shortest bridge that crosses nothing
      const pairs = [];
      for (let i = 0; i < l.length; i++) for (let j = 0; j < h.length; j++) { const p = flat(l[i]), q = flat(h[j]); pairs.push([(p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2, i, j]); }
      pairs.sort((x, y) => x[0] - y[0]);
      const crosses = (a, b, ring) => { const p = flat(a), q = flat(b); for (let i = 0; i < ring.length; i++) { const c = ring[i], d = ring[(i + 1) % ring.length]; if (c === a || c === b || d === a || d === b) continue; const r = flat(c), s = flat(d); if (side2(p, q, r) * side2(p, q, s) < 0 && side2(r, s, p) * side2(r, s, q) < 0) return true; } return false; };
      const [, i, j] = pairs.slice(0, 500).find(([, x, y]) => !crosses(l[x], h[y], l) && !o.holes.some((k) => crosses(l[x], h[y], k))) ?? pairs[0];
      l = [...l.slice(0, i + 1), ...h.slice(j), ...h.slice(0, j + 1), ...l.slice(i)];
    }
    // How good an ear is hangs on its three corners alone, and one that is free stays free: so only the two beside the last one are looked at again, and those that it stood in
    const many = new Map(), pts = l.map(flat), ears = l.map(() => null);
    for (const v of l) many.set(v, (many.get(v) ?? 0) + 1);
    const look = (i) => {
      const n = l.length, h = (i + n - 1) % n, j = (i + 1) % n, a = l[h], b = l[i], c = l[j], p = pts[h], q = pts[i], r = pts[j], t = side2(p, q, r);
      if (t < 0) return { good: -Infinity, by: -1 };
      for (let m = 0; m < n; m++) { const k = l[m]; if (k === a || k === b || k === c) continue; const x = pts[m]; if (side2(p, q, x) >= 0 && side2(q, r, x) >= 0 && side2(r, p, x) >= 0) return { good: -Infinity, by: k }; }
      return { good: t / (Math.max((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2, (q[0] - r[0]) ** 2 + (q[1] - r[1]) ** 2, (r[0] - p[0]) ** 2 + (r[1] - p[1]) ** 2) || 1e-30), by: -1 };
    };
    for (let i = 0; i < l.length; i++) ears[i] = look(i);
    while (l.length > 3) {
      let pick = 0, most = -Infinity;
      for (let i = 0; i < l.length; i++) if (ears[i].good > most) { most = ears[i].good; pick = i; }
      const gone = l[pick];
      out.push([l[(pick + l.length - 1) % l.length], gone, l[(pick + 1) % l.length]]);
      for (const x of [l, pts, ears]) x.splice(pick, 1);
      many.set(gone, many.get(gone) - 1);
      const n = l.length, free = !many.get(gone), beside = [(pick + n - 1) % n, pick % n];
      for (let i = 0; i < n; i++) if (beside.includes(i) || (free && ears[i].by === gone)) ears[i] = look(i);
    }
    out.push(l);
  }
  return plump(out.filter(([a, b, c]) => a !== b && b !== c && c !== a), flat);
}

/** A broken face from its triangles: smooth within itself, for a cut is one gentle wave, and its stuff laid by place, in metres. So its triangles share their corners. */
function brokenFace(list, at, cut) {
  const ways = new Map(), flats = list.map(([x, y, z]) => cross(sub(at[y], at[x]), sub(at[z], at[x])));
  let all = [0, 0, 0];
  list.forEach((v, i) => { all = all.map((e, k) => e + flats[i][k]); for (const x of v) ways.set(x, (ways.get(x) ?? [0, 0, 0]).map((e, k) => e + flats[i][k])); });
  all = unit(all);
  for (const [x, n] of ways) ways.set(x, len(n) > 0 ? unit(n) : all);
  const a = unit(cross(Math.abs(all[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], all)), b = cross(all, a), laid = (i) => [dot(at[i], a), dot(at[i], b)];
  return list.map((v) => ({ v, n: v.map((x) => ways.get(x)), uv: v.map(laid), m: -2, cut }));
}
/** Keeps one side of a plane and closes the cut. `q`: the places in the space where the cut is straight, `at` the same ones in metres: both go halfway together.
 *  `low`: this side belongs to the seed with the smaller number; what lies right on the plane is the other's. So two neighbours never both have it, nor neither. */
function clipped(piece, n, d, low, cut) {
  const { at, q, tris } = piece, far = new Map(), s = (v) => { let x = far.get(v); if (x === undefined) { x = dot(q[v], n) - d; far.set(v, x); } return x; };
  const keep = (v) => (low ? s(v) < 0 : s(v) >= 0), made = new Map(), out = [], steps = [];
  const share = (a, b) => { const [x, y] = a < b ? [a, b] : [b, a], t = s(x) / (s(x) - s(y)); return a < b ? t : 1 - t; };
  const between = (a, b) => { const [x, y] = a < b ? [a, b] : [b, a], k = `${x},${y}`; let i = made.get(k); if (i === undefined) { const t = share(x, y); i = at.length; made.set(k, i); at.push(mixed(at[x], at[y], t)); q.push(mixed(q[x], q[y], t)); } return i; };
  for (const t of tris) {
    const k = t.v.map(keep), many = k.filter(Boolean).length;
    if (many === 3) { out.push(t); continue; }
    if (!many) continue;
    const i = many === 1 ? k.indexOf(true) : k.indexOf(false), [a, b, c] = [i, (i + 1) % 3, (i + 2) % 3], [x, y] = [between(t.v[a], t.v[b]), between(t.v[a], t.v[c])];
    const tb = share(t.v[a], t.v[b]), tc = share(t.v[a], t.v[c]), corner = (e) => ({ v: t.v[e], n: t.n[e], uv: t.uv[e] }), X = { v: x, n: mixed(t.n[a], t.n[b], tb), uv: mixed(t.uv[a], t.uv[b], tb) }, Y = { v: y, n: mixed(t.n[a], t.n[c], tc), uv: mixed(t.uv[a], t.uv[c], tc) };
    const put = (...l) => out.push({ v: l.map((e) => e.v), n: l.map((e) => e.n), uv: l.map((e) => e.uv), m: t.m, cut: t.cut, src: t.src });
    if (many === 1) { put(corner(a), X, Y); steps.push([y, x]); } else { put(X, corner(b), corner(c)); put(X, corner(c), Y); steps.push([x, y]); }
  }
  if (!steps.length) return { at, q, tris: out };
  const rings = loopsOf(steps);
  if (!rings) throw no('a cut through it doesn\'t close', 'Its triangles run into each other. Take another --seed, or export it as one clean solid.');
  const up = unit(low ? n : n.map((x) => -x)), u = unit(cross(Math.abs(up[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], up)), w = cross(up, u);
  out.push(...brokenFace(covered(rings, (i) => [dot(q[i], u), dot(q[i], w)]), at, cut));
  return { at, q, tris: out };
}

/** A piece falls into as many as aren't joined with each other. */
function apart(tris) {
  const up = new Map(), root = (x) => { while (up.get(x) !== x) { up.set(x, up.get(up.get(x))); x = up.get(x); } return x; };
  for (const { v } of tris) for (const x of v) if (!up.has(x)) up.set(x, x);
  for (const { v: [a, b, c] } of tris) { up.set(root(a), root(b)); up.set(root(b), root(c)); }
  const all = new Map();
  for (const t of tris) { const r = root(t.v[0]); if (!all.has(r)) all.set(r, []); all.get(r).push(t); }
  return [...all.values()];
}

/** The box round some places that lies along them: its middle, half its size, and how it is turned (x, y, z, w). */
export function boxOf(points) {
  const n = points.length, mid = [0, 1, 2].map((k) => points.reduce((s, p) => s + p[k], 0) / n), c = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of points) { const d = sub(p, mid); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) c[i][j] += d[i] * d[j]; }
  // Jacobi's turns: the ways along which the places are strewn
  const w = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let round = 0; round < 24; round++) for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
    if (Math.abs(c[i][j]) < 1e-18) continue;
    const a = 0.5 * Math.atan2(2 * c[i][j], c[i][i] - c[j][j]), [co, si] = [Math.cos(a), Math.sin(a)];
    for (let k = 0; k < 3; k++) { const [x, y] = [c[k][i], c[k][j]]; c[k][i] = co * x + si * y; c[k][j] = co * y - si * x; }
    for (let k = 0; k < 3; k++) { const [x, y] = [c[i][k], c[j][k]]; c[i][k] = co * x + si * y; c[j][k] = co * y - si * x; }
    for (let k = 0; k < 3; k++) { const [x, y] = [w[i][k], w[j][k]]; w[i][k] = co * x + si * y; w[j][k] = co * y - si * x; }
  }
  const spread = (axes) => { const lo = axes.map((a) => lowest(points.map((p) => dot(p, a)))), hi = axes.map((a) => highest(points.map((p) => dot(p, a)))); return { axes, lo, hi, room: hi.reduce((s, x, i) => s * Math.max(1e-6, x - lo[i]), 1) }; };
  let [x, y] = [unit(w[0]), unit(w[1])];
  const own = spread([x, y, cross(x, y)]), plain = spread([[1, 0, 0], [0, 1, 0], [0, 0, 1]]), { axes, lo, hi } = plain.room <= own.room * 1.02 ? plain : own;
  const at = [0, 1, 2].map((k) => axes.reduce((s, a, i) => s + a[k] * (lo[i] + hi[i]) / 2, 0));
  return { mid: at, half: hi.map((h, i) => (h - lo[i]) / 2), turn: turnOf(axes) };
}
function turnOf([x, y, z]) {
  const t = x[0] + y[1] + z[2];
  let q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  else if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  else if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  else { const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; }
  const l = Math.hypot(...q);
  return q.map((v) => v / l);
}

/** The solids of a file, each cut by itself: a lid, a handle. A shell that looks inwards is a hollow, and belongs to the smallest solid round it. */
function solidsOf(net) {
  const all = apart(net.tris).map((tris) => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const { v } of tris) for (const i of v) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], net.at[i][k]); hi[k] = Math.max(hi[k], net.at[i][k]); } return { tris, lo, hi, volume: volumeOf(net.at, tris) }; });
  const solids = all.filter((s) => s.volume > 0).sort((a, b) => b.volume - a.volume);
  for (const h of all) if (h.volume <= 0) {
    const round = solids.filter((s) => s.volume > -h.volume && [0, 1, 2].every((k) => s.lo[k] <= h.lo[k] && s.hi[k] >= h.hi[k])).at(-1);
    if (!round) throw no('a part of it looks inwards', 'Turn its faces outwards in the program that made it.');
    round.tris = [...round.tris, ...h.tris];
  }
  return solids.map((s) => s.tris);
}
/** Solids that touch each other hold together there, as a handle on its door: one joint between the two pieces that are nearest. What stands apart stays apart. */
function glued(pieces, joints, size) {
  const many = 1 + Math.max(...pieces.map((p) => p.parts[0].solid)), corners = pieces.map((p) => { const seen = new Map(); for (const c of p.parts) for (const t of c.tris) for (const v of t.v) seen.set(c.at[v].join(), c.at[v]); return [...seen.values()]; });
  for (let s = 1; s < many; s++) {
    let best = null;
    for (const [i, p] of pieces.entries()) if (p.parts[0].solid === s) for (const [j, q] of pieces.entries()) if (q.parts[0].solid < s) for (const x of corners[i]) for (const y of corners[j]) { const d = len(sub(x, y)); if (!best || d < best.d) best = { d, i, j, x, y }; }
    if (!best || best.d > size * 0.03) continue;
    const [a, b] = [best.i, best.j].sort((x, y) => x - y), area = Math.min(...[best.i, best.j].map((k) => pieces[k].volume ** (2 / 3))) * 0.5, way = sub(boxOf(corners[b]).mid, boxOf(corners[a]).mid);
    joints.push({ a, b, at: mixed(best.x, best.y, 0.5), normal: len(way) > 1e-9 ? unit(way) : [0, 1, 0], area });
  }
  return joints.sort((x, y) => x.a - y.a || x.b - y.b);
}
// ---- seeds: on the skin for what is hollow or thin, all through it for what is solid
function seedsOf(q, tris, many, r, solid, flat = null) {
  const areas = tris.map(({ v: [a, b, c] }) => len(cross(sub(q[b], q[a]), sub(q[c], q[a])))), sum = areas.reduce((x, y) => x + y, 0);
  const onSkin = () => { let x = r() * sum, i = 0; while (i < areas.length - 1 && (x -= areas[i]) > 0) i++; let [u, v] = [r(), r()]; if (u + v > 1) [u, v] = [1 - u, 1 - v]; const [a, b, c] = tris[i].v.map((k) => q[k]); return [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * u + (c[k] - a[k]) * v); };
  // halfway between two places on the skin that see each other through the solid is near enough to inside: seeds may lie anywhere
  const any = solid ? () => mixed(onSkin(), onSkin(), 0.3 + 0.4 * r()) : onSkin;
  // a board or a tile breaks right through: with one seed on its front and the next on its back it would be split into two thin boards
  const spot = flat ? () => { const p = any(); p[flat.axis] = flat.mid + (p[flat.axis] - flat.mid) * 0.15; return p; } : any;
  const seeds = [spot()];
  // the fewer it chooses from, the more uneven they lie: some pieces large, some small
  while (seeds.length < many) { let best = null, far = -1; for (let i = 0; i < 5; i++) { const p = spot(), d = Math.min(...seeds.map((s) => len(sub(p, s)))); if (d > far) { far = d; best = p; } } seeds.push(best); }
  return seeds;
}

/** The strips that wood tears in, side by side across the grain: how far each one's end lies from where a smooth cut would be. Between two strips it goes from one to the other within
 *  a hair's breadth, and every strip ends a little slanted. `at`: where the one and the other begin and end, along `across`. */
function stripsOf(net, axis, seed) {
  const r = dice(seed * 6007 + 29), spread = sub(net.hi, net.lo), [wide, thin] = [0, 1, 2].filter((k) => k !== axis).sort((a, b) => spread[b] - spread[a] || a - b);
  // leaning, so that a strip is not as wide before as behind
  const across = (o) => o[wide] + 0.45 * o[thin], all = net.at.map(across), [from, to] = [lowest(all), highest(all)], one = Math.min(0.034, spread[wide] / 7), flank = one * 0.07, most = Math.min(0.085, spread[axis] * 0.045);
  const at = [], high = [], side = [], put = (u, h, flanks) => { at.push(u); high.push(h); side.push(flanks); };
  let last = 0;
  for (let u = from - one * r(); u < to + one;) {
    const w = one * (0.45 + 1.2 * r()), end = u + w - flank;
    let h = (r() * 2 - 1) * most;
    if (Math.abs(h - last) < most * 0.45) h = last > 0 ? last - most * (0.5 + 0.5 * r()) : last + most * (0.5 + 0.5 * r());
    const lean = (r() - 0.5) * 0.9 * w, slope = (x) => h + lean * (2 * (x - u) / (end - u) - 1);
    put(u, slope(u), false);
    // small teeth all along its end, and now and then a single fibre that stands out far
    for (let x = u + one * (0.08 + 0.2 * r()); x < end - one * 0.07; x += one * (0.08 + 0.2 * r())) {
      const thin = one * 0.05;
      if (r() < 0.24 && x + 2 * thin < end - one * 0.05) { const far = (r() < 0.5 ? -1 : 1) * most * (0.15 + 0.3 * r()); put(x, slope(x), false); put(x + thin, slope(x) + far, false); put(x + 2 * thin, slope(x), false); x += 2 * thin; } else put(x, slope(x) + (r() * 2 - 1) * most * 0.13, false);
    }
    put(end, slope(end), true);
    last = h; u += w;
  }
  const shift = (u) => { let a = 0, b = at.length - 1; if (u <= at[0]) return high[0]; if (u >= at[b]) return high[b]; while (b - a > 1) { const m = (a + b) >> 1; if (at[m] <= u) a = m; else b = m; } return high[a] + (high[b] - high[a]) * (u - at[a]) / (at[b] - at[a]); };
  // and where a place lies across the grain for the cut: nearly the same all over a strip, so a slanting cut stays level in it and goes on along the grain beside it
  const lies = [at[0]];
  for (let k = 1, saved = 0; k < at.length; k++) { const d = at[k] - at[k - 1]; if (side[k - 1]) { lies.push(lies[k - 1] + d + saved); saved = 0; } else { lies.push(lies[k - 1] + 0.08 * d); saved += 0.92 * d; } }
  const over = (xs, ys, x) => { let a = 0, b = xs.length - 1; if (x <= xs[0]) return ys[0] + x - xs[0]; if (x >= xs[b]) return ys[b] + x - xs[b]; while (b - a > 1) { const m = (a + b) >> 1; if (xs[m] <= x) a = m; else b = m; } return ys[a] + (ys[b] - ys[a]) * (x - xs[a]) / (xs[b] - xs[a]); };
  return { at, lies, across, shift, most, wide, step: (u) => over(at, lies, u), stepBack: (s) => over(lies, at, s), lean: (o) => 0.45 * o[thin] };
}
/** Triangles cut into slices by many parallel scores, each at once into all of its slices: one score after the other would make fans that multiply. `s`: how far across each corner lies,
 *  `us`: the scores, rising. `made(a, b, share, u)` adds a corner between two others, and both triangles at an edge get the same. `slice(k)` of a triangle: in front of how many scores it lies. */
function sliced(tris, s, us, made) {
  const tiny = 1e-7, known = new Map(), out = [], first = (x) => { let a = 0, b = us.length; while (a < b) { const m = (a + b) >> 1; if (us[m] > x) b = m; else a = m + 1; } return a; };
  // the new corners on an edge, from its lower number to its higher one
  const rungs = (a, b) => {
    const k = `${a},${b}`;
    let l = known.get(k);
    if (!l) {
      l = [];
      const [lo, hi] = s[a] < s[b] ? [s[a], s[b]] : [s[b], s[a]];
      for (let i = first(lo + tiny); i < us.length && us[i] < hi - tiny; i++) { const share = (us[i] - s[a]) / (s[b] - s[a]); l.push({ v: made(a, b, share, us[i]), share, s: us[i] }); }
      if (s[a] > s[b]) l.reverse();
      known.set(k, l);
    }
    return l;
  };
  for (const t of tris) {
    const far = t.v.map((v) => s[v]), [lo, hi] = [Math.min(...far), Math.max(...far)], from = first(lo + tiny);
    if (!(us[from] < hi - tiny)) { out.push({ ...t, slice: first((lo + hi) / 2) }); continue; }
    const ring = [];
    for (let k = 0; k < 3; k++) {
      const [a, b] = [t.v[k], t.v[(k + 1) % 3]], e = (k + 1) % 3, l = a < b ? rungs(a, b) : [...rungs(b, a)].reverse();
      ring.push({ v: a, n: t.n[k], uv: t.uv[k], s: s[a] });
      for (const x of l) { const m = a < b ? x.share : 1 - x.share; ring.push({ v: x.v, n: mixed(t.n[k], t.n[e], m), uv: mixed(t.uv[k], t.uv[e], m), s: x.s }); }
    }
    for (let i = from; i <= us.length; i++) {
      const [low, high] = [i === from ? -Infinity : us[i - 1], i < us.length && us[i] < hi - tiny ? us[i] : Infinity], l = ring.filter((x) => x.s >= low - tiny && x.s <= high + tiny);
      for (let k = 2; k < l.length; k++) { const c = [l[0], l[k - 1], l[k]]; out.push({ ...t, v: c.map((x) => x.v), n: c.map((x) => x.n), uv: c.map((x) => x.uv), slice: i }); }
      if (high === Infinity) break;
    }
  }
  return out;
}
/** The skin with a corner wherever a score runs over one of its edges. What isn't needed goes again when the skin of each piece is laid from its rim. */
function scored(net, strips) {
  const at = [...net.at], s = at.map(strips.across);
  return { ...net, at, tris: sliced(net.tris, s, strips.at, (a, b, m) => at.push(mixed(at[a], at[b], m)) - 1) };
}
/** The broken faces of a piece, scored too: in the bent space of the cut they are flat, but in truth they go up and down like stairs, a step at each score. Each triangle then lies on one
 *  step: `step` says on which. */
function stepped(piece, strips, back) {
  const at = [...piece.at], q = [...piece.q], s = q.map(strips.across), broken = piece.tris.filter((t) => t.cut >= 0), edges = new Map(), inner = new Set(), faces = new Map(), out = piece.tris.filter((t) => !(t.cut >= 0));
  for (const { v, cut } of broken) for (let k = 0; k < 3; k++) { const [a, b] = [v[k], v[(k + 1) % 3]], e = a < b ? `${a},${b}` : `${b},${a}`, l = edges.get(e); if (l) l.push(cut); else edges.set(e, [cut]); }
  const cut = sliced(broken, s, strips.lies, (a, b, m) => { const l = edges.get(`${a},${b}`), i = at.length; q.push(mixed(q[a], q[b], m)); at.push(back(q[i])); if (l.length === 2 && l[0] === l[1]) inner.add(i); return i; });
  for (const t of cut) { const k = `${t.cut},${t.slice}`, l = faces.get(k); if (l) l.push(t); else faces.set(k, [t]); }
  for (const list of faces.values()) {
    // each step from its rim alone: new corners in the middle of a face stand in a straight line, and nobody needs them
    const sum = new Map(), on = new Map(), steps = [];
    let up = [0, 0, 0];
    for (const { v } of list) {
      const n = cross(sub(q[v[1]], q[v[0]]), sub(q[v[2]], q[v[0]])); up = up.map((e, k) => e + n[k]);
      for (let k = 0; k < 3; k++) { const a = v[k], b = v[(k + 1) % 3], e = a < b ? `${a},${b}` : `${b},${a}`; sum.set(e, (sum.get(e) ?? 0) + (a < b ? 1 : -1)); }
    }
    for (const [e, many] of sum) { const [a, b] = e.split(',').map(Number), [x, y] = many > 0 ? [a, b] : [b, a]; for (let k = 0; k < Math.abs(many); k++) if (inner.has(x)) on.set(x, y); else steps.push([x, y]); }
    for (const l of steps) for (let k = 0; inner.has(l[1]) && k < inner.size; k++) l[1] = on.get(l[1]);
    const real = steps.filter(([a, b]) => a !== b), rings = real.length ? loopsOf(real) : [];
    if (!rings) throw no('a torn face doesn\'t close', 'Take another --seed.');
    if (!(len(up) > 0) || !rings.length) continue;
    up = unit(up);
    const u = unit(cross(Math.abs(up[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], up)), w = cross(up, u);
    out.push(...brokenFace(covered(rings, (i) => [dot(q[i], u), dot(q[i], w)]), at, list[0].cut).map((x) => ({ ...x, step: list[0].slice })));
  }
  return { at, q, tris: out };
}

/** Which joint lies behind an edge of a broken face, or none: `(number of the piece, its cell, triangle, which of its edges)`. */
function joined(pieces, joints) {
  const cellOf = new Map();
  pieces.forEach((p, i) => p.parts.forEach((c) => { if (!cellOf.has(c.cell)) cellOf.set(c.cell, new Set()); cellOf.get(c.cell).add(i); }));
  const which = new Map(joints.map((j, k) => [`${j.a},${j.b}`, k]));
  // a cell can have fallen into several pieces: the one on the other side is that which has both ends of the edge as well
  const spot = (x) => x.map((e) => Math.round(e * 1e6)).join(','), corners = pieces.map((p) => { const all = new Set(); for (const c of p.parts) for (const t of c.tris) if (t.cut >= 0) for (const v of t.v) all.add(spot(c.at[v])); return all; });
  return (i, c, t, k) => {
      const ends = [spot(c.at[t.v[k]]), spot(c.at[t.v[(k + 1) % 3]])], beside = [...cellOf.get(t.cut) ?? []].filter((o) => o !== i), meets = beside.filter((o) => ends.every((e) => corners[o].has(e))), others = meets.length ? meets : beside, j = others.map((o) => which.get(i < o ? `${i},${o}` : `${o},${i}`)).filter((x) => x !== undefined);
    const a = c.at[t.v[k]];
    return j.length ? j.sort((x, y) => len(sub(joints[x].at, a)) - len(sub(joints[y].at, a)))[0] : null;
  };
}

/** An old crack in a stone: walls of its skin that face each other across a narrow gap. What is halfway between them lies nearly in a plane, and there it splits, for there the least
 *  of it still holds. Gives that plane, and by how much the crack leaves it at each place along it. Null: it has none, or what it has is a pit or a notch. `place`: where a point is cut. */
function fissureOf(net, place) {
  const wide = net.size * 0.06, walls = net.tris.map(({ v }) => { const [a, b, c] = v.map((k) => net.at[k]), n = cross(sub(b, a), sub(c, a)); return { a, e: sub(b, a), f: sub(c, a), n: unit(n), area: len(n) / 2, mid: [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3), far: 0 }; }).filter((w) => w.area > 0);
  for (const w of walls) w.far = Math.max(len(sub(w.a, w.mid)), len(sub(w.mid, w.a.map((x, k) => x + w.e[k]))), len(sub(w.mid, w.a.map((x, k) => x + w.f[k]))));
  // who can be near whom: by boxes as wide as the gap may be. The few triangles that are larger than one are looked at every time
  const boxes = new Map(), great = [], box = (p) => p.map((x) => Math.floor(x / wide)), beside = [-2, -1, 0, 1, 2];
  for (const w of walls) { if (w.far > wide) { great.push(w); continue; } const k = box(w.mid).join(), l = boxes.get(k); if (l) l.push(w); else boxes.set(k, [w]); }
  const around = new Map(), nearTo = (p) => { const [x, y, z] = box(p), k = `${x},${y},${z}`; let l = around.get(k); if (!l) { l = [...great]; for (const i of beside) for (const j of beside) for (const m of beside) { const own = boxes.get(`${x + i},${y + j},${z + m}`); if (own) for (const w of own) l.push(w); } around.set(k, l); } return l; };
  const gaps = [];
  for (const w of walls) {
    let near = wide;
    for (const o of nearTo(w.mid)) {
      if (dot(w.n, o.n) > -0.7 || len(sub(o.mid, w.mid)) > near + o.far) continue;
      const h = cross(w.n, o.f), d = dot(o.e, h); if (Math.abs(d) < 1e-12) continue;
      const s = sub(w.mid, o.a), u = dot(s, h) / d, q = cross(s, o.e), v = dot(w.n, q) / d, t = dot(o.f, q) / d;
      if (u >= 0 && v >= 0 && u + v <= 1 && t > 1e-6 && t < near) near = t;
    }
    if (near < wide) gaps.push({ at: place(w.mid.map((x, k) => x + w.n[k] * near / 2)), area: w.area, n: w.n });
  }
  const sum = gaps.reduce((a, g) => a + g.area, 0);
  if (gaps.length < 12 || sum < net.size ** 2 * 0.02) return null;
  const mid = [0, 1, 2].map((k) => gaps.reduce((a, g) => a + g.at[k] * g.area, 0) / sum), first = gaps.reduce((a, g) => (g.area > a.area ? g : a)).n;
  // across it: what most of its walls face, both ways the same, and then twice more square to where it lies
  let n = unit([0, 1, 2].map((k) => gaps.reduce((a, g) => a + g.n[k] * g.area * Math.sign(dot(g.n, first) || 1), 0)));
  const spreadBy = (way) => gaps.reduce((a, g) => a + g.area * dot(sub(g.at, mid), way) ** 2, 0) / sum, u = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = cross(n, u);
  for (const way of [u, v, u, v]) { let best = n, least = spreadBy(n); for (let i = -40; i <= 40; i++) { const m = unit(n.map((x, k) => x + way[k] * i * 0.01)), h = spreadBy(m); if (h < least) { least = h; best = m; } } n = best; }
  const a = unit(cross(n, u)), e = cross(a, n), long = Math.max(...[a, e].map((way) => { const l = gaps.map((g) => dot(g.at, way)); return highest(l) - lowest(l); }));
  if (long < net.size * 0.35 || Math.sqrt(spreadBy(n)) > net.size * 0.05) return null;
  const marks = gaps.map((g) => ({ x: dot(g.at, a), y: dot(g.at, e), off: dot(sub(g.at, mid), n), area: g.area / sum })), round = 2 * (net.size * 0.03) ** 2, near = 2 * (net.size * 0.007) ** 2;
  const broad = (x, y) => { let all = 0.0005, s = 0; for (const m of marks) { const w = m.area * Math.exp(-((x - m.x) ** 2 + (y - m.y) ** 2) / round); all += w; s += w * m.off; } return s / all; };
  // Broadly it goes on into the stone. Where the crack itself is, closely: it is narrow, and a cut that left it and came back would leave a tooth each time
  for (const m of marks) m.more = m.off - broad(m.x, m.y);
  const off = (o) => { const x = dot(o, a), y = dot(o, e); let all = 0, s = 0, most = 0; for (const m of marks) { const h = ((x - m.x) ** 2 + (y - m.y) ** 2) / near; if (h > 12) continue; const w = Math.exp(-h); most = Math.max(most, w); all += w * m.area; s += w * m.area * m.more; } return broad(x, y) + (all > 0 ? s / all * most : 0); };
  return { n, d: dot(mid, n), off };
}
/** All pieces of a solid: [{ at, tris }], each closed, `cut` of a triangle saying through which other piece's side it was made. */
function solidPieces(net, { as, pieces: many, grain, seed }) {
  const r = dice(seed * 7919 + 17), axis = { x: 0, y: 1, z: 2 }[grain], spread = sub(net.hi, net.lo), bends = as === 'stone';
  const waves = bends ? Array.from({ length: 5 }, () => { const k = [0, 1, 2].map(() => (r() - 0.5) * 22 / net.size); return { k, f: r() * 6.283, way: [0, 1, 2].map(() => (r() - 0.5) * 0.2 / (len(k) * 5 || 1)) }; }) : [];
  // along the grain everything is squeezed, so pieces come out long; cut there, and measured here
  const bent = (p) => { const o = [0, 0, 0]; for (const w of waves) { const h = Math.sin(dot(p, w.k) + w.f); for (let k = 0; k < 3; k++) o[k] += w.way[k] * h; } return o; }, squeezed = as === 'wood' ? Math.max(3, spread[axis] / Math.max(...spread.filter((_, k) => k !== axis)) * 5) : 1;
  // stone breaks in a rough line, too. Each of the three numbers of a place is shifted by where it lies by the other two, one after the other: so the way back is exact
  const jag = (o, k) => { const a = o.map((x, e) => (e === k ? 0 : x / net.size)); return net.size * (0.014 * wavy(a.map((x) => x / 0.075), 11 + k) + 0.009 * wavy(a.map((x) => x / 0.032), 14 + k)); };
  // Wood tears in strips: each ends at another height than the one beside it, with straight sides along the grain. That only shifts a place along the grain, by where it is
  // across it, so the way back is exact. And between two scores the shift is even, so a cut through triangles that end at them is exact as well
  const strips = as === 'wood' ? stripsOf(net, axis, seed) : null;
  const torn = (o) => (strips ? strips.shift(strips.across(o)) : 0);
  // an old crack is pulled straight by how far it leaves its plane: that hangs only on where a place lies along the plane, so here, too, the way back is exact
  const rugged = (p) => { const o = bent(p).map((x, k) => x + p[k]); if (as === 'stone') for (let k = 0; k < 3; k++) o[k] += jag(o, k); return o; }, old = as === 'stone' ? fissureOf(net, rugged) : null;
  const pulled = (o, by) => { if (!old) return o; const h = old.off(o) * by; return o.map((x, k) => x + old.n[k] * h); };
  const straight = (p) => { const o = pulled(rugged(p), -1); o[axis] = (o[axis] + torn(o)) / squeezed; if (strips) o[strips.wide] = strips.step(strips.across(o)) - strips.lean(o); return o; };
  // the way back to the real place: what the waves add is small and gentle, so taking it off again and again closes in on it
  const back = (q) => { const o = [...q]; if (strips) o[strips.wide] = strips.stepBack(strips.across(o)) - strips.lean(o); o[axis] = o[axis] * squeezed - torn(o); if (old) o.splice(0, 3, ...pulled(o, 1)); if (as === 'stone') for (let k = 2; k >= 0; k--) o[k] -= jag(o, k); let p = o; for (let i = 0; i < 40; i++) p = sub(o, bent(p)); return p; };
  const order = [0, 1, 2].sort((a, b) => spread[a] - spread[b]), flat = spread[order[0]] < 0.2 * spread[order[1]] ? { axis: order[0], mid: (net.lo[order[0]] + net.hi[order[0]]) / 2 } : null;
  const seeds = seedsOf(net.at.map(straight), net.tris, many, r, as === 'stone', flat), cells = [];
  // a pair of seeds on both sides of an old crack, each the other's mirror: so the cells end at it
  if (old) { const kept = seeds.splice(0).slice(0, Math.ceil(many / 2)); for (const s of kept) { const d = dot(s, old.n) - old.d, far = (d < 0 ? -1 : 1) * Math.max(Math.abs(d), net.size * 0.05), put = (h) => s.map((x, k) => x + old.n[k] * (h - d)); seeds.push(put(far), put(-far)); } }
  if (strips) net = scored({ ...net, tris: net.tris.map((t, src) => ({ ...t, src })) }, strips);
  const q = net.at.map(straight), solids = solidsOf(net);
  for (let i = 0; i < seeds.length; i++) for (const [solid, own] of solids.entries()) {
    let piece = { at: [...net.at], q: [...q], tris: own };
    const others = seeds.map((_, k) => k).filter((k) => k !== i).sort((a, b) => len(sub(seeds[a], seeds[i])) - len(sub(seeds[b], seeds[i])) || a - b);
    for (const j of others) {
      let reach = 0;
      for (const t of piece.tris) for (const v of t.v) reach = Math.max(reach, len(sub(piece.q[v], seeds[i])));
      if (len(sub(seeds[j], seeds[i])) / 2 > reach) break;
      const [a, b] = i < j ? [i, j] : [j, i];
      piece = clipped(piece, sub(seeds[b], seeds[a]), (dot(seeds[b], seeds[b]) - dot(seeds[a], seeds[a])) / 2, i < j, j);
      if (!piece.tris.length) break;
    }
    if (strips && piece.tris.length) piece = stepped(piece, strips, back);
    for (const tris of piece.tris.length ? apart(piece.tris) : []) cells.push({ cell: i, solid, at: piece.at, q: piece.q, tris });
  }
  return meeting(cells, net, back).map((c) => ({ ...c, back, axis, squeezed, least: net.lo, most: net.hi }));
}
/** Neighbours get the same corners. Each piece came to its places by its own way: where a cut is bent they differ by up to a tenth of a millimetre, and often one has a
 *  corner where the other's edge runs on. Both are pinholes between pieces that still sit together. In `q`, where every cut is straight, they do agree: so that decides. */
function meeting(cells, { size, lo: least, hi: most }, back) {
  const close = size * 1e-7, wide = size / 32, spots = [], fine = new Map(), coarse = new Map(), into = (map, k, i) => { const l = map.get(k); if (l) l.push(i); else map.set(k, [i]); };
  const spotOf = (q, at, solid) => {
    const c = q.map((x) => Math.round(x / close / 4));
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const i of fine.get(`${solid},${c[0] + x},${c[1] + y},${c[2] + z}`) ?? []) if (len(sub(spots[i].q, q)) < close) return i;
    spots.push({ q, at });
    into(fine, `${solid},${c.join()}`, spots.length - 1);
    into(coarse, `${solid},${q.map((x) => Math.floor(x / wide)).join()}`, spots.length - 1);
    return spots.length - 1;
  };
  for (const c of cells) { const known = new Map(); c.tris = c.tris.map((t) => ({ ...t, v: t.v.map((v) => { let i = known.get(v); if (i === undefined) { i = spotOf(c.q[v], c.at[v], c.solid); known.set(v, i); } return i; }) })); }
  const along = new Map(), at = spots.map((s) => s.at);
  // where an edge is halved: at a corner that lies on it, null without one. It hangs on the edge alone, so all triangles along it are halved alike and every piece stays closed
  const halved = (a, b, solid) => {
    const [x, y] = a < b ? [a, b] : [b, a], k = `${x},${y}`;
    let best = along.get(k);
    if (best === undefined) {
      const from = spots[x].q, way = sub(spots[y].q, from), long = len(way), [lo, hi] = [Math.min, Math.max].map((f, i) => from.map((p, e) => Math.floor((f(p, p + way[e]) + (i ? close : -close)) / wide)));
      best = null;
      for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let m = lo[2]; m <= hi[2]; m++) for (const s of coarse.get(`${solid},${i},${j},${m}`) ?? []) {
        if (s === x || s === y) continue;
        const d = sub(spots[s].q, from), share = dot(d, way) / (long * long);
        if (share * long <= close || (1 - share) * long <= close || len(sub(d, way.map((e) => e * share))) >= close) continue;
        if (!best || Math.abs(share - 0.5) < Math.abs(best.share - 0.5)) best = { s, share };
      }
      along.set(k, best);
    }
    return best && { s: best.s, share: a < b ? best.share : 1 - best.share };
  };
  // all corners from `a` on up to before `b`
  const walked = (a, b, solid, to) => { const half = halved(a.v, b.v, solid); if (!half) { to.push(a); return; } const m = { v: half.s, n: mixed(a.n, b.n, half.share), uv: mixed(a.uv, b.uv, half.share) }; walked(a, m, solid, to); walked(m, b, solid, to); };
  for (const c of cells) {
    const out = [];
    for (const t of c.tris) {
      const own = t.v.map((v, k) => ({ v, n: t.n[k], uv: t.uv[k] })), round = [], loops = [], open = [];
      for (let k = 0; k < 3; k++) if (own[k].v !== own[(k + 1) % 3].v) walked(own[k], own[(k + 1) % 3], c.solid, round);
      // a way that comes back to a corner is a loop of its own; there and back again is nothing
      for (const e of round) { const was = open.findIndex((x) => x.v === e.v); if (was >= 0) { loops.push(open.splice(was)); } open.push(e); }
      for (const l of [...loops, open]) {
        // the ear with the shortest new edge first, those without a surface last
        while (l.length > 3) {
          let best = 0, least = Infinity;
          for (let k = 0; k < l.length; k++) { const [x, y, z] = [l.at(k - 1), l[k], l[(k + 1) % l.length]].map((e) => spots[e.v].q), shut = len(sub(z, x)), high = len(cross(sub(y, x), sub(z, x))) / (shut || 1), cost = high > close ? shut : 1e6 + shut; if (cost < least) { least = cost; best = k; } }
          const ear = [l.at(best - 1), l[best], l[(best + 1) % l.length]];
          out.push({ ...t, v: ear.map((e) => e.v), n: ear.map((e) => e.n), uv: ear.map((e) => e.uv) });
          l.splice(best, 1);
        }
        if (l.length === 3) out.push({ ...t, v: l.map((e) => e.v), n: l.map((e) => e.n), uv: l.map((e) => e.uv) });
      }
    }
    c.tris = out;
  }
  // Where two broken faces meet they have far more corners than their bend needs, and every one of them makes a sliver of a triangle that stands across its face: a pixel that
  // is lit from anywhere. Only those stay without which the rim would move by more than `bend`; for all cells at once, so they still fit.
  const bend = size * 4e-4, beside = new Map(), fixed = new Set();
  // the net rim of some triangles, as steps: what goes there and back again is none, and so triangles without a surface don't count
  const rimOf = (list, now = (x) => x) => {
    const sum = new Map(), steps = [];
    for (const v of list) for (let k = 0; k < 3; k++) { const a = now(v[k]), b = now(v[(k + 1) % 3]), e = a < b ? `${a},${b}` : `${b},${a}`; if (a !== b) sum.set(e, (sum.get(e) ?? 0) + (a < b ? 1 : -1)); }
    for (const [e, many] of sum) { const [a, b] = e.split(',').map(Number); for (let k = 0; k < Math.abs(many); k++) steps.push(many > 0 ? [a, b] : [b, a]); }
    return steps;
  };
  for (const c of cells) {
    c.faces = new Map();
    for (const { v, n, uv, m, cut, src, step = 0 } of c.tris) if (src !== undefined) {
      // what comes from one triangle of the skin is flat, and is laid anew from its rim as well
      const k = `skin,${src}`;
      if (!c.faces.has(k)) c.faces.set(k, { cut, m, src, list: [], own: new Map() });
      const f = c.faces.get(k);
      f.list.push(v);
      v.forEach((x, e) => { fixed.add(x); f.own.set(x, { n: n[e], uv: uv[e] }); });
    } else if (cut >= 0) { const k = `${cut},${step}`; if (!c.faces.has(k)) c.faces.set(k, { cut, step, list: [] }); c.faces.get(k).list.push(v); } else for (const x of v) fixed.add(x);
    for (const { list } of c.faces.values()) for (const [a, b] of rimOf(list)) for (const [x, y] of [[a, b], [b, a]]) { if (!beside.has(x)) beside.set(x, new Set()); beside.get(x).add(y); }
  }
  const scoredSkin = cells.some((c) => c.tris.some((t) => t.src !== undefined)), ends = (x) => (fixed.has(x) && !scoredSkin) || beside.get(x).size !== 2, goes = new Map(), walkedOn = new Set();
  const off = (x, a, b) => { const way = sub(at[b], at[a]), long = dot(way, way), share = long > 0 ? Math.min(1, Math.max(0, dot(sub(at[x], at[a]), way) / long)) : 0; return len(sub(sub(at[x], at[a]), way.map((e) => e * share))); };
  const thin = (l, from, to, bend) => {
    let far = 0, pick = -1;
    for (let k = from + 1; k < to; k++) { const d = off(l[k], l[from], l[to]); if (d > far) { far = d; pick = k; } }
    if (far > bend) { thin(l, from, pick, bend); thin(l, pick, to, bend); return; }
    for (let k = from + 1; k < to; k++) goes.set(l[k], len(sub(at[l[k]], at[l[from]])) <= len(sub(at[l[k]], at[l[to]])) ? l[from] : l[to]);
  };
  for (const [x, near] of beside) if (ends(x)) for (const y of near) {
    if (ends(y) || walkedOn.has(y)) continue;
    const l = [x, y];
    while (!ends(l.at(-1))) { walkedOn.add(l.at(-1)); l.push([...beside.get(l.at(-1))].find((e) => e !== l.at(-2))); }
    if (l.at(-1) === x) continue;
    // a rim in the skin stays where it is, and only corners in the middle of a straight line go
    if (l.some((e, k) => k && k < l.length - 1 && fixed.has(e))) { thin(l, 0, l.length - 1, size * 1e-6); continue; }
    // one gentle wave from end to end: until here each corner was bent by the way on which its piece came to it, and they jumped by millimetres from one to the next
    const [from, to] = [x, l.at(-1)], way = sub(spots[to].q, spots[from].q), wave = l.map((e) => back(spots[e].q)), [a, b] = [sub(at[from], wave[0]), sub(at[to], wave.at(-1))];
    for (let k = 1; k < l.length - 1; k++) at[l[k]] = [0, 1, 2].map((e) => Math.min(most[e], Math.max(least[e], wave[k][e] + mixed(a, b, dot(sub(spots[l[k]].q, spots[from].q), way) / dot(way, way))[e])));
    thin(l, 0, l.length - 1, bend);
  }
  for (const c of cells) {
    // each broken face once more as a whole, and torn wood each of its steps, from its rim: that is the same from both sides, so its triangles are, too, and neither pokes through the other
    const kept = c.tris.filter((t) => !(t.cut >= 0) && t.src === undefined);
    for (const { cut, step, list, own, m, src } of c.faces.values()) {
      if (own) {
        let up = [0, 0, 0];
        for (const [x, y, z] of list) { const n = cross(sub(at[y], at[x]), sub(at[z], at[x])); up = up.map((e, k) => e + n[k]); }
        const steps = rimOf(list, (x) => goes.get(x) ?? x);
        if (!(len(up) > 0) || !steps.length) continue;
        up = unit(up);
        const u = unit(cross(Math.abs(up[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], up)), w = cross(up, u), rings = loopsOf(steps);
        if (!rings) throw no('its skin doesn\'t close', 'Take another --seed.');
        for (const v of covered(rings, (i) => [dot(at[i], u), dot(at[i], w)])) kept.push({ v, n: v.map((x) => own.get(x).n), uv: v.map((x) => own.get(x).uv), m, cut, src });
        continue;
      }
      let up = [0, 0, 0];
      for (const [x, y, z] of list) { const n = cross(sub(spots[y].q, spots[x].q), sub(spots[z].q, spots[x].q)); up = up.map((e, k) => e + n[k]); }
      up = unit(up);
      const u = unit(cross(Math.abs(up[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], up)), w = cross(up, u), flat = (i) => [dot(spots[i].q, u), dot(spots[i].q, w)], steps = rimOf(list, (x) => goes.get(x) ?? x);
      if (!steps.length) continue;
      const rings = loopsOf(steps);
      if (!rings) throw no('a broken face doesn\'t close', 'Take another --seed.');
      kept.push(...brokenFace(covered(rings, flat), at, cut).map((x) => ({ ...x, step })));
    }
    c.tris = kept;
    c.at = at;
    c.q = (i) => spots[i].q;
    delete c.faces;
  }
  return cells.filter((c) => c.tris.length);
}
/** Lit as it is: where the surface bends by more than `least` (a cosine) there is an edge, and elsewhere none. What is thinner than `thin` has no light of its own: it would be a
 *  single bright pixel in the rim. */
function edged(list, at, least, thin) {
  const flats = list.map(({ v: [x, y, z] }) => cross(sub(at[y], at[x]), sub(at[z], at[x]))), ways = flats.map((n) => (len(n) > 0 ? unit(n) : null)), round = new Map();
  list.forEach((t, i) => { for (const x of t.v) { if (!round.has(x)) round.set(x, []); round.get(x).push(i); } });
  const own = list.map(({ v: [x, y, z] }, i) => ways[i] && len(flats[i]) / Math.max(len(sub(at[y], at[x])), len(sub(at[z], at[y])), len(sub(at[x], at[z]))) > thin);
  const lit = (i) => list[i].v.map((x) => unit(round.get(x).reduce((s, k) => (ways[k] && dot(ways[k], ways[i]) > least ? s.map((e, q) => e + flats[k][q]) : s), [0, 0, 0])));
  return list.map((t, i) => (own[i] ? { ...t, n: lit(i) } : t));
}
/** How far apart the corners of the broken faces are: as fine as it takes, but never so many that the file grows out of hand. */
function fineness(parts, as, size) {
  let all = 0;
  for (const c of parts) for (const { v: [x, y, z], cut } of c.tris) if (cut >= 0) all += len(cross(sub(c.at[y], c.at[x]), sub(c.at[z], c.at[x]))) / 2;
  return as === 'wood' ? Math.max(0.006, size / 330, Math.sqrt(all / 0.433 / 8 / 3500)) : Math.max(size / 40, Math.sqrt(all / 0.433 / 8500));
}
/** The broken faces of a piece as they are seen: with the relief of broken stone or torn wood, and smooth ones nowhere. Their rims stay, so nothing opens; and both pieces beside a
 *  crack work it out from the same places, so they still fit. Only for the picture: what a piece weighs, what it lies on and what holds it is worked out before. */
function rough(c, as, size, wide) {
  const at = [...c.at], qOf = new Map(), q0 = c.q, faces = new Map(), out = c.tris.filter((t) => !(t.cut >= 0)), wood = as === 'wood';
  // Wood is laid out as it really is across the grain, and only along it without its teeth. In the bent space of the cut a rim that lies in the skin would be an arc, and a filling
  // from corner to corner of an arc is a sliver that lies in the skin
  const laid = (q, real) => (wood ? q.map((x, k) => (k === c.axis ? x : real[k])) : q);
  const metres = (q) => q.map((x, k) => (k === c.axis ? x * c.squeezed : x)), known = new Map(), qAt = (i) => qOf.get(i) ?? q0(i), here = (i) => { let m = known.get(i); if (!m) { m = laid(metres(qAt(i)), c.at[i]); known.set(i, m); } return m; };
  for (const t of c.tris) if (t.cut >= 0) { const k = `${t.cut},${t.step ?? 0}`; if (!faces.has(k)) faces.set(k, { cut: t.cut, list: [] }); faces.get(k).list.push(t.v); }
  for (const { cut, list } of faces.values()) {
    let up = [0, 0, 0];
    for (const [x, y, z] of list) { const n = cross(sub(here(y), here(x)), sub(here(z), here(x))); up = up.map((e, k) => e + n[k]); }
    if (!(len(up) > 0)) { out.push(...brokenFace(list, at, cut)); continue; }
    up = unit(up);
    // from both sides the same way up
    const turned = up[[0, 1, 2].sort((a, b) => Math.abs(up[b]) - Math.abs(up[a]) || a - b)[0]] < 0, way = turned ? up.map((x) => -x) : up;
    const along = [0, 1, 2].map((k) => (k === c.axis ? 1 : 0) - way[c.axis] * way[k]), split = wood && len(along) > 0.5;
    const u = split ? unit(along) : unit(cross(Math.abs(way[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], way)), w = cross(way, u);
    // so far apart are its new corners; along the fibres eight times as far
    const long = split ? 8 : 1, places = new Map(), flat = (i) => { let p = places.get(i); if (!p) { p = [dot(here(i), u) / long, dot(here(i), w)]; places.set(i, p); } return p; };
    // how far a corner of the rim lies from where its cut would have it: nothing at a new one
    const offs = new Map(), offOf = (i) => { if (qOf.has(i)) return [0, 0, 0]; let o = offs.get(i); if (!o) { o = sub(at[i], c.back(q0(i))); offs.set(i, o); } return o; };
    let tris = list.map((v) => (turned ? [v[0], v[2], v[1]] : [...v]));
    const ways = new Map();
    for (const v of tris) for (let k = 0; k < 3; k++) { const [a, b] = [v[k], v[(k + 1) % 3]], e = a < b ? `${a},${b}` : `${b},${a}`; ways.set(e, (ways.get(e) ?? 0) + 1); }
    const rim = [...ways].filter(([, many]) => many === 1).map(([e]) => e.split(',').map((x) => flat(Number(x))));
    const fromRim = (p) => { let near = Infinity; for (const [a, b] of rim) { const d = [b[0] - a[0], b[1] - a[1]], l = d[0] * d[0] + d[1] * d[1], s = l > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l)) : 0; near = Math.min(near, Math.hypot(p[0] - a[0] - d[0] * s, p[1] - a[1] - d[1] * s)); } return near; };
    const all = [...new Set(tris.flat())].map(flat), lo = [0, 1].map((k) => lowest(all.map((p) => p[k]))), hi = [0, 1].map((k) => highest(all.map((p) => p[k])));
    const put = (p, least) => {
      const inside = tris.findIndex(([a, b, d]) => { const [x, y, z] = [flat(a), flat(b), flat(d)]; return side2(x, y, p) > 0 && side2(y, z, p) > 0 && side2(z, x, p) > 0; });
      if (inside < 0) return;
      const far = fromRim(p);
      if (far < least) return;
      const v = tris[inside], [x, y, z] = v.map(flat), whole = side2(x, y, z), share = [side2(y, z, p) / whole, side2(z, x, p) / whole, side2(x, y, p) / whole], sum3 = (f) => [0, 1, 2].map((k) => share.reduce((s, e, n) => s + e * f(v[n])[k], 0));
      const q = sum3(qAt), real = c.back(q), off = sum3((n) => offOf(n)), place = real.map((e, k) => e + off[k]), deep = Math.min(1, far / wide / 1.6);
      // stone: a wide bulge, broad ledges that are calm in themselves, and only here and there a patch of small ones; split wood: fibres that stand up; torn wood: single ones that reach out
      const a = place.map((e, k) => (k === c.axis ? e / 10 : e));
      const high = wood ? (split ? 0.0030 * wavy(a.map((e) => e / 0.011), 5) : 0.35 * 0.03 * Math.max(0, wavy(a.map((e) => e / 0.012), 6))) : size * (0.030 * wavy(place.map((e) => e / size / 0.42), 4) + 0.052 * ledges(place.map((e) => e / size / 0.19), 1) + (0.004 + 0.014 * Math.min(1, Math.max(0, wavy(place.map((e) => e / size / 0.3), 3) * 2.2 - 0.5))) * ledges(place.map((e) => e / size / 0.06), 2));
      const n = at.length, m = wood ? sum3(here) : metres(q);
      // never further from the flat face than a part of what it is from the rim: so it stays within the thing, whose skin begins there
      // Torn wood goes on behind its rim as it was torn there, or there would be a step at each tooth
      const plain = wood ? place.map((e, k) => Math.min(c.most[k], Math.max(c.least[k], e))) : sum3((i) => at[i]), goes = place.map((e, k) => (wood ? 0 : e - plain[k]) + way[k] * high * deep), most = (wood ? 0.25 : 0.35) * far, much = Math.min(1, most / (len(goes) || 1));
      at.push(plain.map((e, k) => e + goes[k] * much));
      known.set(n, m); places.set(n, p); qOf.set(n, q);
      tris.splice(inside, 1, [v[0], v[1], n], [v[1], v[2], n], [v[2], v[0], n]);
    };
    for (let j = Math.floor(lo[1] / wide / 0.866); j * wide * 0.866 <= hi[1]; j++) for (let i = Math.floor(lo[0] / wide) - 1; i * wide <= hi[0]; i++) put([(i + (j & 1) / 2 + 0.3 * wavy([i + 0.5, j + 0.5, 3.5])) * wide, (j * 0.866 + 0.3 * wavy([i + 0.5, j + 0.5, 9.5])) * wide], wide * 0.45);
    tris = plump(tris, flat);
    if (wood) tris = thicker(tris, flat, at, wide * 0.1);
    if (turned) tris = tris.map(([a, b, d]) => [a, d, b]);
    out.push(...edged(brokenFace(tris, at, cut), at, wood ? 0.7 : 0.94, wide * 0.1));
  }
  return { ...c, at, tris: out };
}
/** Which pieces lie against each other, and how much. Two of one cell never do; two cells that touch at several places have each piece's own share. */
// The area is that of the plain cut: torn wood has several times as much surface there, and holds no better for it.
function jointsOf(cells) {
  const out = new Map(), faces = cells.map((c, i) => c.tris.filter((t) => t.cut >= 0).map((t) => { const [a, b, d] = t.v.map((v) => c.at[v]), n = cross(sub(b, a), sub(d, a)); return { i, cut: t.cut, mid: [0, 1, 2].map((k) => (a[k] + b[k] + d[k]) / 3), n, area: len(n) / 2 }; }));
  for (let i = 0; i < cells.length; i++) for (const f of faces[i]) {
    if (cells[i].cell > f.cut || f.area <= 0) continue;
    // the other side: of that cell's pieces the one with a face right here
    let best = -1, near = Infinity;
    for (let j = 0; j < cells.length; j++) if (cells[j].cell === f.cut && cells[j].solid === cells[i].solid) for (const g of faces[j]) if (g.cut === cells[i].cell) { const d = len(sub(g.mid, f.mid)); if (d < near) { near = d; best = j; } }
    if (best < 0) continue;
    const key = i < best ? `${i},${best}` : `${best},${i}`, o = out.get(key) ?? { a: Math.min(i, best), b: Math.max(i, best), at: [0, 0, 0], normal: [0, 0, 0], area: 0 };
    for (let k = 0; k < 3; k++) { o.at[k] += f.mid[k] * f.area; o.normal[k] += (i < best ? f.n[k] : -f.n[k]); }
    o.area += f.area;
    out.set(key, o);
  }
  return [...out.values()].map((o) => ({ ...o, at: o.at.map((x) => x / o.area), normal: unit(o.normal), area: Math.max(len(o.normal) / 2, o.area * 0.3) })).sort((x, y) => x.a - y.a || x.b - y.b);
}
/** Slivers join the neighbour that they touch most. */
function together(cells, smallest) {
  const list = cells.map((c) => ({ ...c, volume: volumeOf(c.at, c.tris), cells: [c] })), joints = jointsOf(cells), to = list.map((_, i) => i), root = (i) => { while (to[i] !== i) i = to[i]; return i; };
  for (const i of list.map((_, k) => k).sort((a, b) => list[a].volume - list[b].volume || a - b)) {
    if (list[root(i)].volume >= smallest) continue;
    const near = new Map();
    for (const j of joints) { const [a, b] = [root(j.a), root(j.b)]; if (a !== b && (a === root(i) || b === root(i))) { const o = a === root(i) ? b : a; near.set(o, (near.get(o) ?? 0) + j.area); } }
    const best = [...near].sort((x, y) => y[1] - x[1] || x[0] - y[0])[0]?.[0];
    if (best === undefined) continue;
    list[best].volume += list[root(i)].volume;
    to[root(i)] = best;
  }
  const kept = [...new Set(list.map((_, i) => root(i)))].sort((a, b) => a - b), number = new Map(kept.map((k, i) => [k, i])), pieces = kept.map((k) => ({ volume: list[k].volume, parts: list.filter((_, i) => root(i) === k) })), sums = new Map();
  for (const j of joints) {
    const [x, y] = [number.get(root(j.a)), number.get(root(j.b))];
    if (x === y) continue;
    const [a, b, sign] = x < y ? [x, y, 1] : [y, x, -1], key = `${a},${b}`, o = sums.get(key) ?? { a, b, at: [0, 0, 0], normal: [0, 0, 0], area: 0 };
    for (let k = 0; k < 3; k++) { o.at[k] += j.at[k] * j.area; o.normal[k] += sign * j.normal[k] * j.area; }
    o.area += j.area;
    sums.set(key, o);
  }
  return { pieces, joints: [...sums.values()].map((o) => ({ ...o, at: o.at.map((x) => x / o.area), normal: unit(o.normal) })).sort((x, y) => x.a - y.a || x.b - y.b) };
}
/** The dark line along the outer edge of each joint: a ribbon that lies on the skin. Wood splits along its grain (`axis`): there the line opens and closes again on its way, and where a
 *  strip ends across the grain it is only fine, or the wood would look like a drawing of its pieces. */
function linesOf(pieces, joints, wide, axis = -1) {
  // it is shut, or wide enough to be seen: in between it would be less than a pixel, and come apart into dashes
  const gape = (x) => (x < 0.25 ? 0 : Math.min(1, 0.5 + 0.65 * (x - 0.25)));
  const lines = joints.map(() => []), behind = joined(pieces, joints);
  pieces.forEach((p, i) => p.parts.forEach((c) => {
    const skin = new Map();
    for (const t of c.tris) if (t.cut < 0) for (let k = 0; k < 3; k++) skin.set(`${t.v[(k + 1) % 3]},${t.v[k]}`, { t, k });
    for (const t of c.tris) if (t.cut > c.cell) for (let k = 0; k < 3; k++) {
      const s = skin.get(`${t.v[k]},${t.v[(k + 1) % 3]}`);
      if (!s) continue;
      const best = behind(i, c, t, k);
      if (best === null) continue;
      const a = c.at[t.v[k]], b = c.at[t.v[(k + 1) % 3]], n = unit(mixed(s.t.n[s.k], s.t.n[(s.k + 1) % 3], 0.5)), along = sub(b, a);
      if (len(along) < 1e-7) continue;
      const out = unit(cross(n, along)).map((x) => x * wide / 2), up = n.map((x) => x * wide * 0.25), split = axis < 0 || Math.abs(along[axis]) > 0.94 * len(along);
      const open = (p) => (axis < 0 ? 1 : split ? gape(0.5 + 0.9 * wavy(p.map((x, e) => x / (e === axis ? 0.13 : 0.05)), 7)) : 0.42), corner = (p, sign) => { const o = open(p); return [0, 1, 2].map((e) => p[e] + sign * out[e] * o + up[e]); };
      for (let many = axis < 0 || !split ? 1 : Math.ceil(len(along) / 0.045), k = 0; k < many; k++) {
        const [x, y] = many === 1 ? [a, b] : [mixed(a, b, k / many), mixed(a, b, (k + 1) / many)];
        // where it is shut at an end, that end has no width, and nothing to draw
        if (open(y) > 0) lines[best].push({ places: [corner(x, -1), corner(y, -1), corner(y, 1)], n });
        if (open(x) > 0) lines[best].push({ places: [corner(x, -1), corner(y, 1), corner(x, 1)], n });
      }
    }
  }));
  return lines;
}

/** Small bites out of the glaze along the rim of every piece of clay: bare clay in patches of uneven width, a hair above the skin. Without them the broken edge would be a strip as even
 *  as if it were sawn. For each joint those of its two sides, each a mesh of its own: nothing is to be seen of them before the joint is open. */
function bitesOf(pieces, joints, size) {
  const sides = joints.flatMap(() => [[], []]), behind = joined(pieces, joints);
  pieces.forEach((p, i) => p.parts.forEach((c) => bitten(c, size, (t, k) => { const j = behind(i, c, t, k); return j === null ? null : sides[2 * j + (joints[j].a === i ? 0 : 1)]; })));
  return sides;
}
function bitten(c, size, sideOf) {
  const skin = new Map(), deep = Math.min(0.009, size * 0.02), fine = deep * 0.9, up = Math.min(0.0003, size * 0.001);
  for (const t of c.tris) if (t.cut < 0) for (let k = 0; k < 3; k++) skin.set(`${t.v[(k + 1) % 3]},${t.v[k]}`, { t, k });
  const bite = (p) => deep * (0.06 + 0.94 * Math.min(1, Math.max(0, 1.5 * wavy(p.map((x) => x / (deep * 1.6)), 11) - 0.15) + 0.35 * Math.max(0, wavy(p.map((x) => x / (deep * 0.5)), 12))));
  for (const t of c.tris) if (t.cut >= 0) for (let k = 0; k < 3; k++) {
    const s = skin.get(`${t.v[k]},${t.v[(k + 1) % 3]}`);
    if (!s) continue;
    const a = c.at[t.v[k]], b = c.at[t.v[(k + 1) % 3]], third = c.at[s.t.v[(s.k + 2) % 3]], along = sub(b, a), l = len(along);
    const out = l < 1e-6 ? null : sideOf(t, k);
    if (!out) continue;
    const n = unit(mixed(s.t.n[s.k], s.t.n[(s.k + 1) % 3], 0.5)), side = unit(cross(n, along)), into = dot(side, sub(third, a)) > 0 ? side : side.map((x) => -x), many = Math.min(24, Math.ceil(l / fine));
    const rim = (p) => p.map((x, e) => x + n[e] * up), inner = (p) => { const d = bite(p); return p.map((x, e) => x + into[e] * d + n[e] * up); };
    for (let q = 0; q < many; q++) {
      const x = mixed(a, b, q / many), y = mixed(a, b, (q + 1) / many);
      // where the glaze holds to the very edge there is nothing to draw
      if (Math.max(bite(x), bite(y)) < deep * 0.16) continue;
      const four = [rim(x), rim(y), inner(y), inner(x)], turned = dot(cross(sub(four[1], four[0]), sub(four[2], four[0])), n) < 0;
      for (const [i, j, h] of [[0, 1, 2], [0, 2, 3]]) out.push({ places: turned ? [four[i], four[h], four[j]] : [four[i], four[j], four[h]], n, m: -2 });
    }
  }
}

// ---- a pane: rays and rings round a point, cut to its rectangle here and not in the game
const clip2 = (poly, n, d) => { const out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], x = a[0] * n[0] + a[1] * n[1] - d, y = b[0] * n[0] + b[1] * n[1] - d; if (x <= 0) out.push(a); if ((x < 0 && y > 0) || (x > 0 && y < 0)) out.push(mixed(a, b, x / (x - y))); } return out; };
const area2 = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - a[1] * b[0]; } return s / 2; };
function patternOf(wide, high, [cx, cy], r, most) {
  const rays = 11 + Math.floor(r() * 4), turn = r() * 6.283, angles = Array.from({ length: rays }, (_, i) => turn + (i + (r() - 0.5) * 0.55) / rays * 6.283185), far = Math.hypot(wide, high) * 1.6, small = Math.min(wide, high), rings = [0, small * 0.035, small * 0.13, small * 0.36, far];
  const place = (ray, ring) => { const a = angles[ray % rays], l = rings[ring] * (ring && ring < rings.length - 1 ? 1 + 0.35 * Math.sin(ray % rays * 2.4 + ring * 1.7) : 1); return [cx + Math.cos(a) * l, cy + Math.sin(a) * l]; };
  const shards = [], add = (poly, ray) => { for (const [n, d] of [[[1, 0], wide / 2], [[-1, 0], wide / 2], [[0, 1], high / 2], [[0, -1], high / 2]]) poly = clip2(poly, n, d); poly = poly.filter((p, i) => Math.hypot(p[0] - poly[(i + 1) % poly.length][0], p[1] - poly[(i + 1) % poly.length][1]) > 1e-6); if (poly.length > 2 && area2(poly) > small * small * 2e-5) shards.push({ poly, ray }); };
  for (let i = 0; i < rays; i++) {
    // some rays run on without a ring across: those are the long shards
    const joined = r() < 0.55;
    let ring = 0;
    while (ring + 1 < rings.length) {
      const next = joined && ring === 2 ? ring + 2 : ring + 1, outer = [], inner = [];
      outer.push(place(i, next), place(i + 1, next));
      inner.push(place(i + 1, ring));
      if (ring) inner.push(place(i, ring));
      // the last ring lies outside the pane, so its far corners may be anywhere out there
      add([...outer, ...inner], i);
      ring = next;
    }
  }
  // what reaches the frame breaks off again shortly before it, askew: the frame keeps a tooth, and the long rest comes down
  let many = shards.length;
  const edges = [[[1, 0], wide / 2], [[-1, 0], wide / 2], [[0, 1], high / 2], [[0, -1], high / 2]];
  return shards.slice(0, most).flatMap((s) => {
    const on = edges.map(([n, d]) => s.poly.flatMap((p, i) => { const q = s.poly[(i + 1) % s.poly.length], at = (x) => Math.abs(x[0] * n[0] + x[1] * n[1] - d) < 1e-6; return at(p) && at(q) ? [{ n, p, q, l: Math.hypot(q[0] - p[0], q[1] - p[1]) }] : []; })).flat().sort((a, b) => b.l - a.l)[0], [often, where, deep, side, askew] = [r(), r(), r(), r(), r()];
    if (!on || on.l < small * 0.05 || often < 0.1 || many >= most) return [s];
    // flat along a long side, so that the tooth is a narrow wedge there and not half the shard
    const far = small * (0.035 + 0.085 * deep), lean = (side < 0.5 ? -1 : 1) * Math.min(0.2 + 0.55 * askew, Math.atan(2.6 * far / on.l)), n = [on.n[0] * Math.cos(lean) - on.n[1] * Math.sin(lean), on.n[0] * Math.sin(lean) + on.n[1] * Math.cos(lean)], mid = mixed(on.p, on.q, 0.3 + 0.4 * where), d = (mid[0] - on.n[0] * far) * n[0] + (mid[1] - on.n[1] * far) * n[1];
    const rest = clip2(s.poly, n, d), tooth = clip2(s.poly, [-n[0], -n[1]], -d);
    if (rest.length < 3 || tooth.length < 3 || area2(rest) < small * small * 4e-4 || area2(tooth) < small * small * 4e-4) return [s];
    many++;
    return [{ ...s, poly: rest }, { ...s, poly: tooth }];
  });
}
/** A great sheet that comes down hard breaks once more. Where it would is laid out here: across its length, askew, until no part of it is a big one. */
function again(poly, most, r) {
  if (area2(poly) <= most) return [poly];
  let far = [0, 0, -1];
  for (let i = 0; i < poly.length; i++) for (let j = i + 1; j < poly.length; j++) { const l = Math.hypot(poly[j][0] - poly[i][0], poly[j][1] - poly[i][1]); if (l > far[2]) far = [i, j, l]; }
  const [a, b] = [poly[far[0]], poly[far[1]]], way = [(b[0] - a[0]) / far[2], (b[1] - a[1]) / far[2]], lean = (r() < 0.5 ? -1 : 1) * (0.15 + 0.55 * r()), n = [way[0] * Math.cos(lean) - way[1] * Math.sin(lean), way[0] * Math.sin(lean) + way[1] * Math.cos(lean)];
  // where half of its glass lies on either side, or a little off it
  const share = 0.38 + 0.24 * r(), whole = area2(poly), along = poly.map((p) => p[0] * n[0] + p[1] * n[1]);
  let [lo, hi] = [lowest(along), highest(along)];
  for (let k = 0; k < 30; k++) { const d = (lo + hi) / 2, part = clip2(poly, n, d); if (part.length > 2 && area2(part) > whole * share) hi = d; else lo = d; }
  return [clip2(poly, n, lo), clip2(poly, [-n[0], -n[1]], -lo)].flatMap((p) => again(p, most, r));
}
/** How far `c` lies to the left of the way from `a` to `b`, times how long that is. */
const leftOf = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** An outline that may bend inwards, as triangles: the best shaped ear first. So no triangle lies outside it, and none is turned over. */
function earsOf(rim) {
  const left = [...rim], out = [];
  while (left.length > 3) {
    let best = 0, most = 0;
    for (let i = 0; i < left.length; i++) {
      const [a, b, c] = [left.at(i - 1), left[i], left[(i + 1) % left.length]], big = leftOf(a, b, c);
      if (big <= 0 || left.some((q) => q !== a && q !== b && q !== c && leftOf(a, b, q) >= 0 && leftOf(b, c, q) >= 0 && leftOf(c, a, q) >= 0)) continue;
      const good = big / Math.max(...[[a, b], [b, c], [c, a]].map(([x, y]) => (x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2));
      if (good > most) { most = good; best = i; }
    }
    // none at all: what is left lies on one line, as along the frame. Its corners stay in, or the sides would find nothing to close with
    out.push([left.at(best - 1), left[best], left[(best + 1) % left.length]]);
    left.splice(best, 1);
  }
  return [...out, left];
}
/** Whether two sides of an outline cross, or it runs the wrong way round. Sides on one line, as along the frame, don't. */
function crossesItself(rim) {
  const n = rim.length, apart = (x, y) => Math.min(Math.abs(x), Math.abs(y)) > 1e-12 && x * y < 0;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const [a, b, c, d] = [rim[i], rim[i + 1], rim[j], rim[(j + 1) % n]];
    if (apart(leftOf(a, b, c), leftOf(a, b, d)) && apart(leftOf(c, d, a), leftOf(c, d, b))) return true;
  }
  return area2(rim) <= 0;
}
function panePieces(net, { seed }) {
  const spread = sub(net.hi, net.lo), thin = spread.indexOf(Math.min(...spread)), [ax, ay] = [[2, 1], [0, 2], [0, 1]][thin], wide = spread[ax], high = spread[ay], thick = spread[thin], mid = [0, 1, 2].map((k) => (net.lo[k] + net.hi[k]) / 2);
  const whole = volumeOf(net.at, net.tris);
  if (whole < wide * high * thick * 0.97) throw no('it is flat, but no whole rectangle', 'A pane is a rectangle of one thickness. For any other glass thing take --as clay with a glass material.');
  const small = Math.min(wide, high), r = dice(seed * 7919 + 29), sets = [], pieces = [], joints = [], spot = (p, z) => { const o = [...mid]; o[ax] += p[0]; o[ay] += p[1]; o[thin] += z; return o; };
  // spread so that no place of a pane of 1 by 1.2 m, its edges and corners too, is further from one than 16 cm: about the best that six can do. So no chance in
  // them; the rays have enough of it. Mirrored both ways here, so that the game knows nothing of mirrors
  const centres = [[0.366, 0.056], [0.112, 0.283], [0.138, 0.443], [0.097, 0.089], [0.394, 0.401], [0.376, 0.211]].map(([x, y]) => [x * wide, y * high]);
  for (const c of centres) {
    const pattern = sets.length;
    // with chance of its own, so that the rays are the same with it and without
    const second = dice(seed * 6151 + pattern * 97 + 5);
    const most = small ** 2 * SECOND;
    let parts = patternOf(wide, high, c, r, LIMITS.pieces).flatMap(({ poly }, shard) => again(poly, most, second).map((poly) => ({ poly, shard }))), own, touching, around, strong = 1;
    // No crack in a pane runs by a ruler. All of them are shifted by one gentle wave, which is nothing at the frame, and between the same places from both sides: so shards still fit.
    // Where it would bend a narrow shard across itself, the whole pattern gets half the wave
    const wander = (p) => { const k = Math.min(1, Math.max(0, Math.min(wide / 2 - Math.abs(p[0]), high / 2 - Math.abs(p[1])) / small * 20)) * small * strong; return [0, 1].map((e) => p[e] + k * (0.027 * wavy([p[0] / small / 0.3, p[1] / small / 0.3, pattern], 31 + e) + 0.003 * wavy([p[0] / small / 0.075, p[1] / small / 0.075, pattern], 33 + e))); };
    const bent = (a, b) => { const many = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / small / 0.11); return Array.from({ length: many + 1 }, (_, k) => wander(mixed(a, b, k / many))); };
    for (;;) {
      own = parts.map((p) => p.poly);
      touching = [];
      // joined where an edge of one lies along an edge of the other
      for (let a = 0; a < own.length; a++) for (let b = a + 1; b < own.length; b++) for (let i = 0; i < own[a].length; i++) for (let j = 0; j < own[b].length; j++) {
        const [p, q] = [own[a][i], own[a][(i + 1) % own[a].length]], [s, t] = [own[b][j], own[b][(j + 1) % own[b].length]], l = Math.hypot(q[0] - p[0], q[1] - p[1]), e = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], away = (x) => Math.abs((x[0] - p[0]) * e[1] - (x[1] - p[1]) * e[0]), along = (x) => (x[0] - p[0]) * e[0] + (x[1] - p[1]) * e[1];
        if (away(s) > 1e-5 || away(t) > 1e-5) continue;
        const [lo, hi] = [Math.max(0, Math.min(along(s), along(t))), Math.min(l, Math.max(along(s), along(t)))];
        if (hi - lo > 1e-4) touching.push({ a, b, ends: [lo, hi].map((x) => [p[0] + e[0] * x, p[1] + e[1] * x]), out: [e[1], -e[0]], long: hi - lo, later: parts[a].shard === parts[b].shard });
      }
      // where others begin and end along its sides it has a corner, too
      around = own.map((o, i) => o.flatMap((p, k) => {
        const q = o[(k + 1) % o.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), e = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], on = touching.filter((t) => t.a === i || t.b === i).flatMap((t) => t.ends).filter((x) => Math.abs((x[0] - p[0]) * e[1] - (x[1] - p[1]) * e[0]) < 2e-5).map((x) => (x[0] - p[0]) * e[0] + (x[1] - p[1]) * e[1]).filter((x) => x > 1e-4 && x < l - 1e-4).sort((x, y) => x - y).filter((x, n, all) => !n || x - all[n - 1] > 1e-4);
        const stops = [p, ...on.map((x) => [p[0] + e[0] * x, p[1] + e[1] * x]), q];
        return stops.slice(1).flatMap((to, n) => bent(stops[n], to).slice(0, -1));
      }));
      if (strong > 0 && around.some(crossesItself)) { strong = strong > 0.1 ? strong / 2 : 0; continue; }
      // a bend can add a fifth to a shard. What is too great with it goes in two, and all others stay as they are
      const great = around.map((rim) => area2(rim) > most);
      if (!great.includes(true)) break;
      parts = parts.flatMap((p, i) => (great[i] ? again(p.poly, area2(p.poly) * 0.99, second).map((poly) => ({ ...p, poly })) : [p]));
    }
    const paths = touching.map(({ ends }) => bent(...ends));
    const base = [pieces.length, joints.length];
    for (const m of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const from = pieces.length, first = joints.length, turned = ([x, y]) => [x * m[0], y * m[1]], like = m[0] > 0 && m[1] > 0 ? null : m;
      own.forEach((o, i) => {
        const poly = o.map(turned);
        const rim = around[i].map(turned);
        if (m[0] * m[1] < 0) { poly.reverse(); rim.reverse(); }
        pieces.push({ poly, rim, like: like && { of: base[0] + i, mirror: like }, volume: area2(rim) * thick, held: poly.some((p, k) => { const q = poly[(k + 1) % poly.length], on = (x, half) => Math.abs(Math.abs(p[x]) - half) < 1e-6 && Math.abs(p[x] - q[x]) < 1e-6; return on(0, wide / 2) || on(1, high / 2); }) });
      });
      touching.forEach(({ a, b, ends, out, long, later }, i) => { const e = ends.map(turned), o = turned(out), normal = [0, 0, 0]; normal[ax] = o[0]; normal[ay] = o[1]; joints.push({ a: from + a, b: from + b, at: spot(mixed(e[0], e[1], 0.5), 0), normal, area: long * thick, later, path: paths[i].map(turned), from: turned(c), like: like && { of: base[1] + i, mirror: like } }); });
      sets.push({ at: spot(turned(c), 0), pieces: [from, pieces.length], joints: [first, joints.length] });
    }
  }
  const flip = (ax + 1) % 3 !== ay, m = net.tris[0].m, axis = (s) => { const n = [0, 0, 0]; n[thin] = s; return n; };
  const face = (list, n, mat) => list.map((v) => ({ places: flip ? [v[0], v[2], v[1]] : v, n: [n, n, n], uv: [[0, 0], [0, 0], [0, 0]], m: mat }));
  const wideLine = Math.max(0.0015, Math.min(wide, high) * 0.0042);
  return {
    sets, joints,
    // where a mirrored piece of the file goes: about the pane's middle
    placed: (l) => { const scale = [1, 1, 1], translation = [0, 0, 0]; for (const [k, axis] of [ax, ay].entries()) if (l.mirror[k] < 0) { scale[axis] = -1; translation[axis] = 2 * mid[axis]; } return { of: l.of, scale, translation }; },
    pieces: pieces.map((p) => {
      const tris = [], n = p.rim.length;
      for (const [a, b, c] of earsOf(p.rim)) tris.push(...face([[spot(a, thick / 2), spot(b, thick / 2), spot(c, thick / 2)]], axis(1), m), ...face([[spot(a, -thick / 2), spot(c, -thick / 2), spot(b, -thick / 2)]], axis(-1), m));
      const outs = p.rim.map((a, i) => { const b = p.rim[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), out = [0, 0, 0]; out[ax] = (b[1] - a[1]) / l; out[ay] = (a[0] - b[0]) / l; return out; });
      // along a bend two sides share their light, and the corner with it; at a real corner each has its own
      const shared = (i, k) => { const [x, y] = [outs[i], outs[(k + n) % n]]; return dot(x, y) > 0.9 ? unit([0, 1, 2].map((e) => x[e] + y[e])) : x; };
      for (let i = 0; i < n; i++) { const a = p.rim[i], b = p.rim[(i + 1) % n], out = outs[i], [na, nb] = [shared(i, i - 1), shared(i, i + 1)];
        // Of the same glass as the pane, not of a stuff of its own: that would be solid, and its shadow on itself and on the bright line beside it, all of them thinner than a
        // pixel, made dashes along the edge of a flying shard that changed all the time. So a shard is one part, too
        const near = (q) => Math.hypot(q[ax] - spot(a, 0)[ax], q[ay] - spot(a, 0)[ay]) < Math.hypot(q[ax] - spot(b, 0)[ax], q[ay] - spot(b, 0)[ay]);
        tris.push(...face([[spot(a, -thick / 2), spot(b, -thick / 2), spot(b, thick / 2)], [spot(a, -thick / 2), spot(b, thick / 2), spot(a, thick / 2)]], out, m).map((t) => ({ ...t, n: t.places.map((q) => (near(q) ? na : nb)) })));
      }
      return { ...p, tris };
    }),
    // a broken edge catches the light in a broad place here and a narrow one there: so each side of a line has its own width at each of its bends. Near the blow a crack is
    // broader; far from it never finer than this, or it would be less than a pixel wide and break up into dashes
    lines: joints.map(({ path: at, from: hit }) => {
      const sides = at.slice(1).map((b, k) => { const a = at[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; });
      // at a bend, halfway between the two
      const outs = at.map((_, k) => { const [x, y] = [sides[Math.max(0, k - 1)], sides[Math.min(sides.length - 1, k)]], o = [x[0] + y[0], x[1] + y[1]], l = Math.hypot(...o) || 1; return [o[0] / l, o[1] / l]; });
      const half = (p, s) => { const x = Math.sin(p[0] * 917.3 + p[1] * 473.1 + s * 57.7) * 43758.5, far = Math.hypot(p[0] - hit[0], p[1] - hit[1]) / Math.min(wide, high); return wideLine / 2 * (0.25 + 1.6 * (x - Math.floor(x)) ** 1.5) * (1 + 0.6 * Math.exp(-far / 0.25)); };
      return [1, -1].flatMap((z) => [1, -1].flatMap((s) => at.slice(1).flatMap((to, k) => {
        const from = at[k], h = z * (thick / 2 + 0.0004), e = (p, o, w) => spot([p[0] + o[0] * s * w, p[1] + o[1] * s * w], h), q = [e(from, outs[k], half(from, s)), e(to, outs[k + 1], half(to, s)), e(to, outs[k + 1], 0), e(from, outs[k], 0)];
        const bevel = (o) => { const v = axis(z).map((x) => x * 0.8); v[ax] = o[0] * s * 0.6; v[ay] = o[1] * s * 0.6; return v; }, ns = [bevel(outs[k]), bevel(outs[k + 1]), axis(z), axis(z)];
        return [[0, 1, 2], [0, 2, 3]].map((c) => { const v = c.map((i) => q[i]), n = cross(sub(v[1], v[0]), sub(v[2], v[0])), way = n[thin] * z > 0 ? c : [c[0], c[2], c[1]]; return { places: way.map((i) => q[i]), ns: way.map((i) => ns[i]) }; });
      })));
    }),
  };
}

// ---- writing: the file as it was, with other meshes
function written(glb, whole, bits, lines, kind, same = { bits: [], lines: [] }) {
  const { json, bin } = glb, chunks = [Buffer.from(bin)], views = [], accessors = [];
  let long = bin.length;
  const put = (buffer) => { const pad = -long & 3; if (pad) { chunks.push(Buffer.alloc(pad)); long += pad; } const from = long; chunks.push(buffer); long += buffer.length; return from; };
  // only the pictures of the old file are kept
  const kept = (json.images ?? []).map((i) => i.bufferView).filter((x) => x !== undefined), viewOf = new Map();
  chunks.length = 0; long = 0;
  for (const v of kept) if (!viewOf.has(v)) { const old = json.bufferViews[v], from = put(Buffer.from(bin.subarray(old.byteOffset ?? 0, (old.byteOffset ?? 0) + old.byteLength))); viewOf.set(v, views.length); views.push({ buffer: 0, byteOffset: from, byteLength: old.byteLength }); }
  const materials = [...(json.materials ?? [])], own = materials.length, dark = own + 1, plainOne = own + 2, { inside } = KINDS[kind];
  materials.push({ name: inside.name, pbrMetallicRoughness: { baseColorFactor: [...inside.color, 1], roughnessFactor: inside.rough, metallicFactor: 0 } });
  // In glass it is a cut edge, which mirrors the sky at one turn of the shard and little at the next; the light that runs inside the glass comes out there, too, so it is never dark. And it is see-through, so that it is drawn among the panes: a solid line would lie half behind the glass of its own shard, darkened by it, and half beside it
  materials.push(kind === 'glass' ? { name: 'crack', alphaMode: 'BLEND', pbrMetallicRoughness: { baseColorFactor: [0.92, 1, 0.97, 0.68], roughnessFactor: 0.16, metallicFactor: 0.9 }, emissiveFactor: [0.028, 0.036, 0.034] } : { name: 'crack', pbrMetallicRoughness: { baseColorFactor: [0.015, 0.012, 0.01, 1], roughnessFactor: 1, metallicFactor: 0 } });
  materials.push({ name: 'plain', pbrMetallicRoughness: { baseColorFactor: [0.7, 0.7, 0.7, 1], roughnessFactor: 0.7, metallicFactor: 0 } });
  const cornerRows = [], orders = [], cornerView = views.length, orderView = views.length + 1;
  // a pane without a picture: its hundreds of shards need no place on one
  const bare = same.bits.length > 0 && !(json.textures ?? []).length;
  let cornersLong = 0, ordersLong = 0;
  views.push(null, null);
  // the shortest number that is the same one in the file: as they stand in memory each has eight places more that say nothing
  const short = (x) => { for (let k = 1; k < 9; k++) { const y = Number(x.toPrecision(k)); if (Math.fround(y) === x) return y; } return x; };
  const meshOf = (tris) => {
    const by = new Map();
    for (const t of tris) { const m = t.m === -2 ? own : t.m === -3 ? dark : t.m < 0 ? plainOne : t.m; if (!by.has(m)) by.set(m, []); by.get(m).push(t); }
    return { primitives: [...by].sort((a, b) => a[0] - b[0]).map(([material, list]) => {
      const known = new Map(), rows = [], order = [];
      for (const t of list) for (let k = 0; k < 3; k++) { const row = [...t.places[k], ...unit(t.n[k]), ...(bare ? [] : t.uv[k])].map(Math.fround), key = row.join(); let i = known.get(key); if (i === undefined) { i = rows.length; known.set(key, i); rows.push(row); } order.push(i); }
      const lo = [0, 1, 2].map((c) => lowest(rows.map((x) => x[c]))), hi = [0, 1, 2].map((c) => highest(rows.map((x) => x[c])));
      const add = (from, type, more = {}) => { accessors.push({ bufferView: cornerView, byteOffset: cornersLong + from, componentType: 5126, count: rows.length, type, ...more }); return accessors.length - 1; };
      const attributes = { POSITION: add(0, 'VEC3', { min: lo.map(short), max: hi.map(short) }), NORMAL: add(12, 'VEC3'), ...(!bare && { TEXCOORD_0: add(24, 'VEC2') }) }, small = rows.length < 65535, raw = Buffer.from((small ? new Uint16Array(order) : new Uint32Array(order)).buffer);
      cornerRows.push(Buffer.from(new Float32Array(rows.flat()).buffer)); cornersLong += rows.length * (bare ? 24 : 32);
      accessors.push({ bufferView: orderView, byteOffset: ordersLong, componentType: small ? 5123 : 5125, count: order.length, type: 'SCALAR' });
      const b = Buffer.concat([raw, Buffer.alloc(-raw.length & 3)]);
      orders.push(b); ordersLong += b.length;
      return { attributes, indices: accessors.length - 1, material };
    }) };
  };
  const named = [['whole', whole], ...bits.map((t, i) => [`bit.${i}`, t]), ...lines.map((t, i) => [`crack.${i}`, t.map((x) => ({ places: x.places, n: x.ns ?? [x.n, x.n, x.n], uv: [[0, 0], [0, 0], [0, 0]], m: x.m ?? -3 }))])].filter(([, t]) => t.length), meshAt = new Map(), meshes = [];
  // three of four patterns of a pane are mirrored ones: a node of their own, and the same triangles
  const likeOf = (name) => { const [word, n] = name.split('.'); return word === 'bit' ? same.bits[n] : word === 'crack' ? same.lines[n] : null; };
  const nodes = named.map(([name, t]) => { const l = likeOf(name), of = l && meshAt.get(`${name.split('.')[0]}.${l.of}`); if (of !== undefined && of !== null) return { name, mesh: of, scale: l.scale, ...(l.translation.some((x) => x) && { translation: l.translation }) }; meshAt.set(name, meshes.length); meshes.push(meshOf(t)); return { name, mesh: meshes.length - 1 }; });
  { const b = Buffer.concat(cornerRows), c = Buffer.concat(orders); views[cornerView] = { buffer: 0, byteOffset: put(b), byteLength: b.length, byteStride: bare ? 24 : 32, target: 34962 }; views[orderView] = { buffer: 0, byteOffset: put(c), byteLength: c.length, target: 34963 }; }
  const out = { asset: { ...json.asset, version: '2.0', generator: 'ORC BLOOD, orc crack' }, scene: 0, scenes: [{ nodes: named.map((_, i) => i) }], nodes, meshes, materials, accessors, bufferViews: views };
  for (const k of ['textures', 'samplers', 'extensionsUsed']) if (json[k]) out[k] = json[k];
  if (json.images) out.images = json.images.map((i) => (i.bufferView === undefined ? i : { ...i, bufferView: viewOf.get(i.bufferView) }));
  const body = Buffer.concat(chunks), rest = Buffer.concat([body, Buffer.alloc(-body.length & 3)]);
  out.buffers = [{ byteLength: rest.length }];
  const text = Buffer.from(JSON.stringify(out)), words = Buffer.concat([text, Buffer.alloc(-text.length & 3, 32)]), head = Buffer.alloc(20), second = Buffer.alloc(8);
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + words.length + rest.length, 8); head.writeUInt32LE(words.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  second.writeUInt32LE(rest.length, 0); second.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, words, second, rest]);
}

/** Closes flat holes, such as an open bottom. A hole that isn't flat stays. */
function closedFlat(net) {
  const rings = loopsOf(openEdges(net.tris).map(([a, b]) => [b, a]));
  for (const l of rings ?? []) {
    let n = [0, 0, 0];
    for (let i = 0; i < l.length; i++) n = n.map((x, k) => x + cross(net.at[l[i]], net.at[l[(i + 1) % l.length]])[k]);
    n = unit(n);
    const d = l.map((v) => dot(net.at[v], n));
    // flat for its own size: a hole in a bulging side isn't, however small it is beside the whole
    const reach = Math.max(...[0, 1, 2].map((k) => highest(l.map((v) => net.at[v][k])) - lowest(l.map((v) => net.at[v][k]))));
    if (highest(d) - lowest(d) > reach * 0.01) continue;
    const u = unit(cross(Math.abs(n[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], n)), w = cross(n, u);
    for (const v of covered([l], (i) => [dot(net.at[i], u), dot(net.at[i], w)])) net.tris.push({ v, n: [n, n, n], uv: v.map((i) => [dot(net.at[i], u), dot(net.at[i], w)]), m: -2, cut: -1 });
  }
}
/** A sheet becomes as thick as this: its other side lies behind it, and its edge is closed. */
function thickened(net, thick) {
  const lean = net.at.map(() => [0, 0, 0]), many = net.at.length, rim = openEdges(net.tris);
  for (const t of net.tris) { const [a, b, c] = t.v.map((v) => net.at[v]), n = cross(sub(b, a), sub(c, a)); for (const v of t.v) lean[v] = lean[v].map((x, k) => x + n[k]); }
  for (let i = 0; i < many; i++) net.at.push(net.at[i].map((x, k) => x - unit(lean[i])[k] * thick));
  net.tris = net.tris.concat(net.tris.map((t) => ({ v: [t.v[0], t.v[2], t.v[1]].map((v) => v + many), n: [t.n[0], t.n[2], t.n[1]].map((n) => n.map((x) => -x)), uv: [t.uv[0], t.uv[2], t.uv[1]], m: t.m, cut: -1 })));
  for (const [a, b] of rim) for (const v of [[b, a, a + many], [b, a + many, b + many]]) { const [p, q, r] = v.map((i) => net.at[i]), n = unit(cross(sub(q, p), sub(r, p))); net.tris.push({ v, n: [n, n, n], uv: [[0, 0], [0, 0], [0, 0]], m: -2, cut: -1 }); }
  for (let k = 0; k < 3; k++) { net.lo[k] = lowest(net.at.map((p) => p[k])); net.hi[k] = highest(net.at.map((p) => p[k])); }
}

/** The pieces of a .glb: { glb, bits: { kind, pieces, joints, sets }, said }. Throws with what is wrong and what to do. */
export function cracked(bytes, { as, pieces, grain = 'y', seed = 1, close = false, thick = 0 } = {}) {
  if (!KINDS[as]) throw no(`${as ?? 'nothing'} is no kind of stuff that breaks`, `--as ${Object.keys(KINDS).join(', --as ')}`);
  const glb = readGlb(bytes), net = solidOf(glb), many = pieces ?? KINDS[as].pieces, said = [];
  if (!Number.isInteger(many) || many < 2 || many > LIMITS.pieces) throw no('--pieces is a whole number from 2 to 60', 'For example: --pieces 26');
  if (thick > 0) thickened(net, thick);
  if (close) closedFlat(net);
  const open = openEdges(net.tris);
  if (open.length) {
    const at = net.at[open[0][0]].map((x) => x.toFixed(3)).join(', ');
    throw no(`it isn't closed: ${open.length} edges are open, one of them at ${at}`, 'Only something solid can break. --close shuts flat holes, such as an open bottom; --thick 0.005 makes a sheet 5 mm thick; else close it in the program that made it.');
  }
  const whole = volumeOf(net.at, net.tris);
  if (!(whole > 0)) throw no(whole < 0 ? 'its triangles look inwards' : 'it has no inside', 'Turn its faces outwards in the program that made it.');
  const drawn = (at, t) => ({ places: t.v.map((v) => at[v]), n: t.n, uv: t.uv, m: t.m }), spread = sub(net.hi, net.lo), flat = as === 'glass' && Math.min(...spread) < Math.max(...spread) * 0.05;
  let made, joints, sets, lines, kg, same;
  if (flat) {
    const p = panePieces(net, { seed });
    ({ joints, sets, lines } = p);
    const placed = (l) => (l ? p.placed(l) : null);
    same = { bits: p.pieces.map((x) => placed(x.like)), lines: joints.map((x) => placed(x.like)) };
    made = p.pieces.map((x) => ({ tris: x.tris, volume: x.volume, held: x.held, poly: x.rim ?? x.poly, like: x.like }));
  } else {
    const t = together(solidPieces(net, { as, pieces: many, grain, seed }), whole * 0.0015);
    for (const [i, p] of t.pieces.entries()) for (const c of p.parts) if (openEdges(c.tris).length) throw no(`piece ${i} isn't closed`, 'Take another --seed.');
    const all = t.pieces.reduce((s, p) => s + p.volume, 0);
    if (as !== 'stone' && as !== 'wood' && Math.abs(all / whole - 1) > 0.001 || Math.abs(all / whole - 1) > 0.05) throw no(`its pieces have ${(all / whole * 100).toFixed(1)} % of its volume`, 'Its triangles run into each other. Take another --seed, or export it as one clean solid.');
    if (t.pieces.length > LIMITS.pieces) throw no(`it falls into ${t.pieces.length} pieces, and a thing has at most ${LIMITS.pieces}`, `It is made of many solids, or cut too finely. Take fewer, --pieces ${Math.max(2, Math.floor(many * LIMITS.pieces / t.pieces.length * 0.8))}, or split the model into several things.`);
    joints = glued(t.pieces, t.joints, net.size);
    lines = linesOf(t.pieces, joints, Math.max(0.0012, net.size * (as === 'wood' ? 0.0015 : 0.006)), as === 'wood' ? { x: 0, y: 1, z: 2 }[grain] : -1);
    if (as === 'clay') lines.push(...bitesOf(t.pieces, joints, net.size));
    const wide = fineness(t.pieces.flatMap((p) => p.parts), as, net.size), seen = (c) => (as === 'stone' || as === 'wood' ? rough(c, as, net.size, wide) : c), tris = (c) => c.tris.map((x) => drawn(c.at, x));
    made = t.pieces.map((p) => ({ tris: p.parts.flatMap((c) => tris(seen(c))), solid: p.parts.flatMap(tris), volume: p.volume, held: false }));
    sets = [{ at: [0, 1, 2].map((k) => (net.lo[k] + net.hi[k]) / 2), pieces: [0, made.length], joints: [0, joints.length] }];
  }
  kg = KINDS[as].dense;
  const bits = { kind: as, grain: { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[grain], lo: net.lo, hi: net.hi, sets, joints: joints.map(({ a, b, at, normal, area, later }) => ({ a, b, at, normal, area, ...(later && { later }) })), pieces: made.map((p) => { const places = (p.solid ?? p.tris).flatMap((t) => t.places); return { ...boxOf(places), kg: p.volume * kg, held: p.held, ...(!flat && { corners: cornersOf(places) }), ...(p.poly && !p.like && { rim: p.poly }) }; }) };
  const out = written(glb, net.tris.map((t) => drawn(net.at, t)), made.map((p) => p.tris), lines, as, same);
  said.push(`${made.length} pieces${sets.length > 1 ? ` in ${sets.length} patterns` : ''}, ${joints.length} joints, ${made.reduce((s, p) => s + p.tris.length, 0)} triangles, ${(out.length / 1024).toFixed(0)} KB, ${(whole * kg).toFixed(1)} kg`);
  return { glb: out, bits, said };
}

/** What is wrong with the pairs of a game: the rules in game/NAME_bits.blood and the model in assets/NAME_bits.glb have to come from one run, or pieces are seen where the rules have none. */
export function strays(game) {
  const out = [];
  for (const f of filesIn(path.join(game, 'game')).filter((f) => /^[a-z][a-z0-9_]*_bits\.blood$/.test(f))) {
    const text = fs.readFileSync(path.join(game, 'game', f), 'utf8'), name = f.slice(0, -'_bits.blood'.length), model = `assets/${name}_bits.glb`, at = path.join(game, model);
    if (!text.startsWith('/// Written by orc crack')) continue;
    const again = `Run orc crack ${name} again, with the same options as before: it writes both files.`;
    if (!fs.existsSync(at)) { out.push({ where: model, what: `it isn't there, and game/${f} belongs to it`, fix: again }); continue; }
    if (/^\/\/\/ Its model: ([0-9a-f]{16})$/m.exec(text)?.[1] !== sum(fs.readFileSync(at)).slice(0, 16)) out.push({ where: `game/${f}`, what: `it isn't from the same run of orc crack as ${model}, so pieces would be seen where the rules have none`, fix: again });
    const made = /^\/\/\/ Made from (assets\/[a-z0-9_]+\.glb): ([0-9a-f]{16})$/m.exec(text), source = made && path.join(game, made[1]);
    if (made && fs.existsSync(source) && sum(fs.readFileSync(source)).slice(0, 16) !== made[2]) out.push({ where: made[1], what: `it was changed after orc crack made the pieces, so the game shows and breaks the old one`, fix: again });
  }
  return out;
}

/** The real corners of a piece that matter for what it lies on: always the one that stands out furthest beyond those taken already, any way one may turn it. */
const AROUND = Array.from({ length: 600 }, (_, i) => { const y = 1 - (i + 0.5) / 300, r = Math.sqrt(1 - y * y), a = i * 2.399963229728653; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
export function cornersOf(points, many = CORNERS) {
  const far = AROUND.map((d) => { let best = 0, high = -Infinity; for (let i = 0; i < points.length; i++) { const x = dot(points[i], d); if (x > high) { high = x; best = i; } } return { best, high, have: -Infinity }; }), kept = [];
  for (let next = 0; kept.length < many;) {
    const p = points[far[next].best];
    kept.push(p);
    for (let k = 0; k < far.length; k++) { far[k].have = Math.max(far[k].have, dot(p, AROUND[k])); if (far[k].high - far[k].have > far[next].high - far[next].have) next = k; }
  }
  return kept;
}

// ---- the command
const round = (x) => { const s = String(Number(x.toPrecision(6))); return /[.e]/.test(s) ? s.replace(/^(-?\d+)e/, '$1.0e') : `${s}.0`; };
/** The cuts that a rules file knows, the oldest first and its own last: their rows as they stand there, sign for sign, for a save knows a thing again by every digit of them. */
export function cutsIn(file, name) {
  const text = file.replaceAll('\r\n', '\n'), big = name.toUpperCase(), rows = (what) => text.match(new RegExp(`^priv const ${big}_${what}: \\[f32; (\\d+)\\] = \\[\\n([^\\]]*)\\n\\]$`, 'm')), out = [];
  for (let k = 1; ; k++) {
    const [p, j, s] = ['PIECES', 'JOINTS', 'SETS'].map((x) => rows(`WAS${k}_${x}`) ?? null);
    if (!p || !j || !s) break;
    out.push([p, j, s].map(([, many, text]) => ({ many: Number(many), text })));
  }
  const own = ['PIECES', 'JOINTS', 'SETS'].map(rows);
  if (own.every(Boolean)) out.push(own.map(([, many, text]) => ({ many: Number(many), text })));
  return out;
}
/** The rules' half, as a file of the game: plain numbers, so that a game never waits for the model to know how its things break. */
export function rulesOf(name, bits, glb, source = null, before = []) {
  const v = (p) => `kit.vec3(${p.map(round).join(', ')})`, rows = (all) => all.map((r) => `    ${r.map(round).join(', ')},`).join('\n');
  const pieces = bits.pieces.map((p) => [...p.mid, ...p.half, ...p.turn, p.kg, p.held ? 1 : 0]), joints = bits.joints.map((j) => [j.a, j.b, ...j.at, ...j.normal, j.later ? -j.area : j.area]), sets = bits.sets.map((s) => [...s.at, ...s.pieces, ...s.joints]), big = name.toUpperCase(), corners = bits.pieces.map((p) => p.corners?.flat() ?? (p.rim ? [p.rim.length, ...p.rim.flat()] : [])).filter((c) => c.length);
  // earlier cuts, for saves from then. One that is the same as the new one is none
  const same = (a, b) => a.every((x, i) => x.text === b[i].text), now = [pieces, joints, sets].map((x) => ({ text: rows(x) })), was = before.filter((x, i) => !same(x, now) && !before.slice(0, i).some((y) => same(x, y)));
  return `/// Written by orc crack, together with assets/${name}_bits.glb: how ${name} breaks. Don't change it by hand; run orc crack again.
/// Its model: ${sum(glb).slice(0, 16)}
${source ? `/// Made from assets/${name}.glb: ${sum(source).slice(0, 16)}
` : ''}namespace game

pub fn ${name}_bits() -> kit.Bits { kit.bits_of(${{ clay: 2, glass: 3 }[bits.kind] ?? 1}, .${bits.kind[0].toUpperCase()}${bits.kind.slice(1)}, ${v(bits.grain)}, ${v(bits.lo)}, ${v(bits.hi)}, ${big}_PIECES, ${big}_JOINTS, ${big}_SETS, ${corners.flat().length ? `${big}_CORNERS` : '[]'})${was.map((_, k) => `.before(${big}_WAS${k + 1}_PIECES, ${big}_WAS${k + 1}_JOINTS, ${big}_WAS${k + 1}_SETS)`).join('')} }

priv const ${big}_PIECES: [f32; ${pieces.flat().length}] = [
${rows(pieces)}
]
priv const ${big}_JOINTS: [f32; ${joints.flat().length}] = [
${rows(joints)}
]
priv const ${big}_SETS: [f32; ${sets.flat().length}] = [
${rows(sets)}
]
${corners.flat().length ? `priv const ${big}_CORNERS: [f32; ${corners.flat().length}] = [
${rows(corners)}
]
` : ''}${was.map((x, k) => `/// How it was cut before, for saves from then
${['PIECES', 'JOINTS', 'SETS'].map((what, i) => `priv const ${big}_WAS${k + 1}_${what}: [f32; ${x[i].many}] = [
${x[i].text}
]
`).join('')}`).join('')}`;
}
export const help = `orc crack NAME --as clay|stone|wood|glass [--from FILE.glb] [--pieces 26] [--grain x|y|z] [--seed 1] [--close] [--thick 0.005] [--forget] [--json]
  Prepares the pieces of a thing that can break: assets/NAME_bits.glb to look at, and game/NAME_bits.blood for the rules.
  It reads assets/NAME.glb, or FILE.glb, and never changes it. Any solid model will do, whoever made it.
  --as       how it breaks: clay in shards, stone in few lumps, wood along its grain, a flat rectangle of glass in rays from where it is struck
  --pieces   2 to 60. A pane has its own number
  --grain    which way the wood runs, y (upright) if you don't say
  --seed     another number, other pieces
  --close    shuts flat holes, such as an open bottom
  --thick    makes a sheet without a back so many metres thick
  --forget   cut anew, a thing keeps the numbers of its earlier cuts, so that saves from then find it. This drops them: for a game that nobody has saves of yet
  Then: kit.wreck in engine/kit/README.md, "Things that break".`;
export async function crack(argv) {
  const { named, plain } = options(argv, { as: true, from: true, pieces: true, grain: true, seed: true, close: false, thick: true, forget: false }), game = findGame(), [name] = plain;
  if (plain.length !== 1 || !/^[a-z][a-z0-9_]{0,40}$/.test(name) || /__|_$/.test(name)) throw no('it needs the name of one thing, in small letters', 'For example: orc crack vase --as clay');
  if (named.grain !== undefined && !['x', 'y', 'z'].includes(named.grain)) throw no(`--grain ${named.grain} is no direction`, 'x, y or z');
  const number = (k, whole) => { if (named[k] === undefined) return undefined; const x = Number(named[k]); if (!Number.isFinite(x) || x < 0 || (whole && !Number.isInteger(x))) throw no(`--${k} is a ${whole ? 'whole ' : ''}number, 0 or more`, `For example: --${k} ${whole ? 3 : 0.005}`); return x; };
  const from = named.from ?? path.join(game, 'assets', `${name}.glb`);
  if (!fs.existsSync(from)) throw no(`there is no ${named.from ?? `assets/${name}.glb`}`, 'Make it with orc make, or name another file with --from FILE.glb.');
  const files = [path.join(game, 'assets', `${name}_bits.glb`), path.join(game, 'game', `${name}_bits.blood`)];
  for (const [i, f] of files.entries()) {
    const kind = fs.lstatSync(f, { throwIfNoEntry: false });
    if (kind && !kind.isFile()) throw no(`${path.relative(game, f)} is no ordinary file`, 'Move it elsewhere.');
    const ours = !kind || (i ? fs.readFileSync(f, 'utf8').startsWith('/// Written by orc crack') : (() => { try { return readGlb(fs.readFileSync(f)).json.asset.generator === 'ORC BLOOD, orc crack'; } catch { return false; } })());
    if (!ours) throw no(`${path.relative(game, f)} is there already, and orc crack didn't make it`, 'Give the thing another name, or move that file elsewhere.');
  }
  let made;
  try { made = cracked(fs.readFileSync(from), { as: named.as, pieces: number('pieces', true), grain: named.grain, seed: number('seed', true) ?? 1, close: !!named.close, thick: number('thick', false) ?? 0 }); } catch (e) {
    if (e.name !== 'Stopped') throw e;
    return { verdict: 'fail', problems: [{ where: named.from ?? `assets/${name}.glb`, what: e.message, fix: e.fix }], lines: [] };
  }
  fs.mkdirSync(path.dirname(files[0]), { recursive: true });
  fs.writeFileSync(files[0], made.glb);
  const before = named.forget || !fs.existsSync(files[1]) ? [] : cutsIn(fs.readFileSync(files[1], 'utf8'), name), rules = rulesOf(name, made.bits, made.glb, named.from ? null : fs.readFileSync(from), before), kept = cutsIn(rules, name).length - 1;
  fs.writeFileSync(files[1], rules);
  if (kept) made.said.push(`It keeps ${kept === 1 ? 'the cut' : `${kept} cuts`} from before, so that saves from then still open it where it was broken. Has nobody such a save yet? --forget drops ${kept === 1 ? 'it' : 'them'}`);
  tell(`made assets/${name}_bits.glb and game/${name}_bits.blood`);
  return { verdict: 'pass', problems: [], file: `assets/${name}_bits.glb`, pieces: made.bits.pieces.length, joints: made.bits.joints.length, patterns: made.bits.sets.length, lines: [...made.said, `In the game: fn breaks() -> bool { true }, .model("${name}_bits.glb") in about, let k = w.kind(${name}_bits(), .File(NUMBER)) and w.stand(k, at, kit.Turn {}, .Floor)`], unchecked: ['nobody has looked at its pieces: strike it in the game and look with orc see'] };
}
