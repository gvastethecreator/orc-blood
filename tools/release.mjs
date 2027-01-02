#!/usr/bin/env node
// Makes a version of the engine, in two steps, because what it writes goes through a review and onto main like all else.
// Usage: node tools/release.mjs prepare X.Y.Z   the number into cli/package.json, and what stands under "Unreleased" in
//                                               CHANGELOG.md under that number. Look, commit, review, push
//        node tools/release.mjs check           every test there is, and the guard over the whole history
//        node tools/release.mjs tag             the same on what is main now, and when all is green the tag vX.Y.Z
// It never pushes. Exit code: 0 all right, 1 not.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { changes, compare, numbers } from '../cli/lib/version.mjs';

const root = path.join(import.meta.dirname, '..'), at = (f) => path.join(root, f), [what, wanted, ...rest] = process.argv.slice(2);
const stop = (why) => { console.error(`release: ${why}`); process.exit(1); };
const git = (...a) => { const r = spawnSync('git', ['-C', root, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 }); return r.status === 0 ? r.stdout.trim() : null; };
const LOG = at('CHANGELOG.md'), NUMBER = at('cli/package.json'), version = JSON.parse(fs.readFileSync(NUMBER, 'utf8')).version;
/** The newest version that is out: that has a tag on the way to here. */
const last = () => (git('tag', '--list', 'v*', '--merged', 'HEAD') ?? '').split('\n').map((t) => t.slice(1)).filter(numbers).sort(compare).at(-1) ?? null;

function prepare() {
  if (!numbers(wanted) || rest.length) stop('say the number: node tools/release.mjs prepare X.Y.Z');
  if (git('status', '--porcelain')) stop('there are changes that are not committed. Commit them or put them away first');
  const before = last(), [open] = changes(fs.readFileSync(LOG, 'utf8'));
  if (open?.version !== null || !open.text) stop('nothing stands under "## Unreleased" in CHANGELOG.md. A version without a change is none');
  if (before && compare(wanted, before) <= 0) stop(`${before} is out already, and ${wanted} is not newer`);
  if (before) {
    // Two breaks that a program can see. The others are for whoever writes them down.
    for (const [file, name, find] of [['workspace.blood', 'the version of Blood', /toolchain:\s*"([^"]+)"/], ['cli/web/game.js', 'the contract between a game and its page (ABI)', /const ABI = (\d+)/]]) {
      const was = find.exec(git('show', `v${before}:${file}`) ?? '')?.[1], is = find.exec(fs.readFileSync(at(file), 'utf8'))?.[1];
      if (was !== is && !open.breaks) stop(`${name} went from ${was} to ${is} since ${before}. That breaks games: write under "### Breaks" what they have to change`);
    }
    const [a, b] = [numbers(before), numbers(wanted)], breaking = a[0] ? b[0] > a[0] : b[0] > a[0] || b[1] > a[1];
    if (open.breaks && !breaking) stop(`something breaks, so after ${before} comes ${a[0] ? `${a[0] + 1}.0.0` : `0.${a[1] + 1}.0`}, not ${wanted}`);
  }
  const day = new Date().toLocaleDateString('sv');
  fs.writeFileSync(NUMBER, fs.readFileSync(NUMBER, 'utf8').replace(/"version": "[^"]*"/, `"version": "${wanted}"`));
  fs.writeFileSync(LOG, fs.readFileSync(LOG, 'utf8').replace(/^## Unreleased$/m, `## Unreleased\n\n## ${wanted} (${day})`));
  console.log(`${before ? `After ${before}` : 'The first version'}: ${wanted}. Look at it with git diff, commit cli/package.json and CHANGELOG.md, and bring them to main.\nThen: node tools/release.mjs tag`);
}

// What a shell may still have from a test would let the guard look for other words, or orc look at another engine.
const { ORC_REPO, ORC_BLOOD_PRIVATE_WORDS, ORC_BLOOD_GRANTS, ...env } = process.env;
/** Runs one command and keeps its words for when it fails. */
const run = ([name, command, ...args]) => new Promise((done) => {
  const began = Date.now(), child = spawn(command, args, { cwd: root, env: { ...env, ORC_NO_BROWSER: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }), words = [];
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => words.push(d));
  child.on('error', (e) => done({ name, ok: false, words: e.message }));
  child.on('close', (code) => { const ok = code === 0; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}, ${Math.round((Date.now() - began) / 1000)} s`); if (!ok) console.log(Buffer.concat(words).toString().slice(-4000)); done({ name, ok }); });
});
const OLD = (before) => `games of v${before} get here`;
async function check() {
  const node = process.execPath, before = last();
  // Two rows side by side: what needs the compiler in this folder would only wait for each other.
  const rows = [
    [['the packages\' tests', node, 'tools/test-packages.mjs'], ['the language guide\'s examples', node, 'docs/check-snippets.mjs'], ['orc\'s tests', node, 'tools/test-cli.mjs', '--test-concurrency=2'], ...(before ? [[OLD(before), node, 'tools/try-upgrade.mjs', `v${before}`]] : [])],
    [['the guard\'s own tests', node, 'tools/guard-test.mjs'], ['this script\'s own tests', node, 'tools/release-test.mjs'], ['the check of copies, its tests', node, 'tools/check-copied-test.mjs'], ['copies in packages/', node, 'tools/check-copied.mjs'], ['the kit\'s shaders are the ones written', node, 'kit/plain/make-shader.mjs', '--check'], ['every starter, from nothing to a published game', 'bash', 'cli/tests/fresh-game.sh'], ['the guard over everything', node, 'tools/guard.mjs', '--need-words']],
  ];
  if (!before) console.log('not tried: games of an older version, because none is out yet');
  // Games of a version from before a break may need a change that only their agent can make.
  const breaks = before && changes(fs.readFileSync(LOG, 'utf8')).some((c) => c.breaks && (!c.version || compare(c.version, before) > 0));
  const all = (await Promise.all(rows.map(async (row) => { const out = []; for (const c of row) out.push(await run(c)); return out; }))).flat(), late = breaks ? all.find((r) => !r.ok && r.name === OLD(before)) : null, bad = all.filter((r) => !r.ok && r !== late);
  if (late) console.log(`look: some games of v${before} need a change to get here. Each reason above has to stand under "### Breaks", with what to do. Read it before you push the tag`);
  console.log(bad.length ? `release: ${bad.length} of ${all.length} failed` : `release: all ${all.length} passed`);
  return !bad.length;
}

async function tag() {
  const name = `v${version}`, ready = () => {
    const before = last();
    if (!numbers(version)) stop(`cli/package.json says ${version}, and that is no X.Y.Z`);
    if (before && compare(version, before) < 0) stop(`${before} is out already, and ${version} is older`);
    if (git('status', '--porcelain')) stop('there are changes that are not committed. A tag is for what everybody can have');
    if (git('fetch', '-q', '--tags', 'origin', 'main') === null) stop('origin can\'t be reached, so nobody knows whether this is main');
    if (git('rev-parse', 'HEAD') !== git('rev-parse', 'FETCH_HEAD')) stop('this is not what main is now. Go there first: git checkout main && git pull');
    if (git('rev-parse', '-q', '--verify', `refs/tags/${name}`)) stop(`${name} is there already. A version that is out never changes; the next one takes the next number`);
    const [open, top] = changes(fs.readFileSync(LOG, 'utf8'));
    if (open?.version !== null || top?.version !== version) stop(`CHANGELOG.md has no ${version} at its top. First: node tools/release.mjs prepare X.Y.Z`);
    if (open.text) stop('something stands under "Unreleased" that this version has too. Put it under the number, or prepare the next one');
    if (git('config', 'core.hooksPath') !== '.githooks') stop('the hooks are not on here, so the guard would not see the push. Run: git config core.hooksPath .githooks');
  };
  ready();
  const commit = git('rev-parse', 'HEAD');
  if (!await check()) stop('no tag was made');
  ready();      // main may have moved while the tests ran
  if (git('rev-parse', 'HEAD') !== commit) stop('the commit here changed while the tests ran. No tag was made');
  if (git('tag', '-a', name, '-m', `ORC BLOOD ${version}`, commit) === null) stop('Git made no tag');
  // A tag has a name, words and an address of its own.
  if (!(await run([`the guard with ${name}`, process.execPath, 'tools/guard.mjs', '--need-words'])).ok) { git('tag', '-d', name); stop('the tag was taken back'); }
  console.log(`${name} stands on ${commit.slice(0, 12)}, only here so far. It goes out with: git push origin ${name}`);
}

if (what === 'prepare') prepare();
else if (what === 'check' && !wanted) process.exitCode = await check() ? 0 : 1;
else if (what === 'tag' && !wanted) await tag();
else stop('it knows: prepare X.Y.Z, check, tag');
