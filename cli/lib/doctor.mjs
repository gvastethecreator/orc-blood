// orc doctor: what is missing on this computer, and the command that brings it. It doesn't only look whether things lie
// there: it builds a small program, runs it, and draws a picture.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { launch, launchEngine } from './browser.mjs';
import { LESS, chosen, inShort, limitOf, linked, look, shares, size, tidy } from './cache.mjs';
import { inLine } from './line.mjs';
import { options, stopped, tell } from './say.mjs';
import { engine, inWords } from './version.mjs';
import { WINDOWS, removeFile } from './move.mjs';
import { BLOOD, ENGINES, ENGINE_SYSTEMS, HOME, PARTS, SYSTEMS, bringAll, bringEngines, enginePins, installs, judgeClang, llvmTogether, pins, runBlood, systemGit, systemName, wrong, wrongEngine, NO_GIT, bringsGit } from './tools.mjs';

export const help = `orc doctor [--install [--again]] [--engines] [--clean] [--json]
  What is missing on this computer. --install brings everything that orc can bring by itself, and anew what is damaged:
  Blood, clang and the linker, Playwright and Chrome without a window. --again brings everything anew.
  --engines also checks (and with --install fetches) optional Firefox and WebKit (Safari's engine) builds on Linux
  for browser-host checks. orc works without them and never fetches them unless asked. With --engines --again, only
  the optional engines are fetched anew.
  All of it, and what it keeps, lies in one folder: ${HOME}
  What Blood keeps of its builds stays below 5 GB, or what ORC_CACHE_GB or one line in
  ~/.config/orc-blood/cache-gb says (a number of GB, or off): after a build, what
  belongs to deleted folders goes first, then what was not used for longest. --clean does that now, and removes all of
  deleted folders. It costs a slow build at most.
  Another one: set ORC_HOME. Nothing else on this computer changes, and to be rid of it, delete that folder.`;

const ANEW = 'Run: orc doctor --install --again', REPORT = 'Please report it with the output of: orc doctor --json';
const PROOF = {
  'workspace.blood': `Workspace { toolchain: "${BLOOD}", members: ["proof"] }\n`,
  'proof/package.blood': 'Package { name: "proof", caps: [], ffi: Ffi { symbols: ["proof_*"] } }\n',
  'proof/proof.blood': 'namespace proof\n@export("proof_sum")\npub fn c_sum(n: u32) -> u32 {\n    let sum = 0u32\n    for i in 0..n { sum += i }\n    sum\n}\n',
};
async function builds() {
  const apart = llvmTogether();
  if (apart) throw stopped(apart, ANEW, 'llvm');
  const at = path.join(HOME, 'proof');
  return inLine(at, 'orc doctor', async () => {
    for (const [name, text] of Object.entries(PROOF)) { fs.mkdirSync(path.dirname(path.join(at, name)), { recursive: true }); fs.writeFileSync(path.join(at, name), text); }
    const file = path.join(at, 'proof.wasm');
    removeFile(file);
    const r = await runBlood(['build', 'proof', '--release', '--emit', 'cdylib', '--target', 'wasm32-unknown-unknown', '-o', file], { cwd: at, wasm: true });
    if (r.code !== 0 || !fs.existsSync(file)) throw stopped(`Blood can't build a small program: ${(r.err || r.out).trim().split('\n').slice(-3).join(' ') || `it ended with ${r.signal ?? r.code} and made nothing`}`, ANEW, 'blood');
    let sum;
    try { sum = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(file)), {}).exports.proof_sum(5); } catch (e) { throw stopped(`a small program was built and doesn't run: ${e.message}`, ANEW, 'blood'); }
    if (sum !== 10) throw stopped('a small program was built and counts wrong', REPORT, 'blood');
    return 'built a small program for the browser and ran it';
  });
}
async function draws() {
  const browser = await launch();
  // WebGPU is there only for pages from this computer or with https.
  const server = http.createServer((_, a) => a.setHeader('content-type', 'text/html').end('<!doctype html>'));
  try {
    await new Promise((r, no) => { server.once('error', (e) => no(stopped(`a page can't be served on this computer: ${e.code}`, 'Look whether 127.0.0.1 may be used here.', 'the page'))); server.listen(0, '127.0.0.1', r); });
    const page = await browser.newPage({ viewport: { width: 64, height: 64 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    // On a canvas, and read from a picture of the page: that is the whole way of orc see.
    const why = await page.evaluate(async () => {
      const adapter = await navigator.gpu?.requestAdapter({ forceFallbackAdapter: true });
      if (!adapter) return 'the browser has no WebGPU in software';
      if (!adapter.info.isFallbackAdapter) return `the browser draws with ${adapter.info.vendor || 'a graphics card'} and not in software`;
      const device = await adapter.requestDevice(), canvas = document.body.appendChild(document.createElement('canvas')), context = canvas.getContext('webgpu');
      canvas.style = 'position: fixed; inset: 0; width: 100%; height: 100%';
      context.configure({ device, format: navigator.gpu.getPreferredCanvasFormat() });
      const e = device.createCommandEncoder();
      e.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [1, 0, 0, 1] }] }).end();
      device.queue.submit([e.finish()]);
      return device.queue.onSubmittedWorkDone().then(() => null, (x) => `the browser's graphics process stopped: ${x.message}`);
    });
    if (why) throw stopped(why, ANEW, 'browser');
    const png = (await page.screenshot()).toString('base64');
    const got = await page.evaluate(async (b64) => {
      const c = new OffscreenCanvas(64, 64).getContext('2d');
      c.drawImage(await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (x) => x.charCodeAt(0))])), 0, 0);
      return [...c.getImageData(32, 32, 1, 1).data];
    }, png);
    if (String(got) !== '255,0,0,255') throw stopped(`the browser drew red, and the picture shows ${got}`, REPORT, 'browser');
    return `drew a picture without a graphics card (Chrome ${browser.version()})`;
  } finally { server.close(); server.closeAllConnections(); await browser.close(); }
}

async function opensEngine(name) {
  const browser = await launchEngine(name);
  const server = http.createServer((_, a) => a.setHeader('content-type', 'text/html').end('<!doctype html>'));
  try {
    await new Promise((r, no) => { server.once('error', (e) => no(stopped(`a page can't be served on this computer: ${e.code}`, 'Look whether 127.0.0.1 may be used here.', 'the page'))); server.listen(0, '127.0.0.1', r); });
    const page = await browser.newPage({ viewport: { width: 64, height: 64 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const got = await page.evaluate(() => ({ secure: isSecureContext, wasm: typeof WebAssembly?.compile === 'function', gpu: Boolean(navigator.gpu) }));
    if (!got.secure || !got.wasm) throw stopped(`${name} opened a page without secure context or WebAssembly`, 'Run: orc doctor --install --engines --again', name);
    const label = name === 'firefox' ? `Firefox ${browser.version()}` : `WebKit ${browser.version()}`;
    return `opened a page without a window (${label}, ${got.gpu ? 'WebGPU present' : 'no WebGPU without a graphics card'})`;
  } finally { server.close(); server.closeAllConnections(); await browser.close(); }
}

export async function doctor(argv) {
  const { named, plain } = options(argv, { install: false, again: false, clean: false, engines: false });
  if (plain.length) throw stopped(`doctor takes no "${plain[0]}"`, 'Run: orc doctor');
  if (named.again && !named.install) throw stopped('--again goes only with --install', ANEW);
  const checks = [], problems = [];
  let cache;
  const add = (name, ok, what, fix, needed = true, where = name) => {
    checks.push({ name, ok, needed, what });
    if (!ok && needed) problems.push({ where, what, fix });
  };
  const answer = () => ({ verdict: problems.length ? 'fail' : 'pass', checks, tools: HOME, ...(cache && { cache }), problems, lines: [...checks.filter((c) => c.ok || !c.needed).map((c) => `${c.ok ? 'ok     ' : 'without'}  ${c.name}: ${c.what}`), `Everything lies in ${HOME}`] });
  add('orc', true, inWords(engine()));
  add('system', !!pins, pins ? systemName : `orc has no pinned tools for ${systemName}`, SYSTEMS);
  const node = Number(process.versions.node.split('.')[0]);
  add('node', node >= 22, `Node ${process.versions.node}${node >= 22 ? '' : ', and orc needs 22 or newer'}`, 'Install a newer Node: https://nodejs.org');
  if (problems.length) return answer();      // nothing is fetched for a computer it can't work on

  const git = systemGit();
  add('git', !!git, git ? `Git ${git}` : NO_GIT, bringsGit());
  const failed = named.install ? await bringAll(tell, Boolean(named.again && !named.engines)) : [];
  const engineFailed = named.install && named.engines && enginePins ? await bringEngines(tell, !!named.again) : [];
  const has = {};
  for (const p of Object.keys(PARTS)) {
    const w = wrong(p), why = failed.find((f) => f.where === p);
    has[p] = !w;
    add(p, !w && !why, why ? `${PARTS[p].name} could not be brought: ${why.what}` : w ? `${PARTS[p].name} ${w}` : PARTS[p].name, why?.fix ?? 'Run: orc doctor --install');
  }
  const hasEngine = {};
  if (named.engines) {
    if (!enginePins) add('engines', false, `orc has no optional Firefox or WebKit builds for ${systemName}`, ENGINE_SYSTEMS);
    else for (const p of Object.keys(ENGINES)) {
      const w = wrongEngine(p), why = engineFailed.find((f) => f.where === p);
      hasEngine[p] = !w;
      add(p, !w && !why, why ? `${ENGINES[p].name} could not be brought: ${why.what}` : w ? `${ENGINES[p].name} ${w}` : ENGINES[p].name, why?.fix ?? 'Run: orc doctor --install --engines');
    }
  }
  // Whatever goes wrong in here is this computer's state and an answer, not a crash of orc.
  const proof = async (name, work) => { try { return [name, true, await work()]; } catch (e) { return [name, false, e.name === 'Stopped' ? e.message : `it broke: ${e.message.split('\n')[0]}`, e.fix ?? ANEW, true, e.where ? `${name} (${e.where})` : name]; } };
  const engineProofs = named.engines && enginePins ? Object.keys(ENGINES).filter((p) => has.playwright && hasEngine[p]).map((p) => proof(`opens-${p}`, () => opensEngine(p))) : [];
  for (const t of await Promise.all([has.blood && has.llvm && proof('builds', builds), has.playwright && has.browser && proof('draws', draws), ...engineProofs])) if (t) add(...t);
  try {
    const limit = limitOf(), done = named.clean ? tidy({ limit, all: true }) : null, now = look(), goes = chosen(now, limit, { all: true });
    if (done) tell(inShort(done, limit));
    const most = Number.isFinite(limit) ? ` of at most ${limit} GB` : ', without a limit', off = goes.reduce((n, s) => n + s.bytes, 0);
    cache = { bytes: now.bytes, ...(shares() && { most: true }), limit: Number.isFinite(limit) ? limit : null, folders: now.stores.length, others: now.others, ...(done && { removed: done.removed }), goes: goes.map(({ folder, bytes, gone }) => ({ folder, bytes, gone })) };
    add('cache', true, `Blood keeps ${size(now.bytes)}${most} for ${now.stores.length} folders${goes.length ? `. orc doctor --clean would remove ${size(off)} of ${goes.length} folders, ${goes.filter((s) => s.gone).length} of them deleted ones` : ''}${now.others ? `. ${now.others} more without a note that orc made them are not counted and never touched` : ''}${linked() ? '. The way to it leads through a link, so orc leaves it alone' : ''}${shares() ? `. ${LESS}` : ''}`);
  } catch (e) { add('cache', false, e.message, e.fix ?? `Look whether ${HOME} may be written to.`); }
  const clang = judgeClang(), uses = "orc make, orc move and a game's own unit tests";
  const dropped = Object.entries(process.env).some(([k, v]) => (WINDOWS ? k.toUpperCase() : k) === 'BLOOD_CC' && v)
    ? '. BLOOD_CC is set in this shell, and orc drops it; put the clang you want first on PATH' : '';
  add('clang', clang.ok, `${clang.ok ? `${clang.found} of this computer, for ${uses}` : `${clang.found ? `${clang.found} of this computer is older than ${clang.floor} (needs ${clang.need})` : `this computer has no ${clang.need}`}. Only ${uses} need it: ${installs('clang')}`}${dropped}`, '', false);
  return answer();
}
