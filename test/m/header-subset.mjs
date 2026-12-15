// The two readers of a skill header behind one switch (measure M57): `READER` is the opaque blocks until the
// integration applies what the measure names; the closed subset refuses, each by name, what it leaves out; and every
// header of family `h` that the subset accepts is read by `yaml` (YAML 1.2, failsafe schema) without error and with the
// same `name` and `description`. Each case asserts codes and values, never a sentence.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parse } from 'yaml';
import { READER, scanHeader } from '../../src/core/m/header.mjs';
import { subsetFault } from '../../src/core/m/header-subset.mjs';
import { cutLines, textOf } from '../../src/core/m/stratum0.mjs';

const HARNESS = ['allowed-tools', 'hooks'];
const BASE = 'name: sk\ndescription: Plan the week';

/** The fault of the subset on a header that holds `name`, `description` and the lines given. @param {string} more */
const fault = (more) => subsetFault(`${BASE}\n${more}`.split('\n'));

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['the switch: the closed subset by default; it refuses with E250 what the opaque blocks read', () => {
    assert.equal(READER, 'subset');
    const lines = ['---', 'name: sk', 'description: d', 'k: {a: b}', '---'];
    assert.deepEqual(scanHeader(lines, 'sk', HARNESS).findings.map((f) => f.code), ['E250']);
    assert.deepEqual(scanHeader(lines, 'sk', HARNESS, 'opaque').findings, []);
  }],
  ['inside the subset: nested mappings, sequences of mappings, block and quoted scalars, a flow sequence', () => {
    const header = 'metadata:\n  version: "1.2"\n  openclaw:\n    envVars:\n    - name: KEY\n      required: true\n      description: A key.\n'
      + 'note: >-\n  one\n  two\nlist:\n  - a\n  - "b c"\ntags: [a, "b, c"]   # a comment\nq: \'it\'\'s\'\nmulti: "a\n  b"\nplain: a\n  b';
    assert.equal(fault(header), null);
  }],
  ['outside the subset, each by name', () => {
    const forms = [
      ['k: {a: b}', 'a flow mapping'], ['k: &x a', 'an anchor'], ['k: *x', 'an alias'], ['k: !!str a', 'a tag'],
      ['? k\n: v', 'no key line'], ['k: a: b', 'holds ": "'], ['k: [a,\n  b]', 'over several lines'],
      ['k: [a, [b]]', 'holds a collection'], ['k: a\nk: b', 'twice'], ['k: - a', 'on the line of its key'],
      ['k: "a" b', 'text after a quoted scalar'], ['k:\n\ta: b', 'a tab'], ['k: "\\q"', 'an escape'],
      ['k: |\n     \n  a', 'leading blank line'], ['k: |\n    a\n  b', 'indented less than its content'],
      ['k: [a]\n  b: c', 'indented more'],
    ];
    for (const [text, form] of forms) {
      const got = fault(text);
      assert.ok(got && got.form.includes(form), `${JSON.stringify(text)}: ${JSON.stringify(got)} names ${form}`);
    }
  }],
  ['every header of family h inside the subset is read by yaml with the same name and description', () => {
    const vectors = gunzipSync(readFileSync(new URL('../../suite/vectors.jsonl.gz', import.meta.url))).toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    let inside = 0;
    for (const v of vectors.filter((x) => x.id.startsWith('h:'))) {
      for (const [path, bytes] of Object.entries(v.files)) {
        const text = path.endsWith('SKILL.md') ? textOf(Buffer.from(String(bytes), 'base64')) : null;
        if (text === null) continue;
        const lines = cutLines(text);
        const h = scanHeader(lines, path.split('/').slice(-2)[0], HARNESS, 'subset');
        if (h.findings.some((f) => f.code === 'E250')) continue;
        inside++;
        // YAML reads the line ends of 3.1 alike; each line is given with a line feed, as the differential of family h does.
        const doc = parse(lines.slice(1, lines.indexOf('---', 1)).map((l) => `${l}\n`).join(''), { version: '1.2', schema: 'failsafe' });
        assert.deepEqual([doc?.name ?? null, doc?.description ?? null], [h.name?.value ?? null, h.description?.value ?? null], v.id);
      }
    }
    assert.ok(inside > 400, `${inside} headers of family h inside the subset`);
  }],
];
