#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-stdio","cli"],"mechanism":["local-mcp-multi-root-server"]},"title":{"en":"Planted executable resistance tests (`test/cases/server-planted-state.mjs`).","fr":"Tests de résistance à un binaire planté (`test/cases/server-planted-state.mjs`)."}}
// A program named `base` planted in a folder is never started by the program that judges that folder, whatever path
// would reach it: a module, a finder named for one call, or a module of contrib/ given `--base` as a bare name or as
// a path; and `isMain` of contrib/ reads a path whose real path cannot be read as given, so a module never ends having
// done nothing.

import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { agreeFolder, createSuite, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';
import { isMain } from '../../contrib/lib/cli.mjs';
import { runBase } from '../../contrib/lib/program.mjs';
import { shellWord } from '../../scripts/lib/shell.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'SERVER PLANTED STATE', source: new URL(import.meta.url), declares: /^await test\(/gm });

const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-ts-planted-')));
const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const folder = join(work, 'folder');
mkdirSync(folder);
writeFileSync(join(folder, 'AGENTS.md'), '# Desk\nBASE: 2.0.\n');
agreeFolder(folder);
const marker = join(work, 'planted-ran');
// The planted program writes the marker and answers like a module, so a start would be seen.
for (const name of ['base', 'base.mjs']) {
  const body = name === 'base' ? `#!/bin/sh\ntouch ${shellWord(marker)}\necho '{"found":[]}'\n` : `import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(marker)}, "");\n`;
  writeFileSync(join(folder, name), body);
  chmodSync(join(folder, name), 0o755);
}
const planted = { PATH: `${folder}${delimiter}${process.env.PATH}`, BASE_CONFIG: '' };

await test('a module and a finder named base are not started from the folder judged, even first in PATH', () => {
  const config = join(work, 'config.json');
  writeFileSync(config, JSON.stringify({ modules: { finding: ['base'] } }));
  for (const args of [['--config', config, 'test', '--request', 'anything', '--finder', 'finding'], ['test', '--request', 'anything', '--finding', 'base']]) {
    const r = runNode(CLI, ['-C', folder, '--json', ...args], { env: planted });
    assert.notEqual(r.status, 0, `${args.join(' ')}: ${r.stdout}`);
    assert.ok(!existsSync(marker), `${args.join(' ')}: the base planted in the folder was started`);
  }
});

await test('a module of contrib/ given --base as a bare name, as a path or as a script inside the folder does not start it', () => {
  for (const base of ['base', join(folder, 'base'), join(folder, 'base.mjs')]) {
    const r = runBase(base, folder, ['version'], { env: { ...process.env, ...planted } });
    assert.ok(r.error, `${base}: started`);
    assert.ok(!existsSync(marker), `${base}: the base planted in the folder was started`);
  }
});

await test('isMain compares a path whose real path cannot be read as it is given', () => {
  const argv = process.argv;
  const kept = argv[1];
  const ghost = join(work, 'gone', 'module.mjs');
  argv[1] = ghost;
  try {
    assert.equal(isMain(pathToFileURL(ghost).href), true);
    assert.equal(isMain(pathToFileURL(join(work, 'gone', 'other.mjs')).href), false);
  } finally {
    argv[1] = kept;
  }
});

finish();
