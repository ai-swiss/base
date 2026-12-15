// The identity of a file: the volume it lies on (`dev`) and its number on that volume (`ino`), read from a status in
// bigint form, since the file numbers of NTFS pass 2^53 and two of them would be one JavaScript number. A file number
// of 0 proves nothing: a volume that numbers no file gives it to every file, so it equals no other number.
// This module is the only one that reads `dev` and `ino` (scripts/check-rules.mjs, check file-number) and the only
// one in `src/` that calls `realpathSync.native` (`realPath`), so every path comparison shares one canonical casing.

import { realpathSync } from 'node:fs';

/** Canonical real path of an existing entry, in the case the disk stores (`realpathSync.native`). @param {string} p */
export function realPath(p) {
  return realpathSync.native(p);
}

/** @typedef {{ dev: bigint, ino: bigint }} FileStatus */

/** A status in bigint form, or a TypeError: a number status may have joined two file numbers. @param {FileStatus} st */
function whole(st) {
  if (typeof st?.dev !== 'bigint' || typeof st?.ino !== 'bigint') throw new TypeError('a file identity is read from a status in bigint form');
  return st;
}

/** Whether a status numbers its file, which a volume that numbers no file never does. @param {FileStatus} st */
export function numbersFile(st) {
  return whole(st).ino !== 0n;
}

/** Whether two statuses are one file: one volume, and one file number that is not 0. @param {FileStatus} a @param {FileStatus} b */
export function sameFile(a, b) {
  return whole(a).dev === whole(b).dev && a.ino !== 0n && a.ino === b.ino;
}

/**
 * Whether two statuses are two files: two volumes, or two file numbers. Two numbers 0 on one volume prove neither one
 * file nor two, so a caller that must know proves it by another means (a token, a digest).
 * @param {FileStatus} a @param {FileStatus} b
 */
export function otherFile(a, b) {
  return whole(a).dev !== whole(b).dev || a.ino !== whole(b).ino;
}

/** Whether two statuses lie on one volume. @param {FileStatus} a @param {FileStatus} b */
export function sameVolume(a, b) {
  return whole(a).dev === whole(b).dev;
}

/** The identity of a file as a string that compares whole, `<dev>:<ino>` in decimal. @param {FileStatus} st */
export function fileId(st) {
  return `${whole(st).dev}:${st.ino}`;
}

/** Whether an identity of `fileId` has the file number 0. @param {unknown} id */
export function idNumbersNoFile(id) {
  return typeof id === 'string' && id.endsWith(':0');
}

/** Whether two identities of `fileId` are two files; as `otherFile`, two equal ones with the number 0 are not. @param {string} a @param {string} b */
export function otherId(a, b) {
  return a !== b;
}

/**
 * Whether two identities are one file: present, equal, and with a file number that is not 0. An identity is a string
 * of `fileId`, or the token a model of the file system gives in its place.
 * @param {unknown} a @param {unknown} b
 */
export function sameId(a, b) {
  return a !== null && a !== undefined && a === b && !idNumbersNoFile(a);
}
