// What a phone does to a page: two fingers that zoom it, a notch, a home bar, and a graphics card that is taken away. And how a game
// that fell begins again by itself, and how a page that is older than the uploaded game loads itself anew. All in a browser that plays
// a phone, none of it on a real one.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { launch } from '../lib/browser.mjs';
import { STEADY, Falls, uploadedAnew } from '../web/again.js';
import { layout } from '../web/thumbs.js';
import { game as folder, narrow } from './kit.mjs';
import { APART, interrupt } from './windows.mjs';

const until = async (what, long = 20000) => { for (const from = Date.now(); Date.now() - from < long;) { if (await what()) return true; await new Promise((r) => { setTimeout(r, 50); }); } return false; };
const list = (sizes) => `<!doctype html><script type="application/json" id="orc-files">${JSON.stringify(sizes)}</script>`;

test('twice in a row it may begin again, and a minute of play clears the count', () => {
  const f = new Falls();
  assert.deepEqual([f.may(), f.may(), f.may()], [true, true, false]);
  f.played(STEADY - 1);
  assert.equal(f.may(), false, 'not yet a minute');
  f.played(STEADY);
  assert.equal(f.may(), true);
});

test('a page loads itself anew only for another upload, once for each, and never without a place to note it down', async () => {
  const shelf = () => { const all = new Map(); return { getItem: (k) => all.get(k) ?? null, setItem: (k, v) => { all.set(k, v); } }; };
  const old = '{"game.wasm":5,"assets/a.glb":7}', href = 'https://example.com/play/?level=low#x';
  const ask = (body, store, more = {}) => uploadedAnew({ own: old, href, store, fetch: async (at, how) => { assert.deepEqual([at, how.cache], ['https://example.com/play/?level=low', 'no-store']); return { ok: true, text: async () => body }; }, ...more });
  const store = shelf(), next = list({ 'game.wasm': 6, 'assets/b.glb': 7 });
  assert.equal(await ask(list(JSON.parse(old)), store), false, 'the same upload: the file is simply missing');
  assert.equal(await ask(next, store), true);
  assert.equal(await ask(next, store), false, 'the old page came again from somewhere on the way');
  assert.equal(await ask(list({ 'game.wasm': 9 }), store), true, 'the upload after that');
  const later = shelf();
  assert.equal(await ask(next, later, { may: () => false }), false, 'somebody is in the middle of a game that would be lost');
  assert.equal(await ask(next, later), true, 'and that upload is not used up by it');
  for (const body of ['', '<h1>Not found</h1>', list({}).replace('orc-files', 'other')]) assert.equal(await ask(body, shelf()), false, body);
  assert.equal(await ask(next, shelf(), { own: undefined }), false);
  assert.equal(await ask(next, shelf(), { fetch: async () => { throw new TypeError('no line'); } }), false);
  assert.equal(await ask(next, shelf(), { fetch: async () => ({ ok: false, text: async () => next }) }), false);
  assert.equal(await ask(next, { getItem: () => null, setItem: () => { throw new Error('full'); } }), false);
  assert.equal(await ask(next, { getItem: () => null, setItem: () => {} }), false, 'a store that forgets would go round for ever');
});

test('stick and keys lie the same on a part of the screen, only moved', () => {
  const whole = layout(4, 700, 340), part = layout(4, 700, 340, 50, 20);
  assert.deepEqual(part.keys, whole.keys.map((k) => ({ ...k, x: k.x + 50, y: k.y + 20 })));
  assert.deepEqual([part.stick.x, part.stick.y, part.stick.r], [whole.stick.x + 50, whole.stick.y + 20, whole.stick.r]);
  assert.deepEqual([part.isLeft(399, 200), part.isLeft(401, 200), part.isLeft(100, 90)], [true, false, false]);
});

// --- the real page ---
/** Goes right and saves how far; C crashes it. Its words say the arrow's place and have one at each kind of edge. */
const g = folder(({ swap }) => {
  swap('game/game.blood', '{"name": "Test square",', '{"name": "Test square", "saves": "square", "thumbs": [0, 2],');
  swap('game/game.blood', '{"name": "crash", "keys": []}', '{"name": "crash", "keys": ["KeyC"]}');
  swap('game/game.blood', '    pub got: u32 = 0\n', '    pub got: u32 = 0\n    pub mark: u32 = 0\n    pub px: f32 = 0.0\n    pub py: f32 = 0.0\n');
  swap('game/game.blood', 'if held & RIGHT != 0 { g.x += 0.0625 }', 'if held & RIGHT != 0 { g.mark += 1 }');
  swap('game/web.blood', '_point_x: f32, _point_y: f32', 'point_x: f32, point_y: f32');
  swap('game/web.blood', 'g.step(held)', 'g.step(held)\n    g.px = point_x\n    g.py = point_y');
  swap('game/web.blood', 'text tl 5 5 5 ffffffff place ${g.x}', 'text tl 5 5 5 ffffffff mark ${g.mark} steps ${g.steps} at ${g.px} ${g.py}\\ntext c 0 0 5 ffffffff middle\\ntext br 4 4 5 ffffffff low');
  swap('game/web.blood', '\n    6\n}', `
    6
}
@export("orc_save")
pub fn c_save(h: u64, mut out: [u8]) -> u32 {
    let g = std.hot.box_take<Game>(h)
    let text = if g.mark > 0 { "\${g.mark}" } else { "" }
    std.hot.box_put(h, move g)
    copy_out(mut out, text)
}
@export("orc_load")
pub fn c_load(h: u64, bytes: [u8]) -> u32 {
    let g = std.hot.box_take<Game>(h)
    let taken: u32 = 0
    if (try std.text.from_utf8_slice(bytes)) is .Ok(text) {
        let parsed: Option<u64> = try std.num.parse_u64(text.clone())
        if parsed is .Some(n) { g.mark = n.to_u32() ; taken = 1 }
    }
    std.hot.box_put(h, move g)
    taken
}
`);
});
let browser, open, url;
before(async () => {
  browser = await launch();
  open = spawn(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'open', '--json'], { cwd: g.at, ...APART, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ORC_NO_BROWSER: '1' } });
  url = await new Promise((done, fail) => { let said = ''; open.stdout.on('data', (d) => { said += d; try { done(JSON.parse(said).url); } catch { /* not all of it yet */ } }); open.on('close', () => fail(Error(`it ended: ${said}`))); });
});
after(async () => { await browser?.close(); if (open && open.exitCode === null) { const over = new Promise((done) => { open.on('close', done); }); interrupt(open); await over; } g.end(); });

const PHONE = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true };
/** A page as a visitor of a published game has it. `about`: what the game says of itself besides. `edges`: notch and home bar. */
async function visit({ about = null, saves = true, edges = null, files = (t) => t, before: early = () => {}, on = browser, dev = false } = {}) {
  const context = await on.newContext(PHONE), page = await context.newPage(), line = await context.newCDPSession(page);
  if (!dev) await page.route((u) => u.pathname === '/', async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: files((await a.text()).replace('<meta name="orc-dev" content="1">', '')) }); });
  if (about || !saves) await page.route('**/game.js', async (r) => { const a = await r.fetch(), text = await a.text(); assert.equal(text.split('return a;').length, 2); await r.fulfill({ response: a, body: text.replace('return a;', `Object.assign(a, ${JSON.stringify(about ?? {})}); if (a.thumbs === null) delete a.thumbs; ${saves ? '' : 'delete a.saves;'} return a;`) }); });
  await early(page);
  if (edges) await line.send('Emulation.setSafeAreaInsetsOverride', { insets: edges });
  await page.goto(url);
  const told = () => page.evaluate(() => { const m = document.querySelector('#loading') ? null : /mark (\S+) steps (\S+) at (\S+) (\S+)/.exec(document.querySelector('#words').innerText); return m && { mark: +m[1], steps: +m[2], at: [+m[3], +m[4]] }; }).catch(() => null);
  const touch = (type, ...at) => line.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) });
  const begun = async () => assert.ok(await until(async () => (await told())?.steps > 0), `it runs: ${await page.locator('#stop').innerText()}`);
  return { page, line, told, touch, begun, stopped: () => page.locator('#stop').isVisible(), close: () => context.close() };
}
const pinch = async (v, x, y) => { await v.touch('touchStart', [x - 12, y], [x + 12, y]); for (let k = 1; k <= 12; k++) await v.touch('touchMove', [x - 12 - k * 8, y], [x + 12 + k * 8, y]); await v.touch('touchEnd'); await new Promise((r) => { setTimeout(r, 300); }); return v.page.evaluate(() => visualViewport.scale); };
const goes = async (v, to) => { await v.page.keyboard.down('ArrowRight'); assert.ok(await until(async () => (await v.told())?.mark >= to), 'it goes on'); await v.page.keyboard.up('ArrowRight'); await new Promise((r) => { setTimeout(r, 100); }); return (await v.told()).mark; };

test('two fingers on the game, its button and its panel don\'t zoom the page, and a page that is zoomed can be left', async () => {
  const v = await visit();
  try {
    await v.begun();
    const middle = (what) => v.page.locator(what).evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    assert.equal(await pinch(v, 422, 100), 1, 'over the picture');
    assert.equal(await pinch(v, ...await middle('#controls')), 1, 'over Controls');
    await v.page.locator('#controls').evaluate((e) => e.click());
    assert.equal(await pinch(v, ...await middle('#settings h2')), 1, 'over the panel');
    await v.touch('touchStart', [422, 300]); for (let k = 1; k <= 12; k++) await v.touch('touchMove', [422, 300 - k * 14]); await v.touch('touchEnd');
    assert.ok(await until(() => v.page.locator('#settings').evaluate((e) => e.scrollTop > 40), 5000), 'the panel still scrolls');
    await v.page.locator('#settings').getByText('Done', { exact: true }).evaluate((e) => e.click());
    // Somebody zoomed it all the same, before the game was there or by another way.
    await v.line.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
    assert.ok(await until(() => v.page.evaluate(() => visualViewport.scale > 1.5 && getComputedStyle(document.querySelector('canvas')).touchAction === 'auto'), 5000), 'then two fingers may take it back');
    await v.line.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
    assert.ok(await until(() => v.page.evaluate(() => getComputedStyle(document.querySelector('canvas')).touchAction === 'none'), 5000));
    // Safari asks this way, on a phone and on a trackpad.
    const asks = (what) => v.page.evaluate((what) => { const e = new Event('gesturestart', { bubbles: true, cancelable: true }); document.querySelector(what).dispatchEvent(e); return e.defaultPrevented; }, what);
    assert.deepEqual([await asks('canvas'), await asks('#stop')], [true, false]);
  } finally { await v.close(); }
});

test('while a game loads two fingers don\'t zoom it either', async () => {
  let go;
  const waits = new Promise((done) => { go = done; }), v = await visit({ before: (page) => page.route('**/colours.txt', async (r) => { await waits; await r.continue(); }) });
  try {
    await v.page.locator('#loading').waitFor();
    assert.equal(await pinch(v, 422, 195), 1);
    go();
    await v.begun();
  } finally { go(); await v.close(); }
});

const EDGES = { top: 20, left: 60, right: 50, bottom: 24 };
const box = (page, what) => page.evaluate((what) => { const e = what.startsWith('=') ? [...document.querySelectorAll('#words > *')].find((x) => x.textContent.startsWith(what.slice(1))) : document.querySelector(what), r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: innerWidth - r.right, bottom: innerHeight - r.bottom, middle: [r.left + r.width / 2, r.top + r.height / 2] }; }, what);
test('a notch and a home bar: the picture fills the screen, and words, keys, stick and button keep clear of them', async () => {
  const [plain, v] = [await visit(), await visit({ edges: EDGES })];
  try {
    await plain.begun();
    await v.begun();
    assert.deepEqual(await v.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }), [0, 0, 844, 390]);
    const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.6, `${what}: ${a} and not ${b}`);
    const [a, b] = [await box(plain.page, '=mark'), await box(v.page, '=mark')];
    near(b.left, a.left + 60, 'top left, from the left');
    near(b.top, a.top + 20, 'top left, from above');
    const [c, d] = [await box(plain.page, '=low'), await box(v.page, '=low')];
    near(d.right, c.right + 50, 'bottom right, from the right');
    near(d.bottom, c.bottom + 24, 'bottom right, from below');
    assert.deepEqual((await box(v.page, '=middle')).middle, (await box(plain.page, '=middle')).middle, 'what is fixed to the middle stays over the picture');
    const discs = await v.page.locator('#thumbs > div').evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, innerWidth - r.right, innerHeight - r.bottom]; }));
    assert.equal(discs.length, 4);
    for (const [left, top, right, bottom] of discs) assert.ok(left >= 60 && top >= 20 && right >= 50 && bottom >= 24, JSON.stringify([left, top, right, bottom]));
    const button = await box(v.page, '#controls');
    assert.ok(button.right >= 58 && button.top >= 20, JSON.stringify(button));
    // the phone is turned, and the key is where it is seen
    await v.page.setViewportSize({ width: 390, height: 844 });
    await v.line.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, left: 0, right: 0, bottom: 34 } });
    assert.ok(await until(async () => Math.abs((await box(v.page, '=mark')).top - (390 / 100 * 5 + 59)) < 0.6), 'the words follow');
    const key = await v.page.locator('#thumbs > div', { hasText: 'right' }).evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, low: innerHeight - r.bottom }; });
    assert.ok(key.low >= 34, JSON.stringify(key));
    const { mark } = await v.told();
    await v.page.touchscreen.tap(key.x, key.y);
    assert.ok(await until(async () => (await v.told()).mark > mark, 5000), 'a tap on it counts');
  } finally { await plain.close(); await v.close(); }
});

test('a game that aims has its whole picture clear of a notch, and a finger is where it says', async () => {
  const v = await visit({ about: { mouse: 'point', touch: true, thumbs: null }, edges: EDGES });
  try {
    await v.begun();
    const [width, height] = [844 - 110, 390 - 44];
    assert.deepEqual(await v.page.evaluate(() => ['canvas', '#words'].map((e) => { const r = document.querySelector(e).getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })), [[60, 20, width, height], [60, 20, width, height]]);
    await v.page.touchscreen.tap(60 + width / 4, 20 + height / 4);
    assert.ok(await until(async () => { const { at } = await v.told(); return Math.abs(at[0] + 0.5) < 0.004 && Math.abs(at[1] - 0.5) < 0.004; }, 5000), JSON.stringify(await v.told()));
    assert.ok(Math.abs((await box(v.page, '=mark')).left - (60 + height / 100 * 5)) < 0.6);
  } finally { await v.close(); }
});

test('the picture has the size of its place on the page, whatever the window says of itself', async () => {
  // As a phone's window does while its bars slide or the page is zoomed.
  const v = await visit({ about: { mouse: 'point', touch: true, thumbs: null }, before: (page) => page.addInitScript(() => { for (const [k, n] of [['innerWidth', 300], ['innerHeight', 700]]) Object.defineProperty(window, k, { get: () => n }); }) });
  try {
    await v.begun();
    assert.deepEqual(await v.page.evaluate(() => { const c = document.querySelector('canvas'); return [c.width, c.height]; }), [844, 390]);
    await v.page.touchscreen.tap(633, 97.5);
    assert.ok(await until(async () => { const { at } = await v.told(); return Math.abs(at[0] - 0.5) < 0.004 && Math.abs(at[1] - 0.5) < 0.004; }, 5000), JSON.stringify(await v.told()));
  } finally { await v.close(); }
});

test('a crash: the game goes on from its save by itself, twice in a row, and then says that it stopped', async () => {
  const v = await visit();
  try {
    await v.begun();
    const cards = () => v.page.evaluate(() => document.querySelectorAll('canvas, #controls, #thumbs, #settings').length);
    const whole = await cards(), mark = await goes(v, 5);
    for (const turn of [1, 2]) {
      // past the first ten seconds of the game the save isn't blamed
      assert.ok(await until(async () => (await v.told())?.steps >= 620, 60000), 'ten seconds of play');
      await v.page.keyboard.press('KeyC');
      assert.ok(await until(async () => (await v.told())?.steps < 500), `it begins again, turn ${turn}`);
      assert.equal((await v.told()).mark, mark, 'with all that was reached');
      assert.match(await v.page.locator('#again').innerText(), /goes on from your last save/);
      assert.equal(await v.stopped(), false);
      assert.equal(await cards(), whole, 'nothing is there twice');
    }
    assert.ok(await until(async () => (await v.told())?.steps >= 620, 60000));
    await v.page.keyboard.press('KeyC');
    assert.ok(await until(v.stopped));
    assert.match(await v.page.locator('#stop').innerText(), /The game stopped/);
    await v.page.reload();
    assert.ok(await until(async () => (await v.told())?.mark === mark), 'and whoever loads the page has it all');
  } finally { await v.close(); }
});

test('letters of the game\'s own are there once, however often it begins', async () => {
  const v = await visit({ about: { font: 'own.ttf' }, before: (page) => page.route('**/own.ttf', (r) => r.fulfill({ body: narrow() })) }), own = () => v.page.evaluate(() => [...document.fonts].filter((f) => f.family === 'Own').length);
  try {
    await v.begun();
    assert.equal(await own(), 1);
    await v.page.keyboard.press('KeyC');
    assert.ok(await until(() => v.page.locator('#again').isVisible()));
    assert.equal(await own(), 1);
  } finally { await v.close(); }
});

test('a save that crashes the game twice at once is not put aside behind the player\'s back', async () => {
  const v = await visit();
  try {
    await v.begun();
    const mark = await goes(v, 3), key = 'orc save square';
    await v.page.reload();
    for (const turn of [1, 2]) {
      await v.begun();
      assert.equal((await v.told()).mark, mark, `turn ${turn}`);
      await v.page.keyboard.press('KeyC');
      if (turn === 1) assert.ok(await until(() => v.page.locator('#again').isVisible()));
    }
    assert.ok(await until(v.stopped), 'the second time it says so');
    assert.equal(await v.page.locator('#again').count(), 0, 'and not that it goes on');
    assert.ok(await v.page.evaluate((key) => localStorage.getItem(`${key} a`) !== null || localStorage.getItem(`${key} b`) !== null, key), 'and the save is still in its place');
  } finally { await v.close(); }
});

/** In the page: `lose()` takes the last card away, and `cards` counts those that were asked for. `fails`: the numbers of those that don't come. */
const cardsOf = (page, fails = []) => page.addInitScript((fails) => {
  window.cards = 0;
  const ask = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function device(...a) {
    window.cards += 1;
    if (fails.includes(window.cards)) throw new Error('no card');
    const d = await ask.apply(this, a);
    let lose;
    Object.defineProperty(d, 'lost', { value: new Promise((done) => { lose = () => done({ reason: 'unknown', message: 'gone' }); }) });
    window.lose = lose;
    if (window.losesNext) { window.losesNext = false; lose(); }
    return d;
  };
}, fails);

test('after a lost card a save that crashes the game is still found out', async () => {
  const v = await visit({ before: (page) => cardsOf(page) });
  try {
    await v.begun();
    await goes(v, 3);
    await v.page.evaluate(() => window.lose());
    assert.ok(await until(() => v.page.locator('#again').isVisible()));
    await v.begun();
    await v.page.keyboard.press('KeyC');
    assert.ok(await until(() => v.page.evaluate(() => localStorage.getItem('orc save square strikes') === '1')), 'the card is not to blame for this one');
  } finally { await v.close(); }
});

test('every phone makes only a few pipelines at once before the first picture, whichever WebGPU it has, and a computer as many as it likes', async () => {
  const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1', mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
  const android = 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36', linux = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36';
  for (const [ua, fingers, few] of [[iPhone, 5, true], [android, 5, true], [mac, 5, true], [mac, 0, false], [linux, 10, false]]) {
    const v = await visit({ on: { newContext: (o) => browser.newContext({ ...o, userAgent: ua }) }, before: async (page) => {
      await page.addInitScript((n) => { Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => n }); }, fingers);
      await page.route('**/host.js', async (r) => { const a = await r.fetch(), text = await a.text(), at = 'async pipelineSoon(o) {'; assert.equal(text.split(at).length, 2); await r.fulfill({ response: a, body: text.replace(at, `${at} globalThis.places ??= this.places;`) }); });
    } });
    try {
      await v.begun();
      assert.equal(await v.page.evaluate(() => (window.places === Infinity ? 'all' : window.places)), few ? 4 : 'all', `${ua.slice(13, 40)}, ${fingers}`);
    } finally { await v.close(); }
  }
});
test('no second card for the lower quality, and one that is lost while the game begins or begins again: it never stays at the loading page', async () => {
  const short = await visit({ before: async (page) => { await cardsOf(page, [2, 3, 4, 5, 6]); await page.addInitScript(() => { const pop = GPUDevice.prototype.popErrorScope; GPUDevice.prototype.popErrorScope = async function own() { await pop.call(this); return new GPUOutOfMemoryError('out of space'); }; }); } });
  try {
    assert.ok(await until(short.stopped), 'it says so');
    // The page asks for it five times. Then it says what it found, and not what was wrong with the first one.
    assert.match(await short.page.locator('#stop').innerText(), /without the graphics card/);
    assert.equal(await short.page.evaluate(() => window.cards), 6);
    assert.equal(await short.page.locator('#loading').count(), 0);
  } finally { await short.close(); }
  const v = await visit({ before: (page) => cardsOf(page) });
  try {
    await v.begun();
    await v.page.evaluate(() => { window.losesNext = true; window.lose(); });
    assert.ok(await until(async () => await v.page.evaluate(() => window.cards) === 3), 'the second one went, too, and a third is asked for');
    await v.begun();
    assert.equal(await v.stopped(), false);
  } finally { await v.close(); }
  // Too little room while pipelines are made side by side, whether the card goes or says so itself: with the next one they are made one after the other.
  for (const goes of [true, false]) {
    const full = await visit({ before: async (page) => { await cardsOf(page); await page.addInitScript((goes) => {
      const D = GPUDevice.prototype, pop = D.popErrorScope;
      window.made = [];
      for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) { const own = D[name]; D[name] = function made(d) { window.made.push(`${name} ${window.cards}`); if (goes && window.cards === 1) window.lose(); return own.call(this, d); }; }
      if (!goes) D.popErrorScope = async function own() { const first = window.cards === 1, said = await pop.call(this); return first ? new GPUOutOfMemoryError('out of space') : said; };
    }, goes); } });
    try {
      await full.begun();
      assert.deepEqual([...new Set(await full.page.evaluate(() => window.made))], ['createRenderPipelineAsync 1', 'createRenderPipeline 2'], goes ? 'it goes' : 'it says so');
    } finally { await full.close(); }
  }
});

test('with less room for old surfaces the game begins once and never again, however often the card refuses, also after a lost card', async () => {
  // `first`: how many beginnings have no room. From `window.full` on no other one has any, either.
  const poor = (first, told) => async (page) => {
    page.on('console', (m) => { const k = /Trying once (.*)\.$/.exec(m.text()); if (k) told.push(k[1]); });
    await cardsOf(page);
    await page.addInitScript((first) => {
      const pop = GPUDevice.prototype.popErrorScope;
      let begins = 0;
      GPUDevice.prototype.popErrorScope = async function own() { const e = await pop.call(this); begins += 1; return window.full || begins <= first ? new GPUOutOfMemoryError('out of space') : e; };
    }, first);
  }, both = ['at low quality', 'with less room for old surfaces'], rest = () => new Promise((r) => { setTimeout(r, 2000); });
  const never = [], v = await visit({ about: { store: true }, before: poor(99, never) });
  try {
    assert.ok(await until(v.stopped), 'it says so');
    await rest();
    assert.match(await v.page.locator('#stop').innerText(), /memory/i);
    assert.equal(await v.page.evaluate(() => window.cards), 4, 'medium, medium with one pipeline after the other, low, low with less room, and then no more');
    assert.deepEqual(never, both);
  } finally { await v.close(); }
  const once = [], w = await visit({ about: { store: true }, before: poor(3, once) });
  try {
    await w.begun();
    assert.equal(await w.page.evaluate(() => window.cards), 4);
    // It remembers that there is little room: on a new card it doesn't try the usual size first, and not the smaller one a second time.
    await w.page.evaluate(() => { window.full = true; window.lose(); });
    assert.ok(await until(w.stopped), 'it says so');
    await rest();
    assert.equal(await w.page.evaluate(() => window.cards), 5);
    assert.deepEqual(once, both);
  } finally { await w.close(); }
});

test('whoever makes the game reads at once why it crashed, and what fails before the first step isn\'t tried again', async () => {
  const maker = await visit({ dev: true });
  try {
    await maker.begun();
    await maker.page.keyboard.press('KeyC');
    assert.ok(await until(maker.stopped));
    assert.equal(await maker.page.locator('#again').count(), 0);
    // on a very low screen all of it can be reached
    await maker.page.setViewportSize({ width: 320, height: 90 });
    const ends = await maker.page.evaluate(() => { const s = document.querySelector('#stop'), top = document.querySelector('#stop h1').getBoundingClientRect().top; s.scrollTop = 9999; return [top, document.querySelector('#stop p').getBoundingClientRect().bottom, innerHeight]; });
    assert.ok(ends[0] >= 0 && ends[1] <= ends[2], JSON.stringify(ends));
  } finally { await maker.close(); }
  let loads = 0;
  const v = await visit({ before: async (page) => { await page.route('**/game.wasm', (r) => { loads += 1; return r.continue(); }); await page.addInitScript(() => { const own = GPUQueue.prototype.submit; GPUQueue.prototype.submit = function submit() { GPUQueue.prototype.submit = own; throw new Error('a picture that can\'t be'); }; }); } });
  try {
    assert.ok(await until(v.stopped));
    assert.equal(loads, 1);
  } finally { await v.close(); }
});

test('the graphics card is really gone: the game begins again on a new one, also in a page that was hidden meanwhile', async () => {
  const own = await launch();
  try {
    const v = await visit({ on: own });
    await v.begun();
    const mark = await goes(v, 4), line = await own.newBrowserCDPSession();
    await v.page.evaluate(() => { window.cards = 0; const ask = GPUAdapter.prototype.requestDevice; GPUAdapter.prototype.requestDevice = function device(...a) { window.cards += 1; return ask.apply(this, a); }; });
    await line.send('Browser.crashGpuProcess').catch(() => {});
    assert.ok(await until(async () => await v.page.evaluate(() => window.cards) >= 1 && (await v.told())?.steps > 0, 40000), await v.page.locator('#stop').innerText());
    assert.equal((await v.told()).mark, mark);
    assert.equal(await v.stopped(), false);
    await goes(v, mark + 2);
    await v.close();
  } finally { await own.close(); }
  // A phone takes it from a hidden page. Nothing is asked for until somebody looks again.
  const v = await visit({ saves: false, before: (page) => cardsOf(page) });
  try {
    await v.begun();
    await v.page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); window.lose(); });
    await new Promise((r) => { setTimeout(r, 1200); });
    assert.equal(await v.page.evaluate(() => window.cards), 1, 'not while it is hidden');
    await v.page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
    await v.begun();
    assert.equal(await v.page.evaluate(() => window.cards), 2);
    assert.match(await v.page.locator('#again').innerText(), /has begun again/, 'a game that saves nothing says so');
    for (const last of [false, true]) {
      await v.page.evaluate(() => window.lose());
      if (last) assert.ok(await until(v.stopped)); else await v.begun();
    }
    assert.match(await v.page.locator('#stop').innerText(), /stopped responding/);
    assert.equal(await v.page.evaluate(() => window.cards), 3, 'twice again and no more');
  } finally { await v.close(); }
});

test('a file that is gone after a new upload: the page loads itself anew once, and not for a file that is simply missing', async () => {
  const visits = async (files) => { let pages = 0; const v = await visit({ files: (t) => files(t, ++pages), before: (page) => page.route('**/colours.txt', (r) => (pages > 1 && files === fresh ? r.continue() : r.fulfill({ status: 404, body: '' }))) }); return { v, pages: () => pages }; };
  const renamed = (t) => t.replace(/("game\.wasm":)(\d+)/, (_, a, n) => `${a}${+n + 1}`);
  // 1: the visitor's page. 2: what the page finds when it looks. 3: the page loaded anew.
  function fresh(t, n) { return n > 1 ? renamed(t) : t; }
  const same = (t) => t, stale = (t, n) => (n % 2 ? t : renamed(t));      // stale: whoever loads the page gets the old one from some store on the way
  for (const [files, pages, what] of [[fresh, 3, 'a new upload'], [same, 2, 'simply missing'], [stale, 4, 'an old page from a store']]) {
    const one = await visits(files);
    try {
      await one.v.begun();
      await new Promise((r) => { setTimeout(r, 500); });
      assert.equal(one.pages(), pages, what);
    } finally { await one.v.close(); }
  }
  // two files at once: one answer for both, and nothing is told of a file that the next page has
  let n = 0;
  const said = [], two = await visit({ about: { font: 'own.ttf' }, files: (t) => fresh(t, ++n), before: async (page) => { page.on('console', (m) => { if (/didn't come/.test(m.text())) said.push(m.text()); }); for (const f of ['colours.txt', 'own.ttf']) await page.route(`**/${f}`, (r) => (n > 1 && f !== 'own.ttf' ? r.continue() : n > 1 ? r.fulfill({ body: narrow() }) : r.fulfill({ status: 404, body: '' }))); } });
  try {
    await two.begun();
    assert.deepEqual([n, said], [3, []]);
  } finally { await two.close(); }
});

test('a part of the page that doesn\'t come and a new upload together: the page loads itself anew twice at most, and then it stays', async () => {
  const renamed = (t) => t.replace(/("game\.wasm":)(\d+)/, (_, a, n) => `${a}${+n + 1}`), NEVER = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  // `parts`: the pages, counted from 1, that miss link.js. `old`: whoever loads the page gets the old one for ever, and only the look for a new upload sees that one.
  for (const [what, parts, old, pages, says] of [
    ['a part, then the upload', [1], false, 3, false],
    ['a part, then the upload, then a part again', [1, 3], false, 3, true],
    ['the upload, then a part', [2], false, 2, true],
    ['a part, then the old page for ever', [1], true, 3, false],
    ['a part that never comes', NEVER, false, 2, true],
  ]) {
    let here = 0;
    const v = await visit({ files: (t) => t, before: async (page) => {
      page.on('request', (r) => { if (r.isNavigationRequest()) here += 1; });
      await page.route('**/link.js', (r) => (parts.includes(here) ? r.abort('connectionreset') : r.continue()));
      await page.route('**/colours.txt', (r) => r.fulfill({ status: 404, body: '' }));
      // The newest route counts, so this one stands in front of visit's own. The look for a new upload is no navigation.
      await page.route('**/', async (r) => { const a = await r.fetch(), t = (await a.text()).replace('<meta name="orc-dev" content="1">', ''), first = here === 1 || (here === 2 && parts.includes(1)); await r.fulfill({ response: a, body: r.request().isNavigationRequest() && (old || first) ? t : renamed(t) }); });
    } });
    try {
      if (says) assert.ok(await until(async () => await v.stopped().catch(() => false) && here === pages), `${what}: ${here} pages`); else assert.ok(await until(async () => here === pages && (await v.told())?.steps > 0), `${what}: ${here} pages`);
      await new Promise((r) => { setTimeout(r, 1200); });
      assert.equal(here, pages, what);
      if (says) assert.match(await v.page.locator('#stop').innerText(), /didn’t load completely/, what); else assert.equal(await v.stopped(), false, what);
    } finally { await v.close(); }
  }
});
