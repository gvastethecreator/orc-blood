// Says at the end of a round which tests took longest, and warns of each that everybody waits for. It never makes a round fail.
// For tools/test-cli.mjs, and for what `blood test --slowest` says.
/** Seconds after which one test is slow. One that has to be: split it, or let it do less of the same. */
export const SLOW = 20;
const MOST = 5;

/** How many test files of `orc` run at once: as many as node starts by itself, one fewer than the cores, and never more than eight. Each file starts compilers and
 *  browsers of its own. Measured on 1 January 2027, all 77 files, on 32 cores: 8 at once 545 s, 12 560 s, 31 568 and 576 s, and with 31 half as many tests again took
 *  20 s or more. On 8 cores 7 at once took 758 s and 2 took 1225 s: so few cores keep what node does. */
export const atOnce = (cores) => Math.max(1, Math.min(8, cores - 1));

/** `all`: { name, seconds, where? }. The lines to show, the slowest first. */
export function slowest(all, slow = SLOW) {
  const list = all.filter((t) => t.seconds >= 1).toSorted((a, b) => b.seconds - a.seconds), late = list.filter((t) => t.seconds >= slow), one = (t) => `${t.seconds.toFixed(1).padStart(7)} s  ${t.name}${t.where ? ` (${t.where})` : ''}`;
  if (!list.length) return [];
  return ['The slowest tests:', ...list.slice(0, Math.max(MOST, late.length)).map(one), ...(late.length ? [`WARNING  ${late.length === 1 ? 'One of them takes' : `${late.length} of them take`} ${slow} s or more. Everybody waits for that in every round: split it, or let it do less.`] : [])];
}

/** What `blood test --slowest N` writes at its end, as such a list. */
export function fromBlood(text) {
  const from = text.lastIndexOf('slowest tests ');
  return from < 0 ? [] : [...text.slice(from).matchAll(/^ +(\d+(?:\.\d+)?) (ms|s) +(\S.*)$/gm)].map(([, n, unit, name]) => ({ name, seconds: Number(n) / (unit === 'ms' ? 1000 : 1) }));
}

/** The same words without that list. Whatever stands after it stays. */
export const withoutSlowest = (text) => text.replace(/^slowest tests .*\n?(?: +\d+(?:\.\d+)? (?:ms|s) +\S.*(?:\n|$))*/gm, '');
