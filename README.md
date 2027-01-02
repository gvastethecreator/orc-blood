<p align="center">
  <img src="docs/readme/header.webp" width="838" alt="ORC BLOOD: the head of an orc beside the name, on black, with blood dripping from the lower edge">
</p>

<h3 align="center">You say one sentence.<br>Your coding agent builds 3D games.</h3>

<p align="center">
  <a href="https://blood-lang.org/"><img alt="Made with Blood" src="https://shieldcn.dev/badge/made_with-Blood-a80f16.svg?size=xs&amp;mode=dark&amp;split=true&amp;labelColor=26262b&amp;labelTextColor=f2ede4&amp;valueColor=ffffff&amp;labelOpacity=1&amp;logo=lu:Droplet&amp;logoColor=ff6b63"></a>
  <a href="https://caniuse.com/webgpu"><img alt="Ships with a WebGPU browser runner" src="https://shieldcn.dev/badge/ships_with-WebGPU_browser-a80f16.svg?size=xs&amp;mode=dark&amp;split=true&amp;labelColor=26262b&amp;labelTextColor=f2ede4&amp;valueColor=ffffff&amp;labelOpacity=1&amp;logo=lu:Gamepad2&amp;logoColor=ff6b63"></a>
  <a href="#from-nothing-to-a-game"><img alt="Works on Linux, Mac (Apple silicon) and Windows" src="https://shieldcn.dev/badge/works_on-Linux%2C_Mac_%28Apple_silicon%29_and_Windows-a80f16.svg?size=xs&amp;mode=dark&amp;split=true&amp;labelColor=26262b&amp;labelTextColor=f2ede4&amp;valueColor=ffffff&amp;labelOpacity=1&amp;logo=lu:Monitor&amp;logoColor=ff6b63"></a>
  <a href="#what-doesnt-yet"><img alt="State: early" src="https://shieldcn.dev/badge/state-early-a80f16.svg?size=xs&amp;mode=dark&amp;split=true&amp;labelColor=26262b&amp;labelTextColor=f2ede4&amp;valueColor=ffffff&amp;labelOpacity=1&amp;logo=lu:Sprout&amp;logoColor=ff6b63"></a>
  <a href="#licence"><img alt="Licence: MIT or Apache 2.0" src="https://shieldcn.dev/badge/licence-MIT_or_Apache_2.0-a80f16.svg?size=xs&amp;mode=dark&amp;split=true&amp;labelColor=26262b&amp;labelTextColor=f2ede4&amp;valueColor=ffffff&amp;labelOpacity=1&amp;logo=lu:Scale&amp;logoColor=ff6b63"></a>
  <a href="https://github.com/TheOrcDev/orc-blood"><img alt="Stars on GitHub" src="https://shieldcn.dev/github/stars/TheOrcDev/orc-blood.svg?color=a80f16&amp;size=xs&amp;mode=dark&amp;split=true&amp;labelColor=26262b&amp;labelTextColor=f2ede4&amp;valueColor=ffffff&amp;labelOpacity=1&amp;logo=lu:Star&amp;logoColor=ff6b63"></a>
  <a href="https://github.com/TheOrcDev/orc-blood/commits/main"><img alt="Last commit" src="https://shieldcn.dev/github/last-commit/TheOrcDev/orc-blood.svg?color=a80f16&amp;size=xs&amp;mode=dark&amp;split=true&amp;labelColor=26262b&amp;labelTextColor=f2ede4&amp;valueColor=ffffff&amp;labelOpacity=1&amp;logo=lu:History&amp;logoColor=ff6b63"></a>
</p>

<p align="center"><b>Early version.</b> ORC BLOOD is experimental and not stable yet, and its graphics are still growing.</p>

ORC BLOOD is a game engine for coding agents, written in [Blood](https://blood-lang.org/). Your agent writes the game, looks at pictures of it, plays it and checks it. There is no editor: everything goes through files and one command, `orc`. Today you play in your browser and say what should be different.

**Why ORC BLOOD and not just Blood?** Everything a 3D game for one player needs is already inside. Not in it yet: endless landscapes, and boxes joined by hinges or ropes. [What that is, what it costs, and when plain Blood is enough](https://www.orcblood.dev/why).

The engine core and your game are pure Blood (`caps: []`): they write a portable drawing command stream and WGSL shaders, and are not tied to the browser. What ships in `orc` today is the built-in WebGPU browser runner (`cli/web/`) and a headless software renderer (`orc see`). A native desktop or other host is meant to run the same games by reading [`cli/CONTRACT.md`](cli/CONTRACT.md), without changing game code; no native desktop runner ships in `orc` yet.

<p align="center">
  <a href="docs/readme/our-game.webp"><img src="docs/readme/our-game.webp" width="804" alt="An orc in furs, seen from behind, walks over a snowy shore towards the sea, where low sun lies on the water and a rock arch stands in the haze"></a><br>
  <a href="https://long-thaw-blood.vercel.app">The Long Thaw, early demo</a>: the game this engine comes out of, not made with it or from one sentence
</p>

<p align="center">
  <a href="docs/readme/slipstream.webp"><img src="docs/readme/slipstream.webp" width="400" alt="Slipstream: a red spaceship flies through a glowing gate between rocks, with a ringed planet behind them"></a>
  <a href="docs/readme/sun-court.webp"><img src="docs/readme/sun-court.webp" width="400" alt="Sun Court: a fox in a blue coat runs over a tiled court by the sea, between two red beams"></a>
</p>

Two starters come with the engine (`--from space` and `--from arena`) to play and build on, and `--empty` begins from nothing; `orc see` took their pictures above. Games made with ORC BLOOD, each with public source, also on [orcblood.dev/games](https://www.orcblood.dev/games). They need a computer with a keyboard and mouse and a current Chrome or Edge, and don't run on phones:

| Game | What it is | Links |
|---|---|---|
| **Slipstream** *(starter: `space`)* | Fly through 24 gates between rocks and beat your best time | [Play](https://slipstream-e625f9daf0.vercel.app) · [Source](https://github.com/TheOrcDev/slipstream) |
| **Bound in Blood** | Fight through a forest and its caves with two axes and face the Buried Stag | [Play](https://bound-in-blood-18ceb6cc24.vercel.app) · [Source](https://github.com/TheOrcDev/bound-in-blood) |
| **Goldenwood** | Walk a loop through a forest in the last warm hour of the day | [Play](https://goldenwood-c7eb4b97b9.vercel.app) · [Source](https://github.com/TheOrcDev/goldenwood) |
| **The Phial Line** | Throw potions into a moving train on a wizard's table before it reaches the cauldron | [Play](https://phial-line-f8921b122f.vercel.app) · [Source](https://github.com/TheOrcDev/phial-line) |
| **The Hedge Warden** | Dodge a stone giant's burning lanes and rings, then jump into its heart | [Play](https://hedge-warden-d57b9189cc.vercel.app) · [Source](https://github.com/TheOrcDev/hedge-warden) |
| **Sun Court** *(starter: `arena`)* | Jump sweeping beams and light four pads across four rounds | [Play](https://sun-court-366a0d0a0d.vercel.app) · [Source](https://github.com/TheOrcDev/sun-court) |
| **Lamplight** | Turn a lighthouse lamp to guide boats through fog past the rocks | [Play](https://lamplight-3f73bcce09.vercel.app) · [Source](https://github.com/TheOrcDev/lamplight) |

## First prompt to give your agent
In an empty folder, start your coding agent and paste this to set up Blood, ORC BLOOD, and Bloodshot before you say what to build:

```text
Work in this empty folder with Blood, ORC BLOOD, and Bloodshot. Set up first; what we build is up to me.

1. Get the official skill with `npx skills add TheOrcDev/orc-blood`, or read `../orc-blood/skills/orc-blood/SKILL.md` after cloning.
2. Clone the engine beside this folder (`git clone https://github.com/TheOrcDev/orc-blood ../orc-blood` if it is missing) and run `node ../orc-blood/cli/orc.mjs doctor --install`. Ask first if your sandbox blocks network access or writing outside this folder.

- Blood is the language we write in. Never guess its syntax; read `../orc-blood/docs/blood.md` and ask `orc blood`.
- ORC BLOOD is the 3D engine, worked from files through one command, `orc` (here: `node ../orc-blood/cli/orc.mjs`). Read the skill first, and inside a project read `AGENTS.md` and `engine/kit/README.md`.
- Bloodshot (https://github.com/anomalyco/bloodshot) is the separate Blood tool for making detailed 3D models from code. Read `../orc-blood/docs/looks.md` and `../orc-blood/starters/art/README.md` for models and figures.

Before you say something is finished, look at your own pictures of the models and the scene and fix what still looks rough.

Once setup is ready, ask me what I want to build.
```

The prompt teaches your agent the stack first and waits for your idea. Want a hundred ready-made game ideas to pick from? Visit [orcblood.dev](https://www.orcblood.dev).

If you make games more often, install the official skill once (it lives in `skills/orc-blood/` with bundled references and examples):

```sh
npx skills add TheOrcDev/orc-blood                   # Claude Code, Codex, Cursor, Gemini CLI, OpenCode
```

Or copy it from a local clone of this repo:

```sh
mkdir -p ~/.claude/skills ~/.agents/skills
cp -r orc-blood/skills/orc-blood ~/.claude/skills/   # Claude Code
cp -r orc-blood/skills/orc-blood ~/.agents/skills/   # Codex, Cursor, Gemini CLI
```

## From nothing to a game
You need Linux on x86-64, a Mac with Apple silicon, or Windows 10 or 11 on x86-64 (10 is untried). You also need Node 22 or newer, and Git.

```sh
git clone https://github.com/TheOrcDev/orc-blood
cd orc-blood
npm install -g ./cli             # makes the command `orc`; keep this folder
orc doctor --install             # fetches 480 MB into one folder of yours, 1 GB unpacked (Windows: 950 MB, 1.2 GB)
cd ..
orc new my-game --from space     # or: --from arena, or --empty
orc open my-game                 # play it in your browser, Ctrl+C ends it
```

ORC BLOOD comes from this repo only, not from npm: `npm install -g ./cli` just puts the command on your own computer. If npm may not write there (EACCES), leave that line out and write `node orc-blood/cli/orc.mjs` wherever it says `orc`, or `node cli/orc.mjs` inside the repo. If PowerShell says that running scripts is disabled, write `orc.cmd` instead of `orc`.

`orc doctor --install` also tries everything once. If something is missing, it says what, and the command that brings it. To play with the built-in browser runner (`orc open` or `orc publish`), you need a browser with WebGPU, such as a current Chrome or Edge. Slipstream also ran well in Safari 26.5 on a Mac, with picture and sound; Firefox is untried in a real game. Without WebGPU the page says what to do. When the browser has it and gives no graphics card, as for a moment after a crash, the page asks again and then says what it found; `orc open --window` opens the game in a Chrome window of its own, beside your browser. It needs Chrome, Edge or Chromium on this computer.

Then start your agent in `my-game` and tell it what the game should become. It finds its rules in `AGENTS.md` there.

A game keeps the engine it was made with. For a newer one, run `git pull` in `orc-blood`, then `orc upgrade` in the game's folder. [CHANGELOG.md](CHANGELOG.md) and [orcblood.dev/changelog](https://www.orcblood.dev/changelog) say what changed.

## What works
| `orc` | What it does |
|---|---|
| `new` | Begins a game from a starter (`space` is Slipstream, `arena` is Sun Court), or from nothing (`--empty`) |
| `check` | Types, files, shaders, sounds, unit tests, named scenes and every kept play (with `--quick`, `--tests`, and screenshot checks). Says what to do about each mistake, and what it did not check |
| `see` | A picture, a strip of pictures or a film (with optional `--sound`), plus scene inspection (`--inspect`, `--debug`), baseline diffs (`--compare`) and how far its mood is from a picture you like (`--match`), without a window or a graphics card |
| `sense` | Says in words what the player has before them, and goes on with the player's own keys (`--do`), without a browser |
| `play` | Plays written input, the same every time, tests saves, and says whether what you expect came true |
| `sound` | Makes a game's sounds and measures them: silent, clipped, a tick, a beep. With a sound's name also a picture of it, and a `.wav` for a person to listen to |
| `open` | The game in your own browser, built again when a file changes |
| `talk` | Who speaks for the people in a game: a pretended voice, or a real one with your own key, on your own computer only. Says what is missing and holds a limit for each day |
| `speed` | Pictures a second on this computer's own graphics card, processor share, and per-part GPU cost (`--prices`). On a Mac, leaves out what other programs disturbed |
| `make` | A model, machine, tree, or animated figure (`fn figure`: bipeds, two- to eight-legged animals, snakes or wings) out of a shape written as formulas: triangles, baked pictures, joints and clips. Needs clang 16 or newer |
| `move` | Puts movements written in `models/` onto an existing `.glb`, with a skeleton or without one, without overwriting the source file. Needs clang 16 or newer |
| `model` | Measures a `.glb` model or figure, checks mesh and clip faults (sliding or sunk feet, torn skin, flipped arms, loop jumps), and shows eight sides and clips moment by moment |
| `upgrade` | Brings a newer engine into a game: shows first what would change, then `--yes` applies, checks and goes back if it fails |
| `publish` | The finished game as a plain folder or one double-clickable HTML file (`--one-file`), with its licences and packed models. Asks whose each asset is. You put it online yourself |
| `doctor` | What is missing on this computer, and brings it. Shows and clears Blood's build cache |
| `blood` | The offline language guide and symbol lookup, for your agent |

Games have baked and formula-built models, animated figures (foot-matched strides, limb layers, arm reach, morph targets, blade trails and held items), crowds drawn with shared GPU motion (`Picture.crowd`, `kit.ways`, `kit.herd`), sun and lamp shadows, wind in plants, trees with a year of their own and falling leaves, painted light for matt scenes, drifting cloud shadows, daylight cycles, weather from clear sky to storm and blizzard, electric arcs, things that look burnt, wet or frozen, marks on uneven ground, monitors that show another camera, screen filters, low mist, wet floors that mirror, interior reflections, beams in dusty air, in-world signs, bars and labels and HUD text, icons, images or custom `.ttf` fonts. Physics and kit building blocks cover walking, jumping, wall-jumping, tilted solids, ramps, capsules, heightfields, static mesh colliders and swept-sphere collision, boxes that fall and stack, cars, ledges, ladders, ropes and ziplines, crouching and crawling, doors and drawers moved by hand, fire and electricity that spread, things to hold and throw, ground that dents, along with procedural dungeons, first-person and queued cameras, hitstop, sight/hearing/tracks, timed statuses, people who talk and can be typed to on your own computer, inventories, skill trees, combos, slow motion, scopes and shots that drift with the wind, lock-on missiles, locks, radar, grid bags, background asset loading (`.later`) and named scenes.

For sound, the kit builds tones by numbers, live procedural recipes (`.recipe`) and tempo-synced music (`kit.tempo`), mixes channels with dialogue ducking, and plays `.wav` or `.mp3` files; both starters have sounds and music, and M mutes them. Games can save locally (two checksummed copies with multi-tab protection), copy progress as a `#` share link (`.save_link()`) that goes to no server, and recover automatically after a lost GPU or crash when published. On the live page, Controls lets the player rebind keys and standard gamepads and adjust text or reduced motion. On phones, `.touch()` and `.thumbs([JUMP, FIRE])` add single-finger or stick-and-button controls with notch and home-bar safe areas; the stick and a button were tried on one real phone, while look-touch, safe areas and silent-switch audio were not. `orc help` says more about each command.

## What doesn't, yet
- **No native desktop runner ships in `orc` yet.** The engine core and game code are pure Blood and not tied to the browser, so a native runner is meant to read the same [`cli/CONTRACT.md`](cli/CONTRACT.md) stream without changing game code, but today `orc` ships only the WebGPU browser runner (`cli/web/`) and headless software rendering (`orc see`).
- **One-sentence games still take iteration to look and play well.** An agent made Lamplight from nothing but the landing page and mended it after looking at its own pictures. Another made The Hedge Warden from one prompt; then we had its graphics rebuilt. Bound in Blood, Goldenwood and The Phial Line were made by teams of agents with OrcDev.
- **Speed is barely measured across hardware.** Our tests draw in software and say nothing about frame rate on a real graphics card. Real-GPU runs so far are from a few machines (including an Apple M4); weaker chips, dense scenes and Safari are not measured. `orc speed` and `orc speed --prices` tell you about yours.
- **Platform and phone coverage is thin.** We have tried it on one Mac (Apple M4, macOS 26) and one Windows 11 PC (where `orc doctor`, the tests and starters run in software, and Slipstream ran smoothly in Brave without speed numbers). The Windows trial was with version 0.1.1; what came after it, and Windows 10, we have not tried. Firefox is untried in a real game; on phones, only the `.thumbs` stick and a button have run on a real device, and silent-switch audio has not been tried on a real iPhone.
- **A program can measure sounds, but whether they are beautiful takes ears.**
- There is no endless landscape. Boxes fall and stack (`kit.heap`), but hinges or ropes don't join them, and only some hundred move at once.
- Everything may still change, and Blood itself is young.

## Where to read on
- [skills/orc-blood/SKILL.md](skills/orc-blood/SKILL.md): the official skill for coding agents, with bundled references and examples
- [docs/first-page.md](docs/first-page.md): what can't be guessed, such as which way is up and ahead
- [docs/blood.md](docs/blood.md): the language, for those who know Rust or TypeScript
- [docs/models.md](docs/models.md): how a shape written as formulas becomes a model or a figure
- [docs/looks.md](docs/looks.md): how a game comes to look finished: sculpted models, light, ground and judging pictures
- [kit/README.md](kit/README.md): what games are made of, with a whole game as an example
- [docs/AGENTS.template.md](docs/AGENTS.template.md): the rules that every new game brings along for its agent
- [cli/README.md](cli/README.md): the command itself
- [CONTRIBUTING.md](CONTRIBUTING.md): how to pick an issue and send a pull request
- [AGENTS.md](AGENTS.md): for those who want to change the engine

## Licence
Our code is under [MIT](LICENSE-MIT) or [Apache 2.0](LICENSE-APACHE), as you like. You can sell your game and keep it closed. Parts taken from others keep their own licence: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). One picture on this page is under neither licence: the orc in the snow, at the top, belongs to OrcDev. Who made the logo and the pictures here: [docs/readme/CREDITS.md](docs/readme/CREDITS.md).

What you contribute is under both licences too, unless you say otherwise. Changes reach `main` through pull requests only; we run the full tests and review each one before merging.
