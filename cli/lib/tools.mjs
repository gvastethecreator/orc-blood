// The pinned programs: Blood, the part of LLVM that turns its output into WebAssembly, Playwright, and the browser it
// drives. All of them, and what they keep, lie in one folder for all games of a computer: never in a game, never in the
// system. Each is one file from its maker, and its SHA-256 stands here.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { afterBuild, working } from './cache.mjs';
import { ofWindows, program } from './find.mjs';
import { inLine } from './line.mjs';
import { WINDOWS, move, remove, removeFile } from './move.mjs';
import { mayWrite, stopped, tell } from './say.mjs';
import { unzip } from './unzip.mjs';

export const BLOOD = '0.0.29';
const LLVM = '35.0', PLAYWRIGHT = '1.66.1', CHROME = '161.0.8219.4';      // LLVM: wasi-sdk's number; it holds LLVM 23.1.6
const FIREFOX = '162.0.1', WEBKIT = '27.2';      // optional engines matching Playwright 1.66.1's browsers.json (rev 1589, 2413)
export const systemName = `${process.platform}-${process.arch}`;
/** Where programs of this computer's user keep their data: on Windows not the part that goes along to other computers. */
const DATA = process.env.XDG_DATA_HOME || (WINDOWS ? process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData/Local') : path.join(os.homedir(), '.local/share'));
export const HOME = path.resolve(process.env.ORC_HOME || path.join(DATA, 'orc-blood'));
export const SYSTEMS = `${systemName === 'darwin-x64' ? 'Blood has no build for Intel Macs yet. ' : ''}Use Linux on x86-64, a Mac with Apple silicon, or Windows on x86-64.`;
export const ENGINE_SYSTEMS = 'Optional Firefox and WebKit browser-host checks are pinned for Linux on x86-64.';

// To change a version, change its number and sums here (for Blood also in every workspace.blood), and run all tests
// before and after. Playwright says in its browsers.json which Chrome it was made for.
const playwright = { url: `https://registry.npmjs.org/playwright-core/-/playwright-core-${PLAYWRIGHT}.tgz`, sha: '278b23535e0c0047aba3e773dc6733320afcc029d045664ee56b6e0d272ec743' };
const system = ([bloodHost, bloodSha], [llvmHost, llvmSha], [chromeHost, chromeSha]) => ({
  blood: { url: `https://github.com/anomalyco/blood/releases/download/v${BLOOD}/blood-${BLOOD}-${bloodHost}.${bloodHost.startsWith('windows') ? 'zip' : 'tar.gz'}`, sha: bloodSha },
  llvm: { url: `https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-${LLVM.split('.')[0]}/wasi-sdk-${LLVM}-${llvmHost}.tar.gz`, sha: llvmSha },
  playwright,
  browser: { url: `https://storage.googleapis.com/chrome-for-testing-public/${CHROME}/${chromeHost}/chrome-headless-shell-${chromeHost}.zip`, sha: chromeSha },
});
export const pins = {
  'linux-x64': system(['linux-x86_64', '9b79537d6096747979ea1d63d92a14aacd4a041ab8e1b4c6e8e74329ab421083'], ['x86_64-linux', '92848e3c1e3ba924d88489232ab916af7e7ff143ae9dd5f0e437ee0ba4e88d72'], ['linux64', '5a72bbd73f9031eaca95a604d8e0c2a88286bf35109f2036928ca28c0152a430']),
  'win32-x64': system(['windows-x86_64', 'd171ec135ccffc0ef69a218c25bcb349578775ad614adc26799cbc832d1388bb'], ['x86_64-windows', '1b7b1a913800d15a033e70ec0d2ea5809023e683e08d0d57fd88c752545935ab'], ['win64', '2a8b03eba5c794105abffad9547d80c92264b30057a6191925bfe45e582234f3']),
  'darwin-arm64': system(['macos-arm64', 'f9d08c66232ecf20ac9b57653e9556fd1f21e956e72cae2ba7cf829e303e7e86'], ['arm64-macos', '257b6c4cf1fa06006418c59e7c53a5ccf7d7020a8f18698ddef5550c17db3109'], ['mac-arm64', 'e83e1a940a6cda44cdc72a07c85da0452997723018761cf560de28cb7d3535c7']),
}[systemName];

// Optional browsers for checking the browser host outside Chrome. Fetched only into ORC_HOME when asked, like Chrome,
// and never packed into this repository or any game.
export const enginePins = {
  'linux-x64': {
    firefox: { url: 'https://cdn.playwright.dev/dbazure/download/playwright/builds/firefox/1589/firefox-ubuntu-24.04.zip', sha: '9f77ed29d3605342ea3af5d9a39b900ca6d187ab56bd7dd2f0fcbbadc7d06324' },
    webkit: { url: 'https://cdn.playwright.dev/dbazure/download/playwright/builds/webkit/2413/webkit-ubuntu-24.04.zip', sha: '16c5b6a01d0208bb79e554f0d18d43099c98530ad0598f3b594e71e759c801ea' },
  },
}[systemName];

// Windows has its programs under other names, and LLVM's archive for it holds each one whole instead of links to one.
const exe = (f) => (WINDOWS ? `${f}.exe` : f), size = (elsewhere, windows) => (WINDOWS ? windows : elsewhere);
const all = (f) => f, inside = (f) => f.slice(f.indexOf('/') + 1) || null;
export const PARTS = {
  blood: { name: `Blood ${BLOOD}`, folder: `blood-${BLOOD}`, programs: [WINDOWS ? 'bin/blood.exe' : 'blood'], size: size('137 MB', '117 MB'), wanted: all },
  // Of wasi-sdk only clang, the linker and their libraries: 560 MB would lie there otherwise.
  llvm: { name: 'clang and wasm-ld for WebAssembly (LLVM 23.1.6)', folder: `llvm-${LLVM}`, programs: [exe('bin/clang'), exe('bin/wasm-ld')], size: size('195 MB', '674 MB'), wanted: (f) => (/^[^/]+\/(bin\/(clang|clang-\d+|lld|wasm-ld|clang\.exe|wasm-ld\.exe|libxml2\.dll)|lib\/lib(LLVM|clang-cpp|edit|xml2)[^/]*\.(so|dylib)[^/]*|VERSION)$/.test(f) ? inside(f) : null) },
  playwright: { name: `Playwright ${PLAYWRIGHT}`, folder: `playwright-core-${PLAYWRIGHT}`, programs: [], needs: ['index.mjs', 'cli.js', 'package.json'], size: '3 MB', wanted: inside },
  browser: { name: `Chrome ${CHROME} without a window`, folder: `chrome-headless-shell-${CHROME}`, programs: [exe('chrome-headless-shell')], size: size('138 MB', '146 MB'), wanted: inside },
};
export const ENGINES = {
  firefox: { name: `Firefox ${FIREFOX} without a window`, folder: `firefox-${FIREFOX}`, programs: ['firefox/firefox'], size: '121 MB', wanted: all },
  // Headless WebKit on Linux runs through WPE; leave minibrowser-gtk out (147 MB unused).
  webkit: { name: `WebKit ${WEBKIT} (Safari's engine) without a window`, folder: `webkit-${WEBKIT}`, programs: ['minibrowser-wpe/bin/MiniBrowser', 'minibrowser-wpe/bin/WPEWebProcess', 'minibrowser-wpe/bin/WPENetworkProcess', 'minibrowser-wpe/bin/WPEGPUProcess'], needs: ['minibrowser-wpe/lib/libWPEWebKit-2.0.so.1', 'pw_run.sh'], size: '115 MB', wanted: (f) => (/^(minibrowser-wpe\/|pw_run\.sh$|protocol\.json$)/.test(f) ? f : null), links: true },
};
export const folderOf = (part) => path.join(HOME, PARTS[part].folder);
export const programOf = (part, name = PARTS[part].programs[0]) => path.join(folderOf(part), name);
export const engineFolderOf = (name) => path.join(HOME, ENGINES[name].folder);
export const engineProgramOf = (name, prog = ENGINES[name].programs[0]) => path.join(engineFolderOf(name), prog);

const STAMP = '.orc.json';
/** What is wrong with an unpacked part: null when every file is there in its full size and the programs may run. */
export function wrongWith(folder, { programs = [], needs = [] }, sha) {
  let stamp;
  try { stamp = JSON.parse(fs.readFileSync(path.join(folder, STAMP), 'utf8')); } catch { return fs.existsSync(folder) ? 'is not whole' : 'is not here'; }
  if (stamp.sha !== sha) return 'is another version';
  for (const f of [...programs, ...needs]) if (!Object.hasOwn(stamp.files ?? {}, f)) return `is not whole: ${f} is missing`;
  for (const [f, size] of Object.entries(stamp.files)) {
    const s = fs.statSync(path.join(folder, f), { throwIfNoEntry: false });
    if (!s) return `is damaged: ${f} is gone`;
    if (s.size !== size) return `is damaged: ${f} has ${s.size} bytes instead of ${size}`;
  }
  for (const f of programs) try { fs.accessSync(path.join(folder, f), fs.constants.X_OK); } catch { return `is damaged: ${f} may not be run`; }
  return null;
}
export const wrong = (part) => wrongWith(folderOf(part), PARTS[part], pins[part].sha);
export const wrongEngine = (name) => (enginePins?.[name] ? wrongWith(engineFolderOf(name), ENGINES[name], enginePins[name].sha) : 'is not pinned for this system');
/** What stands beside an unpacked part: which version it is, and its files. */
export const stampOf = (part) => fs.readFileSync(path.join(folderOf(part), STAMP));
/** Stops with a word when Blood, or what it needs for a browser, isn't there whole. */
export function haveBlood({ wasm = false } = {}) {
  if (!pins) throw stopped(`orc knows no Blood for ${systemName}`, SYSTEMS, 'system');
  for (const part of wasm ? ['blood', 'llvm'] : ['blood']) { const w = wrong(part); if (w) throw stopped(`${PARTS[part].name} ${w}`, 'Run: orc doctor --install', part); }
}

/** Brings `file`. What is there of it from the last time stays, and it goes on from there: an agent often ends a command
 *  after two minutes, and on a slow line it would never come to the end. */
async function download(url, file, sha, tell, patience, name) {
  const host = new URL(url).host, stop = new AbortController();
  let late, sum = crypto.createHash('sha256'), got = 0;
  // Not a limit for the whole file: a slow line may take its time, a dead one may not.
  const moves = () => { clearTimeout(late); late = setTimeout(() => stop.abort(), patience); };
  if (fs.existsSync(file)) for await (const bytes of fs.createReadStream(file)) { sum.update(bytes); got += bytes.length; }
  if (got && sum.copy().digest('hex') === sha) return;
  try {
    moves();
    const ask = (from) => fetch(url, { redirect: 'follow', signal: stop.signal, headers: { 'accept-encoding': 'identity', ...(from && { range: `bytes=${from}-` }) } });
    let answer = await ask(got);
    if (got && answer.status === 416) { await answer.body?.cancel(); answer = await ask(0); }      // more is there than the file has
    if (!answer.ok) throw stopped(`${url} answered ${answer.status}`, 'Try again later. If it stays so, the file was taken away at its source.');
    const goesOn = got > 0 && answer.status === 206 && (answer.headers.get('content-range') ?? '').startsWith(`bytes ${got}-`);
    if (!goesOn) { got = 0; sum = crypto.createHash('sha256'); }
    const rest = Number(answer.headers.get('content-length')) || 0, size = rest && got + rest;      // 0: the server doesn't say it
    let told = Math.floor(got / size * 4) / 4 || 0, spoke = Date.now();
    if (goesOn) tell(size ? `  ${name}: goes on at ${Math.floor(got / size * 100)}%` : `  ${name}: goes on where it stopped`);
    await pipeline(Readable.fromWeb(answer.body), new Transform({
      transform(bytes, _, next) {
        moves();
        sum.update(bytes);
        got += bytes.length;
        // Every quarter, and on a slow line twice a minute, so that nobody takes it for dead.
        if (size && (got / size >= told + 0.25 || Date.now() - spoke > 30000)) { told = Math.floor(got / size * 4) / 4; spoke = Date.now(); tell(`  ${name}: ${Math.floor(got / size * 100)}%`); }
        next(null, bytes);
      },
    }), fs.createWriteStream(file, { flags: goesOn ? 'a' : 'w' }), { signal: stop.signal });
  } catch (e) {
    const again = 'Check the network and run the same command again. It goes on where it stopped.';
    if (e.name === 'Stopped') throw e;
    if (stop.signal.aborted) throw stopped(`${host} sent nothing for ${patience / 1000} seconds`, again);
    if (['ENOSPC', 'EACCES', 'EROFS', 'EDQUOT'].includes(e.code)) {
      removeFile(file);      // else it would hold the last room itself
      throw stopped(`the file from ${host} can't be written: ${e.code}`, `Make room in ${path.dirname(file)} and let it be written to, or name another folder in ORC_HOME.`);
    }
    throw stopped(`${host} can't be reached: ${e.cause?.code ?? e.code ?? e.message}`, again);
  } finally { clearTimeout(late); }
  if (sum.digest('hex') === sha) return;
  removeFile(file);
  throw stopped(`the file from ${url} is not the one that was pinned (its SHA-256 differs)`, 'Do not use it. Run the command again; if it stays so, somebody changed the file at its source.');
}
// Windows brings its own. Another one that lies before it on the path, such as Git's, takes C: for the name of a computer.
export const TAR = WINDOWS ? ofWindows('tar') : 'tar';
const tar = (...a) => {
  const r = spawnSync(TAR, a, { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.error?.code === 'ENOENT') throw stopped('this computer has no tar', WINDOWS ? 'Windows brings one itself, since version 1803 of Windows 10. Run Windows Update.' : `Run: ${installs('tar')}`);
  if (r.status !== 0) throw stopped(`tar can't unpack it: ${r.error?.message ?? r.stderr.trim().split(/\r?\n/).at(-1)}`, 'Make room on the disk and run the same command again.');
  return r.stdout;
};

/** What has come of a packed file so far, beside the folders of the parts. */
const partOf = (sha) => `.part-${sha.slice(0, 16)}`;
const DAY = 24 * 60 * 60 * 1000;
/** Clears away what a killed install left in orc's own folder: half-unpacked parts, and pieces of files that nobody wants
 *  any more. Only what lay untouched for a day: two sandboxes with process numbers of their own don't see each other in the
 *  line, so what is young may belong to an install that still runs. Of a link the link itself goes, never what it leads to. */
export function sweep(home, wanted) {
  for (const f of fs.readdirSync(home)) {
    if (!f.startsWith('.new-') && !(f.startsWith('.part-') && !wanted.some((sha) => f === partOf(sha)))) continue;
    const it = path.join(home, f), about = fs.lstatSync(it, { throwIfNoEntry: false });
    if (about && Date.now() - about.mtimeMs > DAY) remove(it);
  }
}

/** Fetches a part into `folder`. Only for whoever is in line for the folder above it. */
export async function fetchPart(folder, part, { url, sha }, tell, patience = 60000) {
  const above = path.dirname(folder);
  fs.mkdirSync(above, { recursive: true });
  tell(`fetching ${part.name}, ${part.size}`);
  const packed = path.join(above, partOf(sha));
  await download(url, packed, sha, tell, patience, part.name);
  // Made only now: on a slow line a download may take long, and an old .new-* counts as left behind.
  const stage = fs.mkdtempSync(path.join(above, '.new-')), out = path.join(stage, 'out');
  try {
    fs.mkdirSync(out);
    if (url.endsWith('.zip')) await unzip(packed, out, part.wanted, { links: Boolean(part.links) }).catch((e) => { throw stopped(`${part.name} can't be unpacked: ${e.message}`, 'Make room on the disk and run the same command again.'); });
    else {
      const names = tar('-tzf', packed).split(/\r?\n/).filter((f) => f && !f.endsWith('/') && part.wanted(f)), list = path.join(stage, 'names');
      fs.writeFileSync(list, names.join('\n'));
      tar('-xzf', packed, '-C', out, `--strip-components=${part.wanted === all ? 0 : 1}`, '-T', list);
    }
    const files = Object.fromEntries(fs.readdirSync(out, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory()).map((e) => path.join(e.parentPath, e.name)).map((f) => [path.relative(out, f).split(path.sep).join('/'), fs.statSync(f).size]));
    fs.writeFileSync(path.join(out, STAMP), JSON.stringify({ sha, files }));
    const still = wrongWith(out, part, sha);
    if (still) throw stopped(`${part.name} ${still}, fresh from its source`, 'The file is laid out anew. orc has to be mended.');
    // The old one goes aside first: a crash between these lines leaves none, and never half a one.
    if (fs.existsSync(folder)) move(folder, path.join(stage, 'old'));
    move(out, folder);
    remove(packed);
  } finally { remove(stage); }
}
const allWantedShas = () => [...Object.values(pins ?? {}), ...Object.values(enginePins ?? {})].map((p) => p.sha);
/** Brings what is missing or damaged, side by side; with `again` everything. Gives a problem for each that didn't work. */
export function bringAll(tell, again = false) {
  mayWrite(HOME);
  return inLine(HOME, 'orc doctor --install', async () => {
    const parts = Object.keys(PARTS).filter((p) => again || wrong(p)), size = parts.reduce((n, p) => n + parseInt(PARTS[p].size, 10), 0);
    sweep(HOME, allWantedShas());
    if (size > 20) tell(`${size} MB to fetch, and about twice that on the disk. On a slow line that takes a while: when it is ended early, run it again, and it goes on where it stopped.`);
    const done = await Promise.allSettled(parts.map((p) => fetchPart(folderOf(p), PARTS[p], pins[p], tell)));
    return done.flatMap((r, i) => (r.status === 'fulfilled' ? [] : [{ where: parts[i], what: r.reason.message, fix: r.reason.fix ?? 'Run the same command again.' }]));
  });
}
/** Brings optional Firefox and WebKit builds into ORC_HOME when explicitly asked. Gives a problem for each that didn't work. */
export function bringEngines(tell, again = false, names = Object.keys(ENGINES)) {
  if (!enginePins) throw stopped(`orc has no optional Firefox or WebKit builds for ${systemName}`, ENGINE_SYSTEMS, 'engines');
  mayWrite(HOME);
  return inLine(HOME, 'orc doctor --install --engines', async () => {
    const parts = names.filter((p) => again || wrongEngine(p)), size = parts.reduce((n, p) => n + parseInt(ENGINES[p].size, 10), 0);
    sweep(HOME, allWantedShas());
    if (size > 20) tell(`${size} MB to fetch for optional browser engines, and about twice that on the disk.`);
    const done = await Promise.allSettled(parts.map((p) => fetchPart(engineFolderOf(p), ENGINES[p], enginePins[p], tell)));
    return done.flatMap((r, i) => (r.status === 'fulfilled' ? [] : [{ where: parts[i], what: r.reason.message, fix: r.reason.fix ?? 'Run: orc doctor --install --engines' }]));
  });
}

/** The command that installs a program with this computer's own means. */
export function installs(name, has = (f) => fs.existsSync(f)) {
  if (process.platform === 'darwin') return 'xcode-select --install';
  if (WINDOWS) return name === 'clang' ? 'winget install LLVM.LLVM, and "Desktop development with C++" in Visual Studio\'s installer' : `winget install ${name === 'git' ? 'Git.Git' : name}`;
  for (const [tool, how] of [['apt-get', 'sudo apt-get install -y'], ['dnf', 'sudo dnf install'], ['pacman', 'sudo pacman -S'], ['zypper', 'sudo zypper install'], ['apk', 'sudo apk add']]) if (['/usr/bin', '/bin', '/sbin'].some((d) => has(`${d}/${tool}`))) return `${how} ${name}`;
  return `your system's own way to install ${name}`;
}

/** What Blood says of a clang with a known fault, as a hint. It names a setting that orc doesn't pass on, so the way out is told anew. */
export function clangHints(said) {
  const m = /Clang (\d+(?:\.\d+)*) has a known [^\n]*?upgrade to Clang (\d+(?:\.\d+)*)/i.exec(said);
  return m ? [{ where: 'clang', what: `version ${m[1]} on this computer has a known fault: a program that it builds may reckon wrongly`, fix: `Bring clang ${m[2]} or newer: ${installs('clang')}. Then make it once more` }] : [];
}

/** Whether clang and wasm-ld go together, from what they say about themselves. Blood's release builds hand LLVM's own
 *  format to the linker, and an older linker can't read what a newer clang wrote. */
export function judgeLlvm({ clang, ld, targets }) {
  const c = Number(/clang version (\d+)/.exec(clang)?.[1]), l = Number(/LLD (\d+)/.exec(ld)?.[1]);
  if (!c) return 'clang doesn\'t say its version';
  if (!l) return 'wasm-ld doesn\'t say its version';
  if (l < c) return `wasm-ld is of version ${l} and older than clang, version ${c}, so it can't read what clang writes`;
  if (!/^\s*wasm32\b/m.test(targets)) return 'this clang can\'t write WebAssembly';
  return null;
}
export function llvmTogether() {
  const says = (program, arg) => { const r = spawnSync(programOf('llvm', exe(program)), [arg], { encoding: 'utf8' }); return `${r.stdout ?? ''}${r.stderr ?? ''}${r.error?.message ?? ''}`; };
  return judgeLlvm({ clang: says('bin/clang', '--version'), ld: says('bin/wasm-ld', '--version'), targets: says('bin/clang', '--print-targets') });
}

const MINE = ['BLOOD_JOBS', 'BLOOD_THREADS', 'BLOOD_CACHE_MAX_GB'];
/** What Blood runs with. HOME stays as it is, because Git finds its login there. Settings for Blood that lie around in
 *  this shell stay out: another clang or linker among them must not mix with ours. */
export function bloodEnv({ wasm = false } = {}, from = process.env) {
  const env = Object.fromEntries(Object.entries(from).filter(([k]) => { const name = WINDOWS ? k.toUpperCase() : k; return !name.startsWith('BLOOD_') || MINE.includes(name); }));      // on Windows blood_cc is the same as BLOOD_CC
  Object.assign(env, {
    BLOOD_HOME: path.join(HOME, 'blood-home'),
    BLOOD_CACHE_DIR: path.join(HOME, `cache/blood-${BLOOD}`),
    // Not inside the other one: Blood throws old things out there, and a game's fetched packages would go with them.
    BLOOD_PKG_CACHE: path.join(HOME, `packages/blood-${BLOOD}`),
    // Only for what all folders share. The whole cache has its ceiling in cache.mjs.
    BLOOD_CACHE_MAX_GB: from.BLOOD_CACHE_MAX_GB || '2',
    BLOOD_TOOLCHAIN: 'local',
    BLOOD_CALLS: 'off',
  });
  if (wasm) {
    env.BLOOD_WASM_LD = programOf('llvm', exe('bin/wasm-ld'));
    env.BLOOD_CC = programOf('llvm', exe('bin/clang'));
    // Blood's SIMD builds for WebAssembly get some 16-bit shifts wrong, 0.0.29 too: github.com/anomalyco/blood/issues/4424.
    // Only here: a build for this computer refuses the option.
    env.BLOOD_CPU = '-mno-simd128';
  }
  return env;
}

const KEEPS = ['build', 'test', 'check'];      // what fills the cache
/** Runs Blood in a folder: { code, out, err }. */
export async function runBlood(args, { cwd = process.cwd(), wasm = false } = {}) {
  haveBlood({ wasm });
  const env = bloodEnv({ wasm });
  mayWrite(env.BLOOD_CACHE_DIR);
  // So that nobody who tidies the cache takes this folder's store away meanwhile.
  const mark = await working(cwd, env.BLOOD_CACHE_DIR).catch((e) => { tell(`Blood's cache can't be marked as in use: ${e.message}`); return { runs() {}, ends() {} }; });
  const answer = await new Promise((done, fail) => {
    const child = spawn(programOf('blood'), args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) mark.runs(child.pid);
    const parts = { out: [], err: [] };
    child.stdout.on('data', (d) => parts.out.push(d));
    child.stderr.on('data', (d) => parts.err.push(d));
    const end = () => child.kill();
    process.once('exit', end);
    child.on('error', (e) => { process.off('exit', end); fail(stopped(`Blood can't be started: ${e.code ?? e.message}`, 'Run: orc doctor --install --again', 'blood')); });
    child.on('close', (code, signal) => {
      process.off('exit', end);
      done({ code: code ?? 1, signal, out: Buffer.concat(parts.out).toString(), err: Buffer.concat(parts.err).toString() });
    });
  }).finally(mark.ends);
  if (KEEPS.includes(args.find((a) => !a.startsWith('-')))) afterBuild(cwd, env.BLOOD_CACHE_DIR);
  return answer;
}

/** Git of this computer, or null. Blood fetches with it what package.lock names. On a Mac without Xcode's tools there is a
 *  `git` that only says so. */
export function systemGit() {
  const r = spawnSync(program('git'), ['--version'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim().replace(/^git version /, '') : null;
}
export const NO_GIT = 'this computer has no Git, and a game\'s packages are fetched with it', bringsGit = () => { const how = installs('git'); return /^your /.test(how) ? `Use ${how}.` : `Run: ${how}`; };

const atLeast = (v, min) => {
  const a = String(v).split('.').map(Number), b = String(min).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return true;
};

/** Parses `clang --version` text into `{ major, apple, vendor }`. Rejects Apple LLVM and conflicting banners as `major: 0`. */
export function parseClang(text) {
  const none = { major: 0, apple: false, vendor: '' };
  if (!text || /\bapple llvm version /i.test(text)) return none;
  let found = null;
  for (const line of String(text).split(/\r?\n/)) {
    for (const m of line.matchAll(/(?:^|[\s;,(])(?:(Apple|Homebrew|Debian|Ubuntu)\s+)?clang version (\S*)/gi)) {
      const digits = /^(\d+)/.exec(m[2]);
      if (!digits) return none;
      const vendor = m[1] ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : '';
      const apple = vendor === 'Apple', major = Number(digits[1]);
      if (!found) found = { major, apple, vendor };
      else if (found.major !== major || found.apple !== apple) return none;
    }
  }
  return found ?? none;
}

/** The system's clang: `{ major, apple, vendor }` (`major: 0` when missing or unreadable). Only native builds need it. */
export function systemClang() {
  const r = spawnSync(program('clang'), ['--version'], { encoding: 'utf8' });
  return r.status === 0 ? parseClang(`${r.stdout ?? ''}\n${r.stderr ?? ''}`) : { major: 0, apple: false, vendor: '' };
}

/** Minimum system clang major for `system` and `blood`: Blood 0.0.30+ needs Apple clang 17+ or clang 18+ on non-Windows arm64; else 16+. */
export function clangFloor({ apple = false, system = systemName, blood = BLOOD } = {}) {
  if (atLeast(blood, '0.0.30') && (system === 'darwin-arm64' || system === 'linux-arm64')) return apple ? 17 : 18;
  return 16;
}

/** Whether `clang` meets the floor for `system` and `blood`, with plain words for messages: `{ ok, floor, need, found, major, apple, vendor }`. */
export function judgeClang(clang = systemClang(), { system = systemName, blood = BLOOD } = {}) {
  const arm64 = atLeast(blood, '0.0.30') && (system === 'darwin-arm64' || system === 'linux-arm64');
  const floor = clangFloor({ apple: clang.apple, system, blood });
  const ok = clang.major >= floor;
  const found = clang.major ? `${clang.vendor ? `${clang.vendor} ` : clang.apple ? 'Apple ' : ''}clang ${clang.major}` : '';
  const need = arm64
    ? (system === 'darwin-arm64' ? 'Apple clang 17 (Xcode 16.3+) or clang 18 or newer' : 'clang 18 or newer')
    : 'clang 16 or newer';
  return { ok, floor, need, found, ...clang };
}
