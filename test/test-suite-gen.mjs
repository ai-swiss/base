#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["repository","files"],"mechanism":["sound-incremental-verification"]},"title":{"en":"Tests of the suite generator (`test/test-suite-gen.mjs`): each conservation law against the earlier reader catches a seeded reader defect, a vector removed without its retirement line fails the manifest, and the YAML differential fails on a header that two processors read differently.","fr":"Tests du générateur de la suite (`test/test-suite-gen.mjs`): chaque loi de conservation face au lecteur antérieur attrape un défaut semé dans le lecteur, un vecteur retiré sans sa ligne de retrait fait échouer le manifeste, et le différentiel YAML échoue sur un en-tête que deux processeurs lisent autrement."}}
// The cases of the suite generator (scripts/suite/): the converter μ and its line map, the step repin, the two
// conservation laws on a seeded reader defect, the manifest check of the ids, and the differential of the family h on
// a header two YAML processors read differently. Each "must fail first" case of the plan is here: the check under
// test is shown to list the defect it exists for.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { loadSuite, read } from '../src/core/m/index.mjs';
import { mapPlace } from '../scripts/suite/conserve.mjs';
import { decide, kindOf } from '../scripts/suite/decisions.mjs';
import { formsLeft, mu, relative } from '../src/from-1/mu.mjs';
import { parseFacts, regenerate } from '../scripts/suite/regenerate.mjs';
import { mustFail } from './next/h-differential.mjs';
import { decisionsWrong, idsWrong } from './run-conformance.mjs';
import { createSuite } from './lib/harness.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const suite = loadSuite(join(ROOT, 'suite'));
const reader = (/** @type {{ files: Map<string, Buffer>, other: string[], dots: string[] }} */ s) => read(s, suite);
const oracle = gunzipSync(readFileSync(join(ROOT, 'test', 'oracle', 'draft-1', 'vectors.jsonl.gz'))).toString('utf8').split('\n').filter(Boolean);
/** @param {string} id */
const vectorOf = (id) => JSON.parse(/** @type {string} */ (oracle.find((l) => l.includes(`"id": "${id}"`) || l.includes(`"id":"${id}"`))));
/** @param {Record<string, string>} texts */
const filesOf = (texts) => new Map(Object.entries(texts).map(([k, t]) => [k, Buffer.from(t, 'utf8')]));
const ctx = { suite, read: (/** @type {Map<string, Buffer>} */ f) => parseFacts(reader({ files: f, other: [], dots: [] }).facts) };

/**
 * A reader with one defect: the facts it writes pass through `seed` first.
 * @param {(facts: string) => string} seed
 */
const seeded = (seed) => (/** @type {{ files: Map<string, Buffer>, other: string[], dots: string[] }} */ s) => {
  const r = reader(s);
  return { ...r, facts: seed(r.facts) };
};

const { test, finish } = createSuite({ summary: 'SUITE GENERATOR SUMMARY', source: new URL(import.meta.url), declares: /^await test\(/gm });

await test('mu moves a Know-how item to the end of Ways of working, marks it, and maps its lines', () => {
  const face = '# Hut\nBASE: 2.0.\n\n## Know-how\n\n### Tone\nUse when: a reply is written.\n\nBe brief.\n\n## Ways of working\n\n### Order\nUse when: food is ordered.\n\nOrder.\n';
  const r = mu(filesOf({ 'AGENTS.md': face }), [['state', 'valid']], ctx);
  const text = /** @type {Buffer} */ (r.files.get('AGENTS.md')).toString('utf8');
  assert.equal(text, '# Hut\nBASE: 2.0.\n\n## Ways of working\n\n### Order\nUse when: food is ordered.\n\nOrder.\n\n### Tone\nUse when: (followed only) a reply is written.\n\nBe brief.\n\n');
  assert.equal(mapPlace('AGENTS.md:6', r.maps), 'AGENTS.md:11', 'the heading of Tone moved from line 6 to line 11');
  assert.equal(mapPlace('AGENTS.md:7', r.maps), 'AGENTS.md:12', 'the Use when: line keeps its old line in the map');
  assert.equal(mapPlace('AGENTS.md:4', r.maps), null, 'the heading ## Know-how is gone');
  assert.deepEqual(formsLeft(r.files, suite), []);
});

await test('mu renames the section when the face has no Ways of working, and writes Follows: lines sorted, self-link left out', () => {
  const face = '# Hut\nBASE: 2.0.\n\n## Know-how\n\n### Tone\n\nBe brief.\n\n### Care\n\nBe careful.\n';
  const skill = '---\nname: s\ndescription: d\n---\n# S\n\nSee [Tone](../AGENTS.md#tone) and [Care](../AGENTS.md#care).\n';
  const draft1 = [['edge', 's', 'follows', 'tone'], ['edge', 's', 'follows', 'care'], ['edge', 's', 'follows', 's'], ['object', 's', 'way', '.', 's/SKILL.md', '1', '7']];
  const r = mu(filesOf({ 'AGENTS.md': face, 's/SKILL.md': skill }), draft1, ctx);
  assert.match(/** @type {Buffer} */ (r.files.get('AGENTS.md')).toString('utf8'), /^## Ways of working\n\n### Tone\nUse when: \(followed only\)\n\nBe brief\.\n\n### Care\nUse when: \(followed only\)\n/m);
  assert.equal(/** @type {Buffer} */ (r.files.get('s/SKILL.md')).toString('utf8'), '---\nname: s\ndescription: d\n---\n# S\nFollows: ../care\nFollows: ../tone\n\nSee [Tone](../AGENTS.md#tone) and [Care](../AGENTS.md#care).\n');
  const facts = ctx.read(r.files);
  assert.deepEqual(facts.filter((f) => f[0] === 'finding' && f[1] === 'N419'), [], 'no N419 is left: mu is a fixed point');
  assert.deepEqual(mu(r.files, draft1, ctx).files, r.files, 'mu on its own output changes nothing');
});

await test('mu removes base-kind: know-how and an empty metadata:, and writes the mark first in the field block', () => {
  const skill = '---\nname: s\ndescription: d\nmetadata:\n  base-kind: know-how\n---\n# S\nNames: t\n\nText.\n';
  const kept = '---\nname: k\ndescription: d\nmetadata:\n  author: x\n  base-kind: "know-how"\n---\nText.\n';
  const other = '---\nname: o\ndescription: d\nmetadata:\n  base-kind: process\n---\nText.\n';
  const r = mu(filesOf({ 'AGENTS.md': '# Hut\nBASE: 2.0.\n', 's/SKILL.md': skill, 'k/SKILL.md': kept, 'o/SKILL.md': other }), [], ctx);
  assert.equal(/** @type {Buffer} */ (r.files.get('s/SKILL.md')).toString('utf8'), '---\nname: s\ndescription: d\n---\n# S\nUse when: (followed only)\nNames: t\n\nText.\n');
  assert.equal(/** @type {Buffer} */ (r.files.get('k/SKILL.md')).toString('utf8'), '---\nname: k\ndescription: d\nmetadata:\n  author: x\n---\nUse when: (followed only)\nText.\n');
  assert.equal(/** @type {Buffer} */ (r.files.get('o/SKILL.md')).toString('utf8'), other, 'another value of base-kind is left alone (E255 after)');
  assert.equal(relative('reception/booking', 'tone'), '../../tone');
  assert.equal(relative('reception', 'reception/x'), 'x');
});

await test('repin renews a record that mu made stale, and only that one', () => {
  const r = regenerate(vectorOf('code:001'), { suite, read: reader });
  assert.deepEqual(/** @type {any} */ (r.report).pins, [], 'the record of code:001 was stale in draft 1 already: it keeps N401 and is not pinned');
  const listed = readFileSync(join(ROOT, 'suite', 'repinned.tsv'), 'utf8').split('\n').slice(2).filter((l) => /\trecord /.test(l)).map((l) => l.split('\t')[0]);
  assert.ok(listed.length > 0, 'repinned.tsv lists records');
  const pinned = [...new Set(listed)].map((id) => regenerate(vectorOf(id), { suite, read: reader }));
  for (const x of pinned) assert.ok(/** @type {any} */ (x.report).pins.some((/** @type {any} */ p) => p.record.startsWith('record ')), `${x.vector?.id}: its record is pinned again`);
  for (const x of pinned) assert.deepEqual(/** @type {any} */ (x.report).breaks.filter((/** @type {any} */ b) => /N401/.test(b.line)), [], `${x.vector?.id}: N401 stays at the places of draft 1 after repin`);
});

await test('law 2 lists a vector on a seeded reader defect (one delivery line changed)', () => {
  const v = vectorOf('code:001');
  assert.deepEqual(/** @type {any} */ (regenerate(v, { suite, read: reader }).report).breaks, [], 'code:001 keeps law 2 with the reader as it is');
  const defect = seeded((f) => f.replace('["delivered",".#when-a-guest-writes","kitchen/order"]', '["delivered",".#when-a-guest-writes","kitchen"]'));
  const breaks = /** @type {any} */ (regenerate(v, { suite, read: defect }).report).breaks;
  assert.ok(breaks.some((/** @type {any} */ b) => b.law === 2 && b.line.includes('kitchen/order')), `law 2 lists the changed line: ${JSON.stringify(breaks)}`);
});

await test('law 1 lists a vector on a seeded reader defect (one finding dropped)', () => {
  const v = vectorOf('code:020');
  assert.deepEqual(/** @type {any} */ (regenerate(v, { suite, read: reader }).report).breaks, [], 'code:020 keeps law 1 with the reader as it is');
  const defect = seeded((f) => f.split('\n').filter((l) => !l.startsWith('["finding","N426"')).join('\n'));
  const breaks = /** @type {any} */ (regenerate(v, { suite, read: defect }).report).breaks;
  assert.ok(breaks.some((/** @type {any} */ b) => b.law === 1 && b.line.includes('E211')), `law 1 lists the dropped finding: ${JSON.stringify(breaks)}`);
});

await test('the manifest check fails on a vector removed with no line in retired.tsv', () => {
  const vectors = gunzipSync(readFileSync(join(ROOT, 'suite', 'vectors.jsonl.gz'))).toString('utf8').split('\n').filter(Boolean);
  const retired = readFileSync(join(ROOT, 'suite', 'retired.tsv'), 'utf8').split('\n').filter(Boolean).slice(2);
  assert.deepEqual(idsWrong({ vectors, retired, oracle }), [], 'the suite as generated accounts for every id');
  const gone = vectors.filter((l) => !l.includes('"id":"code:001"'));
  assert.deepEqual(idsWrong({ vectors: gone, retired, oracle }), ['code:001 is neither a vector of suite/ nor a line of retired.tsv']);
});

await test('the family h runner fails on a header two YAML processors read differently', () => {
  const failures = mustFail();
  assert.ok(failures.length > 0, 'the differential lists the header');
});

await test('a break is decided by its kind: accepted with its ground, open where no line of decisions.tsv decides it', () => {
  assert.equal(kindOf('1', '["finding","E250","s/SKILL.md",""]', 'not in the new facts at s/SKILL.md'), 'E250 -> nothing');
  assert.equal(kindOf('1', '["finding","E250","s/SKILL.md",""]', 'not in the new facts at s/SKILL.md (there: E255)'), 'E250 -> E255');
  assert.equal(kindOf('1', '["finding","E260","AGENTS.md:24",""]', 'its line was removed by mu'), 'E260 -> line removed');
  const accepted = decide([['x:1', '1', '["finding","E250","s/SKILL.md",""]', 'not in the new facts at s/SKILL.md']]);
  assert.equal(accepted[0][4], 'accepted');
  assert.match(accepted[0][5], /^(?!-$)\S/, 'an accepted break states its ground');
  const unknown = decide([['x:2', '1', '["finding","E999","a.md",""]', 'not in the new facts at a.md']]);
  assert.deepEqual(unknown[0].slice(4), ['open', '-']);
  assert.ok(unknown.slice(1).every((r) => r[4] === 'fixed'), 'every other row is a break of fixed.tsv');
});

await test('the runner refuses an open decision, and a fixed break that happens again', () => {
  const rows = decide([]);
  assert.ok(rows.length > 0 && rows.every((r) => r[4] === 'fixed'), 'fixed.tsv lists the breaks the fixes removed');
  assert.deepEqual(decisionsWrong(rows, []), { again: [], open: [] }, 'with no break left, nothing is wrong');
  const open = decide([['x:2', '1', '["finding","E999","a.md",""]', 'not in the new facts at a.md']]);
  assert.equal(decisionsWrong(open, []).open.length, 1, 'an open decision is refused');
  const back = rows[0].slice(0, 4);
  assert.equal(decisionsWrong(decide([back]), [back]).again.length, 1, 'a fixed break that breaks again is refused');
});

finish();
