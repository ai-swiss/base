// Properties that the facts of every state hold, whatever the folder, read by the reader of src/core/m/ alone: the
// reader never throws on a state, reads the same bytes the same way in any order, writes a set of well-formed lines
// whose state line agrees with its findings, gives each finding the form its row of the register gives, puts nothing
// out by a notice (T13), and writes delivery lines for sound things only. Each property returns its violations.

import { readFileSync } from 'node:fs';
import { read } from '../../src/core/m/index.mjs';
import { noState } from '../../src/core/m/program.mjs';

/** @typedef {import('./folders.mjs').Folder} Folder */
/** @typedef {Array<string | number | null>} Line */
/** @typedef {{ property: string, detail: string }} Violation */

/** The rows of the register in force, by code: the forms of the place, the argument and the causes. */
const REGISTER = (() => {
  const lines = readFileSync(new URL('../../suite/codes.tsv', import.meta.url), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  const columns = lines[0].split('\t');
  const at = (/** @type {string} */ name) => {
    const i = columns.indexOf(name);
    if (i < 0) throw new Error(`suite/codes.tsv has no column ${name}; test/m/properties.mjs reads code, unit, place, argument, causes and withdrawn-in`);
    return i;
  };
  /** @type {Map<string, { unit: string, places: string[], argument: string, causes: string[] }>} */
  const rows = new Map();
  for (const cells of lines.slice(1).map((l) => l.split('\t'))) {
    if (cells[at('withdrawn-in')] !== '') continue;
    const causes = cells[at('causes')];
    rows.set(cells[at('code')], { unit: cells[at('unit')], places: cells[at('place')].split(', '), argument: cells[at('argument')], causes: causes === '' ? [] : causes.split(', ') });
  }
  return rows;
})();

const DELIVERY = new Set(['delivered', 'uses', 'need']);
const NONE_RELATIONS = new Set(['base', 'file', 'finding', 'state']);

/** The facts of a folder read in the order given, or the error the reader threw. @param {Folder} f @param {import('../../src/core/m/index.mjs').Suite} suite */
function factsOf(f, suite) {
  try {
    return { facts: read({ files: f.files, other: f.other, dots: f.dots }, suite).facts };
  } catch (e) {
    return { thrown: e instanceof Error ? `${e.name}: ${e.message.split('\n')[0]}` : String(e) };
  }
}

/** The same folder with its files, `other` and `dots` handed over in the reverse order. @param {Folder} f @returns {Folder} */
const reversed = (f) => ({ files: new Map([...f.files].reverse()), other: [...f.other].reverse(), dots: [...f.dots].reverse() });

/** P5 on a state none: its one finding, of unit root, and no line but base, file, finding and state. @param {Line[]} facts @param {Line} state @returns {string[]} */
function noneState(facts, state) {
  const out = [];
  // E222 is of unit `by-place` and puts the folder out as `root` on the root's `BASE:` line (format 3.2, clause 7).
  const all = facts.filter((l) => l[0] === 'finding');
  const unit = REGISTER.get(String(state[2]))?.unit;
  if (all.length !== 1 || all[0][1] !== state[2] || (unit !== 'root' && unit !== 'by-place')) out.push(`P5 ${JSON.stringify(state)} with the findings ${all.map((l) => l[1]).join(' ')}, not its one finding of unit root`);
  const other = facts.find((l) => !NONE_RELATIONS.has(String(l[0])));
  if (other) out.push(`P5 a state none holds the line ${JSON.stringify(other)}`);
  return out;
}

/** P4 and P5: the lines and the state line. @param {Line[]} facts @param {string[]} raw @returns {string[]} */
function shapeAndState(facts, raw) {
  const out = [];
  if (new Set(raw).size !== raw.length) out.push('P4 a line stands twice');
  const states = facts.filter((l) => l[0] === 'state');
  if (facts.filter((l) => l[0] === 'base').length !== 1 || states.length !== 1) return [...out, 'P4 not one base line and one state line'];
  const state = states[0];
  const errors = facts.filter((l) => l[0] === 'finding' && String(l[1]).startsWith('E'));
  const roots = errors.filter((l) => REGISTER.get(String(l[1]))?.unit === 'root');
  if (state[1] === 'valid' && errors.length > 0) out.push(`P5 valid with ${errors.length} error findings`);
  if (state[1] === 'partial') {
    const gaps = new Set(facts.filter((l) => l[0] === 'gap').map((l) => l[1])).size;
    if (state[2] !== errors.length || state[3] !== gaps || roots.length > 0) out.push(`P5 ${JSON.stringify(state)} with ${errors.length} error findings, ${gaps} things with a gap, ${roots.length} of unit root`);
  }
  if (state[1] === 'none') out.push(...noneState(facts, state));
  return out;
}

/** P6: each finding against its row of the register. @param {Line[]} facts @returns {string[]} */
function findingForms(facts) {
  const out = [];
  for (const l of facts.filter((x) => x[0] === 'finding')) {
    const [, code, place, argument] = l.map(String);
    const row = REGISTER.get(code);
    if (!row) { out.push(`P6 ${code} is no code in force`); continue; }
    const forms = row.places.map((p) => (p === 'path:line' ? /:[1-9]\d*$/.test(place) : true));
    if (!forms.some(Boolean)) out.push(`P6 ${code} at ${place}: not of the form ${row.places.join(' or ')}`);
    if (row.argument === 'none' && argument !== '') out.push(`P6 ${code} has the argument ${argument}, and its row names none`);
    if (row.causes.length > 0 && !row.causes.includes(argument)) out.push(`P6 ${code} has the argument ${argument}, no cause of its row`);
  }
  return out;
}

/** P7 and P8: what goes out, the gaps, and the delivery lines. @param {Line[]} facts @returns {string[]} */
function reach(facts) {
  const out = [];
  const findings = new Set(facts.filter((l) => l[0] === 'finding').map((l) => `${l[1]}\n${l[2]}`));
  for (const l of facts.filter((x) => x[0] === 'out' || x[0] === 'gap')) {
    const [code, place] = [l[3], l[4]];
    if (!String(code).startsWith('E')) out.push(`P7 ${JSON.stringify(l)} carries a notice`);
    if (!findings.has(`${code}\n${place}`)) out.push(`P7 ${JSON.stringify(l)} has no finding of its code and place`);
  }
  const gapped = new Set(facts.filter((l) => l[0] === 'gap').map((l) => l[1]));
  for (const l of facts.filter((x) => DELIVERY.has(String(x[0])))) {
    const x = l[0] === 'delivered' ? l[2] : l[1];
    if (gapped.has(x)) out.push(`P8 ${JSON.stringify(l)} for a thing with a gap`);
  }
  if (facts.some((l) => l[0] === 'state' && l[1] === 'valid') && facts.some((l) => ['out', 'gap', 'provisional'].includes(String(l[0])))) out.push('P8 a valid state has an out, gap or provisional line');
  return out;
}

/**
 * The violations of one folder, each with its property: an empty list for a folder that holds every property and
 * for a map that is no state.
 * @param {Folder} f @param {import('../../src/core/m/index.mjs').Suite} suite
 * @returns {string[]}
 */
export function violations(f, suite) {
  if (noState([...f.files.keys()], f.other, f.dots) !== null) return [];
  const first = factsOf(f, suite);
  if ('thrown' in first) return [`P1 the reader threw ${first.thrown}`];
  const again = factsOf(f, suite);
  const out = [];
  if (again.facts !== first.facts) out.push('P2 a second reading gives other bytes');
  if (factsOf(reversed(f), suite).facts !== first.facts) out.push('P3 the reverse order gives other bytes');
  const raw = first.facts.split('\n').filter((l) => l !== '');
  /** @type {Line[]} */
  let facts;
  try {
    facts = raw.map((l) => JSON.parse(l));
  } catch {
    return [...out, 'P4 a line is no JSON'];
  }
  if (!facts.every((l) => Array.isArray(l))) return [...out, 'P4 a line is no array'];
  return [...out, ...shapeAndState(facts, raw), ...findingForms(facts), ...reach(facts)];
}
