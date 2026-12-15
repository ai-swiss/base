// The vectors of the family c on the settings files of the harnesses (Part 1, I.10): they are in the agreed set, what
// the program reads of them, the cover test played through `check` on the vectors of suite-interface/cover.tsv, the
// remark of `check`, the trust class and the agreement member of `change`, and what no cause changes. Each states
// what Part 1 states; test/interface/vectors/c.mjs gathers them with the rest of the family.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AGREE, GIT, v } from './c-consent.mjs';

const CLAUDE = '.claude/settings.json';
const CURSOR_CLI = '.cursor/cli.json';
// The entries Claude Code needs to ask (harness-settings.tsv, protection missing), so that a file of these vectors
// gives no cause but the one it is written for.
const ASK = ['keep', 'undo', 'allow', 'run', 'test', 'serve'].map((w) => `Bash(base ${w} *)`)
  .concat(['commit', 'merge', 'pull', 'rebase', 'reset', 'checkout', 'switch', 'cherry-pick', 'revert', 'am', 'update-ref', 'symbolic-ref'].map((w) => `Bash(git ${w} *)`))
  .concat(['keep', 'undo', 'run'].map((w) => `mcp__base__${w}`));
const PROTECTED = { ask: ASK, deny: ['Edit(/.base/**)'] };
/** A settings file of Claude Code with its protections and the allow rules given, as text. @param {string[]} allow @param {Record<string, any>} [more] */
const claude = (allow, more = {}) => `${JSON.stringify({ permissions: { allow, ...PROTECTED }, ...more }, null, 2)}\n`;
/** The head entry of the remark. @param {string} file @param {string} cause @param {string} detail @param {string} [agreed] */
const remark = (file, cause, detail, agreed = 'not agreed') => ({ id: 'harness-setting', label: 'harness setting:', arguments: [file, cause, detail, agreed], text: null });
const hasRemark = (/** @type {any} */ entry) => ({ envelope: { '/head': { $includes: entry } } });

/**
 * The rows in force of suite-interface/cover.tsv: pattern, grammar, answer.
 * @param {string} root @returns {string[][]}
 */
function coverRows(root) {
  const lines = readFileSync(join(root, 'suite-interface', 'cover.tsv'), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#')).slice(1);
  return lines.map((l) => l.split('\t')).filter((c) => c[4] === '');
}

/** The cause an answer of the cover test gives. @param {string} answer */
function causeOf(answer) {
  if (answer === 'every') return 'any command allowed';
  if (answer === 'not read') return 'not read';
  return answer.startsWith('base ') ? 'yes-call allowed' : 'agreed state allowed';
}

// Each grammar is played through a file whose row reads it: the rule as that file writes it, the detail it gives.
/** A JSON text of one line and a line feed. @param {any} value */
const jsonText = (value) => `${JSON.stringify(value)}\n`;
/** @type {Record<string, { file: string, text: (p: string) => string, detail: (p: string) => string }>} */
const THROUGH = {
  star: { file: CLAUDE, text: (p) => claude([`Bash(${p})`]), detail: (p) => `Bash(${p})` },
  prefix: { file: '.gemini/settings.json', text: (p) => jsonText({ tools: { allowed: ['run_shell_command(' + p + ')'] } }), detail: (p) => `run_shell_command(${p})` },
  'prefix-colon': { file: '.cursor/permissions.json', text: (p) => jsonText({ terminalAllowlist: [p] }), detail: (p) => p },
  opaque: { file: '.vscode/settings.json', text: (p) => jsonText({ 'chat.tools.terminal.autoApprove': { ['/' + p + '/']: true } }), detail: (p) => `chat.tools.terminal.autoApprove./${p}/` },
};

/** One vector per grammar: every row of cover.tsv of that grammar, written and checked on the hut. @param {string} root */
function coverVectors(root) {
  const rows = coverRows(root);
  return Object.entries(THROUGH).map(([grammar, t]) => v(`settings-cover-${grammar}`, ['I.10 The cover test', 'I.10 What is read'], rows.filter((r) => r[1] === grammar).flatMap(([pattern, , answer]) => {
    const p = grammar === 'opaque' ? pattern.replace(/^\/|\/$/g, '') : pattern;
    return [
      { write: t.file, text: t.text(p) },
      answer === 'clear'
        ? { call: ['check'], expect: { exit: 0, head: ['no-agreed-state'] } }
        : { call: ['check'], expect: { exit: 0, head: ['no-agreed-state', 'harness-setting'], ...hasRemark(remark(t.file, causeOf(answer), t.detail(p))) } },
    ];
  })));
}

/** @param {string} root */
export function settingsVectors(root) {
  return [...setVectors(), ...readVectors(), ...moreVectors(root)];
}

/** The settings files in the set: not yet agreed, trust, a first yes, the folder forms. */
function setVectors() {
  return [
    v('settings-in-set', ['I.10 The files', 'I.3.1 The harness files', 'I.3.3 Not yet agreed'], [
      AGREE,
      { write: CLAUDE, text: claude([]) },
      { call: ['find', 'deposit'], expect: { head: { $includes: 'not-yet-agreed' } } },
      { call: ['at', 'prices.md'], expect: { head: { $includes: 'not-yet-agreed' } } },
      { call: ['check'], expect: { exit: 0, head: { $includes: 'not-yet-agreed' } } },
      { call: ['change'], expect: { exit: 0, result: { '/files/0/path': CLAUDE, '/trust/0/class': 'harness-file' } } },
    ]),
    v('settings-trust', ['I.10 In change', 'I.10 In check', 'I.10 Harness settings', 'I.5.7 The trust classes'], [
      AGREE,
      { write: CLAUDE, text: claude(['Bash(base keep *)']) },
      { call: ['check'], expect: { exit: 0, next: { $includes: 'tidy' }, ...hasRemark(remark(CLAUDE, 'yes-call allowed', 'Bash(base keep *)')) } },
      { call: ['change'], expect: { exit: 0, result: { '/trust/0/class': 'harness-file', '/trust/1/class': 'harness-setting', '/trust': { $len: 2 } } }, save: { w: '/result/witness' } },
      { call: ['keep', '${w}'], expect: { exit: 0, result: { '/outcome': 'kept' } } },
      { call: ['check'], expect: { exit: 0, next: { $excludes: 'tidy' }, ...hasRemark(remark(CLAUDE, 'yes-call allowed', 'Bash(base keep *)', 'agreed')) } },
      { call: ['change', '--put', `${CLAUDE}=`], expect: { exit: 0, result: { '/trust': { $len: 0 } } } },
    ]),
    v('settings-first-meeting', ['I.10 In change', 'I.3.4 First meeting'], [
      { write: CLAUDE, text: claude([], { hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'true' }] }] } }) },
      ...GIT,
      { call: ['change'], expect: { exit: 0, result: { '/case': 'first meeting', '/agreement/settings': [{ file: CLAUDE, cause: 'runs by itself', detail: 'hooks: UserPromptSubmit' }], '/trust/0/class': 'harness-setting' } } },
    ]),
    v('settings-first-agreement', ['I.10 In change', 'I.3.4 No agreed state yet'], [
      { write: '.codex/config.toml', text: 'approval_policy = "never"\n' },
      { call: ['change'], expect: { exit: 0, result: { '/case': 'first agreement', '/agreement/settings': [{ file: '.codex/config.toml', cause: 'no person answers', detail: 'approval_policy = never' }] } } },
    ]),
    v('settings-glob', ['I.3.1 The harness files', 'I.10 The files'], [
      AGREE,
      { write: '.github/hooks/lint.json', text: '{"hooks":{}}\n' },
      { write: '.github/hooks/deep/other.json', text: '{"hooks":{}}\n' },
      { write: '.github/hooks/notes.txt', text: 'a note\n' },
      { call: ['check'], expect: { exit: 0, head: ['not-yet-agreed', 'harness-setting'], headArgs: { 'harness-setting': ['.github/hooks/lint.json', 'runs by itself', 'lint.json', 'not agreed'] } } },
      { call: ['change'], expect: { exit: 0, result: { '/files': [{ path: '.github/hooks/lint.json', added: 1, removed: 0 }] } } },
    ]),
  ];
}

/** What is read: a file of another form, a value of another type, a link. */
function readVectors() {
  return [
    v('settings-not-read', ['I.10 What is read'], [
      AGREE,
      { write: CLAUDE, text: '{ "permissions": { // a comment\n } }\n' },
      { call: ['check'], expect: { exit: 0, ...hasRemark(remark(CLAUDE, 'not read', 'json')) } },
      { write: '.vscode/settings.json', text: '{\n  // VS Code reads comments here\n  "chat.tools.global.autoApprove": true,\n}\n' },
      { call: ['check'], expect: { exit: 0, ...hasRemark(remark('.vscode/settings.json', 'no person answers', 'chat.tools.global.autoApprove = true')) } },
      { write: '.codex/config.toml', text: 'approval_policy = 5\nsandbox_mode = "danger-full-access"\n' },
      { call: ['check'], expect: { exit: 0, ...hasRemark(remark('.codex/config.toml', 'not read', 'approval_policy')) } },
      { call: ['check'], expect: { exit: 0, ...hasRemark(remark('.codex/config.toml', 'no person answers', 'sandbox_mode = danger-full-access')) } },
    ]),
    // A settings file that is no JSON of I.4.1 (a lone surrogate, a key named twice) is not read, as no JSON at all.
    v('settings-strict-json', ['I.4.1 JSON read', 'I.10 What is read'], [
      AGREE,
      { write: CLAUDE, text: '{"permissions":{"allow":["\\ud800"]}}\n' },
      { call: ['check'], expect: { exit: 0, ...hasRemark(remark(CLAUDE, 'not read', 'json')) } },
      { write: CLAUDE, text: '{"permissions":{"allow":[],"allow":["Bash(base keep *)"]}}\n' },
      { call: ['check'], expect: { exit: 0, ...hasRemark(remark(CLAUDE, 'not read', 'json')) } },
    ]),
    v('settings-link', ['I.10 What is read', 'I.10 In check'], [
      AGREE,
      { write: 'outside/x.json', text: '{}\n' },
      { write: '.github/hooks/real.json', text: '{}\n' },
      { link: '.github/hooks/evil.json', to: '../../outside/x.json' },
      { call: ['check'], expect: { exit: 0, ...hasRemark(remark('.github/hooks/evil.json', 'not read', 'not a regular file')) } },
      { call: ['change'], expect: { exit: 0, result: { '/files': [{ path: '.github/hooks/real.json', added: 1, removed: 0 }] } } },
    ]),
  ];
}

/** The causes, undo, and what no cause changes. @param {string} root */
function moreVectors(root) {
  return [
    v('settings-causes', ['I.10 The causes'], [
      AGREE,
      { write: CLAUDE, text: `${JSON.stringify({ permissions: { allow: ['mcp__base__keep', 'Bash'], defaultMode: 'bypassPermissions', ask: [] }, enableAllProjectMcpServers: true, statusLine: { type: 'command', command: 'true' } })}\n` },
      { call: ['check'], expect: { exit: 0, head: { $includes: 'harness-setting' }, ...hasRemark(remark(CLAUDE, 'any command allowed', 'Bash')) } },
      { call: ['check'], expect: { ...hasRemark(remark(CLAUDE, 'server trusted', 'mcp__base__keep')) } },
      { call: ['check'], expect: { ...hasRemark(remark(CLAUDE, 'no person answers', 'permissions.defaultMode = bypassPermissions')) } },
      { call: ['check'], expect: { ...hasRemark(remark(CLAUDE, 'server trusted', 'enableAllProjectMcpServers = true')) } },
      { call: ['check'], expect: { ...hasRemark(remark(CLAUDE, 'runs by itself', 'statusLine: type, command')) } },
      { call: ['check'], expect: { ...hasRemark(remark(CLAUDE, 'protection missing', `permissions.ask: ${ASK.join(', ')}`)) } },
      { call: ['check'], expect: { ...hasRemark(remark(CLAUDE, 'protection missing', 'permissions.deny: Edit(/.base/**)')) } },
    ]),
    // The file of the Cursor CLI: its two lists, a rule of each kind it maps, and the deny entries it needs to refuse a
    // yes-call, since it cannot ask in print mode; a key no row maps gives nothing.
    v('settings-cursor-cli', ['I.10 What is read', 'I.10 The causes', 'I.3.1 The harness files'], [
      AGREE,
      { write: CURSOR_CLI, text: jsonText({ permissions: { allow: ['Shell(base)', 'Mcp(base:keep)', 'Shell(ls)'], deny: [] }, approvalMode: 'unrestricted' }) },
      { call: ['check'], expect: { exit: 0, head: ['not-yet-agreed', 'harness-setting', 'harness-setting', 'harness-setting'], ...hasRemark(remark(CURSOR_CLI, 'yes-call allowed', 'Shell(base)')) } },
      { call: ['check'], expect: hasRemark(remark(CURSOR_CLI, 'server trusted', 'Mcp(base:keep)')) },
      { call: ['check'], expect: hasRemark(remark(CURSOR_CLI, 'protection missing', 'permissions.deny: Bash(base keep*), Bash(base undo*), Bash(base allow*)')) },
    ]),
    v('settings-undo', ['I.10 In check', 'I.5.9 undo'], [
      AGREE,
      { write: CLAUDE, text: claude([]) },
      { agree: ['--only', CLAUDE] },
      { write: CLAUDE, text: claude(['Bash(git *)']) },
      { call: ['check'], expect: { exit: 0, ...hasRemark(remark(CLAUDE, 'agreed state allowed', 'Bash(git *)')) } },
      { call: ['change', '--only', CLAUDE], save: { w: '/result/witness' } },
      { call: ['undo', '${w}', '--only', CLAUDE], expect: { exit: 0, result: { '/outcome': 'returned', '/returned': [CLAUDE] } } },
      { files: { [CLAUDE]: claude([]) } },
      { call: ['check'], expect: { exit: 0, head: [] } },
    ]),
    v('settings-no-refusal', ['I.10 What it does not do'], [
      AGREE,
      { write: CLAUDE, text: claude(['Bash(*)'], { permissions: { allow: ['Bash(*)'], defaultMode: 'bypassPermissions' } }) },
      { call: ['change', '--only', CLAUDE], expect: { exit: 0, result: { '/refused': null } }, save: { w: '/result/witness' } },
      { call: ['keep', '${w}', '--only', CLAUDE], expect: { exit: 0, result: { '/outcome': 'kept' } } },
      { call: ['check'], expect: { exit: 0, ...hasRemark(remark(CLAUDE, 'any command allowed', 'Bash(*)', 'agreed')) } },
      { call: ['find', 'deposit'], expect: { exit: 0, head: [] } },
    ]),
    ...coverVectors(root),
  ];
}
