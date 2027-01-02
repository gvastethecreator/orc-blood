// Writes a grey picture as a PNG.
import zlib from 'node:zlib';

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const sum = (b) => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (kind, data) => { const b = Buffer.alloc(data.length + 12); b.writeUInt32BE(data.length, 0); b.write(kind, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(sum(b.subarray(4, data.length + 8)), data.length + 8); return b; };
/** `grey(x, y)` gives 0 to 255. */
export function png(width, height, grey) {
  const head = Buffer.alloc(13), raw = Buffer.alloc((width + 1) * height);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw[y * (width + 1) + 1 + x] = grey(x, y);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** The dots of a PNG as red, green and blue, a byte each: what orc make cuts a drawn figure out of. Its own words say what it can't read.
 *  Of a picture that lets something through, only the colour counts, unless `keep` is 4: then how much is there comes behind it. `most`: more dots than that are refused before anything is unpacked. */
export function dotsOf(file, most = 8192 * 8192, keep = 3) {
  const bad = (what) => { throw Error(what); };
  if (file.length < 57 || file.readUInt32BE(0) !== 0x89504e47 || file.readUInt32BE(4) !== 0x0d0a1a0a) bad('it is no PNG');
  let at = 8, wide = 0, high = 0, kind = 0, ended = false;
  const parts = [], channels = { 2: 3, 6: 4 };
  while (at + 12 <= file.length) {
    const long = file.readUInt32BE(at), name = file.toString('latin1', at + 4, at + 8), from = at + 8, to = from + long;
    if (to + 4 > file.length) bad('it breaks off in the middle');
    if (sum(file.subarray(at + 4, to)) !== file.readUInt32BE(to)) bad('it is damaged');
    if (at === 8) {
      if (name !== 'IHDR' || long !== 13) bad('it is damaged');
      wide = file.readUInt32BE(from); high = file.readUInt32BE(from + 4); kind = file[from + 9];
      if (file[from + 8] !== 8 || !channels[kind] || file[from + 12] !== 0) bad('it has to be in colour, with 8 bits a channel, and not interlaced');
      if (!wide || !high || wide * high > most) bad(`it is ${wide} x ${high} dots, and orc reads at most ${most} of them`);
    } else if (name === 'IDAT') parts.push(file.subarray(from, to)); else if (name === 'IEND') { ended = true; break; }
    at = to + 4;
  }
  if (!ended || !parts.length) bad('it breaks off in the middle');
  const n = channels[kind], row = wide * n;
  let raw;
  try { raw = zlib.inflateSync(Buffer.concat(parts), { maxOutputLength: (row + 1) * high }); } catch { bad('it is damaged'); }
  if (raw.length !== (row + 1) * high) bad('it is damaged');
  const out = Buffer.alloc(wide * high * keep, 255);
  let last = new Uint8Array(row), now = new Uint8Array(row);
  for (let y = 0; y < high; y++) {
    const how = raw[y * (row + 1)], o = y * (row + 1) + 1;
    if (how > 4) bad('it is damaged');
    for (let x = 0; x < row; x++) {
      const a = x >= n ? now[x - n] : 0, b = last[x], c = x >= n ? last[x - n] : 0;
      let guess = 0;
      if (how === 1) guess = a; else if (how === 2) guess = b; else if (how === 3) guess = (a + b) >> 1; else if (how === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        guess = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      now[x] = raw[o + x] + guess;
    }
    for (let x = 0; x < wide; x++) for (let c = 0; c < Math.min(n, keep); c++) out[(y * wide + x) * keep + c] = now[x * n + c];
    [last, now] = [now, last];
  }
  return { wide, high, dots: out };
}
