// Nasty .glb files for orc crack: hollow, seamed, mirrored, open, several solids in one. Every piece is looked at in the file that comes out.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { KINDS, cornersOf, cracked, cutsIn, rulesOf, strays } from '../lib/crack.mjs';

// ============================================================================
// Minimal binary glTF 2.0 (.glb) builder (self-contained, zero deps)
// ============================================================================

function pad4(buf, byte) {
  const rem = buf.length % 4;
  return rem === 0 ? buf : Buffer.concat([buf, Buffer.alloc(4 - rem, byte)]);
}

function buildGlb({ meshes, nodes, materials }) {
  const binChunks = [];
  let byteOffset = 0;
  const bufferViews = [];
  const accessors = [];
  const gltfMeshes = [];

  const pushBuf = (typed, target) => {
    const raw = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
    const padded = pad4(raw, 0);
    const view = { buffer: 0, byteOffset, byteLength: raw.length };
    if (target) view.target = target;
    const idx = bufferViews.length;
    bufferViews.push(view);
    binChunks.push(padded);
    byteOffset += padded.length;
    return idx;
  };

  const bounds3 = (arr) => {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < arr.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        if (arr[i + k] < min[k]) min[k] = arr[i + k];
        if (arr[i + k] > max[k]) max[k] = arr[i + k];
      }
    }
    return { min, max };
  };

  for (const m of meshes) {
    const posView = pushBuf(m.positions, 34962);
    const nrmView = pushBuf(m.normals, 34962);
    const uvView = pushBuf(m.uvs, 34962);
    const idxView = pushBuf(m.indices, 34963);
    const { min, max } = bounds3(m.positions);
    const vCount = m.positions.length / 3;

    const posAcc = accessors.length;
    accessors.push({ bufferView: posView, componentType: 5126, count: vCount, type: 'VEC3', min, max });
    const nrmAcc = accessors.length;
    accessors.push({ bufferView: nrmView, componentType: 5126, count: vCount, type: 'VEC3' });
    const uvAcc = accessors.length;
    accessors.push({ bufferView: uvView, componentType: 5126, count: vCount, type: 'VEC2' });
    const idxAcc = accessors.length;
    accessors.push({ bufferView: idxView, componentType: 5125, count: m.indices.length, type: 'SCALAR' });

    const prim = { attributes: { POSITION: posAcc, NORMAL: nrmAcc, TEXCOORD_0: uvAcc }, indices: idxAcc };
    if (m.material !== undefined) prim.material = m.material;
    gltfMeshes.push({ name: m.name, primitives: [prim] });
  }

  const bin = Buffer.concat(binChunks);
  const childSet = new Set();
  for (const n of nodes) for (const c of n.children ?? []) childSet.add(c);
  const rootNodes = nodes.map((_, i) => i).filter((i) => !childSet.has(i));

  const jsonObj = {
    asset: { version: '2.0', generator: 'crack-tests' },
    scene: 0,
    scenes: [{ nodes: rootNodes }],
    nodes,
    meshes: gltfMeshes,
    materials: materials ?? [{ name: 'clay', pbrMetallicRoughness: { baseColorFactor: [0.72, 0.44, 0.31, 1], roughnessFactor: 0.75, metallicFactor: 0 } }],
    accessors,
    bufferViews,
    buffers: [{ byteLength: bin.length }],
  };

  const jsonBuf = pad4(Buffer.from(JSON.stringify(jsonObj), 'utf8'), 0x20);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + bin.length, 8);
  const jsonHead = Buffer.alloc(8);
  jsonHead.writeUInt32LE(jsonBuf.length, 0);
  jsonHead.writeUInt32LE(0x4e4f534a, 4);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(bin.length, 0);
  binHead.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jsonHead, jsonBuf, binHead, bin]);
}

function makeBuilder() {
  const pos = [], nrm = [], uv = [], idx = [];
  const addV = (p, n, t = [0, 0]) => {
    const k = pos.length / 3;
    pos.push(p[0], p[1], p[2]);
    nrm.push(n[0], n[1], n[2]);
    uv.push(t[0], t[1]);
    return k;
  };
  const tri = (a, b, c) => idx.push(a, b, c);
  const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
  const finish = (name, material = 0) => ({
    name,
    material,
    positions: new Float32Array(pos),
    normals: new Float32Array(nrm),
    uvs: new Float32Array(uv),
    indices: new Uint32Array(idx),
  });
  return { addV, tri, quad, finish };
}

function makeBox(name, cx, cy, cz, sx, sy, sz, { sub = 1, material = 0 } = {}) {
  const b = makeBuilder();
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const faces = [
    [[1, 0, 0], [0, 0, -hz], [0, hy, 0], [hx, 0, 0]],
    [[-1, 0, 0], [0, 0, hz], [0, hy, 0], [-hx, 0, 0]],
    [[0, 1, 0], [hx, 0, 0], [0, 0, -hz], [0, hy, 0]],
    [[0, -1, 0], [hx, 0, 0], [0, 0, hz], [0, -hy, 0]],
    [[0, 0, 1], [hx, 0, 0], [0, hy, 0], [0, 0, hz]],
    [[0, 0, -1], [-hx, 0, 0], [0, hy, 0], [0, 0, -hz]],
  ];
  for (const [n, uA, vA, off] of faces) {
    const grid = [];
    for (let j = 0; j <= sub; j++) {
      const row = [];
      const tv = j / sub, sv = tv * 2 - 1;
      for (let i = 0; i <= sub; i++) {
        const tu = i / sub, su = tu * 2 - 1;
        row.push(b.addV([
          cx + off[0] + uA[0] * su + vA[0] * sv,
          cy + off[1] + uA[1] * su + vA[1] * sv,
          cz + off[2] + uA[2] * su + vA[2] * sv,
        ], n, [tu, tv]));
      }
      grid.push(row);
    }
    for (let j = 0; j < sub; j++) {
      for (let i = 0; i < sub; i++) {
        b.quad(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]);
      }
    }
  }
  return b.finish(name, material);
}

/** Revolved solid with a real UV seam (k=0 and k=seg share 3D position, distinct U=0 vs U=1) and hard cap normals. */
function makeRevolved(name, profile, seg, { closedBottom = true, closedTop = true, skipSideTris = null, material = 0 } = {}) {
  const b = makeBuilder();
  const rings = [];
  for (let p = 0; p < profile.length; p++) {
    const [r, y] = profile[p];
    const [r0, y0] = profile[Math.max(0, p - 1)];
    const [r1, y1] = profile[Math.min(profile.length - 1, p + 1)];
    const dr = r1 - r0, dy = y1 - y0, len = Math.hypot(dr, dy) || 1;
    const nr = dy / len, ny = -dr / len;
    const ring = [];
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      ring.push(b.addV([r * Math.cos(a), y, -r * Math.sin(a)], [nr * Math.cos(a), ny, -nr * Math.sin(a)], [k / seg, p / (profile.length - 1)]));
    }
    rings.push(ring);
  }
  let t = 0;
  for (let p = 0; p < profile.length - 1; p++) {
    for (let k = 0; k < seg; k++) {
      const a = rings[p][k], b1 = rings[p][k + 1], c = rings[p + 1][k + 1], d = rings[p + 1][k];
      if (!skipSideTris?.has(t)) b.tri(a, b1, c);
      t++;
      if (!skipSideTris?.has(t)) b.tri(a, c, d);
      t++;
    }
  }
  if (closedBottom) {
    const [r, y] = profile[0];
    const center = b.addV([0, y, 0], [0, -1, 0], [0.5, 0.5]);
    const cap = [];
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      cap.push(b.addV([r * Math.cos(a), y, -r * Math.sin(a)], [0, -1, 0], [0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)]));
    }
    for (let k = 0; k < seg; k++) b.tri(center, cap[k + 1], cap[k]);
  }
  if (closedTop) {
    const [r, y] = profile[profile.length - 1];
    const center = b.addV([0, y, 0], [0, 1, 0], [0.5, 0.5]);
    const cap = [];
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      cap.push(b.addV([r * Math.cos(a), y, -r * Math.sin(a)], [0, 1, 0], [0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)]));
    }
    for (let k = 0; k < seg; k++) b.tri(center, cap[k], cap[k + 1]);
  }
  return b.finish(name, material);
}

function signedVolume(pos, idx) {
  let v6 = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const ia = idx[i] * 3, ib = idx[i + 1] * 3, ic = idx[i + 2] * 3;
    const ax = pos[ia], ay = pos[ia + 1], az = pos[ia + 2];
    const bx = pos[ib], by = pos[ib + 1], bz = pos[ib + 2];
    const cx = pos[ic], cy = pos[ic + 1], cz = pos[ic + 2];
    v6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return v6 / 6;
}

// ============================================================================
// Output .glb parser & manifold/volume/metadata verifier
// ============================================================================

function vec(v, len = 3) {
  if (Array.isArray(v) || ArrayBuffer.isView(v)) return Array.from(v).slice(0, len);
  if (len === 3) return [v.x, v.y, v.z];
  return [v.x, v.y, v.z, v.w];
}

function parseGlb(buf) {
  assert.ok(Buffer.isBuffer(buf) || buf instanceof Uint8Array, 'glb must be a Buffer/Uint8Array');
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  assert.ok(b.length >= 20 && b.readUInt32LE(0) === 0x46546c67, 'output is not valid GLB');
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen;
  let bin = Buffer.alloc(0);
  if (binStart + 8 <= b.length) bin = b.subarray(binStart + 8, binStart + 8 + b.readUInt32LE(binStart));
  return { json, bin, byteLength: b.length };
}

function readAccessor(json, bin, idx) {
  const acc = json.accessors[idx];
  const view = json.bufferViews[acc.bufferView];
  const off = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[acc.type];
  const stride = view.byteStride ?? 0;
  const Ctor = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[acc.componentType];
  const bpe = Ctor.BYTES_PER_ELEMENT;
  if (!stride || stride === comps * bpe) return new Ctor(bin.buffer, bin.byteOffset + off, acc.count * comps);
  const out = new Ctor(acc.count * comps);
  const dv = new DataView(bin.buffer, bin.byteOffset);
  for (let i = 0; i < acc.count; i++) {
    for (let c = 0; c < comps; c++) {
      const p = off + i * stride + c * bpe;
      out[i * comps + c] = acc.componentType === 5126 ? dv.getFloat32(p, true)
        : bpe === 4 ? dv.getUint32(p, true)
        : bpe === 2 ? dv.getUint16(p, true) : dv.getUint8(p);
    }
  }
  return out;
}

function nodeTrsMatrix(n) {
  if (n.matrix) return n.matrix; // column-major 4x4
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  const [qx, qy, qz, qw] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
  const xx = qx * x2, xy = qx * y2, xz = qx * z2, yy = qy * y2, yz = qy * z2, zz = qz * z2;
  const wx = qw * x2, wy = qw * y2, wz = qw * z2;
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

function mulMat4(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[0 * 4 + r] * b[c * 4 + 0] + a[1 * 4 + r] * b[c * 4 + 1] + a[2 * 4 + r] * b[c * 4 + 2] + a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

function worldMatrices(nodes) {
  const parent = new Array(nodes.length).fill(-1);
  for (let i = 0; i < nodes.length; i++) for (const c of nodes[i].children ?? []) parent[c] = i;
  const memo = new Array(nodes.length);
  const get = (i) => {
    if (memo[i]) return memo[i];
    const local = nodeTrsMatrix(nodes[i]);
    memo[i] = parent[i] >= 0 ? mulMat4(get(parent[i]), local) : local;
    return memo[i];
  };
  return nodes.map((_, i) => get(i));
}

function analyzeMeshNode(json, bin, nodeIdx, worldM) {
  const node = json.nodes[nodeIdx];
  const mesh = json.meshes[node.mesh];
  const quant = (x, y, z) => `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;
  const idMap = new Map();
  const wid = (x, y, z) => {
    const k = quant(x, y, z);
    let id = idMap.get(k);
    if (id === undefined) { id = idMap.size; idMap.set(k, id); }
    return id;
  };
  const halfEdges = new Map();
  const adj = new Map();
  let v6 = 0, tris = 0;
  const xform = (x, y, z) => [
    worldM[0] * x + worldM[4] * y + worldM[8] * z + worldM[12],
    worldM[1] * x + worldM[5] * y + worldM[9] * z + worldM[13],
    worldM[2] * x + worldM[6] * y + worldM[10] * z + worldM[14],
  ];
  // Below 0 the node mirrors: a pane keeps each shard once and has it mirrored three times
  const det = worldM[0] * (worldM[5] * worldM[10] - worldM[6] * worldM[9])
            - worldM[4] * (worldM[1] * worldM[10] - worldM[2] * worldM[9])
            + worldM[8] * (worldM[1] * worldM[6] - worldM[2] * worldM[5]);

  for (const prim of mesh.primitives) {
    const pos = readAccessor(json, bin, prim.attributes.POSITION);
    for (let i = 0; i < pos.length; i++) assert.ok(Number.isFinite(pos[i]), `Non-finite vertex in ${node.name}`);
    const idx = prim.indices !== undefined
      ? readAccessor(json, bin, prim.indices)
      : Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
    for (let t = 0; t < idx.length; t += 3) {
      const ia = idx[t] * 3, ib = idx[t + 1] * 3, ic = idx[t + 2] * 3;
      const a = xform(pos[ia], pos[ia + 1], pos[ia + 2]);
      // glTF: in a node that mirrors, a triangle goes round the other way
      const [ib2, ic2] = det < 0 ? [ic, ib] : [ib, ic];
      const b = xform(pos[ib2], pos[ib2 + 1], pos[ib2 + 2]);
      const c = xform(pos[ic2], pos[ic2 + 1], pos[ic2 + 2]);
      v6 += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
      tris++;
      const wa = wid(a[0], a[1], a[2]), wb = wid(b[0], b[1], b[2]), wc = wid(c[0], c[1], c[2]);
      for (const [u, v] of [[wa, wb], [wb, wc], [wc, wa]]) {
        if (u === v) continue;
        const ek = `${u}:${v}`;
        halfEdges.set(ek, (halfEdges.get(ek) ?? 0) + 1);
        if (!adj.has(u)) adj.set(u, []);
        adj.get(u).push(v);
      }
    }
  }
  let openEdges = 0;
  for (const [ek, count] of halfEdges) {
    const [u, v] = ek.split(':');
    const rev = halfEdges.get(`${v}:${u}`) ?? 0;
    if (count !== rev) openEdges += Math.abs(count - rev);
  }
  const seen = new Set();
  let components = 0;
  for (const u of adj.keys()) {
    if (seen.has(u)) continue;
    components++;
    const q = [u]; seen.add(u);
    for (let h = 0; h < q.length; h++) {
      for (const nb of adj.get(q[h]) ?? []) if (!seen.has(nb)) { seen.add(nb); q.push(nb); }
    }
  }
  return { name: node.name, tris, volume: v6 / 6, openEdges, components, det };
}

/** Verifies every structural invariant on the return value of cracked(). */
function assertValidCracked(res, expectedVolume, { expectSets = null, maxBytes = 1_500_000, maxTrisPerSet = 25_000 } = {}) {
  assert.ok(res && res.glb && res.bits, 'cracked() must return { glb, bits, said }');
  assert.ok(Array.isArray(res.said), 'said must be an array of strings');
  const { pieces, joints, sets } = res.bits;
  assert.ok(Array.isArray(pieces) && pieces.length >= 2, `Expected >= 2 pieces, got ${pieces?.length}`);
  assert.ok(Array.isArray(joints), 'joints must be an array');
  assert.ok(Array.isArray(sets), 'sets must be an array');
  if (expectSets !== null) assert.equal(sets.length, expectSets, `Expected ${expectSets} sets, got ${sets.length}`);

  const { json, bin, byteLength } = parseGlb(res.glb);
  assert.ok(byteLength <= maxBytes, `Output GLB ${byteLength} bytes > ${maxBytes}`);

  const byName = new Map();
  const wm = worldMatrices(json.nodes ?? []);
  for (let i = 0; i < (json.nodes ?? []).length; i++) {
    const n = json.nodes[i];
    if (n.name) byName.set(n.name, i);
  }
  assert.ok(byName.has('whole'), 'Output GLB missing node named "whole"');

  // Verify every piece metadata entry & matching bit.N mesh node
  const pieceStats = [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    const mid = vec(p.mid, 3), half = vec(p.half, 3), turn = vec(p.turn, 4);
    for (const x of [...mid, ...half, ...turn, p.kg]) assert.ok(Number.isFinite(x), `Piece ${i} has non-finite field`);
    for (const h of half) assert.ok(h > 0, `Piece ${i} half-extent must be > 0`);
    const qLen = Math.hypot(turn[0], turn[1], turn[2], turn[3]);
    assert.ok(Math.abs(qLen - 1) < 1e-3, `Piece ${i} turn is not unit quaternion (len=${qLen})`);
    assert.ok(p.kg > 0, `Piece ${i} kg must be > 0`);
    assert.equal(typeof p.held, 'boolean', `Piece ${i} held must be boolean`);

    const nodeIdx = byName.get(`bit.${i}`);
    assert.notEqual(nodeIdx, undefined, `Output GLB missing node "bit.${i}"`);
    const st = analyzeMeshNode(json, bin, nodeIdx, wm[nodeIdx]);
    assert.ok(Math.abs(st.det) > 1e-9, `bit.${i} is squashed flat by its node, det=${st.det}`);
    assert.equal(st.openEdges, 0, `bit.${i} is not closed (${st.openEdges} open welded edges)`);
    assert.equal(st.components, 1, `bit.${i} has ${st.components} disconnected islands (must split per island)`);
    assert.ok(st.volume > 0, `bit.${i} has non-positive signed volume ${st.volume}`);
    pieceStats.push(st);
  }

  // Verify joints metadata
  for (let k = 0; k < joints.length; k++) {
    const j = joints[k];
    assert.ok(Number.isInteger(j.a) && j.a >= 0 && j.a < pieces.length, `Joint ${k} invalid a=${j.a}`);
    assert.ok(Number.isInteger(j.b) && j.b >= 0 && j.b < pieces.length && j.b !== j.a, `Joint ${k} invalid b=${j.b}`);
    const at = vec(j.at, 3), n = vec(j.normal, 3);
    for (const x of [...at, ...n, j.area]) assert.ok(Number.isFinite(x), `Joint ${k} non-finite field`);
    const nLen = Math.hypot(n[0], n[1], n[2]);
    assert.ok(Math.abs(nLen - 1) < 1e-3, `Joint ${k} normal not unit (len=${nLen})`);
    assert.ok(j.area > 0, `Joint ${k} area must be > 0`);
  }

  // Check volume conservation & triangle budget per set (or across all pieces when sets is empty)
  const ranges = sets.length > 0 ? sets.map((s) => s.pieces) : [[0, pieces.length]];
  for (let si = 0; si < ranges.length; si++) {
    const [from, to] = ranges[si];
    assert.ok(to > from, `Set ${si} has empty piece range [${from}, ${to})`);
    let volSum = 0, triSum = 0;
    for (let i = from; i < to; i++) { volSum += pieceStats[i].volume; triSum += pieceStats[i].tris; }
    assert.ok(triSum <= maxTrisPerSet, `Set ${si} piece triangles ${triSum} > ${maxTrisPerSet}`);
    const relErr = Math.abs(volSum - expectedVolume) / expectedVolume;
    assert.ok(relErr < 0.02, `Set ${si} volume mismatch: pieces sum ${volSum} vs solid ${expectedVolume} (${(relErr * 100).toFixed(2)}%)`);
  }

  return { pieceStats, json, byName };
}

function assertRefusedWithWhatAndFix(fn, label) {
  let caught = null;
  try { fn(); } catch (e) { caught = e; }
  assert.ok(caught instanceof Error, `${label}: expected Error to be thrown`);
  assert.ok(typeof caught.what === 'string' && caught.what.length > 0, `${label}: Error must carry non-empty .what`);
  assert.ok(typeof caught.fix === 'string' && caught.fix.length > 0, `${label}: Error must carry non-empty .fix`);
  return caught;
}

// ============================================================================
// Tests (every nasty case worked out by hand)
// ============================================================================

test('1. Hollow thin-walled clay vase (6 mm wall): annular cuts, split islands, true weight != OBB weight', () => {
  const t = 0.006;
  const prof = [
    [0.075, 0.0], [0.135, 0.10], [0.145, 0.22], [0.085, 0.32], [0.100, 0.36],
    [0.100 - t, 0.36], [0.085 - t, 0.32], [0.145 - t, 0.22], [0.135 - t, 0.10], [0.075 - t, 0.012],
  ];
  const m = makeRevolved('hollow_vase', prof, 24, { closedBottom: true, closedTop: true });
  const vol = signedVolume(m.positions, m.indices);
  const glb = buildGlb({ meshes: [m], nodes: [{ name: 'vase', mesh: 0 }] });

  const res = cracked(glb, { as: 'clay', pieces: 28, seed: 1 });
  const { pieceStats } = assertValidCracked(res, vol);

  // Curved thin shards must carry true mesh volume weight, NOT bounding-box volume weight (which is 2x-6x heavier!)
  let obbVolSum = 0, trueVolSum = 0, kgSum = 0;
  for (let i = 0; i < res.bits.pieces.length; i++) {
    const h = vec(res.bits.pieces[i].half, 3);
    obbVolSum += 8 * h[0] * h[1] * h[2];
    trueVolSum += pieceStats[i].volume;
    kgSum += res.bits.pieces[i].kg;
  }
  assert.ok(obbVolSum > trueVolSum * 1.4, 'fixture sanity: curved vase OBBs should exceed true wall volume');
  // Ratio kg / trueVol across pieces should stay constant (density), not track OBB volume
  const d0 = res.bits.pieces[0].kg / pieceStats[0].volume;
  for (let i = 1; i < res.bits.pieces.length; i++) {
    const di = res.bits.pieces[i].kg / pieceStats[i].volume;
    assert.ok(Math.abs(di - d0) / d0 < 0.05, `Piece ${i} density ${di.toFixed(1)} deviates from ${d0.toFixed(1)} (OBB weight leak?)`);
  }
  assert.ok(kgSum > 0.1 && kgSum < 20, `Hollow clay vase mass ${kgSum.toFixed(2)} kg looks off`);
});

test('2. UV seam and hard cap creases on closed vase: never falsely refused as not closed', () => {
  const prof = [[0.08, 0.0], [0.14, 0.10], [0.15, 0.22], [0.09, 0.34], [0.11, 0.40]];
  const m = makeRevolved('uv_seam_vase', prof, 24, { closedBottom: true, closedTop: true });
  const vol = signedVolume(m.positions, m.indices);
  const glb = buildGlb({ meshes: [m], nodes: [{ name: 'vase', mesh: 0 }] });

  const res = cracked(glb, { as: 'clay', pieces: 26, seed: 3 });
  assertValidCracked(res, vol);
});

test('3. Corner & edges exactly on x=0, y=0, z=0 planes: deterministic tie-break, zero open edges, exact volume', () => {
  // sub=2 places vertices and edges directly on x=0, y=0, z=0
  const m = makeBox('plane_on_vertex', 0, 0, 0, 1.0, 1.0, 1.0, { sub: 2 });
  const glb = buildGlb({ meshes: [m], nodes: [{ name: 'cube', mesh: 0 }] });

  for (const seed of [1, 2, 7]) {
    const res = cracked(glb, { as: 'stone', pieces: 24, seed });
    assertValidCracked(res, 1.0);
  }
});

test('4. Two closed shells in one .glb (nested + detached): cut cleanly without bridging empty space', () => {
  const outer = makeBox('outer', 0, 0.3, 0, 0.6, 0.6, 0.6);
  const inner = makeBox('inner', 0, 0.3, 0, 0.22, 0.22, 0.22);
  const side = makeBox('side', 0.48, 0.3, 0, 0.12, 0.12, 0.12);
  const vol = signedVolume(outer.positions, outer.indices)
            + signedVolume(inner.positions, inner.indices)
            + signedVolume(side.positions, side.indices);
  const glb = buildGlb({
    meshes: [outer, inner, side],
    nodes: [{ name: 'outer', mesh: 0 }, { name: 'inner', mesh: 1 }, { name: 'side', mesh: 2 }],
  });

  const res = cracked(glb, { as: 'stone', pieces: 24, seed: 1 });
  assertValidCracked(res, vol);
  // Detached side shell must not have any joint bridging across the 0.12 m air gap to the main box
  for (const j of res.bits.joints) {
    const pa = vec(res.bits.pieces[j.a].mid, 3), pb = vec(res.bits.pieces[j.b].mid, 3);
    const ha = vec(res.bits.pieces[j.a].half, 3), hb = vec(res.bits.pieces[j.b].half, 3);
    const gapX = Math.abs(pa[0] - pb[0]) - (ha[0] + hb[0]);
    assert.ok(gapX < 0.05, `Joint between ${j.a} and ${j.b} bridges empty space (gapX=${gapX.toFixed(3)} m)`);
  }
});

test('5. Open-bottom vase: refused without close (with what/fix), accepted and closed with close:true', () => {
  const prof = [[0.08, 0.0], [0.14, 0.12], [0.12, 0.28], [0.09, 0.36]];
  const mOpen = makeRevolved('open_bottom', prof, 20, { closedBottom: false, closedTop: true });
  const mClosed = makeRevolved('closed_ref', prof, 20, { closedBottom: true, closedTop: true });
  const volClosed = signedVolume(mClosed.positions, mClosed.indices);
  const glb = buildGlb({ meshes: [mOpen], nodes: [{ name: 'vase', mesh: 0 }] });

  const err = assertRefusedWithWhatAndFix(() => cracked(glb, { as: 'clay', pieces: 24, seed: 1, close: false }), 'open bottom without close');
  assert.match(`${err.what} ${err.fix}`, /20|open|close/i);

  const res = cracked(glb, { as: 'clay', pieces: 24, seed: 1, close: true });
  assertValidCracked(res, volClosed);
});

test('6. Non-planar curved side hole (two panels of a cone): refused with what/fix even when close:true', () => {
  const prof = [[0.08, 0.0], [0.14, 0.14], [0.11, 0.30]];
  const m = makeRevolved('curved_hole', prof, 16, { closedBottom: true, closedTop: true, skipSideTris: new Set([4, 5, 6, 7]) });
  const glb = buildGlb({ meshes: [m], nodes: [{ name: 'vase', mesh: 0 }] });

  const err = assertRefusedWithWhatAndFix(() => cracked(glb, { as: 'clay', pieces: 20, seed: 1, close: true }), 'non-planar curved side hole');
  assert.match(`${err.what} ${err.fix}`, /open|flat|hole/i);
});

test('7. Single-sided glass sheet: refused without thick; with thick:0.005 builds 24 mirrored pane sets with proper +1 volumes & frame held flags', () => {
  const b = makeBuilder();
  const a = b.addV([-0.5, 0.0, 0.0], [0, 0, 1], [0, 0]);
  const c = b.addV([0.5, 0.0, 0.0], [0, 0, 1], [1, 0]);
  const d = b.addV([0.5, 1.2, 0.0], [0, 0, 1], [1, 1]);
  const e = b.addV([-0.5, 1.2, 0.0], [0, 0, 1], [0, 1]);
  b.quad(a, c, d, e);
  const m = b.finish('pane', 0);
  const glb = buildGlb({
    meshes: [m],
    nodes: [{ name: 'pane', mesh: 0 }],
    materials: [{ name: 'glass', alphaMode: 'BLEND', pbrMetallicRoughness: { baseColorFactor: [0.85, 0.93, 0.98, 0.25], roughnessFactor: 0.08, metallicFactor: 0 } }],
  });

  assertRefusedWithWhatAndFix(() => cracked(glb, { as: 'glass', pieces: 24, seed: 1 }), 'zero-thickness glass sheet without thick');

  const res = cracked(glb, { as: 'glass', pieces: 24, seed: 1, thick: 0.005 });
  assertValidCracked(res, 1.0 * 1.2 * 0.005, { expectSets: 24 });

  // Every one of the 24 sets must have some frame-held pieces AND some inner free pieces, and distinct centres covering all 4 quadrants
  let qPP = 0, qPM = 0, qMP = 0, qMM = 0;
  for (const s of res.bits.sets) {
    const at = vec(s.at, 3);
    if (at[0] >= 0 && at[1] >= 0.6) qPP++;
    if (at[0] >= 0 && at[1] < 0.6) qPM++;
    if (at[0] < 0 && at[1] >= 0.6) qMP++;
    if (at[0] < 0 && at[1] < 0.6) qMM++;
    let heldCount = 0, freeCount = 0;
    for (let i = s.pieces[0]; i < s.pieces[1]; i++) {
      if (res.bits.pieces[i].held) heldCount++;
      else freeCount++;
    }
    assert.ok(heldCount > 0 && freeCount > 0, `Pane set at (${at.map((v) => v.toFixed(2))}) must have both held (${heldCount}) and free (${freeCount}) shards`);
  }
  assert.ok(qPP > 0 && qPM > 0 && qMP > 0 && qMM > 0, '24 mirrored pane centres must span all four quadrants');

  // No crack runs by a ruler: the middle of its line leaves the straight way from end to end. And near the blow its line is wider than far from it
  const { json, bin } = parseGlb(res.glb), set = res.bits.sets[0], centre = vec(set.at, 3), wide = { near: [], far: [] };
  let long = 0, bent = 0;
  for (let k = set.joints[0]; k < set.joints[1]; k++) {
    const node = json.nodes.find((n) => n.name === `crack.${k}`), prim = json.meshes[node.mesh].primitives[0], at = readAccessor(json, bin, prim.attributes.POSITION), turned = readAccessor(json, bin, prim.attributes.NORMAL);
    const spots = [], sides = [];
    for (let i = 0; i < at.length / 3; i++) (Math.abs(turned[i * 3 + 2]) > 0.999 ? spots : sides).push([at[i * 3], at[i * 3 + 1]]);
    let ends = [spots[0], spots[0]], most = 0;
    for (const p of spots) for (const q of spots) { const l = Math.hypot(p[0] - q[0], p[1] - q[1]); if (l > most) { most = l; ends = [p, q]; } }
    const off = Math.max(...spots.map((p) => Math.abs((p[0] - ends[0][0]) * (ends[1][1] - ends[0][1]) - (p[1] - ends[0][1]) * (ends[1][0] - ends[0][0])) / most));
    if (most > 0.25) { long++; if (off > 0.003) bent++; }
    const way = Math.hypot(...[0, 1].map((e) => spots.reduce((a, p) => a + p[e], 0) / spots.length - centre[e]));
    (way < 0.2 ? wide.near : way > 0.5 ? wide.far : []).push(...sides.map((p) => Math.min(...spots.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])))));
  }
  const mean = (l) => l.reduce((a, x) => a + x, 0) / l.length;
  assert.ok(long > 3 && bent > long * 0.7, `only ${bent} of ${long} long cracks bend`);
  assert.ok(wide.near.length > 0 && wide.far.length > 0 && mean(wide.near) > 1.2 * mean(wide.far), `cracks are ${(mean(wide.near) * 1000).toFixed(2)} mm wide near the blow and ${(mean(wide.far) * 1000).toFixed(2)} mm far from it`);
});

test('7b. Shards with bent outlines: no triangle is turned over, no outline crosses itself, and each weighs what its real area does', () => {
  // the long panes are those in which one wave as strong as in a square one bent two narrow shards across themselves
  for (const [wide, high, thick, seeds] of [[1, 1.2, 0.005, [1, 2]], [2.4, 1, 0.008, [1, 5, 9]], [0.3, 1.5, 0.004, [1, 6]]]) for (const seed of seeds) {
    const res = cracked(buildGlb({ meshes: [makeBox('pane', 0, 0, 0, wide, high, thick)], nodes: [{ name: 'pane', mesh: 0 }] }), { as: 'glass', seed }), { json, bin } = parseGlb(res.glb), where = `${wide} x ${high} m, seed ${seed}`;
    let sharp = 0;
    res.bits.pieces.forEach((piece, i) => {
      if (!piece.rim) return;
      const rim = piece.rim, n = rim.length, turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), real = rim.reduce((a, p, k) => a + p[0] * rim[(k + 1) % n][1] - p[1] * rim[(k + 1) % n][0], 0) / 2;
      assert.ok(real > 0, `${where}: the outline of shard ${i} runs the wrong way round`);
      for (let a = 0; a < n; a++) for (let b = a + 2; b < n; b++) {
        if (a === 0 && b === n - 1) continue;
        const [p, q, s, t] = [rim[a], rim[a + 1], rim[b], rim[(b + 1) % n]], [x, y, z, w] = [turn(p, q, s), turn(p, q, t), turn(s, t, p), turn(s, t, q)];
        assert.ok(!(Math.min(...[x, y, z, w].map(Math.abs)) > 1e-10 && x * y < 0 && z * w < 0), `${where}: the outline of shard ${i} crosses itself`);
      }
      if (rim.some((p, k) => turn(rim.at(k - 1), p, rim[(k + 1) % n]) < -1e-5)) sharp++;
      // its front: as large as its outline, and nowhere the wrong way. A triangle that is turned over counts as minus, so the sum alone would not tell
      let front = 0, over = 0;
      for (const prim of json.meshes[json.nodes.find((x) => x.name === `bit.${i}`).mesh].primitives) {
        const at = readAccessor(json, bin, prim.attributes.POSITION), turned = readAccessor(json, bin, prim.attributes.NORMAL), list = readAccessor(json, bin, prim.indices);
        for (let k = 0; k < list.length; k += 3) { const v = [0, 1, 2].map((e) => list[k + e]); if (!v.every((e) => turned[e * 3 + 2] > 0.99)) continue; const area = turn(...v.map((e) => [at[e * 3], at[e * 3 + 1]])) / 2; front += area; if (area < -1e-9) over++; }
      }
      assert.equal(over, 0, `${where}: ${over} triangles of shard ${i} are turned over`);
      assert.ok(Math.abs(front - real) < real * 0.01 + 1e-7, `${where}: the front of shard ${i} has ${front} m2, its outline ${real}`);
      assert.ok(Math.abs(piece.kg / (real * thick * 2500) - 1) < 0.01, `${where}: shard ${i} weighs ${piece.kg} kg, and its glass ${real * thick * 2500}`);
    });
    assert.ok(sharp > 20, `${where}: only ${sharp} shards bend inwards, so this asked nothing`);
  }
});

test('7c. A crack in a pane is broader near the blow, and far from it as broad as ever: finer, it would break up into dashes', () => {
  const { json, bin } = parseGlb(cracked(buildGlb({ meshes: [makeBox('pane', 0, 0, 0, 1, 1.2, 0.005)], nodes: [{ name: 'pane', mesh: 0 }] }), { as: 'glass', seed: 1 }).glb), of = json.materials.findIndex((m) => m.name === 'crack'), all = [];
  for (const mesh of json.meshes) for (const part of mesh.primitives) if (part.material === of) {
    const at = readAccessor(json, bin, part.attributes.POSITION), order = readAccessor(json, bin, part.indices), p = (i) => [at[3 * i], at[3 * i + 1], at[3 * i + 2]];
    // the height of each triangle above its longest side: the breadth of one half of the line there
    for (let i = 0; i < order.length; i += 3) { const [a, b, c] = [p(order[i]), p(order[i + 1]), p(order[i + 2])], d = (x, y) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]), sides = [d(a, b), d(b, c), d(c, a)], long = Math.max(...sides), half = sides.reduce((x, y) => x + y) / 2, area = Math.sqrt(Math.max(0, sides.reduce((x, y) => x * (half - y), half))); if (long > 0.02) all.push(2 * area / long); }
  }
  assert.ok(all.length > 500, `${all.length}`);
  const least = [...all].sort((x, y) => x - y)[Math.floor(all.length * 0.02)];
  assert.ok(least > 0.9 * 0.25 * 0.0042 / 2, `half a line is only ${(least * 1000).toFixed(2)} mm broad`);
});

test('8. Node with non-uniform scale and a mirrored negative-scale node: transforms baked, positive volumes', () => {
  const m = makeBox('unit', 0, 0, 0, 0.4, 0.4, 0.4);
  const halfAng = (37 * Math.PI / 180) / 2;
  const vol = (0.4 * 1.5) * (0.4 * 0.8) * (0.4 * 1.2); // 0.09216

  // 8a: positive non-uniform scale + parent TRS
  const glbScaled = buildGlb({
    meshes: [m],
    nodes: [
      { name: 'root', translation: [0.3, 0.5, -0.2], rotation: [0, Math.sin(halfAng), 0, Math.cos(halfAng)], children: [1] },
      { name: 'scaled', scale: [1.5, 0.8, 1.2], mesh: 0 },
    ],
  });
  const resScaled = cracked(glbScaled, { as: 'stone', pieces: 20, seed: 2 });
  assertValidCracked(resScaled, vol);

  // 8b: mirrored negative-scale node [-1.5, 0.8, 1.2]
  const glbMirrored = buildGlb({
    meshes: [m],
    nodes: [
      { name: 'root', translation: [0.3, 0.5, -0.2], rotation: [0, Math.sin(halfAng), 0, Math.cos(halfAng)], children: [1] },
      { name: 'mirrored', scale: [-1.5, 0.8, 1.2], mesh: 0 },
    ],
  });
  const resMirrored = cracked(glbMirrored, { as: 'stone', pieces: 20, seed: 2 });
  assertValidCracked(resMirrored, vol);
});

test('9. Wood door with grain axis (y and x): elongated splinters along grain and bit-identical determinism', () => {
  const door = makeBox('door', 0, 1.0, 0, 0.8, 2.0, 0.045);
  const glb = buildGlb({
    meshes: [door],
    nodes: [{ name: 'door', mesh: 0 }],
    materials: [{ name: 'wood', pbrMetallicRoughness: { baseColorFactor: [0.46, 0.31, 0.18, 1], roughnessFactor: 0.72, metallicFactor: 0 } }],
  });

  const a = cracked(glb, { as: 'wood', pieces: 28, grain: 'y', seed: 1 });
  const b = cracked(glb, { as: 'wood', pieces: 28, grain: 'y', seed: 1 });
  assertValidCracked(a, 0.8 * 2.0 * 0.045);

  // Average piece height (along grain y) must clearly exceed average piece width (across grain x)
  let sumX = 0, sumY = 0;
  for (const p of a.bits.pieces) {
    const h = vec(p.half, 3);
    sumX += h[0]; sumY += h[1];
  }
  assert.ok(sumY / sumX > 2.0, `Wood grain:y splinters not elongated along y (mean y/x = ${(sumY / sumX).toFixed(2)})`);

  // It breaks right through: next to nothing of the break looks out of its front or back, as if it were two thin doors
  const inDepth = a.bits.joints.reduce((s, j) => s + (Math.abs(vec(j.normal, 3)[2]) > 0.7 ? j.area : 0), 0), broken = a.bits.joints.reduce((s, j) => s + j.area, 0);
  assert.ok(inDepth < 0.02 * broken, `${(100 * inDepth / broken).toFixed(1)} % of the break splits the door in its depth`);

  // Determinism: identical GLB bytes and identical bits metadata
  assert.ok(a.glb.equals(b.glb), 'cracked() GLB output is not deterministic');
  assert.deepEqual(a.bits, b.bits, 'cracked() bits output is not deterministic');

  // Horizontal beam with grain:x must elongate along x
  const beam = makeBox('beam', 0, 0.2, 0, 2.0, 0.25, 0.12);
  const glbBeam = buildGlb({ meshes: [beam], nodes: [{ name: 'beam', mesh: 0 }] });
  const rx = cracked(glbBeam, { as: 'wood', pieces: 24, grain: 'x', seed: 1 });
  assertValidCracked(rx, 2.0 * 0.25 * 0.12);
  let bx = 0, by = 0;
  for (const p of rx.bits.pieces) { const h = vec(p.half, 3); bx += h[0]; by += h[1]; }
  assert.ok(bx / by > 2.0, `Wood grain:x splinters not elongated along x (mean x/y = ${(bx / by).toFixed(2)})`);
});

test('10. A thing of many solids that falls into too many pieces is refused, and told how to go on', () => {
  const meshes = [], nodes = [];
  for (let i = 0; i < 70; i++) { meshes.push(makeBox(`stone${i}`, i * 0.3, 0, 0, 0.2, 0.2, 0.2)); nodes.push({ name: `stone${i}`, mesh: i }); }
  const err = assertRefusedWithWhatAndFix(() => cracked(buildGlb({ meshes, nodes }), { as: 'stone', pieces: 22, seed: 1 }), 'seventy stones in one file');
  assert.match(err.fix, /--pieces|several things/);
});

test('11. orc check finds a model and rules that are from two runs, and a model that is gone', (c) => {
  const game = fs.mkdtempSync(path.join(os.tmpdir(), 'crack-'));
  c.after(() => fs.rmSync(game, { recursive: true, force: true }));
  for (const d of ['game', 'assets']) fs.mkdirSync(path.join(game, d));
  const box = buildGlb({ meshes: [makeBox('box', 0, 0, 0, 0.4, 0.4, 0.4)], nodes: [{ name: 'box', mesh: 0 }] }), one = cracked(box, { as: 'stone', pieces: 8, seed: 1 }), two = cracked(box, { as: 'stone', pieces: 8, seed: 2 });
  const rules = path.join(game, 'game/box_bits.blood'), model = path.join(game, 'assets/box_bits.glb');
  fs.writeFileSync(rules, rulesOf('box', one.bits, one.glb));
  fs.writeFileSync(model, one.glb);
  assert.deepEqual(strays(game), []);
  fs.writeFileSync(model, two.glb);
  assert.match(strays(game)[0].what, /same run/);
  fs.rmSync(model);
  assert.match(strays(game)[0].what, /isn't there/);
  // the model it was made from has changed since
  fs.writeFileSync(model, one.glb);
  const source = path.join(game, 'assets/box.glb');
  fs.writeFileSync(source, box);
  fs.writeFileSync(rules, rulesOf('box', one.bits, one.glb, box));
  assert.deepEqual(strays(game), []);
  fs.writeFileSync(source, two.glb);
  assert.match(strays(game)[0].what, /changed after/);
  // a file that somebody wrote is none of ours
  fs.writeFileSync(rules, 'namespace game\n');
  assert.deepEqual(strays(game), []);
});

test('12. A blow lands near where it was meant, also in the corners of a pane', () => {
  const pane = buildGlb({ meshes: [makeBox('pane', 0, 0, 0, 1.0, 1.2, 0.005)], nodes: [{ name: 'pane', mesh: 0 }] });
  for (const seed of [1, 2, 3, 4]) {
    const { bits } = cracked(pane, { as: 'glass', seed }), mid = [0, 1].map((k) => (bits.lo[k] + bits.hi[k]) / 2);
    let worst = 0;
    for (let i = 0; i <= 40; i++) for (let j = 0; j <= 48; j++) { const x = i / 40 - 0.5, y = (j / 48 - 0.5) * 1.2; worst = Math.max(worst, Math.min(...bits.sets.map((s) => Math.hypot(s.at[0] - mid[0] - x, s.at[1] - mid[1] - y)))); }
    assert.ok(worst < 0.165, `seed ${seed}: a blow may land ${(worst * 100).toFixed(1)} cm away`);
  }
});

test('13. A model just below the limit of triangles, every corner its own, is cut and not too much for one call', () => {
  const A = 170, B = 171, positions = [], normals = [], indices = [];
  const place = (i, j) => { const u = i / A * 2 * Math.PI, v = j / B * Math.PI; return j === 0 ? [0, 0.3, 0] : j === B ? [0, -0.3, 0] : [Math.sin(v) * Math.cos(u) * 0.3, Math.cos(v) * 0.3, Math.sin(v) * Math.sin(u) * 0.3]; };
  // no two corners have the same normal, so none can be shared
  const corner = (p) => { const l = Math.hypot(...p), e = indices.length * 1e-6; indices.push(indices.length); positions.push(...p); normals.push(p[0] / l + e, p[1] / l, p[2] / l); };
  for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) {
    const [p, q, r, s] = [place(i, j), place((i + 1) % A, j), place((i + 1) % A, j + 1), place(i, j + 1)];
    if (j > 0) for (const c of [p, q, r]) corner(c);
    if (j < B - 1) for (const c of [p, r, s]) corner(c);
  }
  const ball = buildGlb({ meshes: [{ name: 'ball', positions: new Float32Array(positions), normals: new Float32Array(normals), uvs: new Float32Array(indices.length * 2), indices: new Uint32Array(indices) }], nodes: [{ name: 'ball', mesh: 0 }] });
  assert.ok(indices.length > 170000 && indices.length / 3 < 60000);
  assert.equal(cracked(ball, { as: 'stone', pieces: 2 }).bits.pieces.length >= 2, true);
});

test('14. The corners that a piece lies on are real ones, and none of it is left out by more than a little', () => {
  const ball = []; for (let i = 0; i < 900; i++) { const y = 1 - (i + 0.5) / 450, r = Math.sqrt(1 - y * y), a = i * 2.4; if (Math.cos(a) * r > 0.4) ball.push([Math.cos(a) * r * 0.3, y * 0.3, Math.sin(a) * r * 0.3]); }
  const kept = cornersOf(ball), high = (l, d) => Math.max(...l.map((p) => p[0] * d[0] + p[1] * d[1] + p[2] * d[2]));
  assert.equal(kept.length, 32);
  for (const p of kept) assert.ok(ball.includes(p));
  // a ball of 60 cm is the worst there is: nowhere flat
  const gaps = Array.from({ length: 400 }, (_, i) => { const y = 1 - (i + 0.5) / 200, r = Math.sqrt(1 - y * y), d = [Math.cos(i) * r, y, Math.sin(i) * r]; return high(ball, d) - high(kept, d); });
  assert.ok(Math.max(...gaps) < 0.016, `${Math.max(...gaps)}`);
  assert.ok(gaps.reduce((a, b) => a + b) / gaps.length < 0.003);
  // and they stand in the rules, 32 for each piece; of a flat pane it is the outline of each shard
  const made = cracked(buildGlb({ meshes: [makeBox('box', 0, 0, 0, 0.4, 0.4, 0.4)], nodes: [{ name: 'box', mesh: 0 }] }), { as: 'stone', pieces: 8 }), text = rulesOf('box', made.bits, made.glb);
  assert.match(text, new RegExp(`BOX_CORNERS: \\[f32; ${made.bits.pieces.length * 96}\\]`));
  const pane = cracked(buildGlb({ meshes: [makeBox('pane', 0, 0, 0, 1.0, 1.2, 0.005)], nodes: [{ name: 'pane', mesh: 0 }] }), { as: 'glass' });
  const rules = rulesOf('pane', pane.bits, pane.glb), row = /PANE_CORNERS: \[f32; (\d+)\] = \[\n([^\]]*)\n\]/.exec(rules), numbers = row[2].split(',').map((x) => x.trim()).filter(Boolean).map(Number);
  assert.match(rules, /bits_of\(3, \.Glass,.* PANE_SETS, PANE_CORNERS\)/);
  assert.equal(numbers.length, Number(row[1]));
  // one for each shard of every fourth pattern, for the others are its mirrors; together they are the pane six times over
  let at = 0, many = 0, area = 0;
  while (at < numbers.length) { const n = numbers[at], p = Array.from({ length: n }, (_, i) => numbers.slice(at + 1 + i * 2, at + 3 + i * 2)); for (let i = 0; i < n; i++) { const [a, b] = [p[i], p[(i + 1) % n]]; area += (a[0] * b[1] - a[1] * b[0]) / 2; } at += 1 + 2 * n; many++; }
  assert.equal(many * 4, pane.bits.pieces.length);
  assert.ok(Math.abs(area - 6 * 1.2) < 0.01, `${area}`);
});

test('14b. A great sheet of a pane has cracks across it that open only where it lands, and no part of it is a big one', () => {
  // 2 and 6 are the heaviest when only the straight outline is measured and not the bent one
  for (const seed of [1, 2, 3, 6]) {
    const { bits } = cracked(buildGlb({ meshes: [makeBox('pane', 0, 0, 0, 1.0, 1.2, 0.005)], nodes: [{ name: 'pane', mesh: 0 }] }), { as: 'glass', seed }), later = bits.joints.filter((j) => j.later);
    assert.ok(Math.max(...bits.pieces.map((p) => p.kg)) < 1.0, 'a shard of a kilo lies there like a tabletop');
    assert.ok(later.length > 24 && later.length < bits.joints.length / 3, `${later.length} of ${bits.joints.length}`);
    for (const s of bits.sets) assert.ok(s.pieces[1] - s.pieces[0] <= 80);
    // in the rules they have their width below nothing
    const rows = /PANE_JOINTS: \[f32; \d+\] = \[\n([^\]]*)\n\]/.exec(rulesOf('pane', bits, Buffer.alloc(8)))[1].split('\n').map((l) => l.split(',').map(Number));
    assert.equal(rows.filter((x) => x[8] < 0).length, later.length);
  }
});

/** A block of stone with a groove across its top, a third deep: two walls that face each other. `way` says how far to the side everything lies at a place along the groove. */
function grooved({ half, way, steps, levels }) {
  const [w, h, d, deep] = [0.4, 0.4, 0.3, 0.14], at = [], idx = [], ys = Array.from({ length: levels + 1 }, (_, k) => h - deep + deep * k / levels), down = [...ys].reverse();
  const out = [[-w, 0], [-half, 0], [half, 0], [w, 0], ...ys.map((y) => [w, y]), ...down.map((y) => [half, y]), ...ys.map((y) => [-half, y]), ...down.map((y) => [-w, y])];
  const quad = (p) => { const n = at.length / 3; for (const [x, y, z] of p) at.push(x + way(z), y, z); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  for (let i = 0; i < out.length; i++) { const [a, b] = [out[i], out[(i + 1) % out.length]]; for (let k = 0; k < steps; k++) { const [z, y] = [-d + 2 * d * k / steps, -d + 2 * d * (k + 1) / steps]; quad([[a[0], a[1], z], [a[0], a[1], y], [b[0], b[1], y], [b[0], b[1], z]].reverse()); } }
  const ends = [[-w, -half], [-half, half], [half, w]].map(([a, b]) => [[a, 0], [b, 0], [b, h - deep], [a, h - deep]]);
  for (let k = 0; k < levels; k++) for (const [a, b] of [[-w, -half], [half, w]]) ends.push([[a, ys[k]], [b, ys[k]], [b, ys[k + 1]], [a, ys[k + 1]]]);
  for (const q of ends) { quad(q.map(([x, y]) => [x, y, d])); quad(q.map(([x, y]) => [x, y, -d]).reverse()); }
  const normals = new Float32Array(at.length); for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  const glb = (places = at) => buildGlb({ meshes: [{ name: 'rock', positions: new Float32Array(places), normals, uvs: new Float32Array(at.length / 3 * 2), indices: new Uint32Array(idx) }], nodes: [{ name: 'rock', mesh: 0 }] });
  return { at, h, deep, glb };
}

test('14c. A stone with an old crack in it splits along that crack, and one without is cut as before', () => {
  // its walls lie 2 cm apart, askew to the sides of the block
  const { at, h, deep, glb } = grooved({ half: 0.01, way: (z) => 0.15 * z, steps: 12, levels: 1 });
  const torn = (bits) => { let across = 0; for (const p of bits.pieces) { const sides = p.corners.map((c) => c[0] - 0.15 * c[2]); if (Math.min(...sides) < -0.05 && Math.max(...sides) > 0.05) across++; } return across; };
  for (const seed of [1, 2, 3]) {
    const { bits } = cracked(glb(at), { as: 'stone', pieces: 16, seed });
    assert.equal(torn(bits), 0, `seed ${seed}: a piece reaches over the old crack`);
    assert.ok(bits.pieces.length >= 8);
  }
  // the same block with its groove filled nearly to the top: a notch is no crack
  const filled = at.map((y, i) => (i % 3 === 1 && Math.abs(y - (h - deep)) < 1e-9 ? h - 0.01 : y));
  assert.ok(torn(cracked(glb(filled), { as: 'stone', pieces: 16, seed: 1 }).bits) > 0);
});

test('14d. Where an old crack is narrow and winds, the cut stays in it: each time it came out it would leave a tooth on the rim', () => {
  const half = 0.005, way = (z) => 0.15 * z + 0.02 * Math.sin(14 * z), { h, deep, glb } = grooved({ half, way, steps: 60, levels: 14 });
  for (const seed of [1, 2, 3]) {
    const { json, bin } = parseGlb(cracked(glb(), { as: 'stone', pieces: 12, seed }).glb); let out = 0;
    for (const node of json.nodes) if (/^bit\./.test(node.name)) for (const part of json.meshes[node.mesh].primitives) {
      if (json.materials[part.material].name !== 'broken stone') continue;
      const at = readAccessor(json, bin, part.attributes.POSITION), order = readAccessor(json, bin, part.indices), off = node.translation ?? [0, 0, 0], corner = (i) => [0, 1, 2].map((k) => at[3 * i + k] + off[k]);
      let side = 0; for (let i = 0; i < at.length / 3; i++) { const [x, , z] = corner(i); side += x - way(z); }
      for (let i = 0; i < order.length; i += 3) {
        const [a, b, c] = [corner(order[i]), corner(order[i + 1]), corner(order[i + 2])], u = b.map((x, k) => x - a[k]), v = c.map((x, k) => x - a[k]), twice = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]), mid = a.map((x, k) => (x + b[k] + c[k]) / 3);
        // stone from beyond the crack, higher than its bottom
        if (mid[1] > h - deep + 0.01 && (mid[0] - way(mid[2])) * Math.sign(side) < -half) out += twice / 2;
      }
    }
    assert.ok(out < 0.02 * 0.6 * deep, `seed ${seed}: ${(out * 1e4).toFixed(1)} cm2 of broken face beyond the crack`);
  }
});

test('15. Pieces that still sit together leave no pinhole: their outside is closed to the last digit, and so is every broken face', () => {
  const vase = makeRevolved('vase', [[0.075, 0], [0.135, 0.1], [0.145, 0.22], [0.085, 0.32], [0.079, 0.32], [0.139, 0.22], [0.129, 0.1], [0.069, 0.012]], 24);
  const things = [['stone', makeBox('rock', 0, 0, 0, 0.6, 0.5, 0.7, { sub: 6 })], ['wood', makeBox('door', 0, 1, 0, 0.9, 2, 0.05, { sub: 6 })], ['clay', vase]];
  for (const [as, mesh] of things) {
    const { glb, bits } = cracked(buildGlb({ meshes: [mesh], nodes: [{ name: 'thing', mesh: 0 }] }), { as, pieces: 18 }), { json, bin } = parseGlb(glb);
    for (const broken of [false, true]) {
      const along = new Map(); let seen = 0;
      for (const node of json.nodes) if (/^bit\./.test(node.name)) for (const part of json.meshes[node.mesh].primitives) {
        if ((part.material >= json.materials.length - 3) !== broken) continue;
        const at = readAccessor(json, bin, part.attributes.POSITION), order = readAccessor(json, bin, part.indices), corner = (i) => `${at[3 * i]},${at[3 * i + 1]},${at[3 * i + 2]}`;
        for (let i = 0; i < order.length; i += 3) for (let k = 0; k < 3; k++) { const a = corner(order[i + k]), b = corner(order[i + (k + 1) % 3]); if (a === b) continue; seen++; const key = a < b ? `${a}|${b}` : `${b}|${a}`; along.set(key, (along.get(key) ?? 0) + (a < b ? 1 : -1)); }
      }
      assert.ok(seen > 100);
      const open = [...along.values()].filter((n) => n !== 0).length;
      assert.equal(open, 0, `${as}, ${broken ? 'broken faces' : 'outside'}: ${open} edges of ${bits.pieces.length} pieces have no partner`);
    }
  }
});

test('16. A whole thing shows none of its broken faces: nothing of raw wood in the paint before anybody has hit it', () => {
  for (const [as, mesh] of [['wood', makeBox('door', 0, 1, 0, 0.9, 2, 0.05, { sub: 6 })], ['stone', makeBox('rock', 0, 0, 0, 0.6, 0.5, 0.7, { sub: 6 })]]) {
    const { json, bin } = parseGlb(cracked(buildGlb({ meshes: [mesh], nodes: [{ name: 'thing', mesh: 0 }] }), { as, pieces: 24 }).glb), step = 0.002;
    for (const side of [1, -1]) {
      // looked at straight from the front and from behind, a place every 2 mm: what is nearest there, of the outside and of the broken faces
      const near = [new Map(), new Map()];
      for (const node of json.nodes) if (/^bit\./.test(node.name)) for (const part of json.meshes[node.mesh].primitives) {
        const at = readAccessor(json, bin, part.attributes.POSITION), order = readAccessor(json, bin, part.indices), seen = near[part.material >= json.materials.length - 3 ? 1 : 0];
        for (let i = 0; i < order.length; i += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => [at[3 * order[i + k]] / step, at[3 * order[i + k] + 1] / step, at[3 * order[i + k] + 2] * side]), whole = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
          if (whole * side <= 1e-9) continue;
          for (let y = Math.ceil(Math.min(a[1], b[1], c[1])); y <= Math.max(a[1], b[1], c[1]); y++) for (let x = Math.ceil(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) {
            const share = (p, q) => ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / whole, [u, v, w] = [share(b, c), share(c, a), share(a, b)];
            if (u < 0 || v < 0 || w < 0) continue;
            const key = x * 10000 + y; seen.set(key, Math.max(seen.get(key) ?? -Infinity, u * a[2] + v * b[2] + w * c[2]));
          }
        }
      }
      assert.ok(near[0].size > 50000);
      const through = [...near[1]].filter(([key, z]) => z > (near[0].get(key) ?? -Infinity) - 1e-7).length;
      assert.ok(through <= 12, `${as}, ${side > 0 ? 'front' : 'back'}: broken faces show at ${through} of ${near[0].size} places`);
    }
  }
});

test('17. No thin triangle stands across a broken face, or single pixels along every rim would be lit from anywhere', () => {
  for (const [as, sub] of [['stone', 6], ['stone', 1], ['wood', 6], ['wood', 1]]) {
    const size = as === 'wood' ? [0.9, 2, 0.05] : [0.6, 0.5, 0.7], { json, bin } = parseGlb(cracked(buildGlb({ meshes: [makeBox('thing', 0, 0, 0, ...size, { sub })], nodes: [{ name: 'thing', mesh: 0 }] }), { as, pieces: 22 }).glb);
    let across = 0, outside = 0;
    for (const node of json.nodes) if (/^bit\./.test(node.name)) for (const part of json.meshes[node.mesh].primitives) {
      const at = readAccessor(json, bin, part.attributes.POSITION), ways = readAccessor(json, bin, part.attributes.NORMAL), order = readAccessor(json, bin, part.indices), three = (l, i) => [l[3 * i], l[3 * i + 1], l[3 * i + 2]];
      for (let i = 0; i < at.length; i++) outside = Math.max(outside, Math.abs(at[i]) - size[i % 3] / 2);
      if (part.material < json.materials.length - 3) continue;
      for (let i = 0; i < order.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => three(at, order[i + k])), way = [0, 1, 2].map((k) => three(ways, order[i])[k] + three(ways, order[i + 1])[k] + three(ways, order[i + 2])[k]), [u, v] = [b.map((x, k) => x - a[k]), c.map((x, k) => x - a[k])];
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], long = Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(...c.map((x, k) => x - b[k])));
        if (Math.hypot(...n) / long > 1e-5 && (n[0] * way[0] + n[1] * way[1] + n[2] * way[2]) / Math.hypot(...n) / Math.hypot(...way) < 0.5) across += long;
      }
    }
    assert.ok(across < 0.5, `${as}, ${sub}: ${across.toFixed(2)} metres of thin triangles stand across their face`);
    assert.ok(outside < 1e-4, `${as}, ${sub}: a corner lies ${(outside * 1000).toFixed(2)} mm outside of the thing`);
  }
});

test('18. Broken stone and split wood are rough inside, and the two sides of a crack still fit', () => {
  for (const [as, size, least] of [['stone', [0.6, 0.5, 0.7], 9], ['wood', [0.9, 2, 0.05], 3]]) {
    const { json, bin } = parseGlb(cracked(buildGlb({ meshes: [makeBox('thing', 0, 0, 0, ...size, { sub: 6 })], nodes: [{ name: 'thing', mesh: 0 }] }), { as, pieces: 22 }).glb), inside = json.materials.findIndex((m) => m.name === KINDS[as].inside.name);
    assert.ok(inside >= 0);
    const corners = new Map();
    let bend = 0, all = 0;
    for (const node of json.nodes) if (/^bit\./.test(node.name)) for (const part of json.meshes[node.mesh].primitives) {
      if (part.material !== inside) continue;
      const at = readAccessor(json, bin, part.attributes.POSITION), order = readAccessor(json, bin, part.indices), place = (i) => [0, 1, 2].map((k) => at[3 * i + k] + (node.translation?.[k] ?? 0)), over = new Map(), flats = [];
      for (let i = 0; i < order.length; i += 3) {
        const p = [0, 1, 2].map((k) => place(order[i + k])), [u, v] = [1, 2].map((k) => p[k].map((x, e) => x - p[0][e])), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], long = Math.hypot(...n), names = p.map((q) => q.map((x) => Math.round(x * 1e5)).join());
        flats.push([n.map((x) => x / (long || 1)), long]);
        for (const q of names) { if (!corners.has(q)) corners.set(q, new Set()); corners.get(q).add(node.name); }
        for (let k = 0; k < 3; k++) { const e = [names[k], names[(k + 1) % 3]].sort().join(' '); const was = over.get(e); if (was === undefined) over.set(e, flats.length - 1); else { const [a, b] = [flats[was], flats.at(-1)], w = Math.min(a[1], b[1]), c = a[0].reduce((s, x, q) => s + x * b[0][q], 0); bend += w * Math.acos(Math.min(1, Math.max(-1, c))) * 180 / Math.PI; all += w; } }
      }
    }
    assert.ok(bend / all > least, `${as}: from one bit of a broken face to the next it bends by ${(bend / all).toFixed(1)} degrees only`);
    const alone = [...corners.values()].filter((s) => s.size < 2).length;
    assert.ok(alone <= corners.size * 0.01, `${as}: ${alone} of ${corners.size} corners of broken faces have none on the other side`);
  }
});

test('19. A shard is glass all round, and so is the line along its edge: what is solid there is darkened in part by its own shadow or by the glass, and flickers in flight', () => {
  const thick = 0.006, { json, bin } = parseGlb(cracked(buildGlb({ meshes: [makeBox('pane', 0, 0, 0, 0.9, 1.1, thick)], nodes: [{ name: 'pane', mesh: 0 }] }), { as: 'glass' }).glb);
  const named = (i) => json.materials[i].name, shards = json.meshes.filter((m) => m.primitives.every((p) => named(p.material) !== 'crack'));
  assert.ok(shards.length > 40, `${shards.length} shards`);
  assert.equal(json.materials.find((m) => m.name === 'crack').alphaMode, 'BLEND');
  let sides = 0;
  for (const { primitives } of shards) {
    assert.deepEqual(primitives.map((p) => named(p.material)).filter((n) => n === 'glass edge'), []);
    for (const part of primitives) { const ways = readAccessor(json, bin, part.attributes.NORMAL); for (let i = 0; i < ways.length; i += 3) if (Math.abs(ways[i + 2]) < 0.1) sides++; }
  }
  // they are still there: two triangles for each side of each shard, and no shard has less than three
  assert.ok(sides >= shards.length * 3 * 4, `${sides} corners of broken sides at ${shards.length} shards`);
});

test('20. Cut anew, a thing keeps the numbers of its earlier cuts to the last digit, each once, and the same cut again adds none', () => {
  const box = buildGlb({ meshes: [makeBox('box', 0, 0, 0, 0.4, 0.4, 0.4)], nodes: [{ name: 'box', mesh: 0 }] }), [one, two, three] = [1, 2, 3].map((seed) => cracked(box, { as: 'stone', pieces: 8, seed }));
  const a = rulesOf('box', one.bits, one.glb), again = rulesOf('box', one.bits, one.glb, null, cutsIn(a, 'box'));
  assert.equal(again, a);
  assert.doesNotMatch(a, /before/);
  const b = rulesOf('box', two.bits, two.glb, null, cutsIn(a, 'box')), c = rulesOf('box', three.bits, three.glb, null, cutsIn(b, 'box'));
  assert.equal(cutsIn(c, 'box').length, 3);
  assert.deepEqual(cutsIn(c, 'box').slice(0, 2), [cutsIn(a, 'box')[0], cutsIn(b, 'box')[1]]);
  assert.match(c, /\.before\(BOX_WAS1_PIECES, BOX_WAS1_JOINTS, BOX_WAS1_SETS\)\.before\(BOX_WAS2_PIECES/);
  // a file with the line ends of Windows has them too
  assert.deepEqual(cutsIn(c.replaceAll('\n', '\r\n'), 'box'), cutsIn(c, 'box'));
  // back to the first cut: that is the present one now, and the others stay
  const d = rulesOf('box', one.bits, one.glb, null, cutsIn(c, 'box'));
  assert.equal(cutsIn(d, 'box').length, 3);
  assert.deepEqual(cutsIn(d, 'box').at(-1), cutsIn(a, 'box')[0]);
  // what the kit is given has as many numbers as it says
  for (const cut of cutsIn(c, 'box')) for (const x of cut) assert.equal(x.text.split(',').filter((e) => e.trim()).length, x.many);
});

test('21. Clay: small bites out of the glaze along both sides of a joint are meshes of their own, never in a piece, and lie on the skin within reach of the break', () => {
  const vase = makeRevolved('vase', [[0.075, 0], [0.135, 0.1], [0.145, 0.22], [0.085, 0.32], [0.079, 0.32], [0.139, 0.22], [0.129, 0.1], [0.069, 0.012]], 24);
  const { glb, bits } = cracked(buildGlb({ meshes: [vase], nodes: [{ name: 'vase', mesh: 0 }] }), { as: 'clay', pieces: 18 }), { json, bin } = parseGlb(glb), many = bits.joints.length, inside = json.materials.findIndex((m) => m.name === KINDS.clay.inside.name);
  const cornersIn = (node, material) => json.meshes[node.mesh].primitives.filter((p) => p.material === material).flatMap((p) => { const at = readAccessor(json, bin, p.attributes.POSITION); return Array.from({ length: at.length / 3 }, (_, i) => [at[3 * i], at[3 * i + 1], at[3 * i + 2]]); });
  const edgesIn = (node, material) => json.meshes[node.mesh].primitives.filter((p) => p.material === material).flatMap((p) => { const at = readAccessor(json, bin, p.attributes.POSITION), order = readAccessor(json, bin, p.indices), corner = (i) => [at[3 * i], at[3 * i + 1], at[3 * i + 2]]; return Array.from({ length: order.length }, (_, i) => [corner(order[i]), corner(order[i % 3 === 2 ? i - 2 : i + 1])]); });
  const far = (p, [a, b]) => { const u = b.map((x, k) => x - a[k]), v = p.map((x, k) => x - a[k]), t = Math.max(0, Math.min(1, u.reduce((s, x, k) => s + x * v[k], 0) / (u.reduce((s, x) => s + x * x, 0) || 1))); return Math.hypot(...v.map((x, k) => x - t * u[k])); };
  const both = new Set(), deep = 0.32 * 0.02 + 0.0004;
  let deepest = 0;
  for (const node of json.nodes) {
    const [, number] = /^crack\.(\d+)$/.exec(node.name) ?? [];
    if (number === undefined || +number < many) continue;
    assert.ok(+number < 3 * many, node.name);
    const joint = Math.floor((+number - many) / 2), side = (+number - many) % 2, piece = json.nodes.find((n) => n.name === `bit.${side ? bits.joints[joint].b : bits.joints[joint].a}`), face = edgesIn(piece, inside), at = cornersIn(node, inside);
    assert.ok(at.length >= 3);
    both.add(joint);
    // no corner lies further from the edge of its own piece's broken face than a bite is deep
    for (const p of at) deepest = Math.max(deepest, Math.min(...face.map((e) => far(p, e))));
  }
  assert.ok(both.size > many * 0.7, `bites at ${both.size} of ${many} joints only`);
  assert.ok(deepest < deep * 1.5, `one lies ${(deepest * 1000).toFixed(1)} mm from its own piece's break`);
  assert.match(rulesOf('vase', bits, glb), /kit\.bits_of\(2, \.Clay/);
  const rock = cracked(buildGlb({ meshes: [makeBox('rock', 0, 0, 0, 0.6, 0.5, 0.7)], nodes: [{ name: 'rock', mesh: 0 }] }), { as: 'stone', pieces: 8 });
  assert.match(rulesOf('rock', rock.bits, rock.glb), /kit\.bits_of\(1, \.Stone/);
  assert.ok(parseGlb(rock.glb).json.nodes.every((n) => !/^crack\./.test(n.name) || +n.name.slice(6) < rock.bits.joints.length));
});
