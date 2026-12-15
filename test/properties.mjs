#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["files","cli"],"mechanism":["idempotent-witness-2pc-writes","preview-then-write-edits","ranked-lexical-graph-finder"]},"title":{"en":"Seeded property tests (`test/properties.mjs`): total reader and store parsers, injective witnesses, edit locality, and finder permutation invariance.","fr":"Tests par propriétés semés (`test/properties.mjs`): lecteur et analyseurs du magasin totaux, témoins injectifs, localité d'édition et invariance par permutation du moteur."}}
// X208: Seeded property tests: total reader, total side-store parsers (`kept`, intent, undone day files, usage/met,
// allowances, config), injective & order-invariant witness, edit locality (X227), finder total order & permutation
// invariance. Fixed seeds run in the gate (`npm run test:properties`); `--daily` adds the UTC date seed for weekly CI.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSuite } from './lib/harness.mjs';
import { prng } from './lib/prng.mjs';
import { readAllowances } from '../src/core/allowances.mjs';
import { loadConfig } from '../src/core/config.mjs';
import { parseIntent } from '../src/core/consent.mjs';
import { RefusalError } from '../src/core/envelope.mjs';
import { parseFacts } from '../src/core/facts.mjs';
import { readState } from '../src/core/m/program.mjs';
import { metLineOf } from '../src/core/met.mjs';
import { parseManifest } from '../src/core/plain.mjs';
import { undoneEntries } from '../src/core/undone.mjs';
import { sha256Hex } from '../src/core/hash.mjs';
import { proposalWitness } from '../src/core/witness.mjs';
import { LineEditor } from '../src/ops/apply/editor.mjs';
import { replace as replaceEdit } from '../src/ops/apply/edits/replace.mjs';
import { opFind } from '../src/ops/find.mjs';
import { createMessageCatalog } from '../src/core/messages.mjs';

const { test, finish } = createSuite({ summary: 'PROPERTIES SUMMARY', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

/** Generate arbitrary bytes (valid UTF-8, invalid UTF-8, JSON fragments, control chars, BOM, mixed EOLs). @param {() => number} rng @param {number} [maxLen] */
function randomBytes(rng, maxLen = 256) {
  const kind = Math.floor(rng() * 6);
  if (kind === 0) return Buffer.alloc(0);
  if (kind === 1) {
    const len = 1 + Math.floor(rng() * maxLen);
    const b = Buffer.allocUnsafe(len);
    for (let i = 0; i < len; i++) b[i] = Math.floor(rng() * 256);
    return b;
  }
  const atoms = ['{"', '"}', '\n', '\r\n', '\r', '\0', '\uFEFF', '---', '#', 'BASE: 2.0.', '[]', 'null', 'true', '123', 'path', 'sha256:', 'a'.repeat(40), 'é', '😀', '\\"'];
  const n = 1 + Math.floor(rng() * 18);
  let s = '';
  for (let i = 0; i < n; i++) s += atoms[Math.floor(rng() * atoms.length)];
  return Buffer.from(s, 'utf8');
}

const FIXED_SEEDS = [101, 20261206, 424242, 7777777, 99999999];
const DAILY_SEED = process.argv.includes('--daily')
  ? Number(new Date().toISOString().slice(0, 10).replace(/-/g, ''))
  : null;
const SEEDS = DAILY_SEED !== null ? [...FIXED_SEEDS, DAILY_SEED] : FIXED_SEEDS;

const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-x208-props-')));

try {
  await test('X208: total reader: readState never throws on 500 seeded arbitrary/malformed folders', () => {
    const rng = prng(SEEDS[0]);
    const names = ['AGENTS.md', 'note.md', 'sk/SKILL.md', 'examples.md', 'sub/AGENTS.md', 'data.bin'];
    for (let i = 0; i < 500; i++) {
      const files = new Map();
      const count = 1 + Math.floor(rng() * 4);
      for (let j = 0; j < count; j++) {
        files.set(names[Math.floor(rng() * names.length)], randomBytes(rng, 200));
      }
      const res = readState(files, [], []);
      assert.equal(typeof res.facts, 'string');
      assert.ok(res.facts.includes('["state",'), `seed iter ${i}: facts must end with a state line`);
    }
  });

  await test('X208: total store parsers: kept manifest, undone day, met.jsonl, allowances, and config never throw R09 on arbitrary bytes', () => {
    const rng = prng(SEEDS[1]);
    for (let i = 0; i < 500; i++) {
      const buf = randomBytes(rng, 300);

      // 1. `.base/kept` manifest parser: arbitrary bytes yield `{ corrupt }` or valid manifest, never throw
      const m = parseManifest(buf);
      assert.ok(m && (typeof m.corrupt === 'string' || m.files instanceof Map), `manifest iter ${i}`);

      // 1b. `pending/` intent parser: arbitrary bytes yield null or `{ base: string | null }`, never throw
      const intent = parseIntent(buf);
      assert.ok(intent === null || (typeof intent === 'object' && (intent.base === null || typeof intent.base === 'string')), `intent iter ${i}`);

      // 2. `undone/` day file parser: arbitrary bytes never throw
      if (i < 60) {
        const side = join(work, `side-${i}`);
        mkdirSync(join(side, 'undone'), { recursive: true });
        writeFileSync(join(side, 'undone', '2026-12-06.jsonl'), buf);
        const u = undoneEntries(side);
        assert.ok(Array.isArray(u));
      }

      // 3. `met.jsonl`, `allowances.jsonl`, and `config.json` on sample seeds
      if (i < 60) {
        const metPath = join(work, `met-${i}.jsonl`);
        writeFileSync(metPath, buf);
        const line = metLineOf(work, { file: metPath });
        assert.ok(line === null || typeof line === 'object');

        const allowPath = join(work, `allow-${i}.jsonl`);
        writeFileSync(allowPath, buf);
        try {
          readAllowances(allowPath, work);
        } catch (err) {
          assert.ok(err instanceof RefusalError, `allowances threw non-RefusalError: ${err}`);
          assert.notEqual(err.code, 'R09');
        }

        const cfgPath = join(work, `cfg-${i}.json`);
        writeFileSync(cfgPath, buf);
        try {
          loadConfig({ configPath: cfgPath, langFlag: null, standDir: work, rootDir: null });
        } catch (err) {
          assert.ok(err instanceof RefusalError, `config threw non-RefusalError: ${err}`);
          assert.equal(err.code, 'R07');
        }
      }
    }
  });

  await test('X208: proposalWitness is injective over 500 distinct byte pairs and invariant to path insertion order', () => {
    const rng = prng(SEEDS[2]);
    const seen = new Map();
    for (let i = 0; i < 500; i++) {
      /** @type {Array<[string, Buffer]>} */
      const a = [['AGENTS.md', Buffer.from(`a-${i}-${Math.floor(rng() * 1e9)}\n`)], ['n.md', Buffer.from(`x-${i}\n`)]];
      /** @type {Array<[string, Buffer]>} */
      const b = [['AGENTS.md', Buffer.from(`b-${i}-${Math.floor(rng() * 1e9)}\n`)], ['n.md', Buffer.from(`y-${i}\n`)]];
      const digestLines = (/** @type {Array<[string, Buffer]>} */ xs) => xs.map(([p, buf]) => /** @type {[string, string]} */ ([p, `sha256:${sha256Hex(buf)}`]));
      const w1 = proposalWitness(digestLines(a), digestLines(b));
      const w2 = proposalWitness(digestLines([...a].reverse()), digestLines([...b].reverse()));
      assert.equal(w1, w2, 'witness must be invariant to map order');
      assert.match(w1, /^v3:[0-9a-f]{64}$/);
      assert.equal(seen.has(w1), false, `collision at iter ${i}`);
      seen.set(w1, i);
    }
  });

  await test('X208 + X227: edit locality property over 300 seeded files with BOM, mixed EOLs, and trailing newline states', () => {
    const rng = prng(SEEDS[3]);
    const eolChoices = ['\n', '\r\n', '\r'];
    for (let i = 0; i < 300; i++) {
      const bom = rng() < 0.5 ? '\uFEFF' : '';
      const lineCount = 3 + Math.floor(rng() * 10);
      const rawLines = Array.from({ length: lineCount }, (_, k) => `line-${k}-seed-${i}-${Math.floor(rng() * 1000)}`);
      const rawEols = rawLines.map((_, k) => (k === lineCount - 1 && rng() < 0.5 ? '' : eolChoices[Math.floor(rng() * eolChoices.length)]));
      let rawStr = bom;
      for (let k = 0; k < lineCount; k++) rawStr += rawLines[k] + rawEols[k];
      const rawBuf = Buffer.from(rawStr, 'utf8');

      const targetIdx = Math.floor(rng() * lineCount);
      const replacement = `EDITED-${i}-${targetIdx}`;
      const files = new Map([['doc.md', Buffer.from(rawBuf)]]);
      const ed = new LineEditor(files);
      ed.setLineNow('doc.md', targetIdx, replacement);

      let expectedStr = bom;
      for (let k = 0; k < lineCount; k++) expectedStr += (k === targetIdx ? replacement : rawLines[k]) + rawEols[k];
      assert.equal(files.get('doc.md')?.equals(Buffer.from(expectedStr, 'utf8')), true, `locality violated at iter ${i}`);

      // spliceLines: replacing the last line (including !hadTrailing) with 2 lines must never glue them together
      const spFiles = new Map([['doc.md', Buffer.from(rawBuf)]]);
      const spEd = new LineEditor(spFiles);
      const repA = `SPLICE-A-${i}`;
      const repB = `SPLICE-B-${i}`;
      const hadTrailing = rawEols[lineCount - 1] !== '';
      const defEol = spEd.linesNow('doc.md').crlf ? '\r\n' : '\n';
      spEd.spliceLines('doc.md', lineCount - 1, 1, [repA, repB]);
      let expSplice = bom;
      for (let k = 0; k < lineCount - 1; k++) expSplice += rawLines[k] + rawEols[k];
      expSplice += repA + (hadTrailing ? rawEols[lineCount - 1] : defEol) + repB + (hadTrailing ? defEol : '');
      assert.equal(spFiles.get('doc.md')?.equals(Buffer.from(expSplice, 'utf8')), true, `spliceLines locality violated at iter ${i}`);

      // putLinesNow: replacing the last line with 2 lines and appending on !hadTrailing must preserve interior separators
      const putFiles = new Map([['doc.md', Buffer.from(rawBuf)]]);
      const putEd = new LineEditor(putFiles);
      putEd.putLinesNow('doc.md', [...rawLines.slice(0, lineCount - 1), repA, repB]);
      assert.equal(putFiles.get('doc.md')?.equals(Buffer.from(expSplice, 'utf8')), true, `putLinesNow replace-last violated at iter ${i}`);

      const appFiles = new Map([['doc.md', Buffer.from(rawBuf)]]);
      const appEd = new LineEditor(appFiles);
      appEd.putLinesNow('doc.md', [...rawLines, repA]);
      let expApp = bom;
      for (let k = 0; k < lineCount - 1; k++) expApp += rawLines[k] + rawEols[k];
      expApp += rawLines[lineCount - 1] + (hadTrailing ? rawEols[lineCount - 1] : defEol) + repA + (hadTrailing ? defEol : '');
      assert.equal(appFiles.get('doc.md')?.equals(Buffer.from(expApp, 'utf8')), true, `putLinesNow append violated at iter ${i}`);

      // replace edit: replacing one unique line leaves BOM, untouched EOLs, and trailing state byte-exact
      const repFiles = new Map([['doc.md', Buffer.from(rawBuf)]]);
      const repEd = new LineEditor(repFiles);
      const normRaw = rawBuf.toString('utf8').replace(/\r\n/g, '\n');
      const idx = normRaw.indexOf(rawLines[targetIdx]);
      const plan = { replaceFiles: new Map([['doc.md', [{ span: [idx, idx + rawLines[targetIdx].length], newText: replacement }]]]) };
      replaceEdit.execute([], { files: repFiles, editor: repEd, plan });
      assert.equal(repFiles.get('doc.md')?.equals(Buffer.from(expectedStr, 'utf8')), true, `replace locality violated at iter ${i}`);
    }

    // Strict parseIntent contract checks
    assert.deepEqual(parseIntent(Buffer.from('{"base":"abc"}\n')), { base: 'abc' });
    assert.deepEqual(parseIntent(Buffer.from('{"base":null}\n')), { base: null });
    assert.equal(parseIntent(Buffer.from([0xff, 0xfe])), null);
    assert.equal(parseIntent(Buffer.from('{"base":123}')), null);
    assert.equal(parseIntent(Buffer.from('[]')), null);
    assert.equal(parseIntent(Buffer.from('{}')), null);
  });

  await test('X208: finder total order & permutation invariance over 100 seeded folders and queries', () => {
    const rng = prng(SEEDS[4]);
    const vocab = ['deposit', 'booking', 'refund', 'guest', 'cancel', 'alpine', 'winter', 'invoice', 'quote', 'discount'];
    const catalog = createMessageCatalog('en');
    for (let i = 0; i < 100; i++) {
      /** @type {Array<[string, Buffer]>} */
      const entries = [];
      const rules = [];
      const ruleCount = 2 + Math.floor(rng() * 5);
      for (let r = 0; r < ruleCount; r++) {
        const w1 = vocab[Math.floor(rng() * vocab.length)];
        const w2 = vocab[Math.floor(rng() * vocab.length)];
        rules.push(`### Rule ${r} ${w1}\n\nAlways check ${w1} and ${w2}.\n`);
      }
      entries.push(['AGENTS.md', Buffer.from(`# Hut ${i}\nBASE: 2.0.\n\n## Rules\n\n${rules.join('\n')}`)]);
      const infoCount = 1 + Math.floor(rng() * 4);
      for (let k = 0; k < infoCount; k++) {
        const w1 = vocab[Math.floor(rng() * vocab.length)];
        const w2 = vocab[Math.floor(rng() * vocab.length)];
        entries.push([`doc-${k}.md`, Buffer.from(`# Doc ${k} ${w1}\n\nDetails on ${w1} and ${w2}.\n`)]);
      }
      const q = [vocab[Math.floor(rng() * vocab.length)], vocab[Math.floor(rng() * vocab.length)]];

      const run = (/** @type {Array<[string, Buffer]>} */ list) => {
        const files = new Map(list);
        const { facts: ft } = readState(files, [], []);
        const st = { sourceKind: 'disk', ref: { kind: 'disk', raw: 'disk' }, rootDir: work, files, other: [], dots: [], facts: parseFacts(ft) };
        return opFind(st, { words: q }, catalog).result.rows;
      };
      const r1 = run(entries);
      const r2 = run([...entries].reverse());
      assert.deepEqual(r1, r2, `permutation changed finder order at iter ${i}`);
    }
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
