// The configuration (program §7.1, §7.4): read once per call, every key checked in the order below, and refused
// whole at the first fault (R07), never applied in part. Without a file, the defaults are the configuration.

import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { NOT_REGULAR } from './consent.mjs';
import { readNoFollow } from './fsport.mjs';
import { kernelAtStart } from './kernels.mjs';
import { readHead } from './m/head.mjs';
import { programSuite } from './m/program.mjs';
import { readTsv } from './m/tsv.mjs';
import { getData } from './data.mjs';
import { RefusalError } from './envelope.mjs';
import { THING_KINDS, VIEW_COLUMNS } from './find-shape.mjs';
import { META_KEY_RE } from './header.mjs';
import { MAX_TIME_LIMIT_SECONDS } from './lock.mjs';
import { createMessageCatalog, loadMessageOverlayFile, shippedLanguages, shippedOverlay } from './messages.mjs';
import { isPathAtOrBelowRoot } from './paths.mjs';
import { resolveProgram } from './programs.mjs';
import { readOwnedFileNoFollow } from './owned-file.mjs';
import { parseStrictJson } from './safe-json.mjs';

const DEFAULT_INTERPRETERS = {
  '.py': ['python3'],
  '.mjs': ['node'],
  '.js': ['node'],
  '.sh': ['sh'],
};

// Python for Windows installs `py` and `python`, and no `python3`: there the default for `.py` is `py -3` where `py`
// is found in PATH, else `python`.
export function defaultInterpreters() {
  if (process.platform !== 'win32') return DEFAULT_INTERPRETERS;
  return { ...DEFAULT_INTERPRETERS, '.py': resolveProgram('py').path !== null ? ['py', '-3'] : ['python'] };
}

// The maps of the configuration whose keys come from its file (an extension, a language tag) have no prototype, and
// are read by own key only: a key such as `constructor` or `__proto__` is a key like any other, never a member that
// every object has.
const ownMap = (from = {}) => Object.assign(Object.create(null), from);

const TOP_KEYS = new Set([
  'lang',
  'messages',
  'interpreters',
  'time_limit',
  'modules',
  'finders',
  'module_time_limit',
  'lock_time_limit',
  'rename_time_limit',
  'attest_time_limit',
  'fetch_time_limit',
  'studio_views',
  'studio_extensions',
  'verifiers',
  'behind_hosts',
  'tool_sandbox',
  'allow_at_terminal',
  'serve_additions',
]);

/**
 * The additions to the tool protocol that `serve` announces only when the key `serve_additions` names them, each its
 * own switch: MCP resources for reading `at` and `facts`, the prompts of the guide, and an output schema on each tool.
 */
export const SERVE_ADDITIONS = Object.freeze(['resources', 'prompts', 'output_schemas']);

const VIEW_KEYS = ['id', 'label', 'where', 'columns', 'group_by'];
const VIEW_WHERE_KEYS = ['kind', 'part', 'meta'];
const EXT_KEYS = ['id', 'label', 'slot', 'file', 'backend'];
const EXT_SLOTS = ['top-tab', 'thing-drawer', 'simulate-panel'];
// `timeout_ms` of a backend and `timeout` of a verifier are the old names of their `time_limit`: still read, and named
// in `renamed`, which the command line says on its standard error.
const EXT_BACKEND_KEYS = ['cmd', 'time_limit', 'timeout_ms'];
const VERIFIER_KEYS = ['id', 'command', 'time_limit', 'timeout'];
// The id of a view, an extension or a verifier has the form of a key of a header: a slug that starts with a letter.
const ID_RE = META_KEY_RE;

/** Detect the language of a folder's root kernel from `AGENTS.md`, or null if absent/unrecognized (X104). */
function detectRootKernelLang(rootDir) {
  if (!rootDir) return null;
  let bytes;
  try {
    bytes = readNoFollow(join(rootDir, 'AGENTS.md'));
  } catch {
    return null;
  }
  if (bytes === null || bytes === NOT_REGULAR) return null;
  const raw = bytes.toString('utf8');
  const body = raw.startsWith('\uFEFF') ? raw.slice(1) : raw;
  const lines = body.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const head = readHead(lines, true, programSuite());
  if (head.titleIndex < 0) return null;
  let idx = head.blockNext;
  while (idx < lines.length && /^[ \t]*$/.test(lines[idx])) idx++;
  const kernel = kernelAtStart(lines.slice(idx).join('\n'));
  return kernel ? kernel.language : null;
}

/**
 * The configuration of a call and its table of messages: the file named by `--config`, else by `BASE_CONFIG`, else
 * the defaults. Language order: `--lang` > root kernel language > config (only without a kernel) > `'en'`.
 * @param {{ configPath?: string | null, langFlag?: string | null, standDir?: string, rootDir?: string | null, rootDirs?: string[] | null }} opts
 */
export function loadConfig({ configPath, langFlag, standDir, rootDir, rootDirs = null }) {
  const effectivePath = configPath || (process.env.BASE_CONFIG ? process.env.BASE_CONFIG : null);
  const roots = rootDirs && rootDirs.length > 0 ? rootDirs : (rootDir ? [rootDir] : []);
  const cfg = {
    path: null,
    lang: 'en',
    langExplicit: false,
    messages: ownMap(),
    interpreters: ownMap(defaultInterpreters()),
    time_limit: 60,
    modules: {},
    finders: ownMap(),
    module_time_limit: 600,
    lock_time_limit: 10,
    rename_time_limit: 10,
    attest_time_limit: 120,
    fetch_time_limit: 120,
    studio_views: [],
    studio_extensions: [],
    verifiers: [],
    // No origin is asked by `check --behind` unless its host is listed (CONCEPTION 6.5).
    behind_hosts: [],
    // A tool's script runs in the system's sandbox only where the person asks for it (tool-sandbox.mjs).
    tool_sandbox: false,
    // `allow --expect` writes a line without the terminal exchange unless the person asks for it (program 2.17).
    allow_at_terminal: false,
    /** @type {Array<[string, string]>} the old keys read, each with the key that replaces it */
    renamed: [],
    // No addition to the tool protocol is announced unless it is named.
    serve_additions: [],
  };
  if (effectivePath) {
    readConfigFile(cfg, effectivePath, standDir, roots);
    cfg.path = effectivePath;
  }
  const kernelLang = detectRootKernelLang(rootDir);
  let chosenLang = 'en';
  let languageRule = 'default';
  if (langFlag) {
    chosenLang = langFlag;
    languageRule = 'flag';
  } else if (kernelLang) {
    chosenLang = kernelLang;
    languageRule = 'kernel';
  } else if (cfg.langExplicit) {
    chosenLang = cfg.lang;
    languageRule = 'config';
  }
  return { config: cfg, languageRule, ...messagesOf(cfg, chosenLang) };
}

/** The file of the configuration, read into `cfg` section by section, in the order the faults are refused. */
function readConfigFile(cfg, where, standDir, roots) {
  const absCfg = isAbsolute(where) ? where : resolve(standDir, where);
  if (isInsideAnyRoot(absCfg, roots)) throw new RefusalError('R07', 'inside the root', where);
  const raw = readOwnedFileNoFollow(absCfg, where, 'R07');
  let parsed;
  try {
    parsed = parseStrictJson(raw);
  } catch {
    throw new RefusalError('R07', 'not JSON', where);
  }
  if (!isPlainObject(parsed)) throw new RefusalError('R07', 'not JSON', where);
  for (const k of Object.keys(parsed)) {
    if (!TOP_KEYS.has(k)) throw new RefusalError('R07', 'unknown key', `${where} ${k}`);
  }

  const ctx = { where, configDir: dirname(absCfg), roots, renamed: cfg.renamed };
  if (parsed.lang !== undefined) {
    cfg.lang = readLang(parsed.lang, ctx);
    cfg.langExplicit = true;
  }
  if (parsed.messages !== undefined) cfg.messages = readMessages(parsed.messages, ctx);
  if (parsed.interpreters !== undefined) readInterpreters(parsed.interpreters, ctx, cfg.interpreters);
  for (const key of DURATION_KEYS) {
    if (parsed[key] !== undefined) cfg[key] = readDuration(parsed[key], ctx, key);
  }
  if (parsed.modules !== undefined) cfg.modules = readModules(parsed.modules, ctx);
  if (parsed.finders !== undefined) cfg.finders = readFinders(parsed.finders, ctx);
  // A view and an extension are both reached by their id in Studio: no two of them share one.
  const usedIds = new Set();
  if (parsed.studio_views !== undefined) cfg.studio_views = readViews(parsed.studio_views, ctx, usedIds);
  if (parsed.studio_extensions !== undefined) cfg.studio_extensions = readExtensions(parsed.studio_extensions, ctx, usedIds);
  if (parsed.verifiers !== undefined) cfg.verifiers = readVerifiers(parsed.verifiers, ctx);
  if (parsed.behind_hosts !== undefined) cfg.behind_hosts = readBehindHosts(parsed.behind_hosts, ctx);
  for (const key of FLAG_KEYS) {
    if (parsed[key] !== undefined) cfg[key] = readFlag(parsed[key], ctx, key);
  }
  if (parsed.serve_additions !== undefined) cfg.serve_additions = readServeAdditions(parsed.serve_additions, ctx);
}

/** A key whose value is `true` or `false`. @param {unknown} value @param {{ where: string }} ctx @param {string} key */
function readFlag(value, ctx, key) {
  if (typeof value !== 'boolean') throw refuseType(ctx, key);
  return value;
}

/** The language of the call and its table of messages: a language other than English needs a table named for it. */
function messagesOf(cfg, lang) {
  let overlay = null;
  let messagesState = null;
  if (Object.hasOwn(cfg.messages, lang)) {
    const res = loadMessageOverlayFile(cfg.messages[lang]);
    if (!res.ok) {
      throw new RefusalError(
        'R07',
        'no messages',
        res.line === null ? `${lang} ${cfg.messages[lang]}` : `${lang} ${cfg.messages[lang]}:${res.line}`
      );
    }
    overlay = res.map;
    messagesState = res.state;
  } else if (lang !== 'en' && shippedLanguages().includes(lang)) {
    ({ map: overlay, state: messagesState } = shippedOverlay(lang));
  } else if (lang !== 'en') {
    throw new RefusalError('R07', 'no messages', lang);
  }
  return { catalog: createMessageCatalog(lang, overlay), lang, messagesState };
}

// ---------------------------------------------------------------------------------------------------------------
// The sections
// ---------------------------------------------------------------------------------------------------------------

function readLang(value, ctx) {
  if (typeof value !== 'string' || value.length === 0) throw refuseType(ctx, 'lang');
  return value;
}

/** language tag -> the absolute path of its table, which lies outside every root. */
function readMessages(value, ctx) {
  if (!isPlainObject(value)) throw refuseType(ctx, 'messages');
  const out = ownMap();
  for (const [tag, p] of Object.entries(value)) {
    if (typeof p !== 'string' || p.length === 0) throw refuseType(ctx, `messages.${tag}`);
    out[tag] = pathOutsideRoots(p, ctx);
  }
  return out;
}

/** Each extension (`.rb`) and its command, added to the defaults or replacing one of them. */
function readInterpreters(value, ctx, interpreters) {
  if (!isPlainObject(value)) throw refuseType(ctx, 'interpreters');
  for (const [ext, cmd] of Object.entries(value)) {
    if (!ext.startsWith('.') || !isNonEmptyStringArray(cmd)) throw refuseType(ctx, `interpreters.${ext}`);
    interpreters[ext] = resolveCommand(cmd, ctx);
  }
}

/** The keys of the configuration that hold a duration, in whole seconds. */
const DURATION_KEYS = ['time_limit', 'module_time_limit', 'lock_time_limit', 'rename_time_limit', 'attest_time_limit', 'fetch_time_limit'];
// The keys whose value is `true` or `false`.
const FLAG_KEYS = ['tool_sandbox', 'allow_at_terminal'];

/**
 * A duration: a whole number of seconds, 1 or more, and at most MAX_TIME_LIMIT_SECONDS, the longest wait a timer of
 * the runtime keeps; a longer one would end at once, so it is refused with the key, never cut short in silence.
 */
function readDuration(value, ctx, key) {
  if (!isPosInt(value) || value > MAX_TIME_LIMIT_SECONDS) throw refuseType(ctx, key);
  return value;
}

/**
 * The user's configuration directory (CONCEPTION 6.5): `$XDG_CONFIG_HOME/base`, else `~/.config/base`; on Windows
 * `%APPDATA%\base`. It holds the user record `met.jsonl` beside the allowance file. A relative value of a variable is
 * not a place: it would depend on the folder the call stands in, so it is passed over as if unset.
 */
export function userConfigDir(env = process.env) {
  if (process.platform === 'win32' && env.APPDATA && isAbsolute(env.APPDATA)) return join(env.APPDATA, 'base');
  if (env.XDG_CONFIG_HOME && isAbsolute(env.XDG_CONFIG_HOME)) return join(env.XDG_CONFIG_HOME, 'base');
  const home = env.HOME && isAbsolute(env.HOME) ? env.HOME : homedir();
  return join(home, '.config', 'base');
}

/** The command of the module `finding` and of the module `conversation`; there is no other module. */
function readModules(value, ctx) {
  if (!isPlainObject(value)) throw refuseType(ctx, 'modules');
  const out = {};
  for (const [name, cmd] of Object.entries(value)) {
    if (name !== 'finding' && name !== 'conversation') throw new RefusalError('R07', 'unknown key', `${ctx.where} modules.${name}`);
    if (!isNonEmptyStringArray(cmd)) throw refuseType(ctx, `modules.${name}`);
    out[name] = resolveCommand(cmd, ctx);
  }
  return out;
}

/** @type {Set<string> | null} */
let builtinFinderNames = null;

/** The names of built-in finders in data/finders.tsv, cached once so configured names cannot shadow them. */
function registeredBuiltinFinders() {
  builtinFinderNames ??= new Set(readTsv(getData('finders.tsv'), 'finders.tsv').rows.map(([name]) => name));
  return builtinFinderNames;
}

/** Named external finders for `find --finder <name>` and `test --finder <name>` (AR5 C). @param {any} value @param {any} ctx */
function readFinders(value, ctx) {
  if (!isPlainObject(value)) throw refuseType(ctx, 'finders');
  const builtins = registeredBuiltinFinders();
  const out = ownMap();
  for (const [name, cmd] of Object.entries(value)) {
    if (!ID_RE.test(name) || name === 'finding' || builtins.has(name)) throw refuseType(ctx, `finders.${name}`);
    if (!isNonEmptyStringArray(cmd)) throw refuseType(ctx, `finders.${name}`);
    out[name] = resolveCommand(cmd, ctx);
  }
  return out;
}

// A language tag of a label: `en`, `fr`, or another tag a table of messages may add (7.4).
const LABEL_LANG_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{1,8})*$/;

/**
 * The label of a view or an extension: one string for every language, or one string per language, `{"en": ...,
 * "fr": ...}`, where `en` is given, since it is the one a page in another language falls back to (program §7.1).
 * @param {unknown} label
 */
function isLabel(label) {
  if (typeof label === 'string') return label.length > 0;
  if (!isPlainObject(label) || typeof (/** @type {Record<string, unknown>} */ (label)).en !== 'string') return false;
  return Object.entries(/** @type {Record<string, unknown>} */ (label)).every(([lang, text]) => LABEL_LANG_RE.test(lang) && typeof text === 'string' && text.length > 0);
}

/** The views of Studio, each kept as written once every key of it is checked. */
function readViews(value, ctx, usedIds) {
  if (!Array.isArray(value)) throw refuseType(ctx, 'studio_views');
  return value.map((v, i) => {
    if (!isPlainObject(v)) throw refuseType(ctx, `studio_views[${i}]`);
    if (typeof v.id !== 'string' || !ID_RE.test(v.id) || usedIds.has(v.id)) throw refuseType(ctx, `studio_views[${i}].id`);
    const at = `studio_views[${v.id}]`;
    refuseUnknownKeys(v, VIEW_KEYS, ctx, at);
    if (!isLabel(v.label)) throw refuseType(ctx, `${at}.label`);
    readViewWhere(v.where, ctx, at);
    if (!isListOfDistinct(v.columns)) throw refuseType(ctx, `${at}.columns`);
    for (const col of v.columns) {
      if (typeof col !== 'string') throw refuseType(ctx, `${at}.columns`);
      const isMetaCol = col.startsWith('meta.') && META_KEY_RE.test(col.slice(5));
      if (!VIEW_COLUMNS.includes(col) && !isMetaCol) {
        throw refuseUnknown(ctx, `${at}.columns names no column: ${col}; allowed: ${VIEW_COLUMNS.join(', ')}, or meta.<key>`);
      }
    }
    if (v.group_by !== undefined) {
      if (!isListOfDistinct(v.group_by)) throw refuseType(ctx, `${at}.group_by`);
      for (const g of v.group_by) {
        if (typeof g !== 'string') throw refuseType(ctx, `${at}.group_by`);
        if (!v.columns.includes(g)) {
          throw refuseUnknown(ctx, `${at}.group_by names no column of this view: ${g}; allowed: ${v.columns.join(', ')}`);
        }
      }
    }
    usedIds.add(v.id);
    return { ...v, label: typeof v.label === 'string' ? v.label : { ...v.label } };
  });
}

/** The filters of a view: one kind or several, a part, and values of `Meta:` keys. */
function readViewWhere(where, ctx, at) {
  if (!isPlainObject(where)) throw refuseType(ctx, `${at}.where`);
  refuseUnknownKeys(where, VIEW_WHERE_KEYS, ctx, `${at}.where`);
  if (where.kind !== undefined) {
    const kinds = typeof where.kind === 'string' ? [where.kind] : where.kind;
    if (!isListOfDistinct(kinds)) throw refuseType(ctx, `${at}.where.kind`);
    for (const kind of kinds) {
      if (typeof kind !== 'string') throw refuseType(ctx, `${at}.where.kind`);
      if (!THING_KINDS.includes(kind)) throw refuseUnknown(ctx, `${at}.where.kind names no kind: ${kind}; allowed: ${THING_KINDS.join(', ')}`);
    }
  }
  if (where.part !== undefined && (typeof where.part !== 'string' || where.part.length === 0)) throw refuseType(ctx, `${at}.where.part`);
  if (where.meta !== undefined) {
    if (!isPlainObject(where.meta) || Object.keys(where.meta).length === 0) throw refuseType(ctx, `${at}.where.meta`);
    for (const [mk, mv] of Object.entries(where.meta)) {
      if (typeof mv !== 'string' || mk.length === 0) throw refuseType(ctx, `${at}.where.meta`);
    }
  }
}

/**
 * The extensions of Studio: their page and the command of their backend, both outside every root. The page is read
 * here, once, and kept as `page`: the server serves these bytes and makes their policy from them, so a page that
 * cannot be read is refused with the configuration and the server reads no file of an extension again.
 */
function readExtensions(value, ctx, usedIds) {
  if (!Array.isArray(value)) throw refuseType(ctx, 'studio_extensions');
  return value.map((ext, i) => {
    if (!isPlainObject(ext)) throw refuseType(ctx, `studio_extensions[${i}]`);
    if (typeof ext.id !== 'string' || !ID_RE.test(ext.id) || usedIds.has(ext.id)) throw refuseType(ctx, `studio_extensions[${i}].id`);
    const at = `studio_extensions[${ext.id}]`;
    refuseUnknownKeys(ext, EXT_KEYS, ctx, at);
    if (!isLabel(ext.label)) throw refuseType(ctx, `${at}.label`);
    if (typeof ext.slot !== 'string') throw refuseType(ctx, `${at}.slot`);
    if (!EXT_SLOTS.includes(ext.slot)) throw refuseUnknown(ctx, `${at}.slot names no slot: ${ext.slot}; allowed: ${EXT_SLOTS.join(', ')}`);
    if (typeof ext.file !== 'string' || ext.file.length === 0) throw refuseType(ctx, `${at}.file`);
    const absFile = pathOutsideRoots(ext.file, ctx);
    const page = readOwnedFileNoFollow(absFile, ext.file, 'R07');
    const backend = ext.backend === undefined ? null : readBackend(ext.backend, ctx, at);
    usedIds.add(ext.id);
    return { id: ext.id, label: typeof ext.label === 'string' ? ext.label : { ...ext.label }, slot: ext.slot, file: absFile, page, backend };
  });
}

function readBackend(backend, ctx, at) {
  if (!isPlainObject(backend)) throw refuseType(ctx, `${at}.backend`);
  refuseUnknownKeys(backend, EXT_BACKEND_KEYS, ctx, `${at}.backend`);
  if (!isNonEmptyStringArray(backend.cmd)) throw refuseType(ctx, `${at}.backend.cmd`);
  const timeLimit = renamedDuration(backend, { old: 'timeout_ms', perSecond: 1000 }, ctx, `${at}.backend`);
  return { cmd: resolveCommand(backend.cmd, ctx), time_limit: timeLimit };
}

/**
 * The `time_limit` of an entry in whole seconds, or null where it gives none. The old key is read too, in its unit
 * (`perSecond` of them make a second, rounded up), and named in `ctx.renamed`; an entry that gives both is refused.
 * @param {any} entry @param {{ old: string, perSecond: number }} oldKey @param {any} ctx @param {string} at
 */
function renamedDuration(entry, { old, perSecond }, ctx, at) {
  if (entry.time_limit !== undefined && entry[old] !== undefined) throw refuseType(ctx, `${at}.${old}`);
  if (entry.time_limit !== undefined) return readDuration(entry.time_limit, ctx, `${at}.time_limit`);
  if (entry[old] === undefined) return null;
  if (!isPosInt(entry[old])) throw refuseType(ctx, `${at}.${old}`);
  ctx.renamed.push([`${at}.${old}`, `${at}.time_limit`]);
  return readDuration(Math.ceil(entry[old] / perSecond), ctx, `${at}.${old}`);
}

/**
 * The verifiers of a play of the bench (scripts/bench.mjs `--play`), outside the program, which reads them from this
 * configuration: an id of their own, a command, and a time limit of their own if given.
 */
function readVerifiers(value, ctx) {
  if (!Array.isArray(value)) throw refuseType(ctx, 'verifiers');
  const ids = new Set();
  return value.map((vf, i) => {
    if (!isPlainObject(vf)) throw refuseType(ctx, `verifiers[${i}]`);
    if (typeof vf.id !== 'string' || !ID_RE.test(vf.id) || ids.has(vf.id)) throw refuseType(ctx, `verifiers[${i}].id`);
    const at = `verifiers[${vf.id}]`;
    refuseUnknownKeys(vf, VERIFIER_KEYS, ctx, at);
    if (!isNonEmptyStringArray(vf.command)) throw refuseType(ctx, `${at}.command`);
    const timeLimit = renamedDuration(vf, { old: 'timeout', perSecond: 1 }, ctx, at);
    const command = resolveCommand(vf.command, ctx);
    ids.add(vf.id);
    return { id: vf.id, command, time_limit: timeLimit };
  });
}

// A host as `check --behind` compares it: a name or an address, with no scheme, user, port or path, so that a value
// such as `https://forge.example` is refused and never read as a host that no origin names.
const HOST_RE = /^(?:[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?|\[[0-9a-f:.]+\])$/;

/** The hosts whose origins `check --behind` asks: lower-case host names, none twice; an empty list asks none. */
function readBehindHosts(value, ctx) {
  if (!Array.isArray(value)) throw refuseType(ctx, 'behind_hosts');
  const seen = new Set();
  value.forEach((h, i) => {
    if (typeof h !== 'string' || !HOST_RE.test(h) || seen.has(h)) throw refuseType(ctx, `behind_hosts[${i}]`);
    seen.add(h);
  });
  return [...seen];
}

/** The additions `serve` announces: names of SERVE_ADDITIONS, none twice. @param {unknown} value @param {any} ctx */
function readServeAdditions(value, ctx) {
  if (!Array.isArray(value)) throw refuseType(ctx, 'serve_additions');
  const seen = new Set();
  value.forEach((name, i) => {
    if (typeof name !== 'string' || !SERVE_ADDITIONS.includes(name) || seen.has(name)) throw refuseType(ctx, `serve_additions[${i}]`);
    seen.add(name);
  });
  return [...seen];
}

// ---------------------------------------------------------------------------------------------------------------
// The refusals, and the paths a configuration names
// ---------------------------------------------------------------------------------------------------------------

/** @param {any} ctx @param {string} key */
const refuseType = (ctx, key) => new RefusalError('R07', 'type', `${ctx.where} ${key}`);
/** @param {any} ctx @param {string} what */
const refuseUnknown = (ctx, what) => new RefusalError('R07', 'unknown key', `${ctx.where} ${what}`);

/** @param {Record<string, unknown>} obj @param {string[]} allowed @param {any} ctx @param {string} at */
function refuseUnknownKeys(obj, allowed, ctx, at) {
  for (const k of Object.keys(obj)) {
    if (!allowed.includes(k)) throw refuseUnknown(ctx, `${at} has the unknown key ${k}; allowed: ${allowed.join(', ')}`);
  }
}

/** A path of the configuration, counted from the folder of its file. @param {string} p @param {any} ctx */
function resolveFromConfig(p, ctx) {
  return isAbsolute(p) ? p : resolve(ctx.configDir, p);
}

/** A file the configuration names lies outside every root: the folder it configures never configures itself. @param {string} p @param {any} ctx */
function pathOutsideRoots(p, ctx) {
  const abs = resolveFromConfig(p, ctx);
  if (isInsideAnyRoot(abs, ctx.roots)) throw new RefusalError('R07', 'inside the root', p);
  return abs;
}

/**
 * A command, with each word that is a relative path made absolute from the folder of the configuration.
 * @param {string[]} cmd @param {any} ctx
 */
function resolveCommand(cmd, ctx) {
  for (const word of cmd) {
    if (/^-[^=]*=\.{1,2}[/\\]/.test(word)) throw new RefusalError('R07', 'type', `${ctx.where} ${word}`);
    if (hasPathSep(word)) pathOutsideRoots(word, ctx);
  }
  return cmd.map((w, i) => (isRelativePathWord(w, i, ctx) ? resolve(ctx.configDir, w) : w));
}

/** @param {string} word @param {number} index @param {any} ctx */
function isRelativePathWord(word, index, ctx) {
  if (!hasPathSep(word) || isAbsolute(word)) return false;
  if (index === 0 || /^\.{1,2}[/\\]/.test(word)) return true;
  return !word.startsWith('-') && existsSync(resolve(ctx.configDir, word));
}

/** @param {string} word */
function hasPathSep(word) {
  return word.includes('/') || word.includes('\\');
}

/** @param {string} absPath @param {Array<string | null>} roots */
function isInsideAnyRoot(absPath, roots) {
  return roots.some((r) => r && isPathAtOrBelowRoot(absPath, r));
}

/** @param {unknown} v */
function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** @param {unknown} v */
function isPosInt(v) {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1;
}

/** @param {unknown} v */
function isNonEmptyStringArray(v) {
  return Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string' && x.length > 0);
}

/** A list of one value or more, none twice. @param {unknown} v */
function isListOfDistinct(v) {
  return Array.isArray(v) && v.length > 0 && new Set(v).size === v.length;
}
