// A round of tests says how many ran, and a test that never ran makes it fail.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import report, { places, reckon } from '../../tools/none-missing.mjs';
import { atOnce } from '../../tools/slow-tests.mjs';

const box = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-none-missing-'));
after(() => fs.rmSync(box, { recursive: true, force: true }));
// put together here, so that these lines don't count as tests of this file
const t = 'te' + 'st', head = `import { ${t} } from 'node:${t}';\n`;
/** A round of tools/test-cli.mjs over one such file. */
function round(name, text, ...options) {
  const file = path.join(box, `${name}.test.mjs`), env = { ...process.env };
  fs.writeFileSync(file, head + text);
  delete env.NODE_TEST_CONTEXT;      // else node takes it for a part of this one
  const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '../../tools/test-cli.mjs'), ...options, file], { encoding: 'utf8', env });
  return { code: r.status, out: r.stdout + r.stderr };
}

test('a whole round counts its tests and gives the reasons of those it skipped', () => {
  const { code, out } = round('whole', `${t}('one', () => {});\nfor (const x of ['a', 'b']) ${t}(\`loop \${x}\`, () => {});\n${t}('far', { skip: 'only for Mars' }, () => {});\n${t}('silent', { skip: true }, () => {});\n${t}('late', (c) => c.skip('no tools'));\n`);
  assert.equal(code, 0, out);
  assert.match(out, /\n3 tests of 1 file ran, 3 skipped:\n {2}1 because: only for Mars \(whole\.test\.mjs\)\n {2}1 because: no reason given \(whole\.test\.mjs\)\n {2}1 because: no tools/);
  assert.doesNotMatch(out, /MISSING/);
});
test('a file that ends early is red, though node says that it passed', () => {
  const { code, out } = round('early', `${t}('first', () => {});\n${t}('ends all', () => process.exit(0));\n${t}('never', () => {});\n`);
  assert.equal(code, 1, out);
  assert.match(out, /MISSING {2}3 never ran[^]*early\.test\.mjs:4 {2}test\('never'/);
  assert.match(out, /fail 0/, 'node itself found nothing');
});
test('one that is never made is red, and so is a file without any', () => {
  const kept = round('kept', `${t}('there', () => {});\nif (process.env.NOBODY_SETS_THIS) ${t}('kept away', () => {});\nfor (const x of []) ${t}(\`none \${x}\`, () => {});\n`);
  assert.equal(kept.code, 1, kept.out);
  assert.match(kept.out, /1 test of 1 file ran, 0 skipped\nMISSING {2}2 never ran[^]*kept\.test\.mjs:3 [^]*kept\.test\.mjs:4 /);
  const empty = round('empty', '');
  assert.equal(empty.code, 1, empty.out);
  assert.match(empty.out, /MISSING {2}A test file without a test:\n {2}empty\.test\.mjs/);
});
test('a choice leaves tests out on purpose: said, and not red; a failed one stays red', () => {
  const { code, out } = round('choice', `${t}('one', () => {});\n${t}('two', () => {});\n`, '--test-name-pattern=one');
  assert.equal(code, 0, out);
  assert.match(out, /1 test of 1 file ran, 0 skipped\nNot all of them: --test-name-pattern=one left out 1 /);
  const nobody = round('nobody', `${t}('one', () => {});\n`, '--test-name-pattern=two');
  assert.equal(nobody.code, 1, nobody.out);
  assert.match(nobody.out, /MISSING {2}Nothing ran: --test-name-pattern=two fits no test/);
  const failed = round('failed', `${t}('one', () => { throw Error('no'); });\n${t}('two', () => {});\n`);
  assert.equal(failed.code, 1);
  assert.match(failed.out, /\n2 tests of 1 file ran, 1 failed, 0 skipped\n/);
});
test('few files run at once, however many cores there are, and a number given by hand counts', () => {
  assert.deepEqual([1, 2, 4, 8, 9, 10, 32, 128].map(atOnce), [1, 1, 3, 7, 8, 8, 8, 8]);
  const folder = path.join(box, 'many'), env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  fs.mkdirSync(folder);
  // twelve files that each write down from when to when they ran
  const files = Array.from({ length: 12 }, (_, i) => path.join(folder, `f${i}.test.mjs`));
  for (const f of files) fs.writeFileSync(f, `import fs from 'node:fs';\n${head}${t}('waits', async () => { const from = Date.now(); await new Promise((r) => setTimeout(r, 400)); fs.writeFileSync(import.meta.filename + '.ran', JSON.stringify([from, Date.now()])); });\n`);
  /** The most of them that ran at the same moment. */
  const most = (some, ...options) => {
    const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '../../tools/test-cli.mjs'), ...options, ...some], { encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const ran = some.map((f) => JSON.parse(fs.readFileSync(`${f}.ran`, 'utf8')));
    return Math.max(...ran.map(([from]) => ran.filter(([a, b]) => a <= from && from < b).length));
  };
  const all = most(files);
  assert.ok(all <= atOnce(os.availableParallelism()), `${all} at once`);
  assert.equal(most(files.slice(0, 3), '--test-concurrency=1'), 1);
});
test('every way to make a test is known by the place that node tells for it', () => {
  const it = 'i' + 't', all = `import { before, describe, ${it} } from 'node:${t}';\nbefore(() => {});\n${t}.skip('left', () => {});\n${t}.todo('later');\n${t}('soon', { todo: 'needs a pad' }, () => { throw Error('no'); });\n${it}('is', () => {});\n${it}.skip('is not', () => {});\ndescribe('group', () => { ${t}('in it', () => {}); ${it}('too', () => {}); });\n${t}.only('this', () => {});\n${t}('parts', async (c) => { await c.${t}('part', () => {}); });\n`;
  const { code, out } = round('ways', all);
  assert.equal(code, 0, out);
  assert.match(out, /\n5 tests of 1 file ran, 4 skipped:\n {2}2 because: no reason given [^\n]*\n {2}1 because: still to do, no reason given [^\n]*\n {2}1 because: still to do, needs a pad /);
  const only = round('only', `${t}.only('this', () => {});\n${t}('that', () => {});\n`, '--test-only');
  assert.equal(only.code, 0, only.out);
  assert.match(only.out, /1 test of 1 file ran, 0 skipped\nNot all of them: --test-only left out 1 /);
});
test('what is written down: whole tests with their time, failed ones too, and neither files nor parts of a test', async () => {
  const file = '/x/cli/tests/a.test.mjs', ended = (name, line, ms, more = {}, type = 'test:pass') => ({ type, data: { name, nesting: 0, file, line, column: 1, details: { duration_ms: ms }, ...more } });
  const events = [ended('long', 2, 30000), ended('broken', 3, 25000, {}, 'test:fail'), ended('part', 2, 29000, { nesting: 1, column: 30 }), ended(file, 1, 90000), ended('suite', 2, 80000, { details: { duration_ms: 80000, type: 'suite' } }), { type: 'test:start', data: {} }];
  let told = '';
  for await (const line of report((async function* all() { yield* events; })())) told += line;
  const { times, lines, good } = reckon([{ file, source: `\n${t}('long');\n${t}('broken');\n` }], told);
  assert.deepEqual(times, [{ name: 'long', seconds: 30, where: 'a.test.mjs' }, { name: 'broken', seconds: 25, where: 'a.test.mjs' }]);
  assert.deepEqual([lines, good], [['2 tests of 1 file ran, 1 failed, 0 skipped'], true]);
});
test('where tests are made: two with one name are two, parts and comments are none', () => {
  const source = `// ${t}('told')\n${t}('a', async (x) => { await x.${t}('part', () => {}); });\n  await ${t}('a', () => {});\n/a/.${t}('a'); const s = "${t}(1)";\n`;
  assert.deepEqual(places(source).map(({ line, column }) => [line, column]), [[2, 1], [3, 9]]);
  assert.equal(places(`import { ${t} } from 'node:${t}';\nconst it = (x) => x;\nit('is its own');\n`).length, 0, 'a function of the file');
  const file = '/x/a.test.mjs', told = (line, column) => `${JSON.stringify({ file, line, column, name: 'a', ok: true })}\n`;
  assert.equal(reckon([{ file, source }], told(2, 1) + told(3, 9)).good, true);
  assert.equal(reckon([{ file, source }], told(2, 1) + told(2, 1)).good, false, 'the same one twice is not both');
  assert.equal(reckon([{ file, source }], told(2, 1) + told(3, 9).slice(0, 20)).good, false, 'cut off is no answer');
  assert.equal(reckon([{ file, source }], '').good, false);
});
