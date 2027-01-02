// What the parts that a game has to ask for (`kit.Game.decals` and its like) cost a game that doesn't: nothing. Needs what `orc doctor --install`
// brings, but no browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { throwAway } from '../lib/cache.mjs';
import { build } from '../lib/project.mjs';
import { kitGame } from './kit-game.mjs';

const at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-unused-'));
after(() => throwAway(at));
/** The kit's example, which uses none of them, as the browser gets it. With `word` it says that it uses that one. */
async function built(word, figures = '') {
  const game = kitGame(at, (word || 'none') + (figures && '-figures'), (engine, own) => {
    const file = path.join(own, 'game/game.blood'), text = fs.readFileSync(file, 'utf8'), head = 'impl kit.Game for Play {\n';
    assert.equal(text.split(head).length, 2);
    if (word || figures) fs.writeFileSync(file, text.replace(head, head + (word && `    fn ${word}() -> bool { true }\n`) + figures));
  });
  const { bytes, problems } = await build(game);
  assert.deepEqual(problems, []);
  return bytes;
}
// The word, a name that only its shader has, and how many bytes (not packed) saying yes brings at least: about two thirds of what it was when
// this was written, and more than the shader's text alone, or program code that is in every game wouldn't show. If every game carries the part, yes brings nothing any more, and this turns red: then somewhere a way into it
// stands without the question `G.word()`, or the question is asked while the game runs. How to do it: `paint_game` in kit/plain/plain.blood.
// The last number is what yes brought when it was last weighed. A tenth more is allowed, or 1,500 bytes where that is more: beyond it a game pays for
// something new. When a word rightly grows, put the number that this test prints in its place and say in the commit what the bytes are for.
const PARTS = [['meshes_change', '', 6500, 8874], ['decals', 'fn mask(', 8500, 12880], ['cones', 'fn shaft(', 6500, 11054], ['lit_smoke', 'fn lamps_in_smoke(', 2000, 3079], ['soft_shadows', 'const LAMP_DISK', 1500, 5251], ['pools', 'struct Patch', 5000, 11414], ['ripples', 'fn rings_at(', 5200, 8080], ['meadows', 'struct Plot', 18800, 28217], ['rooms', 'fn wall_ray(', 1400, 2884], ['monitors', 'p: Display', 12000, 15146], ['wall_mirrors', 'fn env_uv(', 15500, 18733], ['refracts', 'fn behind(', 11600, 19400], ['depth_of_field', 'struct FocusPoint', 4000, 7412], ['filters', 'fn on_lens(', 28000, 40509], ['harms', 'fn harmed_by(', 42000, 75639], ['highlights', 'fn silhouette(', 6500, 8298], ['wears', 'fn aged(', 80000, 219761]];
// What a part may add to a game that doesn't ask for it, packed (gzip, level 9), weighed by hand with and without the change on the same base,
// for a test has no older engine to build: 500 bytes. One exception: for `wears` it is 1,380 bytes not packed and 850 packed, allowed for it alone
// on 2027-01-01. `wear` is a field of every `kit.Thing`, because ageing one wall by itself is the point of it, and the painter keeps its lists for
// it. Two limits, because the packed size of the same few changes wavers by a hundred bytes.
const none = built('');
for (const [word, name, least, was] of PARTS) {
  const most = was + Math.max(1500, Math.round(was / 10));
  test(`a game that doesn't say \`${word}\` has nothing of it`, async (t) => {
    const without = await none, by = await built(word), more = by.length - without.length;
    t.diagnostic(`${word}: ${more} bytes more with it (${least} to ${most})`);
    if (name) assert.ok(by.includes(name) && !without.includes(name), `the shader with \`${name}\` belongs only into a game that says \`${word}\``);
    assert.ok(more >= least, `saying \`${word}\` brings only ${more} bytes, so all games carry it`);
    assert.ok(more <= most, `saying \`${word}\` costs a game ${more} bytes, and it was ${was}: what is new in it?`);
  });
}
// This one is only for figures, so both games have one. What it brings is program code alone, no shader. Two limits near to what it is, 14,443 bytes: less
// means that games without the word carry some of it again (that was 2 KB once), more that a game which lets a limb go pays for something new. Is that
// as it should be, set both anew.
test('a game with figures that doesn\'t say `severs` has nothing of it', async (t) => {
  const figures = '    fn figures() -> Vec<str> { ["nobody.glb"] }\n', without = await built('', figures), by = await built('severs', figures), more = by.length - without.length;
  t.diagnostic(`severs: ${more} bytes more with it (13500 to 16000)`);
  assert.ok(more >= 13500, `saying \`severs\` brings only ${more} bytes, so all games with figures carry some of it`);
  assert.ok(more <= 16000, `saying \`severs\` costs a game ${more} bytes, and it was 14443: what is new in it?`);
});

test('no shader of old things is in a game that doesn\'t say `wears`, not even a function of one', async () => {
  const folder = path.join(import.meta.dirname, '../../kit/plain'), read = (f) => fs.readFileSync(path.join(folder, f), 'utf8');
  const files = fs.readdirSync(folder).filter((f) => f.endsWith('.wgsl')), own = files.filter((f) => f.startsWith('wear')), others = files.filter((f) => !f.startsWith('wear')).map(read).join('\n');
  const names = [...new Set(own.flatMap((f) => read(f).match(/^fn \w+\(/gm) ?? []))].filter((n) => !others.includes(n));
  assert.ok(own.length >= 7 && names.length >= 30, `${own.length} files with ${names.length} names of their own`);
  const without = await none;
  assert.deepEqual(names.filter((n) => without.includes(n)), []);
});
