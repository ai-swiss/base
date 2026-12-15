// The registry of the statements of BASE, data/statements.tsv: what the release must hold. It is written by hand but
// for its column level, which is computed from the checks of the index that hold each statement; this module reads
// the registry, computes the levels, judges the registry against the index, and writes the column back.

export const STATEMENTS_FILE = 'data/statements.tsv';
export const HEAD = ['id', 'text', 'carrier', 'declared', 'limit_ref', 'level', 'class', 'source', 'vector', 'served_by', 'see', 'also', 'note'];
/** The levels a check can give, lowest first. */
export const LEVELS = ['not measured', 'measured', 'tested', 'proved'];
const DECLARED = ['limit', 'argued'];
const CLASSES = ['robustness', 'scope', 'ring 1', 'ring 2', 'ring 3', 'promise'];
const ID_OF_CLASS = { robustness: /^C\d{2}$/, scope: /^C\d{2}$/, 'ring 1': /^B[12]\.[A-Z]\d{2}[a-z]?$/, 'ring 2': /^B[12]\.[A-Z]\d{2}[a-z]?$/, 'ring 3': /^B[12]\.[A-Z]\d{2}[a-z]?$/, promise: /^P\.[A-Z]\d+$/ };
const LEVEL_AT = HEAD.indexOf('level');

/**
 * @typedef {{ line: number, id: string, declared: string | null, level: string, class: string, cells: string[] }} Statement
 * @typedef {{ id: string, kind: string, holds: string[], run: string[] | null, exhaustive?: boolean, known_failure?: string, verdict?: string }} HeldBy
 * @typedef {(where: string, what: string) => void} Problem
 */

/** The rows of the registry, each with its line, or a problem for each row that is not of its form. @param {string} text @param {Problem} problem */
export function readStatements(text, problem) {
  const lines = text.split('\n');
  const headAt = lines.findIndex((l) => l !== '' && !l.startsWith('#'));
  if (headAt === -1 || lines[headAt] !== HEAD.join('\t')) problem(`${STATEMENTS_FILE}:${headAt + 1}`, `the header is not ${HEAD.join('<TAB>')}`);
  /** @type {Statement[]} */
  const rows = [];
  const seen = new Set();
  lines.forEach((l, i) => {
    if (i <= headAt || l === '' || l.startsWith('#')) return;
    const where = `${STATEMENTS_FILE}:${i + 1}`;
    const cells = l.split('\t');
    if (cells.length !== HEAD.length) return problem(where, `${cells.length} cells, ${HEAD.length} are expected`);
    const [id, , , declared, , level, cls] = cells;
    if (seen.has(id)) problem(where, `the statement ${id} stands twice`);
    seen.add(id);
    if (!CLASSES.includes(cls)) problem(where, `${id}: the class ${JSON.stringify(cls)} is none of ${CLASSES.join(', ')}`);
    else if (!ID_OF_CLASS[/** @type {keyof typeof ID_OF_CLASS} */ (cls)].test(id)) problem(where, `${id} is not the id of a statement of class ${cls}`);
    if (declared !== '-' && !DECLARED.includes(declared)) problem(where, `${id}: declared is ${JSON.stringify(declared)}; only ${DECLARED.join(' and ')} are written, - otherwise`);
    rows.push({ line: i + 1, id, declared: declared === '-' ? null : declared, level, class: cls, cells });
    return undefined;
  });
  return rows;
}

/**
 * The rank a check gives what it holds: none unless it runs and is no known failure; proved only by a model whose
 * exploration is exhaustive, since a bounded one says nothing beyond its bound and tests what it holds. A conversation
 * is played outside the repository: only its reading passed under the rule of its measure measures what it holds, and
 * a trial or a pending one gives nothing.
 * @param {HeldBy} c
 */
function rankOf(c) {
  if (c.kind === 'conversation') return c.verdict === 'measured: pass' ? 1 : 0;
  if (!c.run || c.known_failure) return 0;
  return c.kind === 'model' && c.exhaustive === true ? 3 : 2;
}

/** The level of each statement, computed from the checks that hold it; '-' for a declared one. @param {Statement[]} rows @param {HeldBy[]} checks */
export function levelsOf(rows, checks) {
  const best = new Map();
  for (const c of checks) for (const s of c.holds) best.set(s, Math.max(best.get(s) ?? 0, rankOf(c)));
  return new Map(rows.map((r) => [r.id, r.declared ? '-' : LEVELS[best.get(r.id) ?? 0]]));
}

/**
 * What the index makes wrong in the registry: a check that holds no statement of it, a limit that a check holds, a
 * need or a promise that no check holds.
 * @param {Statement[]} rows @param {(HeldBy & { source: string })[]} checks @param {Problem} problem
 */
export function holdProblems(rows, checks, problem) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const held = new Set();
  for (const c of checks) {
    for (const s of c.holds) {
      held.add(s);
      const r = byId.get(s);
      if (!r) problem(c.source, `${c.id} holds ${s}, which is no statement of ${STATEMENTS_FILE}`);
      else if (r.declared === 'limit') problem(c.source, `${c.id} holds ${s}, which is a limit: a limit is never covered`);
    }
  }
  for (const r of rows.filter((x) => !x.declared && !held.has(x.id) && !['robustness', 'scope'].includes(x.class))) {
    problem(`${STATEMENTS_FILE}:${r.line}`, `the ${r.class === 'promise' ? 'promise' : 'need'} ${r.id} is held by no check: name it in the holds of the check that plays it, or of a conversation that waits for its run`);
  }
}

/** The text of the registry with its column level set to `levels`, every other byte as it was. @param {string} text @param {Map<string, string>} levels */
export function withLevels(text, levels) {
  const lines = text.split('\n');
  const headAt = lines.findIndex((l) => l !== '' && !l.startsWith('#'));
  return lines.map((l, i) => {
    if (i <= headAt || l === '' || l.startsWith('#')) return l;
    const cells = l.split('\t');
    const level = levels.get(cells[0]);
    if (level !== undefined) cells[LEVEL_AT] = level;
    return cells.join('\t');
  }).join('\n');
}
