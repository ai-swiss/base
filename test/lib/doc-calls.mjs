// Every call of `base` that a page prints, held to the program as a reader who types it would meet it: read by the
// reader of the command line of the program itself (readCommandLine of src/cli.mjs, which runs nothing and writes
// nothing), with a placeholder in the value of an option replaced by a value of its form, and each address of `at`
// held to the kinds that its options take (program §2.7: `--body` takes a part, `--brief` and two or more addresses
// take ways of working). And every refusal, finding code, range of codes, page of the guide and version of Unicode
// that a page names, held to its register: data/refusals.tsv, suite/codes.tsv, the pages of the guide, suite/MANIFEST.
// test/verify-docs.mjs applies it to the pages; test/cases/instrument-test-libs.mjs holds it to the input that would
// fool it.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { readCommandLine } from '../../src/cli.mjs';
import { listGuideEntries } from '../../src/core/data.mjs';
import { RefusalError } from '../../src/core/envelope.mjs';
import { guidePagesNamed } from '../../src/core/hints.mjs';
import { loadState } from '../../src/core/sources.mjs';
import { GUIDE_PROMPT_NAMES } from '../../src/server/additions.mjs';
import { CONVERTER_MESSAGES } from '../../src/from-1/causes.mjs';
import { COMMAND_TABLE, GLOBAL_OPTIONS, OPERATION_TABLE } from '../../src/ops/table.mjs';

/**
 * @typedef {{ line: number, words: string[], span: boolean, synopsis: boolean, context: string }} Call
 * @typedef {{ line: number, word: string, why: string }} Fault
 * @typedef {'part' | 'way' | 'other' | 'any' | null} Kind
 * @typedef {Map<string, Map<string, Kind>>} Folders
 * @typedef {{ refusals: Set<string>, withdrawnRefusals: Set<string>, codes: Map<string, boolean>, guidePaths: string[],
 *   unicodeTables: string[] }} Registers
 */

// A placeholder: words between angle brackets that a reader replaces (`<way>`, `<way of working>`, `<façon-1>`).
const PLACEHOLDER = /<[^<>\n]+>/;
// The words of a placeholder that stand for a way of working or for a part, in the four languages of the pages.
const WAY_PLACEHOLDER = /^(?:other-|autre-)?(?:w|way|way of working|way-of-working|task|façon|façon de travailler|tâche|arbeitsweise|modo di lavorare)(?:[- ]?\d+)?$/i;
const PART_PLACEHOLDER = /^(?:part|partie|teil|parte)(?:[- ]?\d+)?$/i;
// A word of the program: the name of an operation or a command, as the pages write it.
const WORD = /^[a-z][a-z0-9-]*$/;
const NAMES = new Set([...OPERATION_TABLE, ...COMMAND_TABLE].map((op) => op.name));
const OPTIONS = new Set([...OPERATION_TABLE, ...COMMAND_TABLE].flatMap((op) => op.options.map((o) => `--${o.name.replace(/_/g, '-')}`)));
// The fenced blocks whose lines are commands and their output; a block of Markdown holds code spans; any other
// language (`datalog`, `json`, `abnf`) holds no command.
const SHELL_FENCES = new Set(['', 'sh', 'bash', 'shell', 'console', 'zsh', 'text', 'powershell']);

// A value of its form for an option whose value a page writes as a placeholder: the reader of the command line holds
// these values to a form (program §2.4, R01 `form`), and a placeholder stands for a value the reader would type.
const OPTION_SAMPLES = { http: '8080', pin: `sha256:${'0'.repeat(64)}`, write_mode: 'read', subject_header: 'X-Subject', folders: 'name=folder', state: 'disk' };
const WHOLE_OPTIONS = new Set(OPERATION_TABLE.flatMap((op) => op.options.filter((o) => o.whole).map((o) => o.name)));
const REFERENCE_OPTIONS = new Set(OPERATION_TABLE.flatMap((op) => op.options.filter((o) => o.reference).map((o) => o.name)));
// The positional word that `data` and `help` look up, for a placeholder: a name each of them has.
const POSITIONAL_SAMPLES = { data: 'guide/AGENTS.md', help: 'check' };

/** The value of its form that stands for a placeholder in the value of `--<name>`, or null to keep the word. @param {string} name */
function sampleValue(name) {
  if (WHOLE_OPTIONS.has(name)) return '1';
  if (REFERENCE_OPTIONS.has(name)) return 'disk';
  return Object.hasOwn(OPTION_SAMPLES, name) ? OPTION_SAMPLES[/** @type {keyof typeof OPTION_SAMPLES} */ (name)] : null;
}

/** @typedef {{ commands: { words: string[], synopsis: boolean }[], word: string | null, brackets: number, redirected: boolean }} Shell */

/** @param {Shell} s @param {string} text */
const append = (s, text) => {
  s.word = (s.word ?? '') + text;
};

/** The word read so far ends; the target of a redirection is no word. @param {Shell} s */
function endWord(s) {
  if (s.word === null) return;
  if (!s.redirected) s.commands[s.commands.length - 1].words.push(s.word);
  s.redirected = false;
  s.word = null;
}

/** @param {Shell} s */
function endCommand(s) {
  endWord(s);
  s.commands.push({ words: [], synopsis: false });
}

// Each reader takes the sign at `i` if it opens what it reads, and gives the place after it (Infinity: the rest of the
// line holds no word); otherwise undefined, and the next reader is asked.
/** @typedef {(line: string, i: number, s: Shell) => number | undefined} Reader */

/** @type {Reader} */
function singleQuoted(line, i, s) {
  if (line[i] !== "'") return undefined;
  const close = line.indexOf("'", i + 1);
  const stop = close < 0 ? line.length : close;
  append(s, line.slice(i + 1, stop));
  return stop + 1;
}

/** @type {Reader} */
function doubleQuoted(line, i, s) {
  if (line[i] !== '"') return undefined;
  let j = i + 1;
  let text = '';
  while (j < line.length && line[j] !== '"') {
    if (line[j] === '\\' && j + 1 < line.length && '"\\$`'.includes(line[j + 1])) j++;
    text += line[j];
    j++;
  }
  append(s, text);
  return j + 1;
}

/** @type {Reader} */
function escaped(line, i, s) {
  if (line[i] !== '\\' || i + 1 >= line.length) return undefined;
  append(s, line[i + 1]);
  return i + 2;
}

/** @type {Reader} */
function blank(line, i, s) {
  if (!/\s/.test(line[i])) return undefined;
  endWord(s);
  return i + 1;
}

/** A placeholder between angle brackets is one word, spaces included. @type {Reader} */
function bracketed(line, i, s) {
  if (!/^<[^<>\s][^<>\n]*>/.test(line.slice(i))) return undefined;
  const close = line.indexOf('>', i);
  append(s, line.slice(i, close + 1));
  return close + 1;
}

/** @type {Reader} */
function redirection(line, i, s) {
  if (line[i] !== '<' && line[i] !== '>') return undefined;
  const rest = line.slice(i);
  if (rest.startsWith('<<')) return Infinity;
  // `2>` and `2>&1`: the number before the sign is the stream, no word.
  if (s.word !== null && /^\d+$/.test(s.word)) s.word = null;
  endWord(s);
  const sign = /^[<>]+(?:&\d+)?/.exec(rest)?.[0] ?? line[i];
  s.redirected = !sign.includes('&');
  return i + sign.length;
}

/** @type {Reader} */
const comment = (line, i, s) => (line[i] === '#' && s.word === null ? Infinity : undefined);

/** `&&`, `||`, `|`, `;`, `&` and `)` end a command outside the brackets of a synopsis; `$(` opens one. @type {Reader} */
function operator(line, i, s) {
  const sign = (s.brackets === 0 ? /^(?:&&|\|\||[|;&)]|\$\()/ : /^\$\(/).exec(line.slice(i))?.[0];
  if (sign === undefined) return undefined;
  endCommand(s);
  return i + sign.length;
}

/** @type {Reader} */
function bracket(line, i, s) {
  if (line[i] === '[' && s.word === null) {
    s.brackets++;
    s.commands[s.commands.length - 1].synopsis = true;
  } else if (line[i] === ']' && s.brackets > 0) {
    s.brackets--;
  } else {
    return undefined;
  }
  append(s, line[i]);
  return i + 1;
}

const READERS = [singleQuoted, doubleQuoted, escaped, blank, bracketed, redirection, comment, operator, bracket];

/**
 * The commands of one line of shell, each a list of words, as a POSIX shell splits it, with the forms a page writes:
 * a placeholder between angle brackets is one word, spaces included; a redirection and its target, and a comment, are
 * no words; `|`, `||`, `&&`, `;`, `&`, `$(` and `)` end a command. A word that opens with `[` opens an optional part of
 * a synopsis, which runs to its `]`, and a word ended by `...` is repeated: the command is then a synopsis.
 * @param {string} line
 * @returns {{ words: string[], synopsis: boolean }[]}
 */
export function shellCommands(line) {
  /** @type {Shell} */
  const s = { commands: [{ words: [], synopsis: false }], word: null, brackets: 0, redirected: false };
  let i = 0;
  while (i < line.length) {
    let next;
    for (const read of READERS) {
      next = read(line, i, s);
      if (next !== undefined) break;
    }
    if (next === undefined) {
      append(s, line[i]);
      next = i + 1;
    }
    i = next;
  }
  endWord(s);
  for (const command of s.commands) if (command.words.some((w) => /(?:\.\.\.|…)$/.test(w))) command.synopsis = true;
  return s.commands.filter((command) => command.words.length > 0);
}

/**
 * The place of the name of the operation or command among the words after `base`: the first word that is no option of
 * every name and no value of one. -1 when there is none.
 * @param {string[]} words
 */
function nameAt(words) {
  for (let i = 0; i < words.length; i++) {
    if (!Object.hasOwn(GLOBAL_OPTIONS, words[i])) return i;
    if (GLOBAL_OPTIONS[/** @type {keyof typeof GLOBAL_OPTIONS} */ (words[i])] === 'value') i++;
  }
  return -1;
}

/** The place of the program in a command: after a prompt, the variables set for the call and `npx`. @param {string[]} words */
function programAt(words) {
  let i = 0;
  while (i < words.length && (words[i] === '$' || words[i] === '>' || /^[A-Z_][A-Z0-9_]*=/.test(words[i]))) i++;
  return words[i] === 'npx' && words[i + 1] === 'base' ? i + 1 : i;
}

/**
 * The words after the program at `i`, or the words of a code span that starts with the name of an operation; null
 * when the command calls another program.
 * @param {string[]} words @param {number} i @param {boolean} span
 */
function argumentsOf(words, i, span) {
  if (words[i] === 'base') return words.slice(i + 1);
  if (words[i] === 'node' && /(?:^|\/)base\.mjs$/.test(words[i + 1] ?? '')) return words.slice(i + 2);
  const named = span && i === 0 && NAMES.has(words[0]);
  return named && (/^[-<]/.test(words[1] ?? '') || words.some((w) => OPTIONS.has(w))) ? words : null;
}

/**
 * The words after the name of the program in a command that calls it: `base ...`, or `node <path>/base.mjs ...`,
 * after a prompt (`$`, `>`) and variables set for the call; in a code span, also a call written from the name of its
 * operation followed by an option or a placeholder, or holding an option of the program (`at <way> --brief`,
 * `at reception/booking --brief`). Null when the command calls another program, when
 * its first word is no word of the program's form (`base 2.0.0`, a version), or when a word ends with `:`, as in a
 * line the program prints (`base keep commits on <branch>: <first line>`) or a commit message (`base keep: 1 change`).
 * @param {string[]} words @param {boolean} span
 */
function programWordsOf(words, span) {
  const rest = argumentsOf(words, programAt(words), span);
  if (rest === null || rest.some((w) => w.endsWith(':'))) return null;
  const at = nameAt(rest);
  return at < 0 || WORD.test(rest[at]) || PLACEHOLDER.test(rest[at]) ? rest : null;
}

/**
 * The code spans of a line, as CommonMark reads them: a run of backticks opens a span that the next run of as many
 * closes; a run that no run closes is text.
 * @param {string} line
 */
function codeSpans(line) {
  const runs = [...line.matchAll(/`+/g)].map((m) => ({ at: /** @type {number} */ (m.index), size: m[0].length }));
  /** @type {string[]} */
  const spans = [];
  let k = 0;
  while (k < runs.length) {
    const open = runs[k];
    const close = runs.findIndex((r, j) => j > k && r.size === open.size);
    if (close < 0) {
      k++;
    } else {
      spans.push(line.slice(open.at + open.size, runs[close].at));
      k = close + 1;
    }
  }
  return spans;
}

/**
 * Every call of the program in a Markdown text: the commands of each line of a fenced block of shell or of its output
 * that starts with the program (a line ended by `\` runs on into the next, as the shell reads it), and the commands of
 * each code span outside them. A line of output that names a call (`next: base check`) is no command. Each call keeps
 * the line it stands on, which may say the refusal it meets.
 * @param {string} text
 * @returns {Call[]}
 */
export function callsOf(text) {
  /** @type {Call[]} */
  const calls = [];
  const take = (/** @type {number} */ line, /** @type {string} */ source, /** @type {boolean} */ span, /** @type {string} */ context) => {
    // A span that writes the name of an operation after another program (`node prog.mjs check --lane`) is a call of it.
    const other = (/** @type {string[]} */ w) => span && NAMES.has(w[0]) && new RegExp(`\\.(?:mjs|js|py) ${w[0]}\\b`).test(context);
    for (const command of shellCommands(source)) {
      const words = other(command.words) ? null : programWordsOf(command.words, span);
      if (words !== null) calls.push({ line, words, span, synopsis: command.synopsis, context });
    }
  };
  const spans = (/** @type {string} */ line, /** @type {number} */ n) => {
    for (const span of codeSpans(line)) take(n, span.trim(), true, line);
  };
  /** @type {{ marker: string, info: string } | null} */
  let fence = null;
  /** @type {{ line: number, text: string } | null} */
  let open = null;
  text.split('\n').forEach((line, i) => {
    const marker = /^\s*(`{3,}|~{3,})\s*([\w-]*)/.exec(line);
    if (marker && (fence === null || marker[1].startsWith(fence.marker))) {
      fence = fence === null ? { marker: marker[1], info: marker[2].toLowerCase() } : null;
      return;
    }
    if (fence === null) return spans(line, i + 1);
    if (fence.info === 'markdown' || fence.info === 'md') return spans(line, i + 1);
    if (!SHELL_FENCES.has(fence.info)) return;
    open = open ? { line: open.line, text: `${open.text.slice(0, -1)} ${line}` } : { line: i + 1, text: line };
    if (line.endsWith('\\')) return;
    const command = open.text.trim().replace(/^[$>]\s+/, '');
    if (/^(?:[A-Z_][A-Z0-9_]*=\S*\s+)*(?:base|node|npx)\s/.test(command)) take(open.line, command, false, open.text);
    open = null;
  });
  return calls;
}

/**
 * The kind of each address of the facts of a folder: a part, a way of working, or another thing.
 * @param {string} dir
 * @returns {Map<string, Kind>}
 */
export function kindsOf(dir) {
  const state = loadState('disk', { standDir: dir, foundRoot: dir });
  /** @type {Map<string, Kind>} */
  const kinds = new Map();
  for (const { arr } of state.facts.lines) {
    if (arr[0] === 'part') kinds.set(arr[1], 'part');
    else if (arr[0] === 'object') kinds.set(arr[1], arr[2] === 'way' ? 'way' : 'other');
  }
  return kinds;
}

/**
 * The kind an address of a call names: by the word of its placeholder (`<way>`, `<part>`; any other placeholder may
 * name any thing), or in the folders the pages call (a row, `<table>[<keys>]`, is no part and no way of working);
 * null where no folder holds it.
 * @param {string} address @param {Folders} folders
 * @returns {Kind}
 */
function kindOf(address, folders) {
  const placeholder = /^<([^<>]+)>$/.exec(address);
  if (placeholder) {
    if (WAY_PLACEHOLDER.test(placeholder[1])) return 'way';
    return PART_PLACEHOLDER.test(placeholder[1]) ? 'part' : 'any';
  }
  if (PLACEHOLDER.test(address) || /\]$/.test(address)) return 'other';
  for (const kinds of folders.values()) if (kinds.has(address)) return /** @type {Kind} */ (kinds.get(address));
  return null;
}

const KIND_WORDS = { any: 'may name any thing', way: 'names a way of working', part: 'names a part', other: 'names a thing that is no part and no way of working' };

/**
 * The kind the addresses of a call of `at` must name, and the option that asks it; null when any kind will do.
 * @param {Record<string, any>} args @param {number} count
 * @returns {{ needs: Kind, why: string } | null}
 */
function atNeed(args, count) {
  if (args.body) return { needs: 'part', why: '--body takes a part and nothing else' };
  if (args.brief) return { needs: 'way', why: '--brief takes a way of working and nothing else' };
  return count > 1 ? { needs: 'way', why: 'two or more addresses take ways of working and nothing else' } : null;
}

/**
 * What the options of `at` take that the addresses of its call do not name (program §2.7): `--body` a part,
 * `--brief` and two or more addresses a way of working. A placeholder that may name any thing is held to the kind
 * the call needs, so that a page writes `<part>` or `<way>` where an option takes one kind alone.
 * @param {Record<string, any>} args @param {Folders} folders
 * @returns {string[]}
 */
function atFaults(args, folders) {
  const addresses = args.address === null ? [] : [args.address].flat();
  const need = atNeed(args, addresses.length);
  if (need === null) return [];
  const { needs, why } = need;
  // `--body` takes one part, and two or more addresses take ways of working: the two together are refused whatever
  // the addresses name.
  if (args.body && args.brief) return ['--body and --brief cannot stand together (program §2.7, R01 together)'];
  if (args.body && addresses.length > 1) return [`--body takes a part and two or more addresses take ways of working: no call has both (program §2.7, R02 kind)`];
  return addresses.flatMap((address) => {
    const kind = kindOf(address, folders);
    // A page names ways of working of its own story (`finance/billing/issue-invoice`) that no folder holds; a part is
    // a folder, which a page names by `<part>` or in an example, so `--body` on an address of no folder is a fault.
    if (kind === null) return needs === 'part' ? [`${address} names nothing in the folders the pages call: --body takes a part, which a page names as <part> or in an example (program §2.7)`] : [];
    return kind === needs ? [] : [`${address} ${KIND_WORDS[kind]}: ${why} (program §2.7, R02 kind)`];
  });
}

/**
 * The words of a call with each placeholder that stands for the value of an option, or for the name that `data` and
 * `help` look up, replaced by a value of its form.
 * @param {string[]} words
 */
function withSamples(words) {
  const out = [...words];
  for (let i = 0; i + 1 < out.length; i++) {
    const option = /^--([a-z][a-z0-9-]*)$/.exec(out[i]);
    if (option && PLACEHOLDER.test(out[i + 1])) {
      const sample = sampleValue(option[1].replace(/-/g, '_'));
      if (sample !== null) out[i + 1] = sample;
    }
  }
  const at = nameAt(out);
  const sample = at < 0 ? undefined : POSITIONAL_SAMPLES[/** @type {keyof typeof POSITIONAL_SAMPLES} */ (out[at])];
  if (sample) for (let i = at + 1; i < out.length; i++) if (PLACEHOLDER.test(out[i])) out[i] = sample;
  return out;
}

/**
 * Whether the line of a call says the refusal the call meets: its code and its cause (R01 `unknown word`), or, for a
 * refusal of words, the hint it prints (`hint: ...`, or the message of the hint, `hint value`). Such a line shows a
 * refusal on purpose.
 * @param {string} context @param {string} code @param {string} cause
 */
function saysRefusal(context, code, cause) {
  return context.includes(`${code} ${cause}`) || context.includes(`${code} \`${cause}\``) || (code === 'R01' && /hint: |`hint [a-z ]+`/.test(context));
}

/**
 * The faults of one call: the refusal its words meet in the reader of the command line, and for `at` the kinds its
 * options take, unless its line says that refusal. A synopsis (`at <address>... [--body | --brief]`) names forms, not
 * one call: its words are held to the words of the program by test/lib/doc-words.mjs. A code span that names an
 * operation without the argument it needs (`base why`, `base at --brief`) names the operation in prose: only the
 * argument that is missing is let pass.
 * @param {Call} call @param {Folders} folders
 * @returns {Fault[]}
 */
export function callFaults(call, folders) {
  const at = nameAt(call.words);
  if (call.synopsis || (at >= 0 && PLACEHOLDER.test(call.words[at]))) return [];
  const shown = `base ${call.words.join(' ')}`;
  let read;
  try {
    read = readCommandLine(withSamples(call.words));
  } catch (err) {
    if (!(err instanceof RefusalError)) throw err;
    const cause = /** @type {string} */ (err.refusalCause);
    if ((call.span && err.code === 'R01' && cause === 'missing') || saysRefusal(call.context, err.code, cause)) return [];
    const argument = err.argument === null ? '' : `: ${err.argument}`;
    return [{ line: call.line, word: shown, why: `refused: ${err.code} ${cause}${argument}` }];
  }
  if (read.operation !== 'at' || saysRefusal(call.context, 'R02', 'kind')) return [];
  return atFaults(read.arguments, folders).map((why) => ({ line: call.line, word: shown, why }));
}

/** The rows of a table of a register (`#` comments and empty lines left out), as objects by the names of its columns. @param {string} path */
function rowsOf(path) {
  const [head, ...rows] = readFileSync(path, 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  const columns = head.split('\t');
  return rows.map((r) => Object.fromEntries(r.split('\t').map((cell, i) => [columns[i], cell])));
}

/**
 * The registers the pages cite: the refusals in force (code and cause, the program's and the converter's, and the
 * messages whose key opens with a code, `R01 hint`) and those withdrawn, the finding codes with whether each is in
 * force, the paths of the pages of the guide, and the versions of the Unicode tables of the suite.
 * @param {string} root @returns {Registers}
 */
export function docRegisters(root) {
  const refusalRows = rowsOf(join(root, 'data', 'refusals.tsv'));
  const keys = readFileSync(join(root, 'data', 'messages-en.tsv'), 'utf8').split('\n').map((l) => l.split('\t')[0]).filter((k) => /^R0\d /.test(k));
  const refusals = new Set([...refusalRows.filter((r) => !r['withdrawn-in']).map((r) => `${r.code} ${r.cause}`), ...Object.keys(CONVERTER_MESSAGES), ...keys]);
  const withdrawnRefusals = new Set(refusalRows.filter((r) => r['withdrawn-in']).map((r) => `${r.code} ${r.cause}`));
  /** @type {Map<string, boolean>} */
  const codes = new Map(rowsOf(join(root, 'suite', 'codes.tsv')).map((r) => [r.code, !r['withdrawn-in']]));
  const guidePaths = listGuideEntries().map((x) => x.name);
  const unicodeTables = [...readFileSync(join(root, 'suite', 'MANIFEST'), 'utf8').matchAll(/^table \S+ (\d+\.\d+\.\d+)$/gm)].map((m) => m[1]);
  return { refusals, withdrawnRefusals, codes, guidePaths, unicodeTables };
}

const versionKey = (/** @type {string} */ v) => v.split('.').map((n) => n.padStart(4, '0')).join('.');

/**
 * Whether a name is a page of the guide, or a folder of pages, as `base data` reads it (program §3.2, The names of a
 * page of the guide). @param {string} name @param {Registers} reg
 */
function isGuideName(name, reg) {
  const stem = name.replace(/\/$/, '');
  return guidePagesNamed(stem, reg.guidePaths).length === 1 || reg.guidePaths.some((p) => p.startsWith(`${stem}/`));
}

// A name of a page of the guide written alone in a code span (`reading-a-print`), held to the guide where the page
// says it is one (`the guide page <name>`, `la page <name> du guide`) or lists it beside another page of the guide;
// the prompts of the server that open those pages (`decision-sheet`) have names of their own.
const PAGE_NAME = /^[a-z]+(?:-[a-z]+)+\/?$/;

/** @typedef {{ word: string, why: string }} Citation */

/** The refusals a line cites that are not in force. @param {string} line @param {Registers} reg @returns {Citation[]} */
function refusalFaults(line, reg) {
  return [...line.matchAll(/`(R0\d) ([a-zA-Z][\w ]*\w)`|refused: (R0\d) ([a-zA-Z][\w ]*?):|(?<!`)\b(R0\d) `([a-zA-Z][\w ]*\w)`/g)].flatMap((m) => {
    const code = m[1] ?? m[3] ?? m[5];
    const word = `${code} ${m[2] ?? m[4] ?? m[6]}`;
    if (reg.refusals.has(word)) return [];
    const known = [...reg.refusals].filter((r) => r.startsWith(`${code} `)).map((r) => r.slice(4));
    const what = reg.withdrawnRefusals.has(word) ? 'a withdrawn refusal' : 'no refusal of data/refusals.tsv';
    return [{ word, why: `${what}; ${code} is ${known.join(', ')}` }];
  });
}

/** The finding codes and ranges of codes a line cites that suite/codes.tsv does not hold in force. @param {string} line @param {Registers} reg @returns {Citation[]} */
function codeFaults(line, reg) {
  const ranges = [...line.matchAll(/\b([EN]\d{3})(?:`?\s*(?:\.\.|to|à|bis|a)\s*`?|–|-)([EN]?\d{3})\b/g)].flatMap((m) => {
    const last = /^\d/.test(m[2]) ? `${m[1][0]}${m[2]}` : m[2];
    return [m[1], last].filter((end) => reg.codes.get(end) !== true).map((end) => ({ word: `${m[1]}..${last}`, why: `${end} is ${reg.codes.has(end) ? 'withdrawn' : 'no code'} in suite/codes.tsv` }));
  });
  const single = [...line.matchAll(/(?<![\w/.-])([EN][1-9]\d{2})(?!\w)/g)]
    .filter((m) => !reg.codes.has(m[1]) && !line.includes(`${m[1]} is not assigned`))
    .map((m) => ({ word: m[1], why: 'no code of suite/codes.tsv' }));
  return [...ranges, ...single];
}

/** Whether a code span is a path of the guide, `guide/<path>`, with or without a `#` fragment; the path, or null. @param {string} span */
function guidePathOf(span) {
  const [path, fragment, ...more] = span.split('#');
  const fragmentFits = fragment === undefined || /^[\w-]+$/.test(fragment);
  return /^guide\/[\w./-]*$/.test(path) && fragmentFits && more.length === 0 ? path : null;
}

/** The pages of the guide a line cites that the guide lacks. @param {string} line @param {Registers} reg @returns {Citation[]} */
function guideFaults(line, reg) {
  const found = [...line.matchAll(/`([^`\n]+)`/g)];
  const missing = { why: 'no page of the guide (base data guide)' };
  const paths = found.map((m) => guidePathOf(m[1])).flatMap((path, k) => (path !== null && !isGuideName(path, reg) ? [{ word: found[k][1], ...missing }] : []));
  const page = (/** @type {RegExpMatchArray | undefined} */ m) => m !== undefined && PAGE_NAME.test(m[1]) && isGuideName(m[1], reg);
  const end = (/** @type {RegExpMatchArray} */ m) => /** @type {number} */ (m.index) + m[0].length;
  const listed = (/** @type {RegExpMatchArray} */ a, /** @type {RegExpMatchArray} */ b) => /^(?:,\s*|\s+(?:and|et|und|e)\s+|,\s+(?:and|et)\s+)$/.test(line.slice(end(a), b.index));
  const beside = (/** @type {number} */ k) => (page(found[k - 1]) && listed(found[k - 1], found[k])) || (page(found[k + 1]) && listed(found[k], found[k + 1]));
  const said = (/** @type {RegExpMatchArray} */ m) => /\bguide page\s*$|\bpage\s*$/i.test(line.slice(0, m.index)) || /^\s*du guide\b/.test(line.slice(end(m)));
  const names = found.filter((m, k) => (beside(k) || said(m)) && PAGE_NAME.test(m[1]) && !isGuideName(m[1], reg) && !GUIDE_PROMPT_NAMES.includes(m[1]));
  return [...paths, ...names.map((m) => ({ word: m[1], ...missing }))];
}

/** The versions of Unicode a line says of the tables of the suite other than "through" the latest. @param {string} line @param {Registers} reg @returns {Citation[]} */
function unicodeFaults(line, reg) {
  const latest = reg.unicodeTables.reduce((a, b) => (versionKey(a) > versionKey(b) ? a : b));
  return [...line.matchAll(/Unicode (\d+\.\d+\.\d+)([^.;\n]{0,40})/g)].flatMap((m) => {
    const before = line.slice(0, m.index);
    const ofTables = /\btables?\b/.test(m[2]) || /\btables? (?:de caractères )?$/.test(before);
    if (!ofTables || (/(?:through|jusqu'à|bis|fino a)\s*$/.test(before) && m[1] === latest)) return [];
    return [{ word: `Unicode ${m[1]}`, why: `the tables of the suite are of Unicode ${[...new Set(reg.unicodeTables)].join(' and ')} (suite/MANIFEST): say "Unicode through ${latest}"` }];
  });
}

/**
 * The citations of a page that its registers do not hold: a refusal `R0n <cause>` that is not in force (in a code
 * span, after `refused:`, or as R0n `<cause>`); a finding code that suite/codes.tsv lacks (unless its line says it is
 * not assigned); a range of finding codes whose ends are not both in force; a page of the guide (`guide/<path>`, with
 * or without a `#` fragment, or a name of a page alone where the page says it is one) that the guide lacks; and a
 * version of Unicode said of the tables of the suite other than the one through which they reach (suite/MANIFEST).
 * @param {string} text @param {Registers} reg
 * @returns {Fault[]}
 */
export function registerFaults(text, reg) {
  return text.split('\n').flatMap((line, i) =>
    [refusalFaults, codeFaults, guideFaults, unicodeFaults].flatMap((faultsOf) => faultsOf(line, reg)).map((c) => ({ line: i + 1, ...c }))
  );
}
