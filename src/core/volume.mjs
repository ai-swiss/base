// The type of the volume that holds a path, read from the system (`statfs`), so that a record can say on which file
// system it was written: whether appends from several processes keep whole lines depends on it.

import { statfsSync } from 'node:fs';

// Linux fixes these numbers in its headers (statfs(2)); macOS numbers a file system by the order it was loaded, so
// only the one its kernel fixes is named there, and every other number is shown as it is.
const NAMES = {
  linux: new Map([
    [0xef53, 'ext4'], [0x9123683e, 'btrfs'], [0x58465342, 'xfs'], [0x01021994, 'tmpfs'], [0x794c7630, 'overlay'],
    [0x6969, 'nfs'], [0xff534d42, 'cifs'], [0xfe534d42, 'smb2'], [0x65735546, 'fuse'], [0x5346544e, 'ntfs'],
    [0x4d44, 'vfat'], [0x2011bab0, 'exfat'],
  ]),
  darwin: new Map([[2, 'nfs']]),
};

/**
 * The name of the file system of the volume that holds `dir`, or `type 0x<number>` where the program does not know
 * the number, or `unknown` where the system answers none.
 * @param {string} dir an existing folder
 * @returns {string}
 */
export function volumeType(dir) {
  let type;
  try {
    ({ type } = statfsSync(dir));
  } catch {
    return 'unknown';
  }
  if (!type) return 'unknown';
  return NAMES[/** @type {'linux' | 'darwin'} */ (process.platform)]?.get(type) ?? `type 0x${type.toString(16)}`;
}
