// The undone store of the side store (program, Part 1, I.3.8): the bytes that `undo` replaced, a page edited by hand
// that `keep` replaced, bytes that `keep` removed and that K cannot give back, a save that a placing moved out of its
// way, and the bytes a file held before a tool wrote it. It is a manifest per day over content-addressed objects:
//
//   undone/<YYYY-MM-DD>.jsonl   one line per entry: {"date", "path", "sha256", "size", "why"}
//   undone/objects/<sha256>     the bytes of the entries
//
// The layer under consent (src/core/consent.mjs) writes the line, syncs it, then renames the object into place; so a
// line whose object is absent is a move that was cut, and the file set aside stays for the next finish to move again.
// Such a line is listed by no reader. Every other file of `undone/` is not this program's: it is listed under
// `by_hand` and never dropped. This module reads the store; the layer writes it, and drops from it (`undo --drop`).

import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isUndoneDay, undoneEntryOf } from './consent.mjs';
import { readNoFollow } from './fsport.mjs';
import { cmpBytes } from './order.mjs';

/** The bytes of a regular file opened without following a link, or null for any other entry or failure. */
function readRegular(/** @type {string} */ abs) {
  try {
    const b = readNoFollow(abs);
    return Buffer.isBuffer(b) ? b : null;
  } catch {
    return null;
  }
}

function list(/** @type {string} */ dir) {
  try {
    return readdirSync(dir).sort(cmpBytes);
  } catch {
    return [];
  }
}

/** A line of a day manifest as an entry with its day, or null for a line of another shape. @param {string} raw @param {string} day */
function entryOf(raw, day) {
  const e = undoneEntryOf(raw);
  return e === null ? null : { ...e, day, raw };
}

/** Every line of every day manifest, in the order of the days and of the lines; with the files that are no day. */
function readDays(/** @type {string} */ side) {
  const undone = join(side, 'undone');
  /** @type {any[]} */
  const lines = [];
  /** @type {string[]} */
  const other = [];
  for (const name of list(undone)) {
    if (name === 'objects' || name === 'purge.lock') continue;
    if (!isUndoneDay(name)) {
      other.push(name);
      continue;
    }
    const bytes = readRegular(join(undone, name));
    if (bytes === null) {
      other.push(name);
      continue;
    }
    for (const raw of bytes.toString('utf8').split('\n')) {
      if (raw === '') continue;
      const e = entryOf(raw, name);
      lines.push(e ?? { raw, day: name, bad: true });
    }
  }
  return { lines, other };
}

/**
 * The entries of the undone store: `{ date, path, sha256, size, why, file }`, one per path and digest (the first line
 * that names them), whose object stands; sorted by date-time, then path. `file` is the absolute path of the object.
 * @param {string | null} side the side store, or null where there is none
 */
export function undoneEntries(side) {
  if (!side) return [];
  const { lines } = readDays(side);
  const objects = new Set(list(join(side, 'undone', 'objects')));
  const seen = new Set();
  const out = [];
  for (const e of lines) {
    if (e.bad || !objects.has(e.sha256)) continue;
    const key = `${e.path}\0${e.sha256}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ date: e.date, path: e.path, sha256: e.sha256, size: e.size, why: e.why, file: join(side, 'undone', 'objects', e.sha256) });
  }
  return out.sort((a, b) => cmpBytes(a.date, b.date) || cmpBytes(a.path, b.path));
}

/**
 * The files of `undone/` that are not this program's entries, as names relative to `undone/`: a file that is no day
 * manifest, a line of another shape (named `<day>.jsonl`), and an object that no line names.
 */
/** @param {string | null} side */
export function undoneByHand(side) {
  if (!side) return [];
  const { lines, other } = readDays(side);
  const named = new Set(lines.filter((e) => !e.bad).map((e) => e.sha256));
  const out = [...other];
  for (const day of new Set(lines.filter((e) => e.bad).map((e) => e.day))) out.push(day);
  for (const o of list(join(side, 'undone', 'objects'))) if (!named.has(o)) out.push(`objects/${o}`);
  return [...new Set(out)].sort(cmpBytes);
}
