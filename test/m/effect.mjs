// Declared effects (3.5): the eleven written forms of `effects.tsv` and the missing line, values refused, the order of
// the levels, the keys of `harness-keys.tsv`, d(t) on a worked example; and the inputs of a tool (cutInput, fits,
// cellForm).

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { UNKNOWN, atOrAbove, effectOf, parseEffects, parseHarnessKeys, toolDigest } from '../../src/core/m/effect.mjs';
import { cellForm, cutInput, fits } from '../../src/core/m/tool.mjs';

const SUITE = new URL('../../suite/', import.meta.url);
const effects = parseEffects(readFileSync(new URL('effects.tsv', SUITE), 'utf8'));

/** @type {Array<[string, string, string, string[]]>} value of the line, capability, level, marks */
const WRITTEN = [
  ['(none)', '', 'none', []],
  ['erp.invoice.check (read): reads the ledger', 'erp.invoice.check', 'read', []],
  ['files.report.write (local): writes a report', 'files.report.write', 'local', []],
  ['files.report.write (local, idempotent): writes it again', 'files.report.write', 'local', ['idempotent']],
  ['files.report.write (local, reversible): x', 'files.report.write', 'local', ['reversible']],
  ['files.report.write (local, idempotent, reversible): x', 'files.report.write', 'local', ['idempotent', 'reversible']],
  ['erp.invoice.send (idempotent): sends the invoice: once', 'erp.invoice.send', 'external', ['idempotent']],
  ['erp.invoice.send (reversible): x', 'erp.invoice.send', 'external', ['reversible']],
  ['erp.invoice.send (idempotent, reversible): x', 'erp.invoice.send', 'external', ['idempotent', 'reversible']],
  ['erp.invoice.send (reversible, idempotent): x', 'erp.invoice.send', 'external', ['idempotent', 'reversible']],
  ['erp.invoice.send: sends the invoice', 'erp.invoice.send', 'external', []],
  ['desk.key.sign (attest): a person signs', 'desk.key.sign', 'attest', []],
];

/** @type {Array<[string, () => (void | Promise<void>)]>} */
export const cases = [
  ['effects.tsv: every written form in WRITTEN has a unique entry', () => {
    const distinctWritten = new Set(WRITTEN.map(([, , level, marks]) => `${level}:${[...marks].sort().join(',')}`)).size;
    assert.equal(effects.size, distinctWritten);
  }],
  ['the eleven written forms of Effect:', () => {
    for (const [value, capability, level, marks] of WRITTEN) {
      const effect = effectOf(value, effects);
      assert.ok(effect, value);
      assert.deepEqual([effect.capability, effect.level, effect.marks], [capability, level, marks], value);
    }
    assert.deepEqual(effectOf('(none): pure', effects), { capability: '', level: 'none', marks: [], written: '(none)' });
    assert.equal(effectOf('erp.invoice.send: x', effects)?.written, '');
  }],
  ['no Effect: line: the level unknown', () => {
    assert.deepEqual(UNKNOWN, { capability: '', level: 'unknown', marks: [], written: null });
  }],
  ['values refused (E222)', () => {
    const refused = [
      'erp (read): one segment', 'erp.x (read, local): x', 'erp.x  (read): two spaces',
      'erp.x(read): no space', 'erp.x ( read): x', 'erp.x (): x', 'erp.x (external): x', 'erp.x (unknown): x', 'erp.x',
      'erp.x (read):', '(read)', '(none):', 'Erp.x: capital',
    ];
    for (const value of refused) assert.equal(effectOf(value, effects), null, value);
  }],
  ['the order of the six levels', () => {
    assert.ok(atOrAbove('external', 'read') && atOrAbove('local', 'local') && !atOrAbove('read', 'local'));
    assert.ok(!atOrAbove('attest', 'none') && !atOrAbove('external', 'attest') && atOrAbove('attest', 'attest'));
    assert.ok(atOrAbove('unknown', 'attest') && atOrAbove('unknown', 'external') && !atOrAbove('external', 'unknown'));
  }],
  ['a damaged effects.tsv is refused with its name', () => {
    assert.throws(() => parseEffects('# x\nwritten\tlevel\tmarks\n(read)\tsometimes\t-\n'), /effects\.tsv: line 3/);
    assert.throws(() => parseEffects('written\tlevel\tmarks\n'), /effects\.tsv/);
  }],
  ['harness-keys.tsv: allowed-tools and hooks', () => {
    const keys = parseHarnessKeys(readFileSync(new URL('harness-keys.tsv', SUITE), 'utf8'));
    assert.deepEqual([...new Set(keys.map((k) => k.key))], ['allowed-tools', 'hooks']);
    assert.throws(() => parseHarnessKeys('# x\nkey\tharness\tsince\twithdrawn-in\nbase-x\th\t-\t-\n'), /harness-keys\.tsv: line 3/);
  }],
  ['d(t) on a worked example, the code closure sorted by path', () => {
    const section = '0123456789abcdef'.repeat(4);
    // The bytes hashed, each line ended by a line feed:
    //   tool reception/group-booking#tool-quote
    //   0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef  section
    //   cccc...cccc (64)  reception/group-booking/data/prices.csv
    //   bbbb...bbbb (64)  reception/group-booking/quote.py
    const closure = [
      { path: 'reception/group-booking/quote.py', hex: 'b'.repeat(64) },
      { path: 'reception/group-booking/data/prices.csv', hex: 'c'.repeat(64) },
    ];
    assert.equal(
      toolDigest('reception/group-booking#tool-quote', section, closure),
      'sha256:d020c4853e602e918e539cab5c05cc2d7b7c278786c6aa594cafc355c6835828',
    );
    assert.throws(() => toolDigest('a#tool-b', 'sha256:x', []), /no SHA-256/);
  }],
  ['cutInput: the name before the last comma and space that a type follows', () => {
    assert.deepEqual(cutInput('size, one of small, large'), { name: 'size', type: 'one of small, large' });
    assert.deepEqual(cutInput('a, b, text'), { name: 'a, b', type: 'text' });
    assert.deepEqual(cutInput('n , whole number'), { name: 'n ', type: 'whole number' });
    for (const value of [', text', 'n,  text', 'n, Text', 'n, one of ', 'n']) assert.equal(cutInput(value), null, value);
  }],
  ['fits: the six types', () => {
    assert.ok(fits('whole number', '-12') && !fits('whole number', '1.5') && !fits('whole number', '１２'));
    assert.ok(fits('number', '1.50') && !fits('number', '1.') && !fits('number', '+1'));
    assert.ok(fits('yes or no', 'no') && !fits('yes or no', 'Yes'));
    assert.ok(fits('date', '2028-02-29') && !fits('date', '2027-02-29') && !fits('date', '0000-12-31'));
    assert.ok(fits('text', '') && fits('one of a,,b', '') && fits('one of small, large', 'large') && !fits('one of ', ''));
    assert.ok(!fits('Text', 'x'));
  }],
  ['cellForm: line endings to spaces, then trimmed; no result where it is not UTF-8', () => {
    assert.equal(cellForm(new TextEncoder().encode('\t 12\r\n34\r5\n ')), '12 34 5');
    assert.equal(cellForm(new TextEncoder().encode(' x ')), ' x ');
    assert.equal(cellForm(new Uint8Array([0xff, 0x41])), null);
  }],
];
