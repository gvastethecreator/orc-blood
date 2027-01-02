// Stands before main.js, for what main.js can't say itself: when one of its parts doesn't come, because the connection broke off or the computer changed its
// network, not a line of it runs, and the page would stay black without a word. Then the page is loaded once more by itself, and if that doesn't help it says so.
// First it asks whether its own address still answers: where the line is gone, loading anew would take away the page, too. `navigator.onLine` can't tell that: it
// says no on a computer without a network, where a game at 127.0.0.1 comes all the same.
// The tools (?tool) see to it themselves, and a page in one file has nothing to wait for.
addEventListener('error', ({ target }) => {
  if (target?.localName !== 'script' || target.type !== 'module' || new URLSearchParams(location.search).has('tool')) return;
  // A page that was loaded anew knows that itself, so nothing has to be written down. Where a browser doesn't tell, it isn't loaded again, or it could go round for ever.
  const how = performance.getEntriesByType('navigation')[0]?.type;
  if (!how || how === 'reload') { say(); return; }
  // An answer may take a while, or never come: after a second and a half there are words for it, and after nine and a half it's given up.
  const end = new AbortController();
  setTimeout(() => fetch(location.href, { cache: 'no-store', signal: end.signal }).then((r) => (r.ok ? location.reload() : say()), say), 500);
  setTimeout(wait, 1500);
  setTimeout(() => end.abort(), 9500);
}, true);
function wait() {
  if (!document.querySelector('#stop').hidden) return;
  const page = document.createElement('div');
  page.id = 'loading';
  page.setAttribute('role', 'status');
  page.textContent = 'A part of this page didn’t come. Trying again …';
  page.style.cssText = 'position:fixed;inset:0;display:grid;place-content:center;padding:16px;text-align:center;background:#07080c;color:#c9ced8;font-size:22px';
  document.querySelector('#stop').before(page);
}
function say() {
  document.querySelector('#loading')?.remove();
  const stop = document.querySelector('#stop'), again = document.createElement('button');
  stop.querySelector('h1').textContent = 'This page didn’t load completely';
  stop.querySelector('p').textContent = 'The connection broke off before all of it was here. Check your internet connection, then load the page again.';
  again.textContent = 'Load again';
  again.onclick = () => location.reload();
  stop.appendChild(document.createElement('div')).appendChild(again);
  stop.hidden = false;
  again.focus();
}
