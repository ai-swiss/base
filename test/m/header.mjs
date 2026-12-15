// The header scanner of 3.7: the twenty named headers of the design (each with the outcome that the prototype scanner
// and libyaml gave), the five scalar forms with their folding and chomping, the four rules of the opaque keys, the keys
// a harness reads as a permission, clause (h), and the header of an information file.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { scanHeader, scanInformationHeader } from '../../src/core/m/header.mjs';

/** @typedef {import('../../src/core/m/header.mjs').Header} Header */

const HARNESS = ['allowed-tools'];

/**
 * The header of a skill file whose body is `body`, between its two `---` lines.
 * @param {string} body
 * @param {string} [folder]
 * @returns {Header}
 */
const scan = (body, folder = 'sk') => scanHeader(['---', ...body.replace(/\n$/, '').split('\n'), '---'], folder, HARNESS, 'opaque');

/** @param {Header} h @returns {string[]} */
const codes = (h) => h.findings.map((f) => f.code);

/**
 * The top-level keys the scanner read, in the order of their lines.
 * @param {Header} h
 * @returns {string[]}
 */
function topKeys(h) {
  /** @type {Array<[number, string]>} */
  const seen = [];
  if (h.name) seen.push([h.name.line, 'name']);
  if (h.description) seen.push([h.description.line, 'description']);
  for (const meta of h.metas) seen.push([meta.line, meta.key.split('.')[0]]);
  seen.sort((a, b) => a[0] - b[0]);
  return [...new Set(seen.map(([, key]) => key))];
}

/** @param {string} lines @returns {string} */
const digest = (lines) => `sha256:${createHash('sha256').update(lines).digest('hex')}`;

/**
 * The value of the one meta line of a key.
 * @param {Header} h
 * @param {string} key
 * @returns {string | undefined}
 */
const meta = (h, key) => h.metas.find((m) => m.key === key)?.value;

/**
 * Asserts one E250 whose message holds `part`, and nothing read.
 * @param {Header} h
 * @param {string} part
 */
function refused(h, part) {
  assert.deepEqual(codes(h), ['E250']);
  assert.ok(h.findings[0].message.includes(part), `the message "${h.findings[0].message}" names ${part}`);
  assert.equal(h.name, null);
  assert.equal(h.description, null);
  assert.deepEqual(h.metas, []);
}

/**
 * The twenty named headers: label, body, and null where the scanner refuses it (E250), else the description and the
 * top-level keys.
 * @type {Array<[string, string, { description: string, keys: string[] } | null]>}
 */
const NAMED = [
  ['v3: double quote continued in column 1', 'name: sk\nmetadata: "x\ndescription: fake"\n', null],
  ['v3: single quote continued in column 1', "name: sk\nmetadata: 'x\ndescription: fake'\n", null],
  ['v3: flow sequence continued in column 1', 'name: sk\ntags: [a,\ndescription: fake]\n', null],
  ['v3: flow mapping continued in column 1', 'name: sk\nmetadata: {a: 1,\ndescription: fake}\n', null],
  ['v3: comment-like line inside an open double quote', 'name: sk\nmetadata: "x\n# not a comment\n y"\ndescription: real\n', null],
  ['v3: closing bracket alone in column 1', 'name: sk\ntags: [\n  a,\n  b\n]\ndescription: real\n', { description: 'real', keys: ['name', 'tags', 'description'] }],
  ['v3: quote closed on its line, then a comment', 'name: sk\nmetadata: "x" # c\ndescription: real\n', { description: 'real', keys: ['name', 'metadata', 'description'] }],
  ['R3: nested double quote continued in column 1', 'name: sk\nmetadata:\n  x: "abc\ndescription: fake"\n', null],
  ['R3: quote opened in a block sequence item', 'name: sk\ntags:\n  - "abc\ndescription: fake"\n', null],
  ['R3: nested flow sequence continued in column 1', 'name: sk\nmetadata:\n  x: [a,\ndescription: fake]\n', null],
  ['R3: plain value with a quote opening mid-value', 'name: sk\nmetadata: a "x\ndescription: real\n', { description: 'real', keys: ['name', 'metadata', 'description'] }],
  ['R3: closing bracket alone in column 1', 'name: sk\nallowed-tools: [\n  Read,\n  Grep\n]\ndescription: real\n', { description: 'real', keys: ['name', 'allowed-tools', 'description'] }],
  ['R3: closing brace alone in column 1', 'name: sk\nmetadata: {\n  a: 1\n}\ndescription: real\n', { description: 'real', keys: ['name', 'metadata', 'description'] }],
  ['v3.1: quote in a nested block scalar is text', 'name: sk\nmetadata:\n  note: |\n    she said "hi\n    - "abc\ndescription: real\n', { description: 'real', keys: ['name', 'metadata', 'description'] }],
  ['v3.1: tagged nested quote continued in column 1', 'name: sk\nmetadata:\n  x: !!str "abc\ndescription: fake"\n', null],
  ['v3.1: nested quote closed on an indented line', 'name: sk\nmetadata:\n  x: "abc\n    def"\ndescription: real\n', { description: 'real', keys: ['name', 'metadata', 'description'] }],
  ['v3.1: closing bracket and a key on one column 1 line', 'name: sk\ntags: [a,\n] description: fake\n', null],
  ['v3.1: a line of a plain scalar that starts with a quote is text', 'name: sk\nmetadata:\n  note: some text\n    "runs\n    on" here\ndescription: real\n', { description: 'real', keys: ['name', 'metadata', 'description'] }],
  [
    'v3.1: plain description continued by a line that starts with a quote',
    'name: sk\ndescription: Use for requests such as\n  "make a report" or "sum\n  it up" for a file\nmetadata:\n  a: 1\n',
    { description: 'Use for requests such as "make a report" or "sum it up" for a file', keys: ['name', 'description', 'metadata'] },
  ],
  ['v3.1: quote after a sibling key below a block scalar', 'name: sk\nmetadata:\n  - note: |\n      text\n    other: "abc\ndescription: fake"\n', null],
];

/** @type {Array<[string, () => (void | Promise<void>)]>} */
const named = NAMED.map(([label, body, expected]) => [
  `named header: ${label}`,
  () => {
    const h = scan(body);
    if (expected === null) {
      refused(h, 'clause (c)');
      return;
    }
    assert.deepEqual(codes(h).filter((code) => code !== 'N413'), []);
    assert.equal(h.description?.value, expected.description);
    assert.deepEqual(topKeys(h), expected.keys);
  },
]);

/**
 * Asserts the value the scanner gives to `description` in a header that has no finding.
 * @param {string} body the lines after `name: sk`
 * @param {string} value
 */
function described(body, value) {
  const h = scan(`name: sk\n${body}`);
  assert.deepEqual(codes(h), []);
  assert.equal(h.description?.value, value);
}

/** @type {Array<[string, () => (void | Promise<void>)]>} */
export const cases = [
  ...named,
  ['no header: line 1 is not ---', () => {
    const h = scanHeader(['# Title', 'name: sk'], 'sk', HARNESS);
    refused(h, 'line 1');
    assert.equal(h.close, -1);
  }],
  ['a header with no closing line', () => {
    const h = scanHeader(['---', 'name: sk', 'description: d'], 'sk', HARNESS);
    refused(h, 'not closed');
    assert.equal(h.close, -1);
  }],
  ['the closing line, name and description with their lines', () => {
    const h = scanHeader(['---', 'name: sk', '# a comment of the header', 'description: Groups. # not in the value', '---', '# T'], 'sk', HARNESS);
    assert.equal(h.close, 4);
    assert.deepEqual(h.name, { value: 'sk', line: 2 });
    assert.deepEqual(h.description, { value: 'Groups.', line: 4 });
    assert.deepEqual([h.findings, h.metas, h.remarks], [[], [], []]);
  }],
  ['(d) a key twice, also once quoted', () => refused(scan('name: sk\ndescription: a\n"name": sk'), 'clause (d)')],
  ['(c) refused lines in column 1', () => {
    for (const line of ['? x', '[a]', '{a: 1}', '...', '--- x', '%YAML 1.2', 'not a key', '\tname: sk']) {
      refused(scan(`name: sk\ndescription: d\n${line}`), 'clause (c)');
    }
  }],
  ['(e) plain: continuation lines folded, a blank line kept', () => described('description: one\n  two  \n\n  three\t', 'one two\nthree')],
  ['(e) double-quoted: escapes, folding, an escaped line break', () => {
    described('description: "a\\"b  \n   c\\\n  d\n\n  e\\x41"', 'a"b cd\neA');
  }],
  ["(e) single-quoted: '' and folding", () => described("description: 'it''s  \n  here'", "it's here")],
  ['(e) literal: clip, keep and strip', () => {
    described('description: |\n  a\n   b\n\nlicense: x', 'a\n b\n');
    described('description: |+\n  a\n   b\n\nlicense: x', 'a\n b\n\n');
    described('description: |-\n  a\n   b\n\nlicense: x', 'a\n b');
  }],
  ['(e) folded: lines folded, a more indented line kept', () => described('description: >\n  a\n  b\n\n  c\n   d\n  e', 'a b\nc\n d\ne\n')],
  ['(e) a block scalar header with a digit and a sign, in both orders', () => {
    described('description: |2-\n    x\n  y', '  x\ny');
    described('description: >-2 # a comment\n    x\n  y', '  x\ny');
  }],
  ['(e) a comment line inside a block scalar', () => {
    described('description: |\n  a\n  # content, at the indentation\n# a comment\n\n  # another', 'a\n# content, at the indentation\n');
    refused(scan('name: sk\ndescription: |\n  a\n# a comment\n  b'), 'clause (e)');
  }],
  ['(e) the forms that are no scalar for name and description', () => {
    const forms = [
      ['description:\n  - a', 'a sequence'],
      ['description:\n  a: b', 'a mapping'],
      ['description: &x a', 'an anchor'],
      ['description: *x', 'an alias'],
      ['description: !!str a', 'a tag'],
      ['description: [a]', 'a flow sequence'],
      ['description: |\n  a\n \tb', 'a tab in the indentation'],
      ['description: a: b', 'a plain scalar'],
    ];
    for (const [body, form] of forms) refused(scan(`name: sk\n${body}`), form);
  }],
  ['(f) rule 1: an opaque scalar has its content', () => {
    const h = scan('name: sk\ndescription: d\nlicense: "Apache 2.0"\ncompatibility: >\n  needs git\n  and jq\n"my key": v');
    assert.equal(meta(h, 'license'), 'Apache 2.0');
    assert.equal(meta(h, 'compatibility'), 'needs git and jq\n');
    assert.equal(meta(h, 'my key'), 'v');
    assert.deepEqual([h.findings, h.remarks], [[], []]);
  }],
  ['(f) rule 2: a mapping of one level, a sub-key twice, base-kind', () => {
    const h = scan('name: sk\ndescription: d\nmetadata:\n  owner: desk\n  base-kind: know-how\n  owner: "front desk"');
    assert.deepEqual(h.metas, [
      { key: 'metadata.owner', value: 'desk', line: 5 },
      { key: 'metadata.owner', value: 'front desk', line: 7 },
    ]);
    assert.deepEqual(codes(h), ['E255']);
    assert.ok(h.findings[0].message.includes('Use when: (followed only)'));
    assert.deepEqual(h.remarks, [{ remark: 'opaque block not verified', key: 'metadata.owner' }]);
  }],
  ['(f) rule 3: a collection in line, and a broken scalar on one line', () => {
    const h = scan("name: sk\ndescription: d\ntags: [a, \"b c\"] # the tags\nk: 'it's'");
    assert.equal(meta(h, 'tags'), '[a, "b c"]');
    assert.equal(meta(h, 'k'), "'it's'");
    assert.deepEqual(h.remarks, [{ remark: 'opaque block not verified', key: 'k' }]);
  }],
  ['(f) rule 4: the digest of the lines of the block, the key line included', () => {
    const h = scan('name: sk\ndescription: d\nlist:\n  - a\n  - b\n\n# next\nmetadata:\n  x:\n    y: 1\n  z: 2\nk:\n  a\n  # c\n  b');
    assert.equal(meta(h, 'list'), digest('list:\n  - a\n  - b'));
    assert.equal(meta(h, 'metadata.x'), digest('  x:\n    y: 1'));
    assert.equal(meta(h, 'metadata.z'), '2');
    assert.equal(meta(h, 'k'), digest('k:\n  a\n  # c\n  b'));
    assert.deepEqual(h.remarks, [{ remark: 'opaque block not verified', key: 'k' }]);
  }],
  ['(g) allowed-tools as a scalar, a sequence and a mapping', () => {
    const scalar = scan('name: sk\ndescription: d\nallowed-tools: Bash(git:*) Read');
    assert.equal(meta(scalar, 'allowed-tools'), 'Bash(git:*) Read');
    assert.deepEqual(scalar.findings, [{ code: 'N413', argument: 'allowed-tools', message: '' }]);
    const sequence = scan('name: sk\ndescription: d\nallowed-tools:\n  - Read\n  - "Bash(git:*)"');
    assert.equal(meta(sequence, 'allowed-tools'), 'Read, Bash(git:*)');
    const flow = scan('name: sk\ndescription: d\nallowed-tools: [Read, "Grep"]');
    assert.equal(meta(flow, 'allowed-tools'), 'Read, Grep');
    const mapping = scan('name: sk\ndescription: d\nallowed-tools:\n  Read: yes');
    assert.equal(meta(mapping, 'allowed-tools'), digest('allowed-tools:\n  Read: yes'));
    assert.deepEqual(codes(mapping), ['N413']);
    refused(scan('name: sk\ndescription: d\nallowed-tools: [Read, [a]]'), 'clause (g)');
  }],
  ['(h) name against the folder, a missing name, description missing or empty', () => {
    assert.deepEqual(codes(scan('name: other\ndescription: d')), ['E252']);
    assert.deepEqual(codes(scan('description: d')), ['E252']);
    assert.deepEqual(codes(scan('name: sk')), ['E253']);
    assert.deepEqual(codes(scan('name: sk\ndescription: ""')), ['E253']);
    assert.deepEqual(codes(scan('name: 123\ndescription: d', '123')), []);
  }],
  ['(h) base- keys at the top and as a sub-key; a link in a value', () => {
    const top = scan('name: sk\ndescription: d\nbase-kind: know-how');
    assert.deepEqual(top.findings, [{ code: 'E255', argument: '', message: '' }]);
    assert.deepEqual(top.metas, []);
    assert.deepEqual(codes(scan('name: sk\ndescription: d\nmetadata:\n  base-x: 1')), ['E255']);
    assert.deepEqual(codes(scan('name: sk\ndescription: see [the guide](guide.md)')), ['E251']);
  }],
  ['the header of an information file: one form per line, a base- key gives N422, other forms give nothing', () => {
    const lines = ['---', 'title: A report', 'base-x: y', 'tags:', '  - a', 'quoted: "a \\"b\\""', 'bad: a: b', 'two:  spaces', '---', '# Body'];
    assert.deepEqual(scanInformationHeader(lines), {
      close: 8,
      metas: [
        { key: 'title', value: 'A report', line: 2 },
        { key: 'quoted', value: 'a "b"', line: 6 },
      ],
      findings: [],
      notices: [{ code: 'N422', argument: 'base-x', message: '', line: 3 }],
    });
  }],
  ['the header of an information file: none, and one left open', () => {
    assert.deepEqual(scanInformationHeader(['# Body', '---']), { close: -1, metas: [], findings: [], notices: [] });
    const open = scanInformationHeader(['---', 'title: A']);
    assert.equal(open.close, -1);
    assert.deepEqual(open.findings.map((f) => f.code), ['E250']);
  }],
];
