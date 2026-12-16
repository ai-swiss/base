#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"The undone store (`test/cases/undone-purge.mjs`): no entry leaves it but by `undo --drop`, and `undo --drop` loses no entry that a `keep` makes while it runs.","fr":"Le magasin des annulations (`test/cases/undone-purge.mjs`): aucune entrée n'en sort autrement que par `undo --drop`, et `undo --drop` ne perd aucune entrée qu'un `keep` écrit pendant qu'il tourne."}}
// The undone store on the real file system (Part 1, I.3.8 and I.5.9): no entry leaves it but by `undo --drop`, in
// either binding, whatever the clock says; and `undo --drop` loses no entry that a writing call makes while it runs:
// the same bytes moved to the undone store again (the line appended, then the object renamed into place), or a line
// appended to the day it rewrites, keep their line and their object, whatever call of the drop they come before. The
// writer is played between two calls of the file system: `node:fs` is wrapped for the time of one drop, and the k-th
// call that the drop makes runs the writer first, for every k until the drop makes fewer calls.
//
//   node test/cases/undone-purge.mjs

import assert from 'node:assert/strict';
import fs, { appendFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { dropUndoneEntries, sideStoreOf } from '../../src/core/agreed.mjs';
import { sha256 } from '../../src/core/consent.mjs';
import { REPO_ROOT, createSuite, git, runNode, useHermeticGit } from '../lib/harness.mjs';
import { hut } from '../lib/part1.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'UNDONE PURGE', source: new URL(import.meta.url), declares: /^await test\(/gm });

/** @type {string[]} */
const dirs = [];
process.on('exit', () => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const lineOf = (/** @type {string} */ path, /** @type {string} */ date, /** @type {Buffer} */ bytes) => `${JSON.stringify({ date, path, sha256: sha256(bytes), size: bytes.length, why: 'removed' })}\n`;

/** The calls of `node:fs` that touch the disk, the ones a purge is cut between. */
const CALLS = ['openSync', 'readdirSync', 'renameSync', 'unlinkSync', 'linkSync', 'lstatSync', 'fstatSync', 'fsyncSync'];
const real = Object.fromEntries(CALLS.map((c) => [c, /** @type {any} */ (fs)[c]]));

/**
 * Run `purge` with `writer` played just before its k-th call of the file system; the number of calls it made.
 * @param {() => any} purge @param {number} k @param {() => void} writer
 */
function cutAt(purge, k, writer) {
  let n = 0;
  for (const c of CALLS) {
    /** @type {any} */ (fs)[c] = (/** @type {any[]} */ ...a) => {
      if (++n === k) writer();
      return real[c](...a);
    };
  }
  syncBuiltinESMExports();
  try {
    return { result: purge(), calls: n };
  } finally {
    Object.assign(fs, real);
    syncBuiltinESMExports();
  }
}

/** A side store of a folder with no git, with the undone entries given: [path, date, bytes]. */
function storeWith(/** @type {Array<[string, string, Buffer]>} */ entries) {
  const root = mkdtempSync(join(tmpdir(), 'base-purge-'));
  dirs.push(root);
  const { side } = sideStoreOf(root);
  for (const d of ['', 'pending', 'aside', 'undone', 'undone/objects']) mkdirSync(join(side, d), { recursive: true });
  for (const [path, date, bytes] of entries) {
    appendFileSync(join(side, 'undone', `${date.slice(0, 10)}.jsonl`), lineOf(path, date, bytes));
    writeFileSync(join(side, 'undone', 'objects', sha256(bytes)), bytes);
  }
  return { root, side };
}

/** A writing call that moves `bytes` to the undone store: its line, then its object renamed into place. */
const writerOf = (/** @type {string} */ side, /** @type {string} */ date, /** @type {Buffer} */ bytes) => () => {
  appendFileSync(join(side, 'undone', `${date.slice(0, 10)}.jsonl`), lineOf('j.md', date, bytes));
  const tmp = join(side, 'aside', 'writer.tmp');
  writeFileSync(tmp, bytes);
  real.renameSync(tmp, join(side, 'undone', 'objects', sha256(bytes)));
};

/** The lines of every day manifest, parsed; an object stands where `objects` says so. @param {string} side */
function entriesOf(side) {
  const undone = join(side, 'undone');
  const days = readdirSync(undone).filter((f) => f.endsWith('.jsonl'));
  const lines = days.flatMap((d) => readFileSync(join(undone, d), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const objects = new Set(readdirSync(join(undone, 'objects')));
  return { lines, objects, aside: readdirSync(join(side, 'aside')) };
}

/** The program of this tree, from its sources, as a user of its own; the answer as JSON. */
function base(/** @type {string} */ dir, /** @type {string[]} */ args) {
  const cfg = mkdtempSync(join(tmpdir(), 'base-purge-user-'));
  dirs.push(cfg);
  const r = runNode(join(REPO_ROOT, 'src', 'cli.mjs'), ['--json', '-C', dir, ...args], { env: { XDG_CONFIG_HOME: cfg, APPDATA: cfg } });
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`base ${args.join(' ')} gave no JSON (exit ${r.status}): ${r.stdout}${r.stderr} (node test/cases/undone-purge.mjs)`);
  }
}

/** A keep and an undo on a folder whose undone store holds entries ten years old: none of them leaves. */
function nothingLeaves(/** @type {boolean} */ underGit) {
    const d = hut();
    if (underGit) {
      git(d, 'init', '-q', '-b', 'main');
      git(d, 'add', '-A');
      git(d, 'commit', '-q', '-m', 'the hut');
    }
    const first = base(d, ['change']);
    assert.equal(base(d, ['keep', first.result.witness]).result?.outcome, 'kept');
    // Entries ten years older than any clock of this run: an automatic purge would drop them, by any rule of days.
    const { side } = sideStoreOf(d);
    mkdirSync(join(side, 'undone', 'objects'), { recursive: true });
    for (const [i, date] of ['2016-01-01T00:00:00.000Z', '2016-06-01T00:00:00.000Z'].entries()) {
      const bytes = Buffer.from(`Old bytes ${i}.\n`);
      appendFileSync(join(side, 'undone', `${date.slice(0, 10)}.jsonl`), lineOf(`old-${i}.md`, date, bytes));
      writeFileSync(join(side, 'undone', 'objects', sha256(bytes)), bytes);
    }
    writeFileSync(join(d, 'CLAUDE.md'), '@AGENTS.md\n');
    const shown = base(d, ['change', '--only', 'CLAUDE.md']);
    const kept = base(d, ['keep', shown.result.witness, '--only', 'CLAUDE.md']);
    assert.equal(kept.result?.outcome, 'kept', JSON.stringify(kept.refusal ?? kept.result));
    assert.equal(base(d, ['undo', shown.result.witness]).result?.outcome, 'unchanged');
    const listed = base(d, ['undo', '--list']).result.entries.map((/** @type {any} */ e) => e.path).sort();
    assert.deepEqual(listed, ['old-0.md', 'old-1.md'], 'an entry left the undone store without undo --drop');
    const said = base(d, ['check']).result.undone;
    assert.deepEqual([said.entries, said.oldest.path], [2, 'old-0.md'], `check: ${JSON.stringify(said)}`);
    const text = runNode(join(REPO_ROOT, 'src', 'cli.mjs'), ['-C', d, 'check'], { env: { XDG_CONFIG_HOME: dirs.at(-1), APPDATA: dirs.at(-1) } });
    assert.ok(text.status === 0 || text.status === 1, `check in the text form exits ${text.status}: ${text.stderr}`);
    assert.match(text.stdout, /^undone: 2 entries, \d+ bytes, oldest 2016-01-01T00:00:00\.000Z old-0\.md$/m, 'check in the text form does not say what the undone store holds');
    assert.ok(!Object.hasOwn(kept.result, 'dropped'), `keep still answers a member dropped: ${JSON.stringify(kept.result)}`);
}

await test('in the plain binding, keep and undo drop no entry of the undone store, however old it is, and keep answers no member dropped', () => nothingLeaves(false));

await test('under git, keep and undo drop no entry of the undone store, however old it is (on b24942d4: the entries older than 30 days left at the next keep)', () => nothingLeaves(true));

await test('undo --drop of the entries of a day that a keep appends to meanwhile, with the same bytes, loses neither the line nor the object of that keep, at any call it is cut before (on b24942d4: the day was written again from what it held before)', () => {
  const today = '2026-12-31T00:00:00.000Z';
  const other = Buffer.from('Other bytes.\n');
  let k = 1;
  for (;; k++) {
    const { root, side } = storeWith([['k.md', today, other]]);
    const { result, calls } = cutAt(() => dropUndoneEntries(root, [`k.md\0${today}`]), k, writerOf(side, today, other));
    if (calls < k) break;
    const e = entriesOf(side);
    const where = `cut before call ${k} of ${calls} (node test/cases/undone-purge.mjs)`;
    assert.equal(result, 1, `${where}: dropped ${result}, not the one entry shown`);
    assert.ok(e.lines.some((l) => l.path === 'j.md' && l.sha256 === sha256(other)), `${where}: the line appended meanwhile is gone`);
    assert.ok(e.objects.has(sha256(other)), `${where}: the object of the entry appended meanwhile is gone`);
    assert.ok(!e.lines.some((l) => l.path === 'k.md'), `${where}: the entry dropped stands`);
    assert.deepEqual(e.aside, [], `${where}: the purge left ${e.aside.join(', ')} aside`);
  }
  assert.ok(k > 10, `the purge made only ${k - 1} calls of the file system`);
});

finish();
