// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["executable-script-tools"]},"title":{"en":"Example tool tests (`test/cases/examples-tools.mjs`): every example script follows the table it computes.","fr":"Tests des outils d'exemple (`test/cases/examples-tools.mjs`): chaque script d'exemple suit la table qu'il calcule."}}
// The example tools of examples/packs and examples/dupont-quotes: each says what is missing in its own words,
// refuses a value it cannot read (a message on stderr and exit 2, never a silent default), and the tables they
// sit beside answer every value written at the precision their pages ask for.
//
// Run: node test/cases/examples-tools.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { REPO_ROOT, createSuite, runBase, runNode } from '../lib/harness.mjs';

const { test, finish } = createSuite({ summary: 'EXAMPLES TOOLS', source: new URL(import.meta.url), declares: /^await test\(/gm });

const EX = join(REPO_ROOT, 'examples');
const SCORE = join(EX, 'packs/co-thinking/triage-task/score.mjs');
const SLA = join(EX, 'packs/incident-hygiene/triage-incident/sla.mjs');
const SEND = join(EX, 'dupont-quotes/dispatch/send-quote.mjs');

// A refusal of a script run by hand: exit 2, nothing on stdout, one line on stderr that names the script.
function refused(r, script, what) {
  assert.equal(r.status, 2, `${script} ${what}: exit ${r.status}, stdout ${JSON.stringify(r.stdout)}, stderr ${JSON.stringify(r.stderr)}`);
  assert.equal(r.stdout, '', `${script} ${what}: prints nothing on stdout`);
  assert.match(r.stderr, new RegExp(`^${script}: .+\\n$`), `${script} ${what}: one line on stderr that names the script`);
}

await test('readiness-score: a single missing criterion is named, and each one leads to its own next step', async () => {
  const criteria = ['goal_clear', 'source_named', 'failure_bounded', 'owner_named'];
  const steps = new Set();
  for (let i = 0; i < 4; i++) {
    const values = criteria.map((_, j) => (j === i ? 'no' : 'yes'));
    const r = runNode(SCORE, values);
    assert.equal(r.status, 0, r.stderr);
    const out = r.stdout.trimEnd();
    assert.ok(out.startsWith('3/4 '), out);
    assert.ok(out.includes(`missing: ${criteria[i]}`), `${values.join(' ')} names ${criteria[i]}: ${out}`);
    steps.add(out.split(' ')[1]);
  }
  assert.equal(steps.size, 4, `four single misses give four next steps: ${[...steps].join(', ')}`);
});

await test('readiness-score run by hand refuses anything but four values of yes or no', async () => {
  refused(runNode(SCORE, ['yes', 'yes', 'yes']), 'score.mjs', 'with three values');
  refused(runNode(SCORE, ['yes', 'yes', 'yes', 'yes', 'yes']), 'score.mjs', 'with five values');
  refused(runNode(SCORE, ['Yes', 'yes', 'yes', 'yes']), 'score.mjs', 'with "Yes"');
  refused(runNode(SCORE, []), 'score.mjs', 'with no value');
});

await test('sla-budget refuses a negative or missing downtime, and the budget of 43 minutes ends at exactly 0', async () => {
  refused(runNode(SLA, ['-5']), 'sla.mjs', 'with -5');
  refused(runNode(SLA, []), 'sla.mjs', 'with no value');
  refused(runNode(SLA, ['4.5']), 'sla.mjs', 'with 4.5');
  assert.equal(runNode(SLA, ['43']).stdout, '0 minutes remaining (within 99.9% SLA)\n');
  const skill = readFileSync(join(EX, 'packs/incident-hygiene/triage-incident/SKILL.md'), 'utf8');
  assert.ok(skill.includes('| 43 | 0 minutes remaining (within 99.9% SLA) |'), 'the example rows hold the boundary at 43 minutes');
});

await test('send-quote run by hand refuses a missing recipient or quote number instead of printing UNKNOWN', async () => {
  refused(runNode(SEND, []), 'send-quote.mjs', 'with no value');
  refused(runNode(SEND, ['billing@dupont.example']), 'send-quote.mjs', 'with one value');
});

await test('Error Rate Bands answer a defect rate written with two decimals', async () => {
  const pack = join(EX, 'packs/co-thinking');
  for (const [rate, action] of [['0.55%', 'add a targeted rule or example row'], ['2.53%', 'move the invariant into a checked table or pure tool'], ['0.50%', 'keep current check and monitor']]) {
    const r = runBase(['-C', pack, 'at', `calibration.md#error-rate-bands[${rate}]`]);
    assert.equal(r.status, 0, `${rate}: ${r.stdout}${r.stderr}`);
    assert.ok(r.stdout.includes(action), `${rate} gives "${action}": ${r.stdout}`);
  }
});

await test('the Dupont example names no address on a real domain, and its VAT table names its source and its review date', async () => {
  const pages = ['examples/dupont-quotes/dispatch/SKILL.md', 'examples/dupont-quotes/examples.md', 'docs/demo-60-seconds.md', 'docs/fr/demo-60-secondes.md', 'README.md', 'README.fr.md'];
  for (const rel of pages) {
    assert.ok(!readFileSync(join(REPO_ROOT, rel), 'utf8').includes('@dupont.ch'), `${rel} writes an address at dupont.ch: use billing@dupont.example`);
  }
  const vat = readFileSync(join(EX, 'dupont-quotes/vat.md'), 'utf8');
  assert.match(vat, /Federal Tax Administration/, 'vat.md names its source');
  const due = runBase(['-C', join(EX, 'dupont-quotes'), 'check', '--on', '9999-12-31']);
  assert.equal(due.status, 0, due.stdout + due.stderr);
  assert.match(due.stdout, /vat\.md#swiss-vat-rates/, `check --on lists the review date of the VAT table: ${due.stdout}`);
});

finish();
