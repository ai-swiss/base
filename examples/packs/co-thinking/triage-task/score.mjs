#!/usr/bin/env node
// Four criteria in the order of the Input: lines of SKILL.md. A single missing criterion has its own next step, so
// the advice always names the gap the person has to close; two or more missing send the task back to framing.
const CRITERIA = [
  ['goal_clear', 'clarify-goal-first'],
  ['source_named', 'name-source-first'],
  ['failure_bounded', 'add-verifier-first'],
  ['owner_named', 'name-reviewer-first'],
];
const values = process.argv.slice(2);
if (values.length !== CRITERIA.length || values.some((v) => v !== 'yes' && v !== 'no')) {
  process.stderr.write(`score.mjs: give exactly four values, each yes or no, for ${CRITERIA.map(([name]) => name).join(', ')}; got ${values.length ? values.join(' ') : 'none'}\n`);
  process.exit(2);
}
const missing = CRITERIA.filter((_, i) => values[i] === 'no');
const score = CRITERIA.length - missing.length;
const step = missing.length === 0 ? 'ready' : missing.length === 1 ? missing[0][1] : 'clarify-before-automating';
const gap = missing.length ? ` (missing: ${missing.map(([name]) => name).join(', ')})` : '';
process.stdout.write(`${score}/4 ${step}${gap}\n`);
