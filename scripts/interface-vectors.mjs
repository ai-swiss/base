// The vectors of suite-interface/, read as data: every JSON line of its `.jsonl` and `.jsonl.gz` files, with the file
// it stands in. The checks that hold a register to the vectors read them here, so that each reads the same lines.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

/**
 * Every vector of the folder, in the order of the files' names and of their lines. A line that is not JSON throws,
 * naming its file and line.
 * @param {string} dir the folder suite-interface/
 * @returns {{ file: string, vector: Record<string, any> }[]}
 */
export function readVectors(dir) {
  /** @type {{ file: string, vector: Record<string, any> }[]} */
  const out = [];
  for (const file of readdirSync(dir).filter((n) => /^[a-z]+\.jsonl(\.gz)?$/.test(n)).sort()) {
    const raw = readFileSync(join(dir, file));
    const lines = (file.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8').split('\n');
    lines.forEach((line, i) => {
      if (line.trim() === '') return;
      try {
        out.push({ file, vector: JSON.parse(line) });
      } catch {
        throw new Error(`suite-interface/${file}:${i + 1} is not JSON: run node test/interface/generate.mjs`);
      }
    });
  }
  return out;
}

/**
 * The refusals the vectors expect, as `<code> <cause>`: every member `refusal` of an expectation that is not null,
 * and every pair of pointers `/refusal/0` and `/refusal/1` of an expectation of the envelope. The expectation of a
 * refusal is `[code, cause]` or `[code, cause, argument]` (test/interface/play.mjs).
 * @param {{ vector: Record<string, any> }[]} vectors
 * @returns {Set<string>}
 */
export function expectedRefusals(vectors) {
  const held = new Set();
  /** @param {any} v */
  const walk = (v) => {
    if (v === null || typeof v !== 'object') return;
    if (typeof v['/refusal/0'] === 'string' && typeof v['/refusal/1'] === 'string') held.add(`${v['/refusal/0']} ${v['/refusal/1']}`);
    if (typeof v['/refusal/code'] === 'string' && typeof v['/refusal/cause'] === 'string') held.add(`${v['/refusal/code']} ${v['/refusal/cause']}`);
    for (const [key, value] of Object.entries(v)) {
      if (key === 'refusal' && Array.isArray(value) && value.length >= 2) held.add(`${value[0]} ${value[1]}`);
      else walk(value);
    }
  };
  for (const { vector } of vectors) walk(vector.steps);
  return held;
}
