// Reads and runs the Datalog annex of the format text ("Strata and gaps as a Datalog program"), so that the
// exhaustive search of T12 runs on the annex itself and not on a second statement of it. The program is the one
// fenced block whose info string is `datalog`. It is run stratum by stratum in the order of its `strata` line; inside
// a stratum, the relations it writes are computed in the order of their dependencies, each group of mutually
// recursive relations to a fixed point. The annex is stratified (scripts/check-strata.mjs checks it), so a negated
// relation is complete before any rule reads it; this file refuses a program where that does not hold.

/**
 * @typedef {{ name: string, args: string[] }} Atom
 * @typedef {{ kind: 'pos' | 'neg', atom: Atom } | { kind: 'ne', args: [string, string] }} Literal
 * @typedef {{ head: Atom, body: Literal[], stratum: string, text: string }} Rule
 * @typedef {{ order: string[], arity: Map<string, number>, base: Set<string>, writer: Map<string, string>, rules: Rule[] }} Program
 * @typedef {Map<string, Rel>} Db
 */

/** One relation: its tuples, a set of their keys, and an index of the tuples by the value at each position. */
export class Rel {
  /** @param {number} arity */
  constructor(arity) {
    this.arity = arity;
    /** @type {string[][]} */
    this.tuples = [];
    /** @type {Set<string>} */
    this.keys = new Set();
    /** @type {Array<Map<string, string[][]>>} */
    this.index = Array.from({ length: arity }, () => new Map());
  }

  /** @param {string[]} t @returns {boolean} whether the tuple is new */
  add(t) {
    const key = t.join('\u0000');
    if (this.keys.has(key)) return false;
    this.keys.add(key);
    this.tuples.push(t);
    t.forEach((v, i) => {
      const list = this.index[i].get(v);
      if (list) list.push(t);
      else this.index[i].set(v, [t]);
    });
    return true;
  }

  /** @param {string[]} t */
  has(t) {
    return this.keys.has(t.join('\u0000'));
  }
}

const TOKEN = /\s+|%[^\n]*|"[^"\n]*"|:-|!=|[(),.]|\w+/y;

/**
 * The text of the one `datalog` block of a Markdown text, or the whole text when it holds no fence (a bare program).
 * @param {string} text @param {string} file
 */
function block(text, file) {
  const parts = text.split(/^```datalog[ \t]*$/m);
  if (parts.length === 1 && !/^```/m.test(text)) return text;
  if (parts.length !== 2) throw new Error(`${file}: ${parts.length - 1} blocks \`\`\`datalog where the annex has one`);
  const end = parts[1].search(/^```[ \t]*$/m);
  if (end < 0) throw new Error(`${file}: the datalog block is never closed`);
  return parts[1].slice(0, end);
}

/** @param {string} body @param {string} file @returns {string[][]} the statements, each a list of tokens */
function statements(body, file) {
  /** @type {string[][]} */
  const all = [];
  /** @type {string[]} */
  let current = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < body.length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(body);
    if (!m) throw new Error(`${file}: the character ${JSON.stringify(body[at])} is no token of the annex`);
    if (m[0] === '.') {
      all.push(current);
      current = [];
    } else if (!/^\s|^%/.test(m[0])) {
      current.push(m[0]);
    }
  }
  if (current.length > 0) throw new Error(`${file}: the last statement has no full stop`);
  return all;
}

/**
 * A term as the rules hold it: a variable as written, `_` as a fresh variable, a constant behind a quote.
 * @param {string} a @param {() => string} fresh
 */
function term(a, fresh) {
  if (a === '_') return fresh();
  if (a.startsWith('"')) return `'${a.slice(1, -1)}`;
  return /^[A-Z]/.test(a) ? a : `'${a}`;
}

/**
 * Reads one atom from the tokens of a statement.
 * @param {string[]} t @param {{ at: number }} pos @param {() => string} fresh
 * @returns {Atom}
 */
function atom(t, pos, fresh) {
  const name = t[pos.at++];
  /** @type {string[]} */
  const args = [];
  if (t[pos.at] !== '(') return { name, args };
  do {
    pos.at += 1;
    args.push(term(t[pos.at++], fresh));
  } while (t[pos.at] === ',');
  if (t[pos.at++] !== ')') throw new Error(`a closing bracket expected in ${t.join(' ')}`);
  return { name, args };
}

/**
 * The program of an annex. A constant is written with a leading quote in the rules (`'E101`, `'g1`), a variable
 * with its capital letter.
 * @param {string} text @param {string} file
 * @returns {Program}
 */
export function parseProgram(text, file) {
  /** @type {Program} */
  const p = { order: [], arity: new Map(), base: new Set(), writer: new Map(), rules: [] };
  let stratum = '';
  let n = 0;
  const fresh = () => `_${n++}`;
  for (const t of statements(block(text, file), file)) {
    if (t[0] === 'strata') p.order = t.slice(1);
    else if (t[0] === 'stratum') stratum = t[1];
    else if (t[0] === 'base' || t[0] === 'pred') {
      const a = atom(t, { at: 1 }, fresh);
      p.arity.set(a.name, a.args.length);
      if (t[0] === 'base') p.base.add(a.name);
      else p.writer.set(a.name, stratum);
    } else {
      p.rules.push(rule(t, stratum, fresh));
    }
  }
  for (const r of p.rules) {
    if (p.writer.get(r.head.name) !== r.stratum) throw new Error(`${file}: a rule of stratum ${r.stratum} writes ${r.head.name}, which is no relation of that stratum`);
  }
  return p;
}

/** @param {string[]} t @param {string} stratum @param {() => string} fresh @returns {Rule} */
function rule(t, stratum, fresh) {
  const pos = { at: 0 };
  const head = atom(t, pos, fresh);
  /** @type {Literal[]} */
  const body = [];
  if (t[pos.at] === ':-') {
    pos.at += 1;
    for (;;) {
      if (t[pos.at] === 'not') {
        pos.at += 1;
        body.push({ kind: 'neg', atom: atom(t, pos, fresh) });
      } else if (t[pos.at + 1] === '!=') {
        body.push({ kind: 'ne', args: [t[pos.at], t[pos.at + 2]] });
        pos.at += 3;
      } else {
        body.push({ kind: 'pos', atom: atom(t, pos, fresh) });
      }
      if (pos.at >= t.length) break;
      if (t[pos.at++] !== ',') throw new Error(`a comma expected in ${t.join(' ')}`);
    }
  }
  return { head, body, stratum, text: t.join(' ') };
}
