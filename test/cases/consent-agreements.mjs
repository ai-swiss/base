#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes","preview-then-write-edits"]},"title":{"en":"Agreements, replay, and provenance (`test/cases/consent-agreements.mjs`): `keep` replay before reading `--edits`, `change --back` listing, `kept:<witness>`, and `who` provenance labels.","fr":"Accords, rejeu et provenance (`test/cases/consent-agreements.mjs`): rejeu de `keep` avant lecture de `--edits`, liste `change --back`, `kept:<witness>` et provenance `who`."}}
// C1 Phase 2 (X114, X115, X116, X118, X303): keep replay before reading arguments, `change --back` agreement list,
// `kept:<witness>` state reference, BR2:A (no identity in manifest), and `who` provenance labels.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSuite, git, giveAgreement, REPO_ROOT, runNode, track, useHermeticGit } from '../lib/harness.mjs';
import { openAgreed } from '../../src/core/agreed.mjs';
import { keptSince, listAgreements, parseGitWho } from '../../src/core/agreements.mjs';
import { parseManifest, serializeManifest } from '../../src/core/plain.mjs';
import { sha256Hex } from '../../src/core/hash.mjs';

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const { test, finish } = createSuite({ summary: 'CONSENT AGREEMENTS', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

useHermeticGit();
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-c1-accords-')));

/** @param {string[]} args @param {{ input?: string, env?: Record<string, string> }} [opts] */
function call(args, opts = {}) {
  const r = runNode(CLI, ['--json', ...args], { timeoutMs: 120000, input: opts.input, env: { BASE_CONFIG: '', ...(opts.env ?? {}) } });
  return JSON.parse(r.stdout);
}

/** @param {string} dir @param {string} rel @param {string} text */
function putAndKeep(dir, rel, text) {
  const show = call(['-C', dir, 'change', '--put', rel], { input: text });
  assert.equal(show.exit, 0, JSON.stringify(show));
  const w = show.result.witness;
  const kept = call(['-C', dir, 'keep', w, '--put', `${rel}=${show.result.waits[0]}`]);
  assert.equal(kept.exit, 0, JSON.stringify(kept));
  assert.equal(kept.result.outcome, 'kept', JSON.stringify(kept));
  return w;
}

try {
  await test('X114: keep replay answers before reading missing --edits file, counts later agreements, and handles concurrent keeps', async () => {
    for (const isGit of [false, true]) {
      const dir = join(work, `x114-${isGit ? 'git' : 'plain'}`);
      cpSync(HUT, dir, { recursive: true });
      if (isGit) { git(work, 'init', '-q', '-b', 'main', dir); }
      giveAgreement(dir);

      // Agreement 1 via an edits file that is deleted after keep.
      const editsPath = join(dir, '.proposed', 'one.edits');
      mkdirSync(join(dir, '.proposed'), { recursive: true });
      writeFileSync(editsPath, `${JSON.stringify(['write', 'file', 'notes.md', '# Notes\n\nFirst version.\n'])}\n`);
      const p1 = call(['-C', dir, 'change', '--edits', '.proposed/one.edits']);
      assert.equal(p1.exit, 0, JSON.stringify(p1));
      const w1 = p1.result.witness;
      const k1 = call(['-C', dir, 'keep', w1, '--edits', '.proposed/one.edits']);
      assert.equal(k1.result.outcome, 'kept', JSON.stringify(k1));
      try { unlinkSync(editsPath); } catch { /* removed by keep */ }

      // Replay immediately with missing --edits file -> unchanged (exit 0), NOT R04 not read!
      const r1 = call(['-C', dir, 'keep', w1, '--edits', '.proposed/one.edits']);
      assert.equal(r1.exit, 0, JSON.stringify(r1));
      assert.equal(r1.result.outcome, 'unchanged', JSON.stringify(r1));
      assert.ok(r1.result.kept_earlier, `expected kept_earlier on replay: ${JSON.stringify(r1.result)}`);
      assert.equal(r1.result.kept_earlier.agreements_since, 0);

      // Make agreement 2, then replay w1 -> unchanged with agreements_since === 1!
      putAndKeep(dir, 'notes.md', '# Notes\n\nSecond version.\n');
      const rOld = call(['-C', dir, 'keep', w1, '--edits', '.proposed/one.edits']);
      assert.equal(rOld.exit, 0, JSON.stringify(rOld));
      assert.equal(rOld.result.outcome, 'unchanged', JSON.stringify(rOld));
      assert.equal(rOld.result.kept_earlier.agreements_since, 1);

      // Witness never kept whose edits file is missing -> refusal (never unchanged).
      const never = call(['-C', dir, 'keep', `v3:${'a'.repeat(64)}`, '--edits', '.proposed/gone.edits']);
      assert.notEqual(never.exit, 0);
      assert.equal(never.refusal?.code ?? never.refusal?.[0], 'R04');
    }

    // Two concurrent identical keeps on plain folder -> one kept, one unchanged.
    const conc = join(work, 'x114-concurrent');
    cpSync(HUT, conc, { recursive: true });
    giveAgreement(conc);
    const p = call(['-C', conc, 'change', '--put', 'race.md'], { input: '# Race\n\nHello.\n' });
    const waitFile = p.result.waits[0];
    const runOne = () => new Promise((res, rej) => {
      const ch = track(spawn(process.execPath, [CLI, '--json', '-C', conc, 'keep', p.result.witness, '--put', `race.md=${waitFile}`], { env: { ...process.env, BASE_CONFIG: '' } }));
      let out = '';
      ch.stdout.on('data', (/** @type {Buffer} */ d) => { out += d; });
      ch.on('error', rej);
      ch.on('exit', () => { try { res(JSON.parse(out)); } catch (e) { rej(new Error(`bad json: ${out}: ${e}`)); } });
    });
    const [a, b] = await Promise.all([runOne(), runOne()]);
    const outcomes = [a.result?.outcome, b.result?.outcome].sort();
    assert.deepEqual(outcomes, ['kept', 'unchanged'], `concurrent identical keeps must give [kept, unchanged], got ${JSON.stringify([a, b])}`);
  });

  await test('keep: a proposal shown now is kept though an older agreement carries its witness; only a keep made since the base answers a lost compare and swap', () => {
    for (const isGit of [false, true]) {
      const dir = join(work, `again-${isGit ? 'git' : 'plain'}`);
      cpSync(HUT, dir, { recursive: true });
      if (isGit) git(work, 'init', '-q', '-b', 'main', dir);
      giveAgreement(dir);
      const before = readFileSync(join(dir, 'policy.md'), 'utf8');
      const after = `${before}\nA line agreed, taken back, and agreed again.\n`;
      const w1 = putAndKeep(dir, 'policy.md', after);
      const back = call(['-C', dir, 'change', '--back', w1]);
      const keptBack = call(['-C', dir, 'keep', back.result.witness, '--back', w1]);
      assert.equal(keptBack.result?.outcome, 'kept', JSON.stringify(keptBack));
      assert.equal(readFileSync(join(dir, 'policy.md'), 'utf8'), before);

      // The same change on the same agreed state has the witness the first keep had: step 4 compares it, and it is kept.
      const shown = call(['-C', dir, 'change', '--put', 'policy.md'], { input: after });
      assert.equal(shown.result.witness, w1);
      const base = openAgreed(dir).id;
      assert.equal(keptSince(dir, w1, base), null, 'an agreement older than the base was taken for a keep made since');
      const again = call(['-C', dir, 'keep', w1, '--put', `policy.md=${shown.result.waits[0]}`]);
      assert.equal(again.result?.outcome, 'kept', JSON.stringify(again));
      assert.equal(again.result.kept_earlier, undefined);
      assert.equal(readFileSync(join(dir, 'policy.md'), 'utf8'), after);
      assert.equal(keptSince(dir, w1, base)?.agreements_since, 0, 'the keep made since the base was not found');

      // The witness of an older agreement, with arguments whose proposal now has another witness: step 4 refuses.
      const first = join(work, `again-${isGit ? 'git' : 'plain'}-v1.txt`);
      writeFileSync(first, `${before}\nFirst version.\n`);
      const shownV1 = call(['-C', dir, 'change', '--put', `policy.md=${first}`]);
      assert.equal(call(['-C', dir, 'keep', shownV1.result.witness, '--put', `policy.md=${first}`]).result?.outcome, 'kept');
      putAndKeep(dir, 'policy.md', `${before}\nSecond version.\n`);
      const stale = call(['-C', dir, 'keep', shownV1.result.witness, '--put', `policy.md=${first}`]);
      assert.deepEqual([stale.refusal?.code, stale.refusal?.cause, stale.refusal?.argument], ['R05', 'changed since shown', 'agreed state'], JSON.stringify(stale));
      assert.equal(readFileSync(join(dir, 'policy.md'), 'utf8'), `${before}\nSecond version.\n`);
    }
  });

  await test('X115: change --back without witness lists agreements in plain and git bindings, chain order preserved, broken chain named', () => {
    for (const isGit of [false, true]) {
      const dir = join(work, `x115-${isGit ? 'git' : 'plain'}`);
      cpSync(HUT, dir, { recursive: true });
      if (isGit) git(work, 'init', '-q', '-b', 'main', dir);
      giveAgreement(dir);
      const w1 = putAndKeep(dir, 'one.md', '# One\n');
      const w2 = putAndKeep(dir, 'two.md', '# Two\n');

      const listed = call(['-C', dir, 'change', '--back']);
      assert.equal(listed.exit, 0, JSON.stringify(listed));
      assert.ok(Array.isArray(listed.result.agreements) && listed.result.agreements.length >= 3, JSON.stringify(listed.result));
      assert.equal(listed.result.agreements[0].witness, w2);
      assert.equal(listed.result.agreements[1].witness, w1);
      assert.deepEqual(listed.result.agreements[0].call, ['change', '--back', w2]);
      assert.ok(listed.result.last_agreed, 'list must carry last_agreed');
      if (!isGit) assert.ok(listed.result.clock_note, 'plain binding must carry clock note');

      // Every listed call prints a valid `change --back <w>`.
      const backPrint = call(['-C', dir, ...listed.result.agreements[0].call]);
      assert.equal(backPrint.exit, 0, JSON.stringify(backPrint));
      assert.ok(backPrint.result.witness);

      // `check` also carries `last_agreed`.
      const chk = call(['-C', dir, 'check']);
      assert.ok(chk.result.last_agreed, `check must report last_agreed: ${JSON.stringify(chk.result)}`);

      // The listing holds its four members in their order, and nothing of a print.
      assert.deepEqual(Object.keys(listed.result), ['binding', 'last_agreed', 'clock_note', 'agreements']);
      assert.equal(listed.result.binding, isGit ? 'git' : 'plain');
      assert.deepEqual(Object.keys(listed.result.agreements[0]), ['kind', 'date', 'subject', 'subject_id', 'added', 'changed', 'removed', ...(isGit ? ['commit'] : []), 'witness', 'call', 'who']);
      assert.deepEqual(listed.next ?? [], []);

      // A member beside the bare --back is no longer dropped unread: R01 together, the members named in the order of the table.
      for (const [words, argument] of [[['--only', 'one.md'], 'back, only'], [['--pages'], 'back, pages'], [['--from', 'disk'], 'back, from']]) {
        const both = call(['-C', dir, 'change', '--back', ...words]);
        assert.deepEqual([both.refusal?.code, both.refusal?.cause, both.refusal?.argument], ['R01', 'together', argument], JSON.stringify(both.refusal));
        assert.equal(both.result?.agreements, undefined);
      }
    }

    // Plain binding with out-of-order (decreasing) dates: chain order is kept, not date order, and missing manifest is named.
    const ooo = join(work, 'x115-order');
    mkdirSync(join(ooo, '.base', 'objects'), { recursive: true });
    writeFileSync(join(ooo, 'AGENTS.md'), '# T\nBASE: 2.0.\n');
    const aBytes = Buffer.from('# T\nBASE: 2.0.\n');
    const aSha = sha256Hex(aBytes);
    writeFileSync(join(ooo, '.base', 'objects', aSha), aBytes);
    const mOld = serializeManifest({ files: new Map([['AGENTS.md', { sha: aSha, size: aBytes.length }]]), witness: `v3:${'1'.repeat(64)}`, previous: 'f'.repeat(64), date: '2028-05-01T00:00:00.000Z' });
    const mOldSha = sha256Hex(mOld);
    writeFileSync(join(ooo, '.base', 'objects', mOldSha), mOld);
    const mNew = serializeManifest({ files: new Map([['AGENTS.md', { sha: aSha, size: aBytes.length }]]), witness: `v3:${'2'.repeat(64)}`, previous: mOldSha, date: '2026-01-01T00:00:00.000Z' });
    writeFileSync(join(ooo, '.base', 'kept'), mNew);

    const list = listAgreements(ooo);
    assert.equal(list.agreements[0].witness, `v3:${'2'.repeat(64)}`, 'newest in chain first even with earlier clock date');
    assert.equal(list.agreements[1].witness, `v3:${'1'.repeat(64)}`);
    assert.equal(list.agreements[2].kind, 'missing-manifest');
    assert.equal(list.agreements[2].digest, 'f'.repeat(64));
  });

  await test('X116: kept:<witness> resolves produced state in plain and git, differs from --back, refuses copied trailer', () => {
    for (const isGit of [false, true]) {
      const dir = join(work, `x116-${isGit ? 'git' : 'plain'}`);
      cpSync(HUT, dir, { recursive: true });
      if (isGit) git(work, 'init', '-q', '-b', 'main', dir);
      giveAgreement(dir);
      const w1 = putAndKeep(dir, 'doc.md', '# Doc\n\nV1.\n');
      putAndKeep(dir, 'doc.md', '# Doc\n\nV2.\n');

      // `change --from kept:w1` compares V1 (produced by w1) to current disk V2 -> doc.md changed V1 -> V2!
      const cmp = call(['-C', dir, 'change', '--from', `kept:${w1}`]);
      assert.equal(cmp.exit, 0, JSON.stringify(cmp));
      assert.ok(cmp.result.files.some((/** @type {any} */ f) => f.path === 'doc.md'), JSON.stringify(cmp.result.files));
      assert.ok(cmp.result.patch.includes('-V1.') && cmp.result.patch.includes('+V2.'), cmp.result.patch);

      // `change --back w1` proposes returning to what w1 REPLACED (doc.md absent!).
      const back = call(['-C', dir, 'change', '--back', w1]);
      assert.equal(back.exit, 0, JSON.stringify(back));
      assert.ok(back.result.patch.includes('+++ /dev/null'), `expected --back w1 to remove doc.md: ${back.result.patch}`);

      // Unknown witness refused.
      const missing = call(['-C', dir, 'change', '--from', `kept:v3:${'0'.repeat(64)}`]);
      assert.equal(missing.exit, 2);
      assert.equal(missing.refusal?.code ?? missing.refusal?.[0], 'R05');
    }

    // Under git, a commit with a copied Base-Kept trailer onto a different tree (after amend/rebase) is refused.
    const forged = join(work, 'x116-forged');
    cpSync(HUT, forged, { recursive: true });
    git(work, 'init', '-q', '-b', 'main', forged);
    giveAgreement(forged);
    const wReal = putAndKeep(forged, 'doc.md', '# Doc\n\nReal.\n');
    writeFileSync(join(forged, 'doc.md'), '# Doc\n\nTampered.\n');
    git(forged, 'add', 'doc.md');
    git(forged, 'commit', '--amend', '-q', '-m', `forged\n\nBase-Kept: ${wReal}\n`);
    const bad = call(['-C', forged, 'change', '--from', `kept:${wReal}`]);
    assert.notEqual(bad.exit, 0, 'copied Base-Kept trailer must be refused');
    assert.equal(bad.refusal?.cause ?? bad.refusal?.[1], 'changed since shown');
  });

  await test('X118 & X303: manifest carries no identity field (BR2:A); agreements list labels who by provenance', () => {
    // X118: manifest header never holds by/author/who.
    const raw = serializeManifest({ files: new Map(), witness: `v3:${'3'.repeat(64)}`, previous: null, date: '2026-12-06T00:00:00.000Z' });
    const headLine = JSON.parse(raw.toString('utf8').split('\n')[0]);
    for (const forbidden of ['by', 'who', 'author', 'user', 'email']) {
      assert.equal(Object.hasOwn(headLine, forbidden), false, `manifest must not hold ${forbidden}`);
    }
    assert.equal(parseManifest(raw).corrupt, undefined);

    // X303: plain binding -> no who; git unsigned -> git says:; relay signed approval -> signed approval (verified):.
    const plain = join(work, 'x303-plain');
    cpSync(HUT, plain, { recursive: true });
    giveAgreement(plain);
    const wp = putAndKeep(plain, 'a.md', '# A\n');
    const plainList = listAgreements(plain);
    assert.deepEqual(plainList.agreements[0].who, [], 'plain binding without signatures reports no who');

    // Relay journal with a verified signed approval joined by witness.
    const relayLog = join(work, 'relay.jsonl');
    writeFileSync(relayLog, `${JSON.stringify({ witness: wp, subject: 'alice@example.ch', method: 'ssh-key', verified: true, date: '2026-12-06T12:00:00Z' })}\n`);
    const withRelay = listAgreements(plain, { relayLog });
    assert.equal(withRelay.agreements[0].who.length, 1);
    assert.equal(withRelay.agreements[0].who[0].kind, 'signed-approval');
    assert.ok(withRelay.agreements[0].who[0].value.includes('alice@example.ch'));

    // Git binding unsigned commit -> `git says:`.
    const repo = join(work, 'x303-git');
    cpSync(HUT, repo, { recursive: true });
    git(work, 'init', '-q', '-b', 'main', repo);
    giveAgreement(repo);
    putAndKeep(repo, 'a.md', '# A\n');
    const gitList = listAgreements(repo);
    assert.equal(gitList.agreements[0].who.length, 1);
    assert.equal(gitList.agreements[0].who[0].kind, 'git-says');
    assert.equal(gitList.agreements[0].who[0].label, 'git says:');

    // Verified signed commit parsing (`G` status from git %G?/%GS).
    const signed = parseGitWho({ author: 'Alice <a@ex.ch>', sigStatus: 'G', signer: 'Alice (key-1)' });
    assert.equal(signed[0].kind, 'signed-commit');
    assert.equal(signed[0].value, 'Alice (key-1)');
  });

  await test('C1 finitions: SharePoint sync detection, keepForm audit exposure, append failure guard, localized clock_note', async () => {
    const { probeEnvironment } = await import('../../src/core/environment.mjs');
    const sp = probeEnvironment('/Users/alice/OneDrive - Acme/Finance - Documents/base', { pathOnly: true });
    assert.equal(sp.sync.detected, true);
    assert.equal(sp.sync.service, 'SharePoint (OneDrive)');
    const od = probeEnvironment('/Users/alice/OneDrive - Acme/personal/base', { pathOnly: true });
    assert.equal(od.sync.service, 'OneDrive');

    const { withNextLines } = await import('../../src/ops/next-lines.mjs');
    const { createMessageCatalog } = await import('../../src/core/messages.mjs');
    const asideRes = { outcome: 'set aside', reason: null, witness: 'kept (2)', not_placed: [], pages: { written: [], removed: [] }, proposal_files_removed: [], hooks: [], commands: [] };
    const asideOut = withNextLines('keep', null, {}, { exit: 0, result: asideRes, head: [], next: [] }, createMessageCatalog('en'));
    assert.deepEqual(asideOut.next, [], 'keep --set-aside must emit no change --back next line');

    // appendSteps:apWrite handles persistent append error cleanly without hanging or calling fsync.
    const { purgeSteps } = await import('../../src/core/consent.mjs');
    const steps = purgeSteps('.base');
    const L = { ap: { day: '2026-12-08.jsonl', bytes: Buffer.from('{}\n'), back: 'done', onFail: 'failed' }, uw: { x: 1 } };
    const nextStep = steps.apWrite(L, { append: () => 'EIO' });
    assert.equal(nextStep, 'failed', 'apWrite must branch to onFail on bad write');
    assert.equal(L.ap, null);
    // An append that succeeds answers the identity of the day's file, which is no failure: the line goes on to its sync.
    const { DiskPort } = await import('../../src/core/fsport.mjs');
    const appendRoot = realpathSync(mkdtempSync(join(work, 'append-ok-')));
    mkdirSync(join(appendRoot, '.base', 'undone'), { recursive: true });
    const goodLine = { ap: { day: '2026-12-08.jsonl', bytes: Buffer.from('{}\n'), back: 'done', onFail: 'failed' }, uw: { x: 1 } };
    assert.equal(steps.apLine(goodLine, new DiskPort(appendRoot)), 'apWrite', 'a folder with real file numbers was taken for one that numbers none');
    assert.equal(steps.apWrite(goodLine, new DiskPort(appendRoot)), 'apSync', 'a good append was taken for a failure');
    assert.match(String(/** @type {{ id?: unknown }} */ (goodLine.ap).id), /^\d+:\d+$/);
    // A volume that numbers every file 0 gives one identity to the day and to the file a purge put in its place.
    const zeroLine = { ap: { day: '2026-12-08.jsonl', bytes: Buffer.from('{}\n'), back: 'done', onFail: 'failed' }, uw: { x: 1 } };
    assert.equal(steps.apWrite(zeroLine, { append: () => '16777220:0' }), 'failed', 'an append whose file number is 0 was taken as proof of the line');
    // Seen on the folder first, such a volume gets no line at all: a finish that tries again appends no second copy.
    let appended = 0;
    const zeroFolder = { ap: { day: '2026-12-08.jsonl', bytes: Buffer.from('{}\n'), back: 'done', onFail: 'failed' }, uw: { x: 1 } };
    assert.equal(steps.apLine(zeroFolder, { identity: () => '16777220:0', append: () => { appended += 1; return '16777220:0'; } }), 'failed');
    assert.equal(appended, 0, 'a line was appended on a volume whose folder has the file number 0');
    assert.deepEqual(readFileSync(join(appendRoot, '.base', 'undone', '2026-12-08.jsonl'), 'utf8'), '{}\n');

    // Localized clock_note in plain agreement listings matches the catalog entry for each shipped language.
    const plainLoc = join(work, 'c1-m7-plain');
    cpSync(HUT, plainLoc, { recursive: true });
    giveAgreement(plainLoc);
    for (const lang of ['en', 'fr', 'de', 'it']) {
      const cat = createMessageCatalog(lang);
      const listed = listAgreements(plainLoc, { catalog: cat });
      assert.equal(listed.clock_note, cat.get('agreement-clock-note'), `clock_note must use agreement-clock-note for ${lang}`);
    }
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
