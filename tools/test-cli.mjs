#!/usr/bin/env node
// Runs the tests of `orc`, and says at the end which took longest, how many ran, and which were skipped and why. A test that never ran makes the round fail.
// Usage: node tools/test-cli.mjs [FILE.test.mjs... or options of node --test]      without files all of cli/tests
// At most eight files run at once (slow-tests.mjs says why). --test-concurrency=N takes another number.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { reckon } from './none-missing.mjs';
import { atOnce, slowest } from './slow-tests.mjs';

const isFile = (a) => a.endsWith('.mjs') && !a.startsWith('-');
const root = path.join(import.meta.dirname, '..'), given = process.argv.slice(2), some = given.some(isFile);
const files = some ? [] : fs.readdirSync(path.join(root, 'cli/tests')).filter((f) => f.endsWith('.test.mjs')).map((f) => path.join(root, 'cli/tests', f));
const notes = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-tests-')), told = path.join(notes, 'told');
try {
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', '--test-reporter-destination=stdout', `--test-reporter=${pathToFileURL(path.join(import.meta.dirname, 'none-missing.mjs'))}`, `--test-reporter-destination=${told}`, `--test-concurrency=${atOnce(os.availableParallelism())}`, ...given, ...files], { stdio: 'inherit' });
  const asked = [...files, ...given.filter(isFile).flatMap((a) => (fs.existsSync(a) ? [a] : fs.globSync(a))).map((f) => path.resolve(f))].map((f) => ({ file: fs.realpathSync(f), source: fs.readFileSync(f, 'utf8') }));
  // node passes over options that stand after a file
  const options = given.slice(0, some ? given.findIndex(isFile) : undefined);
  const { lines, good, times } = reckon(asked, fs.existsSync(told) ? fs.readFileSync(told, 'utf8') : '', options.filter((a) => /^--test-(?:name-pattern|skip-pattern|only|shard)\b/.test(a)));
  const slow = slowest(times);
  console.log(`\n${[...slow, ...(slow.length ? [''] : []), ...lines].join('\n')}`);
  process.exitCode = r.status || (good ? r.status ?? 1 : 1);
} finally { fs.rmSync(notes, { recursive: true, force: true }); }
