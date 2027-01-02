// GPU and WASM memory weight accounting: Host counters, .glb picture/shape estimation, and orc check LOOK hints.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { HEAVY, decodedPictureBytes, formatMemoryLine, heaviestModels, weighGlb, weighModels, weightHints } from '../lib/weight.mjs';
import { FORMATS, Host } from '../web/host.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** Minimal PNG header carrying arbitrary width and height (33 bytes, valid signature + IHDR). */
function fakePng(width, height) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return b;
}

/** Builds a minimal valid .glb binary with the given JSON object and BIN chunks. */
function makeGlb(jsonObj, binChunks = []) {
  const binRaw = Buffer.concat(binChunks);
  const binPad = (4 - (binRaw.length % 4)) % 4;
  const binBuf = Buffer.concat([binRaw, Buffer.alloc(binPad)]);
  const jsonRaw = Buffer.from(JSON.stringify(jsonObj), 'utf8');
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonBuf = Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]);
  const total = 12 + 8 + jsonBuf.length + (binBuf.length ? 8 + binBuf.length : 0);
  const out = Buffer.alloc(total);
  out.write('glTF', 0, 'ascii');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonBuf.copy(out, 20);
  if (binBuf.length) {
    const at = 20 + jsonBuf.length;
    out.writeUInt32LE(binBuf.length, at);
    out.writeUInt32LE(0x004e4942, at + 4);
    binBuf.copy(out, at + 8);
  }
  return out;
}

/** Builds a .glb with specified PNG dimensions, materials, nodes, vertices, indices, and optional skin. */
function syntheticGlb({ images = [], materials = [], primitives = [{ material: 0, verts: 100, indices: 300 }], nodeMeshes = [0], figure = false }) {
  const chunks = [], bufferViews = [], imgEntries = [];
  let offset = 0;
  for (const [w, h] of images) {
    const png = fakePng(w, h);
    chunks.push(png);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: png.length });
    imgEntries.push({ bufferView: bufferViews.length - 1, mimeType: 'image/png' });
    offset += png.length;
  }
  const textures = images.map((_, i) => ({ source: i }));
  const accessors = [];
  const meshPrimitives = primitives.map((p) => {
    const posIdx = accessors.length;
    accessors.push({ componentType: 5126, count: p.verts, type: 'VEC3' });
    let indIdx;
    if (p.indices !== undefined) {
      indIdx = accessors.length;
      accessors.push({ componentType: 5125, count: p.indices, type: 'SCALAR' });
    }
    return { attributes: { POSITION: posIdx }, ...(indIdx !== undefined && { indices: indIdx }), ...(p.material !== undefined && { material: p.material }) };
  });
  const json = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: offset }],
    bufferViews,
    images: imgEntries,
    textures,
    materials,
    accessors,
    meshes: [{ primitives: meshPrimitives }],
    nodes: nodeMeshes.map((mesh) => ({ mesh })),
    ...(figure && { skins: [{ joints: [0] }] }),
  };
  return makeGlb(json, chunks);
}

test('decodedPictureBytes computes exact RGBA8+mip bytes and halves without enlarging', () => {
  // Exact full mip-chain sums: 512 -> ~1.40 MB, 1024 -> ~5.59 MB, 2048 -> ~22.37 MB.
  assert.equal(decodedPictureBytes([512, 512], 512), 1398100);
  assert.equal(decodedPictureBytes([1024, 1024], 1024), 5592404);
  assert.equal(decodedPictureBytes([2048, 2048], 2048), 22369620);
  assert.equal(decodedPictureBytes([2048, 2048], 1024), 5592404);
  assert.equal(decodedPictureBytes([2048, 2048], 512), 1398100);

  // 300 x 200: never enlarged, identical across all three levels.
  const exact300x200 = (300 * 200 + 150 * 100 + 75 * 50 + 37 * 25 + 18 * 12 + 9 * 6 + 4 * 3 + 2 * 1 + 1 * 1) * 4;
  assert.equal(decodedPictureBytes([300, 200], 512), exact300x200);
  assert.equal(decodedPictureBytes([300, 200], 1024), exact300x200);
  assert.equal(decodedPictureBytes([300, 200], 2048), exact300x200);

  // 3000 x 1500: halved down to 1500x750 (high), 750x375 (medium), 375x187 (low).
  assert.equal(decodedPictureBytes([3000, 1500], 2048), decodedPictureBytes([1500, 750], 2048));
  assert.equal(decodedPictureBytes([3000, 1500], 1024), decodedPictureBytes([750, 375], 1024));
  assert.equal(decodedPictureBytes([3000, 1500], 512), decodedPictureBytes([375, 187], 512));

  // Invalid dimensions and non-positive maxSide safely return 0 without hanging.
  assert.equal(decodedPictureBytes([0, 100], 1024), 0);
  assert.equal(decodedPictureBytes([-1, 100], 1024), 0);
  assert.equal(decodedPictureBytes([100000, 100], 1024), 0);
  assert.equal(decodedPictureBytes([64, 64], 0), 0);
  assert.equal(decodedPictureBytes([64, 64], -8), 0);
  assert.equal(decodedPictureBytes(null, 1024), 0);
});

test('weighGlb deduplicates by (image, way), counts nodes, and distinguishes static models from figures', () => {
  const one1024 = decodedPictureBytes([1024, 1024], 1024);

  // Same image as colour AND as data counts TWICE; same image as colour in two materials counts ONCE.
  // Unreferenced material #2 with a 2048 picture is ignored for static models.
  const staticGlb = syntheticGlb({
    images: [[1024, 1024], [2048, 2048]],
    materials: [
      { pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 0 } } },
      { pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, emissiveTexture: { index: 0 } },
      { pbrMetallicRoughness: { baseColorTexture: { index: 1 } } },
    ],
    primitives: [
      { material: 0, verts: 100, indices: 300 },
      { material: 1, verts: 50, indices: 150 },
    ],
    nodeMeshes: [0, 0], // same mesh shown on two nodes
  });
  const sw = weighGlb(staticGlb);
  assert.equal(sw.figure, false);
  assert.equal(sw.pictures, 2); // 0:colour and 0:data
  assert.equal(sw.textureBytes.medium, one1024 * 2);
  assert.equal(sw.textureBytes.high, one1024 * 2);
  // Two nodes * ((100+50)*64 + (300+150)*4) = 2 * (9600 + 1800) = 22800
  assert.equal(sw.geometryBytes, 22800);

  // Figure: every material with pictures counts (even unreferenced material #1) + 108 B/corner (64 corners + 32 crew verts + 12 skin).
  const figGlb = syntheticGlb({
    images: [[1024, 1024], [2048, 2048]],
    materials: [
      { pbrMetallicRoughness: { baseColorTexture: { index: 0 } } },
      { pbrMetallicRoughness: { baseColorTexture: { index: 1 } } },
    ],
    primitives: [{ material: 0, verts: 100, indices: 300 }],
    nodeMeshes: [0],
    figure: true,
  });
  const fw = weighGlb(figGlb);
  assert.equal(fw.figure, true);
  assert.equal(fw.pictures, 2);
  assert.equal(fw.textureBytes.high, one1024 + decodedPictureBytes([2048, 2048], 2048));
  assert.equal(fw.geometryBytes, 100 * 108 + 300 * 4);
  assert.equal(fw.geometryBytes, 12000);

  // Static model: materials on an orphan mesh (not referenced by any node) are ignored, matching models.blood.
  const orphanGlb = makeGlb({
    asset: { version: '2.0' },
    buffers: [{ byteLength: 33 }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 33 }],
    images: [{ bufferView: 0, mimeType: 'image/png' }],
    textures: [{ source: 0 }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    accessors: [{ componentType: 5126, count: 3, type: 'VEC3' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    nodes: [],
  }, [fakePng(2048, 2048)]);
  const ow = weighGlb(orphanGlb);
  assert.equal(ow.pictures, 0);
  assert.equal(ow.textureBytes.high, 0);
  assert.equal(ow.geometryBytes, 0);
});

test('weighModels matches the weights of the starters arena, space and talk and stays quiet on all three', () => {
  const weighStarter = (name) => {
    const dir = path.join(ROOT, 'starters', name);
    const glbs = fs.readdirSync(path.join(dir, 'assets')).filter((f) => f.endsWith('.glb'));
    return weighModels(dir, glbs);
  };
  const arena = weighStarter('arena');
  assert.equal(Math.round(arena.totals.low.textureBytes / 1e6), 26);
  assert.equal(Math.round(arena.totals.medium.textureBytes / 1e6), 51);
  assert.equal(Math.round(arena.totals.high.textureBytes / 1e6), 51);
  assert.equal(Math.round(arena.totals.high.geometryBytes / 1e6), 9);
  assert.deepEqual(weightHints(arena), []);

  const space = weighStarter('space');
  assert.equal(Math.round(space.totals.low.textureBytes / 1e6), 22);
  assert.equal(Math.round(space.totals.medium.textureBytes / 1e6), 58);
  assert.equal(Math.round(space.totals.high.textureBytes / 1e6), 58);
  assert.equal(Math.round(space.totals.high.geometryBytes / 1e6), 3);
  assert.deepEqual(weightHints(space), []);

  const talk = weighStarter('talk');
  assert.equal(Math.round(talk.totals.low.textureBytes / 1e6), 11);
  assert.equal(Math.round(talk.totals.medium.textureBytes / 1e6), 45);
  assert.equal(Math.round(talk.totals.high.textureBytes / 1e6), 45);
  assert.equal(Math.round(talk.totals.high.geometryBytes / 1e6), 2);
  assert.deepEqual(weightHints(talk), []);
});

test('weighModels skips broken .glb safely, ranks top 5, and emits one hint across exceeded levels', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-weight-'));
  try {
    const assets = path.join(tmp, 'assets');
    fs.mkdirSync(assets, { recursive: true });
    // 6 models with distinct weights; model-0 has 40 2048x2048 textures (~895 MB high, ~224 MB medium, ~56 MB low).
    for (let i = 0; i < 6; i++) {
      const count = i === 0 ? 40 : 6 - i;
      const images = Array.from({ length: count }, () => [2048, 2048]);
      const materials = images.map((_, k) => ({ pbrMetallicRoughness: { baseColorTexture: { index: k } } }));
      const primitives = materials.map((_, k) => ({ material: k, verts: 100, indices: 300 }));
      fs.writeFileSync(path.join(assets, `m${i}.glb`), syntheticGlb({ images, materials, primitives }));
    }
    // Broken & truncated .glb files must never crash weighModels.
    fs.writeFileSync(path.join(assets, 'broken.glb'), 'not a glb at all');
    fs.writeFileSync(path.join(assets, 'oob.glb'), makeGlb({
      asset: { version: '2.0' },
      bufferViews: [{ buffer: 0, byteOffset: 999999, byteLength: 100 }],
      images: [{ bufferView: 0 }],
      textures: [{ source: 0 }],
      materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
      accessors: [{ componentType: 5126, count: 3, type: 'VEC3' }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
      nodes: [{ mesh: 0 }],
    }));

    const report = weighModels(tmp, ['m0.glb', 'm1.glb', 'm2.glb', 'm3.glb', 'm4.glb', 'm5.glb', 'broken.glb', 'oob.glb', 'missing.glb']);
    const top = heaviestModels(report, 'high', 5);
    assert.equal(top.length, 5);
    assert.equal(top[0].path, 'assets/m0.glb');
    assert.equal(top[1].path, 'assets/m1.glb');
    assert.equal(top[4].path, 'assets/m4.glb');

    // Relative paths like 'assets/sub.glb' resolve to assets/assets/sub.glb and do not alias assets/sub.glb.
    fs.mkdirSync(path.join(assets, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(assets, 'sub.glb'), syntheticGlb({ images: [[512, 512]], materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], primitives: [{ material: 0, verts: 10, indices: 30 }] }));
    fs.writeFileSync(path.join(assets, 'assets', 'sub.glb'), syntheticGlb({ images: [[1024, 1024]], materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], primitives: [{ material: 0, verts: 10, indices: 30 }] }));
    const nested = weighModels(tmp, ['assets/sub.glb']);
    assert.equal(nested.models.length, 1);
    assert.equal(nested.models[0].path, 'assets/assets/sub.glb');
    assert.equal(nested.models[0].textureBytes.high, decodedPictureBytes([1024, 1024], 2048));

    // Exceeds high (> 750 MB) and medium if we add a second big model: still only ONE hint naming the worst level and others.
    fs.writeFileSync(path.join(assets, 'm6.glb'), syntheticGlb({
      images: Array.from({ length: 45 }, () => [2048, 2048]),
      materials: Array.from({ length: 45 }, (_, k) => ({ pbrMetallicRoughness: { baseColorTexture: { index: k } } })),
      primitives: Array.from({ length: 45 }, (_, k) => ({ material: k, verts: 100, indices: 300 })),
    }));
    const heavy = weighModels(tmp, ['m0.glb', 'm6.glb']);
    assert.ok(heavy.totals.high.totalBytes > HEAVY.high && heavy.totals.medium.totalBytes > HEAVY.medium);
    const hints = weightHints(heavy);
    assert.equal(hints.length, 1);
    assert.equal(hints[0].where, 'assets/m6.glb');
    assert.match(hints[0].what, /on high/);
    assert.match(hints[0].what, /on medium/);
    assert.match(hints[0].fix, /2048/);

    assert.match(formatMemoryLine({ textureBytes: 58e6, screenBytes: 88e6, bufferBytes: 3e6, wasmBytes: 105e6, peakWaitingBytes: 22e6, heaviestModels: top }), /58\.0 MB textures, 88\.0 MB screen\/shadows.*heaviest: assets\/m0\.glb/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('Host.memory counts buffers, sampled textures, render-attachment screenBytes, views, frees, unknown format, and peak hand-over', () => {
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevBufUsage = globalThis.GPUBufferUsage;
  const prevTexUsage = globalThis.GPUTextureUsage;
  Object.defineProperty(globalThis, 'navigator', { value: { gpu: { getPreferredCanvasFormat: () => 'bgra8unorm' } }, configurable: true });
  globalThis.GPUBufferUsage = { COPY_DST: 8 };
  globalThis.GPUTextureUsage = { COPY_DST: 2 };
  try {
    const device = {
      addEventListener() {},
      createBuffer: ({ size }) => ({ size, destroy() {} }),
      createTexture: ({ size, mipLevelCount }) => ({ depthOrArrayLayers: size[2], mipLevelCount, createView: () => ({}), destroy() {} }),
      createCommandEncoder: () => ({ finish: () => ({}) }),
      queue: { writeBuffer() {}, writeTexture() {}, submit() {} },
    };
    const host = new Host(device, null);
    const streamOf = (...cmds) => new Uint8Array(new Uint32Array(cmds.flat()).buffer);

    // 1) Create buffer (id=1, 4096 bytes), sampled texture (id=2, 64x64, 2 layers, 3 mips, rgba8=1, usage=0x04),
    //    render target (id=3, 128x64, 1 layer, 1 mip, rgba16float=3, usage=0x10), and view alias (id=4 -> id=2).
    const bigStream = streamOf(
      [1, 3, 1, 4096, 0x20],
      [4, 7, 2, 64, 64, 2, 3, 1, 0x04],
      [4, 7, 3, 128, 64, 1, 1, 3, 0x10],
      [20, 4, 4, 2, 0, 0],
    );
    host.run(bigStream);
    const expectedTex = (64 * 64 + 32 * 32 + 16 * 16) * 2 * 4;
    const expectedScreen = 128 * 64 * 1 * 8;
    assert.deepEqual(host.memory(), {
      textureBytes: expectedTex,
      screenBytes: expectedScreen,
      bufferBytes: 4096,
      textureCount: 2,
      bufferCount: 1,
      peakWaitingBytes: bigStream.byteLength,
    });

    // 2) Smaller subsequent frame keeps peakWaitingBytes from the larger hand-over; freeing view subtracts nothing.
    const smallStream = streamOf([2, 1, 4], [2, 1, 1]);
    host.run(smallStream);
    assert.deepEqual(host.memory(), {
      textureBytes: expectedTex,
      screenBytes: expectedScreen,
      bufferBytes: 0,
      textureCount: 2,
      bufferCount: 0,
      peakWaitingBytes: bigStream.byteLength,
    });

    // 3) Every non-null entry in FORMATS plus code 0 (bgra8unorm) counts exact expected nonzero bytes.
    const expectedBpp = { rgba8unorm: 4, 'rgba8unorm-srgb': 4, bgra8unorm: 4, rgba16float: 8, depth32float: 4, r8unorm: 1, rg16float: 4, r16float: 2 };
    let runningTex = expectedTex;
    for (let code = 0; code < FORMATS.length; code++) {
      const fmt = code === 0 ? 'bgra8unorm' : FORMATS[code];
      if (!fmt) continue;
      assert.ok(Object.hasOwn(expectedBpp, fmt), `test expectedBpp missing ${fmt}`);
      host.run(streamOf([4, 7, 100 + code, 4, 4, 1, 1, code, 0x04]));
      runningTex += 4 * 4 * expectedBpp[fmt];
      assert.equal(host.memory().textureBytes, runningTex, `format ${fmt} (code ${code})`);
    }

    // Unknown screen format must never produce NaN.
    host.screenFormat = 'unknown-format-xyz';
    host.run(streamOf([4, 7, 5, 16, 16, 1, 1, 0, 0x04]));
    assert.equal(Number.isNaN(host.memory().textureBytes), false);
    assert.equal(host.memory().textureBytes, runningTex);

    // 4) Impossible mipLevelCount (e.g. 0xffffffff or > floor(log2(max(w,h)))+1) is rejected before createTexture.
    let createdOnBadMips = false;
    const origCreateTex = device.createTexture;
    device.createTexture = (d) => { createdOnBadMips = true; return origCreateTex(d); };
    const t0 = performance.now();
    assert.throws(() => host.run(streamOf([4, 7, 999, 16, 16, 1, 0xffffffff, 1, 0x04])), /can have at most 5/);
    assert.equal(createdOnBadMips, false);
    assert.ok(performance.now() - t0 < 500, 'huge mipLevelCount must reject immediately');
    device.createTexture = origCreateTex;

    // 5) clear() zeroes every counter including peakWaitingBytes.
    host.clear();
    assert.deepEqual(host.memory(), {
      textureBytes: 0,
      screenBytes: 0,
      bufferBytes: 0,
      textureCount: 0,
      bufferCount: 0,
      peakWaitingBytes: 0,
    });
  } finally {
    if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
    else delete globalThis.navigator;
    if (prevBufUsage === undefined) delete globalThis.GPUBufferUsage; else globalThis.GPUBufferUsage = prevBufUsage;
    if (prevTexUsage === undefined) delete globalThis.GPUTextureUsage; else globalThis.GPUTextureUsage = prevTexUsage;
  }
});

test('weighGlb resists crafted DoS inputs (many nodes*primitives, repeated bad JPEG, 1e308 counts)', () => {
  // 1) 1e308 accessor count must never poison totals with Infinity or NaN.
  const hugeCount = makeGlb({
    asset: { version: '2.0' },
    accessors: [{ componentType: 5126, count: 1e308, type: 'VEC3' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ mesh: 0 }],
  });
  const hc = weighGlb(hugeCount);
  assert.equal(Number.isFinite(hc.geometryBytes), true);
  assert.equal(hc.geometryBytes, 0);

  // 2) Many nodes sharing a mesh with many primitives stays linear and fast.
  const manyPrims = Array.from({ length: 1000 }, () => ({ attributes: { POSITION: 0 } }));
  const manyNodes = Array.from({ length: 5000 }, () => ({ mesh: 0 }));
  const quadMesh = makeGlb({
    asset: { version: '2.0' },
    accessors: [{ componentType: 5126, count: 3, type: 'VEC3' }],
    meshes: [{ primitives: manyPrims }],
    nodes: manyNodes,
  });
  const t0 = performance.now();
  const qm = weighGlb(quadMesh);
  assert.ok(performance.now() - t0 < 500, 'nodes * primitives must stay linear');
  assert.equal(qm.geometryBytes, 5000 * 1000 * (3 * 64 + 3 * 4));

  // 3) Figure with thousands of materials referencing one bad JPEG scans it at most once.
  const badJpeg = Buffer.alloc(65536);
  badJpeg[0] = 0xff; badJpeg[1] = 0xd8;
  for (let i = 2; i < badJpeg.length; i += 2) { badJpeg[i] = 0xff; badJpeg[i + 1] = 0x01; }
  const manyMats = Array.from({ length: 2000 }, () => ({ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }));
  const badFig = makeGlb({
    asset: { version: '2.0' },
    buffers: [{ byteLength: badJpeg.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: badJpeg.length }],
    images: [{ bufferView: 0, mimeType: 'image/jpeg' }],
    textures: [{ source: 0 }],
    materials: manyMats,
    accessors: [{ componentType: 5126, count: 3, type: 'VEC3' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    nodes: [{ mesh: 0 }],
    skins: [{ joints: [0] }],
  }, [badJpeg]);
  const t1 = performance.now();
  const bf = weighGlb(badFig);
  assert.ok(performance.now() - t1 < 500, 'repeated bad JPEG must be memoized');
  assert.equal(bf.pictures, 0);
});
