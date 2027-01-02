# ORC BLOOD workflow, CLI reference, and `.play` scripts

Run everything through `orc` — never invoke `blood` directly. `orc` pins Blood 0.0.29, LLVM (`clang`/`wasm-ld`), Playwright, and headless Chrome in one folder (`~/.local/share/orc-blood`, `%LOCALAPPDATA%\orc-blood`, or `ORC_HOME`), handles wasm32 workarounds, and serializes parallel builds.

Every command prints concise text by default or JSON with `--json`. Exit codes: `0` pass, `1` fail, `2` not judged (bad flags, missing tool, or play without `expect`).

## Making a starter your own

`orc new my-game --from space` (or `--from arena`) copies a complete working game with models and passing plays; `orc new my-game --empty` begins from nothing (a floor, light, camera, one key and one passing play) so nothing has to be thrown away. Before changing a starter's rules into another game:

1. Forget and remove starter plays: `orc play --forget plays/*.play`, then delete those `.play` files. Never edit `plays/kept.json` by hand — a deleted play still listed there fails `orc check`.
2. Keep `game/web.blood` and `game/package.blood`. Replace the other `game/*.blood` files a bit at a time while keeping `orc check --quick` green.
3. Delete unused starter files from `assets/` and remove their lines under "What it began from" in `CREDITS.md` (keep lines for any asset you keep).
4. Write `auto()` in `game/game.blood` and record `plays/win.play` with `orc play --auto --write plays/win.play`, then append `expect` lines (plus `wait 3s` if the end screen settles later). Also write `plays/lose.play` and a restart check.

## Command reference

### `orc doctor [--install [--again]] [--engines] [--clean] [--json]`
Checks prerequisites and installs pinned Blood 0.0.29, LLVM, Playwright, and headless Chrome into one folder (480 MB download, ~1 GB unpacked; Windows: 950 MB / 1.2 GB) and smoke-tests them. `--engines` optionally checks (and with `--install` fetches, 236 MB on Linux x86-64) pinned headless Firefox and WebKit (Safari's engine) builds into the same folder for `cli/web/` host checks (`npm run test:engines --prefix cli`); `orc` works without them and never fetches them unless asked. `--clean` prunes build caches from deleted projects. System `clang` 16+ is only needed for `orc make`, `orc move`, and `game/*_tests.blood` native unit tests.

### `orc new NAME --from space|arena [--json]` / `orc new NAME --empty [--json]`
Creates a game folder outside the `orc-blood` repo (`NAME` must be empty except dotfiles like `.git` or `.claude`, and what `npx skills add` places there). Copies `engine/` (kit, docs, `engine/art/sculpt.mjs`), `game/`, `plays/`, `CREDITS.md`, and `AGENTS.md` (plus starter `assets/` with `--from`). With `--empty`, writes a minimal single-file game (a floor, light, camera and one key) and `plays/start.play` instead of a starter.

### `orc check [--quick | --tests] [--save-shots] [--compare-shots DIR [--threshold N]] [--json]`
Checks types, folder rules, missing files, shaders, figure clip/joint string literals, sounds, unit tests, and every kept play in `plays/kept.json`. Kept plays may include `see [LABEL]` or `see at TIME [LABEL]` lines to render and check those replay moments in WebGPU. Emits a `LOOK` hint (without failing) when loaded `.glb` models exceed safe decoded GPU memory limits on any quality level, and when nothing of the game is in view for two seconds or more of a play while its state is `playing`: then look at that moment with the command it names, for the camera may stand below the ground or look away.
- `--quick`: types, folder rules, and clip/joint names in seconds (inner loop).
- `--tests`: `--quick` plus native unit tests (for tuning numbers).
- `--save-shots`: keep PNG screenshots of checked replay `see` checkpoints in `.orc/check/` (full `orc check` only; cannot be combined with `--quick` or `--tests`).
- `--compare-shots DIR [--threshold N]`: compare checked replay `see` checkpoints against baseline PNGs in `DIR` (cannot alias `.orc/check/`); writes amplified `diff-*.png` into `.orc/check/` on mismatch and fails on missing, invalid, mismatched-size, zero-checkpoint, or over-threshold comparisons.
- Always ends by listing what it did **not** check — report that honestly to the user.

### `orc see [PLAY] [options]`
Renders screenshots, strips, or `.webm` films headlessly into `.orc/see/` (software WebGPU: for looks and errors, never for FPS benchmarks). Reports light counts and how many things the camera sees (`drawn.lights`, `drawn.things` with `--json`) for games exporting `orc_draw_stats`, and memory weight (`drawn.memory` with `textureBytes` for sampled pictures, `screenBytes` for render targets/shadows/reflections, `bufferBytes`, `wasmBytes`, `peakWaitingBytes` as the largest command-stream hand-over, and `heaviestModels` as header-based estimates for loaded `.glb` files using `skins` as a figure heuristic and excluding morph-target storage).
- **Batch moments and cameras in one run** (one browser startup):
  ```sh
  orc see win --at 3s --at 16s --from eyes --from 26,16,22 --to 0,1,-6 --size 1440x810
  ```
- `--strip 12 --at 7.6s --for 1s`: 12-frame contact sheet (great for footsteps, swings, impacts).
- `--film --at 0s --for 5s --level low`: 30 fps `.webm` film (`--sound` mixes synchronized game audio; partial file stays playable if stopped early).
- `--left-out --from X,Y,Z --to X,Y,Z`: from outside, what the player's own camera keeps. `--whole`: leaves out nothing, for `--compare`. `--unseen`: what went to the card for nothing; one picture, half a minute to some minutes. `--left-out` and `--whole` need an engine from 0.12.0 in the game; with an older one they ask for `orc upgrade`.
- `--no-words`: hide HUD overlay. `--level low|medium|high`. `--seed N` (when no play is given). `--out FILE`.
- `--inspect`: capture a read-only scene snapshot (`camera` with `groundFootprint`, `flags`, `things` including held items, animated `actors`, ranked `lamps` with `selected`/`rejected`/`shadowSlot`, optional `solids` from `p.debug_solid`, optional `rays` from `p.debug_ray`, and main-view `topTriangles`) into `--json` and text output; capture is opt-in and skipped on ordinary frames.
- `--debug lights,bounds,solids,rays|all`: draw 3D-projected X-ray debug wireframes, light reach rings, debug rays, and a top-left legend onto the rendered PNG (emptiness and `--compare` inspect the clean rendered pixels before the overlay).
- `--compare BASELINE.png [--diff-out DIFF.png] [--threshold N] [--tile-threshold N]`: compare a single rendered screenshot against a baseline PNG (rejects aliasing baseline/output/diff paths), reporting changed-pixel fraction and max channel delta in text and `--json`, optionally writing an amplified diff PNG, and failing when unrounded diff fraction exceeds `--threshold` (default `0`). `--tile-threshold N` is a second limit for each 64 by 64 square (smaller at the right and bottom); both have to hold. Scattered specks still pass and a missing heart does not: `--threshold 0.01 --tile-threshold 0.2`. Without `--tile-threshold`, `--json` has no new fields. The worst square shows extra digits when a small difference would round to zero.
- `--match TARGET.jpg`: say in numbers how far the picture's **mood** is from a target picture on this computer (`.png`, `.jpg`, `.webp`; any size, any scene): brightness, shadow depth, contrast, warmth of light and shade, tint, fullness and spread of colours, sky, light on the ground, clarity far away. The biggest difference comes first, each with the setting that most likely moves it, its value now and one to try. In `--json` under `match`: `near`, `distance` (1 or less is near), `differences` (`what`, `area`, `game`, `target`, `off`, `says`, `settings` with `name`, `how`, `now`, `try`), `areas`, `notes`, `before` (the distance `last` time and at `first`), `lost` (what the near part or the figure has lost since the first picture of this view: `what`, `first`, `now`, `says`, `fix`; when there is any, stop and give it back) and `readable` (those numbers). "Not near" is no failure. It compares mood, not content, and a person's eye decides; the target is never copied, uploaded or packed. See "A target look" in `engine/docs/looks.md`.

### `orc sense [PLAY] [--do ORDER]... [--write FILE] [--at TIME] [--find NAME] [--map] [--try] [--near METRES] [--all] [--json]`
Says in words what the player has before them, with no browser and no picture: every thing in sight with metres, degrees left or right, its share of the picture and what hides it; what was seen before; the words on the screen; what was heard; what stands in the air. Every game drawn by the kit can be asked. A game that has `fn senses` (`engine/kit/README.md`, "What things say of themselves") also tells the state of its things and what one can do with them.
- **Ask it where, what, in which state, and what changed.** Colour, light, surfaces, movement and beauty need a picture: `orc see`. "In sight" means that nothing stands before it and that it stands out from what is behind it: sun, shade, lamps and haze are worked out for that. What doesn't is "too dark to make out", with its place and without its name, or "not sure". How bright or beautiful a place is, it doesn't know. What a figure holds or wears says so ("held or worn by barbarian") once its pose has changed between two looks. Things without a name of their own are only "shapes".
- `--do ORDER` goes on with the player's own keys, says what changed, and writes it into the play you name, `plays/walk.play` for `orc sense walk --do ..`. That is an ordinary play: add `expect` lines, and it is a test. It writes on only in a play that `orc sense` began; for another one give `--write FILE`. An order is a line of a play (`hold ahead 2s look 30 0`), or `look round`, `face NAME`, `go NAME`, `go X,Z`, or what one can do with a thing in its own words, `open cellar door`. After it has done something with a thing it waits until that rests, four seconds at the most. An order that can't be done ends with code 1, says why, and nothing after it is tried. `face` and `go` look whether the thing is ahead in the end; where it was seen and is no longer in sight, they say "not sure".
- `--find NAME`: every one seen so far, with its place, by its name or whole words of it. `--map`: what was seen so far, from above, in letters. `--try`: presses each key for half a second, says what changed and takes it back.
- What isn't sure says so: "about", "at most", "not sure". It sees between leaves and past a figure's arms and legs. Only who is drawn in a crowd is a slim box for it, and only leaves whose picture can't be read count as closed. It looks at a wide picture (16:9): on a phone held upright less is in sight at the sides. The last line of every answer says what it can't know at all (`unknown` in `--json`), also when all is well.
- `--json` has every statement of the text as data: `inSight`, `before`, `screen`, `heard`, `odd`, `dim`, `small`, `shapes`, `you`, `notSure`, `did`. The names are listed in `cli/CONTRACT.md` of the engine's repository, "What `orc sense` says".
- `--all` is **not for searching**. It also tells what no player could know: all numbers, secrets, and what stands behind a wall, under EVERYTHING, in `--json` under `everything`. Whoever has seen that can no longer say whether the game can be played. Take it in a test, or when something is wrong and you know what you look for. To find something as a player would: `--do "look round"`, `--find`, `--map`.

### `orc play FILE... [--watch NAMES] [--every TIME] [--json]`
Runs `.play` scripts twice to verify determinism and checks every `expect` line. Passing plays are added to `plays/kept.json` and re-run by `orc check`.
- `orc play --auto [--for TIME] [--seed N] [--seeds N,N,...] [--level ...] [--write FILE]`: drives the game via `auto()` and optionally writes a `.play` file (preserving trailing `expect` and `wait` lines on re-record). `--seeds 1,7,42` checks each seed in turn after one build. Leave out `--seed`, `--write` and `--forget`. Use it when a level is made from a seed, so one command finds the seed that cannot be won.
- `orc play --forget FILE...`: removes plays from `plays/kept.json`.
- `--watch score,hero.x,sound.pass`: prints tracked `numbers` and sound start counts every second (or `--every`).

#### `.play` syntax
```text
# comments start with #
seed 7
level medium                            # low, medium (default) or high
voice silent                            # nobody answers for people who talk (kit.Talk); `none`: their written lines at once, as online; without this line a pretended voice
wait 2s                                 # 60 steps = 1s (60 and 1s are equal)
tap restart                             # press an action for 1 step, release for 1
hold ahead+right 60                     # hold one or more actions
hold ahead 60 look 90 0                 # turn view: degrees right and up over the hold
wait 30 point 0.5 -0.2                  # move pointer during wait or hold (for .mouse(.Point))
until state = won within 60s hold ahead # hold until condition holds or timeout
expect state = won
expect score >= 3
expect sound.pass >= 3                  # how many times sound "pass" started
type baker How old are you?             # the player types to somebody who talks; `leave baker`: Escape, or the cross beside the line
tell answer baker 1 One loaf.           # with voice silent: the answer to the baker's first question
see mid                                 # render checkpoint at this step during orc check
see at 3s finish                        # render checkpoint at 3s during orc check
```

### `orc speed [PLAY] [--at TIME]... [--level low|medium|high] [--scene NAME] [--size 1920x1080] [--least 60] [--seed N] [--prices] [--json]`
Measures pictures per second, slowest frame (`p99` frame interval), median frame work (`own` ms, including `step`, `draw`, and `words`), and CPU share at 60 fps on this computer's real graphics card without a window (always at a fixed level). With a play, measures at `--at` moments (or 25%, 50%, and 75% by default); `--seed` and `--scene` are only for runs without `PLAY` (a play sets its own); `--least 60` fails if any moment drops below that rate. **Loads this computer's real graphics card fully: ask the person first, and never run it on a stranger's game.**
- `--prices`: freezes one settled steady picture (default `1s` without a play, or play midpoint with a play; at most one `--at`, not with `--least`) and runs paired ABBA WebGPU timestamp-query ablations across marked WGSL shader parts (`// part: NAME => REPLACEMENT` ... `// end: NAME`) and the costliest drawn shapes, models, and figures (`orc_draw_stats.items`). Suppresses below-noise deltas in both text and `--json`.

### `orc talk [try | key GATEWAY | limit DOLLARS] [--json]`
Who speaks for the people in a game (`kit.Talk`). Without a word it shows the voice of `talk/settings.json`, what is missing for it, the cards, and what was spent today. `key`, `limit` and the yes to `try` belong to a person: a real voice costs their money. Never ask for a key, never write one into a file or behind a command. `orc talk try` without `--yes` only says what trying would cost, usually and at the very worst, and asks nobody anything: show both sums to the person, and run it with `--yes` only after they said yes to them. Never give that yes yourself. Everything works without all this, with the pretended voice.

### `orc sound [NAME...] [--json]`
Synthesizes and measures every game sound (duration, peak, loudness, low/mid/high balance, laptop speaker clarity, clipping/silence/ticks). Emits a `LOOK` hint when a game preloads more than 8 cues or more than 10 MB of sound files behind the loading page. Passing sound names also writes `.png` waveform/spectrum plots and `.wav` files into `.orc/sound/`.

### `orc make NAME [--draft] [--size 1024] [--triangles 9000] [--json]`
Makes `assets/NAME.glb` out of the shape in `models/NAME.blood` (including animated figures and machines via `fn figure`) and judges it as `orc model` does, including movement checks and the exact `actor.stride(...)` line. Needs `clang` 16+. Guide: `engine/docs/models.md`. It builds what lies in `models/` into a program and runs it: never in a stranger's game. It writes only over models it made itself.

### `orc move NAME --onto FILE.glb [--json]`
Applies movements written with `impl carve.Moves` in `models/NAME.blood` (`joints: [...]` in place of `points`, including `.Swim` lines of 2+ non-upright joints, optional `blade`, `clips`, `pose`) onto an existing rigged `FILE.glb` (facing `+z`, in metres) and writes a new `assets/NAME.glb` without touching `FILE.glb`. Keeps existing clips (replacing same-name clips and reporting it), keeps `asset` copyright/author/licence fields (`copyright`, `extras`, `extensions`), refuses skeletons stretched unevenly above their joints, prints the `stride` line also for legless figures, and runs `orc model` with movement checks on the output. A `FILE.glb` **without a skeleton** gets one: its lines have `points` in metres, as in `orc make`, `fn still` says how tall it is and which way it faces in the file, and its skin weights are worked out from its shape. Without `models/NAME.blood` it only draws `.orc/see/points-NAME.png`, the model over a grid to read the points from (verdict FAIL: nothing has moved yet). See "A still file" in `engine/docs/models.md`. Needs `clang` 16+. Never run in a stranger's game.

### `orc model FILE.glb [--clip NAME | --quick] [--out SHEET.png] [--json]`
Measures a `.glb` model or skeleton figure (metres, facing, triangles, holes, normals, textures) and renders an 8-view + 4-silhouette sheet into `.orc/see/`. For figures, also prints clip names, joints, foot speed (`pace`), `stay` / `stay_between` timestamps, footstep times, a 12-frame clip sheet, and movement `LOOK` hints (foot or hand that slides or slips, foot that hangs or goes into the ground, skin stretched, squeezed, folded or too coarse, jump or jolt where a round begins anew).
- `orc model --measure FILE1.glb FILE2.glb [--max-triangles N] --json`: fast geometry-only check (no render, no skeleton files). `--max-triangles N` fails a file with more triangles than N (exactly N passes). A file with bones is not compared. `--json` has `maxTriangles` when the option is given.

### `orc open [--seed N] [--no-browser | --window]`
Serves the game in the built-in WebGPU browser runner and rebuilds live on file save (`Ctrl+C` stops it). Do not run `orc open` yourself and leave it hanging — give the exact `orc open /full/path/to/game` line as the last line of your answer to the user.
- **`--seed N`:** begin that world (`?seed=N`) and come back to it after a change. Nothing of a save is loaded or kept. N is a whole number from 0 to 18446744073709551615.
- **The game can't start in the person's browser:** the page asks for the graphics card again for about five seconds, says what it found, and tries once more after two minutes; `orc open` prints the reason. On a phone, a tablet or a headset it only says that this device can't run the game yet, and has the button. `orc open --window` opens the game in a Chrome window of orc's own, with WebGPU switched on where Chrome holds it back (often on Linux). It needs Chrome, Edge or Chromium on this computer, and a person who sits at its screen. It has its own profile, reaches only this computer and leaves the person's browser alone. Chrome calls that switch one for one's own development: **ask the person first**, and never change their browser's settings.
- **Live-page browser diagnostics:** `window.orcSound.stats()` returns `{ requested, started, droppedLate, unavailable, preloaded, byName, recentDrops }`; `window.orcTook` exposes `{ between, work }` (milliseconds since the previous picture, and milliseconds until the card reported it done; set on non-paused visible frames, with `?level=` too; for looking, may change); `window.orcStats()` returns a detached performance and memory snapshot (`fps`, `between`, `work`, `stepMs`, `drawMs`, `passes`, `draws`, `instances`, `triangles`, `lights`, and `memory` with `textureBytes`, `screenBytes`, `bufferBytes`, `wasmBytes`, `waitingBytes`, `peakWaitingBytes`, and `heaviestModels`); `window.orcStats({ slowFrames: true })` adds `slowFrames: { frames, p95, worst }` for the last 600 counted pictures (nearest-rank 95th and longest, milliseconds to two decimals; `{ frames: 0, p95: null, worst: null }` when none have counted; a copy, for looking, may change); `?stats` shows a non-interactive top-right overlay updated at most every 250 ms. Out-of-memory stops (WASM heap exhaustion or `GPUOutOfMemoryError`) show a plain player message with a clickable lower-quality link (or close-other-tabs advice on `low`), while `orc play`/`orc see`/`orc check` report live memory bytes and the heaviest loaded `.glb` model.

### `orc publish [--out FOLDER] [--one-file [--out FILE.html]] [--max-bytes N] [--json]`
Runs full `orc check`, bundles the game + built-in WebGPU browser runner + `licences.html` into `publish/` (or a single double-clickable `publish.html` with `--one-file`), and smoke-opens it once. Puts nothing online. The folder report shows the packed size before the first picture (`startup.bytes`) and the whole folder (`bytes`). With `--one-file`, the page downloads in full, text output lists the largest five embedded files (`input -> embedded`, compression, observed usage), and `--json` includes the full `assets` and `summary` (raw `inputBytes`, `compressedBytes`, `embeddedBytes`, compression `gzip` or `none`, and observed usage `startup`, `replay`, `both`, or `unknown`). `--max-bytes N` stops if that folder or page is larger than N bytes (exactly N passes). The last version stays, and `--json` then has `maxBytes`. What others put in the folder (`leftAlone`) is not counted.
- Requires a `CREDITS.md` line for every file (or folder) under `assets/`:
  ```text
  - assets/ship.glb: Author Name, Source URL or "made here", MIT
  ```

### `orc upgrade [--yes [--keep]] [--anyway] [--back] [--json]`
Updates a game's vendored `engine/`, pinned Blood version, and `AGENTS.md` from the local `orc-blood` checkout (run `git -C orc-blood pull` first). Without `--yes`, previews changes and breaking notes from `CHANGELOG.md`, and after `LOOK` the place in `game/` where it can tell that a line is missing. It never writes into your own files there. With `--yes`, upgrades, runs `orc check`, and automatically rolls back on failure (use `--keep` to fix breaking changes in `game/`).

### `orc blood guide|show|map ...`
Read-only access to Blood's built-in docs and live symbol tables inside a game folder (`orc blood guide list`, `orc blood guide std`, `orc blood map --sig 'kit.*'`, `orc blood show NAME`).
