// scripts/check-strata.mjs on the Datalog annex (Annex C of the format text) and on copies of it, each broken in one way and built in
// the case from the good one: a rule that reads a later stratum, a negation through a cycle, a relation written by
// two strata, and a text with no block.

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT, runNode } from '../lib/harness.mjs';

const SCRIPT = join(REPO_ROOT, 'scripts', 'check-strata.mjs');
const ANNEX = join(REPO_ROOT, 'specs', 'format.md');

/**
 * The annex with one text replaced by another; the text must stand there once.
 * @param {string} from
 * @param {string} to
 * @returns {string}
 */
function changed(from, to) {
  const text = readFileSync(ANNEX, 'utf8');
  assert.equal(text.split(from).length, 2, `the annex holds ${JSON.stringify(from)} once`);
  return text.replace(from, to);
}

/**
 * The line number of the first line of a text that holds `needle`.
 * @param {string} text
 * @param {string} needle
 * @returns {number}
 */
function lineOf(text, needle) {
  return text.split('\n').findIndex((line) => line.includes(needle)) + 1;
}

/**
 * Runs the script on a text written to a fresh folder.
 * @param {string} text
 * @returns {{ status: number, stdout: string, stderr: string, file: string }}
 */
function checkText(text) {
  const dir = mkdtempSync(join(tmpdir(), 'check-strata-'));
  const file = join(dir, 'annex.md');
  try {
    writeFileSync(file, text);
    return { ...runNode(SCRIPT, [file], { timeoutMs: 30000 }), file };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** @type {Array<[string, () => (void | Promise<void>)]>} */
export const cases = [
  ['the annex is stratified', () => {
    const r = runNode(SCRIPT, [ANNEX], { timeoutMs: 30000 });
    assert.equal(r.stderr, '');
    assert.equal(r.status, 0);
    assert.match(r.stdout, /^strata: \d+ predicates in 7 strata, stratified\n$/);
  }],

  ['a rule of stratum 3a that reads a relation of stratum 3b fails, naming the rule', () => {
    const rule = 'f3a("E260", L, item, H) :- doubled_heading(H, A, F, L), not gone2(F), ref_names(R, A), not gone2(R).';
    const text = changed(rule, rule.replace('not gone2(R)', 'live3b(R)'));
    const r = checkText(text);
    assert.equal(r.status, 1);
    const line = lineOf(text, 'f3a("E260"');
    assert.equal(r.stderr, `${r.file}:${line}: a rule of stratum 3a reads live3b, which the later stratum 3b writes\n`);
  }],

  ['a negation through a cycle inside one stratum fails', () => {
    const text = changed('has_gap(X) :- gap(X, _, _, _).', 'has_gap(X) :- gap(X, _, _, _).\nhas_gap(X) :- sound(X), part(X).');
    const r = checkText(text);
    assert.equal(r.status, 1);
    const line = lineOf(text, 'sound(X) :- subject(X), not has_gap(X).');
    assert.equal(r.stderr, `${r.file}:${line}: a rule of stratum g negates has_gap, which depends on sound through rules of the same stratum g: a negation through a cycle\n`);
  }],

  ['a relation written by two strata fails', () => {
    const text = changed('pred out(U, K, C, L). ', 'gone3(X) :- out(X, _, _, _).\npred out(U, K, C, L). ');
    const r = checkText(text);
    assert.equal(r.status, 1);
    const line = lineOf(text, 'gone3(X) :- out(X, _, _, _).');
    assert.equal(r.stderr, `${r.file}:${line}: a rule of stratum 4 writes gone3, which stratum 3b writes; a relation is written by one stratum\n`);
  }],

  ['a text with no datalog block, or with two, fails with its name', () => {
    const none = checkText('# A format text\n\nNo annex here.\n');
    assert.equal(none.status, 1);
    assert.equal(none.stderr, `${none.file}: 0 fenced blocks with the info string datalog, where Annex C has exactly one; write the annex as one block\n`);
    const annex = readFileSync(ANNEX, 'utf8');
    const two = checkText(`${annex}\n${annex}`);
    assert.equal(two.status, 1);
    assert.match(two.stderr, /: 2 fenced blocks with the info string datalog/);
  }],

  ['a statement that does not parse fails with its line', () => {
    const text = changed('view(F) :- file_class(F, view).', 'view(F) :- file_class(F, view.');
    const r = checkText(text);
    assert.equal(r.status, 1);
    assert.equal(r.stderr, `${r.file}:${lineOf(text, 'view(F) :- file_class(F, view.')}: ")" expected at "the full stop"; correct the statement\n`);
  }],
];
