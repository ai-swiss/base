// Programs planted in a folder, for the cases of ruling V2 (CONCEPTION 4.2: every program the product starts is found
// in the fixed entries of PATH, never in the current directory nor at or below the folder it reads).

import { chmodSync, copyFileSync, linkSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { shellWord } from '../../scripts/lib/shell.mjs';

// Started, a planted program writes `started-<name>` beside itself (its arguments) and ends printing nothing, with the
// code given to `plant`. On macOS and Linux it is a shell script. Windows starts only a program file: there it is this
// Node under the name `<name>.exe`, which does so only with the environment of `env` or `nodeOptions` (a hook that acts
// where its folder holds `planted-here`; any other Node runs as usual), and only when its first argument is no option
// Node refuses: Node reads its own options before any hook, so `-Y` stops it with a `bad option` line, which is then
// the sign of its start in what the caller reports.
/**
 * @param {string} work a folder of the case, which receives the hook
 * @returns {{ nodeOptions: string, plant: (dir: string, name: string, exit?: number) => string, env: (path: string, vars?: Record<string, string>) => Record<string, string> }}
 */
export function programPlanter(work) {
  const hook = join(work, 'plant-hook.cjs');
  writeFileSync(hook, [
    "const { existsSync, readFileSync, writeFileSync } = require('node:fs');",
    "const { basename, dirname, extname, join } = require('node:path');",
    'const dir = dirname(process.execPath);',
    "if (existsSync(join(dir, 'planted-here'))) {",
    "  writeFileSync(join(dir, 'started-' + basename(process.execPath, extname(process.execPath)).toLowerCase()), process.argv.slice(1).join(' '));",
    "  process.exit(existsSync(join(dir, 'planted-exit')) ? Number(readFileSync(join(dir, 'planted-exit'), 'utf8')) : 0);",
    '}',
  ].join('\n'));
  const nodeOptions = `--require ${JSON.stringify(hook)}`;
  return {
    nodeOptions,
    // The path of the file the program writes when it is started.
    plant(dir, name, exit = 0) {
      mkdirSync(dir, { recursive: true });
      const marker = join(dir, `started-${name}`);
      if (process.platform !== 'win32') {
        writeFileSync(join(dir, name), `#!/bin/sh\nprintf '%s' "$*" > ${shellWord(marker)}\nexit ${shellWord(exit)}\n`);
        chmodSync(join(dir, name), 0o755);
        return marker;
      }
      writeFileSync(join(dir, 'planted-here'), '');
      if (exit !== 0) writeFileSync(join(dir, 'planted-exit'), String(exit));
      try {
        linkSync(process.execPath, join(dir, `${name}.exe`));
      } catch {
        copyFileSync(process.execPath, join(dir, `${name}.exe`));
      }
      return marker;
    },
    // This environment, with `path` as its PATH (one variable, whatever case Windows gives its name), `vars` over it,
    // and the hook required by every Node.
    env(path, vars = {}) {
      const named = new Set(['PATH', 'NODE_OPTIONS', ...Object.keys(vars).map((k) => k.toUpperCase())]);
      /** @type {Record<string, string>} */
      const env = {};
      for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !named.has(k.toUpperCase())) env[k] = v;
      return { ...env, ...vars, PATH: path, NODE_OPTIONS: nodeOptions };
    },
  };
}
