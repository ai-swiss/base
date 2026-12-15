// The folders the journeys open, built by script in a temporary directory for each run, never committed as they are.
// Each builder ends by checking the folder against what it is for (state and finding codes), so a change of the
// examples or of the program that breaks a fixture fails here, by name, before any journey.
//
//   F0 undeclared  a folder named Hut with ordinary documents and no AGENTS.md (Page 0: the state none, E232)
//   F1 hut         examples/mountain-hut under git: a first commit, a committed change, an uncommitted change.
//                  It is built once; every fixture below that starts from F1 starts from a copy of it, history
//                  included
//   F1de           the configuration of a table of messages for German (a few labels, the rest in English)
//   F1allow        an allowance file outside every root, with the line `base allow` writes for the tool calc-stay
//                  of F1, as the person who starts the server writes it (`serve --run --allowances <file>`)
//   F2 dupont      examples/dupont-quotes (tool with Effect: mail.send) plus a tool of the mode (attest)
//   F3 broken      F1 plus a dead link (E302), a partial state. Each other repair has a folder of its own: F3pin,
//                  a mounted package changed (E321), partial, and F3pages, an index page edited by hand, a valid
//                  state with the remark `page behind` of `check` (argument `differs`)
//   F4 rich        F1 plus a record gone stale, open feedback items, an overdue date, a package behind its
//                  origin, and a configuration with a view, extensions and the finder of Annex D
//   F3tool         F1 plus a tool whose script is not a file of its skill folder (E341), an error no repair computes,
//                  a partial state
//   F5 title32     F1 whose title has 32 characters
//   F1locked       F1 whose store of the agreed state (the folder `base` of its git directory) no one may write in:
//                  every read answers, and every keep is refused before any file is written (R05 `read-only`)
//   F6 bare        a folder just started: AGENTS.md and nothing else, no way of working
//   R  runs        a run store: two comparable runs on two revisions of F1 with one finder, and a run with no case;
//                  their identifiers are in `Rruns`, in the order of their instants
//   RP played      a run store with one run of F1 whose examples were played, by a module that plays no model
//   R0 no runs     an empty run store

import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { openRepository, firstCommits } from '../../src/core/gitbind.mjs';
import { recordMet } from '../../src/core/met.mjs';
import { resolveRealpath } from '../../src/core/paths.mjs';
import { REPO_ROOT, agreeFolder, allowTool, endProcess, git, runBase, runNode, standInGit, startHttpServer } from '../lib/harness.mjs';

const EXAMPLES = join(REPO_ROOT, 'examples');
/** Why a run on Windows does not ask F4 whether it is behind: the stand-in git is a POSIX shell script. */
const NO_STAND_IN = 'the stand-in git that answers `ls-remote` is a POSIX shell script, which Windows lacks';
const FIXTURE_FILES = join(REPO_ROOT, 'test', 'e2e', 'fixtures');

// The folders a builder made that no one may write in (F1locked), each listed before its mode changes, so that a run
// whose building failed after it gives it back too.
/** @type {string[]} */
const lockedFolders = [];

// Makes the folders that no one may write in writable again, the step before a run removes its work directory: the
// entries of such a folder cannot be removed, and the removal of the work directory would fail on them (ENOTEMPTY).
export function releaseFixtures() {
  for (const dir of lockedFolders.splice(0)) chmodSync(dir, 0o755);
}

/** @param {string} folder @param {string[]} args @param {Parameters<typeof runBase>[1]} [opts] @param {typeof runBase} [run] */
function baseJson(folder, args, opts = {}, run = runBase) {
  const r = run(['-C', folder, '--json', ...args], opts);
  try {
    return JSON.parse(r.stdout);
  } catch {
    const who = run === runBase ? 'base' : 'node scripts/bench.mjs';
    throw new Error(`\`${who} -C ${folder} --json ${args.join(' ')}\` printed no JSON (exit ${r.status}): ${r.stderr.trim()}`);
  }
}

// One call of the bench outside the program, which writes the Run Store (program §2.15, The bench).
/** @param {string[]} args @param {Parameters<typeof runNode>[2]} [opts] */
const runBench = (args, opts = {}) => runNode(join(REPO_ROOT, 'scripts', 'bench.mjs'), args, opts);
/** @param {string} folder @param {string[]} args @param {Parameters<typeof runNode>[2]} [opts] */
const benchJson = (folder, args, opts = {}) => baseJson(folder, args, opts, runBench);

// Prints a change, then keeps it with the witness of that print. An empty change agrees the folder as it stands, with
// its index pages written again from it (`change` with no argument), as the empty change of 1.x wrote them; `--pages`
// alone computes the pages of the agreed state, which a file edited by hand and not yet agreed leaves behind.
function apply(folder, edits, globals = []) {
  const change = edits.map((e) => JSON.stringify(e) + '\n').join('');
  const members = change ? ['--edits', '-'] : [];
  const preview = baseJson(folder, [...globals, 'change', ...members], { input: change });
  assert.ok(preview.exit === 0 && preview.result && !preview.result.refused, `fixture ${folder}: print of ${change.trim() || 'the pages'} refused: ${JSON.stringify(preview.refusal || preview.result?.refused || preview.findings)}`);
  // A print with no witness changes nothing: the folder already holds it.
  if (!preview.result.witness) return;
  const written = baseJson(folder, [...globals, 'keep', preview.result.witness, ...members], { input: change });
  assert.equal(written.exit, 0, `fixture ${folder}: write refused: ${JSON.stringify(written.refusal)}`);
}

// Rewrites a file by `fn`, and fails when `fn` changed nothing: a text the fixture means to replace that is no longer
// in the example would leave the fixture as it was, and the journeys would test another folder than they say.
/** @param {string} file @param {(text: string) => string} fn */
function edit(file, fn) {
  const before = readFileSync(file, 'utf8');
  const after = fn(before);
  if (after === before) throw new Error(`fixture: the edit of ${file} changed nothing; the text it replaces is no longer in the example. Correct the builder in test/e2e/fixtures.mjs.`);
  writeFileSync(file, after);
}

// The state word of `check` (`valid`, `partial` or `none`), its finding codes and its remarks, held against what the
// fixture is for. A remark is [kind, address, argument], as the rows of `remarks` begin.
function expectCheck(name, folder, { state, codes = [], remarks = [], globals = [] }) {
  const r = baseJson(folder, [...globals, 'check']);
  // The envelope holds the findings of M; the result of check adds its own (the pins).
  const found = [...new Set([...(r.findings || []), ...(r.result?.findings || [])].map((f) => f.code))].sort();
  const said = r.state[0] === 'valid' && (r.result?.errors ?? 0) > 0 ? 'valid with errors' : r.state[0];
  assert.equal(said, state, `fixture ${name}: check says ${JSON.stringify(r.state)}, the fixture is built ${state} (${found.join(', ') || 'no finding'})`);
  for (const code of codes) assert.ok(found.includes(code), `fixture ${name}: check finds ${found.join(', ') || 'nothing'}, the fixture is built with ${code}`);
  expectRemarks(name, r, remarks);
}

// The remarks a fixture is built with, each among the remarks of its `check`.
function expectRemarks(name, r, remarks) {
  const told = (r.result?.remarks || []).map((m) => JSON.stringify([m.kind, m.address, m.argument]));
  for (const remark of remarks) assert.ok(told.includes(JSON.stringify(remark)), `fixture ${name}: check tells ${told.join(', ') || 'no remark'}, the fixture is built with the remark ${JSON.stringify(remark)}`);
}

// Commits what is not yet committed. A keep under git commits by itself (CONCEPTION 4.2), so a folder a keep left
// as it agreed it has nothing to commit, and none is made.
function commitAll(folder, message) {
  git(folder, 'add', '-A');
  if (git(folder, 'status', '--porcelain').trim() !== '') git(folder, 'commit', '-q', '-m', message);
}

// The state a journey opens is the agreed state: lookups answer on the state in force (CONCEPTION 4.1.3), and under
// git a commit made outside the program agrees as keep does. A fixture whose binding files were edited by hand or by
// the CP6 apply commits them, so that Studio shows the folder the fixture means (MIGRATION 4.3, lot V5b).
/** @param {string} folder @param {string} name */
function agreeByCommit(folder, name) {
  commitAll(folder, `fixture ${name}`);
}

// examples/packs/incident-hygiene published from a git repository: v1.0.0, and v1.1.0 when `behind` is asked. The
// holder of F4 names it by an `https://` address, the only form `check --behind` asks, which the stand-in git of
// buildFixtures answers.
function packRepository(work) {
  const repo = join(work, 'pack-origin');
  cpSync(join(EXAMPLES, 'packs', 'incident-hygiene'), repo, { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  commitAll(repo, 'incident hygiene');
  git(repo, 'tag', 'v1.0.0');
  return {
    dir: repo,
    url: pathToFileURL(repo).href,
    https: 'https://forge.invalid/incident-hygiene.git',
    publishNext() {
      edit(join(repo, 'severity.md'), (t) => t + '\nReviewed for the next release.\n');
      commitAll(repo, 'next');
      git(repo, 'tag', 'v1.1.0');
    },
  };
}

function buildF0(dir) {
  mkdirSync(dir, { recursive: true });
  const docs = [
    ['prices.md', '# Prices\n\nHalf-board for an adult costs 78 CHF a night.\n'],
    ['bookings.md', '# Bookings\n\nGroups of eight or more book by email.\n'],
    ['kitchen.md', '# Kitchen\n\nDinner is served at half past six.\n'],
    ['allergies.md', '# Allergies\n\nEvery allergy is noted on the evening sheet.\n'],
    ['opening.md', '# Opening\n\nThe hut opens in June and closes in September.\n'],
    ['access.md', '# Access\n\nThe path from the valley takes three hours.\n'],
    ['water.md', '# Water\n\nThe filter is checked before each season.\n'],
    ['energy.md', '# Energy\n\nThe solar batteries are checked each spring.\n'],
    ['staff.md', '# Staff\n\nFour people work at the hut in high season.\n'],
    ['deposit.md', '# Deposit\n\nGroups pay a deposit of thirty percent.\n'],
    ['cancellation.md', '# Cancellation\n\nA booking can be cancelled up to 48 hours before.\n'],
    ['contacts.md', '# Contacts\n\nThe warden answers the phone from 8 to 18.\n'],
  ];
  for (const [name, text] of docs) writeFileSync(join(dir, name), text);
  expectCheck('F0', dir, { state: 'none', codes: ['E232'] });
}

function buildF1(dir) {
  cpSync(join(EXAMPLES, 'mountain-hut'), dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  commitAll(dir, 'mountain hut');
  apply(dir, [['write', 'file', 'season.md', '# Season\n\nThe hut opens on 15 June.\n']]);
  commitAll(dir, 'season');
  // The second season is on the disk and not agreed: the last revision differs from the disk by it.
  writeFileSync(join(dir, 'season.md'), '# Season\n\nThe hut opens on 20 June.\n');
  expectCheck('F1', dir, { state: 'valid' });
  metHere(dir);
}

// The line of the user record for a folder under git (CONCEPTION 4.2): the person of the journeys has met F1 and each
// copy of it, so no screen prints a first meeting (MIGRATION 4.3, lot V5a, E5-04).
/** @param {string} dir */
function metHere(dir) {
  const repo = openRepository(resolveRealpath(dir));
  if (repo.unreadable) throw new Error(`F1 at ${dir}: ${repo.unreadable}`);
  recordMet(resolveRealpath(dir), { binding: 'git', first: firstCommits(repo), shallow: repo.shallow });
}

// A copy of F1 as its builder left it, its git history included, met as F1 is.
/** @param {string} hut @param {string} dir */
function copyF1(hut, dir) {
  cpSync(hut, dir, { recursive: true });
  metHere(dir);
}

function buildF2(dir) {
  cpSync(join(EXAMPLES, 'dupont-quotes'), dir, { recursive: true });
  edit(join(dir, 'dispatch', 'SKILL.md'), (t) => t + [
    '',
    '## Tool: sign-quote',
    'Script: send-quote.mjs',
    'Effect: quote.sign (attest): the person signs the quote with their own key',
    'Input: recipient, text',
    'Input: quote_id, text',
    '',
  ].join('\n'));
  apply(dir, []);
  expectCheck('F2', dir, { state: 'valid' });
  // Its code is agreed, so that a refusal of the Try screen is the one of the allowance, never of agreed code.
  agreeFolder(dir);
}

function buildF3(dir, hut) {
  copyF1(hut, dir);
  edit(join(dir, 'reception', 'AGENTS.md'), (t) => t.replace(
    '4. Cite [Deposit](../policy.md#deposit)',
    '4. Compare with [Last season](../old-prices.md#rates).\n5. Cite [Deposit](../policy.md#deposit)',
  ));
  agreeByCommit(dir, 'F3');
  expectCheck('F3', dir, { state: 'partial', codes: ['E302'] });
}

function buildF3pin(dir, hut, pack) {
  copyF1(hut, dir);
  apply(dir, [['fetch', 'incidents', pack.url, 'v1.0.0']]);
  edit(join(dir, 'incidents', 'severity.md'), (t) => t + '\nChanged inside the mounted package.\n');
  agreeByCommit(dir, 'F3pin');
  expectCheck('F3pin', dir, { state: 'partial', codes: ['E321'] });
}

function buildF3tool(dir, hut) {
  copyF1(hut, dir);
  edit(join(dir, 'reception', 'pricing-tools', 'SKILL.md'), (t) => t + '\n## Tool: missing-script\nScript: nowhere.mjs\nInput: n, whole number\n');
  agreeByCommit(dir, 'F3tool');
  expectCheck('F3tool', dir, { state: 'partial', codes: ['E341'] });
}

function buildF6(dir) {
  mkdirSync(dir, { recursive: true });
  apply(dir, [['start', 'Bare hut']]);
  expectCheck('F6', dir, { state: 'valid' });
}

function buildF3pages(dir, hut) {
  copyF1(hut, dir);
  edit(join(dir, 'INDEX.md'), (t) => t + '\nA line written by hand.\n');
  expectCheck('F3pages', dir, { state: 'valid', remarks: [['page behind', 'INDEX.md', 'differs']] });
}

/**
 * @param {string} dir @param {string} hut @param {ReturnType<typeof packRepository>} pack @param {string} configFile
 * @param {Record<string, string> | null} env the environment with the stand-in git, or null where none runs
 */
function buildF4(dir, hut, pack, configFile, env) {
  copyF1(hut, dir);
  apply(dir, [['fetch', 'incidents', pack.url, 'v1.0.0']]);
  pack.publishNext();
  // The publisher's address as a holder writes it for a forge: `check --behind` asks an `https://` origin only.
  edit(join(dir, 'packages.md'), (t) => t.replace(pack.url, pack.https));
  apply(dir, [
    ['write', 'file', 'records.md', `# Records\n\n## Opening check\nRecord: check-seasonal-maintenance-items sha256:${'0'.repeat(64)}\n\nSigned by the warden.\n`],
    ['record', 'records.md#opening-check'],
    ['write', 'part', 'feedback', '# Feedback\n\nWhat guests and staff report.\n'],
    ['write', 'file', 'feedback/fb-20270510-a1b2-late-dinner.md', '---\nid: fb-20270510-a1b2\nreported: 2027-05-10\nreporter: Lea\nseverity: low\nstatus: open\n---\n# Dinner served late\n\nA group waited until seven for [Group booking](../reception/AGENTS.md#group-booking).\n'],
    ['write', 'file', 'feedback/fb-20270512-c3d4-deposit-unclear.md', '---\nid: fb-20270512-c3d4\nreported: 2027-05-12\nreporter: Noa\nseverity: medium\nstatus: open\n---\n# Deposit unclear\n\nA school did not understand the [Deposit](../policy.md#deposit).\n'],
    ['set', 'reception/group-booking', 'Due', '2027-05-01'],
  ]);
  // The rule the record was signed under changes, which leaves the record behind (N401).
  edit(join(dir, 'AGENTS.md'), (t) => t.replace('Log it on the evening sheet', 'Log it on the evening sheet and on the kitchen board'));
  apply(dir, []);
  const node = process.execPath;
  writeFileSync(configFile, JSON.stringify({
    modules: { finding: [node, join(REPO_ROOT, 'contrib', 'find-bm25f.mjs')] },
    // The host of the origin of the package: `check --behind` asks no other.
    behind_hosts: ['forge.invalid'],
    studio_views: [{
      id: 'rules-and-ways',
      label: 'Rules and ways',
      where: { kind: ['rule', 'way of working'] },
      columns: ['address', 'kind', 'part', 'due'],
      group_by: ['part'],
    }],
    studio_extensions: [
      { id: 'probe-tab', label: 'Probe', slot: 'top-tab', file: join(FIXTURE_FILES, 'ext-probe.html') },
      { id: 'probe-drawer', label: 'Probe drawer', slot: 'thing-drawer', file: join(FIXTURE_FILES, 'ext-probe.html') },
      { id: 'probe-panel', label: 'Probe panel', slot: 'simulate-panel', file: join(FIXTURE_FILES, 'ext-probe.html') },
    ],
  }, null, 2) + '\n');
  agreeByCommit(dir, 'F4');
  expectCheck('F4', dir, { state: 'valid', codes: ['N401'], globals: ['--config', configFile] });
  if (env === null) {
    console.log(`      fixture F4: not asked whether it is behind: ${NO_STAND_IN}`);
    return;
  }
  const behind = baseJson(dir, ['--config', configFile, 'check', '--packages', '--behind'], { env });
  const pkg0 = behind.result?.packages?.[0];
  const behindVal = pkg0?.behind;
  assert.equal(behindVal, 'yes', `fixture F4: the package incidents is not behind its origin: ${JSON.stringify(behind.result)}`);
}

function buildF5(dir, hut) {
  copyF1(hut, dir);
  const title = 'Cabane du Grand Lue, Haut Valais';
  const expectedLen = Number(readFileSync(join(REPO_ROOT, 'test', 'e2e', 'journeys', 'title32.mjs'), 'utf8').match(/A title of (\d+) characters/)?.[1]);
  assert.equal(title.length, expectedLen);
  edit(join(dir, 'AGENTS.md'), (t) => t.replace(/^# .*$/m, `# ${title}`));
  const head = readFileSync(join(dir, 'AGENTS.md'), 'utf8').split('\n').find((line) => line.startsWith('# '));
  assert.equal(head, `# ${title}`, `fixture F5: the title of AGENTS.md is ${JSON.stringify(head)}`);
  apply(dir, []);
  agreeByCommit(dir, 'F5');
  expectCheck('F5', dir, { state: 'valid' });
}

// A keep takes its lock and probes the volume in the store of the agreed state before it writes any file; that store
// made a folder no one may write in refuses every keep there, and nothing else. The builder keeps one change on the
// command line to prove it: refused with R05 read-only before any write, and the folder as it was.
/** @param {string} dir @param {string} hut */
function buildF1locked(dir, hut) {
  copyF1(hut, dir);
  const side = openRepository(resolveRealpath(dir)).side;
  if (!existsSync(side)) mkdirSync(side);
  lockedFolders.push(side);
  chmodSync(side, 0o555);
  const change = JSON.stringify(['write', 'file', 'locked.md', '# Locked\n\nNothing is written here.\n']) + '\n';
  const printed = baseJson(dir, ['change', '--edits', '-'], { input: change });
  assert.equal(printed.exit, 0, `fixture F1locked: the print of a change was refused: ${JSON.stringify(printed.refusal)}`);
  const kept = baseJson(dir, ['keep', printed.result.witness, '--edits', '-'], { input: change });
  const kRef = [kept.refusal?.code, kept.refusal?.cause];
  assert.deepEqual(kRef, ['R05', 'read-only'], `fixture F1locked: a keep in a store no one may write in answers ${JSON.stringify(kept.refusal || kept.result)}`);
  assert.equal(existsSync(join(dir, 'locked.md')), false, 'fixture F1locked: the refused keep wrote locked.md');
  expectCheck('F1locked', dir, { state: 'valid' });
}

// Two runs of the examples of F1 with the finder of Annex D, on two revisions, and one run of a folder with no
// example. Their times are set to fixed instants, and their identifiers follow, so that the Runs screen draws the
// same dates on every machine. Returns the folder of the runs and their identifiers, in the order of the instants.
function buildRuns(runsDir, work, configFile, source) {
  const hut = join(work, 'runs-hut');
  copyF1(source, hut);
  const finder = ['--config', configFile];
  benchJson(hut, [...finder, '--out', runsDir]);
  commitAll(hut, 'second revision');
  benchJson(hut, [...finder, '--out', runsDir]);
  const bare = join(work, 'runs-bare');
  mkdirSync(bare);
  apply(bare, [['start', 'Empty hut']]);
  benchJson(bare, ['--out', runsDir]);

  const lines = readFileSync(join(runsDir, 'index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, 3, `fixture R: ${lines.length} runs written, 3 expected`);
  const instants = ['2027-05-18T08:00:00.000Z', '2027-05-19T08:00:00.000Z', '2027-05-19T09:30:00.000Z'];
  const renamed = lines.map((row, i) => {
    const id = `${instants[i].replace(/[-:]/g, '').slice(0, 15)}Z_FIXTURE${i}`;
    const dir = join(runsDir, 'runs', row.run_id);
    const run = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8'));
    run.run_id = id;
    run.started_at = instants[i];
    writeFileSync(join(dir, 'run.json'), JSON.stringify(run) + '\n');
    renameSync(dir, join(runsDir, 'runs', id));
    return { ...row, run_id: id, started_at: instants[i] };
  });
  writeFileSync(join(runsDir, 'index.jsonl'), renamed.map((r) => JSON.stringify(r) + '\n').join(''));
  assert.deepEqual(readdirSync(join(runsDir, 'runs')).sort(), renamed.map((r) => r.run_id).sort());
  return { folder: hut, runs: renamed.map((r) => r.run_id) };
}

// One run of the examples of F1 played by the module of test/e2e/fixtures/conversation-scripted.mjs, with the finder
// of Annex D, at a fixed instant. A play gives the run a module, a rate and cases, each with its trace.
function buildPlayedRuns(runsDir, work, source) {
  const hut = join(work, 'runs-played-hut');
  copyF1(source, hut);
  const config = join(work, 'played.config.json');
  writeFileSync(config, JSON.stringify({
    modules: {
      finding: [process.execPath, join(REPO_ROOT, 'contrib', 'find-bm25f.mjs')],
      conversation: [process.execPath, join(FIXTURE_FILES, 'conversation-scripted.mjs')],
    },
  }) + '\n');
  const played = benchJson(hut, ['--config', config, '--play', '--out', runsDir]);
  assert.equal(played.exit, 0, `fixture RP: the bench --play refused: ${JSON.stringify(played.refusal)}`);
  const [row] = readFileSync(join(runsDir, 'index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(row.module_id && row.pass_at_1_bps > 0, `fixture RP: the run has no module or no rate: ${JSON.stringify(row)}`);
  const instant = '2027-05-19T10:00:00.000Z';
  const id = '20270519T100000Z_PLAYED01';
  const dir = join(runsDir, 'runs', row.run_id);
  const run = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8'));
  assert.ok(Array.isArray(run.items) && run.items.length > 0, 'fixture RP: the run holds no played case');
  run.run_id = id;
  run.started_at = instant;
  writeFileSync(join(dir, 'run.json'), JSON.stringify(run) + '\n');
  renameSync(dir, join(runsDir, 'runs', id));
  writeFileSync(join(runsDir, 'index.jsonl'), JSON.stringify({ ...row, run_id: id, started_at: instant }) + '\n');
  return { folder: hut, run: id };
}

// The tool of F1 that Try runs, with no Effect: line: the server runs it only where its allowance file names it.
const CALC_STAY = 'reception/pricing-tools#tool-calc-stay';

// The configuration of F1de: a table of messages for German overrides plus a complete extra configured language (`es`).
/** @param {string} dir */
function buildGermanConfig(dir) {
  mkdirSync(dir);
  const tableDe = join(dir, 'messages-de.tsv');
  writeFileSync(tableDe, 'S.chrome.tab.folder\tOrdner\nS.chrome.tab.try\tAusprobieren\n');
  const enStudio = readFileSync(join(REPO_ROOT, 'data', 'messages-studio.en.tsv'), 'utf8');
  const esLines = enStudio.split('\n').map((line) => (line.startsWith('S.chrome.tab.folder\t') ? 'S.chrome.tab.folder\tCarpeta' : line));
  const tableEs = join(dir, 'messages-es.tsv');
  writeFileSync(tableEs, esLines.join('\n'));
  const config = join(dir, 'base.json');
  writeFileSync(config, JSON.stringify({ messages: { de: tableDe, es: tableEs } }) + '\n');
  return config;
}

// Builds every fixture under `work` and returns their paths.
/** @param {string} work */
export async function buildFixtures(work) {
  // No fixture reaches a network: the check of F4 and every server whose configuration names a host `check --behind`
  // asks get a stand-in git first on PATH (serverEnv), which answers `ls-remote` with a newer tag and passes every
  // other call to git. A POSIX shell script: where none runs, there is no stand-in, and F4 is not asked whether it is
  // behind (NO_STAND_IN).
  const env = process.platform === 'win32' ? null : standInGit(work, 'origin').env;
  const pack = packRepository(work);
  const { startGitHttpsServer } = await import('../lib/git-https.mjs');
  const gitHttps = await startGitHttpsServer({ pack: pack.dir });
  pack.url = gitHttps.url('pack');
  // Every name differs from the others in more than case: the file system may not tell `Hut` from `hut`.
  const f = {
    F0: join(work, 'Hut'),
    F1: join(work, 'mountain-hut'),
    F2: join(work, 'dupont-quotes'),
    F3: join(work, 'broken-link'),
    F3pin: join(work, 'broken-pin'),
    F3pages: join(work, 'broken-pages'),
    F3tool: join(work, 'broken-tool'),
    F4: join(work, 'rich'),
    F5: join(work, 'title32'),
    F1locked: join(work, 'locked'),
    F6: join(work, 'bare'),
    F4config: join(work, 'rich.config.json'),
    R: join(work, 'runs'),
    RP: join(work, 'runs-played'),
    R0: join(work, 'runs-none'),
  };
  try {
    buildF0(f.F0);
    buildF1(f.F1);
    buildF2(f.F2);
    buildF3(f.F3, f.F1);
    buildF3pin(f.F3pin, f.F1, pack);
    buildF3pages(f.F3pages, f.F1);
    buildF3tool(f.F3tool, f.F1);
    buildF4(f.F4, f.F1, pack, f.F4config, env);
    buildF5(f.F5, f.F1);
    buildF1locked(f.F1locked, f.F1);
    buildF6(f.F6);
  } finally {
    await gitHttps.close();
  }
  const runs = buildRuns(f.R, work, f.F4config, f.F1);
  const played = buildPlayedRuns(f.RP, work, f.F1);
  mkdirSync(f.R0);
  return {
    ...f,
    // The environment of a server that asks an origin whether it is behind (the stand-in git), or none: serverEnv.
    originEnv: env ?? {},
    F1de: buildGermanConfig(join(work, 'german')),
    F1allow: allowTool(f.F1, CALC_STAY, join(work, 'mountain-hut.allowances.jsonl')),
    Rfolder: runs.folder,
    Rruns: runs.runs,
    RPfolder: played.folder,
    RPrun: played.run,
  };
}

// The environment a server of the run starts with: the stand-in git where the configuration it is given (`--config`
// among its global options) names a host that `check --behind` asks (`behind_hosts`), else nothing of its own. Every
// call of git through the stand-in starts a shell and then git, two programs where git alone is one; on a machine
// where starting a program is the dear part of a reading, a stand-in given to every server slowed every screen of the
// sweep several times over, and only the servers that may ask an origin need it. A server with no such host asks
// none (src/ops/check/packages.mjs), so no server reaches a network without the stand-in.
/** @param {{ originEnv: Record<string, string> }} fixtures @param {string[]} [globals] @returns {Record<string, string>} */
export function serverEnv(fixtures, globals = []) {
  const at = globals.indexOf('--config');
  if (at === -1) return {};
  const config = JSON.parse(readFileSync(globals[at + 1], 'utf8'));
  return Array.isArray(config.behind_hosts) && config.behind_hosts.length > 0 ? fixtures.originEnv : {};
}

// Calls one tool of a server started by the harness, as the page does, and returns its structured content. A server
// that does not answer within `timeoutMs`, an answer that is not 200, and an answer with no result fail with the tool
// and its arguments named.
/**
 * @param {{ origin: string, token: string }} server
 * @param {string} name
 * @param {Record<string, unknown>} args
 * @param {{ timeoutMs?: number }} [options]
 */
export async function callTool(server, name, args, { timeoutMs = 10000 } = {}) {
  const what = `the tool ${name} ${JSON.stringify(args)} at ${server.origin}/mcp`;
  let res;
  try {
    res = await fetch(`${server.origin}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${server.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new Error(`${what} gave no answer within ${timeoutMs / 1000} s: ${String(err instanceof Error ? err.message : err)}`, { cause: err });
  }
  const body = await res.text();
  if (!res.ok) throw new Error(`${what} answered ${res.status}: ${body.slice(0, 300)}`);
  let json;
  try {
    json = JSON.parse(body);
  } catch {
    throw new Error(`${what} answered with no JSON: ${body.slice(0, 300)}`);
  }
  if (json.error || !json.result?.structuredContent) throw new Error(`${what} answered with no result: ${body.slice(0, 300)}`);
  return json.result.structuredContent;
}

// The server reads the store R as the Runs screen will: the tool `runs` lists its runs and opens each.
export async function verifyRuns(f) {
  const server = await startHttpServer((port) => ['-C', f.Rfolder, 'serve', '--http', String(port), '--runs', f.R]);
  try {
    /** @param {Record<string, unknown>} args */
    const call = (args) => callTool(server, 'runs', args);
    const list = await call({});
    assert.equal(list.exit, 0, `fixture R: the tool runs refuses the store: ${JSON.stringify(list.refusal)}`);
    const ids = JSON.stringify(list.result);
    for (const id of f.Rruns) {
      assert.ok(ids.includes(id), `fixture R: the tool runs does not list run ${id}: ${ids.slice(0, 300)}`);
    }
    const one = await call({ run_id: f.Rruns[2] });
    assert.equal(one.exit, 0, `fixture R: the tool runs cannot open a run of the store: ${JSON.stringify(one.refusal)}`);
  } finally {
    await endProcess(server.proc);
  }
}
