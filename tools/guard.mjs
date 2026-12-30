#!/usr/bin/env node
// Keeps private things out of this repo, for good: its history will be public one day.
// Usage: node tools/guard.mjs [--staged | --message FILE | --push | --built FOLDER [--grant NAME]] [--need-words]
//   nothing         everything Git would show: all branches and tags, every commit, every file that was ever in one
//   --staged        what the next commit takes in, and who makes it (.githooks/pre-commit, pre-merge-commit)
//   --message FILE  a commit's message (.githooks/commit-msg)
//   --push          as nothing, and also what Git says on standard input that it is about to push (.githooks/pre-push)
//   --built FOLDER  a finished game: every file, compiled and compressed ones too
//   --grant NAME    only with --built: this one folder may carry the few private words that the grant NAME gives, see below
//   --need-words    fail when the list of private words is missing, instead of saying that it wasn't checked
// The list, one word or phrase a line, comes from ORC_BLOOD_PRIVATE_WORDS or ~/.config/orc-blood/private-words.txt.
// It is never in the repo, and a finding says only which line of it was met.
// A WORD UNDER FIVE LETTERS IS FOUND ONLY AS IT IS WRITTEN THERE, and only standing alone, or half the code would be a find.
// So list each way to write it on a line of its own: zorb, Zorb and ZORB. From five letters on capitals don't matter.
// `only in texts: zorb` looks for it in code, guides, messages and names, and not among the bytes of models, pictures and
// packed files: three letters stand there by chance now and then. Every other line is looked for everywhere.
// The packed points of a JPEG, a PNG or an .mp4 film (H.264), the packed bytes of a gzip file that is opened and read here, and the corners and triangles of a .glb, are noise, and in some megabytes of noise a short word or
// a strange mail address stands by chance. So there, and only there, a word under five letters is passed over, and an address counts when it
// is written in plain letters. All else in such a file is read as everywhere: names, comments, camera data, colour profiles, gaps, colours
// and bones of corners, a film's sound and what its maker wrote between the pictures, what stands behind the end. A picture or film that isn't built as it has to be is read whole, and such a .glb is refused.
// A picture written into a text file as `data:image/webp;base64,...` (or png, or jpeg) is opened and searched like any other. In its letters, which are
// only its bytes written another way, four of them write a short word by chance: so there, and only there, a private word met with four characters or
// fewer is passed over. Only when they are a whole picture of the kind they name, with nothing behind its end. Everything else counts there, too.
// A grant is for a page of ours that has to say one of those words, and never for what goes into a repo. It stands in a private file of its own,
// ORC_BLOOD_GRANTS or ~/.config/orc-blood/grants.json (chmod 600, or it is refused), and nothing uses it that doesn't name it:
//   { "NAME": { "folder": "/the/one/folder", "texts": { "index.html": { "Zorb Quest": 3, "https://zorb.example/": 1 } }, "names": ["pictures/zorb.webp"] } }
// `texts`: in exactly this file exactly this text, letter for letter, whole, and no more often than the number says. `names`: a file
// that may be called so; what is in it is looked at as always. Another folder, file or way to write it stays refused, and so do
// keys, addresses and folders.
// This repo itself may say one line, and only in README.md, when the same private file has
//   { "repo": { "first": "the full hash of this repo's first commit", "README.md": ["the whole line, letter for letter"] } }
// One of these lines, once in each version of README.md: more than one only because older versions stay in the history. A second
// time, in another file, as a part of a longer line, in a message or a name, it is refused as everywhere.
// It can't see what is drawn in a picture, spoken in a sound, encrypted, or written in base64 (but for such a picture). A person or an agent looks.
// Exit code: 0 clean, 1 something found, 2 it couldn't look.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const args = process.argv.slice(2), has = (n) => args.includes(n), after = (n) => args[args.indexOf(n) + 1];
const stop = (why) => { console.error(`guard: ${why}`); process.exit(2); };
const MB = 1024 * 1024, UNPACKED = 256 * MB;
const TEXT = new Set(['.blood', '.wgsl', '.mjs', '.js', '.c', '.h', '.sh', '.md', '.json', '.html', '.css', '.txt', '.yml', '.yaml', '.lock', '.toml', '.play']);
const BARE = new Set(['LICENSE-MIT', 'LICENSE-APACHE', '.gitignore', '.gitattributes', '.githooks/pre-commit', '.githooks/pre-merge-commit', '.githooks/commit-msg', '.githooks/pre-push']);
const NOTICES = 'THIRD-PARTY-NOTICES.md', LIST = 'tools/files.json';
// What may lie here beside our own work. Another one: OrcDev or a lawyer first, then a line here.
const LICENCES = new Set(['MIT OR Apache-2.0', 'MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'BSL-1.0', 'Zlib', 'ISC', 'CC0-1.0', 'OFL-1.1']);
// And this one picture, which OrcDev shows here and gives nobody: exactly this file with exactly these words.
const SHOWN = { 'docs/readme/our-game.webp': 'only shown, no licence' };
// One GitHub merge commit on main carried a non-noreply address in its author line; its history was kept.
// Only that line of that exact commit is passed over: its message, committer, files and every other commit stay checked.
const AUTHOR_KEPT = new Set(['5f6628431b7f1181eedaf0a163d006b29fa4d3aa']);
const HIDDEN = /^(\d+\+)?[A-Za-z0-9-]+(\[bot\])?@users\.noreply\.github\.com$|^noreply@github\.com$/;
const FINE = /@(users\.noreply\.github\.com|example\.(com|org|net|invalid))$|^(noreply|git)@github\.com$|@\d+(\.\d+)?x\.(png|jpe?g|webp|svg)$|@\d+\.\d+\.\d+[-.]/i;
// Every repeat has an upper limit: without one a long line of letters takes hours.
const FOLDER = 'a folder of somebody\'s computer', KEY = 'an access key', MAIL = 'a mail address';
const PATTERNS = [
  [FOLDER, /\/(?:Users|home)[/\\]{1,4}[\p{L}\p{N}._-]{1,64}/gu],
  [FOLDER, /(?<![\p{L}\p{N}_.-])\/(?:users|home)[/\\]{1,4}[\p{L}\p{N}._-]{1,64}/giu],
  [FOLDER, /(?<![A-Za-z])[a-z]:[/\\]{1,4}users[/\\]{1,4}[\p{L}\p{N}._-]{1,64}/giu],
  [MAIL, /[\p{L}\p{N}._%+-]{1,64}@(?:[\p{L}\p{N}-]{1,63}\.){1,8}\p{L}{2,24}/gu, (m) => FINE.test(m)],
  ['a private key', /-----BEGIN [A-Z ]{0,40}PRIVATE KEY(?: BLOCK)?-----/g],
  [KEY, /gh[pousr]_[A-Za-z0-9]{20,255}|github_pat_[A-Za-z0-9_]{20,255}|npm_[A-Za-z0-9]{36}|glpat-[A-Za-z0-9_-]{20,64}|xox[abeoprs]-[A-Za-z0-9-]{10,255}|AIza[A-Za-z0-9_-]{30,64}/g],
  [KEY, /(?<![A-Za-z0-9])(?:AKIA|ASIA)[0-9A-Z]{16}/g],
  // Names such as sk_bind_pose_inverse are none: a key has a long piece with a number in it.
  [KEY, /(?<![A-Za-z0-9])sk[-_](?:[A-Za-z0-9]{1,12}[-_]){0,3}(?=[A-Za-z]{0,64}[0-9])[A-Za-z0-9_-]{0,64}[A-Za-z0-9]{16,255}/g],
];
const FOREIGN = /\b(?:A|L)?GPL(?:[-v ]{0,2}\d)|GNU (?:Affero |Lesser )?General Public|CC[- ]BY[- ]NC|All rights reserved/i;

const git = (...a) => execFileSync('git', a, { maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });
const maybe = (...a) => { try { return git(...a); } catch { return null; } };
// Many objects with one call of Git: name -> bytes, null for what isn't there.
function batch(names) {
  const out = new Map();
  if (!names.length) return out;
  const all = execFileSync('git', ['cat-file', '--batch'], { input: `${names.join('\n')}\n`, maxBuffer: 4 * (1 << 30) });
  let at = 0;
  for (const n of names) {
    const end = all.indexOf(10, at), size = /^\w+ \w+ (\d+)$/.exec(all.toString('latin1', at, end))?.[1];
    if (size === undefined) { out.set(n, null); at = end + 1; } else { out.set(n, all.subarray(end + 1, end + 1 + +size)); at = end + 2 + +size; }
  }
  return out;
}
const same = (s) => s.normalize('NFC');
const found = new Set(), notChecked = [];

const home = path.join(os.homedir(), '.config/orc-blood/private-words.txt');
const list = same(process.env.ORC_BLOOD_PRIVATE_WORDS || (fs.existsSync(home) ? fs.readFileSync(home, 'utf8') : ''));
// Between the parts of a phrase may be a space, a hyphen, an underscore, a dot, a slash or nothing. Capitals don't
// matter, except in a word under five letters: that one has to stand alone and be written the same.
const GAP = '[\\s_./\\\\-]{0,4}';
const MARK = /^only in texts?\s*:\s*/i, marked = new Set();
const words = list.split(/\r?\n/).map((w, i) => [i + 1, w.trim()]).filter(([, w]) => w && !w.startsWith('#')).map(([n, given]) => {
  const w = given.replace(MARK, '');
  if (w !== given) marked.add(n);
  if (!w) stop(`line ${n} of the list of private words has a mark and no word behind it`);
  const parts = w.split(/[\s_-]+/).filter(Boolean).map((p) => p.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join(GAP);
  if (w.length >= 5) return [n, new RegExp(parts, 'giu')];
  // Between other bytes a short one counts where a program keeps its texts: between zeros or line ends, or behind its own length.
  const long = `\\x${Buffer.byteLength(w).toString(16).padStart(2, '0')}`;
  return [n, new RegExp(`(?<![\\p{L}\\p{N}])${parts}(?![\\p{L}\\p{N}])`, 'gu'), new RegExp(`(?<=^|[\\0\\t\\n\\r])${parts}(?=$|[\\0\\t\\n\\r])|(?<=${long})${parts}(?![\\p{L}\\p{N}])`, 'gu')];
});
const everywhere = words.filter(([n]) => !marked.has(n));
if (!words.length) {
  if (has('--need-words')) stop('no list of private words. Put it into ~/.config/orc-blood/private-words.txt, one word or phrase a line, or into ORC_BLOOD_PRIVATE_WORDS. One under five letters is found only as it is written: list zorb, Zorb and ZORB.');
  notChecked.push('private words (there is no list here)');
}

// Where something is, without saying it: a file's name may be what is private.
function covered(s) {
  let out = same(s);
  for (const [, re] of words) out = out.replace(re, '[...]');
  for (const [, re, fine] of PATTERNS) out = out.replace(re, (m) => (fine?.(m) ? m : '[...]'));
  return out.replace(/\p{Cc}/gu, '?');
}
// Counted and not only kept: the same sentence said twice is two hits, and neither place is clean.
let hits = 0;
const say = (where, what, todo) => { hits += 1; found.add(`${covered(where)}: ${what}. ${todo}`); };

// As a browser reads it: `&#64;`, `&#x40;` and `&commat;` are an @ on the page, whatever stands in the file.
const NAMED = { commat: '@', period: '.', sol: '/', bsol: '\\', lowbar: '_', hyphen: '-', dash: '-', plus: '+', percnt: '%', colon: ':', nbsp: ' ', amp: '&' };
const asShown = (s) => s.replace(/&(?:#0*([1-9]\d{0,6});?|#x0*([1-9a-f][0-9a-f]{0,5});?|([a-z]{2,12});)/gi, (all, ten, sixteen, name) => {
  const n = ten ? Number(ten) : sixteen ? parseInt(sixteen, 16) : 0;
  return name ? NAMED[name.toLowerCase()] ?? all : n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all;
});
/** Where `s` stands in a text by itself and not as a part of a longer name or path: [from, to] each. */
function alone(text, s) {
  const out = [];
  for (let i = -1; (i = text.indexOf(s, i + 1)) >= 0;) if (!/[\p{L}\p{N}_./-]$/u.test(text.slice(Math.max(0, i - 2), i)) && !/^([\p{L}\p{N}_/-]|[.?#:@=%+~]+[\p{L}\p{N}_/-])/u.test(text.slice(i + s.length, i + s.length + 8))) out.push([i, i + s.length]);
  return out;
}
/** The places of a grant { text: how often }, and the one place of one of these whole lines. */
const placesOf = (grant) => (text) => Object.entries(grant).flatMap(([g, times]) => alone(text, g).slice(0, times)).sort((a, b) => a[0] - b[0]);
const oneLineOf = (lines) => (text) => { let at = 0; for (const l of text.split('\n')) { if (lines.includes(l)) return [[at, at + l.length]]; at += l.length + 1; } return []; };
let granted = 0;
function look(where, given, isText = true, allowed = [], list = words, places = () => [], inText = []) {
  const text = same(given), free = places(text);
  granted += lookOnce(where, text, isText, allowed, list, free, inText);
  // All of it once more. What was told already is told once; leaving anything out here would leave a way through.
  // Granted is only what stands in the file letter for letter: those places are carried over, and what looks like them only now is a find.
  let out = '', at = 0;
  const still = [];
  for (const [from, to] of free) if (from >= at) { out += asShown(text.slice(at, from)); still.push([out.length, out.length + to - from]); out += text.slice(from, to); at = to; }
  out += asShown(text.slice(at));
  const shown = same(out);
  if (shown !== text) lookOnce(where, shown, isText, allowed, list, shown === out ? still.filter(([from, to]) => alone(out, out.slice(from, to)).some(([f]) => f === from)) : [], inText);
}
/** `free`: the places where a private word may stand. Gives how many did. `inText`: the pictures that stand in this text, see `picturesInText`. */
function lookOnce(where, given, isText, allowed, list, free, inText = []) {
  const text = same(given), place = (i) => (isText ? `${where}:${text.slice(0, i).split('\n').length}` : where);
  for (const [what, re, fine] of PATTERNS) for (const m of text.matchAll(re)) if (!fine?.(m[0]) && !(what === MAIL && allowed.includes(m[0]))) say(place(m.index), what, 'Take it out, or write a made-up one (example.com)');
  // A find is fine only when all of it lies inside a granted text: what is longer than that is another word.
  let fine = 0;
  const letters = inText.length ? [...text.matchAll(DATA_PICTURE)].filter((m) => inText.some((p) => p.address === m[0])).map((m) => [m.index + m[0].length - m[2].length, m.index + m[0].length]) : [];
  for (const [n, re] of list) for (const m of text.matchAll(re)) { if (free.some(([from, to]) => m.index >= from && m.index + m[0].length <= to)) { fine += 1; continue; } if (m[0].length <= 4 && letters.some(([from, to]) => m.index >= from && m.index + m[0].length <= to)) continue; say(place(m.index), `private word, line ${n} of the list`, 'Say it another way'); break; }
  return fine;
}
// Readable pieces only: between them random bytes would look like short words.
const pieces = (s) => (s.match(/[\p{L}\p{M}\p{N}\p{P}\p{S} ]{4,}/gu) ?? []).join('\n');
const word = (where, n) => say(where, `private word, line ${n} of the list`, 'Say it another way');
function lookAmong(where, s) {
  look(where, pieces(s), false, [], everywhere);
  // Besides: a phrase over several short lines, and a short word with nothing readable around it.
  const lines = same((s.match(/[\p{L}\p{M}\p{N}\p{P}\p{S} \t\n\r]{4,}/gu) ?? []).join('\0')), whole = same(s);
  for (const [n, re, alone] of everywhere) if (lines.search(re) >= 0 || (alone && whole.search(alone) >= 0)) word(where, n);
}
function lookText(where, bytes, allowed, places, inText) {
  look(where, bytes.toString('utf8'), true, allowed, words, places, inText);
  if (bytes.toString('utf8').includes('\ufffd')) look(where, bytes.toString('latin1'));
}
/** Where the packed points of a picture lie: [from, to] each. None when anything about it is odd: then all of it is read. */
function pointsOf(b) {
  if (b[0] === 0xff && b[1] === 0xd8) return pointsOfJpeg(b);
  if (b.toString('latin1', 4, 8) === 'ftyp') return pointsOfFilm(b);
  return b.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n' ? pointsOfPng(b) : [];
}
/** The slices of an .mp4's H.264 pictures, and nothing else of it: the notes between them, sound, heads and gaps are read as everywhere. */
function pointsOfFilm(b) {
  // So much readable in a row isn't chance: 24 letters, line ends too, in one byte or in more, or 8 with two bytes each, either half first.
  const READABLE = /(?:[\t\n\r -~]|[\xc2-\xdf][\x80-\xbf]|[\xe0-\xef][\x80-\xbf]{2}|[\xf0-\xf4][\x80-\xbf]{3}){24}|(?:[^\0-\x08][\0-\x05]){8}|(?:[\0-\x05][^\0-\x08]){8}/;
  const odd = () => { throw Error('odd'); };
  // Boxes in boxes: each says how long it is, and together they fill their place exactly.
  const boxes = (from, to) => { const all = []; while (from < to) { const long = from + 8 <= to ? b.readUInt32BE(from) : 0; if (long < 8 || from + long > to) odd(); all.push({ kind: b.toString('latin1', from + 4, from + 8), from: from + 8, to: from + long }); from += long; } return all; };
  const room = (x, n) => (x.from + n <= x.to ? x : odd());      // never read what stands behind a box
  const only = (all, kind) => { const fit = all.filter((x) => x.kind === kind); return fit.length === 1 ? fit[0] : odd(); }, into = (box, ...kinds) => kinds.reduce((x, kind) => only(boxes(x.from, x.to), kind), box);
  // A list of numbers: `head` bytes, how many rows, and the rows, to the end of its box.
  const rows = (box, head, wide) => { room(box, head + 4); const n = b.readUInt32BE(box.from + head); if (box.from + head + 4 + n * wide * 4 !== box.to) odd(); return Array.from({ length: n }, (_, i) => Array.from({ length: wide }, (_, k) => b.readUInt32BE(box.from + head + 4 + (i * wide + k) * 4))); };
  try {
    const top = boxes(0, b.length), data = top.filter((x) => x.kind === 'mdat'), movie = only(top, 'moov'), out = [];
    for (const track of boxes(movie.from, movie.to).filter((x) => x.kind === 'trak')) {
      const media = into(track, 'mdia');
      const hdlr = room(into(media, 'hdlr'), 12);
      if (b.toString('latin1', hdlr.from + 8, hdlr.from + 12) !== 'vide') continue;
      const table = into(media, 'minf', 'stbl'), looks = room(into(table, 'stsd'), 8), look = boxes(looks.from + 8, looks.to);
      if (look.length !== 1 || look[0].kind !== 'avc1') continue;
      const how = room(only(boxes(room(look[0], 78).from + 78, look[0].to), 'avcC'), 5);
      if (b[how.from] !== 1 || (b[how.from + 4] & 3) !== 3) odd();
      if (b.readUInt32BE(into(table, 'stsz').from + 4)) odd();
      const sizes = rows(into(table, 'stsz'), 8, 1), places = rows(into(table, 'stco'), 4, 1), many = rows(into(table, 'stsc'), 4, 3);
      let next = 0;
      places.forEach(([at], i) => {
        const count = many.findLast(([first]) => first <= i + 1)?.[1] ?? odd();
        for (let k = 0; k < count; k++) {
          const end = at + (sizes[next++] ?? odd())[0];
          if (!data.some((d) => at >= d.from && end <= d.to)) odd();
          // One picture: pieces, each behind its length. Its slices are of kind 1 and 5. Three zeros, or two and a 1 or 2, a packer never writes into one.
          while (at < end) {
            const from = at + 4, to = from + (from <= end ? b.readUInt32BE(at) : odd()), piece = b.subarray(from, to), kind = piece[0] & 31;
            if (to > end || to <= from || piece[0] & 128) odd();
            if (kind === 1 || kind === 5) {
              for (let z = piece.indexOf('\0\0', 0, 'latin1'); z >= 0; z = piece.indexOf('\0\0', z + 1, 'latin1')) if (piece[z + 2] < 3) odd();
              out.push([from + 1, to]);
            }
            at = to;
          }
        }
      });
      if (next !== sizes.length) odd();
    }
    // No byte belongs to two pictures.
    out.sort((x, y) => x[0] - y[0]);
    if (out.some(([from], i) => i && from < out[i - 1][1])) return [];
    // One behind the other, so that a text cut into many small slices is seen, too.
    return READABLE.test(Buffer.concat(out.map(([from, to]) => b.subarray(from, to))).toString('latin1')) ? [] : out;
  } catch { return []; }
}
/** The packed bytes of a gzip file, when it is one single piece without a name or a remark in its head and with nothing behind its end. What they
 *  unpack to is read as everywhere, and what stands in it as it is stands there, too. */
function packedOf(b) {
  if (b.length < 19 || b[0] !== 0x1f || b[1] !== 0x8b || b[2] !== 8 || b[3] !== 0) return [];
  try { const { engine } = zlib.inflateRawSync(b.subarray(10, -8), { maxOutputLength: UNPACKED, info: true }); return engine.bytesWritten === b.length - 18 ? [[10, b.length - 8]] : []; } catch { return []; }
}
function pointsOfJpeg(b) {
  const out = [], had = new Set();
  for (let i = 2, colours = 0; i + 2 <= b.length;) {
    const m = b[i + 1];
    if (b[i] !== 0xff) return [];
    if (m === 0xff) { i += 1; continue; }
    if (m === 0xd9) return out;
    if (m < 0xc0 || (m >= 0xd0 && m <= 0xd8) || i + 4 > b.length) return [];
    const long = b.readUInt16BE(i + 2), next = i + 2 + long;
    if (long < 2 || next > b.length) return [];
    had.add(m);
    if (m >= 0xc0 && m <= 0xc2) {
      if (colours || long < 11) return [];
      colours = b[i + 9];
      if (![8, 12].includes(b[i + 4]) || !b.readUInt16BE(i + 5) || !b.readUInt16BE(i + 7) || colours < 1 || colours > 4 || long !== 8 + 3 * colours) return [];
    }
    if (m === 0xda && (!had.has(0xc4) || !had.has(0xdb) || b[i + 4] < 1 || b[i + 4] > colours || long !== 6 + 2 * b[i + 4])) return [];
    i = next;
    if (m !== 0xda) continue;
    // To the next mark: FF 00 is a point's own byte, and FF D0 to FF D7 only count the pieces.
    do { i = b.indexOf(0xff, i); if (i < 0 || i + 1 >= b.length) return []; if (b[i + 1] !== 0 && (b[i + 1] < 0xd0 || b[i + 1] > 0xd7)) break; i += 2; } while (true);
    out.push([next, i]);
  }
  return [];
}
/** Only when they unpack to exactly the points that the picture says it has, with nothing left over and nothing in them that isn't packed. */
function pointsOfPng(b) {
  const out = [];
  let size = 0;
  for (let i = 8; i + 12 <= b.length;) {
    const long = b.readUInt32BE(i), next = i + 12 + long, what = b.toString('latin1', i + 4, i + 8);
    if (next > b.length || !/^[A-Za-z]{4}$/.test(what) || (i === 8) !== (what === 'IHDR')) return [];
    if (what === 'IHDR') {
      const wide = b.readUInt32BE(i + 8), high = b.readUInt32BE(i + 12), one = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[b[i + 17]] * b[i + 16];
      if (long !== 13 || !(one > 0) || b[i + 18] || b[i + 19] || b[i + 20]) return [];
      size = high * (1 + Math.ceil(wide * one / 8));
      if (!wide || !high || size > UNPACKED) return [];
    }
    if (what === 'IDAT') out.push([i + 8, next - 4]);
    if (what === 'IEND') {
      if (long || !out.length) return [];
      const packed = Buffer.concat(out.map(([from, to]) => b.subarray(from, to)));
      let points;
      try { const { buffer, engine } = zlib.inflateSync(packed, { maxOutputLength: size + 1, info: true }); if (engine.bytesWritten !== packed.length) return []; points = buffer; } catch { return []; }
      if (points.length !== size) return [];
      // What a packer finds too noisy it writes down as it is, behind its length and the same length turned round.
      for (let k = 0; k + 4 < packed.length; k++) if ((packed[k] ^ packed[k + 2]) === 255 && (packed[k + 1] ^ packed[k + 3]) === 255) { const n = packed.readUInt16LE(k); if (n && k + 4 + n <= packed.length && points.includes(packed.subarray(k + 4, k + 4 + n))) return []; }
      return out;
    }
    i = next;
  }
  return [];
}
const DATA_PICTURE = /data:image\/(webp|png|jpeg);base64,([A-Za-z0-9+/]+={0,2})/g;
/** The pictures written into a text: `address`, all of it as it stands there, and their `bytes`. Only whole ones of the kind they name. */
function picturesInText(text) {
  return [...text.matchAll(DATA_PICTURE)].flatMap(([address, kind, letters]) => {
    const bytes = Buffer.from(letters, 'base64');
    return bytes.toString('base64') === letters && { webp: wholeWebp, png: wholePng, jpeg: wholeJpeg }[kind](bytes) ? [{ address, bytes }] : [];
  });
}
/** One still picture and what belongs to its points, each part as long as it says, to the last byte. No camera data, notes or colour profile. */
function wholeWebp(b) {
  if (b.length < 20 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP' || b.readUInt32LE(4) + 8 !== b.length) return false;
  const had = [];
  let at = 12;
  while (at + 8 <= b.length) {
    const kind = b.toString('latin1', at, at + 4), long = b.readUInt32LE(at + 4), from = at + 8, next = from + long + (long & 1);
    if (next > b.length || (long & 1 && b[next - 1])) return false;
    if (kind === 'VP8 ') { if (long < 10 || b[from] & 1 || b.readUIntLE(from + 3, 3) !== 0x2a019d || !(b.readUInt16LE(from + 6) & 0x3fff) || !(b.readUInt16LE(from + 8) & 0x3fff) || (b.readUIntLE(from, 3) >> 5) > long - 10) return false; }
    else if (kind === 'VP8L') { if (long < 5 || b[from] !== 0x2f || b[from + 4] >> 5) return false; }
    else if (kind === 'VP8X') { if (long !== 10) return false; }
    else if (kind !== 'ALPH' || !long) return false;
    had.push(kind.trim());
    at = next;
  }
  return at === b.length && /^(VP8|VP8L|VP8X (ALPH )?VP8|VP8X VP8L)$/.test(had.join(' '));
}
function wholePng(b) {
  if (b.toString('latin1', 0, 8) !== '\x89PNG\r\n\x1a\n' || !pointsOfPng(b).length) return false;
  let at = 8;
  while (b.toString('latin1', at + 4, at + 8) !== 'IEND') at += 12 + b.readUInt32BE(at);
  return at + 12 === b.length;
}
function wholeJpeg(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return false;
  let at = pointsOfJpeg(b).at(-1)?.[1];
  if (at === undefined) return false;
  while (b[at + 1] !== 0xd9) at += b[at + 1] === 0xff ? 1 : 2 + b.readUInt16BE(at + 2);
  return at + 2 === b.length;
}
/** What a .glb has in its second part: `pictures`, whole files, and `numbers`, those corners and triangles of its shapes that can be nothing
 *  else: [from, to] each. All other numbers are read like everything else. Null when the file isn't built as it has to be. */
function modelOf(b) {
  const need = (ok) => { if (!ok) throw new Error('odd'); }, whole = (...n) => need(n.every((x) => Number.isInteger(x) && x >= 0));
  const listOf = (x) => { need(x === undefined || Array.isArray(x)); return x ?? []; }, thing = (x) => { need(x && typeof x === 'object' && !Array.isArray(x)); return x; };
  const oneOf = (list, n) => { whole(n); need(n < listOf(list).length); return thing(list[n]); };
  try {
    const long = b.readUInt32LE(12), begin = 20 + long + 8, j = thing(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(20, 20 + long))));
    need(b.readUInt32LE(4) === 2 && b.readUInt32LE(8) === b.length && b.toString('latin1', 16, 20) === 'JSON');
    const pictures = [], numbers = [], spans = [];
    if (20 + long === b.length) return { pictures, numbers };
    const size = b.readUInt32LE(20 + long);
    need(b.toString('latin1', begin - 4, begin) === 'BIN\0' && begin + size <= b.length && oneOf(j.buffers, 0).uri === undefined);
    const viewOf = (n) => { const v = oneOf(j.bufferViews, n), from = v.byteOffset ?? 0; whole(from, v.byteLength); need((v.buffer ?? 0) === 0 && from + v.byteLength <= size); return { ...v, from: begin + from, to: begin + from + v.byteLength }; };
    for (const m of listOf(j.images)) if (thing(m).bufferView !== undefined) {
      const v = viewOf(m.bufferView);
      need(v.byteStride === undefined && m.mimeType === (b[v.from] === 0xff && b[v.from + 1] === 0xd8 ? 'image/jpeg' : b.toString('latin1', v.from + 1, v.from + 4) === 'PNG' ? 'image/png' : null));
      pictures.push([v.from, v.to]);
    }
    /** Where the numbers of an accessor lie, or null for what is packed, patched or not there. */
    const placeOf = (a, one, target) => {
      if (a.bufferView === undefined || a.sparse !== undefined || oneOf(j.bufferViews, a.bufferView).extensions !== undefined) return null;
      const v = viewOf(a.bufferView), at = a.byteOffset ?? 0, step = v.byteStride ?? one, from = v.from + at, to = from + step * (a.count - 1) + one;
      whole(at, a.count); need(a.count > 0 && to <= v.to && (from - begin) % Math.min(one, 4) === 0 && (v.target === undefined || v.target === target));
      need(v.byteStride === undefined || (target === 34962 && Number.isInteger(step) && step >= one && step >= 4 && step <= 252 && step % 4 === 0));
      return { from, to, step, one };
    };
    // What each kind of number has to be like. A text read as such numbers is hardly ever like that: four small letters are over 1e19.
    const near = (most) => (v) => v.every((x) => Math.abs(x) <= most), unit = (x, y, z) => { const l = Math.hypot(x, y, z); return l === 0 || Math.abs(l - 1) < 0.05; };
    const LIKE = { POSITION: ['VEC3', 3, near(1e5)], NORMAL: ['VEC3', 3, (v) => unit(...v)], TANGENT: ['VEC4', 4, (v) => unit(v[0], v[1], v[2]) && Math.abs(v[3]) === 1] }, UV = ['VEC2', 2, near(1e3)];
    const known = new Map();
    const proven = (n, name) => {
      const a = oneOf(j.accessors, n), key = `${n} ${name}`, [type, many, like] = Object.hasOwn(LIKE, name) ? LIKE[name] : /^TEXCOORD_\d$/.test(name) ? UV : [];
      if (known.has(key)) return known.get(key);
      const p = type && a.type === type && a.componentType === 5126 ? placeOf(a, many * 4, 34962) : null;
      let ok = !!p;
      if (p) {
        for (let i = p.from; i < p.to; i += p.step) { const v = Array.from({ length: many }, (_, k) => b.readFloatLE(i + 4 * k)); need(v.every(Number.isFinite)); ok &&= like(v); }
        spans.push([p.from, p.to]);
        if (ok) if (p.step === p.one) numbers.push([p.from, p.to]); else for (let i = p.from; i < p.to; i += p.step) numbers.push([i, i + p.one]);
      }
      known.set(key, ok);
      return ok;
    };
    for (const p of listOf(j.meshes).flatMap((m) => listOf(thing(m).primitives))) {
      const all = Object.entries(thing(thing(p).attributes)), corners = Object.hasOwn(p.attributes, 'POSITION') ? oneOf(j.accessors, p.attributes.POSITION).count : null;
      let sure = false;
      for (const [name, n] of all) { need(corners === null || oneOf(j.accessors, n).count === corners); const ok = proven(n, name); if (name === 'POSITION') sure = ok; }
      if (p.indices === undefined) continue;
      const a = oneOf(j.accessors, p.indices), one = { 5121: 1, 5123: 2, 5125: 4 }[a.componentType];
      need(a.type === 'SCALAR' && one);
      const at = placeOf(a, one, 34963);
      if (!at) continue;
      spans.push([at.from, at.to]);
      if (corners !== null) for (let i = at.from; i < at.to; i += one) need(b.readUIntLE(i, one) < corners);
      // Three for each triangle, and each one a corner that is really there.
      if (sure && (p.mode ?? 4) === 4 && a.count % 3 === 0) numbers.push([at.from, at.to]);
    }
    need(!pictures.some(([a, z]) => spans.some(([from, to]) => from < z && a < to)));
    return { pictures, numbers };
  } catch { return null; }
}
// With so many letters before and behind the @ that chance doesn't write it.
const PLAIN_MAIL = /[A-Za-z0-9._%+-]{4,64}@(?:[A-Za-z0-9-]{3,63}\.){1,8}[A-Za-z]{2,24}/g;
function lookAtNoise(where, bytes) {
  const ways = [bytes.toString('utf8'), bytes.toString('latin1')];
  for (const from of [0, 1]) { const half = Buffer.from(bytes.subarray(from, from + (bytes.length - from & ~1))); ways.push(half.toString('utf16le'), half.swap16().toString('utf16le')); }
  for (const s of ways.map(same).flatMap((t) => { const shown = asShown(t); return shown === t ? [t] : [t, shown]; })) {
    for (const [what, re, fine] of PATTERNS) for (const m of s.matchAll(what === MAIL ? PLAIN_MAIL : re)) if (!fine?.(m[0])) say(where, what, 'Take it out, or write a made-up one (example.com)');
    for (const [n, re, short] of everywhere) if (!short && s.search(re) >= 0) word(where, n);
  }
}
// `name`: what the file is called without the endings of what was unpacked already.
function lookIn(where, bytes, isText, deep = 0, allowed = [], name = where, places = undefined) {
  const asItCame = bytes;
  if (isText) {
    const inText = picturesInText(bytes.toString('utf8'));
    lookText(where, bytes, allowed, places, inText);
    for (const p of inText) lookIn(`${where} (a picture in it)`, p.bytes, false, deep + 1, [], '');
  } else {
    const whole = bytes, model = whole.toString('latin1', 0, 4) === 'glTF' ? modelOf(whole) : { pictures: [], numbers: [] };
    if (!model) say(where, 'a model that isn\'t built as a .glb has to be', 'Make it again');
    const { pictures, numbers } = model ?? { pictures: [], numbers: [] };
    // Each picture as a file of its own, so that packed words in it are opened, too.
    for (const [from, to] of pictures) lookIn(where, whole.subarray(from, to), false, deep, [], '');
    const noise = [...pointsOf(whole), ...packedOf(whole), ...numbers, ...pictures.flatMap(([a, z]) => pointsOf(whole.subarray(a, z)).map(([from, to]) => [a + from, a + to]))];
    // The whole file and not each piece: a word may lie across two of them.
    if (noise.length) { lookAtNoise(where, whole); bytes = Buffer.from(whole); for (const [from, to] of noise) bytes.fill(0, from, to); }
    const s = bytes.toString('utf8');
    lookAmong(where, s);
    // One byte a letter. Only the longer words: whatever has only English letters was found above, and here noise is full of letters.
    if (s.includes('\ufffd')) { const old = same(pieces(bytes.toString('latin1'))); for (const [n, re, alone] of everywhere) if (!alone && old.search(re) >= 0) word(where, n); }
    // Two bytes a letter, either half first, beginning at an even or an odd place.
    for (const from of [0, 1]) {
      const half = Buffer.from(bytes.subarray(from, from + (bytes.length - from & ~1)));
      lookAmong(where, half.toString('utf16le'));
      lookAmong(where, half.swap16().toString('utf16le'));
    }
  }
  const starts = (...b) => b.every((x, i) => bytes[i] === x);
  const open = (what, make, asText = false) => {
    if (deep > 3) return say(where, 'packed more than three times', 'Bring it unpacked');
    let inside;
    try { inside = make(); } catch { return say(where, `${what} that can't be opened`, 'Bring it unpacked'); }
    lookIn(`${where} (unpacked)`, inside, false, deep + 1, [], name.replace(/\.(gz|br|brotli)$/i, ''));
    if (asText) lookText(`${where} (unpacked)`, inside);
  };
  const most = { maxOutputLength: UNPACKED };
  if (starts(0x1f, 0x8b)) open('something packed with gzip', () => zlib.gunzipSync(asItCame, most));
  if (/\.(br|brotli)$/i.test(name)) open('something packed with Brotli', () => zlib.brotliDecompressSync(bytes, most));
  if (starts(0x50, 0x4b, 3, 4) || starts(0x37, 0x7a, 0xbc, 0xaf) || starts(0x28, 0xb5, 0x2f, 0xfd) || starts(0xfd, 0x37, 0x7a, 0x58, 0x5a) || starts(0x42, 0x5a, 0x68)) say(where, 'an archive the guard can\'t open', 'Bring what is in it');
  if (starts(0x77, 0x4f, 0x46, 0x32) || starts(0x77, 0x4f, 0x46, 0x46)) say(where, 'a packed font the guard can\'t open', 'Bring it as .ttf or .otf');
  if (starts(0x89, 0x50, 0x4e, 0x47)) for (let at = 8; at + 12 <= bytes.length;) {
    const long = bytes.readUInt32BE(at), kind = bytes.toString('latin1', at + 4, at + 8), data = bytes.subarray(at + 8, at + 8 + long);
    // Words in a picture's file, by its rules in an old encoding: `name 0 words`, `name 0 method data`, or `name 0 packed? 0 language 0 name 0 data`.
    const zero = data.indexOf(0);
    if (kind === 'tEXt' || (kind === 'iTXt' && data[zero + 1] !== 1)) lookText(where, data);
    if (kind === 'zTXt') open('words in a picture', () => zlib.inflateSync(data.subarray(zero + 2), most), true);
    if (kind === 'iCCP') open('a colour profile in a picture', () => zlib.inflateSync(data.subarray(zero + 2), most));
    if (kind === 'iTXt' && data[zero + 1] === 1) open('words in a picture', () => zlib.inflateSync(data.subarray(data.indexOf(0, data.indexOf(0, zero + 3) + 1) + 1), most), true);
    at += 12 + long;
  }
}

const isText = (name, bytes) => (TEXT.has(path.extname(name)) || BARE.has(name)) && !bytes.includes(0);
// The notices name a file by its whole path: `banana.png` says nothing about `a.png`.
const noticed = (tree, name) => alone(tree.notices, name).length > 0;
// `tree`: the list and the notices that go with this file.
function kind(name, mode, tree, where, bytes) {
  if (mode === '160000') { say(where, 'another repo inside this one', 'Bring it in as a package'); return false; }
  if (mode !== '100644' && mode !== '100755') { say(where, 'a link', 'Put the file itself here'); return false; }
  const entry = tree.known[name];
  if (bytes ? !isText(name, bytes) : !(TEXT.has(path.extname(name)) || BARE.has(name))) {
    if (typeof entry?.from !== 'string' || !entry.from.trim() || !entry.licence) say(where, 'not a kind of text file we know', `Give it a line in ${LIST}: { "path": { "from": "made here", "licence": "MIT OR Apache-2.0" } }`);
    else if (!LICENCES.has(entry.licence) && !(Object.hasOwn(SHOWN, name) && entry.licence === SHOWN[name])) say(where, 'a licence that isn\'t on our list', 'Leave the file out, or ask first and then add the licence to LICENCES in tools/guard.mjs');
    else if (entry.from.trim() !== 'made here' && !noticed(tree, name)) say(where, `made by others, but its path isn't in ${NOTICES}`, 'Add it there with its notice');
  }
  return true;
}
function file(name, bytes, mode, tree, where = name) {
  look(`name of ${where}`, name, false);
  if (!kind(name, mode, tree, where, bytes)) return;
  const text = isText(name, bytes), entry = tree.known[name];
  // Addresses that a licence wants kept, one by one in the list.
  const kept = name === LIST ? Object.values(tree.known).flatMap((e) => e?.addresses ?? []) : entry?.addresses;
  lookIn(where, bytes, text, 0, Array.isArray(kept) ? kept : [], where, name === 'README.md' ? oneLineOf(ownLines()) : undefined);
  if (text && !entry?.mentions && name !== 'tools/guard.mjs' && name !== 'tools/guard-test.mjs') { const m = FOREIGN.exec(bytes.toString('utf8')); if (m) say(where, 'speaks of a licence we can\'t take', `Leave it out. If it only talks about it, add "mentions": "why" to its line in ${LIST}`); }
  if (bytes.length > MB && !entry?.large) say(where, `${(bytes.length / MB).toFixed(1)} MB, over 1 MB`, `Make it smaller, or add "large": "why" to its line in ${LIST}`);
}
function treeOf(at, bytes = maybe('show', `${at}:${LIST}`), notices = maybe('show', `${at}:${NOTICES}`)) {       // '' is what is staged
  let known = {};
  if (bytes) try { known = JSON.parse(bytes); } catch { say(`${at.slice(0, 8)} ${LIST}`, 'can\'t be read as JSON', 'Mend it'); }
  return { known: known && typeof known === 'object' ? known : {}, notices: (notices ?? '').toString() };
}
const address = (where, mail) => { if (!HIDDEN.test(mail)) say(where, 'an address that isn\'t GitHub\'s hidden one', 'git config user.email NUMBER+NAME@users.noreply.github.com, then make it again'); };
const mailOf = (line) => /<([^>]*)>/.exec(line)?.[1] ?? '';

// Written as it stands in the file: nothing in it means another letter.
const exact = (s) => typeof s === 'string' && s.trim() && s === same(s) && s === asShown(s);
const object = (x) => x && typeof x === 'object' && !Array.isArray(x);
/** The private file with the grants: { all }, or { why } it can't be used. Whoever could write into it could let anything through. */
function grantsFile() {
  const at = path.join(os.homedir(), '.config/orc-blood/grants.json');
  if (process.env.ORC_BLOOD_GRANTS === undefined) {
    const s = fs.lstatSync(at, { throwIfNoEntry: false });
    if (!s) return { none: true, why: 'there are no grants that can be read. They stand in ~/.config/orc-blood/grants.json; the head of tools/guard.mjs says how.' };
    // Node says of every file there that everybody may write it.
    if (process.platform === 'win32') return { why: 'on Windows nobody can say here who may read or write ~/.config/orc-blood/grants.json, so it isn\'t used. Put what stands in it into ORC_BLOOD_GRANTS' };
    if (!s.isFile() || s.uid !== os.userInfo().uid || s.mode & 0o077) return { why: '~/.config/orc-blood/grants.json has to be a file of your own that nobody else can read or write: chmod 600' };
  }
  try { return { all: JSON.parse(process.env.ORC_BLOOD_GRANTS ?? fs.readFileSync(at, 'utf8')) ?? {} }; } catch { return { why: 'there are no grants that can be read. They stand in ~/.config/orc-blood/grants.json; the head of tools/guard.mjs says how.' }; }
}
/** The lines of which README.md of this repo may have one. None, as long as anything about it is odd. */
let own = null;
function ownLines() {
  if (own) return own;
  own = [];
  const { all, none, why } = grantsFile(), g = all && Object.hasOwn(all, 'repo') ? all.repo : null, odd = (what) => { console.error(`guard: the line for README.md isn't used: ${what}`); return own; };
  if (!all) return none ? own : odd(why);
  if (!g) return own;
  const { first, 'README.md': lines, ...more } = object(g) ? g : {};
  if (!/^[0-9a-f]{40}$/.test(first ?? '') || !Array.isArray(lines) || !lines.length || !lines.every((l) => exact(l) && !/[\r\n]/.test(l)) || Object.keys(more).length) return odd('it isn\'t written as the head of tools/guard.mjs shows');
  // Every clone of this repo begins with the same commit, and no other repo does.
  const roots = (maybe('rev-list', '--max-parents=0', 'HEAD') ?? '').toString().split('\n').filter(Boolean);
  return roots.length === 1 && roots[0] === first ? own = lines : own;
}

/** What this one folder may carry: { texts, names }. Whatever is odd about it ends here, and nothing of it is said. */
function grantFor(folder) {
  if (!has('--grant')) return { texts: {}, names: [] };
  if (!has('--built') || has('--staged') || has('--message') || has('--push')) stop('--grant is only for a finished folder, with --built. What goes into the repo gets none.');
  if (['--grant', '--built'].some((n) => args.indexOf(n) !== args.lastIndexOf(n))) stop('one --built and one --grant, not more');
  const { all, why } = grantsFile(), name = after('--grant');
  if (why) stop(why);
  const g = name && Object.hasOwn(all, name) ? all[name] : null;
  if (!g) stop('there is no grant of that name');
  if (!object(g)) stop('that grant isn\'t written as the head of tools/guard.mjs shows');
  const { folder: one, texts = {}, names = [], ...more } = g;
  if (typeof one !== 'string' || !path.isAbsolute(one) || !object(texts) || !Object.values(texts).every((f) => object(f) && Object.entries(f).every(([s, n]) => exact(s) && Number.isInteger(n) && n > 0)) || !Array.isArray(names) || !names.every(exact) || Object.keys(more).length) stop('that grant isn\'t written as the head of tools/guard.mjs shows');
  // Both are the folder itself and no link to it. One with a history of its own is a repo, whatever it is called.
  const real = (f) => { try { return fs.lstatSync(path.resolve(f)).isDirectory() ? fs.realpathSync(f) : null; } catch { return null; } };
  if (!real(one) || real(one) !== real(folder)) stop('that grant is for another folder');
  if (fs.existsSync(path.join(folder, '.git'))) stop('--grant is never for a repo, and that folder is one');
  return { texts, names };
}

let what;
// Before anything else is looked at: beside --message or --staged it must not pass unheard.
if (has('--grant') && (!has('--built') || has('--staged') || has('--message') || has('--push'))) grantFor('');
if (has('--message')) {
  // Whole: `git commit -m` keeps lines that begin with #.
  lookIn('message', fs.readFileSync(after('--message')), true);
  what = 'the message';
} else if (has('--built')) {
  if (!after('--built') || !fs.existsSync(after('--built'))) stop('there is no such folder');
  const folder = path.resolve(after('--built'));
  const grant = grantFor(folder);
  const all = fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory());
  if (!all.length) stop('that folder is empty');
  // On the page of licences that `orc publish` writes, the addresses stay that the licence texts of the engine and of Blood
  // have in them: each one by itself in the list, and in no other file. A page of one's own may wrap the game, and then that page
  // lies exactly one folder down, beside its game.wasm.
  const kept = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, path.basename(LIST)), 'utf8'))['publish/licences.html']?.addresses ?? [];
  const games = new Set(all.filter((e) => e.isFile() && e.name === 'game.wasm').map((e) => path.relative(folder, e.parentPath)));
  const ofLicences = (name) => { const [down, page, ...more] = name.split('/'); return name === 'licences.html' || (page === 'licences.html' && !more.length && games.has(down)); };
  for (const e of all) {
    const f = path.join(e.parentPath, e.name), name = path.relative(folder, f).split(path.sep).join('/');
    look(`name of ${name}`, name, false, [], words, placesOf(grant.names.includes(name) ? { [name]: 1 } : {}));
    if (!e.isFile()) { say(name, 'a link, or no file at all', 'Put the file itself here'); continue; }
    const bytes = fs.readFileSync(f);
    lookIn(name, bytes, isText(name, bytes), 0, ofLicences(name) ? kept : [], name, placesOf(Object.hasOwn(grant.texts, name) ? grant.texts[name] : {}));
  }
  what = `${all.length} built files${has('--grant') ? `, ${granted} finds covered by the grant` : ''}`;
} else if (has('--staged')) {
  const tree = treeOf(''), changed = new Set(git('diff', '--cached', '--name-only', '--no-renames', '--diff-filter=d', '-z').toString().split('\0').filter(Boolean));
  // All that is there and not only what changes: a file may lose its line in the list, or its notice, and then it is looked at as if it were new.
  let known = {};
  try { known = JSON.parse(maybe('show', `HEAD:${LIST}`)) ?? {}; } catch { /* mended now, so everything in the list is new */ }
  const last = { known, notices: (maybe('show', `HEAD:${NOTICES}`) ?? '').toString() }, says = (t, name) => JSON.stringify([t.known[name] ?? null, noticed(t, name)]);
  for (const l of git('ls-files', '-s', '-z', '--full-name', ':/').toString().split('\0').filter(Boolean)) {
    const [, mode, blob, name] = /^(\d+) (\w+) \d\t([\s\S]*)$/.exec(l);
    if ((changed.has(name) || says(last, name) !== says(tree, name)) && mode !== '160000') file(name, git('cat-file', 'blob', blob), mode, tree); else kind(name, mode, tree, name);
  }
  for (const who of ['GIT_AUTHOR_IDENT', 'GIT_COMMITTER_IDENT']) { const line = git('var', who).toString(); address(who, mailOf(line)); look(who, line, false); }
  what = `${changed.size} files for the next commit`;
} else {
  if (git('rev-parse', '--is-shallow-repository').toString().trim() === 'true') stop('only part of the history is here. Fetch it whole: git fetch --unshallow');
  const more = [];
  if (has('--push')) for (const l of fs.readFileSync(0, 'utf8').split('\n').filter(Boolean)) {
    const [, local, remote] = l.split(' ');
    if (/^0+$/.test(local)) continue;         // is deleted there
    look('the name it gets there', remote, false);
    if (['commit', 'tag'].includes(git('cat-file', '-t', local).toString().trim())) more.push(local); else say('what is pushed', 'no commit', 'Push a branch or a tag');
  }
  const tags = [];
  for (const l of git('for-each-ref', '--format=%(objecttype) %(objectname) %(refname)').toString().split('\n').filter(Boolean)) {
    const [, type, id, name] = /^(\w+) (\w+) (.*)$/.exec(l);
    if (name === 'refs/stash') continue;      // never leaves this computer
    look('name of a branch or tag', name, false);
    if (name.startsWith('refs/notes/')) say(name, 'Git notes', 'Write it into the message or a file, then: git update-ref -d refs/notes/NAME');
    if (type === 'tag') tags.push(id);
    else if (type !== 'commit') say(name, 'points at no commit', 'Delete it');
  }
  for (const id of more) if (git('cat-file', '-t', id).toString().trim() === 'tag') tags.push(id);
  for (let i = 0; i < tags.length; i++) {
    const raw = git('cat-file', 'tag', tags[i]), where = `tag ${tags[i].slice(0, 8)}`;
    lookIn(where, raw, true);
    address(where, mailOf(/^tagger .*$/m.exec(raw.toString())?.[0] ?? ''));
    const next = /^object (\w+)\ntype (\w+)$/m.exec(raw.toString());
    if (next?.[2] === 'tag' && !tags.includes(next[1])) tags.push(next[1]);
    if (next && !['tag', 'commit'].includes(next[2])) say(where, 'points at no commit', 'Delete it');
  }
  const head = maybe('rev-parse', '-q', '--verify', 'HEAD') ? ['HEAD'] : [];
  const from = ['--exclude=refs/stash', '--exclude=refs/notes/*', '--all', ...head, ...more], commits = git('rev-list', ...from).toString().split('\n').filter(Boolean), seen = new Map();
  // Every file that a commit brings or changes, a merge against each of its parents.
  const log = commits.length ? git('-c', 'log.showRoot=true', 'log', ...from, '-m', '--raw', '--no-abbrev', '--no-renames', '--no-ext-diff', '--ignore-submodules=none', '--diff-filter=d', '-z', '--format=%x01%H').toString().split('\0') : [];
  for (let i = 0, c = ''; i < log.length; i++) {
    const start = /\x01(\w+)/.exec(log[i]), line = /:\d+ (\d+) \w+ (\w+) [A-Z]/.exec(log[i]);
    if (start) c = start[1];
    if (line) { const name = log[++i], id = `${line[1]} ${line[2]} ${name}`; seen.set(id, [c, name, line[2], line[1]]); }
  }
  // And all that lies at the end of a branch, by the list as it is there: a file may have lost its line.
  for (const c of new Set(git('rev-parse', ...from.filter((f) => f !== '--exclude=refs/stash')).toString().split('\n').filter(Boolean).map((id) => maybe('rev-parse', '-q', '--verify', `${id}^{commit}`)?.toString().trim()).filter((c) => commits.includes(c)))) {
    for (const l of git('ls-tree', '-r', '-z', '--full-tree', c).toString().split('\0').filter(Boolean)) { const [, mode, blob, name] = /^(\d+) \w+ (\w+)\t([\s\S]*)$/.exec(l); seen.set(`${mode} ${blob} ${name} ${c}`, [c, name, blob, mode]); }
  }
  // What was clean before stays clean, as long as the guard, the words, the list and the notices say the same.
  const memory = path.join(git('rev-parse', '--path-format=absolute', '--git-common-dir').toString().trim(), 'guard-clean'), sum = (...x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
  const rules = sum(fs.readFileSync(import.meta.filename, 'utf8'), list, ownLines()), before = new Set((fs.existsSync(memory) ? fs.readFileSync(memory, 'utf8') : '').split('\n')), clean = new Set();
  const todo = (key, look1) => { if (!before.has(key)) { const had = hits; look1(); if (hits !== had) return; } clean.add(key); };
  const news = commits.filter((c) => !before.has(sum(rules, c))), raws = batch(news);
  for (const c of commits) todo(sum(rules, c), () => {
    // As Git keeps it: also a merged tag's words and the names of the authors.
    const raw = raws.get(c), end = raw.indexOf('\n\n'), head = (end < 0 ? raw : raw.subarray(0, end)).toString(), skip = AUTHOR_KEPT.has(c);
    const body = skip ? Buffer.concat([Buffer.from(head.replace(/^author [^\n]*/m, '')), end < 0 ? Buffer.alloc(0) : raw.subarray(end)]) : raw;
    lookIn(`${c.slice(0, 8)} itself`, body, true);
    for (const who of skip ? ['committer'] : ['author', 'committer']) address(`${c.slice(0, 8)} ${who}`, mailOf(new RegExp(`^${who} .*$`, 'm').exec(head)?.[0] ?? ''));
  });
  const at = [...new Set([...seen.values()].map(([c]) => c))], lists = batch(at.flatMap((c) => [`${c}:${LIST}`, `${c}:${NOTICES}`]));
  const trees = new Map(at.map((c) => [c, treeOf(c, lists.get(`${c}:${LIST}`), lists.get(`${c}:${NOTICES}`))]));
  const keyOf = ([c, name, blob, mode]) => sum(rules, mode, blob, name, trees.get(c).known[name] ?? null, noticed(trees.get(c), name));
  const blobs = batch([...new Set([...seen.values()].filter((f) => f[3] !== '160000' && !before.has(keyOf(f))).map((f) => f[2]))]);
  for (const f of seen.values()) { const [c, name, blob, mode] = f; todo(keyOf(f), () => file(name, mode === '160000' ? Buffer.alloc(0) : blobs.get(blob), mode, trees.get(c), `${c.slice(0, 8)} ${name}`)); }
  if (words.length) { fs.writeFileSync(`${memory}.${process.pid}`, [...clean].join('\n')); fs.renameSync(`${memory}.${process.pid}`, memory); }
  what = `${commits.length} commits, ${new Set([...seen.values()].map((f) => `${f[2]} ${f[1]}`)).size} files, ${tags.length} signed or described tags`;
}

for (const f of found) console.error(`FAIL ${f}`);
for (const n of notChecked) console.log(`not checked: ${n}`);
if (found.size) { console.error(`guard: ${found.size} found in ${what}`); process.exit(1); }
console.log(`guard: ${what}, nothing private found`);
