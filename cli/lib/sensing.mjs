// What orc sense does, in a thread of its own so that a step that never ends can be stopped (sense.mjs): plays a game in Node, looks with the
// picture of names (seen.mjs), and says in words what the player has before them.
//
// Two views, and they never mix: what the player could know, and with `all` everything. Whatever comes from the second stands under EVERYTHING,
// or in --json under `everything`.
//
// Better one statement less than a false one: what isn't sure says so in its own sentence. Every statement is there as data, too, and the
// text is made from that. `moment` gives it for one moment, for checks by machine. Its fields stay as they are (cli/CONTRACT.md, "What orc sense says").
import { parentPort, workerData } from 'node:worker_threads';
import { STEPS } from '../web/game.js';
import { Player, readPlay } from '../web/play.js';
import { readWords } from '../web/words.js';
import { asProblem, isGameError, newGame, reader as filesOf } from './project.mjs';
import { inOneLine } from './say.mjs';
import { holesOf } from './leaves.mjs';
import { lightOf, paintOf, standsOut, wouldStandOut } from './light.mjs';
import { held, restsOf } from './held.mjs';
import { Reader, hidden, measures, people, picture, rests, without } from './seen.mjs';

/** So many points of the small picture a thing needs to get a name: 640 of one of 1280 x 720. What is smaller nobody knows by its look. */
export const KNOWN = 40;
/** The last line of every answer, so that nobody takes silence for "all is well". */
export const UNKNOWN = 'Not known from here: colour, surfaces, movement, how bright it is, what a narrower screen than 16:9 leaves out at the sides, whether it looks right. For these: orc see.';
const deg = (r) => r * 180 / Math.PI, wrap = (d) => ((d + 540) % 360) - 180, r1 = (x) => Number(x.toFixed(1)), r3 = (x) => Number(x.toFixed(3));
const heading = (v) => deg(Math.atan2(v[0], -v[2]));
/** An order that could not be done: the reason, and what to do instead. */
export class Undone extends Error { constructor(what, fix) { super(what); this.fix = fix; } }
const PLAIN = /^(hold|wait|tap|until|expect|type|leave)\b/;
/** What the screen shows of `orc_words`, and the line to type into. The place of a button (`tap`) shows nothing, so it is no word on the screen. */
export function screenOf(text) {
  const all = readWords(text);
  return { words: all.filter((w) => !w.hands), field: all.find((w) => w.hands === 'field') ?? null };
}

/** birch_a_far.glb and birch_b.glb are both birch. A name that the game gave (`mesh.called`) stays whole: gate 1 is not gate 2. */
export const plainName = (n) => !n.endsWith('.glb') ? n.replaceAll('_', ' ') : n.replace(/^.*\//, '').replace(/\.glb$/, '').replace(/_(far|near|low|high|lod\d)$/, '').replace(/(_[a-z]|_?\d+)$/, '').replaceAll('_', ' ') || n;
const nameless = (n) => /^(shape|model) \d+$/.test(n) || ['box', 'ball', 'cylinder', 'plane'].includes(n);
const NAMELESS = 'shapes without a name', UNLIT = 'something too dark to make out', TINY = 'something too small to make out', called = (n) => (nameless(n) ? NAMELESS : plainName(n));

/** One game that is played and looked at. `looks`: steps of an earlier call at which it looked, so that this one knows what that one knew. */
export class Session {
  constructor(game, module, play, beat = new Int32Array(1)) {
    this.files = filesOf(game);
    this.g = newGame(module, play);
    this.aside = [0, 0];
    this.reader = new Reader();
    this.g.flush = (s) => this.reader.feed(s);
    this.beat = () => Atomics.add(beat, 0, 1);
    this.seen = new Map();      // what was in sight so far: by its name what says something of itself, and the others by a number
    this.most = new Map();      // of each name, how many were in sight at one look at most
    this.count = 0;
    this.common = new Set();      // the models that something drew which is no secret
    this.lone = new Map();      // for each secret and each model of it, whether nothing else had that model when it was drawn first
    this.shed = new Map();      // of each file that lost a limb, whether that limb stays without a name: settled when one is drawn first
    this.whose = new Map();      // of each file, what those are called who were seen with it: '' for one who says nothing
    this.holes = new Map();      // of each model with a cut-out, where its picture has holes
    this.looked = [];
    this.borne = new Set();      // names of what was seen in a hand
    this.rests = new Map();
    this.grips = new Map();      // what was where by whose joint: held.mjs
    this.looks = new Set(play.looks);
    this.heard = [];
    this.point = [0, 0];
  }
  async settle() { await this.g.settle((f) => this.files.read(f)); }
  /** Where a model's cut-out has holes, or null. A file that isn't there is the game's matter and is told elsewhere. */
  holesOf(name) {
    if (!this.holes.has(name)) this.holes.set(name, this.files.names.has(name) ? holesOf(this.files.read(name)) : null);
    return this.holes.get(name);
  }
  /** Where the joints of a figure's file are at rest, or null. */
  restsOf(name) {
    if (!this.rests.has(name)) this.rests.set(name, this.files.names.has(name) ? restsOf(this.files.read(name)) : null);
    return this.rests.get(name);
  }
  async step(input) {
    await this.settle();
    this.beat();
    this.g.step(input);
    const why = this.g.problem();
    if (why) throw Object.assign(new Undone(`the game says after ${this.g.steps} steps: ${why}`, 'That sentence comes from the game (orc_problem). Mend what it names.'), { ends: true });
    for (const l of this.g.heard.split('\n')) {
      const w = l.split(' ');
      // a sound that is ended in the step in which it began was never heard
      if (w[0] === 'hush') this.heard = this.heard.filter((h) => h.step !== this.g.steps || h.who !== w[1] || h.what !== 'play');
      if (['play', 'hold', 'note'].includes(w[0])) this.heard.push({ step: this.g.steps, what: w[0], who: /(?:^| )who=(\d+)/.exec(l)?.[1], name: w[1], loud: Number(w[2]), at: w.length >= 8 && !w[4].includes('=') ? w.slice(4, 7).map(Number) : null });
    }
    if (this.heard.length > 4000) this.heard.splice(0, 2000);
  }
  /** Plays orders. `watch`: looks every so many steps, so that what was in sight on the way is known. */
  async play(orders, { until = Infinity, watch = 2 * STEPS } = {}) {
    const p = new Player(this.g, { orders });
    p.point = this.point;
    for (let i; this.g.steps < until && (i = p.input());) { await this.step(i); if (watch && (this.g.steps % watch === 0 || this.looks.has(this.g.steps))) await this.look(!this.looks.has(this.g.steps)); }
    this.point = p.point;
    return p.judged.filter((j) => !j.ok);
  }
  async line(text, how) {
    const { orders, wrong } = readPlay(text);
    if (wrong.length) throw new Undone(`${wrong[0].what}: "${text}"`, wrong[0].fix);
    return this.play(orders, how);
  }
  /** What the things say of themselves. `all`: also what the player isn't to know. */
  told(all = false) { const t = this.g.senses(); return all ? t.things : t.things.filter((x) => !x.secret); }
  me() {
    const c = this.g.camera(), t = this.g.senses(), at = t.me ?? c.eye;
    // from the feet to the eyes. A camera that hangs above somebody isn't theirs, and without `me` only the eyes are known.
    const body = t.me ? [at[1], at[1] + Math.max(1, Math.min(2, c.eye[1] - at[1]))] : [c.eye[1] - 1.7, c.eye[1]];
    // `way`: where the picture looks, `on`: where one goes. They differ when what one looks at stands beside the middle (kit.camera_beside).
    const on = heading(c.ahead), up = (a) => deg(Math.asin(Math.max(-1, Math.min(1, a[1]))));
    return { at, eye: c.eye, body, way: wrap(on + this.aside[0]), on, tilt: up(c.ahead) + this.aside[1] };
  }
  /** What a limb is called: by the name that the game gives to whoever was seen with that file, if it is one and the same, and by the file where the game gave them none.
   *  Of a file with which nobody was made out yet, it is somebody's. */
  limbName({ limb, file }) {
    const all = [...this.whose.get(file) ?? []], own = all.length !== 1 || all[0] !== '';
    return `${limbOf(limb)} of ${!own ? plainName(file) : all.length === 1 ? all[0] : 'somebody'}`;
  }
  /** What is before the camera now, as numbers. */
  async look(passing = false) {
    const { g } = this;
    this.beat();
    // glances come back by themselves: the next call plays the same way and has them at the same steps
    if (!passing) this.looked.push(g.steps);
    g.setInspect(true);
    for (let n = 0; ; n++) { this.reader.feed(g.draw(640, 360, 1)); const held = g.lacks(); await this.settle(); if (!held || n > 50) break; }      // a picture that waited for a file is drawn again
    const scene = g.inspect(), actors = (scene?.actors ?? []).filter((a) => a.seen), of = new Map();
    g.setInspect(false);
    for (const it of g.drawStats()?.items ?? []) for (const b of it.buffers) of.set(b, inOneLine(it.name));
    // the drawing's own camera: `orc_camera` gives the one from before it was turned aside
    const plainly = g.camera(), camera = scene?.camera ?? plainly, tilt = (c) => deg(Math.asin(Math.max(-1, Math.min(1, c.ahead[1]))));
    this.aside = [wrap(heading(camera.ahead) - heading(plainly.ahead)), tilt(camera) - tilt(plainly)];
    const told = this.told(true), me = this.me(), nameOf = (b) => of.get(b) ?? 'something';
    // and what came off a figure: a thing of its own
    const figures = people(this.reader, nameOf, [...actors, ...(scene?.limbs ?? []).filter((l) => l.seen)], camera.eye);
    const pic = picture(this.reader, camera, nameOf, { boxes: figures, holesOf: (name) => this.holesOf(name) });
    this.beat();
    // the things that have a body: a shape within their reach, half as high as they are. What lies round such a one is something else, such as grass
    const bodies = new Set(), roomOf = (t) => { const { lo, hi } = t.room ??= measures(this.reader, t, [0, 0, 0]); return [lo, hi].map((c) => c.map((x, i) => x + camera.eye[i])); };
    for (const t of pic.things) if (nameless(t.name)) for (const s of told) if (!bodies.has(s)) { const [lo, hi] = roomOf(t); if (hi[1] - lo[1] >= s.high / 2 && (lo[1] + hi[1]) / 2 <= s.at[1] + s.high && belongs(lo, hi, s, true)) bodies.add(s); }
    const groups = [], owned = [];
    for (const t of pic.things) {
      // the thing that says it is this one: near enough for a shape without a name, and at the very same place for a model of its own
      const plain = nameless(t.name), away = (s) => Math.hypot(t.at[0] - s.at[0], t.at[2] - s.at[2]);
      const box = () => roomOf(t);
      let own = told.filter((s) => (plain ? belongs(...box(), s, bodies.has(s)) : away(s) < 0.4 && t.at[1] > s.at[1] - 0.5 && t.at[1] < s.at[1] + s.high + 0.5)).sort((a, b) => away(a) - away(b));
      // of two that say the same place, such as a key and the cup over it, the one that is as high as this
      if (own.length > 1 && away(own[1]) - away(own[0]) < 0.05) { const [lo, hi] = box(), odd = (s) => Math.abs(hi[1] - lo[1] - s.high); own = own.filter((s) => away(s) - away(own[0]) < 0.05).sort((a, b) => odd(a) - odd(b)); }
      own = own[0];
      // beside somebody who says what they are lies their arm, and that isn't them
      if (t.limb !== undefined && owned.some(([x, , o]) => o === own && x.limb === undefined)) own = undefined;
      // a door's leaf has its origin at the hinge, and its place is its middle: then its box says it, if it is as high. A house round a key isn't the key
      if (!own && !plain && t.limb === undefined) own = told.find((s) => {
        if (away(s) > 3) return false;
        const [lo, hi] = box(), mid = (i) => (lo[i] + hi[i]) / 2;
        return Math.hypot(mid(0) - s.at[0], mid(2) - s.at[2]) < 0.4 && Math.abs(lo[1] - s.at[1]) < 0.5 && hi[1] - lo[1] < s.high * 1.5 + 0.3;
      });
      if (!plain && !own?.secret && t.limb === undefined) this.common.add(t.name);
      owned.push([t, plain, own]);
    }
    // what stands beside a thing without touching it is not a part of it, such as a box on the shelf over a chest
    for (const s of told) {
      const its = owned.filter(([, , own]) => own === s);
      const loose = apart(its.map(([t, plain]) => ({ box: roomOf(t), plain })), s);
      // a model beside a secret keeps quiet: its file's name could tell the secret
      for (const [i, one] of its.entries()) if (loose.has(i) && (one[1] || !s.secret)) one[2] = undefined;
    }
    // only now, for a secret may be drawn before the others of its file
    for (let [t, plain, own] of owned) {
      // A secret is what it looks like: a shape like any other, or a model like the others of its file. Has nothing else that file, its name may tell
      // the secret (mimic_chest.glb), and then it is a shape without a name. That is settled when it is drawn first: a name that changed would tell, too.
      const which = !plain && own?.secret ? `${own.name}\n${t.name}` : null;      // it may have several models, and only one of them like others
      if (which && !this.lone.has(which)) this.lone.set(which, !this.common.has(t.name));
      const lone = !!which && this.lone.get(which);
      if (own?.secret && !lone) own = undefined;
      // What came off somebody is as they are: where the file could tell a secret, it has no name either, and that is settled just as early.
      const off = t.limb !== undefined && !own;
      if (off && !this.shed.has(t.name)) this.shed.set(t.name, [...this.lone].some(([w, yes]) => yes && w.endsWith(`\n${t.name}`)) || (!this.common.has(t.name) && told.some((s) => s.secret)));
      const hush = off && this.shed.get(t.name), limb = off && !hush;
      const name = lone || hush ? 'model' : own ? own.name : plain ? t.name : plainName(t.name);
      let group = own && groups.find((x) => x.own === own);
      if (!group) groups.push(group = { name, own: own ?? null, told: own && !own.secret ? own : null, file: t.name, at: own?.at ?? t.at, parts: [], ks: new Set(), points: 0, box: null, plain: (plain && !own) || lone || hush, unsure: false, files: new Set(), hush, ...(limb && { limb: t.limb }) });
      group.files.add(t.name);
      group.parts.push(...t.parts);
      group.ks.add(t.k);
      group.points += t.points;
      group.unsure ||= t.unsure;
      if (t.box) group.box = group.box ? [Math.min(group.box[0], t.box[0]), Math.min(group.box[1], t.box[1]), Math.max(group.box[2], t.box[2]), Math.max(group.box[3], t.box[3])] : t.box;
    }
    const holds = held(this.reader, pic.things, this.grips, { eye: camera.eye, restsOf: (name) => this.restsOf(name) });
    for (const t of groups) {
      for (const k of t.ks) if (holds.has(k)) t.by ??= groups.find((x) => x.ks.has(holds.get(k)));
      // a model whose origin lies outside of it is where one sees it
      if (!t.own && !t.plain && t.points >= KNOWN) { const { lo, hi } = t.m = measures(this.reader, t, camera.eye); t.at = seat(t.at, lo, hi); }
      Object.assign(t, bearing(me, t.at), { share: t.points / pic.who.length });
    }
    // a small thing counts, too, when the game says that one stands before it
    const counts = (t) => t.points >= KNOWN || (t.points > 0 && !!t.told && (!!t.told.meant || t.told.can.some((c) => c.near)));
    const named = groups.filter((t) => !t.plain), large = named.filter(counts), light = lightOf(this.reader), stands = standsOut(this.reader, pic, light, large, nameOf, (name) => this.holesOf(name), passing), fresh = [], faint = [], dim = [];
    // What is there and large enough may still be too dark, or too like what is behind it. Only what stands out is in sight; of the rest, one may or may not make it out.
    const now = large.filter((t, i) => {
      t.stands = stands[i];
      if (t.stands === null || t.stands === 'seen') return true;
      (t.stands === 'dark' ? dim : faint).push(t);
      return false;
    });
    // whose limb it is, by those who were seen: also what was seen before goes by the name it has now
    for (const t of now) if (t.limb === undefined) for (const f of t.files) this.whose.set(f, (this.whose.get(f) ?? new Set()).add(t.told ? t.name : ''));
    for (const t of groups) if (t.limb !== undefined) t.name = this.limbName(t);
    for (const o of this.seen.values()) if (o.limb !== undefined) {
      const name = this.limbName(o);
      if (name !== o.name) { this.most.set(name, Math.max(this.most.get(name) ?? 0, this.most.get(o.name) ?? 0)); o.name = name; }
    }
    // whether one would see it if it still stood there: what is dark there may hold it, and nobody is told
    const plain = (o, p, place) => o.wide / square(place) > 2 * KNOWN && wouldStandOut(this.reader, pic, light, p, place, o.paint);
    const same = again(this.seen, now.filter((t) => !t.told), this.last, g.steps, (o) => { const { p, d } = openTo(pic, o.at) ?? {}; return p !== undefined && plain(o, p, d); });
    for (const t of now) {
      // a name that the game gave is there once, so what moves is known again
      const key = t.told ? t.name : same.get(t) ?? ++this.count;
      if (!this.seen.has(key)) fresh.push(t);
      this.seen.set(key, { name: t.name, at: t.at, step: g.steps, told: !!t.told, by: t.by?.file, ...(t.limb !== undefined && { limb: t.limb, file: t.file }), ...(t.told || t.stands !== 'seen' ? null : { paint: paintOf(this.reader, pic, t), wide: t.points * square(t.at.map((x, i) => x - camera.eye[i])) }) });
    }
    for (const [name, all] of Map.groupBy(now, (t) => t.name)) this.most.set(name, Math.max(this.most.get(name) ?? 0, all.length));
    // what somebody holds now lies no longer where it was
    const carried = now.filter((t) => t.by && !t.told);
    for (const t of carried) this.borne.add(t.name);
    for (const [key, o] of this.seen) if (!o.told && o.step !== g.steps && this.borne.has(o.name) && moved(o, carried.filter((t) => t.name === o.name), g.steps, pic, named, (p, place) => plain(o, p, place))) this.seen.delete(key);
    this.last = g.steps;
    // What can't be read. It may stand behind a wall, so the player gets no names of it.
    const drawn = new Set([...actors, ...(scene?.limbs ?? [])].map((a) => a.file)), passed = [...this.reader.passed].map(([b, how]) => ({ name: nameOf(b), glass: how === 'glass' })).filter((x) => !drawn.has(x.name));
    return this.view = { nameOf, faint, dim, pic, exact: !!scene?.camera, groups, now, small: named.filter((t) => t.points && !counts(t)), me, camera, ...screenOf(g.words()), step: g.steps, fresh, figures: figures.filter((f) => !f.draw.body).length, passed, look: scene?.look, lamps: scene?.lamps ?? [], air: scene ? Math.max(scene.flags.haze, scene.flags.mist) : 0 };
  }
  /** The whole game as it is now, to try something and take it back. */
  keep() {
    const { g } = this, { begun, holding, heard, wanted, steps, talks } = g;
    return { talk: talks && { said: [...talks.said], rests: new Map(talks.rests), asked: new Set(talks.asked) }, bytes: new Uint8Array(g.i.e.memory.buffer).slice(), g: { begun: { ...begun }, holding, heard, wanted, steps }, i: { room: g.i.room, out: g.i.out }, open: talks && new Map([...talks.open].map(([k, o]) => [k, { ...o }])), heard: [...this.heard], point: this.point, missing: this.files.missing.length };
  }
  /** `tell`: a file that was asked for since then and isn't there stays known. Else it is told when the game really asks for it: it asks again. */
  back(k, tell = false) {
    const m = new Uint8Array(this.g.i.e.memory.buffer);
    m.set(k.bytes);
    m.fill(0, k.bytes.length);      // memory that has grown since stays, and is as new
    Object.assign(this.g, k.g, { begun: { ...k.g.begun } });
    Object.assign(this.g.i, k.i);
    if (k.open) this.g.talks.open = new Map([...k.open].map(([line, o]) => [line, { ...o }]));
    if (k.talk) Object.assign(this.g.talks, { said: [...k.talk.said], rests: new Map(k.talk.rests), asked: new Set(k.talk.asked) });
    this.heard = [...k.heard];
    this.point = k.point;
    if (!tell) this.files.missing.length = Math.min(this.files.missing.length, k.missing);
  }
}

/** Where a place is for who stands there: metres, degrees to the right, metres up. */
const bearing = (me, at) => { const d = at.map((x, i) => x - me.at[i]); return { far: Math.hypot(d[0], d[2]), turn: wrap(heading(d) - me.way), up: d[1] }; };
const placed = ({ far, turn, up }) => ({ far: r1(far), turn: Math.round(turn), up: r1(up) });
const where = (g) => `${r1(g.far)} m, ${Math.abs(g.turn) < 3 ? 'straight ahead' : Math.abs(g.turn) > 150 ? 'behind you' : `${Math.round(Math.abs(g.turn))} ${g.turn > 0 ? 'right' : 'left'}`}${g.up > 2.5 ? `, ${r1(g.up)} m up` : g.up < -2 ? `, ${r1(-g.up)} m down` : ''}`;
const percent = (x) => (x < 0.001 ? 'tiny' : x < 0.01 ? `${(x * 100).toFixed(1)} %` : `${Math.round(x * 100)} %`);
/** How far a thing is out of a body's reach: over the floor, and up or down as much as is missing between feet and eyes, foot and top. */
const away = (me, t) => Math.hypot(t.at[0] - me.at[0], t.at[2] - me.at[2], Math.max(0, t.at[1] - me.body[1], me.body[0] - t.at[1] - t.high));
/** Whether a verb is in reach by measure. `near` is the game's own word, and says more: also that one looks at it, with nothing in between and no menu open. */
const reaches = (me, t, can) => away(me, t) <= can.reach;
const UNMEANT = 'in reach, but not looked at, something is in between, or a menu is open';
/** Where a model is: at its origin, or in the middle of its foot when that lies outside of it, as with a wall built round the middle of a yard. */
export function seat(at, lo, hi) {
  return Math.hypot(...[0, 2].map((i) => Math.max(lo[i] - at[i], at[i] - hi[i], 0))) > 0.5 ? [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2] : at;
}
/** Whether a shape without a name, from its lowest to its highest corner, is part of a thing that says it stands here: it lies about the thing's place, or
 *  round it and isn't much larger. A wall beside a door isn't the door. */
export function belongs(lo, hi, s, body = false) {
  const r = Math.max(0.6, 0.35 * s.high + 0.3), mid = (lo[1] + hi[1]) / 2, flat = (test) => test(0) && test(2);
  if (mid < s.at[1] - 0.5 || mid > s.at[1] + s.high + 0.5 || hi[1] - lo[1] > s.high * 1.5 + 0.6) return false;
  // moss and grass at its foot
  if (hi[1] - lo[1] < 0.3 * s.high && hi[1] < s.at[1] + 0.3 * s.high && Math.max(hi[0] - lo[0], hi[2] - lo[2]) > 0.5) return false;
  // what begins higher up on it may reach a little farther out, such as the open lid of a chest
  const out = lo[1] > s.at[1] + 0.3 * s.high && lo[1] < s.at[1] + s.high ? Math.max(0.85, r) : r;
  return flat((i) => lo[i] >= s.at[i] - out && hi[i] <= s.at[i] + out) || !body && flat((i) => lo[i] <= s.at[i] && hi[i] >= s.at[i] && hi[i] - lo[i] <= 3 * r);
}
/** Where somebody stands whose view goes round them, from three looks { eye, way } while they stand still and turn: the middle of the circle that the eye goes
 *  on. { at, back, side }: the eye is so far behind them and so far to their right. Null when it doesn't turn, when the eye is at the middle itself, or when
 *  it is no circle, such as with a wall at its back. */
export function middleOf([a, b, c]) {
  if (directions([a, b, c]) < 3) return null;      // a view that got to its stop: the third look would only repeat one of the others
  const ways = (w) => { const r = w * Math.PI / 180; return { on: [Math.sin(r), -Math.cos(r)], right: [Math.cos(r), Math.sin(r)] }; }, A = ways(a.way), B = ways(b.way);
  const p = [0, 1].map((i) => A.on[i] - B.on[i]), q = [0, 1].map((i) => B.right[i] - A.right[i]), d = [b.eye[0] - a.eye[0], b.eye[2] - a.eye[2]], by = p[0] * q[1] - p[1] * q[0];
  if (Math.abs(by) < 0.02) return null;
  const back = (d[0] * q[1] - d[1] * q[0]) / by, side = (p[0] * d[1] - p[1] * d[0]) / by, from = ({ eye, way }) => standing(eye, way, { back, side }), at = from(a), other = from(c);
  return back > -0.05 && Math.hypot(back, side) > 0.3 && Math.hypot(at[0] - other[0], at[2] - other[2]) < 0.03 + 0.005 * back ? { at, back, side } : null;
}
/** In how many directions these looks really go: a view that got to its stop looks the same way again, and that tells nothing new. */
const directions = (looks) => looks.reduce((l, { way }) => (l.some((w) => Math.abs(wrap(w - way)) < 5) ? l : [...l, way]), []).length;
/** The same where walls push the camera nearer, each time by another length: it still looks past who plays in the same way, so its lines of sight, turned by one
 *  angle that nobody knows, cross where they stand. Looks in at least six directions must agree within 1.5 cm: where it's true they meet within a few millimetres, and what only chance brings together lies 2 to 4 cm apart. Null when they don't. */
export function crossing(looks, share = 0.75) {
  const CLOSE = 0.015;
  const lines = (by) => looks.map(({ eye, way }) => { const r = (way + by) * Math.PI / 180; return { way, x: eye[0], z: eye[2], on: [Math.sin(r), -Math.cos(r)], n: [Math.cos(r), Math.sin(r)] }; });
  const fit = (l) => { let a = 0, b = 0, c = 0, p = 0, q = 0; for (const { x, z, n } of l) { const d = n[0] * x + n[1] * z; a += n[0] * n[0]; b += n[0] * n[1]; c += n[1] * n[1]; p += n[0] * d; q += n[1] * d; } const by = a * c - b * b; return by > 0.05 ? [(p * c - q * b) / by, (a * q - b * p) / by] : null; };
  const off = ({ x, z, n }, at) => Math.abs(n[0] * (at[0] - x) + n[1] * (at[1] - z)), ahead = ({ x, z, on }, at) => on[0] * (at[0] - x) + on[1] * (at[1] - z) > -0.05;
  const better = (a, b) => (!b || a.many > b.many || a.many === b.many && a.worst < b.worst ? a : b);
  const apart = (a, b) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
  /** Where the lines meet when they are turned by `by`: the best answer for each place, the strongest first. That angle may still be wrong by `loose` degrees, and the
   *  farther the camera the more a line is beside it then. */
  const ask = (by, loose) => {
    const all = lines(by), least = (l, at) => Math.hypot(at[0] - l.x, at[1] - l.z) * loose * Math.PI / 180, found = [];
    for (let i = 0; i < all.length; i++) for (let k = i + 1; k < all.length; k++) {
      let at = fit([all[i], all[k]]);
      let mine = at && all.filter((l) => off(l, at) < 0.08 + 2 * least(l, at) && ahead(l, at));
      if (!mine || directions(mine) < 6 || !(at = fit(mine))) continue;
      mine = all.filter((l) => off(l, at) < CLOSE + least(l, at) && ahead(l, at));
      const many = directions(mine);
      if (many >= 6) found.push({ at, by, many, worst: Math.max(...mine.map((l) => off(l, at))), far: Math.max(...mine.map((l) => Math.hypot(at[0] - l.x, at[1] - l.z))) });
    }
    return found.sort(stronger).reduce((l, one) => (l.some((o) => apart(o, one) < 0.1) ? l : [...l, one]), []);
  };
  const stronger = (a, b) => b.many - a.many || a.worst - b.worst;
  // roughly first. What is only the slope beside a stronger answer, one degree on and nearly at the same place, leads to the same one
  const rough = [], fits = [];
  for (let by = -30; by <= 30; by++) rough.push(...ask(by, 0.6));
  rough.sort(stronger);
  const tops = rough.filter((one, n) => !rough.slice(0, n).some((o) => Math.abs(o.by - one.by) < 1.5 && apart(o, one) < 0.1 + o.far * 0.03));
  let best = null;
  for (let one of tops) {
    // finer and finer, and always the one at this place. Only the last time CLOSE is CLOSE. As a rule it gets no more looks by that, so who has too few to contradict is left out: a shortcut and no proof, for another angle may bring other looks together
    if (best && one.many <= best.many * share) break;
    for (const [fine, loose] of [[0.2, 0.15], [0.04, 0.03], [0.01, 0]]) {
      const mid = one, near = [];
      for (let k = -4; k <= 4; k++) for (const o of ask(mid.by + k * fine, loose)) { if (!loose) fits.push(o); if (apart(o, mid) < 0.1 + mid.far * 0.03) near.push(o); }
      if (!(one = near.sort(stronger)[0])) break;
    }
    if (one) best = better(one, best);
  }
  // the other kind of camera: pushed nearer it stays as far to the side as before. Then all lines pass who plays at the same distance
  const plain = lines(0), beside = (l, { at, by }) => Math.abs(l.n[0] * (at[0] - l.x) + l.n[1] * (at[1] - l.z) - by);
  const round = (l) => {
    // least squares for the place and that distance: three equations
    const m = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    for (const { x, z, n } of l) { const v = [n[0], n[1], -1], d = n[0] * x + n[1] * z; for (let i = 0; i < 3; i++) { for (let k = 0; k < 3; k++) m[i][k] += v[i] * v[k]; m[i][3] += v[i] * d; } }
    const det = (a, b, c) => m[0][a] * (m[1][b] * m[2][c] - m[1][c] * m[2][b]) - m[0][b] * (m[1][a] * m[2][c] - m[1][c] * m[2][a]) + m[0][c] * (m[1][a] * m[2][b] - m[1][b] * m[2][a]), all = det(0, 1, 2);
    return Math.abs(all) < 0.01 ? null : { at: [det(3, 1, 2) / all, det(0, 3, 2) / all], by: det(0, 1, 3) / all };
  };
  let other = null;
  for (let i = 0; i < plain.length; i++) for (let j = i + 1; j < plain.length; j++) for (let k = j + 1; k < plain.length; k++) {
    let one = round([plain[i], plain[j], plain[k]]);
    let mine = one && plain.filter((l) => beside(l, one) < 0.08 && ahead(l, one.at));
    if (!mine || directions(mine) < 6 || !(one = round(mine))) continue;
    mine = plain.filter((l) => beside(l, one) < CLOSE && ahead(l, one.at));
    const many = directions(mine);
    if (many >= 6) { const fit = { at: one.at, many, worst: Math.max(...mine.map((l) => beside(l, one))) }; fits.push(fit); other = better(fit, other); }
  }
  best = other && (!best || other.many > best.many) ? other : best;
  // another answer that says another place and has nearly as many looks on its side: then nobody knows, for the wrong one may be ahead by one. In a real game beside
  // walls the true one had 10 to 12 of 15, and what chance brought together 6 to 8
  if (!best || fits.some(({ at, many }) => many > best.many * share && Math.hypot(best.at[0] - at[0], best.at[1] - at[1]) > 0.2)) return null;
  const { eye, way } = looks[0], r = way * Math.PI / 180, x = best.at[0] - eye[0], z = best.at[1] - eye[2];
  return { at: [best.at[0], eye[1], best.at[1]], back: x * Math.sin(r) - z * Math.cos(r), side: -(x * Math.cos(r) + z * Math.sin(r)) };
}
function standing(eye, way, { back, side }) {
  const r = way * Math.PI / 180;
  return [eye[0] + back * Math.sin(r) - side * Math.cos(r), eye[1], eye[2] - back * Math.cos(r) - side * Math.sin(r)];
}
/** Which of these parts, { box: [lowest, highest corner], plain: without a name }, have nothing to do with the thing: no chain of parts that touch leads to its
 *  body. That is what begins in the lower half of its height: a model of its own, or a shape at its very place. So what hangs over it is never its body,
 *  and a thing of which no body is drawn keeps them all. */
const TOUCH = 0.1;
export function apart(parts, s) {
  const left = new Set(parts.keys()), here = ([lo, hi]) => [0, 2].every((i) => lo[i] <= s.at[i] + 0.05 && hi[i] >= s.at[i] - 0.05);
  const touch = ([a, A], [b, B]) => [0, 1, 2].every((i) => a[i] <= B[i] + TOUCH && b[i] <= A[i] + TOUCH);
  const low = ([lo, hi]) => lo[1] <= s.at[1] + Math.max(0.1, s.high / 2) && hi[1] >= s.at[1] - TOUCH, next = [...left].filter((i) => low(parts[i].box) && (!parts[i].plain || here(parts[i].box)));
  if (!next.length) return new Set();
  for (const i of next) left.delete(i);
  for (const i of next) for (const k of left) if (touch(parts[i].box, parts[k].box)) { left.delete(k); next.push(k); }
  return left;
}
const square = (v) => v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
/** Whether the place `o` in `seen` is an old one of something that was seen in a hand. `its`: what has its name and is in a hand now. Either one of them was in the same one's hand
 *  then, no farther off than they can have gone; or one sees that nothing of its name is there any more. What is out of view or behind something stays, and so does what one couldn't make out there
 *  (`clear`: whether one could), for else its going would be told in the dark. */
export function moved(o, its, step, pic, named, clear) {
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  if (o.by && its.some((t) => t.by.file === o.by && flat(o.at, t.at) < 0.8 + 8 * (step - o.step) / STEPS)) return true;
  if (named.some((x) => !x.by && x.name === o.name && flat(x.at, o.at) < 0.8)) return false;
  const { p, d } = openTo(pic, o.at) ?? {};
  return p !== undefined && clear(p, d);
}
/** The point of the picture where this place is seen with nothing before it, and the way there from the eye: { p, d }. Else null. */
function openTo(pic, at) {
  const { v } = pic, d = at.map((x, i) => x + (i === 1 ? 0.05 : 0) - pic.camera.eye[i]), [x, y, z] = [v.right, v.up, v.ahead].map((a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2]);
  const i = Math.floor(v.wide / 2 + x / z * v.fx), j = Math.floor(v.high / 2 - y / z * v.fx), p = j * v.wide + i;
  return z > 0.1 && i >= 0 && j >= 0 && i < v.wide && j < v.high && pic.near[p] < 1 / Math.max(0.05, z - 0.1) ? { p, d } : null;
}
/** Which of what was seen each of these is, for those that say nothing of themselves: a Map from the thing to its key in `seen`; what isn't in it is new. What stands
 *  where it stood is the same. What has moved is the nearest of its name that was in sight at the look before, no farther off than it can have gone, and whose place
 *  is in plain view now, without it: behind a wall or in the dark it may stand there still. Each was only one of them, so two that are in sight together stay two, however close.
 *  And where one of its name was seen within a step of here that isn't in sight, nobody can say that it is another one: they were never seen together. */
export function again(seen, now, last, step, sees) {
  const out = new Map(), used = new Set(), names = Map.groupBy(now, (t) => t.name), olds = Map.groupBy([...seen].filter(([, o]) => !o.told && names.has(o.name)), ([, o]) => o.name), far = 0.8 + 4 * (step - last) / STEPS;
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  // asked once for each place, for in a crowd many are near it
  const asked = new Map(), empty = (o) => { if (!asked.has(o)) asked.set(o, sees(o)); return asked.get(o); };
  for (const [name, all] of names) {
    const old = olds.get(name) ?? [];
    const pair = (fits) => {
      const pairs = [];
      for (const t of all) if (!out.has(t)) for (const [key, o] of old) if (!used.has(key)) { const d = flat(o.at, t.at); if (fits(o, t, d)) pairs.push([d, t, key]); }
      for (const [, t, key] of pairs.sort((a, b) => a[0] - b[0])) if (!out.has(t) && !used.has(key)) { out.set(t, key); used.add(key); }
    };
    pair((o, t, d) => d < SAME && Math.abs(o.at[1] - t.at[1]) < SAME);
    pair((o, t, d) => o.step === last && d <= far && empty(o));
    pair((_o, _t, d) => d < 0.8);
  }
  return out;
}
/** So near, in metres, a thing stands where it stood. */
const SAME = 0.05;
const NINTHS = [['top left', 'top', 'top right'], ['left', 'middle', 'right'], ['bottom left', 'bottom', 'bottom right']];
const ANCHOR = { tl: [0, 0], t: [0.5, 0], tr: [1, 0], l: [0, 0.5], c: [0.5, 0.5], r: [1, 0.5], bl: [0, 1], b: [0.5, 1], br: [1, 1] };
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** In which ninth of the picture the middle of a text lies. Its corner only says from where it is measured. Letters are 0.55 of their size wide, about. */
export function lies(w, wide = 1600 / 9) {
  const [ax, ay] = ANCHOR[w.corner], long = w.size * 0.55 * [...w.says.trim()].length;
  const x = ax === 1 ? wide - w.x - long / 2 : ax ? wide / 2 + w.x : w.x + long / 2, y = ay === 1 ? 100 - w.y - w.size / 2 : ay ? 50 + w.y : w.y + w.size / 2;
  const ninth = (v) => Math.max(0, Math.min(2, Math.floor(v * 3)));
  return NINTHS[ninth(y / 100)][ninth(x / wide)];
}
/** The boxes of the words that hide what is behind them, in points of the picture of names. */
const panels = (words, pic) => words.filter((w) => w.w && w.h && w.colour && parseInt(w.colour.slice(7, 9) || 'ff', 16) > 100 && w.w * w.h > 60).map((w) => {
  const u = pic.high / 100, [ax, ay] = ANCHOR[w.corner];
  const x = ax === 1 ? pic.wide - (w.x + w.w) * u : ax ? pic.wide / 2 + (w.x - w.w / 2) * u : w.x * u, y = ay === 1 ? pic.high - (w.y + w.h) * u : ay ? pic.high / 2 + (w.y - w.h / 2) * u : w.y * u;
  return [x, y, x + w.w * u, y + w.h * u];
});
/** What a thing of the picture is called for the player: a secret has no name, and what is too dark or too small to be known by its look has none either. `all`: for --all, which names what is small. */
export function calledHere(s, k, all = false) { const g = s.view.groups.find((x) => x.ks.has(k)); return !g ? NAMELESS : s.view.dim.includes(g) ? UNLIT : !all && s.view.small.includes(g) ? TINY : (g.own && !g.told) || g.hush ? NAMELESS : g.told || g.limb !== undefined ? g.name : called(g.file); }
/** What hides something, by those names: [name, points], most first. */
const hiders = (s, h, all) => { const by = new Map(); for (const [k, n] of h.by) { const name = calledHere(s, k, all); by.set(name, (by.get(name) ?? 0) + n); } return [...by].sort((a, b) => b[1] - a[1]); };
/** How far its lowest corner is over what lies below it, `but` for these things. */
function foot(s, g, but = null, all = false) {
  const { pic } = s.view, m = g.m ??= measures(s.reader, g, pic.camera.eye), under = () => [rests(s.reader, pic, g, pic.things.filter((t) => !g.ks.has(t.k) && !but?.has(t.k)))];
  // what stands before or below something is called as it is by itself, and so no secret is told by the way
  const low = but ? under() : g.low ??= under();
  return { m, gap: low[0]?.gap ?? null, k: low[0]?.k ?? null, low: low[0] ? calledHere(s, low[0].k, all) : null, sure: !g.unsure && !low[0]?.unsure };
}
/** What one can do with a thing, as data and in words. */
const verbs = (s, t, me) => t.can.map((c) => ({ verb: c.verb, action: s.g.about.actions[c.action].name, reach: c.reach, inReach: reaches(me, t, c), ...(c.near !== undefined && { near: c.near }), ...(c.lacks && { lacks: c.lacks }) }));
const doable = (all) => all.map((c) => `${c.verb}: ${c.lacks ? `needs ${c.lacks}` : `${c.action}, ${c.near ?? c.inReach ? 'in reach' : c.inReach ? UNMEANT : `from ${r1(c.reach)} m`}`}`);

/** What came off a figure, by the joint it hung on: shoulder.R is an arm. Another joint by its own word, such as a tail, and where that is none, a part. */
const LIMBS = { head: ['head', 'neck', 'skull'], hand: ['hand', 'wrist', 'palm'], foot: ['foot', 'ankle', 'toe', 'toes'], arm: ['arm', 'upperarm', 'lowerarm', 'forearm', 'shoulder', 'clavicle', 'collarbone', 'elbow'], leg: ['leg', 'upleg', 'upperleg', 'lowerleg', 'thigh', 'hip', 'knee', 'shin', 'calf'] };
const SAYS_NOTHING = ['left', 'right', 'upper', 'lower', 'bone', 'joint', 'def', 'org', 'mch', 'rig', 'bip', 'root', 'node'];
export function limbOf(joint) {
  const words = joint.replace(/^.*[:|]/, '').replace(/([a-z])([A-Z])|([A-Z])([A-Z][a-z])/g, '$1$3 $2$4').toLowerCase().split(/[^a-z]+/), known = Object.keys(LIMBS).find((l) => words.some((w) => LIMBS[l].includes(w)));
  if (known) return known;
  const own = words.filter((w) => w.length > 2 && !SAYS_NOTHING.includes(w));
  return own.length === 1 ? own[0] : 'part';
}
/** What a limb lies on: { lies }, or nothing where that isn't plain, as while it falls. `but`: what can't be made out, for of that nothing is said here either. */
function liesOn(s, g, but) {
  const { gap, low, k, sure } = foot(s, g, but);
  if (!sure || gap === null || gap > 0.15) return {};
  if (low !== NAMELESS) return { lies: `on ${low}` };
  // a shape without a name is the ground when it is broad
  const on = s.view.groups.find((x) => x.ks.has(k)), { lo, hi } = on ? measures(s.reader, on, s.view.camera.eye) : { lo: [0, 0, 0], hi: [0, 0, 0] };
  return { lies: hi[0] - lo[0] > 3 && hi[2] - lo[2] > 3 ? 'on the ground' : 'on something' };
}
/** What stands before a thing that is in sight or would be, in this picture: { hidden, behind, sure }, or null when that is too little to speak of. */
function behind(s, g, pic) {
  const h = hidden(s.reader, pic, g);
  if (!(h.share > 0.25 && h.whole > 20)) return { h, hidden: 0, behind: [], sure: true };
  return { h, hidden: r3(h.share), behind: hiders(s, h).filter(([, n]) => n > h.whole * 0.05).map(([n]) => n).slice(0, 2), sure: !h.unsure && !g.unsure && !hiders(s, h).some(([n]) => n === NAMELESS) };
}

/** Under this a white wall is nearly black. */
const DARK = 0.03;
/** What to say when hardly any light comes from sun and sky: a sentence, or null. `look` and `lamps` come from orc_inspect, `things` have name, at and high.
 *  It goes by the light that the game set. Shadows it doesn't know, so it never says that something is bright enough. */
export function darkness(look, lamps, things) {
  // a painted sky brings light of its own, which nothing says here
  if (!look || look.painted) return null;
  const light = (hex) => [0.2126, 0.7152, 0.0722].reduce((sum, part, i) => { const c = parseInt(hex.slice(i * 2, i * 2 + 2), 16) / 255; return sum + part * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); }, 0);
  // as `day` in kit/plain/plain.blood and `Day.put` in packages/sun/sun.blood
  const shade = Math.max(0, Math.min(1, look.shade)), share = shade * (0.42 + 0.58 * shade * shade), sun = look.sun[1] > 0 ? 1.25 * light(look.sunColor) * (1 - share) : 0;
  if (!(look.exposure * Math.max(sun, (0.4 * light(look.sky) + 0.6) * share) < DARK)) return null;
  const lit = (t) => lamps.some((l) => l.selected && Math.hypot(t.at[0] - l.at[0], Math.max(0, t.at[1] - l.at[1], l.at[1] - t.at[1] - t.high), t.at[2] - l.at[2]) < l.reach);
  const dark = [...new Set(things.filter((t) => !lit(t)).map((t) => t.name))];
  if (!dark.length) return null;
  return `whether one can see it: hardly any light comes from sun or sky, and no lamp reaches ${dark.slice(0, 6).join(', ')}${dark.length > 6 ? ` and ${dark.length - 6} more` : ''}`;
}

/** What the player has before them after the last look: every statement as data. The text says the same (`inWords`). */
export function gather(s, near) {
  const v = s.view, { now, me } = v, over = panels(v.words, v.pic), by = new Map(), known = s.reader.known;
  // Where something was seen before, nobody is told that the dark holds something, or something tiny: it would say that it still stands there.
  // `before` has only the nearest of each name, so every place that is remembered is asked.
  const old = [...s.seen.values()].filter((o) => o.step !== v.step), unknown = (g) => !old.some((b) => b.name === g.name && Math.hypot(b.at[0] - g.at[0], b.at[2] - g.at[2]) < 1.5);
  // So the answer is made from a picture without them: they hide nothing and take nothing away from what is behind them. And no share tells of anything that is too dark or too small.
  const unlit = [...v.dim, ...v.small], ksOf = (all) => new Set(all.flatMap((g) => [...g.ks])), quiet = ksOf(unlit.filter((g) => !unknown(g))), [lit, who] = without(s.reader, v.pic, ksOf(unlit), quiet), pic = { ...v.pic, who };
  // whole points, divided only once: added up bit by bit, half a percent would come out now above and now below
  const points = new Map(), many = (all) => all.reduce((n, g) => n + [...g.ks].reduce((m, k) => m + (points.get(k) ?? 0), 0), 0), shareOf = (...all) => many(all) / lit.length, percents = (all) => Math.round(many(all) * 100 / lit.length) / 100;
  for (const k of lit) points.set(k, (points.get(k) ?? 0) + 1);
  // a door that says what it is, and a mere picture of one called door.glb, are two
  for (const g of now) { const key = `${g.told ? 1 : 0}${g.name}`; by.set(key, [...by.get(key) ?? [], g]); }
  const rows = [...by].map(([key, all]) => { const name = key.slice(1); all.sort((a, b) => a.far - b.far); return { name, all, first: all[0] }; });
  // what one can do something with first, then by nearness
  rows.sort((a, b) => !!b.first.told - !!a.first.told || a.first.far - b.first.far);
  const inSight = rows.map(({ name, all, first }) => {
    const b = behind(s, first, pic), t = first.told, box = b.h.box;
    // its own points under any of the panels
    let under = 0;
    if (box && over.length) for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) if (first.ks.has(pic.who[y * pic.wide + x]) && over.some(([x0, y0, x1, y1]) => x + 0.5 >= x0 && x + 0.5 < x1 && y + 0.5 >= y0 && y + 0.5 < y1)) under += 1;
    const covered = under / Math.max(1, b.h.seen);
    const more = v.faint.some((g) => g.name === name && !g.told === !t);
    // whom one doesn't see isn't named
    const on = [...Map.groupBy(all.filter((g) => g.by && now.includes(g.by)), (g) => calledHere(s, [...g.by.ks][0]))].filter(([who]) => who !== NAMELESS).map(([who, its]) => ({ name: who, many: its.length }));
    return {
      name, many: all.length, manySure: !more, at: first.at.map(r1), ...placed(first), share: Number(shareOf(...all).toFixed(4)), shareSure: !all.some((g) => g.unsure) && !more,
      ...(on.length && { on }), ...(first.limb !== undefined && liesOn(s, first, ksOf(unlit))),
      hidden: b.hidden, behind: b.behind, hiddenSure: b.sure,
      runsOut: !!box && (box[0] === 0 || box[2] === pic.wide - 1 || box[1] === 0 || box[3] === pic.high - 1), underPanel: covered > 0.3 ? r3(Math.min(1, covered)) : 0,
      ...(t && { state: t.state, can: verbs(s, t, me), ...(t.meant && { meant: true }) }),
    };
  });
  const plain = v.groups.filter((g) => g.plain && shareOf(g)), kinds = [...Map.groupBy(plain, (g) => g.name)].map(([name, all]) => ({ name, share: percents(all) }));
  const odd = [];
  // who is held has nothing under it, and that is as it should be
  for (const g of now.filter((x) => x.far < near && !x.by).sort((a, b) => a.far - b.far).slice(0, 80)) {
    let { gap, low, sure } = foot(s, g);
    // what one doesn't know to be there is no measure for how far it hangs; if it stands on that, nothing is said
    if (gap > 0.3 && quiet.size) ({ gap, low, sure } = foot(s, g, quiet));
    // what came off a figure falls, and that is as it should be
    if (gap > 0.3 && g.limb === undefined) odd.push({ what: 'nothing under it', name: g.name, ...placed(g), gap: r1(gap), over: low, sure });
    if (g.far < 1.5 && shareOf(g) > 0.3) odd.push({ what: 'before the eyes', name: g.name, ...placed(g), share: r3(shareOf(g)), sure: !g.unsure });
  }
  const last = new Map();
  for (const o of s.seen.values()) {
    // what may be made out is told under "not sure", and only there
    if (o.step === v.step || [...now, ...v.faint].some((g) => g.name === o.name && Math.hypot(g.at[0] - o.at[0], g.at[2] - o.at[2]) < 1.5)) continue;
    const g = { name: o.name, at: o.at, told: o.told, ...bearing(me, o.at) };
    if ((g.told || !(by.has(`0${o.name}`) || by.has(`1${o.name}`))) && !(last.get(o.name)?.far <= g.far)) last.set(o.name, g);
  }
  const before = [...last.values()].sort((a, b) => !!b.told - !!a.told || a.far - b.far).map((o) => {
    // Hidden by leaves alone it may well be in sight. Only of what is known already: anything else would tell what stands behind them.
    // And whether it still stands there in the dark nobody can see, so nothing is said of that either.
    const g = v.groups.find((x) => x.name === o.name && Math.hypot(x.at[0] - o.at[0], x.at[2] - o.at[2]) < 1.5 && !v.dim.includes(x));
    // where a little of it shows, nothing stands before it, and the picture without it has there what is behind it
    const h = g && hidden(s.reader, { ...pic, who: v.pic.who.map((k, p) => (g.ks.has(k) ? k : pic.who[p])) }, g);
    return { name: o.name, at: o.at.map(r1), ...placed(o), perhaps: !!h && h.whole >= KNOWN && h.unsure };
  });
  const inDark = v.dim.filter(unknown).sort((a, b) => a.far - b.far);
  // There may be more of each name. What is too dark has no name here, so that goes for every row, and no row gives it away.
  if (inDark.length) for (const t of inSight) t.manySure = t.shareSure = false;
  const lately = new Map();
  for (const h of s.heard) if (h.step > v.step - STEPS && h.loud > 0.02) lately.set(h.name, { name: h.name, ...(h.at && { at: h.at.map(r1), ...placed(bearing(me, h.at)) }) });
  const notSure = [];
  if (!known) notSure.push('everything that is to be seen: this game draws in a way of its own, and only what engine/plain draws can be read');
  if (v.air > 0) notSure.push('whether haze or mist hides what is far away');
  // for what could not be worked out by its points
  const dark = darkness(v.look, v.lamps, now.filter((g) => g.stands === null).map((g) => ({ name: g.name, at: g.at, high: g.told?.high ?? 1 })));
  if (dark) notSure.push(dark);
  // Of each name the nearest. First all those of which none is in sight, for they are told nowhere else; of the others six at most.
  const faint = [...new Map([...v.faint].sort((a, b) => b.far - a.far).map((g) => [g.name, g])).values()].sort((a, b) => a.far - b.far), seenToo = new Set(inSight.map((t) => t.name)), alone = faint.filter((g) => !seenToo.has(g.name)), too = faint.filter((g) => seenToo.has(g.name)), rest = too.slice(Math.max(0, 6 - alone.length));
  if (faint.length) notSure.push(`whether one can make out ${[...alone, ...too].slice(0, faint.length - rest.length).map((g) => `${g.name} (${where(placed(g))})`).join(', ')}${rest.length ? ` and more ${rest.slice(0, 6).map((g) => g.name).join(', ')}${rest.length > 6 ? ` and ${rest.length - 6} others` : ''}` : ''}: little of it stands out from what is behind it`);
  if (v.figures) notSure.push(`the outline of ${v.figures === 1 ? 'the figure' : `the ${v.figures} figures`}: each counts as a slim box`);
  const glass = v.passed.filter((x) => x.glass).length, own = v.passed.length - glass;
  if (!v.exact) notSure.push('directions, should the picture look past the middle: this game has no orc_inspect');
  if (inDark.length && (glass || s.reader.laid.size)) notSure.push(`whether what is called too dark here shows before or through ${[glass && 'glass', ...s.reader.laid].filter(Boolean).join(', ')}`);
  if (glass || own || s.reader.laid.size) notSure.push(`what isn't in this text at all: ${[glass && 'glass', ...s.reader.laid, own && `a crowd or something else with a painter of its own (${own})`].filter(Boolean).join(', ')}`);
  return {
    game: inOneLine(s.g.about.name), step: v.step, seconds: r1(v.step / STEPS), state: s.g.numbers().state, you: { at: me.at.map(r1), looking: (Math.round(me.way) + 360) % 360, tilt: Math.round(me.tilt) },
    screen: v.words.filter((w) => w.says?.trim()).map((w) => ({ says: inOneLine(w.says.trim()), where: lies(w) })),
    ...(v.field && { typing: { who: v.field.who, hint: inOneLine(v.field.says.trim()) } }),
    known, inSight, dim: inDark.map((g) => ({ at: g.at.map(r1), ...placed(g) })), small: v.small.filter((g) => g.points >= 4 && unknown(g)).length, shapes: { share: percents(plain), kinds: kinds.sort((a, b) => b.share - a.share || (a.name < b.name ? -1 : 1)) },
    odd, before, heard: [...lately.values()], keys: s.g.about.actions.map((a) => a.name), mouse: s.g.about.mouse, notSure, unknown: UNKNOWN,
  };
}
/** Looks, and gives every statement about this moment as data, without a word printed. For checks by machine; `near` in metres. */
export async function moment(s, near = 25) { await s.look(); return gather(s, near); }

/** The same as sentences. */
export function inWords(d) {
  const out = [], { you } = d;
  out.push(`${d.game}, ${d.seconds.toFixed(1)} s, ${d.state}. You are at ${you.at.join(', ')}, looking ${COMPASS[Math.round(you.looking / 45) % 8]} (${you.looking})${Math.abs(you.tilt) > 8 ? `, ${Math.abs(you.tilt)} ${you.tilt > 0 ? 'up' : 'down'}` : ''}.`);
  if (d.screen.length) out.push(`On the screen: ${d.screen.slice(0, 20).map((w) => `"${w.says}" (${w.where})`).join(', ')}${d.screen.length > 20 ? `, and ${d.screen.length - 20} more` : ''}`);
  if (d.typing) out.push(`You can type to ${d.typing.who}: type ${d.typing.who} WORDS${d.typing.hint ? `. In the line stands "${d.typing.hint}"` : ''}`);
  if (!d.known) out.push('What is in sight isn\'t known: this game draws in a way of its own.');
  else out.push(d.inSight.length ? 'In sight, nearest first (metres, degrees from where you look, share of the picture):' : 'In sight: nothing with a name.');
  for (const t of d.inSight.slice(0, 24)) {
    const more = [...(t.state ? [t.state] : []), ...doable(t.can ?? []), ...(t.meant ? ['the key takes this one'] : [])];
    if (t.on) more.push(`${t.on[0].many < t.many ? `${t.on[0].many} ` : ''}held or worn by ${t.on.map((o, i) => `${i ? `${o.many} by ` : ''}${o.name}`).join(', ')}`);
    if (t.lies) more.push(t.lies);
    if (t.hidden) more.push(t.hiddenSure ? `${percent(t.hidden)} of it behind ${t.behind.join(' and ')}` : `at most ${percent(t.hidden)} of it behind ${t.behind.join(' and ')}, not sure`);
    if (t.runsOut) more.push('runs out of the picture');
    if (t.underPanel) more.push(`about ${percent(t.underPanel)} of it lies under a panel of the screen`);
    out.push(`  ${`${t.name}${t.manySure === false && !d.dim.length ? ` x${t.many} or more` : t.many > 1 ? ` x${t.many}` : ''}`.padEnd(18)} ${where(t).padEnd(30)} ${`${t.manySure === false ? 'at least ' : t.shareSure ? '' : 'about '}${percent(t.share)}`.padStart(6)}${more.length ? `   ${more.join('; ')}` : ''}`);
  }
  if (d.inSight.length > 24) out.push(`  and ${d.inSight.length - 24} more kinds, further away`);
  if (d.small) out.push(`  ${d.small} small or far things that one can't make out from here`);
  if (d.dim.length) out.push(`  Too dark to make out, or too like what is behind it: ${d.dim.length === 1 ? 'something' : `${d.dim.length} things, the nearest`} ${where(d.dim[0])}${d.inSight.length ? '. So there may be more of each name above' : ''}`);
  const { kinds } = d.shapes, few = (x) => (x ? percent(x) : 'under 1 %');
  if (kinds.length) out.push(`  ${NAMELESS}: ${kinds.length === 1 ? '1 kind' : `${kinds.length} kinds`}, ${few(d.shapes.share)} of the picture (${kinds.slice(0, 4).map((k) => `${k.name} ${few(k.share)}`).join(', ')})`);
  if (d.odd.length) out.push(`Odd, unless it is meant so: ${d.odd.slice(0, 6).map((o) => (o.gap === undefined ? `${o.name} is right before your eyes and covers ${o.sure ? '' : 'about '}${percent(o.share)}` : `${o.name} (${where(o)}) has nothing under it for ${o.gap} m, then ${o.over}${o.sure ? '' : ' (not sure)'}`)).join('; ')}${d.odd.length > 6 ? `; and ${d.odd.length - 6} more` : ''}`);
  if (d.before.length) out.push(`Not in sight now, but seen before: ${d.before.slice(0, 8).map((g) => `${g.name} (${where(g)}${g.perhaps ? '; not sure, it may show through leaves or beside a figure' : ''})`).join('; ')}${d.before.length > 8 ? `; and ${d.before.length - 8} more: --map` : ''}`);
  if (d.heard.length) out.push(`Heard in the last second: ${d.heard.slice(0, 12).map((h) => (h.far === undefined ? h.name : `${h.name} (${where(h)})`)).join(', ')}${d.heard.length > 12 ? `, and ${d.heard.length - 12} more` : ''}`);
  out.push(`Your keys: ${d.keys.join(' ')}${d.mouse === 'look' ? ', and the mouse turns the view' : d.mouse === 'point' ? ', and the mouse points' : ''}`);
  if (d.notSure.length) out.push('Not sure here:', ...d.notSure.map((x) => `  - ${x}`));
  return out;
}

/** The second view: whatever there is, also what no player could know. */
function tellAll(s, near) {
  const { pic, me, groups } = s.view, numbers = s.g.numbers(), things = s.told(true).map((t) => ({ name: t.name, at: t.at.map(r1), ...placed(bearing(me, t.at)), high: r1(t.high), state: t.state, secret: t.secret, can: verbs(s, t, me) }));
  const out = ['', 'EVERYTHING. The player does not see or know this: it is for tests, and nothing that was found with it was found by looking.', `Numbers: ${Object.entries(numbers).map(([k, x]) => `${k} ${x}`).join(', ')}`];
  if (things.length) out.push('What the things say of themselves:');
  for (const t of things) out.push(`  ${t.name}${t.secret ? ' (secret)' : ''}: ${[t.state, where(t), ...doable(t.can)].filter(Boolean).join('; ')}`);
  const unread = [...new Set(s.view.passed.map((x) => x.name))];
  if (unread.length) out.push(`Drawn in ways that this text can't read: ${unread.join(', ')}`);
  const close = groups.filter((g) => !g.plain && g.far < near).sort((a, b) => a.far - b.far);
  out.push(`Drawn within ${near} m, also behind something: name, where, its foot over what lies below it, its size, how much is hidden`);
  const drawn = close.map((g) => {
    const { m, gap, low, sure } = foot(s, g, null, true), h = hidden(s.reader, pic, g), size = m.hi.map((x, i) => r1(x - m.lo[i])), tall = m.hi[1] - m.lo[1];
    return { name: g.told?.name ?? (g.limb === undefined ? plainName(g.file) : g.name), file: g.file, at: g.at.map(r1), ...placed(g), size, gap: gap === null ? null : r1(gap), over: low, sunk: gap < -0.6 * tall ? r3(-gap / tall) : 0, hidden: h.whole ? r3(h.share) : null, behind: hiders(s, h, true).slice(0, 2).map(([n]) => n), sure: sure && !h.unsure };
  });
  for (const d of drawn.slice(0, 60)) out.push(`  ${d.name.padEnd(18)} ${where(d).padEnd(30)} ${d.gap === null ? 'nothing below it' : d.gap > 0.12 ? `STANDS ${d.gap} m IN THE AIR over ${d.over}` : d.sunk ? `${percent(d.sunk)} sunk` : 'stands'}; ${d.size.join(' x ')} m; ${d.hidden === null ? 'not in the view' : d.hidden > 0.98 ? `hidden by ${d.behind.join(', ')}` : d.hidden > 0.25 ? `${percent(d.hidden)} hidden` : 'open'}${d.sure ? '' : ' (not sure)'}`);
  if (drawn.length > 60) out.push(`  and ${drawn.length - 60} more: --near with fewer metres shows the nearest`);
  return { lines: out, found: { numbers, things, unread, drawn } };
}

/** What was seen so far, from above, in letters. */
export function map(s, near) {
  const v = s.view, W = 45, H = 23, row = Math.round(H * 0.72), cell = near * 2 / W, grid = Array.from({ length: H }, () => Array(W).fill(' ')), key = new Map(), a = v.me.way * Math.PI / 180, used = new Set();
  const cellOf = (at) => { const dx = at[0] - v.me.at[0], dz = at[2] - v.me.at[2], x = Math.round((W - 1) / 2 + (dx * Math.cos(a) + dz * Math.sin(a)) / cell), y = Math.round(row - (dx * Math.sin(a) - dz * Math.cos(a)) / (cell * 2)); return x >= 0 && x < W && y >= 0 && y < H ? [x, y] : null; };
  const put = (at, c) => { const [x, y] = cellOf(at) ?? []; if (y === undefined || !' .'.includes(grid[y][x])) return false; grid[y][x] = c; return true; };
  const half = Math.atan(Math.tan(v.camera.lens * Math.PI / 360) * 16 / 9);
  for (const side of [-1, 1]) for (let d = 1; d < near; d += cell) put([v.me.at[0] + Math.sin(a + side * half) * d, 0, v.me.at[2] - Math.cos(a + side * half) * d], '.');
  // only what is on it has a letter
  const all = [...s.seen.values()].sort((x, y) => y.told - x.told).map((o) => {
    const c = key.get(o.name) ?? [...`${o.name.toUpperCase()}1234567890`].find((x) => /[A-Z0-9]/.test(x) && !used.has(x)) ?? '?';
    if (!put(o.at, c)) return null;
    used.add(c);
    key.set(o.name, c);
    return { name: o.name, at: o.at.map(r1), letter: c };
  }).filter(Boolean);
  grid[row][(W - 1) / 2] = '@';
  // and what has no sign of its own letter at its place is told, or its absence would look like an answer
  const under = [], beyond = [];
  for (const o of s.seen.values()) { const c = cellOf(o.at); if (!c) beyond.push(o.name); else if (grid[c[1]][c[0]] !== key.get(o.name)) under.push(o.name); }
  const byName = (names) => [...Map.groupBy(names, (n) => n)].map(([name, its]) => ({ name, many: its.length })).sort((x, y) => y.many - x.many || (x.name < y.name ? -1 : 1)), left = { under: byName(under), beyond: byName(beyond) };
  const tell = (what, all, more = '') => (all.length ? [`  ${what}: ${all.slice(0, 20).map((o) => `${o.name}${o.many > 1 ? ` (${o.many})` : ''}`).join(', ')}${all.length > 20 ? `, and ${all.length - 20} more names` : ''}${more}`] : []);
  return { lines: ['', `Map of what was seen so far, up is where you look, ${r1(cell)} m a sign across and ${r1(cell * 2)} m down:`, ...grid.map((r) => `  |${r.join('')}|`), `  @ you, . edges of your view${[...key].map(([n, c]) => `, ${c} ${n}`).join('')}`, ...tell('Under another sign', left.under), ...tell('Beyond its edge', left.beyond, '. --near with more metres makes it wider')], found: all, left };
}

/** A name as its words, however it was written: small, without marks between them and without the ending of a file. */
const wordsOf = (n) => n.toLowerCase().replace(/^.*\//, '').replace(/\.glb$/, '').split(/[\s_-]+/).filter(Boolean);
/** What one of them may be called when there are many, and the other way round: two words are the same when they share one. */
const forms = (w) => new Set([w, ...(w.length > 3 ? [[/s$/, ''], [/(?<=s|x|z|ch|sh|o)es$/, ''], [/ies$/, 'y'], [/ves$/, 'f'], [/ves$/, 'fe']].filter(([a]) => a.test(w)).map(([a, b]) => w.replace(a, b)) : [])]);
/** The names of what was seen that are meant by this one: as it is written, then in any spelling, as a file, and as one of many. */
export function meant(names, asked) {
  const words = wordsOf(asked), within = (same) => names.filter((n) => { const own = wordsOf(n); return words.length && own.some((_, i) => i + words.length <= own.length && words.every((w, k) => same(own[i + k], w))); });
  const exact = names.filter((n) => ` ${n} `.includes(` ${asked} `));
  if (exact.length) return exact;
  // in another spelling it is asked for the same: Axe is axe, and not axe-bone as well
  const same = (is) => names.filter((n) => { const own = wordsOf(n); return own.length === words.length && own.every((w, k) => is(w, words[k])); }), one = same((a, b) => a === b);
  if (one.length) return [...new Set(one.flatMap((n) => meant(names, n)))];
  const any = within((a, b) => a === b);
  if (any.length) return any;
  // tail2.glb is called tail. Only the whole name: who asks for gate 3 isn't answered with gate 1
  const file = wordsOf(plainName(`${asked.trim().replace(/\.glb$/, '')}.glb`)).join(' '), own = names.filter((n) => wordsOf(n).join(' ') === file);
  if (own.length) return meant(names, own[0]);
  const either = (a, b) => { const x = forms(b); return [...forms(a)].some((w) => x.has(w)); }, many = same(either);
  return many.length ? [...new Set(many.flatMap((n) => meant(names, n)))] : within(either);
}
export function find(s, name) {
  const all = [...s.seen.values()], known = [...new Set(all.map((o) => o.name))].sort(), mine = new Set(meant(known, name));
  const seen = all.filter((o) => mine.has(o.name)).map((o) => ({ name: o.name, at: o.at.map(r1), ...placed(bearing(s.view.me, o.at)), inSight: o.step === s.view.step, last: r1(o.step / STEPS) })).sort((a, b) => a.far - b.far);
  // What moves while nobody looks has more places than there are of it. So many at one look are surely so many.
  const counts = [...Map.groupBy(seen, (o) => o.name)].map(([n, its]) => ({ name: n, places: its.length, atOnce: s.most.get(n) })), loose = counts.filter((c) => c.places > c.atOnce);
  const called = [...mine].filter((n) => !` ${n} `.includes(` ${name} `)), head = called.length ? `"${name}" is called ${called.slice(0, 12).map((n) => `"${n}"`).join(', ')}${called.length > 12 ? ` and ${called.length - 12} more names` : ''} here. Seen so far: ` : `Every "${name}" seen so far: `;
  const text = !seen.length ? `0. ${known.length ? `What was seen: ${known.slice(0, 40).join(', ')}${known.length > 40 ? `, and ${known.length - 40} more names` : ''}` : 'Nothing with a name was seen'}`
    : !loose.length ? `${seen.length}` : `at ${seen.length} places. ${loose.slice(0, 8).map((c) => `${c.name}: ${c.places} places, never more than ${c.atOnce} at one look`).join('; ')}${loose.length > 8 ? `; and ${loose.length - 8} more names` : ''}. One that moved may be told at each place where it was`;
  return { lines: ['', `${head}${text}`, ...seen.slice(0, 30).map((o) => `  ${o.name} ${where(o)}; at ${o.at.join(', ')}; ${o.inSight ? 'in sight' : `last seen at ${o.last.toFixed(1)} s`}`), ...(seen.length > 30 ? [`  and ${seen.length - 30} more`] : [])], found: seen, counts };
}

const byKey = (s, ...keys) => s.g.about.actions.find((a) => a.keys.some((k) => keys.includes(k)))?.name;
/** Plays an order, by name or a line of a play. { done: the lines it was, note, fresh, missed: why it didn't come to what was asked }. */
export async function act(s, text) {
  const done = [], fresh = [], out = { done, fresh, note: null, missed: null };
  const line = async (t) => { const bad = await s.line(t); done.push(t); return bad; };
  const target = (name) => {
    const at = /^(-?(?:\d+(?:\.\d*)?|\.\d+))[, ]\s*(-?(?:\d+(?:\.\d*)?|\.\d+))$/.exec(name);
    if (at) return { name, at: [Number(at[1]), null, Number(at[2])], place: true };
    const me = s.me().at, now = (o) => (o.step === s.view.step ? 0 : 1);
    // the one that is told as in sight, and one from before only if there is none
    const known = [...s.seen.values()].filter((o) => o.name === name).sort((a, b) => b.told - a.told || now(a) - now(b) || Math.hypot(a.at[0] - me[0], a.at[2] - me[2]) - Math.hypot(b.at[0] - me[0], b.at[2] - me[2]));
    if (!known.length) throw new Undone(`you have not seen "${name}" yet`, `Seen so far: ${[...new Set([...s.seen.values()].map((o) => o.name))].join(', ') || 'nothing'}. Look round, or go on.`);
    return { ...known[0], told: s.told().find((t) => t.name === name) };
  };
  const looks = () => { if (s.g.about.mouse !== 'look') throw new Undone('by name one goes and turns only in a game that looks with the mouse', 'Write the keys yourself, for example: --do "hold right 1s"'); };
  /** How far the thing is beside the middle: [turn, tilt] in degrees. */
  const beside = async (t, still) => {
    const kept = ring && still ? s.keep() : null;
    if (kept) await quiet();
    const m = s.me();
    if (kept) s.back(kept);
    const d = [t.at[0] - m.eye[0], (t.at[1] ?? m.eye[1] - 0.3) + (t.told?.high ?? 0.6) / 2 - m.eye[1], t.at[2] - m.eye[2]];
    return [wrap(heading(d) - (still ? m.way : m.on)), Math.max(-60, Math.min(60, still ? deg(Math.atan2(d[1], Math.hypot(d[0], d[2]))) : 0)) - m.tilt];
  };
  /** Turns to it. A camera that goes round the hero moves by that, so it looks again. Null, or why it isn't ahead now. */
  const face = async (t, still = true) => {
    for (let n = 0; n < (still ? ring ? 12 : 6 : 1); n++) {
      const [turn, tilt] = await beside(t, still);
      if (Math.abs(turn) <= 1 && Math.abs(tilt) <= 2) return null;
      await line(`wait ${Math.max(6, Math.ceil(Math.max(Math.abs(turn), Math.abs(tilt)) / 6))} look ${r3(turn)} ${r3(tilt)}`);
      const [now, up] = await beside(t, still);
      // it went no farther: some games hold the view, or let it up and down only so far
      if (Math.abs(now) > Math.abs(turn) - 0.5 && Math.abs(up) > Math.abs(tilt) - 0.5) break;
    }
    const off = still ? Math.round(Math.abs((await beside(t, still))[0])) : 0;
    return off > 3 ? `the view is still ${off} degrees beside it: this game turns it in a way of its own, or not now` : null;
  };
  // who plays, when the view goes round them and the game doesn't say where they stand: found by turning, which is taken back
  const UNKNOWN = 'where one stands can\'t be measured here: this game\'s view goes round who plays, something pushes it about, and the game doesn\'t say where they stand ("me" in fn senses)';
  // `blind`: the view goes round somebody, and it can't be told where they stand now. `ring` is then only the last that was known: good enough to walk on by, never to
  // say that one is there. `orbit`: it has gone round somebody on this way. `sureAt`: the step at which one waited and measured.
  let ring = null, blind = false, orbit = false, sureAt = -1;
  // where it couldn't be told once on this way, a little turn may give the wrong answer one look more and the true one less: from then on it takes twice as many as
  // any other has. That isn't taken back with a try, for it tells of the place and not of the moment
  let doubted = false;
  const share = () => (doubted ? 0.5 : 0.75);
  const says = () => !!s.g.senses?.().me;
  /** What is taken back takes back what was measured in it, too. */
  const keep = () => ({ game: s.keep(), ring, blind, orbit, sureAt }), back = (k) => { s.back(k.game); ({ ring, blind, orbit, sureAt } = k); };
  const quiet = async () => { for (let n = 0, was = s.me().eye; n < 8; n++) { await s.line('wait 10', { watch: 0 }); const { eye } = s.me(); if (Math.hypot(...eye.map((x, i) => x - was[i])) < 0.05) break; was = eye; } };
  /** Measures where one stands now. What the game says itself counts before all else. */
  const measure = async () => {
    if (says()) { ring = null; blind = false; return; }
    const kept = s.keep(), looks = [];
    // all of them as long as the longest: what sets off between two looks would else pass for a part of the turn
    const look = async (turn, least = 0) => {
      const from = s.g.steps, spent = () => s.g.steps - from;
      await s.line(`wait 10 look ${turn} 0`, { watch: 0 });
      await quiet();
      if (spent() < least) await s.line(`wait ${least - spent()}`, { watch: 0 });
      const m = s.me(), seen = { eye: m.eye, way: m.on, turn, spent: spent() };
      s.back(kept);
      return seen;
    };
    const from = async (...turns) => {
      const longest = () => Math.max(0, ...looks.map((l) => l.spent));
      for (const turn of turns) looks.push(await look(turn, longest()));
      const most = longest();
      for (const [n, l] of looks.entries()) if (l.spent < most) looks[n] = await look(l.turn, most);
    };
    await from(0, 40, -40);
    let found = middleOf(looks);
    // a camera that hardly moves is in the head of who plays, or a wall has pushed it there. After a view that went round them this has to be shown, too
    const round = orbit || looks.some(({ eye }) => Math.hypot(eye[0] - looks[0].eye[0], eye[2] - looks[0].eye[2]) > 0.2);
    if (!found && round) { await from(80, -80, 20, -20, 120, -120); found = crossing(looks, share()); }
    // some cameras first draw their shoulder in at a wall, and only then come nearer: then fewer of the looks go past who plays in the same way, and it takes more of them
    if (!found && round) { await from(60, -60, 100, -100, 140, -140); found = crossing(looks, share()); doubted ||= !found; }
    blind = !found && round;
    orbit ||= !!found;
    if (found) ring = { ...found, step: s.g.steps };
  };
  /** Before one says that one is there: the waiting that tells it is really done, and where one stands then counts. Else something that carries one along, or a
   *  blow, would be known from a time that was taken back. */
  const settled = async () => {
    const from = s.g.steps;
    if (from === sureAt) return;      // nothing was played since
    if (!ring || says()) await measure();
    if (ring || blind) {
      // measuring plays a little of what comes and takes it back. So one stands where the view is now, and not where it was seen then. If it isn't the same place,
      // something has set off in between: that gets its time, too, and is measured again
      for (let n = 0; n < 4; n++) {
        await quiet();
        await measure();
        if (blind || !ring) { if (!ring && !blind) break; continue; }
        const m = s.me(), at = standing(m.eye, m.on, ring), moved = Math.hypot(at[0] - ring.at[0], at[2] - ring.at[2]);
        ring = { ...ring, at, step: s.g.steps };
        if (moved < 0.1) break;
        blind = true;
      }
      if (s.g.steps > from) done.push(`wait ${s.g.steps - from}`);
    }
    sureAt = blind ? -1 : s.g.steps;
  };
  /** A view that follows lags behind while one walks. So it gets the time to come, and that is taken back, too. */
  const catchUp = async () => {
    if (says() || !ring && !blind) return;
    const kept = keep();
    await quiet();
    // measured each time, for a wall may push the camera nearer now. Where that can't be done: as far from the camera as before, to walk on by
    await measure();
    const m = s.me(), now = { ring: ring ?? kept.ring, blind, orbit }, at = says() ? m.at : ring && (blind ? standing(m.eye, m.on, ring) : ring.at);
    back(kept);
    ({ ring, blind, orbit } = now);
    if (ring && at) ring = { ...ring, at, step: s.g.steps };
  };
  /** Where one stands: as the game says, by the view that goes round one, or where the eyes are. */
  const stand = () => { const m = s.me(); return !ring || says() ? m.at : ring.step === s.g.steps ? ring.at : standing(m.eye, m.on, ring); };
  const far = (t) => { const m = stand(); return Math.hypot(t.at[0] - m[0], t.at[2] - m[2]); };
  /** Whether what one goes or turns to is still where it was seen: a coat walks along with who wears it. */
  const there = async (t) => {
    if (t.place) return;
    fresh.push(...(await s.look()).fresh);
    if (!s.view.now.some((g) => g.name === t.name && !!g.told === !!t.told && Math.hypot(g.at[0] - t.at[0], g.at[2] - t.at[2]) < 1.5)) out.note = `not sure: this is where the ${t.name} was seen, and none is in sight there now`;
  };
  let askew = null, swung = null;      // why what one went to isn't ahead at the end, or one isn't near it any more. Who means to do something there tries on
  /** Walks there. Why it didn't get there, or null. That the game went to another state on the way is told in any case, wherever one stands then. */
  let turned = null;
  const go = async (t, near) => {
    const state = () => s.g.numbers().state, was = turned?.was ?? state(), missed = await walk(t, near), is = state();
    turned = is === was ? null : { was, is };
    return missed;
  };
  const walk = async (t, near) => {
    const ahead = byKey(s, 'KeyW', 'ArrowUp'), began = s.g.steps, state = s.g.numbers().state;
    if (!ahead) throw new Undone('no action of this game has the key W or the arrow up, so it isn\'t known how one goes ahead', 'Write the keys yourself, for example: --do "hold walk 1s"');
    await face(t, false);
    await measure();
    // metres a second: found out on the way. Where one stands is measured once more at the end
    for (let pace = 1, top = 0, sure = false, rested = false; ;) {
      if (far(t) <= near) {
        if (sure) break;
        await settled();
        if (blind) return UNKNOWN;
        sure = true;
        continue;
      }
      sure = false;
      if (s.g.steps - began > 90 * STEPS) {
        await settled();
        if (blind) return UNKNOWN;
        if (far(t) <= near) break;
        return `after 90 s it is still ${r1(far(t))} m away`;
      }
      const at = stand(), turn = wrap(heading([t.at[0] - at[0], 0, t.at[2] - at[2]]) - s.me().on), before = far(t), n = Math.max(6, Math.min(30, Math.round((before - near) / pace * STEPS)));
      const step = `hold ${ahead} ${n}${Math.abs(turn) > 0.5 ? ` look ${r3(turn)} 0` : ''}`, kept = keep();
      await s.line(step, { watch: 0 });
      await catchUp();
      const came = before - far(t), is = stand(), went = Math.hypot(is[0] - at[0], is[2] - at[2]);
      // by the way one went, and not by how much nearer one came: after a sharp turn, or past it, that is less
      const enough = came > pace * n / STEPS * 0.3;
      // a step that something held up tells nothing of how fast one is
      const speed = went / n * STEPS;
      top = Math.max(top, speed);
      if (enough || speed > pace) pace = Math.max(0.5, speed, pace / 2);
      if (enough) { rested = false; done.push(step); if (done.length % 3 === 0) fresh.push(...(await s.look()).fresh); continue; }
      // who still glides on from the step before gets nowhere near with a short one: first they come to rest. And no distance is told from a place that wasn't measured
      // here: a camera that was in the head when one set out may have gone back since
      if (!rested) { back(kept); rested = true; if (!says()) { await settled(); continue; } }
      // Something stands in the way, or one was held up, as by a blow. Which way brings one nearest: straight on again, or round it? Each is tried for a second and
      // a half and taken back; near to it also for no longer than the way that is left, or each would lead past it.
      let best = null;
      const sizes = [...new Set([...[top, pace].map((v) => (v > 0.3 ? Math.max(0.1, Math.min(1, before / v * STEPS * 1.2 / 95)) : 1)), 1])];
      // straight on longer and longer, for nobody knows how long one is held up
      const least = Math.ceil(95 * Math.min(...sizes)), ways = [];
      for (let n = least; n < 95; n += Math.ceil(least / 2)) ways.push([`hold ${ahead} ${n} look ${r3(turn)} 0`]);
      ways.push([`hold ${ahead} 95 look ${r3(turn)} 0`]);
      for (const size of sizes) for (const off of [35, -35, 70, -70, 105, -105, 140, -140]) ways.push([`hold ${ahead} ${Math.round(45 * size)} look ${r3(turn + off)} 0`, `hold ${ahead} ${Math.round(50 * size)} look ${r3(-off)} 0`]);
      for (const way of new Map(ways.map((w) => [w.join(), w])).values()) {
        back(kept);
        for (const w of way) await s.line(w, { watch: 0 });
        await catchUp();
        const d = far(t);
        const there = !blind && d <= near;
        if (!best || there || d < best.d - 0.05) best = { d, way };
        // it gets one there: nothing better is needed, however little nearer it is than another
        if (there) break;
      }
      back(kept);
      if (best.d > before - 0.3 && best.d > near) return blind ? UNKNOWN : `stopped ${r1(before)} m before it: something stands in the way, and no way round was found${s.g.numbers().state === 'menu' ? '. The game is still in its menu' : ''}`;
      for (const w of best.way) await line(w);
      rested = false;
      await catchUp();
    }
    askew = await face(t);
    await settled();
    // and where one stands is known better now than while one turned
    if (ring && !blind) { const off = Math.round(Math.abs((await beside(t, true))[0])); if (!askew && off > 3) askew = await face(t); if (s.g.steps !== sureAt) await settled(); }
    // a view that goes round who plays is somewhere else after that turn
    const is = s.g.numbers().state;
    swung = blind ? UNKNOWN : far(t) <= near + 0.5 ? null : is !== state && !s.g.senses?.().me ? 'where one stands now can\'t be measured for sure' : `after turning to it one is ${r1(far(t))} m from it: this game's view goes round who plays, and the game doesn't say where they stand ("me" in fn senses)`;
    return null;
  };
  /** Waits until the thing's state rests: the same for half a second, and "opening" or "closing" three seconds at the most, for "burning" stays. */
  const rests = async (name) => {
    const state = () => s.told().find((x) => x.name === name)?.state;
    let was = state(), same = 0, n = 0;
    while (n < 4 * STEPS && same < (/ing$/.test(was ?? '') ? 3 : 0.5) * STEPS) {
      await s.line('wait 5', { watch: 0 });
      n += 5;
      const is = state();
      same = is === was ? same + 5 : 0;
      was = is;
    }
    done.push(`wait ${n}`);
  };
  // a thing's own verb goes before a line of a play that begins with the same word, but for a line on the screen that one is typing into
  const [word, ...of] = text.split(' '), own = s.view.field?.who !== of.join(' ') && s.told().some((t) => t.name === of.join(' ') && t.can.some((c) => c.verb === word));
  let m;
  if (text === 'look round') { looks(); for (let i = 0; i < 4; i++) { await line('wait 15 look 90 0'); fresh.push(...(await s.look()).fresh); } }
  else if ((m = /^face (.+)$/.exec(text))) { looks(); const t = target(m[1]); out.missed = await face(t); if (!out.missed) await there(t); }
  else if ((m = /^go (?:to )?(.+)$/.exec(text))) { looks(); const t = target(m[1]); out.missed = await go(t, t.place ? 0.6 : (t.told?.can[0]?.reach ?? 2) * 0.85) ?? swung ?? (t.place ? null : askew); if (!out.missed) await there(t); }
  else if (PLAIN.test(text) && !own) {
    const [, talk, who] = /^(type|leave)\s+(\S+)/.exec(text) ?? [], open = s.view.field;
    if (talk && open?.who !== who) throw new Undone(`there is no line now in which one could type to ${who}`, open ? `There is one for ${open.who}.` : 'Go to them first: the game shows the line when they hear.');
    const start = s.g.steps, [bad] = await line(text);
    if (bad) {
      out.missed = `it is ${bad.got}`;
      // The play is to go on from here, and not to fail here for ever: what was held stays, and what was expected goes.
      const [, held, rest] = /^until .*? within \S+(?: hold (\S+))?(.*)$/.exec(text) ?? [];
      done.pop();
      if (s.g.steps > start) done.push(`${held ? `hold ${held}` : 'wait'} ${s.g.steps - start}${rest ?? ''}`);
    }
  } else {
    const [verb, ...rest] = text.split(' '), name = rest.join(' ');
    if (!name) throw new Undone(`it isn't known what "${text}" means`, 'An order is a line of a play, or: look round, face NAME, go NAME, go X,Z, or what one can do with a thing, such as: open cellar door');
    // where nobody turns with the mouse, what is in reach can be done all the same: only the way there can't be found by name
    const turns = s.g.about.mouse === 'look', t = target(name), now = () => s.told().find((x) => x.name === name), can = () => now()?.can.find((c) => c.verb === verb), first = can();
    if (!first) throw new Undone(`one can't "${verb}" the ${name} now`, t.told ? `One can: ${t.told.can.map((c) => c.verb).join(', ') || 'nothing'}. It is ${t.told.state || 'as it was'}.` : 'It says nothing of what one can do with it. The game can: fn senses in game.blood, see engine/kit/README.md.');
    // of two verbs on one key the first that can be done counts (kit/focus.blood)
    const before = () => { const x = now(), cans = x?.can ?? [], mine = cans.findIndex((c) => c.verb === verb); return cans.slice(0, Math.max(0, mine)).find((c) => c.action === cans[mine].action && !c.lacks && (c.near ?? reaches({ ...s.me(), at: stand() }, x, c))); };
    if (first.lacks) throw new Undone(`one can't "${verb}" the ${name} now: it needs ${first.lacks}`, 'See to that first.');
    // Before one looks at it, `near` is false for that alone. So the way goes by measure, and the game is asked after the turn.
    const there = () => { const x = now(), c = can(); return !!c && (c.near === true || reaches({ ...s.me(), at: stand() }, x, c)); };
    if (!turns && !there()) looks();
    // the second time nearer: the game may measure in another way
    for (const part of [0.85, 0.5]) if (!there() && !out.missed) out.missed = await go(t, first.reach * part);
    // First to where it was seen. Where it went since is known only when it is in sight there.
    if (turns && !out.missed) { await face(t); fresh.push(...(await s.look()).fresh); const x = now(); if (x && inView(s).has(name)) await face({ ...t, at: x.at, told: x }); }
    if (!out.missed && !there()) { const x = now(), up = x ? bearing(s.me(), inView(s).has(name) ? x.at : t.at).up : 0; out.missed = `it is out of reach${up > 1 ? `, ${r1(up)} m up` : up < -1 ? `, ${r1(-up)} m down` : ''}`; }
    const other = s.told().find((x) => x.meant && x.name !== name), sooner = before();
    if (!out.missed && sooner) out.missed = `the same key would "${sooner.verb}" the ${name} instead, so it wasn't pressed`;
    if (!out.missed && other) out.missed = `the key would take "${other.name}" instead, so it wasn't pressed`;
    // a game that says `near` says what is meant, too: with nothing meant the key does nothing
    if (!out.missed && s.told().some((x) => x.can.some((c) => c.near !== undefined)) && !(now().meant && can().near !== false)) out.missed = `it is ${can().near ? 'in reach, but the game doesn\'t mean it' : UNMEANT}, so the key wasn't pressed`;
    if (!out.missed) {
      const others = () => JSON.stringify([s.told().map((x) => [x.name, x.state]), s.g.begun, screenOf(s.g.words()).words.map((w) => w.says)]), before = others();
      const was = now(), deeds = (x) => JSON.stringify(x.can.map((c) => [c.verb, c.action, c.reach, c.lacks]));
      await line(`tap ${s.g.about.actions[first.action].name}`);
      await rests(name);
      const is = now(), state = (x) => x.state || 'as it was', then = can();
      // what is gone, was taken
      if (!is) out.note = `the ${name} is no longer there`;
      else if (verb !== 'lock' && /\blocked\b/.test(is.state) && then?.lacks) out.missed = `it was tried, and the ${name} is ${is.state} now: it needs ${then.lacks}`;
      // somebody stands in its way: that is an answer, and it may last
      else if (verb !== 'block' && /\bblocked\b/.test(is.state)) out.missed = `it was tried, and the ${name} is ${is.state} now`;
      else if (is.state === was.state && deeds(is) === deeds(was)) {
        // a bell that rings, or a lever that opens a gate, may say nothing of itself
        if (others() === before) out.missed = `the key was pressed, and nothing about the ${name} changed`; else out.note = `the key was pressed; the ${name} itself shows no change`;
      }
      else out.note = is.state === was.state ? 'done' : `the ${name} was ${state(was)}, and is ${state(is)} now`;
    }
  }
  if (turned) {
    const how = `on the way the game went from "${turned.was}" to "${turned.is}"`;
    if (out.missed) out.missed += `; ${how}`; else out.note = out.note && out.note !== 'done' ? `${out.note}; ${how}` : `done, and ${how}`;
  }
  return out;
}

/** The names of the things in sight that say what they are. */
const inView = (s) => new Set(s.view.now.filter((g) => g.told).map((g) => g.name));
/** Presses each key in a copy for half a second, and says what came of it: what the player would notice, and with `all` the game's numbers, too. */
async function trials(s, all) {
  const base = s.g.numbers(), kept = s.keep(), lines = ['', 'Tried and taken back, each key held for half a second:'], found = [], at0 = s.me();
  const other = (a, b) => (typeof a === 'number' ? Math.abs(a - b) > Math.max(0.05, Math.abs(b) * 0.02) : a !== b);
  for (const a of s.g.about.actions) {
    const states = new Map(s.told().map((x) => [x.name, x.state])), words = new Set(s.view.words.map((w) => w.says)), sounds = { ...s.g.begun }, way0 = s.me();
    await s.line(`hold ${a.name} 30`, { watch: 0 });
    // drawn for its words alone, and not read: what one has read can't be taken back. Whether one would see it, tells what was in sight before.
    s.g.draw(640, 360, 1);
    const known = inView(s), turned = Math.round(wrap(s.me().way - way0.way)), b = bearing(at0, s.me().at), numbers = all ? Object.entries(s.g.numbers()).filter(([k, x]) => other(x, base[k])).map(([name, now]) => ({ name, was: base[name], now })) : [];
    const seen = [
      ...s.told().filter((x) => known.has(x.name) && states.has(x.name) && states.get(x.name) !== x.state).map((x) => ({ thing: x.name, state: x.state })),
      ...screenOf(s.g.words()).words.map((w) => w.says).filter((x) => x?.trim() && !words.has(x)).map((x) => ({ says: x.trim() })),
      ...Object.entries(s.g.begun).filter(([x, n]) => n > (sounds[x] ?? 0)).map(([x, n]) => ({ heard: x, times: n - (sounds[x] ?? 0) }))];
    found.push({ key: a.name, ...(b.far > 0.05 && { moves: placed(b) }), ...(turned && { turns: turned }), seen, ...(all && { changed: numbers }) });
    lines.push(`  ${a.name.padEnd(10)} ${[...(b.far > 0.05 ? [`moves ${r1(b.far)} m, ${Math.round(b.turn)} degrees from ahead`] : []), ...(turned ? [`turns ${turned} degrees`] : []), ...seen.slice(0, 6).map(change), ...numbers.slice(0, 6).map((c) => `${c.name} ${c.was} -> ${c.now}`), ...(numbers.length > 6 ? [`and ${numbers.length - 6} more numbers`] : [])].join('; ') || 'nothing that one would notice'}`);
    s.back(kept, true);
  }
  if (JSON.stringify(s.g.numbers()) !== JSON.stringify(base)) throw Error('a game that was tried and taken back is not as it was');
  return { lines, found };
}
const change = (c) => (c.thing ? `${c.thing} is ${c.state || 'as it was at first'}` : c.says ? `the screen says "${c.says}"` : `heard ${c.heard}${c.times > 1 ? ` ${c.times} times` : ''}`);

export async function senseHere({ game, module, play, beat, at, orders, near, all, map: wantsMap, tries, find: name }) {
  const s = new Session(game, module, play, beat), problems = [], hints = [], lines = [], did = [], wrote = [];
  await s.settle();
  await s.look();      // what stands there at the start was seen, too
  for (const j of await s.play(play.orders, { until: at ?? Infinity })) hints.push({ where: `${play.name}:${j.line}`, what: `${j.said}: it is ${j.got} after ${j.step} steps`, fix: 'orc play judges a play. Here it only leads to the place.' });
  await s.look();
  for (const [k, order] of orders.entries()) {
    const were = new Map(s.told().map((x) => [x.name, x.state])), sounds = { ...s.g.begun }, start = s.g.steps, words = new Set(s.view.words.map((w) => w.says)), looked = Math.max(0, s.looked.length - 1);      // with the look before it
    let r;
    try { r = await act(s, order); } catch (e) {
      if (!(e instanceof Undone) || e.ends) throw e;
      lines.push(`${order}: NOT DONE, ${e.message}.`);
      problems.push({ where: `--do "${order}"`, what: `not done: ${e.message}`, fix: e.fix });
      did.push({ order, done: false, note: e.message });
    }
    if (r) {
      await s.look();
      if (r.done.length && !PLAIN.test(order)) wrote.push(`# ${order}`);
      wrote.push(...r.done);
      // the next call looks at the same moments, or it wouldn't know what this one has seen
      if (r.done.length) wrote.push(`${LOOKED}${[...new Set(s.looked.slice(looked))].filter((n) => n >= start).join(' ')}`);
      // only of what they see now: a door that opens behind a wall is told when they see it
      const known = inView(s), changed = [
        ...s.told().filter((x) => known.has(x.name) && were.has(x.name) && were.get(x.name) !== x.state).map((x) => ({ thing: x.name, state: x.state })),
        ...s.view.words.map((w) => w.says).filter((x) => x?.trim() && !words.has(x)).map((x) => ({ says: x.trim() })),
        ...Object.entries(s.g.begun).filter(([x, n]) => n > sounds[x]).map(([x, n]) => ({ heard: x, times: n - sounds[x] }))];
      const fresh = [...new Set([...r.fresh, ...s.view.fresh].map((g) => g.name))], seconds = r1((s.g.steps - start) / STEPS);
      did.push({ order, done: !r.missed, note: r.missed ?? r.note, seconds, changed, fresh });
      lines.push(`${order}: ${r.missed ? `NOT DONE, ${r.missed}` : r.note ?? 'done'}, ${seconds.toFixed(1)} s.${changed.length ? ` Changed: ${changed.slice(0, 12).map(change).join('; ')}${changed.length > 12 ? `; and ${changed.length - 12} more` : ''}.` : ''}${fresh.length ? ` Came into sight: ${fresh.slice(0, 10).join(', ')}${fresh.length > 10 ? `, and ${fresh.length - 10} more` : ''}.` : ''}`);
      if (r.missed) problems.push({ where: `--do "${order}"`, what: `not done: ${r.missed}`, fix: PLAIN.test(order) ? 'Look at what is told above.' : 'You are where it ended. Look round there, or go on with places (go X,Z) or lines of a play.' });
    }
    if (!problems.length) continue;
    const left = orders.slice(k + 1);
    if (left.length) lines.push(`Not tried after that: ${left.map((x) => `"${x}"`).join(', ')}.`);
    break;
  }
  if (lines.length) lines.push('');
  const found = { ...gather(s, near), ...(orders.length && { did }) };
  lines.push(...inWords(found));
  const add = (key, a) => { lines.push(...a.lines); found[key] = a.found; };
  if (name) { const f = find(s, name); add('found', f); found.counts = f.counts; }
  if (wantsMap) { const m = map(s, near); add('map', m); found.mapLeft = m.left; }
  if (tries) add('tries', await trials(s, all));
  if (all) add('everything', tellAll(s, near));
  problems.push(...s.files.problems());
  return { verdict: problems.length ? 'fail' : 'pass', problems, hints, ...found, lines, wrote };
}
/** The line in a written play that says at which steps an order looked. */
export const LOOKED = '# orc sense looked at steps ';
export const looksOf = (text) => text.split('\n').filter((l) => l.startsWith(LOOKED)).flatMap((l) => l.slice(LOOKED.length).trim().split(' ').map(Number));

if (workerData?.sense) {
  try { parentPort.postMessage({ result: await senseHere(workerData.sense) }); } catch (e) {
    if (!isGameError(e) && !(e instanceof Undone)) throw e;
    parentPort.postMessage({ result: { verdict: 'fail', problems: [asProblem(e)], lines: [], wrote: [] } });
  }
}
