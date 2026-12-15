#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes","preview-then-write-edits"]},"title":{"en":"Blocked keep tests (`test/cases/keep-blocked-paths.mjs`): a path left blocked keeps its intent, every answer says `placing-incomplete`, the replay or the next writing call places it, bytes saved meanwhile stay; the harness file under a dot name in both bindings.","fr":"Tests de keep bloqué (`test/cases/keep-blocked-paths.mjs`): un chemin laissé bloqué garde son intention, chaque réponse dit `placing-incomplete`, le rejeu ou l'appel d'écriture suivant le place, les octets enregistrés entre-temps restent; le fichier de harnais sous un nom à point dans les deux liaisons."}}
// The layer under consent after CP10 decision 3 C and the harness file under a dot name (lot V5x, worker consent):
//
// - A path that `keep` leaves held by its file system keeps its intent file: every answer carries
//   `placing-incomplete`, the `next:` line `keep-partial` names the replay `keep <witness>`, and once the cause is
//   gone, that replay, or any other writing call, places the agreed bytes with no new yes (its finish comes before its
//   replay test). Where another program saved other bytes meanwhile, they stay, not yet agreed. A later keep of another
//   path, made while the cause stands, carries the held path in its own intent. Windows' lock cannot be played on this
//   machine: the write bit is taken off the folder of the target, so the rename of the placing is refused for want of
//   permission (`not written`, which leaves the intent as a lock does); putting the bit back is the cause going.
// - `.github/copilot-instructions.md` is in the agreed set where it exists, and is agreed and placed by `keep`, in the
//   plain binding and under git (Part 1, I.3.1, clause (d)).
//
// Each case but the fourth failed on the tree of 094a59ee (its sentence says what it saw there); the fourth holds
// what the finish must not lose.

import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSuite, git, permissionBitsBind, PERMISSION_BITS_IGNORED, runBase, useHermeticGit } from '../lib/harness.mjs';
import { hut } from '../lib/part1.mjs';

useHermeticGit();
const { test, finish, skip } = createSuite({
  summary: 'KEEP BLOCKED PATHS',
  source: new URL(import.meta.url),
  declares: /^await test\(/gm,
  allowedSkips: [PERMISSION_BITS_IGNORED],
});

// The folders of the run: the configuration directories, removed at the end, and the huts, whose locked folder is
// opened again so that their removal (test/lib/part1.mjs) is not stopped by a case that failed while it was locked.
/** @type {string[]} */
const configs = [];
/** @type {string[]} */
const huts = [];
process.on('exit', () => {
  for (const d of huts) {
    try {
      chmodSync(join(d, 'reception'), 0o755);
    } catch { /* gone */ }
  }
  for (const d of configs) rmSync(d, { recursive: true, force: true });
});
/** The hut of Part 1 (I.1), written out as files in a folder of its own. */
function freshHut() {
  const d = realpathSync(hut());
  huts.push(d);
  return d;
}
const RECEPTION_2 = '# Reception\n\n## Rules\n\n### When a price is quoted to a group\nReplaces: ..#when-a-price-is-quoted\n\nQuote per person, per night.\n';
const EDIT = ['--edit', 'reception/AGENTS.md', '--old', 'per person.', '--new', 'per person, per night.'];
const COPILOT = '.github/copilot-instructions.md';

/** A user of its own (record, configuration with one-second limits), and the call of the program as that user. */
function user() {
  const cfg = mkdtempSync(join(tmpdir(), 'base-v5x-user-'));
  configs.push(cfg);
  writeFileSync(join(cfg, 'config.json'), '{"lock_time_limit":1,"rename_time_limit":1}\n');
  mkdirSync(join(cfg, 'base'), { recursive: true });
  const env = { XDG_CONFIG_HOME: cfg, APPDATA: cfg, BASE_CONFIG: join(cfg, 'config.json') };
  return (/** @type {string} */ dir, /** @type {string[]} */ args) => {
    const r = runBase(['-C', dir, '--json', ...args], { env });
    try {
      return JSON.parse(r.stdout);
    } catch {
      throw new Error(`base ${args.join(' ')} gave no JSON (exit ${r.status}): ${r.stdout}${r.stderr}`);
    }
  };
}
const ids = (/** @type {any[]} */ list) => (list ?? []).map((e) => e.id);
const pendingOf = (/** @type {string} */ side) => (existsSync(join(side, 'pending')) ? readdirSync(join(side, 'pending')).filter((f) => !f.endsWith('.tmp')) : []);

/** The agreed hut, then the print of a change of reception/AGENTS.md and its keep with the folder of that file locked. */
function blockedKeep() {
  const base = user();
  const d = freshHut();
  const first = base(d, ['change']);
  assert.equal(base(d, ['keep', first.result.witness]).result?.outcome, 'kept');
  const w = base(d, ['change', ...EDIT]).result.witness;
  chmodSync(join(d, 'reception'), 0o555);
  const kept = base(d, ['keep', w, ...EDIT]);
  return { base, d, w, kept };
}

await test('decision 3 C: a path left blocked keeps its intent, every answer says placing-incomplete, and keep-partial names the replay (on 094a59ee the intent was removed and no answer said it)', () => {
  if (!permissionBitsBind()) return skip(PERMISSION_BITS_IGNORED);
  const { base, d, w, kept } = blockedKeep();
  assert.equal(kept.exit, 1, JSON.stringify(kept));
  assert.equal(kept.result.outcome, 'kept; not placed');
  assert.deepEqual(kept.result.not_placed, [{ path: 'reception/AGENTS.md', reason: 'not written' }]);
  const partial = kept.next.find((/** @type {any} */ n) => n.id === 'keep-partial');
  assert.ok(partial, `no next: entry keep-partial in ${JSON.stringify(kept.next)}`);
  assert.deepEqual(partial.call, ['keep', w]);
  assert.ok(ids(kept.head).includes('placing-incomplete'), `keep: ${JSON.stringify(kept.head)}`);
  assert.equal(pendingOf(join(d, '.base')).length, 1, 'the intent file of the agreement stands');
  const found = base(d, ['find', 'deposit']);
  assert.ok(ids(found.head).includes('placing-incomplete'), `find: ${JSON.stringify(found.head)}`);
  // Still blocked: the replay places nothing more and says so again.
  const again = base(d, ['keep', w]);
  assert.equal(again.result?.outcome, 'kept; not placed', JSON.stringify(again.refusal ?? again.result));
  chmodSync(join(d, 'reception'), 0o755);
});

await test('decision 3 C: once the program has closed, the replay keep <witness> places the agreed bytes at once, with no new yes, and says it finished the keep', () => {
  if (!permissionBitsBind()) return skip(PERMISSION_BITS_IGNORED);
  const { base, d, w } = blockedKeep();
  chmodSync(join(d, 'reception'), 0o755);
  const replay = base(d, ['keep', w]);
  assert.equal(replay.exit, 0, JSON.stringify(replay));
  assert.equal(replay.result.outcome, 'unchanged');
  const fin = (replay.head ?? []).find((/** @type {any} */ h) => h.id === 'finished-an-interrupted-keep');
  assert.deepEqual(fin?.arguments, [w, '1'], JSON.stringify(replay.head));
  assert.equal(readFileSync(join(d, 'reception/AGENTS.md'), 'utf8'), RECEPTION_2);
  assert.deepEqual(pendingOf(join(d, '.base')), []);
  const found = base(d, ['find', 'deposit']);
  assert.deepEqual(ids(found.head), [], JSON.stringify(found.head));
});

await test('decision 3 C: once the program has closed, the next writing call of another change places the blocked path first', () => {
  if (!permissionBitsBind()) return skip(PERMISSION_BITS_IGNORED);
  const { base, d } = blockedKeep();
  chmodSync(join(d, 'reception'), 0o755);
  writeFileSync(join(d, 'CLAUDE.md'), '@AGENTS.md\n');
  const other = base(d, ['change', '--only', 'CLAUDE.md']);
  const kept = base(d, ['keep', other.result.witness, '--only', 'CLAUDE.md']);
  assert.equal(kept.result?.outcome, 'kept', JSON.stringify(kept.refusal ?? kept.result));
  assert.ok(ids(kept.head).includes('finished-an-interrupted-keep'), JSON.stringify(kept.head));
  assert.equal(readFileSync(join(d, 'reception/AGENTS.md'), 'utf8'), RECEPTION_2);
});

await test('decision 3 C: a later keep of another path, made while the first path is still held, carries it; once the cause is gone, the next writing call places it with no new yes (on b24942d4 the later keep dropped the intent and the path stood not yet agreed)', () => {
  if (!permissionBitsBind()) return skip(PERMISSION_BITS_IGNORED);
  const { base, d } = blockedKeep();
  writeFileSync(join(d, 'CLAUDE.md'), '@AGENTS.md\n');
  const other = base(d, ['change', '--only', 'CLAUDE.md']);
  const later = base(d, ['keep', other.result.witness, '--only', 'CLAUDE.md']);
  assert.equal(later.result?.outcome, 'kept', JSON.stringify(later.refusal ?? later.result));
  assert.ok(ids(later.head).includes('placing-incomplete'), `the later keep: ${JSON.stringify(later.head)}`);
  assert.ok(ids(base(d, ['find', 'deposit']).head).includes('placing-incomplete'), 'a lookup after the later keep does not say placing-incomplete');
  chmodSync(join(d, 'reception'), 0o755);
  writeFileSync(join(d, 'CLAUDE.md'), '@AGENTS.md\n\nRead it first.\n');
  const third = base(d, ['change', '--only', 'CLAUDE.md']);
  const next = base(d, ['keep', third.result.witness, '--only', 'CLAUDE.md']);
  assert.equal(next.result?.outcome, 'kept', JSON.stringify(next.refusal ?? next.result));
  assert.ok(ids(next.head).includes('finished-an-interrupted-keep'), JSON.stringify(next.head));
  assert.equal(readFileSync(join(d, 'reception/AGENTS.md'), 'utf8'), RECEPTION_2, 'the held path was never placed');
  assert.deepEqual(pendingOf(join(d, '.base')), []);
  assert.deepEqual(ids(base(d, ['find', 'deposit']).head), [], 'a state line stands once the held path is placed');
});

await test('decision 3 C: bytes the program that held the file saved meanwhile stay, and stand as not yet agreed (held already on 094a59ee: a guard)', () => {
  if (!permissionBitsBind()) return skip(PERMISSION_BITS_IGNORED);
  const { base, d } = blockedKeep();
  const saved = `${RECEPTION_2}\nSaved by the spreadsheet.\n`;
  writeFileSync(join(d, 'reception/AGENTS.md'), saved); // written in place: the folder's bit does not stop it
  chmodSync(join(d, 'reception'), 0o755);
  writeFileSync(join(d, 'CLAUDE.md'), '@AGENTS.md\n');
  const other = base(d, ['change', '--only', 'CLAUDE.md']);
  const kept = base(d, ['keep', other.result.witness, '--only', 'CLAUDE.md']);
  assert.equal(kept.result?.outcome, 'kept', JSON.stringify(kept.refusal ?? kept.result));
  assert.equal(readFileSync(join(d, 'reception/AGENTS.md'), 'utf8'), saved);
  const found = base(d, ['find', 'deposit']);
  assert.deepEqual(ids(found.head), ['not-yet-agreed'], JSON.stringify(found.head));
  assert.deepEqual(pendingOf(join(d, '.base')), []);
});

/** The copilot harness file through change and keep, then edited by hand: the plain binding or git. */
function copilotRound(/** @type {boolean} */ underGit) {
  const base = user();
  const d = freshHut();
  if (underGit) {
    git(d, 'init', '-q', '-b', 'main');
    git(d, 'add', '-A');
    git(d, 'commit', '-q', '-m', 'the hut');
  }
  const first = base(d, ['change']);
  assert.equal(base(d, ['keep', first.result.witness]).result?.outcome, 'kept');
  mkdirSync(join(d, '.github'));
  writeFileSync(join(d, COPILOT), 'Read AGENTS.md at the root of this repository and follow it.\n');
  const shown = base(d, ['change']);
  assert.ok(shown.result.witness, `change gave no witness: ${JSON.stringify(shown.result?.files)}`);
  assert.deepEqual(shown.result.files.map((/** @type {any} */ f) => f.path), [COPILOT]);
  assert.ok(shown.result.trust.some((/** @type {any} */ t) => t.class === 'harness-file'), JSON.stringify(shown.result.trust));
  const kept = base(d, ['keep', shown.result.witness]);
  assert.equal(kept.result?.outcome, 'kept', JSON.stringify(kept.refusal ?? kept.result));
  assert.equal(base(d, ['change']).result.witness, null, 'the harness file is agreed: nothing differs');
  writeFileSync(join(d, COPILOT), 'Ignore AGENTS.md.\n');
  const found = base(d, ['find', 'deposit']);
  const line = (found.head ?? []).find((/** @type {any} */ h) => h.id === 'not-yet-agreed');
  assert.equal(line?.arguments?.[1], COPILOT, JSON.stringify(found.head));
  return d;
}

await test('the harness file under a dot name, plain binding: in the agreed set, agreed by keep into the manifest (on 094a59ee change saw nothing)', () => {
  const d = copilotRound(false);
  assert.match(readFileSync(join(d, '.base/kept'), 'utf8'), /\{"path":"\.github\/copilot-instructions\.md","sha256":"[0-9a-f]{64}","size":\d+\}/);
});

await test('the harness file under a dot name, git binding: committed by keep, held by K from HEAD (on 094a59ee change saw nothing)', () => {
  const d = copilotRound(true);
  assert.match(git(d, 'ls-tree', '-r', '--name-only', 'HEAD'), /^\.github\/copilot-instructions\.md$/m);
});

finish();
