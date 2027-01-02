// Opens a finished folder as somebody does who has never been there: a fresh browser, a plain web server that knows
// nothing of games, and not even the top folder of its address. Everything that goes wrong is told.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './browser.mjs';
import { filesIn } from './project.mjs';
import { stopped } from './say.mjs';
import { COME_AGAIN, Stage, didntCome, lostBy } from './stage.mjs';

// What every web host knows. It doesn't know .wasm, .glb and the like, and the page has to live with that.
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.txt': 'text/plain' };
const PLACE = '/somebody/games/this-one/', PATIENCE = Number(process.env.ORC_PATIENCE) || 90;
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** `keys`: browser names of keys to try. `later`: files that the page asks for once the game stands, and that belong to a first visit.
 *  `alone`: this one file of the folder is opened by itself, as by a double click, without any server. { problems, seconds, asked, bytes } */
export async function visit(folder, keys = [], later = [], alone = null) {
  const there = new Set(filesIn(folder)), asked = new Set(), problems = [], wrong = (where, what, fix) => { if (!problems.some((p) => p.where === where && p.what === what)) problems.push({ where, what, fix }); };
  let bytes = 0;
  const server = http.createServer((ask, answer) => {
    const { pathname } = new URL(ask.url, 'http://x'), name = pathname.startsWith(PLACE) ? decodeURIComponent(pathname.slice(PLACE.length)) || 'index.html' : null;
    if (!name || !there.has(name)) { wrong(name ?? pathname, 'the page asks for this file, and it isn\'t in the folder', name ? 'Put it into assets/, or take its name out of the game.' : 'Addresses have to begin without a /, because the game may lie in a folder below another.'); answer.writeHead(404); answer.end(); return; }
    const body = fs.readFileSync(path.join(folder, name));
    asked.add(name);
    bytes += body.length;
    answer.writeHead(200, { 'content-type': TYPES[path.extname(name).toLowerCase()] ?? 'application/octet-stream' });
    answer.end(body);
  });
  const desk = Object.assign(new Stage(), { serves: false }), blocked = (e) => stopped(`the finished page can't be opened on this computer: ${(e.code ?? e.message).split('\n')[0]}`, 'Look whether 127.0.0.1 may be used here. Then run: orc doctor', 'the visit');
  let late = null;
  try {
    const browser = desk.browser = await launch();
    desk.server = server;
    await new Promise((done, fail) => { server.once('error', (e) => fail(blocked(e))); server.listen(0, '127.0.0.1', done); });
    const home = alone ? pathToFileURL(path.join(folder, alone)).href : `http://127.0.0.1:${server.address().port}`, page = desk.page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
    page.on('request', (r) => { if (!/^(data|blob):/.test(r.url()) && !r.url().startsWith(home)) wrong('the page', `it asks another place: ${new URL(r.url()).host || 'a file beside it'}`, 'Bring what it needs into the folder. A game must work without anybody else\'s server, and tell nobody who plays.'); });
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) wrong('the page', m.text().split('\n')[0], 'Look at it with: orc see'); });
    page.on('pageerror', (e) => wrong('the page', e.message, 'Look at it with: orc see'));
    // A page that misses a part of itself loads once more by itself, and only then says so (web/begin.js).
    let loads = 0;
    page.on('request', (r) => { if (r.isNavigationRequest()) loads += 1; });
    const lost = lostBy(page), goes = (e) => { if (/Execution context was destroyed|navigat/i.test(e.message)) return 'goes'; throw e; };
    const began = performance.now(), play = async () => {
      const at = alone ? home : home + PLACE;
      await page.goto(at).catch((e) => { if (!lost.size) throw e; lost.clear(); return page.goto(at); }).catch((e) => { throw blocked(e); });
      // A page that is just being loaded anew has neither of them yet: that is no fault.
      // A game that falls begins again by itself, and then nothing on the page tells of it any more but a mark.
      const stopped = () => page.evaluate(() => { const s = document.querySelector('#stop'); return s?.hidden ?? true ? performance.getEntriesByName('orc-fell', 'mark')[0]?.detail ?? null : s.innerText; });
      for (;;) {
        const why = await stopped().catch(goes);
        if (why === 'goes') { await wait(200); continue; }
        if (why && lost.size && /didn’t load completely/.test(why)) { wrong('the page', `it didn't come whole${loads > 1 ? ', twice' : ''}: ${didntCome(lost)}`, COME_AGAIN); return null; }
        if (why) { wrong('the page', `the game stops at once: ${why.replaceAll('\n', ' ')}`, 'Look at it with: orc see'); return null; }
        if (problems.length) { await wait(500); return null; }      // what is wrong seldom comes alone
        const drawn = await page.evaluate(() => { const c = document.querySelector('canvas'); return !!c && !document.querySelector('#loading') && (c.width > 300 || c.height > 150); }).catch(goes);
        const look = drawn === true ? await desk.colours(await desk.bare()) : { colours: 1 };
        if (look.colours > 1) break;
        await wait(200);
      }
      const seconds = (performance.now() - began) / 1000;
      if (keys.length) await page.mouse.click(320, 180);
      for (const k of keys) { await (k.startsWith('Mouse') ? page.mouse.down() : page.keyboard.down(k)); await wait(120); await (k.startsWith('Mouse') ? page.mouse.up() : page.keyboard.up(k)); }
      await wait(300);
      // no longer than a quick page needs, for one that never asks has nothing wrong in it
      for (let i = 0; i < 100 && !later.every((f) => asked.has(f) || problems.some((p) => p.where === f)); i++) await wait(100);
      const why = await stopped();
      if (why) wrong('the page', `the game stops while somebody plays: ${why.replaceAll('\n', ' ')}`, 'Play the same with: orc play');
      return seconds;
    };
    const seconds = await Promise.race([play(), new Promise((done) => { late = setTimeout(() => { desk.hangs = true; wrong('the page', `nothing was to be seen after ${PATIENCE} seconds`, 'Look at it with: orc see. A step that never ends holds the page, too.'); done(null); }, PATIENCE * 1000); })]);
    const startup = seconds && !alone ? await page.evaluate(() => performance.getEntriesByName('orc-first-picture', 'mark')[0]?.detail) : null;
    return { problems, seconds, asked: [...asked].sort(), bytes, startup };
  } finally {
    clearTimeout(late);
    await desk.close();
  }
}
