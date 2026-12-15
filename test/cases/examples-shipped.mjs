#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["sound-incremental-verification"]},"title":{"en":"Example tests (`test/cases/examples-shipped.mjs`): every example is valid, holds no `CLAUDE.md`, declares the `Effect:` line of each tool, is agreed and tested as a person does it, carries the release kernel byte for byte; the French example included.","fr":"Tests des exemples (`test/cases/examples-shipped.mjs`): chaque exemple est valide, ne contient aucun `CLAUDE.md`, déclare la ligne `Effect:` de chaque outil, est accepté et testé comme une personne le fait, porte le noyau de la version octet pour octet; l'exemple français compris."}}
// Lot V7c: the examples the release ships (MIGRATION 4.11, step 7). Every folder directly under examples/ and under
// examples/packs/ is valid under `check`; none holds a harness file `CLAUDE.md` or a `.temp/`; every tool declares its
// `Effect:` line; a copy is agreed as a person agrees it (`change`, then the `keep` call its print gives), with
// `examples.md` in the agreed set, and passes `test` on its tool examples once each tool is allowed; the French
// example is written in French, reserved words included, and carries the French kernel; the two READMEs list each
// folder and name no withdrawn operation or option. Each case fails on the examples of CP6.

import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_ROOT, createSuite, runNode, useHermeticGit } from '../lib/harness.mjs';
import { harnessRows } from '../../src/core/harnesses.mjs';

const { test, finish } = createSuite({ summary: 'EXAMPLES SHIPPED', source: new URL(import.meta.url), declares: /^await test\(/gm });

useHermeticGit();
delete process.env.BASE_CONFIG;
const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const EXAMPLES = join(REPO_ROOT, 'examples');
/** The French example (EXEMPLES, folder 1): its folder under examples/. */
const FRENCH = 'cabinet-morel';
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-v7c-examples-')));
// No harness runs these calls: a mark set empty names none (data/harnesses.tsv), so that a remark about the harness
// file of the session that runs the suite never reaches a case.
const NO_HARNESS = Object.fromEntries(harnessRows().flatMap((r) => r.marks).map((m) => [m, '']));
const base = (args, opts = {}) => runNode(CLI, args, { timeoutMs: 120000, ...opts, env: { BASE_CONFIG: '', ...NO_HARNESS, ...(opts.env || {}) } });
const json = (args) => {
  const r = base(['--json', ...args]);
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`\`base --json ${args.join(' ')}\` printed no JSON (exit ${r.status}): ${r.stdout}${r.stderr}`);
  }
};

/** Every folder directly under examples/ and under examples/packs/, by its path from examples/. */
const FOLDERS = readdirSync(EXAMPLES, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .flatMap((d) => (d.name === 'packs' ? readdirSync(join(EXAMPLES, 'packs')).filter((p) => statSync(join(EXAMPLES, 'packs', p)).isDirectory()).map((p) => `packs/${p}`) : [d.name]))
  .sort();

/** Every path under a folder, dot entries included, by its path from that folder. @param {string} dir */
function walk(dir, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const rel = prefix === '' ? d.name : `${prefix}/${d.name}`;
    return d.isDirectory() ? [rel + '/', ...walk(join(dir, d.name), rel)] : [rel];
  });
}

/** The addresses of the tools of a folder, from its facts. @param {string} dir */
function toolsOf(dir) {
  const facts = base(['-C', dir, 'facts']).stdout.split('\n').filter((l) => l.startsWith('[')).map((l) => JSON.parse(l));
  return {
    tools: facts.filter((f) => f[0] === 'object' && f[2] === 'tool').map((f) => f[1]).sort(),
    effects: new Map(facts.filter((f) => f[0] === 'field' && f[2] === 'Effect').map((f) => [f[1], f[3]])),
  };
}

/** A copy of one example outside the repository, so that no binding of the repository reaches it. @param {string} name */
function copyOf(name) {
  const dir = join(work, name.replace('/', '-') + '-' + Math.random().toString(36).slice(2));
  cpSync(join(EXAMPLES, name), dir, { recursive: true });
  return dir;
}

/**
 * Agree a copy as a person does: `change`, then the `keep` call that its print gives after `Yes:`. Returns both
 * prints.
 * @param {string} dir
 */
function agree(dir) {
  const shown = base(['-C', dir, 'change']);
  assert.equal(shown.status, 0, `change: ${shown.stdout}${shown.stderr}`);
  const call = /(?:Yes|Oui): base (keep v3:[0-9a-f]+[^;\n]*)/.exec(shown.stdout);
  assert.ok(call, `the print of change gives no keep call after "Yes:": ${shown.stdout}`);
  const kept = base(['-C', dir, ...call[1].trim().split(' ')]);
  return { shown, kept, call: call[1].trim() };
}

await test('there are five folders at least, the French example among them', () => {
  assert.ok(FOLDERS.length >= 5, `examples/ holds ${FOLDERS.join(', ')}`);
  assert.ok(FOLDERS.includes(FRENCH), `examples/${FRENCH} is missing`);
});

await test('check on each example exits 0 and its state is valid', () => {
  for (const name of FOLDERS) {
    const r = json(['-C', join(EXAMPLES, name), 'check']);
    assert.equal(r.exit, 0, `${name}: check exits ${r.exit}: ${JSON.stringify(r.result?.findings ?? r)}`);
    assert.equal(r.state?.[0], 'valid', `${name}: the state is ${JSON.stringify(r.state)}`);
  }
});

await test('no CLAUDE.md and no .temp/ anywhere under examples/', () => {
  const found = walk(EXAMPLES).filter((p) => /(^|\/)CLAUDE\.md$/.test(p) || /(^|\/)\.temp\/$/.test(p));
  assert.deepEqual(found, [], `under examples/: ${found.join(', ')}`);
});

await test('every tool has its Effect: line, and base allow prints no effect: unknown', () => {
  let count = 0;
  for (const name of FOLDERS) {
    const dir = join(EXAMPLES, name);
    const { tools, effects } = toolsOf(dir);
    for (const tool of tools) {
      count++;
      assert.ok(effects.has(tool), `${name}: ${tool} has no Effect: line`);
      const shown = base(['-C', dir, 'allow', tool]);
      assert.doesNotMatch(shown.stdout, /effect: unknown/, `${name}: base allow ${tool} prints effect: unknown`);
    }
  }
  assert.ok(count >= 5, `the examples declare ${count} tools`);
});

await test('a copy agreed by change, then the keep call its print gives, exits 0 with examples.md in the agreed set', () => {
  for (const name of FOLDERS) {
    const dir = copyOf(name);
    const { shown, kept, call } = agree(dir);
    assert.equal(kept.status, 0, `${name}: base ${call} exits ${kept.status}: ${kept.stdout}${kept.stderr}`);
    assert.match(kept.stdout, /^kept$/m, `${name}: keep does not say kept: ${kept.stdout}`);
    if (!existsSync(join(dir, 'examples.md'))) continue;
    assert.match(shown.stdout, /^ {2}examples\.md$/m, `${name}: the print of change does not list examples.md among the files agreed`);
    const manifest = readFileSync(join(dir, '.base', 'kept'), 'utf8');
    assert.ok(manifest.includes('"path":"examples.md"'), `${name}: the agreed set does not hold examples.md: ${manifest}`);
  }
});

// `test` runs the examples of a tool of level none or read, and never one of a higher level (CONCEPTION 4.4, What
// `test` answers): such an example is `not executed` with `not run: level <level>`, and the call still exits 0.
await test('on an agreed copy whose tools are allowed, base test passes every tool example it may run, and says why it runs no other', () => {
  let ran = 0;
  for (const name of FOLDERS) {
    const dir = copyOf(name);
    const { kept } = agree(dir);
    assert.equal(kept.status, 0, `${name}: keep: ${kept.stdout}`);
    const allowances = join(mkdtempSync(join(work, 'allow-')), 'allowances.jsonl');
    for (const tool of toolsOf(dir).tools) {
      const digest = json(['-C', dir, 'allow', tool, '--allowances', allowances]).result.digest;
      const written = base(['-C', dir, 'allow', tool, '--expect', digest, '--allowances', allowances]);
      assert.equal(written.status, 0, `${name}: base allow ${tool} --expect: ${written.stdout}${written.stderr}`);
    }
    const r = json(['-C', dir, 'test', '--allowances', allowances]);
    assert.equal(r.exit, 0, `${name}: test exits ${r.exit}: ${JSON.stringify(r.result)}`);
    assert.equal(r.result.failed, 0, `${name}: ${JSON.stringify(r.result.tools)}`);
    assert.ok(r.result.tool_examples > 0, `${name}: no tool example`);
    for (const { example, verdict, output } of r.result.tools) {
      if (verdict === 'not executed') assert.match(output, /^not run: level (local|external|attest)$/, `${name}: ${example} is not executed: ${output}`);
      else assert.equal(verdict, 'passed', `${name}: ${example} ${verdict}: ${output}`);
    }
    ran += r.result.passed;
  }
  assert.ok(ran >= 9, `the examples pass ${ran} tool examples`);
});

await test('the French example: no English reserved word, the French kernel, no finding and no remark', () => {
  const dir = join(EXAMPLES, FRENCH);
  const english = [/^## Rules\b/m, /^## Ways of working\b/m, /^Use when:/m, /^## Tool:/m, /^Effect:/m, /^Input:/m, /^Decides:/m, /^Follows:/m, /Views:/];
  for (const rel of walk(dir).filter((p) => !p.endsWith('/'))) {
    const text = readFileSync(join(dir, rel), 'utf8');
    for (const word of english) assert.doesNotMatch(text, word, `${FRENCH}/${rel} holds an English reserved word ${word}`);
  }
  const face = readFileSync(join(dir, 'AGENTS.md'), 'utf8').replace(/\r\n/g, '\n');
  const [title, head, blank] = face.split('\n');
  assert.match(title, /^# \S/, 'the face opens with its title');
  assert.match(head, /^BASE: 2\.0\.( Vues: pages-3\.)?$/, `the head line is ${head}`);
  assert.equal(blank, '', 'one empty line after the head line');
  const kernel = readFileSync(join(REPO_ROOT, 'data', head.includes('Vues:') ? 'kernel.pages.fr.md' : 'kernel.fr.md'), 'utf8');
  assert.ok(face.split('\n').slice(3).join('\n').startsWith(kernel), 'the head text is not the French kernel of data/ byte for byte');
  const r = json(['-C', dir, 'check']);
  assert.deepEqual(r.result.findings, [], 'the French example has findings');
  assert.deepEqual(r.result.remarks ?? [], [], 'the French example has remarks');
});

await test('the two READMEs of examples/ name each folder and no withdrawn operation or option', () => {
  const withdrawnOps = new Set(['apply', 'impact', 'packages', 'data']);
  for (const readme of ['README.md', 'README.fr.md']) {
    const text = readFileSync(join(EXAMPLES, readme), 'utf8');
    for (const name of FOLDERS) assert.ok(text.includes(`(${name}/)`), `${readme} does not link ${name}/`);
    for (const span of text.match(/`[^`\n]+`/g) ?? []) {
      assert.doesNotMatch(span, /--(rank|all|effect|allow-effect)\b/, `${readme}: ${span} names a withdrawn option`);
      for (const call of span.matchAll(/\bbase(?:\.mjs)?((?: [^ `|]+)*)/g)) {
        const words = call[1].trim().split(' ').filter(Boolean);
        let i = 0;
        while (i < words.length && words[i].startsWith('-')) i += ['-C', '--lang', '--state'].includes(words[i]) ? 2 : 1;
        assert.ok(!withdrawnOps.has(words[i]), `${readme}: ${span} calls the withdrawn operation ${words[i]}`);
      }
    }
  }
});

finish();
