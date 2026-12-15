// The run clause (CONCEPTION 4.4): the three conditions under which any program executes a tool, shared by `run`,
// `test`, `allow` and the server, so that no door decides differently.
//
// X1: the tool and its way of working have no gap (ops/partial.mjs, asked before the agreed bytes), an agreed state exists, and the section of the tool
//     and every file of its code closure have their agreed bytes. Otherwise R03 `incomplete` or `not yet agreed code`.
// X2: the call is covered, for the level of the tool and the door, by the table of coverage below.
// X3: a tool of a mounted package is listed by a line whose subject is the tool or a grant whose prefix is not `*`.
//
// The table of coverage, one cell per level and door (`cli`, `server`, `test`):
//   none, read                     test L            test L                     test L (the examples run)
//   local; external + idempotent   test L            test L                     never run
//   external, not idempotent       run witness       test L and run witness     never run
//   attest                         terminal exchange never run                  never run
//   unknown                        test L, subject the tool's address (every door but `test`, which never runs it)

import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { readRegularBytes, readRegularUtf8 } from './fsport.mjs';
import { digestOfTool, closureOf, lineListing } from './allowances.mjs';
import { RefusalError } from './envelope.mjs';
import { cmpBytes } from './order.mjs';
import { canonicalGrant, grantCoversEffect, parseGrant, toolEffect } from './effect.mjs';
import { witnessForm, witnessOf } from './witness.mjs';

/** @typedef {'cli' | 'server' | 'test'} Door */

/** Whether a value has the form of a run witness. Any other form, a token of another sort included, is R01 `form`. */
const RUN_WITNESS = witnessForm('r3');
export function isRunWitness(w) {
  return typeof w === 'string' && RUN_WITNESS.test(w);
}

/**
 * The run witness of one shown call: `r3:` and the SHA-256 of the lines `run`, d(t) and c64, where
 * c64 is the SHA-256 of the RFC 8785 form of `["run", <address>, [<value>...], [<name>...]]` (values in the order of
 * the `Input:` lines, the names given to `--env` sorted by bytes). For an array of strings the RFC 8785 form is the
 * JSON text with no white space, which JSON.stringify writes.
 * @param {string} digest d(t) @param {string} address @param {string[]} values @param {string[]} envNames
 */
export function runWitness(digest, address, values, envNames = []) {
  // A value of another kind is a defect of the caller: JSON would write it in a form no text states.
  if (!Array.isArray(values) || !values.every((v) => typeof v === 'string')) throw new Error('runWitness: the values of a call are a list of strings');
  const sorted = [...envNames].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  const c64 = createHash('sha256').update(JSON.stringify(['run', address, values, sorted]), 'utf8').digest('hex');
  const lines = ['run', digest, c64].map((l) => `${l}\n`).join('');
  return witnessOf('r3', lines);
}

/** The part of a tool and the mounted package it lies in, or null. */
function packageOfTool(facts, address) {
  const obj = facts.objects.get(address);
  if (!obj || typeof facts.packageOf !== 'function') return null;
  // packageOf answers the empty text for a part that lies in no package.
  return facts.packageOf(obj.part) || null;
}

/**
 * The agreed half of X1 for one tool (the gap half is partial.mjs, which every caller asks first): why it fails, as
 * `{ argument }` for R03 `not yet agreed code`, or null. No agreed state, an unreadable one, a file of the code closure
 * that differs from its agreed bytes, or a section of the tool that is not the agreed one, each fail. The section is
 * the thing at the tool's address: the state in force must hold a tool there whose lines have the digest the disk's
 * have, so the same lines quoted elsewhere in the agreed file are no agreed section. `test` prints it as a verdict,
 * `run` and `allow` as a refusal.
 * @param {any} facts the facts of the disk @param {{ K: any, facts: any }} held the reading of the state in force of
 *   the same root (src/core/inforce.mjs, stateInForce) @param {string} address
 */
export function notAgreedCause(facts, held, address) {
  const obj = facts.objects.get(address);
  const k = held.K;
  const closure = closureOf(facts, address).map((f) => f.path);
  // The argument is the first path, in the order of bytes, that is not agreed (Part 1, I.6.1): with no agreed state,
  // or one that cannot be read, no path of the tool is.
  const first = (/** @type {string[]} */ paths) => (paths.length === 0 ? null : { argument: [...paths].sort(cmpBytes)[0] });
  if (k.state !== 'agreed') return first([obj.file, ...closure]);
  // A file K does not hold is never agreed code, though the state in force may read it from the disk (I.3.3).
  const differing = new Set([obj.file, ...closure].filter((p) => !k.holds(p)));
  for (const p of k.differing([obj.file, ...closure])) differing.add(p);
  const agreed = held.facts.objects.get(address);
  const sectionAgreed = k.holds(obj.file) && (!differing.has(obj.file) || (agreed?.kind === 'tool' && agreed.file === obj.file && agreed.digest === obj.digest));
  return first([...closure.filter((p) => differing.has(p)), ...(sectionAgreed ? [] : [obj.file])]);
}

/** R03 `not yet agreed code` for a tool whose code is not agreed (see notAgreedCause). */
export function refuseNotAgreed(facts, held, address) {
  const cause = notAgreedCause(facts, held, address);
  if (cause !== null) throw new RefusalError('R03', 'not yet agreed code', /** @type {any} */ (cause.argument));
}

/** The lines of a tool's section as the disk holds them, each ended by a line feed; null when the file is gone. */
function sectionOnDisk(rootDir, obj) {
  let text;
  try {
    text = readRegularUtf8(join(rootDir, obj.file)).replace(/\r\n/g, '\n');
  } catch {
    return null;
  }
  return `${text.split('\n').slice(obj.first - 1, obj.last).join('\n')}\n`;
}

/**
 * What `allow` prints of a tool before any allowance (`run` gives the members of its own result instead): the
 * address, the `Effect:` line as written or `no Effect: line (unknown)`, the script path or the connector value, the
 * number of files and bytes of the code closure, and d(t).
 * @param {any} facts @param {string} address @param {{ connector: string | null, effect: string | null, scriptPath: string | null }} toolInfo
 */
export function toolPrint(facts, address, toolInfo) {
  const closure = closureOf(facts, address);
  return {
    tool: address,
    effect: toolInfo.effect ?? 'no Effect: line (unknown)',
    level: toolEffect(facts, address).level,
    script: toolInfo.connector === null ? toolInfo.scriptPath : null,
    connector: toolInfo.connector,
    code: `${closure.length} file${closure.length === 1 ? '' : 's'}, ${closure.reduce((n, f) => n + f.size, 0)} bytes`,
    digest: digestOfTool(facts, address),
    // The narrowest grant whose list would hold the tool, or null where no grant can (attest, unknown, no capability).
    grant: grantOf(toolEffect(facts, address)),
  };
}

/** `<capability> (<level>)` for a tool of a level of the chain that writes a capability, else null. */
function grantOf(eff) {
  return eff.capability !== '' && ['none', 'read', 'local', 'external'].includes(eff.level) ? `${eff.capability} (${eff.level})` : null;
}

/**
 * The cell of the table of coverage for a tool's effect and a door: `L` (test L), `L-address` (test L with the tool's
 * address as subject), `witness` (the run witness alone), `L+witness`, `terminal` or `never`.
 * @param {import('./m/effect.mjs').Effect} eff @param {Door} door
 */
export function coverageCell(eff, door) {
  const idempotent = eff.marks.includes('idempotent');
  if (door === 'test') return eff.level === 'none' || eff.level === 'read' ? 'L' : 'never';
  if (eff.level === 'unknown') return 'L-address';
  if (eff.level === 'attest') return door === 'cli' ? 'terminal' : 'never';
  if (eff.level === 'external' && !idempotent) return door === 'cli' ? 'witness' : 'L+witness';
  return 'L';
}

/**
 * Test L for a tool, with the condition of its cell and X3: the line that lists the tool, or null. A line whose subject
 * is a grant counts only where the cell does not ask for the tool's own address, and, for a tool of a mounted package,
 * only where its prefix is not `*`.
 * @param {any[]} mine the allowance lines of this root @param {string} address @param {string} digest
 * @param {string} cell @param {boolean} packaged
 */
export function listingLine(mine, address, digest, cell, packaged) {
  const own = (l) => l.subject === address;
  const fits = mine.filter((l) => l.pairs.get(address) === digest && (cell !== 'L-address' || own(l)));
  const line = lineListing(fits, address, digest);
  if (line === null) return { line: null, packageRefused: false };
  if (packaged && !own(line) && fits.every((l) => !own(l) && parseGrantSafe(l.subject)?.prefix === '*')) return { line: null, packageRefused: true };
  return { line: own(line) ? line : (fits.find((l) => own(l) || parseGrantSafe(l.subject)?.prefix !== '*') ?? line), packageRefused: false };
}

/** A grant line's subject parsed, or null for a tool's address. */
function parseGrantSafe(subject) {
  try {
    return parseGrant(subject);
  } catch {
    return null;
  }
}

/**
 * The argument of `no allowance`: the tool, and, when a grant line of this root matches its capability with a level
 * at least its own, that grant, its date and `new under grant` or `changed under grant`.
 */
export function noAllowanceArgument(mine, address, eff) {
  for (const l of mine) {
    const g = parseGrantSafe(l.subject);
    if (g === null || !grantCoversEffect(g, eff)) continue;
    return `${address}; grant "${canonicalGrant(g)}", ${l.date}, ${l.pairs.has(address) ? 'changed under grant' : 'new under grant'}`;
  }
  return address;
}

/** Whether a tool lies in a mounted package. */
export function inPackage(facts, address) {
  return packageOfTool(facts, address) !== null;
}

/**
 * What allowed a call, as the member `allowance` of the result of `run`: `{by, subject, date}`. `bytes` or `grant`
 * where a line covered it by test L, with the subject (a grant in canonical form) and the day of that line; `witness`
 * where the run witness alone did, with the witness as subject and no day. The terminal exchange is `attested`, made
 * by the caller.
 * @param {{ subject: string, date: string } | null} line @param {string} witness
 */
export function allowanceOf(line, witness) {
  if (line === null) return { by: 'witness', subject: witness, date: null };
  const g = parseGrantSafe(line.subject);
  return g === null ? { by: 'bytes', subject: line.subject, date: line.date } : { by: 'grant', subject: canonicalGrant(g), date: line.date };
}

/**
 * The bytes of a tool as the disk holds them at this moment: its section, then the digest of each file of its code
 * closure (`absent` for one that cannot be read). Two readings that differ mean a byte of the tool moved between them.
 * @param {string} rootDir @param {any} facts @param {string} address
 */
export function toolBytesNow(rootDir, facts, address) {
  const parts = [sectionOnDisk(rootDir, facts.objects.get(address)) ?? 'absent'];
  for (const f of closureOf(facts, address)) {
    try {
      parts.push(createHash('sha256').update(readRegularBytes(join(rootDir, f.path))).digest('hex'));
    } catch {
      parts.push('absent');
    }
  }
  return parts.join('\n');
}
