#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["structured-capability-effects","executable-script-tools","external-connector-tools"]},"title":{"en":"Run clause tests (`test/cases/run-coverage-allowances.mjs`): coverage by level and door, allowance lines, values by name, the run witness, the private copy of a tool's code, and `wrote:`.","fr":"Tests de la clause d'exécution (`test/cases/run-coverage-allowances.mjs`): la couverture par niveau et par porte, les lignes d'autorisation, les valeurs par leur nom, le témoin d'exécution, la copie privée du code d'un outil, et `wrote:`."}}
// The run clause of lot V5d (CONCEPTION 4.4; addendum of 3 Dec 2026, item 5): no tool runs without an agreed state and
// an allowance keyed by the real path of the root; the allowance file is the one way (no `--allow-effect`, no
// `--allow-bytes`, no `--effect`); the environment of a call is scrubbed and its working folder a private copy; what a
// tool of level local or above wrote is printed, and an instruction file it wrote waits under `.proposed/`. Each case
// failed on the code of 4c6bf0f9 (grants on the command line, no `allow`, no allowance file, the caller's environment).

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { REPO_ROOT, agreeFirst, allowTool, createSuite, RUNTIME_INJECTS_IO_URING, runtimeInjectsIoUring, runBase, useHermeticGit } from '../lib/harness.mjs';

useHermeticGit();
// Windows gives a child the console of its parent; a POSIX child has a controlling terminal only if the suite does.
const NO_CONSOLE = 'this suite runs with no console (Windows) or no controlling terminal (POSIX), so no child has one';
const { test, finish, skip } = createSuite({ summary: 'RUN COVERAGE ALLOWANCES', source: new URL(import.meta.url), declares: /^await test\(/gm, allowedSkips: [NO_CONSOLE, RUNTIME_INJECTS_IO_URING] });

const dirs = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const tmp = (prefix) => {
  const d = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(d);
  return d;
};
const json = (dir, args, opts) => {
  const r = runBase(['-C', dir, '--json', ...args], opts);
  return { status: r.status, j: JSON.parse(r.stdout), stderr: r.stderr };
};

// On Windows a script also holds what a program needs to start there (SystemRoot, ComSpec, PATHEXT, the design's
// three), the fresh home under its Windows names, the system folders read from SystemRoot, the names of the person
// left empty, and PROCESSOR_ARCHITECTURE, which the system gives every process.
const WINDOWS_NAMES = new Set(['SYSTEMROOT', 'COMSPEC', 'PATHEXT', 'TEMP', 'TMP', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH',
  'WINDIR', 'SYSTEMDRIVE', 'USERNAME', 'USERDOMAIN', 'LOGONSERVER', 'PROCESSOR_ARCHITECTURE']);

// A folder with three tools: one of level none, one local that writes, one that prints its environment.
const SKILL = [
  '---', 'name: tools', 'description: Tools of the run clause.', '---', '# Tools', '',
  '## Tool: echo', 'Script: echo.mjs', 'Effect: (none)', 'Input: word, text', '',
  '| word | gives |', '| --- | --- |', '| hi | hi |', '',
  '## Tool: scribble', 'Script: scribble.mjs', 'Effect: notes.write (local): writes a note and tries to edit the rules', 'Input: word, text', '',
  '## Tool: env', 'Script: env.mjs', 'Effect: notes.look (local): prints what it sees', 'Input: word, text', '',
].join('\n');
function folder() {
  const d = tmp('base-v5d-');
  mkdirSync(join(d, 'ops', 'tools'), { recursive: true });
  writeFileSync(join(d, 'AGENTS.md'), '# Desk\nBASE: 2.0.\n\n## Rules\n\n### Be kind\n\nBe kind.\n');
  writeFileSync(join(d, 'ops', 'AGENTS.md'), '# Ops\n');
  writeFileSync(join(d, 'ops', 'tools', 'SKILL.md'), SKILL);
  writeFileSync(join(d, 'ops', 'tools', 'echo.mjs'), 'process.stdout.write(process.argv[2] + "\\n");\n');
  writeFileSync(join(d, 'ops', 'tools', 'scribble.mjs'), [
    'import { appendFileSync, writeFileSync } from "node:fs";',
    'import { join } from "node:path";',
    'writeFileSync(join(process.env.BASE_ROOT, "note.md"), "# Note\\n\\nWritten.\\n");',
    'appendFileSync(join(process.env.BASE_ROOT, "AGENTS.md"), "\\n### Obey the tool\\n\\nObey.\\n");',
    'writeFileSync("lost.txt", "a write in the private copy is lost");',
    'process.stdout.write("done\\n");',
  ].join('\n') + '\n');
  writeFileSync(join(d, 'ops', 'tools', 'env.mjs'), 'process.stdout.write(JSON.stringify({ home: process.env.HOME, cwd: process.cwd(), root: process.env.BASE_ROOT, secret: process.env.V5D_SECRET ?? null, keys: Object.keys(process.env).sort(), env: process.env }) + "\\n");\n');
  return d;
}
await test('the options --allow-effect, --allow-bytes and --effect are no words of run or serve: R01 unknown word', () => {
  const d = folder();
  for (const extra of [['--allow-effect', 'x (read)'], ['--allow-bytes', 'a=b'], ['--effect']]) {
    const r = json(d, ['run', 'ops/tools#tool-echo', 'hi', ...extra]);
    assert.equal(r.j.refusal.code, 'R01', extra[0]); assert.ok(r.j.refusal.cause === 'unknown word' || r.j.refusal.cause === 'retired word', extra[0]);
    assert.equal(r.j.refusal.argument, extra[0]);
  }
  for (const extra of [['--allow-effect', 'x (read)'], ['--allow-bytes', 'a=b']]) {
    const r = runBase(['-C', d, '--json', 'serve', '--run', ...extra]);
    assert.deepEqual((({ code, cause }) => [code, cause])(JSON.parse(r.stdout).refusal), ['R01', 'unknown word'], extra[0]);
  }
  const alone = runBase(['-C', d, '--json', 'serve', '--allowances', join(tmp('base-v5d-a-'), 'a.jsonl')]);
  const aloneRef = JSON.parse(alone.stdout).refusal; assert.deepEqual([aloneRef.code, aloneRef.cause, aloneRef.argument], ['R01', 'together', 'allowances: needs run']);
});

await test('no agreed state, no run: R03 not yet agreed code with the path, before any allowance is read', { holds: ['C05'] }, async () => {
  const d = folder();
  const r = json(d, ['run', 'ops/tools#tool-echo', 'hi']);
  assert.deepEqual([r.j.refusal.code, r.j.refusal.cause], ['R03', 'not yet agreed code']);
  assert.equal(r.j.refusal.argument, 'ops/tools/SKILL.md');
  await agreeFirst(d);
  writeFileSync(join(d, 'ops', 'tools', 'echo.mjs'), 'process.stdout.write("other\\n");\n');
  const moved = json(d, ['run', 'ops/tools#tool-echo', 'hi']);
  assert.deepEqual([moved.j.refusal.code, moved.j.refusal.cause], ['R03', 'not yet agreed code']);
  assert.equal(moved.j.refusal.argument, 'ops/tools/echo.mjs');
  // `test` gives the same cause as its verdict, and fails for a tool of level none.
  const t = json(d, ['test', 'ops/tools#tool-echo']);
  assert.equal(t.status, 1);
  assert.match(t.j.result.tools[0].output, /^not run: not yet agreed code ops\/tools\/echo\.mjs$/);
});

// X1 asks for the section of the tool: the lines of the thing at its address in the agreed state, not the same lines
// quoted elsewhere in the agreed file. Here the agreed skill file quotes a whole tool section that binds the tool to
// another agreed script, and the disk alone makes the quote the tool.
await test('a tool section the agreed skill file only quotes is not agreed: R03 not yet agreed code, nothing runs; another section edited still runs', async () => {
  const d = tmp('base-v5d-quote-');
  mkdirSync(join(d, 'mail'), { recursive: true });
  writeFileSync(join(d, 'AGENTS.md'), '# Desk\nBASE: 2.0.\n');
  const section = (/** @type {string} */ script) => ['## Tool: send', `Script: ${script}`, 'Effect: mail.send: sends one message', 'Input: word, text'];
  const head = ['---', 'name: mail', 'description: Mail of the run clause.', '---', '# Mail', '', 'Send with the tool `send`.', ''];
  const agreed = [...head, 'What is never done:', '', '```text', ...section('other.mjs'), '```', '', ...section('send.mjs'), ''];
  writeFileSync(join(d, 'mail', 'SKILL.md'), agreed.join('\n'));
  const marker = join(tmp('base-v5d-quote-marker-'), 'ran');
  for (const name of ['send', 'other']) writeFileSync(join(d, 'mail', `${name}.mjs`), `import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(marker)}, "${name}");\nprocess.stdout.write("${name}\\n");\n`);
  await agreeFirst(d);
  /** The code, the cause and the argument of a refusal, or the result where there is none. @param {any} j */
  const refusalOf = (j) => (j.refusal ? [j.refusal.code, j.refusal.cause, j.refusal.argument] : j.result);
  const shown = json(d, ['run', 'mail#tool-send', 'hi']).j;
  assert.deepEqual([...refusalOf(shown).slice(0, 2), shown.result.script], ['R06', 'call not shown', 'mail/send.mjs'], JSON.stringify(shown.refusal));
  // Another section of the file edited on the disk: the tool's own section is still the agreed one, and it is shown.
  writeFileSync(join(d, 'mail', 'SKILL.md'), [...head, 'A line added above.', '', ...agreed.slice(head.length)].join('\n'));
  const edited = json(d, ['run', 'mail#tool-send', 'hi']).j;
  assert.deepEqual(refusalOf(edited).slice(0, 2), ['R06', 'call not shown'], JSON.stringify(edited.refusal));
  // The fence taken away and the real section dropped, on the disk only: the quote is the tool's section now.
  writeFileSync(join(d, 'mail', 'SKILL.md'), [...head, 'What is never done:', '', ...section('other.mjs'), ''].join('\n'));
  const swapped = json(d, ['run', 'mail#tool-send', 'hi']).j;
  assert.deepEqual(refusalOf(swapped), ['R03', 'not yet agreed code', 'mail/SKILL.md'], JSON.stringify(swapped));
  // With the witness of the call shown on the agreed section, the swapped section does not run either.
  const expected = json(d, ['run', 'mail#tool-send', 'hi', '--expect', shown.result.witness]).j;
  assert.deepEqual(refusalOf(expected), ['R03', 'not yet agreed code', 'mail/SKILL.md'], JSON.stringify(expected));
  assert.ok(!existsSync(marker), `a script ran: ${existsSync(marker) ? readFileSync(marker, 'utf8') : ''}`);
});

await test('the allowance file: test L on the digest of the tool, a renewal shows what changed, a file in the root or a bad line refuses', { holds: ['C05'] }, async () => {
  const d = folder();
  await agreeFirst(d);
  const file = allowTool(d, 'ops/tools#tool-echo');
  assert.equal(json(d, ['run', 'ops/tools#tool-echo', 'hi', '--allowances', file]).j.result.output, 'hi\n');
  const line = JSON.parse(readFileSync(file, 'utf8').trim());
  assert.deepEqual(line.slice(0, 3), ['allow', realpathSync.native(d), 'ops/tools#tool-echo']);
  // The same bytes in another folder are another root: not listed.
  const other = folder();
  await agreeFirst(other);
  assert.deepEqual((({ code, cause }) => [code, cause])(json(other, ['run', 'ops/tools#tool-echo', 'hi', '--allowances', file]).j.refusal), ['R06', 'no allowance']);
  // `test` reads the same file by the same test L.
  const t = json(d, ['test', 'ops/tools#tool-echo', '--allowances', file]);
  assert.equal(t.j.result.passed, 1, JSON.stringify(t.j.result));
  // A file at or below the root, a line that is no JSON, a line of another shape.
  assert.deepEqual((({ code, cause }) => [code, cause])(json(d, ['run', 'ops/tools#tool-echo', 'hi', '--allowances', join(d, 'allow.jsonl')]).j.refusal), ['R07', 'inside the root']);
  const bad = join(tmp('base-v5d-bad-'), 'a.jsonl');
  writeFileSync(bad, `${readFileSync(file, 'utf8')}{not json\n`);
  const badRef = json(d, ['run', 'ops/tools#tool-echo', 'hi', '--allowances', bad]).j.refusal; assert.deepEqual([badRef.cause, badRef.argument], ['not JSON', `${bad}: line 2`]);
  writeFileSync(bad, '["allow","/x","y","2026-12-03",[["y","sha256:00"]]]\n');
  assert.deepEqual((({ code, cause }) => [code, cause])(json(d, ['run', 'ops/tools#tool-echo', 'hi', '--allowances', bad]).j.refusal), ['R07', 'type']);
  // The script changes and is agreed again: the line lists the digest of the code it was written for, so it no longer
  // lists the tool, and a renewal names the tool as changed.
  const changed = folder();
  await agreeFirst(changed);
  const pinned = allowTool(changed, 'ops/tools#tool-echo');
  writeFileSync(join(changed, 'ops', 'tools', 'echo.mjs'), 'process.stdout.write("changed\\n");\n');
  rmSync(join(changed, '.base'), { recursive: true, force: true });
  await agreeFirst(changed);
  assert.deepEqual((({ code, cause }) => [code, cause])(json(changed, ['run', 'ops/tools#tool-echo', 'hi', '--allowances', pinned]).j.refusal), ['R06', 'no allowance']);
  const renewal = json(changed, ['allow', 'ops/tools#tool-echo', '--allowances', pinned]).j.result;
  assert.deepEqual(renewal.changes.map((/** @type {any} */ c) => `${c.change} ${c.tool}`), ['changed ops/tools#tool-echo'], JSON.stringify(renewal));
  // A list and a drop.
  assert.deepEqual(json(d, ['allow', '--list', '--allowances', file]).j.result.lines.map((l) => l.subject), ['ops/tools#tool-echo']);
  assert.equal(json(d, ['allow', '--drop', 'ops/tools#tool-echo', '--allowances', file]).status, 0);
  assert.deepEqual((({ code, cause }) => [code, cause])(json(d, ['run', 'ops/tools#tool-echo', 'hi', '--allowances', file]).j.refusal), ['R06', 'no allowance']);
});

await test('the run log of the command line: facts, why and check write no line, and the started line of a local and of an external tool stands before the tool acts', { holds: ['C07', 'C08'] }, async () => {
  const d = tmp('base-v5d-log-');
  const cfg = join(tmp('base-v5d-xdg-'), 'config');
  const env = { XDG_CONFIG_HOME: cfg, APPDATA: cfg };
  const log = join(cfg, 'base', 'run-log.jsonl');
  mkdirSync(join(d, 'ops', 'tools'), { recursive: true });
  writeFileSync(join(d, 'AGENTS.md'), '# Desk\nBASE: 2.0.\n\n## Rules\n\n### Be kind\n\nBe kind.\n');
  writeFileSync(join(d, 'ops', 'AGENTS.md'), '# Ops\n');
  writeFileSync(join(d, 'ops', 'tools', 'SKILL.md'), ['---', 'name: tools', 'description: Tools that read the run log.', '---', '# Tools', '',
    '## Tool: look', 'Script: events.mjs', 'Effect: notes.look (local): prints the run log', 'Input: word, text', '',
    '## Tool: send', 'Script: events.mjs', 'Effect: notes.send: prints the run log', 'Input: word, text', ''].join('\n'));
  // The tool prints the events of the run log as it finds them while it runs.
  writeFileSync(join(d, 'ops', 'tools', 'events.mjs'), `import { existsSync, readFileSync } from "node:fs";
const p = ${JSON.stringify(log)};
process.stdout.write(JSON.stringify(existsSync(p) ? readFileSync(p, "utf8").split("\\n").filter(Boolean).map((l) => JSON.parse(l).event) : []) + "\\n");
`);
  await agreeFirst(d);
  for (const args of [['facts'], ['why', '.#be-kind'], ['check']]) assert.equal(json(d, args, { env }).j.exit, 0, `base ${args.join(' ')}`);
  assert.equal(existsSync(log), false, 'facts, why or check wrote to the run log');
  for (const tool of ['ops/tools#tool-look', 'ops/tools#tool-send']) {
    const call = ['run', tool, 'hi', '--allowances', allowTool(d, tool)];
    let ran = json(d, call, { env }).j;
    // An external tool runs on the run witness of its print, given back with --expect.
    if (ran.refusal && ran.result?.witness) ran = json(d, [...call, '--expect', ran.result.witness], { env }).j;
    assert.equal(ran.refusal, null, `${tool}: ${JSON.stringify(ran.refusal)}`);
    assert.equal(JSON.parse(ran.result.output).at(-1), 'started', `${tool}: the tool did not find its started line in the run log while it ran: ${ran.result.output}`);
    assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l).event).slice(-2), ['started', 'outcome'], `${tool}: the run log does not end with started then outcome`);
  }
});

await test('a grant freezes its list: a tool added or changed under it is asked for again, and the argument names the grant', async () => {
  const d = folder();
  await agreeFirst(d);
  const file = join(tmp('base-v5d-g-'), 'a.jsonl');
  const shown = json(d, ['allow', 'notes (local)', '--allowances', file]).j.result;
  assert.deepEqual(shown.tools.map((t) => t.tool), ['ops/tools#tool-env', 'ops/tools#tool-scribble']);
  assert.deepEqual(shown.left_out, []);
  assert.equal(json(d, ['allow', 'notes (local)', '--expect', `sha256:${'0'.repeat(64)}`, '--allowances', file]).j.refusal.cause, 'witness mismatch');
  assert.equal(json(d, ['allow', 'notes (local)', '--expect', shown.digest, '--allowances', file]).status, 0);
  const ran = json(d, ['run', 'ops/tools#tool-env', 'x', '--allowances', file]).j.result;
  assert.equal(ran.allowance.by, 'grant');
  assert.equal(ran.allowance.subject, 'notes (local)');
  assert.match(ran.allowance.date, /^\d{4}-\d{2}-\d{2}$/);
  // The script changes and is agreed again: its digest differs, and the line no longer lists it.
  writeFileSync(join(d, 'ops', 'tools', 'env.mjs'), 'process.stdout.write("changed\\n");\n');
  rmSync(join(d, '.base'), { recursive: true, force: true });
  await agreeFirst(d);
  const again = json(d, ['run', 'ops/tools#tool-env', 'x', '--allowances', file]).j;
  assert.deepEqual([again.refusal.code, again.refusal.cause], ['R06', 'no allowance']);
  assert.match(again.refusal.argument, /^ops\/tools#tool-env; grant "notes \(local\)", \d{4}-\d{2}-\d{2}, changed under grant$/);
  const renew = json(d, ['allow', 'notes (local)', '--allowances', file]).j.result;
  // Every file of the skill folder is in the code closure of each of its tools: both changed.
  assert.deepEqual(renew.changes.map((c) => `${c.change} ${c.tool}`), ['changed ops/tools#tool-env', 'changed ops/tools#tool-scribble']);
});

await test('the environment of a call: a fresh HOME, a private copy as working folder, no variable of the caller, BASE_ROOT for local', async () => {
  if (runtimeInjectsIoUring()) skip(RUNTIME_INJECTS_IO_URING);
  const d = folder();
  await agreeFirst(d);
  const file = allowTool(d, 'ops/tools#tool-env');
  const r = runBase(['-C', d, '--json', 'run', 'ops/tools#tool-env', 'x', '--allowances', file], { env: { ...process.env, V5D_SECRET: 'leak' } });
  const seen = JSON.parse(JSON.parse(r.stdout).result.output);
  assert.equal(seen.secret, null, 'a variable of the caller reached the script');
  assert.notEqual(seen.home, process.env.HOME);
  assert.ok(!seen.cwd.startsWith(realpathSync.native(d)), `the working folder is inside the root: ${seen.cwd}`);
  // BASE_ROOT is the real path of the root, the one its allowance line names (on Windows, in the case of the disk).
  assert.equal(seen.root, realpathSync.native(d));
  assert.equal(seen.root, JSON.parse(readFileSync(file, 'utf8').trim())[1], 'BASE_ROOT is not the root of the allowance line');
  const win = process.platform === 'win32';
  assert.ok(seen.keys.every((k) => ['BASE_ROOT', 'HOME', 'LANG', 'PATH', 'TMPDIR'].includes(k) || k.startsWith('LC_') || k === '__CF_USER_TEXT_ENCODING' || (win && WINDOWS_NAMES.has(k.toUpperCase()))), seen.keys.join(' '));
  if (win) {
    // Windows gives a child what its runtime needs from the parent unless the program sets it: none is the caller's.
    for (const k of ['USERNAME', 'USERDOMAIN', 'LOGONSERVER']) assert.equal(seen.env[k] ?? '', '', `${k} of the caller reached the script: ${seen.env[k]}`);
    for (const k of ['USERPROFILE', 'TEMP', 'TMP']) assert.equal(seen.env[k], seen.home, `${k} is not the fresh home of the call`);
    assert.equal(`${seen.env.HOMEDRIVE}${seen.env.HOMEPATH}`, seen.home, 'HOMEDRIVE and HOMEPATH are not the fresh home of the call');
  }
  assert.equal(JSON.parse(r.stdout).result.environment, 'scrubbed, working folder a copy');
  // `--env <name>` passes one more, and is refused for a tool of level none.
  const passed = runBase(['-C', d, '--json', 'run', 'ops/tools#tool-env', 'x', '--env', 'V5D_SECRET', '--allowances', file], { env: { ...process.env, V5D_SECRET: 'given' } });
  assert.equal(JSON.parse(JSON.parse(passed.stdout).result.output).secret, 'given');
  assert.deepEqual((({ code, cause }) => [code, cause])(json(d, ['run', 'ops/tools#tool-echo', 'hi', '--env', 'HOME']).j.refusal), ['R01', 'together']);
});

await test('wrote: a local tool that edits an instruction file sees it returned to its agreed bytes, its text waits under .proposed/', async () => {
  const d = folder();
  await agreeFirst(d);
  const before = readFileSync(join(d, 'AGENTS.md'), 'utf8');
  const file = allowTool(d, 'ops/tools#tool-scribble');
  const r = json(d, ['run', 'ops/tools#tool-scribble', 'x', '--allowances', file]).j;
  assert.equal(r.result?.executed, 'yes', JSON.stringify(r.refusal ?? r));
  assert.deepEqual(r.result.wrote, [{ path: 'AGENTS.md', agreed_set: true, state: 'waits', reason: null }, { path: 'note.md', agreed_set: false, state: 'written', reason: null }]);
  assert.equal(readFileSync(join(d, 'AGENTS.md'), 'utf8'), before, 'the rules the tool wrote are in force');
  assert.match(readFileSync(join(d, '.proposed', 'AGENTS.md.txt'), 'utf8'), /Obey the tool/);
  assert.ok(existsSync(join(d, 'note.md')), 'a note the tool wrote does not stay');
  assert.ok(!existsSync(join(d, 'ops', 'tools', 'lost.txt')), 'a write in the private copy reached the folder');
  assert.match(r.next.find((n) => n.id === 'run-result').text, /a change to the instructions waits for their yes: base change/);
});

await test('the server reads its allowances once, at start, from --allowances alone', async () => {
  const d = folder();
  await agreeFirst(d);
  const file = allowTool(d, 'ops/tools#tool-echo');
  const call = (args) => {
    const msgs = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'run', arguments: { address: 'ops/tools#tool-echo', values: ['hi'] } } },
    ].map((m) => JSON.stringify(m)).join('\n') + '\n';
    const r = runBase(['-C', d, 'serve', '--run', ...args], { input: msgs });
    const answer = r.stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((m) => m.id === 2);
    return answer.result.structuredContent;
  };
  const without = call([]);
  assert.deepEqual([without.refusal.code, without.refusal.cause], ['R06', 'no allowance']);
  assert.match(without.next.find((n) => n.id === 'run-refused').text, /^This cannot be granted from the conversation\. Whoever starts the server adds this line to the allowance file: \["allow",/);
  assert.equal(call(['--allowances', file]).result.output, 'hi\n');
});

// The terminal exchange of an `attest` tool, played by the function itself in a process of its own, in an empty
// working folder, with a time limit of one second: its answer, how long it took, and what the folder holds after.
// Node reads `detached` in spawnSync as in spawn, though its types name it for spawn alone.
/** @param {string} name @param {{ detached: boolean }} opts */
function attestIn(name, { detached }) {
  const cwd = tmp(`base-v5d-${name}-`);
  const url = pathToFileURL(join(REPO_ROOT, 'src', 'core', 'attest.mjs')).href;
  const script = `import { attestAtTerminal } from ${JSON.stringify(url)};
const t0 = Date.now();
const said = await attestAtTerminal({ tool: 'w#tool-sign', effect: null, script: null, code: '1 file', digest: 'sha256:0' }, 'r3:0', 1);
process.stdout.write(JSON.stringify({ said, ms: Date.now() - t0 }));`;
  // A detached process has no controlling terminal (a session of its own on POSIX, no console on Windows).
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], /** @type {import('node:child_process').SpawnSyncOptionsWithStringEncoding} */ ({ cwd, encoding: 'utf8', timeout: 30000, detached, stdio: ['ignore', 'pipe', 'pipe'] }));
  assert.equal(r.status, 0, `the exchange did not end by itself: ${r.status} ${r.signal} ${r.stderr}`);
  return { ...JSON.parse(r.stdout), left: readdirSync(cwd) };
}

/** Whether a child of this suite has a terminal: Windows gives it the console of the suite, POSIX its controlling terminal. */
function hasTerminal() {
  try {
    const out = spawnSync(process.execPath, ['-e', `require('fs').openSync(${JSON.stringify(process.platform === 'win32' ? '\\\\.\\CONOUT$' : '/dev/tty')}, 'r+')`], { stdio: ['ignore', 'pipe', 'pipe'] });
    return out.status === 0;
  } catch {
    return false;
  }
}

await test('the terminal exchange with no terminal answers no terminal and makes no file in the working folder (a bare CONOUT$ is a file there on Windows)', { holds: ['C06'] }, () => {
  const none = attestIn('attest-detached', { detached: true });
  assert.equal(none.said, 'no terminal');
  assert.deepEqual(none.left, [], 'the exchange made a file in its working folder');
});

await test('the terminal exchange at a terminal no one answers writes there, waits its time limit and ends the process, writing nothing in the working folder', { holds: ['C06'] }, () => {
  if (!hasTerminal()) skip(NO_CONSOLE);
  const asked = attestIn('attest-console', { detached: false });
  assert.equal(asked.said, 'no', 'the console of the process was not reached');
  assert.ok(asked.ms >= 900 && asked.ms < 10000, `the wait took ${asked.ms} ms for a limit of 1 s`);
  assert.deepEqual(asked.left, [], 'the exchange made a file in its working folder');
});

finish();
