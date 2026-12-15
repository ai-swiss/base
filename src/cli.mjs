#!/usr/bin/env node
// The command line of `base`: it reads the words of a call, loads the configuration and the state, runs one operation
// or command, and prints its envelope as text or as JSON. Nothing here decides a result: every operation lives in
// ops/, and the server calls the same ones.

import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRegularBytes } from './core/fsport.mjs';
import { loadConfig, userConfigDir } from './core/config.mjs';
import { getData, getGuideEntry, getOperationsTable, guideEditsFile, guideFolder, hasData, helpText, listData, listGuideEntries } from './core/data.mjs';
import { listedKernelRows, shownVerdict } from './core/kernels.mjs';
import { answerEnvelope, makeEnvelope, makeRefusalEnvelope, RefusalError, refusalWithHint, stateContext } from './core/envelope.mjs';
import { probeEnvironment } from './core/environment.mjs';
import { guidePagesNamed, hintSentence, nearestDataName, nearestWord, retiredWordInfo } from './core/hints.mjs';
import { createMessageCatalog, fillMessage, shippedLanguages } from './core/messages.mjs';
import { renderTextForm } from './core/text-form.mjs';
import { sha256Prefixed } from './core/hash.mjs';
import { cmpBytes } from './core/order.mjs';
import { decodeUtf8 } from './core/text.mjs';
import { isPathInsideState, realPath, resolveRealpath } from './core/paths.mjs';
import {
  checkUnicodeSupport,
  findRoot,
  isDeclaredRoot,
  loadState,
  parseStateRef,
} from './core/sources.mjs';
import { CONFORMANCE_CLAIM, ENVELOPE_FORM, FORMAT_VERSION, ISSUE, PROGRAM_VERSION } from './core/version.mjs';
import { OPERATION_CALLS } from './ops/index.mjs';
import { COMMAND_OPTIONS, GLOBAL_OPTIONS, OPERATION_TABLE, operationNamed, optionWord } from './ops/table.mjs';
import { exportStudioPage } from './server/export.mjs';
import { readServeAllowances } from './server/allowances.mjs';
import { AUDIT_STDERR, callRecord, openAudit } from './server/audit.mjs';
import { parseHttpBind } from './server/bind.mjs';
import { serveUntilEnd, startHttpServer } from './server/http.mjs';
import { startStdioServer } from './server/stdio.mjs';

const OWN_OPTIONS = {
  ...Object.fromEntries(OPERATION_TABLE.map((op) => [op.name, Object.fromEntries(op.options.map((o) => [optionWord(o.name), o.kind]))])),
  ...COMMAND_OPTIONS,
};

// Every first word that `base` takes, operations and commands: the keys of the table above.
const KNOWN_OPS = new Set(Object.keys(OWN_OPTIONS));

// The operations that take the disk and no other state (I.3.3): `--state` on them is R01 `source`.
const TAKES_THE_DISK = new Set(['change', 'keep', 'undo', 'run']);

/** The name of an option among the arguments of the envelope: without `--`, each `-` written `_` (`in_text`). */
function optionName(word) {
  if (word === '-C') return 'C';
  if (word === '-h') return 'help';
  if (word === '-V') return 'version';
  return word.replace(/^--/, '').replace(/-/g, '_');
}

// The hint of a refusal of words is a message, so it follows the language (program §3.5). The words are read
// before the configuration, which the same words name: such a refusal carries `hintFor`, and its sentence is
// made when the refusal is printed, in the language that the words of the call ask for (`languageOfWords`).
function withHint(err, hintFor) {
  err.hintFor = hintFor;
  return err;
}

function unknownWord(word, candidates, isFirstWord, following = null, opName = null) {
  const retired = retiredWordInfo(word, isFirstWord);
  if (retired !== null) {
    const hintFor = (catalog) =>
      retired.era === '1.x'
        ? fillMessage(catalog.get('hint retired 1x'), { word, replacement: retired.replacement })
        : fillMessage(catalog.get('hint retired pre-2.0'), { word, replacement: retired.replacement });
    return withHint(new RefusalError('R01', 'retired word', word), hintFor);
  }
  const nearest = nearestWord(word, candidates, isFirstWord);
  let hintFor;
  const segments = isFirstWord ? word.trim().split(/\s+/) : [];
  if (isFirstWord && segments[0] === 'guide') {
    // `base guide <path>` is the call a reader of the guide types first. With a word after it, the hint is the
    // sentence `hint data guide` with the page that the word leads to (or null if it leads to none), so that the
    // call it gives reads the page; alone, the hint names the call that lists the guide (program §2.4, Hints,
    // step 1: a word of an earlier release).
    const next = segments.length > 1 ? segments[1] : following;
    if (next === null) {
      hintFor = (catalog) => hintSentence('base data guide', catalog);
    } else {
      const path = nearestDataName(
        next.startsWith('guide/') ? next : `guide/${next}`,
        listData().map((x) => x.name),
        listGuideEntries().map((x) => x.name)
      );
      hintFor = (catalog) => (path === null ? null : fillMessage(catalog.get('hint data guide'), { path }));
    }
  } else if (isFirstWord && nearest === 'start') {
    // `init`, a command of the 1.x line, has no operation in its place: no word after `base` makes a folder, the
    // edit `start` given to `apply` does. The hint is a sentence that names that call, never the bare word `start`,
    // which `base` would refuse (program §2.4, Hints, step 1: a word of an earlier release).
    hintFor = (catalog) => fillMessage(catalog.get('hint init'));
  } else if (nearest === null && word.startsWith('-')) {
    // A value that starts with `-` (`-2`) is read as an option: on the command line it is given after `--`. Only
    // in a call of `run` does the hint go on to say how `run` takes its values (`hint value run`). A word that also
    // holds a white space character is several words the shell gave as one: `hint spaces` alone (program §2.4,
    // Hints, step 5: a value that starts with `-`).
    hintFor = (catalog) => (/\s/u.test(word)
      ? fillMessage(catalog.get('hint spaces'))
      : opName === 'run'
      ? `${fillMessage(catalog.get('hint value'))} ${fillMessage(catalog.get('hint value run'))}`
      : fillMessage(catalog.get('hint value')));
  } else {
    hintFor = (catalog) => hintSentence(nearest, catalog);
  }
  return withHint(new RefusalError('R01', 'unknown word', word), hintFor);
}

function tooMany(word, hintFor = () => null) {
  return withHint(new RefusalError('R01', 'too many', word), hintFor);
}

/**
 * The call of an operation as `help <operation>` prints it: `base`, a space and its one line in the help, without
 * its leading spaces (program §3.2). An operation with no line or two lines in the help is a defect of the program.
 */
function helpCall(name) {
  const lines = getData('help.en.txt').split('\n').filter((l) => l === `  ${name}` || l.startsWith(`  ${name} `));
  if (lines.length !== 1) throw new Error(`help.en.txt holds ${lines.length} lines for the operation ${name}`);
  return `base ${lines[0].trim()}`;
}

/**
 * The lines of the help below its list of operations and commands that start with the name of the operation and a
 * space, joined by one space, or null (program §3.2): what the help says of that operation beyond its line.
 */
function helpNote(name, lang) {
  const lines = helpText(lang).split('\n');
  let last = -1;
  lines.forEach((l, i) => {
    if (l.startsWith('  ')) last = i;
  });
  const own = lines.slice(last + 1).filter((l) => l.startsWith(`${name} `));
  return own.length === 0 ? null : own.join(' ');
}

/**
 * An argument of the operation is missing (R01 `missing`). On the command line the hint is the call of the operation,
 * as `help` prints it, so that the form is read in the same answer (program §2.4).
 */
function missingArgument(opName, name) {
  return withHint(new RefusalError('R01', 'missing', name), (catalog) => fillMessage(catalog.get('hint call'), { call: helpCall(opName) }));
}

/**
 * The table of messages for a call that is refused before its configuration is loaded (program §3.5): the one
 * that `--lang`, `--config` and `-C` of the same words ask for, read as `readCall` reads them (the first of
 * each, before a `--`). The call is refused already and that refusal is what is printed: when the
 * configuration or its table cannot be used, the refusal is printed in English, and the fault of the
 * configuration is the refusal of the next call, whose words can be read.
 */
function languageOfWords(argv) {
  const found = { '-C': null, '--config': null, '--lang': null };
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === '--') break;
    if (Object.prototype.hasOwnProperty.call(GLOBAL_OPTIONS, tok) && GLOBAL_OPTIONS[tok] === 'value') {
      if (i + 1 >= argv.length) break;
      if (Object.prototype.hasOwnProperty.call(found, tok) && found[tok] === null) found[tok] = argv[i + 1];
      i++;
    }
  }
  if (found['--config'] === null && found['--lang'] === null && !process.env.BASE_CONFIG) return null;
  try {
    const standDir = found['-C'] !== null ? resolve(found['-C']) : process.cwd();
    return loadConfig({ configPath: found['--config'], langFlag: found['--lang'], standDir, rootDir: findRoot(standDir) }).catalog;
  } catch {
    return null;
  }
}

/**
 * Read the words of a call from left to right (program §3.1, How a call is read). The first word that fails is
 * the refusal: an unknown word (with its hint), an option that stands last without its value (`missing`),
 * an option given twice that is not repeatable (`twice`). Nothing is ever ignored.
 */
function readCall(argv) {
  const global = { dir: null, state: null, json: false, config: null, lang: null, help: false, version: false };
  const own = new Map();
  const positionals = [];
  const seen = new Set();
  let op = null;
  let ended = false;
  // An empty value is outside the form of every option that takes one (program §2.4, R01 `form`): `-C ""` would
  // otherwise read the folder the program stands in, and `--state ""` the disk, without a word. It is a fault of
  // form, refused once the words are read, so that the refusal carries the arguments of the call (program §2.2).
  let emptyValue = null;

  try {
    readWords();
  } catch (err) {
    // A word refused after the name of the operation is a refusal of that operation (program §2.2): the envelope
    // names it. Only a call refused before its operation is known has the operation `null`.
    if (err instanceof RefusalError && op !== null) err.operationRead = op;
    throw err;
  }
  return { global, op, own, positionals, emptyValue };

  // The next word of the call after the word at `at` that is no option of any operation and no value of one, or
  // null: what `base guide <path>` was typed for (program §2.4, Hints, step 1: a word of an earlier release).
  function wordAfter(at) {
    for (let j = at + 1; j < argv.length; j++) {
      const w = argv[j];
      if (w === '--') return j + 1 < argv.length ? argv[j + 1] : null;
      if (Object.prototype.hasOwnProperty.call(GLOBAL_OPTIONS, w)) {
        if (GLOBAL_OPTIONS[w] === 'value') j++;
        continue;
      }
      if (w.startsWith('-') && w !== '-') continue;
      return w;
    }
    return null;
  }

  function readWords() {
    for (let i = 0; i < argv.length; i++) {
      const tok = argv[i];
      if (ended) {
        positionals.push(tok);
        continue;
      }
      if (tok === '--' && op !== null) {
        ended = true;
        continue;
      }
      const isGlobal = Object.prototype.hasOwnProperty.call(GLOBAL_OPTIONS, tok);
      const ownTable = op !== null ? OWN_OPTIONS[op] : {};
      const kind = isGlobal
        ? GLOBAL_OPTIONS[tok]
        : Object.prototype.hasOwnProperty.call(ownTable, tok)
          ? ownTable[tok]
          : null;
      if (kind !== null) {
        const name = optionName(tok);
        let value = true;
        if (kind !== 'flag') {
          const nextTok = i + 1 < argv.length ? argv[i + 1] : null;
          const nextIsOption = nextTok !== null && (Object.prototype.hasOwnProperty.call(GLOBAL_OPTIONS, nextTok) || Object.prototype.hasOwnProperty.call(ownTable, nextTok));
          if (op === 'change' && tok === '--back' && (nextTok === null || nextIsOption)) {
            value = '';
          } else {
            if (i + 1 >= argv.length) throw new RefusalError('R01', 'missing', name);
            value = argv[++i];
            // `change --new ""` replaces a text by nothing; an empty `--old` is in its form and is declined by `--edit`
            // itself, R05 `other kind` (I.5.7): the two options whose empty value is no fault of a word.
            if (value === '' && emptyValue === null && name !== 'new' && name !== 'old') emptyValue = name;
          }
        }
        if (kind === 'repeat') {
          if (!own.has(name)) own.set(name, []);
          own.get(name).push(value);
          continue;
        }
        if (seen.has(tok)) throw new RefusalError('R01', 'twice', name);
        seen.add(tok);
        if (isGlobal) {
          if (tok === '-C') global.dir = value;
          else global[name] = value;
        } else {
          own.set(name, value);
        }
        continue;
      }
      if (tok.startsWith('-') && tok !== '-') {
        throw unknownWord(tok, [...Object.keys(ownTable), ...Object.keys(GLOBAL_OPTIONS)], false, null, op);
      }
      if (op === null) {
        if (!KNOWN_OPS.has(tok)) throw unknownWord(tok, [...KNOWN_OPS], true, wordAfter(i));
        op = tok;
        continue;
      }
      positionals.push(tok);
    }
  }
}

/** `--json`, wherever it stands before a `--`, selects the JSON form also for the refusal of another word (program §3.1). */
function wantsJson(argv) {
  for (const tok of argv) {
    if (tok === '--') return false;
    if (tok === '--json') return true;
  }
  return false;
}

/**
 * The absolute path of a file that `serve` writes (`--runs`, `--export`), refused (R01 `form`) when it lies inside the
 * state: inside the root found from the folder the program stands in (`standRoot`), or inside the root found from one
 * of the roots given with `--roots`.
 */
function assertOutputPathOutsideState(p, standDir, standRoot, optName, extraRoots = []) {
  const abs = resolve(standDir, p);
  const roots = [standRoot, ...extraRoots.map((r) => findRoot(r))];
  for (const r of roots) {
    if (isPathInsideState(abs, r)) throw refusalWithHint('R01', 'form', p, 'hint serve inside state');
  }
  return abs;
}

/**
 * A file or folder of the release as `version` prints it: its absolute path, or `missing: <path>` where the release
 * does not hold it, so that a call printed with it never names a guide that is not there (CONCEPTION 5, item 4).
 * @param {string} abs
 */
const shippedPath = (abs) => (existsSync(abs) ? abs : `missing: ${abs}`);

function buildVersionResult(config, configPath, catalog, messagesState, unicode, standDir = process.cwd(), languageRule = 'default') {
  const suiteDigest = sha256Prefixed(Buffer.from(getData('MANIFEST'), 'utf8'));
  const pageDigest = sha256Prefixed(Buffer.from(getData('studio.html'), 'utf8'));
  const modules = [];
  if (config?.modules?.finding) modules.push({ name: 'finding', command: config.modules.finding.join(' ') });
  if (config?.modules?.conversation) modules.push({ name: 'conversation', command: config.modules.conversation.join(' ') });
  for (const [name, cmd] of Object.entries(config?.finders || {}).sort((a, b) => cmpBytes(a[0], b[0]))) {
    modules.push({ name: `finder:${name}`, command: cmd.join(' ') });
  }
  for (const vf of [...(config?.verifiers || [])].sort((a, b) => cmpBytes(a.id, b.id))) {
    modules.push({ name: `verifier:${vf.id}`, command: vf.command.join(' ') });
  }
  for (const ext of [...(config?.studio_extensions || [])].filter((e) => e.backend).sort((a, b) => cmpBytes(a.id, b.id))) {
    modules.push({ name: `ext:${ext.id}`, command: ext.backend.cmd.join(' ') });
  }
  const interpreters = Object.entries(config?.interpreters || {})
    .sort((a, b) => cmpBytes(a[0], b[0]))
    .map(([ext, cmd]) => ({ extension: ext, command: cmd.join(' ') }));
  const time_limits = [
    { what: 'script', seconds: config?.time_limit ?? 60 },
    { what: 'module', seconds: config?.module_time_limit ?? 600 },
  ];
  // `version` lists the tables of messages in the order the program looks a message up: the English table it ships,
  // then the table of the language of the call, the one the configuration names or else the one the program ships,
  // `current` or `stale` by its `# source` lines (program §10.4, What the program says of itself).
  const lang = catalog?.lang || 'en';
  const messages = [{ language: 'en', path: 'shipped:messages-en.tsv', state: 'current' }];
  if (config?.messages?.[lang]) {
    messages.push({ language: lang, path: config.messages[lang], state: messagesState ?? 'stale' });
  } else if (lang !== 'en' && shippedLanguages().includes(lang)) {
    messages.push({ language: lang, path: `shipped:messages-${lang}.tsv`, state: messagesState ?? 'stale' });
  }
  // A kernel that `kernels.tsv` names and the build does not hold is a defect of the build (R09), never
  // an empty digest: the refusal carries the name of the file.
  const kernels = listedKernelRows().map((k) => {
    const digest = sha256Prefixed(Buffer.from(getData(k.file), 'utf8'));
    return { file: k.file, language: k.language, digest, verdict: shownVerdict(k, digest), state: k.withdrawn === null ? 'current' : `withdrawn in ${k.withdrawn}` };
  });
  return {
    result: {
      program: PROGRAM_VERSION,
      format: FORMAT_VERSION,
      issue: ISSUE,
      form: ENVELOPE_FORM,
      unicode,
      claim: CONFORMANCE_CLAIM,
      disk: 'from a disk: names that the file system folds, changes or refuses are not seen',
      suite: suiteDigest,
      config: configPath || null,
      modules,
      interpreters,
      time_limits,
      messages,
      kernels,
      page: pageDigest,
      guide: shippedPath(guideFolder()),
      guide_edits: shippedPath(guideEditsFile()),
      environment: probeEnvironment(standDir, { probeLinks: false, lang }),
      executable: process.argv[1] || '',
      language_rule: languageRule,
    },
  };
}

function outputSuccess(envelope, asJson) {
  if (asJson) {
    process.stdout.write(JSON.stringify(envelope) + '\n');
  } else {
    const { stdout, stderr } = renderTextForm(envelope);
    if (stdout) process.stdout.write(stdout);
    if (stderr) process.stderr.write(stderr);
  }
}

function outputRefusal(err, { operation = null, argumentsObj = {}, source = 'disk', state = null, digest = null, asJson = false, catalog }) {
  const refErr = err instanceof RefusalError ? err : defectOf(err);
  const env = makeRefusalEnvelope(
    refErr,
    { operation, argumentsObj, source, state, digest },
    catalog
  );
  if (asJson) {
    process.stdout.write(JSON.stringify(env) + '\n');
  } else {
    const { stdout, stderr } = renderTextForm(env);
    if (stdout) process.stdout.write(stdout);
    if (stderr) process.stderr.write(stderr);
  }
  return env.exit;
}

/**
 * @typedef {import('./ops/table.mjs').Operation} Operation
 * @typedef {import('./ops/table.mjs').Option} Option
 * @typedef {{ dir: string | null, state: string | null, json: boolean, config: string | null, lang: string | null }} GlobalOptions
 * @typedef {{ argv: string[], global: GlobalOptions, op: string | null, catalog: any, languageRead: boolean, unicode: string | null,
 *   ref: { argumentsObj: Record<string, any>, source: string, state: any, digest: string | null, errorFindings: any[] } }} Session
 * @typedef {{ pos: string[], own: Map<string, any>, flag: (name: string) => boolean, value: (name: string) => any,
 *   list: (name: string) => string[], wholeValue: (name: string) => any, formFault: (e: any) => void, formNow: () => void }} Words
 * @typedef {{ standDir: string, standRoot: string, stateRef: any, servesStand: boolean, configRootDir: string }} Place
 */

/**
 * What one call keeps from its first word to its answer: the options of every operation, the operation or command
 * read, the table of messages (English until the configuration of the call gives its own), and what a refusal
 * carries: the arguments read, and once a state is taken its source, its state and digest and its error findings.
 * @param {string[]} argv
 * @returns {Session}
 */
function newSession(argv) {
  return {
    argv,
    global: { dir: null, state: null, json: wantsJson(argv), config: null, lang: null },
    op: null,
    catalog: createMessageCatalog('en'),
    languageRead: false,
    unicode: null,
    ref: { argumentsObj: {}, source: 'disk', state: null, digest: null, errorFindings: [] },
  };
}

/**
 * The words of a call after its name, as a handler reads them: its positional words and its options of its own. A
 * value outside its form (R01 `form`) is refused by `formNow`, once every word is read and the arguments are known,
 * so that the refusal carries them (program §2.2); the first such value is the refusal.
 * @param {{ own: Map<string, any>, positionals: string[], emptyValue: string | null }} call
 * @returns {Words}
 */
function wordsOf(call) {
  const own = call.own;
  let formFault = call.emptyValue !== null ? new RefusalError('R01', 'form', '') : null;
  const value = (name) => (own.has(name) ? own.get(name) : null);
  return {
    pos: call.positionals,
    own,
    flag: (name) => own.get(name) === true,
    value,
    list: (name) => own.get(name) || [],
    // A positive whole number (`--pack`, `--limit`): the number, or, when it is outside its
    // form, the value as it was typed, which `arguments` then holds (program §2.2).
    wholeValue: (name) => {
      if (!own.has(name)) return null;
      const v = value(name);
      if (/^[1-9]\d*$/.test(v)) return parseInt(v, 10);
      formFault ??= new RefusalError('R01', 'form', v);
      return v;
    },
    formFault: (e) => {
      formFault ??= e;
    },
    formNow: () => {
      if (formFault) throw formFault;
    },
  };
}

/**
 * The value of one option of an operation, read by its kind in the table of the operations.
 * @param {Option} o
 * @param {Words} w
 */
function optionValue(o, w) {
  if (o.kind === 'flag') return w.flag(o.name);
  if (o.kind === 'repeat') return w.list(o.name);
  return o.whole ? w.wholeValue(o.name) : w.value(o.name);
}

/**
 * The arguments of an operation from the words of its call, by the names and in the order of the table of the
 * operations: its positional arguments, then its options (program §2.2). A missing argument and a word more than the
 * operation takes are refused here, in the order the words are read; a value outside its form waits for `formNow`.
 * @param {Operation} op
 * @param {Words} w
 * @returns {Record<string, any>}
 */
function argumentsFromWords(op, w) {
  const { pos } = w;
  const required = op.positionals.filter((p) => !p.optional);
  if (pos.length < required.length) throw missingArgument(op.name, required[pos.length].name);
  if (!op.positionals.some((p) => p.many) && pos.length > op.positionals.length) throw tooMany(pos[op.positionals.length]);
  const args = {};
  op.positionals.forEach((p, i) => {
    if (p.oneOrMany && pos.length === 1) args[p.name] = pos[0];
    else if (p.many) args[p.name] = pos.slice(i);
    else args[p.name] = i < pos.length ? pos[i] : null;
  });
  for (const o of op.options) {
    if (o.required && !w.own.has(o.name)) throw missingArgument(op.name, o.name);
    args[o.name] = optionValue(o, w);
    // A reference is refused under the name of its option, never `state` (program §2.4, R01 `form`).
    if (o.reference && args[o.name] !== null) {
      try {
        parseStateRef(args[o.name]);
      } catch (e) {
        w.formFault(e);
      }
    }
  }
  return args;
}

/**
 * The operation and its arguments that the words of a call give, as `base` reads them before it opens any file; or
 * the refusal of those words, thrown. For the checks that a command printed elsewhere (Studio, a message) is a call
 * of an operation of the program: a command (`help`, `version`, `data`, `serve`) is a defect here.
 * @param {string[]} argv
 */
export function readOperationCall(argv) {
  const read = readCommandLine(argv);
  if (!operationNamed(read.operation)) throw new Error(`readOperationCall: ${read.operation} is no operation of src/ops/table.mjs`);
  return read;
}

/**
 * A call of `base` as the program reads it before it reads any folder, configuration or standard input: its options of
 * every name, the operation or command it names and the arguments of that; or the refusal of its words, thrown (R01,
 * with the name that `data` does not carry). Nothing is printed and nothing is written: the checks of the pages hold
 * every call a page prints to the reader that runs it (test/lib/doc-calls.mjs).
 * @param {string[]} argv
 * @returns {{ global: Session['global'], operation: string, arguments: Record<string, any> }}
 */
export function readCommandLine(argv) {
  const s = newSession(argv);
  const call = readCall(argv);
  s.global = call.global;
  const w = wordsOf(call);
  const read = (/** @type {string} */ operation, /** @type {Record<string, any>} */ args) => ({ global: call.global, operation, arguments: args });
  if (call.global.version) return read('version', {});
  if (call.global.help) return read('help', { operation: helpRow({ ...w, pos: call.op === null ? [] : [call.op] })?.name ?? null });
  const name = call.op ?? 'help';
  s.op = name;
  if (name === 'help') return read('help', { operation: helpRow(w)?.name ?? null });
  if (name === 'version') {
    readVersion(w);
    return read('version', {});
  }
  if (name === 'data') {
    dataAnswer(s, w);
    return read('data', s.ref.argumentsObj);
  }
  if (name === 'serve') {
    readServe(s, w);
    return read('serve', s.ref.argumentsObj);
  }
  const op = operationNamed(name);
  if (!op) throw new Error(`src/cli.mjs: ${name} is read as a word of base and is no operation of src/ops/table.mjs`);
  return read(name, operationArguments(s, op, w));
}

/**
 * Where a call stands (program §3.3, The root): the folder (`-C`, or the working folder), checked to be one, the root
 * found from it, searched once for the whole call, and the root the configuration is checked against. `serve -C
 * <folder>` on a folder that declares a root serves that folder, never a declared folder above it: a server is
 * confined to the root its call names.
 * @param {Session} s
 * @returns {Place}
 */
function placeOfCall(s) {
  const g = s.global;
  const standDir = g.dir !== null ? resolve(g.dir) : process.cwd();
  const stateRef = parseStateRef(g.state || 'disk');
  if (g.dir !== null && (!existsSync(standDir) || !statSync(standDir).isDirectory())) {
    throw refusalWithHint('R04', 'not read', g.dir, 'hint no folder');
  }
  const standRoot = findRoot(standDir);
  const servesStand = s.op === 'serve' && isDeclaredRoot(standDir);
  return { standDir, standRoot, stateRef, servesStand, configRootDir: servesStand ? standDir : standRoot };
}

/**
 * The configuration of the call, whose files must lie outside the root found from the folder the program stands in,
 * and outside every root given with `--roots` (program §7.1, The configuration). From here a refusal is printed in
 * the language it gives.
 * @param {Session} s
 * @param {Place} place
 * @param {string[]} extraRoots
 */
function loadCallConfig(s, place, extraRoots) {
  const loaded = loadConfig({
    configPath: s.global.config,
    langFlag: s.global.lang,
    standDir: place.standDir,
    rootDir: place.configRootDir,
    rootDirs: [place.configRootDir, ...extraRoots],
  });
  s.catalog = loaded.catalog;
  s.languageRead = true;
  sayRenamed(loaded.config);
  return loaded.config;
}

/**
 * The old keys the configuration was read with, each said once on the standard error with the key that replaces it:
 * the file still works, and the person who keeps it learns what to write.
 * @param {any} config
 */
function sayRenamed(config) {
  for (const [old, now] of config.renamed) process.stderr.write(`config: ${config.path}: ${old} is read as ${now}; write ${now}\n`);
}

/**
 * `help` prints the help, and `help <operation>` the line of that operation in it, the very line `base help` prints,
 * with its purpose read in operations.tsv and what the notes of the help say of it. Any other word, `serve`, `data`,
 * `version` and `help` included, is refused with `hint help`, which says where each word is explained. An operation
 * with no line or two lines in the help is a defect of the program, never a line chosen (program §3.2, The commands
 * that are no operation). `help` reads no folder.
 * @param {Session} s
 * @param {Words} w
 */
function runHelp(s, w) {
  // `help` reads no configuration, so its language is the one its words ask for, as for `data`.
  const lang = (languageOfWords(s.argv) ?? s.catalog).lang;
  const row = helpRow(w);
  const env =
    row === null
      ? makeEnvelope({ operation: 'help', argumentsObj: { operation: null }, result: { file: helpText(lang) } })
      : makeEnvelope({
          operation: 'help',
          argumentsObj: { operation: row.name },
          result: { call: helpCall(row.name), purpose: row.purpose, note: helpNote(row.name, lang) },
        });
  outputSuccess(env, s.global.json);
  return 0;
}

/**
 * The operation whose help a call of `help` asks for, or null for the whole help; a second word, or a word that is
 * no operation, is too many.
 * @param {Words} w
 */
function helpRow(w) {
  const { pos } = w;
  if (pos.length > 1) throw tooMany(pos[1], (c) => fillMessage(c.get('hint help')));
  const row = pos.length === 1 ? getOperationsTable().find((o) => o.name === pos[0]) : null;
  if (pos.length === 1 && !row) throw tooMany(pos[0], (c) => fillMessage(c.get('hint help')));
  w.formNow();
  return row ?? null;
}

/**
 * `version` reads no folder, but always reads the configuration through loadConfig, also when there is none: the
 * interpreters and the limits printed are those in force, which without a configuration are its defaults (program
 * §10.4, What the program says of itself).
 * @param {Session} s
 * @param {Words} w
 */
function runVersion(s, w) {
  readVersion(w);
  const standDir = s.global.dir !== null ? resolve(s.global.dir) : process.cwd();
  const l = loadConfig({ configPath: s.global.config, langFlag: s.global.lang, standDir, rootDir: findRoot(standDir) });
  s.catalog = l.catalog;
  s.languageRead = true;
  sayRenamed(l.config);
  const { result } = buildVersionResult(l.config, l.config.path, s.catalog, l.messagesState, s.unicode, standDir, l.languageRule);
  outputSuccess(makeEnvelope({ operation: 'version', argumentsObj: {}, result }), s.global.json);
  return 0;
}

/** `version` takes no word of its own. @param {Words} w */
function readVersion(w) {
  if (w.pos.length > 0) throw tooMany(w.pos[0]);
  w.formNow();
}

/**
 * The envelope of `data`, whose result is the list of files or the text of one.
 * @param {string | null} name
 * @param {Record<string, any>} result
 */
function dataEnvelope(name, result) {
  const shaped = Array.isArray(result.files)
    ? { ...result, files: result.files.map((f) => (Array.isArray(f) ? { name: f[0], digest: f[1], bytes: f[2] } : f)) }
    : result;
  return makeEnvelope({
    operation: 'data',
    argumentsObj: { name },
    result: shaped,
  });
}

/**
 * The hint of a name that `data` refused. A page of the guide named without `guide/` leads to the page: the hint is
 * then the whole call that reads it, `hint data guide`, and not the bare path (program §2.4, Hints, step 2: a name
 * of `data` cut short). After `data guide`, the hint is that call or nothing.
 * @param {string} name
 * @param {boolean} afterGuide
 * @returns {(c: any) => string | null}
 */
function dataHintFor(name, afterGuide) {
  const nearest = nearestDataName(name, listData().map((x) => x.name), listGuideEntries().map((x) => x.name));
  if (afterGuide) return (c) => (nearest === null ? null : fillMessage(c.get('hint data guide'), { path: nearest }));
  if (nearest !== null && !name.startsWith('guide/') && nearest.startsWith('guide/')) {
    return (c) => fillMessage(c.get('hint data guide'), { path: nearest });
  }
  return (c) => hintSentence(nearest, c);
}

/**
 * The text `data <name>` prints: a data file by its name; else a page of the guide by its path or by a shorter name
 * that no other page has (program §3.2, The names of a page of the guide). A name of several pages reads none: its
 * hint gives the call that reads each. A name of none is refused with the nearest name (program §2.4, Hints, step 2).
 * @param {string} name
 * @param {string | null} typed
 */
function dataText(name, typed) {
  if (hasData(name)) return getData(name);
  const pages = guidePagesNamed(name, listGuideEntries().map((x) => x.name));
  if (pages.length > 1) {
    throw withHint(new RefusalError('R01', 'unknown word', typed ?? name), (c) =>
      fillMessage(c.get('hint data pages'), { calls: pages.map((p) => `base data ${p}`).join(' or ') })
    );
  }
  if (pages.length === 1) return getGuideEntry(pages[0]);
  throw withHint(new RefusalError('R01', 'unknown word', typed ?? name), dataHintFor(name, typed !== null));
}

/**
 * `data` lists the data files, `data guide` the pages of the guide, and `data <name>` prints one of them; it reads no
 * folder. `base data guide <word>` is `base data guide/<word>`, or `base data <word>` where the word starts with
 * `guide/`: the call that a reader of the kernel types for a page it names. A third word is too many.
 * @param {Session} s
 * @param {Words} w
 */
function runData(s, w) {
  outputSuccess(dataAnswer(s, w), s.global.json);
  return 0;
}

/**
 * The answer of `data`: the list, or the text of the file or page its words name, which is refused when it names
 * none. It reads the files the program carries and no other.
 * @param {Session} s
 * @param {Words} w
 */
function dataAnswer(s, w) {
  const pos = [...w.pos];
  if (pos.length > 2 || (pos.length === 2 && pos[0] !== 'guide')) throw tooMany(pos[pos[0] === 'guide' ? 2 : 1]);
  const typed = pos.length === 2 ? pos[1] : null;
  if (typed !== null) pos.splice(0, 2, typed.startsWith('guide/') ? typed : `guide/${typed}`);
  s.ref.argumentsObj = { name: pos.length === 1 ? pos[0] : null };
  w.formNow();
  if (pos.length === 0) return dataEnvelope(null, { files: listData().map((x) => [x.name, x.digest, x.bytes]) });
  if (pos[0] === 'guide') {
    // The list ends with the call that reads a page. `data` reads no configuration: the hint is in the language that
    // the words of the call ask for, as a refusal of words is, and in English when they ask for none or for one that
    // cannot be used (program §3.5, Colour and language).
    const listCatalog = languageOfWords(s.argv) ?? s.catalog;
    return dataEnvelope('guide', {
      files: listGuideEntries().map((x) => [x.name, x.digest, x.bytes]),
      hint: fillMessage(listCatalog.get('hint data guide'), { path: 'guide/AGENTS.md' }),
    });
  }
  return dataEnvelope(pos[0], { file: dataText(pos[0], typed) });
}

/**
 * The folders of `--folders <name>=<folder>`, each folder counted from the folder the program stands in. A folder with
 * no name or no path, or a name given twice, is R01 `form`.
 * @param {string[]} rawFolders
 * @param {string} standDir
 */
function foldersOf(rawFolders, standDir) {
  const folders = new Map();
  for (const spec of rawFolders) {
    const eq = spec.indexOf('=');
    if (eq <= 0 || eq === spec.length - 1) throw new RefusalError('R01', 'form', spec);
    const name = spec.slice(0, eq);
    if (folders.has(name)) throw new RefusalError('R01', 'form', spec);
    folders.set(name, resolve(standDir, spec.slice(eq + 1)));
  }
  return folders;
}

/**
 * @typedef {{ http: import('./server/bind.mjs').HttpBind | null, allowWrite: boolean, writeFlag: boolean,
 *   writeMode: string | null, allowRun: boolean,
 *   runsDir: string | null, folders: Map<string, string>, allowances: string | null, pin: string | null,
 *   audit: string | null, auditWords: boolean, subjectHeader: string | null, exposeTools: boolean,
 *   exportPath: string | null }} Serve
 */

/**
 * The options of `serve` that cannot stand together (R01 `together`). The refusal of `--export` names one option
 * that cannot stand with it: the first of these, in this fixed order, that was given, whatever the order typed, so
 * that the same call is always refused with the same argument. An option that needs another names it.
 * @param {Serve} serve
 */
function refuseServeTogether(serve) {
  if (serve.writeFlag && serve.writeMode !== null) throw new RefusalError('R01', 'together', 'write: not with write_mode');
  if (serve.exportPath !== null) {
    const given = [
      ['http', serve.http !== null],
      ['write', serve.writeFlag],
      ['write_mode', serve.writeMode !== null],
      ['run', serve.allowRun],
      ['runs', serve.runsDir !== null],
      ['folders', serve.folders.size > 0],
      ['allowances', serve.allowances !== null],
      ['pin', serve.pin !== null],
      ['audit', serve.audit !== null],
      ['subject_header', serve.subjectHeader !== null],
      ['expose_tools', serve.exposeTools],
    ].find(([, on]) => on);
    if (given) throw new RefusalError('R01', 'together', `export: not with ${given[0]}`);
  }
  if (serve.runsDir !== null && serve.http === null) throw new RefusalError('R01', 'together', 'runs: needs http');
  // The allowances are read for `run`, which a server without `--run` does not offer (CONCEPTION 4.4).
  if (serve.allowances !== null && !serve.allowRun) throw new RefusalError('R01', 'together', 'allowances: needs run');
  if (serve.auditWords && serve.audit === null) throw new RefusalError('R01', 'together', 'audit_words: needs audit');
  // The subject is read from a header of the request, which only the HTTP door has.
  if (serve.subjectHeader !== null && serve.http === null) throw new RefusalError('R01', 'together', 'subject_header: needs http');
  // A pin asserts the digest of one folder.
  if (serve.pin !== null && serve.folders.size > 0) throw new RefusalError('R01', 'together', 'pin: not with folders');
}

/**
 * The words of `serve`, read and checked before any folder: the bind, the folders, the store of runs, the pin and what
 * cannot stand together. Its arguments are those of the envelope (program §4.5). The server takes no allowance on its
 * command line: the allowance file is the one way (addendum of 3 Dec 2026, item 5).
 * @param {Session} s
 * @param {Words} w
 * @returns {Serve}
 */
/** Validate serve option formats and mutually exclusive options. @param {Serve} serve @param {string | null} rawHttp @param {string[]} rawFolders @param {string | null} globalDir */
function validateServeOptions(serve, rawHttp, rawFolders, globalDir) {
  if (serve.writeMode !== null && serve.writeMode !== 'read' && serve.writeMode !== 'write') throw new RefusalError('R01', 'form', serve.writeMode);
  serve.http = rawHttp === null ? null : parseHttpBind(rawHttp);
  if (serve.pin !== null && !/^sha256:[0-9a-f]{64}$/.test(serve.pin)) throw new RefusalError('R01', 'form', serve.pin);
  if (serve.subjectHeader !== null && !/^[A-Za-z0-9-]+$/.test(serve.subjectHeader)) throw new RefusalError('R01', 'form', serve.subjectHeader);
  serve.folders = foldersOf(rawFolders, globalDir !== null ? resolve(globalDir) : process.cwd());
  refuseServeTogether(serve);
}

/** @param {Session} s @param {Words} w */
function readServe(s, w) {
  const { pos, own, flag, value, list } = w;
  if (pos.length > 0) {
    throw tooMany(pos[0], own.has('folders') && pos[0].includes('=') ? (c) => fillMessage(c.get('hint serve folders option'), { folder: pos[0] }) : undefined);
  }
  const rawHttp = own.has('http') ? value('http') : null;
  const rawFolders = list('folders');
  const writeFlag = flag('write');
  const writeMode = value('write_mode');
  /** @type {Serve} */
  const serve = {
    allowWrite: writeFlag || writeMode === 'write', writeFlag, writeMode, allowRun: flag('run'),
    exposeTools: flag('expose_tools'), exportPath: value('export'), runsDir: value('runs'),
    allowances: value('allowances'), pin: value('pin'), audit: value('audit'),
    auditWords: flag('audit_words'), subjectHeader: value('subject_header'), folders: new Map(), http: null,
  };
  s.ref.argumentsObj = {
    http: rawHttp !== null && /^[1-9]\d*$/.test(rawHttp) ? parseInt(rawHttp, 10) : rawHttp,
    export: serve.exportPath, write: writeFlag, write_mode: writeMode, run: serve.allowRun,
    expose_tools: serve.exposeTools, runs: serve.runsDir, folders: rawFolders, allowances: serve.allowances,
    pin: serve.pin, audit: serve.audit, audit_words: serve.auditWords, subject_header: serve.subjectHeader,
  };
  w.formNow();
  validateServeOptions(serve, rawHttp, rawFolders, s.global.dir);
  return serve;
}

/**
 * The server on its bind until it is told to end (program §4.5: SIGINT, SIGTERM, SIGBREAK on Windows, or the end of
 * the IPC channel of the process that started it); `serveUntilEnd` then stops listening and closes its open
 * connections, so the process exits instead of living on with the port and the token.
 * @param {import('./server/bind.mjs').HttpBind} bind
 * @param {Record<string, any>} srvOpts
 */
async function serveUntilSignal(bind, srvOpts) {
  const httpServer = await startHttpServer(bind, srvOpts);
  await serveUntilEnd(httpServer);
}

/**
 * `serve`: the server on standard input and output, on a loopback port or a socket, or the page of the Studio written
 * to a file.
 * @param {Session} s
 * @param {Words} w
 */
async function runServe(s, w) {
  const serve = readServe(s, w);
  const place = placeOfCall(s);
  const g = s.global;
  const ownRoot = place.stateRef.kind === 'dir' || place.stateRef.kind === 'facts';
  let rootDir = place.standRoot;
  if (g.dir !== null && (ownRoot || place.servesStand)) rootDir = place.standDir;
  else if (g.dir === null && ownRoot) rootDir = process.cwd();
  const extraRoots = [...serve.folders.values()];
  const config = loadCallConfig(s, place, extraRoots);
  const outside = (/** @type {string} */ p, /** @type {string} */ optName) => assertOutputPathOutsideState(p, place.standDir, place.standRoot, optName, extraRoots);
  const servedRoots = (serve.folders.size > 0 ? extraRoots : [rootDir]).map((r) => resolveRealpath(r));
  // The record lies outside every served state, like the store of runs: a line appended would otherwise change it.
  if (serve.audit !== null && serve.audit !== AUDIT_STDERR) outside(serve.audit, 'audit');
  const srvOpts = {
    rootDir,
    folders: serve.folders.size > 0 ? serve.folders : null,
    config,
    catalog: s.catalog,
    allowWrite: serve.allowWrite,
    allowRun: serve.allowRun,
    allowances: serve.allowances === null ? null : readServeAllowances(serve.allowances, place.standDir, servedRoots),
    exposeTools: serve.exposeTools,
    runsDir: serve.runsDir !== null ? outside(serve.runsDir, 'runs') : null,
    runsLabel: serve.runsDir,
    pin: serve.pin,
    audit: serve.audit === null ? null : openAudit({
      file: serve.audit,
      standDir: place.standDir,
      configDir: userConfigDir(),
      lockTimeLimit: config.lock_time_limit,
      words: serve.auditWords,
    }),
    subjectHeader: serve.subjectHeader,
    // The folder of the package: this file and dist/base.mjs both lie one folder below it.
    packageDir: join(dirname(fileURLToPath(import.meta.url)), '..'),
  };
  if (serve.exportPath !== null) return writeExport(s, serve, srvOpts, outside(serve.exportPath, 'export'));
  if (serve.http !== null) await serveUntilSignal(serve.http, srvOpts);
  else await startStdioServer(srvOpts);
  return 0;
}

/**
 * `serve --export`: the page written to a file, and the one line that says what leaves the machine with it before it
 * is sent, the texts of how many things (program §5.8).
 * @param {any} s @param {any} serve @param {any} srvOpts @param {string} outPath
 */
async function writeExport(s, serve, srvOpts, outPath) {
  const texts = await exportStudioPage(outPath, srvOpts, serve.exportPath);
  const env = makeEnvelope({
    operation: 'serve',
    argumentsObj: { ...s.ref.argumentsObj, http: null },
    result: { written: serve.exportPath, texts },
  });
  if (s.global.json) outputSuccess(env, true);
  else process.stdout.write(`written: ${serve.exportPath} (${fillMessage(s.catalog.get('export texts'), { n: texts })})\n`);
  return 0;
}

/**
 * The text of a change: the file its argument names, or standard input for `-`. A file that cannot be read, or whose
 * bytes are no UTF-8, is R04 `not read` with the path as given (program §2.13, Input): a change is never read with
 * a character replaced.
 * @param {string} path
 * @param {string} standDir
 */
function readChangeText(path, standDir) {
  let bytes;
  try {
    bytes = path === '-' ? readFileSync(0) : readRegularBytes(resolve(standDir, path));
  } catch {
    throw new RefusalError('R04', 'not read', path);
  }
  const text = decodeUtf8(bytes);
  if (text === null) throw new RefusalError('R04', 'not read', path);
  return text;
}

/**
 * Standard input as the text of a proposal: bytes that are no UTF-8 are R04 `not read`, as for the text of a change.
 * @param {() => Buffer} stdin
 */
function readStdinText(stdin) {
  let bytes;
  try {
    bytes = stdin();
  } catch {
    throw new RefusalError('R04', 'not read', '-');
  }
  if (decodeUtf8(bytes) === null) throw new RefusalError('R04', 'not read', '-');
  return bytes;
}

/** Standard input as bytes, read once whoever asks first (`--state facts:-`, `--from facts:-`). */
function stdinOnce() {
  let bytes = null;
  return () => {
    if (bytes === null) {
      try {
        bytes = readFileSync(0); // bytes: loadState decodes them strictly
      } catch {
        throw new RefusalError('R04', 'not read', 'facts:-');
      }
    }
    return bytes;
  };
}

/**
 * An operation: its words are all read first, before any state is taken, so that a refusal of a word never depends
 * on the folder; then the configuration, the state, and the call. The state is found from the folder the program
 * stands in, with `-C` or without it, at the root found once for the call.
 * @param {Session} s
 * @param {Words} w
 */
async function runOperation(s, w) {
  const op = operationNamed(s.op);
  if (!op) throw new Error(`src/cli.mjs: ${s.op} is read as a word of base and is no operation of src/ops/table.mjs`);
  const args = operationArguments(s, op, w);
  const place = placeOfCall(s);
  const config = loadCallConfig(s, place, []);
  const stdin = stdinOnce();
  const load = (ref) => loadState(ref, { standDir: place.standDir, stdin: ref === 'facts:-' ? stdin() : null, foundRoot: place.standRoot });
  const stateObj = load(s.global.state || 'disk');
  // The text form says which root was read when it is not the folder the program stands in: the first line on
  // standard error. With `--json`, standard error carries only what a script wrote (program §3.4, Exit codes and
  // streams). The program did not compute a facts text it was given and cannot tell who did: the text form says so,
  // once, on the line after `root:`, when this state or the state of a reference option is one.
  if (!s.global.json && stateObj.rootNotice !== null) process.stderr.write(`root: ${stateObj.rootNotice}\n`);
  const fromFacts = op.options.some((o) => o.reference && args[o.name] !== null && parseStateRef(args[o.name]).kind === 'facts');
  if (!s.global.json && (stateObj.sourceKind === 'facts' || fromFacts)) process.stderr.write('source: a facts text, taken as given\n');
  Object.assign(s.ref, stateContext(stateObj, s.catalog));
  const ctx = {
    catalog: s.catalog,
    config,
    standDir: place.standDir,
    passStderr: true,
    // The reference of `--from` is counted from the folder the program stands in, as every path of a call.
    loadFrom: (ref) => load(ref),
    testOptions: { isServer: false },
    // The language `--lang` names: `find` reads its function words beside those of the folder's language.
    lang: s.global.lang,
  };
  attachWriteInputs(ctx, op.name, args, place, stdin);
  const env = await executeAuditedOp(op, stateObj, args, ctx, place, config, s);
  outputSuccess(env, s.global.json);
  return env.exit;
}

/**
 * The arguments of an operation from the words of its call, refused before any state is read.
 * @param {Session} s
 * @param {Operation} op
 * @param {Words} w
 */
function operationArguments(s, op, w) {
  const args = argumentsFromWords(op, w);
  s.ref.argumentsObj = args;
  w.formNow();
  // `--state` on an operation that takes the disk is a word of the call, refused before any state is read (I.3.3,
  // I.4.4 The order of the tests).
  if (s.global.state !== null && TAKES_THE_DISK.has(op.name)) throw new RefusalError('R01', 'source', /** @type {any} */ (s.global.state));
  return args;
}

/** Attach stdin/edits context fields for writing operations. */
function attachWriteInputs(/** @type {any} */ ctx, /** @type {string} */ opName, /** @type {any} */ args, /** @type {Place} */ place, /** @type {any} */ stdin) {
  if (opName !== 'change' && opName !== 'keep' && opName !== 'start') return;
  Object.assign(ctx, { readStdin: () => readStdinText(stdin), edits_file: args.edits ?? undefined });
  if (args.edits !== null && args.edits !== undefined) {
    const readEdits = () => (args.edits === '-' ? readStdinText(stdin).toString('utf8') : readChangeText(args.edits, place.standDir));
    if (opName === 'keep') Object.assign(ctx, { readEditsText: readEdits });
    else Object.assign(ctx, { editsText: readEdits() });
  }
}

/** Run an operation under optional CLI `BASE_AUDIT` started+call logging. */
async function executeAuditedOp(/** @type {any} */ op, /** @type {any} */ stateObj, /** @type {any} */ args, /** @type {any} */ ctx, /** @type {Place} */ place, /** @type {any} */ config, /** @type {Session} */ s) {
  const audit = audited(op.name, args) ? cliAudit(place, config) : null;
  const callId = audit !== null ? randomUUID() : null;
  const refused = (/** @type {unknown} */ err) => makeRefusalEnvelope(err instanceof RefusalError ? err : defectOf(err), { operation: op.name, argumentsObj: args, source: s.ref.source, state: s.ref.state, digest: s.ref.digest }, s.catalog);
  if (audit !== null) {
    try {
      await audit.start(op.name, args, /** @type {string} */ (callId));
    } catch (err) {
      // The started line may stand where its append failed once its write began: the line of the refusal closes it,
      // where the record takes one; the refusal of the started line is the answer either way.
      try {
        await audit.record(refused(err), /** @type {string} */ (callId));
      } catch { /* the record refuses this line too: the refusal above says so */ }
      throw err;
    }
  }
  let env;
  try {
    env = answerEnvelope(op.name, args, s.ref, await OPERATION_CALLS[op.name](stateObj, args, ctx));
  } catch (err) {
    if (audit !== null) await audit.record(refused(err), /** @type {string} */ (callId));
    throw err;
  }
  if (audit !== null) await audit.record(env, /** @type {string} */ (callId));
  return env;
}

/** The operations of the command line that append to the record `BASE_AUDIT` names (program 4.7). */
const AUDITED = new Set(['keep', 'run']);

/** Whether a call appends to that record: `keep`, `run`, and `allow` that writes or drops a line. @param {string} name @param {any} args */
const audited = (name, args) => AUDITED.has(name) || (name === 'allow' && (args.expect != null || args.drop != null));

/** The address the record names: the argument `address`, or for `allow` the subject written or dropped. @param {string} name @param {any} args */
function auditAddress(name, args) {
  if (name === 'allow') return args.subject ?? args.drop ?? null;
  return typeof args.address === 'string' ? args.address : null;
}

/**
 * The record of a call of the command line, under `BASE_AUDIT`: writes a `started` line before the act and a `call`
 * line after with the same `call_id`, folder named by its root, no subject (X232). The record lies outside the state,
 * like the one of `serve --audit`. A line that cannot be appended refuses the call, as on the server.
 * @param {Place} place @param {any} config
 */
function cliAudit(place, config) {
  const file = process.env.BASE_AUDIT;
  if (!file) return null;
  if (file !== AUDIT_STDERR) assertOutputPathOutsideState(file, place.standDir, place.standRoot, 'BASE_AUDIT');
  const audit = openAudit({ file, standDir: place.standDir, configDir: userConfigDir(), lockTimeLimit: config.lock_time_limit, words: false });
  const folder = basename(resolveRealpath(place.standRoot));
  return {
    /** @param {string} opName @param {any} args @param {string} callId */
    start: (opName, args, callId) => audit.append({
      event: 'started',
      call_id: callId,
      folder,
      subject: null,
      tool: opName,
      operation: opName,
      address: auditAddress(opName, args),
    }),
    /** @param {any} envelope @param {string} callId */
    record: (envelope, callId) => audit.append(callRecord({
      callId, folder, subject: null, tool: envelope.operation, envelope, allowance: allowanceOf(envelope), wordsOf: audit.wordsOf,
      address: auditAddress(envelope.operation, envelope.arguments || {}),
    })),
  };
}

/**
 * The allowance a call used or gave, as the record names it: for `run`, the tool and its digest; for `allow`, the
 * subject and the digest of a line written; null otherwise, a drop included.
 * @param {any} envelope
 */
function allowanceOf(envelope) {
  const r = envelope.result;
  if (envelope.operation === 'allow') return r && typeof r.written === 'string' ? `${r.written} ${r.digest}` : null;
  return envelope.operation === 'run' && r && r.allowance && (r.allowance.by === 'bytes' || r.allowance.by === 'grant') ? `${r.tool} ${r.digest}` : null;
}

/**
 * The refusal of a call, printed in the language its words or its configuration ask for; returns its exit code.
 * @param {Session} s
 * @param {any} err
 */
function refuse(s, err) {
  let op = s.op;
  if (op === null && err instanceof RefusalError && typeof err.operationRead === 'string') op = err.operationRead;
  if (err instanceof RefusalError && err.code === 'R03' && (!err.findings || err.findings.length === 0)) {
    err.findings = s.ref.errorFindings;
  }
  // A refusal of the configuration itself (R07) is printed in English: its table is what could not be read.
  if (!s.languageRead && !(err instanceof RefusalError && err.code === 'R07')) {
    s.catalog = languageOfWords(s.argv) ?? s.catalog;
  }
  if (err instanceof RefusalError && typeof err.hintFor === 'function') {
    err.result = { hint: err.hintFor(s.catalog) };
  }
  return outputRefusal(err, {
    operation: op,
    argumentsObj: s.ref.argumentsObj,
    source: s.ref.source,
    state: s.ref.state,
    digest: s.ref.digest,
    asJson: s.global.json,
    catalog: s.catalog,
  });
}

/** The commands that are no operation (program §3.2), each with its handler; every other word is an operation. */
const COMMANDS = { help: runHelp, version: runVersion, data: runData, serve: runServe };

/**
 * One call of `base`: its words, then the handler of its operation or command; a refusal is printed by `refuse`.
 * @param {string[]} argv
 */
async function runCli(argv) {
  const s = newSession(argv);
  try {
    s.unicode = checkUnicodeSupport();
    const call = readCall(argv);
    s.global = call.global;
    // `--help` turns any call into `help` of its name: the call itself is not run.
    // `--version` is the one line of the release a script reads, before any other word is acted on.
    if (call.global.version) {
      process.stdout.write(`base ${PROGRAM_VERSION}\n`);
      return 0;
    }
    if (call.global.help) {
      s.op = 'help';
      return runHelp(s, { ...wordsOf(call), pos: call.op === null ? [] : [call.op] });
    }
    s.op = call.op || 'help';
    const handler = Object.hasOwn(COMMANDS, s.op) ? COMMANDS[s.op] : runOperation;
    return await handler(s, wordsOf(call));
  } catch (err) {
    return refuse(s, err);
  }
}

/**
 * The program as started: `runCli`, and for an error that escapes it (a refusal that cannot be printed because its
 * row or its message is missing), one refusal R09 printed with fixed English words and exit 3, the exit of R09, so
 * that no call ends on an unhandled rejection (program §2.5).
 * @param {string[]} argv
 * @param {(argv: string[]) => Promise<number>} [run]
 */
export async function runMain(argv, run = runCli) {
  try {
    return await run(argv);
  } catch (err) {
    writeTrace(err);
    const refusal = { code: 'R09', cause: 'defect', message: 'The program failed. This is a defect of the program.', argument: null };
    if (wantsJson(argv)) process.stdout.write(JSON.stringify(makeEnvelope({ exit: 3, refusal })) + '\n');
    else process.stderr.write(`refused: ${refusal.code} ${refusal.cause}: ${refusal.message}\n`);
    return 3;
  }
}

/**
 * An error the program did not expect, as the refusal R09 `defect` with no argument: what the runtime reports can
 * hold paths of this machine and changes with the engine, so it stands on the standard error, never in the answer
 * (program §2.4).
 * @param {any} err
 */
function defectOf(err) {
  writeTrace(err);
  return new RefusalError('R09', 'defect', null);
}

/** The trace of an error the program did not expect, on the standard error. @param {any} err */
function writeTrace(err) {
  process.stderr.write(`base: R09 defect: ${err && err.stack ? err.stack : String(err)}\n`);
}

// This file is the program when node was started on it, through a link or not. If the two paths cannot be compared,
// the program cannot tell whether it was started, and says so instead of ending with no word and exit 0 (R09).
const __isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return realPath(fileURLToPath(import.meta.url)) === realPath(resolve(process.argv[1]));
  } catch (err) {
    process.exitCode = outputRefusal(err, { asJson: wantsJson(process.argv.slice(2)), catalog: createMessageCatalog('en') });
    return false;
  }
})();

if (__isMain) {
  // A reader that closes standard output early (`base check | head -1`) ends what is printed, never the meaning
  // of the exit code (program §2.5): nothing more is written, nothing is printed on standard error, and the exit code
  // is the one of the result. Any other error of a stream is no such case and stays loud.
  for (const stream of [process.stdout, process.stderr]) {
    stream.on('error', (/** @type {NodeJS.ErrnoException} */ err) => {
      if (err && (err.code === 'EPIPE' || err.code === 'ENOTCONN' || err.code === 'ECONNRESET')) return;
      throw err;
    });
  }
  runMain(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
