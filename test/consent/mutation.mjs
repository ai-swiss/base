// X207: Mechanical mutation testing across the write layer (`consent.mjs`, `plain.mjs`, `fsport.mjs`, `gitbind.mjs`,
// `agreed.mjs`, `undone.mjs`) and reader (`src/core/m/names.mjs`).
// Mutates an isolated temporary copy of the product modules (NEVER touches the working tree!) using the four fixed
// mechanical operators: (1) remove port call, (2) ignore return value, (3) swap adjacent calls, (4) invert comparison.

import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from '../lib/harness.mjs';

/** Fixed mechanical mutants across write-layer modules and reader strata, judged by real product tests/oracles. */
const MUTANTS = [
  {
    id: 'M1-remove-obj-verify',
    op: 'remove-call',
    file: 'src/core/consent.mjs',
    find: "if (store.readObject(fs, p, h) === null) return abort(L, 'not written', store.objPath(p, h), 'EIO');",
    replace: '/* mutant: removed objVerify check */',
    inlineOracle: "import assert from 'node:assert/strict'; import { initKeep, makeSteps, runSteps } from './src/core/consent.mjs'; import { plainStore } from './src/core/plain.mjs'; import { sha256Hex } from './src/core/hash.mjs'; import { MemFS } from './test/consent/memfs.mjs'; const fs = new MemFS(); fs.ensureSide('.base'); const badSha = sha256Hex(Buffer.from('A')); const origRead = fs.read.bind(fs); fs.read = (p) => (p === '.base/objects/' + badSha ? Buffer.from('CORRUPT') : origRead(p)); const out = runSteps(makeSteps(plainStore()), initKeep({ who: 'M', named: new Map([['a.md', Buffer.from('A')]]), witness: 'v3:' + '1'.repeat(64), base: 'none', tested: true }), fs); assert.equal(out.kind, 'refused');",
  },
  {
    id: 'M2-invert-cas-compare',
    op: 'invert-comparison',
    file: 'src/core/plain.mjs',
    find: "return store.pointerId(fs) === L.headId ? 'cRename' : 'cUnlock';",
    replace: "return store.pointerId(fs) !== L.headId ? 'cRename' : 'cUnlock';",
    suite: 'test/cases/write-path-verifier.mjs',
  },
  {
    id: 'M3-ignore-pTmp-write-return',
    op: 'ignore-return',
    file: 'src/core/consent.mjs',
    find: "if (badWrite(r)) {\n        L.np.push({ path: L.pl.p, reason: refusedWrite(r) });\n        return 'pDropTmp';\n      }",
    replace: '/* mutant: ignore pTmp badWrite */',
    suite: 'test/cases/write-path-faults.mjs',
  },
  {
    id: 'M4-remove-new-manifest-object',
    op: 'remove-call',
    file: 'src/core/plain.mjs',
    find: "return fs.exists(`${OBJ}/${L.newId}`) ? 'cLockWrite' : 'cNewMWrite';",
    replace: "return 'cLockWrite';",
    inlineOracle: "import assert from 'node:assert/strict'; import { initKeep, makeSteps, runSteps } from './src/core/consent.mjs'; import { plainStore } from './src/core/plain.mjs'; import { sha256Hex } from './src/core/hash.mjs'; import { MemFS } from './test/consent/memfs.mjs'; const fs = new MemFS(); fs.ensureSide('.base'); runSteps(makeSteps(plainStore()), initKeep({ who: 'M', named: new Map([['a.md', Buffer.from('A')]]), witness: 'v3:' + '1'.repeat(64), base: 'none', tested: true }), fs); assert.ok(fs.peek('.base/objects/' + sha256Hex(fs.peek('.base/kept'))) !== null);",
  },
  {
    id: 'M5-ignore-cRename-recheck',
    op: 'invert-comparison',
    file: 'src/core/plain.mjs',
    find: 'if (store.pointerId(fs) === L.newId) {',
    replace: 'if (store.pointerId(fs) !== L.newId) {',
    suite: 'test/cases/write-path-verifier.mjs',
  },
  {
    id: 'M6-remove-fsport-write-cleanup',
    op: 'remove-call',
    file: 'src/core/fsport.mjs',
    find: 'if (!ok) unlinkSafe(abs);',
    replace: '/* mutant: skip cleanup */',
    inlineOracle: "import assert from 'node:assert/strict'; import { mkdtempSync, existsSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { createExclSafe } from './src/core/fsport.mjs'; const d = mkdtempSync(join(tmpdir(), 'mut-fs-')); const p = join(d, 'x'); try { const bad = { length: 1, get 0() { throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' }); } }; const r = createExclSafe(p, bad); assert.notEqual(r, 'ok'); assert.equal(existsSync(p), false); } finally { rmSync(d, { recursive: true, force: true }); }",
  },
  {
    id: 'M7-invert-undone-object-check',
    op: 'invert-comparison',
    file: 'src/core/undone.mjs',
    find: 'if (e.bad || !objects.has(e.sha256)) continue;',
    replace: 'if (e.bad || objects.has(e.sha256)) continue;',
    inlineOracle: "import assert from 'node:assert/strict'; import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { undoneEntries } from './src/core/undone.mjs'; import { sha256Hex } from './src/core/hash.mjs'; const d = mkdtempSync(join(tmpdir(), 'mut-un-')); try { mkdirSync(join(d, 'undone', 'objects'), { recursive: true }); const h = sha256Hex(Buffer.from('X')); writeFileSync(join(d, 'undone', 'objects', h), 'X'); writeFileSync(join(d, 'undone', '2026-12-06.jsonl'), JSON.stringify({ date: '2026-12-06T00:00:00Z', path: 'x.md', sha256: h, size: 1, why: 'removed' }) + '\\n'); assert.equal(undoneEntries(d).length, 1); } finally { rmSync(d, { recursive: true, force: true }); }",
  },
  {
    id: 'M8-invert-names-reserved-check',
    op: 'invert-comparison',
    file: 'src/core/m/names.mjs',
    find: 'if (RESERVED.includes(name)) return null;',
    replace: 'if (!RESERVED.includes(name)) return null;',
    inlineOracle: "import assert from 'node:assert/strict'; import { stemOf } from './src/core/m/names.mjs'; const id = { key: (s) => s.toLowerCase().replace(/[^a-z]/g, '') }; assert.equal(stemOf('AGENTS.md', id), null); assert.equal(stemOf('agent.md', id), 'agent');",
  },
];

/** Run one mutant oracle (either a real product suite or inline unit script) in `work`. */
function runOracle(/** @type {string} */ work, /** @type {any} */ m) {
  if (m.inlineOracle) {
    return spawnSync(process.execPath, ['--input-type=module', '-e', m.inlineOracle], { cwd: work, encoding: 'utf8', timeout: 20000 });
  }
  return spawnSync(process.execPath, [m.suite], { cwd: work, encoding: 'utf8', timeout: 60000 });
}

/** Evaluate one mutant in `work`, caching suite baseline runs. */
function runOneMutant(/** @type {string} */ work, /** @type {any} */ m, /** @type {Map<string, boolean>} */ baselineOk) {
  const target = join(work, m.file);
  const original = readFileSync(target, 'utf8');
  if (!original.includes(m.find)) return { id: m.id, op: m.op, file: m.file, status: 'pattern-missing' };
  const cacheKey = m.inlineOracle ? null : m.suite;
  if (!cacheKey || !baselineOk.has(cacheKey)) {
    const baseRun = runOracle(work, m);
    if (cacheKey) baselineOk.set(cacheKey, baseRun.status === 0);
    if (baseRun.status !== 0) return { id: m.id, op: m.op, file: m.file, status: 'oracle-failed-baseline', err: baseRun.stderr?.slice(0, 400) };
  } else if (!baselineOk.get(cacheKey)) {
    return { id: m.id, op: m.op, file: m.file, status: 'oracle-failed-baseline' };
  }
  writeFileSync(target, original.replace(m.find, m.replace));
  const mutRun = runOracle(work, m);
  writeFileSync(target, original);
  return { id: m.id, op: m.op, file: m.file, status: mutRun.status !== 0 ? 'killed' : 'survived' };
}

/**
 * Run mechanical mutation tests in an isolated temp copy of `src/` and `test/` (X207).
 */
export function runMutationSample() {
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-x207-mut-')));
  /** @type {Map<string, boolean>} */
  const baselineOk = new Map();
  try {
    cpSync(join(REPO_ROOT, 'src'), join(work, 'src'), { recursive: true });
    cpSync(join(REPO_ROOT, 'test'), join(work, 'test'), { recursive: true });
    for (const dir of ['data', 'examples', 'scripts', 'dist', 'suite']) symlinkSync(join(REPO_ROOT, dir), join(work, dir));
    writeFileSync(join(work, 'package.json'), '{"type":"module"}\n');
    const details = MUTANTS.map((m) => runOneMutant(work, m, baselineOk));
    const killed = details.filter((d) => d.status === 'killed').length;
    return { total: details.length, killed, survived: details.length - killed, details };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
