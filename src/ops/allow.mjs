// Operation `allow` (CONCEPTION 4.4, 6.1): the writer of allowance lines of the reference product. It prints, and
// writes only on the person's yes, given back as `--expect` with the digest the print showed:
//   allow <address>                     the print of one tool; with --expect <d(t)> the line whose subject is the tool
//   allow "<grant>"                     the list the grant would freeze; with --expect <list digest> the grant's line
//   allow --list                        the lines of this root with their dates
//   allow --drop <subject>              removes one line
// A renewal is the same command again: the print opens with what differs from the line in force (`new:`, `changed:`,
// `gone:`), and with --expect the new line replaces the old one. No line ever lists a tool of level `attest`.
//
// Each line written or dropped first appends its record to the local run log, which `--list` reads back as `given`
// (program 2.17); under `allow_at_terminal` a line is written only after the terminal exchange.

import { createHash } from 'node:crypto';
import { allowanceLine, allowancesFile, digestOfTool, lineOfSubject, readAllowances, today, writeAllowance } from '../core/allowances.mjs';
import { toolAt } from '../core/addresses.mjs';
import { exchangeAtTerminal, hasControllingTerminal } from '../core/attest.mjs';
import { userConfigDir } from '../core/config.mjs';
import { canonicalGrant, grantCoversEffect, parseGrant, prefixMatches, toolEffect } from '../core/effect.mjs';
import { RefusalError, refusalWithHint } from '../core/envelope.mjs';
import { sessionHarness } from '../core/harnesses.mjs';
import { sha256Hex } from '../core/hash.mjs';
import { fillMessage } from '../core/messages.mjs';
import { headEntry } from '../core/next.mjs';
import { cmpBytes } from '../core/order.mjs';
import { resolveRealpath } from '../core/paths.mjs';
import { allowKey, allowRecords, appendAllowRecord } from '../core/run-log.mjs';
import { inPackage, notAgreedCause, refuseNotAgreed, toolPrint } from '../core/run-clause.mjs';
import { getToolInfo } from '../core/tool-script.mjs';
import { refuseIncompleteTool, refuseNone, toolIncomplete } from './partial.mjs';
import { inForceOf } from './state-head.mjs';

const DIGEST = /^sha256:[0-9a-f]{64}$/;

/** The digest of a grant's list: SHA-256 of one line `<address>  <d(t)>` per tool, sorted by address. */
function listDigest(pairs) {
  const text = [...pairs].sort((a, b) => Buffer.compare(Buffer.from(a[0]), Buffer.from(b[0]))).map(([a, d]) => `${a}  ${d}\n`).join('');
  return `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;
}

/** What differs between the pairs of the line in force and the new pairs: rows `new`, `changed`, `gone`. */
function differences(inForce, pairs) {
  if (inForce === null) return [];
  const now = new Map(pairs);
  const rows = [];
  for (const [a, d] of pairs) if (!inForce.pairs.has(a)) rows.push(['new', a, d]);
  for (const [a, d] of pairs) if (inForce.pairs.has(a) && inForce.pairs.get(a) !== d) rows.push(['changed', a, d]);
  for (const [a, d] of inForce.pairs) if (!now.has(a)) rows.push(['gone', a, d]);
  return rows;
}

/**
 * The list a grant freezes on the state in force: every tool whose capability the prefix matches, whose level is in
 * the chain and at most the level granted, for which X1 holds and which, in a mounted package, is not granted by `*`.
 * The other tools under the prefix are left out, each with its reason.
 */
function grantList(facts, held, grant) {
  const pairs = [];
  const rows = [];
  const left = [];
  const tools = [...facts.objects.values()].filter((o) => o.kind === 'tool').map((o) => o.address).sort(cmpBytes);
  for (const address of tools) {
    const eff = toolEffect(facts, address);
    if (!prefixMatches(grant.prefix, eff.capability)) continue;
    let reason = null;
    if (eff.level === 'attest' || eff.level === 'unknown') reason = eff.level;
    else if (!grantCoversEffect(grant, eff)) reason = 'level above the grant';
    else if (toolIncomplete(facts, address) !== null) reason = 'incomplete';
    else if (notAgreedCause(facts, held, address) !== null) reason = 'not yet agreed code';
    else if (grant.prefix === '*' && inPackage(facts, address)) reason = 'package tool';
    if (reason !== null) {
      left.push({ tool: address, reason });
      continue;
    }
    const digest = digestOfTool(facts, address);
    pairs.push([address, digest]);
    rows.push({ tool: address, effect: getToolInfo(facts, address).effect, digest });
  }
  return { pairs, rows, left };
}

/**
 * What one call of `allow` reads beside the state: the table of messages, the configuration (`allow_at_terminal`,
 * `attest_time_limit`), the folder of the run log, the environment for the mark of a harness, and the calls of the
 * system that reach the terminal (a test gives its own).
 * @typedef {{ catalog: any, config: any, configDir: string, env: Record<string, string | undefined> | undefined, terminal: any }} AllowContext
 */

/** `sha256:` and the SHA-256 of a text. @param {string} text */
const digestOfText = (text) => `sha256:${sha256Hex(Buffer.from(text, 'utf8'))}`;

/**
 * The terminal exchange of `allow_at_terminal` for what the print showed, bound to the digest given: `code` once the
 * code was typed; refused R06 `attest needs a person` with no terminal, `not attested` on any other answer.
 * @param {AllowContext} ctx @param {string} subject @param {string} digest @param {string[]} shown
 * @returns {Promise<'code'>}
 */
async function askAtTerminal(ctx, subject, digest, shown) {
  const prompt = (/** @type {string} */ code) => fillMessage(ctx.catalog.get('attest prompt'), { code });
  const said = await exchangeAtTerminal([`allow: ${subject}`, ...shown, `  digest: ${digest}`], ctx.config.attest_time_limit, prompt, ctx.terminal);
  if (said === 'no terminal') throw refusalWithHint('R06', 'attest needs a person', subject, 'hint allow terminal', { subject, digest });
  if (said !== 'yes') throw new RefusalError('R06', 'not attested', subject);
  return 'code';
}

/**
 * The members of the record of a line written (`line` its text) or dropped (`line` and `digest` null).
 * @param {AllowContext} ctx @param {any} read @param {string} realRoot @param {string} subject @param {string | null} digest
 * @param {string | null} line @param {'code' | 'none'} exchange
 */
function recordEntry(ctx, read, realRoot, subject, digest, line, exchange) {
  return {
    root: realRoot,
    subject,
    digest,
    line: line === null ? null : digestOfText(line),
    file: read.file,
    harness: sessionHarness(ctx.env)?.harness ?? null,
    terminal: hasControllingTerminal(ctx.terminal),
    exchange,
  };
}

/**
 * Append the record of a line written or dropped, then write the allowance file: a record that cannot be appended
 * refuses the call (R04 `not read`) before the file is touched. A write the file then refuses appends the record
 * `failed` that names it, so that `--list` never reads a write or a drop that did not happen (2.17); so does a record
 * whose own append failed once its line was being written, since that line may stand in the log. A write made whose
 * folder could not then be synced is no refusal: it returns the head line `kept-state-not-verified`, argument `sync`
 * (I.5.8 (iv)), which the answer carries.
 * @param {AllowContext} ctx @param {any} read @param {string} realRoot @param {string} subject
 * @param {{ digest: string, pairs: Array<[string, string]>, shown: string[] } | null} given null for a drop
 * @returns {Promise<Array<ReturnType<typeof headEntry>>>} the head lines of the write
 */
async function recordAndWrite(ctx, read, realRoot, subject, given) {
  /** @type {'code' | 'none'} */
  const exchange = given !== null && ctx.config?.allow_at_terminal === true ? await askAtTerminal(ctx, subject, given.digest, given.shown) : 'none';
  const line = given === null ? null : allowanceLine(realRoot, subject, today(), given.pairs);
  const entry = recordEntry(ctx, read, realRoot, subject, given?.digest ?? null, line, exchange);
  const wait = ctx.config?.lock_time_limit;
  /**
   * Append the record `failed` of `record`; the refusal `err` stands either way, and a record that cannot be appended adds its own R04.
   * @param {string} record @param {unknown} err @returns {Promise<never>}
   */
  const undo = async (record, err) => {
    await appendAllowRecord(ctx.configDir, { act: 'failed', ...entry, record }, wait);
    throw err;
  };
  let record;
  try {
    record = await appendAllowRecord(ctx.configDir, { act: given === null ? 'drop' : 'write', ...entry, record: null }, wait);
  } catch (err) {
    const standing = /** @type {any} */ (err)?.record;
    if (typeof standing === 'string') return undo(standing, err);
    throw err;
  }
  let synced;
  try {
    synced = writeAllowance(read, realRoot, subject, line);
  } catch (err) {
    return undo(record, err);
  }
  return synced ? [] : [headEntry('kept-state-not-verified', ['sync'])];
}

/**
 * The lines of this root, each with what the log says of how it was given (`given`), or null where the last record
 * of its subject is no write of these bytes; and the state of the log read.
 * @param {string} file @param {any} read @param {string} realRoot @param {string} configDir
 */
function listOf(file, read, realRoot, configDir) {
  const log = allowRecords(configDir);
  const givenOf = (/** @type {any} */ l) => {
    const rec = log.state === 'read' ? log.lastBySubject.get(allowKey(realRoot, l.subject)) : undefined;
    if (!rec || rec.act !== 'write' || rec.line !== digestOfText(l.raw)) return null;
    return { time: rec.time, harness: rec.harness, terminal: rec.terminal, exchange: rec.exchange };
  };
  const lines = read.mine.map((/** @type {any} */ l) => ({ subject: l.subject, date: l.date, tools: l.pairs.size, given: givenOf(l) }));
  return { exit: 0, result: { file, lines, log: { file: log.file, state: log.state } } };
}

/** The lines of the print of a tool that the terminal shows before its code. @param {any} print */
const toolShown = (print) => [`  Effect: ${print.effect}`, `  ${print.connector === null ? 'script' : 'connector'}: ${print.script ?? print.connector}, ${print.code}`];

/**
 * `base allow [<subject>] [--expect <digest>] [--list] [--drop <subject>] [--allowances <file>]`.
 * @param {any} stateObj @param {{ subject?: string | null, expect?: string | null, list?: boolean, drop?: string | null,
 *   allowances?: string | null }} options
 * @param {{ catalog: any, config?: any, configDir?: string, env?: Record<string, string | undefined>, terminal?: any }} io
 */
export async function opAllow(stateObj, { subject = null, expect = null, list = false, drop = null, allowances = null }, io) {
  const { catalog } = io;
  /** @type {AllowContext} */
  const ctx = { catalog, config: io.config ?? null, configDir: io.configDir ?? userConfigDir(), env: io.env, terminal: io.terminal ?? null };
  const given = [subject !== null, list, drop !== null].filter(Boolean).length;
  if (given !== 1) throw new RefusalError('R01', given === 0 ? 'missing' : 'together', given === 0 ? 'subject' : 'subject, --list, --drop: one of them');
  if (expect !== null && !DIGEST.test(expect)) throw new RefusalError('R01', 'form', expect);
  if (stateObj.sourceKind !== 'disk') throw new RefusalError('R01', 'source', stateObj.ref.raw);
  const facts = stateObj.facts;
  refuseNone(facts);
  const realRoot = resolveRealpath(stateObj.rootDir);
  const file = allowancesFile(allowances);
  const read = readAllowances(file, realRoot);

  if (list) return listOf(file, read, realRoot, ctx.configDir);
  if (drop !== null) {
    if (lineOfSubject(read.mine, drop) === null) throw new RefusalError('R02', 'names nothing', drop);
    const head = await recordAndWrite(ctx, read, realRoot, drop, null);
    return { exit: 0, result: { file, dropped: drop }, head };
  }

  const subj = /** @type {string} */ (subject);
  if (subj.includes('#')) {
    refuseIncompleteTool(facts, subj, catalog);
    toolAt(facts, subj);
    const eff = toolEffect(facts, subj);
    const print = toolPrint(facts, subj, getToolInfo(facts, subj));
    if (eff.level === 'attest') throw new RefusalError('R06', 'attest needs a person', subj, { result: print });
    refuseNotAgreed(facts, inForceOf(stateObj), subj);
    /** @type {Array<[string, string]>} */
    const pairs = [[subj, print.digest]];
    const inForce = lineOfSubject(read.mine, subj);
    const changes = differences(inForce, pairs).map(([change, tool, digest]) => ({ change, tool, digest }));
    if (expect === null) {
      return { exit: 0, result: { ...print, changes, in_force: inForce?.date ?? null, next: fillMessage(catalog.get('hint allow tool'), { address: subj, digest: print.digest }) } };
    }
    if (expect !== print.digest) throw new RefusalError('R06', 'witness mismatch', 'tool');
    const head = await recordAndWrite(ctx, read, realRoot, subj, { digest: print.digest, pairs, shown: toolShown(print) });
    return { exit: 0, result: { ...print, file, written: subj }, head };
  }

  const grant = parseGrant(subj);
  const canonical = canonicalGrant(grant);
  const { pairs, rows, left } = grantList(facts, inForceOf(stateObj), grant);
  const digest = listDigest(pairs);
  const inForce = lineOfSubject(read.mine, canonical);
  const changes = differences(inForce, pairs).map(([change, tool, toolDigest]) => ({ change, tool, digest: toolDigest }));
  if (expect === null) {
    return { exit: 0, result: { grant: canonical, changes, in_force: inForce?.date ?? null, tools: rows, left_out: left, digest, next: fillMessage(catalog.get('hint allow grant'), { grant: canonical, digest }) } };
  }
  if (expect !== digest) throw new RefusalError('R06', 'witness mismatch', 'list');
  const head = await recordAndWrite(ctx, read, realRoot, canonical, { digest, pairs: /** @type {Array<[string, string]>} */ (pairs), shown: rows.map((r) => `  ${r.tool}  ${r.digest}`) });
  return { exit: 0, result: { grant: canonical, tools: rows, digest, file, written: canonical }, head };
}
