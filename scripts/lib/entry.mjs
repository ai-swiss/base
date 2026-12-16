// Whether a module is the script node was started on. node gives the script the path it was called by in
// process.argv[1], a symbolic link included (a script reached through /tmp on macOS, which links to /private/tmp),
// and gives the module its real path in import.meta.url. Compared as typed, the two differ under a link, and a script
// would skip its main and end with exit 0 having done nothing; so both sides are compared by their real paths. This is
// the one guard of scripts/ and test/ (src/, contrib/ and assets/guide/ import nothing from scripts/ and keep a guard
// of their own that compares real paths too); test/test-build-scripts.mjs calls each guarded script through a link.

import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Whether the module of `moduleUrl` (the caller's `import.meta.url`) is the script node was started on, through a
 * symbolic link or not. A path that cannot be resolved throws: the caller cannot tell, and must not guess.
 * @param {string} moduleUrl
 * @param {string | undefined} [started] the path node was started on
 * @returns {boolean}
 */
export function isStartedScript(moduleUrl, started = process.argv[1]) {
  if (!started) return false;
  return realpathSync(resolve(started)) === realpathSync(fileURLToPath(moduleUrl));
}
