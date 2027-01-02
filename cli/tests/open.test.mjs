// orc open: the address, who gets a window and who doesn't, what is served and what not, building again, and the end.
// No test opens a window: the program that would do it is a stand-in, and PATH holds nothing else.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { launch } from '../lib/browser.mjs';
import { throwAway } from '../lib/cache.mjs';
import { me, opener, pageAddress, quoted } from '../lib/open.mjs';
import { kitGame } from './kit-game.mjs';
import { game, narrow } from './kit.mjs';
import { APART, WINDOWS, interrupt, link } from './windows.mjs';
import { cannotDraw } from '../web/cannot.js';

const ORC = path.join(import.meta.dirname, '../orc.mjs'), running = new Set();
after(() => { for (const c of running) c.kill('SIGKILL'); });
/** `orc open` at work: { url, said(), end(signal) }. */
async function start(g, ...args) {
  const fake = g.file('fake');
  fs.mkdirSync(fake, { recursive: true });
  for (const name of ['xdg-open', 'open']) fs.writeFileSync(path.join(fake, name), `#!/bin/sh\necho "$1" >> '${g.file('opened')}'\n`, { mode: 0o755 });
  const c = spawn(process.execPath, [ORC, 'open', ...args, '--json'], { cwd: g.at, ...APART, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PATH: fake, DISPLAY: ':none', ORC_NO_BROWSER: '', CI: '', SSH_CONNECTION: '', SSH_TTY: '' } });
  running.add(c);
  let out = '', err = '';
  c.stderr.on('data', (d) => { err += d; });
  const over = new Promise((done) => { c.on('close', (code, signal) => { running.delete(c); done([code, signal]); }); });
  const first = await new Promise((done, fail) => { c.stdout.on('data', (d) => { out += d; try { done(JSON.parse(out)); } catch { /* not all of it yet */ } }); over.then((r) => fail(Error(`it ended: ${r} ${out} ${err}`))); });
  return { first, url: first.url, said: () => err, end: (signal) => { interrupt(c, signal); return over; } };
}
const ask = (url, more = {}) => new Promise((done, fail) => { const r = http.request(url, more, (a) => { let t = ''; a.on('data', (d) => { t += d; }); a.on('end', () => done({ code: a.statusCode, text: t, type: a.headers['content-type'] })); }); r.on('error', fail); r.end(); });
// a build among many others may take more than 20 s; what is there sooner is taken sooner
const until = async (what, long = 60000) => { for (const from = Date.now(); Date.now() - from < long;) { if (await what()) return true; await new Promise((r) => { setTimeout(r, 100); }); } return false; };
/** The game's words, once it has begun. They are there a little before that, behind the curtain, with the first picture, and what is pressed then is dropped. */
const wordsOf = (page) => page.evaluate(() => (document.querySelector('#loading') ? '' : document.querySelector('#words').innerText)).catch(() => '');
/** Waits until the page is there: the game has written something, or its notice stands. `told` says so. A full computer takes long to begin a page, and that is no fault of what the test looks at: so the short
 *  waits after it are for a key or a finger alone. It goes on at once when the game is there, and a page that never begins is red, with what stands on it. */
const comesUp = async (page, told, long = 30000) => assert.ok(await until(async () => !!(await told()), long), `the page didn't come up in ${long / 1000} s. The page says: ${JSON.stringify((await page.locator('body').innerText().catch((e) => e.message)).trim().slice(0, 300))}`);
/** In the page: a graphics card that takes a second for the first picture. */
const slowCard = () => { const own = GPUQueue.prototype.onSubmittedWorkDone; let n = 0; GPUQueue.prototype.onSubmittedWorkDone = function done() { return n++ ? own.call(this) : own.call(this).then(() => new Promise((go) => { setTimeout(go, 1000); })); }; };

test('the address joins scene, seed and own-window', () => {
  assert.equal(pageAddress(4710, {}), 'http://127.0.0.1:4710/');
  assert.equal(pageAddress(4710, { seed: 0n }), 'http://127.0.0.1:4710/?seed=0');
  assert.equal(pageAddress(4710, { seed: 42n }), 'http://127.0.0.1:4710/?seed=42');
  assert.equal(pageAddress(4710, { scene: 'moved', seed: 42n }), 'http://127.0.0.1:4710/?scene=moved&seed=42');
  assert.equal(pageAddress(4710, { ownWindow: true }), 'http://127.0.0.1:4710/?own-window');
  assert.equal(pageAddress(4710, { scene: 'moved', ownWindow: true }), 'http://127.0.0.1:4710/?scene=moved&own-window');
  assert.equal(pageAddress(4710, { seed: 42n, ownWindow: true }), 'http://127.0.0.1:4710/?seed=42&own-window');
  const bag = new URL(pageAddress(4710, { scene: 'full bag', seed: 42n }));
  assert.equal(bag.searchParams.get('scene'), 'full bag');
  assert.equal(bag.searchParams.get('seed'), '42');
});

test('a window only for a person who sits there', () => {
  const at = { asked: false, tty: true, env: { DISPLAY: ':0' }, platform: 'linux' };
  assert.deepEqual(opener(at), { program: 'xdg-open' });
  assert.deepEqual(opener({ ...at, env: {}, platform: 'darwin' }), { program: 'open' });
  assert.equal(opener({ ...at, env: { SystemRoot: 'D:\\Win' }, platform: 'win32' }).program, 'D:\\Win\\System32\\rundll32.exe');
  for (const less of [{ asked: true }, { json: true }, { json: true, platform: 'darwin' }, { tty: false }, { env: {} }, { env: { DISPLAY: ':0', CI: '1' } }, { env: { DISPLAY: ':0', SSH_CONNECTION: 'x' } }, { env: { DISPLAY: ':0', ORC_NO_BROWSER: '1' } }, { platform: 'darwin', tty: false }, { platform: 'win32', tty: false }, { platform: 'win32', json: true }, { platform: 'darwin', env: { ORC_NO_BROWSER: '1' } }]) assert.ok(opener({ ...at, ...less }).why, JSON.stringify(less));
});

test('the line to copy works where orc is on the path and where it isn\'t', () => {
  const g = game();
  try {
    assert.match(me({ PATH: '' }), /^node .*orc\.mjs['"]?$/);
    if (WINDOWS) {
      // As npm writes it, and as some that stand in for npm write one more before it.
      const put = (name, to) => { fs.mkdirSync(g.file(name)); fs.writeFileSync(g.file(`${name}/orc.cmd`), `@ECHO off\r\nSET dp0=%~dp0\r\n"%_prog%"  "${to}" %*\r\n`); return me({ PATH: g.file(name) }); };
      link(path.dirname(ORC), g.file('cli'));
      assert.equal(put('npm', '%dp0%\\..\\cli\\orc.mjs'), 'orc');
      assert.equal(put('before', `${g.file('npm')}\\orc.cmd`), 'orc');
      assert.match(put('another', '%dp0%\\gone\\orc.mjs'), /^node /);
    } else {
      fs.symlinkSync(ORC, g.file('orc'));
      assert.equal(me({ PATH: g.at }), 'orc');
    }
    assert.equal(quoted('/a b/it\'s', false), '\'/a b/it\'\\\'\'s\'');
    // Windows has a sh only where Git's own programs are on the path.
    const sh = !WINDOWS || spawnSync('sh', ['-c', 'exit 0']).status === 0;
    if (sh) assert.equal(spawnSync('sh', ['-c', `printf %s ${quoted('/a b/it\'s', false)}`], { encoding: 'utf8' }).stdout, '/a b/it\'s');
    assert.deepEqual(['game', 'C:\\a b\\it\'s', 'a/b'].map((f) => quoted(f, true)), ['game', '"C:/a b/it\'s"', '"a/b"']);
    // A $ in a name stays one, in both shells that would read it as the beginning of a variable.
    const odd = ['C:\\a\\$HOME `b', 'C:\\a\\$HOME it\'s', '$HOME/it\'s', '..\\$HOME\'s', '.$HOME\'s', '5$HOME\'s', '\\\\srv\\$HOME\'s', 'a b\\\'$HOME\''], meant = ['C:/a/$HOME `b', 'C:/a/$HOME it\'s', './$HOME/it\'s', '../$HOME\'s', './.$HOME\'s', './5$HOME\'s', '//srv/$HOME\'s', './a b/\'$HOME\''];
    fs.writeFileSync(g.file('said.mjs'), 'console.log(JSON.stringify(process.argv.slice(2)))');
    fs.writeFileSync(g.file('line.ps1'), `node said.mjs ${odd.map((f) => quoted(f, true)).join(' ')}\n`);
    for (const [shell, ...how] of [...(sh ? [['sh', 'line.ps1']] : []), ...(WINDOWS ? [['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'line.ps1']] : [])]) { const r = spawnSync(shell, how, { cwd: g.at, encoding: 'utf8' }); assert.deepEqual(JSON.parse(r.stdout || 'null'), meant, `${shell}: ${r.stderr}`); }
  } finally { g.end(); }
});

test('it serves this game to this computer and nothing else, opens nothing by itself, and ends cleanly', async () => {
  const g = game(({ write }) => write('elsewhere/secret.txt', 'secret'));
  try {
    link(g.file('elsewhere'), g.file('assets/linked'));
    link(g.file('elsewhere/secret.txt'), g.file('assets/secret.txt'));
    link(WINDOWS ? process.env.SystemRoot : '/etc', g.file('assets/etc'));
    const o = await start(g), second = await start(g, g.at);
    assert.match(o.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.notEqual(o.url, second.url, 'two at once have an address each');
    assert.equal(o.first.name, 'Test square');
    assert.ok(o.first.keys.includes('right: ArrowRight or KeyD'));
    assert.match(o.first.browser, /^not opened/);
    assert.ok(!fs.existsSync(g.file('opened')), 'no window without a terminal');
    assert.match((await ask(o.url)).text, /orc-reload\.js/);
    assert.equal((await ask(`${o.url}game.wasm`)).type, 'application/wasm');
    for (const f of fs.readdirSync(path.join(import.meta.dirname, '../web'))) assert.notEqual((await ask(o.url + f)).type, 'application/octet-stream', `${f} has a type of its own`);
    assert.equal((await ask(`${o.url}assets/colours.txt`)).text, 'red\n');
    for (const p of ['workspace.blood', '..%2f..%2fetc%2fpasswd', 'assets/..%2fworkspace.blood', 'assets/../../workspace.blood', 'game/game.blood', '%E0%A4%A', 'assets/linked/secret.txt', 'assets/secret.txt', 'assets/etc/passwd', 'assets/etc/win.ini', '..%5c..%5cworkspace.blood', 'assets/..%5cworkspace.blood', 'assets/colours.txt::$DATA', 'assets/colours.txt.']) assert.ok((await ask(o.url + p)).code >= 400, p);
    assert.equal((await ask(o.url, { headers: { host: 'example.com' } })).code, 403, 'a foreign name that leads here');
    assert.equal((await ask(o.url, { method: 'POST' })).code, 405);
    const page = (site, mode, dest) => ({ headers: { 'sec-fetch-site': site, 'sec-fetch-mode': mode, 'sec-fetch-dest': dest } });
    for (const p of ['', 'assets/colours.txt', 'orc-events']) {
      assert.equal((await ask(o.url + p, { headers: { origin: 'https://example.com' } })).code, 403, `another page reads /${p}`);
      for (const r of [page('cross-site', 'no-cors', 'image'), page('same-site', 'cors', 'empty'), page('cross-site', 'navigate', 'iframe')]) assert.equal((await ask(o.url + p, r)).code, 403);
    }
    assert.equal((await ask(o.url, page('cross-site', 'navigate', 'document'))).code, 200, 'a link in a chat leads to the game');
    assert.deepEqual([(await ask(`${o.url}orc-events`, { method: 'HEAD' })).code, (await ask(o.url, { method: 'HEAD' })).text], [405, '']);
    assert.equal((await g.orc('play', 'win')).code, 0, 'the other commands go on beside it');
    assert.deepEqual(await o.end(), [0, null]);
    assert.deepEqual(await second.end('SIGTERM'), [0, null]);
    await assert.rejects(ask(o.url));
    assert.deepEqual(fs.readdirSync(g.file('.orc/line')), []);
  } finally { g.end(); }
});

test('assets/ that is a link itself: nothing behind it is served, and the game is told why', async () => {
  const g = game(({ write }) => write('elsewhere/colours.txt', 'secret'));
  fs.rmSync(g.file('assets'), { recursive: true });
  link(g.file('elsewhere'), g.file('assets'));
  const o = await start(g);
  try {
    assert.equal((await ask(`${o.url}assets/colours.txt`)).code, 404);
    const { json } = await g.orc('play', 'win', '--json');
    assert.match(json.problems[0].what, /behind a link/);
    assert.ok((await g.orc('publish', '--json')).code !== 0);
    assert.ok(!fs.existsSync(g.file('publish')));
  } finally { await o.end(); g.end(); }
});

test('at a terminal it hands the address to the system\'s browser, once', { skip: (process.platform !== 'linux' || !fs.existsSync('/usr/bin/script')) && 'needs Linux with /usr/bin/script' }, async () => {
  const g = game();
  try {
    fs.mkdirSync(g.file('fake'));
    fs.writeFileSync(g.file('fake/xdg-open'), `#!/bin/sh\necho "$1" >> '${g.file('opened')}'\n`, { mode: 0o755 });
    const c = spawn('/usr/bin/script', ['-qec', `exec '${process.execPath}' '${ORC}' open`, '/dev/null'], { cwd: g.at, stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, SHELL: '/bin/sh', PATH: g.file('fake'), DISPLAY: ':none', ORC_NO_BROWSER: '', CI: '', SSH_CONNECTION: '', SSH_TTY: '' } });
    running.add(c);
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    assert.ok(await until(() => fs.existsSync(g.file('opened'))), out);
    assert.match(fs.readFileSync(g.file('opened'), 'utf8'), /^http:\/\/127\.0\.0\.1:\d+\/\n$/);
    assert.match(out, /Your browser opens it\./);
    c.stdin.write('\x03');      // Ctrl+C, as a terminal sends it
    await new Promise((done) => { c.on('close', done); });
    running.delete(c);
    assert.match(out, /stopped/);
  } finally { g.end(); }
});

test('a change is built and the page begins anew; one that doesn\'t build is told, and the game stays', async () => {
  const g = game(), browser = await launch(), o = await start(g);
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } }), change = (from, to, f = 'game/game.blood') => fs.writeFileSync(g.file(f), g.read(f).toString().replace(from, to));
    await page.goto(o.url);
    assert.ok(await until(async () => await page.title() === 'Test square'));
    change('"Test square"', '"Another name"');
    assert.ok(await until(async () => await page.title().catch(() => '') === 'Another name'), o.said());
    change('namespace game', 'namespace game\npub fn bad() -> u32 { missing }');
    assert.ok(await until(async () => (await page.locator('pre').allInnerTexts())[0]?.includes('missing')), o.said());
    assert.match((await page.locator('pre').innerText()), /game\/game\.blood:2/);
    assert.equal(await page.title(), 'Another name');
    // It builds, and can't begin: that doesn't take the running game's place either.
    change('\npub fn bad() -> u32 { missing }', '');
    change('pub fn c_abi() -> u32 { 1 }', 'pub fn c_abi() -> u32 { 9 }', 'game/web.blood');
    assert.ok(await until(async () => (await page.locator('pre').allInnerTexts())[0]?.includes('version 9')), o.said());
    assert.equal(await page.title(), 'Another name');
    change('pub fn c_abi() -> u32 { 9 }', 'pub fn c_abi() -> u32 { 1 }', 'game/web.blood');
    assert.ok(await until(async () => await page.locator('pre').count().catch(() => 1) === 0), o.said());
    const built = o.said().match(/building/g).length;
    fs.writeFileSync(g.file('assets/colours.txt'), 'blue and green\n');
    const began = o.said().length;
    assert.ok(await until(() => o.said().slice(began - 1).includes('begins anew')), o.said());
    assert.equal(o.said().match(/building/g).length, built, 'a picture or a sound needs no building');
  } finally { await browser.close(); await o.end(); g.end(); }
});

const TOOK = '@export("orc_took")\npub fn c_took(h: u64, between: f32, work: f32) {\n    let g = std.hot.box_take<Game>(h)\n    if between > 0.0 && between <= 1000.0 && work >= 0.0 { g.told += 1 }\n    std.hot.box_put(h, move g)\n}\n@export("orc_words")';
test('the page tells the game how long its pictures take, unless the address names a level', async () => {
  const g = game(({ swap }) => { swap('game/web.blood', '@export("orc_words")', TOOK); swap('game/web.blood', 'place ${g.x}', 'told ${g.told}'); swap('game/game.blood', '    pub got: u32 = 0\n', '    pub got: u32 = 0\n    pub told: u32 = 0\n'); }), browser = await launch(), o = await start(g);
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } }), told = async () => Number(/told (\d+)/.exec(await page.locator('#words').innerText().catch(() => ''))?.[1] ?? -1);
    await page.goto(o.url);
    assert.ok(await until(async () => await told() > 3), await page.locator('body').innerText());
    assert.ok(await until(() => page.evaluate(() => window.orcTook.between > 0 && window.orcTook.work > 0)));
    // The page stands still for longer than a pause: neither that time nor what the card was asked before it is told.
    await page.evaluate(() => { window.longest = 0; let took = window.orcTook; Object.defineProperty(window, 'orcTook', { get: () => took, set: (t) => { took = t; window.longest = Math.max(window.longest, t.between, t.work); } }); for (const from = performance.now(); performance.now() - from < 2000;); });
    const before = await told();
    assert.ok(await until(async () => await told() > before + 5), 'it goes on being told');
    assert.ok(await page.evaluate(() => window.longest) < 1500, String(await page.evaluate(() => window.longest)));
    await page.goto(`${o.url}?level=low`);
    assert.ok(await until(() => page.evaluate(() => window.orcTook?.between > 0)), 'it is measured all the same');
    assert.equal(await told(), 0);
  } finally { await browser.close(); await o.end(); g.end(); }
});

test('the page draws less for a slow card, and the game goes on at its own pace', async () => {
  const g = game(({ swap }) => swap('game/web.blood', 'place ${g.x}', 'steps ${g.steps}')), browser = await launch(), o = await start(g);
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } }), steps = async () => Number(/steps (\d+)/.exec(await page.locator('#words').innerText().catch(() => ''))?.[1] ?? -1);
    // a card that answers 300 ms after it was asked, one picture after the other, and one that never answers
    await page.addInitScript(() => {
      window.card = 'quick'; window.handed = 0;
      const ask = GPUQueue.prototype.onSubmittedWorkDone, take = GPUCanvasContext.prototype.getCurrentTexture; let free = 0;
      GPUCanvasContext.prototype.getCurrentTexture = function () { window.handed += 1; return take.call(this); };
      GPUQueue.prototype.onSubmittedWorkDone = function () {
        if (window.card === 'silent') return new Promise(() => {});
        if (window.card === 'quick') return ask.call(this);
        free = Math.max(free, performance.now()) + 300;
        return new Promise((done) => { setTimeout(done, free - performance.now()); });
      };
    });
    await page.goto(o.url);
    assert.ok(await until(async () => await steps() > 10), await page.locator('body').innerText());
    const over = async (card, ms) => page.evaluate(async ([kind, wait]) => {
      const now = () => ({ at: performance.now(), steps: Number(/steps (\d+)/.exec(document.querySelector('#words').innerText)[1]), handed: window.handed });
      window.card = kind;
      const a = now();
      await new Promise((done) => { setTimeout(done, wait); });
      const b = now();
      return { seconds: (b.at - a.at) / 1000, steps: b.steps - a.steps, handed: b.handed - a.handed };
    }, [card, ms]);
    const slow = await over('slow', 4000);
    // three a second are all it can do, and two more may be on their way
    assert.ok(slow.handed >= 5 && slow.handed <= slow.seconds / 0.3 + 4, JSON.stringify(slow));
    assert.ok(slow.steps > slow.seconds * 30, `the game stands still: ${JSON.stringify(slow)}`);
    const silent = await over('silent', 9500);
    assert.ok(silent.handed >= 3 && silent.handed < 12, `a card that says nothing: ${JSON.stringify(silent)}`);
    const from = await page.evaluate(() => { window.card = 'quick'; return window.handed; });
    assert.ok(await until(() => page.evaluate((n) => window.handed > n + 20, from)), 'and it draws on when the card speaks again');
  } finally { await browser.close(); await o.end(); g.end(); }
});

test('on a phone it says that the game needs a keyboard, and a tap goes on', async () => {
  const g = game(), browser = await launch(), o = await start(g);
  try {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage(), begun = () => page.evaluate(() => (window.orcTook?.between ?? 0) > 0);
    await page.goto(o.url);
    await comesUp(page, () => page.locator('#stop').isVisible());
    assert.match(await page.locator('#stop').innerText(), /needs a keyboard/);
    assert.equal(await begun(), false, 'nothing runs meanwhile');
    // Behind the notice the page still loads. Nothing of that shines through and crosses its words: it looks the same without it.
    const notice = await page.screenshot();
    await page.evaluate(() => { document.querySelector('#loading').style.visibility = 'hidden'; });
    assert.ok(notice.equals(await page.screenshot()), 'the loading name or its bar is seen through the notice');
    await page.touchscreen.tap(100, 100);
    await comesUp(page, begun);
    assert.equal(await page.locator('#stop').isVisible(), false);

    // The card is lost while the notice is there: that is what stays to be read, also after a tap.
    const lost = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
    await lost.addInitScript(() => { const own = GPUAdapter.prototype.requestDevice; GPUAdapter.prototype.requestDevice = async function device(...a) { const d = await own.apply(this, a); Object.defineProperty(d, 'lost', { value: new Promise((done) => { window.lose = () => done({ reason: 'unknown', message: 'gone' }); }) }); return d; }; });
    await lost.goto(o.url);
    await comesUp(lost, async () => /keyboard/.test(await lost.locator('#stop').innerText()));
    await lost.evaluate(() => window.lose());
    assert.ok(await until(async () => /stopped responding/.test(await lost.locator('#stop').innerText()), 5000));
    await lost.touchscreen.tap(100, 100);
    await new Promise((done) => { setTimeout(done, 500); });
    assert.match(await lost.locator('#stop').innerText(), /stopped responding/);
    assert.equal(await lost.locator('#loading').count(), 0);
  } finally { await browser.close(); await o.end(); g.end(); }
});

test('with even the game hears the arrow in halves of the height, in a window of any shape', async () => {
  const g = game(({ swap }) => { swap('game/game.blood', '"mouse": "none"', '"mouse": "point", "even": true'); swap('game/game.blood', '    pub got: u32 = 0\n', '    pub got: u32 = 0\n    pub px: f32 = 0.0\n    pub py: f32 = 0.0\n'); swap('game/web.blood', '_point_x: f32, _point_y: f32', 'point_x: f32, point_y: f32'); swap('game/web.blood', 'g.step(held)', 'g.step(held)\n    g.px = point_x\n    g.py = point_y'); swap('game/web.blood', 'place ${g.x}', 'point ${g.px} ${g.py}'); }), browser = await launch(), o = await start(g);
  try {
    const page = await browser.newPage(), told = async () => (/point (\S+) (\S+)/.exec(await page.locator('#words').innerText().catch(() => '')) ?? []).slice(1).map(Number);
    await page.goto(o.url);
    for (const [width, height] of [[640, 360], [300, 300], [240, 480]]) {
      await page.setViewportSize({ width, height });
      assert.ok(await until(async () => { await page.mouse.move(width / 4, height / 4); await page.mouse.move(width * 0.75, height / 4); const [x, y] = await told(); return Math.abs(x - width / height / 2) < 0.001 && Math.abs(y - 0.5) < 0.001; }), `${width} x ${height}: ${await told()}`);
    }
  } finally { await browser.close(); await o.end(); g.end(); }
});

const hide = () => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; };

test('with touch a phone begins at once, a tap counts where it lands, and only the first finger counts', async () => {
  const g = game(({ swap }) => {
    swap('game/game.blood', '"mouse": "none"', '"mouse": "point", "even": true, "touch": true'); swap('game/game.blood', '["KeyR"]', '["KeyR", "Mouse0"]');
    swap('game/game.blood', '    pub got: u32 = 0\n', '    pub got: u32 = 0\n    pub px: f32 = 0.0\n    pub py: f32 = 0.0\n    pub tx: f32 = 0.0\n    pub ty: f32 = 0.0\n    pub taps: u32 = 0\n    pub down: u32 = 0\n');
    swap('game/web.blood', '_point_x: f32, _point_y: f32', 'point_x: f32, point_y: f32'); swap('game/web.blood', 'g.step(held)', 'g.step(held)\n    let down = if held & 4 != 0 { 1u32 } else { 0u32 }\n    if down > g.down { g.taps += 1; g.tx = point_x; g.ty = point_y }\n    g.down = down\n    g.px = point_x\n    g.py = point_y');
    swap('game/web.blood', 'place ${g.x}', 'taps ${g.taps} at ${g.tx} ${g.ty} down ${g.down} now ${g.px} ${g.py}');
  }), browser = await launch(), o = await start(g);
  try {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage(), at = (x, y) => [(x * 2 - 390) / 844, 1 - y / 844 * 2];
    const told = async () => { const m = /taps (\S+) at (\S+) (\S+) down (\S+) now (\S+) (\S+)/.exec(await wordsOf(page))?.slice(1).map(Number); return m && { taps: m[0], at: [m[1], m[2]], down: m[3], now: [m[4], m[5]] }; };
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.001), becomes = async (want, what) => assert.ok(await until(async () => { const t = await told(); return t && want(t); }, 5000), `${what}: ${JSON.stringify(await told())}`);
    // A second finger, and one that the system takes away, can't be had from Playwright.
    const finger = (type, first, x, y) => page.evaluate(([type, isPrimary, clientX, clientY]) => document.querySelector('canvas').dispatchEvent(new PointerEvent(type, { pointerId: isPrimary ? 71 : 72, pointerType: 'touch', isPrimary, clientX, clientY, bubbles: true })), [type, first, x, y]);
    await page.goto(o.url);
    await comesUp(page, told);
    await becomes((t) => t.taps === 0, 'it runs without a tap');
    assert.equal(await page.locator('#stop').isVisible(), false);
    await page.touchscreen.tap(100, 200);
    await becomes((t) => t.taps === 1 && t.down === 0 && near(t.at, at(100, 200)), 'the first tap');
    await page.touchscreen.tap(300, 600);
    await becomes((t) => t.taps === 2 && t.down === 0 && near(t.at, at(300, 600)), 'the second one is at its own place, not at the first one\'s');
    await finger('pointerdown', true, 50, 50);
    await becomes((t) => t.taps === 3 && t.down === 1 && near(t.now, at(50, 50)), 'a finger that stays');
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) await finger(type, false, 350, 800);
    await finger('pointermove', true, 60, 70);
    await becomes((t) => near(t.now, at(60, 70)), 'the first one goes on');
    assert.deepEqual([(await told()).taps, (await told()).down], [3, 1], 'a second one changes nothing');
    await finger('pointercancel', true, 0, 0);
    await becomes((t) => t.taps === 3 && t.down === 0 && near(t.now, at(60, 70)), 'one that is taken away lets go');
    /** Several at once, before the next step of the game: [type, pointerType, pointerId, x, y]. */
    const events = (...all) => page.evaluate((all) => { for (const [type, pointerType, pointerId, clientX, clientY] of all) document.querySelector('canvas').dispatchEvent(new (type.startsWith('mouse') ? MouseEvent : PointerEvent)(type, { pointerType, pointerId, isPrimary: true, clientX, clientY, bubbles: true })); }, all), still = () => new Promise((done) => { setTimeout(done, 300); });
    await events(['pointerdown', 'touch', 80, 20, 20], ['pointercancel', 'touch', 80, 0, 0]);
    await still();
    assert.deepEqual([(await told()).taps, (await told()).down], [3, 0], 'taken away before a step saw it, it was no tap');
    // What a phone sends late after a tap, and the mouse of a computer that has both, leave the finger alone.
    await events(['pointerdown', 'touch', 81, 200, 300], ['mousemove', 'mouse', 1, 10, 10], ['pointermove', 'mouse', 1, 10, 10], ['pointerup', 'mouse', 1, 10, 10], ['pointercancel', 'mouse', 1, 10, 10]);
    await becomes((t) => t.taps === 4, 'the next finger');
    await still();
    const held = await told();
    assert.ok(held.down === 1 && near(held.at, at(200, 300)) && near(held.now, at(200, 300)), JSON.stringify(held));
    // Its going up never came: the next one counts all the same. And without a finger the mouse plays.
    await events(['pointerdown', 'touch', 82, 30, 40]);
    await becomes((t) => near(t.now, at(30, 40)), 'the one after a lost one');
    await events(['pointerup', 'touch', 82, 30, 40]);
    await becomes((t) => t.down === 0, 'it goes up');
    await events(['pointermove', 'mouse', 1, 300, 400]);
    await becomes((t) => near(t.now, at(300, 400)), 'the mouse, once no finger is down');
    // A release outside the page never came. The next finger must have the arrow again.
    await page.mouse.move(300, 600);
    for (const how of ['move', 'hide']) {
      await page.mouse.down();
      try {
        await becomes((t) => t.down, 'the mouse is down');
        if (how === 'move') await events(['pointermove', 'mouse', 1, 20, 40]);
        else await page.evaluate(hide);
        await becomes((t) => !t.down, 'the mouse went up unseen');
        await page.touchscreen.tap(150, 200);
        await becomes((t) => !t.down && near(t.at, at(150, 200)), `the finger after ${how}`);
      } finally { await page.mouse.up(); }
    }
    // The same game, if it asked for nothing: the notice is there, the arrow goes from edge to edge, and each finger counts as it always did.
    const plain = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await plain.route('**/game.js', async (r) => { const a = await r.fetch(), text = await a.text(); assert.equal(text.split('return a;').length, 2); await r.fulfill({ response: a, body: text.replace('return a;', 'delete a.even; delete a.touch; return a;') }); });
    const old = await plain.newPage(), said = async () => /taps (\S+) at (\S+) (\S+) down (\S+) now (\S+) (\S+)/.exec(await wordsOf(old))?.slice(1).map(Number);
    await old.goto(o.url);
    assert.ok(await until(async () => /needs a keyboard/.test(await old.locator('#stop').innerText())));
    await old.touchscreen.tap(100, 100);
    assert.ok(await until(async () => (await said())?.[0] === 0));
    await old.mouse.move(351, 211);
    assert.ok(await until(async () => near((await said()).slice(4), [0.8, 0.5]), 5000), String(await said()));
    const event = (type) => old.evaluate((type) => document.querySelector('canvas').dispatchEvent(new PointerEvent(type, { isPrimary: false, clientX: 10, clientY: 10, bubbles: true })), type);
    await event('pointermove'); await event('pointerdown');
    assert.ok(await until(async () => { const t = await said(); return t[0] === 1 && t[3] === 1; }, 5000), String(await said()));
    assert.ok(near((await said()).slice(4), [0.8, 0.5]), 'only the mouse moves the arrow');
    await event('pointercancel'); await new Promise((done) => { setTimeout(done, 300); });
    assert.equal((await said())[3], 1);
    await event('pointerup');
    assert.ok(await until(async () => (await said())[3] === 0, 5000));
    await plain.close();
    // Somebody else's page round the game keeps its own fingers: it scrolls and zooms.
    await page.route('**/around', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0;height:3000px"><iframe src="/" style="border:0;width:100%;height:300px"></iframe>' }));
    await page.goto(`${o.url}around`);
    assert.ok(await until(async () => /taps 0/.test(await page.frameLocator('iframe').locator('#words').innerText().catch(() => ''))), 'the game runs in the frame');
    const hand = await page.context().newCDPSession(page);
    const touch = (type, ...at) => hand.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) });
    await touch('touchStart', [195, 700]); for (let k = 1; k <= 12; k++) await touch('touchMove', [195, 700 - k * 14]); await touch('touchEnd');
    assert.ok(await until(() => page.evaluate(() => scrollY > 100), 5000), 'it scrolls');
    await touch('touchStart', [165, 600], [225, 600]); for (let k = 1; k <= 12; k++) await touch('touchMove', [165 - k * 8, 600], [225 + k * 8, 600]); await touch('touchEnd');
    assert.ok(await until(() => page.evaluate(() => visualViewport.scale > 1.2), 5000), 'it zooms');
  } finally { await browser.close(); await o.end(); g.end(); }
});

const LEFT = 1, RIGHT = 2, MIDDLE = 4;
/** A game that says which buttons of the mouse are held, and for how many steps the left and the right one were. */
async function buttons(browser) {
  const g = game(({ swap }) => {
    swap('game/game.blood', '"mouse": "none"', '"mouse": "point"'); swap('game/game.blood', '"ArrowRight", ', '"Mouse0", "ArrowRight", '); swap('game/game.blood', '"ArrowLeft", ', '"Mouse2", "ArrowLeft", '); swap('game/game.blood', '["KeyR"]', '["Mouse1", "KeyR"]');
    swap('game/game.blood', '    pub got: u32 = 0\n', '    pub got: u32 = 0\n    pub held: u32 = 0\n    pub first: u32 = 0\n    pub second: u32 = 0\n');
    swap('game/web.blood', 'g.step(held)', 'g.step(held)\n    g.held = held\n    if held & 1 != 0 { g.first += 1 }\n    if held & 2 != 0 { g.second += 1 }'); swap('game/web.blood', 'place ${g.x}', 'held ${g.held} for ${g.first} ${g.second}.');
  }), o = await start(g).catch((e) => { g.end(); throw e; });
  const bits = { left: LEFT, right: RIGHT, middle: MIDDLE };
  /** The same game, but it looks with the mouse; `refuse`: the page never gets the mouse for itself; `begin`: what the left button does is called so. */
  const open = async ({ look = false, refuse = false, begin = false } = {}) => {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    if (refuse) await page.addInitScript(() => { Element.prototype.requestPointerLock = async () => { throw Error('not here'); }; });
    if (look) await page.route('**/game.js', async (r) => { const a = await r.fetch(), text = await a.text(); assert.equal(text.split('return a;').length, 2); await r.fulfill({ response: a, body: text.replace('return a;', `a.mouse = "look"; ${begin ? 'a.actions[0].name = "begin"; ' : ''}return a;`) }); });
    await page.goto(o.url);
    const told = async () => /held (\d+) for (\d+) (\d+)\./.exec(await wordsOf(page))?.slice(1).map(Number);
    const holds = async (want, what) => assert.ok(await until(async () => (await told())?.[0] === want, 5000), `${what}: ${want} should be held, and it is ${await told()}`);
    const still = () => new Promise((done) => { setTimeout(done, 300); });
    await comesUp(page, told);
    await holds(0, 'at the beginning');
    await page.mouse.move(300, 200);
    return { page, told, holds, still };
  };
  /** Two buttons in every order they can go down and up in, and all three. */
  const orders = async ({ page, holds }, where) => {
    const all = [];
    for (const [a, b] of [['left', 'right'], ['right', 'left']]) for (const [c, d] of [[a, b], [b, a]]) all.push([`+${a}`, `+${b}`, `-${c}`, `-${d}`]);
    all.push(['+left', '+middle', '+right', '-left', '-right', '-middle'], ['+left', '+right', '-right', '+right', '-left', '+left', '-right', '-left']);
    for (const order of all) {
      let want = 0;
      for (const one of order) {
        const button = one.slice(1);
        if (one[0] === '+') { await page.mouse.down({ button }); want |= bits[button]; } else { await page.mouse.up({ button }); want &= ~bits[button]; }
        await holds(want, `${where}, ${order.join(' ')}, after ${one}`);
        await page.mouse.move(300 + want, 200);
        await holds(want, `${where}, ${order.join(' ')}, moved after ${one}`);
      }
    }
  };
  return { open, orders, end: async () => { await o.end(); g.end(); } };
}
/** What the browser itself says when a page of its own, without a game, asks for the mouse at a click: nothing if it gives it, or its error. */
async function refusal(browser) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  try {
    await page.route('http://localhost/', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="height:300px">' }));
    await page.goto('http://localhost/');
    await page.evaluate(() => { window.answer = new Promise((done) => { document.body.addEventListener('pointerdown', () => { document.body.requestPointerLock().then(() => done(''), (e) => done(`${e.name}: ${e.message}`)); setTimeout(done, 5000, 'no answer in 5 s'); }, { once: true }); }); });
    await page.mouse.move(300, 200); await page.mouse.down();
    return await page.evaluate(() => window.answer);
  } finally { await page.close(); }
}

test('each button of the mouse is held for as long as it is down, whatever the others do', async () => {
  const browser = await launch();
  let its;
  try {
    its = await buttons(browser);
    const { open, orders } = its, point = await open(), { page, told, holds, still } = point;
    await orders(point, 'pointing');
    // Down and up before the next step: held for that one step, the second button like the first.
    const quick = (...all) => page.evaluate((all) => { for (const [type, button, buttons] of all) document.querySelector('canvas').dispatchEvent(new PointerEvent(type, { pointerType: 'mouse', pointerId: 1, isPrimary: true, button, buttons, clientX: 300, clientY: 200, bubbles: true })); }, all);
    let [, first, second] = await told();
    await quick(['pointerdown', 0, 1], ['pointerup', 0, 0]);
    await still();
    assert.deepEqual(await told(), [0, first + 1, second], 'a short click');
    await quick(['pointerdown', 0, 1], ['pointermove', 2, 3], ['pointermove', 0, 2], ['pointerup', 2, 0]);
    await still();
    assert.deepEqual(await told(), [0, first + 2, second + 1], 'two short ones, one in the other');
    // Nobody told that they went up: the next time the mouse moves they aren't down any more.
    await quick(['pointerdown', 0, 1], ['pointermove', 2, 3]);
    await holds(LEFT | RIGHT, 'both');
    await quick(['pointermove', -1, 2]);
    await holds(RIGHT, 'the left one went up unseen');
    await quick(['pointermove', -1, 0]);
    await holds(0, 'the right one, too');
    // A finger beside the mouse stays down when the mouse moves.
    await page.evaluate(() => document.querySelector('canvas').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', pointerId: 71, isPrimary: true, buttons: 1, bubbles: true })));
    await holds(LEFT, 'a finger');
    await page.mouse.move(310, 210);
    await still();
    await holds(LEFT, 'a finger, and the mouse moves');
    await quick(['pointerdown', 0, 1], ['pointerup', 0, 0]);
    await still();
    await holds(LEFT, 'the finger stays down through a click');
    await page.evaluate(() => document.querySelector('canvas').dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 71, isPrimary: true, bubbles: true })));
    await holds(0, 'the finger goes up');
    for (const [what, away] of [['another window', () => dispatchEvent(new Event('blur'))], ['another tab', hide]]) {
      await page.mouse.down({ button: 'left' }); await page.mouse.down({ button: 'right' }); await page.keyboard.down('KeyR');
      await holds(LEFT | RIGHT | MIDDLE, `before ${what}`);
      await page.evaluate(away);
      await holds(0, what);
      await page.mouse.move(320, 220);
      await still();
      await holds(0, `${what}, and the mouse moves`);
      await page.mouse.up({ button: 'left' }); await page.mouse.up({ button: 'right' }); await page.keyboard.up('KeyR');
      await page.mouse.down({ button: 'right' });
      await holds(RIGHT, `back from ${what}`);
      await page.mouse.up({ button: 'right' });
      await holds(0, `back from ${what}, and up`);
    }
    // It went up while the page was away, and the very next thing is a click, without a move before it.
    for (const [what, ...back] of [['the other one first', ['pointerdown', 2, 2], ['pointermove', 0, 3]], ['the other one still down', ['pointermove', 0, 3]]]) {
      await quick(['pointerdown', 0, 1], ['pointermove', 2, 3]);
      await holds(LEFT | RIGHT, `before going away, ${what}`);
      await page.evaluate(() => dispatchEvent(new Event('blur')));
      await holds(0, `away, ${what}`);
      await quick(...back);
      await holds(back.length > 1 ? LEFT | RIGHT : LEFT, `back, ${what}`);
      await quick(['pointerup', 0, 0]);
      await holds(0, `back and up, ${what}`);
    }
    await quick(['pointerdown', 0, 1]);
    await holds(LEFT, 'the left one');
    await quick(['pointerdown', 2, 2]);
    await holds(RIGHT, 'the left one went up unseen, and the right one comes down');
    await quick(['pointerup', 2, 0]);
    await holds(0, 'and up');
    await page.close();

    const free = await open({ look: true, refuse: true });
    await free.page.mouse.down(); await free.still();
    assert.deepEqual(await free.told(), [0, 0, 0], 'the first click asks for the mouse');
    await free.page.mouse.up();
    await orders(free, 'looking without having the mouse');
    await free.page.close();

    // A game that says "click to begin" begins with the first click, whether that gets the mouse or not.
    const begins = await open({ look: true, begin: true }), { mouse } = begins.page;
    await mouse.down({ button: 'right' }); await begins.still();
    assert.deepEqual(await begins.told(), [0, 0, 0], 'the button that begins nothing only takes the mouse');
    await mouse.up({ button: 'right' });
    await begins.page.reload(); await comesUp(begins.page, begins.told); await begins.holds(0, 'loaded anew'); await mouse.move(320, 200);
    await mouse.down(); await begins.holds(LEFT, 'the first click begins'); await mouse.up(); await begins.holds(0, 'and up');
    await begins.page.close();
    const without = await open({ look: true, begin: true, refuse: true });
    await without.page.mouse.down(); await without.holds(LEFT, 'it begins where the mouse can\'t be had, too'); await without.page.mouse.up(); await without.holds(0, 'and up');
  } finally { await browser.close(); await its?.end(); }
});

test('a page that has the mouse for itself holds its buttons until Escape, and the click that takes it is no shot', async (t) => {
  const browser = await launch();
  let its;
  try {
    // On a Mac, Chrome gives the mouse only to the window that somebody works in, and here there is none. Any other answer is a fault, and so is this one elsewhere.
    const said = await refusal(browser);
    if (process.platform === 'darwin' && said.startsWith('WrongDocumentError')) { t.skip('not tried here: on a Mac, Chrome without a window never gives a page the mouse'); return; }
    assert.equal(said, '', 'the browser gives a page the mouse');
    its = await buttons(browser);
    const { open, orders } = its;
    const taken = await open({ look: true }), has = () => taken.page.evaluate(() => document.pointerLockElement !== null);
    await taken.page.mouse.down();
    assert.ok(await until(has, 5000), 'the page has the mouse');
    await taken.page.mouse.move(310, 210); await taken.still();
    assert.deepEqual(await taken.told(), [0, 0, 0], 'the click that takes the mouse is no more than that');
    await taken.page.mouse.down({ button: 'right' });
    await taken.holds(RIGHT, 'the right one while the first click is still down');
    await taken.page.mouse.up(); await taken.page.mouse.up({ button: 'right' });
    await taken.holds(0, 'both up');
    await orders(taken, 'looking');
    await taken.page.mouse.down(); await taken.page.mouse.down({ button: 'right' });
    await taken.holds(LEFT | RIGHT, 'both, before Escape');
    // Two pictures at the same time: the second polls a pad but takes no step. Its button waits before the click.
    const errors = [];
    taken.page.on('pageerror', (e) => errors.push(e.message));
    await taken.page.evaluate(() => new Promise((done) => {
      const next = window.requestAnimationFrame;
      window.requestAnimationFrame = (frame) => next((now) => {
        window.requestAnimationFrame = () => {};
        frame(now);
        const pad = { mapping: 'standard', buttons: [{ pressed: true }] };
        Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
        frame(now);
        pad.buttons = [];
        window.requestAnimationFrame = next;
        document.addEventListener('pointerlockchange', () => next(frame), { once: true });
        done();
      });
    }));
    const [, left, right] = await taken.told();
    await taken.page.mouse.up({ button: 'right' }); await taken.page.mouse.down({ button: 'right' });
    await taken.page.evaluate(() => document.exitPointerLock());
    await taken.holds(0, 'without the mouse nothing is held');
    assert.deepEqual(await taken.told(), [0, left, right], 'no last shot after Escape');
    assert.deepEqual(errors, [], 'Escape with a pad button waiting');
    await taken.page.mouse.move(330, 230); await taken.still();
    await taken.holds(0, 'nor when it moves');
    await taken.page.close();

    // Where the first click begins the game, it takes the mouse as well. After Escape a click only takes it back.
    const begins = await open({ look: true, begin: true }), mine = () => begins.page.evaluate(() => document.pointerLockElement !== null), { mouse } = begins.page;
    await mouse.down();
    await begins.holds(LEFT, 'the first click begins');
    assert.ok(await until(mine, 5000), 'and takes the mouse');
    await mouse.up(); await begins.holds(0, 'and up');
    await begins.page.evaluate(() => document.exitPointerLock());
    assert.ok(await until(async () => !await mine(), 5000), 'the mouse is given back');
    const [, so] = await begins.told();
    await mouse.down();
    assert.ok(await until(mine, 5000), 'taken again');
    await begins.still(); await mouse.up(); await begins.still();
    assert.deepEqual(await begins.told(), [0, so, 0], 'the click that takes the mouse back is no more than that');
    await mouse.down(); await begins.holds(LEFT, 'the next one counts'); await mouse.up();
  } finally { await browser.close(); await its?.end(); }
});

test('letters of the game\'s own are there with its first words, and without them it begins in ours', async () => {
  const g = game(({ write, swap }) => { swap('game/game.blood', '"keys": []}]}', '"keys": []}], "font": "own.ttf"}'); write('assets/own.ttf', narrow()); }), browser = await launch(), o = await start(g);
  // How wide the second line is in the very first picture that has words.
  const watch = () => addEventListener('DOMContentLoaded', () => new MutationObserver((_, me) => { const t = document.querySelectorAll('#words > .text')[1]; if (t) { window.wide = t.offsetWidth; me.disconnect(); } }).observe(document.querySelector('#words'), { childList: true }));
  const first = async (then) => { const page = await browser.newPage({ viewport: { width: 640, height: 360 } }), said = []; page.on('console', (m) => said.push(m.text())); await page.addInitScript(watch); await then?.(page); await page.goto(o.url); return { page, said, wide: async () => { assert.ok(await until(() => page.evaluate(() => window.wide))); return page.evaluate(() => window.wide); } }; };
  try {
    let go;
    const own = await first((page) => page.route('**/assets/own.ttf', async (r) => { await new Promise((done) => { go = done; }); await r.continue(); }));
    assert.ok(await until(() => go));
    await new Promise((done) => { setTimeout(done, 700); });
    assert.equal(await own.page.evaluate(() => window.wide ?? null), null, 'no words before the letters are there');
    go();
    const narrower = await own.wide();
    fs.writeFileSync(g.file('assets/own.ttf'), 'no font');
    // orc open sees the change a moment later and lets every open page begin anew. The next page is opened after that, or it is
    // sent away while it is being read.
    assert.ok(await until(() => o.said().includes('the page begins anew')), o.said());
    const broken = await first(), ours = await broken.wide();
    assert.ok(narrower < ours * 0.6, `${narrower} and ${ours}`);
    assert.ok(broken.said.some((s) => s.includes("assets/own.ttf can't be read as a font")), broken.said.join('\n'));
    const gone = await first((page) => page.route('**/assets/own.ttf', (r) => r.fulfill({ status: 404 })));
    assert.equal(await gone.wide(), ours);
    assert.ok(gone.said.some((s) => s.includes("assets/own.ttf didn't come")), gone.said.join('\n'));
  } finally { await browser.close(); await o.end(); g.end(); }
});

const JOBS = `@export("orc_job")
pub fn c_job(h: u64, mut out: [u8]) -> u32 {
    let g = std.hot.box_take<Game>(h)
    let n = 0u32
    if g.jobs == 0 && g.got > 0 { n = copy_out(mut out, "work"); if out.len() >= 4 { g.jobs = 1 } }
    std.hot.box_put(h, move g)
    n
}
@export("orc_run_job")
pub fn c_run_job(job: [u8], mut out: [u8]) -> u32 { copy_out(mut out, job) }
@export("orc_job_done")
pub fn c_job_done(h: u64, _result: [u8]) {
    let g = std.hot.box_take<Game>(h)
    g.jobs = 2
    std.hot.box_put(h, move g)
}
@export("orc_words")`;
test('what is made beside the game is all begun behind the loading page, and in play one in each picture', async () => {
  const ask = (from) => `g.put_bytes(8, [${from}], "// meanwhile: ${[1, 2, 3, 4, 5].map((n) => `${from + n}>5`).join(' ')}\\n$SHADER")\n        for n in 1..6u32 { g.put(11, [${from} + n, ${from}, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 3, 0]) }`;
  const g = game(({ swap }) => {
    swap('game/game.blood', '    made: bool = false\n', '    made: bool = false\n    more: bool = false\n');
    swap('game/game.blood', '    if g.smudge {\n', `    if g.made && g.steps == 0 && !g.more {\n        g.more = true\n        ${ask(20)}\n    }\n    if g.more && g.steps > 20 {\n        g.more = false\n        ${ask(30)}\n    }\n    if g.smudge {\n`);
  }), browser = await launch(), o = await start(g);
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
    await page.addInitScript(() => {
      // The game's own pipelines are asked for in the same way before the first picture. Those beside the game say so in their shader.
      const D = GPUDevice.prototype, { createShaderModule: read, createRenderPipelineAsync: own } = D, beside = new WeakSet();
      window.begun = [];
      D.createShaderModule = function reads(d) { const module = read.call(this, d); if (d.code.startsWith('// meanwhile: ')) beside.add(module); return module; };
      D.createRenderPipelineAsync = function make(d) { if (beside.has(d.vertex.module)) window.begun.push([!!document.querySelector('#loading'), document.timeline.currentTime]); return own.call(this, d); };
    });
    await page.goto(o.url);
    await comesUp(page, () => wordsOf(page));
    assert.ok(await until(() => page.evaluate(() => window.begun.length >= 10)), JSON.stringify(await page.evaluate(() => window.begun)));
    const begun = await page.evaluate(() => window.begun);
    assert.deepEqual(begun.map(([hidden]) => hidden), [...Array(5).fill(true), ...Array(5).fill(false)]);
    assert.equal(new Set(begun.slice(5).map(([, picture]) => picture)).size, 5, 'each in a picture of its own');
  } finally { await browser.close(); await o.end('SIGINT'); g.end(); }
});

test('the game begins when its files are there and what is made of them, and what was pressed before is dropped', async () => {
  const g = game(({ swap }) => { swap('game/web.blood', '@export("orc_words")', JOBS); swap('game/web.blood', 'place ${g.x}', 'place ${g.x} files ${g.got} jobs ${g.jobs} steps ${g.steps}'); swap('game/game.blood', '    pub got: u32 = 0\n', '    pub got: u32 = 0\n    pub jobs: u32 = 0\n'); }), browser = await launch(), o = await start(g);
  // The very first words that are shown, which come with the very first picture.
  const watch = () => addEventListener('DOMContentLoaded', () => new MutationObserver((_, me) => { const t = document.querySelector('#words').innerText; if (t) { window.first = t; me.disconnect(); } }).observe(document.querySelector('#words'), { childList: true }));
  const first = (page) => until(() => page.evaluate(() => window.first)).then(() => page.evaluate(() => window.first));
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    await page.addInitScript(watch);
    let go;
    await page.route('**/assets/**', async (r) => { await new Promise((done) => { go = done; }); await r.continue(); });
    await page.goto(o.url);
    await comesUp(page, () => page.locator('#loading').isVisible());
    assert.equal((await page.locator('#loading').innerText()).trim(), 'Test square');
    // the loading page is there before the game asks for its file, and on a busy computer that takes a while
    assert.ok(await until(() => go), 'the page asks for the file');
    await page.keyboard.down('ArrowRight');
    await new Promise((done) => { setTimeout(done, 700); });
    assert.equal(await page.evaluate(() => window.first ?? window.orcTook ?? null), null, 'no picture yet');
    go();
    assert.match(await first(page), /place 0(\.0)? files 1 jobs 2 steps 0/);
    assert.ok(await until(async () => await page.locator('#loading').count() === 0));
    await new Promise((done) => { setTimeout(done, 300); });
    assert.match(await page.locator('#words').innerText(), /place 0(\.0)? /, 'the key was pressed for a game that was not there yet');

    // The first picture takes the card a second, for all its shaders: the curtain stays, a tap is dropped, nobody is told.
    const late = await browser.newPage({ viewport: { width: 640, height: 360 } });
    await late.addInitScript(watch);
    await late.addInitScript(slowCard);
    await late.addInitScript(() => { let took; window.longest = 0; Object.defineProperty(window, 'orcTook', { get: () => took, set: (t) => { took = t; window.longest = Math.max(window.longest, t.between, t.work); } }); });
    await late.goto(o.url);
    assert.match(await first(late), /steps 0/);
    assert.equal(await late.locator('#loading').count(), 1, 'the first picture is not done yet');
    await late.keyboard.press('ArrowRight');
    assert.ok(await until(() => late.evaluate(() => window.orcTook?.between > 0)));
    assert.match(await late.locator('#words').innerText(), /place 0(\.0)? /);
    assert.ok(await late.evaluate(() => window.longest) < 900, 'the long first picture is told to nobody');
    await late.close();

    // Whoever presses as soon as the curtain is gone presses in time, however slow the card is: here in the very moment in which it goes.
    const soon = await browser.newPage({ viewport: { width: 640, height: 360 } });
    await soon.addInitScript(slowCard);
    await soon.addInitScript(() => addEventListener('DOMContentLoaded', () => { let there = !!document.querySelector('#loading'); new MutationObserver((_, me) => { const now = !!document.querySelector('#loading'); if (there && !now) { me.disconnect(); window.pressed = true; dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' })); } there ||= now; }).observe(document.body, { childList: true }); }));
    await soon.goto(o.url);
    assert.ok(await until(() => soon.evaluate(() => window.pressed)), 'the curtain goes');
    assert.ok(await until(async () => Number(/place (\S+)/.exec(await wordsOf(soon))?.[1]) > 0, 5000), `the first press counts: ${await wordsOf(soon)}`);
    await soon.close();

    // A slow line whose host doesn't say how long a file is, as those that pack on the way: 45 seconds in all. As long as something comes, the game waits for it.
    let line = null;
    // Beside it an empty file, and one that isn't there: neither may stop the line.
    fs.writeFileSync(g.file('assets/colours.txt'), 'x'.repeat(60000));
    fs.writeFileSync(g.file('assets/empty.txt'), '');
    fs.writeFileSync(g.file('game/game.blood'), g.read('game/game.blood').toString().replace('"colours.txt"', '"colours.txt", "gone.txt", "empty.txt"'));
    assert.ok(await until(async () => (await ask(`${o.url}game.wasm`)).text.includes('gone.txt') && (await ask(o.url)).text.includes('"assets/empty.txt":0')), o.said());
    const code = Number((await ask(`${o.url}game.wasm`)).text.length > 0 && fs.statSync(g.file('.orc/game.wasm')).size);
    const slow = http.createServer((ask, answer) => { http.request(o.url + ask.url.slice(1), { headers: { host: new URL(o.url).host } }, (r) => { const { 'content-length': _, ...head } = r.headers; answer.writeHead(r.statusCode, head); if (ask.url === '/assets/colours.txt') { answer.flushHeaders(); line = answer; r.resume(); } else r.pipe(answer); }).on('error', () => answer.destroy()).end(); });
    await new Promise((done) => { slow.listen(0, '127.0.0.1', done); });
    try {
      const p = await browser.newPage({ viewport: { width: 640, height: 360 } });
      await p.addInitScript(watch);
      await p.clock.install();
      await p.goto(`http://127.0.0.1:${slow.address().port}/`);
      assert.ok(await until(async () => line && await p.locator('#loading').isVisible()));
      const widths = [];
      for (const piece of ['x', 'y', 'z'].map((c) => c.repeat(20000))) {
        await new Promise((done) => { line.write(piece, done); });
        await new Promise((done) => { setTimeout(done, 150); });
        await p.clock.runFor(15000);
        assert.equal(await p.evaluate(() => window.first ?? null), null, `still waiting after ${widths.length + 1} pieces`);
        widths.push(await p.evaluate(() => parseFloat(document.querySelector('#loading div div').style.width)));
      }
      line.end();
      for (const [i, w] of widths.entries()) assert.ok(Math.abs(w - 100 * (code + Math.min((i + 1) * 20000, 59400)) / (code + 60000)) <= 1.5, `the line follows the bytes: ${widths}`);
      await new Promise((done) => { setTimeout(done, 150); });
      await p.clock.runFor(1000);
      assert.match(await first(p) ?? '', /files 1 jobs 2 steps 0/);
      await p.close();
    } finally { slow.close(); slow.closeAllConnections(); }

    // The name is there before the game itself.
    const early = await browser.newPage({ viewport: { width: 640, height: 360 } });
    await early.route('**/game.wasm', () => {});
    await early.goto(o.url);
    await comesUp(early, async () => (await early.locator('#loading').innerText().catch(() => '')).trim() === 'Test square');
    await early.close();

    // A file that fails is an answer; one that never comes, not a byte of it, holds the game up for 20 seconds and no longer.
    for (const [how, wait] of [[(r) => r.abort(), 0], [() => {}, 21000]]) {
      const other = await browser.newPage({ viewport: { width: 640, height: 360 } });
      await other.addInitScript(watch);
      if (wait) await other.clock.install();
      await other.route('**/assets/**', how);
      await other.goto(o.url);
      if (wait) { await comesUp(other, () => other.locator('#loading').isVisible()); await other.clock.runFor(19000); assert.equal(await other.evaluate(() => window.first ?? null), null); await other.clock.runFor(2500); }
      assert.match(await first(other) ?? '', /files 0/);
      // Well under another 20 seconds: nobody waits twice for the same file.
      assert.ok(await until(async () => await other.locator('#loading').count() === 0, 8000), 'the curtain is gone, too');
      await other.close();
    }
  } finally { await browser.close(); await o.end(); g.end(); }
});

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.7339.101 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  firefoxAndroid: 'Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Safari/537.36',
  linux: 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
  quest: 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/40.0.0.0 Chrome/138.0.0.0 VR Safari/537.36',
  questMobile: 'Mozilla/5.0 (Linux; Android 14; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/40.0.0.0 Chrome/138.0.0.0 Mobile VR Safari/537.36',
  chromebook: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
};
const NO_GPU = () => Object.defineProperty(Navigator.prototype, 'gpu', { value: undefined }), NO_CARD = () => { GPU.prototype.requestAdapter = async () => null; };
test('without WebGPU the page says in plain words what to do', async () => {
  const g = game(), browser = await launch(), o = await start(g);
  try {
    for (const [what, how] of [
      [/no WebGPU.*current Chrome or Edge/, NO_GPU],
      [/without the graphics card.*hardware acceleration/, NO_CARD],
      [/only from a safe address.*https/, () => Object.defineProperty(globalThis, 'isSecureContext', { value: false })],
    ]) {
      const page = await browser.newPage();
      await page.addInitScript(how);
      await page.goto(o.url);
      assert.ok(await until(() => page.locator('#stop').isVisible(), 30000), String(what));      // about five seconds of them it asks again
      assert.match((await page.locator('#stop').innerText()).replaceAll('\n', ' '), what);
      await page.close();
    }
  } finally { await browser.close(); await o.end(); g.end(); }
});

test('each device gets the advice that is true for it', () => {
  const none = (ua, touch = 0) => cannotDraw({ ua, touch }), card = (ua, touch = 0) => cannotDraw({ ua, touch, none: false });
  // Chrome on an iPhone or iPad draws with the system's engine, so it would be no help.
  for (const text of [none(UA.iphone, 5), none(UA.ipad, 5)]) assert.doesNotMatch(text, /Chrome|Safari|macOS/);
  assert.match(none(UA.ipad), /Chrome or Edge, or in Safari on macOS 26 or newer/, 'the same name without touch is a Mac');
  assert.match(none(UA.windows), /Chrome or Edge, on Windows 10 or newer/);
  assert.match(none(UA.linux), /Chrome or Edge\.$/);
  // Nobody can bring a phone's driver up to date or open a graphics setting there.
  for (const text of [card(UA.iphone, 5), card(UA.ipad, 5), card(UA.android, 5)]) assert.doesNotMatch(text, /driver|settings|Linux/);
  assert.match(card(UA.linux), /chrome:\/\/flags/);
  assert.doesNotMatch(card(UA.windows), /Linux|flags/);
  // On a Mac and a Chromebook the driver comes with the system, and a headset has neither another browser nor flags to set.
  assert.match(card(UA.ipad), /bring macOS up to date/);
  assert.match(card(UA.chromebook), /bring ChromeOS up to date/);
  assert.match(none(UA.chromebook), /bring ChromeOS up to date/);
  assert.doesNotMatch(none(UA.chromebook), /Edge/);
  for (const ua of [UA.quest, UA.questMobile]) for (const text of [none(ua, 5), card(ua, 5)]) { assert.match(text, /on a computer\.$/); assert.doesNotMatch(text, /Chrome|Edge|flags|driver/); }
  // One sentence on a phone.
  for (const text of [none(UA.iphone, 5), none(UA.ipad, 5), none(UA.android, 5), card(UA.android, 5)]) assert.equal(text.match(/[.!?]/g).length, 1, text);
  assert.ok(none('').length > 20);
});
test('on a phone it says what helps on that phone, and all of it stands on the screen', async () => {
  const g = game(), browser = await launch(), o = await start(g);
  try {
    for (const [ua, how, what] of [[UA.iphone, NO_GPU, /iOS 26 or newer.*Software Update/], [UA.ipad, NO_GPU, /iPadOS 26 or newer/], [UA.firefoxAndroid, NO_GPU, /newest Chrome/], [UA.android, NO_CARD, /This device can’t run the game yet/]]) {
      const context = await browser.newContext({ userAgent: ua, hasTouch: true, viewport: { width: 320, height: 568 } }), page = await context.newPage();
      await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { value: 5 }));
      await page.addInitScript(how);
      await page.goto(o.url);
      assert.ok(await until(() => page.locator('#stop').isVisible(), 30000), String(what));      // about five seconds of them it asks again
      assert.match((await page.locator('#stop').innerText()).replaceAll('\n', ' '), what);
      const { x, y, width, height } = await page.locator('#stop p').boundingBox();
      assert.ok(x >= 0 && y >= 0 && x + width <= 320 && y + height <= 568, JSON.stringify({ what: String(what), x, y, width, height }));
      await context.close();
    }
  } finally { await browser.close(); await o.end(); g.end(); }
});

test('a game that doesn\'t build is not opened', async () => {
  const g = game(({ write }) => write('game/bad.blood', 'namespace game\npub fn bad() -> u32 { missing }\n'));
  try {
    const { code, json } = await g.orc('open', '--json');
    assert.equal(code, 1);
    assert.match(json.problems[0].where, /bad\.blood:2/);
    fs.writeFileSync(g.file('game/bad.blood'), 'namespace game\n');
    fs.writeFileSync(g.file('game/web.blood'), g.read('game/web.blood').toString().replace('-> u32 { 1 }', '-> u32 { 9 }'));
    const old = await g.orc('open', '--json');
    assert.equal(old.code, 1, 'a game that can\'t begin is a fault of the game and not of orc');
    assert.match(old.json.problems[0].what, /version 9/);
    assert.equal((await g.orc('open', '--port', '80', '--json')).code, 2);
  } finally { g.end(); }
});

/** A game that keeps the seed it was begun with, and writes it in its words. */
const usesSeed = ({ swap }) => {
  swap('game/game.blood', '    pub x: f32 = 0.0\n', '    pub seed: u64 = 1\n    pub x: f32 = 0.0\n');
  swap('game/game.blood', 'pub fn Game.new() -> Game { Game { wants: ["colours.txt"], out: std.bytes.Bytes.new() } }', 'pub fn Game.new(seed: u64) -> Game { Game { seed, wants: ["colours.txt"], out: std.bytes.Bytes.new() } }');
  swap('game/web.blood', 'pub fn c_new(_seed: u64, _level: u32) -> u64 { std.hot.box_new(Game.new()) }', 'pub fn c_new(seed: u64, _level: u32) -> u64 { std.hot.box_new(Game.new(seed)) }');
  swap('game/web.blood', 'place ${g.x}', 'place ${g.x} seed ${g.seed}');
};

test('--seed 0, 42, 007 and the largest give the address and JSON; without it the address is as before', async () => {
  const g = game();
  try {
    const none = await start(g);
    assert.match(none.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.equal(none.first.seed, undefined);
    await none.end();
    for (const [given, want] of [['0', '0'], ['42', '42'], ['007', '7'], ['18446744073709551615', '18446744073709551615']]) {
      const o = await start(g, '--seed', given);
      try {
        const u = new URL(o.url);
        assert.equal(u.searchParams.get('seed'), want, given);
        assert.equal(o.first.seed, want, given);
        assert.equal(typeof o.first.seed, 'string', given);
      } finally { await o.end(); }
    }
  } finally { g.end(); }
});

test('--seed says that progress is neither loaded nor kept', async () => {
  const g = game();
  const c = spawn(process.execPath, [ORC, 'open', '--seed', '42', '--no-browser'], { cwd: g.at, ...APART, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DISPLAY: ':none', ORC_NO_BROWSER: '1', CI: '1', SSH_CONNECTION: 'x' } });
  running.add(c);
  let out = '';
  c.stdout.on('data', (d) => { out += d; });
  try {
    assert.ok(await until(() => /Seed 42: progress is neither loaded nor kept\./.test(out)), out);
    assert.match(out, /http:\/\/127\.0\.0\.1:\d+\/\?seed=42/);
  } finally {
    interrupt(c);
    await new Promise((done) => { c.on('close', done); });
    running.delete(c);
    g.end();
  }
});

test('--seed refuses a sign, a fraction, letters, empty text and a number that is too large, before the build', async () => {
  const h = game(({ write }) => write('game/broken.blood', 'namespace game\npub fn no( {\n'));
  try {
    for (const [value, what] of [
      ['-1', /-1 is no seed/],
      ['1.5', /1\.5 is no seed/],
      ['abc', /abc is no seed/],
      ['', /needs a value|whole number|no seed/],
      ['18446744073709551616', /18446744073709551616 is too large/],
    ]) {
      const r = await h.orc('open', '--seed', value, '--json');
      assert.equal(r.code, 2, value);
      assert.match(JSON.stringify(r.json), what, JSON.stringify({ value, json: r.json }));
      if (value) assert.match(JSON.stringify(r.json), /--seed 42/, value);
      assert.doesNotMatch(JSON.stringify(r.json), /doesn't build|broken|Blood|parse/);
    }
  } finally { h.end(); }
});

test('--scene and --seed together, with a scene name that needs to be encoded', async () => {
  const g = game(({ swap, write }) => {
    swap('game/game.blood', '"mouse": "none"', '"mouse": "none", "scenes": ["moved", "full bag"]');
    swap('game/game.blood', 'pub fn Game.step(mut g: Game, held: u32) {', 'pub fn Game.scene(mut g: Game, name: str) {\n    if name == "moved" { g.x = 2.0 ; g.before = 2.0 }\n    if name == "full bag" { g.x = -1.5 ; g.before = -1.5 }\n}\npub fn Game.step(mut g: Game, held: u32) {');
    swap('game/web.blood', '@export("orc_free")', '@export("orc_scene")\npub fn c_scene(h: u64, name: [u8]) {\n    let g = std.hot.box_take<Game>(h)\n    if (try std.text.from_utf8_slice(name)) is .Ok(text) { g.scene(text.clone()) }\n    std.hot.box_put(h, move g)\n}\n@export("orc_free")');
    write('CREDITS.md', '# Credits\n\n## Who made this game\nTest author\n\n## What is by others\n- assets/colours.txt: test, CC0\n');
  });
  const o = await start(g, '--scene', 'full bag', '--seed', '42');
  try {
    const u = new URL(o.url);
    assert.equal(u.searchParams.get('scene'), 'full bag');
    assert.equal(u.searchParams.get('seed'), '42');
    assert.equal(o.first.scene, 'full bag');
    assert.equal(o.first.seed, '42');
  } finally { await o.end(); g.end(); }
});

test('on a live page --seed begins that world, and again after a change', async () => {
  const g = game(usesSeed), browser = await launch(), o = await start(g, '--seed', '42');
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
    await page.goto(o.url);
    assert.ok(await until(async () => /seed 42\b/.test(await page.locator('#words').innerText().catch(() => ''))), 'begins with seed 42');
    fs.writeFileSync(g.file('game/game.blood'), g.read('game/game.blood').toString().replace('"Test square"', '"Seed world"'));
    assert.ok(await until(async () => await page.title().catch(() => '') === 'Seed world'), o.said());
    assert.ok(await until(async () => /seed 42\b/.test(await page.locator('#words').innerText().catch(() => ''))), 'still seed 42 after a change');
    assert.match(page.url(), /[?&]seed=42\b/);
  } finally { await browser.close(); await o.end(); g.end(); }
});

test('--seed neither loads nor overwrites a saved game on the live page', async () => {
  const g = game((o) => {
    usesSeed(o);
    o.swap('game/game.blood', '"mouse": "none"', '"mouse": "none", "saves": "seed-save"');
    o.swap('game/web.blood', '@export("orc_free")',
      '@export("orc_save")\npub fn c_save(_h: u64, mut out: [u8]) -> u32 {\n'
      + '    let bytes = std.bytes.of_str("orc-save 1 1\\nx 20\\nend 1\\n")\n'
      + '    if bytes.len() <= out.len() { for i in 0..bytes.len() { out[i] = bytes[i] } }\n'
      + '    bytes.len().to_u32()\n}\n'
      + '@export("orc_load")\npub fn c_load(h: u64, _data: [u8]) -> u32 {\n'
      + '    let g = std.hot.box_take<Game>(h)\n'
      + '    g.x = 7.0 ; g.before = 7.0\n'
      + '    std.hot.box_put(h, move g)\n'
      + '    1\n}\n'
      + '@export("orc_free")');
  });
  const browser = await launch(), o = await start(g, '--seed', '42');
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } }), originUrl = o.url.split('?')[0];
    await page.goto(originUrl);
    await page.evaluate(() => { localStorage.setItem('orc save seed-save', 'orc-save 1 1\nx 70\nend 1\n'); });
    await page.goto(o.url);
    assert.ok(await until(async () => /place 0\b/.test(await page.locator('#words').innerText().catch(() => ''))), 'seed skips stored save');
    await new Promise((r) => setTimeout(r, 1200));
    const kept = await page.evaluate(() => localStorage.getItem('orc save seed-save'));
    assert.equal(kept, 'orc-save 1 1\nx 70\nend 1\n', 'seed never overwrites stored save');
    await page.goto(originUrl);
    assert.ok(await until(async () => /place 7\b/.test(await page.locator('#words').innerText().catch(() => ''))), 'normal page loads stored save');
  } finally { await browser.close(); await o.end(); g.end(); }
});

test('without JavaScript the page says so, in the middle, and otherwise nobody sees it', async () => {
  const browser = await launch(), page = new URL('../web/index.html', import.meta.url).href;
  try {
    const off = await (await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 700 } })).newPage(), on = await browser.newPage();
    await off.goto(page);
    assert.match(await off.locator('body').innerText(), /can’t start here\s+It needs JavaScript.*version 26 or newer/s);
    const { x, y, width, height } = await off.locator('noscript h1').boundingBox();
    assert.ok(Math.abs(x + width / 2 - 195) < 3 && y > 200 && y + height < 500, JSON.stringify({ x, y, width, height }));
    await on.goto(page);
    assert.doesNotMatch(await on.locator('body').innerText(), /JavaScript/);
  } finally { await browser.close(); }
});

test('modifier keys: default mode keeps browser shortcuts and warns; opt-in captures bound Control/Alt cleanly', async () => {
  const g = game(({ swap }) => {
    swap('game/game.blood',
      'pub const ABOUT: str = r#"{"name": "Test square", "mouse": "none", "actions": [{"name": "right", "keys": ["ArrowRight", "KeyD"]}, {"name": "left", "keys": ["ArrowLeft", "KeyA"]}, {"name": "restart", "keys": ["KeyR"]}, {"name": "crash", "keys": []}, {"name": "ask", "keys": []}, {"name": "smudge", "keys": []}, {"name": "peek", "keys": []}]}"#',
      'pub const ABOUT: str = r#"{"name": "Test square", "mouse": "point", "actions": [{"name": "crouch", "keys": ["ControlLeft"]}, {"name": "left", "keys": ["KeyA"]}, {"name": "alt", "keys": ["AltLeft"]}, {"name": "forward", "keys": ["KeyW"]}, {"name": "sprint", "keys": ["ShiftLeft"]}]}"#');
    swap('game/game.blood', '    pub got: u32 = 0\n', '    pub got: u32 = 0\n    pub held: u32 = 0\n    pub px: f32 = 0.0\n');
    swap('game/web.blood', '_point_x: f32, _point_y: f32', 'point_x: f32, point_y: f32');
    swap('game/web.blood', 'g.step(held)', 'g.step(0)\n    g.held = held\n    g.px = point_x');
    swap('game/web.blood', 'place ${g.x}', 'held ${g.held} aim ${g.px}');
  }), browser = await launch(), o = await start(g);
  const CROUCH = 1, LEFT = 2, ALT = 4, FORWARD = 8, SPRINT = 16;
  try {
    // orc open --json reports LOOK hints for ControlLeft, AltLeft, and ControlLeft + KeyW.
    assert.ok(o.first.hints?.some((h) => /crouch/.test(h.what) && /ControlLeft/.test(h.what) && /ShiftLeft/.test(h.fix)), JSON.stringify(o.first.hints));
    assert.ok(o.first.hints?.some((h) => /alt/.test(h.what) && /AltLeft/.test(h.what)), JSON.stringify(o.first.hints));
    assert.ok(o.first.hints?.some((h) => /Ctrl\+W/.test(h.what)), JSON.stringify(o.first.hints));

    const openPage = async (optIn) => {
      const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
      if (optIn) await page.route('**/game.js', async (r) => { const a = await r.fetch(), text = await a.text(); assert.equal(text.split('return a;').length, 2); await r.fulfill({ response: a, body: text.replace('return a;', 'a.modifiers = true; return a;') }); });
      await page.goto(o.url);
      const told = async () => { const m = /held (\d+) aim (\S+)/.exec(await wordsOf(page)); return m && { held: Number(m[1]), aim: Number(m[2]) }; };
      const holds = async (want, what) => assert.ok(await until(async () => (await told())?.held === want, 5000), `${what}: want ${want}, got ${JSON.stringify(await told())}`);
      const still = () => new Promise((done) => { setTimeout(done, 250); });
      await comesUp(page, told);
      await holds(0, 'at start');
      return { page, told, holds, still };
    };

    // Default mode: ControlLeft and AltLeft (and bound keys while held) are ignored; ShiftLeft+KeyW and aiming work.
    const def = await openPage(false);
    await def.page.keyboard.down('KeyA');
    await def.holds(LEFT, 'default KeyA alone');
    await def.page.keyboard.up('KeyA');
    await def.holds(0, 'default KeyA up');
    await def.page.keyboard.down('ControlLeft');
    await def.page.keyboard.down('KeyA');
    await def.still();
    assert.equal((await def.told()).held, 0, 'default ControlLeft + KeyA ignored');
    await def.page.keyboard.up('KeyA');
    await def.page.keyboard.up('ControlLeft');
    await def.page.keyboard.down('ShiftLeft');
    await def.page.keyboard.down('KeyW');
    await def.page.mouse.move(480, 180);
    await def.holds(SPRINT | FORWARD, 'default ShiftLeft + KeyW');
    assert.ok(await until(async () => Math.abs((await def.told()).aim - 0.5) < 0.01, 5000), 'aiming works with Shift+W');
    await def.page.keyboard.up('KeyW');
    await def.page.keyboard.up('ShiftLeft');
    await def.holds(0, 'default Shift+W up');
    await def.page.close();

    // Opt-in mode: ControlLeft/AltLeft + KeyA in both press and release orders, blur/visibilitychange, unbound Ctrl+R and Meta stay browser-owned.
    const opt = await openPage(true);
    await opt.page.keyboard.down('ControlLeft');
    await opt.holds(CROUCH, 'opt-in ControlLeft down');
    await opt.page.keyboard.down('KeyA');
    await opt.holds(CROUCH | LEFT, 'opt-in ControlLeft then KeyA');
    await opt.page.keyboard.up('ControlLeft');
    await opt.holds(LEFT, 'opt-in release ControlLeft first');
    await opt.page.keyboard.up('KeyA');
    await opt.holds(0, 'opt-in release KeyA second');

    await opt.page.keyboard.down('KeyA');
    await opt.holds(LEFT, 'opt-in KeyA first');
    await opt.page.keyboard.down('ControlLeft');
    await opt.holds(CROUCH | LEFT, 'opt-in KeyA then ControlLeft');
    await opt.page.keyboard.up('KeyA');
    await opt.holds(CROUCH, 'opt-in release KeyA first');
    await opt.page.keyboard.up('ControlLeft');
    await opt.holds(0, 'opt-in release ControlLeft second');

    await opt.page.keyboard.down('AltLeft');
    await opt.page.keyboard.down('KeyA');
    await opt.holds(ALT | LEFT, 'opt-in AltLeft + KeyA');
    await opt.page.evaluate(() => dispatchEvent(new Event('blur')));
    await opt.holds(0, 'opt-in blur clears held modifiers');
    await opt.page.keyboard.up('KeyA');
    await opt.page.keyboard.up('AltLeft');

    await opt.page.keyboard.down('AltLeft');
    await opt.page.keyboard.down('KeyA');
    await opt.holds(ALT | LEFT, 'opt-in AltLeft + KeyA before hide');
    await opt.page.evaluate(hide);
    await opt.holds(0, 'opt-in visibilitychange clears held modifiers');
    await opt.page.keyboard.up('KeyA');
    await opt.page.keyboard.up('AltLeft');

    await opt.page.keyboard.down('ShiftLeft');
    await opt.page.keyboard.down('KeyW');
    await opt.page.mouse.move(480, 180);
    await opt.holds(SPRINT | FORWARD, 'opt-in ShiftLeft + KeyW');
    assert.ok(await until(async () => Math.abs((await opt.told()).aim - 0.5) < 0.01, 5000), 'opt-in aiming with Shift+W');
    await opt.page.keyboard.up('KeyW');
    await opt.page.keyboard.up('ShiftLeft');
    await opt.holds(0, 'opt-in Shift+W up');

    const keptBrowser = await opt.page.evaluate(() => [
      dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', ctrlKey: true, cancelable: true })),
      dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', metaKey: true, cancelable: true })),
    ]);
    assert.deepEqual(keptBrowser, [true, true], 'unbound Ctrl+R and Meta+KeyA are not preventDefaulted');
    await opt.still();
    assert.equal((await opt.told()).held, 0, 'unbound Ctrl+R and Meta+KeyA do not trigger actions');
    await opt.page.close();
  } finally { await browser.close(); await o.end(); g.end(); }
});

// Tiny valid 1x1 red PNG for HUD image tests.
const TINY_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64');

test('at a larger text size a centred line has the whole window, and one that fits stands where it always stood', async () => {
  const browser = await launch(), web = path.join(import.meta.dirname, '../web');
  try {
    for (const [width, height] of [[390, 844], [1280, 720]]) {
      const page = await browser.newPage({ viewport: { width, height } });
      // The page's own style, letters and words, without a game behind them.
      await page.route('http://words.test/**', (r) => {
        const name = new URL(r.request().url()).pathname.slice(1), body = fs.readFileSync(path.join(web, name));
        return r.fulfill({ contentType: { html: 'text/html', js: 'text/javascript', ttf: 'font/ttf' }[name.split('.').pop()], body: name === 'index.html' ? body.toString().replace(/<script.*<\/script>/, '') : body });
      });
      await page.goto('http://words.test/index.html');
      const told = await page.evaluate(async ({ width, height }) => {
        const { Words } = await import('./words.js'), place = document.querySelector('#words'), w = new Words(place), told = [];
        await document.fonts.load('600 20px Letters');
        const show = (scale, line) => { w.scale = scale; w.show(line, width, height); return place.firstElementChild; };
        const at = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };
        const says = 'Space to try the afternoon again, R for a new game', one = at(show(1, `text t 0 20 4 ffffffff ${says}`))[2] / 4;      // its width for each bit of its size
        for (const scale of [1, 1.25, 1.5]) {
          for (const corner of ['t', 'c', 'b']) for (const x of [0, 5, -5]) {
            // Letters of the same height in the usual size, where no line ever breaks: it has to lie just like that.
            const size = (width * 0.75) / one / scale, whole = at(show(1, `text ${corner} ${x} 20 ${size * scale} ffffffff ${says}`)), now = at(show(scale, `text ${corner} ${x} 20 ${size} ffffffff ${says}`));
            if (whole[2] < width * 0.6 || now.some((n, i) => Math.abs(n - whole[i]) > 0.5)) told.push(`${scale}x ${corner} ${x}: lies at ${now.map(Math.round)} and not at ${whole.map(Math.round)}`);
          }
          for (const corner of ['tl', 't', 'tr', 'l', 'c', 'r', 'bl', 'b', 'br']) {
            const e = show(scale, `text ${corner} 6 20 4 ffffffff Best 1:07.52`), now = at(e);
            Object.assign(e.style, { width: '', textAlign: '' });      // as the page lays out a line by itself
            if (`${now}` !== `${at(e)}`) told.push(`${scale}x ${corner}: one that fits stands at ${now} and not at ${at(e)}`);
            w.clear();
          }
          if (scale === 1) continue;      // there a line never breaks
          const rowsOf = (e) => { const all = document.createRange(); all.selectNodeContents(e); return [...all.getClientRects()].filter((r) => r.width > 20); };      // without the space at which it breaks
          const long = `${(width * 1.4) / one / scale} ffffffff ${says}`, seen = rowsOf(show(scale, `text t 0 20 ${long}`));
          if (seen.length !== 2 || seen.some((r) => r.left < 0 || r.right > width || Math.abs((r.left + r.right) / 2 - width / 2) > 8)) told.push(`${scale}x: the rows of one that is too long go ${seen.map((r) => `from ${Math.round(r.left)} to ${Math.round(r.right)}`).join(', ')}`);
          for (const [left, right] of [[50, 0], [0, 50]]) for (const x of [0, 5, -5]) {      // a phone held sideways has its notch on one side
            w.edges = { left, top: 0, right, bottom: 0 };
            for (const r of rowsOf(show(scale, `text t ${x} 20 ${long}`))) if (r.left < left - 0.5 || r.right > width - right + 0.5) told.push(`${scale}x ${x}: a row from ${Math.round(r.left)} to ${Math.round(r.right)} lies under the notch of ${left || right} ${left ? 'left' : 'right'}`);
          }
          w.edges = null;
        }
        return told;
      }, { width, height });
      assert.deepEqual(told, [], `${width}x${height}`);
      await page.close();
    }
  } finally { await browser.close(); }
});

test('icons and images reuse DOM elements across text/order/type updates, handle dim, missing/broken files once, and ignore stale loads after reset', async () => {
  const g = game(({ swap }) => {
    swap('game/web.blood', 'text b 0 4 6 ffcc00ff <b>not bold</b>',
      'icon tl 2 2 6 ff8800cc M10 10 L90 10 L50 90 Z\\nimage tl 5 6 12 8 ui/badge.png\\nimage b 0 4 10 10 ui/badge.png 0.35\\nimage tr 5 6 8 8 ui/gone.png\\nimage br 5 6 8 8 ui/corrupt.png');
  });
  fs.mkdirSync(g.file('assets/ui'), { recursive: true });
  fs.writeFileSync(g.file('assets/ui/badge.png'), TINY_PNG);
  fs.writeFileSync(g.file('assets/ui/corrupt.png'), 'not a real png');
  const browser = await launch(), o = await start(g);
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await page.goto(o.url);
    assert.ok(await until(() => page.evaluate(() => {
      if (document.querySelector('#loading')) return false;
      const imgs = [...document.querySelectorAll('#words > img.image')];
      return imgs.length === 2 && imgs.every((i) => i.complete && i.naturalWidth === 1) && document.querySelectorAll('#words > svg.icon path').length === 1;
    }), 30000), 'valid images and icon loaded while missing and corrupt ones were removed');

    const info = await page.evaluate(() => {
      const box = document.querySelector('#words > div.panel, #words > div.box');
      const txt = document.querySelector('#words > div.text');
      const svg = document.querySelector('#words > svg.icon');
      const path = svg.querySelector('path');
      const imgs = [...document.querySelectorAll('#words > img.image')];
      window.__kept = { box, txt, svg, img0: imgs[0], img1: imgs[1] };
      return {
        svg: { ns: svg.namespaceURI, viewBox: svg.getAttribute('viewBox'), d: path.getAttribute('d'), fill: path.getAttribute('fill'), rule: path.getAttribute('fill-rule') },
        imgs: imgs.map((i) => ({ tag: i.tagName, alt: i.getAttribute('alt'), src: i.getAttribute('src'), w: i.style.width, h: i.style.height, left: i.style.left, top: i.style.top, fit: i.style.objectFit, filter: i.style.filter })),
      };
    });
    assert.deepEqual(info.svg, { ns: 'http://www.w3.org/2000/svg', viewBox: '0 0 100 100', d: 'M10 10 L90 10 L50 90 Z', fill: '#ff8800cc', rule: 'evenodd' });
    assert.equal(info.imgs[0].tag, 'IMG');
    assert.equal(info.imgs[0].alt, '');
    assert.equal(info.imgs[0].src, 'assets/ui/badge.png');
    assert.equal(info.imgs[0].w, '43.2px');
    assert.equal(info.imgs[0].h, '28.8px');
    assert.equal(info.imgs[0].left, '18px');
    assert.equal(info.imgs[0].top, '21.6px');
    assert.equal(info.imgs[0].fit, 'contain');
    assert.equal(info.imgs[0].filter, '');
    assert.match(info.imgs[1].filter, /brightness\(0\.35\)/);
    assert.match(info.imgs[1].filter, /saturate\(0\.448\)/);

    // Move the square so orc_words text changes: box, text, svg and both img nodes must be reused in place, and missing/corrupt files noted once each.
    await page.keyboard.down('ArrowRight');
    assert.ok(await until(async () => {
      const m = /place (-?[\d.]+)/.exec(await page.locator('#words').innerText().catch(() => ''));
      return m && Number(m[1]) >= 0.2;
    }, 5000), 'words updated');
    await page.keyboard.up('ArrowRight');
    const after = await page.evaluate(() => ({
      sameBox: document.querySelector('#words > div.panel, #words > div.box') === window.__kept.box,
      sameTxt: document.querySelector('#words > div.text') === window.__kept.txt,
      sameSvg: document.querySelector('#words > svg.icon') === window.__kept.svg,
      sameImg0: document.querySelectorAll('#words > img.image')[0] === window.__kept.img0,
      sameImg1: document.querySelectorAll('#words > img.image')[1] === window.__kept.img1,
      imgCount: document.querySelectorAll('#words > img.image').length,
      stopped: !document.querySelector('#stop').hidden,
    }));
    assert.deepEqual(after, { sameBox: true, sameTxt: true, sameSvg: true, sameImg0: true, sameImg1: true, imgCount: 2, stopped: false });
    assert.equal(errs.filter((s) => s.includes("assets/ui/gone.png didn't come")).length, 1, JSON.stringify(errs));
    assert.equal(errs.filter((s) => s.includes("assets/ui/corrupt.png didn't come")).length, 1, JSON.stringify(errs));

    // Direct Words unit checks in the real DOM: type/order changes reuse elements, and stale async loads after replacement or clear() are ignored.
    const unit = await page.evaluate(async () => {
      const { Words } = await import('./words.js');
      const host = document.createElement('div');
      document.body.append(host);
      const noted = [];
      let resolveSlow, rejectReset;
      const w = new Words(host, {
        url: (f) => {
          if (f === 'ui/slow.png') return new Promise((r) => { resolveSlow = r; });
          if (f === 'ui/reset.png') return new Promise((_, rej) => { rejectReset = rej; });
          return `assets/${f}`;
        },
        note: (p) => noted.push(p),
      });
      w.show('box tl 1 1 10 10 1 ffffffff\ntext tl 2 2 5 ffffffff one\nicon tl 3 3 5 ffffffff M0 0L10 10Z\nimage tl 4 4 8 6 ui/badge.png\n', 640, 360);
      const [b0, t0, s0, i0] = [...host.children];
      // Reorder and drop/re-add across types: every element keeps its DOM identity.
      w.show('text tl 2 2 5 ffffffff two\nimage tl 4 4 8 6 ui/badge.png\nicon tl 3 3 5 ffffffff M0 0L90 90Z\nbox tl 1 1 10 10 1 ff0000ff\n', 640, 360);
      const reordered = host.children[0] === t0 && host.children[1] === i0 && host.children[2] === s0 && host.children[3] === b0 && t0.textContent === 'two';

      // Stale async load after replacement: slow.png resolves after being replaced by badge.png and does not re-enter host.
      w.show('image tl 4 4 8 6 ui/slow.png\n', 640, 360);
      w.show('image tl 4 4 8 6 ui/badge.png\n', 640, 360);
      resolveSlow('assets/ui/badge.png');
      await new Promise((r) => setTimeout(r, 20));
      const replacedOk = host.children.length === 1 && host.children[0].dataset.file === 'ui/badge.png';

      // Rotating file names stay bounded in the detached image pool.
      for (let k = 0; k < 80; k++) w.show(`image tl 4 4 8 6 ui/rot_${k}.png\n`, 640, 360);
      const bounded = w.images.size <= 64;

      // Stale async failure after clear(): rejecting reset.png after clear() must not emit a note or affect the fresh screen.
      w.show('image tl 4 4 8 6 ui/reset.png\n', 640, 360);
      w.clear();
      rejectReset(new Error('stale'));
      await new Promise((r) => setTimeout(r, 20));
      host.remove();
      return { reordered, replacedOk, bounded, notedCount: noted.length };
    });
    assert.deepEqual(unit, { reordered: true, replacedOk: true, bounded: true, notedCount: 0 });
    await page.close();
  } finally { await browser.close(); await o.end(); g.end(); }

  for (const badLine of ['icon tl 5 6 8 ff8800cc M0 0 <script>', 'image tl 5 6 8 8 ../evil.png']) {
    const bad = game(({ swap }) => swap('game/web.blood', 'text b 0 4 6 ffcc00ff <b>not bold</b>', badLine)), b2 = await launch(), o2 = await start(bad);
    try {
      const page = await b2.newPage({ viewport: { width: 640, height: 360 } });
      await page.goto(o2.url);
      assert.ok(await until(() => page.locator('#stop').isVisible(), 30000), `bad line stops cleanly: ${badLine}`);
      assert.match(await page.locator('#stop').innerText(), /can't be read/);
      await page.close();
    } finally { await b2.close(); await o2.end(); bad.end(); }
  }
});

/** A game with everything that hands can do: action 0 jump, 1 fire, 2 to 5 the stick. It says all that a step got, times added up. */
const handy = (mouse, more) => game(({ swap }) => {
  const line = `pub const ABOUT: str = r#"${JSON.stringify({ name: 'Hands', mouse, ...more, actions: [['jump', 'Space'], ['fire', 'Mouse0'], ['ahead'], ['back'], ['left', 'ArrowLeft'], ['east', 'KeyD'], ['peek', 'KeyP']].map(([name, ...keys]) => ({ name, keys })) })}"#`;
  swap('game/game.blood', 'pub const ABOUT: str =', `${line}\nconst OLD: str =`);
  swap('game/game.blood', '    pub got: u32 = 0\n', '    pub got: u32 = 0\n    pub held: u32 = 0\n    pub taps: u32 = 0\n    pub lx: f32 = 0.0\n    pub ly: f32 = 0.0\n    pub px: f32 = 0.0\n    pub py: f32 = 0.0\n');
  swap('game/web.blood', '_look_x: f32, _look_y: f32, _point_x: f32, _point_y: f32', 'look_x: f32, look_y: f32, point_x: f32, point_y: f32');
  swap('game/web.blood', 'g.step(held)', 'g.step(0)\n    if held & 1 != 0 && g.held & 1 == 0 { g.taps += 1 }\n    g.held = held\n    g.lx += look_x\n    g.ly += look_y\n    g.px = point_x\n    g.py = point_y');
  swap('game/web.blood', 'place ${g.x}', 'held ${g.held} taps ${g.taps} look ${g.lx} ${g.ly} point ${g.px} ${g.py}');
});
const hands = (page) => {
  const told = async () => { const m = /held (\S+) taps (\S+) look (\S+) (\S+) point (\S+) (\S+)/.exec(await page.locator('#words').innerText().catch(() => ''))?.slice(1).map(Number); return m && { held: m[0], taps: m[1], look: [m[2], m[3]], point: [m[4], m[5]] }; };
  // The words are there already behind the curtain, and nothing pressed before it goes is meant for the game.
  return { told, begun: async () => assert.ok(await until(() => page.evaluate(() => !document.querySelector('#loading') && window.orcTook?.between > 0)), 'it runs'), becomes: async (want, what) => assert.ok(await until(async () => { const t = await told(); return t && want(t); }, 5000), `${what}: ${JSON.stringify(await told())}`) };
};

test('thumbs: a stick, keys and the view for several fingers, and none of them is a click or aims', async () => {
  const g = handy('look', { thumbs: [0, 1] }), browser = await launch(), o = await start(g), phone = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true };
  try {
    for (const mouse of ['look', 'point']) {
      const page = await (await browser.newContext(phone)).newPage(), { told, begun, becomes } = hands(page), line = await page.context().newCDPSession(page);
      // Real touches, as the browser hears them from a screen, with all that it makes of them.
      const touch = (type, ...at) => line.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y, id]) => ({ x, y, id })) }), still = () => new Promise((done) => { setTimeout(done, 700); });
      // The same game once more, as if it had been made for the arrow and one finger.
      if (mouse === 'point') await page.route('**/game.js', async (r) => { const a = await r.fetch(), text = await a.text(); assert.equal(text.split('return a;').length, 2); await r.fulfill({ response: a, body: text.replace('return a;', 'a.mouse = "point"; a.touch = true; return a;') }); });
      // The first picture runs out of memory twice, and the page starts over at low quality.
      if (mouse === 'point') await page.addInitScript(() => {
        const pop = GPUDevice.prototype.popErrorScope;
        window.starts = 0;
        GPUDevice.prototype.popErrorScope = async function () {
          const error = await pop.call(this);
          return ++window.starts <= 2 ? new GPUOutOfMemoryError('out of space') : error;
        };
      });
      await page.goto(o.url);
      await begun();
      if (mouse === 'point') assert.equal(await page.evaluate(() => window.starts), 3);
      assert.equal(await page.locator('#thumbs').count(), 1);
      const readDiscs = () => page.locator('#thumbs > div').evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return { says: e.textContent, x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 }; }));
      const discs = await readDiscs(), key = (says) => discs.find((d) => d.says === says), [jump, fire] = [key('jump'), key('fire')], before = (await told()).point;
      const controls = page.locator('#controls'), dialog = page.locator('#settings');
      const clear = async (keys) => {
        const button = await controls.boundingBox(), { width, height } = page.viewportSize();
        assert.ok(button.y >= 0.16 * Math.min(width, height), 'Controls is below the time and score of the starters');
        assert.ok(keys.every((d) => d.x + d.r < button.x || d.y - d.r > button.y + button.height), 'Controls is clear of the keys');
      };
      await clear(discs);
      await controls.tap();
      await dialog.waitFor();
      await dialog.getByText('Done', { exact: true }).tap();
      await dialog.waitFor({ state: 'hidden' });
      await page.touchscreen.tap(jump.x, jump.y);
      await becomes((t) => t.taps === 1 && t.held === 0, 'a tap on a key');
      await touch('touchStart', [150, 250, 1]);
      await touch('touchMove', [210, 250, 1]);
      await becomes((t) => t.held === 32, 'the stick to the right');
      await touch('touchStart', [210, 250, 1], [jump.x, jump.y, 2]);
      await becomes((t) => t.held === 33 && t.taps === 2, 'and a key with it');
      const between = [(jump.x * fire.r + fire.x * jump.r) / (jump.r + fire.r), (jump.y * fire.r + fire.y * jump.r) / (jump.r + fire.r)];
      await touch('touchMove', [210, 250, 1], [...between, 2]);
      await becomes((t) => t.held === 35, 'between the first two it is both');
      await touch('touchMove', [210, 250, 1], [fire.x, fire.y, 2]);
      await becomes((t) => t.held === 34, 'slid to the other one');
      await touch('touchMove', [150, 170, 1], [fire.x, fire.y, 2]);
      await becomes((t) => (t.held & 6) === 6, 'the stick ahead');
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await becomes((t) => t.held === 0, 'the window lost its focus');
      await touch('touchMove', [150, 300, 1], [jump.x, jump.y, 2]);
      await still();
      assert.deepEqual([(await told()).held, (await told()).taps], [0, 2], 'and those fingers do nothing more');
      await touch('touchEnd');
      await still();
      assert.deepEqual((await told()).point, before, 'none of them aimed');
      assert.deepEqual((await told()).look, [0, 0], 'none of them turned the view');
      await touch('touchStart', [150, 250, 1]); await touch('touchMove', [90, 250, 1]);
      await becomes((t) => t.held === 16, 'the stick to the left');
      await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
      await becomes((t) => t.held === 0, 'the page was hidden');
      await touch('touchEnd');
      await touch('touchStart', [150, 250, 1]); await touch('touchMove', [90, 250, 1]);
      await becomes((t) => t.held === 16, 'held once more');
      await touch('touchCancel');
      await becomes((t) => t.held === 0, 'the system took it away');
      await touch('touchStart', [500, 60, 1]);
      if (mouse === 'look') {
        await touch('touchMove', [550, 40, 1]);
        await becomes((t) => Math.abs(t.look[0] - 0.3) < 0.001 && Math.abs(t.look[1] - 0.12) < 0.001 && t.held === 0, 'a finger beside them turns the view');
        assert.equal(await page.evaluate(() => !!document.pointerLockElement), false);
      } else {
        await becomes((t) => t.held === 2 && Math.abs(t.point[0] - (500 / 422 - 1)) < 0.001, 'a finger beside them is the arrow, as ever');
        await touch('touchEnd');
        // With .touch() beside .thumbs(), a finger beside the controls also aims while the other thumb plays.
        await touch('touchStart', [150, 250, 1]); await touch('touchMove', [210, 250, 1]);
        await becomes((t) => t.held === 32, 'stick held before the aiming finger');
        await touch('touchStart', [210, 250, 1], [500, 60, 2]);
        await becomes((t) => t.held === 34 && Math.abs(t.point[0] - (500 / 422 - 1)) < 0.001, 'aiming finger counts while stick is held');
        await touch('touchMove', [210, 250, 1], [600, 100, 2]);
        await becomes((t) => t.held === 34 && Math.abs(t.point[0] - (600 / 422 - 1)) < 0.001, 'aiming finger drags while stick stays held');
        await touch('touchStart', [210, 250, 1], [600, 100, 2], [450, 60, 3]);
        await still();
        assert.ok(Math.abs((await told()).point[0] - (600 / 422 - 1)) < 0.001, 'a second finger beside the controls is still passed over');
        await touch('touchEnd', [600, 100, 2], [450, 60, 3]);
        await becomes((t) => t.held === 32, 'aiming finger lifts while stick stays held');
        await touch('touchStart', [210, 250, 1], [500, 60, 4]);
        await becomes((t) => t.held === 34 && Math.abs(t.point[0] - (500 / 422 - 1)) < 0.001, 'another aiming finger counts while stick is held');
        await touch('touchEnd', [210, 250, 1]);
        await becomes((t) => t.held === 2, 'stick lifts while aiming finger stays held');
      }
      await touch('touchEnd');
      await touch('touchStart', [150, 250, 1]);
      await touch('touchMove', [210, 250, 1]);
      await becomes((t) => t.held === 32, 'stick held before opening Controls');
      await controls.evaluate((b) => b.click());
      await dialog.waitFor();
      const presses = (await told()).taps;
      await page.locator('canvas').dispatchEvent('pointerdown', { pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: jump.x, clientY: jump.y });
      // Keep the thumb down through the pause. Only the pause can have let the stick go.
      await dialog.getByText('Done', { exact: true }).evaluate((b) => b.click());
      await dialog.waitFor({ state: 'hidden' });
      await becomes((t) => t.held === 0 && t.taps === presses, 'Controls clears the stick and ignores taps while paused');
      await touch('touchEnd');
      if (mouse === 'look') {
        await page.setViewportSize({ width: 390, height: 844 });
        assert.ok(await until(async () => (await readDiscs()).every((d) => d.x + d.r <= 390)), 'the keys turn with the phone');
        await clear(await readDiscs());
      }
      await page.keyboard.press('KeyP');
      assert.ok(await until(async () => !(await page.locator('#thumbs').isVisible())), 'gone once keys play');
      await page.context().close();
    }
    // Each direction has a key of its own: no stick, and a finger on the left half aims.
    const page = await (await browser.newContext(phone)).newPage(), { begun, becomes } = hands(page), line = await page.context().newCDPSession(page);
    await page.route('**/game.js', async (r) => { const a = await r.fetch(), text = await a.text(); await r.fulfill({ response: a, body: text.replace('return a;', 'a.mouse = "point"; a.touch = true; a.thumbs = [5, 4, 2, 3]; return a;') }); });
    await page.goto(o.url);
    await begun();
    const discs = await page.locator('#thumbs > div').evaluateAll((all) => all.filter((e) => e.style.display !== 'none').map((e) => { const r = e.getBoundingClientRect(); return { says: e.textContent, x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
    assert.deepEqual(discs.map((d) => d.says), ['east', 'left', 'ahead', 'back']);
    await line.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 150, y: 250 }] });
    await becomes((t) => t.held === 2 && Math.abs(t.point[0] - (150 / 422 - 1)) < 0.001, 'a finger where the stick would be aims');
    await line.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await line.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: discs[1].x, y: discs[1].y }] });
    await becomes((t) => t.held === 16, 'and left is a key');
    await line.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.context().close();
  } finally { await browser.close(); await o.end(); g.end(); }
});

test('live controls: pad, look, rebinding, display, reset and tool isolation', async () => {
  const g = game(({ swap }) => {
    swap('game/game.blood', '"mouse": "none"', '"mouse": "look"');
    swap('game/web.blood', 'g.step(held)', 'g.step(held)\n    if _look_x > 0.01 && _look_y > 0.01 { g.x = 2.5 }');
  });
  const o = await start(g), browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1650, height: 962 } });
    await page.addInitScript(() => {
      window.pad = { mapping: 'standard', connected: true, axes: [0, 0, 0.1, 0], buttons: [] };
      Object.defineProperty(navigator, 'getGamepads', { value: () => [window.pad] });
    });
    const place = async () => Number(/place ([-.\d]+)/.exec(await wordsOf(page))?.[1]);
    const ready = async () => { await page.locator('#controls').waitFor(); assert.ok(await until(async () => await place() === 0)); };
    const wait = () => page.evaluate(async () => { for (let i = 0; i < 8; i++) await new Promise((go) => requestAnimationFrame(go)); });
    const dialog = page.locator('#settings'), open = () => page.locator('#controls').click(), escape = () => page.keyboard.press('Escape');
    await page.goto(o.url);
    await ready();
    await page.evaluate(() => { window.pad.buttons[15] = { pressed: true }; });
    assert.ok(await until(async () => await place() > 0));
    await page.evaluate(() => { window.pad.connected = false; dispatchEvent(new Event('gamepaddisconnected')); });
    await wait();
    const after = await place();
    await wait();
    assert.equal(await place(), after);
    await page.evaluate(() => { Object.assign(window.pad, { connected: true, buttons: [], axes: [0, 0, 1, -1] }); });
    assert.ok(await until(async () => await place() === 2.5));
    await page.reload();
    await ready();
    const pressPad = async (n) => {
      await page.evaluate((b) => { window.pad.buttons[b] = { pressed: true }; }, n);
      await wait();
      await page.evaluate(() => { window.pad.buttons = []; });
      await wait();
    };
    await pressPad(8);
    assert.ok(await dialog.isVisible());
    await pressPad(15);
    await pressPad(0);
    await pressPad(2);
    assert.equal(await dialog.getByRole('button', { name: /^right pad/ }).innerText(), 'West');
    await pressPad(1);
    await pressPad(2);
    assert.ok(await place() > 0);
    // East closes the panel, and in the game it restarts: the press that closes is no press in the game, the next one is.
    await pressPad(8);
    const there = await place();
    await pressPad(1);
    assert.ok(await dialog.isHidden());
    assert.equal(await place(), there);
    await pressPad(1);
    assert.equal(await place(), 0);
    await page.reload();
    await ready();
    const style = () => page.locator('#words .text').first().evaluate((el) => [parseFloat(el.style.fontSize), el.style.backgroundColor]);
    const normal = await style();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await dialog.waitFor();
    await dialog.getByRole('button', { name: /^right keys/ }).click();
    await escape();
    assert.ok(await dialog.isVisible());
    await dialog.getByRole('button', { name: /^right keys/ }).click();
    await page.keyboard.press('KeyI');
    await dialog.getByText('High contrast').click();
    await dialog.getByText(/^Text size/).click();
    await escape();
    await wait();
    const [size, backing] = await style();
    assert.ok(Math.abs(size / normal[0] - 1.25) < 0.001 && backing);
    await page.reload();
    await ready();
    await page.keyboard.press('ArrowRight');
    await wait();
    assert.equal(await place(), 0);
    await page.keyboard.press('KeyI');
    assert.ok(await until(async () => await place() > 0));
    await open();
    await dialog.getByText('Reset defaults').click();
    await escape();
    await page.reload();
    await ready();
    assert.deepEqual(await style(), normal);
    await page.keyboard.press('ArrowRight');
    assert.ok(await until(async () => await place() > 0));
    await page.goto(o.url + '?tool');
    assert.ok(await page.evaluate(async () => (await window.orc).ok && !document.querySelector('#controls')));
  } finally { await browser.close(); await o.end(); g.end(); }
});

const CALM = '@export("orc_calm")\npub fn c_calm(h: u64, on: u32) {\n    let g = std.hot.box_take<Game>(h)\n    g.calm = on\n    g.told += 1\n    std.hot.box_put(h, move g)\n}\n@export("orc_words")';
test('live controls: the game hears of reduced motion, first from the system and then from the player', async () => {
  const g = game(({ swap }) => { swap('game/web.blood', '@export("orc_words")', CALM); swap('game/web.blood', 'place ${g.x}', 'calm ${g.calm} told ${g.told}'); swap('game/game.blood', '    pub got: u32 = 0\n', '    pub got: u32 = 0\n    pub calm: u32 = 0\n    pub told: u32 = 0\n'); });
  const plain = game(), browser = await launch(), [o, p] = [await start(g), await start(plain)];
  try {
    const page = await browser.newPage({ viewport: { width: 1650, height: 962 }, reducedMotion: 'reduce' });
    const told = async (...want) => assert.ok(await until(async () => (await wordsOf(page)).includes(`calm ${want[0]} told ${want[1]}`), 10000), `${want} and not ${await wordsOf(page)}`);
    const button = page.getByRole('button', { name: 'Reduce motion' }), open = () => page.locator('#controls').click(), escape = () => page.keyboard.press('Escape');
    await page.goto(o.url);
    await comesUp(page, () => wordsOf(page));
    await told(1, 1);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await told(0, 2);
    // Another choice is none about motion: the system still counts.
    await open();
    assert.equal(await button.getAttribute('aria-pressed'), 'false');
    await page.getByText(/^Text size/).click();
    await escape();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await told(1, 3);
    await open();
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'), 'false');
    await escape();
    await told(0, 4);
    await page.reload();
    await comesUp(page, () => wordsOf(page));
    await told(0, 0);
    await open();
    await page.getByText('Reset defaults').click();
    await escape();
    await told(1, 1);
    await page.goto(`${o.url}?tool`);
    assert.match(await page.evaluate(async () => { const orc = await window.orc; await orc.draw(); return document.querySelector('#words').innerText; }), /calm 0 told 0/);
    await page.goto(p.url);
    await open();
    assert.equal(await button.count(), 0, 'no button for a game that can\'t be told');
    // The browser tells of the system's change in its own time: the button doesn't wait for that when the game knows already.
    const late = await browser.newPage({ viewport: { width: 1650, height: 962 }, reducedMotion: 'reduce' });
    await late.addInitScript(() => { MediaQueryList.prototype.addEventListener = () => {}; });
    await late.goto(o.url);
    const knows = (n) => until(async () => (await wordsOf(late)).includes(`calm ${n} `), 10000);
    await comesUp(late, () => wordsOf(late));
    assert.ok(await knows(1), await wordsOf(late));
    await late.emulateMedia({ reducedMotion: 'no-preference' });
    assert.ok(await knows(0), await wordsOf(late));
    assert.equal(await late.locator('button[aria-pressed]', { hasText: 'Reduce motion' }).getAttribute('aria-pressed'), 'false');
  } finally { await browser.close(); await o.end(); await p.end(); g.end(); plain.end(); }
});

test('live controls: mute is remembered until M belongs to an action', async () => {
  const g = game(({ swap, write }) => {
    swap('game/web.blood', 'priv fn copy_out', 'fn copy_out');
    write('game/sounds.blood', String.raw`namespace game
@export("orc_sounds")
pub fn c_sounds(mut out: [u8]) -> u32 { copy_out(mut out, r#"[{"name":"hit","loops":false,"vary":0}]"#) }
@export("orc_sound")
pub fn c_sound(_i: u32, mut out: [f32]) -> u32 {
    if out.len() > 0 { out[0] = 0.0 }
    1
}
@export("orc_heard")
pub fn c_heard(_h: u64, mut out: [u8]) -> u32 { copy_out(mut out, "play hit 1 1\n") }
`);
  });
  const o = await start(g), browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1650, height: 962 } });
    const ready = () => page.waitForFunction(() => window.orcSound?.stats().requested > 0);
    const mute = () => page.evaluate(() => localStorage.getItem('orc sound'));
    await page.goto(o.url);
    await ready();
    await page.keyboard.press('KeyM');
    assert.equal(await mute(), 'off');
    // the sign goes away again after 1.5 s, and a slow computer may look later than that: so the page itself writes down what could be seen of it
    await page.addInitScript(() => {
      window.signs = [];
      new MutationObserver(() => { const sign = document.querySelector('#sound'); if (sign?.checkVisibility() && sign.innerText && signs.at(-1) !== sign.innerText) signs.push(sign.innerText); }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
    });
    await page.reload();
    await ready();
    await page.waitForFunction(() => signs.length);
    assert.match(await page.evaluate(() => signs[0]), /Sound off/);
    await page.locator('#controls').click();
    await page.getByRole('button', { name: /^right keys/ }).click();
    await page.keyboard.press('KeyM');
    await page.keyboard.press('Escape');
    await page.keyboard.press('KeyM');
    assert.ok(await until(async () => /place 0\.[1-9]|place 0\.0[1-9]/.test(await wordsOf(page))));
    assert.equal(await mute(), 'off', 'using M to play leaves the mute preference alone');
    await page.locator('#controls').click();
    await page.getByText('Reset defaults').click();
    await page.keyboard.press('Escape');
    await page.keyboard.press('KeyM');
    assert.equal(await mute(), 'on');
  } finally { await browser.close(); await o.end(); g.end(); }
});

// What the kit's example draws into on low, in bytes, in a window of 640 x 360. Low is where a page goes when the card's memory ran out, by itself or by the link: whoever makes this more takes
// the way back from somebody. It was the same before low drew its depth first. Less is welcome: then write the new number.
const LOW_SCREENS = 12697736;
test('low needs no more memory for its pictures than it did, by hand, by the page itself and by the link', async () => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-low-')), at = kitGame(top, 'low'), g = { at, file: (n) => path.join(at, n) }, browser = await launch();
  let o;
  try {
    o = await start(g);
    const open = async (query, failures) => {
      const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
      await page.addInitScript((times) => {
        const pop = GPUDevice.prototype.popErrorScope, end = GPUDevice.prototype.destroy;
        let left = location.search.includes('level=low') ? 0 : times;
        window.ended = 0;
        GPUDevice.prototype.popErrorScope = async function () { const error = await pop.call(this); return left-- > 0 ? new GPUOutOfMemoryError('out of space') : error; };
        GPUDevice.prototype.destroy = function () { window.ended += 1; return end.call(this); };
      }, failures);
      await page.goto(o.url + query);
      return page;
    };
    const taken = async (page) => {
      assert.ok(await until(() => page.evaluate(() => !document.querySelector('#loading') && !!window.orcStats)), await page.locator('body').innerText());
      return page.evaluate(() => ({ screens: window.orcStats().memory.screenBytes, size: `${document.querySelector('canvas').width} x ${document.querySelector('canvas').height}`, ended: window.ended, stopped: !document.querySelector('#stop').hidden }));
    };
    const good = { screens: LOW_SCREENS, size: '640 x 360', ended: 0, stopped: false };
    const hand = await open('?level=low', 0);
    assert.deepEqual(await taken(hand), good, 'low by hand');
    await hand.close();
    // the card of each try has to be given back before the next one begins
    const own = await open('', 2);
    assert.deepEqual(await taken(own), { ...good, ended: 2 }, 'the page\'s own third try');
    await own.close();
    const asked = await open('?level=medium', 2), link = asked.locator('#stop a', { hasText: 'Open in lower quality' });
    await link.waitFor({ timeout: 60000 });
    await link.click();
    await asked.waitForURL(/level=low/);
    assert.deepEqual(await taken(asked), good, 'low by the link');
  } finally { await browser.close(); await o?.end(); throwAway(top); }
});

test('only an unrequested level may fall back, once, before the first step', async () => {
  const g = game(({ swap }) => {
    swap('game/game.blood', '    pub steps: u32 = 0', '    pub steps: u32 = 0\n    pub level: u32 = 0');
    swap('game/web.blood', 'std.hot.box_new(Game.new())', 'let g = Game.new() ; g.level = _level ; std.hot.box_new(move g)');
    swap('game/web.blood', 'place ${g.x}', 'level ${g.level} steps ${g.steps}');
  }), browser = await launch(), o = await start(g);
  try {
    for (const [query, failures, count, level] of [['', 1, 2, 1], ['', 2, 3, 0], ['', 3, 3, null], ['?level=medium', 2, 2, null], ['?level=high', 2, 2, null], ['?level=low', 2, 2, null], ['', 0, 1, 1]]) {
      const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
      await page.addInitScript((times) => {
        window.starts = 0;
        const pop = GPUDevice.prototype.popErrorScope;
        GPUDevice.prototype.popErrorScope = async function () {
          const error = await pop.call(this);
          window.card = this;
          return ++window.starts <= times ? new GPUOutOfMemoryError('out of space') : error;
        };
      }, failures);
      await page.goto(o.url + query);
      if (level === null) {
        assert.ok(await until(() => page.locator('#stop').isVisible()));
        assert.match(await page.locator('#stop').innerText(), /memory/i);
      } else {
        const words = new RegExp('level ' + level + ' steps [1-9]');
        assert.ok(await until(async () => words.test(await page.locator('#words').innerText())));
        if (!failures) {
          await page.evaluate(() => window.card.dispatchEvent(new GPUUncapturedErrorEvent('uncapturederror', { error: new GPUOutOfMemoryError('out of space') })));
          assert.ok(await until(() => page.locator('#stop').isVisible()));
        }
      }
      assert.equal(await page.evaluate(() => window.starts), count);
      await page.close();
    }
  } finally { await browser.close(); await o.end(); g.end(); }
});

// A game on cards that fail in some `ways`, without a level in the address and with each of the three.
const roomless = async (ways) => {
  const g = game(({ swap }) => {
    swap('game/game.blood', '    pub steps: u32 = 0', '    pub steps: u32 = 0\n    pub level: u32 = 0');
    swap('game/web.blood', 'std.hot.box_new(Game.new())', 'let g = Game.new() ; g.level = _level ; std.hot.box_new(move g)');
    swap('game/web.blood', 'place ${g.x}', 'level ${g.level} steps ${g.steps}');
  }), browser = await launch(), o = await start(g);
  // Four ways in which a card says so: with the first picture, by itself, by itself for a pipeline, and by going away.
  const one = async (query, level, way) => {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
    try {
      await page.addInitScript((way) => {
        const D = GPUDevice.prototype, A = GPUAdapter.prototype, ask = A.requestDevice, pop = D.popErrorScope;
        let card = 0, lose = null, done = false;
        Object.assign(window, { made: [], notices: 0 });
        A.requestDevice = async function (...a) {
          const d = await ask.apply(this, a);
          card += 1;
          if (way === 'goes' || way === 'seen' || (way === 'twice' && card === 2)) Object.defineProperty(d, 'lost', { value: new Promise((gone) => { lose = () => gone({ reason: 'unknown', message: 'gone' }); }) });
          if (way === 'twice' && card === 2) lose();
          return d;
        };
        const fails = { itself: (d) => d.dispatchEvent(new GPUUncapturedErrorEvent('uncapturederror', { error: new GPUOutOfMemoryError('out of space') })), pipeline: (d) => d.dispatchEvent(new GPUUncapturedErrorEvent('uncapturederror', { error: new GPUInternalError('no pipeline') })), goes: () => lose() };
        for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) {
          const own = D[name];
          D[name] = function (spec) { window.made.push(`${name} ${card}`); if (!done && fails[way]) { done = true; setTimeout(() => fails[way](this)); } return own.call(this, spec); };
        }
        D.popErrorScope = async function () { const first = card === 1, error = await pop.call(this); return (way === 'picture' || way === 'twice') && first ? new GPUOutOfMemoryError('out of space') : error; };
        addEventListener('DOMContentLoaded', () => new MutationObserver(() => { if (document.querySelector('#again')) window.notices += 1; }).observe(document.body, { childList: true, subtree: true }));
        // Nobody looks after the first picture, so no step comes, and the card goes: the curtain is gone by then and has to be there again until the second picture.
        if (way !== 'seen') return;
        const mark = performance.mark, frame = requestAnimationFrame, covers = () => !!document.querySelector('#loading');
        let pictures = 0;
        window.covers = [];
        window.requestAnimationFrame = function (f) { return pictures === 1 ? 0 : frame.call(window, f); };
        performance.mark = function (name, ...a) { if (name === 'orc-first-picture') { pictures += 1; window.covers.push(covers()); if (pictures === 1) setTimeout(() => { window.covers.push(covers()); lose(); }, 50); } return mark.call(this, name, ...a); };
      }, way);
      await page.goto(o.url + query);
      const words = new RegExp(`level ${level} steps [1-9]`), what = `${query || 'no level'}, ${way}`;
      assert.ok(await until(async () => words.test(await page.locator('#words').innerText())), `${what}: ${await page.locator('#stop').innerText()}`);
      const seen = await page.evaluate(() => ({ made: [...new Set(window.made)], notices: window.notices, begun: performance.getEntriesByName('orc-first-picture').length, covers: window.covers, fell: performance.getEntriesByName('orc-fell').length, stopped: !document.querySelector('#stop').hidden }));
      const late = way === 'seen';
      assert.ok(late ? seen.notices > 0 : !seen.notices, `${what}: ${seen.notices} notices`);
      assert.deepEqual(seen, { made: ['createRenderPipelineAsync 1', `createRenderPipeline ${way === 'twice' ? 3 : 2}`], notices: seen.notices, begun: late ? 2 : 1, covers: late ? [true, false, true] : undefined, fell: 0, stopped: false }, what);
    } finally { await page.close(); }
  };
  try {
    for (const way of ways) await Promise.all([['', 1], ['?level=low', 0], ['?level=medium', 1], ['?level=high', 2]].map(([query, level]) => one(query, level, way)));
  } finally { await browser.close(); await o.end(); g.end(); }
};
test('a card without room for pipelines side by side gets them one after the other, at the same level, and the game begins once', () => roomless(['picture', 'itself', 'pipeline', 'goes']));
test('a card that goes between the first picture and the first step: the curtain comes back until the game has begun anew', () => roomless(['seen']));
test('a card without room for pipelines side by side whose next card goes while the game begins again gets one more', () => roomless(['twice']));

test('on low a card without room for the store of old surfaces gets a smaller one before the page gives up', async () => {
  const g = game(({ swap }) => {
    swap('game/game.blood', '    pub steps: u32 = 0', '    pub steps: u32 = 0\n    pub level: u32 = 0');
    swap('game/game.blood', 'r#"{"name"', 'r#"{"store": true, "name"');
    swap('game/web.blood', 'std.hot.box_new(Game.new())', 'let g = Game.new() ; g.level = _level ; std.hot.box_new(move g)');
    swap('game/web.blood', 'place ${g.x}', 'level ${g.level} steps ${g.steps}');
  }), browser = await launch(), o = await start(g);
  try {
    for (const [query, failures, count, level] of [['', 2, 3, 0], ['', 3, 4, 4], ['', 99, 4, null], ['?level=medium', 99, 2, null], ['?level=low', 1, 2, 0], ['?level=low', 2, 3, 4], ['?level=low', 99, 3, null], ['?level=high', 99, 2, null], ['', 0, 1, 1]]) {
      const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
      await page.addInitScript((times) => {
        window.starts = 0;
        const pop = GPUDevice.prototype.popErrorScope;
        GPUDevice.prototype.popErrorScope = async function () {
          const error = await pop.call(this);
          window.card = this;
          return ++window.starts <= times ? new GPUOutOfMemoryError('out of space') : error;
        };
      }, failures);
      await page.goto(o.url + query);
      if (level === null) {
        assert.ok(await until(() => page.locator('#stop').isVisible()));
        assert.match(await page.locator('#stop').innerText(), /memory/i);
      } else {
        const words = new RegExp('level ' + level + ' steps [1-9]');
        assert.ok(await until(async () => words.test(await page.locator('#words').innerText())));
        if (!failures) {
          await page.evaluate(() => window.card.dispatchEvent(new GPUUncapturedErrorEvent('uncapturederror', { error: new GPUOutOfMemoryError('out of space') })));
          assert.ok(await until(() => page.locator('#stop').isVisible()));
        }
      }
      assert.equal(await page.evaluate(() => window.starts), count);
      await page.close();
    }
  } finally { await browser.close(); await o.end(); g.end(); }
});
