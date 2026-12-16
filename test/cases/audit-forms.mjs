#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-http","mcp-stdio"],"mechanism":["local-mcp-multi-root-server"]},"title":{"en":"Audit lock form tests (`test/cases/audit-forms.mjs`).","fr":"Tests des formes de verrou d'audit (`test/cases/audit-forms.mjs`)."}}
// The two forms of the audit record that a measure decides between, behind AUDIT_LOCK of src/server/audit.mjs. Without the
// lock: each record is one whole line, each writer chains its own lines from its first, no lock file is made, and a
// lock left by a crash refuses nothing. With it: the chain runs through the file, and a lock left standing refuses the
// call. In both the start line names the volume of the file.
//
// Run: node test/cases/audit-forms.mjs

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { createSuite, REPO_ROOT } from '../lib/harness.mjs';

const { test, finish } = createSuite({ summary: 'AUDIT FORMS', source: new URL(import.meta.url), declares: /^await test\(/gm });

const mod = (/** @type {string} */ rel) => import(pathToFileURL(join(REPO_ROOT, rel)).href);
import { AUDIT_LOCK, openAudit } from '../../src/server/audit.mjs';
const { sha256Hex } = await mod('src/core/hash.mjs');
const { volumeType } = await mod('src/core/volume.mjs');
const { RefusalError } = await mod('src/core/envelope.mjs');

const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-audit-forms-')));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

/**
 * A fresh audit file and configuration folder, and `count` writers of it in the form `lock`.
 * @param {string} name @param {boolean | undefined} lock @param {number} [count]
 */
function writers(name, lock, count = 1) {
  const dir = join(work, name);
  const configDir = join(dir, 'config');
  mkdirSync(configDir, { recursive: true });
  const file = join(dir, 'audit.jsonl');
  const open = () => openAudit({ file, standDir: work, configDir, lockTimeLimit: 0, words: false, lock });
  return { file, configDir, list: Array.from({ length: count }, open) };
}

const linesOf = (/** @type {string} */ file) => readFileSync(file, 'utf8').split('\n');
const digest = (/** @type {string} */ line) => `sha256:${sha256Hex(Buffer.from(line, 'utf8'))}`;

/** The lock file of an audit file, as a crash would leave it. @param {string} configDir @param {string} file */
function plantLock(configDir, file) {
  writeFileSync(join(configDir, `audit-${sha256Hex(Buffer.from(realpathSync.native(file), 'utf8')).slice(0, 32)}.lock`), '{"host":"elsewhere"}\n');
}

await test('AUDIT_LOCK is the one switch: a boolean, and the form a writer takes when none is named', async () => {
  assert.equal(typeof AUDIT_LOCK, 'boolean');
  const { file, configDir, list: [plain] } = writers('switch', undefined);
  await plain.append({ event: 'start' });
  plantLock(configDir, file);
  const refused = await plain.append({ event: 'call' }).then(() => null, (/** @type {unknown} */ err) => err);
  assert.equal(refused !== null, AUDIT_LOCK, `AUDIT_LOCK is ${AUDIT_LOCK}, and a lock left standing ${refused === null ? 'refused nothing' : 'refused the call'}`);
});

await test('without the lock: two writers on one file, each line whole, each writer chaining its own lines from its first', async () => {
  const { file, configDir, list: [a, b] } = writers('own-chains', false, 2);
  const perWriter = 5;
  for (let i = 0; i < perWriter; i++) {
    await a.append({ event: 'call', subject: `a${i}` });
    await b.append({ event: 'call', subject: `b${i}` });
  }
  const lines = linesOf(file);
  assert.equal(lines.at(-1), '', 'the file ends with a line feed');
  const records = lines.slice(0, -1).map((l) => [l, JSON.parse(l)]);
  assert.equal(records.length, perWriter * 2);
  for (const who of ['a', 'b']) {
    const own = records.filter(([, r]) => r.subject.startsWith(who));
    assert.equal(own[0][1].previous, null, `${who}: its first line starts its chain`);
    for (let i = 1; i < own.length; i++) assert.equal(own[i][1].previous, digest(own[i - 1][0]), `${who}: line ${i + 1} chains its own line before`);
  }
  assert.deepEqual(readdirSync(configDir), [], 'no lock file is made');
});

await test('without the lock: a lock left by a crash refuses no call, and a line removed later still shows in its writer\'s chain', async () => {
  const { file, configDir, list: [w] } = writers('crash', false);
  await w.append({ event: 'start' });
  plantLock(configDir, file);
  await w.append({ event: 'call', subject: 'after the crash' });
  await w.append({ event: 'call', subject: 'next' });
  const lines = linesOf(file).slice(0, -1);
  assert.equal(JSON.parse(lines[1]).subject, 'after the crash');
  // The line of the middle removed: the chain of its writer no longer holds.
  const kept = [lines[0], lines[2]];
  assert.notEqual(JSON.parse(kept[1]).previous, digest(kept[0]));
  assert.equal(JSON.parse(kept[1]).previous, digest(lines[1]));
});

await test('without the lock: the start line names the volume of the file too, and a call line does not', async () => {
  const { file, list: [w] } = writers('own-volume', false);
  await w.append({ event: 'start' });
  await w.append({ event: 'call', subject: 'a' });
  const [start, call] = linesOf(file).slice(0, -1).map((l) => JSON.parse(l));
  assert.equal(start.volume, volumeType(join(work, 'own-volume')));
  assert.deepEqual(Object.keys(start).slice(-3), ['volume', 'version', 'previous']);
  assert.ok(!Object.hasOwn(call, 'volume'), 'a call line names the volume');
});

await test('with the lock: the chain runs through the file, a lock left standing refuses with R04 not read, and the start line names the volume', async () => {
  const { file, configDir, list: [a, b] } = writers('locked', true, 2);
  await a.append({ event: 'start' });
  await b.append({ event: 'call', subject: 'b' });
  const lines = linesOf(file).slice(0, -1);
  assert.equal(JSON.parse(lines[1]).previous, digest(lines[0]), 'the second writer chains the line before it in the file');
  const start = JSON.parse(lines[0]);
  assert.equal(start.volume, volumeType(join(work, 'locked')));
  assert.ok(!Object.hasOwn(JSON.parse(lines[1]), 'volume'), 'a call line does not repeat the volume');
  assert.deepEqual(Object.keys(start).slice(-3), ['volume', 'version', 'previous']);
  plantLock(configDir, file);
  const err = await a.append({ event: 'call' }).then(() => null, (/** @type {any} */ e) => e);
  assert.ok(err instanceof RefusalError, String(err));
  assert.deepEqual([err.code, err.refusalCause], ['R04', 'not read']);
});

await test('with the lock: a line longer than the blocks read from the end is chained whole', async () => {
  const { file, list: [w] } = writers('long-line', true);
  // Three blocks and a half of 64 KiB, so the last line is read across blocks.
  await w.append({ event: 'call', subject: 'long', words: 'x'.repeat(3.5 * 65536) });
  await w.append({ event: 'call', subject: 'after' });
  const lines = linesOf(file).slice(0, -1);
  assert.equal(JSON.parse(lines[1]).previous, digest(lines[0]));
});

await test('the volume of a folder is a name the program knows, a number it does not, or unknown where the system answers none', () => {
  const type = volumeType(work);
  assert.match(type, /^(apfs|nfs|ext4|btrfs|xfs|tmpfs|overlay|cifs|smb2|fuse|ntfs|vfat|exfat|type 0x[0-9a-f]+|unknown)$/, type);
  assert.equal(volumeType(join(work, 'no such folder')), 'unknown');
  assert.ok(!existsSync(join(work, 'no such folder')));
});

finish();
