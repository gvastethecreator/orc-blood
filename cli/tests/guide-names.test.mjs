// Every name of the engine that its guides use has to exist in its code. 0.6.0's guide told games to use two fields that kit.Picture didn't have.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const REPO = path.join(import.meta.dirname, '../..');
const read = (f) => fs.readFileSync(path.join(REPO, f), 'utf8');
const inside = (dir, deep) => fs.readdirSync(path.join(REPO, dir), { withFileTypes: true }).flatMap((e) => {
  const f = `${dir}/${e.name}`;
  if (e.isDirectory()) return !deep || ['build', 'example', 'node_modules'].includes(e.name) || e.name.startsWith('.') ? [] : inside(f, deep);
  return e.name.endsWith('.blood') && !/(_tests|^shader)\.blood$/.test(e.name) ? [f] : [];
});

/// What a game may use of these files. `tops`: what a package gives, by its name. `members`: fields with their type, calls and variants, by the
/// type they belong to. `said`: all that may stand behind a dot. What isn't `pub` is left out: Blood refuses it in a game.
function names(files) {
  const tops = {}, members = {}, said = new Set(), dotted = new Set(), hidden = new Set();
  const put = (open, type, name, is = '') => { if (open) { (members[type] ??= new Map()).set(name, is); said.add(name); } else hidden.add(name); };
  for (const f of files) {
    const code = read(f).replace(/\/\/.*$/gm, '');
    const top = tops[/^namespace ([\w.]+)/m.exec(code)?.[1].split('.').pop()] ??= new Set();
    for (const [, name] of code.matchAll(/^pub (?:fn|const|struct|enum|type|trait|resource(?: \w+)?|\w+ fn) (\w+)\b(?!\.)/gm)) { top.add(name); said.add(name); }
    for (const [, open, type, name] of code.matchAll(/^(pub )?(?:\w+ )?fn (\w+)\.(\w+)/gm)) put(open, type, name);
    // on one line, or on several with each field on its own
    for (const [, open, kind, type, short, long] of code.matchAll(/^(pub )?(?:priv )?(struct|enum) (\w+)[^{\n]*\{(?:([^\n]*)\}$|\n([\s\S]*?)^\})/gm)) {
      const body = short ?? long;
      if (open) members[type] ??= new Map();
      // a variant, and not what it carries
      if (kind === 'enum') for (const [name] of bare(body).matchAll(/\b[A-Z]\w*\b/g)) put(open, type, name);
      else for (const [, its, name, is] of body.matchAll(short === undefined ? /^ {4}(pub )?(?:priv )?(\w+)\s*: *(?:Option<)?(\w*)/gm : /(?:^|,)\s*(pub )?(?:priv )?(\w+)\s*: *(?:Option<)?(\w*)/g)) put(open && its, type, name, is);
    }
    for (const [, name] of code.matchAll(/\.(\w+)/g)) dotted.add(name);
  }
  // the rest that the engine's own code says behind a dot is Blood's: `len`, `push`
  for (const name of dotted) if (!hidden.has(name)) said.add(name);
  return { tops, members, said };
}
/// Without what stands in brackets, however deep.
function bare(text) {
  for (let was; was !== text;) { was = text; text = text.replace(/\([^()]*\)|\[[^[\]]*\]|\{[^{}]*\}/g, ''); }
  return text;
}

/// What the code in a guide names and the engine doesn't have. `every`: also whatever else stands behind a dot, for a guide that shows nothing but Blood.
function missing(text, { tops, members, said }, every = false) {
  const bits = [...text.matchAll(/^```blood\n([\s\S]*?)^```/gm), ...text.replace(/^```[\s\S]*?^```/gm, (c) => c.replace(/[^\n]/g, ' ')).matchAll(/`([^`\n]+)`/g)];
  const plain = bits.map((m) => m[1].replace(/\/\/.*$/gm, '').replace(/"[^"\n]*"/g, '""')), wrong = new Set();
  // a game's own fields, as the examples name them
  const own = new Set(plain.flatMap((c) => [...c.matchAll(/\b(\w+):/g)].map((m) => m[1])));
  for (const code of plain) {
    for (const [all, of, name] of code.matchAll(/(?<![\w./])(\w+)\.(\w+)/g)) {
      if (of === 'p') continue;
      const known = tops[of] ?? members[of];
      if (known && !known.has(name) && !FILES.test(name)) wrong.add(all);
    }
    // `p` is the kit.Picture that `draw` fills in, everywhere in the guides. From there on every field says what it is itself.
    for (const [, all] of code.matchAll(/(?<![\w./])p((?:\.\w+)+)/g)) {
      let type = 'Picture', sofar = 'p';
      for (const name of all.slice(1).split('.')) {
        sofar += `.${name}`;
        if (!members[type]) break;
        if (!members[type].has(name)) { wrong.add(sofar); break; }
        type = members[type].get(name);
      }
    }
    // from the innermost outwards, so that what stands in a field doesn't hide the fields around it
    for (let rest = code, was; was !== rest;) {
      was = rest;
      rest = rest.replace(/(?:\b([A-Z]\w*) )?\{([^{}]*)\}/g, (_, type, fields) => {
        if (members[type]) for (const [, name] of bare(fields).matchAll(/(?:^|[,;\n])\s*(\w+):/g)) if (!members[type].has(name)) wrong.add(`${type} { ${name} }`);
        return '';
      });
    }
    // not behind `g`, the game's own state, nor behind one out of its lists (`for w in g.guards`), and not in a path
    const mine = new Set(['g', ...[...code.matchAll(/\bfor (\w+) in g\./g)].map((m) => m[1])]);
    if (every) for (const { 0: all, 1: name, index } of code.matchAll(/(?<!\w\/)\.([a-zA-Z_]\w*)(?![\w/.-]*\/)/g)) {
      if (mine.has(/(?<!\w|(?<!\.)\.)\w+$/.exec(code.slice(0, index))?.[0])) continue;
      if (!said.has(name) && !own.has(name) && !FILES.test(name) && !PAGE.has(name) && ![...wrong].some((w) => w.endsWith(all))) wrong.add(all);
    }
  }
  return [...wrong];
}
const FILES = /^(blood|md|mjs|js|css|html|svg|sh|txt|glb|play|wasm|wgsl|toml|lock|json|webp|png|jpe?g|ttf|wav|ogg|mp[34])$/;
// what a finished game's page gives to scripts
const PAGE = new Set(['orcSound', 'orcStats', 'orcTook', 'stats']);

// A game sees the kit. Only the guide to a page without it names the packages below.
const engine = names(inside('kit')), below = names([...inside('kit'), ...inside('packages', true)]);

test('every name that the guides use is there in the engine', () => {
  assert.deepEqual(missing(read('kit/README.md'), engine, true), []);
  const more = fs.readdirSync(path.join(REPO, 'skills/orc-blood/references')).filter((f) => f.endsWith('.md')).map((f) => `skills/orc-blood/references/${f}`);
  for (const f of ['README.md', 'docs/AGENTS.template.md', 'docs/looks.md', 'skills/orc-blood/SKILL.md', ...more]) assert.deepEqual(missing(read(f), engine), [], f);
  assert.deepEqual(missing(read('docs/first-page.md'), below), []);
});

/// Rows of one table that begin with the same cell, and headings that stand twice under the same one. Git puts both forms of a line in when two
/// changes meet, without a conflict, and then the older one says something else than the newer.
function twice(text) {
  const seen = new Set(), found = [], above = [];
  let table = 0, before = false;
  const once = (key, name) => { if (seen.has(key)) found.push(name); seen.add(key); };
  for (const line of text.replace(/^```[\s\S]*?^```/gm, '').split('\n')) {
    const row = /^\|((?:\\.|[^|\\])*)\|/.exec(line)?.[1].trim(), head = /^(#+) (.+)/.exec(line);
    if (row !== undefined && !before) table += 1;
    before = row !== undefined;
    if (row && !/^[-:]+$/.test(row)) once(`${table} ${row}`, row);
    if (head) { above.length = head[1].length - 1; above.push(head[2]); once(above.join('\n'), head[2]); }
  }
  return found;
}

test('no row of a table and no heading stands twice in a guide', () => {
  const guides = ['docs', 'skills/orc-blood', 'skills/orc-blood/references'].flatMap((dir) => fs.readdirSync(path.join(REPO, dir)).filter((f) => f.endsWith('.md')).map((f) => `${dir}/${f}`));
  for (const f of ['README.md', 'kit/README.md', 'figure/README.md', 'cli/README.md', 'cli/CONTRACT.md', ...guides]) assert.deepEqual(twice(read(f)), [], f);
  assert.deepEqual(twice('| a | 1 |\n|---|---|\n| `x` | old |\n| y | 2 |\n| `x` | new |\n'), ['`x`']);
  assert.deepEqual(twice('## A\n### How\n## B\n### How\n### How\n'), ['How']);
  // another table, an empty first cell, and what stands in code
  assert.deepEqual(twice('| x | 1 |\n\n| x | 1 |\n|  | 2 |\n|  | 3 |\n```sh\n# a\n# a\n```\n'), []);
});

test('a name that isn\'t there is found, one that is there isn\'t', () => {
  const says = (text) => missing(text, engine, true);
  assert.deepEqual(says('`p.aspect` and `p.no_such_reach = 14.0`'), ['p.aspect', 'p.no_such_reach']);
  assert.deepEqual(says('```blood\nlet w = kit.no_such_thing(1.0)\np.wind = kit.Wind { strong: 0.6, loud: 1.0 }\n```'), ['kit.no_such_thing', 'Wind { loud }']);
  assert.deepEqual(says('`Ways.nowhere(at)`, `p.add(.NoSuchShape)`'), ['Ways.nowhere', '.NoSuchShape']);
  assert.deepEqual(says('`[w.no_such_way for w in walkers]`'), ['.no_such_way']);
  // a field that stands behind another, fields around fields, what is private, what only a package below has
  assert.deepEqual(says('`p.camera.no_such_field = 1.0`, `p.camera.aspect`'), ['p.camera.no_such_field', 'p.camera.aspect']);
  assert.deepEqual(says('`kit.Thing { shape: .Box, at: kit.Vec3 {}, fake_field: 1.0 }`'), ['Thing { fake_field }']);
  assert.deepEqual(says('`kit.Camera { aspect: 1.5 }`, `Ways.goal`, `Ways.room`, `Form.Vec3`'), ['Camera { aspect }', 'Ways.goal', 'Ways.room', 'Form.Vec3']);
  // a game's own state, a file, a remark, words between quotes, a name that only a package below has, what the page gives
  assert.deepEqual(says('`g.my_own.at`, `[w.my_way for w in g.guards]`, `for i in 0..g.doors_of_mine.len() {}`, `kit/ways.blood`, `p.wind = kit.Wind { strong: 0.6 }  // p.nothing`, `kit.Actor.play(mut a, "kit.nothing")`, `sun.x`, `assets/NAME.ttf`, `window.orcStats()`'), []);
});
