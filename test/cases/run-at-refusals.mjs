#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["executable-script-tools","exact-lookup"]},"title":{"en":"Run and at refusal tests (`test/cases/run-at-refusals.mjs`): R01 `form` gives the value as given, R02 `kind` the address alone, the refusals of `run` and their lines, no page where no declaration governs a part.","fr":"Tests des refus de run et at (`test/cases/run-at-refusals.mjs`): R01 `form` donne la valeur telle qu'elle est écrite, R02 `kind` l'adresse seule, les refus de `run` et leurs lignes, aucune page là où aucune déclaration ne gouverne une partie."}}
// The arguments of R01 `form` and R02 `kind` on the calls the interface vectors do not reach (Part 1, I.4.4 and the
// column `argument` of suite-interface/refusals.tsv: the value as given; the address), the arguments of R03
// `not yet agreed code` and R06 `no interpreter` (I.6.1, I.6.4), the head lines of R03 `incomplete` of `run` (I.4.2),
// and the page `at <part>` gives (I.5.3, I.8): none where no declaration governs the part, the page of the one
// function where a hand file stands at its page path.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { agreeFirst, allowTool, createSuite, runBase, useHermeticGit } from '../lib/harness.mjs';
import { hut } from '../lib/part1.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { readServeAllowances } from '../../src/server/allowances.mjs';
import { createMcpCore } from '../../src/server/core.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'RUN AT REFUSALS', source: new URL(import.meta.url), declares: /^await test\(/gm });

const dirs = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
/** A folder of the given files. @param {Record<string, string>} files */
const folder = (files) => {
  const d = mkdtempSync(join(tmpdir(), 'base-v5x-runat-'));
  dirs.push(d);
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(join(d, p, '..'), { recursive: true });
    writeFileSync(join(d, p), text);
  }
  return d;
};
/** One call in the JSON form. @param {string} dir @param {string[]} args */
const json = (dir, args) => {
  const r = runBase(['-C', dir, '--json', ...args]);
  try {
    return { status: r.status, j: JSON.parse(r.stdout) };
  } catch {
    throw new Error(`base ${args.join(' ')} printed no JSON (exit ${r.status}): ${r.stdout}${r.stderr}`);
  }
};
/** The refusal of a call as [code, cause, argument]. @param {string} dir @param {string[]} args */
const refusal = (dir, args) => {
  const { j } = json(dir, args);
  return j.refusal === null ? null : [j.refusal.code, j.refusal.cause, j.refusal.argument];
};

const KIT = {
  'AGENTS.md': '# Kit\nBASE: 2.0.\n\nThe kit.\n\n## Rules\n\n### When a price is asked\n\nUse [Prices](prices.md).\n',
  'prices.md': '# Prices\n\n| item | price |\n|---|---|\n| bed | 32 |\n',
  'pair/SKILL.md': '---\nname: pair\ndescription: "The tool pair."\n---\n# pair\n\n## Tool: pair\nScript: pair.mjs\nInput: a, text\nInput: n, whole number\nEffect: kit.pair (read): says the pair back\n',
  'pair/pair.mjs': 'process.stdout.write(process.argv.slice(2).join(" ") + "\\n");\n',
};

await test('R01 form gives the value as given, never <name>: <value>, on the calls of every operation', async () => {
  const d = folder(KIT);
  await agreeFirst(d);
  assert.deepEqual(refusal(d, ['at', '.', '--pack', '0']), ['R01', 'form', '0']);
  assert.deepEqual(refusal(d, ['check', '--on', 'monday']), ['R01', 'form', 'monday']);
  assert.deepEqual(refusal(d, ['--state', 'HEAD', 'check']), ['R01', 'form', 'HEAD']);
  assert.deepEqual(refusal(d, ['keep', 'abc']), ['R01', 'form', 'abc']);
  assert.deepEqual(refusal(d, ['undo', 'abc']), ['R01', 'form', 'abc']);
  assert.deepEqual(refusal(d, ['undo', '--drop', 'monday']), ['R01', 'form', 'monday']);
  assert.deepEqual(refusal(d, ['find', 'bed', '--kind', 'way']), ['R01', 'form', 'way']);
  assert.deepEqual(refusal(d, ['run', 'pair#tool-pair', 'a=x', 'n=two']), ['R01', 'form', 'two']);
});

await test('R02 kind gives the address alone on at, why, find and run', async () => {
  const d = folder(KIT);
  await agreeFirst(d);
  assert.deepEqual(refusal(d, ['at', 'pair', '--body']), ['R02', 'kind', 'pair']);
  assert.deepEqual(refusal(d, ['at', 'pair', 'prices.md']), ['R02', 'kind', 'prices.md']);
  assert.deepEqual(refusal(d, ['why', 'pair']), ['R02', 'kind', 'pair']);
  assert.deepEqual(refusal(d, ['find', 'bed', '--part', 'prices.md']), ['R02', 'kind', 'prices.md']);
  assert.deepEqual(refusal(d, ['run', 'pair']), ['R02', 'kind', 'pair']);
});

await test('X1 names the first path in the order of bytes that is not agreed; with no agreed state, the first path of the tool', async () => {
  const files = { ...KIT, 'pair/SKILL.md': KIT['pair/SKILL.md'].replace('Script: pair.mjs', 'Script: a.mjs'), 'pair/a.mjs': KIT['pair/pair.mjs'] };
  delete files['pair/pair.mjs'];
  const d = folder(files);
  // `SKILL.md` before `a.mjs` in the order of bytes: S (0x53) comes before a (0x61).
  assert.deepEqual(refusal(d, ['run', 'pair#tool-pair', 'a=x', 'n=2']), ['R03', 'not yet agreed code', 'pair/SKILL.md']);
  await agreeFirst(d);
  const file = allowTool(d, 'pair#tool-pair');
  writeFileSync(join(d, 'pair', 'a.mjs'), `${KIT['pair/pair.mjs']}// moved\n`);
  assert.deepEqual(refusal(d, ['run', 'pair#tool-pair', 'a=x', 'n=2', '--allowances', file]), ['R03', 'not yet agreed code', 'pair/a.mjs']);
  // The section of the tool moved too: its skill file comes first, before the file of the code closure.
  writeFileSync(join(d, 'pair', 'SKILL.md'), files['pair/SKILL.md'].replace('says the pair back', 'says the pair back, louder'));
  assert.deepEqual(refusal(d, ['run', 'pair#tool-pair', 'a=x', 'n=2', '--allowances', file]), ['R03', 'not yet agreed code', 'pair/SKILL.md']);
});

await test('R03 not yet agreed code gives the step that agrees the code, base change, in its message and its run-refused line, in each language of the program', () => {
  const d = folder(KIT);
  for (const lang of ['en', 'fr', 'de', 'it']) {
    const { j } = json(d, ['--lang', lang, 'run', 'pair#tool-pair', 'a=x', 'n=2']);
    assert.deepEqual([j.refusal.code, j.refusal.cause], ['R03', 'not yet agreed code']);
    assert.match(j.refusal.message, /`base change`/, `[${lang}] the refusal names no step: ${j.refusal.message}`);
    assert.deepEqual([j.next.length, j.next[0].id], [1, 'run-refused']);
    assert.match(j.next[0].text, /`base change`/, `[${lang}] the line run-refused names no step: ${j.next[0].text}`);
  }
});

await test('R03 incomplete of run carries the lines incomplete of its tool and no result; its repair is said in run-refused', () => {
  const d = folder({ ...KIT, 'pair/SKILL.md': KIT['pair/SKILL.md'].replace('(read)', '(write)') });
  const { status, j } = json(d, ['run', 'pair#tool-pair', 'a=x', 'n=2']);
  assert.equal(status, 1);
  assert.deepEqual([j.refusal.code, j.refusal.cause], ['R03', 'incomplete']);
  assert.equal(j.result, null);
  assert.deepEqual(j.head.map((h) => [h.id, h.arguments]), [['incomplete', ['E222', 'pair/SKILL.md:11']]]);
  assert.ok(typeof j.head[0].text === 'string' && j.head[0].text.length > 0, 'the line incomplete has its plain sentence');
  assert.deepEqual(j.next.map((n) => n.id), ['run-refused']);
  assert.match(j.next[0].text, /Effect:/, 'the repair of E222 is said');
});

await test('R06 no interpreter gives the extension where none is known for it, the path of a script with no extension', async () => {
  const d = folder({
    ...KIT,
    'zz/SKILL.md': '---\nname: zz\ndescription: "Two tools."\n---\n# zz\n\n## Tool: zz\nScript: zz.zz\nEffect: (none)\n\n## Tool: bare\nScript: bare\nEffect: (none)\n',
    'zz/zz.zz': 'no interpreter reads this\n',
    'zz/bare': 'no interpreter reads this\n',
  });
  await agreeFirst(d);
  const file = allowTool(d, 'zz#tool-zz');
  allowTool(d, 'zz#tool-bare', file);
  const r = json(d, ['run', 'zz#tool-zz', '--allowances', file]);
  assert.deepEqual([r.j.refusal.code, r.j.refusal.cause, r.j.refusal.argument], ['R06', 'no interpreter', '.zz']);
  assert.match(r.j.next[0].text, /no interpreter for \.zz/, 'why no interpreter was taken stays in the sentence of run-refused');
  assert.deepEqual(refusal(d, ['run', 'zz#tool-bare', '--allowances', file]), ['R06', 'no interpreter', 'zz/bare']);
});

await test('at <part>: no page where no declaration governs the part; the page of the one function where a hand file stands at its page path', () => {
  const plain = folder(KIT);
  assert.equal(json(plain, ['at', '.']).j.result.page, null);
  const declared = folder({ ...KIT, 'AGENTS.md': KIT['AGENTS.md'].replace('BASE: 2.0.', 'BASE: 2.0. Views: pages-3.'), 'INDEX.md': '# My own index\n' });
  const page = json(declared, ['at', '.']).j.result.page;
  assert.equal(typeof page, 'string');
  assert.match(page, /^# Kit\n\nThis page is a list/);
  // The page names the hand file nowhere and the hand file stays as it was.
  assert.ok(!page.includes('My own index'), page);
  // The hut of Part 1 is agreed and declares no view: its parts have no page.
  assert.equal(json(hut({ agreed: true }), ['at', 'reception']).j.result.page, null);
});

// The gates of `at` (I.5.3): one tool per level of the table of coverage, in one way of working, every tool running
// the same script. The allowance file is the one of the user, in a configuration folder of each case.
const LEVELS = { n: '(none)', r: '(read)', l: '(local)', i: '(idempotent)', x: '', t: '(attest)', u: null };
/** A way of working with one tool per entry of `levels`, each named by its key. @param {Record<string, string | null>} levels */
const gateKit = (levels) => {
  const effect = (/** @type {string} */ k, /** @type {string | null} */ w) => {
    if (w === null) return '';
    return w === '' ? `Effect: kit.${k}: acts\n` : `Effect: kit.${k} ${w}: acts\n`;
  };
  const tools = Object.entries(levels).map(([k, w]) => `## Tool: ${k}\nScript: t.mjs\nInput: v, text\n` + effect(k, w));
  return {
    'AGENTS.md': '# Kit\nBASE: 2.0.\n',
    'kit/SKILL.md': `---\nname: kit\ndescription: "Tools."\n---\n# kit\n\n${tools.join('\n')}`,
    'kit/t.mjs': 'process.stdout.write("ran\\n");\n',
  };
};
/** The configuration folder of a case, the folder agreed under it, and `base` called with it and no terminal. @param {string} dir */
const withHome = (dir) => {
  const xdg = mkdtempSync(join(tmpdir(), 'base-v5x-gates-'));
  dirs.push(xdg);
  const call = (/** @type {string[]} */ args) => JSON.parse(runBase(['-C', dir, '--json', ...args], { env: { XDG_CONFIG_HOME: xdg, APPDATA: xdg }, noTerminal: true }).stdout);
  const allow = (/** @type {string} */ tool) => {
    const digest = call(['allow', tool]).result.digest;
    assert.equal(call(['allow', tool, '--expect', digest]).exit, 0, `allow ${tool}`);
  };
  // The folder agreed with this configuration folder, whose user record then holds the root.
  const kept = call(['keep', call(['change']).result.witness]);
  assert.equal(kept.exit, 0, JSON.stringify(kept.refusal));
  return { xdg, call, allow, file: join(xdg, 'base', 'allowances.jsonl') };
};
/** The day of the line of a subject in the allowance file of a case, as `allow` wrote it. @param {{ file: string }} h @param {string} subject */
const dayOf = (h, subject) => readFileSync(h.file, 'utf8').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l)).find((l) => l[2] === subject)[3];
/** The gates of `at kit` as [tool, gate, since, subject, cause]. @param {any} env */
const gatesOf = (env) => env.result.gates.tools.map((/** @type {any} */ g) => [g.tool, g.gate, g.since, g.subject, g.cause]);

await test('at gives gates in the order of tools: allowed with its day and subject, allowance, each call, terminal, not ready', async () => {
  const d = folder(gateKit({ a: '(read)', b: '(read)', c: '', d: '(attest)', e: '(read)' }));
  const h = withHome(d);
  h.allow('kit#tool-a');
  // A tool whose section moved on the disk since the agreement: its code is not agreed.
  writeFileSync(join(d, 'kit', 'SKILL.md'), readFileSync(join(d, 'kit', 'SKILL.md'), 'utf8').replace('Effect: kit.e (read): acts', 'Effect: kit.e (read): acts twice'));
  const at = h.call(['at', 'kit']);
  assert.equal(at.exit, 0, JSON.stringify(at.refusal));
  assert.deepEqual(at.result.tools.map((/** @type {any} */ t) => t.address), ['kit#tool-a', 'kit#tool-b', 'kit#tool-c', 'kit#tool-d', 'kit#tool-e']);
  assert.deepEqual([at.result.gates.door, at.result.gates.file], ['cli', h.file]);
  assert.deepEqual(gatesOf(at), [
    ['kit#tool-a', 'allowed', dayOf(h, 'kit#tool-a'), 'kit#tool-a', null],
    ['kit#tool-b', 'allowance', null, null, 'no allowance'],
    ['kit#tool-c', 'each call', null, null, null],
    ['kit#tool-d', 'terminal', null, null, null],
    ['kit#tool-e', 'not ready', null, null, 'not yet agreed code'],
  ]);
  const text = runBase(['-C', d, 'at', 'kit'], { env: { XDG_CONFIG_HOME: h.xdg, APPDATA: h.xdg } }).stdout;
  assert.ok(text.includes(`  gate: allowed, since ${dayOf(h, 'kit#tool-a')}`) && text.includes('  gate: allowance: no allowance'), text);
});

/** The refusal of `run` each cause of the gate `not ready` stands for: its address (R02), then X1 (R03). */
const NOT_READY_CODES = /** @type {Record<string, string>} */ ({ 'names nothing': 'R02', kind: 'R02', incomplete: 'R03', 'not yet agreed code': 'R03' });

/** Whether the answer of run is the stop the gate names. @param {any} gate @param {any} env */
function runMeets(gate, env) {
  const r = env.refusal;
  if (gate.gate === 'allowed') return r === null;
  if (gate.gate === 'each call') return r?.cause === 'call not shown';
  if (gate.gate === 'terminal') return r?.cause === 'attest needs a person';
  if (gate.gate === 'not ready') return r?.code === NOT_READY_CODES[gate.cause] && r.cause === gate.cause;
  if (gate.gate === 'unknown') return r?.code === 'R07';
  return r?.code === 'R06' && r.cause === gate.cause;
}

/** `at kit` and `run` of each tool through a server of the folder. @param {string} d @param {string | null} file */
async function onServer(d, file, allowRun = true) {
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: d, rootDir: d });
  const allowances = file === null ? null : readServeAllowances(file, d, [realpathSync.native(d)]);
  const core = createMcpCore({ rootDir: d, folders: null, config, catalog, allowWrite: false, allowRun, allowances });
  await core.started();
  let id = 0;
  const call = async (/** @type {string} */ name, /** @type {any} */ args) => (await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } }))).response.result.structuredContent;
  return { at: await call('at', { address: 'kit' }), run: (/** @type {string} */ tool) => call('run', { address: tool, values: ['v=hi'] }) };
}

/**
 * Each gate of an answer of `at` against the answer of `run` of its tool on the same door; returns the gates seen.
 * @param {string} where @param {any[]} gates @param {(tool: string) => Promise<any>} run
 */
async function agreeWithRun(where, gates, run) {
  for (const gate of gates) {
    const ran = await run(gate.tool);
    assert.ok(runMeets(gate, ran), `${where}: ${gate.tool} has the gate ${JSON.stringify(gate)} and run gives ${JSON.stringify(ran.refusal)}`);
  }
  return gates.map((g) => g.gate);
}

await test('gate and run agree: for every level and door of the table of coverage, the gate is what run then gives', async () => {
  for (const allowed of [false, true]) {
    const d = folder(gateKit(LEVELS));
    const h = withHome(d);
    if (allowed) for (const k of ['n', 'r', 'l', 'i', 'x', 'u']) h.allow(`kit#tool-${k}`);
    const lines = allowed ? 'allowed' : 'no line';
    const cli = await agreeWithRun(`cli, ${lines}`, h.call(['at', 'kit']).result.gates.tools, async (tool) => h.call(['run', tool, 'v=hi']));
    const server = await onServer(d, allowed ? h.file : null);
    assert.equal(server.at.result.gates.door, 'server');
    const seen = new Set([...cli, ...(await agreeWithRun(`server, ${lines}`, server.at.result.gates.tools, server.run))]);
    const want = allowed ? ['allowed', 'each call', 'terminal', 'never'] : ['allowance', 'each call', 'terminal', 'never'];
    assert.deepEqual(want.filter((g) => !seen.has(g)), [], `gates never met: ${[...seen].join(', ')}`);
  }
});

await test('an unreadable allowance file gives every gate unknown with the R07 cause, and at exits 0', async () => {
  const d = folder(gateKit({ a: '(read)', b: '(attest)' }));
  const h = withHome(d);
  mkdirSync(join(h.xdg, 'base'), { recursive: true });
  writeFileSync(h.file, 'not a line\n');
  const at = h.call(['at', 'kit']);
  assert.equal(at.exit, 0, JSON.stringify(at.refusal));
  assert.deepEqual(gatesOf(at), [
    ['kit#tool-a', 'unknown', null, null, `not JSON ${h.file}: line 1`],
    ['kit#tool-b', 'unknown', null, null, `not JSON ${h.file}: line 1`],
  ]);
  assert.deepEqual([h.call(['run', 'kit#tool-a', 'v=hi']).refusal?.code, h.call(['run', 'kit#tool-a', 'v=hi']).refusal?.cause], ['R07', 'not JSON']);
});

await test('on the server: never for attest and without --run; each call with the day where a line lists an external tool', async () => {
  const d = folder(gateKit({ r: '(read)', t: '(attest)', x: '' }));
  const h = withHome(d);
  h.allow('kit#tool-x');
  const closed = await onServer(d, h.file, false);
  assert.deepEqual(gatesOf(closed.at).map((/** @type {any[]} */ g) => [g[0], g[1], g[4]]), [['kit#tool-r', 'never', 'no permission'], ['kit#tool-t', 'never', 'no permission'], ['kit#tool-x', 'never', 'no permission']]);
  const open = await onServer(d, h.file);
  assert.deepEqual([open.at.result.gates.door, open.at.result.gates.file], ['server', null]);
  assert.deepEqual(gatesOf(open.at), [
    ['kit#tool-r', 'allowance', null, null, 'no allowance'],
    ['kit#tool-t', 'never', null, null, 'attest needs a person'],
    ['kit#tool-x', 'each call', dayOf(h, 'kit#tool-x'), 'kit#tool-x', null],
  ]);
});

await test("a state that is not the root's disk gives gates null", async () => {
  const d = folder(gateKit({ a: '(read)' }));
  const h = withHome(d);
  assert.notEqual(h.call(['at', 'kit']).result.gates, null);
  assert.equal(h.call(['--state', 'in-force', 'at', 'kit']).result.gates, null);
  assert.equal(h.call(['at', 'kit#tool-a']).result.gates.tools.length, 1, 'at on a tool gives no gate of the tool');
});

await test('a tool the state in force lists and the disk no longer holds: its gate is the R02 of run, met before the allowance file is read', async () => {
  const d = folder(gateKit({ a: '(read)', b: '(read)' }));
  const h = withHome(d);
  // The section of b gone from the disk, the way of working still whole, and nothing kept.
  const skill = join(d, 'kit', 'SKILL.md');
  writeFileSync(skill, readFileSync(skill, 'utf8').replace(/\n## Tool: b\n[\s\S]*$/, ''));
  const at = h.call(['at', 'kit']);
  assert.deepEqual(at.result.tools.map((/** @type {any} */ t) => t.address), ['kit#tool-a', 'kit#tool-b'], 'the state in force no longer lists b');
  assert.deepEqual(gatesOf(at)[1], ['kit#tool-b', 'not ready', null, null, 'names nothing']);
  await agreeWithRun('cli', at.result.gates.tools, async (tool) => h.call(['run', tool, 'v=hi']));
  // `run` tests the address before it reads the allowance file.
  mkdirSync(join(h.xdg, 'base'), { recursive: true });
  writeFileSync(h.file, 'not a line\n');
  const unread = h.call(['at', 'kit']);
  assert.deepEqual(gatesOf(unread).map((/** @type {any[]} */ g) => [g[1], g[4]]), [['unknown', `not JSON ${h.file}: line 1`], ['not ready', 'names nothing']]);
  await agreeWithRun('cli, unreadable allowance file', unread.result.gates.tools, async (tool) => h.call(['run', tool, 'v=hi']));
});

await test('at --brief gives no gates: its members are those of 2.7, and the allowance file is named nowhere', async () => {
  const d = folder(gateKit({ a: '(read)' }));
  const h = withHome(d);
  h.allow('kit#tool-a');
  assert.notEqual(h.call(['at', 'kit']).result.gates, null, 'the control: at without --brief gives gates');
  const brief = h.call(['at', 'kit', '--brief']);
  assert.equal(brief.exit, 0, JSON.stringify(brief.refusal));
  assert.equal(brief.result.gates, null);
  assert.ok(!JSON.stringify(brief).includes(h.file), 'at --brief names the allowance file');
});

await test('unsafe cache folder: run and test refuse R04 not read with a hint naming folder permissions and limits in all four languages', () => {
  const scratch = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-unsafe-cache-')));
  dirs.push(scratch);
  for (const [lang, page] of [['en', 'docs/limits.md'], ['fr', 'docs/fr/limites.md'], ['de', 'docs/limits.md'], ['it', 'docs/limits.md']]) {
    const cat = loadConfig({ configPath: null, langFlag: lang, standDir: scratch, rootDir: null }).catalog;
    const msg = cat.get('hint run unsafe cache');
    assert.ok(msg && msg.includes(page), `${lang}: missing or incomplete hint run unsafe cache: ${msg}`);
  }
  const files = gateKit({ a: '(read)' });
  files['kit/SKILL.md'] += '\n| v | gives |\n| --- | --- |\n| hi | hi |\n';
  const d = folder(files);
  const h = withHome(d);
  h.allow('kit#tool-a');
  const badHome = join(scratch, 'bad-home');
  const badCache = process.platform === 'darwin' ? join(badHome, 'Library', 'Caches', 'base') : join(badHome, 'cache');
  mkdirSync(badCache, { recursive: true });
  if (process.platform === 'win32') {
    const icacls = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'icacls.exe');
    const grant = spawnSync(icacls, [badCache, '/grant', '*S-1-1-0:(OI)(CI)W'], { encoding: 'utf8' });
    assert.equal(grant.status, 0, `icacls failed: ${grant.stderr}`);
  } else chmodSync(badCache, 0o777);
  const env = { HOME: badHome, XDG_CONFIG_HOME: h.xdg, APPDATA: h.xdg, XDG_CACHE_HOME: badCache, LOCALAPPDATA: badCache };
  const ran = JSON.parse(runBase(['-C', d, '--json', 'run', 'kit#tool-a', 'v=hi'], { env, noTerminal: true }).stdout);
  assert.deepEqual([ran.refusal?.code, ran.refusal?.cause], ['R04', 'not read']);
  assert.ok((ran.next?.[0]?.text ?? '').includes('docs/limits.md'), `run next lacks limits hint: ${JSON.stringify(ran.next)}`);
  const tested = JSON.parse(runBase(['-C', d, '--json', 'test'], { env, noTerminal: true }).stdout);
  assert.deepEqual([tested.refusal?.code, tested.refusal?.cause], ['R04', 'not read']);
  assert.ok((tested.result?.hint ?? '').includes('docs/limits.md'), `test result.hint lacks limits hint: ${JSON.stringify(tested.result)}`);
});

finish();
