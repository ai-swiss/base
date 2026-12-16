#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["sound-incremental-verification"]},"title":{"en":"Answer form tests (`test/cases/answer-members.mjs`): the members of each answer in the order of the interface text, the state lines and the refusals with their next ids.","fr":"Tests de la forme des réponses (`test/cases/answer-members.mjs`): les membres de chaque réponse dans l'ordre du texte de l'interface, les lignes d'état et les refus avec leurs identifiants next."}}
// The forms of the answers that every operation shares (Part 1 of the program text, I.3.3, I.3.4, I.4.1 to I.4.4,
// I.5.5): the state in force as a state reference, the state lines and remarks of the head on every operation and on
// a non-answer, the `next:` ids of refusals and their calls, the member `hint`, and the result of `check`. Each case
// plays the hut of Part 1 (I.1).

import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_ROOT, createSuite, runBase, useHermeticGit } from '../lib/harness.mjs';
import { formProblem, hut } from '../lib/part1.mjs';
import { WITNESS_DIGITS } from '../../src/core/witness.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'ANSWER MEMBERS', source: new URL(import.meta.url), declares: /^await test\(/gm });

/**
 * The envelope of a call, with its exit; `env` adds variables (another user's configuration directory).
 * @param {string} dir @param {string[]} args @param {{ env?: Record<string, string>, input?: string }} [opts]
 */
function json(dir, args, { env, input } = {}) {
  const r = runBase(['--json', '-C', dir, ...args], { env, input });
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`base ${args.join(' ')} on ${dir} gave no JSON: exit ${r.status}: ${r.stdout}${r.stderr}`);
  }
}
const ids = (/** @type {any} */ env) => env.head.map((/** @type {any} */ h) => h.id);
// The ids of data/lines.tsv in the region state: the state lines, apart from the remarks of check on the folder (the hut
// of Part 1 holds no kernel, so check also remarks no kernel found).
const STATE_LINE_IDS = new Set(readFileSync(join(REPO_ROOT, 'data', 'lines.tsv'), 'utf8').split('\n').map((l) => l.split('\t')).filter((c) => c[2] === 'state').map((c) => c[0]));
const stateIds = (/** @type {any} */ env) => ids(env).filter((/** @type {string} */ id) => STATE_LINE_IDS.has(id));
const nextIds = (/** @type {any} */ env) => env.next.map((/** @type {any} */ n) => n.id);
const said = (/** @type {any} */ env) => JSON.stringify({ exit: env.exit, refusal: env.refusal, head: env.head, next: env.next, result: env.result }).slice(0, 1500);
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** A fresh configuration directory: the user record of another user, so that the hut is met for the first time. */
function otherUser() {
  const home = mkdtempSync(join(tmpdir(), 'base-answer-user-'));
  process.once('exit', () => rmSync(home, { recursive: true, force: true }));
  mkdirSync(join(home, '.config', 'base'), { recursive: true });
  return { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), APPDATA: join(home, '.config') };
}

await test('--state in-force names E: check and facts answer on the agreed bytes, with source disk (I.3.3)', () => {
  const dir = hut({ agreed: true });
  const agreed = json(dir, ['facts', 'state']);
  appendFileSync(join(dir, 'reception', 'AGENTS.md'), '\nA line nobody agreed.\n');
  const disk = json(dir, ['facts', 'state']);
  assert.notEqual(disk.digest, agreed.digest, 'the edit does not move the state digest of the disk');
  for (const op of [['facts', 'state'], ['check']]) {
    const e = json(dir, [...op, '--state', 'in-force']);
    assert.equal(e.refusal, null, `${op[0]} --state in-force is refused: ${said(e)}`);
    assert.equal(e.source, 'disk', `${op[0]} --state in-force: source`);
    assert.equal(e.digest, agreed.digest, `${op[0]} --state in-force answers on the disk, not on E: ${said(e)}`);
  }
});

await test('check gives the members of I.5.5 in their order: partial always, findings with seven columns, no hint', () => {
  const dir = hut({ agreed: true });
  const c = json(dir, ['check']);
  assert.equal(formProblem('check', c.result), null, formProblem('check', c.result) ?? '');
  assert.deepEqual(c.result.partial, { out: 0, gaps: 0, sound: c.result.partial.sound }, `partial: ${JSON.stringify(c.result.partial)}`);
  assert.ok(c.result.partial.sound > 0, 'the hut has sound things');
  assert.equal(c.columns, undefined);
  for (const f of c.result.findings) assert.equal(Object.keys(f).length, 7, `a finding of check has not seven members: ${JSON.stringify(f)}`);
  const notice = c.result.findings.find((/** @type {any} */ f) => f.code.startsWith('N'));
  assert.deepEqual([notice.ways, notice.parts, notice.repair], [null, null, null], 'a notice has three null');
  // An error with its reach: a broken link in a rule of the root.
  appendFileSync(join(dir, 'AGENTS.md'), '\n### When a link is broken\n\nRead [this](nowhere.md).\n');
  const e = json(dir, ['check']);
  assert.equal(formProblem('check', e.result), null, formProblem('check', e.result) ?? '');
  const err = e.result.findings.find((/** @type {any} */ f) => f.code.startsWith('E'));
  assert.ok(err, `an error finding is expected: ${said(e)}`);
  assert.equal(typeof err.ways, 'number');
  assert.equal(typeof err.parts, 'number');
  assert.equal(typeof err.repair, 'string');
});

await test('check and facts read the agreed state: not yet agreed, unreadable, none, each with its id and call (I.3.4, I.4.2)', () => {
  const dir = hut({ agreed: true });
  appendFileSync(join(dir, 'reception', 'AGENTS.md'), '\nA line nobody agreed.\n');
  for (const op of [['check'], ['facts', 'state'], ['change'], ['find', 'deposit']]) {
    const e = json(dir, op);
    const h = e.head.find((/** @type {any} */ x) => x.id === 'not-yet-agreed');
    assert.ok(h, `${op[0]}: no head line not-yet-agreed: ${said(e)}`);
    assert.equal(h.label, 'not yet agreed:', `${op[0]}: the label of the row, as lines.tsv writes it`);
    assert.equal(h.arguments[0], '1', `${op[0]}: the number of files`);
    assert.equal(h.arguments[1], 'reception/AGENTS.md', `${op[0]}: the first three paths`);
    assert.match(h.arguments[2], DATE_TIME, `${op[0]}: the newest modification time, a date-time to the second`);
    assert.equal(h.arguments.length, 3, `${op[0]}: the file is this user's: no owner`);
    assert.equal(typeof h.text, 'string', `${op[0]}: a state line has its plain sentence`);
    const n = e.next.find((/** @type {any} */ x) => x.id === 'not-agreed');
    assert.ok(n, `${op[0]}: no next: id not-agreed: ${said(e)}`);
    assert.deepEqual(n.call, ['change'], `${op[0]}: the call of not-agreed`);
  }
  const none = hut();
  for (const op of [['check'], ['facts', 'state']]) {
    const e = json(none, op);
    assert.deepEqual(stateIds(e), ['no-agreed-state'], `${op[0]} with no agreed state: ${said(e)}`);
    assert.deepEqual(e.head[0].label, 'no agreed state yet');
    assert.deepEqual(e.next.find((/** @type {any} */ x) => x.id === 'not-agreed')?.call, ['change'], `${op[0]}: the call of not-agreed`);
  }
  writeFileSync(join(dir, '.base', 'kept'), 'no manifest\n');
  for (const op of [['check'], ['facts', 'state'], ['change']]) {
    const e = json(dir, op);
    assert.equal(e.head[0]?.id, 'agreed-state-unreadable', `${op[0]} on an unreadable agreed state: ${said(e)}`);
    assert.equal(e.head[0].label, 'agreed state unreadable:');
    assert.equal(e.head[0].arguments.length, 1, 'the cause');
  }
});

await test('a non-answer carries the state lines that hold; another refusal carries none (I.4.2)', () => {
  const dir = hut({ agreed: true });
  writeFileSync(join(dir, '.base', 'kept'), 'no manifest\n');
  const e = json(dir, ['find', 'deposit']);
  assert.deepEqual([e.refusal?.code, e.refusal?.cause], ['R03', 'agreed state unreadable'], said(e));
  assert.deepEqual(ids(e), ['agreed-state-unreadable'], `the non-answer carries its state line: ${said(e)}`);
  assert.deepEqual(nextIds(e), ['not-agreed'], 'a non-answer carries the id of its row and no other');
  const k = json(dir, ['keep', `v3:${'0'.repeat(WITNESS_DIGITS)}`]);
  assert.notEqual(k.refusal, null);
  assert.deepEqual(k.head, [], `a refusal that is no non-answer carries no head line: ${said(k)}`);
});

await test('a lock left stands as busy on every operation, a placing to finish as placing-incomplete (I.3.8, I.4.2)', () => {
  const dir = hut({ agreed: true });
  writeFileSync(join(dir, '.base', 'kept.lock'), 'host 1 2026-12-04T00:00:00Z\n');
  for (const op of [['check'], ['facts', 'state'], ['change'], ['at', 'reception'], ['undo', '--list']]) {
    const e = json(dir, op);
    const h = e.head.find((/** @type {any} */ x) => x.id === 'busy');
    assert.ok(h, `${op[0]}: no head line busy: ${said(e)}`);
    assert.equal(h.label, 'busy:');
    assert.equal(h.arguments.length, 1, 'the lock file');
    assert.ok(h.arguments[0].endsWith('kept.lock'), h.arguments[0]);
  }
  rmSync(join(dir, '.base', 'kept.lock'));
  mkdirSync(join(dir, '.base', 'aside'), { recursive: true });
  writeFileSync(join(dir, '.base', 'aside', 'fix.t1.o.notes.md'), 'left\n');
  for (const op of [['check'], ['change'], ['find', 'deposit']]) {
    const e = json(dir, op);
    assert.ok(ids(e).includes('placing-incomplete'), `${op[0]}: no head line placing-incomplete: ${said(e)}`);
  }
});

await test('a file of .proposed/ in a root this user has not met is not counted as a waiting proposal, and the program says nothing of who wrote it (I.5.7)', () => {
  const dir = hut({ agreed: true });
  mkdirSync(join(dir, '.proposed', 'reception'), { recursive: true });
  writeFileSync(join(dir, '.proposed', 'reception', 'AGENTS.md.txt'), '# Reception\n');
  const mine = json(dir, ['check']);
  assert.ok(nextIds(mine).includes('proposal-waiting'), `this user's waiting text is a proposal: ${said(mine)}`);
  assert.ok(!ids(mine).includes('not-a-waiting-proposal'), said(mine));
  const env = otherUser();
  for (const op of [['check'], ['find', 'deposit'], ['change']]) {
    const e = json(dir, op, { env });
    const h = e.head.filter((/** @type {any} */ x) => x.id === 'not-a-waiting-proposal');
    assert.equal(h.length, 1, `${op[0]}: one line not-a-waiting-proposal per file: ${said(e)}`);
    assert.deepEqual(h[0].arguments, ['.proposed/reception/AGENTS.md.txt']);
    assert.ok(nextIds(e).includes('not-a-waiting-proposal'), `${op[0]}: the id of that name`);
    assert.ok(!nextIds(e).includes('proposal-waiting'), `${op[0]}: never a waiting proposal: ${said(e)}`);
  }
  const f = json(dir, ['find', 'deposit'], { env });
  assert.equal(f.head[0].id, 'first-meeting', 'the first meeting stands first');
  assert.deepEqual(f.next.find((/** @type {any} */ x) => x.id === 'first-meeting')?.call, ['change'], 'the call of first-meeting');
});

// The line proposal-waiting carries one call; the member proposals of check carries every form that waits, so a
// page that draws one line per form misses none (program 5.11).
await test('check names every waiting form in its member proposals: the texts in one call, then each edits file; the line proposal-waiting holds the first', () => {
  const dir = hut({ agreed: true });
  mkdirSync(join(dir, '.proposed'), { recursive: true });
  writeFileSync(join(dir, '.proposed', 'AGENTS.md.txt'), '# Hut\n');
  writeFileSync(join(dir, '.proposed', 'b.edits'), '["set","reception/group-booking","Due","2027-06-01"]\n');
  writeFileSync(join(dir, '.proposed', 'a.edits'), '["set","reception/group-booking","Due","2027-06-02"]\n');
  const e = json(dir, ['check']);
  const forms = [['change', '--put', 'AGENTS.md=.proposed/AGENTS.md.txt'], ['change', '--edits', '.proposed/a.edits'], ['change', '--edits', '.proposed/b.edits']];
  assert.deepEqual(e.result.proposals, forms, `the forms that wait: ${said(e)}`);
  assert.deepEqual(e.next.find((/** @type {any} */ n) => n.id === 'proposal-waiting')?.call, forms[0], 'the call of proposal-waiting');
  rmSync(join(dir, '.proposed'), { recursive: true });
  assert.deepEqual(json(dir, ['check']).result.proposals, [], 'nothing waits');
});

await test('every refusal of change, keep and run carries its id, R01 and R02 included; no refusal holds both an id and a hint (I.4.3, I.4.4)', () => {
  const dir = hut({ agreed: true });
  const k = json(dir, ['keep', 'xyz']);
  assert.deepEqual([k.refusal?.code, k.refusal?.cause], ['R01', 'form'], said(k));
  assert.deepEqual(nextIds(k), ['keep-refused'], `keep refused R01: ${said(k)}`);
  assert.equal(k.result, null, 'no hint beside the id');
  const c = json(dir, ['change', '--put', 'a\\b.md='], {});
  assert.deepEqual([c.refusal?.code, c.refusal?.cause], ['R01', 'form'], said(c));
  assert.deepEqual(nextIds(c), ['change-stopped'], `change refused R01: ${said(c)}`);
  assert.equal(c.result, null, 'no hint beside the id');
  const r = json(dir, ['run', 'nothing/here']);
  assert.deepEqual([r.refusal?.code, r.refusal?.cause], ['R02', 'names nothing'], said(r));
  assert.deepEqual(nextIds(r), ['run-refused'], `run refused R02: ${said(r)}`);
  assert.equal(r.result, null, 'no hint beside the id');
  writeFileSync(join(dir, '.base', 'kept.lock'), 'host 1 2026-12-04T00:00:00Z\n');
  appendFileSync(join(dir, 'reception', 'AGENTS.md'), '\nA line.\n');
  rmSync(join(dir, '.base', 'kept.lock'));
  const w = json(dir, ['change']).result.witness;
  writeFileSync(join(dir, '.base', 'kept.lock'), 'host 1 2026-12-04T00:00:00Z\n');
  const cfg = join(mkdtempSync(join(tmpdir(), 'base-answer-cfg-')), 'config.json');
  writeFileSync(cfg, JSON.stringify({ lock_time_limit: 1 }));
  const busy = json(dir, ['--config', cfg, 'keep', w]);
  assert.deepEqual([busy.refusal?.code, busy.refusal?.cause], ['R05', 'busy'], said(busy));
  assert.deepEqual(nextIds(busy), ['keep-refused'], said(busy));
  assert.equal(busy.result, null, `a refusal with an id holds no hint: ${said(busy)}`);
  // A refusal of another operation carries no entry, and a hint only where the product has one.
  const a = json(dir, ['at', 'nowhere/at/all']);
  assert.deepEqual(a.next, [], said(a));
  const u = json(dir, ['chek']);
  assert.deepEqual(u.next, [], said(u));
});

await test('the calls of change-stopped and undo-done (I.4.3)', () => {
  const dir = hut({ agreed: true });
  // A print with no argument that keep would refuse: a new error finding.
  appendFileSync(join(dir, 'AGENTS.md'), '\n### When a link is broken\n\nRead [this](nowhere.md).\n');
  const c = json(dir, ['change']);
  assert.equal(c.exit, 0, said(c));
  assert.ok(c.result.witness, said(c));
  const stopped = c.next.find((/** @type {any} */ n) => n.id === 'change-stopped');
  assert.ok(stopped, `change-stopped: ${said(c)}`);
  assert.deepEqual(stopped.call, ['undo', c.result.witness], `the call of change-stopped after a print with no argument: ${said(c)}`);
  const u = json(dir, ['undo', c.result.witness]);
  assert.equal(u.result?.outcome, 'returned', said(u));
  assert.deepEqual(u.next.find((/** @type {any} */ n) => n.id === 'undo-done')?.call, ['undo', '--list'], `the call of undo-done: ${said(u)}`);
});

await test('a refusal with no id and no hint has the result null (I.4.4)', () => {
  const dir = hut({ agreed: true });
  const e = json(dir, ['find', 'deposit', '--limit', '0']);
  assert.deepEqual([e.refusal?.code, e.refusal?.cause], ['R01', 'form'], said(e));
  assert.ok(e.result === null || typeof e.result.hint === 'string', `the result is {hint: <sentence>} or null: ${said(e)}`);
  // R02 `names nothing` of `find --part`: the parts near it stand in the hint, never in a member `near`.
  const p = json(dir, ['find', 'deposit', '--part', 'recepton']);
  assert.deepEqual([p.refusal?.code, p.refusal?.cause], ['R02', 'names nothing'], said(p));
  assert.ok(p.result === null || Object.keys(p.result).join() === 'hint', `no member near: ${said(p)}`);
  const t = json(dir, ['why', 'a', 'b', 'c']);
  assert.deepEqual([t.refusal?.code, t.refusal?.cause], ['R01', 'too many'], said(t));
  assert.ok(t.result === null || (Object.keys(t.result).join() === 'hint' && typeof t.result.hint === 'string'), `never {hint: null}: ${said(t)}`);
});

await test('on a first meeting a path that differs from K is out with the cause in place of a code, and the state line counts it (I.3.4 case 4, I.4.2 row 4, I.5.1)', () => {
  const dir = hut({ agreed: true });
  appendFileSync(join(dir, 'reception', 'AGENTS.md'), '\nA line agreed nowhere.\n');
  const env = otherUser();
  const a = json(dir, ['at', 'reception/booking'], { env });
  const fm = a.head.find((/** @type {any} */ h) => h.id === 'first-meeting');
  assert.deepEqual(fm?.arguments, ['1'], `the count of agreed paths that differ: ${said(a)}`);
  const gaps = a.result?.gaps ?? [];
  assert.ok(gaps.some((/** @type {any} */ g) => g.code === 'agreed elsewhere, not met here' && g.place === 'reception/AGENTS.md'), `the cause stands in place of the code: ${said(a)}`);
  assert.ok(!JSON.stringify(a).includes('E101'), `no code of an unreadable entry is printed for it: ${said(a)}`);
  const f = json(dir, ['find', 'deposit'], { env });
  assert.equal(f.exit, 0, `no lookup is declined for a first meeting: ${said(f)}`);
});

await finish();
