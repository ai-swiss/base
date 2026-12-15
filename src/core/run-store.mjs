// The Run Store that the bench writes (scripts/bench.mjs `--out`): its reading by the tool `runs` of the server
// (program §2.15, the store; §4.2, The tools), and the line of `index.jsonl` that every writer of a store builds.

import { existsSync, lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readRegularBytes, readRegularUtf8 } from './fsport.mjs';
import { RefusalError } from './envelope.mjs';
import { sha256Hex } from './hash.mjs';
import { cmpBytes } from './order.mjs';
import { resolveRealpath } from './paths.mjs';
import { parseStrictJson } from './safe-json.mjs';

const RUN_ID_RE = /^\d{8}T\d{6}Z_[0-9A-Z]{8}$/;
const SHA_RE = /^sha256:[0-9a-f]{64}$/;

/**
 * The tool `runs`: the list of the runs of a store, newest first; one run; or one blob that a run names. A refusal
 * names what was not read: the store as the server was given it (`runsLabel`), the run, or the blob.
 */
export function opRuns(runsDir, args, runsLabel = runsDir) {
  const limit = args.limit ?? null;
  const runId = args.run_id ?? null;
  const blobSha = args.blob_sha256 ?? null;

  if (limit !== null && runId !== null) throw new RefusalError('R01', 'together', 'limit: not with run_id');
  if (blobSha !== null && runId === null) throw new RefusalError('R01', 'missing', 'run_id');
  if (runId !== null && !RUN_ID_RE.test(runId)) throw new RefusalError('R01', 'form', runId);
  if (blobSha !== null && !SHA_RE.test(blobSha)) throw new RefusalError('R01', 'form', blobSha);

  if (!existsSync(runsDir)) {
    throw new RefusalError('R04', 'not read', runId !== null ? runId : runsLabel);
  }

  if (runId === null) {
    const idxPath = join(runsDir, 'index.jsonl');
    if (!existsSync(idxPath)) {
      return { runs: [], total: 0, run: null, blob: null };
    }
    let text;
    try { text = readRegularUtf8(idxPath); } catch {
      throw new RefusalError('R04', 'not read', runsLabel);
    }
    const entries = indexEntries(text) ?? scanRuns(runsDir);
    entries.sort((a, b) => cmpBytes(String(b.run_id || ''), String(a.run_id || '')));
    const total = entries.length;
    const sliced = limit !== null ? entries.slice(0, limit) : entries;
    return { runs: sliced, total, run: null, blob: null };
  }

  const runJsonPath = join(runsDir, 'runs', runId, 'run.json');
  if (!existsSync(runJsonPath)) throw new RefusalError('R04', 'not read', runId);
  let runObj;
  try { runObj = parseStrictJson(readRegularUtf8(runJsonPath)); } catch {
    throw new RefusalError('R04', 'not read', runId);
  }

  if (blobSha === null) {
    return { runs: null, total: null, run: runObj, blob: null };
  }

  // A blob is read only when the run names it, among its `blobs` or as the trace of one of its items: the tool
  // hands on no other file of the store, whatever digest is asked for.
  const declaredBlobs = new Set();
  if (runObj.blobs && typeof runObj.blobs === 'object') {
    for (const v of Object.values(runObj.blobs)) {
      if (typeof v === 'string') declaredBlobs.add(v);
    }
  }
  if (Array.isArray(runObj.items)) {
    for (const it of runObj.items) {
      if (it && typeof it.trace === 'string') declaredBlobs.add(it.trace);
    }
  }
  if (!declaredBlobs.has(blobSha)) throw new RefusalError('R04', 'not read', blobSha);
  const blobHex = blobSha.slice(7);
  const blobPath = join(runsDir, 'blobs', 'sha256', blobHex);
  if (!existsSync(blobPath)) throw new RefusalError('R04', 'not read', blobSha);
  let st;
  try { st = lstatSync(blobPath); } catch {
    throw new RefusalError('R04', 'not read', blobSha);
  }
  if (st.isSymbolicLink() || !st.isFile()) {
    throw new RefusalError('R04', 'not read', blobSha);
  }
  const realRuns = resolveRealpath(runsDir);
  const realBlob = resolveRealpath(blobPath);
  const expectedRealBlob = join(realRuns, 'blobs', 'sha256', blobHex);
  if (realBlob !== expectedRealBlob) {
    throw new RefusalError('R04', 'not read', blobSha);
  }
  let buf;
  try { buf = readRegularBytes(blobPath); } catch {
    throw new RefusalError('R04', 'not read', blobSha);
  }
  if (sha256Hex(buf) !== blobHex) {
    throw new RefusalError('R04', 'not read', blobSha);
  }
  return {
    runs: null,
    total: null,
    run: null,
    blob: { sha256: blobSha, bytes: buf.length, text: buf.toString('utf8') },
  };
}

/** The objects of the lines of `index.jsonl`; null when one line is not JSON (a line torn by a crash or a full disk). */
function indexEntries(text) {
  const entries = [];
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    try {
      entries.push(parseStrictJson(line));
    } catch {
      return null;
    }
  }
  return entries;
}

/**
 * The lines of `index.jsonl` rebuilt from `runs/<run_id>/run.json`, which the index only summarises (program §2.15: the index
 * is rebuildable by scanning them). A torn line of the index then costs no run of the listing; a `run.json` that is not
 * JSON is refused with its run id, since the listing would otherwise omit a run without a word.
 */
function scanRuns(runsDir) {
  const runsRoot = join(runsDir, 'runs');
  if (!existsSync(runsRoot)) return [];
  const entries = [];
  for (const name of readdirSync(runsRoot)) {
    if (!RUN_ID_RE.test(name)) continue;
    const runJsonPath = join(runsRoot, name, 'run.json');
    if (!existsSync(runJsonPath)) continue;
    let runObj;
    try { runObj = parseStrictJson(readRegularUtf8(runJsonPath)); } catch {
      throw new RefusalError('R04', 'not read', name);
    }
    entries.push(indexLineOf(runObj));
  }
  return entries;
}

/**
 * The line of `index.jsonl` for a run: what the list of runs shows without opening `run.json`, taken from the run
 * alone so that the index can be rebuilt from `runs/<run_id>/run.json`. It holds the two counts of each pair, `passed` and
 * `failed` tool examples, `hold` and `lack` in trial 1, so that the list prints `{a} of {b}` from this line alone
 * (program §2.15, `test`; §5.14, The `Runs` screen). Every writer of a store builds its line here.
 */
export function indexLineOf(runObj) {
  const summary = runObj.summary ?? {};
  return {
    run_id: runObj.run_id,
    started_at: runObj.started_at,
    duration_ms: runObj.duration_ms,
    git_rev: runObj.git_rev,
    module_id: runObj.module_id,
    root_digest: runObj.root_digest,
    semantic_tree_hash: runObj.semantic_tree_hash,
    trials: runObj.trials,
    pass_at_1_bps: summary.pass_at_1_bps,
    pass_all_k_bps: summary.pass_all_k_bps,
    pass_any_k_bps: summary.pass_any_k_bps,
    passed: summary.passed ?? 0,
    failed: summary.failed ?? 0,
    hold: summary.hold ?? 0,
    lack: summary.lack ?? 0,
  };
}
