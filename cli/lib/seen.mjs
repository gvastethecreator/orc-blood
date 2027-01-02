// A picture of names: a game's own drawing commands, read without a browser and without a graphics card. Every point of it holds which thing one
// sees there, and not a colour. So it tells what is in sight, how large, and what stands before what.
//
// It knows how kit/plain lays out what it hands over: the numbers below stand in kit/plain/plain.blood under the same names, and
// cli/tests/sense.test.mjs holds the two against each other. What it can't read it names in `passed`, and never leaves out in silence.
export const LIGHT = 51, THINGS = 7, CORNER_BYTES = 64, THING_BYTES = 80;
/** The commands it reads, by their names and numbers in packages/render/commands.blood (OP_BUFFER ..). */
export const OPS = { BUFFER: 1, FREE: 2, WRITE_BUFFER: 3, PIPELINE: 11, PASS: 12, USE_PIPELINE: 13, VERTICES: 15, INDICES: 16, DRAW: 17, DRAW_INDEXED: 18 };
/** What is laid over the picture and has no shape here: the numbers of its pipelines (screens.blood, decals.blood, signs.blood, surf.blood, meadow.blood). */
export const LAID = { SCREEN_PIPELINE: 130, DECAL_PIPELINE: 271, SIGN_PIPELINE: 244, SURF: 126, MEADOW_LIGHT: 763 };
/** The painter's own (plain.blood), counted from PIPELINES. */
export const PIPELINES = 30, AIR = { SMOKE: 8, SPARK: 9, SEA: 13, BEAMS_ON: 18 };
const LAID_AS = { [LAID.SCREEN_PIPELINE]: 'what a monitor shows', [LAID.DECAL_PIPELINE]: 'marks that lie on things', [LAID.SIGN_PIPELINE]: 'signs', [LAID.SURF]: 'open water', [LAID.MEADOW_LIGHT]: 'grass',
  [PIPELINES + AIR.SMOKE]: 'smoke', [PIPELINES + AIR.SPARK]: 'fire and sparks', [PIPELINES + AIR.SEA]: 'open water', [PIPELINES + AIR.BEAMS_ON]: 'beams of light' };
/** Where the pipelines of cut-out pictures begin (cut.blood, season.blood), 20 numbers each, and how much higher those with painted light are. */
export const CUTS = { CUT: 340, CUT_BOTH: 360, LEAVES: 460 }, OWN_LIGHT = 90000;
const loose = (id) => Object.values(CUTS).some((n) => id % OWN_LIGHT >= n && id % OWN_LIGHT < n + 20);
/** In the last number of a thing: it opens where it stands before Picture.see. */
export const OPENS = 64;
const CORNER = CORNER_BYTES / 4, THING = THING_BYTES / 4;
export const WIDE = 320, HIGH = 180;

/** Keeps the buffers that matter, and what the last picture drew. Hand over every stream, in order. */
export class Reader {
  constructor() { this.shapes = new Map(); this.buffers = new Map(); this.pipelines = new Map(); this.draws = []; this.passed = new Map(); this.laid = new Set(); this.known = false; }
  feed(stream) {
    const w = new Uint32Array(stream.buffer, stream.byteOffset, stream.length >> 2);
    let light = false, pipeline = 0, corners = 0, indices = 0, things = false, begun = false;
    for (let p = 0; p < w.length;) {
      const op = w[p], n = w[p + 1], a = p + 2;
      p = a + n;
      if (op <= OPS.WRITE_BUFFER) this.shapes.delete(w[a]);
      if (op === OPS.BUFFER) this.buffers.set(w[a], new Uint8Array(w[a + 1]));
      else if (op === OPS.FREE) this.buffers.delete(w[a]);
      else if (op === OPS.WRITE_BUFFER) this.buffers.get(w[a])?.set(stream.subarray((a + 3) * 4, (a + 3) * 4 + w[a + 2]), w[a + 1]);
      else if (op === OPS.PIPELINE) this.pipelines.set(w[a], { cull: w[a + 6], blend: w[a + 8] });
      else if (op === OPS.PASS) {
        light = false;
        for (let i = 0; i < w[a]; i++) if (w[a + 2 + i * 8] === LIGHT) light = true;
        if (light && !begun) { begun = this.known = true; this.draws = []; this.passed = new Map(); this.laid = new Set(); }
        corners = indices = 0; things = false;
      } else if (op === OPS.USE_PIPELINE) pipeline = w[a];
      else if (op === OPS.VERTICES) { if (w[a] === 0) corners = w[a + 1]; if (w[a] === 1) things = w[a + 1] === THINGS; }
      else if (op === OPS.INDICES) indices = w[a];
      else if ((op === OPS.DRAW || op === OPS.DRAW_INDEXED) && light && LAID_AS[pipeline % OWN_LIGHT]) this.laid.add(LAID_AS[pipeline % OWN_LIGHT]);
      else if (op === OPS.DRAW_INDEXED && light && corners) {
        // glass hides nothing, and figures have corners of another form
        const how = this.pipelines.get(pipeline);
        if (!things || how?.blend) this.passed.set(corners, how?.blend ? 'glass' : 'other');
        else this.draws.push({ corners, indices, count: w[a], many: w[a + 1], from: w[a + 2], base: w[a + 3] | 0, first: w[a + 4], cull: how?.cull ?? 1, loose: loose(pipeline) });
      }
    }
  }
  /** Each placed shape of the last picture: { mesh, at (from the eye), rows, draw }. Two shapes at one place with one name are one thing. */
  placed(nameOf) {
    const bytes = this.buffers.get(THINGS), all = [];
    if (!bytes) return all;
    const f = new Float32Array(bytes.buffer);
    for (const d of this.draws) for (let i = 0; i < d.many; i++) {
      const o = (d.first + i) * THING;
      all.push({ draw: d, name: nameOf(d.corners), rows: f.subarray(o, o + 12), from: [f[o + 3], f[o + 7], f[o + 11]], opens: (f[o + 19] & OPENS) !== 0 });
    }
    return all;
  }
  mesh(d) {
    if (d.mesh) return d.mesh;
    const c = this.buffers.get(d.corners), i = this.buffers.get(d.indices);
    return { corners: new Float32Array(c.buffer), indices: new Uint32Array(i.buffer) };
  }
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
export function view(camera, wide = WIDE, high = HIGH) {
  const ahead = unit(camera.ahead), right = unit(cross(ahead, camera.up)), up = cross(right, ahead), t = Math.tan(camera.lens * Math.PI / 360);
  return { ahead, right, up, fx: high / 2 / t, near: Math.max(camera.near ?? 0.1, 0.02), wide, high };
}

// A figure's skin is worked out on the card alone. Here it is a box round its pose, narrower than that, for arms and capes make it wide.
const SLIM = 0.6, SIDES = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
const CUBE = { corners: new Float32Array(8 * CORNER), indices: new Uint32Array(SIDES.flatMap(([a, b, c, d]) => [a, b, c, a, c, d])) };
for (let k = 0; k < 8; k++) for (let a = 0; a < 3; a++) CUBE.corners[k * CORNER + a] = (k >> a & 1) - 0.5;
/** A box in the world as a placed shape. Null when the eye is in it: that is who plays, seen through their own eyes. */
export function boxed(name, [lo, hi], eye) {
  const mid = lo.map((x, i) => (x + hi[i]) / 2 - eye[i]), size = lo.map((x, i) => (hi[i] - x) * (i === 1 ? 1 : SLIM));
  if (mid.every((m, i) => Math.abs(m) <= size[i] / 2 + 0.05)) return null;
  return { name, from: [mid[0], lo[1] - eye[1], mid[2]], rows: [size[0], 0, 0, mid[0], 0, size[1], 0, mid[1], 0, 0, size[2], mid[2]], draw: { mesh: CUBE, from: 0, count: 36, base: 0, cull: 0 } };
}

/** Paints one placed shape. `depth` holds 1 / distance (larger is nearer), `put(point, nearness)` is told of each point it covers in front. */
let room = new Float32Array(3 * 4096);
export function paint(reader, one, v, put) {
  const { corners, indices } = reader.mesh(one.draw), { rows: r, draw } = one, many = corners.length / CORNER | 0, { ahead: h, right: g, up: u, fx, near, wide, high } = v;
  if (room.length < many * 3) room = new Float32Array(many * 4);
  const c = room;
  for (let k = 0; k < many; k++) {
    const x = corners[k * CORNER], y = corners[k * CORNER + 1], z = corners[k * CORNER + 2];
    const a = r[0] * x + r[1] * y + r[2] * z + r[3], b = r[4] * x + r[5] * y + r[6] * z + r[7], d = r[8] * x + r[9] * y + r[10] * z + r[11];
    c[k * 3] = a * g[0] + b * g[1] + d * g[2]; c[k * 3 + 1] = a * u[0] + b * u[1] + d * u[2]; c[k * 3 + 2] = a * h[0] + b * h[1] + d * h[2];
  }
  const cx = wide / 2, cy = high / 2;
  const flat = (x0, y0, w0, x1, y1, w1, x2, y2, w2) => {
    // clockwise on a screen whose y goes down is against the clock seen from the front
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (area === 0 || (area > 0 && draw.cull)) return;
    const lo = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5)), hi = Math.min(wide - 1, Math.floor(Math.max(x0, x1, x2) - 0.5));
    const top = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5)), end = Math.min(high - 1, Math.floor(Math.max(y0, y1, y2) - 0.5));
    if (lo > hi || top > end) return;
    const s = 1 / area;
    for (let y = top; y <= end; y++) for (let x = lo; x <= hi; x++) {
      const px = x + 0.5, py = y + 0.5;
      const b0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) * s, b1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) * s, b2 = 1 - b0 - b1;
      if (b0 < 0 || b1 < 0 || b2 < 0) continue;
      put(y * wide + x, b0 * w0 + b1 * w1 + b2 * w2);
    }
  };
  const poly = [];
  for (let k = draw.from; k + 2 < draw.from + draw.count; k += 3) {
    const t = [indices[k] + draw.base, indices[k + 1] + draw.base, indices[k + 2] + draw.base];
    const z = [c[t[0] * 3 + 2], c[t[1] * 3 + 2], c[t[2] * 3 + 2]];
    if (z[0] < near && z[1] < near && z[2] < near) continue;
    const to = (x, y, zz) => [cx + x / zz * fx, cy - y / zz * fx, 1 / zz];
    if (z[0] >= near && z[1] >= near && z[2] >= near) {
      const [A, B, C] = t.map((i) => to(c[i * 3], c[i * 3 + 1], c[i * 3 + 2]));
      if (Math.max(A[0], B[0], C[0]) < 0 || Math.min(A[0], B[0], C[0]) > wide || Math.max(A[1], B[1], C[1]) < 0 || Math.min(A[1], B[1], C[1]) > high) continue;
      flat(...A, ...B, ...C);
      continue;
    }
    // cut at the near plane
    poly.length = 0;
    for (let i = 0; i < 3; i++) {
      const p = t[i] * 3, q = t[(i + 1) % 3] * 3, zp = c[p + 2], zq = c[q + 2];
      if (zp >= near) poly.push(to(c[p], c[p + 1], zp));
      if ((zp >= near) !== (zq >= near)) { const m = (near - zp) / (zq - zp); poly.push(to(c[p] + (c[q] - c[p]) * m, c[p + 1] + (c[q + 1] - c[p + 1]) * m, near)); }
    }
    for (let i = 1; i + 1 < poly.length; i++) flat(...poly[0], ...poly[i], ...poly[i + 1]);
  }
}

/** The picture of names: { who: number of the thing at each point or -1, near, things: [{ name, at, points, box, ... }] }. */
export function picture(reader, camera, nameOf, { boxes = [], wide = WIDE, high = HIGH } = {}) {
  const v = view(camera, wide, high), near = new Float32Array(wide * high), who = new Int32Array(wide * high).fill(-1), placed = [...reader.placed(nameOf), ...boxes];
  const things = [], byPlace = new Map();
  for (const one of placed) {
    const at = one.from.map((x, i) => x + camera.eye[i]), key = `${one.name} ${at.map((x) => x.toFixed(2)).join(' ')}`;
    let k = byPlace.get(key);
    if (k === undefined) { k = things.length; byPlace.set(key, k); things.push({ k, name: one.name, at, parts: [], points: 0, unsure: false }); }
    things[k].parts.push(one);
    // leaves have holes that nobody sees here, a wall may open for the camera, and a figure is a box
    if (one.draw.loose || one.opens || one.draw.mesh) things[k].unsure = true;
    paint(reader, one, v, (p, d) => { if (d > near[p]) { near[p] = d; who[p] = k; } });
  }
  for (let p = 0; p < who.length; p++) {
    if (who[p] < 0) continue;
    const t = things[who[p]], x = p % wide, y = p / wide | 0;
    t.points += 1;
    t.nearest = Math.max(t.nearest ?? 0, near[p]);
    t.box = t.box ? [Math.min(t.box[0], x), Math.min(t.box[1], y), Math.max(t.box[2], x), Math.max(t.box[3], y)] : [x, y, x, y];
  }
  return { v, near, who, things, camera, wide, high };
}

/** How much of one thing is hidden, and by what (`by`: number in `things` and points): painted alone, and compared. `unsure`: something that isn't closed, or is only a box, stands before it. */
export function hidden(reader, pic, thing) {
  const own = new Float32Array(pic.wide * pic.high), by = new Map();
  for (const one of thing.parts) paint(reader, one, pic.v, (p, d) => { if (d > own[p]) own[p] = d; });
  let whole = 0, seen = 0, box = null, unsure = false;
  for (let p = 0; p < own.length; p++) {
    if (!own[p]) continue;
    whole += 1;
    const x = p % pic.wide, y = p / pic.wide | 0;
    box = box ? [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)] : [x, y, x, y];
    if (thing.ks ? thing.ks.has(pic.who[p]) : pic.who[p] === thing.k) seen += 1; else { const k = pic.who[p]; unsure ||= !!pic.things[k]?.unsure; by.set(k, (by.get(k) ?? 0) + 1); }
  }
  return { whole, seen, share: whole ? 1 - seen / whole : 0, box, by: [...by].sort((a, b) => b[1] - a[1]), unsure };
}

/** The corners that a draw uses, where each begins. A shape that is sent anew and has got smaller leaves its old ones behind it in the buffer, and a
 *  shape may have some that no triangle has. Kept until its triangles are sent anew. */
function used(reader, draw) {
  if (draw.used) return draw.used;
  const { indices, from, count, base } = draw, key = `${from} ${count} ${base}`, kept = reader.shapes?.get(indices) ?? new Map();
  if (!kept.has(key)) kept.set(key, Uint32Array.from(new Set(reader.mesh(draw).indices.subarray(from, from + count)), (i) => (i + base) * CORNER));
  // a box in the place of a figure has no buffer
  if (indices !== undefined) reader.shapes?.set(indices, kept);
  return (draw.used = kept.get(key));
}
/** Its measures in the world: lowest and highest corner. */
export function measures(reader, thing, eye) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { rows: r, draw } of thing.parts) {
    const { corners } = reader.mesh(draw);
    for (const k of used(reader, draw)) for (let a = 0; a < 3; a++) {
      const x = r[a * 4] * corners[k] + r[a * 4 + 1] * corners[k + 1] + r[a * 4 + 2] * corners[k + 2] + r[a * 4 + 3] + eye[a];
      if (x < lo[a]) lo[a] = x;
      if (x > hi[a]) hi[a] = x;
    }
  }
  return { lo, hi };
}

/** Tells of each triangle of a part that lies over or below one of the points (x, z, from the eye), how high it is there, and which corners it has. */
function heights(reader, { rows: r, draw }, points, tell) {
  const { corners, indices } = reader.mesh(draw), at = (i) => {
    const k = (indices[i] + draw.base) * CORNER, x = corners[k], y = corners[k + 1], z = corners[k + 2];
    return [r[0] * x + r[1] * y + r[2] * z + r[3], r[4] * x + r[5] * y + r[6] * z + r[7], r[8] * x + r[9] * y + r[10] * z + r[11]];
  };
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of points) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  for (let k = draw.from; k + 2 < draw.from + draw.count; k += 3) {
    const a = at(k), b = at(k + 1), c = at(k + 2);
    if (Math.max(a[0], b[0], c[0]) < x0 || Math.min(a[0], b[0], c[0]) > x1 || Math.max(a[2], b[2], c[2]) < z0 || Math.min(a[2], b[2], c[2]) > z1) continue;
    const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
    if (Math.abs(area) < 1e-9) continue;
    for (let i = 0; i < points.length; i++) {
      const [px, pz] = points[i];
      const u = ((b[0] - px) * (c[2] - pz) - (c[0] - px) * (b[2] - pz)) / area, w = ((c[0] - px) * (a[2] - pz) - (a[0] - px) * (c[2] - pz)) / area, q = 1 - u - w;
      if (u >= 0 && w >= 0 && q >= 0) tell(i, u * a[1] + w * b[1] + q * c[1], k);
    }
  }
}

/** How far up a part's corner faces, from -1 to 1, by its normal. Null when it has none. */
function facing(r, corners, k) {
  const n = [3, 4, 5].map((i) => corners[k + i]), turned = (a, b) => (r[a + 1] * r[b + 2] - r[a + 2] * r[b + 1]) * n[0] + (r[a + 2] * r[b] - r[a] * r[b + 2]) * n[1] + (r[a] * r[b + 1] - r[a + 1] * r[b]) * n[2];
  // as the picture turns it: a part that is stretched or mirrored turns its normals in another way than its corners
  const to = [turned(4, 8), turned(8, 0), turned(0, 4)], mirrored = r[0] * (r[5] * r[10] - r[6] * r[9]) - r[1] * (r[4] * r[10] - r[6] * r[8]) + r[2] * (r[4] * r[9] - r[5] * r[8]) < 0, long = Math.hypot(...to);
  return long > 0 ? to[1] / long * (mirrored ? -1 : 1) : null;
}
/** The pieces of a thing, each { lo, hi } from the eye: what hangs together by its triangles, or touches. For each part of it, which piece a corner is of. So a
 *  board high up that is drawn with a post says nothing of the post. */
const MOST = 400;
function pieces(reader, t) {
  if (t.pieces) return t.pieces;
  const all = [], root = (a) => { while (all[a].in !== a) a = all[a].in = all[all[a].in].in; return a; }, join = (a, b) => { a = root(a); b = root(b); if (a !== b) all[b].in = a; };
  const parts = t.parts.map(({ rows: r, draw }) => {
    const { corners, indices } = reader.mesh(draw), places = new Map(), of = new Map(), its = (i) => {
      const k = (indices[i] + draw.base) * CORNER;
      if (!of.has(k)) {
        // corners at one place are one, for an edge that is hard is drawn with several
        const key = `${corners[k]} ${corners[k + 1]} ${corners[k + 2]}`;
        if (!places.has(key)) { const at = [0, 4, 8].map((o) => r[o] * corners[k] + r[o + 1] * corners[k + 1] + r[o + 2] * corners[k + 2] + r[o + 3]); places.set(key, all.length); all.push({ in: all.length, lo: at, hi: at }); }
        of.set(k, places.get(key));
      }
      return of.get(k);
    };
    for (let i = draw.from; i + 2 < draw.from + draw.count; i += 3) { const a = its(i); join(a, its(i + 1)); join(a, its(i + 2)); }
    return of;
  });
  const roots = () => { const by = new Map(); for (const [a, { lo, hi }] of all.entries()) { const k = root(a), b = by.get(k); if (b) for (let i = 0; i < 3; i++) { b.lo[i] = Math.min(b.lo[i], lo[i]); b.hi[i] = Math.max(b.hi[i], hi[i]); } else by.set(k, { k, lo: [...lo], hi: [...hi] }); } return by; };
  const loose = [...roots().values()].sort((a, b) => a.lo[0] - b.lo[0]), many = loose.length > MOST;
  for (const [n, a] of loose.entries()) for (let m = n + 1; m < loose.length && (many || loose[m].lo[0] <= a.hi[0] + 0.02); m++) { const b = loose[m]; if (many || [1, 2].every((i) => a.lo[i] <= b.hi[i] + 0.02 && b.lo[i] <= a.hi[i] + 0.02)) join(a.k, b.k); if (many) break; }
  const by = roots();
  return (t.pieces = parts.map((of) => (k) => by.get(root(of.get(k)))));
}
/** How far a thing is over what lies below it: { gap, name, k, unsure }, null when nothing does. Asked at many places of its underside, for it may stand on
 *  legs, on a slope or round a hole, and the nearest one counts. What cuts into its lower half carries it: then the gap is less than nothing. But nothing
 *  stands on an underside, such as that of the thigh over a boot in a leap, nor on what comes from higher up and touches only its upper half, such as
 *  the tail of a coat. A stand that is higher than the hat on it comes from below. */
const ACROSS = 7, FEET = 64;
export function rests(reader, pic, thing, others) {
  const { lo, hi } = measures(reader, thing, [0, 0, 0]), middle = (lo[1] + hi[1]) / 2, points = [], own = [];
  for (let i = 0; i < ACROSS; i++) for (let k = 0; k < ACROSS; k++) points.push([lo[0] + (i + 0.5) / ACROSS * (hi[0] - lo[0]), lo[2] + (k + 0.5) / ACROSS * (hi[2] - lo[2])]);
  for (const part of thing.parts) heights(reader, part, points, (i, y) => { if (!(own[i] <= y)) own[i] = y; });
  // its lowest corners, too: legs and wheels may stand between those places
  const feet = new Map(), low = lo[1] + Math.max(0.02, (hi[1] - lo[1]) * 0.05);
  for (const { rows: r, draw } of thing.parts) {
    const { corners } = reader.mesh(draw);
    for (const k of used(reader, draw)) {
      const [x, y, z] = [0, 4, 8].map((o) => r[o] * corners[k] + r[o + 1] * corners[k + 1] + r[o + 2] * corners[k + 2] + r[o + 3]);
      if (y > low) continue;
      const place = `${Math.round(x * 20)} ${Math.round(z * 20)}`, had = feet.get(place);
      if (!had || y < had[1]) feet.set(place, [x, y, z]);
    }
  }
  // of many the lowest first, and then others all over it
  const all = [...feet.values()].sort((a, b) => a[1] - b[1]), every = Math.max(1, Math.ceil(all.length / FEET));
  for (const [n, [x, y, z]] of all.entries()) if (n % every === 0) { own[points.length] = y; points.push([x, z]); }
  // whether a piece comes from below: it has a corner under the thing, lower than it, or a side right under the place where they touch. A broad post has all its
  // corners beside the thing
  const beneath = new Map(), under = (t, piece, i) => {
    if (!beneath.has(t)) {
      const all = new Set();
      for (const [n, part] of t.parts.entries()) { const { indices } = reader.mesh(part.draw); heights(reader, part, points, (at, y, k) => { if (y < lo[1] - 0.02) all.add(`${pieces(reader, t)[n]((indices[k] + part.draw.base) * CORNER).k} ${at}`); }); }
      beneath.set(t, all);
    }
    return beneath.get(t).has(`${piece.k} ${i}`);
  };
  const rises = (t, piece, i) => under(t, piece, i) || cornered(t, piece), cornered = (t, piece) => piece.rises?.get(thing) ?? (piece.rises ??= new Map()).set(thing, t.parts.some(({ rows: r, draw }, n) => {
    const { corners } = reader.mesh(draw);
    return used(reader, draw).some((k) => {
      const [x, y, z] = [0, 4, 8].map((o) => r[o] * corners[k] + r[o + 1] * corners[k + 1] + r[o + 2] * corners[k + 2] + r[o + 3]);
      return y < lo[1] - 0.02 && x >= lo[0] && x <= hi[0] && z >= lo[2] && z <= hi[2] && pieces(reader, t)[n](k) === piece;
    });
  })).get(thing);
  let best = null;
  for (const t of others) {
    const room = t.room ??= measures(reader, t, [0, 0, 0]);
    if (room.hi[0] < lo[0] || room.lo[0] > hi[0] || room.hi[2] < lo[2] || room.lo[2] > hi[2] || room.lo[1] > Math.max(middle, hi[1])) continue;
    for (const part of t.parts) {
      const { rows, draw } = part, { corners, indices } = reader.mesh(draw), piece = (k) => pieces(reader, t)[t.parts.indexOf(part)]((indices[k] + draw.base) * CORNER), up = (k) => { const n = [0, 1, 2].map((i) => facing(rows, corners, (indices[k + i] + draw.base) * CORNER)); return n.includes(null) ? 1 : (n[0] + n[1] + n[2]) / 3; };
      heights(reader, part, points, (i, y, k) => {
        if (own[i] === undefined || y > Math.max(own[i] + 0.02, middle)) return;
        const gap = own[i] - y;
        if (best && gap >= best.gap || y > middle && room.hi[1] > hi[1] && piece(k).hi[1] > hi[1] && !rises(t, piece(k), i) || gap < 0.1 && room.hi[1] > middle && piece(k).hi[1] > middle && up(k) < -0.05) return;
        best = { gap, name: t.name, k: t.k, unsure: t.unsure };
      });
    }
  }
  // Before it is said to hang: what carries it may be thin and stand between all those places, such as a wheel. So its own upper corners are asked, too.
  if (!best || best.gap > 0.1) for (const t of others) {
    const { room } = t, tops = [];
    if (!room || room.hi[0] < lo[0] || room.lo[0] > hi[0] || room.hi[2] < lo[2] || room.lo[2] > hi[2] || room.lo[1] > middle || room.hi[1] < lo[1] - (best?.gap ?? Infinity)) continue;
    for (const [n, { rows: r, draw }] of t.parts.entries()) {
      const { corners } = reader.mesh(draw);
      for (const k of used(reader, draw)) {
        const [x, y, z] = [0, 4, 8].map((o) => r[o] * corners[k] + r[o + 1] * corners[k + 1] + r[o + 2] * corners[k + 2] + r[o + 3]);
        // the lower end of what comes down from above is no top
        if (x >= lo[0] && x <= hi[0] && z >= lo[2] && z <= hi[2] && y <= middle && !(room.hi[1] > middle && (facing(r, corners, k) ?? 1) < 0.05 && pieces(reader, t)[n](k).hi[1] > middle)) tops.push([x, y, z]);
      }
    }
    tops.sort((a, b) => b[1] - a[1]).splice(256);
    const under = [];
    for (const part of thing.parts) heights(reader, part, tops.map(([x, , z]) => [x, z]), (i, y) => { if (!(under[i] <= y)) under[i] = y; });
    for (const [i, [, y]] of tops.entries()) if (under[i] !== undefined && y <= Math.max(under[i] + 0.02, middle) && !(best?.gap <= under[i] - y)) best = { gap: under[i] - y, name: t.name, k: t.k, unsure: t.unsure };
  }
  return best;
}
