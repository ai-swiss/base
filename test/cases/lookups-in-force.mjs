#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["exact-lookup","deterministic-delivery-walk"]},"title":{"en":"Lookup tests (`test/cases/lookups-in-force.mjs`): answers on the state in force, `--state in-force`, the block proposed, not in force, and hints.","fr":"Tests des consultations (`test/cases/lookups-in-force.mjs`): les réponses sur l'état en vigueur, `--state in-force`, le bloc proposé, pas en vigueur, et les indications."}}
// The answers of the lookups in the form of Part 1 of the program text: the members of `find` (I.5.2), `at` (I.5.3)
// and `why` (I.5.4) in their order with their `columns`, the texts of the disk that are not in force (`proposed`,
// I.7 law 7), the head lines and the `next:` id of a partial state (I.5.1, I.4.2 row 12), and the result of R02
// `names nothing` (I.4.4). Each case plays the hut of Part 1 (I.1).

import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { createSuite, runBase, useHermeticGit } from '../lib/harness.mjs';
import { formProblem, hut } from '../lib/part1.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'LOOKUPS IN FORCE', source: new URL(import.meta.url), declares: /^await test\(/gm });

/** The envelope of a call. */
function json(/** @type {string} */ dir, /** @type {string[]} */ args) {
  const r = runBase(['--json', '-C', dir, ...args]);
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`base ${args.join(' ')} on ${dir} gave no JSON: exit ${r.status}: ${r.stdout}${r.stderr}`);
  }
}
const said = (/** @type {any} */ env) => JSON.stringify({ exit: env.exit, refusal: env.refusal, head: env.head, next: env.next, result: env.result, columns: env.columns }).slice(0, 1500);
const form = (/** @type {string} */ op, /** @type {any} */ env) => assert.equal(formProblem(op, env.result), null, `${formProblem(op, env.result)}\n${said(env)}`);

/** The hut with a fault in the face of reception (E230): reception is out, and every thing below it has a gap. */
function partialHut() {
  const dir = hut();
  const face = join(dir, 'reception', 'AGENTS.md');
  writeFileSync(face, `Text before the title.\n${readFileSync(face, 'utf8')}`);
  return dir;
}

await test('find gives the members of I.5.2 in their order, with columns for its lists of arrays and no other (defect 14)', () => {
  const dir = hut({ agreed: true });
  for (const args of [['find', 'deposit', '--exact'], ['find', 'deposit'], ['find', '--kind', 'tool']]) {
    const e = json(dir, args);
    assert.equal(e.exit, 0, said(e));
    form('find', e);
    assert.equal(e.columns, undefined, said(e));
  }
});

await test('at on a way of working gives the members of I.5.3: label, title, when, file, tools, walk as objects (defect 15)', () => {
  const dir = hut({ agreed: true });
  const e = json(dir, ['at', 'reception/booking']);
  assert.equal(e.exit, 0, said(e));
  form('at', e);
  const r = e.result;
  assert.deepEqual([r.address, r.label, r.title, r.when, r.file, r.file_label], ['reception/booking', 'way of working', 'Booking', 'A group asks for beds: club or school.', 'reception/booking/SKILL.md', null]);
  assert.equal(e.columns, undefined);
  assert.deepEqual(r.tools, [{ address: 'reception/booking#tool-quote', inputs: [{ name: 'nights', type: 'whole number' }], effect: 'unknown', run: ['run', 'reception/booking#tool-quote', 'nights='] }]);
  assert.deepEqual(r.uses, [{ target: 'prices.md#deposit[club,12]', label: 'table' }, { target: 'reception/booking/quote.py', label: 'information' }]);
  assert.deepEqual(r.delivered.map((d) => d.rule), ['reception#when-a-price-is-quoted-to-a-group', 'shared/safety#when-someone-is-hurt']);
  for (const s of r.walk) assert.deepEqual(Object.keys(s), ['step', 'label', 'address', 'file', 'lines', 'bytes', 'note'], JSON.stringify(s));
  assert.deepEqual(r.walk.map((s) => s.address).slice(0, 5), ['.', '.#when-a-price-is-quoted', 'reception', 'reception#when-a-price-is-quoted-to-a-group', 'reception/booking'], 'the walk reads each face and its rules from the root down, then the way of working');
  assert.deepEqual(r.read_not_delivered, [{ rule: '.#when-a-price-is-quoted', cause: 'replaced by reception#when-a-price-is-quoted-to-a-group' }]);
  assert.deepEqual(r.delivered_from_beside, [{ rule: 'shared/safety#when-someone-is-hurt', reason: 'adopted by .' }]);
  assert.deepEqual(r.texts.map((t) => t.address).slice(0, 3), ['reception/booking', 'reception#when-a-price-is-quoted-to-a-group', 'shared/safety#when-someone-is-hurt'], 'the way of working, then its rules in the order of the delivered lines');
  assert.equal(r.page, null);
  assert.equal(r.rules, null);
});

await test('at on a part gives its page, none where no view is declared, and no texts, --body its rules in force, and no member know-how (defect 15)', () => {
  const dir = hut({ agreed: true });
  const e = json(dir, ['at', 'reception']);
  form('at', e);
  assert.equal(e.result.label, 'part');
  assert.equal(e.result.title, 'Reception');
  // The hut declares no view: a folder that declares nothing has no page (format 3.9, The declaration).
  assert.equal(e.result.page, null);
  assert.deepEqual(e.result.texts, []);
  assert.equal(e.result.rules, null);
  const b = json(dir, ['at', 'reception', '--body']);
  form('at', b);
  assert.deepEqual(b.result.rules.map((t) => t.address), ['reception#when-a-price-is-quoted-to-a-group', 'shared/safety#when-someone-is-hurt'], said(b));
  for (const args of [['at', 'prices.md#deposit'], ['at', 'prices.md#deposit[club,12]'], ['at', 'reception/booking#tool-quote'], ['at', 'journal.md'], ['at', 'reception/booking/quote.py'], ['at', 'reception/booking', '--brief'], ['at', 'reception/booking', '--pack', '400']]) {
    const x = json(dir, args);
    assert.equal(x.exit, 0, said(x));
    form('at', x);
  }
  assert.equal(json(dir, ['at', 'prices.md#deposit[club,12]']).result.label, 'table', 'a row is labelled table');
  const code = json(dir, ['at', 'reception/booking/quote.py']).result;
  assert.deepEqual([code.label, code.file_label], ['information', 'code of the tool quote'], 'a file of a code closure has the label information and its file label');
});

await test('at with several ways of working gives address, label, title, when and file as lists, in the order asked (I.5.3)', () => {
  // A folder with no agreed state yet: the state in force is the disk, and the way of working added is in force.
  const dir = hut();
  appendFileSync(join(dir, 'reception', 'AGENTS.md'), '\n## Ways of working\n\n### Check in\nUse when: a group arrives.\n\n1. Hand out the keys.\n');
  const ways = json(dir, ['facts', 'object']).result.lines.filter((l) => l[2] === 'way').map((l) => l[1]);
  assert.equal(ways.length, 2, `the hut has two ways of working: ${JSON.stringify(ways)}`);
  const asked = [...ways].reverse();
  const e = json(dir, ['at', ...asked]);
  assert.equal(e.exit, 0, said(e));
  form('at', e);
  assert.deepEqual(e.result.address, asked);
  for (const m of ['label', 'title', 'when', 'file']) assert.equal(e.result[m].length, 2, `${m}: ${JSON.stringify(e.result[m])}`);
  assert.deepEqual(e.result.label, ['way of working', 'way of working']);
});

await test('why gives the members of I.5.4 in their order: with x, with the rule alone, with columns for its lists of arrays', () => {
  const dir = hut({ agreed: true });
  for (const args of [['why', '.#when-a-price-is-quoted', 'reception/booking'], ['why', '.#when-a-price-is-quoted'], ['why', '.#when-a-price-is-quoted', 'shared/safety']]) {
    const e = json(dir, args);
    assert.equal(e.exit, 0, said(e));
    form('why', e);
    assert.equal(e.columns, undefined);
    assert.deepEqual(e.result.gaps, []);
  }
  const alone = json(dir, ['why', '.#when-a-price-is-quoted']).result;
  assert.deepEqual(alone.reaches, [{ x: '.', answer: 'delivered', replacer: null }, { x: 'reception', answer: 'replaced', replacer: 'reception#when-a-price-is-quoted-to-a-group' }, { x: 'reception/booking', answer: 'replaced', replacer: 'reception#when-a-price-is-quoted-to-a-group' }]);
  assert.equal(alone.provisional, false);
});

await test('at gives proposed: a text of the answer whose bytes on the disk are not its agreed bytes, never in texts (defect 10, I.7 law 7)', () => {
  const dir = hut({ agreed: true });
  appendFileSync(join(dir, 'reception', 'AGENTS.md'), '\nA line nobody agreed.\n');
  const e = json(dir, ['at', 'reception/booking']);
  assert.equal(e.exit, 0, said(e));
  assert.ok(e.result.texts.every((t) => !(t.text ?? '').includes('nobody agreed')), 'a text that nobody agreed is in texts');
  assert.deepEqual(e.result.proposed.map((p) => p.path), ['reception/AGENTS.md'], said(e));
  assert.match(e.result.proposed[0].text, /A line nobody agreed\./);
  const lines = runBase(['-C', dir, 'at', 'reception/booking']).stdout.split('\n');
  const at = lines.indexOf('proposed, not in force');
  assert.ok(at > 0, `the text form has no line proposed, not in force: ${lines.join('\n')}`);
  assert.ok(lines.slice(at).includes('A line nobody agreed.'), 'the text form does not print the text of the disk under proposed, not in force');
  assert.deepEqual(json(hut({ agreed: true }), ['at', 'reception/booking']).result.proposed, [], 'proposed is empty where the disk is the agreed state');
});

await test('a partial state: at and why carry one head line incomplete per cause, find the head line set aside; no member says it (defect 44)', () => {
  const dir = partialHut();
  const at = json(dir, ['at', 'reception/booking']);
  assert.equal(at.exit, 0, said(at));
  form('at', at);
  assert.deepEqual(at.head.filter((h) => h.id === 'incomplete').map((h) => [h.label, h.arguments]), [['incomplete:', ['E230', 'reception/AGENTS.md']]], said(at));
  assert.equal(typeof at.head.find((h) => h.id === 'incomplete').text, 'string', 'the head line incomplete has no plain sentence');
  assert.deepEqual(at.result.gaps.map((g) => Object.keys(g)), [['code', 'place', 'repair', 'withheld']]);
  assert.deepEqual(at.result.gaps.map((g) => [g.code, g.place, g.withheld]), [['E230', 'reception/AGENTS.md', false]]);
  assert.ok(at.result.provisional.length > 0 && at.result.provisional.every((p) => Object.keys(p).join() === 'rule,without'), JSON.stringify(at.result.provisional));
  assert.deepEqual(at.result.unread.map((u) => [u.unit, u.code, Object.keys(u).join()]), [['reception/AGENTS.md', 'E230', 'unit,code,text,shown,total']]);
  const why = json(dir, ['why', '.#when-a-price-is-quoted', 'reception/booking']);
  form('why', why);
  assert.deepEqual(why.head.filter((h) => h.id === 'incomplete').map((h) => h.arguments), [['E230', 'reception/AGENTS.md']], said(why));
  assert.equal(why.result.provisional, true);
  const find = json(dir, ['find', 'deposit']);
  form('find', find);
  assert.deepEqual(find.head.filter((h) => h.id === 'set-aside').map((h) => [h.label, h.arguments]), [['set aside:', ['1', 'reception/AGENTS.md']]], said(find));
  const sound = json(dir, ['at', 'prices.md#deposit']);
  assert.deepEqual(sound.head.filter((h) => ['set-aside', 'incomplete'].includes(h.id)).map((h) => [h.id, h.arguments]), [['set-aside', ['1', 'reception/AGENTS.md']]], `a sound x on a partial state: ${said(sound)}`);
});

await test('a partial state: find, at and why carry the next: id set-aside (I.5.1, next.tsv)', () => {
  const dir = partialHut();
  for (const args of [['find', 'deposit'], ['at', 'reception/booking'], ['at', 'prices.md#deposit'], ['why', '.#when-a-price-is-quoted', 'reception/booking']]) {
    const e = json(dir, args);
    assert.ok(e.next.some((n) => n.id === 'set-aside'), `${args.join(' ')}: no next: id set-aside: ${said(e)}`);
  }
  assert.ok(!json(hut({ agreed: true }), ['find', 'deposit']).next.some((n) => n.id === 'set-aside'), 'set-aside on a whole state');
});

await test('the non-answer R03 set aside carries its head line set-aside, and its result the gap and the unit unread (I.5.1, I.4.2)', () => {
  const dir = partialHut();
  const e = json(dir, ['at', 'reception#when-a-price-is-quoted-to-a-group']);
  assert.equal(e.exit, 3, said(e));
  assert.deepEqual([e.refusal.code, e.refusal.cause], ['R03', 'set aside']);
  assert.deepEqual(e.head.filter((h) => h.id === 'set-aside').map((h) => h.arguments), [['E230', 'reception/AGENTS.md']], said(e));
  assert.deepEqual(Object.keys(e.result), ['gaps', 'unread'], said(e));
  assert.deepEqual(e.next.map((n) => n.id), ['set-aside']);
  assert.ok(!Object.hasOwn(e.result, 'hint'), 'a refusal with a next: id also holds a hint');
});

await test('at and why on an address that names nothing: the result is {hint} that names the near addresses, or null; no member near (defect 46)', () => {
  const dir = hut({ agreed: true });
  for (const args of [['at', 'reception/bookin'], ['why', 'reception/bookin']]) {
    const e = json(dir, args);
    assert.deepEqual([e.refusal.code, e.refusal.cause], ['R02', 'names nothing'], said(e));
    assert.deepEqual(Object.keys(e.result ?? {}), ['hint'], said(e));
    assert.match(e.result.hint, /reception\/booking/, said(e));
    assert.deepEqual(e.next, [], 'R02 names nothing has no next: id');
  }
  const far = json(dir, ['at', 'zzzqqq']);
  assert.equal(far.result, null, `an address with nothing near: ${said(far)}`);
  assert.equal(far.columns, undefined);
});

finish();
