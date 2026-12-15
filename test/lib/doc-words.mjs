// The words a page names, held to the words the program has: every call of `base` and every `--option` a page
// writes is an operation of data/operations.tsv or an option of data/options.tsv, every `data/<file>` it cites is a
// file of data/, and no page names a word retired before 2.0 (src/core/hints.mjs) or a witness of a retired form. test/verify-docs.mjs applies it
// to the pages; test/cases/instrument-test-libs.mjs holds it to the input that would fool it.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { retiredWordInfo } from '../../src/core/hints.mjs';
import { isRetiredWitness, WITNESS_DIGITS } from '../../src/core/witness.mjs';
import { GLOBAL_OPTIONS } from '../../src/ops/table.mjs';

/**
 * @typedef {{ operations: Set<string>, options: Map<string, Set<string>>, dataFiles: string[],
 *   source: (rel: string) => string | null, npmScripts: Record<string, string> }} ProgramWords
 * @typedef {{ word: string, why: string }} Fault
 * @typedef {Fault & { line: number }} WordFault
 */

// The programs whose own options a page may write in a call of them: the converter of 1.x folders, and the tools a
// reader of the repository runs. A call of `node` names a script of its own, unless that script is the program.
const OTHER_PROGRAMS = new Set(['base-from-1', 'npm', 'git', 'node']);
const WORD = /^[a-z][a-z0-9-]*$/;
const LONG_OPTION = /(?<![\w-])--[a-z][a-z0-9-]*/g;
// The label of a witness as a page writes it (`v3:...`, `r3:<digest>`).
const WITNESS_LABEL = /(?<![\w-])([a-z]\d):/g;
// A script of the repository named in a line, by its path from the root.
const SCRIPT_PATH = /(?<![\w/.-])(?:scripts|contrib|test|simulations|ui)\/[\w./-]*\.(?:mjs|js|py|sh)\b/g;
const escape = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The rows of a table of data/, in force (an empty `withdrawn-in`). @param {string} root @param {string} file */
function rowsInForce(root, file) {
  const [head, ...rows] = readFileSync(join(root, 'data', file), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  const columns = head.split('\t');
  const withdrawn = columns.indexOf('withdrawn-in');
  if (withdrawn < 0) throw new Error(`data/${file} has no column withdrawn-in`);
  return rows.map((r) => r.split('\t')).filter((cells) => (cells[withdrawn] ?? '') === '').map((cells) => Object.fromEntries(columns.map((c, i) => [c, cells[i] ?? ''])));
}

/**
 * The words of the program: its operations, the options of each (`*` for those of every name), the files of data/
 * by their path under it, and the scripts of the repository a page may name with options of their own.
 * @param {string} root @returns {ProgramWords}
 */
export function programWords(root) {
  const operations = new Set(rowsInForce(root, 'operations.tsv').map((r) => r.name));
  /** @type {Map<string, Set<string>>} */
  const options = new Map();
  for (const r of rowsInForce(root, 'options.tsv')) options.set(r.operation, (options.get(r.operation) ?? new Set()).add(r.option));
  const dataFiles = readdirSync(join(root, 'data'), { recursive: true, encoding: 'utf8' }).map((p) => p.split('\\').join('/'));
  /** @type {Map<string, string | null>} */
  const read = new Map();
  const source = (/** @type {string} */ rel) => {
    if (!read.has(rel)) {
      try {
        read.set(rel, readFileSync(join(root, rel), 'utf8'));
      } catch {
        read.set(rel, null);
      }
    }
    return /** @type {string | null} */ (read.get(rel));
  };
  const npmScripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts;
  return { operations, options, dataFiles, source, npmScripts };
}

/**
 * The code of a page and its prose, line by line: a line of a fenced block is code whole (a line ended by `\` runs
 * on into the next, as the shell reads it), and outside the blocks each code span is code and the rest is prose.
 * Each piece keeps the line it stands on, for the scripts that line names.
 * @param {string} text @returns {{ code: Piece[], prose: Piece[] }}
 * @typedef {{ line: number, text: string, context: string }} Piece
 */
function codeAndProse(text) {
  /** @type {Piece[]} */
  const code = [];
  /** @type {Piece[]} */
  const prose = [];
  let fenced = false;
  /** @type {{ line: number, text: string } | null} */
  let open = null;
  text.split('\n').forEach((line, i) => {
    if (/^\s*```/.test(line)) {
      fenced = !fenced;
      return;
    }
    if (fenced) {
      open = open ? { line: open.line, text: `${open.text} ${line}` } : { line: i + 1, text: line };
      if (!line.endsWith('\\')) {
        const whole = open.text.replace(/\\(?= )/g, '');
        code.push({ line: open.line, text: whole, context: whole });
        open = null;
      }
      return;
    }
    for (const m of line.matchAll(/`([^`\n]+)`/g)) code.push({ line: i + 1, text: m[1], context: line });
    prose.push({ line: i + 1, text: line.replace(/`[^`\n]*`/g, ' '), context: line });
  });
  return { code, prose };
}

/** The options of `operation` and of every name. @param {ProgramWords} words @param {string} operation */
const optionsOf = (words, operation) => new Set([...(words.options.get(operation) ?? []), ...(words.options.get('*') ?? [])]);

/** Whether an option is an option of some name of the program. @param {ProgramWords} words @param {string} option */
const anyOption = (words, option) => [...words.options.values()].some((set) => set.has(option));

/**
 * Whether a script of the repository that `context` names spells `option`: by its path, or as `npm run <name>`,
 * through the command package.json gives that name.
 * @param {ProgramWords} words @param {string} context @param {string} option
 */
function scriptOption(words, context, option) {
  const named = [...context.matchAll(/\bnpm run ([\w:-]+)/g)].map((m) => words.npmScripts[m[1]] ?? '');
  const paths = [context, ...named].flatMap((t) => [...t.matchAll(SCRIPT_PATH)].map((m) => m[0]));
  const spelled = new RegExp(`${escape(option)}(?![\\w-])`);
  return paths.some((p) => spelled.test(words.source(p) ?? ''));
}

/** The fault of a retired word, or null. @param {string} word @param {boolean} isFirstWord */
function retired(word, isFirstWord) {
  const info = retiredWordInfo(word, isFirstWord);
  return info ? `${word} was retired (${info.era}); the program says ${info.replacement}` : null;
}

/** The fault of the word of a call in the place of its operation, if any. @param {ProgramWords} words @param {string} operation */
function operationFaults(words, operation) {
  if (!WORD.test(operation)) return [];
  const gone = retired(operation, true);
  if (gone) return [{ word: operation, why: gone }];
  return words.operations.has(operation) ? [] : [{ word: operation, why: `base ${operation}: no operation of data/operations.tsv` }];
}

/**
 * The fault of one option of a call, if any: an option of `operation` or of every name, or of some name when the call
 * names no operation.
 * @param {ProgramWords} words @param {string} operation @param {string} option @returns {Fault[]}
 */
function optionFaults(words, operation, option) {
  const gone = retired(option, false);
  if (gone) return [{ word: option, why: gone }];
  if (!words.operations.has(operation)) return anyOption(words, option) ? [] : [{ word: option, why: `no option ${option} in data/options.tsv` }];
  return optionsOf(words, operation).has(option) ? [] : [{ word: option, why: `${operation} has no option ${option} in data/options.tsv` }];
}

/**
 * The faults of one call of the program, `tokens` being the words after `base` (or the call itself, when it starts
 * with its operation).
 * @param {ProgramWords} words @param {string[]} tokens @returns {Fault[]}
 */
function callFaults(words, tokens) {
  let i = 0;
  while (i < tokens.length && Object.hasOwn(GLOBAL_OPTIONS, tokens[i])) i += GLOBAL_OPTIONS[/** @type {keyof typeof GLOBAL_OPTIONS} */ (tokens[i])] === 'value' ? 2 : 1;
  const operation = tokens[i] ?? '';
  const options = tokens.slice(i + 1).flatMap((t) => /^--[a-z][a-z0-9-]*/.exec(t) ?? []);
  return [...operationFaults(words, operation), ...options.flatMap((o) => optionFaults(words, operation, o))];
}

/**
 * The faults of one piece of code: each command of it (split at `|`, `&&`, `||` and `;`) is a call of the program
 * (`base`, `node <path>/base.mjs`, or an operation, or a word retired before 2.0, as its first word), a call of
 * another program whose options are its own, or a piece held as prose is.
 * @param {ProgramWords} words @param {Piece} piece @returns {Fault[]}
 */
function codeFaults(words, piece) {
  /** @type {Fault[]} */
  const faults = [];
  for (const command of piece.text.split(/\|\||&&|\||;/)) {
    // `R=$(git ...)` keeps the output of a call in a variable: the call is the command.
    const tokens = command.trim().replace(/^(?:\$\s+)?[A-Z_]+=\$\(/, '').split(/\s+/).filter((t) => t !== '' && t !== '$' && !/^[A-Z_]+=/.test(t));
    const [first = '', second = ''] = tokens;
    if (first === 'base') faults.push(...callFaults(words, tokens.slice(1)));
    else if (first === 'node' && /(?:^|\/)base\.mjs$/.test(second)) faults.push(...callFaults(words, tokens.slice(2)));
    else if (OTHER_PROGRAMS.has(first)) continue;
    else if (WORD.test(first) && (words.operations.has(first) || retiredWordInfo(first, true)?.era === 'pre-2.0')) faults.push(...callFaults(words, tokens));
    else faults.push(...proseFaults(words, { ...piece, text: command }));
    for (const t of tokens) {
      const tool = /^([a-z]+)_write$/.exec(t);
      const gone = tool && retired(tool[1], true);
      if (gone) faults.push({ word: t, why: gone });
    }
  }
  return faults;
}

/**
 * The faults of prose, or of code that calls no program: an option retired, or one that neither the program nor a
 * script its line names has, and `base` followed by a word retired before 2.0.
 * @param {ProgramWords} words @param {Piece} piece @returns {Fault[]}
 */
function proseFaults(words, piece) {
  /** @type {Fault[]} */
  const faults = [];
  for (const [option] of piece.text.matchAll(LONG_OPTION)) {
    const gone = retired(option, false);
    if (gone) faults.push({ word: option, why: gone });
    else if (!anyOption(words, option) && !scriptOption(words, piece.context, option)) faults.push({ word: option, why: `no option ${option} in data/options.tsv, nor in a script the line names` });
  }
  for (const m of piece.text.matchAll(/\bbase\s+([a-z]+)\b/g)) {
    if (retiredWordInfo(m[1], true)?.era === 'pre-2.0') faults.push({ word: m[0], why: /** @type {string} */ (retired(m[1], true)) });
  }
  return faults;
}

/**
 * The witnesses of a text whose form the program retired (src/core/witness.mjs), by their label.
 * @param {string} text @returns {Fault[]}
 */
function witnessFaults(text) {
  return [...text.matchAll(WITNESS_LABEL)]
    .filter((m) => isRetiredWitness(`${m[1]}:${'0'.repeat(WITNESS_DIGITS)}`))
    .map((m) => ({ word: `${m[1]}:`, why: `the witness ${m[1]}: was retired; the program prints v3: for a change and r3: for a call of run` }));
}

/** A path under data/ as a pattern: `<name>` and `*` stand for any part of one name. @param {string} path */
const dataPattern = (path) => new RegExp(`^${path.split(/<[\w-]+>|\*/).map(escape).join('[^/]+')}$`);

/**
 * The files of data/ a text cites that data/ lacks: `data/<path>` anywhere, and a kernel file (`kernel.<...>.md`)
 * named alone in code. A name in angle brackets stands for any name, which one file at least must match.
 * @param {ProgramWords} words @param {string} text @param {boolean} isCode @returns {Fault[]}
 */
function dataFaults(words, text, isCode) {
  const cited = [...text.matchAll(/(?<![\w/.-])(?:\.\.\/)*data\/((?:[\w.<>*-]+\/)*[\w.<>*-]*[\w>*])/g)].map((m) => m[1]);
  if (isCode) for (const m of text.matchAll(/(?<![\w/.-])kernel\.[\w.<>-]*\.md(?![\w.])/g)) cited.push(m[0]);
  return cited.filter((path) => !words.dataFiles.some((f) => dataPattern(path).test(f))).map((path) => ({ word: `data/${path}`, why: `data/${path} is no file of data/` }));
}

/**
 * Every fault of one page, in the order of its lines.
 * @param {ProgramWords} words @param {string} text @returns {WordFault[]}
 */
export function pageWordFaults(words, text) {
  const { code, prose } = codeAndProse(text);
  return [
    ...code.flatMap((piece) => [...codeFaults(words, piece), ...dataFaults(words, piece.text, true), ...witnessFaults(piece.text)].map((f) => ({ line: piece.line, ...f }))),
    ...prose.flatMap((piece) => [...proseFaults(words, piece), ...dataFaults(words, piece.text, false), ...witnessFaults(piece.text)].map((f) => ({ line: piece.line, ...f }))),
  ].sort((a, b) => a.line - b.line);
}
