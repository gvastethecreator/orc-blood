#!/usr/bin/env node
// What tools/name-gift.mjs takes and what it refuses, with made-up answers of GitHub and a small repo of its own. Usage: node tools/name-gift-test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { cell, commit, gift, LIST, REPO, withLine } from './name-gift.mjs';

const root = path.join(import.meta.dirname, '..'), at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-gift-')); after(() => fs.rmSync(at, { recursive: true }));
const HASH = 'a'.repeat(40), READ = 'b'.repeat(40), ASKS = 'Only if you like, it changes nothing for your entry:', TICK = "- [x] Name me in ORC BLOOD's repo as well: one commit there with me as its author, with my GitHub name and the hidden address of my account. It stays in the history for good";
const YES = `One entry.\r\n\r\n- [x] I made this\r\n\r\n${ASKS}\r\n\r\n${TICK}\r\n\r\nIf you couldn't run it, say so here.\r\n\r\n<!-- Agents: ask. -->\r\n`;
const file = (words) => { const b = Buffer.from(words); return { type: 'file', encoding: 'base64', size: b.length, content: b.toString('base64').replace(/.{60}/g, '$&\n') }; };
/** GitHub's answers for one good gift, with whatever a case changes in it. */
function hub({ pr = {}, user = {}, entry = {}, files, listed, later, seen = {}, folders = {}, said = {} } = {}) {
  const words = JSON.stringify({ name: 'Mossy boulder', kind: 'model', maker: 'Some-One', licence: 'CC0-1.0', ...entry }), sum = crypto.createHash('sha256').update(words).digest('hex');
  const changed = files ?? [{ filename: 'things/mossy-boulder/entry.json', status: 'added', sha: 'd'.repeat(40) }, { filename: 'things/mossy-boulder/boulder.glb', status: 'added', sha: 'c'.repeat(40) }];
  const own = { login: user.login ?? 'some-one' }, body = Object.hasOwn(pr, 'body') ? pr.body : YES, blobs = { 'boulder.glb': 'c'.repeat(40), 'entry.json': 'd'.repeat(40) };
  const folder = (ref) => Object.entries(folders[ref] ?? blobs).map(([name, sha]) => ({ name, type: 'file', sha }));
  const says = {
    ...Object.fromEntries(['issues/12/comments', 'pulls/12/comments', 'pulls/12/reviews'].map((what) => [`repos/${REPO}/${what}?per_page=100`, said[what] ?? []])),
    graphql: { data: { repository: { pullRequest: { body, author: own, editor: null, userContentEdits: { totalCount: 0, nodes: [] }, ...seen } } } },
    ...Object.fromEntries([HASH, READ, 'main'].map((ref) => [`repos/${REPO}/contents/things/mossy-boulder?ref=${ref}`, folder(ref)])),
    [`repos/${REPO}/pulls/12`]: { merged: true, merge_commit_sha: HASH, changed_files: changed.length, body: YES, base: { ref: 'main', repo: { full_name: REPO } }, user: { login: 'some-one', id: 4711, type: 'User', ...user }, ...pr },
    [`repos/${REPO}/pulls/12/files?per_page=100`]: changed,
    [`repos/${REPO}/contents/listed.json?ref=main`]: file(JSON.stringify(listed ?? { things: { 'mossy-boulder': { commit: READ, files: { 'boulder.glb': 'e'.repeat(64), 'entry.json': sum } } } })),
    [`repos/${REPO}/contents/things/mossy-boulder/entry.json?ref=${HASH}`]: file(later ?? words),
  };
  return (what) => { assert.ok(Object.hasOwn(says, what), `nobody should ask for ${what}`); return says[what]; };
}
const no = (change, why, number = 12) => assert.throws(() => gift(number, hub(change)), why);

test('a gift with a yes becomes one line and the hidden address of the account', () => {
  const { read, ...found } = gift('12', hub()); assert.match(read, /^[0-9a-f]{12}$/); assert.deepEqual(found, { id: 'mossy-boulder', login: 'some-one', mail: '4711+some-one@users.noreply.github.com', line: `| [Mossy boulder](https://github.com/${REPO}/tree/main/things/mossy-boulder) | model | [some-one](https://github.com/some-one) | CC0-1.0 |` });
});

test('no yes, no line', () => {
  const inside = (before, after = '') => YES.replace(ASKS, () => `${before}${ASKS}`).replace(TICK, () => `${TICK}${after}`);
  for (const body of [null, '', YES.replace('[x] Name', '[ ] Name'), 'I say: Name me in ORC BLOOD\'s repo', YES + YES, `${YES}- [ ] ${TICK.slice(6)}\n`, TICK, `${ASKS}\n${TICK}`, `Other words.\n\n${TICK}\n`, `${ASKS}\n \n${TICK}\n`, `${ASKS}\n\n${TICK.slice(0, 40)}`,
    // An example, a remark nobody sees, a formula, and words of their own behind it.
    `Please do not name me. This is the example I mean.\n\`\`\`\n${ASKS}\n\n${TICK}\n\`\`\`\n`, inside('```\n'), inside('~~~~\n'), inside('<!--\n'), inside('<details>\n'), inside('$$\n'), inside('', '. No, please don\'t'), inside('', '\nbut not me'), inside('', '\n\nName  me in\nORC BLOOD? Rather not'), YES.replace(TICK, `    ${TICK}`), YES.replace('- [x] Name', '- [\rx] Name'), YES.replace('- [x] Name', '- [\r\nx] Name'), YES.replace(TICK, `> ${TICK}`)]) no({ pr: { body } }, /isn't ticked/);
  for (const body of [YES, YES.replaceAll('\r\n', '\r'), YES.replace('[x] Name', '[X] Name'), YES.replaceAll('\r', ''), YES.replace('say so here.', 'say so here.\n\nI ran it: `all well`.')]) gift(12, hub({ pr: { body } }));
});

test('a tick by somebody else is no yes', () => {
  const by = (...logins) => ({ totalCount: logins.length, nodes: logins.map((login) => ({ editor: login && { login } })) });
  gift(12, hub({ seen: { editor: { login: 'some-one' }, userContentEdits: by('some-one', 'some-one') } }));
  for (const seen of [{ editor: { login: 'TheOrcDev' } }, { userContentEdits: by('some-one', 'TheOrcDev') }, { userContentEdits: by(null) }, { userContentEdits: { totalCount: 101, nodes: [] } }, { userContentEdits: null }, { author: null }, { author: { login: 'else' } }, { body: 'changed in between' }]) no({ seen }, /somebody else may have changed/);
});

test('whoever runs it has to have read the request as it is now', () => {
  const at = (pr, said) => gift(12, hub({ pr: { updated_at: '1', ...pr }, said })).read, first = at({}), one = { id: 1, updated_at: '1', body: 'Fine.' };
  assert.equal(at({}), first); assert.equal(gift('12', hub({ pr: { updated_at: '1' } })).read, first);
  for (const pr of [{ updated_at: '2' }, { body: `${YES}\nMore.` }]) assert.notEqual(at(pr), first);
  for (const what of ['issues/12/comments', 'pulls/12/comments', 'pulls/12/reviews']) {
    const signs = [[], [one], [{ ...one, id: 2 }], [{ ...one, updated_at: '2' }], [{ ...one, body: 'Please don\'t name me.' }], [{ ...one, state: 'APPROVED' }], [one, one]].map((all) => at({}, { [what]: all })); assert.equal(new Set(signs).size, signs.length, what);
    no({ said: { [what]: Array(100).fill(one) } }, /too many comments/); no({ said: { [what]: { message: 'no' } } }, /too many comments/);
  }
});

test('only what is merged there, by a person, one new thing at a time', () => {
  for (const pr of [{ merged: false }, { base: { ref: 'other', repo: { full_name: REPO } } }, { base: { ref: 'main', repo: { full_name: 'some-one/blood-resources' } } }, { merge_commit_sha: 'main' }]) no({ pr }, /isn't merged/);
  for (const user of [{ type: 'Bot' }, { login: 'a b' }, { login: '--upload-pack=x' }, { login: 'x\n' }, { login: 'x'.repeat(40) }, { id: '1' }, { id: -1 }, { id: undefined }]) no({ user }, /person's account/);
  no({ pr: { changed_files: 200 } }, /over 100/);
  const added = (f, sha = 'd'.repeat(40)) => ({ filename: f, status: 'added', sha }), E = 'things/mossy-boulder/entry.json', G = 'things/mossy-boulder/boulder.glb';
  no({ files: [added('README.md')] }, /exactly one/); no({ files: [added('things/a-b-c/entry.json'), added('things/d-e-f/entry.json')] }, /exactly one/);
  for (const files of [[{ ...added(E), status: 'modified' }], [added('things/../entry.json')], [added(E), { ...added(G), status: 'modified' }], [added(E), added('README.md')], [added(E), added('things/mossy-boulder/more/a.glb')], [added(E, null)], [added(G)]]) no({ files }, /exactly one/);
  // A file that came with it, but that the list there doesn't name.
  const a = 'things/mossy-boulder/a.glb', all = { 'a.glb': 'f'.repeat(40), 'boulder.glb': 'c'.repeat(40), 'entry.json': 'd'.repeat(40) };
  no({ files: [added(E), added(G, 'c'.repeat(40)), added(a, 'f'.repeat(40))], folders: { [HASH]: all, [READ]: all, main: all } }, /aren't those that were read/);
  // Somebody else's model was there, and only the entry came with this request.
  no({ files: [added(E)] }, /aren't those that were read/); no({ files: [added(E), added(G, 'f'.repeat(40))] }, /aren't those that were read/);
  for (const n of ['', '0', '1; ls', '../1', '12345678']) no({}, /no number/, n);
});

test('only what was read there, and as it was read', () => {
  no({ listed: { things: {} } }, /isn't in listed/); no({ listed: { things: { 'mossy-boulder': {} } } }, /isn't in listed/); no({ listed: [] }, /isn't in listed/);
  no({ later: '{"name":"Something else"}' }, /isn't the one that was read/);
  const other = { 'boulder.glb': 'f'.repeat(40), 'entry.json': 'd'.repeat(40) }, more = { 'a.glb': 'f'.repeat(40), 'boulder.glb': 'c'.repeat(40), 'entry.json': 'd'.repeat(40) };
  for (const folders of [{ main: other }, { [READ]: other }, { [HASH]: other }, { main: more }, { [HASH]: more, [READ]: more, main: more }]) no({ folders }, /aren't those that were read/);
});

test('nobody signs for somebody else, and kinds and licences are the known ones', () => {
  no({ entry: { maker: 'TheOrcDev' } }, /maker isn't/); no({ entry: { maker: undefined } }, /maker isn't/); no({ entry: { maker: ['some-one'] } }, /maker isn't/);
  no({ entry: { kind: 'model | x' } }, /its kind/); no({ entry: { licence: 'MIT' } }, /its licence/);
});

test('a name is words and nothing else', () => {
  assert.equal(cell('  Tom\'s  old oak, no-2 '), 'Tom\'s old oak, no-2');
  assert.equal(cell('Früher Ast 木'), 'Früher Ast 木');
  for (const bad of ['[a](https://b.c)', 'a | b', '<img src=x>', '`c`', '$(d)', 'a \\ b', 'some &amp;', '@somebody', 'some＠example.com', 'some﹫example', 'some.one', 'some_one', 'www.example.com', '*a*', '#1', '~a~']) assert.throws(() => cell(bad), /other signs/, bad);
  for (const bad of ['a\nb', 'a\u200bb', 'a\u202eb', 'a\u2028b', 'a\u0007b', `a${'\u0301'.repeat(3)}`, '\u3164', 'a\u3164', '\u115f\u1160', '\uffa0', ' - ', '\u0301']) assert.throws(() => cell(bad), /nobody sees/);
  for (const bad of ['', '   ', 'x'.repeat(41), undefined, 7, ['a']]) assert.throws(() => cell(bad), /1 to 40 signs/);
});

const list = fs.readFileSync(path.join(root, LIST), 'utf8');
const some = (id, name = id) => ({ id, login: 'some-one', mail: '4711+some-one@users.noreply.github.com', line: `| [${name}](https://github.com/${REPO}/tree/main/things/${id}) | model | [some-one](https://github.com/some-one) | CC0-1.0 |` });

test('lines stand in the order of their ids, and twice changes nothing', () => {
  const both = withLine(withLine(list, some('oak-b')), some('ash-a'));
  assert.ok(both.indexOf('things/ash-a)') < both.indexOf('things/oak-b)')); assert.equal(both, withLine(withLine(list, some('ash-a')), some('oak-b')));
  assert.equal(withLine(both, some('oak-b')), both); assert.equal(both.split('\n').length, list.split('\n').length + 2);
  assert.throws(() => withLine(both, some('oak-b', 'Other')), /stands in .* already/);
  assert.throws(() => withLine('# no table\n', some('oak-b')), /isn't there/); assert.throws(() => withLine(both.trimEnd(), some('oak-b')), /no new line at its end/); assert.throws(() => withLine(`${list}| x | y |\n`, some('oak-b')), /can't be read/);
  assert.match(withLine(`${list}\nMore words.\n`, some('oak-b')), /CC0-1\.0 \|\n\nMore words\.\n$/);
});

test('the commit has the person as author, us as committer, one file in it, and the guard lets it through', () => {
  const repo = path.join(at, 'repo'), git = (...a) => { const r = spawnSync('git', ['-C', repo, ...a], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true }); fs.writeFileSync(path.join(repo, LIST), list); spawnSync('git', ['init', '-q', '-b', 'next', repo]);
  for (const [k, v] of [['user.name', 'Us'], ['user.email', '1+us@users.noreply.github.com'], ['commit.gpgsign', 'false'], ['core.hooksPath', '/dev/null']]) git('config', k, v);
  git('add', '-A'); git('commit', '-qm', 'First');
  const found = gift(12, hub({ entry: { name: 'Tom\'s zorbstone' } }));
  assert.throws(() => commit(repo, found, 12), /this is next/); git('checkout', '-qb', 'names');
  fs.appendFileSync(path.join(repo, LIST), 'x'); assert.throws(() => commit(repo, found, 12), /isn't committed/); git('checkout', '-q', LIST);
  const made = commit(repo, found, 12);
  assert.equal(git('log', '-1', '--format=%H|%an|%ae|%cn|%ce'), `${made}|some-one|4711+some-one@users.noreply.github.com|Us|1+us@users.noreply.github.com`);
  assert.equal(git('show', '--name-only', '--format=%B', 'HEAD'), `Name who gave mossy-boulder\n\nPull request 12 in blood-resources.\n\n\n${LIST}`);
  assert.equal(git('status', '--porcelain'), ''); assert.equal(commit(repo, found, 12), null); assert.equal(git('rev-list', '--count', 'HEAD'), '2');
  const guard = spawnSync(process.execPath, [path.join(root, 'tools/guard.mjs')], { cwd: repo, encoding: 'utf8', env: { ...process.env, ORC_BLOOD_PRIVATE_WORDS: 'zorbquest\n' } }); assert.equal(guard.status, 0, guard.stdout + guard.stderr);
  // And it knows a private word in a name, since the name stands there as it is.
  const caught = spawnSync(process.execPath, [path.join(root, 'tools/guard.mjs')], { cwd: repo, encoding: 'utf8', env: { ...process.env, ORC_BLOOD_PRIVATE_WORDS: 'zorbstone\n' } }); assert.notEqual(caught.status, 0, 'the guard has to see the name');
  // Our own address has to be the hidden one, wherever Git takes it from. Otherwise nothing is written.
  const as = (env, work) => { const was = {}; for (const [k, v] of Object.entries(env)) { was[k] = process.env[k]; process.env[k] = v; } try { return work(); } finally { for (const [k, v] of Object.entries(was)) if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
  const same = () => { assert.equal(git('status', '--porcelain'), ''); assert.equal(git('rev-parse', 'HEAD'), made); };
  const mine = ['somebody', 'example.com'].join('@');
  for (const env of [{ GIT_COMMITTER_EMAIL: mine }, { GIT_COMMITTER_NAME: mine }, { GIT_COMMITTER_EMAIL: `${mine} 1+us@users.noreply.github.com` }]) { as(env, () => assert.throws(() => commit(repo, some('oak-b'), 13), /isn't the hidden one/)); same(); }
  git('config', 'user.email', mine); assert.throws(() => commit(repo, some('oak-b'), 13), /isn't the hidden one/); same(); git('config', 'user.email', '1+us@users.noreply.github.com');
  // A hook that says no leaves everything as it was, and so does one that adds something.
  git('config', 'core.hooksPath', at);
  fs.writeFileSync(path.join(at, 'prepare-commit-msg'), `#!/bin/sh\necho "Signed-off-by: Us <${mine}>" >> "$1"\n`, { mode: 0o755 }); assert.throws(() => commit(repo, some('oak-b'), 13), /something else than it should/); same(); fs.rmSync(path.join(at, 'prepare-commit-msg'));
  const keeps = (words, why = /something else than it should/) => { fs.writeFileSync(path.join(at, 'pre-commit'), `#!/bin/sh\n${words}\n`, { mode: 0o755 }); assert.throws(() => commit(repo, some('oak-b'), 13), why); same(); };
  keeps(`echo "Ask ${mine}" >> ${LIST}; git add ${LIST}`); keeps(`echo "Ask ${mine}" >> ${LIST}`); keeps(`chmod +x ${LIST}; git update-index --chmod=+x ${LIST}; chmod -x ${LIST}`);
  // A filter of Git that changes the words on their way in, and a second commit behind ours.
  fs.writeFileSync(path.join(repo, '.git/info/attributes'), `${LIST} filter=more\n`); git('config', 'filter.more.clean', 'sed s/oak-b/oak-c/g'); fs.rmSync(path.join(at, 'pre-commit'));
  assert.throws(() => commit(repo, some('oak-b'), 13), /keep something else/); fs.rmSync(path.join(repo, '.git/info/attributes')); git('config', '--unset', 'filter.more.clean'); same();
  fs.writeFileSync(path.join(at, 'post-commit'), '#!/bin/sh\n[ -n "$AGAIN" ] || AGAIN=1 git commit -q --allow-empty -m more\n', { mode: 0o755 }); assert.throws(() => commit(repo, some('oak-b'), 13), /something else than it should/); same(); fs.rmSync(path.join(at, 'post-commit'));
  fs.writeFileSync(path.join(at, 'pre-commit'), '#!/bin/sh\necho x > more; git add more\n', { mode: 0o755 }); assert.throws(() => commit(repo, some('oak-b'), 13), (e) => /something else than it should/.test(e.message) && /[a-z]\. Something else lies in this folder now that wasn't there before/.test(e.message)); fs.rmSync(path.join(repo, 'more')); same();
  fs.writeFileSync(path.join(at, 'pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 }); assert.throws(() => commit(repo, some('oak-b'), 13), /Nothing is pushed/); same();
});
