# Visual quality bar (Looks)

Build gameplay with plain shapes first until the game can be won, lost, and restarted. Then spend as much time on looks as on rules before showing the game to a user.

In-game canonical guide: `engine/docs/looks.md`.

## Six beginner tells to eliminate

1. **Smooth, even surfaces:** stone, metal, and cloth all looking like identical plastic.
2. **Bare primitives:** raw spheres, boxes, cylinders, and cones (or things obviously glued from them).
3. **Clean floor seams:** walls, rocks, and props sitting on a flat floor with no dirt, grass, rubble, or dark rim.
4. **Identical repeats:** the same prop placed over and over with the same angle, size, and tint.
5. **Cluttered overlays:** bright drawn lines, flat rings everywhere, or a dark panel covering half the screen (one telegraph ring where a heavy blow is about to land is right).
6. **Monotone haze:** heavy fog turning the whole background into one pale wash.

## What it is called here

You know a look by another name? Find its row: `orc help puddles` prints it. It also says what the engine doesn't have, so that you don't search for it.

| Also called | Here | Read |
|---|---|---|
| wet asphalt, wet street, wet road, wetness, puddle, slick floor, neon reflection, screen space reflection, SSR | `p.wet = .Some(kit.Wet { level: 0.0, much: 0.4 })`: one flat floor that mirrors what stands on it, but no `p.sign`, sprites, glass or light beams | `engine/kit/README.md`, "Wet floor" |
| rain, snow, storm, thunderstorm, thunder, lightning, snowfall, blizzard, weather | `kit.weather(seed)`, `sky.set(.Rain, 600)`; it wets the floor by itself | `engine/kit/README.md`, "Weather" |
| volumetric light, volumetric lighting, volumetric fog, god ray, godrays, light shaft, sunbeam, light beam, light through a window, crepuscular ray, dusty air | `p.beams = .Some(kit.Beams { much: 0.15, reach: 18.0 })` for sun and moon, and whatever throws a shadow cuts them; a lamp with a cone has a `beam` of its own, see flashlight | `engine/kit/README.md`, "Light beams", "Flashlight" |
| aerial perspective, atmospheric perspective, atmospheric depth, distance fog, fog, haze, far ridge, mountain, vista | `p.haze`, how far one sees in metres, and `p.horizon`, the colour it fades into | `engine/docs/looks.md`, "Light and air" |
| ground fog, low fog, valley fog, mist | `p.mist`, `p.mist_level`, `p.mist_high` | `engine/docs/looks.md`, "Light and air" |
| wear, worn, weathered, patina, aged, grime, dirt, scratch, slashed, battle damage, chipped paint, edge wear, peeling paint, crumbling plaster, run-down, derelict | `p.wear = .Some(kit.worn(0.5))` for all that has a `stuff`, or `wear` on one `kit.Thing`, in a game that says `fn wears() -> bool { true }`; with `fn wears_sharp() -> bool { true }` beside it also sharp on the low level, for a game in which a slow card has time left; `stuff: .Plaster` comes off the brick; in a model of your own `at.edge` and `at.open` in `paint` | `engine/kit/README.md`, "Old and worn"; `engine/docs/looks.md`, "A good surface" |
| burnt, charred, scorched, wet fur, soaked, frozen, frost, frosted | `harm: kit.Harm { burnt: 0.6, embers: 1.0 }` on a `kit.Thing`, also `wet` and `frost`, in a game that says `fn harms() -> bool { true }`; not on figures, glass and cutouts | `engine/kit/README.md`, "Harm" |
| bevel, rounded edge, bare metal, painted metal, armour, armor, PBR, metallic, roughness | `metal` and `rough` on a thing; boxes and cylinders have rounded edges by themselves, a model of your own has those you give it, and `at.edge` in `paint` finds them | `engine/docs/models.md`, `engine/kit/README.md`, "Surfaces" |
| normal map, bump map, relief, surface detail | `stuff` brings cracks, joints and grain; a model can bring a normal map of its own | `engine/kit/README.md`, "What it is made of" |
| footprint, tire track, wheel track, tread, decal, splat, blood splatter, stain, scorch mark, crack | `p.decal(kit.Decal { at, kind: .Footprint, size, color })` lays a mark on whatever is there, in a game that says `fn decals() -> bool { true }`; also `.Tread`, `.Splat`, `.Scorch`, `.Crack` and `.Puddle`; it is colour without relief, lit by sun and sky and by no lamp. `kit.trail(64, 720)` keeps where feet were and how old | `engine/kit/README.md`, "Marks on solids", "Footprints" |
| break, breakable, broken, shatter, smash, crack open, break apart, break down, fracture, destruction, destructible, shard, debris, broken glass, broken window, smashed vase, splinter | `orc crack NAME --as clay` (or `glass`, `stone`, `wood`) prepares the pieces of a closed model once; then `kit.wreck(200)`, `w.strike(at, way, 40.0)` where it is hit and `p.wreck(g.w)` to draw it, in a game that says `fn breaks() -> bool { true }`. Single things, no buildings; a mark alone is a decal | `engine/kit/README.md`, "Things that break" |
| trail in snow, footprints in snow, snow deformation, displacement, dent, crater | no switch: `p.decal` only colours. To press the ground down, make it a `kit.heightfield`, `hills.dent(at, 0.15, 0.07, 0.015)` in `step`, and give its `hills.mesh(low, high)` with `p.update_mesh(0, m)` in every `draw`, in a game that says `fn meshes_change() -> bool { true }` | `engine/kit/README.md`, "Changing a mesh", `hills.dent` |
| sword trail, light trail, motion trail, trail, slash, swoosh | `p.sweep(..)` behind a blade, `p.trail(..)` behind what flies | `engine/kit/README.md`, "Sparks, smoke, dust, trails" |
| water, ocean, sea, lake, coast, beach, shoreline, wave, breaking wave, shallow water, water depth, foam, surf, swash, wet sand, caustics, underwater | `p.sea = .Some(kit.Sea { level: 0.0, clear: 2.0, foam: 1.0 })`: colour by depth and foam at the shore; in a game that says `fn pools() -> bool { true }` also `surf: 0.4`, waves that run up a beach and leave wet sand, `below: true`, the view under water, and `caustics: 0.6`, moving sunlight on the bottom | `engine/kit/README.md`, "Water" |
| ripple, ripples, rings on water, water rings, wake, bow wave, boat wake, splash rings, water interaction | `p.ripples(g.rings)`, in a game that says `fn ripples() -> bool { true }`; in every step `g.rings.wake(fluids, at, wide, velocity)` and `g.rings.step()`, and `g.rings.splash(fluids, at, wide, speed)` where something falls in | `engine/kit/README.md`, "Rings and wakes on water" |
| pond, pool, swamp, lava, magma, acid, slime | `p.pool(kit.Liquid { at, size, color, glow: 2.2, flow })`, in a game that says `fn pools() -> bool { true }`; water has `glow` 0 | `engine/kit/README.md`, "Pools" |
| lamp, light, light source, point light, flashlight, torch, lantern, headlight, spotlight, spot light, searchlight, cone light, cone lamp | `p.lamp(at, color, reach, bright)` shines all round. In one direction: `kit.Lamp { way: p.camera.ahead, cone: 0.6, beam: 0.15, casts: true, .. }`, in a game that says `fn cones() -> bool { true }`. In a figure's hand `p.lamp_on(..)`, and `p.lamp_held(..)` turns with it | `engine/kit/README.md`, "Lamps", "Flashlight" |
| night, moonlight, night lighting, dark scene, focal point, warm and cold light, accent light | the column "Night on the ground"; the light at the goal is a `kit.Lamp { casts: true }` | `engine/docs/looks.md`, "Light and air" |
| gust, wind, swaying grass, meadow, foliage animation | `p.wind = kit.Wind { strong: 0.6 }`, and `sway: 0.12` on what is to move | `engine/kit/README.md`, "Wind" |
| tall grass, grass field, lawn, trampled grass, flattened grass, mown grass, mowing, burnt grass, hiding in grass | `p.meadow(g.grass)` for what `kit.meadow(..)` made in `start`, in a game that says `fn meadows() -> bool { true }`; `g.grass.press(at, 0.5, velocity)` lays it down | `engine/kit/README.md`, "Grass that lies down" |
| foliage, grass, ivy, hedge, bush, plant, leaf, leaves, vegetation | `kit.tuft(..)`, `kit.ivy_along(..)`, `kit.leaves_on(..)` | `engine/kit/README.md`, "Plants" |
| tree, forest, autumn, seasons | `orc make` grows trees, and one number is their year | `engine/kit/README.md`, "Trees and seasons" |
| reflection, environment map, reflection probe, cubemap, IBL | `p.reflect = .Some(kit.Reflect { map: 0 })`; without it metal and glass mirror the sky. To fit the walls of a room, `room: .Some(kit.ReflectionRoom { low, high, at })` in it, in a game that says `fn rooms() -> bool { true }` | `engine/kit/README.md`, "Mirrors" |
| mirror, wall mirror, bathroom mirror, broken mirror, planar reflection | `p.mirror(kit.WallMirror { at, turn, wide: 1.2, high: 1.8 })`, in a game that says `fn wall_mirrors() -> bool { true }`; `crack: 0.7` breaks it | `engine/kit/README.md`, "Wall mirrors" |
| monitor, security camera, CCTV, render to texture, render texture | `p.screen(kit.Screen { at, camera })`, in a game that says `fn monitors() -> bool { true }` | `engine/kit/README.md`, "Live monitors" |
| third-person camera, over the shoulder camera, shoulder camera, handheld camera, hand-held, camera shake, screen shake, camera lag, spring arm, camera weight | `kit.shoulder_camera(hero.at, level)`: a camera with weight over the shoulder, and `eye.struck(at, 1.0)` kicks it; `kit.follow(hero.at, level)` is the plain one behind the back. A blow that also stops time: `kit.Impact` | `engine/kit/README.md`, "A camera with weight" |
| glass, window pane, transparency, transparent, alpha, cutout | a material with `BLEND` in a model; `MASK` for holes with a sharp edge | `engine/kit/README.md`, "Glass" |
| refraction, bent glass, magnifying lens, magnifying glass, magnifier, bubble, heat haze, heat shimmer, hot air, distortion | `refract: 0.35` on a `kit.Thing` for glass that bends the view, `p.warp(kit.Warp { at, kind: .Lens })` for a magnifier and `.Heat` for hot air, in a game that says `fn refracts() -> bool { true }` | `engine/kit/README.md`, "Bending the view" |
| skybox, HDRI, sky picture, painted sky | `.sky("evening.jpg")` in `about` | `engine/kit/README.md`, "A painted sky" |
| star, starry sky, nebula, outer space | `p.stars = 1.0`, `p.nebula = 0.7`, with a dark `p.sky` and `p.horizon` | `engine/kit/README.md`, "Light and air" |
| sunset, sunrise, dusk, dawn, daylight, golden hour, time of day, day and night | `p.daylight(g.hour, kit.Day {})` | `engine/kit/README.md`, `daylight.blood` |
| cloud shadow | `p.cloud_shade = .Some(kit.CloudShade { much: 0.45 })` | `engine/kit/README.md`, "Shadows of clouds" |
| ambient occlusion, SSAO, contact shadow, tone mapping, tonemapping, anti-aliasing, antialiasing | there without asking | `engine/kit/README.md`, "Looks" |
| soft shadow, penumbra, area light, broad lamp | the sun's shadows need nothing. A lamp's: `kit.Lamp { casts: true, size: 0.2, .. }`, its radius in metres, in a game that says `fn soft_shadows() -> bool { true }` | `engine/kit/README.md`, "Lamps that throw shadows" |
| bloom, glow, emissive, neon | `glow` on a thing, `p.bloom` for the whole picture | `engine/kit/README.md`, "Surfaces" |
| colour grading, color grading, LUT, cinematic, mood | `p.vivid`, `p.exposure`; `orc see win --at 9s --match ../target.jpg` compares with a picture | `engine/docs/looks.md`, "A target look" |
| screen filter, post processing, vignette, black and white, desaturated, tint, night vision, rain on the lens | `p.filter = .Some(kit.ScreenFilter { vignette: 0.8 })` in a game that says `fn filters() -> bool { true }`, also `desaturate`, `tint_mix`, `night_vision` and `raindrops`; a mild vignette is there without it | `engine/kit/README.md`, "Screen filters" |
| x-ray, xray, wallhack, see through walls, seen through walls, silhouette, highlight, thermal vision, thermal, infrared, heat vision | `highlight = .Some(color)` on a `kit.Thing` or an actor shows its shape behind walls; `heat` on it and `p.thermal = 1.0` show warm bodies in a cold room, in a game that says `fn highlights() -> bool { true }` | `engine/kit/README.md`, "Thermal vision and shapes behind walls" |
| severed arm, severed limb, dismemberment, decapitation, gore, cut off an arm, lose a leg, headless | `g.orc.sever(mut g.h, "shoulder.R", middle, size, fly)` and `p.limb(arm, g.h)`, or `a.lose(joint)` with nothing that falls, in a game that says `fn severs() -> bool { true }` | `engine/kit/README.md`, "What a figure loses" |
| stylized, stylised, painterly, hand painted, toon, toon light, cel shading, outline | `p.painted_light = true`; there are no drawn outlines and no toon light | `engine/kit/README.md`, "Painted light" |
| particle, spark, ember, smoke, dust, fire, flame, explosion | `p.burst(..)`, `p.stream(..)`, `p.motes(..)` | `engine/kit/README.md`, "Sparks, smoke, dust, trails" |
| lit smoke, smoke lit by fire, glowing smoke, volumetric smoke | `.Smoke` near a `p.lamp(..)`, in a game that says `fn lit_smoke() -> bool { true }` | `engine/kit/README.md`, "Smoke that takes light" |
| depth of field, DOF, bokeh, blurred background, out of focus | `p.sharp_at = 0.46`, metres to what is held in the hand, and the room behind it goes soft, in a game that says `fn depth_of_field() -> bool { true }` | `engine/kit/README.md`, "Looking at a thing in the hand" |
| motion blur, lens flare, film grain, chromatic aberration, ray tracing | not here | |
| realistic, realism, better graphics, better lighting, AAA, flat, finished | no switch, and no single effect does it: first real shapes and surfaces on the few things that fill the picture, then light and air, and mind how many triangles that takes | `engine/docs/looks.md`, from the top |

## 1. Focus on 3 to 5 hero things

List what fills the screen most: what the player steers, the main opponent/hazard, the ground, and 2 or 3 large landmarks. Put almost all art effort into those. Five strong assets beat twenty rushed ones.

- **One sample first:** bring one asset all the way to full quality and inspect it with `orc model` before building the rest.
- **Readable size:** the player piece should cover ~1/6 to 1/4 of screen height; a boss/major opponent ~1/2. Move the camera closer if details disappear.
- **Three scales of shape:** strong silhouette (checked by `orc model`'s black outlines), clear medium forms, and fine detail in selected spots. Break perfect straight edges.
- **Budgets (keep total game assets under 20 MB):**

| Asset | Triangles | Texture |
|---|---|---|
| Player piece (all parts) | up to 15,000 | 1024 main, 512 small |
| Major opponent (all parts) | up to 50,000 | 1024 |
| Ground or large landmark | 6,000 - 8,000 | 1024 |
| Distant landmark (separate file) | 1,000 | 512 |
| Midground prop | 1,000 - 3,000 | 512 (1024 if close) |
| Repeated prop (100x) | 300 | 512 |

## 2. Sculpt and bake

Procedural code meshes (`kit.Mesh`) cannot carry baked textures. `orc doctor` decides which tool makes the models, one for the whole game:

- **It finds clang 16 or newer: `orc make NAME`,** from a shape in `models/NAME.blood`. Its guide is `engine/docs/models.md`.
- **It finds none: `engine/art/sculpt.mjs`,** by the steps below. Don't install clang without asking your person.

`engine/art/sculpt.mjs` runs in Node only (seconds) and bakes colour, height/normal relief, roughness, metallic, and occlusion into one `.glb`. Try `node engine/art/milestone.mjs` then `orc model assets/milestone.glb` as a reference (delete `assets/milestone.glb` if unused).

1. Write `art/NAME.mjs` importing from `'../engine/art/sculpt.mjs'`. Metres, `+Y` up, `-Z` forward.
2. Build surfaces with `loft`, `lathe`, `ball`, or parametric `(u, v)` functions (`lathe` and custom shapes need `shape.middle = () => [x, y, z]` so normals face outward).
3. Pack parts onto a skin (`m.skin('NAME', 1024)`, `s.sheet(shape, [across, along], [texels, texels], look)`) and write `assets/NAME.glb` with `m.save(process.cwd())`. Add `.model("NAME.glb")` in `about()` and a line in `CREDITS.md`.
4. **Five surface layers in `look(u, v, p, n)`:**
   - Broad light/dark patches (~0.5 m wide) so no two sides match.
   - Dark crevices/joints/cracks and slightly rubbed pale edges.
   - Weathering: streaks under ledges, dust/moss on upward normals (`n[1]`), dirt near the base.
   - Fine millimetre grain in relief (`h`) and roughness (`r`).
   - Varying roughness: worn spots shine, dirt stays matte.
5. Share 3 or 4 material functions across all `art/*.mjs` files so the world feels cohesive.
6. **Articulated opponents:** stone golems, statues, and robots work well as separate sculpted `.glb` parts parented at joint pivots (fill joints with glowing core/metal so bends show no gaps; drive legs by metres walked, not elapsed time). People and animals need a rigged skeleton `.glb` (`fn figures()`) or full armour/helmets.

## 3. Ground, seams, and foliage

- Build the main floor as one layout model (uneven joints, cracks, recessed earth) rather than loose floating slabs.
- Dress every seam where walls, posts, or rocks touch ground (tufts, chips, dark earth rim).
- Vary repeated props by deterministic place-based turn, scale (`0.85..1.15`), and slight tint — never by time.
- Build hedges, bushes, and grass with real leaves (`kit.leaves_on`, `kit.ivy_along`, `kit.tuft` using `.Leaves` + `thin: true` + `casts: false` over a dark `.Leaves` core), never bare green boxes.
- Frame the horizon with tall uneven silhouettes (trees, cliffs, walls).

## 4. Light and air presets

Pick the closest preset and tune one number at a time:

| Field | Garden, low sun | Coast, noon | Night on ground | Space |
|---|---|---|---|---|
| `sun` | `0.74, 0.50, 0.46` | `-0.62, 0.70, 0.44` | `0.46, 0.66, 0.40` | `0.96, 0.53, -0.16` |
| `sun_color` | `0xFFDCA8` | `0xFFE9C6` | `0x6C8AD2` | `0xFFE7CB` |
| `sky` | `0x3E669C` | `0x306CBC` | `0x070E26` | `0x03051B` |
| `horizon` | `0xD9C4AC` | `0xB8D2E2` | `0x1C2F58` | `0x111436` |
| `shade` | `0.45` | `0.37` | `0.34` | `0.23` |
| `vivid` | `1.0` | `0` | `0` | `0` |
| `haze` | `210` | `250` | `250` | `0` |
| `mist` | `0.55` | `0` | `0` | `0` |
| `clouds` | `0.38` | `0.36` | `0.36` | |
| `exposure` | `1.26` | `1.32` | `1.12` | `1.0` |
| `stars` | | | `0.8` | `1.0` |

- Put a low sun behind and to the side of the player's shoulder so both the player's back and facing enemies catch light and cast readable shadows.
- Keep `haze` subtle (`>= 210` m); use low `mist` (`mist_level` below the play floor) for depth without washing out foreground colours. Set `shaded: false` and `casts: false` on cloud/mist shapes.
- Keep the world palette quiet and reserve one strong accent colour for gameplay cues (goal, danger, active route).

- **A target look:** with a photo, a painting or one film picture of the mood that is wanted, `orc see win --at 9s --match ../target.jpg` names what differs, the biggest first, and the setting to move. Change one or two at a time and look each time. It compares mood, not content, and a good number is no proof of a good picture: when it says LOST (near things in the dark, under haze or without colour, a figure that hardly stands out), stop and give that back, even if the number rises. The target stays outside of the game's folder.

## 5. Signs, HUD, and self-critique loop

- Keep HUD sparse and legible (`size >= 4`, `5` for main counts). Place text on the quiet half of the frame (`kit.camera_beside` for title/end screens); back it with a tight dark glass box (`kit.rgb(0x101418).faded(0.7)`) whenever it sits over bright or busy scenery.
- Capture and inspect **five large pictures** (`--size 1440x810`): title, active gameplay, win, loss, and a close-up of the hero/opponent. Name the three worst beginner tells in each pass, fix them, and re-inspect until none remain.

For overlapping glass, put each pane in its own thing. The camera orders whole panes from far to near by the middle of each mesh.
For a sheet seen from either side, set `doubleSided: true` on its material.
For a grate or a leaf, use `MASK` with `alphaCutoff` (default 0.5). The holes let light through.
Use `BLEND` for a visor on a figure. Its place among other panes goes by the middle of the pose.
For a fringe on a figure, use `MASK` and `doubleSided`.
