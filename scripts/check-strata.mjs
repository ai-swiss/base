#!/usr/bin/env node
// Checks the stratification of the Datalog annex of the format text (Annex C, "Strata and gaps as a Datalog
// program"): the one fenced block whose info string is `datalog`. Plain Node, no dependency.
//
//   node scripts/check-strata.mjs [<file.md>]     default: specs/format.md
//
// The checks: (1) every relation read or written is declared, with its arity; (2) no rule of a stratum reads a
// relation that a later stratum writes; (3) a negated relation is written by an earlier stratum, or by the same
// stratum when no cycle of that stratum's rules passes through the negation; (4) each relation is written by one
// stratum, and a base relation by none; (5) every variable of a rule's head, of a negated atom and of a comparison
// stands in a positive atom of its body. Exit 0 with one line, or exit 1 with one line per violation.

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT = join(ROOT, 'specs', 'format.md');
const TOKEN = /\s+|%[^\n]*|"[^"\n]*"|:-|!=|[=(),.]|\w+/y;

/**
 * @typedef {{ value: string, line: number }} Token
 * @typedef {{ name: string, args: string[], line: number }} Atom
 * @typedef {{ kind: 'atom', negated: boolean, atom: Atom } | { kind: 'compare', args: string[] }} Literal
 * @typedef {{ head: Atom, body: Literal[], stratum: string, line: number }} Rule
 * @typedef {{ name: string, arity: number, stratum: string, base: boolean, line: number }} Declaration
 * @typedef {{ order: string[], declarations: Map<string, Declaration>, rules: Rule[], violations: Array<[number, string]> }} Program
 */

class Refusal extends Error {}

/**
 * The lines of the one `datalog` block, with the line number of the first.
 * @param {string} text
 * @param {string} file
 * @returns {{ first: number, body: string }}
 */
function datalogBlock(text, file) {
  const lines = text.split('\n');
  /** @type {Array<{ first: number, body: string }>} */
  const blocks = [];
  /** @param {string} line @param {string} fence @returns {boolean} */
  const closes = (line, fence) => line.trim().startsWith(fence) && line.trim() === fence[0].repeat(line.trim().length);
  let i = 0;
  while (i < lines.length) {
    const open = /^(`{3,}|~{3,})\s*datalog\s*$/.exec(lines[i]);
    if (open) {
      let end = i + 1;
      while (end < lines.length && !closes(lines[end], open[1])) end += 1;
      if (end === lines.length) throw new Refusal(`${file}:${i + 1}: the datalog block is never closed; close its fence`);
      blocks.push({ first: i + 2, body: lines.slice(i + 1, end).join('\n') });
      i = end;
    }
    i += 1;
  }
  if (blocks.length !== 1) {
    throw new Refusal(`${file}: ${blocks.length} fenced blocks with the info string datalog, where Annex C has exactly one; `
      + 'write the annex as one block');
  }
  return blocks[0];
}

/**
 * The statements of the block, each a list of tokens, cut at each full stop.
 * @param {{ first: number, body: string }} block
 * @param {string} file
 * @returns {Token[][]}
 */
function statements(block, file) {
  /** @type {Token[][]} */
  const all = [];
  /** @type {Token[]} */
  let current = [];
  let line = block.first;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < block.body.length) {
    const at = TOKEN.lastIndex;
    const match = TOKEN.exec(block.body);
    if (!match) throw new Refusal(`${file}:${line}: the character ${JSON.stringify(block.body[at])} is no token of the annex; remove it`);
    const value = match[0];
    if (value === '.') {
      all.push(current);
      current = [];
    } else if (!/^\s|^%/.test(value)) {
      current.push({ value, line });
    }
    line += value.split('\n').length - 1;
  }
  if (current.length > 0) throw new Refusal(`${file}:${current[0].line}: the last statement has no full stop; end it with one`);
  return all;
}

/** Reads one statement token by token, refusing with the line of the token where it stops. */
class Reader {
  /** @param {Token[]} tokens @param {string} file */
  constructor(tokens, file) {
    this.tokens = tokens;
    this.file = file;
    this.at = 0;
  }

  /** @returns {string | undefined} */
  peek() {
    return this.tokens[this.at]?.value;
  }

  /** @param {string} what @returns {never} */
  fail(what) {
    const token = this.tokens[Math.min(this.at, this.tokens.length - 1)];
    throw new Refusal(`${this.file}:${token.line}: ${what} expected at ${JSON.stringify(this.peek() ?? 'the full stop')}; correct the statement`);
  }

  /** @param {string} value */
  expect(value) {
    if (this.peek() !== value) this.fail(`"${value}"`);
    this.at += 1;
  }

  /** @returns {string} */
  term() {
    const value = this.peek();
    if (value === undefined || !/^\w+$|^"/.test(value)) this.fail('a term');
    this.at += 1;
    return /** @type {string} */ (value);
  }

  /** @returns {Atom} */
  atom() {
    const token = this.tokens[this.at];
    if (!token || !/^[a-z]\w*$/.test(token.value)) this.fail('a relation name');
    this.at += 1;
    /** @type {string[]} */
    const args = [];
    if (this.peek() === '(') {
      this.at += 1;
      args.push(this.term());
      while (this.peek() === ',') {
        this.at += 1;
        args.push(this.term());
      }
      this.expect(')');
    }
    return { name: token.value, args, line: token.line };
  }

  /** @returns {Literal} */
  literal() {
    if (this.peek() === 'not') {
      this.at += 1;
      return { kind: 'atom', negated: true, atom: this.atom() };
    }
    const next = this.tokens[this.at + 1]?.value;
    if (next === '!=' || next === '=') {
      const left = this.term();
      this.at += 1;
      return { kind: 'compare', args: [left, this.term()] };
    }
    return { kind: 'atom', negated: false, atom: this.atom() };
  }

  end() {
    if (this.at < this.tokens.length) this.fail('the full stop');
  }
}

/**
 * @param {Program} program
 * @param {Reader} reader
 * @param {string} stratum
 * @param {boolean} base
 */
function declare(program, reader, stratum, base) {
  const atom = reader.atom();
  reader.end();
  const before = program.declarations.get(atom.name);
  if (before) {
    program.violations.push([atom.line, `${atom.name} is declared in stratum ${before.stratum} (line ${before.line}) and again in stratum ${stratum}; a relation is written by one stratum`]);
    return;
  }
  program.declarations.set(atom.name, { name: atom.name, arity: atom.args.length, stratum, base, line: atom.line });
}

/**
 * @param {Program} program
 * @param {Reader} reader
 * @param {string} stratum
 */
function rule(program, reader, stratum) {
  const head = reader.atom();
  /** @type {Literal[]} */
  const body = [];
  if (reader.peek() === ':-') {
    reader.at += 1;
    body.push(reader.literal());
    while (reader.peek() === ',') {
      reader.at += 1;
      body.push(reader.literal());
    }
  }
  reader.end();
  program.rules.push({ head, body, stratum, line: head.line });
}

/**
 * @param {string} text
 * @param {string} file
 * @returns {Program}
 */
function parse(text, file) {
  /** @type {Program} */
  const program = { order: [], declarations: new Map(), rules: [], violations: [] };
  let stratum = '';
  for (const tokens of statements(datalogBlock(text, file), file)) {
    if (tokens.length === 0) throw new Refusal(`${file}: an empty statement (two full stops); remove one`);
    stratum = statement(program, tokens, stratum, file);
  }
  return program;
}

/**
 * Reads one statement into the program, and returns the stratum that the next statement belongs to.
 * @param {Program} program
 * @param {Token[]} tokens
 * @param {string} stratum
 * @param {string} file
 * @returns {string}
 */
function statement(program, tokens, stratum, file) {
  const { value: word, line } = tokens[0];
  if (word === 'strata') {
    if (program.order.length > 0) throw new Refusal(`${file}:${line}: a second strata line; the order is given once`);
    program.order = tokens.slice(1).map((t) => t.value);
    if (program.order.length === 0) throw new Refusal(`${file}:${line}: the strata line names no stratum`);
    return stratum;
  }
  if (word === 'stratum') {
    const opened = tokens[1]?.value ?? '';
    if (tokens.length !== 2 || !program.order.includes(opened)) {
      throw new Refusal(`${file}:${line}: "stratum" names one stratum of the strata line (${program.order.join(' ')})`);
    }
    return opened;
  }
  if (stratum === '') {
    throw new Refusal(`${file}:${line}: a statement before the first "stratum" line; every declaration and rule belongs to a stratum`);
  }
  const reader = new Reader(tokens, file);
  if (word === 'base' || word === 'pred') {
    reader.at = 1;
    declare(program, reader, stratum, word === 'base');
  } else {
    rule(program, reader, stratum);
  }
  return stratum;
}

// -- the checks

/**
 * Checks (1) and (4) on one atom, and returns its declaration when it has one of the same arity.
 * @param {Program} program
 * @param {Atom} atom
 * @returns {Declaration | null}
 */
function declared(program, atom) {
  const declaration = program.declarations.get(atom.name);
  if (!declaration) {
    program.violations.push([atom.line, `${atom.name} is declared in no stratum; declare it with base or pred in the stratum that gives or writes it`]);
    return null;
  }
  if (declaration.arity !== atom.args.length) {
    program.violations.push([atom.line, `${atom.name} has ${atom.args.length} arguments here and ${declaration.arity} in its declaration (line ${declaration.line})`]);
    return null;
  }
  return declaration;
}

/**
 * @param {Program} program
 * @param {Rule} r
 */
function checkHead(program, r) {
  const own = declared(program, r.head);
  if (own?.base) {
    program.violations.push([r.line, `a rule of stratum ${r.stratum} writes ${own.name}, a base relation of stratum ${own.stratum}; a base relation is given by the reader, not written`]);
  } else if (own && own.stratum !== r.stratum) {
    program.violations.push([r.line, `a rule of stratum ${r.stratum} writes ${own.name}, which stratum ${own.stratum} writes; a relation is written by one stratum`]);
  }
}

/**
 * Check (2): no body atom of a rule is written by a later stratum.
 * @param {Program} program
 * @param {Rule} r
 */
function checkReads(program, r) {
  const index = program.order.indexOf(r.stratum);
  for (const literal of r.body) {
    if (literal.kind !== 'atom') continue;
    const read = declared(program, literal.atom);
    if (read && program.order.indexOf(read.stratum) > index) {
      const how = literal.negated ? 'negates' : 'reads';
      program.violations.push([r.line, `a rule of stratum ${r.stratum} ${how} ${read.name}, which the later stratum ${read.stratum} writes`]);
    }
  }
}

/**
 * Check (5): every variable of the head, of a negated atom and of a comparison stands in a positive body atom.
 * @param {Program} program
 * @param {Rule} r
 */
function checkSafety(program, r) {
  const isVariable = (/** @type {string} */ term) => /^[A-Z_]/.test(term);
  const bound = new Set(r.body.flatMap((l) => (l.kind === 'atom' && !l.negated ? l.atom.args : [])).filter(isVariable));
  bound.delete('_');
  /** @param {Literal} l @returns {string[]} */
  const mustBeBound = (l) => {
    if (l.kind === 'compare') return l.args;
    return l.negated ? l.atom.args : [];
  };
  const needed = [...r.head.args, ...r.body.flatMap(mustBeBound)];
  for (const variable of new Set(needed.filter(isVariable))) {
    if (!bound.has(variable)) {
      program.violations.push([r.line, `the variable ${variable} of a rule of ${r.head.name} stands in no positive atom of its body; the rule is not safe`]);
    }
  }
}

/**
 * Check (3): a negation inside one stratum passes through no cycle of that stratum's rules.
 * @param {Program} program
 */
function checkNegation(program) {
  /** @type {Map<string, Set<string>>} */
  const reads = new Map();
  const stratumOf = (/** @type {string} */ name) => program.declarations.get(name)?.stratum;
  for (const r of program.rules) {
    for (const literal of r.body) {
      if (literal.kind !== 'atom' || stratumOf(literal.atom.name) !== r.stratum) continue;
      const set = reads.get(r.head.name) ?? new Set();
      set.add(literal.atom.name);
      reads.set(r.head.name, set);
    }
  }
  /** @param {string} from @param {string} to @returns {boolean} */
  const reaches = (from, to) => {
    const seen = new Set([from]);
    const stack = [from];
    while (stack.length > 0) {
      for (const next of reads.get(/** @type {string} */ (stack.pop())) ?? []) {
        if (next === to) return true;
        if (!seen.has(next)) {
          seen.add(next);
          stack.push(next);
        }
      }
    }
    return false;
  };
  for (const r of program.rules) {
    for (const literal of r.body) {
      if (literal.kind !== 'atom' || !literal.negated || stratumOf(literal.atom.name) !== r.stratum) continue;
      const name = literal.atom.name;
      if (name === r.head.name || reaches(name, r.head.name)) {
        program.violations.push([r.line, `a rule of stratum ${r.stratum} negates ${name}, which depends on ${r.head.name} through rules of the same stratum ${r.stratum}: a negation through a cycle`]);
      }
    }
  }
}

/**
 * The violations of the annex in a text, sorted by line, or the one line of success.
 * @param {string} text
 * @param {string} file
 * @returns {{ ok: boolean, lines: string[] }}
 */
function check(text, file) {
  const program = parse(text, file);
  for (const r of program.rules) {
    checkHead(program, r);
    checkReads(program, r);
    checkSafety(program, r);
  }
  checkNegation(program);
  if (program.violations.length === 0) {
    return { ok: true, lines: [`strata: ${program.declarations.size} predicates in ${program.order.length} strata, stratified`] };
  }
  const sorted = program.violations.slice().sort((a, b) => a[0] - b[0]);
  return { ok: false, lines: [...new Set(sorted.map(([line, sentence]) => `${file}:${line}: ${sentence}`))] };
}

const file = process.argv[2] === undefined ? DEFAULT : resolve(process.argv[2]);
try {
  /** @type {string} */
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    throw new Refusal(`${file}: cannot be read (${/** @type {Error} */ (error).message}); give the path of a format text that holds Annex C`);
  }
  const result = check(text, file);
  for (const line of result.lines) (result.ok ? process.stdout : process.stderr).write(`${line}\n`);
  process.exitCode = result.ok ? 0 : 1;
} catch (error) {
  if (!(error instanceof Refusal)) throw error;
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
