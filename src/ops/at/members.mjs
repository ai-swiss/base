// The members of `at` that describe a thing beside its texts (Part 1, I.5.3): its label, title, when value and file,
// the label of a file, its tools, the header keys a harness pre-approves, the free text of the faces above it, and the
// texts of the disk that are not in force. Each reads the facts and the texts of the state in force, but `proposed`,
// which reads the disk.

import { splitRowAddress } from '../../core/facts.mjs';
import { isHarnessFile } from '../../core/inforce.mjs';
import { programSuite } from '../../core/m/program.mjs';
import { show, showHidden } from '../../core/m/show.mjs';
import { facePath } from '../../core/paths.mjs';
import { getFileLines } from '../../core/text.mjs';
import { parseToolInputs } from '../../core/tool-script.mjs';
import { thingAt } from '../find/things.mjs';

// The labels of a file of 3.4, clause 9, which `find` gives in place of its label and `at` gives as `file_label`.
const FILE_LABEL = /^(code of the tool .+|read by a harness, outside BASE)$/;
// Over this many bytes, the free text of a face is given as its heading lines (Part 1, I.5.3).
const FREE_TEXT_BYTES = 4096;

/**
 * What an address names, as the head of an answer of `at` gives it: the label of `kinds.tsv` (a passage, a record and
 * a file are `information`, a row is `table`, an example line has none), the title, the when value, the file, and the
 * label of a file of a tool's code or of a harness.
 * @param {any} stateObj @param {string} address
 * @returns {{ label: string | null, title: string, when: string | null, file: string, file_label: string | null }}
 */
export function headOf(stateObj, address) {
  const facts = stateObj.facts;
  const part = facts.parts.get(address);
  if (part) return { label: 'part', title: part.title ?? '', when: null, file: facePath(address), file_label: null };
  const example = facts.examples.find((/** @type {any} */ e) => e.address === address);
  if (example) return { label: null, title: example.input, when: null, file: example.file, file_label: null };
  const thing = thingAt(stateObj, address);
  if (thing) {
    const fileLabel = FILE_LABEL.test(thing.label) ? thing.label : null;
    // An information file is titled by its path (Part 1, I.5.2, the table of the four fields).
    const whole = thing.kind === 'information' && !address.includes('#');
    return { label: fileLabel ? 'information' : thing.label, title: whole ? address : thing.title, when: thing.when, file: thing.file, file_label: fileLabel };
  }
  const { base, suffix } = splitRowAddress(address);
  const table = suffix ? thingAt(stateObj, base) : null;
  if (table) return { label: 'table', title: table.title, when: null, file: table.file, file_label: null };
  return { label: 'information', title: address, when: null, file: address, file_label: isHarnessFile(address) ? 'read by a harness, outside BASE' : null };
}

/** The label of `kinds.tsv` of what an address names, as `uses` gives it. @param {any} stateObj @param {string} address */
export const labelOf = (stateObj, address) => headOf(stateObj, address).label;

/**
 * A tool as `at` gives it (Part 1, I.5.3): its inputs, its `Effect:` line as written or `unknown`, and the call that
 * runs it, one word `<name>=` per input.
 * @param {any} facts @param {string} address
 */
export function toolEntry(facts, address) {
  const inputs = parseToolInputs(facts, address).map((/** @type {any} */ i) => ({ name: i.name, type: i.type }));
  const effect = (facts.fieldsByAddr.get(address) ?? []).find((/** @type {any} */ f) => f.token === 'Effect');
  return { address, inputs, effect: effect ? effect.value : 'unknown', run: ['run', address, ...inputs.map((/** @type {{ name: string }} */ i) => `${i.name}=`)] };
}

/**
 * The header keys of `suite/harness-keys.tsv` that x carries, each with its value (Part 1, I.5.3).
 * @param {any} facts @param {string} x
 */
export function preApproveOf(facts, x) {
  const keys = new Set(programSuite().harnessKeys);
  return (facts.metasByAddr.get(x) ?? []).filter((/** @type {any} */ m) => keys.has(m.key)).map((/** @type {any} */ m) => ({ key: m.key, value: m.value }));
}

/**
 * The parts from the root down to the part that holds x, by their parents.
 * @param {any} facts @param {string} x
 */
function partsDownTo(facts, x) {
  const down = [];
  /** @type {string | null} */
  let cur = partOf(facts, x);
  while (cur) {
    down.push(cur);
    if (cur === '.') break;
    cur = facts.parts.get(cur)?.parent || null;
  }
  return down.reverse();
}

/** The part that holds x: x itself for a part. @param {any} facts @param {string} x */
function partOf(facts, x) {
  if (facts.parts.has(x)) return x;
  const obj = facts.objects.get(x) ?? facts.objects.get(splitRowAddress(x).base);
  if (obj) return obj.part;
  const example = facts.examples.find((/** @type {any} */ e) => e.address === x);
  if (example) return example.part;
  return facts.partOfPath(x);
}

/**
 * The free text of each face from the root down to x [3.2 Carried text] (Part 1, I.5.3): its lines, or over 4,096
 * bytes its heading lines, with the count of lines shown and in all. A face with no free text gives no entry.
 * @param {any} stateObj @param {string} x
 */
export function freeTextOf(stateObj, x) {
  const facts = stateObj.facts;
  const out = [];
  for (const part of partsDownTo(facts, x)) {
    const face = facePath(part);
    const all = getFileLines(stateObj.files, face) ?? [];
    const lines = facts.frees
      .filter((/** @type {any} */ f) => f.path === face && f.kind === 'text')
      .flatMap((/** @type {any} */ f) => all.slice(f.first - 1, f.last));
    if (lines.length === 0) continue;
    const whole = lines.join('\n');
    const kept = Buffer.byteLength(whole, 'utf8') > FREE_TEXT_BYTES ? lines.filter((/** @type {string} */ l) => /^#{1,6}\s/.test(l)) : lines;
    out.push({ part, text: showHidden(kept.join('\n'), programSuite().identity), shown: kept.length, total: lines.length });
  }
  return out;
}

/**
 * The bytes on the disk of a path of the root, or null. A lookup on the root's disk is given the disk beside the state
 * in force as `disk` (lookup.mjs); a lookup on any other state consults no agreed state, and nothing is proposed.
 * @param {any} stateObj @param {string} path
 */
function diskBytes(stateObj, path) {
  return stateObj.disk?.files?.get(path) ?? null;
}

/**
 * The texts of the disk that are not in force (Part 1, I.5.3, I.7 law 7): for each file of a text of this answer whose
 * bytes on the disk are not those of the state in force, the text of the disk through `show`. Only a state read from
 * the disk has such a text.
 * @param {any} stateObj @param {string[]} paths the files of the texts of the answer
 * @returns {{ path: string, text: string }[]}
 */
export function proposedOf(stateObj, paths) {
  if (stateObj.sourceKind !== 'disk' || !stateObj.rootDir || !stateObj.files) return [];
  const out = [];
  for (const path of [...new Set(paths)]) {
    const inForce = stateObj.files.get(path);
    const disk = diskBytes(stateObj, path);
    if (disk === null || (inForce && Buffer.compare(disk, inForce) === 0)) continue;
    out.push({ path, text: show(disk, '', programSuite().identity) });
  }
  return out;
}
