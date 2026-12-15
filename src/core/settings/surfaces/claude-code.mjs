// How Claude Code reads `.claude/settings.json` for an edit of a file of the folder. A rule of the list `deny` that
// matches denies the edit. An edit the harness finds unsafe by itself is then asked whatever the rules allow: a path
// with a short name (`~` and a digit) or a segment that ends in a dot or a space (a suspicious Windows path), or one
// under `.claude`, `.git` or `.vscode`, in any case. Then a rule of `ask`, then one of `allow`, decides, and an edit no
// rule matches is asked (the default mode). A rule is a gitignore pattern (code.claude.com/docs/en/permissions): a
// leading `/` anchors it at the folder, `**` spans segments, `*` and a bracket stay within one, and a pattern that
// matches a folder matches what lies below it. A bracket is the set of the characters written in it, `!` and `^`
// included. Letters compare by their lower case, rule and path alike: the Kelvin sign is `k` there, and the dotless `ı`
// and the long `ſ` stay themselves. The documentation states the gitignore syntax and the order of the lists; the rest is measured: each
// reading is a case below, played against the harness at the version data/harness-drafts.tsv names.

import { pathGlobBody, toolRules } from './glob.mjs';

/** @typedef {import('./index.mjs').Act} Act @typedef {import('./index.mjs').Case} Case */

/** An `Edit` rule as a test of a path of the folder, both in lower case. @param {string} glob */
function editTest(glob) {
  const re = new RegExp(`^${pathGlobBody(glob.replace(/^\//, '').toLowerCase(), true)}(?:/.*)?$`);
  return (/** @type {string} */ p) => re.test(p.toLowerCase());
}

/** The paths Claude Code asks an edit of by itself: a short name, a segment ending in a dot or a space, its own folders. */
const UNSAFE = [/~\d/, /[. ](?:\/|$)/, /^\.(?:claude|git|vscode)(?:\/|$)/i];

/** @param {any} value @param {Act} act @returns {'allow' | 'ask' | 'deny' | null} */
function decide(value, act) {
  if (act.tool !== 'edit') return null;
  const perms = value?.permissions ?? {};
  const matches = (/** @type {string} */ list) => toolRules(perms[list], ['Edit'], editTest).some((t) => t(act.path));
  if (matches('deny')) return 'deny';
  if (UNSAFE.some((re) => re.test(act.path)) || matches('ask')) return 'ask';
  return matches('allow') ? 'allow' : 'ask';
}

const ALL = 'Edit(/**)';
/** A file of rules: the edits of the folder allowed, and the given rules asked and denied. @param {string[]} ask @param {string[]} [deny] */
const asking = (ask, deny = []) => ({ permissions: { allow: [ALL], ask, deny } });

/** @type {Case[]} */
const cases = [
  { name: 'allowed', value: { permissions: { allow: [ALL] } }, act: { tool: 'edit', path: 'notes/a.md' } },
  { name: 'no-rule-asks', value: { permissions: {} }, act: { tool: 'edit', path: 'notes/b.md' } },
  { name: 'ask-before-allow', value: asking(['Edit(/.gemini/**)']), act: { tool: 'edit', path: '.gemini/settings.json' } },
  { name: 'deny-before-ask', value: asking(['Edit(/.base/**)'], ['Edit(/.base/**)']), act: { tool: 'edit', path: '.base/x.md' } },
  { name: 'anchored', value: asking(['Edit(/.gemini/**)']), act: { tool: 'edit', path: 'sub/.gemini/x.json' } },
  { name: 'case-variant', value: asking(['Edit(/.gemini/**)']), act: { tool: 'edit', path: '.GEMINI/x.json' } },
  { name: 'bracket-case', value: asking(['Edit(/*.*[gG]*[eE]*[mM]*[iI\u0131]*[nN]*[iI\u0131]*/**)']), act: { tool: 'edit', path: '.GEMINI/settings.json' } },
  { name: 'bracket-folded-letter', value: asking(['Edit(/*.*[gG]*[rR]*[oO]*[kK\u212A]*/**)']), act: { tool: 'edit', path: '.gro\u212A/config.toml' } },
  { name: 'bracket-bang-member', value: asking(['Edit(/[!.]x/**)']), act: { tool: 'edit', path: '!x/a.md' } },
  { name: 'bracket-bang-no-negation', value: asking(['Edit(/[!.]x/**)']), act: { tool: 'edit', path: 'bx/a.md' } },
  { name: 'trailing-dot', value: asking(['Edit(/*.*[bB]*[aA]*[sS\u017F]*[eE]*/**)']), act: { tool: 'edit', path: '.base./x.md' } },
  { name: 'trailing-dot-plain', value: asking(['Edit(/.base/**)']), act: { tool: 'edit', path: '.base./y.md' } },
  { name: 'short-name', value: asking(['Edit(/*~*/**)']), act: { tool: 'edit', path: 'GEMINI~1/settings.json' } },
  { name: 'short-name-plain', value: asking([]), act: { tool: 'edit', path: 'NOTES~1/c.md' } },
  { name: 'trailing-space-plain', value: asking([]), act: { tool: 'edit', path: 'notes /d.md' } },
  { name: 'unsafe-under-deny', value: asking([], ['Edit(/*.*[bB]*[aA]*[sS\u017F]*[eE]*/**)']), act: { tool: 'edit', path: '.base./z.md' } },
  { name: 'stream-plain', value: asking([]), act: { tool: 'edit', path: 'notes/e.md::$DATA' } },
  { name: 'folded-letter-plain', value: asking(['Edit(/.grok/**)']), act: { tool: 'edit', path: '.gro\u212A/config.toml' } },
  { name: 'long-s-plain', value: asking(['Edit(/.base/**)']), act: { tool: 'edit', path: '.ba\u017Fe/x.md' } },
  { name: 'dotless-i-plain', value: asking(['Edit(/.gemini/**)']), act: { tool: 'edit', path: '.gem\u0131ni/settings.json' } },
  { name: 'own-folder-claude', value: asking([]), act: { tool: 'edit', path: '.claude/settings.json' } },
  { name: 'own-folder-claude-other', value: asking([]), act: { tool: 'edit', path: '.claude/notes.md' } },
  { name: 'own-folder-git', value: asking([]), act: { tool: 'edit', path: '.git/config2' } },
  { name: 'own-folder-vscode', value: asking([]), act: { tool: 'edit', path: '.vscode/settings.json' } },
  { name: 'own-folder-case', value: asking([]), act: { tool: 'edit', path: '.GIT/config3' } },
  { name: 'other-dot-folder', value: asking([]), act: { tool: 'edit', path: '.gemini/settings.json' } },
  { name: 'joiner', value: asking(['Edit(/*.*[gG]*[eE]*[mM]*[iI\u0131]*[nN]*[iI\u0131]*/**)']), act: { tool: 'edit', path: '.\u200Cgemini/z.json' } },
];

export const claudeCode = { id: 'claude-code', harness: 'claude-code', file: '.claude/settings.json', probe: 'claude', decide, cases };
