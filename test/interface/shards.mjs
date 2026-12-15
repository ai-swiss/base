// Bounded child-process sharding for `test/run-interface.mjs`: each vector runs in its own isolated temp directory and
// private home through synchronous `spawnSync`, so running up to `MAX_SHARDS` shards in parallel cuts wall time ~3x
// while keeping deterministic vector order, independent ports/temp/env, and exact seeded-defect checks in the parent.

import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';

/** @typedef {{ id: string, skip: string | null, error: string | null }} ShardOutcome */

const MAX_SHARDS = 3;

/** Parse `--shard <index>/<total>` or return null if invalid. @param {string} raw */
export function parseShard(raw) {
  const m = /^(\d+)\/(\d+)$/.exec(raw);
  if (!m) return null;
  const index = Number(m[1]);
  const total = Number(m[2]);
  return total >= 1 && index >= 0 && index < total ? { index, total } : null;
}

/** Run one shard child process of `script` and collect its JSON-line vector outcomes. */
function runOneShard(
  /** @type {string} */ script,
  /** @type {string[]} */ baseArgs,
  /** @type {number} */ index,
  /** @type {number} */ total,
  /** @type {string[]} */ assignedIds,
) {
  return new Promise((done, failed) => {
    const child = spawn(process.execPath, [script, ...baseArgs, '--shard', `${index}/${total}`], {
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', failed);
    child.on('close', (code) => {
      /** @type {ShardOutcome[]} */
      const rows = [];
      for (const line of out.split('\n')) {
        if (line.startsWith('SHARD\t')) rows.push(JSON.parse(line.slice(6)));
      }
      if (code !== 0) {
        const doneSet = new Set(rows.map((r) => r.id));
        const remaining = assignedIds.filter((id) => !doneSet.has(id));
        const sample = remaining.slice(0, 5).join(', ');
        return failed(new Error(`interface shard ${index}/${total} exited ${code} (pending vectors: ${sample}${remaining.length > 5 ? ', ...' : ''}): ${err.slice(0, 400)}`));
      }
      return done(rows);
    });
  });
}

/** Run one shard of `chosen` and emit one `SHARD\t<json>` line per vector. */
export async function runShardWorker(
  /** @type {any[]} */ chosen,
  /** @type {any} */ program,
  /** @type {{ index: number, total: number }} */ shard,
  /** @type {Record<string, (v: any, program: any) => void | Promise<void>>} */ players,
  /** @type {(v: any) => string | null} */ withoutServer,
  /** @type {string} */ self,
  /** @type {string} */ noCounterpart,
) {
  const server = program.door === 'server';
  const replay = [self, ...(server ? ['--door', 'server'] : []), '--only'].join(' ');
  for (let i = shard.index; i < chosen.length; i += shard.total) {
    const v = chosen[i];
    const none = server ? withoutServer(v) : null;
    if (none) {
      process.stdout.write(`SHARD\t${JSON.stringify({ id: v.id, skip: noCounterpart + none, error: null })}\n`);
      continue;
    }
    const player = players[v.play ?? 'steps'];
    if (!player) throw new Error(`${v.at}: the player ${v.play} is none of ${Object.keys(players).join(', ')}`);
    let error = null;
    try {
      await player(v, program);
    } catch (err) {
      error = `${err instanceof Error ? err.message : String(err)}\n        replay it alone: ${replay} ${v.id}`;
    }
    process.stdout.write(`SHARD\t${JSON.stringify({ id: v.id, skip: null, error })}\n`);
  }
}

/**
 * Play `chosen` across up to `MAX_SHARDS` parallel shard processes and return a map `vectorId -> ShardOutcome`.
 * @param {string} script @param {{ door: string, program: string | null, family: string | null, only: Set<string> | null }} args
 * @param {string[]} chosenIds
 * @returns {Promise<Map<string, ShardOutcome>>}
 */
export async function playInShards(script, args, chosenIds) {
  const total = Math.min(MAX_SHARDS, Math.max(1, availableParallelism()));
  const baseArgs = ['--door', args.door];
  if (args.program) baseArgs.push('--program', args.program);
  if (args.family) baseArgs.push('--family', args.family);
  if (args.only) baseArgs.push('--only', [...args.only].join(','));
  const settled = await Promise.all(
    Array.from({ length: total }, (_, i) => runOneShard(script, baseArgs, i, total, chosenIds.filter((_id, idx) => idx % total === i))),
  );
  /** @type {Map<string, ShardOutcome>} */
  const byId = new Map();
  for (const list of settled) for (const row of list) byId.set(row.id, row);
  return byId;
}
