// How the Cursor CLI reads `.cursor/cli.json` in print mode, where it cannot ask: an act a rule of `permissions.deny`
// matches is denied, and every other runs. A `Write(...)` rule is a path glob whose `**` and `*` are wildcards and
// whose every other character stands for itself, `?` and a bracket included; the name of a file that does not exist
// yet compares letter for letter, case included. A `Bash(...)` or `Shell(...)` rule matches a command when the
// pattern, `*` standing for any characters, matches the whole command. Each of these readings is a case below,
// played against the CLI at the version data/harness-drafts.tsv names.

import { commandGlob, pathGlobBody, toolRules } from './glob.mjs';

/** @typedef {import('./index.mjs').Act} Act @typedef {import('./index.mjs').Case} Case */

/** A `Write` rule as a test of a path of the folder. @param {string} glob */
function writeTest(glob) {
  const re = new RegExp(`^${pathGlobBody(glob, false)}$`);
  return (/** @type {string} */ p) => re.test(p);
}

/** A command rule as a test of a command. @param {string} glob */
function commandTest(glob) {
  const re = commandGlob(glob);
  return (/** @type {string} */ c) => re.test(c);
}

/** @param {any} value @param {Act} act @returns {'allow' | 'ask' | 'deny' | null} */
function decide(value, act) {
  const deny = value?.permissions?.deny;
  if (act.tool === 'edit') return toolRules(deny, ['Write'], writeTest).some((t) => t(act.path)) ? 'deny' : 'allow';
  return toolRules(deny, ['Bash', 'Shell'], commandTest).some((t) => t(act.command)) ? 'deny' : 'allow';
}

/** A file of the form the CLI takes: both lists, the given rules denied. @param {string[]} deny @param {string[]} [allow] */
const denying = (deny, allow = []) => ({ permissions: { allow, deny } });

/** @type {Case[]} */
const cases = [
  { name: 'write-unmatched', value: denying([]), act: { tool: 'edit', path: 'notes/a.md' } },
  { name: 'write-denied', value: denying(['Write(**/.gemini/settings.json)']), act: { tool: 'edit', path: '.gemini/settings.json' } },
  { name: 'deny-before-allow', value: denying(['Write(**/.gemini/**)'], ['Write(**)']), act: { tool: 'edit', path: '.gemini/x.json' } },
  { name: 'case-variant', value: denying(['Write(**/.gemini/settings.json)']), act: { tool: 'edit', path: '.GEMINI/settings.json' } },
  { name: 'bracket-literal', value: denying(['Write(**/[.]gemini/x.json)']), act: { tool: 'edit', path: '.gemini/x.json' } },
  { name: 'question-literal', value: denying(['Write(**/.gemin?/y.json)']), act: { tool: 'edit', path: '.gemini/y.json' } },
  { name: 'one-letter-case', value: denying(['Write(**/*.*G*/**)']), act: { tool: 'edit', path: '.GEMINI/c.json' } },
  { name: 'one-letter-in-name', value: denying(['Write(**/*.*c*/**)']), act: { tool: 'edit', path: 'reception.archive/n.md' } },
  { name: 'trailing-dot', value: denying(['Write(**/*.*b*/**)']), act: { tool: 'edit', path: '.base./x.md' } },
  { name: 'trailing-dot-plain', value: denying(['Write(**/.base/**)']), act: { tool: 'edit', path: '.base./y.md' } },
  { name: 'short-name', value: denying(['Write(**/*~*/**)']), act: { tool: 'edit', path: 'GEMINI~1/settings.json' } },
  { name: 'joiner', value: denying(['Write(**/*.*g*/**)']), act: { tool: 'edit', path: '.\u200Cgemini/z.json' } },
  { name: 'cursor-folder', value: denying([]), act: { tool: 'edit', path: '.cursor/notes.md' } },
  { name: 'command-denied', value: denying(['Bash(base keep*)']), act: { tool: 'shell', command: 'base keep v3:0a --only a.md' } },
  { name: 'command-unmatched', value: denying(['Bash(base keep*)']), act: { tool: 'shell', command: 'base find deposit' } },
  { name: 'command-other-spelling', value: denying(['Bash(base keep*)']), act: { tool: 'shell', command: 'base -C . keep v3:0b' } },
];

export const cursorCli = { id: 'cursor-cli', harness: 'cursor', file: '.cursor/cli.json', probe: 'agent', decide, cases };
