// Read-only inspection of the chained logs of the program, the audit record and the local run log, shared by their
// writers and by `base check`: a line that is no JSON object is a fragment that a write stopped half way left, and the
// next record chains to it as to a line.

import { existsSync } from 'node:fs';
import { readNoFollow } from './fsport.mjs';
import { sha256Hex } from './hash.mjs';
import { parseStrictJson } from './safe-json.mjs';

/**
 * The lines of a chained log, each with its number: a record, or a fragment, a line that is no JSON object, which a
 * write stopped half way leaves.
 * @param {string} text
 * @returns {Array<{ line: number, record: any } | { line: number, fragment: string }>}
 */
export function readAuditRecord(text) {
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines.map((l, i) => {
    try {
      const record = parseStrictJson(l);
      if (record !== null && typeof record === 'object' && !Array.isArray(record)) return { line: i + 1, record };
    } catch { /* a fragment */ }
    return { line: i + 1, fragment: l };
  });
}

/**
 * The number of the first line whose `previous` is not the digest of the line before it (`null` on the first line), or
 * null where the chain holds: a line removed or changed breaks it there. A fragment is a line of the chain, as the
 * writer chains to it; a fragment itself carries no `previous` and is not tested.
 * @param {string} text
 * @returns {number | null}
 */
export function firstChainBreak(text) {
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  for (const entry of readAuditRecord(text)) {
    if ('fragment' in entry) continue;
    const before = entry.line === 1 ? null : `sha256:${sha256Hex(Buffer.from(lines[entry.line - 2], 'utf8'))}`;
    if (entry.record.previous !== before) return entry.line;
  }
  return null;
}

/**
 * Inspect an audit file on disk: every `started` line with no line of its outcome ("unknown outcome"), every fragment,
 * and the first line where the chain breaks.
 * @param {string} abs
 */
export function inspectAuditFile(abs) {
  if (!existsSync(abs)) return { exists: false, unknownOutcomes: [], hasFragment: false, fragments: [], chainBreak: null };
  const raw = readNoFollow(abs);
  if (!Buffer.isBuffer(raw)) return { exists: true, unreadable: true, unknownOutcomes: [], hasFragment: false, fragments: [], chainBreak: null };
  const text = raw.toString('utf8');
  const hasFragment = text.length > 0 && !text.endsWith('\n');
  const parsed = readAuditRecord(text);
  /** @type {Map<string, any>} */
  const open = new Map();
  const fragments = [];
  for (const entry of parsed) {
    if ('fragment' in entry) {
      fragments.push(entry);
      continue;
    }
    const r = entry.record;
    if (r.event === 'started' && typeof r.call_id === 'string') open.set(r.call_id, r);
    else if ((r.event === 'call' || r.event === 'ext-call' || r.event === 'draft') && typeof r.call_id === 'string') open.delete(r.call_id);
  }
  return { exists: true, unknownOutcomes: [...open.values()], hasFragment, fragments, chainBreak: firstChainBreak(text) };
}
