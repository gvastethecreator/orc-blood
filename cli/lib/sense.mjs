// orc sense: what the player has before them now, in words. No browser, no picture. The work is done in sensing.mjs, in a thread.
import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { readPlay, steps as readSteps } from '../web/play.js';
import { inLine } from './line.mjs';
import { badLines, loadPlay } from './play.mjs';
import { build, findGame, short } from './project.mjs';
import { noLink, options, stopped } from './say.mjs';
import { UNKNOWN, looksOf } from './sensing.mjs';

export const help = `orc sense [PLAY] [--at TIME] [--find NAME] [--map] [--try] [--near METRES] [--all] [--json]
orc sense [PLAY] --do "ORDER" [--do "ORDER"]... [--write FILE]
  Says in words what the player has before them at the end of the play, or at its start without one: what is in sight, how far, which way, how
  large, behind what; what was seen before; what the screen says; what was heard. It needs no browser. Every game can be asked.
  A game whose things say what they are (fn senses, engine/kit/README.md) also tells their state and what one can do with them.
  --do ORDER       goes on from there with the player's own keys. An order is a line of a play (hold ahead 2s look 30 0, type runa Hello), or:
                   look round | face NAME | go NAME | go X,Z | what one can do with a thing, by its words: open cellar door
  --write FILE     writes the play and what --do did behind it as an ordinary play. A play that orc sense wrote is written on without it
  --at 6s          at that moment of the play
  --find birch     every one that was seen so far, with its place. Capitals, _ and - or a plural don't matter
  --map            what was seen so far, from above, in letters, and below it what has no sign of its own there
  --try            presses each key for half a second, says what changed, and takes it back
  --near 40        how far around --map, --all and the look for what stands in the air go. 25 metres without it
  --all            NOT for searching. It also tells what no player could know: all numbers, secrets, what stands behind a wall. Whoever has seen
                   that can no longer say whether the game can be played. Take it in a test, or when something is wrong and you know what you
                   look for. To find something as a player would: --do "look round", --find, --map
Ask it where, what, in which state, and what changed. Colour, light, surfaces, movement and beauty need a picture: orc see.
Exit code: 1 when an order could not be done, or something is wrong with the game.`;

const TITLE = '# Written by orc sense';
/** Seconds that one step or one look may take. A look is some tenths of one; the rest is for a busy computer and files that come. */
const PATIENCE = 60;

/** Where what --do does is written, or null. Asked before anything is built. */
function target(game, play, write) {
  const file = write ? path.resolve(write) : play.fresh ?? path.resolve(game, play.name), name = short(game, file);
  if (!file.endsWith('.play')) throw stopped(`${name} is no name for a play`, 'It ends with .play: --write plays/walk.play');
  noLink(game, file);
  if (fs.existsSync(file)) {
    if (!fs.statSync(file).isFile()) throw stopped(`${name} is a folder`, 'Name a file: --write plays/walk.play');
    if (!fs.readFileSync(file, 'utf8').startsWith(TITLE)) throw stopped(`${name} was not written by orc sense, and --do would change it`, 'Give what comes out a name of its own: --write plays/walk.play');
  }
  return { file, name };
}

export async function sense(argv) {
  const { named, plain } = options(argv, { at: true, do: 'many', write: true, find: true, map: false, try: false, all: false, near: true });
  if (plain.length > 1) throw stopped('it takes one play', 'For example: orc sense walk --at 6s');
  const game = findGame(), orders = (named.do ?? []).map((o) => o.trim()), near = Number(named.near ?? 25);
  if (!(near >= 1 && near <= 1000)) throw stopped(`--near ${named.near} is no distance`, 'Write metres, 1 to 1000: --near 40');
  const at = named.at === undefined ? null : /^0+(\.0+)?s?$/.test(named.at) ? 0 : readSteps(named.at);
  if (named.at !== undefined && at === null) throw stopped(`--at ${named.at} is no time`, 'Write steps, such as 60, or seconds, such as 1.5s.');
  if (named.at !== undefined && !plain.length) throw stopped('--at is a moment of a play, and it does not say which', 'For example: orc sense walk --at 6s');
  if (named.write !== undefined && !orders.length) throw stopped('--write goes only with --do', 'See: orc help sense');
  // A play that isn't there yet is begun by --do. Read again when it is one's turn: an earlier call may have written it on.
  const chosen = () => {
    const [asked] = plain, fresh = orders.length && asked && ![path.resolve(asked), ...['', 'plays/'].flatMap((d) => [asked, `${asked}.play`].map((f) => path.join(game, d, f)))].some((f) => fs.existsSync(f));
    const play = asked && !fresh ? loadPlay(game, asked) : { ...readPlay('seed 1\n'), name: 'the start', text: 'seed 1\n', ...(fresh && { fresh: path.join(game, 'plays', `${path.basename(asked, '.play')}.play`) }) };
    return { play, to: !play.wrong.length && orders.length && (asked || named.write) ? target(game, play, named.write) : null };
  };
  const badly = (play) => ({ verdict: 'fail', problems: badLines(play), unknown: UNKNOWN, lines: [UNKNOWN] }), first = chosen();
  if (first.play.wrong.length) return badly(first.play);
  if (first.to && at !== null) throw stopped('--at and --do can\'t both be written down: what comes after that moment in the play would be lost', 'Leave --at away, or cut the play there first.');

  // whatever comes out, its last line says what nobody can know from here
  const last = (answer) => ({ ...answer, unknown: UNKNOWN, lines: [...answer.lines, UNKNOWN] });
  return last(await inLine(game, 'orc sense', async () => {
    const { play, to } = chosen();
    if (play.wrong.length) return badly(play);
    const { module, problems } = await build(game);
    if (!module) return { verdict: 'fail', problems, lines: ['The game doesn\'t build, so there is nothing to tell.'] };
    const { wrote, ...answer } = await inThread({ game, module, play: { seed: play.seed, level: play.level, scene: play.scene, voice: play.voice, orders: play.orders, name: play.name, looks: looksOf(play.text) }, at, orders, near, all: !!named.all, map: !!named.map, tries: !!named.try, find: named.find });
    if (!wrote.length) return answer;
    if (!to) return { ...answer, lines: [...answer.lines, 'Nothing was written down: name a play, orc sense walk --do .., and the next call goes on from there.'] };
    fs.mkdirSync(path.dirname(to.file), { recursive: true });
    fs.writeFileSync(to.file, `${play.text.startsWith(TITLE) ? '' : `${TITLE}. Add expect lines, and it is a test\n`}${play.text.replace(/\n*$/, '\n')}${wrote.join('\n')}\n`);
    return { ...answer, written: to.name, lines: [...answer.lines, `Written to ${to.name}: ${wrote.filter((l) => !l.startsWith('#')).length} lines more. orc sense ${path.basename(to.name, '.play')} goes on from here.`] };
  }));
}

function inThread(sense) {
  const beat = new Int32Array(new SharedArrayBuffer(4)), worker = new Worker(new URL('./sensing.mjs', import.meta.url), { workerData: { sense: { ...sense, beat } } });
  return new Promise((done, fail) => {
    let last = -1, still = 0;
    const watch = setInterval(() => {
      const now = Atomics.load(beat, 0);
      still = now === last ? still + 1 : 0;
      last = now;
      if (still < PATIENCE) return;
      worker.terminate();
      done({ verdict: 'fail', problems: [{ where: sense.play.name, what: `a step or a look did not end within ${PATIENCE} seconds`, fix: 'Look for a loop that never ends in `step` or `draw`: orc play names the step.' }], lines: [], wrote: [] });
    }, 1000);
    worker.on('message', ({ result }) => done(result));
    worker.on('error', fail);
    worker.on('exit', () => clearInterval(watch));
  });
}
