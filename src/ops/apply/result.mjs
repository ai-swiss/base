// The files a change of edit lines writes (`change --edits`).

import { RefusalError } from '../../core/envelope.mjs';
import { createStage0IgnoreFilter } from '../../core/m/program.mjs';
import { cmpBytes } from '../../core/order.mjs';

/**
 * The files whose bytes the change adds, changes or removes, as `[path, 'new' | 'changed' | 'removed']` sorted by
 * path. A change never writes at a path that stage 0 ignores once the change is made: such a file is refused as
 * naming nothing. A file that stage 0 ignored before is never removed.
 */
export function listWrites(c) {
  const { files, stateObj } = c;
  const isIgnoredAfter = createStage0IgnoreFilter((p) => files.get(p));
  const writes = [];
  const allPaths = new Set([...stateObj.files.keys(), ...files.keys()]);
  for (const p of [...allPaths].sort(cmpBytes)) {
    const b = stateObj.files.get(p);
    const a = files.get(p);
    if (!b && a) {
      if (isIgnoredAfter(p)) throw new RefusalError('R05', 'no such target', p);
      writes.push([p, 'new']);
    } else if (b && !a) {
      if (!c.before.isIgnored(p)) writes.push([p, 'removed']);
    } else if (b && a && !b.equals(a)) {
      if (isIgnoredAfter(p)) throw new RefusalError('R05', 'no such target', p);
      writes.push([p, 'changed']);
    }
  }
  return writes;
}
