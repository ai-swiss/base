#!/usr/bin/env node
// X226 scale probe: measure flat `.base/objects/` lookup and `keep` latency at 1,000 vs 50,000 objects.
// Usage: node test/bench/objects-scale.mjs [count=50000]

import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { keepAgreed, openAgreed } from '../../src/core/agreed.mjs';
import { serializeManifest } from '../../src/core/plain.mjs';

const maxCount = Number(process.argv[2] || 50000);
const work = mkdtempSync(join(tmpdir(), 'base-x226-scale-'));

function measureAt(/** @type {number} */ count) {
  const dir = join(work, `n-${count}`);
  const objDir = join(dir, '.base', 'objects');
  mkdirSync(objDir, { recursive: true });
  const text = Buffer.from('# Root\nBASE: 2.0.\n\nWork.\n');
  const h = createHash('sha256').update(text).digest('hex');
  writeFileSync(join(dir, 'AGENTS.md'), text);
  writeFileSync(join(objDir, h), text);
  const m = serializeManifest({ files: new Map([['AGENTS.md', { sha: h, size: text.length }]]), witness: `v3:${'a'.repeat(64)}`, previous: null, date: '2026-12-06T00:00:00.000Z' });
  const mHash = createHash('sha256').update(m).digest('hex');
  writeFileSync(join(objDir, mHash), m);
  writeFileSync(join(dir, '.base', 'kept'), m);

  for (let i = 0; i < count; i++) {
    const buf = Buffer.from(`obj-${i}\n`);
    const sha = createHash('sha256').update(buf).digest('hex');
    writeFileSync(join(objDir, sha), buf);
  }
  const t0 = performance.now();
  const K = openAgreed(dir);
  K.differing(['AGENTS.md']);
  const openMs = performance.now() - t0;

  const t1 = performance.now();
  const out = keepAgreed(dir, { named: new Map([['a.md', Buffer.from('# A\n')]]), witness: `v3:${'b'.repeat(64)}`, base: K.id });
  const keepMs = performance.now() - t1;
  return { count, openMs: Math.round(openMs * 10) / 10, keepMs: Math.round(keepMs * 10) / 10, outcome: out.kind };
}

try {
  const small = measureAt(1000);
  const large = measureAt(maxCount);
  console.log(JSON.stringify({ platform: process.platform, small, large }, null, 2));
} finally {
  rmSync(work, { recursive: true, force: true });
}
