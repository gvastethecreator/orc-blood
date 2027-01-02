// The engine's version: where it stands, who says it, and how a game's engine is told from this one. Needs no tools.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { changes, changesSince, compare, inWords, numbers } from '../lib/version.mjs';
import { engine } from './engines.mjs';
import { says } from './kit.mjs';

const ROOT = path.join(import.meta.dirname, '../..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('numbers: only X.Y.Z, and 0.10.0 is newer than 0.9.1', () => {
  assert.deepEqual(numbers('0.10.2'), [0, 10, 2]);
  for (const v of ['1.0', '01.0.0', '1.0.0-beta', 'v1.0.0', '', null, undefined]) assert.equal(numbers(v), null, String(v));
  assert.ok(compare('0.10.0', '0.9.1') > 0 && compare('0.1.0', '0.1.1') < 0 && compare('1.0.0', '1.0.0') === 0);
});

/** Pairs of lines in one section (Breaks, New, Mended) that begin with the same eight words, whatever is bold or code in them. Git puts both forms of a
 *  line in when two changes meet, without a conflict. Eight, because honest lines often share the first five or six: `orc make` and `orc move`: a … */
function alike(text) {
  const seen = new Map(), pairs = [];
  let section = '';
  for (const line of text.split('\n')) {
    section = /^### (.+)/.exec(line)?.[1].trim() ?? section;
    if (!line.startsWith('- ')) continue;
    const key = `${section}: ${line.slice(2).replace(/[*`]/g, '').trim().split(/\s+/).slice(0, 8).join(' ').toLowerCase()}`;
    if (seen.has(key)) pairs.push([seen.get(key), line]); else seen.set(key, line);
  }
  return pairs;
}

test('CHANGELOG.md: no line of what is not out yet stands there twice, in an older and a newer form', () => {
  const [{ text }] = changes(read('CHANGELOG.md')), pairs = alike(text);
  assert.equal(pairs.length, 0, `these begin alike, keep what is true in both:\n${pairs.flat().join('\n')}`);
  const old = '- **A figure only loses a part in a game that says so.** It is drawn whole.', now = '- A figure only loses a part in a `game` that says so. It is drawn whole, and `orc upgrade` names the place.';
  assert.deepEqual(alike(`### Breaks\n\n${old}\n- Another.\n${now}\n`), [[old, now]]);
  // also when the section itself came twice, but not in two sections, nor where only the first words are the same
  assert.deepEqual(alike(`### New\n${old}\n### Mended\n- Another.\n### New\n${now}\n`), [[old, now]]);
  assert.deepEqual(alike(`### Breaks\n${old}\n### New\n${now}\n- \`orc make\` and \`orc move\`: a figure in two parts walks.\n- \`orc make\` and \`orc move\`: a figure of one part walks.\n`), []);
});

test('CHANGELOG.md: what is not out yet on top, then each version once, the newest first and none newer than this one', () => {
  const all = changes(read('CHANGELOG.md')), { version } = JSON.parse(read('cli/package.json')), out = all.slice(1).map((c) => c.version);
  assert.ok(numbers(version));
  assert.equal(all[0].head, 'Unreleased');
  assert.ok(out.every(numbers), String(out));
  for (let i = 1; i < out.length; i++) assert.ok(compare(out[i - 1], out[i]) > 0, `${out[i - 1]} stands above ${out[i]}`);
  if (out.length) assert.equal(out[0], version);
  for (const c of all) for (const [, title] of c.text.matchAll(/^### (.*)$/gm)) assert.ok(['New', 'Breaks', 'Mended'].includes(title), `${c.head} has a part "${title}"`);
});

test('what a game has not seen yet', () => {
  const all = changes('# C\n\n## Unreleased\n\n### Breaks\n- c\n\n### New\n- d\n\n## 0.2.0 (2027-01-01)\n\n### New\n- b\n\n## 0.1.0 (2026-12-27)\n\nfirst\n');
  assert.deepEqual(all.map((c) => [c.version, c.breaks]), [[null, '- c'], ['0.2.0', ''], ['0.1.0', '']]);
  assert.deepEqual(changesSince('0.1.0', all).map((c) => c.version), [null, '0.2.0']);
  assert.deepEqual(changesSince(null, all).length, 3);
});

test('orc --version: number, commit, how far after the tag, and Blood; without Git only the number', async () => {
  const e = engine();
  try {
    const commit = e.release({ version: '0.3.0' }), bare = await e.orc('.', ['--version']);
    assert.deepEqual([bare.code, bare.json.version, bare.json.commit, bare.json.since, bare.json.changed], [0, '0.3.0', commit, null, false]);
    e.git('tag', '-a', 'v0.3.0', '-m', 'x');
    e.release({ version: '0.3.0', more: { new: 'x' } });
    fs.writeFileSync(e.file('kit/kit.blood'), 'changed');
    const { json } = await e.orc('.', ['--version']);
    assert.deepEqual([json.since, json.changed], [1, true]);
    assert.match(inWords(json), /^ORC BLOOD 0\.3\.0 \(commit \w{12}, 1 commit after v0\.3\.0, with changes that are not committed, Blood 0\.0\.\d+\)$/);
    fs.renameSync(e.file('.git'), path.join(e.at, 'gone'));
    const none = await e.orc('.', ['--version']), without = await e.orc('.', ['--version'], { PATH: os.tmpdir() });
    for (const r of [none, without]) assert.deepEqual([r.code, r.json.version, r.json.commit], [0, '0.3.0', null], r.said);
    // Unpacked inside somebody else's repository: that one's commit is none of ours.
    spawnSync('git', ['init', '-q', e.at]);
    assert.equal((await e.orc('.', ['--version'])).json.commit, null);
  } finally { e.end(); }
  const text = spawnSync(process.execPath, [path.join(ROOT, 'cli/orc.mjs'), '--version'], { encoding: 'utf8' });
  assert.match(text.stdout, /^ORC BLOOD \d+\.\d+\.\d+ \(.*\)\n$/);
});

test('a new game knows its version, and orc check --quick says how the two stand', async (t) => {
  const e = engine();
  const look = async (name) => { const { json } = await e.orc(name, ['check', '--quick']); return { json, line: json.checks?.find((c) => c.name === 'engine')?.what, hint: json.hints?.find((h) => h.where === 'engine') }; };
  try {
    const commit = e.release({ version: '0.1.0' });
    await e.game('g');
    const had = JSON.parse(e.read('g', 'engine/sums.json'));
    assert.deepEqual([had.from, had.version, had.commit, had.blood], ['ORC BLOOD', '0.1.0', commit, JSON.parse(JSON.stringify(had.blood))]);
    assert.deepEqual(Object.keys(had.made), ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'game/web.blood']);
    const same = await look('g');
    if (!same.json.checks) return t.skip('the tools are not here: orc doctor --install');
    assert.match(same.line, /^ORC BLOOD 0\.1\.0 \(commit \w+\), the same files as in this orc$/);
    assert.equal(same.hint, undefined);

    e.release({ version: '0.1.1', kit: 'namespace kit\npub fn pace() -> f32 { 0.0625 }\n', log: '### New\n- a\n' });
    const older = await look('g');
    assert.match(older.line, /ORC BLOOD 0\.1\.0 .*This orc is 0\.1\.1 .*would change 1 of its files: orc upgrade shows them/);
    assert.equal(older.hint, undefined, 'nothing breaks, so nobody has to look');
    e.release({ version: '0.2.0', kit: 'namespace kit\npub fn pace() -> f32 { 0.0625 }\n// b\n', log: '### Breaks\n- b\n' });
    const breaks = await look('g');
    assert.match(breaks.hint.what, /this orc is 0\.2\.0 .*breaks something/);
    assert.match(breaks.hint.fix, /orc upgrade/);
    assert.equal(breaks.json.verdict, 'pass', 'the verdict is for what was tried');

    // Another Blood in the game: with an older engine both change together.
    fs.writeFileSync(e.in('g', 'workspace.blood'), e.read('g', 'workspace.blood').replace(/toolchain: "[^"]*"/, 'toolchain: "0.0.1"'));
    assert.ok(says((await look('g')).json, /workspace/, /asks for Blood 0\.0\.1/).fix.includes('orc upgrade'));
    fs.writeFileSync(e.in('g', 'workspace.blood'), e.read('g', 'workspace.blood').replace('0.0.1', had.blood));

    const record = (r) => fs.writeFileSync(e.in('g', 'engine/sums.json'), JSON.stringify(r)), { version, made, blood, ...old } = had;
    record(old);
    assert.match((await look('g')).line, /from before 0\.1\.0 \(commit/);
    fs.appendFileSync(e.in('g', 'engine/kit/kit.blood'), '// mine\n');
    assert.match((await look('g')).line, /changed by hand since/);
    record({ ...had, version: '0.9.0' });
    assert.match((await look('g')).hint.what, /0\.9\.0.*0\.2\.0.*which is older/);
    record({ ...had, version: '0.2.0', commit: 'f'.repeat(40) });
    assert.match((await look('g')).hint.what, /nobody can say which is newer/);
    return undefined;
  } finally { e.end(); }
});
