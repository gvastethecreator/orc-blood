#!/usr/bin/env node
// The engine checks in AGENTS.md. Keep going after a failure so the summary says what else needs work.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const args = process.argv.slice(2);
const usage = 'Usage: node tools/check-all.mjs [--fast] [--list] [--help]';
for (const arg of args) {
  if (!['--fast', '--list', '--help'].includes(arg)) {
    console.error(`Unknown option "${arg}". ${usage}`);
    process.exit(2);
  }
}
if (args.includes('--help')) {
  console.log(usage + '\n  --fast  Leave out the snippets and all tests of cli/, also those that need no browser. Run packages if Blood and clang 16+ are ready.\n  --list  Print the checks in order without running them.');
  process.exit(0);
}

const packages = ['tools/test-packages.mjs', 'kit', 'plain', 'figure', 'carve'];
const cli = ['tools/test-cli.mjs', 'cli/tests/*.test.mjs'];
const snippets = ['docs/check-snippets.mjs'];
const plan = [
  ['Shaders', ['kit/plain/make-shader.mjs', '--check']],
  ['Packages', packages],
  ['Snippets', snippets],
  ['Guard tests', ['tools/guard-test.mjs']],
  ['Release tests', ['tools/release-test.mjs']],
  ['Who gave something', ['tools/name-gift-test.mjs']],
  ['CLI tests', cli],
  ['Guard', ['tools/guard.mjs']],
];

async function skip(command) {
  if (!args.includes('--fast')) return '';
  if (command === cli || command === snippets) return 'left out by --fast';
  if (command !== packages || args.includes('--list')) return '';
  const { judgeClang, pins, wrong } = await import('../cli/lib/tools.mjs');
  const missing = [];
  if (!pins || wrong('blood')) missing.push('Blood is missing or damaged. Run node cli/orc.mjs doctor --install.');
  const clang = judgeClang();
  if (!clang.ok) missing.push(`Install ${clang.need}. Run node cli/orc.mjs doctor for instructions.`);
  return missing.join(' ');
}

function run(command) {
  let argv = command;
  if (command === cli) {
    const files = fs.readdirSync(path.join(root, 'cli/tests')).filter(f => f.endsWith('.test.mjs')).sort();
    if (!files.length) throw Error('No CLI tests found. Check the files in cli/tests.');
    argv = ['tools/test-cli.mjs', ...files.map(f => 'cli/tests/' + f)];
  }
  // Blood reports refusals separately. Require a clean result for each package.
  const capture = command === packages;
  const r = spawnSync(process.execPath, argv, { cwd: root, stdio: capture ? ['inherit', 'pipe', 'pipe'] : 'inherit', encoding: 'utf8', maxBuffer: 16 << 20 });
  if (capture) {
    if (r.stdout) process.stdout.write(r.stdout);
    if (r.stderr) process.stderr.write(r.stderr);
  }
  if (r.error) throw r.error;
  if (r.status !== 0) throw Error(r.signal ? 'Stopped by ' + r.signal : 'Exit ' + r.status);
  if (capture) {
    const results = (r.stdout + '\n' + r.stderr).split(/\r?\n/).filter(line => /\bfailed=\d+/.test(line));
    if (results.length !== packages.length - 1 || results.some(line => !/\bfailed=0\b/.test(line) || !/\brefused=0\b/.test(line))) {
      throw Error('Expected failed=0 and refused=0 for every package. Check the results above.');
    }
  }
}

const summary = [];
for (const [name, command] of plan) {
  const start = performance.now();
  const show = name + '  node ' + command.join(' ');
  let status = 'PASS';
  try {
    const reason = await skip(command);
    if (args.includes('--list')) {
      if (!reason) console.log(show);
      continue;
    }
    if (reason) {
      status = 'SKIP';
      console.log(`SKIP ${name}: ${reason}`);
    } else {
      console.log('\n' + show);
      run(command);
    }
  } catch (error) {
    status = 'FAIL';
    process.exitCode = 1;
    console.error(`FAIL ${name}: ${error.message}`);
  }
  summary.push(`${status}  ${name.padEnd(15)} ${((performance.now() - start) / 1000).toFixed(1)} s`);
}
if (summary.length) {
  console.log('\n' + summary.join('\n'));
  console.log(process.exitCode ? 'failed' : summary.some(s => s.startsWith('SKIP')) ? 'passed with skips' : 'passed');
}
