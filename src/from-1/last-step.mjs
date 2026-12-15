// The last step of the converter from line 1 (CONCEPTION 3.3, clause 10): μ on the new folder, and what μ leaves for
// the person. μ writes `Follows:` lines and rewrites the forms it knows; it never touches a `Record:` line, and it
// rewrites no pin. So a `Mounts:` pin of a package whose files μ changed no longer matches (E321), and a record of a
// way of working whose need digest moved predates it (N401). The step counts the records, lists the pins with the
// digest each package now has, and rewrites them only on the person's yes (`--repin`); without it each stays E321,
// loud at every `check`, and a question asks. A carried text that holds neither form leaves both lists empty.

import { programSuite, readState } from '../core/m/program.mjs';
import { Doc } from './doc.mjs';
import { mu } from './mu.mjs';
import { said } from './sentences.mjs';

/**
 * @typedef {string[]} Fact one line of the facts, parsed
 * @typedef {{ face: string, line: number, folder: string, old: string, now: string }} Pin
 */

/** The facts of the folder written, read by JSON.parse as M wrote them in this call. @param {Map<string, Buffer>} files @returns {Fact[]} */
const readFacts = (files) => readState(files).facts.trimEnd().split('\n').filter(Boolean).map((l) => JSON.parse(l));

/** @param {Fact[]} facts */
const findingKeys = (facts) => new Set(facts.filter((f) => f[0] === 'finding').map((f) => JSON.stringify(f)));

/**
 * The pins that no longer match in `facts` and matched in the facts `before`: each `Mounts:` line whose package
 * raises E321 now and did not then, with the line that holds it and the digest the package has now.
 * @param {Set<string>} before @param {Fact[]} facts
 * @returns {Pin[]}
 */
function stalePins(before, facts) {
  const field = (/** @type {string} */ at, /** @type {string} */ token) => facts.find((g) => g[0] === 'field' && g[1] === at && g[2] === token);
  const parts = new Map(facts.filter((f) => f[0] === 'part').map((f) => [f[1], f[f.length - 1]]));
  const holders = new Map(facts.filter((f) => f[0] === 'edge' && f[2] === 'mounts').map((f) => [f[3], f[1]]));
  /** @type {Pin[]} */
  const out = [];
  for (const f of facts) {
    if (f[0] !== 'finding' || f[1] !== 'E321' || before.has(JSON.stringify(f))) continue;
    const pin = field(f[2], 'Pin');
    const holder = holders.get(f[2]);
    const now = parts.get(f[2]);
    if (pin && holder !== undefined && now !== undefined) {
      out.push({ face: holder === '.' ? 'AGENTS.md' : `${holder}/AGENTS.md`, line: Number(pin[4]), folder: f[2], old: pin[3], now });
    }
  }
  return out;
}

/**
 * The pins rewritten to the digests their packages have now, inner packages first: a pin of an outer package holds
 * the bytes of the faces of the packages it holds, so the state is read again after each round. Ends when no pin
 * that matched before is stale, or when a round rewrites nothing.
 * @param {Map<string, Buffer>} files @param {Set<string>} before
 * @returns {{ files: Map<string, Buffer>, pins: Pin[], facts: Fact[] }} `facts` is the reading of `files`
 */
function repinned(files, before) {
  const out = new Map(files);
  /** @type {Pin[]} */
  const pins = [];
  for (let round = 0; round < 64; round++) {
    const facts = readFacts(out);
    const done = stalePins(before, facts).filter((p) => rewriteLine(out, p));
    if (done.length === 0) return { files: out, pins, facts };
    pins.push(...done);
  }
  throw new Error('the pins of the new folder did not settle after 64 rounds');
}

/**
 * One pin rewritten in place on its line; false when the line does not hold the old digest.
 * @param {Map<string, Buffer>} files @param {Pin} pin
 */
function rewriteLine(files, pin) {
  const bytes = files.get(pin.face);
  const doc = bytes ? Doc.of(bytes) : null;
  const text = doc?.lines[pin.line - 1]?.text;
  if (!doc || text === undefined || !text.includes(pin.old)) return false;
  doc.rewrite(pin.line - 1, text.replace(pin.old, pin.now));
  files.set(pin.face, doc.bytes());
  return true;
}

/**
 * μ as the last step, on the files the converter carried.
 * @param {Map<string, Buffer>} carried
 * @param {{ repin: boolean }} answer the person's yes to rewriting the pins
 * @returns {{ files: Map<string, Buffer>, follows: number, records: number,
 *   pins: Array<[string, number, string, string, string, string]>, questions: Array<{ kind: number, after: string, text: import('./sentences.mjs').Said }> }}
 */
export function lastStep(carried, { repin }) {
  const suite = programSuite();
  const before = findingKeys(readFacts(carried));
  // μ reads the N419 notices on the state with its pins renewed: a package whose files μ changes is out by its pin
  // until then, and a link inside it would raise no notice and get no `Follows:` line.
  const converted = mu(carried, [], { suite, read: (files) => repinned(files, before).facts, route: 'n419' });
  const renewed = repinned(converted.files, before);
  const files = repin ? renewed.files : converted.files;
  // A record predates its way of working when the need digest moved, whatever the pins: it is counted on the reading
  // with the pins renewed, where a package μ changed is read and the ways that use it have no gap.
  const records = renewed.facts.filter((f) => f[0] === 'finding' && f[1] === 'N401' && !before.has(JSON.stringify(f))).length;
  const pins = renewed.pins.map((p) => /** @type {[string, number, string, string, string, string]} */ ([p.face, p.line, p.folder, p.old, p.now, repin ? 'yes' : 'no']));
  const questions = repin ? [] : renewed.pins.map((p) => ({
    kind: 12,
    after: p.face,
    text: said('question pin', { package: p.folder, line: p.line, digest: p.now }),
  }));
  return { files, follows: converted.counts.follows, records, pins, questions };
}
