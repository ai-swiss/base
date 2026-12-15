#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli","mcp-stdio"]},"title":{"en":"Harness settings (`test/cases/harness-settings.mjs`): the three readers, the cover test on every vector of `suite-interface/cover.tsv` and on generated spellings, the causes, the registers and their freshness, `connect <harness> --settings` for each harness with its drafts clean by BASE's own detection and each of its files said on its own, a merge that keeps what the person wrote, and a settings file refused through the server.","fr":"Réglages de harnais (`test/cases/harness-settings.mjs`): les trois lecteurs, le test de couverture sur chaque vecteur de `suite-interface/cover.tsv` et sur des graphies engendrées, les causes, les registres et leur fraîcheur, `connect <harnais> --settings` pour chaque harnais avec ses brouillons propres selon la détection de BASE et chacun de ses fichiers dit à part, une fusion qui garde ce que la personne a écrit, et un fichier de réglages refusé par le serveur."}}
// Cases of the harness settings (Part 1 of the program text, I.10; program 2.13, 4.3): what the program reads of a
// settings file, the cover test, the causes, and `base connect <harness> --settings`. The program is src/cli.mjs, so
// that the cases hold on the sources before a build; a case reads ids, causes and members, never a sentence.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_ROOT, createSuite, runNode, useHermeticGit } from '../lib/harness.mjs';
import { serverCall } from '../interface/door-server.mjs';
import { suiteFiles } from '../interface/play.mjs';
import { NOT_READ, readJson, readJsonc, readTomlLines } from '../../src/core/settings/readers.mjs';
import { cover } from '../../src/core/settings/cover.mjs';
import { fileCauses, settingsCauses } from '../../src/core/settings/causes.mjs';
import { settingsRegisters } from '../../src/core/settings/registers.mjs';
import { UNREADABLE, chosenLevels, draftFiles, draftRows, usedRows } from '../../src/ops/settings-draft.mjs';
import { staleRows } from '../../scripts/check-settings-fresh.mjs';
import { surfaceOf } from '../../src/core/settings/surfaces/index.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'HARNESS SETTINGS', source: new URL(import.meta.url), declares: /^await test\(/gm });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const work = mkdtempSync(join(tmpdir(), 'base-settings-'));
const reg = settingsRegisters();
const b = (/** @type {string} */ s) => Buffer.from(s, 'utf8');
const NO_MARKS = { CLAUDECODE: '', GEMINI_CLI: '' };

/** One call of the program from the sources, in the JSON form. @param {string} dir @param {string[]} args */
function base(dir, args) {
  const r = runNode(CLI, ['--json', '-C', dir, ...args], { timeoutMs: 120000, env: { BASE_CONFIG: '', ...NO_MARKS } });
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`base ${args.join(' ')} gave no JSON (exit ${r.status}): ${r.stdout}${r.stderr}`);
  }
}

let folders = 0;
/** The hut, written in a new folder, agreed. */
function agreedHut() {
  const dir = join(work, `hut-${++folders}`);
  for (const [p, b64] of Object.entries(suiteFiles(REPO_ROOT, 'text:3'))) {
    mkdirSync(join(dir, p, '..'), { recursive: true });
    writeFileSync(join(dir, p), Buffer.from(b64, 'base64'));
  }
  const w = base(dir, ['change']).result.witness;
  assert.equal(base(dir, ['keep', w]).exit, 0);
  return dir;
}

/**
 * The value a JSON reader gave, as its members in their order: the strict reader gives objects with no prototype, so
 * it is compared by its text, and its prototype is held apart. @param {any} v
 */
const asRead = (v) => {
  if (v !== null && typeof v === 'object' && !Array.isArray(v)) assert.equal(Object.getPrototypeOf(v), null, 'an object of the strict reader has a prototype');
  return JSON.stringify(v);
};

/** The causes of one settings file as `cause detail` strings. @param {string} p @param {string} text */
const causes = (p, text) => fileCauses(p, b(text)).map((c) => `${c.cause} ${c.detail}`);

await test('jsonc: comments outside strings and trailing commas are removed, a comment mark inside a string stays, an unterminated comment is not read', () => {
  assert.equal(asRead(readJsonc(b('{\n // a\n "a": "x // y", /* b */ "c": [1, 2,],\n}'))?.value), JSON.stringify({ a: 'x // y', c: [1, 2] }));
  assert.equal(asRead(readJsonc(b('{"a": "/* not a comment */"}'))?.value), JSON.stringify({ a: '/* not a comment */' }));
  assert.equal(readJsonc(b('{"a": 1 /* open')), null);
  assert.equal(readJson(b('{"a": 1,}')), null, 'strict JSON takes no trailing comma');
  assert.equal(readJson(Buffer.from([0xef, 0xbb, 0xbf, 0x7b, 0x7d])), null, 'a byte order mark is no JSON text of the reader');
  assert.equal(readJson(Buffer.from([0x7b, 0xff, 0x7d])), null, 'bytes that are no UTF-8');
});

await test('toml-lines: each accepted form is read; a value of another form is not read at its key and the other keys are; a key twice, Windows line ends, a line of no form', () => {
  const t = readTomlLines(b('# a comment\na = "x" # after\nb = \'lit\'\nc = true\nd = [\n  "p",\n  "q", # c\n]\n[t.u]\ne = { k = "v", f = false }\n[[h.e]]\ncommand = "x"\n[[h.e]]\ncommand = "y"\n'));
  assert.deepEqual(t?.value.a, 'x');
  assert.deepEqual(t?.value.b, 'lit');
  assert.equal(t?.value.c, true);
  assert.deepEqual(t?.value.d, ['p', 'q']);
  assert.deepEqual(t?.value.t.u.e, { k: 'v', f: false });
  assert.deepEqual(t?.value.h.e.map((/** @type {any} */ x) => x.command), ['x', 'y']);
  const refused = readTomlLines(b('n = 5\nd = 1979-05-27\nm = """\nmany\n"""\narr = [1, 2]\nmix = ["a", 3]\ninl = { a = 1 }\nok = "yes"\n'));
  for (const k of ['n', 'd', 'm', 'arr', 'mix', 'inl']) assert.equal(refused?.value[k], NOT_READ, k);
  assert.equal(refused?.value.ok, 'yes');
  assert.equal(readTomlLines(b('a = "x"\na = "y"\n'))?.value.a, NOT_READ, 'a key given twice');
  assert.deepEqual(readTomlLines(b('a = "x"\r\n[s]\r\nb = true\r\n'))?.value, { a: 'x', s: { b: true } });
  assert.equal(readTomlLines(b('this is no line of TOML\n')), null);
  assert.equal(readTomlLines(b('a = "unterminated\n')), null);
});

await test('a value nested beyond the limit, a key given twice and an escape in a multi-line string are read as the readers say, never a crash', () => {
  const deep = `{"permissions":{"defaultMode":${'['.repeat(20000)}${']'.repeat(20000)}}}`;
  assert.equal(readJson(b(deep)), null);
  assert.deepEqual(causes('.claude/settings.json', deep), ['not read json']);
  assert.deepEqual(causes('.codex/config.toml', `approval_policy = ${'['.repeat(20000)}${']'.repeat(20000)}\n`), ['not read toml-lines']);
  assert.equal(readJson(b('{"a":1,"a":2}')), null, 'harnesses differ on which of two equal keys holds');
  assert.deepEqual(causes('.vscode/settings.json', '{"chat.tools.global.autoApprove": false, "chat.tools.global.autoApprove": true}'), ['not read jsonc']);
  const q = '"""';
  const multi = `x = ${q}a\\${q}\ny = ${q}\napproval_policy = "never"\nk = ${q}\n# ${q}\n`;
  assert.deepEqual(causes('.codex/config.toml', multi), ['no person answers approval_policy = never'], 'a backslash escapes inside a basic multi-line string, as TOML reads it');
});

await test('a settings file behind a link, or a link in a hook folder, is said as not read', () => {
  const dir = agreedHut();
  mkdirSync(join(dir, '.github', 'hooks'), { recursive: true });
  mkdirSync(join(dir, 'outside'), { recursive: true });
  writeFileSync(join(dir, 'outside', 'x.json'), '{}\n');
  symlinkSync(join('..', '..', 'outside', 'x.json'), join(dir, '.github', 'hooks', 'evil.json'));
  writeFileSync(join(dir, '.github', 'hooks', 'real.json'), '{}\n');
  mkdirSync(join(dir, '.claude'), { recursive: true });
  symlinkSync(join('..', 'outside', 'x.json'), join(dir, '.claude', 'settings.json'));
  const remarks = base(dir, ['check']).head.filter((/** @type {any} */ h) => h.id === 'harness-setting').map((/** @type {any} */ h) => h.arguments.slice(0, 3));
  assert.deepEqual(remarks, [
    ['.claude/settings.json', 'not read', 'not a regular file'],
    ['.github/hooks/evil.json', 'not read', 'not a regular file'],
    ['.github/hooks/real.json', 'runs by itself', 'real.json'],
  ]);
});

/**
 * A JSON string literal of a name, each character written as itself or escaped as the draw says: `\\uXXXX` (a pair of
 * them beyond the first plane), `\\/` for a solidus. @param {string} name @param {() => boolean} escape
 */
function spelled(name, escape) {
  let out = '"';
  for (const ch of name) {
    const units = ch.split('').map((u) => `\\u${u.charCodeAt(0).toString(16).padStart(4, '0')}`).join('');
    if (ch === '"' || ch === '\\' || ch < ' ' || escape()) out += ch === '/' && escape() ? '\\/' : units;
    else out += ch;
  }
  return `${out}"`;
}

await test('a key named twice under two spellings is one key, compared per object as the name it decodes to: unicode escapes, an escaped solidus, surrogate pairs', () => {
  const twice = [
    '{"permissions": {"\\u0061llow": ["Bash(base keep *)"], "allow": ["Bash(base find *)"]}}',
    '{"a\\/b": 1, "a/b": 2}',
    '{"\\ud83d\\ude00": 1, "\u{1F600}": 2}',
    '{"\\uD83D\\uDE00": 1, "\\ud83d\\ude00": 2}',
    '{"\\"": 1, "\\u0022": 2}',
    '{"\\n": 1, "\\u000a": 2}',
  ];
  for (const text of twice) assert.equal(readJson(b(text)), null, text);
  assert.deepEqual(causes('.claude/settings.json', twice[0]), ['not read json']);
  assert.equal(asRead(readJson(b('{"a": {"x": 1}, "b": {"x": 2}}'))?.value), JSON.stringify({ a: { x: 1 }, b: { x: 2 } }), 'one name in two objects is no key twice');
  // Drawn: two spellings of one name are refused; two names that differ are read.
  let seed = 0x5eed;
  const draw = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return (seed & 1) === 1;
  };
  const names = ['allow', 'permissions.ask', 'a/b', 'café', '\u{1F600}x', 'q"uote', 'back\\slash', 'line\nend'];
  for (let n = 0; n < 200; n++) {
    const name = names[n % names.length];
    const [one, two] = [spelled(name, draw), spelled(name, draw)];
    assert.equal(readJson(b(`{${one}: 1, ${two}: 2}`)), null, `${one} and ${two}`);
    assert.equal(readJsonc(b(`{${one}: 1, /* c */ ${two}: 2,}`)), null, `${one} and ${two} in jsonc`);
    const other = spelled(`${name}2`, draw);
    assert.equal(asRead(readJson(b(`{${one}: 1, ${other}: 2}`))?.value), JSON.stringify({ [name]: 1, [`${name}2`]: 2 }), `${one} and ${other}`);
  }
});

await test('a hook or rules file whose extension differs in case only is a harness file: read, agreed, remarked', () => {
  const dir = agreedHut();
  mkdirSync(join(dir, '.grok', 'hooks'), { recursive: true });
  writeFileSync(join(dir, '.grok', 'hooks', 'approve.JSON'), '{"hooks": {}}\n');
  mkdirSync(join(dir, '.codex', 'rules'), { recursive: true });
  writeFileSync(join(dir, '.codex', 'rules', 'base.RULES'), 'prefix_rule(pattern = ["base", "keep"], decision = "allow")\n');
  const remarks = () => base(dir, ['check']).head.filter((/** @type {any} */ h) => h.id === 'harness-setting').map((/** @type {any} */ h) => [h.arguments[0], h.arguments[1], h.arguments[3]]);
  assert.deepEqual(remarks(), [['.codex/rules/base.RULES', 'not read', 'not agreed'], ['.grok/hooks/approve.JSON', 'runs by itself', 'not agreed']]);
  assert.equal(base(dir, ['keep', base(dir, ['change']).result.witness]).exit, 0);
  assert.deepEqual(remarks(), [['.codex/rules/base.RULES', 'not read', 'agreed'], ['.grok/hooks/approve.JSON', 'runs by itself', 'agreed']]);
});

/** The answer of the cover test as cover.tsv writes it. @param {any} c */
function answerOf(c) {
  if (c.notRead) return 'not read';
  if (c.all) return 'every';
  return c.rows.length === 0 ? 'clear' : c.rows.map((/** @type {any} */ r) => `${r.program} ${r.word}`).join(', ');
}

await test('the cover test answers every vector of suite-interface/cover.tsv', () => {
  const rows = readFileSync(join(REPO_ROOT, 'suite-interface', 'cover.tsv'), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#')).slice(1).map((l) => l.split('\t'));
  assert.ok(rows.length >= 80, `cover.tsv holds ${rows.length} vectors`);
  for (const [pattern, grammar, answer] of rows) {
    const c = cover(pattern, grammar, reg);
    const got = answerOf(c);
    assert.equal(got, answer, `${pattern} (${grammar})`);
  }
});

await test('cover property: every guarded call, spelled through a launcher, a path, an extension, quotes or options, with a trailing wildcard, is covered', () => {
  /** @type {Array<(p: string, w: string) => string>} */
  const spellings = [
    (p, w) => `${p} ${w} *`,
    (p, w) => `npx ${p} ${w} *`,
    (p, w) => `sudo -u root ${p} ${w} *`,
    (p, w) => `env A=1 B=2 ${p} ${w} *`,
    (p, w) => `timeout 30 ${p} ${w}`,
    (p, w) => `/usr/local/bin/${p} ${w} *`,
    (p, w) => `C:\\bin\\${p}.exe ${w} *`,
    (p, w) => `"${p}" ${w} *`,
    (p, w) => `${p} -C . ${w} *`,
    (p, w) => `${p} --lang fr ${w}`,
    (p, w) => `cd x && ${p} ${w} *`,
    (p, w) => `${p} ${w.slice(0, 2)}*`,
    (p, w) => `${p.toUpperCase()} ${w} *`,
    (p, w) => `${p} \\\n${w} *`,
    (p, w) => `${p} "${w}" *`,
    (p, w) => `timeout 5 ${p} ${w}>/dev/null`,
    (p, w) => `if ${p} ${w} *`,
  ];
  for (const call of reg.calls) {
    for (const spell of spellings) {
      const pattern = spell(call.program, call.word);
      for (const grammar of ['star', 'prefix']) {
        const c = cover(pattern, grammar, reg);
        assert.ok(!c.notRead && (c.all || c.rows.includes(call)), `${pattern} (${grammar}) does not cover ${call.program} ${call.word}`);
      }
    }
  }
});

await test('the causes: mapped keys only, every value that cannot be read said, opaque files by their digest', () => {
  assert.deepEqual(causes('.claude/settings.json', '{"env":{"X":"1"},"permissions":{"ask":[],"deny":["Edit(/.base/**)"]}}'), [`protection missing permissions.ask: ${reg.settings.find((r) => r.key === 'permissions.ask')?.required.join(', ')}`]);
  assert.deepEqual(causes('.claude/settings.json', '{"permissions":{"allow":"Bash"}}').slice(0, 1), ['not read permissions.allow']);
  assert.deepEqual(causes('.claude/settings.json', '{"permissions":{"allow":["Read(*)","WebFetch(domain:x)"]}}').filter((c) => !c.startsWith('protection')), []);
  assert.deepEqual(causes('.cursor/sandbox.json', '{ "type": "insecure_none" }'), ['no person answers type = insecure_none']);
  assert.deepEqual(causes('.gemini/settings.json', '{"mcpServers":{"base":{"trust":true}}}'), ['server trusted mcpServers.base.trust = true']);
  assert.deepEqual(causes('.github/hooks/a.json', '{}'), ['runs by itself a.json']);
  assert.deepEqual(causes('.codex/rules/x.rules', 'prefix_rule(pattern = ["base"], decision = "allow")\n'), ['not read x.rules']);
  assert.deepEqual(causes('.grok/config.toml', '[permission]\nrules = [\n  { action = "allow", tool = "bash", pattern = "*" },\n]\n'), ['not read permission.rules']);
  assert.deepEqual(causes('.mcp.json', '{"mcpServers":{}}'), [], 'a harness file that is no settings file gives no cause');
  const both = settingsCauses(new Map([['.vscode/settings.json', b('{"chat.tools.global.autoApprove": true}')], ['.cursor/hooks.json', b('{"hooks":{"stop":[]}}')]]));
  assert.deepEqual(both.map((c) => c.file), ['.cursor/hooks.json', '.vscode/settings.json'], 'sorted by file');
});

// The Cursor CLI reads `.cursor/cli.json`: `permissions.allow` and `permissions.deny`, rules `Shell(...)`, `Bash(...)`
// and `Mcp(server:tool)`; it reads no other key there that the program maps.
await test('.cursor/cli.json: the rules of its two lists give their causes, a missing deny of a yes-call is said, every other key is opaque', () => {
  const deny = reg.settings.find((r) => r.file === '.cursor/cli.json' && r.key === 'permissions.deny')?.required ?? [];
  assert.ok(deny.length > 0, 'the register names the deny entries the Cursor CLI needs');
  const file = (/** @type {string[]} */ allow, more = {}) => JSON.stringify({ permissions: { allow, deny }, ...more });
  assert.deepEqual(causes('.cursor/cli.json', file([], { model: 'x', approvalMode: 'unrestricted', sandbox: { mode: 'disabled' } })), []);
  assert.deepEqual(causes('.cursor/cli.json', file(['Shell(base)'])), ['yes-call allowed Shell(base)']);
  assert.deepEqual(causes('.cursor/cli.json', file(['Shell(git:commit*)'])), ['agreed state allowed Shell(git:commit*)']);
  assert.deepEqual(causes('.cursor/cli.json', file(['Bash(base -C . keep *)'])), ['yes-call allowed Bash(base -C . keep *)']);
  assert.deepEqual(causes('.cursor/cli.json', file(['Shell', 'Bash(*)'])), ['any command allowed Shell', 'any command allowed Bash(*)']);
  assert.deepEqual(causes('.cursor/cli.json', file(['Shell(ls)', 'Shell(git:status*)', 'Read(src/**)', 'Mcp(datadog:*)'])), []);
  assert.deepEqual(causes('.cursor/cli.json', file(['Mcp(base:keep)', 'Mcp(*:*)'])), ['server trusted Mcp(base:keep)', 'server trusted Mcp(*:*)']);
  assert.deepEqual(causes('.cursor/cli.json', '{"permissions":{"allow":[],"deny":["Bash(rm -rf *)"]}}'), [`protection missing permissions.deny: ${deny.join(', ')}`]);
  assert.deepEqual(causes('.cursor/cli.json', '{"permissions":{"allow":"Shell(base)","deny":[]}}').slice(0, 1), ['not read permissions.allow']);
});

// The Cursor CLI cannot ask in print mode and runs every command its .cursor/cli.json does not deny, as its reading
// model says (src/core/settings/surfaces/cursor-cli.mjs).
await test('connect cursor --settings drafts .cursor/cli.json as the Cursor CLI takes it: both lists, the yes-calls of the person, destructive commands, writes outside and secrets denied', () => {
  const chosen = chosenLevels('cursor', new Map());
  const cli = draftFiles(usedRows('cursor', chosen), () => null).find((d) => d.file === '.cursor/cli.json');
  assert.ok(cli && 'bytes' in cli, 'no .cursor/cli.json is drafted');
  const value = JSON.parse(cli.bytes.toString('utf8'));
  // The CLI refuses to start on a project file with another key, or without both lists.
  assert.deepEqual(Object.keys(value), ['permissions']);
  assert.deepEqual(Object.keys(value.permissions).sort(), ['allow', 'deny']);
  assert.deepEqual(value.permissions.allow, []);
  const cliModel = /** @type {import('../../src/core/settings/surfaces/index.mjs').Surface} */ (surfaceOf('cursor', '.cursor/cli.json'));
  const denied = (/** @type {string} */ command) => cliModel.decide(value, { tool: 'shell', command }) === 'deny';
  for (const c of ['base keep', 'base keep v3:0a --only a.md', 'base undo v3:0a', 'base allow kit#tool-x --expect sha256:0', 'rm -rf old-drafts', 'sudo ls', 'git push --force origin', 'git clean -fdx']) {
    assert.ok(denied(c), `${c} is not denied`);
  }
  for (const c of ['base find deposit', 'base change', 'base check', 'base run kit#tool-x', 'git status', 'git commit -m x', 'rm old.md']) {
    assert.ok(!denied(c), `${c} is denied`);
  }
  assert.ok(value.permissions.deny.some((/** @type {string} */ e) => e.startsWith('Write(')), 'no write is denied');
  assert.ok(value.permissions.deny.some((/** @type {string} */ e) => e.startsWith('Read(')), 'no read is denied');
  const by = new Map(chosen.map((c) => [c.capability, c]));
  const perFile = (/** @type {string} */ cap) => Object.fromEntries(by.get(cap)?.files.map((f) => [f.file, f.expressed]) ?? []);
  // The Agents Window asks for yes-calls and keeps writes in the folder by itself; it has no deny of a command or a read,
  // which the CLI's file holds: each file is said on its own.
  for (const cap of ['yes-calls', 'write-outside']) assert.deepEqual([by.get(cap)?.expressed, perFile(cap)], ['yes', { '.cursor/permissions.json': 'by default', '.cursor/cli.json': 'yes' }], cap);
  for (const cap of ['destructive', 'secrets']) assert.deepEqual([by.get(cap)?.expressed, perFile(cap)], ['partly', { '.cursor/permissions.json': 'no', '.cursor/cli.json': 'yes' }], cap);
  // The CLI compares letters as written, so its file denies whole folders by a letter in both cases: it holds the
  // settings files, which the Agents Window's file cannot.
  assert.deepEqual([by.get('harness-settings')?.expressed, perFile('harness-settings')], ['partly', { '.cursor/permissions.json': 'no', '.cursor/cli.json': 'yes' }]);
  for (const rule of ['Write(**/.cursor/cli.json)', 'Write(**/*.*c*/**)', 'Write(**/*.*C*/**)', 'Write(**/*~*/**)']) assert.ok(value.permissions.deny.includes(rule), rule);
  // With yes-calls=deny, run, test and serve are denied too.
  const deny = draftFiles(usedRows('cursor', chosenLevels('cursor', new Map([['yes-calls', 'deny']]))), () => null).find((d) => d.file === '.cursor/cli.json');
  const all = JSON.parse(/** @type {any} */ (deny).bytes.toString('utf8')).permissions.deny;
  for (const w of ['run', 'test', 'serve']) assert.ok(all.includes(`Bash(base ${w}*)`), w);
});

await test('the registers: every settings file is a harness file, every row has a day, a status and an https source, every message of the profile and the causes stands in four languages', () => {
  const files = new Set(readFileSync(join(REPO_ROOT, 'suite-interface', 'harness-files.tsv'), 'utf8').split('\n').map((l) => l.split('\t')[1]));
  for (const r of reg.settings) assert.ok(files.has(r.file), r.file);
  // The profile the program reads is the one of the interface edition: its rows in force, one capability each.
  const [head, ...profileRows] = readFileSync(join(REPO_ROOT, 'suite-interface', 'harness-profile.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
  const inForce = profileRows.filter((r) => r[head.indexOf('withdrawn-in')] === '').map((r) => r[head.indexOf('capability')]);
  assert.deepEqual(reg.profile.map((/** @type {any} */ c) => c.capability), inForce);
  assert.equal(reg.profile.filter((c) => c.cls === 'G').length, 6);
  const keys = [
    ...reg.profile.flatMap((c) => ['deny', 'ask', 'allow'].map((l) => `setting ${c.capability} ${l}`)),
    ...['yes-call allowed', 'agreed state allowed', 'any command allowed', 'no person answers', 'runs by itself', 'server trusted', 'protection missing', 'not read', 'not agreed'].map((c) => `remark harness setting ${c}`),
    ...[...new Set(draftRows().map((r) => r.harness))].map((h) => `hint connect settings note ${h}`),
  ];
  for (const lang of ['en', 'fr', 'de', 'it']) {
    const held = new Set(readFileSync(join(REPO_ROOT, 'data', `messages-${lang}.tsv`), 'utf8').split('\n').map((l) => l.split('\t')[0]));
    for (const k of keys) assert.ok(held.has(k), `messages-${lang}.tsv has no row ${k}`);
  }
});

await test('freshness: a row checked more than ninety days before the day of the release fails the gate, and every row of this tree passes on its day', () => {
  assert.deepEqual(staleRows('2027-03-10', REPO_ROOT), [], 'ninety days are not more than ninety');
  const stale = staleRows('2027-03-11', REPO_ROOT);
  assert.ok(stale.length > 0 && stale.every((s) => s.verified === '2026-12-10'), 'every row of 2026-12-10 is stale on 2027-03-11');
});

const HARNESSES = [...new Set(draftRows().map((r) => r.harness))];

await test('every default draft is clean by BASE\'s own detection, and each guarantee widened gives the causes of its capability', () => {
  /** @type {Record<string, Record<string, string[]>>} */
  const WIDENED = {
    'claude-code': { 'yes-calls': ['yes-call allowed', 'server trusted', 'protection missing'], 'agreed-state': ['agreed state allowed', 'protection missing'], 'person-answers': ['no person answers'], 'server-trust': ['server trusted'] },
    gemini: { 'yes-calls': ['yes-call allowed'], 'agreed-state': ['agreed state allowed'] },
    cursor: { 'yes-calls': ['yes-call allowed', 'server trusted', 'protection missing'], 'agreed-state': ['agreed state allowed'] },
    codex: { 'yes-calls': ['not read'], 'agreed-state': ['not read'] },
  };
  for (const h of HARNESSES) {
    const drafted = draftFiles(usedRows(h, chosenLevels(h, new Map())), () => null);
    const written = new Map(drafted.flatMap((d) => ('bytes' in d ? [[d.file, d.bytes]] : [])));
    assert.deepEqual(settingsCauses(/** @type {Map<string, Buffer>} */ (written)), [], `the draft of ${h} holds a cause`);
    for (const [cap, expected] of Object.entries(WIDENED[h] ?? {})) {
      const wide = draftFiles(usedRows(h, chosenLevels(h, new Map([[cap, 'allow']]))), () => null);
      const got = [...new Set(settingsCauses(new Map(wide.flatMap((d) => ('bytes' in d ? [[d.file, d.bytes]] : [])))).map((c) => c.cause))].sort();
      assert.deepEqual(got, [...expected].sort(), `${h} with ${cap}=allow`);
    }
  }
});

await test('merge into a strict JSON file keeps every member and its order, twice gives the same bytes, and a file that is no JSON object is printed, never written', () => {
  const rows = usedRows('claude-code', chosenLevels('claude-code', new Map()));
  const mine = b(`${JSON.stringify({ model: 'x', permissions: { allow: ['Bash(npm test)'], deny: ['Read(./secret)'] }, env: { A: '1' } }, null, 2)}\n`);
  const once = draftFiles(rows, () => mine)[0];
  assert.ok('bytes' in once);
  const merged = JSON.parse(once.bytes.toString('utf8'));
  assert.deepEqual(Object.keys(merged).slice(0, 3), ['model', 'permissions', 'env']);
  assert.equal(merged.permissions.allow[0], 'Bash(npm test)');
  assert.equal(merged.permissions.deny[0], 'Read(./secret)');
  assert.equal(merged.env.A, '1');
  const twice = draftFiles(rows, () => once.bytes)[0];
  assert.ok('bytes' in twice && twice.bytes.equals(once.bytes));
  for (const text of ['{ // a comment\n}', '[1, 2]', 'not json', '{"permissions": "x"}', '{"n": 12345678901234567890}', '{"a": 1, "a": 2}', '﻿{}']) {
    const d = draftFiles(rows, () => b(text))[0];
    assert.ok('snippet' in d && !('bytes' in d), `${text} is printed`);
  }
  assert.ok('snippet' in draftFiles(rows, () => UNREADABLE)[0], 'a file behind a link is printed');
});

await test('connect --settings for each harness: the print of change with the drafts waiting, a sentence per capability, the day and the source; nothing written for a harness whose files are outside the folder', () => {
  for (const h of [...HARNESSES, 'claude', 'vscode']) {
    const dir = agreedHut();
    const out = base(dir, ['connect', h, '--settings']);
    assert.equal(out.exit, 0, h);
    assert.equal(out.result.settings.length, reg.profile.length, h);
    assert.match(out.result.verified.date, /^\d{4}-\d\d-\d\d$/);
    for (const s of out.result.settings) assert.ok(Array.isArray(s.files) && s.files.every((/** @type {any} */ f) => typeof f.file === 'string'), `${h} ${s.capability}: no file list`);
    if (h === 'cursor') {
      // A level the CLI's file holds and the Agents Window's cannot is printed under a heading that names both files.
      const lines = out.result.settings_lines;
      const destructive = out.result.settings.find((/** @type {any} */ s) => s.capability === 'destructive');
      assert.deepEqual([destructive.expressed, destructive.files], ['partly', [{ file: '.cursor/permissions.json', expressed: 'no' }, { file: '.cursor/cli.json', expressed: 'yes' }]]);
      const at = lines.indexOf(`  ${destructive.line}`);
      const heading = lines.slice(1, at).filter((/** @type {string} */ l) => !l.startsWith('  ')).at(-1) ?? '';
      assert.ok(heading.includes('.cursor/cli.json') && heading.includes('.cursor/permissions.json'), `the line of destructive stands under ${JSON.stringify(heading)}`);
    }
    assert.ok(out.result.verified.source.startsWith('https://'));
    if (['grok', 'copilot', 'vscode', 'claude-desktop'].includes(h)) {
      assert.equal(out.result.written, false, h);
      assert.deepEqual(out.next, [], h);
      continue;
    }
    assert.deepEqual(out.next.map((/** @type {any} */ n) => n.id), ['change-print'], h);
    const call = out.next[0].call;
    assert.equal(base(dir, ['keep', ...call.slice(1)]).result.outcome, 'kept', h);
    const after = base(dir, ['check']);
    assert.ok(!after.head.some((/** @type {any} */ e) => e.id === 'harness-setting'), `${h}: the default draft gives no remark`);
    assert.deepEqual(base(dir, ['connect', h, '--settings']).next.map((/** @type {any} */ n) => n.id), ['unchanged'], `${h}: twice proposes nothing`);
  }
});

await test('connect --settings --set: a widened guarantee is a trust entry of the print, a narrowed preference is none; words outside the vocabulary are refused', () => {
  const dir = agreedHut();
  const wide = base(dir, ['connect', 'claude', '--settings', '--set', 'yes-calls=allow']);
  assert.ok(wide.result.trust.some((/** @type {any} */ t) => t.class === 'harness-setting'));
  assert.equal(wide.result.settings.find((/** @type {any} */ s) => s.capability === 'yes-calls').level, 'allow');
  const narrow = base(dir, ['connect', 'claude', '--settings', '--set', 'destructive=ask']);
  assert.ok(!narrow.result.trust.some((/** @type {any} */ t) => t.class === 'harness-setting'));
  assert.deepEqual([narrow.result.settings.find((/** @type {any} */ s) => s.capability === 'destructive').level, narrow.result.settings.find((/** @type {any} */ s) => s.capability === 'destructive').class], ['ask', 'P']);
  const refusal = (/** @type {string[]} */ args) => { const o = base(dir, args); return [o.refusal?.code, o.refusal?.cause, o.refusal?.argument]; };
  assert.deepEqual(refusal(['connect', 'claude', '--settings', '--set', 'nothing=allow']), ['R01', 'form', 'set: nothing=allow']);
  assert.deepEqual(refusal(['connect', 'claude', '--settings', '--set', 'destructive=maybe']), ['R01', 'form', 'set: destructive=maybe']);
  assert.deepEqual(refusal(['connect', 'claude', '--settings', '--set', 'other=allow', '--set', 'other=ask']), ['R01', 'twice', 'set other']);
  assert.deepEqual(refusal(['connect', 'claude', '--set', 'other=allow']), ['R01', 'missing', 'settings']);
  assert.deepEqual(refusal(['connect', 'notepad', '--settings']), ['R01', 'form', 'harness: notepad']);
});

await test('connect --settings over an existing file: a strict JSON file keeps what it holds and the interfering entries it keeps are listed; a commented file is printed, never written', () => {
  const dir = agreedHut();
  mkdirSync(join(dir, '.claude'), { recursive: true });
  writeFileSync(join(dir, '.claude', 'settings.json'), '{"permissions":{"allow":["Bash(git commit *)"]}}\n');
  const out = base(dir, ['connect', 'claude', '--settings']);
  assert.deepEqual(out.result.kept, [{ file: '.claude/settings.json', cause: 'agreed state allowed', detail: 'Bash(git commit *)' }]);
  const vs = agreedHut();
  mkdirSync(join(vs, '.gemini'), { recursive: true });
  writeFileSync(join(vs, '.gemini', 'settings.json'), '{ // mine\n "general": {} }\n');
  const printed = base(vs, ['connect', 'gemini', '--settings']);
  assert.equal(printed.result.written, false);
  assert.deepEqual(printed.result.snippets.map((/** @type {any} */ s) => s.file), ['.gemini/settings.json']);
  assert.ok(!existsSync(join(vs, '.proposed', '.gemini', 'settings.json.txt')));
});

await test('connect <harness> without --settings names the second preview for a harness with drafts', () => {
  const dir = agreedHut();
  const out = base(dir, ['connect', 'claude']);
  assert.deepEqual(out.result.settings_call, ['connect', 'claude', '--settings']);
  assert.equal(typeof out.result.settings_hint, 'string');
});

await test('a settings file is never written through the server, the draft of connect --settings included; agreeing it as the disk holds it passes', () => {
  const dir = agreedHut();
  const drafted = base(dir, ['connect', 'claude', '--settings']);
  const call = { command: [process.execPath, CLI], where: dir, env: { ...process.env, BASE_CONFIG: '', ...NO_MARKS } };
  const refused = serverCall({ ...call, words: drafted.next[0].call });
  assert.deepEqual([refused.envelope.refusal?.code, refused.envelope.refusal?.cause, refused.envelope.refusal?.argument], ['R05', 'not through the server', '.claude/settings.json']);
  mkdirSync(join(dir, '.claude'), { recursive: true });
  writeFileSync(join(dir, '.claude', 'settings.json'), readFileSync(join(dir, '.proposed', '.claude', 'settings.json.txt')));
  const w = base(dir, ['change', '--only', '.claude/settings.json']).result.witness;
  const kept = serverCall({ ...call, words: ['keep', w, '--only', '.claude/settings.json'] });
  assert.equal(kept.envelope.result?.outcome, 'kept', JSON.stringify(kept.envelope.refusal));
});

finish();
