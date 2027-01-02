// An agent asks for a look by the name that it knows, and lands on the right call at once: in the guide, in the skill and in orc help.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { looksFor, readLooks } from '../lib/looks.mjs';

const repo = path.join(import.meta.dirname, '../..'), read = (f) => fs.readFileSync(path.join(repo, f), 'utf8');
const orc = (...args) => spawnSync(process.execPath, [path.join(repo, 'cli/orc.mjs'), ...args], { encoding: 'utf8' });
const first = (asked) => looksFor(asked)[0]?.here ?? '';

test('the usual names of a look lead to its call', () => {
  for (const [call, names] of [
    ['p.wet', ['wet asphalt', 'puddle', 'puddles', 'Wet Street', 'neon reflections']],
    ['kit.weather', ['snow', 'rain', 'lightning', 'thunder']],
    ['p.beams', ['volumetric', 'volumetric lighting', 'god ray', 'god rays', 'godrays', 'shaft', 'light shafts', 'sunbeams', 'light through a window']],
    ['p.haze', ['ridge', 'ridges', 'fog', 'haze', 'aerial perspective', 'mountains']],
    ['p.mist', ['mist', 'ground fog']],
    ['at.edge', ['worn', 'patina', 'scratches', 'edge wear', 'grime']],
    ['kit.Harm', ['burnt', 'charred', 'frozen', 'frost']],
    ['rounded edges', ['armor', 'armour', 'bevel']],
    ['normal map', ['normal map', 'bump map']],
    ['p.sea', ['shallow', 'shallow water', 'foam', 'beach', 'coast', 'waves', 'caustics', 'underwater']],
    ['p.lamp(', ['lamp', 'light', 'point light', 'flashlight', 'torch', 'spotlight', 'spot light', 'cone light', 'cone lamp']],
    ['p.wind', ['gust', 'gusts', 'swaying grass']],
    ['kit.leaves_on', ['leaves', 'plants', 'bushes']],
    ['orc make', ['tree', 'trees']],
    ['p.meadow(', ['tall grass', 'trampled grass', 'mown grass', 'burnt grass']],
    ['p.decal(', ['footprints', 'decals', 'tire tracks', 'blood splatter', 'scorch marks', 'cracks']],
    ['p.update_mesh', ['crater', 'snow deformation', 'trail in snow', 'footprints in snow']],
    ['p.filter', ['vignette', 'night vision', 'black and white', 'post processing']],
    ['p.sweep', ['trail', 'sword trail']],
    ['p.reflect', ['environment map', 'cubemap', 'reflections']],
    ['p.mirror(', ['mirror', 'mirrors', 'wall mirror']],
    ['p.screen(', ['security camera', 'monitors', 'CCTV']],
    ['refract:', ['refraction', 'bent glass', 'magnifying lens', 'magnifying glass', 'heat haze']],
    ['p.pool(', ['pond', 'lava', 'acid']],
    ['p.ripples(', ['ripples', 'wake', 'rings on water', 'bow wave']],
    ['size: 0.2', ['soft shadows', 'area light']],
    ['highlight', ['x-ray', 'seen through walls', 'thermal vision']],
    ['p.sharp_at', ['depth of field', 'dof', 'bokeh']],
    ['cone: 0.6', ['flashlight', 'spotlight', 'cone light']],
    ['caustics: ', ['caustics', 'underwater']],
    ['surf: 0.4', ['surf', 'waves on a beach', 'wet sand']],
    ['BLEND', ['glass', 'transparent', 'alpha', 'cutout']],
    ['.sky(', ['painted sky', 'skybox']],
    ['p.stars', ['stars', 'nebula', 'outer space']],
    ['p.daylight', ['day night cycle', 'day and night', 'dusk', 'dawn', 'daylight']],
    ['without asking', ['antialiasing', 'tonemapping', 'SSAO']],
    ['no toon light', ['toon', 'toon light', 'cel shading', 'outline', 'outlines', 'stylised']],
    ['p.burst', ['fire', 'flames', 'sparks']],
    ['not here', ['motion blur', 'ray tracing', 'lens flare']],
    ['no single effect', ['realistic', 'make it look more realistic', 'better lighting']],
  ]) for (const name of names) assert.ok(first(name).includes(call), `${name}: ${first(name)}`);
  // a word that stands in too many names finds nothing by itself, rather than something else
  for (const asked of ['nope', '', 'space', 'map', 'ray', 'lens', 'of the']) assert.deepEqual(looksFor(asked), [], asked);
  // several looks at once: each has its row, and never more than four
  assert.ok(looksFor('day night cycle').some((r) => r.names.includes('night')));
  assert.ok(looksFor('fog light water glass wind snow').length === 4);
});

test('no name stands in two rows, and every part that a row sends to is there', () => {
  const rows = readLooks(), names = rows.flatMap((r) => r.names);
  assert.ok(rows.length >= 20);
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
  for (const { names: [name], here, read: where } of rows) {
    assert.ok(here, name);
    let file = '';
    for (const [, f, part] of where.matchAll(/`([^`]+)`|"([^"]+)"/g)) {
      if (f) { if (f.includes('/')) file = read(f.replace('engine/', '')); else assert.ok(file.includes(f), `${name}: ${f}`); }
      else assert.ok(new RegExp(`(^#+ (\\d+\\. )?|^(- )?\\*\\*)${part}`, 'm').test(file), `${name}: there is no part "${part}"`);
    }
  }
});

test('what a row names is in the kit, and a part that a game has to ask for comes with its word', () => {
  const kit = fs.readdirSync(path.join(repo, 'kit')).filter((f) => f.endsWith('.blood') && !f.endsWith('_tests.blood')).map((f) => read(`kit/${f}`)).join('\n');
  const words = { 'kit.Harm': 'harms', 'p.decal(': 'decals', 'p.filter ': 'filters', 'p.update_mesh': 'meshes_change', 'cone: ': 'cones', 'size: 0.2': 'soft_shadows', 'p.pool(': 'pools', 'p.ripples(': 'ripples', 'p.meadow(': 'meadows', 'below: true': 'pools', 'caustics: ': 'pools', 'surf: ': 'pools',
    'kit.ReflectionRoom': 'rooms', 'p.screen(': 'monitors', 'p.mirror(': 'wall_mirrors', 'p.sharp_at': 'depth_of_field', 'refract: ': 'refracts', 'p.warp(': 'refracts', '`highlight': 'highlights', 'p.thermal': 'highlights', 'p.wear ': 'wears', '.sever(': 'severs', '.lose(': 'severs', 'p.limb(': 'severs' };
  for (const { names: [name], here } of readLooks()) {
    for (const [, of, what] of here.matchAll(/\b(kit|p|hills)\.(\w+)/g)) assert.match(kit, new RegExp(of === 'kit' ? `pub (fn|struct|enum) ${what}\\b` : `fn (Picture|Heightfield)\\.${what}\\b|^ +pub ${what}:`, 'm'), `${name}: ${of}.${what}`);
    for (const [part, word] of Object.entries(words)) if (here.includes(part)) assert.ok(here.includes(`fn ${word}() -> bool { true }`) && kit.includes(`fn ${word}() -> bool`), `${name}: ${part} without fn ${word}`);
  }
  // and the other way round: a part that is new in kit/game.blood has to get its row here
  const asked = [...read('kit/game.blood').matchAll(/^ +fn (\w+)\(\) -> bool \{ false \}/gm)].map((m) => m[1]), said = readLooks().map((r) => r.here).join('\n');
  assert.ok(asked.length >= 12);
  assert.deepEqual(asked.filter((word) => !said.includes(`fn ${word}() -> bool { true }`)), [], 'no row tells of these parts');
});

test('the skill has the same table, for an agent that has no game yet', () => {
  assert.deepEqual(readLooks(read('skills/orc-blood/references/looks.md')), readLooks());
  assert.deepEqual(readLooks(read('docs/looks.md').replaceAll('\n', '\r\n')), readLooks());
});

test('orc help answers with a look, in words and as JSON, and a command by itself stays the command', () => {
  const said = orc('help', 'god', 'rays');
  assert.equal(said.status, 0);
  assert.match(said.stdout, /Here: p\.beams[^\n]*\n {2}Read: engine\/kit\/README\.md, "Light beams"/);
  assert.match(JSON.parse(orc('help', 'puddles', '--json').stdout).looks[0].here, /p\.wet/);
  assert.match(orc('help', 'see').stdout, /^orc see /);
  assert.match(orc('help', 'make', 'it', 'more', 'realistic').stdout, /no switch/);
  const none = orc('help', 'nope');
  assert.equal(none.status, 2);
  assert.match(none.stdout, /no command "nope"[^]*help puddles[^]*engine\/docs\/looks\.md/);
  assert.match(orc('help', 'quite', 'unheard').stdout, /no command "quite unheard"/);
});
