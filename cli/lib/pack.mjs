// The numbers that carve (carve/make.blood) wrote for one model, as a .glb with its pictures: colour, relief, light with roughness and metal in one, and what glows if anything does.
// A model with joints becomes a figure, with its movements.
import fs from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { jpeg } from './jpeg.mjs';

/** Stands in every model that orc make wrote. */
export const GENERATOR = 'ORC BLOOD, orc make';
const LINES = isMainThread ? null : workerData?.packs;
if (LINES) { const { rgb, size, kind } = workerData; parentPort.postMessage(jpeg(Buffer.from(rgb), size, size, kind)); }

/** Nine bytes a point, and where no triangle covers one (`has` 0) what is around it, ever softer the further away: no edge there that costs, and none that
 *  shows from afar, where points are mixed. */
function filled(art, has, size) {
  const sums = [], counts = [];
  let sum = new Float32Array(size * size * 9), many = new Float32Array(size * size);
  for (let i = 0; i < has.length; i++) if (has[i]) { many[i] = 1; for (let c = 0; c < 9; c++) sum[i * 9 + c] = art[i * 9 + c]; }
  let side = size;
  for (;;) {
    sums.push(sum); counts.push(many);
    if (side === 1) break;
    const half = (side + 1) >> 1, s = new Float32Array(half * half * 9), m = new Float32Array(half * half);
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) { const i = y * side + x, o = (y >> 1) * half + (x >> 1); if (many[i]) { m[o] += many[i]; for (let c = 0; c < 9; c++) s[o * 9 + c] += sum[i * 9 + c]; } }
    sum = s; many = m; side = half;
  }
  const sides = sums.map((_, i) => { let k = size; for (let j = 0; j < i; j++) k = (k + 1) >> 1; return k; });
  for (let l = sums.length - 1; l >= 0; l--) {
    const s = sums[l], m = counts[l], k = sides[l];
    for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) {
      const i = y * k + x;
      if (m[i]) { for (let c = 0; c < 9; c++) s[i * 9 + c] /= m[i]; continue; }
      if (l === sums.length - 1) { for (let c = 0; c < 9; c++) s[i * 9 + c] = 128; continue; }
      const up = sums[l + 1], w = sides[l + 1], fx = Math.max(0, Math.min(w - 1, (x - 0.5) / 2)), fy = Math.max(0, Math.min(w - 1, (y - 0.5) / 2)), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(w - 1, y0 + 1), a = fx - x0, b = fy - y0;
      for (let c = 0; c < 9; c++) s[i * 9 + c] = (up[(y0 * w + x0) * 9 + c] * (1 - a) + up[(y0 * w + x1) * 9 + c] * a) * (1 - b) + (up[(y1 * w + x0) * 9 + c] * (1 - a) + up[(y1 * w + x1) * 9 + c] * a) * b;
    }
  }
  return sums[0];
}
/** Numbers rounded to a fraction of 2, with noughts at their end: as exact as anybody sees, and small for whoever packs the file. */
const rounded = (b, from, count, step, parts) => { for (let i = 0; i < count; i++) for (let j = 0; j < parts; j++) { const o = i * step + from + j * 4; b.writeFloatLE(Math.round(b.readFloatLE(o) * (from ? 512 : 16384)) / (from ? 512 : 16384), o); } };

/** What stands behind a figure's corners, from `at` on: { joints, clips, arms }, an arm as the numbers of its upper arm, its forearm and its hand. A clip: { name, seconds, moves: [{ node, way, keys: [[x, y, z], ..] }] }, way 'turn' in degrees, 'by' in metres or 'quat', four numbers. `speed`: the metres a second that it is made for, or 0. `round`: true if it goes round and round, false if it plays once, undefined if nobody said.
 *  `held`: [{ node, from, to }], the joints that stay at their place in the world, from which share of the clip to which; `to` is above 1 where that goes over the seam;
 *  with `on`, the joint beside which it stays, it is a hand that holds something, and with `slide` one that goes along it meanwhile. */
function figureOf(b, at, bones) {
  const next = () => { at += 4; return b.readUInt32LE(at - 4); }, number = () => { at += 4; return b.readFloatLE(at - 4); };
  const text = () => { const n = next(), from = at; if (from + n > b.length) throw Error('its numbers are not whole'); at += n; return b.toString('utf8', from, at); };
  const three = () => [number(), number(), number()], plain = (s) => /^[\x20-\x7e]{1,64}$/.test(s);
  const all = Array.from({ length: bones }, () => ({ up: next() - 1, at: three() })), names = text().split(' ');
  const twice = (list) => list.find((n, i) => list.indexOf(n) !== i), odd = names.find((n) => !plain(n));
  if (names.length !== bones) throw Error(`it has ${bones} bones and ${names.length} names: names needs one for each, with one space between`);
  if (odd !== undefined) throw Error(`one of its names is ${JSON.stringify(odd)}: each has 1 to 64 plain letters, with one space between`);
  if (twice(names)) throw Error(`two of its joints are called ${twice(names)}`);
  const clips = [];
  for (let left = next(); left > 0; left--) {
    const name = text(), seconds = number(), speed = number(), lands = number(), round = [undefined, true, false][next()], moments = next(), moves = [];
    if (!plain(name)) throw Error(`one of its clips is called ${JSON.stringify(name)}: a name has 1 to 64 plain letters`);
    if (!(seconds > 0 && seconds <= 600)) throw Error(`the clip ${name} takes ${seconds} seconds: more than 0 and at most 600`);
    if (!(speed >= 0 && speed < 1000 && lands >= 0 && lands < 1) || moments < 2 || moments > 1000) throw Error(`the clip ${name} has numbers that can't be`);
    const count = next(), held = [];
    if (count > 1000) throw Error(`the clip ${name} holds more than 1000 joints`);
    for (let i = 0; i < count; i++) {
      const h = { node: next(), from: number(), to: number() }, raw = next(), slide = (raw & 0x80000000) !== 0, on = (raw & 0x7fffffff) - 1;
      if (on >= 0) h.on = on;
      if (slide) h.slide = true;
      if ((slide && on < 0) || !(h.node < bones && on < bones && on !== h.node && h.from >= 0 && h.from <= 1 && h.to > h.from && h.to <= h.from + 1)) throw Error(`the clip ${name} holds a joint that can't be`);
      held.push(h);
    }
    for (let node = 0; node < bones; node++) {
      const kinds = next();
      for (const [bit, way, one] of [[1, 'turn', three], [2, 'by', three], [4, 'quat', () => [...three(), number()]]]) if (kinds & bit) {
        const keys = Array.from({ length: moments }, one);
        if (!keys.flat().every((x) => Number.isFinite(x) && Math.abs(x) < 1e6)) throw Error(`the clip ${name} gives ${names[node]} a place that is no number`);
        if (way === 'quat') for (const [i, q] of keys.entries()) {
          const long = Math.hypot(...q), turned = i && q.reduce((s, x, a) => s + x * keys[i - 1][a], 0) < 0 ? -1 : 1;
          if (!(long > 0.5)) throw Error(`the clip ${name} gives ${names[node]} a turn that is none`);
          // of the two ways to write one turn the one that is nearer to the moment before
          keys[i] = q.map((x) => x / long * turned);
        }
        moves.push({ node, way, keys });
      }
    }
    if (!moves.length) throw Error(`the clip ${name} moves nothing: pose has to know the names of clips and joints just as clips and names write them`);
    clips.push({ name, seconds, speed, lands, round, held, moves });
  }
  if (twice(clips.map((c) => c.name))) throw Error(`two of its clips are called ${twice(clips.map((c) => c.name))}`);
  const arms = Array.from({ length: Math.min(next(), bones) }, () => [next(), next(), next()]);
  if (!arms.flat().every((j) => j < bones)) throw Error('one of its arms has a joint that can\'t be');
  return { joints: all.map((j, i) => ({ name: names[i], ...j })), clips, arms };
}

/** The colour times how much of it glows, as light adds up: so half a glow is half the light. */
function lit(rgb, glow) {
  const light = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4)), shown = (x) => Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055));
  const out = Buffer.alloc(rgb.length);
  for (let i = 0; i < glow.length; i++) if (glow[i]) for (let c = 0; c < 3; c++) out[i * 3 + c] = shown(light[rgb[i * 3 + c]] * glow[i] / 255);
  return out;
}

/** How much each point glows, and where no triangle covers one, as much as what is beside it: or the glow would fade along every seam. */
function around(glow, has, size) {
  const nine = Buffer.alloc(glow.length * 9);
  for (let i = 0; i < glow.length; i++) nine[i * 9] = glow[i];
  const whole = filled(nine, has, size);
  return Uint8Array.from(glow, (_, i) => Math.round(whole[i * 9]));
}

/** One of its sheets after the other: a shape that lies on several has a word in front that no single one begins with, how many they are, and before each how long it is. */
function sheetsIn(b, file) {
  if (b.length < 8 || b.readUInt32LE(0) !== 0xffffffff) return [b];
  const out = [];
  let at = 8;
  for (let left = b.readUInt32LE(4); left > 0; left--) {
    if (at + 4 > b.length || at + 4 + b.readUInt32LE(at) > b.length) throw Error(`${file} is not whole`);
    out.push(b.subarray(at + 4, at += 4 + b.readUInt32LE(at)));
  }
  if (!out.length || at !== b.length) throw Error(`${file} is not whole`);
  return out;
}

/** `parts`: [[name, file]]. Gives the bytes, what to say, the joints that each clip moves, and of those that go somewhere the metres a second that they are made for and the line for the game. `clips`: what moves-check.mjs has to know of each. */
export async function packed(parts) {
  const told = [], moved = Object.create(null), speeds = Object.create(null), strides = Object.create(null);
  const pack = (rgb, size, kind) => new Promise((yes, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { packs: true, rgb, size, kind } }); w.once('message', (b) => yes(Buffer.from(b))); w.once('error', no); w.once('exit', (c) => no(Error(`a picture wasn't packed: its thread ended with ${c}`))); });
  const doc = { asset: { version: '2.0', generator: GENERATOR }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [], images: [], textures: [], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 33071 }] };
  const data = []; let at = 0;
  const view = (b, target) => { const i = doc.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: b.length, ...(target ? { target } : {}) }) - 1; const pad = Buffer.alloc(-b.length & 3); data.push(b, pad); at += b.length + pad.length; return i; };
  const loaded = await Promise.all(parts.flatMap(([name, file]) => sheetsIn(fs.readFileSync(file), file).map((b) => [name, b, file])).map(async ([name, b, file]) => {
    const [n, k, word, bones] = [0, 4, 8, 12].map((o) => b.readUInt32LE(o)), size = word & 0xffff, glows = word >= 65536;
    const corners = b.subarray(16, 16 + n * 32), order = b.subarray(16 + n * 32, 16 + n * 32 + k * 4), flat = 16 + n * 32 + k * 4 + size * size * 9, end = flat + (glows ? size * size : 0), art = b.subarray(16 + n * 32 + k * 4, flat), glow = b.subarray(flat, end);
    if (art.length !== size * size * 9 || (glows && glow.length !== size * size)) throw Error(`${file} is not whole`);
    const worn = bones ? b.subarray(end, end + n * 20) : null, rest = end + n * 20;
    const { joints, clips, arms } = bones ? figureOf(b, rest, bones) : { joints: null, clips: [], arms: [] };
    // points that no triangle covers take what is beside them
    let bare = 0; const px = size * size, has = new Uint8Array(px);
    for (let i = 0; i < px; i++) if (art[i * 9 + 5]) has[i] = 1; else bare++;
    const whole = filled(art, has, size), layer = (o) => { const r = Buffer.alloc(px * 3); for (let i = 0; i < px * 3; i++) r[i] = Math.round(whole[((i / 3) | 0) * 9 + o + i % 3]); return r; };
    const pictures = await Promise.all([pack(layer(0), size, 'color'), pack(layer(3), size, 'relief'), pack(layer(6), size, 'surface'), ...(glows ? [pack(lit(layer(0), around(glow, has, size)), size, 'color')] : [])]);
    return { name, n, k, size, corners, order, pictures, bare, worn, joints, clips, arms };
  }));
  const { joints, clips, arms } = loaded[0], prims = [];
  for (const m of loaded) {
    // places and normals as they are, places in the picture in two bytes, and numbers of corners in two where that is enough
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], own = Buffer.from(m.corners), few = m.n < 65536;
    rounded(own, 0, m.n, 32, 3); rounded(own, 12, m.n, 32, 3);
    const flat = Array.from({ length: m.n * 2 }, (_, i) => own.readFloatLE((i >> 1) * 32 + 24 + (i & 1) * 4)), within = flat.every((x) => x >= 0 && x <= 1), step = within ? 28 : 32, corners = Buffer.alloc(m.n * step);
    for (let i = 0; i < m.n; i++) {
      own.copy(corners, i * step, i * 32, i * 32 + 24);
      if (within) for (let j = 0; j < 2; j++) corners.writeUInt16LE(Math.round(flat[i * 2 + j] * 65535), i * 28 + 24 + j * 2); else own.copy(corners, i * 32 + 24, i * 32 + 24, i * 32 + 32);
      for (let j = 0; j < 3; j++) { const x = own.readFloatLE(i * 32 + j * 4); lo[j] = Math.min(lo[j], x); hi[j] = Math.max(hi[j], x); }
    }
    const v = view(corners, 34962); doc.bufferViews[v].byteStride = step;
    const acc = (byteOffset, type, more = {}) => doc.accessors.push({ bufferView: v, byteOffset, componentType: 5126, count: m.n, type, ...more }) - 1;
    const attributes = { POSITION: acc(0, 'VEC3', { min: lo, max: hi }), NORMAL: acc(12, 'VEC3'), TEXCOORD_0: acc(24, 'VEC2', within ? { componentType: 5123, normalized: true } : {}) };
    const order = few ? Buffer.from(Uint16Array.from({ length: m.k }, (_, i) => m.order.readUInt32LE(i * 4)).buffer) : m.order;
    const indices = doc.accessors.push({ bufferView: view(order, 34963), componentType: few ? 5123 : 5125, count: m.k, type: 'SCALAR' }) - 1;
    const tex = m.pictures.map((b) => ({ index: doc.textures.push({ sampler: 0, source: doc.images.push({ mimeType: 'image/jpeg', bufferView: view(b) }) - 1 }) - 1 }));
    const material = doc.materials.push({ name: m.name, pbrMetallicRoughness: { baseColorTexture: tex[0], metallicRoughnessTexture: tex[2], roughnessFactor: 1, metallicFactor: 1 }, normalTexture: tex[1], occlusionTexture: tex[2], ...(tex[3] ? { emissiveTexture: tex[3], emissiveFactor: [1, 1, 1] } : {}) }) - 1;
    if (m.worn) {
      // which joints, and how much of each in a byte: together always 255
      const worn = Buffer.alloc(m.n * 8);
      for (let i = 0; i < m.n; i++) {
        const much = [0, 1, 2, 3].map((j) => m.worn.readFloatLE(i * 20 + 4 + j * 4)), all = much.reduce((a, b) => a + b, 0) || 1, bytes = much.map((x) => Math.round(x / all * 255));
        bytes[much.indexOf(Math.max(...much))] += 255 - bytes.reduce((a, b) => a + b, 0);
        m.worn.copy(worn, i * 8, i * 20, i * 20 + 4); for (let j = 0; j < 4; j++) worn[i * 8 + 4 + j] = bytes[j];
      }
      const w = view(worn, 34962); doc.bufferViews[w].byteStride = 8;
      attributes.JOINTS_0 = doc.accessors.push({ bufferView: w, byteOffset: 0, componentType: 5121, count: m.n, type: 'VEC4' }) - 1;
      attributes.WEIGHTS_0 = doc.accessors.push({ bufferView: w, byteOffset: 4, componentType: 5121, normalized: true, count: m.n, type: 'VEC4' }) - 1;
      prims.push({ attributes, indices, material });
      told.push(`${m.name}: ${m.k / 3} triangles, ${m.n} corners, pictures ${m.size}, ${(m.pictures.reduce((a, b) => a + b.length, 0) / 1e6).toFixed(2)} MB, ${(100 - m.bare / m.size / m.size * 100).toFixed(0)}% of them used`);
      continue;
    }
    // the sheets of one thing are one thing
    const same = doc.meshes.at(-1)?.name === m.name ? doc.meshes.at(-1) : null;
    if (same) same.primitives.push({ attributes, indices, material });
    else doc.scenes[0].nodes.push(doc.nodes.push({ name: m.name, mesh: doc.meshes.push({ name: m.name, primitives: [{ attributes, indices, material }] }) - 1 }) - 1);
    told.push(`${m.name}: ${m.k / 3} triangles, pictures ${m.size}, ${(m.pictures.reduce((a, b) => a + b.length, 0) / 1e6).toFixed(2)} MB, ${m.bare} points without a triangle`);
  }
  if (joints) {
    const floats = (list, type, more = {}) => { const b = Buffer.alloc(list.length * 4); list.forEach((x, i) => b.writeFloatLE(x, i * 4)); return doc.accessors.push({ bufferView: view(b), componentType: 5126, count: list.length / { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[type], type, ...more }) - 1; };
    joints.forEach((j, i) => { const from = j.up < 0 ? [0, 0, 0] : joints[j.up].at, children = joints.flatMap((c, k) => (c.up === i ? [k] : [])); doc.nodes.push({ name: j.name, translation: j.at.map((x, a) => x - from[a]), ...(children.length && { children }) }); });
    const inverseBindMatrices = floats(joints.flatMap(({ at: [x, y, z] }) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1]), 'MAT4');
    // which joints are its feet, none for a snake or a door: only a shape's `figure` knows it, and its clips all say whether they go round
    const feet = clips.some((c) => c.round !== undefined) ? [...new Set(clips.flatMap((c) => c.held.filter((h) => h.on === undefined).map((h) => h.node)))].filter((j, _, all) => !all.some((k) => joints[k].up === j)).sort((a, b) => a - b) : null; // of heel and ball the ball
    doc.skins = [{ joints: joints.map((_, i) => i), inverseBindMatrices, ...(feet && { extras: { feet, ...(arms.length && { arms }) } }) }];
    doc.nodes.push({ name: loaded[0].name, mesh: doc.meshes.push({ name: loaded[0].name, primitives: prims }) - 1, skin: 0 });
    doc.scenes[0].nodes.push(0, doc.nodes.length - 1);
    if (clips.length) {
      const rad = Math.PI / 360;
      const quat = ([x, y, z]) => { const [a, b, c] = [x, y, z].map((d) => [Math.sin(d * rad), Math.cos(d * rad)]); return [a[0] * b[1] * c[1] + a[1] * b[0] * c[0], a[1] * b[0] * c[1] - a[0] * b[1] * c[0], a[1] * b[1] * c[0] + a[0] * b[0] * c[1], a[1] * b[1] * c[1] - a[0] * b[0] * c[0]]; };
      // as high as the kit takes it to be, from its feet to its top at rest
      const ends = prims.map((p) => doc.accessors[p.attributes.POSITION]), tall = Math.max(...ends.map((a) => a.max[1])) - Math.min(...ends.map((a) => a.min[1])), short = (x) => String(+x.toFixed(3)).replace(/^\d+$/, '$&.0'); // Blood takes no 1 where it wants 1.0
      doc.animations = clips.map(({ name, seconds, speed, lands, held, moves }) => {
        const at = moves[0].keys.map((_, k, all) => k / (all.length - 1)), input = floats(at.map((t) => t * seconds), 'SCALAR', { min: [0], max: [Math.fround(seconds)] }), samplers = [], channels = [];
        const put = (node, output, way) => { channels.push({ sampler: samplers.push({ input, output, interpolation: 'LINEAR' }) - 1, target: { node, path: way } }); };
        for (const { node, way, keys } of moves) {
          const j = joints[node], from = j.up < 0 ? [0, 0, 0] : joints[j.up].at;
          if (way !== 'by') put(node, floats(way === 'turn' ? keys.flatMap(quat) : keys.flat(), 'VEC4'), 'rotation'); else put(node, floats(keys.flatMap((v) => v.map((x, a) => x + j.at[a] - from[a])), 'VEC3'), 'translation');
        }
        moved[name] = [...new Set(moves.map((m) => joints[m.node].name))];
        if (speed) speeds[name] = +speed.toFixed(3);
        // at `lands` the same foot comes down in every clip; without feet, as in a snake or a bird, the same wave begins there
        if (speed && tall > 0 && /^[\w .-]+$/.test(name)) strides[name] = `g.${loaded[0].name}.stride("${name}", ${[speed / tall, seconds, lands * seconds].map(short).join(', ')})`;
        told.push(`${name}: ${+seconds.toFixed(2)} s${speed ? `, made for ${+speed.toFixed(3)} metres a second` : ''}, moves ${moved[name].join(', ')}`);
        if (strides[name]) told.push(`  in every step, so that ${held.some((h) => h.on === undefined) ? 'its feet keep up with the ground' : 'it moves as fast as it goes'}: ${strides[name]}`);
        return { name, samplers, channels };
      });
    }
  }
  doc.buffers.push({ byteLength: at });
  const j = Buffer.from(JSON.stringify(doc)), json = Buffer.concat([j, Buffer.alloc(-j.length & 3, 32)]), bin = Buffer.concat(data);
  const head = Buffer.alloc(20); head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + bin.length, 8); head.writeUInt32LE(json.length, 12); head.write('JSON', 16);
  const mid = Buffer.alloc(8); mid.writeUInt32LE(bin.length, 0); mid.write('BIN\0', 4);
  return { bytes: Buffer.concat([head, json, mid, bin]), told, moved, speeds, strides, clips: clips.map(({ name, seconds, speed, round, held }) => ({ name, seconds, speed, round, held })) };
}
