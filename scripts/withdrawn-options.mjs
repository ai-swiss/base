// The shipped texts that teach an option withdrawn from the program: a kernel, a page of the guide or of docs/, an
// example, the descriptions of the server's tools. An option whose row of suite-interface/options.tsv carries a
// release under `withdrawn-in` is no word of the program; a text that still names it in a call (`base find --rank`)
// teaches an assistant a call that is refused (R01 `unknown word`). The rule counts such calls per file, so that the
// repository never ships one (CP10 decision 9 D). A count is read in a call only, `base <operation> ... --<option>` on
// one line and outside a table cell, since the same spelling is the option of another program elsewhere
// (`base-from-1 --out`, `scripts/bench --play`).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { purgedNames } from './register-rules.mjs';

// The shipped texts: kernels and help, the tables of messages, the root pages, the examples, the guide, the pages of
// docs/, the pages of contrib/, the module that describes the tools of the server, and the program text.
const SHIPPED = [
  /^data\/kernel\.[^/]*\.md$/,
  /^data\/messages-[^/]*\.tsv$/,
  /^data\/help\.[^/]*\.txt$/,
  /^(START-HERE|README)[^/]*\.md$/,
  /^(examples|assets\/guide)\/.*\.(md|json)$/,
  /^docs\/.*\.(md|json)$/,
  /^contrib\/.*\.md$/,
  /^src\/server\/tools\.mjs$/,
  /^specs\/program\.md$/,
];

/**
 * The options that are no word of the program: purged before the first edition (rules/purged-names.tsv), and the
 * rows of suite-interface/options.tsv withdrawn in a later release, `[operation, option]` each.
 * @param {string} root
 */
export function withdrawnOptions(root) {
  const purged = purgedNames(root).filter((p) => p.register === 'options.tsv').map((p) => p.name.split(' '));
  return [...purged, ...withdrawnRows(root)];
}

/** The rows of suite-interface/options.tsv withdrawn in a release: `[operation, option]`. @param {string} root */
function withdrawnRows(root) {
  const lines = readFileSync(join(root, 'suite-interface', 'options.tsv'), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  const head = lines[0].split('\t');
  const at = (/** @type {string} */ name) => {
    const i = head.indexOf(name);
    if (i < 0) throw new Error(`suite-interface/options.tsv has no column ${name}: the rule withdrawn-options cannot read it`);
    return i;
  };
  const [op, option, withdrawn] = [at('operation'), at('option'), at('withdrawn-in')];
  return lines.slice(1).map((l) => l.split('\t')).filter((r) => (r[withdrawn] ?? '') !== '').map((r) => [r[op], r[option]]);
}

const escape = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');

/**
 * The calls of one text that name a withdrawn option: `{ line, operation, option }` for each.
 * @param {string} text @param {string[][]} withdrawn
 */
export function withdrawnCalls(text, withdrawn) {
  const res = withdrawn.map(([operation, option]) => ({
    operation,
    option,
    re: new RegExp(`\\bbase\\s+(?:[^\\s\`|]+\\s+)*?${escape(operation)}\\b[^\`|\\n]*?\\s${escape(option)}(?![\\w-])`, 'g'),
  }));
  /** @type {{ line: number, operation: string, option: string }[]} */
  const out = [];
  text.split('\n').forEach((line, i) => {
    for (const { operation, option, re } of res) {
      const n = [...line.matchAll(re)].length;
      for (let k = 0; k < n; k++) out.push({ line: i + 1, operation, option });
    }
  });
  return out;
}

/**
 * The kernels that data/kernels.tsv marks withdrawn: texts an earlier program wrote into folders, kept byte for byte
 * so that `check` names them (program C.7). No call sends or writes one, so none teaches a call.
 * @param {string} root @returns {Set<string>}
 */
function withdrawnKernels(root) {
  const [head, ...rows] = readFileSync(join(root, 'data', 'kernels.tsv'), 'utf8').split('\n').filter((l) => l !== '').map((l) => l.split('\t'));
  const [file, withdrawn] = ['file', 'withdrawn-in'].map((c) => head.indexOf(c));
  if (file < 0 || withdrawn < 0) throw new Error('data/kernels.tsv has no column file or withdrawn-in: the rule withdrawn-options cannot read it');
  return new Set(rows.filter((r) => (r[withdrawn] ?? '') !== '').map((r) => `data/${r[file]}`));
}

/**
 * The count per shipped file among `files`, the files of the repository; a file with no such call is left out.
 * @param {string} root @param {string[]} files
 */
export function measureWithdrawnOptions(root, files) {
  const withdrawn = withdrawnOptions(root);
  const kept = withdrawnKernels(root);
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const f of files.filter((p) => SHIPPED.some((re) => re.test(p)) && !kept.has(p))) {
    const n = withdrawnCalls(readFileSync(join(root, f), 'utf8'), withdrawn).length;
    if (n > 0) counts.set(f, n);
  }
  return counts;
}

// The register of the elements Studio draws names the calls of the page in the conditions of its rows: a tool by its
// name before `offered` (`run tool offered`, `keep not offered`), or a writing tool as `<operation>_write`. A
// condition that names a withdrawn operation describes a screen that no longer exists.
export const ELEMENTS_REGISTER = 'ui/studio/test/elements.tsv';
const TOOL_IN_CONDITION = /\b([a-z]+)(?:_write\b|(?= (?:tool )?(?:not )?offered\b))/g;

/**
 * The operations that are no word of the program: purged before the first edition (rules/purged-names.tsv), or
 * withdrawn later (a release under `withdrawn-in` of suite-interface/operations.tsv).
 * @param {string} root @returns {Set<string>}
 */
export function withdrawnOperations(root) {
  const purged = purgedNames(root).filter((p) => p.register === 'operations.tsv').map((p) => p.name);
  const lines = readFileSync(join(root, 'suite-interface', 'operations.tsv'), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  const head = lines[0].split('\t');
  const [name, withdrawn] = ['name', 'withdrawn-in'].map((c) => head.indexOf(c));
  if (name < 0 || withdrawn < 0) throw new Error('suite-interface/operations.tsv has no column name or withdrawn-in: the rule withdrawn-options cannot read it');
  const later = lines.slice(1).map((l) => l.split('\t')).filter((r) => (r[withdrawn] ?? '') !== '').map((r) => r[name]);
  return new Set([...purged, ...later]);
}

/**
 * The tools of the conditions of the register of elements that name a withdrawn operation: `{ line, tool }` each.
 * @param {string} text @param {Set<string>} operations
 */
function withdrawnTools(text, operations) {
  return text.split('\n').flatMap((row, i) => {
    if (row.startsWith('#')) return [];
    const condition = row.split('\t')[2] ?? '';
    return [...condition.matchAll(TOOL_IN_CONDITION)].filter((m) => operations.has(m[1])).map((m) => ({ line: i + 1, tool: m[0] }));
  });
}

/**
 * The count of the register of elements, by its path; none when it names no withdrawn operation.
 * @param {string} root @returns {Map<string, number>}
 */
export function measureWithdrawnTools(root) {
  const n = withdrawnTools(readFileSync(join(root, ELEMENTS_REGISTER), 'utf8'), withdrawnOperations(root)).length;
  return new Map(n > 0 ? [[ELEMENTS_REGISTER, n]] : []);
}

/**
 * The calls of one text that name a withdrawn operation, `base <operation>` with only options before it: `{ line,
 * operation }` for each. A text names a withdrawn operation without `base` before it where it says that it is gone.
 * @param {string} text @param {Set<string>} operations
 */
export function withdrawnOperationCalls(text, operations) {
  if (operations.size === 0) return [];
  const re = new RegExp(`\\bbase\\s+(?:-\\S+\\s+(?:[^\\s\`|-]\\S*\\s+)?)*?(${[...operations].map(escape).join('|')})(?![\\w-])`, 'g');
  return text.split('\n').flatMap((line, i) => [...line.matchAll(re)].map((m) => ({ line: i + 1, operation: m[1] })));
}
