#!/usr/bin/env node
/**
 * Workflows of a person and an assistant, each named by its id (W1, W2, ...) and played end to end on a fresh folder
 * against dist/base.mjs: over the MCP server on standard input and on HTTP, on the command line alone, across several
 * roots, with packages, tools under an `Effect:` line, evaluation, feedback and a tracker, the two sheets and the work
 * ledger. simulations/run.mjs plays each one as the simulation of simulations/catalog.json that it stands for.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import http from 'node:http';

import {
  BASE_BIN, REPO_ROOT as BUILD_DIR, agreeFirst, caseArgs, createSuite, endProcess, git, runBase, runNode, startHttpServer, track, useHermeticGit,
} from './lib/harness.mjs';
import { WITNESS_DIGITS } from '../src/core/witness.mjs';

// The bench outside the program (program §2.15, The bench): `test` with plays, trials, scenarios, a Run Store and
// the strict gate of finding.
/** @param {string[]} args @param {Parameters<typeof runNode>[2]} [opts] */
const runBench = (args, opts = {}) => runNode(join(BUILD_DIR, 'scripts', 'bench.mjs'), args, opts);

const GUIDE_EDITS = readFileSync(resolve(BUILD_DIR, 'data/guide.edits'), 'utf8');

useHermeticGit();

/**
 * Write the line of a grant by `base allow "<grant>"`, printed then written with the digest of its list, in a file
 * outside the folder; returns the file, for `serve --allowances`.
 */
function allowGrant(dir, grant, file = join(mkTmp('allow'), 'allowances.jsonl')) {
  const shown = runBase(['-C', dir, '--json', 'allow', grant, '--allowances', file]);
  assert.equal(shown.status, 0, shown.stdout + shown.stderr);
  const written = runBase(['-C', dir, 'allow', grant, '--expect', JSON.parse(shown.stdout).result.digest, '--allowances', file]);
  assert.equal(written.status, 0, written.stdout + written.stderr);
  return file;
}

function mkTmp(prefix) {
  return mkdtempSync(join(tmpdir(), `base20-sim-${prefix}-`));
}

/**
 * Clean MCP stdio JSON-RPC client speaking newline-delimited JSON-RPC 2.0
 * directly to a live `node dist/base.mjs serve ...` subprocess.
 */
class McpStdioClient {
  constructor(cwd, extraArgs = []) {
    this.proc = track(spawn(process.execPath, [BASE_BIN, '-C', cwd, 'serve', ...extraArgs], {
      stdio: ['pipe', 'pipe', 'pipe'],
    }));
    this.nextId = 1;
    this.pending = new Map();
    this.stderr = '';
    let buf = '';
    this.proc.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let nl;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        if (msg.id != null && this.pending.has(msg.id)) {
          const { resolve: res } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          res(msg);
        }
      }
    });
    this.proc.stderr.on('data', (d) => { this.stderr += d.toString('utf8'); });
  }

  request(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolveReq, rejectReq) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        rejectReq(new Error(`MCP timeout on ${method} (stderr: ${this.stderr})`));
      }, 10000);
      this.pending.set(id, {
        resolve: (msg) => {
          clearTimeout(timer);
          resolveReq(msg);
        },
      });
      this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  async init() {
    const res = await this.request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'base-sim', version: '2.0.0' },
    });
    assert.ok(res.result && res.result.protocolVersion, `init failed: ${JSON.stringify(res)}`);
    this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} }) + '\n');
    return res.result;
  }

  async listTools() {
    const res = await this.request('tools/list', {});
    assert.ok(res.result && Array.isArray(res.result.tools), `tools/list failed: ${JSON.stringify(res)}`);
    return res.result.tools;
  }

  async callTool(name, args = {}) {
    const res = await this.request('tools/call', { name, arguments: args });
    assert.ok(res.result, `tools/call ${name} protocol error: ${JSON.stringify(res)}`);
    return res.result;
  }

  async close() {
    try { this.proc.stdin.end(); } catch {}
    await endProcess(this.proc);
  }
}

function httpReq(port, path, opts = {}) {
  return new Promise((res, rej) => {
    const r = http.request({
      host: '127.0.0.1',
      port,
      path,
      method: opts.method || 'GET',
      headers: opts.headers || {},
    }, (resp) => {
      const chunks = [];
      resp.on('data', (c) => chunks.push(c));
      resp.on('end', () => res({ status: resp.statusCode, headers: resp.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    r.on('error', rej);
    if (opts.body) r.write(opts.body);
    r.end();
  });
}

// `--only W1,W7` plays those workflows alone (simulations/run.mjs plays the workflows of its simulations this way), and
// `--list` prints each workflow with its axes. An identifier that names no workflow of this file is refused, never
// ignored. A workflow that a simulation of simulations/catalog.json stands for (WORKFLOW of simulations/walks.mjs) takes
// its axes from that simulation; one that no simulation stands for carries its own.
if (process.env.BASE_SIM_FILTER !== undefined) {
  console.error('test/simulations.mjs: BASE_SIM_FILTER is not read; give the workflows as arguments: node test/simulations.mjs --only W1,W7');
  process.exit(2);
}
const { only, list } = caseArgs(process.argv.slice(2), 'test/simulations.mjs');
const { test: runSim, finish } = createSuite({
  summary: 'SIMULATIONS SUMMARY',
  source: new URL(import.meta.url),
  declares: /^await runSim\('(W\d+):/gm,
  idOf: (name) => name.slice(0, name.indexOf(':')),
  select: only,
  list,
});


// ---------------------------------------------------------------------------
// W1: a folder of plain notes is started over MCP on standard input, and the guide is installed and found.
// ---------------------------------------------------------------------------
await runSim('W1: Cold-start SME adoption over MCP stdio (start + guide.edits + Guide discovery)', async () => {
  const tmp = mkTmp('w1');
  try {
    // The notes the person had before the folder was started.
    writeFileSync(join(tmp, 'notes.md'), '# Pricing notes\n\nWe charge 195 CHF for 3-6 nights.\n');

    const mcp = new McpStdioClient(tmp, ['--write']);
    try {
      await mcp.init();
      const tools = (await mcp.listTools()).map((t) => t.name);
      assert.ok(tools.includes('change') && tools.includes('keep'), `Missing write tools: ${tools.join(', ')}`);

      // check reports a folder that is not declared (E232).
      const chk0 = await mcp.callTool('check', {});
      assert.deepEqual(chk0.structuredContent.state, ['none', 'E232']);

      // Preview of `start` with the whole of guide.edits.
      const fullChange = JSON.stringify(['start', 'Atelier Horloger SA']) + '\n' + GUIDE_EDITS;
      const prev = await mcp.callTool('change', { edits: fullChange });
      assert.equal(prev.structuredContent.exit, 0, JSON.stringify(prev.structuredContent));
      // The Guide holds files that are no Markdown: the server prints the change whole and does not write it
      // (R05 `not through the server`, program §4.2): the person keeps it at a terminal.
      assert.equal(prev.structuredContent.result.refused, 'not through the server', JSON.stringify(prev.structuredContent.result.refused));
      // The Guide writes one file per line of data/guide.edits.
      const guideWrites = prev.structuredContent.result.files.filter((w) => w.path.startsWith('guide/'));
      const expectedGuideFiles = GUIDE_EDITS.trim().split('\n').length;
      assert.equal(guideWrites.length, expectedGuideFiles, `the Guide writes ${guideWrites.length} files, guide.edits lists ${expectedGuideFiles}`);
      // The card of SIM-01, in each language of simulations/, says the same number, so that it cannot drift.
      for (const [file, said] of [['catalog.json', /installs (\d+) files under/], ['catalog.fr.json', /installe les (\d+) fichiers sous/]]) {
        const card = readFileSync(resolve(BUILD_DIR, 'simulations', /** @type {string} */ (file)), 'utf8');
        assert.equal(Number(/** @type {RegExp} */ (said).exec(card)?.[1]), expectedGuideFiles, `simulations/${file}: the card of SIM-01 says another number of Guide files than guide.edits lists`);
      }
      const witness = prev.structuredContent.result.witness;
      assert.ok(typeof witness === 'string' && witness.startsWith('v3:'), `Missing v3 witness: ${witness}`);

      // keep on the server is refused, and writes nothing; the same keep at a terminal writes it.
      const throughServer = await mcp.callTool('keep', { witness, edits: fullChange });
      assert.deepEqual([throughServer.structuredContent.refusal?.code, throughServer.structuredContent.refusal?.cause], ['R05', 'not through the server'], JSON.stringify(throughServer.structuredContent));
      assert.ok(!existsSync(join(tmp, 'AGENTS.md')), 'a refused keep wrote AGENTS.md');
      const committed = runCliJson(tmp, ['keep', witness, '--edits', '-'], { input: fullChange });
      assert.equal(committed.status, 0, committed.stdout);
      assert.equal(committed.json.result.outcome, 'kept');

      // The folder is now valid, with no error, and the guide is in it.
      const chk1 = await mcp.callTool('check', {});
      assert.deepEqual(chk1.structuredContent.state, ['valid']);
      assert.equal(chk1.structuredContent.result.errors, 0);
      // N406 (no `Views:` value) is withdrawn in 2.0: SIM-01 says no notice.
      assert.equal(chk1.structuredContent.result.notices, 0, 'SIM-01 says no notice');
      assert.deepEqual(chk1.structuredContent.result.findings, [], 'SIM-01 says no finding');

      // `find` reaches the ways of working of the guide.
      const found = await mcp.callTool('find', { words: ['adopt', 'folder'] });
      assert.equal(found.structuredContent.exit, 0);
      assert.ok(found.structuredContent.result.rows.some((f) => f.address === 'guide/shape-this-folder'), 'SIM-01: find adopt folder leads to guide/shape-this-folder');

      // `start` writes AGENTS.md and no harness file (promise D4): the pointer of a harness is proposed by `connect`.
      assert.ok(!existsSync(join(tmp, 'CLAUDE.md')), 'start wrote CLAUDE.md');
    } finally {
      await mcp.close();
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// W2: a day of work over MCP on standard input, with the server in its default read-only mode.
// ---------------------------------------------------------------------------
await runSim('W2: Daily read-only work session over MCP stdio (find -> at --pack -> table[key] -> why -> R06)', async () => {
  const tmp = mkTmp('w2');
  try {
    writeFileSync(join(tmp, 'AGENTS.md'), [
      '# Alpine Hospitality SA',
      'BASE: 2.0.',
      '',
      '## Rules',
      '',
      '### Always confirm cancellation fees before booking',
      '',
      'State the 48-hour CHF cancellation fee window before confirming.',
      '',
      '## Ways of working',
      '',
      '### Handle reservation inquiry',
      'Use when: a guest asks for room availability, rates, or booking confirmation.',
      '',
      '1. Check [Nightly rates](rates.md#nightly-rates) and optional [House manual](manual.md#house-manual).',
      '2. Apply [Always confirm cancellation fees before booking](AGENTS.md#always-confirm-cancellation-fees-before-booking).',
      '',
    ].join('\n'));
    writeFileSync(join(tmp, 'manual.md'), '# Manual\n\n## House manual\n\n' + 'Detailed seasonal housekeeping and shuttle bus notes. '.repeat(80) + '\n');
    writeFileSync(join(tmp, 'rates.md'), [
      '# Pricing',
      '',
      '## Nightly rates',
      'Table: Nights',
      'Ranges: Nights',
      'Decides: Rate CHF',
      '',
      '| Nights | Rate CHF |',
      '| --- | --- |',
      '| ..2 | 220 |',
      '| 3..6 | 195 |',
      '| 7.. | 170 |',
      '',
    ].join('\n'));

    // No --write: the server reads only.
    const mcp = new McpStdioClient(tmp, []);
    try {
      await mcp.init();
      const tools = (await mcp.listTools()).map((t) => t.name);
      assert.ok(!tools.includes('keep'), 'keep MUST NOT be exposed without --write');

      // The person asks about rates; the assistant calls find.
      const found = await mcp.callTool('find', { words: ['guest', 'rates', 'booking'] });
      assert.equal(found.structuredContent.exit, 0, JSON.stringify(found.structuredContent));
      const top = found.structuredContent.result.rows[0];
      assert.equal(top.address, 'handle-reservation-inquiry');

      // A pack under a tight budget keeps the rules that must be followed and lists the long manual in omitted.
      const pack = await mcp.callTool('at', { address: 'handle-reservation-inquiry', pack: 400 });
      assert.equal(pack.structuredContent.exit, 0, JSON.stringify(pack.structuredContent));
      assert.ok(pack.content[0].text.includes('48-hour CHF cancellation fee'), 'Delivered rule body missing from pack');
      assert.ok(
        pack.structuredContent.result.omitted.some((o) => o.address === 'manual.md#house-manual'),
        `Expected manual.md#house-manual in omitted: ${JSON.stringify(pack.structuredContent.result.omitted)}`
      );

      // The row of the table that answers a stay of five nights.
      const row = await mcp.callTool('at', { address: 'rates.md#nightly-rates[5]' });
      assert.equal(row.structuredContent.exit, 0, JSON.stringify(row.structuredContent));
      assert.ok(row.content[0].text.includes('195'), `Expected 195 CHF for 5 nights: ${row.content[0].text}`);

      // `why` says where the rule comes from.
      const why = await mcp.callTool('why', {
        rule: '.#always-confirm-cancellation-fees-before-booking',
        way_of_working: 'handle-reservation-inquiry',
      });
      assert.equal(why.structuredContent.exit, 0, JSON.stringify(why.structuredContent));
      assert.equal(why.structuredContent.result.answer, 'delivered', JSON.stringify(why.structuredContent.result));
      assert.equal(why.structuredContent.result.reason, 'inside .');

      // keep on a read-only server is refused R06.
      const refused = await mcp.callTool('keep', { witness: `v3:${'0'.repeat(WITNESS_DIGITS)}`, edits: '["set","handle-reservation-inquiry","Due","2026-12-01"]\n' });
      assert.equal(refused.structuredContent.refusal.code, 'R06');
    } finally {
      await mcp.close();
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// W3: the `Effect:` line of a tool decides what the server runs, over MCP on standard input.
// ---------------------------------------------------------------------------
await runSim('W3: Tool effect gating over MCP stdio (allowance lines of "* (read)" and "mail (external)")', async () => {
  const tmp = mkTmp('w3');
  try {
    mkdirSync(join(tmp, 'ops/tools'), { recursive: true });
    writeFileSync(join(tmp, 'AGENTS.md'), '# Tools Corp\nBASE: 2.0.\n');
    writeFileSync(join(tmp, 'ops/AGENTS.md'), '# Operations\n');
    writeFileSync(join(tmp, 'ops/tools/SKILL.md'), [
      '---',
      'name: tools',
      'description: Operations tools for quotes and external notices.',
      '---',
      '# Operations tools',
      '',
      '## Tool: quote',
      'Script: calc.mjs',
      'Effect: quote.calc (read): computes a deterministic CHF quote',
      'Input: nights, number',
      '',
      '| nights | gives |',
      '| --- | --- |',
      '| 5 | CHF 975 |',
      '',
      '## Tool: notify',
      'Script: send.mjs',
      'Effect: mail.send: sends an external email notice',
      'Input: to, text',
      '',
      '| to | gives |',
      '| --- | --- |',
      '| guest | sent |',
      '',
    ].join('\n'));
    writeFileSync(join(tmp, 'ops/tools/calc.mjs'), 'process.stdout.write("CHF 975\\n");\n');
    writeFileSync(join(tmp, 'ops/tools/send.mjs'), 'process.stdout.write("sent\\n");\n');

    // The code is agreed, and the person allowed "* (read)": the reading tool runs, mail.send is refused R06.
    await agreeFirst(tmp);
    const mcpRead = new McpStdioClient(tmp, ['--run', '--expose-tools', '--allowances', allowGrant(tmp, '* (read)')]);
    try {
      await mcpRead.init();
      const toolDefs = await mcpRead.listTools();
      const quoteTool = toolDefs.find((t) => t.name === 'tool_ops_tools_tool-quote');
      assert.ok(quoteTool, `Auto-exposed tool_ops_tools_tool-quote missing from tools/list: ${toolDefs.map((t) => t.name).join(', ')}`);
      assert.equal(quoteTool.annotations.readOnlyHint, true);
      assert.equal(quoteTool.annotations.destructiveHint, false);

      const ok = await mcpRead.callTool('run', { address: 'ops/tools#tool-quote', values: ['5'] });
      assert.equal(ok.isError, false, JSON.stringify(ok));
      assert.equal(ok.structuredContent.result.output, 'CHF 975\n');

      // The same tool, called as the MCP tool the server exposes for it.
      const okDirect = await mcpRead.callTool('tool_ops_tools_tool-quote', { nights: '5' });
      assert.equal(okDirect.isError, false, JSON.stringify(okDirect));
      assert.equal(okDirect.structuredContent.result.output, 'CHF 975\n');

      const denied = await mcpRead.callTool('run', { address: 'ops/tools#tool-notify', values: ['guest'] });
      assert.deepEqual([denied.structuredContent.refusal.code, denied.structuredContent.refusal.cause], ['R06', 'no allowance']);
    } finally {
      await mcpRead.close();
    }

    // With "mail (external)" allowed, mail.send, which is not idempotent, runs on the server with the witness of a
    // shown call.
    const mcpWrite = new McpStdioClient(tmp, ['--run', '--allowances', allowGrant(tmp, 'mail (external)')]);
    try {
      await mcpWrite.init();
      const shown = await mcpWrite.callTool('run', { address: 'ops/tools#tool-notify', values: ['guest'] });
      assert.deepEqual([shown.structuredContent.refusal.code, shown.structuredContent.refusal.cause], ['R06', 'call not shown']);
      const ok2 = await mcpWrite.callTool('run', { address: 'ops/tools#tool-notify', values: ['guest'], expect: shown.structuredContent.result.witness });
      assert.equal(ok2.isError, false, JSON.stringify(ok2));
      assert.equal(ok2.structuredContent.result.output, 'sent\n');
    } finally {
      await mcpWrite.close();
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// W4: a due date and a feedback item, opened and closed over MCP on standard input; a stale witness is refused.
// ---------------------------------------------------------------------------
await runSim('W4: Work ledger & feedback lifecycle over MCP stdio (Due + feedback -> change --from -> close -> R05)', { holds: ['B2.V33'],
  axes: { mechanism: ['stale-record-freshness', 'semantic-impact-due-dates', 'idempotent-witness-2pc-writes'], persona: ['team-lead'], stage: ['shaping-feedback'], door: ['Door B'], surface: ['mcp-stdio'] },
}, async () => {
  const tmp = mkTmp('w4');
  try {
    writeFileSync(join(tmp, 'AGENTS.md'), [
      '# Ledger Co',
      'BASE: 2.0.',
      '',
      '## Ways of working',
      '',
      '### Issue invoice',
      'Use when: issuing a monthly client invoice.',
      '',
      'Send the PDF invoice with IBAN details.',
      '',
    ].join('\n'));

    const mcp = new McpStdioClient(tmp, ['--write']);
    try {
      await mcp.init();

      // The facts of the first state, kept for `change --from` in a dot folder under the root: the server refuses a `facts:`
      // or `dir:` path outside its roots, R01 `source` (program §4.2, The tools).
      const initialFacts = await mcp.callTool('facts', {});
      mkdirSync(join(tmp, '.temp'), { recursive: true });
      const baseFactsPath = join(tmp, '.temp', 'base-facts.txt');
      // The text of every answer of the server starts with the head line of the folder it names; the facts follow it.
      const [factsHead, factsText] = initialFacts.content[0].text.split(/\n(.*)/s);
      assert.match(factsHead, /^folder: /);
      writeFileSync(baseFactsPath, factsText);

      // A due date and an open feedback item, previewed then written.
      const addChange = [
        JSON.stringify(['set', 'issue-invoice', 'Due', '2026-12-01']),
        JSON.stringify(['set', 'issue-invoice', 'meta.feedback-fb01', 'fb01 | 2026-11-22 | open | Missing QR-bill reference']),
      ].join('\n') + '\n';

      const prev1 = await mcp.callTool('change', { edits: addChange });
      const w1 = prev1.structuredContent.result.witness;
      const commit1 = await mcp.callTool('keep', { witness: w1, edits: addChange });
      assert.equal(commit1.structuredContent.result.outcome, 'kept');

      // `at` shows the due date and the feedback item.
      const entry = await mcp.callTool('at', { address: 'issue-invoice' });
      const entryTxt = entry.content[0].text;
      assert.ok(entryTxt.includes('2026-12-01'), `Due date missing: ${entryTxt}`);
      assert.ok(entryTxt.includes('Missing QR-bill reference'), `Feedback missing: ${entryTxt}`);

      // The witness of the last agreement, given again, is a replay: `unchanged`, and nothing is written, whatever
      // arguments come with it (CONCEPTION 4.1.8, step 2b).
      const closeChange = JSON.stringify(['set', 'issue-invoice', 'meta.feedback-fb01']) + '\n';
      const stale = await mcp.callTool('keep', { witness: w1, edits: closeChange });
      assert.equal(stale.structuredContent.result?.outcome, 'unchanged', JSON.stringify(stale.structuredContent.refusal));

      // A new preview, then the write, closes the feedback item.
      const prev2 = await mcp.callTool('change', { edits: closeChange });
      const w2 = prev2.structuredContent.result.witness;
      const commit2 = await mcp.callTool('keep', { witness: w2, edits: closeChange });
      assert.equal(commit2.structuredContent.result.outcome, 'kept');

      // `change --from` the facts of the first state names the way of working whose need changed: its `Due:` line moved.
      const imp = await mcp.callTool('change', { from: `facts:${baseFactsPath}` });
      assert.equal(imp.structuredContent.exit, 0, JSON.stringify(imp.structuredContent));
      assert.deepEqual(imp.structuredContent.result.needs.map((/** @type {any} */ n) => n.x), ['issue-invoice'], JSON.stringify(imp.structuredContent.result));
    } finally {
      await mcp.close();
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// W5: the co-thinker extension of Studio called over HTTP /ext-call, with a mock model.
// ---------------------------------------------------------------------------
await runSim('W5: Live Studio HTTP /ext-call with contrib/studio-cothinker/backend.mjs + mock LLM -> valid change', async () => {
  const tmp = mkTmp('w5');
  const cfgDir = mkTmp('w5-cfg');
  let mockLlm;
  let srv;
  try {
    writeFileSync(join(tmp, 'AGENTS.md'), [
      '# CoThinker Demo',
      'BASE: 2.0.',
      '',
      '## Ways of working',
      '',
      '### Greet visitor',
      'Use when: a visitor enters the reception.',
      '',
      'Offer water or coffee.',
      '',
    ].join('\n'));

    // A local mock of an OpenAI endpoint that answers a valid proposal.
    mockLlm = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({
          choices: [{
            message: {
              content: JSON.stringify({
                reply: 'Added a review date for Greet visitor.',
                questions: [],
                edits: [['set', 'greet-visitor', 'Due', '2026-12-15']],
              }),
            },
          }],
        }));
      });
    });
    await new Promise((r) => mockLlm.listen(0, '127.0.0.1', r));
    const llmPort = mockLlm.address().port;

    // A configuration outside the folder that declares contrib/studio-cothinker.
    const cfgPath = join(cfgDir, 'base.json');
    const backendPath = resolve(BUILD_DIR, 'contrib/studio-cothinker/backend.mjs');
    const panelPath = resolve(BUILD_DIR, 'contrib/studio-cothinker/panel.html');
    writeFileSync(cfgPath, JSON.stringify({
      studio_extensions: [{
        id: 'cothinker',
        label: 'Co-thinker',
        slot: 'thing-drawer',
        file: panelPath,
        backend: { cmd: [process.execPath, backendPath] },
      }],
    }, null, 2));

    // The backend is a program the server starts: only a server started with `--run` starts one (program 4.3).
    const server = await startHttpServer((p) => ['-C', tmp, '--config', cfgPath, 'serve', '--http', String(p), '--run'], {
      env: {
        BASE_LLM_BASE_URL: `http://127.0.0.1:${llmPort}/v1`,
        BASE_LLM_MODEL: 'mock-gpt',
        BASE_LLM_API_KEY: 'local-test',
      },
    });
    srv = server.proc;
    const { port, token } = server;

    // /studio-config lists the co-thinker extension.
    const cfgRes = await httpReq(port, '/studio-config', {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(cfgRes.status, 200);
    const cfgJson = JSON.parse(cfgRes.body);
    assert.ok(cfgJson.extensions.some((e) => e.id === 'cothinker'), `Missing cothinker in studio-config: ${cfgRes.body}`);

    // The handshake `hello`, which calls no model.
    const frameRes = await httpReq(port, '/ext/cothinker/', {
      method: 'GET',
      headers: {},
    });
    assert.equal(frameRes.status, 200, `ext frame failed (${frameRes.status})`);
    const frameCsp = String(frameRes.headers['content-security-policy'] || '');
    assert.ok(frameCsp.includes('sandbox allow-scripts') && frameCsp.includes("connect-src 'none'"), `Unexpected frame CSP: ${frameCsp}`);

    const helloRes = await httpReq(port, '/ext-call', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ extension: 'cothinker', payload: { form: 1, hello: true } }),
    });
    assert.equal(helloRes.status, 200, `hello failed (${helloRes.status}): ${helloRes.body}`);
    const helloJson = JSON.parse(helloRes.body);
    assert.ok(helloJson.module_id && helloJson.module_id.includes('studio-cothinker'));

    // /ext-call with a request of the person: the backend replies with valid edits.
    const extRes = await httpReq(port, '/ext-call', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        extension: 'cothinker',
        payload: {
          form: 1,
          ask: 'Please schedule a review of greet-visitor for 2026-12-15.',
          address: 'greet-visitor',
          kind: 'way of working',
          text: '### Greet visitor\nUse when: a visitor enters the reception.\n\nOffer water or coffee.\n',
          lang: 'en',
          before: [],
        },
      }),
    });
    assert.equal(extRes.status, 200, `ext-call failed (${extRes.status}): ${extRes.body}`);
    const extJson = JSON.parse(extRes.body);
    assert.ok(extJson.reply && extJson.reply.includes('review date'), `Unexpected reply: ${extRes.body}`);
    assert.ok(Array.isArray(extJson.edits) && extJson.edits.length === 1);

    // The proposed edits, given to `change` on /mcp, print with a valid witness.
    const changeStr = extJson.edits.map((e) => JSON.stringify(e)).join('\n') + '\n';
    const prevRes = await httpReq(port, '/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        jsonrpc: '2.0', id: 7, method: 'tools/call',
        params: { name: 'change', arguments: { edits: changeStr } },
      }),
    });
    assert.equal(prevRes.status, 200);
    const prevJson = JSON.parse(prevRes.body);
    assert.equal(prevJson.result.structuredContent.exit, 0);
    assert.ok(prevJson.result.structuredContent.result.witness.startsWith('v3:'));
  } finally {
    if (srv) await endProcess(srv);
    if (mockLlm) try { mockLlm.close(); } catch {}
    rmSync(tmp, { recursive: true, force: true });
    rmSync(cfgDir, { recursive: true, force: true });
  }
});

// `base -C <cwd> --json <args>` on the command line: its exit, its output and its envelope.
function runCliJson(cwd, args, { input = undefined, env = process.env } = {}) {
  const r = runBase(['-C', cwd, '--json', ...args], { input, env });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, json: JSON.parse(r.stdout) };
}

/** A change of edit lines, shown by `change --edits -`, then kept with the witness of that print and the same edits. */
function changeKeepCli(cwd, changeLines, env = process.env) {
  const change = Array.isArray(changeLines) ? changeLines.map((e) => JSON.stringify(e)).join('\n') + '\n' : changeLines;
  const prev = runCliJson(cwd, ['change', '--edits', '-'], { input: change, env });
  assert.equal(prev.status, 0, `change print failed: ${prev.stdout}`);
  const exp = prev.json.result.witness;
  assert.ok(exp, `change printed no witness: ${prev.stdout}`);
  const com = runCliJson(cwd, ['keep', exp, '--edits', '-'], { input: change, env });
  assert.equal(com.status, 0, `keep failed: ${com.stdout}`);
  return { preview: prev.json, commit: com.json };
}

// ---------------------------------------------------------------------------
// W6: a folder of working documents is adopted, one of them repaired, and the ways of working are found by the
// questions they answer (program §8.5, The first conversation; §8.9, The structure of the guide, item 2).
// ---------------------------------------------------------------------------
await runSim('W6: Brownfield existing-documents adoption + filename repair + top-5 retrieval proof + neighbour', async () => {
  const tmp = mkTmp('w6');
  try {
    // The working documents of the person, one of them with a code fence that is never closed (E201).
    mkdirSync(join(tmp, 'manuals'), { recursive: true });
    writeFileSync(join(tmp, 'manuals', 'warranty.md'), [
      '# Warranty Policy',
      '',
      '## Compressor coverage',
      '',
      'Heat-pump compressors carry a 5-year parts and labour warranty when serviced annually.',
      '',
      '## Thermostat coverage',
      '',
      'Room thermostats carry a 2-year replacement warranty.',
      '',
    ].join('\n'));
    writeFileSync(join(tmp, 'manuals', 'callout-rates.md'), '# Callout Rates\n\n## Weekend emergency\n\n```text\nWeekend callouts cost CHF 180 flat.\n');

    const mcp = new McpStdioClient(tmp, ['--write']);
    try {
      await mcp.init();

      // `start` alone is printed with `keep would be refused: new fault`, naming E201 in that file (the ratchet of keep,
      // CONCEPTION 4.1.9).
      const badStart = await mcp.callTool('change', { edits: JSON.stringify(['start', 'Helvetia Chauffage']) + '\n' });
      assert.equal(badStart.isError, false, JSON.stringify(badStart.structuredContent));
      assert.equal(badStart.structuredContent.result.refused, 'new fault');
      // The new faults are the findings gained that the ratchet stops: they carry their repair (Part 1, I.5.7).
      const badFindings = (badStart.structuredContent.result.findings?.gained ?? []).filter((/** @type {any[]} */ f) => f[4] !== null);
      assert.ok(badFindings.some((f) => f.code === 'E201' && String(f.place).includes('callout-rates.md')), JSON.stringify(badFindings));

      // `start` and a `replace` that repairs the file, in one change: a change that repairs is accepted on an invalid
      // state (program §8.5, The first conversation).
      const startAndRepair = [
        ['start', 'Helvetia Chauffage'],
        ['replace', 'manuals/callout-rates.md', '```text\nWeekend callouts cost CHF 180 flat.', 'Weekend callouts cost CHF 180 flat.'],
      ].map((e) => JSON.stringify(e)).join('\n') + '\n';

      const prev = await mcp.callTool('change', { edits: startAndRepair });
      assert.equal(prev.isError, false, JSON.stringify(prev.structuredContent));
      const commit = await mcp.callTool('keep', {
        witness: prev.structuredContent.result.witness,
        edits: startAndRepair,
      });
      assert.equal(commit.structuredContent.result.outcome, 'kept');

      // Now that the folder is valid, write the first agreed way of working
      const wayChange = JSON.stringify(['write', 'way of working', 'answer-warranty-claim', [
        '### Answer warranty claim',
        'Use when: a customer asks whether a heat-pump compressor or thermostat repair is under warranty.',
        '',
        '1. Check [Compressor coverage](manuals/warranty.md#compressor-coverage) and [Thermostat coverage](manuals/warranty.md#thermostat-coverage).',
        '2. Ask for the annual service invoice before confirming coverage.',
      ].join('\n')]) + '\n';
      const prevWay = await mcp.callTool('change', { edits: wayChange });
      assert.equal(prevWay.isError, false, JSON.stringify(prevWay.structuredContent));
      const comWay = await mcp.callTool('keep', {
        witness: prevWay.structuredContent.result.witness,
        edits: wayChange,
      });
      assert.equal(comWay.structuredContent.result.outcome, 'kept');

      // Each of three questions finds its way of working among the first five answers, and a neighbour question finds
      // its own passage (program §8.9, The structure of the guide, item 2).
      const q1 = await mcp.callTool('find', { words: ['compressor', 'warranty'], limit: 5 });
      const hits1 = q1.structuredContent.result.rows.map((r) => r.address);
      assert.ok(hits1.includes('manuals/warranty.md#compressor-coverage'), `Missing compressor passage in top-5: ${hits1}`);

      const q2 = await mcp.callTool('find', { words: ['weekend', 'callout'], limit: 5 });
      const hits2 = q2.structuredContent.result.rows.map((r) => r.address);
      assert.ok(hits2.includes('manuals/callout-rates.md#weekend-emergency'), `Missing weekend passage in top-5: ${hits2}`);

      // The neighbour: "thermostat replacement", searched among passages, finds thermostat-coverage and not
      // weekend-emergency.
      const neighbour = await mcp.callTool('find', { words: ['thermostat', 'replacement'], kind: 'passage', limit: 5 });
      const nHits = neighbour.structuredContent.result.rows.map((r) => r.address);
      assert.equal(nHits[0], 'manuals/warranty.md#thermostat-coverage');
      assert.ok(!nHits.includes('manuals/callout-rates.md#weekend-emergency'));
    } finally {
      await mcp.close();
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// W7: the proposition sheet before adoption, its filled export, then `start` (program §8.11, The two sheets).
// ---------------------------------------------------------------------------
await runSim('W7: Pre-adoption proposition sheet (.proposed/) -> filled return -> team sheet + Due review + start', async () => {
  const tmp = mkTmp('w7');
  const guideTmp = mkTmp('w7-guide');
  try {
    // The proposition.html of the release, taken from guide.edits in a scratch folder.
    changeKeepCli(guideTmp, [['start', 'Scratch']]);
    changeKeepCli(guideTmp, GUIDE_EDITS);
    const propHtml = readFileSync(join(guideTmp, 'guide/start/propose-adoption/proposition.html'), 'utf8');

    // Before adoption the folder holds working notes and `.proposed/2026-11-20_proposition.html`, where the
    // guide puts it, outside the state.
    writeFileSync(join(tmp, 'notes.md'), '# Shop Notes\n\nQuotes take too long; helicopter transport pricing arrives in December.\n');
    mkdirSync(join(tmp, '.proposed'), { recursive: true });

    const proposalObj = {
      form: 1,
      lang: 'fr',
      folder: 'atelier-alpin',
      date: '2026-11-20',
      starting_point: ['needs', 'documents'],
      title: 'Proposition pour Atelier Alpin',
      intro: "Ce qu'un assistant peut préparer pour vous.",
      summary: [{ title: 'Activité', lines: ['Devis clients et transport'] }],
      groups: [{ id: 'g1', title: "Ce que l'assistant fera" }],
      points: [
        {
          id: 'P1', group: 'g1', title: 'Préparer les réponses de devis',
          context: 'Les demandes arrivent par courriel. Le calcul prend du temps.',
          seen: "les notes de l'atelier", recommendation: "L'assistant prépare le brouillon et Claire valide.",
          verdict: 'yes', beyond: false,
        },
        {
          id: 'P2', group: 'g1', title: 'Chiffrer le transport hélicoptère',
          context: "La grille 2027 n'est pas encore reçue.",
          seen: "les notes de l'atelier", recommendation: 'Attendre la grille 2027.',
          verdict: 'later', condition: 'grille 2027 reçue', person: 'Noa', beyond: false,
        },
      ],
      choices: [
        {
          id: 'C1', title: 'Organisation', context: 'Comment ranger le travail.',
          options: [
            { id: 'moment', label: 'Par moment du travail', detail: 'Réception puis atelier', recommended: true },
            { id: 'role', label: 'Par personne', detail: 'Une partie par rôle' },
          ],
        },
        {
          id: 'C2', title: 'Par où commencer', context: 'Première tâche.',
          options: [
            { id: 'p1', label: 'Les devis clients', detail: 'Gain immédiat', recommended: true },
            { id: 'doc', label: 'Trier les notes', detail: 'Plus lent' },
          ],
        },
      ],
      more_ideas: [],
      structure: ['Une partie principale et les notes existantes conservées.'],
      never: ['Envoyer un devis sans relecture humaine.'],
      limits: [{ text: 'Ne connaît pas les accords oraux.', fact: 'notes.md' }],
    };
    const proposalJson = JSON.stringify(proposalObj);
    const proposalSha = createHash('sha256').update(proposalJson, 'utf8').digest('hex');
    const filledHtml = propHtml.replace(
      /(<script[^>]*id="proposition"[^>]*>)[\s\S]*?(<\/script>)/,
      `$1${proposalJson}$2`
    );
    writeFileSync(join(tmp, '.proposed', '2026-11-20_proposition.html'), filledHtml);

    // Nothing of the folder exists yet: the root has no AGENTS.md (E232).
    const preCheck = runCliJson(tmp, ['check']);
    assert.deepEqual(preCheck.json.state, ['none', 'E232']);

    // The person returns `2026-11-22_proposition-filled.md`, whose state block names proposal_sha256.
    const stateBlock = {
      form: 1,
      date: '2026-11-22',
      answered_by: ['Claire', 'Noa'],
      starting_point: ['needs', 'documents'],
      proposal_sha256: proposalSha,
      answers: {
        P1: { answer: 'yes', condition: '', person: '', review: '', nuance: '' },
        P2: { answer: 'none', condition: 'grille 2027 recue', person: 'Noa', review: '2026-12-22', nuance: '' },
      },
      choices: { C1: { option: 'moment', nuance: '' }, C2: { option: 'p1', nuance: '' } },
      more_ideas_nuance: '',
    };
    // The return is written as the sheet exports it, then read back as the guide asks of the assistant: the digest it
    // names must be that of the proposal the sheet on disk carries, recomputed from the file and not from this test.
    const returnPath = join(tmp, '.proposed', '2026-11-22_proposition-filled.md');
    writeFileSync(returnPath, `# Proposition\n\n<!-- base-proposition ${JSON.stringify(stateBlock).replace(/-->/g, '--\\u003e')} -->\n`);
    const returned = JSON.parse(/<!-- base-proposition (\{[\s\S]*?\}) -->/.exec(readFileSync(returnPath, 'utf8'))[1]);
    const sheetOnDisk = readFileSync(join(tmp, '.proposed', '2026-11-20_proposition.html'), 'utf8');
    const proposalOnDisk = /<script[^>]*id="proposition"[^>]*>([\s\S]*?)<\/script>/.exec(sheetOnDisk)[1];
    assert.equal(returned.proposal_sha256, createHash('sha256').update(proposalOnDisk, 'utf8').digest('hex'), 'the return names the digest of another proposal than the sheet on disk');

    // The assistant writes `decisions/2026-11-22-adoption.md` (with `Due:` on P2) and `start` in one change, then the
    // rule and the way of working of P1.
    changeKeepCli(tmp, [
      ['start', 'Atelier Alpin'],
      ['write', 'file', 'decisions/2026-11-22-adoption.md', [
        '# Adoption: Atelier Alpin',
        '',
        'Answered on 2026-11-22 by Claire and Noa.',
        '',
        '## P1: Prepare quote replies',
        '',
        '- Kept as: yes',
        '',
        '## P2: Helicopter transport',
        'Due: 2026-12-22 later: grille 2027 recue (Noa)',
        '',
        '- Kept as: later',
        '',
      ].join('\n')],
    ]);
    changeKeepCli(tmp, [
      ['write', 'rule', '.#never-send-unreviewed-quotes', '### Never send unreviewed quotes\n\nPrepare quote drafts only; a human always reviews and sends.\n'],
      ['write', 'way of working', 'prepare-quote-reply', [
        '### Prepare quote reply',
        'Use when: a client asks for a workshop quote.',
        '',
        '1. Follow the scope agreed in [P1](decisions/2026-11-22-adoption.md#p1-prepare-quote-replies) and consult [Shop Notes](notes.md).',
      ].join('\n')],
    ]);

    // `check --on 2026-12-25` brings back P2, the item answered `Later`, and the facts link the card to the way of
    // working that cites it.
    const dueCheck = runCliJson(tmp, ['check', '--on', '2026-12-25']);
    assert.deepEqual(dueCheck.json.state, ['valid']);
    assert.ok(JSON.stringify(dueCheck.json.result.due).includes('p2-helicopter-transport'));

    const cardAt = runCliJson(tmp, ['at', 'decisions/2026-11-22-adoption.md#p1-prepare-quote-replies']);
    assert.equal(cardAt.json.exit, 0, JSON.stringify(cardAt.json.refusal));
    const linkedFrom = runCliJson(tmp, ['facts', 'edge']).json.result.lines.filter((l) => l[3] === 'decisions/2026-11-22-adoption.md#p1-prepare-quote-replies').map((l) => l[1]);
    assert.ok(JSON.stringify(linkedFrom).includes('prepare-quote-reply'), JSON.stringify(linkedFrom));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(guideTmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// W8: the command line alone, and `at --brief` to take the work up again after the context was compacted
// (program §8.6, The shaping protocol).
// ---------------------------------------------------------------------------
await runSim('W8: Pure CLI workflow without MCP + post-compaction `at --brief` + `change --from rev:<commit>`', async () => {
  const tmp = mkTmp('w8');
  try {
    git(tmp, 'init', '-q', '-b', 'main');

    changeKeepCli(tmp, [
      ['start', 'Cabinet Leman'],
      ['write', 'file', 'tariffs.md', '# Tariffs\n\n## Hourly rates\nTable: Role\nDecides: CHF\n\n| Role | CHF |\n| --- | --- |\n| partner | 320 |\n| associate | 210 |\n| else | 150 |\n'],
    ]);
    changeKeepCli(tmp, [
      ['write', 'rule', '.#state-hourly-rate-upfront', '### State hourly rate upfront\n\nAlways quote the applicable rate from [Hourly rates](tariffs.md#hourly-rates).\n'],
      ['write', 'way of working', 'open-matter', '### Open matter\nUse when: opening a new client engagement letter.\n\n1. Quote the rate from [Hourly rates](tariffs.md#hourly-rates).\n2. Draft the engagement summary.\n'],
    ]);
    // In a Git work tree keep makes the commit (Initial BASE): the tree is clean, and nothing is left to commit by hand.
    assert.equal(git(tmp, 'status', '--porcelain'), '', 'keep left the work tree uncommitted');

    // find, then `at`, then, after the context was compacted, `at --brief`.
    const fnd = runCliJson(tmp, ['find', 'engagement', 'letter']);
    assert.equal(fnd.json.result.rows[0].address, 'open-matter');

    const fullBody = runCliJson(tmp, ['at', 'open-matter']);
    const compactReentry = runCliJson(tmp, ['at', 'open-matter', '--brief']);
    assert.equal(compactReentry.status, 0);
    // `--brief` gives the way of working and its delivered rules, and leaves out the information it cites
    // (`tariffs.md`).
    const instrAddrs = compactReentry.json.result.texts.map((t) => t.address);
    assert.ok(instrAddrs.includes('open-matter'));
    assert.ok(instrAddrs.includes('.#state-hourly-rate-upfront'));
    assert.ok(!instrAddrs.includes('tariffs.md#hourly-rates'), '--brief must omit inert information passages');
    assert.ok(fullBody.json.result.texts.some((t) => t.address === 'tariffs.md#hourly-rates'));

    // A figure of a table changed with `row`, then `change --from` the commit before it (in a Git work tree keep
    // commits, so rev:HEAD is the state after the row).
    const beforeRow = git(tmp, 'rev-parse', 'HEAD').trim();
    changeKeepCli(tmp, [['row', 'tariffs.md#hourly-rates', 'associate', '230']]);
    const imp = runCliJson(tmp, ['change', '--from', `rev:${beforeRow}`]);
    assert.equal(imp.status, 0, imp.stdout);
    assert.deepEqual(imp.json.result.needs.map((/** @type {any} */ n) => n.x), ['open-matter'], `the print names the way of working whose reading changed: ${JSON.stringify(imp.json.result.needs)}`);
    assert.ok(JSON.stringify(imp.json.result.things).includes('tariffs.md#hourly-rates'), JSON.stringify(imp.json.result.things));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// W9: a mistake becomes a feedback item, then an example that fails and its neighbour, then the fix that makes
// both hold under the bench's `--strict-finding` (program §8.10, Feedback: one file per item; §2.15, The bench).
// ---------------------------------------------------------------------------
await runSim('W9: Live mistake -> feedback item -> failing example + neighbour -> fix -> bench `--strict-finding`', async () => {
  const tmp = mkTmp('w9');
  const cfgDir = mkTmp('w9-cfg');
  try {
    const bm25Path = resolve(BUILD_DIR, 'contrib/find-bm25f.mjs');
    const cfgPath = join(cfgDir, 'base.json');
    writeFileSync(cfgPath, JSON.stringify({ modules: { finding: [process.execPath, bm25Path] } }));

    changeKeepCli(tmp, [['start', 'Garage du Rhone']]);
    changeKeepCli(tmp, [
      ['write', 'part', 'feedback', '# Feedback\n\nField reports from reception.\n'],
      ['write', 'way of working', 'book-tyre-swap', '### Book tyre swap\nUse when: a driver wants seasonal winter or summer tyre mounting.\n\n1. Check bay availability.\n'],
      ['write', 'way of working', 'handle-breakdown-tow', '### Handle breakdown tow\nUse when: a vehicle is immobilized on the road and needs towing.\n\n1. Dispatch flatbed truck.\n'],
    ]);

    // The mistake is recorded as a feedback item; no rule changes yet.
    changeKeepCli(tmp, [
      ['write', 'file', 'feedback/fb-20261122-a1b2-puncture-missed.md', [
        '---',
        'id: fb-20261122-a1b2',
        'reported: 2026-11-22',
        'reporter: Marc',
        'severity: medium',
        'status: open',
        '---',
        '# Puncture repair missed',
        '',
        'Customer asked "fix slow nail puncture in rear wheel" and nothing matched [Book tyre swap](../AGENTS.md#book-tyre-swap).',
        '',
      ].join('\n')],
    ]);

    // An example that fails and its neighbour are written in `examples.md` before the fix.
    changeKeepCli(tmp, [
      ['write', 'file', 'examples.md', [
        '# Examples',
        '',
        '- fix slow nail puncture in rear wheel => book-tyre-swap',
        '- car stalled on highway needs flatbed tow => handle-breakdown-tow',
        '',
      ].join('\n')],
    ]);

    const findingCmd = `"${process.execPath}" "${bm25Path}"`;
    const beforeFix = runBench(['-C', tmp, '--config', cfgPath, '--finding', findingCmd, '--json', '--strict-finding']);
    assert.equal(beforeFix.status, 1, 'Expected strict-finding exit 1 before wording fix');
    assert.equal(JSON.parse(beforeFix.stdout).result.lack, 1);

    // `Use when:` of `book-tyre-swap` is narrowed and the feedback item closed: the example and its neighbour hold.
    changeKeepCli(tmp, [
      ['set', 'book-tyre-swap', 'Use when', 'a driver wants seasonal winter or summer tyre mounting, wheel balancing, or a nail puncture repair.'],
      ['set', 'feedback/fb-20261122-a1b2-puncture-missed.md', 'meta.status', 'fixed'],
    ]);

    const afterFix = runBench(['-C', tmp, '--config', cfgPath, '--finding', findingCmd, '--json', '--strict-finding']);
    assert.equal(afterFix.status, 0, afterFix.stdout);
    const res = JSON.parse(afterFix.stdout).result;
    assert.equal(res.hold, 2);
    assert.equal(res.lack, 0);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(cfgDir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// W10: a server for the people who use the folder: no `--write`, and the allowance line of "feedback.submit (local)"
// alone (program §8.10, Feedback: one file per item).
// ---------------------------------------------------------------------------
await runSim('W10: End-user locked-down MCP server (no keep, sanitized report-feedback tool only)', async () => {
  const tmp = mkTmp('w10');
  try {
    changeKeepCli(tmp, [['start', 'Clinique Dentaire']]);
    changeKeepCli(tmp, [
      ['write', 'way of working', 'schedule-hygiene', '### Schedule hygiene\nUse when: booking a dental cleaning.\n\n1. Check chair calendar.\n'],
      ['write', 'part', 'feedback', '# Feedback\n\nEnd-user reports.\n'],
    ]);

    // The tool `report-feedback` of Example F2 of the program, under `feedback/report-a-problem/`.
    mkdirSync(join(tmp, 'feedback/report-a-problem'), { recursive: true });
    const scriptText = [
      'import { createHash } from "node:crypto";',
      'import { existsSync, readdirSync, writeFileSync } from "node:fs";',
      'import { join } from "node:path";',
      // A tool of level local runs in a private copy of its code and writes at the root it is given in BASE_ROOT.
      'const root = process.env.BASE_ROOT;',
      'const plain = (s) => (s || "").replace(/\\s+/g, " ").replace(/[\\[\\]`<>]/g, "\'").trim();',
      'const [happened, expected, about] = process.argv.slice(2).map(plain);',
      'const day = "2026-11-22";',
      'const reporter = "end user";',
      'const title = happened.slice(0, 80);',
      'const named = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(\\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/.test(about);',
      'const file = !named ? "" : existsSync(join(root, about, "SKILL.md")) ? about + "/SKILL.md" : /\\.md$/.test(about) && existsSync(join(root, about)) ? about : "";',
      'const hex = createHash("sha256").update([day, reporter, file ? about : "", title].join("\\n")).digest("hex").slice(0, 4);',
      'const base = "fb-" + day.replaceAll("-", "") + "-" + hex;',
      'const taken = readdirSync(join(root, "feedback"));',
      'let id = base;',
      'for (let n = 2; taken.some((f) => f.startsWith(id + "-")); n++) id = base + "-" + n;',
      'const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "item";',
      'const text = ["---", "id: " + id, "reported: " + day, "reporter: \\"end user\\"", "severity: medium", "status: open", "---", "# " + title, "", "What happened: " + happened, "", "What was expected: " + expected, "", "About: " + (file ? "[" + about + "](../" + file + ")" : about), ""].join("\\n");',
      'writeFileSync(join(root, "feedback", id + "-" + slug + ".md"), text, { flag: "wx" });',
      'console.log(id);',
    ].join('\n') + '\n';
    // The scripts go in by the same change as the skill: a file written by hand after the first agreement is not
    // agreed code, and no tool runs on it (R03 `not yet agreed code`).
    changeKeepCli(tmp, [
      ['write', 'file', 'feedback/report-a-problem/report-feedback.mjs', scriptText],
      ['write', 'file', 'feedback/report-a-problem/send-alert.mjs', 'process.stdout.write("sent\\n");\n'],
      ['write', 'file', 'feedback/report-a-problem/SKILL.md', [
        '---',
        'name: report-a-problem',
        'description: Record an end-user feedback item safely.',
        '---',
        '# Report a problem',
        '',
        '1. Call the feedback tool below.',
        '',
        '## Tool: report-feedback',
        'Script: report-feedback.mjs',
        'Input: happened, text',
        'Input: expected, text',
        'Input: about, text',
        'Effect: feedback.submit (local): create a new feedback item under feedback/',
        '',
        '## Tool: send-alert',
        'Script: send-alert.mjs',
        'Input: subject, text',
        'Effect: mail.send: send outbound alert',
        '',
      ].join('\n')],
    ]);

    // The server: no `--write`, and `--run` with the one allowance line of "feedback.submit (local)".
    await agreeFirst(tmp);
    const mcp = new McpStdioClient(tmp, ['--run', '--allowances', allowGrant(tmp, 'feedback.submit (local)')]);
    try {
      await mcp.init();
      const tools = await mcp.listTools();
      assert.ok(!tools.some((t) => t.name === 'keep'), 'End-user server must NOT offer keep');

      // Calling `keep` anyway is refused with R06 `no permission`
      const writeAttempt = await mcp.callTool('keep', { witness: `v3:${'0'.repeat(WITNESS_DIGITS)}`, edits: '["drop","schedule-hygiene"]\n' });
      assert.equal(writeAttempt.structuredContent.refusal.code, 'R06');

      // A tool that no line lists (`mail.send`) is refused R06 `no allowance`.
      const ungrantedRun = await mcp.callTool('run', { address: 'feedback/report-a-problem#tool-send-alert', values: ['test'] });
      assert.deepEqual([ungrantedRun.structuredContent.refusal.code, ungrantedRun.structuredContent.refusal.cause], ['R06', 'no allowance']);

      // A report that holds `[bad](missing.md) <script>` is written so that the folder stays valid.
      const rep1 = await mcp.callTool('run', {
        address: 'feedback/report-a-problem#tool-report-feedback',
        values: ['happened=Slot [inject](missing.md) <tag> wrong', 'expected=30 min slot', 'about=nonexistent/target'],
      });
      assert.equal(rep1.structuredContent.exit, 0, JSON.stringify(rep1.structuredContent));
      const id1 = rep1.structuredContent.result.output.trim();
      assert.match(id1, /^fb-20261122-[0-9a-f]{4}$/);

      // A second report on the same day gets the suffix `-2` and overwrites nothing.
      const rep2 = await mcp.callTool('run', {
        address: 'feedback/report-a-problem#tool-report-feedback',
        values: ['happened=Slot [inject](missing.md) <tag> wrong', 'expected=30 min slot', 'about=nonexistent/target'],
      });
      assert.equal(rep2.structuredContent.result.output.trim(), `${id1}-2`);

      const chk = await mcp.callTool('check', {});
      assert.deepEqual(chk.structuredContent.state, ['valid']);
      const openItems = await mcp.callTool('find', { part: 'feedback', meta: ['status=open'] });
      assert.equal(openItems.structuredContent.result.rows.length, 2);
    } finally {
      await mcp.close();
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// W11: a folder grows parts, a rule replaces another (`Replaces:`), a heading becomes a skill folder and moves,
// under the view `pages-3` (program §8.6, The shaping protocol).
// ---------------------------------------------------------------------------
await runSim('W11: Multi-part architecture: `pages-3`, rule override (`Replaces:`), `convert`, `move` link rewrite', async () => {
  const tmp = mkTmp('w11');
  try {
    // `start` with the view `pages-3` (Door B) writes `INDEX.md`.
    changeKeepCli(tmp, [
      ['start', 'Hotel Bellevue', 'pages-3'],
      ['write', 'file', 'policy.md', '# Policy\n\n## Checkout\n\nStandard checkout is 11:00.\n'],
    ]);
    changeKeepCli(tmp, [
      ['write', 'rule', '.#standard-checkout-time', '### Standard checkout time\nMay be replaced.\n\nGuests check out by 11:00 per [Checkout](policy.md#checkout).\n'],
      ['write', 'part', 'front-desk', '# Front Desk\n\nGuest arrivals and departures.\n'],
      ['write', 'part', 'suites', '# VIP Suites\n\nPenthouse and diplomatic suites.\n'],
    ]);
    changeKeepCli(tmp, [
      ['write', 'way of working', 'front-desk/departure-bill', '### Departure bill\nUse when: preparing the final invoice at checkout.\n\n1. Verify key return against [Checkout](../policy.md#checkout).\n'],
      ['write', 'rule', 'suites#late-suite-checkout', '### Late suite checkout\nReplaces: ../AGENTS.md#standard-checkout-time\n\nSuite guests enjoy guaranteed 14:00 late checkout.\n'],
    ]);
    assert.ok(existsSync(join(tmp, 'INDEX.md')));
    assert.ok(existsSync(join(tmp, 'front-desk/INDEX.md')));

    // `front-desk/departure-bill` becomes a skill folder (`convert`), then moves to `suites/vip-departure`.
    const conv = changeKeepCli(tmp, [['convert', 'front-desk/departure-bill', 'skill']]);
    assert.equal(conv.commit.result.outcome, 'kept');
    assert.ok(existsSync(join(tmp, 'front-desk/departure-bill/SKILL.md')));

    const mv = changeKeepCli(tmp, [['move', 'front-desk/departure-bill', 'suites/vip-departure']]);
    assert.equal(mv.commit.result.outcome, 'kept');
    // The link `../policy.md#checkout` became `../../policy.md#checkout`, and the rules delivered follow the move.
    const chk = runCliJson(tmp, ['check']);
    assert.deepEqual(chk.json.state, ['valid']);
    assert.equal(chk.json.result.errors, 0);

    const whyRootRule = runCliJson(tmp, ['why', '.#standard-checkout-time', 'suites/vip-departure']);
    assert.equal(whyRootRule.json.result.answer, 'replaced');
    const whySuiteRule = runCliJson(tmp, ['why', 'suites#late-suite-checkout', 'suites/vip-departure']);
    assert.equal(whySuiteRule.json.result.answer, 'delivered');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// W12: a package published at v1.0.0, fetched, closed to the rules of its holder, its local origin not asked by
// `--behind`, then renewed at v1.1.0 (program §6, Packages).
// ---------------------------------------------------------------------------
await runSim('W12: Mounted package lifecycle: git v1.0.0 `fetch` -> closed rule boundary -> `--behind` asks https only -> v1.1.0 upgrade', async () => {
  const pubRepo = mkTmp('w12-pub');
  const holder = mkTmp('w12-holder');
  const cfgDir = mkTmp('w12-config');
  try {
    // The publisher makes a valid folder and tags it `v1.0.0`.
    git(pubRepo, 'init', '-q', '-b', 'main');
    changeKeepCli(pubRepo, [
      ['start', 'Swiss Payroll Pack'],
      ['write', 'file', 'rates.md', '# AVS Rates\n\n## Employee contribution\n\nEmployee AVS rate is 5.3%.\n'],
    ]);
    changeKeepCli(pubRepo, [
      ['write', 'way of working', 'check-avs', '### Check AVS\nUse when: verifying AVS social security deduction.\n\n1. Apply [Employee contribution](rates.md#employee-contribution).\n'],
    ]);
    // In a Git work tree keep makes the commit (Release v1.0.0): the tree is clean, and nothing is left to commit by hand.
    assert.equal(git(pubRepo, 'status', '--porcelain'), '', 'keep left the work tree uncommitted');
    git(pubRepo, 'tag', 'v1.0.0');

    // The holder makes a repository, writes a rule at its root, and fetches `v1.0.0` into `packs/avs`.
    git(holder, 'init', '-q', '-b', 'main');
    changeKeepCli(holder, [['start', 'Fiduciaire Romande']]);
    changeKeepCli(holder, [
      ['write', 'rule', '.#internal-french-greeting', '### Internal French greeting\n\nAlways open replies with Bonjour.\n'],
    ]);

    const { startGitHttpsServer } = await import('./lib/git-https.mjs');
    const gitHttps = await startGitHttpsServer({ avs: pubRepo });
    try {
      const repoUrl = gitHttps.url('avs');
      changeKeepCli(holder, [['fetch', 'packs/avs', repoUrl, 'v1.0.0']]);
      const chk1 = runCliJson(holder, ['check']);
      assert.deepEqual(chk1.json.state, ['valid']);

      // The rule at the root of the holder is not delivered to a way of working of the package (`above its package`).
      const whyHolderRule = runCliJson(holder, ['why', '.#internal-french-greeting', 'packs/avs/check-avs']);
      assert.notEqual(whyHolderRule.json.result.answer, 'delivered');

      // The publisher tags `v1.1.0` and the holder checks `--behind` against an allowed `https://` host vs an unlisted one.
      changeKeepCli(pubRepo, [['write', 'file', 'rates.md', '# AVS Rates\n\n## Employee contribution\n\nEmployee AVS rate is 5.3% (2027 ceiling CHF 148200).\n']]);
      // In a Git work tree keep makes the commit (Release v1.1.0): the tree is clean, and nothing is left to commit by hand.
      assert.equal(git(pubRepo, 'status', '--porcelain'), '', 'keep left the work tree uncommitted');
      git(pubRepo, 'tag', 'v1.1.0');

      writeFileSync(join(cfgDir, 'config.json'), JSON.stringify({ behind_hosts: ['127.0.0.1'] }));
      const pkgBehind = runCliJson(holder, ['--config', join(cfgDir, 'config.json'), 'check', '--packages', '--behind']);
      assert.equal(pkgBehind.status, 0);
      const row = pkgBehind.json.result.packages[0];
      assert.deepEqual([row.newest, row.behind], ['v1.1.0', 'yes'], `Expected v1.1.0 behind=yes: ${JSON.stringify(row)}`);

      changeKeepCli(holder, [['fetch', 'packs/avs', repoUrl, 'v1.1.0']]);
      const atUpgraded = runCliJson(holder, ['at', 'packs/avs/rates.md#employee-contribution']);
      assert.ok(JSON.stringify(atUpgraded.json.result.texts).includes('148200'));
    } finally {
      await gitHttps.close();
    }
  } finally {
    rmSync(pubRepo, { recursive: true, force: true });
    rmSync(holder, { recursive: true, force: true });
    rmSync(cfgDir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// W13: one HTTP server over several folders (`--folders`), and the offline Studio page of `--export` (program §4.5,
// The local port; §5.8, The export).
// ---------------------------------------------------------------------------
await runSim('W13: Multi-root HTTP server (`--folders sales=... --folders legal=...`) + offline `--export` bundle', async () => {
  const rootA = mkTmp('w13-sales');
  const rootB = mkTmp('w13-legal');
  const exportDir = mkTmp('w13-export');
  let srv;
  try {
    changeKeepCli(rootA, [['start', 'Sales Workspace']]);
    changeKeepCli(rootA, [
      ['write', 'way of working', 'send-proposal', '### Send proposal\nUse when: preparing a commercial proposal.\n\n1. Draft commercial terms.\n'],
    ]);
    changeKeepCli(rootB, [['start', 'Legal Workspace']]);
    changeKeepCli(rootB, [
      ['write', 'way of working', 'review-nda', '### Review NDA\nUse when: reviewing a mutual non-disclosure agreement.\n\n1. Check governing law is Swiss law.\n'],
    ]);

    const server = await startHttpServer((p) => ['-C', rootA, 'serve', '--http', String(p), '--folders', `sales=${rootA}`, '--folders', `legal=${rootB}`]);
    srv = server.proc;
    const { port, token } = server;

    // `initialize` lists experimental.base.roots in the order of the command line.
    const initHttp = await httpReq(port, '/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'w13', version: '1.0' } } }),
    });
    assert.deepEqual(JSON.parse(initHttp.body).result.capabilities.experimental.base.roots, ['sales', 'legal']);

    // The roots `sales` and `legal`, asked over the same `/mcp` connection.
    const callRoot = async (id, rootName) => {
      const r = await httpReq(port, '/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'find', arguments: { folder: rootName, kind: 'way of working' } } }),
      });
      return JSON.parse(r.body).result.structuredContent;
    };

    const sEnv = await callRoot(1, 'sales');
    const lEnv = await callRoot(2, 'legal');
    assert.ok(JSON.stringify(sEnv.result.rows).includes('send-proposal'));
    assert.ok(!JSON.stringify(sEnv.result.rows).includes('review-nda'));
    assert.ok(JSON.stringify(lEnv.result.rows).includes('review-nda'));

    // The offline page of `serve --export`: its envelope and its recorded answers.
    const outHtml = join(exportDir, 'sales-studio.html');
    const expRes = runCliJson(rootA, ['serve', '--export', outHtml]);
    assert.equal(expRes.status, 0);
    assert.equal(expRes.json.result.written, outHtml);
    const htmlBytes = readFileSync(outHtml, 'utf8');
    assert.ok(htmlBytes.includes('send-proposal'), 'Exported single-file Studio must embed recorded folder data');
    // The SVG namespace is a name given to createElementNS, never fetched: it alone is set aside.
    const addresses = htmlBytes.replace(/<script id="recorded"[\s\S]*?<\/script>/, '').split('http://www.w3.org/2000/svg').join('');
    assert.ok(!/https?:\/\/(?!127\.0\.0\.1)/.test(addresses), 'Exported Studio HTML must contain zero external network URLs');
  } finally {
    if (srv) await endProcess(srv);
    rmSync(rootA, { recursive: true, force: true });
    rmSync(rootB, { recursive: true, force: true });
    rmSync(exportDir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// W14: conversations of several turns played by the bench, `--play --trials 2 --jobs 2 --scenarios --out`, judged by a
// verifier (program §2.15, The bench).
// ---------------------------------------------------------------------------
await runSim('W14: Multi-trial CoW sandboxed `--play --trials 2 --jobs 2 --scenarios --out` + custom verifier', async () => {
  const tmp = mkTmp('w14');
  const cfgDir = mkTmp('w14-cfg');
  const runsDir = mkTmp('w14-runs');
  try {
    mkdirSync(join(tmp, 'billing/calc'), { recursive: true });
    writeFileSync(join(tmp, 'billing/calc/vat.mjs'), 'process.stdout.write(String(Math.round(Number(process.argv[2]) * 1.081)) + "\\n");\n');
    changeKeepCli(tmp, [['start', 'Eval Corp']]);
    changeKeepCli(tmp, [
      ['write', 'part', 'billing', '# Billing\n\nInvoicing and VAT.\n'],
    ]);
    changeKeepCli(tmp, [
      ['write', 'rule', 'billing#quote-gross-chf', '### Quote gross CHF\n\nAlways compute gross CHF with [calc](calc/SKILL.md).\n'],
      ['write', 'file', 'billing/calc/SKILL.md', [
        '---',
        'name: calc',
        'description: Compute Swiss gross amount with 8.1% VAT.',
        '---',
        '# Calc VAT',
        '',
        '1. Run `vat` tool below.',
        '',
        '## Tool: vat',
        'Script: vat.mjs',
        'Input: net, number',
        '',
        '| net | gives |',
        '| --- | --- |',
        '| 100 | 108 |',
        '',
      ].join('\n')],
      ['write', 'file', 'billing/examples.md', '# Examples\n\n- compute gross total for 100 CHF => calc\n'],
    ]);

    // A conversation module that plays a fixed script, and a verifier that checks that each play wrote in its own copy.
    const convScript = join(cfgDir, 'conv-mock.mjs');
    writeFileSync(convScript, [
      'import { readFileSync, writeFileSync } from "node:fs";',
      'import { join } from "node:path";',
      'const req = JSON.parse(readFileSync(0, "utf8"));',
      '// Mutate a file inside the CoW sandbox to prove real root stays untouched!',
      'writeFileSync(join(req.folder, "sandbox-marker.txt"), "touched-in-sandbox\\n");',
      'process.stdout.write(JSON.stringify({',
      '  module_id: "mock-conv-v1",',
      '  events: [',
      '    ["opened", "billing/calc", null],',
      '    ["opened", "billing#quote-gross-chf", null],',
      '    ["called", "billing/calc#tool-vat", "[\\"100\\"]"],',
      '    ["replied", null, "Gross total is 108 CHF."]',
      '  ]',
      '}) + "\\n");',
    ].join('\n'));

    const verifierScript = join(cfgDir, 'verifier.mjs');
    writeFileSync(verifierScript, [
      'import { existsSync, readFileSync } from "node:fs";',
      'import { join } from "node:path";',
      'const req = JSON.parse(readFileSync(0, "utf8"));',
      'const ok = req.module === "verifier" && req.id === "sandbox-probe" && existsSync(join(req.folder, "sandbox-marker.txt"));',
      'process.stdout.write(JSON.stringify({ verdict: ok ? "passed" : "failed", detail: "sandbox check" }) + "\\n");',
    ].join('\n'));

    const scenariosPath = join(cfgDir, 'scenarios.json');
    writeFileSync(scenariosPath, JSON.stringify([
      {
        example: 'billing/examples.md#compute-gross-total-for-100-chf',
        must_open: ['billing/calc'],
        must_call: ['billing/calc#tool-vat'],
      },
    ]));

    const cfgPath = join(cfgDir, 'base.json');
    writeFileSync(cfgPath, JSON.stringify({
      modules: {
        finding: [process.execPath, resolve(BUILD_DIR, 'contrib/find-bm25f.mjs')],
        conversation: [process.execPath, convScript],
      },
      verifiers: [{ id: 'sandbox-probe', command: [process.execPath, verifierScript] }],
    }));

    const playRes = runBench([
      '-C', tmp, '--config', cfgPath, '--json',
      '--play', '--trials', '2', '--jobs', '2', '--scenarios', scenariosPath, '--out', runsDir,
    ]);
    assert.equal(playRes.status, 0, playRes.stdout + playRes.stderr);
    const res = JSON.parse(playRes.stdout).result;
    assert.equal(res.pass_at_1_bps, 10000);
    assert.equal(res.pass_all_k_bps, 10000);
    assert.equal(res.pass_any_k_bps, 10000);
    assert.equal(existsSync(join(tmp, 'sandbox-marker.txt')), false, 'CoW sandbox write must NEVER leak to real folder');

    // The MCP tool `runs` lists the run, opens `run.json`, and reads the blobs `blobs/sha256/<hex>`, each stored once.
    const server = await startHttpServer((p) => ['-C', tmp, 'serve', '--http', String(p), '--runs', runsDir]);
    const srv = server.proc;
    const { port, token } = server;
    try {
      const callRuns = async (id, args) => {
        const r = await httpReq(port, '/mcp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'runs', arguments: args } }),
        });
        return JSON.parse(r.body).result.structuredContent;
      };
      const listEnv = await callRuns(1, {});
      assert.equal(listEnv.result.runs.length, 1);
      const runId = listEnv.result.runs[0].run_id;
      const runEnv = await callRuns(2, { run_id: runId });
      assert.equal(runEnv.result.run.run_id, runId);
      const reportHash = runEnv.result.run.blobs.report;
      const blobEnv = await callRuns(3, { run_id: runId, blob_sha256: reportHash });
      assert.ok(blobEnv.result.blob.text.includes('"semantic_tree_hash"'));
    } finally {
      await endProcess(srv);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(cfgDir, { recursive: true, force: true });
    rmSync(runsDir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// W15: the work ledger (`prog.mjs`) over several sessions: a decision sheet out and back, and the work that a
// changed answer sends back (program §8.11, The two sheets; §8.12, The work ledger).
// ---------------------------------------------------------------------------
await runSim('W15: Multi-session work ledger (`prog.mjs`): lanes, `test_command` gate, decision sheet & invalidation', async () => {
  const tmp = mkTmp('w15');
  try {
    changeKeepCli(tmp, [['start', 'Programme Horizon']]);
    changeKeepCli(tmp, GUIDE_EDITS);

    const progBin = join(tmp, 'guide/work/run-a-work-ledger/prog.mjs');
    const runProg = (args) => runNode(progBin, args, { cwd: tmp });

    // The ledger, with `base check` as its `test_command`.
    // test_command runs under the shell of the system: quote both paths, so that a checkout whose path holds a space or
    // a quote still runs it. That shell is cmd.exe on Windows, where a single quote quotes nothing and a path holds no
    // double quote.
    /** @type {(s: string) => string} */
    const shq = process.platform === 'win32' ? (s) => `"${s}"` : (s) => `'${s.replace(/'/g, `'\\''`)}'`;
    assert.equal(runProg(['init', 'q4-rollout', '--vcs', 'none', '--test-command', `${shq(process.execPath)} ${shq(BASE_BIN)} check`]).status, 0);
    assert.equal(runProg(['lane', 'ops', '--scope', 'pricing.md']).status, 0);

    // A card that holds the item `pricing-grid` is queued, its sheet rendered, and the answer `a` taken in.
    const cardPath = join(tmp, '.temp-card.json');
    writeFileSync(cardPath, JSON.stringify({
      id: 'D1',
      kind: 'real-choice',
      title: 'Minimum group size for club discount',
      context: 'Reception needs one threshold.',
      current: 'Unwritten',
      proposed: '10 guests',
      why: 'Season opens next week',
      what_breaks: 'Inconsistent quotes',
      holds: ['pricing-grid'],
      options: [
        { id: 'a', label: '10 guests', recommended: true },
        { id: 'b', label: '8 guests' },
      ],
    }));
    assert.equal(runProg(['add', 'pricing-grid', 'Write checked pricing table', '--writes', 'pricing.md', '--decision', 'D1']).status, 0);
    assert.equal(runProg(['decide-queue', '--add', cardPath]).status, 0);
    rmSync(cardPath, { force: true });

    // The item is `blocked` until the sheet is answered.
    const rowsBlocked = JSON.parse(readFileSync(join(tmp, '.ledger/q4-rollout/data/rows.json'), 'utf8')).rows;
    assert.equal(rowsBlocked.find((r) => r.id === 'pricing-grid').status, 'blocked');

    const sheetOut = join(tmp, '.ledger/q4-rollout/data/sheets/1.sheet.html');
    assert.equal(runProg(['decide-sheet', '--out', sheetOut]).status, 0);
    assert.ok(existsSync(sheetOut));

    const specBytes = readFileSync(join(tmp, '.ledger/q4-rollout/data/sheets/1.spec.json'));
    const specSha = createHash('sha256').update(specBytes).digest('hex');
    const decisionsMd = join(tmp, '.ledger/q4-rollout/data/sheets/1.decisions.md');
    writeFileSync(decisionsMd, [
      '# Decisions',
      '',
      '<!-- base-decisions ' + JSON.stringify({
        form: 1,
        spec_sha256: specSha,
        date: '2026-11-22',
        answers: { D1: { option: 'a', custom: false, comment: 'Start at 10' } },
      }) + ' -->',
      '',
    ].join('\n'));
    assert.equal(runProg(['decide-ingest', decisionsMd]).status, 0);

    // The item is `ready`: it is claimed, `pricing.md` is written by `base change` then `base keep`, and `done` runs `base check`.
    assert.equal(runProg(['claim', 'pricing-grid', '--lane', 'ops']).status, 0);
    changeKeepCli(tmp, [['write', 'file', 'pricing.md', '# Pricing (D1)\n\nMinimum group is 10 guests.\n']]);
    const doneRes = runProg(['done', 'pricing-grid', '--artifact', 'pricing.md', '--left', 'none']);
    assert.equal(doneRes.status, 0, doneRes.stdout + doneRes.stderr);

    const gateOk = runProg(['check']);
    assert.equal(gateOk.status, 0, gateOk.stdout + gateOk.stderr);
    assert.ok(gateOk.stdout.includes('check: sound and true'));

    // `D1` answered again, `b` in place of `a`, sends `pricing-grid` back from `done` to `ready` (nothing else holds
    // it).
    writeFileSync(decisionsMd, [
      '# Decisions Revised',
      '',
      '<!-- base-decisions ' + JSON.stringify({
        form: 1,
        spec_sha256: specSha,
        date: '2026-11-23',
        answers: { D1: { option: 'b', custom: false, comment: 'Lower to 8 for summer' } },
      }) + ' -->',
      '',
    ].join('\n'));
    assert.equal(runProg(['decide-ingest', decisionsMd]).status, 0);
    const rowsAfterChange = JSON.parse(readFileSync(join(tmp, '.ledger/q4-rollout/data/rows.json'), 'utf8')).rows;
    assert.equal(rowsAfterChange.find((r) => r.id === 'pricing-grid').status, 'ready');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// W16: contrib/sync-feedback.mjs keeps the feedback items and a mock of GitHub in step, both ways, with the real
// dist/base.mjs (program §8.10, Feedback: one file per item).
// ---------------------------------------------------------------------------
await runSim('W16: Bidirectional tracker sync (`contrib/sync-feedback.mjs` + real `dist/base.mjs` + mock GitHub)', async () => {
  const tmp = mkTmp('w16');
  let ghServer;
  try {
    changeKeepCli(tmp, [['start', 'Sync Atelier']]);
    changeKeepCli(tmp, [
      ['write', 'part', 'feedback', '# Feedback\n\nSynced field issues.\n'],
      ['write', 'file', 'feedback/fb-20261122-1111-local-bug.md', [
        '---',
        'id: fb-20261122-1111',
        'reported: 2026-11-22',
        'reporter: Claire',
        'severity: high',
        'status: open',
        '---',
        '# Local invoice rounding bug',
        '',
        '5 Rappen rounding missed on cash receipt.',
        '',
      ].join('\n')],
    ]);
    // The person gives the folder its first agreement: sync-feedback keeps no change that needs a person's yes.
    await agreeFirst(tmp);

    // The mock holds issue #7, to be pulled, and creates #8 for the item of the folder.
    const issues = [
      {
        number: 7,
        html_url: 'https://github.com/org/atelier/issues/7',
        title: 'Remote portal login timeout',
        body: 'Reported on GitHub.',
        state: 'open',
        state_reason: null,
        created_at: '2026-11-21T10:00:00Z',
        user: { login: 'marc-gh' },
        labels: [{ name: 'base-feedback' }, { name: 'severity:medium' }],
      },
    ];

    ghServer = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Connection', 'close');
        if (req.method === 'GET' && req.url.startsWith('/repos/org/atelier/issues')) {
          res.end(JSON.stringify(issues));
          return;
        }
        if (req.method === 'POST' && req.url === '/repos/org/atelier/issues') {
          const created = {
            number: 8,
            html_url: 'https://github.com/org/atelier/issues/8',
            title: body.title,
            body: body.body,
            state: 'open',
            state_reason: null,
            created_at: '2026-11-22T12:00:00Z',
            user: { login: 'base-bot' },
            labels: (body.labels || []).map((name) => ({ name })),
          };
          issues.push(created);
          res.writeHead(201);
          res.end(JSON.stringify(created));
          return;
        }
        res.writeHead(404);
        res.end('{}');
      });
    });
    await new Promise((r) => ghServer.listen(0, '127.0.0.1', r));
    const ghUrl = `http://127.0.0.1:${ghServer.address().port}`;
    const syncBin = resolve(BUILD_DIR, 'contrib/sync-feedback.mjs');
    const syncEnv = { ...process.env, GITHUB_TOKEN: 'ghs_mock_token' };

    const runSync = (extraArgs) =>
      new Promise((resolveRun, rejectRun) => {
        const child = track(spawn(process.execPath, [syncBin, '-C', tmp, '--tracker', 'github', '--repo', 'org/atelier', '--site', ghUrl, ...extraArgs], {
          env: syncEnv,
          stdio: ['ignore', 'pipe', 'pipe'],
        }));
        let out = '';
        let err = '';
        child.stdout.on('data', (c) => { out += c.toString('utf8'); });
        child.stderr.on('data', (c) => { err += c.toString('utf8'); });
        child.on('error', rejectRun);
        child.on('close', (code) => resolveRun({ status: code, stdout: out, stderr: err }));
      });

    // `--dry-run` changes neither the tracker nor the folder.
    const dry = await runSync(['--dry-run']);
    assert.equal(dry.status, 0, dry.stderr + dry.stdout);
    assert.equal(issues.length, 1);
    assert.equal(runCliJson(tmp, ['find', '--part', 'feedback', '--meta', 'status=open']).json.result.rows.length, 1);

    // The sync pushes `fb-20261122-1111` as #8 and pulls #7 into `feedback/`, in one `base keep`; the folder stays
    // valid.
    const live = await runSync([]);
    assert.equal(live.status, 0, live.stderr + live.stdout);
    assert.equal(issues.length, 2);

    const chk = runCliJson(tmp, ['check']);
    assert.deepEqual(chk.json.state, ['valid']);
    const syncedItems = runCliJson(tmp, ['find', '--part', 'feedback', '--meta', 'status=open']);
    assert.equal(syncedItems.json.result.rows.length, 2);

    // A second run at once changes nothing (`unchanged: 2`).
    const again = await runSync([]);
    assert.equal(again.status, 0, again.stderr + again.stdout);
    assert.ok(again.stdout.includes('unchanged: 2'), again.stdout);
  } finally {
    if (ghServer) try { ghServer.close(); } catch {}
    rmSync(tmp, { recursive: true, force: true });
  }
});

finish();
