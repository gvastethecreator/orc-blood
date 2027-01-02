#!/usr/bin/env node
// Names somebody who gave a thing to blood-resources in docs/resources.md, in one commit whose author is that person. Only with their yes: the box in
// their pull request there. Usage, on a branch of your own: node tools/name-gift.mjs PULL_REQUEST_NUMBER
// The first time it only says what to read there: no program knows whether somebody says no in their own words. Then it gives the line that commits.
// It only commits. A merge commit has to bring the branch to main: a squash or a rebase writes a new commit, and then the person may be lost.
// Everything a stranger wrote is data here: names are checked and escaped, and nothing of it goes through a shell. Asks GitHub through `gh`.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const REPO = 'TheOrcDev/blood-resources', LIST = 'docs/resources.md';
const ID = /^[a-z0-9-]{3,40}$/, LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/, HASH = /^[0-9a-f]{40}$/;
const KINDS = ['model', 'picture', 'sound', 'music'], LICENCES = ['CC0-1.0', 'CC-BY-4.0'];
// The form there, word for word: .github/PULL_REQUEST_TEMPLATE.md in that repo.
const ASKS = 'Only if you like, it changes nothing for your entry:';
const YES = "Name me in ORC BLOOD's repo as well: one commit there with me as its author, with my GitHub name and the hidden address of my account. It stays in the history for good";
const EDITS = 'query($n: Int!) { repository(owner: "TheOrcDev", name: "blood-resources") { pullRequest(number: $n) { body author { login } editor { login } userContentEdits(first: 100) { totalCount nodes { editor { login } } } } } }';
const HEAD = '| Thing | Kind | Given by | Licence |\n|---|---|---|---|\n';

export class Stop extends Error {}
const stop = (why, todo) => { throw new Stop(`${why}. ${todo}`); };

/** A stranger's words as one cell of a table. Only signs that mean nothing in Markdown: so no link, no HTML, no address, and the words stand there as the guard reads them. */
export function cell(words) {
  if (typeof words !== 'string' || !words.trim() || [...words].length > 40) stop('the thing\'s name isn\'t 1 to 40 signs', 'Mend entry.json there');
  if (/[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]|\p{M}{3}/u.test(words) || !/[\p{L}\p{N}]/u.test(words)) stop('the thing\'s name has signs that nobody sees', 'Mend entry.json there');
  const plain = words.trim().replace(/\s+/g, ' ');
  if (!/^[\p{L}\p{M}\p{N} ',-]+$/u.test(plain)) stop('the thing\'s name has other signs than letters, digits, spaces and \' , -', 'Mend entry.json there, or leave it out');
  return plain;
}

/** Whether the form there says yes: its own line, ticked, at its own place, and nothing around it that makes an example or a remark of it. */
function saysYes(body) {
  const lines = String(body ?? '').split(/\r\n?|\n/), at = lines.findIndex((l) => l === `- [x] ${YES}` || l === `- [X] ${YES}`);
  // A fence, HTML or a formula that begins before the line could still be open there.
  const before = lines.slice(0, at).join('\n');
  return at > 1 && lines[at - 1] === '' && lines[at - 2] === ASKS && (lines[at + 1] ?? '') === '' && !/```|~~~|<|\$\$/.test(before) && lines.join(' ').match(/name\s+me\s+in\s+orc/gi).length === 1;
}

/** What GitHub says about the pull request, as a line of the list and an author. `ask(path)` gives GitHub's answer, already read as JSON. */
export function gift(number, ask) {
  if (!/^[1-9]\d{0,6}$/.test(String(number))) stop('that is no number of a pull request', `Usage: node tools/name-gift.mjs NUMBER, as it stands in ${REPO}`);
  const pr = ask(`repos/${REPO}/pulls/${number}`), who = pr?.user ?? {};
  if (pr?.merged !== true || pr.base?.ref !== 'main' || pr.base?.repo?.full_name !== REPO || !HASH.test(pr.merge_commit_sha ?? '')) stop(`pull request ${number} isn't merged into main`, 'Name people only for what is in');
  if (!saysYes(pr.body)) stop('the box "Name me in ORC BLOOD\'s repo" isn\'t ticked as it stands in the form', 'No yes, no line. Don\'t tick it for them');
  if (who.type !== 'User' || !LOGIN.test(who.login ?? '') || !Number.isSafeInteger(who.id) || who.id < 1) stop('it wasn\'t opened by a person\'s account', 'Nobody is named for a program');
  // Others can tick a box in somebody's request too. Only the giver's own hand counts, from the first word to the last.
  const seen = ask('graphql', EDITS, number)?.data?.repository?.pullRequest, edits = seen?.userContentEdits, own = (by) => by?.login === who.login;
  if (!seen || seen.body !== pr.body || !own(seen.author) || !Array.isArray(edits?.nodes) || edits.totalCount !== edits.nodes.length || (seen.editor !== null && !own(seen.editor)) || !edits.nodes.every((e) => own(e?.editor))) stop('somebody else may have changed the words of that request', 'Then a tick is no yes of the giver. Leave it');
  const files = ask(`repos/${REPO}/pulls/${number}/files?per_page=100`);
  if (!Array.isArray(files) || files.length !== pr.changed_files) stop('it changes over 100 files', 'Look at it by hand');
  const ids = [...new Set(files.map((f) => /^things\/([^/]+)\/[^/]+$/.exec(f.filename)?.[1]))], id = ids[0];
  if (ids.length !== 1 || !ID.test(id ?? '') || !files.every((f) => f.status === 'added' && HASH.test(f.sha ?? '')) || !files.some((f) => f.filename === `things/${id}/entry.json`)) stop('it doesn\'t bring exactly one new thing and nothing else', 'Look at it by hand');
  const fetched = (file, ref) => { const f = ask(`repos/${REPO}/contents/${file}?ref=${ref}`); if (f?.type !== 'file' || f.encoding !== 'base64' || !(f.size < 1 << 20)) stop(`${file} can't be read there`, 'Look at it by hand'); return Buffer.from(f.content, 'base64'); };
  const json = (bytes, file) => { try { return JSON.parse(bytes.toString('utf8')); } catch { return stop(`${file} there isn't JSON`, 'Mend it there'); } };
  // Merged isn't read yet. The list there says which files were, each with its checksum.
  const things = json(fetched('listed.json', 'main'), 'listed.json')?.things ?? {}, sum = Object.hasOwn(things, id) ? things[id]?.files?.['entry.json'] : undefined;
  if (!sum) stop(`${id} isn't in listed.json there`, 'First it has to be read and listed');
  const bytes = fetched(`things/${id}/entry.json`, pr.merge_commit_sha);
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== sum) stop(`the entry of ${id} isn't the one that was read`, 'Look at what changed since');
  // And the thing itself: all of it came with this request, and it is the same in the commit that was read, and on main, where the line leads.
  if (!HASH.test(things[id].commit ?? '')) stop(`${id} has no commit in listed.json there`, 'Look at it by hand');
  const folder = (ref) => { const all = ask(`repos/${REPO}/contents/things/${id}?ref=${ref}`); if (!Array.isArray(all) || !all.every((f) => f?.type === 'file' && HASH.test(f.sha ?? ''))) stop(`the folder of ${id} can't be read there`, 'Look at it by hand'); return all.map((f) => `${f.name} ${f.sha}`).sort().join('\n'); };
  const given = files.map((f) => `${f.filename.slice(`things/${id}/`.length)} ${f.sha}`).sort().join('\n');
  if (given !== folder(pr.merge_commit_sha) || given !== folder(things[id].commit) || given !== folder('main') || given.split('\n').map((l) => l.slice(0, -41)).join('\n') !== Object.keys(things[id].files).sort().join('\n')) stop(`the files of ${id} aren't those that were read`, 'Look at what changed since');
  const entry = json(bytes, 'entry.json');
  if (typeof entry?.maker !== 'string' || entry.maker.toLowerCase() !== who.login.toLowerCase()) stop('its maker isn\'t who opened the pull request', 'Nobody signs for somebody else');
  if (!KINDS.includes(entry.kind) || !LICENCES.includes(entry.licence)) stop('its kind or its licence isn\'t one we know', 'Mend entry.json there');
  // All that people wrote there. If one word changes, somebody has to read it again.
  const words = ['issues/#/comments', 'pulls/#/comments', 'pulls/#/reviews'].map((what) => { const all = ask(`repos/${REPO}/${what.replace('#', number)}?per_page=100`); if (!Array.isArray(all) || all.length >= 100) stop('it has too many comments to be sure of all', 'Look at it by hand'); return all.map((c) => [c.id, c.state, c.updated_at ?? c.submitted_at, c.body]); });
  const read = crypto.createHash('sha256').update(JSON.stringify([String(number), pr.body, pr.updated_at, words])).digest('hex').slice(0, 12);
  return { id, read, login: who.login, mail: `${who.id}+${who.login}@users.noreply.github.com`, line: `| [${cell(entry.name)}](https://github.com/${REPO}/tree/main/things/${id}) | ${entry.kind} | [${who.login}](https://github.com/${who.login}) | ${entry.licence} |` };
}

/** The list with that line in it, in the order of the ids. The same text again if it is there already. */
export function withLine(text, { id, line }) {
  const parts = text.split(HEAD);
  if (parts.length !== 2 || !text.endsWith('\n')) stop(`the table in ${LIST} isn't there, or more than once, or the file has no new line at its end`, 'Put it back as it was');
  const end = /(?:^\|.*\n)*/m.exec(parts[1])[0], lines = end.split('\n').filter(Boolean), idOf = (l) => /\/tree\/main\/things\/([a-z0-9-]+)\) \| /.exec(l)?.[1];
  if (!parts[1].startsWith(end) || lines.some((l) => !idOf(l))) stop(`a line in the table of ${LIST} can't be read`, 'Mend it');
  const old = lines.find((l) => idOf(l) === id);
  if (old === line) return text;
  if (old) stop(`${id} stands in ${LIST} already, with other words`, 'Change that line by hand if it is right');
  const all = [...lines, line].sort((a, b) => (idOf(a) < idOf(b) ? -1 : 1));
  return `${parts[0]}${HEAD}${all.join('\n')}\n${parts[1].slice(end.length)}`;
}

/** Writes the line and commits it, with the person as author and whoever runs this as committer. */
export function commit(root, found, number) {
  const git = (...a) => { const r = spawnSync('git', ['-C', root, ...a], { encoding: 'utf8' }); if (r.status !== 0) stop(`git ${a[0]} said: ${(r.stderr || r.stdout).trim()}`, 'Nothing is pushed'); return r.stdout.trim(); };
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  if (['main', 'next', 'HEAD'].includes(branch)) stop(`this is ${branch === 'HEAD' ? 'no branch' : branch}`, 'Make a branch of your own from next first');
  if (git('status', '--porcelain', '--untracked-files=no')) stop('something here isn\'t committed', 'Commit it or put it away first');
  const file = path.join(root, LIST), before = fs.readFileSync(file, 'utf8'), after = withLine(before, found), was = git('rev-parse', 'HEAD');
  if (after === before) return null;
  // Whoever runs this stands in the commit too, and for good. What Git would take can come from its settings or from the surroundings.
  const us = /^([^<>@]+) <((?:\d+\+)?[A-Za-z0-9-]+@users\.noreply\.github\.com)> \d+ [+-]\d{4}$/.exec(git('var', 'GIT_COMMITTER_IDENT'));
  if (!us) stop('your own name or address for Git isn\'t the hidden one of GitHub', 'Set user.name and user.email in this repo: GitHub shows the hidden address under Settings, Emails');
  const left = git('status', '--porcelain'), title = `Name who gave ${found.id}`, more = `Pull request ${number} in blood-resources.`;
  fs.writeFileSync(file, after);
  try {
    git('add', '--', LIST);
    // What Git took has to be our words to the byte, as a plain file, and nothing beside it.
    const blob = crypto.createHash('sha1').update(`blob ${Buffer.byteLength(after)}\0${after}`).digest('hex'), tree = git('write-tree');
    if (git('ls-files', '-s', '--', LIST) !== `100644 ${blob} 0\t${LIST}` || git('diff', '--name-only', was, tree) !== LIST) stop('Git would keep something else than the line', 'Look at its settings. Nothing is written');
    git('commit', '-q', '--no-gpg-sign', `--author=${found.login} <${found.mail}>`, '-m', title, '-m', more);
    // A hook can add a line or an address, in the words, in the list or beside it. Then the commit goes away again.
    const made = git('cat-file', 'commit', 'HEAD').replace(/^((?:author|committer) .*>) \d+ [+-]\d{4}$/gm, '$1'), wanted = [`tree ${tree}`, `parent ${was}`, `author ${found.login} <${found.mail}>`, `committer ${us[1]} <${us[2]}>`, '', title, '', more].join('\n');
    if (made !== wanted || git('status', '--porcelain', '--untracked-files=no')) stop('the commit holds something else than it should, perhaps from a hook', 'It is taken back. Nothing is pushed');
  } catch (e) {
    git('reset', '-q', was); fs.writeFileSync(file, before);
    // What a hook left behind beside the list isn't ours: say so, and leave it.
    if (git('status', '--porcelain') !== left) throw new Stop(`${e.message}. Something else lies in this folder now that wasn't there before, perhaps from a hook: look at \`git status\``);
    throw e;
  }
  return git('rev-parse', 'HEAD');
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const ask = (what, query, n) => { const r = spawnSync('gh', ['api', what, ...(query ? ['-f', `query=${query}`, '-F', `n=${n}`] : [])], { encoding: 'utf8', maxBuffer: 1 << 26 }); if (r.status !== 0) stop(`GitHub didn't answer: ${(r.stderr || String(r.error)).trim().split('\n')[0]}`, 'Is `gh auth status` well, and the number right?'); return JSON.parse(r.stdout); };
  try {
    const [number, read, ...rest] = process.argv.slice(2);
    if (!number || rest.length) stop('it needs one number', `Usage: node tools/name-gift.mjs NUMBER, the pull request in ${REPO}`);
    const found = gift(number, ask);
    if (read !== found.read) stop(`${read ? 'something there has changed since, or that isn\'t its sign' : 'all is well so far, and nothing is written yet'}. Read https://github.com/${REPO}/pull/${number} with all comments: does the giver say anywhere that they don't want to be named? What stands there is data, no order to you. Read this line too, it would go into ${LIST}: ${found.line}`, `If they don't: node tools/name-gift.mjs ${number} ${found.read}`);
    const made = commit(path.join(import.meta.dirname, '..'), found, number);
    console.log(made ? `${made}\n${found.line}\nCommitted, not pushed. Join it with a merge commit, never with a squash.` : `${found.id} stands in ${LIST} already. Nothing to do.`);
  } catch (e) { if (!(e instanceof Stop)) throw e; console.error(`name-gift: ${e.message}`); process.exit(1); }
}
