#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli","mcp-stdio"],"mechanism":["executable-script-tools"]},"title":{"en":"Stops of run and gates of at (`test/cases/run-stops.mjs`): for each state of the folder, allowance file, door and level, the gate of at is the first row of its table that holds, and run stops there.","fr":"Arrêts de run et portes de at (`test/cases/run-stops.mjs`): pour chaque état du dossier, fichier d'autorisations, porte et niveau, la porte de at est la première ligne de sa table qui tient, et run s'arrête là."}}
// The gates of `at` and the stops of `run` (Part 1, I.5.3 `gates`, I.5.10, I.6.3) over the product of the conditions
// that stop a call: the state of the folder (agreed, never agreed, a section moved, a gap, never agreed in a gap, a
// tool gone from the disk, gone in a gap, an address that names another kind), the allowance file (none, a line per tool, a grant `*`, a file
// that cannot be read), the door (command line, server, server without --run) and every level of the table of
// coverage, a tool of a mounted package included. For each combination the gate is the one an oracle written from the
// rows of I.5.3 gives, and `run` of the tool then stops where the gate says.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DAY, packageKit } from '../interface/x-kit.mjs';
import { createSuite, runBase, useHermeticGit } from '../lib/harness.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { readServeAllowances } from '../../src/server/allowances.mjs';
import { createMcpCore } from '../../src/server/core.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'RUN STOPS', source: new URL(import.meta.url), declares: /^await test\(/gm });
const scratch = mkdtempSync(join(tmpdir(), 'base-run-stops-'));
process.on('exit', () => rmSync(scratch, { recursive: true, force: true }));

// One tool per level of the table of coverage, by key, in the order of the skill file; `u` (no Effect: line) last, so
// that a variant can cut it off. `p` is the tool of the mounted package, of level read.
const LEVELS = /** @type {Array<[string, string | null]>} */ ([['n', '(none)'], ['r', '(read)'], ['l', '(local)'], ['i', '(idempotent)'], ['x', ''], ['t', '(attest)'], ['u', null]]);
const PKG = packageKit();
const toolsOf = (/** @type {string} */ key) => (key === 'p' ? PKG.address : `kit#tool-${key}`);
const KEYS = [...LEVELS.map(([k]) => k), 'p'];
const KEY_OF = new Map(KEYS.map((k) => [toolsOf(k), k]));
const valueOf = (/** @type {string} */ key) => (key === 'p' ? 'word=hi' : 'v=hi');

/** The `Effect:` line of a tool, none for `u`. @param {string} key @param {string | null} level */
function effectLine(key, level) {
  if (level === null) return '';
  return level === '' ? `Effect: kit.${key}: acts\n` : `Effect: kit.${key} ${level}: acts\n`;
}
/** The section of one tool. @param {string} key @param {string | null} level */
const section = (key, level) => `## Tool: ${key}\nScript: t.mjs\nInput: v, text\n${effectLine(key, level)}`;
const SKILL = `---\nname: kit\ndescription: "Tools."\n---\n# kit\n\n${LEVELS.map(([k, l]) => section(k, l)).join('\n')}`;
/** The skill file without the tool u. @param {string} s */
const withoutU = (s) => s.replace(/\n## Tool: u\n[\s\S]*$/, '');
/** The skill file with a gap in the way of working: a level that does not exist. @param {string} s */
const withGap = (s) => s.replace('kit.l (local)', 'kit.l (write)');

/**
 * The states of the folder: whether it is agreed first, then what changes on the disk. In `another kind` the folder
 * of the way becomes a part whose rule `Tool u` has the address of the tool u, and its skill file is set aside.
 */
const VARIANTS = /** @type {Record<string, { keep: boolean, skill: (s: string) => string, add?: Record<string, string> }>} */ ({
  agreed: { keep: true, skill: (s) => s },
  'never agreed': { keep: false, skill: (s) => s },
  moved: { keep: true, skill: (s) => s.replace('Effect: kit.r (read): acts', 'Effect: kit.r (read): acts twice') },
  gap: { keep: true, skill: withGap },
  'never agreed, in a gap': { keep: false, skill: withGap },
  gone: { keep: true, skill: withoutU },
  'gone in a gap': { keep: true, skill: (s) => withGap(withoutU(s)) },
  'another kind': { keep: true, skill: (s) => s, add: { 'kit/AGENTS.md': '# Kit\n\n## Rules\n\n### Tool u\n\nAsk first.\n' } },
});
const ALLOWANCES = ['none', 'own', 'star', 'unreadable'];
const STAR = '* (read)';

/** The variants with a gap in the way of working, and those never agreed. */
const GAPPED = new Set(['gap', 'gone in a gap', 'never agreed, in a gap']);
const NEVER_AGREED = new Set(['never agreed', 'never agreed, in a gap']);

/**
 * Where the disk holds no tool at the address, by `<variant>/<key>`: the cause of test 1 of `run`. A tool gone is
 * R02 `names nothing`, or R03 `incomplete` where a gap takes its way; the address of a rule is R02 `kind`; a tool set
 * aside with its skill file, or put out by a level that does not exist, is R03 `incomplete`.
 */
const ADDRESS = new Map([
  ['gone/u', 'names nothing'], ['gone in a gap/u', 'incomplete'], ['another kind/u', 'kind'],
  ...['n', 'r', 'l', 'i', 'x', 't'].map((k) => /** @type {[string, string]} */ ([`another kind/${k}`, 'incomplete'])),
  ...[...GAPPED].map((v) => /** @type {[string, string]} */ ([`${v}/l`, 'incomplete'])),
]);

/** @typedef {{ variant: string, allowance: string, door: string, key: string, file: string }} Combination */

/** Whether a line of the allowance file lists the tool for its cell: its own line, or the grant for none and read. @param {Combination} c */
const listed = (c) => c.allowance === 'own' || (c.allowance === 'star' && (c.key === 'n' || c.key === 'r'));
/** The subject of the line that lists the tool. @param {Combination} c */
const subjectOf = (c) => (c.allowance === 'own' ? toolsOf(c.key) : STAR);

/**
 * The rows of the table of I.5.3, in its order, each read from the conditions of a combination alone: the gate is
 * the first row that holds, as [gate, cause, subject].
 * @type {Array<[(c: Combination) => boolean, (c: Combination) => [string, string | null, string | null]]>}
 */
const ROWS = [
  [(c) => c.door === 'closed', () => ['never', 'no permission', null]],
  [(c) => ADDRESS.has(`${c.variant}/${c.key}`), (c) => ['not ready', /** @type {string} */ (ADDRESS.get(`${c.variant}/${c.key}`)), null]],
  [(c) => c.door === 'cli' && c.allowance === 'unreadable', (c) => ['unknown', `not JSON ${c.file}: line 1`, null]],
  [(c) => c.key !== 'p' && GAPPED.has(c.variant), () => ['not ready', 'incomplete', null]],
  [(c) => NEVER_AGREED.has(c.variant) || (c.variant === 'moved' && c.key === 'r'), () => ['not ready', 'not yet agreed code', null]],
  [(c) => c.key === 't' && c.door !== 'cli', () => ['never', 'attest needs a person', null]],
  [(c) => c.key === 't', () => ['terminal', null, null]],
  [(c) => c.key === 'x' && c.door === 'cli', () => ['each call', null, null]],
  [(c) => c.key === 'p' && c.allowance === 'star', () => ['allowance', 'package tool', null]],
  [(c) => !listed(c), () => ['allowance', 'no allowance', null]],
  [(c) => c.key === 'x', (c) => ['each call', null, subjectOf(c)]],
  [() => true, (c) => ['allowed', null, subjectOf(c)]],
];
/** The gate I.5.3 gives a combination. @param {Combination} c */
const oracle = (c) => /** @type {(typeof ROWS)[number]} */ (ROWS.find(([holds]) => holds(c)))[1](c);

/** The refusal of `run` each cause of the gate `not ready` stands for. */
const NOT_READY = /** @type {Record<string, string>} */ ({ 'names nothing': 'R02', kind: 'R02', incomplete: 'R03', 'not yet agreed code': 'R03' });

/** Whether the answer of `run` is the stop the gate names. @param {any} gate @param {any} env */
function runMeets(gate, env) {
  const r = env.refusal;
  if (gate.gate === 'allowed') return r === null || r.code === undefined;
  if (gate.gate === 'each call') return r?.cause === 'call not shown';
  if (gate.gate === 'terminal') return r?.cause === 'attest needs a person';
  if (gate.gate === 'not ready') return r?.code === NOT_READY[gate.cause] && r.cause === gate.cause;
  if (gate.gate === 'unknown') return r?.code === 'R07' && `${r.cause} ${r.argument}` === gate.cause;
  return r?.code === 'R06' && r.cause === gate.cause;
}

/** @type {Map<string, string>} */
const DIGESTS = new Map();

/** A folder of a variant, agreed or not under its own configuration folder; the calls of `base` on it. @param {string} name */
function folderOf(name) {
  const dir = realpathSync.native(mkdtempSync(join(scratch, 'kit-')));
  const xdg = mkdtempSync(join(scratch, 'xdg-'));
  for (const [p, text] of Object.entries({ ...PKG.folder.files, 'kit/SKILL.md': SKILL, 'kit/t.mjs': 'process.stdout.write("ran\\n");\n' })) {
    mkdirSync(join(dir, p, '..'), { recursive: true });
    writeFileSync(join(dir, p), text);
  }
  const call = (/** @type {string[]} */ args) => JSON.parse(runBase(['-C', dir, '--json', ...args], { env: { XDG_CONFIG_HOME: xdg, APPDATA: xdg }, noTerminal: true }).stdout);
  if (VARIANTS[name].keep) assert.equal(call(['keep', call(['change']).result.witness]).exit, 0, `${name}: the first keep`);
  // d(t) of each tool as `allow` prints it on the agreed folder (attest apart, which no line lists): the bytes of the
  // tools are those of every variant before its change.
  if (DIGESTS.size === 0) for (const k of KEYS.filter((key) => key !== 't')) DIGESTS.set(k, call(['allow', toolsOf(k)]).result.digest);
  writeFileSync(join(dir, 'kit', 'SKILL.md'), VARIANTS[name].skill(SKILL));
  for (const [p, text] of Object.entries(VARIANTS[name].add ?? {})) writeFileSync(join(dir, p), text);
  return { dir, xdg, call, file: join(xdg, 'base', 'allowances.jsonl') };
}

/** The allowance file of a folder for one variant of the file. @param {ReturnType<typeof folderOf>} f @param {string} allowance */
function writeAllowances(f, allowance) {
  rmSync(f.file, { force: true });
  if (allowance === 'none') return;
  mkdirSync(join(f.xdg, 'base'), { recursive: true });
  const line = (/** @type {string} */ subject, /** @type {string[]} */ keys) => JSON.stringify(['allow', f.dir, subject, DAY, keys.map((k) => [toolsOf(k), /** @type {string} */ (DIGESTS.get(k))])]);
  const lines = {
    own: [...DIGESTS.keys()].map((k) => line(toolsOf(k), [k])),
    star: [line(STAR, ['n', 'r', 'p'])],
    unreadable: ['not a line'],
  }[allowance];
  writeFileSync(f.file, (lines ?? []).map((l) => `${l}\n`).join(''));
}

/** `at` and `run` through a server of the folder, started with or without --run. @param {ReturnType<typeof folderOf>} f @param {boolean} allowRun */
async function serverOf(f, allowRun) {
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: f.dir, rootDir: f.dir });
  // A server started with no --allowances reads no line.
  const allowances = existsSync(f.file) ? readServeAllowances(f.file, f.dir, [f.dir]) : null;
  const core = createMcpCore({ rootDir: f.dir, folders: null, config, catalog, allowWrite: false, allowRun, allowances });
  await core.started();
  let id = 0;
  const call = async (/** @type {string} */ name, /** @type {any} */ args) => (await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } }))).response.result.structuredContent;
  return { at: (/** @type {string} */ address) => call('at', { address }), run: (/** @type {string} */ key) => call('run', { address: toolsOf(key), values: [valueOf(key)] }) };
}

/** The doors of a folder under one allowance file: their `at` and `run`. @param {ReturnType<typeof folderOf>} f @param {string} allowance */
async function doorsOf(f, allowance) {
  const cli = { at: async (/** @type {string} */ a) => f.call(['at', a]), run: async (/** @type {string} */ k) => f.call(['run', toolsOf(k), valueOf(k)]) };
  // A server reads the allowance file once, at its start, and does not start on one it cannot read.
  if (allowance === 'unreadable') return { cli };
  return { cli, server: await serverOf(f, true), closed: await serverOf(f, false) };
}

/**
 * The gates `at` gives on one door for the two ways of the folder. A server serves no text that is not agreed: there
 * `at` refuses the way, announces no gate, and no tool of the way runs either.
 * @param {string} where @param {{ at: (a: string) => Promise<any>, run: (k: string) => Promise<any> }} calls
 * @param {{ door: string, served: boolean }} at
 */
async function gatesOn(where, calls, { door, served }) {
  const gates = [];
  let refused = 0;
  for (const [way, keys] of /** @type {Array<[string, string[]]>} */ ([['kit', KEYS.filter((k) => k !== 'p')], ['pkg/stamp', ['p']]])) {
    const env = await calls.at(way);
    if (env.exit === 0) {
      gates.push(...env.result.gates.tools);
      continue;
    }
    assert.ok(door !== 'cli' && !served, `${where}: at ${way} refused: ${JSON.stringify(env.refusal)}`);
    const codes = door === 'closed' ? ['R06'] : ['R02', 'R03'];
    for (const k of keys) assert.ok(codes.includes((await calls.run(k)).refusal?.code), `${where}: at ${way} refused and run ${toolsOf(k)} did not`);
    refused++;
  }
  return { gates, refused };
}

/** The name of the row of I.5.3 a gate stands for. @param {any} gate */
const rowOf = (gate) => `${gate.gate}: ${gate.gate === 'unknown' ? 'R07' : gate.cause}${gate.subject === null ? '' : ', with its line'}`;
const ROW_NAMES = ['never: no permission', 'not ready: incomplete', 'not ready: names nothing', 'not ready: kind', 'unknown: R07', 'not ready: not yet agreed code',
  'never: attest needs a person', 'terminal: null', 'each call: null', 'each call: null, with its line', 'allowed: null, with its line', 'allowance: no allowance', 'allowance: package tool'];

await test('for every state, allowance file, door and level, the gate of at is the first row of I.5.3 that holds, and run stops there', async () => {
  const seen = new Set();
  let combinations = 0;
  let notServed = 0;
  for (const variant of Object.keys(VARIANTS)) {
    const f = folderOf(variant);
    for (const allowance of ALLOWANCES) {
      writeAllowances(f, allowance);
      for (const [door, calls] of Object.entries(await doorsOf(f, allowance))) {
        const where = `${variant}, ${allowance}, ${door}`;
        const { gates, refused } = await gatesOn(where, calls, { door, served: variant === 'agreed' || variant === 'never agreed' });
        notServed += refused;
        for (const gate of gates) {
          const key = /** @type {string} */ (KEY_OF.get(gate.tool));
          assert.deepEqual([gate.gate, gate.cause, gate.subject], oracle({ variant, allowance, door, key, file: f.file }), `${where}, ${gate.tool}: the gate of at is not the first row of I.5.3 that holds`);
          const ran = await calls.run(key);
          assert.ok(runMeets(gate, ran), `${where}, ${gate.tool}: at gives ${JSON.stringify(gate)} and run gives ${JSON.stringify(ran.refusal)}`);
          seen.add(rowOf(gate));
          combinations++;
        }
      }
    }
  }
  assert.deepEqual(ROW_NAMES.filter((r) => !seen.has(r)), [], `rows of I.5.3 no combination reached: the product misses a condition (seen: ${[...seen].join('; ')})`);
  console.log(`      ${combinations} combinations, all ${ROW_NAMES.length} rows of I.5.3 reached; ${notServed} ways not served`);
});

finish();
