// How a page comes to its graphics card: asked again when the browser gives none, what the stop page says then, and the Chrome window of orc's own.
// No test opens a window: Chrome is a stand-in there, and PATH holds nothing else.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { launch } from '../lib/browser.mjs';
import { cannot, chromeHere, noWindow, switches } from '../lib/window.mjs';
import { noCard } from '../web/cannot.js';
import { Ahead, LATER, PAUSES, cardName, findCard } from '../web/card.js';
import { game } from './kit.mjs';
import { APART, WINDOWS, interrupt } from './windows.mjs';

const ORC = path.join(import.meta.dirname, '../orc.mjs'), running = new Set();
const until = async (what, long = 60000) => { for (const from = Date.now(); Date.now() - from < long;) { if (await what()) return true; await new Promise((r) => { setTimeout(r, 50); }); } return false; };
/** `orc open` at work, with a stand-in for Chrome that writes down what it was started with. */
async function start(g, ...args) {
  const fake = g.file('fake'), said = g.file('chrome-args'), ends = fs.existsSync(g.file('chrome-ends')) ? fs.readFileSync(g.file('chrome-ends'), 'utf8') : '0';
  fs.mkdirSync(fake, { recursive: true });
  fs.writeFileSync(path.join(fake, 'google-chrome-stable'), `#!/bin/sh\nprintf '%s\\n' "$@" > '${said}'\nexit ${ends}\n`, { mode: 0o755 });
  const c = spawn(process.execPath, [ORC, 'open', ...args, '--json'], { cwd: g.at, ...APART, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PATH: fake, DISPLAY: ':none', ORC_NO_BROWSER: '', CI: '', SSH_CONNECTION: '', SSH_TTY: '' } });
  running.add(c);
  let out = '', err = '';
  c.stderr.on('data', (d) => { err += d; });
  const over = new Promise((done) => { c.on('close', (code) => { running.delete(c); done(code); }); });
  const first = await new Promise((done, fail) => { c.stdout.on('data', (d) => { out += d; try { done(JSON.parse(out)); } catch { /* not all of it yet */ } }); over.then((r) => fail(Error(`it ended: ${r} ${out} ${err}`))); });
  return { url: first.url, said: () => err, started: () => (fs.existsSync(said) ? fs.readFileSync(said, 'utf8').trim().split('\n') : null), end: () => { interrupt(c); return over; } };
}
const g = game();
let browser, o;
before(async () => { [browser, o] = await Promise.all([launch(), start(g)]); });
after(async () => { await browser?.close(); await o?.end(); for (const c of running) c.kill('SIGKILL'); g.end(); });

/** In the page: counts the questions, and answers the first `n` with nothing. */
const noAtFirst = (n) => { const own = GPU.prototype.requestAdapter; window.asked = 0; GPU.prototype.requestAdapter = async function requestAdapter(a) { if (a?.featureLevel !== 'compatibility') window.asked += 1; return window.asked > n ? own.call(this, a) : null; }; };
/** In the page: WebGL that names this card, or none at all. */
const webGl = (name) => { const own = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function getContext(kind, ...more) { return !/^webgl/.test(kind) ? own.call(this, kind, ...more) : name === null ? null : { RENDERER: 1, getExtension: () => null, getParameter: () => name }; }; };
const begun = (page) => until(() => page.evaluate(() => !document.querySelector('#loading') && document.querySelector('#stop').hidden && document.querySelector('#words').innerText !== '').catch(() => false), 40000);
const stopText = async (page) => { assert.ok(await until(() => page.locator('#stop').isVisible().catch(() => false), 30000), 'it stops'); return (await page.locator('#stop').innerText()).replace(/\s+/g, ' '); };

const device = {}, chip = (...features) => ({ features: new Set(features), requestDevice: async (w) => ({ ...device, w }) });
test('a browser that has a card is asked once, and nothing else is loaded or waited for', async () => {
  let asked = 0;
  const never = () => assert.fail('not for a browser that has a card');
  const got = await findCard({ requestAdapter: async () => { asked += 1; return chip(); } }, {}, { older: never, wait: never, pauses: PAUSES });
  assert.deepEqual([asked, got.older, got.device.w], [1, null, {}]);
});
test('it is asked again after each pause, for about five seconds', async () => {
  const waited = [], wait = async (ms) => { waited.push(ms); }, answers = [null, null, chip()];
  assert.ok(await findCard({ requestAdapter: async () => answers.shift() }, {}, { older: () => null, wait, pauses: PAUSES }));
  assert.deepEqual(waited, PAUSES.slice(0, 2));
  waited.length = 0;
  assert.equal(await findCard({ requestAdapter: async () => null }, {}, { older: () => null, wait, pauses: PAUSES }), null);
  assert.deepEqual(waited, PAUSES);
  assert.equal(PAUSES.reduce((a, b) => a + b), 5000);
});
test('an older phone gets its mode at once, and a chip that can do everything never ends in it', async () => {
  const wait = () => assert.fail('no pause'), limits = { requiredLimits: { a: 1 } }, mode = (found) => ({ findOlder: async () => found, olderLimits: () => limits });
  const ask = (found, more) => findCard({ requestAdapter: async () => null }, {}, { older: async () => mode(found), wait, pauses: PAUSES, ...more });
  const old = await ask(chip());
  assert.ok(old.older);
  assert.deepEqual(old.device.w, limits);
  const full = await ask(chip('core-features-and-limits', 'timestamp-query'), { extra: 'timestamp-query' });
  assert.equal(full.older, null);
  assert.deepEqual(full.device.w, { requiredFeatures: ['core-features-and-limits', 'timestamp-query'] });
});
test('a card that goes before it gives its device is asked for again, and the last fault is told', async () => {
  const gone = { features: new Set(), requestDevice: async () => { throw Error('gone'); } }, wait = async () => {}, answers = [gone, chip()];
  assert.ok(await findCard({ requestAdapter: async () => answers.shift() }, {}, { older: () => null, wait, pauses: PAUSES }));
  await assert.rejects(findCard({ requestAdapter: async () => gone }, {}, { older: () => null, wait, pauses: PAUSES }), /gone/);
});
test('the card has the name that people know', () => {
  for (const [text, name] of [
    ['ANGLE (AMD, AMD Radeon 610M (radeonsi, raphael_mendocino, LLVM 21.1.6, DRM 3.64), OpenGL 4.6)', 'AMD Radeon 610M'],
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'NVIDIA GeForce RTX 3060'],
    ['ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 3060/PCIe/SSE2, OpenGL 4.5.0)', 'NVIDIA GeForce RTX 3060'],
    ['ANGLE (Intel, Mesa Intel(R) Xe Graphics (TGL GT2), OpenGL 4.6)', 'Intel Xe Graphics'],
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)', 'Apple M4'],
    ['ANGLE (AMD, AMD Ryzen 9 9950X 16-Core Processor (radeonsi raphael_mendocino ACO), OpenGL 4.6)', null],
    ['WebKit WebGL', null], ['', null],
  ]) assert.equal(cardName(text), name, text);
});
test('each finding has words of its own, and each device what it can do', () => {
  const chrome = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36', windows = chrome.replace('X11; Linux x86_64', 'Windows NT 10.0; Win64; x64'), firefox = 'Mozilla/5.0 (X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0';
  const say = (ua, seen, more) => { const { title, text } = noCard({ ua, seen, ...more }); return `${title}. ${text}`; };
  assert.match(say(chrome, 'held', { name: 'AMD Radeon 610M' }), /keeps the graphics card.*\(AMD Radeon 610M\).*chrome:\/\/flags.*Unsafe WebGPU Support.*Vulkan.*after a crash/);
  for (const ua of [windows, firefox]) { assert.match(say(ua, 'held'), /sees a card.*open it again.*driver up to date/); assert.doesNotMatch(say(ua, 'held'), /flags/); }
  assert.match(say(chrome, 'soft'), /draws without the graphics card.*crash.*hardware acceleration/);
  assert.match(say(chrome, 'none'), /finds no graphics card.*two minutes.*hardware acceleration.*remote or virtual/);
  assert.match(say(chrome.replace('X11; Linux x86_64', 'Macintosh; Intel Mac OS X 10_15_7'), 'none'), /macOS up to date/);
  for (const seen of ['held', 'soft', 'none']) { assert.match(say(chrome, seen, { later: true }), /once more by itself in two minutes\.$/); assert.doesNotMatch(say(chrome, seen), /once more/); }
  assert.match(say('Mozilla/5.0 (Linux; Android 10; K) Chrome/160.0.0.0 Mobile Safari/537.36', 'held', { later: true, name: 'Mali' }), /can’t start here.*on a computer\.$/);
});

test('a browser that is fine starts as before: one question, and no line of the older mode', async () => {
  const page = await browser.newPage(), files = [];
  page.on('request', (r) => files.push(new URL(r.url()).pathname));
  await page.addInitScript(noAtFirst, 0);
  await page.goto(o.url);
  assert.ok(await begun(page));
  assert.equal(await page.evaluate(() => window.asked), 1);
  assert.ok(!files.includes('/older.js') && !files.includes('/orc-cannot'), String(files));
  await page.close();
});
test('a browser that has no card at first gives one a moment later, and the game begins', async () => {
  const page = await browser.newPage();
  await page.addInitScript(noAtFirst, 2);
  await page.goto(o.url);
  assert.ok(await begun(page), await page.locator('#stop').innerText());
  assert.equal(await page.evaluate(() => window.asked), 3);
  await page.close();
});
test('the browser\'s graphics process ends, and a game that is opened just then begins all the same', { skip: WINDOWS && 'ends the process as Linux and Mac do' }, async () => {
  // A browser of its own, and only the process that this very browser names as its own: others run on the same computer.
  const own = await launch();
  try {
    const page = await own.newPage(), cdp = await own.newBrowserCDPSession();
    const graphics = async () => (await cdp.send('SystemInfo.getProcessInfo')).processInfo.find((p) => p.type === 'GPU')?.id;
    await page.goto(o.url);
    assert.ok(await begun(page));
    const other = await own.newPage(), id = await graphics();
    assert.ok(id > 1);
    process.kill(id, 'SIGKILL');
    await other.goto(o.url);
    assert.ok(await begun(other), await other.locator('#stop').innerText());
    assert.notEqual(await graphics(), id, 'it is another process');
  } finally { await own.close(); }
});
test('without a card the page says what it found, has a button, and comes back once by itself', async () => {
  // Side by side: each waits for the real pauses three times.
  await Promise.all([['ANGLE (AMD, AMD Radeon 610M (radeonsi), OpenGL 4.6)', /keeps the graphics card to itself.*AMD Radeon 610M/], ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', /draws without the graphics card/], [null, /finds no graphics card/]].map(async ([name, what]) => {
    const page = await browser.newPage();
    let loads = 0;
    page.on('load', () => { loads += 1; });
    await page.clock.install();
    await page.addInitScript(noAtFirst, 1e9);
    await page.addInitScript(webGl, name);
    await page.goto(`${o.url}#save=somebody`);      // a link that holds progress has to be there still when the game can begin
    // The page's own clock goes on with the real one.
    const said = await stopText(page);
    assert.match(said, what);
    assert.match(said, /once more by itself in two minutes\. Try again$/);
    assert.equal(await page.evaluate(() => window.asked), 1 + PAUSES.length);
    await page.locator('#stop button').click();
    assert.ok(await until(() => loads === 2), 'the button loads it anew');
    assert.match(await stopText(page), /once more by itself/);
    await page.clock.fastForward(LATER + 1000);
    assert.ok(await until(() => loads === 3), 'it comes back by itself');
    const last = await stopText(page);
    assert.match(last, what);
    assert.doesNotMatch(last, /once more/);
    await page.clock.fastForward(LATER * 3);
    await new Promise((r) => { setTimeout(r, 300); });
    assert.equal(loads, 3, 'and doesn\'t go round for ever');
    assert.equal(new URL(page.url()).hash, '#save=somebody');
    await page.close();
  }));
});

test('a game that is drawn in software beside a card says that it is slow, and why', async () => {
  for (const [name, slow] of [['ANGLE (AMD, AMD Radeon 610M (radeonsi), OpenGL 4.6)', true], [null, false]]) {
    const page = await browser.newPage();
    await page.addInitScript(webGl, name);
    await page.goto(o.url);
    assert.ok(await begun(page), await page.locator('#stop').innerText());
    assert.equal(await page.locator('#again').count(), slow ? 1 : 0);
    if (slow) assert.match(await page.locator('#again').innerText(), /without the graphics card, so it is slow.*close the browser completely/);
    await page.close();
  }
});

test('orc open tells whoever makes the game, and offers the window without opening it', async () => {
  // The pages before have said it; each reason stands there once.
  assert.ok(await until(() => /it sees the graphics card \(AMD Radeon 610M\)/.test(o.said())), o.said());
  assert.equal(o.said().match(/it draws without the graphics card/g).length, 1, o.said());
  assert.match(o.said(), /Your own browser stays as it is\.\nChrome shows a bar[^\n]*\nAsk the person at this computer\. After a yes, end this and run: orc open --window/);
  assert.equal(o.started(), null, 'nobody said yes');
  const send = (headers, body = '{"seen":"none"}') => new Promise((done, fail) => { const r = http.request(`${o.url}orc-cannot`, { method: 'POST', headers }, (a) => { a.resume(); done(a.statusCode); }); r.on('error', fail); r.end(body); });
  assert.equal(await send({ origin: 'https://example.com' }), 403);
  assert.equal(await send({}), 405, 'one without an origin is no page');
  assert.equal(await send({ origin: new URL(o.url).origin }, '{"seen":"constructor"}'), 400);
  assert.deepEqual(cannot('{"seen":"held","name":"A\\u001b[31m\\nB","own":1}'), { seen: 'held', name: 'A31mB', own: false });
});
test('orc open --window starts that Chrome with a profile of its own, for this game only', { skip: WINDOWS && 'the stand-in is a shell script' }, async () => {
  const mine = await start(g, '--window');
  try {
    assert.ok(await until(() => mine.started()?.length > 5));
    const args = mine.started(), profile = args.find((a) => a.startsWith('--user-data-dir='));
    assert.match(profile, /window$/);
    assert.deepEqual(args.filter((a) => !a.startsWith('--')), [], 'no address but the one in --app');
    assert.ok(args.includes(`--app=${mine.url}?own-window`), String(args));
    assert.ok(args.includes('--enable-unsafe-webgpu') && args.some((a) => a.startsWith('--proxy-bypass-list=')));
  } finally { await mine.end(); }
  const both = await g.orc('open', '--window', '--no-browser', '--json');
  assert.equal(both.code, 2);
});
test('a window that gives up at once doesn\'t end in silence, and one that hands its page over is no fault', { skip: WINDOWS && 'the stand-in is a shell script' }, async () => {
  for (const [code, says] of [['3', true], ['0', false]]) {
    fs.writeFileSync(g.file('chrome-ends'), code);
    fs.rmSync(g.file('chrome-args'), { force: true });
    const mine = await start(g, '--window');
    try {
      assert.ok(await until(() => mine.started()?.length > 5));
      if (says) assert.ok(await until(() => /The Chrome window ended by itself \(3\)\..*profile.*\n.*another browser: http:\/\/127/.test(mine.said()), 5000), mine.said());
      else { await new Promise((r) => { setTimeout(r, 500); }); assert.doesNotMatch(mine.said(), /ended by itself/); }
    } finally { await mine.end(); fs.rmSync(g.file('chrome-ends')); }
    assert.equal((mine.said().match(/ended by itself/g) ?? []).length, says ? 1 : 0);
  }
});
test('that window reaches this computer and nothing else', async () => {
  const server = http.createServer((_, a) => { a.setHeader('access-control-allow-origin', '*'); a.end('here'); });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const { port } = server.address(), chromium = browser.browserType(), limits = switches('http://127.0.0.1/').filter((a) => /^--proxy-/.test(a));
  assert.equal(limits.length, 2);
  const own = await chromium.launch({ executablePath: (await import('../lib/tools.mjs')).programOf('browser'), args: limits });
  try {
    const page = await own.newPage();
    await page.goto(`http://127.0.0.1:${port}/`);
    // localhost leads to the same server, so only the switches can keep the page from it.
    const got = await page.evaluate((p) => Promise.all(['127.0.0.1', 'localhost', '127.0.0.2'].map((h) => fetch(`http://${h}:${p}/`).then((r) => r.text(), () => 'no way'))), port);
    assert.deepEqual(got, ['here', 'no way', 'no way']);
  } finally { await own.close(); server.close(); server.closeAllConnections(); }
});
test('Chrome is only taken from where programs lie, and a window only opens where somebody sees it', () => {
  const has = (...there) => (f) => there.includes(f);
  assert.equal(chromeHere({ platform: 'linux', env: { PATH: '.:bin:/usr/bin' }, has: has('./google-chrome-stable', 'bin/chromium', '/usr/bin/chromium') }), '/usr/bin/chromium');
  assert.equal(chromeHere({ platform: 'linux', env: { PATH: '/usr/bin' }, has: () => false }), null);
  assert.match(chromeHere({ platform: 'darwin', env: {}, has: () => true }), /^\/Applications\/Google Chrome\.app/);
  assert.equal(chromeHere({ platform: 'win32', env: { ProgramFiles: 'C:\\P' }, has: () => true }), 'C:\\P\\Google\\Chrome\\Application\\chrome.exe');
  assert.equal(noWindow({ platform: 'linux', env: { WAYLAND_DISPLAY: 'w' } }), null);
  assert.equal(noWindow({ platform: 'darwin', env: {} }), null);
  for (const env of [{}, { DISPLAY: ':0', CI: '1' }, { DISPLAY: ':0', SSH_TTY: 'x' }, { DISPLAY: ':0', ORC_NO_BROWSER: '1' }]) assert.ok(noWindow({ platform: 'linux', env }), JSON.stringify(env));
});

/** A card that needs `ms` for a picture, or `ms(now)`, does one after the other and says so `late` ms afterwards, behind a screen that asks for `hz` pictures a second.
 *  `drawn`: when; `most`: so many were on their way at once; `waits`: how long each one took from handing over until it was done.
 *  With `looks` the browser hears of it only every so many ms and when something is handed over; `kick`: a turn that draws nothing hands over an empty list. */
function played({ ms, hz, late = 0, seconds = 10, looks = 0, kick = true, ahead = (now) => new Ahead(now) }) {
  let now = 0, free = 0, most = 0, timer = 37;
  const a = ahead(() => now), ends = [], drawn = [], waits = [];
  for (let k = 0; k < seconds * hz; k++) {
    const turn = k * 1000 / hz;
    const hear = (until, at) => { while (ends.length && ends[0].at <= until) { const e = ends.shift(); now = at ?? e.at; e.done(); } };
    if (looks) for (; timer <= turn; timer += looks) hear(timer, timer); else hear(turn);
    now = turn;
    const full = a.full();
    if (looks && (!full || kick)) hear(turn, turn);
    if (full) continue;
    free = Math.max(free, now) + (typeof ms === 'function' ? ms(now) : ms);
    drawn.push(now);
    waits.push(free - now);
    ends.push({ at: free + late, done: a.sent() });
    most = Math.max(most, ends.length);
  }
  return { drawn, most, waits, each: (drawn.length - 1) / (drawn.at(-1) - drawn[0]) * 1000 };
}
const long = (list) => Math.max(...list.slice(30));

test('a slow card never has a long line before it, and shows as many pictures as it can', () => {
  for (const hz of [60, 120, 144]) for (const ms of [20, 24, 31, 42, 90]) {
    const p = played({ ms, hz }), what = `${ms} ms at ${hz} a second: waits ${long(p.waits)} ms, ${p.each.toFixed(1)} a second`;
    // what may lie before it, or the one the card is at, and itself
    assert.ok(long(p.waits) <= Math.max(34, ms) + ms + 1, what);
    // and evenly: no burst and then a pause
    const between = p.drawn.slice(31).map((at, k) => at - p.drawn[30 + k]);
    assert.ok(Math.max(...between) <= ms + 2 * 1000 / hz + 1, `${what}, up to ${Math.max(...between)} ms apart`);
    // nothing is given away but what falls between two turns of the screen
    assert.ok(p.each >= 1000 / (ms + 1000 / hz), what);
  }
});

test('a quick card misses no turn, on a quick screen and with a browser that answers late', () => {
  for (const [hz, ms] of [[60, 3], [60, 12], [60, 16], [120, 7], [144, 3], [144, 6.5], [240, 3]]) for (const late of [0, 4, 12, 20]) {
    const p = played({ ms, hz, late });
    const missed = Array.from({ length: 10 * hz }, (_, k) => k * 1000 / hz).filter((at) => !p.drawn.includes(at));
    // at the very beginning, before the card has answered twice, nothing is known of it yet
    assert.ok(missed.every((at) => at < 100), `${ms} ms at ${hz} a second, told ${late} ms late: missed at ${missed.slice(0, 9).map(Math.round)}`);
  }
});

test('a browser that looks for finished pictures only now and then shows as many, because a turn that draws nothing hands over an empty list', () => {
  let lost = 0;
  for (const [hz, ms] of [[60, 12], [60, 20], [60, 24], [60, 31], [60, 42], [144, 8], [144, 15], [144, 31]]) {
    const p = played({ ms, hz, looks: 100 }), most = Math.min(hz, 1000 / ms), what = `${ms} ms at ${hz} a second: ${p.each.toFixed(1)} of ${most.toFixed(1)}`;
    assert.ok(p.each > most * 0.97, what);
    const gaps = p.drawn.slice(31).map((at, k) => at - p.drawn[30 + k]);
    // one turn more than with a browser that hears at once: it hears only when the next turn hands something over
    assert.ok(Math.max(...gaps) <= ms + 3 * 1000 / hz + 1, `${what}, up to ${Math.max(...gaps).toFixed(0)} ms apart`);
    lost = Math.max(lost, 1 - played({ ms, hz, looks: 100, kick: false }).each / most);
  }
  assert.ok(lost > 0.2, 'and without it some are lost, or this test would say nothing');
});

test('a quick card that is suddenly slow is noticed at once, not when a long line has come together', () => {
  for (const hz of [60, 144]) for (const [before, then] of [[2.5, 300], [3, 50], [6, 40]]) {
    const p = played({ ms: (now) => (now < 3000 ? before : then), hz }), what = `${before} to ${then} ms at ${hz} a second: waits ${Math.max(...p.waits).toFixed(0)} ms`;
    // 50 ms of pictures may have come before anybody can know, and the turn after
    assert.ok(Math.max(...p.waits) <= (Math.ceil(50 * hz / 1000) + 2) * then, what);
    // and quick again when the card is
    const q = played({ ms: (now) => (now < 3000 ? then : before), hz, seconds: 12 });
    assert.equal(q.drawn.filter((at) => at > 5000).length, Array.from({ length: 12 * hz }, (_, k) => k * 1000 / hz).filter((at) => at > 5000).length, `${what}, and back`);
  }
});

test('a card that says nothing gets its next picture after a while, and an answer from before counts for nothing', () => {
  let now = 0;
  const a = new Ahead(() => now), first = [a.sent(), a.sent()];
  now = 100;
  assert.ok(a.full());
  now = 3900;
  assert.ok(a.full());
  now = 4100;
  assert.ok(!a.full(), 'nobody waits for ever');
  const next = a.sent();
  for (const done of first) done();
  now = 4200;
  assert.ok(!a.full(), 'one is no line');
  a.sent();
  assert.ok(a.full(), 'the old answers have taken none of the new ones away');
  next();
  assert.ok(!a.full());
});
