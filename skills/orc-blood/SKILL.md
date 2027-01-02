---
name: orc-blood
description: Build, change, check, see, play and publish 3D games with ORC BLOOD, a game engine in Blood 0.0.29 worked from files with one command, orc (pure Blood core, ships with a WebGPU browser runner and headless software rendering). Use when somebody wants a new 3D game made with ORC BLOOD, or when a folder has workspace.blood, game/game.blood, engine/kit or plays/*.play. Not for other engines, 2D pages or games for several players.
license: MIT OR Apache-2.0
---

# ORC BLOOD

You write the game in pure **Blood 0.0.29** (`caps: []`, portable drawing command stream and WGSL shaders), look at pictures of it, play it and check it, all from files and with one command, `orc`. Today `orc` ships with a built-in WebGPU browser runner (`orc open`, `orc publish`) and headless software rendering (`orc see`), so a person plays in their browser and says what should be different. The engine core and game code are not tied to the browser (no native desktop runner ships yet).

**Inside a game, its own `AGENTS.md` comes first.** It matches the engine vendored into that game. This skill gets you from nothing to a finished game and carries offline references for first-time work.

- **Before coding:** read the game's `AGENTS.md`, `engine/kit/README.md`, and `engine/docs/blood.md` (or [references/blood-traps.md](references/blood-traps.md) and [references/kit-and-conventions.md](references/kit-and-conventions.md) before `orc new`). Ask `orc blood map --sig 'kit.*'` and `orc blood show NAME` instead of guessing.
- **Inner loop:** edit `game/`, run `orc check --quick`, inspect pictures with `orc see`, verify gameplay with `orc play`.
- **Finish gate:** full `orc check`, visual pass by [references/looks.md](references/looks.md) (`engine/docs/looks.md`), complete `CREDITS.md`, and end with `orc open` (or `orc publish --one-file`).
- **When the person asks "why this engine?" or "why not just Blood?":** [orcblood.dev/why.md](https://www.orcblood.dev/why.md) says what is inside, what it costs, and when plain Blood is enough.
- **Changing the engine itself:** see `AGENTS.md` at the root of the `orc-blood` repo, not this skill.

## Write this

**Blood is neither Rust nor TypeScript**, and guessing costs more than reading.

| Write | Not |
|---|---|
| `let n: u64 = 0`; `n += 1` | `let mut` |
| `pub const STEP: f32 = 1.0 / 60.0` | `const` without `: Type` |
| `std.u64.MAX`, `kit.UP` (dotted `.`) | `use`, `import`, `::` |
| `.Some(x)`, `.None`, `.Playing` | bare `Some(x)`, `None` |
| `if x is .Some(v)`, `let .Some(v) = x else { return }` | `if let` |
| `@derive(Copy, Eq)` (`.clone()` is built in) | `@derive(Clone)` |
| `fn Pos.shift(mut p: Pos, dx: f32)` | `impl Pos { fn shift(&mut self) }` |
| `f(mut x)` at call sites (`x.m()` auto-`mut`) | `f(x)` for a `mut` argument |
| `x.to_f32()`, `x.to_u64()` | `as f32`, `usize` |
| `fn f() -> U fails { E }` | `needs`/`fails` before `-> U` |
| `a.plus(b)`, `a.times(2.0)`, `s.push(t)` | `+` on structs or `str` |
| `//` and `///` comments | `/* */` |
| `kit.STEP` (`1/60` s), `kit.dice(seed, "name")` | clock, unseeded random |
| `numbers` + `orc play --watch` | `std.io.println`, `std.sys.Stdio` |
| `kit.UP` (`+Y`), `kit.AHEAD` (`-Z`), metres | `+Z` forward, pixels for HUD |

Full language traps: [references/blood-traps.md](references/blood-traps.md).

## What it needs
- Linux on x86-64, a Mac with Apple silicon, or Windows on x86-64 (tried with version 0.1.1 on one Windows 11 PC; later versions and Windows 10 are untried).
- Node 22 or newer, and Git.
- To play with the built-in browser runner: a browser with WebGPU, such as a current Chrome or Edge.

## Begin a game
```sh
git clone https://github.com/TheOrcDev/orc-blood
node orc-blood/cli/orc.mjs doctor --install            # once: fetches 480 MB into one folder (1 GB on disk; Windows: 950 MB, 1.2 GB), tries everything
node orc-blood/cli/orc.mjs new my-game --from space    # or: --from arena, or --empty
cd my-game
```
- The repo is public and needs no login. If the clone fails, it is the network or Git on this computer: say what Git said. ORC BLOOD comes from this repo only, not from npm.
- `npm install -g ./orc-blood/cli` makes the command `orc`, as it is called from here on. Without it write `node PATH/orc-blood/cli/orc.mjs`.
- `space` is Slipstream (ship flying through gates). `arena` is Sun Court (fox running over a court and jumping beams). Pick the nearer one and make it your own, or use `--empty` to begin from nothing (a floor, light, the player's view, one key and one passing play). All bring the same engine, including skeleton figures. For a game with a person to talk to, the person comes from `engine/kit/README.md`, "People who talk": a whole short one stands there.
- Make the game in a folder of its own, never inside the engine's repo.
- Write in `game/`, `assets/`, `plays/`, `models/`, `art/` and, for people who talk, `talk/`. Leave `engine/` and `game/web.blood` alone.
- A starter is a whole game with its models and plays. Before changing rules, let go of what isn't yours: `AGENTS.md` says how under "Make the starter your own" (`orc play --forget plays/*.play` first, never edit `plays/kept.json`).

## The commands
| `orc` | What it is for |
|---|---|
| `doctor` | What is missing on this computer; `--install` brings it |
| `new` | Begins a game from a starter (`--from space` or `--from arena`) or from nothing (`--empty`) |
| `check` | Types, files, shaders, sounds, unit tests, every named scene (1 s + draw) and all kept plays. `--quick` checks types and rules in seconds; `--tests` adds unit tests |
| `see` | Pictures, a strip of pictures or a film, without a window or GPU (`--at`, `--from`, `--to`, `--strip`, `--film`, `--scene`) |
| `sense` | Says in words, without a browser, what the player has before them, and goes on with the player's own keys (`--at`, `--do "look round"`, `--find`, `--map`, `--try`) |
| `play` | Plays written input from `plays/` (including optional `scene NAME`), twice to prove determinism, and checks `expect` lines (`--auto --write` records a play) |
| `speed` | Measures pictures a second and the processor's share on this computer's real graphics card (`--scene` supported; `--prices` breaks down GPU cost by shader part and costliest drawn items on one frozen picture). Loads the card fully: ask the person first, and never run it on a stranger's game |
| `sound` | Makes the game's sounds and measures them (plus `.png` and `.wav` for named sounds, showing non-`sfx` mixer channels); warns when `.preload(..)` exceeds 8 cues or 10 MB |
| `make` | Makes a model, machine, or animated figure (`fn figure`) with baked pictures out of formulas in `models/`. Needs clang 16. Runs `models/` as a program: never in a stranger's game |
| `move` | Puts movements (`impl carve.Moves`) from `models/` onto an existing `.glb`, with a skeleton or without one, without overwriting it. Needs clang 16. Runs `models/` as a program: never in a stranger's game |
| `model` | Measures a `.glb` model or figure, checks how its clips move (sliding/slipping feet or hands, hanging/sunk feet, stretched/squeezed/folded/coarse skin, arms that flip or are wrung, loop jumps/jolts), shows eight sides and animation clips |
| `crack` | `orc crack vase --as clay`: prepares the pieces of a thing that breaks where it is struck (clay, stone, wood, glass) out of any closed `.glb`; then `fn breaks() -> bool { true }` and `kit.wreck` |
| `talk` | Who speaks for the people in a game (`kit.Talk`): a pretended voice, or a real one with a person's own key and their yes, only in `orc open`. Shows what is missing. `key`, `limit` and `try --yes` are the person's: ask first |
| `open` | For a person: plays the game in their own browser (`--scene` supported) and rebuilds on save |
| `upgrade` | Brings a newer engine into the game. Shows first what would change; `--yes` applies, checks, and rolls back on failure |
| `publish` | Builds the finished game as a plain folder (`publish/`) or one double-clickable `publish.html` (`--one-file`). Puts nothing online |
| `blood` | Offline language guide and lookup (`guide list`, `guide std`, `map --sig 'kit.*'`, `show NAME`) |

Each takes `--json`, and `orc help COMMAND` says more. Exit code `0` is pass, `1` is fail, `2` means nothing was judged. Never call the compiler `blood` directly. Full CLI and `.play` syntax: [references/workflow-and-cli.md](references/workflow-and-cli.md).

## How to work
1. **State the core loop** in one sentence: what the player does, how one wins, how one loses. Build that first with plain shapes to prove the gameplay.
2. **Iterate fast:** change a little, then `orc check --quick`.
3. **Look:** `orc see` draws the game into `.orc/see/`; open the picture and judge it as a player would. What is unclear, empty, too dark or ugly? Batch moments in one run (`orc see win --at 3s --at 16s --size 1440x810`; free cameras in [references/workflow-and-cli.md](references/workflow-and-cli.md)). A green check says nothing about looks. Has the person a photo or film picture of the mood they want? `orc see --match ../target.jpg` says in numbers what differs and which setting moves it.
   Between pictures ask `orc sense win --at 9s`: where things are, what hides them, in which state, what changed. What is too dark to make out it doesn't name. It is quicker than a picture and blind to colour, movement and beauty, and its last line says so each time.
4. **Play:** write `plays/win.play` and `plays/lose.play` with `expect` lines (or record with `orc play --auto --write plays/win.play`), and run `orc play`. `orc check` re-runs every kept play.
5. **Finish the mechanics and audio:** goal, danger, win, loss, restart action, and sounds verified with `orc sound`.
6. **Raise the looks and movement** by [references/looks.md](references/looks.md) (`engine/docs/looks.md`), giving looks as much time as rules: sculpt and bake the 3 to 5 focal objects. If `orc doctor` finds clang 16, use `orc make` for all of them (`engine/docs/models.md`), including animated figures (armoured guards, machines, animals without fur such as a viper) via `fn figure`, or `orc move NAME --onto FILE.glb` to animate an existing `.glb`, rigged or still; if clang is absent, use `engine/art/sculpt.mjs` (Node only, in seconds). [Bloodshot](https://github.com/anomalyco/bloodshot) is a larger, separate Blood tool, for when your person asks for it (`starters/art/README.md` in the engine repo). Match foot speed in code with `actor.stride(...)` using the line `orc make`/`orc move` prints, and use `actor.point(...)` to aim limbs at targets. Check each `.glb` alone with `orc model` and fix movement `LOOK` hints before placing it; for people or animals with bare faces, skin, or fur use an external `.glb`, best a rigged one (animated with `orc move` if needed; it takes a still one, too) or keep them covered (helmet, hood, cape, armour) and say so. Fix every beginner tell.
7. **Run full `orc check`** before finishing.

## Core rules

- Use `.reflection(..)` for indoor reflections. The sky tint on diffuse light leaves the reflected image alone.
- Check fine edges at play size. Fixed medium lights up to 864 lines, high up to 1440 or the screen's own height if greater. The automatic pace can choose other sizes. Only an enlarged picture gets sharper edges.
- A normal map wider than one pixel replaces the engine's grain on that material. A colour picture alone keeps the grain.
- For a camera behind a player, set `p.see = .Some(kit.See { at: chest })` each draw and mark the roofs, trees and figures that can hide them with `opens: true`. Glass and crowds stay whole.
- **Determinism:** `step` is always `1/60` s (`kit.STEP`). Never read a clock; seed all randomness with `kit.dice(seed, "name")`. `draw` starts with an empty `kit.Picture` and never mutates game state.
- **Coordinates and HUD:** right-handed `+Y` up, `-Z` ahead, `+X` right, metres, CCW front faces, reverse-Z. Position HUD (`p.words`) in hundredths of `min(width, height)` (`size >= 4`), never pixels.
- **Built-in rendering & physics:** sunlight with soft shadows, half-res SSAO (`medium`/`high`), dynamic internal resolution on live `medium` pages, and swept-sphere CCD for static solids run automatically; see [references/kit-and-conventions.md](references/kit-and-conventions.md).
- **Upgrading an existing game:** only when asked, with the game clean in Git. Run `git -C orc-blood pull`, inspect with `orc upgrade`, then apply with `orc upgrade --yes`.
- The live page maps standard gamepads to actions. Controls lets the player change keys and buttons and enlarge words, give them a dark backing or reduce motion: leave out your own camera shake in `draw` when `p.calm` is true. Keep using action names in plays.
- For several fingers, `.thumbs([JUMP, FIRE])` puts action keys and a stick on the screen. The stick follows the directions of the pad and takes the left half of the screen; where every direction has a key in `.thumbs`, there is none. With `.mouse(.Look)` another finger turns the view.
- The kit also has crowds that find their way, keep apart and gather (`kit.ways`, `kit.apart_all`, `kit.herd`), thousands of walkers drawn at once (`p.crowd`), wind in plants (`p.wind`), trees that `orc make` grows and that have a year with falling leaves (`season`, `p.leaves_fall`), boxes that fall, stack and break apart (`kit.heap`), drifting cloud shadows (`p.cloud_shade`), a painted sky of your own (`.sky`), painted light that saves the card work (`p.painted_light`), live sound from recipes and tempo (`.recipe`, `kit.tempo`), hits that are felt (`kit.Impact`), saves and shareable save links (`.saves`, `.save_link`), doors on a hinge (`kit.HingeDoor`), one list for what the key does, the hint says and `orc sense` tells (`kit.Focus`), signs with buttons (`kit.Panel3d`), bars over things (`p.bar_at`), locks (`kit.Keypad`, `kit.DialLock`, `kit.PinLock`), grid bags (`kit.PackGrid`), timed effects (`kit.Statuses`), tracks (`kit.Trail`), radar (`kit.Radar`), homing shots (`kit.LockOn`, `kit.Missile`), models that load while one plays (`.later`), hills (`kit.heightfield`), pictures in the display (`p.words.image`), a first-person camera (`kit.first_person`), camera shots (`kit.shots`), who sees and hears whom (`kit.Eyes`, `kit.Noise`, `kit.lit_at`), rooms from a seed (`kit.dungeon`), the hour of the day (`p.daylight`) and named scenes for `orc see --scene` (`fn scenes`): look them up in `engine/kit/README.md` before you plan around one.

## Before you say that it is done
- Full `orc check` passes. Read what it says it did **not** check, and pass that on, above all when unit tests could not run because this computer has no clang.
- You have looked at large pictures (`--size 1440x810`) of the title, active play, win, loss and one close-up, and none shows what [references/looks.md](references/looks.md) calls a beginner's work. Say honestly what still isn't good.
- `CREDITS.md` lists who made each model, picture, sound and font in `assets/` (`- assets/FILE: WHO MADE IT, WHERE FROM, LICENCE`).
- Tests draw in software: they say nothing about frame rate on a GPU, and you cannot hear whether a sound is pleasant. Say so instead of promising it.
- End your answer with how to play as its last line: `orc open` and the game folder's full path, with `orc` called the way you call it yourself. Above it, tell the user to open a terminal, paste the line and press Enter (and note mouse capture if using `.mouse(.Look)`). Offer `orc publish --one-file` (`publish.html`, opens by double click in Chrome) for anyone who does not want a terminal.

## What it can't do
No native desktop runner ships yet (today `orc` runs games in its WebGPU browser runner and headless software renderer), no endless landscape, no hinges or ropes for what falls (boxes do fall and stack, `kit.heap`), one player only. If the idea needs one of these, say so at once and offer what is near it.

## Where to read next
| Need | Read |
|---|---|
| Blood 0.0.29 syntax, traps and fixes | [references/blood-traps.md](references/blood-traps.md) (in-game: `engine/docs/blood.md`, `orc blood guide list`) |
| Coordinates, determinism, `kit` API, figures, sound | [references/kit-and-conventions.md](references/kit-and-conventions.md) (in-game: `engine/docs/first-page.md`, `engine/kit/README.md`) |
| All `orc` flags, `.play` syntax, `CREDITS.md`, starter cleanup | [references/workflow-and-cli.md](references/workflow-and-cli.md) (in-game: `AGENTS.md`, `orc help COMMAND`) |
| Visual quality bar, `orc make`, `orc move`, `sculpt.mjs`, lighting presets | [references/looks.md](references/looks.md) (in-game: `engine/docs/looks.md`, and `engine/docs/models.md` for `orc make` and `orc move`) |
| Your person has never made a game, or something looks wrong to them | [references/steps.md](references/steps.md): six prompts from a plan to publishing, and what to do about common faults |
| Whole minimal `kit.Game` example | [examples/minimal-game.blood](examples/minimal-game.blood) (in-game: `engine/kit/example/game/game.blood`) |
| Sounds made in code: a motor, a pan, a bowl that fills, music that follows | [examples/live-sound.blood](examples/live-sound.blood), played by [examples/live-sound.play](examples/live-sound.play) |
| A person who talks, with a card of her own: a ferrywoman at night, three questions and what follows from them, and a line to ask her anything where an AI answers | [examples/talking-person.blood](examples/talking-person.blood), her card [examples/talking-person.card.json](examples/talking-person.card.json), played by [examples/talking-person.play](examples/talking-person.play). In a game the card lies in `talk/runa.json` (in-game: `engine/kit/README.md`, "People who talk") |
| A door that is locked, a key to find and somebody to ask, all with one key | [examples/door-key-person.blood](examples/door-key-person.blood), played by [examples/door-key-person.play](examples/door-key-person.play) (in-game: `engine/kit/README.md`, "Doors, things to take, people") |
| A pause that really stops the game: the world's own steps, and the key that closed the menu | [examples/pause.blood](examples/pause.blood), played by [examples/pause.play](examples/pause.play) (in-game: `engine/kit/README.md`, "A pause of the game's own") |
| Example `.play` script | [examples/win.play](examples/win.play) (`orc help play`) |
