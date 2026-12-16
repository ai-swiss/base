#!/usr/bin/env node
// check: {"kind":"model","requires":"none","exhaustive":true,"axes":{"surface":["cli","mcp-stdio","mcp-http"],"mechanism":["structured-capability-effects","executable-script-tools"]},"title":{"en":"Fault sweep of the effects and their traces outside consent (`test/cases/record-fault-sweep.mjs`): `allow` and its record, `run` and the run log, the audit record of the server and of the command line, the drafts of the Studio and the backends of extensions, each stopped, torn or failed at every call of the file system it makes; the trace never hides an act made nor claims one not made, and a later read says a half state as one.","fr":"Balayage de pannes des effets et de leurs traces hors consentement (`test/cases/record-fault-sweep.mjs`): `allow` et son enregistrement, `run` et le journal des exécutions, le registre d'audit du serveur et de la ligne de commande, les brouillons de Studio et les programmes d'extension, chacun arrêté, coupé ou mis en échec à chaque appel du système de fichiers qu'il fait; la trace ne cache aucun acte fait et n'en dit aucun qui n'a pas eu lieu, et une lecture ultérieure dit un état à moitié fait comme tel."}}
// Each pair of an effect and its traces is played once to count the calls of the file system it makes in the folders
// of the case (fs-faults.mjs), then once more, on a fresh copy, for every fault point: a stop before each call, a
// failure of each, a write torn at each write, and, at each call that changes the disk, the call made then failed and
// the disk full from it on. After each, with the calls given back, the judge reads the effect and every trace with the
// program's own readers and holds:
//   - an act made is never hidden: each trace holds the complete line that opens it (the record of `allow`, `started`);
//   - no trace claims an act not made: no result line says done, no record of `allow` is read as given, unless the
//     act was made;
//   - an answer given (the process lived) says done only for an act made, and refuses an act made only where a trace
//     could not be written (R04 `not read` naming that trace, 502 for a draft or a backend);
//   - a process that lived closes what it opened where its one failure left it able to: no `started` line stays open
//     for an act not made, no lock is left but the one whose own call failed;
//   - every trace reads with its chain whole (a fragment of a stopped write is a fragment, never a break);
//   - a later call, once a person removed a lock the stop left (as its hint says), acts and is traced in full.

import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';

import { agreeFolder, createSuite, useHermeticGit } from '../lib/harness.mjs';
import { faultPoints, fsFaults } from '../lib/fs-faults.mjs';
import { captureStderr } from '../lib/in-process.mjs';
import { runMain } from '../../src/cli.mjs';
import { openAgreed } from '../../src/core/agreed.mjs';
import { inspectAuditFile, readAuditRecord } from '../../src/core/audit-inspect.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { sha256Hex } from '../../src/core/hash.mjs';
import { allowKey, allowRecords, inspectRunLog } from '../../src/core/run-log.mjs';
import { loadState } from '../../src/core/sources.mjs';
import { opAllow } from '../../src/ops/allow.mjs';
import { readServeAllowances } from '../../src/server/allowances.mjs';
import { openAudit } from '../../src/server/audit.mjs';
import { createMcpCore } from '../../src/server/core.mjs';
import { answerDraftCall } from '../../src/server/drafts.mjs';
import { answerExtCall } from '../../src/server/http-helpers.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'RECORD FAULT SWEEP', source: new URL(import.meta.url), declares: /^await test\(/gm });

delete process.env.BASE_CONFIG;
delete process.env.BASE_AUDIT;
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-s6-')));
process.env.XDG_CACHE_HOME = join(work, 'cache');
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

const TOOL = 'kit#tool-act';
const OTHER = 'kit#tool-other';
const AGENTS = '# Kit\nBASE: 2.0.\n';
// The tool writes the file its value names, outside the folder: the act the traces are of, made by a process the
// faults do not reach. It also rewrites `AGENTS.md`, which the return of the run gives back (I.6.5).
const ACT_SCRIPT = 'import { writeFileSync } from "node:fs";\nimport { join } from "node:path";\nwriteFileSync(join(process.env.BASE_ROOT, "AGENTS.md"), "# Kit, by the tool\\nBASE: 2.0.\\n");\nwriteFileSync(process.argv.at(-1), "acted\\n");\nprocess.stdout.write("acted\\n");\n';
const SKILL = '---\nname: kit\ndescription: "Tools."\n---\n# kit\n\n## Tool: act\nScript: act.mjs\nEffect: notes.write (local): writes a note\nInput: val, text\n\n## Tool: other\nScript: act.mjs\nEffect: notes.write (local): writes a note\nInput: val, text\n';
// The backend of an extension: it writes the file its payload names.
const BACKEND = 'import { readFileSync, writeFileSync } from "node:fs";\nconst { marker } = JSON.parse(readFileSync(0, "utf8"));\nwriteFileSync(marker, "acted\\n");\nprocess.stdout.write(JSON.stringify({ ok: true }) + "\\n");\n';

const kit = join(work, 'kit-folder');
mkdirSync(join(kit, 'kit'), { recursive: true });
writeFileSync(join(kit, 'AGENTS.md'), AGENTS);
writeFileSync(join(kit, 'kit', 'SKILL.md'), SKILL);
writeFileSync(join(kit, 'kit', 'act.mjs'), ACT_SCRIPT);
agreeFolder(kit);
const backend = join(work, 'backend.mjs');
writeFileSync(backend, BACKEND);
const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: kit, rootDir: kit });
// A lock left by the one failure of its own removal is waited for one second, not ten, by the call that meets it next.
const configFile = join(work, 'config.json');
writeFileSync(configFile, '{"lock_time_limit": 1}\n');
const quick = { ...config, lock_time_limit: 1 };

/**
 * The places of one copy of a case: the configuration folder of the user, the allowance file, the audit record, the
 * file the act writes, and the folder (the copy's own where the act writes in it).
 * @param {string} dir @param {boolean} ownFolder
 */
const placesOf = (dir, ownFolder) => ({
  dir, cfg: join(dir, 'xdg', 'base'), allowFile: join(dir, 'allowances.jsonl'), auditFile: join(dir, 'audit.jsonl'),
  marker: join(dir, 'acted.txt'), root: ownFolder ? join(dir, 'kit-folder') : kit,
});
/** @typedef {ReturnType<typeof placesOf>} Places */

const read = (/** @type {string} */ file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);
const lineDigest = (/** @type {string} */ line) => `sha256:${sha256Hex(Buffer.from(line, 'utf8'))}`;

/** `base` in this process, its JSON envelope. @param {string[]} args @param {Record<string, string>} env */
async function cli(args, env) {
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.assign(process.env, env);
  const write = process.stdout.write;
  let out = '';
  process.stdout.write = /** @type {any} */ ((/** @type {string | Uint8Array} */ chunk) => {
    out += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
    return true;
  });
  try {
    await captureStderr(() => runMain(['--json', '--config', configFile, ...args]));
    return out === '' ? null : JSON.parse(out);
  } finally {
    process.stdout.write = write;
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

/**
 * The answer of one act: whether it says done, its refusal or HTTP status, and its head lines.
 * @typedef {{ ok: boolean, refusal: { code: string, cause: string, argument: any } | null, status?: number, head?: any[] }} Answer
 */
/** @param {any} env @returns {Answer | null} */
const answerOf = (env) => (env === null ? null : { ok: env.exit === 0 && !env.refusal, refusal: env.refusal ?? null, head: env.head ?? [] });

/**
 * What one play of an act left: its answer (null where the process ended or the act threw), the call the fault hit,
 * whether the process ended, and the mode of the fault (null for the play with none).
 * @typedef {{ answer: Answer | null, error: any, hit: import('../lib/fs-faults.mjs').FsCall | null, ended: boolean, mode: string | null }} Played
 */

/** The lock files of a copy: those of the configuration folder and of the side store. @param {Places} p */
function locksOf(p) {
  const inDir = (/** @type {string} */ d) => (existsSync(d) ? readdirSync(d).filter((n) => n.endsWith('.lock')).map((n) => join(d, n)) : []);
  return [...inDir(p.cfg), ...(p.root === kit ? [] : inDir(join(p.root, '.base')))];
}

/**
 * The audit record of a copy, judged: the chain whole; an act made has a complete `started` line; no result line says
 * done for an act not made, nor refused for an act made; under one transient failure, no `started` line stays open
 * for an act not made.
 * @param {string} file @param {number} before the lines the copy held before the act @param {boolean} acted
 * @param {Played} played @param {(r: any) => boolean} says whether a result line says the act done @param {string[]} v
 */
function judgeAudit(file, before, acted, played, says, v) {
  const entries = readAuditRecord(read(file) ?? '');
  judgeChain(file, v);
  const records = entries.slice(before).filter((e) => 'record' in e).map((e) => /** @type {any} */ (e).record);
  const started = records.filter((r) => r.event === 'started');
  const results = records.filter((r) => ['call', 'draft', 'ext-call'].includes(r.event) && r.call_id !== null);
  if (acted && started.length === 0) v.push('audit: an act made has no started line');
  for (const r of results) {
    if (says(r) && !acted) v.push(`audit: a ${r.event} line says done for an act not made`);
    if (!says(r) && acted) v.push(`audit: a ${r.event} line says refused for an act made`);
  }
  if (played.mode === 'fail' && !acted && started.some((s) => !results.some((r) => r.call_id === s.call_id))) {
    v.push('audit: a started line stays open for an act not made, after one transient failure');
  }
}

/**
 * The answer of a process that lived: never a defect; done only for an act made; an act made refused only by a trace
 * that could not be written after it (R04 `not read` naming that trace or its lock, or 502).
 * @param {Played} played @param {boolean} acted @param {Places} p @param {string[]} v
 */
function judgeAnswer(played, acted, p, v) {
  if (played.ended) return;
  if (played.answer === null) {
    v.push(`the act threw ${played.error?.stack ?? played.error}`);
    return;
  }
  const { ok, refusal } = played.answer;
  if (refusal?.code === 'R09') v.push('the answer is R09 defect');
  if (ok && !acted) v.push('the answer says done, and the act was not made');
  if (!ok && acted && !refusedByTrace(played.answer, p)) v.push(`the act was made and the answer refuses it: ${JSON.stringify(refusal ?? played.answer)}`);
}

/** Whether a refusal is that of a trace that could not be written: 502, or R04 naming the audit record or a file of the configuration folder. @param {Answer} answer @param {Places} p */
function refusedByTrace(answer, p) {
  if (answer.status === 502) return true;
  const named = String(answer.refusal?.argument ?? '').split(' ')[0];
  return answer.refusal?.code === 'R04' && (named === p.auditFile || named.startsWith(`${p.cfg}${sep}`));
}

/** No lock left by a process that lived, but one whose own removal failed or a disk that took no more changes. @param {Places} p @param {Played} played @param {string[]} v */
function judgeLocks(p, played, v) {
  if (played.ended || played.mode === 'full') return;
  for (const lock of locksOf(p)) if (played.hit?.path !== lock) v.push(`a lock is left: ${relative(p.dir, lock)}`);
}

/**
 * One pair of an effect and its traces: the template its copies start from, what each copy makes before the act
 * outside the faults, the act, the judge of what one play left, and the call made again after it.
 * The calls faulted are those under `scope` of the copy: the folders and files of the effect and of its traces.
 * @typedef {{ name: string, ownFolder: boolean, scope: (p: Places) => string[], template: (p: Places) => Promise<void>, prepare: (p: Places) => Promise<any>,
 *   act: (p: Places, ctx: any) => Promise<Answer | null>, judge: (p: Places, played: Played, ctx: any) => string[],
 *   again: (p: Places, ctx: any) => Promise<string[]> }} Pair
 */

let copies = 0;

/**
 * Sweep one pair: the template made; the act counted on a copy and judged clean; then, for every fault point, a fresh
 * copy, the act with the fault, its judge, the locks a person removes, and the call made again.
 * @param {Pair} pair
 */
async function sweep(pair) {
  const tpl = placesOf(join(work, `${pair.name}-template`), pair.ownFolder);
  mkdirSync(tpl.cfg, { recursive: true });
  writeFileSync(join(tpl.cfg, 'machine-id'), `${'5'.repeat(32)}\n`);
  if (pair.ownFolder) cpSync(kit, tpl.root, { recursive: true });
  await pair.template(tpl);
  const fresh = async () => {
    const p = placesOf(join(work, `copy-${copies++}`), pair.ownFolder);
    cpSync(tpl.dir, p.dir, { recursive: true });
    process.env.XDG_CONFIG_HOME = join(p.dir, 'xdg');
    process.env.APPDATA = join(p.dir, 'xdg');
    // An allowance line names the real path of its root inside JSON: escape backslashes on Windows.
    if (pair.ownFolder && existsSync(p.allowFile)) {
      const fromJson = JSON.stringify(realpathSync.native(tpl.root)).slice(1, -1);
      const toJson = JSON.stringify(realpathSync.native(p.root)).slice(1, -1);
      writeFileSync(p.allowFile, readFileSync(p.allowFile, 'utf8').replaceAll(fromJson, toJson));
    }
    return { p, ctx: await pair.prepare(p) };
  };
  const probe = await fresh();
  const counted = await fsFaults(pair.scope(probe.p)).count(() => pair.act(probe.p, probe.ctx));
  const clean = /** @type {Played} */ ({ answer: counted.value, error: counted.error, hit: null, ended: false, mode: null });
  assert.deepEqual(pair.judge(probe.p, clean, probe.ctx), [], `${pair.name}: the act without a fault`);
  assert.equal(clean.answer?.ok, true, `${pair.name}: the act without a fault is refused: ${JSON.stringify(clean.answer)}`);
  const points = faultPoints(counted.calls);
  /** @type {string[]} */
  const problems = [];
  for (const point of points) {
    const { p, ctx } = await fresh();
    const out = await fsFaults(pair.scope(p)).inject(() => pair.act(p, ctx), point);
    const played = /** @type {Played} */ ({ answer: out.value, error: out.error, hit: out.hit, ended: out.ended, mode: point.mode });
    const where = `${point.mode} at call ${point.at} (${point.call.name} ${relative(probe.p.dir, point.call.path)})`;
    for (const said of pair.judge(p, played, ctx)) problems.push(`${where}: ${said}`);
    for (const lock of locksOf(p)) unlinkSync(lock);
    process.env.XDG_CONFIG_HOME = join(p.dir, 'xdg');
    process.env.APPDATA = join(p.dir, 'xdg');
    for (const said of await pair.again(p, ctx)) problems.push(`${where}, then a call again: ${said}`);
  }
  console.log(`      ${pair.name}: ${counted.calls.length} calls, ${points.length} fault points`);
  assert.deepEqual(problems, [], `${pair.name}: ${problems.length} of ${points.length} fault points break the rules`);
}

// --- allow: the allowance file, its record in the run log, the audit record of the command line ---

/** The digest `allow` shows for a tool. @param {string} tool */
async function shownDigest(tool) {
  const shown = await cli(['-C', kit, 'allow', tool, '--allowances', join(work, 'none.jsonl')], { XDG_CONFIG_HOME: join(work, 'shown'), APPDATA: join(work, 'shown') });
  return shown.result.digest;
}
/** @type {Record<string, string>} */
const digests = { [TOOL]: await shownDigest(TOOL), [OTHER]: await shownDigest(OTHER) };

/** `allow` on the command line of a copy, under `BASE_AUDIT`. @param {Places} p @param {string[]} args */
async function allowCall(p, args) {
  return answerOf(await cli(['-C', p.root, 'allow', ...args, '--allowances', p.allowFile], { XDG_CONFIG_HOME: join(p.dir, 'xdg'), APPDATA: join(p.dir, 'xdg'), BASE_AUDIT: p.auditFile }));
}

/** What `allow --list` gives each line of a copy: the state of the log, and subject to the time of its record or null. @param {Places} p */
async function listed(p) {
  const state = loadState('disk', /** @type {any} */ ({ standDir: p.root, foundRoot: p.root }));
  const out = /** @type {any} */ (await opAllow(state, { list: true, allowances: p.allowFile }, { catalog, configDir: p.cfg }));
  return { state: out.result.log.state, given: new Map(out.result.lines.map((/** @type {any} */ l) => [l.subject, l.given === null ? null : l.given.time])) };
}

/**
 * What an `allow` pair knows of its act: what it does, of which subject, and the bytes of the allowance file before it
 * and after it, the latter read on the play with no fault.
 * @typedef {{ act: 'write' | 'drop', subject: string, key: string, other: string, old: string | null, new: string | null }} AllowSpec
 */

/**
 * The record and the lines of `allow` judged after one play: the file old or new; the log read; the act made recorded;
 * no record of an act not made where the process lived; the record of the other line unchanged; the audit, the answer
 * and the locks.
 * @param {AllowSpec} spec @param {Places} p @param {Played} played @param {any} ctx
 */
function judgeAllow(spec, p, played, ctx) {
  /** @type {string[]} */
  const v = [];
  const file = read(p.allowFile);
  if (played.mode === null) spec.new = file;
  const acted = file !== spec.old && file === spec.new;
  if (file !== spec.old && file !== spec.new) v.push(`the allowance file holds neither its old bytes nor its new ones: ${JSON.stringify(file)}`);
  judgeAllowLog(spec, p, played, ctx, acted ? file : null, v);
  judgeAudit(p.auditFile, ctx.audit, acted, played, (r) => r.exit === 0, v);
  judgeAnswer(played, acted, p, v);
  judgeLocks(p, played, v);
  return v;
}

/**
 * The run log after one play of `allow`: read; the act made (`made`, the file it left, else null) recorded; no record
 * of an act not made where the process lived; the record of the other line unchanged.
 * @param {AllowSpec} spec @param {Places} p @param {Played} played @param {any} ctx @param {string | null} made @param {string[]} v
 */
function judgeAllowLog(spec, p, played, ctx, made, v) {
  const log = allowRecords(p.cfg);
  if (log.state !== 'read') v.push(`the run log reads ${log.state}`);
  const last = /** @type {any} */ (log.lastBySubject.get(spec.key) ?? null);
  if (made !== null && !recordOf(spec, last, made)) v.push('the run log holds no record of the act made');
  const lived = played.mode === 'fail' || played.mode === 'after';
  if (made === null && lived && JSON.stringify(last) !== JSON.stringify(ctx.log.lastBySubject.get(spec.key) ?? null)) v.push(`the run log holds a record of an act not made: ${last?.act}`);
  if (JSON.stringify(log.lastBySubject.get(spec.other)) !== JSON.stringify(ctx.log.lastBySubject.get(spec.other))) v.push('the record of another line changed');
}

/** Whether `last` is the record of the act made on `file`. @param {AllowSpec} spec @param {any} last @param {string | null} file */
function recordOf(spec, last, file) {
  if (last === null || last.act !== spec.act) return false;
  if (spec.act === 'drop') return true;
  const line = (file ?? '').split('\n').find((l) => l !== '' && JSON.parse(l)[2] === spec.subject) ?? '';
  return last.line === lineDigest(line);
}

/**
 * After one play: `--list` gives no line the record of an act not made; the call made again, where its act is not
 * made yet, is recorded; `--list` then gives the line written, not the line dropped, and the other line its record.
 * @param {AllowSpec} spec @param {string[]} args @param {Places} p @param {any} ctx
 */
async function againAllow(spec, args, p, ctx) {
  /** @type {string[]} */
  const v = [];
  const madeNow = read(p.allowFile) === spec.new;
  for (const s of await foreignGiven(spec, p, ctx, madeNow)) v.push(`--list gives ${s} the record of another act`);
  if (!madeNow) {
    const out = await allowCall(p, args);
    if (out?.ok !== true) v.push(`refused: ${JSON.stringify(out)}`);
  }
  const list = await listed(p);
  if (list.state !== 'read') v.push(`--list reads the log ${list.state}`);
  if (spec.act === 'write' && list.given.get(spec.subject) == null) v.push('--list gives no record of the line written');
  if (spec.act === 'drop' && list.given.has(spec.subject)) v.push('the line dropped is still listed');
  if (list.given.get(OTHER) == null) v.push('--list gives no record of the other line');
  judgeChain(p.auditFile, v);
  return v;
}

/**
 * The lines to which `--list` gives a record they did not have before the play, but the line the play wrote.
 * @param {AllowSpec} spec @param {Places} p @param {any} ctx @param {boolean} madeNow
 */
async function foreignGiven(spec, p, ctx, madeNow) {
  const own = (/** @type {string} */ s) => s === spec.subject && spec.act === 'write' && madeNow;
  return [...(await listed(p)).given].filter(([s, time]) => {
    const was = ctx.list.given.get(s);
    return time !== null && was !== undefined && time !== was && !own(s);
  }).map(([s]) => s);
}

/** The audit record of a copy reads with its chain whole. @param {string} file @param {string[]} v */
function judgeChain(file, v) {
  const { chainBreak } = inspectAuditFile(file);
  if (chainBreak !== null) v.push(`audit: the chain breaks at line ${chainBreak}`);
}

/**
 * `allow` that writes the line of `subject` with `--expect`, or drops it. The act is the allowance file at its new
 * bytes; its traces the record in the run log, read as `allow --list` reads it, and the lines of `BASE_AUDIT`.
 * @param {'write' | 'drop'} act @param {string} subject
 * @returns {Pair}
 */
function allowPair(act, subject) {
  const args = act === 'write' ? [subject, '--expect', digests[subject]] : ['--drop', subject];
  const realRoot = realpathSync.native(kit);
  /** @type {AllowSpec} */
  const spec = { act, subject, key: allowKey(realRoot, subject), other: allowKey(realRoot, OTHER), old: null, new: null };
  return {
    name: `allow-${act}`,
    ownFolder: false,
    scope: (p) => [p.dir],
    async template(p) {
      for (const tool of act === 'write' ? [OTHER] : [OTHER, subject]) assert.equal((await allowCall(p, [tool, '--expect', digests[tool]]))?.ok, true);
      spec.old = read(p.allowFile);
    },
    prepare: async (p) => ({ log: allowRecords(p.cfg), audit: readAuditRecord(read(p.auditFile) ?? '').length, list: await listed(p) }),
    act: (p) => allowCall(p, args),
    judge: (p, played, ctx) => judgeAllow(spec, p, played, ctx),
    again: (p, ctx) => againAllow(spec, args, p, ctx),
  };
}

// --- run on the server: the tool's act, its record in the side store, the run log, the audit record ---

/** A server on the folder of a copy, started with its record and its allowances. @param {Places} p */
async function serverOf(p) {
  const audit = openAudit({ file: p.auditFile, standDir: p.dir, configDir: p.cfg, lockTimeLimit: 1, words: false });
  const core = createMcpCore({
    rootDir: p.root, folders: null, config: quick, catalog, allowWrite: true, allowRun: true, audit,
    allowances: readServeAllowances(p.allowFile, p.dir, [realpathSync.native(p.root)]),
  });
  await captureStderr(() => core.started());
  return core;
}

/** One `run` of the tool on a server: its answer. @param {any} core @param {string} marker */
async function runOn(core, marker) {
  const { value: res } = await captureStderr(() => core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'run', arguments: { address: TOOL, values: [`val=${marker}`] } } })));
  return answerOf(res.response.result.structuredContent);
}

/** The ids of the head lines a lookup of the folder gives. @param {string} root */
const lookupLines = (root) => openAgreed(root).lines().map((/** @type {any} */ l) => l.id);

/**
 * The run log after one play of `run`: its chain whole; a tool that ran has its `started` line; every outcome says
 * what the tool did; under one transient failure, no `started` line stays open for a tool that did not run.
 * @param {Places} p @param {Played} played @param {boolean} acted @param {string[]} v
 */
function judgeRunLog(p, played, acted, v) {
  const log = inspectRunLog(p.cfg);
  if (log.chainBroken) v.push('run log: the chain breaks');
  const records = readAuditRecord(read(join(p.cfg, 'run-log.jsonl')) ?? '').filter((e) => 'record' in e).map((e) => /** @type {any} */ (e).record);
  if (acted && !records.some((r) => r.event === 'started')) v.push('run log: the tool ran with no started line');
  for (const o of records.filter((r) => r.event === 'outcome')) {
    if (o.executed !== null && !acted) v.push(`run log: an outcome says ${o.executed} for a tool that did not run`);
    if (o.executed === null && acted) v.push('run log: an outcome says not run for a tool that ran');
  }
  if (played.mode === 'fail' && !acted && log.unknownOutcomes.length > 0) v.push('run log: a started line stays open for a tool that did not run, after one transient failure');
}

/** @type {Pair} */
const runPair = {
  name: 'run',
  ownFolder: true,
  // The record of the run and the lock in the side store, the run log and the audit record. The placing routine by
  // which the return gives `AGENTS.md` back is that of `keep`, whose every call consent-crash.mjs and
  // consent-fault-injection.mjs stop and fail; the reads that build the state are no part of the pair.
  scope: (p) => [join(p.dir, 'xdg'), p.auditFile, join(p.root, '.base', 'run'), join(p.root, '.base', 'kept.lock')],
  async template(p) {
    assert.equal(answerOf(await cli(['-C', p.root, 'allow', TOOL, '--expect', digests[TOOL], '--allowances', p.allowFile], { XDG_CONFIG_HOME: join(p.dir, 'xdg'), APPDATA: join(p.dir, 'xdg') }))?.ok, true);
  },
  async prepare(p) {
    const core = await serverOf(p);
    return { core, audit: readAuditRecord(read(p.auditFile) ?? '').length };
  },
  act: (p, ctx) => runOn(ctx.core, p.marker),
  judge(p, played, ctx) {
    /** @type {string[]} */
    const v = [];
    const acted = existsSync(p.marker);
    judgeRunLog(p, played, acted, v);
    judgeAudit(p.auditFile, ctx.audit, acted, played, (r) => r.exit === 0, v);
    judgeAnswer(played, acted, p, v);
    judgeLocks(p, played, v);
    // Where the return did not run, the record stands and a lookup says so. A record is its `pending.json`: files left
    // without it, by a removal stopped half way, are said by no lookup only where the folder is back as it was.
    const record = join(p.root, '.base', 'run');
    const open = existsSync(join(record, 'pending.json')) || (existsSync(record) && read(join(p.root, 'AGENTS.md')) !== AGENTS);
    if (open) {
      const ids = lookupLines(p.root);
      if (!ids.includes('placing-incomplete') && !ids.includes('busy')) v.push(`the record of the run stands and a lookup does not say so: ${ids.join(', ')}`);
    }
    return v;
  },
  async again(p, ctx) {
    /** @type {string[]} */
    const v = [];
    const marker = join(p.dir, 'acted-again.txt');
    const out = await runOn(ctx.core, marker);
    if (out?.ok !== true) v.push(`refused: ${JSON.stringify(out)}`);
    if (!existsSync(marker)) v.push('the tool did not run');
    if (read(join(p.root, 'AGENTS.md')) !== AGENTS) v.push('AGENTS.md is not returned to its agreed bytes');
    if (existsSync(join(p.root, '.base', 'run'))) v.push('the record of the run stands');
    const log = inspectRunLog(p.cfg);
    if (log.chainBroken) v.push('run log: the chain breaks');
    judgeChain(p.auditFile, v);
    return v;
  },
};

// --- the drafts of the Studio and the backends of extensions: the act and the audit record of the HTTP door ---

const draftBody = (/** @type {'save' | 'discard'} */ action) => JSON.stringify(action === 'save'
  ? { action, file: 'AGENTS.md', address: 'AGENTS.md', text: '# Kit, typed\n', base: `sha256:${sha256Hex(Buffer.from(AGENTS))}` }
  : { action, file: 'AGENTS.md', address: 'AGENTS.md' });

/** The drafts of a copy's folder, as `GET /draft` lists them. @param {Places} p */
async function draftsOf(p) {
  const r = await answerDraftCall({ method: 'GET', bodyStr: '', folderHeader: undefined, opts: { rootDir: p.root, folders: null, allowWrite: true, audit: null }, subject: null });
  return r.status === 200 ? r.body.drafts.map((/** @type {any} */ d) => d.text) : null;
}

/**
 * A `POST /draft` that saves or discards the draft of `AGENTS.md`: the act is the draft as `GET /draft` lists it; its
 * trace the `started` and `draft` lines.
 * @param {'save' | 'discard'} action
 * @returns {Pair}
 */
function draftPair(action) {
  const post = (/** @type {Places} */ p, /** @type {any} */ audit, /** @type {'save' | 'discard'} */ what) => answerDraftCall({ method: 'POST', bodyStr: draftBody(what), folderHeader: undefined, opts: { rootDir: p.root, folders: null, allowWrite: true, audit }, subject: 'ana' });
  const call = (/** @type {Places} */ p, /** @type {any} */ audit) => post(p, audit, action);
  const auditOf = (/** @type {Places} */ p) => openAudit({ file: p.auditFile, standDir: p.dir, configDir: p.cfg, lockTimeLimit: 1, words: false });
  const done = async (/** @type {Places} */ p) => {
    const texts = await draftsOf(p);
    return action === 'save' ? texts?.length === 1 : texts?.length === 0;
  };
  return {
    name: `draft-${action}`,
    ownFolder: true,
    scope: (p) => [p.dir],
    async template(p) {
      if (action === 'discard') assert.equal((await post(p, null, 'save')).status, 200);
    },
    async prepare(p) {
      return { audit: auditOf(p), lines: readAuditRecord(read(p.auditFile) ?? '').length };
    },
    async act(p, ctx) {
      const r = await call(p, ctx.audit);
      return { ok: r.status === 200, refusal: r.status === 200 ? null : { code: r.body?.code, cause: r.body?.reason, argument: null }, status: r.status };
    },
    judge(p, played, ctx) {
      /** @type {string[]} */
      const v = [];
      const proposed = join(p.root, '.proposed');
      const texts = existsSync(proposed) ? readdirSync(proposed, { recursive: true }).filter((n) => String(n).endsWith('.draft.json')) : [];
      const acted = action === 'save' ? texts.length === 1 : texts.length === 0;
      judgeAudit(p.auditFile, ctx.lines, acted, played, (r) => r.status === 200, v);
      judgeAnswer(played, acted, p, v);
      judgeLocks(p, played, v);
      return v;
    },
    async again(p) {
      /** @type {string[]} */
      const v = [];
      const r = await call(p, auditOf(p));
      if (r.status !== 200) v.push(`answered ${r.status}`);
      if (!(await done(p))) v.push('GET /draft does not list what the request asked');
      judgeChain(p.auditFile, v);
      return v;
    },
  };
}

/** One call of the backend of an extension: its HTTP answer. @param {Places} p @param {any} audit @param {string} marker */
async function extCall(p, audit, marker) {
  /** @type {{ status: number, body: any }} */
  let answer = { status: 0, body: null };
  const extMap = new Map([['ext', { ext: { backend: { cmd: [process.execPath, backend], time_limit: null } } }]]);
  await answerExtCall({
    bodyStr: JSON.stringify({ extension: 'ext', payload: { marker } }), extMap, opts: { allowRun: true, audit, rootDir: p.root, config: quick }, subject: 'ana',
    endEmpty: (/** @type {number} */ status) => { answer = { status, body: null }; },
    endJson: (/** @type {number} */ status, /** @type {any} */ body) => { answer = { status, body }; },
  });
  return answer;
}

/** @type {Pair} */
const extPair = {
  name: 'ext-call',
  ownFolder: false,
  scope: (p) => [p.dir],
  async template() {},
  async prepare(p) {
    return { audit: openAudit({ file: p.auditFile, standDir: p.dir, configDir: p.cfg, lockTimeLimit: 1, words: false }), lines: readAuditRecord(read(p.auditFile) ?? '').length };
  },
  async act(p, ctx) {
    const r = await extCall(p, ctx.audit, p.marker);
    return { ok: r.status === 200, refusal: r.status === 200 ? null : { code: r.body?.code, cause: r.body?.reason, argument: null }, status: r.status };
  },
  judge(p, played, ctx) {
    /** @type {string[]} */
    const v = [];
    const acted = existsSync(p.marker);
    judgeAudit(p.auditFile, ctx.lines, acted, played, (r) => r.status === 200, v);
    judgeAnswer(played, acted, p, v);
    judgeLocks(p, played, v);
    return v;
  },
  async again(p, ctx) {
    /** @type {string[]} */
    const v = [];
    const marker = join(p.dir, 'acted-again.txt');
    const r = await extCall(p, ctx.audit, marker);
    if (r.status !== 200 || !existsSync(marker)) v.push(`answered ${r.status}`);
    judgeChain(p.auditFile, v);
    return v;
  },
};

await test('allow --expect: stopped, torn or failed at every call of the file system, the allowance file is old or new, its record in the run log and its lines in BASE_AUDIT say exactly which, and a later allow is recorded in full', () => sweep(allowPair('write', TOOL)));
await test('allow --drop: stopped, torn or failed at every call of the file system, the line is there or gone, the run log and BASE_AUDIT say exactly which, and a later call is recorded in full', () => sweep(allowPair('drop', TOOL)));
await test('run on the server: stopped, torn or failed at every call of the file system, the run log and the audit record hold every tool that ran and claim none that did not, the record of the run is returned or said, and a later run is traced in full', () => sweep(runPair));
await test('POST /draft save: stopped, torn or failed at every call of the file system, the started and draft lines say exactly whether the draft was written, and a later save is traced in full', () => sweep(draftPair('save')));
await test('POST /draft discard: stopped, torn or failed at every call of the file system, the started and draft lines say exactly whether the draft was removed, and a later discard is traced in full', () => sweep(draftPair('discard')));
await test('POST /ext-call: stopped, torn or failed at every call of the file system, the started and ext-call lines say exactly whether the backend ran, and a later call is traced in full', () => sweep(extPair));

finish();
