// The `next:` lines of an answer and the plain sentences of its state lines (CONCEPTION 4.6, items 1, 3, 5 and 7).
//
// A `next:` line is `{id, text, call}`: an id of the register `next.tsv` in force, the sentence of that id in the
// language of the call (the rows `next <id>` and `next <id> <variant>` of the table of messages), and the call it
// names as a list of the words after `base`, or null. A head line that has a plain sentence (`state <id>`) carries it
// as its member `text`, so that a model relays the sentence and not the label. The ids and the labels are the same
// in every language; only the sentences follow the language.
//
// An id or a line outside its register is a defect of the program: it is thrown, never printed.

import { getData } from './data.mjs';
import { fillMessage, getEnglishMessages } from './messages.mjs';

/** @typedef {{ id: string, text: string, call: string[] | null }} NextLine */

/** @type {{ next: string[], lines: Map<string, Record<string, string>> } | null} */
let _registers = null;

/** The rows in force of a register of the interface with a header line, as objects by the names of its columns. */
function rowsInForce(/** @type {string} */ name) {
  const text = /** @type {string} */ (getData(name));
  const [head, ...rows] = text.split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
  /** @type {Record<string, string>[]} */
  const out = rows.map((cells) => Object.fromEntries(head.map((c, i) => [c, cells[i]])));
  if (out.some((r) => r['withdrawn-in'] === undefined)) throw new Error(`${name}: a row has fewer cells than its header`);
  return out.filter((r) => r['withdrawn-in'] === '');
}

/** The ids of `next.tsv` in their order, and the lines of `lines.tsv`, both in force; read once. */
function registers() {
  if (!_registers) {
    _registers = {
      next: rowsInForce('next.tsv').map((r) => r.id),
      lines: new Map(rowsInForce('lines.tsv').map((r) => [r.id, r])),
    };
  }
  return _registers;
}

// A word of a printed call that needs no quotes in any POSIX or PowerShell shell (CONCEPTION 4.6, item 7: `,` and `@` quoted for PowerShell 5.1/7).
const BARE_WORD = /^[A-Za-z0-9._/=:%+-]+$/;
const CMD_BARE_WORD = /^[A-Za-z0-9._/=:+\\-]+$/;
const PS_STOP_TOKENS = new Set(['--%', '--']);

/** The shell family of printed calls: POSIX outside Windows or under MSYS, cmd under cmd.exe, else PowerShell. */
export function shellFamily(/** @type {Record<string, string | undefined>} */ env = process.env, /** @type {string} */ platform = process.platform) {
  if (env.BASE_SHELL === 'cmd' || env.BASE_SHELL === 'powershell' || env.BASE_SHELL === 'posix') return env.BASE_SHELL;
  if (platform !== 'win32' || Boolean(env.MSYSTEM)) return 'posix';
  // Real Windows 10/11 cmd.exe inherits machine-wide PSModulePath; detect cmd via PROMPT absent PowerShell session vars.
  if (Boolean(env.PROMPT) && !env.POWERSHELL_DISTRIBUTION_CHANNEL && !env.PSExecutionPolicyPreference) return 'cmd';
  return 'powershell';
}

/**
 * Quote one word for Windows `cmd.exe` / Win32 `CommandLineToArgvW` in O(n) with no backtracking regex.
 * Embedded `"` uses `""` (keeping even quote count so `cmd.exe` stays inside quotes and never runs `&`/`|`) and `%`
 * closes quotes around `^%` so `%VAR%` is never expanded while `CommandLineToArgvW` reconstructs the exact literal.
 */
function quoteCmdWord(/** @type {string} */ word) {
  let out = '"';
  let slashes = 0;
  for (const ch of word) {
    if (ch === '\\') {
      slashes++;
    } else if (ch === '"') {
      out += '\\'.repeat(slashes * 2) + '""';
      slashes = 0;
    } else if (ch === '%') {
      out += '\\'.repeat(slashes * 2) + '"^%"';
      slashes = 0;
    } else {
      out += '\\'.repeat(slashes) + ch;
      slashes = 0;
    }
  }
  return `${out}${'\\'.repeat(slashes * 2)}"`;
}

/** One word of a printed call, quoted for the shell family when it holds a character a shell reads. */
export function quoteWord(/** @type {string} */ word, family = shellFamily()) {
  // An argument with a control character enters no call (4.6, item 7): a file so named is announced through `show`.
  if ([...word].some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f)) throw new Error(`a word of a printed call holds a control character: ${JSON.stringify(word)}`);
  if (family === 'cmd') return CMD_BARE_WORD.test(word) ? word : quoteCmdWord(word);
  if (family === 'powershell' && PS_STOP_TOKENS.has(word)) return `'${word}'`;
  if (BARE_WORD.test(word)) return word;
  // PowerShell 5.1/7 treats ASCII `'` and Unicode single quotes U+2018-U+201B as string terminators.
  if (family === 'powershell') return `'${word.replace(/['\u2018\u2019\u201a\u201b]/g, '$&$&')}'`;
  return `'${word.replace(/'/g, "'\\''")}'`;
}

/**
 * The arguments with which `cmd.exe` runs a program and its arguments as the line a person types at its prompt: each
 * word quoted for cmd, the program too, since cmd ends its name at `=`, `,` or `;`; then the whole line between one more
 * pair of quotes, which `/s` takes off. Given to a child with `windowsVerbatimArguments`, so that the runtime quotes
 * none of it again: quoted twice, the line reaches cmd with `\"` around each word and names no program.
 * @param {string[]} words the program, then its arguments
 */
export function cmdExeArguments(words) {
  const [program, ...args] = words;
  if (program === undefined) throw new Error('cmd.exe is given no program to run');
  // The runtime reads the program name with no escape: its backslashes stand as they are, and a path holds no quote.
  if (program.includes('"') || [...program].some((ch) => ch.charCodeAt(0) < 0x20)) throw new Error(`no program is named so: ${JSON.stringify(program)}`);
  const name = `"${program.split('%').join('"^%"')}"`;
  return ['/d', '/v:off', '/s', '/c', `"${[name, ...args.map((w) => quoteWord(w, 'cmd'))].join(' ')}"`];
}

/** The text of a call: `base` and its words, each quoted by one function (CONCEPTION 4.6, item 7). */
export function callText(/** @type {string[]} */ words, family = shellFamily()) {
  return ['base', ...words].map((w, i) => (i === 0 ? w : quoteWord(w, family))).join(' ');
}

/**
 * One `next:` line. Its sentence is the row `next <id>` (or `next <id> <variant>`) with its places filled; `values.call`
 * is filled with the text of `call` when the call is given. `extra` are sentences added after it, already in the
 * language of the call.
 * @param {{ get: (key: string) => string }} catalog
 * @param {string} id
 * @param {{ variant?: string | null, values?: Record<string, string | number>, call?: string[] | null, extra?: string[] }} [opts]
 * @returns {NextLine}
 */
export function nextLine(catalog, id, { variant = null, values = {}, call = null, extra = [] } = {}) {
  if (!registers().next.includes(id)) throw new Error(`the next: id ${id} is no id in force of next.tsv`);
  const filled = { ...values, ...(call !== null && !Object.hasOwn(values, 'call') ? { call: callText(call) } : {}) };
  // The sentences of the register end with no stop: the clauses added after the first are joined by a semicolon.
  const text = [fillMessage(catalog.get(variant === null ? `next ${id}` : `next ${id} ${variant}`), filled), ...extra].join('; ');
  return { id, text, call };
}

/** A `next:` line whose sentence is a text the program already holds in the language of the call (`run-refused`). */
export function nextLineOf(/** @type {string} */ id, /** @type {string} */ text, /** @type {string[] | null} */ call = null) {
  if (!registers().next.includes(id)) throw new Error(`the next: id ${id} is no id in force of next.tsv`);
  return { id, text, call };
}

/**
 * A head entry `{id, label, arguments, text}` of the row `id` of `lines.tsv` (Part 1, I.4.2): its label as the row
 * writes it, placeholders included, the same in every language; `text` is given later, with the language of the call.
 * An id that is no row in force is a defect of the program.
 * @param {string} id @param {Array<string | number>} [args]
 * @returns {{ id: string, label: string, arguments: string[], text: null }}
 */
export function headEntry(id, args = []) {
  const row = registers().lines.get(id);
  if (!row) throw new Error(`the head line ${id} is no line in force of lines.tsv`);
  return { id, label: row.label, arguments: args.map(String), text: null };
}

/**
 * The plain sentence of a head line in the language of the call, or null when its line has none (the English table is
 * the register of the keys). A head line whose id is no line in force of `lines.tsv` is a defect.
 * @param {{ get: (key: string) => string }} catalog @param {string} id
 */
export function stateSentence(catalog, id) {
  if (!registers().lines.has(id)) throw new Error(`the head line ${id} is no line in force of lines.tsv`);
  return getEnglishMessages().has(`state ${id}`) ? catalog.get(`state ${id}`) : null;
}


/**
 * The `next:` lines of an answer in the order of the register, at most four (CONCEPTION 4.6, item 5): `no-base-folder`
 * stands alone; when more than four hold, the line of the operation (`own`) stays and the others keep their order while
 * room remains. Two lines of one id are one: the first.
 * @param {NextLine[]} lines @param {string | null} own
 * @returns {NextLine[]}
 */
export function orderNext(lines, own = null) {
  const order = registers().next;
  const seen = new Set();
  const once = lines.filter((l) => (seen.has(l.id) ? false : (seen.add(l.id), true)));
  const alone = once.find((l) => l.id === 'no-base-folder');
  if (alone) return [alone];
  const sorted = [...once].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  if (sorted.length <= 4) return sorted;
  const mine = sorted.find((l) => l.id === own);
  const others = sorted.filter((l) => l !== mine).slice(0, mine ? 3 : 4);
  return [...others, ...(mine ? [mine] : [])].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}
