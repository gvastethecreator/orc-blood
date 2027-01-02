// orc publish: what is in the folder, what keeps a game from being published, and what a first visit finds.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import zlib from 'node:zlib';
import { launch } from '../lib/browser.mjs';
import { NOBODY } from '../lib/new.mjs';
import { privacy, tooLarge } from '../lib/publish.mjs';
import { wav } from '../lib/sound.mjs';
import { folderOf } from '../lib/tools.mjs';
import { visit } from '../lib/visit.mjs';
import { RATE } from '../web/sound.js';
import { game, narrow, says } from './kit.mjs';
import { WINDOWS, below, link } from './windows.mjs';

const files = (g) => fs.readdirSync(g.file('publish'), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => below(g.file('publish'), path.join(e.parentPath, e.name))).sort();

test('a game without a fault: the folder, its licences, and what others put there stays', async () => {
  const g = game(({ write, swap }) => { swap('game/game.blood', '"Test square"', '"Test <square> & more"'); write('CREDITS.md', 'Made by <nobody> & friends, me@example.com.'); write('assets/extra.txt', 'x'); });
  try {
    fs.mkdirSync(g.file('elsewhere/deep'), { recursive: true });
    fs.writeFileSync(g.file('elsewhere/deep/secret.txt'), 'secret');
    link(g.file('elsewhere'), g.file('assets/linked'));      // what is behind a link never goes along
    const { code, json } = await g.orc('publish', '--json');
    assert.equal(code, 0, JSON.stringify(json.problems));
    const web = fs.readdirSync(path.join(import.meta.dirname, '../web')).filter((f) => f !== 'unseen.js');      // that one is for the tools
    assert.deepEqual(files(g), [...web, 'game.wasm', 'licences.html', 'assets/colours.txt', 'assets/extra.txt'].sort());
    const page = g.read('publish/index.html').toString(), licences = g.read('publish/licences.html').toString();
    assert.match(page, /<title>Test &lt;square&gt; &amp; more<\/title>/);
    const sizes = JSON.parse(/id="orc-files">(.*?)<\/script>/.exec(page)[1]);
    assert.deepEqual(sizes, Object.fromEntries(['game.wasm', 'assets/colours.txt', 'assets/extra.txt'].map((f) => [f, g.read(`publish/${f}`).length])));
    assert.match(page, /rel="license" href="licences\.html"/);
    for (const what of [/Made by &lt;nobody&gt; &amp; friends/, /The engine, ORC BLOOD/, /Apache License/, /Blood 0\.0\.23/, /Unicode/]) assert.match(licences, what);
    // The guard's list and the texts name the same addresses: no more, and none is missing.
    const mails = (t) => [...new Set(t.match(/[\p{L}\p{N}._%+-]+@(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}/gu))].filter((m) => !/@(users\.noreply\.github|example)\.com$/.test(m)).sort();
    assert.deepEqual(mails(licences), JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../../tools/files.json'), 'utf8'))['publish/licences.html'].addresses);
    const shown = licences.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&');
    assert.ok(shown.includes(fs.readFileSync(path.join(folderOf('blood'), 'THIRD-PARTY-NOTICES.md'), 'utf8').trim()), 'the notices are word for word');
    assert.ok(json.unchecked.some((u) => /your web host/.test(u)));
    assert.ok(json.firstVisit.files.includes('game.wasm') && !json.firstVisit.files.includes('licences.html'));

    fs.writeFileSync(g.file('publish/CNAME'), 'example.com');
    assert.ok(!(json.hints ?? []).some((h) => h.where === 'CREDITS.md'));
    fs.writeFileSync(g.file('CREDITS.md'), NOBODY);
    fs.rmSync(g.file('assets/extra.txt'));
    const again = await g.orc('publish', '--json');
    assert.equal(again.code, 0, JSON.stringify(again.json.problems));
    assert.deepEqual(again.json.leftAlone, ['CNAME']);
    assert.ok(says({ problems: again.json.hints }, /CREDITS\.md/, /doesn't say yet who made/));
    assert.ok(!files(g).includes('assets/extra.txt'), 'what the game has no more is gone');
    assert.ok(files(g).includes('CNAME'));

    // A fault later: the good one stays as it is.
    const before = g.read('publish/game.wasm');
    fs.writeFileSync(g.file('game/more.blood'), 'namespace game\npub fn more() -> u32 { missing }\n');
    const bad = await g.orc('publish', '--json');
    assert.equal(bad.code, 1);
    assert.ok(says(bad.json, /more\.blood/, /missing/));
    assert.ok(before.equals(g.read('publish/game.wasm')));
  } finally { g.end(); }
});

test('not published: a folder of somebody\'s computer in it, a game that stops when played, and a place that holds something else', async () => {
  const [secret, stops, taken] = [
    game(({ write }) => write('assets/model.txt', `made in ${path.posix.join('/', 'home', 'somebody', 'secret')}/file`)),
    // Without its unit test, which would find it before.
    game(({ swap, remove }) => { swap('game/game.blood', 'if held & RIGHT != 0 { g.x += 0.0625 }', 'if held & RIGHT != 0 { g.over = g.wants[9].len().to_u32() }'); remove('game/game_tests.blood'); }),
    game(({ write }) => write('site/diary.txt', 'mine')),
  ];
  try {
    const [a, b, c] = await Promise.all([secret.orc('publish', '--json'), stops.orc('publish', '--json'), taken.orc('publish', '--out', 'site', '--json')]);
    assert.equal(a.code, 1);
    assert.ok(says(a.json, /^assets\/model\.txt$/, /somebody's computer/));
    assert.ok(!JSON.stringify(a.json).includes('secret'), 'and it doesn\'t repeat it');
    assert.equal(b.code, 1);
    assert.ok(says(b.json, /the page/, /stops while somebody plays.*index past the end/), JSON.stringify(b.json.problems));
    assert.equal(c.code, 2);
    assert.match(c.json.problems[0].what, /holds something else/);
    for (const g of [secret, stops]) assert.ok(!fs.existsSync(g.file('publish')));
    assert.deepEqual(fs.readdirSync(taken.file('site')), ['diary.txt']);
  } finally { for (const g of [secret, stops, taken]) g.end(); }
});

test('--out never writes into the game itself, through a link, or over something else', async () => {
  const g = game(({ write }) => write('elsewhere/x', 'x'));
  try {
    link(g.file('elsewhere'), g.file('link'));
    fs.mkdirSync(g.file('empty'));
    for (const [to, what] of [['.orc/publish', /part of the game/], ['plays', /part of the game/], ['assets/site', /part of the game/], ['Game', /part of the game/], ['.', /own folder/], ['..', /own folder/], ['link', /is a link/], ['elsewhere', /holds something else/]]) {
      const { code, json } = await g.orc('publish', '--out', to, '--json');
      assert.equal(code, 2, to);
      assert.match(json.problems[0].what, what, to);
    }
    assert.deepEqual(fs.readdirSync(g.file('elsewhere')), ['x']);
  } finally { g.end(); }
});

test('private things: folders, keys, and words packed into a picture, each by its place and never repeated', async () => {
  const chunk = (kind, data) => { const b = Buffer.alloc(data.length + 12); b.writeUInt32BE(data.length, 0); b.write(kind, 4, 'latin1'); data.copy(b, 8); return b; }, folder = (...p) => path.posix.join('/', ...p, 'model.blend');
  const g = game(() => {});
  try {
    const put = (f, b) => fs.writeFileSync(g.file(`assets/${f}`), b);
    fs.writeFileSync(g.file('CREDITS.md'), '- assets/words.png: Jo Doe, CC0\n');
    put('low.txt', folder('users', 'alice', 'work'));
    put('umlaut.txt', folder('users', 'Ünal'));
    put('kana.txt', `C:${folder('Users', '花子').replaceAll('/', '\\')}`);
    put('kana.bin', Buffer.from(folder('home', '花子'), 'utf16le'));
    put('wide.bin', Buffer.from(folder('home', 'alice'), 'utf16le'));
    put('key.txt', `-----BEGIN ${'PRIVATE KEY'}-----`);
    put('token.txt', `gh${'p_'}${'a1B2'.repeat(9)}`);
    put('mail.txt', 'alice@example.com');
    put('words.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('zTXt', Buffer.concat([Buffer.from('from\0\0'), zlib.deflateSync(Buffer.from(folder('home', 'alice')))])), chunk('IEND', Buffer.alloc(0))]));
    const { code, json } = await g.orc('publish', '--json');
    assert.equal(code, 1);
    assert.deepEqual(json.problems.map((p) => p.where).sort(), ['assets/kana.bin', 'assets/kana.txt', 'assets/key.txt', 'assets/low.txt', 'assets/token.txt', 'assets/umlaut.txt', 'assets/wide.bin', 'assets/words.png']);
    assert.ok(json.hints.some((h) => h.where === 'assets/mail.txt'));
    assert.ok(!/alice|Ünal|花子|a1B2/.test(JSON.stringify(json)));
  } finally { g.end(); }
});

test('the game and its models go packed, and what is private in them is found all the same', async () => {
  const model = (words) => Buffer.concat([Buffer.from(words), Buffer.alloc(4000, 'the same again ')]), wide = Buffer.from(path.posix.join('/', 'home', 'alice', 'model.blend'), 'utf16le');
  const [fine, told] = [model('fine'), model(wide)].map((b) => game(({ write }) => { write('assets/thing.glb', b); write('CREDITS.md', '- assets/thing.glb: Jo Doe, CC0\n'); }));
  try {
    const [a, b] = await Promise.all([fine.orc('publish', '--json'), told.orc('publish', '--json')]);
    assert.equal(a.code, 0, JSON.stringify(a.json.problems));
    const sent = fine.read('publish/assets/thing.glb'), wasm = fine.read('publish/game.wasm');
    assert.ok(sent.length < 400 && zlib.gunzipSync(sent).equals(model('fine')));
    assert.equal(zlib.gunzipSync(wasm).toString('latin1', 0, 4), '\0asm');
    assert.ok(a.json.firstVisit.files.includes('game.wasm'), 'and the page began the game with it');
    assert.equal(b.code, 1);
    assert.deepEqual(b.json.problems.map((p) => p.where), ['assets/thing.glb']);
  } finally { fine.end(); told.end(); }
});

test('what is packed and can\'t be opened, or not all of it, is never passed over', () => {
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-packed-')), told = path.posix.join('/', 'home', 'alice', 'model.blend'), pack = (b, times = 1) => (times ? pack(zlib.gzipSync(b), times - 1) : b);
  const said = (b, most) => { fs.writeFileSync(path.join(at, 'thing.glb'), b); return privacy(at, most).problems.map((p) => p.what); };
  try {
    assert.deepEqual(said(pack('fine'.repeat(500))), []);
    assert.match(said(pack(told)).join(), /the name of a folder/);
    assert.match(said(pack(told, 3)).join(), /the name of a folder/);
    assert.match(said(pack(told.padEnd(3000)), 2000).join(), /can't look into all of it/, 'more than fits');
    assert.match(said(pack(told).subarray(0, -9)).join(), /can't look into all of it/, 'broken off');
    assert.match(said(pack(told, 9)).join(), /can't look into all of it/, 'packed again and again');
    assert.deepEqual(said(Buffer.from([0x1f, 0x8b, 0, 1, 2])), [], 'it only begins like something packed');
  } finally { fs.rmSync(at, { recursive: true }); }
});

test('the page unpacks a model, also in a browser that hands an answer over in one go, and in one file', async () => {
  const big = Buffer.alloc(4000, 'the same again ');
  const g = game(({ write, swap, remove }) => {
    remove('assets/colours.txt'); write('assets/colours.glb', big); write('CREDITS.md', '- assets/colours.glb: Jo Doe, CC0\n');
    swap('game/game.blood', '"colours.txt"', '"colours.glb"'); swap('game/web.blood', '{ g.got += 1 }', '{ g.got = bytes.len().to_u32() }'); swap('game/web.blood', 'place ${g.x}', 'got ${g.got}');
  });
  let server = null, browser = null;
  try {
    const both = [await g.orc('publish', '--json'), await g.orc('publish', '--one-file', '--json')];
    assert.deepEqual(both.map((r) => r.code), [0, 0], JSON.stringify(both.map((r) => r.json.problems)));
    assert.ok(g.read('publish/assets/colours.glb').length < 400);
    // In one file each thing is packed once, and the page is told so.
    assert.deepEqual([...g.read('publish.html').toString().matchAll(/data-file="([^"]+)" data-packed>/g)].map((m) => m[1]).sort(), ['assets/colours.glb', 'game.wasm']);
    server = http.createServer((ask, answer) => { const f = new URL(ask.url, 'http://x').pathname.slice(1); answer.writeHead(200, { 'content-type': /js$/.test(f) ? 'text/javascript' : /html$/.test(f) ? 'text/html' : 'application/octet-stream' }); answer.end(g.read(f)); });
    await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
    browser = await launch();
    for (const [where, whole] of [['publish/index.html', false], ['publish/index.html', true], ['publish.html', false]]) {
      const view = await browser.newPage({ viewport: { width: 400, height: 260 } });
      if (whole) await view.addInitScript(() => { Object.defineProperty(Response.prototype, 'body', { get: () => null }); });
      await view.goto(`http://127.0.0.1:${server.address().port}/${where}`);
      await view.waitForFunction(() => /got \d{2}/.test(document.querySelector('#words').textContent) || !document.querySelector('#stop').hidden, null, { timeout: 60000 });
      assert.deepEqual(await view.evaluate(() => [document.querySelector('#stop').hidden ? '' : document.querySelector('#stop').innerText, /got \d+/.exec(document.querySelector('#words').textContent)?.[0]]), ['', `got ${big.length}`], `${where}${whole ? ', in one go' : ''}`);
      await view.close();
    }
  } finally { await browser?.close(); server?.close(); server?.closeAllConnections(); g.end(); }
});

test('a shader that breaks only while somebody plays keeps a game from being published', async () => {
  const g = game(({ swap }) => swap('game/game.blood', 'if held & SMUDGE != 0 { g.smudge = true }', 'if held & (SMUDGE | RIGHT) != 0 && g.steps > 1 && !g.peeks { g.smudge = true; g.peeks = true }'));
  try {
    const { code, json } = await g.orc('publish', '--json');
    assert.equal(code, 1);
    assert.ok(says(json, /the page/, /colour_of_nothing/), JSON.stringify(json.problems));
  } finally { g.end(); }
});

test('a first visit finds other places, addresses from the top, missing files and a page that shows nothing', async () => {
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-visit-'));
  const page = (script) => fs.writeFileSync(path.join(at, 'index.html'), `<!doctype html><canvas width="640" height="360"></canvas><div id="words"></div><div id="stop" hidden></div><script>const g = document.querySelector('canvas').getContext('2d'); const draw = () => { g.fillStyle = 'red'; g.fillRect(0, 0, 99, 99); }; ${script}</script>`);
  try {
    page('draw();');
    assert.deepEqual((await visit(at)).problems, []);
    page('fetch("https://example.com/x").catch(() => {}); draw();');
    assert.match((await visit(at)).problems[0].what, /asks another place: example\.com/);
    page('fetch("/top.txt"); fetch("gone.txt"); setTimeout(draw, 500);');
    assert.deepEqual((await visit(at)).problems.map((p) => p.where).sort(), ['/top.txt', 'gone.txt']);
    // A page in the middle of being loaded anew: for a moment it has neither a place for words nor a picture, and that is no fault.
    fs.writeFileSync(path.join(at, 'index.html'), `<!doctype html><body><script>setTimeout(() => { document.body.innerHTML = '<canvas width="640" height="360"></canvas><div id="words"></div><div id="stop" hidden></div>'; const g = document.querySelector('canvas').getContext('2d'); g.fillStyle = 'red'; g.fillRect(0, 0, 99, 99); }, 1200);</script>`);
    assert.deepEqual((await visit(at)).problems, []);
  } finally { fs.rmSync(at, { recursive: true }); }
});

// Windows allows no " in a name.
const ODD = WINDOWS ? 'a \'b\' & c.png' : 'a "b" & c.png';
test('--one-file: the whole game in one page, by a double click and inside somebody else\'s page that can\'t hold the mouse', async () => {
  const g = game(({ write, swap }) => {
    swap('game/game.blood', '"mouse": "none"', '"mouse": "look"');
    swap('game/web.blood', '_look_x: f32', 'look_x: f32'); swap('game/web.blood', 'g.step(held)', 'g.step(held)\n    if look_x > 0.0 { g.x += 0.5 }');
    swap('game/game.blood', '"Test square"', '"Test </script> <!-- square"');
    swap('game/game.blood', '"keys": []}]}', '"keys": []}], "font": "own.ttf"}'); write('assets/own.ttf', narrow());
    write('CREDITS.md', `Made by <nobody> & friends.\n- assets/${ODD}: Jo Doe, CC0\n- assets/own.ttf: Jo Doe, OFL\n`); write(`assets/${ODD}`, 'x');
  });
  let server = null, browser = null;
  try {
    const [r, wrong] = await Promise.all([g.orc('publish', '--one-file', '--json'), g.orc('publish', '--one-file', '--out', 'site', '--json')]);
    assert.equal(r.code, 0, JSON.stringify(r.json.problems)); assert.deepEqual([r.json.file, fs.existsSync(g.file('publish'))], ['publish.html', false]);
    assert.equal(wrong.code, 2); assert.match(wrong.json.problems[0].what, /no name for a page/);
    const page = g.read('publish.html').toString();
    assert.equal(r.json.bytes, Buffer.byteLength(page));
    // Nothing is asked for beside it, and everybody whose work is in it stands in it in plain words.
    assert.ok(!/(?:src|href)="(?!#|data:)[^"]*"/.test(page.replace(/<section[\s\S]*?<\/section>/, '')), 'nothing beside it');
    for (const what of [/Made by &lt;nobody&gt; &amp; friends/, /The engine, ORC BLOOD/, /Apache License/, /Blood 0\.0\.23/, /Unicode/, /<link rel="license" href="#licences">/]) assert.match(page, what);
    fs.appendFileSync(g.file('mine.html'), 'my own page');
    const [again, mine] = [await g.orc('publish', '--one-file', '--json'), await g.orc('publish', '--one-file', '--out', 'mine.html', '--json')];
    assert.equal(again.code, 0, 'its own page is written anew'); assert.equal(mine.code, 2); assert.match(mine.json.problems[0].what, /isn't a page that orc/); assert.equal(g.read('mine.html').toString(), 'my own page');

    server = http.createServer((ask, answer) => { answer.writeHead(200, { 'content-type': 'text/html' }); answer.end(ask.url === '/game' ? page : '<!doctype html><body style="margin:0"><iframe sandbox="allow-scripts" src="/game" style="border:0;width:400px;height:200px"></iframe>'); });
    await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
    browser = await launch();
    const view = await browser.newPage({ viewport: { width: 400, height: 260 } }), asked = [], faults = [];
    view.on('request', (q) => { if (!/^(?:data|blob):/.test(q.url())) asked.push(new URL(q.url()).pathname); }); view.on('pageerror', (e) => faults.push(e.message));
    await view.goto(`http://127.0.0.1:${server.address().port}/`);
    const inner = view.frames().find((f) => f.url().endsWith('/game')), shot = () => view.screenshot(), wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
    await inner.waitForFunction(() => !document.querySelector('#loading') || !document.querySelector('#stop').hidden, null, { timeout: 60000 });
    assert.equal(await inner.evaluate(() => document.querySelector('#stop').hidden ? '' : document.querySelector('#stop').innerText), '');
    assert.ok(await inner.evaluate(() => [...document.fonts].some((f) => f.family === 'Own' && f.status === 'loaded')), 'its own letters come out of the page too');
    await view.mouse.move(100, 100); await view.mouse.move(140, 100); await wait(300);
    const before = await shot(); await view.mouse.move(180, 100); await wait(300);
    assert.ok(before.equals(await shot()), 'before the first click the mouse turns nothing');
    await view.mouse.click(180, 100); await wait(500); await view.mouse.move(200, 100); await wait(500);
    assert.ok(!before.equals(await shot()), 'after it, moving over the picture turns the view, though the mouse can\'t be held');
    const there = await shot(); await view.mouse.move(200, 230); await wait(100); await view.mouse.move(380, 230); await wait(100); await view.mouse.move(380, 100); await wait(500);
    assert.ok(there.equals(await shot()), 'the way outside the picture is no turn');
    assert.deepEqual([asked.sort(), faults], [['/', '/game'], []]);
    // The licences, for whoever asks for them.
    await inner.evaluate(() => { location.hash = '#licences'; }); assert.equal(await inner.evaluate(() => getComputedStyle(document.querySelector('#licences')).display), 'block');
    // They stay while one goes to a part of them, and the way back leads to the game.
    const after = (to) => inner.evaluate((to) => { document.querySelector(`#licences a[href="${to}"]`).click(); return new Promise((done) => { setTimeout(() => done([location.hash, getComputedStyle(document.querySelector('#licences')).display]), 100); }); }, to);
    const part = await inner.evaluate(() => [...document.querySelectorAll('#licences a[href^="#"]')].map((a) => a.getAttribute('href')).find((h) => h.length > 1));
    assert.deepEqual(await after(part), [part, 'block']); assert.deepEqual(await after('#'), ['', 'none']);
    assert.ok(!fs.existsSync(g.file('.orc/one-file')) && !fs.existsSync(g.file('.orc/publish')));
  } finally { await browser?.close(); server?.close(); server?.closeAllConnections(); g.end(); }
});

test('--one-file: per-asset sizes, compression, observed usage, exact reconciliation, and unrequested user assets stay embedded', async () => {
  const tone = Float32Array.from({ length: Math.round(RATE * 0.25) }, (_, i) => Math.sin(2 * Math.PI * 440 * i / RATE) * 0.5 * Math.min(1, i / 480, (Math.round(RATE * 0.25) - i) / 480));
  const soundCode = `namespace game
@export("orc_sounds")
pub fn c_sounds(mut out: [u8]) -> u32 { copy_out(mut out, std.bytes.of_str("[{\\"name\\":\\"ping\\",\\"loops\\":false,\\"vary\\":0,\\"file\\":\\"ping.wav\\"}]")) }
@export("orc_sound")
pub fn c_sound(_i: u32, mut _out: [f32]) -> u32 { 0 }
@export("orc_heard")
pub fn c_heard(_h: u64, mut _out: [u8]) -> u32 { 0 }
`;
  const varied = (n, seed) => {
    const half = Buffer.alloc(n >> 1);
    for (let i = 0, x = seed; i < half.length; i++) { x = (x * 1664525 + 1013904223) >>> 0; half[i] = x >>> 24; }
    return Buffer.concat([half, half]);
  };
  const g = game(({ write, swap }) => {
    swap('game/game.blood', 'wants: ["colours.txt"]', 'wants: ["colours.txt", "ship.glb"]');
    swap('game/game.blood', 'if g.x >= 3.0 {', 'if g.x >= 2.0 && g.wants.len() == 2 { g.wants.push("late.glb") }\n    if g.x >= 3.0 {');
    swap('game/web.blood', 'priv fn copy_out', 'fn copy_out');
    write('game/sounds.blood', soundCode);
    write('assets/ship.glb', varied(12000, 1));
    write('assets/late.glb', varied(6000, 2));
    write('assets/unused.glb', varied(24000, 7));
    write('assets/ping.wav', wav(tone));
    write('CREDITS.md', 'Made by Test.\n- assets/ship.glb: Test, CC0\n- assets/late.glb: Test, CC0\n- assets/unused.glb: Test, CC0\n- assets/ping.wav: Test, CC0\n');
  });
  try {
    assert.equal((await g.orc('play', 'win')).code, 0);
    const { code, json } = await g.orc('publish', '--one-file', '--json');
    assert.equal(code, 0, JSON.stringify(json.problems));
    assert.equal(json.file, 'publish.html');
    assert.equal(json.name, 'Test square');
    const folder = await g.orc('publish', '--json');
    assert.equal(folder.code, 0, JSON.stringify(folder.json.problems));
    const { startup, firstVisit, files } = folder.json;
    assert.ok(firstVisit.files.includes('assets/ping.wav'));
    assert.deepEqual(startup.files.filter((f) => f.startsWith('assets/')).sort(), ['assets/colours.txt', 'assets/ship.glb']);
    assert.ok(startup.files.includes('game.wasm') && startup.files.includes('index.html'));
    assert.equal(startup.bytes, files.filter((f) => startup.files.includes(f.file)).reduce((n, f) => n + f.bytes, 0));
    assert.ok(startup.bytes < firstVisit.bytes && firstVisit.bytes < folder.json.bytes);
    const page = g.read('publish.html').toString();
    assert.equal(json.bytes, Buffer.byteLength(page));
    assert.ok(Array.isArray(json.assets) && json.assets.length >= 5, JSON.stringify(json.assets));
    for (let i = 1; i < json.assets.length; i++) assert.ok(json.assets[i - 1].embeddedBytes >= json.assets[i].embeddedBytes, 'sorted descending by embeddedBytes');
    const byFile = Object.fromEntries(json.assets.map((a) => [a.file, a]));
    assert.equal(byFile['game.wasm'].requested, 'startup');
    assert.equal(byFile['assets/ship.glb'].requested, 'both');
    assert.equal(byFile['assets/late.glb'].requested, 'replay');
    assert.equal(byFile['assets/ping.wav'].requested, 'startup');
    assert.equal(byFile['assets/unused.glb'].requested, 'unknown');
    assert.equal(byFile['assets/unused.glb'].compression, 'gzip');
    assert.ok(page.includes('data-file="assets/unused.glb"'), 'unrequested user .glb stays embedded for safety');
    const payload = json.assets.reduce((n, a) => n + a.embeddedBytes, 0);
    assert.equal(json.summary.totalBytes, json.bytes);
    assert.equal(json.summary.payloadBytes, payload);
    assert.equal(json.summary.payloadBytes + json.summary.overheadBytes, json.bytes);
    assert.equal(json.summary.unknownCount, 1);
    assert.equal(json.summary.unknownEmbeddedBytes, byFile['assets/unused.glb'].embeddedBytes);
    assert.equal(json.summary.byExtension['.glb'].count, 3);
    assert.equal(json.summary.byExtension['.wav'].count, 1);
    assert.equal(json.summary.byExtension['.wasm'].count, 1);
    const plain = await g.orc('publish', '--one-file');
    assert.equal(plain.code, 0);
    assert.match(plain.text, /largest embedded files/);
    assert.match(plain.text, /assets\/unused\.glb: .* -> .* \(gzip, unknown\)/);
    assert.match(plain.text, /kept for safety.*1 file/);
  } finally { g.end(); }
});

test('--one-file with a HUD image requires CREDITS.md and renders offline from file:// via orcInside', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64');
  const g = game(({ swap }) => {
    swap('game/web.blood', 'text b 0 4 6 ffcc00ff <b>not bold</b>', 'image tl 4 4 12 8 ui/badge.png');
  });
  fs.mkdirSync(g.file('assets/ui'), { recursive: true });
  fs.writeFileSync(g.file('assets/ui/badge.png'), png);
  let browser = null;
  try {
    // Missing CREDITS.md line refuses publish.
    const uncredited = await g.orc('publish', '--one-file', '--json');
    assert.equal(uncredited.code, 1, JSON.stringify(uncredited.json));
    assert.ok(says(uncredited.json, /CREDITS\.md/, /ui\/badge\.png/), JSON.stringify(uncredited.json.problems));

    // With CREDITS.md, --one-file embeds assets/ui/badge.png and loads it offline via file:// and orcInside blob URL.
    fs.writeFileSync(g.file('CREDITS.md'), 'Made by Test.\n- assets/ui/badge.png: Test, CC0\n');
    const pub = await g.orc('publish', '--one-file', '--json');
    assert.equal(pub.code, 0, JSON.stringify(pub.json.problems));
    assert.ok(g.read('publish.html').toString().includes('data-file="assets/ui/badge.png"'));

    browser = await launch();
    const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await page.goto(`file://${g.file('publish.html')}`);
    await page.waitForFunction(() => {
      const img = document.querySelector('#words > img.image');
      return !document.querySelector('#loading') && img && img.complete && img.naturalWidth === 1;
    }, { timeout: 15000 });
    const seen = await page.evaluate(() => {
      const img = document.querySelector('#words > img.image');
      return { src: img.src, alt: img.getAttribute('alt'), w: img.style.width, h: img.style.height };
    });
    assert.match(seen.src, /^blob:/);
    assert.equal(seen.alt, '');
    assert.equal(seen.w, '32.4px');
    assert.equal(seen.h, '21.6px');
    assert.deepEqual(errs, []);
  } finally { await browser?.close(); g.end(); }
});

test('tooLarge: exactly the limit passes, one more names the three largest files', () => {
  const files = [{ file: 'assets/hall.glb', bytes: 6.1e6 }, { file: 'assets/rain.wav', bytes: 2e6 }, { file: 'tiny.txt', bytes: 10 }, { file: 'mid.bin', bytes: 1e6 }];
  assert.equal(tooLarge(16000000, 16000000, files, 'publish/'), null);
  const one = tooLarge(16000001, 16000000, files, 'publish/');
  assert.equal(one.where, 'publish/');
  assert.equal(one.what, 'it is 16000001 bytes (16.0 MB), and --max-bytes allows 16000000: 1 byte too many');
  assert.equal(one.fix, 'The largest files: assets/hall.glb 6.1 MB, assets/rain.wav 2.0 MB, mid.bin 1.0 MB. Make them smaller, or raise the limit.');
  assert.match(tooLarge(16000002, 16000000, files, 'publish.html').what, /2 bytes too many/);
});

const shot = (g) => Object.fromEntries([['.orc/published.json', g.read('.orc/published.json')], ...files(g).map((f) => [f, g.read(`publish/${f}`)])]);
const same = (before, after) => {
  assert.deepEqual(Object.keys(after).sort(), Object.keys(before).sort());
  for (const k of Object.keys(before)) assert.ok(before[k].equals(after[k]), k);
};

test('--max-bytes: a folder of exactly the size passes, one byte less fails and leaves the last version', async () => {
  const g = game(({ write }) => write('CREDITS.md', 'Made by Test.'));
  try {
    const first = await g.orc('publish', '--json');
    assert.equal(first.code, 0, JSON.stringify(first.json.problems));
    const n = first.json.bytes;
    assert.equal('maxBytes' in first.json, false);
    fs.writeFileSync(g.file('publish/CNAME'), 'x'.repeat(100000));
    const exact = await g.orc('publish', '--max-bytes', String(n), '--json');
    assert.equal(exact.code, 0, JSON.stringify(exact.json.problems));
    assert.equal(exact.json.bytes, n);
    assert.equal(exact.json.maxBytes, n);
    assert.deepEqual(exact.json.leftAlone, ['CNAME']);
    const before = shot(g);
    const over = await g.orc('publish', '--max-bytes', String(n - 1), '--json');
    assert.equal(over.code, 1);
    assert.equal(over.json.verdict, 'fail');
    assert.equal(over.json.bytes, n);
    assert.equal(over.json.maxBytes, n - 1);
    assert.ok(says(over.json, /^publish\/$/, /1 byte too many/));
    assert.match(over.json.problems[0].fix, /The largest files:/);
    same(before, shot(g));
    assert.ok(!fs.existsSync(g.file('.orc/publish')));
    fs.rmSync(g.file('publish'), { recursive: true });
    fs.rmSync(g.file('.orc/published.json'));
    const none = await g.orc('publish', '--max-bytes', String(n - 1), '--json');
    assert.equal(none.code, 1);
    assert.ok(!fs.existsSync(g.file('publish')));
    assert.ok(!fs.existsSync(g.file('.orc/published.json')));
    assert.ok(!fs.existsSync(g.file('.orc/publish')));
  } finally { g.end(); }
});

test('--max-bytes: one file of exactly the size passes, one byte less fails and leaves the last page', async () => {
  const g = game(({ write }) => write('CREDITS.md', 'Made by Test.'));
  try {
    const first = await g.orc('publish', '--one-file', '--json');
    assert.equal(first.code, 0, JSON.stringify(first.json.problems));
    const n = first.json.bytes;
    assert.equal('maxBytes' in first.json, false);
    const exact = await g.orc('publish', '--one-file', '--max-bytes', String(n), '--json');
    assert.equal(exact.code, 0, JSON.stringify(exact.json.problems));
    assert.equal(exact.json.bytes, n);
    assert.equal(exact.json.maxBytes, n);
    const page = g.read('publish.html');
    const over = await g.orc('publish', '--one-file', '--max-bytes', String(n - 1), '--json');
    assert.equal(over.code, 1);
    assert.equal(over.json.verdict, 'fail');
    assert.equal(over.json.bytes, n);
    assert.equal(over.json.maxBytes, n - 1);
    assert.ok(says(over.json, /^publish\.html$/, /1 byte too many/));
    assert.match(over.json.problems[0].fix, /The largest files:/);
    assert.ok(page.equals(g.read('publish.html')));
    assert.ok(!fs.existsSync(g.file('.orc/publish')) && !fs.existsSync(g.file('.orc/one-file')));
    fs.rmSync(g.file('publish.html'));
    const none = await g.orc('publish', '--one-file', '--max-bytes', String(n - 1), '--json');
    assert.equal(none.code, 1);
    assert.ok(!fs.existsSync(g.file('publish.html')));
    assert.ok(!fs.existsSync(g.file('.orc/publish')) && !fs.existsSync(g.file('.orc/one-file')));
  } finally { g.end(); }
});

test('--max-bytes: a bad number stops before the game is checked', async () => {
  const g = game(({ write }) => write('game/more.blood', 'namespace game\npub fn more() -> u32 { missing }\n'));
  try {
    for (const n of ['0', '-1', '1.5', '16MB', '1e6']) {
      const { code, json } = await g.orc('publish', '--max-bytes', n, '--json');
      assert.equal(code, 2, n);
      assert.equal(json.verdict, 'void', n);
      assert.match(json.problems[0].what, /--max-bytes/, n);
      assert.match(json.problems[0].fix, /--max-bytes 16000000/, n);
      assert.ok(!/missing/.test(JSON.stringify(json)), n);
    }
    assert.ok(!fs.existsSync(g.file('publish')));
    assert.ok(!fs.existsSync(g.file('.orc/publish')));
  } finally { g.end(); }
});
