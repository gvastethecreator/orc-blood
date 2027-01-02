// The names of clips and joints that a game writes, held against those in its figures' files. The engine says it, too, but only when a call is
// reached: a clip for losing is asked for when somebody loses. This is no reader of Blood: it looks only at calls whose name is one plain text in the
// same line, and passes over everything else in silence. A miss costs little, and a false alarm sends an agent the wrong way.
import fs from 'node:fs';
import path from 'node:path';
import { readGlb } from './glb.mjs';
import { filesIn } from './project.mjs';

/** A plain text, without an escape or anything put in. What comes next is said with the call, so nothing is done to it. */
const TEXT = '"([^"\\\\$]+)"\\s*';
/** The calls of kit/actor.blood, kit/limb.blood and kit/picture.blood that take names, with as many arguments as they have, and which names. */
const CALLS = [
  [['clip'], `\\.(play|play_once|again)\\(${TEXT}\\)`, true],
  [['clip'], `\\.(act|stay|stay_between|stride)\\(${TEXT},`, true],
  [['clip'], `\\.(passes|done_once)\\(${TEXT},`, false],
  [['joint', 'clip'], `\\.(play_on|play_on_once)\\(${TEXT},\\s*${TEXT}\\)`, true],
  [['joint', 'clip'], `\\.(passes_on|done_on_once)\\(${TEXT},\\s*${TEXT},`, false],
  [['joint'], `\\.(stop_on|look_away|stop_point|stop_reach|lose|regrow)\\(${TEXT}\\)`, true],
  [['joint'], `\\.(has_lost)\\(${TEXT}\\)`, false],
  [['joint'], `\\.(look|bend|jolt)\\(${TEXT},`, true],
  [['joint'], `\\.(sever)\\(mut [\\w.]+,\\s*${TEXT},`, true],
  [['joint', 'joint'], `\\.(point|reach)\\(${TEXT},\\s*${TEXT},`, true],
  [['joint', 'joint', 'joint'], `\\.(reach_on)\\(${TEXT},\\s*${TEXT},\\s*${TEXT},`, true],
  [['joint', 'joint', 'joint'], `\\.(reach_to)\\(${TEXT},\\s*${TEXT},\\s*[\\w.]+,\\s*${TEXT},`, true],
  [['joint'], `\\.(held|hangs|actor_on|lamp_on|lamp_held|sprite_on|sign_on|line_on|sweep|at_joint)\\([\\w.]+,\\s*${TEXT},`, true],
  [['shape'], `\\.(shape)\\(${TEXT},`, true],
  [['shape'], `\\.(clear_shape)\\(${TEXT}\\)`, true],
];
/** What may stand before a call in its line: no remark, no sign in ' ', and only whole plain texts. So the call itself is in none of them. */
const BEFORE = /^(?:[^"'/]|\/(?!\/)|"[^"\\$]*")*$/;

/** The names that a text surely asks for: [{ kind, name, line, stops }]. `own`: methods that the game has itself, and whose names say nothing here. */
export function asked(source, own = new Set()) {
  // a raw text may hold anything over many lines, calls too
  if (/(^|[^\w".])r#*"/m.test(source)) return [];
  return source.split('\n').flatMap((text, i) => CALLS.flatMap(([kinds, call, stops]) => [...text.matchAll(new RegExp(call, 'g'))]
    .filter((m) => !own.has(m[1]) && BEFORE.test(text.slice(0, m.index)))
    .flatMap((m) => kinds.map((kind, k) => ({ kind, name: m[2 + k], line: i + 1, stops })))));
}

/** For a game of an engine in which a figure lost a part without `severs`: a hint with the first place where it takes one off and the line to write, or
 *  null where it says the word or takes off nothing. `texts`: [{ file, text }]. The joint may be worked out here, for only the call counts.
 *  So a game with a function of its own called lose or sever, in whatever namespace, is told nothing of that name. */
export function partsWithoutWord(texts) {
  // what stands in a raw text is no code, and the lines keep their numbers
  const game = texts.filter((t) => !t.file.endsWith('_tests.blood')).map(({ file, text }) => ({ file, text: text.replace(/(?<![\w".])r(#*)"[^]*?"\1/g, (raw) => raw.replace(/[^\n]/g, ' ')) })), all = game.map((t) => t.text).join('\n'), own = methodsIn(all);
  for (const [, name] of all.matchAll(/^\s*(?:pub |priv )?fn\s+(lose|sever)\s*[<(]/gm)) own.add(name);
  const places = (call) => game.flatMap(({ file, text }) => text.split('\n').flatMap((line, i) => [...line.matchAll(call)].filter((m) => BEFORE.test(line.slice(0, m.index)) && !own.has(m[1])).map((m) => ({ at: `${file}:${i + 1}`, name: m[1] }))));
  const off = places(/\.(lose|sever)\((?!\s*\))/g);
  if (!off.length || places(/\bfn\s+(severs)\s*\(\s*\)(?!\s*->\s*bool\s*\{\s*false\s*\})/g).length) return null;
  const into = places(/^\s*impl\s+(kit\.Game)\b/g)[0]?.at;
  return { where: off[0].at, what: `\`${off[0].name}\` takes a part off a figure${off.length > 1 ? `, and so ${off.length > 2 ? `do ${off.length - 1} more places` : 'does 1 more place'}` : ''}, and the game doesn't say \`severs\`: with the newer engine such a figure is drawn whole`, fix: `Write \`fn severs() -> bool { true }\` into its \`impl kit.Game\`${into ? `, ${into}` : ''}.` };
}

/** The clips, joints and shapes of a figure's file, under the names that the engine gives them (packages/model/load.blood). */
export function namesIn(bytes) {
  const { json } = readGlb(bytes), clips = [], shapes = new Set();
  (json.animations ?? []).forEach((a, i) => {
    const name = a.name || `clip ${i + 1}`;
    let own = name;
    for (let k = 2; clips.includes(own); k++) own = `${name} ${k}`;
    clips.push(own);
  });
  for (const m of Array.isArray(json.meshes) ? json.meshes : []) {
    const prims = Array.isArray(m?.primitives) ? m.primitives : [];
    const head = prims.find((p) => (typeof p?.mode === 'number' ? p.mode : 4) >= 4) ?? prims[prims.length - 1];
    const count = Array.isArray(head?.targets) ? head.targets.length : 0;
    const names = Array.isArray(m?.extras?.targetNames) ? m.extras.targetNames : [];
    for (let i = 0; i < count; i++) shapes.add(typeof names[i] === 'string' ? names[i] : `morph_${i}`);
  }
  return { clips, joints: (json.nodes ?? []).map((n, i) => n.name || `node ${i}`), shapes: [...shapes] };
}

/** Methods of a game's own types and interfaces, and functions that take a text: those of another namespace are called with a point, too. */
const methodsIn = (all) => new Set([...all.matchAll(/\bfn\s+(?:\w[\w<>, ]*\.(\w+)|(\w+)\s*\([^)]*(?:\bSelf\b|:\s*str\b))/g)].map((m) => m[1] ?? m[2]));

/** { files, names, hints }: the figures' files, how many names were held against them, and those that none of them has. */
export function strangers(game) {
  const none = { files: [], names: 0, hints: [] }, texts = filesIn(path.join(game, 'game')).filter((f) => f.endsWith('.blood')).map((f) => ({ file: `game/${f}`, text: fs.readFileSync(path.join(game, 'game', f), 'utf8') })), all = texts.map((t) => t.text).join('\n');
  const lists = [...all.matchAll(/^\s*(?:pub |priv )?fn figures\(\)[^{\n]*\{\s*\[([^\]]*)\]\s*\}/gm)], files = [...(lists[0]?.[1] ?? '').matchAll(/"([^"\\$]+)"/g)].map((m) => m[1]);
  // One list of plain names, or it isn't known which figures there are.
  if (lists.length !== 1 || !files.length || !/^(\s*"[^"\\$]+"\s*(,|$))+\s*$/.test(lists[0][1])) return none;
  const assets = new Set(filesIn(path.join(game, 'assets'))), have = { clip: [], joint: [], shape: [] };
  if (!files.every((f) => assets.has(f))) return none;
  try { for (const f of files) { const n = namesIn(fs.readFileSync(path.join(game, 'assets', f))); have.clip.push(...n.clips); have.joint.push(...n.joints); have.shape.push(...n.shapes); } } catch { return none; }      // what is wrong with a file the picture says better
  const own = methodsIn(all), hints = [], seen = new Set(), who = files.length === 1 ? `assets/${files[0]} has no` : `none of the game's figures (${files.join(', ')}) has a`;
  for (const { file, text } of texts) if (!file.endsWith('_tests.blood')) for (const { kind, name, line, stops } of asked(text, own)) {
    const there = have[kind], near = there.find((h) => h.toLowerCase() === name.toLowerCase());
    if (!there.includes(name) && !seen.has(`${kind} ${name}`)) hints.push({ where: `${file}:${line}`, what: `${who} ${kind} called "${name}", ${stops ? 'and the game would stop there' : 'so that check will always be false'}`, fix: near ? `Write "${near}": capitals count.` : there.length ? `Take one that is there: ${there.slice(0, 24).join(', ')}${there.length > 24 ? `, and ${there.length - 24} more, see orc model` : ''}.` : `There are no ${kind}s in it at all. Export them with it.` });
    seen.add(`${kind} ${name}`);
  }
  return { files, names: seen.size, hints };
}

/** Every name that a browser can give a key (KeyboardEvent.code, W3C UI Events), and the mouse's three buttons. */
const KEY_NAMES = new Set([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => `Key${c}`).concat([...'0123456789'].flatMap((n) => [`Digit${n}`, `Numpad${n}`]), Array.from({ length: 24 }, (_, i) => `F${i + 1}`),
  ('Space Enter Tab Escape Backspace CapsLock ContextMenu ShiftLeft ShiftRight ControlLeft ControlRight AltLeft AltRight MetaLeft MetaRight OSLeft OSRight ArrowUp ArrowDown ArrowLeft ArrowRight '
  + 'Backquote Backslash BracketLeft BracketRight Comma Equal IntlBackslash IntlHash IntlRo IntlYen Minus Period Quote Semicolon Slash Delete End Help Home Insert PageDown PageUp '
  + 'NumLock NumpadAdd NumpadBackspace NumpadClear NumpadClearEntry NumpadComma NumpadDecimal NumpadDivide NumpadEnter NumpadEqual NumpadHash NumpadMemoryAdd NumpadMemoryClear NumpadMemoryRecall NumpadMemoryStore '
  + 'NumpadMemorySubtract NumpadMultiply NumpadParenLeft NumpadParenRight NumpadStar NumpadSubtract Convert NonConvert KanaMode Lang1 Lang2 Lang3 Lang4 Lang5 Hiragana Katakana Fn FnLock PrintScreen ScrollLock Pause '
  + 'Again Copy Cut Find Open Paste Props Select Undo Abort Resume Suspend Hyper Super Turbo BrowserBack BrowserFavorites BrowserForward BrowserHome BrowserRefresh BrowserSearch BrowserStop Eject '
  + 'LaunchApp1 LaunchApp2 LaunchMail LaunchMediaPlayer LaunchControlPanel LaunchScreenSaver LaunchAssistant MediaPlayPause MediaSelect MediaStop MediaTrackNext MediaTrackPrevious MediaPlay MediaPause MediaRecord MediaFastForward MediaRewind '
  + 'Power Sleep WakeUp AudioVolumeDown AudioVolumeMute AudioVolumeUp VolumeDown VolumeMute VolumeUp BrightnessDown BrightnessUp MicrophoneMuteToggle Mouse0 Mouse1 Mouse2').split(' ')));
/** What people write for a key whose name is another one, in small letters and without spaces. */
const KEY_MEANT = new Map(Object.entries({ '': 'Space', spacebar: 'Space', spacekey: 'Space', return: 'Enter', enterkey: 'Enter', esc: 'Escape', shift: 'ShiftLeft', leftshift: 'ShiftLeft', rightshift: 'ShiftRight', lshift: 'ShiftLeft', rshift: 'ShiftRight',
  control: 'ControlLeft', ctrl: 'ControlLeft', alt: 'AltLeft', option: 'AltLeft', meta: 'MetaLeft', command: 'MetaLeft', cmd: 'MetaLeft', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', uparrow: 'ArrowUp', downarrow: 'ArrowDown',
  leftarrow: 'ArrowLeft', rightarrow: 'ArrowRight', del: 'Delete', ins: 'Insert', pgup: 'PageUp', pgdn: 'PageDown', click: 'Mouse0', mouse: 'Mouse0', leftclick: 'Mouse0', mouseleft: 'Mouse0', leftmouse: 'Mouse0', middleclick: 'Mouse1', mousemiddle: 'Mouse1',
  rightclick: 'Mouse2', mouseright: 'Mouse2', rightmouse: 'Mouse2', ',': 'Comma', '.': 'Period', '-': 'Minus', '=': 'Equal', '/': 'Slash', '\\': 'Backslash', ';': 'Semicolon', '\'': 'Quote', '`': 'Backquote', '[': 'BracketLeft', ']': 'BracketRight' }));
/** The key that was most likely meant by a name that no key has, or null. */
function keyMeant(name) {
  const low = name.toLowerCase().replace(/[\s_]/g, '');
  if (KEY_MEANT.has(low)) return KEY_MEANT.get(low);
  if (/^[a-z]$/.test(low)) return `Key${low.toUpperCase()}`;
  if (/^[0-9]$/.test(low)) return `Digit${low}`;
  // One letter too many, too few or another one; and capitals.
  const near = (a, b) => {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > 1) return 2;
    let from = 0, end = 0;
    while (from < Math.min(a.length, b.length) && a[from] === b[from]) from += 1;
    while (end < Math.min(a.length, b.length) - from && a.at(-1 - end) === b.at(-1 - end)) end += 1;
    return Math.max(a.length, b.length) - from - end;
  };
  let best = null, least = 2;
  for (const k of KEY_NAMES) { const far = near(low, k.toLowerCase()); if (far < least) { best = k; least = far; } }
  return best;
}

/** Hints for actions that wait for a key whose name no browser has: [{ where, what, fix }]. The page doesn't need them, so they aren't in its files. */
export function keyNameHints(about) {
  const hints = [];
  for (const a of about?.actions ?? []) for (const k of new Set(a.keys ?? [])) {
    if (KEY_NAMES.has(k)) continue;
    const meant = keyMeant(k);
    hints.push({
      where: `action ${a.name}`,
      what: `action "${a.name}" waits for a key called ${JSON.stringify(k)}, and orc knows none of that name: pressing it may do nothing. A written play doesn't show that, for it holds the action itself`,
      fix: `${meant ? `Write ${JSON.stringify(meant)}, if that is the one. ` : ''}The names are the browser's (KeyboardEvent.code): KeyA, Digit1, Space, Enter, ArrowUp, ShiftLeft, and Mouse0 to Mouse2.`,
    });
  }
  return hints;
}
