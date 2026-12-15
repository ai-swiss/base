#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Agreed-state tests (`test/cases/agreed-state.mjs`): the git and plain bindings, the chain of agreed states, the side store, `kept.lock`, the user record and the closed table of git calls.","fr":"Tests de l'état convenu (`test/cases/agreed-state.mjs`): les liaisons git et simple, la chaîne des états convenus, le magasin annexe, `kept.lock`, la fiche de la personne et la table fermée des appels à git."}}
// The agreed state of lot V5a (CONCEPTION 4.1.2, 4.2, as amended on 3 December): the interface of two questions in
// its three bindings, the plain manifest chain and its objects, the commit by `kept.lock`, the side store and its
// safety test, the volume test, the user record, the lock of lot G2 and its time keys, data/platforms.tsv, and the git
// binding with its closed table of calls. Each case failed on the CP6 code (no such module, or the CP6 lock).

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs, { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { MISSING, finishAgreed, finishedLine, keepAgreed, olderThan, openAgreed, platformMeasureFault, platformState, platforms, refusalOf } from '../../src/core/agreed.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { NOT_REGULAR, initKeep, makeSteps, runSteps } from '../../src/core/consent.mjs';
import { DiskPort } from '../../src/core/fsport.mjs';
import { gitSession } from '../../src/core/git.mjs';
import { resolveProgram } from '../../src/core/programs.mjs';
import { blobId, isBinary, openRepository, storedForm, updateIndexEntries } from '../../src/core/gitbind.mjs';
import { MAX_TIME_LIMIT_SECONDS, takeLock } from '../../src/core/lock.mjs';
import { metFile, metLineOf, readRecordFile, recordMet, rewriteRecordFile } from '../../src/core/met.mjs';
import { parseManifest, plainStore } from '../../src/core/plain.mjs';
import { shellWord } from '../../scripts/lib/shell.mjs';
import { REPO_ROOT, createSuite, git, giveAgreement, permissionBitsBind, PERMISSION_BITS_IGNORED, runBase, useHermeticGit, realPath } from '../lib/harness.mjs';
import { WITNESS_DIGITS } from '../../src/core/witness.mjs';
import { programDigest } from '../../scripts/lib/program-digest.mjs';

useHermeticGit();
// Windows refuses " in a file name.
const QUOTE_NAME_REFUSED = 'Windows refuses " in a file name';
const NTFS_INDEX_REFUSED = 'git core.protectNTFS refuses backslash/quote characters in index paths';
const { test, finish, skip } = createSuite({
  summary: 'AGREED STATE',
  source: new URL(import.meta.url),
  declares: /^await test\(/gm,
  allowedSkips: [PERMISSION_BITS_IGNORED, 'symbolic links need a privilege on Windows', 'git runs no shell script hook on Windows', QUOTE_NAME_REFUSED, NTFS_INDEX_REFUSED],
});

const dirs = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
function fresh(files = {}) {
  const d = mkdtempSync(join(tmpdir(), 'base-v5a-'));
  dirs.push(d);
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(dirname(join(d, p)), { recursive: true });
    writeFileSync(join(d, p), t);
  }
  return d;
}
const named = (o) => new Map(Object.entries(o).map(([p, t]) => [p, t === null ? null : Buffer.from(t)]));
const W = (n) => `v3:${String(n).repeat(WITNESS_DIGITS).slice(0, WITNESS_DIGITS)}`;
/** A first agreement of every file given, as a keep of a first print would make it. */
function agreeAll(d, files, w = W(1)) {
  const out = keepAgreed(d, { named: named(files), witness: w, base: 'none' });
  assert.equal(out.kind, 'kept', JSON.stringify(out));
  return openAgreed(d);
}

// ---------------------------------------------------------------------------------------------------------------
// The plain binding.

await test('plain: a folder with no repository and nothing kept has no agreed state yet, and says so', () => {
  const d = fresh({ 'AGENTS.md': '# Hut\n' });
  const K = openAgreed(d);
  assert.equal(K.binding, 'plain');
  assert.equal(K.state, 'none');
  assert.deepEqual(K.lines().map((l) => l.line), ['no agreed state yet']);
  assert.deepEqual(K.differing(['AGENTS.md']), ['AGENTS.md']);
});

await test('plain: the manifest is a chain (previous, witness, date), its objects lie under .base/objects/, and K answers the two questions', () => {
  const d = fresh({ 'a.md': 'A0\n', 'sub/b.md': 'B0\n' });
  const K1 = agreeAll(d, { 'a.md': 'A0\n', 'sub/b.md': 'B0\n' });
  assert.equal(K1.state, 'agreed');
  const m1 = parseManifest(readFileSync(join(d, '.base/kept')));
  assert.equal(m1.previous, null);
  assert.equal(m1.witness, W(1));
  assert.deepEqual([...m1.files.keys()], ['a.md', 'sub/b.md']);
  assert.equal(readFileSync(join(d, '.base/.gitignore'), 'utf8'), '*\n');
  const out = keepAgreed(d, { named: named({ 'a.md': 'A1\n', 'sub/b.md': null, 'new/c.md': 'C1\n' }), witness: W(2), base: K1.id });
  assert.equal(out.kind, 'kept', JSON.stringify(out));
  const m2 = parseManifest(readFileSync(join(d, '.base/kept')));
  assert.equal(m2.previous, K1.id, 'the new manifest does not name the one it replaced');
  assert.ok(existsSync(join(d, '.base/objects', K1.id)), 'the replaced manifest is not kept as an object');
  for (const { sha } of m2.files.values()) assert.ok(existsSync(join(d, '.base/objects', sha)), `no object ${sha}`);
  assert.equal(readFileSync(join(d, 'a.md'), 'utf8'), 'A1\n');
  assert.ok(!existsSync(join(d, 'sub/b.md')), 'a path listed absent was not removed');
  const K2 = openAgreed(d);
  assert.deepEqual(K2.differing(['a.md', 'zz.md']), []);
  assert.equal(String(K2.bytes('new/c.md')), 'C1\n');
  assert.equal(K2.bytes('sub/b.md'), null, 'K holds a path the keep removed');
  writeFileSync(join(d, 'a.md'), 'edited by hand\n');
  assert.deepEqual(K2.differing(['a.md']), ['a.md']);
  assert.equal(String(K2.bytes('a.md')), 'A1\n', 'the agreed bytes are not those of the object');
});

await test('plain: a second writer on the same state is refused with changed since shown, and the agreed state is the first one', () => {
  const d = fresh({ 'a.md': 'A0\n' });
  const K = agreeAll(d, { 'a.md': 'A0\n' });
  assert.equal(keepAgreed(d, { named: named({ 'a.md': 'A1\n' }), witness: W(2), base: K.id }).kind, 'kept');
  const second = keepAgreed(d, { named: named({ 'a.md': 'A2\n' }), witness: W(3), base: K.id });
  assert.deepEqual([second.kind, second.cause, second.argument], ['refused', 'changed since shown', 'agreed state']);
  assert.equal(readFileSync(join(d, 'a.md'), 'utf8'), 'A1\n');
  assert.equal(refusalOf(second, d).message, 'R05 changed since shown');
});

await test('plain: a manifest that cannot be read makes the agreed state unreadable with its cause, and no byte of any path is answered from it', () => {
  const d = fresh({ 'a.md': 'A0\n' });
  agreeAll(d, { 'a.md': 'A0\n' });
  const kept = readFileSync(join(d, '.base/kept'));
  writeFileSync(join(d, '.base/kept'), kept.subarray(0, kept.length - 3));
  const K = openAgreed(d);
  // Two causes in the plain binding (I.3.5): `manifest unreadable` and `manifest malformed`; where the fault lies is
  // no part of the cause.
  assert.deepEqual([K.state, K.cause], ['unreadable', 'manifest malformed']);
  assert.deepEqual(K.lines(), [{ id: 'not-agreed', line: 'agreed state unreadable: manifest malformed' }]);
  assert.equal(K.bytes('a.md'), null);
});

await test('plain: one agreed object missing damages that path alone; bytes on the disk with the agreed digest stand in for it', () => {
  const d = fresh({ 'a.md': 'A0\n', 'b.md': 'B0\n' });
  const K = agreeAll(d, { 'a.md': 'A0\n', 'b.md': 'B0\n' });
  const ha = K.files.get('a.md').sha;
  rmSync(join(d, '.base/objects', ha));
  assert.equal(String(openAgreed(d).bytes('a.md')), 'A0\n', 'the disk holds the agreed bytes: they are read from there');
  writeFileSync(join(d, 'a.md'), 'edited\n');
  const K2 = openAgreed(d);
  assert.equal(K2.bytes('a.md'), MISSING);
  assert.equal(String(K2.bytes('b.md')), 'B0\n', 'a path whose object stands lost its bytes too');
});

await test('plain: a keep refused for the disk, or for a lock that stands, leaves the files and the agreed state as they were', () => {
  const d = fresh({ 'a.md': 'A0\n' });
  const K = agreeAll(d, { 'a.md': 'A0\n' });
  writeFileSync(join(d, 'a.md'), 'someone else\n');
  const r1 = keepAgreed(d, { named: named({ 'a.md': 'A1\n' }), witness: W(2), base: K.id });
  assert.deepEqual([r1.kind, r1.cause, r1.argument], ['refused', 'also changed on the disk', 'a.md']);
  writeFileSync(join(d, 'a.md'), 'A0\n');
  writeFileSync(join(d, '.base/kept.lock'), '{"host":"elsewhere","process":1,"start":"2026-01-01T00:00:00Z"}\n');
  const r2 = keepAgreed(d, { named: named({ 'a.md': 'A1\n' }), witness: W(2), base: K.id, timeLimits: { lock: 1, rename: 1 } });
  assert.deepEqual([r2.kind, r2.cause], ['refused', 'busy']);
  const err = refusalOf(r2, d);
  assert.equal(err.message, 'R05 busy');
  assert.match(err.argument, /^\.base\/kept\.lock \{"process":1,"start":"2026-01-01T00:00:00Z"\}$/, 'the refusal does not print the lock without leaking host');
  assert.equal(readFileSync(join(d, 'a.md'), 'utf8'), 'A0\n');
  assert.equal(openAgreed(d).id, K.id);
  assert.ok(existsSync(join(d, '.base/kept.lock')), 'a lock of another host was taken over');
  assert.deepEqual(readdirSync(join(d, '.base/pending')), [], 'a refused keep left its intent file');
});

await test('plain: a file the keep did not write, saved between its compare and its placing, is never overwritten', () => {
  const d = fresh({ 'a.md': 'A0\n' });
  const K = agreeAll(d, { 'a.md': 'A0\n' });
  const store = plainStore();
  const steps = makeSteps(store);
  const port = new DiskPort(d);
  const L = initKeep({ who: 'T1', named: named({ 'a.md': 'A1\n', 'c.md': 'C1\n' }), witness: W(2), base: K.id });
  // A program creates c.md between the disk test of the keep and its placing.
  const at = steps.pLinkNew;
  let done = false;
  steps.pLinkNew = (L2, onDisk) => {
    if (!done && L2.pl.p === 'c.md') {
      writeFileSync(join(d, 'c.md'), 'saved by another program\n');
      done = true;
    }
    return at(L2, onDisk);
  };
  const out = runSteps(steps, L, port);
  assert.equal(out.kind, 'kept; not placed');
  assert.deepEqual(out.notPlaced, [{ path: 'c.md', reason: 'changed during keep' }]);
  assert.equal(readFileSync(join(d, 'c.md'), 'utf8'), 'saved by another program\n');
  assert.equal(readFileSync(join(d, 'a.md'), 'utf8'), 'A1\n');
});

await test('plain: a keep cut after its agreement is finished by the next writing call, with no yes, in one line', () => {
  const d = fresh({ 'a.md': 'A0\n', 'b.md': 'B0\n' });
  const K = agreeAll(d, { 'a.md': 'A0\n', 'b.md': 'B0\n' });
  const port = new DiskPort(d, { record: () => {} });
  const steps = makeSteps(plainStore());
  const L = initKeep({ who: 'T2', named: named({ 'a.md': 'A1\n', 'b.md': null }), witness: W(2), base: K.id });
  // Run the keep until it has agreed and placed nothing yet, then stop it as a crash would.
  let pc = L.pc;
  while (pc !== 'ownLoop') pc = steps[pc](L, port);
  assert.notEqual(openAgreed(d).id, K.id, 'the keep did not agree before it was cut');
  assert.equal(readFileSync(join(d, 'a.md'), 'utf8'), 'A0\n');
  assert.ok(openAgreed(d).lines().some((l) => l.id === 'placing-incomplete'), 'a lookup does not say the placing is incomplete');
  const f = finishAgreed(d);
  assert.equal(f.kind, 'finished', JSON.stringify(f));
  assert.equal(finishedLine(f.finished), `finished an interrupted keep (${W(2)}): 2 paths placed again`);
  assert.equal(readFileSync(join(d, 'a.md'), 'utf8'), 'A1\n');
  assert.ok(!existsSync(join(d, 'b.md')));
  assert.deepEqual(readdirSync(join(d, '.base/pending')), []);
  assert.equal(finishAgreed(d).kind, 'nothing', 'a second finish does something');
});

// ---------------------------------------------------------------------------------------------------------------
// The side store and the volume.

await test('side store: a link planted as .base, or a folder of it writable by everyone, is refused with unsafe kept state; a group folder of mode 775 passes', () => {
  if (!permissionBitsBind()) return skip(PERMISSION_BITS_IGNORED);
  const d = fresh({ 'a.md': 'A0\n' });
  const elsewhere = fresh();
  symlinkSync(elsewhere, join(d, '.base'));
  const r = keepAgreed(d, { named: named({ 'a.md': 'A0\n' }), witness: W(1), base: 'none' });
  assert.deepEqual([r.kind, r.cause, r.argument], ['refused', 'unsafe kept state', '.base']);
  assert.deepEqual(readdirSync(elsewhere), [], 'a byte was written through the link');
  rmSync(join(d, '.base'));
  const g = fresh({ 'a.md': 'A0\n' });
  chmodSync(g, 0o775);
  mkdirSync(join(g, '.base'), { mode: 0o775 });
  chmodSync(join(g, '.base'), 0o775);
  assert.equal(keepAgreed(g, { named: named({ 'a.md': 'A0\n' }), witness: W(1), base: 'none' }).kind, 'kept', 'a group folder of mode 775 under a root of mode 775 is refused');
  chmodSync(join(g, '.base'), 0o777);
  chmodSync(g, 0o755);
  const r2 = keepAgreed(g, { named: named({ 'a.md': 'A1\n' }), witness: W(2), base: openAgreed(g).id });
  assert.deepEqual([r2.kind, r2.cause], ['refused', 'unsafe kept state']);
});

await test('side store on every platform: a link or a junction planted as .base is refused with unsafe kept state; on Windows, where no access list is read, a keep of a side store that stands says kept state not verified', () => {
  const d = fresh({ 'a.md': 'A0\n' });
  const elsewhere = fresh();
  // A junction on Windows, which any user may make; a symbolic link elsewhere (the type is read on Windows alone).
  symlinkSync(elsewhere, join(d, '.base'), 'junction');
  const r = keepAgreed(d, /** @type {any} */ ({ named: named({ 'a.md': 'A0\n' }), witness: W(1), base: 'none' }));
  assert.deepEqual([r.kind, r.cause, r.argument], ['refused', 'unsafe kept state', '.base']);
  assert.deepEqual(readdirSync(elsewhere), [], 'a byte was written through the link');
  const g = fresh({ 'a.md': 'A0\n' });
  const first = agreeAll(g, { 'a.md': 'A0\n' });
  const again = keepAgreed(g, /** @type {any} */ ({ named: named({ 'a.md': 'A1\n' }), witness: W(2), base: first.id }));
  assert.equal(again.kind, 'kept', JSON.stringify(again));
  assert.equal(again.remarks.includes('kept state not verified'), process.platform === 'win32', `remarks: ${JSON.stringify(again.remarks)}`);
});

await test('volume: a volume that makes no hard links is refused before any write, argument the folder, with the hint that says where to move it', () => {
  const d = fresh({ 'a.md': 'A0\n' });
  const port = new DiskPort(d);
  port.probeLinks = () => 'this volume makes no hard links: move the folder to a disk that keeps links';
  const out = runSteps(makeSteps(plainStore()), initKeep({ who: 'T3', named: named({ 'a.md': 'A1\n' }), witness: W(1), base: 'none' }), port);
  assert.deepEqual([out.kind, out.cause], ['refused', 'no hard links']);
  const err = refusalOf(out, d);
  assert.equal(err.argument, realPath(d));
  assert.match(err.hintFor({ get: (k) => k }), /hint no hard links/);
  assert.deepEqual(readdirSync(d), ['a.md'], 'something was written before the refusal');
  assert.equal(readFileSync(join(d, 'a.md'), 'utf8'), 'A0\n');
});

await test('volume: the probe on this disk makes and removes its files, and leaves no side store where it had to make one', () => {
  const d = fresh({ 'a.md': 'A0\n' });
  const port = new DiskPort(d);
  assert.equal(port.probeLinks('.base'), null);
  assert.deepEqual(readdirSync(d), ['a.md'], 'the probe left a file or the side store it made');
});

// ---------------------------------------------------------------------------------------------------------------
// The user record.

await test('user record: met.jsonl stands in the configuration directory beside the allowance file; a keep writes the line of its root, and a lookup with no line is a first meeting', () => {
  assert.equal(metFile(), join(process.env.XDG_CONFIG_HOME, 'base', 'met.jsonl'));
  const d = fresh({ 'a.md': 'A0\n' });
  const K = agreeAll(d, { 'a.md': 'A0\n' });
  const line = metLineOf(K.root);
  assert.equal(line.manifest, K.id, 'the line does not hold the manifest of the keep');
  assert.deepEqual(K.lines(), []);
  const other = fresh({ 'a.md': 'A0\n' });
  // A folder kept by somebody else: its manifest came with the folder, and this user has no line for it.
  agreeAll(other, { 'a.md': 'A0\n' });
  const { bytes, digest } = readRecordFile(metFile());
  rewriteRecordFile(metFile(), digest, bytes.toString('utf8').split('\n').filter((l) => !l.includes(JSON.stringify(openAgreed(other).root))).join('\n'));
  assert.deepEqual(openAgreed(other).lines(), [{ id: 'first-meeting', line: 'first meeting: agreed elsewhere or by hand' }]);
});

await test('user record: a rename that would lose a line written meanwhile is not made; the write is made again on the file as it stands', () => {
  const file = join(fresh(), 'met.jsonl');
  recordMet('/a', { binding: 'plain', manifest: 'x' }, { file });
  const start = readRecordFile(file).digest;
  recordMet('/b', { binding: 'plain', manifest: 'y' }, { file });
  assert.throws(() => rewriteRecordFile(file, start, '{"root":"/c"}\n'), (e) => e.message === 'R05 changed since shown' && e.argument === file);
  assert.deepEqual(readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).root), [resolve('/a'), resolve('/b')]);
});

await test('user record: a line written whose folder then cannot be synced stands, and the keep says kept state not verified: sync, not user record', () => {
  const d = fresh();
  const file = join(d, 'met.jsonl');
  const port = new DiskPort(d, { record: (rec) => recordMet('/a', rec, { file }) });
  const { openSync } = /** @type {any} */ (fs);
  /** @type {any} */ (fs).openSync = (/** @type {any} */ path, /** @type {any[]} */ ...rest) => {
    if (path === d) throw Object.assign(new Error(`EIO: i/o error, open '${d}'`), { code: 'EIO' });
    return openSync(path, ...rest);
  };
  syncBuiltinESMExports();
  try {
    assert.equal(port.record({ binding: 'plain', manifest: 'x' }), true);
  } finally {
    /** @type {any} */ (fs).openSync = openSync;
    syncBuiltinESMExports();
  }
  assert.equal(metLineOf('/a', { file })?.manifest, 'x', 'the line written is not in the record');
  // Windows flushes no folder (I.5.8 (iv)): the folder is never opened there.
  assert.deepEqual([...port.remarks], process.platform === 'win32' ? [] : ['kept state not verified: sync']);
});

await test('user record: a manifest that does not descend from this user\'s last keep is announced as replaced elsewhere; a cut chain says not verified', () => {
  const d = fresh({ 'a.md': 'A0\n' });
  const K1 = agreeAll(d, { 'a.md': 'A0\n' });
  const K2 = (() => {
    assert.equal(keepAgreed(d, { named: named({ 'a.md': 'A1\n' }), witness: W(2), base: K1.id }).kind, 'kept');
    return openAgreed(d);
  })();
  // Another machine replaces the manifest from K1, by sync: this user's last keep (K2) is not in its chain.
  const elsewhere = readFileSync(join(d, '.base/kept'), 'utf8').replace(W(2), W(7));
  writeFileSync(join(d, '.base/kept'), elsewhere);
  const lines = openAgreed(d).lines();
  assert.equal(lines.length, 1, JSON.stringify(lines));
  assert.match(lines[0].line, /^agreed state replaced elsewhere: your keep of .+ is not in force$/);
  rmSync(join(d, '.base/objects', K1.id));
  assert.match(openAgreed(d).lines()[0].line, /\(not verified\)$/);
  assert.ok(K2.id);
});

// ---------------------------------------------------------------------------------------------------------------
// The lock of lot G2 and the time keys.

await test('lock: two writers with two TMPDIR values on one root exclude each other (the lock stands in the side store, not in a temporary directory)', async () => {
  const d = fresh({ 'a.md': 'A0\n' });
  const K = agreeAll(d, { 'a.md': 'A0\n' });
  const script = `
    import { keepAgreed } from ${JSON.stringify(pathToFileURL(join(REPO_ROOT, 'src/core/agreed.mjs')).href)};
    const [, dir, w, text, base] = process.argv;
    while (Date.now() < Number(process.env.START_AT));
    const out = keepAgreed(dir, { named: new Map([['a.md', Buffer.from(text)]]), witness: w, base, timeLimits: { lock: 1, rename: 1 } });
    console.log(JSON.stringify(out));`;
  const startAt = String(Date.now() + 400);
  const run = (tmp, w, text) => new Promise((done) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script, d, w, text, K.id], { env: { ...process.env, TMPDIR: tmp, START_AT: startAt } });
    let out = '';
    let err = '';
    child.stdout.on('data', (c) => { out += c; });
    child.stderr.on('data', (c) => { err += c; });
    child.on('close', () => {
      try {
        done(JSON.parse(out));
      } catch {
        done({ kind: 'no answer', stderr: err.slice(0, 2000) });
      }
    });
  });
  const answers = await Promise.all([run(fresh(), W(2), 'A1\n'), run(fresh(), W(3), 'A2\n')]);
  const kinds = answers.map((a) => a.kind).sort();
  assert.deepEqual(kinds, ['kept', 'refused'], JSON.stringify(answers));
  const lost = answers.find((a) => a.kind === 'refused');
  assert.ok(['changed since shown', 'busy'].includes(lost.cause), JSON.stringify(lost));
  const won = answers.find((a) => a.kind === 'kept');
  assert.equal(readFileSync(join(d, 'a.md'), 'utf8'), won === answers[0] ? 'A1\n' : 'A2\n');
});

await test('lock: two waiters on a lock whose holder is dead both wait their limit and are refused busy; neither takes it over, and the file is unchanged', async () => {
  const d = fresh();
  const file = join(d, 'kept.lock');
  const left = `${JSON.stringify({ host: 'this host', process: 999999, start: '2026-01-01T00:00:00Z', token: 'x' })}\n`;
  writeFileSync(file, left);
  const t0 = Date.now();
  const tries = await Promise.allSettled([takeLock(file, { timeLimit: 1 }), takeLock(file, { timeLimit: 1 })]);
  assert.ok(Date.now() - t0 >= 1000, 'a waiter did not wait its limit');
  assert.deepEqual(tries.map((t) => t.status), ['rejected', 'rejected']);
  for (const t of tries) assert.equal(t.reason.message, 'R05 busy');
  assert.equal(readFileSync(file, 'utf8'), left);
});

await test('time keys: lock_time_limit and rename_time_limit, in whole seconds, default 10; a limit of 3,000,000 seconds is refused (above the longest timer), never cut short', () => {
  const cfgDir = fresh();
  const write = (o) => {
    const f = join(cfgDir, 'base.json');
    writeFileSync(f, JSON.stringify(o));
    return f;
  };
  const dflt = loadConfig({ standDir: cfgDir }).config;
  assert.deepEqual([dflt.lock_time_limit, dflt.rename_time_limit], [10, 10]);
  assert.equal(loadConfig({ configPath: write({ lock_time_limit: 3, rename_time_limit: 4 }), standDir: cfgDir }).config.lock_time_limit, 3);
  for (const key of ['time_limit', 'module_time_limit', 'lock_time_limit', 'rename_time_limit']) {
    assert.throws(() => loadConfig({ configPath: write({ [key]: 3000000 }), standDir: cfgDir }), (e) => e.message === 'R07 type' && e.argument.endsWith(key), key);
  }
  assert.equal(MAX_TIME_LIMIT_SECONDS, 2147483);
  assert.equal(loadConfig({ configPath: write({ lock_time_limit: MAX_TIME_LIMIT_SECONDS }), standDir: cfgDir }).config.lock_time_limit, MAX_TIME_LIMIT_SECONDS);
});

// ---------------------------------------------------------------------------------------------------------------
// data/platforms.tsv.

await test('platforms: one row per platform and door, x64 not measured until its CI job runs, and the two minimums of git (to read at most the one to write, which is 2.36)', () => {
  const rows = platforms();
  const plat = rows.filter((r) => r.kind === 'platform');
  assert.deepEqual(plat.map((r) => r.name).sort(), ['linux-arm64', 'linux-x64', 'macos-arm64', 'windows-arm64', 'windows-x64']);
  assert.ok(plat.every((r) => ['measured', 'not measured'].includes(r.status) && r.value === 'dist/base.mjs'));
  assert.equal(plat.find((r) => r.name === 'windows-x64').status, 'not measured', 'windows-x64 before its job of the CI has run');
  const read = rows.find((r) => r.kind === 'git' && r.name === 'read-minimum').value;
  const write = rows.find((r) => r.kind === 'git' && r.name === 'write-minimum').value;
  assert.equal(write, '2.36.0');
  assert.ok(!olderThan(write, read), 'the minimum to read is above the minimum to write');
});

await test('platforms: a row says measured only for the program it ran; another build shows not measured on this build, with the date and digest of the measure, and the digest of a build does not change when a measure is written into its table', () => {
  const table = 'kind\tname\tvalue\tstatus\tevidence\tdate\tmeasured-on\n';
  const bundle = (/** @type {string} */ text) => `const DATA = ${JSON.stringify({ 'kinds.tsv': 'x', 'platforms.tsv': text, 'words.tsv': 'y' })};\n`;
  const ran = programDigest(bundle(table), table);
  const row = { kind: 'platform', name: 'macos-arm64', value: 'dist/base.mjs', status: 'measured', evidence: '134 of 134 groups', date: '2026-12-09', 'measured-on': ran };
  const written = `${table}${Object.values(row).join('\t')}\n`;
  assert.equal(programDigest(bundle(written), written), ran, 'writing the measure into the table changes the digest it names');
  assert.notEqual(programDigest(`${bundle(written)}// one line more\n`, written), ran, 'another program has the same digest');
  assert.throws(() => programDigest(bundle(table), written), /does not carry the text of data\/platforms\.tsv once/, 'a bundle built from another table is read');
  assert.equal(platformMeasureFault(row), null);
  assert.equal(platformState(row, ran), 'measured');
  const other = `sha256:${'2'.repeat(64)}`;
  assert.equal(platformState(row, other), `not measured on this build (last measured 2026-12-09 on ${ran})`);
  assert.match(String(platformMeasureFault({ ...row, 'measured-on': '' })), /no digest of the program/);
  assert.match(String(platformMeasureFault({ ...row, date: '' })), /no date/);
  assert.match(String(platformMeasureFault({ ...row, status: 'not measured' })), /with a date or a measured-on/);
  for (const shipped of platforms()) assert.equal(platformMeasureFault(shipped), null, `data/platforms.tsv: the row ${shipped.kind} ${shipped.name}`);
});

// ---------------------------------------------------------------------------------------------------------------
// The git binding.

function repoWith(files, sub = 'root') {
  const top = fresh();
  git(top, 'init', '-q', '-b', 'main');
  const root = join(top, sub);
  mkdirSync(root, { recursive: true });
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), t);
  }
  return { top, root };
}

await test('git: K is the tree of HEAD under the root\'s path; an unborn HEAD is no agreed state yet; a keep is one commit of exactly the named paths, with its trailer', () => {
  const { top, root } = repoWith({ 'a.md': 'A0\n' });
  writeFileSync(join(top, 'outside.md'), 'O\n');
  assert.equal(openAgreed(root).state, 'none');
  const K = agreeAll(root, { 'a.md': 'A0\n', 'sub/b.md': 'B0\n' });
  assert.deepEqual([K.binding, K.state, K.witness], ['git', 'agreed', W(1)]);
  assert.deepEqual([...K.files.keys()].sort(), ['a.md', 'sub/b.md']);
  assert.equal(git(top, 'show', '--name-only', '--format=', 'HEAD').trim(), 'root/a.md\nroot/sub/b.md');
  assert.match(git(top, 'log', '-1', '--format=%B'), new RegExp(`^base keep: 2 changes\\n[\\s\\S]*\\nBase-Kept: ${W(1)}\\nBase-Tool: 2\\.0\\.0\\n`));
  git(top, 'add', 'outside.md'); // the person's staged work stays
  const out = keepAgreed(root, { named: named({ 'a.md': 'A1\n', 'sub/b.md': null }), witness: W(2), base: K.id });
  assert.equal(out.kind, 'kept', JSON.stringify(out));
  assert.equal(git(top, 'show', '--name-status', '--format=', 'HEAD').trim(), 'M\troot/a.md\nD\troot/sub/b.md');
  assert.equal(git(top, 'diff', '--cached', '--name-only').trim(), 'outside.md', 'the staged work of the person changed');
  assert.deepEqual(openAgreed(root).differing(['a.md']), []);
  assert.ok(!existsSync(join(top, '.git', 'base', 'kept')) && !existsSync(join(root, '.base')), 'under git the program made a .base');
});

await test('git: HEAD moved since the print refuses with changed since shown; a lock of the ref or a merge in progress refuses with busy; a detached HEAD is refused', () => {
  const { top, root } = repoWith({ 'a.md': 'A0\n' });
  const K = agreeAll(root, { 'a.md': 'A0\n' });
  writeFileSync(join(top, 'x.md'), 'x\n');
  git(top, 'add', 'x.md');
  git(top, 'commit', '-q', '-m', 'by hand');
  const moved = keepAgreed(root, { named: named({ 'a.md': 'A1\n' }), witness: W(2), base: K.id });
  assert.deepEqual([moved.kind, moved.cause], ['refused', 'changed since shown']);
  const now = openAgreed(root);
  writeFileSync(join(top, '.git', 'refs', 'heads', 'main.lock'), '');
  // A lock of git is waited for `lock_time_limit` seconds before busy: none here, so the case does not wait.
  const locked = keepAgreed(root, { named: named({ 'a.md': 'A1\n' }), witness: W(2), base: now.id, timeLimits: { lock: 0, rename: 10 } });
  assert.deepEqual([locked.kind, locked.cause], ['refused', 'busy']);
  assert.match(locked.argument, /main\.lock$/);
  rmSync(join(top, '.git', 'refs', 'heads', 'main.lock'));
  writeFileSync(join(top, '.git', 'MERGE_HEAD'), `${now.id}\n`);
  const merging = keepAgreed(root, { named: named({ 'a.md': 'A1\n' }), witness: W(2), base: now.id });
  assert.deepEqual([merging.kind, merging.cause], ['refused', 'busy']);
  rmSync(join(top, '.git', 'MERGE_HEAD'));
  git(top, 'checkout', '-q', '--detach');
  const detached = keepAgreed(root, { named: named({ 'a.md': 'A1\n' }), witness: W(2), base: now.id });
  assert.deepEqual([detached.kind, detached.cause], ['refused', 'detached HEAD']);
  assert.equal(readFileSync(join(root, 'a.md'), 'utf8'), 'A0\n');
});

await test('git: the stored form is git\'s own (text, eol, autocrlf, binary), compared with the blob git add writes', () => {
  const { top } = repoWith({});
  const cases = [
    ['', 'false', 'a\r\nb\n'], ['* text', 'false', 'a\r\nb\r\n'], ['* -text', 'false', 'a\r\nb\n'], ['* text=auto', 'false', 'a\r\nb\r\n'],
    ['* text=auto', 'false', 'a\0\r\n'], ['* eol=crlf', 'false', 'x\r\ny\r\n'], ['', 'true', 'a\r\nb\r\n'], ['', 'input', 'a\r\n'], ['* text', 'false', 'lone\rcr\n'],
  ];
  for (const [attr, autocrlf, text] of cases) {
    writeFileSync(join(top, '.gitattributes'), `${attr}\n`);
    git(top, 'config', 'core.autocrlf', autocrlf);
    writeFileSync(join(top, 'f.txt'), text);
    git(top, 'add', '-f', 'f.txt');
    const want = git(top, 'ls-files', '-s', 'f.txt').split(' ')[1];
    const attrs = {};
    for (const l of git(top, 'check-attr', 'text', 'eol', 'crlf', '--', 'f.txt').trim().split('\n')) {
      const [, k, v] = /** @type {RegExpExecArray} */ (/^f\.txt: (\S+): (.*)$/.exec(l));
      attrs[k] = v;
    }
    const got = blobId(storedForm(Buffer.from(text), attrs, autocrlf), 'sha1');
    assert.equal(got, want, `stored form differs for attributes "${attr}", core.autocrlf ${autocrlf}, bytes ${JSON.stringify(text)}`);
    git(top, 'rm', '-q', '--cached', 'f.txt');
  }
  assert.equal(isBinary(Buffer.from('a\0b')), true);
});

await test('git: under core.autocrlf true, a file whose bytes on the disk are the stored form of its agreed blob is agreed: K answers those bytes, and a change of another line is not refused as also changed on the disk', () => {
  const text = '# Desk\nBASE: 2.0.\n\n## Rules\n\n### Be kind\n\nBe kind.\n';
  const { top, root } = repoWith({ 'AGENTS.md': text });
  git(top, 'add', '-A');
  git(top, 'commit', '-q', '-m', 'one');
  // The default of Git for Windows: git would write the file with CR LF, and its LF bytes on the disk are no change.
  git(top, 'config', 'core.autocrlf', 'true');
  assert.equal(git(top, 'status', '--porcelain'), '', 'git itself sees a change: the case tests nothing');
  assert.equal(openAgreed(root).bytes('AGENTS.md').toString('utf8'), text, 'K answers the bytes git would write, not the bytes of the work tree that are its stored form');
  // The commit was made outside the program: the root is met first (I.3.4, case 4), so that a path that differs
  // later is not yet agreed rather than out.
  giveAgreement(root);
  const edit = `${JSON.stringify(['write', 'rule', '.#be-brief', '### Be brief\n\nBe brief.'])}\n`;
  const shown = JSON.parse(runBase(['--json', '-C', root, 'change', '--edits', '-'], { input: edit }).stdout);
  assert.equal(shown.exit, 0, JSON.stringify(shown.refusal));
  assert.equal(shown.result.refused, null, `keep would be refused: ${shown.result.refused} ${JSON.stringify(shown.result.also_changed)}`);
  // A byte that differs in the stored form is still a change of the disk.
  writeFileSync(join(root, 'AGENTS.md'), text.replace('Be kind.', 'Be very kind.'));
  const moved = JSON.parse(runBase(['--json', '-C', root, 'change', '--edits', '-'], { input: edit }).stdout);
  assert.deepEqual(moved.result.also_changed, ['AGENTS.md']);
});

await test('git: a commit that must be git\'s own (commit.gpgsign, a filter on a shown path) places the texts and agrees nothing', () => {
  const { top, root } = repoWith({ 'a.md': 'A0\n' });
  const K = agreeAll(root, { 'a.md': 'A0\n' });
  git(top, 'config', 'commit.gpgsign', 'true');
  assert.equal(K.placeNotAgree(['a.md']), 'commit.gpgsign is true');
  const out = keepAgreed(root, { named: named({ 'a.md': 'A1\n' }), witness: W(2), base: K.id, notAgreed: K.placeNotAgree(['a.md']) });
  assert.deepEqual([out.kind, out.reason], ['placed, not agreed', 'commit.gpgsign is true']);
  assert.equal(readFileSync(join(root, 'a.md'), 'utf8'), 'A1\n');
  assert.equal(openAgreed(root).id, K.id, 'a commit was made');
  git(top, 'config', 'commit.gpgsign', 'false');
  writeFileSync(join(top, '.gitattributes'), 'root/a.md filter=planted\n');
  assert.equal(openAgreed(root).placeNotAgree(['a.md']), 'a.md has the attribute filter=planted');
});

// A name git would unquote on a line of `--index-info` read without `-z`: it begins with `"`, and holds a tab, a
// backslash and bytes outside ASCII. The program refuses a tab and a backslash at its door, so the index writer is
// held with them on a scratch index, and a keep with the name a person can give. The root is the top of its
// repository, so that the path git reads begins with the name.
const ODD_NAME = '"q\tb\\é".md';
const SHOWN_NAME = '"policy.md".md';

await test('git: the index writer of a keep writes the path it is given as it stands, one that begins with ", holds a tab, a backslash and bytes outside ASCII', () => {
  const { top, root } = repoWith({ 'a.md': 'A0\n' }, '');
  const blob = git(top, 'hash-object', '-w', join(root, 'a.md')).trim();
  const index = join(fresh(), 'index');
  const gitPath = /** @type {string} */ (resolveProgram('git').path);
  const written = updateIndexEntries(openRepository(root), [`100644 ${blob}\t${ODD_NAME}`], { GIT_INDEX_FILE: index }, false);
  const listed = spawnSync(gitPath, ['-C', top, 'ls-files', '-z'], { env: { ...process.env, GIT_INDEX_FILE: index }, encoding: 'utf8' });
  if (written.status === 0 && !listed.stdout) {
    const ntfs = spawnSync(gitPath, ['-C', top, 'config', '--get', '--bool', 'core.protectNTFS'], { encoding: 'utf8' });
    if (ntfs.stdout.trim() === 'true' || /ignoring|invalid path/i.test(written.stderr || '')) skip(NTFS_INDEX_REFUSED);
  }
  assert.equal(written.status, 0, written.stderr);
  assert.deepEqual(listed.stdout.split('\0').filter(Boolean), [ODD_NAME]);
});

await test('git: a keep of a new file whose name begins with " commits and stages that name, and leaves the agreed file the name unquotes to as it was', () => {
  // No keep can place such a file on Windows; the case above holds the writer there.
  if (process.platform === 'win32') return skip(QUOTE_NAME_REFUSED);
  const { top, root } = repoWith({ 'policy.md': 'P0\n' }, '');
  const K = agreeAll(root, { 'policy.md': 'P0\n' });
  const out = keepAgreed(root, { named: named({ [SHOWN_NAME]: 'Shown for the new name only.\n' }), witness: W(2), base: K.id });
  assert.equal(out.kind, 'kept', JSON.stringify(out));
  const names = (/** @type {string[]} */ ...args) => git(top, ...args).split('\0').filter(Boolean).sort();
  assert.deepEqual(names('ls-tree', '-r', '-z', '--name-only', 'HEAD'), [SHOWN_NAME, 'policy.md']);
  assert.equal(git(top, 'show', 'HEAD:policy.md'), 'P0\n');
  assert.equal(git(top, 'show', `HEAD:${SHOWN_NAME}`), 'Shown for the new name only.\n');
  assert.deepEqual(names('ls-files', '-z'), [SHOWN_NAME, 'policy.md']);
});

await test('git: the version of git is read at each opening of the agreed state, so a git changed under a running process is the one its answers name', () => {
  if (process.platform === 'win32') return skip('git runs no shell script hook on Windows');
  const real = resolveProgram('git').path;
  const wrapDir = fresh();
  const said = join(wrapDir, 'version');
  writeFileSync(said, '2.45.0');
  // A shim that keeps its own file when the git it starts changes, as /usr/bin/git of macOS does.
  writeFileSync(join(wrapDir, 'git'), `#!/bin/sh\nfor a in "$@"; do if [ "$a" = version ]; then printf 'git version %s\\n' "$(cat ${shellWord(said)})"; exit 0; fi; done\nexec ${shellWord(/** @type {string} */ (real))} "$@"\n`);
  chmodSync(join(wrapDir, 'git'), 0o755);
  const before = process.env.PATH;
  process.env.PATH = `${wrapDir}${delimiter}${before}`;
  try {
    const { root } = repoWith({ 'a.md': 'A0\n' });
    agreeAll(root, { 'a.md': 'A0\n' });
    assert.equal(openAgreed(root).gitVersion, '2.45.0');
    writeFileSync(said, '9.0.0');
    assert.equal(openAgreed(root).gitVersion, '9.0.0');
    writeFileSync(said, '');
    assert.equal(openAgreed(root).state, 'unreadable', 'a git that gives no version reads no agreed state');
    writeFileSync(said, '2.45.0');
    assert.equal(openAgreed(root).gitVersion, '2.45.0', 'a failed reading of the version is kept');
  } finally {
    process.env.PATH = before;
  }
});

await test('git: an entry .git above the root that holds no repository makes the binding git, unreadable, and the cause names that entry from the root', () => {
  const above = fresh();
  mkdirSync(join(above, '.git'));
  const root = join(above, 'hut');
  mkdirSync(root);
  writeFileSync(join(root, 'AGENTS.md'), '# Hut\n');
  const K = openAgreed(root);
  assert.deepEqual([K.binding, K.state, K.cause], ['git', 'unreadable', 'not a repository: ../.git']);
});

// The closed table (CONCEPTION 4.2; PREUVES 5.5, test plan of the closed table): a wrapper named git, first on PATH,
// logs each call and its GIT_* variables, then runs git. Every call is a row of the table, carries the fixed options,
// and receives no GIT_* variable but those the program sets.
const TABLE = new Set(['version', 'config', 'rev-parse', 'rev-list', 'symbolic-ref', 'ls-tree', 'cat-file', 'check-attr', 'check-ignore', 'ls-files', 'var', 'read-tree', 'unpack-objects', 'update-index', 'write-tree', 'commit-tree', 'update-ref', 'fetch', 'ls-remote']);
const PROGRAM_SETS = new Set(['GIT_TERMINAL_PROMPT', 'GIT_INDEX_FILE', 'GIT_ALLOW_PROTOCOL']);
const VALUE_CALLS = new Set(['ls-tree', 'commit-tree', 'update-ref', 'read-tree', 'fetch', 'ls-remote']);

await test('git: the closed table: every call of a lookup, a keep and a finish is a row of the table, with core.hooksPath and core.fsmonitor fixed, --end-of-options before its values, and no GIT_* variable of the caller', () => {
  if (process.platform === 'win32') return skip('git runs no shell script hook on Windows');
  const real = resolveProgram('git').path;
  const wrapDir = fresh();
  const log = join(wrapDir, 'calls.log');
  writeFileSync(join(wrapDir, 'git'), `#!/bin/sh\n{ printf 'ARGS'; for a in "$@"; do printf '\\037%s' "$a"; done; printf '\\036ENV'; env | grep '^GIT_' | tr '\\n' '\\037'; printf '\\n'; } >> ${shellWord(log)}\nexec ${shellWord(/** @type {string} */ (real))} "$@"\n`);
  chmodSync(join(wrapDir, 'git'), 0o755);
  const before = process.env.PATH;
  process.env.PATH = `${wrapDir}${delimiter}${before}`;
  process.env.GIT_DIR_PLANTED_BY_CALLER = 'x';
  try {
    const { root } = repoWith({ 'a.md': 'A0\n' });
    const K = agreeAll(root, { 'a.md': 'A0\n' });
    K.differing(['a.md']);
    K.bytes('a.md');
    K.lines();
    K.hooksNotRun();
    K.placeNotAgree(['a.md']);
    assert.equal(keepAgreed(root, { named: named({ 'a.md': 'A1\n', 'n/b.md': 'B\n' }), witness: W(2), base: K.id }).kind, 'kept');
    finishAgreed(root);
  } finally {
    process.env.PATH = before;
    delete process.env.GIT_DIR_PLANTED_BY_CALLER;
  }
  const calls = readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => {
    const [args, env] = l.split('\u001eENV');
    return { args: args.split('\u001f').slice(1), env: env.split('\u001f').filter(Boolean).map((e) => e.split('=')[0]) };
  });
  assert.ok(calls.length > 10, `only ${calls.length} calls were logged: the wrapper was not used`);
  for (const { args, env } of calls) {
    const shown = args.join(' ');
    let i = 0;
    const fixed = [];
    while (i < args.length && (args[i] === '-C' || args[i] === '-c')) {
      if (args[i] === '-c') fixed.push(args[i + 1]);
      i += 2;
    }
    const sub = args[i];
    if (sub === 'config' && args.includes('core.hooksPath') && !fixed.length) continue; // the one read without -c
    assert.ok(TABLE.has(sub), `a call outside the table: git ${shown}`);
    assert.ok(fixed.some((f) => f.startsWith('core.hooksPath=')) && fixed.includes('core.fsmonitor=false'), `a call without the fixed options: git ${shown}`);
    if (VALUE_CALLS.has(sub) && !(sub === 'read-tree' && args.includes('--empty'))) assert.ok(args.includes('--end-of-options'), `a call that takes a value without --end-of-options: git ${shown}`);
    const extra = env.filter((v) => !PROGRAM_SETS.has(v));
    assert.deepEqual(extra, [], `git received variables of the caller: ${extra.join(', ')} (git ${shown})`);
  }
});

await test('harness: a keep under git reads no global key of the machine; the program\'s git reads the private HOME of the run and its test identity', () => {
  const { top, root } = repoWith({ 'a.md': 'A0\n' });
  git(top, 'config', '--unset', 'user.name'); // only the global configuration of the run gives a name now
  const K = agreeAll(root, { 'a.md': 'A0\n' });
  assert.ok(K.id);
  assert.equal(git(top, 'log', '-1', '--format=%cn <%ce>').trim(), 'BASE Test <test@base.invalid>');
  const listed = gitSession(root).sync(['config', '--global', '--list', '--show-origin'], { encoding: 'utf8' });
  // Git names a file with `/` between its folders on every platform.
  const origins = [...new Set(listed.stdout.split('\n').filter(Boolean).map((l) => l.split('\t')[0]))];
  assert.deepEqual(origins, [`file:${join(String(process.env.BASE_TEST_HOME), '.gitconfig').replaceAll('\\', '/')}`], `the program's git reads a global file of the machine: ${origins.join(', ')}`);
});

await test('consent steps: each step of a keep makes at most one call of the port, on the disk as in the model', () => {
  const d = fresh({ 'a.md': 'A0\n' });
  const K = agreeAll(d, { 'a.md': 'A0\n' });
  const port = new DiskPort(d, { record: () => {} });
  const steps = makeSteps(plainStore());
  const L = initKeep({ who: 'T4', named: named({ 'a.md': 'A1\n', 'b/c.md': 'C\n' }), witness: W(2), base: K.id });
  let pc = L.pc;
  while (pc !== null) {
    const before = port.calls;
    const at = pc;
    pc = steps[pc](L, port);
    assert.ok(port.calls - before <= 1, `the step ${at} made ${port.calls - before} calls`);
  }
  assert.equal(L.out.kind, 'kept');
  assert.equal(new DiskPort(d).read('.base'), NOT_REGULAR);
});

finish();
