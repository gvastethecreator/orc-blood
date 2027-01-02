// orc upgrade with a made-up engine: what it shows, what it refuses, and a kill at every moment. Only the parts that build
// and check the game need the tools; without them those are left out.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { faults } from '../lib/check.mjs';
import { sum } from '../lib/project.mjs';
import { PARTS, wrong } from '../lib/tools.mjs';
import { LOCKS, workspaceFor } from '../lib/upgrade.mjs';
import { engine } from './engines.mjs';
import { says } from './kit.mjs';
import { WINDOWS, link } from './windows.mjs';

const tools = Object.keys(PARTS).some((p) => wrong(p)) ? { skip: 'the tools are not here: orc doctor --install' } : {};
const KIT = 'namespace kit\n/// How far a step goes, by a number.\npub fn pace() -> f32 { 1.0 / 16.0 }\npub fn slow() -> f32 { 0.01 }\n';

test('workspace.blood: the Blood and the engine\'s packages change, what is the game\'s own stays', () => {
  const had = '// members: ["old"]\nWorkspace {\n    toolchain: "0.0.1" // toolchain: "x"\n    members: ["game", "engine/kit", "engine/gone", "rules"]\n}\n';
  const now = workspaceFor(had, ['kit', 'sun']);
  assert.match(now, /^\/\/ members: \["old"\]\n/);
  assert.match(now, /toolchain: "0\.0\.\d\d+" \/\/ toolchain: "x"\n/);
  assert.match(now, /members: \["game", "rules", "engine\/kit", "engine\/sun"\]/);
  assert.equal(workspaceFor(now, ['sun', 'kit']), now);
  assert.match(workspaceFor('Workspace { toolchain: "1", members: ["game", "engine/*"] }', ['kit']), /\["game", "engine\/\*"\]/);
  assert.throws(() => workspaceFor('Workspace { }', []), /toolchain/);
});

test('it shows first and changes nothing: files, what the game has to change, what it leaves alone', async () => {
  const e = engine();
  try {
    e.release({ version: '0.1.0', more: { 'kit/old.blood': 'namespace kit\n' } });
    await e.game('g');
    const none = await e.orc('g', ['upgrade']);
    assert.equal(none.code, 0, none.said);
    assert.ok(!('engine' in none.json), 'there is nothing to do');
    assert.match(none.json.unchecked[0], /^whether a newer orc is out: this one can't know\. ./);
    fs.appendFileSync(e.in('g', 'AGENTS.md'), 'Mine.\n');
    const before = e.all('g');
    e.release({ version: '0.2.0', kit: KIT, log: '### Breaks\n- `kit.pace` is `1 / 16`.\n', more: { 'kit/old.blood': null, 'kit/new.blood': 'namespace kit\n', 'docs/AGENTS.template.md': '# AGENTS.md\n\nNew rules\n', 'kit/example/game/web.blood': '// newer\n' } });
    const { code, json } = await e.orc('g', ['upgrade']);
    assert.equal(code, 0);
    assert.deepEqual([json.from, json.to], ['0.1.0', '0.2.0']);
    assert.deepEqual(json.engine, { changed: ['kit/example/game/web.blood', 'kit/kit.blood'], added: ['kit/new.blood'], gone: ['kit/old.blood'] });
    assert.deepEqual(json.others, ['game/web.blood']);
    assert.deepEqual(json.leaves, [{ file: 'AGENTS.md', why: 'it was changed in this game' }]);
    assert.match(json.changes[0].text, /`kit\.pace` is/);
    assert.deepEqual(e.all('g'), before);
  } finally { e.end(); }
});

test('a game of 0.14 that takes parts off figures is told the place and the line, and nobody else is', async () => {
  const e = engine(), LOSES = 'impl kit.Game for Orcs {\n}\nfn hit(mut a: kit.Actor) {\n    a.lose("arm.R")\n}\n', hint = async (name) => (await e.orc(name, ['upgrade'])).json.hints;
  try {
    e.release({ version: '0.13.0' });
    await e.game('older');
    e.release({ version: '0.14.0' });
    for (const name of ['loses', 'says', 'plain']) await e.game(name);
    for (const name of ['older', 'loses']) fs.appendFileSync(e.in(name, 'game/game.blood'), LOSES);
    fs.appendFileSync(e.in('says', 'game/game.blood'), LOSES.replace('{\n', '{\n    fn severs() -> bool { true }\n'));
    e.release({ version: '0.15.0', kit: KIT });
    const before = e.all('loses'), [told] = await hint('loses'), line = e.read('loses', 'game/game.blood').split('\n').findIndex((l) => l.includes('a.lose(')) + 1;
    assert.equal(told.where, `game/game.blood:${line}`);
    assert.match(told.fix, /fn severs\(\) -> bool \{ true \}/);
    assert.deepEqual(e.all('loses'), before);
    for (const name of ['older', 'says', 'plain']) assert.equal(await hint(name), undefined, name);
  } finally { e.end(); }
});

test('it refuses with 2: an engine changed by hand, a newer or unknown one, a package that is gone, a link', async () => {
  const e = engine();
  const refuses = async (name, where, what) => { const before = e.all(name); for (const a of [['upgrade'], ['upgrade', '--yes']]) { const r = await e.orc(name, a); assert.equal(r.code, 2, r.said); assert.ok(says(r.json, where, what)?.fix, r.said); } assert.deepEqual(e.all(name), before); };
  try {
    e.release({ version: '0.1.0' });
    for (const g of ['hand', 'newer', 'odd', 'gone', 'link', 'bare']) await e.game(g);
    e.release({ version: '0.2.0', kit: KIT });
    fs.appendFileSync(e.in('hand', 'engine/kit/kit.blood'), '// mine\n');
    fs.writeFileSync(e.in('hand', 'engine/kit/mine.blood'), 'namespace kit\n');
    await refuses('hand', /engine\/kit\/kit\.blood/, /changed by hand/);
    await refuses('hand', /engine\/kit\/mine\.blood/, /not the engine's/);
    const record = (name, more) => fs.writeFileSync(e.in(name, 'engine/sums.json'), JSON.stringify({ ...JSON.parse(e.read(name, 'engine/sums.json')), ...more }));
    record('newer', { version: '0.3.0' });
    await refuses('newer', /engine/, /newer than this orc/);
    // The same files, and only the rules for the agent are newer: still no way back by accident.
    fs.writeFileSync(e.in('newer', 'engine/sums.json'), JSON.stringify({ ...JSON.parse(e.read('newer', 'engine/sums.json')), files: JSON.parse((await e.game('now'), e.read('now', 'engine/sums.json'))).files }));
    fs.cpSync(e.in('now', 'engine/kit'), e.in('newer', 'engine/kit'), { recursive: true });
    await refuses('newer', /engine/, /newer than this orc/);
    assert.equal((await e.orc('newer', ['upgrade', '--anyway'])).code, 2, 'nobody is taken back by --anyway');
    record('odd', { version: '0.2.0', commit: 'f'.repeat(40) });
    await refuses('odd', /engine/, /nobody can say which is newer/);
    assert.equal((await e.orc('odd', ['upgrade', '--anyway'])).code, 0);
    // Made while the engine had changes that nobody committed: the commit alone doesn't say what it holds.
    fs.appendFileSync(e.file('kit/kit.blood'), '// not committed\n');
    await e.game('dirty');
    e.git('checkout', '-q', '--', 'kit');
    await refuses('dirty', /engine/, /nobody can say which is newer/);
    fs.rmSync(e.in('bare', 'engine/sums.json'));
    await refuses('bare', /sums\.json/, /missing or broken/);
    fs.writeFileSync(e.in('gone', 'game/package.blood'), e.read('gone', 'game/package.blood').replace('{ name: "kit" }', '{ name: "kit" }, Dep { name: "voxels" }'));
    await refuses('gone', /package\.blood/, /needs the package voxels/);
    fs.renameSync(e.in('link', 'engine'), e.in('.', 'elsewhere'));
    link(e.in('.', 'elsewhere'), e.in('link', 'engine'));
    await refuses('link', /engine/, /is a link/);
    for (const a of [['--keep'], ['--back', '--yes'], ['--back'], ['there']]) assert.equal((await e.orc('hand', ['upgrade', ...a])).code, 2, String(a));
  } finally { e.end(); }
});

test('a record with folders and open patches: only these are compared, a patch by its own sum, and orc upgrade keeps out', async () => {
  const e = engine();
  try {
    e.release({ version: '0.1.0' });
    await e.game('g');
    const file = (f) => e.in('g', `engine/${f}`), had = JSON.parse(e.read('g', 'engine/sums.json')), text = e.read('g', 'engine/kit/kit.blood');
    const odd = (more) => faults(e.in('.', 'g'), { ...had, folders: ['kit'], ...more }).map((p) => `${p.where}: ${p.what}`);
    fs.mkdirSync(file('view'));
    fs.writeFileSync(file('view/own.blood'), 'namespace view\n');
    assert.deepEqual(odd({}), [], 'a folder of the game\'s own is none of the engine\'s');
    assert.match(odd({ folders: undefined })[0], /view\/own\.blood: this file is not the engine's/);
    fs.writeFileSync(file('kit/more.blood'), 'namespace kit\n');
    assert.match(odd({})[0], /kit\/more\.blood: this file is not the engine's/);

    const brings = { file: 'kit/more.blood', sha256: sum('namespace kit\n') }, changes = { file: 'kit/kit.blood', sha256: sum(`${text}// patch\n`) };
    fs.writeFileSync(file('kit/kit.blood'), `${text}// patch\n`);
    assert.deepEqual(odd({ patches: [brings, changes] }), []);
    fs.appendFileSync(file('kit/kit.blood'), '// and later by hand\n');
    assert.match(odd({ patches: [brings, changes] })[0], /kit\.blood: the engine's copy was changed by hand/);
    fs.writeFileSync(file('kit/kit.blood'), text);
    assert.equal(odd({ patches: [brings, changes] }).length, 1, 'the file from the tag is not the patched one');
    const gone = { file: 'kit/kit.blood', sha256: null };
    assert.match(odd({ patches: [brings, gone] })[0], /took this file away, and it is there/);
    fs.rmSync(file('kit/kit.blood'));
    assert.deepEqual(odd({ patches: [brings, gone] }), []);

    // Git on Windows: one finding for all of them, with its cause, and never for a real change.
    fs.writeFileSync(file('kit/kit.blood'), text.replaceAll('\n', '\r\n'));
    assert.deepEqual(odd({ patches: [brings] }).map((l) => /ends of the lines/.test(l)), [true]);
    fs.writeFileSync(file('kit/kit.blood'), `${text}// mine\n`.replaceAll('\n', '\r\n'));
    assert.match(odd({ patches: [brings] })[0], /changed by hand/);
    fs.rmSync(file('kit/kit.blood'));

    e.release({ version: '0.2.0', kit: KIT });
    for (const more of [{ folders: ['kit'] }, { patches: [brings, gone] }]) {
      fs.writeFileSync(file('sums.json'), JSON.stringify({ ...had, ...more }));
      const before = e.all('g'), r = await e.orc('g', ['upgrade', '--yes', '--anyway']);
      assert.equal(r.code, 2, r.said);
      assert.ok(says(r.json, /sums\.json/, /folders of the game's own or open patches/), r.said);
      assert.deepEqual(e.all('g'), before);
    }
  } finally { e.end(); }
});

test('--yes: the game\'s own changes stay, it is checked, and --back brings every byte back', tools, async () => {
  const e = engine();
  try {
    e.release({ version: '0.14.0', more: { 'kit/actor.blood': 'namespace kit\npub struct Actor { pub lost: u64 }\npub fn Actor.lose(mut a: Actor, joint: str) { a.lost += joint.len() }\n' } });
    await e.game('g');
    // What an agent did in between.
    fs.writeFileSync(e.in('g', 'game/more.blood'), 'namespace game\npub fn more() -> u32 { 1 }\npub fn hit(mut a: kit.Actor) { a.lose("arm.R") }\n');
    fs.appendFileSync(e.in('g', 'game/game.blood'), '// mine\n');
    fs.mkdirSync(e.in('g', 'rules'));
    fs.writeFileSync(e.in('g', 'rules/package.blood'), 'Package { name: "rules", caps: [] }\n');
    fs.writeFileSync(e.in('g', 'rules/rules.blood'), 'namespace rules\npub fn most() -> u32 { 3 }\n');
    fs.writeFileSync(e.in('g', 'workspace.blood'), e.read('g', 'workspace.blood').replace('"game",', '"game", "rules",'));
    fs.writeFileSync(e.in('g', 'game/package.blood'), e.read('g', 'game/package.blood').replace('{ name: "kit" }', '{ name: "kit" }, Dep { name: "rules" }'));
    assert.equal((await e.orc('g', ['play', 'win'])).code, 0);
    const before = e.all('g');
    e.release({ version: '0.15.0', kit: KIT, more: { 'docs/AGENTS.template.md': '# AGENTS.md\n\nNew rules\n' } });
    const { code, json, said } = await e.orc('g', ['upgrade', '--yes']);
    assert.equal(code, 0, said);
    assert.ok(json.upgraded && json.checks.some((c) => c.name === 'plays/win.play' && c.ok));
    assert.deepEqual(json.hints.map((h) => h.where), ['game/more.blood:3'], 'the line that the game lacks is told, and not written');
    const now = e.all('g'), other = Object.keys(now).filter((f) => now[f] !== before[f]);
    assert.deepEqual(other, ['AGENTS.md', 'engine/kit/kit.blood', 'engine/sums.json']);
    assert.match(now['AGENTS.md'], /^# g: for agents\n\nNew rules/);
    assert.equal(JSON.parse(now['engine/sums.json']).version, '0.15.0');
    assert.match((await e.orc('g', ['upgrade'])).said, /"verdict": "pass"/);
    assert.equal((await e.orc('g', ['upgrade', '--back'])).code, 0);
    assert.deepEqual(e.all('g'), before);
  } finally { e.end(); }
});

test('a break: it goes back by itself and says what to change; --keep stays, and the change makes it pass', tools, async () => {
  const e = engine();
  try {
    e.release({ version: '0.1.0' });
    await e.game('g');
    const before = e.all('g');
    e.release({ version: '0.2.0', kit: KIT.replace('pace()', 'speed()'), log: '### Breaks\n- `kit.pace()` is `kit.speed()`.\n' });
    const back = await e.orc('g', ['upgrade', '--yes']);
    assert.equal(back.code, 1, back.said);
    assert.deepEqual([back.json.upgraded, back.json.before], [false, []]);
    assert.ok(says(back.json, /game\.blood:\d+/, /pace/), back.said);
    assert.deepEqual(e.all('g'), before);
    const kept = await e.orc('g', ['upgrade', '--yes', '--keep']);
    assert.deepEqual([kept.code, kept.json.upgraded], [1, true]);
    fs.writeFileSync(e.in('g', 'game/game.blood'), e.read('g', 'game/game.blood').replace('kit.pace()', 'kit.speed()'));
    const mended = await e.orc('g', ['check']);
    assert.equal(mended.code, 0, mended.said);
    fs.appendFileSync(e.in('g', 'engine/kit/kit.blood'), '// by hand\n');
    assert.equal((await e.orc('g', ['upgrade', '--back'])).code, 0);
    assert.match(e.read('g', '.orc/upgrade/away/kit/kit.blood'), /by hand/, 'nothing that somebody wrote is thrown away');
    assert.equal(e.read('g', 'engine/kit/kit.blood'), before['engine/kit/kit.blood']);
    assert.match(e.read('g', 'game/game.blood'), /kit\.speed/, 'what the agent wrote is the agent\'s');
  } finally { e.end(); }
});

test('a game of another Blood: check says so and names orc upgrade, and an upgrade that fails says what to change', tools, async () => {
  const e = engine();
  try {
    // only a game with one of Blood's own packages has a package.lock
    e.release({ version: '0.1.0', more: { 'kit/package.blood': 'Package { name: "kit", caps: [], deps: [Dep { name: "image", source: .Blood, caps: [] }] }\n', 'package.lock': fs.readFileSync(path.join(import.meta.dirname, '../../package.lock'), 'utf8') } });
    await e.game('g');
    // as an older orc made it: that Blood, and its packages
    const lock = e.read('g', 'package.lock').replace(/refs\/tags\/v[\d.]+/, 'refs/tags/v0.0.1'), sums = JSON.parse(e.read('g', 'engine/sums.json'));
    fs.writeFileSync(e.in('g', 'package.lock'), lock);
    fs.writeFileSync(e.in('g', 'workspace.blood'), e.read('g', 'workspace.blood').replace(/toolchain: "[^"]*"/, 'toolchain: "0.0.1"'));
    fs.writeFileSync(e.in('g', 'engine/sums.json'), JSON.stringify({ ...sums, made: { ...sums.made, 'package.lock': sum(lock) } }));
    const before = e.all('g'), check = await e.orc('g', ['check']);
    assert.equal(check.code, 2, check.said);
    assert.match(says(check.json, /workspace\.blood/, /made for Blood 0\.0\.1,/)?.fix ?? check.said, /^Run: orc upgrade\./);
    e.release({ version: '0.2.0', kit: KIT.replace('pace()', 'speed()'), log: '### Breaks\n- `kit.pace()` is `kit.speed()`.\n' });
    const back = await e.orc('g', ['upgrade', '--yes']);
    assert.equal(back.code, 1, back.said);
    assert.ok(says(back.json, /game\.blood:\d+/, /pace/), back.said);
    assert.match(back.json.unchecked[0], /^whether the game passed before: that needs Blood 0\.0\.1,/);
    assert.deepEqual([back.json.upgraded, 'before' in back.json], [false, false]);
    assert.deepEqual(e.all('g'), before);
  } finally { e.end(); }
});

/** What every engine up to 0.2.2 brought, byte for byte. */
const OLD_LOCK = `Lock {
  deps: [
    LockedDep {
      name: "image"
      url: "https://github.com/anomalyco/blood.git"
      version: "0.1.0"
      ref: "refs/tags/v0.0.23"
      commit: "f3fc22cb0beab5bef698feaf274a7d472deb61af"
      hash: "blake3:20870c8acdd0f00938df9b12731d0baee38de3d8118a78e5c5dbd4322fcd6bea"
      path: "pkg/image"
    }
  ]
}
`;
/** A game of Blood 0.0.23 with that list, or with `lock`, and a record that says nothing of what lies beside engine/. */
async function unrecorded(e, name, made, lock = OLD_LOCK) {
  await e.game(name);
  const { made: _, ...sums } = JSON.parse(e.read(name, 'engine/sums.json'));
  fs.writeFileSync(e.in(name, 'package.lock'), lock);
  fs.writeFileSync(e.in(name, 'workspace.blood'), e.read(name, 'workspace.blood').replace(/toolchain: "[^"]*"/, 'toolchain: "0.0.23"'));
  fs.writeFileSync(e.in(name, 'engine/sums.json'), JSON.stringify({ ...sums, blood: '0.0.23', ...(made && { made }) }));
}
const WITH_LOCK = { 'kit/package.blood': 'Package { name: "kit", caps: [], deps: [Dep { name: "image", source: .Blood, caps: [] }] }\n', 'package.lock': fs.readFileSync(path.join(import.meta.dirname, '../../package.lock'), 'utf8') };

test('the lists of packages that orc knows as its own: the old one and the one it brings now', () => {
  assert.equal(sum(OLD_LOCK), LOCKS[0]);
  assert.ok(LOCKS.includes(sum(WITH_LOCK['package.lock'])), 'a new Blood came with a new package.lock: add its sum to LOCKS in upgrade.mjs');
});

test('a game without a record of its package.lock gets the new one, when nobody changed it', tools, async () => {
  const e = engine();
  try {
    e.release({ version: '0.1.0', more: WITH_LOCK });
    await unrecorded(e, 'empty', {});
    await unrecorded(e, 'none', null);
    fs.appendFileSync(e.in('empty', 'AGENTS.md'), 'mine\n');
    e.release({ version: '0.2.0', kit: KIT });
    for (const name of ['empty', 'none']) {
      const shown = await e.orc(name, ['upgrade']);
      assert.ok(shown.json.others.includes('package.lock'), shown.said);
      const { code, json, said } = await e.orc(name, ['upgrade', '--yes']);
      assert.deepEqual([code, json.upgraded], [0, true], said);
      assert.equal(e.read(name, 'package.lock'), WITH_LOCK['package.lock']);
    }
    assert.match(e.read('empty', 'AGENTS.md'), /mine\n$/, 'of all else nobody can say it, and it stays');
  } finally { e.end(); }
});

test('a package.lock that somebody changed is never written over, and the way on is told without a word of the network', tools, async () => {
  const e = engine();
  try {
    e.release({ version: '0.1.0', more: WITH_LOCK });
    const mine = `${OLD_LOCK}\n`;
    await unrecorded(e, 'g', {}, mine);
    const before = e.all('g');
    e.release({ version: '0.2.0', kit: KIT });
    const back = await e.orc('g', ['upgrade', '--yes']);
    assert.notEqual(back.code, 0, back.said);
    const p = says(back.json, /package\.lock/, /still names the package image of Blood 0\.0\.23,/);
    assert.match(p?.fix ?? back.said, /changed in this game\. The new one is \.orc\/upgrade\/package\.lock/);
    assert.doesNotMatch(back.said, /network/i);
    assert.deepEqual(e.all('g'), before);
    // as it says: the new one in its place, with what was added
    fs.writeFileSync(e.in('g', 'package.lock'), `${e.read('g', '.orc/upgrade/package.lock')}\n`);
    const on = await e.orc('g', ['upgrade', '--yes']);
    assert.deepEqual([on.code, on.json.upgraded], [0, true], on.said);
    assert.equal(e.read('g', 'package.lock'), `${WITH_LOCK['package.lock']}\n`);
    fs.writeFileSync(e.in('g', 'package.lock'), WITH_LOCK['package.lock'].replace(/blake3:[0-9a-f]{8}/, 'blake3:00000000').replace('name: "image"', 'name: "images"'));
    const odd = await e.orc('g', ['check']);
    assert.notEqual(odd.code, 0);
    assert.doesNotMatch(JSON.stringify(odd.json.problems), /Check the network/);
  } finally { e.end(); }
});

test('killed before any step of its work: the old engine or the new one, never a mixture, and a way back', tools, async () => {
  const e = engine();
  try {
    e.release({ version: '0.1.0' });
    await e.game('g');
    const old = e.all('g');
    // What an earlier upgrade kept aside must not be taken for what this one does.
    fs.mkdirSync(e.in('g', '.orc/before-upgrade/engine'), { recursive: true });
    fs.writeFileSync(e.in('g', '.orc/before-upgrade/engine/sums.json'), '{}');
    fs.writeFileSync(e.in('g', '.orc/before-upgrade/state.json'), JSON.stringify({ state: 'done', from: {}, small: {} }));
    e.release({ version: '0.2.0', kit: KIT, more: { 'docs/AGENTS.template.md': '# AGENTS.md\n\nNew rules\n' } });
    // Ends itself with SIGKILL right before step KILL_AT of those that change files below engine/ or .orc/, the line apart.
    const killer = e.in('.', 'killer.mjs');
    fs.writeFileSync(killer, `import fs from 'node:fs';
let n = Number(process.env.KILL_AT);
for (const name of ['renameSync', 'rmSync', 'writeFileSync']) { const f = fs[name]; fs[name] = (...a) => { if (/upgrade|\\/engine$|AGENTS\\.md/.test(a.slice(0, 2).join(' ').replaceAll('\\\\', '/')) && n-- === 0) process.kill(process.pid, 'SIGKILL'); return f(...a); }; }\n`);
    const orc = (name, args, at) => e.orc(name, args, { KILL_AT: String(at), NODE_OPTIONS: `--import=${pathToFileURL(killer)}` });
    const kills = async (from, args, ends, sound) => {
      let n = 0;
      for (; ; n++) {
        const name = `${args.length}-${n}`;
        e.copy(from, name);
        const r = await orc(name, ['upgrade', ...args], n);
        if (WINDOWS ? r.json : r.signal !== 'SIGKILL') { ends(r); return n; }
        if (args.includes('--yes') && JSON.parse(fs.readFileSync(e.in(name, '.orc/before-upgrade/state.json'), { encoding: 'utf8', flag: 'a+' }) || '{}').state === 'checking') return n;
        // Any command that looks for the game says it; this one needs no compiler.
        const seen = JSON.stringify(e.all(name)), next = (await e.orc(name, ['play', '--forget', 'none'])).json.problems[0], told = /broken off halfway/.test(next.what);
        if (told) assert.match(next.fix, /orc upgrade --back/); else assert.ok(sound.some((s) => JSON.stringify(s) === seen), `step ${n}: a mixture, and nobody says so`);
        if (told || args.includes('--back')) {
          const again = await e.orc(name, ['upgrade', '--back']);
          if (again.code !== 0) assert.match(again.said, /nothing to go back to/, `step ${n}`);
          assert.deepEqual(e.all(name), old, `step ${n}`);
          if (args.includes('--back')) assert.match(e.read(name, '.orc/upgrade/away/kit/kit.blood'), /by hand/, `step ${n}: a change made by hand is lost`);
        }
        fs.rmSync(e.in('.', name), { recursive: true, force: true });
      }
    };
    const many = await kills('g', ['--yes'], (r) => assert.fail(`it was never killed: ${r.said}`), [old]);
    assert.ok(many > 5, `only ${many} steps were tried`);
    // The last one was killed when the check began: the new engine is whole, and orc check says that nobody has judged it.
    const last = `1-${many}`;
    assert.equal(JSON.parse(e.read(last, 'engine/sums.json')).version, '0.2.0');
    const quick = await e.orc(last, ['check', '--quick']);
    assert.equal(quick.code, 0, quick.said);
    assert.ok(quick.json.unchecked.some((u) => /last upgrade/.test(u)));
    e.copy(last, 'judged');
    assert.equal((await e.orc('judged', ['check'])).code, 0);
    assert.equal(JSON.parse(e.read('judged', '.orc/before-upgrade/state.json')).state, 'done');
    assert.ok(!(await e.orc('judged', ['check', '--quick'])).json.unchecked.some((u) => /last upgrade/.test(u)));
    // Who waited in line while an upgrade was killed doesn't work on what it left, also when its number is somebody else's now.
    fs.writeFileSync(e.in('judged', '.orc/before-upgrade/state.json'), JSON.stringify({ state: 'swapping', pid: process.pid, small: {} }));
    const waited = await e.orc('judged', ['check', '--quick']);
    assert.equal(waited.code, 2);
    assert.match(waited.json.problems[0].fix, /orc upgrade --back/);

    fs.appendFileSync(e.in(last, 'engine/kit/kit.blood'), '// by hand\n');
    const now = e.all(last), back = await kills(last, ['--back'], (r) => assert.equal(r.code, 0, r.said), [old, now]);
    assert.ok(back > 3, `only ${back} steps were tried`);
  } finally { e.end(); }
});
