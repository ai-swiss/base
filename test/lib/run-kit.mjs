// Shared test setup helpers for the run, server and run-return suites (deduplicates kit & hut setup across test files).

import assert from 'node:assert/strict';
import { cpSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { digestOfTool } from '../../src/core/allowances.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { resolveRealpath } from '../../src/core/paths.mjs';
import { loadState } from '../../src/core/sources.mjs';
import { opChange } from '../../src/ops/change.mjs';
import { opKeep } from '../../src/ops/keep.mjs';
import { agreeFolder, REPO_ROOT } from './harness.mjs';

/** Copy `examples/mountain-hut` into `join(work, name)` and give first agreement. @param {string} work @param {string} name */
export function copyAgreedHut(work, name) {
  const dir = join(work, name);
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), dir, { recursive: true });
  agreeFolder(dir);
  return dir;
}

/**
 * Give first agreement to a `kit` folder and write an allowance file covering every named tool script.
 * @param {string} root @param {string} outside @param {string[]} toolNames
 */
export async function agreeAndAllowKit(root, outside, toolNames) {
  const { config, catalog } = loadConfig({ configPath: null, langFlag: 'en', standDir: outside, rootDir: root });
  const s0 = loadState('disk', { standDir: root });
  const shown = await opChange(s0, {}, { catalog, config, standDir: root, wait: false });
  const witness = 'witness' in shown.result ? shown.result.witness : null;
  const kept = await opKeep(s0, { witness }, { catalog, config, standDir: root });
  assert.equal(kept.result?.outcome, 'kept', `the first agreement of the kit: ${JSON.stringify(kept.result)}`);
  const s1 = loadState('disk', { standDir: root });
  const allowances = join(outside, 'allowances.jsonl');
  const real = resolveRealpath(root);
  writeFileSync(allowances, toolNames.map((name) => {
    const address = `kit#tool-${name}`;
    return JSON.stringify(['allow', real, address, '2026-12-06', [[address, digestOfTool(s1.facts, address)]]]);
  }).join('\n') + '\n');
  return { config, catalog, allowances };
}
