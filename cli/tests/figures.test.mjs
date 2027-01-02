// What figures cost a game that has none. Needs what `orc doctor --install` brings, but no browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import zlib from 'node:zlib';
import { throwAway } from '../lib/cache.mjs';
import { build } from '../lib/project.mjs';
import { kitGame } from './kit-game.mjs';

const at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-figures-'));
after(() => throwAway(at));

// The painter's figures.blood with the same heads and nothing in it. When a head changes there, this no longer builds: change it here too.
const NONE = `namespace plain
const FIGURE_MIRROR_GROUP: u32 = 646
struct Cast { aspect: f32 = 1.0 }
struct DrawnFigure { file: str, buffer: u32, instances: u32, triangles: u64 }
fn cast_of(_files: [str], mut _p: Painter) -> Cast { Cast {} }
fn Cast.comes(mut _c: Cast, _n: u64, _ok: bool, _bytes: [u8], _asker: u64, mut _p: Painter) {}
fn Cast.names(_c: Cast, _picture: kit.Picture, mut _p: Painter) {}
fn Cast.ready_to_open(mut _c: Cast, _picture: kit.Picture, mut _p: Painter) {}
fn Cast.pose_for<G: kit.Game>(mut _c: Cast, mut _picture: kit.Picture, mut _p: Painter) {}
fn Cast.drawn_items(_c: Cast) -> Vec<DrawnFigure> { [] }
fn Cast.prepare_crowds(mut _c: Cast, _names: [(str, str)], mut _p: Painter) {}
impl Others for Cast {
    fn lights(_o: Self) -> Vec<Light> { [] }
    fn stand(_o: Self) -> Vec<(kit.Vec3, f32)> { [] }
    fn lowest(_o: Self) -> f32 { std.f32.INFINITY }
    fn send(mut _o: Self, mut _p: Painter) {}
    fn shade(_o: Self, _view: View, mut _p: Painter) {}
    fn shade_lamp(_o: Self, _view: View, mut _p: Painter) {}
    fn throws_on(_o: Self, _view: View) -> bool { false }
    fn form(_o: Self, _view: View, mut _p: Painter) {}
    fn light(_o: Self, _view: View, mut _p: Painter) {}
    fn mirror(_o: Self, _view: View, mut _p: Painter) {}
    fn panes(_o: Self, _view: View, _camera: kit.Camera, _base: u64) -> Vec<Pane> { [] }
    fn glass(_o: Self, _role: u64, _d: Draw, mut _p: Painter) {}
    fn inspect_actors(_o: Self, _picture: kit.Picture, _view: View) -> Vec<InspectedActor> { [] }
    fn inspect_limbs(_o: Self, _picture: kit.Picture, _view: View) -> Vec<InspectedLimb> { [] }
    fn pipelines(_o: Self, mut _p: Painter) {}
}
`;
/** The kit's example, which has no figures, as the browser gets it, and how large it is packed as a server sends it. */
async function built(name, change = () => {}) {
  const game = kitGame(at, name, change);
  const { bytes, problems } = await build(game);
  assert.deepEqual(problems, []);
  return { bytes, size: zlib.brotliCompressSync(bytes).length };
}

test('a game without figures is at most 8 KB larger for them, packed', async (t) => {
  // `G.figures()` is a function of its own in kit.Game so that the compiler can leave all of it out. If somebody asks for the
  // list at run time instead, or calls the painter of figures without asking, every game gets some 20 KB that it never uses.
  const as = await built('as-it-is'), none = await built('none', (engine) => { fs.writeFileSync(path.join(engine, 'plain/figures.blood'), NONE); fs.rmSync(path.join(engine, 'plain/crowd.blood')); });      // only figures call the crowds
  t.diagnostic(`with figures=${as.size} without=${none.size} diff=${as.size - none.size} (limit 8192)`);
  assert.ok(!as.bytes.includes('figure_joints'), 'the shaders of figures are in a game that has none');
  // The start of a table that each decoder of WebP has. Models hold PNG and JPEG alone, so a game that carries one was asked for any format somewhere: 230 KB, packed.
  assert.ok(!as.bytes.includes(Buffer.from([189, 129, 242, 255, 227, 213, 255, 219])), 'a decoder of WebP is in the game, and nothing can use it');
  // The compiler alone makes it some KB more or less, by what it copies into what: 2 KB with Blood 0.0.23, 6 KB with 0.0.26 though the
  // game itself got smaller, and 1 KB with 0.0.29. The painter itself is some 30 KB.
  assert.ok(as.size - none.size <= 8192, `${as.size} bytes with the painter of figures, ${none.size} without it: ${as.size - none.size} more, and 8192 may be`);
});
