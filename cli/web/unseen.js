// How much of a frozen picture nobody sees. Every thing and every triangle that went to the card is drawn once more, alone, against the depth
// that the whole picture left behind, and an occlusion query says whether a single point of it is there. It needs no card: counts are the same
// in software. The page loads this file only for the tools.

const MOST = 4096;              // queries in one set, as WebGPU has it
const FINER = 4;                // so many times finer is a second look at what met no point: is it too small, or outside?
const USE = { sampled: 4, target: 16 };

/** Whether the main picture shows nothing but its background: no shape, only what fills it whole, and smoke and sparks (plain.blood), which fly anywhere.
 *  It ends at the first shape, so it costs a picture that shows something next to nothing. False where there is no such picture. */
export function onlyBackground(stream) {
  const w = new Uint32Array(stream.buffer, stream.byteOffset, stream.length >> 2), { PASS, PIPELINE, DRAW, INDEXED, LIGHT, OWN_LIGHT, AIR } = MAIN;
  let light = false, met = false, pipeline = 0;
  for (let p = 0; p < w.length;) {
    const op = w[p], a = p + 2;
    p = a + w[p + 1];
    if (op === PASS) { light = false; for (let i = 0; i < w[a]; i++) if (w[a + 2 + i * 8] === LIGHT) light = met = true; } else if (op === PIPELINE) pipeline = w[a];
    else if (light && (op === INDEXED || op === DRAW && !(w[a] === 3 && w[a + 1] === 1) && !AIR.includes(pipeline % OWN_LIGHT))) return false;
  }
  return met;
}
const MAIN = { PASS: 12, PIPELINE: 13, DRAW: 17, INDEXED: 18, LIGHT: 51, OWN_LIGHT: 90000, AIR: [38, 39] };

/** The draws of every pass that has a depth picture, each with all that was set when it came. */
export function drawsOf(stream) {
  const w = new Uint32Array(stream.buffer, stream.byteOffset, stream.length >> 2), passes = [];
  let pass = null, now = null;
  for (let p = 0; p < w.length;) {
    const op = w[p], n = w[p + 1], a = p + 2, id = w[a];
    if (op === 12) {
      const q = a + 2 + id * 8;
      pass = { colors: id, target: id ? w[a + 2] : 0, depth: w[q] ? w[q + 1] : 0, layer: w[q] ? w[q + 2] : 0, draws: [] };
      now = { pipeline: 0, groups: [], buffers: [], index: null };
      passes.push(pass);
    } else if (op === 13) now.pipeline = id;
    else if (op === 14) now.groups[id] = w[a + 1];
    else if (op === 15) now.buffers[id] = [w[a + 1], w[a + 2]];
    else if (op === 16) now.index = [id, w[a + 1]];
    else if (op === 17 || op === 18) {
      const indexed = op === 18;
      pass.draws.push({ ...now, groups: [...now.groups], buffers: [...now.buffers], indexed, count: id, instances: w[a + 1], first: w[a + 2], base: indexed ? w[a + 3] | 0 : 0, from: indexed ? w[a + 4] : w[a + 3] });
    }
    p = a + n;
  }
  return passes;
}

class Counter {
  constructor(host) { this.host = host; this.device = host.device; this.made = new Map(); this.scratch = new Map(); this.trash = []; }
  /** The same pipeline that only looks: it writes no depth. */
  looking(id, compare, bothSides) {
    const key = `${id} ${compare} ${bothSides}`;
    if (!this.made.has(key)) {
      const spec = this.host.pipelineSpec(this.host.get(id, 'pipeline').spec);
      spec.depthStencil = { ...spec.depthStencil, depthWriteEnabled: false, depthCompare: compare };
      if (bothSides) spec.primitive = { ...spec.primitive, cullMode: 'none' };
      this.made.set(key, this.device.createRenderPipeline(spec));
    }
    return this.made.get(key);
  }
  room(format, width, height) {
    const key = `${format} ${width} ${height}`;
    if (!this.scratch.has(key)) this.scratch.set(key, this.device.createTexture({ size: [width, height], format, usage: USE.target | USE.sampled }));
    return this.scratch.get(key);
  }
  /** Which of the probes leave a point. A probe is a draw, one of its instances, and a triangle, or -1 for all of them. */
  async ask(draws, probes, { compare, bothSides = false, view, width, height, finer = 1 }) {
    const { device } = this, out = new Uint8Array(probes.length / 3), most = probes.length / 3;
    const [wide, high] = [width * finer, height * finer];
    const sets = Math.min(8, Math.ceil(most / MOST)) || 1;
    if (!this.queries) {
      this.queries = device.createQuerySet({ type: 'occlusion', count: MOST });
      this.solved = device.createBuffer({ size: MOST * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    }
    for (let at = 0; at < most;) {
      const encoder = device.createCommandEncoder(), begun = at, parts = [];
      const read = device.createBuffer({ size: sets * MOST * 8, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      for (let s = 0; s < sets && at < most; s++) {
        const many = Math.min(MOST, most - at);
        const formats = this.host.pipelineSpec(this.host.get(draws[probes[at * 3]].pipeline, 'pipeline').spec).fragment?.targets ?? [];
        const pass = encoder.beginRenderPass({
          colorAttachments: formats.map((t) => ({ view: this.room(t.format, wide, high).createView(), loadOp: 'load', storeOp: 'store' })),
          depthStencilAttachment: finer > 1 ? { view: this.room('depth32float', wide, high).createView(), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 0 } : { view, depthReadOnly: true },
          occlusionQuerySet: this.queries,
        });
        let last = -1;
        for (let q = 0; q < many; q++, at++) {
          const d = draws[probes[at * 3]], one = probes[at * 3 + 1], tri = probes[at * 3 + 2];
          if (probes[at * 3] !== last) {
            last = probes[at * 3];
            pass.setPipeline(this.looking(d.pipeline, compare, bothSides));
            d.groups.forEach((g, i) => { if (g) pass.setBindGroup(i, this.host.get(g, 'group').group); });
            d.buffers.forEach((b, i) => { if (b) pass.setVertexBuffer(i, this.host.get(b[0], 'buffer').buffer, b[1]); });
            if (d.index) pass.setIndexBuffer(this.host.get(d.index[0], 'buffer').buffer, 'uint32', d.index[1]);
          }
          pass.beginOcclusionQuery(q);
          const [count, first] = tri < 0 ? [d.count, d.first] : [3, d.first + tri * 3];
          if (d.indexed) pass.drawIndexed(count, 1, first, d.base, d.from + one);
          else pass.draw(count, 1, first, d.from + one);
          pass.endOcclusionQuery();
        }
        pass.end();
        encoder.resolveQuerySet(this.queries, 0, many, this.solved, 0);
        encoder.copyBufferToBuffer(this.solved, 0, read, s * MOST * 8, many * 8);
        parts.push(many);
      }
      device.queue.submit([encoder.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const got = new Uint32Array(read.getMappedRange());
      let k = begun;
      parts.forEach((many, s) => { for (let q = 0; q < many; q++) out[k++] = got[(s * MOST + q) * 2] || got[(s * MOST + q) * 2 + 1] ? 1 : 0; });
      read.destroy();
    }
    return out;
  }
  end() {
    for (const t of this.scratch.values()) t.destroy();
    for (const t of this.trash) t.destroy();
    this.queries?.destroy();
    this.solved?.destroy();
  }
}

const those = (probes, seen, want) => {
  let n = 0;
  for (let i = 0; i < seen.length; i++) if (seen[i] === want) n++;
  const out = new Int32Array(n * 3);
  let k = 0;
  for (let i = 0; i < seen.length; i++) if (seen[i] === want) { out[k++] = probes[i * 3]; out[k++] = probes[i * 3 + 1]; out[k++] = probes[i * 3 + 2]; }
  return out;
};
const sum = (seen) => { let n = 0; for (const s of seen) n += s; return n; };

/** Looks at one pass. `masked`: for a sun's map, its depth again with 0 wherever no point of the picture looks. */
export async function lookAt(counter, pass, { triangles = true, masked = null, every = 1 } = {}) {
  const { host } = counter, { draws } = pass;
  const depth = host.get(pass.depth, 'texture').texture, view = host.layer(pass.depth, pass.layer);
  const [width, height] = [depth.width, depth.height];
  const compares = host.get(draws[0].pipeline, 'pipeline').spec[2], same = compares === 1 ? 'less-equal' : 'greater-equal';
  const things = draws.reduce((n, d) => n + d.instances, 0), all = new Int32Array(things * 3);
  let k = 0;
  draws.forEach((d, i) => { for (let j = 0; j < d.instances; j++) { all[k++] = i; all[k++] = j; all[k++] = -1; } });
  const at = { view, width, height }, shadow = pass.colors === 0;
  const out = { things, triangles: draws.reduce((n, d) => n + Math.floor(d.count / 3) * d.instances, 0) };
  const there = await counter.ask(draws, all, { ...at, compare: 'always', bothSides: true });
  const shown = await counter.ask(draws, all, { ...at, compare: same });
  const useful = masked ? await counter.ask(draws, all, { ...at, view: masked, compare: same }) : shown;
  out.inPicture = sum(there);
  out.shown = sum(shown);
  if (masked) out.read = sum(useful);
  const triOf = (probe) => Math.floor(draws[all[probe * 3]].count / 3);
  // what the things themselves waste, in triangles
  const wasted = { outside: 0, hidden: 0, unread: 0 };
  for (let i = 0; i < things; i++) {
    if (!there[i]) wasted.outside += triOf(i);
    else if (!shown[i]) wasted.hidden += triOf(i);
    else if (!useful[i]) wasted.unread += triOf(i);
  }
  out.wholeThings = wasted;
  out.perThing = { draw: [], one: [], state: [] };
  for (let i = 0; i < things; i++) { out.perThing.draw.push(all[i * 3]); out.perThing.one.push(all[i * 3 + 1]); out.perThing.state.push(!there[i] ? 0 : !shown[i] ? 1 : !useful[i] ? 2 : 3); }
  if (!triangles) return out;
  // then triangle by triangle, for the things of which something is there
  let many = 0;
  for (let i = 0; i < things; i++) if (there[i]) many += Math.ceil(triOf(i) / every);
  const tris = new Int32Array(many * 3);
  k = 0;
  for (let i = 0; i < things; i++) if (there[i]) for (let t = 0; t < triOf(i); t += every) { tris[k++] = all[i * 3]; tris[k++] = all[i * 3 + 1]; tris[k++] = t; }
  const met = await counter.ask(draws, tris, { ...at, compare: 'always', bothSides: true });
  const missed = those(tris, met, 0), hits = those(tris, met, 1);
  const small = await counter.ask(draws, missed, { ...at, compare: 'always', bothSides: true, finer: shadow ? 2 : FINER });
  const front = shadow ? null : await counter.ask(draws, hits, { ...at, compare: 'always' });
  const facing = front ? those(hits, front, 1) : hits;
  const seen = await counter.ask(draws, facing, { ...at, compare: same });
  const looked = masked ? await counter.ask(draws, facing, { ...at, view: masked, compare: same }) : seen;
  const times = every;
  out.byTriangle = {
    looked: many * times, outside: (missed.length / 3 - sum(small)) * times, small: sum(small) * times,
    back: front ? (hits.length - facing.length) / 3 * times : 0, hidden: (facing.length / 3 - sum(seen)) * times,
    unread: (sum(seen) - sum(looked)) * times, useful: sum(looked) * times,
  };
  return out;
}


// Numbers of the kit's painter (kit/plain/plain.blood, mirror.blood, packages/sun): the frame, the sun, its maps, the picture's depth, the mirror's.
const FRAME = 2, DEPTH = 50, SUN = 900, SUN_MAPS = 901, MIRROR_FRAME = 883, MIRROR_DEPTH = 881, LAMP_MAPS = 700, SCREEN_TARGETS = 132, WALL_TARGETS = 184, VIEW_IDS = 7;
const BEAMS = 46, SEA = 43, POOLS = 261;
const TILE = 4;
/** Marks where in the sun's maps the picture looks: squares of four texels, a little more than sun_shadow takes. */
const MARK = `
struct Cascade { right: vec4f, up: vec4f, depth: vec4f, size: vec4f }
struct Sun { before: array<vec4f, 13>, maps: vec4f, cascades: array<Cascade, 8> }
struct Frame { matrix: mat4x4f, right: vec4f, up: vec4f, ahead: vec4f, rest: array<vec4f, 75>, beams: vec4f }
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<uniform> sun: Sun;
@group(0) @binding(2) var picture: texture_depth_2d;
@group(0) @binding(3) var<storage, read_write> marks: array<atomic<u32>>;
@group(0) @binding(4) var<uniform> way: vec4u;   // tiles along a side, texels along a side, 1: also the air before it, unused
fn mark(rel: vec3f, wide: f32) {
  for (var c = 0u; c < u32(sun.maps.x); c++) {
    let k = sun.cascades[c];
    let q = vec2f(dot(rel, k.right.xyz) + k.right.w, dot(rel, k.up.xyz) + k.up.w);
    let deep = dot(rel, k.depth.xyz) + k.depth.w;
    let far = max(abs(q.x), abs(q.y));
    if (deep < 0.999 && far < 0.97) {
      let at = (q * vec2f(0.5, -0.5) + 0.5) * f32(way.y);
      let reach = select(1.5, max(2.2, 0.030 / k.size.x) + 4.0, wide > 0.0);
      let lo = vec2i(floor((at - reach) / ${TILE}.0)); let hi = vec2i(floor((at + reach) / ${TILE}.0));
      for (var y = max(lo.y, 0); y <= min(hi.y, i32(way.x) - 1); y++) { for (var x = max(lo.x, 0); x <= min(hi.x, i32(way.x) - 1); x++) {
        atomicStore(&marks[(u32(k.size.z) * way.x + u32(y)) * way.x + u32(x)], 1u);
      } }
      // the last tenth is mixed with the next map
      if (far < 0.87) { return; }
    }
  }
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(picture);
  if (id.x >= size.x || id.y >= size.y) { return; }
  let deep = textureLoad(picture, id.xy, 0);
  let p = (vec2f(id.xy) + 0.5) / vec2f(size) * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  let ray = frame.ahead.xyz + frame.right.xyz * p.x + frame.up.xyz * p.y;
  let ahead = frame.matrix[3].z / max(deep, 0.0000001);
  if (deep > 0.0) { mark(ray * ahead, 1.0); }
  if (way.z == 1u && id.x % 2u == 0u && id.y % 2u == 0u) {
    let far = min(ahead * length(ray), max(frame.beams.y, 60.0));
    for (var i = 0; i < 96; i++) { let t = (f32(i) + 0.5) / 96.0; mark(normalize(ray) * far * t * (0.4 + 0.6 * t), 0.0); }
  }
}`;
const COVER = `
@group(0) @binding(0) var map: texture_depth_2d_array;
@group(0) @binding(1) var<storage, read> marks: array<u32>;
@group(0) @binding(2) var<uniform> way: vec4u;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) at: vec4f) -> @builtin(frag_depth) f32 {
  let p = vec2u(at.xy); let t = p / ${TILE}u;
  return select(0.0, textureLoad(map, p, way.w, 0), marks[(way.w * way.x + t.y) * way.x + t.x] != 0u);
}`;

function readOf(counter, passes, layers, pixels) {
  const { device, host } = counter, tiles = Math.ceil(pixels / TILE), buffer = (id) => ({ buffer: host.get(id, 'buffer').buffer });
  const marks = device.createBuffer({ size: tiles * tiles * layers * 4, usage: GPUBufferUsage.STORAGE });
  const mark = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: MARK }), entryPoint: 'main' } });
  // A lamp's beam uses the pipeline of the sun's beams and never looks into the sun's maps: then a little less counts as unseen than could.
  const used = new Set(passes.flatMap((p) => p.draws.map((d) => d.pipeline))), air = used.has(BEAMS) || used.has(SEA) || used.has(POOLS);
  const looks = [[FRAME, DEPTH]];
  if (passes.some((p) => p.depth === MIRROR_DEPTH)) looks.push([MIRROR_FRAME, MIRROR_DEPTH]);
  // up to four monitors with a camera of their own and two mirrors look into the same maps (views.blood)
  for (const [first, many] of [[SCREEN_TARGETS, 4], [WALL_TARGETS, 2]]) {
    for (let id = first; id < first + many * VIEW_IDS; id += VIEW_IDS) if (passes.some((p) => p.depth === id + 1)) looks.push([id + 3, id + 1]);
  }
  const encoder = device.createCommandEncoder();
  counter.trash.push(marks);
  for (const [frame, depth] of looks) {
    const { texture } = host.get(depth, 'texture'), way = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    counter.trash.push(way);
    device.queue.writeBuffer(way, 0, new Uint32Array([tiles, pixels, air && depth === DEPTH ? 1 : 0, 0]));
    const pass = encoder.beginComputePass();
    pass.setPipeline(mark);
    pass.setBindGroup(0, device.createBindGroup({ layout: mark.getBindGroupLayout(0), entries: [buffer(frame), buffer(SUN), texture.createView(), { buffer: marks }, { buffer: way }].map((resource, binding) => ({ binding, resource })) }));
    pass.dispatchWorkgroups(Math.ceil(texture.width / 8), Math.ceil(texture.height / 8));
    pass.end();
  }
  const module = device.createShaderModule({ code: COVER });
  const cover = device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [] }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' }, primitive: { topology: 'triangle-list' } });
  const views = new Map();
  for (let layer = 0; layer < layers; layer++) {
    const to = device.createTexture({ size: [pixels, pixels], format: 'depth32float', usage: USE.target }), way = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    counter.trash.push(to, way);
    device.queue.writeBuffer(way, 0, new Uint32Array([tiles, pixels, 0, layer]));
    const pass = encoder.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: to.createView(), depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 1 } });
    pass.setPipeline(cover);
    pass.setBindGroup(0, device.createBindGroup({ layout: cover.getBindGroupLayout(0), entries: [host.get(SUN_MAPS, 'texture').texture.createView({ dimension: '2d-array' }), { buffer: marks }, { buffer: way }].map((resource, binding) => ({ binding, resource })) }));
    pass.draw(3);
    pass.end();
    views.set(layer, to.createView());
  }
  device.queue.submit([encoder.finish()]);
  return { views, air };
}

const NORMALS = 58;
const kindOf = (p) => (p.depth === SUN_MAPS ? 'sun' : p.depth === LAMP_MAPS ? 'lamp' : p.depth === MIRROR_DEPTH ? 'mirror' : p.depth === DEPTH ? 'picture' : 'other');
/** What each pass is, in the order in which they are timed: the depth before the light has a name of its own. */
export const kindsOf = (stream) => drawsOf(stream).map((p) => { const kind = kindOf(p); return kind === 'picture' ? (!p.target || p.target === NORMALS ? 'depth' : 'light') : kind; });
/** Everything about one frozen picture. */
export async function unseen(host, stream, { triangles = true, every = 1 } = {}) {
  const passes = drawsOf(stream), counter = new Counter(host), out = [];
  host.run(stream);
  try {
    const sun = passes.filter((p) => p.depth === SUN_MAPS), maps = sun.length ? host.get(SUN_MAPS, 'texture').texture : null;
    const read = sun.length ? readOf(counter, passes, Math.max(...sun.map((p) => p.layer)) + 1, maps.width) : null;
    const once = new Set();
    for (const p of passes) {
      if (!p.depth || !p.draws.length) continue;
      const kind = kindOf(p);
      const draws = p.draws.filter((d) => host.get(d.pipeline, 'pipeline').spec?.[1] && d.instances > 0 && d.count > 2 && (d.indexed || d.buffers[0]));
      const all = { things: draws.reduce((n, d) => n + d.instances, 0), triangles: draws.reduce((n, d) => n + Math.floor(d.count / 3) * d.instances, 0) };
      // the light goes over the same things as the depth before it: they are looked at once
      const again = kind === 'picture' && once.has(kind);
      if (!draws.length || again || kind === 'other') { out.push({ kind, layer: p.layer, again, target: p.target, ...all }); continue; }
      once.add(kind);
      const seen = await lookAt(counter, { ...p, draws }, { triangles, every, masked: kind === 'sun' ? read.views.get(p.layer) : null });
      out.push({ kind, layer: p.layer, target: p.target, ...seen, meshes: draws.map((d) => [d.pipeline, d.buffers[0]?.[0] ?? 0, d.buffers[1]?.[0] ?? 0, d.from, d.count / 3]) });
    }
    return { passes: out, air: read?.air ?? false };
  } finally { counter.end(); }
}

export { Counter };
