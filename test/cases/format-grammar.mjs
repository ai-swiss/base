#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["files"],"mechanism":["recursive-parts","ways-of-working","exhaustive-decision-tables"]},"title":{"en":"Annex A tests (`test/cases/format-grammar.mjs`): every line the reader accepts in the vectors matches the grammar.","fr":"Tests de l'annexe A (`test/cases/format-grammar.mjs`): chaque ligne que le lecteur accepte dans les vecteurs suit la grammaire."}}
// Annex A of the format, executed. A matcher built from suite/annex-a.abnf (RFC 5234 with the case-sensitive strings
// of RFC 7405; a prose value `<Pn>` matches the empty string, so its condition is not checked here) is run over the
// lines of the vectors that the reader took as a line of each line-level rule, found from the reader's own facts:
// every heading of a thing, every field line and the value of its token, every row and delimiter of a table, every
// cell of a `Ranges:` column, every line of an examples file, every line of a header that gave a `meta` line, and
// every `meta` line of the facts. Each such line must have the form of its rule.
//
// The direction checked is the reader's yes: a line the reader accepted has the form. A line the grammar accepts and
// the reader refuses is not looked for, because the conditions `<Pn>` that would refuse it are prose.
//
// A disagreement is a defect of the issue (format 3.10), settled by its procedure and never by editing suite/. Those
// already reported are listed in KNOWN with their reason; one more, or one fewer, fails this suite.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { fold as foldText } from '../../src/core/m/program.mjs';
import { REPO_ROOT, createSuite } from '../lib/harness.mjs';

const { test, finish } = createSuite({ summary: 'FORMAT GRAMMAR', source: new URL(import.meta.url), declares: /^await test\(/gm });

// ---------------------------------------------------------------------------------------------------------------
// The grammar: each rule an expression tree.
//   { t: 'alt', of: [...] }  { t: 'seq', of: [...] }  { t: 'rep', min, max, of }  { t: 'rule', name }
//   { t: 'str', cps, cs }    { t: 'range', lo, hi }    { t: 'prose' }

const CORE = {
  alpha: { t: 'alt', of: [{ t: 'range', lo: 0x41, hi: 0x5a }, { t: 'range', lo: 0x61, hi: 0x7a }] },
  digit: { t: 'range', lo: 0x30, hi: 0x39 },
  dquote: { t: 'range', lo: 0x22, hi: 0x22 },
  htab: { t: 'range', lo: 0x09, hi: 0x09 },
  sp: { t: 'range', lo: 0x20, hi: 0x20 },
};

/** The rules of an ABNF text, by lower-case name. Throws with the line on what it cannot read. */
export function readGrammar(text) {
  // A rule is a line that starts with its name and the lines indented after it; a comment runs from `;` outside a
  // string or a prose value to the end of the line.
  const rules = new Map();
  const chunks = [];
  text.split('\n').forEach((raw, n) => {
    let line = '';
    let quote = null;
    for (const c of raw) {
      if (quote) { if (c === quote) quote = null; } else if (c === '"') quote = '"'; else if (c === '<') quote = '>'; else if (c === ';') break;
      line += c;
    }
    if (line.trim() === '') return;
    if (/^\s/.test(line)) {
      assert.ok(chunks.length > 0, `annex-a.abnf line ${n + 1}: a continuation with no rule before it`);
      chunks[chunks.length - 1].body += ` ${line.trim()}`;
    } else {
      const m = /^([A-Za-z][A-Za-z0-9-]*)\s*=\s*(.*)$/.exec(line);
      assert.ok(m, `annex-a.abnf line ${n + 1}: no rule starts here: ${raw}`);
      chunks.push({ name: m[1].toLowerCase(), body: m[2], line: n + 1 });
    }
  });
  for (const { name, body, line } of chunks) {
    let i = 0;
    const fail = (what) => { throw new Error(`annex-a.abnf line ${line} (${name}): ${what} at "${body.slice(i)}"`); };
    const ws = () => { while (body[i] === ' ') i++; };
    const num = (radix) => {
      const digits = { 16: /[0-9A-Fa-f]/, 10: /[0-9]/, 2: /[01]/ }[radix];
      const s = i;
      while (i < body.length && digits.test(body[i])) i++;
      if (s === i) fail('a digit is missing');
      return parseInt(body.slice(s, i), radix);
    };
    const element = () => {
      if (i >= body.length) return null;
      const c = body[i];
      if (/[A-Za-z]/.test(c)) {
        const s = i;
        while (i < body.length && /[A-Za-z0-9-]/.test(body[i])) i++;
        return { t: 'rule', name: body.slice(s, i).toLowerCase() };
      }
      if (c === '(' || c === '[') {
        i++;
        const inner = alternation();
        ws();
        if (body[i] !== (c === '(' ? ')' : ']')) fail(`${c} is not closed`);
        i++;
        return c === '(' ? inner : { t: 'rep', min: 0, max: 1, of: inner };
      }
      if (c === '"' || (c === '%' && /[si]/.test(body[i + 1]) && body[i + 2] === '"')) {
        const cs = c === '%' && body[i + 1] === 's';
        if (c === '%') i += 2;
        const end = body.indexOf('"', i + 1);
        if (end < 0) fail('a string is not closed');
        const cps = [...body.slice(i + 1, end)].map((ch) => ch.codePointAt(0));
        i = end + 1;
        return { t: 'str', cps, cs };
      }
      if (c === '%') {
        const radix = { x: 16, d: 10, b: 2 }[body[i + 1]];
        if (!radix) fail('a number value is %x, %d or %b');
        i += 2;
        const first = num(radix);
        if (body[i] === '-') { i++; return { t: 'range', lo: first, hi: num(radix) }; }
        const cps = [first];
        while (body[i] === '.') { i++; cps.push(num(radix)); }
        return { t: 'str', cps, cs: true };
      }
      if (c === '<') {
        const end = body.indexOf('>', i);
        if (end < 0) fail('a prose value is not closed');
        i = end + 1;
        return { t: 'prose' };
      }
      return null;
    };
    const repetition = () => {
      const s = i;
      let min = 1;
      let max = 1;
      const m = /^(\d*)\*(\d*)/.exec(body.slice(i)) || /^(\d+)/.exec(body.slice(i));
      if (m) {
        i += m[0].length;
        if (m[0].includes('*')) { min = m[1] ? Number(m[1]) : 0; max = m[2] ? Number(m[2]) : Infinity; } else { min = max = Number(m[1]); }
      }
      const el = element();
      if (!el) { i = s; return null; }
      return min === 1 && max === 1 ? el : { t: 'rep', min, max, of: el };
    };
    const concatenation = () => {
      const of = [];
      for (;;) {
        ws();
        const r = repetition();
        if (!r) break;
        of.push(r);
      }
      if (of.length === 0) fail('an element is missing');
      return of.length === 1 ? of[0] : { t: 'seq', of };
    };
    function alternation() {
      const of = [concatenation()];
      for (;;) {
        ws();
        if (body[i] !== '/') break;
        i++;
        of.push(concatenation());
      }
      return of.length === 1 ? of[0] : { t: 'alt', of };
    }
    const tree = alternation();
    ws();
    if (i !== body.length) fail('the rule does not end');
    assert.ok(!rules.has(name), `annex-a.abnf line ${line}: ${name} is defined twice`);
    rules.set(name, tree);
  }
  return rules;
}

const fold = (cp) => (cp >= 0x41 && cp <= 0x5a ? cp + 0x20 : cp);

/** A matcher of whole texts for the rules of a grammar: `matches(rule, text)`. */
export function matcherOf(rules) {
  const ruleOf = (name) => {
    const r = rules.get(name) ?? CORE[name];
    assert.ok(r, `the rule ${name} is defined nowhere`);
    return r;
  };
  return function matches(name, text) {
    const cps = [...text].map((c) => c.codePointAt(0));
    const memo = new Map();
    // The set of positions where `node`, started at `pos`, can end.
    function ends(node, pos) {
      switch (node.t) {
        case 'rule': {
          const key = `${node.name} ${pos}`;
          if (memo.has(key)) return memo.get(key);
          memo.set(key, new Set()); // the annex has no left recursion; a loop would end here with no match
          const out = ends(ruleOf(node.name), pos);
          memo.set(key, out);
          return out;
        }
        case 'prose':
          return new Set([pos]);
        case 'range':
          return pos < cps.length && cps[pos] >= node.lo && cps[pos] <= node.hi ? new Set([pos + 1]) : new Set();
        case 'str': {
          for (let j = 0; j < node.cps.length; j++) {
            const c = cps[pos + j];
            if (c === undefined) return new Set();
            if (node.cs ? c !== node.cps[j] : fold(c) !== fold(node.cps[j])) return new Set();
          }
          return new Set([pos + node.cps.length]);
        }
        case 'seq': {
          let at = new Set([pos]);
          for (const part of node.of) {
            const next = new Set();
            for (const p of at) for (const e of ends(part, p)) next.add(e);
            at = next;
            if (at.size === 0) break;
          }
          return at;
        }
        case 'alt': {
          const out = new Set();
          for (const part of node.of) for (const e of ends(part, pos)) out.add(e);
          return out;
        }
        case 'rep': {
          const out = new Set();
          let at = new Set([pos]);
          const seen = new Set([pos]);
          if (node.min === 0) out.add(pos);
          for (let n = 1; n <= node.max && at.size > 0; n++) {
            const next = new Set();
            for (const p of at) for (const e of ends(node.of, p)) if (n < node.min || !seen.has(e)) next.add(e);
            for (const e of next) { seen.add(e); if (n >= node.min) out.add(e); }
            at = next;
          }
          return out;
        }
        default:
          throw new Error(`no node ${node.t}`);
      }
    }
    return ends(ruleOf(name), 0).has(cps.length);
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The vectors, and what the reader took each line as.

const VALUE_RULE = {
  BASE: 'base-value', Due: 'due-value', Input: 'input-value', Table: 'list-value', Ranges: 'list-value',
  Decides: 'list-value', Ignore: 'ignore-value', Effect: 'effect-value', Record: 'pinned-value', Mounts: 'pinned-value',
  Adopts: 'free-value', 'Applies to': 'free-value', Replaces: 'free-value', Follows: 'free-value', 'Use when': 'free-value',
  Names: 'free-value', Script: 'free-value', Connector: 'free-value', Meta: 'meta-value',
};
const FLAG = 'May be replaced';
// The tokens whose field line gives a `ref` line and no `field` line (format 3.7): their lines are found by the `ref`.
const REF_ONLY = new Set(['Adopts', 'Applies to', 'Replaces', 'Mounts']);

// The forms of each reserved word (suite/words.tsv, format 3.3), folded, by canonical word. The annex writes a token
// in its canonical English form and matches every form of its row (P21, P23): a line is held against its rule with
// the form it uses written back to the canonical one, and only when the form is one of the row.
const FORMS = new Map(readFileSync(join(REPO_ROOT, 'suite', 'words.tsv'), 'utf8').split('\n').slice(2).filter(Boolean)
  .map((row) => row.split('\t')).map((c) => [c[0], new Set(c.slice(1, 5).map(foldText))]));
assert.ok(FORMS.has('Use when') && FORMS.has('Tool') && FORMS.has('Views'), 'suite/words.tsv gives the rows of Use when, Tool and Views');

/**
 * A text that starts with a form of a reserved word and a colon, with the form written as the canonical word: `due : x`
 * gives `Due: x` (format 3.3: the form is matched after the fold, with the spaces and no-break spaces, U+00A0 and
 * U+202F, before the colon removed). For the flag `May be replaced.` the whole text is the form. A text whose start is no form of the row is
 * given back as it is, so that its rule refuses it. `BASE:` is a name and has one form (3.3).
 */
function canonical(text, word) {
  if (word === 'BASE') return text;
  const forms = FORMS.get(word === FLAG ? `${FLAG}.` : word);
  assert.ok(forms, `suite/words.tsv has no row ${word}`);
  if (word === FLAG) {
    const body = text.replace(/[ \t]+$/, '');
    return forms.has(foldText(body)) ? `${FLAG}.${text.slice(body.length)}` : text;
  }
  const colon = text.indexOf(':');
  if (colon < 0) return text;
  return forms.has(foldText(text.slice(0, colon).replace(/[ \u00a0\u202f]+$/, ''))) ? `${word}${text.slice(colon)}` : text;
}

/** A `BASE:` value with the form of `Views:` it uses written as the canonical one (P21). */
function canonicalBase(value) {
  const m = /^(\S+ )(.*)$/.exec(value);
  return m ? `${m[1]}${canonical(m[2], 'Views')}` : value;
}

/** The lines of a file as format 3.1 cuts them: CR LF, LF and a lone CR each end a line. */
const linesOf = (text) => {
  const lines = text.split(/\r\n|\n|\r/);
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
};

/**
 * The part of a line of a skill header that the rule `key-line` covers: from the key to the colon and the one space or
 * tab after it (or the end of the line). A sub-key of a mapping (clause (f), rule 2) is indented under its key: its
 * indentation is the mapping's, and the key line starts after it. The colon that ends the key is the first one that a
 * space, a tab or the end of the line follows, outside the quotes of a quoted key (a plain key holds no such colon, P11).
 */
function keyLineOf(text) {
  const t = text.replace(/^ +/, '');
  let i = 0;
  if (t[0] === '"') i = t.indexOf('"', 1) + 1 || t.length;
  else if (t[0] === "'") { i = 1; while (i < t.length && !(t[i] === "'" && t[i + 1] !== "'")) i += t[i] === "'" ? 2 : 1; i += 1; }
  for (; i < t.length; i++) if (t[i] === ':' && (i + 1 === t.length || t[i + 1] === ' ' || t[i + 1] === '\t')) return t.slice(0, i + 2);
  return t;
}

/** Every line the reader took as a line of a rule: `{ id, rule, text, where }`. */
function claimsOf(vector) {
  const files = new Map(Object.entries(vector.files || {}).map(([p, b64]) => [p, Buffer.from(b64, 'base64').toString('utf8')]));
  const lines = new Map();
  const lineOf = (path, n) => {
    if (!files.has(path)) return null;
    if (!lines.has(path)) lines.set(path, linesOf(files.get(path)));
    return lines.get(path)[n - 1] ?? null;
  };
  const raws = vector.facts.slice(0, -1).split('\n');
  const facts = raws.map((l) => JSON.parse(l));
  const valid = facts.some((f) => f[0] === 'state' && f[1] === 'valid');
  const fileOf = new Map();
  for (const f of facts) {
    if (f[0] === 'part') fileOf.set(f[1], f[1] === '.' ? 'AGENTS.md' : `${f[1]}/AGENTS.md`);
  }
  const objects = new Map();
  for (const f of facts) if (f[0] === 'object') { objects.set(f[1], { kind: f[2], file: f[4], first: f[5] }); if (!fileOf.has(f[1])) fileOf.set(f[1], f[4]); }
  const out = [];
  const claim = (rule, text, where) => { if (text !== null) out.push({ id: vector.id, rule, text, where }); };
  // A field line, with its token in the canonical form, and in a valid state its value.
  const claimField = (token, text, where) => {
    const line = canonical(text.replace(/^[ \t]+/, ''), token);
    claim('field-line', line, where);
    if (valid && token in VALUE_RULE) {
      const value = line.slice(token.length + 1).replace(/^[ \t]+/, '').replace(/[ \t]+$/, '');
      claim(VALUE_RULE[token], token === 'BASE' ? canonicalBase(value) : value, where);
    }
  };

  facts.forEach((f, n) => {
    switch (f[0]) {
      case 'object': {
        const [, , kind, , file, first] = f;
        if (first === 0 || kind === 'information') break;
        if (kind === 'way' && file.endsWith('SKILL.md') && first === 1) break; // a skill folder starts at its header
        const text = lineOf(file, first);
        claim('heading', text, `${file}:${first}`);
        if (kind === 'tool' && text !== null) claim('tool-title', canonical(text.replace(/^##[ \t]+/, '').replace(/[ \t]*$/, ''), 'Tool'), `${file}:${first}`);
        break;
      }
      case 'field': {
        const [, address, token, , line] = f;
        if (!(token in VALUE_RULE) && token !== FLAG) break;
        const file = fileOf.get(address);
        const text = file ? lineOf(file, line) : null;
        if (text === null) break;
        claimField(token, text, `${file}:${line}`);
        break;
      }
      case 'ref': {
        const [, file, line, , , use] = f;
        if (!REF_ONLY.has(use)) break;
        const text = lineOf(file, line);
        if (text !== null) claimField(use, text, `${file}:${line}`);
        break;
      }
      case 'meta': {
        const [, address, key, , line] = f;
        claim('meta-fact', raws[n], `facts of ${address}`);
        const file = fileOf.get(address);
        const text = file ? lineOf(file, line) : null;
        if (text === null) break;
        if (canonical(text.replace(/^[ \t]+/, ''), 'Meta').startsWith('Meta:')) {
          claimField('Meta', text, `${file}:${line}`);
        } else if (file.endsWith('SKILL.md')) {
          claim('key-line', keyLineOf(text), `${file}:${line} (${key})`);
        } else {
          claim('info-frontmatter-line', text, `${file}:${line} (${key})`);
        }
        break;
      }
      case 'row': {
        const [, address, line, kind] = f;
        if (kind === 'answer') break;
        const file = objects.get(address.split('[')[0])?.file;
        const text = file ? lineOf(file, line) : null;
        if (text === null) break;
        claim('row', text.trim(), `${file}:${line}`);
        if (kind === 'header') claim('delimiter', (lineOf(file, line + 1) ?? '').trim(), `${file}:${line + 1}`);
        break;
      }
      case 'example': {
        const [, , kind, , file, line] = f;
        if (kind === 'route') claim('example', lineOf(file, line), `${file}:${line}`);
        break;
      }
    }
  });

  // Every cell of a column that a `Ranges:` line names, in a valid state.
  if (valid) {
    const names = (s) => s.split(',').map((x) => x.trim());
    for (const f of facts) {
      if (f[0] !== 'field' || f[2] !== 'Ranges') continue;
      const header = facts.find((g) => g[0] === 'row' && g[1] === f[1] && g[3] === 'header');
      if (!header) continue;
      const columns = names(f[3]).map((n) => header.slice(4).indexOf(n)).filter((c) => c >= 0);
      for (const r of facts) {
        if (r[0] !== 'row' || r[1] !== f[1] || r[3] !== 'row') continue;
        for (const c of columns) claim('range-cell', r[4 + c], `${f[1]} line ${r[2]} column ${c + 1}`);
      }
    }
  }
  return out;
}

// The disagreements already reported to the person who edits the standard, each with the reason. A key is
// `<vector id> <rule> <where>`.
const KNOWN = new Map([
  ['rc1:effect-04-wrong-mod-order-e222 effect-value sk/SKILL.md:9', 'specs/format.md §3.3 allows (reversible, idempotent); Annex A write-mods rule in suite/annex-a.abnf not yet updated'],
  ['e:written-external-marks-reversed effect-value booking/SKILL.md:12', 'specs/format.md §3.3 allows (reversible, idempotent); Annex A write-mods rule in suite/annex-a.abnf not yet updated'],
  ['e:written-local-marks-reversed effect-value booking/SKILL.md:12', 'specs/format.md §3.3 allows (local, reversible, idempotent); Annex A write-mods rule in suite/annex-a.abnf not yet updated'],
]);

// ---------------------------------------------------------------------------------------------------------------

const grammar = readGrammar(readFileSync(join(REPO_ROOT, 'suite', 'annex-a.abnf'), 'utf8'));
const matches = matcherOf(grammar);

await test('the matcher built from suite/annex-a.abnf reads every rule and tells forms apart', () => {
  assert.ok(grammar.size >= 100, `annex-a.abnf gives ${grammar.size} rules`);
  for (const [rule, yes, no] of [
    ['heading', ['# A', '###', '## Tool: quote'], ['#######', ' # A', '#A']],
    ['field-line', ['BASE: 2.0.', 'Use when: a guest writes.  ', 'May be replaced.'], ['BASE:2.0.', 'Base: 2.0.', 'Title: x']],
    ['base-value', ['2.0.', '2.0. Views: pages-3.'], ['2.0', '2.0. Views: pages-3']],
    ['digest', [`sha256:${'0'.repeat(64)}`], [`sha256:${'A'.repeat(64)}`, `sha256:${'0'.repeat(63)}`]],
    ['range-cell', ['*', 'else', '10..', '..9', '1.5 kg', '2027-03-01..2027-04-01'], ['', 'ten', '1..2..3']],
    ['row', ['| a | b |', '|a|'], ['| a', 'a |']],
    ['delimiter', ['|---|:--:|', '| - |'], ['| a |', '||']],
    ['example', ['- a request => none', '- x => a, b'], ['- a request', '* x => a']],
    ['meta-fact', ['["meta","a","k","v",1]', '["meta","a","k","\\u001f",12]'], ['["meta","a","k","v",0]', '["meta","a","k","\\u0009",1]']],
    ['effect-value', ['files.write (local, idempotent): writes the file'], ['files.write (write): x', 'files: x']],
  ]) {
    for (const t of yes) assert.ok(matches(rule, t), `${rule} matches ${JSON.stringify(t)}`);
    for (const t of no) assert.ok(!matches(rule, t), `${rule} does not match ${JSON.stringify(t)}`);
  }
});

await test('every line of the vectors that the reader took as a heading, a field line, a value, a row, a delimiter, a range cell, an example, a header line or a meta line has the form of its rule in Annex A', () => {
  const vectors = gunzipSync(readFileSync(join(REPO_ROOT, 'suite', 'vectors.jsonl.gz'))).toString('utf8').split('\n').filter(Boolean);
  const manifestMatch = /^vectors\s+(\d+)\b/m.exec(readFileSync(join(REPO_ROOT, 'suite', 'MANIFEST'), 'utf8'));
  assert.ok(manifestMatch, 'suite/MANIFEST has a vectors count line');
  assert.equal(vectors.length, Number(manifestMatch[1]), 'suite/vectors.jsonl.gz matches the vectors count of suite/MANIFEST');
  const counts = new Map();
  const found = new Map();
  for (const line of vectors) {
    for (const c of claimsOf(JSON.parse(line))) {
      counts.set(c.rule, (counts.get(c.rule) ?? 0) + 1);
      if (!matches(c.rule, c.text)) found.set(`${c.id} ${c.rule} ${c.where}`, c.text);
    }
  }
  // Every rule checked here was met in the vectors; a rule met by none would be a check that checks nothing.
  const rules = ['heading', 'tool-title', 'field-line', 'base-value', 'due-value', 'input-value', 'list-value', 'ignore-value',
    'effect-value', 'pinned-value', 'free-value', 'meta-value', 'meta-fact', 'key-line', 'info-frontmatter-line', 'row',
    'delimiter', 'range-cell', 'example'];
  assert.deepEqual(rules.filter((r) => !counts.get(r)), [], 'each rule is checked on at least one line of the vectors');
  console.log(`      lines checked: ${[...counts].map(([r, n]) => `${r} ${n}`).join(', ')}`);
  const fresh = [...found].filter(([key]) => !KNOWN.has(key)).map(([key, text]) => `${key}: ${JSON.stringify(text)}`);
  const gone = [...KNOWN.keys()].filter((key) => !found.has(key));
  assert.deepEqual(fresh.slice(0, 20), [], `${fresh.length} lines the reader accepted do not have the form of their rule in Annex A. This is a defect of the issue (format 3.10): report it, and never change suite/ to close it`);
  assert.deepEqual(gone, [], 'a disagreement listed in KNOWN is no longer found: take it out of KNOWN in test/cases/format-grammar.mjs');
});

finish();
