#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["structured-capability-effects","executable-script-tools"]},"title":{"en":"The provenance of an allowance (`test/cases/allow-provenance.mjs`): each line `base allow` writes or drops first appends its record to the local execution log, `base allow --list` reads it back as `given`, and under `allow_at_terminal` a line is written only after the code is typed at the terminal.","fr":"La provenance d'une autorisation (`test/cases/allow-provenance.mjs`): chaque ligne que `base allow` écrit ou retire ajoute d'abord son enregistrement au journal local d'exécution, `base allow --list` le relit comme `given`, et sous `allow_at_terminal` une ligne n'est écrite qu'après le code tapé au terminal."}}
// The provenance of a durable allowance (program 2.17): each line `allow` writes or drops first appends its record to
// the local run log, `allow --list` reads that record back as `given`, and under `allow_at_terminal` a line is written
// only after the terminal exchange. Every call of the command line here runs with no controlling terminal and no mark
// of a harness unless the case gives one, so what the record says is the case's.

import assert from 'node:assert/strict';
import fs, { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { agreeFolder, createSuite, DIR_CHMOD_NOT_ENFORCED, dirModeBlocksWrites, runBase, useHermeticGit } from '../lib/harness.mjs';
import { sha256Hex } from '../../src/core/hash.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { eraseRunLog } from '../../src/core/run-log.mjs';
import { loadState } from '../../src/core/sources.mjs';
import { opAllow } from '../../src/ops/allow.mjs';

useHermeticGit();
const { test, skip, finish } = createSuite({ summary: 'ALLOW PROVENANCE', source: new URL(import.meta.url), declares: /^await test\(/gm, allowedSkips: [DIR_CHMOD_NOT_ENFORCED] });

const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-r3-')));
const TOOL = 'kit#tool-act';
// The members of a record, in the order of program 2.17.
const MEMBERS = ['time', 'event', 'act', 'root', 'subject', 'digest', 'line', 'file', 'harness', 'terminal', 'exchange', 'version', 'previous'];
let n = 0;

/** A folder with one tool of level local, agreed; its configuration folder and allowance file, outside it. */
function setup() {
  const at = join(work, `c${n++}`);
  const root = join(at, 'kit-folder');
  mkdirSync(join(root, 'kit'), { recursive: true });
  writeFileSync(join(root, 'AGENTS.md'), '# Kit\nBASE: 2.0.\n');
  writeFileSync(join(root, 'kit', 'SKILL.md'), '---\nname: kit\ndescription: "Tool."\n---\n# kit\n\n## Tool: act\nScript: act.mjs\nEffect: notes.write (local): writes a note\nInput: val, text\n');
  writeFileSync(join(root, 'kit', 'act.mjs'), 'process.stdout.write("acted\\n");\n');
  agreeFolder(root);
  return { root, xdg: join(at, 'xdg'), file: join(at, 'allowances.jsonl') };
}

/**
 * `base` on the folder with the configuration folder of the case, no terminal and no mark of a harness.
 * @param {{ root: string, xdg: string, file: string }} c @param {string[]} args @param {Record<string, string>} [env]
 */
function base(c, args, env = {}) {
  const r = runBase(['--json', '-C', c.root, ...args, '--allowances', c.file], { env: { XDG_CONFIG_HOME: c.xdg, APPDATA: c.xdg, CLAUDECODE: '', GEMINI_CLI: '', ...env }, noTerminal: true });
  return JSON.parse(r.stdout);
}
/** The digest the print shows, then the call with it. @param {any} c @param {string[]} [config] @param {Record<string, string>} [env] */
function allow(c, config = [], env = {}) {
  const digest = base(c, [...config, 'allow', TOOL]).result.digest;
  return { digest, env: base(c, [...config, 'allow', TOOL, '--expect', digest], env) };
}
/** The records of the run log of a case. @param {{ xdg: string }} c */
function records(c) {
  try {
    return readFileSync(join(c.xdg, 'base', 'run-log.jsonl'), 'utf8').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l));
  } catch {
    return [];
  }
}
const allowRecords = (/** @type {any} */ c) => records(c).filter((r) => r.event === 'allow');
/** The bytes of the allowance file, or null. @param {{ file: string }} c */
function fileOf(c) {
  try {
    return readFileSync(c.file, 'utf8');
  } catch {
    return null;
  }
}
const lineDigest = (/** @type {string} */ line) => `sha256:${sha256Hex(Buffer.from(line, 'utf8'))}`;
const givenOf = (/** @type {any} */ c) => base(c, ['allow', '--list']).result;

await test('allow --expect appends one allow line to the run log before the allowance file is written', () => {
  const c = setup();
  const { digest, env } = allow(c);
  assert.equal(env.exit, 0, JSON.stringify(env.refusal));
  const [rec, ...more] = allowRecords(c);
  assert.equal(more.length, 0, 'more than one record for one line');
  assert.deepEqual(Object.keys(rec), MEMBERS);
  const line = /** @type {string} */ (fileOf(c)).trimEnd();
  assert.deepEqual([rec.act, rec.root, rec.subject, rec.digest, rec.line, rec.file, rec.harness, rec.terminal, rec.exchange], ['write', realpathSync.native(c.root), TOOL, digest, lineDigest(line), c.file, null, false, 'none']);
  assert.equal(allow(c, [], { CLAUDECODE: '1' }).env.exit, 0);
  assert.equal(allowRecords(c)[1].harness, 'claude', 'the mark of a harness is not recorded');
  // The record comes first: an allowance file the system does not let the program write leaves the record and no line.
  const d = setup();
  const folder = join(d.file, '..', 'locked');
  mkdirSync(folder);
  const locked = { ...d, file: join(folder, 'allowances.jsonl') };
  chmodSync(folder, 0o500);
  if (!dirModeBlocksWrites(folder)) {
    chmodSync(folder, 0o700);
    skip(DIR_CHMOD_NOT_ENFORCED);
  }
  try {
    const refused = allow(locked).env;
    assert.deepEqual([refused.refusal?.code, refused.refusal?.cause, refused.refusal?.argument], ['R04', 'not read', locked.file]);
    assert.deepEqual(allowRecords(locked).map((r) => r.act), ['write', 'failed'], 'no record before the allowance file was written, or none of its failure after');
    assert.equal(fileOf(locked), null);
    assert.equal(givenOf(locked).lines.length, 0, 'a record whose line the file lacks is listed');
  } finally {
    chmodSync(folder, 0o700);
  }
});

await test('allow --drop appends its line; a drop that names nothing appends none', () => {
  const c = setup();
  allow(c);
  const dropped = base(c, ['allow', '--drop', TOOL]);
  assert.equal(dropped.exit, 0, JSON.stringify(dropped.refusal));
  const rec = allowRecords(c)[1];
  assert.deepEqual([rec.act, rec.subject, rec.digest, rec.line, rec.exchange], ['drop', TOOL, null, null, 'none']);
  assert.equal(fileOf(c), '');
  const nothing = base(c, ['allow', '--drop', 'kit#tool-gone']);
  assert.deepEqual([nothing.refusal?.code, nothing.refusal?.cause], ['R02', 'names nothing']);
  assert.equal(allowRecords(c).length, 2, 'a drop that names nothing appended a record');
});

await test('a run log that cannot be appended refuses allow --expect R04 and leaves the allowance file as it was', () => {
  const c = setup();
  // A file that holds no line of the tool, which a write would change.
  allow(c);
  base(c, ['allow', '--drop', TOOL]);
  const before = fileOf(c);
  // A file where the configuration folder of the user stands: the log cannot be made there.
  writeFileSync(join(c.xdg, '..', 'xdg-file'), 'no folder\n');
  const blocked = { ...c, xdg: join(c.xdg, '..', 'xdg-file') };
  const refused = allow(blocked).env;
  assert.deepEqual([refused.refusal?.code, refused.refusal?.cause, refused.refusal?.argument], ['R04', 'not read', join(blocked.xdg, 'base', 'run-log.jsonl')]);
  assert.equal(typeof refused.result?.hint, 'string', 'the refusal gives no hint');
  assert.equal(fileOf(c), before, 'the allowance file changed under a log that cannot be appended');
});

await test('allow --list: a recorded line gives its record; one written or changed by hand, or written again after its drop, reads no record; so does every line after the log is erased', async () => {
  const c = setup();
  allow(c);
  const first = givenOf(c);
  assert.deepEqual(first.log, { file: join(c.xdg, 'base', 'run-log.jsonl'), state: 'read' });
  assert.deepEqual(Object.keys(first.lines[0].given), ['time', 'harness', 'terminal', 'exchange']);
  assert.deepEqual([first.lines[0].given.harness, first.lines[0].given.terminal, first.lines[0].given.exchange], [null, false, 'none']);
  const line = /** @type {string} */ (fileOf(c));
  const root = realpathSync.native(c.root);
  // A line written by hand, and the line of the tool changed by hand.
  writeFileSync(c.file, `${line}${JSON.stringify(['allow', root, 'notes.write (local)', '2026-01-01', []])}\n`);
  assert.deepEqual(givenOf(c).lines.map((/** @type {any} */ l) => [l.subject, l.given === null]), [[TOOL, false], ['notes.write (local)', true]]);
  writeFileSync(c.file, line.replace(/"\d{4}-\d{2}-\d{2}"/, '"2026-01-02"'));
  assert.equal(givenOf(c).lines[0].given, null, 'a line changed by hand gives the record of another');
  // Written again by hand, with the bytes of its record, after its drop: the last record is the drop.
  writeFileSync(c.file, line);
  base(c, ['allow', '--drop', TOOL]);
  writeFileSync(c.file, line);
  assert.equal(givenOf(c).lines[0].given, null, 'a line written again after its drop gives the record of the first');
  const text = runBase(['-C', c.root, 'allow', '--list', '--allowances', c.file], { env: { XDG_CONFIG_HOME: c.xdg, APPDATA: c.xdg }, noTerminal: true }).stdout;
  assert.ok(text.includes('no record') && /^log: .+ {2}read$/m.test(text), text);
  // Every line after the log is erased, and a log whose chain is broken or that cannot be read.
  base(c, ['allow', '--drop', TOOL]);
  allow(c);
  assert.notEqual(givenOf(c).lines[0].given, null);
  const log = join(c.xdg, 'base', 'run-log.jsonl');
  const kept = readFileSync(log, 'utf8');
  writeFileSync(log, kept.replace('"exchange":"none"', '"exchange":"code"'));
  assert.deepEqual([givenOf(c).log.state, givenOf(c).lines[0].given], ['chain broken', null]);
  writeFileSync(log, kept);
  await eraseRunLog(join(c.xdg, 'base'));
  assert.deepEqual([givenOf(c).log.state, givenOf(c).lines[0].given], ['read', null]);
  const absent = { ...c, xdg: join(c.xdg, '..', 'xdg-none') };
  assert.deepEqual([givenOf(absent).log.state, givenOf(absent).lines[0].given], ['absent', null]);
});

/** A terminal that answers `answer(code)` to the exchange, and what was written to it. @param {(code: string) => string} answer */
function fakeTerminal(answer) {
  /** @type {string[]} */
  const written = [];
  const io = {
    written,
    openSync: () => 40 + written.length,
    isatty: () => true,
    closeSync: () => {},
    writeSync: (/** @type {number} */ _fd, /** @type {string} */ text) => written.push(text),
    createReadStream: () => {
      const stream = Object.assign(new EventEmitter(), { setEncoding: () => {}, destroy: () => {} });
      const code = /\b([A-Z0-9]{4})\b(?![\s\S]*\b[A-Z0-9]{4}\b)/.exec(written.join(''))?.[1] ?? '';
      setImmediate(() => stream.emit('data', `${answer(code)}\n`));
      return stream;
    },
  };
  return io;
}

await test('allow_at_terminal: no terminal is R06 attest needs a person, nothing written, no record; the code typed writes the line with exchange code; another line is R06 not attested', async () => {
  const c = setup();
  const config = join(c.xdg, '..', 'config.json');
  writeFileSync(config, '{"allow_at_terminal": true}\n');
  const asked = allow(c, ['--config', config]).env;
  assert.deepEqual([asked.refusal?.code, asked.refusal?.cause, asked.refusal?.argument], ['R06', 'attest needs a person', TOOL]);
  assert.equal(typeof asked.result?.hint, 'string');
  assert.deepEqual([fileOf(c), allowRecords(c).length], [null, 0], 'a refusal at the terminal wrote a line or a record');
  // The exchange itself, played in this process with a terminal of the case.
  const { config: cfg, catalog } = loadConfig({ configPath: config, langFlag: null, standDir: c.root, rootDir: c.root });
  assert.equal(cfg.allow_at_terminal, true);
  const state = () => loadState('disk', /** @type {any} */ ({ standDir: c.root, foundRoot: c.root }));
  const digest = base(c, ['allow', TOOL]).result.digest;
  const io = (/** @type {any} */ terminal) => ({ catalog, config: cfg, configDir: join(c.xdg, 'base'), env: {}, terminal });
  const wrong = fakeTerminal(() => 'ZZZZ');
  await assert.rejects(opAllow(state(), { subject: TOOL, expect: digest, allowances: c.file }, io(wrong)), (/** @type {any} */ err) => err.code === 'R06' && err.refusalCause === 'not attested');
  assert.deepEqual([fileOf(c), allowRecords(c).length], [null, 0], 'a wrong code wrote a line or a record');
  const typed = fakeTerminal((code) => code);
  const out = /** @type {any} */ (await opAllow(state(), { subject: TOOL, expect: digest, allowances: c.file }, io(typed)));
  assert.equal(out.result.written, TOOL);
  assert.ok(typed.written.join('').includes(digest), 'the terminal was not shown the digest the line is bound to');
  const rec = allowRecords(c)[0];
  assert.deepEqual([rec.act, rec.terminal, rec.exchange, rec.line], ['write', true, 'code', lineDigest(/** @type {string} */ (fileOf(c)).trimEnd())]);
  assert.equal(givenOf(c).lines[0].given.exchange, 'code');
});

/** The `sha256:` digest of the line of a record, as `previous` and `record` name it. @param {any} rec */
const recordDigest = (rec) => lineDigest(JSON.stringify(rec));

await test('a write or a drop the allowance file refuses after its record appends a record failed naming it, and --list still gives the line in the file the record of its write', async () => {
  // A drop refused R04: the folder of the allowance file cannot be written.
  const c = setup();
  const folder = join(c.file, '..', 'locked');
  mkdirSync(folder);
  const locked = { ...c, file: join(folder, 'allowances.jsonl') };
  assert.equal(allow(locked).env.exit, 0);
  const line = fileOf(locked);
  const written = allowRecords(locked)[0];
  chmodSync(folder, 0o500);
  if (!dirModeBlocksWrites(folder)) {
    chmodSync(folder, 0o700);
    skip(DIR_CHMOD_NOT_ENFORCED);
  }
  try {
    const refused = base(locked, ['allow', '--drop', TOOL]);
    assert.deepEqual([refused.refusal?.code, refused.refusal?.cause], ['R04', 'not read']);
  } finally {
    chmodSync(folder, 0o700);
  }
  assert.equal(fileOf(locked), line, 'the refused drop changed the allowance file');
  const [, drop, failed] = allowRecords(locked);
  assert.deepEqual([drop.act, failed.act, failed.subject, failed.record], ['drop', 'failed', TOOL, recordDigest(drop)]);
  assert.equal(givenOf(locked).lines[0].given?.time, written.time, 'the line still in the file reads no record, or the record of another');
  // A renewal refused R05 after its record: the file changed during the terminal exchange, after it was read.
  const config = join(c.xdg, '..', 'config.json');
  writeFileSync(config, '{"allow_at_terminal": true}\n');
  const { config: cfg, catalog } = loadConfig({ configPath: config, langFlag: null, standDir: c.root, rootDir: c.root });
  const state = loadState('disk', /** @type {any} */ ({ standDir: c.root, foundRoot: c.root }));
  const digest = base(locked, ['allow', TOOL]).result.digest;
  const hand = JSON.stringify(['allow', realpathSync.native(c.root), 'notes.write (local)', '2026-01-01', []]);
  const moving = fakeTerminal((code) => {
    writeFileSync(locked.file, `${line}${hand}\n`);
    return code;
  });
  const io = { catalog, config: cfg, configDir: join(c.xdg, 'base'), env: {}, terminal: moving };
  await assert.rejects(opAllow(state, { subject: TOOL, expect: digest, allowances: locked.file }, io), (/** @type {any} */ err) => err.code === 'R05' && err.refusalCause === 'changed since shown');
  const [renewal, undone] = allowRecords(locked).slice(-2);
  assert.deepEqual([renewal.act, renewal.exchange, undone.act, undone.record], ['write', 'code', 'failed', recordDigest(renewal)]);
  const given = givenOf(locked).lines.find((/** @type {any} */ l) => l.subject === TOOL).given;
  assert.deepEqual([given?.time, given?.exchange], [written.time, 'none'], 'the line in the file reads the record of the renewal that was not written');
});

/**
 * Run `fn` while the folder `folder` cannot be synced: its open fails (`how` 'open'), or the sync of the descriptor
 * opened on it does (`how` 'sync'), both with EIO, through the live bindings of `node:fs`.
 * @param {string} folder @param {'open' | 'sync'} how @param {() => Promise<any>} fn
 */
async function withFolderUnsynced(folder, how, fn) {
  const { openSync, fsyncSync } = /** @type {any} */ (fs);
  const eio = () => Object.assign(new Error(`EIO: i/o error, ${how} '${folder}'`), { code: 'EIO' });
  const opened = new Set();
  /** @type {any} */ (fs).openSync = (/** @type {any} */ path, /** @type {any[]} */ ...rest) => {
    if (path === folder && how === 'open') throw eio();
    const fd = openSync(path, ...rest);
    if (path === folder) opened.add(fd);
    return fd;
  };
  /** @type {any} */ (fs).fsyncSync = (/** @type {number} */ fd) => {
    if (opened.has(fd)) throw eio();
    return fsyncSync(fd);
  };
  syncBuiltinESMExports();
  try {
    return await fn();
  } finally {
    /** @type {any} */ (fs).openSync = openSync;
    /** @type {any} */ (fs).fsyncSync = fsyncSync;
    syncBuiltinESMExports();
  }
}

await test('a write the allowance file holds once renamed in place, whose folder then cannot be opened or synced, is no refusal: the answer says kept-state-not-verified sync and the record stays a write', async () => {
  // Windows flushes no folder (I.5.8 (iv)): the folder is never opened there, so the write says nothing of it.
  const said = process.platform === 'win32' ? [] : [['kept-state-not-verified', ['sync']]];
  for (const how of /** @type {const} */ (['open', 'sync'])) {
    const c = setup();
    const { catalog } = loadConfig({ configPath: null, langFlag: null, standDir: c.root, rootDir: c.root });
    const state = loadState('disk', /** @type {any} */ ({ standDir: c.root, foundRoot: c.root }));
    const io = { catalog, config: null, configDir: join(c.xdg, 'base'), env: {}, terminal: null };
    const digest = base(c, ['allow', TOOL]).result.digest;
    const folder = join(c.file, '..');
    const out = /** @type {any} */ (await withFolderUnsynced(folder, how, () => opAllow(state, { subject: TOOL, expect: digest, allowances: c.file }, io)));
    assert.equal(out.result.written, TOOL, `${how}: the write was refused`);
    assert.deepEqual(out.head.map((/** @type {any} */ h) => [h.id, h.arguments]), said, `${how}: the answer does not say that the durability of the write is not confirmed`);
    const line = /** @type {string} */ (fileOf(c)).trimEnd();
    assert.deepEqual(allowRecords(c).map((r) => [r.act, r.line]), [['write', lineDigest(line)]], `${how}: the log reads a write that did not happen, or a failure of one that did`);
    const dropped = /** @type {any} */ (await withFolderUnsynced(folder, how, () => opAllow(state, { subject: null, drop: TOOL, allowances: c.file }, io)));
    assert.equal(dropped.result.dropped, TOOL, `${how}: the drop was refused`);
    assert.deepEqual(dropped.head.map((/** @type {any} */ h) => [h.id, h.arguments]), said, `${how}: the drop does not say that its durability is not confirmed`);
    assert.deepEqual([fileOf(c), allowRecords(c).map((r) => r.act)], ['', ['write', 'drop']]);
  }
});

await test('allow_at_terminal leaves the print, --list, --drop and run as they are', () => {
  const c = setup();
  allow(c);
  const config = join(c.xdg, '..', 'config.json');
  writeFileSync(config, '{"allow_at_terminal": true}\n');
  const keyed = ['--config', config];
  assert.equal(base(c, [...keyed, 'allow', TOOL]).exit, 0, 'the print is refused under the key');
  assert.equal(base(c, [...keyed, 'allow', '--list']).result.lines.length, 1, '--list is refused under the key');
  const ran = base(c, [...keyed, 'run', TOOL, 'val=hi']);
  assert.equal(ran.exit, 0, `run is refused under the key: ${JSON.stringify(ran.refusal)}`);
  const dropped = base(c, [...keyed, 'allow', '--drop', TOOL]);
  assert.equal(dropped.exit, 0, JSON.stringify(dropped.refusal));
  assert.deepEqual([allowRecords(c)[1].act, allowRecords(c)[1].exchange], ['drop', 'none']);
});

finish();
