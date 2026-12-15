#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Placing routine tests (`test/cases/placing-routine.mjs`): a link that fails while placing puts the old bytes back under their name before anything set aside is removed; where the link back fails too, they stay in `aside/` and every answer says `placing-incomplete`; a keep left blocked, replayed with the same `--edits`, places the agreed bytes with no new yes.","fr":"Tests de la routine de placement (`test/cases/placing-routine.mjs`): un lien qui échoue pendant le placement remet les anciens octets sous leur nom avant que rien de ce qui a été mis de côté soit supprimé; si le lien de retour échoue aussi, ils restent dans `aside/` et chaque réponse dit `placing-incomplete`; un keep laissé bloqué, rejoué avec les mêmes `--edits`, place les octets acceptés sans nouveau oui."}}
// The placing routine when one of its steps fails (Part 1, I.5.8, steps 4 to 6 of the placing routine, and CP10
// decision 3 C), on the real file system:
//
// - A link of the new bytes that fails while the path is absent (a folder that cannot be written, a full volume)
//   puts the old bytes back under their name by link() before anything set aside is removed; the path is left
//   `not written`, the reason that names what the system answered, the intent of the agreement stays, and the next
//   writing call places it with no new yes. Where the link back fails too, the old bytes stay in `aside/` and every
//   answer says `placing-incomplete`. A module loaded before the program makes `link` fail as EACCES, since no volume
//   of this machine fails one link alone.
// - A keep whose placing is refused (the write bit is taken off the folder of the target, so its rename is refused:
//   `not written`), replayed once the folder can be written again with the same `--edits`, places the agreed bytes:
//   its finish comes before its replay and before D' is built.
//
// Each case failed on the tree it names (its sentence says what it saw there).

import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { BASE_BIN, createSuite, permissionBitsBind, PERMISSION_BITS_IGNORED, runBase, runNode, useHermeticGit } from '../lib/harness.mjs';
import { hut } from '../lib/part1.mjs';

useHermeticGit();
const { test, finish, skip } = createSuite({
  summary: 'PLACING ROUTINE',
  source: new URL(import.meta.url),
  declares: /^await test\(/gm,
  allowedSkips: [PERMISSION_BITS_IGNORED],
});

/** @type {string[]} */
const scratch = [];
process.on('exit', () => {
  for (const d of scratch) rmSync(d, { recursive: true, force: true });
});
function scratchDir() {
  const d = mkdtempSync(join(tmpdir(), 'base-vcfix-'));
  scratch.push(d);
  return d;
}

const RECEPTION = 'reception/AGENTS.md';
const OLD = 'Quote per person.';
const NEW = 'Quote per person, per night.';

/**
 * A user of its own (record, configuration with one-second limits) and the call of the program as that user; `faults`
 * makes `link` fail as EACCES for each [end of the source, end of the target] pair (an empty end matches any).
 */
function user() {
  const cfg = scratchDir();
  mkdirSync(join(cfg, 'base'), { recursive: true });
  writeFileSync(join(cfg, 'config.json'), '{"lock_time_limit":1,"rename_time_limit":1}\n');
  const faultModule = join(cfg, 'link-faults.mjs');
  writeFileSync(faultModule, [
    "import fs from 'node:fs';",
    "import { syncBuiltinESMExports } from 'node:module';",
    'const faults = JSON.parse(process.env.BASE_TEST_LINK_FAULTS);',
    "const slashed = (p) => String(p).replaceAll('\\\\', '/');",
    'const linkSync = fs.linkSync;',
    'fs.linkSync = (a, b) => {',
    "  if (faults.some(([from, to]) => slashed(a).endsWith(from) && slashed(b).endsWith(to))) throw Object.assign(new Error(`EACCES: permission denied, link '${a}'`), { code: 'EACCES', syscall: 'link' });",
    '  return linkSync(a, b);',
    '};',
    'syncBuiltinESMExports();',
  ].join('\n'));
  const env = { XDG_CONFIG_HOME: cfg, APPDATA: cfg, BASE_CONFIG: join(cfg, 'config.json') };
  return (/** @type {string} */ dir, /** @type {string[]} */ args, /** @type {{ input?: string, faults?: string[][] }} */ { input, faults } = {}) => {
    const call = ['--json', '-C', dir, ...args];
    const r = faults
      ? runNode('--import', [pathToFileURL(faultModule).href, BASE_BIN, ...call], { input, env: { ...env, BASE_TEST_LINK_FAULTS: JSON.stringify(faults) } })
      : runBase(call, { input, env });
    try {
      return JSON.parse(r.stdout);
    } catch {
      throw new Error(`base ${args.join(' ')} gave no JSON (exit ${r.status}): ${r.stdout}${r.stderr}`);
    }
  };
}
const asideOf = (/** @type {string} */ d) => (existsSync(join(d, '.base/aside')) ? readdirSync(join(d, '.base/aside')) : []);
const headIds = (/** @type {any} */ answer) => (answer.head ?? []).map((/** @type {any} */ h) => h.id);
const finishedLine = (/** @type {any} */ answer) => (answer.head ?? []).find((/** @type {any} */ h) => h.id === 'finished-an-interrupted-keep')?.arguments;

/** The agreed hut and the print of a change of reception/AGENTS.md given by a file with --put. */
function shownPut(/** @type {ReturnType<typeof user>} */ base) {
  const d = hut();
  const first = base(d, ['change']);
  assert.equal(base(d, ['keep', first.result.witness]).result?.outcome, 'kept');
  const before = readFileSync(join(d, RECEPTION), 'utf8');
  const text = before.replace(OLD, NEW);
  const file = join(scratchDir(), 'reception.txt');
  writeFileSync(file, text);
  const put = ['--put', `${RECEPTION}=${file}`];
  return { d, before, text, put, w: base(d, ['change', ...put]).result.witness };
}

await test('keep: a link that fails while placing puts the old bytes back under their name before anything set aside is removed; the path is left not written, and the next writing call places it (on b24942d4: the reason was blocked by another program, which no program caused)', () => {
  const base = user();
  const { d, before, text, put, w } = shownPut(base);
  const kept = base(d, ['keep', w, ...put], { faults: [['.n.reception%2FAGENTS.md', '/reception/AGENTS.md']] });
  assert.equal(kept.exit, 1, JSON.stringify(kept.refusal ?? kept.result));
  assert.equal(kept.result.outcome, 'kept; not placed');
  assert.deepEqual(kept.result.not_placed, [{ path: RECEPTION, reason: 'not written' }]);
  assert.ok(existsSync(join(d, RECEPTION)), 'the path whose link failed holds no bytes');
  assert.equal(readFileSync(join(d, RECEPTION), 'utf8'), before, 'the path whose link failed holds other bytes than its old ones');
  assert.deepEqual(asideOf(d), [], 'a byte of the keep stays aside');
  // The intent stays (decision 3 C): every answer says so, and the next writing call places the path with no new yes.
  assert.ok(headIds(base(d, ['check'])).includes('placing-incomplete'), 'check does not say placing-incomplete');
  const again = base(d, ['keep', w, ...put]);
  assert.equal(again.exit, 0, JSON.stringify(again.refusal ?? again.result));
  assert.equal(again.result.outcome, 'unchanged');
  assert.equal(readFileSync(join(d, RECEPTION), 'utf8'), text, 'the next writing call did not place the agreed text');
  assert.deepEqual(finishedLine(again), [w, '1'], JSON.stringify(again.head));
  assert.deepEqual(readdirSync(join(d, '.base/pending')), []);
  assert.deepEqual(asideOf(d), []);
});

await test('keep: where the link of the new bytes and the link back both fail, the old bytes stay in aside/, every answer says placing-incomplete, and the next writing call places the agreed bytes (on c851b708: the old bytes were removed)', () => {
  const base = user();
  const { d, before, text, put, w } = shownPut(base);
  const kept = base(d, ['keep', w, ...put], { faults: [['', '/reception/AGENTS.md']] });
  assert.equal(kept.result?.outcome, 'kept; not placed', JSON.stringify(kept.refusal ?? kept.result));
  assert.deepEqual(kept.result.not_placed, [{ path: RECEPTION, reason: 'not written' }]);
  const aside = asideOf(d);
  assert.equal(aside.length, 1, `aside/: ${aside.join(', ')}`);
  assert.equal(readFileSync(join(d, '.base/aside', aside[0]), 'utf8'), before, 'the old bytes are not kept aside');
  assert.ok(headIds(base(d, ['check'])).includes('placing-incomplete'), 'check does not say placing-incomplete');
  const again = base(d, ['keep', w, ...put]);
  assert.equal(again.result?.outcome, 'unchanged', JSON.stringify(again.refusal ?? again.result));
  assert.equal(readFileSync(join(d, RECEPTION), 'utf8'), text, 'the next writing call did not place the agreed text');
  assert.deepEqual(asideOf(d), []);
  assert.ok(!headIds(base(d, ['check'])).includes('placing-incomplete'), 'placing-incomplete stands after the finish');
});

await test('decision 3 C: a keep whose placing is refused for want of permission (not written), replayed with the same --edits once the folder can be written, places the agreed bytes with no new yes (on b24942d4: the reason was blocked by another program)', () => {
  if (!permissionBitsBind()) return skip(PERMISSION_BITS_IGNORED);
  const base = user();
  const d = hut();
  const first = base(d, ['change']);
  assert.equal(base(d, ['keep', first.result.witness]).result?.outcome, 'kept');
  const after = readFileSync(join(d, RECEPTION), 'utf8').replace(OLD, NEW);
  const edits = { input: `${JSON.stringify(['replace', RECEPTION, OLD, NEW])}\n` };
  const w = base(d, ['change', '--edits', '-'], edits).result.witness;
  chmodSync(join(d, 'reception'), 0o555);
  let blocked;
  try {
    blocked = base(d, ['keep', w, '--edits', '-'], edits);
  } finally {
    chmodSync(join(d, 'reception'), 0o755);
  }
  assert.equal(blocked.result?.outcome, 'kept; not placed', JSON.stringify(blocked.refusal ?? blocked.result));
  assert.deepEqual(blocked.result.not_placed, [{ path: RECEPTION, reason: 'not written' }]);
  const replay = base(d, ['keep', w, '--edits', '-'], edits);
  assert.equal(replay.refusal, null, JSON.stringify(replay.refusal));
  assert.equal(replay.result.outcome, 'unchanged');
  assert.equal(readFileSync(join(d, RECEPTION), 'utf8'), after, 'the replay did not place the agreed text');
  assert.deepEqual(finishedLine(replay), [w, '1'], JSON.stringify(replay.head));
});

finish();
