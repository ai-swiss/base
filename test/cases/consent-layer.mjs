#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Consent layer tests (`test/cases/consent-layer.mjs`): keep finishes an interrupted keep first, undo tests before it writes, the return after a tool goes through the placing routine, the undone store keeps every byte the agreed state cannot give back.","fr":"Tests de la couche du consentement (`test/cases/consent-layer.mjs`): keep termine d'abord un keep interrompu, undo vérifie avant d'écrire, le retour après un outil passe par la routine de placement, le magasin des retraits garde chaque octet que l'état convenu ne peut pas rendre."}}
// The layer under consent brought to Part 1 of the program text: `keep` finishes first and tests the store
// before; the user record never turns an agreement into a refusal; a first meeting is acknowledged and puts out what
// differs; the return of files after a tool goes through the one placing routine; bytes K cannot give back go to the
// undone store, a manifest per day over content-addressed objects; `undo` tests before it writes, holds the lock,
// writes the pages and drops by its own witness; the causes of an unreadable manifest; files of role `n` left aside;
// a name set aside over 255 bytes. Each case failed on the code before its fix (its sentence says what it saw there).

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { finishAgreed, finishedLine, keepAgreed, openAgreed } from '../../src/core/agreed.mjs';
import { initKeep, makeSteps } from '../../src/core/consent.mjs';
import { DiskPort } from '../../src/core/fsport.mjs';
import { NOT_MET, stateInForce } from '../../src/core/inforce.mjs';
import { plainStore } from '../../src/core/plain.mjs';
import { readDiskTree } from '../../src/core/sources.mjs';
import { undoneEntries } from '../../src/core/undone.mjs';
import { settleWrites, snapshot } from '../../src/core/wrote.mjs';
import { factsOfTree } from '../../src/core/inforce.mjs';
import { createSuite, git, permissionBitsBind, PERMISSION_BITS_IGNORED, REPO_ROOT, runBase, useHermeticGit, realPath } from '../lib/harness.mjs';
import { WITNESS_DIGITS } from '../../src/core/witness.mjs';

useHermeticGit();
const { test, finish, skip } = createSuite({
  summary: 'CONSENT LAYER',
  source: new URL(import.meta.url),
  declares: /^await test\(/gm,
  allowedSkips: [PERMISSION_BITS_IGNORED],
});

/** @type {string[]} */
const dirs = [];
process.on('exit', () => {
  for (const d of dirs) {
    try {
      chmodSync(d, 0o755);
    } catch { /* gone */ }
    rmSync(d, { recursive: true, force: true });
  }
});
function fresh(files = {}) {
  const d = realPath(mkdtempSync(join(tmpdir(), 'base-consent-')));
  dirs.push(d);
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(dirname(join(d, p)), { recursive: true });
    writeFileSync(join(d, p), t);
  }
  return d;
}

/** The hut: the vector text:3 of the format's suite, written out as files (Part 1, I.1). */
const HUT = (() => {
  const v = gunzipSync(readFileSync(join(REPO_ROOT, 'suite/vectors.jsonl.gz'))).toString('utf8').split('\n').filter((l) => l.includes('"text:3"')).map((l) => JSON.parse(l)).find((x) => x.id === 'text:3');
  return Object.fromEntries(Object.entries(v.files).map(([p, b]) => [p, Buffer.from(/** @type {string} */ (b), 'base64')]));
})();

/** A configuration directory of its own: a user record that no other case writes. */
function userDir() {
  const c = fresh();
  mkdirSync(join(c, 'base'), { recursive: true });
  return c;
}
const base = (/** @type {string[]} */ args, /** @type {string} */ cfg, /** @type {{ env?: Record<string, string> }} */ opts = {}) => {
  const r = runBase(['--json', ...args], { ...opts, env: { XDG_CONFIG_HOME: cfg, APPDATA: cfg, ...(opts.env ?? {}) } });
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`base ${args.join(' ')} gave no JSON (exit ${r.status}): ${r.stdout}${r.stderr}`);
  }
};
/** The agreed hut: the hut after `change` and the keep of its witness, under the user record of `cfg`. */
function agreedHut(/** @type {string} */ cfg) {
  const d = fresh(HUT);
  const shown = base(['-C', d, 'change'], cfg);
  const kept = base(['-C', d, 'keep', shown.result.witness], cfg);
  assert.equal(kept.result?.outcome, 'kept', JSON.stringify(kept.refusal ?? kept.result));
  return d;
}
/** A configuration file whose lock_time_limit is one second: a lock that stands is `busy` at once. */
function shortLocks() {
  const f = join(fresh(), 'base.json');
  writeFileSync(f, JSON.stringify({ lock_time_limit: 1 }));
  return f;
}
const metLines = (/** @type {string} */ cfg) => {
  try {
    return readFileSync(join(cfg, 'base', 'met.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  } catch {
    return [];
  }
};
const sha256 = (/** @type {string | Buffer} */ b) => createHash('sha256').update(b).digest('hex');
const named = (/** @type {Record<string, string | null>} */ o) => new Map(Object.entries(o).map(([p, t]) => [p, t === null ? null : Buffer.from(t)]));

/** Run a keep of the layer until it has agreed and placed nothing, then stop it as a crash would. */
function keepCutAfterAgreement(/** @type {string} */ d, /** @type {Map<string, Buffer | null>} */ P, /** @type {string} */ w, stopAt = 'ownLoop', nth = 1) {
  const K = openAgreed(d);
  const port = new DiskPort(d, { record: () => {} });
  const steps = makeSteps(plainStore());
  const L = initKeep({ who: 'T5', named: P, witness: w, base: K.id });
  /** @type {string | null} */
  let pc = L.pc;
  let seen = 0;
  while (pc !== null) {
    if (pc === stopAt && ++seen === nth) break;
    pc = steps[pc](L, port);
  }
  assert.notEqual(openAgreed(d).id, K.id, 'the keep did not agree before it was cut');
  return L;
}

// ---------------------------------------------------------------------------------------------------------------
// keep: the finish comes first (I.5.8, steps 1 to 4).

await test('keep finishes an interrupted keep first: the replay of that keep is unchanged, its texts placed (before the fix: R05 changed since shown, argument agreed state)', () => {
  const cfg = userDir();
  const d = agreedHut(cfg);
  const text = `${HUT['reception/AGENTS.md'].toString('utf8')}\nA line added.\n`;
  const file = join(fresh(), 'agents.txt');
  writeFileSync(file, text);
  const shown = base(['-C', d, 'change', '--put', `reception/AGENTS.md=${file}`], cfg);
  const w = shown.result.witness;
  keepCutAfterAgreement(d, named({ 'reception/AGENTS.md': text }), w);
  assert.equal(readFileSync(join(d, 'reception/AGENTS.md'), 'utf8'), HUT['reception/AGENTS.md'].toString('utf8'), 'the cut keep placed its text');
  const kept = base(['-C', d, 'keep', w, '--put', `reception/AGENTS.md=${file}`], cfg);
  assert.equal(kept.refusal, null, JSON.stringify(kept.refusal));
  assert.equal(kept.result.outcome, 'unchanged');
  assert.equal(readFileSync(join(d, 'reception/AGENTS.md'), 'utf8'), text, 'the finish did not place the agreed text');
  // The remark is a head entry of its row of lines.tsv (I.4.2): the witness of the keep it finished, the paths placed.
  assert.deepEqual(kept.head.find((/** @type {any} */ h) => h.id === 'finished-an-interrupted-keep')?.arguments, [w, '1'], JSON.stringify(kept.head));
});

await test('keep tests the side store before it compares the witness: an unsafe side store is R05 unsafe kept state (before the fix: R05 changed since shown)', () => {
  if (!permissionBitsBind()) return skip(PERMISSION_BITS_IGNORED);
  const cfg = userDir();
  const d = agreedHut(cfg);
  chmodSync(join(d, '.base', 'objects'), 0o777);
  const shown = base(['-C', d, 'change', '--put', 'prices.md='], cfg);
  const kept = base(['-C', d, 'keep', shown.result.witness, '--put', 'prices.md='], cfg);
  chmodSync(join(d, '.base', 'objects'), 0o755);
  assert.deepEqual([kept.refusal?.code, kept.refusal?.cause], ['R05', 'unsafe kept state'], JSON.stringify(kept.refusal));
  assert.equal(kept.refusal?.argument, '.base/objects');
  assert.ok(existsSync(join(d, 'prices.md')), 'a refused keep removed the file');
});

await test('keep: a name set aside over 255 bytes is R04 not read, argument the path, before any write (before the fix: the write after the agreement failed)', () => {
  const cfg = userDir();
  const long = `${'n'.repeat(240)}/AGENTS.md`;
  const d = fresh({ 'AGENTS.md': '# Desk\nBASE: 2.0.\n\nA desk.\n', [long]: '# Corner\n\nA corner of the desk.\n' });
  const shown = base(['-C', d, 'change'], cfg);
  const kept = base(['-C', d, 'keep', shown.result.witness], cfg);
  assert.deepEqual([kept.refusal?.code, kept.refusal?.cause], ['R04', 'not read'], JSON.stringify(kept.refusal ?? kept.result));
  assert.equal(kept.refusal?.argument, long);
  assert.ok(!existsSync(join(d, '.base')), 'the refused first keep left a side store');
});

await test('keep: a root that cannot be written is refused before any write, and the refusal names whom to ask once refusals.tsv holds R05 read-only', () => {
  if (!permissionBitsBind()) return skip(PERMISSION_BITS_IGNORED);
  const cfg = userDir();
  const d = fresh(HUT);
  const shown = base(['-C', d, 'change'], cfg);
  chmodSync(d, 0o555);
  const kept = base(['-C', d, 'keep', shown.result.witness], cfg);
  chmodSync(d, 0o755);
  assert.ok(!existsSync(join(d, '.base')), 'something was written');
  assert.deepEqual([kept.refusal?.code, kept.refusal?.cause], ['R05', 'read-only'], JSON.stringify(kept.refusal));
  assert.equal(kept.refusal?.argument, '.', 'the argument is not the part of the first named path');
});

// ---------------------------------------------------------------------------------------------------------------
// The user record (I.3.8): written after the agreement, never a refusal.

await test('user record: a record that cannot be written leaves the agreement kept, with the remark kept state not verified: user record, and the root is met again (before the fix: the keep failed after its agreement)', () => {
  if (!permissionBitsBind()) return skip(PERMISSION_BITS_IGNORED);
  const cfg = userDir();
  const d = agreedHut(cfg);
  const shown = base(['-C', d, 'change', '--put', 'journal.md='], cfg);
  chmodSync(join(cfg, 'base'), 0o555);
  rmSync(join(cfg, 'base', 'met.jsonl.lock'), { force: true });
  const kept = base(['-C', d, 'keep', shown.result.witness, '--put', 'journal.md='], cfg);
  chmodSync(join(cfg, 'base'), 0o755);
  assert.equal(kept.refusal, null, JSON.stringify(kept.refusal));
  assert.equal(kept.result.outcome, 'kept');
  assert.deepEqual(kept.head.find((/** @type {any} */ h) => h.id === 'kept-state-not-verified')?.arguments, ['user record'], JSON.stringify(kept.head));
  assert.ok(!existsSync(join(d, 'journal.md')));
  assert.notEqual(metLines(cfg).find((l) => l.root === d)?.manifest, openAgreed(d).id, 'the record holds the new manifest');
});

// ---------------------------------------------------------------------------------------------------------------
// The first meeting (I.3.4, case 4; I.5.8, steps 1 and 7).

await test('first meeting: the keep of a print that names no path writes the line of the user record and answers kept (before the fix: unchanged, no line)', () => {
  const cfgA = userDir();
  const d = agreedHut(cfgA);
  const cfgB = userDir();
  const shown = base(['-C', d, 'change'], cfgB);
  assert.equal(shown.result.case, 'first meeting');
  // The state line of the first meeting; `since` is a head line of change, beside it (I.4.2).
  assert.deepEqual(shown.head.filter((/** @type {any} */ h) => h.id !== 'since').map((/** @type {any} */ h) => [h.id, h.arguments]), [['first-meeting', []]], 'change on a first meeting carries no state line');
  assert.ok(shown.next.some((/** @type {any} */ n) => n.id === 'first-meeting'), 'no next: id first-meeting');
  assert.ok(shown.result.witness, 'a first meeting gives no witness');
  const kept = base(['-C', d, 'keep', shown.result.witness], cfgB);
  assert.equal(kept.refusal, null, JSON.stringify(kept.refusal));
  assert.equal(kept.result.outcome, 'kept');
  assert.equal(metLines(cfgB).filter((l) => l.root === d).length, 1, 'no line of the user record');
  assert.ok(!existsSync(join(d, '.base', 'kept.lock')));
  const after = base(['-C', d, 'at', 'reception'], cfgB);
  assert.ok(!after.head.some((/** @type {any} */ h) => h.id === 'first-meeting'), 'the root is still a first meeting');
});

await test('first meeting: an agreed path whose bytes on the disk are not K\'s is out with the cause agreed elsewhere, not met here; neither text is in force (before the fix: K\'s text was delivered)', () => {
  const cfgA = userDir();
  const d = agreedHut(cfgA);
  writeFileSync(join(d, 'reception/AGENTS.md'), `${HUT['reception/AGENTS.md'].toString('utf8')}\nEdited on the other machine.\n`);
  const prev = [process.env.XDG_CONFIG_HOME, process.env.APPDATA];
  const cfg = userDir();
  process.env.XDG_CONFIG_HOME = cfg;
  process.env.APPDATA = cfg;
  try {
    const tree = readDiskTree(d, 'disk');
    const f = stateInForce(d, tree, factsOfTree(tree));
    assert.deepEqual(f.notMet, ['reception/AGENTS.md']);
    assert.equal(f.outCauses.get('reception/AGENTS.md'), NOT_MET);
    assert.ok(!f.files.has('reception/AGENTS.md'), 'a text of the path is in force');
    assert.ok(f.facts.outs.some((/** @type {any} */ o) => o.address === 'reception/AGENTS.md'), 'the path is not out');
  } finally {
    [process.env.XDG_CONFIG_HOME, process.env.APPDATA] = prev;
  }
});

// ---------------------------------------------------------------------------------------------------------------
// The finish, the placing routine, the undone store.

await test('finish: the remark counts the paths it placed, not the paths the agreement changed (before the fix: 2 of 2 counted)', () => {
  const d = fresh({ 'a.md': 'A0\n', 'b.md': 'B0\n' });
  assert.equal(keepAgreed(d, { named: named({ 'a.md': 'A0\n', 'b.md': 'B0\n' }), witness: `v3:${'1'.repeat(WITNESS_DIGITS)}`, base: 'none' }).kind, 'kept');
  // Cut after the first path is placed: the finish places the second alone.
  keepCutAfterAgreement(d, named({ 'a.md': 'A1\n', 'b.md': 'B1\n' }), `v3:${'2'.repeat(WITNESS_DIGITS)}`, 'ownLoop', 2);
  assert.equal(readFileSync(join(d, 'a.md'), 'utf8'), 'A1\n');
  const f = finishAgreed(d);
  assert.equal(finishedLine(f.finished), `finished an interrupted keep (v3:${'2'.repeat(WITNESS_DIGITS)}): 1 path placed again`);
  assert.equal(readFileSync(join(d, 'b.md'), 'utf8'), 'B1\n');
});

await test('finish: a file of role n left in aside/ for an absent path is removed, and the placing is no longer incomplete (before the fix: it stayed)', () => {
  const d = fresh({ 'a.md': 'A0\n' });
  assert.equal(keepAgreed(d, { named: named({ 'a.md': 'A0\n' }), witness: `v3:${'1'.repeat(WITNESS_DIGITS)}`, base: 'none' }).kind, 'kept');
  writeFileSync(join(d, '.base/aside/v3-99999999999999999999999999999999.1-ab.n.gone.md'), 'new bytes of a cut placing\n');
  assert.ok(openAgreed(d).lines().some((l) => l.id === 'placing-incomplete'));
  finishAgreed(d);
  assert.deepEqual(readdirSync(join(d, '.base/aside')), []);
  assert.ok(!openAgreed(d).lines().some((l) => l.id === 'placing-incomplete'));
});

await test('keep: a removal of bytes K cannot give back moves them to the undone store, listed by undo --list with its call (before the fix: the bytes were lost)', () => {
  const cfg = userDir();
  const d = agreedHut(cfg);
  const journal = HUT['journal.md'];
  const shown = base(['-C', d, 'change', '--put', 'journal.md='], cfg);
  const kept = base(['-C', d, 'keep', shown.result.witness, '--put', 'journal.md='], cfg);
  assert.equal(kept.result?.outcome, 'kept', JSON.stringify(kept.refusal ?? kept.result));
  assert.ok(!existsSync(join(d, 'journal.md')));
  const entries = undoneEntries(join(d, '.base'));
  assert.equal(entries.length, 1, JSON.stringify(entries));
  assert.deepEqual([entries[0].path, entries[0].why, readFileSync(entries[0].file).equals(journal)], ['journal.md', 'removed', true]);
  assert.ok(readdirSync(join(d, '.base/undone')).some((n) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)), 'no manifest of the day');
  const listed = base(['-C', d, 'undo', '--list'], cfg);
  assert.deepEqual(listed.result.entries.map((/** @type {any} */ e) => [e.path, e.size, e.call]), [['journal.md', journal.length, ['change', '--put', `journal.md=.base/undone/objects/${entries[0].sha256}`]]]);
  assert.match(listed.result.entries[0].date, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
  // The entry can be proposed again with the call it gives.
  const again = base(['-C', d, 'change', ...listed.result.entries[0].call.slice(1)], cfg);
  assert.equal(again.refusal, null, JSON.stringify(again.refusal));
  assert.ok(again.result.witness);
});

await test('return after a tool: by the placing routine under kept.lock, a file K lacks back to absent, the tool\'s bytes waiting in .proposed/ with its .gitignore, the bytes before the call in the undone store (before the fix: direct writes, no lock, no .gitignore, earlier bytes restored)', async () => {
  const d = fresh({ 'AGENTS.md': '# Desk\nBASE: 2.0.\n\nA desk.\n' });
  assert.equal(keepAgreed(d, { named: named({ 'AGENTS.md': '# Desk\nBASE: 2.0.\n\nA desk.\n' }), witness: `v3:${'1'.repeat(WITNESS_DIGITS)}`, base: 'none' }).kind, 'kept');
  // Before the call: AGENTS.md edited by the person (not agreed); no CLAUDE.md.
  writeFileSync(join(d, 'AGENTS.md'), '# Desk\nBASE: 2.0.\n\nA desk, edited.\n');
  const before = snapshot(d);
  writeFileSync(join(d, 'AGENTS.md'), '# Desk\nBASE: 2.0.\n\nWritten by the tool.\n');
  writeFileSync(join(d, 'CLAUDE.md'), 'by the tool\n');
  writeFileSync(join(d, 'notes.txt'), 'a note\n');
  const rows = await settleWrites(d, before, snapshot(d), { timeLimits: { lock: 1, rename: 1 } });
  assert.deepEqual(rows, [['AGENTS.md', 'waits for a yes'], ['CLAUDE.md', 'waits for a yes'], ['notes.txt', 'written']]);
  assert.equal(readFileSync(join(d, 'AGENTS.md'), 'utf8'), '# Desk\nBASE: 2.0.\n\nA desk.\n', 'not returned to the agreed bytes');
  assert.ok(!existsSync(join(d, 'CLAUDE.md')), 'a file K lacks is not back to absent');
  assert.equal(readFileSync(join(d, '.proposed/AGENTS.md.txt'), 'utf8'), '# Desk\nBASE: 2.0.\n\nWritten by the tool.\n');
  assert.equal(readFileSync(join(d, '.proposed/CLAUDE.md.txt'), 'utf8'), 'by the tool\n');
  assert.equal(readFileSync(join(d, '.proposed/.gitignore'), 'utf8'), '*\n');
  const kept = undoneEntries(join(d, '.base')).map((e) => [e.path, readFileSync(e.file, 'utf8')]);
  assert.deepEqual(kept, [['AGENTS.md', '# Desk\nBASE: 2.0.\n\nA desk, edited.\n']], 'the edit before the call is not in the undone store');
  assert.ok(!existsSync(join(d, '.base/kept.lock')), 'the lock was left');
  // Part 1 I.6.5: return after a tool takes kept.lock; if kept.lock stands held elsewhere it refuses with not verified: R05 busy.
  writeFileSync(join(d, '.base/kept.lock'), 'held\n');
  const before2 = snapshot(d);
  writeFileSync(join(d, 'AGENTS.md'), 'again by the tool\n');
  const rows2 = await settleWrites(d, before2, snapshot(d), { timeLimits: { lock: 1, rename: 1 } });
  assert.deepEqual(rows2, [['AGENTS.md', 'not verified: R05 busy']]);
  assert.equal(readFileSync(join(d, 'AGENTS.md'), 'utf8'), 'again by the tool\n', 'a return refused busy leaves the tool bytes untouched');
  assert.equal(readFileSync(join(d, '.base/kept.lock'), 'utf8'), 'held\n');
  rmSync(join(d, '.base/kept.lock'));
});

await test('git: an entry of the undone store older than 30 days stays after the next keep, which answers no member dropped (on b24942d4: dropped at the next keep, counted in dropped)', () => {
  const top = fresh();
  git(top, 'init', '-q', '-b', 'main');
  writeFileSync(join(top, 'a.md'), 'A0\n');
  assert.equal(keepAgreed(top, { named: named({ 'a.md': 'A0\n' }), witness: `v3:${'1'.repeat(WITNESS_DIGITS)}`, base: 'none' }).kind, 'kept');
  const side = join(top, '.git', 'base');
  mkdirSync(join(side, 'undone', 'objects'), { recursive: true });
  const old = Buffer.from('an old edit\n');
  writeFileSync(join(side, 'undone', 'objects', sha256(old)), old);
  writeFileSync(join(side, 'undone', '2026-01-02.jsonl'), `${JSON.stringify({ date: '2026-01-02T00:00:00.000Z', path: 'a.md', sha256: sha256(old), size: old.length, why: 'returned' })}\n`);
  const cfg = userDir();
  const put = join(fresh({ x: 'B1\n' }), 'x');
  const shown = base(['-C', top, 'change', '--put', `b.md=${put}`], cfg);
  const kept = base(['-C', top, 'keep', shown.result.witness, '--put', `b.md=${put}`], cfg);
  assert.equal(kept.result?.outcome, 'kept', JSON.stringify(kept.refusal ?? kept.result));
  assert.ok(!Object.hasOwn(kept.result, 'dropped'), `keep answers a member dropped: ${JSON.stringify(kept.result)}`);
  assert.ok(existsSync(join(side, 'undone', 'objects', sha256(old))), 'the object of the old entry left the undone store');
  assert.ok(existsSync(join(side, 'undone', '2026-01-02.jsonl')), 'the day manifest of the old entry left the undone store');
});

// ---------------------------------------------------------------------------------------------------------------
// undo (I.5.9).

await test('undo --drop: a token of another form is R01 form; another drop witness is R05 changed since shown with no argument; the witness lines carry the date-time (before the fix: R05 with argument drop; lines without date)', () => {
  const cfg = userDir();
  const d = agreedHut(cfg);
  const shown = base(['-C', d, 'change', '--put', 'journal.md='], cfg);
  base(['-C', d, 'keep', shown.result.witness, '--put', 'journal.md='], cfg);
  const plan = base(['-C', d, 'undo', '--drop', '2999-01-01'], cfg);
  assert.deepEqual(plan.result.would_drop.entries, ['journal.md']);
  const entry = undoneEntries(join(d, '.base'))[0];
  const lines = [`entry journal.md ${entry.date}`, ...plan.result.would_drop.manifests.map((/** @type {string} */ m) => `manifest ${m}`)].sort();
  const text = lines.map((l) => `${l}\n`).join('');
  assert.equal(plan.result.witness, `d3:${sha256(text)}`);
  const badForm = base(['-C', d, 'undo', '--drop', '2999-01-01', '--expect', 'd3:xyz'], cfg);
  assert.deepEqual([badForm.refusal?.code, badForm.refusal?.cause], ['R01', 'form']);
  const other = base(['-C', d, 'undo', '--drop', '2999-01-01', '--expect', `d3:${'0'.repeat(WITNESS_DIGITS)}`], cfg);
  assert.deepEqual([other.refusal?.code, other.refusal?.cause, other.refusal?.argument], ['R05', 'changed since shown', null]);
  // The drop holds kept.lock (I.5.9): beside a lock that stands it is refused busy, drops nothing and leaves the lock.
  writeFileSync(join(d, '.base/kept.lock'), 'held\n');
  const busy = base(['-C', d, 'undo', '--drop', '2999-01-01', '--expect', plan.result.witness], cfg, { env: { BASE_CONFIG: shortLocks() } });
  assert.equal(readFileSync(join(d, '.base/kept.lock'), 'utf8'), 'held\n');
  rmSync(join(d, '.base/kept.lock'));
  assert.deepEqual([busy.refusal?.code, busy.refusal?.cause], ['R05', 'busy'], 'the drop takes no lock');
  assert.equal(undoneEntries(join(d, '.base')).length, 1, 'a refused drop dropped an entry');
  const dropped = base(['-C', d, 'undo', '--drop', '2999-01-01', '--expect', plan.result.witness], cfg);
  assert.equal(dropped.result.dropped, 1 + plan.result.would_drop.manifests.length, JSON.stringify(dropped.refusal ?? dropped.result));
  assert.deepEqual(undoneEntries(join(d, '.base')), []);
});

await test('undo tests the store before it writes: an unsafe side store is refused and no kept.lock is made (before the fix: .base/ and kept.lock were made before the volume test)', () => {
  if (!permissionBitsBind()) return skip(PERMISSION_BITS_IGNORED);
  const cfg = userDir();
  const d = agreedHut(cfg);
  writeFileSync(join(d, 'prices.md'), 'edited\n');
  const shown = base(['-C', d, 'change', '--only', 'prices.md'], cfg);
  chmodSync(join(d, '.base', 'undone'), 0o777);
  const undone = base(['-C', d, 'undo', shown.result.witness, '--only', 'prices.md'], cfg);
  chmodSync(join(d, '.base', 'undone'), 0o755);
  assert.deepEqual([undone.refusal?.code, undone.refusal?.cause], ['R05', 'unsafe kept state'], JSON.stringify(undone.refusal ?? undone.result));
  assert.ok(!existsSync(join(d, '.base', 'kept.lock')));
  assert.equal(readFileSync(join(d, 'prices.md'), 'utf8'), 'edited\n');
});

await test('undo: the return finishes an interrupted keep first under kept.lock, returns the shown path and keeps the edit in the undone store (before the fix: flat files returned.<tag>.<who>.<path>)', () => {
  const cfg = userDir();
  const d = agreedHut(cfg);
  writeFileSync(join(d, 'reception/AGENTS.md'), 'edited by hand\n');
  const shown = base(['-C', d, 'change', '--only', 'reception/AGENTS.md'], cfg);
  const undone = base(['-C', d, 'undo', shown.result.witness, '--only', 'reception/AGENTS.md'], cfg);
  assert.equal(undone.result?.outcome, 'returned', JSON.stringify(undone.refusal ?? undone.result));
  assert.deepEqual(undone.result.returned, ['reception/AGENTS.md']);
  assert.equal(readFileSync(join(d, 'reception/AGENTS.md'), 'utf8'), HUT['reception/AGENTS.md'].toString('utf8'));
  const entries = undoneEntries(join(d, '.base'));
  assert.deepEqual(entries.map((e) => [e.path, e.why, readFileSync(e.file, 'utf8')]), [['reception/AGENTS.md', 'returned', 'edited by hand\n']]);
  assert.ok(!readdirSync(join(d, '.base/undone')).some((n) => n.startsWith('returned.')));
  assert.ok(!existsSync(join(d, '.base/kept.lock')));
});

// ---------------------------------------------------------------------------------------------------------------
// The plain binding (I.3.5, I.3.6).

await test('plain: a manifest that cannot be read is agreed-state-unreadable with the cause manifest unreadable (before the fix: the read threw)', () => {
  if (!permissionBitsBind()) return skip(PERMISSION_BITS_IGNORED);
  const d = fresh({ 'a.md': 'A0\n' });
  assert.equal(keepAgreed(d, { named: named({ 'a.md': 'A0\n' }), witness: `v3:${'1'.repeat(WITNESS_DIGITS)}`, base: 'none' }).kind, 'kept');
  chmodSync(join(d, '.base/kept'), 0o000);
  const K = openAgreed(d);
  chmodSync(join(d, '.base/kept'), 0o644);
  assert.deepEqual([K.state, K.cause], ['unreadable', 'manifest unreadable']);
});

await test('plain: the intent file is pending/<witness, - for the colon>.<token>, the token with no full stop, holding {"base":<digest of the manifest in force>} (kept from the code before, as Part 1 states it)', () => {
  const d = fresh({ 'a.md': 'A0\n' });
  assert.equal(keepAgreed(d, { named: named({ 'a.md': 'A0\n' }), witness: `v3:${'1'.repeat(WITNESS_DIGITS)}`, base: 'none' }).kind, 'kept');
  const K = openAgreed(d);
  keepCutAfterAgreement(d, named({ 'a.md': 'A1\n' }), `v3:${'2'.repeat(WITNESS_DIGITS)}`);
  const files = readdirSync(join(d, '.base/pending'));
  assert.equal(files.length, 1);
  assert.match(files[0], new RegExp(`^v3-2{${WITNESS_DIGITS}}\\.[^.]+$`));
  assert.equal(readFileSync(join(d, '.base/pending', files[0]), 'utf8'), `${JSON.stringify({ base: K.id })}\n`);
});

finish();
