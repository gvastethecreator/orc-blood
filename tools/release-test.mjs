#!/usr/bin/env node
// What tools/release.mjs writes and what it refuses, in a small repo of its own. The tests that it runs before a tag are
// not run here: empty files stand for them, and one small file for those of `orc`. Usage: node tools/release-test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const root = path.join(import.meta.dirname, '..'), at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-release-')), repo = path.join(at, 'repo'), file = (f) => path.join(repo, f);
after(() => fs.rmSync(at, { recursive: true }));
const git = (...a) => { const r = spawnSync('git', ['-C', repo, '-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...a], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
const commit = () => { git('add', '-A'); git('commit', '-q', '--no-verify', '-m', 'next'); };
const release = (...a) => { const { ORC_REPO, NODE_TEST_CONTEXT, ...env } = process.env, r = spawnSync(process.execPath, [file('tools/release.mjs'), ...a], { encoding: 'utf8', env }); return { code: r.status, said: r.stdout + r.stderr }; };
const refuses = (a, why) => { const before = git('status', '--porcelain'), r = release(...a); assert.equal(r.code, 1, r.said); assert.match(r.said, why); assert.equal(git('status', '--porcelain'), before, 'a refusal changes nothing'); };
const log = (text) => fs.writeFileSync(file('CHANGELOG.md'), fs.readFileSync(file('CHANGELOG.md'), 'utf8').replace('## Unreleased\n', `## Unreleased\n\n${text}\n`));
const swap = (f, from, to) => { const t = fs.readFileSync(file(f), 'utf8'); assert.match(t, from); fs.writeFileSync(file(f), t.replace(from, to)); };

for (const f of ['tools/release.mjs', 'cli/lib', 'cli/package.json', 'cli/web/game.js', 'workspace.blood']) fs.cpSync(path.join(root, f), file(f), { recursive: true });
swap('cli/package.json', /"version": "[^"]*"/, '"version": "0.1.0"');
fs.writeFileSync(file('CHANGELOG.md'), '# Changes\n\n## Unreleased\n');
spawnSync('git', ['init', '-q', '-b', 'main', repo]);
commit();

test('the first version, and what stands in the changelog moves under its number', () => {
  refuses(['prepare', '0.1.0'], /nothing stands under/);
  refuses(['prepare', 'v0.1'], /say the number/);
  log('### New\n- all of it');
  refuses(['prepare', '0.1.0'], /not committed/);
  commit();
  assert.equal(release('prepare', '0.1.0').code, 0);
  assert.match(fs.readFileSync(file('CHANGELOG.md'), 'utf8'), /^## Unreleased\n\n## 0\.1\.0 \(\d{4}-\d\d-\d\d\)\n\n### New\n- all of it$/m);
  commit();
  git('tag', '-a', 'v0.1.0', '-m', 'x');
});

test('the step fits what stands there, and a break that a program can see has to stand there', () => {
  log('### Mended\n- a');
  commit();
  refuses(['prepare', '0.1.0'], /is out already/);
  swap('workspace.blood', /toolchain: "[^"]*"/, 'toolchain: "0.0.99"');
  commit();
  refuses(['prepare', '0.1.1'], /version of Blood went from [\d.]+ to 0\.0\.99/);
  swap('cli/web/game.js', /const ABI = \d+/, 'const ABI = 99');
  log('### Breaks\n- b\n');
  commit();
  refuses(['prepare', '0.1.1'], /comes 0\.2\.0, not 0\.1\.1/);
  assert.equal(release('prepare', '0.2.0').code, 0);
  assert.equal(JSON.parse(fs.readFileSync(file('cli/package.json'), 'utf8')).version, '0.2.0');
});

test('a tag only for what is main, whole, and has its number', () => {
  refuses(['tag'], /not committed/);
  commit();
  refuses(['tag'], /origin can't be reached/);
  const origin = path.join(at, 'origin.git');
  spawnSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  git('remote', 'add', 'origin', origin);
  git('push', '-q', '--no-verify', 'origin', 'main', 'v0.1.0');
  refuses(['tag'], /the hooks are not on/);
  git('config', 'core.hooksPath', '.githooks');
  log('### New\n- late');
  commit();
  refuses(['tag'], /not what main is/);
  git('push', '-q', '--no-verify', 'origin', 'main');
  refuses(['tag'], /something stands under "Unreleased"/);
  refuses(['dance'], /it knows/);
  assert.equal(git('tag', '--list'), 'v0.1.0');
});

test('a test of orc that never ran makes the check fail, though node says that all passed', () => {
  const tests = file('cli/tests/some.test.mjs'), begin = "import { test } from 'node:test';\ntest('first', () => {});\n";
  for (const f of ['tools/test-cli.mjs', 'tools/none-missing.mjs', 'tools/slow-tests.mjs']) fs.cpSync(path.join(root, f), file(f));
  // the other checks, each as a file that does nothing
  for (const f of new Set(fs.readFileSync(file('tools/release.mjs'), 'utf8').match(/(?<=')[\w/.-]+\.(?:mjs|sh)(?=')/g))) if (!fs.existsSync(file(f))) { fs.mkdirSync(path.dirname(file(f)), { recursive: true }); fs.writeFileSync(file(f), ''); }
  fs.mkdirSync(path.dirname(tests), { recursive: true });
  fs.writeFileSync(tests, `${begin}test('second', () => {});\n`);
  const whole = release('check');
  assert.equal(whole.code, 0, whole.said);
  assert.match(whole.said, /^ok {3}orc's tests/m);
  fs.writeFileSync(tests, `${begin}test('ends all', () => process.exit(0));\ntest('never', () => {});\n`);
  const early = release('check');
  assert.equal(early.code, 1, early.said);
  assert.match(early.said, /^FAIL orc's tests[^]*fail 0[^]*MISSING[^]*some\.test\.mjs:4 {2}test\('never'/m);
  assert.match(early.said, /release: 1 of \d+ failed/);
});
