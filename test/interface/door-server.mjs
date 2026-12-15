// The server door of the interface suite: one call of the command line played as one `tools/call` of a server of the
// program started over standard input and output, as a host starts it (`base -C <folder> serve`, `initialize`, then
// the call). The words of the call become the properties of the tool by the one table of the operations
// (src/ops/table.mjs); the envelope judged is the member `structuredContent` of the answer, once the head line
// `folder` that a server carries (I.4.2, row 1; I.4.4, The two doors) is checked and taken off.
//
// A call the server has no door for (an operation that is no tool, standard input, an option of the command line
// alone, the text form, words a property cannot hold, a call that stands below the root), or whose outcome Part 1 or
// the server gives otherwise on this door (the table of coverage, the allowance file read at the start, a state or a
// file outside the served folder), gives the reason; a vector with such a call is listed by name with it and never
// played on this door.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { GLOBAL_OPTIONS, operationNamed, optionWord, SERVER_TOOLS, serverOptions } from '../../src/ops/table.mjs';

/** @typedef {{ tool: string, args: Record<string, any>, serve: string[] }} ToolCall the tool, its properties, the global words of the command that starts the server */

// The revision a host opens with: the highest legacy revision of the program (Part 2, 4.1).
const REVISION = '2025-11-25';

// The global options of the command line that are words of the command that starts the server: they choose the
// language and the configuration of every answer of that server.
const SERVE_GLOBALS = new Set(['--lang', '--config']);

/**
 * The tool call of the words of one call of the command line, or the reason the server has no door for them.
 * @param {string[]} words the words after the program's name, without `--json` and `-C`
 * @returns {ToolCall | { none: string }}
 */
function toolCallOf(words) {
  const [opName, ...rest] = words;
  const tool = SERVER_TOOLS.find((t) => t.operation === opName);
  const op = operationNamed(opName);
  if (!tool || !op) return { none: `the operation ${opName} is no tool of the server` };
  /** @type {Reader} */
  const r = { op, taken: new Map(serverOptions(tool).map((o) => [optionWord(o.name), o])), args: {}, serve: [], positionals: [], seen: new Set() };
  let i = 0;
  while (i < rest.length && rest[i] !== '--') {
    const last = readWord(r, rest, i);
    if (typeof last === 'string') return { none: last };
    i = last + 1;
  }
  r.positionals.push(...rest.slice(i + 1));
  return placePositionals(op, r.positionals, r.args) ?? { tool: tool.name, args: r.args, serve: r.serve };
}

/**
 * @typedef {{ op: import('../../src/ops/table.mjs').Operation, taken: Map<string, import('../../src/ops/table.mjs').Option>,
 *   args: Record<string, any>, serve: string[], positionals: string[], seen: Set<string> }} Reader the words of a call
 *   as they are read: the operation, the options its tool takes by their word, the properties, the words of `serve`,
 *   the positional words and the options met
 */

/**
 * Reads the word at `i` and its value: the index of the last word it took, or the reason the server has no door for
 * it.
 * @param {Reader} r @param {string[]} rest @param {number} i
 * @returns {number | string}
 */
function readWord(r, rest, i) {
  const word = rest[i];
  const global = Object.hasOwn(GLOBAL_OPTIONS, word) ? /** @type {Record<string, string>} */ (GLOBAL_OPTIONS)[word] : null;
  const option = r.taken.get(word) ?? null;
  if (global === null && option === null) return looseWord(r, word) ?? i;
  const kind = global ?? option?.kind;
  const flag = kind === 'flag';
  const value = flag ? '' : rest[i + 1];
  const why = (value === undefined ? `the option ${word} without its value` : twice(r, word, kind)) ?? (option === null ? globalWord(r, word, value) : setOption(r, option, value));
  return why ?? (flag ? i : i + 1);
}

/**
 * An option that does not repeat, met a second time: a property stands once in a call.
 * @param {Reader} r @param {string} word @param {string | undefined} kind
 * @returns {string | null}
 */
function twice(r, word, kind) {
  if (kind !== 'repeat' && r.seen.has(word)) return `the option ${word} twice: a property stands once`;
  r.seen.add(word);
  return null;
}

/**
 * A word that is no option the tool takes: an option of the command line alone has no door; any other word that
 * starts with `-` is a property of that name, which no schema holds; the rest are positional.
 * @param {Reader} r @param {string} word
 * @returns {string | null}
 */
function looseWord(r, word) {
  if (r.op.options.some((o) => optionWord(o.name) === word)) return `the option ${word} of ${r.op.name} is of the command line alone`;
  if (word.startsWith('-') && word !== '-') r.args[word.replace(/^-+/, '').replace(/-/g, '_')] = true;
  else r.positionals.push(word);
  return null;
}

/**
 * A global option: `--state` is the property `state`, `--lang` and `--config` are words of `serve`, `--json` is the
 * form the server always answers in.
 * @param {Reader} r @param {string} word @param {string} value
 * @returns {string | null}
 */
function globalWord(r, word, value) {
  if (word === '-C') return 'the option -C in the call: a server is given its folder when it starts';
  if (word === '--state') r.args.state = value;
  else if (SERVE_GLOBALS.has(word)) r.serve.push(word, value);
  return null;
}

/**
 * An option of the operation that its tool takes, as the property of its name.
 * @param {Reader} r @param {import('../../src/ops/table.mjs').Option} o @param {string} value
 * @returns {string | null}
 */
function setOption(r, o, value) {
  if (o.file) return `the option ${optionWord(o.name)} names a file that the command line reads`;
  if (o.kind === 'flag') r.args[o.name] = true;
  else if (o.kind === 'repeat') r.args[o.name] = [...(r.args[o.name] ?? []), value];
  // A whole number in its form is an integer, as a host gives it; any other word stays the word the call gave.
  else r.args[o.name] = o.whole && /^[1-9]\d*$/.test(value) ? Number(value) : value;
  return null;
}

/**
 * Gives the positional words their properties, in place; the reason when a word is left over.
 * @param {import('../../src/ops/table.mjs').Operation} op @param {string[]} words @param {Record<string, any>} args
 * @returns {{ none: string } | null}
 */
function placePositionals(op, words, args) {
  let at = 0;
  for (const p of op.positionals) {
    if (at >= words.length) break;
    if (p.many) {
      const all = words.slice(at);
      args[p.name] = p.oneOrMany && all.length === 1 ? all[0] : all;
      at = words.length;
    } else args[p.name] = words[at++];
  }
  return at < words.length ? { none: `the word ${JSON.stringify(words[at])} is an argument too many: no property holds it` } : null;
}

/**
 * Why a step of a vector has no counterpart on the server, or null when it has one. The words are read before any
 * `${name}` is filled: no name of an operation or of an option is a placeholder.
 * @param {Record<string, any>} step
 * @returns {string | null}
 */
export function stepWithoutServer(step) {
  if (!step.call) return null;
  if (step.stdin !== undefined) return `${step.call[0]} with standard input: the server has none`;
  if (step.text) return `${step.call[0]} in the text form: the server answers in the JSON form`;
  if (step.in !== undefined) return `${step.call[0]} in ${step.in}, below the root: a server serves the folder it is started in as its root (program §3.3), where the command line finds the root above`;
  const mapped = toolCallOf(step.call);
  return 'none' in mapped ? mapped.none : confinedWithoutServer(mapped.args, step.expect?.refusal);
}

/**
 * Why a call reads what the server keeps out of reach (program §4.2: a state reference only in the served folder; a
 * file of `put` only under `.proposed/` or in the undone store), where the step expects it read (no refusal named):
 * a reference outside the folder, or a file elsewhere. Null otherwise: a call refused before it reads is refused
 * alike on both doors, and the order of those tests (I.4.4) is judged.
 * @param {Record<string, any>} args @param {any} refusal the refusal the step expects
 * @returns {string | null}
 */
function confinedWithoutServer(args, refusal) {
  if (refusal !== undefined && refusal !== null) return null;
  for (const name of ['state', 'from', 'to']) {
    const ref = args[name];
    if (typeof ref === 'string' && /^(dir|facts):/.test(ref) && outsideFolder(ref.slice(ref.indexOf(':') + 1))) return `the state ${ref} lies outside the folder: a server reads states only in the folders it serves (program §4.2)`;
  }
  const file = (args.put ?? []).filter((/** @type {string} */ s) => s.includes('=')).map((/** @type {string} */ s) => s.slice(s.indexOf('=') + 1)).find((/** @type {string} */ f) => f !== '' && !/^(\$\{root\}\/)?\.proposed\//.test(f));
  return file === undefined ? null : `the file ${file} of put lies outside .proposed/: a server reads no other file (program §4.2)`;
}

/** Whether a path of a step, before `${name}` is filled, lies outside the folder of the vector. @param {string} p */
function outsideFolder(p) {
  return p.includes('${home}') || p.split('/').includes('..') || (p.startsWith('/') && !p.startsWith('${root}/'));
}

/**
 * Why a vector has no counterpart on the server, as `<step>: <reason>`, or null. Only the calls of the program are
 * played through the door; the agreement a person gives and the changes of the folder are made as on the command line.
 * Beside the calls the server has no door for, two places where Part 1 or the server gives the doors different
 * outcomes: a run of a tool of level `external`, not `idempotent`, that no allowance line lists (the table of
 * coverage, I.6.3: the command line asks the run witness alone, the server test L and the witness), and an allowance
 * file with a line of another form (the server reads the file when it starts and refuses to start, program §4.3,
 * where the command line refuses the call).
 * @param {Record<string, any>} v
 * @returns {string | null}
 */
export function vectorWithoutServer(v) {
  if (v.play === 'request') return stepWithoutServer({ call: ['find', ...v.call] });
  if (v.play === 'part') return null;
  const levels = toolLevels(v.folder);
  let allowances = '';
  for (const [i, step] of (v.steps ?? []).entries()) {
    if (step.write === ALLOWANCE_FILE) allowances = String(step.text ?? Buffer.from(step.b64 ?? '', 'base64'));
    if (step.append === ALLOWANCE_FILE) allowances += String(step.text);
    const why = stepWithoutServer(step) ?? (step.call?.[0] === 'run' ? runWithoutServer(step, levels, allowances) : null);
    if (why) return `step ${i + 1}: ${why}`;
  }
  return null;
}

// The allowance file of the first user of a vector, as a step names it (test/interface/play.mjs, pathOf).
const ALLOWANCE_FILE = '~/.config/base/allowances.jsonl';
const DIGEST = /^sha256:[0-9a-f]{64}$/;

// The outcomes of a call of `run` that the condition X2 decides (I.6.3, The refusals of X2): it ran, or it was not shown.
const AT_COVERAGE = new Set(['call not shown', 'witness mismatch']);

/**
 * Why a step that calls `run` has no counterpart on the server, given the levels of the tools of the folder and the
 * text of the allowance file at that step; null when it has one. The coverage differs only where the step expects an
 * outcome that X2 decides (no refusal, a refusal of X2, or none named); a call refused before X2 is refused alike on both
 * doors.
 * @param {Record<string, any>} step @param {Map<string, string>} levels @param {string} allowances
 * @returns {string | null}
 */
function runWithoutServer(step, levels, allowances) {
  const address = step.call[1];
  const lines = allowances.split('\n').filter((l) => l !== '');
  const expected = step.expect?.refusal;
  const atCoverage = expected === undefined || expected === null || (expected[0] === 'R06' && AT_COVERAGE.has(expected[1]));
  if (step.call.includes('--env')) return 'run with --env: a script run by the server receives the environment the server was started with, and a call names no variable of it (program §4.2)';
  if (step.call.includes('--expect') && levels.get(address) === 'external') return `run of ${address} with --expect: the server takes only a witness it printed itself and no call used (program §4.3), and each call here starts its own server`;
  if (lines.some((l) => [...levels].some(([a, level]) => level === 'attest' && l.includes(JSON.stringify(a))))) return 'the allowance file lists a tool of level attest: the server refuses to start on it (program §4.3), where the command line refuses the call (I.6.2)';
  if (!lines.every(isAllowanceLine)) return 'the allowance file holds a line of another form: the server reads it when it starts and does not start (program §4.3), where the command line refuses the call (I.6.2)';
  if (atCoverage && levels.get(address) === 'external' && !lines.some((l) => l.includes(JSON.stringify(address)))) return `${address} is of level external, not idempotent, and no allowance line lists it: the table of coverage (I.6.3) asks the server for test L and the run witness, the command line for the witness alone`;
  return null;
}

/** Whether a line has the form of an allowance line (I.6.2); placeholders stand as strings. @param {string} line */
function isAllowanceLine(line) {
  let v;
  try {
    v = JSON.parse(line);
  } catch {
    return false;
  }
  const pairs = Array.isArray(v) ? v[4] : null;
  return v.length === 5 && v[0] === 'allow' && [v[1], v[2]].every((s) => typeof s === 'string' && s !== '') && typeof v[3] === 'string' && Array.isArray(pairs) && pairs.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && p[0] !== '' && DIGEST.test(p[1]));
}

/**
 * The level of each tool of a folder given as files, by its address: the tool headings of each skill file and the
 * `Effect:` line under each [3.4 The level of a tool]. A folder of the format's suite gives none.
 * @param {string | Record<string, any>} folder
 * @returns {Map<string, string>}
 */
function toolLevels(folder) {
  const out = new Map();
  const files = typeof folder === 'object' && folder !== null ? folder.files ?? {} : {};
  for (const [path, text] of Object.entries(files)) {
    if (/(^|\/)SKILL\.md$/.test(path)) skillLevels(path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.', String(text), out);
  }
  return out;
}

/**
 * The levels of the tools of one skill file, set in `out` by address.
 * @param {string} dir the folder of the skill file @param {string} text @param {Map<string, string>} out
 */
function skillLevels(dir, text, out) {
  let tool = null;
  for (const line of text.split('\n')) {
    const heading = /^## Tool: (.+)$/.exec(line);
    if (heading) tool = `${dir}#tool-${heading[1].toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    const effect = /^Effect: (.*)$/.exec(line);
    if (effect && tool) out.set(tool, levelOf(effect[1]));
  }
}

/**
 * The level an `Effect:` value gives: `(none)`, the word in parentheses after the capability, `external` where there
 * is none, and `external idempotent` for the mark `idempotent`.
 * @param {string} value
 */
function levelOf(value) {
  const m = /^([^\s(:]*)\s*(?:\(([^)]*)\))?/.exec(value);
  const inside = m?.[2] ?? null;
  if (m?.[1] === '') return inside ?? 'unknown';
  if (inside === null) return 'external';
  return inside.includes('idempotent') ? 'external idempotent' : inside;
}

/**
 * The options of `serve` for one call: the permissions of the command line for its operation, which a server takes
 * from whoever starts it. `--write` for the writing tools and for `change`, whose print names `no permission` on a
 * server that cannot write; `--run` for `run`, for `check` with `behind`, and for `change` and `keep`, whose change
 * may hold a `fetch` line; `--allowances` with the file the command line reads, the user's, when it exists.
 * @param {ToolCall} call @param {string} allowanceFile
 */
function permissionsOf(call, allowanceFile) {
  const write = ['change', 'keep', 'undo'].includes(call.tool);
  const run = ['run', 'test', 'change', 'keep'].includes(call.tool) || (call.tool === 'check' && call.args.behind === true);
  return [
    ...(write ? ['--write'] : []),
    ...(run ? ['--run'] : []),
    ...(run && existsSync(allowanceFile) ? ['--allowances', allowanceFile] : []),
  ];
}

/**
 * The allowance file the command line reads with this environment: `allowances.jsonl` in the user's configuration
 * directory (I.6.2).
 * @param {Record<string, string | undefined>} env
 */
function allowanceFileOf(env) {
  const config = process.platform === 'win32' ? env.APPDATA : env.XDG_CONFIG_HOME;
  if (!config) throw new Error('the call has no configuration directory: XDG_CONFIG_HOME (APPDATA on Windows) is set for every call of the suite');
  return join(config, 'base', 'allowances.jsonl');
}

/**
 * The head line `folder` of a server answer, checked and taken off: it stands first, with one argument, the name of
 * a folder (I.4.2, row 1). Returns the envelope without it and what is wrong with it.
 * @param {any} e
 * @returns {{ envelope: any, wrong: string[] }}
 */
function withoutFolderLine(e) {
  const head = Array.isArray(e.head) ? e.head : [];
  const first = head[0];
  if (!first || first.id !== 'folder') {
    const found = first ? 'the line ' + JSON.stringify(first.id) : 'nothing';
    return { envelope: e, wrong: [`the head line folder (I.4.2, row 1): ${found} where it stands first`] };
  }
  const args = first.arguments;
  const wrong = Array.isArray(args) && args.length === 1 && typeof args[0] === 'string' && args[0] !== '' ? [] : [`the arguments of the head line folder: ${JSON.stringify(args)}, not the one name of a folder`];
  return { envelope: { ...e, head: head.slice(1) }, wrong };
}

/**
 * The answers of a server, by id, from its standard output: one JSON-RPC message per line.
 * @param {string} out
 */
function answersOf(out) {
  const byId = new Map();
  for (const line of out.split('\n')) {
    if (line === '') continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      throw new Error(`the server wrote a line that is no JSON: ${JSON.stringify(line.slice(0, 300))}`);
    }
    byId.set(msg.id, msg);
  }
  return byId;
}

/**
 * One call of the program through a server started for it: `{status, text, err, envelope, door}`, where `status` is
 * the member `exit` (a server has no exit code per call), `text` the envelope in the bytes of the JSON form (I.4.1),
 * and `door` what is wrong with the answer as a server answer (the head line `folder`, the member `isError`).
 * @param {{ command: string[], where: string, env: Record<string, string | undefined>, words: string[] }} c
 */
export function serverCall({ command, where, env, words }) {
  const mapped = toolCallOf(words);
  if ('none' in mapped) throw new Error(`the call base ${words.join(' ')} has no counterpart on the server: ${mapped.none}`);
  const serve = permissionsOf(mapped, allowanceFileOf(env));
  const messages = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: REVISION, capabilities: {}, clientInfo: { name: 'run-interface', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: mapped.tool, arguments: mapped.args } },
  ];
  const argv = [...command.slice(1), ...mapped.serve, '-C', where, 'serve', ...serve];
  const r = spawnSync(command[0], argv, { env, input: messages.map((m) => JSON.stringify(m)).join('\n') + '\n', encoding: 'utf8', timeout: 120000, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(`the server could not be run: ${r.error.message}`);
  const started = ['base', ...argv.slice(command.length - 1)].join(' ');
  const answer = answersOf(r.stdout).get(2);
  if (!answer) throw new Error(`${started} answered no tools/call (exit ${r.status}): ${r.stderr.slice(0, 600)}`);
  if (answer.error) throw new Error(`${started} answered the tools/call ${mapped.tool} ${JSON.stringify(mapped.args)} with the JSON-RPC error ${answer.error.code} ${answer.error.message}`);
  const content = answer.result?.structuredContent;
  if (!content || typeof content !== 'object' || Array.isArray(content)) throw new Error(`${started}: the answer of tools/call holds no envelope in structuredContent: ${JSON.stringify(answer.result).slice(0, 600)}`);
  const { envelope, wrong } = withoutFolderLine(content);
  if (answer.result.isError !== (content.refusal !== null)) wrong.push(`the member isError: ${JSON.stringify(answer.result.isError)}, where the refusal is ${JSON.stringify(content.refusal)}`);
  return { status: envelope.exit, text: `${JSON.stringify(envelope)}\n`, err: r.stderr, envelope, door: wrong };
}
