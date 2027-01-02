// The pinned tools: damaged ones, two that fetch at once, a network that is dead or lies, and versions that don't go
// together. Everything here is made up and small; nothing is fetched from outside.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import zlib from 'node:zlib';
import { bringsLibrary } from '../lib/browser.mjs';
import { inLine } from '../lib/line.mjs';
import { BLOOD, clangFloor, clangHints, judgeClang, parseClang, PARTS, TAR, bloodEnv, fetchPart, installs, judgeLlvm, pins, sweep, wrongWith } from '../lib/tools.mjs';
import { unzip } from '../lib/unzip.mjs';
import { WINDOWS, importable, link } from './windows.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-tools-')), ORC = path.join(import.meta.dirname, '../orc.mjs');
after(() => fs.rmSync(root, { recursive: true, force: true }));
let n = 0;
const temp = () => { const d = path.join(root, String(n++)); fs.mkdirSync(d); return d; };
/** A home whose parts look whole to their stamps. `text`: what stands in each file. */
function home(text = '#!/bin/sh\nexit 3\n') {
  const at = temp();
  for (const [part, p] of Object.entries(PARTS)) {
    const files = {};
    for (const f of [...p.programs, ...(p.needs ?? [])]) { const full = path.join(at, p.folder, f); fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, text, { mode: 0o755 }); files[f] = text.length; }
    fs.writeFileSync(path.join(at, p.folder, '.orc.json'), JSON.stringify({ sha: pins[part].sha, files }));
  }
  return at;
}
const doctor = (at, ...args) => { const r = spawnSync(process.execPath, [ORC, 'doctor', '--json', ...args], { encoding: 'utf8', env: { ...process.env, ORC_HOME: at } }); return { code: r.status, json: JSON.parse(r.stdout) }; };
const problem = (r, where) => r.json.problems.find((p) => p.where.startsWith(where));

test('doctor: empty, cut, missing and forbidden programs are each a finding with its part, never a crash', () => {
  const at = home(), file = (part, f) => path.join(at, PARTS[part].folder, f);
  fs.writeFileSync(file('blood', PARTS.blood.programs[0]), '');
  fs.rmSync(file('llvm', PARTS.llvm.programs[0]));
  fs.writeFileSync(file('playwright', 'package.json'), '{"na');
  fs.chmodSync(file('browser', PARTS.browser.programs[0]), 0o644);
  const r = doctor(at);
  assert.equal(r.code, 1);
  assert.match(r.json.checks.find((c) => c.name === 'clang').what, /orc make, orc move and a game's own unit tests/);
  assert.match(problem(r, 'blood').what, /damaged: (blood|bin\/blood\.exe) has 0 bytes/);
  assert.match(problem(r, 'llvm').what, /damaged: bin\/clang(\.exe)? is gone/);
  assert.match(problem(r, 'playwright').what, /damaged: package\.json/);
  if (!WINDOWS) assert.match(problem(r, 'browser').what, /may not be run/);      // there a file has no such mark
  for (const p of r.json.problems) assert.equal(p.fix, 'Run: orc doctor --install');
});

test('doctor: tools of the right size that don\'t work are a finding too, and the way out is not doctor again', () => {
  for (const text of ['#!/bin/sh\nexit 3\n', 'this is no program at all\n']) {
    const r = doctor(home(text));
    assert.equal(r.code, 1, JSON.stringify(r.json));
    for (const name of ['builds', 'draws']) assert.match(problem(r, name).fix, /^Run: orc doctor --install --again$/);
  }
});

test('nothing is written outside ORC_HOME, and nothing of this shell\'s own Blood gets in', () => {
  const from = { HOME: '/somewhere', PATH: '/bin', BLOOD_CC: '/usr/bin/clang-99', BLOOD_WASM_LD: '/old/wasm-ld', BLOOD_CPU: 'x', BLOOD_JOBS: '2' }, native = bloodEnv({}, from), wasm = bloodEnv({ wasm: true }, from);
  assert.equal(native.HOME, '/somewhere', 'Git finds its login there');
  assert.equal(native.BLOOD_JOBS, '2');
  for (const k of ['BLOOD_CC', 'BLOOD_WASM_LD', 'BLOOD_CPU']) assert.ok(!(k in native), k);
  assert.equal(wasm.BLOOD_CPU, '-mno-simd128');
  assert.equal(path.dirname(wasm.BLOOD_CC), path.dirname(wasm.BLOOD_WASM_LD), 'clang and its linker come from one place');
  assert.ok(!`${wasm.BLOOD_PKG_CACHE}/`.startsWith(`${wasm.BLOOD_CACHE_DIR}/`));
  for (const k of ['BLOOD_CACHE_DIR', 'BLOOD_PKG_CACHE']) assert.match(wasm[k], /blood-\d+\.\d+\.\d+$/);
});

test('clang and wasm-ld: an older linker, a clang without WebAssembly, and what says nothing', () => {
  const targets = '  Registered Targets:\n    wasm32 - WebAssembly 32-bit\n', say = (c, l, t = targets) => judgeLlvm({ clang: `clang version ${c}.1.6-wasi-sdk (https://x)`, ld: `LLD ${l}.1.6 (https://x)`, targets: t });
  assert.equal(say(23, 23), null);
  assert.equal(say(22, 23), null);
  assert.match(say(23, 22), /wasm-ld is of version 22 and older than clang, version 23/);
  assert.match(say(23, 23, '    x86-64 - 64-bit\n'), /can't write WebAssembly/);
  assert.match(judgeLlvm({ clang: 'spawnSync ENOENT', ld: 'LLD 23.1.6', targets }), /clang doesn't say/);
  assert.match(judgeLlvm({ clang: 'clang version 23.1.6', ld: '', targets }), /wasm-ld doesn't say/);
});

test('what Blood says of a clang with a fault comes with a way out that orc has', () => {
  const [hint, more] = clangHints('warning: Clang 23.1.6 has a known loop-vectorization miscompile at -O2/-O3; upgrade to Clang 23.1.8+ or set BLOOD_CC to another Clang 16+ driver\nok: built');
  assert.equal(more, undefined);
  assert.match(hint.what, /^version 23\.1\.6 on this computer has a known fault/);
  assert.match(hint.fix, /^Bring clang 23\.1\.8 or newer: /);
  assert.doesNotMatch(JSON.stringify(hint), /BLOOD_CC/);
  assert.deepEqual(clangHints('ok: built made.main'), []);
});

test('system clang banners and floors: Apple, Homebrew, Debian, Ubuntu, upstream, and none', () => {
  const apple16 = 'Apple clang version 16.0.0 (clang-1600.0.26.6)\nTarget: arm64-apple-darwin24.0.0\nThread model: posix\n';
  const apple17 = 'Apple clang version 17.0.0 (clang-1700.0.13.3)\nTarget: arm64-apple-darwin24.4.0\nInstalledDir: /Library/Developer/CommandLineTools/usr/bin\n';
  const brew17 = 'Homebrew clang version 17.0.6\nTarget: arm64-apple-darwin24.0.0\n';
  const brew18 = 'Homebrew clang version 18.1.8\nTarget: arm64-apple-darwin24.0.0\n';
  const deb16 = 'Debian clang version 16.0.6 (15~deb12u1)\nTarget: aarch64-unknown-linux-gnu\n';
  const deb19 = 'Debian clang version 19.1.7 (3~deb12u1)\nTarget: aarch64-unknown-linux-gnu\n';
  const ubu17 = 'Ubuntu clang version 17.0.6 (9ubuntu1)\nTarget: aarch64-unknown-linux-gnu\n';
  const ubu18 = 'Ubuntu clang version 18.1.3 (1ubuntu1)\nTarget: x86_64-pc-linux-gnu\n';
  const up16 = 'clang version 16.0.6\nTarget: x86_64-pc-linux-gnu\n';
  const up15 = 'clang version 15.0.7\nTarget: x86_64-pc-linux-gnu\n';

  assert.deepEqual(parseClang(apple16), { major: 16, apple: true, vendor: 'Apple' });
  assert.deepEqual(parseClang(apple17), { major: 17, apple: true, vendor: 'Apple' });
  assert.deepEqual(parseClang(brew17), { major: 17, apple: false, vendor: 'Homebrew' });
  assert.deepEqual(parseClang(brew18), { major: 18, apple: false, vendor: 'Homebrew' });
  assert.deepEqual(parseClang(deb16), { major: 16, apple: false, vendor: 'Debian' });
  assert.deepEqual(parseClang(deb19), { major: 19, apple: false, vendor: 'Debian' });
  assert.deepEqual(parseClang(ubu17), { major: 17, apple: false, vendor: 'Ubuntu' });
  assert.deepEqual(parseClang(ubu18), { major: 18, apple: false, vendor: 'Ubuntu' });
  assert.deepEqual(parseClang(up16), { major: 16, apple: false, vendor: '' });
  for (const bad of ['', 'gcc (Ubuntu 13.3.0) 13.3.0\n', 'Apple LLVM version 10.0.1 (clang-1001.0.46.4)\n', `${up16}${apple16}`, 'clang version 18.1.3\nclang version 17.0.6\n']) {
    assert.deepEqual(parseClang(bad), { major: 0, apple: false, vendor: '' }, bad);
  }

  // On Blood 0.0.29 nobody's behaviour changes: 16+ passes everywhere, only <16 or missing fails.
  assert.equal(BLOOD, '0.0.29');
  for (const [text, system, want] of [
    [apple16, 'darwin-arm64', true],
    [apple17, 'darwin-arm64', true],
    [brew17, 'darwin-arm64', true],
    [deb16, 'linux-arm64', true],
    [ubu17, 'linux-arm64', true],
    [up16, 'linux-x64', true],
    [up16, 'win32-x64', true],
    [up15, 'linux-x64', false],
    ['', 'darwin-arm64', false],
  ]) {
    const r = judgeClang(parseClang(text), { system, blood: '0.0.29' });
    assert.equal(r.ok, want, `0.0.29 ${system} ${text}`);
    assert.equal(r.floor, 16);
  }

  // On Blood 0.0.30+, non-Windows arm64 requires Apple clang 17+ or upstream clang 18+; others stay at 16+.
  assert.equal(clangFloor({ apple: true, system: 'darwin-arm64', blood: '0.0.30' }), 17);
  assert.equal(clangFloor({ apple: false, system: 'darwin-arm64', blood: '0.0.30' }), 18);
  assert.equal(clangFloor({ apple: false, system: 'linux-arm64', blood: '0.0.30' }), 18);
  assert.equal(clangFloor({ apple: false, system: 'linux-x64', blood: '0.0.30' }), 16);
  assert.equal(clangFloor({ apple: false, system: 'win32-arm64', blood: '0.0.30' }), 16);
  for (const [text, system, want, floor] of [
    [apple16, 'darwin-arm64', false, 17],
    [apple17, 'darwin-arm64', true, 17],
    [brew17, 'darwin-arm64', false, 18],
    [brew18, 'darwin-arm64', true, 18],
    [up16, 'darwin-arm64', false, 18],
    ['', 'darwin-arm64', false, 18],
    [deb16, 'linux-arm64', false, 18],
    [ubu17, 'linux-arm64', false, 18],
    [deb19, 'linux-arm64', true, 18],
    [ubu18, 'linux-arm64', true, 18],
    ['', 'linux-arm64', false, 18],
    [up16, 'linux-x64', true, 16],
    [up15, 'linux-x64', false, 16],
    [up16, 'win32-x64', true, 16],
  ]) {
    const r = judgeClang(parseClang(text), { system, blood: '0.0.30' });
    assert.equal(r.ok, want, `0.0.30 ${system} ${text}`);
    assert.equal(r.floor, floor);
  }
  assert.match(judgeClang(parseClang(apple16), { system: 'darwin-arm64', blood: '0.0.30' }).need, /Apple clang 17.*clang 18/);
  assert.equal(judgeClang({ major: 16, apple: true }, { system: 'darwin-arm64', blood: '0.0.30' }).found, 'Apple clang 16');
});

test('doctor names which clang it found and whose, and notes when BLOOD_CC is set', { skip: WINDOWS && 'no shell script stands for clang on Windows' }, () => {
  const at = temp(), bin = temp(), run = (env = {}) => {
    const r = spawnSync(process.execPath, [ORC, 'doctor', '--json'], { encoding: 'utf8', env: { ...process.env, ORC_HOME: at, PATH: bin, BLOOD_CC: '', ...env } });
    return JSON.parse(r.stdout).checks.find((c) => c.name === 'clang');
  };
  const miss = run();
  assert.equal(miss.ok, false);
  assert.match(miss.what, /no clang 16 or newer/);
  assert.doesNotMatch(miss.what, /BLOOD_CC/);

  for (const [banner, label] of [
    ['Apple clang version 16.0.0 (clang-1600.0.26.6)', 'Apple clang 16'],
    ['Homebrew clang version 18.1.8', 'Homebrew clang 18'],
    ['Debian clang version 19.1.7 (3~deb12u1)', 'Debian clang 19'],
    ['Ubuntu clang version 18.1.3 (1ubuntu1)', 'Ubuntu clang 18'],
  ]) {
    fs.writeFileSync(path.join(bin, 'clang'), `#!/bin/sh\necho '${banner}'\n`, { mode: 0o755 });
    const c = run();
    assert.equal(c.ok, true, banner);
    assert.match(c.what, new RegExp(`^${label} of this computer, for orc make`));
    assert.doesNotMatch(c.what, /BLOOD_CC/);
  }
  const withCc = run({ BLOOD_CC: '/opt/homebrew/opt/llvm/bin/clang' });
  assert.equal(withCc.ok, true);
  assert.match(withCc.what, /BLOOD_CC is set in this shell, and orc drops it/);

  fs.writeFileSync(path.join(bin, 'clang'), '#!/bin/sh\necho "Apple clang version 15.0.0 (clang-1500.0.40.1)"\n', { mode: 0o755 });
  const old = run();
  assert.equal(old.ok, false);
  assert.match(old.what, /^Apple clang 15 of this computer is older than 16 \(needs clang 16 or newer\)/);
});

test('the way out is a command of this computer', { skip: process.platform !== 'linux' && 'only for Linux' }, () => {
  const only = (f) => (x) => x === f;
  assert.equal(installs('clang', only('/usr/bin/apt-get')), 'sudo apt-get install -y clang');
  assert.equal(installs('clang', only('/usr/bin/dnf')), 'sudo dnf install clang');
  assert.equal(installs('clang', only('/usr/bin/pacman')), 'sudo pacman -S clang');
  assert.match(bringsLibrary('libx.so.1', only('/usr/bin/apt-get')), /install-deps chromium-headless-shell$/);
  assert.match(bringsLibrary('libx.so.1', only('/usr/bin/dnf')), /dnf provides '\*\/libx\.so\.1'/);
});

// A small part, packed as the real ones are.
const packed = (() => {
  const at = temp(), top = path.join(at, 'tool-1');
  fs.mkdirSync(path.join(top, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(top, 'bin/tool'), '#!/bin/sh\necho works\n', { mode: 0o755 });
  fs.writeFileSync(path.join(top, 'more'), crypto.randomBytes(200000));
  spawnSync(TAR, ['-czf', path.join(at, 'p.tar.gz'), '-C', at, 'tool-1']);
  return fs.readFileSync(path.join(at, 'p.tar.gz'));
})();
const sha = crypto.createHash('sha256').update(packed).digest('hex'), PART = { name: 'Tool 1', size: 'small', programs: ['bin/tool'], wanted: (f) => f.slice(f.indexOf('/') + 1) || null };
const server = http.createServer((ask, answer) => {
  // After a long pause fetch could reuse an idle connection just as the server closes it.
  answer.setHeader('Connection', 'close');
  if (ask.url === '/gone.tar.gz') { answer.statusCode = 404; answer.end(); } else if (ask.url === '/half.tar.gz') { answer.writeHead(200, { 'content-length': packed.length }); answer.write(packed.subarray(0, 1000)); } else if (ask.url === '/silent.tar.gz') { /* no answer at all */ } else answer.end(packed);
});
let base;
before(async () => { await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); base = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.close(); server.closeAllConnections(); });
const quiet = () => {}, piece = `.part-${sha.slice(0, 16)}`;

test('a folder that may not be written to: said in plain words, and nothing is orc\'s fault', { skip: process.getuid?.() === 0 && 'root may write everywhere' }, async () => {
  const at = temp(), locked = path.join(at, 'locked');
  fs.mkdirSync(locked, { mode: 0o555 });
  // For everybody: no new files (WD) and no new folders (AD) in it.
  if (WINDOWS) assert.equal(spawnSync('icacls', [locked, '/deny', '*S-1-1-0:(WD,AD)']).status, 0);
  for (const home of [locked, path.join(locked, 'below')]) {
    const r = spawnSync(process.execPath, [ORC, 'doctor', '--install', '--json'], { encoding: 'utf8', env: { ...process.env, ORC_HOME: home } }), [p] = JSON.parse(r.stdout).problems;
    assert.equal(r.status, 2);
    assert.match(p.what, /orc may not write into .*locked.* \((EACCES|EPERM)\)/);
    assert.match(p.fix, /sandbox.*ORC_HOME/);
    assert.equal(r.stderr, '');
  }
  // Every command that builds or draws goes through the line, orc model and orc doctor in a folder of orc's own.
  await assert.rejects(inLine(locked, 'a test', () => assert.fail('it must not begin')), (e) => e.name === 'Stopped' && /may not write into/.test(e.message));
});

test('fetching: what comes whole is there, and what doesn\'t leaves nothing behind and says why', async () => {
  const at = temp(), to = path.join(at, 'tool');
  for (const [name, sum, what] of [['gone', sha, /answered 404/], ['half', sha, /sent nothing for 0\.3 seconds/], ['silent', sha, /sent nothing for 0\.3 seconds/], ['fine', 'f'.repeat(64), /SHA-256 differs/]]) {
    await assert.rejects(fetchPart(to, PART, { url: `${base}/${name}.tar.gz`, sha: sum }, quiet, 300), (e) => e.name === 'Stopped' && what.test(e.message) && e.fix.length > 10, name);
    // Of a file that broke off, what came stays for the next time. Everything else is gone.
    assert.deepEqual(fs.readdirSync(at), name === 'half' ? [piece] : [], name);
    fs.rmSync(path.join(at, piece), { force: true });
  }
  await assert.rejects(fetchPart(to, PART, { url: 'http://127.0.0.1:1/x.tar.gz', sha }, quiet, 300), /can't be reached/);
  const told = [];
  await fetchPart(to, PART, { url: `${base}/fine.tar.gz`, sha }, (l) => told.push(l));
  assert.equal(wrongWith(to, PART, sha), null);
  assert.equal(told[0], 'fetching Tool 1, small');
  assert.ok(told.length > 1 && told.slice(1).every((l) => /^ {2}Tool 1: \d+%$/.test(l)), 'four come at once, so each line says which it speaks of');
  if (!WINDOWS) assert.equal(spawnSync(path.join(to, 'bin/tool'), { encoding: 'utf8' }).stdout, 'works\n');
  assert.match(wrongWith(to, PART, 'other'), /another version/);
  fs.writeFileSync(path.join(to, 'more'), 'cut');
  assert.match(wrongWith(to, PART, sha), /damaged: more/);
  await fetchPart(to, PART, { url: `${base}/fine.tar.gz`, sha }, quiet);
  assert.equal(wrongWith(to, PART, sha), null, 'a damaged one is replaced');
});

test('fetching goes on where it stopped, begins anew where a server can\'t do that, and trusts only the sum', async () => {
  const at = temp(), to = path.join(at, 'tool'), asked = [], half = packed.length >> 1;
  let can = true, says = true;
  const s = http.createServer((ask, answer) => {
    const from = Number(/^bytes=(\d+)-$/.exec(ask.headers.range ?? '')?.[1] ?? 0);
    asked.push(from);
    if (!can || !from) answer.end(packed);
    else if (from >= packed.length) { answer.statusCode = 416; answer.end(); } else { answer.writeHead(206, { 'content-range': `bytes ${from}-${packed.length - 1}/${packed.length}`, ...(says && { 'content-length': packed.length - from }) }); answer.end(packed.subarray(from)); }
  });
  await new Promise((r) => { s.listen(0, '127.0.0.1', r); });
  const it = { url: `http://127.0.0.1:${s.address().port}/x.tar.gz`, sha };
  try {
    for (const [there, ranges, want, line, length = true] of [
      [packed.subarray(0, half), true, [half], /Tool 1: goes on at (49|50)%/],
      [packed.subarray(0, half), true, [half], /Tool 1: goes on where it stopped$/, false],      // no number is better than a wrong one
      [packed.subarray(0, half), false, [half], /Tool 1: 100%/],
      [packed, true, [], /^fetching/],      // only the unpacking was missing
      [Buffer.concat([packed, packed]), true, [packed.length * 2, 0], /Tool 1: 100%/],
    ]) {
      const told = [];
      can = ranges;
      says = length;
      asked.length = 0;
      fs.writeFileSync(path.join(at, piece), there);
      await fetchPart(to, PART, it, (l) => told.push(l));
      assert.deepEqual(asked, want);
      assert.match(told.join('\n'), line);
      assert.equal(wrongWith(to, PART, sha), null);
      assert.deepEqual(fs.readdirSync(at), ['tool']);
    }
    // Something else lies there: then the sum doesn't fit, it goes, and the next time all of it comes.
    can = true;
    fs.writeFileSync(path.join(at, piece), crypto.randomBytes(half));
    await assert.rejects(fetchPart(to, PART, it, quiet), /SHA-256 differs/);
    assert.deepEqual(fs.readdirSync(at), ['tool']);
  } finally { s.close(); s.closeAllConnections(); }
});

/** As if it had lain there for two days. Of a link it is the link itself. */
const old = (file) => { const then = Date.now() / 1000 - 2 * 24 * 60 * 60; fs.lutimesSync(file, then, then); };

test('what a killed install left goes after a day: young pieces, the piece to go on with, and all else stay', () => {
  const at = temp(), put = (...names) => { for (const f of names) { fs.mkdirSync(path.dirname(path.join(at, f)), { recursive: true }); fs.writeFileSync(path.join(at, f), ''); } };
  put('.new-old/packed', '.new-young/packed', '.part-0123456789abcdef', '.part-fedcba9876543210', piece, 'blood-1/blood', '.orc/line/x');
  for (const f of ['.new-old', '.part-0123456789abcdef', piece, 'blood-1', '.orc']) old(path.join(at, f));
  sweep(at, [sha]);
  assert.deepEqual(fs.readdirSync(at).sort(), ['.new-young', '.orc', '.part-fedcba9876543210', piece, 'blood-1'].sort());
});

test('of a link the sweep takes the link and never what it leads to', () => {
  const at = temp(), far = temp();
  fs.mkdirSync(path.join(far, 'folder'));
  for (const f of ['folder/mine', 'file']) fs.writeFileSync(path.join(far, f), 'mine');
  link(path.join(far, 'folder'), path.join(at, '.new-link'));
  link(path.join(far, 'file'), path.join(at, '.part-0123456789abcdef'));
  fs.mkdirSync(path.join(at, '.new-old/out'), { recursive: true });
  link(path.join(far, 'folder'), path.join(at, '.new-old/out/folder'));
  link(path.join(far, 'file'), path.join(at, '.new-old/file'));
  for (const f of fs.readdirSync(at)) old(path.join(at, f));
  sweep(at, [sha]);
  assert.deepEqual(fs.readdirSync(at), []);
  for (const f of ['folder/mine', 'file']) assert.equal(fs.readFileSync(path.join(far, f), 'utf8'), 'mine');
});

test('doctor --install clears nothing while another install is in line, never beyond a link, and what is young not at all', async () => {
  const at = home(), outside = temp(), keep = path.join(outside, 'keep'), left = ['.new-old', '.new-link', '.part-0123456789abcdef'], young = '.new-young';
  fs.writeFileSync(keep, 'mine');
  fs.mkdirSync(path.join(at, '.new-old'));
  link(outside, path.join(at, '.new-old/within'));
  link(outside, path.join(at, '.new-link'));
  if (!link(keep, path.join(at, '.part-0123456789abcdef'))) left.pop();
  for (const f of left) old(path.join(at, f));
  fs.mkdirSync(path.join(at, young));      // of an install in another sandbox, which the line doesn't see
  const there = () => fs.readdirSync(at).filter((f) => [...left, young].includes(f)).sort();
  let ended;
  await inLine(at, 'the first install', async () => {
    const second = spawn(process.execPath, [ORC, 'doctor', '--install', '--json'], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, ORC_HOME: at } });
    ended = new Promise((done) => { second.on('close', done); });
    let said = '';
    await new Promise((done, no) => { second.stderr.on('data', (d) => { said += d; if (/waiting: the first install/.test(said)) done(); }); ended.then(() => no(new Error(`it did not wait: ${said}`))); });
    await new Promise((done) => { setTimeout(done, 500); });
    assert.deepEqual(there(), [...left, young].sort(), 'the first one still works here');
  });
  await ended;
  assert.deepEqual(there(), [young], 'the old ones are gone');
  assert.equal(fs.readFileSync(keep, 'utf8'), 'mine');
});

test('a sweep beside an install that is in the middle of its download takes nothing from it', async () => {
  const at = temp(), to = path.join(at, 'tool'), half = packed.length >> 1;
  let rest, sent;
  const begun = new Promise((r) => { sent = r; });
  const s = http.createServer((_, answer) => { answer.writeHead(200, { 'content-length': packed.length }); answer.write(packed.subarray(0, half), sent); rest = () => answer.end(packed.subarray(half)); });
  await new Promise((r) => { s.listen(0, '127.0.0.1', r); });
  try {
    const install = fetchPart(to, PART, { url: `http://127.0.0.1:${s.address().port}/x.tar.gz`, sha }, quiet);
    install.catch(() => {});      // it is awaited below, also when something else here fails first
    await begun;
    for (let i = 0; i < 200 && !fs.existsSync(path.join(at, piece)); i++) await new Promise((r) => { setTimeout(r, 10); });
    // Nothing here that could grow old while a slow line takes its time: the folder to unpack into comes after the download.
    assert.deepEqual(fs.readdirSync(at), [piece], 'it is in the middle');
    sweep(at, [sha]);
    sweep(at, []);      // as another version would, that wants none of these files
    assert.deepEqual(fs.readdirSync(at), [piece]);
    rest();
    await install;
    assert.equal(wrongWith(to, PART, sha), null);
    assert.deepEqual(fs.readdirSync(at), ['tool']);
  } finally { s.close(); s.closeAllConnections(); }
});

test('fetching: four processes at once, and each finds it whole', async () => {
  const at = temp(), lib = path.join(import.meta.dirname, '../lib');
  const text = `import { inLine } from ${importable(path.join(lib, 'line.mjs'))}; import { fetchPart, wrongWith } from ${importable(path.join(lib, 'tools.mjs'))};
    const part = { name: 'Tool 1', size: 'small', programs: ['bin/tool'], wanted: (f) => f.slice(f.indexOf('/') + 1) || null }, to = ${JSON.stringify(path.join(at, 'tool'))};
    await inLine(${JSON.stringify(at)}, 'install', async () => { if (wrongWith(to, part, '${sha}')) { await fetchPart(to, part, { url: '${base}/fine.tar.gz', sha: '${sha}' }, () => {}); console.log('fetched'); } });
    if (wrongWith(to, part, '${sha}')) process.exit(1);`;
  const all = await Promise.all(Array.from({ length: 4 }, () => new Promise((done) => { const c = spawn(process.execPath, ['--input-type=module', '-e', text], { stdio: ['ignore', 'pipe', 'ignore'] }); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.on('close', (code) => done([code, out])); })));
  assert.deepEqual(all.map((a) => a[0]), [0, 0, 0, 0]);
  assert.equal(all.filter((a) => a[1] === 'fetched\n').length, 1, 'only the first one fetched');
});

/** A zip with one file. */
function zip(name, text, { how = 8, mode = 0o100755 } = {}) {
  const raw = Buffer.from(text), body = how ? zlib.deflateRawSync(raw) : raw, f = Buffer.from(name), local = Buffer.alloc(30), list = Buffer.alloc(46), end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(f.length, 26);
  list.writeUInt32LE(0x02014b50, 0); list.writeUInt16LE(how, 10); list.writeUInt32LE(body.length, 20); list.writeUInt32LE(raw.length, 24); list.writeUInt16LE(f.length, 28); list.writeUInt32LE((mode << 16) >>> 0, 38);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 10); end.writeUInt32LE(30 + f.length + body.length, 16);
  return Buffer.concat([local, f, body, list, f, end]);
}
test('unzip: files and who may run them, and never outside the folder', async () => {
  const at = temp(), file = path.join(at, 'a.zip'), to = path.join(at, 'out'), put = (...a) => { fs.writeFileSync(file, zip(...a)); return unzip(file, to, (f) => f.slice(f.indexOf('/') + 1)); };
  for (const how of [0, 8]) { await put(`top/dir/run${how}`, 'hello hello hello', { how }); const f = path.join(to, `dir/run${how}`); assert.equal(fs.readFileSync(f, 'utf8'), 'hello hello hello'); assert.ok(WINDOWS || fs.statSync(f).mode & 0o100); }
  await assert.rejects(put('top/../../bad', 'x'), /no plain file inside/);
  await assert.rejects(put('top/link', '/etc', { mode: 0o120777 }), /no plain file inside/);
  fs.writeFileSync(file, zip('top/a', 'x').subarray(0, 40));
  await assert.rejects(unzip(file, to), /no zip file/);
});
