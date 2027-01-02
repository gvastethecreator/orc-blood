// How the page comes to a graphics card. A browser often gives none only for a moment: its graphics process crashed and is just starting again.
// So a "no" is asked about again, and only then the page looks what the browser has at all, for the words on the stop page.

/** Milliseconds before each further question: about five seconds in all. */
export const PAUSES = [300, 700, 1500, 2500];
/** After repeated crashes Chrome keeps the card from an address for two minutes (kBlockedDomainExpirationPeriod in its gpu_data_manager_impl_private.cc). */
export const LATER = 125000;
/** The feature that makes a card found for the older mode a full one. */
const FULL = 'core-features-and-limits';

/** One question. Gives { adapter, older, wants }: `older` is what older.js has where the chip can't do more, `wants` goes to requestDevice. Null: there is none now. */
async function round(gpu, ask, older) {
  const adapter = await gpu.requestAdapter(ask);
  if (adapter) return { adapter, older: null, wants: {} };
  // At once and not after the pauses, or every older phone would wait for nothing.
  const mode = await older(), found = await mode?.findOlder(ask) ?? null;
  if (!found) return null;
  // The browser was only just coming back: this chip can do everything, and it isn't to end in the older mode for that.
  return found.features.has(FULL) ? { adapter: found, older: null, wants: { requiredFeatures: [FULL] } } : { adapter: found, older: mode, wants: mode.olderLimits(found) ?? {} };
}

/** Asks for a card and its device until there is one, or the pauses are used up. `older()` gives older.js, or null where the page goes without.
 *  `extra`: a feature that is nice to have. Gives { adapter, device, older }, or null when the browser has no card for the page. */
export async function findCard(gpu, ask, { older, extra = null, pauses = [], wait = (ms) => new Promise((done) => { setTimeout(done, ms); }), on = () => true }) {
  for (let n = 0; ; n++) {
    let fault = null;
    try {
      const found = await round(gpu, ask, older);
      if (found) {
        const { adapter, wants } = found, make = (o) => adapter.requestDevice(o), more = extra && adapter.features.has(extra);
        const device = await (more ? make({ ...wants, requiredFeatures: [...wants.requiredFeatures ?? [], extra] }).catch(() => make(wants)) : make(wants));
        return { adapter, device, older: found.older };
      }
    } catch (e) { fault = e; }      // the process can also go between the card and its device
    if (n >= pauses.length || !on()) { if (fault) throw fault; return null; }
    await wait(pauses[n]);
  }
}

/** The name of a card as people know it, out of what WebGL says. Null when there is none in it, or only that of the processor that the card is a part of. */
export function cardName(text) {
  const inside = /^ANGLE \([^,]*, (.*)\)$/.exec(text)?.[1] ?? text;
  const name = inside.replace(/^ANGLE Metal Renderer: /, '').replace(/^Vulkan [\d.]+ \((.*)$/, '$1').replace(/^Mesa /, '').replace(/\((?:TM|R)\)/gi, '').split(/ \(|, |\/| Direct3D| OpenGL|\)/)[0].trim();
  return /[a-z]/i.test(name) && !/^(?:ANGLE|WebKit WebGL|Mozilla|Generic Renderer)$|\bProcessor\b/i.test(name) ? name.slice(0, 60) : null;
}

/** What the browser has for the page when WebGPU has nothing. { seen: 'held', name }: a real card, which it keeps to itself. 'soft': it draws without one. 'none': nothing at all. */
export function lookedFor(canvas = document.createElement('canvas')) {
  let gl = null;
  try { gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl'); } catch { /* then there is none */ }
  if (!gl) return { seen: 'none', name: null };
  try {
    const more = gl.getExtension('WEBGL_debug_renderer_info'), text = String(gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    return /swiftshader|llvmpipe|softpipe|swrast|basic render|software/i.test(text) ? { seen: 'soft', name: null } : { seen: 'held', name: cardName(text) };
  } catch { return { seen: 'none', name: null }; } finally { gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}

/** What may lie before the card, in milliseconds of its work: two pictures at 60 a second. Counted in time and not in pictures, or a quick screen with 144 a
 *  second would lose some: there the third is due before the browser has passed on that the first is done. */
const AHEAD = 34;
/** When the oldest has been on its way for so long, the card has become slow, whatever it took for the ones before. A quick one is asked and heard well within that. */
const OLDEST = 50;
/** A card that has said nothing for so long gets its next picture all the same. */
const SILENT = 4000;

/** What is on its way to the card. Nothing else stops a page from handing over more than a slow one can do, and then each picture waits for all that lie before
 *  it: on a small chip more than half a second. The turn that finds it full draws nothing. That costs hardly a picture, for the card shows no more anyway. */
export class Ahead {
  constructor(now = () => performance.now()) { this.now = now; this.way = []; this.heard = 0; this.took = []; }
  full() {
    const now = this.now();
    if (this.way.length < 2) return false;
    // what the card needs for one: the least of the last three, so that one that was late for another reason costs nothing
    const each = this.took.length ? Math.min(...this.took) : (now - this.way[0]) / 2;
    if (this.way.length * each <= AHEAD && now - this.way[0] <= OLDEST) return false;
    if (now - Math.max(this.heard, this.way.at(-1)) < SILENT) return true;
    this.way = [];
    return false;
  }
  /** One more is on its way. Gives what to call when it is done. */
  sent() {
    const way = this.way, at = this.now();
    way.push(at);
    return () => {
      const i = way.indexOf(at), now = this.now();
      // an answer to what nobody waits for any more
      if (way !== this.way || i < 0) return;
      way.splice(0, i + 1);
      // it began when the one before it was done
      this.took = [...this.took.slice(-2), now - Math.max(at, this.heard)];
      this.heard = now;
    };
  }
}
