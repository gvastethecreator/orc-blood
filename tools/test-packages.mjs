#!/usr/bin/env node
// Runs the unit tests of the engine's own packages, with the pinned compiler that `orc doctor --install` brings.
// Usage: node tools/test-packages.mjs [NAME...]      kit, plain, model, ...; without names every package of the workspace
// They run as programs of this computer, so they need its own clang, 16 or newer. Exit code: 0 all right, 1 not, 2 nothing was tested.
import path from 'node:path';
import { inLine } from '../cli/lib/line.mjs';
import { bringPackages } from '../cli/lib/project.mjs';
import { judgeClang, runBlood } from '../cli/lib/tools.mjs';
import { fromBlood, slowest, withoutSlowest } from './slow-tests.mjs';

const root = path.join(import.meta.dirname, '..');
const stop = (what, fix) => { console.error(`test-packages: ${what}. ${fix}`); process.exit(2); };
const clang = judgeClang();
if (!clang.ok) stop(clang.found ? `${clang.found} is older than ${clang.floor} (needs ${clang.need})` : `this computer has no ${clang.need}`, 'Install it; `orc doctor` names the command for this computer');
try {
  const code = await inLine(root, 'test-packages', async () => {
    await bringPackages(root);
    let worst = 0;
    const times = [];
    for (const name of process.argv.length > 2 ? process.argv.slice(2) : [null]) {
      const r = await runBlood(['test', '--slowest', '8', ...(name ? [name] : [])], { cwd: root });
      // told once at the end, for all packages together
      process.stdout.write(withoutSlowest(r.out));
      times.push(...fromBlood(r.out));
      process.stderr.write(r.err);
      if (r.code !== 0) worst = 1;
    }
    const slow = slowest(times);
    if (slow.length) console.log(slow.join('\n'));
    return worst;
  });
  process.exitCode = code;
} catch (e) { if (e.name !== 'Stopped') throw e; stop(e.message, e.fix); }
