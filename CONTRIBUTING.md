# Contributing to ORC BLOOD

Welcome — whether you are contributing directly or working with a coding agent, read this page and [AGENTS.md](AGENTS.md) before opening a pull request.

## Workflow

1. **Pick an issue:** Browse open issues labelled `good first issue` or `help wanted` (and check the roadmap overview issue).
2. **Claim it early:** Comment `I take this` on the issue and open a **draft pull request** targeting **`next`** so two contributors do not work on the same change at once. Check any **Coordinates with** or **Active work on `next`** notes on the issue before touching shared files.
3. **One issue, one pull request:** Keep every pull request focused on a single issue and target the **`next`** branch (never `main`). Reference the issue with `Issue: #NUMBER` — we close the issue when the change is released.
4. **Stay out of `packages/`:** Everything under `packages/` is copied in from upstream by `tools/copy-packages.mjs`. Git hooks reject hand edits there because the next copy would overwrite them. If something in `packages/` needs to change, open an issue with a minimal reproduction instead.

## One-time checkout setup

You need **Node 22+** and **Git**. The package tests run as programs on your computer and need your computer's own **clang 16 or newer**. `orc doctor --install` brings a clang for WebAssembly only; plain `node cli/orc.mjs doctor` says whether your system's clang will do.

```sh
node cli/orc.mjs doctor --install
git config core.hooksPath .githooks
git config user.email NUMBER+NAME@users.noreply.github.com
```

Then create `~/.config/orc-blood/private-words.txt` with one word or phrase per line: names and projects of your own that must never enter a commit (at least one line). The file stays on your computer and is never committed; the git hooks stop without it.

## Rules and tests

Follow the engine rules in [AGENTS.md](AGENTS.md): deterministic fixed-step rules (no clock or unseeded randomness), zero runtime cost for games that do not use a feature, explicit error reporting instead of silent failure, and no generated files committed.

Run every check that matches what you changed:

| What you changed | Run |
|---|---|
| `kit/`, `kit/plain/`, `figure/`, `carve/` | `node tools/test-packages.mjs kit plain figure carve` (confirm both `failed=0` **and** `refused=0` — compile errors count under `refused`) |
| `kit/plain/*.wgsl` shaders | `node kit/plain/make-shader.mjs`, then `node kit/plain/make-shader.mjs --check` (checks only that the copy is up to date), plus `orc see` on a game outside the repo to verify the shader compiles and draws |
| A starter, or what games build on (`kit/`, `kit/plain/`, `figure/`, shaders) | `orc new` into a folder outside this repo, there `orc check` and `orc see`, and **look at the picture** |
| What every game holds (`kit/`, `packages/`, `orc upgrade`) | `node tools/try-upgrade.mjs <last-tag>` with the latest release tag (for example `v0.6.0`) |
| `cli/` | `node tools/test-cli.mjs`, or with the test files that belong to it. It fails if a test never ran |
| `docs/blood.md` | `node docs/check-snippets.mjs` |
| `tools/guard.mjs` | `node tools/guard-test.mjs` |
| `tools/name-gift.mjs` | `node tools/name-gift-test.mjs` |
| `tools/release.mjs` | `node tools/release-test.mjs` |
| Any commit or pull request | `node tools/guard.mjs` (never bypass with `--no-verify`) |

Add a short bullet under `## Unreleased` in [CHANGELOG.md](CHANGELOG.md) when adding or fixing user-visible behaviour, and update [kit/README.md](kit/README.md) plus [skills/orc-blood/references/kit-and-conventions.md](skills/orc-blood/references/kit-and-conventions.md) whenever you add or change public `kit` APIs.

## Review

A maintainer reviews every pull request. Opening a pull request does not guarantee it will be merged; changes that break determinism, add cost when unused, silently ignore invalid inputs, omit tests, or modify `packages/` will be sent back or closed.

## Licences

ORC BLOOD is dual-licensed under MIT or Apache-2.0 (`LICENSE-MIT`, `LICENSE-APACHE`). Any contribution you submit is offered under both licences. A non-text file (model, picture, sound, or font) needs a line in `tools/files.json` and an approved licence named in `tools/guard.mjs` (no GPL or LGPL code); anything by others also needs its notice in `THIRD-PARTY-NOTICES.md`. See "Licences" in [AGENTS.md](AGENTS.md).
