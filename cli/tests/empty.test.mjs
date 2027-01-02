// orc new --empty end-to-end: new, types, play, check, picture, publish as one file, and packed size.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { throwAway } from '../lib/cache.mjs';
import { wrong } from '../lib/tools.mjs';

const ORC = path.join(import.meta.dirname, '../orc.mjs');
const missing = ['blood', 'llvm', 'playwright', 'browser'].filter((p) => wrong(p));
const run = (cwd, ...args) => {
  const r = spawnSync(process.execPath, [ORC, ...args], { cwd, encoding: 'utf8', maxBuffer: 1 << 26 });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* not json */ }
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, json };
};

test('orc new --empty: new, types, play, check, picture, one-file publish and size', { skip: missing.length ? `needs orc doctor --install (${missing.join(', ')})` : false }, () => {
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'orc-empty-')), game = path.join(at, 'my-empty');
  try {
    const made = run(at, 'new', game, '--empty', '--json');
    assert.equal(made.code, 0, made.stdout || made.stderr);
    assert.equal(made.json.verdict, 'pass');
    assert.equal(made.json.empty, true);
    assert.equal(made.json.starter, null);
    for (const f of ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'CREDITS.md', 'workspace.blood', 'game/package.blood', 'game/game.blood', 'game/web.blood', 'plays/start.play', 'plays/kept.json', 'engine/sums.json', 'engine/LICENSE-MIT', 'engine/LICENSE-APACHE']) {
      assert.ok(fs.existsSync(path.join(game, f)), `missing ${f}`);
    }
    const codeLines = fs.readFileSync(path.join(game, 'game/game.blood'), 'utf8').trimEnd().split('\n');
    assert.ok(codeLines.length <= 30, `expected minimal game.blood, got ${codeLines.length} lines`);

    const quick = run(game, 'check', '--quick', '--json');
    assert.equal(quick.code, 0, quick.stdout || quick.stderr);
    assert.equal(quick.json.verdict, 'pass');

    const played = run(game, 'play', 'plays/start.play', '--json');
    assert.equal(played.code, 0, played.stdout || played.stderr);
    assert.equal(played.json.verdict, 'pass');
    assert.equal(played.json.plays[0].verdict, 'pass');
    assert.equal(played.json.plays[0].numbers.state, 'playing');
    assert.ok(played.json.plays[0].numbers.z < 3, JSON.stringify(played.json.plays[0].numbers));

    const seen = run(game, 'see', 'plays/start.play', '--at', '0s', '--at', '1s', '--size', '640x360', '--out', '.orc/see/shot.png', '--json');
    assert.equal(seen.code, 0, seen.stdout || seen.stderr);
    assert.equal(seen.json.verdict, 'pass');
    assert.equal(seen.json.looks.length, 2);
    for (const look of seen.json.looks) {
      assert.ok(look.drawn.draws > 0, JSON.stringify(look.drawn));
      assert.equal(look.drawn.things.seen, 1, JSON.stringify(look.drawn));
      assert.ok(look.look.colours > 1, JSON.stringify(look.look));
    }
    const shot0 = fs.readFileSync(path.join(game, seen.json.looks[0].file));
    const shot1 = fs.readFileSync(path.join(game, seen.json.looks[1].file));
    assert.equal(shot0.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(shot1.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.ok(!shot0.equals(shot1), 'holding ahead must change the picture');

    // publish --one-file runs full orc check internally (rules, types, build, sounds, picture, kept play).
    const pub = run(game, 'publish', '--one-file', '--json');
    assert.equal(pub.code, 0, pub.stdout || pub.stderr);
    assert.equal(pub.json.verdict, 'pass');
    assert.equal(pub.json.file, 'publish.html');
    for (const want of ['rules', 'types', 'build', 'sounds', 'picture', 'plays/start.play']) {
      assert.equal(pub.json.checks.find((c) => c.name === want)?.ok, true, `missing check ${want}`);
    }
    const html = fs.readFileSync(path.join(game, 'publish.html'), 'utf8');
    assert.equal(pub.json.bytes, Buffer.byteLength(html));
    assert.ok(pub.json.bytes > 0 && pub.json.bytes <= 4_000_000, `packed size out of range: ${pub.json.bytes}`);
    assert.match(html, /<title>my-empty<\/title>/);
    assert.match(html, /data-file="game\.wasm"/);
    assert.match(html, /The engine, ORC BLOOD/);
  } finally {
    throwAway(at);
  }
});
