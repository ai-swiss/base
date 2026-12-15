#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-stdio","mcp-http"],"mechanism":["local-mcp-multi-root-server"]},"title":{"en":"A long-lived server answers as a fresh one (`test/cases/server-fresh-state.mjs`): when an input of the state in force moves (a ref under reftable or a symbolic ref, a harness file, the side store, a nested `.gitattributes`, the git configuration), the next answer is the one a new process gives, and the server keeps no state in force between calls.","fr":"Un serveur qui dure répond comme un serveur neuf (`test/cases/server-fresh-state.mjs`): quand une entrée de l'état en vigueur bouge (une référence sous reftable ou symbolique, un fichier d'assistant, le magasin de côté, un `.gitattributes` imbriqué, la configuration de git), la réponse suivante est celle d'un processus neuf, et le serveur ne garde aucun état en vigueur d'un appel à l'autre."}}
// What a long-lived server answers once an input of the state in force has moved beneath it (program 4.6, The
// property): the bytes a server started for that one call gives. Each case moves one input that the state in force
// reads and that the facts of the disk do not hold: a ref under reftable, a branch reached through a symbolic ref, a
// harness file under a dot name, an object of the side store that arrives late, a `.gitattributes` below the root or
// above it, the global configuration of git. A last case holds that the server keeps facts alone, never a state in
// force. The cases run the modules of src/ in this process, with no observer of git installed, as the server runs.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { agreeFolder, createSuite, git, giveAgreement, REPO_ROOT, useHermeticGit } from '../lib/harness.mjs';

useHermeticGit();

const mod = (/** @type {string} */ rel) => import(pathToFileURL(join(REPO_ROOT, rel)).href);
const { loadConfig } = await mod('src/core/config.mjs');
const { createMcpCore } = await mod('src/server/core.mjs');
const { createStateCache } = await mod('src/core/sources.mjs');
const { REFTABLE_MINIMUM, olderThan } = await mod('src/core/agreed.mjs');

const { test, finish } = createSuite({ summary: 'SERVER FRESH STATE', source: new URL(import.meta.url), declares: /^await test\(/gm });

delete process.env.BASE_CONFIG;
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-fresh-state-')));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

/** The options a server is started with in `dir`, as src/cli.mjs builds them. @param {string} dir @param {any} [extra] */
function serverOpts(dir, extra = {}) {
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: dir, rootDir: dir });
  return { rootDir: dir, folders: null, config, catalog, packageDir: REPO_ROOT, ...extra };
}

let copies = 0;
/** A copy of the hut under `parent` (default: a folder of its own), as `name`. @param {string} [parent] */
function hut(parent = join(work, `case-${copies++}`), name = 'hut') {
  const dir = join(parent, name);
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), dir, { recursive: true });
  return dir;
}

const CALLS = /** @type {[string, any][]} */ ([['check', {}], ['at', { address: 'reception/group-booking' }], ['find', { words: ['price'] }]]);

/** The envelopes of the calls of CALLS on one server. @param {any} core */
async function answers(core) {
  const out = [];
  for (const [tool, args] of CALLS) out.push((await core.callTool(tool, args)).result.structuredContent);
  return out;
}

/**
 * The server `long` read the folder before `move` ran; after it, each of its answers is the one a server started
 * then gives, and at least one differs from what `long` answered before, so that the input moved the answer.
 * @param {string} dir @param {() => void} move
 */
async function sameAsFresh(dir, move) {
  const long = createMcpCore(serverOpts(dir));
  const before = await answers(long);
  move();
  const kept = await answers(long);
  const fresh = await answers(createMcpCore(serverOpts(dir)));
  CALLS.forEach(([tool], i) => assert.deepEqual(kept[i], fresh[i], `${tool}: the long-lived server answers otherwise than a server started now`));
  assert.notDeepEqual(fresh, before, 'the input moved no answer: the case tests nothing');
  return fresh;
}

/** The ids and arguments of the head of an envelope. @param {any} envelope @returns {Array<[string, unknown, string]>} */
const headOf = (envelope) => envelope.head.map((/** @type {any} */ h) => [h.id, ...h.arguments]);

/** A rule added to policy.md and agreed by change and keep, after a first agreement of the whole hut. @param {string} dir */
function agreeTwice(dir) {
  agreeFolder(dir);
  appendFileSync(join(dir, 'policy.md'), '\n- A rule agreed second.\n');
  assert.ok(giveAgreement(dir), 'the second agreement gave no witness');
}

await test('a ref under reftable: after reset --soft takes the last agreement back, the server answers on the agreement before it; a git older than 2.45.0 makes the agreed state unreadable with that cause', async () => {
  const dir = hut();
  const version = /git version (\d+\.\d+(?:\.\d+)?)/.exec(git(dir, 'version'))?.[1];
  assert.ok(version, 'git version gave no version');
  if (olderThan(version, REFTABLE_MINIMUM)) {
    // A git before the reftable format cannot make such a repository: it meets one a newer git made, whose
    // configuration names the format, and the server says why the agreed state cannot be read.
    git(dir, 'init', '-q', '-b', 'main');
    git(dir, 'config', 'core.repositoryformatversion', '1');
    git(dir, 'config', 'extensions.refStorage', 'reftable');
    const check = (await createMcpCore(serverOpts(dir)).callTool('check', {})).result.structuredContent;
    assert.deepEqual(headOf(check).filter(([id]) => id === 'agreed-state-unreadable'), [['agreed-state-unreadable', `git ${version} is older than ${REFTABLE_MINIMUM}`]], JSON.stringify(check.head));
    return;
  }
  git(dir, 'init', '-q', '-b', 'main', '--ref-format=reftable');
  agreeTwice(dir);
  const [check] = await sameAsFresh(dir, () => git(dir, 'reset', '-q', '--soft', 'HEAD~1'));
  assert.ok(headOf(check).some(([id, , paths]) => id === 'not-yet-agreed' && paths === 'policy.md'), JSON.stringify(check.head));
});

await test('a symbolic ref: when the branch that HEAD reaches through another ref moves, the server answers on its new commit', async () => {
  const dir = hut();
  git(dir, 'init', '-q', '-b', 'main');
  agreeTwice(dir);
  const first = git(dir, 'rev-parse', 'HEAD~1').trim();
  git(dir, 'update-ref', 'refs/heads/dev', 'HEAD');
  git(dir, 'symbolic-ref', 'refs/heads/main', 'refs/heads/dev');
  const [check] = await sameAsFresh(dir, () => git(dir, 'update-ref', 'refs/heads/dev', first));
  assert.ok(headOf(check).some(([id, , paths]) => id === 'not-yet-agreed' && paths === 'policy.md'), JSON.stringify(check.head));
});

await test('a harness file under a dot name: a rewritten .mcp.json is not yet agreed for the server as for a fresh read', async () => {
  const dir = hut();
  writeFileSync(join(dir, '.mcp.json'), '{"mcpServers":{}}\n');
  agreeFolder(dir);
  const [check] = await sameAsFresh(dir, () => writeFileSync(join(dir, '.mcp.json'), '{"mcpServers":{"other":{"command":"other"}}}\n'));
  assert.ok(headOf(check).some(([id, , paths]) => id === 'not-yet-agreed' && paths === '.mcp.json'), JSON.stringify(check.head));
});

await test('the side store: an object of the plain binding that arrives after its manifest puts its path back in force', async () => {
  const dir = hut();
  agreeFolder(dir);
  const agreed = readFileSync(join(dir, 'policy.md'));
  const object = join(dir, '.base', 'objects', createHash('sha256').update(agreed).digest('hex'));
  const away = join(work, `object-${copies}`);
  renameSync(object, away);
  appendFileSync(join(dir, 'policy.md'), '\n- A line written on this machine.\n');
  const [check] = await sameAsFresh(dir, () => renameSync(away, object));
  assert.ok(headOf(check).some(([id, , paths]) => id === 'not-yet-agreed' && paths === 'policy.md'), JSON.stringify(check.head));
});

await test('a .gitattributes below the root: a filter on the agreed texts of a folder reaches the server\'s answers at once', async () => {
  const dir = hut();
  git(dir, 'init', '-q', '-b', 'main');
  agreeFolder(dir);
  await sameAsFresh(dir, () => writeFileSync(join(dir, 'reception', '.gitattributes'), '* text eol=crlf\n*.md filter=secret\n'));
});

await test('a .gitattributes at the top of the repository, above the root: the server reads it as a fresh read does', async () => {
  const top = join(work, `case-${copies++}`);
  mkdirSync(top, { recursive: true });
  git(top, 'init', '-q', '-b', 'main');
  const dir = hut(top);
  agreeFolder(dir);
  await sameAsFresh(dir, () => writeFileSync(join(top, '.gitattributes'), '*.md filter=secret\n'));
});

await test('the global configuration of git: core.autocrlf set for the user makes a file written with CR LF its agreed text again, and the server sees it', async () => {
  const dir = hut();
  git(dir, 'init', '-q', '-b', 'main');
  agreeFolder(dir);
  // An editor that writes CR LF: without core.autocrlf the stored form differs from the agreed blob.
  writeFileSync(join(dir, 'policy.md'), readFileSync(join(dir, 'policy.md'), 'utf8').replaceAll('\n', '\r\n'));
  // The program's git reads the .gitconfig of the private home; start from core.autocrlf=false so Windows' system default does not mask the flip.
  const global = join(/** @type {string} */ (process.env.BASE_TEST_HOME), '.gitconfig');
  git(dir, 'config', '--file', global, 'core.autocrlf', 'false');
  try {
    const [check] = await sameAsFresh(dir, () => git(dir, 'config', '--file', global, 'core.autocrlf', 'true'));
    assert.ok(!headOf(check).some(([id]) => id === 'not-yet-agreed'), JSON.stringify(check.head));
  } finally {
    git(dir, 'config', '--file', global, '--unset', 'core.autocrlf');
  }
});

await test('what the server keeps: facts alone, never a state in force with the bytes of the folder', async () => {
  const dir = hut();
  git(dir, 'init', '-q', '-b', 'main');
  agreeFolder(dir);
  const inner = createStateCache(16);
  /** @type {any[]} */
  const kept = [];
  const stateCache = { ...inner, set: (/** @type {string} */ key, /** @type {any} */ value) => { kept.push(value); return inner.set(key, value); } };
  const core = createMcpCore(serverOpts(dir, { stateCache }));
  for (let i = 0; i < 3; i++) {
    appendFileSync(join(dir, 'kitchen', 'AGENTS.md'), `\nLine ${i}.\n`);
    await answers(core);
  }
  assert.ok(kept.length >= 3, `the server kept ${kept.length} states for three folders`);
  for (const value of kept) {
    assert.equal(typeof value.digest, 'string', 'an entry of the cache is no facts');
    assert.equal(value.K, undefined, 'the cache holds a state in force, with the bytes of the folder');
  }
});

finish();
