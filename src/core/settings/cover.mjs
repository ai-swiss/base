// The cover test (Part 1 of the program text, I.10, The cover test): can an allow rule of a harness settings file let a
// guarded call run without asking? It never answers "no" where the harness could let one run by the spellings it
// handles, so it over-approximates: when unsure, it covers. It reads the pattern of one rule, the grammar of its row,
// and the register guarded-calls.tsv; it runs no pattern it was given.

/** @typedef {import('./registers.mjs').GuardedCall} GuardedCall */
/** @typedef {{ calls: GuardedCall[], launchers: Set<string>, runners: Set<string> }} Guarded */
/** @typedef {{ notRead: true } | { notRead: false, all: boolean, rows: GuardedCall[] }} Cover */

const ANY = Symbol('any');
const SEPARATORS = new Set(['&&', '||', ';', '|', '|&', '&']);
const OPERATORS = /(\|\||&&|\|&|;|\||(?<![<>])&|\r?\n)/g;
// A redirection, which names a file and never a program: `>x`, `2>&1`, `<in`.
const REDIRECTION = /(\d?[<>]{1,2}&?\d?)/g;
const IS_REDIRECTION = /^\d?[<>]{1,2}&?\d?$/;
// The options of `base` and `git` that take the next word as their value.
const WITH_VALUE = new Set(['-C', '--lang', '--config', '--state', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env', '--super-prefix']);
// A character by which the shell makes a word from something else: such a word may be any word.
const EXPANSION = /[$`(){}?[\]]/;
// A command run inside a word of the segment, wherever it stands.
const SUBSTITUTION = /\$\(|`/;
const EXTENSION = /\.(?:mjs|js|cmd|exe|ps1)$/;

/** @typedef {{ word: string, partial: boolean } | typeof ANY} Item */

/**
 * The items of a pattern: words, partial words (a word cut by a wildcard), the mark ANY, and the separators and
 * redirections as words. A line continuation joins its two lines.
 * @param {string} pattern @param {'star' | 'prefix' | 'prefix-colon'} grammar
 * @returns {Item[]}
 */
function lex(pattern, grammar) {
  const joined = pattern.replace(/\\\r?\n/g, '');
  const text = (grammar === 'prefix-colon' ? joined.replace(/:/g, ' ') : joined).replace(OPERATORS, ' $1 ').replace(REDIRECTION, ' $1 ');
  const words = text.split(/\s+/).filter((w) => w !== '');
  /** @type {Item[]} */
  const items = [];
  words.forEach((w, i) => {
    // A final `:*` is a trailing wildcard of the word before it.
    if (grammar === 'star' && i === words.length - 1 && w.endsWith(':*')) {
      if (w.length > 2) items.push({ word: w.slice(0, -2), partial: false });
      items.push(ANY);
      return;
    }
    const star = w.indexOf('*');
    if (star === -1) items.push({ word: w, partial: false });
    else {
      if (star > 0) items.push({ word: w.slice(0, star), partial: true });
      items.push(ANY);
    }
  });
  if (grammar !== 'star') items.push(ANY);
  return items;
}

/** A word as the shell reads it: its quotes and POSIX/cmd escapes removed. @param {string} w */
const unquoted = (w) => w.replace(/["'\\^]/g, '');

/** Last segment of `text` after `/`, lowercased and without its executable extension. @param {string} text */
const stemOf = (text) => text.slice(text.lastIndexOf('/') + 1).toLowerCase().replace(EXTENSION, '');

/**
 * Candidate base names of a word: read both as a path (`\` as separator, for Windows paths such as `C:\tools\base.exe`)
 * and as an escaped shell word (`\` and `^` removed, for bash `b\ase`, `base\` and cmd.exe `b^ase`).
 * @param {string} w @returns {string[]}
 */
function baseNames(w) {
  const asPath = stemOf(w.replace(/["'\\]/g, (c) => (c === '\\' ? '/' : '')));
  const asEscaped = stemOf(unquoted(w));
  return [...new Set([asPath, asEscaped])].filter((n) => n !== '');
}

/** Whether any candidate base name of `w` stands in `set`. @param {string} w @param {Set<string>} set */
const hasBaseName = (w, set) => baseNames(w).some((n) => set.has(n));

/**
 * The words of a segment before its first ANY, without the redirections and the file each bare one names.
 * @param {Item[]} seg
 * @returns {{ L: { word: string, partial: boolean }[], tail: boolean }}
 */
function wordsOf(seg) {
  const anyAt = seg.indexOf(ANY);
  const before = /** @type {{ word: string, partial: boolean }[]} */ (anyAt === -1 ? seg : seg.slice(0, anyAt));
  const L = [];
  for (let k = 0; k < before.length; k++) {
    if (IS_REDIRECTION.test(before[k].word)) {
      if (/[<>]&?$/.test(before[k].word) && !/&\d+$/.test(before[k].word)) k++;
      continue;
    }
    L.push(before[k]);
  }
  return { L, tail: anyAt !== -1 };
}

/**
 * The index of the first word of L that may name the program, after the launchers, runners, options and assignments
 * at its front, and which of the first two it passed over.
 * @param {{ word: string, partial: boolean }[]} L @param {Guarded} reg
 */
function frontOf(L, reg) {
  let i = 0;
  let launched = false;
  let ran = false;
  for (; i < L.length && !L[i].partial; i++) {
    const { word } = L[i];
    if (hasBaseName(word, reg.launchers)) launched = true;
    else if (hasBaseName(word, reg.runners)) ran = true;
    else if (!word.startsWith('-') && !word.includes('=')) break;
  }
  return { i, launched, ran };
}

/**
 * The rows of the program whose word R names: every row where the first word of R holds an expansion, else those of
 * that word as read, or that start with it when it is partial; with no R, every row where `tail` stands.
 * @param {{ word: string, partial: boolean }[]} L @param {number} i the program @param {GuardedCall[]} ofP @param {boolean} tail
 */
function rowsOfWord(L, i, ofP, tail) {
  /** @type {{ word: string, partial: boolean }[]} */
  const R = [];
  for (let k = i + 1; k < L.length; k++) {
    const x = L[k];
    if (!x.partial && WITH_VALUE.has(unquoted(x.word))) k++;
    else if (!unquoted(x.word).startsWith('-')) R.push(x);
  }
  if (R.length === 0) return tail ? ofP : [];
  const w = R[0];
  if (EXPANSION.test(w.word)) return ofP;
  const word = unquoted(w.word);
  return ofP.filter((r) => (w.partial ? r.word.startsWith(word) : r.word === word));
}

/**
 * What one segment covers: every guarded call, some rows, or none.
 * @param {Item[]} seg @param {Guarded} reg
 * @returns {{ all: boolean, rows: GuardedCall[] }}
 */
function coverSegment(seg, reg) {
  const { L, tail } = wordsOf(seg);
  const none = { all: false, rows: /** @type {GuardedCall[]} */ ([]) };
  const every = { all: true, rows: reg.calls };
  // A command run inside a word, wherever the word stands, can be any command.
  if (seg.some((x) => x !== ANY && SUBSTITUTION.test(x.word))) return every;
  const programs = new Set(reg.calls.map((r) => r.program));
  const front = frontOf(L, reg);
  let { i } = front;
  if (i === L.length) return tail ? every : none;
  // After a launcher or a runner, a later word may name the program: the first that names a guarded one is taken.
  const named = front.launched || front.ran ? L.findIndex((x, k) => k >= i && !x.partial && hasBaseName(x.word, programs)) : -1;
  // A launcher's own words (a duration, a user, a host) leave the program to what follows: a wildcard, a partial word
  // or an expansion there can be any command. A runner names a script or a target of the folder instead.
  if (named === -1 && front.launched && (tail || L.slice(i).some((x) => x.partial || EXPANSION.test(x.word)))) return every;
  if (named !== -1) i = named;
  const first = L[i];
  if (EXPANSION.test(first.word)) return every;
  const names = baseNames(first.word);
  if (first.partial) {
    // `ba*` may be `bash ...`, which runs anything, or `base ...`.
    if (names.some((p) => [...reg.launchers].some((l) => l.startsWith(p)))) return every;
    return { all: false, rows: reg.calls.filter((r) => names.some((p) => r.program.startsWith(p))) };
  }
  const matched = names.filter((p) => programs.has(p));
  if (matched.length === 0) return none;
  const rows = [...new Set(matched.flatMap((p) => rowsOfWord(L, i, reg.calls.filter((r) => r.program === p), tail)))];
  return { all: false, rows: reg.calls.filter((r) => rows.includes(r)) };
}

/**
 * The cover test of one command pattern under a grammar of harness-settings.tsv.
 * @param {string} pattern @param {string} grammar @param {Guarded} reg
 * @returns {Cover}
 */
export function cover(pattern, grammar, reg) {
  if (grammar !== 'star' && grammar !== 'prefix' && grammar !== 'prefix-colon') return { notRead: true };
  /** @type {Item[][]} */
  const segments = [[]];
  for (const item of lex(pattern, grammar)) {
    if (item !== ANY && SEPARATORS.has(item.word)) segments.push([]);
    else /** @type {Item[][]} */ (segments).at(-1)?.push(item);
  }
  // Under the prefix grammars ANY ends the pattern, so every segment but the last ends before it.
  const covered = segments.filter((s) => s.length > 0).map((s) => coverSegment(s, reg));
  if (covered.some((c) => c.all)) return { notRead: false, all: true, rows: reg.calls };
  const rows = [...new Set(covered.flatMap((c) => c.rows))];
  return { notRead: false, all: false, rows: reg.calls.filter((r) => rows.includes(r)) };
}
