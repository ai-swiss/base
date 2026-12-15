#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["ranked-lexical-graph-finder"]},"title":{"en":"Finders of the register (`test/cases/find-engine.mjs`): the finders of the register with their names and constants, the honesty of each `~` entry, and the finder cached per state.","fr":"Moteurs du registre (`test/cases/find-engine.mjs`): les moteurs du registre avec leurs noms et leurs constantes, l'honnêteté de chaque entrée `~` et le moteur gardé par état."}}
// Cases of the finders of the register, the shipped one among them, and of what serves every finder: `bm25f-3gram-1` and
// the variants that keep no neighbour row, each registered with its own name and constants; the honesty of every `~`
// entry; the noise scenes and the check of need RT16 as rewritten; the member of near words; the finder cached per
// state; the list of function words read only by a finder that uses it; the root handed to the module `finding`; and
// the reader of a new held-out set of the gate of finding.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';

import { PYTHON_ABSENT, REPO_ROOT, createSuite, pythonCommand, runNode } from '../lib/harness.mjs';
import { createMessageCatalog } from '../../src/core/messages.mjs';
import { deepFreeze } from '../../src/core/freeze.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { createStateCache, loadState } from '../../src/core/sources.mjs';
import { createMcpCore } from '../../src/server/core.mjs';
import { opFind } from '../../src/ops/find.mjs';
import * as finders from '../../src/ops/find/finders.mjs';
import { searchFold } from '../../src/ops/find/fold.mjs';
import { thingsOf } from '../../src/ops/find/things.mjs';
import { readTsv } from '../../src/core/m/tsv.mjs';
import { dishonestEntries, freshFolder, playScenes, SCENES } from '../bench/scenes.mjs';
import * as benches from '../bench/benches.mjs';
import { nospaceFolder, parity } from '../bench/parity-find.mjs';
import * as n7 from '../bench/n7-tree.mjs';
import { orderDifferences } from '../bench/orders-find.mjs';


const { constantsDigest, finderRegister, parseConstants } = finders;

const { test, finish, skip } = createSuite({ summary: 'FIND ENGINE SUMMARY', source: new URL(import.meta.url), declares: /^await test\(/gm, allowedSkips: [PYTHON_ABSENT] });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const DATA = (/** @type {string} */ name) => readFileSync(join(REPO_ROOT, 'data', name), 'utf8');
const CATALOG = createMessageCatalog('en');
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-find-engine-')));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));
const stateOf = (/** @type {string} */ dir) => loadState('disk', /** @type {any} */ ({ standDir: dir, foundRoot: dir }));
const answerOf = (/** @type {any} */ state, /** @type {string[]} */ words, /** @type {string} */ finder) => opFind(state, { words, limit: 100000 }, CATALOG, { finder });
const find = (/** @type {any} */ state, /** @type {string[]} */ words, /** @type {string} */ finder) => answerOf(state, words, finder).result;
const { words: cutWords } = searchFold();

// The finders that give no row reached by 3-grams alone: their rules order by the grams and do not add rows by them.
const KEEPS_NO_NEIGHBOUR = (/** @type {{ rules: string[] }} */ f) => f.rules.some((r) => r.startsWith('trigram-order'));

// Requests that reach rows by every way a finder may: literal words, prefixes, word forms, typos, compounds, words of
// an address, nonsense.
const REQUESTS = [
  ['allergies'], ['alergies'], ['booking'], ['Gruppenbuchung'], ['deposit', 'group'], ['kitchen*'], ['frühstück'],
  ['wifi', 'password'], ['xyzzying'], ['reception'], ['pricing', 'tools'], ['halfboard'], ['the', 'a', 'of'], ['5 000'],
];

await test('the register holds bm25f-3gram-1 before rank-cp5, not shipped, with the digest of its constants; bm25f-3gram-1-near-words ships', async () => {
  const reg = finderRegister();
  const names = reg.finders.map((f) => f.name);
  const row = reg.finders.find((f) => f.name === 'bm25f-3gram-1');
  assert.ok(row, `data/finders.tsv has no row bm25f-3gram-1: ${names.join(', ')}`);
  assert.ok(names.indexOf('bm25f-3gram-1') < names.indexOf('rank-cp5'), `bm25f-3gram-1 stands after rank-cp5 in the chain: ${names.join(', ')}`);
  assert.equal(row.ships, false);
  assert.equal(row.constants, constantsDigest('bm25f-3gram-1', parseConstants(DATA('find-constants.tsv'))));
  assert.deepEqual(row.how, ['=', '*', '~']);
  assert.equal(reg.shipped.name, 'bm25f-3gram-1-near-words');
  assert.ok(!('notHonest' in (await import('../../src/ops/find/bm25f-3gram-1.mjs'))), 'the module bm25f-3gram-1 exports a counter of the experiment');
});

await test('every ~ entry of every finder that registers ~ names a word that stands in the field it names', () => {
  const state = stateOf(HUT);
  for (const { name } of finderRegister().finders.filter((f) => f.how.includes('~'))) {
    for (const words of REQUESTS) {
      const bad = dishonestEntries(state, answerOf(state, words, name), cutWords);
      assert.deepEqual(bad, [], `${name} on "${words.join(' ')}"`);
    }
  }
});

await test('the noise scenes find noise in bm25f-3gram-1, so that a scene that passes says something', () => {
  const played = playScenes('bm25f-3gram-1', cutWords, { fresh: freshFolder() });
  assert.ok(played.find((p) => p.scene === 'hut-fruhstuck')?.rows.length, `bm25f-3gram-1 gives no row to frühstück: ${JSON.stringify(played)}`);
});

await test('each finder that keeps no neighbour row gives no row in the noise scenes, and RT16 as rewritten holds', () => {
  const variants = finderRegister().finders.filter(KEEPS_NO_NEIGHBOUR);
  assert.ok(variants.length >= 4, `data/finders.tsv registers ${variants.length} finders that keep no neighbour row, the measure plays four`);
  const fresh = freshFolder();
  for (const { name } of variants) {
    for (const p of playScenes(name, cutWords, { fresh })) {
      assert.deepEqual(p.rows, [], `${name}, scene ${p.scene}: rows`);
      assert.deepEqual(p.rt16, [], `${name}, scene ${p.scene}: RT16`);
    }
  }
  assert.equal(SCENES.length, 3);
});

await test('the near words: a member whose name no refusal and no operation uses, each folder word met literally', () => {
  const members = readTsv(readFileSync(join(REPO_ROOT, 'suite-interface', 'results.tsv'), 'utf8'), 'results.tsv').rows.map((r) => r[2]);
  // R02 `names nothing` and `kind` name the addresses near the one asked in the member `near` (program, the refusal
  // register); a member of near words under that name would read as addresses.
  const refusalMembers = ['near', 'hint'];
  assert.ok(!members.includes('near_words') && !refusalMembers.includes('near_words'), 'near_words is a member of another answer');
  const state = stateOf(HUT);
  const near = finderRegister().finders.filter((f) => f.rules.includes('near-words'));
  assert.ok(near.length >= 2, 'no finder of the register proposes near words');
  for (const { name } of near) {
    const r = find(state, ['bookng'], name);
    assert.deepEqual([r.rows, r.met_nothing], [[], ['bookng']], name);
    assert.ok(Array.isArray(r.near_words) && r.near_words.length > 0, `${name} proposes no word for bookng: ${JSON.stringify(r.near_words)}`);
    for (const { word, folder_word: folderWord } of r.near_words) {
      assert.equal(word, 'bookng', name);
      assert.ok(find(state, [folderWord], name).rows.length > 0, `${name}: the word proposed, ${folderWord}, meets no thing`);
    }
    assert.deepEqual(find(state, ['booking'], name).near_words, [], `${name}: a word met literally gets a proposal`);
  }
  const rank = find(state, ['bookng'], 'rank-cp5');
  assert.ok(!('near_words' in rank), 'a finder that proposes no word answers with the member of one that does');
});

/** A copy of the hut agreed as a person agrees it: `change`, then `keep` with the witness shown. @param {string} name */
function agreedHut(name) {
  const dir = join(work, name);
  cpSync(HUT, dir, { recursive: true });
  agree(dir);
  return dir;
}

/** @param {string} dir */
function agree(dir) {
  const run = (/** @type {string[]} */ args) => JSON.parse(runNode(CLI, ['--json', '-C', dir, ...args], { timeoutMs: 120000, env: { BASE_CONFIG: '' } }).stdout);
  const shown = run(['change']);
  assert.equal(typeof shown.result?.witness, 'string', JSON.stringify(shown).slice(0, 500));
  assert.equal(run(['keep', shown.result.witness]).exit, 0, `keep in ${dir}`);
}

/** The find of one server on a folder, and the rows of each answer, read by the names of the columns. @param {string} dir */
function serverOf(dir) {
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: dir, rootDir: dir });
  const core = createMcpCore({ rootDir: dir, config, catalog });
  let id = 0;
  return async (/** @type {string[]} */ words) => {
    const r = /** @type {any} */ (await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: 'find', arguments: { words } } })));
    assert.ok(r.response?.result && !r.response.result.isError, JSON.stringify(r.response));
    const sc = r.response.result.structuredContent ?? JSON.parse(r.response.result.content[0].text);
    return /** @type {string[]} */ (sc.result.rows.map((/** @type {any} */ row) => row.address));
  };
}

// The folders a server reads at each call: E is the disk, E is the agreed state equal to the disk, E holds a harness
// file under a dot name, E differs from the disk by an edit nobody agreed.
const SERVED = {
  'no agreed state': () => {
    const dir = join(work, 'served-new');
    cpSync(HUT, dir, { recursive: true });
    return dir;
  },
  'agreed, nothing differs': () => agreedHut('served-agreed'),
  'agreed, a harness file under a dot name': () => {
    const dir = join(work, 'served-dot');
    cpSync(HUT, dir, { recursive: true });
    mkdirSync(join(dir, '.github'), { recursive: true });
    writeFileSync(join(dir, '.github', 'copilot-instructions.md'), 'Read AGENTS.md at the root of this repository and follow it.\n');
    agree(dir);
    return dir;
  },
  'agreed, an edit nobody agreed': () => {
    const dir = agreedHut('served-edited');
    writeFileSync(join(dir, 'reception', 'AGENTS.md'), `${readFileSync(join(dir, 'reception', 'AGENTS.md'), 'utf8')}\nA line nobody agreed.\n`);
    return dir;
  },
};

await test('a second find on the same state, in one server process, builds no index again, whatever E is', async () => {
  for (const [situation, make] of Object.entries(SERVED)) {
    const served = serverOf(make());
    const before = finders.indexBuilds();
    await served(['booking']);
    const built = finders.indexBuilds() - before;
    await served(['allergy']);
    await served(['group', 'deposit']);
    assert.deepEqual([built, finders.indexBuilds() - before - built], [1, 0], `${situation}: builds on the first call, then on the two calls after`);
  }
  // A finder that builds an index on the list of things keeps it too: the server reads the state again at each call.
  const dir = join(work, 'served-new');
  const cache = createStateCache(4);
  const read = () => loadState('disk', /** @type {any} */ ({ standDir: dir, foundRoot: dir, stateCache: cache }));
  opFind(read(), { words: ['booking'] }, CATALOG, { finder: 'bm25f-3gram-1-stem' });
  const once = finders.indexBuilds();
  opFind(read(), { words: ['allergy'] }, CATALOG, { finder: 'bm25f-3gram-1-stem' });
  assert.equal(finders.indexBuilds(), once, 'a second read of the same bytes built the index of bm25f-3gram-1-stem again');
});

await test('a changed byte gives the new answer: every finder, over the cache of states, and the server once the edit is kept', async () => {
  for (const { name } of finderRegister().finders) {
    const dir = join(work, `changed-${name}`);
    cpSync(HUT, dir, { recursive: true });
    const cache = createStateCache(4);
    const read = () => loadState('disk', /** @type {any} */ ({ standDir: dir, foundRoot: dir, stateCache: cache }));
    const rows = () => find(read(), ['zorglubix'], name).rows.map((/** @type {any[]} */ r) => r[0]);
    const file = join(dir, 'kitchen', 'AGENTS.md');
    const text = readFileSync(file, 'utf8');
    const before = rows();
    writeFileSync(file, text.replace(/^# Kitchen$/m, '# Kitchen zorglubix'));
    const after = rows();
    writeFileSync(file, text);
    assert.ok(!before.includes('kitchen') && after.includes('kitchen') && !rows().includes('kitchen'), `${name}: ${before} / ${after}`);
  }
  const dir = agreedHut('served-kept');
  const served = serverOf(dir);
  const file = join(dir, 'kitchen', 'AGENTS.md');
  writeFileSync(file, readFileSync(file, 'utf8').replace(/^# Kitchen$/m, '# Kitchen zorglubix'));
  assert.ok(!(await served(['zorglubix'])).includes('kitchen'), 'an edit nobody agreed steers a find');
  agree(dir);
  assert.ok((await served(['zorglubix'])).includes('kitchen'), 'the server answers on the state it read before the keep');
});

await test('find answers with the shipped finder from a program whose data lacks function-words.tsv', () => {
  const copy = join(work, 'program');
  cpSync(join(REPO_ROOT, 'src'), join(copy, 'src'), { recursive: true });
  cpSync(join(REPO_ROOT, 'data'), join(copy, 'data'), { recursive: true, filter: (p) => !p.endsWith('function-words.tsv') });
  cpSync(join(REPO_ROOT, 'suite'), join(copy, 'suite'), { recursive: true });
  cpSync(join(REPO_ROOT, 'package.json'), join(copy, 'package.json'));
  const r = runNode(join(copy, 'src', 'cli.mjs'), ['--json', '-C', HUT, 'find', 'booking'], { timeoutMs: 120000, env: { BASE_CONFIG: '' } });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  assert.equal(JSON.parse(r.stdout).result.finder, 'bm25f-3gram-1-near-words');
});

await test('test hands the module finding the root of the folder tested: no PATH entry of the root reaches it', () => {
  const root = join(work, 'rooted');
  cpSync(HUT, root, { recursive: true });
  const inside = join(root, 'bin');
  mkdirSync(inside, { recursive: true });
  const report = join(work, 'report.json');
  const finder = join(work, 'finder-reports.mjs');
  writeFileSync(finder, [
    "import { writeFileSync } from 'node:fs';",
    'process.stdin.resume();',
    `process.stdin.on('end', () => { writeFileSync(${JSON.stringify(report)}, JSON.stringify({ path: process.env.PATH, cwd: process.cwd() })); process.stdout.write(JSON.stringify({ found: [] }) + '\\n'); });`,
  ].join('\n'));
  const env = { BASE_CONFIG: '', PATH: [inside, dirname(process.execPath), ...String(process.env.PATH).split(delimiter)].join(delimiter) };
  const r = runNode(CLI, ['--json', '-C', join(root, 'kitchen'), 'test', '--finding', `"${process.execPath}" "${finder}"`], { timeoutMs: 120000, env });
  assert.notEqual(r.status, 2, `${r.stdout}${r.stderr}`);
  const seen = JSON.parse(readFileSync(report, 'utf8'));
  assert.ok(!seen.path.split(delimiter).includes(inside), `the module finding was handed the PATH entry ${inside}, which lies in the root ${root}`);
});

await test('the third set of the gate of finding: the reader takes the schema of the benches and refuses what is missing', () => {
  const dir = join(work, 'set-2');
  mkdirSync(join(dir, 'cas'), { recursive: true });
  const cases = [
    { id: 'n-001', langue: 'fr', demande: 'je cherche le barème des primes', attendu: { issue: 'route', destinations: ['groupe:rh-paie/bareme'] } },
    { id: 'n-002', langue: 'de', demande: 'Lohnabrechnung', attendu: { issue: 'route', destinations: ['banque:credit/x'] }, accepte_aussi: [{ issue: 'route', destinations: ['banque:credit/y'] }] },
    { id: 'n-003', langue: 'en', demande: 'nothing fits', attendu: { issue: 'aucune' } },
  ];
  writeFileSync(join(dir, 'cas', 'cas.jsonl'), cases.map((c) => JSON.stringify(c)).join('\n') + '\n');
  writeFileSync(join(dir, 'requetes.jsonl'), `${JSON.stringify({ id: 'n-001', requete: 'barème primes' })}\n`);
  const set = benches.readHeldOut2(dir);
  assert.deepEqual(set.requests.map((r) => [r.id, r.language, r.right, r.query]), [
    ['n-001', 'fr', ['groupe/rh-paie/bareme'], 'barème primes'],
    ['n-002', 'de', ['banque/credit/x', 'banque/credit/y'], null],
  ]);
  writeFileSync(join(dir, 'cas', 'cas.jsonl'), '{"id": "n-009", "langue": "fr"}\n');
  assert.throws(() => benches.readHeldOut2(dir), (/** @type {any} */ e) => e.message.includes(join(dir, 'cas', 'cas.jsonl')) && e.message.includes('demande'));
  const missing = join(work, 'no-set');
  assert.throws(() => benches.readHeldOut2(missing), (/** @type {any} */ e) => e.message.includes(missing) && e.message.includes('replay-find.mjs --set held-out-2'));
});

await test('a set played and logged once is refused a second logged run, which names the earlier one', () => {
  const header = 'check\tsubject\tenvironment\tverdict\trule\trun\tdate\tearlier\tnote';
  const run = (/** @type {string} */ set, /** @type {string} */ finder, /** @type {string} */ date) => ['case:bench/replay-find', 'sha256:x', `set=${set} finder=${finder} code=-`, 'pass', 'no cell below the comparator', '-', date, '0', '-'].join('\t');
  const lines = [header, run('held-out', 'rank-cp5', '2026-12-03'), 'platform:macos-arm64\tcommit:x\tos=macos arch=arm64\tpass\t-\t-\t2027-01-03\t0\theld-out-2'];
  assert.equal(benches.earlierRunOf(lines, 'held-out-2'), null);
  const played = [...lines, run('held-out-2', 'bm25f-3gram-1-near-words', '2027-01-04')];
  assert.match(String(benches.earlierRunOf(played, 'held-out-2')), /finder=bm25f-3gram-1-near-words .*\t2027-01-04\t/);
});

await test('the second build in Python gives the same words, rows, entries, met_nothing and near words on the folder written without spaces', () => {
  if (pythonCommand() === null) return skip(PYTHON_ABSENT);
  const { answers, differences } = parity([nospaceFolder()]);
  assert.deepEqual(differences, [], 'run node test/bench/parity-find.mjs');
  assert.equal(answers, 35 * 5, 'the 35 requests of test/fixtures/nospace-cafe for the five finders of the family');
});

await test('the tree of 1,998 ways is rebuilt from the repository as the experiment measured it: ways, things searched, digest', () => {
  const counts = n7.writeN7Tree(join(work, 'n7-tree'));
  assert.deepEqual([counts.ways, counts.things, counts.digest], [1998, 2218, n7.N7_DIGEST]);
});

await test('the order of every finder on the hut is the expected one, written once and compared on every system and Node', () => {
  assert.deepEqual(orderDifferences(), [], 'node test/bench/orders-find.mjs --check');
});

await test('the set of typos: the reader takes the schema of a case, draws the tuning half by language when the set brings none, and refuses what is missing', () => {
  const dir = join(work, 'typos');
  mkdirSync(dir, { recursive: true });
  const cases = [
    { id: 't1', langue: 'en', demande: 'alergies', dossier: 'mountain-hut', attendu: { destinations: ['kitchen#record-every-dietary-allergy-before-service'] } },
    { id: 't2', langue: 'en', demande: 'bookng', dossier: 'mountain-hut', attendu: { destinations: ['reception/group-booking'] } },
    { id: 't3', langue: 'fr', demande: 'salair', attendu: { destinations: ['groupe:rh-paie/x'] } },
  ];
  writeFileSync(join(dir, 'cas.jsonl'), cases.map((c) => JSON.stringify(c)).join('\n') + '\n');
  assert.deepEqual(benches.readTypoSet(dir).map((c) => [c.id, c.folder, c.half, c.right[0]]), [
    ['t1', 'mountain-hut', 'tuning', 'kitchen#record-every-dietary-allergy-before-service'],
    ['t2', 'mountain-hut', 'judging', 'reception/group-booking'],
    ['t3', 'routage-echelle', 'tuning', 'groupe/rh-paie/x'],
  ]);
  writeFileSync(join(dir, 'cas.jsonl'), '{"id": "t9", "langue": "en", "demande": "x", "dossier": "attic", "attendu": {"destinations": ["a"]}}\n');
  assert.throws(() => benches.readTypoSet(dir), (/** @type {any} */ e) => e.message.includes(join(dir, 'cas.jsonl')) && e.message.includes('attic'));
  assert.throws(() => benches.readTypoSet(join(work, 'no-typos')), (/** @type {any} */ e) => e.message.includes('measure-variants.mjs --typos'));
});

await test('the log of held-out runs holds only runs of the finders of the register, each under the digest of its constants', () => {
  const log = readFileSync(join(REPO_ROOT, 'data', 'readings.tsv'), 'utf8');
  const register = finderRegister().finders;
  assert.deepEqual(benches.heldOutLogProblems(log, register), [], 'data/readings.tsv');
  // A run copied under a name whose constants have changed is no run of that finder.
  const copied = `${log}case:bench/replay-find\tsha256:0eaa25b73deecc8d3c104e051a128a7bd82c9a55cf94a01eb0fab7cf2cb126ca\tset=held-out finder=bm25f-3gram-1 code=-\tpass\tno cell below the comparator\t-\t2026-12-05\t29\t-\n`;
  assert.equal(benches.heldOutLogProblems(copied, register).length, 1);
});

await test('the list of things of a state cannot be reordered or changed by a caller, since every later answer reads it', () => {
  const things = thingsOf(stateOf(HUT));
  assert.throws(() => /** @type {any[]} */ (things).sort(), TypeError);
  assert.throws(() => /** @type {any[]} */ (things).push(things[0]), TypeError);
  // deepFreeze handles large arrays and Maps without overflowing the call stack and locks Map/Set mutators.
  const bigArr = deepFreeze(Array.from({ length: 150000 }, (_, i) => i));
  assert.equal(Object.isFrozen(bigArr), true);
  const bigMap = deepFreeze(new Map(Array.from({ length: 80000 }, (_, i) => [i, i])));
  assert.equal(Object.isFrozen(bigMap), true);
  assert.throws(() => bigMap.set(0, 1), TypeError);
  assert.throws(() => bigMap.delete(0), TypeError);
  const frozenSet = deepFreeze(new Set(['a']));
  assert.throws(() => frozenSet.add('b'), TypeError);
  assert.equal(deepFreeze(bigMap), bigMap);
  assert.equal(deepFreeze(frozenSet), frozenSet);
  assert.doesNotThrow(() => deepFreeze({ nested: bigMap, set: frozenSet }));
});

await test('the register names, for each finder, the digest of its code: its module and the modules of the things and words it reads', () => {
  for (const f of finderRegister().finders) {
    const files = finders.finderCodeFiles(f.name);
    const h = createHash('sha256');
    for (const file of files) h.update(`${file}\0${createHash('sha256').update(readFileSync(join(REPO_ROOT, file))).digest('hex')}\n`);
    assert.equal(f.code, `sha256:${h.digest('hex')}`, `data/finders.tsv, ${f.name}: the code changed, which may move its order; register it again under the digest of its code (node test/bench/orders-find.mjs --check says whether an order moved)`);
  }
});

await test('the answers of one server do not depend on the calls it answered before, where a path is out by a first meeting', async () => {
  // The folder is agreed under one user record and edited; another record serves it: the edited path is out (I.3.4, case 4).
  const dir = join(work, 'met-elsewhere');
  cpSync(HUT, dir, { recursive: true });
  const first = join(work, 'record-first');
  const second = join(work, 'record-second');
  mkdirSync(first, { recursive: true });
  mkdirSync(second, { recursive: true });
  const run = (/** @type {string[]} */ args) => JSON.parse(runNode(CLI, ['--json', '-C', dir, ...args], { timeoutMs: 120000, env: { BASE_CONFIG: '', XDG_CONFIG_HOME: first, APPDATA: first } }).stdout);
  assert.equal(run(['keep', run(['change']).result.witness]).exit, 0);
  writeFileSync(join(dir, 'reception', 'AGENTS.md'), `${readFileSync(join(dir, 'reception', 'AGENTS.md'), 'utf8')}\nEdited on the other machine.\n`);
  const saved = [process.env.XDG_CONFIG_HOME, process.env.APPDATA];
  process.env.XDG_CONFIG_HOME = second;
  process.env.APPDATA = second;
  process.env.APPDATA = second;
  try {
    const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: dir, rootDir: dir });
    const core = createMcpCore({ rootDir: dir, config, catalog });
    let id = 0;
    const call = async (/** @type {string} */ name, /** @type {any} */ args) => JSON.stringify((/** @type {any} */ (await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })))).response.result);
    const asks = /** @type {[string, any][]} */ ([['facts', { state: 'in-force' }], ['check', { state: 'in-force' }], ['at', { address: 'reception', state: 'in-force' }], ['find', { words: ['booking'] }]]);
    const before = [];
    for (const [name, args] of asks) before.push(await call(name, args));
    await call('find', { words: ['booking'] });
    await call('at', { address: 'reception' });
    for (const [i, [name, args]] of asks.entries()) assert.equal(await call(name, args), before[i], `${name}: another answer after a find and an at of the same process`);
  } finally {
    [process.env.XDG_CONFIG_HOME, process.env.APPDATA] = saved;
  }
});

finish();
