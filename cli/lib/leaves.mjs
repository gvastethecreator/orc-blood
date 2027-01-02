// Where a cut-out has its holes, as the card sees it: for orc sense, which would otherwise take a twig's whole card for a wall.
import { readGlb } from './glb.mjs';
import { dotsOf } from './png.mjs';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, part = (x) => x - Math.floor(x);

/** A picture's `channel` in all its sizes, each half as large as the one before: [{ wide, high, of }], from 0 to 1. */
function sizesOf({ wide, high, dots }, channel) {
  let now = { wide, high, of: new Float32Array(wide * high) };
  for (let p = 0; p < now.of.length; p++) now.of[p] = dots[p * 4 + channel] / 255;
  const all = [now];
  while (now.wide > 1 || now.high > 1) {
    const w = Math.max(1, now.wide >> 1), h = Math.max(1, now.high >> 1), next = { wide: w, high: h, of: new Float32Array(w * h) }, dx = now.wide > 1 ? 1 : 0, dy = now.high > 1 ? now.wide : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = y * (1 + (now.high > 1)) * now.wide + x * (1 + dx); next.of[y * w + x] = (now.of[p] + now.of[p + dx] + now.of[p + dy] + now.of[p + dx + dy]) / 4; }
    all.push(now = next);
  }
  return all;
}
/** What stands at a place of it, in the size nearest to `size`. The picture goes on beyond its rim. */
const at = (sizes, u, v, size) => { const s = sizes[clamp(Math.round(size), 0, sizes.length - 1)]; return s.of[Math.min(s.high - 1, Math.floor(part(v) * s.high)) * s.wide + Math.min(s.wide - 1, Math.floor(part(u) * s.wide))]; };

/** The holes of a model's cut-out: { wide, high, alpha, turn, least }. Null where it has none, more than one kind, or a picture that isn't read here: then a card counts as
 *  closed, and what is behind it isn't sure. */
export function holesOf(bytes) {
  try {
    const { json, bin } = readGlb(bytes), cut = (json.materials ?? []).filter((m) => m.alphaMode === 'MASK'), says = (m) => m.pbrMetallicRoughness ?? {};
    const pictures = new Set(cut.map((m) => `${says(m).baseColorTexture?.index} ${m.alphaCutoff ?? 0.5} ${/^season_leaves/.test(m.name ?? '')}`));
    if (pictures.size !== 1 || !says(cut[0]).baseColorTexture) return null;
    const open = (t) => { const v = json.bufferViews[json.images[json.textures[t.index].source].bufferView]; return dotsOf(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), undefined, 4); };
    const colour = open(says(cut[0]).baseColorTexture), year = /^season_leaves/.test(cut[0].name ?? '') && says(cut[0]).metallicRoughnessTexture;
    return { wide: colour.wide, high: colour.high, alpha: sizesOf(colour, 3), turn: year ? sizesOf(open(year), 2) : null, least: cut[0].alphaCutoff ?? 0.5 };
  } catch { return null; }
}

// From here on the rules of kit/plain/leaf.wgsl, which say in words why each one is so. A test holds both together.
const edgeIn = (u, v, size, wide, card) => {
  const x = Math.floor(u * wide / 2 ** size) + Math.trunc(card * 4093), y = Math.floor(v * wide / 2 ** size) + size;
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) & 65535) / 65535;
};
const hue = (own, card) => 0.5 + 0.5 * Math.sin(own * 5 + card * 61);

/** Whether a cut-out covers a point: `u`, `v` in its picture, `size` how many times its dots halve to one dot of the screen, `card` the twig's own number, `year` 0.5 in summer,
 *  `least` how much has to be there, for a corner may let something through itself. */
export function covers(h, u, v, size, card, year, least = h.least) {
  if (!h.turn) return at(h.alpha, u, v, size) >= least;
  const shoot = v > 0.501, texels = 2 ** Math.max(size, 0), low = Math.max(size, 0);
  if (shoot && year >= 0.34 + 0.08 * card && year < 0.72 + 0.1 * card) return false;
  const winter = year < 0.2, spring = year >= 0.2 && year < 0.46, edge = 0.5 - (0.5 + (0.06 + 0.88 * edgeIn(u, v, Math.round(low), h.wide, card) - 0.5) * smooth(0.7, 2.2, low));
  const full = !shoot && at(h.alpha, u, v, size - 0.5) + edge >= 0.5;
  if (!shoot && year >= 0.46 && year < 0.62) return full;
  if (full) {
    const blue = at(h.turn, u, v, size), own0 = Math.min(1, blue * 1.0625), own = part(card * 97) > 0.5 ? 1 - own0 : own0, turn = 0.62 * card + 0.38 * own;
    if (blue <= 0.04) { if (spring ? year > 0.4 + 0.06 * card : !winter && year < 0.72 + 0.1 * card) return true; }
    else if (turn > 0.93 && (!spring || year < 0.23 + 0.11 * turn)) return true;
    // a leaf that grows is there from the middle of its time on
    else if (spring ? year > 0.2775 + 0.11 * turn : !winter && year <= 0.64 + 0.19 * turn + 0.07 + 0.07 * hue(own, card)) return true;
  }
  // what is left is the bare twig, a line
  if (!shoot && part(card * 613.7) >= clamp(1.4 / texels, 0.02, 1)) return false;
  const below = shoot ? v : v + 0.5;
  return at(h.alpha, u, below, size - 0.7) >= clamp(2.3 / texels, 0.04, 0.5) && (shoot || at(h.turn, u, below, size) <= 0.04);
}
