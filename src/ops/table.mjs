// The one table of the operations (program §3.1, §4.2): each operation declares its arguments and its options once,
// and every surface derives what it needs from it. The command line derives its option map and the arguments of a
// call (cli.mjs), the server the schemas and the arguments of its tools (server/tools.mjs), Studio the command of a
// call (ui/studio/build.mjs embeds this table in the page), and scripts/extract-data.mjs checks the first four cells
// of every line of data/operations.tsv against it. This module imports nothing, so that the page and the scripts can
// read it without the program.
//
// An option is named as the envelope names it (`strict_finding`); on the command line it is written `--` and the name
// with each `_` as `-` (`--strict-finding`). Its kind is `flag` (no value), `value` (the next word) or `repeat` (a value, given
// any number of times); `value` also holds the placeholder the help shows for it (`<n>`). `whole` is a value that is
// a positive whole number. `surface: 'cli'` is an option of the command line alone: the server takes no property of
// that name, and its tool's arguments hold the value an absent option has, or, with `fromServe`, the value of the
// option of `serve` of the same name. `required` is an option a call cannot go without; `reference` is a value that
// names a state, refused under the option's own name.
//
// A positional argument has the name the envelope gives it and the word the help shows for it. `many` takes every
// word left; `oneOrMany` is one word given as a string and several given as a list; `optional` may be absent.
// `file`, on an argument or an option, is the path of a file whose text the command line reads, where the server
// takes the text itself.
//
// A tool is an operation offered on the server. `without` names the options of its operation that the tool takes no
// property for; `fixed` gives some of those a value the tool always passes. Studio prints the command of a call with
// each option written as the command line takes it.

/**
 * @typedef {{ name: string, word: string, many?: boolean, oneOrMany?: boolean, optional?: boolean, file?: boolean }} Positional
 * @typedef {{ name: string, kind: 'flag' | 'value' | 'repeat', value?: string, whole?: boolean, surface?: 'cli',
 *   fromServe?: boolean, required?: boolean, reference?: boolean, file?: boolean }} Option
 * @typedef {{ name: string, kind: 'query' | 'action' | 'command', positionals: Positional[], options: Option[] }} Operation
 * @typedef {{ name: string, operation: string, permission: string | null, without?: string[],
 *   fixed?: Record<string, any>, required?: string[], properties?: Option[] }} Tool
 */

// The options of every name (program §3.1) and the options of its own of each word after `base` (program §3.1,
// §3.2): `flag` takes no value, `value` takes the next word, `repeat` may be given more than once. Those of an
// operation or a command are read in its table below. The register suite-interface/options.tsv holds every one of
// them, which scripts/extract-data.mjs checks.
export const GLOBAL_OPTIONS = {
  '-C': 'value',
  '--state': 'value',
  '--json': 'flag',
  '--lang': 'value',
  '--config': 'value',
  // A person or an assistant who meets a program types one of these first: the usage of the name, never a refusal.
  '--help': 'flag',
  '-h': 'flag',
  // A script that asks the release reads one line; `version` prints the whole claim.
  '--version': 'flag',
  '-V': 'flag',
};

/**
 * The commands that are no operation (program §3.2), after the operations in data/operations.tsv: the same form as
 * the operations, of the kind `command`, and no tool of the server is made of them.
 * @type {Operation[]}
 */
export const COMMAND_TABLE = [
  {
    name: 'serve',
    kind: 'command',
    positionals: [],
    options: [
      { name: 'write', kind: 'flag' },
      { name: 'write_mode', kind: 'value', value: '<mode>' },
      { name: 'run', kind: 'flag' },
      { name: 'expose_tools', kind: 'flag' },
      { name: 'http', kind: 'value', value: '<port or address:port or socket>' },
      { name: 'export', kind: 'value', value: '<file>' },
      { name: 'runs', kind: 'value', value: '<runs-dir>' },
      { name: 'folders', kind: 'repeat', value: '<name=path>' },
      { name: 'allowances', kind: 'value', value: '<file>' },
      { name: 'pin', kind: 'value', value: '<digest>' },
      { name: 'audit', kind: 'value', value: '<file>' },
      { name: 'audit_words', kind: 'flag' },
      { name: 'subject_header', kind: 'value', value: '<name>' },
    ],
  },
  {
    name: 'data',
    kind: 'command',
    positionals: [
      { name: 'name', word: 'name', optional: true },
      { name: 'page', word: 'page', optional: true },
    ],
    options: [],
  },
  { name: 'version', kind: 'command', positionals: [], options: [] },
  { name: 'help', kind: 'command', positionals: [{ name: 'name', word: 'name', optional: true }], options: [] },
];

/** The options of its own of each command, as the command line reads them: the word of each option -> its kind. */
export const COMMAND_OPTIONS = Object.fromEntries(
  COMMAND_TABLE.map((c) => [c.name, Object.fromEntries(c.options.map((o) => [optionWord(o.name), o.kind]))])
);

/** The operations, in the order of the table of program §3.1 and of the lines of data/operations.tsv. */
/** @type {Operation[]} */
export const OPERATION_TABLE = [
  {
    name: 'facts',
    kind: 'query',
    positionals: [{ name: 'relations', word: 'relation', many: true, optional: true }],
    options: [],
  },
  {
    name: 'at',
    kind: 'query',
    positionals: [{ name: 'address', word: 'address', many: true, oneOrMany: true }],
    options: [
      { name: 'body', kind: 'flag' },
      { name: 'brief', kind: 'flag' },
      { name: 'pack', kind: 'value', value: '<budget_tokens>', whole: true },
    ],
  },
  {
    name: 'find',
    kind: 'query',
    positionals: [{ name: 'words', word: 'word-or-prefix*', many: true, optional: true }],
    options: [
      { name: 'exact', kind: 'flag' },
      { name: 'part', kind: 'value', value: '<part>' },
      { name: 'kind', kind: 'value', value: '<kind>' },
      { name: 'meta', kind: 'repeat', value: '<key>=<value>' },
      { name: 'limit', kind: 'value', value: '<n>', whole: true },
      { name: 'finder', kind: 'value', value: '<name>', surface: 'cli' },
    ],
  },
  {
    name: 'why',
    kind: 'query',
    positionals: [
      { name: 'rule', word: 'rule' },
      { name: 'way_of_working', word: 'way of working', optional: true },
    ],
    options: [],
  },
  {
    name: 'check',
    kind: 'query',
    positionals: [],
    options: [
      { name: 'on', kind: 'value', value: '<date>' },
      { name: 'pin', kind: 'value', value: 'sha256:<digest>' },
      { name: 'packages', kind: 'flag' },
      { name: 'behind', kind: 'flag' },
    ],
  },
  {
    name: 'change',
    kind: 'action',
    positionals: [],
    options: [
      { name: 'put', kind: 'repeat', value: '<path>[=<file>]' },
      { name: 'edit', kind: 'repeat', value: '<path>' },
      { name: 'old', kind: 'repeat', value: '<text>' },
      { name: 'new', kind: 'repeat', value: '<text>' },
      { name: 'only', kind: 'repeat', value: '<path>' },
      { name: 'pages', kind: 'flag' },
      { name: 'back', kind: 'value', value: '<witness>' },
      { name: 'from', kind: 'value', value: '<state>', reference: true },
      { name: 'to', kind: 'value', value: '<state>', reference: true },
      { name: 'edits', kind: 'value', value: '<file>', file: true },
    ],
  },
  {
    name: 'keep',
    kind: 'action',
    positionals: [{ name: 'witness', word: 'witness', optional: true }],
    options: [
      { name: 'put', kind: 'repeat', value: '<path>[=<file>]' },
      { name: 'edit', kind: 'repeat', value: '<path>' },
      { name: 'old', kind: 'repeat', value: '<text>' },
      { name: 'new', kind: 'repeat', value: '<text>' },
      { name: 'only', kind: 'repeat', value: '<path>' },
      { name: 'pages', kind: 'flag' },
      { name: 'back', kind: 'value', value: '<witness>' },
      { name: 'edits', kind: 'value', value: '<file>', file: true },
      { name: 'set_aside', kind: 'value', value: '<name>' },
    ],
  },
  {
    name: 'undo',
    kind: 'action',
    positionals: [{ name: 'witness', word: 'witness', optional: true }],
    options: [
      { name: 'only', kind: 'repeat', value: '<path>' },
      { name: 'list', kind: 'flag' },
      { name: 'drop', kind: 'value', value: '<date>' },
      { name: 'expect', kind: 'value', value: '<drop witness>' },
    ],
  },
  {
    name: 'start',
    kind: 'action',
    positionals: [
      { name: 'title', word: 'title' },
      { name: 'profile', word: 'view', optional: true },
    ],
    options: [],
  },
  // A product command of the command line alone (CONCEPTION 6.1): no tool of the server is made of it.
  {
    name: 'connect',
    kind: 'action',
    positionals: [{ name: 'harness', word: 'harness' }],
    options: [
      { name: 'settings', kind: 'flag' },
      { name: 'set', kind: 'repeat', value: '<capability>=<level>' },
    ],
  },
  {
    name: 'run',
    kind: 'action',
    positionals: [
      { name: 'address', word: 'tool' },
      { name: 'values', word: 'value', many: true, optional: true },
    ],
    options: [
      { name: 'expect', kind: 'value', value: '<run witness>' },
      { name: 'env', kind: 'repeat', value: '<name>' },
      { name: 'allowances', kind: 'value', value: '<file>', surface: 'cli' },
    ],
  },
  {
    name: 'test',
    kind: 'action',
    positionals: [{ name: 'address', word: 'address', optional: true }],
    options: [
      { name: 'request', kind: 'value', value: '<text>' },
      { name: 'finding', kind: 'value', value: '<cmd>', surface: 'cli' },
      { name: 'allowances', kind: 'value', value: '<file>', surface: 'cli' },
      { name: 'finder', kind: 'value', value: '<name>', surface: 'cli' },
    ],
  },
  {
    name: 'allow',
    kind: 'action',
    positionals: [{ name: 'subject', word: 'tool or grant', optional: true }],
    options: [
      { name: 'expect', kind: 'value', value: '<digest>' },
      { name: 'list', kind: 'flag' },
      { name: 'drop', kind: 'value', value: '<subject>' },
      { name: 'allowances', kind: 'value', value: '<file>', surface: 'cli' },
    ],
  },
];

/**
 * The tools of the server, in the order `tools/list` gives them (program §4.2). A tool is an operation offered under
 * a permission of `serve` (`null`: always offered). `without` names options of the operation the tool does not take,
 * `fixed` the value it passes for some of them, `required` properties it cannot go without beyond those of its
 * operation. `runs` reads the store of runs and is no operation of the command line: its properties are its own.
 */
/** @type {Tool[]} */
export const SERVER_TOOLS = [
  { name: 'facts', operation: 'facts', permission: null },
  { name: 'at', operation: 'at', permission: null },
  { name: 'find', operation: 'find', permission: null },
  { name: 'why', operation: 'why', permission: null },
  { name: 'check', operation: 'check', permission: null },
  // `change` answers on every door: a server that cannot write still prints a proposal and its witness.
  { name: 'change', operation: 'change', permission: null },
  { name: 'keep', operation: 'keep', permission: 'write' },
  // The drop of the undone store is a call of the command line (CONCEPTION 6.3).
  { name: 'undo', operation: 'undo', permission: 'write', without: ['drop', 'expect'] },
  // The environment a script receives is the one the server was started with: a call names no variable of it.
  { name: 'run', operation: 'run', permission: 'run', without: ['env'] },
  { name: 'test', operation: 'test', permission: 'run' },
  {
    name: 'runs',
    operation: 'runs',
    permission: 'runs',
    properties: [
      { name: 'limit', kind: 'value', whole: true },
      { name: 'run_id', kind: 'value' },
      { name: 'blob_sha256', kind: 'value' },
    ],
  },
];

/**
 * The operation of a name, or undefined.
 * @param {string | null} name
 */
export function operationNamed(name) {
  return OPERATION_TABLE.find((o) => o.name === name);
}

/**
 * How an option is written on the command line: `strict_finding` is `--strict-finding`.
 * @param {string} name
 */
export function optionWord(name) {
  return '--' + name.replace(/_/g, '-');
}

/**
 * The cell `Arguments` of data/operations.tsv: each positional as the help shows it, joined by one space.
 * @param {Operation} op
 */
export function argumentsCell(op) {
  return op.positionals
    .map((p) => {
      const word = `<${p.word}>${p.many ? '...' : ''}`;
      return p.optional ? `[${word}]` : word;
    })
    .join(' ');
}

/**
 * The cell `Options of its own` of data/operations.tsv: each option of the command line, joined by `, `.
 * @param {Operation} op
 */
export function optionsCell(op) {
  return op.options
    .map((o) => {
      let cell = optionWord(o.name);
      if (o.kind !== 'flag') cell += ` ${o.value}`;
      if (o.kind === 'repeat') cell += '...';
      if (o.required) cell += ', required';
      return cell;
    })
    .join(', ');
}

/**
 * The options of an operation that a tool of the server takes as properties.
 * @param {Tool} tool
 * @returns {Option[]}
 */
export function serverOptions(tool) {
  if (tool.properties) return tool.properties;
  const op = operationNamed(tool.operation);
  if (!op) throw new Error(`src/ops/table.mjs: the tool ${tool.name} names the operation ${tool.operation}, which the table does not hold`);
  const without = new Set(tool.without || []);
  return op.options.filter((o) => o.surface !== 'cli' && !without.has(o.name));
}
