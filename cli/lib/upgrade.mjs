// orc upgrade: brings the engine that this orc has into a game made with another one. First it only shows what would change.
// Whole folders change places, and the old engine stays aside, so a kill at any moment leaves one of the two and a way back.
import fs from 'node:fs';
import path from 'node:path';
import { ASIDE, asideState, put, setAside } from './aside.mjs';
import { faults, fits, judge } from './check.mjs';
import { inLine } from './line.mjs';
import { move, remove } from './move.mjs';
import { partsWithoutWord } from './names.mjs';
import { ENTRY, record, textsFor } from './new.mjs';
import { bloodOf, filesIn, findGame, sum } from './project.mjs';
import { inOneLine, noLink, options, stopped, tell } from './say.mjs';
import { BLOOD, PARTS, wrong } from './tools.mjs';
import { VERSION, changesSince, compare, engine as thisEngine, named, newer, numbers } from './version.mjs';

export const help = `orc upgrade [--yes [--keep]] [--anyway] [--json]
orc upgrade --back
  Brings the engine of this orc into the game: engine/, the version of Blood, and the rules in AGENTS.md. Without --yes it
  only shows what would change, what the game's own code has to change (from CHANGELOG.md, and the place in game/ where it can
  tell it), and what it leaves alone.
  --yes     does it, runs orc check, and goes back by itself when that fails.
  --keep    with --yes: doesn't go back, so that you can change the game's code until orc check passes.
  --back    puts the engine from before the last upgrade back, from ${ASIDE}/.
  --anyway  also when engine/ was changed by hand, or nobody can say which of the two is newer. What was there is kept aside.
  It never fetches a newer engine: for that, bring the engine's own folder up to date with git pull. Your files in game/,
  assets/ and plays/ stay as they are.`;

const NEXT = '.orc/upgrade';
/** The SHA-256 of every package.lock that an engine brought so far: with Blood 0.0.23, 0.0.26 and 0.0.29. A game may have no record of what was put
 *  beside engine/, but one of these is nobody's own work. A new Blood brings a new one: put its sum here. */
export const LOCKS = ['f3fbf032083f2a07e1d547f1e578ae06f01441ca5f38c55ba041af9d123b96fa', '12048d96bff8b26089543dc35a12a984bc25d7b06b41ee29e1f641e5231cd599', '6c26bdaf0193ff88cfa235dfae9a529b5028999e52bfc634cba1d21cb352c3a1'];
/** All that an upgrade ever changes outside of engine/ (textsFor and workspace.blood). */
const SMALL = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'game/web.blood', 'package.lock', 'workspace.blood'];
const readIf = (file) => { try { return fs.readFileSync(file); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const refused = (problems) => ({ verdict: 'void', problems, lines: ['Nothing was changed.'] });

/** workspace.blood with this Blood and these packages of the engine. The rest of it stays as it is. */
export function workspaceFor(text, names) {
  const bare = text.replace(/\/\/.*$/gm, (m) => ' '.repeat(m.length)), pin = /toolchain:\s*"([^"]*)"/.exec(bare), members = /members:\s*\[([^\]]*)\]/.exec(bare);
  if (!pin || !members) throw stopped('it has no toolchain: "..." and members: [...] that orc can read', 'Write it as in a game that orc new just made.', 'workspace.blood');
  const has = [...members[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]), theirs = (m) => m.startsWith('engine/'), want = names.map((n) => `engine/${n}`);
  const same = has.includes('engine/*') || String(has.filter(theirs).sort()) === String([...want].sort());
  const parts = [[pin.index, pin[0].length, `toolchain: "${BLOOD}"`], ...(same ? [] : [[members.index, members[0].length, `members: [${[...has.filter((m) => !theirs(m)), ...want].map((m) => `"${m}"`).join(', ')}]`]])];
  let out = text;
  for (const [at, length, by] of parts.sort((a, b) => b[0] - a[0])) out = out.slice(0, at) + by + out.slice(at + length);
  return out;
}

/** The record of the engine in a game, or null when it has none that can be read. */
function recordOf(game) {
  const at = fs.lstatSync(path.join(game, 'engine'), { throwIfNoEntry: false });
  if (!at?.isDirectory()) throw stopped(at ? 'engine/ is a link to somewhere else' : 'this game has no engine/', 'orc upgrade is for a game that orc new made, with the engine in a folder of its own.', 'engine');
  try { return JSON.parse(readIf(path.join(game, 'engine/sums.json')) ?? 'null'); } catch { return null; }
}

/** What a game's own code has to change for this engine, where orc can tell the place: hints. Up to 0.14 a figure lost its parts without `severs`; before
 *  0.14.0 no figure lost any, and a `lose` in such a game is its own. */
function toWrite(game, had) {
  if (numbers(had?.version) && compare(had.version, '0.14.0') < 0) return [];
  const hint = partsWithoutWord(filesIn(path.join(game, 'game')).filter((f) => f.endsWith('.blood')).map((f) => ({ file: `game/${f}`, text: fs.readFileSync(path.join(game, 'game', f), 'utf8') })));
  return hint ? [hint] : [];
}

/** What would change: { fit, had, small, aside } or { problems }. `small` are files outside engine/: name to new bytes. */
function plan(game, anyway) {
  const had = recordOf(game), problems = [], again = 'Or, if it may go: orc upgrade --anyway. What was there is kept aside.';
  if (!had) problems.push({ where: 'engine/sums.json', what: 'it is missing or broken, so nobody can say whether engine/ was changed by hand', fix: `Bring it back from Git. ${again}` });
  else for (const p of faults(game, had)) problems.push({ ...p, fix: `${p.fix} ${again}` });
  // The whole of engine/ would change places, and what is the game's own in there would go with it.
  if (had?.folders || had?.patches?.length) return { problems: [{ where: 'engine/sums.json', what: 'this engine/ has folders of the game\'s own or open patches, and orc upgrade would replace them', fix: 'Bring the newer engine with the script that wrote this record.' }] };
  let fit;
  try { fit = fits(game, had ?? {}); } catch (e) {
    if (e.name !== 'Stopped') throw e;
    throw stopped(e.message, 'CHANGELOG.md in the engine\'s folder says what took its place. Change game/package.blood first.', 'game/package.blood');
  }
  if (had && fit.how === 'newer') return { problems: [{ where: 'engine', what: `the game's engine is ${named(had)} and newer than this orc, ${named(thisEngine())}`, fix: newer() }] };
  if (had && fit.how === 'unknown') problems.push({ where: 'engine', what: `nobody can say which is newer: the game's engine, ${named(had)}, or this orc's, ${named(thisEngine())}`, fix: `${newer()} ${again}` });
  if (problems.length && !anyway) return { problems };

  const { files, names } = fit.engine, small = {}, aside = [], text = readIf(path.join(game, 'AGENTS.md')), name = /^# (.+): for agents$/m.exec(text ?? '')?.[1] ?? path.basename(game);
  const next = textsFor(name, fit.engine, files.get(ENTRY));
  for (const [f, bytes] of Object.entries(next)) {
    const is = readIf(path.join(game, f)), was = had?.made?.[f] ?? (f === 'game/web.blood' ? had?.files?.[ENTRY] : undefined);
    if (is && sum(is) === sum(bytes)) continue;
    // What was never here comes; what somebody took away stays away, but for the one the build needs.
    if (is ? sum(is) === was || (f === 'package.lock' && LOCKS.includes(sum(is))) : !was || f === 'package.lock') small[f] = Buffer.from(bytes);
    else if (was !== sum(bytes)) aside.push({ file: f, bytes, why: !is ? 'it was taken away in this game' : was ? 'it was changed in this game' : 'nobody can say whether it was changed in this game' });
  }
  const space = readIf(path.join(game, 'workspace.blood')).toString(), wants = workspaceFor(space, names);
  if (wants !== space) small['workspace.blood'] = Buffer.from(wants);
  return { fit, had, small, aside, record: record(files, next) };
}

/** Puts the engine from before back, and says what it didn't: files outside engine/ that were changed since stay as they
 *  are, and an engine/ that was changed by hand since is kept aside. */
function goBack(game) {
  const at = path.join(game, ASIDE), state = asideState(game), now = path.join(game, 'engine'), stays = [], AWAY = `${NEXT}/away`;
  // What lies there may have come with the game, from somebody else: nothing is touched before all of it is as an upgrade leaves it.
  const odd = state.small && typeof state.small === 'object' && !Array.isArray(state.small) ? Object.keys(state.small).find((f) => !SMALL.includes(f) || !state.small[f] || typeof state.small[f] !== 'object') : 'small';
  if (odd !== undefined) throw stopped(`${ASIDE}/state.json holds something that no upgrade writes: ${inOneLine(odd)}`, `orc upgrade didn't write it like that, and nothing was changed. Take ${ASIDE}/ away, and bring engine/ back from Git if it isn't whole.`, `${ASIDE}/state.json`);
  for (const f of [`${ASIDE}/state.json`, `${ASIDE}/engine`, AWAY, ...Object.keys(state.small).flatMap((x) => [path.posix.dirname(x), `${ASIDE}/small/${x}`])]) noLink(game, f);
  let had = null;
  try { had = JSON.parse(readIf(path.join(now, 'sums.json'))); } catch { /* then nothing is known about it */ }
  // Killed in here and called again, it still has to know what it found the first time.
  const mine = state.mine ?? !!(had && fs.existsSync(path.join(at, 'engine')) && faults(game, had).length);
  setAside(game, { ...state, state: 'swapping', pid: process.pid, mine });
  if (fs.existsSync(path.join(at, 'engine'))) {
    noLink(game, NEXT);
    fs.mkdirSync(path.join(game, NEXT), { recursive: true });
    if (fs.existsSync(now)) { remove(path.join(game, AWAY)); move(now, path.join(game, AWAY)); }
    move(path.join(at, 'engine'), now);
  }
  for (const [f, { was, is }] of Object.entries(state.small)) {
    const here = readIf(path.join(game, f)), old = readIf(path.join(at, 'small', f));
    if (here && sum(here) !== is && sum(here) !== was) { stays.push(`Not put back: ${f} was changed since.`); continue; }
    if (old) put(game, f, old); else remove(path.join(game, f));
  }
  remove(path.join(at, 'state.json'));
  remove(at);
  if (mine) stays.push(`The other engine/ had changes by hand. It lies in ${AWAY}/ until the next upgrade.`); else remove(path.join(game, AWAY));
  return stays;
}

function swap(game, { fit, had, small, aside, record: about }) {
  const next = path.join(game, NEXT), at = path.join(game, ASIDE), hash = (bytes) => (bytes ? sum(bytes) : null);
  for (const f of [path.dirname(NEXT), `${ASIDE}/state.json`]) noLink(game, f);
  remove(next);
  for (const [f, bytes] of fit.engine.files) { const to = path.join(next, 'engine', f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, bytes); }
  fs.writeFileSync(path.join(next, 'engine/sums.json'), about);
  for (const { file, bytes } of aside) put(game, `${NEXT}/${file}`, bytes);
  remove(path.join(at, 'state.json'));      // first, so that nobody goes back to what is only half there
  remove(at);
  const state = { from: { version: had?.version ?? null, commit: had?.commit ?? null }, to: VERSION, pid: process.pid, small: {} };
  for (const [f, bytes] of Object.entries(small)) {
    const old = readIf(path.join(game, f));
    state.small[f] = { was: hash(old), is: hash(bytes) };
    if (old) put(game, `${ASIDE}/small/${f}`, old);
  }
  const say = (s) => setAside(game, { ...state, state: s });
  say('swapping');
  move(path.join(game, 'engine'), path.join(at, 'engine'));
  move(path.join(next, 'engine'), path.join(game, 'engine'));
  for (const [f, bytes] of Object.entries(small)) put(game, f, bytes);
  say('checking');
  return say;
}

const some = (list, most = 12) => [...list.slice(0, most), ...(list.length > most ? [`and ${list.length - most} more, --json names them all`] : [])].map((f) => `    ${f}`);
/** What would change, for people and agents. */
function shows({ fit, small, aside }, news) {
  const { changed, added, gone } = fit, lines = [];
  for (const [what, list] of [['changed', changed], ['new', added], ['gone', gone]]) if (list.length) lines.push(`  engine/, ${list.length} ${what}:`, ...some(list));
  for (const f of Object.keys(small)) lines.push(`  ${f}`);
  if (aside.length) lines.push('It would leave these alone. The new text would lie aside, to take over what you want:', ...aside.map((a) => `  ${a.file}: ${a.why}. New: ${NEXT}/${a.file}`));
  lines.push('All else in the game stays as it is.');
  if (news.length) lines.push('', 'From CHANGELOG.md, what this game may not have yet:', ...news.flatMap((c) => ['', `## ${c.head}`, c.text]), '');
  return lines;
}

async function doIt(game, it, { keep }, onStop) {
  for (const part of ['blood', 'llvm']) { const w = wrong(part); if (w) throw stopped(`${PARTS[part].name} ${w}, and the check after the upgrade needs it`, 'Run: orc doctor --install', part); }
  const from = named(it.had ?? {}), to = named(thisEngine()), write = toWrite(game, it.had), say = swap(game, it), key = (p) => `${p.where} ${p.what}`;
  onStop(() => { if (!keep) { goBack(game); tell('ended early: the game is as it was'); } process.exit(130); });
  tell(`${to} is in the game, now orc check`);
  let answer;
  try { ({ answer } = await judge(game, false)); } catch (e) { if (!keep) { goBack(game); tell('the check broke off: the game is as it was'); } throw e; }
  const aside = it.aside.map((a) => `Not changed: ${a.file}, because ${a.why}. The new text: ${NEXT}/${a.file}`), more = { from: it.had?.version ?? null, to: VERSION, checks: answer.checks, unchecked: answer.unchecked, ...((answer.hints?.length || write.length) && { hints: [...write, ...answer.hints ?? []] }) };
  if (answer.verdict === 'pass') {
    say('done');
    return { ...more, verdict: 'pass', upgraded: true, lines: [...answer.lines, `The game's engine was ${from} and is ${to} now.`, ...aside, 'Look at it, a check sees no beauty: orc see. The way back: orc upgrade --back'] };
  }
  const breaks = changesSince(it.had?.version).filter((c) => c.breaks).flatMap((c) => ['', `## ${c.head}`, c.breaks]), read = breaks.length ? ['What games have to change, from CHANGELOG.md:', ...breaks, ''] : [];
  if (keep) {
    say('kept');
    return { ...more, verdict: 'fail', upgraded: true, problems: answer.problems, lines: [...answer.lines, ...read, `The game has ${to} now and doesn't pass yet. Change it until orc check passes, or go back: orc upgrade --back`, ...aside] };
  }
  goBack(game);
  onStop(null);
  const back = { ...more, verdict: 'fail', upgraded: false, problems: answer.problems }, went = [...answer.lines, ...read, `With ${to} the game doesn't pass, so it went back to the engine it had, ${from}.`], how = 'To change the game for the new engine: orc upgrade --yes --keep leaves it there. orc upgrade --back goes back.';
  // This orc has only its own Blood, and that can't build a game of another one.
  const old = bloodOf(game);
  if (old !== BLOOD) { tell('that failed, so the game went back'); return { ...back, unchecked: [`whether the game passed before: that needs Blood ${old}, and this orc works with ${BLOOD}`, ...back.unchecked ?? []], lines: [...went, how] }; }
  // Also to see that it is as it was, and whether the upgrade is to blame at all.
  tell('that failed, so the game went back. Now the same check with the engine it had');
  const before = await judge(game, false), had = new Set(before.answer.problems.map(key)), same = answer.problems.filter((p) => had.has(key(p))).length;
  return { ...back, before: before.answer.problems, lines: [...went,
    had.size ? `With that it doesn't pass either: ${had.size} ${had.size === 1 ? 'problem' : 'problems'}, ${same} of them the same. See: orc check` : 'With that it passes, as before.', how] };
}

export async function upgrade(argv) {
  const { named: said, plain } = options(argv, { yes: false, keep: false, back: false, anyway: false });
  if (plain.length) throw stopped(`upgrade takes no "${plain[0]}"`, 'Run it inside the game\'s folder: orc upgrade');
  if (said.keep && !said.yes) throw stopped('--keep goes only with --yes', 'Run: orc upgrade --yes --keep');
  if (said.back && (said.yes || said.anyway)) throw stopped('--back goes alone', 'Run: orc upgrade --back');
  const game = findGame('.', { halfway: true });
  return inLine(game, 'orc upgrade', async (onStop) => {
    const state = asideState(game);
    if (said.back) {
      if (!state) throw stopped('there is nothing to go back to', `The engine from before an upgrade lies in ${ASIDE}/, and there is none. Git has older ones, if the game is in Git.`);
      const stays = goBack(game);
      // the note is a file like any other: what isn't in it as it should be isn't known
      const word = (x) => (typeof x === 'string' ? inOneLine(x) : null), from = { version: word(state.from?.version), commit: word(state.from?.commit) };
      return { verdict: 'pass', back: from, lines: [`The game has its engine from before again${from.version || from.commit ? `: ${named(from)}` : ''}.`, ...stays], unchecked: ['whether the game passes with it: orc check says so. What you changed in game/ since the upgrade is still there'] };
    }
    if (state?.state === 'swapping') throw stopped('an upgrade was broken off halfway', 'Run: orc upgrade --back');
    const it = plan(game, said.anyway), here = thisEngine();
    if (it.problems) return refused(it.problems);
    const { fit, had, small, aside } = it, { changed, added, gone } = fit, news = changesSince(had?.version), many = changed.length + added.length + gone.length + Object.keys(small).length;
    if (!many && numbers(had?.version) && compare(had.version, VERSION) >= 0) return { verdict: 'pass', from: had.version, to: VERSION, lines: [`The game has the same engine as this orc, ORC BLOOD ${named(here)}. There is nothing to do.`], unchecked: [`whether a newer orc is out: this one can't know. ${newer()}`, 'the game itself: orc check does that'] };
    if (said.yes) return doIt(game, it, said, onStop);
    return {
      verdict: 'pass', from: had?.version ?? null, to: VERSION, engine: { changed, added, gone }, others: Object.keys(small), leaves: aside.map(({ file, why }) => ({ file, why })), changes: news.map(({ head, text }) => ({ head, text })), hints: toWrite(game, had),
      lines: [`The game has ORC BLOOD ${named(had ?? {})}. This orc has ${named(here)}. It would change:`, ...shows(it, news), 'Nothing is changed yet. To do it: orc upgrade --yes'],
      unchecked: ['whether the game passes with it: orc upgrade --yes tries that, and goes back if not'],
    };
  });
}
