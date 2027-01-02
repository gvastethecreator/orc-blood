import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const file = path.join(import.meta.dirname, 'check-all.mjs');
const run = (...args) => spawnSync(process.execPath, [file, ...args], { encoding: 'utf8' });

test('help names both modes and an unknown option is an error', () => {
  const help = run('--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--fast/);
  assert.match(help.stdout, /--list/);
  const wrong = run('--bogus');
  assert.equal(wrong.status, 2);
  assert.match(wrong.stderr, /Unknown option.*--bogus/);
});

test('list gives the commands in order, with no browser or snippets in fast mode', () => {
  const commands = [
    'kit/plain/make-shader.mjs --check',
    'tools/test-packages.mjs kit plain figure carve',
    'docs/check-snippets.mjs',
    'tools/guard-test.mjs',
    'tools/release-test.mjs',
    'tools/name-gift-test.mjs',
    'tools/test-cli.mjs cli/tests/*.test.mjs',
    'tools/guard.mjs',
  ];
  for (const fast of [false, true]) {
    const r = run('--list', ...(fast ? ['--fast'] : []));
    assert.equal(r.status, 0, r.stderr);
    const got = r.stdout.trim().split(/\r?\n/).map(line => line.split('  node ')[1]);
    assert.deepEqual(got, fast ? commands.filter((_, i) => i !== 2 && i !== 6) : commands);
  }
});

test('a broken checkout reports failures, carries on to the guard and exits 1', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-check-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const tools = path.join(root, 'tools');
  fs.mkdirSync(tools);
  const copy = path.join(tools, 'check-all.mjs');
  fs.copyFileSync(file, copy);
  // Even a command that exits cleanly can leave a test uncompiled.
  fs.writeFileSync(path.join(tools, 'test-packages.mjs'), "for (const name of process.argv.slice(2)) console.log('failed=0 refused=' + (name === 'kit' ? 1 : 0));");
  const r = spawnSync(process.execPath, [copy], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL  Shaders/);
  assert.match(r.stderr, /FAIL Packages: Expected failed=0 and refused=0/);
  assert.match(r.stdout, /FAIL  Guard\s+[\d.]+ s/);
});
