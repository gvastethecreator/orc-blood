// A .glb without a skeleton gets one: orc move hands its skin to the figure's program as plain numbers (carve.moved_still), and what comes back
// becomes joints, a skin and weights in a new .glb. That one then goes the same way as any file that had a skeleton from the start.
import { plainly } from './apart.mjs';
import { numbers } from './glb.mjs';
import { stopped } from './say.mjs';

/** What it takes on at most, looked at before any room is made, for a small file may say that it is a big one: corners as they stand in the file, seams twice; corners of triangles; places
 *  with a mesh, and parts in them; metres from the middle; and how much text the meshes may come to that stand in more than one place. The first two and `far` are carve's own, too. */
export const LIMITS = { corners: 1_500_000, indices: 3_000_000, nodes: 256, parts: 4096, far: 10_000, copies: 16 * 1024 * 1024 };
const no = (what, fix = 'Export the file again. If it stays so, the program that writes it is at fault.') => stopped(what, fix);
const plain = (x) => x !== null && typeof x === 'object' && !Array.isArray(x), index = (i, list) => Number.isInteger(i) && i >= 0 && i < (list?.length ?? 0);
const times = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const mirrored = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0;

/** The nodes that its scene shows. readSkeleton has looked at nodes, their children, accessors and views; scenes and meshes nobody has looked at yet. */
function shownIn({ json, parent, order }) {
  const { nodes = [], scenes, scene } = json;
  if (scene !== undefined && !index(scene, scenes)) throw no('it asks for a scene that isn\'t there');
  const begins = scenes?.[scene ?? 0]?.nodes;
  if (begins !== undefined && !(Array.isArray(begins) && begins.every((i) => index(i, nodes)))) throw no('its scene names a part that isn\'t there');
  const first = begins && new Set(begins), shown = new Set();
  for (const i of order) if (parent[i] >= 0 ? shown.has(parent[i]) : !first || first.has(i)) shown.add(i);
  return shown;
}
/** The parts of a file without a skeleton, each where it stands. `file` is what readSkeleton gives of it. */
function partsOf(file) {
  const { json, bin, order, worldMat } = file, { nodes = [], meshes, accessors } = json, shown = shownIn(file), read = new Map(), parts = [];
  // the numbers of one accessor, once, and only if they are of the kind that they have to be
  const list = (i, what, type, kinds) => {
    const a = index(i, accessors) ? accessors[i] : null;
    if (!a || a.type !== type || !kinds.includes(a.componentType) || !Number.isInteger(a.count) || a.count < 1 || (type === 'SCALAR' && a.normalized)) throw no(`${what} are missing or of a kind that can't be`);
    if (a.sparse || a.bufferView === undefined) throw no(`${what} are stored as changes to other numbers (sparse), or not at all`, 'Export it without sparse accessors.');
    return { count: a.count, get out() { if (!read.has(i)) read.set(i, numbers({ json, bin }, i, what).out); return read.get(i); } };
  };
  let corners = 0, indices = 0, places = 0;
  for (const i of order) {
    const node = nodes[i];
    if (!shown.has(i) || node.mesh === undefined) continue;
    const mesh = index(node.mesh, meshes) ? meshes[node.mesh] : null, name = plainly([node.name, mesh?.name].find((n) => typeof n === 'string') ?? '') || `part ${i}`;
    if (!mesh || !Array.isArray(mesh.primitives) || !mesh.primitives.length || !mesh.primitives.every((p) => plain(p) && plain(p.attributes))) throw no(`its part ${name} asks for a mesh that isn't there or is broken`);
    if (node.skin !== undefined) throw no(`its part ${name} asks for a skin that isn't there`);
    if (++places > LIMITS.nodes) throw no(`it is made of more than ${LIMITS.nodes} parts`, 'Join them in the program that made it.');
    if (mirrored(worldMat[i])) throw no(`its part ${name} is mirrored by a scale below 0`, 'Apply the scale in the program that made it, so that the triangles themselves are turned round.');
    mesh.primitives.forEach((p, k) => {
      if ((p.mode ?? 4) !== 4) throw no(`its part ${name} is made of lines, points or strips`, 'Export it as plain triangles.');
      const at = list(p.attributes.POSITION, `the places of ${name}`, 'VEC3', [5120, 5121, 5122, 5123, 5126]), all = p.indices === undefined ? null : list(p.indices, `the triangles of ${name}`, 'SCALAR', [5121, 5123, 5125]), many = (all ?? at).count - (all ?? at).count % 3;
      corners += at.count;
      indices += many;
      if (corners > LIMITS.corners || indices > LIMITS.indices || parts.length >= LIMITS.parts) throw no(`its skin has more than ${LIMITS.corners} corners, ${LIMITS.indices / 3} triangles or ${LIMITS.parts} pieces`, 'Export it with fewer triangles: 20 000 to 60 000 are plenty for one animal from close by.');
      parts.push({ node: i, primitive: k, matrix: worldMat[i], at, count: at.count, all, many, name });
    });
  }
  if (!parts.length || corners < 3 || indices < 3) throw no('there is nothing to see in it', 'Export the model with its mesh.');
  return parts;
}

/** Its whole skin where it stands in the scene, for carve.moved_still, and the parts to bring the weights back to. */
export function encodeSkin(file) {
  const parts = partsOf(file), n = parts.reduce((s, p) => s + p.count, 0), m = parts.reduce((s, p) => s + p.many, 0);
  const out = Buffer.alloc(8 + n * 12 + m * 4);
  out.writeUInt32LE(n, 0);
  out.writeUInt32LE(m, 4);
  let at = 8, first = 0;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { matrix: w, at: { out: from }, count, name } of parts) for (let i = 0; i < count; i++) {
    const [x, y, z] = [from[i * 3], from[i * 3 + 1], from[i * 3 + 2]];
    for (let r = 0; r < 3; r++) { const v = w[r] * x + w[4 + r] * y + w[8 + r] * z + w[12 + r]; if (!(Math.abs(v) <= LIMITS.far)) throw no(`${name} has a corner that is no number, or further than ${LIMITS.far} from the middle`, 'Export it in metres or centimetres, near the middle of the scene.'); lo[r] = Math.min(lo[r], v); hi[r] = Math.max(hi[r], v); at = out.writeFloatLE(v, at); }
  }
  for (const p of parts) {
    const own = p.all?.out;
    for (let i = 0; i < p.many; i++) {
      const c = own ? own[i] : i;
      if (!(Number.isInteger(c) && c >= 0 && c < p.count)) throw no('a triangle names a corner that isn\'t there', 'Export the file again.');
      at = out.writeUInt32LE(first + c, at);
    }
    p.first = first;
    first += p.count;
  }
  return { bytes: out, parts, box: { lo, hi } };
}

/** The same skin as it was put up, for the picture with its points: places on the ground, in metres, and the triangles. */
export function standing({ bytes }, { quarter = 0, size = 1, lift = 0 }) {
  const n = bytes.readUInt32LE(0), m = bytes.readUInt32LE(4), places = new Float32Array(n * 3), corners = new Uint32Array(m), [c, s] = [[1, 0], [0, -1], [-1, 0], [0, 1]][quarter];
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [0, 4, 8].map((k) => bytes.readFloatLE(8 + i * 12 + k));
    places.set([(c * x - s * z) * size, y * size + lift, (s * x + c * z) * size], i * 3);
  }
  for (let i = 0; i < m; i++) corners[i] = bytes.readUInt32LE(8 + n * 12 + i * 4);
  return { places, corners };
}

/** What carve.moved_still wrote, looked at piece by piece: nothing is as large as it says before that is known. */
export function decodeStill(raw, corners) {
  let at = 0;
  const cut = () => { throw Error('what the figure\'s program wrote is cut off'); };
  const u32 = () => { if (at + 4 > raw.length) cut(); at += 4; return raw.readUInt32LE(at - 4); };
  const f32 = () => { if (at + 4 > raw.length) cut(); at += 4; const x = raw.readFloatLE(at - 4); if (!Number.isFinite(x)) throw Error('what the figure\'s program wrote has a number that is none'); return x; };
  const text = (most) => { const n = u32(); if (n > most || at + n > raw.length) cut(); at += n; return raw.toString('utf8', at - n, at); };
  const quarter = u32(), size = f32(), lift = f32(), many = u32();
  if (quarter > 3 || !(size > 0) || many > 256) cut();
  // no joints: its figure has no lines yet. What the engine found of them by itself follows
  if (many === 0) {
    const turn = u32(), sure = u32() === 1, legs = u32(), hoofed = u32() === 1, count = u32();
    if (turn > 3 || count > 16) cut();
    const lines = Array.from({ length: count }, () => {
      const name = text(64), does = ['Back', 'Neck', 'Leg', 'Follow'][u32()] ?? cut(), n = u32();
      if (n > 16 || !/^[a-z]+(\.[LR])?$/.test(name)) cut();
      return { name, does, points: Array.from({ length: n }, () => ({ at: [f32(), f32(), f32()], seen: u32() === 1 })) };
    });
    if (at !== raw.length) cut();
    return { quarter, size, lift, joints: [], turn, sure, legs, hoofed, lines };
  }
  const joints = Array.from({ length: many }, (_, i) => { const up = u32() - 1, place = [f32(), f32(), f32()], name = text(64); if (up >= i || !/^[\x20-\x7e]{1,64}$/.test(name)) cut(); return { up, at: place, name }; });
  const out = u32();
  if (out > many) cut();
  const outside = Array.from({ length: out }, () => joints[u32()]?.name ?? cut()), loose = u32(), hole = f32(), askew = u32();
  if (u32() !== corners || at + corners * 20 > raw.length) cut();
  const which = raw.subarray(at, at + corners * 4), much = raw.subarray(at + corners * 4, at + corners * 20);
  for (const j of which) if (j >= many) cut();
  for (let i = 0; i < corners * 16; i += 4) { const w = much.readFloatLE(i); if (!(w >= 0 && w <= 1.001)) cut(); }
  return { quarter, size, lift, joints, outside, loose, hole, askew, which, much, moves: raw.subarray(at + corners * 20) };
}

/** The same .glb with joints, a skin for each part and weights; its pictures, materials and triangles stay as they are. */
export function dressed(file, parts, still) {
  const { json, bin, bufLen } = file, doc = structuredClone(json), told = [], chunks = [bin.subarray(0, bufLen)];
  let end = bufLen;
  const lay = (bytes, more = {}) => {
    const pad = Buffer.alloc(-end & 3);
    chunks.push(pad, bytes);
    end += pad.length + bytes.length;
    return (doc.bufferViews ??= []).push({ buffer: 0, byteOffset: end - bytes.length, byteLength: bytes.length, ...more }) - 1;
  };
  // the turn, the size and the lift that bring a place of the file to where orc writes it
  const [c, s] = [[1, 0], [0, -1], [-1, 0], [0, 1]][still.quarter], k = still.size, up = [c * k, 0, s * k, 0, 0, k, 0, 0, -s * k, 0, c * k, 0, 0, still.lift, 0, 1];
  // joints of its own, named as the lines name them. A part with such a name gives way, or a game would find that one first
  const names = new Set(still.joints.map((j) => j.name));
  for (const node of doc.nodes) if (names.has(node.name)) { told.push(`its part ${plainly(node.name)} is now called ${plainly(node.name)}-part, for a joint has that name`); node.name = `${node.name}-part`; }
  const base = doc.nodes.length;
  still.joints.forEach((j, i) => {
    const on = j.up < 0 ? [0, 0, 0] : still.joints[j.up].at;
    doc.nodes.push({ name: j.name, translation: j.at.map((x, n) => Math.fround(x - on[n])) });
    if (j.up >= 0) (doc.nodes[base + j.up].children ??= []).push(base + i);
  });
  const roots = still.joints.flatMap((j, i) => (j.up < 0 ? [base + i] : []));
  if (doc.scenes?.length) (doc.scenes[doc.scene ?? 0].nodes ??= []).push(...roots);
  // movements of its own went with whole parts. What hangs on joints stays where they are, so those would do nothing any more
  if (doc.animations?.length) { told.push(`${doc.animations.length === 1 ? 'the movement that it had is' : `the ${doc.animations.length} movements that it had are`} left out: made for a model without joints`); delete doc.animations; }
  const skins = new Map(), used = new Set(), long = new Map();
  let copies = 0;
  for (const part of parts) {
    const node = doc.nodes[part.node];
    if (!skins.has(part.node)) {
      const m = times(up, part.matrix), binds = Buffer.alloc(still.joints.length * 64);
      still.joints.forEach((j, i) => m.forEach((x, n) => binds.writeFloatLE(n % 4 < 3 && n >= 12 ? x - j.at[n - 12] : x, i * 64 + n * 4)));
      const at = doc.accessors.push({ bufferView: lay(binds), componentType: 5126, count: still.joints.length, type: 'MAT4' }) - 1;
      node.skin = (doc.skins ??= []).push({ joints: still.joints.map((_, i) => base + i), inverseBindMatrices: at, skeleton: roots[0] }) - 1;
      // one shape in two places goes with other joints in each
      if (used.has(node.mesh)) {
        if (!long.has(node.mesh)) long.set(node.mesh, JSON.stringify(json.meshes[node.mesh]).length);
        copies += long.get(node.mesh);
        if (copies > LIMITS.copies) throw no('the same large shape stands in it too many times', 'Join its parts in the program that made it.');
        node.mesh = doc.meshes.push(structuredClone(json.meshes[node.mesh])) - 1;
      }
      used.add(node.mesh);
      skins.set(part.node, node.mesh);
    }
    const p = doc.meshes[node.mesh].primitives[part.primitive], view = (bytes, size) => lay(Buffer.from(bytes.subarray(part.first * size, (part.first + part.count) * size)), { target: 34962 });
    // joints and weights left over from a skeleton that is gone would pull at it, too
    for (const k of Object.keys(p.attributes)) if (/^(JOINTS|WEIGHTS)_\d+$/.test(k)) delete p.attributes[k];
    p.attributes.JOINTS_0 = doc.accessors.push({ bufferView: view(still.which, 4), componentType: 5121, count: part.count, type: 'VEC4' }) - 1;
    p.attributes.WEIGHTS_0 = doc.accessors.push({ bufferView: view(still.much, 16), componentType: 5126, count: part.count, type: 'VEC4' }) - 1;
  }
  const pad = Buffer.alloc(-end & 3);
  doc.buffers = [{ byteLength: end + pad.length }];
  const text = Buffer.from(JSON.stringify(doc), 'utf8'), words = Buffer.concat([text, Buffer.alloc(-text.length & 3, 0x20)]), body = Buffer.concat([...chunks, pad]);
  const head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.write('glTF', 0, 'latin1');
  [2, 28 + words.length + body.length, words.length].forEach((x, i) => head.writeUInt32LE(x, 4 + i * 4));
  head.write('JSON', 16, 'latin1');
  mid.writeUInt32LE(body.length, 0);
  mid.write('BIN\0', 4, 'latin1');
  return { bytes: Buffer.concat([head, words, mid, body]), told };
}

/** The reader numbers joints by how deep they hang, the figure's program line by line. Its movements go by its own numbers, so the joints are put in that order again. */
export function inOrder(skeleton, still) {
  const named = new Map(skeleton.joints.map((j) => [j.name, j]));
  return { ...skeleton, joints: still.joints.map(({ name, up }, index) => ({ ...named.get(name), index, up })) };
}

/** What to say of joints outside the body and of pieces that none reaches. With most of them outside, the points belong to another size or another side: that is no figure. */
export function misplaced({ joints, outside, loose, hole = 0, askew = 0 }, picture) {
  // a line that lies outside with all its joints is a wrong sign or a mistyped number: then the line has the name to look for. Hips, chest and head belong to back and neck under other names
  const lineOf = (name) => name.replace(/\.(?:blade|upper|lower|heel|foot|hand|\d+)$/, ''), whole = new Set(joints.map((j) => lineOf(j.name)).filter((l, i, all) => all.indexOf(l) !== i && l !== 'back' && l !== 'neck' && joints.every((j) => lineOf(j.name) !== l || outside.includes(j.name))));
  const names = [...new Set(outside.map((name) => (whole.has(lineOf(name)) ? `all of ${lineOf(name)}` : name)))];
  const hints = [], n = outside.length, few = names.slice(0, 6).join(', ') + (names.length > 6 ? ` and ${names.length - 6} more` : '');
  if (n * 2 > joints.length) return { problem: { what: `${n} of its ${joints.length} joints lie outside the body: ${few}`, fix: `Look at ${picture}. If they all lie to one side or too near together, faces or tall in still is wrong, or has changed since: the points are metres after both.` }, hints };
  if (n) hints.push({ what: `outside the body ${n === 1 ? 'lies' : 'lie'} ${few}`, fix: `Move ${n === 1 ? 'that point' : 'those points'} into its middle, see ${picture}: a joint outside bends the skin from afar.` });
  if (askew === 1) hints.push({ what: 'its lines lie across the body: the body is longer from side to side than from front to back, its head rises at one side, and the four feet stand wider apart than one behind the other', fix: `Look at ${picture}. If its front looks to the side there, say in fn still where it looks in the file, take all points out, and orc looks for them again. If it is built that wide, all is well.` });
  if (askew === 2) hints.push({ what: 'its head seems to be where the lines have the tail', fix: `Look at ${picture}. If it goes backwards, turn faces in fn still round, take all points out, and orc looks for them again.` });
  if (hole > 0) hints.push({ what: `its skin has a hole, and only cells ${+(hole * 100).toPrecision(2)} cm wide close it`, fix: 'Parts that lie nearer together than that may take skin from each other: look at the sheet. If they do, close the hole in the program that made the model, or give the lines there their thick.' });
  if (hole < 0) hints.push({ what: 'its skin stands wide open, so orc can\'t tell its inside from its outside', fix: 'Each place goes with the joint nearest to it, also across a gap between two limbs: look at the sheet. A closed skin does better.' });
  if (loose) hints.push({ what: `${loose === 1 ? 'one of its pieces is' : `${loose} of its pieces are`} seen by no joint from within, and ${loose === 1 ? 'goes' : 'each goes'} stiffly with the skin nearest to it`, fix: 'Look at them in the sheet. If one should move by itself, give it a line of its own.' });
  return { hints };
}

/** What was read and what became of it, in one sentence, so that nothing of it happens quietly. */
export function putUp({ quarter, size, lift, joints }, { lo, hi }) {
  const short = (x) => String(+x.toPrecision(3)), [x, y, z] = hi.map((v, k) => v - lo[k]), did = [];
  if (quarter) did.push(`its front turned from ${facesOf(quarter)} to +z`);
  if (Math.abs(size - 1) > 1e-6) did.push(`made ${short(size)} times as large`);
  if (Math.abs(lift) > 0.0005) did.push(`${lift > 0 ? 'lifted' : 'let down'} ${short(Math.abs(lift))} m onto the ground`);
  const now = (quarter % 2 ? [z, y, x] : [x, y, z]).map((v) => short(v * size));
  return `a still model, ${short(x)} wide, ${short(y)} high and ${short(z)} long in its file, ${did.length ? `${did.join(', ')}: ` : 'stays as it stands: '}now ${now[0]} m wide, ${now[1]} m high, ${now[2]} m long${joints.length ? `, with ${joints.length} joints` : ''}`;
}

/** The line that keeps a figure still whose joints nobody has looked at yet. */
export const GATE = '// Not looked at yet: orc found these points by itself. Take this line out when the picture shows each of them where the animal bends.';
/** The line for a front that the shape doesn't show. */
export const UNSURE = '// orc can\'t tell where its front is, so faces is a guess: nothing rises above the back at one end only, or it is as wide as it is long. If the picture shows it otherwise, write faces yourself, take all points out and run orc move again.';
/** Whether that line still stands anywhere in the file: a licence or a note above it opens nothing. */
export const unseen = (text) => /^\s*\/\/ Not looked at yet/m.test(text);

/** Where the front of a file looks that needs so many quarter turns. */
export const facesOf = (quarter) => ['+z', '-x', '-z', '+x'][quarter % 4];

/** What its figure says of an animal on hooves. */
export const HOOFED = 'like: .Hoofed, // it walks as horses, sheep and deer do. Does it have paws or toes? Then take this line out';

/** The text of models/NAME.blood for a still model: how it stands, and the lines that were found, or none. `tall` in metres. Without `sure` it says that `faces` is a guess. `hoofed`: it walks as animals on hooves do. */
export function figureText(struct, tall, lines, faces = '+z', sure = true, hoofed = false) {
  const digits = Math.max(2, 3 - Math.floor(Math.log10(tall))), num = (x) => { const t = x.toFixed(digits); return /^-0\.0+$/.test(t) ? t.slice(1) : t; }, hips = lines.find((l) => l.does === 'Back')?.points[0].at[1];
  const figure = lines.length ? `.Some(carve.Figure {${hoofed ? `\n        ${HOOFED}` : ''}
        lines: [
${lines.map((l) => `            carve.Line { name: "${l.name}", does: .${l.does}, points: [${l.points.map((p) => `(${p.at.map(num).join(', ')})`).join(', ')}] },`).join('\n')}
        ],
        moves: [.Go("Walk", .Walk, ${(0.45 * Math.sqrt(9.81 * hips)).toFixed(2)})],
    })` : '.None';
  return `${lines.length ? `${GATE}\n` : ''}${sure ? '' : `${UNSURE}\n`}namespace models

@derive(Copy)
pub struct ${struct} {}
impl carve.Moves for ${struct} {
    // as tall as in its file: is the animal that tall? faces is where its front looks in the file. Whoever changes one of them takes all points out and runs orc move again
    fn still(f: Self) -> carve.Still { carve.Still { tall: ${num(tall)}, faces: "${faces}" } }
    fn figure(f: Self) -> Option<carve.Figure> { ${figure} }
}
`;
}

/** The found points as the picture wants them, and which of them are only set by share. */
export function asJoints(lines) {
  const joints = [], guessed = [];
  for (const l of lines) l.points.forEach((p, i) => { if (!p.seen) guessed.push(`${l.name} ${i + 1}`); joints.push({ up: i ? joints.length - 1 : -1, at: p.at, name: `${l.name} ${i + 1}` }); });
  return { joints, guessed };
}
