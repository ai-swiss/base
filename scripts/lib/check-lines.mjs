// What a file of test/ says of itself, read from its text and never by running it: its line `// check: {...}` (`#`
// in a Python file), JSON on one line, and the option holds of each case, written on the line of the call of the case.
// A case holds statements of data/statements.tsv:
//
//   // check: {"kind": "case", "requires": "none", "axes": {"surface": ["cli"]}, "title": {"en": "...", "fr": "..."}}
//   // check: {"kind": "model", "exhaustive": false, "requires": "none", ...}
//   await test('a title', { holds: ['C05', 'B1.M01'] }, async () => {
//
// Each fault is returned with its file and line: a second line `check:`, a line that is no JSON object, a member that
// is no member of the line or of a wrong type, a list of holds on the line of a call that is not a list of quoted ids,
// and a list of statements held on a line that calls no case. A member holds of other data (a ledger row, a fixture),
// which names no statement, is left alone.

/** The members a line `check:` may carry; kind, requires, axes and title for every file, exhaustive for a model
 * (whether its exploration covers every state of its model, or stops at a bound), holds and run for a file whose
 * cases are not declared by calls (a Python file). */
/** @type {Record<string, (v: unknown) => boolean>} */
const MEMBERS = {
  kind: (v) => v === 'case' || v === 'model',
  requires: (v) => typeof v === 'string',
  axes: (v) => isObject(v) && Object.values(v).every(isTextList),
  title: (v) => isObject(v) && Object.keys(v).length > 0 && Object.entries(/** @type {Record<string, unknown>} */ (v)).every(([k, t]) => ['en', 'fr'].includes(k) && typeof t === 'string' && t !== ''),
  exhaustive: (v) => typeof v === 'boolean',
  holds: (v) => isTextList(v),
  run: (v) => isTextList(v) && v.length > 0,
};
// A line of prose that starts with the word check: is no declaration; the declaration opens its JSON object at once.
const LINE = /^[ \t]*(?:\/\/|#) check: (\{.*)$/;
const CALL = /^[ \t]*(?:await[ \t]+)?(?:test|need|promise|probe|runSim)\(/;
const HOLDS = /\bholds:\s*\[/;
const HOLDS_LIST = /\bholds:\s*\[([^\]]*)\]/;
const STATEMENT_ID = /^(?:C\d{2}|B[12]\.[A-Z]\d{2}[a-z]?|P\.[A-Z]\d+)$/;
const QUOTED = /^\s*(?:'([^'\\]+)'|"([^"\\]+)")\s*$/;

/**
 * Whether a character is a control character (a tab, a line break): a string of a line check: is written into one cell
 * of a table, where one would start another cell or another line.
 * @param {string} ch
 */
export const isControl = (ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f;
/** @param {unknown} v @returns {v is Record<string, unknown>} */
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
/** @param {unknown} v @returns {v is string[]} */
const isTextList = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' && x !== '');
/** Every string in a value of JSON, at any depth. @param {unknown} v @returns {string[]} */
const stringsOf = (v) => {
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.flatMap(stringsOf);
  return isObject(v) ? Object.values(v).flatMap(stringsOf) : [];
};

/**
 * @typedef {{ kind?: string, requires?: string, axes?: Record<string, string[]>, title?: Record<string, string>,
 *   exhaustive?: boolean, holds?: string[], run?: string[] }} CheckLine
 * @typedef {{ where: string, what: string }} Fault
 */

/**
 * The line `check:` of a file, or null where it has none.
 * @param {string} rel @param {string} text @param {(where: string, what: string) => void} fault
 * @returns {{ line: number, value: CheckLine } | null}
 */
export function checkLineOf(rel, text, fault) {
  const found = text.split('\n').map((l, i) => ({ m: LINE.exec(l), line: i + 1 })).filter((x) => x.m);
  for (const extra of found.slice(1)) fault(`${rel}:${extra.line}`, `a second line check: (the first stands at line ${found[0].line}); a file declares itself once`);
  if (found.length === 0) return null;
  const { m, line } = found[0];
  const where = `${rel}:${line}`;
  let value;
  try {
    value = JSON.parse(/** @type {RegExpExecArray} */ (m)[1]);
  } catch (err) {
    fault(where, `the line check: is not JSON: ${/** @type {Error} */ (err).message}`);
    return { line, value: {} };
  }
  if (!isObject(value)) {
    fault(where, 'the line check: is no JSON object');
    return { line, value: {} };
  }
  for (const [k, v] of Object.entries(value)) {
    if (!(k in MEMBERS)) fault(where, `${k} is no member of a line check: (they are ${Object.keys(MEMBERS).join(', ')})`);
    else if (!MEMBERS[k](v)) fault(where, `the member ${k} is ${JSON.stringify(v)}, which is not of its form`);
    else if (stringsOf(v).some((s) => [...s].some(isControl))) fault(where, `the member ${k} holds a control character (a tab, a line break): its strings become cells of data/checks.json and data/readings.tsv, one line each`);
  }
  return { line, value: /** @type {CheckLine} */ (value) };
}

/**
 * The statements each case of a file holds, by the line of its call: the option holds, on that line alone.
 * @param {string} rel @param {string} text @param {(where: string, what: string) => void} fault
 * @returns {Map<number, string[]>}
 */
export function holdsOfCalls(rel, text, fault) {
  const out = new Map();
  text.split('\n').forEach((l, i) => {
    if (!HOLDS.test(l) || LINE.test(l)) return;
    const where = `${rel}:${i + 1}`;
    const m = HOLDS_LIST.exec(l);
    const items = m ? m[1].split(',').filter((x, j, all) => x.trim() !== '' || j < all.length - 1) : null;
    const ids = items?.map((x) => QUOTED.exec(x)).map((q) => (q ? q[1] ?? q[2] : null));
    if (!CALL.test(l)) {
      // A member holds of other data (a ledger row, a fixture) names no statement and is no option of a case.
      if (ids?.some((x) => x !== null && STATEMENT_ID.test(x))) fault(where, 'holds: names statements on a line that calls no case; write it in the options of the case, on the line of its call');
      return;
    }
    if (!ids || ids.length === 0 || ids.some((x) => x === null)) fault(where, 'holds: is not a list of one quoted id or more, on the line of the call');
    else out.set(i + 1, /** @type {string[]} */ (ids));
  });
  return out;
}
