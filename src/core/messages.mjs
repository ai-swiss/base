// The messages of the program: the English tables, a translated table laid over them, and the filling of a
// message's places with values (program §7.4, Messages).

import { readRegularUtf8 } from './fsport.mjs';
import { dataNames, getData } from './data.mjs';
import { sha256Prefixed } from './hash.mjs';
import { cmpBytes } from './order.mjs';

// A place of a message (program §7.4): a lower-case name between braces. The one pattern of a place, for listing the
// places of a message and for filling them.
const PLACE_RE = /\{([a-z][a-z0-9_]*)\}/g;

// The tables of messages follow one rule: `messages-<language>.tsv` holds every message the program prints in that
// language (codes, refusal causes, hints, remarks, the plain sentences of state lines, the sentences of `next:` lines).
// The English table is the register of keys; a table of another language that the program ships is laid over it as
// a table named in the configuration is. Studio's copy has its own tables, `messages-studio.<language>.tsv`, which a
// translated table may hold too.
const PROGRAM_TABLES = ['messages-en.tsv'];
const ENGLISH_TABLES = [...PROGRAM_TABLES, 'messages-studio.en.tsv'];

const _tables = new Map();

/**
 * One English table, read once: code -> message. Its one rule: an empty line and a line that starts with `#` are no
 * message, and every other line is a code that is not empty, a tab, and the message. A line of another form is a
 * defect of the data, refused with its table and line.
 */
function englishTable(name) {
  if (!_tables.has(name)) {
    const table = new Map();
    getData(name).split('\n').forEach((line, i) => {
      if (line === '' || line.startsWith('#')) return;
      const cells = line.split('\t');
      if (cells.length !== 2 || cells[0] === '') throw new Error(`${name} line ${i + 1}: expected <code> TAB <message>`);
      table.set(cells[0], cells[1]);
    });
    _tables.set(name, table);
  }
  return _tables.get(name);
}

let _enMessages = null;

/**
 * code -> English message, from the two English tables of the program's messages, read once. The answer reads the
 * one map the process holds and cannot change it: it has `get` and `has`, and no `set`.
 */
export function getEnglishMessages() {
  if (!_enMessages) {
    const map = new Map();
    for (const name of PROGRAM_TABLES) for (const [code, msg] of englishTable(name)) map.set(code, msg);
    _enMessages = Object.freeze({ get: (code) => map.get(code), has: (code) => map.has(code) });
  }
  return _enMessages;
}

// Every code the program prints has its English message (program §7.4): a code with none is a defect of the program,
// and is never printed in the place of its message.
function englishMessage(en, code) {
  const msg = en.get(code);
  if (msg === undefined) throw new Error(`the code ${code} has no message in the English tables`);
  return msg;
}

/**
 * The table of messages of a call, one shape for every language: `get(code)` gives the message of the translation
 * where it has one, else the English message, followed by ` [en]` when the language of the call is not English;
 * `isFallback(code)` says whether `get` gave the English message with ` [en]`, which never happens in English.
 * @param {string} [lang] @param {Map<string, string> | null} [overlayMap]
 */
export function createMessageCatalog(lang = 'en', overlayMap = null) {
  const en = getEnglishMessages();
  const translated = (code) => overlayMap !== null && overlayMap.has(code);
  return {
    lang,
    get(code) {
      if (translated(code)) return overlayMap.get(code);
      if (lang === 'en') return englishMessage(en, code);
      return `${englishMessage(en, code)} [en]`;
    },
    /** True when the message of `code` is the English one, printed with ` [en]` after it (program §7.4). */
    isFallback(code) {
      return !translated(code) && lang !== 'en' && en.has(code);
    },
  };
}

/** The languages whose table of messages the program ships, English first: each `messages-<language>.tsv` it carries. */
export function shippedLanguages() {
  return ['en', ...dataNames().map((n) => /^messages-([a-z]{2,3}(?:-[A-Za-z0-9]+)*)\.tsv$/.exec(n)?.[1]).filter((l) => l !== undefined && l !== 'en').sort(cmpBytes)];
}

/**
 * The table a language the program ships lays over the English tables, read from its data file, and whether it is
 * current. A shipped table that its own rules refuse is a defect of the build, thrown naming its file and line.
 * @param {string} lang @returns {{ map: Map<string, string>, state: string }}
 */
export function shippedOverlay(lang) {
  const res = loadMessageOverlayText(getData(`messages-${lang}.tsv`));
  const { map, state } = res;
  if (!res.ok || !map || !state) throw new Error(`messages-${lang}.tsv line ${res.line}: ${res.reason}`);
  return { map, state };
}

/** The places of a message (program §7.4): each `{name}`, a lower-case name between braces, sorted, each once. */
export function messagePlaces(msg) {
  return [...new Set(Array.from(String(msg).matchAll(PLACE_RE), (m) => m[0]))].sort(cmpBytes);
}

/**
 * Fill the places of a message from an object of values. Each value is a string or a number: a place with no value,
 * or with a value of another kind (undefined, null, an object), is a defect, never printed as `undefined`, `null` or
 * `[object Object]`.
 */
export function fillMessage(msg, values = {}) {
  return String(msg).replace(PLACE_RE, (whole, name) => {
    if (!Object.hasOwn(values, name)) throw new Error(`message place {${name}} has no value`);
    const value = values[name];
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new Error(`message place {${name}} has a value that is no string and no number: ${value === null ? 'null' : typeof value}`);
    }
    return String(value);
  });
}

let _registers = null;
/** code -> name of the English table that holds it, with the message of each code and the digest of each table. */
function getEnglishRegisters() {
  if (!_registers) {
    const byCode = new Map();
    const digests = new Map();
    for (const name of ENGLISH_TABLES) {
      digests.set(name, sha256Prefixed(Buffer.from(getData(name), 'utf8')));
      for (const [code, message] of englishTable(name)) byCode.set(code, { table: name, message });
    }
    _registers = { byCode, digests };
  }
  return _registers;
}

/**
 * Read a table of messages named under `messages` in the configuration (program §7.4).
 * Refused (ok false, with the number of the first refused line) when it cannot be read, a line is not
 * `<code> TAB <message>`, a code stands twice or is in no English table, or a message does not keep
 * exactly the places of the English message of its code. A line that starts with `#` is no message;
 * the lines `# source sha256:<digest> [<name>]` decide whether the table is current or stale.
 */
export function loadMessageOverlayFile(filePath) {
  let raw;
  try {
    raw = readRegularUtf8(filePath);
  } catch {
    return { ok: false, reason: 'read', line: null };
  }
  return loadMessageOverlayText(raw);
}

/**
 * A table of messages laid over the English one, from its text: the rules of loadMessageOverlayFile, which reads its
 * file and calls this; the tables the program ships are read here from their data.
 * @param {string} raw
 */
function loadMessageOverlayText(raw) {
  const { byCode, digests } = getEnglishRegisters();
  const map = new Map();
  const held = new Set(); // English tables whose codes this table holds
  const sources = []; // { digest, name|null }
  const lines = raw.split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;
    if (line.startsWith('#')) {
      const m = /^# source (sha256:[0-9a-f]{64})(?: (\S+))?$/.exec(line);
      if (m) sources.push({ digest: m[1], name: m[2] ?? null });
      else if (line.startsWith('# source')) sources.push({ digest: null, name: null });
      continue;
    }
    const parts = line.split('\t');
    // A line of a table ends at one line feed: a carriage return would be printed inside the message, so the table
    // is refused (program §7.4, Messages).
    if (parts.length !== 2 || !parts[0] || line.includes('\r')) return { ok: false, reason: 'format', line: lineNo };
    const en = byCode.get(parts[0]);
    if (!en) return { ok: false, reason: 'unknown_code', line: lineNo };
    if (map.has(parts[0])) return { ok: false, reason: 'twice', line: lineNo };
    if (messagePlaces(parts[1]).join(' ') !== messagePlaces(en.message).join(' ')) {
      return { ok: false, reason: 'places', line: lineNo };
    }
    held.add(en.table);
    map.set(parts[0], parts[1]);
  }

  // A translation is current when each English table whose codes it holds has its `# source` line, and each digest
  // is the one of the English table in use; a line with no name stands for the one table of a translation that
  // holds the codes of one only. Any other translation is stale: its messages are used all the same, and `version`
  // says which it is (program §7.4, Messages, A translation).
  let current = true;
  const named = new Map();
  let nameless = 0;
  for (const s of sources) {
    if (s.digest === null) current = false;
    else if (s.name === null) nameless++;
    else if (!digests.has(s.name) || named.has(s.name)) current = false;
    else named.set(s.name, s.digest);
  }
  if (nameless > 1) current = false;
  if (nameless === 1 && (held.size > 1 || named.size > 0)) current = false;
  const namelessDigest = nameless === 1 ? sources.find((s) => s.digest !== null && s.name === null).digest : null;
  for (const [name, digest] of named) {
    if (digests.get(name) !== digest) current = false;
  }
  for (const table of held) {
    const given = named.get(table) ?? (nameless === 1 && held.size === 1 ? namelessDigest : null);
    if (given !== digests.get(table)) current = false;
  }
  return { ok: true, map, state: current ? 'current' : 'stale' };
}
