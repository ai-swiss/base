#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Versions of git (`test/cases/git-versions.mjs`): above the newest version played, every answer carries the remark `git-newer-than-tested`; at that version, none does.","fr":"Versions de git (`test/cases/git-versions.mjs`): au-delà de la version la plus récente jouée, chaque réponse porte la remarque `git-newer-than-tested`; à cette version, aucune."}}
// The versions of git (Part 1, I.3.5; data/platforms.tsv): above the newest version the matrix played (the row
// `git tested`), every answer under the git binding carries the remark `git-newer-than-tested` with the version; the
// newest played version gives none. The version is told by a stand-in git, first on PATH, that answers `version` and
// passes every other call to the real git. What each version of the row does is the matrix's
// (scripts/git-matrix/matrix.mjs), which plays them in containers.
//
//   node test/cases/git-versions.mjs

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { newerThanTested, olderThan, platforms } from '../../src/core/agreed.mjs';
import { resolveProgram } from '../../src/core/programs.mjs';
import { REPO_ROOT, createSuite, git, useHermeticGit } from '../lib/harness.mjs';
import { shellWord } from '../../scripts/lib/shell.mjs';

useHermeticGit();
const NO_SHELL = 'the stand-in git is a shell script, which Windows does not run';
const { test, finish, skip } = createSuite({
  summary: 'GIT VERSIONS',
  source: new URL(import.meta.url),
  declares: /^await test\(/gm,
  allowedSkips: [NO_SHELL],
});

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const RULE = '.#standard-evening-dinner-timing';
const REMARK = 'git-newer-than-tested';

/** @type {string[]} */
const dirs = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
function fresh() {
  const d = mkdtempSync(join(tmpdir(), 'base-git-versions-'));
  dirs.push(d);
  return realpathSync(d);
}

/** The versions of the row `git tested`, as data/platforms.tsv lists them. */
const tested = () => {
  const row = platforms().find((/** @type {Record<string, string>} */ r) => r.kind === 'git' && r.name === 'tested');
  assert.ok(row, 'data/platforms.tsv has no row git tested');
  return row.value.split(' ');
};
const newest = () => tested().reduce((/** @type {string} */ a, /** @type {string} */ b) => (olderThan(a, b) ? b : a));
/** The version one step above `v` in the part `i` (0 major, 1 minor, 2 patch). @param {string} v @param {number} i */
const above = (v, i) => v.split('.').map((x, j) => {
  if (j < i) return x;
  return j === i ? String(Number(x) + 1) : '0';
}).join('.');

/** A folder holding a stand-in git that answers `version` with `v` and passes every other call to the real git. @param {string} v */
function standIn(v) {
  const real = resolveProgram('git').path;
  assert.ok(real, 'no git on PATH');
  const bin = fresh();
  const line = `git version ${v}`;
  writeFileSync(join(bin, 'git'), `#!/bin/sh\nfor a in "$@"; do last="$a"; done\nif [ "$last" = version ]; then echo ${shellWord(line)}; exit 0; fi\nexec ${shellWord(real)} "$@"\n`);
  chmodSync(join(bin, 'git'), 0o755);
  return bin;
}

/** The hut in a repository of its own, one commit made by the suite. */
function hutRepository() {
  const top = fresh();
  cpSync(HUT, top, { recursive: true });
  git(top, 'init', '-q', '-b', 'main');
  git(top, 'add', '-A');
  git(top, 'commit', '-q', '-m', 'the hut');
  return top;
}

/** A call of the program from its source, with `bin` first on PATH; its envelope. @param {string} bin @param {string} dir @param {string[]} args */
function base(bin, dir, args) {
  const r = spawnSync(process.execPath, [CLI, '--json', '-C', dir, ...args], { encoding: 'utf8', timeout: 120000, env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` } });
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`base ${args.join(' ')} gave no envelope (exit ${r.status}): ${(r.stdout + r.stderr).slice(0, 400)}`);
  }
}
/** The arguments of the remark in an answer, or null where it has none. @param {any} answer */
const remarkOf = (answer) => (answer.head ?? []).find((/** @type {any} */ h) => h.id === REMARK)?.arguments ?? null;

await test('newerThanTested: a version is newer than tested exactly when it is newer than every version of the row git tested', () => {
  const row = tested();
  for (const v of row) assert.equal(newerThanTested(v), false, `${v} is a version of the row`);
  for (let i = 0; i < 3; i++) assert.equal(newerThanTested(above(newest(), i)), true, `${above(newest(), i)} is above the newest, ${newest()}`);
  for (let major = 1; major <= 3; major++) {
    for (let minor = 0; minor <= 70; minor++) {
      for (let patch = 0; patch <= 3; patch++) {
        const v = `${major}.${minor}.${patch}`;
        assert.equal(newerThanTested(v), row.every((/** @type {string} */ t) => olderThan(t, v)), v);
      }
    }
  }
});

await test('a git newer than the newest tested version: every answer under the git binding carries the remark git-newer-than-tested with the version', () => {
  if (process.platform === 'win32') return skip(NO_SHELL);
  for (const v of [above(newest(), 2), '9.99.0']) {
    const bin = standIn(v);
    const top = hutRepository();
    const shown = base(bin, top, ['change']);
    assert.equal(shown.exit, 0, JSON.stringify(shown.refusal));
    assert.deepEqual(remarkOf(shown), [v], `change under git ${v}: ${JSON.stringify(shown.head)}`);
    const kept = base(bin, top, ['keep', shown.result.witness]);
    assert.equal(kept.result?.outcome, 'kept', JSON.stringify(kept.refusal ?? kept.result));
    assert.deepEqual(remarkOf(kept), [v], `keep under git ${v}: ${JSON.stringify(kept.head)}`);
    for (const args of [['find', 'deposit'], ['check'], ['why', RULE]]) {
      const a = base(bin, top, args);
      assert.equal(a.exit, 0, `${args.join(' ')}: ${JSON.stringify(a.refusal)}`);
      assert.deepEqual(remarkOf(a), [v], `${args[0]} under git ${v}: ${JSON.stringify(a.head)}`);
    }
    const reception = join(top, 'reception', 'AGENTS.md');
    writeFileSync(reception, `${readFileSync(reception, 'utf8')}\nA line to undo.\n`);
    const again = base(bin, top, ['change', '--only', 'reception/AGENTS.md']);
    const back = base(bin, top, ['undo', again.result.witness, '--only', 'reception/AGENTS.md']);
    assert.equal(back.result?.outcome, 'returned', JSON.stringify(back.refusal ?? back.result));
    assert.deepEqual(remarkOf(back), [v], `undo under git ${v}: ${JSON.stringify(back.head)}`);
  }
});

await test('the newest tested version of git gives no remark git-newer-than-tested', () => {
  if (process.platform === 'win32') return skip(NO_SHELL);
  const bin = standIn(newest());
  const top = hutRepository();
  const shown = base(bin, top, ['change']);
  assert.equal(shown.exit, 0, JSON.stringify(shown.refusal));
  assert.equal(remarkOf(shown), null, JSON.stringify(shown.head));
  const kept = base(bin, top, ['keep', shown.result.witness]);
  assert.equal(remarkOf(kept), null, JSON.stringify(kept.head));
  assert.equal(remarkOf(base(bin, top, ['find', 'deposit'])), null);
});

finish();
