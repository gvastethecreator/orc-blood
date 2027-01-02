// How the page brings a game's files and unpacks them: over a line that breaks off, and with workers that are there only as long as there is work.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { launch } from '../lib/browser.mjs';
import { Stage } from '../lib/stage.mjs';
import { visit as firstVisit } from '../lib/visit.mjs';
import { game as folder } from './kit.mjs';

/** The test game with four jobs in the beginning and one more in its 900th step. Its words tell how many files and jobs are done. */
const g = folder(({ swap, write }) => {
  swap('game/game.blood', '    pub got: u32 = 0\n', '    pub got: u32 = 0\n    pub asked: u32 = 0\n    pub jobs: u32 = 0\n');
  swap('game/web.blood', 'let text = "box', 'let text = "text tl 5 9 5 ffffffff files ${g.got} jobs ${g.jobs} steps ${g.steps}\\nbox');
  const names = ['one', 'two', 'three', 'four'];
  for (const n of names) write(`assets/${n}.wav`, 'no sound, but a file');
  write('game/sounds.blood', `namespace game
@export("orc_sounds")
pub fn c_sounds(mut out: [u8]) -> u32 { copy_out(mut out, std.bytes.of_str("${JSON.stringify(names.map((name) => ({ name, loops: false, vary: 0, file: `${name}.wav` }))).replaceAll('"', '\\"')}")) }
@export("orc_sound")
pub fn c_sound(_i: u32, mut _out: [f32]) -> u32 { 0 }
@export("orc_heard")
pub fn c_heard(_h: u64, mut _out: [u8]) -> u32 { 0 }
`);
  swap('game/web.blood', 'priv fn copy_out', 'fn copy_out');
  swap('game/web.blood', '@export("orc_words")', `@export("orc_job")
pub fn c_job(h: u64, mut out: [u8]) -> u32 {
    let g = std.hot.box_take<Game>(h)
    let n = 0u32
    if g.asked < 4 || g.asked == 4 && g.steps >= 900 { n = copy_out(mut out, "work"); g.asked += 1 }
    std.hot.box_put(h, move g)
    n
}
@export("orc_run_job")
pub fn c_run_job(_job: [u8], mut _out: [u8]) -> u32 { 100000 }
@export("orc_job_done")
pub fn c_job_done(h: u64, _result: [u8]) {
    let g = std.hot.box_take<Game>(h)
    g.jobs += 1
    std.hot.box_put(h, move g)
}
@export("orc_words")`);
});
let browser, open, url;
before(async () => {
  browser = await launch();
  open = spawn(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'open', '--json'], { cwd: g.at, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ORC_NO_BROWSER: '1' } });
  url = await new Promise((done, fail) => { let said = ''; open.stdout.on('data', (d) => { said += d; try { done(JSON.parse(said).url); } catch { /* not all of it yet */ } }); open.on('close', () => fail(Error(`it ended: ${said}`))); });
});
after(async () => { await browser?.close(); if (open && open.exitCode === null) { const over = new Promise((done) => { open.on('close', done); }); open.kill(); await over; } g.end(); });
const until = async (what, long = 20000) => { for (const from = Date.now(); Date.now() - from < long;) { const r = await what(); if (r) return r; await new Promise((done) => { setTimeout(done, 50); }); } return null; };
/** What the game says once the curtain is gone. */
const said = (page) => page.evaluate(() => (document.querySelector('#loading') ? '' : /files .*/.exec(document.querySelector('#words').innerText)?.[0] ?? '')).catch(() => '');
/** The page, with `how` for what it asks for below `what`. The tries are counted. */
async function visit(what, how) {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } }), tries = { n: 0 };
  await page.route(what, (r) => how(r, ++tries.n));
  await page.clock.install();
  await page.goto(url);
  return { page, tries };
}

test('a line that breaks off, or a host out of breath, costs no file', async () => {
  for (const [what, name] of [['**/assets/colours.txt', 'a model'], ['**/game.wasm', 'the game itself']]) {
    const { page, tries } = await visit(what, (r, n) => (n === 1 ? r.abort() : n === 2 ? r.fulfill({ status: 503, body: '' }) : r.continue()));
    assert.ok(await until(() => tries.n === 1), name);
    await page.clock.runFor(900);
    assert.equal(tries.n, 1, `${name}: not at once again`);
    assert.ok(await until(async () => { await page.clock.runFor(500); return tries.n === 3; }), `${name}: ${tries.n} tries`);
    assert.match(await until(async () => { await page.clock.runFor(100); return said(page); }) ?? '', /^files 1 jobs 4/, name);
    await page.close();
  }
});

/** Breaks the connection off for the files of `names` in the first `times` pages that ask, as it does when a computer changes its network. */
const breaksOff = async (page, names, times) => {
  let pages = 0;
  page.on('request', (r) => { if (r.isNavigationRequest()) pages += 1; });
  for (const n of names) await page.route(`**/${n}`, (r) => (pages <= times ? r.abort('connectionreset') : r.continue()));
  return () => pages;
};

test('a part of the page itself that doesn\'t come: the page is loaded once more, and then it says so', async () => {
  const one = async (names, times, work, before = () => {}) => {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
    try { await before(page); const pages = await breaksOff(page, names, times); await page.goto(url); await work(page, pages); } finally { await page.close(); }
  }, runs = (page) => until(async () => /^files 1/.test(await said(page))), stops = (page) => until(() => page.locator('#stop').isVisible().catch(() => false)), itself = (u) => u.href === new URL(url).href;
  await Promise.all([
    ...[['main.js'], ['words.js'], ['again.js', 'link.js', 'cannot.js', 'card.js', 'heard.js']].map((names) => one(names, 1, async (page, pages) => {
      assert.ok(await runs(page), `${names}: the game begins all the same`);
      assert.deepEqual([pages(), await page.locator('#stop').isVisible()], [2, false], `${names}`);
    })),
    one(['link.js'], 2, async (page, pages) => {
      assert.ok(await stops(page), 'it says so');
      assert.match(await page.locator('#stop').innerText(), /didn’t load completely[\s\S]*connection[\s\S]*Load again/);
      await new Promise((done) => { setTimeout(done, 1500); });
      assert.equal(pages(), 2, 'it never goes round by itself');
      await page.locator('#stop button').click();
      assert.ok(await runs(page), 'and the button helps as soon as the line is back');
      assert.equal(pages(), 3);
    }),
    // on a train: no network, and the game at 127.0.0.1 comes all the same
    one(['link.js'], 1, async (page, pages) => { assert.ok(await runs(page), 'no network is needed for this computer itself'); assert.equal(pages(), 2); }, (page) => page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { value: false }))),
    // an older browser that can't give a request an end by itself
    one(['link.js'], 1, async (page, pages) => { assert.ok(await runs(page), 'it comes without that'); assert.equal(pages(), 2); }, (page) => page.addInitScript(() => { delete AbortSignal.timeout; })),
    one(['link.js'], 1, async (page, pages) => { assert.ok(await stops(page), 'it says so without that, too'); assert.equal(pages(), 1); }, async (page) => { await page.addInitScript(() => { delete AbortSignal.timeout; }); await page.route(itself, (r) => (r.request().isNavigationRequest() ? r.continue() : r.abort('internetdisconnected'))); }),
    // Its own address never answers: soon there are words for the wait, and after some ten seconds it's given up. One that answers with a fault is no page to go to.
    one(['link.js'], 1, async (page, pages) => {
      assert.ok(await until(() => page.getByText('A part of this page didn’t come. Trying again …').isVisible().catch(() => false), 5000), 'the page is not black while it waits');
      assert.equal(await page.locator('#stop').isVisible(), false, 'and it has not given up yet');
      assert.ok(await stops(page), 'it gives up');
      assert.equal(await page.locator('#loading').count(), 0, 'one of the two at a time');
      assert.equal(pages(), 1);
    }, (page) => page.route(itself, (r) => (r.request().isNavigationRequest() ? r.continue() : undefined))),
    one(['link.js'], 1, async (page, pages) => { assert.ok(await stops(page), 'a fault in place of the page'); assert.equal(pages(), 1); }, (page) => page.route(itself, (r) => (r.request().isNavigationRequest() ? r.continue() : r.fulfill({ status: 503, body: 'busy' })))),
    // The line is gone, and the browser still says there is one: a page that is loaded anew would be gone altogether.
    one(['link.js'], 1, async (page, pages) => {
      assert.ok(await stops(page), 'it says so');
      assert.equal(pages(), 1, 'and stays');
      await page.unroute(itself);
      await page.locator('#stop button').click();
      assert.ok(await runs(page), 'the button helps');
    }, async (page) => { await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { value: true })); await page.route(itself, (r) => (r.request().isNavigationRequest() ? r.continue() : r.abort('internetdisconnected'))); }),
    // a browser that doesn't say how its page was loaded
    one(['link.js'], 9, async (page, pages) => { assert.ok(await stops(page)); await new Promise((done) => { setTimeout(done, 1500); }); assert.equal(pages(), 1, 'it can\'t go round'); }, (page) => page.addInitScript(() => { performance.getEntriesByType = () => []; })),
    one([], 0, async (page, pages) => { assert.ok(await runs(page)); assert.equal(pages(), 1, 'nobody waits for a second page without need'); }),
  ]);
});

test('orc\'s own looks at the page ask once more, too, and name what didn\'t come', async () => {
  const own = folder(), proto = Object.getPrototypeOf(await (await browser.newContext()).newPage()), { goto } = proto;
  let times = 0, refused = false, gone = false;
  // every page that the tools open, without a door for it in them
  proto.goto = async function (...a) { if (!this.broken) { this.broken = true; await breaksOff(this, ['again.js', 'card.js'], times); if (gone) await this.route((u) => !/\.\w+$/.test(u.pathname), (r) => (r.request().isNavigationRequest() ? r.continue() : r.abort('internetdisconnected'))); if (refused) await this.route((u) => !/\.\w+$/.test(u.pathname), (r) => r.abort('connectionrefused')); } return goto.apply(this, a); };
  try {
    const { code, json } = await own.orc('publish', '--json');
    assert.equal(code, 0, JSON.stringify(json.problems));
    const wasm = fs.readFileSync(own.file('publish/game.wasm')), look = async () => { const s = await Stage.open(own.at, wasm, { width: 64, height: 36 }); try { return [s.stands, await s.problems()]; } finally { await s.close(); } };
    times = 1;
    assert.deepEqual(await look(), [true, []]);
    assert.deepEqual((await firstVisit(own.file('publish'))).problems, []);
    times = 9;
    await assert.rejects(look(), (e) => /again\.js, card\.js didn't come: net::ERR_CONNECTION_RESET/.test(e.message) && /Run the same again/.test(e.fix));
    const { problems } = await firstVisit(own.file('publish'));
    assert.equal(problems.length, 1, JSON.stringify(problems));
    assert.match(problems[0].what, /whole, twice: again\.js, card\.js didn't come: net::ERR_CONNECTION_RESET/);
    // it says "twice" only where the page was loaded twice
    gone = true;
    assert.match((await firstVisit(own.file('publish'))).problems[0].what, /whole: again\.js, card\.js, .*didn't come/);
    gone = false;
    // The page itself is refused, as where 127.0.0.1 is forbidden: trying again never helps there, and the advice has to say what does.
    refused = true;
    await assert.rejects(look(), (e) => /can't open the game's page/.test(e.message) && /127\.0\.0\.1/.test(e.fix));
    await assert.rejects(firstVisit(own.file('publish')), (e) => /can't be opened on this computer/.test(e.message) && /127\.0\.0\.1/.test(e.fix));
  } finally { proto.goto = goto; own.end(); }
});

test('sounds that can wait come one after the other, and none twice', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } }), asked = [];
  let open_now = 0, most = 0;
  await page.route('**/*.wav', async (r) => { asked.push(/(\w+)\.wav/.exec(r.request().url())[1]); most = Math.max(most, ++open_now); await new Promise((done) => { setTimeout(done, 100); }); open_now -= 1; await r.continue(); });
  await page.goto(url);
  assert.ok(await until(() => asked.length >= 4), `${asked}`);
  await new Promise((done) => { setTimeout(done, 300); });
  assert.deepEqual([asked, most], [['one', 'two', 'three', 'four'], 1]);
  await page.close();
});

test('three tries are enough, and what isn\'t there is asked for once', async () => {
  for (const [how, times] of [[(r) => r.abort(), 3], [(r) => r.fulfill({ status: 404, body: '' }), 1]]) {
    const { page, tries } = await visit('**/assets/colours.txt', how);
    assert.match(await until(async () => { await page.clock.runFor(500); return said(page); }) ?? '', /^files 0 jobs 4/);
    await page.clock.runFor(10000);
    assert.equal(tries.n, times);
    await page.close();
  }
});

test('the workers end when there is nothing to do, and begin again', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  let begun = 0, gone = 0;
  page.on('worker', (w) => { begun += 1; w.on('close', () => { gone += 1; }); });
  await page.clock.install();
  await page.goto(url);
  assert.ok(await until(async () => { await page.clock.runFor(100); return /jobs 4/.test(await said(page)); }));
  const first = begun;
  assert.ok(first >= 1 && first <= 4, `${first} workers for four jobs`);
  assert.equal(gone, 0, 'they stay for a while');
  // Ten seconds after the last job nobody is left. The fifth comes in the 900th step, five seconds later.
  const go = (what) => until(async () => { await page.clock.runFor(250); return what(); });
  assert.ok(await go(() => gone === begun), `${gone} of ${begun} are gone`);
  assert.match(await said(page), /jobs 4/);
  assert.ok(await go(async () => /jobs 5/.test(await said(page))), await said(page));
  assert.equal(begun, first + 1, 'one job needs one worker');
  assert.ok(await go(() => gone === begun), 'and that one ends as well');
  await page.close();
});

/** The test game with a second file that it wants from its 60th step on. As long as it isn't here, its picture lacks it. */
const late = folder(({ swap, write }) => {
  write('assets/late.txt', 'late');
  swap('game/game.blood', '"actions": [', '"later": true, "actions": [');
  swap('game/game.blood', '    pub got: u32 = 0\n', '    pub got: u32 = 0\n    pub lacks: u32 = 0\n');
  swap('game/game.blood', '    if g.peeks { g.x += 0.25 }\n', '    g.lacks = if g.steps >= 60 && g.got < 2 { 1 } else { 0 }\n    if g.lacks > 0 { return }\n    if g.peeks { g.x += 0.25 }\n');
  swap('game/web.blood', 'let path = if', 'if g.steps >= 60 && g.wants.len() == 1 { g.wants.push("late.txt") }\n    let path = if');
  swap('game/web.blood', 'let text = "box', 'let text = "text tl 5 9 5 ffffffff files ${g.got} steps ${g.steps}\\nbox');
  swap('game/web.blood', '@export("orc_words")', `@export("orc_waits")
pub fn c_waits(h: u64) -> u32 {
    let g = std.hot.box_take<Game>(h)
    let n = g.lacks
    std.hot.box_put(h, move g)
    n
}
@export("orc_words")`);
});
after(() => late.end());

test('a game stands still for a later file, keeps its picture and goes on; one that never comes ends it with a sentence', async () => {
  const o = spawn(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'open', '--json'], { cwd: late.at, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ORC_NO_BROWSER: '1' } }), over = new Promise((done) => { o.on('close', done); });
  try {
    const at = await new Promise((done, fail) => { let t = ''; o.stdout.on('data', (d) => { t += d; try { done(JSON.parse(t).url); } catch { /* not all of it yet */ } }); over.then(() => fail(Error(t))); });
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
    let held = null;
    await page.route('**/assets/late.txt', (r) => { held = r; });
    await page.clock.install();
    await page.goto(at);
    const go = (what, ms = 100) => until(async () => { await page.clock.runFor(ms); return what(); }), steps = async () => Number(/steps (\d+)/.exec(await said(page))?.[1]), sign = page.locator('#coming');
    assert.ok(await go(() => held), 'it is asked for once it is needed');
    assert.ok(await go(() => sign.isVisible()), 'after a moment the page says why');
    const stood = await steps(), size = () => page.evaluate(() => [document.querySelector('canvas').width, document.querySelector('canvas').height]);
    assert.ok(stood >= 60 && stood <= 66, `it stands at step ${stood}`);
    // A window that changes its size meanwhile must not empty the picture.
    await page.setViewportSize({ width: 400, height: 200 });
    await page.clock.runFor(3000);
    assert.deepEqual([await steps(), await size()], [stood, [320, 180]]);
    await held.continue();
    assert.ok(await go(async () => await steps() > stood), 'it goes on');
    assert.ok(await steps() < stood + 30, 'from where it stood');
    assert.deepEqual([await sign.isVisible(), await size()], [false, [400, 200]]);
    await page.close();

    const other = await browser.newPage({ viewport: { width: 320, height: 180 } });
    await other.route('**/assets/late.txt', () => {});
    await other.clock.install();
    await other.goto(at);
    assert.ok(await until(async () => { await other.clock.runFor(500); return other.locator('#stop').isVisible(); }));
    assert.match(await other.locator('#stop').innerText(), /The game stopped[\s\S]*A file that is needed here doesn’t come/);
    await other.close();
  } finally { o.kill(); await over; }
});

test('the tools have every file before the next step, and a game without orc_waits is told which line it lacks', async () => {
  const { code, json } = await late.orc('see', '--at', '2s', '--size', '160x90', '--json');
  assert.equal(code, 0, JSON.stringify(json.problems));
  assert.deepEqual([json.numbers.files, json.drawn.draws], [2, 1]);
  const g = folder(({ swap }) => swap('game/game.blood', '"actions": [', '"later": true, "actions": ['));
  try {
    const { code: no, json: why } = await g.orc('check', '--quick', '--json');
    const all = no === 0 ? await g.orc('see', '--json') : { code: no, json: why };
    assert.notEqual(all.code, 0);
    assert.match(JSON.stringify(all.json.problems), /orc_waits[\s\S]*plain\.waits/);
  } finally { g.end(); }
});

test('four rooms start with two models, wait at the door and play the same with all eight', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-rooms-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cli = path.join(import.meta.dirname, '../orc.mjs');
  const orc = (cwd, ...args) => {
    const r = spawnSync(process.execPath, [cli, ...args, '--json'], { cwd, encoding: 'utf8', timeout: 120000 });
    assert.equal(r.status, 0, r.stdout + r.stderr + (r.error ?? ''));
    return r.stdout;
  };
  const rooms = path.join(root, 'rooms'), all = path.join(root, 'all');
  orc(root, 'new', rooms, '--from', 'space');
  const game = path.join(rooms, 'game');
  for (const f of fs.readdirSync(game)) {
    if (f.endsWith('.blood') && !['package.blood', 'web.blood'].includes(f)) fs.rmSync(path.join(game, f));
  }
  // The heavier models go first so that waiting for the others never needs a higher peak of wasm memory.
  const models = ['giant.glb', 'breccia.glb', 'slate.glb', 'flint.glb', 'basalt.glb', 'schist.glb', 'signal.glb', 'cinder.glb'];
  const later = models.slice(2);
  const source = deferred => `namespace game

pub struct Play { steps: u32 = 0 }
fn room(g: Play) -> u32 { if g.steps >= 180 { 3 } else { g.steps / 60 } }
impl kit.Game for Play {
    fn about() -> kit.About {
        kit.about("Four rooms")${models.map(f => '.model("' + f + '")').join('')}${deferred ? '.later(' + JSON.stringify(later) + ')' : ''}
    }
    fn meshes(_level: u32) -> Vec<kit.Mesh> { [] }
    fn start(_seed: u64, _level: u32) -> Self { Play {} }
    fn step(mut g: Self, _i: kit.Input, mut _s: kit.Sound) { if g.steps < 240 { g.steps += 1 } }
    fn state(g: Self) -> kit.State { if g.steps == 240 { .Won } else { .Playing } }
    fn auto(_g: Self) -> Option<kit.Moves> { .Some(kit.Moves {}) }
    fn numbers(g: Self, mut n: kit.Numbers) {
        n.count("room", room(g).to_i64())
        n.count("steps", g.steps.to_i64())
    }
    fn draw(g: Self, mut p: kit.Picture) {
        let r = room(g)
        p.camera = kit.camera(kit.Vec3 {}, kit.AHEAD, 60.0)
        p.add(kit.Thing { shape: .Model(2 * r), at: kit.vec3(-2.0, 0.0, -6.0) })
        p.add(kit.Thing { shape: .Model(2 * r + 1), at: kit.vec3(2.0, 0.0, -6.0) })
        p.words.text(.TopLeft, 3.0, 3.0, 5.0, kit.rgb(0xffffff), "room $r steps \${g.steps}")
    }
}
`;
  fs.cpSync(rooms, all, { recursive: true });
  for (const cwd of [rooms, all]) fs.writeFileSync(path.join(cwd, 'game/game.blood'), source(cwd === rooms));

  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  const child = spawn(process.execPath, [cli, 'open', '--json'], { cwd: rooms, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ORC_NO_BROWSER: '1' } });
  const over = new Promise(done => child.on('close', done));
  try {
    const at = await new Promise((done, fail) => {
      let out = '';
      child.stdout.on('data', d => {
        out += d;
        let said;
        try { said = JSON.parse(out); } catch { return; }      // not all of it yet
        if (said.url) done(said.url); else fail(Error(out));
      });
      over.then(() => fail(Error(out)));
    });
    const asked = [], held = [];
    let wait = true;
    await page.route('**/assets/*.glb', route => {
      const file = path.basename(new URL(route.request().url()).pathname);
      if (!later.includes(file)) return route.continue();
      asked.push(file);
      if (!wait) return route.continue();
      held.push(route);
    });
    // A card that keeps up, so that every step has its picture and the game stops at exactly the step that lacks a file. What a slow one does stands in the test above.
    await page.addInitScript(() => { GPUQueue.prototype.onSubmittedWorkDone = () => Promise.resolve(); });
    await page.clock.install({ time: 1000 });
    await page.clock.pauseAt(60000);
    await page.goto(at);
    const words = () => page.locator('#words').innerText();
    const sign = page.locator('#coming');
    // The page's clock goes no faster than the real one, so that a slow computer isn't taken for a line that says nothing.
    const go = what => until(async () => { await page.clock.runFor(50); return what(); }, 40000);
    assert.ok(await go(async () => !await page.locator('#loading').count() && /room 0 steps [1-9]/.test(await words())), 'the first room runs');
    assert.ok(await page.evaluate(() => Date.now()) - 60000 < 15000, 'and not only because the page gave up waiting for the others');
    assert.ok(await go(() => held.length >= 3), 'three later files are on their way');
    assert.deepEqual(asked, later.slice(0, 3));
    assert.ok(await go(() => sign.isVisible()), 'the second room has to wait');
    assert.equal(await sign.innerText(), 'Loading');
    assert.match(await words(), /room 1 steps 60\b/);
    await page.clock.runFor(1500);
    assert.match(await words(), /room 1 steps 60\b/);
    assert.equal(held.length, 3);
    wait = false;
    await held[0].fulfill({ status: 503, body: '' });
    for (const route of held.slice(1)) await route.continue();
    for (const room of [1, 2, 3]) {
      assert.ok(await go(async () => !await sign.isVisible() && (await words()).includes('room ' + room + ' steps ')), 'resumed in room ' + room);
    }
    assert.ok(await go(async () => (await words()).includes('room 3 steps 240')));
    assert.deepEqual(asked.sort(), [...later, later[0]].sort());
    assert.equal(await page.locator('#stop').isVisible(), false);
  } finally {
    child.kill();
    await Promise.all([over, page.close()]);
  }

  const play = cwd => JSON.parse(orc(cwd, 'play', '--auto', '--for', '5s', '--seed', '7'));
  const { memory: few, ...waited } = play(rooms), { memory: many, ...atOnce } = play(all);
  assert.deepEqual(waited.numbers, { state: 'won', room: 3, steps: 240 });
  assert.deepEqual(waited, atOnce);
  // In which steps the memory grows is the compiler's matter: both ended the same with Blood 0.0.26, and with 0.0.29 the one that waits with 1.2 MB less.
  assert.equal(few.began, many.began);
  assert.ok(few.ended <= many.ended, `with models that wait it ends with ${few.ended} bytes of memory, and with all at once with ${many.ended}`);
  const times = ['0.5', '1.5', '2.5', '3.5'];
  for (const cwd of [rooms, all]) orc(cwd, 'see', ...times.flatMap(s => ['--at', s + 's']), '--size', '320x180', '--out', 'room.png');
  for (const s of times) {
    const picture = cwd => fs.readFileSync(path.join(cwd, 'room-' + s + '0s.png'));
    assert.ok(picture(rooms).equals(picture(all)), 'same picture at ' + s + 's');
  }
});
