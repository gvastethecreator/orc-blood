// What a figure holds or wears: read from the drawing commands, without a word from the game. Something in a hand keeps its place by one joint to the millimetre
// while that joint moves, and what lies beside it doesn't. So it takes two looks with another pose between them; until then nothing is said, and in doubt neither.
import { readGlb } from './glb.mjs';
import { CREW, measures } from './seen.mjs';

/** So near to the figure's box lies the origin of what it holds, in metres. */
const NEAR = 1;
/** So far off may it be by that joint: metres, and shares of its size. */
const SAME = 0.005, TURNED = 0.01;
/** So far must the joint have tilted between the two looks, against the world and against the figure's first joint: the sine of 3 degrees. Against the world alone
 *  a crate beside a rider would be held, when boat and all climb; against the first joint alone one beside a foot that stands while the hips sway. */
const TILT = 0.052;
/** What hangs from a hand stays upright. So far must that hand have moved against the place of the figure and against its first joint, and the thing in the world. */
const MOVED = 0.03;
/** And it hangs below the hand: so far aside and so far down at most, in metres. A foot is no hand: so high over the lowest point of the figure is that, as a share. */
const ASIDE = 0.3, DOWN = 1.5, HIGH = 0.25;
/** What moves along with a joint and is as long as its figure, and so broad as a share of that, is what the figure rides on. Then nothing by that joint is held. */
const BROAD = 0.35;
/** By a foot nobody holds anything but what is worn there: a shoe is no longer than that share of them. A board, a sledge or a small boat is. */
const SHOE = 0.3;
/** So many places by a joint are kept of each thing. */
const KEPT = 24;

const floats = (b) => new Float32Array(b.buffer, b.byteOffset, b.byteLength >> 2);
/** Three rows of four, turned back. Null when it is flat. */
export function undone([a, b, c, x, d, e, f, y, g, h, i, z]) {
  const p = e * i - f * h, q = f * g - d * i, r = d * h - e * g, all = a * p + b * q + c * r;
  if (!(Math.abs(all) > 1e-18)) return null;
  const m = [p, c * h - b * i, b * f - c * e, q, a * i - c * g, c * d - a * f, r, b * g - a * h, a * e - b * d].map((n) => n / all);
  return [0, 3, 6].flatMap((k) => [m[k], m[k + 1], m[k + 2], -(m[k] * x + m[k + 1] * y + m[k + 2] * z)]);
}
const times = (a, b) => [0, 4, 8].flatMap((r) => [0, 1, 2, 3].map((k) => a[r] * b[k] + a[r + 1] * b[4 + k] + a[r + 2] * b[8 + k] + (k === 3 ? a[r + 3] : 0)));
const place = (m) => [m[3], m[7], m[11]], apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sizes = (m) => [0, 1, 2].map((k) => Math.max(1e-6, Math.hypot(m[k], m[4 + k], m[8 + k])));
/** Where up is for it. */
const sky = (m) => { const l = Math.hypot(m[4], m[5], m[6]) || 1; return [m[4] / l, m[5] / l, m[6] / l]; };
const tilted = (a, b) => Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) > TILT || a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0;
/** Whether two placements are one: `long` are the sizes of the second. */
const same = (a, b, long, off = SAME, turned = TURNED) => { for (let i = 0; i < 12; i++) if (!(Math.abs(a[i] - b[i]) < (i % 4 === 3 ? off : turned * long[i % 4]))) return false; return true; };
/** A way in the world, by the axes of a thing. */
const along = (m, long, [x, y, z]) => [0, 1, 2].map((k) => (m[k] * x + m[4 + k] * y + m[8 + k] * z) / long[k]);

/** How many joints this skin is tied to. */
function jointsOf(skin) {
  const v = new DataView(skin.buffer, skin.byteOffset, skin.byteLength);
  let n = 0;
  for (let i = 0; i + 12 <= skin.byteLength; i += 12) for (let k = 0; k < 4; k++) if (v.getUint16(i + 4 + k * 2, true)) n = Math.max(n, v.getUint8(i + k) + 1);
  return n;
}

/** Where each joint of a figure's file is at rest, for the drawing only says how each has moved its skin since then: [[x, y, z]]. Null when it can't be told. */
export function restsOf(bytes) {
  let file;
  try { file = readGlb(bytes); } catch { return null; }
  const { json, bin } = file, [skin, more] = json.skins ?? [], a = json.accessors?.[skin?.inverseBindMatrices], v = json.bufferViews?.[a?.bufferView];
  if (more || !v || a.componentType !== 5126 || a.type !== 'MAT4' || a.sparse) return null;
  const from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), step = v.byteStride ?? 64, d = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  if (from + step * (a.count - 1) + 64 > d.byteLength) return null;
  return [...Array(a.count)].map((_, j) => { const m = undone([0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => d.getFloat32(from + j * step + (c * 4 + r) * 4, true)))); return m && place(m); });
}

/** Whether what moved along with this frame since that look is large: a deck with its crates, a car of many parts. */
function rides(reader, now, was, frame, before, tall, low) {
  const back = undone(frame), go = back && times(before, back), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  if (!go) return true;
  for (const [mesh, all] of now.placed) {
    const old = was.placed.get(mesh);
    if (old) for (const one of all) {
      const there = times(go, one.rows), long = sizes(there);
      // with twice the room that is given elsewhere, and still less than what has to have moved: a floor that stands still doesn't ride
      if (!old.some((o) => Math.abs(o.rows[3] - there[3]) < SAME * 2 && same(o.rows, there, long, SAME * 2, TURNED * 2))) continue;
      const box = one.box ??= measures(reader, { parts: [one.part] }, [0, 0, 0]);
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], box.lo[k]); hi[k] = Math.max(hi[k], box.hi[k]); }
    }
  }
  const [long, broad] = hi.map((x, k) => x - lo[k]).sort((a, b) => b - a);
  return low ? long >= tall * SHOE : long >= tall && broad >= tall * BROAD;
}

/** Who holds what in this picture: Map from the `k` of a thing to the `k` of the figure. `things` are those of picture(), `eye` is where the camera is in the
 *  world, `restsOf` tells of a figure's file where its joints are at rest, `kept` is a Map that stays from look to look. */
export function held(reader, things, kept, { eye = [0, 0, 0], restsOf = () => null } = {}) {
  const out = new Map(), joints = reader.buffers.get(CREW + 1);
  if (!joints) return out;
  const rows = floats(joints), figures = new Map(), now = { placed: new Map() };
  for (const t of things) for (const { rows: r, draw } of t.parts) {
    if (draw.crew) {
      const f = draw.crew, b = reader.buffers.get(f.skin), many = b ? jointsOf(b) : 0;
      if ((figures.get(f.first)?.many ?? 0) >= many) continue;
      const all = [...Array(many)].map((_, j) => Array.from(rows.subarray((f.first + j) * 12, (f.first + j + 1) * 12))), first = many ? undone(all[0]) : null;
      const rest = restsOf(t.name), at = (m, j) => { const p = rest?.[j]; return p ? [0, 4, 8].map((o) => m[o] * p[0] + m[o + 1] * p[1] + m[o + 2] * p[2] + m[o + 3]) : null; };
      if (first) figures.set(f.first, { ...f, k: t.k, many, stands: t.at?.map((x, i) => x - eye[i]), joints: all.map((m, j) => ({ m, at: at(m, j), from: place(m), up: sky(m), bent: sky(times(first, m)), back: undone(m) })) });
    } else if (!draw.body && r) {
      const mesh = `${draw.corners} ${draw.from}`, list = now.placed.get(mesh) ?? [];
      now.placed.set(mesh, list);
      list.push({ rows: Array.from(r), part: { rows: r, draw } });
    }
  }
  for (const t of things) {
    const one = t.parts[0];
    if (!one?.rows || one.draw.body) continue;
    const r = Array.from(one.rows), at = place(r), long = sizes(r), up = sky(r.map((x, i) => (i % 4 === 3 ? x : x / long[i % 4]))), world = at.map((x, i) => x + eye[i]), by = new Set();
    for (const f of figures.values()) {
      if (at.some((x, i) => x < f.lo[i] - NEAR || x > f.hi[i] + NEAR)) continue;
      const key = `${one.draw.corners} ${one.draw.from} ${f.skin}`, mine = kept.get(key) ?? [], tall = f.hi[1] - f.lo[1];
      kept.set(key, mine);
      // what it was proved by, or what speaks against it, at one joint
      const known = (was, here, moved, frame, low) => {
        let proved = false;
        for (const w of was) {
          if (Math.abs(w.far - here.far) > SAME || !here.fits(w)) continue;
          here.known = true;
          if (w.proved) return true;
          if (!moved(w)) continue;
          if (rides(reader, now, w.look, frame, w.frame, tall, low)) return false;
          w.proved = proved = true;
        }
        return proved;
      };
      const keep = (was, w) => { was.push(w); if (was.length > KEPT) was.splice(Math.max(0, was.findIndex((x) => !x.proved)), 1); };
      for (let j = 0; j < f.many; j++) {
        const joint = f.joints[j], { turns, hangs } = mine[j] ??= { turns: [], hangs: [] }, far = apart(at, joint.from);
        // it turns as the joint does
        const a = { far, fits: (w) => same(times(joint.m, w.place), r, long) };
        if (known(turns, a, (w) => tilted(w.up, joint.up) && tilted(w.bent, joint.bent), joint.m, (joint.at ?? at)[1] < f.lo[1] + tall * HIGH)) by.add(f.k);
        if (!a.known && joint.back) keep(turns, { far, place: times(joint.back, r), up: joint.up, bent: joint.bent, look: now, frame: joint.m, proved: false });
        // it stays upright below it
        if (!joint.at || !f.joints[0].at || !f.stands) continue;
        const from = at.map((x, i) => x - joint.at[i]), below = Math.hypot(...from);
        if (from[1] > 0 || from[1] < -DOWN || Math.hypot(from[0], from[2]) > ASIDE || joint.at[1] < f.lo[1] + tall * HIGH) continue;
        const mark = { off: along(r, long, from), root: along(r, long, joint.at.map((x, i) => x - f.stands[i])), hip: along(r, long, joint.at.map((x, i) => x - f.joints[0].at[i])) };
        const frame = [0, 4, 8].flatMap((k, i) => [r[k] / long[0], r[k + 1] / long[1], r[k + 2] / long[2], joint.at[i]]);
        const b = { far: below, fits: (w) => apart(w.off, mark.off) < SAME && apart(w.up, up) < TURNED };
        if (known(hangs, b, (w) => apart(w.world, world) > MOVED && apart(w.root, mark.root) > MOVED && apart(w.hip, mark.hip) > MOVED, frame)) by.add(f.k);
        if (!b.known) keep(hangs, { far: below, ...mark, up, world, look: now, frame, proved: false });
      }
    }
    // two can't hold it at once, so one of the two proofs is wrong
    if (by.size === 1) out.set(t.k, [...by][0]);
  }
  return out;
}
