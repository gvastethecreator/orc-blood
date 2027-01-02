// A game on its page in the browser without a window, driven step by step. `orc see` and `orc check` look through this.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { formatBytesNote, memoryFix } from '../web/memory.js';
import { CLI, launch } from './browser.mjs';
import { PIXEL_TOLERANCE, TILE, validatePngBuffer } from './compare.mjs';
import { assetsOf, filesIn, reader } from './project.mjs';
import { stopped } from './say.mjs';
import { heaviestModels, weighModels } from './weight.mjs';

export const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.txt': 'text/plain', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
// Nothing comes from anywhere else, as it will be when the game is a plain folder on the web.
export const ONLY_HERE = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:";

/** `files`: what is asked for below assets/ and doesn't lie in the game: { name: bytes }. */
function serve(game, wasm, files = {}) {
  const web = path.join(CLI, 'web'), pages = new Set(fs.readdirSync(web)), assets = game ? assetsOf(game) : new Map();
  const server = http.createServer((ask, answer) => {
    let name;
    try { name = decodeURIComponent(new URL(ask.url, 'http://x').pathname).slice(1) || 'index.html'; } catch { name = ''; }
    const raw = name === 'game.wasm' ? wasm : name === 'blank' ? '<!doctype html>' : Object.hasOwn(files, name.slice(7)) && name.startsWith('assets/') ? files[name.slice(7)] : pages.has(name) ? fs.readFileSync(path.join(web, name)) : name.startsWith('assets/') && assets.has(name.slice(7)) ? fs.readFileSync(assets.get(name.slice(7))) : null;
    const body = name === 'index.html' && raw ? raw.toString().replace('<title>', '<meta name="orc-dev" content="1">\n<title>') : raw;
    answer.writeHead(body === null ? 404 : 200, { 'content-type': name === 'blank' ? 'text/html' : TYPES[path.extname(name).toLowerCase()] ?? 'application/octet-stream', 'content-security-policy': ONLY_HERE, 'cache-control': 'no-store' });
    answer.end(body);
  });
  return new Promise((done, fail) => {
    server.once('error', (e) => fail(stopped(`the page can't be served on this computer: ${e.code ?? e.message}`, 'Look whether 127.0.0.1 may be used here.', 'the page')));
    server.listen(0, '127.0.0.1', () => done(server));
  });
}

/** Where a line of a shader stands in the game's own files. */
function sourceOf(game, near) {
  if (!near) return null;
  for (const folder of ['game', 'engine']) for (const f of filesIn(path.join(game, folder)).filter((n) => /\.(wgsl|blood)$/.test(n))) {
    const line = fs.readFileSync(path.join(game, folder, f), 'utf8').split('\n').findIndex((l) => l.includes(near));
    if (line >= 0) return `${folder}/${f}:${line + 1}`;
  }
  return null;
}
const FIXES = {
  shader: 'Mend that line of the shader.',
  card: 'The graphics card refused something the game asked for. Compare the sizes, formats and bindings of what the message names.',
  file: 'Put the file there, or take its name out of the game. Capitals count.',
  stream: 'Look at the calls of `Commands` in the drawing code.',
  game: 'Look at what the game does at this step.',
};

/** Adds live GPU/WASM byte counts, optional in-flight asset, and header-estimated heaviest loaded .glb model for tools. */
export function enrichMemoryProblem(p, { snapshot = null, game = null, level = 'medium' } = {}) {
  let what = `${p.text}${p.near ? `, in: ${p.near}` : ''}`;
  let fix = p.fix ?? (p.memory ? memoryFix(p.kind) : FIXES[p.kind] ?? 'Look at the page\'s own messages.');
  if (!p.memory && !p.lost) return { what, fix };
  const gpu = p.gpu ?? snapshot?.gpu, wasmBytes = p.wasmBytes ?? snapshot?.wasmBytes;
  if (p.memory) {
    const hasWasm = /\b\d+\s*MB wasm\b/.test(what);
    const bytes = formatBytesNote({ wasmBytes: wasmBytes ?? 0, ...(gpu ?? {}) }, { includeWasm: !hasWasm });
    if (bytes) what = `${what} (${bytes})`;
  }
  const levelName = ['low', 'medium', 'high'][snapshot?.level] ?? level;
  const inFlight = p.file ?? snapshot?.loadingFile ?? null;
  if (inFlight) {
    const [est] = game && inFlight.toLowerCase().endsWith('.glb') ? heaviestModels(weighModels(game, [inFlight]), levelName, 1) : [];
    what = `${what}; while delivering assets/${inFlight}${est ? ` (estimated ${(est.bytes / 1e6).toFixed(1)} MB on ${levelName})` : ''}`;
  }
  const loaded = snapshot?.loadedFiles;
  if (game && loaded?.length) {
    const [top] = heaviestModels(weighModels(game, loaded), levelName, 1);
    if (top) what = `${what}; heaviest loaded model: ${top.path} (estimated ${(top.bytes / 1e6).toFixed(1)} MB on ${levelName})`;
  }
  return { what, fix };
}

/** What a page asked for and didn't get, because the connection broke off: { name: why }. A page that goes breaks its own requests off, too, and that is no fault. */
export function lostBy(page) {
  const lost = new Map();
  page.on('requestfailed', (r) => { const why = r.failure()?.errorText ?? 'no answer'; if (!/ERR_ABORTED/.test(why)) lost.set(decodeURIComponent(new URL(r.url()).pathname.split('/').pop()) || 'index.html', why); });
  return lost;
}
export const didntCome = (lost) => `${[...lost.keys()].join(', ')} didn't come: ${[...new Set(lost.values())].join(', ')}`;
export const COME_AGAIN = 'The connection inside this computer broke off, as when its network changes (a VPN, a container, another Wi-Fi). Run the same again.';

// Seconds for one answer: drawing in software on a busy computer takes its time.
const PATIENCE = Number(process.env.ORC_PATIENCE) || 90;
export class Stage {
  static async open(game, wasm, { width, height, seed = 1n, level = 'medium', scene = null, files, ownEnd, card = false, prices = false }) {
    const s = new Stage();
    s.game = game;
    s.level = level;
    s.found = [];
    try {
      // One after the other, and what is open is closed whatever happens: an open server or browser keeps orc from ending.
      s.browser = await launch({ ownEnd, card });
      s.browser.on('disconnected', () => { s.gone = true; });
      s.server = await serve(game, wasm, files);
      s.page = await s.browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      s.page.on('crash', () => { s.gone = true; });
      s.page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) s.found.push({ kind: 'page', text: m.text() }); });
      s.page.on('pageerror', (e) => s.found.push({ kind: 'page', text: e.message }));
      const lost = lostBy(s.page), at = `${s.address}/?tool${card ? '&card' : ''}${prices ? '&prices' : ''}&seed=${seed}&level=${level}${scene ? `&scene=${encodeURIComponent(scene)}` : ''}`;
      // `window.orc` comes with main.js's last lines, and not at all when one of its parts didn't come. That is asked for once more, and then named.
      let o = null;
      for (let turn = 1; !o; turn++) {
        let shut = null;
        lost.clear();
        s.found.length = 0;
        await s.page.goto(at).catch((e) => { shut = e; });
        if (!shut) o = await s.ask(() => window.orc?.then((x) => ({ ok: x.ok, wrong: x.wrong, about: x.about })) ?? null);
        if (o || (lost.size && turn === 1)) continue;
        // first, for the page itself counts as lost, too, and where 127.0.0.1 is forbidden another try never helps
        if (shut) throw stopped(`the browser can't open the game's page: ${shut.message.split('\n')[0]}`, 'Look whether 127.0.0.1 may be used here. Then run: orc doctor', 'the page');
        if (lost.size) throw stopped(`the game's page didn't come whole, twice: ${didntCome(lost)}`, COME_AGAIN, 'the page');
        throw stopped(`the game's page didn't begin${s.found.length ? `: ${s.found[0].text}` : ''}`, 'This is a fault of orc. Please report it with this line.', 'the page');
      }
      s.stands = o.ok;
      s.about = o.about;
      if (!o.ok) s.found.push(o.wrong);
      return s;
    } catch (e) { await s.close(); throw e; }
  }
  /** Only a browser to work with pictures, without a game. */
  static async paper() {
    const s = new Stage();
    s.found = [];
    try { s.browser = await launch(); s.server = await serve(null, null); return s; } catch (e) { await s.close(); throw e; }
  }
  get address() { return `http://127.0.0.1:${this.server.address().port}`; }
  /** Runs something in the page. A step that never ends would hold it for ever. */
  async ask(work, given) {
    if (this.hangs) throw Object.assign(new Error('the page doesn\'t answer any more'), { late: true });
    let late;
    const patience = new Promise((_, fail) => { late = setTimeout(() => { this.hangs = true; fail(Object.assign(new Error(`the page gave no answer for ${PATIENCE} seconds`), { late: true })); }, PATIENCE * 1000); });
    try { return await Promise.race([this.page.evaluate(work, given), patience]); } finally { clearTimeout(late); }
  }
  /** `what`: start, go, draw or look of the page's `window.orc`. Null when the game failed; `problems()` says why. */
  async do(what, ...given) {
    try {
      const r = await this.ask(async ([name, args]) => (await window.orc)[name](...args), [what, given]);
      if (r.wrong) { this.found.push(r.wrong); this.stands = false; return null; }
      return r.ok ?? true;
    } catch (e) {
      if (!e.late) throw e;
      this.stands = false;
      this.found.push({ kind: 'game', text: `${e.message}: a step or a picture doesn't end`, fix: 'Look for a loop that never ends. `orc play` names the step.' });
      return null;
    }
  }
  /** Begins a fresh play in this same page, clearing GPU objects, words and previous problems. */
  async reset(play) {
    this.found.length = 0;
    this.stands = true;
    return this.do('again', { ...play, fresh: true });
  }
  async problems() {
    const own = this.stands === undefined ? [] : await this.ask(() => window.orc.then((x) => x.problems)).catch(() => []);
    // A shader with a mistake makes everything that uses it invalid: the mistake alone is what to mend.
    const all = [...own, ...this.found], shader = all.some((p) => p.kind === 'shader'), follows = (p) => shader && p.kind === 'card' && /due to a previous error|CreateShaderModule/.test(p.text);
    const needsSnap = all.some((p) => p.memory || p.lost);
    const snapshot = needsSnap && this.stands !== undefined ? await this.ask(() => window.orc.then((x) => x.snapshot?.())).catch(() => null) : null;
    const seen = new Set(), out = [];
    for (const p of all.filter((x) => !follows(x))) {
      const key = `${p.kind} ${p.text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      // Why a file isn't there is said in the same words as for a play, so orc check says it once.
      const name = p.kind === 'file' && this.game ? /^assets\/(.*) didn't come$/.exec(p.text)?.[1] : null, files = name && reader(this.game);
      if (files && !files.read(name)) { out.push({ kind: p.kind, ...files.problems()[0] }); continue; }
      const where = p.kind === 'shader' ? sourceOf(this.game, p.near) ?? `a shader, line ${p.line}` : undefined;
      const { what, fix } = enrichMemoryProblem(p, { snapshot, game: this.game, level: this.level ?? 'medium' });
      out.push({ kind: p.kind, ...(where && { where }), what, fix });
    }
    return out;
  }
  async picture() { return this.page.screenshot({ type: 'png', timeout: PATIENCE * 1000 }); }
  /** The same without the words and boxes on top: they would hide that there is nothing under them. */
  async bare() {
    const words = (v) => this.ask((v) => { document.querySelector('#words').style.visibility = v; }, v);
    await words('hidden');
    try { return await this.picture(); } finally { await words(''); }
  }
  /** Texts that run out of the box they begin in, or out of the picture: { says, over, box }, `over` in hundredths of the picture's shorter side.
   *  Measured where they are drawn, with the real letters. */
  async overrun() {
    return this.ask(() => {
      const unit = Math.min(innerWidth, innerHeight) / 100, boxes = [], out = [], clear = (colour) => /, 0\)$/.test(colour);
      for (const e of document.querySelector('#words').children) {
        const r = e.getBoundingClientRect(), look = getComputedStyle(e);
        if (e.classList.contains('image') || e.classList.contains('icon')) {
          if (r.width <= 0 || r.height <= 0) continue;
          const over = Math.max(-r.left, r.right - innerWidth, -r.top, r.bottom - innerHeight) / unit;
          if (over > 0.3) out.push({ says: e.dataset.file ?? 'icon', over: Math.round(over * 10) / 10, box: false, kind: e.classList.contains('image') ? 'image' : 'icon' });
          continue;
        }
        if (!e.classList.contains('text')) { if (!clear(look.backgroundColor)) boxes.push(r); continue; }
        if (clear(look.color) || !e.textContent.trim()) continue;
        // The end that the game fixed: the right one, the middle or the left one.
        const end = e.style.right ? 'right' : e.style.transform.startsWith('translate(-50%') ? 'middle' : 'left', x = end === 'middle' ? (r.left + r.right) / 2 : r[end], y = (r.top + r.bottom) / 2, hair = unit / 20;
        // Words that only touch a box, as a name beside its key, don't begin in it.
        const under = boxes.filter((b) => b.height >= r.height * 0.9 && (end === 'left' ? x > b.left - hair : x > b.left + hair) && (end === 'right' ? x < b.right + hair : x < b.right - hair) && y >= b.top && y <= b.bottom);
        // The full part of a bar lies on the whole bar: what is written there belongs to the whole one.
        const box = under.findLast((b, i) => !under.slice(0, i).some((u) => Math.abs(u.top - b.top) < unit && Math.abs(u.bottom - b.bottom) < unit && u.width > b.width));
        const past = (left, right) => Math.max(left - r.left, r.right - right) / unit, outside = past(0, innerWidth), gone = outside > 0.3, over = gone ? outside : box ? past(box.left, box.right) : 0;
        if (over > 0.3) out.push({ says: e.textContent, over: Math.round(over * 10) / 10, box: !gone });
      }
      return out;
    });
  }
  /** A second page for work with pictures. */
  serves = true;
  async desk() {
    if (!this.table) { this.table = await this.browser.newPage(); this.table.on('crash', () => { this.gone = true; }); }
    if (this.table.url() === 'about:blank' && this.serves) await this.table.goto(`${this.address}/blank`);
    return this.table;
  }
  /** How much there is to see: the colours of a picture and the share of the one there is most of. */
  async colours(png) {
    return (await this.desk()).evaluate(async (b64) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))])), { width, height } = image;
      const c = new OffscreenCanvas(width, height).getContext('2d');
      c.drawImage(image, 0, 0);
      const count = new Map();
      for (const p of new Uint32Array(c.getImageData(0, 0, width, height).data.buffer)) count.set(p, (count.get(p) ?? 0) + 1);
      const [p, n] = [...count].reduce((a, b) => (b[1] > a[1] ? b : a));
      return { colours: count.size, most: `#${[p & 255, (p >> 8) & 255, (p >> 16) & 255].map((x) => x.toString(16).padStart(2, '0')).join('')}`, share: Math.round(n / (width * height) * 1000) / 1000 };
    }, png.toString('base64'));
  }
  /** The share of places at which two pictures of one size differ. */
  async differ(a, b) {
    return (await this.desk()).evaluate(async (both) => {
      const [x, y] = await Promise.all(both.map(async (b64) => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))])), c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; }));
      let n = 0;
      for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 12) n += 1;
      return n / (x.length / 4);
    }, [a.toString('base64'), b.toString('base64')]);
  }
  /** A picture's points in a small size that keeps its shape: { data, width, height, clear }, four bytes each, `clear` the share that is see-through.
   *  The bytes go into the browser's own page and nowhere else. */
  async small(bytes, type, points) {
    const r = await (await this.desk()).evaluate(async ({ b64, type, points }) => {
      let image;
      try { image = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type })); } catch (e) { return { error: e?.message || 'it could not be opened' }; }
      try {
        // a long strip is made no longer than this, whatever its other side is
        const k = Math.min(Math.sqrt(points / (image.width * image.height)), 2048 / Math.max(image.width, image.height)), width = Math.max(16, Math.round(image.width * k)), height = Math.max(16, Math.round(image.height * k));
        const c = new OffscreenCanvas(width, height).getContext('2d', { colorSpace: 'srgb' });
        c.imageSmoothingQuality = 'high';
        c.drawImage(image, 0, 0, width, height);
        const seen = c.getImageData(0, 0, width, height).data;
        let clear = 0;
        for (let i = 3; i < seen.length; i += 4) if (seen[i] < 250) clear++;
        c.globalCompositeOperation = 'destination-over';
        c.fillStyle = '#000';
        c.fillRect(0, 0, width, height);
        const data = c.getImageData(0, 0, width, height).data;
        let s = '';
        for (let i = 0; i < data.length; i += 32768) s += String.fromCharCode(...data.subarray(i, i + 32768));
        return { b64: btoa(s), width, height, clear: clear / (width * height) };
      } finally { image.close(); }
    }, { b64: Buffer.from(bytes).toString('base64'), type, points });
    return r.error ? r : { data: Buffer.from(r.b64, 'base64'), width: r.width, height: r.height, clear: r.clear };
  }
  /** Compares rendered PNG `a` against baseline PNG `b`, validating headers before decode and optionally writing an amplified diff PNG. */
  async compare(a, b, { writeDiff = false } = {}) {
    const ha = validatePngBuffer(a, 'the rendered picture');
    if (ha.error) return { error: ha.error };
    const hb = validatePngBuffer(b, 'the baseline PNG');
    if (hb.error) return { error: hb.error };
    if (ha.width !== hb.width || ha.height !== hb.height) {
      return { sizeMismatch: { rendered: [ha.width, ha.height], baseline: [hb.width, hb.height] } };
    }
    const res = await (await this.desk()).evaluate(async ({ aB64, bB64, width, height, tol, tile, writeDiff }) => {
      const decode = async (b64, label) => {
        const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        let img;
        try { img = await createImageBitmap(new Blob([bin], { type: 'image/png' })); } catch (e) { throw new Error(`${label} could not be decoded as PNG: ${e?.message || 'decode failed'}`); }
        try {
          if (img.width !== width || img.height !== height) throw new Error(`${label} decoded to ${img.width} x ${img.height}, expected ${width} x ${height}`);
          const c = new OffscreenCanvas(width, height).getContext('2d');
          c.drawImage(img, 0, 0);
          return c.getImageData(0, 0, width, height).data;
        } finally { img.close?.(); }
      };
      try {
        const [x, y] = await Promise.all([decode(aB64, 'the rendered picture'), decode(bB64, 'the baseline PNG')]);
        const totalPixels = width * height;
        let changedPixels = 0, maxChannelDelta = 0;
        const diffData = writeDiff ? new Uint8ClampedArray(x.length) : null;
        const cols = Math.ceil(width / tile);
        const tileCounts = new Array(cols * Math.ceil(height / tile)).fill(0);
        for (let i = 0; i < x.length; i += 4) {
          const dr = Math.abs(x[i] - y[i]), dg = Math.abs(x[i + 1] - y[i + 1]), db = Math.abs(x[i + 2] - y[i + 2]), da = Math.abs(x[i + 3] - y[i + 3]);
          const chMax = Math.max(dr, dg, db, da);
          if (chMax > maxChannelDelta) maxChannelDelta = chMax;
          const changed = dr + dg + db > tol;
          if (changed) {
            changedPixels += 1;
            const p = i / 4;
            tileCounts[Math.floor(Math.floor(p / width) / tile) * cols + Math.floor((p % width) / tile)] += 1;
          }
          if (diffData) {
            if (changed) {
              diffData[i] = 255;
              diffData[i + 1] = Math.max(0, 64 - Math.floor(Math.max(dr, dg, db) / 4));
              diffData[i + 2] = Math.min(255, 110 + Math.max(dr, dg, db) * 2);
              diffData[i + 3] = 255;
            } else {
              const luma = Math.round((x[i] * 0.299 + x[i + 1] * 0.587 + x[i + 2] * 0.114) * 0.35);
              diffData[i] = luma; diffData[i + 1] = luma; diffData[i + 2] = luma; diffData[i + 3] = 255;
            }
          }
        }
        let diffB64 = null;
        if (diffData) {
          const canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d');
          ctx.putImageData(new ImageData(diffData, width, height), 0, 0);
          const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
          let s = '';
          for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
          diffB64 = btoa(s);
        }
        return { width, height, diffFraction: totalPixels > 0 ? changedPixels / totalPixels : 0, changedPixels, totalPixels, maxChannelDelta, tileCounts, diffB64 };
      } catch (e) {
        return { error: e?.message || String(e) };
      }
    }, { aB64: a.toString('base64'), bB64: b.toString('base64'), width: ha.width, height: ha.height, tol: PIXEL_TOLERANCE, tile: TILE, writeDiff });
    if (res.error) return res;
    const { diffB64, ...metrics } = res;
    return { ...metrics, ...(diffB64 && { diffPng: Buffer.from(diffB64, 'base64') }) };
  }
  /** Renders 2D X-ray debug wireframes, light markers, and a legend onto a rendered PNG. */
  async debugOverlay(png, drawList) {
    const b64 = await (await this.desk()).evaluate(async ({ pngB64, drawList }) => {
      const bin = Uint8Array.from(atob(pngB64), (c) => c.charCodeAt(0));
      const img = await createImageBitmap(new Blob([bin], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(img.width, img.height), ctx = canvas.getContext('2d');
      try { ctx.drawImage(img, 0, 0); } finally { img.close?.(); }
      ctx.lineCap = 'round';
      for (const s of drawList.segments ?? []) {
        ctx.save();
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.width ?? 1.5;
        ctx.setLineDash(s.dash ?? []);
        ctx.beginPath();
        ctx.moveTo(s.x0, s.y0);
        ctx.lineTo(s.x1, s.y1);
        ctx.stroke();
        ctx.restore();
      }
      ctx.font = 'bold 12px monospace';
      for (const m of drawList.markers ?? []) {
        if (m.dot) {
          ctx.fillStyle = m.color;
          ctx.beginPath();
          ctx.arc(m.x, m.y, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#000c';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        if (m.label) {
          const tx = m.x + (m.dot ? 7 : 0), ty = m.y + (m.dot ? 4 : 0);
          const tw = ctx.measureText(m.label).width;
          ctx.fillStyle = '#000b';
          ctx.fillRect(tx - 3, ty - 11, tw + 6, 15);
          ctx.fillStyle = m.color;
          ctx.fillText(m.label, tx, ty);
        }
      }
      if (drawList.legend?.length) {
        ctx.font = '12px monospace';
        const pad = 8, lineH = 17;
        const maxW = Math.max(...drawList.legend.map((l) => ctx.measureText(l.text).width)) + 26;
        const boxH = pad * 2 + drawList.legend.length * lineH;
        ctx.fillStyle = '#0b0d12cc';
        ctx.fillRect(10, 10, maxW + pad, boxH);
        ctx.strokeStyle = '#ffffff33';
        ctx.lineWidth = 1;
        ctx.strokeRect(10.5, 10.5, maxW + pad - 1, boxH - 1);
        drawList.legend.forEach((l, idx) => {
          const y = 10 + pad + idx * lineH + 12;
          ctx.fillStyle = l.color;
          ctx.fillRect(18, y - 9, 10, 10);
          ctx.fillStyle = '#f1f3f5';
          ctx.fillText(l.text, 34, y);
        });
      }
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let s = '';
      for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(s);
    }, { pngB64: png.toString('base64'), drawList });
    return Buffer.from(b64, 'base64');
  }
  /** Several pictures on one sheet, each with its step on it. One that is null leaves its place empty. */
  async sheet(pictures, { width, height, columns }) {
    const b64 = await (await this.desk()).evaluate(async ({ all, width, height, columns }) => {
      const c = new OffscreenCanvas(columns * (width + 4) - 4, Math.ceil(all.length / columns) * (height + 4) - 4), g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      for (const [i, p] of all.entries()) {
        if (!p) continue;
        const x = (i % columns) * (width + 4), y = Math.floor(i / columns) * (height + 4);
        g.drawImage(await createImageBitmap(new Blob([Uint8Array.from(atob(p.png), (ch) => ch.charCodeAt(0))])), x, y);
        g.font = '14px sans-serif';
        g.fillStyle = '#000c';
        g.fillRect(x, y + height - 20, g.measureText(p.label).width + 12, 20);
        g.fillStyle = '#fff';
        g.fillText(p.label, x + 6, y + height - 6);
      }
      const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let s = '';
      for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(s);
    }, { all: pictures.map((p) => p && ({ png: p.png.toString('base64'), label: p.label })), width, height, columns });
    return Buffer.from(b64, 'base64');
  }
  /** Begins a film: { add(png), end() }. Both give the coded pictures that are ready since the last call, for webm.mjs. */
  async film({ width, height, rate }) {
    const desk = await this.desk();
    const can = await desk.evaluate(async ({ width, height, rate }) => {
      const config = { codec: 'vp8', width, height, bitrate: Math.max(1e6, width * height * rate * 0.15), framerate: rate };
      if (!globalThis.VideoEncoder || !(await VideoEncoder.isConfigSupported(config)).supported) return false;
      const film = { out: [], n: 0, wrong: null };
      film.coder = new VideoEncoder({ output: (chunk) => { const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); film.out.push({ at: Math.round(chunk.timestamp / 1000), key: chunk.type === 'key', data: btoa(s) }); }, error: (e) => { film.wrong = e.message; } });
      film.coder.configure(config);
      globalThis.film = Object.assign(film, { rate });
      return true;
    }, { width, height, rate });
    if (!can) throw stopped('this browser can\'t write films', 'Run: orc doctor --install. Or use --strip.');
    const ready = (out) => out.map((p) => ({ ...p, data: Buffer.from(p.data, 'base64') }));
    return {
      add: async (png) => ready(await desk.evaluate(async (b64) => {
        const f = globalThis.film, image = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
        const frame = new VideoFrame(image, { timestamp: Math.round(f.n * 1e6 / f.rate) });
        f.coder.encode(frame, { keyFrame: f.n % (f.rate * 4) === 0 });
        frame.close();
        f.n += 1;
        return f.out.splice(0);
      }, png.toString('base64'))),
      end: async () => {
        const r = await desk.evaluate(async () => { const f = globalThis.film; await f.coder.flush().catch((e) => { f.wrong ??= e.message; }); return { out: f.out, wrong: f.wrong }; });
        if (r.wrong) throw stopped(`the film could not be written: ${r.wrong}`, 'Use --strip.');
        return ready(r.out);
      },
    };
  }
  /** Renders and encodes the recorded film sound window offline as Opus packets for webm.mjs. */
  async mixAudio({ begin, duration }) {
    const r = await this.do('mixAudio', { begin, duration });
    if (!r) return null;
    return {
      ...r,
      codecPrivate: r.codecPrivate ? Buffer.from(r.codecPrivate, 'base64') : null,
      packets: r.packets.map((p) => ({ at: p.at, data: Buffer.from(p.data, 'base64') })),
    };
  }
  async close() {
    this.server?.close();
    this.server?.closeAllConnections();
    // A page that hangs may keep the browser from closing itself. It gets a moment, and then orc ends all the same:
    // Playwright ends its browser together with this process.
    let late;
    const enough = new Promise((done) => { late = setTimeout(done, this.hangs ? 500 : 5000); });
    await Promise.race([this.browser?.close().catch(() => {}), enough]);
    clearTimeout(late);
    // Only if something still keeps orc open by then: its answer is written, and Playwright ends its browser with it.
    if (this.hangs) setTimeout(() => process.exit(), 3000).unref();
  }
}
