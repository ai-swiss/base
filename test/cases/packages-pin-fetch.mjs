#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["pinned-external-packages","idempotent-witness-2pc-writes"]},"title":{"en":"Packages and their origin (`test/cases/packages-pin-fetch.mjs`): `pin` in each language of the reserved words, the origin table read by the names of its columns, `fetch` with its commit, `check --behind` on `https://` only, and the `undo` options of the product.","fr":"Paquets et leur origine (`test/cases/packages-pin-fetch.mjs`): `pin` dans chaque langue des mots réservés, la table d'origine lue par les noms de ses colonnes, `fetch` avec son commit, `check --behind` sur `https://` seulement, et les options d'`undo` du produit."}}
// The packages and the undone store, as the product gives them: `pin` reads a `Mounts:` line in each language of the
// reserved words; the origin table `packages.md#origin` is read and written by the names of its columns, a column it
// lacks is named, and `fetch` writes the commit of the tag, saying so when a tag it wrote now names another commit;
// `check --behind` asks an `https://` origin only; and the options of `undo` that list and drop the undone store are
// the product's, so that no vector of the interface holds a second program to them. Each case fails on the code
// before it.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import { createSuite, git, REPO_ROOT, runNode, standInGit, useHermeticGit } from '../lib/harness.mjs';
import { startGitHttpsServer } from '../lib/git-https.mjs';
import { productProblems } from '../run-interface.mjs';
import { behindAddress } from '../../src/ops/check/packages.mjs';
import { resolveProgram } from '../../src/core/programs.mjs';

const NO_POSIX_SHELL = 'the case runs a stand-in git, a POSIX shell script, which Windows lacks';
const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const GIT_REJECTS_BACKSLASH_PATH = 'git refuses backslash traversal path when building publisher repository';
const { test, finish, skip } = createSuite({ summary: 'PACKAGES PIN FETCH', source: new URL(import.meta.url), declares: /^await test\(/gm, allowedSkips: [NO_POSIX_SHELL, GIT_REJECTS_BACKSLASH_PATH] });

// Every call reads a private home and no configuration of the machine.
useHermeticGit();
delete process.env.BASE_CONFIG;
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-v5y-packages-')));
const FIVE = ['Path', 'Repository', 'Tag', 'Commit', 'Folder'];
const SAFETY = '# Safety\nBASE: 2.0.\n\nWhat keeps a guest safe.\n\n## Rules\n\n### Call the rescue first\n\nDial 1414 before anything else.\n';

const gitHttps = await startGitHttpsServer({});

/** The program from its source, with no configuration of the machine. @param {string[]} args @param {{ input?: string, env?: Record<string, string> }} [opts] */
function call(args, opts = {}) {
  const r = runNode(CLI, ['--json', ...args], { timeoutMs: 120000, input: opts.input, env: { BASE_CONFIG: '', ...(opts.env ?? {}) } });
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`\`base --json ${args.join(' ')}\` printed no JSON (exit ${r.status}): ${r.stdout}${r.stderr}`);
  }
}

/** The code, cause and argument of the refusal of an answer (I.4.1, `refusal`). @param {any} answer */
const refusalOf = (answer) => (answer.refusal ? { code: answer.refusal.code, cause: answer.refusal.cause, argument: answer.refusal.argument } : null);

/**
 * The entries of the member `packages` of `check --packages`, each an object by the names of its columns (program
 * 2.16). @param {any} answer @returns {Record<string, any>[]}
 */
const packagesOf = (answer) => answer.result.packages;

/** The print of edit lines on standard input. @param {string} dir @param {unknown[][]} edits */
const shown = (dir, edits) => call(['-C', dir, 'change', '--edits', '-'], { input: edits.map((e) => JSON.stringify(e)).join('\n') + '\n' });

/** Edit lines shown, then kept with the witness of that print. @param {string} dir @param {unknown[][]} edits */
function kept(dir, edits) {
  const print = shown(dir, edits);
  assert.ok(print.exit === 0 && print.result.witness && print.result.refused === null, `the print of ${JSON.stringify(edits)}: ${JSON.stringify(print.refusal ?? print.result?.refused ?? print.findings)}`);
  const input = edits.map((e) => JSON.stringify(e)).join('\n') + '\n';
  const done = call(['-C', dir, 'keep', print.result.witness, '--edits', '-'], { input });
  assert.deepEqual([done.exit, done.result?.outcome], [0, 'kept'], JSON.stringify(done.refusal ?? done.result));
  return print;
}

/** A copy of the hut under `name`, with the package `safety` mounted and pinned at its root. @param {string} name */
function holder(name) {
  const dir = join(work, name);
  cpSync(HUT, dir, { recursive: true });
  mkdirSync(join(dir, 'safety'));
  writeFileSync(join(dir, 'safety', 'AGENTS.md'), SAFETY);
  kept(dir, [['pin', 'safety']]);
  return dir;
}

const face = (/** @type {string} */ dir) => readFileSync(join(dir, 'AGENTS.md'), 'utf8');
/** The lines of the head of the root face that name the package `safety`, in any language. @param {string} dir */
const mountLinesOf = (dir) => face(dir).split('\n').filter((l) => /^[^:]+: safety(\/AGENTS\.md)? sha256:/.test(l));

/** What differs on the disk agreed, as a person agrees it: `change`, then `keep` with its witness. @param {string} dir */
function agree(dir) {
  const print = call(['-C', dir, 'change']);
  assert.ok(print.exit === 0 && print.result.witness && print.result.refused === null, `the print of change: ${JSON.stringify(print.refusal ?? print.result?.refused)}`);
  const done = call(['-C', dir, 'keep', print.result.witness]);
  assert.deepEqual([done.exit, done.result?.outcome], [0, 'kept'], JSON.stringify(done.refusal ?? done.result));
}

/** The holder with the `Mounts:` line of its package written another way, and agreed. @param {string} name @param {(line: string) => string} rewrite */
function rewritten(name, rewrite) {
  const dir = holder(name);
  const [line] = mountLinesOf(dir);
  writeFileSync(join(dir, 'AGENTS.md'), face(dir).replace(line, rewrite(line)));
  agree(dir);
  assert.deepEqual(call(['-C', dir, 'check']).state, ['valid'], `the line ${rewrite(line)} mounts the package`);
  return dir;
}

/** A publisher's repository with the package at its root, tagged `v1`, mounted on the local HTTPS git server. @param {string} name @param {string} [text] */
async function publisher(name, text = SAFETY) {
  const pub = join(work, name);
  mkdirSync(pub);
  git(work, 'init', '-q', pub);
  writeFileSync(join(pub, 'AGENTS.md'), text);
  git(pub, 'add', '.');
  git(pub, 'commit', '-q', '-m', 'one');
  git(pub, 'tag', 'v1');
  const url = await gitHttps.mount(name, pub);
  return { dir: pub, url };
}

await test('V5Y-01: `pin` renews a `Mounts:` line written in French, German or Italian, in its own words, and adds none', async () => {
  const pub = await publisher('pub-lang', SAFETY.replace('1414', '112'));
  for (const [lang, form] of [['fr', 'Monte'], ['de', 'Bindet ein'], ['it', 'Monta']]) {
    const dir = rewritten(`pin-${lang}`, (line) => line.replace(/^Mounts:/, `${form}:`));
    const [before] = mountLinesOf(dir);
    // The files of the package change and the pin follows them, in the same change.
    kept(dir, [['fetch', 'safety', pub.url, 'v1']]);
    const lines = mountLinesOf(dir);
    assert.equal(lines.length, 1, `${form}: ${lines.join(' | ')}`);
    assert.ok(lines[0].startsWith(`${form}: safety sha256:`) && lines[0] !== before, `${form}: ${lines[0]}`);
    assert.deepEqual(call(['-C', dir, 'check']).state, ['valid'], `${form}: the package is pinned again`);
  }
});

await test('V5Y-02: `pin` renews a `Mounts:` line however M reads its reference (`safety/AGENTS.md`, `./safety`, `safety/`), and adds none', async () => {
  const pub = await publisher('pub-face', SAFETY.replace('1414', '112'));
  for (const [name, written] of [['face', 'safety/AGENTS.md'], ['dot', './safety'], ['slash', 'safety/']]) {
    const dir = rewritten(`pin-${name}`, (line) => line.replace('Mounts: safety ', `Mounts: ${written} `));
    kept(dir, [['fetch', 'safety', pub.url, 'v1']]);
    const lines = face(dir).split('\n').filter((l) => l.startsWith('Mounts: '));
    assert.equal(lines.length, 1, `${written}: ${lines.join(' | ')}`);
    assert.ok(lines[0].startsWith(`Mounts: ${written} sha256:`), lines[0]);
  }
});

await test('V5Y-03: on a partial state an edit inside a package mounted by `Monte:` or by `./safety` is refused (`inside a package`)', () => {
  for (const [name, rewrite] of /** @type {[string, (line: string) => string][]} */ ([['fr', (line) => line.replace(/^Mounts:/, 'Monte:')], ['dot', (line) => line.replace('Mounts: safety ', 'Mounts: ./safety ')]])) {
    const dir = rewritten(`inside-${name}`, rewrite);
    writeFileSync(join(dir, 'notes.md'), '# Notes\n\n```\nunclosed\n');
    const r = shown(dir, [['replace', 'safety/AGENTS.md', 'Dial 1414', 'Dial 112']]);
    assert.deepEqual([r.exit, refusalOf(r)?.code, refusalOf(r)?.cause], [2, 'R05', 'inside a package'], `${name}: ${JSON.stringify(r.refusal ?? r.result)}`);
  }
});

const commitOf = (/** @type {string} */ repo, /** @type {string} */ tag) => git(repo, 'rev-parse', `${tag}^{commit}`).trim();
const treeOf = (/** @type {string} */ repo, /** @type {string} */ tag) => git(repo, 'rev-parse', `${tag}^{tree}`).trim();

/** The rows of the origin table of a folder, each an object by the names of the header. @param {string} dir */
function originRows(dir) {
  const lines = readFileSync(join(dir, 'packages.md'), 'utf8').split('\n').filter((l) => l.startsWith('|'));
  const cells = (/** @type {string} */ l) => l.slice(1, -1).split('|').map((c) => c.trim());
  const header = cells(lines[0]);
  return { header, rows: lines.slice(2).map((l) => Object.fromEntries(cells(l).map((c, i) => [header[i], c]))) };
}

/** A copy of the hut whose origin table has the columns given, in that order, and no row. @param {string} name @param {string[]} columns */
function hutWithTable(name, columns) {
  const dir = join(work, name);
  cpSync(HUT, dir, { recursive: true });
  writeFileSync(join(dir, 'packages.md'), `# Packages\n\n## Origin\nTable: Path\n\n| ${columns.join(' | ')} |\n|${columns.map(() => '---').join('|')}|\n`);
  return dir;
}

await test('V5Y-04: `fetch` writes the origin table with a column `Commit` and `Tree`: the commit and tree of the tag', async () => {
  const pub = await publisher('pub-commit');
  const dir = join(work, 'fetch-new');
  cpSync(HUT, dir, { recursive: true });
  kept(dir, [['fetch', 'safety', pub.url, 'v1']]);
  const { header, rows } = originRows(dir);
  assert.deepEqual(header, [...FIVE, 'Tree']);
  assert.deepEqual(rows, [{ Path: 'safety', Repository: pub.url, Tag: 'v1', Commit: commitOf(pub.dir, 'v1'), Folder: '.', Tree: treeOf(pub.dir, 'v1') }]);
});

await test('V5Y-05: an origin table whose columns are in another order is read and written by their names', async () => {
  const pub = await publisher('pub-order');
  const order = ['Tag', 'Folder', 'Path', 'Commit', 'Repository'];
  const dir = hutWithTable('fetch-order', order);
  kept(dir, [['fetch', 'safety', pub.url, 'v1']]);
  const { header, rows } = originRows(dir);
  assert.deepEqual(header, order, 'the header is the person\'s, untouched');
  assert.deepEqual(rows, [{ Path: 'safety', Repository: pub.url, Tag: 'v1', Commit: commitOf(pub.dir, 'v1'), Folder: '.' }]);
  const listed = call(['-C', dir, 'check', '--packages']);
  assert.deepEqual(packagesOf(listed).map((r) => [r.package, r.repository, r.tag, r.folder]), [['safety', pub.url, 'v1', '.']]);
  assert.deepEqual(listed.head.filter((/** @type {{ id: string }} */ h) => h.id === 'origin-columns-missing'), [], 'no column is missing');
});

await test('V5Y-06: a column the origin table lacks is named: by `check --packages`, and by the refusal of `fetch`', async () => {
  const pub = await publisher('pub-missing');
  const lacking = hutWithTable('lacks-tag', ['Path', 'Repository', 'Commit', 'Folder']);
  const listed = call(['-C', lacking, 'check', '--packages']);
  assert.equal(listed.exit, 0, JSON.stringify(listed.refusal));
  assert.deepEqual(listed.head.filter((/** @type {{ id: string }} */ h) => h.id === 'origin-columns-missing').map((/** @type {{ arguments: string[] }} */ h) => h.arguments), [['Tag']]);
  const four = hutWithTable('lacks-commit', ['Path', 'Repository', 'Tag', 'Folder']);
  const r = shown(four, [['fetch', 'safety', pub.url, 'v1']]);
  assert.deepEqual([r.exit, refusalOf(r)], [2, { code: 'R05', cause: 'other kind', argument: '1 packages.md#origin Commit' }], 'the refusal names the table and the column it lacks');
  // A file `packages.md` that holds no origin table: the refusal names the table it lacks.
  const none = join(work, 'no-table');
  cpSync(HUT, none, { recursive: true });
  writeFileSync(join(none, 'packages.md'), '# Packages\n\nNotes of the person.\n');
  assert.deepEqual(refusalOf(shown(none, [['fetch', 'safety', pub.url, 'v1']])), { code: 'R05', cause: 'other kind', argument: '1 packages.md#origin' });
});

await test('V5Y-07: a later `fetch` of a tag that now names another commit says so in the remark `tag-moved`', async () => {
  const pub = await publisher('pub-moved');
  const repo = pub.url;
  const dir = join(work, 'fetch-moved');
  cpSync(HUT, dir, { recursive: true });
  kept(dir, [['fetch', 'safety', repo, 'v1']]);
  const first = commitOf(pub.dir, 'v1');
  const same = shown(dir, [['fetch', 'safety', repo, 'v1']]);
  assert.deepEqual(same.head.filter((/** @type {{ id: string }} */ h) => h.id === 'tag-moved'), [], 'the tag names the commit written');
  writeFileSync(join(pub.dir, 'AGENTS.md'), SAFETY.replace('1414', '112'));
  git(pub.dir, 'commit', '-q', '-am', 'two');
  git(pub.dir, 'tag', '-f', 'v1');
  const moved = shown(dir, [['fetch', 'safety', repo, 'v1']]);
  assert.equal(moved.exit, 0, JSON.stringify(moved.refusal));
  const remarks = moved.head.filter((/** @type {{ id: string }} */ h) => h.id === 'tag-moved');
  assert.deepEqual(remarks.map((/** @type {{ arguments: string[] }} */ h) => h.arguments), [['safety', 'v1', first, commitOf(pub.dir, 'v1')]]);
  // Another tag names another commit as a matter of course: no remark.
  git(pub.dir, 'tag', 'v2');
  const renewed = shown(dir, [['fetch', 'safety', repo, 'v2']]);
  assert.deepEqual(renewed.head.filter((/** @type {{ id: string }} */ h) => h.id === 'tag-moved'), []);
});

await test('V5Y-08: `check --behind` asks an `https://` origin only: an `ssh://` or `file://` one is not asked, and the row says why', () => {
  if (process.platform === 'win32') skip(NO_POSIX_SHELL);
  const git9 = standInGit(work, 'behind');
  const config = join(work, 'behind.json');
  writeFileSync(config, JSON.stringify({ behind_hosts: ['forge.invalid', 'localhost'] }));
  for (const repo of ['ssh://forge.invalid/safety.git', 'file:///srv/safety.git', 'https://forge.invalid/safety.git']) {
    const dir = holder(`behind-${repo.slice(0, repo.indexOf(':'))}`);
    writeFileSync(join(dir, 'packages.md'), `# Packages\n\n## Origin\nTable: Path\n\n| ${FIVE.join(' | ')} |\n|---|---|---|---|---|\n| safety | ${repo} | v1 | | . |\n`);
    const r = call(['-C', dir, '--config', config, 'check', '--behind'], { env: git9.env });
    assert.equal(r.exit, 0, JSON.stringify(r.refusal));
    const want = repo.startsWith('https://') ? { newest: 'v9', behind: 'yes' } : { newest: null, behind: 'not asked: not an https address' };
    assert.deepEqual(packagesOf(r).map((row) => ({ newest: row.newest, behind: row.behind })), [want], repo);
  }
  assert.deepEqual(git9.asked().map((l) => l.slice(l.lastIndexOf(' ') + 1)), ['https://forge.invalid/safety.git'], 'git ls-remote was started for an address that is no https address');
});

await test('V5Y-09: a vector of the interface that calls a product option of `undo` names a clause marked the product\'s', () => {
  const vector = (/** @type {string | string[]} */ clause, /** @type {unknown[]} */ steps) => ({ id: 'q:x', at: 'q.jsonl:1', clauses: [clause].flat(), steps });
  const listing = [{ call: ['undo', '--list'] }];
  assert.equal(productProblems([vector('I.5.9 undo', listing)]).length, 1, 'a standard clause holds a vector of a product option');
  assert.deepEqual(productProblems([vector(['I.5.9 undo', 'I.5.9 List (the product\'s)'], listing)]), []);
  assert.equal(productProblems([vector('I.4.3 The call', [{ call: ['undo', 'v3:0'], expect: { nextCalls: { 'undo-done': ['undo', '--list'] } } }])]).length, 1, 'a next call of a product option');
  assert.deepEqual(productProblems([vector('I.2 Digest', [{ call: ['keep', 'd3:00'] }])]), [], 'a token of another sort on keep is R01 form for every program');
});

// Spellings of an address that two parsers of URLs read apart (WHATWG in the program, libcurl in git): a userinfo, a
// backslash, a percent-encoded delimiter, white space, a query or a fragment, a host in capitals or in Unicode.
const HOSTILE = [
  'https://forge.invalid\\@evil.invalid/x.git', 'https://forge.invalid@evil.invalid/x.git', 'https://user:secret@forge.invalid/x.git',
  'https://forge.invalid%40evil.invalid/x.git', 'https://forge.invalid%2F@evil.invalid/x.git', 'https://forge.invalid/x.git#@evil.invalid',
  'https://forge.invalid/x.git?@evil.invalid', 'https://FORGE.invalid/x.git', 'https://forgé.invalid/x.git', 'https://forge.invalid/x\t.git',
  ' https://forge.invalid/x.git', 'https://forge.invalid\\x.git', 'https:/forge.invalid/x.git', 'https:///forge.invalid/x.git',
  'https://[::1]@evil.invalid/x.git', 'https://forge.invalid:443@evil.invalid/x.git', 'https://forge.invalid/%2e%2e/x.git',
  'https://forge.invalid/x.git?', 'https://forge.invalid/x.git#', 'https://forge.invalid/x.git?#',
];

await test('V5Y-10: `--behind` hands git only an address that both parsers read alike, and decides its host from it', () => {
  for (const repo of HOSTILE) assert.equal(behindAddress(repo), null, `${JSON.stringify(repo)} is handed to git`);
  assert.equal(behindAddress('https://forge.invalid/x.git'), 'https://forge.invalid/x.git');
  assert.equal(behindAddress('https://forge.invalid:8443/a/b.git'), 'https://forge.invalid:8443/a/b.git');
  // A property on generated spellings: what is handed to git is the cell itself, an https address with no user, no
  // query, no fragment and none of the characters the two parsers read apart.
  const pieces = ['https://', 'forge.invalid', 'evil.invalid', '@', '\\', '%40', '%2F', ':', '/', '#', '?', ' ', '.', 'x.git', 'a'];
  let seed = 2027;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648);
  for (let n = 0; n < 2000; n++) {
    const cell = 'https://' + Array.from({ length: 1 + (next() % 6) }, () => pieces[next() % pieces.length]).join('');
    const handed = behindAddress(cell);
    if (handed === null) continue;
    const url = new URL(handed);
    assert.ok(handed === cell || handed === `${cell}/`, `${JSON.stringify(cell)} handed as ${handed}`);
    assert.ok(url.protocol === 'https:' && url.username === '' && url.password === '' && url.search === '' && url.hash === '', `${JSON.stringify(cell)}: ${handed}`);
    assert.ok(!/[\\@%?#\s]/.test(handed), `${JSON.stringify(cell)}: ${handed}`);
  }
  // End to end: hostile address, missing/empty Repository, and URLs differing only by trailing `/` (deduplicated).
  if (process.platform === 'win32') return skip(NO_POSIX_SHELL);
  const git9 = standInGit(work, 'hostile');
  const config = join(work, 'hostile.json');
  writeFileSync(config, JSON.stringify({ behind_hosts: ['forge.invalid'] }));
  const dir = holder('behind-hostile');
  writeFileSync(join(dir, 'packages.md'), `# Packages\n\n## Origin\nTable: Path\n\n| ${FIVE.join(' | ')} |\n|---|---|---|---|---|\n| safety | ${HOSTILE[0]} | v1 | | . |\n`);
  const r = call(['-C', dir, '--config', config, 'check', '--behind'], { env: git9.env });
  assert.deepEqual(packagesOf(r).map((row) => row.behind), ['not asked: not an https address']);
  assert.deepEqual(git9.asked(), [], 'git ls-remote was started for an address the two parsers read apart');
  writeFileSync(join(dir, 'packages.md'), `# Packages\n\n## Origin\nTable: Path\n\n| ${FIVE.join(' | ')} |\n|---|---|---|---|---|\n| safety | | v1 | | . |\n`);
  assert.deepEqual(packagesOf(call(['-C', dir, '--config', config, 'check', '--behind'], { env: git9.env })).map((row) => row.behind), ['not asked: not an https address']);
});

await test('V5Y-11: a `fetch` and any edit touching `packages.md` or `packages.md#origin` are refused (`same target`) at the later line', async () => {
  const pub = await publisher('pub-twice');
  const dir = holder('fetch-twice');
  writeFileSync(join(dir, 'packages.md'), `# Packages\n\n## Origin\nTable: Path\n\n| ${FIVE.join(' | ')} |\n|---|---|---|---|---|\n| safety | ${pub.url} | v1 | | . |\n`);
  writeFileSync(join(dir, 'other.md'), '# Other\n');
  agree(dir);
  const fetchLine = ['fetch', 'safety', pub.url, 'v1'];
  const others = [
    ['write', 'file', 'packages.md', '# My packages\n\nfree text\n'],
    ['drop', 'packages.md'],
    ['write', 'passage', 'packages.md#origin', '## Origin\n\nNo table.\n'],
    ['drop', 'packages.md#origin'],
    ['move', 'packages.md#origin', 'other.md#origin'],
    ['row', 'packages.md#origin', 'safety', pub.url, 'v1', '', '.'],
    ['drop', 'packages.md#origin[safety]'],
  ];
  for (const other of others) {
    for (const edits of [[other, fetchLine], [fetchLine, other]]) {
      const r = shown(dir, edits);
      const ref = refusalOf(r);
      assert.deepEqual([r.exit, ref?.code, ref?.cause], [2, 'R05', 'same target'], `${JSON.stringify(edits)}: ${JSON.stringify(r.refusal ?? r.result?.refused)}`);
      assert.equal(ref?.argument, '2 packages.md', `later line reported for ${JSON.stringify(edits)}: ${JSON.stringify(ref)}`);
    }
  }
});

await test('V5Y-12: duplicate `Path` in origin table (E273 or `Table: Path, Tag`) and faces with blank line or leading comment before title', async () => {
  const pub = await publisher('pub-dup');
  const dir = holder('dup-rows');
  const rowOf = (/** @type {string} */ tag) => `| safety | ${pub.url} | ${tag} | | . |`;
  writeFileSync(join(dir, 'packages.md'), `# Packages\n\n## Origin\nTable: Path\n\n| ${FIVE.join(' | ')} |\n|---|---|---|---|---|\n${rowOf('v1')}\n${rowOf('v0')}\n`);
  const checked = call(['-C', dir, 'check']);
  assert.ok(checked.findings.some((/** @type {any} */ f) => f.code === 'E273' && String(f.place).startsWith('packages.md')), JSON.stringify(checked.findings));
  assert.deepEqual(refusalOf(shown(dir, [['fetch', 'safety', pub.url, 'v1']])), { code: 'R05', cause: 'other kind', argument: '1 packages.md#origin' });
  // Even when `Table: Path, Tag` avoids E273, duplicate Path rows are refused by fetch and not silently picked.
  writeFileSync(join(dir, 'packages.md'), `# Packages\n\n## Origin\nTable: Path, Tag\n\n| ${FIVE.join(' | ')} |\n|---|---|---|---|---|\n${rowOf('v1')}\n${rowOf('v0')}\n`);
  assert.deepEqual(refusalOf(shown(dir, [['fetch', 'safety', pub.url, 'v1']])), { code: 'R05', cause: 'other kind', argument: '1 packages.md#origin' });
  // Face with a blank line after `# Title` and face with a leading HTML comment + blank line before `# Title`.
  for (const [label, prefix] of [['blank-after-title', '# Cabane\n\n'], ['leading-comment', '<!-- note -->\n\n# Cabane\n']]) {
    const fDir = holder(`head-${label}`);
    const oldFace = readFileSync(join(fDir, 'AGENTS.md'), 'utf8');
    writeFileSync(join(fDir, 'AGENTS.md'), oldFace.replace(/^# [^\n]+\n/, prefix));
    agree(fDir);
    assert.deepEqual(call(['-C', fDir, 'check']).state, ['valid'], `${label} is valid before pin`);
    const pinned = shown(fDir, [['pin', 'safety']]);
    assert.equal(pinned.exit, 0, `${label} pin: ${JSON.stringify(pinned.refusal)}`);
    assert.equal(pinned.result?.refused, null, `${label} pin refused: ${pinned.result?.refused}`);
    // Partial state: replace inside mounted safety is still refused `inside a package`.
    writeFileSync(join(fDir, 'broken.md'), '# Broken\n\nSee [nowhere](missing.md).\n');
    const rep = shown(fDir, [['replace', 'safety/AGENTS.md', 'Safety', 'Other']]);
    assert.equal(refusalOf(rep)?.cause, 'inside a package', `${label} partial inside a package: ${JSON.stringify(rep.refusal)}`);
  }
});

// The calls of a machine without git: no git on PATH, and the runtime trusting the CA of the local server, which
// serves the archive of a tag where the program derives it.
const noGitPath = join(work, 'no-git-bin');
mkdirSync(noGitPath);
const withoutGit = () => ({ PATH: noGitPath, NODE_EXTRA_CA_CERTS: gitHttps.caFile });

/** Build a flat git tree directly with `git mktree -z` + `commit-tree` when `update-index` rejects a path name. */
function commitFlatTree(/** @type {string} */ gitBin, /** @type {string} */ pub, /** @type {Array<[string, string]>} */ entries, /** @type {string} */ tag) {
  const input = entries.map(([p, sha]) => `100644 blob ${sha}\t${p}\0`).join('');
  const mk = spawnSync(gitBin, ['-C', pub, 'mktree', '-z'], { input, encoding: 'utf8', env: process.env });
  if (mk.status !== 0) {
    if (/invalid|malformed|contains|path/i.test(mk.stderr || '')) return false;
    throw new Error(`git mktree in ${pub} exited ${mk.status}: ${mk.stderr}`);
  }
  const commit = git(pub, 'commit-tree', mk.stdout.trim(), '-m', 'one').trim();
  git(pub, 'update-ref', 'refs/heads/main', commit);
  git(pub, 'tag', tag, commit);
  return true;
}

/**
 * A publisher's repository with files at given paths, made through the index so that names a case-insensitive volume
 * would merge can stand, tagged `tag` and mounted on the local server.
 * @param {string} name @param {Record<string, string>} files @param {string} [tag]
 */
async function publisherOf(name, files, tag = 'v1') {
  const pub = join(work, name);
  mkdirSync(pub);
  git(work, 'init', '-q', pub);
  const gitBin = resolveProgram('git').path ?? 'git';
  /** @type {Array<[string, string]>} */
  const blobs = [];
  let indexFailed = false;
  for (const [path, text] of Object.entries(files)) {
    const blob = spawnSync(gitBin, ['-C', pub, 'hash-object', '-w', '--stdin'], { input: text, encoding: 'utf8', env: process.env }).stdout.trim();
    blobs.push([path, blob]);
    if (!indexFailed) {
      // Git on macOS composes decomposed names and on Windows blocks backslash paths in the index unless told not to.
      const add = spawnSync(gitBin, ['-C', pub, '-c', 'core.precomposeUnicode=false', '-c', 'core.protectNTFS=false', 'update-index', '--add', '--cacheinfo', `100644,${blob},${path}`], { encoding: 'utf8', env: process.env });
      if (add.status !== 0) {
        if (/invalid path/i.test(add.stderr || '')) indexFailed = true;
        else throw new Error(`git update-index in ${pub} exited ${add.status}: ${add.stderr}`);
      }
    }
  }
  if (indexFailed) {
    if (!commitFlatTree(gitBin, pub, blobs, tag)) skip(GIT_REJECTS_BACKSLASH_PATH);
  } else {
    git(pub, 'commit', '-q', '-m', 'one');
    git(pub, 'tag', tag);
  }
  return { dir: pub, url: await gitHttps.mount(name, pub) };
}

/** The files below a folder, each path relative to it with its bytes. @param {string} dir @returns {Record<string, string>} */
function filesBelow(dir) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (e.isFile()) out[relative(dir, join(e.parentPath, e.name)).split(sep).join('/')] = readFileSync(join(e.parentPath, e.name), 'utf8');
  }
  return out;
}

const DOTTED = { '.gitignore': 'node_modules\n', '.github/ci.yml': 'on: push\n', 'pack/AGENTS.md': SAFETY, 'pack/.keep': '', 'README.md': '# Pack\n' };

await test('V5Y-13: without git, a folder the archive does not hold is R05 `not fetched` `no folder`, as with git, and nothing is removed', async () => {
  const pub = await publisherOf('pub-nofolder', DOTTED);
  const dir = holder('nofolder');
  const before = filesBelow(join(dir, 'safety'));
  for (const env of /** @type {Array<Record<string, string>>} */ ([withoutGit(), {}])) {
    const r = call(['-C', dir, 'change', '--edits', '-'], { input: `${JSON.stringify(['fetch', 'safety', pub.url, 'v1', 'pakc'])}\n`, env });
    assert.deepEqual(refusalOf(r), { code: 'R05', cause: 'not fetched', argument: '1 no folder' }, `${env.PATH ? 'without' : 'with'} git: ${JSON.stringify(r.refusal ?? r.result)}`);
  }
  assert.deepEqual(filesBelow(join(dir, 'safety')), before);
});

await test('V5Y-14: without git, dot entries are left out of the package as git leaves them out, and the tree verified is git\'s tree of the folder', async () => {
  const pub = await publisherOf('pub-dots', DOTTED);
  const byGit = join(work, 'dots-git');
  cpSync(HUT, byGit, { recursive: true });
  kept(byGit, [['fetch', 'safety', pub.url, 'v1', 'pack']]);
  const byArchive = join(work, 'dots-archive');
  cpSync(HUT, byArchive, { recursive: true });
  const print = call(['-C', byArchive, 'change', '--edits', '-'], { input: `${JSON.stringify(['fetch', 'safety', pub.url, 'v1', 'pack'])}\n`, env: withoutGit() });
  assert.equal(refusalOf(print), null, JSON.stringify(print.refusal));
  const done = call(['-C', byArchive, 'keep', print.result.witness, '--edits', '-'], { input: `${JSON.stringify(['fetch', 'safety', pub.url, 'v1', 'pack'])}\n`, env: withoutGit() });
  assert.deepEqual([done.exit, done.result?.outcome], [0, 'kept'], JSON.stringify(done.refusal ?? done.result));
  assert.deepEqual(filesBelow(join(byArchive, 'safety')), filesBelow(join(byGit, 'safety')));
  assert.deepEqual(Object.keys(filesBelow(join(byArchive, 'safety'))), ['AGENTS.md']);
  assert.equal(originRows(byArchive).rows[0].Tree, git(pub.dir, 'rev-parse', 'v1:pack').trim());
});

await test('V5Y-15: without git, the `Commit` cell holds no tree id and no tag is said moved; the tree of the row is checked instead', async () => {
  const pub = await publisherOf('pub-nocommit', { 'AGENTS.md': SAFETY });
  const dir = join(work, 'nocommit');
  cpSync(HUT, dir, { recursive: true });
  kept(dir, [['fetch', 'safety', pub.url, 'v1']]);
  assert.equal(originRows(dir).rows[0].Commit, commitOf(pub.dir, 'v1'));
  const edit = `${JSON.stringify(['fetch', 'safety', pub.url, 'v1'])}\n`;
  const again = call(['-C', dir, 'change', '--edits', '-'], { input: edit, env: withoutGit() });
  assert.equal(refusalOf(again), null, JSON.stringify(again.refusal));
  assert.deepEqual(again.head.filter((/** @type {{ id: string }} */ h) => h.id === 'tag-moved'), [], 'a fetch without git names no commit to compare');
  const fresh = join(work, 'nocommit-archive');
  cpSync(HUT, fresh, { recursive: true });
  const first = call(['-C', fresh, 'change', '--edits', '-'], { input: edit, env: withoutGit() });
  const done = call(['-C', fresh, 'keep', first.result.witness, '--edits', '-'], { input: edit, env: withoutGit() });
  assert.deepEqual([done.exit, done.result?.outcome], [0, 'kept'], JSON.stringify(done.refusal ?? done.result));
  assert.deepEqual(originRows(fresh).rows.map((r) => [r.Commit, r.Tree]), [['', treeOf(pub.dir, 'v1')]]);
  // The publisher moves the tag to other bytes: the tree of the row refuses them.
  writeFileSync(join(pub.dir, 'AGENTS.md'), SAFETY.replace('1414', '112'));
  git(pub.dir, 'commit', '-q', '-am', 'two');
  git(pub.dir, 'tag', '-f', 'v1');
  const moved = call(['-C', fresh, 'change', '--edits', '-'], { input: edit, env: withoutGit() });
  assert.deepEqual(refusalOf(moved), { code: 'R05', cause: 'not fetched', argument: '1 tree mismatch' });
});

await test('V5Y-16: without git, a tag with a `/` is asked at its own address, and an address of an archive is no repository', async () => {
  const pub = await publisherOf('pub-slash', { 'AGENTS.md': SAFETY }, 'release/v1');
  const dir = join(work, 'slash');
  cpSync(HUT, dir, { recursive: true });
  const r = call(['-C', dir, 'change', '--edits', '-'], { input: `${JSON.stringify(['fetch', 'safety', pub.url, 'release/v1'])}\n`, env: withoutGit() });
  assert.equal(refusalOf(r), null, JSON.stringify(r.refusal));
  const archive = `${pub.url.replace(/\.git$/, '')}/archive/refs/tags/release/v1.tar.gz`;
  const asIs = call(['-C', dir, 'change', '--edits', '-'], { input: `${JSON.stringify(['fetch', 'safety', archive, 'v9'])}\n`, env: withoutGit() });
  assert.deepEqual([refusalOf(asIs)?.code, refusalOf(asIs)?.cause], ['R05', 'not fetched'], JSON.stringify(asIs.refusal ?? asIs.result));
});

await test('V5Y-17: with git, names the folder cannot hold apart are refused at the print with the cause the archive path gives', async () => {
  for (const [name, files, cause] of /** @type {[string, Record<string, string>, string][]} */ ([
    ['case', { 'AGENTS.md': SAFETY, 'Notes.md': '# A\n', 'notes.md': '# B\n' }, 'case collision'],
    ['nfd', { 'AGENTS.md': SAFETY, 'caf\u00e9.md': '# A\n', 'cafe\u0301.md': '# B\n' }, 'case collision'],
    ['backslash', { 'AGENTS.md': SAFETY, 'x\\..\\..\\evil.md': '# A\n' }, 'outside root'],
  ])) {
    const pub = await publisherOf(`pub-names-${name}`, files);
    const dir = join(work, `names-${name}`);
    cpSync(HUT, dir, { recursive: true });
    const r = call(['-C', dir, 'change', '--edits', '-'], { input: `${JSON.stringify(['fetch', 'safety', pub.url, 'v1'])}\n` });
    assert.deepEqual(refusalOf(r), { code: 'R05', cause: 'not fetched', argument: `1 ${cause}` }, `${name}: ${JSON.stringify(r.refusal ?? r.result)}`);
  }
});

await test('V5Y-18: a repository address with a user or a password is refused (`other kind`) and written nowhere; an `ssh://` user is no secret', async () => {
  const pub = await publisherOf('pub-secret', { 'AGENTS.md': SAFETY });
  const dir = join(work, 'secret');
  cpSync(HUT, dir, { recursive: true });
  for (const repo of [pub.url.replace('https://', 'https://oauth2:glpat-XXXX@'), pub.url.replace('https://', 'https://someone@'), 'ssh://git:pw@forge.invalid/x.git']) {
    const r = call(['-C', dir, 'change', '--edits', '-'], { input: `${JSON.stringify(['fetch', 'safety', repo, 'v1'])}\n` });
    assert.deepEqual([refusalOf(r)?.code, refusalOf(r)?.cause], ['R05', 'other kind'], `${repo}: ${JSON.stringify(r.refusal ?? r.result)}`);
  }
  assert.equal(existsSync(join(dir, 'packages.md')), false);
  const ssh = call(['-C', dir, 'change', '--edits', '-'], { input: `${JSON.stringify(['fetch', 'safety', 'ssh://git@127.0.0.1:1/x.git', 'v1'])}\n` });
  assert.deepEqual([refusalOf(ssh)?.code, refusalOf(ssh)?.cause], ['R05', 'not fetched'], 'an ssh:// user passes the address test and reaches git');
});

await test('V5Y-19: the file `packages.md` that `fetch` makes begins with the seven lines that Part 2, 6.3, gives', async () => {
  const pub = await publisherOf('pub-seven', { 'AGENTS.md': SAFETY });
  const dir = join(work, 'seven');
  cpSync(HUT, dir, { recursive: true });
  kept(dir, [['fetch', 'safety', pub.url, 'v1']]);
  const spec = readFileSync(join(REPO_ROOT, 'specs', 'program.md'), 'utf8');
  const at = spec.indexOf('its bytes are these seven lines');
  const fence = /```\n([\s\S]*?)```/.exec(spec.slice(at))?.[1];
  assert.ok(at > 0 && fence, 'Part 2, 6.3, gives the lines of the file');
  const lines = fence.split('\n').slice(0, -1);
  assert.equal(lines.length, 7);
  assert.deepEqual(readFileSync(join(dir, 'packages.md'), 'utf8').split('\n').slice(0, 7), lines);
});

await test('V5Y-20: the local git server trusts its CA under a key of its own, in the private home only, and leaves a key of the person standing', async () => {
  const cfg = join(process.env.HOME ?? '', '.gitconfig');
  git(work, 'config', '--file', cfg, 'http.sslCAInfo', '/person/own/ca.pem');
  const other = await startGitHttpsServer({});
  try {
    const keys = git(work, 'config', '--file', cfg, '--get-regexp', 'sslcainfo').trim().split('\n').sort();
    assert.deepEqual(keys, [`${gitHttps.caKey.toLowerCase()} ${gitHttps.caFile}`, `${other.caKey.toLowerCase()} ${other.caFile}`, 'http.sslcainfo /person/own/ca.pem'].sort());
  } finally {
    await other.close();
  }
  assert.equal(git(work, 'config', '--file', cfg, 'http.sslCAInfo').trim(), '/person/own/ca.pem');
  git(work, 'config', '--file', cfg, '--unset', 'http.sslCAInfo');
  // Without the private home of the harness the server refuses to start, and writes nothing.
  const sentinel = join(work, 'sentinel-home');
  mkdirSync(sentinel);
  const probe = spawnSync(process.execPath, ['--input-type=module', '-e', `import(${JSON.stringify(pathToFileURL(join(REPO_ROOT, 'test', 'lib', 'git-https.mjs')).href)}).then((m) => m.startGitHttpsServer({})).then(() => process.exit(0), () => process.exit(3))`], { env: { ...process.env, HOME: sentinel, BASE_TEST_HOME: '' }, encoding: 'utf8', timeout: 60000 });
  assert.equal(probe.status, 3, `the server started outside the private home: ${probe.stderr}`);
  assert.equal(existsSync(join(sentinel, '.gitconfig')), false);
});

await gitHttps.close();
finish();
