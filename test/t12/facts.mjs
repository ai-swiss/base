// What T12 reads in the facts of a state: the units that are out, the files they damage (3.1.6), the ways of
// working and parts that are sound, and the delivery lines whose way of working or part is x (3.1.8).

/**
 * @typedef {Array<string | number | null>} Line
 * @typedef {{ kind: string, address: string, code: string, place: string }} OutUnit
 * @typedef {import('./model.mjs').Span} Span
 */

/** @param {string} text @returns {Line[]} */
export const parseFacts = (text) => text.trimEnd().split('\n').map((l) => /** @type {Line} */ (JSON.parse(l)));

/** @param {Line[]} lines @returns {OutUnit[]} */
export const outUnits = (lines) => lines.filter((l) => l[0] === 'out').map((l) => ({
  kind: String(l[1]), address: String(l[2]), code: String(l[3]), place: String(l[4]),
}));

/** @param {string} path @param {string} at */
export const atOrBelow = (path, at) => path === at || path.startsWith(`${at}/`);

/**
 * The files of a state that an out unit damages: an out file; every file at or below an out entry or package; the
 * file that holds an out item (by the lines the generator wrote for it, else by the path of the finding's place).
 * @param {Line[]} lines @param {string[]} paths every path of the state
 * @param {Map<string, Span[]>} spans
 * @returns {Map<string, OutUnit[]>}
 */
export function damagedFiles(lines, paths, spans) {
  /** @type {Map<string, string[]>} */
  const fileOf = new Map();
  for (const [path, list] of spans) for (const s of list) fileOf.set(s.address, [...(fileOf.get(s.address) ?? []), path]);
  /** @type {Map<string, OutUnit[]>} */
  const damaged = new Map();
  const add = (/** @type {string} */ path, /** @type {OutUnit} */ u) => damaged.set(path, [...(damaged.get(path) ?? []), u]);
  for (const u of outUnits(lines)) {
    for (const path of filesOfUnit(u, paths, fileOf)) add(path, u);
  }
  return damaged;
}

/**
 * @param {OutUnit} u @param {string[]} paths @param {Map<string, string[]>} fileOf
 * @returns {string[]}
 */
function filesOfUnit(u, paths, fileOf) {
  if (u.kind === 'file') return [u.address];
  if (u.kind === 'entry' || u.kind === 'package') return paths.filter((p) => atOrBelow(p, u.address));
  if (u.kind !== 'item') return [];
  const known = fileOf.get(u.address);
  if (known) return known;
  const path = /^(.*):\d+$/.exec(u.place)?.[1] ?? /^(.*):\d+$/.exec(u.address)?.[1];
  if (path !== undefined && paths.includes(path)) return [path];
  throw new Error(`test/t12/facts.mjs: the out item ${u.address} (${u.code} at ${u.place}) is in no file the generator wrote; `
    + 'give its kind of thing a span in test/t12/model.mjs');
}

/**
 * The ways of working and parts that are sound and delivery targets: they have a `need` line. A sound target with
 * no `need` line, or a `need` line beside a gap, is a defect of the reader, and is thrown as one.
 * @param {Line[]} lines
 * @returns {Set<string>}
 */
export function soundTargets(lines) {
  const gapped = new Set(lines.filter((l) => l[0] === 'gap').map((l) => String(l[1])));
  const needs = new Set(lines.filter((l) => l[0] === 'need').map((l) => String(l[1])));
  for (const x of needs) {
    if (gapped.has(x)) throw new Error(`test/t12/facts.mjs: ${x} has a need line and a gap line; the reader writes delivery lines for a thing with a gap`);
  }
  const outs = new Set(outUnits(lines).filter((u) => u.kind === 'item').map((u) => u.address));
  const targets = [
    ...lines.filter((l) => l[0] === 'part').map((l) => String(l[1])),
    ...lines.filter((l) => l[0] === 'object' && l[2] === 'way').map((l) => String(l[1])),
  ].filter((x) => !gapped.has(x) && !outs.has(x) && !lines.some((l) => l[0] === 'not-offered' && l[1] === x));
  for (const x of targets) {
    if (!needs.has(x)) throw new Error(`test/t12/facts.mjs: ${x} is sound and a delivery target, and has no need line`);
  }
  return needs;
}

/** Where the way of working or part of each delivery relation stands on its line. */
const X_COLUMN = new Map([['candidate', 2], ['delivered', 2], ['replaced', 2], ['uses', 1], ['need', 1]]);

/**
 * The delivery lines whose way of working or part is x, sorted.
 * @param {Line[]} lines @param {string} x
 * @returns {string[]}
 */
export function deliveryOf(lines, x) {
  return lines.filter((l) => {
    const at = X_COLUMN.get(String(l[0]));
    return at !== undefined && l[at] === x;
  }).map((l) => JSON.stringify(l)).sort();
}
