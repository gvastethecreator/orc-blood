// Plays a play in Node, in a thread of its own, so that a step that never ends can be stopped. Everything is played twice
// side by side, and the second one is also drawn now and then: so a game that isn't the same every time is found here.
import { once } from 'node:events';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Instance, STEPS, readAbout, readNumbers, soundWhere } from '../web/game.js';
import { Player } from '../web/play.js';
import { onlyBackground } from '../web/unseen.js';
import { readWords } from '../web/words.js';
import { Nothing, nothingIn } from './inview.mjs';
import { asProblem, isGameError, newGame, reader } from './project.mjs';
import { written, proveSave } from './prove-save.mjs';
import { stopped } from './say.mjs';
import { heaviestModels, weighModels } from './weight.mjs';

const clock = (n) => `${(n / STEPS).toFixed(n % STEPS ? 2 : 0)}s`;
/** The second game is drawn in each step of the first second, then in every so many, and at the end. */
const LOOKS = 7;

/** Formats extra live-WASM and header-estimated model details for memory errors in `orc play`. */
export function formatPlayMemory(e, { game = null, loadedFiles = [], level = 1, wasmBytes = undefined } = {}) {
  if (!e?.memory) return '';
  let extra = '';
  const liveWasm = e.wasmBytes ?? wasmBytes ?? 0;
  if (liveWasm > 0 && !/\b\d+\s*MB wasm\b/.test(e.message ?? '')) extra += ` (${Math.round(liveWasm / 1e6)} MB wasm)`;
  const levelName = ['low', 'medium', 'high'][level] ?? 'medium';
  if (e.file) {
    const [est] = game && e.file.toLowerCase().endsWith('.glb') ? heaviestModels(weighModels(game, [e.file]), levelName, 1) : [];
    extra += `; while delivering assets/${e.file}${est ? ` (estimated ${(est.bytes / 1e6).toFixed(1)} MB on ${levelName})` : ''}`;
  }
  if (game && loadedFiles.length) {
    const [top] = heaviestModels(weighModels(game, loadedFiles), levelName, 1);
    if (top) extra += `; heaviest loaded model: ${top.path} (estimated ${(top.bytes / 1e6).toFixed(1)} MB on ${levelName})`;
  }
  return extra;
}

/** Plays it here and now. { verdict, problems, judged, steps, numbers, watched, inputs, seconds } */
async function playHere(game, module, play, beat, { name, watch = [], every = STEPS, auto = 0, order = false, saves = false } = {}) {
  /** Reads a file, and says before that it is being loaded: loading has a limit of its own. */
  const load = (file) => { Atomics.store(beat, 1, 1); parentPort.postMessage({ file }); return files.read(file); };
  const problems = [], watched = [], inputs = [], files = reader(game), at = (line) => (line ? `${name}:${line}` : name);
  const done = (verdict, more) => {
    problems.push(...files.problems());
    if (!problems.length && verdict === 'void') return { steps: one?.steps ?? 0, watched, inputs, verdict, ...more, problems: [{ where: name, what: 'this play has no expect or until line, so it can\'t pass or fail', fix: 'Say in it what has to be true, for example: expect state = won. If it is only for looking, use it with orc see.' }] };
    return { steps: one?.steps ?? 0, watched, inputs, problems, files: [...new Set([...one?.files ?? [], ...two?.files ?? []])], verdict: problems.length ? 'fail' : verdict, ...more };
  };
  const where = () => at(player.play.orders[Math.min(player.order, player.play.orders.length - 1)]?.line);
  /** Whether both games still say the same. The second one was drawn, so this finds a picture that changes the game. */
  const same = (text) => {
    const other = two.numbersText();
    if (text !== other) {
      const [a, b] = [readNumbers(text), Object.fromEntries(readNumbers(other))], [key, value] = a.find(([k, v]) => b[k] !== v) ?? ['numbers', '?'];
      problems.push({ where: where(), what: `the game isn't the same every time: after ${one.steps} steps ${key} is ${value} in one run and ${b[key]} in the other`, fix: 'The second run is also drawn. So look whether orc_draw, orc_took or orc_calm changes the game; if not, look for something that isn\'t made from the seed.' });
      return false;
    }
    const heard = two.hearAgain();      // after its picture, which may not touch it
    if (one.heard !== heard) {
      problems.push({ where: where(), what: `the game doesn't ask for the same sounds every time: after ${one.steps} steps ${JSON.stringify(one.heard.trim())} in one run and ${JSON.stringify(heard.trim())} in the other`, fix: 'The second run is also drawn. Look for something in `step` that isn\'t made from the seed and the input.' });
      return false;
    }
    for (const why of [one.problem(), two.problem()]) if (why) { problems.push({ where: where(), what: `the game says after ${one.steps} steps: ${why}`, fix: 'That sentence comes from the game (orc_problem). Mend what it names.' }); return false; }
    return true;
  };
  let one = null, two = null, player = null, input = null;
  try {
    [one, two] = [newGame(module, play), newGame(module, play)];
    two.forgets = true;
    one.drops = two.drops = true;      // nobody looks at their pictures
    player = new Player(one, play);
    // Only kept plays in a full check sample their pictures for the order of later files.
    const waiting = new Set(order ? two.spare() : []), needed = [];
    const sample = () => {
      if (!waiting.size) return;
      const spare = new Set(two.spare());
      for (const f of waiting) if (!spare.has(f)) { needed.push([f, two.steps]); waiting.delete(f); }
    };
    // Whether anything is in view is asked only of a picture that shows nothing but its background, and what goes wrong in asking is no fault of the play.
    const nothing = new Nothing();
    const drawn = (stream, state) => {
      if (!order) return;
      try {
        const things = onlyBackground(stream) ? two.drawStats()?.things : null;
        nothing.at(two.steps, nothingIn(things, things, state), things, () => two.camera());
      } catch (e) { if (!isGameError(e)) throw e; }
    };
    const began = one.memory();
    const checking = saves && two.about.saves && !play.scene;
    let look;
    if (auto && !one.auto()) throw stopped('this game has no player of its own', 'Export orc_auto (cli/CONTRACT.md), or write a play.');
    let text = '', numbers = {};
    for (let n = 0; ; n++) {
      Atomics.store(beat, 0, n + 1);
      await one.settle(load);
      await two.settle(load);
      Atomics.store(beat, 1, 0);
      // The very first picture is shown before the first step.
      if (!n) readWords(two.words());
      if (checking && n && n % STEPS === 0) written(two);
      text = one.numbersText();
      if (!same(text)) break;
      numbers = Object.fromEntries(readNumbers(text));
      const told = watch.length || !n ? one.told() : numbers;      // and once in any case: a name may be taken
      if (watch.length && n % every === 0) {
        const none = watch.find((k) => !(k in told));
        if (none) throw stopped(`the game has no number called ${none}`, `It has: ${Object.keys(told).join(', ')}.`);
        watched.push({ step: one.steps, ...Object.fromEntries(watch.map((k) => [k, told[k]])) });
      }
      if (auto && (n >= auto || ['won', 'lost'].includes(numbers.state))) break;
      input = auto ? one.auto() : player.input();
      if (auto) {
        const other = two.auto();
        if (JSON.stringify(other) !== JSON.stringify(input)) { problems.push({ where: name, what: `it isn't the same every time: after ${one.steps} steps it wants something else in a second run`, fix: 'orc_auto may use only what the game knows and the seed, and must not change the game.' }); break; }
      }
      for (const text of player.tells.splice(0)) two.says(text);
      if (!input) break;
      inputs.push(input);
      one.step(input);
      two.step(input);
      // Each step fills its picture, painted or not: orc_words does that without painting. So a name that isn't there is
      // told by orc_problem, however short the thing was there that asked for it, and a line that can't be read is found.
      if (n < STEPS || n % LOOKS === 0) { drawn(two.draw(640, 360, 1), numbers.state); sample(); }
      readWords(two.words());
      // Now a slow computer and now a quick one: the picture may follow that, the game may not.
      if (one.i.has('orc_took')) { const ms = n % 240 < 120 ? 60 : 4; two.took(ms, ms); }
      if (one.i.has('orc_calm')) two.calm(n % 240 < 120);
    }
    // Once more at the very end, where the last step's picture would show.
    // It may want a file that nothing asked for before.
    if (!problems.length) { two.draw(640, 360, 1); sample(); same(one.numbersText()); await two.settle(load); }
    for (const [name, { step, why }] of one.unheard) problems.push({ where: soundWhere(name, why), ...({
      __proto__: null,
      number: name.startsWith('muffle.') ? { what: `the cutoff in step ${step} is invalid`, fix: 'Give s.muffle a finite cutoff from 200 to 20000 Hz.' }
        : { what: `it was asked for in step ${step} with a loudness, pitch, place, reach or another number that is infinite or no number`, fix: 'Something was divided by 0 there. The page leaves such a sound out.' },
      extra: { what: `step ${step} asks it for something that is not for it`, fix: '`late` and `long` are for s.play and s.note, `who` is for s.play and s.hold.' },
      note: { what: `it is a loop, and step ${step} plays it as a note`, fix: 'Notes sound once. Use s.hold, or make the sound with kit.once(..).' },
      play: { what: `it is a loop, and step ${step} plays it once`, fix: 'Use s.hold in every step in which it is to be heard.' },
      hold: { what: `it sounds once, and step ${step} holds it`, fix: 'Use s.play in the step in which it begins.' },
      none: { what: `it was asked for in step ${step}, and the game has none of that number`, fix: 'The first .sound(..) in `about` is .Own(0), the next .Own(1).' },
      many: { what: `with it, step ${step} asks for more than 64 sounds, and the rest is left out`, fix: 'Look for a sound inside a loop, or one that has no condition.' },
      unknown: { what: `it was asked for in step ${step}, and orc_sounds doesn't name it`, fix: 'Give it the name that stands there, or add it.' },
      channel: { what: `it names a channel in step ${step} that doesn't exist`, fix: 'Channels are sfx, music, dialogue and ambient.' },
      form: { what: `it wrote in step ${step}: ${JSON.stringify(name)}`, fix: 'A line is `play NAME LOUD PITCH`, `note` or `hold` (with X Y Z REACH for a place, and then pairs such as below=800), `mix CHANNEL LOUD`, `muffle CHANNEL HZ` or `hush WHO`. See "Sound" in CONTRACT.md.' },
    }[why] ?? { what: `the game says that something is wrong with it in step ${step}: ${why}`, fix: 'Look for that word in the code that writes orc_heard.' }) });
    if (checking && !problems.length) {
      const text = written(two);
      if (same(one.numbersText())) look = await proveSave(text, () => newGame(module, play), load);
    }
    const judged = player.judged;
    for (const j of judged) if (!j.ok) problems.push({ where: at(j.line), what: `${j.said}: it is ${j.got} after ${j.step} steps (${clock(j.step)})`, fix: j.said.startsWith('until') ? 'Watch the numbers on the way with --watch, or look with: orc see. What comes after this line was not played.' : 'Either the game is wrong or the play expects the wrong thing. Look with: orc see' });
    return done(judged.length || auto ? 'pass' : 'void', { ...(order && { needed, nothing: nothing.told() }), judged, look, sees: player.sees, talks: [...one.talks?.asked ?? []], numbers, memory: { began, ended: one.memory() } });
  } catch (e) {
    if (!isGameError(e)) throw e;
    const line = e.line ?? player?.play.orders[player.order]?.line, held = input && one ? one.about.actions.filter((_, k) => input.held & (1 << k)).map((a) => a.name).join('+') : '';
    const extra = formatPlayMemory(e, {
      game,
      loadedFiles: [...new Set([...one?.loadedFiles ?? [], ...two?.loadedFiles ?? []])],
      level: play?.level ?? 1,
      wasmBytes: (!one?.i.dead ? one?.memory() : 0) || (!two?.i.dead ? two?.memory() : 0) || 0,
    });
    problems.push(asProblem({ message: `${e.message}${e.kind === 'trap' ? ` (step ${one?.steps ?? 0}${held ? `, with ${held} held` : ''})` : ''}${extra}`, fix: e.fix }, at(line)));
    return done('fail', { judged: player?.judged ?? [], sees: player?.sees ?? [], numbers: null });
  }
}

/** Seconds that one step may take. A good one takes less than a hundredth; the rest is for a busy computer. */
const PATIENCE = 15;
/** Seconds for loading: reading and unpacking all files that the game asks for at once, for both games. A busy computer may need long for large ones. */
const LOADING = 60;

/** Even orc_about can loop. Give it as long as a step, without starting the game. */
export async function runAbout(module) {
  const worker = new Worker(new URL(import.meta.url), { workerData: { about: module } });
  const signal = AbortSignal.timeout(PATIENCE * 1000);
  try {
    const [result] = await once(worker, 'message', { signal });
    return result;
  } catch (e) {
    if (!signal.aborted) throw e;
    return { problem: { where: 'orc_about', what: `orc_about did not end within ${PATIENCE} seconds`, fix: 'Look for a loop that never ends in about().' } };
  } finally { await worker.terminate(); }
}

/** The same in a thread. { verdict, problems, judged, steps, numbers, watched, inputs, memory } */
export function runPlay(game, module, play, { patience = PATIENCE, loading = LOADING, ...options }) {
  // Which step it is, and whether files are being loaded for it.
  const beat = new Int32Array(new SharedArrayBuffer(8)), asked = new Set();
  let at = '';
  const worker = new Worker(new URL(import.meta.url), { workerData: { game, module, play, options, beat }, stdout: false });
  return new Promise((done, fail) => {
    let last = '', still = 0;
    const watch = setInterval(() => {
      const step = Atomics.load(beat, 0), loads = Atomics.load(beat, 1) === 1, now = `${step} ${loads}`;
      still = now === last ? still + 1 : 0;
      last = now;
      if (still < (loads ? loading : patience)) return;
      worker.terminate();
      const problem = loads
        ? { what: `the game's files were not loaded within ${loading} seconds: it was at assets/${at}, and had asked for ${asked.size} so far`, fix: 'The computer may be busy with something else: try again when it is quiet. If it stays so, make the largest files in assets/ smaller, or look at what the game does with a file that has come.' }
        : { what: `step ${step} did not end within ${patience} seconds`, fix: 'Look for a loop that never ends in what the game does then.' };
      done({ verdict: 'fail', steps: Math.max(0, step - 1), judged: [], watched: [], inputs: [], numbers: null, problems: [{ where: options.name, ...problem }] });
    }, 1000);
    worker.on('message', ({ file, result, stop }) => {
      if (file) { at = file; asked.add(file); } else if (stop) fail(stopped(stop.what, stop.fix)); else done(result);
    });
    worker.on('error', fail);
    worker.on('exit', () => clearInterval(watch));
  });
}

if (!isMainThread && workerData?.about instanceof WebAssembly.Module) {
  try { parentPort.postMessage({ about: readAbout(new Instance(workerData.about)) }); } catch (e) {
    if (!isGameError(e)) throw e;
    parentPort.postMessage({ problem: asProblem(e, 'orc_about') });
  }
} else if (!isMainThread && workerData?.beat) {
  const { game, module, play, options, beat } = workerData;
  try { parentPort.postMessage({ result: await playHere(game, module, play, beat, options) }); } catch (e) {
    if (e.name !== 'Stopped') throw e;
    parentPort.postMessage({ stop: { what: e.message, fix: e.fix } });
  }
}
