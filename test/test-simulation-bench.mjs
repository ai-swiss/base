#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["sandboxed-evaluation-run-store"]},"title":{"en":"Simulation bench tests (`test/test-simulation-bench.mjs`): no vendor key goes to another host, `--failed` converges, the run store index.","fr":"Tests du banc de simulations (`test/test-simulation-bench.mjs`): aucune clé de fournisseur ne part vers un autre hôte, `--failed` converge, l'index du registre des exécutions."}}
// The simulation bench (simulations/run.mjs and its modules) and the Run Store it writes: where a key of tier 2 may
// go, what the bench keeps of a run, `--failed` until nothing failed, a writer that prints nothing, and an index
// with a torn line. Tier 2 talks here to a model on this machine that this file serves; no key leaves it.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync, readdirSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_ROOT, createSuite, track } from './lib/harness.mjs';

const BENCH = join(REPO_ROOT, 'simulations', 'run.mjs');
const { test, finish } = createSuite({ summary: 'SIMULATION BENCH SUMMARY', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });
const workRoot = mkdtempSync(join(tmpdir(), 'base-sim-bench-'));

// The environment of the shell without any variable that tier 2 reads, so that a key of the machine never takes part.
function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (/^(SIM_|BASE_LLM_)/.test(name) || /^(XAI|OPENAI|ANTHROPIC)_API_KEY$/.test(name)) delete env[name];
  }
  delete env.BASE_CONFIG;
  return { ...env, ...extra };
}

// The bench as a child that does not block this process: the model it talks to is served from here.
function bench(args, env, timeoutMs = 240000) {
  return new Promise((done, fail) => {
    const child = track(spawn(process.execPath, [BENCH, ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] }));
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); fail(new Error(`simulations/run.mjs ${args.join(' ')} did not end within ${timeoutMs / 1000} s:\n${stdout}${stderr}`)); }, timeoutMs);
    child.stdout.on('data', (c) => { stdout += c; });
    child.stderr.on('data', (c) => { stderr += c; });
    child.on('close', (status) => { clearTimeout(timer); done({ status, stdout, stderr }); });
  });
}

// A model on this machine in the OpenAI form. It records every request; `reply(body, n)` answers the n-th.
async function mockModel(reply) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const parsed = body ? JSON.parse(body) : null;
      requests.push({ url: req.url, authorization: req.headers.authorization ?? null, apiKey: req.headers['x-api-key'] ?? null, body: parsed });
      const [status, answer] = reply(parsed, requests.length);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(answer));
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}/v1`, requests, close: () => new Promise((ok) => server.close(ok)) };
}

const text = (content) => [200, { choices: [{ message: { role: 'assistant', content } }] }];
const toolCalls = (calls) => [200, { choices: [{ message: { role: 'assistant', content: '', tool_calls: calls.map(([name, args], i) => ({ id: `c${i}`, type: 'function', function: { name, arguments: JSON.stringify(args) } })) } }] }];

function storeRuns(store) {
  return readFileSync(join(store, 'index.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

function runOf(store, runId) {
  return JSON.parse(readFileSync(join(store, 'runs', runId, 'run.json'), 'utf8'));
}

try {
  // A leftover SIM_USER_BASE_URL beside a vendor key would hand that key to another host.
  await test('tier 2: a vendor key never reaches SIM_USER_BASE_URL; the run is refused with exit 2 before any request', async () => {
    const model = await mockModel(() => text('hello'));
    try {
      for (const key of ['OPENAI_API_KEY', 'XAI_API_KEY', 'ANTHROPIC_API_KEY', 'BASE_LLM_API_KEY']) {
        const r = await bench(['--tier', '2', '--id', 'SIM-04'], cleanEnv({ [key]: `secret-${key}`, SIM_USER_BASE_URL: model.url, SIM_USER_MODEL: 'm' }));
        assert.equal(model.requests.length, 0, `${key} was sent to SIM_USER_BASE_URL: ${JSON.stringify(model.requests.map((q) => q.authorization ?? q.apiKey))}`);
        assert.equal(r.status, 2, `exit with ${key}: ${r.stdout}${r.stderr}`);
        assert.match(r.stderr, new RegExp(`SIM_USER_BASE_URL is set, but the key in use is ${key}`), r.stderr);
        assert.doesNotMatch(r.stdout, /SIM-04/, 'a simulation was played');
      }
    } finally {
      await model.close();
    }
  });

  await test('tier 2: an unknown SIM_USER_PROTOCOL, a key without a model, and the whole bench without --all are refused with exit 2', async () => {
    const model = await mockModel(() => text('hello'));
    try {
      const proto = await bench(['--tier', '2', '--id', 'SIM-04'], cleanEnv({ SIM_USER_API_KEY: 'k', SIM_USER_BASE_URL: model.url, SIM_USER_MODEL: 'm', SIM_USER_PROTOCOL: 'gemini' }));
      assert.equal(proto.status, 2, proto.stderr);
      assert.match(proto.stderr, /SIM_USER_PROTOCOL is "gemini"; it takes openai or anthropic/);
      const noModel = await bench(['--tier', '2', '--id', 'SIM-04'], cleanEnv({ SIM_USER_API_KEY: 'k', SIM_USER_BASE_URL: model.url }));
      assert.equal(noModel.status, 2, noModel.stderr);
      assert.match(noModel.stderr, /set SIM_USER_MODEL/);
      const whole = await bench(['--tier', '2'], cleanEnv({ SIM_USER_API_KEY: 'k', SIM_USER_BASE_URL: model.url, SIM_USER_MODEL: 'm' }));
      assert.equal(whole.status, 2, whole.stderr);
      // The count the refusal names is that of the catalog, the one source of the bench.
      const count = JSON.parse(readFileSync(join(REPO_ROOT, 'simulations', 'catalog.json'), 'utf8')).simulations.length;
      assert.match(whole.stderr, new RegExp(`--all\\b.*\\b${count}\\b`));
      assert.equal(model.requests.length, 0, 'a refused run sent a request');
    } finally {
      await model.close();
    }
  });

  // The persona asks once, the assistant calls two tools (one refused by base), then answers.
  await test('tier 2: SIM_USER_API_KEY goes to SIM_USER_BASE_URL; each tool call keeps the verdict of base; a failed run keeps its models and transcript', async () => {
    const store = join(workRoot, 'live-store');
    const model = await mockModel((body) => {
      if (!body.tools) return text('We need to book a group of ten.');
      const turns = body.messages.filter((m) => m.role === 'assistant').length;
      if (turns === 0) return toolCalls([['base_find', { words: ['--exact', 'group'] }], ['base_at', { address: 'nowhere/at-all' }]]);
      return text('Follow reception/group-booking.');
    });
    try {
      const ok = await bench(['--tier', '2', '--id', 'SIM-04', '--out', store], cleanEnv({ SIM_USER_API_KEY: 'sim-key', SIM_USER_BASE_URL: model.url, SIM_USER_MODEL: 'persona-m', SIM_AGENT_MODEL: 'agent-m' }));
      assert.equal(ok.status, 0, `${ok.stdout}${ok.stderr}`);
      assert.ok(model.requests.length === 3 && model.requests.every((q) => q.authorization === 'Bearer sim-key' && q.url === '/v1/chat/completions'), JSON.stringify(model.requests.map((q) => [q.url, q.authorization])));
      assert.deepEqual(model.requests.map((q) => q.body.model), ['persona-m', 'agent-m', 'agent-m']);
      const [line] = storeRuns(store);
      assert.equal(line.module_id, 'sim:tier2:SIM-04:openai:persona-m/agent-m');
      const calls = runOf(store, line.run_id).items[0].tool_calls;
      assert.deepEqual(calls.map(([name, verdict]) => [name, verdict]), [['base_find', 'fits'], ['base_at', 'R02']], JSON.stringify(calls));
    } finally {
      await model.close();
    }

    // A model that answers 500 to the assistant: the entry of the failure names the models and keeps the persona turn.
    const broken = await mockModel((body) => (body.tools ? [500, { error: 'down' }] : text('Hello there.')));
    try {
      const r = await bench(['--tier', '2', '--id', 'SIM-04', '--out', store], cleanEnv({ SIM_USER_API_KEY: 'sim-key', SIM_USER_BASE_URL: broken.url, SIM_USER_MODEL: 'persona-m' }));
      assert.equal(r.status, 1, `${r.stdout}${r.stderr}`);
      assert.match(r.stderr, /FAIL .*SIM-04[\s\S]*the model persona-m at 127\.0\.0\.1:\d+: http: 500/);
      const failedLine = storeRuns(store).find((l) => l.failed === 1);
      assert.equal(failedLine.module_id, 'sim:tier2:SIM-04:openai:persona-m/persona-m');
      const trace = runOf(store, failedLine.run_id);
      assert.equal(trace.items[0].scenario_checks[0][2], 'lacks');
      const blob = JSON.parse(readFileSync(join(store, 'blobs', 'sha256', trace.items[0].trace.slice(7)), 'utf8'));
      assert.equal(blob.detail.userTurn, 'Hello there.');
    } finally {
      await broken.close();
    }
  });

  await test('tier 2: words the model chooses are never read as options, and a malformed argument is named', async () => {
    const { wordsOfToolCall } = await import('../simulations/live.mjs');
    assert.deepEqual(wordsOfToolCall('base_find', { words: ['--exact', 'fee'] }).words, ['find', '--', '--exact', 'fee']);
    assert.deepEqual(wordsOfToolCall('base_find', { words: 'fee' }), { unfit: 'words' });
    assert.deepEqual(wordsOfToolCall('base_at', { address: '-C' }).words, ['at', '--', '-C']);
    assert.deepEqual(wordsOfToolCall('base_at', {}), { unfit: 'address' });
    assert.deepEqual(wordsOfToolCall('base_delete', {}), { unfit: 'tool' });
  });

  // A workflow that failed once and passes now: --failed plays it, keeps the pass, and the next --failed has nothing.
  await test('--failed: a workflow simulation that failed, then passes, is played once and --failed then ends with exit 0 and nothing to play', async () => {
    const store = join(workRoot, 'failed-store');
    mkdirSync(join(store, 'runs', '20260101T000000Z_AAAAAAAA'), { recursive: true });
    const failedRun = {
      schema: 'base.run.v1', run_id: '20260101T000000Z_AAAAAAAA', started_at: '2026-01-01T00:00:00.000Z', duration_ms: 1, git_rev: null,
      module_id: 'sim:tier0:SIM-12:end-user-locked', root_digest: null, semantic_tree_hash: null, trials: 1,
      summary: { passed: 0, failed: 1, hold: 0, lack: 1, pass_at_1_bps: 0, pass_all_k_bps: 0, pass_any_k_bps: 0 }, items: [], blobs: {},
    };
    writeFileSync(join(store, 'runs', failedRun.run_id, 'run.json'), JSON.stringify(failedRun) + '\n');
    writeFileSync(join(store, 'index.jsonl'), JSON.stringify({ run_id: failedRun.run_id, started_at: failedRun.started_at, module_id: failedRun.module_id, passed: 0, failed: 1, hold: 0, lack: 1 }) + '\n');

    const first = await bench(['--failed', '--out', store], cleanEnv());
    assert.equal(first.status, 0, `${first.stdout}${first.stderr}`);
    assert.match(first.stdout, /^PASS .*SIM-12 /m, first.stdout);
    assert.doesNotMatch(first.stdout, /BOUND/, 'the selected workflow was named, not played');
    const passLine = storeRuns(store).find((l) => l.run_id !== failedRun.run_id);
    assert.ok(passLine && /^sim:tier0:SIM-12:/.test(passLine.module_id) && passLine.passed === 1, JSON.stringify(storeRuns(store)));

    const second = await bench(['--failed', '--out', store], cleanEnv());
    assert.equal(second.status, 0, `${second.stdout}${second.stderr}`);
    assert.match(second.stdout, /--failed: no simulation failed in its latest entry of .*; nothing to play\./);
    assert.doesNotMatch(second.stdout, /SIM-\d\d/);
  });

  await test('a protocol walk keeps one entry whose index line is the one run-store builds from its run.json, with the git revision of the repository', async () => {
    const { gitRevision } = await import('../scripts/bench/run-store.mjs');
    const { indexLineOf } = await import('../src/core/run-store.mjs');
    const store = join(workRoot, 'shape-store');
    const r = await bench(['--id', 'SIM-04', '--out', store], cleanEnv());
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
    const [line] = storeRuns(store);
    const run = runOf(store, line.run_id);
    assert.deepEqual(line, indexLineOf(run));
    assert.deepEqual(Object.keys(line), ['run_id', 'started_at', 'duration_ms', 'git_rev', 'module_id', 'root_digest', 'semantic_tree_hash', 'trials', 'pass_at_1_bps', 'pass_all_k_bps', 'pass_any_k_bps', 'passed', 'failed', 'hold', 'lack']);
    assert.equal(line.git_rev, gitRevision(REPO_ROOT));
    assert.match(line.root_digest, /^sha256:[0-9a-f]{64}$/);
    assert.equal(run.scenario_checks.checked, 4);
  });

  // The two writers of SIM-16 run as children at once; one that prints nothing must fail the walk, not the bench.
  await test('SIM-16: a writer that prints no JSON fails the walk with a sentence naming its command, and no child is left', async () => {
    const { baseClient } = await import('../simulations/base-call.mjs');
    const { WALKS } = await import('../simulations/walks.mjs');
    const stand = join(workRoot, 'silent-writer.mjs');
    writeFileSync(stand, [
      "import { spawnSync } from 'node:child_process';",
      `const real = ${JSON.stringify(join(REPO_ROOT, 'dist', 'base.mjs'))};`,
      'const args = process.argv.slice(2);',
      "if (args.includes('keep')) process.exit(0);",
      "const r = spawnSync(process.execPath, [real, ...args], { stdio: 'inherit' });",
      'process.exit(r.status ?? 1);',
      '',
    ].join('\n'));
    const cwd = mkdtempSync(join(workRoot, 'sim16-'));
    // The folder is started with the real program; from then on every keep prints nothing.
    baseClient(cwd).changeKeep([['start', 'Race']]);
    const silent = baseClient(cwd, { program: stand });
    await assert.rejects(WALKS['SIM-16'](cwd, { ...silent, changeKeep: () => {} }), /^Error: base keep \S+ --edits - gave no JSON \(exit 0\): nothing printed$/);
    const slow = baseClient(cwd, { program: stand, timeoutMs: 50 });
    assert.throws(() => slow.call(['check']), /^Error: base check did not end within 0\.05 s$/);
  });

  await test('run store: a torn line of index.jsonl costs no run of the listing, and the next run starts on a line of its own', async () => {
    const { keepRun, openStore } = await import('../scripts/bench/run-store.mjs');
    const { opRuns, indexLineOf } = await import('../src/core/run-store.mjs');
    const store = join(workRoot, 'torn-store');
    openStore(store, store);
    const run = (n) => ({ schema: 'base.run.v1', run_id: `2026010${n}T000000Z_TORN000${n}`, started_at: `2026-01-0${n}T00:00:00.000Z`, module_id: `m${n}`, trials: 1, summary: { passed: 1, failed: 0, hold: 1, lack: 0, pass_at_1_bps: 10000 }, items: [], blobs: {} });
    keepRun(store, run(1), indexLineOf(run(1)));
    keepRun(store, run(2), indexLineOf(run(2)));
    // A crash during the append of a third run: its run.json is there, its line is half written.
    mkdirSync(join(store, 'runs', run(3).run_id), { recursive: true });
    writeFileSync(join(store, 'runs', run(3).run_id, 'run.json'), JSON.stringify(run(3)) + '\n');
    appendFileSync(join(store, 'index.jsonl'), JSON.stringify(indexLineOf(run(3))).slice(0, 25));

    const listed = opRuns(store, {});
    assert.deepEqual(listed.runs.map((r) => r.run_id), [run(3).run_id, run(2).run_id, run(1).run_id]);
    assert.equal(listed.total, 3);

    keepRun(store, run(4), indexLineOf(run(4)));
    const lines = readFileSync(join(store, 'index.jsonl'), 'utf8').split('\n');
    assert.deepEqual(JSON.parse(lines.at(-2)), JSON.parse(JSON.stringify(indexLineOf(run(4)))), 'the line of the next run was glued to the torn one');
    assert.equal(opRuns(store, {}).total, 4);

    // A run.json that is not JSON while the index is torn: the listing is refused with its run id, not shortened.
    writeFileSync(join(store, 'runs', run(1).run_id, 'run.json'), '{"torn');
    assert.throws(() => opRuns(store, {}), (err) => err.code === 'R04' && err.argument === run(1).run_id);
    assert.ok(!readdirSync(join(store, 'blobs', 'sha256')).some((n) => n.endsWith('.part')));
  });

  // Every key of a French entry names an English one, and the French summary of each tier carries its variables.
  await test('catalogs: the French catalog has the ids of the English one, and each tier summary names the same variables and codes', () => {
    const en = JSON.parse(readFileSync(join(REPO_ROOT, 'simulations', 'catalog.json'), 'utf8'));
    const fr = JSON.parse(readFileSync(join(REPO_ROOT, 'simulations', 'catalog.fr.json'), 'utf8'));
    assert.deepEqual(Object.keys(fr.tiers).sort(), en.tiers.map((t) => String(t.id)).sort());
    assert.deepEqual(Object.keys(fr.personas).sort(), en.personas.map((p) => p.id).sort());
    assert.deepEqual(Object.keys(fr.stages).sort(), en.stages.map((s) => s.id).sort());
    assert.deepEqual(Object.keys(fr.simulations).sort(), en.simulations.map((s) => s.id).sort());
    const tokens = (s) => [...new Set(s.match(/\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b|\b[A-Z]\d{2,3}\b|--[a-z-]+|\bW\d+\b/g) || [])].sort();
    for (const t of en.tiers) {
      assert.deepEqual(tokens(fr.tiers[String(t.id)].summary), tokens(t.summary), `tier ${t.id}: the French summary names other variables, codes or words of the command line`);
    }
    for (const s of en.simulations) {
      const codes = (list) => [...new Set(list.join(' ').match(/\b[A-Z]\d{2,3}\b|\b[a-z]+_[a-z_]+bps\b/g) || [])].sort();
      assert.deepEqual(codes(fr.simulations[s.id].assertions), codes(s.assertions), `${s.id}: the French assertions name other codes or rates`);
    }
  });
} finally {
  rmSync(workRoot, { recursive: true, force: true });
}

finish();
