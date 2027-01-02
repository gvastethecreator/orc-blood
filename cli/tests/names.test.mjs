// The names of clips and joints in a game's text, held against its figures' files.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { asked, keyNameHints, namesIn, partsWithoutWord, strangers } from '../lib/names.mjs';
import { game } from './kit.mjs';

const STRIDER = fs.readFileSync(path.join(import.meta.dirname, '../../figure/files/strider.glb'));
const names = (text, own) => asked(text, own).map((a) => `${a.kind} ${a.name} ${a.line}`);

test('a plain name in a call is found', () => {
  assert.deepEqual(names('a.jolt("neck", axis, 0.3, 8) ; p.sign_on(g.man, "hand", sign)'), ['joint neck 1', 'joint hand 1']);
  assert.deepEqual(names('p.sweep(g.knight, "palm", base, tip, gold, 1.0)'), ['joint palm 1']);
  assert.deepEqual(names('a.play("Walk")\ng.man.play_once("Wave")\nif x { g.men[i].stay("Walk", 0.7) } else { a.stay_between("Run", 0.6, 1.7) }'), ['clip Walk 1', 'clip Wave 2', 'clip Walk 3', 'clip Run 3']);
  assert.deepEqual(names('g.man.act("Slam", g.since)\na.act("Slam")'), ['clip Slam 1']);
  assert.deepEqual(names('a.play_on("shoulder.R", "Carry") ; a.stop_on("tail")\na.look("head", kit.vec3(0.0, 1.0, 0.0))'), ['joint shoulder.R 1', 'clip Carry 1', 'joint tail 1', 'joint head 2']);
  assert.deepEqual(names('p.held(g.man, "hand.R", kit.Thing { shape: .Box })\nif a.passes("Walk", 0.8, [0.3, 0.7]) { s.play(.Step, kit.How {}) }'), ['joint hand.R 1', 'clip Walk 2']);
  assert.deepEqual(names('p.sprite_on(g.man, "hand.R", flash) ; p.line_on(g.man, "gun", kit.Vec3 {}, g.hit, 0.02, red, 4.0)\np.lamp_held(g.man, "hand.L", lamp)\np.tether(kit.at_joint(g.man, "belt", kit.Vec3 {}), kit.End { at: g.pod }, 0.03, blue, 2.0)'),
    ['joint hand.R 1', 'joint gun 1', 'joint hand.L 2', 'joint belt 3']);
  assert.deepEqual(names('a.shape("Smile", 1.0) ; a.clear_shape("Blink")\nif a.passes_on("arm.R", "Reload", 1.2, [1.2]) || a.done_once("Jump", 0.6) || a.done_on_once("arm.R", "Wave", 0.5) {}'),
    ['shape Smile 1', 'shape Blink 1', 'clip Jump 2', 'joint arm.R 2', 'clip Reload 2', 'joint arm.R 2', 'clip Wave 2']);
  assert.deepEqual(names('a.stride("Walk", 1.5, 0.8, 0.3)\na.point("shoulder.R", "hand.R", g.at)\na.stop_point("shoulder.R")'), ['clip Walk 1', 'joint shoulder.R 2', 'joint hand.R 2', 'joint shoulder.R 3']);
  assert.deepEqual(asked('if g.orc.sever(mut g.h, "arm.R", at, size, fly) is .Some(arm) {}\nif a.has_lost("arm.L") { a.regrow("arm.L") }').map((a) => [a.name, a.line, a.stops]), [['arm.R', 1, true], ['arm.L', 2, true], ['arm.L', 2, false]]);
});

test('names in actor calls and picture sweeps are looked at', () => {
  const kit = ['actor', 'reach', 'sweep'].map((f) => fs.readFileSync(path.join(import.meta.dirname, '../../kit', f + '.blood'), 'utf8')).join('\n');
  const calls = [...kit.matchAll(/^pub fn (?:Actor|Picture)\.(\w+)\((?:mut )?(?:a: Actor|p: Picture), ([^)]*)\)/gm)].map(([, call, takes]) => ({ call, kinds: [...takes.matchAll(/(clip|joint|tip|root|name): str/g)].map((m) => (m[1] === 'name' ? 'shape' : m[1] === 'clip' ? 'clip' : 'joint')), takes }));
  for (const name of ['stride', 'sweep']) assert.ok(calls.some((c) => c.call === name));
  for (const { call, kinds, takes } of calls) assert.deepEqual(asked(`a.${call}(${takes.split(', ').map((t) => (/: str$/.test(t) ? '"A"' : '1.0')).join(', ')})`).map((a) => a.kind), kinds, call);
});

test('a game that takes parts off figures and doesn\'t say `severs` is told the place and the line', () => {
  const game = (...lines) => [{ file: 'game/game.blood', text: lines.join('\n') }], into = 'impl kit.Game for G {', word = '    fn severs() -> bool { true }';
  const told = partsWithoutWord(game('struct G {}', into, '}', 'fn f(mut a: kit.Actor) {', '    a.lose(joint)', '    if a.sever(mut g.h, "arm.R", at, size, fly) is .Some(arm) {}', '}'));
  assert.equal(told.where, 'game/game.blood:5');
  assert.match(told.what, /^`lose` takes a part off a figure, and so does 1 more place, and the game doesn't say `severs`/);
  assert.equal(told.fix, 'Write `fn severs() -> bool { true }` into its `impl kit.Game`, game/game.blood:2.');
  for (const call of ['a.lose("arm.R")', 'if g.orc.sever(mut g.h, "arm.R", at, size, fly) is .Some(arm) {}', 'g.orc.sever(']) assert.ok(partsWithoutWord(game(into, '}', call)), call);
  // a word in a remark, or one that says no, is none
  for (const no of ['// fn severs() -> bool { true }', 'fn severs() -> bool { false }']) assert.ok(partsWithoutWord(game(into, no, '}', 'a.lose("arm.R")')), no);
  for (const [why, ...lines] of [
    ['it says the word', into, word, '}', 'a.lose("arm.R")'],
    ['nothing is taken off', into, '}', 'a.regrow("arm.R") ; if a.has_lost("arm.R") {}'],
    ['a remark and a text', into, '}', '// a.lose("arm.R")', 'p.say("a.lose(x)")'],
    ['somebody loses, not something', into, '}', 'g.lose()', 'g.life.lose( )'],
    ['a method of its own', into, '}', 'fn Purse.lose(mut p: Purse, coins: u32) {}', 'g.purse.lose(3)'],
    ['a function of its own in another namespace', 'namespace score', 'pub fn lose(mut g: Game, points: u32) { g.points -= points }', into, '}', 'score.lose(mut g, 10)'],
    ['a raw text', into, '}', 'let help = r"', 'a.lose(x)', '"'],
  ]) assert.equal(partsWithoutWord(game(...lines)), null, why);
  // beside a raw text all counts as it does without one: the call, its line and the word
  assert.equal(partsWithoutWord(game('const ABOUT: str = r#"{"a": [', ']}"#', into, '}', 'a.lose("arm.R")')).where, 'game/game.blood:5');
  assert.equal(partsWithoutWord([...game('a.lose("arm.R")'), { file: 'game/looks.blood', text: `${into}\n${word}\n}\nlet t = r"\n"` }]), null);
  // the word may stand in another file, and the tests of a game draw nothing
  assert.equal(partsWithoutWord([...game('a.lose("arm.R")'), { file: 'game/looks.blood', text: `${into}\n${word}\n}` }]), null);
  assert.equal(partsWithoutWord([{ file: 'game/game_tests.blood', text: 'a.lose("arm.R")' }]), null);
});

test('whatever isn\'t surely a name is passed over', () => {
  for (const no of [
    // put together, worked on, chosen, from elsewhere
    'a.play("clip ${n}")', 'a.play("$name")', 'a.play("foo$$")', 'a.play("Walk\\t1")', 'a.play("Walk ".trim_end())', 'a.play("Wa" + rest)', 'a.play(name)', 'a.play(WALK)', 'a.play(of("Walk"))',
    'a.play(match mode { "fast" => "Walk", "calm" => "Stand", _ => "Wave" })', 'a.play(if mood is .Boss { tag: "fire" } { "Wave" } else { "Walk" })', 'a.play(if fast { let label = "sprint"; "Walk" } else { "Stand" })', 'a.play(if mode >= "m" { "Walk" } else { "Stand" })',
    // in a remark, in another text, behind a sign that looks like the end of one
    '// a.play("Walk")', 'x() // or a.play("Walk")', 'p.words.say("a.play(\\"Walk\\")")', 'let q: u8 = \'"\' ; a.play("Walk")', 'let doc = r#"say "a.play("Walk")""#', 'let doc = r"\n  a.play("Walk")\n"', 'a.play(r#"a\\b"#)', 'let s = "${if ok { "\\"" } else { "x" }}" ; a.play("Walk")',
    // of something else
    'play("Walk")', 'x.play("foo", 1)', 'x.look("foo")', 'x.play_on("a", "b", 2)', 's.play(.Hit, kit.How {})', 'a.playful("Walk")', 'kit.Actor.play_on(mut a, "shoulder.R", "Wave")', 'pub fn Music.held(m: Music, tag: str = "no_joint") -> bool',
  ]) assert.deepEqual(names(no), [], no);
  assert.deepEqual(names('m.play("boss_theme") ; m.stay("Walk", 0.1)', new Set(['play'])), ['clip Walk 1'], 'the game has a play of its own');
  assert.deepEqual(names('b.shape("round", 1.0) ; a.clear_shape("Smile")', new Set(['shape'])), ['shape Smile 1'], 'the game has a shape method of its own');
});

test('clips, joints and shapes have the names that the engine gives them', () => {
  const { clips, joints, shapes } = namesIn(STRIDER);
  assert.deepEqual(clips, ['Walk', 'Stand', 'Wave']);
  assert.ok(joints.includes('shoulder.R') && joints.includes('head'));
  assert.deepEqual(shapes, []);
  const pack = (obj) => {
    const json = Buffer.from(JSON.stringify(obj)), pad = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]);
    return Buffer.concat([Buffer.from(Uint32Array.from([0x46546c67, 2, 20 + pad.length, pad.length, 0x4e4f534a]).buffer), pad]);
  };
  const file = pack({ asset: { version: '2.0' }, nodes: [{ name: 'a' }, {}], animations: [{}, { name: 'Go' }, { name: 'Go' }, { name: 'Go 2' }] });
  assert.deepEqual(namesIn(file), { clips: ['clip 1', 'Go', 'Go 2', 'Go 2 2'], joints: ['a', 'node 1'], shapes: [] });
  // shapes across multiple meshes, skipping point/line primitives, with per-mesh morph_i fallback and soft handling of odd targetNames
  const morphed = pack({
    asset: { version: '2.0' },
    nodes: [{ name: 'head' }],
    meshes: [
      { primitives: [{ mode: 1, attributes: { POSITION: 0 } }, { mode: 4, attributes: { POSITION: 0 }, targets: [{}, {}] }], extras: { targetNames: ['Smile', 42] } },
      { primitives: [{ attributes: { POSITION: 0 }, targets: [{}, {}] }], extras: { targetNames: ['Blink'] } },
      { primitives: [{ attributes: { POSITION: 0 }, targets: [{}] }], extras: { targetNames: 'bad' } },
    ],
  });
  assert.deepEqual(namesIn(morphed).shapes, ['Smile', 'morph_1', 'Blink', 'morph_0']);
});

test('a name that no figure has is told with its line, and one that can\'t be judged is not', async () => {
  const text = (figures, body) => `namespace game\n    fn figures() -> Vec<str> { ${figures} }\nfn moves(mut a: kit.Actor) {\n${body}\n}\n`;
  const g = game(({ write }) => { write('assets/strider.glb', STRIDER); write('game/moves.blood', text('["strider.glb"]', '    a.play("walk")\n    a.play("Wave")\n    a.look_away("nose")\n    a.play("walk")')); });
  try {
    const of = (figures, body) => { fs.writeFileSync(g.file('game/moves.blood'), text(figures, body)); return strangers(g.at); };
    const { code, json } = await g.orc('check', '--quick', '--json');
    assert.ok(code !== 2, JSON.stringify(json));
    assert.deepEqual(json.hints.map((h) => h.where), ['game/moves.blood:4', 'game/moves.blood:6'], JSON.stringify(json.hints));
    assert.match(json.hints[0].fix, /Write "Walk"/);
    assert.ok(/no joint called "nose"/.test(json.hints[1].what) && /Take one that is there: .*head/.test(json.hints[1].fix), JSON.stringify(json.hints[1]));
    assert.ok(!json.checks.some((c) => c.name === 'names'));
    assert.deepEqual(of('["strider.glb"]', '    a.play("Walk")\n    a.play("Wave")'), { files: ['strider.glb'], names: 2, hints: [] });
    assert.deepEqual(of('["strider.glb"]', '    p.actor_on(g.man, "shoulder.L", g.guard, at, turn)\n    p.actor_on(g.man, "shoudler.L", g.guard, at, turn)').hints.map((h) => h.where), ['game/moves.blood:5']);
    assert.deepEqual(of('["strider.glb"]', '    p.sprite_on(a, "hnad", s)\n    p.line_on(a, "gun", v, w, 0.02, c, 1.0)').hints.map((h) => h.where), ['game/moves.blood:4', 'game/moves.blood:5']);
    // Not all of its files are known, or one isn't there or can't be read: then nothing is said.
    for (const figures of ['["strider.glb", other()]', '["strider.glb", "gone.glb"]', 'all_of_them()', '[]']) assert.deepEqual(of(figures, '    a.play("walk")').hints, [], figures);
    fs.writeFileSync(g.file('game/music.blood'), 'namespace game\npub fn Music.play(mut m: Music, track: str) { m.now = track.clone() }\n');
    assert.deepEqual(of('["strider.glb"]', '    m.play("boss_theme")').hints, [], 'a play of its own');
    fs.writeFileSync(g.file('game/music.blood'), 'namespace sfx\npub fn play(cue: str) {}\n');
    assert.deepEqual(of('["strider.glb"]', '    sfx.play("boom")').hints, [], 'a function of another namespace');
    fs.writeFileSync(g.file('game/music.blood'), 'namespace game\nimpl Band for Music {\n    fn play(mut m: Music, cue: str) { m.now = cue.clone() }\n}\n');
    assert.deepEqual(of('["strider.glb"]', '    m.play("boom")').hints, [], 'a method of an interface');
    fs.writeFileSync(g.file('game/music.blood'), 'namespace game\nfn play(mut g: Play, i: kit.Input) {}\n');
    assert.equal(of('["strider.glb"]', '    a.play("walk")').hints.length, 1, 'a function without a text hides nothing');
    fs.writeFileSync(g.file('game/music.blood'), 'namespace game\n// fn figures() -> Vec<str> { ["strider.glb"] }\n');
    assert.deepEqual(of('all_of_them()', '    a.play("walk")').hints, [], 'a list in a remark');
    fs.writeFileSync(path.join(g.at, 'out.glb'), STRIDER);
    assert.deepEqual(of('["../out.glb"]', '    a.play("walk")'), { files: [], names: 0, hints: [] }, 'only from assets/');
    fs.writeFileSync(g.file('assets/odd.glb'), 'no figure');
    assert.deepEqual(of('["strider.glb", "odd.glb"]', '    a.play("walk")').hints, []);
    // morph target names and limb event names are validated too, while a game's own .shape() method is left alone
    const faceJson = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, nodes: [{ name: 'arm' }], animations: [{ name: 'Reload' }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, targets: [{}, {}] }], extras: { targetNames: ['Smile'] } }] }));
    const facePad = Buffer.concat([faceJson, Buffer.alloc((4 - faceJson.length % 4) % 4, 32)]);
    fs.writeFileSync(g.file('assets/face.glb'), Buffer.concat([Buffer.from(Uint32Array.from([0x46546c67, 2, 20 + facePad.length, facePad.length, 0x4e4f534a]).buffer), facePad]));
    fs.writeFileSync(g.file('game/music.blood'), 'namespace game\n');
    const faceHints = of('["face.glb"]', '    a.shape("smile", 1.0)\n    a.clear_shape("Frown")\n    if a.passes_on("arm", "Relod", 1.0, [0.5]) || a.done_on_once("hand", "Reload", 1.0) {}').hints;
    assert.deepEqual(faceHints.map((h) => h.where), ['game/moves.blood:4', 'game/moves.blood:5', 'game/moves.blood:6', 'game/moves.blood:6'], JSON.stringify(faceHints));
    assert.ok(faceHints[0].what.includes('would stop there') && faceHints[1].what.includes('would stop there'), JSON.stringify(faceHints));
    assert.ok(faceHints[2].what.includes('always be false') && !faceHints[2].what.includes('would stop there'), JSON.stringify(faceHints[2]));
    assert.ok(faceHints[3].what.includes('always be false') && !faceHints[3].what.includes('would stop there'), JSON.stringify(faceHints[3]));
    assert.match(faceHints[0].fix, /Write "Smile"/);
    assert.ok(/no shape called "Frown"/.test(faceHints[1].what) && /Smile, morph_1/.test(faceHints[1].fix), JSON.stringify(faceHints[1]));
    assert.deepEqual(of('["face.glb"]', '    a.shape("Smile", 1.0)\n    a.clear_shape("morph_1")\n    if a.passes_on("arm", "Reload", 1.0, [0.5]) && a.done_once("Reload", 1.0) {}').hints, []);
    assert.ok(of('["strider.glb"]', '    a.shape("Smile", 1.0)').hints[0].fix.includes('no shapes'));
    fs.writeFileSync(g.file('game/music.blood'), 'namespace game\npub fn Clay.shape(mut c: Clay, kind: str, size: f32) {}\n');
    assert.deepEqual(of('["strider.glb"]', '    c.shape("round", 1.0)').hints, [], 'a shape method of its own');
  } finally { g.end(); }
});

test('both ends of a reach and the joint holding a tool are checked', () => {
  assert.deepEqual(names('a.reach("arm", "hand", p)\na.reach_on("arm", "hand", "haft", v)\na.bend("arm", v)\na.stop_reach("arm")\na.reach_to("arm", "hand", 7, "chin", v)'),
    ['joint arm 1', 'joint hand 1', 'joint arm 2', 'joint hand 2', 'joint haft 2', 'joint arm 3', 'joint arm 4', 'joint arm 5', 'joint hand 5', 'joint chin 5']);
});

test('a name that no key has is told with the one most likely meant, and every name that a browser gives passes', () => {
  const said = (...keys) => keyNameHints({ actions: [{ name: 'strike', keys }] });
  for (const [wrong, meant] of [['Spacebar', 'Space'], [' ', 'Space'], ['Shift', 'ShiftLeft'], ['a', 'KeyA'], ['keyA', 'KeyA'], ['1', 'Digit1'], ['Return', 'Enter'], ['ArowUp', 'ArrowUp'], ['Click', 'Mouse0']]) {
    const [h, ...more] = said(wrong, 'Mouse0');
    assert.deepEqual([h?.where, more.length], ['action strike', 0], wrong);
    assert.ok(h.what.includes(JSON.stringify(wrong)) && h.fix.startsWith(`Write "${meant}"`), `${wrong}: ${h.fix}`);
  }
  // Nothing is guessed where nothing is near.
  assert.match(said('Pad0')[0].fix, /^The names are the browser's/);
  assert.equal(said('Spacebar', 'Spacebar').length, 1, 'each one once');
  assert.deepEqual(said('Space', 'Enter', 'Escape', 'Tab', 'KeyA', 'KeyZ', 'Digit0', 'Numpad5', 'NumpadEnter', 'F1', 'F12', 'ArrowUp', 'ShiftLeft', 'ShiftRight', 'Minus', 'IntlBackslash', 'IntlRo', 'Mouse0', 'Mouse1', 'Mouse2'), []);
});
