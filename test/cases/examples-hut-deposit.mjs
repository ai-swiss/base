// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["exhaustive-decision-tables"]},"title":{"en":"Hut deposit tests (`test/cases/examples-hut-deposit.mjs`): the deposit rate lives only in the checked table and the tool reads it.","fr":"Tests de l'acompte de la cabane (`test/cases/examples-hut-deposit.mjs`): le taux d'acompte vit seulement dans la table vérifiée, et l'outil le lit."}}
// The deposit of examples/mountain-hut has one home: the checked table of policy.md#deposit. A change of the rate
// written there alone is the whole change: no other file of the hut states the rate, the program reads the new
// rate from the table, and the pricing tool computes the deposit from the percent it is given.
//
// Run: node test/cases/examples-hut-deposit.mjs

import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import { REPO_ROOT, agreeFolder, allowTool, createSuite, runBase, runNode, useHermeticGit } from '../lib/harness.mjs';

useHermeticGit();

const { test, finish } = createSuite({ summary: 'EXAMPLES HUT DEPOSIT', source: new URL(import.meta.url), declares: /^await test\(/gm });

const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const CALC = join(HUT, 'reception', 'pricing-tools', 'calc.mjs');
const TOOL = 'reception/pricing-tools#tool-calc-stay';

function filesOf(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesOf(path) : [path];
  });
}

await test('a new deposit rate written in policy.md alone is the whole change: check passes, no other file states a rate, the table gives it and the tool uses it', async () => {
  const work = mkdtempSync(join(tmpdir(), 'b9-hut-'));
  try {
    const hut = join(work, 'mountain-hut');
    cpSync(HUT, hut, { recursive: true });
    const policyPath = join(hut, 'policy.md');
    const policy = readFileSync(policyPath, 'utf8');
    // The rate of the hut is 30 percent; the change sets 25 wherever policy.md writes it.
    const changed = policy.replace(/\b30(?=%| \|)/g, '25');
    assert.notEqual(changed, policy, 'policy.md writes the deposit rate 30 as "30%" or as a table cell "30 |"');
    writeFileSync(policyPath, changed);
    // The generated pages carry the digest of what a way of working needs, so they follow through the agreement of
    // the change: `change`, then `keep` with its witness, which places the pages it computes.
    agreeFolder(hut);
    const kept = runBase(['-C', hut, '--json', 'change']);
    assert.equal(JSON.parse(kept.stdout).result?.witness, null, `the change of policy.md is agreed whole, its pages with it: ${kept.stdout}${kept.stderr}`);

    const check = runBase(['-C', hut, 'check']);
    assert.equal(check.status, 0, `check after the change of policy.md alone: ${check.stdout}${check.stderr}`);

    // No other file of the hut repeats the rate: a copy would not follow the change.
    const copies = [];
    for (const file of filesOf(hut)) {
      const rel = relative(hut, file);
      if (rel === 'policy.md' || !/\.(?:md|mjs)$/.test(rel)) continue;
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (/\b(?:30|25) ?(?:%|percent)|\b0\.(?:3|25)\b/i.test(line) && !/^\|/.test(line)) copies.push(`${rel}:${i + 1}: ${line.trim()}`);
      });
    }
    assert.deepEqual(copies, [], 'the deposit rate is written in policy.md#deposit only');

    // The program reads the new rate from the table, for a group of 12.
    const looked = runBase(['-C', hut, 'at', 'policy.md#deposit[12]']);
    assert.equal(looked.status, 0, `at policy.md#deposit[12]: ${looked.stdout}${looked.stderr}`);
    assert.match(looked.stdout, /\b25\b/, `the row for 12 guests decides 25: ${looked.stdout}`);
    const small = runBase(['-C', hut, 'at', 'policy.md#deposit[4]']);
    assert.equal(small.status, 0, `at policy.md#deposit[4]: ${small.stdout}${small.stderr}`);
    assert.match(small.stdout, /\b0\b/, `a group of 4 pays no deposit: ${small.stdout}`);

    // The tool computes the deposit from the percent it is given, through the program, once its code is agreed and
    // the person allowed it (the run clause).
    agreeFolder(hut);
    const values = ['nights=2', 'guests=12', 'rate_chf=72', 'deposit_percent=25'];
    const ran = runBase(['-C', hut, '--json', 'run', TOOL, ...values, '--allowances', allowTool(hut, TOOL)]);
    const result = JSON.parse(ran.stdout);
    assert.equal(result.result && result.result.executed, 'yes', `run ${TOOL} 2 12 72 25: ${ran.stdout}${ran.stderr}`);
    assert.match(JSON.stringify(result.result), /total=1728\.00 CHF, deposit=432\.00 CHF/, `25 percent of 1728.00: ${ran.stdout}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test('calc-stay rounds the deposit to the centime, half up, and refuses a value it cannot read', async () => {
  const out = (args) => runNode(CALC, args);
  assert.equal(out(['1', '1', '72.35', '30']).stdout, 'total=72.35 CHF, deposit=21.71 CHF\n', '30 percent of 72.35 is 21.705, rounded half up');
  assert.equal(out(['2', '4', '54', '0']).stdout, 'total=432.00 CHF, deposit=0.00 CHF\n', 'no deposit');
  for (const [args, what] of [
    [[], 'no value'],
    [['2', '12', '72'], 'three values'],
    [['-2', '12', '72', '30'], 'a negative number of nights'],
    [['2', '1.5', '72', '30'], 'a fraction of a guest'],
    [['2', '12', 'abc', '30'], 'a rate that is no number'],
    [['2', '12', '72.123', '30'], 'a rate below the centime'],
    [['2', '12', '72', '101'], 'a percent above 100'],
  ]) {
    const r = out(args);
    assert.equal(r.status, 2, `${what}: exit ${r.status}, stdout ${JSON.stringify(r.stdout)}`);
    assert.equal(r.stdout, '', `${what}: nothing on stdout`);
    assert.match(r.stderr, /^calc-stay: .+\n$/, `${what}: one line on stderr that names the tool`);
  }
});

finish();
