#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["exact-lookup","ranked-lexical-graph-finder"]},"title":{"en":"Find tests (`test/cases/find-two-layers.mjs`): folding and words, `--exact`, the four laws on every finder, the finder `words-1`, `--kind`, the catalogue by part and the register of finders.","fr":"Tests de la recherche (`test/cases/find-two-layers.mjs`): le pliage et les mots, `--exact`, les quatre lois sur chaque chercheur, le chercheur `words-1`, `--kind`, le catalogue par partie et le registre des chercheurs."}}
// Cases of `find` in two layers (CONCEPTION 4.5): the search fold and the words, the literal relation and `--exact`,
// the four laws played on every finder of data/finders.tsv, the rules of the finder `words-1` (the near rule, the
// function words, the example rule, the title rule), `--kind` and its withdrawn value, the catalogue and the cut, and
// the agreement of the data files with the program. Each case fails on the `find` of CP6, which had none of these.

import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_ROOT, createSuite, runNode } from '../lib/harness.mjs';
import { createMessageCatalog } from '../../src/core/messages.mjs';
import { THING_KINDS } from '../../src/core/find-shape.mjs';
import { readTsv } from '../../src/core/m/tsv.mjs';
import { loadState } from '../../src/core/sources.mjs';
import { opFind } from '../../src/ops/find.mjs';
import { constantsDigest, finderRegister, parseConstants, parseFinders } from '../../src/ops/find/finders.mjs';
import { searchFold } from '../../src/ops/find/fold.mjs';
import { literalEntry } from '../../src/ops/find/literal.mjs';
import { requestWords } from '../../src/ops/find/request.mjs';
import { thingsOf } from '../../src/ops/find/things.mjs';

const { test, finish } = createSuite({ summary: 'FIND TWO LAYERS', source: new URL(import.meta.url), declares: /^await test\(/gm });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const DATA = (name) => readFileSync(join(REPO_ROOT, 'data', name), 'utf8');
const CATALOG = createMessageCatalog('en');
const work = mkdtempSync(join(tmpdir(), 'base-v5c-find-'));
const base = (args) => runNode(CLI, args, { timeoutMs: 120000, env: { BASE_CONFIG: '' } });
const stateOf = (dir) => loadState('disk', { standDir: dir, foundRoot: dir });
const HUT_STATE = stateOf(HUT);
const find = (state, args, call = {}) => opFind(state, { words: [], ...args }, CATALOG, call).result;

/** A copy of the hut whose root face starts with the English kernel, so that the row `en` of function words applies. */
function hutWithKernel() {
  const dir = join(work, `kernel-${Math.random().toString(36).slice(2)}`);
  cpSync(HUT, dir, { recursive: true });
  const face = readFileSync(join(dir, 'AGENTS.md'), 'utf8').split('\n');
  const kernel = DATA(/^BASE: [^\n]*Views:/m.test(face[1]) ? 'kernel.pages.en.md' : 'kernel.en.md').trimEnd();
  // Since lot V7c the hut carries the kernel of the release as its head text (CONCEPTION 5, item 1).
  if (face.slice(3).join('\n').startsWith(kernel)) return dir;
  writeFileSync(join(dir, 'AGENTS.md'), [face[0], face[1], '', kernel, '', ...face.slice(2)].join('\n'));
  return dir;
}

/** A copy of the hut whose root face holds no kernel, so that no row of function words applies. */
function hutWithoutKernel() {
  const dir = join(work, `bare-${Math.random().toString(36).slice(2)}`);
  cpSync(HUT, dir, { recursive: true });
  const text = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
  const kernel = DATA(/^BASE: [^\n]*Views:/m.test(text.split('\n')[1]) ? 'kernel.pages.en.md' : 'kernel.en.md');
  assert.ok(text.includes(kernel), 'the hut holds no kernel of the release: the copy without one proves nothing');
  writeFileSync(join(dir, 'AGENTS.md'), text.replace(kernel, ''));
  return dir;
}

/** A copy of the hut with the harness file of the row `claude` (data/harness-files.tsv), which no example ships. */
function hutWithHarnessFile() {
  const dir = join(work, `harness-${Math.random().toString(36).slice(2)}`);
  cpSync(HUT, dir, { recursive: true });
  writeFileSync(join(dir, 'CLAUDE.md'), '@AGENTS.md\n');
  return dir;
}

await test('sfold and words: case, accents and compatibility forms fold; an apostrophe ends a word; a script with no spaces gives pairs; a number in groups is one word', () => {
  const { sfold, words } = searchFold();
  assert.equal(sfold('Réservation ÉTÉ'), 'reservation ete');
  assert.equal(sfold('Ελληνικά'), 'ελληνικα', 'a Greek mark is removed');
  assert.deepEqual(words("l'assurance du client-e"), ['l', 'assurance', 'du', 'client', 'e']);
  assert.deepEqual(words('東京都'), ['東京', '京都']);
  assert.deepEqual(words('京'), ['京']);
  assert.ok(words("5'000 francs").includes('5000'));
  assert.deepEqual(words('ﬁle'), ['file'], 'a compatibility form folds');
});

await test("request words: each once, in order; an argument ending in * makes its last word a prefix (l'assur*); a bare * and no word are refused", () => {
  assert.deepEqual(requestWords(["l'assur*", 'assur', "L'assur*"]).map((w) => w.label), ['l', 'assur*', 'assur']);
  for (const args of [['*'], ['!!!'], ['--*']]) assert.throws(() => requestWords(args), (e) => e.code === 'R01' && e.refusalCause === 'form', JSON.stringify(args));
  assert.deepEqual(requestWords(['what', '?']).map((w) => w.label), ['what'], 'a piece with no word beside others is no refusal');
});

await test('the things searched: no way of working followed only; the root description is no field; four fields with example lines', () => {
  const things = thingsOf(HUT_STATE);
  assert.ok(!things.some((t) => t.address === 'reception/pricing-tools'), 'a way of working followed only is searched');
  assert.deepEqual(things.find((t) => t.address === '.').words.text, [], 'the root face gives text words');
  const booking = things.find((t) => t.address === 'reception/group-booking');
  assert.deepEqual(booking.words.title, ['group', 'booking']);
  assert.ok(booking.words.when.includes('school'));
  assert.equal(booking.examples.length, 1);
  assert.equal(things.find((t) => t.address === 'reception/pricing-tools/calc.mjs').label, 'code of the tool calc-stay');
  assert.equal(thingsOf(stateOf(hutWithHarnessFile())).find((t) => t.address === 'CLAUDE.md').label, 'read by a harness, outside BASE');
  assert.equal(things.find((t) => t.address === 'policy.md#deposit').label, 'table');
});

await test('--exact: the things every word meets literally, in ascending address, one entry per word at the first field and word; none gives met nothing', () => {
  const r = find(HUT_STATE, { words: ['allergy', 'kitchen*'], exact: true });
  assert.equal(r.finder, null);
  assert.deepEqual(r.rows.map((x) => x[0]), [...r.rows.map((x) => x[0])].sort());
  for (const [address, , , , , matched] of r.rows) {
    assert.equal(matched.length, 2, address);
    const t = thingsOf(HUT_STATE).find((x) => x.address === address);
    for (const e of matched) assert.deepEqual(e, literalEntry(requestWords([e[0]])[0], t));
  }
  // Under --exact, met nothing names only the words that meet no thing (addendum of 4 Dec, item 2; lot V5x).
  const none = find(HUT_STATE, { words: ['allergy', 'zeppelin'], exact: true });
  assert.deepEqual([none.rows, none.met_nothing, none.not_searched, none.common], [[], ['zeppelin'], [], []]);
});

// The requests of V1-03, K1-3, R2-6 and R3-7 that the hut can carry, and one French request in the English folder.
const REQUESTS = [
  ['allergic'], ['urgent'], ['booking'], ['deposit', 'group'], ['I need the allergy list'], ['where is the upcoming invoice'],
  ['please give that form'], ['can you book a room with a bath'], ['is the gas bill paid'], ['who may sign'], ['it'], ['what is the will'],
  ['la facture pour une réservation avec vous'], ['A climbing club of 12 SAC members wants to reserve beds for 2 nights in July'],
  ["l'assur*", 'e-mail*'], ['the', 'a', 'of'], ['5 000'], ['allerg*'],
];

await test('the four laws hold for every finder of the register, on every request, with and without function words', () => {
  const states = [stateOf(hutWithoutKernel()), stateOf(hutWithKernel())];
  for (const { name, how } of finderRegister().finders) {
    for (const state of states) {
      const things = thingsOf(state);
      for (const words of REQUESTS) {
        const r = find(state, { words, limit: 100000 }, { finder: name });
        const at = `${name} on "${words.join(' ')}"`;
        assert.equal(r.finder, name, at);
        const rows = new Set(r.rows.map((x) => x[0]));
        const listed = new Set([...r.not_searched.map((x) => x[0]), ...r.common.map((x) => x[0])]);
        for (const rw of requestWords(words)) {
          const literal = things.filter((t) => literalEntry(rw, t) !== null);
          // Law 1, the lower bound.
          if (!listed.has(rw.label)) for (const t of literal) assert.ok(rows.has(t.address), `${at}: ${rw.label} meets ${t.address}, which is no row and the word is not named`);
          // Law 2, nothing hidden as absent.
          if (r.met_nothing.includes(rw.label)) assert.deepEqual(literal.map((t) => t.address), [], `${at}: ${rw.label} is under met nothing and meets things`);
        }
        // Law 3, honest rows.
        for (const [address, , , , , matched] of r.rows) {
          const t = things.find((x) => x.address === address);
          assert.ok(t && matched.length > 0, `${at}: ${address}`);
          for (const [word, h, textWord, field, line] of matched) {
            assert.ok(how.includes(h), `${at}: ${address} has an entry by ${h}, which ${name} does not register`);
            if (h !== '=' && h !== '*') continue;
            const rw = requestWords([word])[0];
            const words2 = field === 'example' ? t.examples.find((e) => e.line === line)?.words ?? [] : t.words[field];
            assert.ok(words2.includes(textWord) && (h === '=' ? textWord === rw.word : textWord.startsWith(rw.word)), `${at}: ${address} ${word}${h}${textWord} does not hold in ${field}`);
          }
        }
        // Law 4: the same request gives the same order.
        assert.deepEqual(find(state, { words, limit: 100000 }, { finder: name }).rows, r.rows, `${at}: two calls, two orders`);
      }
    }
  }
});

await test('words-1: the near rule holds for urgent~urgence, allergic~allergy, nuts~nut, book~booking, and not for where~when, form~for, bath~battery, time~timing', () => {
  // In a folder of English kernel: `where`, `when` and `for` are function words, which never meet by `~`.
  const dir = hutWithKernel();
  const items = ['Urgence', 'Allergy', 'Nut', 'Booking', 'When', 'For', 'Battery', 'Timing', 'Reserve', 'Pork', 'Contact', 'Tard', 'Involve'];
  writeFileSync(join(dir, 'kitchen', 'AGENTS.md'), `# Kitchen\n\n## Rules\n\n${items.map((t) => `### ${t}\n\nA line.\n`).join('\n')}`);
  const state = stateOf(dir);
  const near = (w) => find(state, { words: [w], part: 'kitchen' }, { finder: 'words-1' }).rows.flatMap((r) => r[5]).filter((e) => e[1] === '~' && e[3] === 'title').map((e) => `${e[0]}~${e[2]}`);
  for (const pair of ['urgent~urgence', 'allergic~allergy', 'nuts~nut', 'book~booking', 'reserver~reserve']) assert.ok(near(pair.split('~')[0]).includes(pair), pair);
  for (const pair of ['where~when', 'form~for', 'bath~battery', 'time~timing', 'port~pork', 'contre~contact', 'tarif~tard', 'invoice~involve']) assert.ok(!near(pair.split('~')[0]).includes(pair), pair);
});

await test('words-1: function words of the folder language are not searched; the title rule; an example line routes; a French request in an English folder is searched whole', () => {
  const state = stateOf(hutWithKernel());
  const w1 = (words) => find(state, { words }, { finder: 'words-1' });
  const allergy = w1(['I need the allergy list']);
  assert.deepEqual(allergy.function_words, ['en']);
  assert.deepEqual(allergy.not_searched.map((x) => x[0]), ['i', 'need', 'the']);
  assert.equal(allergy.rows[0][0], 'kitchen/plan-evening-half-board-service', 'the example line does not come first');
  assert.ok(allergy.rows[0][5].some((e) => e[3] === 'example'));
  const invoice = w1(['where is the upcoming invoice']);
  assert.deepEqual([invoice.rows.map((r) => r[0]), invoice.met_nothing], [['check-seasonal-maintenance-items'], ['invoice']]);
  const it = w1(['what is the will']);
  assert.ok(it.not_searched.every(([, why]) => why === 'function word, searched in titles only'), JSON.stringify(it.not_searched));
  const fr = w1(['la facture pour une réservation avec vous']);
  assert.deepEqual(fr.not_searched.filter(([, why]) => why.startsWith('function')), [], 'the union of the rows was used');
});

await test('--kind: the eight values answer with no word; another value and the withdrawn one are R01 form, the latter without its word', () => {
  assert.deepEqual([...THING_KINDS].sort(), readTsv(DATA('kinds.tsv'), 'kinds.tsv').rows.filter((r) => r[4] === 'yes').map((r) => r[0]).sort(), 'kinds.tsv and the program differ');
  for (const kind of THING_KINDS) {
    const r = find(HUT_STATE, { kind, limit: 1000 });
    assert.equal(r.finder, null);
    if (kind !== 'record') assert.ok(r.rows.length > 0, `--kind ${kind} answers nothing`);
    for (const row of r.rows) assert.equal(row[5].length, 0);
  }
  assert.deepEqual(find(HUT_STATE, { kind: 'table' }).rows.map((r) => r[0]), ['policy.md#deposit', 'reception/prices.md#half-board-rates']);
  const withdrawn = base(['-C', HUT, 'find', '--kind', 'know-how']);
  assert.equal(withdrawn.status, 2);
  assert.doesNotMatch(withdrawn.stdout + withdrawn.stderr, /know-how/);
  assert.match(withdrawn.stdout, /way of working marked followed only/);
  const bogus = base(['-C', HUT, 'find', '--kind', 'way']);
  assert.match(bogus.stderr, /^refused: R01 form: .* way$/m);
  assert.match(bogus.stdout, /--kind takes: part, rule, way of working, information, passage, table, record, tool/);
  const nothing = base(['-C', HUT, 'find', '--part', 'kitchen']);
  assert.match(nothing.stdout, /base at kitchen/, 'no word and no filter: the hint names base at <part>');
  assert.deepEqual(find(HUT_STATE, { kind: 'rule', part: 'kitchen' }).rows.map((r) => r[0]), ['kitchen#separate-nut-free-preparation-surface', 'kitchen#summer-season-late-dinner-timing']);
});

await test('the catalogue follows every answer, the parts of the rows first; the cut prints shown: K of N only when it cuts; a facts text is refused', () => {
  const r = find(HUT_STATE, { words: ['tray'], kind: 'rule' });
  assert.deepEqual(r.catalogue.map((c) => c[0]), ['.', 'kitchen', 'reception']);
  const reception = find(HUT_STATE, { words: ['booking'], exact: true });
  assert.deepEqual(reception.catalogue.map((c) => c[0]), ['.', 'reception', 'kitchen'], 'the part of the row and the root come first');
  assert.deepEqual(reception.catalogue.find((c) => c[0] === 'reception').slice(2), [1, 1, 3, 1, 1, 1]);
  const cut = base(['-C', HUT, 'find', '--kind', 'information', '--limit', '2']);
  assert.match(cut.stdout, /^shown: 2 of \d+$/m);
  assert.doesNotMatch(base(['-C', HUT, 'find', '--kind', 'tool']).stdout, /^shown:/m);
  const facts = join(work, 'hut.facts');
  writeFileSync(facts, base(['-C', HUT, 'facts']).stdout);
  assert.match(base(['--state', `facts:${facts}`, 'find', 'group']).stderr, /^refused: R01 source/m);
});

await test('the register: one finder ships, each digest is that of its constants, a changed constant is refused by name', () => {
  const k = parseConstants(DATA('find-constants.tsv'));
  assert.equal(Object.values(k).length, 8);
  const reg = finderRegister();
  assert.equal(reg.finders.filter((f) => f.ships).length, 1);
  for (const f of reg.finders) assert.equal(f.constants, constantsDigest(f.name, k));
  assert.throws(() => parseFinders(DATA('finders.tsv'), { ...k, 'near-min': 4 }), /a changed constant gives the finder another name/);
  assert.equal(find(HUT_STATE, { words: ['booking'] }).finder, reg.shipped.name);
});

finish();
