#!/usr/bin/env node
// Gives the guard things that it has to refuse and things that it has to let through, in throwaway repos.
// Usage: node tools/guard-test.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const guard = path.join(import.meta.dirname, 'guard.mjs'), hooks = path.join(import.meta.dirname, '../.githooks'), base = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-test-'));
const ME = '1+someone@users.noreply.github.com', WORDS = 'secret castle\nzorgblatt\nz\u00f6rgbl\u00e4tt\nQ7x\nred fox\nonly in texts: q8y\nOnly in text:quillfeather\nwq-4k\nab-ab';
let bad = 0, many = 0;
// Windows links folders for everybody and files only with a special right. The mode of a file says nothing there, and so
// the guard uses no private file with grants.
const WINDOWS = process.platform === 'win32', NOT_THERE = 'on Windows nobody can say';
const link = (to, from) => fs.symlinkSync(to, from, WINDOWS ? 'junction' : undefined);
// Put together here, so that the guard doesn't find them in this very file.
const at = (a, b) => `${a}@${b}`, folder = ['', 'Users', 'somebody', 'x'].join('/'), key = `gh${'p'}_${'a'.repeat(36)}`;

function repo(files, { mail = ME, name = 'a', message = 'one', then } = {}) {
  const dir = fs.mkdtempSync(path.join(base, 'r')), env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: name, GIT_COMMITTER_NAME: name, GIT_AUTHOR_EMAIL: mail, GIT_COMMITTER_EMAIL: mail, ORC_BLOOD_GRANTS: '{}', ORC_BLOOD_PRIVATE_WORDS: WORDS };
  for (const k of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE']) delete env[k];
  const git = (...a) => execFileSync('git', a, { cwd: dir, env, stdio: 'pipe' }).toString().trim();
  const put = (fs_) => { for (const [n, c] of Object.entries(fs_)) { fs.mkdirSync(path.dirname(path.join(dir, n)), { recursive: true }); if (c === null) fs.rmSync(path.join(dir, n)); else fs.writeFileSync(path.join(dir, n), c); } git('add', '-A'); };
  git('init', '-q', '-b', 'main'); put(files);
  const run = (...a) => spawnSync('node', [guard, ...a], { cwd: dir, env, encoding: 'utf8' });
  const staged = run('--staged', '--need-words');
  git('commit', '-q', '-m', message);
  if (then) { put(then); git('commit', '-q', '-m', 'two'); }
  return { dir, env, run, git, staged, all: run('--need-words') };
}
function want(name, r, code, text) {
  many += 1;
  const said = r.stdout + r.stderr, ok = r.status === code && (!text || said.includes(text)) && !/castle|zorgblatt|z\u00f6rgbl|Q7x|q8y|quillfeather|wq-?4k/i.test(said.normalize('NFC'));      // it never says the word
  if (!ok) { bad += 1; console.log(`FAIL ${name}: exit ${r.status}, wanted ${code}${text ? ` with "${text}"` : ''}\n${said}`); } else console.log(`ok   ${name}`);
}
const both = (name, files, code, text, o) => { const r = repo(files, o); want(`${name}, before the commit`, r.staged, code, text); want(`${name}, in the history`, r.all, code, text); };

try {
  both('plain text', { 'a.md': `Write to ${at('you', 'example.com')}, or clone ${at('git', 'github.com')}:a/b. picture${at('', '2x.png')}` }, 0);
  both('a mail address', { 'a.md': `x\n${at('jo.doe', 'mail.example-company.com')}` }, 1, 'a.md:2: a mail address');
  both('a folder of a computer', { 'a.mjs': `open('${folder}')` }, 1, 'a folder of somebody');
  both('an access key', { 'a.json': `"${key}"` }, 1, 'an access key');
  both('a private word', { 'a.blood': 'let secret_castle = 1' }, 1, 'line 1 of the list');
  both('a private word in capitals', { 'a.wgsl': '// ZorgBlatt' }, 1, 'line 2 of the list');
  both('a private word as a file name', { 'zorgblatt.md': 'x' }, 1, 'line 2 of the list');
  both('a picture without a licence', { 'a.png': Buffer.from([1, 0, 2]) }, 1, 'tools/files.json');
  both('a picture with one', { 'a.png': Buffer.from([1, 0, 2]), 'tools/files.json': '{"a.png":{"from":"made here","licence":"MIT"}}' }, 0);
  both('a program that calls itself text', { 'a.md': Buffer.from([65, 0, 66]) }, 1, 'not a kind of text file');
  both('a large file', { 'a.txt': 'x'.repeat(1100000) }, 1, 'over 1 MB');
  both('an address of one\'s own', { 'a.md': 'x' }, 1, 'hidden one', { mail: at('jo', 'home.example-company.com') });
  want('a word that a later commit took out', repo({ 'a.md': 'zorgblatt' }, { then: { 'a.md': 'fine' } }).all, 1, 'line 2 of the list');
  want('a file that a later commit took out', repo({ 'a.md': 'x', 'b.md': 'zorgblatt' }, { then: { 'b.md': null } }).all, 1, 'line 2 of the list');
  want('a private word in an old message', repo({ 'a.md': 'x' }, { message: 'for the Secret-Castle' }).all, 1, 'line 1 of the list');
  const r = repo({ 'a.md': 'x' });
  fs.writeFileSync(path.join(r.dir, 'm'), 'about zorgblatt\n# comment'); want('a private word in the next message', r.run('--message', 'm'), 1, 'message');
  fs.mkdirSync(path.join(r.dir, 'out')); want('an empty built folder', r.run('--built', 'out'), 2);
  fs.writeFileSync(path.join(r.dir, 'out/game.wasm'), Buffer.concat([Buffer.from([0, 255]), Buffer.from('zorgblatt')])); want('a private word in a built game', r.run('--built', 'out'), 1, 'line 2 of the list');
  fs.writeFileSync(path.join(r.dir, 'out/game.wasm'), Buffer.from([0, 255, 3])); want('a clean built game', r.run('--built', 'out'), 0);
  const none = { ...r.env, ORC_BLOOD_PRIVATE_WORDS: '', HOME: r.dir, USERPROFILE: r.dir };
  want('no list, but it is needed', spawnSync('node', [guard, '--need-words'], { cwd: r.dir, env: none, encoding: 'utf8' }), 2, 'no list');
  want('no list says so', spawnSync('node', [guard], { cwd: r.dir, env: none, encoding: 'utf8' }), 0, 'not checked');

  // What the first review got past it (26 December 2026), in its order.
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), swap = (s) => Buffer.from(s, 'utf16le').swap16();
  const chunk = (kind, data) => { const h = Buffer.alloc(8); h.writeUInt32BE(data.length); h.write(kind, 4); return Buffer.concat([h, data, Buffer.alloc(4)]); };
  const listed = (name, entry = {}) => ({ 'tools/files.json': JSON.stringify({ [name]: { from: 'made here', licence: 'MIT OR Apache-2.0', ...entry } }) });
  const built = (name, files, code, text) => { const d = fs.mkdtempSync(path.join(base, 'b')); for (const [n, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, n)), { recursive: true }); fs.writeFileSync(path.join(d, n), c); } want(`${name}, in a built game`, r.run('--built', d), code, text); return d; };

  // 1: letters beyond English
  both('a word with other letters', { 'a.md': 'Z\u00d6RGBL\u00c4TT' }, 1, 'line 3 of the list');
  both('one whose letters are put together', { 'a.md': 'zo\u0308rgbla\u0308tt' }, 1, 'line 3 of the list');
  both('one in an old encoding', { 'a.md': Buffer.from('z\u00f6rgbl\u00e4tt', 'latin1') }, 1, 'line 3 of the list');
  built('a word with other letters', { 'a.wasm': Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from('z\u00f6rgbl\u00e4tt')]) }, 1, 'line 3 of the list');
  { const q = repo({ 'a.md': 'x' }), id = q.git('hash-object', '-w', 'a.md'); q.git('config', 'core.precomposeunicode', 'false'); q.git('update-index', '--add', '--cacheinfo', `100644,${id},zo\u0308rgbla\u0308tt.md`); want('a file\'s name whose letters are put together', q.run('--staged'), 1, 'line 3 of the list'); }

  // 2: branches, tags, notes, merged tags, and the way out
  { const q = repo({ 'a.md': 'x' }); q.git('tag', '-a', 'v1', '-m', 'for the secret castle'); want('a tag\'s words', q.run(), 1, 'tag '); }
  { const q = repo({ 'a.md': 'x' }); q.env.GIT_COMMITTER_EMAIL = at('jo', 'home.example-company.com'); q.git('tag', '-a', 'v1', '-m', 'fine'); want('a tagger\'s address', q.run(), 1, 'hidden one'); }
  { const q = repo({ 'a.md': 'x' }); q.git('tag', '-a', 'v1', '-m', 'fine'); want('a good tag', q.run(), 0, '1 signed'); }
  { const q = repo({ 'a.md': 'x' }); q.git('branch', 'zorgblatt-things'); want('a branch\'s name', q.run(), 1, 'line 2 of the list'); }
  // What was clean on one branch is searched on another as soon as anything is different there: its line in the list, its name, or what it is.
  for (const [what, here, there, says] of [
    ['whose line in the list is missing there', { 'a.md': 'No G' + 'PL-3.0 here.', ...listed('a.md', { mentions: 'says what we don\'t take' }) }, { 'tools/files.json': '{}' }, 'a licence we can\'t take'],
    ['under a private name there', { 'a.md': 'x' }, { 'zorgblatt.md': 'x' }, 'line 2 of the list'], ['with one word more there', { 'a.md': 'fine' }, { 'a.md': 'fine, Q7x' }, 'line 4 of the list']]) for (const first of ['aa', 'zz']) {
    const q = repo(here); q.git('switch', '-qc', first); for (const [n, c] of Object.entries(there)) { fs.mkdirSync(path.dirname(path.join(q.dir, n)), { recursive: true }); fs.writeFileSync(path.join(q.dir, n), c); } q.git('add', '-A'); q.git('commit', '-qm', 'b'); q.git('switch', '-q', 'main');
    want(`a clean file, ${what}, ${first === 'aa' ? 'before' : 'behind'} the clean branch`, q.run('--need-words'), 1, says);
  }
  // And the same bytes in a place where they aren't allowed: another file, another branch, a name, a commit's words. Found each time, whatever was clean before it.
  { const mail = at('old', 'company-x.com'), line = `by ${mail}`, fine = { 'm.md': line, ...listed('m.md', { addresses: [mail] }) }, side = (q, branch, name, text, message = 'b') => { q.git('switch', '-qc', branch); if (name) fs.writeFileSync(path.join(q.dir, name), text); q.git('add', '-A'); q.git('commit', '-q', '--allow-empty', '-m', message); q.git('switch', '-q', 'main'); };
    for (const first of ['aa', 'zz']) for (const [what, args, says] of [['in another file', ['n.md', line], 'n.md:1: a mail address'], ['in a file without its line in the list', ['tools/files.json', '{}'], 'm.md:1: a mail address'], ['in a commit\'s words', [null, null, line], 'itself:'], ['as a name', [line, 'x'], 'name of']]) {
      const q = repo(fine); want(`an allowed address, ${what}: clean at first`, q.all, 0); fs.rmSync(path.join(q.dir, '.git/guard-clean'), { force: true });
      side(q, first, ...args); want(`an allowed address, and the same ${what} on a branch ${first}`, q.run('--need-words'), 1, says); want(`and once more, with its memory: ${what}, ${first}`, q.run('--need-words'), 1, says);
      side(q, `${first}2`, 'z.md', 'fine'); want(`and with one branch more: ${what}, ${first}`, q.run('--need-words'), 1, says); }
  }
  // A number too large for JavaScript is a yes in the list, null is a no: one doesn't make the other clean, in the first run or in the second.
  for (const [word, text, says] of [['large', 'x'.repeat(1100000), 'over 1 MB'], ['mentions', 'No G' + 'PL-3.0 here.', 'a licence we can\'t take']]) for (const yes of [true, false]) {
    const line = (v) => JSON.stringify({ 'a.md': { from: 'made here', licence: 'MIT OR Apache-2.0', [word]: 'HERE' } }).replace('"HERE"', v), list = (v) => ({ 'tools/files.json': line(v) });
    const q = repo({ 'a.md': text, ...list(yes ? '1e999' : 'null') }); q.git('switch', '-qc', 'b'); fs.writeFileSync(path.join(q.dir, 'tools/files.json'), line(yes ? 'null' : '1e999')); q.git('commit', '-qam', 'b'); if (yes) q.git('switch', '-q', 'main');
    fs.rmSync(path.join(q.dir, '.git/guard-clean'), { force: true });
    for (const run of ['first', 'second']) want(`${word}: 1e999 on ${yes ? 'main' : 'a branch'} and null on the other, ${run} run`, q.run('--need-words'), 1, says);
  }
  // And a text that is written like such a number isn't taken for one: where a picture comes from has to be a text.
  for (const text of ['nInfinity', 'number Infinity', 'Infinity', 'null']) for (const yes of [true, false]) {
    const line = (from) => JSON.stringify({ 'a.png': { from: 'HERE', licence: 'MIT' } }).replace('"HERE"', from), said = JSON.stringify(text);
    const q = repo({ 'a.png': Buffer.from([0, 1]), 'THIRD-PARTY-NOTICES.md': 'a.png', 'tools/files.json': line(yes ? said : '1e999') }); q.git('switch', '-qc', 'b'); fs.writeFileSync(path.join(q.dir, 'tools/files.json'), line(yes ? '1e999' : said)); q.git('commit', '-qam', 'b'); if (yes) q.git('switch', '-q', 'main');
    fs.rmSync(path.join(q.dir, '.git/guard-clean'), { force: true });
    for (const run of ['first', 'second']) want(`from: "${text}" on ${yes ? 'main' : 'a branch'} and 1e999 on the other, ${run} run`, q.run('--need-words'), 1, 'not a kind of text file we know');
  }
  // Many branches with the same files take little longer than one.
  { const q = repo(Object.fromEntries([1, 2, 3].map((n) => [`${n}.md`, 'a few fine words, and more of them\n'.repeat(25000 + n)]))), clean = () => fs.rmSync(path.join(q.dir, '.git/guard-clean'), { force: true });
    clean(); const t0 = Date.now(); want('one branch with long texts', q.run('--need-words'), 0); const one = Date.now() - t0;
    for (let i = 0; i < 40; i++) q.git('update-ref', `refs/heads/b${i}`, q.git('commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', `b${i}`));
    clean(); const t1 = Date.now(), r = q.run('--need-words'), many40 = Date.now() - t1; want('forty more branches with them', r, 0);
    want(`the forty more are no longer work (${one} ms, then ${many40} ms)`, { status: many40 < one * 10 ? 0 : 1, stdout: '', stderr: '' }, 0); }
  { const q = repo({ 'a.md': 'x' }); q.git('switch', '-qc', 'other'); fs.writeFileSync(path.join(q.dir, 'b.md'), 'zorgblatt'); q.git('add', 'b.md'); q.git('commit', '-qm', 'b'); q.git('switch', '-q', 'main'); want('a file on another branch', q.run(), 1, 'line 2 of the list'); }
  { const q = repo({ 'a.md': 'x' }); q.git('notes', 'add', '-m', 'fine'); want('Git notes', q.run(), 1, 'Git notes'); }
  { const q = repo({ 'a.md': 'x' }), raw = q.git('cat-file', 'commit', 'HEAD').split('\n'), i = raw.findIndex((l) => l.startsWith('committer')) + 1;
    raw.splice(i, 0, `mergetag object ${q.git('rev-parse', 'HEAD')}`, ' type commit', ' tag t', ` tagger a <${ME}> 1 +0000`, ' ', ' about zorgblatt');
    fs.writeFileSync(path.join(q.dir, 'c'), `${raw.join('\n')}\n`); q.git('update-ref', 'refs/heads/main', q.git('hash-object', '-t', 'commit', '-w', 'c')); want('a merged tag\'s words inside a commit', q.run(), 1, 'line 2 of the list'); }
  { // the hooks themselves, with a repo to push to
    const q = repo({ 'a.md': 'x', 'tools/guard.mjs': fs.readFileSync(guard), 'tools/check-copied.mjs': fs.readFileSync(path.join(import.meta.dirname, 'check-copied.mjs')), 'tools/files.json': '{}', 'packages/copied.json': '{}' }), far = fs.mkdtempSync(path.join(base, 'far')), go = (...a) => spawnSync('git', a, { cwd: q.dir, env: q.env, encoding: 'utf8' });
    q.git('init', '-q', '--bare', far); q.git('remote', 'add', 'far', far); q.git('config', 'core.hooksPath', hooks);
    want('pushing what is clean', go('push', '-q', 'far', 'main'), 0);
    const clean = q.git('rev-parse', 'HEAD');
    q.git('switch', '-qc', 'side'); fs.writeFileSync(path.join(q.dir, 'b.md'), 'zorgblatt'); q.git('add', 'b.md'); want('committing with the hook', go('commit', '-qm', 'b'), 1, 'line 2 of the list');
    q.git('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'b'); const leak = q.git('rev-parse', 'HEAD'); q.git('switch', '-q', 'main'); fs.writeFileSync(path.join(q.dir, 'c.md'), 'c'); q.git('add', 'c.md'); q.git('commit', '-qm', 'c');
    want('merging it', go('merge', '-q', '--no-edit', 'side'), 1, 'line 2 of the list'); go('merge', '--abort');
    q.git('cherry-pick', leak); want('pushing after a cherry-pick, which no hook sees', go('push', '-q', 'far', 'main'), 1, 'line 2 of the list');
    q.git('reset', '-q', '--hard', clean); q.git('branch', '-qD', 'side');
    { q.git('switch', '-qc', 'hand'); fs.mkdirSync(path.join(q.dir, 'packages/a')); fs.writeFileSync(path.join(q.dir, 'packages/a/x.blood'), 'x'); q.git('add', '-A'); q.git('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'hand'); q.git('switch', '-q', 'main'); want('pushing another branch with a package changed by hand', go('push', '-q', 'far', 'hand'), 1, 'packages/a isn\'t in'); want('and main beside it', go('push', '-q', 'far', 'main'), 0); q.git('branch', '-qD', 'hand'); }
    want('pushing a commit that no branch has', go('push', '-q', 'far', `${leak}:refs/heads/x`), 1, 'line 2 of the list');
    want('pushing under a private name', go('push', '-q', 'far', 'main:refs/heads/zorgblatt'), 1, 'the name it gets there');
    { const blob = q.git('rev-parse', `${leak}:b.md`); want('pushing a bare file', go('push', '-q', 'far', `${blob}:refs/tags/x`), 1, 'no commit'); }
    q.git('--git-dir', far, 'update-ref', 'refs/heads/zorgblatt', clean); want('deleting a private name there', go('push', '-q', 'far', '--delete', 'zorgblatt'), 0);
    { q.git('commit', '-q', '--allow-empty', '-m', 'about apples'); want('a clean history, remembered', q.run(), 0); want('a new word looks at everything again', spawnSync('node', [guard, '--need-words'], { cwd: q.dir, env: { ...q.env, ORC_BLOOD_PRIVATE_WORDS: 'apples' }, encoding: 'utf8' }), 1, 'line 1 of the list'); q.git('reset', '-q', '--hard', clean); }
    want('nothing of that arrived', { status: 0, stdout: q.git('--git-dir', far, 'for-each-ref', '--format=%(refname) %(objectname)') === `refs/heads/main ${clean}` ? 'only the clean one' : 'something else', stderr: '' }, 0, 'only the clean one');
  }

  { const q = repo({ 'a.md': 'x' }); q.git('switch', '-qc', 's'); q.git('commit', '-q', '--allow-empty', '-m', 's'); q.git('switch', '-q', 'main'); q.git('commit', '-q', '--allow-empty', '-m', 'm'); q.git('merge', '-q', '--no-commit', '--no-ff', 's'); fs.writeFileSync(path.join(q.dir, 'only-here.md'), 'zorgblatt'); q.git('add', '-A'); q.git('commit', '-qm', 'merged'); q.git('rm', '-q', 'only-here.md'); q.git('commit', '-qm', 'gone'); want('what only a merge brought', q.run(), 1, 'line 2 of the list'); }
  { const q = repo({ 'a.png': Buffer.from([1, 0, 2]), 'tools/files.json': '{"a.png":{"from":"made here","licence":"MIT"}}' }, { then: { 'tools/files.json': '{}' } }); want('a picture that lost its line in a later commit', q.run(), 1, 'a.png: not a kind'); }

  // 3: two bytes a letter, and packed files
  const all4 = [['with UTF-16', Buffer.from('zorgblatt', 'utf16le')], ['with UTF-16 the other way', swap('zorgblatt')], ['with UTF-16 at an odd place', Buffer.concat([Buffer.from([7]), Buffer.from('zorgblatt', 'utf16le')])], ['packed with gzip', zlib.gzipSync('zorgblatt')], ['packed twice', zlib.gzipSync(zlib.gzipSync('zorgblatt'))]];
  for (const [n, c] of all4) { both(`a file ${n}`, { 'a.bin': c, ...listed('a.bin') }, 1, 'line 2 of the list'); built(`a file ${n}`, { 'a.bin': c }, 1, 'line 2 of the list'); }
  built('a file packed with Brotli', { 'a.wasm.br': zlib.brotliCompressSync(Buffer.from('zorgblatt')) }, 1, 'line 2 of the list');
  built('packed words in a picture', { 'a.png': Buffer.concat([PNG, chunk('zTXt', Buffer.concat([Buffer.from('k\0\0'), zlib.deflateSync('zorgblatt')]))]) }, 1, 'line 2 of the list');
  built('packed words of the other kind', { 'a.png': Buffer.concat([PNG, chunk('iTXt', Buffer.concat([Buffer.from('k\0\x01\0en\0k\0'), zlib.deflateSync('zorgblatt')]))]) }, 1, 'line 2 of the list');
  built('a zip', { 'a.zip': Buffer.from([0x50, 0x4b, 3, 4, 0, 0]) }, 1, 'an archive');
  built('a gzip file that is broken', { 'a.gz': Buffer.from([0x1f, 0x8b, 1, 2]) }, 1, 'can\'t be opened');
  { const noise = Buffer.alloc(3 << 20); let x = 1; for (let i = 0; i < noise.length; i++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; noise[i] = x >>> 16; } built('three megabytes of noise', { 'a.bin': noise }, 0); }

  // 4: lines that begin with #
  fs.writeFileSync(path.join(r.dir, 'm'), 'fine\n# zorgblatt'); want('a line with # in a message', r.run('--message', 'm'), 1, 'line 2 of the list');

  // 5: names, and private words in a hidden address
  both('a private word as somebody\'s name', { 'a.md': 'x' }, 1, 'line 2 of the list', { name: 'Zorgblatt' });
  both('one in a hidden address', { 'a.md': 'x' }, 1, 'line 2 of the list', { mail: at('1+zorgblatt', 'users.noreply.github.com') });

  // 6: licences
  const pic = { 'a.png': Buffer.from([1, 0, 2]) };
  both('a picture with an empty licence', { ...pic, ...listed('a.png', { from: ' ', licence: ' ' }) }, 1, 'tools/files.json');
  both('a picture we may not take', { ...pic, ...listed('a.png', { licence: 'GPL-3.0' }) }, 1, 'isn\'t on our list');
  both('a picture by others without a notice', { ...pic, ...listed('a.png', { from: 'somebody', licence: 'MIT' }) }, 1, 'THIRD-PARTY-NOTICES.md');
  both('one with its notice', { ...pic, ...listed('a.png', { from: 'somebody', licence: 'MIT' }), 'THIRD-PARTY-NOTICES.md': '`a.png`: MIT' }, 0);
  both('a program with a foreign licence', { 'a.c': '/* All rights ' + 'reserved. */' }, 1, 'a licence we can\'t take');
  both('a text that only talks about one', { 'a.md': 'No G' + 'PL-3.0 here.', ...listed('a.md', { mentions: 'says what we don\'t take' }) }, 0);
  both('an address that a licence wants kept', { 'a.md': `by ${at('old', 'company-x.com')}`, ...listed('a.md', { addresses: [at('old', 'company-x.com')] }) }, 0);
  both('a folder and a key called addresses', { 'a.md': `${folder} ${key}`, ...listed('a.md', { addresses: [folder, folder.slice(0, -2), key] }) }, 1, 'an access key');
  // The page of licences in a published game, with the list as it is in this repo.
  {
    const [known, ...rest] = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'files.json'), 'utf8'))['publish/licences.html'].addresses, other = at('new', 'company-x.com');
    const as = (sign) => other.replace('@', sign);
    built('the addresses of the licence texts on licences.html', { 'licences.html': `<pre>by &lt;${known}&gt; ${rest.join(' ')}</pre>` }, 0);
    built('an unknown one beside them', { 'licences.html': `<pre>by ${known}\nand ${other}</pre>` }, 1, 'licences.html:2: a mail address');
    for (const sign of ['&#64;', '&#064;', '&#00000064;', '&#x0000040;', `&#${'0'.repeat(5000)}64;`, '&#x40;', '&#X40;', '&commat;', '&#64']) built(`an unknown one written with ${sign}`, { 'licences.html': `by ${known} and ${as(sign)}` }, 1, 'a mail address');
    // An unknown one that is the end of one that may stand there: it must not hide behind it.
    for (const whole of [known, ...rest]) built('an encoded one inside a known one', { 'licences.html': `${whole}\n${whole.slice(1).replace('@', '&#64;')}` }, 1, 'licences.html:2: a mail address');
    built('an encoded one inside one that is always fine', { 'index.html': `<!-- ${at('noreply', 'github.com')} --> ${at('reply', 'github.com').replace('@', '&#64;')}` }, 1, 'index.html:1: a mail address');
    built('a known one, encoded', { 'licences.html': known.replace('@', '&#64;') }, 0);
    built('a known one in another file', { 'main.js': `// ${known}` }, 1, 'main.js:1: a mail address');
    built('a known one with something before it', { 'licences.html': `x${known}` }, 1, 'a mail address');
    // A page of one's own round the game: the page of licences lies one folder down, beside the game, and nowhere else.
    const wasm = Buffer.from([0, 255, 3]), page = `<pre>by &lt;${known}&gt;\n${rest.join(' ')}</pre>`, no = [1, 'a mail address'], down = (name, files, ...what) => built(name, { 'index.html': 'x', ...files }, ...what);
    down('the licence texts one folder down, beside the game', { 'game/game.wasm': wasm, 'game/licences.html': page }, 0);
    down('the same in two games side by side', { 'a/game.wasm': wasm, 'a/licences.html': page, 'b/game.wasm': wasm, 'b/licences.html': page }, 0);
    down('the licence texts two folders down', { 'x/game/game.wasm': wasm, 'x/game/licences.html': page }, ...no);
    down('two folders down, with a game one folder down', { 'x/game.wasm': wasm, 'x/game/game.wasm': wasm, 'x/game/licences.html': page }, ...no);
    down('one folder down without a game', { 'game/licences.html': page }, ...no);
    down('one folder down, the game at the top', { 'game.wasm': wasm, 'game/licences.html': page }, ...no);
    down('one folder down, the game in another folder', { 'a/game.wasm': wasm, 'b/licences.html': page }, ...no);
    down('one folder down, the game a folder deeper', { 'a/game.wasm/x.txt': 'x', 'a/licences.html': page }, ...no);
    for (const n of ['licence.html', 'Licences.html', 'licences.html.txt', 'xlicences.html', 'index.html', 'main.js']) down(`the licence texts as ${n}, beside the game`, { 'game/game.wasm': wasm, [`game/${n}`]: page }, ...no);
    for (const n of ['Game.wasm', 'game.wasm.txt', 'other.wasm']) down(`beside ${n} instead of the game`, { [`game/${n}`]: wasm, 'game/licences.html': page }, ...no);
    down('an unknown address beside them, one folder down', { 'game/game.wasm': wasm, 'game/licences.html': `${page}\n${other}` }, 1, 'game/licences.html:3: a mail address');
    down('an encoded one, one folder down', { 'game/game.wasm': wasm, 'game/licences.html': `${page} ${as('&#64;')}` }, ...no);
    down('a known one with something before it, one folder down', { 'game/game.wasm': wasm, 'game/licences.html': `x${known}` }, ...no);
    for (const [what, line, text] of [['a private word', 'zorgblatt', 'line 2 of the list'], ['a folder', folder, 'a folder of somebody'], ['a key', key, 'an access key']]) down(`${what} on the page one folder down`, { 'game/game.wasm': wasm, 'game/licences.html': `${page}\n${line}` }, 1, text);
    { const d = down('a clean page round a game', { 'game/licences.html': 'x' }, 0); fs.writeFileSync(path.join(d, 'game/licences.html'), page); link(WINDOWS ? r.dir : path.join(r.dir, 'out/game.wasm'), path.join(d, 'game/game.wasm')); want('a link instead of the game beside them', r.run('--built', d), ...no); }
    both('the licence texts one folder down in the repo', { 'game/licences.html': page }, ...no);
    built('a private word written with numbers', { 'index.html': 'z&#111;rgblatt' }, 1, 'line 2 of the list');
    both('an address written with &#64;, in the repo', { 'a.html': as('&#64;') }, 1, 'a mail address');
  }
  both('another one beside it', { 'a.md': `by ${at('old', 'company-x.com')} and ${at('new', 'company-x.com')}`, ...listed('a.md', { addresses: [at('old', 'company-x.com')] }) }, 1, 'a mail address');
  { const q = repo({ ...pic, ...listed('a.png') }); fs.writeFileSync(path.join(q.dir, 'tools/files.json'), '{}'); q.git('add', '-A'); want('a picture that loses its line', q.run('--staged'), 1, 'a.png: not a kind'); }

  // 7 and 8: links, and another repo inside
  { const q = repo({ 'a.md': 'x' }); fs.writeFileSync(path.join(q.dir, 'to'), '/etc/hosts'); q.git('update-index', '--add', '--cacheinfo', `120000,${q.git('hash-object', '-w', 'to')},l.md`); want('a link, before the commit', q.run('--staged'), 1, 'l.md: a link'); q.git('commit', '-qm', 'l'); want('a link, in the history', q.run(), 1, 'l.md: a link'); }
  { const d = built('a clean page', { 'a.html': 'x' }, 0); link(r.dir, path.join(d, 'there')); link(path.join(base, 'nowhere'), path.join(d, 'gone')); want('links in a built game', r.run('--built', d), 1, 'there: a link'); }
  { const q = repo({ 'a.md': 'x' }); q.git('update-index', '--add', '--cacheinfo', `160000,${q.git('rev-parse', 'HEAD')},sub`); want('another repo inside, before the commit', q.run('--staged'), 1, 'another repo'); q.git('commit', '-qm', 's'); want('another repo inside, in the history', q.run(), 1, 'another repo'); }

  // 9: ways to write it
  const A = 'a'.repeat(36), lines = [['a folder in small letters', ['', 'users', 'alice', 'x'].join('/'), 'a folder of'], ['a Windows folder', 'c:' + '\\users\\alice', 'a folder of'], ['an address with an ending', at('alice', 'company-x.com') + '.json', 'a mail address'], ['one like a picture', at('bob', 'company-x.com') + '.png', 'a mail address'],
    ...[`TOKEN_gh${'p'}_${A}`, `key_s${'k'}-${'a1'.repeat(18)}`, `s${'k'}_live_${'a1'.repeat(12)}`, `AS${'IA'}${'A'.repeat(16)}`, `np${'m'}_${A}`, `glp${'at'}-${A}`].map((k) => [`a key like ${k.slice(0, 9)}`, k, 'an access key']), ['a private key block', '-----BEGIN PGP PRIVATE' + ' KEY BLOCK-----', 'a private key'], ['a phrase with a dot', 'secret.castle', 'line 1 of the list'], ['a phrase with a slash', 'secret/castle', 'line 1 of the list'], ['a short word', 'on Q7x.', 'line 4 of the list']];
  lines.forEach(([n, text, says], i) => { fs.writeFileSync(path.join(r.dir, 'm'), text); want(`${n} (${i + 1})`, r.run('--message', 'm'), 1, says); });
  fs.writeFileSync(path.join(r.dir, 'm'), `aQ7xb, q7x, example.com/users/list, ${at('', '2x.png')}, picture${at('', '2x.png')}, react${at('', '18.3.1')}, ${at('icon', '1.5x.svg')}, ${at('kit', '1.2.3-beta.alpha')}, sk_vertex_buffer_layout, mesh_sk_bind_pose_inverse_matrix, .sk-loading-progress-bar-container, sk_joint_matrices_4x4_for_skin`); want('what only looks like it', r.run('--message', 'm'), 0);

  // 10: a private name is never said
  both('a file with a private name and more in it', { 'zorgblatt.md': `mail ${at('alice', 'company-x.com')}` }, 1, '[...].md:1: a mail address');

  // What the second review got past it (notes 4 to 6 of 26 December 2026).
  const old = Buffer.from('z\u00f6rgbl\u00e4tt', 'latin1'), pic8 = (kind, data) => ({ 'a.png': Buffer.concat([PNG, chunk(kind, data)]), ...listed('a.png') });
  // so long that Brotli packs the word's letters and doesn't keep them as they are
  const much = Buffer.from(Array.from({ length: 900 }, (_, i) => `line ${i * 7919 % 1000} of zorg and blatt\n`).join('') + 'zorgblatt'), br = zlib.brotliCompressSync(much);
  want('that test is one: the word doesn\'t stand in the packed bytes', { status: br.includes('zorgblatt') ? 1 : 0, stdout: '', stderr: '' }, 0);
  both('words in a picture, in an old encoding', pic8('tEXt', Buffer.concat([Buffer.from('k\0'), old])), 1, 'line 3 of the list');
  both('packed words in a picture, in an old encoding', pic8('zTXt', Buffer.concat([Buffer.from('k\0\0'), zlib.deflateSync(old)])), 1, 'line 3 of the list');
  both('a short word in a picture', pic8('tEXt', Buffer.from('k\0Q7x')), 1, 'line 4 of the list');
  both('an old encoding between other bytes', { 'a.bin': Buffer.concat([Buffer.from([0, 255, 1]), old, Buffer.from([2])]), ...listed('a.bin') }, 1, 'line 3 of the list');
  for (const [n, c] of [['a.wasm.brotli', br], ['a.wasm.br.gz', zlib.gzipSync(br)], ['a.wasm.brotli.gz', zlib.gzipSync(br)], ['a.WASM.BR', br]]) built(`packed with Brotli as ${n}`, { [n]: c }, 1, 'line 2 of the list');
  built('clean, packed twice', { 'a.js.br.gz': zlib.gzipSync(zlib.brotliCompressSync(Buffer.from('let a = 1'))) }, 0);
  for (const kind of ['wOF2', 'wOFF']) built(`a font as ${kind}`, { 'a.woff2': Buffer.concat([Buffer.from(kind), Buffer.alloc(60)]) }, 1, 'a packed font');
  built('a short word between zeros', { 'a.wasm': Buffer.from('\0\x01\0Q7x\0\x02') }, 1, 'line 4 of the list');
  built('a short word behind its length', { 'a.wasm': Buffer.from([0, 255, 3, ...Buffer.from('Q7x'), 0x7f]) }, 1, 'line 4 of the list');
  built('a short word with two bytes a letter', { 'a.wasm': Buffer.concat([Buffer.from([0, 0]), Buffer.from('Q7x', 'utf16le'), Buffer.from([0, 0])]) }, 1, 'line 4 of the list');
  built('a short word, packed', { 'a.gz': zlib.gzipSync('Q7x\n') }, 1, 'line 4 of the list');
  // Among packed bytes chance writes a short word now and then. Here it is done on purpose: bytes with the word in them that are a whole packed
  // piece and unpack to something without it. A long word chance doesn't write.
  { let x = 7; const any = (n) => Buffer.from(Array.from({ length: n }, () => (x = (Math.imul(x, 1103515245) + 12345) >>> 0) >>> 16 & 255));
    const holds = (text) => { for (;;) { const way = Buffer.concat([Buffer.from([any(1)[0] & 248 | 3]), any(6), text, any(4), Buffer.alloc(3)]); try { const { buffer, engine } = zlib.inflateRawSync(way, { info: true }), used = way.subarray(0, engine.bytesWritten); if (used.includes(text) && !buffer.includes(text.subarray(1, 4))) { const end = Buffer.alloc(8); end.writeUInt32LE(zlib.crc32(buffer)); end.writeUInt32LE(buffer.length, 4); return Buffer.concat([Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 2, 3]), used, end]); } } catch { /* not a packed piece */ } } };
    const short = holds(Buffer.from('\x03Q7x\x7f')), named = Buffer.concat([short.subarray(0, 10), Buffer.from('Q7x\0'), short.subarray(10)]); named[3] = 8;
    built('a short word that chance writes among packed bytes', { 'a.wasm': short, 'b.glb': short }, 0);
    built('a short word in the head of a packed file', { 'a.wasm': named }, 1, 'line 4 of the list');
    built('a short word behind the end of a packed file', { 'a.wasm': Buffer.concat([short, Buffer.from('\0Q7x\0')]) }, 1, 'line 4 of the list');
    built('a short word in the head of a second packed piece', { 'a.wasm': Buffer.concat([zlib.gzipSync('fine'), named]) }, 1, 'line 4 of the list');
    built('a short word among packed bytes that are broken', { 'a.wasm': short.subarray(0, -1) }, 1, 'line 4 of the list');
    built('a long word among packed bytes', { 'a.wasm': holds(Buffer.from('zorgblatt')) }, 1, 'line 2 of the list');
    // A phrase of two short parts is met joined, too: four letters, which chance writes in a megabyte (31 December 2026, a game.wasm and a .glb).
    // Here they stand between two pieces that aren't packed, far from the head and the end; the first is long, so that what follows may point far back.
    const middle = (text, first = 40000, last = 40, said = '') => { const plain = (n) => { const b = Buffer.alloc(n + 4, 7); b.writeUInt16LE(n); b.writeUInt16LE(n ^ 0xffff, 2); return b; }, before = plain(first), behind = plain(last); if (said) before.write(said, 104, 'latin1'); for (;;) { const way = Buffer.concat([Buffer.from([0]), before, Buffer.from([any(1)[0] & 248 | 2]), any(4), text, any(3), behind]); way[way.length - behind.length - 1] &= 7; try { const { buffer, engine } = zlib.inflateRawSync(way, { info: true }); if (engine.bytesWritten === way.length && !buffer.includes(text)) { const end = Buffer.alloc(8); end.writeUInt32LE(zlib.crc32(buffer)); end.writeUInt32LE(buffer.length, 4); return Buffer.concat([Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 2, 3]), way, end]); } } catch { /* not a packed piece */ } } };
    const joined = middle(Buffer.from('Wq4K')), called = Buffer.concat([joined.subarray(0, 10), Buffer.from('wq4k\0'), joined.subarray(10)]); called[3] = 8;
    built('a joined phrase that chance writes among packed bytes', { 'a.wasm': joined, 'b.glb': joined }, 0); built('a joined phrase by chance, and far from it a mark that a page shows as another', { 'a.wasm': middle(Buffer.from('Wq4K'), 40000, 40, '&#7') }, 0);
    built('a joined phrase and in it the beginning of the whole one', { 'a.wasm': middle(Buffer.from('abab-ab')) }, 1, 'line 9 of the list');
    for (const [what, bytes] of [['as it stands in the list', middle(Buffer.from('wq-4k'))], ['with two bytes a letter', middle(Buffer.from('wq4k', 'utf16le'))], ['as a page shows it', middle(Buffer.from('w&#113;4k'))], ['close to the head', middle(Buffer.from('wq4k'), 4)], ['close to the end', middle(Buffer.from('wq4k'), 40000, 8)], ['close to both', holds(Buffer.from('wq4k'))], ['in bytes that are broken', joined.subarray(0, -1)], ['with something behind the end', Buffer.concat([joined, Buffer.from('fine')])], ['in the name of a packed file', called], ['behind the end', Buffer.concat([joined, Buffer.from('\0wq4k\0')])],
      ['in what is packed', zlib.gzipSync(`${'fine\n'.repeat(60)}wq4k${'\nfine'.repeat(60)}`)], ['packed twice', zlib.gzipSync(zlib.gzipSync('it is wq4k\n'))], ['in a file that isn\'t packed', Buffer.concat([Buffer.alloc(60, 7), Buffer.from('wq4k'), Buffer.alloc(60, 7)])]]) built(`a joined phrase ${what}`, { 'a.wasm': bytes }, 1, 'line 8 of the list'); }
  built('a phrase over two lines, packed', { 'a.gz': zlib.gzipSync('red\nfox\n') }, 1, 'line 5 of the list');
  built('a phrase over two lines between other bytes', { 'a.wasm': Buffer.from('\0\x01red\nfox\0') }, 1, 'line 5 of the list');
  // found before those, and still
  built('a phrase with blank lines and an indent', { 'a.wasm': Buffer.from('\0\x01secret\r\n\r\n\r\n castle\0') }, 1, 'line 1 of the list');
  // A page of `orc publish --one-file`: each file is opened, and in its letters every word counts (1 January 2027).
  {
    const page = (bytes, { packed = true, name = 'a.glb', letters = bytes.toString('base64'), end = '</script>' } = {}) => ({ 'index.html': `<p>fine</p>\n<script type="text/plain" data-file="${name}"${packed ? ' data-packed' : ''}>${letters}${end}\n` });
    // Not packed any smaller, so that these letters stand in the page as they are: behind 15 bytes, and three bytes are four letters.
    const spelt = (letters) => zlib.gzipSync(Buffer.from(letters, 'base64'), { level: 0 }), by = spelt('AAA/Q7x+AAAA'), whole = (b) => b.toString('base64');
    if (!whole(by).includes('/Q7x+') || Buffer.from('AAA/Q7x+AAAA', 'base64').includes('Q7x')) throw Error('the short word has to stand in the letters alone');
    built('one-file page: a short word in the letters of a packed file', page(by), 1, 'line 4 of the list');
    // Each file as what its name says, and none that the guard passes by without a word (the second reader, 1 January 2027).
    const shut = 'a file in the page that the guard can\'t open', fine = Buffer.from('fine\n').toString('base64');
    for (const packed of [true, false]) for (const [what, name, text, code, says] of [['a word only for texts, in a text', 'assets/a.json', '"q8y"', 1, 'line 6 of the list'], ['a word only for texts, in no text', 'assets/a.bin', '"q8y"', 0, ''], ['a word in a file with > in its name', 'assets/a>b.json', 'zorgblatt', 1, 'line 2 of the list'], ['a word in a file with < in its name', 'assets/a<b.json', 'zorgblatt', 1, 'line 2 of the list'], ['a word only for texts, & in the name', 'a&amp;b.json', 'q8y', 1, 'line 6 of the list']])
      built(`one-file page: ${what}, ${packed ? 'packed' : 'not packed'}`, page(packed ? zlib.gzipSync(text) : Buffer.from(text), { name, packed }), code, says);
    for (const [what, tag] of [['a line end in the letters', `<script type="text/plain" data-file="a">${fine.slice(0, 4)}\n${fine.slice(4)}</script>`], ['no = at the end', `<script type="text/plain" data-file="a">${fine.replace(/=+$/, '')}</script>`], ['another order', `<script data-file="a" type="text/plain">${fine}</script>`], ['single quotes', `<script type='text/plain' data-file='a'>${fine}</script>`],
      ['a mark with a value', `<script type="text/plain" data-file="a" data-packed="">${fine}</script>`], ['capitals', `<SCRIPT type="text/plain" DATA-FILE="a">${fine}</SCRIPT>`], ['a > in another attribute', `<script title=">" data-file="a">${fine}</script>`], ['a quote that isn\'t one', `<script title=x" data-file=a>${fine}</script>`], ['over two lines', `<script\n data-file="a">${fine}</script>`], ['no end', `<script type="text/plain" data-file="a">${fine}`]]) built(`one-file page, written another way: ${what}`, { 'index.html': `<p>fine</p>\n${tag}\n` }, 1, shut);
    for (const n of ['game.htm', 'game.HTML', 'game.Htm']) { built(`one-file page called ${n}: a word in a packed file`, { [n]: page(zlib.gzipSync('zorgblatt'))['index.html'] }, 1, 'line 2 of the list'); built(`one-file page called ${n}: written another way`, { [n]: `<script data-file="a">${fine}</script>` }, 1, shut); built(`one-file page called ${n}: clean`, { [n]: page(zlib.gzipSync('fine'))['index.html'] }, 0); }
    built('a word only for texts, in a .JSON', { 'a.JSON': 'q8y' }, 1, 'line 6 of the list'); built('a word only for texts, in a .JSON in a page', page(zlib.gzipSync('q8y'), { name: 'a.JSON' }), 1, 'line 6 of the list');
    { const zero = 'a page with a zero byte in it', whole = page(zlib.gzipSync('zorgblatt'))['index.html'];
      for (const [what, bytes] of [['at its end', `${whole}\0`], ['in a comment', `<!-- \0 -->${whole}`], ['and nothing else wrong', '<p>fine</p>\0'], ['two bytes a letter', Buffer.from(`\ufeff${whole}`, 'utf16le')], ['two bytes a letter, the other way', swap(`\ufeff${whole}`)]]) for (const n of ['index.html', 'a.HTM']) built(`a page with a zero byte called ${n}: ${what}`, { [n]: bytes }, 1, zero);
      built('a page with a zero byte in a page', page(zlib.gzipSync('<p>fine</p>\0'), { name: 'b.html' }), 1, zero); built('a zero byte in a file that is no page', { 'a.bin': '<p>fine</p>\0' }, 0); }
    both('a .htm in a repo still needs its line in the list', { 'a.htm': 'fine\n' }, 1, 'not a kind of text file we know');
    built('a page that only speaks of such files', { 'index.html': '<script>for (const e of document.querySelectorAll("script[data-file]")) e.remove();</script>\n' }, 0);
    // Five letters, with the capitals as chance has them, and as somebody writes them. A list of its own, for no word above has five.
    { const five = (name, letters, code, more = {}) => { const d = fs.mkdtempSync(path.join(base, 'f')); fs.mkdirSync(path.join(d, 'out')); fs.writeFileSync(path.join(d, 'out/index.html'), page(more.bytes ?? spelt(letters), more)['index.html']);
        want(`one-file page, five letters: ${name}`, spawnSync('node', [guard, '--built', path.join(d, 'out')], { cwd: r.dir, env: { ...r.env, ORC_BLOOD_PRIVATE_WORDS: 'zorgb' }, encoding: 'utf8' }), code, code ? 'line 1 of the list' : ''); };
      five('capitals as chance has them', 'AAA/zOrGb/AA', 1); five('small ones', 'AAA/zorgb/AA', 1); five('a capital in front', 'AAA/Zorgb/AA', 1); five('capitals only', 'AAA/ZORGB/AA', 1);
      five('as chance has them, in a file that isn\'t packed', 'AAA/zOrGb/AA', 1, { packed: false }); five('as chance has them, in what is packed', '', 1, { bytes: zlib.gzipSync('a zOrGb b') }); five('as chance has them, beside the letters', 'AAAA', 1, { end: '</script> zOrGb' }); }
    built('one-file page: clean, packed and not', { ...page(zlib.gzipSync('fine\n')), ...Object.fromEntries(Object.entries(page(Buffer.from('fine\n'), { packed: false })).map(([, c]) => ['b.html', c])) }, 0);
    for (const [what, file, says] of [['a longer word in a packed file', page(zlib.gzipSync('zorgblatt')), 'line 2 of the list'], ['a short word in a packed file', page(zlib.gzipSync('Q7x\n')), 'line 4 of the list'], ['a word in a file packed twice', page(zlib.gzipSync(zlib.gzipSync('zorgblatt'))), 'line 2 of the list'],
      ['a mail address in a packed file', page(zlib.gzipSync(`by ${at('jo', 'x.de')}\n`))], ['a folder in a packed file', page(zlib.gzipSync(folder)), 'a folder of somebody'], ['a key in a packed file', page(zlib.gzipSync(key))],
      ['a longer word in a file that isn\'t packed', page(Buffer.from('zorgblatt'), { packed: false }), 'line 2 of the list'], ['a short word in a file that isn\'t packed', page(Buffer.from('Q7x\n'), { packed: false }), 'line 4 of the list'], ['a word in a packed file that isn\'t called so', page(zlib.gzipSync('zorgblatt'), { packed: false }), 'line 2 of the list'],
      ['a longer word in the letters', page(spelt('AAA/zorgblatt/AA')), 'line 2 of the list'], ['a short word in the letters of a file that isn\'t packed', page(Buffer.from('AAA/Q7x+AAAA', 'base64'), { packed: false }), 'line 4 of the list'], ['a short word in the letters of a packed file that isn\'t called so', page(by, { packed: false }), 'line 4 of the list'],
      ['a short word in letters that are no gzip file', page(Buffer.from('AAA/Q7x+AAAA', 'base64')), 'line 4 of the list'], ['a short word in letters with something behind the file', page(Buffer.concat([by, Buffer.alloc(3)])), 'line 4 of the list'], ['a short word in letters without an end', page(by, { end: '' }), 'line 4 of the list'],
      ['a short word in the letters of a file with a name in its head', page((() => { const b = Buffer.concat([by.subarray(0, 10), Buffer.from('ab\0'), by.subarray(10)]); b[3] = 8; return b; })()), 'line 4 of the list'], ['a short word beside the letters', page(by, { end: '</script> Q7x' }), 'line 4 of the list'], ['a short word as the file\'s name', page(by, { name: 'Q7x' }), 'line 4 of the list'],
      ['a packed file whose sum is wrong', page((() => { const b = Buffer.from(by); b[b.length - 8] ^= 1; return b; })()), 'can\'t be opened']]) built(`one-file page: ${what}`, file, 1, says);
  }
  built('a phrase with a bit between', { 'a.gz': zlib.gzipSync('my secret\nab\ncastle\n') }, 1, 'line 1 of the list');
  built('what only looks like a short one', { 'a.wasm': Buffer.from('\0aQ7xb\0q7x\0\x04Q7xb\0\x05Q7\0x\0') }, 0);
  // a list or notices that change count for files that don't
  const loses = (name, files, entry, text) => { const q = repo({ ...files, ...listed(Object.keys(files)[0], entry) }); want(`${name}, with its line`, q.staged, 0); fs.writeFileSync(path.join(q.dir, 'tools/files.json'), '{}'); q.git('add', '-A'); want(`${name}, without it`, q.run('--staged'), 1, text); };
  loses('a program that calls itself text', { 'a.md': Buffer.from([65, 0, 66]) }, {}, 'a.md: not a kind');
  loses('a large text', { 'a.txt': 'x'.repeat(1100000) }, { large: 'why' }, 'over 1 MB');
  loses('a text that talks about a licence', { 'a.md': 'No G' + 'PL-3.0 here.' }, { mentions: 'why' }, 'a licence we can\'t take');
  loses('an address that a licence wants kept', { 'a.md': `by ${at('old', 'company-x.com')}` }, { addresses: [at('old', 'company-x.com')] }, 'a mail address');
  { const q = repo({ 'a.md': Buffer.from([65, 0, 66]), ...listed('a.md', { from: 'somebody' }), 'THIRD-PARTY-NOTICES.md': '`a.md`: MIT' }); want('a file by others with its notice', q.staged, 0); fs.writeFileSync(path.join(q.dir, 'THIRD-PARTY-NOTICES.md'), 'nothing'); q.git('add', '-A'); want('one that loses its notice', q.run('--staged'), 1, 'its path isn\'t in'); }
  { const q = repo({ 'a.md': 'x' }); fs.writeFileSync(path.join(q.dir, 'tools-list'), 'x'); fs.mkdirSync(path.join(q.dir, 'tools')); fs.writeFileSync(path.join(q.dir, 'tools/files.json'), '{'); q.git('add', 'tools'); q.git('commit', '-qm', 'broken'); fs.writeFileSync(path.join(q.dir, 'tools/files.json'), '{}'); q.git('add', 'tools'); want('mending a list that couldn\'t be read', q.run('--staged'), 0); }
  for (const other of ['banana.png', 'x/a.png', 'a.png.txt', 'a.png/b', '\u00fca.png', 'my-a.png']) both(`a notice for ${other} is none for a.png`, { ...pic, ...listed('a.png', { from: 'somebody', licence: 'MIT' }), 'THIRD-PARTY-NOTICES.md': `\`${other}\`: MIT` }, 1, 'its path isn\'t in');
  both('a notice at the end of a sentence', { ...pic, ...listed('a.png', { from: 'somebody', licence: 'MIT' }), 'THIRD-PARTY-NOTICES.md': 'MIT is the licence of banana.png and a.png.' }, 0);

  // The mark `only in texts`: lines 6 and 7
  both('a marked word in a text', { 'a.blood': 'let q8y = 1' }, 1, 'line 6 of the list');
  both('a marked long word in a text, in capitals', { 'a.md': 'QuillFeather' }, 1, 'line 7 of the list');
  both('a marked word as a file name', { 'q8y.md': 'x' }, 1, 'line 6 of the list');
  both('a marked word as the name of a file that is no text', { 'q8y.bin': Buffer.from([1, 0]), ...listed('q8y.bin') }, 1, 'line 6 of the list');
  both('a marked word as somebody\'s name', { 'a.md': 'x' }, 1, 'line 6 of the list', { name: 'q8y' });
  both('a marked word written into a picture', pic8('tEXt', Buffer.from('k\0by q8y')), 1, 'line 6 of the list');
  want('a marked word in an old message', repo({ 'a.md': 'x' }, { message: 'for q8y' }).all, 1, 'line 6 of the list');
  fs.writeFileSync(path.join(r.dir, 'm'), 'for q8y'); want('a marked word in the next message', r.run('--message', 'm'), 1, 'line 6 of the list');
  { const q = repo({ 'a.md': 'x' }); q.git('branch', 'q8y'); want('a marked word as a branch', q.run(), 1, 'line 6 of the list'); q.git('branch', '-D', 'q8y'); q.git('tag', '-a', 'v1', '-m', 'for q8y'); want('a marked word in a tag', q.run(), 1, 'line 6 of the list'); }
  built('a marked word in a script', { 'a.js': 'let q8y = 1' }, 1, 'line 6 of the list');
  for (const [n, c] of [['between zeros', Buffer.from('\0\x01\0q8y\0quillfeather\0')], ['among readable ones', Buffer.from('\0\xffa (q8y) and quillfeather\0', 'latin1')], ['with two bytes a letter', Buffer.from('\0q8y\0 quillfeather', 'utf16le')], ['packed', zlib.gzipSync('by q8y\nand quillfeather')]]) both(`marked words ${n}`, { 'a.bin': c, ...listed('a.bin') }, 0);
  both('one without the mark beside them', { 'a.bin': Buffer.from('\0q8y\0Q7x\0'), ...listed('a.bin') }, 1, 'line 4 of the list');
  want('a mark without a word', spawnSync('node', [guard, '--need-words'], { cwd: r.dir, env: { ...r.env, ORC_BLOOD_PRIVATE_WORDS: 'zorgblatt\nonly in texts: ' }, encoding: 'utf8' }), 2, 'line 2 of the list');

  // A grant: one finished folder may say exactly this, in exactly these files
  {
    const page = '<h1>Zorgblatt Quest</h1> <a href="https://zorgblatt.example/">play</a> <img src="pics/zorgblatt.webp">', d = built('a page with private words and no grant', { 'index.html': page }, 1, 'line 2 of the list');
    const g = { folder: d, texts: { 'index.html': { 'Zorgblatt Quest': 2, 'https://zorgblatt.example/': 1, 'pics/zorgblatt.webp': 1 } }, names: ['pics/zorgblatt.webp'] }, put = (n, c) => { fs.mkdirSync(path.dirname(path.join(d, n)), { recursive: true }); fs.writeFileSync(path.join(d, n), c); };
    const go = (grants, ...a) => spawnSync('node', [guard, '--need-words', ...a], { cwd: r.dir, env: { ...r.env, ORC_BLOOD_GRANTS: typeof grants === 'string' ? grants : JSON.stringify(grants) }, encoding: 'utf8' }), use = (x = {}, dir = d) => go({ page: { ...g, ...x } }, '--built', dir, '--grant', 'page');
    put('pics/zorgblatt.webp', Buffer.from([1, 0, 2]));
    want('what the grant gives', use(), 0, '4 finds covered');
    want('the same folder without naming it', go({ page: g }, '--built', d), 1, 'line 2 of the list');
    const page1 = (more, says = 1, n = 'line 2 of the list') => { put('index.html', `${page}\n${more}`); return [use(), says, n]; };
    for (const [n, more] of [['in small letters', 'zorgblatt quest'], ['a part of it', 'Zorgblatt'], ['inside a longer name', 'https://zorgblatt.example/secret'], ['with something before it', 'my-Zorgblatt Quest'], ['with an ending', 'Zorgblatt Quest.exe'], ['written with numbers', 'z&#111;rgblatt'], ['in a comment', '<!-- the zorgblatt repo -->'], ['with a question behind it', 'https://zorgblatt.example/?secret=1'], ['with a mark behind it', 'https://zorgblatt.example/#a'], ['with a port', 'https://zorgblatt.example/:8080']]) want(`the word ${n} is not in the grant`, ...page1(more));
    // Seen as the granted text on the page, but not written so. The count leaves room for one more, so that only the writing is wrong.
    for (const [n, more] of [['a number for a letter', 'Z&#111;rgblatt Quest'], ['a number for its first letter', '&#90;orgblatt Quest'], ['a name for its space', 'Zorgblatt&nbsp;Quest'], ['a letter behind it as a number', 'Zorgblatt Quest&#115;'], ['an ending as a number', 'Zorgblatt Quest&#46;exe'], ['a letter before it as a number', '&#120;Zorgblatt Quest']]) { put('index.html', page.replace('Zorgblatt Quest', more)); want(`${n} is not in the grant`, use(), 1, 'line 2 of the list'); }
    want('other letters written as numbers beside it', ...page1('Tom &amp; Jo, &#169; &commat; all', 0, '4 finds covered'));
    want('the name at the end of a question', ...page1('Do you know Zorgblatt Quest?', 0, '5 finds'));
    want('another word written as a number beside it', ...page1('the s&#101;cret castle', 1, 'line 1 of the list'));
    want('another word', ...page1('the secret castle', 1, 'line 1 of the list'));
    want('a key beside it', ...page1(key, 1, 'an access key'));
    want('an address beside it', ...page1(at('jo', 'zorgblatt.example'), 1, 'a mail address'));
    want('once more, at the end of a sentence', ...page1('This is Zorgblatt Quest.', 0, '5 finds'));
    want('more often than it says', ...page1('Zorgblatt Quest, Zorgblatt Quest', 1, 'index.html:2'));
    want('the address a second time', ...page1('https://zorgblatt.example/', 1, 'index.html:2'));
    put('index.html', page);
    put('other.html', 'Zorgblatt Quest'); want('the same text in another file', use(), 1, 'other.html:1'); fs.rmSync(path.join(d, 'other.html'));
    put('deep/index.html', 'Zorgblatt Quest'); want('a file of that name in another folder', use(), 1, 'deep/index.html:1'); fs.rmSync(path.join(d, 'deep'), { recursive: true });
    put('pics/zorgblatt.png', Buffer.from([1, 0])); want('another file called so', use(), 1, 'name of pics/[...].png'); fs.rmSync(path.join(d, 'pics/zorgblatt.png'));
    put('pics/zorgblatt.webp', Buffer.from('\0by zorgblatt\0')); want('the word inside the picture', use(), 1, 'line 2 of the list');
    want('nor when the picture is in the texts', use({ texts: { ...g.texts, 'pics/zorgblatt.webp': { 'by zorgblatt': 1, zorgblatt: 1 } } }), 1, 'line 2 of the list'); put('pics/zorgblatt.webp', Buffer.from([1, 0, 2]));
    const copy = fs.mkdtempSync(path.join(base, 'c')); fs.cpSync(d, copy, { recursive: true });
    want('a copy of the folder', use({}, copy), 2, 'another folder'); want('a folder inside it', use({}, path.join(d, 'pics')), 2, 'another folder');
    link(d, path.join(base, 'link')); want('a link to the folder', use({}, path.join(base, 'link')), 2, 'another folder'); want('a link to it with a / at the end', use({}, `${path.join(base, 'link')}/`), 2, 'another folder');
    want('a grant for a link', use({ folder: path.join(base, 'link') }), 2, 'another folder'); want('a grant for a link with a / at the end', use({ folder: `${path.join(base, 'link')}/` }), 2, 'another folder');
    want('a grant for a folder that isn\'t there', use({ folder: path.join(base, 'gone') }), 2, 'another folder'); want('the folder with a / at the end', use({}, `${d}/`), 0, '4 finds covered');
    want('an empty grant list doesn\'t fall back to the file', go('', '--built', d, '--grant', 'page'), 2, 'no grants');
    want('two names', go({ page: g, two: g }, '--built', d, '--grant', 'page', '--grant', 'two'), 2, 'not more'); want('two folders', go({ page: g }, '--built', d, '--built', copy, '--grant', 'page'), 2, 'not more');
    want('an unknown name', go({ page: g }, '--built', d, '--grant', 'pag'), 2, 'no grant of that name'); want('a name that every object has', go({ page: g }, '--built', d, '--grant', 'constructor'), 2, 'no grant of that name');
    want('no name', go({ page: g }, '--built', d, '--grant'), 2, 'no grant of that name');
    want('grants that can\'t be read', go('{ "zorgblatt', '--built', d, '--grant', 'page'), 2, 'no grants');
    for (const [n, x] of [['no folder', { folder: undefined }], ['a folder without its beginning', { folder: 'out' }], ['a text by itself', { texts: { 'index.html': 'Zorgblatt Quest' } }], ['a list without numbers', { texts: { 'index.html': ['Zorgblatt Quest'] } }], ['an empty text', { texts: { 'index.html': { '': 1 } } }], ['no real number', { texts: { 'index.html': { 'Zorgblatt Quest': true } } }], ['a letter written as a number', { texts: { 'index.html': { 'Z&#111;rgblatt Quest': 1 } } }], ['a word too many', { all: true }]]) want(`a grant with ${n}`, use(x), 2, 'isn\'t written as');
    // the file itself: yours alone, or nothing
    const house = fs.mkdtempSync(path.join(base, 'h')), file = path.join(house, '.config/orc-blood/grants.json'), { ORC_BLOOD_GRANTS: _, ...env } = r.env, atHome = () => spawnSync('node', [guard, '--need-words', '--built', d, '--grant', 'page'], { cwd: r.dir, env: { ...env, HOME: house, USERPROFILE: house }, encoding: 'utf8' });
    want('no file with grants', atHome(), 2, 'no grants'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ page: g }), { mode: 0o600 });
    if (WINDOWS) want('a file of one\'s own', atHome(), 2, NOT_THERE); else {
    want('a file of one\'s own', atHome(), 0, '4 finds covered');
      for (const mode of [0o640, 0o604, 0o620, 0o602, 0o644]) { fs.chmodSync(file, mode); want(`a file with mode ${mode.toString(8)}`, atHome(), 2, 'chmod 600'); }
      fs.chmodSync(file, 0o600); fs.renameSync(file, `${file}.real`); fs.symlinkSync(`${file}.real`, file); want('a link to such a file', atHome(), 2, 'chmod 600');
    }
    fs.rmSync(file); fs.writeFileSync(file, '{ "zorgblatt', { mode: 0o600 }); want('a broken file', atHome(), 2, WINDOWS ? NOT_THERE : 'no grants');
    // never for the repo, whatever is asked for
    const q = repo({ 'index.html': page, ...listed('x') }), repoGrant = JSON.stringify({ page: { ...g, folder: q.dir } }), ask = (...a) => spawnSync('node', [guard, ...a], { cwd: q.dir, env: { ...q.env, ORC_BLOOD_GRANTS: repoGrant }, encoding: 'utf8', input: '' });
    fs.writeFileSync(path.join(r.dir, 'm'), 'for Zorgblatt Quest'); fs.appendFileSync(path.join(q.dir, 'index.html'), '\n'); q.git('add', '-A');
    for (const a of [[], ['--staged'], ['--push'], ['--message', path.join(r.dir, 'm')]]) { want(`the repo with a grant lying there, ${a[0] ?? 'all of it'}`, ask(...a), 1, 'line 2 of the list'); want(`the repo naming one, ${a[0] ?? 'all of it'}`, ask(...a, '--grant', 'page'), 2, 'only for a finished folder'); want(`the repo naming one beside --built, ${a[0] ?? 'all of it'}`, ask(...a, '--built', q.dir, '--grant', 'page'), 2, a.length ? 'only for a finished folder' : 'never for a repo'); }
    fs.writeFileSync(path.join(r.dir, 'm'), 'all clean'); want('a clean message beside a grant', ask('--message', path.join(r.dir, 'm'), '--built', q.dir, '--grant', 'page'), 2, 'only for a finished folder');
  }

  // The one picture that is shown and given to nobody
  {
    const listedAs = (name, licence) => ({ [name]: Buffer.from([0, 1]), 'tools/files.json': JSON.stringify({ [name]: { from: 'made here', licence } }) }), ours = 'docs/readme/our-game.webp';
    both('the picture that is only shown', listedAs(ours, 'only shown, no licence'), 0);
    for (const [name, licence] of [['docs/readme/other.webp', 'only shown, no licence'], ['our-game.webp', 'only shown, no licence'], ['docs/readme/our-game.webp.png', 'only shown, no licence'], [ours, 'GPL-3.0'], [ours, 'Only shown, no licence'], ['constructor', 'only shown, no licence']]) both(`${name} as ${licence}`, listedAs(name, licence), 1, 'a licence that isn\'t on our list');
  }
  // One line of this repo's README.md: as it stands in the private file, once, there and nowhere else
  {
    const line = '<a href="https://zorgblatt.example">Zorgblatt Quest, early demo</a>', older = '[Zorgblatt Quest](https://zorgblatt.example)', q = repo({ 'README.md': '# Hello\n' }), first = q.git('rev-parse', 'HEAD');
    const gives = (x = {}) => JSON.stringify({ repo: { first, 'README.md': [line], ...x } }), run = (grants, ...a) => spawnSync('node', [guard, '--need-words', ...a], { cwd: q.dir, env: { ...q.env, ORC_BLOOD_GRANTS: grants }, encoding: 'utf8', input: '' });
    const write = (files) => { for (const [n, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(q.dir, n)), { recursive: true }); fs.writeFileSync(path.join(q.dir, n), c); } q.git('add', '-A'); };
    // Staged, in the history and at a push; then the throwaway commit is taken back.
    const three = (n, files, code, text, grants = gives(), message = 'more') => {
      write(files); want(`${n}, for the next commit`, run(grants, '--staged'), message === 'more' ? code : 0, message === 'more' ? text : undefined);
      q.git('commit', '-q', '-m', message); want(`${n}, in the history`, run(grants), code, text); want(`${n}, at a push`, run(grants, '--push'), code, text); q.git('reset', '-q', '--hard', first);
    };
    const readme = (body) => ({ 'README.md': `# Hello\n${body}\nand more\n` }), no = [1, 'line 2 of the list'];
    three('the line in README.md', readme(line), 0);
    three('the line without a grant', readme(line), ...no, '{}');
    three('the line as the last one, without an end', { 'README.md': `# Hello\n${line}` }, 0);
    three('the line beside letters written as numbers', readme(`Tom &amp; Jo &#169;\n${line}`), 0);
    for (const [n, body] of [['a second time', `${line}\n${line}`], ['the name once more', `${line}\nMore about Zorgblatt.`], ['the name without the line', 'Zorgblatt Quest'], ['only a part of it', 'Zorgblatt Quest, early demo'], ['with something behind it', `${line} now`], ['with a space behind it', `${line} `], ['with a space before it', ` ${line}`], ['with the end of a line from Windows', `${line}\r`], ['with another capital', line.replace('Quest', 'quest')], ['with a number for a letter', line.replace('Z', '&#90;')], ['with an address that goes on', line.replace('.example', '.example/more')]]) three(`the line, ${n}`, readme(body), ...no);
    three('another word beside it', readme(`${line}\nthe secret castle`), 1, 'line 1 of the list'); three('a mail address beside it', readme(`${line}\n${at('jo', 'corp.com')}`), 1, 'a mail address');
    for (const n of ['docs/README.md', 'NOTES.md', 'readme.txt', 'README.md.txt', 'starters/README.md']) three(`the line in ${n}`, { [n]: `${line}\n` }, 1, n);
    three('the line in both', { ...readme(line), 'docs/a.md': `${line}\n` }, 1, 'docs/a.md');
    three('the name in a message', readme(line), ...no, gives(), 'the picture of Zorgblatt Quest'); three('the whole line as a message', readme(line), ...no, gives(), line);
    fs.writeFileSync(path.join(r.dir, 'm'), line); want('the line in the next message', run(gives(), '--message', path.join(r.dir, 'm')), ...no);
    three('the name as a file', { ...readme(line), 'zorgblatt.md': 'x' }, 1, 'name of');
    q.git('branch', 'zorgblatt'); want('the name as a branch', run(gives()), ...no); q.git('branch', '-D', 'zorgblatt'); q.git('tag', '-a', 'v1', '-m', line); want('the line in a tag', run(gives()), ...no); q.git('tag', '-d', 'v1');
    // Only for the repo that begins with this commit, and only written as it has to be.
    three('a grant for another repo', readme(line), ...no, gives({ first: 'a'.repeat(40) }));
    for (const [n, x] of [['no first commit', { first: undefined }], ['a short one', { first: first.slice(0, 12) }], ['a line by itself', { 'README.md': line }], ['no line', { 'README.md': [] }], ['two lines in one', { 'README.md': [`${line}\nand more`] }], ['an empty line', { 'README.md': [''] }], ['another file', { 'README.md': [line], 'a.md': [line] }], ['a letter as a number', { 'README.md': [line.replace('Z', '&#90;')] }]]) { write(readme(line)); const k = run(gives(x), '--staged'); want(`${n} in the grant`, k, ...no); want(`${n} in the grant, and it says so`, k, 1, 'isn\'t written as'); q.git('reset', '-q', '--hard', first); }
    write(readme(line)); want('grants that can\'t be read, for the repo', run('{ "zorgblatt', '--staged'), ...no); want('and it says so', run('{ "zorgblatt', '--staged'), 1, 'isn\'t used');
    want('naming it doesn\'t help a folder', run(gives(), '--built', q.dir, '--grant', 'repo'), 2, 'isn\'t written as'); want('nor does it count without a name', run(gives(), '--built', q.dir), ...no); q.git('reset', '-q', '--hard', first);
    // An older version stays in the history, and both together are one too many.
    three('two lines that were there one after the other, both at once', readme(`${older}\n${line}`), ...no, gives({ 'README.md': [older, line] }));
    write(readme(older)); q.git('commit', '-q', '-m', 'two'); write(readme(line)); q.git('commit', '-q', '-m', 'three');
    want('one after the other', run(gives({ 'README.md': [older, line] })), 0); want('and without the older one', run(gives()), ...no); want('what was clean is looked at again without the grant', run('{}'), ...no);
    const copy = path.join(base, 'copy'); execFileSync('git', ['clone', '-q', q.dir, copy], { env: q.env, stdio: 'pipe' }); want('a clone is the same repo', spawnSync('node', [guard, '--need-words'], { cwd: copy, env: { ...q.env, ORC_BLOOD_GRANTS: gives({ 'README.md': [older, line] }) }, encoding: 'utf8' }), 0);
    // The file itself, as it lies in somebody's home
    const house = fs.mkdtempSync(path.join(base, 'h')), file = path.join(house, '.config/orc-blood/grants.json'), { ORC_BLOOD_GRANTS: _, ...env } = q.env, atHome = () => spawnSync('node', [guard, '--need-words'], { cwd: q.dir, env: { ...env, HOME: house, USERPROFILE: house }, encoding: 'utf8' });
    want('no private file', atHome(), ...no); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, gives({ 'README.md': [older, line] }), { mode: 0o600 }); if (!WINDOWS) want('the private file', atHome(), 0);
    fs.chmodSync(file, 0o644); want('one that others can read', atHome(), ...no); want('and it says why', atHome(), 1, WINDOWS ? NOT_THERE : 'chmod 600');
  }
  // Noise: in the points of pictures and in the corners and triangles of models a short word or a strange address stands by chance
  // (27 December 2026, six models). Only there it is passed over, and everything that can hold a text is read as before.
  {
    const short = Buffer.from('\0Q7x\0'), strange = Buffer.from(at('\u014bk', '\u00dfd.\u0446\u0436')), wide = Buffer.from(at('\u4e2d\u6587', '\u5b57\u7b26.\u4e2d\u6587'), 'utf16le'), long = Buffer.from('zorgblatt'), real = Buffer.from(at('jo.doe', 'mail.example-company.com'));
    const seven = (n) => Buffer.alloc(n, 7), text = Buffer.concat([short, Buffer.from(` and ${at('jo', 'x.de')} `), Buffer.from([0])]);
    const chance = Buffer.concat([seven(16), short, seven(9), strange, seven(8), wide, seven(16)]);
    const part = (mark, data) => { const h = Buffer.from([0xff, mark, 0, 0]); h.writeUInt16BE(data.length + 2, 2); return Buffer.concat([h, data]); }, END = Buffer.from([0xff, 0xd9]);
    const FRAME = Buffer.from([8, 0, 64, 0, 64, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]), SCAN = Buffer.from([3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]), TABLES = [part(0xdb, Buffer.alloc(65, 1)), part(0xc4, Buffer.alloc(18, 1))];
    const jpeg = ({ head = [], points = chance, between = [], after = Buffer.alloc(0), frame = FRAME, scan = SCAN, tables = TABLES, end = END } = {}) => Buffer.concat([Buffer.from([0xff, 0xd8]), ...head, ...tables, ...(frame ? [part(0xc2, frame)] : []), part(0xda, scan), points, Buffer.from([0xff, 0, 0xff, 0xd3, 5]), ...between, part(0xda, scan), Buffer.alloc(9, 3), end, after]);
    // A real picture of 200 x 200 points, noisy but not so noisy that it is written down unpacked.
    const SIDE = 200, noisy = (() => { const b = Buffer.alloc(SIDE * (1 + SIDE * 3)); let x = 1; for (let i = 0; i < b.length; i++) { x = Math.imul(x, 1103515245) + 12345 | 0; b[i] = i % (1 + SIDE * 3) ? (x >>> 16) & 63 : 0; } return b; })(), packed = zlib.deflateSync(noisy);
    const size = (w, h, how = [8, 2, 0, 0, 0]) => { const b = Buffer.alloc(13); b.writeUInt32BE(w); b.writeUInt32BE(h, 4); Buffer.from(how).copy(b, 8); return b; };
    const png = ({ more = [], points = packed, after = Buffer.alloc(0), first = size(SIDE, SIDE), last = Buffer.alloc(0) } = {}) => Buffer.concat([PNG, chunk('IHDR', first), ...more, ...[points].flat().map((p) => chunk('IDAT', p)), chunk('IEND', last), after]);
    // So many corners that two letters are the number of one. The word lies in two of their numbers, 0.00001 and 2.
    const CORNERS = 32000, corners = (put = Buffer.from('\0Q7x\0\0@', 'latin1'), where = 301) => { const b = Buffer.alloc(CORNERS * 12); put.copy(b, where); return b; };
    const triangles = (put = Buffer.concat([Buffer.alloc(6), short, Buffer.alloc(9), wide])) => { const b = Buffer.alloc(600); put.copy(b, 60); return b; };
    const glb = ({ picture = jpeg(), index = triangles(), corner = corners(), gap = Buffer.alloc(4), extra = Buffer.alloc(0), name = 'fine', change = () => {}, chunks = [], after = Buffer.alloc(0), stride, short: lie = 0 } = {}) => {
      const full = Buffer.concat([picture, Buffer.alloc((4 - picture.length % 4) % 4), gap]), begin = Buffer.concat([full, Buffer.alloc((4 - full.length % 4) % 4)]), bin = Buffer.concat([begin, index, corner, extra]), at2 = begin.length;
      const j = { asset: { version: '2.0' }, buffers: [{ byteLength: bin.length }], images: [{ bufferView: 0, mimeType: picture[0] === 0xff ? 'image/jpeg' : 'image/png' }], meshes: [{ name, primitives: [{ attributes: { POSITION: 1 }, indices: 0 }] }],
        accessors: [{ bufferView: 1, componentType: 5123, type: 'SCALAR', count: index.length / 2 }, { bufferView: 2, componentType: 5126, type: 'VEC3', count: Math.floor(corner.length / (stride ?? 12)) }],
        bufferViews: [{ buffer: 0, byteLength: picture.length }, { buffer: 0, byteOffset: at2, byteLength: index.length }, { buffer: 0, byteOffset: at2 + index.length, byteLength: corner.length, ...(stride && { byteStride: stride }) }, ...(extra.length ? [{ buffer: 0, byteOffset: at2 + index.length + corner.length, byteLength: extra.length }] : [])] };
      change(j);
      const one = (kind, data) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length); h.write(kind, 4, 'latin1'); return Buffer.concat([h, data]); };
      const all = Buffer.concat([one('JSON', Buffer.from(JSON.stringify(j))), one('BIN\0', bin), ...chunks.map(([k, d]) => one(k, d))]), h = Buffer.from('glTF\x02\0\0\0\0\0\0\0', 'latin1');
      h.writeUInt32LE(all.length + 12 - lie, 8);
      return Buffer.concat([h, all, after]);
    };
    const passes = (name, file, bytes) => built(name, { [file]: bytes }, 0), found = (name, file, bytes, says = 'line 4 of the list') => built(name, { [file]: bytes }, 1, says), odd = 'isn\'t built as a .glb';
    found('the same noise in a file that is no picture', 'a.bin', chance);
    passes('chance in the points of a JPEG', 'a.jpg', jpeg()); passes('chance in a model: its picture, triangles and corners', 'a.glb', glb()); passes('and with a PNG in it', 'a.glb', glb({ picture: png() }));
    // In packed points nobody can put a word by hand, so the word of this case is one that stands there by chance.
    {
      const three = /[!-/:-@]([A-Za-z]{3})[!-/:-@][!-~]/.exec(packed.toString('latin1'))?.[1], put = (file, bytes) => { const d = fs.mkdtempSync(path.join(base, 'b')); fs.writeFileSync(path.join(d, file), bytes); return spawnSync('node', [guard, '--built', d, '--need-words'], { env: { ...r.env, ORC_BLOOD_PRIVATE_WORDS: three }, encoding: 'utf8' }); };
      want('chance in packed points, in a file that is no picture', put('a.bin', packed), 1, 'line 1 of the list'); want('chance in the points of a PNG', put('a.png', png()), 0); want('chance in the points of a model\'s PNG', put('a.glb', glb({ picture: png() })), 0);
      want('the same, but the PNG has other sides than it says', put('a.png', png({ first: size(SIDE, SIDE + 1) })), 1, 'line 1 of the list');
    }
    for (const [what, word, says] of [['a longer word', long, 'line 2 of the list'], ['an address in plain letters', real, 'a mail address'], ['a longer word, two bytes a letter', Buffer.from('zorgblatt', 'utf16le'), 'line 2 of the list'], ['a folder', Buffer.from(folder), 'a folder of somebody']]) {
      found(`${what} in the points of a JPEG`, 'a.jpg', jpeg({ points: word }), says); found(`${what} in the points of a PNG`, 'a.png', png({ points: word }), says);
      found(`${what} in the points of a model's picture`, 'a.glb', glb({ picture: jpeg({ points: word }) }), says); found(`${what} in a model's corners`, 'a.glb', glb({ corner: corners(word) }), says);
      found(`${what} in a model's triangles`, 'a.glb', glb({ index: triangles(word.length % 2 ? Buffer.concat([word, Buffer.alloc(1)]) : word) }), says);
    }
    // Written as a page writes signs. In two bytes a letter, too.
    const CODED = [['a longer word with a coded letter', Buffer.from('&#122;orgblatt'), 'line 2 of the list'], ['a coded address', Buffer.from(at('jo.doe', 'mail.example-company.com').replace('@', '&#64;')), 'a mail address'], ['a coded folder', Buffer.from(folder.replace('/', '&#47;')), 'a folder of somebody'], ['a coded word, two bytes a letter', Buffer.from('zorg&#98;latt', 'utf16le'), 'line 2 of the list']];
    // Films: two pictures in two places, each of a note and two slices, and a track of sound beside them (28 December 2026, a page's film).
    const u32 = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((x, i) => b.writeUInt32BE(x, i * 4)); return b; }, box = (kind, ...inside) => { const d = Buffer.concat(inside); return Buffer.concat([u32(d.length + 8), Buffer.from(kind, 'latin1'), d]); };
    const piece = (kind, data) => Buffer.concat([u32(data.length + 1), Buffer.from([kind]), data]);
    // A picture written into a text: its letters are only its bytes written another way, and four of them write a short word by chance.
    {
      const riff = (body, { more = 0, after = Buffer.alloc(0) } = {}) => { const h = Buffer.from('RIFF\0\0\0\0WEBPVP8 \0\0\0\0', 'latin1'), pad = Buffer.alloc(body.length & 1); h.writeUInt32LE(body.length, 16); h.writeUInt32LE(12 + body.length + pad.length + more, 4); return Buffer.concat([h, body, pad, after]); };
      // 30 bytes of heads, 40 letters: so the letters of `body` stand in the text as they are given.
      const webp = (body, o) => riff(Buffer.concat([Buffer.from([0x10, 0, 0, 0x9d, 1, 0x2a, 8, 0, 8, 0]), body]), o), letters = (x) => Buffer.from(x, 'base64');
      const data = (bytes, kind = 'image/webp') => `data:${kind};base64,${bytes.toString('base64')}`, css = (address) => ({ 'a.css': `.a{background:url(${address})}\n` }), by = 'AAA/Q7x/AAAA', joined = 'AAAAWq4KAAAA', four = 'line 4 of the list', eight = 'line 8 of the list';
      const good = data(webp(letters(by))), lies = (kind, make) => { for (let k = 0; k < 3; k++) { const p = data(make(Buffer.concat([Buffer.alloc(k), letters(joined)])), kind); if (p.includes('Wq4K')) return p; } throw Error('no place for the word'); };
      if (!good.includes('/Q7x/')) throw Error('the word is not in the letters');
      const asPng = (x) => png({ more: [chunk('tIME', x)] }), asJpeg = (x) => jpeg({ head: [part(0xfe, x)], points: seven(20) });
      both('chance letters in a picture in a text', css(good), 0); built('a word of two parts there', css(data(webp(letters(joined)))), 0); built('in a PNG', css(lies('image/png', asPng)), 0); built('in a JPEG', css(lies('image/jpeg', asJpeg)), 0);
      built('two pictures on a page with other signs', { 'index.html': `<p>a &amp; b</p><img src="${good}"><img src="${data(webp(letters(joined)))}">` }, 0);
      both('the same word right behind the picture', css(`${good})Q7x(`), 1, four); built('right before it', css(`Q7x ${good}`), 1, four); built('a word of two parts behind it', css(`${good}/wq4k`), 1, eight); built('and in another line', { 'a.css': `${css(good)['a.css']}/* Q7x */` }, 1, four);
      built('a longer word in the letters', css(data(webp(letters('AAAzorgblatt')))), 1, 'line 2 of the list'); built('one of six letters', css(data(webp(letters('AAAAAAredfox')))), 1, 'line 5 of the list');
      for (const [what, bytes, says] of [['a short word', short, four], ['a long word', long, 'line 2 of the list'], ['an address', real, 'a mail address']]) { built(`${what} in the picture itself`, css(data(webp(Buffer.concat([seven(5), bytes, seven(5)])))), 1, says); built(`${what} in the notes of a PNG in a text`, css(data(png({ more: [chunk('zTXt', Buffer.concat([Buffer.from('k\0\0'), zlib.deflateSync(bytes)]))] }), 'image/png')), 1, says); }
      const w = webp(letters(by));
      for (const [what, address] of [['no picture', data(letters(`AAAA${by}`))], ['bytes behind its end', data(Buffer.concat([w, seven(3)]))], ['bytes behind it that it counts as its own', data(webp(letters(by), { more: 3, after: seven(3) }))], ['a picture cut short', data(w.subarray(0, -3))], ['a picture of another kind than it says', data(w, 'image/png')], ['a GIF', data(w, 'image/gif')], ['a font', data(w, 'font/woff2')], ['a picture without a frame', data(riff(Buffer.concat([seven(10), letters(by)])))],
        ['letters that aren\'t written as they have to be', `${good}=`.replace(/=*$/, '') + (good.endsWith('=') ? '' : 'A')], ['an address that only a browser reads as one', good.replace(':', '&colon;')]]) built(`the word in the letters: ${what}`, css(address), 1, four);
      built('a PNG with bytes behind its end', css(lies('image/png', (x) => Buffer.concat([asPng(x), seven(3)]))), 1, eight); built('a JPEG with bytes behind its end', css(lies('image/jpeg', (x) => Buffer.concat([asJpeg(x), seven(3)]))), 1, eight);
      { const q = repo({ 'a.md': 'a' }); fs.writeFileSync(path.join(q.dir, 'm'), `one ${good}`); want('the letters in a message', q.run('--message', 'm'), 0); }
    }
    const film = ({ slice = chance, note = seven(9), sound = seven(40), title = 'fine', gap = seven(5), after = Buffer.alloc(0), coded = 'avc1', kind = 'vide', lengths = 0xff, looks = seven(3), grow = 0, move = 0, count = 2, twice = false, more = [], long64 = false, avcC = 5, stsd = 8 } = {}) => {
      const picture = (first) => Buffer.concat([piece(6, note), piece(first, seven(30)), ...[slice].flat().map((x) => piece(1, x))]), pictures = [picture(0x65), picture(0x41)], head = box('ftyp', Buffer.from('isom\0\0\x02\0isomavc1', 'latin1'));
      const data = Buffer.concat([pictures[0], gap, pictures[1], sound]), at1 = head.length + 8, at2 = twice ? at1 : at1 + pictures[0].length + gap.length;
      const track = (what, look, sizes, places) => box('trak', box('mdia', box('hdlr', u32(0, 0), Buffer.from(what), Buffer.alloc(13)), box('minf', box('stbl', stsd === 8 ? box('stsd', u32(0, 1), look) : box('stsd', Buffer.alloc(stsd)), box('stsc', u32(0, 1, 1, 1, 1)), box('stsz', u32(0, 0, sizes.length, ...sizes)), box('stco', u32(0, places.length, ...places))))));
      const moov = box('moov', track(kind, box(coded, Buffer.alloc(78), box('avcC', Buffer.from([1, 100, 0, 31, lengths]).subarray(0, avcC), looks)), [pictures[0].length + grow, pictures[1].length].slice(0, count), [at1 + move, at2]), track('soun', box('mp4a', seven(28)), [sound.length], [at1 + data.length - sound.length]), box('udta', Buffer.from(title)));
      return Buffer.concat([head, long64 ? Buffer.concat([u32(1), Buffer.from('mdat'), data]) : box('mdat', data), moov, ...more, after]);
    };
    passes('chance in the slices of a film', 'a.mp4', film()); passes('and in one that is called otherwise', 'a.bin', film());
    for (const [what, word, says] of [['a longer word', long, 'line 2 of the list'], ['an address in plain letters', real, 'a mail address'], ['a longer word, two bytes a letter', Buffer.from('zorgblatt', 'utf16le'), 'line 2 of the list'], ['a folder', Buffer.from(folder), 'a folder of somebody'], ...CODED]) found(`${what} in the slices of a film`, 'a.mp4', film({ slice: Buffer.concat([seven(9), word, seven(9)]) }), says);
    for (const [what, more] of [['its title', { title: '\0Q7x\0' }], ['a note between the slices', { note: short }], ['its sound', { sound: short }], ['between two pictures', { gap: short }], ['how it is coded', { looks: short }], ['a part nobody knows', { more: [box('quUx', short)] }], ['behind its end', { after: short }],
      ['another code than H.264', { coded: 'av01' }], ['a track that is no picture', { kind: 'text' }], ['lengths of another size', { lengths: 0xfd }], ['a picture longer than it is', { grow: 1 }], ['a picture in another place', { move: 1 }], ['fewer pictures than places', { count: 1 }], ['two pictures in one place', { twice: true }], ['data of no length', { long64: true }], ['two lists of tracks', { more: [box('moov')] }],
      ['a head of its code that is too short', { avcC: 4, looks: Buffer.alloc(0) }], ['a list of looks that is too short', { stsd: 4 }],
      ...[['in two bytes a letter', Buffer.from('some words that one can read', 'utf16le')], ['in two bytes, the other half first', Buffer.from('some words that one can read', 'utf16le').swap16()], ['in short lines', Buffer.from('some words\nthat one\r\ncan read\nhere\tand there\n')], ['in other letters', Buffer.from('\u0441\u043b\u043e\u0432\u0430, \u0447\u0442\u043e \u043c\u043e\u0436\u043d\u043e \u043f\u0440\u043e\u0447\u0435\u0441\u0442\u044c')]].map(([how, t]) => [`a slice with a text ${how}`, { slice: Buffer.concat([chance, t]) }]),
      ['a text cut into many slices', { slice: [chance, ...'a text that somebody can read here'.match(/.{1,5}/g).map((x) => Buffer.from(x))] }],
      ['a slice with zeros that a packer never writes', { slice: Buffer.concat([chance, Buffer.from([0, 0, 1]), seven(4)]) }], ['a slice with a text in it', { slice: Buffer.concat([chance, Buffer.from('a text that somebody can read here')]) }]]) found(`a short word in a film: ${what}`, 'a.mp4', film(more));
    // The samples of a sound (31 December 2026, three of the ramen game's): there, too, a short word or a strange address stands by chance.
    {
      const u16 = (...n) => { const b = Buffer.alloc(n.length * 2); n.forEach((x, i) => b.writeUInt16LE(x, i * 2)); return b; }, l32 = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
      const even = (b) => (b.length % 2 ? Buffer.concat([b, seven(1)]) : b), riff = (kind, data) => Buffer.concat([Buffer.from(kind), l32(data.length), data, Buffer.alloc(data.length & 1)]);
      const wav = ({ data = chance, before = [], after = [], code = 1, tracks = 1, bits = 16, rate = 16000, wide = 2 * tracks, second = rate * wide, more = Buffer.alloc(0), behind = Buffer.alloc(0), grow = 0, parts } = {}) => {
        const fmt = riff('fmt ', Buffer.concat([u16(code, tracks), l32(rate, second), u16(wide, bits), more])), inside = Buffer.concat([Buffer.from('WAVE'), ...(parts ?? ((f, d) => [...before, f, ...after, d]))(fmt, riff('data', even(data))), behind]);
        return Buffer.concat([Buffer.from('RIFF'), l32(inside.length + grow), inside]);
      };
      // Frames of 128 kbit and 44100 samples a second: 417 bytes each, 418 with the one that evens it out.
      const HEAD = [0xff, 0xfb, 0x90, 0x44], frame = (inside, head = HEAD) => { const b = Buffer.alloc(head[2] & 2 ? 418 : 417, 7); Buffer.from(head).copy(b); inside.copy(b, 60); return b; };
      const mp3 = ({ inside = [chance], tag = Buffer.alloc(0), first = [], end = Buffer.alloc(0), count = 9, change = (x) => x } = {}) => Buffer.concat([tag, ...first, ...change(Array.from({ length: count }, (_, i) => frame(inside[i] ?? seven(9), i % 3 ? HEAD : [0xff, 0xfb, 0x92, 0x44]))), end]);
      const id3 = (data) => Buffer.concat([Buffer.from('ID3\x04\0\0'), Buffer.from([0, 0, data.length >> 7, data.length & 127]), data]), info = (data) => { const b = frame(data); b.write('Info', 36, 'latin1'); return b; }, last = Buffer.concat([Buffer.from('TAG'), short, Buffer.alloc(125 - short.length)]);
      const read = 'one can read this, Q7x stands in it', two = Buffer.from(read, 'utf16le'), quiet = u16(...Array.from({ length: 400 }, (_, i) => 70 + Math.round(40 * Math.sin(i / 9)))), strange2 = Buffer.from(at('\u0101k', '\u00fdd.\u0109\u0135'), 'utf16le');
      passes('chance in the samples of a .wav', 'a.wav', wav()); passes('chance in a .wav with two tracks', 'a.wav', wav({ tracks: 2, data: Buffer.concat([chance, seven(4 - chance.length % 4)]) })); passes('samples of a .wav that is called otherwise', 'a.bin', wav()); passes('chance in a .wav with a title before it', 'a.wav', wav({ before: [riff('LIST', Buffer.from('INFOfine'))] }));
      passes('a strange address in a quiet sound', 'a.wav', wav({ data: Buffer.concat([quiet, strange2, quiet]) })); found('a strange address in a quiet sound without a head', 'a.bin', Buffer.concat([quiet, strange2, quiet]), 'a mail address');
      passes('chance in the frames of an .mp3', 'a.mp3', mp3()); passes('chance in an .mp3 with a tag before, the packer\'s own frame and a tag behind', 'a.mp3', mp3({ tag: id3(Buffer.from('fine')), first: [info(Buffer.from('fine'))], end: Buffer.concat([Buffer.from('TAG'), Buffer.alloc(125)]) }));
      const SAID = [['a longer word', long, 'line 2 of the list'], ['a longer word, two bytes a letter', Buffer.from('zorgblatt', 'utf16le'), 'line 2 of the list'], ['an address in plain letters', real, 'a mail address'], ['the same, two bytes a letter', Buffer.from(real.toString(), 'utf16le'), 'a mail address'], ['a folder', Buffer.from(folder), 'a folder of somebody'],
        ['a short word in a text', Buffer.from(read), 'line 4 of the list'], ['a short word in short lines', Buffer.from('one can\nread this\r\nQ7x\nstands in\tit, too'), 'line 4 of the list'], ['a short word in a text of two bytes', two, 'line 4 of the list'], ['the other half first', Buffer.from(two).swap16(), 'line 4 of the list'], ['at an odd place', Buffer.concat([seven(1), two]), 'line 4 of the list'],
        ['a short word in a short text of two bytes', Buffer.from('by Q7x, 2026', 'utf16le'), 'line 4 of the list'], ['alone, two bytes a letter', Buffer.from('\0Q7x\0', 'utf16le'), 'line 4 of the list'], ['on a short line, two bytes a letter', Buffer.from('\n(Q7x\n', 'utf16le'), 'line 4 of the list'], ['with a letter only a page shows, two bytes a letter', Buffer.from('one can read this, &#81;7x stands in it', 'utf16le'), 'line 4 of the list'],
        ['between a text of two bytes and one of one', Buffer.concat([Buffer.from('this is a text of two bytes, a long one, and Q7x.', 'utf16le'), Buffer.from('and here one byte a letter goes on')]), 'line 4 of the list'],
        ['any address in a text', Buffer.from(`one can read this, ${at('jo', 'x.de')} is in it`), 'a mail address'], ...CODED];
      for (const [what, bytes, says] of SAID) { found(`${what} in the samples of a .wav`, 'a.wav', wav({ data: Buffer.concat([seven(40), bytes, seven(40)]) }), says); found(`${what} in the frames of an .mp3`, 'a.mp3', mp3({ inside: [seven(9), bytes] }), says); }
      passes('a part of odd length before the samples of a .wav', 'a.wav', wav({ before: [riff('note', Buffer.from('odd'))] })); found('a short word right behind a text in a .wav', 'a.wav', wav({ data: Buffer.concat([seven(40), Buffer.from('one can read this, all of it'), seven(9), short, seven(40)]) }));
      found('a short word in a quiet sound', 'a.wav', wav({ data: Buffer.concat([quiet, Buffer.from(' Q7x ', 'utf16le'), quiet]) }));
      for (const [what, more] of [['its title', { before: [riff('LIST', Buffer.concat([Buffer.from('INFOINAM'), short]))] }], ['a remark behind the samples', { parts: (f, d) => [f, d, riff('note', short)] }], ['behind its end', { behind: short }], ['a length that is wrong', { grow: 2 }], ['8 bits a sample', { bits: 8 }], ['packed samples', { code: 85 }], ['three tracks', { tracks: 3, data: Buffer.concat([seven(6 - chance.length % 6), chance]) }], ['no track', { tracks: 0, wide: 2 }], ['no track and no width', { tracks: 0, wide: 0 }], ['too slow', { rate: 7999 }], ['too fast', { rate: 96001 }], ['steps of another width', { wide: 4, data: Buffer.concat([chance, seven(4 - chance.length % 4)]) }], ['half a step at the end', { tracks: 2, data: Buffer.concat([chance, seven(6 - chance.length % 4)]) }],
        ['a speed that doesn\'t fit', { second: 7 }], ['a longer head', { more: u16(0) }], ['two pieces of samples', { parts: (f, d) => [f, riff('data', seven(40)), d] }], ['two heads', { parts: (f, d) => [f, f, d] }], ['samples before the head', { parts: (f, d) => [d, f] }], ['no head', { parts: (f, d) => [d] }]]) found(`a short word in a .wav: ${what}`, 'a.wav', wav(more));
      { const cut = wav(); found('a short word in a .wav that is cut off', 'a.wav', cut.subarray(0, -4)); found('a short word behind a .wav', 'a.wav', Buffer.concat([wav({ data: seven(40) }), short])); }
      for (const [what, more] of [['the tag before it', { tag: id3(short) }], ['the tag behind it', { end: last }], ['the packer\'s own frame', { inside: [], first: [info(short)] }], ['behind its end', { end: short }], ['before its first frame', { tag: short }], ['fewer than eight frames', { count: 7 }], ['a gap between two frames', { change: (f) => [...f.slice(0, 4), seven(5), ...f.slice(4)] }],
        ['another rate in the middle', { change: (f) => [...f.slice(0, 4), Object.assign(Buffer.from(f[4].subarray(0, 384)), { 2: 0x94 }), ...f.slice(5)] }], ['a frame that is cut off', { change: (f) => [...f.slice(0, 8), f[8].subarray(0, 300)] }], ['a tag that says it is longer', { tag: Buffer.concat([Buffer.from('ID3\x04\0\0\0\0\0\x05'), Buffer.from('x')]) }]]) found(`a short word in an .mp3: ${what}`, 'a.mp3', mp3(more));
      found('a text cut into the frames of an .mp3', 'a.mp3', (() => { const cut = [read.slice(0, 16), read.slice(16)].map((x) => Buffer.from(x)), f = [seven(9), seven(9)].map((x) => frame(x)); cut[0].copy(f[0], 417 - cut[0].length); cut[1].copy(f[1], 4); return Buffer.concat([...f, ...Array.from({ length: 8 }, () => frame(seven(9)))]); })());
      // Frames of other kinds: MPEG 2 and 2.5 (22050 and 11025 samples a second), other bit rates, the packer's own frame under its other names.
      const all = (head, long) => mp3({ count: 0, first: Array.from({ length: 9 }, (_, i) => { const b = Buffer.alloc(long, 7); Buffer.from(head).copy(b); if (!i) chance.copy(b, 20); return b; }) });
      const rates = Buffer.concat([...Array.from({ length: 5 }, () => frame(chance)), ...Array.from({ length: 4 }, () => { const b = Buffer.alloc(522, 7); Buffer.from([0xff, 0xfb, 0xa0, 0x44]).copy(b); return b; })]);
      passes('chance in an .mp3 of MPEG 2', 'a.mp3', all([0xff, 0xf3, 0xc0, 0x44], 417)); passes('chance in an .mp3 of MPEG 2.5', 'a.mp3', all([0xff, 0xe3, 0x80, 0x44], 417)); passes('chance in an .mp3 with frames of two bit rates', 'a.mp3', rates);
      for (const name of ['Xing', 'VBRI']) found(`a short word in an .mp3: the packer's own frame, called ${name}`, 'a.mp3', mp3({ inside: [], first: [(() => { const b = frame(short); b.write(name, 36, 'latin1'); return b; })()] }));
      found('a short word in an .mp3: a packer\'s frame in the middle', 'a.mp3', mp3({ inside: [], change: (f) => [...f.slice(0, 4), info(short), ...f.slice(4)] }));
      for (const [what, tag] of [['with a foot', Buffer.from('ID3\x04\0\x10\0\0\0\0', 'latin1')], ['whose length isn\'t one', Buffer.concat([Buffer.from('ID3\x04\0\0\0\0\0\x80', 'latin1'), Buffer.alloc(128)])]]) found(`a short word in an .mp3: a tag ${what}`, 'a.mp3', mp3({ tag }));
      for (const [what, head, long] of [['layer II', [0xff, 0xfd, 0x90, 0x44], 417], ['a version that is none', [0xff, 0xeb, 0x90, 0x44], 417], ['no bit rate', [0xff, 0xfb, 0x00, 0x44], 417], ['a bit rate that is none', [0xff, 0xfb, 0xf0, 0x44], 417], ['a kind of sound that is none', [0xff, 0xfb, 0x90, 0x46], 417]]) found(`a short word in an .mp3: ${what}`, 'a.mp3', all(head, long));
      for (const [what, rate] of [['no bit rate', 0], ['a bit rate that is none', 0xf0]]) found(`a short word in an .mp3: ${what} in its last frame`, 'a.mp3', mp3({ inside: [], change: (f) => [...f, frame(short, [0xff, 0xfb, rate, 0x44])] }));
      for (const [what, head] of [['one track instead of two', [0xff, 0xfb, 0x90, 0xc4]], ['a checksum', [0xff, 0xfa, 0x90, 0x44]]]) found(`a short word in an .mp3: ${what} from the middle on`, 'a.mp3', mp3({ change: (f) => [...f.slice(0, 5), ...Array.from({ length: 4 }, () => frame(seven(9), head))] }));
      for (const name of ['Q7x.wav', 'zorgblatt.mp3']) found(`a private word in a sound's own name (${name.slice(-3)})`, name, name.endsWith('wav') ? wav({ data: seven(40) }) : mp3({ inside: [] }), name[0] === 'Q' ? 'line 4 of the list' : 'line 2 of the list');
      found('sounds of another kind are read whole', 'a.ogg', Buffer.concat([Buffer.from('OggS\0'), chance]));
    }
    found('films of another kind are read whole', 'a.webm', Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), chance]));
    for (const [what, word, says] of CODED) { found(`${what} in the points of a JPEG`, 'a.jpg', jpeg({ points: word }), says); found(`${what} in the points of a model's picture`, 'a.glb', glb({ picture: jpeg({ points: word }) }), says); }
    // The points of a WebP (31 December 2026, a still of an autumn wood): there, too, a short word or a strange address stands by chance.
    {
      const one = (kind, d) => { const h = Buffer.alloc(8); h.write(kind, 'latin1'); h.writeUInt32LE(d.length, 4); return Buffer.concat([h, d, Buffer.alloc(d.length & 1)]); };
      const HEAD = Buffer.from([0x10, 0, 0, 0x9d, 1, 0x2a, 8, 0, 8, 0]), big = (...change) => { const x = Buffer.from([0x10, 0, 0, 0, 7, 0, 0, 7, 0, 0]); for (const [at, n] of change) x[at] = n; return one('VP8X', x); }, X = big(), PLAIN = big([0, 0]), CLEAR = one('ALPH', seven(9));
      const webp = ({ points = chance, last = seven(40), head = HEAD, before = [], behind = [], after = Buffer.alloc(0), grow = 0, kind = 'VP8 ' } = {}) => { const all = Buffer.concat([...before, one(kind, Buffer.concat([head, points, last])), ...behind]), h = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1'); h.writeUInt32LE(all.length + 4 + grow, 4); return Buffer.concat([h, all, after]); };
      passes('chance in the points of a WebP', 'a.webp', webp()); passes('and in one with a see-through part', 'a.webp', webp({ before: [X, CLEAR] })); passes('and in one with a head of its own and nothing to see through', 'a.webp', webp({ before: [PLAIN] })); found('a model with a WebP in it is refused as before', 'a.glb', glb({ picture: webp({ points: seven(20) }) }), odd);
      for (const [what, word, says] of [['a longer word', long, 'line 2 of the list'], ['an address in plain letters', real, 'a mail address'], ['a longer word, two bytes a letter', Buffer.from('zorgblatt', 'utf16le'), 'line 2 of the list'], ['a short word, two bytes a letter', Buffer.from('\0Q7x\0', 'utf16le')], ['a folder', Buffer.from(folder), 'a folder of somebody'],
        ['a text with a short word', Buffer.from('one can read this here, Q7x is in it')], ['any address in a text', Buffer.from(`one can read this, ${at('jo', 'x.de')} is in it`), 'a mail address'], ...CODED]) found(`${what} in the points of a WebP`, 'a.webp', webp({ points: Buffer.concat([seven(9), word, seven(9)]) }), says);
      for (const [what, more] of [['its frame\'s head', { points: seven(20), head: Buffer.from([0x10, 0, 0, 0x9d, 1, 0x2a, 0x51, 0x37, 0x78, 0]) }], ['the last 32 bytes', { points: seven(20), last: Buffer.concat([seven(20), short, seven(20)]) }], ['its see-through part', { points: seven(20), before: [X, one('ALPH', Buffer.concat([seven(20), short, seven(40)]))] }],
        ['camera data', { points: seven(20), before: [PLAIN], behind: [one('EXIF', short)] }], ['points beside camera data', { before: [PLAIN], behind: [one('EXIF', seven(9))] }], ['a part nobody knows', { points: seven(20), behind: [one('quux', short)] }], ['behind its end', { points: seven(20), after: short }], ['points with bytes behind its end', { after: seven(4) }],
        ['points of one cut short', { grow: 4 }], ['points without a frame', { head: seven(10) }], ['points of a lossless one', { kind: 'VP8L', head: Buffer.from([0x2f, 7, 0, 0, 0, 7, 7, 7, 7, 7]) }], ['points of a lossless one with a head of its own', { before: [big([4, 7], [7, 0])], kind: 'VP8L', head: Buffer.from([0x2f, 7, 0, 0, 0, 7, 7, 7, 7, 7]) }],
        ['half in its frame\'s head', { points: Buffer.from('x\0'), head: Buffer.from([0x10, 0, 0, 0x9d, 1, 0x2a, 8, 0, 0x51, 0x37]) }], ['a text across the beginning of its points', { points: Buffer.concat([Buffer.from(': Q7x is written right!'), seven(40)]), head: Buffer.from('\x10\0\0\x9d\x01*read', 'latin1') }],
        ['a text across the end of its points', { points: Buffer.concat([seven(60), Buffer.from('one can read: Q7x here ')]), last: Buffer.from('and this continues to the end!!!') }],
        ['points of a frame that isn\'t shown', { head: Buffer.from([0, 0, 0, 0x9d, 1, 0x2a, 8, 0, 8, 0]) }], ['points of a kind that there isn\'t', { head: Buffer.from([0x18, 0, 0, 0x9d, 1, 0x2a, 8, 0, 8, 0]) }], ['points before other points', { behind: [one('VP8 ', Buffer.concat([HEAD, seven(40)]))] }], ['points behind other points', { before: [one('VP8 ', Buffer.concat([HEAD, seven(40)]))] }],
        ...[['keeps something free', [2, 1]], ['speaks of camera data', [0, 0x18]], ['says that one can\'t see through it', [0, 0]], ['is wider', [4, 8]], ['is higher', [7, 8]]].map(([what, change]) => [`its head ${what}`, { before: [big(change), CLEAR] }]), ['its head says that one can see through it', { before: [X] }], ['its head speaks of notes that aren\'t there', { before: [big([0, 4])] }]]) found(`a short word in a WebP: ${what}`, 'a.webp', webp(more));
      found('an address in a text across the end of a WebP\'s points', 'a.webp', webp({ points: Buffer.concat([seven(60), Buffer.from(`mail me at ${at('jo', 'x.de')} now `)]), last: Buffer.from('and this continues to the end!!!') }), 'a mail address');
      { const b = webp({ points: Buffer.concat([chance, seven(chance.length % 2)]), last: seven(41) }); if (b.at(-1)) throw Error('no byte that only fills up'); b[b.length - 1] = 1; found('a short word in a WebP: something in the byte that only fills it up', 'a.webp', b); }
      const css = (more) => `.a{background:url(data:image/webp;base64,${webp(more).toString('base64')})}\n`;
      passes('chance in the points of a WebP in a text', 'a.css', css({})); found('a short word in the last 32 bytes of a WebP in a text', 'a.css', css({ points: seven(20), last: Buffer.concat([seven(20), short, seven(20)]) })); found('a short word in the see-through part of a WebP in a text', 'a.css', css({ points: seven(20), before: [X, one('ALPH', short)] }));
    }
    const bones = (bytes) => Buffer.concat([bytes, Buffer.alloc(65 - bytes.length)]);
    for (const [what, more] of [['comment', { head: [part(0xfe, short)] }], ['camera data', { head: [part(0xe1, Buffer.concat([Buffer.from('Exif\0\0'), short]))] }], ['XMP', { head: [part(0xe1, Buffer.concat([Buffer.from('http://ns.adobe.com/xap/1.0/\0<a>'), short]))] }], ['colour profile', { head: [part(0xe2, Buffer.concat([Buffer.from('ICC_PROFILE\0\x01\x01'), short]))] }],
      ['its tables', { tables: [part(0xdb, bones(short)), TABLES[1]] }], ['comment between two rounds of points', { between: [part(0xfe, short)] }], ['bytes behind its end', { after: short }], ['points without a frame', { frame: null }], ['points without an end', { end: Buffer.alloc(0) }], ['points without tables', { tables: [] }],
      ['an empty frame', { frame: Buffer.alloc(0) }], ['a frame that says nothing', { frame: Buffer.alloc(15) }], ['an empty round of points', { scan: Buffer.alloc(0) }], ['a round of more colours than there are', { scan: Buffer.concat([Buffer.from([4]), Buffer.alloc(11)]) }]]) {
      found(`a short word in a JPEG: ${what}`, 'a.jpg', jpeg(more)); found(`a short word in a model's JPEG: ${what}`, 'a.glb', glb({ picture: jpeg(more) }));
    }
    const plain = (t) => { const row = Buffer.alloc(1 + SIDE * 3); t.copy(row, 1); return Buffer.concat(Array.from({ length: SIDE }, () => row)); };
    for (const [what, more, says] of [['words', { more: [chunk('tEXt', Buffer.concat([Buffer.from('k'), short]))] }], ['packed words', { more: [chunk('zTXt', Buffer.concat([Buffer.from('k\0\0'), zlib.deflateSync(short)]))] }], ['packed colour profile', { more: [chunk('iCCP', Buffer.concat([Buffer.from('k\0\0'), zlib.deflateSync(short)]))] }], ['a part nobody knows', { more: [chunk('quUx', short)] }], ['bytes behind its end', { after: short }],
      ['points that aren\'t packed', { points: text }], ['an empty head and a text as points', { first: Buffer.alloc(0), points: text }], ['a text behind the packed points', { points: Buffer.concat([packed, text]) }], ['a text as a piece of points of its own', { points: [packed, text] }], ['points written down unpacked', { points: zlib.deflateSync(plain(text), { level: 0 }) }], ['something in its last part', { last: text }]]) {
      found(`a short word in a PNG: ${what}`, 'a.png', png(more), says); found(`a short word in a model's PNG: ${what}`, 'a.glb', glb({ picture: png(more) }), says);
    }
    found('a short word in a model: a name', 'a.glb', glb({ name: 'Q7x' })); found('between its parts', 'a.glb', glb({ gap: short })); found('in a part nobody knows', 'a.glb', glb({ chunks: [['quux', short]] })); found('behind its end', 'a.glb', glb({ after: short }), odd);
    found('beside the corners, where nothing is read', 'a.glb', glb({ stride: 16, corner: (() => { const b = Buffer.alloc(800); short.copy(b, 11); return b; })(), index: Buffer.alloc(600) }));
    // The same as a file in a page of `orc publish --one-file`, not packed: it is opened, and its letters count.
    {
      const page = (b, more = '') => `<script type="text/plain" data-file="a.glb">${b.toString('base64')}</script>${more}\n`, here = '/Q7x+';
      const by = [0, 1, 2].map((n) => glb({ corner: corners(Buffer.from('AAA/Q7x+AAAA', 'base64'), 300 + n) })).find((b) => b.toString('base64').includes(here));
      if (!by) throw Error('the short word has to stand in the letters');
      passes('one-file page: a clean model', 'index.html', page(glb({ corner: corners(Buffer.alloc(8)) }))); found('one-file page: a short word in the letters of a whole model', 'index.html', page(by));
      found('one-file page: a short word inside a model', 'index.html', page(glb({ name: 'Q7x' }))); found('one-file page: a longer word inside a model', 'index.html', page(glb({ name: 'zorgblatt' })), 'line 2 of the list');
      found('one-file page: a short word in the letters of a model cut short', 'index.html', page(by.subarray(0, -3))); found('one-file page: a short word in the letters of a model with something behind it', 'index.html', page(Buffer.concat([by, Buffer.alloc(3)]))); found('one-file page: a short word beside a model', 'index.html', page(by, ' Q7x'));
    }
    passes('corners with room between them', 'a.glb', glb({ stride: 16, corner: Buffer.alloc(800), index: Buffer.alloc(600) }));
    found('a longer word, half in the triangles and half in the corners', 'a.glb', glb({ index: (() => { const b = Buffer.alloc(600); long.copy(b, 596, 0, 4); return b; })(), corner: corners(long.subarray(4), 0) }), 'line 2 of the list');
    // What calls itself numbers and is a text (the second review, 27 December 2026). `more` is a further list of numbers.
    const more = (name, a, put = text) => ({ extra: Buffer.concat([put, Buffer.alloc(CORNERS * 16)]), change: (j) => { j.accessors.push({ bufferView: 3, count: CORNERS, ...a }); if (name) j.meshes[0].primitives[0].attributes[name] = 2; } });
    found('a text in numbers that no shape uses', 'a.glb', glb(more(null, { componentType: 5126, type: 'VEC3' })));
    for (const [what, name, a] of [['of an own kind', '_COMMENT', { componentType: 5121, type: 'SCALAR' }], ['called colours', 'COLOR_0', { componentType: 5121, type: 'VEC4' }], ['called colours of one byte', 'COLOR_0', { componentType: 5121, type: 'SCALAR' }], ['called bones', 'JOINTS_0', { componentType: 5121, type: 'VEC4' }], ['called directions', 'NORMAL', { componentType: 5126, type: 'VEC3' }], ['called directions along the picture', 'TANGENT', { componentType: 5126, type: 'VEC4' }],
      ['called places in the picture', 'TEXCOORD_0', { componentType: 5126, type: 'VEC2' }], ['called places in the picture, in bytes', 'TEXCOORD_0', { componentType: 5121, type: 'VEC2' }], ['with a name that every object has', 'toString', { componentType: 5126, type: 'VEC3' }]]) found(`a text in numbers ${what}`, 'a.glb', glb(more(name, a)));
    found('a text in the corners themselves', 'a.glb', glb({ corner: corners(text, 300) }));
    found('a text in corners of one byte', 'a.glb', glb({ corner: corners(text, 300), change: (j) => { j.accessors[1] = { bufferView: 2, componentType: 5121, type: 'SCALAR', count: CORNERS }; }, index: Buffer.alloc(600) }));
    // Shape keys: how far each corner moves in another shape (31 December 2026, a figure whose face moves).
    {
      const key = ({ put, where = 301, names = ['POSITION'], a = {}, view = {}, targets, first, room = 0 } = {}) => ({ extra: Buffer.concat([corners(put, where), Buffer.alloc(room)]), ...(first && { corner: first, index: Buffer.alloc(600) }), change: (j) => { j.accessors.push({ bufferView: 3, componentType: 5126, type: 'VEC3', count: CORNERS, ...a }); Object.assign(j.bufferViews[3], view); j.meshes[0].primitives[0].targets = targets ?? [Object.fromEntries(names.map((n) => [n, 2]))]; } });
      const big = (n, word = '\0Q7x\0\0@') => { const b = Buffer.alloc(24); b.write(word, 1, 'latin1'); b.writeFloatLE(n, 12); return b; };
      passes('chance in a shape key', 'a.glb', glb(key())); passes('in one of directions', 'a.glb', glb(key({ names: ['NORMAL'] }))); passes('in two at once', 'a.glb', glb(key({ names: ['POSITION', 'NORMAL'] })));
      for (const [what, put, says] of [['a longer word', long, 'line 2 of the list'], ['a longer word, two bytes a letter', Buffer.from('zorgblatt', 'utf16le'), 'line 2 of the list'], ['an address in plain letters', real, 'a mail address'], ['a folder', Buffer.from(folder), 'a folder of somebody'], ['a text', text]]) found(`${what} in a shape key`, 'a.glb', glb(key({ put })), says);
      for (const [what, how] of [['of a name nobody knows', { names: ['_SECRET'] }], ['of tangents', { names: ['TANGENT'] }], ['of fewer corners', { a: { count: CORNERS - 1 } }], ['of whole numbers', { a: { componentType: 5125 } }], ['of numbers alone', { a: { type: 'SCALAR' } }], ['that is patched', { a: { sparse: { count: 0 } } }], ['that is packed', { view: { extensions: { EXT_meshopt_compression: {} } } }], ['with room between its numbers', { view: { byteStride: 16 }, room: 4 * CORNERS + 16 }],
        ['at an odd place', { a: { byteOffset: 1 } }], ['with a number too big for it', { put: big(1e6), where: 300 }], ['with one that is none', { put: big(NaN), where: 300 }], ['of directions longer than they can be', { names: ['NORMAL'], put: big(3), where: 300 }], ['that no shape uses', { targets: [] }], ['in a list that is none', { targets: { 0: { POSITION: 2 } } }], ['of corners that aren\'t sure', { first: corners(big(1e6, ''), 300) }]]) found(`a short word in a shape key ${what}`, 'a.glb', glb(key(how)));
      found('a joined phrase in a shape key', 'a.glb', glb(key({ put: Buffer.from('Wq4K\0\0@') })), 'line 8 of the list');
      // Nobody else may use its bytes, and a text with two bytes a letter isn't a movement.
      found('a short word in a shape key, two bytes a letter', 'a.glb', glb(key({ put: Buffer.from('\0Q7x\0', 'utf16le'), where: 300 })));
      for (const [what, also] of [['that is a remark, too', (j) => { j.meshes[0].primitives[0].attributes._COMMENT = 2; }], ['that is a remark, named as a text', (j) => { j.meshes[0].primitives[0].attributes._COMMENT = '2'; }], ['that turns, named as a text', (j) => { j.animations = [{ samplers: [{ input: 0, output: '2' }] }]; }],
        ['whose piece has another reader, named as a text', (j) => { j.accessors.push({ bufferView: '3', componentType: 5121, type: 'SCALAR', count: 9 }); }], ['that is something else in another shape, named as a text', (j) => { j.meshes[0].primitives[0].targets.push({ _SECRET: '2' }); }], ['that turns, too', (j) => { j.animations = [{ samplers: [{ input: 0, output: 2 }] }]; }], ['whose piece has another reader', (j) => { j.accessors.push({ bufferView: 3, componentType: 5121, type: 'SCALAR', count: 9 }); }], ['that is something else in another shape', (j) => { j.meshes[0].primitives[0].targets.push({ _SECRET: 2 }); }]]) { const k = key(); found(`a short word in a shape key ${what}`, 'a.glb', glb({ ...k, change: (j) => { k.change(j); also(j); } })); }
      const wider = Buffer.alloc(CORNERS * 20); wider.write('\0Q7x\0\0@', 313, 'latin1');
      found('a short word between the corners, and a shape key over it', 'a.glb', glb({ corner: wider, stride: 20, index: Buffer.alloc(600), change: (j) => { j.bufferViews.push({ buffer: 0, byteOffset: j.bufferViews[2].byteOffset, byteLength: CORNERS * 12 }); j.accessors.push({ bufferView: 3, componentType: 5126, type: 'VEC3', count: CORNERS }); j.meshes[0].primitives[0].targets = [{ POSITION: 2 }]; } }));
      found('a short word behind a shape key', 'a.glb', glb({ ...key(), extra: Buffer.concat([corners(), short]) }));
    }
    // How bones turn in a movement: the word lies in the number 0.2424.
    {
      const STEPS = 400, chance = Buffer.from('Q7x>', 'latin1'), at = 16 * 77;
      const turn = ({ put = chance, where = at, rest = true, steps = STEPS, a = {}, view = {}, path = 'rotation', how, names = {}, raw = () => {}, also = () => {} } = {}) => {
        const turned = Buffer.alloc(steps * 16); for (let i = 0; i < steps; i++) turned.writeFloatLE(1, i * 16 + 12);
        put.copy(turned, where);
        if (rest) { const x = turned.readFloatLE(at); turned.writeFloatLE(Math.sqrt(1 - x * x), at + 12); }
        raw(turned);
        const time = Buffer.alloc(STEPS * 4); for (let i = 0; i < STEPS; i++) time.writeFloatLE(i / 30, i * 4);
        return { corner: corners(Buffer.alloc(8)), index: Buffer.alloc(600), extra: Buffer.concat([turned, time]), change: (j) => {
          const from = j.bufferViews[3].byteOffset; j.bufferViews[3].byteLength = turned.length; j.bufferViews.push({ buffer: 0, byteOffset: from + turned.length, byteLength: time.length });
          j.accessors.push({ bufferView: 3, componentType: 5126, type: 'VEC4', count: steps, ...a }, { bufferView: 4, componentType: 5126, type: 'SCALAR', count: STEPS }); Object.assign(j.bufferViews[3], view);
          j.nodes = [{ name: names.bone ?? 'arm' }]; j.animations = [{ name: names.move ?? 'Wave', samplers: [{ input: 3, output: 2, ...(how && { interpolation: how }) }], channels: [{ sampler: 0, target: { node: 0, path } }] }]; also(j); } };
      };
      passes('chance in how a bone turns', 'a.glb', glb(turn())); passes('and step by step', 'a.glb', glb(turn({ how: 'STEP' })));
      passes('and in two movements that share it', 'a.glb', glb(turn({ also: (j) => j.animations.push(structuredClone(j.animations[0])) })));
      for (const [what, names] of [['the name of a movement', { move: 'Q7x' }], ['the name of a bone', { bone: 'Q7x' }], ['a name, as a part of it', { move: 'Wave Q7x 2' }]]) found(`a short word that turns by chance and is also ${what}`, 'a.glb', glb(turn({ names })));
      found('a longer name of a bone', 'a.glb', glb(turn({ names: { bone: 'zorgblatt' } })), 'line 2 of the list'); found('a short word in a remark of the model', 'a.glb', glb(turn({ also: (j) => { j.extras = { by: 'Q7x' }; } })));
      for (const [what, put, says] of [['a longer word', long, 'line 2 of the list'], ['a longer word, two bytes a letter', Buffer.from('zorgblatt', 'utf16le'), 'line 2 of the list'], ['an address in plain letters', real, 'a mail address'], ['a folder', Buffer.from(folder), 'a folder of somebody'], ['a text', text]]) found(`${what} in how a bone turns`, 'a.glb', glb(turn({ put, rest: false })), says);
      for (const [what, o] of [['not as long as 1', { rest: false, put: Buffer.from('Q7x>\0\0\0\0\0\0\0\0\0\0\0\0', 'latin1') }], ['how it moves', { path: 'translation' }], ['how it grows', { path: 'scale' }], ['how a shape comes', { path: 'weights' }], ['with curves between', { how: 'CUBICSPLINE' }], ['of fewer steps than times', { steps: STEPS - 1 }], ['of whole numbers', { a: { componentType: 5125 } }], ['of four bytes', { a: { componentType: 5121 } }], ['that is patched', { a: { sparse: { count: 0 } } }],
        ['that is packed', { view: { extensions: { EXT_meshopt_compression: {} } } }], ['that no bone uses', { also: (j) => { j.animations[0].channels = []; } }], ['that no movement uses', { also: (j) => { delete j.animations; } }], ['that also says how it moves', { also: (j) => j.animations[0].channels.push({ sampler: 0, target: { node: 0, path: 'translation' } }) }],
        ['that is a remark, too', { also: (j) => { j.meshes[0].primitives[0].attributes._COMMENT = 2; } }], ['that is a shape, too', { also: (j) => { j.meshes[0].primitives[0].targets = [{ _SECRET: 2 }]; } }], ['whose piece has another reader', { also: (j) => j.accessors.push({ bufferView: 3, componentType: 5121, type: 'SCALAR', count: 9 }) }], ['whose piece lies under another', { also: (j) => j.bufferViews.push({ buffer: 0, byteOffset: j.bufferViews[3].byteOffset + 16, byteLength: 64 }) }]])
        built(`a short word in how a bone turns, ${what}`, { 'a.glb': glb(turn(o)) }, 1, '');
      // Half in the turns and half beside them: the piece before them ends with the word's first letter, the one behind begins with its last.
      found('a short word that begins before the turns and ends in them', 'a.glb', glb({ ...turn({ put: Buffer.alloc(4), rest: false, raw: (b) => { b.write('7x\0>', 0, 'latin1'); b.writeFloatLE(Math.sqrt(1 - b.readFloatLE(0) ** 2), 12); } }), corner: corners(Buffer.from('Q'), CORNERS * 12 - 1) }));
      { const t = turn({ put: Buffer.alloc(4), rest: false, raw: (b) => { b.writeFloatLE(1, STEPS * 16 - 16); b.write('\0\0Q7', STEPS * 16 - 4, 'latin1'); } }); t.extra.write('x', STEPS * 16, 'latin1'); found('and one that begins in them and ends behind', 'a.glb', glb(t)); }
      found('a short word in how a bone turns, beside a way that names its numbers as a text', 'a.glb', glb(turn({ also: (j) => j.animations[0].channels.push({ sampler: '0', target: { node: 0, path: 'translation' } }) })));
      for (const [what, x] of [['numbers', { numbers: 2 }], ['numbers, as a text', { numbers: '2' }], ['piece', { deep: [{ piece: 3 }] }]]) found(`a short word in how a bone turns, where an extension names its ${what}`, 'a.glb', glb(turn({ also: (j) => { j.extensions = { SOME_own: x }; } })));
      found('a short word in how a bone turns, where a remark names its numbers', 'a.glb', glb(turn({ also: (j) => { j.extras = { numbers: 2 }; } })));
      found('a short word in how a bone turns, where another movement names them as a text', 'a.glb', glb(turn({ also: (j) => { const m = structuredClone(j.animations[0]); m.samplers[0].output = '2'; m.channels[0].target.path = 'translation'; j.animations.push(m); } })));
      found('a short word in how a bone turns, where another reader names the piece as a text', 'a.glb', glb(turn({ also: (j) => j.accessors.push({ bufferView: '3', componentType: 5121, type: 'SCALAR', count: 9 }) })));
      // Addresses so short that they are turns, too: the fourth number makes each as long as 1.
      found('the shortest address, in how a bone turns', 'a.glb', glb(turn({ put: Buffer.alloc(4), rest: false, raw: (b) => { b.write(`${['j', 'm.com'].join('@')}>`, 64, 'latin1'); b.writeFloatLE(0, 72); b.writeFloatLE(Math.sqrt(1 - b.readFloatLE(68) ** 2), 76); } })), 'a mail address');
      { const all = ['j', '1-1-1-1-1-1.com'].join('@'), t = turn({ put: Buffer.alloc(4), rest: false, raw: (b) => { b.writeFloatLE(1, STEPS * 16 - 16); b.write(all.slice(0, 12), STEPS * 16 - 12, 'latin1'); } }); t.extra.write(all.slice(12), STEPS * 16, 'latin1'); found('and one that begins in them and ends behind', 'a.glb', glb(t), 'a mail address'); }
      // The same where a page or a program would read one: the piece is given as bytes of three numbers, and the fourth makes them as long as 1.
      for (const [what, text] of [['with its sign as a number', ['j', 'm.com>'].join('&#64;')], ['with its dot as a number', ['j', '0&#46;de>?'].join('@')], ['with a letter beyond English', ['00\u00f6', 'm0.com>'].join('@')], ['with such a letter behind its sign', ['0j', '0\u00f60.com>'].join('@')], ['that ends in such letters', ['0j', '00.\u03b4\u03b5>?'].join('@')], ['with its sign coded as in an address', ['0j0', 'm.com>'].join('%40')],]) {
        const put = Buffer.from(text), three = [0, 4, 8].map((i) => put.readFloatLE(i));
        want(`the shortest address ${what} fits into turns`, { status: put.length === 12 && three.every((x) => Math.abs(x) >= 1e-30 && Math.abs(x) < 1) ? 0 : 1, stdout: three.join(' '), stderr: '' }, 0);
        found(`the shortest address ${what}, in how a bone turns`, 'a.glb', glb(turn({ put: Buffer.alloc(4), rest: false, raw: (b) => { put.copy(b, 64); b.writeFloatLE(Math.sqrt(1 - Math.hypot(...three) ** 2), 76); } })), 'a mail address');
      }
      passes('and with an extension that names others', 'a.glb', glb(turn({ also: (j) => { j.extensions = { SOME_own: { numbers: 77 } }; } })));
      found('a joined phrase in how a bone turns', 'a.glb', glb(turn({ put: Buffer.from('Wq4K', 'latin1'), rest: false })), 'line 8 of the list');
      found('a short word behind it', 'a.glb', glb((() => { const t = turn(); return { ...t, extra: Buffer.concat([t.extra, short]) }; })()));
    }
    // Letters written as their numbers, as many programs save them.
    {
      const four = (s, only = /./u) => [...s].map((c) => (only.test(c) ? `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}` : c)).join(''), two = (s) => [...s].map((c) => `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join('');
      const per = (s) => [...Buffer.from(s)].map((b) => `%${b.toString(16).padStart(2, '0').toUpperCase()}`).join(''), beyond = /[^\0-\x7f]/, two2 = (s) => [...Buffer.from(s)].map((b) => (b > 127 ? `\\x${b.toString(16)}` : String.fromCharCode(b))).join(''), eight = (s, only) => [...s].map((c) => (only.test(c) ? [...Buffer.from(c)].map((b) => `\\${b.toString(8).padStart(3, '0')}`).join('') : c)).join(''), j = (s) => `{ "by": "${s}" }\n`;
      for (const [what, text, says] of [['beyond English, as JSON is often saved', four('z\u00f6rgbl\u00e4tt', beyond), 'line 3 of the list'], ['all of them', four('zorgblatt'), 'line 2 of the list'], ['one of them', four('zorgblatt', /g/), 'line 2 of the list'], ['in capitals', four('zorgblatt', /o/).replace('6f', '6F'), 'line 2 of the list'],
        ['a short word', four('Q7x', /7/), 'line 4 of the list'], ['a phrase', `red${four(' ')}fox`, 'line 5 of the list'], ['with brackets', 'zorgbl\\u{61}tt', 'line 2 of the list'], ['by two', two('zorgblatt'), 'line 2 of the list'], ['as in an address of a page', per('z\u00f6rgbl\u00e4tt'), 'line 3 of the list'], ['in an old address of a page', 'z%F6rgbl%E4tt', 'line 3 of the list'],
        ['packed twice', four('zorgblatt', /g/).replaceAll('\\', '\\\\'), 'line 2 of the list'], ['in an address, packed twice', per('zorgblatt').replaceAll('%', '%25'), 'line 2 of the list'], ['in two ways at once', `zor${four('g')}bl%61t&#116;`, 'line 2 of the list'], ['a mail address', String(real).replace(/\0/g, '').replace('@', four('@')), 'a mail address'], ['a folder', folder.replaceAll('/', '\\/'), 'a folder of somebody'],
        ['as two bytes a letter', two2('z\u00f6rgbl\u00e4tt'), 'line 3 of the list'], ['as Git writes a name', eight('z\u00f6rgbl\u00e4tt', /[^\0-\x7f]/), 'line 3 of the list'], ['all of them by eight', eight('zorgblatt', /./), 'line 2 of the list'],
        ['in the long way', 'z\\U000000f6rgbl\\U000000e4tt', 'line 3 of the list'], ['by their names on a page', 'z&ouml;rgbl&auml;tt', 'line 3 of the list'], ['a coded name of one', 'z\\u0026ouml;rgbl&auml;tt', 'line 3 of the list'],
        ['a short word behind a line end', 'fine\\nQ7x', 'line 4 of the list'], ['a short word behind a tab', 'fine\\tQ7x', 'line 4 of the list'], ['behind a backslash that begins like a line end', `C:\\\\n${four('z')}orgblatt`, 'line 2 of the list']]) {
        for (const name of ['a.json', 'a.js', 'a.md', 'a.html', 'a.blood']) found(`letters as numbers, ${what}: ${name}`, name, Buffer.from(j(text)), says);
        found(`letters as numbers, ${what}: a model's first part`, 'a.glb', (() => { const mark = 'K'.repeat(text.length), b = glb({ corner: corners(Buffer.alloc(8)), index: Buffer.alloc(600), name: mark }); b.write(text, b.indexOf(mark), 'latin1'); return b; })(), says);
      }
      for (const [what, text] of [['of a harmless word', four('caf\u00e9')], ['that are none', '\\u{ffffff} \\u12 \\xg1 %zz 100% \\q'], ['in a path', 'C:\\\\new\\\\table'], ['by names of other letters', 'caf&eacute; &AElig;r&oslash; &notone; &xuml;'], ['of other bytes', '\\303\\251t\\303\\251 \\9 \\400 \\U00110000'], ['of a package', 'https://example.com/%40scope%2Fname']]) for (const name of ['a.json', 'a.js']) passes(`letters as numbers, ${what}: ${name}`, name, Buffer.from(j(text)));
    }
    // A long row of one sign, each of which could begin a letter. Tried from each sign of the row it would take ages; this takes a moment.
    for (const [what, row] of [['backslashes', '\\'], ['percent signs', '%'], ['coded backslashes', '\\x5c'], ['packed percent signs', '%25'], ['beginnings', '\\u{0'], ['ands', '&#0']]) {
      const from = Date.now(); passes(`a long row of ${what}`, 'a.json', Buffer.from(`{ "by": "${row.repeat(400000)}" }\n`));
      const took = Date.now() - from; want(`a long row of ${what} is read in a moment (${took} ms)`, { status: took < 20000 ? 0 : 1, stdout: '', stderr: '' }, 0);
    }
    found('a text in what a shape turns into', 'a.glb', glb({ ...more(null, { componentType: 5126, type: 'VEC3' }), change: (j) => { j.accessors.push({ bufferView: 3, componentType: 5121, type: 'SCALAR', count: CORNERS }); j.meshes[0].primitives[0].targets = [{ _SECRET: 2, POSITION: 2 }]; } }));
    found('a text in an own kind of numbers, and no corners', 'a.glb', glb({ change: (j) => { j.accessors = [{ bufferView: 1, componentType: 5121, type: 'SCALAR', count: 600 }]; j.meshes[0].primitives = [{ attributes: { _COMMENT: 0 } }]; } }));
    for (const [what, change] of [['corners that aren\'t there', (j) => { delete j.accessors[1].bufferView; j.accessors[1].count = 1e6; }], ['packed corners', (j) => { j.bufferViews[2].extensions = { EXT_meshopt_compression: {} }; }], ['patched corners', (j) => { j.accessors[1].sparse = { count: 1 }; }], ['no corners at all', (j) => { j.meshes[0].primitives[0].attributes = {}; }], ['lines instead of triangles', (j) => { j.meshes[0].primitives[0].mode = 1; }], ['a count that isn\'t threefold', (j) => { j.accessors[0].count = 299; }]]) found(`a short word in triangles of ${what}`, 'a.glb', glb({ change }));
    found('a short word in packed triangles', 'a.glb', glb({ change: (j) => { j.bufferViews[1].extensions = { EXT_meshopt_compression: {} }; } }));
    for (const [what, how] of [['a triangle of a corner that isn\'t there', { change: (j) => { j.accessors[1].count = 100; } }], ['more numbers than bytes', { change: (j) => { j.accessors[0].count = 1e6; } }], ['corners that lie over a picture', { change: (j) => { j.bufferViews[2].byteOffset = 0; } }], ['a wrong length', { short: 4 }], ['no part of that number', { change: (j) => { j.accessors[1].bufferView = 9; } }], ['a part with a name instead of a number', { change: (j) => { j.accessors[1].bufferView = 'toString'; } }],
      ['corners that are no numbers', { corner: Buffer.alloc(CORNERS * 12, 255) }], ['more colours than corners', more('COLOR_0', { componentType: 5121, type: 'VEC4', count: 19 })], ['triangles with room between them', { change: (j) => { j.bufferViews[1].byteStride = 4; j.accessors[0].count = 99; } }], ['corners at an odd place', { change: (j) => { j.accessors[1].byteOffset = 1; j.accessors[1].count -= 1; } }], ['corners that call themselves triangles', { change: (j) => { j.bufferViews[2].target = 34963; } }],
      ['a picture of another kind than it says', { change: (j) => { j.images[0].mimeType = 'image/png'; } }], ['a picture that is none', { picture: Buffer.concat([Buffer.from('text'), text]) }], ['shapes that are no list', { change: (j) => { j.meshes = { length: 1 }; } }], ['its bytes elsewhere', { change: (j) => { j.buffers[0].uri = 'a.bin'; } }]]) found(`a model with ${what} is refused`, 'a.glb', glb(how), odd);
  }
  // GitHub's own merges may carry the owner's address in their author line, and nothing else may carry it anywhere.
  // What GitHub's key has signed may carry any address there and in its co-author lines. Here another key stands for GitHub's.
  {
    const FROM = '5f6628431b7f1181eedaf0a163d006b29fa4d3aa', src = fs.readFileSync(guard, 'utf8'), owner = at('zorgblatt', 'home.example-company.com'), other = at('somebody', 'home.example-company.com'), HUB = 'noreply@github.com';
    const PAIR = crypto.generateKeyPairSync('rsa', { modulusLength: 4096 }), STRANGER = crypto.generateKeyPairSync('rsa', { modulusLength: 4096 }), PUBLIC = PAIR.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    // One repo with the merge that says which address it is, and behind it one more commit or tag. The guard there names that merge.
    const behind = (then, { known = true, look = [], env = {} } = {}) => {
      const dir = fs.mkdtempSync(path.join(base, 'a')), git = (who, ...a) => {
        const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: who.as ?? 'a', GIT_COMMITTER_NAME: who.name ?? 'GitHub', GIT_AUTHOR_EMAIL: who.author ?? ME, GIT_COMMITTER_EMAIL: who.committer ?? HUB };
        for (const k of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE']) delete env[k];
        return execFileSync('git', a, { cwd: dir, env, stdio: 'pipe' }).toString().trim();
      };
      const commit = (who, name, text, message = 'merge') => { fs.writeFileSync(path.join(dir, name), text); git(who, 'add', '-A'); git(who, 'commit', '-q', '-m', message); };
      git({}, 'init', '-q', '-b', 'main');
      commit({ author: owner }, 'a.md', 'fine');
      const first = git({}, 'rev-parse', 'HEAD'), copy = path.join(fs.mkdtempSync(path.join(base, 'g')), 'guard.mjs');
      then?.(commit, git, dir);
      if (src.split(FROM).length !== 2) throw Error('the guard has to name that merge exactly once');
      if (src.split('const GITHUB_KEY = \'').length !== 2) throw Error('the guard has to name GitHub\'s key exactly once');
      fs.writeFileSync(copy, (known ? src.replace(FROM, first) : src).replace(/(?<=const GITHUB_KEY = ')[^']+/, PUBLIC));
      return spawnSync('node', [copy, ...look, '--need-words'], { cwd: dir, env: { ...process.env, ORC_BLOOD_GRANTS: '{}', ORC_BLOOD_PRIVATE_WORDS: WORDS, ...env }, encoding: 'utf8' });
    };
    want('the merge that says which address it is passes', behind(), 0);
    want('another merge by GitHub with that author passes', behind((commit) => commit({ author: owner }, 'b.md', 'fine')), 0);
    want('without that merge nothing is passed over', behind(null, { known: false }), 1, 'hidden one');
    want('that author with another committer is caught', behind((commit) => commit({ author: owner, name: 'a', committer: ME }, 'b.md', 'fine')), 1, 'hidden one');
    want('that author with GitHub\'s address under another name is caught', behind((commit) => commit({ author: owner, name: 'a' }, 'b.md', 'fine')), 1, 'hidden one');
    want('that author with GitHub\'s name and another address is caught', behind((commit) => commit({ author: owner, committer: ME }, 'b.md', 'fine')), 1, 'hidden one');
    want('another author in a merge by GitHub is caught', behind((commit) => commit({ author: other }, 'b.md', 'fine')), 1, 'hidden one');
    want('that address as the committer is caught', behind((commit) => commit({ author: owner, committer: owner }, 'b.md', 'fine')), 1, 'hidden one');
    want('that address in the message of a merge by GitHub is caught', behind((commit) => commit({ author: owner }, 'b.md', 'fine', `merge\n\nby ${owner}`)), 1, 'a mail address');
    want('that address in a file of a merge by GitHub is caught', behind((commit) => commit({ author: owner }, 'b.md', `by ${owner}`)), 1, 'a mail address');
    want('that address in a tag is caught', behind((commit, git) => git({}, 'tag', '-a', 'v1', '-m', `by ${owner}`)), 1, 'a mail address');
    want('that address as a tag\'s maker is caught', behind((commit, git) => git({ committer: owner }, 'tag', '-a', 'v1', '-m', 'one')), 1, 'hidden one');
    want('a private word in the author\'s name of such a merge is caught', behind((commit) => commit({ author: owner, as: 'red fox' }, 'b.md', 'fine')), 1, 'line 5 of the list');
    want('another address in the author\'s name of such a merge is caught', behind((commit) => commit({ author: owner, as: `a ${other}` }, 'b.md', 'fine')), 1, 'a mail address');
    want('that address in the author\'s name, too, is caught', behind((commit) => commit({ author: owner, as: `a ${owner}` }, 'b.md', 'fine')), 1, 'a mail address');
    want('whoever commits here as GitHub with that author is caught', behind(null, { look: ['--staged'], env: { GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: owner, GIT_COMMITTER_NAME: 'GitHub', GIT_COMMITTER_EMAIL: HUB } }), 1, 'hidden one');
    want('a private word in the message of a merge by GitHub is caught', behind((commit) => commit({ author: owner }, 'b.md', 'fine', 'mentions zorgblatt')), 1, 'line 2 of the list');
    /** One commit as GitHub makes it, signed. `change`: what somebody makes of it afterwards. */
    const signed = ({ author = other, as = 'a', message = 'one (#1)', file = 'fine', committer = `GitHub <${HUB}>`, key = PAIR, kind = 0, unsigned = '', lie = 0, behind: more = '', change = (x) => x } = {}) => (commit, git, dir) => {
      fs.writeFileSync(path.join(dir, 'b.md'), file); git({}, 'add', '-A');
      const text = `tree ${git({}, 'write-tree')}\nparent ${git({}, 'rev-parse', 'HEAD')}\nauthor ${as} <${author}> 1798730631 +0000\ncommitter ${committer} 1798730631 +0100\n\n${message}\n`;
      const front = Buffer.from([4, kind, 1, 8, 0, 6, 5, 2, 0x6b, 0x36, 0x73, 0x87]), number = crypto.sign('sha256', Buffer.concat([Buffer.from(text), front, Buffer.from([4, 255, 0, 0, 0, front.length])]), key.privateKey), zeros = number.findIndex(Boolean), short = number.subarray(zeros);
      const bits = Buffer.alloc(2); bits.writeUInt16BE((short.length - 1) * 8 + 32 - Math.clz32(short[0]));
      const body = Buffer.concat([front, Buffer.from([0, unsigned.length + lie]), Buffer.from(unsigned), Buffer.alloc(2), bits, short, Buffer.from(more)]), long = body.length - 192;
      const letters = Buffer.concat([Buffer.from([0xc2, (long >> 8) + 192, long & 255]), body]).toString('base64').match(/.{1,64}/g).map((l) => ` ${l}\n`).join('');
      const raw = change(text.replace('\n\n', () => `\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n${letters} =AAAA\n -----END PGP SIGNATURE-----\n \n\n`));
      git({}, 'update-ref', 'HEAD', execFileSync('git', ['hash-object', '-t', 'commit', '-w', '--stdin'], { cwd: dir, input: raw, stdio: 'pipe' }).toString().trim());
    };
    const fox = at('redfox', 'home.example-company.com'), co = (mail) => `Co-authored-by: b <${mail}>`;
    want('any author in a commit that GitHub signed passes', behind(signed()), 0); want('and the owner\'s merge without a signature doesn\'t with it', behind(signed(), { known: false }), 1, 'hidden one');
    want('co-authors in a commit that GitHub signed pass', behind(signed({ message: `one (#1)\n\n* fine\n\n---------\n\n${co(other)}\n${co(ME)}\n${co(at('b', 'mail.example-company.com'))}` })), 0);
    for (const [what, how, says] of [['a signature by another key', { key: STRANGER }, 'hidden one'], ['another author than was signed', { change: (x) => x.replace('author a <', 'author c <') }, 'hidden one'], ['another message than was signed', { change: (x) => `${x}more\n` }, 'hidden one'], ['no signature', { change: (x) => x.replace(/\ngpgsig[^]*?SIGNATURE-----\n [^]*?SIGNATURE-----\n \n/, '\n') }, 'hidden one'],
      ['something unsigned in the signature', { unsigned: 'abc' }, 'hidden one'], ['a signature that speaks of something unsigned', { lie: 3 }, 'hidden one'], ['something behind the signature', { behind: 'abc' }, 'hidden one'], ['a signature of another kind', { kind: 1 }, 'hidden one'], ['another committer', { committer: `GitHub <${ME}>` }, 'hidden one'],
      ['an address elsewhere in the message', { message: `one\n\nby ${other}` }, 'a mail address'], ['an address in the first line', { message: `${co(other)} and more\n\nfine` }, 'a mail address'], ['a co-author line that isn\'t at the end', { message: `one\n\n${co(other)}\n\nmore` }, 'a mail address'], ['a co-author line as the whole message', { message: co(other) }, 'a mail address'], ['words behind the co-author\'s line', { message: `one\n\n${co(other)}\nby the way` }, 'a mail address'], ['words before the co-author\'s line', { message: `one\n\nby the way\n${co(other)}` }, 'a mail address'], ['a paragraph behind it with other line ends', { message: `one\n\n${co(other)}\r\n\r\nmore` }, 'a mail address'], ['a paragraph behind it after a space', { message: `one\n\n${co(other)}\n \nmore` }, 'a mail address'],
      ['letters behind the end of the signature', { change: (x) => { const y = x.replace(/=\n =AAAA/, '=\n QUJD\n =AAAA'); if (x === y) throw Error('the signature has no end'); return y; } }, 'hidden one'], ['an author\'s address with a coded letter', { author: at('some&#98;ody', 'home.example-company.com') }, 'hidden one'], ['an author\'s address with a letter coded otherwise', { author: at('some%62ody', 'home.example-company.com') }, 'hidden one'], ['a word in a co-author\'s name with other letters', { message: `one\n\nCo-authored-by: z\u00f6rgbl\u00e4tt <${other}>` }, 'line 3 of the list'],
      ['more behind the co-author', { message: `one\n\n${co(other)} ${other}` }, 'a mail address'], ['an address as the co-author\'s name', { message: `one\n\nCo-authored-by: ${other} <${ME}>` }, 'a mail address'],
      ['an address in the author\'s name', { as: `a ${other}` }, 'a mail address'], ['an address in a file', { file: `by ${other}` }, 'a mail address'], ['a private word in the author\'s name', { as: 'red fox' }, 'line 5 of the list'], ['a private word in the author\'s address', { author: fox }, 'line 5 of the list'], ['a private word in a co-author\'s address', { message: `one\n\n${co(fox)}` }, 'line 5 of the list'], ['a private word in the message', { message: 'mentions zorgblatt' }, 'line 2 of the list']])
      want(`in a commit that GitHub signed: ${what} is caught`, behind(signed(how)), 1, says);
    want('the owner\'s own, signed by GitHub, with a co-author passes', behind(signed({ author: owner, message: `one\n\n${co(other)}` })), 0); want('and without a signature the co-author is caught', behind(signed({ author: owner, message: `one\n\n${co(other)}`, key: STRANGER })), 1, 'a mail address');
    const listed = { env: { ORC_BLOOD_PRIVATE_WORDS: `zorgblatt quest\n${other}` } };
    want('in a commit that GitHub signed: an author\'s address that is in the list is caught', behind(signed(), listed), 1, 'line 2 of the list'); want('in a commit that GitHub signed: a co-author\'s address that is in the list is caught', behind(signed({ author: ME, message: `one\n\n${co(other)}` }), listed), 1, 'line 2 of the list');
  }
} finally { fs.rmSync(base, { recursive: true, force: true }); }
console.log(bad ? `${bad} of ${many} wrong` : `all ${many} right`);
process.exit(bad ? 1 : 0);
