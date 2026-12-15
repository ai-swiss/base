#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["exhaustive-decision-tables","preview-then-write-edits"]},"title":{"en":"Lossless table importer (`test/cases/import-table-lossless.mjs`): exact decimal sums, byte-exact Markdown round-trip against the table parser, keepable waiting files, and guide verification.","fr":"Convertisseur de tableaux sans perte (`test/cases/import-table-lossless.mjs`): sommes décimales exactes, aller-retour octet pour octet face au lecteur de tables, fichiers d'attente gardables et vérification du guide."}}
// X317: lossless CSV / pasted-cells -> `Table:` converter in contrib/ with exact decimal column checksums,
// 400-row byte-exact round-trip, change preview integration, and verified guide page `bring-in-a-table`.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { tableOf } from '../../src/core/m/table.mjs';
import { agreeFolder, createSuite, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'IMPORT TABLE LOSSLESS', source: new URL(import.meta.url), declares: /^await test\(/gm });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const CONVERTER = join(REPO_ROOT, 'contrib', 'import-table.mjs');
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-c4-table-')));
process.env.XDG_CONFIG_HOME = join(work, 'xdg');

await test('X317: 400-row CSV round-trip preserves every cell byte-for-byte, computes exact decimal sums, and detects any 1-digit mutation', async () => {
  const { columnChecksums, exactDecimalSum, parseBaseTable, parseTabular, renderBaseTable } = await import('../../contrib/import-table.mjs');

  // Build 400 deterministic tariff rows with tricky decimal fractions (0.1 + 0.2 traps in IEEE 754!).
  const headers = ['code', 'tier', 'price_chf', 'tax_chf'];
  const rows = [];
  for (let i = 1; i <= 400; i++) {
    const code = `SKU-${String(i).padStart(4, '0')}`;
    const tier = i % 3 === 0 ? 'member' : 'standard';
    const price = `${10 + (i % 50)}.${String((i * 7) % 100).padStart(2, '0')} CHF`;
    const tax = `0.${String((i * 13) % 100).padStart(2, '0')} CHF`;
    rows.push([code, tier, price, tax]);
  }
  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n') + '\n';

  const parsed = parseTabular(csv);
  assert.deepEqual(parsed.headers, headers);
  assert.equal(parsed.rows.length, rows.length);

  const md = renderBaseTable(parsed.headers, parsed.rows, { title: 'Tariff', keys: ['code', 'tier'], decides: ['price_chf', 'tax_chf'] });
  const roundTripped = parseBaseTable(md);
  assert.deepEqual(roundTripped.headers, headers);
  assert.equal(roundTripped.rows.length, rows.length);
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < headers.length; c++) {
      assert.ok(Buffer.from(roundTripped.rows[r][c], 'utf8').equals(Buffer.from(rows[r][c], 'utf8')), `byte mismatch at row ${r} col ${c}`);
    }
  }

  // Exact decimal sum check: 0.1 + 0.2 === 0.3 (not 0.30000000000000004!)
  assert.equal(exactDecimalSum(['0.1', '0.2']), '0.3');
  assert.equal(exactDecimalSum(['12.50 CHF', '0.25 CHF', '-1.75 CHF']), '11.00 CHF');

  const sums1 = columnChecksums(headers, rows);
  assert.equal(sums1.length, 4);
  assert.ok(sums1[2].decimalSum && sums1[2].decimalSum.endsWith(' CHF'), JSON.stringify(sums1[2]));

  // Mutating a single digit (e.g., 4 -> 9) in row 237 changes BOTH its decimal sum AND its column digest.
  const mutated = rows.map((r) => [...r]);
  mutated[237][2] = '999.99 CHF';
  const sums2 = columnChecksums(headers, mutated);
  assert.notEqual(sums2[2].decimalSum, sums1[2].decimalSum, 'decimal sum must change on 1-cell edit');
  assert.notEqual(sums2[2].sha256, sums1[2].sha256, 'column sha256 must change on 1-cell edit');
});

await test('X317: pasted TSV cells convert through base change --edits - without writing disk and print row count + checksums', () => {
  const hut = join(work, 'hut-x317');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
  agreeFolder(hut);

  const tsv = 'guest\tprice\nmember\t45.00 CHF\nstandard\t60.50 CHF\nelse\t75.25 CHF\n';
  const r = spawnSync(process.execPath, [
    CONVERTER, '-C', hut, '--input', '-', '--file', 'tariffs.md', '--title', 'Tariffs', '--keys', 'guest', '--decides', 'price', '--base', CLI,
  ], { input: tsv, encoding: 'utf8', timeout: 30000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /rows:\s*3/, r.stdout);
  assert.match(r.stdout, /180\.75 CHF/, r.stdout);
  assert.match(r.stdout, /v3:[0-9a-f]{32}/, `expected change witness in output:\n${r.stdout}`);
  assert.equal(existsSync(join(hut, 'tariffs.md')), false, 'converter must preview through change, never write without yes');
});

await test('X317: guide page bring-in-a-table exists and the whole guide folder passes base check with 0 errors', () => {
  const page = join(REPO_ROOT, 'assets', 'guide', 'pages', 'shape', 'bring-in-a-table', 'SKILL.md');
  assert.ok(existsSync(page), `missing guide page: ${page}`);
  const text = readFileSync(page, 'utf8');
  assert.match(text, /import-table\.mjs/, 'guide page must reference contrib/import-table.mjs');
  assert.match(text, /checksum|sum/i, 'guide page must mention equality proof / checksums');

  const chk = runNode(CLI, ['-C', join(REPO_ROOT, 'assets', 'guide', 'pages'), '--json', 'check'], { cwd: work });
  assert.equal(chk.status, 0, chk.stderr + chk.stdout);
  const env = JSON.parse(chk.stdout);
  assert.equal(env.result.errors, 0, JSON.stringify(env.result.findings));
});

await test('B6: renderBaseTable aligns strictly with BASE tableOf/cutRow, refuses non-round-trippable cells, and previews via keepable waiting file', async () => {
  const { parseBaseTable, renderBaseTable } = await import('../../contrib/import-table.mjs');

  // 1. Backslashes, trailing backslash, pipe, and backslash+pipe MUST round-trip byte-for-byte through BASE's real tableOf.
  const headers = ['code', 'note'];
  const rows = [
    ['k1', 'back\\slash'],
    ['k2', 'trail\\'],
    ['k3', 'pipe|here'],
    ['k4', 'pipe\\|esc'],
  ];
  const md = renderBaseTable(headers, rows, { title: 'Special', keys: ['code'], decides: ['note'] });
  const rawTableLines = md.split('\n').map((text, idx) => ({ line: idx + 1, text })).filter((l) => l.text.startsWith('|'));
  const baseParsed = tableOf(rawTableLines);
  assert.ok(baseParsed !== null, `BASE tableOf returned null for:\n${md}`);
  assert.deepEqual(baseParsed.header.cells, headers);
  assert.deepEqual(baseParsed.rows.map((r) => r.cells), rows, 'BASE tableOf cells must match source cells byte-for-byte');
  assert.deepEqual(parseBaseTable(md).rows, rows);

  // 2. Embedded newlines and boundary whitespace MUST be explicitly refused (naming row & column).
  assert.throws(
    () => renderBaseTable(['k', 'v'], [['a', 'line1\nline2']], { title: 'T', keys: ['k'] }),
    /row 2.*column/i,
    'embedded newline must be refused naming row and column',
  );
  assert.throws(
    () => renderBaseTable(['k', 'v'], [['a', ' padded']], { title: 'T', keys: ['k'] }),
    /row 2.*column/i,
    'leading whitespace must be refused naming row and column',
  );
  assert.throws(
    () => renderBaseTable(['k', 'v'], [['a', 'padded ']], { title: 'T', keys: ['k'] }),
    /row 2.*column/i,
    'trailing whitespace must be refused naming row and column',
  );

  // 3. Preview writes waiting file under .proposed/ so `base keep <witness> --put <file>=.proposed/<file>.txt` works directly!
  const hut = join(work, 'hut-b6-keep');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
  agreeFolder(hut);
  const tsv = 'guest\tprice\nmember\t45.00 CHF\nelse\t75.00 CHF\n';
  const r = spawnSync(process.execPath, [
    CONVERTER, '-C', hut, '--input', '-', '--file', 'rates.md', '--title', 'Rates', '--keys', 'guest', '--decides', 'price', '--base', CLI, '--json',
  ], { input: tsv, encoding: 'utf8', timeout: 30000 });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  const witness = out.change?.result?.witness;
  assert.ok(typeof witness === 'string' && witness.startsWith('v3:'), JSON.stringify(out.change));
  assert.ok(existsSync(join(hut, '.proposed', 'rates.md.txt')), 'preview must save keepable waiting file under .proposed/rates.md.txt');
  const kept = runNode(CLI, ['-C', hut, '--json', 'keep', witness, '--put', 'rates.md=.proposed/rates.md.txt'], { cwd: work });
  assert.equal(kept.status, 0, kept.stderr + kept.stdout);
  assert.equal(JSON.parse(kept.stdout).result.outcome, 'kept');
  assert.ok(existsSync(join(hut, 'rates.md')), 'rates.md must be written after base keep');
  const chk = runNode(CLI, ['-C', hut, '--json', 'check'], { cwd: work });
  assert.equal(chk.status, 0, chk.stderr + chk.stdout);
});

await test('M5: detectDelimiter ignores quoted delimiters, parseTabular rejects trailing chars after quote, exactDecimalSum handles tight units/leading dot/scientific notation', async () => {
  const { exactDecimalSum, parseTabular } = await import('../../contrib/import-table.mjs');

  // 1. Semicolon-delimited CSV with comma inside quoted header.
  const semi = '"prix, tva";code\n"10,00";A1\n"20,00";A2\n';
  const parsed = parseTabular(semi);
  assert.deepEqual(parsed.headers, ['prix, tva', 'code']);
  assert.deepEqual(parsed.rows, [['10,00', 'A1'], ['20,00', 'A2']]);

  // 2. Trailing characters after closing quote rejected.
  assert.throws(() => parseTabular('a,b\n"abc"def,1\n'), /quote/i, 'characters after closing quote must throw');

  // 3. Tight units (no space), leading dot, exact BigInt scientific notation, trailing `-` else row, and rejection of ambiguous digit tails/ISO dates.
  assert.equal(exactDecimalSum(['8.1%', '1.9%']), '10.0%');
  assert.equal(exactDecimalSum(['50€', '25€']), '75€');
  assert.equal(exactDecimalSum(['.5', '0.25']), '0.75');
  assert.equal(exactDecimalSum(['1e5', '2.5e2']), '100250');
  assert.equal(exactDecimalSum(['1.5e-2', '0.005']), '0.020');
  assert.equal(exactDecimalSum(['10 CHF', '20 CHF']), '30 CHF');
  assert.equal(exactDecimalSum(['10', '20', '-']), '30', 'trailing `-` on an else row is skipped when numeric cells precede it');
  assert.equal(exactDecimalSum(['-']), null, 'a lone `-` is not a numeric column');
  assert.equal(exactDecimalSum(['1 250', '2 250']), null, 'grouped numbers with digit tail must not produce a false sum');
  assert.equal(exactDecimalSum(["1'250", "2'250"]), null, 'apostrophe-grouped numbers must not produce a false sum');
  assert.equal(exactDecimalSum(['2026-12-07', '2027-12-07']), null, 'ISO dates must not be summed as numbers');
});

await test('F3-23: a --title with a line feed or another control, and a --keys, --ranges or --decides that names no column, are refused with code 2 before anything is written; nothing reaches the document', () => {
  const csv = 'a,b\nx,1\n';
  for (const [word, extra] of [
    ['--title', ['--title', 'T\nDecides: b', '--keys', 'a']],
    ['--title', ['--title', 'T\u0007', '--keys', 'a']],
    ['--title', ['--title', ' ', '--keys', 'a']],
    ['--keys', ['--title', 'T', '--keys', 'nosuch']],
    ['--keys', ['--title', 'T', '--keys', ',']],
    ['--ranges', ['--title', 'T', '--keys', 'a', '--ranges', 'c']],
    ['--decides', ['--title', 'T', '--keys', 'a', '--decides', 'nosuch']],
  ]) {
    const r = spawnSync(process.execPath, [CONVERTER, '--input', '-', ...extra], { input: csv, encoding: 'utf8', timeout: 30000 });
    assert.equal(r.status, 2, `${JSON.stringify(extra)}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, new RegExp(`^import-table: usage: ${word} `), JSON.stringify(extra));
    assert.equal(r.stdout, '', JSON.stringify(extra));
  }
});

await test('F3-23: a semicolon file with decimal commas is summed with the comma; a tab file with decimal commas is not summed and says why (unsummed decimal-comma) until --decimal-comma; a point column of a semicolon file is still summed with the point', () => {
  const run = (/** @type {string} */ input, /** @type {string[]} */ extra = []) => {
    const r = spawnSync(process.execPath, [CONVERTER, '--input', '-', '--title', 'T', '--keys', 'k', '--json', ...extra], { input, encoding: 'utf8', timeout: 30000 });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout).columns.map((/** @type {any} */ c) => [c.column, c.decimalSum, c.decimalMark, c.unsummed]);
  };
  assert.deepEqual(run('k;p;q\nx;1,10;0.5\ny;2,25;1.25\n'), [['k', null, null, null], ['p', '3,35', ',', null], ['q', '1.75', '.', null]]);
  assert.deepEqual(run('k\tp\nx\t1,10\ny\t2,25\n'), [['k', null, null, null], ['p', null, null, 'decimal-comma']]);
  assert.deepEqual(run('k\tp\nx\t1,10\ny\t2,25\n', ['--decimal-comma']), [['k', null, null, null], ['p', '3,35', ',', null]]);
  // Integers read alike with either mark, and are summed with the point.
  assert.deepEqual(run('k;p\nx;1\ny;2\n'), [['k', null, null, null], ['p', '3', '.', null]]);
});

finish();
