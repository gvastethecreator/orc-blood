// What a player reads where the browser or the device can't draw the game: what helps there, in one sentence. Pure JS (no DOM).
// It goes by the kind of device and by what is missing, never by a version in the browser's name: those are frozen in many browsers.

/** Whether it is a phone, a tablet or a headset. An iPad calls itself a Mac, and no Mac has a screen to touch. */
export const handheld = ({ ua = '', touch = 0 }) => /iPhone|iPod|iPad|Android|Quest|OculusBrowser/.test(ua) || (/Macintosh/.test(ua) && touch > 1);

/** `ua`, `touch`: navigator.userAgent and navigator.maxTouchPoints. `none`: the browser has no WebGPU at all; else it has it and finds nothing to draw with. */
export function cannotDraw({ ua = '', touch = 0, none = true } = {}) {
  // An iPad calls itself a Mac, and no Mac has a screen to touch. A Quest calls itself Linux, or Android.
  const mac = /Macintosh/.test(ua), ipad = /iPad/.test(ua) || (mac && touch > 1), iphone = /iPhone|iPod/.test(ua), android = /Android/.test(ua);
  const headset = /Quest|OculusBrowser/.test(ua), chromebook = /CrOS/.test(ua);
  if (!none) {
    if (handheld({ ua, touch })) return `This device can’t run the game yet: open this page on ${headset ? 'a computer.' : 'a newer one, or on a computer.'}`;
    const linux = /Linux/.test(ua) ? ' On Linux, Chrome may also need this: open chrome://flags, set “Unsafe WebGPU Support” and “Vulkan” to Enabled, and start it again.' : '';
    // On these two the driver comes with the system.
    const last = mac ? 'macOS' : chromebook ? 'ChromeOS' : 'the graphics driver';
    return `Your browser finds no graphics card that it may use: turn on hardware acceleration (also called graphics acceleration) in its settings and start it again.${linux} If that doesn’t help, bring ${last} up to date.`;
  }
  // Every browser there draws with the system's own engine, so another one doesn't help.
  if (ipad || iphone) return `This game needs ${ipad ? 'iPadOS' : 'iOS'} 26 or newer: look under Settings, General, Software Update, and if it isn’t offered there, this device can’t run the game yet.`;
  if (headset) return 'This browser can’t draw the game yet: bring the headset up to date, or open this page on a computer.';
  if (android) return 'This browser can’t draw the game yet: open this page in the newest Chrome.';
  if (chromebook) return 'This browser has no WebGPU, which the game needs: bring ChromeOS up to date, or open this page on another computer.';
  return `This browser has no WebGPU, which the game needs: open this page in a current Chrome or Edge${mac ? ', or in Safari on macOS 26 or newer.' : /Windows/.test(ua) ? ', on Windows 10 or newer.' : '.'}`;
}

/** The stop page where the browser has WebGPU and gives no card, also when asked again: { title, text }. `seen` and `name` come from card.js.
 *  `later`: whether the page tries once more by itself. */
export function noCard({ ua = '', touch = 0, seen = 'none', name = null, later = false } = {}) {
  const general = cannotDraw({ ua, touch, none: false });
  // A phone, a tablet or a headset has neither settings nor a driver to look after.
  if (/^This device/.test(general)) return { title: 'This game can’t start here', text: general };
  const mac = /Macintosh/.test(ua), chromebook = /CrOS/.test(ua), linux = /Linux/.test(ua) && /Chrome\//.test(ua);
  const again = 'Close the browser completely and open it again.', fresh = `bring the browser and ${mac ? 'macOS' : chromebook ? 'ChromeOS' : 'the graphics driver'} up to date`, soon = later ? ' This page tries once more by itself in two minutes.' : '';
  if (seen === 'held') {
    return {
      title: 'Your browser keeps the graphics card to itself',
      text: `It sees ${name ? `the card (${name})` : 'a card'} and doesn’t let the game use it. ${linux ? `On Linux, Chrome may need two switches for that: open chrome://flags and set “Unsafe WebGPU Support” and “Vulkan” to Enabled. If they are, it helps after a crash to close the browser completely and open it again.` : `That often happens after a crash. ${again} If you still see this, ${fresh}.`}${soon}`,
    };
  }
  if (seen === 'soft') return { title: 'Your browser draws without the graphics card', text: `That often happens after a crash. ${again} If you still see this, turn on hardware acceleration (also called graphics acceleration) in its settings.${soon}` };
  return { title: 'Your browser finds no graphics card', text: `After a crash it may keep the card back for two minutes. If it stays like this, close the browser completely and open it again, turn on hardware acceleration (also called graphics acceleration) in its settings, and ${fresh}. A remote or virtual computer may have no card at all.${soon}` };
}
