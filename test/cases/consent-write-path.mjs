#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"The write path under consent (`test/cases/consent-write-path.mjs`): `undo` and `undo --drop` wait for `kept.lock`, a fault after the commit says which paths were not placed, a concurrent finish never places old bytes over a keep in progress, and no lock or temporary file is left behind.","fr":"Le chemin d'écriture sous consentement (`test/cases/consent-write-path.mjs`): `undo` et `undo --drop` attendent `kept.lock`, une panne après le commit dit quels chemins n'ont pas été placés, une finition concurrente ne place jamais d'anciens octets sur un keep en cours, et aucun verrou ni fichier temporaire ne reste."}}
// The write path under consent, and the faults a review found there: the lock of `undo` and of `undo --drop`, a fault
// thrown after the commit, a finish beside a keep, a file deleted during a keep, locks and temporary files left, the
// store audit, the calls that write with no witness, the flush before a name is given.

import assert from 'node:assert/strict';
import fs, { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSuite, giveAgreement, realPath, REPO_ROOT, runNode } from '../lib/harness.mjs';
import { finishAgreed, holdAgreed, keepAgreed, openAgreed, releaseWriteLock } from '../../src/core/agreed.mjs';
import { initFinish, initKeep, makeSteps } from '../../src/core/consent.mjs';
import { RefusalError } from '../../src/core/envelope.mjs';
import { DiskPort } from '../../src/core/fsport.mjs';
import { sha256Hex } from '../../src/core/hash.mjs';
import { plainStore } from '../../src/core/plain.mjs';
import { closeRun, finishRun, openRun, settleWrites, snapshot } from '../../src/core/wrote.mjs';
import { opKeep } from '../../src/ops/keep.mjs';

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const { test, finish } = createSuite({ summary: 'CONSENT WRITE PATH', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });
const work = realPath(mkdtempSync(join(tmpdir(), 'base-review-consent-')));
const shortLock = join(work, 'short-lock.json');
writeFileSync(shortLock, JSON.stringify({ lock_time_limit: 1 }));

/** @param {string[]} args @param {{ input?: string, env?: Record<string, string> }} [opts] */
function call(args, opts = {}) {
  const r = runNode(CLI, ['--json', ...args], { timeoutMs: 120000, input: opts.input, env: { BASE_CONFIG: '', ...(opts.env ?? {}) } });
  return JSON.parse(r.stdout);
}
/** An agreed hut of its own. @param {string} name */
function hut(name) {
  const dir = join(work, name);
  cpSync(HUT, dir, { recursive: true });
  giveAgreement(dir);
  return dir;
}
const refusalOf = (/** @type {any} */ a) => [a.refusal?.code, a.refusal?.cause];
const fault = (/** @type {string} */ code) => Object.assign(new Error(code), { code });
/** Replace functions of `node:fs` for the time of `act`, for the modules that import them by name too. */
async function withFs(/** @type {Record<string, Function>} */ patch, /** @type {() => any} */ act) {
  const saved = Object.fromEntries(Object.keys(patch).map((k) => [k, /** @type {any} */ (fs)[k]]));
  Object.assign(fs, patch);
  syncBuiltinESMExports();
  try {
    return await act();
  } finally {
    Object.assign(fs, saved);
    syncBuiltinESMExports();
  }
}
/** A keep cut after its commit, before it places: its intent stands. @param {string} dir @param {string} path @param {string} text */
function cutKeep(dir, path, text) {
  const w = `v3:${sha256Hex(text)}`;
  assert.throws(() => keepAgreed(dir, {
    named: new Map([[path, Buffer.from(text)]]), witness: w, base: openAgreed(dir).id,
    onCall: (/** @type {number} */ _n, /** @type {string} */ what, /** @type {string} */ p) => { if (what === 'rename' && p.startsWith(`${path} -> `)) throw new Error('cut'); },
  }), /cut/);
  assert.equal(readdirSync(join(dir, '.base', 'pending')).length, 1);
  return w;
}

try {
  await test('undo beside a lock that stands is refused busy and returns no run: the record of the run stays', () => {
    const dir = hut('undo-lock');
    writeFileSync(join(dir, 'policy.md'), '# Edited by hand\n');
    const shown = call(['-C', dir, 'change', '--only', 'policy.md']);
    mkdirSync(join(dir, '.base', 'run'));
    writeFileSync(join(dir, '.base', 'run', 'pending.json'), '{"tool":"t"}\n');
    writeFileSync(join(dir, '.base', 'kept.lock'), '{"call":"run t"}\n');
    const undone = call(['-C', dir, 'undo', shown.result.witness, '--only', 'policy.md'], { env: { BASE_CONFIG: shortLock } });
    assert.deepEqual(refusalOf(undone), ['R05', 'busy'], JSON.stringify(undone));
    assert.equal(readFileSync(join(dir, 'policy.md'), 'utf8'), '# Edited by hand\n');
    assert.equal(readFileSync(join(dir, '.base', 'run', 'pending.json'), 'utf8'), '{"tool":"t"}\n');
  });

  await test('undo --drop finishes an interrupted keep first and never drops the manifest that finish needs', () => {
    const dir = hut('drop-finish');
    const text = '# Policy\n\nAgreed, then cut before it was placed.\n';
    const before = readFileSync(join(dir, 'policy.md'), 'utf8');
    cutKeep(dir, 'policy.md', text);
    assert.equal(readFileSync(join(dir, 'policy.md'), 'utf8'), before);
    const plan = call(['-C', dir, 'undo', '--drop', '2999-01-01']);
    assert.deepEqual(plan.result.would_drop.manifests, [], 'the manifest the finish reads is offered to the drop');
    // Under the lock the drop finishes the keep first; what can be dropped has then changed, and nothing is dropped.
    const first = call(['-C', dir, 'undo', '--drop', '2999-01-01', '--expect', plan.result.witness]);
    assert.deepEqual(refusalOf(first), ['R05', 'changed since shown'], JSON.stringify(first));
    assert.equal(readFileSync(join(dir, 'policy.md'), 'utf8'), text);
    const again = call(['-C', dir, 'undo', '--drop', '2999-01-01']);
    assert.equal(again.result.would_drop.manifests.length, 1);
    const dropped = call(['-C', dir, 'undo', '--drop', '2999-01-01', '--expect', again.result.witness]);
    assert.equal(dropped.result?.dropped, 1, JSON.stringify(dropped));
    assert.equal(openAgreed(dir).state, 'agreed');
    assert.deepEqual(readdirSync(join(dir, '.base', 'pending')), []);
    assert.equal(existsSync(join(dir, '.base', 'kept.lock')), false);
  });

  await test('a fault thrown while one path is placed leaves that path named and goes on to the next; the finish places it', () => {
    const dir = hut('fault-after-commit');
    const named = new Map([['INDEX.md', Buffer.from('# Index\n\nNew.\n')], ['policy.md', Buffer.from('# Policy\n\nNew.\n')]]);
    let thrown = false;
    const out = keepAgreed(dir, {
      named, witness: `v3:${'4'.repeat(64)}`, base: openAgreed(dir).id,
      onCall: (/** @type {number} */ _n, /** @type {string} */ what, /** @type {string} */ p) => {
        if (!thrown && what === 'read' && p.includes('/aside/') && p.includes('.o.INDEX.md')) { thrown = true; throw fault('EACCES'); }
      },
    });
    assert.equal(thrown, true);
    assert.equal(out.kind, 'kept; not placed', JSON.stringify(out));
    assert.deepEqual(out.notPlaced, [{ path: 'INDEX.md', reason: 'not written' }]);
    assert.equal(readFileSync(join(dir, 'policy.md'), 'utf8'), '# Policy\n\nNew.\n', 'the path after the fault was not placed');
    assert.equal(readdirSync(join(dir, '.base', 'pending')).length, 1, 'the intent went though a path is left');
    const fin = finishAgreed(dir, {});
    assert.equal(fin.kind, 'finished', JSON.stringify(fin));
    assert.equal(readFileSync(join(dir, 'INDEX.md'), 'utf8'), '# Index\n\nNew.\n');
    assert.deepEqual(readdirSync(join(dir, '.base', 'aside')), []);
  });

  await test('a finish that read K before a keep agreed does not place the bytes that keep replaced', () => {
    const dir = hut('finish-beside-keep');
    const steps = makeSteps(plainStore({ side: '.base' }));
    const port = () => new DiskPort(dir, {});
    const text = '# Policy\n\nThe new agreed text.\n';
    const F = initFinish({ who: 'F1' });
    const P = initKeep({ who: 'P1', named: new Map([['policy.md', Buffer.from(text)]]), witness: `v3:${'5'.repeat(64)}`, base: openAgreed(dir).id });
    const run = (/** @type {any} */ L, /** @type {any} */ fsPort, /** @type {(pc: string) => boolean} */ until) => {
      while (L.pc !== null && !until(L.pc)) L.pc = /** @type {any} */ (steps)[L.pc](L, fsPort);
    };
    const pf = port();
    const pp = port();
    run(F, pf, (pc) => pc === 'rfCheck');
    run(P, pp, (pc) => pc === 'pCmp');
    assert.equal(existsSync(join(dir, 'policy.md')), false, 'the keep has not moved the file aside yet');
    run(F, pf, () => false);
    run(P, pp, () => false);
    const out = /** @type {{ kind?: string } | undefined} */ (/** @type {Record<string, unknown>} */ (P).out);
    assert.equal(out?.kind, 'kept', JSON.stringify(out));
    assert.equal(readFileSync(join(dir, 'policy.md'), 'utf8'), text);
    assert.deepEqual(readdirSync(join(dir, '.base', 'aside')), []);
  });

  await test('a file deleted during a keep is left absent, changed during keep, and is not written back', () => {
    const dir = hut('deleted-during-keep');
    const out = keepAgreed(dir, {
      named: new Map([['policy.md', Buffer.from('# Policy\n\nGoodbye.\n')]]), witness: `v3:${'6'.repeat(64)}`, base: openAgreed(dir).id,
      onCall: (/** @type {number} */ _n, /** @type {string} */ what, /** @type {string} */ p) => { if (what === 'rename' && p.endsWith('-> .base/kept')) unlinkSync(join(dir, 'policy.md')); },
    });
    assert.equal(out.kind, 'kept; not placed', JSON.stringify(out));
    assert.deepEqual(out.notPlaced, [{ path: 'policy.md', reason: 'changed during keep' }]);
    assert.equal(existsSync(join(dir, 'policy.md')), false);
    assert.deepEqual(readdirSync(join(dir, '.base', 'pending')), []);
  });

  await test('a lock whose text cannot be written is removed before the error leaves; the refusal of a lock prints its first line only', async () => {
    const dir = hut('lock-leak');
    const lock = join(dir, '.base', 'kept.lock');
    const writeSync = fs.writeSync;
    let failed = false;
    await assert.rejects(withFs({
      writeSync: (/** @type {any[]} */ ...a) => {
        if (!failed && typeof a[1] === 'string' && a[1].includes('"token"')) { failed = true; throw fault('ENOSPC'); }
        return /** @type {any} */ (writeSync)(...a);
      },
    }, () => holdAgreed(dir, { timeLimit: 0 })), (/** @type {any} */ e) => e.code === 'ENOSPC');
    assert.equal(failed, true);
    assert.equal(existsSync(lock), false, 'an empty lock was left');
    releaseWriteLock(await holdAgreed(dir, { timeLimit: 0 }));

    writeFileSync(lock, '{"previous":null,"witness":"v3:x"}\n{"path":"secret-name.md","sha256":"00","size":1}\n');
    writeFileSync(join(dir, 'policy.md'), '# Edited\n');
    const shown = call(['-C', dir, 'change', '--only', 'policy.md']);
    const refused = call(['-C', dir, 'keep', shown.result.witness, '--only', 'policy.md'], { env: { BASE_CONFIG: shortLock } });
    assert.deepEqual(refusalOf(refused), ['R05', 'busy']);
    assert.equal(refused.refusal.argument.includes('secret-name.md'), false, refused.refusal.argument);
    assert.equal(refused.refusal.argument.includes('\n'), false);
  });

  await test('check names an agreed object whose bytes are not those of its digest', () => {
    const dir = hut('audit-digest');
    const sha = sha256Hex(readFileSync(join(dir, 'policy.md')));
    assert.deepEqual(call(['-C', dir, 'check']).result.store_audit.missing_objects, []);
    writeFileSync(join(dir, '.base', 'objects', sha), '');
    assert.ok(call(['-C', dir, 'check']).result.store_audit.missing_objects.includes(sha));
  });

  await test('the leftovers of a run record are removed only by the holder of the lock', async () => {
    const dir = hut('run-leftovers');
    const record = join(dir, '.base', 'run');
    mkdirSync(join(record, 'f'), { recursive: true });
    writeFileSync(join(record, 'f', '0'), 'half-written record\n');
    writeFileSync(join(dir, '.base', 'kept.lock'), '{"call":"run t"}\n');
    await assert.rejects(finishRun(dir, { timeLimits: { lock: 0, rename: 1 } }), (/** @type {any} */ e) => e instanceof RefusalError && e.refusalCause === 'busy');
    assert.equal(existsSync(join(record, 'f', '0')), true, 'the record of a run that is writing it was removed');
    rmSync(join(dir, '.base', 'kept.lock'));
    assert.equal(await finishRun(dir, { timeLimits: { lock: 0, rename: 1 } }), null);
    assert.equal(existsSync(record), false);
  });

  await test('a run record whose removal stops half way is no record: the next call removes what is left and is not refused', async () => {
    const dir = hut('run-half-removed');
    const record = join(dir, '.base', 'run');
    const run = await openRun(dir, { tool: 't', timeLimits: { lock: 0, rename: 1 } });
    const files = readdirSync(join(record, 'f'));
    assert.ok(existsSync(join(record, 'pending.json')) && files.length > 0, 'the run wrote no record to remove');
    const { rmSync: remove } = fs;
    // The removal of the folder takes one file of the record, then is refused, as by a program that holds another open.
    const closed = await withFs({
      rmSync: (/** @type {string} */ path, /** @type {any} */ options) => {
        if (path !== record) return remove(path, options);
        remove(join(record, 'f', files[0]));
        throw fault('EPERM');
      },
    }, () => closeRun(run, { timeLimits: { lock: 0, rename: 1 } }));
    assert.equal(closed.recordLeft, true);
    assert.deepEqual([existsSync(join(record, 'f')), existsSync(join(record, 'pending.json'))], [true, false], 'the files of the record went before its list');
    assert.equal(await finishRun(dir, { timeLimits: { lock: 0, rename: 1 } }), null);
    assert.equal(existsSync(record), false);
  });

  await test('the drop witness binds the bytes of a waiting file: a text written since the print is not dropped', () => {
    const dir = hut('drop-proposal');
    const waiting = join(dir, '.proposed', 'note.md.txt');
    mkdirSync(join(dir, '.proposed'), { recursive: true });
    writeFileSync(waiting, 'the text the print listed\n');
    const plan = call(['-C', dir, 'undo', '--drop', '2999-01-01']);
    assert.deepEqual(plan.result.would_drop.proposals, ['.proposed/note.md.txt']);
    writeFileSync(waiting, 'a text no print listed\n');
    const refused = call(['-C', dir, 'undo', '--drop', '2999-01-01', '--expect', plan.result.witness]);
    assert.deepEqual(refusalOf(refused), ['R05', 'changed since shown'], JSON.stringify(refused));
    assert.equal(readFileSync(waiting, 'utf8'), 'a text no print listed\n');
  });

  await test('keep --set-aside moves a conflict copy of the pointer and nothing else; a server refuses it', async () => {
    const dir = hut('set-aside');
    mkdirSync(join(dir, '.base', 'run'));
    writeFileSync(join(dir, '.base', 'run', 'pending.json'), '{"tool":"t"}\n');
    writeFileSync(join(dir, '.base', 'kept.lock.tmp.1-a'), 'x\n');
    for (const name of ['run', 'kept.lock.tmp.1-a', 'met.jsonl']) {
      const refused = call(['-C', dir, 'keep', '--set-aside', name]);
      assert.deepEqual(refusalOf(refused), ['R05', 'no such target'], `${name}: ${JSON.stringify(refused)}`);
    }
    assert.equal(existsSync(join(dir, '.base', 'run', 'pending.json')), true);
    assert.ok(call(['-C', dir, 'check']).state.includes('placing-incomplete') || JSON.stringify(call(['-C', dir, 'check']).head).includes('placing-incomplete'));
    writeFileSync(join(dir, '.base', 'kept (conflicted copy)'), readFileSync(join(dir, '.base', 'kept')));
    assert.equal(call(['-C', dir, 'keep', '--set-aside', 'kept (conflicted copy)']).result?.outcome, 'set aside');
    const state = { sourceKind: 'disk', rootDir: dir, ref: { raw: 'disk' } };
    await assert.rejects(opKeep(state, { set_aside: 'kept (2)' }, { door: { write: true }, config: {} }), (/** @type {any} */ e) => e instanceof RefusalError && e.code === 'R05' && e.refusalCause === 'not through the server');
  });

  await test('a writing call removes the temporary files a stopped call left, once no call can still be writing them', () => {
    const dir = hut('left-temps');
    const old = join(dir, '.base', 'objects', 'tmp.1-aaaaaaaa.0');
    const oldLock = join(dir, '.base', 'kept.lock.tmp.1-aaaaaaaa');
    const young = join(dir, '.base', 'objects', 'tmp.2-bbbbbbbb.0');
    for (const f of [old, oldLock, young]) writeFileSync(f, 'left\n');
    const twoHoursAgo = new Date(Date.now() - 2 * 3_600_000);
    for (const f of [old, oldLock]) utimesSync(f, twoHoursAgo, twoHoursAgo);
    assert.equal(finishAgreed(dir, {}).kind, 'nothing');
    assert.deepEqual([existsSync(old), existsSync(oldLock), existsSync(young)], [false, false, true]);
  });

  await test('a file put back or kept after a tool is flushed before its name is given', { holds: ['C03'] }, async () => {
    const dir = hut('return-flush');
    const before = snapshot(dir);
    writeFileSync(join(dir, 'AGENTS.md'), 'written by the tool\n');
    writeFileSync(join(dir, '.base', 'kept'), 'rewritten by the tool\n');
    /** @type {string[]} */
    const acts = [];
    const { fsyncSync, linkSync, renameSync } = fs;
    const rows = await withFs({
      fsyncSync: (/** @type {any[]} */ ...a) => {
        acts.push('fsync');
        return /** @type {any} */ (fsyncSync)(...a);
      },
      linkSync: (/** @type {any[]} */ ...a) => {
        if (String(a[1]).includes('.proposed')) acts.push('link .proposed');
        return /** @type {any} */ (linkSync)(...a);
      },
      renameSync: (/** @type {any[]} */ ...a) => {
        if (String(a[1]).endsWith(join('.base', 'kept'))) acts.push('rename kept');
        return /** @type {any} */ (renameSync)(...a);
      },
    }, () => settleWrites(dir, before, snapshot(dir), { timeLimits: { lock: 1, rename: 1 } }));
    assert.ok(rows.length >= 2, JSON.stringify(rows));
    for (const name of ['link .proposed', 'rename kept']) {
      const at = acts.indexOf(name);
      assert.ok(at > 0 && acts[at - 1] === 'fsync', `${name} was not preceded by a flush: ${acts.join(', ')}`);
    }
  });

  await test('the rename of an object that another program blocks for a moment is tried again', async () => {
    const dir = hut('object-rename-blocked');
    const { renameSync } = fs;
    let blocked = 0;
    const out = await withFs({
      renameSync: (/** @type {any[]} */ ...a) => {
        if (blocked === 0 && String(a[1]).includes(join('.base', 'objects'))) { blocked++; throw fault('EBUSY'); }
        return /** @type {any} */ (renameSync)(...a);
      },
    }, () => keepAgreed(dir, { named: new Map([['policy.md', Buffer.from('# Policy\n\nBlocked once.\n')]]), witness: `v3:${'7'.repeat(64)}`, base: openAgreed(dir).id }));
    assert.equal(blocked, 1);
    assert.equal(out.kind, 'kept', JSON.stringify(out));
  });

  /** Run one keep placing `sub/race.md` while swapping `sub/` to a symlink right before `pLinkNew`. */
  const playParentLinkSwap = (/** @type {string} */ label, /** @type {((outsideFile: string, outsideDir: string) => void) | null} */ betweenLinkAndReal) => {
    const dir = hut(`link-race-${label}`);
    mkdirSync(join(dir, 'sub'));
    const outsideDir = join(work, `outside-${label}`);
    mkdirSync(outsideDir);
    const outsideFile = join(outsideDir, 'race.md');
    const baseId = openAgreed(dir).id;
    const store = plainStore();
    const port = new DiskPort(dir, {});
    const steps = makeSteps(store);
    const bytes = Buffer.from('# Race\n\nPlaced through swapped parent.\n');
    /** @type {any} */
    const L = initKeep({ who: `R-${label}`, named: new Map([['sub/race.md', bytes]]), witness: `v3:${'8'.repeat(64)}`, base: baseId });
    let swapped = false;
    while (L.pc !== null) {
      if (L.pc === 'pLinkNew' && !swapped && L.pl?.p === 'sub/race.md') {
        rmSync(join(dir, 'sub'), { recursive: true, force: true });
        symlinkSync(outsideDir, join(dir, 'sub'));
        swapped = true;
      }
      if (L.pc === 'pReal' && swapped && betweenLinkAndReal) betweenLinkAndReal(outsideFile, outsideDir);
      L.pc = /** @type {any} */ (steps)[L.pc](L, port);
    }
    return { out: L.out, outsideFile, outsideDir };
  };

  await test('a parent symlink swapped between check and link removes the outside file when proven identical, and reports left there when removal fails or another file stands there', () => {
    const a = playParentLinkSwap('removed', null);
    assert.equal(existsSync(a.outsideFile), false, 'outside file written through swapped symlink must be removed');
    assert.deepEqual(a.out.notPlaced, [{ path: 'sub/race.md', reason: `link on the path, written at ${a.outsideFile} and removed` }]);

    const b = playParentLinkSwap('other-file', (outsideFile) => {
      unlinkSync(outsideFile);
      writeFileSync(outsideFile, '# Someone else\n');
    });
    assert.equal(readFileSync(b.outsideFile, 'utf8'), '# Someone else\n', 'another file at the outside path must never be removed');
    assert.deepEqual(b.out.notPlaced, [{ path: 'sub/race.md', reason: `link on the path, written at ${b.outsideFile} and left there` }]);

    if (process.platform !== 'win32' && process.getuid?.() !== 0) {
      const c = playParentLinkSwap('cant-unlink', (_outsideFile, outsideDir) => chmodSync(outsideDir, 0o555));
      try {
        assert.equal(existsSync(c.outsideFile), true);
        assert.deepEqual(c.out.notPlaced, [{ path: 'sub/race.md', reason: `link on the path, written at ${c.outsideFile} and left there` }]);
      } finally {
        chmodSync(c.outsideDir, 0o755);
      }
    }
  });

  await test('an outside parent directory swapped to a symlink between proof and unlink leaves the target untouched and reports left there', async () => {
    const victimDir = join(work, 'outside-victim');
    mkdirSync(victimDir);
    const victimFile = join(victimDir, 'race.md');
    writeFileSync(victimFile, '# Untouched victim\n');
    const { lstatSync } = fs;
    let outStats = 0;
    const d = await withFs({
      lstatSync: (/** @type {any[]} */ ...a) => {
        const res = /** @type {any} */ (lstatSync)(...a);
        if (String(a[0]).endsWith(join('outside-parent-swap', 'race.md')) && ++outStats === 2) {
          const outDir = join(work, 'outside-parent-swap');
          rmSync(outDir, { recursive: true, force: true });
          symlinkSync(victimDir, outDir);
        }
        return res;
      },
    }, () => playParentLinkSwap('parent-swap', null));
    assert.equal(readFileSync(victimFile, 'utf8'), '# Untouched victim\n', 'a parent symlink swapped before unlink must never remove another file');
    assert.deepEqual(d.out.notPlaced, [{ path: 'sub/race.md', reason: `link on the path, written at ${d.outsideFile} and left there` }]);
  });

  await test('a slower call that puts the replaced text back while a keep places its own does not win the path', () => {
    const dir = hut('slow-placer');
    const before = readFileSync(join(dir, 'policy.md'));
    let links = 0;
    const out = keepAgreed(dir, {
      named: new Map([['policy.md', Buffer.from('# The later agreement\n')]]), witness: `v3:${sha256Hex('slow placer')}`, base: openAgreed(dir).id,
      onCall: (/** @type {number} */ _n, /** @type {string} */ what, /** @type {string} */ p) => { if (what === 'link' && p.endsWith(' -> policy.md') && links++ === 0) writeFileSync(join(dir, 'policy.md'), before); },
    });
    assert.ok(links > 1, 'the routine did not place the path again');
    assert.equal(out.kind, 'kept', JSON.stringify(out));
    assert.equal(readFileSync(join(dir, 'policy.md'), 'utf8'), '# The later agreement\n');
    assert.deepEqual(readdirSync(join(dir, '.base', 'aside')), []);
  });

  await test('two names of one save left aside by a crash both go to the undone store, and no placing stays pending', () => {
    const dir = hut('two-names');
    const aside = join(dir, '.base', 'aside');
    mkdirSync(aside, { recursive: true });
    const tag = sha256Hex('two names').slice(0, 16);
    writeFileSync(join(aside, `${tag}.p1.o.policy.md`), '# A save\n');
    fs.linkSync(join(aside, `${tag}.p1.o.policy.md`), join(aside, `${tag}.p1x.o.policy.md`));
    finishAgreed(dir);
    assert.deepEqual(readdirSync(aside), []);
    assert.equal(readFileSync(join(dir, '.base', 'undone', 'objects', sha256Hex('# A save\n')), 'utf8'), '# A save\n');
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}
finish();
