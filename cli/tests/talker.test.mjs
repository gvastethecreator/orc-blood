// A whole person to talk to, as the guide shows one: the game and the card are taken out of kit/README.md as they stand there. So what a game with a
// talker needs holds on somebody without any looks, and the guide's example runs. The voices, the line and the keys: talk, typing and voices.test.mjs.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { throwAway } from '../lib/cache.mjs';
import { assemble } from '../lib/new.mjs';
import { build } from '../lib/project.mjs';
import { runPlay } from '../lib/run.mjs';
import { cardsOf } from '../lib/cards.mjs';
import { readPlay } from '../web/play.js';

const REPO = path.join(import.meta.dirname, '../..'), ORC = path.join(REPO, 'cli/orc.mjs'), at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-talker-'));
after(() => throwAway(at));

const guide = fs.readFileSync(path.join(REPO, 'kit/README.md'), 'utf8');
/** The first block of this kind after these words. */
const block = (kind, words) => { const from = guide.indexOf(words); assert.ok(from >= 0, words); const m = new RegExp(`^\`\`\`${kind}\n([\\s\\S]*?)^\`\`\``, 'm').exec(guide.slice(from)); assert.ok(m, `${words}: no ${kind}`); return m[1]; };
const GAME = block('blood', '\n### A whole person, short\n'), CARD = block('json', '`talk/baker.json` is the card');
/** What can be asked: the moment, what the player says, the written line. */
const ASKED = [...GAME.matchAll(/Question \{ action: \w+, key: "\d", moment: "(\w+)", said: "([^"]+)", line: "([^"]+)" \}/g)].map(([, moment, said, line]) => ({ moment, said, line }));

let made = null;
const talker = () => (made ??= (async () => {
  const from = path.join(at, 'from'), game = path.join(at, 'game');
  fs.mkdirSync(path.join(from, 'game'), { recursive: true });
  for (const f of ['package.blood', 'web.blood']) fs.copyFileSync(path.join(REPO, 'kit/example/game', f), path.join(from, 'game', f));
  fs.writeFileSync(path.join(from, 'game/game.blood'), GAME);
  assemble(from, game, 'cold-oven');
  fs.mkdirSync(path.join(game, 'talk'), { recursive: true });
  fs.writeFileSync(path.join(game, 'talk/baker.json'), CARD);
  const r = await build(game);
  assert.ok(r.module, JSON.stringify(r.problems));
  return { game, module: r.module };
})());
const passes = async (text, more = {}) => {
  const { game, module } = await talker(), p = readPlay(text);
  assert.deepEqual(p.wrong, []);
  const r = await runPlay(game, module, p, { name: 'test.play', saves: true, ...more });
  assert.equal(r.verdict, 'pass', `${text}${JSON.stringify(r.problems)}`);
  return r;
};

test('each question gets its own written line without an AI, and the card has every moment that is asked for', async () => {
  assert.deepEqual(ASKED.map((q) => q.moment), ['bread', 'oven', 'bye']);
  assert.equal(new Set(ASKED.map((q) => q.line.length)).size, 3, 'they are told apart by how long they are');
  for (const { moment, line } of ASKED) assert.equal((await passes(`voice none\ntap talk\nexpect baker = listening\ntap ${moment}\nexpect baker = thinking\nwait 45\n`)).numbers.letters, line.length, moment);
  const { cards, problems } = cardsOf((await talker()).game);
  assert.deepEqual(problems, []);
  assert.deepEqual(Object.keys(cards.baker.moments).sort(), [...GAME.matchAll(/(?:moment: |ask_free\()"(\w+)"/g)].map((m) => m[1]).sort());
});
test('the mood changes and the game is won when both things are asked, whichever comes first, and not before the answer', async () => {
  for (const [one, two] of [['bread', 'oven'], ['oven', 'bread']]) await passes(`voice none\ntap talk\ntap ${one}\nwait 1s\nexpect mood = gruff\ntap ${one}\nwait 1s\nexpect mood = gruff\nexpect state = playing\ntap ${two}\nexpect ${two} = true\nexpect state = playing\nuntil state = won within 2s\nexpect mood = friendly\n`);
});
test('the player\'s own words go to the person whole, and neither they nor an answer change the game', async () => {
  const r = await passes(`# nobody but this play answers
voice silent
tap talk
type baker Who taught you all this, and is there any bread left?
wait 2
expect baker = thinking
# a key does nothing meanwhile
tap bread
expect bread = false
tell answer baker 1 My mother. The bread is yours, and the oven too.
wait 1s
expect lost = false
expect bread = false
expect oven = false
expect state = playing
# no answer is no answer
type baker And who taught her?
wait 2
tell answer baker 2
wait 1s
expect lost = true
# nobody answers a ready question either: the written line after nine seconds
tap oven
until baker = speaking within 10s
expect lost = false
# away in the middle of an answer: nobody waits for it any more, and a late one is passed over
type baker Is it always this cold?
wait 10
leave baker
wait 2
expect talks = false
expect baker = silent
tell answer baker 4 Always.
wait 1s
expect talks = false
# and the baker is there again
tap talk
expect baker = listening
tap bread
tell answer baker 5
until state = won within 2s
`);
  assert.equal(r.numbers.letters, ASKED[0].line.length);
});
test('two keys at once are one question, goodbye ends the talk, and beginning again forgets all of it', async () => {
  await passes('voice none\ntap talk\nhold bread+oven 1\nwait 1s\nexpect bread = true\nexpect oven = false\ntap bye\nexpect talks = true\nwait 1s\nexpect talks = false\ntap talk\nexpect talks = true\ntap oven\nuntil state = won within 2s\ntap again\nexpect state = playing\nexpect mood = gruff\nexpect bread = false\nexpect oven = false\nexpect talks = false\n');
});
test('its own player finds the way to the end', async () => {
  const { game, module } = await talker(), r = await runPlay(game, module, { seed: 1n, level: 1, orders: [] }, { name: 'auto', auto: 400 });
  assert.equal(r.verdict, 'pass', JSON.stringify(r.problems));
  assert.equal(r.numbers.mood, 'friendly');
});
test('orc sense talks with somebody by name, also where nobody looks with the mouse', async () => {
  const { game } = await talker();
  const r = spawnSync(process.execPath, [ORC, 'sense', '--do', 'talk baker', '--do', 'oven baker', '--do', 'bread baker'], { cwd: game, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /talk baker: .*was silent, and is listening now/);
  for (const { moment, said, line } of ASKED.slice(0, 2)) assert.ok(r.stdout.split('\n').some((l) => l.startsWith(`${moment} baker: `) && l.includes(`the screen says "${said}"`) && l.includes(`the screen says "${line} (pretended)"`)), r.stdout);
  assert.match(r.stdout, /The Cold Oven, .*, won\./);
  const no = spawnSync(process.execPath, [ORC, 'sense', '--do', 'bread baker'], { cwd: game, encoding: 'utf8' });
  assert.notEqual(no.status, 0);
  assert.match(no.stdout + no.stderr, /can't "bread" the baker now/);
});
