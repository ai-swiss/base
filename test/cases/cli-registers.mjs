#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"language":["en","fr","de","it"]},"title":{"en":"Sentences of the causes (`test/cases/cli-registers.mjs`): each cause of the closed registry prints its own sentence, in English and in French.","fr":"Phrases des causes (`test/cases/cli-registers.mjs`): chaque cause du registre fermé affiche sa propre phrase, en anglais et en français."}}
// Each cause of the closed registry prints its own sentence, in each shipped language: no two causes in force share
// one sentence in a shipped table, and a call refused with a cause prints the message whose key is that code and
// cause. The causes are read from the registry, so a row added there is held here with no edit.

import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { agreeFolder, createSuite, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';

const { test, finish } = createSuite({
  summary: 'CLI REGISTERS', source: new URL(import.meta.url), declares: /^await test\(/gm,
});

useHermeticGit();
delete process.env.BASE_CONFIG;
const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const { shippedLanguages } = await import(pathToFileURL(join(REPO_ROOT, 'src', 'core', 'messages.mjs')).href);
// The languages the program ships a table of messages for (program 7.4), read where the program reads them.
const LANGS = shippedLanguages();
const { loadConfig } = await import(pathToFileURL(join(REPO_ROOT, 'src', 'core', 'config.mjs')).href);
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-v10e-registers-')));
const HUT = join(work, 'hut');
cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), HUT, { recursive: true });
agreeFolder(HUT);
/** The table of messages of a shipped language, as the program loads it. @param {string} lang */
const catalogOf = (lang) => loadConfig({ configPath: null, langFlag: lang, standDir: HUT, rootDir: HUT }).catalog;

/** The causes in force of data/refusals.tsv, `<code> <cause>`, read by the names of its columns. */
function causesInForce() {
  const [head, ...rows] = readFileSync(join(REPO_ROOT, 'data', 'refusals.tsv'), 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'));
  return rows.map((c) => Object.fromEntries(head.map((h, i) => [h, c[i]]))).filter((r) => r['withdrawn-in'] === '').map((r) => `${r.code} ${r.cause}`);
}

/** The code and cause of a refused call, and the sentence it printed, from its JSON envelope (`refusal`, Part 1 I.4.4). */
function refusedWith(/** @type {string[]} */ args, /** @type {string} */ lang, /** @type {string | undefined} */ input) {
  const r = runNode(CLI, ['--json', '--lang', lang, '-C', HUT, ...args], { timeoutMs: 120000, input, env: { BASE_CONFIG: '' } });
  let env;
  try {
    env = JSON.parse(r.stdout);
  } catch {
    throw new Error(`base ${args.join(' ')} (${lang}) exited ${r.status} and printed no JSON envelope: ${r.stdout.slice(0, 300)}; standard error: ${r.stderr.slice(0, 600)}`);
  }
  assert.ok(env.refusal, `base ${args.join(' ')} is not refused: ${r.stdout.slice(0, 300)}`);
  const { code, cause, message: sentence } = env.refusal;
  return { key: `${code} ${cause}`, sentence };
}

await test('V10E-REG-01: no two causes in force share one sentence, in each shipped language', () => {
  assert.deepEqual([...LANGS].sort(), ['de', 'en', 'fr', 'it'], `the program ships the tables of messages of ${LANGS.join(', ')}`);
  const causes = causesInForce();
  for (const lang of LANGS) {
    const catalog = catalogOf(lang);
    const seen = new Map();
    for (const key of causes) {
      const sentence = catalog.get(key);
      assert.equal(seen.has(sentence), false, `${lang}: ${key} and ${seen.get(sentence)} share one sentence`);
      seen.set(sentence, key);
    }
  }
});

// One call per cause of the codes whose rows shared a sentence, each with the key it is refused with. A configuration
// that cannot be used is refused in English, whatever language its words ask for (program 3.5).
const CONFIG = join(work, 'config.json');
const CALLS = [
  { key: 'R05 not found', args: ['change', '--edit', 'policy.md', '--old', 'no such words', '--new', 'x'] },
  { key: 'R05 ambiguous', args: ['change', '--edit', 'policy.md', '--old', 'e', '--new', 'x'] },
  { key: 'R05 other kind', args: ['change', '--edit', 'policy.md', '--old', '', '--new', 'x'] },
  { key: 'R05 no such target', args: ['change', '--edit', 'nowhere.md', '--old', 'a', '--new', 'b'] },
  { key: 'R05 same target', args: ['change', '--edits', '-'], input: '["replace","policy.md","free of charge","free"]\n["replace","policy.md","of charge. Late","Late"]\n' },
  { key: 'R05 target exists', args: ['change', '--edits', '-'], input: '["start","Again"]\n' },
  { key: 'R05 no container', args: ['change', '--edits', '-'], input: '["write","rule","nosuch#other","### Other\\n\\nText.\\n"]\n' },
  { key: 'R07 not JSON', langs: ['en'], args: ['--config', CONFIG, 'find', 'deposit'], config: '{oops' },
  { key: 'R07 unknown key', langs: ['en'], args: ['--config', CONFIG, 'find', 'deposit'], config: '{"no_such_key":1}' },
  { key: 'R07 type', langs: ['en'], args: ['--config', CONFIG, 'find', 'deposit'], config: '{"time_limit":"soon"}' },
  { key: 'R07 file not read', langs: ['en'], args: ['--config', join(work, 'missing.json'), 'find', 'deposit'] },
  { key: 'R08 not started', args: ['test', '--request', 'twelve people in July', '--finding', join(work, 'no-such-finder')] },
];

await test('V10E-REG-02: a refused call prints the sentence of its own cause, in each shipped language', () => {
  for (const c of CALLS) {
    if (c.config !== undefined) writeFileSync(CONFIG, c.config);
    for (const lang of c.langs ?? LANGS) {
      const { key, sentence } = refusedWith(c.args, lang, c.input);
      assert.equal(key, c.key, `base ${c.args.join(' ')} (${lang})`);
      assert.equal(sentence, catalogOf(lang).get(key), `${key} (${lang}) prints another sentence than its own`);
    }
  }
});

finish();
