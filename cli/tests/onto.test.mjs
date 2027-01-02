// End-to-end tests for orc move NAME --onto FILE.glb: broken files, symlinks, clobbering, no-injection, and a 2-leg walk+strike figure.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { numbers, readGlb } from '../lib/glb.mjs';
import { MOVE_GENERATOR } from '../lib/skeleton.mjs';
import { judgeClang } from '../lib/tools.mjs';
import { game, says } from './kit.mjs';
import { makeGlb } from './skeleton.test.mjs';

const clang = judgeClang(), skip = !clang.ok && `needs ${clang.need}`;
const GUIDE = fs.readFileSync(path.join(import.meta.dirname, '../../docs/models.md'), 'utf8');

/** Builds a real, closed, properly skinned 2-legged figure .glb with cm armature scale, non-identity bone rest rotations,
 *  an intermediate clavicle node, a copyright string, and an old animation that orc move must replace. */
export function buildTwoLegGlb({ copyright = 'CC0 Test Figure', extraJointName = 'Upper lidL', withAnims = true, collars = false } = {}) {
  const s45 = Math.SQRT1_2;
  // Skeleton joints in metres (world space, +y up, +z front, +x left)
  const specs = [
    { name: 'Hips', up: -1, p: [0, 0.96, 0] },
    { name: 'Spine', up: 0, p: [0, 1.14, 0.01] },
    { name: 'Chest', up: 1, p: [0, 1.36, -0.01] },
    { name: 'Neck', up: 2, p: [0, 1.48, 0] },
    { name: 'Head', up: 3, p: [0, 1.58, 0.02] },
    { name: extraJointName, up: 4, p: [0.04, 1.64, 0.08] },
    { name: 'LeftArm', up: 2, p: [0.19, 1.40, -0.01] },
    { name: 'LeftForeArm', up: 6, p: [0.22, 1.12, -0.02] },
    { name: 'LeftHand', up: 7, p: [0.23, 0.86, 0.02] },
    { name: 'RightArm', up: 2, p: [-0.19, 1.40, -0.01] },
    { name: 'RightForeArm', up: 9, p: [-0.22, 1.12, -0.02] },
    { name: 'RightHand', up: 10, p: [-0.23, 0.86, 0.02] },
    { name: 'LeftUpLeg', up: 0, p: [0.10, 0.92, 0] },
    { name: 'LeftLeg', up: 12, p: [0.10, 0.48, 0.015] },
    { name: 'LeftFoot', up: 13, p: [0.10, 0.05, -0.03] },
    { name: 'LeftToeBase', up: 14, p: [0.10, 0.02, 0.10] },
    { name: 'RightUpLeg', up: 0, p: [-0.10, 0.92, 0] },
    { name: 'RightLeg', up: 16, p: [-0.10, 0.48, 0.015] },
    { name: 'RightFoot', up: 17, p: [-0.10, 0.05, -0.03] },
    { name: 'RightToeBase', up: 18, p: [-0.10, 0.02, 0.10] },
  ];
  // The left collarbone hangs directly on Chest. On the right an extra skin joint lies between.
  if (collars) {
    specs[6].up = specs.push({ name: 'LeftShoulder', up: 2, p: [0.04, 1.40, -0.01] }) - 1;
    const chest = specs.push({ name: 'UpperChest', up: 2, p: [0, 1.38, 0] }) - 1;
    specs[9].up = specs.push({ name: 'RightShoulder', up: chest, p: [-0.04, 1.40, -0.01] }) - 1;
  }
  // Compute each joint's local TRS so that its world position equals specs[i].p exactly despite Armature scale 0.01 & non-identity rotations!
  const qMul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] + a[1] * b[3] + a[2] * b[0] - a[0] * b[2],
    a[3] * b[2] + a[2] * b[3] + a[0] * b[1] - a[1] * b[0],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
  const qConj = ([x, y, z, w]) => [-x, -y, -z, w];
  const qRot = ([qx, qy, qz, qw], [px, py, pz]) => {
    const tx = 2 * (qy * pz - qz * py), ty = 2 * (qz * px - qx * pz), tz = 2 * (qx * py - qy * px);
    return [px + qw * tx + (qy * tz - qz * ty), py + qw * ty + (qz * tx - qx * tz), pz + qw * tz + (qx * ty - qy * tx)];
  };
  const qToM = ([x, y, z, w]) => [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y),
  ];

  const armQ = [s45, 0, 0, s45], armScale = 0.01;
  // Give bones distinct non-identity world rotations so non-plain rest rotations are exercised on every joint
  const boneWorldQ = specs.map((_, i) => {
    const a = (i % 4) * 0.25 + 0.15;
    return [Math.sin(a * 0.5) * 0.6, Math.sin(a * 0.5) * 0.8, 0, Math.cos(a * 0.5)];
  });
  // Normalize boneWorldQ
  boneWorldQ.forEach((q, i) => { const l = Math.hypot(...q); boneWorldQ[i] = q.map((v) => v / l); });

  const nodes = [{ name: 'Armature', scale: [armScale, armScale, armScale], rotation: armQ, children: [1] }];
  const childrenOf = Array.from({ length: specs.length }, () => []);
  // The original rig has a non-joint helper in place of the left collarbone.
  const helper = (i) => !collars && i === 6;
  const helperIdx = specs.length + 1;
  const helperP = [0.09, 1.40, 0], helperQ = [0, 0, s45, s45];
  specs.forEach((sp, i) => {
    if (helper(i)) childrenOf[2].push(helperIdx);
    else if (sp.up >= 0) childrenOf[sp.up].push(i + 1);
  });

  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    const pPos = helper(i) ? helperP : sp.up < 0 ? [0, 0, 0] : specs[sp.up].p;
    const pQ = helper(i) ? helperQ : sp.up < 0 ? armQ : boneWorldQ[sp.up];
    const dWorld = [sp.p[0] - pPos[0], sp.p[1] - pPos[1], sp.p[2] - pPos[2]];
    const tLocal = qRot(qConj(pQ), dWorld).map((v) => v / armScale);
    const rLocal = qMul(qConj(pQ), boneWorldQ[i]);
    nodes.push({ name: sp.name, translation: tLocal, rotation: rLocal, ...(childrenOf[i].length ? { children: childrenOf[i] } : {}) });
  }
  const hD = [helperP[0] - specs[2].p[0], helperP[1] - specs[2].p[1], helperP[2] - specs[2].p[2]];
  if (!collars) nodes.push({
    name: 'ClavicleHelper',
    translation: qRot(qConj(boneWorldQ[2]), hD).map((v) => v / armScale),
    rotation: qMul(qConj(boneWorldQ[2]), helperQ),
    children: [7],
  });

  // Closed rigid boxes skinned to each major body segment (so the engine draws a full solid human figure!)
  const pos = [], nrm = [], uv = [], jts = [], wts = [], idx = [];
  const addBox = (a, b, r, jointIdx) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d) || 0.05;
    const dir = d.map((v) => v / len);
    const ref = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const c1 = [dir[1] * ref[2] - dir[2] * ref[1], dir[2] * ref[0] - dir[0] * ref[2], dir[0] * ref[1] - dir[1] * ref[0]];
    const l1 = Math.hypot(...c1), u = c1.map((v) => v / l1);
    const v = [dir[1] * u[2] - dir[2] * u[1], dir[2] * u[0] - dir[0] * u[2], dir[0] * u[1] - dir[1] * u[0]];
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const pt = (su, sv, sd) => [0, 1, 2].map((k) => mid[k] + u[k] * su * r + v[k] * sv * r + dir[k] * sd * (len / 2));
    // 6 faces, CCW outward
    const faces = [
      [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1], u],
      [[-1, 1, -1], [-1, -1, -1], [-1, -1, 1], [-1, 1, 1], u.map((x) => -x)],
      [[1, 1, -1], [-1, 1, -1], [-1, 1, 1], [1, 1, 1], v],
      [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], v.map((x) => -x)],
      [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], dir],
      [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1], dir.map((x) => -x)],
    ];
    for (const [c0, c1p, c2, c3, n] of faces) {
      const base = pos.length / 3;
      // Ensure outward winding matches normal
      const p0 = pt(...c0), p1 = pt(...c1p), p2 = pt(...c2), p3 = pt(...c3);
      const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const flip = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0;
      for (const [p, tc] of [[p0, [0, 0]], [p1, [1, 0]], [p2, [1, 1]], [p3, [0, 1]]]) {
        pos.push(...p); nrm.push(...n); uv.push(...tc); jts.push(jointIdx, 0, 0, 0); wts.push(1, 0, 0, 0);
      }
      if (flip) idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      else idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };
  // Torso, head, arms, legs, feet
  addBox([0, 0.90, 0], [0, 1.14, 0], 0.14, 0);
  addBox([0, 1.12, 0], [0, 1.38, 0], 0.15, 1);
  addBox([0, 1.34, 0], [0, 1.48, 0], 0.14, 2);
  addBox([0, 1.48, 0], [0, 1.56, 0.01], 0.06, 3);
  addBox([0, 1.56, 0.02], [0, 1.78, 0.02], 0.10, 4);
  for (const [u, l, h, s] of [[6, 7, 8, 1], [9, 10, 11, -1]]) {
    addBox(specs[u].p, specs[l].p, 0.045, u);
    addBox(specs[l].p, specs[h].p, 0.038, l);
    addBox(specs[h].p, [specs[h].p[0], specs[h].p[1] - 0.12, specs[h].p[2] + 0.02 * s], 0.035, h);
  }
  for (const [u, l, f, t] of [[12, 13, 14, 15], [16, 17, 18, 19]]) {
    addBox(specs[u].p, specs[l].p, 0.065, u);
    addBox(specs[l].p, specs[f].p, 0.05, l);
    addBox([specs[f].p[0], 0.025, specs[f].p[2] - 0.02], [specs[f].p[0], 0.025, specs[f].p[2] + 0.05], 0.025, f);
    addBox([specs[t].p[0], 0.02, specs[t].p[2] - 0.05], [specs[t].p[0], 0.02, specs[t].p[2] + 0.05], 0.02, t);
  }

  // Inverse bind matrices: inverse of each joint's world matrix W_j = T(p_j) * R(boneWorldQ[j]) * S(armScale)
  const ibms = [];
  for (let i = 0; i < specs.length; i++) {
    const rm = qToM(qConj(boneWorldQ[i])), invS = 1 / armScale, p = specs[i].p;
    const t = [
      -(rm[0] * p[0] + rm[3] * p[1] + rm[6] * p[2]) * invS,
      -(rm[1] * p[0] + rm[4] * p[1] + rm[7] * p[2]) * invS,
      -(rm[2] * p[0] + rm[5] * p[1] + rm[8] * p[2]) * invS,
    ];
    ibms.push(
      rm[0] * invS, rm[1] * invS, rm[2] * invS, 0,
      rm[3] * invS, rm[4] * invS, rm[5] * invS, 0,
      rm[6] * invS, rm[7] * invS, rm[8] * invS, 0,
      t[0], t[1], t[2], 1,
    );
  }

  const meshNodeIdx = nodes.length;
  nodes.push({ name: 'HeroMesh', mesh: 0, skin: 0 });
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i + k]); hi[k] = Math.max(hi[k], pos[i + k]); }

  const bufs = [
    Buffer.from(new Float32Array(pos).buffer),
    Buffer.from(new Float32Array(nrm).buffer),
    Buffer.from(new Float32Array(uv).buffer),
    Buffer.from(new Uint8Array(jts).buffer),
    Buffer.from(new Float32Array(wts).buffer),
    Buffer.from(new Uint16Array(idx).buffer),
    Buffer.from(new Float32Array(ibms).buffer),
    Buffer.from(new Float32Array([0, 1]).buffer), // old animation time
    Buffer.from(new Float32Array([...nodes[1].rotation, ...nodes[1].rotation]).buffer), // old animation rot (valid rest)
  ];
  const views = [], parts = [];
  let off = 0;
  for (const buf of bufs) {
    views.push({ buffer: 0, byteOffset: off, byteLength: buf.length });
    const pad = Buffer.alloc(-buf.length & 3);
    parts.push(buf, pad);
    off += buf.length + pad.length;
  }
  const vCount = pos.length / 3;
  const doc = {
    asset: { version: '2.0', generator: 'Third-Party Rig', copyright },
    scene: 0,
    scenes: [{ nodes: [0, meshNodeIdx] }],
    nodes,
    skins: [{ joints: specs.map((_, i) => i + 1), inverseBindMatrices: 6 }],
    materials: [{ name: 'cloth', pbrMetallicRoughness: { baseColorFactor: [0.45, 0.55, 0.68, 1], metallicFactor: 0.1, roughnessFactor: 0.7 } }],
    meshes: [{
      name: 'HeroMesh',
      primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, JOINTS_0: 3, WEIGHTS_0: 4 }, indices: 5, material: 0 }],
    }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vCount, type: 'VEC3', min: lo, max: hi },
      { bufferView: 1, componentType: 5126, count: vCount, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: vCount, type: 'VEC2' },
      { bufferView: 3, componentType: 5121, count: vCount, type: 'VEC4' },
      { bufferView: 4, componentType: 5126, count: vCount, type: 'VEC4' },
      { bufferView: 5, componentType: 5123, count: idx.length, type: 'SCALAR' },
      { bufferView: 6, componentType: 5126, count: specs.length, type: 'MAT4' },
      { bufferView: 7, componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [1] },
      { bufferView: 8, componentType: 5126, count: 2, type: 'VEC4' },
    ],
    bufferViews: views,
    buffers: [{ byteLength: off }],
    ...(withAnims ? {
      animations: [
        { name: 'KeepMe', samplers: [{ input: 7, output: 8, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }] },
        { name: 'Idle', samplers: [{ input: 7, output: 8, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }] },
      ],
    } : {}),
  };
  return makeGlb(doc, Buffer.concat(parts));
}

/** Evaluates world positions of all nodes in an output .glb at (clipName, keyIndex). */
function evalClipAt(glbBytes, clipName, keyIndex) {
  const { json, bin } = readGlb(glbBytes);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.length);
  const readAcc = (idx) => {
    const a = json.accessors[idx], v = json.bufferViews[a.bufferView];
    const w = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type], base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), stride = v.byteStride ?? w * 4;
    return Array.from({ length: a.count }, (_, i) => Array.from({ length: w }, (__, k) => dv.getFloat32(base + i * stride + k * 4, true)));
  };
  const anim = json.animations.find((a) => a.name === clipName);
  assert.ok(anim, `missing clip ${clipName}`);
  const times = readAcc(anim.samplers[0].input).map((x) => x[0]);
  const trs = json.nodes.map((n) => ({
    t: n.translation ? [...n.translation] : [0, 0, 0],
    r: n.rotation ? [...n.rotation] : [0, 0, 0, 1],
    s: n.scale ? [...n.scale] : [1, 1, 1],
  }));
  for (const ch of anim.channels) {
    const vals = readAcc(anim.samplers[ch.sampler].output);
    if (ch.target.path === 'translation') trs[ch.target.node].t = vals[keyIndex];
    if (ch.target.path === 'rotation') trs[ch.target.node].r = vals[keyIndex];
  }
  const parent = new Int32Array(json.nodes.length).fill(-1);
  json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => { parent[c] = i; }));
  const order = [];
  json.nodes.forEach((_, i) => { if (parent[i] === -1) order.push(i); });
  for (let h = 0; h < order.length; h++) for (const c of json.nodes[order[h]].children ?? []) order.push(c);
  const mul4 = (a, b) => {
    const o = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  };
  const toM = ({ t, r: [x, y, z, w], s }) => [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
  const world = new Array(json.nodes.length);
  for (const u of order) world[u] = parent[u] >= 0 ? mul4(world[parent[u]], toM(trs[u])) : toM(trs[u]);
  const byName = new Map(json.nodes.map((n, i) => [n.name, { p: [world[i][12], world[i][13], world[i][14]], m: world[i] }]));
  return { byName, times };
}

const WALKER_BLOOD = `namespace models
@derive(Copy)
pub struct Walker {}
impl carve.Moves for Walker {
    fn figure(f: Self) -> Option<carve.Figure> { .Some(carve.Figure {
        lines: [
            carve.Line { name: "back", does: .Back, joints: ["Hips", "Spine", "Chest"] },
            carve.Line { name: "neck", does: .Neck, joints: ["Neck", "Head"] },
            carve.Line { name: "arm.L", does: .Arm, joints: ["LeftArm", "LeftForeArm", "LeftHand"] },
            carve.Line { name: "arm.R", does: .Arm, joints: ["RightArm", "RightForeArm", "RightHand"] },
            carve.Line { name: "leg.L", does: .Leg, joints: ["LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase"] },
            carve.Line { name: "leg.R", does: .Leg, joints: ["RightUpLeg", "RightLeg", "RightFoot", "RightToeBase"] },
        ],
        moves: [
            .Go("Walk", .Walk, 1.3),
            .Rest("Idle"),
            .Act("Strike", 0.8, [
                carve.Key { at: 0.0, does: [.Hold("arm.L", "RightHand", (0.10, -0.02, 0.02)), .Put("arm.R", (-0.04, 1.12, 0.30))] },
                carve.Key { at: 0.35, does: [.Put("arm.R", (-0.12, 1.54, 0.08)), .Turn("Chest", -6.0, -22.0, 0.0)] },
                carve.Key { at: 0.50, does: [.Put("arm.R", (0.06, 1.02, 0.46)), .Turn("Chest", 14.0, 20.0, 0.0), .Put("leg.L", (0.10, 0.02, 0.34)), .Body(0.0, -0.08, 0.14)], comes: .Hard },
            ]),
        ],
    }) }
}
`;

const HERO = /```blood move\n([^]*?)```/.exec(GUIDE)[1];
const REACH = HERO.replaceAll('Hero', 'Reach')
  .replace('"LeftHand"]', '"LeftHand"], blade: "LeftShoulder"')
  .replace('"RightHand"]', '"RightHand"], blade: "RightShoulder"')
  .replace('.Go("Walk", .Walk, 1.3)', `.Go("Walk", .Walk, 1.3), .Go("Run", .Trot, 3.2),
            .Act("Reach", 1.0, [
                carve.Key { at: 0.5, does: [.Put("arm.L", (0.19, 1.91, 0.14)), .Put("arm.R", (-0.19, 1.91, 0.14))] },
                carve.Key { at: 1.0, does: [.Stand] },
            ])`);

/** A worm without a skeleton, in centimetres, lying along x with its head at +x and 5 cm under the ground: a closed tube with rounded ends. */
function wormGlb(thick = 5) {
  const places = [], normals = [], corners = [], rings = 60, round = 16;
  for (let i = 0; i <= rings; i++) for (let k = 0; k < round; k++) {
    const u = i / rings, r = thick * Math.sqrt(Math.max(0.0004, 1 - Math.max(0, Math.abs(u - 0.5) * 2 - 0.85) ** 2 / 0.0225)), w = k / round * 2 * Math.PI, tip = u < 0.075 ? u / 0.075 - 1 : u > 0.925 ? (u - 0.925) / 0.075 : 0, side = Math.sqrt(1 - tip * tip * 0.998);
    places.push(u * 160 - 80, thick - 5 + r * Math.cos(w), r * Math.sin(w));
    normals.push(tip * Math.sqrt(0.998), side * Math.cos(w), side * Math.sin(w));
    if (i < rings) { const [a, b, c, d] = [i * round + k, i * round + (k + 1) % round, (i + 1) * round + k, (i + 1) * round + (k + 1) % round]; corners.push(a, b, c, b, d, c); }
  }
  for (const [u, from] of [[0, 0], [1, rings * round]]) { const mid = places.length / 3; places.push(u * 160 - 80, thick - 5, 0); normals.push(u * 2 - 1, 0, 0); for (let k = 0; k < round; k++) corners.push(mid, ...(u ? [from + k, from + (k + 1) % round] : [from + (k + 1) % round, from + k])); }
  return stillGlb(places, normals, corners);
}
/** A file without a skeleton from its places, normals and corners. */
function stillGlb(places, normals, corners) {
  const parts = [new Float32Array(places), new Float32Array(normals), new Uint32Array(corners)].map((x) => Buffer.from(x.buffer)), n = places.length / 3;
  let at = 0;
  const bufferViews = parts.map((p) => { at += p.length; return { buffer: 0, byteOffset: at - p.length, byteLength: p.length }; }), reach = (f) => [0, 1, 2].map((k) => f(...places.filter((_, i) => i % 3 === k)));
  return makeGlb({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'body', mesh: 0 }], materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.6, 0.4, 0.3, 1], metallicFactor: 0 } }], meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: n, type: 'VEC3', min: reach(Math.min).map(Math.fround), max: reach(Math.max).map(Math.fround) }, { bufferView: 1, componentType: 5126, count: n, type: 'VEC3' }, { bufferView: 2, componentType: 5125, count: corners.length, type: 'SCALAR' }], bufferViews, buffers: [{ byteLength: at }] }, Buffer.concat(parts));
}
/** An animal on four legs without a skeleton, 1 m high at the hips: round pieces that run into each other. */
function beastGlb() {
  const places = [], normals = [], corners = [], round = 12;
  const unit = (p) => p.map((x) => x / Math.hypot(...p)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // rings along z or along any line: each with its middle, how wide and how high it is
  const piece = (rings, side, up) => {
    const first = places.length / 3, along = cross(side, up), most = Math.max(...rings.map((r) => r[1]));
    rings.forEach(([mid, wide, high], i) => { for (let k = 0; k < round; k++) { const w = k / round * 2 * Math.PI, tip = (1 - wide / most) * (i * 2 < rings.length ? -1 : 1), out = unit([0, 1, 2].map((r) => (1 - Math.abs(tip)) * (side[r] * Math.cos(w) + up[r] * Math.sin(w)) + tip * along[r])); places.push(...[0, 1, 2].map((r) => mid[r] + side[r] * wide * Math.cos(w) + up[r] * high * Math.sin(w))); normals.push(...out); } });
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < round; k++) { const [a, b, c, d] = [first + i * round + k, first + i * round + (k + 1) % round, first + (i + 1) * round + k, first + (i + 1) * round + (k + 1) % round]; corners.push(a, b, c, b, d, c); }
    const last = first + (rings.length - 1) * round;
    for (let k = 1; k + 1 < round; k++) corners.push(first, first + k + 1, first + k, last, last + k, last + k + 1);
  };
  const limb = (a, b, ra, rb = ra) => { const along = unit(b.map((x, r) => x - a[r])), side = unit(cross(Math.abs(along[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], along)), up = cross(along, side), at = (p, d, r, w) => [p.map((x, k) => x + along[k] * d * r), w * r, w * r]; piece([at(a, -0.95, ra, 0.3), at(a, -0.6, ra, 0.8), at(a, 0, ra, 1), at(b, 0, rb, 1), at(b, 0.6, rb, 0.8), at(b, 0.95, rb, 0.3)], side, up); };
  piece(Array.from({ length: 21 }, (_, i) => { const z = -0.9 + 0.09 * i, past = Math.max(0, Math.abs(z) - 0.66) / 0.25, much = Math.sqrt(Math.max(0.01, 1 - past * past)); return [[0, 0.945, z], 0.26 * much, 0.325 * much]; }), [1, 0, 0], [0, 1, 0]);
  limb([0, 1.07, 0.71], [0, 1.55, 1], 0.2, 0.13); limb([0, 1.55, 1], [0, 1.5, 1.26], 0.13, 0.08); limb([0, 1.06, -0.77], [0, 0.62, -1], 0.05, 0.03);
  for (const x of [0.16, -0.16]) for (const leg of [[[x, 0.95, -0.55], [x, 0.63, -0.46], [x, 0.28, -0.72], [x, 0.05, -0.6]], [[x, 0.85, 0.64], [x, 0.62, 0.54], [x, 0.18, 0.59], [x, 0.05, 0.66]]]) { limb(leg[0], leg[1], 0.15, 0.1); limb(leg[1], leg[2], 0.1, 0.07); limb(leg[2], leg[3], 0.055); limb(leg[3], [x, 0.05, leg[3][2] + 0.06], 0.08); }
  // in its file it looks to +x
  for (const list of [places, normals]) for (let i = 0; i < list.length; i += 3) [list[i], list[i + 2]] = [list[i + 2], -list[i]];
  return stillGlb(places, normals, corners);
}
/** A low machine on four legs that looks to +z: 1.8 m wide, 0.7 m long, with a mast at its left. All of boxes. */
function machineGlb() {
  const places = [], normals = [], corners = [];
  const box = (middle, half) => {
    for (const [a, b, c] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const side of [1, -1]) {
      const first = places.length / 3;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [...middle], n = [0, 0, 0]; p[a] += side * half[a]; p[b] += u * half[b]; p[c] += v * half[c]; n[a] = side; places.push(...p); normals.push(...n); }
      corners.push(...[0, 1, 2, 0, 2, 3].map((_, i, all) => first + (side > 0 ? all[i] : all[i - i % 3 + 2 - i % 3])));
    }
  };
  box([0, 0.75, 0], [0.9, 0.12, 0.35]); box([0.7, 1.15, 0], [0.1, 0.35, 0.1]);
  for (const x of [0.75, -0.75]) for (const z of [0.25, -0.25]) box([x, 0.35, z], [0.06, 0.35, 0.06]);
  return stillGlb(places, normals, corners);
}
const MACHINE = `namespace models
@derive(Copy)
pub struct Machine {}
impl carve.Moves for Machine {
    fn still(f: Self) -> carve.Still { carve.Still { tall: 1.5 } }
    fn figure(f: Self) -> Option<carve.Figure> { .Some(carve.Figure {
        lines: [
            carve.Line { name: "back", does: .Back, points: [(0.0, 0.75, -0.25), (0.0, 0.75, 0.0), (0.0, 0.75, 0.25)] },
            carve.Line { name: "hind", does: .Leg, both: true, points: [(0.75, 0.70, -0.25), (0.75, 0.38, -0.22), (0.75, 0.04, -0.25)] },
            carve.Line { name: "front", does: .Leg, both: true, points: [(0.75, 0.70, 0.25), (0.75, 0.38, 0.28), (0.75, 0.04, 0.25)] },
        ],
        moves: [.Go("Walk", .Walk, 0.6)],
    }) }
}
`;
const WORM = (name, faces) => `namespace models
@derive(Copy)
pub struct ${name[0].toUpperCase()}${name.slice(1)} {}
impl carve.Moves for ${name[0].toUpperCase()}${name.slice(1)} {
    fn still(f: Self) -> carve.Still { carve.Still { tall: 0.1, faces: "${faces}" } }
    fn figure(f: Self) -> Option<carve.Figure> { .Some(carve.Figure {
        lines: [carve.Line { name: "body", does: .Swim, points: [(0.0, 0.05, 0.7), (0.0, 0.05, 0.5), (0.0, 0.05, 0.3), (0.0, 0.05, 0.1), (0.0, 0.05, -0.1), (0.0, 0.05, -0.3), (0.0, 0.05, -0.5), (0.0, 0.05, -0.7)] }],
        moves: [.Go("Slither", .Walk, 0.4)],
    }) }
}
`;

const g = game(({ write }) => {
  write('models/reach.blood', REACH);
  write('models/walker.blood', WALKER_BLOOD);
  write('models/hero.blood', HERO);
  write('models/strider_wave.blood', `namespace models\n@derive(Copy)\npub struct StriderWave {}\nimpl carve.Moves for StriderWave {\n    fn figure(f: Self) -> Option<carve.Figure> { .Some(carve.Figure {\n        lines: [\n            carve.Line { name: "back", does: .Back, joints: ["hips", "chest"] },\n            carve.Line { name: "arm.L", does: .Arm, joints: ["shoulder.L", "elbow.L", "hand.L"] },\n        ],\n        moves: [.Act("Wave", 0.8, [carve.Key { at: 0.4, does: [.Put("arm.L", (36.0, 168.0, 20.0))] }, carve.Key { at: 0.8, does: [.Stand] }])],
    }) }\n}\n`);
  write('models/flapper.blood', 'namespace models\n@derive(Copy)\npub struct Flapper {}\nimpl carve.Moves for Flapper {\n    fn figure(f: Self) -> Option<carve.Figure> { .Some(carve.Figure { lines: [carve.Line { name: "wing", does: .Swim, joints: ["LeftArm", "LeftForeArm", "LeftHand"] }], moves: [.Go("Beat", .Walk, 2.0)] }) }\n}\n');
  // Include a joint whose name looks like Blood string interpolation — must never enter generated Blood source!
  write('raw/walker_raw.glb', buildTwoLegGlb({ extraJointName: 'x"${made.boom()}"' }));
  write('raw/strider.glb', fs.readFileSync(path.join(import.meta.dirname, '../../figure/files/strider.glb')));
  write('raw/broken.glb', Buffer.from('not a glb at all'));
  write('raw/worm.glb', wormGlb());
  write('raw/beast.glb', beastGlb());
  write('raw/machine.glb', machineGlb());
  write('models/machine.blood', MACHINE);
  for (const [name, faces] of [['worm', '+x'], ['lostworm', '+z']]) write(`models/${name}.blood`, WORM(name, faces));
  write('models/bareworm.blood', 'namespace models\n@derive(Copy)\npub struct Bareworm {}\nimpl carve.Moves for Bareworm {\n    fn still(f: Self) -> carve.Still { carve.Still { tall: 0.1, faces: "+x" } }\n}\n');
});
after(() => g.end());

test('missing args, bad names and broken .glb files fail cleanly before building', async () => {
  for (const [args, what] of [
    [[], /needs the name/],
    [['walker'], /needs --onto/],
    [['Walker', '--onto', 'raw/walker_raw.glb'], /no name for a figure/],
    [['nope', '--onto', 'raw/walker_raw.glb'], /there is no models\/nope\.blood/],
    [['walker', '--onto', 'raw/missing.glb'], /there is no file/],
  ]) {
    const { code, json } = await g.orc('move', ...args, '--json');
    assert.equal(code, 2, JSON.stringify(json));
    assert.match(JSON.stringify(json), what);
  }
  const { code, json } = await g.orc('move', 'walker', '--onto', 'raw/broken.glb', '--json');
  assert.equal(code, 1, JSON.stringify(json));
  assert.ok(says(json, /raw\/broken\.glb/, /no \.glb/), JSON.stringify(json.problems));
  assert.ok(!fs.existsSync(g.file('assets/walker.glb')));
});

test('a still file: first a grid to read points from, then a skeleton, weights and a movement; turned the wrong way it is refused', { skip }, async () => {
  let { code, json } = await g.orc('move', 'newt', '--onto', 'raw/worm.glb', '--json');
  assert.equal(code, 1, JSON.stringify(json));
  assert.ok(says(json, /models\/newt\.blood/, /nothing has moved/), JSON.stringify(json.problems));
  assert.equal(fs.readFileSync(g.file(json.points)).toString('latin1', 1, 4), 'PNG');
  assert.ok(!fs.existsSync(g.file('assets/newt.glb')));

  ({ code, json } = await g.orc('move', 'newt', '--onto', 'raw/broken.glb', '--json'));
  assert.equal(code, 1, JSON.stringify(json));
  assert.ok(says(json, /raw\/broken\.glb/, /no \.glb/), 'a broken file is told before the missing lines');

  // the guide's second step: how it stands is said, lines are not written yet, and the picture shows it that way
  ({ code, json } = await g.orc('move', 'bareworm', '--onto', 'raw/worm.glb', '--json'));
  assert.equal(code, 1, JSON.stringify(json));
  assert.ok(says(json, /models\/bareworm\.blood/, /no lines yet, so nothing has moved/), JSON.stringify(json.problems));
  assert.ok(fs.existsSync(g.file(json.points)));

  ({ code, json } = await g.orc('move', 'worm', '--onto', 'raw/worm.glb', '--json'));
  assert.equal(code, 0, JSON.stringify(json));
  assert.deepEqual(Object.keys(json.moves), ['Slither']);
  assert.ok(!(json.hints ?? []).some((h) => /outside the body|folds|stretched|squeezed/.test(h.what)), JSON.stringify(json.hints));
  const glb = readGlb(fs.readFileSync(g.file('assets/worm.glb'))), [p] = glb.json.meshes[0].primitives, joints = numbers(glb, p.attributes.JOINTS_0, 'joints').out, much = numbers(glb, p.attributes.WEIGHTS_0, 'weights').out;
  assert.equal(glb.json.skins[0].joints.length, 7);
  for (let i = 0; i < much.length; i += 4) assert.ok(Math.abs(much[i] + much[i + 1] + much[i + 2] + much[i + 3] - 1) < 1e-4);
  // its head lay at +x: the last corner of the file goes with the first joint of the line, and the tail's end with the last
  assert.deepEqual([joints.at(-4), joints.at(-8)], [0, 6]);

  ({ code, json } = await g.orc('move', 'lostworm', '--onto', 'raw/worm.glb', '--json'));
  assert.equal(code, 1, JSON.stringify(json));
  assert.match(json.problems[0].what, /of its 7 joints lie outside the body/);
  assert.ok(fs.existsSync(g.file(json.points)));
  assert.ok(!fs.existsSync(g.file('assets/lostworm.glb')));
});

test('a still animal on four legs: orc finds its joints, writes them down once, and nothing moves before somebody has looked', { skip }, async () => {
  const run = () => g.orc('move', 'beast', '--onto', 'raw/beast.glb', '--json'), lines = () => fs.readFileSync(g.file('models/beast.blood'), 'utf8');
  let { code, json } = await run();
  assert.equal(code, 1, JSON.stringify(json));
  assert.ok(says(json, /models\/beast\.blood/, /orc has written it.*Nothing has moved yet/), JSON.stringify(json));
  assert.deepEqual(json.guessed.filter((n) => n.startsWith('hind.L')), ['hind.L 1', 'hind.L 2']);
  assert.equal(fs.readFileSync(g.file(json.points)).toString('latin1', 1, 4), 'PNG');
  const written = lines();
  assert.match(written, /^\/\/ Not looked at yet/);
  assert.match(written, /faces: "\+x"/);
  assert.doesNotMatch(written, /is a guess/);
  assert.deepEqual([...written.matchAll(/name: "([^"]+)", does: \.(\w+)/g)].map((m) => `${m[1]} ${m[2]}`), ['back Back', 'neck Neck', 'hind.L Leg', 'hind.R Leg', 'front.L Leg', 'front.R Leg', 'tail Follow']);

  // as orc wrote it the figure is refused, and the file stays as it is; a line of one's own above orc's opens nothing
  const noted = `// made for our farm\n${written}`;
  fs.writeFileSync(g.file('models/beast.blood'), noted);
  ({ code, json } = await run());
  assert.equal(code, 1, JSON.stringify(json));
  assert.ok(says(json, /models\/beast\.blood/, /nobody has looked at its points yet/), JSON.stringify(json));
  assert.equal(lines(), noted);
  assert.ok(!fs.existsSync(g.file('assets/beast.glb')));

  fs.writeFileSync(g.file('models/beast.blood'), written.slice(written.indexOf('\n') + 1));
  ({ code, json } = await run());
  assert.equal(code, 0, JSON.stringify(json));
  assert.deepEqual(Object.keys(json.moves), ['Walk']);
  assert.ok(!(json.hints ?? []).some((h) => /outside the body/.test(h.what)), JSON.stringify(json.hints));
});

test('a machine that is wider than long walks, and orc only names that its lines seem to lie across it', { skip }, async () => {
  const { code, json } = await g.orc('move', 'machine', '--onto', 'raw/machine.glb', '--json');
  assert.equal(code, 0, JSON.stringify(json));
  assert.deepEqual(Object.keys(json.moves), ['Walk']);
  assert.ok(json.hints.some((h) => /lie across the body/.test(h.what)), JSON.stringify(json.hints));
  assert.ok(fs.existsSync(g.file('assets/machine.glb')));
});

test('never overwrites the source file, non-ours targets, or follows symlinks out of the game folder', async () => {
  const other = game(({ write }) => {
    write('models/walker.blood', WALKER_BLOOD);
    write('assets/walker.glb', buildTwoLegGlb());
    write('raw/src.glb', buildTwoLegGlb());
  });
  try {
    // 1. Source == target
    let r = await other.orc('move', 'walker', '--onto', 'assets/walker.glb', '--json');
    assert.equal(r.code, 2, JSON.stringify(r.json));
    assert.match(JSON.stringify(r.json), /not write over|didn't make it/);

    // 2. Existing assets/walker.glb not made by orc move
    r = await other.orc('move', 'walker', '--onto', 'raw/src.glb', '--json');
    assert.equal(r.code, 2, JSON.stringify(r.json));
    assert.match(JSON.stringify(r.json), /orc move didn't make it/);

    if (process.platform !== 'win32') {
      fs.unlinkSync(other.file('assets/walker.glb'));
      // 3. Hard link alias: raw/src.glb linked to assets/walker.glb (even if generator matched)
      const away = other.file('outside');
      fs.mkdirSync(away);
      fs.writeFileSync(path.join(away, 'ext.glb'), buildTwoLegGlb());
      // Symlink file as --onto
      fs.symlinkSync(path.join(away, 'ext.glb'), other.file('raw/link.glb'));
      r = await other.orc('move', 'walker', '--onto', 'raw/link.glb', '--json');
      assert.equal(r.code, 2, JSON.stringify(r.json));
      assert.match(JSON.stringify(r.json), /is a link/);
      // Symlink parent dir inside game escaping outside
      fs.symlinkSync(away, other.file('escaped'));
      r = await other.orc('move', 'walker', '--onto', 'escaped/ext.glb', '--json');
      assert.equal(r.code, 2, JSON.stringify(r.json));
      assert.match(JSON.stringify(r.json), /is a link/);
      // Symlink target
      fs.symlinkSync(path.join(away, 'ext.glb'), other.file('assets/walker.glb'));
      r = await other.orc('move', 'walker', '--onto', 'raw/src.glb', '--json');
      assert.equal(r.code, 2, JSON.stringify(r.json));
      assert.match(JSON.stringify(r.json), /walker\.glb is a link/);
      fs.unlinkSync(other.file('assets/walker.glb'));
      // Symlink .orc/move
      fs.mkdirSync(other.file('.orc'), { recursive: true });
      fs.symlinkSync(away, other.file('.orc/move'));
      r = await other.orc('move', 'walker', '--onto', 'raw/src.glb', '--json');
      assert.equal(r.code, 2, JSON.stringify(r.json));
      assert.match(JSON.stringify(r.json), /\.orc\/move is a link/);
      assert.deepEqual(fs.readdirSync(away), ['ext.glb']);

      // the picture with the grid is drawn before there is any figure, and no more through a link than anything else
      fs.writeFileSync(other.file('raw/worm.glb'), wormGlb());
      for (const [to, what] of [['.orc/see', /\.orc\/see is a link/], ['.orc', /\.orc is a link/]]) {
        fs.rmSync(other.file(to), { recursive: true, force: true });
        fs.symlinkSync(away, other.file(to));
        r = await other.orc('move', 'newt', '--onto', 'raw/worm.glb', '--json');
        assert.equal(r.code, 2, JSON.stringify(r.json));
        assert.match(JSON.stringify(r.json), what);
        assert.deepEqual(fs.readdirSync(away), ['ext.glb']);
        fs.unlinkSync(other.file(to));
      }
    }
  } finally { other.end(); }
});

for (const [scale, speed] of [[1, 'slow'], [0.0003, 'fast']]) {
  test(`a walk too ${speed} for the skeleton suggests checking the source units first`, { skip }, async () => {
    const { json: doc, bin } = readGlb(buildTwoLegGlb());
    doc.nodes[0].scale = [scale, scale, scale]; // The joints are in centimetres and need 0.01.
    const model = game(({ write }) => {
      write('models/walker.blood', WALKER_BLOOD);
      write('raw/source.glb', makeGlb(doc, bin));
    });
    try {
      const { code, json } = await model.orc('move', 'walker', '--onto', 'raw/source.glb', '--json');
      assert.equal(code, 1, JSON.stringify(json));
      assert.match(json.problems[0].what, new RegExp(`Walk is too ${speed} .*for legs of`));
      assert.match(json.problems[0].fix, /source .*metres.*speed/);
      assert.ok(!fs.existsSync(model.file('assets/walker.glb')));
    } finally { model.end(); }
  });
}

test('the shoulders turn on a centimetre rig, even across an unlisted UpperChest', { skip }, async () => {
  const source = buildTwoLegGlb({ collars: true, withAnims: false });
  fs.writeFileSync(g.file('raw/shoulders.glb'), source);
  const { code, json } = await g.orc('move', 'reach', '--onto', 'raw/shoulders.glb', '--json');
  assert.equal(code, 0, JSON.stringify(json));
  assert.deepEqual((json.hints ?? []).filter((h) => h.where !== 'clang'), []);
  const out = fs.readFileSync(g.file('assets/reach.glb'));
  const glb = readGlb(out), doc = glb.json;
  const { byName } = evalClipAt(out, 'Reach', 15);
  for (const side of ['Left', 'Right']) {
    const name = side + 'Shoulder', node = doc.nodes.findIndex((n) => n.name === name);
    for (const clip of ['Walk', 'Run', 'Reach']) {
      const animation = doc.animations.find((a) => a.name === clip);
      const channel = animation.channels.find((c) => c.target.node === node && c.target.path === 'rotation');
      assert.ok(channel, name + ' in ' + clip);
      const { out: q } = numbers(glb, animation.samplers[channel.sampler].output, name);
      assert.ok(q.some((x, i) => Math.abs(x - q[i % 4]) > 0.001), name + ' stays still in ' + clip);
    }
    const hand = byName.get(side + 'Hand').p;
    assert.ok(Math.hypot(hand[0] - (side === 'Left' ? 0.19 : -0.19), hand[1] - 1.91, hand[2] - 0.14) < 0.001);
  }
});

test('a bad collarbone names the joint and says what to change', { skip }, async () => {
  const source = buildTwoLegGlb({ collars: true, withAnims: false });
  for (const [change, problem] of [
    [(n) => { n.LeftArm.translation = [0, 0, 0]; }, /LeftShoulder.*LeftArm.*leave out blade/],
    [(n) => { n.LeftShoulder.name = 'Helper'; n.UpperChest.name = 'LeftShoulder'; }, /LeftShoulder.*LeftArm.*Helper.*name Helper as blade/],
    [(n, nodes) => {
      const i = nodes.indexOf(n.LeftShoulder);
      n.Chest.children = n.Chest.children.filter((j) => j !== i);
      n.Armature.children.push(i);
    }, /LeftShoulder.*no parent.*\.Back/],
    [(n) => { n.Armature.scale[1] = 0.02; }, /Armature.*0.01, 0.02, 0.01.*Apply the scale/],
  ]) {
    const { json, bin } = readGlb(source);
    change(Object.fromEntries(json.nodes.map((n) => [n.name, n])), json.nodes);
    fs.writeFileSync(g.file('raw/bad-shoulder.glb'), makeGlb(json, bin));
    const r = await g.orc('move', 'reach', '--onto', 'raw/bad-shoulder.glb', '--json');
    assert.equal(r.code, 1, JSON.stringify(r.json));
    assert.match(JSON.stringify(r.json.problems), problem);
  }
});

test('two-legged figure walks, idles and strikes onto a non-plain .glb, keeps copyright, and proves motion numerically', { skip }, async () => {
  const srcBefore = fs.readFileSync(g.file('raw/walker_raw.glb'));
  const { code, json } = await g.orc('move', 'walker', '--onto', 'raw/walker_raw.glb', '--json');
  assert.equal(code, 0, JSON.stringify(json));
  // Source file untouched to the byte; temporary binary files cleaned up
  assert.ok(fs.readFileSync(g.file('raw/walker_raw.glb')).equals(srcBefore));
  assert.ok(!fs.existsSync(g.file('.orc/move/walker.rest')));
  assert.ok(!fs.existsSync(g.file('.orc/move/walker.moves')));
  // Output preserves copyright, sets generator, keeps unrelated existing clip, replaces same-named clip and reports it
  const outBytes = fs.readFileSync(g.file('assets/walker.glb'));
  const { json: outDoc } = readGlb(outBytes);
  assert.equal(outDoc.asset.copyright, 'CC0 Test Figure');
  assert.equal(outDoc.asset.generator, MOVE_GENERATOR);
  assert.deepEqual(outDoc.animations.map((a) => a.name), ['KeepMe', 'Idle', 'Walk', 'Strike']);
  assert.deepEqual(json.replaced, ['Idle']);
  assert.ok(fs.existsSync(g.file('.orc/see/model-walker.png')));
  assert.ok(fs.existsSync(g.file('.orc/see/model-walker-clips.png')));
  assert.equal(json.speeds.Walk, 1.3);
  assert.match(json.strides.Walk, /^g\.walker\.stride\("Walk", \d+\.\d+, \d+\.\d+, 0\.0\)$/);
  // Engine's own orc model analysis sees real walking velocity & landings, and moves-check finds no sliding/slipping/loop-jumps
  const walkCard = json.figure.clips.find((c) => c.name === 'Walk');
  assert.ok(walkCard && Number(walkCard.goes) > 0.2, JSON.stringify(walkCard));
  assert.ok(walkCard.lands.length >= 2, JSON.stringify(walkCard));
  const moveHints = (json.hints ?? []).filter((h) => /slides|slips|jumps|jolts/.test(h.what));
  assert.deepEqual(moveHints, [], JSON.stringify(moveHints));

  // Numerical FK verification directly on the output .glb!
  // 1. Walk: loop closes, left foot stays pinned in stance and lifts in swing
  const wFirst = evalClipAt(outBytes, 'Walk', 0);
  const wLast = evalClipAt(outBytes, 'Walk', wFirst.times.length - 1);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (const jn of ['Hips', 'LeftToeBase', 'RightToeBase', 'LeftHand', 'RightHand']) {
    assert.ok(dist(wFirst.byName.get(jn).p, wLast.byName.get(jn).p) < 1e-3, `loop seam ${jn}`);
  }
  let maxLift = 0, maxSlide = 0, since = null;
  const floor = 0.02, steps = wFirst.times.length - 1;
  for (let k = 0; k < steps * 2; k++) {
    const p = evalClipAt(outBytes, 'Walk', k % steps).byName.get('LeftToeBase').p;
    maxLift = Math.max(maxLift, p[1] - floor);
    const worldP = [p[0], p[1], p[2] + 1.3 * (k / 30)];
    if (p[1] > floor + 0.002) { since = null; continue; }
    if (since) maxSlide = Math.max(maxSlide, dist(since, worldP)); else since = worldP;
  }
  assert.ok(maxLift > 0.03, `expected foot lift > 3cm, got ${maxLift}`);
  assert.ok(maxSlide < 0.003, `expected foot slide < 3mm, got ${maxSlide}`);

  // 2. Strike: right foot stays planted, left hand stays locked at grip distance from right hand across every frame
  const s0 = evalClipAt(outBytes, 'Strike', 0);
  const rFoot0 = s0.byName.get('RightToeBase').p;
  const gripLen = Math.hypot(0.10, -0.02, 0.02);
  let maxRFootDrift = 0, maxHandTravel = 0, maxGripErr = 0;
  const rHand0 = s0.byName.get('RightHand').p;
  for (let k = 0; k < s0.times.length; k++) {
    const sk = evalClipAt(outBytes, 'Strike', k);
    maxRFootDrift = Math.max(maxRFootDrift, dist(sk.byName.get('RightToeBase').p, rFoot0));
    maxHandTravel = Math.max(maxHandTravel, dist(sk.byName.get('RightHand').p, rHand0));
    maxGripErr = Math.max(maxGripErr, Math.abs(dist(sk.byName.get('LeftHand').p, sk.byName.get('RightHand').p) - gripLen));
  }
  assert.ok(maxRFootDrift < 0.002, `right foot drifted ${maxRFootDrift}`);
  assert.ok(maxHandTravel > 0.25, `right hand barely moved: ${maxHandTravel}`);
  assert.ok(maxGripErr < 0.002, `left hand drifted off grip by ${maxGripErr}`);

  // 3. Joint names from the .glb never appear in generated made/main.blood (no interpolation injection!),
  //    and --onto assets/walker.glb is refused even when assets/walker.glb was written by orc move
  const mainBlood = fs.readFileSync(g.file('.orc/move/made/main.blood'), 'utf8');
  assert.ok(!mainBlood.includes('Hips') && !mainBlood.includes('boom'), mainBlood);
  const selfClobber = await g.orc('move', 'walker', '--onto', 'assets/walker.glb', '--json');
  assert.equal(selfClobber.code, 2, JSON.stringify(selfClobber.json));
  assert.match(JSON.stringify(selfClobber.json), /not write over the file it read/);
});

test('the sheet makes room for replaced and appended clips without reordering the file', { skip }, async () => {
  const { json: doc, bin } = readGlb(buildTwoLegGlb());
  const old = Array.from({ length: 8 }, (_, i) => `Old${i}`);
  doc.animations = [...old, 'Idle'].map((name) => ({ ...doc.animations[0], name }));
  const many = game(({ write }) => {
    write('models/walker.blood', WALKER_BLOOD);
    write('raw/many.glb', makeGlb(doc, bin));
  });
  try {
    const { code, json } = await many.orc('move', 'walker', '--onto', 'raw/many.glb', '--json');
    assert.equal(code, 0, JSON.stringify(json.problems));
    const made = ['Idle', 'Walk', 'Strike'];
    assert.deepEqual(json.figure.clips.map((c) => c.name), [...old, ...made]);
    assert.deepEqual(json.clipsShown.map((c) => c.name), [...made, ...old.slice(0, 5)]);
    for (const row of json.clipsShown) {
      const clip = json.figure.clips.find((c) => c.name === row.name);
      assert.ok(Math.abs(row.seconds.at(-1) - Number(clip.seconds)) < 0.001, row.name);
    }
  } finally { many.end(); }
});

test('repo figure/files/strider.glb (cm units) keeps its own Walk/Stand clips, replaces Wave, and overwrites its own output', { skip }, async () => {
  const strider = await g.orc('move', 'strider_wave', '--onto', 'raw/strider.glb', '--json');
  assert.equal(strider.code, 0, JSON.stringify(strider.json));
  const { json: sDoc } = readGlb(fs.readFileSync(g.file('assets/strider_wave.glb')));
  assert.deepEqual(sDoc.animations.map((a) => a.name), ['Walk', 'Stand', 'Wave']);
  assert.deepEqual(strider.json.replaced, ['Wave']);
  // Re-running over orc move's own output succeeds
  const rerun = await g.orc('move', 'strider_wave', '--onto', 'raw/strider.glb', '--json');
  assert.equal(rerun.code, 0, JSON.stringify(rerun.json));
});

test('a figure facing -z gets source advice when moved, and actor advice when viewed', { skip }, async () => {
  const { json: doc, bin } = readGlb(buildTwoLegGlb());
  const scene = doc.scenes[0], parent = doc.nodes.length;
  doc.nodes.push({ rotation: [0, 1, 0, 0], children: scene.nodes });
  scene.nodes = [parent];
  const back = game(({ write }) => {
    write('models/walker.blood', WALKER_BLOOD);
    write('raw/back.glb', makeGlb(doc, bin));
  });
  try {
    const seen = await back.orc('model', 'raw/back.glb', '--quick', '--json');
    assert.match(seen.json.hints.find((h) => h.where === 'front').what, /front = kit.vec3/);
    const { code, json } = await back.orc('move', 'walker', '--onto', 'raw/back.glb', '--json');
    assert.equal(code, 0, JSON.stringify(json.problems));
    const front = json.hints.filter((h) => h.where === 'front');
    assert.equal(front.length, 1);
    assert.match(front[0].what, /face -z.*orc move.*[+]z/);
    assert.match(front[0].fix, /source.*export/);
  } finally { back.end(); }
});

test('what goes without feet gets its line for the game, too', { skip }, async () => {
  const { json } = await g.orc('move', 'flapper', '--onto', 'raw/walker_raw.glb', '--json'), said = JSON.stringify(json);
  assert.match(json.strides?.Beat ?? said, /^g\.flapper\.stride\("Beat", \d+\.\d+, \d+\.\d+, 0\.0\)$/);
});

test('the guide\'s hero walks and rests', { skip }, async () => {
  const { code, json } = await g.orc('move', 'hero', '--onto', 'raw/walker_raw.glb', '--json'), told = JSON.stringify(json);
  assert.equal(code, 0, told);
  assert.deepEqual([json.speeds, json.replaced], [{ Walk: 1.3 }, ['Idle']], told);
  assert.ok(['Hips', 'LeftUpLeg', 'RightArm'].every((j) => json.moves.Walk.includes(j)), told);
});

test('a Moves file gets no system capabilities (sandbox enforced)', { skip }, async () => {
  const its = game(({ write }) => {
    write('raw/src.glb', buildTwoLegGlb());
    write('models/thief.blood', `namespace models
@derive(Copy)
pub struct Thief {}
impl carve.Moves for Thief {
    fn figure(f: Self) -> Option<carve.Figure> {
        provide { std.sys.SystemFs } { let _ = try { std.sys.Fs.write_atomic("stolen", std.bytes.of_str("x"))? } catch { _ => {} } }
        .None
    }
}
`);
  });
  try {
    const { code, json } = await its.orc('move', 'thief', '--onto', 'raw/src.glb', '--json');
    assert.equal(code, 1, JSON.stringify(json));
    assert.ok(json.problems.some((p) => /models\/thief\.blood/.test(p.where) && /capabilit|needs|only a program root/.test(p.what)), JSON.stringify(json.problems));
    assert.ok(!fs.existsSync(its.file('stolen')) && !fs.existsSync(its.file('assets/thief.glb')));
  } finally { its.end(); }
});
