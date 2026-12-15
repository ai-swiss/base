#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["pages","cli"],"mechanism":["conversational-shaping-scaled-guide"]},"title":{"en":"Accueil cases (`test/cases/connect-start-completions.mjs`): `connect` JSON merge and snippets, language detection order, `start` and earlier-edition signature, shell completions, and harness remarks.","fr":"Cas accueil (`test/cases/connect-start-completions.mjs`): fusion JSON et fragments de `connect`, ordre de langue, `start` et signature d'édition antérieure, complétions shell et remarques de harnais."}}
// Group D (accueil): X101 (`connect` per host type, JSON merge preserving other servers, no machine paths,
// claude-desktop snippet-only, paste host length, contrib/connect-mcp.mjs removed), X104 (auto message language
// detection: --lang > root kernel > config (only without kernel) > en, start prints kernel language & next calls,
// version reports language_rule), X108b (`start` inside BASE names folder, outside BASE next names `base start`,
// 1.x `.ai/agents` names `base-from-1` only, version reports executable), X126 (4 shell completion scripts from
// registers, shipped outside `base data`), X134 (`no harness file for <harness>` only under harness env mark and
// carries `base connect <harness>` in next:).

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

import { REPO_ROOT, createSuite, runNode } from '../lib/harness.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { createMessageCatalog } from '../../src/core/messages.mjs';
import { notThroughServer } from '../../src/ops/server-door.mjs';
import { createMcpCore } from '../../src/server/core.mjs';

const { test, finish } = createSuite({ summary: 'CONNECT START COMPLETIONS', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-c2-accueil-')));

/** @param {string[]} args @param {Record<string, unknown>} [opts] */
/** @param {string[]} args @param {Record<string, unknown>} [opts] */
function runJson(args, opts = {}) {
  const r = runNode(CLI, ['--json', ...args], opts);
  return { status: r.status, env: JSON.parse(r.stdout), stderr: r.stderr };
}

try {
  // --- X101: connect per host type + JSON merge + contrib/connect-mcp.mjs removed ---
  await test('X101: connect cursor merges .cursor/mcp.json preserving existing servers with no machine paths; claude-desktop writes nothing; contrib/connect-mcp.mjs removed', () => {
    assert.equal(existsSync(join(REPO_ROOT, 'contrib', 'connect-mcp.mjs')), false, 'contrib/connect-mcp.mjs must be removed');

    const dir = join(work, 'x101');
    mkdirSync(join(dir, '.cursor'), { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n');
    const existing = {
      mcpServers: {
        alpha: { command: 'alpha-mcp', args: [] },
        beta: { command: 'beta-mcp', args: ['--port', '8080'] },
      },
    };
    writeFileSync(join(dir, '.cursor', 'mcp.json'), JSON.stringify(existing, null, 2) + '\n');
    const ch0 = runJson(['-C', dir, 'change']);
    runJson(['-C', dir, 'keep', ch0.env.result.witness]);

    const con = runJson(['-C', dir, 'connect', 'cursor']);
    assert.equal(con.status, 0, JSON.stringify(con.env));
    assert.ok(con.env.result.witness, 'folder-file host connect proposes a change with witness');
    const kp = runJson(['-C', dir, 'keep', con.env.result.witness, '--put', '.cursor/mcp.json=.proposed/.cursor/mcp.json.txt']);
    assert.equal(kp.status, 0, JSON.stringify(kp.env));
    const merged = JSON.parse(readFileSync(join(dir, '.cursor', 'mcp.json'), 'utf8'));
    assert.deepEqual(merged.mcpServers.alpha, existing.mcpServers.alpha, 'existing server alpha preserved');
    assert.deepEqual(merged.mcpServers.beta, existing.mcpServers.beta, 'existing server beta preserved');
    assert.deepEqual(merged.mcpServers.base, { command: 'base', args: ['serve'] }, 'portable base server entry added without machine-specific paths');

    // External host (claude-desktop): prints snippet and OS paths, writes nothing
    const desk = runNode(CLI, ['-C', dir, 'connect', 'claude-desktop']);
    assert.equal(desk.status, 0, desk.stderr);
    assert.ok(desk.stdout.startsWith('No file was changed.'), `first line must say no file changed:\n${desk.stdout}`);
    assert.ok(desk.stdout.includes('claude_desktop_config.json'));
  });

  // --- X104: auto message language detection order ---
  await test('X104: language order is --lang > root kernel > config (only without kernel) > en; version states language_rule; start names kernel language', () => {
    const dirFr = join(work, 'x104-fr');
    mkdirSync(dirFr, { recursive: true });
    // Start a French folder
    const st = runJson(['-C', dirFr, '--lang', 'fr', 'start', 'Cabane']);
    assert.equal(st.status, 0, JSON.stringify(st.env));
    const stTxt = runNode(CLI, ['-C', dirFr, '--lang', 'fr', 'start', 'Cabane']);
    assert.ok(stTxt.stdout.includes('kernel language: fr'), `start print must name kernel language on its own line:\n${stTxt.stdout}`);
    const kp = runJson(['-C', dirFr, '--lang', 'fr', 'keep', st.env.result.witness, '--edits', '.proposed/start.edits']);
    assert.equal(kp.status, 0, JSON.stringify(kp.env));

    // Without --lang, refusal on French-kernel folder speaks French even if config says en!
    const cfgEn = join(work, 'cfg-en.json');
    writeFileSync(cfgEn, JSON.stringify({ lang: 'en' }));
    const refFr = runJson(['-C', dirFr, '--config', cfgEn, 'at', 'inexistant']);
    assert.equal(refFr.status, 2);
    assert.ok(/ne nomme rien/.test(refFr.env.refusal.message), `root kernel fr must beat config en: ${refFr.env.refusal.message}`);

    // With explicit --lang en, flag wins over French kernel
    const refEn = runJson(['-C', dirFr, '--lang', 'en', 'at', 'inexistant']);
    assert.ok(/names nothing/.test(refEn.env.refusal.message), `--lang en must beat root kernel: ${refEn.env.refusal.message}`);

    // version reports language_rule
    const verKernel = runJson(['-C', dirFr, 'version']);
    assert.equal(verKernel.env.result.language_rule, 'kernel');
    const verFlag = runJson(['-C', dirFr, '--lang', 'en', 'version']);
    assert.equal(verFlag.env.result.language_rule, 'flag');
  });

  // --- X108b: start inside BASE, outside BASE, 1.x signature, version executable ---
  await test('X108b: start inside BASE names folder; outside BASE next names base start; 1.x folder names base-from-1 only; version gives executable', () => {
    const ver = runJson(['version']);
    assert.equal(typeof ver.env.result.executable, 'string');
    assert.ok(ver.env.result.executable.length > 0);

    // Non-BASE folder: check next: names `base start`
    const emptyDir = join(work, 'x108b-empty');
    mkdirSync(emptyDir, { recursive: true });
    const chkEmpty = runJson(['-C', emptyDir, 'check']);
    assert.ok(chkEmpty.env.next.some((/** @type {{ text: string }} */ n) => n.text.includes('base start')), JSON.stringify(chkEmpty.env.next));

    // 1.x signature (.ai/agents): start & check name base-from-1 only
    const dir1x = join(work, 'x108b-1x');
    mkdirSync(join(dir1x, '.ai', 'agents'), { recursive: true });
    const st1x = runJson(['-C', dir1x, 'start', 'Old']);
    assert.equal(st1x.status, 2);
    const st1xHint = st1x.env.result?.hint ?? st1x.env.next?.[0]?.text ?? '';
    assert.ok(st1xHint.includes('base-from-1') && !st1xHint.includes('base start'), `1.x start must name base-from-1 only: ${st1xHint}`);
    const chk1x = runJson(['-C', dir1x, 'check']);
    assert.ok(chk1x.env.next.some((/** @type {{ text: string }} */ n) => n.text.includes('base-from-1') && !n.text.includes('base start')), JSON.stringify(chk1x.env.next));

    // Inside an existing BASE 2.0 folder: start refuses naming the folder
    const dir2 = join(work, 'x108b-existing');
    mkdirSync(dir2, { recursive: true });
    writeFileSync(join(dir2, 'AGENTS.md'), '# Existing Hut\nBASE: 2.0.\n');
    const st2 = runJson(['-C', dir2, 'start', 'Another']);
    assert.equal(st2.status, 2);
    const st2Hint = `${st2.env.refusal.argument ?? ''} ${st2.env.result?.hint ?? ''} ${st2.env.next?.[0]?.text ?? ''}`;
    assert.ok(st2Hint.includes('Existing Hut') || st2Hint.includes('x108b-existing'), `start inside BASE must name folder: ${st2Hint}`);
  });

  // --- X126: completion scripts for 4 shells generated from registers ---
  await test('X126: four shell completion scripts exist, include every active option from options.tsv, pass shell syntax checks, and are not in base data', () => {
    const scripts = [
      join(REPO_ROOT, 'completions', 'base.bash'),
      join(REPO_ROOT, 'completions', '_base'),
      join(REPO_ROOT, 'completions', 'base.fish'),
      join(REPO_ROOT, 'completions', 'base.ps1'),
    ];
    for (const s of scripts) assert.equal(existsSync(s), true, `missing completion script: ${s}`);
    const optsTsv = readFileSync(join(REPO_ROOT, 'suite-interface', 'options.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).slice(1);
    const activeOpts = [...new Set(optsTsv.map((l) => l.split('\t')).filter((c) => !c[c.length - 1]).map((c) => c[1]))];
    const findShell = (/** @type {string} */ name) => {
      const sep = process.platform === 'win32' ? ';' : ':';
      const fileName = process.platform === 'win32' ? `${name}.exe` : name;
      for (const d of (process.env.PATH ?? '').split(sep)) {
        const candidate = d ? join(d, fileName) : '';
        if (candidate && existsSync(candidate)) return candidate;
      }
      return null;
    };
    const checkShell = (/** @type {string} */ name, /** @type {string[]} */ args) => {
      const bin = findShell(name);
      if (!bin) {
        assert.equal(requireAll, false, `${name} is required when BASE_REQUIRE_ALL_SHELLS=1`);
        return;
      }
      const res = spawnSync(bin, args, { encoding: 'utf8' });
      assert.equal(res.status, 0, `${name} syntax check failed: ${res.stderr}`);
    };
    for (const s of scripts) {
      const content = readFileSync(s, 'utf8');
      const isFish = s.endsWith('.fish');
      for (const opt of activeOpts) {
        let needle = opt;
        if (isFish) needle = opt.startsWith('--') ? `-l "${opt.slice(2)}"` : `-s "${opt.slice(1)}"`;
        assert.ok(content.includes(needle), `${s} missing option ${opt}`);
      }
    }
    // Syntax-check completions with real shells when installed (or mandatory when BASE_REQUIRE_ALL_SHELLS=1)
    const requireAll = process.env.BASE_REQUIRE_ALL_SHELLS === '1';
    checkShell('bash', ['-n', scripts[0]]);
    checkShell('zsh', ['-n', scripts[1]]);
    // Zsh completion must scan past global flags before subcommand (M11)
    const zshSrc = readFileSync(scripts[1], 'utf8');
    assert.ok(zshSrc.includes('-C|--state|--lang|--config'), 'completions/_base must skip global flags before reading subcommand');
    assert.ok(!zshSrc.includes('case "$words[2]"'), 'completions/_base must not hardcode $words[2] as subcommand');
    checkShell('fish', ['-n', scripts[2]]);
    const pwshCmd = `[void][System.Management.Automation.Language.Parser]::ParseFile('${scripts[3].replace(/'/g, "''")}', [ref]$null, [ref]$errs); if ($errs.Count -gt 0) { $errs | ForEach-Object { Write-Error $_ }; exit 1 }`;
    checkShell('pwsh', ['-NoProfile', '-Command', pwshCmd]);
    // Must NOT appear in `base data`
    const dataList = runJson(['data']).env.result.files.map((/** @type {{ name: string }} */ f) => f.name);
    for (const name of dataList) assert.ok(!name.includes('completions') && !name.endsWith('.bash') && !name.endsWith('.fish') && !name.endsWith('.ps1'));
  });

  // --- X134: no harness file for <harness> ---
  await test('X134: no harness file remark appears only under harness env mark, carries base connect <harness> in next:, disappears after connect', () => {
    const dir = join(work, 'x134');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n');
    // Without harness env mark: no remark
    const cleanEnv = { ...process.env };
    delete cleanEnv.CLAUDECODE;
    delete cleanEnv.GEMINI_CLI;
    const without = runJson(['-C', dir, 'check'], { env: cleanEnv });
    assert.equal(without.env.head.some((/** @type {{ id: string }} */ h) => h.id === 'no-harness-file-for'), false);

    // With CLAUDECODE=1 and no CLAUDE.md: remark appears AND next: carries `base connect claude`
    const withMark = runJson(['-C', dir, 'check'], { env: { ...cleanEnv, CLAUDECODE: '1' } });
    assert.equal(withMark.env.head.some((/** @type {{ id: string }} */ h) => h.id === 'no-harness-file-for'), true);
    assert.ok(withMark.env.next.some((/** @type {{ call?: string[] }} */ n) => Array.isArray(n.call) && n.call[0] === 'connect' && n.call[1] === 'claude'), `next: must carry connect claude: ${JSON.stringify(withMark.env.next)}`);

    // After creating CLAUDE.md: remark disappears
    writeFileSync(join(dir, 'CLAUDE.md'), '@AGENTS.md\n');
    const after = runJson(['-C', dir, 'check'], { env: { ...cleanEnv, CLAUDECODE: '1' } });
    assert.equal(after.env.head.some((/** @type {{ id: string }} */ h) => h.id === 'no-harness-file-for'), false);
  });

  // --- M4 (X101): server-door blocks merge:* literal, connect probes MCP handshake, claude-desktop snippet includes -C ---
  await test('X101 (M4): server-door rejects literal merge:* harness text; connect runs bounded MCP handshake and claude-desktop includes -C', () => {
    const dir = join(work, 'm4-connect');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n');
    const ch0 = runJson(['-C', dir, 'change']);
    runJson(['-C', dir, 'keep', ch0.env.result.witness]);

    // 1. server-door must NOT allow literal "merge:mcpServers\n" or "merge:servers\n"
    const fakeFacts = { objects: new Map(), edgesFrom: new Map(), files: new Map() };
    const fakeP = {
      inForce: { facts: fakeFacts, files: new Map() },
      factsD: fakeFacts,
      files: new Map(),
      pages: { refresh: [], remove: [], edited: [] },
      named: new Map([['.cursor/mcp.json', Buffer.from('merge:mcpServers\n', 'utf8')]]),
    };
    assert.equal(notThroughServer(fakeP, new Map()), '.cursor/mcp.json', 'server-door must reject literal merge:mcpServers');
    const fakeVscode = { ...fakeP, named: new Map([['.vscode/mcp.json', Buffer.from('merge:servers\n', 'utf8')]]) };
    assert.equal(notThroughServer(fakeVscode, new Map()), '.vscode/mcp.json', 'server-door must reject literal merge:servers');

    // 2. connect cursor performs bounded MCP initialize handshake
    const cur = runJson(['-C', dir, 'connect', 'cursor']);
    assert.equal(cur.status, 0);
    assert.equal(cur.env.result.handshake?.ok, true, `connect cursor must run MCP initialize handshake: ${JSON.stringify(cur.env.result.handshake)}`);

    // 3. connect claude-desktop includes -C placeholder and runs handshake
    const desk = runJson(['-C', dir, 'connect', 'claude-desktop']);
    assert.equal(desk.status, 0);
    const parsed = JSON.parse(desk.env.result.snippet);
    assert.ok(parsed.mcpServers.base.args.includes('-C'), `claude-desktop snippet must include -C: ${desk.env.result.snippet}`);
    assert.equal(desk.env.result.handshake?.ok, true, `claude-desktop must include MCP handshake: ${JSON.stringify(desk.env.result.handshake)}`);
  });

  // --- M5 (X104 / X108b / X108c): French messages from catalog, no rootDir leak in start, err.hintFor evaluated in MCP server ---
  await test('X104 + X108b + X108c (M5): start/check/keep/undo/connect localize in French, no rootDir leak, and MCP server evaluates err.hintFor', async () => {
    const dir2 = join(work, 'm5-existing');
    mkdirSync(dir2, { recursive: true });
    writeFileSync(join(dir2, 'AGENTS.md'), '# Cabane\nBASE: 2.0.\n');

    // start inside BASE (--lang fr): French hint and NO absolute machine path leak
    const stEx = runJson(['-C', dir2, '--lang', 'fr', 'start', 'Autre']);
    assert.equal(stEx.status, 2);
    const exHint = `${stEx.env.result?.hint ?? ''} ${stEx.env.next?.[0]?.text ?? ''}`;
    assert.ok(!exHint.includes(dir2), `start must not leak rootDir machine path: ${exHint}`);
    assert.ok(exHint.includes('déjà un dossier BASE 2.0') && !/Already inside/.test(exHint), `start --lang fr must not emit hardcoded English: ${exHint}`);

    // start on 1.x folder (--lang fr)
    const dir1x = join(work, 'm5-1x');
    mkdirSync(join(dir1x, '.ai', 'agents'), { recursive: true });
    const st1x = runJson(['-C', dir1x, '--lang', 'fr', 'start', 'Ancien']);
    assert.equal(st1x.status, 2);
    const st1xText = `${st1x.env.result?.hint ?? ''} ${st1x.env.next?.[0]?.text ?? ''}`;
    assert.ok(st1xText.includes('structure BASE 1.x') && !/This folder holds/.test(st1xText), `start 1.x --lang fr must be French: ${st1xText}`);

    // check outside BASE (--lang fr)
    const empty = join(work, 'm5-empty');
    mkdirSync(empty, { recursive: true });
    const chkFr = runJson(['-C', empty, '--lang', 'fr', 'check']);
    assert.ok(!/No BASE folder yet/.test(chkFr.env.next?.[0]?.text ?? ''), `check --lang fr outside BASE must be French: ${JSON.stringify(chkFr.env.next)}`);

    // start on empty folder (--lang fr): next: other languages in French
    const stFr = runJson(['-C', empty, '--lang', 'fr', 'start', 'Cabane']);
    assert.ok(!/other languages:/.test(JSON.stringify(stFr.env.next)), `start --lang fr next must be French: ${JSON.stringify(stFr.env.next)}`);

    // connect claude-desktop (--lang fr): notice localized
    const deskFr = runNode(CLI, ['-C', dir2, '--lang', 'fr', 'connect', 'claude-desktop']);
    assert.equal(deskFr.status, 0);
    assert.ok(deskFr.stdout.startsWith("Aucun fichier n'a été modifié."), `connect --lang fr must localize notice:\n${deskFr.stdout}`);

    // keep / undo retired v2: witness (--lang fr)
    const keepV2 = runJson(['-C', dir2, '--lang', 'fr', 'keep', `v2:${'a'.repeat(32)}`]);
    assert.equal(keepV2.status, 2);
    const keepV2Text = `${keepV2.env.result?.hint ?? ''} ${keepV2.env.next?.[0]?.text ?? ''}`;
    assert.ok(keepV2Text.includes('témoins v2:') && !/were retired in/.test(keepV2Text), `keep v2: --lang fr must be French: ${keepV2Text}`);
    // A v4: witness, a form no program prints, is refused by keep as a value outside its form.
    const keepV4 = runJson(['-C', dir2, 'keep', `v4:${'a'.repeat(16)}.${'a'.repeat(64)}`]);
    assert.equal(keepV4.status, 2);
    assert.deepEqual([keepV4.env.refusal?.code, keepV4.env.refusal?.cause], ['R01', 'form']);
    assert.equal(typeof keepV4.env.refusal?.message, 'string', 'the refusal carries its message');
    const undoV2 = runJson(['-C', dir2, '--lang', 'fr', 'undo', `v2:${'a'.repeat(32)}`]);
    assert.equal(undoV2.status, 2);
    const undoV2Text = `${undoV2.env.result?.hint ?? ''} ${undoV2.env.next?.[0]?.text ?? ''}`;
    assert.ok(undoV2Text.includes('témoins v2:') && !/were retired in/.test(undoV2Text), `undo v2: --lang fr must be French: ${undoV2Text}`);

    // MCP server core must evaluate err.hintFor on refusals (e.g., keep with v2: witness)
    const { config } = loadConfig({ configPath: null, langFlag: 'en', standDir: dir2, rootDir: dir2 });
    const core = createMcpCore({ rootDir: dir2, config, catalog: createMessageCatalog('en'), allowWrite: true });
    await core.started();
    const res = await core.handleJsonRpc(JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name: 'keep', arguments: { witness: `v2:${'a'.repeat(32)}` } },
    }));
    const payload = res.response.result.structuredContent;
    assert.equal(payload.refusal.code, 'R01');
    const serverHint = `${payload.result?.hint ?? ''} ${payload.next?.[0]?.text ?? ''} ${res.response.result.content?.[0]?.text ?? ''}`;
    assert.ok(serverHint.includes('v3:'), `MCP server must evaluate err.hintFor: ${JSON.stringify(payload)}`);
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
