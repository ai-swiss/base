// The member `undone` of `check` (Part 1, I.5.5): what the undone store holds, since no entry leaves it but by
// `undo --drop`. The number of entries, their size in bytes, and the oldest of them; null where the call reads no
// root's disk, or where the side store cannot be named.

import { sideStoreOf } from '../../core/agreed.mjs';
import { RefusalError } from '../../core/envelope.mjs';
import { undoneEntries } from '../../core/undone.mjs';
import { inForceOf, readsRootDisk } from '../state-head.mjs';

/**
 * @param {any} stateObj the state read
 * @returns {{ entries: number, size: number, oldest: { date: string, path: string } | null } | null}
 */
export function undoneMember(stateObj) {
  if (!readsRootDisk(stateObj)) return null;
  // The repository the agreed state of this call opened names the side store; another binding names it by the disk.
  const repo = inForceOf(stateObj).K.repo;
  let side;
  try {
    side = repo?.side ?? sideStoreOf(stateObj.rootDir).side;
  } catch (err) {
    // A repository that cannot be opened: the agreed state is unreadable, which the state line says.
    if (err instanceof RefusalError) return null;
    throw err;
  }
  const entries = undoneEntries(side);
  const first = entries[0];
  return { entries: entries.length, size: entries.reduce((n, e) => n + e.size, 0), oldest: first ? { date: first.date, path: first.path } : null };
}
