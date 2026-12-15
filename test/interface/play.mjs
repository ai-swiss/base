// The player of the interface suite (suite-interface/): a vector is a folder and a list of steps, each step a change
// of the folder made by the runner or one call of the program in the JSON form, with what its envelope must hold.
//
// A vector is played in a fresh temporary directory, with a private user configuration directory per user it names
// (the user record and the allowance file live there), so that no vector sees another's agreement. Every failure is a
// sentence that names the vector, the step, the member and both values; nothing that is not understood passes: a step
// or a matcher of an unknown form fails the vector.

import { spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { PRODUCT_NEXT, productHead } from '../../scripts/check-held.mjs';
import { GIT_PROGRAM, git, realPath } from '../lib/harness.mjs';
import { serverCall, stepWithoutServer } from './door-server.mjs';

/**
 * @typedef {{ command: string[], root: string, door?: 'cli' | 'server', record?: Call[], faults?: { at: string, message: string }[] }} Program
 * the words that start the program, the repository whose suite/ gives the folders, the door the calls pass (the
 * command line by default), where each call of a vector is recorded, and where the failure of a step is written
 * instead of ending the play, when those lists are given
 */
/** @typedef {{ at: string, words: string[], dirs: string[], envelope: any, door: string[] }} Call one call of a vector as it was answered, with the directory of its play as given and as its real path */
/** @typedef {Record<string, any>} Vector */
/** @typedef {{ dir: string, homesDir: string, root: string, homes: Map<string, string>, vars: Map<string, any>, program: Program, last: any, at: string | null }} Play */

// The identity git reads from the private HOME of a user of a vector; the program removes every GIT_* variable.
const GITCONFIG = '[user]\n\tname = BASE Test\n\temail = test@base.invalid\n[commit]\n\tgpgsign = false\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n';

/** @type {Map<string, Record<string, string>> | null} */
let suiteFolders = null;

/**
 * The files of a vector of the format's suite, by its id, each value decoded from base64 (the hut is `text:3`).
 * @param {string} root @param {string} id
 * @returns {Record<string, string>}
 */
export function suiteFiles(root, id) {
  if (!suiteFolders) {
    suiteFolders = new Map();
    const text = gunzipSync(readFileSync(join(root, 'suite', 'vectors.jsonl.gz'))).toString('utf8');
    for (const line of text.split('\n')) {
      if (!line) continue;
      const v = JSON.parse(line);
      if (v.files) suiteFolders.set(v.id, v.files);
    }
  }
  const files = suiteFolders.get(id);
  if (!files) throw new Error(`the folder suite:${id} is no vector with files of suite/vectors.jsonl.gz`);
  return files;
}

/**
 * Writes the folder of a vector: `"suite:<id>"`, or `{suite, files, files64, remove}`: a vector of the format's suite,
 * then files given as text and as base64, then paths removed.
 * @param {string | Record<string, any>} spec @param {string} dir @param {string} root
 */
function writeFolder(spec, dir, root) {
  const s = typeof spec === 'string' ? { suite: spec.replace(/^suite:/, '') } : spec;
  mkdirSync(dir, { recursive: true });
  const put = (/** @type {string} */ p, /** @type {Buffer} */ b) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), b);
  };
  if (s.suite) for (const [p, b] of Object.entries(suiteFiles(root, s.suite))) put(p, Buffer.from(b, 'base64'));
  for (const [p, t] of Object.entries(s.files ?? {})) put(p, Buffer.from(String(t), 'utf8'));
  for (const [p, b] of Object.entries(s.files64 ?? {})) put(p, Buffer.from(String(b), 'base64'));
  for (const p of s.remove ?? []) rmSync(join(dir, p), { force: true });
}

/** The private configuration directory of a user of the vector, made on first use. @param {Play} play @param {string} who */
function homeOf(play, who) {
  let h = play.homes.get(who);
  if (!h) {
    h = join(play.homesDir, `home-${who}`);
    mkdirSync(join(h, '.config', 'base'), { recursive: true });
    writeFileSync(join(h, '.gitconfig'), GITCONFIG);
    play.homes.set(who, h);
  }
  return h;
}

const escapeRegex = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Each `${name}` of a string, a list or an object replaced by the value saved under that name; `${root}` is the root of
 * the folder, `${home}` the private home of the first user, and `${git}` the path of the git the suite runs, which a
 * tool started with a scrubbed environment is given by `--env`.
 * @param {any} value @param {Play} play @param {{ jsonStrings?: boolean, regex?: boolean }} [opts] @returns {any}
 */
function fill(value, play, { jsonStrings = false, regex = false } = {}) {
  const fmt = (/** @type {string} */ s, /** @type {boolean} */ inJson = jsonStrings) => {
    const base = inJson ? JSON.stringify(s).slice(1, -1) : s;
    return regex ? escapeRegex(base) : base;
  };
  if (typeof value === 'string') {
    const out = value.replace(/("?)\$\{([a-z0-9_]+)\}/gi, (/** @type {string} */ _whole, /** @type {string} */ q, /** @type {string} */ name) => {
      const quoted = q === '"' && regex;
      if (name === 'root') return q + fmt(play.root, jsonStrings || quoted);
      if (name === 'root_json') return q + fmt(play.root, true);
      if (name === 'home') return q + fmt(homeOf(play, 'a'), jsonStrings || quoted);
      if (name === 'git') return q + fmt(GIT_PROGRAM, jsonStrings || quoted);
      if (!play.vars.has(name)) throw new Error(`\${${name}} is used before a step saved it`);
      const v = play.vars.get(name);
      return q + (typeof v === 'string' ? fmt(v, jsonStrings || quoted) : JSON.stringify(v));
    });
    if (!jsonStrings && !regex && sep !== '/' && out.startsWith(`${play.root}/`)) return `${play.root}${sep}${out.slice(play.root.length + 1).replace(/\//g, sep)}`;
    return out;
  }
  if (Array.isArray(value)) return value.map((v) => fill(v, play, { jsonStrings, regex }));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, play, { jsonStrings, regex: regex || k === '$match' })]));
  }
  return value;
}

/** The value at a JSON pointer (`/a/0/b`); `undefined` where the path stands nowhere. @param {any} doc @param {string} pointer */
function at(doc, pointer) {
  if (pointer === '') return doc;
  if (!pointer.startsWith('/')) throw new Error(`${JSON.stringify(pointer)} is no JSON pointer: a pointer is empty or starts with /`);
  let cur = doc;
  for (const raw of pointer.slice(1).split('/')) {
    const key = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    if (cur === null || typeof cur !== 'object' || !Object.hasOwn(cur, key)) return undefined;
    cur = cur[key];
  }
  return cur;
}

const show = (/** @type {any} */ v) => (v === undefined ? 'nothing' : JSON.stringify(v));
/** @param {any} v */
function typeOf(v) {
  if (v === null) return 'null';
  return Array.isArray(v) ? 'array' : typeof v;
}
const isObject = (/** @type {any} */ v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const byBytes = (/** @type {string} */ a, /** @type {string} */ b) => Buffer.compare(Buffer.from(a), Buffer.from(b));

// The operators of a matcher: an object with one key that starts with `$`. Each returns null when it holds, else what
// was found against it.
/** @type {Record<string, (got: any, arg: any) => string | null>} */
const OPERATORS = {
  $absent: (got) => (got === undefined ? null : `${show(got)} where nothing stands`),
  $present: (got) => (got !== undefined ? null : 'nothing'),
  $type: (got, t) => (typeOf(got) === t ? null : `${show(got)}, of type ${typeOf(got)}, not ${t}`),
  $len: (got, n) => (Array.isArray(got) && got.length === n ? null : `${show(got)}, not a list of ${n}`),
  $minLen: (got, n) => (Array.isArray(got) && got.length >= n ? null : `${show(got)}, not a list of at least ${n}`),
  $keys: (got, keys) => {
    if (!isObject(got)) return `${show(got)}, no object with the members ${show(keys)}`;
    return same(Object.keys(got), keys) ? null : `the members ${show(Object.keys(got))}, not ${show(keys)}`;
  },
  // An entry holds the item as a value holds a matcher: deep equality, or the operator where the item is one.
  $includes: (got, item) => (Array.isArray(got) && got.some((g) => mismatch(g, item) === null) ? null : `${show(got)}, which holds no ${show(item)}`),
  $excludes: (got, item) => (!Array.isArray(got) || !got.some((g) => mismatch(g, item) === null) ? null : `${show(got)}, which holds ${show(item)}`),
  $match: (got, re) => {
    if (typeof got !== 'string') return `${show(got)}, which does not match /${re}/`;
    const rx = new RegExp(re, 'u');
    if (rx.test(got)) return null;
    if (got.includes('\\') && !re.includes('\\\\') && rx.test(got.replace(/\\/g, '/'))) return null;
    return `${show(got)}, which does not match /${re}/`;
  },
  $not: (got, v) => (!same(got, v) ? null : `${show(got)}, the value it must not be`),
  $any: (got, list) => (list.some((/** @type {any} */ m) => mismatch(got, m) === null) ? null : `${show(got)}, which matches none of ${show(list)}`),
  $sorted: (got) => (Array.isArray(got) && got.every((g, i) => i === 0 || byBytes(String(got[i - 1]), String(g)) <= 0) ? null : `${show(got)}, not sorted by bytes`),
  $each: (got, m) => {
    if (!Array.isArray(got)) return `${show(got)}, not a list`;
    for (const [i, g] of got.entries()) {
      const w = mismatch(g, m);
      if (w) return `entry ${i}: ${w}`;
    }
    return null;
  },
  $all: (got, ms) => ms.map((/** @type {any} */ m) => mismatch(got, m)).find((/** @type {string | null} */ w) => w) ?? null,
  // One of several matchers holds (`$any` compares values; this one applies matchers).
  $anyOf: (got, ms) => (ms.some((/** @type {any} */ m) => mismatch(got, m) === null) ? null : `${show(got)}, which none of ${show(ms)} holds`),
  $members: (got, map) => {
    for (const [p, m] of Object.entries(map)) {
      const w = mismatch(at(got, p), m);
      if (w) return `${p}: ${w}`;
    }
    return null;
  },
  // `[pointer, matcher]`: each entry of a list taken at the pointer (`/address`), then the list so made matched.
  $map: (got, [p, m]) => (Array.isArray(got) ? mismatch(got.map((g) => at(g, p)), m) : `${show(got)}, not a list`),
  // `[values, matcher]`: a list with the entries equal to one of the values taken off, then matched.
  $without: (got, [values, m]) => (Array.isArray(got) ? mismatch(got.filter((g) => !values.some((/** @type {any} */ v) => same(g, v))), m) : `${show(got)}, not a list`),
};

/** Deep equality of two JSON values, members in order. @param {any} a @param {any} b */
function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * What a value holds against a matcher: null when it holds, else a sentence. A matcher is a JSON value, compared
 * deeply, or an object with one key of OPERATORS.
 * @param {any} got @param {any} m @returns {string | null}
 */
export function mismatch(got, m) {
  if (m && typeof m === 'object' && !Array.isArray(m)) {
    const keys = Object.keys(m);
    if (keys.length === 1 && keys[0].startsWith('$')) {
      const op = OPERATORS[keys[0]];
      if (!op) throw new Error(`the matcher ${keys[0]} is no operator of test/interface/play.mjs`);
      return op(got, m[keys[0]]);
    }
  }
  return same(got, m) ? null : `${show(got)}, not ${show(m)}`;
}

/**
 * The words of one call of the program, its environment and its standard input.
 * @param {Play} play @param {Record<string, any>} step
 */
function callOf(play, step) {
  const who = step.user ?? 'a';
  const home = homeOf(play, who);
  const env = { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), APPDATA: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), LOCALAPPDATA: join(home, '.cache'), ...fill(step.env ?? {}, play) };
  const where = step.in ? join(play.root, step.in) : play.root;
  const form = step.text ? [] : ['--json'];
  const words = fill(step.call, play);
  return { args: [...play.program.command.slice(1), ...form, '-C', where, ...words], words, where, env, input: step.stdin === undefined ? undefined : fill(step.stdin, play) };
}

/**
 * One call of the program through the door of the play, its envelope parsed, recorded where the program keeps a
 * record. `door` holds what is wrong with the answer as an answer of that door (none on the command line).
 * @param {Play} play @param {Record<string, any>} step
 * @returns {{ status: number, text: string, err: string, envelope: any, door: string[] }}
 */
function call(play, step) {
  let got;
  if (play.program.door === 'server') {
    const none = stepWithoutServer(step);
    if (none) throw new Error(`base ${step.call.join(' ')} has no counterpart on the server: ${none}`);
    const { words, where, env } = callOf(play, step);
    got = serverCall({ command: play.program.command, where, env: { ...process.env, ...env }, words });
  } else got = cliCall(play, step);
  const record = play.program.record;
  if (record) record.push({ at: play.at ?? `call ${record.length + 1}`, words: fill(step.call, play), dirs: [play.dir, dirname(play.root)], envelope: got.envelope, door: got.door });
  return got;
}

/**
 * One call of the command line, its envelope parsed. A JSON form that is not one JSON object and a line feed is a
 * failure. A step with `detached: true` runs the program in a session of its own, with no controlling terminal (a
 * call that would ask a person at the terminal then finds none, wherever the suite runs).
 * @param {Play} play @param {Record<string, any>} step
 */
function cliCall(play, step) {
  const { args, env, input } = callOf(play, step);
  // spawnSync reads `detached` as spawn does (setsid on POSIX), though the types of node declare it for spawn alone.
  const options = /** @type {import('node:child_process').SpawnSyncOptionsWithStringEncoding} */ ({ env: { ...process.env, ...env }, input, encoding: 'utf8', timeout: 120000, maxBuffer: 64 * 1024 * 1024, detached: step.detached === true });
  const r = spawnSync(play.program.command[0], args, options);
  if (r.error) throw new Error(`the program could not be run: ${r.error.message}`);
  const status = r.status ?? 128;
  if (step.text) return { status, text: r.stdout, err: r.stderr, envelope: null, door: [] };
  if (!r.stdout.endsWith('}\n') || r.stdout.indexOf('\n') !== r.stdout.length - 1) {
    const err = r.stderr ? ` (standard error: ${r.stderr.slice(0, 300)})` : '';
    throw new Error(`the JSON form is not one line ended by a line feed: ${JSON.stringify(r.stdout.slice(0, 400))}${err}`);
  }
  return { status, text: r.stdout, err: r.stderr, envelope: JSON.parse(r.stdout), door: [] };
}

/**
 * The refusal of an envelope in the shape of its expectation: null, `[code, cause]`, or `[code, cause, argument]`
 * (the sentence is the product's and is never compared).
 * @param {any} e @param {any} m
 */
function refusalOf(e, m) {
  if (!e || e.refusal === null || !Array.isArray(m)) return e ? e.refusal : undefined;
  const [code, cause, argument] = Array.isArray(e.refusal)
    ? [e.refusal[0], e.refusal[1], e.refusal[3]]
    : [e.refusal.code, e.refusal.cause, e.refusal.argument];
  return m.length === 2 ? [code, cause] : [code, cause, argument];
}

/** @typedef {(got: { status: number, text: string, envelope: any }, m: any, check: (what: string, value: any, m: any) => void) => void} Judge */

const idsOf = (/** @type {any[] | undefined} */ list) => list?.map((x) => x.id);

// What Part 1 leaves to the product (I.4.2, I.4.3): a program may give those rows or not, so a vector that does not
// name one leaves it out before the ids are compared.
const PRODUCT_HEAD = productHead(join(dirname(fileURLToPath(import.meta.url)), '..', '..'));
/**
 * The ids of a list without those of the product that the expectation does not name.
 * @param {any[] | undefined} list @param {Set<string>} product @param {any} m
 */
const ownIds = (list, product, m) => idsOf(list)?.filter((id) => !product.has(id) || (Array.isArray(m) && m.includes(id)));
const byId = (/** @type {any[] | undefined} */ list, /** @type {string} */ id) => list?.find((x) => x.id === id);

// What each key of an expectation reads in an answer.
/** @type {Record<string, Judge>} */
const EXPECTATIONS = {
  exit: (got, m, check) => {
    check('the exit code', got.status, m);
    if (got.envelope) check('the member exit', got.envelope.exit, m);
  },
  refusal: (got, m, check) => check('the refusal (code, cause[, argument])', refusalOf(got.envelope, m), m),
  head: (got, m, check) => check('the ids of head', ownIds(got.envelope?.head, PRODUCT_HEAD, m), m),
  headArgs: (got, m, check) => {
    for (const [id, args] of Object.entries(m)) check(`the arguments of the head line ${id}`, byId(got.envelope?.head, id)?.arguments, args);
  },
  next: (got, m, check) => check('the ids of next', ownIds(got.envelope?.next, PRODUCT_NEXT, m), m),
  nextCalls: (got, m, check) => {
    for (const [id, c] of Object.entries(m)) check(`the call of the next: entry ${id}`, byId(got.envelope?.next, id)?.call, c);
  },
  members: (got, m, check) => {
    const r = got.envelope?.result;
    const productResult = new Set(['environment', 'store_audit', 'last_agreed', 'proposals', 'near_words', 'kernel_language', 'kernel_notice', 'kept_earlier', 'gates']);
    const keys = isObject(r) ? Object.keys(r).filter((k) => !productResult.has(k) || (Array.isArray(m) && m.includes(k))) : r;
    check('the members of result', keys, m);
  },
  result: (got, m, check) => {
    for (const [p, v] of Object.entries(m)) {
      let val = at(got.envelope?.result, p);
      if (p === '/output' && typeof val === 'string' && typeof v === 'string' && !v.includes('\r') && val.includes('\r\n')) {
        val = val.replace(/\r\n/g, '\n');
      }
      check(`result${p}`, val, v);
    }
  },
  envelope: (got, m, check) => {
    for (const [p, v] of Object.entries(m)) check(`the envelope${p}`, at(got.envelope, p), v);
  },
  stdout: (got, m, check) => check('the standard output', got.text, m),
};

/**
 * What an answer holds against the `expect` of its step: a list of sentences, empty when all holds.
 * @param {{ status: number, text: string, envelope: any }} got @param {Record<string, any>} expect @param {Play} play
 */
function judge(got, expect, play) {
  /** @type {string[]} */
  const out = [];
  const check = (/** @type {string} */ what, /** @type {any} */ value, /** @type {any} */ m) => {
    const w = mismatch(value, fill(m, play));
    if (w) out.push(`${what}: ${w}`);
  };
  for (const [key, m] of Object.entries(expect)) {
    const j = EXPECTATIONS[key];
    if (!j) throw new Error(`the expectation ${key} is no key that test/interface/play.mjs reads`);
    j(got, m, check);
  }
  return out;
}

/**
 * The absolute path of a path of a step: relative to the root of the folder, or, written `~/<path>`, to the private
 * home of the first user (where `.config/base/` holds the user record and the allowance file).
 * @param {Play} play @param {string} p
 */
function pathOf(play, p) {
  const f = fill(p, play);
  return f.startsWith('~/') ? join(homeOf(play, 'a'), f.slice(2)) : join(play.root, f);
}

/** The changes of the folder a step can make before or between calls. */
/** @type {Record<string, (play: Play, step: Record<string, any>) => void>} */
const ACTS = {
  write: (play, s) => {
    const p = pathOf(play, s.write);
    mkdirSync(dirname(p), { recursive: true });
    const jsonStrings = /\.(?:json|jsonl)$/i.test(p);
    writeFileSync(p, s.b64 !== undefined ? Buffer.from(s.b64, 'base64') : fill(s.text, play, { jsonStrings }));
  },
  append: (play, s) => {
    const p = pathOf(play, s.append);
    appendFileSync(p, fill(s.text, play, { jsonStrings: /\.(?:json|jsonl)$/i.test(p) }));
  },
  remove: (play, s) => rmSync(pathOf(play, s.remove), { force: true, recursive: true }),
  mkdir: (play, s) => mkdirSync(pathOf(play, s.mkdir), { recursive: true }),
  mode: (play, s) => chmodSync(pathOf(play, s.mode), parseInt(s.bits, 8)),
  link: (play, s) => symlinkSync(fill(s.to, play), pathOf(play, s.link)),
  copy: (play, s) => cpSync(pathOf(play, s.copy), pathOf(play, s.to), { recursive: true }),
  // The names of a directory, sorted by bytes, against the matcher `out` (an absent directory lists as null).
  ls: (play, s) => {
    let names;
    try {
      names = readdirSync(pathOf(play, s.ls)).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
    } catch {
      names = null;
    }
    const w = mismatch(names, fill(s.out, play));
    if (w) throw new Error(`the names of ${s.ls}: ${w}`);
  },
  // Saves under `save` the first group of the expression `match` in the text of a file.
  read: (play, s) => {
    const m = new RegExp(s.match, 'u').exec(readFileSync(pathOf(play, s.read), 'utf8'));
    if (!m) throw new Error(`${s.read} holds nothing that /${s.match}/ matches`);
    play.vars.set(s.save, m[1]);
  },
  // A git command in the folder, with the identity of the suite; `out`, when given, is a matcher of what it printed.
  git: (play, s) => {
    const out = git(play.root, ...fill(s.git, play));
    if (s.out !== undefined) {
      const w = mismatch(out, fill(s.out, play));
      if (w) throw new Error(`git ${s.git.join(' ')} printed ${w}`);
    }
  },
};

/**
 * The agreement a person gives: `change` with the arguments given (none by default), then `keep` with the witness of
 * that print and the same arguments, on the command line whatever the door of the play: a person agrees at a
 * terminal, where every path can be written (program §4.3, Not through the server). Fails when either call does not
 * answer as a pair that keeps.
 * @param {Play} play @param {Record<string, any>} step
 */
function agree(play, step) {
  const args = step.agree === true ? [] : step.agree;
  const shown = cliCall(play, { ...step, call: ['change', ...args] });
  const w = shown.envelope?.result?.witness;
  if (typeof w !== 'string') throw new Error(`the agreement of the folder: change ${args.join(' ')} gave no witness (exit ${shown.status}): ${shown.text.slice(0, 600)}`);
  const kept = cliCall(play, { ...step, call: ['keep', w, ...args] });
  if (kept.status !== 0) throw new Error(`the agreement of the folder: keep ${w} exited ${kept.status}: ${kept.text.slice(0, 600)}`);
  play.vars.set(step.as ?? 'agreed', w);
}

/**
 * Saves members of the last envelope under names, for the steps after: `{name: pointer}`. Returns a sentence for
 * each member that is not there.
 * @param {Play} play @param {any} envelope @param {Record<string, string>} save
 * @returns {string[]}
 */
function saveFrom(play, envelope, save) {
  const missing = [];
  for (const [name, pointer] of Object.entries(save)) {
    const v = at(envelope, pointer);
    if (v === undefined) missing.push(`nothing stands at ${pointer} of the envelope to save as ${name}`);
    else play.vars.set(name, v);
  }
  return missing;
}

/**
 * Plays one step. A call is judged against its `expect`; a failure throws with every sentence.
 * @param {Play} play @param {Record<string, any>} step @param {number} n
 */
function playStep(play, step, n) {
  if (step.agree) return agree(play, step);
  if (step.call) {
    play.at = `step ${n + 1}`;
    const got = call(play, step);
    play.last = got.envelope;
    // The values are saved before the judgment, so that the expectation of the same step can name them (a value only
    // the program knows, compared where else it stands) and a play that goes on after a failure has them.
    const missing = step.save ? saveFrom(play, got.envelope, step.save) : [];
    const wrong = [...got.door, ...judge(got, step.expect ?? {}, play), ...missing];
    if (wrong.length) throw new Error(`step ${n + 1}, base ${fill(step.call, play).join(' ')}:\n        ${wrong.join('\n        ')}\n        the envelope: ${got.text.slice(0, 1600)}`);
    return undefined;
  }
  if (step.files) return judgeFiles(play, step.files, n);
  const act = Object.keys(ACTS).find((k) => Object.hasOwn(step, k));
  if (!act) throw new Error(`step ${n + 1} is no step that test/interface/play.mjs knows: ${JSON.stringify(step)}`);
  ACTS[act](play, step);
  return undefined;
}

/** The files of the folder against `{path: text | null}`, null for a path that does not exist. */
/** @param {Play} play @param {Record<string, string | null>} files @param {number} n */
function judgeFiles(play, files, n) {
  const wrong = [];
  for (const [p, want] of Object.entries(files)) {
    let got;
    try {
      got = readFileSync(pathOf(play, p), 'utf8');
    } catch {
      got = null;
    }
    const w = mismatch(got, fill(want, play));
    if (w) wrong.push(`${p}: ${w}`);
  }
  if (wrong.length) throw new Error(`step ${n + 1}, the files of the folder:\n        ${wrong.join('\n        ')}`);
}

/** Gives the owner the write bit on every directory below `dir`, links not followed. @param {string} dir */
function writable(dir) {
  try {
    chmodSync(dir, 0o700);
  } catch {
    return;
  }
  for (const e of readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) writable(join(dir, e.name));
}

/**
 * A fresh directory with the folder of a vector written in it (`folder`, as writeFolder reads it) and a private user
 * configuration directory per user; `fn` plays in it, and the directory is removed after, whatever `fn` did.
 * @template T
 * @param {string | Record<string, any>} folder @param {Program} program @param {(play: Play) => T} fn
 * @returns {T}
 */
export function inFolder(folder, program, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'base-interface-'));
  // Place per-vector private homes under BASE_TEST_HOME when set so their `.cache` inherits owner-only ACLs on Windows
  // (where tmpdir() under SYSTEM is C:\Windows\Temp) while still giving every vector its own `home/.cache`.
  const homesDir = process.env.BASE_TEST_HOME ? mkdtempSync(join(process.env.BASE_TEST_HOME, 'iface-')) : dir;
  try {
    const root = join(dir, 'folder');
    writeFolder(folder, root, program.root);
    return fn({ dir, homesDir, root: realPath(root), homes: new Map(), vars: new Map(), program, last: null, at: null });
  } finally {
    // A step may have taken the write bit off a folder of the vector: it is given back so that the folder goes.
    writable(dir);
    rmSync(dir, { recursive: true, force: true });
    if (homesDir !== dir) {
      writable(homesDir);
      rmSync(homesDir, { recursive: true, force: true });
    }
  }
}

/**
 * One call of the program in the folder of a play, in the JSON form, through the door of the play:
 * `{status, envelope, door}`, `door` what is wrong with the answer as an answer of that door. `opts.user` names the
 * user whose configuration directory the call reads (`a` by default), `opts.stdin` its standard input.
 * @param {Play} play @param {string[]} args @param {{ user?: string, stdin?: string }} [opts]
 */
export function callJson(play, args, opts = {}) {
  const got = call(play, { call: args, ...opts });
  return { status: got.status, envelope: got.envelope, door: got.door };
}

/** Gives a folder its agreement, as a person does: change, then keep with its witness. @param {Play} play */
export function agreeAll(play) {
  agree(play, { agree: true });
}

/**
 * Plays a vector of the step form in a fresh directory; throws the first failure. Where the program keeps a list of
 * faults, a step that fails is written there and the play goes on, the agreement excepted, which every step after
 * needs.
 * @param {Vector} v @param {Program} program
 */
export function playSteps(v, program) {
  inFolder(v.folder, program, (play) => v.steps.forEach((/** @type {Record<string, any>} */ s, /** @type {number} */ i) => {
    if (!program.faults || s.agree) return playStep(play, s, i);
    try {
      return playStep(play, s, i);
    } catch (err) {
      program.faults.push({ at: `step ${i + 1}`, message: err instanceof Error ? err.message : String(err) });
      return undefined;
    }
  }));
}
