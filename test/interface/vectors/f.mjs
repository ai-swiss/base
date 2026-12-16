// The family f of the interface suite: the forms of the results. For each of the nine operations, calls that give a
// result of each kind it has, held to the register suite-interface/results.tsv: every member of the operation stands,
// in the order of the register, and no other; `columns` holds, for each member whose type is a list of arrays with
// named members (`[[a, b]]`), those names, and nothing else (I.4.1, Members of a result).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const family = 'f';
export const gzip = false;

const W0 = `v3:${'0'.repeat(64)}`;
const EDIT = { append: 'reception/AGENTS.md', text: '- Quote per night too.\n' };

// The clause that states the member table of each operation.
/** @type {Record<string, string>} */
const CLAUSE = {
  find: 'I.5.2 The result',
  at: 'I.5.3 The result',
  why: 'I.5.4 why',
  check: 'I.5.5 check',
  facts: 'I.5.6 facts',
  change: 'I.5.7 The print',
  keep: 'I.5.8 The four outcomes',
  undo: 'I.5.9 undo',
  run: 'I.5.10 run',
};

/**
 * The members of each operation in their order, and the entries of `columns` their types give, from the register.
 * @param {string} root
 * @returns {Map<string, { members: string[], columns: Record<string, string[]> }>}
 */
export function resultForms(root) {
  const forms = new Map();
  const lines = readFileSync(join(root, 'suite-interface', 'results.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).slice(1);
  for (const line of lines) {
    const [op, , member, type, , , , withdrawn] = line.split('\t');
    if (withdrawn !== '') continue;
    const f = forms.get(op) ?? { members: [], columns: {} };
    f.members.push(member);
    const m = /^\[\[([a-z_, ]+)\]\]/.exec(type);
    if (m) f.columns[member] = m[1].split(', ');
    forms.set(op, f);
  }
  return forms;
}

/**
 * One vector: a folder made ready by `before`, then one call whose result has the form of its operation.
 * @param {Map<string, any>} forms @param {string} id @param {string} op @param {string[]} args @param {any[]} before
 * @param {Record<string, any>} [also] more of the expectation
 */
function form(forms, id, op, args, before, also = {}) {
  const f = forms.get(op);
  return {
    id: `f:${id}`,
    clause: ['I.4.1 Members of a result', CLAUSE[op]],
    folder: 'suite:text:3',
    steps: [...before, { call: args, expect: { members: f.members, ...also } }],
  };
}

/**
 * A vector of a form that a product's option gives, with the clause that says so (I.5.9).
 * @param {{ clause: string[] }} vector @param {string} clause
 */
const product = (vector, clause) => ({ ...vector, clause: [...vector.clause, clause] });

/** @param {string} root */
export function vectors(root) {
  const forms = resultForms(root);
  const AGREE = { agree: true };
  const shown = [AGREE, EDIT, { call: ['change'], save: { w: '/result/witness' } }];
  return [
    form(forms, 'find-exact', 'find', ['find', 'deposit', '--exact'], [AGREE]),
    form(forms, 'find-finder', 'find', ['find', 'deposit', 'beds'], [AGREE]),
    form(forms, 'find-kind', 'find', ['find', '--kind', 'tool'], [AGREE]),
    form(forms, 'at-way', 'at', ['at', 'reception/booking'], [AGREE]),
    form(forms, 'at-part', 'at', ['at', 'reception'], [AGREE]),
    form(forms, 'at-rule', 'at', ['at', 'reception#when-a-price-is-quoted-to-a-group'], [AGREE]),
    form(forms, 'at-table', 'at', ['at', 'prices.md#deposit'], [AGREE]),
    form(forms, 'why-pair', 'why', ['why', 'reception#when-a-price-is-quoted-to-a-group', 'reception/booking'], [AGREE]),
    form(forms, 'why-rule-alone', 'why', ['why', 'reception#when-a-price-is-quoted-to-a-group'], [AGREE]),
    form(forms, 'check', 'check', ['check'], [AGREE]),
    form(forms, 'check-on', 'check', ['check', '--on', '2027-02-01'], [AGREE]),
    form(forms, 'facts', 'facts', ['facts'], [AGREE], {}),
    form(forms, 'change-first-agreement', 'change', ['change'], []),
    form(forms, 'change-print', 'change', ['change'], [AGREE, EDIT]),
    form(forms, 'change-unchanged', 'change', ['change'], [AGREE]),
    form(forms, 'keep-kept', 'keep', ['keep', '${w}'], shown),
    form(forms, 'keep-unchanged', 'keep', ['keep', '${w}'], [...shown, { call: ['keep', '${w}'] }]),
    form(forms, 'undo-returned', 'undo', ['undo', '${w}'], shown),
    product(form(forms, 'undo-list', 'undo', ['undo', '--list'], [AGREE]), "I.5.9 List (the product's)"),
    product(form(forms, 'undo-drop', 'undo', ['undo', '--drop', '2999-01-01'], [AGREE]), "I.5.9 Drop (the product's)"),
    form(forms, 'run-refused-x2', 'run', ['run', 'reception/booking#tool-quote', '2'], [AGREE], { exit: 2, refusal: ['R06', 'no allowance'] }),
    {
      id: 'f:refusal-null',
      clause: 'I.4.1 Members of a result',
      folder: 'suite:text:3',
      steps: [AGREE, { call: ['keep', W0], expect: { refusal: ['R05', 'changed since shown'], envelope: { '/result': null } } }],
    },
    {
      id: 'f:run-refused-x1',
      clause: ['I.4.1 Members of a result', 'I.5.10 run'],
      folder: 'suite:text:3',
      steps: [{ call: ['run', 'reception/booking#tool-quote', '2'], expect: { refusal: ['R03', 'not yet agreed code'], envelope: { '/result': null } } }],
    },
  ];
}
