#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["ranked-lexical-graph-finder"]},"title":{"en":"Finder guard and near words (`test/cases/find-finder-option.mjs`): `--finder` with guard, third-order near words, and `jeu-neuf-n2` routing parity.","fr":"Garde de moteur et mots proches (`test/cases/find-finder-option.mjs`): `--finder` gardé, mots proches de troisième ordre et parité `jeu-neuf-n2`."}}
// Cases for chantier C3-moteur: X3b (AR5 C: explicit `--finder <name>` on CLI only, guarded external finder module
// with 4-law enforcement and fallback to shipped finder, `test` judging with shipped finder by default) and X10
// (AR10 order 3: S before B, no T, `near_words` in form-3 JSON/schema/text, Y6 `address` in Part 1, committed
// `jeu-neuf-n2` reader, promise T18 across variants).

import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_ROOT, createSuite, runNode } from '../lib/harness.mjs';
import { parseResultsTsv, validateSchema } from '../../scripts/envelope-schema.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { createMcpCore } from '../../src/server/core.mjs';
import { finderRegister } from '../../src/ops/find/finders.mjs';
import * as benches from '../bench/benches.mjs';

const { test, finish } = createSuite({ summary: 'FIND FINDER OPTION', source: new URL(import.meta.url), declares: /^await test\(/gm });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const SCHEMA = JSON.parse(readFileSync(join(REPO_ROOT, 'suite-interface', 'envelope.schema.json'), 'utf8'));
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-c3-moteur-')));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

/** Run the CLI with an isolated configuration environment. @param {string[]} args */
const cli = (args) => runNode(CLI, args, { timeoutMs: 120000, env: { BASE_CONFIG: '' } });

/** Build the X3 corpus: normal ways, a followed-only way, an out unit (invalid UTF-8), and two parts. */
function buildX3Corpus() {
  const dir = join(work, 'x3b-corpus');
  mkdirSync(join(dir, 'alpha'), { recursive: true });
  mkdirSync(join(dir, 'beta'), { recursive: true });
  mkdirSync(join(dir, 'broken'), { recursive: true });
  writeFileSync(join(dir, 'AGENTS.md'), '# Org\nBASE: 2.0.\n');
  writeFileSync(join(dir, 'alpha', 'AGENTS.md'), [
    '# Alpha', '', '## Ways of working', '',
    '### Handle refund', 'Use when: customer asks for refund.', '', 'Process the refund.', '',
    '### Helper tariff', 'Use when: (followed only)', '', 'Internal refund formula.', '',
    '### Escalate dispute', 'Use when: billing disagreement.', '', 'Contact the billing desk.', '',
  ].join('\n'));
  writeFileSync(join(dir, 'beta', 'AGENTS.md'), '# Beta\n\n## Ways of working\n\n### Ship parcel\nUse when: dispatch order.\n\nSend refund slip with parcel.\n');
  writeFileSync(join(dir, 'broken', 'AGENTS.md'), Buffer.from([0x23, 0x20, 0x42, 0x61, 0x64, 0x0a, 0xff, 0xfe]));
  return dir;
}

/** Write adversarial and seeded-failure finder modules and their configuration file. */
function buildX3Config() {
  const adv = join(work, 'x3b-adv.mjs');
  writeFileSync(adv, [
    'process.stdin.resume();',
    "process.stdin.on('end', () => process.stdout.write(JSON.stringify({ found: ['alpha/helper-tariff', 'broken', 'no/such/way', 'alpha/escalate-dispute', 'beta/ship-parcel', 'alpha/escalate-dispute'] }) + '\\n'));",
  ].join('\n'));
  const crash = join(work, 'x3b-crash.mjs');
  writeFileSync(crash, 'process.exit(1);\n');
  const badJson = join(work, 'x3b-badjson.mjs');
  writeFileSync(badJson, "process.stdin.resume(); process.stdin.on('end', () => process.stdout.write('not json\\n'));\n");
  const badShape = join(work, 'x3b-badshape.mjs');
  writeFileSync(badShape, "process.stdin.resume(); process.stdin.on('end', () => process.stdout.write(JSON.stringify({ wrong: 1 }) + '\\n'));\n");
  const slow = join(work, 'x3b-slow.mjs');
  writeFileSync(slow, 'setTimeout(() => {}, 5000);\n');

  const cfg = join(work, 'x3b-corpus-cfg.json');
  writeFileSync(cfg, JSON.stringify({
    module_time_limit: 1,
    finders: {
      adv: [process.execPath, adv],
      missing: [join(work, 'no-such-binary-base-x3b')],
      crash: [process.execPath, crash],
      badjson: [process.execPath, badJson],
      badshape: [process.execPath, badShape],
      slow: [process.execPath, slow],
    },
  }));
  return cfg;
}

await test('X3b: find without --finder is byte-for-byte identical with and without a configured finder, and --finder selects a registered finder', () => {
  const dir = join(work, 'x3b-default');
  cpSync(HUT, dir, { recursive: true });
  const marker = join(work, 'x3b-default-ran.txt');
  const script = join(work, 'x3b-default-finder.mjs');
  writeFileSync(script, [
    "import { writeFileSync } from 'node:fs';",
    'process.stdin.resume();',
    `process.stdin.on('end', () => { writeFileSync(${JSON.stringify(marker)}, 'ran'); process.stdout.write(JSON.stringify({ found: ['reception/group-booking'] }) + '\\n'); });`,
  ].join('\n'));
  const cfg = join(work, 'x3b-default-config.json');
  writeFileSync(cfg, JSON.stringify({ modules: { finding: [process.execPath, script] }, finders: { org: [process.execPath, script] } }));
  const plain = cli(['--json', '-C', dir, 'find', 'booking']);
  const withCfg = cli(['--json', '-C', dir, '--config', cfg, 'find', 'booking']);
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(withCfg.status, 0, withCfg.stderr);
  assert.equal(withCfg.stdout, plain.stdout, 'default find answer changed when a finder module was configured');
  assert.equal(JSON.parse(plain.stdout).result.finder, finderRegister().shipped.name);
  assert.throws(() => readFileSync(marker, 'utf8'), 'configured finder ran without --finder');

  const picked = cli(['--json', '-C', dir, 'find', 'booking', '--finder', 'bm25f-3gram-1-near-words']);
  assert.equal(picked.status, 0, picked.stdout + picked.stderr);
  const env = JSON.parse(picked.stdout);
  assert.equal(env.result.finder, 'bm25f-3gram-1-near-words');
  assert.deepEqual(validateSchema(env, SCHEMA), [], JSON.stringify(env));

  const both = cli(['--json', '-C', dir, 'find', 'booking', '--exact', '--finder', 'rank-cp5']);
  assert.equal(both.status, 2, both.stdout + both.stderr);
  assert.equal(JSON.parse(both.stdout).refusal.code, 'R01');
  assert.equal(JSON.parse(both.stdout).refusal.cause, 'together');
});

await test('X3b: unknown finder and CLI commands are refused R01 form; the server door never exposes finder; config validates finders', async () => {
  const outsideStub = join(work, 'outside-finder.mjs');
  for (const bad of ['nosuch', `${process.execPath} ${outsideStub}`, './finder.mjs']) {
    const r = cli(['--json', '-C', HUT, 'find', 'booking', '--finder', bad]);
    assert.equal(r.status, 2, `${bad}: ${r.stdout}${r.stderr}`);
    const env = JSON.parse(r.stdout);
    assert.equal(env.refusal.code, 'R01', bad);
    assert.equal(env.refusal.cause, 'form', bad);
    assert.equal(env.refusal.argument, bad, bad);
    assert.equal(typeof env.result?.hint, 'string', bad);
  }
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: HUT, rootDir: HUT });
  const core = createMcpCore({ rootDir: HUT, config, catalog, allowRun: true });
  const listed = /** @type {any} */ (await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })));
  const findTool = listed.response.result.tools.find((/** @type {any} */ t) => t.name === 'find');
  const testTool = listed.response.result.tools.find((/** @type {any} */ t) => t.name === 'test');
  assert.equal(Object.hasOwn(findTool.inputSchema.properties, 'finder'), false, 'server find exposes finder');
  assert.equal(Object.hasOwn(testTool.inputSchema.properties, 'finder'), false, 'server test exposes finder');
  const srvCall = /** @type {any} */ (await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'find', arguments: { words: ['booking'], finder: 'rank-cp5' } } })));
  const srvEnv = srvCall.response.result.structuredContent ?? JSON.parse(srvCall.response.result.content[0].text);
  assert.equal(srvEnv.refusal.code, 'R01');
  assert.equal(srvEnv.refusal.cause, 'unknown word');

  const dir = join(work, 'x3b-cfg-root');
  cpSync(HUT, dir, { recursive: true });
  const cfgInside = join(work, 'x3b-inside.json');
  writeFileSync(cfgInside, JSON.stringify({ finders: { org: [process.execPath, join(dir, 'inside.mjs')] } }));
  assert.throws(() => loadConfig({ configPath: cfgInside, langFlag: null, standDir: dir, rootDir: dir }), (/** @type {any} */ e) => e.code === 'R07' && e.refusalCause === 'inside the root');
  const cfgBadSlug = join(work, 'x3b-badslug.json');
  writeFileSync(cfgBadSlug, JSON.stringify({ finders: { 'Bad Slug': [process.execPath, outsideStub] } }));
  assert.throws(() => loadConfig({ configPath: cfgBadSlug, langFlag: null, standDir: dir, rootDir: dir }), (/** @type {any} */ e) => e.code === 'R07' && e.refusalCause === 'type');
  const cfgCollide = join(work, 'x3b-collide.json');
  writeFileSync(cfgCollide, JSON.stringify({ finders: { 'rank-cp5': [process.execPath, outsideStub] } }));
  assert.throws(() => loadConfig({ configPath: cfgCollide, langFlag: null, standDir: dir, rootDir: dir }), (/** @type {any} */ e) => e.code === 'R07' && e.refusalCause === 'type');
});

await test('X3b: guarded configured finder admits zero out/followed-only/out-of-scope rows, keeps the four laws, and falls back to shipped finder on failure', () => {
  const dir = buildX3Corpus();
  const cfg = buildX3Config();
  const r = cli(['--json', '-C', dir, '--config', cfg, 'find', 'refund', '--part', 'alpha', '--finder', 'adv']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const env = JSON.parse(r.stdout);
  assert.equal(env.result.finder, 'adv');
  const addrs = env.result.rows.map((/** @type {any} */ row) => row.address);
  assert.equal(new Set(addrs).size, addrs.length, `duplicate rows: ${addrs}`);
  assert.ok(!addrs.includes('alpha/helper-tariff'), `followed-only row leaked: ${addrs}`);
  assert.ok(!addrs.includes('broken'), `out unit leaked: ${addrs}`);
  assert.ok(!addrs.includes('no/such/way'), `unknown address leaked: ${addrs}`);
  assert.ok(!addrs.includes('beta/ship-parcel'), `out-of-part row leaked: ${addrs}`);
  assert.ok(addrs.includes('alpha/handle-refund'), `Law 1 violated: literal hit omitted: ${addrs}`);
  assert.equal(addrs[0], 'alpha/escalate-dispute', 'admitted module row keeps its rank first');
  for (const row of env.result.rows) assert.ok(row.matched.length > 0, `Law 3 violated on ${row.address}`);
  assert.equal(env.result.rows[0].matched[0].how, '~');

  const rAbsent = cli(['--json', '-C', dir, '--config', cfg, 'find', 'reimbursement', '--part', 'alpha', '--finder', 'adv']);
  assert.equal(rAbsent.status, 0, rAbsent.stdout + rAbsent.stderr);
  const envAbsent = JSON.parse(rAbsent.stdout);
  assert.equal(envAbsent.result.finder, 'adv');
  assert.deepEqual(envAbsent.result.met_nothing, ['reimbursement']);
  assert.deepEqual(envAbsent.result.rows.map((/** @type {any} */ x) => x.address), ['alpha/escalate-dispute']);

  const baseline = JSON.parse(cli(['--json', '-C', dir, 'find', 'refund', '--part', 'alpha']).stdout);
  for (const name of ['missing', 'crash', 'badjson', 'badshape', 'slow']) {
    const fb = cli(['--json', '-C', dir, '--config', cfg, 'find', 'refund', '--part', 'alpha', '--finder', name]);
    assert.equal(fb.status, 0, `${name}: ${fb.stdout}${fb.stderr}`);
    const fbEnv = JSON.parse(fb.stdout);
    assert.equal(fbEnv.result.finder, finderRegister().shipped.name, `${name}: fallback must name the shipped finder`);
    assert.deepEqual(fbEnv.result.rows, baseline.result.rows, `${name}: fallback rows must match shipped finder`);
  }
});

await test('X3b: test judges with the shipped finder by default even when a module is configured, and switches only under --finder', () => {
  const dir = join(work, 'x3b-test');
  mkdirSync(join(dir, 'ops', 'book'), { recursive: true });
  writeFileSync(join(dir, 'AGENTS.md'), '# Desk\nBASE: 2.0.\n');
  writeFileSync(join(dir, 'ops', 'AGENTS.md'), '# Ops\n');
  writeFileSync(join(dir, 'ops', 'book', 'SKILL.md'), '---\nname: book\ndescription: "Reserve beds for a climbing group."\n---\n# Book\n\nConfirm beds.\n');
  writeFileSync(join(dir, 'examples.md'), '# Examples\n\n- Reserve beds for a climbing group => ops/book\n');

  const marker = join(work, 'x3b-test-marker.txt');
  const noneMod = join(work, 'x3b-test-none.mjs');
  writeFileSync(noneMod, [
    "import { writeFileSync } from 'node:fs';",
    'process.stdin.resume();',
    `process.stdin.on('end', () => { writeFileSync(${JSON.stringify(marker)}, 'ran'); process.stdout.write(JSON.stringify({ found: [] }) + '\\n'); });`,
  ].join('\n'));
  const cfg = join(work, 'x3b-test-cfg.json');
  writeFileSync(cfg, JSON.stringify({ modules: { finding: [process.execPath, noneMod] }, finders: { empty: [process.execPath, noneMod] } }));

  const def = cli(['--json', '-C', dir, '--config', cfg, 'test']);
  assert.equal(def.status, 0, def.stdout + def.stderr);
  const defEnv = JSON.parse(def.stdout);
  assert.deepEqual([defEnv.result.hold, defEnv.result.lack, defEnv.result.finding_not_executed], [1, 0, 0]);
  assert.equal(defEnv.result.finding[0].verdict, 'holds');
  assert.throws(() => readFileSync(marker, 'utf8'), 'configured module ran during default test');

  const reqDef = cli(['--json', '-C', dir, '--config', cfg, 'test', '--request', 'Reserve beds for a climbing group']);
  assert.equal(reqDef.status, 0, reqDef.stdout + reqDef.stderr);
  assert.ok(JSON.parse(reqDef.stdout).result.finding[0].returned.includes('ops/book'));
  assert.throws(() => readFileSync(marker, 'utf8'), 'configured module ran during default test --request');

  const withOpt = cli(['--json', '-C', dir, '--config', cfg, 'test', '--finder', 'empty']);
  assert.equal(withOpt.status, 0, withOpt.stdout + withOpt.stderr);
  assert.equal(JSON.parse(withOpt.stdout).result.lack, 1);
  assert.equal(readFileSync(marker, 'utf8'), 'ran');

  const withBuiltin = cli(['--json', '-C', dir, 'test', '--finder', 'bm25f-3gram-1-near-words']);
  assert.equal(withBuiltin.status, 0, withBuiltin.stdout + withBuiltin.stderr);
  assert.equal(JSON.parse(withBuiltin.stdout).result.hold, 1);

  assert.equal(JSON.parse(cli(['--json', '-C', dir, 'test', '--finder', 'nosuch']).stdout).refusal.cause, 'form');
  assert.equal(JSON.parse(cli(['--json', '-C', dir, 'test', '--finder', 'rank-cp5', '--finding', `"${process.execPath}" "${noneMod}"`]).stdout).refusal.cause, 'together');
});

await test('X10: AR10 order 3 (S before B, no T), near_words in form-3 JSON/schema/text, Y6 address in Part 1, jeu-neuf-n2 reader, T18', () => {
  const reg = finderRegister();
  const names = reg.finders.map((f) => f.name);
  assert.ok(names.indexOf('bm25f-3gram-1-near-words') < names.indexOf('bm25f-3gram-1-stem'), `S must precede B: ${names}`);
  assert.ok(!names.some((n) => n.includes('threshold')), `variant T must not be registered: ${names}`);
  assert.equal(reg.shipped.name, 'bm25f-3gram-1-near-words', 'S ships: admissible and below the comparator in no cell of held-out-3 (data/readings.tsv)');
  assert.equal(names.at(-1), 'rank-cp5', 'rank-cp5 stays the last of the chain');

  const rNear = cli(['--json', '-C', HUT, 'find', 'bookng', '--finder', 'bm25f-3gram-1-near-words']);
  assert.equal(rNear.status, 0, rNear.stdout + rNear.stderr);
  const envNear = JSON.parse(rNear.stdout);
  assert.equal(envNear.result.finder, 'bm25f-3gram-1-near-words');
  assert.deepEqual(envNear.result.met_nothing, ['bookng']);
  assert.ok(Array.isArray(envNear.result.near_words) && envNear.result.near_words.some((/** @type {any} */ x) => x.word === 'bookng' && x.folder_word === 'booking'), JSON.stringify(envNear.result));
  assert.equal(Object.hasOwn(envNear.result, 'near'), false, 'near_words must not reuse R02 near');
  assert.deepEqual(validateSchema(envNear, SCHEMA), [], JSON.stringify(envNear));
  assert.ok(validateSchema({ ...envNear, result: { ...envNear.result, near_words: [{ word: 123 }] } }, SCHEMA).length > 0, 'schema must reject malformed near_words');

  const tNear = cli(['-C', HUT, 'find', 'bookng', '--finder', 'bm25f-3gram-1-near-words']);
  assert.equal(tNear.status, 0, tNear.stderr);
  assert.match(tNear.stdout, /^near words:.*booking/m, tNear.stdout);

  // The shipped finder proposes near words by default; near_words is the product's optional member, after the table's.
  const envDef = JSON.parse(cli(['--json', '-C', HUT, 'find', 'bookng']).stdout);
  assert.deepEqual(envDef.result.near_words, envNear.result.near_words);
  const envRank = JSON.parse(cli(['--json', '-C', HUT, 'find', 'bookng', '--finder', 'rank-cp5']).stdout);
  assert.equal(Object.hasOwn(envRank.result, 'near_words'), false, 'a finder that proposes no word names no near_words');
  assert.deepEqual(Object.keys(envRank.result), parseResultsTsv(readFileSync(join(REPO_ROOT, 'suite-interface', 'results.tsv'), 'utf8')).get('find')?.map((m) => m.member));

  for (const f of ['bm25f-3gram-1-near-words', 'bm25f-3gram-1-stem', 'rank-cp5']) {
    const t18 = cli(['-C', HUT, 'find', 'allerg*', '--finder', f]);
    assert.equal(t18.status, 0, `${f}: ${t18.stderr}`);
    assert.match(t18.stdout, /record-every-dietary-allergy-before-service/, f);
    assert.match(t18.stdout, /allerg\*allergy \(title\)/, f);
  }

  const prog = readFileSync(join(REPO_ROOT, 'specs', 'program.md'), 'utf8');
  const i52 = prog.slice(prog.indexOf('### I.5.2'), prog.indexOf('### I.5.3'));
  assert.ok(i52.includes('`address`') && i52.includes('`~`'), 'Part 1 I.5.2 must admit `address` for `~` entries (Y6)');

  const ho2 = benches.readHeldOut2();
  const ho2Cases = readFileSync(join(ho2.dir, 'requests.jsonl'), 'utf8').split('\n').filter(Boolean);
  const ho2Queries = readFileSync(join(ho2.dir, 'queries.jsonl'), 'utf8').split('\n').filter(Boolean);
  assert.equal(ho2.requests.length, ho2Cases.length);
  assert.equal(ho2.requests.filter((r) => r.query !== null).length, ho2Queries.length);
});

await test('X3b (M1+M2): guardModuleAnswer strips near_words and non-literal ~ baseline rows, and unknown wire keys fall back', async () => {
  const { guardModuleAnswer } = await import('../../src/ops/find/configured.mjs');
  const { loadState } = await import('../../src/core/sources.mjs');
  const { opFind } = await import('../../src/ops/find.mjs');
  const { createMessageCatalog } = await import('../../src/core/messages.mjs');
  const stateObj = loadState('dir:' + HUT, { standDir: HUT });
  const catalog = createMessageCatalog();
  const baseWithApprox = opFind(stateObj, { words: ['bookng'], limit: 40 }, catalog, { finder: 'bm25f-3gram-1-near-words' });
  const fakeApproxRow = ['front-desk/take-a-booking', 'way of working', 'Take a booking', '', 'in force', [['bookng', '~', 'booking', 'title', null]]];
  const guarded = guardModuleAnswer([], stateObj, { words: ['bookng'], limit: 40 }, baseWithApprox, [fakeApproxRow], 'ext');
  assert.equal(Object.hasOwn(guarded.result, 'near_words'), false, 'near_words must not leak from shipped baseline');
  assert.deepEqual(guarded.result.rows, [], 'non-literal ~ rows from shipped baseline must not be injected by Law 1');

  const dir = mkdtempSync(join(tmpdir(), 'base-c3-m2-'));
  const extDir = mkdtempSync(join(tmpdir(), 'base-c3-m2-ext-'));
  try {
    writeFileSync(join(dir, 'AGENTS.md'), '# Studio\nBASE: 2.0.\n\n## Rule alpha\nAlpha rule.\n');
    const badMod = join(extDir, 'extra-key.mjs');
    writeFileSync(badMod, "process.stdout.write(JSON.stringify({ found: ['AGENTS.md#rule-alpha'], extra: 1 }));\n");
    const cfg = join(extDir, 'config.json');
    writeFileSync(cfg, JSON.stringify({ finders: { bad: [process.execPath, badMod] } }));
    const res = cli(['--json', '-C', dir, '--config', cfg, 'find', 'alpha', '--finder', 'bad']);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const env = JSON.parse(res.stdout);
    assert.equal(env.result.finder, finderRegister().shipped.name, 'extra wire key must fall back cleanly to shipped finder');
    assert.ok(env.head.some((/** @type {any} */ h) => h.id === 'finder-fallback' && h.arguments[0] === 'bad'), 'fallback must emit finder-fallback head remark');
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(extDir, { recursive: true, force: true });
  }
});

await test('C3 finitions: schema validation on --finder adv, --finder finding, --limit 1 --finder adv, version --json, and <1s find latency', async () => {
  const { loadState } = await import('../../src/core/sources.mjs');
  const { opFind } = await import('../../src/ops/find.mjs');
  const { createMessageCatalog } = await import('../../src/core/messages.mjs');
  const schema = JSON.parse(readFileSync(join(REPO_ROOT, 'suite-interface', 'envelope.schema.json'), 'utf8'));
  const extDir = mkdtempSync(join(tmpdir(), 'base-c3-m5-'));
  try {
    const mod = join(extDir, 'echo-finder.mjs');
    writeFileSync(mod, "process.stdout.write(JSON.stringify({ found: ['front-desk/take-a-booking'] }));\n");
    const cfg = join(extDir, 'config.json');
    writeFileSync(cfg, JSON.stringify({
      modules: { finding: [process.execPath, mod] },
      finders: { adv: [process.execPath, mod] },
    }));

    const advRes = cli(['--json', '-C', HUT, '--config', cfg, 'find', 'booking', '--finder', 'adv']);
    assert.equal(advRes.status, 0, advRes.stdout + advRes.stderr);
    assert.deepEqual(validateSchema(JSON.parse(advRes.stdout), schema), [], 'find --finder adv must match envelope schema');

    const limRes = cli(['--json', '-C', HUT, '--config', cfg, 'find', 'booking', '--limit', '1', '--finder', 'adv']);
    assert.equal(limRes.status, 0, limRes.stdout + limRes.stderr);
    const limEnv = JSON.parse(limRes.stdout);
    assert.deepEqual(validateSchema(limEnv, schema), [], 'find --limit 1 --finder adv must match envelope schema');
    assert.ok(limEnv.result.rows.length <= 1);

    const modRes = cli(['--json', '-C', HUT, '--config', cfg, 'find', 'booking', '--finder', 'finding']);
    assert.equal(modRes.status, 0, modRes.stdout + modRes.stderr);
    assert.deepEqual(validateSchema(JSON.parse(modRes.stdout), schema), [], 'find --finder finding must match envelope schema');

    const verRes = cli(['--json', '-C', HUT, 'version']);
    assert.equal(verRes.status, 0, verRes.stdout + verRes.stderr);
    assert.deepEqual(validateSchema(JSON.parse(verRes.stdout), schema), [], 'version --json must match envelope schema');

    const stateObj = loadState('dir:' + HUT, { standDir: HUT });
    const cat = createMessageCatalog('en');
    const t0 = Date.now();
    const builtIn = opFind(stateObj, { words: ['booking'], limit: 40 }, cat);
    const elapsedMs = Date.now() - t0;
    assert.ok(builtIn.result.rows.length > 0);
    assert.ok(elapsedMs < 1000, `built-in find on mountain-hut took ${elapsedMs} ms (limit < 1000 ms)`);
  } finally {
    rmSync(extDir, { recursive: true, force: true });
  }
});

await test('O1-F: visible finder-fallback, module ways-only admission, test.finder & server R06, toObjects length guard, per-argument prefix', async () => {
  const { toObjects } = await import('../../src/ops/forms/rows.mjs');
  const { requestWords } = await import('../../src/ops/find/request.mjs');

  // O1-F9: toObjects throws on tuple length mismatch instead of emitting undefined members.
  assert.throws(() => toObjects([['only-one']], ['a', 'b']), /tuple length/);
  assert.deepEqual(toObjects([['x', 'y']], ['a', 'b']), [{ a: 'x', b: 'y' }]);

  // O1-F10: trailing `*` makes only the last word of an argument ending in `*` a prefix word.
  assert.deepEqual(requestWords(['pric* list']).map((w) => [w.word, w.prefix]), [['pric', false], ['list', false]]);
  assert.deepEqual(requestWords(['pric*', 'list']).map((w) => [w.word, w.prefix]), [['pric', true], ['list', false]]);
  // The arguments are cut as one request (I.5.2): a digit group that spans two arguments is one word.
  assert.deepEqual(requestWords(['5', '000']).map((w) => [w.word, w.prefix]), [['5000', false]]);
  assert.deepEqual(requestWords(['5', '000*']).map((w) => [w.word, w.prefix]), [['5000', true]]);
  assert.throws(() => requestWords(['list', '*']), (/** @type {any} */ e) => e.code === 'R01' && e.refusalCause === 'form' && e.argument === '*');

  // O1-F1 + O1-F3: module failure emits finder-fallback head remark; non-way addresses from module are dropped.
  const extDir = mkdtempSync(join(tmpdir(), 'base-o1f-'));
  try {
    const partMod = join(extDir, 'part-mod.mjs');
    writeFileSync(partMod, "process.stdout.write(JSON.stringify({ found: ['reception', 'reception/booking'] }));\n");
    const failMod = join(extDir, 'fail-mod.mjs');
    writeFileSync(failMod, 'process.exit(2);\n');
    const cfg = join(extDir, 'cfg.json');
    writeFileSync(cfg, JSON.stringify({ finders: { kindmod: [process.execPath, partMod], failmod: [process.execPath, failMod] } }));

    const rKind = cli(['--json', '-C', HUT, '--config', cfg, 'find', 'zzznohit', '--finder', 'kindmod']);
    assert.equal(rKind.status, 0, rKind.stdout + rKind.stderr);
    const kindEnv = JSON.parse(rKind.stdout);
    assert.ok(!kindEnv.result.rows.some((/** @type {any} */ row) => row.address === 'reception'), 'part address must not be admitted by module guard');

    const rFail = cli(['--json', '-C', HUT, '--config', cfg, 'find', 'booking', '--finder', 'failmod']);
    assert.equal(rFail.status, 0, rFail.stdout + rFail.stderr);
    const failEnv = JSON.parse(rFail.stdout);
    assert.equal(failEnv.result.finder, finderRegister().shipped.name);
    assert.ok(failEnv.head.some((/** @type {any} */ h) => h.id === 'finder-fallback' && h.arguments[0] === 'failmod'), 'module failure must emit finder-fallback head remark');

    // O1-F7: CLI test names `finder` in result; server test with request refuses R06 no module when no finding module is configured.
    const rTest = cli(['--json', '-C', HUT, 'test', '--request', 'twelve people in July']);
    assert.equal(rTest.status, 0, rTest.stdout + rTest.stderr);
    assert.equal(JSON.parse(rTest.stdout).result.finder, finderRegister().shipped.name);

    const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: HUT, rootDir: HUT });
    const core = createMcpCore({ rootDir: HUT, config, catalog, allowRun: true });
    const srvReq = /** @type {any} */ (await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'test', arguments: { request: 'twelve people in July' } } })));
    const srvEnv = srvReq.response.result.structuredContent ?? JSON.parse(srvReq.response.result.content[0].text);
    assert.equal(srvEnv.refusal.code, 'R06');
    assert.equal(srvEnv.refusal.cause, 'no module');
  } finally {
    rmSync(extDir, { recursive: true, force: true });
  }
});

finish();
