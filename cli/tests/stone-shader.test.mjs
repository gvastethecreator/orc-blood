// The height of plain and of weathered stone in kit/plain/stuff.wgsl, worked out with its own text and without a card: the statement is taken out of the file
// and run as JavaScript. The slope of a surface is the difference between two pixels beside each other, so a height that jumps
// where two blocks meet lights every other pixel along the seam from anywhere: dotted lines on a broken rock.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const WGSL = fs.readFileSync(path.join(import.meta.dirname, '../../kit/plain/stuff.wgsl'), 'utf8').replace(/\/\/.*$/gm, '');

test('the height of stone does not jump where two blocks or two flakes meet', () => {
  const from = WGSL.indexOf('case STONE: {'), stone = WGSL.slice(from, WGSL.indexOf('case ', from + 5)), lines = stone.match(/m\.high\s*=[^;]+;/g);
  assert.equal(lines?.length, 1, 'stone says its height once');
  const high = new Function('blocks', 'flakes', 'crack', 'small', `const m = {}; ${lines[0]} return m.high;`);
  // on the seam both middles are equally far (x), the crack is at 0 (y), and only the chance of each piece (z) differs from one side to the other
  const seam = (x) => ({ x, y: 0 }), one = { x: 0.3, y: 0.2, z: 0.5 };
  for (const x of [0.2, 0.5, 0.8]) for (const crack of [0, 1]) for (const [a, b] of [[0, 1], [0.3, 0.6]]) {
    const blocks = Math.abs(high({ ...seam(x), z: a }, one, crack, 0.5) - high({ ...seam(x), z: b }, one, crack, 0.5));
    const flakes = Math.abs(high(one, { ...seam(x), z: a }, crack, 0.5) - high(one, { ...seam(x), z: b }, crack, 0.5));
    assert.ok(blocks < 1e-9, `between two blocks it jumps by ${(blocks * 1000).toFixed(2)} mm`);
    assert.ok(flakes < 1e-9, `between two flakes it jumps by ${(flakes * 1000).toFixed(2)} mm`);
  }
  // and it still has a relief: lower in a crack, and not the same all over a block
  assert.ok(high(one, one, 1, 0.5) < high(one, one, 0, 0.5) - 0.005);
  assert.ok(Math.abs(high({ ...one, x: 0.1 }, one, 0, 0.5) - high({ ...one, x: 0.6 }, one, 0, 0.5)) > 0.002);
});

test('the height of weathered limestone does not jump from chip to chip', () => {
  const from = WGSL.indexOf('case OLD_STONE: {'), stone = WGSL.slice(from, WGSL.indexOf('case ', from + 5)), lines = stone.match(/m\.high\s*=[^;]+;/g);
  assert.equal(lines?.length, 1, 'weathered limestone says its height once');
  const given = { cloud_: 0.4, small: 0.6, grit: 0.5, crack: 0, pit: 0, lichen: 0, damp: 0, near: 1 };
  const high = (more, z = 0.5) => { const all = { ...given, ...more, chip: { x: 0.3, y: 0, z } }; return new Function(...Object.keys(all), `const m = {}; ${lines[0]} return m.high;`)(...Object.values(all)); };
  const jump = Math.abs(high({}, 0) - high({}, 1));
  assert.ok(jump < 1e-9, `between two chips it jumps by ${(jump * 1000).toFixed(2)} mm`);
  // its cracks and pits still go in
  assert.ok(high({ crack: 1 }) < high({}) - 0.005 && high({ pit: 1 }) < high({}) - 0.002);
});

test('the height of freshly broken stone does not jump from grain to grain', () => {
  const from = WGSL.indexOf('case BROKEN_STONE: {'), stone = WGSL.slice(from, WGSL.indexOf('case ', from + 5)), lines = stone.match(/m\.high\s*=[^;]+;/g);
  assert.equal(lines?.length, 1, 'broken stone says its height once');
  const high = (z, x = 0.3) => new Function('grains', 'lumps', 'small', 'rasp', 'crumbs', 'seen', `const m = {}; ${lines[0]} return m.high;`)({ x, y: 0, z }, 0.5, 0.5, 0.5, 0.5, 1);
  assert.ok(Math.abs(high(0) - high(1)) < 1e-9);
});

test('freshly broken stone does not swarm as one walks up to it: each layer is gone before its grains are as small as a pixel', () => {
  const from = WGSL.indexOf('case BROKEN_STONE: {'), stone = WGSL.slice(from, WGSL.indexOf('case ', from + 5)), thing = fs.readFileSync(path.join(import.meta.dirname, '../../kit/plain/thing.wgsl'), 'utf8');
  const many = Number(/let fine = 1\.0 - clamp\(pixel \* ([\d.]+), 0\.0, 1\.0\);/.exec(thing)?.[1]), smooth = (a, b, x) => { const s = Math.min(1, Math.max(0, (x - a) / (b - a))); return s * s * (3 - 2 * s); };
  const layers = [[/let grains = pieces\(at \* ([\d.]+)\)/, /let seen = smoothstep\(([\d.]+), ([\d.]+), fine\)/], [/cloudy\(at \* (74\.0) \+ 3\.0\)/, /let rasp = mix\(0\.5, [^;]+smoothstep\(([\d.]+), ([\d.]+), fine\)\);/], [/cloudy\(at\.zxy \* ([\d.]+) \+ 11\.0\)/, /let crumbs = mix\(0\.5, [^;]+smoothstep\(([\d.]+), ([\d.]+), fine\)\);/]];
  // `pixel` in thing.wgsl is the length of both of its sides together: at least 1.41 times one side
  for (const [size, fades] of layers) {
    const wide = 1 / Number(size.exec(stone)?.[1]), [, a, b] = fades.exec(stone).map(Number), shows = (pixel) => smooth(a, b, 1 - Math.min(1, pixel * many));
    assert.ok(shows(wide / 1.5 * Math.SQRT2) < 0.02, `grains of ${(wide * 1000).toFixed(1)} mm still show when a pixel is two thirds as wide`);
    assert.ok(shows(wide / 6 * Math.SQRT2) > 0.95, 'and near they are there');
  }
  // and nothing in it goes by the wider measure
  assert.ok(!/\b(near|fine)\b(?![^;]*fine\))/.test(stone.replace(/\/\/.*$/gm, '').replace(/smoothstep\([^()]*, fine\)/g, '')));
});

test('the grain of wood on a model stays upright, whichever way it is turned, and every other shape keeps its own', () => {
  const read = (name) => fs.readFileSync(path.join(import.meta.dirname, `../../kit/plain/${name}.wgsl`), 'utf8').replace(/\/\/.*$/gm, ''), thing = read('thing');
  const same = /let same = select\(([\d.]+), ([\d.]+), p\.uv\.y < -0\.5\);/.exec(thing), line = /let long = (select\(select\([^;]+);/.exec(thing)?.[1];
  assert.ok(same && line, 'the two lines that pick the grain are there');
  const long = new Function('h', 'same', 'select', 'vec3f', 'max', `return ${line};`), pick = (x, y, z, model) => long({ x, y, z }, Number(same[model ? 2 : 1]), (no, yes, is) => (is ? yes : no), (...v) => v.join(), Math.max);
  // half a model's size is the same three times but for the last digit, which changes as it turns
  const e = 2 ** -24, near = [0.5 - e, 0.5, 0.5 + e];
  for (const x of near) for (const y of near) for (const z of near) assert.equal(pick(x, y, z, true), '0,1,0');
  // one that is stretched still has its grain along its longest side
  assert.equal(pick(1, 0.1, 0.02, true), '1,0,0');
  assert.equal(pick(0.1, 0.02, 1, true), '0,0,1');
  // a box, turned or not, a square top or not: as it always was, and as the store of old surfaces has it
  const sizes = [...near, 0.1, 1], was = (x, y, z) => (y >= Math.max(x, z) ? '0,1,0' : x > z ? '1,0,0' : '0,0,1');
  for (const x of sizes) for (const y of sizes) for (const z of sizes) assert.equal(pick(x, y, z, false), was(x, y, z));
  for (const name of ['wear_fill', 'wear_edge']) assert.equal(/let long = (select\(select\([^;]+);/.exec(read(name))?.[1], line.replaceAll(' * same', ''));
});

test('what a lamp mirrors in a surface goes dark in a hollow, and in the open it is as it was', () => {
  const thing = fs.readFileSync(path.join(import.meta.dirname, '../../kit/plain/thing.wgsl'), 'utf8').replace(/\/\/.*$/gm, ''), lines = thing.match(/let lamps = [^;]+;/g);
  assert.equal(lines?.length, 1, 'the light of the lamps is added up once');
  // one colour is enough, and a surface that the lamp gives nothing but shine
  const lamps = new Function('s', 'given', 'glint', `const mix = (a, b, t) => a + (b - a) * t; ${lines[0]} return lamps;`);
  const shine = (occlusion) => lamps({ albedo: 0.3, metallic: 0, occlusion }, 0, 0.8);
  assert.equal(shine(1), 0.8);
  assert.ok(shine(0) === 0 && shine(0.1) < 0.1, 'no white lines in the dark');
});
