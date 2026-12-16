// The Studio under test: `dist/base.mjs serve --http` on a fixture folder, after a check that dist serves the page
// that ui/studio builds today.

import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_ROOT, endProcess, runBase, runNode, startHttpServer } from '../../lib/harness.mjs';

// The page that ui/studio builds now, the page in data/, and the page dist/base.mjs serves are the same bytes.
// The build runs in a copy of `ui/`, `scripts/`, the table of the operations it embeds (src/ops/table.mjs) and the
// English messages of the program its translated findings follow (data/messages-en.tsv), so the check writes nothing
// in the repository. Returns null
// when they agree, else the sentence that says which differs and what to run.
export function stalePage() {
  const work = mkdtempSync(join(tmpdir(), 'base-e2e-build-'));
  try {
    cpSync(join(REPO_ROOT, 'ui'), join(work, 'ui'), { recursive: true });
    cpSync(join(REPO_ROOT, 'scripts'), join(work, 'scripts'), { recursive: true });
    cpSync(join(REPO_ROOT, 'src', 'ops', 'table.mjs'), join(work, 'src', 'ops', 'table.mjs'));
    cpSync(join(REPO_ROOT, 'package.json'), join(work, 'package.json'));
    cpSync(join(REPO_ROOT, 'data', 'messages-en.tsv'), join(work, 'data', 'messages-en.tsv'));
    const built = runNode(join(work, 'ui', 'studio', 'build.mjs'), [], { cwd: work });
    if (built.status !== 0) return `ui/studio/build.mjs failed (${built.status}): ${(built.stderr || built.stdout).trim().split('\n').slice(-3).join(' / ')}`;
    const inData = readFileSync(join(REPO_ROOT, 'data', 'studio.html'), 'utf8');
    if (readFileSync(join(work, 'data', 'studio.html'), 'utf8') !== inData) {
      return 'data/studio.html is not the page ui/studio builds now: run `npm run build`.';
    }
    const served = runBase(['data', 'studio.html']);
    if (served.status !== 0) return `\`base data studio.html\` exited ${served.status}: ${served.stderr.trim()}`;
    if (served.stdout !== inData) return 'dist/base.mjs serves another page than ui/studio: run `npm run build`.';
    return null;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// Starts Studio on `folder` with the given server flags (`--write`, `--run`, `--runs <dir>`, ...), global options
// before `serve` (`--config <file>`) and variables of its environment added to the run's (`env`). Returns the address
// builder and a stop that awaits the end of the server.
/** @param {string} folder @param {{ flags?: string[], globals?: string[], env?: Record<string, string> }} [options] */
export async function startStudio(folder, { flags = [], globals = [], env = undefined } = {}) {
  const server = await startHttpServer((port) => ['-C', folder, ...globals, 'serve', '--http', String(port), ...flags], { env });
  return {
    origin: server.origin,
    // The fragment comes first and the token last, as the page reads it (program §5.5, The fragment).
    url: (fragment = 'folder') => `${server.origin}/#${fragment}&token=${server.token}`,
    output: server.output,
    stop: () => endProcess(server.proc),
  };
}
