// orc new with a made-up engine of two packages, one inside the other. Needs no tools.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { faults } from '../lib/check.mjs';
import { WINDOWS, below, link } from './windows.mjs';

const at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-new-')), repo = path.join(at, 'engine'), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), t); };
after(() => fs.rmSync(at, { recursive: true }));
put('kit/package.blood', '/// Dep { name: "nothing" } in a remark\nPackage { name: "kit", caps: [] }');
put('kit/vec.blood', 'namespace kit');
put('kit/plain/package.blood', 'Package { name: "plain", deps: [Dep { name: "kit" }] }');
put('kit/plain/a.wgsl', '// a');
put('kit/vec_tests.blood', 'namespace kit');
put('kit/example/build.sh', '');
put('kit/example/game/package.blood', 'Package { name: "game" }');
put('packages/other/package.blood', 'Package { name: "other" }');
put('starters/tiny/game/package.blood', 'Package { name: "game", caps: [], deps: [Dep { name: "plain" }] }');
put('packages/fetches/package.blood', 'Package { name: "fetches", deps: [Dep { name: "image", source: .Blood, caps: [] }] }');
put('packages/fetches/example/notes.md', 'an example that is no package');
put('package.lock', 'Lock { }');
put('starters/more/game/package.blood', 'Package { name: "game", caps: [], deps: [Dep { name: "fetches" }] }');
put('workspace.blood', 'Workspace { members: ["packages/*", "kit", "beside", "gone/*"] }');
put('beside/package.blood', 'Package { name: "beside" }');
put('beside/README.md', '# Beside');
put('beside/files/made.glb', 'glTF');
put('beside/example/game/package.blood', 'Package { name: "game" }');
put('beside/example/game/low.blood', 'namespace game');
put('starters/wide/game/package.blood', 'Package { name: "game", caps: [], deps: [Dep { name: "beside" }] }');
put('starters/tiny/CREDITS.md', '# Credits\n\nTiny was made by the engine\'s people. MIT.\n');
put('starters/tiny/plays/win.play', 'expect state = won');
put('starters/lost/game/package.blood', 'Package { name: "game", deps: [Dep { name: "gone" }] }');
for (const f of ['LICENSE-MIT', 'LICENSE-APACHE', 'THIRD-PARTY-NOTICES.md', 'cli/CONTRACT.md', 'docs/first-page.md', 'starters/art/sculpt.mjs', 'starters/art/jpeg.mjs', 'starters/art/milestone.mjs']) put(f, 'text');
put('kit/README.md', '# Kit\n\nSee `kit/plain` and `packages/sun`.\n\n## Checks\nkit/example/build.sh\n');
put('docs/AGENTS.template.md', '# AGENTS.md\n\nRules');
put('docs/blood.md', 'traps');
put('docs/looks.md', 'looks');
put('docs/models.md', 'models');
const orc = (...args) => { const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'new', ...args, '--json'], { cwd: at, encoding: 'utf8', env: { ...process.env, ORC_REPO: repo } }); return { code: r.status, json: JSON.parse(r.stdout) }; };

test('a new game has the starter, the packages it needs and theirs, sums and AGENTS.md', () => {
  const { code, json } = orc('my-game', '--from', 'tiny'), read = (f) => fs.readFileSync(path.join(at, 'my-game', f), 'utf8');
  assert.equal(code, 0, JSON.stringify(json));
  assert.deepEqual(json.engine, ['kit', 'plain']);
  const all = fs.readdirSync(path.join(at, 'my-game'), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => below(path.join(at, 'my-game'), path.join(e.parentPath, e.name))).sort();
  assert.deepEqual(all, ['.gitattributes', '.gitignore', 'AGENTS.md', 'CLAUDE.md', 'CREDITS.md', 'GEMINI.md', 'engine/LICENSE-APACHE', 'engine/LICENSE-MIT', 'engine/THIRD-PARTY-NOTICES.md', 'engine/art/jpeg.mjs', 'engine/art/milestone.mjs', 'engine/art/sculpt.mjs', 'engine/cli/CONTRACT.md', 'engine/docs/blood.md', 'engine/docs/first-page.md', 'engine/docs/looks.md', 'engine/docs/models.md', 'engine/kit/README.md', 'engine/kit/example/game/package.blood', 'engine/kit/package.blood', 'engine/kit/vec.blood', 'engine/plain/a.wgsl', 'engine/plain/package.blood', 'engine/sums.json', 'game/package.blood', 'plays/win.play', 'workspace.blood']);
  assert.match(read('workspace.blood'), /members: \["game", "engine\/kit", "engine\/plain"\]/);
  assert.match(read('AGENTS.md'), /^# my-game: for agents/);
  assert.deepEqual([read('CLAUDE.md'), read('GEMINI.md')], ['@AGENTS.md\n', '@./AGENTS.md\n']);
  assert.equal(Object.keys(JSON.parse(read('engine/sums.json')).files).length, 17)
  assert.equal(read('engine/kit/README.md').trim(), '# Kit\n\nSee `engine/plain` and `engine/sun`.');
  // What to do next works as it stands there, also when orc isn't on the PATH, and reading comes first.
  const said = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'new', 'said', '--from', 'tiny'], { cwd: at, encoding: 'utf8', env: { ...process.env, ORC_REPO: repo, PATH: path.dirname(process.execPath) } }).stdout;
  assert.match(said, /Next:\n  cd said\n  read AGENTS\.md there[^\n]*\n  \S.*orc(?:\.mjs)?['"]? check /, said);
});

test('credits: whose the starter is stays, whose the game is nobody guesses', () => {
  const mine = fs.readFileSync(path.join(at, 'my-game/CREDITS.md'), 'utf8');
  assert.match(mine, /^# Credits of my-game\n/);
  assert.match(mine, /Nobody has written it here yet/);
  assert.match(mine, /The starter `tiny` of the ORC BLOOD engine\. Tiny was made by the engine's people\. MIT\./);
  assert.ok(!mine.includes(os.userInfo().username));
});

test('a package in a folder of its own is found by the workspace', () => {
  assert.deepEqual(orc('widest', '--from', 'wide').json.engine, ['beside']);
});

test('only the kit\'s example comes along, and nothing that is there for tests', () => {
  assert.deepEqual(fs.readdirSync(path.join(at, 'widest/engine/beside')).sort(), ['README.md', 'package.blood']);
  assert.ok(!Object.keys(JSON.parse(fs.readFileSync(path.join(at, 'widest/engine/sums.json'), 'utf8')).files).some((f) => /files|example/.test(f)));
  assert.ok(fs.existsSync(path.join(at, 'my-game/engine/kit/example/game/package.blood')));
});

test('a package that uses a fetched one brings the lock along, and only then', () => {
  assert.equal(orc('fetching', '--from', 'more').code, 0);
  assert.ok(fs.existsSync(path.join(at, 'fetching/package.lock')));
  assert.ok(!fs.existsSync(path.join(at, 'fetching/engine/fetches/example')));
  assert.ok(!fs.existsSync(path.join(at, 'my-game/package.lock')));
});

test('it never writes over something, and names what there is', () => {
  fs.mkdirSync(path.join(at, 'full'));
  fs.writeFileSync(path.join(at, 'full/a'), '');
  for (const [args, what] of [[['full', '--from', 'tiny'], /not empty/], [['x'], /which starter/], [['x', '--from', 'big'], /no starter big/], [['--from', 'tiny'], /one name/], [['x', '--from', 'lost'], /needs the package gone/]]) {
    const { code, json } = orc(...args);
    assert.equal(code, 2);
    assert.match(json.problems[0].what, what);
    assert.ok(json.problems[0].fix);
  }
  assert.ok(!fs.existsSync(path.join(at, 'x')));
});

test('a path is taken as it is said, an odd name and a link are not, and nothing is left beside it', () => {
  assert.equal(orc('deep/er/game', '--from', 'tiny').code, 0);
  assert.deepEqual(fs.readdirSync(path.join(at, 'deep/er')), ['game']);
  fs.mkdirSync(path.join(at, 'real'));
  link(path.join(at, 'real'), path.join(at, 'link'));
  for (const [name, what] of [['link', /is a link/], ['my game ', /no good name/], [' x', /no good name/], ['a/..', /not empty|no good name/]]) { const r = orc(name, '--from', 'tiny'); assert.equal(r.code, 2, name); assert.match(r.json.problems[0].what, what); }
  assert.deepEqual(fs.readdirSync(path.join(at, 'real')), []);
  const text = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'new', 'my space', '--from', 'tiny'], { cwd: at, encoding: 'utf8', env: { ...process.env, ORC_REPO: repo } }).stdout;
  assert.match(text, WINDOWS ? /cd "my space"/ : /cd 'my space'/);
  fs.mkdirSync(path.join(at, 'inside'));
  const here = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'new', '.', '--from', 'tiny'], { cwd: path.join(at, 'inside'), encoding: 'utf8', env: { ...process.env, ORC_REPO: repo } }).stdout;
  assert.match(here, /^Made the game in this folder from the starter tiny/);
  assert.ok(!/ cd /.test(here));
});

test('hidden things of an agent or a Mac are not in the way and stay; what a new game would bring itself is, and it is named', () => {
  const in_ = (name, files) => { const to = path.join(at, name); for (const f of files) { fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true }); fs.writeFileSync(path.join(to, f), 'mine'); } return to; };
  const to = in_('with-agent', ['.claude/settings.local.json', '.DS_Store', '.git/HEAD']);
  assert.equal(orc('with-agent', '--from', 'tiny').code, 0);
  for (const f of ['.claude/settings.local.json', '.DS_Store', '.git/HEAD']) assert.equal(fs.readFileSync(path.join(to, f), 'utf8'), 'mine');
  assert.ok(fs.existsSync(path.join(to, 'game/package.blood')));
  in_('ignores', ['.gitignore']);
  in_('shouts', ['.GITATTRIBUTES']);
  in_('filled', ['a.txt', 'b.txt', 'c.txt', 'd.txt']);
  for (const [name, what] of [['ignores', /not empty: it holds \.gitignore$/], ['shouts', /it holds \.GITATTRIBUTES$/], ['filled', /it holds a\.txt, b\.txt, c\.txt and 1 more/]]) { const r = orc(name, '--from', 'tiny'); assert.equal(r.code, 2); assert.match(r.json.problems[0].what, what); }
  assert.equal(fs.readFileSync(path.join(at, 'ignores/.gitignore'), 'utf8'), 'mine');
  assert.equal(fs.readFileSync(path.join(at, 'shouts/.GITATTRIBUTES'), 'utf8'), 'mine');
});

test('what npx skills add leaves behind is not in the way, while any other file still is', () => {
  const in_ = (name, files) => { const to = path.join(at, name); for (const f of files) { fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true }); fs.writeFileSync(path.join(to, f), 'mine'); } return to; };
  // Typical local install: skills-lock.json + hidden agent skill folders (.agents, .claude, .cursor, .codex, .gemini, .opencode), including `orc new .`.
  const dot = in_('with-skills-dot', ['skills-lock.json', '.agents/skills/orc-blood/SKILL.md', '.claude/skills/orc-blood/SKILL.md', '.cursor/skills/orc-blood/SKILL.md']);
  const here = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'new', '.', '--from', 'tiny', '--json'], { cwd: dot, encoding: 'utf8', env: { ...process.env, ORC_REPO: repo } });
  assert.equal(here.status, 0, here.stdout);
  for (const f of ['skills-lock.json', '.agents/skills/orc-blood/SKILL.md', '.claude/skills/orc-blood/SKILL.md']) assert.equal(fs.readFileSync(path.join(dot, f), 'utf8'), 'mine');
  assert.ok(fs.existsSync(path.join(dot, 'game/package.blood')));
  // Agents whose project skill folder is non-hidden (agent/skills, data/skills) alongside skills-lock.json.
  const nonDot = in_('with-skills-nondot', ['skills-lock.json', 'agent/skills/orc-blood/SKILL.md', 'data/skills/orc-blood/SKILL.md']);
  assert.equal(orc('with-skills-nondot', '--from', 'tiny').code, 0);
  assert.equal(fs.readFileSync(path.join(nonDot, 'agent/skills/orc-blood/SKILL.md'), 'utf8'), 'mine');
  assert.equal(fs.readFileSync(path.join(nonDot, 'data/skills/orc-blood/SKILL.md'), 'utf8'), 'mine');
  // Any other file beside skills-lock.json, or a non-skill file inside agent/ or data/, or agent/ without skills-lock.json, or a directory named skills-lock.json is still refused.
  in_('skills-plus-other', ['skills-lock.json', '.claude/skills/orc-blood/SKILL.md', 'notes.txt']);
  in_('skills-plus-ignore', ['skills-lock.json', '.gitignore']);
  in_('agent-extra', ['skills-lock.json', 'agent/skills/orc-blood/SKILL.md', 'agent/mine.txt']);
  in_('agent-no-lock', ['agent/skills/orc-blood/SKILL.md']);
  fs.mkdirSync(path.join(at, 'lock-dir/skills-lock.json'), { recursive: true });
  for (const [name, what] of [['skills-plus-other', /it holds notes\.txt$/], ['skills-plus-ignore', /it holds \.gitignore$/], ['agent-extra', /it holds agent$/], ['agent-no-lock', /it holds agent$/], ['lock-dir', /it holds skills-lock\.json$/]]) {
    const r = orc(name, '--from', 'tiny');
    assert.equal(r.code, 2, name);
    assert.match(r.json.problems[0].what, what, name);
  }
});

test('a folder may be called in any language', () => {
  for (const name of ['jeu d\'été', 'Игра', 'ゲーム', 'e\u0301te\u0301', 'Oma & Opa (2)']) { const r = orc(name, '--from', 'tiny'); assert.equal(r.code, 0, `${name}: ${JSON.stringify(r.json)}`); assert.match(fs.readFileSync(path.join(at, name, 'AGENTS.md'), 'utf8'), new RegExp(`^# ${name.replace(/[()]/g, '\\$&')}: for agents`)); }
  for (const name of ['a\nb', '-x', 'x.', 'a"b', 'a$b']) assert.equal(orc(name, '--from', 'tiny').code, 2, name);
});

test('names that Windows keeps for itself', { skip: !WINDOWS && 'only for Windows' }, () => {
  for (const name of ['con', 'NUL', 'com1', 'aux.game']) { const r = orc(name, '--from', 'tiny'); assert.equal(r.code, 2, name); assert.match(r.json.problems[0].what, /for itself/); }
});

test('Git on Windows leaves a new game as it is, to the byte', () => {
  assert.equal(orc('kept', '--from', 'tiny').code, 0);
  const git = (...a) => { const r = spawnSync('git', ['-c', 'core.autocrlf=true', '-c', 'core.safecrlf=false', '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'user.name=test', '-c', 'user.email=test@example.com', ...a], { cwd: at, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  git('init', '-q', 'kept');
  git('-C', 'kept', 'add', '-A');
  git('-C', 'kept', 'commit', '-q', '-m', 'x');
  git('clone', '-q', 'kept', 'cloned');
  for (const f of ['AGENTS.md', 'engine/kit/vec.blood', 'engine/kit/README.md', 'plays/win.play']) assert.ok(fs.readFileSync(path.join(at, 'kept', f)).equals(fs.readFileSync(path.join(at, 'cloned', f))), f);
});

test('an older game whose line ends Git changed: what orc check says mends it, and nothing of one\'s own is lost', () => {
  assert.equal(orc('older', '--from', 'tiny').code, 0);
  const git = (...a) => { const r = spawnSync('git', ['-c', 'core.autocrlf=true', '-c', 'core.safecrlf=false', '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'user.name=test', '-c', 'user.email=test@example.com', ...a], { cwd: at, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  fs.rmSync(path.join(at, 'older/.gitattributes'));
  git('init', '-q', 'older');
  git('-C', 'older', 'add', '-A');
  git('-C', 'older', 'commit', '-q', '-m', 'x');
  git('clone', '-q', 'older', 'bent');
  const its = (...f) => path.join(at, 'bent', ...f), odd = () => faults(its(), JSON.parse(fs.readFileSync(its('engine/sums.json'), 'utf8')));
  fs.mkdirSync(its('engine/view'));
  fs.writeFileSync(its('engine/view/own.blood'), 'mine');
  const { what, fix } = odd()[0];
  assert.match(what, /Git changed the ends of the lines/);
  assert.match(fix, /Write the line "\/engine\/\*\* -text" into \.gitattributes .* move the folder engine to \.orc\/engine-before .*: git checkout -- engine\./);
  fs.writeFileSync(its('.gitattributes'), '/engine/** -text\n');
  fs.mkdirSync(its('.orc'), { recursive: true });
  fs.renameSync(its('engine'), its('.orc/engine-before'));
  git('-C', 'bent', 'checkout', '--', 'engine');
  assert.deepEqual(odd(), []);
  assert.equal(fs.readFileSync(its('.orc/engine-before/view/own.blood'), 'utf8'), 'mine');
});

test('five at once make one game, whole', async () => {
  const codes = await Promise.all(Array.from({ length: 5 }, () => new Promise((done) => { spawn(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'new', 'same', '--from', 'tiny'], { cwd: at, stdio: 'ignore', env: { ...process.env, ORC_REPO: repo } }).on('close', done); })));
  assert.deepEqual(codes.sort(), [0, 2, 2, 2, 2]);
  assert.deepEqual(fs.readdirSync(path.join(at, 'same')).sort(), ['.gitattributes', '.gitignore', 'AGENTS.md', 'CLAUDE.md', 'CREDITS.md', 'GEMINI.md', 'engine', 'game', 'plays', 'workspace.blood']);
  assert.ok(!fs.readdirSync(at).some((f) => f.startsWith('.same')));
});

test('the real engine: every file that a new game\'s docs name is there', () => {
  const ours = path.join(import.meta.dirname, '../..'), r = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'new', 'whole', '--from', 'space'], { cwd: at, encoding: 'utf8' }), game = path.join(at, 'whole');
  assert.equal(r.status, 0, r.stdout);
  assert.ok(fs.existsSync(path.join(ours, 'starters/space')));
  const docs = fs.readdirSync(game, { recursive: true }).filter((f) => f.endsWith('.md') && !f.endsWith('NOTICES.md') && f !== 'CREDITS.md'), missing = [];      // credits say where something comes from, and that lies elsewhere
  assert.ok(docs.length >= 5, String(docs));
  for (const d of docs) {
    const text = fs.readFileSync(path.join(game, d), 'utf8');
    // What stands in `code` or behind a [link](...), has a / in it, and ends like a file or a folder.
    for (const [, code, link] of text.matchAll(/`([^`\n]+)`|\]\(([^)\s]+)\)/g)) for (const word of (link ?? code).split(/[\s,()'"]+/)) {
      if (!word.includes('/') || !/(\.(blood|md|mjs|js|sh|play|json|wgsl)|\/)(#.*)?$/.test(word) || /[*<>$|]|^https?:|^\/\/|NAME|FILE|^\.orc\/|^assets\/$|^models\/($|(baluster|oak)\.blood$|looks\/$)|^talk\/($|(settings|baker)\.json$)|^plays\/start\.play$/.test(word)) continue;      // the game's own folders, empty at first, and what the guide lets one write there
      const file = word.replace(/#.*$/, '');
      if (![path.dirname(path.join(game, d)), game, path.join(game, 'engine')].some((b) => fs.existsSync(path.join(b, file)))) missing.push(`${d}: ${word}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('--empty: minimal single-file game, passing play, same surroundings as a starter, and option checks', () => {
  const { code, json } = orc('from-scratch', '--empty'), read = (f) => fs.readFileSync(path.join(at, 'from-scratch', f), 'utf8');
  assert.equal(code, 0, JSON.stringify(json));
  assert.equal(json.empty, true);
  assert.equal(json.starter, null);
  assert.deepEqual(json.engine, ['kit', 'plain']);
  const all = fs.readdirSync(path.join(at, 'from-scratch'), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => below(path.join(at, 'from-scratch'), path.join(e.parentPath, e.name))).sort();
  assert.deepEqual(all, ['.gitattributes', '.gitignore', 'AGENTS.md', 'CLAUDE.md', 'CREDITS.md', 'GEMINI.md', 'engine/LICENSE-APACHE', 'engine/LICENSE-MIT', 'engine/THIRD-PARTY-NOTICES.md', 'engine/art/jpeg.mjs', 'engine/art/milestone.mjs', 'engine/art/sculpt.mjs', 'engine/cli/CONTRACT.md', 'engine/docs/blood.md', 'engine/docs/first-page.md', 'engine/docs/looks.md', 'engine/docs/models.md', 'engine/kit/README.md', 'engine/kit/example/game/package.blood', 'engine/kit/package.blood', 'engine/kit/vec.blood', 'engine/plain/a.wgsl', 'engine/plain/package.blood', 'engine/sums.json', 'game/game.blood', 'game/package.blood', 'plays/kept.json', 'plays/start.play', 'workspace.blood']);
  assert.match(read('game/game.blood'), /kit\.about\("from-scratch"\)/);
  assert.match(read('plays/start.play'), /hold ahead 1s/);
  assert.ok(JSON.parse(read('plays/kept.json'))['plays/start.play']);
  assert.match(read('AGENTS.md'), /^# from-scratch: for agents/);
  assert.match(read('CREDITS.md'), /^# Credits of from-scratch\n/);
  assert.match(read('CREDITS.md'), /orc new --empty/);
  assert.ok(!read('CREDITS.md').includes(os.userInfo().username));

  // Real repo includes game/web.blood from ENTRY and records it in sums.json.
  const real = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'new', 'real-empty', '--empty', '--json'], { cwd: at, encoding: 'utf8' });
  assert.equal(real.status, 0, real.stdout);
  assert.ok(fs.existsSync(path.join(at, 'real-empty/game/web.blood')));
  assert.ok(JSON.parse(fs.readFileSync(path.join(at, 'real-empty/engine/sums.json'), 'utf8')).made['game/web.blood']);

  // Dot-folder and names in other languages work with --empty.
  fs.mkdirSync(path.join(at, 'empty-here'));
  const here = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'new', '.', '--empty'], { cwd: path.join(at, 'empty-here'), encoding: 'utf8', env: { ...process.env, ORC_REPO: repo } }).stdout;
  assert.match(here, /^Made the empty game in this folder/);
  assert.equal(orc('Oma & Opa (2) empty', '--empty').code, 0);
  assert.match(fs.readFileSync(path.join(at, 'Oma & Opa (2) empty/game/game.blood'), 'utf8'), /kit\.about\("Oma & Opa \(2\) empty"\)/);

  // Conflicting or incomplete options are refused clearly, and --help documents --empty.
  for (const [args, what] of [[['both', '--empty', '--from', 'tiny'], /don't go together/], [['--empty'], /one name/], [['x', '--from', 'empty'], /no starter empty/]]) {
    const r = orc(...args);
    assert.equal(r.code, 2, JSON.stringify(args));
    assert.match(r.json.problems[0].what, what);
    assert.match(r.json.problems[0].fix, /--empty/);
  }
  const help = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'new', '--help'], { cwd: at, encoding: 'utf8' }).stdout;
  assert.match(help, /--empty/);
});
