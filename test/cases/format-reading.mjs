#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["files","cli"],"mechanism":["recursive-parts","folder-exclusion-ignore"]},"title":{"en":"Lecture cases (`test/cases/format-reading.mjs`): no-symlink reads, linear header and `BASE:` parsers, chunked fold, `E116` continuation, edit locality, UTC allowance dates, and byte-identical lookups.","fr":"Cas lecture (`test/cases/format-reading.mjs`): lecture sans lien, analyseurs linéaires d'en-tête et de `BASE:`, pliage par tranches, poursuite sur `E116`, localité d'édition, dates UTC et réponses identiques au bit près."}}
// Group B (lecture): X221 (no-symlink read primitive & import gate), X225 (total reader & finder, linear parsers,
// chunked fold, E116 on unreadable file, strict byte names, streaming digests, memory ceiling), X227 (edit locality:
// untouched lines keep exact bytes, mixed EOLs, BOM, missing trailing newline), X235 (bit-exact determinism across
// TZ/locale/mtimes, UTC allowance date, static clock/mtime/env inventory).

import assert from 'node:assert/strict';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import { REPO_ROOT, createSuite, permissionBitsBind, runNode } from '../lib/harness.mjs';
import { today } from '../../src/core/allowances.mjs';
import { NOT_REGULAR } from '../../src/core/consent.mjs';
import { hashNoFollow, readNoFollow } from '../../src/core/fsport.mjs';
import { sameFile as sameFileIdentity } from '../../src/core/file-identity.mjs';
import { sha256Hex } from '../../src/core/hash.mjs';
import { scanInformationHeader } from '../../src/core/m/header.mjs';
import { baseValue } from '../../src/core/m/fields.mjs';
import { programSuite, readState } from '../../src/core/m/program.mjs';
import { FOLDER_LOAD_BYTE_LIMIT, hashDiskTree, readDiskTree } from '../../src/core/sources.mjs';
import { searchFold } from '../../src/ops/find/fold.mjs';
import { LineEditor } from '../../src/ops/apply/editor.mjs';
import { joinLinesToBuf, splitFileToLines } from '../../src/ops/apply/lines.mjs';

const { test, finish } = createSuite({ summary: 'FORMAT READING', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-c2-lecture-')));

/** Collect every .mjs file under a directory. @param {string} dir @returns {string[]} */
function mjsFiles(dir) {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...mjsFiles(abs));
    else if (ent.name.endsWith('.mjs')) out.push(abs);
  }
  return out;
}

try {
  // --- X221: no-symlink read primitive & import gate ---
  await test('X221: readNoFollow never follows a symlink and returns NOT_REGULAR', () => {
    const dir = join(work, 'x221-link');
    mkdirSync(dir, { recursive: true });
    const target = join(dir, 'outside.txt');
    const link = join(dir, 'link.md');
    writeFileSync(target, 'secret\n');
    symlinkSync(target, link);
    assert.equal(readNoFollow(link), NOT_REGULAR);
    assert.equal(readNoFollow(join(dir, 'missing.md')), null);
    const targetBytes = readNoFollow(target);
    assert.ok(Buffer.isBuffer(targetBytes));
    assert.equal(targetBytes.toString('utf8'), 'secret\n');
  });

  await test('X221: sameFileIdentity compares bigint dev/ino including 64-bit Windows IDs and zero-ino volumes', () => {
    const bigA = { dev: 0x12345678n, ino: (1n << 55n) + 7n, size: 10n, mtimeNs: 100n };
    const bigB = { dev: 0x12345678n, ino: (1n << 55n) + 8n, size: 10n, mtimeNs: 100n };
    const diffVol = { dev: 0x87654321n, ino: (1n << 55n) + 7n, size: 10n, mtimeNs: 100n };
    assert.equal(sameFileIdentity(bigA, { ...bigA }), true);
    assert.equal(sameFileIdentity(bigA, bigB), false, 'distinct 64-bit file IDs above 2^53 must not collapse');
    assert.equal(sameFileIdentity(bigA, diffVol), false, 'distinct volume serial numbers must not match');
    // A file index of 0 proves nothing: never the same file, whatever size and mtime say.
    const zeroA = /** @type {{ dev: bigint, ino: bigint }} */ ({ dev: 1n, ino: 0n, size: 42n, mtimeNs: 999n });
    assert.equal(sameFileIdentity(zeroA, /** @type {{ dev: bigint, ino: bigint }} */ ({ dev: 1n, ino: 0n, size: 42n, mtimeNs: 999n })), false);
    assert.equal(sameFileIdentity(zeroA, /** @type {{ dev: bigint, ino: bigint }} */ ({ dev: 1n, ino: 0n, size: 43n, mtimeNs: 999n })), false);
  });

  await test('X221: import gate: product folder readers use readNoFollow, never raw readFileSync on folder paths', () => {
    const ALLOWED_READFILE = new Set([
      'src/core/data.mjs',
      'src/core/m/index.mjs',
      'src/core/m/identity.mjs',
      'src/core/sources.mjs', // allowed ONLY for readFileSync(0) stdin
      'src/cli.mjs', // allowed ONLY for readFileSync(0) stdin
      // Internal store / lock / git / audit / O_NOFOLLOW-fd helpers (C1, C4, C5): never read product folder trees by path
      'src/core/agreements.mjs',
      'src/core/audit-inspect.mjs',
      'src/core/gitbind.mjs',
      'src/core/lock.mjs',
      'src/core/run-log.mjs',
      'src/core/owned-file.mjs',
      'src/core/sync-store.mjs',
      'src/core/wrote-snapshot.mjs',
      'src/core/wrote.mjs',
      'src/ops/check/store-audit.mjs',
      'src/ops/proposal.mjs',
      'src/server/core-helpers.mjs',
      'src/server/drafts.mjs',
      'src/server/export-audit.mjs',
    ]);
    const offenders = [];
    for (const file of mjsFiles(join(REPO_ROOT, 'src'))) {
      const rel = relative(REPO_ROOT, file).replace(/\\/g, '/');
      const text = readFileSync(file, 'utf8');
      if (!/\breadFileSync\s*\(/.test(text)) continue;
      if (!ALLOWED_READFILE.has(rel)) {
        offenders.push(rel);
      } else if (rel === 'src/core/sources.mjs' || rel === 'src/cli.mjs') {
        const calls = [...text.matchAll(/\breadFileSync\s*\(([^)]*)\)/g)].map((m) => m[1].trim());
        for (const arg of calls) {
          if (arg !== '0') offenders.push(`${rel}: readFileSync(${arg})`);
        }
      }
    }
    assert.deepEqual(offenders, [], `product reads must use readNoFollow: ${offenders.join(', ')}`);
  });

  // --- X225: total reader & finder on any input ---
  await test('X225: linear parsers handle 1M+ quoted info header values and BASE: lines without stack overflow', () => {
    const inner = 'a'.repeat(500_000);
    const bigVal = `"${inner}"`;
    const t0 = performance.now();
    const h = scanInformationHeader(['---', `note: ${bigVal}`, '---', '# Doc']);
    assert.equal(h.metas.length, 1);
    assert.equal(h.metas[0].value, inner);
    assert.ok(performance.now() - t0 < 2000, 'scanInformationHeader must run in linear time');

    const badVal = `"${inner}`;
    const hBad = scanInformationHeader(['---', `note: ${badVal}`, '---', '# Doc']);
    assert.equal(hBad.metas.length, 0);

    const manyViews = `2.0. Views: ${Array.from({ length: 100_000 }, () => 'a').join(', ')}.`;
    const t1 = performance.now();
    const b = baseValue(manyViews, programSuite().words);
    assert.equal(b.unknownView, true);
    assert.ok(performance.now() - t1 < 2000, 'baseValue must run in linear time');
  });

  await test('X225: searchFold handles 150,000-letter non-ASCII stretch without RangeError', () => {
    const { words } = searchFold();
    const giant = `é${'a'.repeat(150_000)}`;
    const got = words(giant);
    assert.equal(got.length, 1);
    assert.equal(got[0].length, giant.length);
  });

  await test('X225: unreadable file on disk becomes E116 and loader continues serving the rest of the folder', () => {
    if (!permissionBitsBind()) return;
    const dir = join(work, 'x225-e116');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n\n## Rules\n\n### Quiet hours\n\nAfter 22:00.\n');
    const locked = join(dir, 'locked.md');
    writeFileSync(locked, '# Locked\n\nSecret.\n');
    chmodSync(locked, 0o000);
    try {
      const tree = readDiskTree(dir, 'disk');
      assert.ok(tree.unreadable && tree.unreadable.has('locked.md'), `locked.md must be recorded in unreadable: ${JSON.stringify([...(tree.unreadable ?? [])])}`);
      assert.ok(tree.files.has('AGENTS.md'), 'AGENTS.md must still be loaded');
      const findRes = runNode(CLI, ['-C', dir, '--json', 'find', 'quiet']);
      assert.equal(findRes.status, 0, findRes.stdout + findRes.stderr);
      const env = JSON.parse(findRes.stdout);
      assert.equal(env.exit, 0);
      assert.ok(env.result.rows.length >= 1, 'find must still answer from readable files');
    } finally {
      chmodSync(locked, 0o644);
    }
  });

  await test('X225: memory ceiling FOLDER_LOAD_BYTE_LIMIT is declared as a positive byte constant and enforced', () => {
    assert.equal(typeof FOLDER_LOAD_BYTE_LIMIT, 'number');
    assert.equal(FOLDER_LOAD_BYTE_LIMIT, 256 * 1024 * 1024);
    const dir = join(work, 'x225-limit');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n');
    writeFileSync(join(dir, 'big.md'), 'x'.repeat(2048));
    const tree = readDiskTree(dir, 'disk', { maxBytes: 1024 });
    assert.ok(tree.unreadable.has('big.md'), 'file exceeding byte limit must be marked unreadable (E116)');
    assert.match(tree.unreadable.get('big.md') ?? '', /too large for this reader/);
  });

  // --- X227: edit locality ---
  await test('X227: splitFileToLines/joinLinesToBuf and LineEditor preserve BOM, mixed EOLs, and missing trailing newline', () => {
    // Mixed EOLs + BOM + no trailing newline
    const raw = Buffer.from('\uFEFF# Title\r\nBASE: 2.0.\n\n## Rules\r\n\r\n### One\nBody one', 'utf8');
    const fp = splitFileToLines(raw);
    assert.equal(fp.bom, true);
    assert.equal(fp.hadTrailing, false);
    const rebuilt = joinLinesToBuf(fp.lines, fp.crlf, fp);
    assert.equal(rebuilt.equals(raw), true, `round-trip mismatch:\nexpected: ${JSON.stringify(raw.toString('utf8'))}\ngot:      ${JSON.stringify(rebuilt.toString('utf8'))}`);

    // Editing one line touches ONLY that line's bytes; every other byte (BOM, mixed CRLF/LF, no trailing LF) is identical
    const files = new Map([['AGENTS.md', Buffer.from(raw)]]);
    const ed = new LineEditor(files);
    ed.setLineNow('AGENTS.md', 5, '### Two');
    const expected = Buffer.from('\uFEFF# Title\r\nBASE: 2.0.\n\n## Rules\r\n\r\n### Two\nBody one', 'utf8');
    const edited = files.get('AGENTS.md');
    assert.equal(edited?.equals(expected), true, `edit altered untouched bytes:\nexpected: ${JSON.stringify(expected.toString('utf8'))}\ngot:      ${JSON.stringify(edited?.toString('utf8'))}`);
  });

  // --- X235: bit-exact determinism ---
  await test('X235: allowance today() uses UTC date, never local timezone', () => {
    // 2026-12-06T23:30:00Z is 2026-12-07 in UTC+2 and 2026-12-06 in UTC
    const nearMidnight = new Date('2026-12-06T23:30:00.000Z');
    assert.equal(today(nearMidnight), '2026-12-06');
  });

  await test('X235: lookup answers are byte-identical across hostile TZ, locale, and shifted mtimes', () => {
    const dirA = join(work, 'x235-a');
    const dirB = join(work, 'x235-b');
    mkdirSync(dirA, { recursive: true });
    writeFileSync(join(dirA, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n\n## Rules\n\n### Deposit\n\nTake 20% deposit.\n');
    const dry = JSON.parse(runNode(CLI, ['-C', dirA, '--json', 'change']).stdout);
    runNode(CLI, ['-C', dirA, '--json', 'keep', dry.result.witness]);
    cpSync(dirA, dirB, { recursive: true });
    // Shift mtimes on copy B by 3 days
    const past = new Date('2025-01-15T00:00:00Z');
    utimesSync(join(dirB, 'AGENTS.md'), past, past);

    const a = runNode(CLI, ['-C', dirA, '--json', 'find', 'deposit'], { env: { TZ: 'UTC', LC_ALL: 'C' } });
    // Shift mtimes on the agreed folder by 3 days and query under hostile TZ and Turkish locale
    utimesSync(join(dirA, 'AGENTS.md'), past, past);
    const b = runNode(CLI, ['-C', dirA, '--json', 'find', 'deposit'], { env: { TZ: 'Pacific/Kiritimati', LC_ALL: 'tr_TR.UTF-8' } });
    assert.equal(a.status, 0, a.stderr);
    assert.equal(b.status, 0, b.stderr);
    assert.equal(a.stdout, b.stdout, 'agreed lookup JSON must be byte-identical across TZ, locale, and mtime');
    // And on a second copy with its own agreement, answers match byte-for-byte too
    const dryB = JSON.parse(runNode(CLI, ['-C', dirB, '--json', 'change']).stdout);
    runNode(CLI, ['-C', dirB, '--json', 'keep', dryB.result.witness]);
    const c = runNode(CLI, ['-C', dirB, '--json', 'find', 'deposit'], { env: { TZ: 'America/Los_Angeles', LC_ALL: 'de_CH.UTF-8' } });
    assert.equal(c.status, 0, c.stderr);
    assert.equal(a.stdout, c.stdout, 'second agreed copy must produce byte-identical lookup JSON');
  });

  await test('X235: readState gives identical facts for repeated runs regardless of insertion order', () => {
    const f1 = new Map([
      ['AGENTS.md', Buffer.from('# Hut\nBASE: 2.0.\n\n## Rules\n\n### One\n\nText.\n')],
      ['a.md', Buffer.from('# A\n\nAlpha.\n')],
      ['b.md', Buffer.from('# B\n\nBeta.\n')],
    ]);
    const f2 = new Map([...f1.entries()].reverse());
    assert.equal(readState(f1).facts, readState(f2).facts);
  });

  // --- M2 (X227): preserve POSIX mode bits on edited executable files ---
  await test('X227: keeping an edit on an executable file (0o755) preserves POSIX mode bits', () => {
    if (!permissionBitsBind()) return;
    const dir = join(work, 'x227-mode');
    mkdirSync(join(dir, 'sk'), { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n');
    const script = join(dir, 'sk', 'calc.sh');
    writeFileSync(script, '#!/bin/sh\necho one\n');
    chmodSync(script, 0o755);
    const initDry = JSON.parse(runNode(CLI, ['-C', dir, '--json', 'change']).stdout);
    assert.equal(runNode(CLI, ['-C', dir, '--json', 'keep', initDry.result.witness]).status, 0);
    const editDry = JSON.parse(runNode(CLI, ['-C', dir, '--json', 'change', '--edit', 'sk/calc.sh', '--old', 'echo one', '--new', 'echo two']).stdout);
    assert.equal(editDry.exit, 0);
    const kept = runNode(CLI, ['-C', dir, '--json', 'keep', editDry.result.witness, '--edit', 'sk/calc.sh', '--old', 'echo one', '--new', 'echo two']);
    assert.equal(kept.status, 0, kept.stdout + kept.stderr);
    assert.equal(statSync(script).mode & 0o777, 0o755, 'executable mode bits must be preserved after keep');
  });

  // --- M9 (X221): undo --list skips symlinks inside .proposed/ without following ---
  await test('X221: undo --list skips symlinks planted inside .proposed/ without following them', () => {
    const dir = join(work, 'x221-undo-link');
    mkdirSync(join(dir, '.proposed'), { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n');
    const outside = join(work, 'x221-undo-secret.txt');
    writeFileSync(outside, 'secret outside\n');
    symlinkSync(outside, join(dir, '.proposed', 'evil.txt'));
    writeFileSync(join(dir, '.proposed', 'real.txt'), 'real\n');
    const res = runNode(CLI, ['-C', dir, '--json', 'undo', '--list']);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const env = JSON.parse(res.stdout);
    const paths = (env.result.proposals || []).map((/** @type {{ path: string }} */ p) => p.path);
    assert.ok(paths.includes('.proposed/real.txt'), 'regular file in .proposed/ must be listed');
    assert.ok(!paths.includes('.proposed/evil.txt'), 'symlink in .proposed/ must not be followed or listed');
  });

  // --- M10 (X225): streaming 64 KiB chunk hash under O_NOFOLLOW ---
  await test('X225: hashNoFollow and hashDiskTree stream SHA-256 in 64 KiB chunks under O_NOFOLLOW', () => {
    const dir = join(work, 'x225-stream-hash');
    mkdirSync(dir, { recursive: true });
    const big = Buffer.alloc(160 * 1024, 0x61);
    const bigPath = join(dir, 'blob.bin');
    writeFileSync(join(dir, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n');
    writeFileSync(bigPath, big);
    const linkPath = join(dir, 'link.bin');
    symlinkSync(bigPath, linkPath);

    const h = hashNoFollow(bigPath);
    assert.deepEqual(h, { sha256: sha256Hex(big), size: big.length });
    assert.equal(hashNoFollow(linkPath), NOT_REGULAR);
    assert.equal(hashNoFollow(join(dir, 'missing.bin')), null);
    assert.throws(() => hashNoFollow(bigPath, { maxBytes: 1024 }), (e) => /** @type {NodeJS.ErrnoException} */ (e).code === 'EFBIG');

    const tree = hashDiskTree(dir, 'disk');
    assert.equal(tree.digests.get('blob.bin')?.sha256, sha256Hex(big));
    assert.equal(tree.digests.get('blob.bin')?.size, big.length);
    assert.ok(tree.other.includes('link.bin'));
  });

  // --- M3 (X235): waitingLines must not fall back to filesystem mtime ---
  await test('X235 (M3): proposal-waiting next line does not depend on .proposed/ file mtime when no agreed state exists', () => {
    const dir = join(work, 'x235-waiting');
    mkdirSync(join(dir, '.proposed'), { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n');
    const prop = join(dir, '.proposed', 'AGENTS.md.txt');
    writeFileSync(prop, '# Hut\nBASE: 2.0.\n\nDraft.\n');
    const t1 = new Date('2025-03-01T12:00:00Z');
    const t2 = new Date('2025-08-15T12:00:00Z');
    utimesSync(prop, t1, t1);
    const a = JSON.parse(runNode(CLI, ['-C', dir, '--json', 'check']).stdout);
    utimesSync(prop, t2, t2);
    const b = JSON.parse(runNode(CLI, ['-C', dir, '--json', 'check']).stdout);
    const waitA = a.next.find((/** @type {{ id: string }} */ n) => n.id === 'proposal-waiting');
    const waitB = b.next.find((/** @type {{ id: string }} */ n) => n.id === 'proposal-waiting');
    assert.ok(waitA && waitB, `expected proposal-waiting in next: ${JSON.stringify(a.next)}`);
    assert.equal(waitA.text, waitB.text, `proposal-waiting must not depend on .proposed mtime: "${waitA.text}" vs "${waitB.text}"`);
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
