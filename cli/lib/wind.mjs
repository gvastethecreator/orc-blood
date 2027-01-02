// Wind in plants, as kit/plain/wind.wgsl works it out for each corner on the card: branches near the eye hide something else when they sway. A test holds both together.

const MARK = -4096;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** What moves the corners of one thing, or null where the air is still or the thing stiff. `air`: { way: [x, z], strong, gusts, eye: [x, z], seconds }, `foot`: where the thing
 *  stands, from the eye, `last`: the last number of a thing, in which its sway stands. Gives (x, y, z, high, mark, out): how far this corner goes, written into `out`. */
export function swaying(air, foot, last) {
  const sway = (last >>> 7) * 0.001, { sin } = Math;
  if (!air || sway <= 0 || !(air.strong > 0)) return null;
  const t = air.seconds, [wx, wz] = air.way, ax = foot[0] + air.eye[0], az = foot[2] + air.eye[1], along = ax * wx + az * wz, across = az * wx - ax * wz;
  const long = sin(along * 0.105 - t * 0.62 + 0.9 * sin(across * 0.061 + t * 0.083)), short = sin(along * 0.29 - t * 1.31 + across * 0.117 + 1.3), lull = sin(t * 0.171 + 0.6) * sin(t * 0.097 + 2.1);
  const gust = smooth(-0.75, 1.25, long * 0.72 + short * 0.33 + lull * 0.45), blow = air.strong * (1 + (gust - 1) * air.gusts);
  const own = ax * 0.731 + az * 1.193, often = Math.min(8.6, Math.max(1.5, 0.9 / Math.max(sway, 0.001))) * (1 + 0.15 * sin(own * 3.7)), rise = Math.min(blow * 4, 1), swing = (0.25 + 0.75 * blow) * rise, beat = t * often;
  // the way of the wind is (wx, 0, wz), to its side (-wz, 0, wx)
  const ahead = blow * 0.62 + swing * 0.26 * sin(beat + own), aside = swing * 0.15 * sin(beat * 0.77 + own * 1.7);
  return (x, y, z, high, mark, out) => {
    const n = MARK - mark, bend = (n & 127) / 127, loose = (n >>> 7 & 63) / 63, flutter = (n >>> 19 & 15) / 15, branch = own + (n >>> 13 & 63) * 2.39996, far = bend * sway, free = loose * sway * swing;
    const gx = (wx * ahead - wz * aside) * far, gz = (wz * ahead + wx * aside) * far;
    const a = 0.3 * sin(beat * 1.63 + branch) * free, b = 0.24 * sin(beat * 2.21 + branch * 1.31) * free, c = 0.42 * sin(beat * 1.87 + branch * 0.83 + 1) * free;
    const quick = flutter ? sin(t * (7 + 2 * sin(branch)) + branch * 3.1 + x * 5.3 + y * 3.7 + z * 6.1) * flutter * (0.12 + 0.88 * blow) * rise : 0;
    out[0] = gx + wx * a - wz * (b + 0.016 * quick);
    out[1] = c + 0.028 * quick - (gx * gx + gz * gz) * 0.5 / (Math.abs(high) + 0.3);
    out[2] = gz + wz * a + wx * (b + 0.016 * quick);
  };
}
/** Where a corner says how the wind takes it: in the place for its pictures, or, with pictures, where the red of its own light would be. 0: it doesn't move. */
export const markOf = (down, red) => { const m = red <= MARK ? red : down; return m <= MARK ? m : 0; };
