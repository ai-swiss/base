#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["preview-then-write-edits"]},"title":{"en":"Refusal cases (`test/cases/refusals-registry.mjs`): retired words from earlier editions, edit nearest-line threshold, refusal registry uniqueness and door outcomes, and server `next:` filtering.","fr":"Cas refus (`test/cases/refusals-registry.mjs`): mots retirés des éditions antérieures, seuil de ligne proche, unicité et issues par porte du registre des refus, et filtrage serveur de `next:`."}}
// Group C (refus): X108c (retired 1.x & pre-2.0 words), X110 (refused edit names file & searched text, thresholded
// bounded nearest line), X111 (single refusal registry gate: distinct sentences in EN/FR, state clause, per-door
// outcomes, dead-end count), X127 (shorter guidance lines: find-none without formatting clause, published order),
// X136 (assistant-first next: door check: no unavailable command/tool like `data` at MCP server door).

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_ROOT, createSuite, runNode } from '../lib/harness.mjs';
import { parseRefusalRows } from '../../src/core/envelope.mjs';
import { createMessageCatalog } from '../../src/core/messages.mjs';
import { serverNextLines } from '../../src/ops/next-lines.mjs';
import { NEAR_LINE_MAX_BYTES, NEAR_LINE_MAX_LINES, NEAR_LINE_MIN_SIMILARITY } from '../../src/ops/apply/edits/replace.mjs';

const { test, finish } = createSuite({ summary: 'REFUSALS REGISTRY', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-c2-refus-')));
const runJson = (/** @type {string[]} */ args, /** @type {Record<string, unknown>} */ opts = {}) => {
  const res = runNode(CLI, ['--json', ...args], opts);
  return { status: res.status, env: JSON.parse(res.stdout), stderr: res.stderr };
};

try {
  // --- X108c: retired 1.x & pre-2.0 words ---
  await test('X108c: retired 1.x words (route, discover, status, init) refuse with R01 retired word and name base-from-1', () => {
    for (const word of ['route', 'discover', 'status', 'init', 'open', 'context', 'invoke', 'propose']) {
      const r = runJson([word]);
      assert.equal(r.status, 2, `${word}: expected exit 2`);
      assert.equal(r.env.refusal.code, 'R01', `${word}: expected R01`);
      assert.equal(r.env.refusal.cause, 'retired word', `${word}: must be retired word, not ${r.env.refusal.cause}`);
      assert.equal(r.env.refusal.argument, word);
      assert.ok(r.env.result?.hint?.includes('base-from-1'), `${word}: hint must name base-from-1: ${r.env.result?.hint}`);
    }
  });

  await test('X108c: retired pre-2.0 words (apply, impact, packages, --effect, v2: witness) refuse with R01 retired word and name 2.0 call', () => {
    /** @type {Array<[string[], string, string]>} */
    const retiredCases = [
      [['apply'], 'apply', 'change'],
      [['impact'], 'impact', 'change --from'],
      [['packages'], 'packages', 'check --packages'],
      [['run', 'a#tool-b', '--effect', 'read'], '--effect', 'allow'],
    ];
    for (const [args, expectedArg, expectedMention] of retiredCases) {
      const r = runJson(args);
      assert.equal(r.status, 2, `${args.join(' ')}: expected exit 2`);
      assert.equal(r.env.refusal.code, 'R01');
      assert.equal(r.env.refusal.cause, 'retired word', `${args.join(' ')}: got ${r.env.refusal.cause}`);
      assert.equal(r.env.refusal.argument, expectedArg);
      const hintText = r.env.result?.hint ?? r.env.next?.[0]?.text ?? '';
      assert.ok(hintText.includes(expectedMention), `${args.join(' ')}: hint/next must name ${expectedMention}: ${hintText}`);
    }
    const dir = join(work, 'v2-wit');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n');
    const rWit = runJson(['-C', dir, 'keep', `v2:${'a'.repeat(32)}`]);
    assert.equal(rWit.status, 2);
    assert.equal(rWit.env.refusal.code, 'R01');
    assert.equal(rWit.env.refusal.cause, 'retired word');
    const witHint = rWit.env.result?.hint ?? rWit.env.next?.[0]?.text ?? '';
    assert.ok(witHint.includes('v3:'), `v2: witness hint/next must name v3:: ${witHint}`);
  });

  // --- X110: refused edit names file, searched text, thresholded nearest line ---
  await test('X110: replace refusal names file and searched text; nearest_line given only above threshold and exists in file', () => {
    assert.ok(Number.isInteger(NEAR_LINE_MAX_LINES) && NEAR_LINE_MAX_LINES > 0);
    assert.ok(Number.isInteger(NEAR_LINE_MAX_BYTES) && NEAR_LINE_MAX_BYTES > 0);
    assert.ok(typeof NEAR_LINE_MIN_SIMILARITY === 'number' && NEAR_LINE_MIN_SIMILARITY > 0.3 && NEAR_LINE_MIN_SIMILARITY < 1);

    const dir = join(work, 'x110');
    mkdirSync(dir, { recursive: true });
    const content = '# Hut\nBASE: 2.0.\n\n## Rules\n\n### Deposit policy\n\nNever exceed 15% without written approval.\nDuplicate line here.\nDuplicate line here.\n';
    writeFileSync(join(dir, 'AGENTS.md'), content);
    const ch0 = runJson(['-C', dir, 'change']);
    runJson(['-C', dir, 'keep', ch0.env.result.witness]);

    // Close miss (above threshold): nearest_line returned and exists verbatim in file
    const close = runJson(['-C', dir, 'change', '--edit', 'AGENTS.md', '--old', 'Never exceed 15% without writen approval.', '--new', 'Never exceed 10%.']);
    assert.equal(close.status, 2);
    assert.equal(close.env.refusal.code, 'R05');
    assert.equal(close.env.refusal.cause, 'not found');
    assert.equal(close.env.result.file, 'AGENTS.md');
    assert.equal(close.env.result.searched, 'Never exceed 15% without writen approval.');
    assert.ok(close.env.result.nearest_line, 'close miss must include nearest_line');
    const fileLines = content.split('\n');
    assert.equal(fileLines[close.env.result.nearest_line.line - 1], close.env.result.nearest_line.text, 'nearest_line must exist verbatim in the file');

    // Distant miss (below threshold): no nearest_line
    const far = runJson(['-C', dir, 'change', '--edit', 'AGENTS.md', '--old', 'Quantum entanglement specification xyzzy', '--new', 'X']);
    assert.equal(far.status, 2);
    assert.equal(far.env.refusal.cause, 'not found');
    assert.equal(far.env.result.file, 'AGENTS.md');
    assert.equal(far.env.result.searched, 'Quantum entanglement specification xyzzy');
    assert.equal(far.env.result.nearest_line, null, 'distant miss below threshold must not guess a line');

    // Ambiguous match: names file and searched text
    const amb = runJson(['-C', dir, 'change', '--edit', 'AGENTS.md', '--old', 'Duplicate line here.', '--new', 'Unique.']);
    assert.equal(amb.status, 2);
    assert.equal(amb.env.refusal.cause, 'ambiguous');
    assert.equal(amb.env.result.file, 'AGENTS.md');
    assert.equal(amb.env.result.searched, 'Duplicate line here.');
  });

  // --- X111: single gate on the refusal registry ---
  await test('X111: every active refusal cause has its own distinct sentence in EN and FR, and a door outcome for all four doors', () => {
    const rows = parseRefusalRows(readFileSync(join(REPO_ROOT, 'suite-interface', 'refusals.tsv'), 'utf8'));
    const active = [...rows.values()].filter((r) => r.withdrawnIn === '');
    const en = createMessageCatalog('en');
    const fr = createMessageCatalog('fr');
    const seenEn = new Map();
    const seenFr = new Map();
    for (const r of active) {
      const key = `${r.code} ${r.cause}`;
      const msgEn = en.get(key);
      const msgFr = fr.get(key);
      assert.ok(msgEn && !seenEn.has(msgEn), `duplicate EN message for ${key} and ${seenEn.get(msgEn)}: ${msgEn}`);
      assert.ok(msgFr && !seenFr.has(msgFr), `duplicate FR message for ${key} and ${seenFr.get(msgFr)}: ${msgFr}`);
      seenEn.set(msgEn, key);
      seenFr.set(msgFr, key);
    }
    const doorsTsv = readFileSync(join(REPO_ROOT, 'data', 'refusal-doors.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
    const header = doorsTsv[0].split('\t');
    assert.deepEqual(header, ['code', 'cause', 'cli', 'server_read', 'server_write', 'studio']);
    const doorMap = new Map(doorsTsv.slice(1).map((l) => {
      const c = l.split('\t');
      return [`${c[0]} ${c[1]}`, { cli: c[2], server_read: c[3], server_write: c[4], studio: c[5] }];
    }));
    for (const r of active) {
      const key = `${r.code} ${r.cause}`;
      const d = doorMap.get(key);
      assert.ok(d, `missing door outcomes row for ${key}`);
      /** @type {Array<'cli' | 'server_read' | 'server_write' | 'studio'>} */
      const allCols = ['cli', 'server_read', 'server_write', 'studio'];
      for (const col of allCols) {
        assert.ok(d[col] && d[col].trim() !== '', `empty ${col} door outcome for ${key}`);
      }
      /** @type {Array<'server_read' | 'server_write' | 'studio'>} */
      const nonCliCols = ['server_read', 'server_write', 'studio'];
      for (const col of nonCliCols) {
        assert.ok(!/ask someone with a terminal|delete .* manually/i.test(d[col]), `forbidden dead-end wording in ${col} for ${key}: ${d[col]}`);
      }
    }
  });

  // --- X127 & X136: shorter guidance lines + assistant-first door check ---
  await test('X127 + X136: find-none drops formatting clause; server door strips unavailable CLI commands like `base data`', () => {
    const en = createMessageCatalog('en');
    const findNone = en.get('next find-none');
    assert.ok(!/format|markdown|heading/i.test(findNone), `find-none must not carry a formatting clause: ${findNone}`);

    const sample = [
      { id: 'find-none', text: 'search again; how to shape a folder: base -C /guide find <words>', call: null },
      { id: 'tidy', text: 'read base data guide/grammar-card.md', call: ['data', 'guide/grammar-card.md'] },
      { id: 'not-agreed', text: 'show the person what differs: base change', call: ['change'] },
    ];
    const adapted = serverNextLines(sample, new Set(['find', 'at', 'why', 'check', 'facts', 'change']));
    for (const n of adapted) {
      assert.ok(!/\bbase data\b/.test(n.text), `server next: must not name base data: ${n.text}`);
      if (n.call) assert.ok(n.call[0] !== 'data', `server next: call must not name data: ${JSON.stringify(n.call)}`);
    }
  });

  await test('O1-F6 + O1-S14: retired witness preserves parsed arguments on keep; duplicate --put path names option put', () => {
    const dir = join(work, 'o1-f6-s14');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n');
    // O1-F6: retired v2 witness on an already-parsed keep preserves arguments.witness; retired command word keeps {}.
    const retiredWit = `v2:${'b'.repeat(32)}`;
    const rWit = runJson(['-C', dir, 'keep', retiredWit]);
    assert.equal(rWit.status, 2);
    assert.equal(rWit.env.refusal.code, 'R01');
    assert.equal(rWit.env.refusal.cause, 'retired word');
    assert.equal(rWit.env.arguments?.witness, retiredWit, `keep retired witness must keep arguments.witness: ${JSON.stringify(rWit.env.arguments)}`);
    const rCmd = runJson(['route']);
    assert.deepEqual(rCmd.env.arguments, {}, 'retired command word before parsing keeps empty arguments');

    // O1-S14: two --put targeting the same path report option name 'put' as the R01 twice argument.
    const rPut = runJson(['-C', dir, 'change', '--put', 'a.md=', '--put', 'a.md=']);
    assert.equal(rPut.status, 2);
    assert.equal(rPut.env.refusal.code, 'R01');
    assert.equal(rPut.env.refusal.cause, 'twice');
    assert.equal(rPut.env.refusal.argument, 'put', `duplicate --put path must name option put: ${JSON.stringify(rPut.env.refusal)}`);
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
