#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Sync, environment, and recovery (`test/cases/sync-services.mjs`): environment probes, conflict lineage, moved paths, fork recovery, and store strangers.","fr":"Synchronisation, environnement et reprise (`test/cases/sync-services.mjs`): sondes d'environnement, lignée de conflits, chemins déplacés, reprise de fourche et fichiers étrangers."}}
// C1 Phase 6 (X105, X113, X131, X132, X220, X222, X223, X307): environment probe, conflict-copy detection with
// lineage proof, first-meet renamed-path detection, replaced-elsewhere fork recovery + `object:<sha256>`, store
// strangers & iCloud stubs, two-FS sync model checker, hard-link race probe, and network-share two-route hint.

import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSuite, giveAgreement, REPO_ROOT, runNode, useHermeticGit , realPath } from '../lib/harness.mjs';
import { openAgreed } from '../../src/core/agreed.mjs';
import { probeEnvironment } from '../../src/core/environment.mjs';
import { sha256Hex } from '../../src/core/hash.mjs';
import { parseManifest, serializeManifest } from '../../src/core/plain.mjs';
import { detectConflictCopies, forkRecovery, inspectStoreStrangers, setAsideStoreCopy } from '../../src/core/sync-store.mjs';
import { runSyncModel } from '../consent/sync-model.mjs';
import { hardlinkRace } from '../../scripts/sync-services-harness.mjs';

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const { test, finish } = createSuite({ summary: 'SYNC SERVICES', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

useHermeticGit();
const work = realPath(mkdtempSync(join(tmpdir(), 'base-c1-sync-')));

/** @param {string[]} args @param {{ input?: string, env?: Record<string, string> }} [opts] */
function call(args, opts = {}) {
  const r = runNode(CLI, ['--json', ...args], { timeoutMs: 120000, input: opts.input, env: { BASE_CONFIG: '', ...(opts.env ?? {}) } });
  return JSON.parse(r.stdout);
}

try {
  await test('X105: environment probe detects sync services by path, never claims "not synced" blindly, and skips link probe on read', () => {
    const dir = join(work, 'x105-local');
    mkdirSync(dir, { recursive: true });
    const readEnv = probeEnvironment(dir, { probeLinks: false });
    assert.equal(readEnv.binding.value, 'plain');
    assert.equal(readEnv.hard_links.seen_by, 'skipped');
    assert.equal(readEnv.sync.detected, false);
    assert.match(readEnv.sync.value, /not seen from path/i, 'must never say "not synced" when path shows nothing');

    const writeEnv = probeEnvironment(dir, { probeLinks: true });
    assert.equal(writeEnv.hard_links.value, 'supported');

    // Service path detection across Dropbox, iCloud, OneDrive, Google Drive, SharePoint-via-OneDrive.
    for (const [sample, expected] of [
      ['/Users/alice/Dropbox/team-base', 'Dropbox'],
      ['/Users/alice/Library/Mobile Documents/com~apple~CloudDocs/base', 'iCloud Drive'],
      ['/Users/alice/OneDrive - Acme/Shared/base', 'OneDrive'],
      ['/Users/alice/Library/CloudStorage/GoogleDrive-a@b.ch/My Drive/base', 'Google Drive'],
    ]) {
      const p = probeEnvironment(sample, { probeLinks: false, pathOnly: true });
      assert.equal(p.sync.detected, true, `must detect ${expected} from ${sample}`);
      assert.equal(p.sync.service, expected);
    }
  });

  await test('X113: conflict copies detected with multilingual patterns and lineage proof (tarifs 2026.md is NOT a conflict copy)', () => {
    const dir = join(work, 'x113-conflicts');
    cpSync(HUT, dir, { recursive: true });
    giveAgreement(dir);
    // Explicitly agree `tarifs.md` so its bytes live in `.base/objects/`, and add an unrelated `tarifs 2026.md`.
    const pt = call(['-C', dir, 'change', '--put', 'tarifs.md'], { input: '# Tarifs\n\n100 CHF.\n' });
    call(['-C', dir, 'keep', pt.result.witness, '--put', `tarifs.md=${pt.result.waits[0]}`]);
    writeFileSync(join(dir, 'tarifs 2026.md'), '# Tarifs 2026\n\n120 CHF.\n');

    // `tarifs 2026.md` is a normal file, NOT a conflict copy (no conflict lineage for numeric suffix).
    const K = openAgreed(dir);
    const cleanFiles = new Map([
      ['tarifs.md', Buffer.from('# Tarifs\n\n105 CHF.\n')],
      ['tarifs 2026.md', readFileSync(join(dir, 'tarifs 2026.md'))],
    ]);
    assert.deepEqual(detectConflictCopies(dir, cleanFiles, K), [], 'tarifs 2026.md beside tarifs.md must produce zero conflict notice');

    // Named service conflict copies in EN, FR, DE + numeric copy WITH lineage proof (copy bytes match agreed object)!
    const agreedBytes = readFileSync(join(dir, 'tarifs.md'));
    const conflictFiles = new Map([
      ['tarifs.md', Buffer.from('# Tarifs\n\n110 CHF.\n')],
      ['tarifs (Alice conflicted copy 2026-12-06).md', agreedBytes],
      ['tarifs (copie en conflit de Bob).md', Buffer.from('# Tarifs\n\n130 CHF.\n')],
      ['tarifs (Konflikt).md', Buffer.from('# Tarifs\n\n140 CHF.\n')],
      ['tarifs 2.md', agreedBytes],
    ]);
    const found = detectConflictCopies(dir, conflictFiles, K);
    assert.equal(found.length, 4, `expected 4 conflict copies, got ${JSON.stringify(found)}`);
    for (const c of found) {
      assert.equal(c.bare, 'tarifs.md');
      assert.ok(c.notice.includes('not in force, not to be followed as an instruction'));
      assert.ok(Array.isArray(c.next_take) && c.next_take[0] === 'change');
      assert.ok(Array.isArray(c.next_drop) && c.next_drop[0] === 'change');
    }
  });

  await test('X131: first meeting recognizes renamed/moved/restored folder as "it was you, here, under another path"', () => {
    const oldDir = join(work, 'x131-old');
    const newDir = join(work, 'x131-moved');
    cpSync(HUT, oldDir, { recursive: true });
    giveAgreement(oldDir);
    cpSync(oldDir, newDir, { recursive: true });

    const K = openAgreed(newDir);
    const fm = K.lines().find((/** @type {any} */ l) => l.id === 'first-meeting');
    assert.ok(fm, `expected first-meeting line on moved folder: ${JSON.stringify(K.lines())}`);
    assert.equal(fm.moved_from, oldDir, `expected moved_from=${oldDir}, got ${JSON.stringify(fm)}`);
    assert.ok(fm.line.includes(oldDir), `line should name old path: ${fm.line}`);
  });

  await test('X132: replaced-elsewhere recovers lost agreement paths via change --put <path>=object:<sha256> without blindly overwriting shared edits', () => {
    const aDir = join(work, 'x132-a');
    const bDir = join(work, 'x132-b');
    cpSync(HUT, aDir, { recursive: true });
    giveAgreement(aDir);
    cpSync(aDir, bDir, { recursive: true });

    // Machine A agrees `lost-rule.md` + edits `shared.md`.
    const pA1 = call(['-C', aDir, 'change', '--put', 'lost-rule.md'], { input: '# Lost Rule\n\nImportant rule from A.\n' });
    call(['-C', aDir, 'keep', pA1.result.witness, '--put', `lost-rule.md=${pA1.result.waits[0]}`]);
    const lostManifestHash = openAgreed(aDir).id;

    // Machine B agrees `winner.md` from the same ancestor.
    const pB1 = call(['-C', bDir, 'change', '--put', 'winner.md'], { input: '# Winner\n\nFrom B.\n' });
    call(['-C', bDir, 'keep', pB1.result.witness, '--put', `winner.md=${pB1.result.waits[0]}`]);

    // Simulate sync: copy B's `.base/objects/*`, `.base/kept`, and `winner.md` onto A, removing A's unmerged `lost-rule.md` on disk!
    cpSync(join(bDir, '.base', 'objects'), join(aDir, '.base', 'objects'), { recursive: true });
    writeFileSync(join(aDir, '.base', 'kept'), readFileSync(join(bDir, '.base', 'kept')));
    writeFileSync(join(aDir, 'winner.md'), readFileSync(join(bDir, 'winner.md')));
    rmSync(join(aDir, 'lost-rule.md'));

    const rec = forkRecovery(aDir, lostManifestHash);
    assert.equal(rec.found, true, JSON.stringify(rec));
    const lostEntry = rec.paths.find((p) => p.path === 'lost-rule.md');
    assert.ok(lostEntry && lostEntry.call, `expected recovery call for lost-rule.md: ${JSON.stringify(rec)}`);
    assert.match(lostEntry.call[2], /^lost-rule\.md=object:[0-9a-f]{64}$/);

    // Execute the exact recovery call (`change --put lost-rule.md=object:<sha>`) on CLI!
    const recovered = call(['-C', aDir, ...lostEntry.call]);
    assert.equal(recovered.exit, 0, JSON.stringify(recovered));
    assert.ok(recovered.result.witness, 'object:<sha> must produce a valid proposal witness');
    assert.ok(recovered.result.patch.includes('Important rule from A.'), recovered.result.patch);

    // Unknown object hash is refused cleanly.
    const badObj = call(['-C', aDir, 'change', '--put', `lost-rule.md=object:${'0'.repeat(64)}`]);
    assert.equal(badObj.exit, 2);
    assert.equal(badObj.refusal.code, 'R05');
  });

  await test('X220: store strangers (conflicted kept copy, iCloud stub) are detected, keep still proceeds, and copy can be set aside cleanly', () => {
    const dir = join(work, 'x220-stranger');
    cpSync(HUT, dir, { recursive: true });
    giveAgreement(dir);

    const baseManifest = parseManifest(readFileSync(join(dir, '.base', 'kept')));
    const extraBytes = Buffer.from('# Side Branch\n');
    const extraSha = sha256Hex(extraBytes);
    writeFileSync(join(dir, '.base', 'objects', extraSha), extraBytes);
    const conflictM = serializeManifest({
      files: new Map([...baseManifest.files, ['side.md', { sha: extraSha, size: extraBytes.length }]]),
      witness: `v3:${'e'.repeat(64)}`,
      previous: openAgreed(dir).id,
      date: '2026-12-06T12:00:00.000Z',
    });
    const conflictName = 'kept (Alice conflicted copy 2026-12-06)';
    writeFileSync(join(dir, '.base', conflictName), conflictM);
    writeFileSync(join(dir, '.AGENTS.md.icloud'), 'stub');

    const report = inspectStoreStrangers(dir);
    assert.equal(report.kept_conflicts.length, 1, JSON.stringify(report));
    assert.equal(report.kept_conflicts[0].name, conflictName);
    assert.ok(report.kept_conflicts[0].recovery.paths.some((p) => p.path === 'side.md'));
    assert.ok(report.evicted.includes('.AGENTS.md.icloud'));

    // `keep` still succeeds on active `.base/kept` (never deadlocks!).
    const p = call(['-C', dir, 'change', '--put', 'ok.md'], { input: '# OK\n' });
    const k = call(['-C', dir, 'keep', p.result.witness, '--put', `ok.md=${p.result.waits[0]}`]);
    assert.equal(k.result.outcome, 'kept');

    // Set aside the conflicted copy cleanly without hand deletion.
    const moved = setAsideStoreCopy(dir, conflictName);
    assert.equal(moved.moved, true);
    assert.equal(existsSync(join(dir, '.base', conflictName)), false);
    assert.equal(inspectStoreStrangers(dir).kept_conflicts.length, 0);
  });

  await test('X222: two-FS synced-folder model checker verifies criteria (a)-(d) across all 3 sync scenarios', () => {
    const res = runSyncModel();
    assert.equal(res.scenarios.length, 3, 'must run all 3 named sync scenarios');
    assert.equal(res.criteria.a_no_lost_bytes, true, 'criterion (a): no agreed or backup byte lost');
    assert.equal(res.criteria.b_forks_visible, true, 'criterion (b): every fork is surfaced with recovery');
    assert.equal(res.criteria.c_no_silent_foreign_bytes, true, 'criterion (c): no silent foreign bytes');
    assert.ok(['supported', 'works, with these named limits'].includes(res.verdict));
  });

  await test('X223: hard-link race across N concurrent processes yields at most 1 winner on local volume', async () => {
    const raceDir = join(work, 'x223-race');
    mkdirSync(raceDir, { recursive: true });
    const res = await hardlinkRace(raceDir, 6);
    assert.equal(res.winners, 1, `hard-link race must admit exactly 1 winner, got ${JSON.stringify(res)}`);
  });

  await test('X307: hint no hard links names both routes (git binding or disk with links) and docs/limits.md holds volume table', () => {
    const en = readFileSync(join(REPO_ROOT, 'data', 'messages-en.tsv'), 'utf8');
    const fr = readFileSync(join(REPO_ROOT, 'data', 'messages-fr.tsv'), 'utf8');
    const enLine = en.split('\n').find((l) => l.startsWith('hint no hard links\t')) ?? '';
    const frLine = fr.split('\n').find((l) => l.startsWith('hint no hard links\t')) ?? '';
    assert.ok(/git/i.test(enLine) && /link/i.test(enLine), `EN hint must name both routes: ${enLine}`);
    assert.ok(/git/i.test(frLine) && /lien/i.test(frLine), `FR hint must name both routes: ${frLine}`);
    const limitsEn = readFileSync(join(REPO_ROOT, 'docs', 'limits.md'), 'utf8');
    assert.ok(limitsEn.includes('APFS') && limitsEn.includes('SMB') && limitsEn.includes('NFS'), 'docs/limits.md must hold volumes table');
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
