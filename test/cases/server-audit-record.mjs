#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-http","mcp-stdio"],"mechanism":["local-mcp-multi-root-server"]},"title":{"en":"Audit record forms and CLI audit (`test/cases/server-audit-record.mjs`): fragments, stderr forwarding, and CLI `BASE_AUDIT`.","fr":"Formes du journal d'audit et audit CLI (`test/cases/server-audit-record.mjs`): fragments, transfert sur sortie d'erreur et `BASE_AUDIT` en ligne de commande."}}
// The audit record (program 4.7): a record is one write that ends with its line feed, so a write stopped half way
// leaves a fragment that the next record ends and the reader names, and never glues to it; `--audit -` writes the
// record to standard error; `keep` and `run` on the command line append to the record that `BASE_AUDIT` names.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { agreeFolder, createSuite, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';
import { captureStderr } from '../lib/in-process.mjs';
import { openAudit, readAuditRecord } from '../../src/server/audit.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'SERVER AUDIT RECORD', source: new URL(import.meta.url), declares: /^await test\(/gm });

delete process.env.BASE_CONFIG;
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-ts-audit-')));
process.env.XDG_CONFIG_HOME = join(work, 'config');
const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const sha = (/** @type {string} */ t) => `sha256:${createHash('sha256').update(t, 'utf8').digest('hex')}`;
/** @param {string} file */
const writer = (file) => openAudit({ file, standDir: work, configDir: join(work, 'config', 'base'), lockTimeLimit: 5, words: false });

await test('a write stopped half way leaves a fragment: the next record ends it, is read whole, and the reader names the fragment', async () => {
  const file = join(work, 'torn.jsonl');
  const audit = writer(file);
  await audit.append({ event: 'start', folders: {}, pin: null, write: false, run: false, allowances: [] });
  const torn = '{"time":"2026-12-06T00:00:00.000Z","event":"call","folder":"hut","subj';
  writeFileSync(file, readFileSync(file, 'utf8') + torn);
  const { text } = await captureStderr(() => audit.append({ event: 'call', folder: 'hut', subject: null, tool: 'find' }));
  assert.match(text, /fragment/, `the writer does not say it ended a fragment: ${text}`);
  const lines = readAuditRecord(readFileSync(file, 'utf8'));
  assert.deepEqual(lines.map((l) => ('fragment' in l ? `fragment ${l.line}` : `${l.record.event} ${l.line}`)), ['start 1', 'fragment 2', 'call 3']);
  const last = /** @type {any} */ (lines[2]).record;
  assert.equal(last.tool, 'find');
  assert.equal(last.previous, sha(torn), 'the chain does not go through the fragment');
});

await test('--audit - writes each record to standard error, chained, its start line naming the volume stderr, and writes no file', () => {
  const hut = join(work, 'hut-stderr');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
  agreeFolder(hut);
  const input = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'find', arguments: { words: ['booking'] } } },
  ].map((m) => JSON.stringify(m)).join('\n') + '\n';
  const r = runNode(CLI, ['-C', hut, 'serve', '--audit', '-'], { input, env: { BASE_CONFIG: '' } });
  const lines = readAuditRecord(r.stderr.split('\n').filter((l) => l.startsWith('{')).join('\n') + '\n');
  assert.deepEqual(lines.map((l) => ('record' in l ? l.record.event : 'fragment')), ['start', 'call'], r.stderr);
  assert.equal(/** @type {any} */ (lines[0]).record.volume, 'stderr', 'the start line on standard error names no volume');
  assert.equal(/** @type {any} */ (lines[1]).record.previous, sha(r.stderr.split('\n').find((l) => l.startsWith('{')) ?? ''));
});

await test('keep and run on the command line append their line to the record BASE_AUDIT names', () => {
  const hut = join(work, 'hut-cli');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
  agreeFolder(hut);
  const file = join(work, 'cli.jsonl');
  const env = { BASE_CONFIG: '', BASE_AUDIT: file };
  const edits = `${JSON.stringify(['write', 'file', 'season.md', '# Season\n\nOpen in June.\n'])}\n`;
  const shown = JSON.parse(runNode(CLI, ['-C', hut, '--json', 'change', '--edits', '-'], { input: edits, env }).stdout);
  runNode(CLI, ['-C', hut, '--json', 'keep', shown.result.witness, '--edits', '-'], { input: edits, env });
  runNode(CLI, ['-C', hut, '--json', 'run', 'reception/booking#tool-quote', '2'], { env });
  const records = readAuditRecord(readFileSync(file, 'utf8')).map((l) => /** @type {any} */ (l).record);
  assert.deepEqual(records.map((r) => [r.event, r.tool]), [['started', 'keep'], ['call', 'keep'], ['started', 'run'], ['call', 'run']], 'change is recorded, or keep and run lack started+call');
  assert.equal(records[0].call_id, records[1].call_id);
  assert.equal(records[1].witness, shown.result.witness);
  assert.equal(records[0].previous, null);
});

await test('the call line of a run holds the run witness of its result: the shown call and the one that ran, null for a tool that has none', () => {
  const dupont = join(work, 'dupont-witness');
  cpSync(join(REPO_ROOT, 'examples', 'dupont-quotes'), dupont, { recursive: true });
  agreeFolder(dupont);
  const file = join(work, 'run-witness.jsonl');
  const env = { BASE_CONFIG: '', BASE_AUDIT: file };
  const run = (/** @type {string} */ dir, /** @type {string[]} */ args) => JSON.parse(runNode(CLI, ['-C', dir, '--json', 'run', ...args], { env }).stdout);
  const values = ['dispatch#tool-send-quote', 'recipient=a@b.example', 'quote_id=Q1'];
  const shown = run(dupont, values);
  assert.deepEqual([shown.refusal?.code, shown.refusal?.cause], ['R06', 'call not shown'], JSON.stringify(shown.refusal));
  const ran = run(dupont, [...values, '--expect', shown.result.witness]);
  assert.equal(ran.result?.executed, 'yes', JSON.stringify(ran.refusal));
  const hut = join(work, 'hut-witness');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
  agreeFolder(hut);
  const none = run(hut, ['reception/booking#tool-quote', '2']);
  assert.equal(none.result?.witness ?? null, null);
  const calls = readAuditRecord(readFileSync(file, 'utf8')).map((l) => /** @type {any} */ (l).record).filter((r) => r.event === 'call');
  assert.deepEqual(calls.map((r) => [r.tool, r.run_witness]), [['run', shown.result.witness], ['run', ran.result.witness], ['run', null]]);
  assert.equal(ran.result.witness, shown.result.witness);
});

await test('a record with lines removed is said: the server start names the first line that does not chain, and check under BASE_AUDIT remarks it', () => {
  const hut = join(work, 'hut-chain');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
  agreeFolder(hut);
  const file = join(work, 'chain.jsonl');
  const env = { BASE_CONFIG: '', BASE_AUDIT: file };
  for (const name of ['a', 'b']) {
    const line = JSON.stringify(['write', 'file', `${name}.md`, `# ${name}\n\nText.\n`]);
    const edits = `${line}\n`;
    const shown = JSON.parse(runNode(CLI, ['-C', hut, '--json', 'change', '--edits', '-'], { input: edits, env }).stdout);
    runNode(CLI, ['-C', hut, '--json', 'keep', shown.result.witness, '--edits', '-'], { input: edits, env });
  }
  const whole = JSON.parse(runNode(CLI, ['-C', hut, '--json', 'check'], { env }).stdout);
  assert.equal(whole.result.remarks.find((/** @type {any} */ row) => row.kind === 'audit'), undefined, 'a whole record is remarked');
  const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean);
  assert.equal(lines.length, 4);
  // The started and call lines of the first keep go: the line that follows them no longer chains.
  writeFileSync(file, `${lines.slice(2).join('\n')}\n`);
  const checked = JSON.parse(runNode(CLI, ['-C', hut, '--json', 'check'], { env }).stdout);
  const remark = checked.result.remarks.find((/** @type {any} */ row) => row.kind === 'audit');
  assert.ok(remark && String(remark.message).includes('chain broken at line 1'), JSON.stringify(checked.result.remarks));
  const served = runNode(CLI, ['-C', hut, 'serve', '--audit', file], { input: '', env: { BASE_CONFIG: '' } });
  assert.match(served.stderr, /^audit: .*chain\.jsonl: line 1 does not chain to the line before it/m, served.stderr);
});

await test('serve --http with --audit - writes the address and its token on standard output, so that the forwarded record holds no token', async () => {
  const hut = join(work, 'hut-token');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
  agreeFolder(hut);
  const { spawn } = await import('node:child_process');
  const { freePort } = await import('../lib/harness.mjs');
  const port = await freePort();
  const child = spawn(process.execPath, [CLI, '-C', hut, 'serve', '--http', String(port), '--audit', '-'], { env: { ...process.env, BASE_CONFIG: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  const deadline = Date.now() + 30000;
  while (!/#token=/.test(out) && Date.now() < deadline && child.exitCode === null) await new Promise((r) => setTimeout(r, 50));
  child.kill('SIGTERM');
  await new Promise((r) => child.once('close', r));
  assert.match(out, new RegExp(`^studio: http://127\\.0\\.0\\.1:${port}/#token=[A-Za-z0-9_-]{43}\\n`), `stdout: ${out} stderr: ${err}`);
  assert.ok(!err.includes('#token='), 'the token reached standard error, the stream of the record');
  assert.deepEqual(readAuditRecord(err.split('\n').filter((l) => l.startsWith('{')).join('\n') + '\n').map((l) => /** @type {any} */ (l).record?.event), ['start']);
});

finish();
