// What orc check and orc see say when somebody plays and nothing of the game is in the picture. It is never more than a remark: a look into the sky may be meant.
import { STEPS } from '../web/game.js';

/** So many steps with nothing in view are more than a moment. */
export const MOMENT = 2 * STEPS;
/** Whether a picture shows nothing of a game that has things. `bare`: only the background was drawn (onlyBackground). Flat games and menus have nothing to show here. */
export const nothingIn = (bare, things, state) => Boolean(bare && things?.total > 0 && things.seen === 0 && state === 'playing');

/** Gathers the stretches with nothing in view, from pictures that come in order. */
export class Nothing {
  constructor() { this.all = []; this.now = null; }
  /** `camera` is only asked once for each stretch, when it is more than a moment. */
  at(step, empty, things, camera) {
    if (!empty) { this.now = null; return; }
    if (!this.now) this.all.push(this.now = { from: step, to: step, total: things.total });
    this.now.to = step;
    if (!this.now.camera && step - this.now.from >= MOMENT) this.now.camera = camera();
  }
  /** Without the camera's place there is nothing to go by, so a stretch whose camera can't be had is left out. */
  told() { return this.all.filter((s) => s.camera && s.to - s.from >= MOMENT); }
}

const seconds = (steps) => `${(steps / STEPS).toFixed(1)}s`, place = (v) => v.map((x) => Math.round(x * 100) / 100).join(', ');
const things = (n) => (n === 1 ? 'the one thing of the game isn\'t' : `none of the ${n} things of the game is`);
const fix = (camera, look) => `The camera is at ${place(camera.eye)} and looks along ${place(camera.ahead)}. Is that where it should be?${look ? ` Look at it: ${look}.` : ''} If nothing is to be seen there on purpose, leave it.`;

/** The remark about the longest stretch of a play, or null. `see` gives the command that shows a step. */
export function nothingHint(where, told, see) {
  if (!told.length) return null;
  const s = told.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a)), rest = told.length - 1;
  return { where, what: `from ${seconds(s.from)} to ${seconds(s.to)} ${things(s.total)} in view, only the background${rest ? `, and so it is ${rest === 1 ? 'once more' : `${rest} times more`}` : ''}`, fix: fix(s.camera, see?.(Math.round((s.from + s.to) / 2))) };
}
/** The remark about single pictures: `many` of `all` show nothing, the first of them with this camera. */
export const nothingInPictures = (where, total, camera, many = 1, all = 1) => ({ where, what: `${things(total)} in view${all > 1 ? ` in ${many} of the ${all} pictures` : ''}, only the background`, fix: fix(camera) });
