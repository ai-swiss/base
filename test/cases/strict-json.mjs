#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli","files"]},"title":{"en":"Strict JSON tests (`test/cases/strict-json.mjs`): every JSON text the program reads from outside the call goes through the one strict reader, which refuses a key twice, a nesting too deep, a lone surrogate and a text too large, at each place that reads one.","fr":"Tests du JSON strict (`test/cases/strict-json.mjs`): chaque texte JSON que le programme lit hors de l'appel passe par le seul lecteur strict, qui refuse une clé donnée deux fois, une imbrication trop profonde, un demi-codet isolé et un texte trop long, à chaque endroit qui en lit un."}}
// Part 1, I.4.1, JSON read: each place of src/ that reads a JSON text from outside the call, fed a text that JSON.parse
// reads and the strict reader does not. The text names a key twice with the value that holds last, so that JSON.parse
// reads it as the sound text and only the strict reader tells it apart; where the text holds no object, a lone
// surrogate does the same. Each case fails on the code that read the text with JSON.parse.

import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PassThrough } from 'node:stream';

import { createSuite, giveAgreement, REPO_ROOT, useHermeticGit } from '../lib/harness.mjs';
import { writeTree } from '../lib/from-1.mjs';
import * as agreements from '../../src/core/agreements.mjs';
import * as auditInspect from '../../src/core/audit-inspect.mjs';
import * as consent from '../../src/core/consent.mjs';
import * as data from '../../src/core/data.mjs';
import * as facts from '../../src/core/facts.mjs';
import * as lock from '../../src/core/lock.mjs';
import * as messages from '../../src/core/messages.mjs';
import * as met from '../../src/core/met.mjs';
import * as plain from '../../src/core/plain.mjs';
import * as program from '../../src/core/m/program.mjs';
import * as runLog from '../../src/core/run-log.mjs';
import * as runStore from '../../src/core/run-store.mjs';
import * as safeJson from '../../src/core/safe-json.mjs';
import * as readers from '../../src/core/settings/readers.mjs';
import * as subprocess from '../../src/core/subprocess.mjs';
import * as wrote from '../../src/core/wrote.mjs';
import * as convert from '../../src/from-1/convert.mjs';
import * as folder from '../../src/from-1/folder.mjs';
import * as header from '../../src/from-1/header.mjs';
import * as sentences from '../../src/from-1/sentences.mjs';
import * as change from '../../src/ops/apply/change.mjs';
import * as connect from '../../src/ops/connect.mjs';
import * as settingsDraft from '../../src/ops/settings-draft.mjs';
import * as drafts from '../../src/server/drafts.mjs';
import * as extCall from '../../src/server/ext-call.mjs';
import * as httpHelpers from '../../src/server/http-helpers.mjs';
import * as stdio from '../../src/server/stdio.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'STRICT JSON', source: new URL(import.meta.url), declares: /^await test\(/gm });

const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-strict-json-')));
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const FROM_1 = JSON.parse(readFileSync(join(REPO_ROOT, 'test', 'fixtures', 'folders-1.5.3.json'), 'utf8'));
const LONE = '\\ud800';
// The bound Part 1 gives a JSON text, in UTF-8 bytes: a string literal of this many letters is one more than it.
const BOUND = 33554432;

/** The text with the first key of its first object named once more before it, with a value JSON.parse forgets: the last one holds. @param {string} json */
function twice(json) {
  const m = /\{\s*("(?:[^"\\]|\\.)*")\s*:/.exec(json);
  if (!m) throw new Error(`no first key in ${json}`);
  return json.replace(m[0], `{${m[1]}:"forgotten",${m[1]}:`);
}

/** A fresh folder below the work folder. @param {string} name */
const dirOf = (name) => mkdtempSync(join(work, `${name}-`));

await test('S5: the strict reader refuses a key twice, a nesting deeper than 64 levels, a lone surrogate and a text past 32 MiB, and gives objects with no prototype', () => {
  const read = safeJson.parseStrictJson;
  assert.throws(() => read('{"a":1,"a":1}'), SyntaxError);
  assert.throws(() => read('{"a":1,"\\u0061":1}'), SyntaxError, 'two keys that decode to one were taken for two');
  assert.deepEqual(JSON.stringify(read(`${'['.repeat(64)}${']'.repeat(64)}`)), `${'['.repeat(64)}${']'.repeat(64)}`);
  assert.throws(() => read(`${'['.repeat(65)}${']'.repeat(65)}`), SyntaxError, 'an empty array 65 levels deep was read');
  assert.throws(() => read(`${'{"a":'.repeat(65)}{}${'}'.repeat(65)}`), SyntaxError, 'an empty object 66 levels deep was read');
  assert.throws(() => read(`["${LONE}"]`), SyntaxError, 'an escaped lone surrogate was read');
  assert.throws(() => read(`{"${LONE}":1}`), SyntaxError, 'a key that is a lone surrogate was read');
  assert.throws(() => read('["\uD800"]'), SyntaxError, 'a lone surrogate written as it is was read');
  assert.equal(read('["\\ud83d\\ude00"]')[0], '\u{1F600}');
  assert.equal(/** @type {string} */ (read(`"${'a'.repeat(BOUND - 2)}"`)).length, BOUND - 2, 'a text of 32 MiB was not read');
  assert.throws(() => read(`"${'a'.repeat(BOUND - 1)}"`), SyntaxError, 'a text past 32 MiB was read');
  const v = /** @type {any} */ (read('{"__proto__":{"x":1},"b":[{"c":null}]}'));
  assert.equal(Object.getPrototypeOf(v), null);
  assert.equal(Object.getPrototypeOf(v.b[0]), null);
  assert.deepEqual(Object.keys(v), ['__proto__', 'b']);
  assert.equal(/** @type {any} */ ({}).x, undefined);
});

await test('S5: a manifest of the plain binding with a key twice, on its first line or on a row, is malformed', () => {
  const files = new Map([['a.md', { sha: 'a'.repeat(64), size: 1 }]]);
  const [head, row] = plain.serializeManifest({ files, witness: `v3:${'1'.repeat(64)}`, previous: null, date: '2026-12-01T00:00:00.000Z' }).toString('utf8').split('\n');
  assert.equal(plain.parseManifest(Buffer.from(`${head}\n${row}\n`)).corrupt, undefined);
  assert.equal(plain.parseManifest(Buffer.from(`${twice(head)}\n${row}\n`)).corrupt, 'manifest malformed');
  assert.equal(plain.parseManifest(Buffer.from(`${head}\n${twice(row)}\n`)).corrupt, 'manifest malformed');
});

await test('S5: a line of guide.edits with a lone surrogate is no JSON', () => {
  assert.equal(data.parseGuideEdits('["write","file","a.md","x"]\n').size, 1);
  assert.throws(() => data.parseGuideEdits(`["write","file","a.md","${LONE}"]\n`), /guide\.edits line 1: invalid JSON/);
});

await test('S5: an intent file, a line of the undone store and the paths an intent carries are read only without a key twice', () => {
  assert.deepEqual(consent.parseIntent(Buffer.from('{"base":"none"}\n')), { base: 'none' });
  assert.equal(consent.parseIntent(Buffer.from(`${twice('{"base":"none"}')}\n`)), null);
  const entry = `{"date":"2026-12-01","path":"a.md","sha256":"${'a'.repeat(64)}","size":1,"why":"keep"}`;
  assert.notEqual(consent.undoneEntryOf(entry), null);
  assert.equal(consent.undoneEntryOf(twice(entry)), null);
  const steps = consent.makeSteps(plain.plainStore({ side: '.base' }));
  const leftOf = (/** @type {string} */ text) => {
    const L = /** @type {any} */ ({ rfFiles: ['w.1'], rf: { j: 0, left: new Map() } });
    steps.rfLeft(L, { read: () => Buffer.from(`${text}\n`) });
    return [...L.rf.left];
  };
  const intent = '{"left":[{"path":"a.md","old":"x"}],"base":"none"}';
  assert.deepEqual(leftOf(intent), [['a.md', 'x']]);
  assert.deepEqual(leftOf(twice(intent)), []);
});

await test('S5: the record of a run with a key twice refuses the finish of that run, R04 not read', async () => {
  const root = join(dirOf('record'), 'hut');
  cpSync(HUT, root, { recursive: true });
  giveAgreement(root);
  mkdirSync(join(root, '.base', 'run'), { recursive: true });
  writeFileSync(join(root, '.base', 'run', 'pending.json'), twice('{"tool":"reception/booking#tool-quote","paths":[],"held":[],"earlier":[],"objects":[],"agreed":null}'));
  await assert.rejects(wrote.finishRun(root, { timeLimits: { lock: 1, rename: 1 } }), (/** @type {any} */ e) => e.code === 'R04' && e.refusalCause === 'not read');
});

await test('S5: a run of the store and a line of its index with a key twice are no JSON: the run is not read, the index is read again from the runs', () => {
  const runs = dirOf('runs');
  const id = '20261201T000000Z_ABCDEFGH';
  mkdirSync(join(runs, 'runs', id), { recursive: true });
  const run = `{"run_id":"${id}","started_at":"2026-12-01T00:00:00Z","summary":{}}`;
  writeFileSync(join(runs, 'runs', id, 'run.json'), run);
  const indexLine = `{"run_id":"${id}","marker":1}`;
  writeFileSync(join(runs, 'index.jsonl'), `${twice(indexLine)}\n`);
  const listed = /** @type {any} */ (runStore.opRuns(runs, {}));
  assert.equal(listed.runs[0].marker, undefined, 'a line of the index with a key twice was read');
  writeFileSync(join(runs, 'runs', id, 'run.json'), twice(run));
  assert.throws(() => runStore.opRuns(runs, { run_id: id }), (/** @type {any} */ e) => e.code === 'R04' && e.argument === id);
  assert.throws(() => runStore.opRuns(runs, {}), (/** @type {any} */ e) => e.code === 'R04' && e.argument === id);
});

await test('S5: a line of an audit record with a key twice is a fragment', () => {
  const line = '{"previous":null,"event":"started"}';
  assert.ok('record' in auditInspect.readAuditRecord(`${line}\n`)[0]);
  assert.ok('fragment' in auditInspect.readAuditRecord(`${twice(line)}\n`)[0]);
});

await test('S5: a line of the user record with a key twice says nothing of its root', () => {
  const file = join(dirOf('met'), 'met.jsonl');
  const root = resolve('/r');
  const line = JSON.stringify({ root, date: '2026-12-01T00:00:00Z' });
  writeFileSync(file, `${line}\n`);
  assert.notEqual(met.metLineOf(root, { file }), null);
  writeFileSync(file, `${twice(line)}\n`);
  assert.equal(met.metLineOf(root, { file }), null);
});

await test('S5: a lock with a key twice is shown as written, waited on as held elsewhere, and never taken for this call', async () => {
  const dir = dirOf('lock');
  const own = join(dir, 'own.lock');
  const held = await lock.takeLock(own, { timeLimit: 0, onWait: null });
  const text = readFileSync(own, 'utf8').trim();
  // Shown: a lock text with a key twice is no JSON, so it is shown as it is written, never rewritten.
  const shown = join(dir, 'shown.lock');
  writeFileSync(shown, `${twice('{"process":1,"host":"h"}')}\n`);
  assert.equal(/** @type {any} */ (lock.busyRefusal(shown)).argument, `${shown} ${twice('{"process":1,"host":"h"}')}`);
  // Waited on: the origin of this machine in a text with a key twice proves no holder on this machine.
  const lines = /** @type {string[]} */ ([]);
  const other = join(dir, 'other.lock');
  writeFileSync(other, `${twice(text)}\n`);
  await assert.rejects(lock.takeLock(other, { timeLimit: 0, onWait: (/** @type {string} */ l) => { lines.push(l); } }));
  assert.match(lines.join(''), /held elsewhere/);
  // Given back: a token in a text with a key twice is no token of this call, and the lock stays.
  writeFileSync(own, `${twice(text)}\n`);
  lock.releaseLock(held);
  assert.equal(existsSync(own), true, 'a lock whose text names a key twice was taken for the one this call made');
});

await test('S5: a facts text with a lone surrogate or a line past 32 MiB is no facts text', () => {
  const text = program.readState(new Map([['AGENTS.md', Buffer.from('# Root\n\nBASE: 1.1.0\n')]])).facts;
  const finding = '"AGENTS.md:3",""]';
  assert.ok(text.includes(finding), text);
  assert.notEqual(facts.validateFactsText(text), null);
  assert.equal(facts.validateFactsText(text.replace(finding, `"AGENTS.md:3","${LONE}"]`)), null);
  assert.equal(facts.validateFactsText(text.replace(finding, `"AGENTS.md:3","${'a'.repeat(BOUND)}"]`)), null, 'a line past 32 MiB was read');
});

await test('S5: a line of the attest relay log with a key twice approves nothing', () => {
  const root = join(dirOf('relay'), 'hut');
  cpSync(HUT, root, { recursive: true });
  giveAgreement(root);
  const witness = /** @type {any} */ (agreements.listAgreements(root)).agreements[0].witness;
  const log = join(root, '..', 'relay.jsonl');
  const line = `{"verified":true,"witness":"${witness}","subject":"p"}`;
  writeFileSync(log, `${line}\n`);
  assert.match(JSON.stringify(agreements.listAgreements(root, { relayLog: log })), /signed-approval/);
  writeFileSync(log, `${twice(line)}\n`);
  assert.doesNotMatch(JSON.stringify(agreements.listAgreements(root, { relayLog: log })), /signed-approval/);
});

/** A command that prints `text` and ends. @param {string} text */
const printing = (text) => [process.execPath, '-e', `process.stdout.write(${JSON.stringify(text)})`];

await test('S5: the answer of a module with a key twice is R08 answer not JSON', async () => {
  const cwd = dirOf('module');
  const answer = '{"findings":[]}';
  assert.deepEqual(JSON.stringify(await subprocess.invokeModule('finding', printing(answer), {}, { cwd, timeoutMs: 20000 })), answer);
  await assert.rejects(subprocess.invokeModule('finding', printing(twice(answer)), {}, { cwd, timeoutMs: 20000 }), (/** @type {any} */ e) => e.code === 'R08' && e.refusalCause === 'answer not JSON');
});

await test('S5: a line of the run log with a key twice is no record: the log reads it as a fragment, as any line that is no JSON (4.7)', () => {
  const dir = dirOf('run-log');
  const line = '{"previous":null,"event":"allow","root":"/r","subject":"s"}';
  const key = runLog.allowKey('/r', 's');
  writeFileSync(join(dir, 'run-log.jsonl'), `${line}\n`);
  const sound = runLog.allowRecords(dir);
  assert.equal(sound.state, 'read');
  assert.ok(sound.lastBySubject.has(key));
  writeFileSync(join(dir, 'run-log.jsonl'), `${twice(line)}\n`);
  const read = runLog.allowRecords(dir);
  assert.equal(read.state, 'read');
  assert.equal(read.lastBySubject.has(key), false, 'a line with a key twice was read as an allow record');
  const inspected = runLog.inspectRunLog(dir);
  assert.equal(inspected.records, 0);
  assert.equal(inspected.hasFragment, true);
});

await test('S5: a harness settings file with a key twice, a lone surrogate or a nesting deeper than 64 levels is not read, in JSON and in JSONC', () => {
  for (const reader of [readers.readJson, readers.readJsonc]) {
    assert.notEqual(reader(Buffer.from('{"permissions":{"allow":[]}}')), null);
    assert.equal(reader(Buffer.from(twice('{"permissions":{"allow":[]}}'))), null);
    assert.equal(reader(Buffer.from(`{"permissions":{"allow":["${LONE}"]}}`)), null);
    assert.equal(reader(Buffer.from(`{"a":${'['.repeat(64)}${']'.repeat(64)}}`)), null);
  }
});

await test('S5: a message with a key twice that the server cannot answer gets an error with no id, the id being no JSON either', async () => {
  const [input, output] = [new PassThrough(), new PassThrough()];
  let out = '';
  output.on('data', (c) => { out += c; });
  const served = stdio.serveJsonRpcLines(input, output, async () => { throw new Error('a defect'); }, { log: () => true });
  input.end('{"jsonrpc":"2.0","id":1,"id":2,"method":"ping"}\n');
  await served;
  assert.deepEqual(JSON.parse(out), { jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' } });
});

await test('S5: the answer of a backend with a key twice is 502 R08 not JSON, and a body with a key twice is no call of /ext-call', async () => {
  const rootDir = dirOf('ext');
  const answer = '{"ok":true}';
  const call = (/** @type {string} */ printed) => httpHelpers.answerExtCall({
    bodyStr: '{"extension":"e","payload":{}}',
    extMap: new Map([['e', { ext: { backend: { cmd: printing(printed), time_limit: 20 } } }]]),
    opts: { allowRun: true, audit: null, rootDir, config: { module_time_limit: 20 } },
    subject: null,
    endEmpty: (/** @type {number} */ status) => ({ status }),
    endJson: (/** @type {number} */ status, /** @type {any} */ body) => ({ status, body: JSON.stringify(body) }),
  });
  assert.deepEqual(await call(answer), { status: 200, body: answer });
  assert.deepEqual(await call(twice(answer)), { status: 502, body: '{"code":"R08","reason":"not JSON"}' });
  assert.notEqual(extCall.extCallOf('{"extension":"e","payload":{}}'), null);
  assert.equal(extCall.extCallOf(twice('{"extension":"e","payload":{}}')), null);
});

await test('S5: a draft body with a key twice is 400 R01 form, and a draft file with a key twice is not served', async () => {
  const rootDir = dirOf('drafts');
  const opts = { rootDir, folders: null, allowWrite: true, audit: null };
  const call = (/** @type {string} */ method, /** @type {string} */ bodyStr) => drafts.answerDraftCall({ method, bodyStr, folderHeader: null, opts, subject: null });
  const body = `{"action":"save","file":"a.md","address":"a.md","text":"x","base":"sha256:${'0'.repeat(64)}"}`;
  assert.deepEqual(await call('POST', twice(body)), { status: 400, body: { code: 'R01', reason: 'form' } });
  const saved = /** @type {any} */ (await call('POST', body));
  assert.equal(saved.status, 200);
  const listed = async () => /** @type {any} */ (await call('GET', '')).body.drafts.length;
  assert.equal(await listed(), 1);
  const file = join(rootDir, saved.body.path);
  writeFileSync(file, twice(readFileSync(file, 'utf8')));
  assert.equal(await listed(), 0, 'a draft file with a key twice was served');
});

await test('S5: a value of the register of drafted settings with a key twice is a defect of the register, never drafted', () => {
  const row = { harness: 'h', capability: 'c', level: 'l', file: '.h/settings.json', key: 'k', form: 'set', expressed: 'yes', source: 'https://example.org', verified: '2026-12-01' };
  const drafted = (/** @type {string} */ value) => settingsDraft.draftFiles([/** @type {any} */ ({ ...row, value })], () => null);
  assert.match(String(/** @type {any} */ (drafted('{"a":1}')[0]).bytes), /"a": 1/);
  assert.throws(() => drafted(twice('{"a":1}')), SyntaxError);
});

/** Run `fn` while spawnSync of node:child_process answers `stdout` and nothing else. @param {string} stdout @param {() => Promise<any>} fn */
async function withServerAnswer(stdout, fn) {
  const real = childProcess.spawnSync;
  /** @type {any} */ (childProcess).spawnSync = () => ({ status: 0, stdout, stderr: '', error: undefined });
  syncBuiltinESMExports();
  try {
    return await fn();
  } finally {
    /** @type {any} */ (childProcess).spawnSync = real;
    syncBuiltinESMExports();
  }
}

await test('S5: connect reads the answer of the server with a key twice as no answer, and a host file of servers with a key twice is R07 not JSON', async () => {
  const root = join(dirOf('connect'), 'hut');
  cpSync(HUT, root, { recursive: true });
  const ctx = { catalog: messages.createMessageCatalog('en') };
  const answer = '{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2025-11-25","serverInfo":{"name":"base"}}}';
  const shake = async (/** @type {string} */ text) => (await withServerAnswer(`${text}\n`, () => connect.opConnect({ rootDir: root }, { harness: 'claude-desktop' }, ctx))).result.handshake.ok;
  assert.equal(await shake(answer), true);
  assert.equal(await shake(twice(answer)), false, 'an answer with a key twice was taken for the answer of the server');
  writeFileSync(join(root, '.mcp.json'), twice('{"mcpServers":{}}'));
  await assert.rejects(connect.opConnect({ rootDir: root }, { harness: 'claude-code' }, ctx), (/** @type {any} */ e) => e.code === 'R07' && e.refusalCause === 'not JSON' && e.argument === '.mcp.json');
});

await test('S5: a line of a change with a lone surrogate is not a change', () => {
  assert.equal(change.parseChangeText('["replace","a.md","x","y"]\n').length, 1);
  assert.throws(() => change.parseChangeText(`["replace","a.md","x","${LONE}"]\n`), (/** @type {any} */ e) => e.code === 'R05' && e.refusalCause === 'not a change');
});

await test('S5: the converter reads base.config.json, the route tests and base.workspace.json only without a key twice, and a quoted header value only as one string', () => {
  for (const name of ['base.config.json', '.ai/routing/route-tests.json']) {
    const src = writeTree(join(dirOf('from-1'), 'starter'), { ...FROM_1.folders['starter-perso'], [name]: twice(FROM_1.folders['starter-perso'][name]) });
    assert.throws(() => convert.convertFrom1(src, join(src, '..', 'out')), (/** @type {any} */ e) => e.code === 'R04' && e.argument === name, name);
  }
  const old = writeTree(join(dirOf('workspace'), 'old'), { 'base.workspace.json': twice('{"roots":[{"path":"a"}]}') });
  assert.throws(() => folder.checkFolders(old, join(old, '..', 'out')), (/** @type {any} */ e) => e.code === 'R01' && e.hintFor({ lang: 'en' }) === sentences.render('en', sentences.said('hint workspace')));
  assert.equal(header.parseYamlHeader('---\nname: "a\\u0062"\n---\n').data.name, 'ab');
  assert.equal(header.parseYamlHeader(`---\nname: "${LONE}"\n---\n`).data.name, LONE, 'a lone surrogate was read into a header value');
});

rmSync(work, { recursive: true, force: true });
finish();
