// The writer of the Run Store of the bench (scripts/bench.mjs `--out`, program §2.15): the files a run writes (its
// blobs, `runs/<id>/run.json`, one line of `index.jsonl`). The program only reads a store (`serve --runs`), through
// src/core/run-store.mjs, which also builds the line of the index, so that writer and reader agree on it.

import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readSync, renameSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { refusalWithHint } from '../../src/core/envelope.mjs';
import { computeSemanticTreeHash } from '../../src/core/facts.mjs';
import { gitSession } from '../../src/core/git.mjs';
import { sha256Hex } from '../../src/core/hash.mjs';
import { cmpBytes } from '../../src/core/order.mjs';
import { indexLineOf } from '../../src/core/run-store.mjs';

/**
 * A run id, `<YYYYMMDDTHHMMSSZ>_<8 characters>`: the second of `dateObj` in UTC, then eight random characters of the
 * Crockford alphabet, so that two runs started in the same second get two folders.
 */
export function makeRunId(dateObj) {
  const pad = (n) => String(n).padStart(2, '0');
  const ts =
    `${dateObj.getUTCFullYear()}${pad(dateObj.getUTCMonth() + 1)}${pad(dateObj.getUTCDate())}` +
    `T${pad(dateObj.getUTCHours())}${pad(dateObj.getUTCMinutes())}${pad(dateObj.getUTCSeconds())}Z`;
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const bytes = randomBytes(8);
  let randomSuffix = '';
  for (let i = 0; i < 8; i++) randomSuffix += alphabet[bytes[i] % alphabet.length];
  return `${ts}_${randomSuffix}`;
}

/**
 * Keep a text in the store at `absOut` as a blob and answer its name, `sha256:<hex>`. A blob is named by the digest
 * of its bytes, so a text the store already holds is not written again. It is written under a name of its own and
 * then renamed: a blob cut short by a crash would otherwise keep the name of the whole text, and never be rewritten.
 */
export function writeBlob(absOut, text) {
  const buf = Buffer.from(text, 'utf8');
  const hex = sha256Hex(buf);
  const blobPath = join(absOut, 'blobs', 'sha256', hex);
  if (!existsSync(blobPath)) {
    mkdirSync(dirname(blobPath), { recursive: true });
    const partPath = `${blobPath}.${process.pid}.${randomBytes(4).toString('hex')}.part`;
    writeFileSync(partPath, buf);
    renameSync(partPath, blobPath);
  }
  return `sha256:${hex}`;
}

/**
 * The commit of the root as git names it, with `+dirty` when the root holds changes git has not committed; null
 * where git is absent, the root is in no repository or the repository has no commit.
 */
export function gitRevision(rootDir) {
  if (!rootDir) return null;
  const git = gitSession(rootDir);
  const revRes = git.sync(['rev-parse', '--verify', '--end-of-options', 'HEAD'], { encoding: 'utf8', timeout: 15000 });
  if (revRes.error || revRes.status !== 0) return null;
  const sha = revRes.stdout.trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) return null;
  // `status` may refresh the index of the repository and take its lock; a reader of the revision must not.
  const stRes = git.sync(['--no-optional-locks', 'status', '--porcelain', '--', '.'], { encoding: 'utf8', timeout: 15000 });
  const dirty = !stRes.error && stRes.status === 0 && stRes.stdout.trim().length > 0;
  return dirty ? `${sha}+dirty` : sha;
}

/** The folders of a store and its `schema.json`, made where they are not there; refused with `out` where they cannot be. */
export function openStore(absOut, out) {
  try {
    mkdirSync(join(absOut, 'runs'), { recursive: true });
    mkdirSync(join(absOut, 'blobs', 'sha256'), { recursive: true });

    const schemaPath = join(absOut, 'schema.json');
    if (!existsSync(schemaPath)) {
      writeFileSync(schemaPath, JSON.stringify({ schema: 'base.run-store.v1', version: 1 }) + '\n', 'utf8');
    }
  } catch {
    throw refusalWithHint('R04', 'not read', out, 'hint not written');
  }
}

/**
 * The plays of a run as it keeps them, by example then trial: one item per play, with the events of the play in a
 * blob of its own; the lines of the files each play changed, for the blob `diff`; and the verdicts of the scenario
 * checks, counted over all the plays.
 */
function itemsOfPlays(absOut, playItems) {
  const diffLines = [];
  const items = [];
  const scenCounts = { checked: 0, hold: 0, lack: 0, not_reported: 0 };

  const sortedPlays = playItems.slice().sort((a, b) => {
    const ec = cmpBytes(a.example || '', b.example || '');
    return ec !== 0 ? ec : a.trial - b.trial;
  });

  for (const p of sortedPlays) {
    const ev = p.evaluated;
    const traceText = ev.events.map((e) => JSON.stringify(e)).join('\n') + (ev.events.length ? '\n' : '');
    const traceBlob = writeBlob(absOut, traceText);
    for (const [dp, dw] of ev.disk_diff) diffLines.push(`${p.example || 'request'}#${p.trial}\t${dp}\t${dw}\n`);
    if (ev.scenario_checks) {
      for (const [, , verdict] of ev.scenario_checks) {
        scenCounts.checked++;
        if (verdict === 'holds') scenCounts.hold++;
        else if (verdict === 'lacks') scenCounts.lack++;
        else scenCounts.not_reported++;
      }
    }
    items.push({
      example: p.example,
      request: p.request,
      trial: p.trial,
      holds: ev.holds,
      way_of_working: ev.way_of_working,
      opened_files: ev.openedList,
      applied_rules: ev.appliedList,
      tool_calls: ev.tools_called,
      wrote: ev.wrotePaths,
      disk_diff: ev.disk_diff,
      verifier_results: ev.verifier_results || [],
      scenario_checks: ev.scenario_checks || [],
      need_recall_bps: ev.need_recall_bps,
      need_precision_bps: ev.need_precision_bps,
      duration_ms: p.duration_ms,
      trace: traceBlob,
    });
  }
  return { items, diffLines, scenCounts };
}

/** The counts and rates of the result of `test` that a run keeps; a count the call did not make is 0. */
export function summaryOf(resultObj) {
  return {
    tool_examples: resultObj.tool_examples ?? 0,
    passed: resultObj.passed ?? 0,
    failed: resultObj.failed ?? 0,
    finding_examples: resultObj.finding_examples ?? 0,
    hold: resultObj.hold ?? 0,
    lack: resultObj.lack ?? 0,
    pass_at_1_bps: resultObj.pass_at_1_bps,
    pass_all_k_bps: resultObj.pass_all_k_bps,
    pass_any_k_bps: resultObj.pass_any_k_bps,
    need_recall_bps: resultObj.need_recall_bps,
    need_precision_bps: resultObj.need_precision_bps,
  };
}

/**
 * Write one run into the Run Store at `absOut` (`out` as the call gave it): its blobs, `runs/<id>/run.json` and one
 * line of `index.jsonl` (program §2.15, `test`). `reportText` is called when the run needs it: the report of `check`
 * on the state. `rootDir` is the root whose commit the run keeps.
 */
export function writeRun({ absOut, out, facts, startWall, args, trials, resultObj, playItems, moduleId, reportText, rootDir }) {
  openStore(absOut, out);

  const now = new Date();
  const runId = makeRunId(now);
  const factsBlob = writeBlob(absOut, facts.text);
  const reportBlob = writeBlob(absOut, reportText());
  const { items, diffLines, scenCounts } = itemsOfPlays(absOut, playItems);
  const diffBlob = writeBlob(absOut, diffLines.join(''));
  const gitRev = gitRevision(rootDir);
  const semHash = computeSemanticTreeHash(facts);

  const runObj = {
    schema: 'base.run.v1',
    run_id: runId,
    started_at: now.toISOString(),
    duration_ms: Date.now() - startWall,
    git_rev: gitRev,
    module_id: moduleId,
    root_digest: facts.digest,
    semantic_tree_hash: semHash,
    arguments: args,
    trials,
    summary: summaryOf(resultObj),
    scenario_checks: scenCounts,
    items,
    blobs: {
      facts: factsBlob,
      report: reportBlob,
      diff: diffBlob,
    },
  };

  keepRun(absOut, runObj, indexLineOf(runObj));
}

/**
 * Keep one run in the store at `absOut`: `runs/<run_id>/run.json`, then its line of `index.jsonl`. The line comes
 * last, so the list of runs never names a run whose `run.json` is not there.
 */
export function keepRun(absOut, runObj, indexLine) {
  const runDir = join(absOut, 'runs', runObj.run_id);
  mkdirSync(runDir, { recursive: true });
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(runObj) + '\n', 'utf8');
  appendIndexLine(join(absOut, 'index.jsonl'), JSON.stringify(indexLine));
}

/**
 * Append one line to `index.jsonl` in a single write under O_APPEND, so that two runs that end at once each add a
 * whole line and never mix their bytes. A file whose last line was torn (no final line feed) gets one first: the new
 * line would otherwise be glued to the torn one, and a good run lost with it.
 */
function appendIndexLine(idxPath, line) {
  const fd = openSync(idxPath, 'a+');
  try {
    const size = fstatSync(fd).size;
    let lead = '';
    if (size > 0) {
      const last = Buffer.alloc(1);
      readSync(fd, last, 0, 1, size - 1);
      if (last[0] !== 0x0a) lead = '\n';
    }
    const buf = Buffer.from(`${lead}${line}\n`, 'utf8');
    const written = writeSync(fd, buf);
    if (written !== buf.length) throw new Error(`${idxPath}: ${written} of ${buf.length} bytes of an index line written`);
  } finally {
    closeSync(fd);
  }
}
