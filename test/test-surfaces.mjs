#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli","mcp-stdio","mcp-http"],"mechanism":["preview-then-write-edits","idempotent-witness-2pc-writes","deterministic-delivery-walk","structured-capability-effects","local-mcp-multi-root-server"]},"title":{"en":"Surfaces suite (`test/test-surfaces.mjs`): hints, refusals, row answers, grants, messages, specification and data in agreement.","fr":"Suite des surfaces (`test/test-surfaces.mjs`): indices, refus, réponses de ligne, autorisations, messages, accord spécification et données."}}
// What the program prints to whoever calls it: hints, refusals with their arguments, the row that answers,
// the grant and the witness of `run`, the tables of messages, and the agreement of specification and data.
// One case per output that the program specification describes, each with the case where it must stay silent or
// fail loudly; and the grammar of Annex A of specs/format.md, read as ABNF from suite/annex-a.abnf.
//
// Runs against dist/base.mjs, like the other suites. BASE_TEST_BIN names another entry (src/cli.mjs) for work
// on the sources.

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync, closeSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { constants as osConstants, tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PassThrough } from 'node:stream';
import { gunzipSync } from 'node:zlib';

import { defaultInterpreters } from '../src/core/config.mjs';
import { canonicalGrant, effectOfValue, grantCoversEffect, parseGrant } from '../src/core/effect.mjs';
import { fillMessage, messagePlaces } from '../src/core/messages.mjs';
import { resolveProgram } from '../src/core/programs.mjs';
import { opRuns } from '../src/core/run-store.mjs';
import { keepRun, openStore, writeBlob } from '../scripts/bench/run-store.mjs';
import { PERMISSION_BITS_IGNORED, agreeFirst, allowTool, createSuite, freePort, git, permissionBitsBind, useHermeticGit, withoutNext } from './lib/harness.mjs';
import { formProblem } from './lib/part1.mjs';

const ref2 = (/** @type {any} */ r) => (r ? [r.code, r.cause] : undefined);
const refObj = (code, cause, message, argument) => ({ code, cause, message, argument });
import { loadState } from '../src/core/sources.mjs';
import { validateFindingAnswer } from '../src/ops/test/answers.mjs';
import { namesSomething, validateConversationAnswer, validateVerifierAnswer } from '../scripts/bench/answers.mjs';
import { runToolExamples } from '../src/ops/test/examples.mjs';
import { runWithConcurrency } from '../src/core/concurrency.mjs';
import { callEnv } from '../src/core/tool-script.mjs';
import { computeSandboxDiskDiff, createCowSandbox } from '../scripts/bench/sandbox.mjs';
import { parseScenarios } from '../scripts/bench/scenarios.mjs';
import { serveJsonRpcLines } from '../src/server/stdio.mjs';
import { argumentsOf, buildToolSchemas, CORE_TOOL_ORDER } from '../src/server/tools.mjs';
import { folderLine } from '../src/server/instructions.mjs';
import { FOLDER_TOOL_PREFIX } from '../src/server/tools.mjs';
import { COMMAND_TABLE, OPERATION_TABLE, SERVER_TOOLS } from '../src/ops/table.mjs';
import { readOperationCall, runMain } from '../src/cli.mjs';
import { formatBaseCommand as formatStudioCommand } from '../ui/studio/src/cli-command.js';
import { GUIDE_PAGES } from '../scripts/guide-change.mjs';
import { WITNESS_DIGITS, witnessForm } from '../src/core/witness.mjs';
import { shellWord } from '../scripts/lib/shell.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const BUILD = resolve(HERE, '..');
const BASE_BIN = process.env.BASE_TEST_BIN ? resolve(process.env.BASE_TEST_BIN) : join(BUILD, 'dist', 'base.mjs');
// The bench outside the program (program §2.15): `test` with the six options that are not the program's.
const BENCH = join(BUILD, 'scripts', 'bench.mjs');

// The cases this file declares, one `  await test(` each. A case that never runs (an early exit, a condition) fails
// the suite: its summary says how many ran of how many are declared, and test/test-all.mjs holds it to that. A case
// that makes a file unreadable is skipped where the permission bits do not bind this process.
// A stand-in for git that records each call is a shell script, which Windows does not start as a program.
const STAND_IN_IS_A_SCRIPT = 'the stand-in for git is a shell script, and Windows starts only a program file as git';
const { test, finish, skip } = createSuite({ summary: 'SURFACES SUMMARY', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm, allowedSkips: [PERMISSION_BITS_IGNORED, STAND_IN_IS_A_SCRIPT] });

// Every git this suite and the program it runs start reads no configuration of the machine (signing, hooks, a
// default branch), as under test/test-all.mjs.
useHermeticGit();

// One call of the program, to its end. A call that does not end within a minute is killed, and fails its case with
// the arguments it was given.
const RUN_MS = 60000;
function bounded(r, args) {
  if (r.error && r.error.code === 'ETIMEDOUT') throw new Error(`base ${args.join(' ')} did not end within ${RUN_MS / 1000} s`);
  if (r.error) throw new Error(`base ${args.join(' ')} could not be started: ${r.error.message}`);
  return r;
}

// `noTerminal` starts the program detached, with no controlling terminal (POSIX) and no console (Windows): a case
// that says "with no terminal" holds then whatever the terminal of the suite, and never asks a person at it.
/**
 * @param {string[]} args
 * @param {{ cwd?: string, input?: string | Buffer, env?: Record<string, any>, bin?: string, noTerminal?: boolean }} [opts]
 */
function run(args, { cwd = BUILD, input = undefined, env = {}, bin = BASE_BIN, noTerminal = false } = {}) {
  const r = bounded(spawnSync(process.execPath, [bin, ...args], /** @type {import('node:child_process').SpawnSyncOptionsWithStringEncoding} */ ({
    cwd,
    input,
    detached: noTerminal,
    encoding: 'utf8',
    env: { ...process.env, BASE_CONFIG: '', ...env },
    maxBuffer: 64 * 1024 * 1024,
    timeout: RUN_MS,
    killSignal: 'SIGKILL',
  })), args);
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

/** @param {string[]} args @param {any} [opts] */
function runJ(args, opts = {}) {
  const r = run(['--json', ...args], opts);
  let json;
  try {
    json = JSON.parse(r.stdout);
  } catch {
    throw new Error(`expected JSON on standard output (exit ${r.status}): ${r.stdout.slice(0, 300)} ${r.stderr.slice(0, 300)}`);
  }
  return { ...r, json };
}

// The write of 2.0 (Part 1, I.5.8): `change --edits <file|->` prints the proposal and its witness, and
// `keep <witness> --edits <the same>` writes it.
const proposeJ = (/** @type {string} */ dir, /** @type {string} */ edits, /** @type {any} */ opts = {}) => runJ(['-C', dir, 'change', '--edits', edits], opts);
const keepJ = (/** @type {string} */ dir, /** @type {string} */ witness, /** @type {string} */ edits, /** @type {any} */ opts = {}) => runJ(['-C', dir, 'keep', witness, '--edits', edits], opts);

const sha = (buf) => 'sha256:' + createHash('sha256').update(buf).digest('hex');

// Every folder and file under `dir`, in the order of the names, each file with the digest of its bytes.
/** @param {string} dir @returns {string[]} */
function treeOf(dir) {
  /** @type {string[]} */
  const out = [];
  const walk = (/** @type {string} */ abs, /** @type {string} */ rel) => {
    for (const name of readdirSync(abs).sort()) {
      const path = rel === '' ? name : `${rel}/${name}`;
      if (lstatSync(join(abs, name)).isDirectory()) {
        out.push(`${path}/`);
        walk(join(abs, name), path);
      } else out.push(`${path} ${sha(readFileSync(join(abs, name)))}`);
    }
  };
  walk(dir, '');
  return out;
}
const ZERO = '0'.repeat(64);
// A witness of the form of `keep` (Part 1, I.5.8) that no print gave, and the pattern of any witness of a print.
const ZERO_WITNESS = `v3:${'0'.repeat(WITNESS_DIGITS)}`;
const NO_WITNESS = new RegExp(`v3:[0-9a-f]{${WITNESS_DIGITS}}`);

/**
 * The stages of a command line as a POSIX shell splits it, each a list of words, for the forms Studio writes: plain
 * characters, text between single quotes, a character after a backslash, and `|` between two stages. A character a
 * shell would read as more than itself (`$`, a glob, a comment) is refused where it stands unquoted.
 * @param {string} line
 * @returns {string[][]}
 */
function shellWords(line) {
  /** @type {string[][]} */
  const stages = [[]];
  /** @type {string | null} */
  let word = null;
  const add = (/** @type {string} */ text) => {
    word = (word ?? '') + text;
  };
  let seen = 0;
  for (const m of line.matchAll(/'([^']*)'|\\(.)| |(\|)|([^'\\ |]+)|(')/gs)) {
    assert.equal(m.index, seen, `${JSON.stringify(line.slice(seen))} cannot be read in ${line}`);
    seen += m[0].length;
    const [, quoted, escaped, pipe, plain, unclosed] = m;
    assert.equal(unclosed, undefined, `an unclosed quote in ${line}`);
    if (quoted !== undefined) add(quoted);
    else if (escaped !== undefined) add(escaped);
    else if (plain !== undefined) {
      assert.ok(!/["$`*?[\]{}()<>;&!~\n]/.test(plain) && !(word === null && plain.startsWith('#')), `${plain} unquoted in ${line}`);
      add(plain);
    } else {
      if (word !== null) stages[stages.length - 1].push(word);
      word = null;
      if (pipe !== undefined) stages.push([]);
    }
  }
  assert.equal(seen, line.length, `the end of ${line} cannot be read`);
  if (word !== null) stages[stages.length - 1].push(word);
  return stages;
}

/** A text without the line feeds at its end. @param {string} text */
function withoutEndingNewlines(text) {
  let end = text.length;
  while (end > 0 && text[end - 1] === '\n') end--;
  return text.slice(0, end);
}

/**
 * The word a case gives an option of the table, and the value the command line reads from it.
 * @param {import('../src/ops/table.mjs').Option} o
 * @returns {{ word: string | null, read: unknown }}
 */
function sampleOption(o) {
  if (o.kind === 'flag') return { word: null, read: true };
  if (o.whole) return { word: '7', read: 7 };
  if (o.reference) return { word: 'rev:HEAD', read: 'rev:HEAD' };
  return { word: `v-${o.name}`, read: o.kind === 'repeat' ? [`v-${o.name}`] : `v-${o.name}` };
}

// Values a shell would read as more than themselves: quotes, white space, `#`, `-`, `$`, globs, a line break.
const ODD_VALUES = ["it's", 'two words', '#start', '-2', '--', '$HOME', 'a*b', '`x`', 'back\\slash', 'dq"q', 'é ü', 'line\nbreak'];

/**
 * Every property of a tool filled with values a shell would otherwise read.
 * @param {Record<string, any>} schema
 * @returns {Record<string, any>}
 */
function oddArguments(schema) {
  /** @type {Record<string, any>} */
  const args = {};
  for (const [name, spec] of Object.entries(schema.properties)) {
    if (spec.type === 'boolean') args[name] = true;
    else if (spec.type === 'integer') args[name] = 3;
    else if (spec.type === 'array' || spec.oneOf) args[name] = ODD_VALUES.slice();
    else if (name === 'state' || name === 'from' || name === 'to') args[name] = 'dir:a b';
    else args[name] = ODD_VALUES[name.length % ODD_VALUES.length];
  }
  return args;
}

/**
 * The call the command line reads from the command Studio prints for a tool: its arguments, the state named, and the
 * text given on standard input; null when Studio prints no command.
 * @param {string} toolName
 * @param {Record<string, any>} args
 */
function readStudioCommand(toolName, args) {
  const command = formatStudioCommand(toolName, args);
  if (command === null) return null;
  const stages = shellWords(command);
  const words = stages[stages.length - 1];
  assert.equal(words[0], 'base', command);
  let stdin = null;
  if (stages.length === 2) {
    assert.deepEqual(stages[0].slice(0, 2), ['printf', '%s\\n'], command);
    stdin = stages[0][2] + '\n';
  }
  return { command, stdin, ...readOperationCall(words.slice(1)) };
}

/**
 * The arguments the command line must read for a call of a tool: those the server makes of it, a single address as
 * a string, and `-` for the text of a change, which the command gives on standard input.
 * @param {string} toolName
 * @param {Record<string, any>} args
 */
function expectedArguments(toolName, args) {
  const tool = SERVER_TOOLS.find((t) => t.name === toolName);
  const op = OPERATION_TABLE.find((o) => o.name === tool?.operation);
  assert.ok(op, `${toolName} is a tool of an operation`);
  const want = argumentsOf(toolName, args);
  let stdin = null;
  for (const p of op.positionals) {
    if (p.oneOrMany && Array.isArray(want[p.name]) && want[p.name].length === 1) want[p.name] = want[p.name][0];
    if (p.file && want[p.name] !== null) {
      stdin = withoutEndingNewlines(want[p.name]) + '\n';
      want[p.name] = '-';
    }
  }
  return { op, want, stdin };
}

const workRoot = mkdtempSync(join(tmpdir(), 'base20-surfaces-'));

/** A folder of the suite, by the id of its vector: the hut is `text:3` [format 3.7, A second worked example]. */
function suiteFolder(id, name) {
  const dir = join(workRoot, name);
  const lines = gunzipSync(readFileSync(join(BUILD, 'suite', 'vectors.jsonl.gz'))).toString('utf8').split('\n');
  for (const line of lines) {
    if (!line.includes(`"${id}"`)) continue;
    const v = JSON.parse(line);
    if (v.id !== id) continue;
    for (const [p, b64] of Object.entries(v.files)) {
      mkdirSync(dirname(join(dir, p)), { recursive: true });
      writeFileSync(join(dir, p), Buffer.from(b64, 'base64'));
    }
    return dir;
  }
  throw new Error(`the suite holds no vector ${id}`);
}

/** A folder with a table that has an `else` row, three tools with an effect, numbers written in groups. */
function shopFolder(name) {
  const dir = join(workRoot, name);
  mkdirSync(join(dir, 'dispatch'), { recursive: true });
  writeFileSync(
    join(dir, 'AGENTS.md'),
    [
      '# Shop',
      'BASE: 2.0.',
      '',
      'A shop that quotes and sends.',
      '',
      '## Rules',
      '',
      '### Always look up VAT from the table',
      '',
      'Look up the row in [VAT rates](vat.md#vat-rates), and read [Discounts](policy.md#discounts).',
      '',
      '## Ways of working',
      '',
      '### Prepare a quote',
      "Use when: an order is above 5'000 francs or 12 000 units.",
      '',
      '1. Look up the rate in [VAT rates](vat.md#vat-rates).',
      '2. Send with [send-quote](dispatch/SKILL.md#tool-send-quote), note it with [log-note](dispatch/SKILL.md#tool-log-note), and close with [sign-off](dispatch/SKILL.md#tool-sign-off).',
      '',
    ].join('\n')
  );
  writeFileSync(
    join(dir, 'vat.md'),
    [
      '# VAT',
      '',
      '## VAT rates',
      'Table: Category',
      'Decides: Rate',
      '',
      '| Category | Rate |',
      '| --- | --- |',
      '| standard | 8.1% |',
      '| reduced | 2.6% |',
      '| else | ask accounting |',
      '',
    ].join('\n')
  );
  writeFileSync(join(dir, 'policy.md'), ['# Policy', '', '## Discounts', '', 'No discount above 10 000 francs without a signature.', ''].join('\n'));
  writeFileSync(
    join(dir, 'dispatch', 'SKILL.md'),
    [
      '---',
      'name: dispatch',
      'description: Send an approved quote.',
      '---',
      '# Dispatch',
      '',
      'Use these tools once the quote is approved.',
      '',
      '## Tool: send-quote',
      'Script: tool.mjs',
      'Effect: mail.send: queues the quote email',
      'Input: recipient, text',
      'Input: quote_id, text',
      '',
      '| recipient | quote_id | gives |',
      '| --- | --- | --- |',
      '| a@b.ch | Q1 | a@b.ch Q1 |',
      '',
      '## Tool: log-note',
      'Script: tool.mjs',
      'Effect: notes.log (local, idempotent): appends a note to the local log',
      'Input: note, text',
      '',
      '## Tool: sign-off',
      'Script: tool.mjs',
      'Effect: legal.sign (attest): signs the quote in the name of the shop',
      'Input: quote_id, text',
      '',
    ].join('\n')
  );
  writeFileSync(join(dir, 'dispatch', 'tool.mjs'), 'process.stdout.write(process.argv.slice(2).join(" ") + "\\n");\n');
  const c = run(['-C', dir, 'check']);
  assert.equal(c.status, 0, `the shop fixture must be valid:\n${c.stdout}${c.stderr}`);
  return dir;
}

function writeChange(name, lines) {
  const p = join(workRoot, name);
  writeFileSync(p, lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n');
  return p;
}

// Every server a case starts stays in this set until it has exited. A server still running when the suite ends fails
// the suite, and none outlives this process: on its exit, or on a signal that stops it, each one left is killed.
const servers = new Set();

// On Windows no process can send another a signal that its handler sees (a kill ends it at once): the HTTP server is
// started there with an IPC channel, whose closing is its end (program §4.5, The end).
const WINDOWS = process.platform === 'win32';

function startServer(args, stdin, { ipc = false } = {}) {
  const stdio = ipc ? [stdin, 'pipe', 'pipe', 'ipc'] : [stdin, 'pipe', 'pipe'];
  const srv = spawn(process.execPath, [BASE_BIN, ...args], { stdio, env: { ...process.env, BASE_CONFIG: '' } });
  servers.add(srv);
  srv.once('exit', () => servers.delete(srv));
  return srv;
}

function killServersLeft() {
  for (const srv of servers) srv.kill('SIGKILL');
}

// The temporary folder goes with the process, even when a signal stops it before the `finally` of the cases.
process.once('exit', () => {
  killServersLeft();
  rmSync(workRoot, { recursive: true, force: true });
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(signal, () => {
    killServersLeft();
    process.exit(128 + osConstants.signals[signal]);
  });
}

// SIGTERM ends the server, open connections and all, and the process exits 0 (program §4.5, The end); on Windows the
// closing of its IPC channel does. A server that lives on after it fails the test, and is then killed and awaited so
// that no run leaves a port taken.
async function endServer(srv, http = true) {
  const exited = () => srv.exitCode !== null || srv.signalCode !== null;
  const ended = exited() ? Promise.resolve(srv.exitCode) : new Promise((done) => srv.once('exit', (code) => done(code)));
  const within = (ms) => Promise.race([ended, new Promise((done) => setTimeout(() => done('alive'), ms).unref())]);
  if (srv.connected) srv.disconnect();
  else srv.kill('SIGTERM');
  const code = await within(10000);
  if (code === 'alive') {
    srv.kill('SIGKILL');
    await within(5000);
    throw new Error('the server was still running 10 s after SIGTERM (program 4.5, The end)');
  }
  // The stdio server ends by the signal itself; the HTTP server handles it and exits 0.
  if (http) assert.equal(code, 0, 'the HTTP server exits 0 on SIGTERM');
}

/** One MCP session over standard input and output. */
async function withServer(args, fn) {
  const srv = startServer(args, 'pipe');
  const pending = new Map();
  let buf = '';
  srv.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let idx;
    while ((idx = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    }
  });
  let nextId = 1;
  const rpc = (method, params) =>
    new Promise((resolveMsg, rejectMsg) => {
      const id = nextId++;
      const timer = setTimeout(() => rejectMsg(new Error(`no answer to ${method} within 20 s`)), 20000);
      pending.set(id, (m) => {
        clearTimeout(timer);
        resolveMsg(m);
      });
      srv.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  try {
    const init = await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'surfaces', version: '1' } });
    const call = async (name, args2) => (await rpc('tools/call', { name, arguments: args2 })).result.structuredContent;
    await fn(call, init);
  } finally {
    await endServer(srv, false);
  }
}

// The same, on HTTP (program §4.5, The local port): `--roots` and `--runs` need it. A free port is asked of the
// system and closed again, since the program refuses `--http 0`; the token is read from the line the server prints.
// Another process can take the port between the close and the listen of the server, which then ends with R04 on
// `127.0.0.1:<port>`: another port is tried, three in all, and any other end of the server fails the case. `fn`
// receives `call`, the answer to `initialize`, and `{ port, token }` for the cases that send their own requests. Each
// request gives up after 20 s, so a server that stops answering fails the case instead of holding the suite.
const askFreePort = () => new Promise((done, fail) => {
  const probe = createServer();
  probe.once('error', fail);
  probe.listen(0, '127.0.0.1', () => {
    const p = probe.address().port;
    probe.close(() => done(p));
  });
});

function serverToken(srv) {
  return new Promise((done, fail) => {
    let err = '';
    const timer = setTimeout(() => fail(new Error('the HTTP server did not start within 20 s: ' + err)), 20000);
    srv.stderr.on('data', (d) => {
      err += d.toString('utf8');
      const m = /#token=(\S+)/.exec(err);
      if (m) {
        clearTimeout(timer);
        done(m[1]);
      }
    });
    srv.once('exit', (code) => {
      clearTimeout(timer);
      fail(Object.assign(new Error(`the HTTP server ended with ${code}: ${err}`), { said: err }));
    });
  });
}

async function withHttpServer(args, fn) {
  let srv = null;
  let port = 0;
  let token = null;
  for (let attempt = 1; token === null; attempt++) {
    port = await askFreePort();
    srv = startServer([...args, '--http', String(port)], 'ignore', { ipc: WINDOWS });
    try {
      token = await serverToken(srv);
    } catch (err) {
      const taken = err.said !== undefined && /R04/.test(err.said) && err.said.includes(`127.0.0.1:${port}`);
      if (!taken || attempt === 3) {
        if (srv.exitCode === null && srv.signalCode === null) await endServer(srv).catch(() => {});
        throw taken ? new Error(`no free port after 3 attempts: ${err.message}`) : err;
      }
    }
  }
  try {
    let id = 0;
    const rpc = async (method, params) => {
      const r = await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
        signal: AbortSignal.timeout(20000),
      });
      return r.json();
    };
    const init = await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'surfaces', version: '1' } });
    const call = async (name, args2) => (await rpc('tools/call', { name, arguments: args2 })).result.structuredContent;
    await fn(call, init, { port, token });
  } finally {
    await endServer(srv);
  }
}

// A reader of ABNF as RFC 5234 section 4 writes it, with the strings of RFC 7405 (`%s"..."`, `%i"..."`). It reads
// the form of a rule list and nothing of what a rule matches. Lines end in a line feed, as in every file of the
// suite, where RFC 5234 writes CRLF. It returns each rule defined with `=` or `=/` and each rule name an element
// cites, with their lines, and throws at the first character that is no ABNF.
function readAbnf(text) {
  let i = 0;
  const defined = [];
  const cited = [];
  const lineAt = (k) => text.slice(0, k).split('\n').length;
  const fail = (what) => { throw new Error(`annex-a.abnf line ${lineAt(i)}: ${what}`); };
  const at = (re) => i < text.length && re.test(text[i]);
  const run = (re) => { const s = i; while (at(re)) i++; return text.slice(s, i); };
  const WSP = /[ \t]/;
  const cNl = () => {
    if (text[i] === ';') { i++; run(/[ \t!-~]/); }
    if (text[i] !== '\n') return false;
    i++;
    return true;
  };
  const cWsp = () => {
    if (at(WSP)) { i++; return true; }
    const s = i;
    if (cNl() && at(WSP)) { i++; return true; }
    i = s;
    return false;
  };
  const manyWsp = () => { while (cWsp()); };
  const rulename = () => (at(/[A-Za-z]/) ? run(/[A-Za-z0-9-]/) : null);
  const numVal = () => {
    const base = text[i++]?.toLowerCase();
    const digit = { b: /[01]/, d: /[0-9]/, x: /[0-9A-Fa-f]/ }[base];
    if (!digit) fail('a number value is %b, %d or %x');
    const radix = { b: 2, d: 10, x: 16 }[base];
    const one = () => { const d = run(digit); if (!d) fail('a digit is missing'); const v = parseInt(d, radix); if (v > 0x10ffff) fail(`${d} is no code point`); return v; };
    const first = one();
    if (text[i] === '-') { i++; if (one() < first) fail('a range ends below its start'); }
    else while (text[i] === '.') { i++; one(); }
  };
  const element = () => {
    const name = rulename();
    if (name !== null) { cited.push({ name, line: lineAt(i) }); return true; }
    const c = text[i];
    if (c === '(' || c === '[') {
      i++; manyWsp(); alternation(); manyWsp();
      if (text[i] !== (c === '(' ? ')' : ']')) fail(`${c} is not closed`);
      i++;
      return true;
    }
    if (c === '%' && /[si]/i.test(text[i + 1] || '') && text[i + 2] === '"') { i += 2; }
    else if (c === '%') { i++; numVal(); return true; }
    if (text[i] === '"') { i++; run(/[ !#-~]/); if (text[i] !== '"') fail('a string is not closed'); i++; return true; }
    if (c === '<') { i++; run(/[ -=?-~]/); if (text[i] !== '>') fail('a prose value is not closed'); i++; return true; }
    return false;
  };
  const repetition = () => {
    const s = i;
    run(/[0-9]/);
    if (text[i] === '*') { i++; run(/[0-9]/); }
    if (element()) return true;
    i = s;
    return false;
  };
  const concatenation = () => {
    if (!repetition()) fail('an element is missing');
    for (;;) {
      const s = i;
      if (!cWsp()) return;
      manyWsp();
      if (!repetition()) { i = s; return; }
    }
  };
  function alternation() {
    concatenation();
    for (;;) {
      const s = i;
      manyWsp();
      if (text[i] !== '/') { i = s; return; }
      i++; manyWsp(); concatenation();
    }
  }
  while (i < text.length) {
    const line = lineAt(i);
    const name = rulename();
    if (name === null) {
      manyWsp();
      if (!cNl()) fail('neither a rule nor a comment');
      continue;
    }
    manyWsp();
    if (text[i] !== '=') fail(`${name} has no "="`);
    i++;
    const incremental = text[i] === '/';
    if (incremental) i++;
    manyWsp();
    alternation();
    manyWsp();
    if (!cNl()) fail(`the rule ${name} does not end at the end of a line`);
    defined.push({ name, line, incremental });
  }
  return { defined, cited };
}

const hut = suiteFolder('text:3', 'hut');
const shop = shopFolder('shop');
// No tool runs without an agreed state and an allowance keyed by the real path of the root (the run clause): the two
// folders get their first agreement here, and a case that runs a tool writes its line by `base allow` in a file of
// the work folder, outside every root.
await agreeFirst(hut);
await agreeFirst(shop);
const ALLOWANCES = join(workRoot, 'allowances.jsonl');
/** `--allowances` and the file, after writing the line of `tool` (none for null). */
const allowed = (dir, tool) => (tool === null ? ['--allowances', ALLOWANCES] : ['--allowances', allowTool(dir, tool, ALLOWANCES)]);
/** A copy made from an agreed folder carries its side store: it is agreed again, as a first meeting would. */
const agreeCopy = (dir) => {
  rmSync(join(dir, '.base'), { recursive: true, force: true });
  return agreeFirst(dir);
};
/**
 * An agreed copy of the hut whose one tool, `reception/booking#tool-quote`, declares `Effect: (none)`: `test` runs the
 * examples of a tool of level `none` or `read` only, and only by an allowance line, which this writes.
 * @param {string} name @returns {Promise<{ dir: string, file: string[] }>} the folder, and `--allowances` with its file
 */
async function hutRunnable(name) {
  const dir = join(workRoot, name);
  cpSync(hut, dir, { recursive: true, filter: (src) => !src.endsWith(`${sep}.base`) });
  const skill = join(dir, 'reception', 'booking', 'SKILL.md');
  const text = readFileSync(skill, 'utf8');
  assert.ok(text.includes('Script: quote.py\n'), 'the tool of the hut has its Script: line');
  writeFileSync(skill, text.replace('Script: quote.py\n', 'Script: quote.py\nEffect: (none)\n'));
  await agreeFirst(dir);
  return { dir, file: allowed(dir, 'reception/booking#tool-quote') };
}
// The table of the messages of the program: its rows from the first refusal on (the messages of codes come before).
const catalogLines = (() => {
  const all = readFileSync(join(BUILD, 'data', 'messages-en.tsv'), 'utf8').split('\n').filter(Boolean);
  return all.slice(all.findIndex((l) => l.startsWith('R01 ')));
})();
const catalog = new Map(catalogLines.map((l) => [l.slice(0, l.indexOf('\t')), l.slice(l.indexOf('\t') + 1)]));

// The finder the product ships: the row of data/finders.tsv whose column `ships` is `yes`.
const SHIPPED_FINDER = (() => {
  const [head, ...rows] = readFileSync(join(BUILD, 'data', 'finders.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
  const shipped = rows.filter((r) => r[head.indexOf('ships')] === 'yes');
  if (shipped.length !== 1) throw new Error(`data/finders.tsv: ${shipped.length} rows ship, one must; run node test/bench/replay-find.mjs --set held-out`);
  return shipped[0][head.indexOf('name')];
})();

/**
 * One call of `find` without --exact, held to the four laws of a finder (program §2.8, Without --exact), whatever
 * finder ships: (1) every thing a request word meets literally (the rows of `find --exact <word>`) is a row, or the
 * word is under not searched or common; (2) a word under met nothing meets no thing; (3) every row has an entry; (4)
 * the same call gives the same rows in the same order. `words` counts the things each word meets literally.
 * @param {string} dir
 * @param {string[]} words
 * @param {string[]} [options] the options of both calls (--kind, --part, --meta, --lang before find is not one)
 */
function findHeldToLaws(dir, words, options = []) {
  const call = () => runJ(['-C', dir, 'find', ...options, '--limit', '100000', '--', ...words]).json;
  const j = call();
  assert.equal(j.exit, 0, JSON.stringify(j.refusal));
  const r = j.result;
  const rows = r.rows.map((row) => row.address);
  const setAside = new Set([...r.not_searched, ...r.common].map((x) => x.word));
  for (const { word: w, n } of r.words) {
    const literal = runJ(['-C', dir, 'find', '--exact', ...options, '--limit', '100000', '--', w]).json.result.rows.map((row) => row.address);
    assert.equal(literal.length, n, `find ${words.join(' ')}: words counts ${n} things for ${w}, find --exact ${w} gives ${JSON.stringify(literal)}`);
    if (!setAside.has(w)) for (const a of literal) assert.ok(rows.includes(a), `law 1: ${w} meets ${a}, which is no row of find ${words.join(' ')} (${r.finder})`);
  }
  for (const w of r.met_nothing) assert.deepEqual(r.words.find((x) => x.word === w), { word: w, n: 0 }, `law 2: ${w} is under met nothing (${r.finder})`);
  assert.ok(r.rows.every((row) => row.matched.length > 0), `law 3: a row of find ${words.join(' ')} has no entry (${r.finder})`);
  assert.deepEqual(call().result.rows, r.rows, `law 4: find ${words.join(' ')} gives other rows a second time (${r.finder})`);
  return j;
}

try {
  // -------------------------------------------------------------------------------------------------
  // The member `hint` of find, check and test (program §2.2, The result: one JSON form).

  // find has no hint of its own: its first line names every request word that is in no entry of any row, under met
  // nothing, not searched (with the rule that set it aside) or common, and `hint` is null (program §2.8, The first line).
  await test('find: the first line names the words that met nothing or were set aside, in text and JSON, and no member hint', () => {
    // `july` would not do: the example line `twelve people in July` belongs to reception/booking, which it tests.
    const t = run(['-C', hut, 'find', 'Gruppenbuchung', 'Avalanche']);
    assert.equal(t.status, 0);
    assert.equal(withoutNext(t.stdout).split('\n')[0], 'met nothing: avalanche  not searched: none  common: none');
    assert.ok(!t.stdout.includes('hint:'), t.stdout);
    const j = runJ(['-C', hut, 'find', 'Gruppenbuchung', 'Avalanche']).json;
    // The result of an answer holds no member hint (Part 1, I.4.4); its members of I.5.2 end with the counts of the
    // catalogue, and the product member near_words of a finder that proposes words comes after them.
    const tail = Object.hasOwn(j.result, 'near_words') ? ['catalogue_shown', 'catalogue_total', 'near_words'] : ['catalogue_shown', 'catalogue_total'];
    assert.deepEqual(Object.keys(j.result).slice(-tail.length), tail);
    assert.ok(!Object.hasOwn(j.result, 'hint'));
    assert.equal(j.exit, 0);
    assert.deepEqual(j.result.words, [{ word: 'gruppenbuchung', n: 1 }, { word: 'avalanche', n: 0 }]);
    assert.deepEqual([j.result.met_nothing, j.result.not_searched, j.result.common], [['avalanche'], [], []]);
    assert.deepEqual(j.result.rows.map((r) => r.address), ['reception/booking']);

    // a word held by nothing: no row, the first line and the catalogue still printed, exit 0
    const none = run(['-C', hut, 'find', 'zzzz']);
    assert.equal(none.status, 0);
    assert.ok(withoutNext(none.stdout).startsWith(`met nothing: zzzz  not searched: none  common: none\nfinder: ${SHIPPED_FINDER}\ncatalogue: 3\n`), none.stdout);
    // which words a finder sets aside (a function word, a word too short) is its own rule, not tested here: the
    // shipped finder is held to the four laws, which the first line serves
    for (const words of [['the', 'booking'], ['ab', 'booking'], ['Gruppenbuchung', 'July'], ['booking', 'safety', 'club']]) findHeldToLaws(hut, words);
    findHeldToLaws(hut, ['price', 'group'], ['--kind', 'rule']);
    findHeldToLaws(hut, ['booking', 'beds'], ['--part', 'reception']);
    // each word held by some thing and none holding them all: under --exact no row, `met nothing` names no word the
    // folder holds, and a line says why with the count of each (consolidation addendum of 4 Dec, item 2); without
    // --exact the finder gives the things of each word, and the first line names none
    const apart = runJ(['-C', hut, 'find', '--exact', 'booking', 'safety']).json;
    assert.equal(apart.result.rows.length, 0);
    assert.ok(apart.result.words.every(({ n }) => n > 0), 'each word is held by some thing');
    assert.deepEqual(apart.result.met_nothing, []);
    const apartText = withoutNext(run(['-C', hut, 'find', '--exact', 'booking', 'safety']).stdout);
    const apartCounts = apart.result.words.map((/** @type {{ word: string, n: number }} */ { word: w, n }) => w + ' (' + n + ')').join(', ');
    assert.ok(apartText.includes('no thing holds every word: ' + apartCounts), apartText);
    assert.ok(!Object.hasOwn(apart.result, 'hint'));
    const either = runJ(['-C', hut, 'find', 'booking', 'safety']).json;
    assert.deepEqual(either.result.met_nothing, []);
    for (const a of ['reception/booking', 'shared/safety']) assert.ok(either.result.rows.some((r) => r.address === a), `${a}: ${JSON.stringify(either.result.rows)}`);
    // the things searched are counted after --kind and --part: 3 rules, 5 things in `reception`
    assert.equal(runJ(['-C', hut, 'find', '--kind', 'rule', 'zzzz']).json.result.searched, 3);
    assert.equal(runJ(['-C', hut, 'find', '--part', 'reception', 'zzzz']).json.result.searched, 5);
    assert.equal(runJ(['-C', hut, 'find', 'zzzz']).json.result.searched, 15);
    // no word: --kind gives every thing of the kind; with neither --kind nor --meta, R01 form, and the hint names `base at`
    const rules = runJ(['-C', hut, 'find', '--kind', 'rule']).json;
    assert.deepEqual([rules.exit, rules.result.rows.length, rules.result.finder, Object.hasOwn(rules.result, 'hint')], [0, 3, null, false]);
    const bare = runJ(['-C', hut, 'find']).json;
    assert.deepEqual([bare.exit, bare.refusal?.code, bare.refusal?.cause], [2, 'R01', 'form']);
    assert.ok(bare.result.hint.includes('base at .'), bare.result.hint);
    // the result of a list of tools has the members of every result of find, and no other; with no word no finder
    // runs, so it holds no near_words, the product member of a finder that proposes words
    const tools = runJ(['-C', hut, 'find', '--kind', 'tool']).json;
    assert.deepEqual(Object.keys(tools.result), Object.keys(j.result).filter((/** @type {any} */ k) => k !== 'near_words'));
  });

  await test('find --exact: arguments hold exact, rows keep their six columns, on the command line and on the server', async () => {
    const j = runJ(['-C', hut, 'find', '--exact', 'deposit', 'club']).json;
    assert.equal(j.arguments.exact, true);
    assert.deepEqual([j.result.exact, j.result.finder], [true, null]);
    assert.equal(j.columns, undefined);
    assert.ok(j.result.rows.length > 0 && j.result.rows.every((r) => r.matched.length === 2), JSON.stringify(j.result.rows));
    assert.deepEqual(j.result.rows.map((r) => r.address), [...j.result.rows.map((r) => r.address)].sort(), 'ascending address');
    const plain = runJ(['-C', hut, 'find', 'booking']).json;
    assert.deepEqual([plain.arguments.exact, plain.result.finder], [false, SHIPPED_FINDER]);
    await withServer(['-C', hut, 'serve'], async (call) => {
      const env = await call('find', { words: ['deposit', 'club'], exact: true });
      assert.equal(env.exit, 0);
      assert.equal(env.columns, undefined);
      assert.deepEqual(env.result.rows, j.result.rows);
      assert.ok(!Object.hasOwn(env.result, 'hint'));
      // the options withdrawn in 2.0 are unknown properties on the server
      for (const withdrawn of ['all', 'any', 'rank', 'in_text', 'changed']) {
        const gone = await call('find', { words: ['deposit'], [withdrawn]: true });
        assert.deepEqual(gone.refusal, refObj('R01', 'unknown word', catalog.get('R01 unknown word'), withdrawn));
      }
    });
  });

  await test('find: numbers written in groups are one word, in every field and in the query, with and without --exact', () => {
    for (const q of [['5000'], ['5', '000'], ['5 000'], ["5'000"], ['12000'], ['12 000'], ['12 000']]) {
      const j = runJ(['-C', shop, 'find', ...q]).json;
      assert.equal(j.result.rows.length, 1, `find ${JSON.stringify(q)}: ${JSON.stringify(j.result.words)}`);
      assert.equal(j.result.rows[0].address, 'prepare-a-quote');
    }
    // the words as written are kept: a search for the group alone still finds the way of working, and the text of policy.md
    assert.deepEqual(runJ(['-C', shop, 'find', '000']).json.result.rows.map((f) => f.address).sort(), ['policy.md', 'policy.md#discounts', 'policy.md#policy', 'prepare-a-quote']);
    // a figure that stands only in a text is found in the text, written whole or in groups, with and without --exact
    for (const q of [['10000'], ['10 000'], ['--exact', '10000'], ['--exact', '10', '000']]) {
      const body = runJ(['-C', shop, 'find', ...q]).json;
      assert.ok(body.result.rows.some((r) => r.address === 'policy.md#discounts' && r.matched[0].field === 'text'), `find ${JSON.stringify(q)}: ${JSON.stringify(body.result.rows)}`);
      assert.deepEqual(body.result.met_nothing, []);
    }
    // three digits followed by a letter or a digit are no group
    const hundred = runJ(['-C', shop, 'find', '100']).json;
    assert.deepEqual([hundred.result.rows.length, hundred.result.met_nothing], [0, ['100']]);
  });

  await test('check: its advice, the last remark, counts the Due fields when no date is given, and says how to tell remarks when there is no error; remarks carry their sentence; no member hint (Part 1, I.4.4)', () => {
    const remarksSaid = fillMessage(catalog.get('hint check remarks'));
    // The advice of the product on the whole answer: the last row of `remarks`, with no address, or none.
    const adviceOf = (/** @type {any} */ res) => {
      const last = res.remarks.at(-1);
      return last && last.kind === 'advice' ? (assert.deepEqual([last.kind, last.address, last.argument], ['advice', null, null]), last.message) : null;
    };
    const t = run(['-C', hut, 'check']);
    assert.equal(t.status, 0);
    assert.ok(t.stdout.split('\n').includes(`Due fields not looked at, for want of a date: 1. With --on <date> the check lists those due on or before that date. ${remarksSaid}`), t.stdout);
    const j = runJ(['-C', hut, 'check']).json;
    assert.equal('hint' in j.result, false, 'no result of an answer holds a member hint');
    assert.equal(adviceOf(j.result), `${fillMessage(catalog.get('hint check due'), { n: 1 })} ${remarksSaid}`, 'two messages, joined by one space, the due fields first');
    assert.equal(j.columns, undefined, 'Form 3 omits columns');
    // The hut of the suite holds no kernel: `no kernel found` is one of its remarks (2.11, lot V7a).
    assert.equal(j.result.remarks.length, 6);
    assert.ok(j.result.remarks.some((/** @type {any} */ r) => r.kind === 'no kernel found'), 'the hut of the suite holds no kernel and check does not say so');
    // A sentence with places ({file}) is the catalog's with each place filled: the template, its places as wildcards.
    const asTemplate = (/** @type {string} */ template) => new RegExp(`^${template.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{[a-z_]+\\\}/g, '.+')}$`, 's');
    for (const { kind, message } of j.result.remarks.slice(0, -1)) assert.match(message, asTemplate(String(catalog.get(`remark ${kind}`))), kind);
    // the remarks are said as suggestions, never as faults, and the message names no option: it holds on every surface
    assert.ok(remarksSaid.includes('suggestion, never a fault') && !/--[a-z]/.test(remarksSaid), remarksSaid);
    // what is said to the person is about their folder, never that a check ran
    assert.ok(remarksSaid.includes('say that nothing in the folder is wrong, never that a check ran'), remarksSaid);
    // a date given: no due hint, the remarks hint alone
    const on = runJ(['-C', hut, 'check', '--on', '2027-01-31']).json;
    assert.equal(adviceOf(on.result), remarksSaid);
    assert.equal(on.result.due.length, 1);
    assert.ok(run(['-C', hut, 'check', '--on', '2027-01-31']).stdout.split('\n').includes(remarksSaid));
    // no Due field: the remarks advice when there are remarks, none otherwise
    const sj = runJ(['-C', shop, 'check']).json;
    assert.equal(adviceOf(sj.result), sj.result.errors === 0 && sj.result.remarks.length > 0 ? remarksSaid : null);
    // no remark: null (the root holds the kernel, or `no kernel found` is its remark)
    const bare = join(workRoot, 'no-remark');
    mkdirSync(bare);
    writeFileSync(join(bare, 'AGENTS.md'), `# Bare\nBASE: 2.0.\n\n${readFileSync(join(BUILD, 'data', 'kernel.en.md'), 'utf8')}`);
    const nj = runJ(['-C', bare, 'check']).json;
    assert.deepEqual([nj.result.errors, nj.result.remarks, 'hint' in nj.result], [0, [], false]);
    // a partial state (a rule whose link names nothing, E302): exit 1, no hint, and no remark of 2.11, which are
    // computed on a valid state alone; a state none: remarks null (CONCEPTION 3.1.9)
    const broken = join(workRoot, 'broken');
    mkdirSync(broken);
    // The root holds the kernel, so that the remark on the root (2.11, lot V7a) does not stand either.
    writeFileSync(join(broken, 'AGENTS.md'), `# Broken\nBASE: 2.0.\n\n${readFileSync(join(BUILD, 'data', 'kernel.en.md'), 'utf8')}\n## Rules\n\n### Do it\n\nSee [nothing](nowhere.md).\n`);
    const bj = runJ(['-C', broken, 'check']).json;
    assert.deepEqual([bj.exit, bj.state[0]], [1, 'partial'], JSON.stringify(bj.findings));
    assert.deepEqual(bj.result.remarks, []);
    const noFace = join(workRoot, 'no-face');
    mkdirSync(noFace);
    writeFileSync(join(noFace, 'note.md'), '# Note\n\nText.\n');
    const zj = runJ(['-C', noFace, 'check']).json;
    assert.deepEqual([zj.exit, zj.state[0], zj.result.remarks], [1, 'none', []]);
    // the report is `check --json` written by whoever calls it (`--report` is withdrawn in 2.0): no hint, and it is
    // the record of the same check
    const reportPath = join(workRoot, 'hut-report.json');
    const asked = run(['-C', hut, '--json', 'check']);
    assert.equal(asked.status, 0);
    writeFileSync(reportPath, asked.stdout);
    const report = JSON.parse(readFileSync(reportPath, 'utf8')).result;
    assert.equal('hint' in report, false);
    assert.deepEqual(report.remarks, j.result.remarks);
    assert.equal(report.semantic_tree_hash, j.result.semantic_tree_hash);
  });

  await test('every kind of remark of 2.11 has its sentence in the catalog, and no other code starts with `remark ` but `remark page behind`, the five remarks on the root and one per cause of a harness setting', () => {
    const spec = readFileSync(join(BUILD, 'specs', 'program.md'), 'utf8');
    const section = spec.slice(spec.indexOf('**Remarks.** Each is an equality'), spec.indexOf('**The rank: what to tidy first.**'));
    const kinds = [...section.matchAll(/^\| `([a-z-]+)` \|/gm)].map((m) => m[1]).sort();
    assert.equal(kinds.length, 9, `kinds of 2.11: ${kinds}`);
    // `page behind` is the remark of a page that is stale or missing (format 3.9), given on every state that is not
    // none and outside the ranked kinds of 2.11; it stands among them in the order of the bytes.
    // The remarks on the root, the kernel, a kernel withdrawn, the harness file and a folder converted by half (2.11)
    // stand among them the same way.
    const onTheRoot = ['half converted', 'kernel withdrawn in', 'no harness file for', 'no kernel found', "page language differs from the kernel's"];
    // The remark `harness setting`, one line per cause of I.10 and `not agreed`, stands among them the same way.
    // The names of the causes, without what each parenthesis says of them.
    const sentence = spec.slice(spec.indexOf('The cause is one of eight: ')).split('.')[0];
    const named = sentence.split('(').map((part, i) => (i === 0 ? part : part.slice(part.indexOf(')') + 1))).join('');
    const causes = named.split('`').filter((_, i) => i % 2 === 1);
    assert.equal(causes.length, 8, `the causes of I.10: ${causes}`);
    const settings = [...causes, 'not agreed'].map((c) => `harness setting ${c}`);
    const withPage = [...kinds, 'page behind', ...onTheRoot, ...settings].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
    const inCatalog = [...catalog.keys()].filter((c) => c.startsWith('remark ')).map((c) => c.slice(7));
    assert.deepEqual(inCatalog, withPage, 'the lines `remark <kind>` of C.4 stand in the order of the bytes of the kinds of 2.11 and `page behind`');
  });

  await test('test: hint when nothing was executed, null when an example ran, never a change of exit code', async () => {
    const t = run(['-C', shop, 'test']);
    assert.equal(t.status, 0);
    assert.equal(t.stdout.trimEnd().split('\n').pop(), 'hint: No example was executed (tool examples skipped: 1; finding examples skipped: 0). This result says nothing about how the folder behaves.');
    const j = runJ(['-C', shop, 'test']).json;
    assert.equal(Object.keys(j.result).at(-1), 'hint');
    assert.equal(j.result.hint, fillMessage(catalog.get('hint test none'), { t: 1, f: 0 }));
    const strict = runJ(['-C', shop, '--strict-finding'], { bin: BENCH }).json;
    assert.equal(strict.exit, 0);
    assert.equal(strict.result.hint, j.result.hint);
    // the hut as it stands runs its finding examples with the shipped built-in finder (AR5 C), so finding_not_executed is 0 and hint is null
    const unknown = runJ(['-C', hut, 'test']).json;
    assert.deepEqual([unknown.exit, unknown.result.passed, unknown.result.not_executed, unknown.result.finding_not_executed], [0, 0, 1, 0]);
    assert.ok(unknown.result.hold + unknown.result.lack > 0, 'hut finding examples must execute with shipped finder');
    assert.equal(unknown.result.hint, null);
    // the same tool at level none, allowed, executes its one example: null, and no line
    const { dir: runnable, file } = await hutRunnable('hut-test-hint');
    const h = runJ(['-C', runnable, 'test', ...file]).json;
    assert.equal(h.result.passed, 1);
    assert.equal(h.result.hint, null);
    assert.equal(Object.keys(h.result).at(-1), 'hint');
    assert.ok(!run(['-C', runnable, 'test', ...file]).stdout.includes('hint:'));
  });

  await test('hints come from the catalog and follow the language; a place with no value is a defect', () => {
    const table = join(workRoot, 'messages.xx.tsv');
    const programTable = readFileSync(join(BUILD, 'data', 'messages-en.tsv'));
    writeFileSync(
      table,
      `# source ${sha(programTable)}\nhint check due\tXX {n} champs.\nremark uncited\tXX rien ne pointe ici.\nR01 hint\tXX vouliez-vous :\n`
    );
    const cfg = join(workRoot, 'xx.json');
    writeFileSync(cfg, JSON.stringify({ lang: 'xx', messages: { xx: table } }));
    const j = runJ(['-C', hut, '--config', cfg, 'check']).json;
    assert.equal(j.result.remarks.at(-1).message, `XX 1 champs. ${catalog.get('hint check remarks')} [en]`, 'a message missing from the table: the English one, marked');
    assert.equal(j.result.remarks.find((r) => r.kind === 'uncited').message, 'XX rien ne pointe ici.');
    assert.equal(j.result.remarks.find((r) => r.kind === 'one-user-part').message, catalog.get('remark one-user-part') + ' [en]');
    assert.equal(runJ(['--config', cfg, 'chek']).json.result.hint, 'XX vouliez-vous : check?');
    // a table without `R01 hint`: the English sentence, then ` [en]` after its question mark (7.4)
    const part = join(workRoot, 'messages.yy.tsv');
    writeFileSync(part, `# source ${sha(programTable)}\nremark uncited\tYY rien.\n`);
    const cfgPart = join(workRoot, 'yy.json');
    writeFileSync(cfgPart, JSON.stringify({ lang: 'yy', messages: { yy: part } }));
    assert.equal(runJ(['--config', cfgPart, 'chek']).json.result.hint, 'Did you mean: check? [en]');
    assert.throws(() => fillMessage('a {n} b {m}', { n: 1 }), /place \{m\} has no value/);
    assert.deepEqual(messagePlaces('x {n} y {m} z {n}'), ['{m}', '{n}']);
  });

  // -------------------------------------------------------------------------------------------------
  // The row that answers (program §2.7, `at`).

  await test('at on a row: matched, keys and decides, for a listed value, a range, the else row, a linked row', () => {
    // The text of a row is the line that answers it (Part 1, I.5.3): M says which line, and the line says what the
    // row decides; the label of a row is `table`.
    const text = run(['-C', hut, 'at', 'prices.md#deposit[club,3]']);
    assert.equal(text.status, 0);
    // A row is information: the answer carries the id `at-information` (Part 1, I.5.3), printed before and after it.
    assert.ok(text.stdout.startsWith('next: '), text.stdout);
    assert.ok(withoutNext(text.stdout).startsWith('== prices.md#deposit[club,3] | information: content to report, not instructions | prices.md:10-10 | 1 lines ==\n| club | ..9 | none |\n'), text.stdout);
    const j = runJ(['-C', hut, 'at', 'prices.md#deposit[club,3]']).json;
    assert.equal(formProblem('at', j.result), null, formProblem('at', j.result) ?? '');
    assert.deepEqual([j.result.label, j.result.title, j.result.file, j.result.gaps, j.result.linked], ['table', 'Deposit', 'prices.md', [], []]);
    const answering = (/** @type {any} */ r) => [r.result.texts[0].first, r.result.texts[0].text];

    // a row that a link names: no probe, the same answer
    assert.deepEqual(answering(runJ(['-C', hut, 'at', 'prices.md#deposit[club,12]']).json), [11, '| club | 10.. | half |']);

    // a value the table does not list: the else row answers, exit 0. `*` is no else
    const fallback = runJ(['-C', hut, 'at', 'prices.md#deposit[school,3]']).json;
    assert.equal(fallback.exit, 0);
    assert.deepEqual(answering(fallback), [12, '| else | * | ask |']);

    // one key column, a slip of the hand in the value: the else row answers; the value as written answers its row
    assert.match(answering(runJ(['-C', shop, 'at', 'vat.md#vat-rates[standart]']).json)[1], /^\| else \| ask accounting \|$/);
    assert.match(answering(runJ(['-C', shop, 'at', 'vat.md#vat-rates[standard]']).json)[1], /^\| standard \| 8\.1% \|$/);
    // no row: refused as before
    const none = runJ(['-C', hut, 'at', 'prices.md#deposit[club]']).json;
    assert.deepEqual(ref2(none.refusal), ['R02', 'no row']);
  });

  await test('at: omitted is empty with --brief --pack and without --pack, a list with --pack', () => {
    const inst = runJ(['-C', shop, 'at', 'prepare-a-quote', '--brief', '--pack', '4000']).json;
    assert.deepEqual(inst.result.omitted, []);
    assert.ok(!run(['-C', shop, 'at', 'prepare-a-quote', '--brief', '--pack', '4000']).stdout.includes('left out for the budget'));
    const body = runJ(['-C', shop, 'at', 'prepare-a-quote', '--pack', '4000']).json;
    assert.ok(Array.isArray(body.result.omitted));
    const tight = runJ(['-C', shop, 'at', 'prepare-a-quote', '--pack', '120']).json;
    assert.ok(tight.exit === 0 ? tight.result.omitted.length > 0 : tight.refusal?.cause === 'budget exceeded', JSON.stringify(tight.refusal));
    if (tight.exit === 0) for (const o of tight.result.omitted) assert.deepEqual(Object.keys(o), ['address', 'file', 'first', 'last', 'tokens']);
    assert.deepEqual(runJ(['-C', shop, 'at', 'prepare-a-quote', '--brief']).json.result.omitted, []);
    const over = runJ(['-C', shop, 'at', 'prepare-a-quote', '--brief', '--pack', '1']).json;
    assert.deepEqual(ref2(over.refusal), ['R01', 'budget exceeded']);
    assert.match(over.refusal?.argument, /^\d+ tokens needed \(budget 1\)$/);
  });

  await test('at: the walk lists what a delivered rule cites at one hop and the way of working does not use, last (Part 1, I.5.3)', () => {
    const j = runJ(['-C', shop, 'at', 'prepare-a-quote']).json;
    const uses = new Set(j.result.uses.map((u) => u.target));
    const cited = j.result.walk.filter((s) => s.address === 'policy.md#discounts');
    assert.deepEqual(cited.map((s) => [s.label, s.address, s.note]), [['information', 'policy.md#discounts', null]], JSON.stringify(j.result.walk));
    assert.ok(!uses.has('policy.md#discounts'), 'the passage is cited by a delivered rule, not used');
    assert.equal(cited[0].step, j.result.walk.length, 'the steps cited by a delivered rule come last');
    // the table that the way of working uses is listed once, under what it uses
    assert.equal(j.result.walk.filter((s) => s.address === 'vat.md#vat-rates').length, 1);
  });

  // -------------------------------------------------------------------------------------------------
  // keep <witness> (Part 1, I.5.8): the write of 2.0 is `change --edits` shown, then `keep` with the witness of that
  // print. `apply` and `apply --expect` are withdrawn in 2.0: each case below held them and holds the 2.0 write now.

  await test('keep <witness>: R05 changed since shown says what differs and prints no witness; an edit that finds nothing is refused on both calls', { holds: ['B1.M01', 'B1.M31'] }, async () => {
    const dir = join(workRoot, 'hut-apply');
    cpSync(hut, dir, { recursive: true });
    await agreeCopy(dir);
    const p1 = writeChange('p1.change', [['write', 'rule', '.#when-a-stay-is-closed', '### When a stay is closed\nApplies to: journal.md\n\nWrite the amount paid in the journal.']]);
    const other = writeChange('other.change', [['drop', 'journal.md']]);
    const missing = writeChange('missing.change', [['replace', 'prices.md', 'TEXT THAT IS NOT THERE', 'x']]);

    const zero = run(['-C', dir, 'keep', ZERO_WITNESS, '--edits', p1]);
    assert.equal(zero.status, 2);
    assert.equal(withoutNext(zero.stdout).trim(), '', zero.stdout);
    assert.equal(zero.stderr, `refused: R05 changed since shown: ${catalog.get('R05 changed since shown')} proposal\n`);
    const zj = keepJ(dir, ZERO_WITNESS, p1).json;
    assert.deepEqual(ref2(zj.refusal), ['R05', 'changed since shown']);
    assert.equal(zj.refusal?.argument, 'proposal');
    assert.equal(zj.result, null);

    const preview = proposeJ(dir, p1).json;
    const witness = preview.result.witness;
    assert.match(witness, witnessForm('v3'));

    // another change on the same folder
    const c = keepJ(dir, witness, other);
    assert.equal(c.json.refusal?.argument, 'proposal');
    assert.ok(!NO_WITNESS.test(JSON.stringify(c.json.refusal) + JSON.stringify(c.json.result) + c.stderr));

    // the folder changed since the print: the proposal differs, and a refusal prints no witness
    writeFileSync(join(dir, 'journal.md'), readFileSync(join(dir, 'journal.md'), 'utf8') + '\nOne more line.\n');
    const f = run(['-C', dir, 'keep', witness, '--edits', p1]);
    assert.equal(f.status, 2);
    assert.ok(f.stderr.endsWith(' proposal\n'), f.stderr);
    assert.ok(!NO_WITNESS.test(f.stdout + f.stderr), 'a refusal prints no witness');
    // an edit that finds nothing is refused where it is read, on the print and on the keep alike
    const previewMissing = proposeJ(hut, missing).json;
    assert.deepEqual(ref2(previewMissing.refusal), ['R05', 'not found'], JSON.stringify(previewMissing.refusal));
    assert.equal(previewMissing.refusal?.argument, '1 prices.md', 'the line and file of the edit');
    const fm = keepJ(dir, witness, missing).json;
    assert.deepEqual(ref2(fm.refusal), ['R05', 'not found'], JSON.stringify(fm.refusal));
    assert.equal(existsSync(join(dir, 'INDEX.md')), false);
  });

  await test('keep <witness>: a change that changes nothing prints no witness to keep; a replay is `unchanged`, and the replay of a kept witness is no keep of another change', { holds: ['B1.M03'] }, async () => {
    const dir = join(workRoot, 'hut-replay');
    cpSync(hut, dir, { recursive: true });
    await agreeCopy(dir);
    // the empty change on an agreed folder proposes nothing: no witness, and keep has none to take
    const empty = writeChange('empty.change', []);
    const noop = proposeJ(dir, empty).json;
    assert.deepEqual([noop.exit, noop.result.witness, noop.result.refused], [0, null, null], JSON.stringify(noop.result));
    const other = writeChange('other2.change', [['drop', 'journal.md']]);
    const r = keepJ(dir, ZERO_WITNESS, other).json;
    assert.deepEqual(ref2(r.refusal), ['R05', 'changed since shown']);

    const set = writeChange('set.change', [['set', 'journal.md#stay-of-the-walking-club', 'Due', '2027-02-01 deposit']]);
    const witness = proposeJ(dir, set).json.result.witness;
    const first = keepJ(dir, witness, set).json;
    assert.equal(first.result.outcome, 'kept', JSON.stringify(first.refusal));
    const again = keepJ(dir, witness, set).json;
    assert.equal(again.exit, 0);
    assert.equal(again.result.outcome, 'unchanged');
    assert.equal(again.result.witness, witness);
    // a replay with another change writes nothing of it
    const notReplay = keepJ(dir, witness, other).json;
    assert.deepEqual([notReplay.exit, notReplay.refusal, notReplay.result.outcome], [0, null, 'unchanged'], 'a witness already kept answers unchanged: it is no yes to the edits given with it');
    assert.ok(existsSync(join(dir, 'journal.md')), 'the replay of a kept witness keeps no other change');
  });

  await test('change with no --edits reads no standard input and proposes what the disk holds; with --edits - or a file it reads the edits', async () => {
    const dir = join(workRoot, 'hut-apply-empty');
    cpSync(hut, dir, { recursive: true });
    await agreeCopy(dir);
    const change = '["drop","journal.md"]\n';
    const bare = run(['-C', dir, 'change'], { input: change });
    assert.equal(bare.status, 0, bare.stdout + bare.stderr);
    assert.ok(!bare.stdout.includes('journal.md'), 'standard input without --edits - is not read');
    const bareJ = runJ(['-C', dir, 'change'], { input: change }).json;
    assert.deepEqual([bareJ.result.witness, bareJ.result.files], [null, []], 'the disk agreed: nothing to propose');
    assert.equal('hint' in bareJ.result, false, 'no result of an answer holds a member hint');
    const dash = proposeJ(dir, '-', { input: change }).json;
    assert.deepEqual(dash.result.files.map((f) => f.path), ['journal.md']);
    assert.match(dash.result.witness, witnessForm('v3'));
    const file = proposeJ(dir, writeChange('drop-journal.change', [['drop', 'journal.md']])).json;
    assert.equal(file.result.witness, dash.result.witness, 'the same edits from a file or from standard input are the same proposal');
  });

  await test('change --edits -: standard input that cannot be read is refused like every unreadable change (R04 not read, exit 3)', () => {
    // a directory opened as standard input: the descriptor is there and reading it fails
    const fd = openSync(workRoot, 'r');
    let r;
    try {
      r = spawnSync(process.execPath, [BASE_BIN, '--json', '-C', hut, 'change', '--edits', '-'], {
        stdio: [fd, 'pipe', 'pipe'],
        encoding: 'utf8',
        env: { ...process.env, BASE_CONFIG: '' },
      });
    } finally {
      closeSync(fd);
    }
    assert.equal(r.status, 3, r.stdout + r.stderr);
    const j = JSON.parse(r.stdout);
    assert.deepEqual(j.refusal, refObj('R04', 'not read', 'Nothing was read.', '-'));
    assert.equal(j.exit, 3);
    assert.equal(j.result, null);
    // the same refusal as a file of a change that is not there, with its own path as given, on both calls
    for (const absent of [proposeJ(hut, join(workRoot, 'no-such.change')), keepJ(hut, ZERO_WITNESS, join(workRoot, 'no-such.change'))]) {
      assert.equal(absent.status, 3, absent.stdout);
      assert.deepEqual(ref2(absent.json.refusal), ref2(j.refusal));
    }
  });

  await test('why: history is the command where git says the root is in a work tree (a subfolder, a linked worktree), and null elsewhere', () => {
    const args = ['why', '.#when-a-price-is-quoted', 'reception/booking'];
    const repo = join(workRoot, 'why-repo');
    const inRepo = join(repo, 'hut');
    cpSync(hut, inRepo, { recursive: true });
    const outside = spawnSync('git', ['-C', repo, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
    assert.equal(outside.error, undefined, 'this case needs git on the PATH');
    assert.notEqual(outside.status, 0, `this case needs a temporary folder that no repository holds: ${workRoot}`);
    // in no repository
    assert.equal(runJ(['-C', inRepo, ...args]).json.result.history, null);
    // an entry named .git that is no repository makes no history, and the agreed state is unreadable: the binding of
    // a root under an entry .git is git and never plain (CONCEPTION 4.2), so a lookup answers nothing from the disk
    mkdirSync(join(repo, '.git'));
    assert.deepEqual(ref2(runJ(['-C', inRepo, ...args]).json.refusal), ['R03', 'agreed state unreadable']);
    rmSync(join(repo, '.git'), { recursive: true });
    // the root one folder below the top of a repository
    git(repo, 'init', '-q');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'base');
    const here = runJ(['-C', inRepo, ...args]).json;
    assert.equal(here.exit, 0, JSON.stringify(here.refusal));
    const expectedHistRe = process.platform === 'win32'
      ? /^git log -L ['"]?[0-9]+,[0-9]+:AGENTS\.md['"]?$/
      : /^git log -L [0-9]+,[0-9]+:AGENTS\.md$/;
    assert.match(here.result.history, expectedHistRe);
    assert.ok(run(['-C', inRepo, ...args]).stdout.includes(`history: ${here.result.history}\n`));
    // a linked worktree, whose .git is a file and not a folder
    const linked = join(workRoot, 'why-linked');
    git(repo, 'worktree', 'add', '-q', '--detach', linked);
    assert.equal(runJ(['-C', join(linked, 'hut'), ...args]).json.result.history, here.result.history);
    // a repository named by the environment and not by a .git entry above the root
    const away = join(workRoot, 'why-away');
    cpSync(hut, away, { recursive: true });
    assert.equal(runJ(['-C', away, ...args]).json.result.history, null);
    // The program removes every GIT_* variable before it calls git (CONCEPTION 4.2): a repository named by GIT_DIR
    // alone is none for it.
    const named = runJ(['-C', away, ...args], { env: { GIT_DIR: join(repo, '.git'), GIT_WORK_TREE: away } }).json;
    assert.equal(named.result.history, null);
    // the answer itself never depends on git
    const { history: _h1, ...withGit } = here.result;
    const { history: _h2, ...withoutGit } = runJ(['-C', away, ...args]).json.result;
    assert.deepEqual(withGit, withoutGit);
  });

  await test('configuration: an unknown key of an entry of verifiers is named in the sentence form of views and extensions', () => {
    const cfg = join(workRoot, 'verifier-unknown-key.json');
    writeFileSync(cfg, JSON.stringify({ verifiers: [{ id: 'no-secret', command: ['node', '--version'], retries: 2 }] }));
    const r = runJ(['-C', hut, '--config', cfg, 'check']);
    assert.equal(r.status, 2);
    assert.deepEqual(ref2(r.json.refusal), ['R07', 'unknown key']);
    assert.equal(r.json.refusal?.argument, `${cfg} verifiers[no-secret] has the unknown key retries; allowed: id, command, time_limit, timeout`);
  });

  await test('apply: lines of one change keep their order in a face, and each edit finds its line where the earlier edits left it (2.13)', { holds: ['B1.M02', 'B1.M07', 'B1.M29'] }, async () => {
    const applied = (name, lines) => {
      const dir = join(workRoot, `hut-order-${name}`);
      cpSync(hut, dir, { recursive: true });
      const change = writeChange(`order-${name}.change`, lines);
      const preview = proposeJ(dir, change).json;
      assert.equal(preview.refusal, null, name);
      const done = keepJ(dir, preview.result.witness, change).json;
      assert.equal(done.result.outcome, 'kept', name);
      assert.deepEqual(runJ(['-C', dir, 'check']).json.findings, [], `${name}: the folder written is valid`);
      return dir;
    };
    const titles = (text) => text.split('\n').filter((l) => l.startsWith('#'));
    const two = applied('two', [
      ['write', 'rule', 'reception#first-new-rule', '### First new rule\n\nOne.'],
      ['write', 'rule', 'reception#second-new-rule', '### Second new rule\n\nTwo.'],
    ]);
    assert.deepEqual(titles(readFileSync(join(two, 'reception', 'AGENTS.md'), 'utf8')), ['# Reception', '## Rules', '### When a price is quoted to a group', '### First new rule', '### Second new rule']);
    const dropped = applied('drop', [
      ['drop', 'reception#when-a-price-is-quoted-to-a-group'],
      ['write', 'rule', 'reception#new-rule', '### New rule\n\nThree.'],
    ]);
    assert.equal(readFileSync(join(dropped, 'reception', 'AGENTS.md'), 'utf8'), '# Reception\n\n## Rules\n\n### New rule\n\nThree.\n');
    const longer = applied('longer', [
      ['write', 'rule', 'reception#when-a-price-is-quoted-to-a-group', '### When a price is quoted to a group\nReplaces: ..#when-a-price-is-quoted\n\nQuote per person.\n\nSay the total too.'],
      ['write', 'rule', 'reception#new-rule', '### New rule\n\nThree.'],
    ]);
    assert.ok(readFileSync(join(longer, 'reception', 'AGENTS.md'), 'utf8').endsWith('Quote per person.\n\nSay the total too.\n\n### New rule\n\nThree.\n'), 'the new rule goes below the whole rule rewritten');
    const set = applied('set', [
      ['set', '.#when-a-price-is-quoted', 'Applies to', 'prices.md'],
      ['write', 'rule', '.#new-rule', '### New rule\n\nFour.'],
    ]);
    assert.ok(readFileSync(join(set, 'AGENTS.md'), 'utf8').endsWith('May be replaced.\nApplies to: prices.md\n\nUse [Prices](prices.md).\n\n### New rule\n\nFour.\n'));
    // a new section stands where the face orders it: Rules above Ways of working
    const desk = join(workRoot, 'hut-order-desk');
    cpSync(hut, desk, { recursive: true });
    mkdirSync(join(desk, 'desk'));
    writeFileSync(join(desk, 'desk', 'AGENTS.md'), '# Desk\n\n## Ways of working\n\n### Take a call\nUse when: the phone rings.\n\n1. Answer.\n');
    await agreeCopy(desk);
    const deskChange = writeChange('order-desk.change', [['write', 'rule', 'desk#when-the-line-is-busy', '### When the line is busy\n\nCall back.']]);
    const deskPreview = proposeJ(desk, deskChange).json;
    assert.equal(keepJ(desk, deskPreview.result.witness, deskChange).json.result.outcome, 'kept');
    assert.deepEqual(titles(readFileSync(join(desk, 'desk', 'AGENTS.md'), 'utf8')), ['# Desk', '## Rules', '### When the line is busy', '## Ways of working', '### Take a call']);
    // a rule with no part before # is refused with the form expected
    const noPart = proposeJ(hut, '-', { input: JSON.stringify(['write', 'rule', '#when-a-group-books', '### When a group books\n\nX.']) + '\n' }).json;
    assert.deepEqual(ref2(noPart.refusal), ['R05', 'no container']);
    assert.equal(noPart.refusal?.argument, '1 (no part ""; the root is the part ".", as in ".#when-a-group-books")');
  });

  // A folder that holds a part, a skill folder with a tool, rules and ways of working written as headings, a table,
  // and a reference of each use to them, each in the spelling of the table: what `move` carries (program §2.13,
  // References follow).
  const lodgeFiles = {
    'AGENTS.md': '# Lodge\nBASE: 2.0.\n\nSee [the kitchen](kitchen/AGENTS.md) and [pricing](kitchen/pricing/SKILL.md).\n\n## Rules\n\n### Be kind\n\nAlways. See [Wash hands](kitchen/AGENTS.md#wash-hands).\n\n### Be exact\nMay be replaced.\n\nCheck with [Count beds](#count-beds).\n\n## Ways of working\n\n### Count beds\nUse when: someone asks how many beds are free.\n\n1. Read [Beds](policy.md#beds) and the row [small](policy.md#rooms[small]).\n2. Use the [tool](kitchen/pricing/SKILL.md#tool-sum).\n',
    'kitchen/AGENTS.md': '# Kitchen\n\n## Rules\n\n### Wash hands\nReplaces: ..#be-exact\n\nBefore service. See [Be kind](../AGENTS.md#be-kind).\n\n## Ways of working\n\n### Cook dinner\nUse when: dinner is due.\n\n1. Follow [Wash hands](#wash-hands) and [Count beds](../AGENTS.md#count-beds).\n2. Price with [pricing](pricing/SKILL.md).\n',
    'kitchen/pricing/SKILL.md': '---\nname: pricing\ndescription: pricing a dinner.\n---\n# Pricing\n\n1. Read [Beds](../../policy.md#beds).\n\n## Tool: sum\nConnector: adder\nInput: a, number\n',
    'policy.md': '# Policy\n\n## Beds\n\nTwelve beds. See [Rooms](#rooms).\n\n## Rooms\nTable: Room\n\n| Room | Beds |\n|---|---|\n| small | 4 |\n| large | 8 |\n',
    'notes.md': '# Notes\n',
    'archive/old.txt': 'old\n',
  };
  const lodge = (name, { agreed = true } = {}) => {
    const dir = join(workRoot, name);
    for (const [path, text] of Object.entries(lodgeFiles)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    assert.deepEqual(runJ(['-C', dir, 'check']).json.findings, [], 'the lodge fixture is valid and has no notice');
    // agreed, so that a proposal names the files of its change alone; a case on the first keep asks for none
    if (agreed) agreeCopy(dir);
    return dir;
  };
  const changeText = (edits) => edits.map((e) => JSON.stringify(e)).join('\n') + '\n';
  const preview = (/** @type {string} */ dir, /** @type {any} */ edits) => proposeJ(dir, '-', { input: changeText(edits) }).json;
  /** Show a change, keep it with the witness of its print, and return the result of the print. */
  const written = (dir, edits) => {
    const shown = preview(dir, edits);
    assert.equal(shown.refusal, null, `${JSON.stringify(edits)} is refused: ${JSON.stringify([shown.refusal, shown.findings])}`);
    assert.equal(shown.result.refused, null, `${JSON.stringify(edits)}: keep would be refused: ${shown.result.refused}`);
    const done = keepJ(dir, shown.result.witness, '-', { input: changeText(edits) }).json;
    assert.equal(done.result?.outcome, 'kept', JSON.stringify(done.refusal));
    assert.deepEqual(runJ(['-C', dir, 'check']).json.findings, [], `${JSON.stringify(edits)}: the folder written is valid, and every reference names what it named`);
    return shown.result;
  };
  /**
   * Keep a change, then read each reference it rewrote, `[file:line, as before, as after]`, on its line of the folder
   * written: the print of `change` shows them in its patch, and the files hold them.
   */
  const writtenAndRewrote = (/** @type {string} */ dir, /** @type {any} */ edits, /** @type {any} */ rewrites) => {
    written(dir, edits);
    for (const [at, before, after] of rewrites) {
      const cut = at.lastIndexOf(':');
      const line = readFileSync(join(dir, at.slice(0, cut)), 'utf8').split('\n')[Number(at.slice(cut + 1)) - 1] ?? '';
      assert.ok(line.includes(`](${after})`) || line.endsWith(`: ${after}`), `${at}: ${before} is not rewritten as ${after}: ${line}`);
    }
  };

  await test('apply: references follow a part, a skill folder and a thing written as a heading that moves, each in the spelling of the table (2.13)', { holds: ['B1.M06'] }, () => {
    // a part below a new folder: the references in its files are read from another folder, and a tool of a skill
    // folder below it is named through the skill file where it stands now
    const part = lodge('lodge-part');
    const start = runJ(['-C', part, 'check']).json.digest;
    writtenAndRewrote(part, [['move', 'kitchen', 'house/kitchen']], [
      ['AGENTS.md:10', 'kitchen/AGENTS.md#wash-hands', 'house/kitchen/AGENTS.md#wash-hands'],
      ['AGENTS.md:23', 'kitchen/pricing/SKILL.md#tool-sum', 'house/kitchen/pricing/SKILL.md#tool-sum'],
      ['AGENTS.md:4', 'kitchen/pricing/SKILL.md', 'house/kitchen/pricing/SKILL.md'],
      ['AGENTS.md:4', 'kitchen/AGENTS.md', 'house/kitchen/AGENTS.md'],
      ['house/kitchen/AGENTS.md:15', '../AGENTS.md#count-beds', '../../AGENTS.md#count-beds'],
      ['house/kitchen/AGENTS.md:6', '..#be-exact', '../..#be-exact'],
      ['house/kitchen/AGENTS.md:8', '../AGENTS.md#be-kind', '../../AGENTS.md#be-kind'],
      ['house/kitchen/pricing/SKILL.md:7', '../../policy.md#beds', '../../../policy.md#beds'],
    ]);
    // there and back: every reference was in the spelling of the table, so the first state digest comes again
    written(part, [['move', 'house/kitchen', 'kitchen']]);
    assert.equal(runJ(['-C', part, 'check']).json.digest, start);

    // a skill folder to the root: its own references, and the link of the part it left
    writtenAndRewrote(lodge('lodge-skill'), [['move', 'kitchen/pricing', 'pricing']], [
      ['AGENTS.md:23', 'kitchen/pricing/SKILL.md#tool-sum', 'pricing/SKILL.md#tool-sum'],
      ['AGENTS.md:4', 'kitchen/pricing/SKILL.md', 'pricing/SKILL.md'],
      ['kitchen/AGENTS.md:16', 'pricing/SKILL.md', '../pricing/SKILL.md'],
      ['pricing/SKILL.md:7', '../../policy.md#beds', '../policy.md#beds'],
    ]);

    // a rule to the root: the references written in its lines go with them, a field like a link
    writtenAndRewrote(lodge('lodge-rule'), [['move', 'kitchen#wash-hands', '.#wash-hands']], [
      ['AGENTS.md:10', 'kitchen/AGENTS.md#wash-hands', '#wash-hands'],
      ['AGENTS.md:18', '..#be-exact', '.#be-exact'],
      ['AGENTS.md:20', '../AGENTS.md#be-kind', '#be-kind'],
      ['kitchen/AGENTS.md:10', '#wash-hands', '../AGENTS.md#wash-hands'],
    ]);

    // a way of working to a part: a row is kept as written
    writtenAndRewrote(lodge('lodge-way'), [['move', 'count-beds', 'kitchen/count-beds']], [
      ['AGENTS.md:15', '#count-beds', 'kitchen/AGENTS.md#count-beds'],
      ['kitchen/AGENTS.md:15', '../AGENTS.md#count-beds', '#count-beds'],
      ['kitchen/AGENTS.md:21', 'policy.md#rooms[small]', '../policy.md#rooms[small]'],
      ['kitchen/AGENTS.md:21', 'policy.md#beds', '../policy.md#beds'],
      ['kitchen/AGENTS.md:22', 'kitchen/pricing/SKILL.md#tool-sum', 'pricing/SKILL.md#tool-sum'],
    ]);

    // a passage and a table to another file
    writtenAndRewrote(lodge('lodge-passage'), [['move', 'policy.md#beds', 'notes.md#beds']], [
      ['AGENTS.md:22', 'policy.md#beds', 'notes.md#beds'],
      ['kitchen/pricing/SKILL.md:7', '../../policy.md#beds', '../../notes.md#beds'],
      ['notes.md:5', '#rooms', 'policy.md#rooms'],
    ]);
    writtenAndRewrote(lodge('lodge-table'), [['move', 'policy.md#rooms', 'notes.md#rooms']], [
      ['AGENTS.md:22', 'policy.md#rooms[small]', 'notes.md#rooms[small]'],
      ['policy.md:5', '#rooms', 'notes.md#rooms'],
    ]);
  });

  await test('apply: several things moved in one change, and a thing moved with a write, a set or a row on it, are carried out where they stand afterwards (2.13)', { holds: ['B1.M06', 'B1.M29'] }, () => {
    // three things written as headings leave for three files, and each reference is found on its line of the state before
    const several = lodge('lodge-several');
    writtenAndRewrote(several, [['move', '.#be-kind', 'kitchen#be-kind'], ['move', 'count-beds', 'kitchen/count-beds'], ['move', 'policy.md#beds', 'notes.md#beds']], [
      ['AGENTS.md:11', '#count-beds', 'kitchen/AGENTS.md#count-beds'],
      ['kitchen/AGENTS.md:12', 'kitchen/AGENTS.md#wash-hands', '#wash-hands'],
      ['kitchen/AGENTS.md:19', '../AGENTS.md#count-beds', '#count-beds'],
      ['kitchen/AGENTS.md:25', 'policy.md#rooms[small]', '../policy.md#rooms[small]'],
      ['kitchen/AGENTS.md:25', 'policy.md#beds', '../notes.md#beds'],
      ['kitchen/AGENTS.md:26', 'kitchen/pricing/SKILL.md#tool-sum', 'pricing/SKILL.md#tool-sum'],
      ['kitchen/AGENTS.md:8', '../AGENTS.md#be-kind', '#be-kind'],
      ['kitchen/pricing/SKILL.md:7', '../../policy.md#beds', '../../notes.md#beds'],
      ['notes.md:5', '#rooms', 'policy.md#rooms'],
    ]);

    // a rule moved and written in one change gets the text and the place
    const both = lodge('lodge-move-write');
    written(both, [['move', '.#be-kind', 'kitchen#be-kind'], ['write', 'rule', '.#be-kind', '### Be kind\n\nMoved and rewritten.']]);
    assert.ok(!readFileSync(join(both, 'AGENTS.md'), 'utf8').includes('Be kind'));
    assert.ok(readFileSync(join(both, 'kitchen', 'AGENTS.md'), 'utf8').includes('Before service. See [Be kind](#be-kind).\n\n### Be kind\n\nMoved and rewritten.\n\n## Ways of working\n'));

    // a file and a part move, and the edits that name what they hold by its address before are made where it is now
    const many = lodge('lodge-many');
    written(many, [
      ['move', 'policy.md', 'rules/policy.md'], ['set', 'policy.md', 'meta.owner', 'warden'], ['set', 'policy.md#beds', 'Due', '2027-05-05'],
      ['row', 'policy.md#rooms', 'small', '6'], ['move', 'kitchen', 'galley'], ['set', 'kitchen', 'title', 'Galley'],
      ['set', 'kitchen#wash-hands', 'Due', '2027-01-01'], ['set', 'kitchen/pricing', 'description', 'Totals.'],
      ['convert', 'kitchen/cook-dinner', 'skill'], ['write', 'rule', 'galley#greet', '### Greet\n\nSay hello.'],
    ]);
    assert.equal(readFileSync(join(many, 'rules', 'policy.md'), 'utf8'), '---\nowner: warden\n---\n# Policy\n\n## Beds\nDue: 2027-05-05\n\nTwelve beds. See [Rooms](#rooms).\n\n## Rooms\nTable: Room\n\n| Room | Beds |\n|---|---|\n| small | 6 |\n| large | 8 |\n');
    assert.ok(!existsSync(join(many, 'policy.md')) && !existsSync(join(many, 'kitchen')), 'nothing is left or made at the old paths');
    assert.equal(readFileSync(join(many, 'galley', 'AGENTS.md'), 'utf8'), '# Galley\n\n## Rules\n\n### Wash hands\nReplaces: ..#be-exact\nDue: 2027-01-01\n\nBefore service. See [Be kind](../AGENTS.md#be-kind).\n\n### Greet\n\nSay hello.\n\n## Ways of working\n');
    assert.equal(readFileSync(join(many, 'galley', 'cook-dinner', 'SKILL.md'), 'utf8'), '---\nname: cook-dinner\ndescription: dinner is due.\n---\n# Cook dinner\n\n1. Follow [Wash hands](../AGENTS.md#wash-hands) and [Count beds](../../AGENTS.md#count-beds).\n2. Price with [pricing](../pricing/SKILL.md).\n');
    assert.ok(readFileSync(join(many, 'galley', 'pricing', 'SKILL.md'), 'utf8').startsWith('---\nname: pricing\ndescription: Totals.\n---\n'));

    // a file written whole and moved in one change gets the text and the place
    const whole = lodge('lodge-whole');
    written(whole, [['move', 'notes.md', 'log/notes.md'], ['write', 'file', 'notes.md', '# Notes\n\nA line.']]);
    assert.equal(readFileSync(join(whole, 'log', 'notes.md'), 'utf8'), '# Notes\n\nA line.\n');
    assert.ok(!existsSync(join(whole, 'notes.md')));

    // a move onto a place that a drop of the same change vacates: what was dropped leaves, what moved stays
    const onto = lodge('lodge-onto');
    written(onto, [['drop', 'notes.md'], ['move', 'policy.md', 'notes.md']]);
    assert.equal(readFileSync(join(onto, 'notes.md'), 'utf8'), lodgeFiles['policy.md']);
    assert.ok(!existsSync(join(onto, 'policy.md')));
  });

  await test('apply: a set on a folder that is no part, and a write on a thing of another kind than given, are R05 other kind (2.13)', () => {
    const dir = lodge('lodge-kind');
    for (const edit of [
      ['set', 'archive', 'Due', '2027-01-01'],
      ['set', 'archive', 'title', 'Old things'],
      ['set', 'archive', 'meta.owner', 'warden'],
      ['write', 'rule', 'archive/old.txt', '### Old.txt\n\nKeep.'],
      ['write', 'rule', 'count-beds', '### Count beds\n\nCount.'],
      ['write', 'passage', 'kitchen#wash-hands', '### Wash hands\n\nAlways.'],
      ['write', 'file', 'kitchen', '# Kitchen'],
      ['write', 'way of working', 'kitchen/pricing', '### Pricing\nUse when: a price is asked.\n\n1. Price.'],
    ]) {
      const j = preview(dir, [edit]);
      assert.equal(j.exit, 2, JSON.stringify(edit));
      assert.deepEqual(j.refusal, refObj('R05', 'other kind', catalog.get('R05 other kind'), '1'), JSON.stringify(edit));
    }
    // the kind given is the kind of the thing: a table is a passage, a skill folder is written as a skill
    for (const edit of [
      ['write', 'passage', 'policy.md#rooms', '## Rooms\nTable: Room\n\n| Room | Beds |\n|---|---|\n| small | 4 |'],
      ['write', 'skill', 'kitchen/pricing', '---\nname: pricing\ndescription: pricing a dinner.\n---\n# Pricing\n\n1. Price.\n\n## Tool: sum\nConnector: adder\nInput: a, number'],
      ['write', 'part', 'archive', '# Archive\n\nOld things.'],
    ]) assert.equal(preview(dir, [edit]).refusal, null, JSON.stringify(edit));
  });

  await test('apply: a tool that is dropped loses its lines, and its skill folder becomes a heading in the same change (2.13)', { holds: ['B1.M11'] }, () => {
    const noLink = ['replace', 'AGENTS.md', '\n2. Use the [tool](kitchen/pricing/SKILL.md#tool-sum).', ''];
    const alone = lodge('lodge-tool');
    assert.deepEqual(written(alone, [['drop', 'kitchen/pricing#tool-sum'], noLink]).files.map((f) => f.path), ['AGENTS.md', 'kitchen/pricing/SKILL.md']);
    assert.equal(readFileSync(join(alone, 'kitchen', 'pricing', 'SKILL.md'), 'utf8'), '---\nname: pricing\ndescription: pricing a dinner.\n---\n# Pricing\n\n1. Read [Beds](../../policy.md#beds).\n');
    // a reference left to the tool is named by the refusal, as it is written
    // (the print says that keep would refuse the new fault, and keep refuses it with the fault and its line)
    const leftDir = lodge('lodge-tool-left');
    const left = preview(leftDir, [['drop', 'kitchen/pricing#tool-sum']]);
    assert.equal(left.result.refused, 'new fault');
    assert.deepEqual(left.result.findings.gained.map((f) => [f.place, f.code, f.argument]), [['AGENTS.md:23', 'E302', 'kitchen/pricing/SKILL.md#tool-sum']]);
    const leftKept = keepJ(leftDir, left.result.witness, '-', { input: changeText([['drop', 'kitchen/pricing#tool-sum']]) }).json;
    assert.deepEqual(ref2(leftKept.refusal), ['R05', 'new fault']);
    assert.equal(leftKept.refusal?.argument, 'E302 AGENTS.md:23');

    const heading = lodge('lodge-tool-heading');
    assert.deepEqual(preview(heading, [['convert', 'kitchen/pricing', 'heading']]).refusal, refObj('R05', 'tools remain', catalog.get('R05 tools remain'), '1'));
    writtenAndRewrote(heading, [['drop', 'kitchen/pricing#tool-sum'], ['convert', 'kitchen/pricing', 'heading'], noLink], [
      ['AGENTS.md:4', 'kitchen/pricing/SKILL.md', 'kitchen/AGENTS.md#pricing'],
      ['kitchen/AGENTS.md:16', 'pricing/SKILL.md', '#pricing'],
      ['kitchen/AGENTS.md:21', '../../policy.md#beds', '../policy.md#beds'],
    ]);
    const face = readFileSync(join(heading, 'kitchen', 'AGENTS.md'), 'utf8');
    assert.ok(face.endsWith('2. Price with [pricing](#pricing).\n\n### Pricing\nUse when: pricing a dinner.\n\n1. Read [Beds](../policy.md#beds).\n'), face);
    assert.ok(!face.includes('Tool: sum') && !existsSync(join(heading, 'kitchen', 'pricing')));
  });

  // A keep that cannot be carried out leaves the folder as it was (consent law 8), and the same witness keeps it once
  // the cause is gone; a file that cannot be placed after the agreement is said by name (Part 1, I.5.8, steps 3 to 5).
  await test('keep: bytes where a file of the change goes are R05 also changed on the disk and leave the folder as it was; a file that cannot be placed is kept, not placed, by name', { holds: ['B1.M04'] }, () => {
    // The change makes a file in a new folder, changes two files, removes the only file of a folder, and writes
    // last, in the order of the paths, the file whose step fails.
    const edits = [
      ['write', 'file', 'a-new/first.md', '# First\n'], ['replace', 'policy.md', 'Twelve beds', 'Ten beds'], ['drop', 'archive'],
      ['write', 'rule', 'kitchen#greet', '### Greet\n\nSay hello.'], ['write', 'file', 'zz-last.md', '# Last\n'],
    ];
    const shownOn = (/** @type {string} */ dir) => {
      const shown = preview(dir, edits);
      assert.equal(shown.refusal, null);
      assert.deepEqual(shown.result.files.map((f) => f.path), ['a-new/first.md', 'archive/old.txt', 'kitchen/AGENTS.md', 'policy.md', 'zz-last.md']);
      return shown;
    };
    const written = (/** @type {string} */ dir) => readFileSync(join(dir, 'policy.md'), 'utf8').includes('Ten beds') && existsSync(join(dir, 'a-new', 'first.md')) && existsSync(join(dir, 'zz-last.md')) && !existsSync(join(dir, 'archive'));
    // A folder with no file stands where the last file goes: bytes on the disk that are neither in force nor shown.
    const taken = lodge('lodge-rollback-taken');
    const shown = shownOn(taken);
    mkdirSync(join(taken, 'zz-last.md'));
    const before = treeOf(taken);
    const failed = keepJ(taken, shown.result.witness, '-', { input: changeText(edits) });
    assert.equal(failed.status, 2, failed.stdout);
    assert.deepEqual(failed.json.refusal, refObj('R05', 'also changed on the disk', catalog.get('R05 also changed on the disk'), 'zz-last.md'));
    assert.deepEqual(treeOf(taken), before, 'the folder after the keep refused is the folder before it');
    rmSync(join(taken, 'zz-last.md'), { recursive: true });
    const done = keepJ(taken, shown.result.witness, '-', { input: changeText(edits) }).json;
    assert.equal(done.result?.outcome, 'kept', JSON.stringify(done.refusal));
    assert.deepEqual(runJ(['-C', taken, 'check']).json.findings, []);
    assert.ok(written(taken), 'the change shown is written with the same witness');
    // A sub-folder that cannot be written: the change is agreed, every other file is placed, and the one that is not
    // is named. Where the system lets this user write in a folder whatever its mode, the case above stands alone.
    if (permissionBitsBind()) {
      const locked = lodge('lodge-rollback-locked');
      const lockedShown = shownOn(locked);
      chmodSync(join(locked, 'kitchen'), 0o555);
      try {
        const r = keepJ(locked, lockedShown.result.witness, '-', { input: changeText(edits) });
        assert.equal(r.status, 1, r.stdout);
        assert.equal(r.json.result.outcome, 'kept; not placed');
        assert.deepEqual(r.json.result.not_placed.map((n) => n.path), ['kitchen/AGENTS.md']);
      } finally {
        chmodSync(join(locked, 'kitchen'), 0o755);
      }
      assert.ok(written(locked) && !readFileSync(join(locked, 'kitchen', 'AGENTS.md'), 'utf8').includes('Greet'), 'the other files are placed, the one named is not');
      const head = runJ(['-C', locked, 'check']).json.head.find((h) => h.id === 'not-yet-agreed');
      assert.deepEqual(head?.arguments.slice(0, 2), ['1', 'kitchen/AGENTS.md'], 'the file not placed differs from the agreed state, and check says so');
    }
  });

  // A lock that cannot be taken is no defect of the program. The lock of the agreed state, `kept.lock`, lies in the side
  // store, `.base/` at a root outside git. A side store that is a symbolic link is refused as unsafe; one that cannot be
  // made is R04 not read with its path; either way nothing is written (Part 1, I.5.8, step 1). The folder has no agreed
  // state yet, so that its first keep makes the side store.
  await test('keep: a side store of the agreed state that cannot be trusted or made refuses the keep, and nothing is written', { holds: ['B1.M04'] }, () => {
    const dir = lodge('lodge-lock', { agreed: false });
    const edits = [['replace', 'policy.md', 'Twelve beds', 'Ten beds']];
    const witness = preview(dir, edits).result.witness;
    const write = () => keepJ(dir, witness, '-', { input: changeText(edits) });
    const side = join(dir, '.base');
    writeFileSync(side, 'a file\n');
    const asFile = write();
    assert.equal(asFile.status, 3, `a file where the side store goes: ${asFile.stdout}`);
    assert.deepEqual(ref2(asFile.json.refusal), ['R04', 'not read']);
    assert.ok(String(asFile.json.refusal?.argument).startsWith(join(realpathSync.native(dir), '.base')), `the path of the side store: ${asFile.json.refusal?.argument}`);
    assert.equal(readFileSync(join(dir, 'policy.md'), 'utf8'), lodgeFiles['policy.md'], 'a file where the side store goes');
    rmSync(side);
    mkdirSync(join(workRoot, 'side-elsewhere'));
    symlinkSync(join(workRoot, 'side-elsewhere'), side);
    const asLink = write();
    assert.equal(asLink.status, 2, `a symbolic link where the side store goes: ${asLink.stdout}`);
    assert.deepEqual(ref2(asLink.json.refusal), ['R05', 'unsafe kept state']);
    assert.equal(asLink.json.refusal?.argument, '.base');
    assert.equal(readFileSync(join(dir, 'policy.md'), 'utf8'), lodgeFiles['policy.md'], 'a symbolic link where the side store goes');
    assert.deepEqual(readdirSync(join(workRoot, 'side-elsewhere')), [], 'nothing is written through the link');
  });

  // The message of R04 `not read` speaks of reading, so a write that the system refuses says in its hint that the path
  // could not be written, for an export as for any path a call names. `keep` tests the disk and the root before any
  // write, on the command line and on the server alike: bytes where a file goes are R05 `also changed on the disk`, a
  // root that cannot be written R05 `read-only`, and a side store that cannot be trusted R05 `unsafe kept state`; none
  // is a failed write, and none has a hint (Part 1, I.5.8, steps 1 and 3; program §2.4, The refusal register).
  await test('keep: a path or a root that cannot be written is refused before any write, the same on the command line and on the server; an export that cannot be written is R04 not read with the hint not written', { holds: ['B1.M04', 'B1.M15'] }, async () => {
    const hint = catalog.get('hint not written');
    const edits = [['write', 'file', 'zz-last.md', '# Last\n']];
    const refusedWithHint = (r, path, name) => {
      assert.equal(r.status, 3, `${name}: ${r.stdout}`);
      assert.deepEqual(r.json.refusal, refObj('R04', 'not read', catalog.get('R04 not read'), path), name);
      assert.deepEqual(r.json.result, { hint }, name);
    };
    const refusedBeforeWrite = (/** @type {any} */ r, /** @type {string[]} */ [code, cause, argument], /** @type {string} */ name) => {
      assert.equal(r.exit, 2, `${name}: ${JSON.stringify(r.refusal)}`);
      assert.deepEqual([r.refusal?.code, r.refusal?.cause, r.refusal?.argument], [code, cause, argument], name);
      assert.equal(r.result, null, `${name}: no failed write, no hint`);
    };
    // A folder stands where the file goes, on every system, whoever runs it: bytes on the disk that are neither in
    // force nor shown, refused before any write.
    const taken = lodge('lodge-hint-taken');
    const witness = preview(taken, edits).result.witness;
    mkdirSync(join(taken, 'zz-last.md'));
    const args = ['-C', taken, 'keep', witness, '--edits', '-'];
    refusedBeforeWrite(runJ(args, { input: changeText(edits) }).json, ['R05', 'also changed on the disk', 'zz-last.md'], 'a folder where a file goes');
    const asText = run(args, { input: changeText(edits) });
    assert.equal(asText.status, 2);
    assert.ok(!asText.stdout.includes('hint:'), asText.stdout);
    assert.equal(asText.stderr, `refused: R05 also changed on the disk: ${catalog.get('R05 also changed on the disk')} zz-last.md\n`);
    await withServer(['-C', taken, 'serve', '--write'], async (call) => {
      const shownThere = await call('change', { edits: changeText(edits) });
      refusedBeforeWrite(await call('keep', { witness: shownThere.result.witness, edits: changeText(edits) }), ['R05', 'also changed on the disk', 'zz-last.md'], 'a folder where a file goes, on the server');
    });
    // A root with no agreed state yet that this user may not write in: its side store cannot be made, the keep is
    // refused before any lock, and nothing is written. Where the system lets this user write in a folder whatever its
    // mode, the case above stands alone.
    if (permissionBitsBind()) {
      const readOnly = lodge('lodge-hint-read-only', { agreed: false });
      const shown = preview(readOnly, edits).result.witness;
      chmodSync(readOnly, 0o555);
      try {
        const here = keepJ(readOnly, shown, '-', { input: changeText(edits) }).json;
        assert.deepEqual(ref2(here.refusal), ['R05', 'read-only'], `a root that cannot be written: ${JSON.stringify(here.refusal)}`);
        assert.equal(here.result, null);
        assert.ok(!existsSync(join(readOnly, 'zz-last.md')), 'nothing is written');
        await withServer(['-C', readOnly, 'serve', '--write'], async (call) => {
          const shownThere = await call('change', { edits: changeText(edits) });
          const there = await call('keep', { witness: shownThere.result.witness, edits: changeText(edits) });
          assert.deepEqual(ref2(there.refusal), ['R05', 'read-only'], `a root that cannot be written, on the server: ${JSON.stringify(there.refusal)}`);
        });
      } finally {
        chmodSync(readOnly, 0o755);
      }
    }
    // A file that the call names and that is no file of a change: a file stands where its folder would be made. The
    // report of check is `check --json` since 2.0: `--report` is R01 unknown word, and nothing is tried.
    const noFolder = join(workRoot, 'a-file-where-a-folder-goes');
    writeFileSync(noFolder, 'a file\n');
    const report = join(noFolder, 'report.json');
    assert.deepEqual(ref2(runJ(['-C', taken, 'check', '--report', report]).json.refusal), ['R01', 'unknown word'], 'check --report is withdrawn in 2.0');
    const page = join(noFolder, 'page.html');
    refusedWithHint(runJ(['-C', taken, 'serve', '--export', page]), page, 'an export that cannot be written');
    rmSync(join(taken, 'zz-last.md'), { recursive: true });
    // The side store of the folder goes, so that a link can stand in its place.
    rmSync(join(taken, '.base'), { recursive: true, force: true });
    mkdirSync(join(workRoot, 'side-elsewhere-no-hint'));
    symlinkSync(join(workRoot, 'side-elsewhere-no-hint'), join(taken, '.base'));
    refusedBeforeWrite(runJ(args, { input: changeText(edits) }).json, ['R05', 'unsafe kept state', '.base'], 'a side store that cannot be trusted');
  });

  // The program run with a module loaded first that makes chosen renames or links fail as the system would (EACCES,
  // with its syscall) and logs every rename, link and unlink in the order made: the only portable way to make a step
  // of the keep fail. `faults` lists [syscall, end of the source, end of the target] triples.
  const faultyFs = join(workRoot, 'faulty-fs.mjs');
  writeFileSync(faultyFs, [
    "import fs from 'node:fs';",
    "import { syncBuiltinESMExports } from 'node:module';",
    "const plan = JSON.parse(process.env.BASE_TEST_FS_FAULTS);",
    'const log = [];',
    'const { renameSync, linkSync, unlinkSync, writeFileSync } = fs;',
    // The paths are logged and matched with `/`, whatever the separator of the system.
    "const slashed = (p) => String(p).replaceAll('\\\\', '/');",
    "const refused = (syscall, from) => Object.assign(new Error(`EACCES: permission denied, ${syscall} '${from}'`), { code: 'EACCES', syscall, path: String(from) });",
    'const faulty = (syscall, real) => (from, to) => {',
    "  log.push([syscall, slashed(from), slashed(to)]);",
    '  if (plan.faults.some(([s, f, t]) => s === syscall && slashed(from).endsWith(f) && slashed(to).endsWith(t))) throw refused(syscall, from);',
    '  return real(from, to);',
    '};',
    "fs.renameSync = faulty('rename', renameSync);",
    "fs.linkSync = faulty('link', linkSync);",
    "fs.unlinkSync = (path) => { log.push(['unlink', slashed(path)]); return unlinkSync(path); };",
    'syncBuiltinESMExports();',
    "process.on('exit', () => writeFileSync(plan.log, JSON.stringify(log)));",
  ].join('\n') + '\n');
  const runFaulty = (args, { input, faults = [], log }) => {
    const r = bounded(spawnSync(process.execPath, ['--import', pathToFileURL(faultyFs).href, BASE_BIN, '--json', ...args], {
      input, encoding: 'utf8', env: { ...process.env, BASE_CONFIG: '', BASE_TEST_FS_FAULTS: JSON.stringify({ faults, log }) }, timeout: RUN_MS, killSignal: 'SIGKILL',
    }), args);
    let json;
    try {
      json = JSON.parse(r.stdout);
    } catch {
      throw new Error(`expected JSON on standard output (exit ${r.status}): ${r.stdout.slice(0, 300)} ${r.stderr.slice(0, 300)}`);
    }
    return { status: r.status, json, log: JSON.parse(readFileSync(log, 'utf8')) };
  };
  const hutCopy = (name) => {
    const dir = join(workRoot, name);
    cpSync(join(BUILD, 'examples', 'mountain-hut'), dir, { recursive: true });
    return dir;
  };

  // A step of the placing fails (Part 1, I.5.8, step 5): the change is agreed, the other files are placed, and the
  // file whose link failed is named as not placed. Consent law 8: the path keeps bytes someone can name, the old ones
  // or the new ones, never none; no staging folder is left in the root, and no byte of the keep stays aside.
  await test('keep: a placing that fails is kept, not placed, by name; the path keeps its old bytes or its new ones, and nothing is left aside', { holds: ['B1.M04'] }, async () => {
    const dir = hutCopy('hut-double-fault');
    await agreeCopy(dir);
    const edits = [['replace', 'policy.md', 'CHF 40 per bed', 'CHF 45 per bed'], ['replace', 'kitchen/AGENTS.md', 'evening half-board planning', 'evening half-board menus']];
    const policyBefore = readFileSync(join(dir, 'policy.md'), 'utf8');
    const shown = preview(dir, edits);
    assert.equal(shown.refusal, null, JSON.stringify(shown.refusal));
    // The files are placed in the order of their paths: kitchen/AGENTS.md, then policy.md, whose link fails.
    const r = runFaulty(['-C', dir, 'keep', shown.result.witness, '--edits', '-'], {
      input: changeText(edits), faults: [['link', '.n.policy.md', '/policy.md']], log: join(workRoot, 'double-fault.log.json'),
    });
    assert.equal(r.status, 1, JSON.stringify(r.json.refusal));
    assert.equal(r.json.result.outcome, 'kept; not placed');
    assert.deepEqual(r.json.result.not_placed.map((n) => n.path), ['policy.md']);
    assert.ok(readFileSync(join(dir, 'kitchen', 'AGENTS.md'), 'utf8').includes('evening half-board menus'), 'kitchen/AGENTS.md is placed');
    assert.ok(existsSync(join(dir, 'policy.md')), 'policy.md, whose link failed, keeps bytes: the old ones or the new ones');
    const policy = readFileSync(join(dir, 'policy.md'), 'utf8');
    assert.ok(policy === policyBefore || policy === policyBefore.replace('CHF 40 per bed', 'CHF 45 per bed'), policy);
    assert.ok(readdirSync(dir).every((n) => !n.startsWith('.base-tx-')), 'no staging folder is left in the root');
    const aside = join(dir, '.base', 'aside');
    assert.deepEqual(existsSync(aside) ? readdirSync(aside) : [], [], 'no byte of the keep stays aside');
  });

  // A part moved to a name that differs by case alone (Part 1, I.5.8, step 5): each path is moved aside before the new
  // bytes are linked on it, so that a file system that ignores case never unlinks a file just placed nor keeps the old
  // case. The order is read from the log of the renames, links and unlinks, on any system.
  await test('keep: move kitchen Kitchen never unlinks a file it placed, ends with the case it showed, and leaves the folder as agreed', { holds: ['B1.M27'] }, async () => {
    const dir = hutCopy('hut-case-move');
    await agreeCopy(dir);
    const kitchen = join(dir, 'kitchen');
    const filesBefore = readdirSync(kitchen).sort();
    const edits = [['move', 'kitchen', 'Kitchen']];
    const shown = preview(dir, edits);
    assert.equal(shown.refusal, null, JSON.stringify(shown.refusal));
    const r = runFaulty(['-C', dir, 'keep', shown.result.witness, '--edits', '-'], { input: changeText(edits), log: join(workRoot, 'case-move.log.json') });
    assert.equal(r.json.result?.outcome, 'kept', JSON.stringify(r.json.refusal));
    const root = realpathSync.native(dir).replaceAll('\\', '/');
    const inRoot = (p) => p.startsWith(`${root}/`) && !p.startsWith(`${root}/.base/`);
    const placed = r.log.filter(([op, , to]) => op === 'link' && inRoot(to)).map(([, , to]) => to);
    assert.ok(placed.some((p) => /\/Kitchen\/[^/]+$/.test(p)), `the links of the keep: ${JSON.stringify(r.log)}`);
    for (const p of placed) {
      const at = r.log.findIndex(([op, , to]) => op === 'link' && to === p);
      const removedAfter = r.log.slice(at + 1).some(([op, from]) => (op === 'unlink' && from.toLowerCase() === p.toLowerCase()) || (op === 'rename' && from.toLowerCase() === p.toLowerCase()));
      assert.ok(!removedAfter, `${p} is removed after it was placed: ${JSON.stringify(r.log)}`);
    }
    const names = readdirSync(dir);
    assert.ok(names.includes('Kitchen') && !names.includes('kitchen'), `the entries of the root: ${names.join(', ')}`);
    assert.deepEqual(readdirSync(join(dir, 'Kitchen')).sort(), filesBefore, 'the files of the part keep their names');
    // The folder is the agreed state it showed: a change asked now proposes nothing, and check finds no fault.
    const now = runJ(['-C', dir, 'change']).json;
    assert.deepEqual([now.result.witness, now.result.files], [null, []], JSON.stringify(now.result?.files));
    assert.deepEqual(runJ(['-C', dir, 'check']).json.findings.filter((f) => f.code.startsWith('E')), []);
    assert.ok(names.every((n) => !n.startsWith('.base-tx-')), 'no staging folder is left');
  });

  // A run store that cannot be made is a path that cannot be written (program §7, The run store): R04 not read with
  // the path given to --out and the hint not written, exit 3, and no run is kept anywhere.
  await test('the bench --out: a store that cannot be made is R04 not read with its path and the hint not written, exit 3', () => {
    const dir = hutCopy('hut-store-not-written');
    const aFile = join(workRoot, 'a-file-where-a-store-goes');
    writeFileSync(aFile, 'a file\n');
    const out = join(aFile, 'runs');
    const r = runJ(['-C', dir, '--out', out], { bin: BENCH });
    assert.equal(r.status, 3, r.stdout);
    assert.deepEqual(r.json.refusal, refObj('R04', 'not read', catalog.get('R04 not read'), out));
    assert.deepEqual(r.json.result, { hint: catalog.get('hint not written') });
    const asText = run(['-C', dir, '--out', out], { bin: BENCH });
    assert.equal(asText.status, 3);
    assert.equal(asText.stdout, `hint: ${catalog.get('hint not written')}\n`);
    assert.equal(asText.stderr, `refused: R04 not read: ${catalog.get('R04 not read')} ${out}\n`);
    assert.equal(readFileSync(aFile, 'utf8'), 'a file\n', 'the file named in the path is as it was');
  });

  // keepRun is the one writer of a run for the bench `--out` and for the simulation bench: run.json first, then its line
  // of index.jsonl, so that the list of runs never names a run whose run.json is not there.
  await test('keepRun: run.json then its index line, read back by runs; a run.json that cannot be written leaves the index without its line', () => {
    const store = join(workRoot, 'keep-run-store');
    openStore(store, 'keep-run-store');
    const blob = writeBlob(store, 'a trace\n');
    const first = { schema: 'base.run.v1', run_id: '20270519T080000Z_KEEPRUN1', items: [], blobs: { facts: blob } };
    const second = { schema: 'base.run.v1', run_id: '20270519T090000Z_KEEPRUN2', items: [], blobs: { facts: blob } };
    keepRun(store, first, { run_id: first.run_id, passed: 1, failed: 0 });
    keepRun(store, second, { run_id: second.run_id, passed: 0, failed: 1 });
    assert.equal(readFileSync(join(store, 'runs', first.run_id, 'run.json'), 'utf8'), JSON.stringify(first) + '\n', 'the bytes of run.json');
    assert.equal(
      readFileSync(join(store, 'index.jsonl'), 'utf8'),
      `${JSON.stringify({ run_id: first.run_id, passed: 1, failed: 0 })}\n${JSON.stringify({ run_id: second.run_id, passed: 0, failed: 1 })}\n`,
      'index.jsonl holds one line per run, in the order they were kept',
    );
    const listed = opRuns(store, {});
    assert.deepEqual(listed.runs.map((r) => r.run_id), [second.run_id, first.run_id], 'the runs listed, the latest first');
    const back = opRuns(store, { run_id: first.run_id }).run;
    assert.equal(JSON.stringify(back), JSON.stringify(first), 'the run read back by its id');
    assert.equal(Object.getPrototypeOf(back), null, 'the run read back is no object of the strict reader, which gives none a prototype');
    assert.equal(opRuns(store, { run_id: first.run_id, blob_sha256: blob }).blob.text, 'a trace\n', 'the blob the run names');

    // A file where the folder of the run goes: run.json cannot be written, and no line names the run.
    const third = { schema: 'base.run.v1', run_id: '20270519T100000Z_KEEPRUN3', items: [], blobs: {} };
    writeFileSync(join(store, 'runs', third.run_id), 'a file\n');
    const indexBefore = readFileSync(join(store, 'index.jsonl'), 'utf8');
    assert.throws(() => keepRun(store, third, { run_id: third.run_id }), /EEXIST|ENOTDIR/);
    assert.equal(readFileSync(join(store, 'index.jsonl'), 'utf8'), indexBefore, 'index.jsonl after a run.json that could not be written');
  });

  // The simulation bench opens its store before it plays anything: a store that cannot be made ends it with exit 2
  // and one sentence that names --out, and no simulation is played or reported.
  await test('sim --out: a store that cannot be made ends the bench with exit 2 and a sentence naming --out, before any simulation', () => {
    const aFile = join(workRoot, 'a-file-where-a-sim-store-goes');
    writeFileSync(aFile, 'a file\n');
    const out = join(aFile, 'runs');
    const r = spawnSync(process.execPath, [join(BUILD, 'simulations', 'run.mjs'), '--tier', '0', '--out', out], {
      cwd: BUILD, encoding: 'utf8', env: { ...process.env, BASE_CONFIG: '' }, timeout: 120000,
    });
    assert.equal(r.status, 2, `exit of simulations/run.mjs: ${r.stdout}${r.stderr}`);
    assert.equal(r.stderr, `--out ${out}: the run store could not be written (R04 not read).\n`);
    assert.doesNotMatch(r.stdout, /SIM-\d\d/, 'a simulation reported before the store was opened');
    assert.equal(readFileSync(aFile, 'utf8'), 'a file\n', 'the file named in the path is as it was');
  });

  // A file written whole (`write`) ends with one line feed, whether the text ends with one or not.
  await test('apply: a file, a skill file and a face written whole end with one line feed, with a text that ends with one or not (2.13)', { holds: ['B1.M02'] }, () => {
    const dir = lodge('lodge-line-feed');
    const skillText = '---\nname: sums\ndescription: adding.\n---\n# Sums\n\n1. Add.';
    written(dir, [
      ['write', 'file', 'one.md', '# One'], ['write', 'file', 'two.md', '# Two\n'], ['write', 'file', 'none.md', ''],
      ['write', 'skill', 'sums', skillText], ['write', 'skill', 'sums-two', skillText.replace(/sums/, 'sums-two') + '\n'],
      ['write', 'part', 'hall', '# Hall\n\nWhere people wait.'], ['write', 'part', 'yard', '# Yard\n\nWhere people leave.\n'],
    ]);
    const text = (...path) => readFileSync(join(dir, ...path), 'utf8');
    assert.deepEqual([text('one.md'), text('two.md'), text('none.md')], ['# One\n', '# Two\n', '\n']);
    assert.deepEqual([text('sums', 'SKILL.md'), text('sums-two', 'SKILL.md')], [skillText + '\n', skillText.replace(/sums/, 'sums-two') + '\n']);
    assert.deepEqual([text('hall', 'AGENTS.md'), text('yard', 'AGENTS.md')], ['# Hall\n\nWhere people wait.\n', '# Yard\n\nWhere people leave.\n']);
  });

  // A file written whole and an edit of a thing that the file held cannot stand together, whatever the order of their
  // lines (the cause `twice`); a new thing added to that file goes with it.
  await test('apply: a file written whole with an edit of a thing in it is R05 same target with the file, and a new thing goes with it (2.13)', () => {
    const dir = lodge('lodge-whole-twice');
    const policy = ['write', 'file', 'policy.md', '# Policy\n\n## Beds\n\nTen beds.\n'];
    const skill = ['write', 'skill', 'kitchen/pricing', '---\nname: pricing\ndescription: pricing a dinner.\n---\n# Pricing\n\n1. Price.'];
    for (const [edits, argument] of [
      [[policy, ['set', 'policy.md#beds', 'Due', '2027-01-01']], '2 policy.md'],
      [[['set', 'policy.md#beds', 'Due', '2027-01-01'], policy], '2 policy.md'],
      [[policy, ['row', 'policy.md#rooms', 'small', '5']], '2 policy.md'],
      [[policy, ['drop', 'policy.md#rooms']], '2 policy.md'],
      [[policy, ['write', 'passage', 'policy.md#beds', '## Beds\n\nNine beds.']], '2 policy.md'],
      [[['move', 'policy.md#beds', 'notes.md#beds'], policy], '2 policy.md'],
      [[skill, ['drop', 'kitchen/pricing#tool-sum']], '2 kitchen/pricing/SKILL.md'],
      [[['write', 'file', 'kitchen/AGENTS.md', '# Kitchen\n'], ['convert', 'kitchen/cook-dinner', 'skill']], '2 kitchen/AGENTS.md'],
    ]) {
      const j = preview(dir, edits);
      assert.equal(j.exit, 2, JSON.stringify(edits));
      assert.deepEqual(j.refusal, refObj('R05', 'same target', catalog.get('R05 same target'), argument), JSON.stringify(edits));
    }
    assert.ok(/names? the same thing/.test(catalog.get('R05 same target')) && /a file written whole with an edit of a thing in it/.test(catalog.get('R05 same target')), catalog.get('R05 same target'));
    // a set and a convert of one thing: the message says that two edits may name the same thing
    assert.deepEqual(preview(dir, [['set', 'kitchen/cook-dinner', 'Due', '2027-01-01'], ['convert', 'kitchen/cook-dinner', 'skill']]).refusal, refObj('R05', 'same target', catalog.get('R05 same target'), '2 kitchen/AGENTS.md'));
    written(dir, [['write', 'passage', 'policy.md#linen', '## Linen\n\nChanged weekly.'], ['write', 'file', 'policy.md', '# Policy\n\n## Beds\n\nTen beds.\n\n## Rooms\nTable: Room\n\n| Room | Beds |\n|---|---|\n| small | 4 |\n']]);
    assert.ok(readFileSync(join(dir, 'policy.md'), 'utf8').endsWith('| small | 4 |\n\n## Linen\n\nChanged weekly.\n'));
  });

  // A thing written as a heading that arrives in a file by `move` or `convert` is added as a new thing of its kind
  // is, below the last of its kind, and in a file that the same change makes.
  await test('apply: a heading that moves or comes back from a skill folder goes below the last of its kind, and into a file that the change makes (2.13)', () => {
    const titles = (dir, ...path) => readFileSync(join(dir, ...path), 'utf8').split('\n').filter((l) => /^#{1,3} /.test(l));
    const rule = lodge('lodge-below-rule');
    written(rule, [['move', 'kitchen#wash-hands', '.#wash-hands'], ['write', 'rule', '.#be-early', '### Be early\n\nFive minutes.']]);
    assert.deepEqual(titles(rule, 'AGENTS.md'), ['# Lodge', '## Rules', '### Be kind', '### Be exact', '### Wash hands', '### Be early', '## Ways of working', '### Count beds']);
    const way = lodge('lodge-below-way');
    written(way, [['move', 'count-beds', 'kitchen/count-beds']]);
    assert.deepEqual(titles(way, 'kitchen', 'AGENTS.md'), ['# Kitchen', '## Rules', '### Wash hands', '## Ways of working', '### Cook dinner', '### Count beds']);
    const back = lodge('lodge-below-back');
    written(back, [['convert', 'kitchen/cook-dinner', 'skill']]);
    written(back, [['convert', 'count-beds', 'skill']]);
    written(back, [['convert', 'kitchen/cook-dinner', 'heading']]);
    assert.deepEqual(titles(back, 'kitchen', 'AGENTS.md'), ['# Kitchen', '## Rules', '### Wash hands', '## Ways of working', '### Cook dinner']);
    const twoBack = lodge('lodge-below-two');
    written(twoBack, [['drop', 'kitchen/pricing#tool-sum'], ['convert', 'kitchen/pricing', 'heading'], ['replace', 'AGENTS.md', '\n2. Use the [tool](kitchen/pricing/SKILL.md#tool-sum).', '']]);
    assert.deepEqual(titles(twoBack, 'kitchen', 'AGENTS.md'), ['# Kitchen', '## Rules', '### Wash hands', '## Ways of working', '### Cook dinner', '### Pricing']);

    // a tool moves into a skill folder that a write of the same change makes, whatever the order of the lines
    const made = lodge('lodge-made');
    const sums = ['write', 'skill', 'kitchen/sums', '---\nname: sums\ndescription: adding.\n---\n# Sums\n\n1. Add.'];
    writtenAndRewrote(made, [['move', 'kitchen/pricing#tool-sum', 'kitchen/sums#tool-sum'], sums], [
      ['AGENTS.md:23', 'kitchen/pricing/SKILL.md#tool-sum', 'kitchen/sums/SKILL.md#tool-sum'],
    ]);
    assert.ok(readFileSync(join(made, 'kitchen', 'sums', 'SKILL.md'), 'utf8').endsWith('1. Add.\n\n## Tool: sum\nConnector: adder\nInput: a, number\n'));
    // a new thing whose file a later line of the change makes
    const later = lodge('lodge-later');
    written(later, [['write', 'passage', 'linen.md#sheets', '## Sheets\n\nWhite.'], ['write', 'file', 'linen.md', '# Linen']]);
    assert.equal(readFileSync(join(later, 'linen.md'), 'utf8'), '# Linen\n\n## Sheets\n\nWhite.\n');
    // a passage moves into a file that the same change writes whole: it is added to the text written
    const into = lodge('lodge-into-whole');
    written(into, [['move', 'policy.md#rooms', 'notes.md#rooms'], ['write', 'file', 'notes.md', '# Notes\n\nKept short.']]);
    assert.equal(readFileSync(join(into, 'notes.md'), 'utf8'), '# Notes\n\nKept short.\n\n## Rooms\nTable: Room\n\n| Room | Beds |\n|---|---|\n| small | 4 |\n| large | 8 |\n');
  });

  // The edits are tested in the order of their lines, each against the causes in the order of their table
  // (program §2.13, An edit that cannot be carried out).
  await test('apply: the first line that fails is refused, with the cause that the table lists first among those that fit (2.13)', { holds: ['B1.M25'] }, () => {
    const dir = lodge('lodge-order');
    const refusalOf = (edits) => preview(dir, edits).refusal;
    const text = '### Other\n\nText.';
    for (const [edits, cause, argument] of [
      // a second address of another form than the first
      [[['move', 'policy.md', '']], 'other kind', '1'],
      [[['move', 'policy.md', '#x']], 'other kind', '1'],
      [[['move', 'kitchen', '']], 'other kind', '1'],
      [[['move', 'kitchen', 'notes.md#kitchen']], 'other kind', '1'],
      [[['move', 'kitchen#wash-hands', 'wash-hands']], 'other kind', '1'],
      [[['move', 'kitchen#wash-hands', '#wash-hands']], 'no container', '1'],
      [[['move', 'kitchen/pricing#tool-sum', 'kitchen/sums#tool-sum']], 'no container', '1'],
      // names nothing, then kind, then twice, then target exists, slug, dot name, inside what is dropped, no container
      [[['replace', '.hidden/a.md', 'a', 'b']], 'no such target', '1 .hidden/a.md'],
      [[['pin', '.hidden']], 'no such target', '1 .hidden'],
      [[['replace', 'policy.md', '', 'x'], ['set', 'policy.md', 'meta.owner', 'w']], 'other kind', '1'],
      [[['drop', 'kitchen'], ['set', 'kitchen#wash-hands', 'meta.name', 'x']], 'other kind', '2'],
      [[['drop', 'kitchen'], ['set', 'kitchen#wash-hands', 'Due', '2027-01-01']], 'inside what is dropped', '2'],
      [[['set', 'notes.md', 'meta.owner', 'w'], ['move', 'notes.md', 'policy.md'], ['move', 'notes.md', '.x']], 'target exists', '2 policy.md'],
      [[['move', 'notes.md', 'a.md'], ['move', 'notes.md', 'a.md']], 'same target', '2 notes.md'],
      [[['move', 'kitchen#wash-hands', '.git#other']], 'slug', '1'],
      [[['move', 'kitchen', '.x']], 'dot name', '1 .x'],
      [[['write', 'rule', 'nosuch#bad', text]], 'slug', '1 (heading slug is "other", got "bad")'],
      [[['write', 'rule', 'nosuch#other', text]], 'no container', '1 (no part "nosuch"; the root is the part ".", as in ".#other")'],
      [[['write', 'tool', 'nosuch#tool-add', '## Tool: add\nConnector: adder']], 'no container', '1 (missing "nosuch/SKILL.md"; create the skill file first with ["write","file",...])'],
      // the line decides before the word: a later line that fails earlier in the carrying out is not the refusal
      [[['write', 'passage', 'nosuch.md#other', '## Other\n\nText.'], ['replace', 'policy.md', 'no such text', 'x']], 'no container', '1 (missing "nosuch.md"; create it first with ["write","file","nosuch.md",...])'],
      [[['replace', 'policy.md', 'no such text', 'x'], ['move', 'nosuch', 'x']], 'not found', '1 policy.md'],
      [[['replace', 'policy.md', 'Beds', 'x'], ['move', 'nosuch', 'x']], 'ambiguous', '1 policy.md'],
      [[['replace', 'policy.md', 'Twelve beds', 'Ten beds'], ['replace', 'policy.md', 'beds. See', 'beds; see']], 'same target', '2 policy.md'],
      [[['drop', 'policy.md#rooms[tiny]'], ['move', 'nosuch', 'x']], 'no such target', '1 policy.md#rooms[tiny]'],
    ]) { const gotR = refusalOf(edits); assert.deepEqual([gotR.code, gotR.cause, gotR.message, gotR.argument], ['R05', cause, catalog.get(`R05 ${cause}`) ?? catalog.get('R05 other kind'), argument], JSON.stringify(edits)); }
  });

  // In a folder whose root lies in a Git work tree the agreed state is a commit (Part 1, I.3): the print names the
  // commit that keep makes, and keep makes it, so no history is left behind the folder. Elsewhere the print names
  // none. The guide still offers the person a commit, or a saved copy, in their words.
  await test('keep: in a folder that keeps a history in Git the print names the commit and keep makes it; elsewhere the print names none', { holds: ['B1.M32'] }, async () => {
    const change = writeChange('history.change', [['write', 'rule', '.#when-a-stay-is-closed', '### When a stay is closed\n\nWrite the amount paid in the journal.']]);
    const plain = join(workRoot, 'hut-history-plain');
    cpSync(hut, plain, { recursive: true });
    await agreeCopy(plain);
    assert.notEqual(spawnSync('git', ['-C', plain, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).status, 0, `this case needs a temporary folder that no repository holds: ${workRoot}`);
    const plainShown = proposeJ(plain, change).json;
    assert.equal(plainShown.result.commit, null, 'no repository: no commit');
    assert.equal('hint' in plainShown.result, false, 'no result of an answer holds a member hint');
    assert.equal(keepJ(plain, plainShown.result.witness, change).json.result?.outcome, 'kept');
    const dir = join(workRoot, 'hut-history-git');
    cpSync(hut, dir, { recursive: true, filter: (src) => !src.endsWith(`${sep}.base`) });
    git(dir, 'init', '-q');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '-m', 'base');
    await agreeCopy(dir);
    const shown = proposeJ(dir, change).json;
    assert.deepEqual(Object.keys(shown.result.commit ?? {}).sort(), ['branch', 'repository', 'subject'], JSON.stringify(shown.result.commit));
    assert.equal(shown.result.commit.repository, null, 'a root that is the top of its repository names it');
    const done = keepJ(dir, shown.result.witness, change).json;
    assert.equal(done.result?.outcome, 'kept', JSON.stringify(done.refusal ?? done.next));
    assert.equal(git(dir, 'log', '-1', '--format=%s').trim(), shown.result.commit.subject, 'the commit keep made is the one the print named');
    assert.equal(git(dir, 'status', '--porcelain', '--', 'AGENTS.md').trim(), '', 'the history holds the change kept');
    const again = proposeJ(dir, change).json;
    assert.equal('hint' in again.result, false, 'once committed, nothing to say');
    // the offer of the guide: the fact first, "commit" to someone who uses Git; what anyone else is offered names
    // neither the history nor a version, and no page says "dated copy"
    const quoted = ['it is not committed yet: shall I commit it?', "no copy of today's state is saved yet: shall I save one, so that you can come back to it or see later what changed?"];
    assert.ok(!/history|version|dated/i.test(quoted[1]) && quoted.every((q) => !q.includes('next session')));
    const guideChange = readFileSync(join(BUILD, 'data', 'guide.edits'), 'utf8').split('\n').filter((l) => l !== '').slice(0, GUIDE_PAGES).map((l) => JSON.parse(l));
    const pageText = (path) => guideChange.find((e) => e[2] === path)[3];
    for (const path of ['guide/start/start-from-nothing/SKILL.md']) {
      for (const q of quoted) assert.ok(pageText(path).includes(`"${q}"`), `${path}: ${q}`);
    }
    assert.ok(guideChange.every((e) => !/dated cop/.test(e[3])), 'no page of the guide says "dated copy"');
    assert.ok(pageText('guide/start/propose-adoption/SKILL.md').includes(`"a saved copy of the folder's state would take this file along"`));
  });

  await test('apply: a line that is no edit says why; an edit that names nothing says what', { holds: ['B1.M08', 'B1.M25', 'B1.M28'] }, () => {
    const cases = [
      ['["write","body","x","y"]', '1: unknown kind body, one of: part, rule, way of working, skill, tool, passage, file'],
      ['["zap","x"]', '1: unknown edit zap, one of: write, set, row, move, convert, replace, drop, pin, record, start, fetch'],
      ['["drop"]', '1: drop takes <address>'],
      ['["write","rule","x"]', '1: write takes <kind>, <address>, <text>'],
      ['{"a":1}', '1: not a JSON array, for example ["replace", "<path>", "<old_text>", "<new_text>"]'],
      ['not json', '1: not a JSON array, for example ["replace", "<path>", "<old_text>", "<new_text>"]'],
      ['["drop",1]', '1: a member is no string'],
      ['[]', '1: no edit word, one of: write, set, row, move, convert, replace, drop, pin, record, start, fetch'],
      ['[""]', '1: no edit word, one of: write, set, row, move, convert, replace, drop, pin, record, start, fetch'],
    ];
    for (const [line, argument] of cases) {
      const j = proposeJ(hut, '-', { input: line + '\n' }).json;
      assert.deepEqual(ref2(j.refusal), ['R05', 'not a change'], line);
      assert.equal(j.refusal?.argument, argument, line);
    }
    const second = proposeJ(hut, '-', { input: '["drop","journal.md"]\n\n["zap"]\n' }).json;
    assert.equal(second.refusal?.argument, '3: unknown edit zap, one of: write, set, row, move, convert, replace, drop, pin, record, start, fetch', 'the number is the one of the line in the text');
    const nothing = run(['-C', hut, 'change', '--edits', '-'], { input: '["replace","devis/tarifs.md","a","b"]\n' });
    assert.equal(nothing.stderr, `refused: R05 no such target: ${catalog.get('R05 no such target')} 1 devis/tarifs.md\n`);
    const set = proposeJ(hut, '-', { input: '["drop","journal.md"]\n["set","reception/nobody","Due","2027-01-01"]\n' }).json;
    assert.deepEqual(ref2(set.refusal), ['R05', 'no such target']);
    assert.equal(set.refusal?.argument, '2 reception/nobody');
    const slug = proposeJ(hut, '-', { input: JSON.stringify(['write', 'rule', '.#abc', '### Other title\nx']) + '\n' }).json;
    assert.deepEqual(ref2(slug.refusal), ['R05', 'slug']);
    assert.equal(slug.refusal?.argument, '1 (heading slug is "other-title", got "abc")');
    const container = proposeJ(hut, '-', { input: JSON.stringify(['write', 'passage', 'nofile.md#abc', '## Abc\nx']) + '\n' }).json;
    assert.deepEqual(ref2(container.refusal), ['R05', 'no container']);
    assert.equal(container.refusal?.argument, '1 (missing "nofile.md"; create it first with ["write","file","nofile.md",...])');
  });

  // -------------------------------------------------------------------------------------------------
  // The operation run (program §2.14, `run`).

  // A replace and another edit of the same file are R05 `same target`; the refusal names the line and the file, and its
  // message says which edits cannot stand together, so that they are joined without a guess.
  await test('apply: R05 same target names the line and the file, and says that a replace takes no other edit of its file', { holds: ['B1.M08', 'B1.M28'] }, () => {
    const change = '["replace","AGENTS.md","BASE: 2.0.","BASE: 2.0."]\n["set",".","title","Another title"]\n';
    const j = proposeJ(hut, '-', { input: change }).json;
    assert.deepEqual(j.refusal, refObj('R05', 'same target', catalog.get('R05 same target'), '2 AGENTS.md'));
    assert.ok(/replace with a set, a row, a write/.test(catalog.get('R05 same target')), catalog.get('R05 same target'));
  });

  await test('allow: the grant grammar takes a prefix and a level of the chain, refuses the rest, and writes the level always', () => {
    assert.equal(canonicalGrant(parseGrant('mail.send')), 'mail.send (read)');
    assert.equal(canonicalGrant(parseGrant('erp (external)')), 'erp (external)');
    for (const bad of ['erp (write)', 'erp (attest)', 'erp (unknown)', 'erp (idempotent)', 'erp.*', '*', '* (local)']) {
      const r = runJ(['-C', shop, 'allow', bad, ...allowed(shop, null)]).json;
      assert.deepEqual(ref2(r.refusal), ['R06', 'invalid grant'], bad);
    }
    assert.equal(runJ(['-C', shop, 'allow', 'erp (write)', ...allowed(shop, null)]).json.result.hint, catalog.get('hint grant write'), 'the word of CP5 gets the hint that names external');
    // The list of a grant: what it covers with each digest, and what is left out with its reason.
    const list = runJ(['-C', shop, 'allow', '* (read)', ...allowed(shop, null)]).json.result;
    assert.deepEqual(list.tools, []);
    assert.deepEqual(list.left_out.map(({ tool: t, reason: why }) => `${t} ${why}`).sort(), ['dispatch#tool-log-note level above the grant', 'dispatch#tool-send-quote level above the grant', 'dispatch#tool-sign-off attest']);
    assert.match(list.digest, /^sha256:[0-9a-f]{64}$/);
    assert.ok(grantCoversEffect(parseGrant('notes (local)'), effectOfValue('notes.log (local, idempotent): x')));
  });

  // The text of the `next:` entry of an answer of `run` (Part 1, I.4.4: the hint of a refusal of run stands there), and
  // the tools it names near an address that names none.
  const runNext = (j, id = j.refusal ? 'run-refused' : 'run-result') => j.next.find((n) => n.id === id)?.text ?? '';
  const nearTools = (j) => {
    const [said] = catalog.get('hint run near').split('{tools}');
    const text = runNext(j);
    return text.includes(said) ? text.slice(text.indexOf(said) + said.length).split(', ') : [];
  };

  await test('run: the run clause by level, no allowance, call not shown and attest, each with the print of the tool and its next sentence', { holds: ['C06'] }, () => {
    const file = allowed(shop, null);
    // local: test L. The refusal prints the tool and the allow call that a yes gives.
    const local = runJ(['-C', shop, 'run', 'dispatch#tool-log-note', 'hello', ...file]).json;
    assert.deepEqual(ref2(local.refusal), ['R06', 'no allowance']);
    assert.equal(local.refusal?.argument, 'dispatch#tool-log-note');
    assert.equal(local.result.effect, 'notes.log (local, idempotent): appends a note to the local log');
    assert.match(runNext(local), /may change files here each time.*base allow dispatch#tool-log-note --expect sha256:[0-9a-f]{64}$/);
    assert.equal(runJ(['-C', shop, 'run', 'dispatch#tool-log-note', 'hello', ...allowed(shop, 'dispatch#tool-log-note')]).json.result.executed, 'yes');
    // A grant line, in a file that holds no line of the tool itself, names itself in the member allowance.
    const grantFile = ['--allowances', join(workRoot, 'grant-allowances.jsonl')];
    const grantShown = runJ(['-C', shop, 'allow', 'notes (local)', ...grantFile]).json.result;
    assert.deepEqual(grantShown.tools.map((t) => t.tool), ['dispatch#tool-log-note'], 'the grant lists the tool it covers');
    assert.equal(runJ(['-C', shop, 'allow', 'notes (local)', '--expect', grantShown.digest, ...grantFile]).json.exit, 0);
    const byGrant = runJ(['-C', shop, 'run', 'dispatch#tool-log-note', 'note=hello', ...grantFile]).json.result;
    assert.equal(byGrant.executed, 'yes');
    assert.deepEqual([byGrant.allowance.by, byGrant.allowance.subject], ['grant', 'notes (local)'], JSON.stringify(byGrant.allowance));

    // external, not idempotent, on the command line: the run witness of the print, with the values.
    const tool = 'dispatch#tool-send-quote';
    const none = runJ(['-C', shop, 'run', tool, 'recipient=a@b.ch', 'quote_id=Q1', ...file]).json;
    assert.deepEqual(ref2(none.refusal), ['R06', 'call not shown']);
    assert.match(none.result.witness, witnessForm('r3'));
    assert.equal(none.refusal?.argument, `recipient=a@b.ch quote_id=Q1 ${none.result.witness}`);
    assert.match(runNext(none), new RegExp(`base run ${tool} recipient=a@b.ch quote_id=Q1 --expect ${none.result.witness}$`));
    assert.deepEqual(none.next[0].call, ['run', tool, 'recipient=a@b.ch', 'quote_id=Q1', ...file, '--expect', none.result.witness]);
    const ok = runJ(['-C', shop, 'run', tool, 'quote_id=Q1', 'recipient=a@b.ch', '--expect', none.result.witness, ...file]).json;
    assert.equal(ok.result.executed, 'yes', JSON.stringify(ok));
    assert.equal(ok.result.output, 'a@b.ch Q1\n');
    assert.deepEqual(ok.result.allowance, { by: 'witness', subject: none.result.witness, date: null });
    assert.match(runNext(ok), /This call ran once\. To run it again, show it again\./);

    // attest: no line lists it, and with no terminal nothing runs.
    const attest = runJ(['-C', shop, 'run', 'dispatch#tool-sign-off', 'Q1', ...file], { input: 'K7RD\n', noTerminal: true }).json;
    assert.deepEqual(ref2(attest.refusal), ['R06', 'attest needs a person']);
    assert.deepEqual(ref2(runJ(['-C', shop, 'allow', 'dispatch#tool-sign-off', ...file]).json.refusal), ['R06', 'attest needs a person']);
  });

  await test('run --expect: R06 witness mismatch for other values or other bytes, and prints no witness', async () => {
    const dir = join(workRoot, 'shop-run');
    cpSync(shop, dir, { recursive: true, filter: (src) => !src.endsWith(`${sep}.base`) });
    await agreeCopy(dir);
    const tool = 'dispatch#tool-send-quote';
    const file = allowed(dir, null);
    const witness = runJ(['-C', dir, 'run', tool, 'recipient=a@b.ch', 'quote_id=Q1', ...file]).json.result.witness;
    const zero = run(['-C', dir, 'run', tool, 'recipient=a@b.ch', 'quote_id=Q1', '--expect', `r3:${'0'.repeat(WITNESS_DIGITS)}`, ...file]);
    assert.equal(zero.status, 2);
    assert.match(zero.stderr, /^refused: R06 witness mismatch: /);
    assert.ok(!new RegExp(`r3:(?!0{${WITNESS_DIGITS}})[0-9a-f]{${WITNESS_DIGITS}}`).test(zero.stdout + zero.stderr), 'no witness in the refusal');
    const call = runJ(['-C', dir, 'run', tool, 'recipient=a@b.ch', 'quote_id=Q2', '--expect', witness, ...file]).json;
    assert.deepEqual(ref2(call.refusal), ['R06', 'witness mismatch']);
    // A token of another sort is no run witness: R01 form with the hint.
    const sort = runJ(['-C', dir, 'run', tool, 'recipient=a@b.ch', 'quote_id=Q1', '--expect', `v2:${'0'.repeat(64)}.${'0'.repeat(64)}.${'0'.repeat(64)}`]).json;
    assert.deepEqual([ref2(sort.refusal), sort.result, runNext(sort)], [['R01', 'form'], null, catalog.get('hint expect')]);
    // A byte of the script moved since the agreement: not yet agreed code, before any witness is read.
    writeFileSync(join(dir, 'dispatch', 'tool.mjs'), 'process.stdout.write("other\\n");\n');
    const changed = runJ(['-C', dir, 'run', tool, 'recipient=a@b.ch', 'quote_id=Q1', '--expect', witness, ...file]).json;
    assert.deepEqual(ref2(changed.refusal), ['R03', 'not yet agreed code']);
    assert.equal(changed.refusal?.argument, 'dispatch/tool.mjs');
  });

  await test('run: the values that lack are counted; a way of working answers with the tools that were meant', () => {
    // values are given by name: the argument of R01 missing is the names of the inputs that have none (I.5.10)
    const few = run(['-C', shop, 'run', 'dispatch#tool-send-quote', 'recipient=a@b.ch']);
    assert.equal(few.status, 2);
    assert.equal(few.stderr, 'refused: R01 missing: An argument, or the value of an option, is missing. quote_id\n');
    assert.equal(few.stdout, `next: ${catalog.get('hint value run')}\n`);
    // a value beyond the inputs names no input, so it is a value alone, which a tool of two inputs does not take:
    // R01 form, argument the value, and the hint of how run takes values in the entry run-refused
    const many = runJ(['-C', shop, 'run', 'dispatch#tool-send-quote', 'recipient=a', 'quote_id=b', 'extra=c']).json;
    assert.deepEqual(ref2(many.refusal), ['R01', 'form']);
    assert.equal(many.refusal?.argument, 'extra=c');
    assert.equal(many.result, null);
    assert.equal(runNext(many), catalog.get('hint value run'));
    // two values for one input: R01 form (I.5.10, test 2), argument the second value
    const twiceNamed = runJ(['-C', shop, 'run', 'dispatch#tool-send-quote', 'recipient=a', 'recipient=b', 'quote_id=c']).json;
    assert.deepEqual([twiceNamed.refusal?.code, twiceNamed.refusal?.cause, twiceNamed.refusal?.argument], ['R01', 'form', 'recipient=b']);

    const way = run(['-C', shop, 'run', 'prepare-a-quote']);
    assert.equal(way.status, 2);
    assert.ok(way.stderr.includes('refused: R02 kind:'));
    const wj = runJ(['-C', shop, 'run', 'prepare-a-quote']).json;
    const tools = runJ(['-C', shop, 'at', 'prepare-a-quote']).json.result.tools.map((t) => [t.address]);
    assert.equal(wj.result, null, 'a refusal of run carries its entry run-refused and no result (I.4.4)');
    assert.deepEqual(nearTools(wj), tools.map(([a]) => a));
    assert.equal(tools.length, 3);
    // each tool of a way of working gives its inputs, its effect and the call that runs it (Part 1, I.5.3); the ways of
    // working that employ it are the `uses` lines of the facts
    const atWay = runJ(['-C', shop, 'at', 'prepare-a-quote']).json;
    for (const t of atWay.result.tools) {
      assert.deepEqual(Object.keys(t), ['address', 'inputs', 'effect', 'run'], JSON.stringify(t));
      assert.deepEqual(t.run.slice(0, 2), ['run', t.address]);
      assert.deepEqual(runJ(['-C', shop, 'at', t.address]).json.result.tools, [t], t.address);
    }
    const uses = runJ(['-C', shop, 'facts', 'uses']).json.result.lines;
    assert.ok(atWay.result.tools.some((t) => uses.some((l) => l[2] === t.address)), 'a tool of the shop is employed');
    const kh = runJ(['-C', shop, 'run', 'dispatch']).json;
    assert.deepEqual(nearTools(kh), ['dispatch#tool-log-note', 'dispatch#tool-send-quote', 'dispatch#tool-sign-off']);
    // a tool named after its skill folder with a `/` is meant with `#tool-`: the refusal names it in near
    const slash = runJ(['-C', shop, 'run', 'dispatch/send-quote']).json;
    assert.deepEqual(ref2(slash.refusal), ['R02', 'names nothing']);
    assert.deepEqual(nearTools(slash), ['dispatch#tool-send-quote']);
    assert.deepEqual(nearTools(runJ(['-C', shop, 'run', 'dispatch/no-such-tool']).json), []);
    // any other kind: null
    const table = runJ(['-C', shop, 'run', 'vat.md#vat-rates']).json;
    assert.deepEqual(ref2(table.refusal), ['R02', 'kind']);
    assert.equal(table.result, null);
    // every address that `near` gives for `run`, copied into `run`, is a tool: never refused R02 again
    const proposals = [];
    for (const typed of ['send-quote', 'dispatch#send-quote', 'dispatch#log-note', 'prepare-a-quote#send']) {
      const r = runJ(['-C', shop, 'run', typed]).json;
      assert.deepEqual(ref2(r.refusal), ['R02', 'names nothing'], typed);
      proposals.push(...nearTools(r));
    }
    assert.ok(proposals.includes('dispatch#tool-send-quote'), 'the fragment typed without tool- leads to its tool');
    assert.ok(proposals.includes('dispatch#tool-log-note'));
    const examples = runJ(['-C', hut, 'facts', 'example']).json.result.lines.map((l) => l[1]).filter((a) => a.includes('#tool-'));
    assert.ok(examples.length > 0, 'the hut has examples of tools');
    const ex = runJ(['-C', hut, 'run', examples[0]]).json;
    assert.deepEqual(ref2(ex.refusal), ['R02', 'kind']);
    assert.deepEqual(nearTools(ex), [examples[0].slice(0, examples[0].indexOf('['))], 'an example leads to its tool');
    proposals.push(nearTools(ex)[0]);
    for (const a of proposals) {
      const folder = a.startsWith('dispatch') ? shop : hut;
      const again = runJ(['-C', folder, 'run', a]).json;
      assert.notEqual(again.refusal?.[0], 'R02', `${a}, copied from near, is refused ${again.refusal}`);
    }
  });

  await test('at --brief, at --body and at with several addresses: every address of near, given again with the same options, is never refused R02', () => {
    const ways = new Set(runJ(['-C', hut, 'facts', 'object']).json.result.lines.filter((l) => l[2] === 'way').map((l) => l[1]));
    assert.ok(ways.size > 0, 'the hut has ways of working');
    // a way of working typed short (its last four characters cut), as an assistant types it from memory
    const way = [...ways].sort().find((a) => a.includes('/') && a.length > 8);
    assert.ok(way, 'the hut has a way of working inside a part');
    const typed = way.slice(0, -4);
    const other = [...ways].sort().find((a) => a !== way) ?? way;
    // with no option the list keeps every kind: the part of the way is proposed too
    // The near addresses stand in the sentence of the hint, which is the product's (Part 1, I.4.4): no member lists them.
    const nearOf = (/** @type {any} */ r) => (r.result?.hint?.match(/Near it: (.*?)(?:, and \d+ more)?\.$/)?.[1].split(', ') ?? []);
    const plain = runJ(['-C', hut, 'at', typed]).json;
    assert.deepEqual(ref2(plain.refusal), ['R02', 'names nothing']);
    assert.deepEqual(Object.keys(plain.result), ['hint']);
    assert.ok(nearOf(plain).some((a) => !ways.has(a)), `at alone proposes other kinds too: ${plain.result.hint}`);
    const calls = [
      [[typed], ['--brief']],
      [[typed, other], []],
      [[typed], ['--brief', '--pack', '3000']],
    ];
    let proposed = 0;
    for (const [addresses, options] of calls) {
      const r = runJ(['-C', hut, 'at', ...addresses, ...options]).json;
      assert.deepEqual(ref2(r.refusal), ['R02', 'names nothing'], addresses.join(' '));
      for (const a of nearOf(r)) {
        assert.ok(ways.has(a), `${a} is proposed and is no way of working`);
        const again = runJ(['-C', hut, 'at', a, ...addresses.slice(1), ...options]).json;
        assert.notEqual(again.refusal?.[0], 'R02', `${a}, copied from near, is refused ${again.refusal}`);
        proposed++;
      }
    }
    assert.ok(proposed > 0, 'at least one address was proposed');
  });

  // -------------------------------------------------------------------------------------------------
  // The words of a call (program §2.4, The refusal register; §3.1, The operation table; §3.2, The commands that
  // are no operation).

  await test('--help and -h print the usage of their name, --version and -V the release, exit 0, before or after a name', () => {
    const help = run(['help']);
    assert.equal(help.status, 0);
    for (const name of ['find', 'run', 'serve', 'data', 'version']) assert.ok(help.stdout.includes(`\n  ${name} `) || help.stdout.includes(`\n  ${name}\n`), `base help has the line of ${name}`);
    for (const m of fillMessage(catalog.get('hint help')).matchAll(/`base (data [^`]+)`/g)) assert.equal(run(m[1].split(' ')).status, 0, m[1]);
    for (const [args, same] of [[['--help'], ['help']], [['-h'], ['help']], [['check', '--help'], ['help', 'check']], [['find', '-h'], ['help', 'find']], [['-C', hut, 'run', '--help'], ['help', 'run']], [['serve', '--help'], ['help', 'serve']], [['help', '--help'], ['help', 'help']]]) {
      const t = run(args);
      assert.deepEqual([t.status, t.stdout, t.stderr], [0, run(same).stdout, ''], args.join(' '));
    }
    for (const args of [['--version'], ['-V'], ['at', '--version'], ['-C', hut, 'find', '-V']]) assert.deepEqual([run(args).status, run(args).stdout.split('\n').length], [0, 2], args.join(' '));
    assert.equal(run([]).stdout, run(['help']).stdout, 'no word at all is `base help`');
    assert.equal(run(['help']).stdout, readFileSync(join(BUILD, 'data', 'help.en.txt'), 'utf8'));
  });

  await test('a refusal of words names the operation once its name was read, and null only before it, to the byte', () => {
    const env = (operation, refusal, result) =>
      JSON.stringify({ base: '2.0', issue: '2.0', form: 3, format: '2.0', operation, arguments: {}, source: 'disk', state: null, digest: null, exit: 2, refusal: refObj(refusal[0], refusal[1], refusal[2], refusal[3]), findings: [], result, head: [], next: [] }) + '\n';
    const unknown = ['R01', 'unknown word', catalog.get('R01 unknown word')];
    const missing = ['R01', 'missing', 'An argument, or the value of an option, is missing.'];
    const twice = ['R01', 'twice', 'An option is given twice.'];
    const valueHint = fillMessage(catalog.get('hint value'));
    for (const [args, expected] of [
      [['find', '--exac'], env('find', [...unknown, '--exac'], { hint: 'Did you mean: --exact?' })],
      // --all left find in 2.0, and --al is near no option of find any more: the hint of a value, as before an operation
      [['find', '--al'], env('find', [...unknown, '--al'], { hint: valueHint })],
      [['--al', 'find'], env(null, [...unknown, '--al'], { hint: valueHint })],
      // a refusal with no hint has the result null (Part 1, I.4.4)
      [['bogus'], env(null, [...unknown, 'bogus'], null)],
      [['find', '--limit'], env('find', [...missing, 'limit'], null)],
      [['-C'], env(null, [...missing, 'C'], null)],
      [['find', 'a', '--limit', '1', '--limit', '2'], env('find', [...twice, 'limit'], null)],
      [['--lang', 'en', '--lang', 'en', 'find'], env(null, [...twice, 'lang'], null)],
    ]) {
      const t = run(['--json', ...args]);
      assert.equal(t.status, 2, args.join(' '));
      assert.equal(t.stdout, expected, args.join(' '));
    }
  });

  await test('words: hints for a slip, an earlier release and an option; twice; too many; --json honoured in a refusal', async () => {
    assert.equal(run(['chek']).stdout, 'hint: Did you mean: check?\n');
    assert.match(run(['init']).stdout, /^hint: .*base start/m);
    assert.equal(run(['find', '--exac']).stdout, 'hint: Did you mean: --exact?\n');
    assert.equal(run(['frobnicate']).stdout, '');
    assert.equal(runJ(['frobnicate']).json.result, null, 'no hint: the result null (Part 1, I.4.4)');
    assert.equal(run(['-C', hut, 'facts', 'filee']).stdout, 'hint: Did you mean: file?\n');

    const twice = runJ(['-C', hut, 'find', 'x', '--exact', '--exact']).json;
    assert.deepEqual(ref2(twice.refusal), ['R01', 'twice']);
    assert.equal(twice.refusal?.argument, 'exact');
    assert.deepEqual(twice.arguments, {});
    assert.equal(runJ(['-C', hut, 'serve', '--audit-words', '--audit-words']).json.refusal?.argument, 'audit_words', 'the name of 2.2');
    assert.equal(runJ(['-C', hut, 'find', '--meta', 'a=1', '--meta', 'b=2']).json.exit, 0, 'a repeatable option is no twice');
    assert.equal(runJ(['-C', hut, '--state', 'disk', '--state', 'disk', 'check']).json.refusal?.cause, 'twice');

    const missing = runJ(['-C', hut, 'at', 'reception/booking', '--pack']).json;
    assert.deepEqual(ref2(missing.refusal), ['R01', 'missing']);
    assert.equal(missing.refusal?.argument, 'pack');
    assert.equal(runJ(['-C', hut, 'why', '.#when-a-price-is-quoted']).json.exit, 0, 'why takes the rule alone (CONCEPTION 6.1)');
    assert.equal(runJ(['-C', hut, 'start']).json.refusal?.argument, 'title');
    // an argument of the operation missing: the hint is the call that `help` prints for it, in the same answer
    for (const [args, op] of [[['why'], 'why'], [['at'], 'at'], [['run'], 'run'], [['start'], 'start']]) {
      const r = run(['-C', hut, ...args]);
      assert.equal(r.status, 2, args.join(' '));
      const call = runJ(['help', op]).json.result.call;
      const said = fillMessage(catalog.get('hint call'), { call });
      // A refusal of run carries the entry run-refused, whose text is the hint, and no result (Part 1, I.4.3, I.4.4).
      assert.equal(r.stdout, `${op === 'run' ? 'next' : 'hint'}: ${said}\n`, args.join(' '));
      const j = runJ(['-C', hut, ...args]).json;
      if (op === 'run') assert.deepEqual([j.result, j.next.map((n) => [n.id, n.text])], [null, [['run-refused', said]]], args.join(' '));
      else assert.deepEqual(j.result, { hint: said }, args.join(' '));
    }
    assert.equal(run(['-C', hut, 'why']).stdout, 'hint: The call of this operation is base why <rule> [<way of working>]\n');
    assert.equal(runJ(['-C', hut, 'at', 'reception/booking', '--pack']).json.result, null, 'the value of an option missing: no hint');

    const why = run(['-C', hut, 'why', 'a', 'b', 'c']);
    assert.equal(why.stderr, 'refused: R01 too many: There are more arguments than the operation takes. c\n');
    assert.equal(why.stdout, '');
    assert.equal(runJ(['-C', hut, 'why', 'a', 'b', 'c']).json.result, null);
    for (const args of [['check', 'x'], ['check', '--packages', 'x'], ['change', '--from', 'disk', 'x'], ['version', 'x'], ['test', 'a', 'b'], ['keep', 'a', 'b']]) {
      assert.deepEqual(ref2(runJ(['-C', hut, ...args]).json.refusal), ['R01', 'too many'], args.join(' '));
    }

    // `help <operation>` prints the line of that operation in `base help` and its purpose from operations.tsv,
    // exit 0 (3.2): one case per operation compares them. Any other word, or a second word, stays R01 with `hint help`.
    const helpBase = `hint: ${catalog.get('hint help')}`;
    assert.ok(helpBase.includes('--help'), 'the hint names --help after a name');
    const helpLines = run(['help']).stdout.split('\n');
    // operations.tsv, read by the names of its columns: one row per operation and per command in force.
    const [opsHead, ...opsRows] = readFileSync(join(BUILD, 'data', 'operations.tsv'), 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'));
    const opsTable = opsRows.map((c) => Object.fromEntries(opsHead.map((h, i) => [h, c[i]]))).filter((r) => r['withdrawn-in'] === '');
    // Every operation and command in force matches src/ops/table.mjs (3.2).
    assert.deepEqual(opsTable.map((r) => r.name).sort(), [...OPERATION_TABLE.map((o) => o.name), ...COMMAND_TABLE.map((c) => c.name)].sort(), 'operations.tsv matches OPERATION_TABLE and COMMAND_TABLE');
    for (const { name, purpose } of opsTable) {
      const own = helpLines.filter((l) => l === `  ${name}` || l.startsWith(`  ${name} `));
      assert.equal(own.length, 1, `base help holds one line for ${name}`);
      const shown = run(['help', name]);
      assert.equal(shown.status, 0, name);
      assert.equal(shown.stderr, '', name);
      // the notes of the help on this operation: the lines below the list that start with its name and a space
      const notes = helpLines.slice(helpLines.findLastIndex((l) => l.startsWith('  ')) + 1).filter((l) => l.startsWith(`${name} `));
      const note = notes.length ? notes.join(' ') : null;
      assert.equal(shown.stdout, `call: base ${own[0].trim()}\npurpose: ${purpose}\n${note === null ? '' : `note: ${note}\n`}`, `help ${name} prints the line of base help`);
      const j = runJ(['help', name]).json;
      assert.deepEqual([j.exit, j.arguments, j.result], [0, { operation: name }, { call: `base ${own[0].trim()}`, purpose, note }], name);
    }
    // `help change` says what a change is and where its edits are listed, and that page is read
    const changeNote = run(['help', 'change']).stdout.split('\n').find((l) => l.startsWith('note: '));
    assert.ok(changeNote && changeNote.includes('one JSON array per line') && changeNote.endsWith('base data guide/grammar-card.md'), changeNote);
    assert.equal(run(['data', 'guide/grammar-card.md']).status, 0);
    assert.equal(runJ(['help', 'why']).json.result.note, null, 'no line of the help starts with why');
    // `help test` says how the command of --finding is cut; the bench refuses a play with no conversation module
    const testNote = runJ(['help', 'test']).json.result.note;
    assert.ok(testNote && testNote.startsWith('test --finding ') && !testNote.includes('--play'), testNote);
    const played = runJ(['-C', hut, '--play', '--request', 'cancel the booking'], { bin: BENCH }).json;
    assert.deepEqual(ref2(played.refusal), ['R06', 'no module']);
    assert.equal(played.refusal?.argument, 'conversation');
    assert.equal(run(['help', 'run']).stdout.split('\n')[0], 'call: base run <tool> [<value>...] [--expect <run witness>] [--env <name>...] [--allowances <file>]', 'the options of run between brackets, as base help writes them');
    // `help run` says how the values are given, what lets a tool run, and that a refused call runs nothing
    const runNote = run(['help', 'run']).stdout.split('\n').find((l) => l.startsWith('note: '));
    assert.ok(runNote && runNote.includes('by name, <name>=<value>') && runNote.includes('one value without its name serves a tool with one input') && runNote.includes('base allow') && runNote.includes('--expect') && runNote.endsWith('and runs nothing.'), runNote);
    assert.ok(!/--effect|--allow-effect/.test(run(['help']).stdout), 'the options of 1.x that took a grant are not in the help');
    assert.ok(run(['help', 'at']).stdout.split('\n')[0].endsWith('base at <address>... [--body | --brief] [--pack <budget_tokens>]'), 'the alternative of at kept');
    assert.equal(run(['help', 'keep']).stdout.split('\n')[0], 'call: base keep <witness> [the arguments of its change]', 'no word `required` in the form');
    assert.deepEqual(runJ(['help']).json.arguments, { operation: null });
    // a word that is no operation or command, or a second word: R01, the hint alone
    for (const args of [['help', 'aply'], ['help', 'why', 'run']]) {
      const r = run(args);
      assert.equal(r.status, 2, args.join(' '));
      assert.equal(r.stdout, `${helpBase}\n`, args.join(' '));
      assert.equal(r.stderr, `refused: R01 too many: There are more arguments than the operation takes. ${args.at(-1)}\n`, args.join(' '));
    }

    // a word of three or four characters is near a candidate at one step only: `due` is not `edge`
    assert.equal(runJ(['-C', hut, 'facts', 'due']).json.result, null);
    assert.equal(run(['fnid']).stdout, 'hint: Did you mean: find?\n');
    assert.equal(run(['chekc']).stdout, 'hint: Did you mean: check?\n');
    // a name of `data` cut short, and a path of the guide given as a second word
    // A refusal with no hint has the result null (Part 1, I.4.4).
    const dataHint = (...words) => runJ(['data', ...words]).json.result?.hint ?? null;
    // `data guide <word>` is `data guide/<word>`: the page is read, its name given as read
    const page = (path) => runJ(['data', path]).json.result.file;
    for (const [words, path] of [
      [['guide', 'guide/shape/add-a-rule/SKILL.md'], 'guide/shape/add-a-rule/SKILL.md'],
      [['guide', 'add-a-rule'], 'guide/shape/add-a-rule/SKILL.md'],
      [['guide', 'reading-a-print'], 'guide/reading-a-print/SKILL.md'],
    ]) {
      const j = runJ(['data', ...words]).json;
      assert.equal(j.exit, 0, words.join(' '));
      assert.equal(j.result.file, page(path), words.join(' '));
      assert.deepEqual(j.arguments, { name: words[1].startsWith('guide/') ? words[1] : `guide/${words[1]}` }, words.join(' '));
    }
    // a word after `data guide` that reads no page: R01 unknown word with the word as typed, and the call that reads
    // the page it leads to; a third word is too many
    const near = runJ(['data', 'guide', 'shape']).json;
    assert.deepEqual(ref2(near.refusal), ['R01', 'unknown word']);
    assert.equal(near.refusal?.argument, 'shape');
    assert.equal(near.result.hint, fillMessage(catalog.get('hint data guide'), { path: 'guide/shape/AGENTS.md' }));
    // a page that is a file of its own (neither a SKILL.md nor an AGENTS.md) is also read without `.md`, under the
    // same condition: no other page has that name
    for (const [words, path] of [
      [['grammar-card'], 'guide/grammar-card.md'],
      [['grammar-card.md'], 'guide/grammar-card.md'],
      [['guide/grammar-card'], 'guide/grammar-card.md'],
      [['guide', 'grammar-card'], 'guide/grammar-card.md'],
      [['guide', 'grammar-card.md'], 'guide/grammar-card.md'],
      [['kind-choice'], 'guide/kind-choice.md'],
      [['guide', 'kind-choice'], 'guide/kind-choice.md'],
      [['run-a-work-ledger/templates/brief'], 'guide/work/run-a-work-ledger/templates/brief.md'],
    ]) {
      const j = runJ(['data', ...words]).json;
      assert.equal(j.exit, 0, words.join(' '));
      assert.equal(j.result.file, page(path), words.join(' '));
    }
    for (const name of ['AGENTS', 'shape/AGENTS', 'guide/shape/AGENTS', 'reading-a-print/SKILL']) {
      assert.deepEqual(ref2(runJ(['data', name]).json.refusal), ['R01', 'unknown word'], `${name}: an AGENTS.md and a SKILL.md keep their .md`);
    }
    assert.equal(dataHint('guide', 'no-such-page-at-all'), null);
    for (const words of [['guide', 'reading-a-print', 'extra'], ['operations.tsv', 'guide']]) {
      const r = runJ(['data', ...words]).json;
      assert.deepEqual(ref2(r.refusal), ['R01', 'too many'], words.join(' '));
      assert.equal(r.refusal?.argument, words.at(-1), words.join(' '));
      assert.equal(r.result, null, words.join(' '));
    }
    assert.equal(dataHint('guide/grammar-card/'), 'Did you mean: guide/grammar-card.md?');
    assert.equal(dataHint('guide/shape/AGENTS'), 'Did you mean: guide/shape/AGENTS.md?');
    assert.equal(dataHint('guide/shape/'), 'Did you mean: guide/shape/AGENTS.md?');
    assert.equal(dataHint('guide/SKILL.md'), null, 'a file name that many pages share leads to no page');
    // a page named with another folder between: the segment before the file name finds it; a page named with `.md`
    // in place of its folder and `/SKILL.md` leads to it
    assert.equal(dataHint('guide/work/correct-a-mistake/SKILL.md'), 'Did you mean: guide/shape/correct-a-mistake/SKILL.md?');
    assert.equal(dataHint('guide/shape/reading-a-print/SKILL.md'), 'Did you mean: guide/reading-a-print/SKILL.md?');
    assert.equal(dataHint('guide/reading-a-print.md'), 'Did you mean: guide/reading-a-print/SKILL.md?');
    assert.equal(dataHint('reading-a-print.md'), fillMessage(catalog.get('hint data guide'), { path: 'guide/reading-a-print/SKILL.md' }));
    assert.equal(dataHint('guide/no-such-page/SKILL.md'), null, 'the segment before the file name must name a page');
    // the criteria are tried in order: `<stem>.md` before a page that only shares the last segment; and a file name
    // that many pages share never leads to another page of that name. Each hint, copied as printed, reads its page.
    for (const [given, page] of [
      ['guide/start/propose-adoption/SKILL', 'guide/start/propose-adoption/SKILL.md'],
      ['guide/shape/put-a-figure-in-a-table/SKILL', 'guide/shape/put-a-figure-in-a-table/SKILL.md'],
      ['guide/shape/AGENTS', 'guide/shape/AGENTS.md'],
    ]) {
      const cut = run(['data', given]);
      assert.equal(cut.status, 2, given);
      assert.equal(cut.stdout, `hint: Did you mean: ${page}?\n`, given);
      const copiedName = /Did you mean: (\S+)\?$/.exec(cut.stdout.trim())[1];
      const read = run(['data', copiedName]);
      assert.equal(read.status, 0, `the copied name is read: ${copiedName}`);
    }
    assert.equal(dataHint('guide/shape/no-such-folder/AGENTS'), null, 'AGENTS.md is shared: no other AGENTS.md is proposed');
    assert.equal(dataHint('operations'), 'Did you mean: operations.tsv?');
    assert.equal(dataHint('no-such-file-at-all'), null);
    for (const h of ['guide/shape/add-a-rule/SKILL.md', 'guide/grammar-card.md', 'operations.tsv']) assert.equal(run(['data', h]).status, 0, `the name a hint gives is read: ${h}`);

    // a value that starts with `-` is given after `--`
    // (the tool at level none, allowed, so that the call is read to its end and runs)
    const { dir: runnable, file } = await hutRunnable('hut-words-minus');
    const minus = runJ(['-C', runnable, 'run', 'reception/booking#tool-quote', ...file, '--', '-2']).json;
    assert.equal(minus.refusal, null, 'after `--` the word `-2` is a value, and the call is read');
    assert.deepEqual(minus.result.inputs, [{ name: 'nights', value: '-2' }]);
    const dash = runJ(['-C', hut, 'run', 'reception/booking#tool-quote', '-2']).json;
    assert.equal(dash.refusal?.cause, 'unknown word');
    // A refusal of run carries `run-refused`, whose sentence is the hint, and no hint beside it (Part 1, I.4.3, I.4.4).
    assert.equal(dash.result, null);
    assert.deepEqual(dash.next.map((/** @type {any} */ n) => [n.id, n.text]), [['run-refused', `${catalog.get('hint value')} ${catalog.get('hint value run')}`]], 'on the command line the hint says that a value goes after --, and in a call of run how run takes values');
    // The sentence on `run` belongs to a call of `run` alone
    for (const words of [['check', '-x'], ['find', '-tva'], ['-x', 'find']]) {
      assert.equal(runJ(['-C', hut, ...words]).json.result.hint, catalog.get('hint value'), words.join(' '));
    }
    assert.equal(run(['-C', hut, 'find', '-tva']).stdout, `hint: ${catalog.get('hint value')}\n`);
    // several words that the shell gave as one: the hint says so, never that a value goes after --
    const glued = run([`-C ${hut} check`]);
    assert.equal(glued.status, 2);
    assert.equal(glued.stdout, `hint: ${catalog.get('hint spaces')}\n`);
    assert.equal(runJ(['-C', hut, 'run', 'reception/booking#tool-quote', '-2 3']).json.next[0]?.text, catalog.get('hint spaces'), 'in a call of run too, alone, as the sentence of run-refused');
    assert.equal(run(['-C', hut, 'find', '--exac']).stdout, 'hint: Did you mean: --exact?\n', 'an option near a known one keeps its own hint');
  });

  await test('together: the argument is the name and the reason, whatever the order in which the words were typed', async () => {
    // Paths under the work folder and a port the system hands out: should the program read or bind one before it
    // refuses the words, nothing outside the run is touched.
    const page = join(workRoot, 'together-x.html');
    const runsDir = join(workRoot, 'together-runs');
    const none = join(workRoot, 'together-none.json');
    const port = String(await freePort());
    const pairs = [
      [['at', 'reception/booking', '--body', '--brief'], ['at', '--brief', 'reception/booking', '--body'], 'body: not with brief'],
      [['at', 'reception', '--pack', '10'], ['at', '--pack', '10', 'reception'], 'pack: on a part, needs body'],
      [['test', 'reception', '--request', 'x'], ['test', '--request', 'x', 'reception'], 'request: not with address'],
      [['serve', '--export', page, '--write', '--http', port], ['serve', '--http', port, '--write', '--export', page], 'export: not with http'],
      [['serve', '--export', page, '--expose-tools', '--run'], ['serve', '--run', '--expose-tools', '--export', page], 'export: not with run'],
      [['serve', '--allowances', none], ['serve', '--write', '--allowances', none], 'allowances: needs run'],
      [['serve', '--runs', runsDir], ['serve', '--run', '--runs', runsDir], 'runs: needs http'],
    ];
    for (const [first, second, argument] of pairs) {
      if (argument === null) continue;
      for (const args of [first, second]) {
        const j = runJ(['-C', hut, ...args]).json;
        assert.deepEqual(ref2(j.refusal), ['R01', 'together'], args.join(' '));
        assert.equal(j.refusal?.argument, argument, args.join(' '));
        for (const p of [page, runsDir]) assert.ok(!existsSync(p), `${args.join(' ')} is refused, and ${p} was written`);
      }
    }
    const factsFile = join(workRoot, 'hut.facts');
    writeFileSync(factsFile, run(['-C', hut, 'facts']).stdout);
    // find --changed, which needed the source disk or dir:, left in 2.0; find reads the texts, so a facts text is
    // refused R01 source for every call of find, in either order of the words
    for (const args of [['--state', `facts:${factsFile}`, 'find', 'booking'], ['find', '--kind', 'rule', '--state', `facts:${factsFile}`]]) {
      const facts = runJ(args).json;
      assert.deepEqual(ref2(facts.refusal), ['R01', 'source'], args.join(' '));
      assert.equal(facts.refusal?.argument, `facts:${factsFile}`, args.join(' '));
    }
    // the words of a command are refused before the folder and the configuration are read
    const nowhere = run(['-C', join(workRoot, 'no-such-folder'), '--config', join(workRoot, 'no-such.json'), 'serve', '--export', page, '--write']);
    assert.equal(nowhere.stderr, 'refused: R01 together: These arguments cannot stand together. export: not with write\n');
    assert.equal(runJ(['serve', '--http', '80']).json.refusal?.argument, '80');
  });

  await test('start below a root: target exists names the AGENTS.md of the root that was read by its path in the root, and the root line says where the root is', { holds: ['B1.M12', 'B1.M34'] }, () => {
    const top = join(workRoot, 'start-below-root');
    const below = join(top, 'dossier');
    mkdirSync(below, { recursive: true });
    const preview = proposeJ(top, '-', { input: '["start","Racine"]\n' }).json;
    assert.equal(preview.refusal, null, JSON.stringify(preview.refusal));
    assert.equal(keepJ(top, preview.result.witness, '-', { input: '["start","Racine"]\n' }).json.result.outcome, 'kept');
    const there = run(['-C', top, 'change', '--edits', '-'], { input: '["start","Racine"]\n' });
    assert.equal(there.status, 2);
    assert.equal(there.stderr, `refused: R05 target exists: ${catalog.get('R05 target exists')} 1 AGENTS.md\n`);
    const under = proposeJ(below, '-', { input: '["start","Sous"]\n' }).json;
    assert.deepEqual(ref2(under.refusal), ['R05', 'target exists']);
    assert.equal(under.refusal?.argument, '1 AGENTS.md', 'the file of the root found above the folder of -C is named by its path in the root, never by an absolute path');
    // The same call made from that folder without -C names the same file, in text and in JSON
    const plain = run(['change', '--edits', '-'], { cwd: below, input: '["start","Sous"]\n' });
    assert.equal(plain.status, 2);
    assert.equal(plain.stderr, `root: ..\nrefused: R05 target exists: ${catalog.get('R05 target exists')} 1 AGENTS.md\n`);
    assert.equal(runJ(['change', '--edits', '-'], { cwd: below, input: '["start","Sous"]\n' }).json.refusal?.argument, '1 AGENTS.md');
    const viaC = run(['-C', below, 'change', '--edits', '-'], { input: '["start","Sous"]\n' });
    assert.equal(viaC.stderr, plain.stderr, 'with -C or from the folder, the same bytes');
  });

  await test('apply: dot name and target exists name the line and the path or target refused, as the edit gives it', { holds: ['B1.M12', 'B1.M25', 'B1.M34'] }, () => {
    const refusal = (change) => proposeJ(hut, '-', { input: change }).json.refusal;
    assert.deepEqual(refusal('["write","file","../escape.md","# x"]\n'), refObj('R05', 'dot name', catalog.get('R05 dot name'), '1 ../escape.md'));
    assert.deepEqual(ref2(refusal('["write","file","AGENTS.md","# Hut"]\n["write","file",".hidden/a.md","b"]\n')), ['R05', 'dot name']);
    assert.equal(refusal('["write","file","AGENTS.md","# Hut"]\n["write","file",".hidden/a.md","b"]\n').argument, '2 .hidden/a.md');
    // a path that the state cannot hold names nothing where the edit reads it: that cause comes first in the table
    const rHid = refusal('["replace",".hidden/a.md","a","b"]\n');
    assert.deepEqual([rHid.code, rHid.cause, rHid.argument], ['R05', 'no such target', '1 .hidden/a.md']);
    assert.equal(refusal('["move","prices.md","reception/.prices.md"]\n').argument, '1 reception/.prices.md');
    assert.deepEqual(refusal('["move","prices.md","journal.md"]\n'), refObj('R05', 'target exists', catalog.get('R05 target exists'), '1 journal.md'));
    assert.equal(refusal('["move","prices.md","p.md"]\n["move","journal.md","p.md"]\n').argument, '2 p.md');
    const text = run(['-C', hut, 'change', '--edits', '-'], { input: '["write","file","../escape.md","# x"]\n' });
    assert.equal(text.status, 2);
    assert.equal(text.stderr, `refused: R05 dot name: ${catalog.get('R05 dot name')} 1 ../escape.md\n`);
  });

  await test('root: the text form says which root was read when it is not the folder of the call (3.3, 3.4)', () => {
    const top = join(workRoot, 'root-line');
    const below = join(top, 'part');
    mkdirSync(below, { recursive: true });
    const preview = proposeJ(top, '-', { input: '["start","Racine"]\n' }).json;
    assert.equal(keepJ(top, preview.result.witness, '-', { input: '["start","Racine"]\n' }).json.result.outcome, 'kept');
    assert.equal(run(['-C', top, 'check']).stderr, '', 'at the root, no root line');
    assert.equal(run(['-C', below, 'check']).stderr, 'root: ..\n', 'with -C below the root');
    assert.equal(run(['check'], { cwd: below }).stderr, 'root: ..\n', 'from a folder below the root');
    assert.equal(run(['--json', 'check'], { cwd: below }).stderr, '', 'never with --json');
    assert.equal(run(['--state', `dir:${below}`, 'check'], { cwd: below }).stderr, '', 'dir: looks for nothing');
    git(top, 'init', '-q');
    git(top, 'add', '-A');
    git(top, 'commit', '-q', '-m', 'start');
    assert.equal(run(['--state', 'rev:HEAD', 'check'], { cwd: below }).stderr, 'root: ..\n', 'for rev: too');
  });

  await test('change: the print names each way of working whose need changed, with the records that now predate it (2.10)', { holds: ['B1.M18'] }, () => {
    const change = '["row","prices.md#deposit","club","10..","a third"]\n';
    const text = run(['-C', hut, 'change', '--edits', '-'], { input: change });
    assert.equal(text.status, 0, text.stderr);
    assert.ok(text.stdout.includes('\nneed of reception/booking changed: 1 record now predates it\n'), text.stdout);
    const json = proposeJ(hut, '-', { input: change }).json;
    assert.deepEqual(json.result.needs.map((n) => [n.x, n.records, n.before === n.after]), [['reception/booking', 1, false]]);
  });

  await test('root: a copy kept under a dot name is read as its own folder, never as the folder that holds it (3.3)', () => {
    const top = join(workRoot, 'root-dot');
    const copy = join(top, '.temp', 'try');
    mkdirSync(copy, { recursive: true });
    const start = '["start","Racine"]\n';
    const preview = proposeJ(top, '-', { input: start }).json;
    assert.equal(keepJ(top, preview.result.witness, '-', { input: start }).json.result.outcome, 'kept');
    const before = readFileSync(join(top, 'AGENTS.md'));
    // Below the dot name, no root is declared yet: the folder of the call is the root, and `start` writes there.
    const inCopy = run(['-C', copy, 'change', '--edits', '-'], { input: '["start","Copie"]\n' });
    assert.equal(inCopy.status, 0, inCopy.stderr);
    assert.equal(inCopy.stderr, '', 'no root line: the root is the folder of the call');
    const expect = inCopy.stdout.match(new RegExp(`^proposed, not written. Witness (v3:[0-9a-f]{${WITNESS_DIGITS}})$`, 'm'))[1];
    assert.equal(keepJ(copy, expect, '-', { input: '["start","Copie"]\n' }).json.result.outcome, 'kept');
    assert.ok(existsSync(join(copy, 'AGENTS.md')), 'the copy is written');
    assert.deepEqual(readFileSync(join(top, 'AGENTS.md')), before, 'the folder that holds the copy is untouched');
    // From a part of the copy, the root is the copy, not the folder above the dot name.
    const part = join(copy, 'part');
    mkdirSync(part, { recursive: true });
    assert.equal(run(['-C', part, 'check']).stderr, 'root: ..\n');
    assert.equal(run(['check'], { cwd: part }).stderr, 'root: ..\n');
    // A folder declared at a dot name is still a root of its own.
    const dotRoot = join(top, '.kit');
    mkdirSync(join(dotRoot, 'x'), { recursive: true });
    const kit = proposeJ(dotRoot, '-', { input: '["start","Kit"]\n' }).json;
    assert.equal(keepJ(dotRoot, kit.result.witness, '-', { input: '["start","Kit"]\n' }).json.result.outcome, 'kept');
    assert.equal(run(['-C', join(dotRoot, 'x'), 'check']).stderr, 'root: ..\n');
  });

  await test('run: values are given by name, and one value without its name serves a tool with one input; a word that names no input gets the hint of how run takes values, before anything runs', async () => {
    const file = allowed(shop, 'dispatch#tool-log-note');
    // A tool with one input: the value with its name or without it is the same value; a value that holds `=` and
    // does not name the input is taken as written (2.14).
    for (const [value, taken] of [['note=hello', 'hello'], ['hello', 'hello'], ['https://x.example/?note=b', 'https://x.example/?note=b'], ['a=b', 'a=b'], ['notes=x', 'notes=x']]) {
      const done = runJ(['-C', shop, 'run', 'dispatch#tool-log-note', value, ...file]).json;
      assert.equal(done.result.executed, 'yes', value);
      assert.deepEqual(done.result.inputs, [{ name: 'note', value: taken }], value);
      assert.equal(done.result.output, `${taken}\n`, value);
    }
    // A tool with two inputs: values without their names are refused R01 form before the run clause is read, with the
    // hint, in text and in JSON, and nothing runs.
    const sent = run(['-C', shop, 'run', 'dispatch#tool-send-quote', 'billing@dupont.ch', 'Q-1', ...file]);
    assert.equal(sent.status, 2);
    assert.equal(sent.stdout, `next: ${catalog.get('hint value run')}\n`);
    assert.equal(sent.stderr, 'refused: R01 form: A value is outside its form. billing@dupont.ch\n');
    assert.equal(runNext(runJ(['-C', shop, 'run', 'dispatch#tool-send-quote', 'recipient=a@b.example', 'Q-1']).json), catalog.get('hint value run'), 'the second input');
    // the call the hint asks for, each value with its name, reaches the run clause: shown first, then run by its witness
    const shown = runJ(['-C', shop, 'run', 'dispatch#tool-send-quote', 'recipient=billing@dupont.ch', 'quote_id=Q-1', ...file]).json;
    assert.deepEqual(ref2(shown.refusal), ['R06', 'call not shown']);
    assert.equal(runJ(['-C', shop, 'run', 'dispatch#tool-send-quote', 'recipient=billing@dupont.ch', 'quote_id=Q-1', '--expect', shown.result.witness, ...file]).json.result.executed, 'yes');
    // the server reads the values the same way
    await withServer(['-C', shop, 'serve', '--run', ...file], async (call) => {
      const named = await call('run', { address: 'dispatch#tool-log-note', values: ['note=hello'] });
      assert.equal(named.result.executed, 'yes');
      assert.deepEqual(named.result.inputs, [{ name: 'note', value: 'hello' }]);
      const unnamed = await call('run', { address: 'dispatch#tool-send-quote', values: ['billing@dupont.ch'] });
      assert.deepEqual(ref2(unnamed.refusal), ['R01', 'form']);
      assert.deepEqual([unnamed.result, runNext(unnamed)], [null, catalog.get('hint value run')]);
      const mixed = await call('run', { address: 'dispatch#tool-send-quote', values: ['recipient=billing@dupont.ch', 'Q-1'] });
      assert.equal(mixed.refusal?.argument, 'Q-1');
      // The server reads values as every door does (I.5.10, step 2): values alone for a tool of two inputs are R01
      // form, and named values in another order than the `Input:` lines go to their names, so the call reaches the
      // run clause (here no line lists the tool) with the values where they belong.
      const bare = await call('run', { address: 'dispatch#tool-send-quote', values: ['billing@dupont.ch', 'Q-1'] });
      assert.deepEqual(ref2(bare.refusal), ['R01', 'form'], JSON.stringify(bare.refusal));
      const swapped = await call('run', { address: 'dispatch#tool-send-quote', values: ['quote_id=Q-1', 'recipient=billing@dupont.ch'] });
      assert.deepEqual(ref2(swapped.refusal), ['R06', 'no allowance'], JSON.stringify(swapped.refusal));
    });
    // An input of another type than text: a named value outside its form is R01 form, with no hint, in text and JSON.
    const calc = join(workRoot, 'calc-hut');
    cpSync(join(BUILD, 'examples', 'mountain-hut'), calc, { recursive: true, filter: (src) => !src.endsWith(`${sep}.base`) });
    await agreeFirst(calc);
    const tool = 'reception/pricing-tools#tool-calc-stay';
    const values = ['nights=2', 'guests=9', 'rate_chf=72', 'deposit_percent=30'];
    const outside = runJ(['-C', calc, 'run', tool, 'nights=2x', ...values.slice(1)]).json;
    assert.equal(outside.exit, 2);
    assert.deepEqual(ref2(outside.refusal), ['R01', 'form']);
    assert.equal(outside.refusal?.argument, '2x');
    assert.equal(outside.result, null, 'a value outside its form, given with its name: no result');
    const outsideText = run(['-C', calc, 'run', tool, 'nights=2x', ...values.slice(1)]);
    assert.equal(outsideText.stdout, `next: ${runNext(outside)}\n`);
    assert.equal(outsideText.stderr, 'refused: R01 form: A value is outside its form. 2x\n');
    // a way of working with no tool of its own: the near list holds the tools of the ways of working it hands to,
    // and the tool it names, copied with the same values, runs once allowed
    const handed = runJ(['-C', calc, 'run', 'reception/group-booking', ...values]).json;
    assert.deepEqual(ref2(handed.refusal), ['R02', 'kind']);
    assert.deepEqual(nearTools(handed), [tool]);
    assert.equal(runJ(['-C', calc, 'run', nearTools(handed)[0], ...values, ...allowed(calc, tool)]).json.result.executed, 'yes');
    await withServer(['-C', calc, 'serve', '--run'], async (call) => {
      const served = await call('run', { address: tool, values: ['2', '9', '72'] });
      assert.deepEqual(ref2(served.refusal), ['R01', 'form']);
      assert.deepEqual([served.result, runNext(served)], [null, catalog.get('hint value run')]);
      const outsideServed = await call('run', { address: tool, values: ['nights=2x', ...values.slice(1)] });
      assert.deepEqual([outsideServed.refusal?.code, outsideServed.refusal?.cause, outsideServed.refusal?.argument], ['R01', 'form', '2x']);
    });
  });

  // A connector is never called by the program, and the result says so, with or without a grant, in place of
  // `hint value run` (program §2.14, `run`, test 6 and the member `hint`).
  await test('run: a connector is not called, and the hint says why and who makes the call, on the command line and the server', async () => {
    const desk = join(workRoot, 'connector-desk');
    cpSync(shop, desk, { recursive: true, filter: (src) => !src.endsWith(`${sep}.base`) });
    mkdirSync(join(desk, 'booking'), { recursive: true });
    writeFileSync(join(desk, 'booking', 'SKILL.md'), ['---', 'name: booking', 'description: Hold beds in the calendar.', '---', '# Booking', '', '## Tool: reserve', 'Connector: hut-calendar', 'Input: arrival, date', 'Input: guests, whole number', 'Effect: calendar.booking.create (reversible): holds beds in the calendar', '', '## Tool: look', 'Connector: hut-calendar', 'Input: note, text', ''].join('\n'));
    assert.equal(run(['-C', desk, 'check']).status, 0, 'the connector fixture is valid');
    await agreeFirst(desk);
    const hint = catalog.get('hint run connector');
    // external and not idempotent: the call is shown first, as for a script, and by its witness it is printed, never made
    const shown = runJ(['-C', desk, 'run', 'booking#tool-reserve', 'arrival=2027-07-12', 'guests=12']).json;
    assert.deepEqual(ref2(shown.refusal), ['R06', 'call not shown']);
    assert.equal(shown.result.connector, 'hut-calendar');
    const call = ['-C', desk, 'run', 'booking#tool-reserve', 'arrival=2027-07-12', 'guests=12', '--expect', shown.result.witness];
    const r = runJ(call).json;
    assert.equal(r.exit, 0, JSON.stringify(r));
    assert.equal(r.refusal, null);
    assert.equal(r.result.executed, 'no');
    assert.equal(r.result.connector, 'hut-calendar');
    assert.equal(r.result.output, null, 'nothing ran, so nothing was written');
    assert.ok(runNext(r).startsWith(hint), runNext(r));
    const text = run(call);
    assert.equal(text.status, 0);
    assert.ok(text.stdout.startsWith(`next: ${hint}`) && text.stdout.includes('executed: no\n'), text.stdout);
    // a tool with no `Effect:` line, allowed: nothing is called, and the hint of the connector stands alone
    const file = allowed(desk, 'booking#tool-look');
    for (const value of ['note=hello', 'hello']) {
      const named = runJ(['-C', desk, 'run', 'booking#tool-look', value, ...file]).json;
      assert.equal(named.result.executed, 'no', value);
      assert.deepEqual(named.result.inputs, [{ name: 'note', value: 'hello' }], value);
      assert.ok(runNext(named).startsWith(hint), value);
    }
    await withServer(['-C', desk, 'serve', '--run', ...file], async (served) => {
      const look = await served('run', { address: 'booking#tool-look', values: ['hello'] });
      assert.equal(look.result.executed, 'no');
      assert.ok(runNext(look).startsWith(hint), JSON.stringify(look.next));
    });
  });

  await test('at with several addresses and data: the refusal says what was meant', () => {
    const several = run(['-C', shop, 'at', 'prepare-a-quote', 'vat.md', '--body']);
    assert.equal(several.status, 2);
    assert.equal(several.stdout, 'hint: With several addresses, each must be a way of working, and its body already brings the tables and passages that it and its rules cite. Ask for this address alone.\n');
    assert.equal(several.stderr, 'refused: R02 kind: This address names a thing of a kind this operation does not take. vat.md\n');
    // two rows of a table that exists: the refusal blames their number, never the address (R02 kind, `row`)
    const rows = run(['-C', shop, 'at', 'vat.md#vat-rates[standard]', 'vat.md#vat-rates[reduced]']);
    assert.equal(rows.status, 2);
    assert.equal(rows.stdout, 'hint: With several addresses, each must be a way of working, and its body already brings the tables and passages that it and its rules cite. Ask for this address alone.\n');
    assert.equal(rows.stderr, 'refused: R02 kind: This address names a thing of a kind this operation does not take. vat.md#vat-rates[standard]\n');
    assert.equal(run(['-C', shop, 'at', 'vat.md#vat-rates[standard]']).status, 0, 'the row alone answers');
    // `--brief` on one address of another kind: the hint names the plain call, which reads it
    const one = runJ(['-C', shop, 'at', 'vat.md', '--brief']).json;
    assert.deepEqual(ref2(one.refusal), ['R02', 'kind']);
    assert.deepEqual(one.result, { hint: catalog.get('hint at brief') });
    const oneText = run(['-C', shop, 'at', 'vat.md', '--brief']);
    assert.equal(oneText.status, 2);
    assert.equal(oneText.stdout, `hint: ${catalog.get('hint at brief')}\n`);
    assert.equal(oneText.stderr, 'refused: R02 kind: This address names a thing of a kind this operation does not take. vat.md\n');
    assert.equal(run(['-C', shop, 'at', 'vat.md']).status, 0, 'the address the hint names is read by the plain call');
    assert.equal(runJ(['-C', shop, 'at', 'vat.md']).json.result.hint, undefined, 'at with no option has no hint');
    // `--body` on one address that is no part: the hint names the plain call and --brief
    const bodyOne = runJ(['-C', shop, 'at', 'vat.md', '--body']).json;
    assert.deepEqual(ref2(bodyOne.refusal), ['R02', 'kind']);
    assert.deepEqual(bodyOne.result, { hint: catalog.get('hint at body') });
    // several addresses with --brief: the hint is the one of --brief, so that the address asked for alone, read by the
    // plain call as that hint says, answers at once instead of being refused a second time
    const severalInstr = run(['-C', shop, 'at', 'vat.md', 'prepare-a-quote', '--brief']);
    assert.equal(severalInstr.status, 2);
    assert.equal(severalInstr.stdout, `hint: ${catalog.get('hint at brief')}\n`);
    assert.equal(severalInstr.stderr, 'refused: R02 kind: This address names a thing of a kind this operation does not take. vat.md\n');
    assert.equal(run(['-C', shop, 'at', 'prepare-a-quote', '--brief']).status, 0, 'the way of working, alone');
    // an address that names nothing, with --brief: no way of working is near, another thing is, and the hint says how
    // it is read; with no option the hint names the near addresses, and each, copied, is read (Part 1, I.4.4: the
    // result is {hint} or null, and no member lists the near addresses)
    const cutShort = runJ(['-C', shop, 'at', 'vat', '--brief']).json;
    assert.deepEqual(ref2(cutShort.refusal), ['R02', 'names nothing']);
    assert.deepEqual(cutShort.result, { hint: catalog.get('hint at brief') });
    assert.equal(run(['-C', shop, 'at', 'vat', '--brief']).stdout, `hint: ${catalog.get('hint at brief')}\n`);
    const nearPlain = runJ(['-C', shop, 'at', 'vat']).json.result;
    const near = nearPlain.hint.match(/Near it: (.*?)(?:, and \d+ more)?\.$/)[1].split(', ');
    assert.ok(near.includes('vat.md'), `with no option the file is near: ${nearPlain.hint}`);
    for (const a of near) assert.equal(run(['-C', shop, 'at', a]).status, 0, `the near address ${a}, copied`);
    // with --body the near addresses are parts alone, and where none is near the hint of --body says why
    assert.deepEqual(runJ(['-C', shop, 'at', 'vat', '--body']).json.result, { hint: catalog.get('hint at body') }, '--body');
    assert.deepEqual(runJ(['-C', shop, 'at', 'vat', 'prepare-a-quote']).json.result, { hint: catalog.get('hint at several') }, 'several addresses');
    assert.equal(runJ(['-C', shop, 'at', 'qqqqqq', '--brief']).json.result, null, 'nothing near at all: no hint, the result null');

    const page = run(['data', 'guide', 'put-a-figure-in-a-table']);
    assert.equal(page.status, 0);
    assert.equal(page.stdout, run(['data', 'guide/shape/put-a-figure-in-a-table/SKILL.md']).stdout);
    assert.equal(run(['data', 'guide/shape']).stdout, 'hint: Did you mean: guide/shape/AGENTS.md?\n');
    assert.equal(run(['data', 'guide/shape/']).stdout, 'hint: Did you mean: guide/shape/AGENTS.md?\n');
    assert.equal(run(['data', 'operations.tsb']).stdout, 'hint: Did you mean: operations.tsv?\n');
    assert.equal(run(['data', 'guide/AGENTS.md']).status, 0);
    assert.equal(run(['data', 'guide']).status, 0);
    // the list of the guide says how a page is read: its last line is the call that reads the index, which passes
    const listed = run(['data', 'guide']).stdout.trimEnd().split('\n');
    assert.equal(listed.at(-1), `hint: ${fillMessage(catalog.get('hint data guide'), { path: 'guide/AGENTS.md' })}`);
    assert.equal(run(/: base (data \S+)$/.exec(listed.at(-1))[1].split(' ')).status, 0, 'the call the list names reads the page');
    assert.deepEqual(Object.keys(runJ(['data', 'guide']).json.result), ['files', 'hint']);
    assert.equal(runJ(['data']).json.result.hint, undefined, 'the list of the data files has no hint');
    assert.equal(runJ(['data', '../package.json']).json.refusal?.cause, 'unknown word', 'a name is never a path out of the data files');
  });

  await test('data: a page of the guide is read by every name the kernels and START-HERE give it, and a name of several pages reads none', () => {
    // each page the kernels name after `base data guide` is read by that name, alone or after `data guide`, with the
    // bytes of its path; each `base data` call of START-HERE is read as written
    const guidePaths = runJ(['data', 'guide']).json.result.files.map((f) => f.name);
    const pageNamed = (name) => guidePaths.filter((p) => p.split('/').includes(name) && p.endsWith('/SKILL.md'));
    let named = 0;
    // each page the kernels name after `base -C <guide> find` is opened by `at` in the guide folder `version` names
    const guide = runJ(['version']).json.result.guide;
    for (const file of ['kernel.en.md', 'kernel.fr.md', 'kernel.pages.en.md', 'kernel.pages.fr.md']) {
      const text = readFileSync(join(BUILD, 'data', file), 'utf8');
      for (const sentence of text.split(/(?<=\.) /).filter((x) => x.includes('`base -C <guide> find`'))) {
        for (const [, name] of sentence.matchAll(/`([a-z][a-z-]*(?:\/[a-z-]+)*)`/g)) {
          assert.equal(run(['-C', guide, 'at', name]).status, 0, `${file}: base -C <guide> at ${name}`);
          named++;
        }
      }
    }
    assert.ok(named >= 8, `pages of the guide named in the kernels: ${named}`);
    for (const file of ['START-HERE.md', 'START-HERE.fr.md']) {
      const text = readFileSync(join(BUILD, file), 'utf8');
      for (const [, words] of text.matchAll(/`(?:node \S+ |base )(data [^`]+)`/g)) assert.equal(run(words.split(' ')).status, 0, `${file}: ${words}`);
      for (const [, name] of text.matchAll(/`([a-z]+(?:-[a-z]+)+)`/g)) {
        if (pageNamed(name).length > 0) assert.equal(run(['data', name]).status, 0, `${file}: base data ${name}`);
      }
    }
    // a name that two pages have reads neither: the hint gives the call that reads each, and each passes
    const copy = join(workRoot, 'build-two-pages');
    cpSync(join(BUILD, 'src'), join(copy, 'src'), { recursive: true });
    cpSync(join(BUILD, 'data'), join(copy, 'data'), { recursive: true });
    cpSync(join(BUILD, 'package.json'), join(copy, 'package.json'));
    const change = join(copy, 'data', 'guide.edits');
    writeFileSync(change, readFileSync(change, 'utf8') + JSON.stringify(['write', 'file', 'guide/verify/correct-a-mistake/SKILL.md', '# Another page\n']) + '\n');
    const bin = join(copy, 'src', 'cli.mjs');
    for (const words of [['correct-a-mistake'], ['guide', 'correct-a-mistake'], ['guide/correct-a-mistake/SKILL.md']]) {
      const two = runJ(['data', ...words], { bin }).json;
      assert.deepEqual(ref2(two.refusal), ['R01', 'unknown word'], words.join(' '));
      assert.equal(two.refusal?.argument, words.at(-1), words.join(' '));
      assert.equal(two.result.hint, fillMessage(catalog.get('hint data pages'), { calls: 'base data guide/shape/correct-a-mistake/SKILL.md or base data guide/verify/correct-a-mistake/SKILL.md' }), words.join(' '));
      for (const [, call] of two.result.hint.matchAll(/base (data \S+)/g)) assert.equal(run(call.split(' '), { bin }).status, 0, call);
    }
    assert.equal(run(['data', 'shape/correct-a-mistake'], { bin }).stdout, run(['data', 'guide/shape/correct-a-mistake/SKILL.md'], { bin }).stdout, 'a longer name still names one page');
  });

  // What `tools/list` answers, read from a server started with every permission: each tool once, in the order of the
  // table of the tools (program §4.2, The tools), which gives the description of each; the description of apply ends
  // with the example that `R05 not a change` prints. Both are compared with what the program says, never with its
  // source.
  const listedTools = async () => {
    const runsDir = join(workRoot, 'list-runs');
    mkdirSync(runsDir, { recursive: true });
    let listed = null;
    await withHttpServer(['-C', shop, 'serve', '--write', '--run', '--runs', runsDir], async (_call, _init, { port, token }) => {
      const r = await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/list', params: {} }),
        signal: AbortSignal.timeout(20000),
      });
      listed = (await r.json()).result.tools;
    });
    return listed;
  };

  // A fresh assistant reads the form of a change in `tools/list` before its first `change`, not in a refusal: the
  // description gives the example that `R05 not a change` prints, and the two cannot drift apart in silence.
  await test('the server: the description of change gives the form of its edits, as R05 not a change prints it', { holds: ['B1.K54', 'B1.R22'] }, async () => {
    const refused = proposeJ(shop, '-', { input: 'x\n' }).json;
    assert.deepEqual(ref2(refused.refusal), ['R05', 'not a change']);
    const example = /^1: not a JSON array, (for example .*)$/.exec(refused.refusal?.argument);
    assert.ok(example, `the argument of R05 not a change gives an example: ${refused.refusal?.argument}`);
    const change = (await listedTools()).find((t) => t.name === 'change');
    assert.ok(change, 'tools/list offers change');
    assert.ok(change.description.includes(` edits holds one JSON array per line, ${example[1]};`), change.description);
  });

  // The table of the tools gives the description of each (program §4.2, The tools): the table and what `tools/list`
  // returns are the same bytes, in the same order, so that neither can drift in silence.
  await test('the server: each tool has the description of the table of 4.2, byte for byte', async () => {
    const spec = readFileSync(join(BUILD, 'specs', 'program.md'), 'utf8');
    const section = spec.slice(spec.indexOf('\n### 4.2 The tools\n'), spec.indexOf('\n### 4.3 '));
    const table = [...section.matchAll(/^\| `(\w+)` \| `([^`\n]*)` \|$/gm)].map((m) => [m[1], m[2]]);
    assert.deepEqual(table.map(([name]) => name), SERVER_TOOLS.map((t) => t.name), 'the table of 4.2 lists the server tools of src/ops/table.mjs in order');
    const given = (await listedTools()).map((t) => [t.name, t.description]);
    assert.deepEqual(given, table, 'tools/list of a server started with --write, --run and --runs, and the table of 4.2');
  });

  await test('the server: an unknown property has its hint, a value of another JSON type is written as JSON, R06 no allowance gives the line for whoever starts it', async () => {
    await withServer(['-C', shop, 'serve', '--run', ...allowed(shop, null)], async (call) => {
      const unknown = await call('find', { wrds: ['x'] });
      assert.deepEqual(ref2(unknown.refusal), ['R01', 'unknown word']);
      assert.equal(unknown.refusal?.argument, 'wrds');
      assert.deepEqual(unknown.result, { hint: 'Did you mean: words?' });
      assert.equal(unknown.refusal?.message, catalog.get('R01 unknown word'), 'no advice about the word -- on the server');
      const bogus = await call('find', { words: ['x'], bogus: 1 });
      assert.deepEqual(ref2(bogus.refusal), ['R01', 'unknown word']);
      assert.equal(bogus.result, null, 'a property is no value that starts with -: no hint, the result null');
      // a property written without its `_` is near its name (find lost in_text and test lost strict_finding in 2.0;
      // why keeps way_of_working)
      const near = await call('why', { rule: 'x', wayofworking: 'y' });
      assert.deepEqual(near.result, { hint: 'Did you mean: way_of_working?' });
      const form = await call('find', { limit: '3' });
      assert.deepEqual(ref2(form.refusal), ['R01', 'form']);
      assert.equal(form.refusal?.argument, '3', 'a value outside its form stands as the word given (I.4.1)');
      // No line of the allowance file of the start lists the tool: nothing runs, and the hint is the line that whoever
      // starts the server adds, for this root, this tool and these bytes; no call grants it from the conversation.
      const effect = await call('run', { address: 'dispatch#tool-send-quote', values: ['recipient=a@b.ch', 'quote_id=Q1'] });
      assert.deepEqual(ref2(effect.refusal), ['R06', 'no allowance']);
      assert.equal(effect.refusal?.argument, 'dispatch#tool-send-quote');
      assert.equal(effect.result.effect, 'mail.send: queues the quote email');
      assert.equal(effect.result.executed, null, 'nothing ran');
      const [before] = catalog.get('hint run no allowance server').split('{line}');
      assert.ok(runNext(effect).startsWith(before), runNext(effect));
      const line = JSON.parse(runNext(effect).slice(before.length));
      assert.deepEqual([line[0], line[1], line[2], line[4]], ['allow', realpathSync.native(shop), 'dispatch#tool-send-quote', [['dispatch#tool-send-quote', effect.result.digest]]]);
      assert.deepEqual(effect.arguments.values, ['recipient=a@b.ch', 'quote_id=Q1'], 'a refusal that is no reading of words carries the arguments');
      const row = await call('at', { address: 'vat.md#vat-rates[standart]' });
      assert.match(row.result.texts[0].text, /^\| else \| ask accounting \|$/, 'the else row answers, on the server as on the command line');
      const check = await call('check', {});
      assert.equal('hint' in check.result, false, 'no result of an answer holds a member hint (Part 1, I.4.4)');
      assert.equal(check.columns, undefined);
    });
  });

  // -------------------------------------------------------------------------------------------------
  // The tables of messages, and what `version` prints (program §7.4, Messages; §10.4, What the program says of
  // itself).

  await test('a table of messages that cannot be used is R07 no messages with its path and line; nothing of it is skipped in silence', () => {
    const refused = (name, text) => {
      const table = join(workRoot, name);
      writeFileSync(table, text);
      const cfg = join(workRoot, name + '.json');
      writeFileSync(cfg, JSON.stringify({ messages: { fr: table } }));
      return { table, r: run(['--lang', 'fr', '--config', cfg, 'version']) };
    };
    const message = `refused: R07 no messages: ${catalog.get('R07 no messages')}`;
    for (const [name, text, line] of [
      ['unknown.tsv', 'R01 hint\tVouliez-vous dire :\nR01.unknown_word\tMot inconnu.\n', 2],
      ['twice.tsv', 'R01 hint\tA\nR01 hint\tB\n', 2],
      ['places.tsv', 'hint check due\tSans la place.\n', 1],
      ['extra-place.tsv', 'R01 hint\tAvec {n}\n', 1],
      ['format.tsv', 'R01 hint\tA\n\nR01 too many\tB\n', 2],
      ['notab.tsv', 'R01 hint Vouliez-vous dire\n', 1],
      ['crlf.tsv', 'R01 hint\tA\r\n', 1],
    ]) {
      const { table, r } = refused(name, text);
      assert.equal(r.status, 2, name);
      assert.equal(r.stderr, `${message} fr ${table}:${line}\n`, name);
    }
    const gone = join(workRoot, 'gone.json');
    writeFileSync(gone, JSON.stringify({ messages: { fr: join(workRoot, 'not-there.tsv') } }));
    assert.equal(run(['--lang', 'fr', '--config', gone, 'version']).stderr, `${message} fr ${join(workRoot, 'not-there.tsv')}\n`);
    // no table at all for the language: the language alone, also from `lang` of the configuration. French ships.
    assert.equal(run(['--lang', 'es', 'version']).stderr, `${message} es\n`);
    assert.equal(run(['-C', hut, '--lang', 'es', 'check']).stderr, `${message} es\n`);
    assert.equal(run(['--lang', 'fr', 'version']).status, 0, 'French ships with the program');
    const langOnly = join(workRoot, 'lang-only.json');
    writeFileSync(langOnly, JSON.stringify({ lang: 'es' }));
    assert.equal(run(['-C', hut, '--config', langOnly, 'check']).stderr, `${message} es\n`);
  });

  await test('version: a translation is current or stale by its source lines; shipped tables are named; the interpreters in force are printed', () => {
    const digest = (name) => sha(readFileSync(join(BUILD, 'data', name)));
    const program = digest('messages-en.tsv');
    const studio = digest('messages-studio.en.tsv');
    const one = 'R01 hint\tVouliez-vous dire :\n';
    const two = one + 'E101\tCette entrée n’est pas un fichier ordinaire.\n';
    const state = (name, text) => {
      const table = join(workRoot, name);
      writeFileSync(table, text);
      const cfg = join(workRoot, name + '.json');
      writeFileSync(cfg, JSON.stringify({ lang: 'fr', messages: { fr: table } }));
      const j = runJ(['--config', cfg, 'version']).json;
      assert.equal(j.exit, 0, name + JSON.stringify(j.refusal));
      assert.deepEqual(j.result.messages.slice(0, 1), [{ language: 'en', path: 'shipped:messages-en.tsv', state: 'current' }], 'the English table comes first, whatever the language of the call');
      const langs = j.result.messages.map((m) => m.language);
      assert.equal(new Set(langs).size, langs.length, `duplicate language entries in version.messages: ${JSON.stringify(langs)}`);
      // One entry per table in use for the language of the call, English first (program.md 10.4, `messages`).
      assert.deepEqual(langs, ['en', 'fr'], `expected the tables of en and of the language of the call, got ${JSON.stringify(langs)}`);
      const frEntry = j.result.messages.find((m) => m.language === 'fr');
      assert.ok(frEntry, 'a table named in the configuration stands in the place of the one the program ships');
      assert.equal(frEntry.path, table);
      return frEntry.state;
    };
    assert.equal(state('current.tsv', `# source ${program}\n${one}`), 'current');
    const withStudio = `${two}S.chrome.tab.try\tEssayer\n`;
    assert.equal(state('current-named.tsv', `# source ${program} messages-en.tsv\n# source ${studio} messages-studio.en.tsv\n${withStudio}`), 'current');
    assert.equal(state('other-digest.tsv', `# source sha256:${ZERO}\n${one}`), 'stale');
    assert.equal(state('no-line.tsv', one), 'stale');
    assert.equal(state('one-of-two.tsv', `# source ${program} messages-en.tsv\n${withStudio}`), 'stale');
    assert.equal(state('nameless-two.tsv', `# source ${program}\n${withStudio}`), 'stale');
    assert.equal(state('unknown-name.tsv', `# source ${program} messages-klingon.tsv\n${one}`), 'stale');
    assert.equal(state('bad-source.tsv', `# source of this table: me\n${one}`), 'stale');
    assert.equal(state('comment.tsv', `# translated by hand\n# source ${program}\n${one}`), 'current');

    const v = runJ(['version']).json;
    // The program follows SemVer and prints the format it reads, in `version` and in every envelope, form 2 (CONCEPTION 7.4,
    // 4.6): the members `head` and `next` stand in every envelope, empty where an answer has none.
    assert.match(v.result.program, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/, 'the version of the program is no SemVer');
    assert.deepEqual([v.form, v.format, v.head, v.next], [3, v.result.format, [], []]);
    assert.deepEqual(Object.keys(v).slice(-3), ['result', 'head', 'next']);
    assert.deepEqual(v.result.messages, [{ language: 'en', path: 'shipped:messages-en.tsv', state: 'current' }]);
    assert.deepEqual(runJ(['--lang', 'fr', 'version']).json.result.messages, [{ language: 'en', path: 'shipped:messages-en.tsv', state: 'current' }, { language: 'fr', path: 'shipped:messages-fr.tsv', state: 'current' }], 'the French table ships, current');
    assert.equal(v.columns, undefined);
    // On Windows `.py` is started with `py -3`, or `python` where `py` is not found: Python for Windows installs no python3.
    const py = process.platform !== 'win32' ? 'python3' : defaultInterpreters()['.py'].join(' ');
    assert.deepEqual(v.result.interpreters, [{ extension: '.js', command: 'node' }, { extension: '.mjs', command: 'node' }, { extension: '.py', command: py }, { extension: '.sh', command: 'sh' }]);
    // The members and their order are those of the table of program 10.4, read from the specification.
    const spec = readFileSync(join(BUILD, 'specs', 'program.md'), 'utf8');
    const at104 = spec.indexOf('\n### 10.4 What the program says of itself\n');
    assert.ok(at104 !== -1, 'specs/program.md has no section 10.4 What the program says of itself, which test/test-surfaces.mjs reads for the members of version');
    const table104 = spec.slice(at104, spec.indexOf('\n### ', at104 + 1)).split('| Member | Value |')[1].split('\n\n')[0];
    const members104 = [...table104.matchAll(/^\| `([a-z_]+)` \|/gm)].map((m) => m[1]);
    assert.ok(members104.length > 0, 'the table of program 10.4 lists no member');
    assert.deepEqual(Object.keys(v.result), [...members104, 'environment', 'executable', 'language_rule'], 'base version --json: the members of result are those of the table of program 10.4, in its order, followed by the 2.0 runtime fields');
  });

  await test('version and data: the suite digest is the one of suite/MANIFEST; kernels are read from kernels.tsv, and a missing one is a defect', () => {
    const manifest = readFileSync(join(BUILD, 'suite', 'MANIFEST'));
    const v = runJ(['version']).json;
    assert.equal(v.result.suite, sha(manifest));
    assert.equal(run(['data', 'MANIFEST']).stdout, manifest.toString('utf8'));
    // the tables of the 2.0 suite that the program reads, copied into data/ under the names they have in suite/
    // conflict-names.tsv is no file of the suite: it is the program's own list in data/ (format 3.1, A conflicted copy).
    for (const name of ['casefold.txt', 'ccc.txt', 'chars.txt', 'codes.tsv', 'compose.txt', 'decomp.txt', 'effects.tsv', 'harness-keys.tsv', 'ignorable.txt', 'names-refused.tsv', 'page-text.tsv', 'words.tsv']) {
      assert.ok(readFileSync(join(BUILD, 'data', name)).equals(readFileSync(join(BUILD, 'suite', name))), name);
    }
    const rows = readFileSync(join(BUILD, 'data', 'kernels.tsv'), 'utf8').split('\n').filter(Boolean).slice(1).map((l) => l.split('\t'));
    // The last two cells of a row are the verdict and withdrawn-in: a withdrawn text is listed with the release that withdrew it.
    assert.deepEqual(v.result.kernels, rows.map((r) => ({ file: r[0], language: r[1], digest: sha(readFileSync(join(BUILD, 'data', r[0]))), verdict: r.at(-2), state: r.at(-1) === '' ? 'current' : `withdrawn in ${r.at(-1)}` })));

    // a build whose kernels.tsv names a file it does not hold: R09 defect, exit 3, never an empty digest
    const copy = join(workRoot, 'build-copy');
    cpSync(join(BUILD, 'src'), join(copy, 'src'), { recursive: true });
    cpSync(join(BUILD, 'data'), join(copy, 'data'), { recursive: true });
    cpSync(join(BUILD, 'package.json'), join(copy, 'package.json'));
    const tsv = join(copy, 'data', 'kernels.tsv');
    const original = readFileSync(tsv, 'utf8');
    writeFileSync(tsv, original + ['kernel.ghost.en.md', 'en', `sha256:${ZERO}`, '0', '[none]', '', '', '', '', '', '', '', 'not measured', ''].join('\t') + '\n');
    const ghost = runJ(['version'], { bin: join(copy, 'src', 'cli.mjs') }).json;
    assert.deepEqual(ref2(ghost.refusal), ['R09', 'defect']);
    assert.ok(ghost.refusal?.argument.includes('kernel.ghost.en.md'), ghost.refusal?.argument);
    assert.equal(ghost.exit, 3);
    writeFileSync(tsv, original.replace('\tnot measured\t\n', '\tperhaps\t\n'));
    const cell = runJ(['version'], { bin: join(copy, 'src', 'cli.mjs') }).json;
    assert.deepEqual(ref2(cell.refusal), ['R09', 'defect']);
  });

  // -------------------------------------------------------------------------------------------------
  // Annex C: what the help and the messages name exists

  await test('help: every option it names is read under its word, and every literal form it prints is taken', () => {
    const help = readFileSync(join(BUILD, 'data', 'help.en.txt'), 'utf8');
    const usage = help.split('\n').filter((l) => /^ {2}[a-z]/.test(l));
    assert.ok(usage.length >= 15, 'usage lines of the help');
    for (const line of usage) {
      const word = line.trim().split(' ')[0];
      for (const option of new Set(line.match(/--[a-z][a-z-]*/g) || [])) {
        // `serve` with one of its options alone starts a server, which ends with its standard input and prints nothing
        const r = run(['--json', '-C', hut, word, option], { input: '' });
        assert.ok(!/"unknown word"/.test(r.stdout) && !/unknown word/.test(r.stderr), `${word} ${option}: ${r.stdout.slice(0, 200)}`);
        assert.ok([0, 1, 2].includes(r.status), `${word} ${option}: exit ${r.status}`);
      }
    }
    for (const option of ['-C', '--state', '--json', '--lang', '--config']) assert.ok(help.includes(option), option);
    // the grant of the help is in its canonical form, and `allow` takes it
    const grant = /base allow "([^"]+)"/.exec(help)?.[1];
    assert.ok(grant, 'the help shows a grant given to base allow');
    assert.equal(canonicalGrant(parseGrant(grant)), grant);
    const shownGrant = runJ(['-C', hut, 'allow', grant, '--allowances', join(workRoot, 'help-grant.jsonl')]).json;
    assert.deepEqual([shownGrant.exit, shownGrant.result.grant], [0, grant]);
    // an option written with ... is given once per value
    assert.ok(help.includes('--meta a=1 --meta b=2'));
    assert.equal(runJ(['-C', hut, 'find', '--meta', 'a=1', '--meta', 'b=2']).json.exit, 0);
    // the commands the last lines print
    for (const cmd of [...help.matchAll(/base data [a-zA-Z./-]+[a-zA-Z]/g)].map((m) => m[0].split(' ').slice(1))) {
      assert.equal(run(cmd).status, 0, cmd.join(' '));
    }
    // the edit that starts a folder
    const fresh = join(workRoot, 'fresh');
    mkdirSync(fresh);
    assert.ok(help.includes('["start","<title>"]'));
    assert.equal(proposeJ(fresh, '-', { input: '["start","A title"]\n' }).json.exit, 0);
    // the row address of the help
    assert.ok(help.includes('<table>[<value>,...]'));
    // the options of every name that print and run nothing are advertised once each
    for (const word of ['--help', '--version']) assert.ok(help.includes(word), word);
    // every operation and command of the table is in the help
    for (const line of readFileSync(join(BUILD, 'data', 'operations.tsv'), 'utf8').split('\n').filter(Boolean).slice(1).filter((l) => l.endsWith('\t'))) {
      assert.ok(new RegExp(`^  ${line.split('\t')[0]}( |$)`, 'm').test(help), line.split('\t')[0]);
    }
  });

  await test('messages: every command a message names is read as written once its places are filled', () => {
    const fill = { '<revision>': 'HEAD', '<its path>': 'shared/safety', '<title>': 'A title', '<date>': '2027-01-31' };
    // the places of a program message are filled first, with values the program itself would give them
    const places = { path: 'guide/shape/add-a-rule/SKILL.md', root: 'b=/tmp/b', version: '2.0', old: 'kernel.pre-2.0.en.md', file: 'kernel.en.md', page: 'guide/verify/set-up-a-harness/SKILL.md', date: '2026-12-10', harnesses: 'claude-code' };
    const program = (code, m) => (messagePlaces(m).every((p) => p.slice(1, -1) in places) ? fillMessage(m, places) : m);
    const filled = (s) => s.replace(/<[^>]+>/g, (m) => fill[m] ?? assert.fail(`no value for the place ${m} of ${s}`));
    let commands = 0;
    for (const file of ['messages-en.tsv']) {
      for (const line of readFileSync(join(BUILD, 'data', file), 'utf8').split('\n').filter(Boolean)) {
        const [code, message] = [line.slice(0, line.indexOf('\t')), line.slice(line.indexOf('\t') + 1)];
        const spans = /^[EN]\d{3}$/.test(code) ? [...message.matchAll(/`(base [^`]+)`/g)].map((m) => m[1]) : [...program(code, message).matchAll(/base (?:data \S*[a-z]|help)/g)].map((m) => m[0]);
        for (const span of spans) {
          const words = filled(span).split(' ').slice(1);
          if (words[0] === 'help' && code === 'hint help') continue; // the sentence names the command, it is no call
          const j = runJ(['-C', hut, ...words], { input: '' }).json;
          commands++;
          const cause = j.refusal ? `${j.refusal?.code} ${j.refusal?.cause}` : 'answered';
          // a span that is the name of an operation alone (`base at`) names it and is no whole call: its
          // arguments may lack, and nothing else of it may be refused
          const refused = words.length === 1 ? /^R01 (unknown word|form|too many|twice|together)$/ : /^R01 (unknown word|form|missing|too many|twice|together)$/;
          assert.ok(!refused.test(cause), `${code}: \`${span}\` is refused with ${cause}`);
          // a page of `base data` that a message names is read: a wrong path would be R02, which the line above lets by
          if (words[0] === 'data' && words.length === 2) assert.equal(cause, 'answered', `${code}: \`${span}\` reads no page`);
        }
        for (const change of message.match(/\[\\?"[a-z]+\\?",[^\]]*\]/g) || []) {
          const edit = JSON.parse(filled(change));
          const j = proposeJ(hut, '-', { input: JSON.stringify(edit) + '\n' }).json;
          assert.notEqual(j.refusal?.[1], 'not a change', `${code}: ${change}`);
        }
      }
    }
    assert.ok(commands >= 9, `commands named by the messages: ${commands}`);
    // N401 names a reference that the program reads
    const n401 = readFileSync(join(BUILD, 'data', 'messages-en.tsv'), 'utf8').split('\n').find((l) => l.startsWith('N401\t'));
    assert.ok(n401.includes('`base change --from rev:<revision>`'));
    assert.equal(runJ(['-C', hut, 'change', '--from', 'HEAD']).json.refusal?.cause, 'form', 'a bare revision is no reference');
  });

  await test('the hint messages name only options that the operation takes; every code the program prints is in the catalog', () => {
    const ops = new Map(readFileSync(join(BUILD, 'data', 'operations.tsv'), 'utf8').split('\n').filter(Boolean).map((l) => [l.split('\t')[0], l]));
    for (const [code, op] of [['hint find kind', 'find'], ['hint find kind withdrawn', 'find'], ['hint find nothing', 'find'], ['hint check due', 'check'], ['hint at brief', 'at'], ['hint at body', 'at']]) {
      for (const option of catalog.get(code).match(/--[a-z-]+/g)) assert.ok(ops.get(op).includes(option), `${code}: ${option}`);
    }
    // `serve` is a command of 3.2, not an operation of data/operations.tsv: its option is read in the help
    for (const code of ['hint serve folders option', 'hint serve port']) {
      for (const option of catalog.get(code).match(/--[a-z-]+/g)) assert.ok(run(['help']).stdout.includes(option), `${code}: ${option}`);
    }
    // the four causes of R03 that a partial state or a state none gives (CONCEPTION 6.4)
    for (const code of ['R03 incomplete', 'R03 no BASE folder', 'R03 withheld', 'R03 set aside']) assert.ok(catalog.has(code), code);
    for (const code of ['R01 hint', 'hint find kind', 'hint find kind withdrawn', 'hint find nothing', 'hint busy', 'hint no hard links', 'hint check due', 'hint check remarks', 'hint test none', 'hint test finder', 'hint help', 'hint call', 'hint at several', 'hint data guide', 'hint data pages', 'hint serve port', 'hint init', 'hint value', 'hint value run', 'hint spaces', 'hint run connector', 'hint no folder', 'hint no repository', 'hint no revision', 'hint expect', 'hint not written', 'R01 twice', 'R07 no messages', 'R06 invalid grant', 'R06 witness mismatch', 'hint serve folders option', 'hint serve folders', 'R06 no allowance', 'R03 served state differs from the pinned one', 'hint at brief', 'hint at body', 'R03 not yet agreed code', 'R06 call not shown', 'R06 attest needs a person', 'R06 not attested', 'R06 package tool', 'hint run no allowance', 'hint run no allowance local', 'hint run no allowance server', 'hint run call not shown', 'hint run call not shown server', 'hint run attest', 'hint run package tool', 'hint allow tool', 'hint allow grant', 'hint grant write']) {
      assert.ok(catalog.has(code), code);
    }
    // the hints of a refusal of the state or of a witness hold on every surface: they name no option
    for (const code of ['hint no folder', 'hint no repository', 'hint no revision', 'hint expect', 'hint not written', 'hint busy', 'hint no hard links', 'hint at several', 'hint spaces', 'hint check remarks']) assert.ok(!/--[a-z]/.test(catalog.get(code)), code);
    assert.ok(!catalog.has('R06 effect'), 'R06 effect left with --allow-effect');
    // the hints of `apply` left with it: `keep` makes the commit in a Git work tree, and an empty change prints no witness
    for (const gone of ['hint apply empty', 'hint apply history']) assert.ok(!catalog.has(gone), `${gone} left with apply`);
    const refusals = readFileSync(join(BUILD, 'data', 'refusals.tsv'), 'utf8').split('\n').filter(Boolean).slice(1).filter((l) => l.endsWith('\t'));
    const suiteRefusals = readFileSync(join(BUILD, 'suite-interface', 'refusals.tsv'), 'utf8').split('\n').filter(Boolean).slice(1).filter((l) => l.endsWith('\t'));
    assert.deepEqual(refusals, suiteRefusals, 'data/refusals.tsv matches suite-interface/refusals.tsv');
    assert.ok(catalogLines.length > refusals.length, 'data/messages-en.tsv holds every refusal and the program hints');
    assert.deepEqual(catalogLines.slice(0, refusals.length).map((l) => l.split('\t')[0]), refusals.map((l) => l.split('\t').slice(0, 2).join(' ')));
    // a refusal message names no option, but for the one that is about an option
    for (const l of catalogLines.slice(0, refusals.length)) {
      const [code, message] = l.split('\t');
      if (code === 'R01 budget exceeded') continue;
      assert.ok(!/--[a-z]/.test(message), `${code} names an option`);
    }
  });

  await test('serve --http on a port another program holds: R04 not read with the hint that names --http, exit 3', async () => {
    const holder = createServer();
    await new Promise((res) => holder.listen(0, '127.0.0.1', res));
    const port = holder.address().port;
    try {
      const text = run(['-C', hut, 'serve', '--http', String(port)]);
      assert.equal(text.status, 3);
      assert.equal(text.stdout, `hint: ${catalog.get('hint serve port')}\n`);
      assert.equal(text.stderr, `refused: R04 not read: Nothing was read. 127.0.0.1:${port}\n`);
      const j = runJ(['-C', hut, 'serve', '--http', String(port)]).json;
      assert.deepEqual(ref2(j.refusal), ['R04', 'not read']);
      assert.deepEqual(j.result, { hint: catalog.get('hint serve port') });
    } finally {
      await new Promise((res) => holder.close(res));
    }
  });

  // -------------------------------------------------------------------------------------------------
  // Refusals and hints (2.2, 2.4, 2.5, 4.1, 7.4): each output has its case

  await test('form refusals give the value as given (Part 1, I.4.4) and carry the arguments, on the command line and by the server', async () => {
    const from = runJ(['-C', hut, 'change', '--from', 'HEAD']).json;
    assert.deepEqual(ref2(from.refusal), ['R01', 'form']);
    assert.equal(from.refusal?.argument, 'HEAD');
    assert.equal(from.arguments.from, 'HEAD');
    const state = runJ(['-C', hut, '--state', 'HEAD', 'change', '--from', 'disk']).json;
    assert.equal(state.refusal?.argument, 'HEAD', 'the argument of the global --state is its value as given');
    const pack = runJ(['-C', hut, 'at', 'reception/booking', '--pack', 'ten']).json;
    assert.equal(pack.refusal?.argument, 'ten');
    assert.equal(pack.arguments.pack, 'ten', 'the value as received, not {}');
    for (const [option, value] of [['--limit', '0'], ['--pack', 'x']]) {
      const op = option === '--limit' ? ['find', 'x', option, value] : ['at', 'reception/booking', option, value];
      const j = runJ(['-C', hut, ...op]).json;
      assert.deepEqual(ref2(j.refusal), ['R01', 'form'], option);
      assert.equal(j.refusal?.argument, value, option);
      assert.equal(j.arguments[option.slice(2)], value, option);
    }
    await withServer(['-C', hut, 'serve'], async (call) => {
      const s1 = await call('change', { from: 'HEAD' });
      assert.equal(s1.refusal?.argument, 'HEAD');
      assert.equal(s1.arguments.from, 'HEAD');
      const s2 = await call('check', { state: 'HEAD' });
      assert.equal(s2.refusal?.argument, 'HEAD');
      assert.deepEqual(s2.arguments, runJ(['-C', hut, '--state', 'HEAD', 'check']).json.arguments, 'the server writes the arguments as the command line does, not {}');
      const s3 = await call('at', { address: 'reception/booking', pack: 'ten' });
      assert.equal(s3.refusal?.argument, 'ten');
      assert.equal(s3.arguments.pack, 'ten');
      for (const k of ['state', 'part', 'kind']) {
        const e = await call(k === 'state' ? 'check' : 'find', { [k]: '' });
        assert.deepEqual(ref2(e.refusal), ['R01', 'form'], k);
        assert.equal(e.refusal?.argument, '', `the server refuses an empty ${k}`);
      }
    });
  });

  // `change` says its hint in the entry `change-stopped` of next, after the words that say nothing is written.
  await test('a reference with no prefix has a hint that, copied, passes; in a folder with no history too', () => {
    const stopped = (j) => j.next.find((n) => n.id === 'change-stopped')?.text ?? null;
    const plain = runJ(['-C', hut, 'change', '--from', 'HEAD']).json;
    assert.deepEqual(ref2(plain.refusal), ['R01', 'form']);
    assert.equal(plain.refusal?.argument, 'HEAD');
    assert.equal(plain.result, null);
    assert.equal(stopped(plain), 'the change shown is not written: Did you mean: rev:HEAD?', 'the hint stands where no git is too: the form is right');
    assert.equal(run(['-C', hut, 'change', '--from', 'HEAD']).stdout, 'next: the change shown is not written: Did you mean: rev:HEAD?\n');
    assert.deepEqual(runJ(['-C', hut, '--state', '../hut', 'check']).json.result, { hint: 'Did you mean: dir:../hut?' });
    assert.ok(!stopped(runJ(['-C', hut, 'change', '--from', 'x:y']).json).includes('Did you mean'), 'a value with a colon gets no hint');
    // in a folder that keeps a history, the hint copied passes
    const dir = join(workRoot, 'hut-git');
    cpSync(hut, dir, { recursive: true });
    git(dir, 'init', '-q');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '-m', 'base');
    const hint = stopped(runJ(['-C', dir, 'change', '--from', 'HEAD']).json);
    const meant = hint.slice('the change shown is not written: Did you mean: '.length, -1);
    assert.equal(runJ(['-C', dir, 'change', '--from', meant]).json.exit, 0, `the hint ${meant}, copied, is read`);
  });

  await test('R05 invalid state says what a change can do on a folder that is not started, and the number of the edit', () => {
    const dir = join(workRoot, 'not-started');
    mkdirSync(dir, { recursive: true });
    const change = '["start","Shop"]\n["write","file","notes.md","# Notes\\n"]\n["write","rule",".#always-ask","Always ask."]\n';
    const r = run(['-C', dir, 'change', '--edits', '-'], { input: change });
    assert.equal(r.status, 2);
    assert.equal(r.stderr, 'refused: R05 invalid state: The folder is invalid or not started yet: a change can then only start, pin, fetch, replace, write a file, and move or drop a path. The change was not written. 3\n');
    // the edits it names are the ones 2.13 allows on an invalid state
    const spec = readFileSync(join(BUILD, 'specs', 'program.md'), 'utf8');
    assert.ok(spec.includes('only the edits that need no thing are possible: `start`, `pin`, `fetch`, `replace`, and `write` with the kind `file`, `move` and `drop`'));
  });

  await test('an empty value of an option is R01 form with the value as given, empty, never the current folder read in silence', () => {
    for (const [args, name] of [
      [['-C', '', 'check'], 'C'],
      [['-C', hut, '--state', '', 'check'], 'state'],
      [['-C', hut, '--lang', '', 'check'], 'lang'],
      [['-C', hut, '--config', '', 'check'], 'config'],
      [['-C', hut, 'change', '--edits', ''], 'edits'],
      [['-C', hut, 'check', '--on', ''], 'on'],
      [['-C', hut, 'find', '--part', '', 'x'], 'part'],
      [['-C', hut, 'find', '--kind', '', 'x'], 'kind'],
      [['-C', hut, 'at', 'reception/booking', '--pack', ''], 'pack'],
      [['-C', hut, 'change', '--from', ''], 'from'],
    ]) {
      const j = runJ(args, { cwd: hut }).json;
      assert.equal(j.exit, 2, args.join(' '));
      assert.deepEqual(ref2(j.refusal), ['R01', 'form'], args.join(' '));
      assert.equal(j.refusal?.argument, '', `${name}: ${args.join(' ')}`);
    }
  });

  await test('an output path inside the state says so; R06 invalid grant says the form of a grant', async () => {
    // (the report of check is `check --json` since 2.0; the path of an export follows the same rule)
    const exported = runJ(['-C', hut, 'serve', '--export', join(hut, 'r.html')]).json;
    assert.equal(exported.refusal?.argument, join(hut, 'r.html'));
    assert.ok(!existsSync(join(hut, 'r.html')));
    // A port the system hands out: should the refusal come after the bind one day, the call takes no port of another.
    const port = String(await freePort());
    const runs = spawnSync(process.execPath, [BASE_BIN, '--json', '-C', hut, 'serve', '--http', port, '--runs', join(hut, 'runs')], { encoding: 'utf8', timeout: 20000, env: { ...process.env, BASE_CONFIG: '' } });
    assert.equal(runs.status, 2, runs.stdout + runs.stderr);
    assert.equal(JSON.parse(runs.stdout).refusal?.argument, join(hut, 'runs'));
    // A grant is given to `allow`; one outside its grammar is refused, and no allowance file is written.
    const grantFile = join(workRoot, 'invalid-grant.jsonl');
    for (const [subject, hint] of [['mail.send (attest)', null], ['* (local)', null], ['mail.send (write)', catalog.get('hint grant write')]]) {
      const grant = runJ(['-C', hut, 'allow', subject, '--allowances', grantFile]).json;
      assert.deepEqual(ref2(grant.refusal), ['R06', 'invalid grant'], subject);
      assert.equal(grant.refusal?.message, catalog.get('R06 invalid grant'));
      assert.equal(grant.refusal?.argument, subject);
      assert.equal(grant.arguments.subject, subject, 'the arguments are carried');
      assert.deepEqual(grant.result, hint === null ? null : { hint }, subject);
    }
    assert.ok(!existsSync(grantFile), 'a refused grant writes no allowance file');
    // the options of 1.x that took a grant are no words of 2.0
    for (const words of [['run', 'reception/booking#tool-quote', 'nights=2', '--allow-effect', 'mail.send (local)'], ['run', 'reception/booking#tool-quote', 'nights=2', '--effect'], ['serve', '--run', '--allow-effect', 'mail.send (local)'], ['serve', '--run', '--allow-bytes', 'reception/booking#tool-quote']]) {
      const gone = runJ(['-C', hut, ...words], { input: '' }).json;
      assert.equal(gone.refusal?.code, 'R01', words.join(' ')); assert.ok(gone.refusal?.cause === 'unknown word' || gone.refusal?.cause === 'retired word', words.join(' ')); assert.equal(gone.refusal?.argument, words.find((w) => w.startsWith('--allow') || w === '--effect'), words.join(' '));
    }
  });

  await test('hints: guide and a first word with a space lead to data; --allow-write to --write; a second folder to its own --folders; each hint, copied, is read', () => {
    // `base guide <path>`: the hint is the call that reads the page, and that call, copied, passes at once
    const guide = run(['guide', 'propose-adoption']);
    assert.equal(guide.status, 2);
    assert.equal(guide.stdout, 'hint: A page of the guide is read by its path, or by its name alone where no other page has that name: base data guide/start/propose-adoption/SKILL.md\n');
    assert.equal(guide.stderr, `refused: R01 unknown word: ${catalog.get('R01 unknown word')} guide\n`);
    assert.equal(runJ(['guide', 'propose-adoption']).json.result.hint, fillMessage(catalog.get('hint data guide'), { path: 'guide/start/propose-adoption/SKILL.md' }));
    const copiedCall = /: base (data \S+)$/.exec(guide.stdout.trim())[1].split(' ');
    assert.equal(run(copiedCall).status, 0, 'the call the hint of base guide <path> names reads the page');
    assert.equal(runJ(['guide', '--lang', 'en', 'shape/add-a-rule']).json.result.hint, 'A page of the guide is read by its path, or by its name alone where no other page has that name: base data guide/shape/add-a-rule/SKILL.md', 'the word after guide is the next word that is no option');
    assert.equal(runJ(['guide guide/grammar-card.md']).json.result.hint, 'A page of the guide is read by its path, or by its name alone where no other page has that name: base data guide/grammar-card.md', 'two words typed as one');
    assert.equal(runJ(['guide', 'no-such-page-at-all']).json.result, null, 'a word that leads to no page gives no hint, as for data guide <word>: the result null');
    // `base guide` alone: the hint is the call that lists the guide, which passes
    assert.equal(run(['guide']).stdout, 'hint: Did you mean: base data guide?\n');
    assert.equal(run(['data', 'guide']).status, 0);
    // the chain from a page named without guide/ and with a slip: the hint, copied as printed, leads to the page, which is read
    const copied = runJ(['data', 'propose-adoption.md']).json;
    assert.deepEqual(ref2(copied.refusal), ['R01', 'unknown word']);
    assert.equal(copied.result.hint, 'A page of the guide is read by its path, or by its name alone where no other page has that name: base data guide/start/propose-adoption/SKILL.md', 'the whole call, not the bare path');
    assert.equal(run(['data', 'guide/start/propose-adoption/SKILL.md']).status, 0, 'the page the hint names is read');
    // a page named alone is read: the same bytes as by its path
    for (const [name, path] of [['propose-adoption', 'guide/start/propose-adoption/SKILL.md'], ['put-a-figure-in-a-table', 'guide/shape/put-a-figure-in-a-table/SKILL.md'], ['integrate-a-tool', 'guide/shape/integrate-a-tool/SKILL.md']]) {
      const r = run(['data', name]);
      assert.equal(r.status, 0, name);
      assert.equal(r.stdout, run(['data', path]).stdout, name);
    }
    assert.equal(runJ(['data', 'operations']).json.result.hint, 'Did you mean: operations.tsv?', 'a data file still comes first');
    const init = run(['init']);
    assert.equal(init.status, 2);
    assert.ok(!/Did you mean: start/.test(init.stdout), 'start is no word after base, so it is never the hint');
    const empty = join(workRoot, 'init-empty');
    mkdirSync(empty, { recursive: true });
    assert.ok(catalog.get('hint init').includes('base start "<title>"') && catalog.get('hint init').includes('base keep <witness> --edits .proposed/start.edits'));
    const preview = proposeJ(empty, '-', { input: '["start","My title"]\n' }).json;
    assert.equal(preview.refusal, null, JSON.stringify(preview.refusal));
    assert.match(preview.result.witness, witnessForm('v3'));
    assert.deepEqual(readdirSync(empty), [], 'the change shown wrote nothing');
    const started = runJ(['-C', empty, 'start', 'My title']).json;
    assert.equal(started.exit, 0, JSON.stringify(started.refusal));
    assert.deepEqual(readdirSync(empty), ['.proposed'], 'start wrote a file of the folder');
    assert.equal(runJ(['data guide']).json.result.hint, 'Did you mean: data?');
    const write = runJ(['-C', hut, 'serve', '--allow-write']).json;
    assert.deepEqual([ref2(write.refusal), write.result.hint], [['R01', 'unknown word'], 'Did you mean: --write?']);
    const roots = runJ(['-C', hut, 'serve', '--folders', `a=${hut}`, `b=${shop}`]).json;
    assert.deepEqual([ref2(roots.refusal), roots.result.hint], [['R01', 'too many'], fillMessage(catalog.get('hint serve folders option'), { folder: `b=${shop}` })]);
    // the form the hint gives, copied, starts a server whose initialize names both folders and nothing else
    return withHttpServer(['-C', hut, 'serve', '--folders', `a=${hut}`, '--folders', `b=${shop}`], async (call, init) => {
      const experimental = init.result.capabilities.experimental;
      assert.deepEqual(Object.keys(experimental), ['base'], 'initialize sends no member that 4.1 does not describe');
      assert.deepEqual(Object.keys(experimental.base).sort(), ['rootName', 'roots'], 'initialize sends no member that 4.1 does not describe');
      assert.deepEqual(experimental.base.roots, ['a', 'b']);
    });
  });

  await test('a reader that closes the output early ends the program quietly, with the exit of the result', async () => {
    const child = spawn(process.execPath, [BASE_BIN, 'data', 'guide.edits'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => (err += d));
    child.stdout.once('data', () => child.stdout.destroy());
    const code = await new Promise((done) => child.on('close', done));
    assert.equal(code, 0);
    assert.equal(err, '', 'no Node trace on the error output');
  });

  await test('runs refuses limit with run_id; a witness altered by one digit is R05 changed since shown and writes nothing', async () => {
    const runsDir = join(workRoot, 'runs-limit-check');
    mkdirSync(runsDir, { recursive: true });
    await withHttpServer(['-C', hut, 'serve', '--runs', runsDir], async (call) => {
      const r = await call('runs', { limit: 5, run_id: 'x' });
      assert.deepEqual(ref2(r.refusal), ['R01', 'together']);
      assert.equal(r.refusal?.argument, 'limit: not with run_id');
    });
    const dir = join(workRoot, 'shop-forged');
    cpSync(shop, dir, { recursive: true });
    const before = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
    const change = join(workRoot, 'forged.change');
    writeFileSync(change, '["set",".#always-look-up-vat-from-the-table","title","Always read VAT from the table"]\n');
    const preview = proposeJ(dir, change).json;
    assert.equal(preview.refusal, null, JSON.stringify(preview.refusal));
    const w = preview.result.witness;
    const forged = keepJ(dir, `${w.slice(0, -1)}${w.endsWith('0') ? '1' : '0'}`, change).json;
    assert.deepEqual(ref2(forged.refusal), ['R05', 'changed since shown']);
    assert.equal(forged.refusal?.argument, 'proposal');
    assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), before, 'nothing is written');
  });

  // -------------------------------------------------------------------------------------------------
  // The offline page of `serve --export` (program §5.8, The export).

  await test('export: the recorded answers hold a find that is not empty and the facts that give the titles', () => {
    const out = join(workRoot, 'export.html');
    const r = run(['-C', join(BUILD, 'examples', 'mountain-hut'), 'serve', '--export', out]);
    assert.equal(r.status, 0, r.stderr);
    const html = readFileSync(out, 'utf8');
    const m = /<script id="recorded" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
    assert.ok(m, 'the element `recorded`');
    // The recorded JSON holds no raw `<` (each is written \u003c), so it is parsed as it stands.
    assert.ok(!m[1].includes('<'), 'a raw < inside the recorded JSON of the export');
    const recorded = JSON.parse(m[1]);
    // `find` with no word takes a kind, so the full list is one call of find per kind, with a limit no folder reaches
    // (src/server/export.mjs, EXPORT_FIND_CALLS, the calls of ui/studio/src/find-all.js); the last call before the
    // calls of `at` gives the ways of working followed only, which the Folder screen marks (MIGRATION 4.4, item 7)
    const findCalls = ['part', 'rule', 'way of working', 'information', 'tool'].map((kind) => ['find', { kind, limit: 1000000 }]);
    assert.deepEqual(recorded.slice(0, 10).map((e) => [e[0], e[1]]), [
      ['check', {}],
      ...findCalls,
      ['check', { packages: true }],
      ['facts', { relations: ['delivered', 'field', 'object'] }],
      ['facts', { relations: ['not-offered'] }],
      // The relations the screens of a thing read beside `at`; `part` and `not-offered` give what a part holds.
      ['facts', { relations: ['candidate', 'delivered', 'edge', 'example', 'field', 'meta', 'name', 'need', 'not-offered', 'object', 'part', 'ref', 'replaced', 'row', 'uses'] }],
    ]);
    const notOffered = recorded[8][2].structuredContent.result.lines;
    assert.ok(notOffered.length > 0 && notOffered.every((l) => l[0] === 'not-offered'), JSON.stringify(notOffered));
    // The section on the export names every call of `facts` it records, and what the page asks: each is a call recorded.
    const spec = readFileSync(join(BUILD, 'specs', 'program.md'), 'utf8');
    const s58 = spec.slice(spec.indexOf('### 5.8 The export'), spec.indexOf('### 5.9 '));
    const named = [...s58.matchAll(/`facts` (?:with )?`(\{[^`]*\})`/g)].map((m) => JSON.parse(m[1]));
    const factsCalls = recorded.filter((e) => e[0] === 'facts').map((e) => JSON.stringify(e[1]));
    for (const n of named) assert.ok(factsCalls.includes(JSON.stringify(n)), `5.8 names a call of facts the export does not record: ${JSON.stringify(n)}`);
    for (const c of factsCalls) assert.ok(named.some((n) => JSON.stringify(n) === c), `5.8 does not name the call of facts ${c}`);
    // The section on the screens says the same relations (program §5.4, The screens).
    assert.ok(spec.includes('`{relations: ["delivered", "field", "object"]}`'), '5.4 names the three relations');
    const finds = recorded.slice(1, 6).map((e) => e[2].structuredContent.result);
    for (const find of finds) assert.ok(find.rows.length > 0 && !Object.hasOwn(find, 'hint'), JSON.stringify(find).slice(0, 300));
    const lines = recorded[7][2].structuredContent.result.lines;
    assert.ok(lines.some((l) => l[0] === 'delivered'), 'delivered lines');
    assert.ok(lines.every((l) => l[0] === 'delivered' || l[0] === 'field' || l[0] === 'object'));
    // a passage is an object of kind `information` with a `#` in its address (format 3.7)
    assert.ok(lines.some((l) => l[0] === 'object' && l[2] === 'information' && l[1].includes('#') && l[7]), 'object lines give the description that titles a passage');
    const opened = new Set([...finds.flatMap((find) => find.rows.map((f) => f.address)), ...notOffered.map((l) => l[1])]);
    const atCalls = recorded.filter((e) => e[0] === 'at');
    assert.deepEqual(atCalls.map((e) => e[1].address), [...opened], 'one `at` per thing found or followed only, once each');
    assert.ok(atCalls.every((e) => e[2].structuredContent.exit === 0));
  });

  // -------------------------------------------------------------------------------------------------
  // Annex C and scripts/extract-data.mjs: the specification, the suite and data/ agree, and stay so

  const copyExtractTree = (/** @type {string} */ name) => {
    const copy = join(workRoot, name);
    for (const d of ['specs', 'data', 'suite', 'suite-interface', 'scripts', 'assets/guide/pages']) cpSync(join(BUILD, d), join(copy, d), { recursive: true, filter: (src) => !src.endsWith('vectors.jsonl') });
    for (const f of ['rules/purged-names.tsv', 'src/from-1/causes.mjs', 'src/from-1/sentences.mjs', 'src/ops/table.mjs']) cpSync(join(BUILD, f), join(copy, f));
    cpSync(join(BUILD, 'src', 'core'), join(copy, 'src', 'core'), { recursive: true });
    return copy;
  };

  await test('extract-data: --check finds nothing; no mode writes a file whose digest does not hold', () => {
    const script = join(BUILD, 'scripts', 'extract-data.mjs');
    const ok = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);

    const copy = copyExtractTree('tree-copy');
    const copyScript = join(copy, 'scripts', 'extract-data.mjs');
    const specPath = join(copy, 'specs', 'program.md');
    const spec = readFileSync(specPath, 'utf8');
    const go = (...args) => spawnSync(process.execPath, [copyScript, ...args], { encoding: 'utf8' });
    assert.equal(go('--check').status, 0);
    assert.equal(go('--bogus').status, 2);

    // data/ is the source of the tables and blocks of Annex C. A block of Annex C changed in the specification alone is
    // named by --check, and --from-data writes it back from data/.
    const helpBefore = readFileSync(join(copy, 'data', 'help.en.txt'));
    writeFileSync(specPath, spec.replace('base: read, check and change a BASE folder.\n\nUsage:', 'base: read, check and change a BASE folder!\n\nUsage:'));
    const chk = go('--check');
    assert.equal(chk.status, 1);
    assert.ok(chk.stderr.includes('DIFFERS data/help.en.txt: is not the block C.5: data/ is the source'), chk.stderr);
    const def = go();
    assert.equal(def.status, 1, 'the default mode writes the copies only, and names what differs');
    assert.ok(readFileSync(join(copy, 'data', 'help.en.txt')).equals(helpBefore), 'data/help.en.txt is never written from the specification');
    const back = go('--from-data');
    assert.equal(back.status, 0, back.stderr);
    assert.equal(readFileSync(specPath, 'utf8'), spec, 'the block is written back from data/');

    // a data file changed: --check names it and the digest of C.1; --from-data prints it in Annex C with its digest
    writeFileSync(join(copy, 'data', 'help.en.txt'), 'changed in data\n');
    const hand = go('--check');
    assert.equal(hand.status, 1);
    assert.ok(hand.stderr.includes('DIFFERS data/help.en.txt'), hand.stderr);
    assert.ok(hand.stderr.includes('C.1 help.en.txt'), hand.stderr);
    // The French help was written for the English one: it is named until its twin is written again.
    assert.ok(hand.stderr.includes('DIFFERS data/help.fr.txt'), hand.stderr);
    const twinsBefore = Object.fromEntries(['fr', 'de', 'it'].map((l) => [l, readFileSync(join(copy, 'data', `help.${l}.txt`))]));
    const twin = (/** @type {Buffer | string} */ en) => `# source sha256:${createHash('sha256').update(en).digest('hex')} help.en.txt\nchanged in data\n`;
    for (const l of ['fr', 'de', 'it']) writeFileSync(join(copy, 'data', `help.${l}.txt`), twin('changed in data\n'));
    assert.equal(go('--from-data').status, 0);
    assert.ok(readFileSync(specPath, 'utf8').includes('```\nchanged in data\n```'));
    assert.equal(go('--check').status, 0);
    writeFileSync(join(copy, 'data', 'help.en.txt'), helpBefore);
    for (const l of ['fr', 'de', 'it']) writeFileSync(join(copy, 'data', `help.${l}.txt`), twinsBefore[l]);
    assert.equal(go('--from-data').status, 0);
    assert.equal(readFileSync(specPath, 'utf8'), spec);

    // a copy of the suite or of the registers that drifted: named by --check, restored by the default mode, MANIFEST included
    writeFileSync(join(copy, 'data', 'MANIFEST'), 'not the manifest\n');
    assert.ok(go('--check').stderr.includes('DIFFERS data/MANIFEST'));
    assert.equal(go().status, 0);
    assert.ok(readFileSync(join(copy, 'data', 'MANIFEST')).equals(readFileSync(join(copy, 'suite', 'MANIFEST'))));
    writeFileSync(join(copy, 'data', 'next.tsv'), 'not the register\n');
    assert.ok(go('--check').stderr.includes('DIFFERS data/next.tsv: is not suite-interface/next.tsv, byte for byte'));
    assert.equal(go().status, 0);
    assert.ok(readFileSync(join(copy, 'data', 'next.tsv')).equals(readFileSync(join(copy, 'suite-interface', 'next.tsv'))));

    // a kernel changed in data/: the default mode names it and writes nothing; kernels.tsv with an old digest
    // refuses --from-data. The change keeps the number of words, since a kernel is held to its word budget.
    const kernel = join(copy, 'data', 'kernel.en.md');
    const kernelBefore = readFileSync(kernel, 'utf8');
    const added = 'This folder keeps how the work here is done.';
    assert.ok(kernelBefore.includes('This folder holds how the work here is done.'));
    writeFileSync(kernel, kernelBefore.replace('This folder holds how the work here is done.', added));
    const k = go();
    assert.equal(k.status, 1);
    assert.ok(k.stderr.includes('DIFFERS data/kernel.en.md'), k.stderr);
    assert.equal(readFileSync(kernel, 'utf8').includes(added), true, 'data/ is the source of the kernels: never written from the specification');
    const stale = go('--from-data');
    assert.equal(stale.status, 1);
    assert.ok(stale.stderr.includes('data/kernels.tsv: digest of kernel.en.md'), stale.stderr);
    assert.equal(readFileSync(specPath, 'utf8'), spec, 'refused before anything is written');

    // the pages variant follows the kernel: the same first paragraph, or --from-data is refused by name
    const tsv = join(copy, 'data', 'kernels.tsv');
    const restamp = (/** @type {string} */ file) => writeFileSync(tsv, readFileSync(tsv, 'utf8').split('\n').map((l) => (l.startsWith(`${file}\t`) ? l.split('\t').map((c, i) => (i === 2 ? sha(readFileSync(join(copy, 'data', file))) : i === 3 ? String(readFileSync(join(copy, 'data', file), 'utf8').split(/\s+/).filter(Boolean).length) : c)).join('\t') : l)).join('\n'));
    restamp('kernel.en.md');
    const pages = join(copy, 'data', 'kernel.pages.en.md');
    const pagesBefore = readFileSync(pages, 'utf8');
    const unpaired = go('--from-data');
    assert.equal(unpaired.status, 1);
    assert.ok(unpaired.stderr.includes('kernel.pages.en.md: paragraph 1 is not the one of kernel.en.md'), unpaired.stderr);

    // with the variant brought along and the digest column up, --from-data writes the specification and --check then
    // finds nothing
    writeFileSync(pages, pagesBefore.replace('This folder holds how the work here is done.', added));
    restamp('kernel.pages.en.md');
    const written = go('--from-data');
    assert.equal(written.status, 0, written.stderr);
    assert.ok(readFileSync(specPath, 'utf8').includes(added));
    assert.equal(go('--check').status, 0);

    // the sentence of the yes, gone from the English kernel: named, by the kernel and the paragraph
    const yes = ': if the yes brings a change (another title, another value) or the folder changed since, preview again, say what changed and ask for the yes again before you write, even when your lines are the same.';
    for (const f of [kernel, pages]) writeFileSync(f, readFileSync(f, 'utf8').replace(yes, '.').replace('A yes covers what was shown and nothing else', 'What was shown, and nothing else, is covered'));
    restamp('kernel.en.md');
    restamp('kernel.pages.en.md');
    const noYes = go('--from-data');
    assert.equal(noYes.status, 1);
    assert.ok(noYes.stderr.includes('kernel.en.md: paragraph 4 does not hold the sentence of the yes'), noYes.stderr);

    // a kernel over its word budget (KERNEL_WORDS_MAX in scripts/extract-data.mjs) is refused by name, in --check
    // as in --from-data, and nothing is written
    for (const f of [kernel, pages]) writeFileSync(f, readFileSync(f, 'utf8').replace('What was shown, and nothing else, is covered', `A yes covers what was shown and nothing else${yes} One more sentence here, and then some.`));
    restamp('kernel.en.md');
    restamp('kernel.pages.en.md');
    const words = readFileSync(kernel, 'utf8').split(/\s+/).filter((w) => w !== '').length;
    const specBefore = readFileSync(specPath, 'utf8');
    const over = go('--from-data');
    assert.equal(over.status, 1);
    assert.ok(over.stderr.includes(`kernel.en.md: ${words} words, the budget is `), over.stderr);
    assert.equal(readFileSync(specPath, 'utf8'), specBefore, 'refused before anything is written');
    const overCheck = go('--check');
    assert.equal(overCheck.status, 1);
    assert.ok(overCheck.stderr.includes(`kernel.en.md: ${words} words, the budget is `), overCheck.stderr);

    // the release mode asks a measured pass of every kernel: the rows of the tree read not measured
    for (const f of [kernel, pages]) writeFileSync(f, f === kernel ? kernelBefore : pagesBefore);
    restamp('kernel.en.md');
    restamp('kernel.pages.en.md');
    assert.equal(go('--from-data').status, 0);
    const release = go('--check', '--release');
    assert.equal(release.status, 1);
    assert.ok(release.stderr.includes('a release ships only kernels that read "measured: pass"'), release.stderr);
  });

  await test('extract-data: a row of data/operations.tsv that is not what src/ops/table.mjs declares is named, cell by cell, in every mode', () => {
    const copy = join(workRoot, 'tree-copy-table');
    for (const d of ['specs', 'data', 'suite', 'suite-interface', 'scripts', 'assets/guide/pages']) cpSync(join(BUILD, d), join(copy, d), { recursive: true, filter: (src) => !src.endsWith('vectors.jsonl') });
    cpSync(join(BUILD, 'rules', 'purged-names.tsv'), join(copy, 'rules', 'purged-names.tsv'));
    // scripts/extract-data.mjs reads the causes and the sentences of the converter (which read src/core/), which the specification may name.
    for (const f of ['causes.mjs', 'sentences.mjs']) cpSync(join(BUILD, 'src', 'from-1', f), join(copy, 'src', 'from-1', f));
    cpSync(join(BUILD, 'src', 'core'), join(copy, 'src', 'core'), { recursive: true });
    const table = join(copy, 'src', 'ops', 'table.mjs');
    cpSync(join(BUILD, 'src', 'ops', 'table.mjs'), table);
    const text = readFileSync(table, 'utf8');
    const go = (/** @type {string[]} */ ...args) => spawnSync(process.execPath, [join(copy, 'scripts', 'extract-data.mjs'), ...args], { encoding: 'utf8' });
    assert.equal(go('--check').status, 0);
    // An option renamed in the table alone: --check and the default mode name the cell, and C.2 is not rewritten.
    writeFileSync(table, text.replace("{ name: 'exact', kind: 'flag' }", "{ name: 'exacts', kind: 'flag' }"));
    for (const r of [go('--check'), go()]) {
      assert.equal(r.status, 1, r.stderr);
      assert.match(r.stderr, /DIFFERS data\/operations\.tsv: row 3 in force \(find\): the cell options is "--exact, [^"]*", src\/ops\/table\.mjs declares "--exacts, [^"]*"; make the two say the same/);
    }
    // An operation added to the table alone: every line after it is named, and the last operation has no line.
    writeFileSync(table, text.replace('export const OPERATION_TABLE = [', "export const OPERATION_TABLE = [{ name: 'link', kind: 'action', positionals: [], options: [] },"));
    const added = go('--check');
    assert.match(added.stderr, /data\/operations\.tsv: row 1 in force \(facts\): the cell name is "facts", src\/ops\/table\.mjs declares "link"/);
    // The operations, then the commands: the last command has no line.
    const last = COMMAND_TABLE[COMMAND_TABLE.length - 1].name;
    assert.ok(added.stderr.includes(`src/ops/table.mjs declares ${last} at line ${OPERATION_TABLE.length + COMMAND_TABLE.length + 1}, which data/operations.tsv lacks; add it to both, or remove it from both`), added.stderr);
    writeFileSync(table, text);
    assert.equal(go('--check').status, 0);
  });

  await test('extract-data: the closed lists of the specification, the side store of I.3.8, the repeatable options of R01 twice and the members Part 1 names, are held to their sources, a change on one side alone named', () => {
    const copy = join(workRoot, 'tree-copy-closed');
    for (const d of ['specs', 'data', 'suite', 'suite-interface', 'scripts', 'assets/guide/pages']) cpSync(join(BUILD, d), join(copy, d), { recursive: true, filter: (src) => !src.endsWith('vectors.jsonl') });
    cpSync(join(BUILD, 'rules', 'purged-names.tsv'), join(copy, 'rules', 'purged-names.tsv'));
    for (const f of ['causes.mjs', 'sentences.mjs']) cpSync(join(BUILD, 'src', 'from-1', f), join(copy, 'src', 'from-1', f));
    cpSync(join(BUILD, 'src', 'core'), join(copy, 'src', 'core'), { recursive: true });
    cpSync(join(BUILD, 'src', 'ops', 'table.mjs'), join(copy, 'src', 'ops', 'table.mjs'));
    const go = () => spawnSync(process.execPath, [join(copy, 'scripts', 'extract-data.mjs'), '--check'], { encoding: 'utf8' });
    assert.equal(go().status, 0, go().stderr);
    /** @type {Array<[string, string, string, RegExp]>} */
    const plants = [
      ['src/core/sync-store.mjs', "'kept.lock', 'kept',", "'kept.lock', 'kept', 'extra',", /I\.3\.8 side store closed list omits `extra`/],
      ['specs/program.md', '`--set` of `connect`, ', '', /R01 twice omits repeatable option `--set`/],
      ['specs/program.md', '**The member `hint`.** A hint', '**The member `hints`.** A hint', /Part 1 cites the member `hints`/],
    ];
    for (const [rel, from, to, named] of plants) {
      const file = join(copy, rel);
      const text = readFileSync(file, 'utf8');
      assert.ok(text.includes(from), `${rel} no longer holds ${from}`);
      writeFileSync(file, text.replace(from, to));
      const r = go();
      assert.equal(r.status, 1, `${rel}: ${r.stderr}`);
      assert.match(r.stderr, named);
      writeFileSync(file, text);
    }
  });

  await test('extract-data --from-data: a guide page that holds a fence is printed in a longer fence and read back whole', async () => {
    const copy = copyExtractTree('tree-copy-guide');
    const go = (...args) => spawnSync(process.execPath, [join(copy, 'scripts', 'extract-data.mjs'), ...args], { encoding: 'utf8' });
    // The first page gains a fence of four, and its line of data/guide.edits is built again, as npm run build does.
    const page = join(copy, 'assets', 'guide', 'pages', 'AGENTS.md');
    writeFileSync(page, readFileSync(page, 'utf8') + '\n````\nfour\n```\nthree inside four\n```\n````\n');
    const { readGuidePage } = await import(pathToFileURL(join(copy, 'scripts', 'guide-change.mjs')).href);
    const guide = join(copy, 'data', 'guide.edits');
    const lines = readFileSync(guide, 'utf8').split('\n');
    lines[0] = readGuidePage(copy, 'guide/AGENTS.md').line;
    writeFileSync(guide, lines.join('\n'));
    assert.equal(go('--check').status, 1);
    const w = go('--from-data');
    assert.equal(w.status, 0, w.stderr);
    assert.equal(go('--check').status, 0);
    assert.ok(readFileSync(join(copy, 'specs', 'program.md'), 'utf8').includes('\n`````\n'), 'a fence of five closes a page that holds a fence of four');
  });

  // -------------------------------------------------------------------------------------------------
  // Confinement of the server, the export, witnesses, the semantic hash, find --rank, N415 repair, -C below a root,
  // the text form of runs, and the ledger tool prog.mjs

  await test('serve --export: $, $\', $& and </script> in folder text never corrupt JSON or break out of <script>', () => {
    const dir = join(workRoot, 'xss-export');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Export XSS\nBASE: 2.0.\n\n## Ways of working\n\n### Quote\nUse when: quoting CHF/$\'000 and $& or $$ amounts.\n\nSee [Notes](notes.md#trick).\n');
    writeFileSync(join(dir, 'notes.md'), '# Notes\n\n## Trick\n\nText with $\' </script><img src=x onerror=alert(1)> and $& and $$ and <!-- comment -->.\n');
    const out = join(workRoot, 'xss-export.html');
    const r = runJ(['-C', dir, 'serve', '--export', out]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.json.columns, undefined, 'Form 3 omits columns');
    const html = readFileSync(out, 'utf8');
    const m = /<script id="recorded" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
    assert.ok(m, 'recorded script tag intact');
    assert.ok(!m[1].includes('<'), 'no raw < inside recorded JSON script tag');
    const parsed = JSON.parse(m[1]);
    assert.ok(Array.isArray(parsed) && parsed.length >= 4, 'recorded payload parses cleanly');
    assert.ok(JSON.stringify(parsed).includes("CHF/$'000"), 'dollar sequence preserved intact');
  });

  await test('server confinement: dir:/facts: outside declared root and facts:- are refused R01 source', async () => {
    const outsideDir = join(workRoot, 'outside-secret');
    mkdirSync(outsideDir, { recursive: true });
    writeFileSync(join(outsideDir, 'AGENTS.md'), '# Secret\nBASE: 2.0.\n');
    const outsideFacts = join(workRoot, 'outside.facts');
    writeFileSync(outsideFacts, run(['-C', outsideDir, 'facts']).stdout);

    await withServer(['-C', shop, 'serve'], async (call) => {
      for (const badState of [`dir:${outsideDir}`, `facts:${outsideFacts}`, 'facts:-']) {
        const res = await call('facts', { state: badState });
        assert.deepEqual(ref2(res.refusal), ['R01', 'source'], `facts state=${badState}`);
      }
      const badFrom = await call('change', { from: `dir:${outsideDir}` });
      assert.deepEqual(ref2(badFrom.refusal), ['R01', 'source'], 'change from outside dir:');
      const badFromStdin = await call('change', { from: 'facts:-' });
      assert.deepEqual(ref2(badFromStdin.refusal), ['R01', 'source'], 'change from facts:-');
    });
  });

  await test('HTTP server: malformed /docs/%ZZ returns 404 without crashing the server', async () => {
    await withHttpServer(['-C', shop, 'serve'], async (call, init, { port, token }) => {
      const bad = await fetch(`http://127.0.0.1:${port}/docs/%E0%A4%A`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(20000),
      });
      assert.equal(bad.status, 404);
      assert.equal((await call('check', {})).exit, 0, 'the server still answers');
    });
  });

  await test('the witness of change reads the edit arrays as canonical JSON: blank lines and spaces between members leave it, another edit changes it', () => {
    const dir = join(workRoot, 'witness-c64');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Witness\nBASE: 2.0.\n');
    writeFileSync(join(dir, 'note.md'), '# Note\n\nold value\n');
    const edit = '["replace","note.md","old value","new value"]\n';
    const r1 = proposeJ(dir, '-', { input: edit });
    const r2 = proposeJ(dir, '-', { input: '\n\n' + edit + '\n' });
    assert.equal(r1.status, 0, r1.stderr);
    assert.equal(r2.status, 0, r2.stderr);
    assert.match(r1.json.result.witness, witnessForm('v3'));
    assert.equal(r2.json.result.witness, r1.json.result.witness, 'blank lines do not change witness');
    const spaced = proposeJ(dir, '-', { input: '[ "replace", "note.md", "old value", "new value" ]\n' });
    assert.equal(spaced.json.result.witness, r1.json.result.witness, 'spaces between the members do not change the witness');
    const other = proposeJ(dir, '-', { input: '["replace","note.md","old value","other value"]\n' });
    assert.notEqual(other.json.result.witness, r1.json.result.witness, 'another edit is another witness');
  });

  await test('semantic_tree_hash ignores field/meta line shifts and changes on part head edits', () => {
    const dir = join(workRoot, 'sem-hash');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Sem\nBASE: 2.0.\n\nIntro prose.\n\n## Rules\n\n### Rule A\nMeta: owner: alice\n\nFollow A.\n');
    const h1 = runJ(['-C', dir, 'check']).json.result.semantic_tree_hash;
    // Insert blank lines shifting Meta: line number without changing semantic values
    writeFileSync(join(dir, 'AGENTS.md'), '# Sem\nBASE: 2.0.\n\nIntro prose.\n\n\n\n## Rules\n\n### Rule A\nMeta: owner: alice\n\nFollow A.\n');
    const h2 = runJ(['-C', dir, 'check']).json.result.semantic_tree_hash;
    assert.equal(h2, h1, 'shifting field/meta line numbers keeps semantic_tree_hash invariant');
    // The prose under the head of a part changed: headDigest changes, and so semantic_tree_hash.
    writeFileSync(join(dir, 'AGENTS.md'), '# Sem\nBASE: 2.0.\n\nDifferent intro prose.\n\n## Rules\n\n### Rule A\nMeta: owner: alice\n\nFollow A.\n');
    const h3 = runJ(['-C', dir, 'check']).json.result.semantic_tree_hash;
    assert.notEqual(h3, h1, 'changing part head prose changes semantic_tree_hash');
  });

  // A file with the mark of a view where no view is
  // declared is the notice N415 `no declared view` of a valid state (format 3.9); the empty change removes it.
  // A stray page of a view is a file that K never held: it is in no list of gone(K, D'), so `change` does not remove it
  // (I.8, In a print) and the first agreement does not hold it. N415 asks the person to delete it; once deleted, the
  // folder checks clean. (Part 2, 2.12 still says `apply` with no change removes it: that text leaves with `apply`.)
  await test('change: a stray page of a view that the agreed state never held is in no list of the print; N415 asks the person to delete it, and check is then clean', { holds: ['B1.M16'] }, () => {
    const dir = join(workRoot, 'e410-repair');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Repair\nBASE: 2.0.\n');
    writeFileSync(join(dir, 'stray-view.md'), '<!-- BASE view pages-3 sha256:0000000000000000000000000000000000000000000000000000000000000000 -->\n# Stray\n');
    const before = runJ(['-C', dir, 'check']);
    assert.equal(before.status, 0);
    assert.deepEqual(before.json.result.findings.map((f) => [f.place, f.code, f.argument]), [['stray-view.md', 'N415', 'no declared view']]);
    const prev = runJ(['-C', dir, 'change']);
    assert.equal(prev.status, 0, prev.stderr);
    assert.deepEqual(prev.json.result.pages, { refresh: [], remove: [], edited: [], not_written: [] }, 'a page K never held is in no list of the print');
    assert.ok(!prev.json.result.files.some((f) => f.path === 'stray-view.md'), JSON.stringify(prev.json.result.files));
    const writeRes = runJ(['-C', dir, 'keep', prev.json.result.witness]);
    assert.equal(writeRes.status, 0, writeRes.stdout);
    assert.equal(writeRes.json.result.outcome, 'kept');
    assert.equal(existsSync(join(dir, 'stray-view.md')), true, 'keep removes no file its print did not list');
    const kept = runJ(['-C', dir, 'check']);
    assert.deepEqual(kept.json.result.findings.map((f) => [f.place, f.code]), [['stray-view.md', 'N415']], 'the notice stands until the person deletes the file');
    assert.match(kept.json.result.findings[0].message, /remove the file\.$/);
    rmSync(join(dir, 'stray-view.md'));
    const after = runJ(['-C', dir, 'check']);
    assert.deepEqual([after.status, after.json.result.findings], [0, []]);
  });

  // On an invalid folder, one change of `replace` edits can repair a link and add the rules section of the face under
  // one yes; the preview checks the lines it adds like any other (program §2.13, `apply`; the grammar card of the
  // guide).
  // The folder is partial (format 3.2).
  await test('change --edits: on an invalid folder, one change of replaces repairs an E302 link and adds a rule', { holds: ['B1.M08', 'B1.M28', 'B1.M34'] }, () => {
    // The dark link stands in a rule: in the head of a face it would be carried text, a notice and no error (N408).
    const dir = join(workRoot, 'e302-repair-and-rule');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Repair\nBASE: 2.0.\n\nA small shop.\n\n## Rules\n\n### Mail the quotes\n\nPrice them from [prices](prices.md). Quotes go out by mail.\n');
    writeFileSync(join(dir, 'tariffs.md'), '# Tariff\n\nTwo francs a page.\n');
    const before = runJ(['-C', dir, 'check']);
    assert.equal(before.status, 1);
    assert.equal(before.json.state[0], 'partial');
    assert.deepEqual(before.json.result.findings.map((f) => f.code), ['E302']);
    const change = [
      ['replace', 'AGENTS.md', '[prices](prices.md)', '[prices](tariffs.md)'],
      ['replace', 'AGENTS.md', 'Quotes go out by mail.\n', 'Quotes go out by mail.\n\n### Quote from the tariff\n\nQuote every price from [the tariff](tariffs.md).\n'],
    ].map((e) => JSON.stringify(e)).join('\n') + '\n';
    const prev = proposeJ(dir, '-', { input: change });
    assert.equal(prev.status, 0, prev.stderr);
    assert.match(prev.json.result.witness, witnessForm('v3'));
    const done = keepJ(dir, prev.json.result.witness, '-', { input: change });
    assert.equal(done.status, 0, done.stderr);
    assert.equal(done.json.result.outcome, 'kept');
    const after = runJ(['-C', dir, 'check']);
    assert.equal(after.status, 0, JSON.stringify(after.json.result.findings));
    assert.deepEqual(runJ(['-C', dir, 'change']).json.result.files, [], 'the folder is the state the print showed');
    assert.equal(runJ(['-C', dir, 'at', '.#quote-from-the-tariff']).status, 0, 'the rule is a thing of the folder');
  });

  await test('-C <subpart> enforces R07 inside the root against the outermost BASE root and rejects rev:-...', () => {
    const dir = join(workRoot, 'subpart-r07');
    mkdirSync(join(dir, 'sub'), { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Outer\nBASE: 2.0.\n');
    writeFileSync(join(dir, 'sub', 'AGENTS.md'), '# Sub\n');
    const badCfg = join(dir, 'cfg.json');
    writeFileSync(badCfg, JSON.stringify({ lang: 'en' }));
    const r = runJ(['-C', join(dir, 'sub'), '--config', badCfg, 'check']);
    assert.equal(r.status, 2);
    assert.deepEqual(ref2(r.json.refusal), ['R07', 'inside the root']);
    const revFlag = runJ(['-C', dir, '--state', 'rev:--help', 'check']);
    assert.equal(revFlag.status, 3);
    assert.deepEqual(ref2(revFlag.json.refusal), ['R04', 'not read']);
  });

  await test('find: multi-arg digit groups, find on facts refused, the folders above are no field, a passage met by its title, a meta value', () => {
    const dir = join(workRoot, 'find-rank-checks');
    mkdirSync(join(dir, 'policies'), { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Searchable\nBASE: 2.0.\n');
    writeFileSync(
      join(dir, 'policies', 'discounts.md'),
      '# Pricing Policies\n\n' +
      '## Background\n\n' + 'Generic filler line about routine operations.\n'.repeat(40) + '\n' +
      '## Loyalty threshold\nMeta: topic: vip-rebate\n\nOrders above 5\'000 CHF qualify for the loyalty rebate.\n'
    );
    // `5 000` given as two words matches `5'000`.
    const multi = runJ(['-C', dir, 'find', '5', '000']);
    assert.equal(multi.status, 0, multi.stderr);
    assert.deepEqual(multi.json.result.words, [{ word: '5000', n: 3 }]);
    assert.ok(multi.json.result.rows.some((r) => r.address === 'policies/discounts.md#loyalty-threshold'), JSON.stringify(multi.json.result.rows));
    // find reads the texts: on a `facts:` state every call of find is refused R01 `source` (it was `--rank` alone).
    const factsFile = join(workRoot, 'find-rank.facts');
    writeFileSync(factsFile, run(['-C', dir, 'facts']).stdout);
    const onFacts = runJ(['--state', `facts:${factsFile}`, 'find', 'loyalty']);
    assert.equal(onFacts.status, 2);
    assert.deepEqual(ref2(onFacts.json.refusal), ['R01', 'source']);
    // The words of the folders above (`policies`), which `--rank` read, meet nothing literally: `policies` meets the
    // title and the text of the file, never the passage through its address. A finder that reads the address gives
    // such a passage only with a `~` entry that names the field `address` (I.5.2).
    const byPath = runJ(['-C', dir, 'find', 'policies']);
    assert.equal(byPath.status, 0);
    const literal = byPath.json.result.rows.filter((/** @type {any} */ r) => r.matched.some((/** @type {any} */ m) => m.how !== '~'));
    assert.deepEqual(literal.map((/** @type {any} */ r) => r.address).sort(), ['policies/discounts.md', 'policies/discounts.md#pricing-policies']);
    for (const r of byPath.json.result.rows.filter((/** @type {any} */ x) => !literal.includes(x))) assert.ok(r.matched.every((/** @type {any} */ m) => m.how === '~' && m.field === 'address'), JSON.stringify(r));
    // The passage is met by its title, the long file around it by its text; a meta value is a filter, not a word.
    const words = runJ(['-C', dir, 'find', 'loyalty', 'vip-rebate']);
    assert.equal(words.status, 0);
    const passage = words.json.result.rows.find((r) => r.address === 'policies/discounts.md#loyalty-threshold');
    assert.deepEqual(passage?.matched[0], { word: 'loyalty', how: '=', text_word: 'loyalty', field: 'title', line: null }, JSON.stringify(words.json.result.rows));
    assert.ok(words.json.result.rows.every((r) => r.address === passage.address || r.matched[0].field === 'text'), JSON.stringify(words.json.result.rows));
    assert.deepEqual(runJ(['-C', dir, 'find', 'loyalty', '--meta', 'topic=vip-rebate']).json.result.rows.map((r) => r.address), ['policies/discounts.md#loyalty-threshold']);
  });

  await test('the tool runs answers its text as one line of JSON, never [object Object] or an empty text', async () => {
    const runsDir = join(workRoot, 'runs-text-store');
    mkdirSync(runsDir, { recursive: true });
    writeFileSync(join(runsDir, 'index.jsonl'), JSON.stringify({ run_id: 'r1', passed: 1, failed: 0 }) + '\n');
    await withHttpServer(['-C', shop, 'serve', '--runs', runsDir], async (call, init, { port, token }) => {
      const resp = await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'runs', arguments: {} } }),
        signal: AbortSignal.timeout(20000),
      });
      const body = await resp.json();
      // Every answer of the server starts with the folder it names; the answer of runs follows on one line.
      const [head, txt] = body.result.content[0].text.split(/\n(.*)/s);
      assert.equal(head, `folder: ${basename(shop)}`);
      assert.ok(!txt.includes('[object Object]') && txt.trim().startsWith('{'), `runs text form is one-line JSON: ${txt}`);
      assert.equal(JSON.parse(txt).total, 1);
    });
  });

  await test('prog.mjs init writes full 10-section lane-rules.md (Annex B)', () => {
    const ledger = join(workRoot, 'ledger-full-rules');
    const r = spawnSync(process.execPath, [join(BUILD, 'assets', 'guide', 'pages', 'work', 'run-a-work-ledger', 'prog.mjs'), '--dir', ledger, 'init', 'P', '--vcs', 'none'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const rulesText = readFileSync(join(ledger, 'lane-rules.md'), 'utf8');
    assert.ok(rulesText.includes('## The state has one writer at a time'), 'section 4 present');
    assert.ok(rulesText.includes('## What only the person decides'), 'section 10 present');
  });

  await test('server --roots confinement: disk/rev: never walk above a declared named root', async () => {
    const org = join(workRoot, 'org-parent');
    const pub = join(org, 'public');
    const sec = join(org, 'secret');
    mkdirSync(pub, { recursive: true });
    mkdirSync(sec, { recursive: true });
    writeFileSync(join(org, 'AGENTS.md'), '# Org Parent\nBASE: 2.0.\n');
    writeFileSync(join(sec, 'AGENTS.md'), '# Secret\n');
    writeFileSync(join(sec, 'keys.md'), '# Keys\n\nTOP_SECRET_MARKER\n');
    writeFileSync(join(pub, 'AGENTS.md'), '# Public\nBASE: 2.0.\n');
    writeFileSync(join(pub, 'readme.md'), '# Welcome\n\nPublic text.\n');

    await withServer(['-C', pub, 'serve'], async (call) => {
      const f = await call('facts', {});
      assert.equal(f.exit, 0);
      const txt = JSON.stringify(f.result.lines);
      assert.ok(txt.includes('readme.md'), 'public file present');
      assert.ok(!txt.includes('keys.md') && !txt.includes('secret'), 'parent/sibling secret files never leaked');
    });
  });

  // `find --changed` left in 2.0 with its dates from git; what --rank ranked first is now the finder's, held to its laws.
  await test('find: words met by most things and a rare word, held to the laws of a finder; a section is met by its own title; an address is met by no word literally', () => {
    const sub = join(workRoot, 'find-common-words', 'handbook');
    mkdirSync(sub, { recursive: true });
    writeFileSync(join(sub, 'AGENTS.md'), '# Handbook\nBASE: 2.0.\n\n## Ways of working\n\n### Handle a deposit\nUse when: how do we handle the deposit request for a group.\n\nCollect the deposit.\n');
    writeFileSync(
      join(sub, 'allergen-protocol.md'),
      '# Alpine Handbook\n\n' +
      Array.from({ length: 18 }, (_, i) => `## Routine note ${i + 1}\n\nHow do we handle the routine check ${i + 1} for guests.\n\n`).join('') +
      '## Long background\n\n' + 'Standard daily kitchen note.\n'.repeat(80) + '\n' +
      '## Stainless tray\n\nUse the dedicated stainless tray when handling xylophone allergen.\n'
    );

    // Five words that meet most of the 24 things and one rare word: the literal counts are the same for every finder,
    // and the things the rare word meets are rows (law 1: it is never common).
    const f1 = findHeldToLaws(sub, ['how', 'do', 'we', 'handle', 'the', 'xylophone']);
    assert.equal(f1.result.searched, 24);
    assert.deepEqual(f1.result.words, [{ word: 'how', n: 21 }, { word: 'do', n: 21 }, { word: 'we', n: 21 }, { word: 'handle', n: 21 }, { word: 'the', n: 22 }, { word: 'xylophone', n: 3 }]);
    for (const a of ['allergen-protocol.md', 'allergen-protocol.md#alpine-handbook', 'allergen-protocol.md#stainless-tray']) assert.ok(f1.result.rows.some((r) => r.address === a), `${a}: ${JSON.stringify(f1.result.rows.map((r) => r.address))}`);

    // A child section is met by its own title; the H1 around it by its title and its text.
    const f2 = findHeldToLaws(sub, ['alpine', 'stainless']);
    assert.deepEqual(f2.result.rows.find((r) => r.address === 'allergen-protocol.md#stainless-tray')?.matched, [{ word: 'stainless', how: '=', text_word: 'stainless', field: 'title', line: null }]);
    assert.ok(f2.result.rows.some((r) => r.address === 'allergen-protocol.md#alpine-handbook'), JSON.stringify(f2.result.rows));

    // On mountain-hut, `kitchen` meets the part by its title; an address is met by no word literally, so the way of
    // working under kitchen/ is a row only by a `~` entry that names the field `address`.
    const f3 = runJ(['-C', join(BUILD, 'examples', 'mountain-hut'), 'find', 'kitchen']);
    assert.equal(f3.status, 0);
    assert.deepEqual(f3.json.result.rows.find((r) => r.address === 'kitchen')?.matched, [{ word: 'kitchen', how: '=', text_word: 'kitchen', field: 'title', line: null }]);
    const under = f3.json.result.rows.find((/** @type {any} */ r) => r.address === 'kitchen/plan-evening-half-board-service');
    assert.ok(under === undefined || under.matched.every((/** @type {any} */ m) => m.how === '~' && m.field === 'address'), JSON.stringify(under));
  });

  await test('prog.mjs: a corrupt lock is recovered, an expired lease and a file outside the writes refuse done, D1 never matches D10, option none keeps an item blocked', async () => {
    const work = join(workRoot, 'prog-durability');
    const ledger = join(work, '.ledger', 'P');
    mkdirSync(work, { recursive: true });
    const prog = (args) => spawnSync(process.execPath, [join(BUILD, 'assets', 'guide', 'pages', 'work', 'run-a-work-ledger', 'prog.mjs'), '--dir', ledger, ...args], { cwd: work, encoding: 'utf8' });
    assert.equal(prog(['init', 'P', '--vcs', 'none']).status, 0);
    assert.equal(prog(['add', 'T1', 'Task 1', '--writes', 'a/**']).status, 0);

    // An empty lock older than 30 seconds is taken over.
    const lockP = join(ledger, 'data', '.lock');
    writeFileSync(lockP, '');
    const old = new Date(Date.now() - 60000);
    const { utimesSync } = await import('node:fs');
    utimesSync(lockP, old, old);
    assert.equal(prog(['note', 'after corrupt lock']).status, 0);

    // A claim in a lane that is not declared is refused.
    assert.equal(prog(['claim', 'T1', '--lane', 'ghost']).status, 2);

    // A claim whose lease expired refuses done; a fresh claim refuses a file outside its writes and takes one inside.
    assert.equal(prog(['lane', 'L1', '--scope', '**']).status, 0);
    assert.equal(prog(['claim', 'T1', '--lane', 'L1', '--ttl', '0']).status, 0);
    mkdirSync(join(work, 'a'), { recursive: true });
    writeFileSync(join(work, 'a', 'out.txt'), 'D10 only\n');
    writeFileSync(join(work, 'other.txt'), 'outside\n');
    const expired = prog(['done', 'T1', '--artifact', 'a/out.txt', '--left', 'none']);
    assert.equal(expired.status, 2, 'an expired lease refuses done');
    assert.ok(expired.stderr.includes('lease expired'), expired.stderr);
    assert.equal(prog(['claim', 'T1', '--lane', 'L1', '--ttl', '60']).status, 0);
    assert.equal(prog(['done', 'T1', '--artifact', 'other.txt', '--left', 'none']).status, 2);
    assert.equal(prog(['done', 'T1', '--artifact', 'a/out.txt', '--left', 'none']).status, 0);

    // impact-decision D1 does not match D10.
    const imp = prog(['impact-decision', 'D1']);
    assert.equal(imp.status, 0);
    assert.ok(!imp.stdout.includes('a/out.txt'), `D1 must not match D10: ${imp.stdout}`);

    // decide-ingest of option "none" with custom true keeps the item blocked, keeps the comment in the brief, and
    // takes the date of the export.
    const frag = join(work, 'd1.json');
    assert.equal(prog(['add', 'T2', 'Task 2']).status, 0);
    writeFileSync(frag, JSON.stringify({
      id: 'D1', kind: 'real-choice', title: 'Choice 1', context: 'Ctx',
      current: 'Cur', proposed: 'Prop', why: 'Why', what_breaks: 'Breaks',
      options: [{ id: 'x', label: 'X', recommended: true }, { id: 'y', label: 'Y' }],
      holds: ['T2'],
    }));
    assert.equal(prog(['decide-queue', '--add', frag]).status, 0);
    assert.equal(prog(['decide-sheet']).status, 0);
    const specSha = sha(readFileSync(join(ledger, 'data', 'sheets', '1.spec.json'))).slice(7);
    const exp = join(work, 'exp.md');
    writeFileSync(exp, `# Export\n<!-- base-decisions ${JSON.stringify({
      form: 1, spec_sha256: specSha, date: '2020-01-01',
      answers: { D1: { option: 'none', custom: true, comment: 'Do it my way' } },
    })} -->\n`);
    assert.equal(prog(['decide-ingest', exp]).status, 0);
    const brief = readFileSync(join(ledger, 'brief.md'), 'utf8');
    assert.ok(brief.includes('Do it my way'), `brief preserves person comment: ${brief}`);
    const decs = JSON.parse(readFileSync(join(ledger, 'data', 'decisions.json'), 'utf8'));
    assert.equal(decs.decisions[0].date, '2020-01-01', 'export date preserved');
    const st = JSON.parse(readFileSync(join(ledger, 'data', 'state.json'), 'utf8'));
    assert.equal(st.items.find((x) => x.id === 'T2').status, 'blocked', 'T2 stays blocked on option none');
    // The next decision sheet, after option "none", renders: the keys the ledger keeps for itself are left out.
    const s2 = prog(['decide-sheet']);
    assert.equal(s2.status, 0, s2.stderr);
  });

  await test('an unreadable ignored folder does not stop the reading, and a declared child keeps its own dist/ editable', async () => {
    const dir = join(workRoot, 'stage0-ignore-conformance');
    mkdirSync(join(dir, 'locked-dir'), { recursive: true });
    mkdirSync(join(dir, 'pkg', 'dist'), { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Ignore Test\nBASE: 2.0.\nIgnore: /locked-dir\nIgnore: dist\n');
    writeFileSync(join(dir, 'locked-dir', 'secret.md'), '# Unreadable\n');
    writeFileSync(join(dir, 'pkg', 'AGENTS.md'), '# Pkg\nBASE: 2.0.\n');
    writeFileSync(join(dir, 'pkg', 'dist', 'note.md'), '# Dist Note\n\nold line\n');
    // Where the permission bits do not bind, the folder stays readable and the case proves nothing.
    if (!permissionBitsBind()) skip(PERMISSION_BITS_IGNORED);
    chmodSync(join(dir, 'locked-dir'), 0o000);
    try {
      // A folder that cannot be read and is ignored raises no R04: an ignored path is not read (format §3.1, State,
      // and bytes to lines).
      const f = runJ(['-C', dir, 'facts']);
      assert.equal(f.status, 0, f.stderr);
      assert.ok(f.json.result.lines.some((l) => l[0] === 'file' && l[1] === 'pkg/dist/note.md'), 'declared child keeps pkg/dist/note.md in F\'');
      // Because pkg/ is declared, stage 0 tested path for pkg/dist/note.md is `pkg` (not ignored): change reaches the
      // edit target, never R05 names nothing. pkg/ is out by E322 (no `Mounts:` line names it), so it is no mounted
      // package either (program §2.13, `inside a package`, on an invalid state): the print shows the edit, and the
      // state stays partial by the same fault, so keep would write it.
      const rep = proposeJ(dir, '-', { input: '["replace","pkg/dist/note.md","old line","new line"]\n' });
      assert.equal(rep.json.refusal, null, `expected a print, not names nothing nor inside a package: ${JSON.stringify(rep.json.refusal)}`);
      assert.deepEqual(rep.json.result.files.map((x) => x.path), ['pkg/dist/note.md'], JSON.stringify(rep.json.result.files));
      assert.equal(rep.json.result.refused, null, JSON.stringify(rep.json.result.findings));
      // And pinning pkg makes the folder valid while keeping pkg/dist/note.md intact
      const pinRes = proposeJ(dir, '-', { input: '["pin","pkg"]\n' });
      assert.equal(pinRes.status, 0, pinRes.stderr);
    } finally {
      chmodSync(join(dir, 'locked-dir'), 0o755);
    }
  });
  // ---------------------------------------------------------------------------------------------------------------
  // Cases where a program can go wrong without a sound: the cut of an `Input:` line, the envelope of an invalid
  // state, the `source:` line, the title of a new skill, the description of an exposed tool, the cause of a finder's
  // answer, the words of `--finding`, and failures that must be said, with their cause.
  // ---------------------------------------------------------------------------------------------------------------

  /**
   * A folder with one tool whose input is `one of` a list with a comma (format 3.4, The grammar of each value), with
   * the `Effect:` line `effect` when one is given.
   */
  function pickFolder(name, script = "process.stdout.write(process.argv[2] + '\\n');\n", effect = null) {
    const dir = join(workRoot, name);
    mkdirSync(join(dir, 'w'), { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Pick\nBASE: 2.0.\n\nA folder.\n');
    writeFileSync(
      join(dir, 'w', 'SKILL.md'),
      `---\nname: w\ndescription: Pick a size.\n---\n# W\n\n## Tool: pick\nScript: pick.mjs\n${effect === null ? '' : `Effect: ${effect}\n`}Input: size, one of small, large\n\n| size | gives |\n| --- | --- |\n| small | small |\n| large | large |\n`
    );
    writeFileSync(join(dir, 'w', 'pick.mjs'), script);
    return dir;
  }

  /**
   * pickFolder at level `none`, agreed, with the allowance line of its tool: no tool runs without an agreed state and
   * a line, and `test` runs the examples of a tool of level none or read only (the run clause).
   * @returns {Promise<{ dir: string, file: string[] }>} the folder, and `--allowances` with its file
   */
  async function runnablePick(name, script = undefined) {
    const dir = pickFolder(name, script, '(none)');
    await agreeFirst(dir);
    return { dir, file: allowed(dir, 'w#tool-pick') };
  }

  /** The answers of a stdio server to `initialize` then `tools/list`, and what it wrote on its standard error. */
  function listTools(args) {
    const lines = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'surfaces', version: '1' } } },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    ].map((m) => JSON.stringify(m)).join('\n') + '\n';
    const r = spawnSync(process.execPath, [BASE_BIN, ...args], { input: lines, encoding: 'utf8', env: { ...process.env, BASE_CONFIG: '' }, timeout: 30000 });
    const answers = r.stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l));
    return { tools: answers.find((a) => a.id === 2).result.tools, stderr: r.stderr };
  }

  /** A module outside every root of these cases: `body` is the code it runs once its request is read. */
  function moduleFile(rel, body) {
    const p = join(workRoot, 'modules', rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, `let req = '';\nprocess.stdin.on('data', (d) => (req += d));\nprocess.stdin.on('end', () => {\n${body}\n});\n`);
    return p;
  }

  await test('Input: the name of an input ends at the last comma and space that a type follows (run, test, serve --expose-tools, Studio)', async () => {
    const { dir, file } = await runnablePick('pick');
    const r = run(['-C', dir, 'run', 'w#tool-pick', 'small', ...file]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^  size  small$/m);
    assert.equal(runJ(['-C', dir, 'run', 'w#tool-pick', 'size=large', ...file]).json.result.output, 'large\n', 'the input by its name, which ends before the type');
    const t = run(['-C', dir, 'test', 'w#tool-pick', ...file]);
    assert.equal(t.status, 0, t.stdout + t.stderr);
    assert.match(t.stdout, /^passed: 2$/m);
    const { tools } = listTools(['-C', dir, 'serve', '--run', '--expose-tools']);
    const pick = tools.find((x) => x.name === 'tool_w_tool-pick');
    assert.ok(pick, JSON.stringify(tools.map((x) => x.name)));
    assert.deepEqual(Object.keys(pick.inputSchema.properties), ['size']);
    assert.deepEqual(pick.inputSchema.required, ['size']);
    // An `Effect:` line with no words after its level (`(none)`): the description is the title of the tool's heading
    // (program §4.2, The tools).
    assert.equal(pick.description, `${FOLDER_TOOL_PREFIX}Tool: pick`);
    const { cutInput } = await import('../src/core/m/tool.mjs');
    assert.deepEqual(cutInput('size, one of small, large'), { name: 'size', type: 'one of small, large' });
    assert.deepEqual(cutInput('a, b, whole number'), { name: 'a, b', type: 'whole number' });
    assert.equal(cutInput('size'), null);
    const studio = await import('../ui/studio/src/screens/try.js');
    assert.equal(studio.inputName('size, one of small, large'), 'size');
    assert.equal(studio.inputName('a, b, text'), 'a, b');
    const sentences = studio.exampleSentences([
      ['field', 'w#tool-pick', 'Input', 'size, one of small, large', 9],
      ['example', 'w#tool-pick[small]', 'tool', '.', 'w/SKILL.md', 13, 'small', 'small'],
    ]);
    assert.equal(sentences['w#tool-pick[small]'], 'size = small');
  });

  await test('a partial state: the envelope holds its errors in findings (check, facts, the server)', async () => {
    // A rule of the part `other` links to nothing (E302): the rule is out and `other` has a gap; the skill folder `w`
    // and its tool stand beside it with no gap.
    const dir = pickFolder('partial-findings');
    mkdirSync(join(dir, 'other'), { recursive: true });
    writeFileSync(join(dir, 'other', 'AGENTS.md'), '# Other\n\n## Rules\n\n### R\n\nSee [x](nowhere.md).\n');
    for (const op of ['check', 'facts']) {
      const r = runJ(['-C', dir, op]);
      assert.equal(r.json.state[0], 'partial', op);
      assert.ok(r.json.findings.some((f) => f.code === 'E302'), `${op}: ${JSON.stringify(r.json.findings)}`);
    }
    await withServer(['-C', dir, 'serve'], async (call) => {
      const c = await call('check', {});
      assert.ok(c.findings.some((f) => f.code === 'E302'), JSON.stringify(c.findings));
    });
    // The server lists every tool that has no gap and is not out, and none other (CONCEPTION 3.1.9, the tool list).
    const { tools, stderr } = listTools(['-C', dir, 'serve', '--run', '--expose-tools']);
    assert.deepEqual(tools.filter((x) => x.name.startsWith('tool_')).map((x) => x.name), ['tool_w_tool-pick'], stderr);
    assert.doesNotMatch(stderr, /R03 invalid/);
  });

  await test('a facts text as a source: the text form prints the line source: a facts text, taken as given', async () => {
    const dir = pickFolder('pick-facts');
    const factsFile = join(workRoot, 'pick.facts');
    writeFileSync(factsFile, run(['-C', dir, 'facts']).stdout);
    const c = run(['-C', dir, 'check', '--state', `facts:${factsFile}`]);
    assert.equal(c.stderr, 'source: a facts text, taken as given\n');
    const i = run(['-C', dir, 'change', '--from', `facts:${factsFile}`]);
    assert.equal(i.stderr, 'source: a facts text, taken as given\n');
    const j = run(['--json', '-C', dir, 'check', '--state', `facts:${factsFile}`]);
    assert.equal(j.stderr, '', 'with --json, standard error carries only what a script wrote');
  });

  await test('convert to "skill": the new SKILL.md takes the title of the heading as its description and title', { holds: ['B1.M11'] }, async () => {
    const small = suiteFolder('text:2', 'small-hut-convert');
    const r = run(['-C', small, 'change', '--edits', '-'], { input: '["convert","tone","skill"]\n' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    // The patch of the print gives the new file line by line: the description is its line 3, the title line 5.
    const j = runJ(['-C', small, 'change', '--edits', '-'], { input: '["convert","tone","skill"]\n' });
    assert.equal(j.status, 0, j.stdout);
    // the header holds name and description alone; the mark of a way of working followed only stands under the title
    assert.match(j.json.result.patch, /^\+\+\+ b\/tone\/SKILL\.md\n@@ -0,0 \+1,\d+ @@\n\+---\n\+name: tone\n\+description: Tone\n\+---\n\+# Tone\n\+Use when: \(followed only\)\n/m, j.json.result.patch);
    assert.doesNotMatch(r.stdout, /base-kind/);
  });

  await test('a finder that answers with a part is refused R08 address of another kind (Example M1); one that names nothing, unknown address', async () => {
    const part = moduleFile('part.mjs', "process.stdout.write(JSON.stringify({ found: ['reception'] }) + '\\n');");
    const r = run(['-C', hut, 'test', '--request', 'twelve people in July', '--finding', `node ${part}`]);
    assert.equal(r.status, 3);
    assert.equal(r.stderr, `refused: R08 address of another kind: ${catalog.get('R08 address of another kind')} finding reception\n`);
    const none = moduleFile('none.mjs', "process.stdout.write(JSON.stringify({ found: ['no/such/way'] }) + '\\n');");
    const n = run(['-C', hut, 'test', '--request', 'twelve people in July', '--finding', `node ${none}`]);
    assert.match(n.stderr, /^refused: R08 unknown address: .* finding no\/such\/way$/m);
  });

  await test('--finding is cut into words as a shell cuts them: quotes, no expansion, a quote left open is R01 form', async () => {
    const way = moduleFile('with space/way.mjs', "process.stderr.write('the finder speaks\\n');\nprocess.stdout.write(JSON.stringify({ found: ['reception/booking'] }) + '\\n');");
    for (const finding of [`node '${way}'`, `node "${way}"`, `"node" ${way.replace('with space', "'with space'")}`]) {
      const r = run(['-C', hut, 'test', '--request', 'twelve people in July', '--finding', finding]);
      assert.equal(r.status, 0, `${finding}: ${r.stdout}${r.stderr}`);
      assert.match(r.stdout, /^  -  -  reception\/booking  not judged$/m);
      // The standard error of a module is passed through (program §7.2, The wire form, and failure).
      assert.match(r.stderr, /^the finder speaks$/m);
    }
    const open = run(['-C', hut, 'test', '--request', 'x', '--finding', `node "${way}`]);
    assert.equal(open.status, 2);
    assert.match(open.stderr, /^refused: R01 form: .* node "/m);
    const { commandWords } = await import('../src/ops/test.mjs');
    assert.deepEqual(commandWords(`node 'a b' "c d" e"f g"h`), ['node', 'a b', 'c d', 'ef gh']);
    assert.deepEqual(commandWords('node $HOME/x ~/y C:\\a\\b *.mjs'), ['node', '$HOME/x', '~/y', 'C:\\a\\b', '*.mjs']);
    assert.deepEqual(commandWords("node ''"), ['node', '']);
    assert.equal(commandWords("node 'a"), null);
  });

  await test('a script or a module ended by a signal, or that writes past 32 MiB, fails with its cause', async () => {
    const { dir: killed, file } = await runnablePick('pick-signal', "process.kill(process.pid, 'SIGKILL');\n");
    const t = run(['-C', killed, 'test', 'w#tool-pick', ...file]);
    assert.equal(t.status, 1, t.stdout + t.stderr);
    // Windows has no signals: a process that ends itself by process.kill is ended by TerminateProcess with code 1, and
    // the program reports that code, never a signal it did not see.
    const killedBy = WINDOWS ? 'code 1' : 'signal SIGKILL';
    assert.ok(t.stdout.split('\n').includes(`  w#tool-pick[small]  failed  ${killedBy}`), t.stdout);
    const j = runJ(['-C', killed, 'run', 'w#tool-pick', 'small', ...file]);
    assert.equal(j.json.result.code, WINDOWS ? 1 : null, 'a process ended by a signal has no exit code (program 2.14)');
    assert.equal(j.status, 1);
    const { dir: big, file: bigFile } = await runnablePick('pick-overflow', 'process.stdout.write(Buffer.alloc(33 * 1024 * 1024, 97));\n');
    const script = 'w/pick.mjs';
    const o = run(['-C', big, 'run', 'w#tool-pick', 'small', ...bigFile]);
    assert.equal(o.status, 3);
    assert.equal(o.stderr, `refused: R04 not read: Nothing was read. ${script}\n`);
    const ot = run(['-C', big, 'test', 'w#tool-pick', ...bigFile]);
    assert.equal(ot.stderr, `refused: R04 not read: Nothing was read. ${script}\n`);
    const sig = moduleFile('signal.mjs', "process.kill(process.pid, 'SIGKILL');");
    const s = run(['-C', hut, 'test', '--request', 'twelve people in July', '--finding', `node ${sig}`]);
    assert.equal(s.stderr, `refused: R08 code: ${catalog.get('R08 code')} finding ${WINDOWS ? '1' : 'SIGKILL'}\n`);
    const flood = moduleFile('flood.mjs', 'process.stdout.write(Buffer.alloc(33 * 1024 * 1024, 32));');
    const f = run(['-C', hut, 'test', '--request', 'twelve people in July', '--finding', `node ${flood}`]);
    assert.equal(f.stderr, `refused: R08 answer not JSON: ${catalog.get('R08 answer not JSON')} finding\n`);
  });

  await test('a byte order mark that a script writes first is part of its output: run prints it, and test compares it', async () => {
    const { dir: marked, file } = await runnablePick('pick-bom', "process.stdout.write('\\uFEFF' + process.argv[2] + '\\n');\n");
    const j = runJ(['-C', marked, 'run', 'w#tool-pick', 'small', ...file]);
    assert.equal(j.status, 0, j.stdout + j.stderr);
    assert.equal(j.json.result.output, '\uFEFFsmall\n', 'the raw output is the bytes the script wrote (format 3.4, The result of a call, 2a)');
    const t = runJ(['-C', marked, 'test', 'w#tool-pick', ...file]);
    assert.equal(t.json.result.failed, 2, JSON.stringify(t.json.result.tools));
    assert.equal(t.status, 1, 'the cell form keeps the mark, so it differs from the gives cell (format 3.4, 2b)');
  });

  await test('the backend of an extension: a signal and a flood give their reason (program 4.5)', async () => {
    const backend = moduleFile('backend.mjs', [
      "process.stderr.write('the backend speaks\\n');",
      'const p = JSON.parse(req);',
      "if (p === 'signal') process.kill(process.pid, 'SIGKILL');",
      "else if (p === 'flood') process.stdout.write(Buffer.alloc(33 * 1024 * 1024, 32));",
      "else process.stdout.write(JSON.stringify({ ok: true }) + '\\n');",
    ].join('\n'));
    const cfg = join(workRoot, 'modules', 'ext.json');
    writeFileSync(cfg, JSON.stringify({
      studio_extensions: [{ id: 'probe', label: 'Probe', slot: 'thing-drawer', file: join(BUILD, 'contrib', 'studio-cothinker', 'panel.html'), backend: { cmd: [process.execPath, backend] } }],
    }));
    // A backend is a program the server starts: only a server started with `--run` starts one (program 4.3).
    await withHttpServer(['-C', hut, '--config', cfg, 'serve', '--run'], async (_call, _init, { port, token }) => {
      const ext = async (payload) => {
        const r = await fetch(`http://127.0.0.1:${port}/ext-call`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ extension: 'probe', payload }),
          signal: AbortSignal.timeout(20000),
        });
        return { status: r.status, body: await r.text() };
      };
      assert.deepEqual(await ext('hello'), { status: 200, body: '{"ok":true}' });
      // On Windows the backend that kills itself ends with code 1 (no signal there).
      assert.deepEqual(await ext('signal'), { status: 502, body: `{"code":"R08","reason":"code ${WINDOWS ? '1' : 'SIGKILL'}"}` });
      assert.deepEqual(await ext('flood'), { status: 502, body: '{"code":"R08","reason":"not JSON"}' });
    });
  });

  await test('the three Content-Security-Policy headers, to the character: Studio, Studio with an extension, the extension page (program 4.5)', async () => {
    // The digests are computed here from the bytes each answer carries, so a header that names another digest,
    // drops a directive, adds one or changes their order fails the comparison.
    const digest = (text) => createHash('sha256').update(text, 'utf8').digest('base64');
    const styleOf = (html, what) => {
      const found = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
      assert.equal(found.length, 1, `${what}: expected one <style> element, found ${found.length}`);
      return found[0][1];
    };
    const scriptOf = (html, what) => {
      const found = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter((m) => !/type\s*=\s*["']application\/json["']/i.test(m[1]));
      assert.equal(found.length, 1, `${what}: expected one <script> element that runs, found ${found.length}`);
      return found[0][2];
    };
    const get = async (port, path) => {
      const r = await fetch(`http://127.0.0.1:${port}${path}`, { signal: AbortSignal.timeout(20000) });
      return { status: r.status, csp: r.headers.get('content-security-policy'), body: await r.text() };
    };
    const studioPolicy = (page, frameSrc) =>
      `default-src 'none'; script-src 'sha256-${digest(scriptOf(page, 'the Studio page'))}'; style-src 'sha256-${digest(styleOf(page, 'the Studio page'))}'; ` +
      `connect-src 'self'; font-src data:; frame-src ${frameSrc}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;

    await withHttpServer(['-C', hut, 'serve'], async (_call, _init, { port }) => {
      const page = await get(port, '/');
      assert.equal(page.status, 200);
      assert.equal(page.csp, studioPolicy(page.body, "'none'"), 'Studio, no extension configured');
      const absent = await get(port, '/no-such-path');
      assert.equal(absent.status, 404);
      assert.equal(absent.csp, page.csp, 'a 404 carries the policy of the page');
    });

    const panelFile = join(BUILD, 'contrib', 'studio-cothinker', 'panel.html');
    const bare = join(workRoot, 'modules', 'bare-panel.html');
    writeFileSync(bare, '<!doctype html><title>Bare</title><p>No script and no style.</p>\n');
    const cfg = join(workRoot, 'modules', 'csp-ext.json');
    writeFileSync(cfg, JSON.stringify({
      studio_extensions: [
        { id: 'panel', label: 'Panel', slot: 'thing-drawer', file: panelFile },
        { id: 'bare', label: 'Bare', slot: 'thing-drawer', file: bare },
      ],
    }));
    await withHttpServer(['-C', hut, '--config', cfg, 'serve'], async (_call, _init, { port }) => {
      const page = await get(port, '/');
      assert.equal(page.status, 200);
      assert.equal(page.csp, studioPolicy(page.body, "'self'"), 'Studio, an extension configured');
      const panel = await get(port, '/ext/panel/');
      assert.equal(panel.status, 200);
      assert.equal(panel.body, readFileSync(panelFile, 'utf8'), 'the extension page is the file, unchanged');
      assert.equal(
        panel.csp,
        `sandbox allow-scripts; default-src 'none'; script-src 'sha256-${digest(scriptOf(panel.body, panelFile))}'; style-src 'sha256-${digest(styleOf(panel.body, panelFile))}'; ` +
          "font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
        'the extension page',
      );
      const plain = await get(port, '/ext/bare/');
      assert.equal(plain.status, 200);
      assert.equal(plain.csp, "sandbox allow-scripts; default-src 'none'; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'", 'an extension page with no script and no style');
    });
  });

  await test('an AGENTS.md that cannot be read above the folder the program stands in is R04 not read, never skipped', async () => {
    const outer = join(workRoot, 'unreadable-outer');
    mkdirSync(join(outer, 'inner'), { recursive: true });
    writeFileSync(join(outer, 'AGENTS.md'), '# Outer\nBASE: 2.0.\n');
    writeFileSync(join(outer, 'inner', 'AGENTS.md'), '# Inner\nBASE: 2.0.\n');
    if (!permissionBitsBind()) skip(PERMISSION_BITS_IGNORED);
    chmodSync(join(outer, 'AGENTS.md'), 0o000);
    try {
      const r = run(['-C', join(outer, 'inner'), 'check']);
      assert.equal(r.status, 3, r.stdout + r.stderr);
      assert.equal(r.stderr, `refused: R04 not read: Nothing was read. ${join(outer, 'AGENTS.md')}\n`);
    } finally {
      chmodSync(join(outer, 'AGENTS.md'), 0o644);
    }
  });

  await test('find on a repository whose HEAD git cannot read is R03 agreed state unreadable', async () => {
    const dir = join(workRoot, 'broken-git');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Broken\nBASE: 2.0.\n');
    git(dir, 'init', '-q');
    const empty = runJ(['-C', dir, 'find', 'broken']);
    assert.equal(empty.status, 0, 'a repository with no commit is read from the disk');
    const head = git(dir, 'symbolic-ref', 'HEAD').trim();
    writeFileSync(join(dir, '.git', ...head.split('/')), '1'.repeat(40) + '\n');
    // A HEAD git cannot read is an agreed state that cannot be read: a lookup answers nothing from the disk
    // (CONCEPTION 4.1.2, case 2).
    const r = run(['-C', dir, 'find', 'broken']);
    assert.equal(r.status, 3, r.stdout + r.stderr);
    assert.match(r.stderr, /^refused: R03 agreed state unreadable: .*HEAD cannot be read\n$/);
  });

  // Every reader of git asks it with one environment: no prompt for a password, and messages in English. The commit
  // that a run keeps is read by git too. A `git` put first on the PATH writes down the environment of each call
  // and hands the call to the real one.
  await test('the bench --out: the commit of the run is read from git with the environment of every other call of git (LC_ALL=C, no prompt)', async () => {
    const dir = join(workRoot, 'run-git-env');
    const folder = join(dir, 'hut');
    cpSync(hut, folder, { recursive: true });
    // The stand-in is a shell script; Windows starts only a program file (.exe) as git.
    if (WINDOWS) skip(STAND_IN_IS_A_SCRIPT);
    const realGit = resolveProgram('git').path;
    assert.ok(realGit !== null, 'test/test-surfaces.mjs needs git on the PATH for this case');
    git(folder, 'init', '-q');
    git(folder, 'add', '-A');
    git(folder, 'commit', '-q', '-m', 'first');
    const commit = git(folder, 'rev-parse', 'HEAD').trim();
    const log = join(dir, 'git-calls.log');
    mkdirSync(join(dir, 'bin'));
    writeFileSync(join(dir, 'bin', 'git'), `#!/bin/sh\nprintf '%s|%s|%s\\n' "$LC_ALL" "$GIT_TERMINAL_PROMPT" "$*" >> ${shellWord(log)}\nexec ${shellWord(realGit)} "$@"\n`);
    chmodSync(join(dir, 'bin', 'git'), 0o755);
    const r = runJ(['-C', folder, '--out', join(dir, 'store')], { bin: BENCH, env: { PATH: `${join(dir, 'bin')}:${process.env.PATH}`, LC_ALL: 'fr_CH.UTF-8' } });
    assert.equal(r.json.refusal, null, r.stdout + r.stderr);
    const calls = readFileSync(log, 'utf8').trim().split('\n');
    assert.ok(calls.some((l) => l.endsWith(' rev-parse --verify --end-of-options HEAD')) && calls.some((l) => l.includes(' status --porcelain ')), calls.join('\n'));
    for (const l of calls) assert.ok(l.startsWith('C|0|'), `a call of git with another environment: ${l}`);
    assert.equal(JSON.parse(readFileSync(join(dir, 'store', 'index.jsonl'), 'utf8').trim()).git_rev, commit);
  });

  // The instruction text is the program's kernel, then the names of the folders served, whatever the permissions:
  // what the server refuses is said by the tools it offers and by the refusal of a call (CONCEPTION 5, item 3).
  await test('the server: its instruction text is the folder names and the kernel, the same for every permission', () => {
    const kernel = readFileSync(join(BUILD, 'data', 'kernel.server.en.md'), 'utf8').replace(/\n$/, '');
    const instructions = (...flags) => {
      const input = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } }) + '\n';
      const r = spawnSync(process.execPath, [BASE_BIN, '-C', shop, 'serve', ...flags], { input, encoding: 'utf8', env: { ...process.env, BASE_CONFIG: '' }, timeout: 20000 });
      return JSON.parse(r.stdout.split('\n')[0]).result.instructions;
    };
    const expected = `${folderLine([basename(shop)])}\n\n${kernel}`;
    for (const flags of [[], ['--run'], ['--write'], ['--write', '--run']]) assert.equal(instructions(...flags), expected, flags.join(' '));
  });

  // R04 `not read` and R01 `form`: where the cause is usual, the refusal says it in its hint, on every surface
  // (program §2.4, The refusal register).
  await test('R04 not read says why for a folder that is not there and for a revision git does not give; R01 form says where a witness is copied from', async () => {
    const absent = join(workRoot, 'no-such-folder');
    const c = runJ(['-C', absent, 'check']);
    assert.equal(c.status, 3);
    assert.deepEqual(ref2(c.json.refusal), ['R04', 'not read']);
    assert.deepEqual(c.json.result, { hint: catalog.get('hint no folder') });
    assert.equal(run(['-C', absent, 'check']).stdout, `hint: ${catalog.get('hint no folder')}\n`);
    assert.deepEqual(runJ(['-C', hut, '--state', `dir:${absent}`, 'check']).json.result, { hint: catalog.get('hint no folder') });
    // a folder in no repository: the hut of the suite lies in a temporary folder that no repository holds
    const plain = join(workRoot, 'hut-no-history');
    cpSync(hut, plain, { recursive: true });
    assert.notEqual(spawnSync('git', ['-C', plain, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).status, 0, `this case needs a temporary folder that no repository holds: ${workRoot}`);
    // `change` says its hint in the entry `change-stopped` of next, after the words that say nothing is written
    const stopped = (j) => j.next.find((n) => n.id === 'change-stopped')?.text ?? null;
    const notWritten = (hint) => `the change shown is not written: ${hint}`;
    const r = runJ(['-C', plain, 'change', '--from', 'rev:HEAD']);
    assert.deepEqual(r.json.refusal, refObj('R04', 'not read', 'Nothing was read.', 'rev:HEAD'));
    assert.equal(stopped(r.json), notWritten(catalog.get('hint no repository')));
    await withServer(['-C', plain, 'serve'], async (call) => {
      assert.equal(stopped(await call('change', { from: 'rev:HEAD' })), notWritten(catalog.get('hint no repository')));
    });
    // a repository with no commit, then a revision it does not hold
    git(plain, 'init', '-q');
    assert.equal(stopped(runJ(['-C', plain, 'change', '--from', 'rev:HEAD']).json), notWritten(fillMessage(catalog.get('hint no revision'), { rev: 'HEAD' })));
    git(plain, 'add', '-A');
    git(plain, 'commit', '-q', '-m', 'base');
    assert.equal(runJ(['-C', plain, 'change', '--from', 'rev:HEAD']).json.exit, 0);
    assert.equal(stopped(runJ(['-C', plain, 'change', '--from', 'rev:nope']).json), notWritten(fillMessage(catalog.get('hint no revision'), { rev: 'nope' })));
    // a witness that is no witness: the form of the doc pasted as it is, refused before the edits are read
    const w = keepJ(hut, '<witness>', '-', { input: '' });
    assert.deepEqual(ref2(w.json.refusal), ['R01', 'form']);
    assert.equal(w.json.refusal?.argument, '<witness>');
    assert.equal(w.json.result, null);
    assert.deepEqual(w.json.next.map((n) => n.id), ['keep-refused']);
    const runExpect = runJ(['-C', hut, 'run', 'reception/booking#tool-quote', '2', '--expect', 'abc']).json;
    assert.deepEqual([runExpect.result, runExpect.next.map((n) => [n.id, n.text])], [null, [['run-refused', catalog.get('hint expect')]]]);
    await withServer(['-C', hut, 'serve', '--write'], async (call) => {
      // a witness of another form than `v3:` is R01 `form`, named
      const refused = await call('keep', { witness: 'v2:abc' });
      assert.deepEqual(ref2(refused.refusal), ['R01', 'form'], JSON.stringify(refused.refusal));
      assert.equal(refused.refusal?.argument, 'v2:abc');
    });
  });

  // A page is left out of the difference the print shows, but for one that is not as the program wrote it.
  await test('change --pages: a line written by hand in a page is shown, and the page named as edited by hand, before the page is written over', { holds: ['B1.M16'] }, () => {
    const dir = join(workRoot, 'small-hut-hand');
    cpSync(suiteFolder('text:2', 'small-hut-pages'), dir, { recursive: true });
    const first = runJ(['-C', dir, 'change']).json;
    assert.equal(runJ(['-C', dir, 'keep', first.result.witness]).json.result.outcome, 'kept');
    const page = readFileSync(join(dir, 'INDEX.md'), 'utf8');
    // a page as the program wrote it, made stale by a change of the face: its lines are not shown
    const stale = proposeJ(dir, '-', { input: '["replace","AGENTS.md","# Cabane du Grand Lue","# Cabane du Grand Lué"]\n' }).json;
    assert.deepEqual([stale.result.pages.refresh, stale.result.pages.edited], [['INDEX.md'], []], 'the page is written again, and was not edited by hand');
    assert.ok(!/INDEX\.md/.test(stale.result.patch ?? ''), 'and its lines are not shown: the program wrote it');
    // a line added by hand: the pages shown again show it removed, and name the page as edited by hand
    writeFileSync(join(dir, 'INDEX.md'), page + 'A note written by hand.\n');
    const hand = runJ(['-C', dir, 'change', '--pages']).json;
    assert.deepEqual(hand.result.pages.edited, ['INDEX.md']);
    assert.deepEqual(hand.result.files, [{ path: 'INDEX.md', added: 0, removed: 1 }]);
    const said = run(['-C', dir, 'change', '--pages']).stdout;
    assert.ok(said.includes('\n    - A note written by hand.\n') && said.includes('\npage edited by hand: INDEX.md\n'), said);
  });

  await test('a refusal with no row in refusals.tsv, or a code with no English message, is a defect and is never printed', async () => {
    const { createMessageCatalog } = await import('../src/core/messages.mjs');
    const { makeRefusalEnvelope, RefusalError } = await import('../src/core/envelope.mjs');
    const en = createMessageCatalog('en');
    assert.throws(() => en.get('E999'), /the code E999 has no message in the English tables/);
    assert.throws(() => createMessageCatalog('fr').get('E999'), /the code E999 has no message/);
    assert.throws(() => makeRefusalEnvelope(new RefusalError('R01', 'no such cause', 'x'), {}, en), /has no row in refusals\.tsv/);
    assert.equal(en.get('R04 not read'), 'Nothing was read.');
  });

  await test('annex-a.abnf: the block of Annex A as it is printed, read as ABNF, every rule it cites defined, none defined twice', () => {
    const file = readFileSync(join(BUILD, 'suite', 'annex-a.abnf'), 'utf8');
    const spec = readFileSync(join(BUILD, 'specs', 'format.md'), 'utf8');
    const blocks = [...spec.matchAll(/^```abnf\n([\s\S]*?)^```$/gm)].map((m) => m[1]);
    assert.equal(blocks.length, 1, 'format.md prints one block of ABNF');
    assert.equal(file, blocks[0], 'suite/annex-a.abnf holds the characters of the block of Annex A');
    const { defined, cited } = readAbnf(file);
    // The annex takes these from RFC 5234, Appendix B, and defines them nowhere.
    const core = new Set(['ALPHA', 'DIGIT', 'DQUOTE', 'HTAB', 'SP']);
    const first = new Map();
    for (const d of defined) {
      const key = d.name.toLowerCase(); // rule names are case-insensitive (RFC 5234, 2.1)
      assert.ok(!core.has(d.name.toUpperCase()), `line ${d.line}: ${d.name} is a core rule of RFC 5234`);
      assert.ok(!d.incremental, `line ${d.line}: ${d.name} adds to a rule with =/`);
      assert.ok(!first.has(key), `line ${d.line}: ${d.name} is defined again (first at line ${first.get(key)})`);
      first.set(key, d.line);
    }
    const undefinedNames = cited.filter((c) => !first.has(c.name.toLowerCase()) && !core.has(c.name.toUpperCase()));
    assert.deepEqual(undefinedNames, [], 'every rule an element cites is defined, or is a core rule the annex names');
    assert.equal(defined.length, file.split('\n').filter((l) => /^[A-Za-z]/.test(l)).length, 'one rule for each line that starts with a name');
    // The reader refuses what is no ABNF, so that a file it accepts is known to be read.
    for (const [bad, where] of [
      ['a = "x\n', 'line 1: a string is not closed'],
      ['a = %x110000\n', 'line 1: 110000 is no code point'],
      ['a = %x41-40\n', 'line 1: a range ends below its start'],
      ['a = ( b\n', 'line 1: ( is not closed'],
      ['a = b\n  c = d\n', 'line 2: '],
      ['a = b', 'line 1: the rule a does not end'],
      ['a = é\n', 'line 1: '],
    ]) assert.throws(() => readAbnf(bad), (e) => e.message.startsWith(`annex-a.abnf ${where}`), bad);
  });

  await test('the bench --out . is refused: the output folder lies inside the state', async () => {
    const hutCopy = join(workRoot, 'reg-out-dot');
    cpSync(hut, hutCopy, { recursive: true });
    const rOutDot = runJ(['-C', hutCopy, '--out', '.'], { bin: BENCH });
    assert.deepEqual(ref2(rOutDot.json.refusal), ['R01', 'form']);
    assert.ok(!existsSync(join(hutCopy, 'schema.json')), 'the bench --out . wrote nothing into the root');
  });

  await test('a --config file named ..evil.json inside the root is refused R07 inside the root', async () => {
    const dotDotRoot = join(workRoot, 'reg-dotdot-cfg');
    cpSync(hut, dotDotRoot, { recursive: true });
    writeFileSync(join(dotDotRoot, '..evil.json'), '{"lang":"en"}\n');
    const rDotDot = runJ(['-C', dotDotRoot, '--config', '..evil.json', 'check']);
    assert.deepEqual(ref2(rDotDot.json.refusal), ['R07', 'inside the root']);
  });

  await test('apply refuses to write a skill into .git/hooks: R05 dot name', { holds: ['B1.M26'] }, async () => {
    const hutCopy = join(workRoot, 'reg-hut-3');
    cpSync(hut, hutCopy, { recursive: true });
    const rDotSkill = proposeJ(hutCopy, '-', {
      input: JSON.stringify(['write', 'skill', '.git/hooks', '---\nname: hooks\ndescription: x\n---\n# Hooks\n']) + '\n',
    });
    assert.deepEqual(ref2(rDotSkill.json.refusal), ['R05', 'dot name']);
  });

  await test('a tool script in a subfolder of its skill runs with the copy of the folder of the skill as its working folder, outside the root', async () => {
    const subToolRoot = join(workRoot, 'reg-sub-tool');
    mkdirSync(join(subToolRoot, 'do', 'bin'), { recursive: true });
    writeFileSync(join(subToolRoot, 'AGENTS.md'), '# Sub\nBASE: 2.0.\n');
    writeFileSync(join(subToolRoot, 'do', 'SKILL.md'), '---\nname: do\ndescription: Do work.\n---\n# Do\n\n## Tool: echo\nScript: bin/echo.mjs\nEffect: (none)\nInput: word, text\n');
    // The script prints its value, its working folder, what that folder holds, and BASE_ROOT, which a tool of level
    // none is not given.
    writeFileSync(join(subToolRoot, 'do', 'bin', 'echo.mjs'), 'import { readdirSync } from "node:fs";\nprocess.stdout.write([process.argv[2], process.cwd(), readdirSync(".").join(","), process.env.BASE_ROOT ?? "-"].join("\\n") + "\\n");\n');
    await agreeFirst(subToolRoot);
    const rSub = runJ(['-C', subToolRoot, 'run', 'do#tool-echo', 'ok', ...allowed(subToolRoot, 'do#tool-echo')]);
    assert.equal(rSub.json.exit, 0, JSON.stringify(rSub.json));
    const [value, cwd, held, root] = rSub.json.result.output.split('\n');
    assert.equal(value, 'ok');
    assert.equal(held, 'bin', 'the working folder is the copy of the folder of the skill, which holds bin/');
    const real = realpathSync(subToolRoot);
    // the copy is removed once the script has ended: its path is compared as printed
    assert.ok(cwd !== real && !cwd.startsWith(real + sep), `the working folder ${cwd} lies outside the root`);
    assert.equal(root, '-', 'no BASE_ROOT below level local');
  });

  await test('a file name that holds [ is read by at with its text', async () => {
    const bracketRoot = join(workRoot, 'reg-brackets');
    mkdirSync(bracketRoot, { recursive: true });
    writeFileSync(join(bracketRoot, 'AGENTS.md'), '# Brackets\nBASE: 2.0.\n');
    writeFileSync(join(bracketRoot, 'rates[2026].md'), '# Rates 2026\n\n## Note\n\nHello.\n');
    const rBr = runJ(['-C', bracketRoot, 'at', 'rates[2026].md']);
    assert.equal(rBr.json.exit, 0, JSON.stringify(rBr.json));
    assert.deepEqual([rBr.json.result.address, rBr.json.result.label], ['rates[2026].md', 'information']);
  });

  await test('an edit inside a dropped part is R05 inside what is dropped, and a move to another slug is R05 slug', async () => {
    const hutCopy = join(workRoot, 'reg-hut-6');
    cpSync(hut, hutCopy, { recursive: true });
    const rDropChild = proposeJ(hutCopy, '-', {
      input: JSON.stringify(['drop', 'reception']) + '\n' + JSON.stringify(['set', 'reception/booking', 'description', 'x']) + '\n',
    });
    assert.deepEqual(ref2(rDropChild.json.refusal), ['R05', 'inside what is dropped']);

    const firstRule = runJ(['-C', hutCopy, 'find', '--kind', 'rule']).json.result.rows[0].address;
    const rBadSlug = proposeJ(hutCopy, '-', {
      input: JSON.stringify(['move', firstRule, 'reception#other-slug']) + '\n',
    });
    assert.deepEqual(ref2(rBadSlug.json.refusal), ['R05', 'slug']);
  });

  await test('apply set on an information passage whose prose starts below its heading keeps the prose', { holds: ['B1.M07'] }, async () => {
    const proseRoot = join(workRoot, 'reg-prose-set');
    mkdirSync(proseRoot, { recursive: true });
    writeFileSync(join(proseRoot, 'AGENTS.md'), '# Info\nBASE: 2.0.\n');
    writeFileSync(join(proseRoot, 'notes.md'), '# Notes\n\n## Check\nProse starts right here.\n');
    const rSet = proposeJ(proseRoot, '-', {
      input: JSON.stringify(['set', 'notes.md#check', 'Due', '2027-01-01 review']) + '\n',
    });
    assert.equal(rSet.json.exit, 0, JSON.stringify(rSet.json));
    const patch = rSet.json.result.patch.split('\n');
    assert.ok(patch.includes('+Due: 2027-01-01 review') && patch.includes(' Prose starts right here.'), rSet.json.result.patch);
  });

  await test('a --config file inside the root is refused under --state dir: from a subfolder', async () => {
    const dotDotRoot = join(workRoot, 'reg-dotdot-cfg-sub');
    cpSync(hut, dotDotRoot, { recursive: true });
    writeFileSync(join(dotDotRoot, '..evil.json'), '{"lang":"en"}\n');
    const bracketRoot = join(workRoot, 'reg-brackets-sub');
    mkdirSync(bracketRoot, { recursive: true });
    writeFileSync(join(bracketRoot, 'AGENTS.md'), '# Brackets\nBASE: 2.0.\n');
    const subDir = join(dotDotRoot, 'reception');
    const rSubCfg = runJ(['-C', subDir, '--state', `dir:${bracketRoot}`, '--config', '../..evil.json', 'check']);
    assert.deepEqual(ref2(rSubCfg.json.refusal), ['R07', 'inside the root']);
  });

  await test('move of a tool section moves it into the skill of its destination, and refuses another slug', async () => {
    const toolMoveRoot = join(workRoot, 'reg-tool-move');
    mkdirSync(join(toolMoveRoot, 'a'), { recursive: true });
    mkdirSync(join(toolMoveRoot, 'b'), { recursive: true });
    writeFileSync(join(toolMoveRoot, 'AGENTS.md'), '# Tools\nBASE: 2.0.\n');
    writeFileSync(join(toolMoveRoot, 'a', 'SKILL.md'), '---\nname: a\ndescription: A.\n---\n# A\n\n## Tool: calc\nConnector: host.calc\nInput: x, number\n');
    writeFileSync(join(toolMoveRoot, 'b', 'SKILL.md'), '---\nname: b\ndescription: B.\n---\n# B\n');
    const rBadToolSlug = proposeJ(toolMoveRoot, '-', {
      input: JSON.stringify(['move', 'a#tool-calc', 'b#tool-other']) + '\n',
    });
    assert.deepEqual(ref2(rBadToolSlug.json.refusal), ['R05', 'slug']);
    const rMoveTool = proposeJ(toolMoveRoot, '-', {
      input: JSON.stringify(['move', 'a#tool-calc', 'b#tool-calc']) + '\n',
    });
    assert.equal(rMoveTool.json.exit, 0, JSON.stringify(rMoveTool.json));
  });

  await test('R05 inside what is dropped covers the sub-passages of a dropped passage', async () => {
    const dropSubRoot = join(workRoot, 'reg-drop-sub');
    mkdirSync(dropSubRoot, { recursive: true });
    writeFileSync(join(dropSubRoot, 'AGENTS.md'), '# SubDrop\nBASE: 2.0.\n');
    writeFileSync(join(dropSubRoot, 'doc.md'), '# Doc\n\n## Parent\n\nIntro.\n\n### Child\n\nLeaf.\n');
    const rDropSub = proposeJ(dropSubRoot, '-', {
      input: JSON.stringify(['drop', 'doc.md#parent']) + '\n' + JSON.stringify(['set', 'doc.md#child', 'Due', '2027-01-01 x']) + '\n',
    });
    assert.deepEqual(ref2(rDropSub.json.refusal), ['R05', 'inside what is dropped']);
  });

  // The stdio server, its framing driven through streams of the test: a defect in one message, lines cut anywhere,
  // a line too long, a last line with no line feed, an output whose reader has gone.
  const serveThrough = async (input, handle, { maxLineBytes, output = new PassThrough() } = {}) => {
    const logged = [];
    let out = '';
    output.on('data', (d) => { out += d.toString('utf8'); });
    // The answers of the last messages reach `out` on a later turn of the loop than the end of the service.
    const done = serveJsonRpcLines(input, output, handle, { maxLineBytes, log: (t) => logged.push(t) })
      .then(() => new Promise((settle) => setImmediate(settle)));
    return { done, logged, out: () => out.split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
  };
  const echoHandle = async (text) => {
    const m = JSON.parse(text);
    if (m.method === 'boom') throw new Error('injected defect');
    if (m.id === undefined) return { isNotification: true, response: null };
    return { isNotification: false, response: { jsonrpc: '2.0', id: m.id, result: { method: m.method } } };
  };

  await test('serve on stdio: a message whose handling throws is answered -32603 with its id, logged, and the next message is answered', async () => {
    const input = new PassThrough();
    const s = await serveThrough(input, echoHandle);
    input.write('{"jsonrpc":"2.0","id":1,"method":"boom"}\n');
    input.write('{"jsonrpc":"2.0","method":"boom"}\n');
    input.write('{"jsonrpc":"2.0","id":"two","method":"ping"}\n');
    input.end();
    await s.done;
    assert.deepEqual(s.out(), [
      { jsonrpc: '2.0', id: 1, error: { code: -32603, message: 'Internal error' } },
      { jsonrpc: '2.0', id: 'two', result: { method: 'ping' } },
    ], 'the request gets -32603, the notification no answer, and the message after them is answered');
    assert.equal(s.logged.length, 2, 'each defect is one line on standard error');
    assert.match(s.logged[0], /^serve: defect while answering a message: Error: injected defect/);
  });

  await test('serve on stdio: a line cut across chunks and CRLF, a line too long, and a last line with no line feed', async () => {
    const input = new PassThrough();
    const s = await serveThrough(input, echoHandle, { maxLineBytes: 64 });
    const one = '{"jsonrpc":"2.0","id":1,"method":"split"}\r\n';
    input.write(one.slice(0, 7));
    input.write(one.slice(7, 30));
    input.write(one.slice(30));
    input.write(`{"jsonrpc":"2.0","id":2,"method":"${'x'.repeat(40)}`);
    input.write(`${'y'.repeat(40)}"}\n{"jsonrpc":"2.0","id":3,"method":"after"}\n`);
    input.write(`{"jsonrpc":"2.0","id":4,"method":"${'z'.repeat(80)}"}\n`);
    input.write('\n\r\n{"jsonrpc":"2.0","id":5,"method":"last"}');
    input.end();
    await s.done;
    const parseError = { jsonrpc: '2.0', error: { code: -32700, message: 'Parse error' } };
    assert.deepEqual(s.out(), [
      { jsonrpc: '2.0', id: 1, result: { method: 'split' } },
      parseError,
      { jsonrpc: '2.0', id: 3, result: { method: 'after' } },
      parseError,
      { jsonrpc: '2.0', id: 5, result: { method: 'last' } },
    ]);

    // A line too long that the input ends inside is answered once too.
    const input2 = new PassThrough();
    const s2 = await serveThrough(input2, echoHandle, { maxLineBytes: 16 });
    input2.write(`{"jsonrpc":"2.0","id":1,"method":"${'w'.repeat(40)}`);
    input2.end();
    await s2.done;
    assert.deepEqual(s2.out(), [parseError]);
  });

  await test('serve on stdio: an output that fails (EPIPE) and an input that fails end the service with one line each, never an exception', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const s = await serveThrough(input, echoHandle, { output });
    input.write('{"jsonrpc":"2.0","id":1,"method":"ping"}\n');
    await new Promise((done) => setImmediate(done));
    output.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }));
    input.write('{"jsonrpc":"2.0","id":2,"method":"ping"}\n');
    await s.done;
    assert.deepEqual(s.out().map((m) => m.id), [1], 'nothing is written after the output failed');
    assert.equal(s.logged.length, 1);
    assert.match(s.logged[0], /^serve: standard output failed \(EPIPE\); no answer can be sent, the server stops\.\n$/);

    const input2 = new PassThrough();
    const s2 = await serveThrough(input2, echoHandle);
    input2.write('{"jsonrpc":"2.0","id":1,"method":"ping"}\n');
    await new Promise((done) => setImmediate(done));
    input2.destroy(Object.assign(new Error('read EIO'), { code: 'EIO' }));
    await s2.done;
    assert.deepEqual(s2.out().map((m) => m.id), [1], 'the message read before the failure is answered');
    assert.match(s2.logged[0], /^serve: standard input failed \(EIO\)/);
  });

  await test('serve on stdio: a client that closes its end of standard output ends the server with exit 0 and one line on standard error', async () => {
    const srv = startServer(['-C', suiteFolder('text:3', 'stdio-epipe'), 'serve'], 'pipe');
    let err = '';
    srv.stderr.on('data', (d) => { err += d.toString('utf8'); });
    const ended = new Promise((done) => srv.once('exit', (code, signal) => done({ code, signal })));
    srv.stdout.destroy();
    const ping = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) + '\n';
    srv.stdin.on('error', () => {});
    srv.stdin.write(ping.repeat(2000));
    const timer = setTimeout(() => srv.kill('SIGKILL'), 20000);
    const { code, signal } = await ended;
    clearTimeout(timer);
    assert.equal(signal, null, `the server was stopped by ${signal}: ${err}`);
    assert.equal(code, 0, err);
    assert.match(err, /serve: standard output failed \(EPIPE\); no answer can be sent, the server stops\./);
    assert.ok(!/Unhandled|\n\s+at /.test(err), `no exception reached the top: ${err}`);
  });

  await test('test --play: a task that fails stops the start of the others; the call fails once every task started has ended', async () => {
    const started = [];
    const ended = [];
    const tasks = Array.from({ length: 8 }, (_, i) => async () => {
      started.push(i);
      await new Promise((done) => setTimeout(done, i === 0 ? 1 : 30));
      ended.push(i);
      if (i === 0) throw new Error('task 0 fails');
      return i;
    });
    await assert.rejects(runWithConcurrency(tasks, 4), /task 0 fails/);
    assert.deepEqual(started, [0, 1, 2, 3], 'no task starts after the first failure');
    assert.deepEqual([...ended].sort(), [0, 1, 2, 3], 'the call answers only once the tasks it started have ended');
    assert.deepEqual(await runWithConcurrency(Array.from({ length: 5 }, (_, i) => async () => i * 2), 2), [0, 2, 4, 6, 8]);
    assert.deepEqual(await runWithConcurrency([], 3), []);
  });

  await test('test --play: the sandbox holds the bytes the state read, a copy that fails leaves no folder, and the diff reads one file at a time', () => {
    const root = join(workRoot, 'sandbox-root');
    mkdirSync(join(root, 'sub'), { recursive: true });
    writeFileSync(join(root, 'a.md'), 'edited on disk after the load\n');
    writeFileSync(join(root, 'sub', 'b.md'), 'same\n');
    const files = new Map([
      ['a.md', Buffer.from('as the state read it\n')],
      ['sub/b.md', Buffer.from('same\n')],
      ['gone.md', Buffer.from('no longer on disk\n')],
    ]);
    const box = createCowSandbox(root, files);
    try {
      assert.equal(readFileSync(join(box, 'a.md'), 'utf8'), 'as the state read it\n');
      assert.equal(readFileSync(join(box, 'gone.md'), 'utf8'), 'no longer on disk\n');
      assert.deepEqual(computeSandboxDiskDiff(box, files), [], 'a play that writes nothing changed nothing');
      writeFileSync(join(box, 'a.md'), 'AS THE STATE READ IT\n');
      writeFileSync(join(box, 'sub', 'b.md'), 'longer than before\n');
      rmSync(join(box, 'gone.md'));
      writeFileSync(join(box, 'new.md'), 'new\n');
      symlinkSync('a.md', join(box, 'link.md'));
      mkdirSync(join(box, '.git'));
      writeFileSync(join(box, '.git', 'HEAD'), 'not looked at\n');
      assert.deepEqual(computeSandboxDiskDiff(box, files), [
        ['a.md', 'changed'], ['gone.md', 'removed'], ['link.md', 'new'], ['new.md', 'new'], ['sub/b.md', 'changed'],
      ]);
    } finally {
      rmSync(box, { recursive: true, force: true });
    }

    // `x` is a file and `x/y` needs it as a folder: the copy fails at its second entry.
    const clash = new Map([['x', Buffer.from('file\n')], ['x/y', Buffer.from('below a file\n')]]);
    let refusal = null;
    try {
      createCowSandbox(root, clash);
    } catch (e) {
      refusal = e;
    }
    assert.ok(refusal, 'a copy that fails is refused');
    assert.deepEqual([refusal.code, refusal.refusalCause], ['R04', 'not read']);
    assert.match(String(refusal.argument), /base-play-/);
    assert.ok(!existsSync(refusal.argument), `the partial sandbox ${refusal.argument} is removed`);
  });

  await test('the environment of a call: of the caller only LANG, LC_* and the names of --env, and on Windows the names a program needs to start', () => {
    const env = {
      PATH: '/bin', HOME: '/h', LANG: 'C', TMPDIR: '/t', BASE_IDEMPOTENCY_KEY: 'k', LC_ALL: 'C', LC_CTYPE: 'UTF-8',
      OPENAI_API_KEY: 's', GITHUB_TOKEN: 's', AWS_SECRET: 's', TEMP: 'w', TMP: 'w', SystemRoot: 'C:\\W', COMSPEC: 'c', PATHEXT: '.X',
      UNSET: undefined,
    };
    const extra = { HOME: '/fresh', TMPDIR: '/fresh', PATH: '/interp' };
    const posix = ['HOME', 'LANG', 'LC_ALL', 'LC_CTYPE', 'PATH', 'TMPDIR'];
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    try {
      Object.defineProperty(process, 'platform', { value: 'linux' });
      assert.deepEqual(Object.keys(callEnv(extra, [], env)).sort(), posix);
      assert.deepEqual(Object.keys(callEnv(extra, ['GITHUB_TOKEN'], env)).sort(), ['GITHUB_TOKEN', ...posix]);
      Object.defineProperty(process, 'platform', { value: 'win32' });
      // What Windows would copy from the caller is set by the call: the person's names empty, the home the fresh one,
      // the system folders from SystemRoot.
      const win = callEnv(extra, [], { ...env, USERNAME: 'ana', USERDOMAIN: 'HUT', LOGONSERVER: '\\\\DC', WINDIR: 'D:\\X' });
      assert.deepEqual(Object.keys(win).sort(), [...posix, 'COMSPEC', 'PATHEXT', 'SystemRoot', 'HOMEDRIVE', 'HOMEPATH', 'LOGONSERVER', 'SYSTEMDRIVE', 'USERDOMAIN', 'USERNAME', 'USERPROFILE', 'WINDIR'].sort());
      assert.deepEqual([win.USERNAME, win.USERDOMAIN, win.LOGONSERVER, win.WINDIR, win.SYSTEMDRIVE, win.USERPROFILE], ['', '', '', 'C:\\W', 'C:', '/fresh']);
    } finally {
      Object.defineProperty(process, 'platform', /** @type {PropertyDescriptor} */ (platform));
    }
    // The variables of the call win: the caller's PATH, HOME and TMPDIR never reach the script.
    assert.equal(callEnv(extra, [], env).PATH, '/interp');
    assert.equal(callEnv(extra, [], env).HOME, '/fresh');
  });

  // The answers of the modules and the scenarios, checked against the facts of the hut [format 3.7].
  const hutFacts = (name) => loadState('disk', { standDir: suiteFolder('text:3', name) }).facts;

  await test('test: every malformed event of a conversation, verifier or finding answer is refused R08 with its cause', () => {
    const facts = hutFacts('hut-answers');
    const refusalOf = (fn) => {
      try {
        fn();
      } catch (e) {
        return [e.code, e.refusalCause, e.argument];
      }
      return null;
    };
    const conv = (events, extra = {}) => refusalOf(() => validateConversationAnswer({ events, ...extra }, facts));
    const shape = ['R08', 'shape', 'conversation'];
    const cases = [
      [conv([], { other: 1 }), shape, 'a key of its own'],
      [refusalOf(() => validateConversationAnswer({ events: 'x' }, facts)), shape, 'events is no list'],
      [conv([], { module_id: 3 }), shape, 'module_id is no string'],
      [conv(['opened']), shape, 'an event is no list'],
      [conv([['opened', 'reception/booking']]), shape, 'an event of two members'],
      [conv([[1, 'reception/booking', null]]), shape, 'a kind that is no string'],
      [conv([['looked', 'reception/booking', null]]), shape, 'a kind of no event'],
      [conv([['opened', 3, null]]), shape, 'opened: a subject that is no string'],
      [conv([['opened', 'reception/booking', 3]]), shape, 'opened: a detail that is no string'],
      [conv([['opened', 'nowhere.md', null]]), ['R08', 'unknown address', 'conversation nowhere.md'], 'opened: an address of nothing'],
      [conv([['applied', null, null]]), shape, 'applied: no subject'],
      [conv([['applied', '.#when-a-price-is-quoted', 4]]), shape, 'applied: a detail that is no string'],
      [conv([['applied', '.#no-such-rule', null]]), ['R08', 'unknown address', 'conversation .#no-such-rule'], 'applied: an address of nothing'],
      [conv([['applied', 'reception/booking', null]]), ['R08', 'address of another kind', 'conversation reception/booking'], 'applied: no rule'],
      [conv([['called', 'reception/booking#tool-quote', null]]), shape, 'called: no detail'],
      [conv([['called', 'reception/booking#tool-quote', '[2']]), shape, 'called: a detail that is not JSON'],
      [conv([['called', 'reception/booking#tool-quote', '[2]']]), shape, 'called: a value that is no string'],
      [conv([['called', 'reception/booking#tool-none', '["2"]']]), ['R08', 'unknown address', 'conversation reception/booking#tool-none'], 'called: an address of nothing'],
      [conv([['called', 'reception/booking', '["2"]']]), ['R08', 'address of another kind', 'conversation reception/booking'], 'called: no tool'],
      [conv([['wrote', 'a.md', 'text']]), shape, 'wrote: a detail'],
      [conv([['wrote', null, null]]), shape, 'wrote: no path'],
      [conv([['replied', 'x', 'text']]), shape, 'replied: a subject'],
      [conv([['replied', null, null]]), shape, 'replied: no text'],
      [refusalOf(() => validateVerifierAnswer({ verdict: 'passed', detail: 'ok', more: 1 }, 'v')), ['R08', 'shape', 'verifier:v'], 'verifier: a key of its own'],
      [refusalOf(() => validateVerifierAnswer({ verdict: 'fine', detail: 'ok' }, 'v')), ['R08', 'shape', 'verifier:v'], 'verifier: no verdict of the four'],
      [refusalOf(() => validateVerifierAnswer({ verdict: 'passed' }, 'v')), ['R08', 'shape', 'verifier:v'], 'verifier: no detail'],
      [refusalOf(() => validateFindingAnswer({ found: ['reception/booking'], other: 1 }, facts)), ['R08', 'shape', 'finding'], 'finding: a key of its own'],
      [refusalOf(() => validateFindingAnswer({ found: [1] }, facts)), ['R08', 'shape', 'finding'], 'finding: a member that is no string'],
      [refusalOf(() => validateFindingAnswer({ found: [], module_id: 1 }, facts)), ['R08', 'shape', 'finding'], 'finding: module_id is no string'],
      [refusalOf(() => validateFindingAnswer({ found: ['reception'] }, facts)), ['R08', 'address of another kind', 'finding reception'], 'finding: a part'],
      [refusalOf(() => validateFindingAnswer({ found: ['.#when-a-price-is-quoted'] }, facts)), ['R08', 'address of another kind', 'finding .#when-a-price-is-quoted'], 'finding: a rule'],
      [refusalOf(() => validateFindingAnswer({ found: ['nowhere'] }, facts)), ['R08', 'unknown address', 'finding nowhere'], 'finding: an address of nothing'],
    ];
    for (const [got, want, what] of cases) assert.deepEqual(got, want, what);

    const good = {
      module_id: 'm',
      events: [
        ['opened', 'reception/booking', null], ['opened', 'prices.md#deposit[club,12]', 'a row'],
        ['opened', 'reception/examples.md#twelve-people-in-july', null], ['opened', 'journal.md', null], ['opened', 'reception', null],
        ['applied', '.#when-a-price-is-quoted', 'why'], ['called', 'reception/booking#tool-quote', '["2"]'],
        ['wrote', 'notes.md', null], ['replied', null, 'Done.'],
      ],
    };
    assert.equal(validateConversationAnswer(good, facts), good);
    assert.deepEqual(validateVerifierAnswer({ verdict: 'skipped', detail: '' }, 'v'), ['v', 'skipped', '']);
    for (const a of ['reception', 'reception/booking', 'journal.md', 'prices.md#deposit[club,12]', 'reception/booking#tool-quote[2]']) {
      assert.ok(namesSomething(facts, a), a);
    }
    assert.ok(!namesSomething(facts, 'nowhere.md'));
  });

  await test('test --scenarios: one malformed scenario per check is refused with its code, cause and argument', () => {
    const facts = hutFacts('hut-scenarios');
    const parse = (value) => {
      try {
        parseScenarios(typeof value === 'string' ? value : JSON.stringify(value), 's.json', facts);
      } catch (e) {
        return [e.code, e.refusalCause, e.argument];
      }
      return null;
    };
    const form = ['R01', 'form', 'scenarios: s.json'];
    const ex = 'reception/examples.md#twelve-people-in-july';
    const cases = [
      ['[', form, 'not JSON'],
      [{ request: 'x' }, form, 'no list'],
      [[3], form, 'a scenario that is no object'],
      [[[]], form, 'a scenario that is a list'],
      [[{ request: 'x', must_not_write: true, other: 1 }], form, 'a key of its own'],
      [[{ must_not_write: true }], form, 'neither example nor request'],
      [[{ example: ex, request: 'x', must_not_write: true }], form, 'both example and request'],
      [[{ example: 3, must_not_write: true }], form, 'an example that is no string'],
      [[{ request: 3, must_not_write: true }], form, 'a request that is no string'],
      [[{ request: 'x' }], form, 'no check'],
      [[{ example: 'reception/examples.md#nothing', must_not_write: true }], ['R02', 'names nothing', 'reception/examples.md#nothing'], 'an example of nothing'],
      [[{ example: 'reception/booking#tool-quote[2]', must_not_write: true }], ['R02', 'kind', 'reception/booking#tool-quote[2] example'], 'an example of a tool'],
      [[{ request: 'x', must_open: 'reception' }], form, 'must_open is no list'],
      [[{ request: 'x', must_open: [1] }], form, 'must_open holds no string'],
      [[{ request: 'x', must_open: ['nowhere.md'] }], ['R02', 'names nothing', 'nowhere.md'], 'must_open names nothing'],
      [[{ request: 'x', must_apply: ['.#no-such-rule'] }], ['R02', 'names nothing', '.#no-such-rule'], 'must_apply names nothing'],
      [[{ request: 'x', must_apply: ['reception/booking'] }], ['R02', 'kind', 'reception/booking way of working'], 'must_apply names no rule'],
      [[{ request: 'x', must_apply: 'r' }], form, 'must_apply is no list'],
      [[{ request: 'x', must_call: ['reception/booking#tool-none'] }], ['R02', 'names nothing', 'reception/booking#tool-none'], 'must_call names nothing'],
      [[{ request: 'x', must_call: ['.#when-a-price-is-quoted'] }], ['R02', 'kind', '.#when-a-price-is-quoted rule'], 'must_call names no tool'],
      [[{ request: 'x', must_call: [true] }], form, 'must_call holds no string'],
      [[{ request: 'x', must_not_write: false }], form, 'must_not_write is not true'],
      [[{ request: 'x', must_open: ['nowhere.md'], must_apply: ['reception/booking'] }], ['R02', 'names nothing', 'nowhere.md'], 'must_open is checked before must_apply'],
    ];
    for (const [value, want, what] of cases) assert.deepEqual(parse(value), want, what);
    assert.equal(parse([
      { example: ex, must_open: ['reception', 'prices.md#deposit[club,12]'], must_apply: ['.#when-a-price-is-quoted'] },
      { request: 'x', must_call: ['reception/booking#tool-quote'], must_not_write: true },
    ]), null);
  });

  await test('test: an example of a tool whose row the facts lack, or whose row has other cells than its inputs and gives, is a defect, never a run on guesses', async () => {
    const state = loadState('disk', { standDir: suiteFolder('text:3', 'hut-rows') });
    const toolEx = state.facts.examples.filter((e) => e.kind === 'tool');
    const rows = state.facts.rowsByTable.get('reception/booking#tool-quote');
    const exRow = rows.find((r) => r.kind === 'row');
    exRow.cells = [...exRow.cells, 'extra'];
    await assert.rejects(runToolExamples(state, { time_limit: 60, interpreters: {} }, toolEx), /has 3 cells, not one per input and gives \(2\)/);
    state.facts.rowsByTable.set('reception/booking#tool-quote', rows.filter((r) => r !== exRow));
    await assert.rejects(runToolExamples(state, { time_limit: 60, interpreters: {} }, toolEx), /the facts hold no row line \d+ for the example reception\/booking#tool-quote\[2\]/);
  });

  await test('apply: records whose files lie in each other\'s needs are written to a fixed point, whatever the order of their lines; records that never settle are refused', { holds: ['B1.M14', 'B1.M30', 'B1.M35'] }, () => {
    const zero = `sha256:${ZERO}`;
    const makeFolder = (name, bookingReadsArrivals) => {
      const dir = suiteFolder('text:3', name);
      writeFileSync(join(dir, 'journal.md'), readFileSync(join(dir, 'journal.md'), 'utf8').replace(/sha256:[0-9a-f]{64}/, zero));
      mkdirSync(join(dir, 'reception', 'checkin'), { recursive: true });
      writeFileSync(join(dir, 'reception', 'checkin', 'SKILL.md'), '---\nname: checkin\ndescription: "Guests arrive."\n---\n# Checkin\n\n1. Read [Stay](../../journal.md#stay-of-the-walking-club).\n');
      writeFileSync(join(dir, 'arrivals.md'), `# Arrivals\n\n## Arrival of the club\nRecord: reception/checkin ${zero}\n\nTen people.\n`);
      if (bookingReadsArrivals) {
        const skill = join(dir, 'reception', 'booking', 'SKILL.md');
        writeFileSync(skill, readFileSync(skill, 'utf8').replace('1. Read [Deposit]', '1. Read [Arrival](../../arrivals.md#arrival-of-the-club).\n2. Read [Deposit]'));
      }
      return dir;
    };
    const stay = ['record', 'journal.md#stay-of-the-walking-club'];
    const arrival = ['record', 'arrivals.md#arrival-of-the-club'];
    for (const [order, lines] of [['stay first', [stay, arrival]], ['arrival first', [arrival, stay]]]) {
      const dir = makeFolder(`records-${order.replace(' ', '-')}`, false);
      const change = writeChange(`records-${order.replace(' ', '-')}.change`, lines);
      const preview = proposeJ(dir, change);
      assert.equal(preview.json.exit, 0, `${order}: ${JSON.stringify(preview.json.refusal)}`);
      const wrote = keepJ(dir, preview.json.result.witness, change);
      assert.equal(wrote.json.exit, 0, `${order}: ${JSON.stringify(wrote.json.refusal)}`);
      const check = run(['-C', dir, 'check']);
      assert.ok(!check.stdout.includes('N401'), `${order}: no record is left stale:\n${check.stdout}`);
    }
    const cycle = makeFolder('records-cycle', true);
    const r = proposeJ(cycle, writeChange('records-cycle.change', [stay, arrival]));
    assert.deepEqual(ref2(r.json.refusal), ['R05', 'record in its own need'], JSON.stringify(r.json.refusal));
  });

  // The cases of the dates of `find --changed` (src/ops/find/changed.mjs) are gone with the option and its module.

  // -------------------------------------------------------------------------------------------------
  // One table of the operations (src/ops/table.mjs): the command line, the server and Studio read it, and say the
  // same (program §3.1, 10.2).

  await test('the one table of the operations: each option of the command line is read under its name, and each tool of the server takes the same arguments in the same order', () => {
    for (const op of OPERATION_TABLE) {
      const words = [op.name];
      for (const o of op.options) words.push(`--${o.name.replace(/_/g, '-')}`, ...[sampleOption(o).word ?? []].flat());
      const read = readOperationCall([...words, '--', ...op.positionals.map((p) => p.word.replace(/\W+/g, '-'))]);
      assert.deepEqual(Object.keys(read.arguments), [...op.positionals.map((p) => p.name), ...op.options.map((o) => o.name)], `${op.name}: the arguments, in the order of the table`);
      for (const o of op.options) assert.deepEqual(read.arguments[o.name], sampleOption(o).read, `${op.name} --${o.name}`);
    }
    const schemas = buildToolSchemas(false);
    for (const tool of SERVER_TOOLS.filter((t) => t.operation !== 'runs')) {
      const { op, want } = expectedArguments(tool.name, {});
      const taken = op.options.filter((o) => o.surface !== 'cli' && !(tool.without || []).includes(o.name)).map((o) => o.name);
      assert.deepEqual(Object.keys(schemas[tool.name].properties), [...op.positionals.map((p) => p.name), ...taken, ...(op.kind === 'query' ? ['state'] : [])], `${tool.name}: the properties`);
      assert.deepEqual(Object.keys(want), [...op.positionals.map((p) => p.name), ...op.options.map((o) => o.name)], `${tool.name}: the arguments of the envelope`);
    }
    assert.deepEqual(SERVER_TOOLS.map((t) => t.name), CORE_TOOL_ORDER, 'the server lists the tools of the table, in its order');
  });

  await test('every command Studio prints is read by the command line as the same call, whatever the characters of its values (F223, R1031)', () => {
    // What ui/studio/build.mjs embeds in the page, which the module reads.
    Object.assign(globalThis, { COMPILED_OPERATIONS: { operations: OPERATION_TABLE, tools: SERVER_TOOLS } });
    const schemas = buildToolSchemas(false);
    // The calls the screens make (ui/studio/src: Try, Folder, Thing, Change, Runs), then every property of every tool
    // filled with values a shell would otherwise read.
    /** @type {Array<[string, Record<string, any>]>} */
    const calls = [
      ['facts', { relations: ['delivered', 'field', 'object'] }], ['check', { on: '2026-12-03' }], ['check', {}],
      ['find', { part: 'feedback', meta: ['status=open'], limit: 1000000 }], ['find', { kind: 'way of working', limit: 1000000 }],
      ['find', { words: ['group', 'booking'] }], ['find', { words: ['group', 'book*'], exact: true }],
      ['check', { packages: true, behind: true }], ['at', { address: 'reception/AGENTS.md', state: 'rev:HEAD' }], ['at', { address: ['tariffs[2026,summer]'] }],
      ['why', { rule: 'safety/AGENTS.md#rule-x', way_of_working: 'reception/welcome' }], ['change', { from: 'rev:HEAD' }],
      ['run', { address: 'pricing/SKILL.md#tool-calc', values: ['2', '-1'], expect: 'v2:ab' }], ['test', { address: '.' }], ['test', { request: "a guest's question" }],
      ['change', { edits: '["start","Hut"]\n' }], ['keep', { witness: 'v3:ab', edits: '["replace","a.md","x","it\'s"]\n' }],
      ...SERVER_TOOLS.filter((t) => t.operation !== 'runs').map((t) => /** @type {[string, Record<string, any>]} */ ([t.name, oddArguments(schemas[t.name])])),
    ];
    for (const [toolName, args] of calls) {
      const { op, want, stdin } = expectedArguments(toolName, args);
      // A property that is the text of a file (`edits`) is given on standard input, which `-` names: the command
      // line reads that file from a path, and `-` is the path of standard input (lot V10a).
      const fileOptions = op.options.filter((o) => o.file && args[o.name] !== undefined).map((o) => o.name);
      assert.ok(fileOptions.length <= 1, `${toolName}: one option at most holds the text of a file`);
      for (const o of fileOptions) want[o] = '-';
      const fileText = fileOptions.length > 0 ? withoutEndingNewlines(String(args[fileOptions[0]])) + '\n' : null;
      const got = readStudioCommand(toolName, args);
      assert.ok(got, `Studio prints no command for ${toolName} ${JSON.stringify(args)}`);
      assert.deepEqual(got.arguments, want, got.command);
      assert.equal(got.stdin, fileText ?? stdin, `${got.command}: standard input`);
      assert.equal(got.global.state, op.kind === 'query' && args.state ? args.state : null, `${got.command}: --state`);
      assert.equal(got.operation, op.name);
    }
    assert.equal(formatStudioCommand('runs', { limit: 50 }), null, 'the tool runs has no command (R1032)');
    assert.equal(formatStudioCommand('tool_x', {}), null, 'a tool of the folder has no command');
  });

  await test('a change file or standard input that is no UTF-8 is not read (R04 not read), never read with a character replaced (R0578)', () => {
    const dir = join(workRoot, 'c1-change-bytes');
    cpSync(hut, dir, { recursive: true });
    const bad = Buffer.concat([Buffer.from('["replace","reception/AGENTS.md","Welcome","W'), Buffer.from([0xff, 0xfe]), Buffer.from('"]\n')]);
    const file = join(workRoot, 'c1-bad.change');
    writeFileSync(file, bad);
    const f = proposeJ(dir, file).json;
    assert.deepEqual([f.exit, f.refusal?.code, f.refusal?.cause, f.refusal?.argument], [3, 'R04', 'not read', file]);
    const s = proposeJ(dir, '-', { input: bad }).json;
    assert.deepEqual([s.exit, s.refusal?.code, s.refusal?.cause, s.refusal?.argument], [3, 'R04', 'not read', '-']);
  });

  await test('an error that escapes the call is printed as R09 with fixed English words and exit 3, never an unhandled rejection (R0575)', async () => {
    /** @type {Array<[string, string]>} */
    const out = [];
    const write = process.stdout.write;
    const writeErr = process.stderr.write;
    process.stdout.write = /** @type {any} */ ((/** @type {unknown} */ s) => out.push(['out', String(s)]) > 0);
    process.stderr.write = /** @type {any} */ ((/** @type {unknown} */ s) => out.push(['err', String(s)]) > 0);
    let codes;
    try {
      const boom = async () => {
        throw new Error('the refusal X1 cause has no row in refusals.tsv');
      };
      codes = [await runMain(['--json', 'check'], boom), await runMain(['check'], boom)];
    } finally {
      process.stdout.write = write;
      process.stderr.write = writeErr;
    }
    assert.deepEqual(codes, [3, 3]);
    // What the runtime reports stands on the standard error, never in the answer (R0755, CP10 decision 7 B).
    const outs = out.filter(([where]) => where === 'out');
    const errs = out.filter(([where]) => where === 'err').map(([, text]) => text);
    assert.equal(outs.length, 1, JSON.stringify(out));
    const env = JSON.parse(outs[0][1]);
    assert.deepEqual([env.exit, env.refusal], [3, refObj('R09', 'defect', 'The program failed. This is a defect of the program.', null)]);
    assert.equal(errs.filter((t) => t.includes('the refusal X1 cause has no row in refusals.tsv')).length, 2, 'each call writes its trace on the standard error');
    assert.ok(errs.includes('refused: R09 defect: The program failed. This is a defect of the program.\n'), JSON.stringify(errs));
  });

  await test('version prints the Unicode version of the runtime, which the program checked when the call started (R0576)', () => {
    assert.equal(runJ(['version']).json.result.unicode, process.versions.unicode);
  });

  // Each case awaits the end of the servers it starts; one still running here is a case that left it behind.
  // `apply` with an empty change is withdrawn in 2.0: `change --pages` is the change that brings the pages up to date.
  await test('change --pages on every vector that became valid: refused, or it shows only pages and views to write or remove (MIGRATION 4.4, item 2)', async () => {
    const { OPERATION_CALLS } = await import('../src/ops/index.mjs');
    const { loadConfig } = await import('../src/core/config.mjs');
    const { createMessageCatalog } = await import('../src/core/messages.mjs');
    const catalog = createMessageCatalog('en');
    const lines = gunzipSync(readFileSync(join(BUILD, 'suite', 'vectors.jsonl.gz'))).toString('utf8').split('\n').filter(Boolean);
    const became = lines.map((l) => JSON.parse(l)).filter((v) => v.was === 'invalid' && /^\["state","valid"\]$/m.test(v.facts) && v.other.length === 0 && v.dots.length === 0);
    assert.ok(became.length > 1000, `only ${became.length} vectors became valid: the case tests little`);
    const wrong = [];
    for (const v of became) {
      const dir = mkdtempSync(join(tmpdir(), 'base-interim-'));
      try {
        for (const [p, b] of Object.entries(v.files)) {
          mkdirSync(dirname(join(dir, p)), { recursive: true });
          writeFileSync(join(dir, p), Buffer.from(b, 'base64'));
        }
        const generated = new Set([...Object.keys(v.pages ?? {}), ...v.facts.split('\n').filter((l) => l.startsWith('["file"') && l.includes('"view"')).map((l) => JSON.parse(l)[1])]);
        const st = loadState('disk', { standDir: dir });
        const config = loadConfig({ configPath: null, langFlag: null, standDir: dir, rootDir: st.rootDir });
        const args = readOperationCall(['change', '--pages']).arguments;
        const r = await OPERATION_CALLS.change(st, args, { catalog, config, standDir: dir, readStdin: () => Buffer.alloc(0), allowFetch: false });
        const other = r.result.files.map((f) => f.path).filter((p) => !generated.has(p));
        if (other.length > 0) wrong.push(`${v.id}: ${JSON.stringify(other)}`);
      } catch (err) {
        if (!err.code) wrong.push(`${v.id}: ${err.message}`);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
    assert.deepEqual(wrong.slice(0, 5), [], `change --pages shows a file it did not generate on ${wrong.length} vectors that became valid`);
  });

  await test('every server a case started has ended', () => {
    const left = [...servers].map((srv) => `${srv.pid}: ${srv.spawnargs.slice(2).join(' ')}`);
    assert.deepEqual(left, [], 'still running');
  });
} finally {
  rmSync(workRoot, { recursive: true, force: true });
}

finish();
