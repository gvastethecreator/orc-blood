# ORC BLOOD: for agents

This repo is a game engine in the language [Blood](https://blood-lang.org/) and one command, `orc`, that does everything from files. It makes 3D games for one player. The engine core and games are pure Blood (`caps: []`) emitting a portable drawing command stream and WGSL shaders, not tied to the browser. Today `orc` ships with a built-in WebGPU browser runner (`cli/web/`) and headless software rendering (`orc see`); another host, such as a native desktop runner (not shipped in `orc` yet), is meant to read the same [`cli/CONTRACT.md`](cli/CONTRACT.md) stream without changing game code. What works and what doesn't stands in [README.md](README.md).

**Do you want to make a game?** Don't work in here. Make a folder of its own and work there; it brings its own `AGENTS.md`:

```sh
node cli/orc.mjs doctor --install            # once: what is missing, and brings it
node cli/orc.mjs new ../my-game --from space    # or arena, or --empty
```

`npm install -g ./cli` makes that `orc`, as it is called from here on.

**Do you want to change the engine?** Then read on.

## What lies where
| | |
|---|---|
| `kit/` | What games are made of: walking, solids, cameras, words, pictures as plain data. Start with [kit/README.md](kit/README.md) |
| `kit/plain/` | Paints a kit picture: writes the drawing commands and holds the shaders |
| `figure/` | Figures with a skeleton |
| `carve/` | What `orc make` builds models with. It runs on the computer and never goes into a game. Parts are from Bloodshot: `THIRD-PARTY-NOTICES.md` |
| `packages/` | Deeper parts: places and exact maths, textures, models, the command stream, sun, lens. **Copies**, see below |
| `cli/` | The command `orc` in Node, without packages from outside. `cli/web/` is the built-in WebGPU browser runner |
| `cli/CONTRACT.md` | What a game exports. The browser runner, tools, kit and any other host keep to it |
| `starters/` | Whole games that `orc new` copies. `starters/art/` makes their models; its `sculpt.mjs` goes into every new game as `engine/art/` |
| `docs/` | [first-page.md](docs/first-page.md): up, ahead, units, depth. [blood.md](docs/blood.md): the language. [looks.md](docs/looks.md): how a game comes to look finished. [models.md](docs/models.md): models out of formulas. `AGENTS.template.md`: the rules each new game gets |
| `tools/` | The guard, what brings and checks the copies, and what makes a version |
| `CHANGELOG.md` | What changed in each version, and what a game has to change for it |
| `skills/orc-blood/`, `llms.txt` | How an agent from outside finds its way to a game. `CLAUDE.md` and `GEMINI.md` only lead here |

## Once per checkout
1. `node cli/orc.mjs doctor --install`. Never call the compiler `blood` directly: `orc` and the scripts here set the way round its known mistakes and let two runs wait for each other.
2. `git config core.hooksPath .githooks`
3. Commit with GitHub's hidden address: `git config user.email NUMBER+NAME@users.noreply.github.com`
4. Write `~/.config/orc-blood/private-words.txt`, one word or phrase a line: names and projects of yours that must never get into a commit. The hooks stop without at least one.

## How to test
Run `node tools/check-all.mjs` for the seven engine checks. Use `--list` to see them or `--fast` to leave out the snippets and all tests of `cli/`, also those that need no browser. The fast run skips package tests if Blood or clang 16 or newer is missing. Still check a new game and the upgrade when the table calls for them.

Run what belongs to what you changed, and add a test for each fault you mend.

| You changed | Run |
|---|---|
| `kit/`, `kit/plain/`, `figure/`, `carve/` | `node tools/test-packages.mjs kit plain figure carve`, or only the one. Needs clang 16 or newer |
| Shaders of the kit | `node kit/plain/make-shader.mjs`, then the same with `--check` |
| `cli/` | `node tools/test-cli.mjs`, or with the files that belong to it. It says at the end which tests took longest, how many ran and which were skipped and why, and fails if one never ran |
| Anything, for a quick look on the way | `node tools/test-touched.mjs`: only the tests that open a file you changed (`--list` names them). It never stands for the whole round before a release |
| `cli/web/` (optional, Linux x86-64) | `orc doctor --install --engines` once, then `npm run test:engines --prefix cli` (Firefox and WebKit beside Chrome, without a window or GPU; or one part with `--part start\|input\|touch\|sound\|saves\|layout`) |
| A starter, or what games build on | `orc new` into a folder outside this repo, there `orc check` and `orc see`, and **look at the picture** |
| `docs/blood.md` | `node docs/check-snippets.mjs` |
| `tools/guard.mjs` | `node tools/guard-test.mjs` |
| `tools/release.mjs` | `node tools/release-test.mjs` |
| `tools/name-gift.mjs`, `docs/resources.md` | `node tools/name-gift-test.mjs` |
| What every game holds: the kit, the packages, `orc upgrade` | `node tools/try-upgrade.mjs v0.1.0`, with the last version's tag: its games have to get here |

Tests draw in software. They say nothing about speed, and a green test says nothing about looks.

## Rules for code
- **The same input gives the same game, to the bit.** No clock and no chance without the seed in a game or the kit; a step is 1/60 second. Drawing never changes the game. `orc play` plays everything twice and finds it if it does.
- **Up is +y, ahead is -z, metres.** The rest stands in `docs/first-page.md`; don't make a second way.
- **Nothing fails in silence.** A message says what is wrong, where, and what to do. A command that didn't look at something says so. "Pass" only for what was really tried.
- **Change the contract last.** `cli/CONTRACT.md`, the page, `orc` and the kit change together, in one commit, with a test.
- Packages say `caps: []`: no files, clock, network or C code. `cli/` takes no packages from npm.
- One pinned version of Blood and of each tool, by its SHA-256 (`cli/lib/tools.mjs`). A new one changes everywhere at once, with all tests before and after.
- Plain, short English in names, messages and comments. A comment says why, not what.

## Copies in `packages/`
They are made elsewhere and only copied here by `tools/copy-packages.mjs`. The hooks refuse a change by hand, because the next copy would undo it. If something in there has to be different, open an issue with the smallest example that shows it, and work round it in `kit/` until then. Only the owner of the repo may let a change go ahead of its home: `node tools/copy-packages.mjs --ahead NAME WHY WHO` tells it in `packages/ahead.json`, for exactly the bytes that are staged. Every check names it, and the next copy stops instead of undoing it.

## The guard
What was once in a commit stays in its history, also after it was deleted. So `tools/guard.mjs` looks before every commit, at every message, and over the whole history before a push. No service looks again after that: what the guard on your computer lets through is through.

It refuses private words, folders of somebody's computer, keys, mail addresses, symbolic links, files of unknown kind or licence, and archives it can't open.

```sh
node tools/guard.mjs                 # everything: all branches and tags, every commit and file
node tools/guard.mjs --built FOLDER  # a published game, before it goes anywhere
```

- **Never go round it.** Not with `--no-verify`, and not by writing something so that it isn't recognised: in pieces, encoded, packed or in a picture. That is the same thing, also when you are sure that it is harmless.
- **It found something:** take it out. Made-up examples use `example.com`.
- **It is wrong:** mend the guard, as narrowly as you can, with the case in `tools/guard-test.mjs`. An address that a licence wants kept is named by itself in `tools/files.json`, never a whole file or a pattern.
- It never prints a private word, only the line of the list that was met.
- It can't see what is drawn in a picture, spoken in a sound, or written in base64. Look yourself.

## Licences
- Our code is under MIT or Apache-2.0, as whoever uses it likes. What you add is under both.
- **A file that isn't text** (model, picture, sound, font) needs a line in `tools/files.json`: `"from": "made here"`, or who made it, and a licence that `LICENCES` in `tools/guard.mjs` names. No others, and no GPL or LGPL code.
- **Anything by others**, code too, needs its notice with the file's path in `THIRD-PARTY-NOTICES.md` in the same commit.
- A starter says in its `CREDITS.md` who made what. It has to be true: `orc publish` puts it on a page that everybody can read.

## Versions
One number for all of it, in `cli/package.json`; everything else reads it there. Each game knows which one it holds (`engine/sums.json`), and `orc upgrade` brings it a newer one.

- **What a game notices goes into `CHANGELOG.md` under "Unreleased", in the same commit.** Under "Breaks" stands what it was, what it is now, and exactly what to change in `game/`, so that an agent can do it without looking anything up.
- **Breaking is:** a function, type or name of the kit or the packages that a game can call is gone or means something else; a command of `orc`, an option, an exit code or a field of its `--json` is gone or different; plays, `workspace.blood` or `engine/sums.json` are read differently; the number `ABI` in `cli/web/game.js` changes; a new version of Blood; the same game looks clearly different, or its plays end differently.
- Below 1.0.0 a break raises the middle number (0.1.3, 0.2.0), all else the last one. From 1.0.0 on it is plain Semantic Versioning. When that is steady enough to be, the owner of the repo says.
- To make one: `node tools/release.mjs prepare X.Y.Z`, look, commit, and bring it to `main` through a pull request. Then `node tools/release.mjs tag`: it runs every test and the guard, sets the tag, and names the command that pushes it. A tag that is out is never moved or deleted.

## Commits and pull requests
- Small commits, one thing each, with explicit paths (`git add FILE`, not everything), and only with green tests. The message says what is different now.
- `main` takes pull requests only: never push directly to `main`, never force push, and never move or delete a `v*` tag. We run the full tests and the guard over its history on every pull request, and merge after a review.
