#!/usr/bin/env node
// Adversarial and invariant probes of the program, each named by its id (P01, P02, ...): the refusals and their
// French table, the effect lattice and its grants, the raw output of a tool, a refused change that writes nothing,
// replay, CRLF, symbolic links and path escapes, convert, set and row, the state sources (disk, rev:, facts:), the
// rule guarantee of `at --pack`, a property test of the line diff, the protocol revisions and the guards of the HTTP
// server, the run store and the contrib modules, concurrent keep, a scale probe, and exact decimal and unit ranges.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { allowancesFile } from '../src/core/allowances.mjs';
import { diffFileLines } from '../src/core/diff.mjs';
import { effectAnnotations, effectOfValue, grantCoversEffect, parseGrant } from '../src/core/effect.mjs';
import {
  BASE_BIN, REPO_ROOT, agreeFirst, allowTool, caseArgs, createSuite, endProcess, git, runBase, runNode, startHttpServer, track, useHermeticGit,
} from './lib/harness.mjs';
import { witnessForm } from '../src/core/witness.mjs';
import { WITNESS_DIGITS } from '../src/core/witness.mjs';

const CONTRIB = join(REPO_ROOT, 'contrib');

useHermeticGit();
// `--only P01,P12` plays those probes alone; `--list` prints each probe with its axes (test/checks/axes.json).
const { only, list } = caseArgs(process.argv.slice(2), 'test/probes.mjs');
const { test: probe, finish } = createSuite({
  summary: 'PROBES SUMMARY',
  source: new URL(import.meta.url),
  declares: /^await probe\('(P\d+):/gm,
  idOf: (name) => name.slice(0, name.indexOf(':')),
  select: only,
  list,
});

function runJson(args, opts = {}, run = runBase) {
  const r = run(['--json', ...args], opts);
  let json = null;
  try {
    json = JSON.parse(r.stdout);
  } catch {
    throw new Error(`Expected JSON stdout (exit ${r.status}), got stdout=${r.stdout.slice(0, 300)} stderr=${r.stderr.slice(0, 300)}`);
  }
  return { ...r, json };
}

// The bench outside the program (program §2.15, The bench): `test` with plays, trials, scenarios, a Run Store and
// the strict gate of finding.
/** @param {string[]} args @param {Parameters<typeof runNode>[2]} [opts] */
const runBench = (args, opts = {}) => runNode(join(REPO_ROOT, 'scripts', 'bench.mjs'), args, opts);
/** One call of the bench, read as JSON. @param {string[]} args @param {Parameters<typeof runNode>[2]} [opts] */
const benchJson = (args, opts = {}) => runJson(args, opts, runBench);

function refCode(json) {
  if (!json.refusal) return null;
  return Array.isArray(json.refusal) ? json.refusal[0] : json.refusal.code;
}

function changeKeepJson(dir, changeJson, extra = []) {
  const p = runJson(['-C', dir, 'change', '--edits', '-', ...extra], { input: changeJson });
  assert.equal(p.status, 0, `preview failed: ${p.stdout}`);
  const w = p.json.result.witness;
  assert.ok(witnessForm('v3').test(String(w)), `missing v3 witness: ${JSON.stringify(p.json)}`);
  const c = runJson(['-C', dir, 'keep', w, '--edits', '-', ...extra], { input: changeJson });
  assert.equal(c.status, 0, `keep failed: ${c.stdout}`);
  return { preview: p.json, commit: c.json, witness: w };
}

function makeTempDir(prefix = 'base-probe-') {
  return mkdtempSync(join(tmpdir(), prefix));
}

function initMinimalBase(dir, title = 'Probe Co') {
  changeKeepJson(dir, JSON.stringify(['start', title]) + '\n');
  const agents = [
    `# ${title}`,
    'BASE: 2.0. Views: pages-3.',
    'Meta: owner: ops',
    '',
    '## Rules',
    '',
    '### Always greet politely',
    '',
    'Always start with a calm, polite greeting.',
    '',
    '## Ways of working',
    '',
    '### greeting-phrases',
    'Use when: (followed only)',
    'Meta: tier: core',
    '',
    'Hello and welcome to Probe Co.',
    '',
    '### handle-request',
    'Use when: a visitor asks for a quote or help.',
    'Follows: greeting-phrases',
    'Meta: domain: desk',
    '',
    '1. Follow [greeting-phrases](AGENTS.md#greeting-phrases).',
    '2. Check [fee-schedule](fees.md#fee-schedule).',
    '',
  ].join('\n');

  const feesMd = [
    '# Fees',
    '',
    '## fee-schedule',
    'Table: nights',
    'Ranges: nights',
    'Decides: fee',
    '',
    '| nights | fee |',
    '| --- | --- |',
    '| ..3 | 10 |',
    '| 4.. | 25 |',
    '',
  ].join('\n');

  const tx = [
    JSON.stringify(['write', 'file', 'AGENTS.md', agents]),
    JSON.stringify(['write', 'file', 'fees.md', feesMd]),
  ].join('\n') + '\n';
  changeKeepJson(dir, tx);
  const chk = runJson(['-C', dir, 'check']);
  assert.deepEqual(chk.json.state, ['valid'], `initMinimalBase is not valid: ${JSON.stringify(chk.json.findings)}`);
}

// ============================================================================
// Refusals, and the French table of messages.
// ============================================================================

/** The cells of the line that answers a row, the text `at` gives for it (Part 1, I.5.3). @param {any} env */
const rowCells = (env) => env.result.texts[0].text.split('|').slice(1, -1).map((c) => c.trim());

await probe('P01: R01 for an unknown word with its hint, a missing argument, options that cannot stand together', { holds: ['B2.K10', 'B2.K22'], axes: { mechanism: ['exact-lookup'], surface: ['cli'] } }, async () => {
  const typo = runJson(['chekc']);
  assert.notEqual(typo.status, 0);
  assert.equal(refCode(typo.json), 'R01');
  assert.equal(typo.json.refusal.argument, 'chekc');
  assert.ok(String(typo.json.result?.hint || '').includes('check'), `expected check hint in result.hint: ${JSON.stringify(typo.json)}`);

  const missingArg = runJson(['at']);
  assert.equal(refCode(missingArg.json), 'R01');

  const runsWithoutHttp = runJson(['serve', '--runs', '/tmp/x']);
  assert.equal(refCode(runsWithoutHttp.json), 'R01');
});

await probe('P02: R04 unreadable/missing folder & bad facts source', { axes: { mechanism: ['recursive-parts', 'sound-incremental-verification'], surface: ['cli'] } }, async () => {
  const missing = runJson(['-C', '/nonexistent-base-probe-path-987654321', 'check']);
  assert.equal(missing.status, 3);
  assert.deepEqual([missing.json.refusal.code, missing.json.refusal.cause], ['R04', 'not read']);

  const tmp = makeTempDir();
  try {
    const f = join(tmp, 'not-a-dir.txt');
    writeFileSync(f, 'hello\n');
    const r = runJson(['-C', f, 'check']);
    assert.equal(r.status, 3);
    assert.deepEqual([r.json.refusal.code, r.json.refusal.cause], ['R04', 'not read']);

    const badFacts = join(tmp, 'bad.facts');
    writeFileSync(badFacts, 'not valid facts json\n');
    const r2 = runJson(['--state', `facts:${badFacts}`, 'check']);
    assert.equal(r2.status, 3);
    assert.deepEqual([r2.json.refusal.code, r2.json.refusal.cause], ['R04', 'not read']);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

await probe('P03: R03 set aside for an address inside an out unit of a partial state, R02 names nothing for an address with a slip', { holds: ['B2.V01', 'B2.V02'], axes: { mechanism: ['recursive-parts', 'exact-lookup'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir();
  try {
    // An item with no text is out (E240): the state is partial. `find` answers from everything not out and counts what
    // it set aside; `at` on the out item is the non-answer R03 `set aside`, exit 3, with the code and the place
    // (CONCEPTION 3.1.9; R03 `invalid` belongs to `change` alone).
    writeFileSync(join(tmp, 'AGENTS.md'), '# Broken\nBASE: 2.0.\n\n## Ways of working\n\n### broken\n');
    const found = runJson(['-C', tmp, 'find', 'broken']);
    assert.equal(found.status, 0, `find on a partial state answers: ${found.stdout}`);
    assert.equal(found.json.state[0], 'partial');
    assert.equal(found.json.refusal, null);
    // The head line `set-aside` names the number of units out and the places of the first three (Part 1, I.5.1).
    const aside = found.json.head.find((h) => h.id === 'set-aside');
    assert.deepEqual(aside?.arguments, ['1', 'AGENTS.md:6'], `find names what it set aside: ${JSON.stringify(found.json.head)}`);
    const rOut = runJson(['-C', tmp, 'at', 'broken']);
    assert.equal(rOut.status, 3);
    assert.deepEqual([rOut.json.refusal.code, rOut.json.refusal.cause], ['R03', 'set aside']);
    assert.match(String(rOut.json.refusal.argument), /^E240 AGENTS\.md:6/, `the argument is the code and the place: ${JSON.stringify(rOut.json.refusal)}`);

    const tmp2 = makeTempDir();
    try {
      initMinimalBase(tmp2);
      const rNotFound = runJson(['-C', tmp2, 'at', 'handle-requst']);
      assert.notEqual(rNotFound.status, 0);
      assert.deepEqual([rNotFound.json.refusal.code, rNotFound.json.refusal.cause], ['R02', 'names nothing']);
    } finally {
      rmSync(tmp2, { recursive: true, force: true });
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

await probe('P04: R05 changed since shown, not found and ambiguous for change and keep, and a French table of messages', { holds: ['B1.M01', 'B1.M25', 'B1.M31', 'B2.V33'], axes: { mechanism: ['preview-then-write-edits', 'idempotent-witness-2pc-writes'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir();
  try {
    initMinimalBase(tmp);

    // A witness of another state is refused: R05 `changed since shown`.
    const stale = runJson(['-C', tmp, 'keep', `v3:${'0'.repeat(WITNESS_DIGITS)}`, '--edits', '-'], {
      input: JSON.stringify(['set', 'handle-request', 'meta.domain', 'billing']) + '\n',
    });
    assert.equal(stale.status, 2);
    assert.deepEqual([stale.json.refusal.code, stale.json.refusal.cause], ['R05', 'changed since shown']);

    // A replace whose text is not in the file is refused.
    const noMatch = runJson(['-C', tmp, 'change', '--edits', '-'], {
      input: JSON.stringify(['replace', 'AGENTS.md', 'THIS_TEXT_DOES_NOT_EXIST', 'new']) + '\n',
    });
    assert.equal(noMatch.status, 2);
    assert.deepEqual([noMatch.json.refusal.code, noMatch.json.refusal.cause], ['R05', 'not found']);

    // A replace whose text stands twice in the file is refused.
    const ambig = runJson(['-C', tmp, 'change', '--edits', '-'], {
      input: JSON.stringify(['replace', 'AGENTS.md', '.md#', 'OTHER']) + '\n',
    });
    assert.equal(ambig.status, 2);
    assert.deepEqual([ambig.json.refusal.code, ambig.json.refusal.cause], ['R05', 'ambiguous']);

    // A language with no table of messages is R07 `no messages` (French ships with the program, German does not); with a
    // table, the refusal is said in that language.
    const frMissing = runJson(['-C', tmp, '--lang', 'es', 'check']);
    assert.notEqual(frMissing.status, 0);
    assert.equal(refCode(frMissing.json), 'R07', `Expected R07 no messages without overlay: ${JSON.stringify(frMissing.json)}`);

    const cfgDir = makeTempDir('base-lang-');
    try {
      const frTsv = join(cfgDir, 'messages.fr.tsv');
      // A table of messages holds codes of the English tables (program 7.4); with no `# source` line it is stale, and used.
      writeFileSync(frTsv, 'R01 unknown word\tMot inconnu dans la commande.\n');
      const cfgPath = join(cfgDir, 'base.json');
      writeFileSync(cfgPath, JSON.stringify({ lang: 'fr', messages: { fr: frTsv } }));
      const frChk = runBase(['-C', tmp, '--config', cfgPath, 'check']);
      assert.equal(frChk.status, 0, frChk.stderr);
      const frRef = runBase(['-C', tmp, '--config', cfgPath, 'chekc']);
      assert.notEqual(frRef.status, 0);
      assert.equal(frRef.stderr, 'refused: R01 unknown word: Mot inconnu dans la commande. chekc\n');
      assert.equal(frRef.stdout, 'hint: Did you mean: check? [en]\n', 'a code the table lacks is printed in English, marked [en] after the whole sentence (7.4)');
      // A table that holds a code of no English table is refused whole, with its path and line: never skipped in silence.
      writeFileSync(frTsv, 'R01.unknown_word\tMot inconnu.\n');
      const frBad = runBase(['-C', tmp, '--config', cfgPath, 'check']);
      assert.equal(frBad.status, 2);
      assert.ok(frBad.stderr.includes(`R07 no messages`) && frBad.stderr.endsWith(` fr ${frTsv}:1\n`), frBad.stderr);
    } finally {
      rmSync(cfgDir, { recursive: true, force: true });
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

await probe('P05: R07 strict external config validation (studio_views, studio_extensions, inside-root config)', { holds: ['B2.K10', 'B2.K22'], axes: { mechanism: ['declarative-views-sandboxed-extensions'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir();
  const cfgDir = makeTempDir('base-cfg-');
  try {
    initMinimalBase(tmp);

    const c1 = join(cfgDir, 'bad1.json');
    writeFileSync(c1, JSON.stringify({ unknown_key: true }));
    assert.equal(refCode(runJson(['-C', tmp, '--config', c1, 'check']).json), 'R07');

    const c2 = join(cfgDir, 'bad2.json');
    writeFileSync(c2, JSON.stringify({
      studio_views: [{ id: 'v1', label: 'V1', where: { kind: ['way of working'] }, columns: ['address'], group_by: ['part'] }],
    }));
    assert.equal(refCode(runJson(['-C', tmp, '--config', c2, 'check']).json), 'R07');

    const c3 = join(cfgDir, 'bad3.json');
    writeFileSync(c3, JSON.stringify({
      studio_extensions: [{ id: 'e1', label: 'E1', slot: 'bogus-slot', file: '/tmp/x.html' }],
    }));
    assert.equal(refCode(runJson(['-C', tmp, '--config', c3, 'check']).json), 'R07');

    const inside = join(tmp, 'base.config.json');
    writeFileSync(inside, JSON.stringify({ lang: 'en' }));
    assert.equal(refCode(runJson(['-C', tmp, '--config', inside, 'check']).json), 'R07');
    rmSync(inside);

    const cOk = join(cfgDir, 'ok.json');
    // `lang` other than `en` with no table under `messages` is R07 `no messages` (program 3.5), so this one names its table.
    const okTsv = join(cfgDir, 'messages.fr.tsv');
    writeFileSync(okTsv, 'R01 unknown word\tMot inconnu.\n');
    const cLang = join(cfgDir, 'lang-only.json');
    writeFileSync(cLang, JSON.stringify({ lang: 'es' }));
    const langOnly = runJson(['-C', tmp, '--config', cLang, 'check']).json;
    assert.deepEqual([langOnly.refusal.code, langOnly.refusal.cause], ['R07', 'no messages']);
    assert.equal(langOnly.refusal.argument, 'es');
    writeFileSync(cOk, JSON.stringify({
      lang: 'fr',
      messages: { fr: okTsv },
      studio_views: [{
        id: 'desk-ways',
        label: 'Desk ways',
        where: { kind: ['way of working'], meta: { domain: 'desk' } },
        columns: ['address', 'part', 'meta.domain'],
        group_by: ['part'],
      }],
    }));
    const okRes = runJson(['-C', tmp, '--config', cOk, 'check']);
    assert.equal(okRes.status, 0, okRes.stdout);
    assert.deepEqual(okRes.json.state, ['valid']);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(cfgDir, { recursive: true, force: true });
  }
});

// ============================================================================
// The effect lattice, grants, and running a tool.
// ============================================================================

await probe('P06: effect levels, annotations and the grant grammar of allow (effectOfValue, effectAnnotations, parseGrant, grantCoversEffect)', { axes: { mechanism: ['structured-capability-effects'], surface: ['cli'] } }, async () => {
  const lattice = [
    [null,                                          { read_only: false, idempotent: false, destructive: true,  open_world: true }],
    ['(none)',                                      { read_only: true,  idempotent: true,  destructive: false, open_world: false }],
    ['mail.read (read): reads inbox',               { read_only: true,  idempotent: true,  destructive: false, open_world: true }],
    ['fs.draft (local): edits local file',          { read_only: false, idempotent: false, destructive: true,  open_world: false }],
    ['fs.draft (local, idempotent): overwrites',    { read_only: false, idempotent: true,  destructive: true,  open_world: false }],
    ['fs.draft (local, reversible): drafts file',   { read_only: false, idempotent: false, destructive: false, open_world: false }],
    ['fs.draft (local, idempotent, reversible): d', { read_only: false, idempotent: true,  destructive: false, open_world: false }],
    ['mail.send: sends email',                      { read_only: false, idempotent: false, destructive: true,  open_world: true }],
    ['mail.send (idempotent): upsert',              { read_only: false, idempotent: true,  destructive: true,  open_world: true }],
    ['mail.send (reversible): draft',               { read_only: false, idempotent: false, destructive: false, open_world: true }],
    ['mail.send (idempotent, reversible): d',       { read_only: false, idempotent: true,  destructive: false, open_world: true }],
    ['legal.sign (attest): signs contract',         { read_only: false, idempotent: false, destructive: true,  open_world: true }],
  ];
  for (const [effStr, want] of lattice) {
    assert.deepEqual(effectAnnotations(effStr), want, `Lattice annotation mismatch for ${effStr}`);
  }
  assert.equal(effectOfValue(null).level, 'unknown', 'a tool with no Effect: line is not of level unknown');

  assert.equal(parseGrant('mail').level, 'read', 'a grant with no parenthetical is not read');
  for (const bad of ['', '*', '* (local)', '* (external)', 'mail (attest)', 'mail (unknown)', 'mail.*', 'mail ()', 'mail (idempotent)', 'mail (bogus)', 'mail (write)', 'Mail']) {
    let threw = false;
    try { parseGrant(bad); } catch (e) { threw = e.code === 'R06' && e.refusalCause === 'invalid grant'; }
    assert.equal(threw, true, `Expected R06 invalid grant for: "${bad}"`);
  }
  const covers = (g, e) => grantCoversEffect(parseGrant(g), effectOfValue(e));
  assert.equal(covers('* (read)', 'mail.read (read): reads'), true);
  assert.equal(covers('* (read)', 'mail.send: sends'), false);
  assert.equal(covers('* (none)', 'mail.read (read): reads'), false);
  assert.equal(covers('mail', 'mail.read (read): reads'), true);
  assert.equal(covers('fs (local)', 'fs.draft (local): edits'), true);
  assert.equal(covers('fs (local)', 'mail.send: sends'), false);
  assert.equal(covers('mail (external)', 'mail.send (idempotent): sends'), true);
  assert.equal(covers('mail.send (external)', 'mail.sendx: sends'), false, 'a prefix matches by whole segments');
  assert.equal(covers('mail (external)', 'mail.sign (attest): signs'), false, 'attest is in no grant');
  assert.equal(covers('* (read)', null), false, 'unknown is in no grant');
});

await probe('P07: run returns the raw output of a tool, a script that fails exits 1 with its code, attest is refused', { holds: ['B2.V24'], axes: { mechanism: ['executable-script-tools', 'structured-capability-effects'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir();
  try {
    initMinimalBase(tmp);
    const skillDir = join(tmp, 'ops', 'tools');
    mkdirSync(skillDir, { recursive: true });
    // The scripts go in by the same change as the skill: a file written by hand after the first agreement is not agreed code.
    const scripts = [['raw.mjs', `process.stdout.write("  hello\\nworld  \\n");\n`], ['fail.mjs', `process.stderr.write("boom\\n"); process.exit(7);\n`], ['attest.mjs', `process.stdout.write("signed\\n");\n`]];

    const skillMd = [
      '---',
      'name: tools',
      'description: Tool probe skill.',
      '---',
      '# Tools',
      '',
      '## Tool: raw-echo',
      'Script: raw.mjs',
      'Effect: mail.send: sends an email',
      'Input: msg, text',
      '',
      '| msg | gives |',
      '| --- | --- |',
      '| hi | hello world |',
      '',
      '## Tool: pure-echo',
      'Script: raw.mjs',
      'Effect: (none)',
      'Input: msg, text',
      '',
      '| msg | gives |',
      '| --- | --- |',
      '| hi | hello world |',
      '',
      '## Tool: always-fail',
      'Script: fail.mjs',
      'Effect: ops.read (none): computes from its input',
      'Input: msg, text',
      '',
      '## Tool: sign-doc',
      'Script: attest.mjs',
      'Effect: legal.sign (attest): signs binding contract',
      'Input: msg, text',
      '',
    ].join('\n');
    changeKeepJson(tmp, [
      JSON.stringify(['write', 'file', 'ops/AGENTS.md', '# Ops\n']),
      JSON.stringify(['write', 'file', 'ops/tools/SKILL.md', skillMd]),
      ...scripts.map(([name, text]) => JSON.stringify(['write', 'file', `ops/tools/${name}`, text])),
    ].join('\n') + '\n');

    // No tool runs without an agreed state: the folder gets its first agreement here.
    await agreeFirst(tmp);
    // `base run` returns the output unchanged: its leading and trailing spaces, and an inner line feed. An external
    // tool that is not idempotent runs on the command line by the witness of its print.
    const shown = runJson(['-C', tmp, 'run', 'ops/tools#tool-raw-echo', 'hi']);
    assert.deepEqual([shown.json.refusal.code, shown.json.refusal.cause], ['R06', 'call not shown'], shown.stdout);
    const rawRes = runJson(['-C', tmp, 'run', 'ops/tools#tool-raw-echo', 'hi', '--expect', shown.json.result.witness]);
    assert.equal(rawRes.status, 0, rawRes.stdout);
    assert.equal(rawRes.json.result.output, '  hello\nworld  \n', 'run returns the output of the script unchanged');

    // `base test` never runs a tool above read (verdict `not run: level external`), and runs a tool of level none
    // that an allowance lists, whose output it reads in the cell form ("  hello\nworld  \n" is "hello world").
    const testEff = runJson(['-C', tmp, 'test', 'ops/tools#tool-raw-echo']);
    assert.equal(testEff.status, 0, testEff.stdout);
    assert.deepEqual(testEff.json.result.tools, [{ example: 'ops/tools#tool-raw-echo[hi]', verdict: 'not executed', output: 'not run: level external' }],
      `Expected effectful tool to be skipped in test: ${JSON.stringify(testEff.json.result)}`);
    const allowances = allowTool(tmp, 'ops/tools#tool-pure-echo');
    const testPure = runJson(['-C', tmp, 'test', 'ops/tools#tool-pure-echo', '--allowances', allowances]);
    assert.equal(testPure.status, 0, testPure.stdout);
    assert.equal(testPure.json.result.passed, 1, JSON.stringify(testPure.json.result));
    assert.equal(testPure.json.result.failed, 0, JSON.stringify(testPure.json.result));

    // A script that exits non-zero: exit 1, no refusal, executed "yes" and the code of the script.
    allowTool(tmp, 'ops/tools#tool-always-fail', allowances);
    const failRes = runJson(['-C', tmp, 'run', 'ops/tools#tool-always-fail', 'x', '--allowances', allowances]);
    assert.equal(failRes.status, 1, `got ${JSON.stringify(failRes.json)}`);
    assert.equal(failRes.json.refusal, null);
    assert.equal(failRes.json.result.executed, 'yes');
    assert.equal(failRes.json.result.code, 7);

    // No line ever lists a tool of level attest, and with no terminal it is refused: R06 attest needs a person.
    const attestAllow = runJson(['-C', tmp, 'allow', 'ops/tools#tool-sign-doc', '--allowances', allowances]);
    assert.deepEqual([attestAllow.json.refusal.code, attestAllow.json.refusal.cause], ['R06', 'attest needs a person'], attestAllow.stdout);
    const attestRun = runJson(['-C', tmp, 'run', 'ops/tools#tool-sign-doc', 'x', '--allowances', allowances], { input: 'anything\n', noTerminal: true });
    assert.equal(refCode(attestRun.json), 'R06', attestRun.stdout);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ============================================================================
// Atomicity, replay, symbolic links, CRLF, several edits in one change.
// ============================================================================

await probe('P08: a change refused at its second edit writes nothing, a replay is unchanged, CRLF is kept', { holds: ['B1.M01', 'B1.M03', 'B1.M08', 'B1.M28', 'B1.M31', 'B2.V33'], axes: { mechanism: ['preview-then-write-edits', 'idempotent-witness-2pc-writes'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir();
  try {
    initMinimalBase(tmp);
    const beforeAgents = readFileSync(join(tmp, 'AGENTS.md'), 'utf8');

    // A change whose first edit is possible and whose second is not: refused whole, the disk unchanged.
    const badTx = [
      JSON.stringify(['set', 'handle-request', 'meta.domain', 'mutated']),
      JSON.stringify(['replace', 'fees.md', 'NONEXISTENT_NEEDLE', 'x']),
    ].join('\n') + '\n';
    const failTx = runJson(['-C', tmp, 'change', '--edits', '-'], { input: badTx });
    assert.deepEqual([failTx.json.refusal.code, failTx.json.refusal.cause], ['R05', 'not found']);
    assert.equal(failTx.json.refusal.argument.split(' ')[0], '2', 'the refusal names the second edit');
    assert.equal(readFileSync(join(tmp, 'AGENTS.md'), 'utf8'), beforeAgents, 'Disk modified after refused transaction!');

    // A replay: the same change kept again with the same witness answers the outcome `unchanged`.
    const goodTx = JSON.stringify(['set', 'handle-request', 'meta.domain', 'support']) + '\n';
    const { commit, witness } = changeKeepJson(tmp, goodTx);
    assert.equal(commit.result.outcome, 'kept', JSON.stringify(commit.result));
    const replay = runJson(['-C', tmp, 'keep', witness, '--edits', '-'], { input: goodTx });
    assert.equal(replay.status, 0, replay.stdout);
    assert.equal(replay.json.result.outcome, 'unchanged', `Expected idempotent replay "unchanged", got: ${JSON.stringify(replay.json.result)}`);

    // An edit of an information file keeps its CRLF line ends.
    const crlfPath = join(tmp, 'notes.md');
    const crlfText = '# Notes\r\n\r\n## crlf-note\r\n\r\nLine one.\r\nLine two.\r\n';
    writeFileSync(crlfPath, crlfText);
    changeKeepJson(tmp, JSON.stringify(['replace', 'notes.md', 'Line one.', 'Line ONE!']) + '\n');
    const afterCrlf = readFileSync(crlfPath, 'utf8');
    assert.ok(afterCrlf.includes('Line ONE!\r\n'), 'CRLF line ending was destroyed by replace!');
    assert.ok(!afterCrlf.replace(/\r\n/g, '').includes('\n'), 'Mixed LF introduced into CRLF file!');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

await probe('P09: Symlink inside root is reported as error & never followed + path escape refused', { holds: ['B1.M26'], axes: { mechanism: ['recursive-parts'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir();
  const outside = makeTempDir('base-outside-');
  try {
    initMinimalBase(tmp);
    writeFileSync(join(outside, 'secret.md'), '# Secret\nTOP_SECRET_DATA\n');
    symlinkSync(join(outside, 'secret.md'), join(tmp, 'leak.md'));

    const chk = runJson(['-C', tmp, 'check']);
    // E101 puts the entry out: the state is partial (format 3.2).
    assert.equal(chk.json.state[0], 'partial', 'Symlink inside BASE root MUST be an error: the state is partial');
    assert.ok(
      chk.json.result.findings.some((f) => f.place === 'leak.md' && f.code === 'E101'),
      `Expected E101 finding on leak.md, got: ${JSON.stringify(chk.json.result.findings)}`
    );
    const factsRes = runBase(['-C', tmp, 'facts']);
    assert.ok(!factsRes.stdout.includes('TOP_SECRET_DATA'), 'Symlink target content leaked!');

    // A write to a path that climbs out of the root is refused.
    rmSync(join(tmp, 'leak.md'));
    const esc = runJson(['-C', tmp, 'change', '--edits', '-'], {
      input: JSON.stringify(['write', 'file', '../escaped.md', '# Evil\n']) + '\n',
    });
    assert.notEqual(esc.status, 0);
    assert.ok(!existsSync(join(tmp, '..', 'escaped.md')));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

await probe('P10: Multi-edit convert (section <-> skill, rewriting relative links!) + set + row + at table[key] probe', { holds: ['B1.M06', 'B1.M07', 'B1.M11', 'B2.K23', 'B2.K35'], axes: { mechanism: ['preview-then-write-edits', 'ways-of-working', 'followed-ways-of-working', 'exhaustive-decision-tables'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir();
  try {
    initMinimalBase(tmp);
    // A heading converted to a skill folder: its relative links are rewritten to ../AGENTS.md and ../fees.md.
    changeKeepJson(tmp, JSON.stringify(['convert', 'handle-request', 'skill']) + '\n');
    assert.ok(existsSync(join(tmp, 'handle-request', 'SKILL.md')), 'convert skill did not create SKILL.md');
    const skText = readFileSync(join(tmp, 'handle-request', 'SKILL.md'), 'utf8');
    assert.ok(skText.includes('../AGENTS.md#greeting-phrases') && skText.includes('../fees.md#fee-schedule'),
      `Outgoing relative links not rewritten on convert->skill:\n${skText}`);
    assert.deepEqual(runJson(['-C', tmp, 'check']).json.state, ['valid'], 'Invalid state after convert skill');

    // One change of two edits: a row of a range table, and a meta line of the converted skill.
    const tx = [
      JSON.stringify(['row', 'fees.md#fee-schedule', '4..', '50']),
      JSON.stringify(['set', 'handle-request', 'meta.domain', 'concierge']),
    ].join('\n') + '\n';
    changeKeepJson(tmp, tx);
    assert.deepEqual(runJson(['-C', tmp, 'check']).json.state, ['valid']);

    // The row that answers 15, read with `at 'fees.md#fee-schedule[15]'`.
    const probeRow = runJson(['-C', tmp, 'at', 'fees.md#fee-schedule[15]']);
    assert.equal(probeRow.status, 0, probeRow.stdout);
    // The text of a row is the line that answers it (Part 1, I.5.3): its cell `fee` is 50.
    assert.deepEqual(rowCells(probeRow.json), ['4..', '50'], `Expected fee 50 for nights=15: ${JSON.stringify(probeRow.json.result)}`);

    // The skill folder converted back to a heading: its links are rewritten back to #greeting-phrases and
    // fees.md#fee-schedule.
    changeKeepJson(tmp, JSON.stringify(['convert', 'handle-request', 'heading']) + '\n');
    assert.ok(!existsSync(join(tmp, 'handle-request', 'SKILL.md')), 'convert heading did not remove SKILL.md');
    assert.deepEqual(runJson(['-C', tmp, 'check']).json.state, ['valid'], 'Invalid state after convert back to heading');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ============================================================================
// State sources (rev:, facts:), the budget of `at --pack`, the property test of the line diff.
// ============================================================================

await probe('P11: State sources (disk, rev:HEAD, facts:<file>) and change --from across edits', { holds: ['B2.K29', 'B2.P19', 'B2.P34'], axes: { mechanism: ['sound-incremental-verification', 'semantic-impact-due-dates'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir();
  // The facts file lives in a temporary folder of its own: inside the folder it would be one of its files.
  const factsDir = makeTempDir('base-probe-facts-');
  try {
    initMinimalBase(tmp);
    git(tmp, 'init', '-q', '-b', 'main');
    git(tmp, 'add', '.');
    git(tmp, 'commit', '-q', '-m', 'init');

    const fDir = runBase(['-C', tmp, 'facts']);
    assert.equal(fDir.status, 0);
    const factsFile = join(factsDir, 'snapshot.facts');
    writeFileSync(factsFile, fDir.stdout);

    // facts --state rev:HEAD matches dir byte-for-byte
    const fGit = runBase(['-C', tmp, '--state', 'rev:HEAD', 'facts']);
    assert.equal(fGit.status, 0, fGit.stderr);
    assert.equal(fGit.stdout, fDir.stdout, 'rev:HEAD facts differed from working dir facts!');

    // check --state facts:<file>
    const chkFacts = runJson(['--state', `facts:${factsFile}`, 'check']);
    assert.equal(chkFacts.status, 0, chkFacts.stdout);
    assert.deepEqual(chkFacts.json.state, ['valid']);

    // Keep an edit (in a Git work tree keep commits it) and compare the state of the first commit with the disk
    const first = git(tmp, 'rev-parse', 'HEAD').trim();
    changeKeepJson(tmp, JSON.stringify(['replace', 'AGENTS.md', 'Hello and welcome', 'Warm greetings']) + '\n');
    const imp = runJson(['-C', tmp, 'change', '--from', `rev:${first}`]);
    assert.equal(imp.status, 0, imp.stdout);
    assert.deepEqual(imp.json.result.things.changed.map((t) => [t.address, t.label]), [['greeting-phrases', 'way of working']], `Expected the text of greeting-phrases changed: ${JSON.stringify(imp.json.result.things)}`);
    assert.ok(imp.json.result.files.some((f) => f.path === 'AGENTS.md'), `Expected AGENTS.md among the files changed: ${JSON.stringify(imp.json.result.files)}`);
    assert.equal(imp.json.result.witness, null, 'change --from prints no witness: it compares, and keeps nothing');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(factsDir, { recursive: true, force: true });
  }
});

await probe('P12: at --brief --pack <budget_tokens> never drops a delivered rule, and the way of working its steps follow stays named', { holds: ['B1.R09', 'B2.K15', 'B2.K16', 'B2.K17', 'B2.S11', 'B2.S12'], axes: { mechanism: ['rule-safe-context-packing'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir();
  try {
    initMinimalBase(tmp);
    // The manual is a way of working followed only, which handle-request follows (`Follows:`; need:B2-K15).
    const bigBody = 'Large reference paragraph. '.repeat(250);
    const parts = [
      ['### greeting-phrases', `### giant-manual\nUse when: (followed only)\n\n${bigBody}\n\n### greeting-phrases`],
      ['Follows: greeting-phrases', 'Follows: greeting-phrases\nFollows: giant-manual'],
      ['2. Check [fee-schedule](fees.md#fee-schedule).', '2. Check [fee-schedule](fees.md#fee-schedule).\n3. Read [giant-manual](AGENTS.md#giant-manual).'],
    ];
    let agents = readFileSync(join(tmp, 'AGENTS.md'), 'utf8');
    for (const [from, to] of parts) {
      assert.ok(agents.includes(from), `the AGENTS.md of initMinimalBase holds ${JSON.stringify(from)}`);
      agents = agents.replace(from, to);
    }
    changeKeepJson(tmp, JSON.stringify(['write', 'file', 'AGENTS.md', agents]) + '\n');

    const whole = runJson(['-C', tmp, 'at', 'handle-request']);
    assert.equal(whole.status, 0, whole.stdout);
    assert.ok(whole.json.result.uses.some((u) => u.target === 'giant-manual'), `uses holds giant-manual: ${JSON.stringify(whole.json.result.uses)}`);

    // --pack with --body is refused: --body takes a part, and a way of working prints its texts without it.
    const badPack = runJson(['-C', tmp, 'at', 'handle-request', '--body', '--pack', '120']);
    assert.equal(refCode(badPack.json), 'R02');

    // The instructions are the way of working and its delivered rules: the manual it follows is not among them.
    const packed = runJson(['-C', tmp, 'at', 'handle-request', '--brief', '--pack', '120']);
    assert.equal(packed.status, 0, packed.stdout);
    const res = packed.json.result;
    const textDump = JSON.stringify(res);
    assert.ok(textDump.includes('always-greet-politely'), 'a delivered rule was dropped under a small --pack budget');
    assert.ok(textDump.includes('giant-manual'), `Expected giant-manual named in pack result under tight budget: ${textDump.slice(0, 600)}`);
    assert.ok(!res.texts.some((t) => t.address === 'giant-manual'), `the text of giant-manual is no instruction: ${JSON.stringify(res.texts.map((t) => t.address))}`);

    // With its texts, under a budget the manual does not fit: every delivered rule is printed whole, and the manual is
    // left out with its address, file, lines and tokens.
    const body = runJson(['-C', tmp, 'at', 'handle-request', '--pack', '400']);
    assert.equal(body.status, 0, body.stdout);
    const rule = body.json.result.texts.find((t) => t.address === '.#always-greet-politely');
    assert.ok(rule && rule.text.endsWith('Always start with a calm, polite greeting.'), `the delivered rule is printed whole: ${JSON.stringify(body.json.result.texts)}`);
    const left = body.json.result.omitted.find((o) => o.address === 'giant-manual');
    assert.ok(left && left.file === 'AGENTS.md' && Number.isInteger(left.tokens) && left.tokens > 400, `giant-manual is left out for the budget: ${JSON.stringify(body.json.result.omitted)}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

await probe('P13: Myers O(ND) minimal line diff property test (50 randomized edit pairs)', { holds: ['B1.M09', 'B1.M10'], axes: { mechanism: ['preview-then-write-edits'], surface: ['cli'] } }, async () => {
  let seed = 0x51a7f321;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const vocab = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta'];

  for (let trial = 0; trial < 50; trial++) {
    const lenA = Math.floor(rand() * 22);
    const lenB = Math.floor(rand() * 22);
    const A = Array.from({ length: lenA }, () => vocab[Math.floor(rand() * vocab.length)]);
    const B = Array.from({ length: lenB }, () => vocab[Math.floor(rand() * vocab.length)]);
    const before = A.length ? A.join('\n') + '\n' : '';
    const after = B.length ? B.join('\n') + '\n' : '';

    const entries = diffFileLines('test.md', before, after);
    const dp = Array.from({ length: lenA + 1 }, () => new Int32Array(lenB + 1));
    for (let i = lenA - 1; i >= 0; i--) {
      for (let j = lenB - 1; j >= 0; j--) {
        dp[i][j] = A[i] === B[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const minEditDist = lenA + lenB - 2 * dp[0][0];
    let adds = 0, dels = 0;
    for (const [, mark] of entries) {
      if (mark.startsWith('+')) adds++;
      else if (mark.startsWith('-')) dels++;
    }
    assert.equal(adds + dels, minEditDist, `Trial ${trial}: Myers diff not minimal (got ${adds + dels}, min ${minEditDist})`);
    assert.equal(lenA - dels + adds, lenB, `Trial ${trial}: line count mismatch`);
  }
});

// ============================================================================
// The revisions of the protocol and the guards of the HTTP server.
// ============================================================================

await probe('P14: MCP protocol negotiation (2025-06-18..2025-11-25) & HTTP security hardening', { holds: ['B2.P32', 'B2.P33'], axes: { mechanism: ['local-mcp-multi-root-server'], surface: ['mcp-stdio', 'mcp-http'] } }, async () => {
  const tmp = makeTempDir();
  let proc = null;
  try {
    initMinimalBase(tmp);
    const server = await startHttpServer((p) => ['-C', tmp, 'serve', '--http', String(p)]);
    proc = server.proc;
    const { port, token } = server;


    const req = (path, opts = {}) => new Promise((res, rej) => {
      const r = http.request({
        host: '127.0.0.1',
        port,
        path,
        method: opts.method || 'GET',
        headers: opts.headers || {},
      }, (resp) => {
        const chunks = [];
        resp.on('data', (c) => chunks.push(c));
        resp.on('end', () => res({ status: resp.statusCode, headers: resp.headers, body: Buffer.concat(chunks).toString('utf8') }));
      });
      r.on('error', rej);
      if (opts.body) r.write(opts.body);
      r.end();
    });

    // POST /mcp without the bearer token: 401.
    const noAuth = await req('/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } }),
    });
    assert.equal(noAuth.status, 401, `Expected 401 without Bearer, got ${noAuth.status}`);

    // Another token: 401.
    const badAuth = await req('/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer deadbeef' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } }),
    });
    assert.equal(badAuth.status, 401, `Expected 401 with bad Bearer, got ${badAuth.status}`);

    // A Host of another name, as DNS rebinding sends: 403.
    const badHost = await req('/mcp', {
      method: 'POST',
      headers: { Host: 'evil.attacker.com', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    });
    assert.equal(badHost.status, 403, `Expected 403 on evil Host, got ${badHost.status}`);

    // An Origin of another site: 403.
    const badOrigin = await req('/mcp', {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    });
    assert.equal(badOrigin.status, 403, `Expected 403 on evil Origin, got ${badOrigin.status}`);

    // A revision of the range is answered by itself, and anything else (2026-07-28, a revision of another era of the
    // protocol, among them) by 2025-11-25 (program §4.1, The protocol). `undefined` sends no member.
    const handshakes = [
      ['2025-06-18', '2025-06-18'], ['2025-11-25', '2025-11-25'], ['2026-07-28', '2025-11-25'],
      ['2024-11-05', '2025-11-25'], ['2027-01-01', '2025-11-25'], [undefined, '2025-11-25'],
    ];
    for (const [ask, want] of handshakes) {
      const r = await req('/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'initialize', params: ask === undefined ? {} : { protocolVersion: ask } }),
      });
      assert.equal(r.status, 200);
      const j = JSON.parse(r.body);
      assert.equal(j.result.protocolVersion, want, `Protocol negotiation for ${ask} returned ${j.result.protocolVersion}`);
    }

    // `runs` is not offered without --runs, nor `keep` and `undo`, the writing tools, without --write.
    const listRes = await req('/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} }),
    });
    const tools = JSON.parse(listRes.body).result.tools;
    const toolNames = tools.map((t) => t.name);
    assert.ok(!toolNames.includes('runs'), 'runs tool MUST NOT be exposed without --runs');
    for (const w of ['keep', 'undo']) assert.ok(!toolNames.includes(w), `${w} tool MUST NOT be exposed without --write`);
    for (const t of tools) {
      assert.ok(t.annotations && typeof t.annotations.readOnlyHint === 'boolean', `Missing annotations on tool ${t.name}`);
    }
  } finally {
    if (proc) await endProcess(proc);
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ============================================================================
// Where the modules plug in: the run store and the conversation adapter. The finder named under modules.finding and
// sync-feedback, which follows no pagination link to another origin, are cases of test/test-contrib.mjs.
// ============================================================================

await probe('P15: Run Store (--out <runs-dir> --jobs 2) + --runs MCP tool exposure + mocked LLM adapter', { axes: { mechanism: ['sandboxed-evaluation-run-store', 'local-mcp-multi-root-server'], surface: ['cli', 'mcp-http'] } }, async () => {
  const tmp = makeTempDir();
  const runsDir = makeTempDir('base-runs-');
  const mockServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{
          message: {
            role: 'assistant',
            content: 'Hello and welcome to Probe Co. For 2 nights the fee is 10.',
          },
        }],
        usage: { prompt_tokens: 42, completion_tokens: 18 },
      }));
    });
  });

  try {
    await new Promise((r) => mockServer.listen(0, '127.0.0.1', r));
    const mockPort = mockServer.address().port;

    initMinimalBase(tmp);
    mkdirSync(join(tmp, 'ops', 'calc'), { recursive: true });
    const calcSkill = [
      '---',
      'name: calc',
      'description: Doubles a whole number.',
      '---',
      '# Calc',
      '',
      '## Tool: double',
      'Script: double.mjs',
      'Effect: (none)',
      'Input: n, whole number',
      '',
      '| n | gives |',
      '| --- | --- |',
      '| 3 | 6 |',
      '| 7 | 14 |',
      '',
    ].join('\n');
    changeKeepJson(tmp, [
      JSON.stringify(['write', 'file', 'ops/AGENTS.md', '# Ops\n']),
      JSON.stringify(['write', 'file', 'ops/calc/SKILL.md', calcSkill]),
      JSON.stringify(['write', 'file', 'ops/calc/double.mjs', 'console.log(Number(process.argv[2]) * 2);\n']),
    ].join('\n') + '\n');

    // The bench runs the examples under the run clause: agreed code, and the allowance line in the user's file, which
    // the bench reads as `test` does when it is given no file.
    await agreeFirst(tmp);
    allowTool(tmp, 'ops/calc#tool-double', allowancesFile());
    // The bench, `--out --jobs 2`, fills the run store.
    const det = benchJson(['-C', tmp, '--out', runsDir, '--jobs', '2']);
    assert.equal(det.status, 0, det.stdout);
    assert.equal(det.json.result.passed, 2, JSON.stringify(det.json.result));
    const entries = readdirSync(runsDir);
    assert.ok(entries.length > 0, `Run store empty: ${runsDir}`);

    // `serve --http --runs <runsDir>` offers the tool `runs`.
    const server = await startHttpServer((p) => ['-C', tmp, 'serve', '--http', String(p), '--runs', runsDir]);
    const srv = server.proc;
    const { port, token } = server;
    try {
      const listBody = await new Promise((res, rej) => {
        const r = http.request({
          host: '127.0.0.1', port, path: '/mcp', method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        }, (resp) => {
          const ch = [];
          resp.on('data', (c) => ch.push(c));
          resp.on('end', () => res(Buffer.concat(ch).toString('utf8')));
        });
        r.on('error', rej);
        r.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }));
      });
      const toolNames = JSON.parse(listBody).result.tools.map((t) => t.name);
      assert.ok(toolNames.includes('runs'), `Expected runs tool when --runs is passed, got: ${toolNames.join(', ')}`);
    } finally {
      await endProcess(srv);
    }

    // contrib/conversation-adapter.mjs, run asynchronously against a local mock of an OpenAI endpoint.
    const adapterOut = await new Promise((resolveOut, rejectOut) => {
      const child = track(spawn(process.execPath, [join(CONTRIB, 'conversation-adapter.mjs'), '--protocol', 'openai', '--base', BASE_BIN], {
        env: {
          ...process.env,
          BASE_LLM_API_KEY: 'test-key-offline',
          BASE_LLM_BASE_URL: `http://127.0.0.1:${mockPort}/v1`,
          BASE_LLM_MODEL: 'mock-model',
        },
        stdio: ['pipe', 'pipe', 'pipe'],
      }));
      let out = '';
      let err = '';
      child.stdout.on('data', (c) => { out += c.toString('utf8'); });
      child.stderr.on('data', (c) => { err += c.toString('utf8'); });
      child.on('error', rejectOut);
      child.on('close', (code) => {
        if (code !== 0) rejectOut(new Error(`adapter exited ${code}: ${err}`));
        else resolveOut(out);
      });
      child.stdin.on('error', (e) => rejectOut(new Error(`the adapter closed its standard input before reading the request (${e.code}): ${err}`)));
      child.stdin.end(JSON.stringify({
        module: 'conversation',
        form: 1,
        folder: tmp,
        request: 'Hello, what is the fee for 2 nights?',
        address: 'handle-request',
      }));
    });
    const parsedAdapter = JSON.parse(adapterOut);
    assert.ok(Array.isArray(parsedAdapter.events) && parsedAdapter.events.length > 0, `Unexpected adapter output: ${adapterOut.slice(0, 200)}`);
    assert.ok(typeof parsedAdapter.module_id === 'string' && parsedAdapter.module_id.includes('conversation-adapter'));
  } finally {
    mockServer.close();
    rmSync(tmp, { recursive: true, force: true });
    rmSync(runsDir, { recursive: true, force: true });
  }
});

// ============================================================================
// Scale: the operations take a time that grows linearly with the folder.
// ============================================================================

await probe('P16: Scale benchmark: 500 and 2000 objects (10 and 40 parts x 50 objects), valid check, linear check and find', { holds: ['B1.R12', 'B1.R18', 'B2.K09', 'B2.V27'], axes: { mechanism: ['recursive-parts', 'exact-lookup', 'ranked-lexical-graph-finder'], surface: ['cli'] } }, async () => {
  // The bound is relative and counts the work alone: the time of a folder that holds only its root (the start of the
  // program, the reading of one file) is taken off each run. 2000 objects are four times 500, so linear work takes
  // four times as long; the bound allows eight, and a quadratic step, sixteen times, fails. Below 500 objects the
  // start outweighs the work and no ratio of times says anything. The three folders are timed in turn, five rounds,
  // and the best of each is kept, so that a load on the machine weighs on all three alike. The work at 500 is held to
  // at least a quarter of the start, the size of the noise of one run, so that a work measured near zero does not
  // make the bound vanish.
  const buildDepartments = (dir, parts) => {
    changeKeepJson(dir, JSON.stringify(['start', 'Scale Corp']) + '\n');
    if (parts === 0) return 0;
    const edits = [];
    for (let p = 0; p < parts; p++) {
      const partName = `dept-${String(p).padStart(2, '0')}`;
      const lines = [`# Department ${p}`, '', '## Rules', ''];
      for (let r = 0; r < 10; r++) {
        lines.push(`### Dept ${p} rule ${r}`, '', `Mandatory policy ${p}-${r}.`, '');
      }
      // 15 ways of working followed only (the notes) and 25 that follow one of them each.
      lines.push('## Ways of working', '');
      for (let k = 0; k < 15; k++) {
        lines.push(`### kh-${p}-${k}`, 'Use when: (followed only)', `Meta: dept: d${p}`, '', `Content for note ${p}-${k}.`, '');
      }
      for (let w = 0; w < 25; w++) {
        const khRef = `kh-${p}-${w % 15}`;
        lines.push(
          `### way-${p}-${w}`,
          `Use when: task ${p}-${w} arrives in department ${p}.`,
          `Follows: ${khRef}`,
          `Meta: dept: d${p}`,
          '',
          `1. Consult [${khRef}](AGENTS.md#${khRef}).`,
          ''
        );
      }
      edits.push(JSON.stringify(['write', 'file', `${partName}/AGENTS.md`, lines.join('\n')]));
    }
    const t0 = Date.now();
    changeKeepJson(dir, edits.join('\n') + '\n');
    return Date.now() - t0;
  };
  // Each command timed in turn, five rounds; the best time of each, and its last result.
  const bestOfRounds = (commands) => {
    const out = commands.map(() => ({ r: null, ms: Infinity }));
    for (let round = 0; round < 5; round++) {
      commands.forEach((args, i) => {
        const t0 = Date.now();
        out[i].r = runJson(args);
        out[i].ms = Math.min(out[i].ms, Date.now() - t0);
      });
    }
    return out;
  };
  const root = makeTempDir('base-scale-0-');
  const tmp = makeTempDir('base-scale-500-');
  const big = makeTempDir('base-scale-2000-');
  try {
    buildDepartments(root, 0);
    const tApply = buildDepartments(tmp, 10);
    buildDepartments(big, 40);

    const atRes = runJson(['-C', tmp, 'at', 'dept-07/way-7-12', '--brief']);
    assert.equal(atRes.status, 0, atRes.stdout);
    const [chk0, chk, chkBig] = bestOfRounds([['-C', root, 'check'], ['-C', tmp, 'check'], ['-C', big, 'check']]);
    assert.deepEqual(chk0.r.json.state, ['valid']);
    assert.deepEqual(chk.r.json.state, ['valid'], `500-object folder invalid: ${JSON.stringify(chk.r.json.findings.slice(0, 5))}`);
    assert.deepEqual(chkBig.r.json.state, ['valid'], `2000-object folder invalid: ${JSON.stringify(chkBig.r.json.findings.slice(0, 5))}`);
    const [fnd0, fnd, fndBig] = bestOfRounds([['-C', root, 'find', 'task'], ['-C', tmp, 'find', 'task', '7-12'], ['-C', big, 'find', 'task', '37-12']]);
    for (const f of [fnd0, fnd, fndBig]) assert.equal(f.r.status, 0);

    const work = (run, start) => Math.max(0, run.ms - start.ms);
    const bound = (at500, start) => 8 * Math.max(at500, start.ms / 4);
    console.log(`      [Scale] change and keep 500=${tApply}ms check root=${chk0.ms}ms 500=${chk.ms}ms 2000=${chkBig.ms}ms find root=${fnd0.ms}ms 500=${fnd.ms}ms 2000=${fndBig.ms}ms`);
    assert.ok(work(chkBig, chk0) <= bound(work(chk, chk0), chk0), `check grows faster than the folder: ${work(chkBig, chk0)} ms of work on 2000 objects, ${work(chk, chk0)} ms on 500 (start ${chk0.ms} ms taken off)`);
    assert.ok(work(fndBig, fnd0) <= bound(work(fnd, fnd0), fnd0), `find grows faster than the folder: ${work(fndBig, fnd0)} ms of work on 2000 objects, ${work(fnd, fnd0)} ms on 500 (start ${fnd0.ms} ms taken off)`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(big, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
});

// ============================================================================
// Concurrent keep, the blobs of the run store, the environment of tools, exposed tools, confinement.
// ============================================================================

await probe('P17: Concurrent keep TOCTOU lock re-verification + collision-free staging (a/b.md vs a__b.md)', { holds: ['B1.M05'], axes: { mechanism: ['idempotent-witness-2pc-writes'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir('base-race-');
  try {
    initMinimalBase(tmp);

    // Two writers are shown a change on the same agreed state, then race to keep it. Both write the same instruction
    // file, which is agreed once kept: the first keep moves the agreed state, so the witness of the second no longer
    // holds. (Two changes whose files the agreed set does not hold both keep: such a file binds nothing, I.3.2.)
    const editA = JSON.stringify(['write', 'file', 'desk/AGENTS.md', '# Desk\n\nWriter A.\n']) + '\n';
    const editB = JSON.stringify(['write', 'file', 'desk/AGENTS.md', '# Desk\n\nWriter B.\n']) + '\n';
    const prevA = runJson(['-C', tmp, 'change', '--edits', '-'], { input: editA });
    const prevB = runJson(['-C', tmp, 'change', '--edits', '-'], { input: editB });
    assert.equal(prevA.status, 0);
    assert.equal(prevB.status, 0);

    const runAsyncApply = (input, witness) =>
      new Promise((resolveRun, rejectRun) => {
        const child = track(spawn(process.execPath, [BASE_BIN, '-C', tmp, 'keep', witness, '--edits', '-', '--json'], {
          stdio: ['pipe', 'pipe', 'pipe'],
        }));
        let out = '';
        let err = '';
        child.stdout.on('data', (c) => { out += c.toString('utf8'); });
        child.stderr.on('data', (c) => { err += c.toString('utf8'); });
        child.on('error', rejectRun);
        child.on('close', (code) => {
          let json;
          try {
            json = JSON.parse(out);
          } catch {
            rejectRun(new Error(`keep --json exited ${code} and printed no JSON: ${JSON.stringify(out.slice(0, 2000))}; standard error: ${err}`));
            return;
          }
          resolveRun({ status: code, stdout: out, stderr: err, json });
        });
        // `keep --edits -` reads its standard input to the end: one that is closed before is a failure, said as such
        child.stdin.on('error', (e) => rejectRun(new Error(`keep closed its standard input before reading the change (${e.code}): ${err}`)));
        child.stdin.end(input);
      });

    const [resA, resB] = await Promise.all([
      runAsyncApply(editA, prevA.json.result.witness),
      runAsyncApply(editB, prevB.json.result.witness),
    ]);
    const statuses = [resA.status, resB.status].sort((x, y) => x - y);
    assert.deepEqual(statuses, [0, 2], `Expected exactly one winner (0) and one R05 loser (2): A=${resA.status} B=${resB.status}`);
    const loser = resA.status === 2 ? resA : resB;
    assert.deepEqual([loser.json.refusal.code, loser.json.refusal.cause], ['R05', 'changed since shown'], `Loser must fail closed with R05 changed since shown, got: ${JSON.stringify(loser.json.refusal)}`);
    const winner = loser === resA ? 'B' : 'A';
    assert.equal(readFileSync(join(tmp, 'desk/AGENTS.md'), 'utf8'), `# Desk\n\nWriter ${winner}.\n`, 'the file holds the bytes of the keep that won, and of no other');

    // a/b.md and a__b.md written in one change do not collide where the write stages them.
    const bothEdits = [
      JSON.stringify(['write', 'file', 'a/b.md', '# Slash Path\n\nFrom a/b.md.\n']),
      JSON.stringify(['write', 'file', 'a__b.md', '# Underscore Path\n\nFrom a__b.md.\n']),
    ].join('\n') + '\n';
    changeKeepJson(tmp, bothEdits);
    assert.equal(readFileSync(join(tmp, 'a/b.md'), 'utf8'), '# Slash Path\n\nFrom a/b.md.\n');
    assert.equal(readFileSync(join(tmp, 'a__b.md'), 'utf8'), '# Underscore Path\n\nFrom a__b.md.\n');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

await probe('P18: End-to-end Run Store MCP blob round-trip (bench --out -> serve --runs -> blob_sha256)', { axes: { mechanism: ['sandboxed-evaluation-run-store', 'local-mcp-multi-root-server'], surface: ['cli', 'mcp-http'] } }, async () => {
  const tmp = makeTempDir('base-runstore-');
  const runsDir = makeTempDir('base-runs-e2e-');
  try {
    initMinimalBase(tmp);
    const det = benchJson(['-C', tmp, '--out', runsDir]);
    assert.equal(det.status, 0, det.stdout);

    const server = await startHttpServer((p) => ['-C', tmp, 'serve', '--http', String(p), '--runs', runsDir]);
    const srv = server.proc;
    const { port, token } = server;
    try {

      const rpc = (id, name, args) =>
        new Promise((res, rej) => {
          const r = http.request({
            host: '127.0.0.1', port, path: '/mcp', method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          }, (resp) => {
            const ch = [];
            resp.on('data', (c) => ch.push(c));
            resp.on('end', () => res({ status: resp.statusCode, body: JSON.parse(Buffer.concat(ch).toString('utf8')) }));
          });
          r.on('error', rej);
          r.end(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }));
        });

      const listRes = await rpc(1, 'runs', { limit: 10 });
      assert.equal(listRes.status, 200);
      const listEnv = listRes.body.result.structuredContent;
      assert.ok(listEnv.result.runs.length >= 1, `Expected at least 1 recorded run: ${JSON.stringify(listEnv)}`);
      const runId = listEnv.result.runs[0].run_id;

      const detailRes = await rpc(2, 'runs', { run_id: runId });
      const detailEnv = detailRes.body.result.structuredContent;
      const factsSha = detailEnv.result.run.blobs.facts;
      assert.ok(typeof factsSha === 'string' && factsSha.startsWith('sha256:'), `Missing facts_sha256: ${JSON.stringify(detailEnv.result)}`);

      const blobRes = await rpc(3, 'runs', { run_id: runId, blob_sha256: factsSha });
      const blobEnv = blobRes.body.result.structuredContent;
      assert.equal(blobEnv.exit, 0, JSON.stringify(blobEnv));
      assert.ok(blobEnv.result.blob.text.includes('["base","2.0"'), 'Blob text must return canonical facts');
    } finally {
      await endProcess(srv);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(runsDir, { recursive: true, force: true });
  }
});

await probe('P19: Pure tool test env scrubbing + HTTP charset Content-Type + HTTP 413 body cap', { axes: { mechanism: ['executable-script-tools', 'sandboxed-evaluation-run-store', 'local-mcp-multi-root-server'], surface: ['cli', 'mcp-http'] } }, async () => {
  const tmp = makeTempDir('base-sec-');
  try {
    initMinimalBase(tmp);
    mkdirSync(join(tmp, 'ops', 'envchk'), { recursive: true });
    const checkScript = (
      [
        'const leaked = Object.keys(process.env).filter((k) => /(_KEY|_TOKEN|_SECRET|^AWS_|^OPENAI_|^ANTHROPIC_|^GITHUB_)/.test(k));',
        'process.stdout.write(leaked.length === 0 ? "CLEAN\\n" : "LEAKED:" + leaked.join(",") + "\\n");',
      ].join('\n') + '\n'
    );
    const skill = [
      '---',
      'name: envchk',
      'description: Verifies no ambient secrets leak into pure tool tests.',
      '---',
      '# Env Check',
      '',
      '## Tool: check',
      'Script: check.mjs',
      'Effect: (none)',
      'Input: tag, text',
      '',
      '| tag | gives |',
      '| --- | --- |',
      '| ok | CLEAN |',
      '',
    ].join('\n');
    changeKeepJson(tmp, [
      JSON.stringify(['write', 'file', 'ops/AGENTS.md', '# Ops\n']),
      JSON.stringify(['write', 'file', 'ops/envchk/SKILL.md', skill]),
      JSON.stringify(['write', 'file', 'ops/envchk/check.mjs', checkScript]),
    ].join('\n') + '\n');

    // A tool runs only on agreed code and by an allowance that lists it (the run clause).
    await agreeFirst(tmp);
    const envAllowances = allowTool(tmp, 'ops/envchk#tool-check');
    const poisonedTest = runJson(['-C', tmp, 'test', '--allowances', envAllowances], {
      env: {
        ...process.env,
        OPENAI_API_KEY: 'sk-poison-openai',
        ANTHROPIC_API_KEY: 'sk-ant-poison',
        AWS_SECRET_ACCESS_KEY: 'aws-poison',
        GITHUB_TOKEN: 'ghp-poison',
      },
    });
    assert.equal(poisonedTest.status, 0, `Pure tool test leaked secrets or failed: ${poisonedTest.stdout}`);
    assert.equal(poisonedTest.json.result.passed, 1);

    // The HTTP server names its charset in Content-Type, and answers 413 to a body over its limit.
    const server = await startHttpServer((p) => ['-C', tmp, 'serve', '--http', String(p)]);
    const srv = server.proc;
    const { port, token } = server;
    try {

      const charsetRes = await new Promise((res, rej) => {
        const r = http.request({
          host: '127.0.0.1', port, path: '/mcp', method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8', Authorization: `Bearer ${token}` },
        }, (resp) => {
          const ch = [];
          resp.on('data', (c) => ch.push(c));
          resp.on('end', () => res({ status: resp.statusCode, body: Buffer.concat(ch).toString('utf8') }));
        });
        r.on('error', rej);
        r.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }));
      });
      assert.equal(charsetRes.status, 200, `Expected 200 for application/json; charset=utf-8, got ${charsetRes.status}`);

      // A body of one byte over 16 MiB: the server reads every byte before it can tell that the body is too large,
      // so it answers while nothing is left to send, and the status read is the one the server wrote.
      const hugeRes = await new Promise((res) => {
        const body = Buffer.alloc(16 * 1024 * 1024 + 1, 0x61);
        const r = http.request({
          host: '127.0.0.1', port, path: '/mcp', method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Length': body.length, Authorization: `Bearer ${token}` },
        }, (resp) => {
          resp.resume();
          resp.on('end', () => res({ status: resp.statusCode }));
        });
        r.on('error', (err) => res({ status: null, error: err.code || err.message }));
        r.end(body);
      });
      assert.equal(hugeRes.status, 413, `Expected 413 for a body over 16 MiB, got ${hugeRes.status ?? hugeRes.error}`);
    } finally {
      await endProcess(srv);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

await probe('P20: --expose-tools preserves multi-word Input names cleanly via MCP stdio', { holds: ['B2.V25'], axes: { mechanism: ['executable-script-tools', 'local-mcp-multi-root-server'], surface: ['mcp-stdio'] } }, async () => {
  const tmp = makeTempDir('base-expose-');
  try {
    initMinimalBase(tmp);
    mkdirSync(join(tmp, 'ops', 'greet'), { recursive: true });
    const greetScript = 'process.stdout.write(`${process.argv[2]}:${process.argv[3]}\\n`);\n';
    const skill = [
      '---',
      'name: greet',
      'description: Greets a client with multi-word input names.',
      '---',
      '# Greeter',
      '',
      '## Tool: greet',
      'Script: greet.mjs',
      'Effect: (none)',
      'Input: client name, text',
      'Input: night count, whole number',
      '',
      '| client name | night count | gives |',
      '| --- | --- | --- |',
      '| Alice | 3 | Alice:3 |',
      '',
    ].join('\n');
    changeKeepJson(tmp, [
      JSON.stringify(['write', 'file', 'ops/AGENTS.md', '# Ops\n']),
      JSON.stringify(['write', 'file', 'ops/greet/SKILL.md', skill]),
      JSON.stringify(['write', 'file', 'ops/greet/greet.mjs', greetScript]),
    ].join('\n') + '\n');

    // The server reads its allowances from the file it is started with, and from nowhere else.
    await agreeFirst(tmp);
    const greetAllowances = allowTool(tmp, 'ops/greet#tool-greet');
    const srv = track(spawn(process.execPath, [BASE_BIN, '-C', tmp, 'serve', '--run', '--allowances', greetAllowances, '--expose-tools'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    }));
    try {
      const pending = new Map();
      let buf = '';
      srv.stdout.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        let idx;
        while ((idx = buf.indexOf('\n')) !== -1) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line) continue;
          const msg = JSON.parse(line);
          if (pending.has(msg.id)) {
            pending.get(msg.id)(msg);
            pending.delete(msg.id);
          }
        }
      });
      // A server that ends or closes its standard input fails every call that waits, by name, instead of a hang
      // or an error that no probe catches.
      const waiting = new Map();
      const failAll = (why) => {
        for (const reject of waiting.values()) reject(new Error(why));
        waiting.clear();
      };
      srv.stdin.on('error', (e) => failAll(`the server closed its standard input (${e.code})`));
      srv.on('exit', (code, signal) => failAll(`the server ended (${code ?? signal})`));
      const rpc = (id, method, params) =>
        new Promise((resolveMsg, rejectMsg) => {
          pending.set(id, (m) => {
            waiting.delete(id);
            resolveMsg(m);
          });
          waiting.set(id, rejectMsg);
          setTimeout(() => { if (waiting.delete(id)) rejectMsg(new Error(`no answer to ${method} within 10 s`)); }, 10000).unref();
          srv.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
        });

      await rpc(1, 'initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'probe', version: '1' } });
      const listMsg = await rpc(2, 'tools/list', {});
      const exposed = listMsg.result.tools.find((t) => t.name.includes('greet'));
      assert.ok(exposed, 'Expected exposed greet tool');
      assert.deepEqual(Object.keys(exposed.inputSchema.properties), ['client name', 'night count']);
      assert.deepEqual(exposed.inputSchema.required, ['client name', 'night count']);

      const callMsg = await rpc(3, 'tools/call', {
        name: exposed.name,
        arguments: { 'client name': 'Alice', 'night count': '3' },
      });
      const env = callMsg.result.structuredContent;
      assert.equal(env.exit, 0, JSON.stringify(env));
      assert.equal(env.result.output, 'Alice:3\n');
    } finally {
      await endProcess(srv);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

await probe('P21: security: change refuses Ignore-hidden symlink write, overwrite, move, and fetch refspec injection', { holds: ['B1.M14', 'B1.M26', 'B1.M30', 'B1.M35', 'B2.P31'], axes: { mechanism: ['idempotent-witness-2pc-writes', 'folder-exclusion-ignore', 'pinned-external-packages'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir('base-p21-');
  const outside = makeTempDir('base-p21-outside-');
  try {
    writeFileSync(join(outside, 'precious.txt'), 'DO_NOT_TOUCH\n');
    writeFileSync(join(tmp, 'AGENTS.md'), '# SecTest\nBASE: 2.0.\nIgnore: out\n\n## Rules\n\n### Always check\n\nCheck.\n');
    writeFileSync(join(tmp, 'plain.md'), '# Plain\n\nBody.\n');
    symlinkSync(outside, join(tmp, 'out'));

    // A new file in an ignored folder that is a symbolic link is refused.
    const rWrite = runBase(['-C', tmp, '--json', 'change', '--edits', '-'], {
      input: JSON.stringify(['write', 'file', 'out/pwned.md', 'PWNED\n']) + '\n',
    });
    assert.equal(rWrite.status, 2, `Expected R05 refusal, got ${rWrite.status}: ${rWrite.stdout}`);
    assert.equal(JSON.parse(rWrite.stdout).refusal.code, 'R05');
    assert.equal(existsSync(join(outside, 'pwned.md')), false);

    // A file outside the root, reached through that link, is not written over.
    const rOver = runBase(['-C', tmp, '--json', 'change', '--edits', '-'], {
      input: JSON.stringify(['write', 'file', 'out/precious.txt', 'OVERWRITTEN\n']) + '\n',
    });
    assert.equal(rOver.status, 2);
    assert.equal(readFileSync(join(outside, 'precious.txt'), 'utf8'), 'DO_NOT_TOUCH\n');

    // A move into that folder is refused.
    const rMove = runBase(['-C', tmp, '--json', 'change', '--edits', '-'], {
      input: JSON.stringify(['move', 'plain.md', 'out/moved.md']) + '\n',
    });
    assert.equal(rMove.status, 2);
    assert.equal(existsSync(join(outside, 'moved.md')), false);

    // A fetch whose tag holds a colon (a refspec) is refused before git is called.
    const rFetch = runBase(['-C', tmp, '--json', 'change', '--edits', '-'], {
      input: JSON.stringify(['fetch', 'ext', 'file:///nonexistent', 'v1:refs/heads/hacked']) + '\n',
    });
    assert.equal(rFetch.status, 2);
    assert.equal(JSON.parse(rFetch.stdout).refusal.code, 'R05');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

await probe('P22: security: the runs tool refuses symlinked blob and SHA-256 hash mismatch', { axes: { mechanism: ['sandboxed-evaluation-run-store', 'local-mcp-multi-root-server'], surface: ['mcp-http'] } }, async () => {
  const tmp = makeTempDir('base-p22-');
  const runsDir = makeTempDir('base-p22-runs-');
  const secretFile = join(makeTempDir('base-p22-sec-'), 'secret.txt');
  try {
    initMinimalBase(tmp);
    writeFileSync(secretFile, 'SECRET_BLOB_LEAK\n');
    const fakeHex = 'ab'.repeat(32);
    const badHex = 'cd'.repeat(32);
    const runId = '20261122T120000Z_AAAA1111';
    mkdirSync(join(runsDir, 'blobs', 'sha256'), { recursive: true });
    mkdirSync(join(runsDir, 'runs', runId), { recursive: true });
    symlinkSync(secretFile, join(runsDir, 'blobs', 'sha256', fakeHex));
    writeFileSync(join(runsDir, 'blobs', 'sha256', badHex), 'TAMPERED_BYTES\n');
    writeFileSync(join(runsDir, 'runs', runId, 'run.json'), JSON.stringify({
      form: 1,
      run_id: runId,
      blobs: { leak: `sha256:${fakeHex}`, tamper: `sha256:${badHex}` },
      items: [],
    }));
    writeFileSync(join(runsDir, 'index.jsonl'), JSON.stringify({ run_id: runId }) + '\n');

    const server = await startHttpServer((p) => ['-C', tmp, 'serve', '--http', String(p), '--runs', runsDir]);
    const srv = server.proc;
    const { port, token } = server;
    try {

      const callRuns = async (blob_sha256) => {
        const resp = await fetch(`http://127.0.0.1:${port}/mcp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'runs', arguments: { run_id: runId, blob_sha256 } } }),
        });
        return (await resp.json()).result.structuredContent;
      };

      const envSym = await callRuns(`sha256:${fakeHex}`);
      assert.equal(envSym.exit, 3, `Symlink blob must be refused R04: ${JSON.stringify(envSym)}`);
      assert.equal(envSym.refusal.code, 'R04');

      const envTamper = await callRuns(`sha256:${badHex}`);
      assert.equal(envTamper.exit, 3, `Hash-mismatched blob must be refused R04: ${JSON.stringify(envTamper)}`);
      assert.equal(envTamper.refusal.code, 'R04');
    } finally {
      await endProcess(srv);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(runsDir, { recursive: true, force: true });
    rmSync(dirname(secretFile), { recursive: true, force: true });
  }
});

await probe('P23: R03 prints error findings, change with no argument on an agreed folder proposes nothing, and base data guide reads without installing', { holds: ['B2.K29'], axes: { mechanism: ['recursive-parts', 'preview-then-write-edits', 'conversational-shaping-scaled-guide'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir('base-p23-');
  try {
    // A folder with no face is a state `none` (E232): `find` gives the non-answer R03 `no BASE folder`, exit 3, with the
    // code of the state line as argument, and prints the finding below the refusal (CONCEPTION 3.1.9, 6.4).
    writeFileSync(join(tmp, 'note.md'), '# Note\n\nJust a note.\n');
    const rNone = runBase(['-C', tmp, 'find', 'note']);
    assert.equal(rNone.status, 3, `R03 no BASE folder exits 3: ${rNone.stderr}`);
    assert.match(rNone.stderr, /^refused: R03 no BASE folder: .* E232\n/, `the refusal names E232: ${rNone.stderr}`);
    assert.match(rNone.stderr, /\nAGENTS\.md: E232 /, `R03 stderr must print the E232 finding below the refusal, got: ${rNone.stderr}`);

    initMinimalBase(tmp);
    const rEmpty = runBase(['-C', tmp, '--json', 'change']);
    assert.equal(rEmpty.status, 0, `change with no argument must print the empty proposal: ${rEmpty.stderr}`);
    const env = JSON.parse(rEmpty.stdout);
    assert.equal(env.arguments.edits, null);
    assert.deepEqual([env.result.witness, env.result.files], [null, []], JSON.stringify(env.result.files));

    // `base data guide` reads the guide without installing it in the folder.
    const rList = runBase(['-C', tmp, '--json', 'data', 'guide']);
    assert.equal(rList.status, 0);
    const listEnv = JSON.parse(rList.stdout);
    assert.ok(listEnv.result.files.some((f) => f.name === 'guide/start/propose-adoption/proposition.html'));
    const rProp = runBase(['-C', tmp, 'data', 'guide/start/propose-adoption/proposition.html']);
    assert.equal(rProp.status, 0);
    assert.match(rProp.stdout, /<!DOCTYPE html>/i);

    // The root reached through a symbolic link is read: the root is the one link that is followed (format §3.1,
    // State, and bytes to lines).
    const symWrap = makeTempDir('base-p23-sym-');
    try {
      const symLink = join(symWrap, 'linked-root');
      symlinkSync(tmp, symLink);
      const rSymRoot = runBase(['-C', symLink, '--json', 'check']);
      assert.equal(rSymRoot.status, 0, `Symlinked root directory must be followed per format 3.1: ${rSymRoot.stderr}`);
    } finally {
      rmSync(symWrap, { recursive: true, force: true });
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

await probe('P24: 1-hop Rule -> Table inclusion in at and at --pack & live find', { holds: ['B1.R09', 'B2.K15', 'B2.K16', 'B2.K17'], axes: { mechanism: ['rule-safe-context-packing', 'ranked-lexical-graph-finder'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir('base-p24-');
  try {
    writeFileSync(join(tmp, 'AGENTS.md'), [
      '# Dispatch Co',
      'BASE: 2.0.',
      '',
      '## Rules',
      '',
      '### When a rush order exceeds CHF 5 000',
      '',
      'Check [Courier Rates](a-couriers.md#courier-rates) and ask the director before emailing.',
      '',
      '## Ways of working',
      '',
      '### Process an order',
      'Use when: a client requests an order or rush delivery.',
      '',
      '1. Confirm item availability in [Delivery zones](z-zones.md#delivery-zones).',
      '2. Send confirmation once approved.',
      '',
    ].join('\n'));
    writeFileSync(join(tmp, 'a-couriers.md'), [
      '# Couriers',
      '',
      '## Courier rates',
      'Table: Urgency',
      'Decides: Fee CHF',
      '',
      '| Urgency | Fee CHF |',
      '| --- | --- |',
      '| standard | 15 |',
      '| rush | 65 |',
      '| else | 95 |',
      '',
    ].join('\n'));
    writeFileSync(join(tmp, 'z-zones.md'), [
      '# Zones',
      '',
      '## Delivery zones',
      'Table: Region',
      'Decides: Days',
      '',
      '| Region | Days |',
      '| --- | --- |',
      '| ch | 1 |',
      '| else | 3 |',
      '',
    ].join('\n'));

    const rChk = runBase(['-C', tmp, '--json', 'check']);
    assert.equal(rChk.status, 0, rChk.stdout);

    // The way of working does not link a-couriers.md; only the rule delivered to it cites it.
    const rBody = runBase(['-C', tmp, '--json', 'at', 'process-an-order']);
    assert.equal(rBody.status, 0);
    const bodyAddrs = JSON.parse(rBody.stdout).result.texts.map((t) => t.address);
    assert.ok(bodyAddrs.includes('a-couriers.md#courier-rates'), `Expected 1-hop rule-cited table in the texts of at, got ${JSON.stringify(bodyAddrs)}`);

    // Under --pack, the texts of tier 2 stand in the order a session reads them (Part 1, I.5.3): what the way of
    // working uses (`z-zones.md#delivery-zones`), then what its delivered rule cites (`a-couriers.md#courier-rates`).
    const rPack = runBase(['-C', tmp, '--json', 'at', 'process-an-order', '--pack', '800']);
    assert.equal(rPack.status, 0);
    const packAddrs = JSON.parse(rPack.stdout).result.texts.map((t) => t.address);
    assert.ok(packAddrs.includes('a-couriers.md#courier-rates'), `Expected 1-hop rule-cited table in --pack, got ${JSON.stringify(packAddrs)}`);
    assert.ok(
      packAddrs.indexOf('z-zones.md#delivery-zones') < packAddrs.indexOf('a-couriers.md#courier-rates'),
      `Expected tier 2 in the order of reading: ${JSON.stringify(packAddrs)}`
    );

    // `find` matches the text of a body, and a number written in groups ("5 000" is "5000").
    const rFind = runBase(['-C', tmp, '--json', 'find', '5000', 'director', 'courier']);
    assert.equal(rFind.status, 0);
    const findEnv = JSON.parse(rFind.stdout);
    const foundAddrs = findEnv.result.rows.map((r) => r.address);
    assert.ok(foundAddrs.includes('a-couriers.md#courier-rates'), `Expected courier table in find: ${JSON.stringify(foundAddrs)}`);
    assert.ok(foundAddrs.includes('.#when-a-rush-order-exceeds-chf-5-000'), `Expected rush rule in find: ${JSON.stringify(foundAddrs)}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

await probe('P25: Case-only file and part move preserves bytes and leaves the folder as agreed on case-insensitive filesystems', { holds: ['B1.M27'], axes: { mechanism: ['preview-then-write-edits', 'idempotent-witness-2pc-writes'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir('base-casemove-');
  try {
    changeKeepJson(tmp, JSON.stringify(['start', 'Case Move']) + '\n');
    changeKeepJson(tmp, [
      JSON.stringify(['write', 'file', 'prices.md', '# Prices\n\nStandard rate: 100 CHF.\n']),
      JSON.stringify(['write', 'part', 'reception', '# Reception\n\nFront desk.\n']),
    ].join('\n') + '\n');

    // A file moved to a name that differs by case alone: prices.md to Prices.md.
    const chFile = JSON.stringify(['move', 'prices.md', 'Prices.md']) + '\n';
    const prev1 = JSON.parse(runBase(['-C', tmp, '--json', 'change', '--edits', '-'], { input: chFile }).stdout);
    assert.equal(prev1.exit, 0);
    const com1 = JSON.parse(runBase(['-C', tmp, '--json', 'keep', prev1.result.witness, '--edits', '-'], { input: chFile }).stdout);
    assert.equal(com1.exit, 0);
    assert.equal(com1.result.outcome, 'kept');
    const chk1 = JSON.parse(runBase(['-C', tmp, '--json', 'check']).stdout);
    assert.equal(chk1.exit, 0, JSON.stringify(chk1.findings));
    assert.deepEqual(JSON.parse(runBase(['-C', tmp, '--json', 'change']).stdout).result.files, [], 'after a case-only file move the folder is the agreed state the print showed');
    assert.ok(readdirSync(tmp).includes('Prices.md'), 'Directory entry must carry new casing Prices.md');

    // A part moved the same way: reception to Reception.
    const chPart = JSON.stringify(['move', 'reception', 'Reception']) + '\n';
    const prev2 = JSON.parse(runBase(['-C', tmp, '--json', 'change', '--edits', '-'], { input: chPart }).stdout);
    assert.equal(prev2.exit, 0);
    const com2 = JSON.parse(runBase(['-C', tmp, '--json', 'keep', prev2.result.witness, '--edits', '-'], { input: chPart }).stdout);
    assert.equal(com2.exit, 0);
    const chk2 = JSON.parse(runBase(['-C', tmp, '--json', 'check']).stdout);
    assert.equal(chk2.exit, 0, JSON.stringify(chk2.findings));
    assert.deepEqual(JSON.parse(runBase(['-C', tmp, '--json', 'change']).stdout).result.files, [], 'after a case-only part move the folder is the agreed state the print showed');
    assert.ok(readdirSync(tmp).includes('Reception'), 'Directory entry must carry new casing Reception');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

await probe('P26: Dangling symlink outside root pointing inside state cannot bypass --export, --out, or R07 confinement, and check --report is withdrawn', { holds: ['B1.M26'], axes: { mechanism: ['recursive-parts', 'sandboxed-evaluation-run-store', 'base-studio-workshop'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir('base-dangling-');
  const ext = makeTempDir('base-dangling-ext-');
  try {
    changeKeepJson(tmp, JSON.stringify(['start', 'Confinement']) + '\n');
    const danglingFile = `${ext}/escape.json`;
    const danglingHtml = `${ext}/escape.html`;
    const danglingDir = `${ext}/escape-runs`;
    symlinkSync(`${tmp}/injected.json`, danglingFile);
    symlinkSync(`${tmp}/injected.html`, danglingHtml);
    symlinkSync(`${tmp}/injected-runs`, danglingDir);

    const rRep = JSON.parse(runBase(['-C', tmp, '--json', 'check', '--report', danglingFile]).stdout);
    assert.deepEqual([rRep.refusal.code, rRep.refusal.cause], ['R01', 'unknown word'], 'check --report is withdrawn in 2.0: check --json is the report');
    assert.equal(existsSync(`${tmp}/injected.json`), false);

    const rExp = JSON.parse(runBase(['-C', tmp, '--json', 'serve', '--export', danglingHtml]).stdout);
    assert.deepEqual([rExp.refusal.code, rExp.refusal.cause], ['R01', 'form']);
    assert.equal(existsSync(`${tmp}/injected.html`), false);

    const rOut = JSON.parse(runBench(['-C', tmp, '--json', '--out', danglingDir]).stdout);
    assert.deepEqual([rOut.refusal.code, rOut.refusal.cause], ['R01', 'form']);
    assert.equal(existsSync(`${tmp}/injected-runs`), false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(ext, { recursive: true, force: true });
  }
});

await probe('P27: Fixed-point decimal and unit Ranges evaluate via BigInt without IEEE-754 drift, enforce unit consistency, and probe rows identically', { axes: { mechanism: ['exhaustive-decision-tables'], surface: ['cli'] } }, async () => {
  const tmp = makeTempDir('base-decrange-');
  try {
    changeKeepJson(tmp, JSON.stringify(['start', 'Decimal Ranges']) + '\n');

    // The sum that binary floating point gets wrong (0.1 + 0.2 = 0.30000000000000004), decimals longer than a double
    // holds, and units.
    const hugeLow = '9999999999999999999999999999999999999999.12345678901234567890';
    const hugeNext = '9999999999999999999999999999999999999999.12345678901234567891';
    const ratesMd = [
      '# Rates',
      '',
      '## Postage',
      'Table: Tier, Weight',
      'Ranges: Weight',
      'Decides: Price',
      '',
      '| Tier | Weight | Price |',
      '| --- | --- | --- |',
      '| express | ..0.3 kg | 8.50 CHF |',
      `| express | 0.30000000000000000001..${hugeLow} kg | 14.00 CHF |`,
      `| express | ${hugeNext}.. kg | 49.00 CHF |`,
      '| else | * | 6.00 CHF |',
      '',
      '## VAT',
      'Table: Rate',
      'Ranges: Rate',
      'Decides: Band',
      '',
      '| Rate | Band |',
      '| --- | --- |',
      '| ..2.5% | reduced |',
      '| 2.51%..8.1% | standard |',
      '| 8.11..% | special |',
      '',
    ].join('\n');
    writeFileSync(`${tmp}/rates.md`, ratesMd, 'utf8');

    const chkOk = JSON.parse(runBase(['-C', tmp, '--json', 'check']).stdout);
    assert.equal(chkOk.exit, 0, JSON.stringify(chkOk));

    // Row probes with units & arbitrary scale <= s
    const p1 = JSON.parse(runBase(['-C', tmp, '--json', 'at', 'rates.md#postage[express, 0.3 kg]']).stdout);
    assert.equal(p1.exit, 0);
    assert.equal(rowCells(p1).at(-1), '8.50 CHF', JSON.stringify(p1.result.texts));

    const p2 = JSON.parse(runBase(['-C', tmp, '--json', 'at', `rates.md#postage[express, ${hugeNext} kg]`]).stdout);
    assert.equal(p2.exit, 0);
    assert.equal(rowCells(p2).at(-1), '49.00 CHF', JSON.stringify(p2.result.texts));

    const p3 = JSON.parse(runBase(['-C', tmp, '--json', 'at', 'rates.md#vat[8.1%]']).stdout);
    assert.equal(p3.exit, 0);
    assert.equal(rowCells(p3).at(-1), 'standard', JSON.stringify(p3.result.texts));

    // Missing unit or finer-than-scale probe must be refused
    const badUnit = JSON.parse(runBase(['-C', tmp, '--json', 'at', 'rates.md#vat[8.1]']).stdout);
    assert.notEqual(badUnit.exit, 0);
    const tooFine = JSON.parse(runBase(['-C', tmp, '--json', 'at', 'rates.md#vat[2.505%]']).stdout);
    assert.notEqual(tooFine.exit, 0);

    // Intentional gap in hundredths (`2.52%..8.1%` leaves `2.51%` uncovered)
    writeFileSync(`${tmp}/rates.md`, ratesMd.replace('2.51%..8.1%', '2.52%..8.1%'), 'utf8');
    const chkGap = JSON.parse(runBase(['-C', tmp, '--json', 'check']).stdout);
    assert.equal(chkGap.exit, 1);
    assert.ok(chkGap.result.findings.some((f) => f.code === 'E275' && f.argument === '2.51%'), JSON.stringify(chkGap.result.findings));

    // Intentional mixed units (`..2.5%` and `2.51..8.1 kg`) raises E274
    writeFileSync(`${tmp}/rates.md`, ratesMd.replace('2.51%..8.1%', '2.51..8.1 kg'), 'utf8');
    const chkMix = JSON.parse(runBase(['-C', tmp, '--json', 'check']).stdout);
    assert.equal(chkMix.exit, 1);
    assert.ok(chkMix.result.findings.some((f) => f.code === 'E274'), JSON.stringify(chkMix.result.findings));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

finish();
