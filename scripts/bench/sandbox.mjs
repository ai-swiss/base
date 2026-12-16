// The sandbox of a play of the bench (scripts/bench.mjs `--play`): a copy of the root, made by copy-on-write where the
// disk allows it, that the conversation module may change at will; what it changed is read back as `disk_diff`.

import {
  constants as fsConstants,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { refusalWithHint } from '../../src/core/envelope.mjs';
import { cmpBytes } from '../../src/core/order.mjs';

/** A copy that shares the blocks of the original where the file system can, and a plain copy elsewhere. */
function cloneFileCow(src, dst) {
  mkdirSync(dirname(dst), { recursive: true });
  try {
    copyFileSync(src, dst, fsConstants.COPYFILE_FICLONE);
  } catch {
    copyFileSync(src, dst);
  }
}

/**
 * A new folder under the temporary folder with every file of the state, holding exactly the bytes the state read: the
 * play is judged against those bytes, so a file changed on disk since the state was read is written from the state,
 * and a file that is the same is copied (sharing its blocks where the disk allows it). A copy that fails leaves no
 * folder behind and is refused as a write that failed (R04 `not read`, hint `not written`, with the folder).
 */
export function createCowSandbox(rootDir, filesMap) {
  let dir;
  try {
    dir = mkdtempSync(join(tmpdir(), 'base-play-'));
  } catch {
    throw refusalWithHint('R04', 'not read', tmpdir(), 'hint not written');
  }
  try {
    for (const [rel, bytes] of filesMap) {
      const src = join(rootDir, rel);
      const dst = join(dir, rel);
      mkdirSync(dirname(dst), { recursive: true });
      let copied = false;
      if (existsSync(src)) {
        try {
          cloneFileCow(src, dst);
          copied = readFileSync(dst).equals(bytes);
        } catch {
          copied = false;
        }
      }
      if (!copied) writeFileSync(dst, bytes);
    }
  } catch {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // The refusal names the folder, so a folder that cannot be removed either is still told to the person.
    }
    throw refusalWithHint('R04', 'not read', dir, 'hint not written');
  }
  return dir;
}

/**
 * The files of the sandbox that are new, changed or removed against the bytes of the state, by path. `.git` is not
 * looked at, and an entry that is not a readable file counts as new. A file is read only when its size is that of the
 * state's bytes, and one file at a time, so a play holds no copy of the whole folder in memory.
 */
export function computeSandboxDiskDiff(sandboxDir, beforeFiles) {
  const afterFiles = new Map();
  const afterSpecial = [];
  const walkAll = (absDir, prefix) => {
    let entries;
    try {
      entries = readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (ent.name === '.git') continue;
      const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
      const abs = join(absDir, ent.name);
      let st;
      try {
        st = lstatSync(abs);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        walkAll(abs, rel);
      } else if (st.isFile()) {
        afterFiles.set(rel, { abs, size: st.size });
      } else {
        afterSpecial.push(rel);
      }
    }
  };
  walkAll(sandboxDir, '');

  const diffs = [];
  for (const [p, beforeBuf] of beforeFiles) {
    const after = afterFiles.get(p);
    if (!after) {
      diffs.push([p, 'removed']);
      continue;
    }
    if (after.size !== beforeBuf.length) {
      diffs.push([p, 'changed']);
      continue;
    }
    let afterBuf;
    try {
      afterBuf = readFileSync(after.abs);
    } catch {
      // A file that cannot be read is no file of the state any more.
      afterFiles.delete(p);
      diffs.push([p, 'removed']);
      continue;
    }
    if (!beforeBuf.equals(afterBuf)) diffs.push([p, 'changed']);
  }
  for (const p of afterFiles.keys()) {
    if (!beforeFiles.has(p)) diffs.push([p, 'new']);
  }
  for (const p of afterSpecial) {
    if (!beforeFiles.has(p)) diffs.push([p, 'new']);
  }
  diffs.sort((a, b) => cmpBytes(a[0], b[0]));
  return diffs;
}
