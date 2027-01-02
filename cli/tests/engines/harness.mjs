// Shared harness and six browser-host check parts (start, input, touch, sound, saves, layout) for Chrome, Firefox and
// WebKit (Safari's engine) without a window or a graphics card.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { CLI, launchEngine } from '../../lib/browser.mjs';
import { png } from '../../lib/png.mjs';
import { build } from '../../lib/project.mjs';
import { ONLY_HERE, TYPES } from '../../lib/stage.mjs';
import { ENGINES, enginePins, wrongEngine } from '../../lib/tools.mjs';
import { game } from '../kit.mjs';

export const PART_NAMES = ['start', 'input', 'touch', 'sound', 'saves', 'layout'];
const WEB = path.join(CLI, 'web');
const STARTER_MP3 = path.join(CLI, '..', 'starters/arena/assets/music.mp3');
const TEST_PNG = png(16, 16, (x, y) => ((x + y) & 1 ? 220 : 40));

/** 0.1 s 440 Hz mono 16-bit PCM WAV for testing AudioContext / OfflineAudioContext decodeAudioData. */
function makeWav() {
  const n = 4800, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / 48000) * 16000), 44 + i * 2);
  return b;
}
const TEST_WAV = makeWav();
// The real index.html stylesheet and DOM without main.js auto-starting, so each host module runs in the exact real page.
const HARNESS_HTML = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8').replace('<script type="module" src="main.js"></script>', '');

/** Compiles the fixture test game once and serves cli/web/ under the real ONLY_HERE CSP. */
export async function createServer() {
  const g = game();
  const built = await build(g.at);
  if (!built.bytes) {
    g.end();
    throw new Error(`fixture game did not build: ${JSON.stringify(built.problems)}`);
  }
  const wasm = built.bytes;
  const mp3 = fs.existsSync(STARTER_MP3) ? fs.readFileSync(STARTER_MP3) : null;
  const pages = new Set(fs.readdirSync(WEB));
  const server = http.createServer((ask, answer) => {
    let name;
    try { name = decodeURIComponent(new URL(ask.url, 'http://x').pathname).slice(1) || 'index.html'; } catch { name = ''; }
    let body = null;
    if (name === 'game.wasm') body = wasm;
    else if (name === 'harness.html') body = HARNESS_HTML;
    else if (name === 'assets/colours.txt') body = 'red\n';
    else if (name === 'assets/test.wav') body = TEST_WAV;
    else if (name === 'assets/test.mp3' && mp3) body = mp3;
    else if (name === 'assets/dot.png') body = TEST_PNG;
    else if (pages.has(name)) body = fs.readFileSync(path.join(WEB, name));
    answer.writeHead(body === null ? 404 : 200, {
      'content-type': TYPES[path.extname(name).toLowerCase()] ?? 'application/octet-stream',
      'content-security-policy': ONLY_HERE,
      'cache-control': 'no-store',
    });
    answer.end(body);
  });
  await new Promise((done, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', done); });
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    close() { server.close(); server.closeAllConnections(); g.end(); },
  };
}

/** Checks start: real index.html under CSP (WebGPU draw or clear no-WebGPU player message), Game WASM, gzip, and module Workers. */
async function checkStart({ browser, base, engine }) {
  const unchecked = [], notes = [];
  // 1. Real index.html: either draws with WebGPU, or stops with the clear player message.
  const p1 = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const pageErrors = [];
  p1.on('pageerror', (e) => pageErrors.push(e.message));
  try {
    await p1.goto(`${base}/index.html`);
    const outcome = await p1.evaluate(async () => {
      const hasGpu = Boolean(navigator.gpu);
      let hasAdapter = false;
      if (hasGpu) {
        try { hasAdapter = Boolean(await navigator.gpu.requestAdapter({ forceFallbackAdapter: true }) || await navigator.gpu.requestAdapter()); } catch { hasAdapter = false; }
      }
      const deadline = Date.now() + 20000;      // about five seconds of them the page asks for a card again
      while (Date.now() < deadline) {
        const stop = document.querySelector('#stop');
        if (!stop.hidden) return { hasGpu, hasAdapter, stopped: true, title: stop.querySelector('h1')?.textContent ?? '', text: stop.querySelector('p')?.textContent ?? '', loading: Boolean(document.querySelector('#loading')) };
        if (document.title === 'Test square' && !document.querySelector('#loading')) return { hasGpu, hasAdapter, stopped: false, title: document.title, words: document.querySelector('#words')?.innerText ?? '' };
        await new Promise((r) => setTimeout(r, 50));
      }
      return { hasGpu, hasAdapter, timeout: true, title: document.title };
    });
    assert.deepEqual(pageErrors, [], `${engine}: uncaught pageerror on index.html: ${pageErrors.join('; ')}`);
    assert.ok(!outcome.timeout, `${engine}: index.html neither started nor showed #stop`);
    if (outcome.hasGpu && outcome.hasAdapter) {
      assert.equal(outcome.stopped, false, `${engine}: had WebGPU adapter yet stopped: ${outcome.text}`);
      assert.equal(outcome.title, 'Test square');
      assert.match(outcome.words, /place 0/);
      notes.push('WebGPU started and drew fixture game');
    } else {
      assert.equal(outcome.stopped, true, `${engine}: no WebGPU adapter yet #stop stayed hidden`);
      assert.equal(outcome.loading, false, `${engine}: #loading stayed behind #stop`);
      if (outcome.hasGpu) {
        assert.match(outcome.title, /graphics card/i);
        assert.match(outcome.text, /close the browser completely/i);
        unchecked.push(`${engine}: WebGPU drawing (this headless Linux build has WebGPU but no adapter without a graphics card; tested up to the clear no-graphics-card player screen)`);
        notes.push('WebGPU present without an adapter; clear player stop screen shown');
      } else {
        assert.match(outcome.title, /can’t start/i);
        assert.match(outcome.text, /no WebGPU/i);
        unchecked.push(`${engine}: WebGPU drawing (this headless Linux build has no WebGPU without a graphics card; tested up to the clear no-WebGPU player screen)`);
        notes.push('no WebGPU without a graphics card; clear player stop screen shown');
      }
    }
  } finally { await p1.close(); }

  // 2. Host WASM module (Game), gzip DecompressionStream, and same-origin module Workers (worker.js + sound-worker.js).
  const p2 = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const p2Errors = [];
  p2.on('pageerror', (e) => p2Errors.push(e.message));
  try {
    await p2.goto(`${base}/harness.html`);
    const r = await p2.evaluate(async () => {
      const { Game } = await import('./game.js');
      const res = await fetch('game.wasm');
      const module = await WebAssembly.compile(await res.arrayBuffer());
      const g = new Game(module, { seed: 7n, level: 1 });
      const before = g.numbers();
      g.step({ held: 1, look: [0, 0], point: [0, 0], wheel: 0 });
      const after = g.numbers();
      const stream = g.draw(320, 180, 1);
      const words = g.words();
      const cam = g.camera();
      g.free();

      // Same-origin module workers under ONLY_HERE CSP.
      const runWorker = (script, messages, check) => new Promise((done, fail) => {
        const w = new Worker(script, { type: 'module' });
        const t = setTimeout(() => { w.terminate(); fail(new Error(`${script} timed out`)); }, 5000);
        w.onmessage = ({ data }) => { if (check(data)) { clearTimeout(t); w.terminate(); done(true); } };
        w.onerror = (e) => { clearTimeout(t); w.terminate(); fail(new Error(`${script}: ${e.message || 'worker error'}`)); };
        for (const msg of messages) w.postMessage(msg);
      });
      // worker.js stays silent on healthy { module } init and reports wasmBytes when { job } hits the fixture without orc_run_job.
      const workerOk = await runWorker('worker.js', [{ module }, { job: new Uint8Array(4) }], (d) => typeof d?.wasmBytes === 'number' && d.wasmBytes > 0);
      const soundWorkerOk = await runWorker('sound-worker.js', [{ module, order: [] }], (d) => d?.done === true);

      // gzip round-trip as used by pieces() in main.js.
      const cs = new CompressionStream('gzip');
      const wr = cs.writable.getWriter();
      wr.write(new TextEncoder().encode('orc-blood-gzip-ok'));
      wr.close();
      const unpacked = await new Response(cs.readable.pipeThrough(new DecompressionStream('gzip'))).text();

      return { name: g.about.name, beforeX: before.x, afterX: after.x, streamBytes: stream.byteLength, words, camEye: cam.eye.length, workerOk, soundWorkerOk, unpacked };
    });
    assert.deepEqual(p2Errors, [], `${engine}: uncaught pageerror: ${p2Errors.join('; ')}`);
    assert.equal(r.name, 'Test square');
    assert.ok(r.afterX > r.beforeX, `${engine}: step did not advance x (${r.beforeX} -> ${r.afterX})`);
    assert.ok(r.streamBytes > 0, `${engine}: draw returned empty command stream`);
    assert.match(r.words, /place /);
    assert.equal(r.camEye, 3);
    assert.equal(r.workerOk, true);
    assert.equal(r.soundWorkerOk, true);
    assert.equal(r.unpacked, 'orc-blood-gzip-ok');
  } finally { await p2.close(); }
  // 3. A part of the page that doesn't come (begin.js): loaded once more, and no further; not at all where its own address doesn't answer.
  const url = `${base}/index.html`, INCOMPLETE = 'This page didn’t load completely';
  await Promise.all([['lost once', 1, false, 2], ['lost for good', 9, false, 2], ['lost, and the address gone', 1, true, 1]].map(async ([name, times, gone, want]) => {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    let pages = 0;
    page.on('request', (r) => { if (r.isNavigationRequest()) pages += 1; });
    try {
      await page.route('**/link.js', (r) => (pages <= times ? r.abort('connectionreset') : r.continue()));
      if (gone) await page.route((u) => u.href === url, (r) => (r.request().isNavigationRequest() ? r.continue() : r.abort('internetdisconnected')));
      await page.goto(url);
      // The page's own code has come once it starts the game, or says what this browser lacks for it.
      let title = '';
      for (const from = Date.now(); !title && Date.now() - from < 20000;) {
        title = await page.evaluate(() => (document.querySelector('#stop').hidden ? (document.title === 'Test square' ? document.title : '') : document.querySelector('#stop h1').textContent)).catch(() => '');
        if (!title) await new Promise((r) => setTimeout(r, 50));
      }
      assert.ok(title, `${engine}, ${name}: the page stays black`);
      assert.equal(title === INCOMPLETE, name !== 'lost once', `${engine}, ${name}: it says "${title}"`);
      await new Promise((r) => setTimeout(r, 1500));
      assert.equal(pages, want, `${engine}, ${name}: how often the page was loaded`);
    } finally { await page.close(); }
  }));
  notes.push('a page that misses a part of itself is loaded once more, and then says so');
  return { notes, unchecked };
}

/** Checks input: controls dialog, key remap, Escape cancel, toggles, reset, localStorage reload persistence, and pointed(). */
async function checkInput({ browser, base, engine }) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 600 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(`${base}/harness.html`);
    const first = await page.evaluate(async () => {
      localStorage.clear();
      const { controls } = await import('./controls.js');
      const { Words } = await import('./words.js');
      const { pointed } = await import('./game.js');
      const about = { name: 'Input Test', actions: [{ name: 'jump', keys: ['Space'] }, { name: 'ahead', keys: ['KeyW', 'ArrowUp'] }] };
      const ac = new AbortController(), taps = new Set(), words = new Words(document.querySelector('#words'));
      let pauses = 0;
      const c = controls(about, words, taps, () => { pauses += 1; }, ac.signal, true);
      c.show();
      document.querySelector('#controls').click();
      const opened = c.open;
      // Remap jump -> KeyK
      document.querySelector('#settings div button').click();
      document.querySelector('#settings').dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK', bubbles: true }));
      const afterRemap = c.actions[0].keys[0];
      // Start capture then cancel with Escape (dialog stays open).
      document.querySelector('#settings div button').click();
      document.querySelector('#settings').dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
      const stillOpenAfterCancel = c.open;
      // Toggle text size (1 -> 1.25), high contrast (false -> true), reduce motion.
      const buttons = [...document.querySelectorAll('#settings > button')];
      buttons[0].click();      // Text size
      buttons[1].click();      // High contrast
      buttons[2].click();      // Reduce motion
      const prefs = { scale: words.scale, contrast: words.contrast, calm: c.calm };
      // Done closes dialog.
      buttons.at(-1).click();
      const closed = !c.open;
      ac.abort();
      return { opened, afterRemap, stillOpenAfterCancel, prefs, closed, pauses, evenPoint: pointed(600, 150, 800, 600, true), rawPoint: pointed(600, 150, 800, 600, false) };
    });
    assert.deepEqual(errors, [], `${engine}: pageerror in input: ${errors.join('; ')}`);
    assert.equal(first.opened, true);
    assert.equal(first.afterRemap, 'KeyK');
    assert.equal(first.stillOpenAfterCancel, true);
    assert.equal(first.prefs.scale, 1.25);
    assert.equal(first.prefs.contrast, true);
    assert.equal(first.closed, true);
    assert.ok(first.pauses >= 2);
    assert.ok(Math.abs(first.evenPoint[0] - 2 / 3) < 0.001 && Math.abs(first.evenPoint[1] - 0.5) < 0.001);
    assert.ok(Math.abs(first.rawPoint[0] - 0.5) < 0.001 && Math.abs(first.rawPoint[1] - 0.5) < 0.001);

    // Reload page and confirm controls preferences persisted in localStorage, then Reset defaults clears them.
    await page.reload();
    const afterReload = await page.evaluate(async () => {
      const { controls } = await import('./controls.js');
      const { Words } = await import('./words.js');
      const about = { name: 'Input Test', actions: [{ name: 'jump', keys: ['Space'] }, { name: 'ahead', keys: ['KeyW', 'ArrowUp'] }] };
      const ac = new AbortController(), words = new Words(document.querySelector('#words'));
      const c = controls(about, words, new Set(), () => {}, ac.signal, true);
      const restored = { key: c.actions[0].keys[0], scale: words.scale, contrast: words.contrast };
      c.show();
      document.querySelector('#controls').click();
      const buttons = [...document.querySelectorAll('#settings > button')];
      buttons.at(-2).click();      // Reset defaults
      const reset = { key: c.actions[0].keys[0], scale: words.scale, contrast: words.contrast };
      buttons.at(-1).click();
      ac.abort();
      return { restored, reset };
    });
    assert.deepEqual(afterReload.restored, { key: 'KeyK', scale: 1.25, contrast: true });
    assert.deepEqual(afterReload.reset, { key: 'Space', scale: 1, contrast: false });
  } finally { await ctx.close(); }
  return { notes: ['dialog, key remap, Escape cancel, reload persistence, reset, pointed()'], unchecked: [] };
}

/** Checks touch: Thumbs stick, action arc, slide, chord, multi-finger look, pointercancel, resize, and CSS :has(#thumbs). */
async function checkTouch({ browser, base, engine }) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(`${base}/harness.html`);
    const r = await page.evaluate(async () => {
      const { controls } = await import('./controls.js');
      const { Thumbs } = await import('./thumbs.js');
      const { Words } = await import('./words.js');
      const about = { name: 'Touch Test', mouse: 'look', thumbs: [4, 5], actions: [
        { name: 'up', keys: ['KeyW'] }, { name: 'down', keys: ['KeyS'] }, { name: 'left', keys: ['KeyA'] }, { name: 'right', keys: ['KeyD'] },
        { name: 'jump', keys: ['Space'] }, { name: 'fire', keys: ['KeyF'] },
      ] };
      const ac = new AbortController(), canvas = document.querySelector('canvas');
      const c = controls(about, new Words(document.querySelector('#words')), new Set(), () => {}, ac.signal);
      c.show();
      const ctrlBtn = document.querySelector('#controls');
      const ctrlBottomBefore = ctrlBtn.getBoundingClientRect().top;
      const th = new Thumbs(about, c, canvas, ac.signal);
      th.show(true);
      const ctrlTopWithThumbs = ctrlBtn.getBoundingClientRect().top;

      const send = (target, type, id, x, y, primary = false) => target.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: primary, clientX: x, clientY: y, bubbles: true, cancelable: true }));
      const k0 = th.at.keys[0], k1 = th.at.keys[1], st = th.at.stick;
      // 1. Stick drag up + right, simultaneously tapping key 0 and dragging look with a 3rd finger.
      send(canvas, 'pointerdown', 1, st.x, st.y, true);
      send(window, 'pointermove', 1, st.x + st.r * 0.8, st.y - st.r * 0.8);
      send(canvas, 'pointerdown', 2, k0.x, k0.y, false);
      send(canvas, 'pointerdown', 3, 195, 120, false);
      send(window, 'pointermove', 3, 245, 100);
      const multiHeld = th.held();
      const lookDelta = [...th.look()];
      th.stepped();
      // 2. Slide finger 2 onto key 1.
      send(window, 'pointermove', 2, k1.x, k1.y);
      const afterSlide = th.held();
      // 3. Cancel finger 2 and lift stick + look.
      send(window, 'pointercancel', 2, k1.x, k1.y);
      send(window, 'pointerup', 1, st.x, st.y);
      send(window, 'pointerup', 3, 245, 100);
      th.stepped();
      const afterRelease = th.held();
      // 4. Keyboard hides thumbs and returns Controls button to bottom.
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true }));
      const hiddenOnKey = !th.shown;
      const ctrlBottomAfter = ctrlBtn.getBoundingClientRect().top;
      ac.abort();
      return { ctrlBottomBefore, ctrlTopWithThumbs, ctrlBottomAfter, multiHeld, lookDelta, afterSlide, afterRelease, hiddenOnKey };
    });
    assert.deepEqual(errors, [], `${engine}: pageerror in touch: ${errors.join('; ')}`);
    assert.ok(r.ctrlTopWithThumbs < r.ctrlBottomBefore / 2, `${engine}: CSS :has(#thumbs) did not lift #controls (${r.ctrlTopWithThumbs} vs ${r.ctrlBottomBefore})`);
    assert.ok(r.ctrlBottomAfter > r.ctrlBottomBefore * 0.8, `${engine}: #controls did not return to bottom when thumbs hid`);
    // Bit 0 = up, bit 3 = right, bit 4 = jump, bit 5 = fire.
    assert.equal(r.multiHeld & ((1 << 0) | (1 << 3) | (1 << 4)), (1 << 0) | (1 << 3) | (1 << 4), `${engine}: multi-finger stick+jump failed (${r.multiHeld})`);
    assert.ok(r.lookDelta[0] > 0.1 && r.lookDelta[1] > 0.05, `${engine}: 3rd-finger look drag failed (${r.lookDelta})`);
    assert.equal(r.afterSlide & (1 << 5), 1 << 5, `${engine}: sliding from key 0 to key 1 failed (${r.afterSlide})`);
    assert.equal(r.afterRelease, 0, `${engine}: release/cancel left bits held (${r.afterRelease})`);
    assert.equal(r.hiddenOnKey, true);
  } finally { await ctx.close(); }
  return {
    notes: ['multi-finger stick, arc keys, slide, look drag, pointercancel, :has(#thumbs)'],
    unchecked: ['browser touch-action, pinch and page zoom (touch check dispatches synthetic PointerEvents)'],
  };
}

/** Checks sound: OfflineAudioContext + mixOffline (channels, ducking, StereoPanner), live Sounds playback & mute persistence, and WAV/MP3 decode where the engine itself supports them. */
async function checkSound({ browser, base, engine }) {
  const unchecked = [], notes = [];
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(`${base}/harness.html`);
    // Trigger a real user gesture to probe the engine's own bare AudioContext.resume().
    await page.evaluate(() => {
      window.__acResult = 'none';
      window.addEventListener('click', () => {
        try {
          const ac = new AudioContext();
          window.__ac = ac;
          ac.resume().then(() => { window.__acResult = ac.state; }, (e) => { window.__acResult = `err:${e.message}`; });
        } catch (e) { window.__acResult = `throw:${e.message}`; }
      }, { once: true });
    });
    await page.mouse.click(40, 40);
    await page.waitForTimeout(150);

    const r = await page.evaluate(async () => {
      localStorage.clear();
      const { RATE, SoundLog, Sounds, clipSoundEvents, decoded, mixOffline } = await import('./sound.js');
      const acResult = window.__acResult;
      const sampleRate = window.__ac?.sampleRate ?? 0;
      await window.__ac?.close().catch(() => {});

      // 1. OfflineAudioContext + mixOffline: tone, stereo pan, music ducking under dialogue.
      const list = [
        { name: 'music', loops: true, vary: 0, channel: 'music' },
        { name: 'voice', loops: false, vary: 0, channel: 'dialogue', preload: true },
      ];
      const sine = (hz, sec) => Float32Array.from({ length: Math.round(RATE * sec) }, (_, i) => Math.sin(2 * Math.PI * hz * i / RATE) * 0.4);
      const buffers = new Map([['music', sine(220, 0.5)], ['voice', sine(660, 0.15)]]);
      const log = new SoundLog(list, 60);
      for (let step = 0; step < 30; step++) {
        log.record(`hold music 0.8 1\n${step === 12 ? 'play voice 0.9 1\n' : ''}`, step);
      }
      const clipped = clipSoundEvents(log.events, { begin: 0, duration: 0.4, stepRate: 60 });
      const mixed = await mixOffline(clipped, { list, buffers, duration: 0.4, rate: RATE });
      let peakL = 0, peakR = 0;
      const ch0 = mixed.getChannelData(0), ch1 = mixed.getChannelData(1);
      for (let i = 0; i < mixed.length; i++) { peakL = Math.max(peakL, Math.abs(ch0[i])); peakR = Math.max(peakR, Math.abs(ch1[i])); }

      // 2. Live Sounds playback (unmuted after real click), then mute persistence + sleep + close.
      const s = new Sounds(list, async () => ({ samples: sine(440, 0.08) }), { page: { hidden: false } });
      await Promise.all(s.preload());
      s.wake();
      const waitEnd = Date.now() + 300;
      while (s.ctx && s.ctx.state !== 'running' && Date.now() < waitEnd) await new Promise((done) => setTimeout(done, 10));
      s.hear('play voice 0.8 1\n', 1);
      const liveState = s.ctx?.state ?? 'none';
      const liveReport = s.report();
      const muted = s.mute(true);
      const storedMute = localStorage.getItem('orc sound');
      s.sleep(true);
      s.close();

      // 3. Probe bare OfflineAudioContext.decodeAudioData first, then our decoded(), so faults in sound.js can never hide.
      const bareDec = {}, ourDec = {};
      for (const f of ['test.wav', 'test.mp3']) {
        const res = await fetch(`assets/${f}`);
        if (!res.ok) { bareDec[f] = { missing: true }; ourDec[f] = { missing: true }; continue; }
        const raw = new Uint8Array(await res.arrayBuffer());
        try {
          const ab = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(raw.slice().buffer);
          bareDec[f] = { ok: ab.length > 0 };
        } catch (e) { bareDec[f] = { err: String(e) }; }
        try {
          const ab = await decoded(raw.slice(), true);
          ourDec[f] = { ok: ab.length > 0, dur: Number(ab.duration.toFixed(2)), ch: ab.numberOfChannels };
        } catch (e) { ourDec[f] = { err: String(e) }; }
      }
      return { acResult, sampleRate, mixedLen: mixed.length, peakL, peakR, liveState, liveReport, muted, storedMute, bareDec, ourDec };
    });
    assert.deepEqual(errors, [], `${engine}: pageerror in sound: ${errors.join('; ')}`);
    assert.equal(r.mixedLen, Math.round(48000 * 0.4));
    assert.ok(r.peakL > 0.05 && r.peakR > 0.05, `${engine}: mixOffline produced silence (${r.peakL}, ${r.peakR})`);
    assert.equal(r.muted, true);
    assert.equal(r.storedMute, 'off');

    if (r.acResult === 'running') {
      assert.equal(r.liveState, 'running', `${engine}: bare AudioContext ran, yet Sounds ctx stayed ${r.liveState}`);
      assert.equal(r.liveReport.started, 1, `${engine}: live Sounds did not start voice (${JSON.stringify(r.liveReport)})`);
      notes.push(`live AudioContext (${r.sampleRate} Hz) & Sounds.started=1`);
    } else if (engine === 'webkit') {
      unchecked.push(`webkit: live AudioContext and Sounds playback (bare AudioContext.resume() stayed ${r.acResult} in this headless Linux WPE WebKit build; OfflineAudioContext mixing and silent fallback passed)`);
    } else {
      assert.equal(r.acResult, 'running', `${engine}: bare AudioContext did not resume on click (${r.acResult})`);
    }

    const decodedNames = [], missingDecodeNames = [];
    for (const f of ['test.wav', 'test.mp3']) {
      if (r.bareDec[f]?.missing) continue;
      if (r.bareDec[f]?.ok) {
        assert.equal(r.ourDec[f]?.ok, true, `${engine}: bare decodeAudioData decoded ${f}, yet our decoded() failed (${JSON.stringify(r.ourDec[f])})`);
        decodedNames.push(f);
      } else if (engine === 'webkit') {
        missingDecodeNames.push(f);
      } else {
        assert.equal(r.bareDec[f]?.ok, true, `${engine}: bare decodeAudioData failed on ${f} (${JSON.stringify(r.bareDec[f])})`);
      }
    }
    if (missingDecodeNames.length) {
      unchecked.push(`webkit: ${missingDecodeNames.join(' / ')} decodeAudioData (bare OfflineAudioContext.decodeAudioData failed in this headless Linux WPE WebKit build without GStreamer plugins)`);
    }
    notes.push(`mixOffline, mute persistence${decodedNames.length ? `, decoded(${decodedNames.join(', ')})` : ''}`);
  } finally { await page.close(); }
  return { notes, unchecked };
}

/** Checks saves: Keeper round-trip across real reload, corrupt/oversized quarantine, two-strike early crash, hung mark, blocked storage. */
async function checkSaves({ browser, base, engine }) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 300 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(`${base}/harness.html`);
    const saved = await page.evaluate(async () => {
      localStorage.clear();
      const { Keeper } = await import('./saves.js');
      const k = new Keeper('engine-save');
      const g = { steps: 10, i: { dead: false }, save() { return { text: 'orc-save 1 1\nlevel 4\nend 1\n' }; }, load() { return true; }, free() {} };
      k.keep(g, 5000);
      return (new Keeper('engine-save').found()[0]?.text ?? null);
    });
    assert.match(saved ?? '', /level 4/);

    await page.reload();
    const r = await page.evaluate(async () => {
      const { Keeper } = await import('./saves.js');
      const { MOST_SAVE } = await import('./game.js');
      const notes = [];
      // 1. Restore after reload.
      const k1 = new Keeper('engine-save', { say: (t) => notes.push(t) });
      const g1 = { steps: 0, loaded: null, i: { dead: false }, load(t) { this.loaded = t; return true; }, free() {} };
      k1.begin(g1, () => ({ fresh: true }));
      const restored = g1.loaded;

      // 2. Two early crashes quarantine the save into "refused"; a crash without it puts it back.
      k1.stopped(10);
      const k2 = new Keeper('engine-save', { say: (t) => notes.push(t) });
      k2.begin({ steps: 0, i: { dead: false }, load() { return true; }, free() {} }, () => ({}));
      k2.stopped(10);
      const k3 = new Keeper('engine-save', { say: (t) => notes.push(t) });
      const g3 = { steps: 0, called: false, i: { dead: false }, load() { this.called = true; return true; }, free() {} };
      k3.begin(g3, () => g3);
      const quarantined = { called: g3.called, main: (new Keeper('engine-save').found()[0]?.text ?? null), refused: localStorage.getItem('orc save engine-save refused') };
      k3.stopped(5);      // fresh game also stopped -> wasn't the save's fault
      const restoredAfterInnocent = (new Keeper('engine-save').found()[0]?.text ?? null);

      // 3. Corrupt save refused -> fresh instance, kept in refused; oversized save dropped cleanly.
      localStorage.setItem('orc save bad-save', 'corrupt');
      const kb = new Keeper('bad-save', { say: (t) => notes.push(t) });
      const fresh = { isFresh: true };
      const chosen = kb.begin({ i: { dead: false }, load() { return false; }, free() {} }, () => fresh);
      const corruptRefused = localStorage.getItem('orc save bad-save refused');

      localStorage.setItem('orc save big-save', 'x'.repeat(MOST_SAVE + 10));
      const kbig = new Keeper('big-save', { say: (t) => notes.push(t) });
      kbig.begin({ i: { dead: false }, load() { return false; }, free() {} }, () => ({}));
      const bigCleared = localStorage.getItem('orc save big-save') === null && localStorage.getItem('orc save big-save refused') === null;

      // 4. Throwing storage degrades without throwing.
      const brokenStore = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
      const kpriv = new Keeper('priv', { store: brokenStore, say: (t) => notes.push(t) });
      const gp = { steps: 5, i: { dead: false }, save() { return { text: 'orc-save 1 1\na 1\nend 1\n' }; }, load() { return true; }, free() {} };
      kpriv.begin(gp, () => gp);
      kpriv.keep(gp, 5000);

      return { restored, quarantined, restoredAfterInnocent, freshUsed: chosen === fresh, corruptRefused, bigCleared };
    });
    assert.deepEqual(errors, [], `${engine}: pageerror in saves: ${errors.join('; ')}`);
    assert.match(r.restored ?? '', /level 4/);
    assert.equal(r.quarantined.called, false);
    assert.equal(r.quarantined.main, null);
    assert.match(r.quarantined.refused ?? '', /level 4/);
    assert.match(r.restoredAfterInnocent ?? '', /level 4/);
    assert.equal(r.freshUsed, true);
    assert.equal(r.corruptRefused, 'corrupt');
    assert.equal(r.bigCleared, true);
  } finally { await ctx.close(); }
  return { notes: ['reload persistence, 2-strike quarantine, innocent restore, corrupt/oversized, blocked store'], unchecked: [] };
}

/** Checks layout: Words boxes/texts/icons/images, letters.ttf webfont, scale/contrast, #stop bounds at desktop & phone sizes, and PNG screenshot. */
async function checkLayout({ browser, base, engine }) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(`${base}/harness.html`);
    const measureAt = async (width, height) => {
      await page.setViewportSize({ width, height });
      return page.evaluate(async () => {
        const { Words } = await import('./words.js');
        const { stopScreen } = await import('./memory.js');
        const host = document.querySelector('#words');
        const w = new Words(host);
        w.show([
          'box tl 4 4 38 12 2 111824cc',
          'box bl 4 4 40 2 1 33cc88ff',
          'text tl 6 6 5 ffffffff SCORE 9876',
          'icon tr 4 4 6 ffcc00ff M 10 50 L 50 10 L 90 50 Z',
          'image br 4 4 8 8 dot.png 0.5',
        ].join('\n'), innerWidth, innerHeight);
        await document.fonts.load('600 16px Letters');
        await document.fonts.ready;
        await w.ready();
        const loadedLetters = [...document.fonts].some((f) => f.family.replace(/['"]/g, '') === 'Letters' && f.status === 'loaded');
        const kids = [...host.children];
        const rects = kids.map((el) => {
          const r = el.getBoundingClientRect();
          return { cls: el.className.baseVal ?? el.className, tag: el.tagName, w: Math.round(r.width), h: Math.round(r.height), inBounds: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 };
        });
        // Check scale + contrast mode.
        w.scale = 1.5; w.contrast = true;
        w.show('text tl 6 6 5 ffffffff SCORE 9876\n', innerWidth, innerHeight);
        const scaledH = Math.round(host.children[0].getBoundingClientRect().height);
        const contrastBg = getComputedStyle(host.children[0]).backgroundColor;
        // Check stop screen with lower-quality link stays within viewport.
        const stop = document.querySelector('#stop');
        const scr = stopScreen({ kind: 'card', memory: true, level: 1, href: location.href });
        stop.hidden = false;
        stop.querySelector('h1').textContent = scr.title;
        stop.querySelector('p').textContent = scr.text;
        stop.querySelector('a')?.remove();
        const a = document.createElement('a'); a.href = scr.link.href; a.textContent = scr.link.label; stop.appendChild(a);
        const stopRect = stop.getBoundingClientRect(), linkRect = a.getBoundingClientRect();
        stop.hidden = true;
        return { loadedLetters, rects, scaledH, contrastBg, stopInBounds: stopRect.width <= innerWidth + 1 && linkRect.left >= 0 && linkRect.right <= innerWidth + 1 && linkRect.bottom <= innerHeight + 1 };
      });
    };
    const desktop = await measureAt(1280, 720);
    const phone = await measureAt(390, 844);
    const shot = await page.screenshot({ type: 'png' });
    assert.deepEqual(errors, [], `${engine}: pageerror in layout: ${errors.join('; ')}`);
    for (const [label, m] of [['1280x720', desktop], ['390x844', phone]]) {
      assert.equal(m.loadedLetters, true, `${engine} ${label}: letters.ttf did not load`);
      assert.equal(m.rects.length, 5, `${engine} ${label}: expected 5 HUD nodes`);
      for (const r of m.rects) assert.ok(r.w > 0 && r.h > 0 && r.inBounds, `${engine} ${label}: bad rect ${JSON.stringify(r)}`);
      assert.ok(m.scaledH > m.rects[2].h * 1.2, `${engine} ${label}: 1.5x text scale did not grow text (${m.rects[2].h} -> ${m.scaledH})`);
      assert.match(m.contrastBg, /17,\s*17,\s*17/, `${engine} ${label}: high contrast background missing (${m.contrastBg})`);
      assert.equal(m.stopInBounds, true, `${engine} ${label}: #stop screen overflowed viewport`);
    }
    assert.ok(shot.length > 100 && shot.readUInt32BE(0) === 0x89504e47, `${engine}: invalid PNG screenshot`);
  } finally { await page.close(); }
  return { notes: ['letters.ttf, box/text/icon/image HUD, scale/contrast, #stop at 1280x720 & 390x844, PNG shot'], unchecked: [] };
}

export const CHECKS = { start: checkStart, input: checkInput, touch: checkTouch, sound: checkSound, saves: checkSaves, layout: checkLayout };

/** Which engines a standalone `node --test cli/tests/engines/<part>.test.mjs` run targets. */
export function selectedEngines() {
  const raw = (process.env.ORC_ENGINES ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return raw.length ? raw : Object.keys(ENGINES);
}

/** Registers node:test cases for one check part across the selected engines. */
export function registerPart(partName) {
  const engines = selectedEngines();
  let server;
  before(async () => { server = await createServer(); });
  after(() => { server?.close(); });
  for (const engine of engines) {
    const missing = engine === 'chrome' ? null : (!enginePins?.[engine] ? 'not pinned for this system' : wrongEngine(engine));
    test(`${partName} in ${engine}`, { skip: missing ? `${engine} ${missing} (run: orc doctor --install --engines)` : false }, async () => {
      const browser = await launchEngine(engine);
      try { await CHECKS[partName]({ browser, base: server.base, engine }); } finally { await browser.close(); }
    });
  }
}
