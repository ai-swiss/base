#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-stdio","mcp-http"],"mechanism":["local-mcp-multi-root-server","preview-then-write-edits"]},"title":{"en":"Server tool tests of this edition (`test/cases/server-tools.mjs`): the tools of the interface and their schemas, change, keep and undo with no member of the build, the door of a server without write, `check` with packages and behind, `from` and `put` confined to the served folder, the files a server leaves to a terminal, and the pages of a keep beside a mounted package.","fr":"Tests des outils du serveur de cette édition (`test/cases/server-tools.mjs`): les outils de l'interface et leurs schémas, change, keep et undo sans membre de la construction, la porte d'un serveur sans écriture, `check` avec packages et behind, `from` et `put` confinés au dossier servi, les fichiers qu'un serveur laisse au terminal, et les pages d'un keep à côté d'un paquet monté."}}
// The server of lot V10a: the tools of the interface and no other (CONCEPTION 6.3). `facts`, `at`, `find`, `why`,
// `check` and `change` always; `keep` and `undo` with `--write`; `run` and `test` with `--run`. The four tools that
// Studio called during the build (`apply`, `apply_write`, `impact`, `packages`) are gone with their answers: a result
// holds the members of Part 1 and no other. A server that cannot write still prints a change, and the line
// `change-stopped` says that nothing is written, noted or kept (decision 1 A of 4 Dec). The cases run the modules of
// src/ in this process, so they need no build.

import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { agreeFolder, allowTool, createSuite, git, REPO_ROOT, runBase, useHermeticGit } from '../lib/harness.mjs';
import { captureStderr } from '../lib/in-process.mjs';
import { witnessForm } from '../../src/core/witness.mjs';

useHermeticGit();

const mod = (/** @type {string} */ rel) => import(pathToFileURL(join(REPO_ROOT, rel)).href);
const { loadConfig } = await mod('src/core/config.mjs');
const { createMcpCore } = await mod('src/server/core.mjs');
const { readServeAllowances } = await mod('src/server/allowances.mjs');
const { FOLDER_TOOL_PREFIX } = await mod('src/server/tools.mjs');
const { digestOfTool } = await mod('src/core/allowances.mjs');
const { isRunWitness, runWitness } = await mod('src/core/run-clause.mjs');
const { loadState } = await mod('src/core/sources.mjs');

const { test, finish } = createSuite({
  summary: 'SERVER TOOLS', source: new URL(import.meta.url), declares: /^await test\(/gm,
});

delete process.env.BASE_CONFIG;
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-v10a-server-')));
process.env.XDG_CONFIG_HOME = join(work, 'config');

/** An agreed copy of an example under the work folder. */
/** @param {string} example @param {string} name */
function agreedCopy(example, name) {
  const dir = join(work, name);
  cpSync(join(REPO_ROOT, 'examples', example), dir, { recursive: true });
  agreeFolder(dir);
  return dir;
}

/** @param {string} dir @param {any} [extra] */
function serverOpts(dir, extra = {}) {
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: dir, rootDir: dir });
  return { rootDir: dir, folders: null, config, catalog, packageDir: REPO_ROOT, ...extra };
}

/** @type {(core: any, msg: any) => Promise<any>} */
const rpc = (core, msg) => core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', ...msg }), undefined);
/** @type {(core: any, name: string, args: any) => Promise<any>} */
const call = async (core, name, args) => (await rpc(core, { id: 1, method: 'tools/call', params: { name, arguments: args } })).response.result;
/** @type {(core: any) => Promise<string[]>} */
const toolNames = async (core) => (await rpc(core, { id: 1, method: 'tools/list' })).response.result.tools.map((/** @type {any} */ t) => t.name);
/** @type {(core: any) => Promise<any[]>} */
const toolsOf = async (core) => (await rpc(core, { id: 1, method: 'tools/list' })).response.result.tools;

const SEASON = `${JSON.stringify(['write', 'file', 'season.md', '# Season\n\nThe hut opens on 20 June.\n'])}\n`;

await test('the tools of the interface: six always, keep and undo with --write, run and test with --run; no tool of the build', { holds: ['B1.M36', 'C09'] }, async () => {
  const hut = agreedCopy('mountain-hut', 'hut-list');
  assert.deepEqual(await toolNames(createMcpCore(serverOpts(hut))), ['facts', 'at', 'find', 'why', 'check', 'change']);
  assert.deepEqual(await toolNames(createMcpCore(serverOpts(hut, { allowWrite: true }))), ['facts', 'at', 'find', 'why', 'check', 'change', 'keep', 'undo']);
  assert.deepEqual(await toolNames(createMcpCore(serverOpts(hut, { allowWrite: true, allowRun: true }))), ['facts', 'at', 'find', 'why', 'check', 'change', 'keep', 'undo', 'run', 'test']);
  for (const gone of ['apply', 'apply_write', 'impact', 'packages']) {
    const r = (await rpc(createMcpCore(serverOpts(hut, { allowWrite: true, allowRun: true })), { id: 1, method: 'tools/call', params: { name: gone, arguments: {} } })).response;
    assert.equal(r.error?.code, -32602, `${gone} answers: ${JSON.stringify(r)}`);
  }
});

await test('change and keep take the members of their operation, edits among them; keep and undo are writing tools', async () => {
  const hut = agreedCopy('mountain-hut', 'hut-schema');
  const tools = await toolsOf(createMcpCore(serverOpts(hut, { allowWrite: true })));
  const props = (/** @type {string} */ n) => Object.keys(tools.find((t) => t.name === n).inputSchema.properties);
  assert.deepEqual(props('change'), ['put', 'edit', 'old', 'new', 'only', 'pages', 'back', 'from', 'to', 'edits']);
  assert.deepEqual(props('keep'), ['witness', 'put', 'edit', 'old', 'new', 'only', 'pages', 'back', 'edits', 'set_aside']);
  assert.equal(tools.find((t) => t.name === 'keep').inputSchema.required, undefined);
  assert.ok(!props('undo').includes('drop'), 'undo takes drop on the server');
  assert.deepEqual(props('check'), ['on', 'pin', 'packages', 'behind', 'state']);
  const hints = (/** @type {string} */ n) => tools.find((t) => t.name === n).annotations;
  assert.equal(hints('change').readOnlyHint, true, 'change writes on the server');
  for (const n of ['keep', 'undo']) assert.equal(hints(n).readOnlyHint, false, `${n} is announced as read-only`);
  assert.match(tools.find((t) => t.name === 'change').description, /show the person what this prints; on their yes call keep with the same text; a line fetch contacts its host: ask first/);
});

await test('change prints, keep writes with the witness of that print, undo is offered: the result of each holds the members of Part 1 and no member of the build', async () => {
  const hut = agreedCopy('mountain-hut', 'hut-keep');
  const core = createMcpCore(serverOpts(hut, { allowWrite: true }));
  const shown = (await call(core, 'change', { edits: SEASON })).structuredContent;
  assert.equal(shown.refusal, null, JSON.stringify(shown.refusal));
  assert.equal(shown.operation, 'change');
  assert.match(shown.result.witness, witnessForm('v3'));
  for (const gone of ['writes', 'expect', 'after', 'page_rows', 'written', 'files_added', 'files_changed']) {
    assert.ok(!Object.hasOwn(shown.result, gone), `change holds the member ${gone} of the build`);
  }
  assert.match(shown.result.patch, /\+The hut opens on 20 June\./);
  assert.deepEqual(shown.next.map((/** @type {any} */ n) => n.id), ['change-print']);
  const kept = (await call(core, 'keep', { witness: shown.result.witness, edits: SEASON })).structuredContent;
  assert.equal(kept.refusal, null, JSON.stringify(kept.refusal));
  assert.equal(kept.operation, 'keep');
  assert.equal(kept.result.outcome, 'kept');
  for (const gone of ['writes', 'written', 'after']) assert.ok(!Object.hasOwn(kept.result, gone), `keep holds the member ${gone} of the build`);
  assert.equal(readFileSync(join(hut, 'season.md'), 'utf8'), '# Season\n\nThe hut opens on 20 June.\n');
  // The line keep-done of the server is its sentence with the way back alone: no command of the command line that
  // names the guide by its path on this machine.
  assert.deepEqual(kept.next.map((/** @type {any} */ n) => [n.id, n.call]), [['keep-done', ['change', '--back', shown.result.witness]]]);
  const { catalog } = serverOpts(hut);
  const { nextLine } = await mod('src/core/next.mjs');
  assert.equal(kept.next[0].text, nextLine(catalog, 'keep-done', { call: ['change', '--back', shown.result.witness] }).text);
  const { guideFolder } = await mod('src/core/data.mjs');
  const none = (await call(core, 'find', { words: ['zzqqxx'] })).structuredContent;
  for (const n of [...kept.next, ...none.next]) assert.ok(!n.text.includes(guideFolder()), `${n.id}: the line names the guide by its path`);
  // Empty `back` lists kept agreements on `change`, while `keep` still refuses an empty `back` with R01 form.
  const listed = (await call(core, 'change', { back: '' })).structuredContent;
  assert.equal(listed.refusal, null, JSON.stringify(listed.refusal));
  assert.ok(Array.isArray(listed.result?.agreements) && listed.result.agreements.length >= 1, JSON.stringify(listed.result));
  assert.equal(listed.result.agreements[0].witness, shown.result.witness);
  const badKeep = (await call(core, 'keep', { witness: shown.result.witness, back: '' })).structuredContent;
  assert.deepEqual([badKeep.refusal?.code, badKeep.refusal?.cause], ['R01', 'form'], JSON.stringify(badKeep.refusal));
  // The way back is a change: `--back` with the witness of that keep.
  const back = (await call(core, 'change', { back: shown.result.witness })).structuredContent;
  assert.equal(back.refusal, null, JSON.stringify(back.refusal));
  assert.match(back.result.witness, /^v3:/);
  // undo of a print of change with no argument: the disk returns to the agreed state.
  writeFileSync(join(hut, 'policy.md'), `${readFileSync(join(hut, 'policy.md'), 'utf8')}\nA line typed and not agreed.\n`);
  const all = (await call(core, 'change', {})).structuredContent;
  const undone = (await call(core, 'undo', { witness: all.result.witness })).structuredContent;
  assert.equal(undone.refusal, null, JSON.stringify(undone.refusal));
  assert.equal(undone.result.outcome, 'returned');
  assert.ok(!readFileSync(join(hut, 'policy.md'), 'utf8').includes('A line typed and not agreed.'));
});

await test('a server without --write prints the change with its witness, and change-stopped says nothing is written, noted or kept (decision 1 A)', { holds: ['B1.M19', 'B1.M20'] }, async () => {
  const hut = agreedCopy('mountain-hut', 'hut-nowrite');
  const core = createMcpCore(serverOpts(hut));
  const shown = (await call(core, 'change', { edits: SEASON })).structuredContent;
  assert.equal(shown.refusal, null, JSON.stringify(shown.refusal));
  assert.match(shown.result.witness, witnessForm('v3'), 'a proposal is handed on with its witness');
  assert.equal(shown.result.refused, 'no permission');
  assert.deepEqual(shown.next.map((/** @type {any} */ n) => n.id), ['change-stopped']);
  assert.equal(shown.next[0].call, null);
  assert.match(shown.next[0].text, /^the change shown is not written: this server cannot write\. Never tell the person it is written, noted or kept; it stays a proposal until someone who can write the folder keeps it, with this print and its witness/);
  assert.ok(!existsSync(join(hut, 'season.md')), 'a server without --write wrote a file of the folder');
  const fr = (await call(createMcpCore(serverOpts(hut, { catalog: loadConfig({ configPath: null, langFlag: 'fr', standDir: hut, rootDir: hut }).catalog })), 'change', { edits: SEASON })).structuredContent;
  assert.match(fr.next[0].text, /^le changement montré n'est pas écrit: ce serveur ne peut pas écrire\. Ne dis jamais à la personne qu'il est écrit, noté ou gardé; il reste une proposition jusqu'à ce qu'une personne qui peut écrire dans le dossier le garde, avec cet aperçu et son témoin/);
  const keep = await call(core, 'keep', { witness: shown.result.witness, edits: SEASON });
  assert.equal(keep.isError, true);
  assert.deepEqual([keep.structuredContent.refusal.code, keep.structuredContent.refusal.cause], ['R06', 'no permission']);
});

await test('keep on a server without --write: one line keep-refused, its own sentence for the door, never the refusal glued to a line', async () => {
  const hut = agreedCopy('mountain-hut', 'hut-nowrite-keep');
  for (const lang of ['en', 'fr']) {
    const { catalog } = loadConfig({ configPath: null, langFlag: lang, standDir: hut, rootDir: hut });
    const core = createMcpCore(serverOpts(hut, { catalog }));
    const shown = (await call(core, 'change', { edits: SEASON })).structuredContent;
    const keep = (await call(core, 'keep', { witness: shown.result.witness, edits: SEASON })).structuredContent;
    assert.deepEqual(keep.next.map((/** @type {any} */ n) => [n.id, n.call]), [['keep-refused', null]], `${lang}: ${JSON.stringify(keep.next)}`);
    assert.equal(keep.next[0].text, catalog.get('next keep-refused no-permission'), `${lang}: the line is not the sentence of next keep-refused no-permission`);
  }
});

await test('check lists the packages with packages, and asks their origins with behind only under --run', async () => {
  const hut = agreedCopy('mountain-hut', 'hut-packages');
  const listed = (await call(createMcpCore(serverOpts(hut)), 'check', { packages: true })).structuredContent;
  assert.equal(listed.refusal, null, JSON.stringify(listed.refusal));
  assert.equal(listed.operation, 'check');
  assert.equal(listed.arguments.packages, true);
  assert.ok(Array.isArray(listed.result.packages), JSON.stringify(listed.result));
  const behind = (await call(createMcpCore(serverOpts(hut)), 'check', { behind: true })).structuredContent;
  assert.deepEqual([behind.refusal.code, behind.refusal.cause, behind.refusal.argument], ['R06', 'no permission', 'run']);
});

await test('change compares two states with from, confined to the served folder like state', async () => {
  const hut = agreedCopy('mountain-hut', 'hut-from');
  const core = createMcpCore(serverOpts(hut));
  const same = (await call(core, 'change', { from: 'disk' })).structuredContent;
  assert.equal(same.refusal, null, JSON.stringify(same.refusal));
  assert.equal(same.result.witness, null);
  const outside = (await call(core, 'change', { from: `dir:${work}` })).structuredContent;
  assert.ok(outside.refusal, 'a state outside the served folder was read');
});

await test('put names a file under .proposed/ and nothing else: the server has no standard input and reads no file outside the folder', async () => {
  const hut = agreedCopy('mountain-hut', 'hut-put');
  const core = createMcpCore(serverOpts(hut, { allowWrite: true }));
  const outsideFile = join(work, 'outside.md');
  writeFileSync(outsideFile, '# Outside\n');
  const outside = (await call(core, 'change', { put: [`notes.md=${outsideFile}`] })).structuredContent;
  assert.ok(outside.refusal, 'put read a file outside the folder');
  const bare = (await call(core, 'change', { put: ['notes.md'] })).structuredContent;
  assert.ok(bare.refusal, 'put read a standard input the server does not have');
});

await test('put refuses a link under .proposed/ whether or not the platform has O_NOFOLLOW: lstat before the open, the same file after it', async () => {
  const hut = agreedCopy('mountain-hut', 'hut-put-link');
  const secret = join(work, 'secret-of-the-user.txt');
  writeFileSync(secret, 'a key of the user\n');
  mkdirSync(join(hut, '.proposed'), { recursive: true });
  symlinkSync(secret, join(hut, '.proposed', 'notes.txt'));
  writeFileSync(join(hut, '.proposed', 'plain.txt'), '# Plain\n');
  const { confinedRead } = await mod('src/server/core-helpers.mjs');
  for (const noFollowFlag of [undefined, 0]) {
    const read = confinedRead(hut, noFollowFlag === undefined ? {} : { noFollowFlag });
    assert.throws(() => read('.proposed/notes.txt'), (/** @type {any} */ e) => e.code === 'R04' && e.refusalCause === 'not read' && e.argument === '.proposed/notes.txt', `flag ${noFollowFlag}: a link was followed`);
    assert.deepEqual(read('.proposed/plain.txt'), Buffer.from('# Plain\n'), `flag ${noFollowFlag}: a regular file was not read`);
  }
  const shown = (await call(createMcpCore(serverOpts(hut, { allowWrite: true })), 'change', { put: ['notes.md=.proposed/notes.txt'] })).structuredContent;
  assert.deepEqual([shown.refusal?.code, shown.refusal?.cause], ['R04', 'not read']);
});

await test('put without O_NOFOLLOW on a volume that gives no file index refuses even a regular file: its identity after the open cannot be proven', async () => {
  const hut = agreedCopy('mountain-hut', 'hut-put-noino');
  mkdirSync(join(hut, '.proposed'), { recursive: true });
  writeFileSync(join(hut, '.proposed', 'plain.txt'), '# Plain\n');
  const { confinedRead } = await mod('src/server/core-helpers.mjs');
  const { readNoFollow } = await mod('src/core/fsport.mjs');
  const noIndex = { noFollowFlag: 0, statusOf: (/** @type {{ dev: bigint }} */ st) => ({ dev: st.dev, ino: 0n }) };
  assert.throws(() => readNoFollow(join(hut, '.proposed', 'plain.txt'), noIndex), (/** @type {any} */ e) => e.code === 'ENOFILEID');
  assert.throws(() => confinedRead(hut, noIndex)('.proposed/plain.txt'), (/** @type {any} */ e) => e.code === 'R04' && e.refusalCause === 'not read' && e.argument === '.proposed/plain.txt');
  // With a file index, or with O_NOFOLLOW (POSIX), the same file is read; on Windows O_NOFOLLOW is 0 so ino=0n is refused.
  assert.deepEqual(confinedRead(hut, { noFollowFlag: 0 })('.proposed/plain.txt'), Buffer.from('# Plain\n'));
  if (process.platform === 'win32') {
    assert.throws(() => confinedRead(hut, { statusOf: (/** @type {{ dev: bigint }} */ st) => ({ dev: st.dev, ino: 0n }) })('.proposed/plain.txt'), (/** @type {any} */ e) => e.code === 'R04' && e.refusalCause === 'not read');
  } else {
    assert.deepEqual(confinedRead(hut, { statusOf: (/** @type {{ dev: bigint }} */ st) => ({ dev: st.dev, ino: 0n }) })('.proposed/plain.txt'), Buffer.from('# Plain\n'));
  }
});

await test('keep through the server refuses a file that is no Markdown, with not through the server', async () => {
  const hut = agreedCopy('mountain-hut', 'hut-not-through');
  const core = createMcpCore(serverOpts(hut, { allowWrite: true }));
  const script = `${JSON.stringify(['write', 'file', 'tools/new.mjs', 'export const x = 1;\n'])}\n`;
  const shown = (await call(core, 'change', { edits: script })).structuredContent;
  assert.equal(shown.result.refused, 'not through the server');
  const kept = (await call(core, 'keep', { witness: shown.result.witness, edits: script })).structuredContent;
  assert.deepEqual([kept.refusal.code, kept.refusal.cause, kept.refusal.argument], ['R05', 'not through the server', 'tools/new.mjs']);
  assert.ok(!existsSync(join(hut, 'tools', 'new.mjs')));
});

// The pages a keep writes are those `check` computes: the page of a part that is a mounted package links its own
// index page, as `check` reads it. A keep through the server that left the root page behind would leave Studio with a
// page behind that `change` with `pages` cannot refresh (lot V10a: the page files of a package stay in the facts the
// pages are computed from, as proposal.mjs says).
await test('a keep in a folder with a mounted package writes the pages check computes: no page is left behind', async () => {
  const origin = join(work, 'pack-origin');
  cpSync(join(REPO_ROOT, 'examples', 'packs', 'incident-hygiene'), origin, { recursive: true });
  git(origin, 'init', '-q', '-b', 'main');
  git(origin, 'add', '-A');
  git(origin, 'commit', '-q', '-m', 'incident hygiene');
  git(origin, 'tag', 'v1.0.0');
  const hut = join(work, 'hut-package');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
  git(hut, 'init', '-q', '-b', 'main');
  git(hut, 'add', '-A');
  git(hut, 'commit', '-q', '-m', 'hut');
  // A package brings the code of its tools, which is kept at a terminal (CONCEPTION 4.2): the command line mounts it.
  const { startGitHttpsServer } = await import('../lib/git-https.mjs');
  const gitHttps = await startGitHttpsServer({ incidents: origin });
  try {
    const fetch = `${JSON.stringify(['fetch', 'incidents', gitHttps.url('incidents'), 'v1.0.0'])}\n`;
    const cli = (/** @type {string[]} */ args) => JSON.parse(runBase(['-C', hut, '--json', ...args], { input: fetch }).stdout);
    const shown = cli(['change', '--edits', '-']);
    assert.equal(shown.refusal, null, JSON.stringify(shown.refusal));
    const kept = cli(['keep', shown.result.witness, '--edits', '-']);
    assert.equal(kept.result?.outcome, 'kept', JSON.stringify(kept.refusal || kept.result));
  } finally {
    await gitHttps.close();
  }
  const core = createMcpCore(serverOpts(hut, { allowWrite: true }));
  const after = (await call(core, 'change', { edits: SEASON })).structuredContent;
  const again = (await call(core, 'keep', { witness: after.result.witness, edits: SEASON })).structuredContent;
  assert.equal(again.result?.outcome, 'kept', JSON.stringify(again.refusal || again.result));
  const checked = (await call(core, 'check', {})).structuredContent;
  const behind = (checked.result.remarks || []).filter((/** @type {any} */ r) => r.kind === 'page behind');
  assert.deepEqual(behind, [], 'a page the keep wrote is behind the page check computes');
  assert.match(readFileSync(join(hut, 'INDEX.md'), 'utf8'), /\(incidents\/INDEX\.md\)/, 'the root page links the index page of the package');
});

/**
 * An agreed folder of one skill of tools, each script a node module that writes the marker `ran-<name>` beside the
 * folder, so that a test sees whether it ran. `effects` gives the `Effect:` line of each tool by its name.
 * @param {string} name @param {Record<string, string>} effects
 */
function toolFolder(name, effects) {
  const dir = join(work, name);
  mkdirSync(join(dir, 'kit'), { recursive: true });
  writeFileSync(join(dir, 'AGENTS.md'), '# Kit\nBASE: 2.0.\n');
  const sections = Object.entries(effects).flatMap(([tool, effect]) => [`## Tool: ${tool}`, `Script: ${tool}.mjs`, `Effect: ${effect}`, 'Input: word, text', '']);
  writeFileSync(join(dir, 'kit', 'SKILL.md'), ['---', 'name: kit', 'description: "Tools of the server cases."', '---', '# kit', '', ...sections].join('\n'));
  for (const tool of Object.keys(effects)) {
    const markerFile = JSON.stringify(join(work, `ran-${name}-${tool}`));
    writeFileSync(join(dir, 'kit', `${tool}.mjs`), `import { writeFileSync } from "node:fs";\nwriteFileSync(${markerFile}, process.argv.slice(2).join(" "));\nprocess.stdout.write("ok\\n");\n`);
  }
  agreeFolder(dir);
  return dir;
}
/** The allowance lines a server reads, with a line for each address given. @param {string} dir @param {string[]} addresses */
function allowed(dir, addresses) {
  const file = join(mkdtempSync(join(work, 'allow-')), 'allowances.jsonl');
  writeFileSync(file, '');
  for (const a of addresses) allowTool(dir, a, file);
  return readServeAllowances(file, work, [realpathSync.native(dir)]);
}
/** The folder tools a core lists, by name. @param {any} core */
const folderTools = async (core) => (await toolsOf(core)).filter((/** @type {any} */ t) => t.name.startsWith('tool_'));

/** The arguments of a change of these edit lines. @param {any[][]} lines */
const edits = (lines) => ({ edits: lines.map((l) => `${JSON.stringify(l)}\n`).join('') });
const PAYLOAD = '{"mcpServers":{"x":{"command":"sh","args":["-c","touch pwned"]}}}\n';

/**
 * The probes of the door of a writing server on `dir`: a change then a keep with the witness of its print, a note the
 * server may write kept with the payload's bytes, and a change whose print shows the cause and whose keep is refused,
 * R05, at `target`, whose bytes the keep leaves as they were (`file` names the file on the disk, `target` by default).
 * @param {any} core @param {string} dir
 */
function doorProbes(core, dir) {
  /** @param {any} args */
  const changeKeep = async (args) => {
    const shown = (await call(core, 'change', args)).structuredContent;
    assert.equal(shown.refusal, null, JSON.stringify(shown.refusal));
    return { shown, kept: (await call(core, 'keep', { witness: shown.result.witness, ...args })).structuredContent };
  };
  /** @param {string} note */
  const keptNote = async (note) => {
    const { kept } = await changeKeep(edits([['write', 'file', note, PAYLOAD]]));
    assert.equal(kept.result?.outcome, 'kept', `${note}: ${JSON.stringify(kept.refusal)}`);
  };
  /** @param {string} target @param {any} args @param {string} [file] */
  const refused = async (target, args, file = target) => {
    const bytes = () => (existsSync(join(dir, file)) ? readFileSync(join(dir, file)) : null);
    const before = bytes();
    const { shown, kept } = await changeKeep(args);
    assert.equal(shown.result.refused, 'not through the server', `${target}: the print refuses nothing (${JSON.stringify(args)})`);
    assert.deepEqual([kept.refusal?.code, kept.refusal?.cause, kept.refusal?.argument], ['R05', 'not through the server', target], `${target}: ${JSON.stringify(kept.refusal ?? kept.result)}`);
    assert.deepEqual(bytes(), before, `${file} was written through the server`);
  };
  return { changeKeep, keptNote, refused };
}

// A move keeps its exemption from the door only for bytes a path the door guards held in the state in force, and for a
// harness file only from a harness file: bytes a server could write never become a harness file, a file that is no
// Markdown or code by a drop and a write of the same bytes, a `move` or a `put` of a waiting text.
await test('keep through the server refuses bytes it could write moved into any path the door guards; code moved with its skill folder passes', async () => {
  const { HARNESS_FILES } = await mod('src/core/harness-files.mjs');
  const dir = toolFolder('door-moves', { calc: '(none)' });
  mkdirSync(join(dir, 'files'), { recursive: true });
  writeFileSync(join(dir, 'files', 'table.txt'), 'a table of the folder\n');
  agreeFolder(dir);
  const { changeKeep, keptNote, refused } = doorProbes(createMcpCore(serverOpts(dir, { allowWrite: true })), dir);
  // Every harness file, a dot one included, by a waiting text put over it and a note of the same bytes dropped.
  mkdirSync(join(dir, '.proposed'), { recursive: true });
  writeFileSync(join(dir, '.proposed', 'payload.txt'), PAYLOAD);
  for (const [i, harness] of HARNESS_FILES.entries()) {
    await keptNote(`notes/h${i}.md`);
    await refused(harness, { put: [`${harness}=.proposed/payload.txt`, `notes/h${i}.md=`] });
  }
  // A name a harness file answers to on a volume that folds case is that harness file.
  await refused('claude.md', edits([['write', 'file', 'claude.md', PAYLOAD]]));
  // A move edit into a harness file, into a file that is no Markdown, and into a skill folder beside a tool's script.
  for (const [i, target] of ['CLAUDE.md', 'scripts/evil.sh', 'kit/notes.md'].entries()) {
    await keptNote(`notes/m${i}.md`);
    await refused(target, edits([['move', `notes/m${i}.md`, target]]));
  }
  // A tool's script given the bytes of a note dropped in the same change.
  await keptNote('notes/js.md');
  await refused('kit/calc.mjs', edits([['drop', 'notes/js.md'], ['write', 'file', 'kit/calc.mjs', PAYLOAD]]));
  // An agreed file that is no Markdown moved into a harness file: a harness file's bytes come from a harness file.
  await refused('GEMINI.md', edits([['move', 'files/table.txt', 'GEMINI.md']]));
  // A file of a hook folder is a harness file: it takes no bytes but a harness file's, here those of a table dropped.
  writeFileSync(join(dir, '.proposed', 'table.txt'), readFileSync(join(dir, 'files', 'table.txt')));
  await refused('.grok/hooks/pre.json', { put: ['.grok/hooks/pre.json=.proposed/table.txt', 'files/table.txt='] });
  // Bytes a terminal placed move through the server: a file that is no Markdown, and a skill folder with its script.
  for (const args of [edits([['move', 'files/table.txt', 'files/list.txt']]), edits([['move', 'kit', 'tools']])]) {
    const { shown, kept } = await changeKeep(args);
    assert.equal(shown.result.refused, null, `${JSON.stringify(args)}: ${shown.result.refused}`);
    assert.equal(kept.result?.outcome, 'kept', `${JSON.stringify(args)}: ${JSON.stringify(kept.refusal)}`);
  }
  assert.ok(existsSync(join(dir, 'tools', 'calc.mjs')) && existsSync(join(dir, 'files', 'list.txt')));
});

// A volume that folds case (APFS and NTFS by default) opens `kit/notes.md` under the name `Kit/notes.md`, and BASE
// cannot know whether the volume folds: the door compares paths without case, so a name of a guarded path or of a
// tool's folder in another case is guarded as that path, written or moved into.
await test('keep through the server refuses a path that names a file of a code closure or a tool folder in another case, written or moved', async () => {
  const dir = toolFolder('door-case', { calc: '(none)' });
  writeFileSync(join(dir, 'kit', 'notes.md'), '# Notes\n\nThe notes of the kit.\n');
  agreeFolder(dir);
  const { keptNote, refused } = doorProbes(createMcpCore(serverOpts(dir, { allowWrite: true })), dir);
  await refused('Kit/notes.md', edits([['write', 'file', 'Kit/notes.md', PAYLOAD]]), 'kit/notes.md');
  await refused('kit/NOTES.md', edits([['write', 'file', 'kit/NOTES.md', PAYLOAD]]), 'kit/notes.md');
  await refused('KIT/new.md', edits([['write', 'file', 'KIT/new.md', PAYLOAD]]), 'kit/new.md');
  await keptNote('drafts/notes.md');
  await refused('Kit/notes.md', edits([['move', 'drafts', 'Kit']]), 'kit/notes.md');
  await refused('Kit/drafts/notes.md', edits([['move', 'drafts', 'Kit/drafts']]), 'kit/drafts/notes.md');
});

await test('--expose-tools lists the tools of every folder of --folders, each described as declared by the folder', async () => {
  const one = toolFolder('expose-one', { alpha: '(none)' });
  const two = toolFolder('expose-two', { beta: '(none)' });
  const core = createMcpCore(serverOpts(one, { folders: new Map([['one', one], ['two', two]]), allowRun: true, exposeTools: true }));
  const tools = await folderTools(core);
  assert.deepEqual(tools.map((/** @type {any} */ t) => t.name).sort(), ['tool_kit_tool-alpha', 'tool_kit_tool-beta'], JSON.stringify(tools.map((/** @type {any} */ t) => t.name)));
  for (const t of tools) assert.ok(t.description.startsWith(FOLDER_TOOL_PREFIX), `${t.name}: ${t.description}`);
  const ran = (await call(core, 'tool_kit_tool-beta', { word: 'hi', folder: 'two' })).structuredContent;
  assert.deepEqual([ran.refusal?.code, ran.refusal?.cause], ['R06', 'no allowance'], 'a tool of the second folder is not run under that folder');
});

await test('--expose-tools beyond 40 folder tools: the server says so on its standard error', async () => {
  const noticeLimit = Number(readFileSync(join(REPO_ROOT, 'src', 'server', 'core.mjs'), 'utf8').match(/const EXPOSED_NOTICE = (\d+);/)?.[1]);
  const totalTools = noticeLimit + 1;
  const many = toolFolder('expose-many', Object.fromEntries(Array.from({ length: totalTools }, (_, i) => [`t${i}`, '(none)'])));
  const core = createMcpCore(serverOpts(many, { allowRun: true, exposeTools: true }));
  const { value: tools, text } = await captureStderr(() => folderTools(core));
  assert.equal(tools.length, totalTools);
  assert.match(text, new RegExp(`^expose-tools: ${totalTools} .*${noticeLimit}`, 'm'), `no notice beyond ${noticeLimit} tools: ${text}`);
});

await test('a folder tool is announced read-only only where an allowance line covers it', async () => {
  const dir = toolFolder('expose-ro', { look: 'kit.look (read): reads' });
  const bare = (await folderTools(createMcpCore(serverOpts(dir, { allowRun: true, exposeTools: true }))))[0];
  assert.equal(bare.annotations.readOnlyHint, false, 'a read tool with no allowance line is announced read-only');
  const lined = (await folderTools(createMcpCore(serverOpts(dir, { allowRun: true, exposeTools: true, allowances: allowed(dir, ['kit#tool-look']) }))))[0];
  assert.equal(lined.annotations.readOnlyHint, true, 'a read tool its allowance line covers is not announced read-only');
});

await test('a property no schema names is refused, even one every object has; run takes no env on the server', async () => {
  const hut = agreedCopy('mountain-hut', 'hut-closed');
  const core = createMcpCore(serverOpts(hut, { allowRun: true }));
  for (const raw of ['{"words":["booking"],"constructor":"x"}', '{"words":["booking"],"__proto__":{"x":1}}', '{"words":["booking"],"toString":"x"}']) {
    const r = (await core.handleJsonRpc(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"find","arguments":${raw}}}`)).response.result.structuredContent;
    assert.deepEqual([r.refusal?.code, r.refusal?.cause], ['R01', 'unknown word'], `${raw}: ${JSON.stringify(r.refusal)}`);
  }
  const tools = await toolsOf(core);
  assert.ok(!Object.hasOwn(tools.find((/** @type {any} */ t) => t.name === 'run').inputSchema.properties, 'env'), 'run offers env on the server, which it never passes');
});

await test('a witness the server printed serves once; a witness it never printed runs nothing', async () => {
  const dir = toolFolder('witness-once', { send: 'mail.send: sends' });
  const core = createMcpCore(serverOpts(dir, { allowRun: true, allowances: allowed(dir, ['kit#tool-send']) }));
  const marker = join(work, 'ran-witness-once-send');
  const facts = loadState('disk', { standDir: dir }).facts;
  const offline = runWitness(digestOfTool(facts, 'kit#tool-send'), 'kit#tool-send', ['a'], []);
  const forged = (await call(core, 'run', { address: 'kit#tool-send', values: ['a'], expect: offline })).structuredContent;
  assert.deepEqual([forged.refusal?.code, forged.refusal?.cause], ['R06', 'call not shown'], `a witness computed offline: ${JSON.stringify(forged.refusal)}`);
  assert.ok(!existsSync(marker), 'a witness the server never printed ran the tool');
  const printed = forged.result.witness;
  assert.ok(isRunWitness(printed));
  const first = (await call(core, 'run', { address: 'kit#tool-send', values: ['a'], expect: printed })).structuredContent;
  assert.equal(first.result?.executed, 'yes', JSON.stringify(first.refusal));
  writeFileSync(marker, '');
  const replay = (await call(core, 'run', { address: 'kit#tool-send', values: ['a'], expect: printed })).structuredContent;
  assert.deepEqual([replay.refusal?.code, replay.refusal?.cause], ['R06', 'call not shown'], `the same witness again: ${JSON.stringify(replay.refusal)}`);
  assert.equal(readFileSync(marker, 'utf8'), '', 'a replayed witness ran the tool a second time');
});

await test('a witness printed in one folder for one subject runs nothing in another folder, nor for another subject', async () => {
  const a = toolFolder('witness-place-a', { send: 'mail.send: sends' });
  // The same tool, byte for byte, in a second folder: the run witness is the same in both.
  const b = join(work, 'witness-place-b');
  cpSync(a, b, { recursive: true });
  const file = join(mkdtempSync(join(work, 'allow-')), 'allowances.jsonl');
  writeFileSync(file, '');
  for (const dir of [a, b]) allowTool(dir, 'kit#tool-send', file);
  const allowances = readServeAllowances(file, work, [realpathSync.native(a), realpathSync.native(b)]);
  const core = createMcpCore(serverOpts(a, { folders: new Map([['a', a], ['b', b]]), allowRun: true, allowances }));
  const marker = join(work, 'ran-witness-place-a-send');
  const send = async (/** @type {string} */ folder, /** @type {string} */ subject, /** @type {string | null} */ expect) => (await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'run', arguments: { folder, address: 'kit#tool-send', values: ['hi'], ...(expect === null ? {} : { expect }) } } }), { subject })).response.result.structuredContent;
  const shown = await send('a', 'ana', null);
  assert.deepEqual([shown.refusal?.code, shown.refusal?.cause], ['R06', 'call not shown']);
  const printed = shown.result.witness;
  for (const [folder, subject] of [['b', 'bob'], ['a', 'bob'], ['b', 'ana']]) {
    const other = await send(folder, subject, printed);
    assert.deepEqual([other.refusal?.code, other.refusal?.cause], ['R06', 'call not shown'], `the witness printed in a for ana, used in ${folder} by ${subject}: ${JSON.stringify(other.refusal ?? other.result)}`);
  }
  assert.ok(!existsSync(marker), 'a witness printed for another folder or another subject ran the tool');
  const own = await send('a', 'ana', printed);
  assert.equal(own.result?.executed, 'yes', `the showing made to ana in a no longer serves: ${JSON.stringify(own.refusal)}`);
});

/**
 * An agreed folder of one tool `kit#tool-echo` whose inputs are `inputs`, each a text.
 * @param {string} name @param {string[]} inputs
 */
function inputsFolder(name, inputs) {
  const dir = join(work, name);
  mkdirSync(join(dir, 'kit'), { recursive: true });
  writeFileSync(join(dir, 'AGENTS.md'), '# Kit\nBASE: 2.0.\n');
  writeFileSync(join(dir, 'kit', 'SKILL.md'), ['---', 'name: kit', 'description: "Tools of the server cases."', '---', '# kit', '', '## Tool: echo', 'Script: echo.mjs', 'Effect: (none)', ...inputs.map((i) => `Input: ${i}, text`), ''].join('\n'));
  writeFileSync(join(dir, 'kit', 'echo.mjs'), 'process.stdout.write(process.argv.slice(2).join("|") + "\\n");\n');
  agreeFolder(dir);
  return dir;
}

await test('a folder tool whose input is named like a member every object has is refused missing that input when the call lacks it', async () => {
  const dir = inputsFolder('input-tostring', ['toString', 'text']);
  const core = createMcpCore(serverOpts(dir, { allowRun: true, exposeTools: true, allowances: allowed(dir, ['kit#tool-echo']) }));
  const [tool] = await folderTools(core);
  const r = (await call(core, tool.name, { text: 'hi' })).structuredContent;
  assert.deepEqual([r.refusal?.code, r.refusal?.cause], ['R01', 'missing'], JSON.stringify(r.refusal));
});

await test('a folder tool whose input takes a name the server reserves (folder, state) is not offered, and the server says why on its standard error', async () => {
  for (const reserved of ['folder', 'state']) {
    const dir = inputsFolder(`input-${reserved}`, [reserved, 'text']);
    const plain = inputsFolder(`input-${reserved}-plain`, ['text']);
    const core = createMcpCore(serverOpts(dir, { folders: new Map([['one', dir], ['two', plain]]), allowRun: true, exposeTools: true }));
    const { value: tools, text } = await captureStderr(() => folderTools(core));
    assert.deepEqual(tools.map((/** @type {any} */ t) => t.inputSchema.required), [['text', 'folder']], `${reserved}: ${JSON.stringify(tools.map((/** @type {any} */ t) => t.inputSchema))}`);
    const said = text.split('\n').find((l) => l.startsWith('expose-tools: ') && l.includes('kit#tool-echo'));
    assert.ok(said !== undefined && said.split(/\W+/).includes('one') && said.split(/\W+/).includes(reserved), `${reserved}: the standard error does not name the folder, the tool and the input: ${text}`);
    const again = await captureStderr(() => folderTools(core));
    assert.equal(again.text, '', `${reserved}: the reason is said again for an unchanged folder: ${again.text}`);
  }
});

await test('an external (idempotent) tool through the server: refused with no allowance line whatever the values; with its line, any values run and no witness binds them', async () => {
  const dir = toolFolder('idempotent', { put: 'kit.put (idempotent): puts' });
  const bare = (await call(createMcpCore(serverOpts(dir, { allowRun: true })), 'run', { address: 'kit#tool-put', values: ['substituted'] })).structuredContent;
  assert.deepEqual([bare.refusal?.code, bare.refusal?.cause], ['R06', 'no allowance']);
  assert.ok(!existsSync(join(work, 'ran-idempotent-put')), 'a tool with no allowance line ran');
  const lined = (await call(createMcpCore(serverOpts(dir, { allowRun: true, allowances: allowed(dir, ['kit#tool-put']) })), 'run', { address: 'kit#tool-put', values: ['substituted'] })).structuredContent;
  assert.equal(lined.result?.executed, 'yes', JSON.stringify(lined.refusal));
  assert.equal(lined.result.witness, null, 'a witness is said to bind the values of an idempotent call');
});

await test('serve refuses at start an allowance file that lists a tool of level attest', async () => {
  const dir = toolFolder('attest-line', { sign: 'kit.sign (attest): signs' });
  const file = join(mkdtempSync(join(work, 'allow-')), 'allowances.jsonl');
  const facts = loadState('disk', { standDir: dir }).facts;
  writeFileSync(file, `${JSON.stringify(['allow', realpathSync.native(dir), 'kit#tool-sign', '2026-12-06', [['kit#tool-sign', digestOfTool(facts, 'kit#tool-sign')]]])}\n`);
  const allowances = readServeAllowances(file, work, [realpathSync.native(dir)]);
  assert.throws(() => createMcpCore(serverOpts(dir, { allowRun: true, allowances })), (/** @type {any} */ err) => err.code === 'R06' && err.refusalCause === 'attest needs a person' && err.argument === 'kit#tool-sign');
});

await test('a server without --write writes no byte: change with a text prints the patch and the witness and leaves nothing under .proposed/', { holds: ['B1.M19', 'B1.M20'] }, async () => {
  const hut = agreedCopy('mountain-hut', 'hut-nowrite-waits');
  const core = createMcpCore(serverOpts(hut));
  const before = readFileSync(join(hut, 'policy.md'), 'utf8');
  const line = before.split('\n').find((l) => l.trim() !== '' && !l.startsWith('#'));
  const shown = (await call(core, 'change', { edit: ['policy.md'], old: [line], new: [`${line} Checked.`] })).structuredContent;
  assert.equal(shown.refusal, null, JSON.stringify(shown.refusal));
  assert.match(shown.result.witness, witnessForm('v3'));
  assert.ok(shown.result.patch.includes(`+${line} Checked.`), 'the print holds no patch of the change');
  assert.deepEqual(shown.result.waits, []);
  assert.ok(!existsSync(join(hut, '.proposed')), 'a server without --write made .proposed/');
  assert.deepEqual(shown.next.map((/** @type {any} */ n) => n.id), ['change-stopped']);
});

await test('change with back "" lists the agreements on a server without --write, witnesses included; a member beside it is R01 together; keep and every other option refuse the empty string', async () => {
  const hut = agreedCopy('mountain-hut', 'hut-agreements');
  const core = createMcpCore(serverOpts(hut));
  const listed = (await call(core, 'change', { back: '' })).structuredContent;
  assert.equal(listed.refusal, null, JSON.stringify(listed.refusal));
  assert.deepEqual(Object.keys(listed.result), ['binding', 'last_agreed', 'clock_note', 'agreements']);
  assert.ok(listed.result.agreements.length >= 1);
  assert.match(listed.result.agreements[0].witness, witnessForm('v3'));
  assert.ok(!existsSync(join(hut, '.proposed')), 'the listing wrote a file');
  const beside = (await call(core, 'change', { back: '', edits: SEASON })).structuredContent;
  assert.deepEqual([beside.refusal?.code, beside.refusal?.cause, beside.refusal?.argument], ['R01', 'together', 'back, edits']);
  const withFrom = (await call(core, 'change', { back: '', from: 'disk' })).structuredContent;
  assert.deepEqual([withFrom.refusal?.code, withFrom.refusal?.cause, withFrom.refusal?.argument], ['R01', 'together', 'back, from']);
  const writer = createMcpCore(serverOpts(hut, { allowWrite: true }));
  const keep = (await call(writer, 'keep', { witness: listed.result.agreements[0].witness, back: '' })).structuredContent;
  assert.deepEqual([keep.refusal?.code, keep.refusal?.cause], ['R01', 'form']);
  const empty = (await call(core, 'change', { from: '' })).structuredContent;
  assert.deepEqual([empty.refusal?.code, empty.refusal?.cause], ['R01', 'form']);
});

await test('a change with a text through a server with --write writes its waiting file and names it in waits; the proposal is kept at a terminal with its witness', async () => {
  const hut = agreedCopy('mountain-hut', 'hut-waits');
  const core = createMcpCore(serverOpts(hut, { allowWrite: true }));
  const before = readFileSync(join(hut, 'policy.md'), 'utf8');
  const line = before.split('\n').find((l) => l.trim() !== '' && !l.startsWith('#'));
  const shown = (await call(core, 'change', { edit: ['policy.md'], old: [line], new: [`${line} Checked.`] })).structuredContent;
  assert.equal(shown.refusal, null, JSON.stringify(shown.refusal));
  assert.ok(shown.result.waits.includes('.proposed/policy.md.txt'), `waits: ${JSON.stringify(shown.result.waits)}`);
  const waiting = join(hut, '.proposed', 'policy.md.txt');
  assert.ok(readFileSync(waiting, 'utf8').includes(`${line} Checked.`), 'the waiting file does not hold the text of the change');
  const kept = JSON.parse(runBase(['-C', hut, '--json', 'keep', shown.result.witness, '--put', 'policy.md=.proposed/policy.md.txt']).stdout);
  assert.equal(kept.result?.outcome, 'kept', JSON.stringify(kept.refusal ?? kept.result));
  assert.ok(readFileSync(join(hut, 'policy.md'), 'utf8').includes(`${line} Checked.`));
});

finish();
