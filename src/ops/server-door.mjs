// What a server writes, and what it leaves to a terminal (CONCEPTION 4.2, "What the server refuses to write"). A
// named path that is a harness file, is no Markdown file, or lies in the code closure of a tool of the state in force
// or of the proposed state, is written through the server only when the proposal removes it, leaves it as the disk
// holds it, gives it the bytes that a path it removes held in the state in force (a move), or gives a harness file the
// text of its harness in data/harnesses.tsv. A move counts only from such a path of the state in force, and into a
// harness file only from a harness file. Any other such path is `not through the server`: new bytes in the code a
// tool runs and in the files a harness loads by its own convention come from a terminal, where the person sees them.
// Every comparison of two paths is by their door key (door-key.mjs), since the program cannot know which spellings the
// volume it writes to takes for one entry; a path written under a spelling that has no key is refused.

import { harnessRows } from '../core/harnesses.mjs';
import { EXACT_HARNESS_FILES, folderFormOfKey, registeredKey } from '../core/harness-files.mjs';
import { atOrBelow, parentOf } from '../core/m/paths.mjs';
import { cmpBytes } from '../core/order.mjs';
import { closurePaths } from './delta.mjs';
import { doorKey } from '../core/door-key.mjs';
import { sameBytes } from './proposal.mjs';

/** The text each harness file is given, the one `connect` proposes: literal-text harnesses only (never `merge:*`). */
const HARNESS_TEXTS = new Map(harnessRows().filter((r) => !r.text.startsWith('merge:')).map((r) => [r.file, Buffer.from(`${r.text}\n`, 'utf8')]));

const HARNESS_KEYS = new Set(EXACT_HARNESS_FILES.map(registeredKey));

/**
 * Whether a path of this key is a harness file on some volume: a harness file named by its path, or a file directly in
 * the folder of a folder form whose name ends with its extension.
 * @param {string | null} key
 */
function isHarness(key) {
  return key !== null && (HARNESS_KEYS.has(key) || folderFormOfKey(key) !== null);
}
/** Whether the door guards a path by its name alone: a harness file, or a file that is no Markdown. */
const byName = (/** @type {string} */ p, key = doorKey(p)) => isHarness(key) || !p.endsWith('.md');

/**
 * The key of the folder that holds the first segment of a path with no key, '' for the root: on a volume, any spelling
 * of that folder's entries may open it.
 * @param {string} path
 */
function shadowOf(path) {
  const segments = path.split('/');
  let folder = '';
  for (let i = 1; i < segments.length; i++) {
    const key = doorKey(segments.slice(0, i).join('/'));
    if (key === null) break;
    folder = key;
  }
  return folder;
}

/**
 * Whether the door guards a path, given with its key, in the states given: by its name; or by its key, which is that
 * of a path of a code closure or of a file it guards by name, or lies at or below the key of the folder of a tool's
 * skill file while the path, as written, does not lie in that folder (a volume opens it there, a new file of the
 * closure), or lies in the folder that holds such a path or tool folder whose spelling has no key.
 * @param {any[]} states the facts of the states @param {Iterable<string>} known the paths of the files of the states
 * @returns {(p: string, key: string) => boolean}
 */
function guardOf(states, known) {
  const tools = states.flatMap((f) => [...f.objects.values()].filter((o) => o.kind === 'tool'));
  const dirs = [...new Set(tools.map((o) => parentOf(o.file)))].filter((d) => d !== '');
  const keys = new Set();
  /** @type {string[]} */
  const shadows = [];
  for (const q of [...states.flatMap((f) => [...closurePaths(f)]), ...[...known].filter((p) => byName(p))]) {
    const key = doorKey(q);
    if (key === null) shadows.push(shadowOf(q));
    else keys.add(key);
  }
  /** @type {Array<{ d: string, key: string }>} */
  const folders = [];
  for (const d of dirs) {
    const key = doorKey(d);
    if (key === null) shadows.push(shadowOf(d));
    else folders.push({ d, key });
  }
  return (p, key) => byName(p, key) || keys.has(key) || shadows.some((s) => atOrBelow(key, s))
    || folders.some((f) => atOrBelow(key, f.key) && !atOrBelow(p, f.d));
}

/**
 * The first named path, in byte order, that a server may not write for this proposal, or null.
 * @param {any} P the proposal (src/ops/proposal.mjs) @param {Map<string, Buffer>} disk the files of the disk
 * @returns {string | null}
 */
export function notThroughServer(P, disk) {
  const inForce = [...P.inForce.files.keys()];
  const guarded = guardOf([P.inForce.facts, P.factsD], [...disk.keys(), ...inForce, ...P.files.keys()]);
  const guardedE = guardOf([P.inForce.facts], inForce);
  const pages = new Set([...P.pages.refresh, ...P.pages.remove, ...P.pages.edited]);
  // The paths a move may carry bytes from: those the proposal removes that the door guarded in the state in force, so
  // that bytes a server could write never become code or a harness's text by a drop and a write of the same bytes. A
  // path is removed only when no path of the proposal has its key, since a volume keeps it otherwise; a path of the
  // proposal with no key is a write the door refuses or an entry the disk holds apart, and a path with no key is no
  // source.
  const kept = new Set([...P.files.keys()].map(doorKey));
  const sources = inForce.map((q) => ({ q, key: doorKey(q) })).filter(({ q, key }) => key !== null && !kept.has(key) && guardedE(q, key));
  const movedFrom = (/** @type {boolean} */ harness, /** @type {Buffer} */ b) => sources
    .some(({ q, key }) => (!harness || isHarness(key)) && sameBytes(P.inForce.files.get(q) ?? null, b));
  for (const [p, bytes] of [...P.named].sort((a, b) => cmpBytes(a[0], b[0]))) {
    if (pages.has(p) || bytes === null || sameBytes(bytes, disk.get(p) ?? null)) continue;
    const key = doorKey(p);
    if (key === null) return p;
    if (!guarded(p, key) || movedFrom(isHarness(key), bytes) || sameBytes(bytes, HARNESS_TEXTS.get(p) ?? null)) continue;
    return p;
  }
  return null;
}
