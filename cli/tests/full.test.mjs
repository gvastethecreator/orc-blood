// Out-of-memory classification, plain-language stop screens, GPU OOM deduplication, and tool enrichment (#27).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { launch } from '../lib/browser.mjs';
import { oneFileWithReport } from '../lib/onefile.mjs';
import { formatPlayMemory, runPlay } from '../lib/run.mjs';
import { enrichMemoryProblem } from '../lib/stage.mjs';
import { HEAVY } from '../lib/weight.mjs';
import { Game, Instance, runJob } from '../web/game.js';
import { Host } from '../web/host.js';
import { CARD_LIMIT, WASM_MEMORY_HIGH, formatBytesNote, lowerQualityUrl, stopScreen } from '../web/memory.js';
import { readPlay } from '../web/play.js';
import { game } from './kit.mjs';
import { APART, interrupt } from './windows.mjs';

const ORC = path.join(import.meta.dirname, '../orc.mjs');

/** Unsigned and signed LEB128 encoders for small WASM builders. */
function leb(n) {
  const out = [];
  do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n);
  return out;
}
function sleb(n) {
  const out = [];
  for (;;) {
    let b = n & 0x7f;
    n >>= 7;
    if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { out.push(b); return out; }
    out.push(b | 0x80);
  }
}
function section(id, body) { return [id, ...leb(body.length), ...body]; }
function str(s) { const b = [...Buffer.from(s, 'utf8')]; return [...leb(b.length), ...b]; }

/** 31-byte WASM module whose exported `recurse` calls itself infinitely (triggers JS RangeError stack overflow). */
function recursionModule() {
  const bytes = new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, [1, 0x60, 0, 0]),                        // type 0: () -> ()
    ...section(3, [1, 0]),                                 // func 0: type 0
    ...section(7, [1, ...str('recurse'), 0x00, 0]),        // export "recurse" -> func 0
    ...section(10, [1, 4, 0, 0x10, 0, 0x0b]),              // code: call 0; end
  ]);
  return new WebAssembly.Module(bytes);
}

/** Minimal valid WASM game module with `pages` of linear memory (each 65536 B) whose `orc_step` traps with code `7` on step 1. */
function trappingGameModule(pages) {
  const about = '{"name":"Trap","mouse":"none","actions":[{"name":"right","keys":["KeyD"]}]}';
  const nums = 'state playing\n';
  // Data laid out in linear memory: [0..4] trap code 7, [16..] about, [256..] nums.
  const dataBytes = (offset, buf) => [0, 0x41, ...sleb(offset), 0x0b, ...leb(buf.length), ...buf];
  const writeOut = (src, len) => [
    // copy src..src+len into out (arg0) if room (arg1) >= len; return len
    0,
    0x20, 1, 0x41, ...sleb(len), 0x49,                      // local.get 1; i32.const len; i32.lt_u
    0x04, 0x40, 0x41, ...sleb(len), 0x0f, 0x0b,             // if (room < len) return len
    0x20, 0, 0x41, ...sleb(src), 0x41, ...sleb(len), 0xfc, 10, 0, 0, // memory.copy(out, src, len)
    0x41, ...sleb(len), 0x0b,
  ];
  const writeOutH = (src, len) => [
    // same but first arg is h: i64, then out: i32 (1), room: i32 (2)
    0,
    0x20, 2, 0x41, ...sleb(len), 0x49,
    0x04, 0x40, 0x41, ...sleb(len), 0x0f, 0x0b,
    0x20, 1, 0x41, ...sleb(src), 0x41, ...sleb(len), 0xfc, 10, 0, 0,
    0x41, ...sleb(len), 0x0b,
  ];
  // Types:
  // 0: () -> i32                  (orc_abi, __blood_last_trap_ptr)
  // 1: (i32, i32) -> i32          (orc_about, blood_alloc)
  // 2: (i64, i32) -> i64          (orc_new)
  // 3: (i64, i32, f32, f32, f32, f32, f32) -> () (orc_step)
  // 4: (i64, i32, i32, f32) -> () (orc_draw)
  // 5: (i64, i32, i32) -> i32     (orc_commands, orc_numbers, orc_camera, orc_problem)
  // 6: (i64) -> ()                (orc_clear, orc_free)
  // 7: (i32, i32) -> ()           (blood_free)
  const types = [
    8,
    0x60, 0, 1, 0x7f,
    0x60, 2, 0x7f, 0x7f, 1, 0x7f,
    0x60, 2, 0x7e, 0x7f, 1, 0x7e,
    0x60, 7, 0x7e, 0x7f, 0x7d, 0x7d, 0x7d, 0x7d, 0x7d, 0,
    0x60, 4, 0x7e, 0x7f, 0x7f, 0x7d, 0,
    0x60, 3, 0x7e, 0x7f, 0x7f, 1, 0x7f,
    0x60, 1, 0x7e, 0,
    0x60, 2, 0x7f, 0x7f, 0,
  ];
  // Functions:
  // 0: orc_abi () -> 1
  // 1: __blood_last_trap_ptr () -> 4 (trap code 7 lives at offset 4)
  // 2: orc_about (out, room) -> about.length
  // 3: blood_alloc (size, align) -> 1024
  // 4: orc_new (seed, level) -> 1n
  // 5: orc_step (...) -> unreachable (trap code 7)
  // 6: orc_draw (...) -> nop
  // 7: orc_commands -> 0
  // 8: orc_numbers -> nums.length
  // 9: orc_camera -> 11
  // 10: orc_problem -> 0
  // 11: orc_clear -> nop
  // 12: orc_free -> nop
  // 13: blood_free -> nop
  const funcs = [14, 0, 0, 1, 1, 2, 3, 4, 5, 5, 5, 5, 6, 6, 7];
  const exports = [
    15,
    ...str('memory'), 0x02, 0,
    ...str('orc_abi'), 0x00, 0,
    ...str('__blood_last_trap_ptr'), 0x00, 1,
    ...str('orc_about'), 0x00, 2,
    ...str('blood_alloc'), 0x00, 3,
    ...str('orc_new'), 0x00, 4,
    ...str('orc_step'), 0x00, 5,
    ...str('orc_draw'), 0x00, 6,
    ...str('orc_commands'), 0x00, 7,
    ...str('orc_numbers'), 0x00, 8,
    ...str('orc_camera'), 0x00, 9,
    ...str('orc_problem'), 0x00, 10,
    ...str('orc_clear'), 0x00, 11,
    ...str('orc_free'), 0x00, 12,
    ...str('blood_free'), 0x00, 13,
  ];
  const body = (b) => [...leb(b.length), ...b];
  const codes = [
    14,
    ...body([0, 0x41, 1, 0x0b]),                           // 0: orc_abi
    ...body([0, 0x41, 4, 0x0b]),                           // 1: __blood_last_trap_ptr -> 4
    ...body(writeOut(16, about.length)),                   // 2: orc_about
    ...body([0, 0x41, ...sleb(1024), 0x0b]),                // 3: blood_alloc -> 1024
    ...body([0, 0x42, 1, 0x0b]),                           // 4: orc_new -> 1n
    ...body([0, 0x00, 0x0b]),                              // 5: orc_step -> unreachable
    ...body([0, 0x0b]),                                    // 6: orc_draw
    ...body([0, 0x41, 0, 0x0b]),                           // 7: orc_commands
    ...body(writeOutH(256, nums.length)),                  // 8: orc_numbers
    ...body([0, 0x41, 11, 0x0b]),                          // 9: orc_camera
    ...body([0, 0x41, 0, 0x0b]),                           // 10: orc_problem
    ...body([0, 0x0b]),                                    // 11: orc_clear
    ...body([0, 0x0b]),                                    // 12: orc_free
    ...body([0, 0x0b]),                                    // 13: blood_free
  ];
  const trapWord = [7, 0, 0, 0];
  const data = [
    3,
    ...dataBytes(4, trapWord),
    ...dataBytes(16, [...Buffer.from(about, 'utf8')]),
    ...dataBytes(256, [...Buffer.from(nums, 'utf8')]),
  ];
  const bytes = new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, types),
    ...section(3, funcs),
    ...section(5, [1, 0x00, ...leb(pages)]),               // memory min=pages
    ...section(7, exports),
    ...section(10, codes),
    ...section(11, data),
  ]);
  return new WebAssembly.Module(bytes);
}

/** Minimal WASM module with `pages` of memory whose `orc_run_job` traps with code `7` (for testing worker.js). */
function trappingWorkerBytes(pages) {
  // Types: 0: () -> i32 (__blood_last_trap_ptr), 1: (i32, i32) -> i32 (blood_alloc), 2: (i32, i32) -> () (blood_free), 3: (i32, i32, i32, i32) -> i32 (orc_run_job)
  const types = [4, 0x60, 0, 1, 0x7f, 0x60, 2, 0x7f, 0x7f, 1, 0x7f, 0x60, 2, 0x7f, 0x7f, 0, 0x60, 4, 0x7f, 0x7f, 0x7f, 0x7f, 1, 0x7f];
  const funcs = [4, 0, 1, 2, 3];
  const exports = [5, ...str('memory'), 0x02, 0, ...str('__blood_last_trap_ptr'), 0x00, 0, ...str('blood_alloc'), 0x00, 1, ...str('blood_free'), 0x00, 2, ...str('orc_run_job'), 0x00, 3];
  const body = (b) => [...leb(b.length), ...b];
  const codes = [4, ...body([0, 0x41, 4, 0x0b]), ...body([0, 0x41, ...sleb(1024), 0x0b]), ...body([0, 0x0b]), ...body([0, 0x00, 0x0b])];
  const data = [1, 0, 0x41, 4, 0x0b, 4, 7, 0, 0, 0];
  return new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, ...section(1, types), ...section(3, funcs), ...section(5, [1, 0x00, ...leb(pages)]), ...section(7, exports), ...section(10, codes), ...section(11, data)]);
}

test('CARD_LIMIT stays aligned with HEAVY thresholds in weight.mjs', () => {
  assert.deepEqual(CARD_LIMIT, [HEAVY.low, HEAVY.medium, HEAVY.high]);
});

test('endless WASM recursion throws RangeError inside call and is NOT classified as memory', () => {
  const inst = new Instance(recursionModule());
  assert.throws(() => inst.call('recurse'), (e) => {
    assert.equal(e.name, 'GameError');
    assert.equal(e.kind, 'trap');
    assert.equal(Boolean(e.memory), false, 'stack overflow must not be flagged as memory');
    assert.match(e.message, /stopped inside recurse/);
    assert.doesNotMatch(e.message, /out of memory/i);
    return true;
  });
});

test('trap code 7 below 512 MB keeps raw trap code 7 and calls ZERO WASM exports after trapping', () => {
  const buf = new ArrayBuffer(200 * 1024 * 1024); // 200 MB (< 512 MB)
  new Uint32Array(buf, 16, 1)[0] = 7;
  let trapped = false;
  const calledAfterTrap = [];
  const orig = WebAssembly.Instance;
  WebAssembly.Instance = function FakeInstance() {
    return {
      exports: {
        memory: { buffer: buf },
        __blood_last_trap_ptr: () => { if (trapped) calledAfterTrap.push('__blood_last_trap_ptr'); return 16; },
        orc_commands: () => { if (trapped) calledAfterTrap.push('orc_commands'); return 100e6; },
        orc_file: () => { trapped = true; throw new WebAssembly.RuntimeError('unreachable'); },
      },
    };
  };
  let inst;
  try { inst = new Instance({}); } finally { WebAssembly.Instance = orig; }
  assert.equal(inst.trapPtr, 16, 'trap pointer cached once at init while healthy');
  assert.throws(() => inst.call('orc_file'), (e) => {
    assert.equal(e.name, 'GameError');
    assert.equal(e.kind, 'trap');
    assert.equal(Boolean(e.memory), false, '200 MB trap code 7 stays a normal trap');
    assert.match(e.message, /trap code 7/);
    return true;
  });
  assert.deepEqual(calledAfterTrap, [], 'must not invoke any WASM export (including __blood_last_trap_ptr or orc_commands) after trap');

  // Missing, zero, out-of-bounds, unaligned, or throwing __blood_last_trap_ptr at init degrades cleanly to trapPtr = 0.
  for (const getter of [undefined, () => 0, () => 999999999, () => 3, () => { throw new Error('boom'); }]) {
    WebAssembly.Instance = function BadPtrInstance() {
      return { exports: { memory: { buffer: new ArrayBuffer(65536) }, ...(getter ? { __blood_last_trap_ptr: getter } : {}) } };
    };
    try { assert.equal(new Instance({}).trapPtr, 0); } finally { WebAssembly.Instance = orig; }
  }
});

test('trap code 7 at or above 512 MB reads cached trapPtr from grown memory.buffer without calling any export', () => {
  const mem = new WebAssembly.Memory({ initial: 1 });
  let trapped = false;
  const calledAfterTrap = [];
  const orig = WebAssembly.Instance;
  WebAssembly.Instance = function FakeInstance() {
    return {
      exports: {
        memory: mem,
        __blood_last_trap_ptr: () => { if (trapped) calledAfterTrap.push('__blood_last_trap_ptr'); return 16; },
        orc_file: () => {
          mem.grow(8191); // grows to 8192 pages = 536.9 MB (>= 512 MB), detaching old ArrayBuffer
          new Uint32Array(mem.buffer, 16, 1)[0] = 7;
          trapped = true;
          throw new WebAssembly.RuntimeError('unreachable');
        },
      },
    };
  };
  let inst;
  try { inst = new Instance({}); } finally { WebAssembly.Instance = orig; }
  assert.throws(() => inst.call('orc_file'), (e) => {
    assert.equal(e.name, 'GameError');
    assert.equal(e.kind, 'trap');
    assert.equal(e.memory, true);
    assert.ok(e.wasmBytes >= WASM_MEMORY_HIGH);
    assert.match(e.message, /ran out of memory inside orc_file \(537 MB wasm\)/);
    assert.match(e.fix, /orc see --json/);
    return true;
  });
  assert.deepEqual(calledAfterTrap, []);
});

test('blood_alloc returning 0, JS copy RangeError, and WebAssembly.Instance RangeError flag memory: true', () => {
  // 1. blood_alloc returns 0
  const inst = Object.create(Instance.prototype);
  inst.e = { memory: { buffer: new ArrayBuffer(64 * 1024 * 1024) }, blood_alloc: () => 0 };
  assert.throws(() => inst.alloc(1024), (e) => e.name === 'GameError' && e.kind === 'trap' && e.memory === true && /out of memory/.test(e.message));

  // 2. JS copy RangeError inside taken(), draw(), and runJob()
  const g = Object.create(Game.prototype);
  g.i = {
    memoryBytes: () => 128e6,
    alloc: () => 16,
    call: (name) => (name === 'orc_commands' ? 16 : 0),
    bytes: () => ({ byteLength: 32e6, slice: () => { throw new RangeError('Array buffer allocation failed'); } }),
    receive: () => ({ byteLength: 32e6, slice: () => { throw new RangeError('Array buffer allocation failed'); } }),
  };
  assert.throws(() => g.taken(), (e) => e.name === 'GameError' && e.kind === 'trap' && e.memory === true && /not enough memory to copy drawing commands/.test(e.message));
  assert.throws(() => g.draw(640, 360), (e) => e.name === 'GameError' && e.kind === 'trap' && e.memory === true && /not enough memory to copy drawing commands/.test(e.message));
  assert.throws(() => runJob({
    memoryBytes: () => 64e6,
    alloc: () => 16,
    bytes: () => ({ set: () => {} }),
    receive: () => ({ byteLength: 16e6, slice: () => { throw new RangeError('Array buffer allocation failed'); } }),
    call: () => 0,
  }, new Uint8Array(4)), (e) => e.name === 'GameError' && e.kind === 'trap' && e.memory === true && /decoded picture/.test(e.message));

  // 3. WebAssembly.Instance RangeError on instantiation
  const orig = WebAssembly.Instance;
  WebAssembly.Instance = function FakeInstance() { throw new RangeError('WebAssembly.Instance(): Out of memory'); };
  try {
    assert.throws(() => new Instance({}), (e) => e.name === 'GameError' && e.kind === 'trap' && e.memory === true && /not enough memory to start the game/.test(e.message));
  } finally { WebAssembly.Instance = orig; }
});

test('worker memory error judges worker memory and maps to plain player stop screen', () => {
  const workerInst = Object.create(Instance.prototype);
  const buf = new ArrayBuffer(520 * 1024 * 1024); // worker's own memory >= 512 MB
  new Uint32Array(buf, 32, 1)[0] = 7;
  workerInst.trapPtr = 32;
  workerInst.room = 64;
  workerInst.out = 128;
  workerInst.e = {
    memory: { buffer: buf },
    blood_alloc: () => 64,
    blood_free: () => {},
    orc_run_job: () => { throw new WebAssembly.RuntimeError('unreachable'); },
  };
  let caught = null;
  try { runJob(workerInst, new Uint8Array([1, 2, 3, 4])); } catch (e) { caught = e; }
  assert.ok(caught && caught.memory === true && caught.wasmBytes === buf.byteLength);
  const screen = stopScreen({ kind: caught.kind, memory: caught.memory, level: 1, href: 'http://127.0.0.1:4710/?seed=7&level=medium', message: caught.message });
  assert.equal(screen.title, 'The game ran out of memory');
  assert.doesNotMatch(screen.text, /orc_run_job|trap code|545/i);
  assert.equal(screen.link?.href, 'http://127.0.0.1:4710/?seed=7&level=low');
});

test('orc play on a memory trap still names the step and held keys', async () => {
  // 8000 pages = 524,288,000 bytes (>= 512e6), virtual zero-pages only.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-play-oom-'));
  try {
    const mod = trappingGameModule(8000);
    const play = readPlay('hold right 3\nexpect state = playing\n');
    assert.deepEqual(play.wrong, []);
    const r = await runPlay(dir, mod, play, { name: 'plays/oom.play' });
    assert.equal(r.verdict, 'fail');
    assert.equal(r.problems.length, 1, JSON.stringify(r.problems));
    assert.match(r.problems[0].what, /ran out of memory inside orc_step/);
    assert.match(r.problems[0].what, /\(step 0, with right held\)/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Host emits GPUOutOfMemoryError once, suppresses follow-on flood, and resets on clear()', () => {
  class GPUOutOfMemoryError { constructor(message) { this.message = message; } }
  class GPUValidationError { constructor(message) { this.message = message; } }
  let listener = null;
  const device = { addEventListener: (ev, fn) => { if (ev === 'uncapturederror') listener = fn; } };
  const origGpu = navigator.gpu;
  Object.defineProperty(navigator, 'gpu', { value: { getPreferredCanvasFormat: () => 'bgra8unorm' }, configurable: true });
  try {
    const seen = [];
    const host = new Host(device, null, (p) => seen.push(p));
    listener({ error: new GPUOutOfMemoryError('Out of VRAM allocating 2048x2048 texture') });
    for (let i = 0; i < 60; i++) listener({ error: new GPUValidationError(`Invalid texture ${i} due to previous error`) });
    assert.equal(seen.length, 1, 'follow-on validation flood must be suppressed');
    assert.deepEqual(seen[0], { kind: 'card', memory: true, text: 'Out of VRAM allocating 2048x2048 texture' });
    // Resetting clears the suppression latch for a fresh run.
    host.clear();
    listener({ error: new GPUValidationError('normal validation error after clear') });
    assert.equal(seen.length, 2);
    assert.equal(Boolean(seen[1].memory), false);
  } finally {
    Object.defineProperty(navigator, 'gpu', { value: origGpu, configurable: true });
  }
});

test('lowerQualityUrl preserves seed/other params, replaces level, and rejects non-navigable URLs', () => {
  assert.equal(lowerQualityUrl('https://example.com/game/?seed=7&level=high&foo=bar#play'), 'https://example.com/game/?seed=7&level=low&foo=bar#play');
  assert.equal(lowerQualityUrl('http://127.0.0.1:4710/?seed=99'), 'http://127.0.0.1:4710/?seed=99&level=low');
  assert.equal(lowerQualityUrl('file:///tmp/publish.html?level=medium&seed=3'), 'file:///tmp/publish.html?level=low&seed=3');
  assert.equal(lowerQualityUrl('about:srcdoc'), null);
  assert.equal(lowerQualityUrl('blob:https://example.com/1234'), null);
  assert.equal(lowerQualityUrl(''), null);
});

test('stopScreen wording for GPU OOM, WASM OOM, low level, and device.lost thresholds', () => {
  // GPU OOM on medium: plain text, clickable link, no raw "?level=low" to type.
  const gpuMed = stopScreen({ kind: 'card', memory: true, level: 1, href: 'http://127.0.0.1:4710/?seed=5' });
  assert.equal(gpuMed.title, 'Not enough graphics memory');
  assert.doesNotMatch(gpuMed.text, /\?level=low/);
  assert.equal(gpuMed.link?.label, 'Open in lower quality');
  assert.equal(gpuMed.link?.href, 'http://127.0.0.1:4710/?seed=5&level=low');

  // GPU OOM on low: no link, asks player to close other tabs/programs.
  const gpuLow = stopScreen({ kind: 'card', memory: true, level: 0, href: 'http://127.0.0.1:4710/?level=low' });
  assert.equal(gpuLow.title, 'Not enough graphics memory');
  assert.equal(gpuLow.link, null);
  assert.match(gpuLow.text, /Close other tabs and programs and try again\./);

  // device.lost below high threshold (374 MB < 750 MB): no memory claim, no lower-quality suggestion.
  const lostBelow = stopScreen({ kind: 'lost', level: 2, href: 'http://127.0.0.1:4710/?level=high', cardBytes: 374e6 });
  assert.equal(lostBelow.title, 'The graphics card stopped responding');
  assert.equal(lostBelow.text, 'Reload the page to go on.');
  assert.equal(lostBelow.link, null);

  // device.lost at or above high threshold (750 MB): keeps title & first sentence, adds lower-quality hint & link.
  const lostAbove = stopScreen({ kind: 'lost', level: 2, href: 'http://127.0.0.1:4710/?seed=8&level=high', cardBytes: 750e6 });
  assert.equal(lostAbove.title, 'The graphics card stopped responding');
  assert.equal(lostAbove.text, 'Reload the page to go on. If it happens again, open it in lower quality.');
  assert.equal(lostAbove.link?.href, 'http://127.0.0.1:4710/?seed=8&level=low');

  // device.lost at or above low threshold (250 MB): no link on low.
  const lostLow = stopScreen({ kind: 'lost', level: 0, href: 'http://127.0.0.1:4710/?level=low', cardBytes: 260e6 });
  assert.equal(lostLow.title, 'The graphics card stopped responding');
  assert.match(lostLow.text, /^Reload the page to go on\. Close other tabs/);
  assert.equal(lostLow.link, null);
});

test('Game.give tracks loadedFiles separately from wants(), labels in-flight failures, and never blames unserved larger models', () => {
  const mkPng = (w, h) => {
    const b = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
    b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
    return b;
  };
  const mkGlb = (w, h) => {
    const img = mkPng(w, h), binBuf = Buffer.concat([img, Buffer.alloc((4 - (img.length % 4)) % 4)]);
    const jsonRaw = Buffer.from(JSON.stringify({
      asset: { version: '2.0' }, buffers: [{ byteLength: img.length }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: img.length }],
      images: [{ bufferView: 0, mimeType: 'image/png' }], textures: [{ source: 0 }],
      materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
      accessors: [{ componentType: 5126, count: 12, type: 'VEC3' }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
      nodes: [{ mesh: 0 }],
    }));
    const jsonBuf = Buffer.concat([jsonRaw, Buffer.alloc((4 - (jsonRaw.length % 4)) % 4, 0x20)]);
    const total = 20 + jsonBuf.length + 8 + binBuf.length, out = Buffer.alloc(total);
    out.write('glTF', 0, 'ascii'); out.writeUInt32LE(2, 4); out.writeUInt32LE(total, 8);
    out.writeUInt32LE(jsonBuf.length, 12); out.writeUInt32LE(0x4e4f534a, 16); jsonBuf.copy(out, 20);
    out.writeUInt32LE(binBuf.length, 20 + jsonBuf.length); out.writeUInt32LE(0x004e4942, 24 + jsonBuf.length); binBuf.copy(out, 28 + jsonBuf.length);
    return out;
  };
  const g = game(({ write }) => {
    write('assets/small.glb', mkGlb(512, 512));
    write('assets/mid.glb', mkGlb(1024, 1024));
    write('assets/huge-unserved.glb', mkGlb(2048, 2048));
  });
  try {
    // wants() queued all 3 models; small.glb succeeds, mid.glb fails inside orc_file, huge-unserved.glb was never delivered.
    const fake = Object.create(Game.prototype);
    fake.files = ['small.glb', 'mid.glb', 'huge-unserved.glb', 'notes.txt'];
    fake.loadedFiles = [];
    fake.loadedSet = new Set();
    fake.loadingFile = null;
    fake.handOver = () => {};
    fake.i = {
      send: (name, bytes, h, idx) => {
        if (idx === 1) throw Object.assign(new Error('the game ran out of memory inside orc_file (537 MB wasm)'), { kind: 'trap', memory: true, wasmBytes: 537e6 });
        if (idx === 3) throw Object.assign(new Error('the game ran out of memory inside orc_file (537 MB wasm)'), { kind: 'trap', memory: true, wasmBytes: 537e6 });
      },
    };
    fake.give(0, new Uint8Array([1, 2, 3]));
    assert.deepEqual(fake.loadedFiles, ['small.glb'], 'successful delivery tracked');
    assert.deepEqual(fake.files, ['small.glb', 'mid.glb', 'huge-unserved.glb', 'notes.txt'], 'game.files semantics unchanged');
    let err = null;
    try { fake.give(1, new Uint8Array([1, 2, 3])); } catch (e) { err = e; }
    assert.equal(err?.file, 'mid.glb');
    assert.deepEqual(fake.loadedFiles, ['small.glb'], 'failing delivery not added to loadedFiles');

    // Non-.glb failing delivery uses generic "while delivering assets/..." wording without calling it a model.
    let txtErr = null;
    try { fake.give(3, new Uint8Array([1, 2, 3])); } catch (e) { txtErr = e; }
    assert.equal(txtErr?.file, 'notes.txt');

    // If handOver() throws AFTER orc_file succeeded, that file IS already in loadedFiles.
    const afterSend = Object.create(Game.prototype);
    afterSend.files = ['small.glb'];
    afterSend.loadedFiles = [];
    afterSend.loadedSet = new Set();
    afterSend.i = { send: () => {} };
    afterSend.handOver = () => { throw Object.assign(new Error('not enough memory to copy drawing commands (32 MB)'), { kind: 'trap', memory: true, wasmBytes: 128e6 }); };
    assert.throws(() => afterSend.give(0, new Uint8Array([1])), (e) => !e.file);
    assert.deepEqual(afterSend.loadedFiles, ['small.glb'], 'file already delivered before handOver threw');

    // Stage enrichMemoryProblem: no duplicate "MB wasm", distinguishes live GPU from estimated headers, never blames huge-unserved.glb.
    const stageOut = enrichMemoryProblem(
      { kind: 'trap', memory: true, text: err.message, wasmBytes: 537e6, file: err.file },
      { game: g.at, level: 'high', snapshot: { level: 2, wasmBytes: 537e6, gpu: { textureBytes: 500e6, screenBytes: 120e6, bufferBytes: 30e6, peakWaitingBytes: 22e6 }, loadedFiles: fake.loadedFiles } },
    );
    assert.equal((stageOut.what.match(/MB wasm/g) ?? []).length, 1, `wasm MB must not be duplicated: ${stageOut.what}`);
    assert.match(stageOut.what, /650 MB live GPU/);
    assert.match(stageOut.what, /while delivering assets\/mid\.glb \(estimated 5\.6 MB on high\)/);
    assert.match(stageOut.what, /heaviest loaded model: assets\/small\.glb \(estimated 1\.4 MB on high\)/);
    assert.doesNotMatch(stageOut.what, /huge-unserved\.glb/);

    // Explicit wasmBytes = 0 (failed worker instantiation) must NOT borrow main game's snapshot wasmBytes.
    const workerInitOut = enrichMemoryProblem(
      { kind: 'trap', memory: true, text: 'not enough memory to start the game', wasmBytes: 0 },
      { game: g.at, level: 'medium', snapshot: { level: 1, wasmBytes: 300e6, gpu: { textureBytes: 0, screenBytes: 0, bufferBytes: 0, peakWaitingBytes: 0 }, loadedFiles: [] } },
    );
    assert.doesNotMatch(workerInitOut.what, /300 MB wasm/, 'worker wasmBytes=0 must not borrow main game wasmBytes');

    // formatPlayMemory: includes live wasmBytes once for JS-copy OOM, labels non-.glb asset without calling it a model, never blames huge-unserved.glb.
    const copyExtra = formatPlayMemory(
      { memory: true, message: 'not enough memory to copy drawing commands (32 MB)', wasmBytes: 128e6, file: 'notes.txt' },
      { game: g.at, loadedFiles: fake.loadedFiles, level: 2 },
    );
    assert.match(copyExtra, /\(128 MB wasm\)/);
    assert.match(copyExtra, /while delivering assets\/notes\.txt/);
    assert.doesNotMatch(copyExtra, /notes\.txt \(estimated/);
    assert.match(copyExtra, /heaviest loaded model: assets\/small\.glb \(estimated 1\.4 MB on high\)/);
    assert.doesNotMatch(copyExtra, /huge-unserved\.glb/);

    // formatPlayMemory does not duplicate wasm MB when already in message, and preserves explicit wasmBytes=0.
    const trapExtra = formatPlayMemory(
      { memory: true, message: 'the game ran out of memory inside orc_file (537 MB wasm)', wasmBytes: 537e6 },
      { game: g.at, loadedFiles: [], level: 1, wasmBytes: 537e6 },
    );
    assert.equal(trapExtra, '');
    const zeroExtra = formatPlayMemory(
      { memory: true, message: 'not enough memory to start the game', wasmBytes: 0 },
      { game: g.at, loadedFiles: [], level: 1, wasmBytes: 400e6 },
    );
    assert.equal(zeroExtra, '', 'explicit wasmBytes=0 must not fall back to 400 MB');

    assert.match(formatBytesNote({ wasmBytes: 64e6 }), /^64 MB wasm$/);
  } finally { g.end(); }
});

/** A game that says its level and its steps, open in `orc open`, and a browser for it: `work({ url, browser })`. */
async function opened(work) {
  const g = game(({ swap }) => {
    swap('game/game.blood', '    pub steps: u32 = 0', '    pub steps: u32 = 0\n    pub level: u32 = 0');
    swap('game/web.blood', 'std.hot.box_new(Game.new())', 'let g = Game.new() ; g.level = _level ; std.hot.box_new(move g)');
    swap('game/web.blood', 'place ${g.x}', 'level ${g.level} steps ${g.steps}');
  }), browser = await launch();
  const c = spawn(process.execPath, [ORC, 'open', '--json'], { cwd: g.at, ...APART, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ORC_NO_BROWSER: '1' } });
  const over = new Promise((done) => { c.on('close', done); });
  try {
    let out = '';
    const url = await new Promise((done, fail) => {
      c.stdout.on('data', (d) => { out += d; try { done(JSON.parse(out).url); } catch { /* partial */ } });
      over.then(() => fail(Error(`orc open ended early: ${out}`)));
    });
    await work({ url, browser });
  } finally {
    await browser.close();
    interrupt(c);
    await over;
    g.end();
  }
}
/** A page whose card says that it has no room when `__fireOom` is called, and with `still` no frame comes after a first picture, so that no step runs. */
async function roomless(browser, { still = false } = {}) {
  const page = await browser.newPage(), anew = [];
  page.on('console', (m) => { if (/Beginning once more, one after the other/.test(m.text())) anew.push(m.text()); });
  await page.addInitScript((still) => {
    const orig = GPUAdapter.prototype.requestDevice, frame = window.requestAnimationFrame, mark = performance.mark;
    window.__pictures = 0;
    performance.mark = function (name, ...a) { if (name === 'orc-first-picture') window.__pictures += 1; return mark.call(this, name, ...a); };
    window.requestAnimationFrame = (f) => (still && window.__pictures ? 0 : frame.call(window, f));
    GPUAdapter.prototype.requestDevice = async function hooked(...args) {
      const dev = await orig.apply(this, args);
      const origAdd = dev.addEventListener.bind(dev);
      const listeners = [];
      dev.addEventListener = (type, fn, opts) => { if (type === 'uncapturederror') listeners.push(fn); return origAdd(type, fn, opts); };
      window.__fireOom = () => {
        class GPUOutOfMemoryError { constructor(m) { this.message = m; } }
        for (const fn of listeners) fn({ error: new GPUOutOfMemoryError('Simulated VRAM exhaustion') });
      };
      return dev;
    };
  }, still);
  return { page, anew, steps: () => page.evaluate(() => Number(/steps (\d+)/.exec(document.querySelector('#words').innerText)?.[1] ?? 0)) };
}
/** The stop page is there within 5 s and says all that it has to: with high quality a link to low that keeps the rest of the address, and on low none. */
async function saysNoRoom(page, url, level) {
  await page.locator('#stop').waitFor({ state: 'visible', timeout: 5000 });
  assert.equal(await page.locator('#stop h1').textContent(), 'Not enough graphics memory');
  const text = await page.locator('#stop p').textContent();
  if (level === 'high') {
    // Clickable link with level=low preserving seed & keep, staying in its own frame.
    assert.doesNotMatch(text, /\?level=low/);
    assert.equal(await page.locator('#stop a').textContent(), 'Open in lower quality');
    assert.equal(await page.locator('#stop a').getAttribute('target'), null, 'link must stay in its own frame');
    assert.equal(await page.locator('#stop a').getAttribute('href'), `${url}?seed=42&level=low&keep=yes`);
  } else {
    // Already on low -> no link, close other tabs guidance.
    assert.match(text, /Close other tabs and programs and try again\./);
    assert.equal(await page.locator('#stop a').count(), 0);
  }
}
const ADDRESS = { high: '?seed=42&level=high&keep=yes', low: '?seed=42&level=low' };

test('browser stop screen renders clickable lower-quality link on simulated GPUOutOfMemoryError after the first step (and none on low)', () => opened(async ({ url, browser }) => {
  for (const level of ['high', 'low']) {
    const { page, anew, steps } = await roomless(browser);
    await page.goto(url + ADDRESS[level]);
    await page.waitForFunction(() => typeof window.__fireOom === 'function' && !document.querySelector('#loading') && /steps [1-9]/.test(document.querySelector('#words').innerText), null, { timeout: 20000 });
    assert.ok(await steps() > 0);
    // Somebody plays: said once it is enough, and the page never begins anew by itself.
    await page.evaluate(() => window.__fireOom());
    await saysNoRoom(page, url, level);
    assert.equal(await page.evaluate(() => window.__pictures), 1);
    assert.deepEqual(anew, []);
    if (level === 'low') {
      // Real worker.js with a 524 MB worker module whose orc_run_job traps with code 7 preserves memory: true.
      const workerMsg = await page.evaluate(async (bytes) => {
        const mod = await WebAssembly.compile(new Uint8Array(bytes));
        const w = new Worker('worker.js', { type: 'module' });
        return new Promise((done) => {
          w.onmessage = ({ data }) => { w.terminate(); done(data); };
          w.postMessage({ module: mod });
          w.postMessage({ job: new Uint8Array([1, 2, 3, 4]) });
        });
      }, [...trappingWorkerBytes(8000)]);
      assert.equal(workerMsg.memory, true, JSON.stringify(workerMsg));
      assert.ok(workerMsg.wasmBytes >= WASM_MEMORY_HIGH, JSON.stringify(workerMsg));
      assert.match(workerMsg.error, /ran out of memory inside orc_run_job/);
    }
    await page.close();
  }
}));

test('a card that has no room before the first step gets one more beginning at the same level, and then the same stop screen', () => opened(async ({ url, browser }) => {
  const one = async (level, again) => {
    const { page, anew, steps } = await roomless(browser, { still: again }), what = `${level}, ${again ? 'no room again' : 'room the second time'}`;
    // The first refusal comes with the first picture itself, so no step can be before it.
    if (!again) await page.addInitScript(() => { const own = performance.mark; performance.mark = function (name, ...a) { const r = own.call(this, name, ...a); if (name === 'orc-first-picture' && window.__pictures === 1) window.__fireOom(); return r; }; });
    await page.goto(url + ADDRESS[level]);
    const pictures = (n) => page.waitForFunction((n) => window.__pictures === n && !document.querySelector('#loading'), n, { timeout: 20000, polling: 50 });
    if (again) {
      await pictures(1);
      assert.equal(await steps(), 0, what);
      await page.evaluate(() => window.__fireOom());
    }
    await pictures(2);
    assert.equal(await page.locator('#stop').isVisible(), false, what);
    assert.equal(anew.length, 1, `${what}: it says so to whoever makes the game`);
    if (!again) await page.waitForFunction((n) => new RegExp(`level ${n} steps [1-9]`).test(document.querySelector('#words').innerText), { high: 2, low: 0 }[level], { timeout: 20000 });
    else assert.equal(await steps(), 0, what);
    await page.evaluate(() => window.__fireOom());
    await saysNoRoom(page, url, level);
    assert.equal(await page.evaluate(() => window.__pictures), 2, `${what}: no third beginning`);
    assert.equal(anew.length, 1, what);
    await page.close();
  };
  await Promise.all([one('high', true), one('low', true), one('high', false), one('low', false)]);
}));

test('oneFileWithReport bundles cli/web/memory.js cleanly with main.js and worker.js', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-onefile-mem-'));
  try {
    const web = path.join(path.dirname(ORC), 'web');
    for (const f of fs.readdirSync(web)) fs.copyFileSync(path.join(web, f), path.join(dir, f));
    fs.writeFileSync(path.join(dir, 'index.html'), fs.readFileSync(path.join(web, 'index.html'), 'utf8').replace('<title>', '<link rel="license" href="licences.html">\n<title>'));
    fs.writeFileSync(path.join(dir, 'licences.html'), '<!doctype html><h1>Licences</h1><a href="./">Back</a></html>');
    fs.writeFileSync(path.join(dir, 'game.wasm'), Buffer.from('\0asm\x01\x00\x00\x00'));
    const { html } = oneFileWithReport(dir);
    assert.match(html, /files\['memory\.js'\]/);
    assert.match(html, /Not enough graphics memory/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
