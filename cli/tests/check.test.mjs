// orc check with the test game, whole and broken in each way it knows. Needs the tools and the browser.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { judge, laterHint, plainNumbers } from '../lib/check.mjs';
import { Stage } from '../lib/stage.mjs';
import { game, says } from './kit.mjs';
import { link } from './windows.mjs';

const broken = async (change, ...args) => { const g = game(change); try { return await g.orc('check', '--json', ...args); } finally { g.end(); } };

test('a whole game passes, plays that passed are played again, and it says what it did not check', async () => {
  const g = game();
  try {
    assert.equal((await g.orc('play', 'win')).code, 0);
    const { code, json } = await g.orc('check', '--json');
    assert.equal(code, 0, JSON.stringify(json.problems));
    assert.deepEqual(json.checks.map((c) => c.name).filter((n) => n !== 'unit tests'), ['rules', 'types', 'build', 'picture', 'plays/win.play']);
    assert.ok(json.unchecked.some((u) => /speed/.test(u)));
    assert.ok(json.unchecked.some((u) => /can be lost/.test(u)));
    assert.match((await g.orc('check', '--quick')).text, /Not checked:\n {2}- files, shaders, sounds, unit tests and 1 kept plays: left out by --quick/);
  } finally { g.end(); }
});

test('what worked before and is broken now is found', async () => {
  const g = game();
  try {
    await g.orc('play', 'win');
    const t = g.read('game/game.blood').toString();
    const fs = await import('node:fs');
    fs.writeFileSync(g.file('game/game.blood'), t.replace('g.x += 0.0625', 'if g.steps % 2 == 0 { g.x += 0.0625 }'));
    const { code, json } = await g.orc('check', '--json');
    assert.equal(code, 1);
    assert.ok(says(json, /^plays\/win\.play:4$/, /x > 1\.8: it is 0\.9375/), JSON.stringify(json.problems));
    fs.writeFileSync(g.file('plays/win.play'), 'wait 1\n');
    const bare = await g.orc('check', '--json');
    assert.equal(bare.code, 1, 'a kept play that expects nothing any more is no pass');
    assert.ok(says(bare.json, /win\.play/, /no expect or until line.*passed once/));
    fs.rmSync(g.file('plays/win.play'));
    assert.ok(says((await g.orc('check', '--quick', '--json')).json, /win\.play/, /passed once, and now the file is gone/));
    assert.equal((await g.orc('play', '--forget', 'win')).code, 0);
    fs.writeFileSync(g.file('game/game.blood'), t);
    assert.equal((await g.orc('check', '--quick')).code, 0);
  } finally { g.end(); }
});

test('types and syntax: file, line, and what Blood says to do', async () => {
  const a = await broken(({ write }) => write('game/more.blood', 'namespace game\npub fn more(n: u32) -> u32 {\n    n + missing\n}\n'), '--quick');
  assert.equal(a.code, 1);
  const p = says(a.json, /^game\/more\.blood:3$/, /missing/);
  assert.ok(p && p.fix.length > 10, JSON.stringify(a.json.problems));
  const b = await broken(({ write }) => write('game/more.blood', 'namespace game\npub fn more(n: u32) -> u32 {\n    n +\n}\n'), '--quick');
  assert.ok(says(b.json, /^game\/more\.blood:4$/, /right operand/), JSON.stringify(b.json.problems));
  // One mistake of form, and all that its file declares is missing in the others: the cause comes first and says so.
  const c = await broken(({ write }) => {
    write('game/a.blood', 'namespace game\npub fn near(n: u32) -> u32 { lost(n) + lost(n + 1) }\n');
    write('game/z.blood', 'namespace game\npub fn lost(n: u32) -> u32 { n + 1 }\npub fn more(n: u32) -> u32 {\n    n +\n}\n');
  }, '--quick');
  assert.match(c.json.problems[0].where, /^game\/z\.blood:/, JSON.stringify(c.json.problems));
  assert.match(c.json.problems[0].fix, /check again before you mend anything below: .* may only follow from this/, JSON.stringify(c.json.problems));
  assert.ok(says(c.json, /^game\/a\.blood:2$/, /lost/), JSON.stringify(c.json.problems));
});

test('numbers in a failed unit test are written as a person writes them', () => {
  assert.equal(plainNumbers('assert failed a#1f2e+3 (game/a_tests.blood:12), 1.50000000e+00 != 9.99000000e+02'), 'assert failed a#1f2e+3 (game/a_tests.blood:12), 1.5 != 999');
  assert.equal(plainNumbers('-2.50000000e-01 >= 1.00000001e-01, 443846 >= 420000'), '-0.25 >= 0.100000001, 443846 >= 420000');
});

test('--tests: the unit tests alone, without a picture and without the plays', async () => {
  const [good, bad, none, both] = await Promise.all([
    broken(() => {}, '--tests'),
    broken(({ swap }) => swap('game/game_tests.blood', 'g.over == 1', 'g.over == 2'), '--tests'),
    broken(({ write }) => write('game/game_tests.blood', 'namespace game\n'), '--tests'),
    broken(() => {}, '--tests', '--quick'),
  ]);
  assert.equal(none.code, 2, JSON.stringify(none.json));
  assert.match(JSON.stringify(none.json), /the game has no unit tests/);
  assert.equal(both.code, 2, JSON.stringify(both.json));
  if (/needs? clang 16/.test(JSON.stringify(good.json))) return assert.deepEqual([good.code, bad.code], [2, 2]);
  assert.equal(good.code, 0, JSON.stringify(good.json));
  assert.deepEqual(good.json.checks.map((c) => c.name).filter((n) => n !== 'engine'), ['rules', 'types', 'unit tests']);
  assert.ok(good.json.unchecked.some((u) => / 0 kept plays: left out by --tests/.test(u)), JSON.stringify(good.json.unchecked));
  assert.equal(bad.code, 1);
  assert.ok(says(bad.json, /^game\/game_tests\.blood:\d+$/, /"the square wins on the right" failed/), JSON.stringify(bad.json.problems));
});

test('rules: another Blood, caps, an engine changed by hand, a missing export', async () => {
  const { json } = await broken(({ swap, write }) => {
    swap('workspace.blood', 'toolchain: "0.0.29"', '// toolchain: "0.0.29"\n    toolchain: "0.0.30"');
    swap('game/package.blood', '    caps: []\n', '');
    write('engine/kit/a.blood', 'changed');
    write('engine/sums.json', JSON.stringify({ files: { 'kit/a.blood': 'x', 'kit/b.blood': 'y' } }));
    write('engine/kit/c.blood', 'mine');
  }, '--quick');
  assert.ok(says(json, /workspace\.blood/, /0\.0\.30/));
  assert.ok(says(json, /package\.blood/, /clock/));
  assert.ok(says(json, /engine\/kit\/a\.blood/, /changed by hand/));
  assert.ok(says(json, /engine\/kit\/b\.blood/, /gone/));
  assert.ok(says(json, /engine\/kit\/c\.blood/, /not the engine's/));
  const less = await broken(({ swap }) => swap('game/web.blood', '@export("orc_camera")\n', ''));
  assert.ok(says(less.json, /web\.blood/, /does not export orc_camera/), JSON.stringify(less.json.problems));
});

test('files, unit tests and an empty picture', async () => {
  const [file, unit, empty] = [
    await broken(({ swap }) => swap('game/game.blood', '"colours.txt"', '"Colours.txt"')),
    await broken(({ swap }) => swap('game/game_tests.blood', 'g.over == 1', 'g.over == 2')),
    await broken(({ swap }) => { swap('game/game.blood', 'g.put(17, [6, 1, 0, 0])', 'if g.steps >= 30 { g.put(17, [6, 1, 0, 0]) }'); }),
  ];
  assert.deepEqual(file.json.problems.filter((p) => /Colours/.test(p.where)).map((p) => p.fix), ['There is assets/colours.txt. Give both the same name.'], JSON.stringify(file.json.problems));
  const linked = game();
  try {
    link(linked.file('plays'), linked.file('assets/sub'));
    (await import('node:fs')).writeFileSync(linked.file('game/game.blood'), linked.read('game/game.blood').toString().replace('"colours.txt"', '"sub/win.play"'));
    const r = await linked.orc('play', 'win', '--json');
    assert.ok(says(r.json, /assets\/sub\/win\.play/, /behind a link/), JSON.stringify(r.json.problems));
  } finally { linked.end(); }
  const tested = unit.json.checks.find((c) => c.name === 'unit tests');
  if (tested) assert.ok(says(unit.json, /^game\/game_tests\.blood:\d+$/, /"the square wins on the right" failed: assert failed.*1 != 2/), JSON.stringify(unit.json.problems)); else assert.ok(unit.json.unchecked.some((u) => /no clang/.test(u)));
  assert.ok(says(empty.json, /^the first picture$/, /the game drew nothing/), JSON.stringify(empty.json.problems));
});

test('a 25th action fails orc check right after build naming action #25', async () => {
  const extra = [...Array.from({ length: 17 }, (_, i) => `{"name": "aux${i}", "keys": []}`), '{"name": "aux18", "keys": []}'].join(', ');
  const { code, json } = await broken(({ swap }) => swap('game/game.blood', '{"name": "peek", "keys": []}]}', `{"name": "peek", "keys": []}, ${extra}]}`));
  assert.equal(code, 1);
  const p = says(json, /^orc_about$/, /25 actions.*24.*#25.*"aux18"/);
  assert.ok(p && /24/.test(p.fix), JSON.stringify(json.problems));
  assert.doesNotMatch(JSON.stringify(json.problems), /assert was not true/);
});

test('orc check stops a game that never finishes orc_about', () => {
  const g = game(({ swap }) => swap('game/web.blood', 'copy_out(mut out, ABOUT)', 'let k = 1u32 ; while k > 0 { k = k ^ 2 } ; copy_out(mut out, ABOUT)'));
  try {
    // A broken time limit must not hang the test itself.
    const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'check', '--json'], { cwd: g.at, encoding: 'utf8', timeout: 40000 });
    assert.ifError(r.error);
    assert.equal(r.status, 1, r.stderr);
    const json = JSON.parse(r.stdout);
    assert.equal(json.problems.length, 1);
    assert.ok(says(json, /^orc_about$/, /orc_about did not end within 15 seconds/), r.stdout);
    assert.match(json.problems[0].fix, /loop/);
  } finally { g.end(); }
});

test('modifier key bindings emit specific LOOK hints in orc check', async () => {
  const warned = await broken(({ swap }) => {
    swap('game/game.blood', '{"name": "right", "keys": ["ArrowRight", "KeyD"]}', '{"name": "crouch", "keys": ["ControlLeft"]}, {"name": "forward", "keys": ["KeyW"]}');
  });
  assert.equal(warned.code, 0, JSON.stringify(warned.json.problems));
  const hints = warned.json.hints ?? [];
  assert.ok(hints.some((h) => /crouch/.test(h.what) && /ControlLeft/.test(h.what) && /ShiftLeft|KeyC|KeyQ|KeyE/.test(h.fix)), JSON.stringify(hints));
  assert.ok(hints.some((h) => /ControlLeft/.test(h.what) && /KeyW/.test(h.what) && /Ctrl\+W/.test(h.what)), JSON.stringify(hints));

  const optIn = await broken(({ swap }) => {
    swap('game/game.blood', '"mouse": "none"', '"mouse": "none", "modifiers": true');
    swap('game/game.blood', '"ArrowRight", "KeyD"', '"ControlLeft"');
  });
  assert.equal(optIn.code, 0, JSON.stringify(optIn.json.problems));
  assert.equal((optIn.json.hints ?? []).filter((h) => /ControlLeft/.test(h.what)).length, 0, JSON.stringify(optIn.json.hints));
});

test('long fluent .model() chain hits resolve depth with split-chain hint, and splitting passes', async () => {
  const calls = (from, to) => Array.from({ length: to - from }, (_, i) => `.model("extra${from + i}.glb")`).join('');
  const head = 'namespace game\npub struct Chain { pub models: Vec<str> }\npub fn Chain.model(move c: Chain, f: str) -> Chain { c.models.push(f.clone()); c }\n';
  const deep = `${head}pub fn many() -> Chain {\n    Chain { models: [] }${calls(0, 600)}\n}\n`;
  const split = `${head}pub fn many() -> Chain {\n    let a = Chain { models: [] }${calls(0, 200)}\n    a = a${calls(200, 400)}\n    a = a${calls(400, 600)}\n    a\n}\n`;
  const bad = await broken(({ write }) => write('game/chain.blood', deep), '--quick');
  assert.equal(bad.code, 1);
  const p = says(bad.json, /^game\/chain\.blood:\d+$/, /nesting exceeds maximum resolve depth/i);
  assert.ok(p && /let a = kit\.about/.test(p.fix) && /\.Model\(n\)/.test(p.fix), JSON.stringify(bad.json.problems));
  const good = await broken(({ write }) => write('game/chain.blood', split), '--quick');
  assert.equal(good.code, 0, JSON.stringify(good.json.problems));
});

test('replay render checkpoints catch late render failures and reuse one browser across multiple plays', async () => {
  const fs = await import('node:fs');
  // Fixture draws normally for steps 0..149, and draws nothing (blank frame) from step 150 on.
  const g = game(({ swap, write }) => {
    swap('game/game.blood', 'g.put(17, [6, 1, 0, 0])', 'if g.steps < 150 { g.put(17, [6, 1, 0, 0]) }');
    write('plays/late.play', 'level medium\nwait 150\nsee late-blank\nexpect state = playing\n');
  });
  try {
    assert.equal((await g.orc('play', 'late')).code, 0);
    // --quick and --tests still launch no browser even with opted-in checkpoints.
    assert.equal((await g.orc('check', '--quick')).code, 0);
    const bad = await g.orc('check', '--json');
    assert.equal(bad.code, 1, JSON.stringify(bad.json));
    const p = bad.json.problems.find((x) => /plays\/late\.play/.test(x.where ?? ''));
    assert.ok(p, JSON.stringify(bad.json.problems));
    assert.match(p.where, /step 150/);
    assert.match(p.where, /level medium/);
    assert.match(p.what, /drew nothing/);
    assert.match(p.fix, /orc see plays\/late\.play --at 150 --level medium/);
  } finally { g.end(); }

  // Two kept plays both with render checkpoints pass cleanly in one reused browser instance, and --save-shots writes PNGs.
  const two = game(({ write }) => {
    write('plays/first.play', 'level low\nhold right 20\nsee first-mid\nhold right 30\nexpect state = won\n');
    write('plays/second.play', 'level medium\nwait 10\nsee at 10 second-early\nhold left 48\nsee second-end\nexpect state = lost\n');
  });
  try {
    assert.equal((await two.orc('play', 'first')).code, 0);
    assert.equal((await two.orc('play', 'second')).code, 0);
    const res = await two.orc('check', '--save-shots', '--json');
    assert.equal(res.code, 0, JSON.stringify(res.json.problems));
    assert.ok(res.json.checks.some((c) => c.name === 'checkpoints' && c.ok && /3 render checkpoints across 2 plays/.test(c.what)), JSON.stringify(res.json.checks));
    assert.ok(res.json.unchecked.some((u) => /3 checked replay checkpoints/.test(u)), JSON.stringify(res.json.unchecked));
    assert.equal(res.json.shots?.length, 3, JSON.stringify(res.json.shots));
    for (const shot of res.json.shots) assert.ok(fs.existsSync(two.file(shot)), shot);
    // --quick and --tests reject --save-shots and stay browser-free.
    assert.equal((await two.orc('check', '--quick', '--save-shots', '--json')).code, 2);
  } finally { two.end(); }

  // If stage.reset() fails on the first play with checkpoints (cpCount === 0), judge() still fails and reports it.
  const resetFail = game(({ write }) => {
    write('plays/one.play', 'hold right 48\nsee end\nexpect state = won\n');
  });
  try {
    assert.equal((await resetFail.orc('play', 'one')).code, 0);
    const { answer } = await judge(resetFail.at, false, false, {
      openStage: async (...args) => {
        const s = await Stage.open(...args);
        s.reset = async () => { s.found.push({ kind: 'card', text: 'simulated reset failure' }); return null; };
        return s;
      },
    });
    assert.equal(answer.verdict, 'fail', JSON.stringify(answer));
    assert.ok(answer.checks.some((c) => c.name === 'checkpoints' && !c.ok), JSON.stringify(answer.checks));
    assert.ok(answer.problems.some((p) => /plays\/one\.play/.test(p.where ?? '') && /simulated reset failure/.test(p.what)), JSON.stringify(answer.problems));
  } finally { resetFail.end(); }
});

test('a later list counts only available files, with the soonest needed in any kept play first', () => {
  const g = game(({ write }) => {
    write('assets/first.glb', Buffer.alloc(6e6));
    write('assets/second.glb', Buffer.alloc(4e6));
    write('assets/other.glb', 'x');
  });
  try {
    assert.equal(laterHint(g.at, ['first.glb', 'missing.glb'], []), null);
    const spare = ['other.glb', 'first.glb', 'second.glb'];
    const hint = laterHint(g.at, spare, [{ needed: [['first.glb', 40], ['second.glb', 90]] }, { needed: [['second.glb', 3]] }]);
    assert.match(hint.what, /10.0 MB/);
    assert.ok(hint.fix.includes('.later(["second.glb","first.glb","other.glb"])'));
    assert.match(laterHint(g.at, spare, []).fix, /declaration order/);
  } finally { g.end(); }
});

test('orc check warns with one LOOK hint for heavy loaded .glb models, ignores unused ones, and survives broken .glb', async () => {
  const mkPng = (w, h) => {
    const b = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
    b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
    return b;
  };
  const mkHeavyGlb = (count) => {
    const chunks = Array.from({ length: count }, () => mkPng(2048, 2048)), binRaw = Buffer.concat(chunks);
    const binBuf = Buffer.concat([binRaw, Buffer.alloc((4 - (binRaw.length % 4)) % 4)]);
    let off = 0;
    const bufferViews = chunks.map((c) => { const v = { buffer: 0, byteOffset: off, byteLength: c.length }; off += c.length; return v; });
    const jsonRaw = Buffer.from(JSON.stringify({
      asset: { version: '2.0' }, buffers: [{ byteLength: off }], bufferViews,
      images: chunks.map((_, i) => ({ bufferView: i, mimeType: 'image/png' })),
      textures: chunks.map((_, i) => ({ source: i })),
      materials: chunks.map((_, i) => ({ pbrMetallicRoughness: { baseColorTexture: { index: i } } })),
      accessors: [{ componentType: 5126, count: 12, type: 'VEC3' }],
      meshes: [{ primitives: chunks.map((_, i) => ({ attributes: { POSITION: 0 }, material: i })) }],
      nodes: [{ mesh: 0 }],
    }));
    const jsonBuf = Buffer.concat([jsonRaw, Buffer.alloc((4 - (jsonRaw.length % 4)) % 4, 0x20)]);
    const total = 20 + jsonBuf.length + 8 + binBuf.length, out = Buffer.alloc(total);
    out.write('glTF', 0, 'ascii'); out.writeUInt32LE(2, 4); out.writeUInt32LE(total, 8);
    out.writeUInt32LE(jsonBuf.length, 12); out.writeUInt32LE(0x4e4f534a, 16); jsonBuf.copy(out, 20);
    out.writeUInt32LE(binBuf.length, 20 + jsonBuf.length); out.writeUInt32LE(0x004e4942, 24 + jsonBuf.length); binBuf.copy(out, 28 + jsonBuf.length);
    return out;
  };

  // 1. A heavy .glb sitting unused in assets/ never triggers a warning.
  const unused = game(({ write }) => { write('assets/huge.glb', mkHeavyGlb(40)); });
  try {
    assert.equal((await unused.orc('play', 'win')).code, 0);
    const res = await unused.orc('check', '--json');
    assert.equal(res.code, 0, JSON.stringify(res.json));
    assert.equal((res.json.hints ?? []).filter((h) => /graphics card/.test(h.what)).length, 0, JSON.stringify(res.json.hints));
  } finally { unused.end(); }

  // 2. A heavy .glb that the game asks for emits ONE LOOK hint while verdict stays pass; --quick emits none.
  const heavy = game(({ swap, write }) => {
    swap('game/game.blood', '"colours.txt"', '"huge.glb"');
    write('assets/huge.glb', mkHeavyGlb(40));
  });
  try {
    assert.equal((await heavy.orc('play', 'win')).code, 0);
    const quick = await heavy.orc('check', '--quick', '--json');
    assert.equal(quick.code, 0);
    assert.equal((quick.json.hints ?? []).filter((h) => /graphics card/.test(h.what)).length, 0);
    const res = await heavy.orc('check', '--json');
    assert.equal(res.code, 0, JSON.stringify(res.json));
    const memHints = (res.json.hints ?? []).filter((h) => /graphics card/.test(h.what));
    assert.equal(memHints.length, 1, JSON.stringify(res.json.hints));
    assert.equal(memHints[0].where, 'assets/huge.glb');
    assert.match(memHints[0].what, /on high/);
  } finally { heavy.end(); }

  // 3. A broken .glb asked for by a game never crashes orc check.
  const bad = game(({ swap, write }) => {
    swap('game/game.blood', '"colours.txt"', '"corrupt.glb"');
    write('assets/corrupt.glb', 'not a valid glb');
  });
  try {
    assert.equal((await bad.orc('play', 'win')).code, 0);
    const res = await bad.orc('check', '--json');
    assert.equal(res.code, 0, JSON.stringify(res.json));
  } finally { bad.end(); }

  // 4. First-picture requests do not pollute judge().asked when there are no kept plays (publish keeps startup vs replay usage distinct).
  const noPlay = game();
  try {
    const { asked, answer } = await judge(noPlay.at, false, false);
    assert.equal(answer.verdict, 'pass', JSON.stringify(answer.problems));
    assert.deepEqual([...asked], []);
  } finally { noPlay.end(); }
});

test('what the engine tells the maker is a hint: once, with the place, and the game still passes', async () => {
  const stats = (json) => ({ swap }) => swap('game/web.blood', '@export("orc_words")', `@export("orc_draw_stats")\npub fn c_draw_stats(_h: u64, mut out: [u8]) -> u32 {\n    copy_out(mut out, std.bytes.of_str(${JSON.stringify(JSON.stringify(json))}))\n}\n@export("orc_words")`);
  const [told, odd] = await Promise.all([broken(stats({ hint: 'Something is drawn whole.' })), broken(stats({ hint: 7 }))]);
  assert.equal(told.code, 0, JSON.stringify(told.json));
  assert.equal(told.json.verdict, 'pass');
  assert.deepEqual(told.json.hints.filter((h) => h.what === 'Something is drawn whole.').map((h) => h.where), ['the first picture']);
  // anything but a sentence isn't what the contract says
  assert.notEqual(odd.code, 0);
  assert.match(JSON.stringify(odd.json), /orc_draw_stats\.hint/);
});
