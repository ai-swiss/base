#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["preview-then-write-edits","idempotent-witness-2pc-writes"]},"title":{"en":"Writing call tests (`test/cases/answer-writes.mjs`): the members of change, keep and undo, and the envelope of a writing call as the call leaves the folder.","fr":"Tests des appels qui écrivent (`test/cases/answer-writes.mjs`): les membres de change, keep et undo, et l'enveloppe d'un appel qui écrit telle que l'appel laisse le dossier."}}
// The results of `change`, `keep` and `undo` in the form of Part 1 of the program text (I.5.7, I.5.8, I.5.9): every
// member of their tables in order and no other, the reach block and the trust list of `change`, the head lines
// `since:` and `trust:`, the remarks of a writing call as head entries, the reasons of a path not placed, and the
// envelope of a writing call, which describes the folder as the call leaves it (I.4.1).

import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { agreeFolder, createSuite, runBase, useHermeticGit } from '../lib/harness.mjs';
import { formProblem, hut } from '../lib/part1.mjs';
import { placingLeft, remarkEntries } from '../../src/ops/forms/keep.mjs';
import { witnessForm } from '../../src/core/witness.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'ANSWER WRITES', source: new URL(import.meta.url), declares: /^await test\(/gm });

const run = (/** @type {string} */ dir, /** @type {string[]} */ args, /** @type {string | undefined} */ input = undefined) => runBase(['-C', dir, ...args], input === undefined ? {} : { input });
const said = (/** @type {any} */ r) => `exit ${r.status}: ${(r.stdout + r.stderr).trim().split('\n').slice(0, 6).join(' | ')}`;
/** @returns {any} */
const json = (/** @type {string} */ dir, /** @type {string[]} */ args, /** @type {string | undefined} */ input = undefined) => {
  const r = run(dir, ['--json', ...args], input);
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`base --json ${args.join(' ')} gave no envelope: ${said(r)}`);
  }
};
const edit = (/** @type {string} */ dir, /** @type {string} */ path, /** @type {(t: string) => string} */ fn) => writeFileSync(join(dir, path), fn(readFileSync(join(dir, path), 'utf8')));
const RULE = 'reception#when-a-price-is-quoted-to-a-group';
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

await test('change on the hut: the members of I.5.7 in order, waits an empty list, columns empty, a first agreement that names its tool', () => {
  const dir = hut();
  const env = json(dir, ['change']);
  assert.equal(env.exit, 0);
  assert.equal(formProblem('change', env.result), null, formProblem('change', env.result) ?? '');
  assert.deepEqual(env.result.waits, [], 'waits is not an empty list where the proposal waits nowhere');
  assert.equal(env.columns, undefined, 'Form 3 omits columns');
  assert.equal(env.result.case, 'first agreement');
  assert.deepEqual(env.result.agreement.tools, [{ address: 'reception/booking#tool-quote', effect: 'unknown', files: 1, bytes: 10 }], 'the agreement list names no tool, or not with its effect and code closure');
  assert.deepEqual(env.result.references, { rewritten: 0, broken: [], not_followed: [] });
  assert.ok(!env.head.some((/** @type {any} */ h) => h.id === 'since'), 'a print with no agreed state carries since:');
  const text = run(dir, ['change']);
  assert.match(text.stdout, /^first agreement$/m, said(text));
  assert.match(text.stdout, /^ {2}tool: reception\/booking#tool-quote {2}effect: unknown {2}code: 1 file, 10 bytes$/m, `the text form names no tool: ${said(text)}`);
  assert.ok(!/agreed set:/.test(text.stdout), 'the text form prints the label agreed set:, which has no row in lines.tsv');
});

await test('change of a rule in the agreed hut: since: is a head line, things.changed its lines, files and needs counted', () => {
  const dir = hut({ agreed: true });
  edit(dir, 'reception/AGENTS.md', (t) => `${t}Count the children apart.\n`);
  const env = json(dir, ['change']);
  assert.equal(formProblem('change', env.result), null, formProblem('change', env.result) ?? '');
  const since = env.head.find((/** @type {any} */ h) => h.id === 'since');
  assert.ok(since, `no head entry since: ${JSON.stringify(env.head)}`);
  assert.equal(since.label, 'since:');
  assert.equal(since.text, null);
  assert.match(since.arguments[0], DATE_TIME, `the argument of since: is no date-time to the second: ${since.arguments[0]}`);
  assert.deepEqual(env.result.things.changed, [{ address: RULE, label: 'rule', title: 'When a price is quoted to a group', removed: [], added: ['Count the children apart.'] }]);
  assert.deepEqual(env.result.files, [{ path: 'reception/AGENTS.md', added: 1, removed: 0 }]);
  assert.ok(env.result.needs.some((/** @type {any} */ n) => n.x === 'reception/booking' && n.records === 1), `the need of reception/booking and its record are not counted: ${JSON.stringify(env.result.needs)}`);
  assert.deepEqual(env.result.reach, [], 'a line added to a rule changes no delivery');
  const text = run(dir, ['change']);
  assert.match(text.stdout, /^since: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/m, said(text));
  assert.match(text.stdout, /^~ rule {2}"When a price is quoted to a group" {2}in reception\n {4}\+ Count the children apart\.$/m, `the changed rule is not printed in the form of the design: ${said(text)}`);
  assert.match(text.stdout, /^reaches nothing else$/m, said(text));
  // The record of the walking club was made under the need that changes: a notice, which the ratchet never stops.
  assert.match(text.stdout, /^\+ journal\.md#stay-of-the-walking-club: N401 /m, said(text));
  assert.ok(!/^ {2}repair:/m.test(text.stdout), `a notice is printed with a repair: ${said(text)}`);
  assert.deepEqual(env.result.findings.gained.map((/** @type {any} */ f) => [f.place, f.code, f.ways ?? null]), [['journal.md#stay-of-the-walking-club', 'N401', null]]);
});

await test('change that removes Adopts: lists the trust differences and the rules lost, with the head line trust:', () => {
  const dir = hut({ agreed: true });
  edit(dir, 'AGENTS.md', (t) => t.replace('Adopts: shared/safety\n', ''));
  const env = json(dir, ['change']);
  assert.equal(formProblem('change', env.result), null, formProblem('change', env.result) ?? '');
  const classes = env.result.trust.map((/** @type {any} */ t) => t.class);
  assert.deepEqual(classes, ['rule-lost', 'rule-lost', 'rule-lost', 'adopts-removed'], JSON.stringify(env.result.trust));
  assert.ok(env.result.trust.every((/** @type {any} */ t) => typeof t.text === 'string' && t.text.length > 0), 'a trust entry has no sentence');
  const trust = env.head.find((/** @type {any} */ h) => h.id === 'trust');
  assert.deepEqual(trust && { label: trust.label, arguments: trust.arguments }, { label: 'trust:', arguments: ['4'] });
  assert.ok(env.head.findIndex((/** @type {any} */ h) => h.id === 'since') < env.head.findIndex((/** @type {any} */ h) => h.id === 'trust'), 'since: does not stand before trust: in the head (I.4.2, rows 15 and 16)');
  assert.deepEqual(env.result.reach.map((/** @type {any} */ e) => [e.x, e.gained, e.lost]), [
    ['.', [], ['shared/safety#when-someone-is-hurt']],
    ['reception', [], ['shared/safety#when-someone-is-hurt']],
    ['reception/booking', [], ['shared/safety#when-someone-is-hurt']],
  ]);
});

await test('change that adds a rule, lowers an effect, retitles a rule and adds an example line: added with its reach, trust, moved, examples', () => {
  const dir = hut({ agreed: true });
  edit(dir, 'reception/AGENTS.md', (t) => `${t.replace('### When a price is quoted to a group', '### When a group asks a price')}\n### When a school books\n\nAsk for the teacher in charge.\n`);
  edit(dir, 'reception/booking/SKILL.md', (t) => t.replace('Script: quote.py\n', 'Script: quote.py\nEffect: (none)\n'));
  edit(dir, 'reception/examples.md', (t) => `${t}- eight people in May => booking\n`);
  const env = json(dir, ['change']);
  const r = env.result;
  assert.equal(formProblem('change', r), null, formProblem('change', r) ?? '');
  assert.deepEqual(r.things.added.map((/** @type {any} */ x) => [x.address, x.label, x.title, x.reaches]), [['reception#when-a-school-books', 'rule', 'When a school books', ['reception', 'reception/booking']]]);
  assert.match(r.things.added[0].text, /Ask for the teacher in charge\./);
  assert.deepEqual(r.things.moved, [{ from: RULE, to: 'reception#when-a-group-asks-a-price' }]);
  assert.deepEqual(r.things.examples_added, ['- eight people in May => booking']);
  assert.ok(r.trust.some((/** @type {any} */ t) => t.class === 'effect-lowered'), `no effect-lowered: ${JSON.stringify(r.trust)}`);
  const text = run(dir, ['change']);
  assert.match(text.stdout, /^\+ rule {2}"When a school books" {2}in reception\n {4}### When a school books\n/m, said(text));
  assert.match(text.stdout, /^reaches: reception, reception\/booking$/m, said(text));
  assert.match(text.stdout, /^\+ example line {2}- eight people in May => booking$/m, said(text));
});

// `attest` stands outside the chain of levels, above every other: taking it away lets a call run with no person at a
// terminal, which widens what can happen without a new yes.
await test('change that takes (attest) away from an Effect: line, to any other level, gives one effect-lowered; putting it back gives none', () => {
  const dir = hut({ agreed: true });
  const skill = 'reception/booking/SKILL.md';
  const effect = (/** @type {string} */ mark) => `Effect: hut.quote${mark}: sends the quote to the group\n`;
  edit(dir, skill, (t) => t.replace('Script: quote.py\n', `Script: quote.py\n${effect(' (attest)')}`));
  agreeFolder(dir);
  const agreed = readFileSync(join(dir, skill), 'utf8');
  const lowered = (/** @type {any} */ r) => r.trust.filter((/** @type {any} */ t) => t.class === 'effect-lowered');
  for (const mark of [' (none)', ' (read)', ' (local)', '', ' (idempotent)']) {
    writeFileSync(join(dir, skill), agreed.replace(effect(' (attest)'), effect(mark)));
    const r = json(dir, ['change']).result;
    assert.equal(lowered(r).length, 1, `attest to${mark || ' external'}: ${JSON.stringify(r.trust)}`);
  }
  writeFileSync(join(dir, skill), agreed.replace(effect(' (attest)'), effect('')));
  agreeFolder(dir);
  writeFileSync(join(dir, skill), agreed);
  const raised = json(dir, ['change']).result;
  assert.deepEqual(lowered(raised), [], `external to attest: ${JSON.stringify(raised.trust)}`);
});

await test('change --from a facts text: the members of I.5.7, no witness, no lines of a thing', () => {
  const dir = hut({ agreed: true });
  const facts = join(dir, '.before.facts');
  writeFileSync(facts, run(dir, ['facts']).stdout);
  edit(dir, 'reception/AGENTS.md', (t) => `${t}One more line.\n`);
  const env = json(dir, ['change', '--from', `facts:${facts}`]);
  assert.equal(formProblem('change', env.result), null, formProblem('change', env.result) ?? '');
  assert.equal(env.result.witness, null);
  assert.deepEqual(env.result.things.changed, []);
  assert.deepEqual(env.result.files, []);
  assert.equal(env.result.patch, null);
});

await test('keep: the members of I.5.8 and no other; its envelope describes the folder as the keep leaves it', () => {
  const dir = hut({ agreed: true });
  const c = json(dir, ['change', '--put', 'notes.md'], '# Notes\n\nA note.\n');
  assert.ok(c.result.witness, JSON.stringify(c.result));
  assert.deepEqual(c.result.waits, ['.proposed/notes.md.txt'], 'a text given on standard input does not wait under .proposed/');
  const k = json(dir, ['keep', c.result.witness, '--put', 'notes.md=.proposed/notes.md.txt']);
  assert.equal(k.exit, 0, JSON.stringify(k.refusal));
  assert.equal(formProblem('keep', k.result), null, formProblem('keep', k.result) ?? '');
  assert.equal(k.result.outcome, 'kept');
  assert.equal(k.result.proposal_files_removed, 1);
  const after = json(dir, ['facts', 'state']);
  assert.equal(k.digest, after.digest, 'the digest of the envelope of keep is not that of the folder it leaves');
  const again = json(dir, ['keep', c.result.witness, '--put', 'notes.md=.proposed/notes.md.txt']);
  assert.equal(formProblem('keep', again.result), null, formProblem('keep', again.result) ?? '');
});

await test('undo: the members of I.5.9 for a return, a listing and a drop; the envelope describes the folder it leaves; entries call is an array', () => {
  const dir = hut({ agreed: true });
  edit(dir, 'reception/AGENTS.md', (t) => `${t}A line to take back.\n`);
  const c = json(dir, ['change']);
  const u = json(dir, ['undo', c.result.witness]);
  assert.equal(u.exit, 0, JSON.stringify(u.refusal));
  assert.equal(formProblem('undo', u.result), null, formProblem('undo', u.result) ?? '');
  assert.equal(u.result.outcome, 'returned');
  assert.equal(u.result.witness, c.result.witness);
  assert.deepEqual(u.result.returned, ['reception/AGENTS.md']);
  assert.equal(u.result.entries, null);
  assert.equal(u.digest, json(dir, ['facts', 'state']).digest, 'the digest of the envelope of undo is not that of the folder it leaves');
  const list = json(dir, ['undo', '--list']);
  assert.equal(formProblem('undo', list.result), null, formProblem('undo', list.result) ?? '');
  assert.equal(list.result.outcome, null);
  assert.equal(list.result.entries.length, 1, JSON.stringify(list.result.entries));
  const [entry] = list.result.entries;
  assert.deepEqual(Object.keys(entry), ['date', 'path', 'size', 'call']);
  assert.match(entry.date, DATE_TIME, `the date of an entry is no date-time of RFC 3339 in UTC: ${entry.date}`);
  assert.ok(Array.isArray(entry.call) && entry.call[0] === 'change' && entry.call[1] === '--put' && entry.call[2].startsWith('reception/AGENTS.md='), `call is not ["change", "--put", "<path>=<file>"]: ${JSON.stringify(entry.call)}`);
  const drop = json(dir, ['undo', '--drop', '2999-01-01']);
  assert.equal(formProblem('undo', drop.result), null, formProblem('undo', drop.result) ?? '');
  assert.match(drop.result.witness, witnessForm('d3'));
});

await test('the reasons of a path not placed are the three of the placing routine; a link keeps the real path written', () => {
  assert.deepEqual(placingLeft([
    { path: 'b.md', reason: 'agreed bytes missing' },
    { path: 'a.md', reason: 'moved to the undone store' },
    { path: 'c.md', reason: 'put back' },
    { path: 'd.md', reason: 'link on the path, written at /elsewhere/d.md' },
    { path: 'e.md', reason: 'changed during keep' },
    { path: 'e.md', reason: 'moved to the undone store' },
    { path: 'f.md', reason: 'blocked by another program' },
  ]), [
    { path: 'b.md', reason: 'changed during keep' },
    { path: 'c.md', reason: 'changed during keep' },
    { path: 'd.md', reason: 'link on the path, written at /elsewhere/d.md' },
    { path: 'e.md', reason: 'changed during keep' },
    { path: 'f.md', reason: 'blocked by another program' },
  ]);
  assert.throws(() => placingLeft([{ path: 'x', reason: 'lost' }]), /no reason of the placing routine/);
});

await test('the remarks of a writing call are head entries of rows of lines.tsv, the finish of an interrupted keep first', () => {
  assert.deepEqual(remarkEntries({ witness: `v3:${'0123456789abcdef'.repeat(4)}`, placed: 2 }, ['kept state not verified: sync', 'the git index was not updated: git update-index --refresh']), [
    { id: 'finished-an-interrupted-keep', label: 'finished an interrupted keep:', arguments: [`v3:${'0123456789abcdef'.repeat(4)}`, '2'], text: null },
    { id: 'kept-state-not-verified', label: 'kept state not verified:', arguments: ['sync'], text: null },
    { id: 'the-git-index-was-not-updated', label: 'the git index was not updated', arguments: ['git update-index --refresh'], text: null },
  ]);
  assert.throws(() => remarkEntries(null, ['something else']), /no row of lines\.tsv/);
});

finish();
