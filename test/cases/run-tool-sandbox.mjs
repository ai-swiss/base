#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["executable-script-tools","structured-capability-effects"]},"title":{"en":"Optional OS-isolation runner tests, no sandbox by default (`test/cases/run-tool-sandbox.mjs`).","fr":"Tests d'isolation système optionnelle, aucun bac à sable par défaut (`test/cases/run-tool-sandbox.mjs`)."}}
// The system sandbox of a tool's script, turned on by the configuration key `tool_sandbox` (src/core/tool-sandbox.mjs).
// Key off: nothing changes. Key on: `environment` says `sandboxed, working folder a copy`; the system's program
// missing, or unable to apply its sandbox, is a named refusal and the script does not run; where it can apply, a
// script cannot read a file of the home, and a tool that writes the root writes what it writes with the key off.
//
// Run: node test/cases/run-tool-sandbox.mjs (outside any other sandbox to judge the sandbox itself: Seatbelt does not
// nest, and the case says which branch it judged).

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { agreeFirst, allowTool, createSuite, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'RUN TOOL SANDBOX', source: new URL(import.meta.url), declares: /^await test\(/gm });

const mod = (/** @type {string} */ rel) => import(pathToFileURL(join(REPO_ROOT, rel)).href);
const { loadConfig } = await mod('src/core/config.mjs');
const { RefusalError } = await mod('src/core/envelope.mjs');
import { homes } from '../../src/core/tool-sandbox.mjs';
const { resolveProgram } = await mod('src/core/programs.mjs');

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-sandbox-')));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));
const PROGRAM = new Map([['darwin', 'sandbox-exec'], ['linux', 'bwrap']]).get(process.platform) ?? null;

// A canary in the home of this run (the private home of the suite), which no script may read inside the sandbox.
const CANARY = join(homedir(), '.ssh', 'id_test');
mkdirSync(join(homedir(), '.ssh'), { recursive: true });
writeFileSync(CANARY, 'canary-sandbox\n');

const SKILL = [
  '---', 'name: tools', 'description: Tools of the sandbox.', '---', '# Tools', '',
  '## Tool: peek', 'Script: peek.mjs', 'Effect: file.look (none): prints a file it is given', 'Input: path, text', '',
  '## Tool: note', 'Script: note.mjs', 'Effect: notes.write (local): writes a note in the folder', 'Input: word, text', '',
].join('\n');

/** A folder with two tools, agreed, and the allowance file of both. @param {string} name */
async function folder(name) {
  const d = join(work, name);
  mkdirSync(join(d, 'ops', 'tools'), { recursive: true });
  writeFileSync(join(d, 'AGENTS.md'), '# Desk\nBASE: 2.0.\n\n## Rules\n\n### Be kind\n\nBe kind.\n');
  writeFileSync(join(d, 'ops', 'AGENTS.md'), '# Ops\n');
  writeFileSync(join(d, 'ops', 'tools', 'SKILL.md'), SKILL);
  writeFileSync(join(d, 'ops', 'tools', 'peek.mjs'), [
    'import { readFileSync } from "node:fs";',
    'try { process.stdout.write(readFileSync(process.argv[2], "utf8")); } catch (err) { process.stdout.write(`refused ${err.code}\\n`); process.exit(3); }',
  ].join('\n') + '\n');
  writeFileSync(join(d, 'ops', 'tools', 'note.mjs'), [
    'import { writeFileSync } from "node:fs";',
    'import { join } from "node:path";',
    'writeFileSync(join(process.env.BASE_ROOT, "note.md"), `# Note\\n\\n${process.argv[2]}\\n`);',
    'process.stdout.write("noted\\n");',
  ].join('\n') + '\n');
  await agreeFirst(d);
  const allowances = allowTool(d, 'ops/tools#tool-note', allowTool(d, 'ops/tools#tool-peek'));
  return { d, allowances };
}

/** A configuration file outside every root. @param {string} name @param {object} body */
function config(name, body) {
  const file = join(work, `${name}.json`);
  writeFileSync(file, JSON.stringify(body));
  return file;
}

/**
 * `base run` through src/cli.mjs, its envelope.
 * @param {string} d @param {string} allowances @param {string[]} args
 * @param {{ cfg?: string | null, env?: NodeJS.ProcessEnv }} [opts]
 */
function run(d, allowances, args, { cfg = null, env = process.env } = {}) {
  const r = runNode(CLI, ['-C', d, '--json', ...(cfg ? ['--config', cfg] : []), 'run', ...args, '--allowances', allowances], { env });
  return JSON.parse(r.stdout);
}

/** Whether the system's program applies its least sandbox here, asked of it directly, not of the module. */
function systemApplies() {
  if (PROGRAM === null) return false;
  const found = resolveProgram(PROGRAM);
  if (found.path === null) return false;
  const words = PROGRAM === 'bwrap' ? ['--die-with-parent', '--ro-bind', '/', '/', '--dev', '/dev'] : ['-p', '(version 1)(allow default)'];
  return spawnSync(found.path, [...words, process.execPath, '-e', ''], { timeout: 30000 }).status === 0;
}

const ON = config('on', { tool_sandbox: true });

await test('the key tool_sandbox: off by default, a boolean, anything else R07 type', () => {
  const plain = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: null });
  assert.equal(plain.config.tool_sandbox, false);
  assert.equal(loadConfig({ configPath: ON, langFlag: null, standDir: work, rootDir: null }).config.tool_sandbox, true);
  const bad = config('bad', { tool_sandbox: 'yes' });
  assert.throws(() => loadConfig({ configPath: bad, langFlag: null, standDir: work, rootDir: null }),
    (/** @type {any} */ err) => err instanceof RefusalError && err.code === 'R07' && err.refusalCause === 'type' && err.argument === `${bad} tool_sandbox`);
});

await test('key off: the script runs as before, environment scrubbed, working folder a copy', async () => {
  const { d, allowances } = await folder('off');
  const r = run(d, allowances, ['ops/tools#tool-peek', `path=${CANARY}`]);
  assert.equal(r.exit, 0, JSON.stringify(r.refusal));
  assert.equal(r.result.output, 'canary-sandbox\n', 'with the key off a script reads what the user can read (Part 1, I.6.4)');
  assert.equal(r.result.environment, 'scrubbed, working folder a copy');
});

await test('key on and the system\'s program missing: R06 no interpreter, argument the program, and the script does not run', async () => {
  const { d, allowances } = await folder('missing');
  // A PATH that holds the interpreter and nothing else.
  const bin = join(work, 'bin-node-only');
  mkdirSync(bin);
  symlinkSync(process.execPath, join(bin, process.platform === 'win32' ? 'node.exe' : 'node'));
  const r = run(d, allowances, ['ops/tools#tool-note', 'word=hi'], { cfg: ON, env: { ...process.env, PATH: bin } });
  assert.deepEqual([r.refusal.code, r.refusal.cause], ['R06', 'no interpreter'], JSON.stringify(r.refusal));
  assert.equal(r.refusal.argument, PROGRAM ?? 'tool_sandbox');
  assert.ok(!existsSync(join(d, 'note.md')), 'the script ran without its sandbox');
});

await test('key on: the homes hidden are the one of HOME and the account\'s own, by real path', () => {
  const hidden = homes();
  assert.ok(hidden.includes(realpathSync.native(homedir())), hidden.join(' '));
  if (existsSync(userInfo().homedir)) assert.ok(hidden.includes(realpathSync.native(userInfo().homedir)), hidden.join(' '));
});

await test('key on: where the system applies its sandbox, a file of the home is refused and the root is written as with the key off; where it cannot, a named refusal', async () => {
  const { d, allowances } = await folder('on');
  const peek = run(d, allowances, ['ops/tools#tool-peek', `path=${CANARY}`], { cfg: ON });
  if (!systemApplies()) {
    // This machine cannot apply the sandbox (another sandbox holds this process, or no unprivileged namespace).
    assert.deepEqual([peek.refusal.code, peek.refusal.cause], ['R06', 'no interpreter'], JSON.stringify(peek.refusal));
    assert.equal(peek.refusal.argument, PROGRAM ?? 'tool_sandbox');
    console.log(`      (${PROGRAM ?? 'no sandbox program'} cannot apply here: the refusal was judged, the canary was not; run node test/cases/run-tool-sandbox.mjs outside any other sandbox, where unprivileged namespaces are allowed, to judge it)`);
    return;
  }
  assert.equal(peek.exit, 1, JSON.stringify(peek.refusal));
  assert.equal(peek.result.code, 3);
  assert.ok(!peek.result.output.includes('canary-sandbox'), 'the script read the canary in the home');
  assert.equal(peek.result.environment, 'sandboxed, working folder a copy');
  const off = await folder('on-off');
  const sandboxed = run(d, allowances, ['ops/tools#tool-note', 'word=hi'], { cfg: ON });
  const plain = run(off.d, off.allowances, ['ops/tools#tool-note', 'word=hi']);
  assert.equal(sandboxed.exit, 0, JSON.stringify(sandboxed.refusal));
  assert.equal(sandboxed.result.output, plain.result.output);
  assert.deepEqual(sandboxed.result.wrote, plain.result.wrote);
  assert.equal(readFileSync(join(d, 'note.md'), 'utf8'), readFileSync(join(off.d, 'note.md'), 'utf8'));
});

finish();
