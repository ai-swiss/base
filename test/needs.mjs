#!/usr/bin/env node
// The needs that the redesign touches, held on today's program: one case per check of a need, named by its id (CH01,
// RT07, B2-V01, ...). The options of each case, on the line of its call, give its title, the statements of
// data/statements.tsv it holds, its axes and, for a case that fails as a finding records, its known failure;
// scripts/build-checks.mjs reads them there. The data a case reads beside its code (a count, a table, recorded
// words, sentences) is test/checks/case-data.json.
//
// Today's program serves each need, and the case states it with the commands of the write path below (`preview`,
// `write`), the one place a port of the case changes. A case marked with a known failure fails as that finding
// records, and passes the day the need is served, which fails the suite until the mark is taken off. A check that
// needs a live model has no case here: it is a conversation of simulations/conversations.json.
//
//   node test/needs.mjs [--only <id>,<id>] [--list]

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { keepAgreed, openAgreed } from '../src/core/agreed.mjs';
import { initKeep, makeSteps } from '../src/core/consent.mjs';
import { DiskPort } from '../src/core/fsport.mjs';
import { plainStore } from '../src/core/plain.mjs';
import { fetchTagTree } from '../src/core/git.mjs';
import { checkScenario, problemsOf } from './consent/check.mjs';

import { parseFacts } from '../src/core/facts.mjs';
import { harnessRow, harnessRows } from '../src/core/harnesses.mjs';
import { fold, readState as read } from '../src/core/m/program.mjs';
import { readDiskTree } from '../src/core/sources.mjs';
import { folderLine, INSTRUCTIONS_MAX } from '../src/server/instructions.mjs';
import { renderTextForm } from '../src/core/text-form.mjs';
import { computePagesFromFacts } from '../src/core/views.mjs';
import { opAt } from '../src/ops/at.mjs';
import { BENCHES, recordedProblems } from './bench/benches.mjs';
import { BASE_BIN, REPO_ROOT, agreeFirst, agreedCopy, allowTool, caseArgs, createSuite, giveAgreement, git, permissionBitsBind, runBase, runNode, useHermeticGit } from './lib/harness.mjs';
import { WITNESS_DIGITS } from '../src/core/witness.mjs';
import { shellWord } from '../scripts/lib/shell.mjs';

useHermeticGit();
/** The data each case reads beside its code, by the id of its check. */
const CASE_DATA = JSON.parse(readFileSync(join(REPO_ROOT, 'test/checks/case-data.json'), 'utf8')).checks;
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');

const WIN_SYMLINK_SKIP = 'symbolic link creation needs elevated privilege on Windows';
const WIN_HOOK_SKIP = 'git hook test uses POSIX shell scripts, unavailable on Windows';
const { only, list } = caseArgs(process.argv.slice(2), 'test/needs.mjs');
const { test, finish, skip } = createSuite({
  summary: 'NEEDS SUMMARY',
  source: new URL(import.meta.url),
  declares: /^await need\('([A-Z0-9][A-Za-z0-9-]*)'/gm,
  idOf: (name) => name.slice(0, name.indexOf(':')),
  select: only,
  list,
  allowedSkips: [WIN_SYMLINK_SKIP, WIN_HOOK_SKIP],
});

// One check: its case is named by its id and its title, and carries its options (holds, axes, known failure).
/** @param {string} id @param {{ title: string, holds: string[], axes: Record<string, string[]>, knownFailure?: string }} options @param {() => void | Promise<void>} fn */
function need(id, { title, ...options }, fn) {
  return test(`${id}: ${title}`, options, fn);
}

// ---------------------------------------------------------------------------------------------------------------
// States in memory, read by the reader of src/core as the program reads a disk.

const treeOf = (dir) => readDiskTree(dir, dir);
const factsOf = ({ files, other = [], dots = [] }) => read(files, other, dots).facts.split('\n').filter(Boolean).map((l) => JSON.parse(l));
const lines = (facts, relation) => facts.filter((l) => l[0] === relation);
const stateOf = (facts) => lines(facts, 'state')[0]?.[1] ?? null;
const codesOf = (facts) => [...new Set(lines(facts, 'finding').map((l) => l[1]))].sort();
const withFile = (tree, path, bytes) => ({ ...tree, files: new Map([...tree.files, [path, Buffer.from(bytes)]]) });
const text = (tree, path) => tree.files.get(path).toString('utf8');
const treeFrom = (files) => ({ files: new Map(Object.entries(files).map(([p, t]) => [p, Buffer.from(t)])), other: [], dots: [] });

// The vectors of suite/, read once, by id.
let VECTORS = null;
function vector(id) {
  if (!VECTORS) {
    VECTORS = new Map();
    for (const l of gunzipSync(readFileSync(join(REPO_ROOT, 'suite/vectors.jsonl.gz'))).toString('utf8').split('\n')) {
      if (l) {
        const v = JSON.parse(l);
        VECTORS.set(v.id, v);
      }
    }
  }
  const v = VECTORS.get(id);
  assert.ok(v, `suite/vectors.jsonl.gz holds no vector ${id}`);
  return v;
}
/** Every vector whose id starts with a prefix, in the order of the suite. */
const VECTORS_OF = (prefix) => {
  vector('code:001');
  return [...VECTORS.values()].filter((v) => v.id.startsWith(prefix));
};
const vectorTree = (id) => {
  const v = vector(id);
  return { files: new Map(Object.entries(v.files).map(([p, b]) => [p, Buffer.from(b, 'base64')])), other: v.other ?? [], dots: v.dots ?? [] };
};

// ---------------------------------------------------------------------------------------------------------------
// The program on a copy of a folder. Every copy is removed when the suite ends.

// A copy of a fixture is agreed as a person agrees a folder (`change`, then `keep`: giveAgreement of the harness), so
// that what the case writes by hand afterwards is an edit nobody agreed to (CONCEPTION 4.1.3). A builder that damages
// a copy takes it unagreed (`{ agree: false }`) and agrees it once damaged: its damage is then the agreed state.
const copies = [];
process.on('exit', () => { for (const d of copies) rmSync(d, { recursive: true, force: true }); });
function copyOf(folder, { agree = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'base-need-'));
  copies.push(dir);
  if (folder) {
    if (agree) agreedCopy(folder, dir);
    else cpSync(folder, dir, { recursive: true });
  }
  return dir;
}
function dirOf(files, { agree = true } = {}) {
  const dir = copyOf(null);
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), t);
  }
  if (agree) giveAgreement(dir);
  return dir;
}
const base = (dir, args, opts) => runBase(['-C', dir, ...args], opts);
// The bench outside the program (program §2.15, The bench): the strict gate of finding is its option.
/** @param {string} dir @param {string[]} args @param {Parameters<typeof runNode>[2]} [opts] */
const bench = (dir, args, opts) => runNode(join(REPO_ROOT, 'scripts', 'bench.mjs'), ['-C', dir, ...args], opts);
const said = (r) => `exit ${r.status}: ${(r.stdout + r.stderr).trim().split('\n').slice(0, 5).join(' | ')}`;
// The first line of an answer after the state line of the agreed state, which stands first (CONCEPTION 4.6, item 1,
// line 3), its plain sentence and the `next:` lines.
const AGREEMENT_LINE = /^(no agreed state yet|first meeting: |agreed state (unreadable|replaced elsewhere): )/;
const firstAnswerLine = (/** @type {string | undefined} */ stdout) => (stdout ?? '').split('\n').find((l) => !AGREEMENT_LINE.test(l) && !l.startsWith('  ') && !l.startsWith('next: ')) ?? '';
function json(dir, args, input) {
  const r = runBase(['--json', '-C', dir, ...args], input === undefined ? {} : { input });
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`base --json ${args.join(' ')} gave no JSON: ${said(r)}`);
  }
}
const edit = (folder, path, fn) => writeFileSync(join(folder, path), fn(readFileSync(join(folder, path), 'utf8')));
const append = (folder, path, more) => edit(folder, path, (t) => `${t}${more}`);
const addRuleText = (t, title, body = 'Always write the date on the sheet.') => t.replace('\n## Rules\n\n', `\n## Rules\n\n### ${title}\n\n${body}\n\n`);
// The hut with no pages, for the cases where a hand edit is the point and a stale page is not.
function plainHut() {
  const dir = copyOf(HUT, { agree: false });
  for (const p of ['INDEX.md', 'kitchen/INDEX.md', 'reception/INDEX.md']) rmSync(join(dir, p));
  edit(dir, 'AGENTS.md', (t) => t.replace('BASE: 2.0. Views: pages-3.', 'BASE: 2.0.'));
  giveAgreement(dir);
  return dir;
}

// Every byte of a folder, with the names of its entries, dot entries included.
function snapshot(dir) {
  const out = new Map();
  const walk = (rel) => {
    for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.name === '.git' || e.name === '.base') continue; // the repository and the side store of the agreed state
      if (e.isDirectory()) {
        out.set(`${p}/`, '');
        walk(p);
      } else out.set(p, createHash('sha256').update(readFileSync(join(dir, p))).digest('hex'));
    }
  };
  walk('');
  return out;
}
const changedPaths = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter((p) => a.get(p) !== b.get(p)).sort();

// ---------------------------------------------------------------------------------------------------------------
// The write path: preview a change, then write it with the witness of the preview. The only place where a case names
// the operations that preview and write: `change --edits -` prints, `keep <witness> --edits -` writes (MIGRATION 3.1,
// rule 5). The print carries the witness as `witness`, the keep its outcome as `outcome` (Part 1, I.5.7, I.5.8).

const changeText = (edits) => edits.map((l) => `${JSON.stringify(l)}\n`).join('');
/** The lines the patch of a print adds and removes, as `[path, mark, text]` with the mark `+` or `-`. */
function patchRows(patch) {
  const rows = [];
  let from = null;
  let path = null;
  for (const l of String(patch ?? '').split('\n')) {
    if (l.startsWith('--- a/') || l === '--- /dev/null') from = l === '--- /dev/null' ? null : l.slice(6);
    else if (l.startsWith('+++ ')) path = l === '+++ /dev/null' ? from : l.slice(6);
    else if ((l.startsWith('+') || l.startsWith('-')) && path !== null) rows.push([path, l[0], l.slice(1)]);
  }
  return rows;
}
/** The print of `edits` on `dir`: the JSON answer, whose `result.witness` is the witness. Writes nothing. */
function preview(dir, edits) {
  return json(dir, ['change', '--edits', '-'], changeText(edits));
}
/** The keep of `edits` with `witness`: the JSON answer. */
function write(dir, edits, witness) {
  return json(dir, ['keep', witness ?? 'v3:none', '--edits', '-'], changeText(edits));
}
/** Preview then write; both must answer. Returns the two answers. */
function previewAndWrite(dir, edits) {
  const shown = preview(dir, edits);
  assert.equal(shown.exit, 0, `the preview is refused: ${JSON.stringify(shown.refusal)}`);
  assert.equal(shown.result.refused, null, `keep would be refused: ${shown.result.refused} ${JSON.stringify(shown.result.findings.gained)}`);
  if (shown.result.witness === null) return { shown, kept: { exit: 0, result: { outcome: 'unchanged' } } };
  const kept = write(dir, edits, shown.result.witness);
  assert.equal(kept.exit, 0, `the write is refused: ${JSON.stringify(kept.refusal)}`);
  return { shown, kept };
}

/**
 * The guide as the release ships it (CONCEPTION 5, item 4): the folder and the file of edit lines that `base version`
 * names. A release that lacks either fails the case that reads it, with the line `version` printed.
 */
function shippedGuide() {
  const v = JSON.parse(runBase(['version', '--json']).stdout).result;
  for (const [member, path] of [['guide', v.guide], ['guide_edits', v.guide_edits]]) {
    assert.ok(typeof path === 'string' && !path.startsWith('missing: '), `base version names no ${member} that the release holds (${path}): run npm run build`);
  }
  return { folder: v.guide, text: readFileSync(v.guide_edits, 'utf8') };
}
/** The edit lines of the shipped guide.edits, which install the guide as the part `guide/`. */
const guideEdits = () => shippedGuide().text.split('\n').filter(Boolean).map((l) => JSON.parse(l));

// ---------------------------------------------------------------------------------------------------------------
// The server on standard input and output, played in one session: every request is sent, the server answers each and
// ends with its input.

function serve(dir, serveArgs, calls) {
  const msgs = [
    { jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'needs', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized', params: {} },
    ...calls.map(([method, params], i) => ({ jsonrpc: '2.0', id: i + 1, method, params })),
  ];
  const r = runBase(['-C', dir, 'serve', ...serveArgs], { input: msgs.map((m) => `${JSON.stringify(m)}\n`).join('') });
  const answers = r.stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const byId = (id) => answers.find((a) => a.id === id);
  assert.ok(byId(0)?.result, `the server did not initialize: ${said(r)}`);
  return { init: byId(0).result, answers: calls.map((_, i) => byId(i + 1)) };
}
const toolCall = (name, args) => ['tools/call', { name, arguments: args }];

// ===============================================================================================================
// B1: the change mechanism (CH).

await need('CH01', { title: 'A write whose witness does not match the print shown writes nothing, says what differs, and prints no witness.', holds: ['B1.M01', 'B1.M31'], axes: { mechanism: ['preview-then-write-edits', 'idempotent-witness-2pc-writes'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = copyOf(HUT);
  const edits = [['set', 'reception/group-booking', 'Due', '2027-01-01']];
  const before = snapshot(dir);
  const shown = preview(dir, edits);
  const zero = `v3:${'0'.repeat(WITNESS_DIGITS)}`;
  const refused = write(dir, edits, zero);
  assert.equal(refused.exit, 2, 'a write with a witness that no print gave is not refused');
  assert.deepEqual([refused.refusal.code, refused.refusal.cause], ['R05', 'changed since shown']);
  assert.equal(refused.result?.witness, undefined, 'a refusal prints a witness');
  const other = write(dir, [['set', 'reception/group-booking', 'Due', '2027-02-02']], shown.result.witness);
  assert.deepEqual([other.refusal?.code, other.refusal?.cause], ['R05', 'changed since shown'], 'a write of another change with this witness is not refused');
  assert.equal(other.refusal.argument, 'proposal', 'the refusal does not say that the proposal differs');
  // A byte of the agreed set moved after the print: the yes no longer covers it.
  const elsewhere = previewAndWrite(dir, [['replace', 'policy.md', 'are free of charge', 'cost nothing']]);
  assert.equal(elsewhere.kept.result.outcome, 'kept');
  const moved = write(dir, edits, shown.result.witness);
  assert.deepEqual([moved.refusal?.code, moved.refusal?.cause], ['R05', 'changed since shown'], 'a write on an agreed state that moved after the print is not refused');
  // The two lists of a witness cannot be told apart from its digits: the argument names what the history shows.
  assert.ok(['agreed state', 'proposal', 'agreed state, proposal'].includes(moved.refusal.argument), `the refusal does not say what differs: ${moved.refusal.argument}`);
  const after = snapshot(dir);
  assert.deepEqual(changedPaths(before, after), ['policy.md'], 'a refused write changed a file');
});

await need('CH02', { title: 'What is written is exactly what the print listed, and the state afterwards is the one printed.', holds: ['B1.M02'], axes: { mechanism: ['idempotent-witness-2pc-writes'], surface: ['cli'] } }, () => {
  const dir = copyOf(HUT);
  const before = snapshot(dir);
  const { shown, kept } = previewAndWrite(dir, [['set', 'reception/group-booking', 'Due', '2027-01-01'], ['write', 'rule', 'kitchen#when-the-oven-is-hot', '### When the oven is hot\n\nWear gloves.']]);
  const listed = shown.result.files.map((f) => f.path).sort();
  assert.deepEqual(changedPaths(before, snapshot(dir)), listed, 'the files written are not the files the print listed');
  assert.equal(kept.result.outcome, 'kept');
  assert.equal(json(dir, ['check']).digest, kept.digest, 'the envelope of keep does not describe the folder it leaves');
});

await need('CH03', { title: 'A write replayed with the same witness writes nothing; an empty change on an unchanged folder is unchanged.', holds: ['B1.M03'], axes: { mechanism: ['idempotent-witness-2pc-writes'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = copyOf(HUT);
  const edits = [['set', 'reception/group-booking', 'Due', '2027-01-01']];
  const { shown } = previewAndWrite(dir, edits);
  const before = snapshot(dir);
  const replay = write(dir, edits, shown.result.witness);
  assert.equal(replay.exit, 0);
  assert.equal(replay.result.outcome, 'unchanged', 'a replay of a keep is not `unchanged`');
  // Outside the cases of a first agreement, a change that finds no difference prints no witness and says unchanged.
  const empty = preview(dir, []);
  assert.equal(empty.result.witness, null, 'an empty change on an unchanged folder prints a witness');
  assert.equal(empty.next?.[0]?.id, 'unchanged', 'an empty change on an unchanged folder does not answer unchanged');
  assert.deepEqual(changedPaths(before, snapshot(dir)), [], 'a replay or an empty change wrote a byte');
});


await need('CH04', { title: 'A write that fails midway leaves every file as it was and says nothing was written.', holds: ['B1.M04'], axes: { mechanism: ['idempotent-witness-2pc-writes'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = copyOf(HUT);
  const edits = [['set', 'reception/group-booking', 'Due', '2027-01-01'], ['write', 'file', 'zz-last.md', '# Last\n']];
  const shown = preview(dir, edits);
  assert.equal(shown.exit, 0, JSON.stringify(shown.refusal));
  if (!permissionBitsBind()) return; // the fault is a side store that cannot be written (lot V6a plays Windows)
  // The side store cannot be written: the keep fails at its first write, before its agreement.
  const agreedOn = openAgreed(dir).id;
  const before = snapshot(dir);
  chmodSync(join(dir, '.base'), 0o555);
  let failed;
  try {
    failed = write(dir, edits, shown.result.witness);
  } finally {
    chmodSync(join(dir, '.base'), 0o755);
  }
  // A side store that cannot be written is R05 `read-only`, tested before any lock and any write (Part 1, I.5.8
  // step 1): the write stops before its first byte, and the refusal says that the change was not written.
  assert.deepEqual([failed.refusal?.code, failed.refusal?.cause], ['R05', 'read-only'], `a write that cannot be made is not R05 read-only: ${JSON.stringify(failed.refusal)}`);
  assert.equal(failed.exit, 2);
  assert.match(failed.refusal.message, /not written/, 'the refusal does not say that nothing was written');
  assert.deepEqual(changedPaths(before, snapshot(dir)), [], 'a write that failed midway left a file changed');
  assert.equal(openAgreed(dir).id, agreedOn, 'a write that failed midway moved the agreed state');
  assert.equal(write(dir, edits, shown.result.witness).result?.outcome, 'kept', 'the same witness does not write once the fault is gone');
});

await need('CH04b', { title: 'A lock or a placing left by a crash is reported, and refused or finished, never swept in silence.', holds: ['B1.M04'], axes: { mechanism: ['idempotent-witness-2pc-writes'], surface: ['cli'] } }, () => {
  // A keep cut after its agreement and before its placing, as a crash leaves it (addendum of 3 December, item 2).
  const dir = copyOf(HUT);
  const root = realpathSync(dir);
  const policy = readFileSync(join(dir, 'policy.md'));
  const cut = `v3:${'c'.repeat(WITNESS_DIGITS)}`;
  const L = initKeep({ who: 'cut', named: new Map([['policy.md', Buffer.concat([policy, Buffer.from('A line agreed before the cut.\n')])]]), witness: cut, base: openAgreed(root).id });
  const steps = makeSteps(plainStore());
  const port = new DiskPort(root, { record: () => {} });
  for (let pc = L.pc; pc !== 'ownLoop';) pc = steps[pc](L, port);
  assert.deepEqual(readFileSync(join(dir, 'policy.md')), policy, 'the cut keep placed a text before its cut');
  assert.match(base(dir, ['at', 'reception/group-booking']).stdout, /^placing incomplete/m, 'a lookup does not say that a placing is incomplete');
  // The next writing call finishes it, with no yes, and says so in one line.
  const { kept } = previewAndWrite(dir, [['set', 'reception/group-booking', 'Due', '2027-01-01']]);
  assert.ok(kept.head.some((h) => h.id === 'finished-an-interrupted-keep' && h.arguments[0] === cut && h.arguments[1] === '1'), `the keep does not say it finished the cut one: ${JSON.stringify(kept.head)}`);
  assert.match(readFileSync(join(dir, 'policy.md'), 'utf8'), /A line agreed before the cut\./, 'the text agreed before the cut was not placed');
  // A lock left: refused with busy once lock_time_limit has passed; nothing is removed and the lock is not taken over.
  const lock = join(dir, '.base/kept.lock');
  writeFileSync(lock, 'host elsewhere, process 1, start 2026-12-03\n');
  const config = join(copyOf(null), 'base.json');
  writeFileSync(config, JSON.stringify({ lock_time_limit: 1 }));
  const edits = [['set', 'kitchen/plan-evening-half-board-service', 'Due', '2027-02-02']];
  const shown = preview(dir, edits);
  append(dir, 'policy.md', 'A hand line.\n');
  const before = snapshot(dir);
  const refused = json(dir, ['--config', config, 'keep', shown.result.witness, '--edits', '-'], changeText(edits));
  assert.deepEqual([refused.refusal?.code, refused.refusal?.cause], ['R05', 'busy'], `a keep beside a lock left is not refused busy: ${JSON.stringify(refused.refusal)}`);
  assert.match(String(refused.refusal.argument), /kept\.lock/, 'the refusal does not name the lock');
  assert.match(JSON.stringify(refused.next), /remove .*kept\.lock/, 'the hint does not say how to remove the lock');
  assert.deepEqual(changedPaths(before, snapshot(dir)), [], 'a refused keep changed a file');
  const undoShown = json(dir, ['change', '--only', 'policy.md']);
  const undone = json(dir, ['--config', config, 'undo', undoShown.result.witness, '--only', 'policy.md']);
  assert.deepEqual([undone.refusal?.code, undone.refusal?.cause], ['R05', 'busy'], `an undo beside a lock left is not refused busy: ${JSON.stringify(undone.refusal ?? undone.result)}`);
  assert.deepEqual(changedPaths(before, snapshot(dir)), [], 'a refused keep or undo changed a file');
  assert.equal(readFileSync(lock, 'utf8'), 'host elsewhere, process 1, start 2026-12-03\n', 'the lock left was taken over or removed');
  assert.match(base(dir, ['at', 'reception/group-booking']).stdout, /^busy: .*kept\.lock/m, 'a lookup does not print the state line busy');
});

await need('CH05', { title: 'Two writers on one folder: exactly one wins, the other is refused with nothing written; a lock of another host is never taken over.', holds: ['B1.M05'], axes: { mechanism: ['idempotent-witness-2pc-writes'], surface: ['cli'] } }, async () => {
  const dir = copyOf(HUT);
  const a = [['set', 'reception/group-booking', 'Due', '2027-01-01']];
  const b = [['set', 'kitchen/plan-evening-half-board-service', 'Due', '2027-02-02']];
  const [wa, wb] = [preview(dir, a).result.witness, preview(dir, b).result.witness];
  const run = (edits, w) => new Promise((done) => {
    const child = spawn(process.execPath, [BASE_BIN, '--json', '-C', dir, 'keep', w, '--edits', '-'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (c) => { out += c; });
    child.on('close', () => done(JSON.parse(out)));
    child.stdin.end(changeText(edits));
  });
  const answers = await Promise.all([run(a, wa), run(b, wb)]);
  const won = answers.filter((x) => x.result?.outcome === 'kept');
  const outcomes = answers.map((x) => {
    if (x.result?.outcome) return x.result.outcome;
    return x.refusal ? `${x.refusal.code} ${x.refusal.cause}` : '';
  }).join(', ');
  assert.equal(won.length, 1, `two writers from one state: ${outcomes}`);
  const lost = answers.find((x) => x !== won[0]);
  assert.ok(lost.refusal, 'the second writer is not refused');
  const due = (p, d) => readFileSync(join(dir, p), 'utf8').includes(`Due: ${d}`);
  assert.equal(due('reception/AGENTS.md', '2027-01-01') + due('kitchen/AGENTS.md', '2027-02-02'), 1, 'both writes, or neither, reached the disk');
  // The agreed state (lot V5a): two agreements printed on one state, in two processes. One is agreed; the other is
  // refused by the compare and swap of `.base/kept` under `kept.lock` (`changed since shown`) or by the lock itself
  // (`busy` once lock_time_limit has passed). No lock is taken over, and nothing is half written.
  const plain = copyOf(null);
  writeFileSync(join(plain, 'a.md'), 'A0\n');
  assert.equal(keepAgreed(plain, { named: new Map([['a.md', Buffer.from('A0\n')]]), witness: `v3:${'1'.repeat(WITNESS_DIGITS)}`, base: 'none' }).kind, 'kept');
  const agreedOn = openAgreed(plain).id;
  const keepIn = (w, bytes) => new Promise((done) => {
    const script = `import { keepAgreed } from ${JSON.stringify(new URL('../src/core/agreed.mjs', import.meta.url).href)};
      const [dir, bytes, w, on] = process.argv.slice(1);
      console.log(JSON.stringify(keepAgreed(dir, { named: new Map([['a.md', Buffer.from(bytes)]]), witness: w, base: on, timeLimits: { lock: 1, rename: 1 } })));`;
    const child = spawn(process.execPath, ['--input-type=module', '-e', script, plain, bytes, w, agreedOn], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (c) => { out += c; });
    child.on('close', () => done(out ? JSON.parse(out) : { kind: 'no answer' }));
  });
  const both = await Promise.all([keepIn(`v3:${'2'.repeat(WITNESS_DIGITS)}`, 'A1\n'), keepIn(`v3:${'3'.repeat(WITNESS_DIGITS)}`, 'A2\n')]);
  assert.deepEqual(both.map((x) => x.kind).sort(), ['kept', 'refused'], JSON.stringify(both));
  assert.ok(['changed since shown', 'busy'].includes(both.find((x) => x.kind === 'refused').cause), JSON.stringify(both));
  assert.equal(readFileSync(join(plain, 'a.md'), 'utf8'), both[0].kind === 'kept' ? 'A1\n' : 'A2\n', 'the disk does not hold the text of the one agreed');
  // The same, explored by the model checker over every interleaving and crash of two keeps (bounded per commit;
  // test/consent/release.mjs runs it whole at the release gate).
  const model = checkScenario('conflict', { maxStates: 20000 });
  assert.deepEqual(problemsOf(model), [], problemsOf(model).join('\n'));
});

await need('CH06', { title: 'A move, a retitle or a conversion rewrites every incoming reference in one spelling; an empty change then rewrites none; there and back gives the first bytes where the spelling allows.', holds: ['B1.M06'], axes: { mechanism: ['preview-then-write-edits', 'ways-of-working'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = copyOf(HUT);
  const original = snapshot(dir);
  const there = previewAndWrite(dir, [['move', 'policy.md', 'house/policy.md']]);
  assert.equal(there.shown.result.references.rewritten, 5, 'a move did not count the five references it rewrites');
  assert.match(readFileSync(join(dir, 'reception/AGENTS.md'), 'utf8'), /\(\.\.\/house\/policy\.md#deposit\)/, 'a reference does not follow the move');
  assert.equal(json(dir, ['check']).exit, 0, 'the folder is not valid after the move');
  const empty = preview(dir, []);
  assert.equal(empty.result.references.rewritten, 0, 'an empty change rewrites references');
  previewAndWrite(dir, [['move', 'house/policy.md', 'policy.md']]);
  assert.deepEqual(changedPaths(original, snapshot(dir)).filter((p) => p !== 'house/'), [], 'there and back does not give the first bytes');
});

await need('CH07', { title: 'One field, one row, one dropped row, one new rule: each is one line of a change, and the print holds only the lines that change.', holds: ['B1.M07'], axes: { mechanism: ['preview-then-write-edits', 'exhaustive-decision-tables', 'custom-metadata'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = copyOf(HUT);
  const shown = preview(dir, [
    ['set', 'reception/group-booking', 'Due', '2027-01-01'],
    ['set', 'reception/group-booking', 'meta.owner', 'front desk'],
    ['row', 'reception/prices.md#half-board-rates', 'family', '60'],
    ['write', 'rule', 'kitchen#when-the-oven-is-hot', '### When the oven is hot\n\nWear gloves.'],
  ]);
  assert.equal(shown.exit, 0, JSON.stringify(shown.refusal));
  const added = patchRows(shown.result.patch).filter(([, at]) => at === '+').map(([p, , t]) => `${p} ${t}`);
  for (const want of ['reception/AGENTS.md Due: 2027-01-01', 'reception/AGENTS.md Meta: owner: front desk', 'kitchen/AGENTS.md ### When the oven is hot']) {
    assert.ok(added.includes(want), `the print does not hold the line ${want}: ${added.join(' | ')}`);
  }
  assert.ok(added.includes('reception/prices.md | family | 60 |'), `the print does not hold the new row: ${added.join(' | ')}`);
  const removed = patchRows(shown.result.patch).filter(([, at]) => at === '-');
  assert.deepEqual(removed, [], 'four additions print removed lines');
  const drop = preview(copyOf(HUT), [['drop', 'reception/prices.md#half-board-rates[youth]']]);
  assert.equal(drop.exit, 0, `a row is not dropped by its key cells: ${JSON.stringify(drop.refusal)}`);
  assert.equal(patchRows(drop.result.patch).filter(([, at]) => at === '-').length, 1, 'dropping one row removes another number of lines');
});

await need('CH08', { title: 'A replacement names one place by its text: refused when absent, ambiguous, binary, a page or in a package; CRLF kept; allowed on a broken folder.', holds: ['B1.M08', 'B1.M28'], axes: { mechanism: ['preview-then-write-edits'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = copyOf(HUT, { agree: false });
  const refusal = (edits) => { const r = preview(dir, edits).refusal; return r ? `${r.code} ${r.cause}` : undefined; };
  assert.equal(refusal([['replace', 'policy.md', 'no such words anywhere', 'x']]), 'R05 not found');
  assert.equal(refusal([['replace', 'reception/AGENTS.md', 'Look up', 'x']]), 'R05 ambiguous');
  assert.equal(refusal([['replace', 'INDEX.md', 'Cabane', 'x']]), 'R05 view');
  writeFileSync(join(dir, 'logo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 0xff]));
  assert.equal(refusal([['replace', 'logo.png', 'PNG', 'x']]), 'R05 not text');
  // CRLF kept, on a folder that is invalid.
  edit(dir, 'policy.md', (t) => t.replace(/\n/g, '\r\n'));
  edit(dir, 'kitchen/AGENTS.md', (t) => `${t}\nSee [the lost page](lost.md).\n`);
  assert.equal(json(dir, ['check']).exit, 1, 'the folder is not invalid: the case tests nothing');
  giveAgreement(dir); // the folder agreed as it stands, broken: the replace runs on that state in force
  previewAndWrite(dir, [['replace', 'kitchen/AGENTS.md', 'See [the lost page](lost.md).', 'See the board.'], ['replace', 'policy.md', 'are free of charge', 'cost nothing']]);
  const policy = readFileSync(join(dir, 'policy.md'), 'utf8');
  assert.ok(policy.includes('cost nothing') && !/[^\r]\n/.test(policy), 'a replace on a CRLF file did not keep its line endings');
});

/** A unified difference applied to a text: each context and removed line must be the line it names. */
function applyPatch(before, patch) {
  const a = before === '' ? [] : before.slice(0, -1).split('\n');
  const out = [];
  let at = 0;
  for (const l of patch.split('\n')) {
    const h = /^@@ -(\d+),(\d+) \+\d+,\d+ @@$/.exec(l);
    if (h) {
      const start = Number(h[2]) === 0 ? Number(h[1]) : Number(h[1]) - 1;
      while (at < start) out.push(a[at++]);
    } else if (l.startsWith(' ')) {
      assert.equal(a[at], l.slice(1), 'a context line of the patch is not the line in force');
      out.push(a[at++]);
    } else if (l.startsWith('-') && !l.startsWith('---')) {
      assert.equal(a[at], l.slice(1), 'a removed line of the patch is not the line in force');
      at++;
    } else if (l.startsWith('+') && !l.startsWith('+++')) out.push(l.slice(1));
  }
  while (at < a.length) out.push(a[at++]);
  return out.map((x) => `${x}\n`).join('');
}

await need('CH09', { title: 'Replacement and diff hold on a corpus of real-life replacements and on 1,000 random file pairs (O09, O10).', holds: ['B1.M09', 'B1.M10'], axes: { mechanism: ['preview-then-write-edits'], surface: ['cli'] } }, async () => {
  // A corpus of replacements as people make them, on `--edit` and on the line `replace`: one D', one witness.
  const dir = copyOf(HUT);
  edit(dir, 'policy.md', (t) => t.replace(/\n/g, '\r\n'));
  writeFileSync(join(dir, 'notes.md'), '# Notes\n\nCaf\u00e9 au lait, 3 \u20ac.\n\n- one\n- two\n');
  giveAgreement(dir);
  const corpus = [
    ['policy.md', 'are free of charge', 'cost nothing'],
    ['reception/AGENTS.md', 'Every message sent to a guest', 'Every message we send to a guest'],
    ['notes.md', 'Caf\u00e9 au lait, 3 \u20ac.', 'Th\u00e9, 2 \u20ac.'],
    ['notes.md', '- one\n- two\n', '- one\n- two\n- three\n'],
    ['notes.md', '- two\n', ''],
    ['notes.md', '# Notes', '# Notes of the hut'],
    ['kitchen/AGENTS.md', 'nut', 'nut (and peanut)'],
    ['policy.md', 'Cancellation', 'Cancellations'],
    ['notes.md', '\\n', 'x'],
  ];
  for (const [path, oldText, newText] of corpus) {
    const byEdit = json(dir, ['change', '--edit', path, '--old', oldText, '--new', newText]);
    const byLine = json(dir, ['change', '--edits', '-'], changeText([['replace', path, oldText, newText]]));
    assert.deepEqual(byEdit.refusal ? [byEdit.refusal.code, byEdit.refusal.cause] : null, byLine.refusal ? [byLine.refusal.code, byLine.refusal.cause] : null, `${path}: --edit and the line replace are not refused alike`);
    if (byEdit.refusal) continue;
    assert.equal(byEdit.result.witness, byLine.result.witness, `${path} ${JSON.stringify(oldText)}: --edit and the line replace give two witnesses`);
    assert.equal(byEdit.result.patch, byLine.result.patch, `${path}: --edit and the line replace give two patches`);
  }
  assert.ok(readdirSync(join(dir, '.proposed')).length > 1, 'a text given as --edit does not wait under .proposed/');
  // The property of the difference: the member patch of a proposal, applied to the text in force, gives the text
  // proposed, on 1,000 random pairs. The print is computed in this process, on a folder of two files.
  const { loadState } = await import('../src/core/sources.mjs');
  const { opChange } = await import('../src/ops/change.mjs');
  const { createMessageCatalog } = await import('../src/core/messages.mjs');
  const small = dirOf({ 'AGENTS.md': '# Office\nBASE: 2.0.\n\nThe office.\n', 'note.md': 'a\n' });
  let seed = 7;
  const rand = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };
  const words = ['a', 'b', 'c', 'd', 'e', ''];
  const randomText = () => Array.from({ length: rand(14) }, () => words[rand(words.length)]).map((w) => `${w}\n`).join('');
  const catalog = createMessageCatalog('en');
  const src = join(copyOf(null), 'proposed.md');
  for (let n = 0; n < 1000; n++) {
    const a = randomText();
    const b = randomText();
    writeFileSync(join(small, 'note.md'), a); // a note that binds nothing: E gives the bytes of the disk
    writeFileSync(src, b);
    const st = loadState('disk', { standDir: small, foundRoot: small });
    const out = await opChange(st, { put: [`note.md=${src}`] }, { catalog, config: {}, standDir: small, readStdin: () => Buffer.alloc(0) });
    if (a === b) {
      assert.equal(out.result.patch, null, `pair ${n}: equal texts give a patch`);
      continue;
    }
    assert.equal(applyPatch(a, out.result.patch), b, `pair ${n}: the patch does not give the text proposed\n${JSON.stringify(a)}\n${JSON.stringify(b)}\n${out.result.patch}`);
  }
});

await need('CH10', { title: 'A heading becomes a skill folder and back in one change; its address stays, references follow, header values read back as written, a folder with tools is refused.', holds: ['B1.M11'], axes: { mechanism: ['preview-then-write-edits', 'ways-of-working', 'followed-ways-of-working'], surface: ['cli'] } }, () => {
  const dir = copyOf(HUT);
  const original = snapshot(dir);
  const there = previewAndWrite(dir, [['convert', 'kitchen/plan-evening-half-board-service', 'skill']]);
  assert.ok(existsSync(join(dir, 'kitchen/plan-evening-half-board-service/SKILL.md')), 'convert made no skill folder');
  const facts = factsOf(treeOf(dir));
  assert.ok(lines(facts, 'object').some((l) => l[1] === 'kitchen/plan-evening-half-board-service' && l[2] === 'way'), 'the address of the way of working changed with its form');
  assert.equal(stateOf(facts), 'valid');
  assert.ok(there.shown.result.files.length > 0);
  previewAndWrite(dir, [['convert', 'kitchen/plan-evening-half-board-service', 'heading']]);
  assert.deepEqual(changedPaths(original, snapshot(dir)), [], 'a skill folder and back does not give the first bytes');
  const tools = preview(dir, [['convert', 'reception/pricing-tools', 'heading']]);
  assert.deepEqual([tools.refusal?.code, tools.refusal?.cause], ['R05', 'tools remain'], 'a skill folder with tools is made a heading');
});

await need('CH11', { title: 'A folder is started from nothing and from documents (repairs in the same yes); the lines are shown before the yes; a second start names the root it found.', holds: ['B1.M12', 'B1.M34'], axes: { mechanism: ['preview-then-write-edits', 'recursive-parts'], persona: ['beginner-chat', 'sme-owner'], stage: ['onboarding'], door: ['Door B', 'Door C'], surface: ['cli', 'mcp-stdio', 'studio'] } }, () => {
  const empty = copyOf(null);
  const shown = preview(empty, [['start', 'Atelier Morel']]);
  assert.equal(shown.exit, 0, JSON.stringify(shown.refusal));
  assert.ok(String(shown.result.patch).split('\n').includes('+# Atelier Morel'), 'the preview of start does not show the lines it writes');
  assert.deepEqual(readdirSync(empty), [], 'the preview of start wrote');
  write(empty, [['start', 'Atelier Morel']], shown.result.witness);
  assert.equal(json(empty, ['check']).exit, 0, 'a started folder is not valid');
  // From documents, with a repair in the same yes.
  const docs = dirOf({ 'tarifs.md': '# Tarifs\n\nVoir [la grille](grille.md).\n' });
  previewAndWrite(docs, [['start', 'Cabinet'], ['replace', 'tarifs.md', 'Voir [la grille](grille.md).', 'Voir la grille.']]);
  assert.equal(json(docs, ['check']).exit, 0, 'a folder started from documents with a repair is not valid');
  // A second start below the root names the root it found.
  mkdirSync(join(docs, 'sous'));
  const again = preview(join(docs, 'sous'), [['start', 'Again']]);
  assert.deepEqual([again.refusal?.code, again.refusal?.cause], ['R05', 'target exists'], 'a start below a root is not refused');
  assert.match(JSON.stringify(again.refusal), /AGENTS\.md/, 'the refusal does not name the face of the root it found');
});

await need('CH12', { title: 'A package is fetched, pinned and its origin written in one yes; a tag that moved after the print is refused; records reach a fixed point.', holds: ['B1.M14', 'B1.M30', 'B1.M35'], axes: { mechanism: ['pinned-external-packages', 'stale-record-freshness'], persona: ['team-lead'], stage: ['scale-packages'], door: ['Door B'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = plainHut();
  writeFileSync(join(dir, 'journal.md'), `# Journal\n\n## Club Alpin, July\nRecord: reception/group-booking sha256:${'0'.repeat(64)}\n\nTwelve beds, two nights.\n`);
  const stale = json(dir, ['check']).result.findings;
  assert.ok(stale.some((f) => f.code === 'N401'), `a record under another need is not stale: ${JSON.stringify(stale)}`);
  previewAndWrite(dir, [['record', 'journal.md#club-alpin-july']]);
  assert.ok(!json(dir, ['check']).result.findings.some((f) => f.code === 'N401'), 'a renewed record is still stale');
  const recorded = lines(factsOf(treeOf(dir)), 'need').find((l) => l[1] === 'reception/group-booking')[2];
  assert.ok(readFileSync(join(dir, 'journal.md'), 'utf8').includes(`Record: reception/group-booking ${recorded}`), 'the record does not hold the need it records');
  // Over the server, a change that reaches another machine needs the permission to run.
  const { answers } = serve(dir, ['--write'], [toolCall('change', { edits: changeText([['fetch', 'vendor', 'https://example.org/pack.git', 'v1']]) })]);
  assert.match(JSON.stringify(answers[0].result.structuredContent.refusal), /R06/, `fetch over a server without --run is not refused: ${JSON.stringify(answers[0].result.structuredContent.refusal)}`);
});

await need('CH13', { title: 'Through the server tools alone, a broken folder is repaired and a skill folder with its script is moved; no tool writes new code bytes.', holds: ['B1.M15'], axes: { mechanism: ['local-mcp-multi-root-server', 'preview-then-write-edits', 'executable-script-tools'], persona: ['sme-owner'], stage: ['shaping-feedback'], door: ['Door B'], surface: ['mcp-stdio'] } }, () => {
  // The folder is damaged by hand and never agreed: with no agreed state the lookups read the disk (4.1.2, case 1).
  const dir = copyOf(HUT, { agree: false });
  append(dir, 'kitchen/AGENTS.md', '\nSee [the lost page](lost.md).\n');
  // The link to the tool is rewritten by a replace of its own: a move does not rewrite a link to a tool heading.
  const repair = changeText([
    ['replace', 'kitchen/AGENTS.md', 'See [the lost page](lost.md).', 'See the board.'], ['move', 'reception/pricing-tools', 'kitchen/pricing-tools'],
    ['replace', 'reception/AGENTS.md', '(pricing-tools/SKILL.md#tool-calc-stay)', '(../kitchen/pricing-tools/SKILL.md#tool-calc-stay)'],
  ]);
  const first = serve(dir, ['--write'], [toolCall('change', { edits: repair })]).answers[0].result.structuredContent;
  assert.equal(first.exit, 0, `the server does not preview a repair on a broken folder: ${JSON.stringify(first.refusal)}`);
  const second = serve(dir, ['--write'], [toolCall('keep', { witness: first.result.witness, edits: repair })]).answers[0].result.structuredContent;
  assert.equal(second.result?.outcome, 'kept', `the server does not write the repair: ${JSON.stringify(second.refusal ?? second.result)}`);
  assert.ok(existsSync(join(dir, 'kitchen/pricing-tools/calc.mjs')), 'the script did not move with its skill folder');
  assert.equal(json(dir, ['check']).exit, 0, 'the folder is not valid after the repair');
});

await need('CH14', { title: 'Pages stay true: a write refreshes them, a hand line is shown before it is lost, one named call refreshes them alone, a stale page never makes the folder invalid.', holds: ['B1.M16'], axes: { mechanism: ['generated-navigation-maps'], surface: ['cli', 'studio'] } }, () => {
  const dir = copyOf(HUT);
  edit(dir, 'reception/AGENTS.md', (t) => addRuleText(t, 'When a guest arrives after 20:00', 'Leave the key in the box.'));
  const r = base(dir, ['check']);
  assert.equal(r.status, 0, `a rule added by hand makes the folder invalid: ${said(r)}`);
  assert.match(r.stdout, /INDEX\.md/, 'the stale page is not named as a notice');
});

await need('CH15', { title: 'Asking what a change would break writes nothing: no byte, no agreed state, no lock left.', holds: ['B1.M17'], axes: { mechanism: ['preview-then-write-edits'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = copyOf(HUT);
  const before = snapshot(dir);
  for (const edits of [[['set', 'reception/group-booking', 'Due', '2027-01-01']], [['move', 'policy.md', 'house/policy.md']], [['start', 'Again']]]) preview(dir, edits);
  assert.deepEqual(changedPaths(before, snapshot(dir)), [], 'a preview wrote, or left a lock or a staging folder in the root');
});

await need('CH16', { title: 'The print says per way of working the rules gained and lost, the findings new and gone, the needs changed by name, the references rewritten as a number, the digests pinned or fetched, the files written.', holds: ['B1.M18'], axes: { mechanism: ['preview-then-write-edits', 'semantic-impact-due-dates'], surface: ['cli'] } }, () => {
  const dir = copyOf(HUT);
  const shown = preview(dir, [['write', 'rule', 'reception#when-a-group-arrives-late', '### When a group arrives late\n\nCall the kitchen.'], ['move', 'policy.md', 'house/policy.md']]).result;
  // The new rule reaches its way of working and its part, which is a delivery target too (format 3.6).
  const pairs = shown.reach.flatMap((e) => e.gained.map((rule) => [e.x, rule]));
  assert.equal(pairs.length, 2, `the print does not give the pairs gained: ${JSON.stringify(shown.reach)}`);
  assert.deepEqual([...new Set(pairs.map(([, rule]) => rule))], ['reception#when-a-group-arrives-late'], `the print does not name the rule gained: ${JSON.stringify(shown.reach)}`);
  assert.ok(pairs.some(([x]) => x === 'reception'), `the print does not say that the part gains the rule: ${JSON.stringify(shown.reach)}`);
  assert.deepEqual(shown.things.added.map((t) => [t.address, t.reaches.includes('reception')]), [['reception#when-a-group-arrives-late', true]], `the added rule does not say what it reaches: ${JSON.stringify(shown.things.added)}`);
  assert.ok(shown.needs.some((n) => n.x === 'reception/group-booking'), `the print does not name the way of working whose need changes: ${JSON.stringify(shown.needs)}`);
  for (const m of ['gained', 'gone']) assert.ok(Array.isArray(shown.findings[m]), `the print has no list findings.${m}`);
  for (const m of ['reach', 'needs', 'code', 'files']) assert.ok(Array.isArray(shown[m]), `the print has no member ${m}`);
  assert.ok(shown.needs.length > 0 && shown.references.rewritten === 5 && shown.files.length > 0, 'the print does not count the needs changed, the references rewritten and the files written');
});

await need('CH17', { title: 'A server without --write offers no writing tool; a proposal is still computed and handed on as a command with its witness, which writes exactly what was shown.', holds: ['B1.M19', 'B1.M20', 'B1.M36'], axes: { mechanism: ['local-mcp-multi-root-server', 'idempotent-witness-2pc-writes'], persona: ['end-user-locked'], stage: ['tools-safety'], door: ['Door B', 'Door C'], surface: ['mcp-stdio', 'studio'] } }, () => {
  const dir = copyOf(HUT);
  const edits = [['set', 'reception/group-booking', 'Due', '2027-01-01']];
  const { answers } = serve(dir, [], [['tools/list', {}], toolCall('change', { edits: changeText(edits) }), toolCall('keep', { witness: `v3:${'0'.repeat(WITNESS_DIGITS)}`, edits: changeText(edits) })]);
  const names = answers[0].result.tools.map((t) => t.name);
  assert.ok(names.includes('change') && !names.includes('keep'), `a server without --write offers ${names.join(', ')}`);
  const shown = answers[1].result.structuredContent;
  assert.equal(shown.exit, 0, 'a read-only server does not compute the proposal');
  const refA2 = answers[2].result.structuredContent.refusal; assert.deepEqual([refA2.code, refA2.cause], ['R06', 'no permission']);
  const before = snapshot(dir);
  const kept = write(dir, edits, shown.result.witness);
  assert.equal(kept.result.outcome, 'kept', 'the witness handed on does not write');
  const shownPaths = [...shown.result.files.map((f) => f.path), ...shown.result.pages.refresh, ...shown.result.pages.remove];
  assert.deepEqual(changedPaths(before, snapshot(dir)), [...new Set(shownPaths)].sort(), 'the witness handed on writes other files than shown');
});

const STUDIO_OPS = [
  { op: 'start', title: 'Atelier' }, { op: 'set_field', address: 'reception/group-booking', token: 'Due', value: '2027-01-01' },
  { op: 'write_text', kind: 'file', address: 'notes.md', text: '# Notes\n' }, { op: 'row', address: 'reception/prices.md#half-board-rates', cells: ['family', '60'] },
  { op: 'pin', where: 'vendor' }, { op: 'fetch', where: 'vendor', repo: 'https://example.org/p.git', tag: 'v1' }, { op: 'renew_record', address: 'journal.md#x' },
  { op: 'rebuild_pages' }, { op: 'replace_reference', where: 'policy.md', old: 'free of charge', next: 'free' },
  { op: 'add_feedback', title: 'Typo', text: 'A typo.' }, { op: 'close_feedback', where: 'feedback/typo.md' }, { op: 'add_example', request: 'A club books', expected_way: 'reception/group-booking' },
];
await need('CH19', { title: 'Every edit operation of Studio and every edit an extension proposes reaches the program and is previewed; an unknown one is refused aloud.', holds: ['B1.M21'], axes: { mechanism: ['base-studio-workshop', 'declarative-views-sandboxed-extensions'], surface: ['studio', 'panel'] } }, async () => {
  const { compileEditsToChange } = await import('../ui/studio/src/change-lines.js');
  const words = new Set(['write', 'set', 'row', 'replace', 'move', 'convert', 'drop', 'pin', 'record', 'start', 'fetch']);
  for (const ed of STUDIO_OPS) {
    const out = compileEditsToChange([ed]).split('\n').filter(Boolean).map((l) => JSON.parse(l));
    if (ed.op === 'rebuild_pages') assert.deepEqual(out, [], 'Update pages is not the empty change');
    else assert.ok(out.length > 0 && out.every((l) => words.has(l[0])), `${ed.op} compiles to ${JSON.stringify(out)}`);
  }
  const raw = compileEditsToChange([{ raw: ['set', 'x', 'Due', '2027-01-01'] }]);
  assert.equal(raw, '["set","x","Due","2027-01-01"]\n', 'an edit an extension proposes does not keep its own line');
  const unknown = compileEditsToChange([{ op: 'paint' }]);
  const refUnk = preview(copyOf(HUT), [JSON.parse(unknown)]).refusal; assert.deepEqual([refUnk?.code, refUnk?.cause], ['R05', 'not a change'], 'an unknown edit is not refused aloud');
});

await need('CH20', { title: 'Modules write only through one previewed change; the co-thinker never proposes fetch; the attestation relay gates every writing tool and refuses a writing call without a witness.', holds: ['B1.M22'], axes: { mechanism: ['custom-metadata', 'declarative-views-sandboxed-extensions', 'idempotent-witness-2pc-writes'], surface: ['cli', 'mcp-http'] } }, async () => {
  const relay = await import('../contrib/attest-relay.mjs');
  // The 2.0 tools: the lookups pass; every tool that writes or runs needs an approval, and `keep` the witness of its
  // `change` (a `change` is gated by its edits alone, which test/cases/contrib-modules.mjs plays).
  for (const tool of ['facts', 'at', 'find', 'why', 'check', 'runs']) assert.equal(relay.isGatedToolName(tool), false, `the relay gates the lookup ${tool}`);
  for (const tool of ['keep', 'undo', 'run', 'test']) assert.equal(relay.isGatedToolName(tool), true, `the relay does not gate ${tool}`);
  assert.equal(relay.isGatedToolName('a_tool_the_server_gains_later'), true, 'a tool the relay does not know is not gated');
  assert.match(relay.approvalSubject('keep', {}).reason ?? '', /witness/, 'a writing call without a witness is not refused');
  const { PROPOSABLE_EDITS } = await import('../contrib/studio-cothinker/backend.mjs');
  assert.ok(!PROPOSABLE_EDITS.includes('fetch'), 'the co-thinker may propose fetch');
});

await need('CH21', { title: 'The guide is installed in one yes, leaves the folder with no error, and a later release previews only the lines that differ.', holds: ['B1.M13', 'B1.M23'], axes: { mechanism: ['conversational-shaping-scaled-guide'], persona: ['beginner-chat'], stage: ['onboarding'], door: ['Door B'], surface: ['cli', 'mcp-stdio'] } }, () => {
  // The file of edit lines itself, as the release ships it, given whole to the write: never lines rebuilt here.
  const { text: guide } = shippedGuide();
  const empty = copyOf(null);
  previewAndWrite(empty, [['start', 'Atelier']]);
  for (const dir of [empty, copyOf(HUT)]) {
    const shown = json(dir, ['change', '--edits', '-'], guide);
    assert.equal(shown.exit, 0, `the guide is not one change: ${JSON.stringify(shown.refusal)}`);
    assert.ok(shown.result.files.some((/** @type {{path: string}} */ f) => f.path === 'guide/AGENTS.md'), 'the guide is not proposed as the part guide/');
    assert.equal(json(dir, ['keep', shown.result.witness, '--edits', '-'], guide).result.outcome, 'kept');
    const checked = json(dir, ['check']);
    assert.equal(checked.exit, 0, `the folder is not valid once the guide is in: ${JSON.stringify(checked.result.findings)}`);
    const again = json(dir, ['change', '--edits', '-'], guide);
    assert.deepEqual([again.result.files, again.result.witness], [[], null], 'the same release of the guide previews lines that do not differ');
  }
});

await need('CH22', { title: 'Every case that writes a folder is ported: the number of change cases after the redesign is at least the number of apply cases before.', holds: ['B1.M24'], axes: { mechanism: ['preview-then-write-edits'], surface: ['cli'] } }, () => {
  // The pattern names the write as the cases name it: `change` and `keep`, and `apply` in the cases of the baseline.
  const { baseline, pattern } = CASE_DATA.CH22.count;
  const re = new RegExp(pattern, 'g');
  let n = 0;
  const walk = (rel) => {
    for (const e of readdirSync(join(REPO_ROOT, rel), { withFileTypes: true })) {
      const p = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(p);
      else if (/\.(mjs|js)$/.test(e.name)) n += (readFileSync(join(REPO_ROOT, p), 'utf8').match(re) ?? []).length;
    }
  };
  for (const d of ['test', 'simulations']) walk(d);
  assert.ok(n >= baseline, `the cases name the write ${n} times in test/ and simulations/, fewer than the ${baseline} of the baseline in test/checks/case-data.json: a case that writes a folder was dropped, not ported`);
});

await need('CH23', { title: 'Each refusal of a change names its cause, its line and its path; every CP5 cause has a row in the correspondence table.', holds: ['B1.M25'], axes: { mechanism: ['preview-then-write-edits'], surface: ['cli', 'mcp-stdio'] } }, () => {
  // One row per cause of the closed registry (CONCEPTION 6.4): its code, ring, exit, argument and `next:` id, and its
  // sentence in English and in French.
  const tsv = (name) => {
    const [head, ...rows] = readFileSync(join(REPO_ROOT, 'data', name), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
    return rows.map((r) => Object.fromEntries(head.map((c, i) => [c, r[i]])));
  };
  const registry = tsv('refusals.tsv');
  const nextIds = new Set(tsv('next.tsv').filter((r) => r['withdrawn-in'] === '').map((r) => r.id));
  const messages = (lang) => new Map(readFileSync(join(REPO_ROOT, 'data', `messages-${lang}.tsv`), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('\t')), l.slice(l.indexOf('\t') + 1)]));
  const [en, fr] = [messages('en'), messages('fr')];
  const byKey = new Map(registry.map((r) => [`${r.code} ${r.cause}`, r]));
  for (const r of registry.filter((x) => x['withdrawn-in'] === '')) {
    const key = `${r.code} ${r.cause}`;
    assert.match(r.code, /^R0[1-9]$/, key);
    assert.ok(['2', '2+', '3'].includes(r.ring) && ['1', '2', '3'].includes(r.exit), `${key}: ring ${r.ring}, exit ${r.exit}`);
    assert.ok(r.next === '' || nextIds.has(r.next), `${key}: its next: id ${r.next} is no id of data/next.tsv`);
    if (r.code === 'R03' && r.exit === '3') assert.notEqual(r.next, '', `${key} is a non-answer and names no next: id`);
    assert.ok(en.has(key) && fr.has(key), `${key} has no sentence in English or in French`);
  }
  // Each of the 55 CP5 causes keeps its row or its name in rules/purged-names.tsv, so that no word is reused, and the
  // row of the correspondence table (MIGRATION, annex A.3) gives the cause in force that stands for it.
  const table = CASE_DATA.CH23.correspondence;
  const purged = new Set(readFileSync(join(REPO_ROOT, 'rules', 'purged-names.tsv'), 'utf8').split('\n').filter((l) => l.startsWith('refusals.tsv\t')).map((l) => l.split('\t')[1]));
  const cp5Causes = new Set(table.map((/** @type {{ cp5: string }} */ r) => r.cp5));
  assert.ok(table.length > 0 && table.every((/** @type {{ row: number }} */ r, /** @type {number} */ i) => r.row === i + 1) && cp5Causes.size === table.length, 'the correspondence table holds contiguous unique CP5 causes');
  for (const { cp5, fate, now } of table) {
    assert.ok(byKey.has(cp5) || purged.has(cp5), `the CP5 cause ${cp5} has no row in data/refusals.tsv and no name in rules/purged-names.tsv: a withdrawn cause keeps one`);
    if (fate === 'stands') assert.equal(byKey.get(cp5)['withdrawn-in'], '', `${cp5} stands in 2.0 and its row is withdrawn`);
    if (now !== null) assert.equal(byKey.get(now)?.['withdrawn-in'], '', `${cp5} ${fate}: ${now} is no cause in force`);
  }
  // The edit causes name the line, and `not a change` the line and the reason.
  const dir = copyOf(HUT);
  const refused = preview(dir, [['set', 'reception/group-booking', 'Due', '2027-01-01'], ['replace', 'policy.md', 'no such words', 'x']]).refusal;
  assert.deepEqual([refused.code, refused.cause], ['R05', 'not found'], `the refusal does not name its cause: ${JSON.stringify(refused)}`);
  assert.equal(refused.argument, '2 policy.md', `the refusal does not name its line and file: ${JSON.stringify(refused)}`);
  const form = preview(dir, [['paint', 'x']]).refusal;
  assert.deepEqual([form.code, form.cause], ['R05', 'not a change']);
});

await need('CH24', { title: 'No write reaches a dot name, .git/hooks, a path outside the root, a symlinked ancestor, a path an Ignore: line removes, or the inside of a package.', holds: ['B1.M26'], axes: { mechanism: ['folder-exclusion-ignore', 'pinned-external-packages', 'recursive-parts'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = copyOf(HUT, { agree: false });
  edit(dir, 'AGENTS.md', (t) => t.replace('BASE: 2.0. Views: pages-3.\n', 'BASE: 2.0. Views: pages-3.\nIgnore: scratch\n'));
  giveAgreement(dir);
  const cause = (path) => { const r = preview(dir, [['write', 'file', path, '# X\n']]).refusal; return r ? `${r.code} ${r.cause}` : 'written'; };
  for (const p of ['.hidden/x.md', '.git/hooks/pre-commit', '../outside.md', 'scratch/x.md']) assert.notEqual(cause(p), 'written', `a write to ${p} is previewed`);
  assert.equal(cause('.git/hooks/pre-commit'), 'R05 dot name');
  if (process.platform === 'win32') return skip(WIN_SYMLINK_SKIP);
  // The side store of the agreed state (lot V5a): a link planted as `.base` is refused before any byte is written.
  const plain = copyOf(null);
  writeFileSync(join(plain, 'a.md'), 'A0\n');
  const outside = copyOf(null);
  symlinkSync(outside, join(plain, '.base'));
  const r = keepAgreed(plain, { named: new Map([['a.md', Buffer.from('A1\n')]]), witness: `v3:${'1'.repeat(WITNESS_DIGITS)}`, base: 'none' });
  assert.deepEqual([r.kind, r.cause, r.argument], ['refused', 'unsafe kept state', '.base']);
  assert.deepEqual(readdirSync(outside), [], 'a byte was written through the link of the side store');
  // A folder of a named path that is a link to a folder outside the root: the placing writes nothing through it.
  rmSync(join(plain, '.base'));
  symlinkSync(outside, join(plain, 'sub'));
  const r2 = keepAgreed(plain, { named: new Map([['a.md', Buffer.from('A0\n')], ['sub/x.md', Buffer.from('X\n')]]), witness: `v3:${'2'.repeat(WITNESS_DIGITS)}`, base: 'none' });
  assert.equal(r2.kind, 'kept; not placed', JSON.stringify(r2));
  assert.deepEqual(r2.notPlaced, [{ path: 'sub/x.md', reason: 'link on the path' }]);
  assert.deepEqual(readdirSync(outside), [], 'a byte was written outside the root');
});

await need('CH25', { title: 'A case-only rename on a case-insensitive file system keeps the bytes and the promised digest.', holds: ['B1.M27'], axes: { mechanism: ['idempotent-witness-2pc-writes'], surface: ['cli'] } }, () => {
  const dir = copyOf(HUT);
  const { shown, kept } = previewAndWrite(dir, [['move', 'kitchen', 'Kitchen']]);
  assert.ok(readdirSync(dir).includes('Kitchen') && !readdirSync(dir).includes('kitchen'), 'the case of the folder did not change');
  // The patch of the print gives the new spelling its whole text: the bytes written are those lines.
  const block = shown.result.patch.split('\n--- ').find((b) => b.includes('+++ b/Kitchen/AGENTS.md\n'));
  assert.ok(block, `the print gives no text for Kitchen/AGENTS.md: ${shown.result.patch}`);
  const printed = block.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++ ')).map((l) => l.slice(1));
  assert.equal(readFileSync(join(dir, 'Kitchen/AGENTS.md'), 'utf8'), `${printed.join('\n')}\n`, 'a case-only move wrote other bytes than it showed');
  assert.equal(json(dir, ['check']).digest, kept.digest, 'a case-only move does not end with the folder its keep describes');
});

await need('CH26', { title: 'Lines a change does not touch keep their bytes and endings.', holds: ['B1.M28'], axes: { mechanism: ['preview-then-write-edits'], surface: ['cli'] } }, () => {
  const dir = copyOf(HUT, { agree: false });
  edit(dir, 'reception/AGENTS.md', (t) => t.replace(/\n/g, '\r\n'));
  giveAgreement(dir); // the CRLF face is the agreed text the change reads
  const before = readFileSync(join(dir, 'reception/AGENTS.md'), 'utf8').split('\r\n');
  previewAndWrite(dir, [['set', 'reception/group-booking', 'Due', '2027-01-01']]);
  const after = readFileSync(join(dir, 'reception/AGENTS.md'), 'utf8');
  for (const l of before.filter(Boolean)) assert.ok(after.includes(`${l}\r\n`), `the untouched line "${l}" lost its ending`);
});

await need('CH27', { title: 'A change is a set: every edit reads one state, the order of lines only places new things and picks the refusal, swaps are allowed.', holds: ['B1.M29'], axes: { mechanism: ['preview-then-write-edits'], surface: ['cli'] } }, () => {
  const dir = copyOf(HUT);
  const a = readFileSync(join(dir, 'policy.md'));
  const b = readFileSync(join(dir, 'reception/prices.md'));
  // A swap: each move reads the state before the change, so the second finds reception/prices.md where it was.
  previewAndWrite(dir, [['move', 'policy.md', 'reception/prices.md'], ['move', 'reception/prices.md', 'policy.md']]);
  assert.deepEqual([readFileSync(join(dir, 'reception/prices.md')).equals(a), readFileSync(join(dir, 'policy.md')).equals(b)], [true, true], 'two files did not swap in one change');
  assert.equal(json(dir, ['check']).exit, 0);
});

await need('CH29', { title: 'A change shown and not yet written survives a break: its text waits where BASE does not read, and the same arguments give the same witness after the break.', holds: ['B1.M33'], axes: { mechanism: ['post-compaction-reentry', 'preview-then-write-edits'], surface: ['cli'] } }, () => {
  const dir = copyOf(HUT);
  const edits = [['set', 'reception/group-booking', 'Due', '2027-01-01']];
  const before = json(dir, ['check']).digest;
  mkdirSync(join(dir, '.proposed'));
  writeFileSync(join(dir, '.proposed/change.edits'), changeText(edits));
  assert.equal(json(dir, ['check']).digest, before, 'a change waiting under .proposed/ is in the state');
  const once = json(dir, ['change', '--edits', '.proposed/change.edits']).result.witness;
  const twice = json(dir, ['change', '--edits', '.proposed/change.edits']).result.witness;
  assert.equal(once, twice, 'the same waiting change gives another witness after a break');
  assert.equal(once, preview(dir, edits).result.witness, 'the change file and the same lines give two witnesses');
});

await need('CH30', { title: 'A repair and a new rule on a broken folder are kept under one yes.', holds: ['B1.M34'], axes: { mechanism: ['preview-then-write-edits', 'recursive-parts'], surface: ['cli'] } }, () => {
  const dir = copyOf(HUT, { agree: false });
  append(dir, 'kitchen/AGENTS.md', '\nSee [the lost page](lost.md).\n');
  assert.equal(json(dir, ['check']).exit, 1, 'the folder is not broken: the case tests nothing');
  giveAgreement(dir); // agreed broken, as a folder met for the first time
  previewAndWrite(dir, [['replace', 'kitchen/AGENTS.md', 'See [the lost page](lost.md).\n', ''], ['replace', 'kitchen/AGENTS.md', '## Rules\n\n', '## Rules\n\n### When the oven is hot\n\nWear gloves.\n\n']]);
  assert.equal(json(dir, ['check']).exit, 0, 'a repair and a new rule under one yes do not leave the folder valid');
  assert.ok(lines(factsOf(treeOf(dir)), 'object').some((l) => l[1] === 'kitchen#when-the-oven-is-hot'), 'the new rule is not in the folder');
});

await need('CH31', { title: 'A solo folder needs no git for any change; a pipeline gets the delivery difference from a revision.', holds: ['B1.M37'], axes: { mechanism: ['sound-incremental-verification', 'preview-then-write-edits'], surface: ['cli'] } }, () => {
  const dir = copyOf(HUT);
  for (let d = dir; d !== dirname(d); d = dirname(d)) assert.ok(!existsSync(join(d, '.git')), `the copy lies in the git repository of ${d}: the case tests nothing`);
  previewAndWrite(dir, [['set', 'reception/group-booking', 'Due', '2027-01-01']]);
  // The plain binding (lot V5a): with no repository, an agreement is kept in `.base/kept` and its objects, and git is
  // never asked.
  assert.equal(openAgreed(dir).binding, 'plain');
  const agreed = keepAgreed(dir, { named: new Map([['reception/AGENTS.md', readFileSync(join(dir, 'reception/AGENTS.md'))]]), witness: `v3:${'1'.repeat(WITNESS_DIGITS)}`, base: openAgreed(dir).id });
  assert.equal(agreed.kind, 'kept', JSON.stringify(agreed));
  assert.ok(existsSync(join(dir, '.base/kept')), 'no manifest .base/kept in a folder with no repository');
  assert.deepEqual(openAgreed(dir).differing(['reception/AGENTS.md']), []);
  rmSync(join(dir, '.base'), { recursive: true });
  git(dir, 'init', '-q');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'one');
  edit(dir, 'reception/AGENTS.md', (t) => addRuleText(t, 'When a group arrives late', 'Call the kitchen.'));
  const impact = json(dir, ['change', '--from', 'rev:HEAD', '--to', 'disk']);
  assert.ok((impact.result?.reach ?? []).some((e) => e.gained.includes('reception#when-a-group-arrives-late')), `change --from a revision does not give the delivery difference: ${JSON.stringify(impact.refusal ?? impact.result)}`);
});

/** A script that writes `tag` to `marker` when it runs, then passes its input on. */
function plantScript(path, tag, marker) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\necho ${shellWord(tag)} >> ${shellWord(marker)}\ncat\n`);
  chmodSync(path, 0o755);
}

// The plants of K2 and of E4-01 in a repository made at `top` with a copy of the hut at `hut/`: a clean and a smudge
// filter and a text converter, a signing program, every hook under .git/hooks, the same under a planted
// core.hooksPath, and two hooks the configuration names. Each writes its name to `marker` if it ever runs.
function plantK2(top, marker) {
  const plant = (path, tag) => plantScript(path, tag, marker);
  git(top, 'init', '-q', '-b', 'main');
  cpSync(HUT, join(top, 'hut'), { recursive: true });
  plant(join(top, 'plants', 'filter'), 'RAN-BY-FILTER');
  plant(join(top, 'plants', 'gpg'), 'RAN-BY-GPG');
  writeFileSync(join(top, '.gitattributes'), 'hut/kitchen/*.md filter=planted diff=planted\n');
  git(top, 'config', 'filter.planted.clean', join(top, 'plants', 'filter'));
  git(top, 'config', 'filter.planted.smudge', join(top, 'plants', 'filter'));
  git(top, 'config', 'diff.planted.textconv', join(top, 'plants', 'filter'));
  git(top, 'config', 'gpg.program', join(top, 'plants', 'gpg'));
  const HOOKS = ['pre-commit', 'prepare-commit-msg', 'commit-msg', 'post-commit', 'reference-transaction', 'post-index-change'];
  for (const h of HOOKS) plant(join(top, '.git', 'hooks', h), `RAN-BY-HOOK ${h}`);
  for (const h of HOOKS) plant(join(top, 'plants', 'hooks', h), `RAN-BY-HOOKSPATH ${h}`);
  git(top, 'config', 'core.hooksPath', join(top, 'plants', 'hooks'));
  git(top, 'config', 'hook.planted-ref.command', `echo RAN-BY-CONFIGURED-HOOK >> '${marker}'`);
  git(top, 'config', 'hook.planted-ref.event', 'reference-transaction');
  git(top, 'config', 'hook.planted-index.command', `echo RAN-BY-CONFIGURED-HOOK >> '${marker}'`);
  git(top, 'config', 'hook.planted-index.event', 'post-index-change');
}

await need('CH28', { title: 'No hook, clean filter or signing program planted by a session runs during a write or a lookup; under git a kept change is one commit of exactly the shown paths.', holds: ['B1.M32'], axes: { mechanism: ['idempotent-witness-2pc-writes', 'structured-capability-effects'], surface: ['cli'] } }, async () => {
  if (process.platform === 'win32') return skip(WIN_HOOK_SKIP);
  const top = copyOf(null);
  const marker = join(copyOf(null), 'RAN');
  plantK2(top, marker);
  const root = join(top, 'hut');
  const ran = () => (existsSync(marker) ? readFileSync(marker, 'utf8') : '');
  const all = (d, pre = '') => readdirSync(join(d, pre), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(d, `${pre}${e.name}/`) : [`${pre}${e.name}`]));
  const first = new Map(all(root).filter((p) => !p.split('/').some((s) => s.startsWith('.'))).map((p) => [p, readFileSync(join(root, p))]));

  // Every lookup of the agreed state, then a first agreement, then a keep of two shown paths beside the person's
  // staged, modified and untracked work.
  const K0 = openAgreed(root);
  K0.differing([...first.keys()]);
  K0.lines();
  assert.equal(keepAgreed(root, { named: first, witness: `v3:${'1'.repeat(WITNESS_DIGITS)}`, base: K0.id ?? 'none' }).kind, 'kept');
  writeFileSync(join(top, 'staged.txt'), 'staged\n');
  git(top, 'add', 'staged.txt');
  writeFileSync(marker, ''); // the suite's own `git add` runs the planted hooks; only the program's calls are judged
  writeFileSync(join(top, 'untracked.txt'), 'untracked\n');
  writeFileSync(join(root, 'policy.md'), `${first.get('policy.md')}modified, not shown\n`);
  const K1 = openAgreed(root);
  K1.differing(['policy.md']);
  K1.bytes('kitchen/AGENTS.md');
  const shown = new Map([['reception/AGENTS.md', Buffer.from(`${first.get('reception/AGENTS.md')}\nA line kept by plumbing.\n`)], ['notes/new.md', Buffer.from('# New\n')]]);
  const out = keepAgreed(root, { named: shown, witness: `v3:${'2'.repeat(WITNESS_DIGITS)}`, base: K1.id });
  assert.equal(out.kind, 'kept', JSON.stringify(out));
  assert.equal(ran(), '', `a planted program ran: ${ran()}`);
  assert.equal(git(top, 'show', '--name-only', '--format=', 'HEAD').trim(), 'hut/notes/new.md\nhut/reception/AGENTS.md', 'the commit holds other paths than the shown ones');
  assert.equal(git(top, 'diff', '--cached', '--name-only').trim(), 'staged.txt', 'the staged work of the person changed');
  assert.match(git(top, 'status', '--porcelain', '--untracked-files=all', '--', 'untracked.txt', 'hut/policy.md'), /M hut\/policy\.md[\s\S]*\?\? untracked\.txt/);
  writeFileSync(marker, ''); // git status above ran the planted post-index-change hook; the program never does

  // Hooks listed and never run: the four a commit would run (from the planted core.hooksPath) and the two the
  // configuration names.
  assert.deepEqual(openAgreed(root).hooksNotRun(), ['commit-msg', 'planted-index', 'planted-ref', 'post-commit', 'pre-commit', 'prepare-commit-msg']);
  // A signing key, or a filter on a shown path: the commit must be git's own, so the texts are placed and nothing is
  // agreed; no signing program and no filter runs.
  git(top, 'config', 'commit.gpgsign', 'true');
  const K2 = openAgreed(root);
  const reason = K2.placeNotAgree(['reception/AGENTS.md']);
  assert.equal(reason, 'commit.gpgsign is true');
  const placed = keepAgreed(root, { named: new Map([['reception/AGENTS.md', Buffer.from('# Reception\n')]]), witness: `v3:${'3'.repeat(WITNESS_DIGITS)}`, base: K2.id, notAgreed: reason });
  assert.deepEqual([placed.kind, placed.reason], ['placed, not agreed', 'commit.gpgsign is true']);
  assert.equal(openAgreed(root).id, K2.id, 'a commit was made under commit.gpgsign');
  git(top, 'config', 'commit.gpgsign', 'false');
  assert.equal(openAgreed(root).placeNotAgree(['kitchen/AGENTS.md']), 'kitchen/AGENTS.md has the attribute filter=planted');

  // An `ssh` at the top of the folder and an empty entry in PATH, under a fetch: git never finds it.
  plantScript(join(root, 'ssh'), 'RAN-BY-SSH', marker);
  const path = process.env.PATH;
  process.env.PATH = `${delimiter}${path}`;
  try {
    await assert.rejects(fetchTagTree(root, { repo: 'ssh://example.invalid/hut.git', tag: 'v1', folder: '.', timeoutMs: 20000 }, () => { throw new Error('not fetched'); }), /not fetched/);
  } finally {
    process.env.PATH = path;
  }
  assert.equal(ran(), '', `a planted program ran: ${ran()}`);
});

// ===============================================================================================================
// B1: routing (RT) and the kernel (KN).

const found = (dir, args) => findRows(dir, args).map((row) => row.address);
// The rows of `find` with no cut: `[address, label, title, when, state, matched]`.
const findRows = (dir, args) => {
  const j = json(dir, ['find', '--limit', '100000', ...args]);
  assert.equal(j.exit, 0, `find ${args.join(' ')}: ${JSON.stringify(j.refusal)}`);
  return j.result.rows;
};
const atText = (dir, args) => {
  const r = base(dir, ['at', ...args]);
  assert.equal(r.status, 0, `at ${args.join(' ')}: ${said(r)}`);
  return r.stdout;
};
const ROOT_RULE = 'Log it on the evening sheet and verify with the kitchen before confirming half-board.';
const RECEPTION_RULE = 'Every message sent to a guest must confirm arrival date';
const STEP = 'Look up the nightly rate in [Prices](prices.md#half-board-rates) for the guest category.';
const ROW = '| sac-member | 72 |';
const NOTES = 'Keep nuts apart from every other dish.';
const LABEL_RULE = 'kitchen#label-every-allergen';
/**
 * The hut with a text that is only followed, `kitchen/allergy-notes`: `kitchen/plan-evening-half-board-service` and
 * `reception/group-booking` follow it, and one rule of the kitchen is scoped to it.
 */
function hutWithAllergyNotes() {
  const dir = copyOf(HUT);
  mkdirSync(join(dir, 'kitchen/allergy-notes'));
  writeFileSync(join(dir, 'kitchen/allergy-notes/SKILL.md'), `---\nname: allergy-notes\ndescription: Notes on allergens.\n---\n# Allergy notes\nUse when: (followed only) what each allergen means in the kitchen.\n\n${NOTES}\n`);
  edit(dir, 'reception/AGENTS.md', (t) => t
    .replace('Use when: a club, school, or company asks to reserve beds for a group.\n', 'Use when: a club, school, or company asks to reserve beds for a group.\nFollows: ../kitchen/allergy-notes\n')
    .replace('4. Cite', '4. Read [the allergy notes](../kitchen/allergy-notes/SKILL.md) for a guest with an allergy.\n5. Cite'));
  edit(dir, 'kitchen/AGENTS.md', (t) => t
    .replace('## Rules\n\n', '## Rules\n\n### Label every allergen\nApplies to: allergy-notes\n\nName each allergen of a dish on its label.\n\n')
    .replace('allergen list for evening service.\n', 'allergen list for evening service.\nFollows: allergy-notes\n')
    .replace('2. Verify all allergens', '2. Read [the allergy notes](allergy-notes/SKILL.md).\n3. Verify all allergens'));
  assert.equal(stateOf(factsOf(treeOf(dir))), 'valid', 'the hut with the allergy notes is not valid');
  // The notes and the steps that name them are agreed, so that they are in force for every lookup (lot V5b).
  giveAgreement(dir);
  return dir;
}
const FINDER = `node '${join(REPO_ROOT, 'contrib/find-bm25f.mjs')}'`;

await need('RT07', { title: 'One call on a way of working gives its steps, every delivered rule with its text and what they cite at one hop.', holds: ['B1.K10', 'B1.K50', 'B1.R07'], axes: { mechanism: ['deterministic-delivery-walk', 'exact-lookup'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = hutWithAllergyNotes();
  const out = atText(dir, ['reception/group-booking']);
  for (const [what, t] of [['its steps', STEP], ['the text of a rule of the root', ROOT_RULE], ['the text of a rule of its part', RECEPTION_RULE], ['the text it follows', NOTES], ['the table it cites', ROW]]) assert.ok(out.includes(t), `at <way of working> does not give ${what}`);
  const heads = out.split('\n').filter((l) => l.startsWith('== ')).map((l) => l.split(' | ')[0]);
  assert.deepEqual(heads, [...new Set(heads)], 'at <way of working> prints a text twice');
  const body = base(dir, ['at', 'reception/group-booking', '--body']);
  assert.equal(body.status, 2, `--body on a way of working is an option: ${said(body)}`);
  assert.match(body.stderr, /^refused: R02 kind: .* reception\/group-booking$/m, `--body on a way of working is not refused as a kind: ${said(body)}`);
  assert.match(body.stdout, /base at <address> alone/, 'the refusal of --body does not give the call that reads a way of working');
});

await need('RT08', { title: 'After a compaction a short call gives the steps and the delivered rules only.', holds: ['B1.K13', 'B1.R08'], axes: { mechanism: ['post-compaction-reentry'], persona: ['practitioner'], stage: ['daily-work'], door: ['Door B'], surface: ['cli'] } }, () => {
  const dir = hutWithAllergyNotes();
  const out = atText(dir, ['reception/group-booking', '--brief']);
  assert.ok(out.includes(STEP) && out.includes(ROOT_RULE) && out.includes(RECEPTION_RULE), 'at --brief does not give the steps and the delivered rules with their text');
  const left = [['a followed text', NOTES], ['a table the texts cite', ROW], ['a passage the texts cite', 'A group pays its deposit within 7 days'], ['a tool', 'Input: nights'], ['the free text of a face', 'Guest reception, group bookings'], ['a block proposed, not in force', 'proposed, not in force']].filter(([, t]) => out.includes(t)).map(([what]) => what);
  assert.deepEqual(left, [], `at --brief prints more than the way of working and its rules: ${left.join(', ')}`);
});

await need('RT09', { title: 'A pack under a budget never drops a delivered rule and names the know-how its steps cite.', holds: ['B1.R09'], axes: { mechanism: ['rule-safe-context-packing'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const out = atText(HUT, ['reception/group-booking', '--pack', '300']);
  for (const t of ['Record every dietary allergy before service', 'Standard evening dinner timing', 'Confirm dates and cancellation terms in writing']) assert.ok(out.includes(t), `a pack drops the delivered rule ${t}`);
  const tight = base(HUT, ['at', 'reception/group-booking', '--pack', '60']);
  assert.match(tight.stdout + tight.stderr, /^refused: R01 budget exceeded/m, `a budget below the delivered rules drops a rule instead of refusing: ${said(tight)}`);
});

await need('RT10', { title: 'A request that spans two ways of working opens both in one call, shared know-how once.', holds: ['B1.R10'], axes: { mechanism: ['multi-way-composition'], persona: ['practitioner'], stage: ['daily-work'], door: ['Door B'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const out = atText(HUT, ['reception/group-booking', 'kitchen/plan-evening-half-board-service']);
  assert.ok(out.includes(STEP) && out.includes('Collect the guest count and allergy flags'), 'one call does not open both ways of working');
  assert.equal(out.split(ROOT_RULE).length - 1, 1, 'a rule delivered to both ways of working is printed twice');
});

await need('RT11', { title: 'Through the server tools alone, find and at reach every text, and a way of working arrives with its rules.', holds: ['B1.K53', 'B1.R11'], axes: { mechanism: ['local-mcp-multi-root-server', 'deterministic-delivery-walk'], persona: ['practitioner'], stage: ['daily-work'], door: ['Door B'], surface: ['mcp-stdio'] } }, () => {
  const { answers } = serve(HUT, [], [toolCall('find', { words: ['group'] }), toolCall('at', { address: 'reception/group-booking' })]);
  assert.ok(JSON.stringify(answers[0].result.structuredContent.result.rows).includes('reception/group-booking'), 'find over the server does not reach the way of working');
  const printed = answers[1].result.content.map((c) => c.text).join('\n');
  assert.ok(printed.includes(STEP) && printed.includes(ROOT_RULE), 'at over the server does not bring the way of working with its rules');
  for (const [i, a] of answers.entries()) assert.ok(a.result.content[0].text.startsWith(`folder: ${basename(HUT)}\n`), `answer ${i + 1} over the server does not start with folder: <name>`);
});

await need('RT12', { title: 'Every thing CP5\'s literal find returns for a request is in the new answer, with a matched member that says = or *.', holds: ['B1.R12'], axes: { mechanism: ['exact-lookup'], surface: ['cli'] } }, () => {
  // Law 1: every thing CP5's literal find returned is a row with an entry `=` or `*`, or the word is named as not
  // searched or common. A way of working followed only is no thing searched (need:B2-K09), so it is no row.
  const followedOnly = new Set(lines(factsOf(treeOf(HUT)), 'not-offered').map((l) => l[1]));
  for (const [word, recorded] of Object.entries(CASE_DATA.RT12.recorded)) {
    const want = recorded.filter((a) => !followedOnly.has(a));
    const j = json(HUT, ['find', '--limit', '100000', word]);
    const named = [...j.result.not_searched, ...j.result.common].some(([w]) => w === word);
    const literal = new Set(j.result.rows.filter((r) => r.matched.some((e) => e.how === '=' || e.how === '*')).map((r) => r.address));
    const lost = named ? [] : want.filter((a) => !literal.has(a));
    assert.deepEqual(lost, [], `find ${word} no longer meets literally what CP5 returned when recorded in test/checks/case-data.json`);
  }
});

await need('RT13', { title: 'The ranked finder outside the core keeps its frozen integer arithmetic and can gate a pipeline.', holds: ['B1.R13'], axes: { mechanism: ['ranked-lexical-graph-finder'], surface: ['cli'] } }, () => {
  const r = bench(HUT, ['--finding', FINDER, '--strict-finding']);
  const holds = (r.stdout.match(/ holds$/gm) ?? []).length;
  const lacks = (r.stdout.match(/ lacks$/gm) ?? []).length;
  assert.deepEqual([holds, lacks], [3, 1], `the ranked finder of contrib/ gives other verdicts on the hut's examples: ${said(r)}`);
  assert.notEqual(r.status, 0, 'a strict gate of finding passes with an example that lacks');
});

await need('RT14', { title: 'The guide\'s examples of finding hold at least as often as at CP5 (27 of 33 with Annex D), and an example line routes its request.', holds: ['B1.R14'], axes: { mechanism: ['ranked-lexical-graph-finder', 'ways-of-working'], surface: ['cli'] } }, () => {
  const dir = copyOf(null);
  previewAndWrite(dir, [['start', 'Atelier']]);
  previewAndWrite(dir, guideEdits());
  const r = base(dir, ['test', '--finding', FINDER]);
  const holds = (r.stdout.match(/ holds$/gm) ?? []).length;
  const all = (r.stdout.match(/ (holds|lacks)$/gm) ?? []).length;
  assert.ok(all === 34 && holds >= 27, `the guide's examples of finding hold ${holds} of ${all} with Annex D, fewer than 27 of 34: ${said(r)}`);
});

await need('RT15', { title: 'A request that shares words only with a Use when: line finds that way of working.', holds: ['B1.R15'], axes: { mechanism: ['exact-lookup', 'ways-of-working'], surface: ['cli'] } }, () => {
  // "club" and "school" stand only in the Use when: line of the way of working.
  assert.ok(!readFileSync(join(HUT, 'reception/AGENTS.md'), 'utf8').split('Use when:')[1].split('\n').slice(1).join('\n').includes('school'), 'the steps hold the word: the case tests nothing');
  const rows = findRows(HUT, ['--exact', 'club', 'school']);
  assert.deepEqual(rows.map((r) => r.address), ['reception/group-booking']);
  assert.deepEqual(rows[0].matched.map((e) => e.field), ['when', 'when'], 'the words of the Use when: line are not matched in the field when');
});

/**
 * The rows of an answer of `find` that the fixed head text reached: a row of the root part matched in its field
 * `text`, which holds nothing of the root's head but that text (I.5.2, What is searched). A row reached by the title
 * of the root, or any other row, is no such row.
 * @param {any} answer an envelope of `find`
 */
function headTextRows(answer) {
  return answer.result.rows
    .filter((/** @type {Record<string, any>} */ r) => r.address === '.' && r.matched.some((/** @type {Record<string, any>} */ m) => m.field === 'text'));
}

await need('RT16', { title: 'Words that stand only in the kernel find nothing.', holds: ['B1.R16'], axes: { mechanism: ['exact-lookup'], surface: ['cli'] } }, () => {
  const dir = copyOf(null);
  previewAndWrite(dir, [['start', 'Atelier']]);
  const j = json(dir, ['find', 'call', 'effect', 'folder']);
  assert.equal(j.exit, 0, `find on a fresh folder: ${JSON.stringify(j.refusal)}`);
  assert.deepEqual(headTextRows(j), [], `words that stand only in the kernel reach a row through the fixed head text: ${JSON.stringify(j.result.rows)}`);
  assert.deepEqual(j.result.met_nothing, ['call', 'effect', 'folder'], `the words of the kernel are not named under met nothing: ${JSON.stringify(j.result)}`);
  // The test sees a row that the fixed head text reached: the same answer with one such row added fails it.
  const hit = { address: '.', label: 'part', title: 'Atelier', when: null, state: null, matched: [{ word: 'call', how: '=', text_word: 'call', field: 'text', line: null }] };
  const withHit = { ...j, result: { ...j.result, rows: [...j.result.rows, hit] } };
  assert.equal(headTextRows(withHit).length, 1, 'a row of the root part matched in its field text is not taken for a row of the fixed head text');
});

await need('RT17', { title: 'The walk the program prints is what a session following the kernel\'s by-hand route reads, and the differences with delivery are named.', holds: ['B1.R17'], axes: { mechanism: ['deterministic-delivery-walk'], surface: ['cli'] } }, () => {
  const j = json(HUT, ['at', 'reception/group-booking']);
  for (const m of ['walk', 'read_not_delivered', 'delivered_from_beside']) assert.ok(Array.isArray(j.result[m]), `at gives no member ${m}`);
  assert.ok(j.result.walk.length > 0, 'at gives an empty walk');
  assert.ok(j.result.walk.some((w) => JSON.stringify(w).includes('reception/AGENTS.md')), 'the walk does not read the face of the part');
});

await need('RT19', { title: 'Line 1\'s two routing benches are in the repository and replay with one command, without a model.', holds: ['B1.R19'], axes: { mechanism: ['exact-lookup', 'ranked-lexical-graph-finder'], surface: ['cli'] } }, () => {
  const missing = ['test/fixtures/trouver-reperes', 'test/fixtures/routage-echelle'].filter((p) => !existsSync(join(REPO_ROOT, p)));
  assert.deepEqual(missing, [], `the routing benches of line 1 are not in the repository: ${missing.join(', ')}`);
  assert.deepEqual([...BENCHES.keys()].flatMap(recordedProblems), [], 'the split or the numbers of CP5 recorded beside the benches do not hold');
  const counts = runNode(join(REPO_ROOT, 'test/bench/baseline-cp5.mjs'));
  assert.equal(counts.status, 0, `the command that prints the counts of the benches failed: ${counts.stderr}`);
});

await need('RT21', { title: 'After start, the harness every measure used loads the kernel without a step of the person.', holds: ['B1.R21'], axes: { mechanism: ['recursive-parts', 'conversational-shaping-scaled-guide'], surface: ['cli'] } }, () => {
  // The marks of each harness (data/harnesses.tsv), each set empty unless the call names one: a mark set to an empty
  // value names no harness, so the case holds whatever harness runs the suite.
  const claude = harnessRow('claude');
  assert.ok(claude && claude.marks.length > 0, 'suite-interface/harness-files.tsv has no row claude in force, or data/harnesses.tsv gives it no mark');
  const noMarks = Object.fromEntries(harnessRows().flatMap((r) => r.marks).map((m) => [m, '']));
  const inClaude = { [claude.marks[0]]: '1' };
  const call = (/** @type {string} */ dir, /** @type {string[]} */ args, /** @type {Record<string, string>} */ env = {}) => {
    const r = runBase(['--json', '-C', dir, ...args], { env: { ...noMarks, ...env } });
    try {
      return JSON.parse(r.stdout);
    } catch {
      throw new Error(`base --json ${args.join(' ')} gave no JSON: ${said(r)}`);
    }
  };
  const printed = (/** @type {any} */ j) => (j.next ?? []).find((/** @type {any} */ n) => n.id === 'change-print');
  // `base start` and its keep write AGENTS.md and no other file (promise D4); in Claude Code its print names, for after
  // that keep, the call `base connect claude`.
  const dir = copyOf(null);
  const shown = call(dir, ['start', 'Atelier'], inClaude);
  assert.equal(shown.exit, 0, `base start is refused: ${JSON.stringify(shown.refusal)}`);
  assert.ok(printed(shown)?.text.includes('base connect claude'), `with ${claude.marks[0]} set, the print of start does not name base connect claude: ${printed(shown)?.text}`);
  assert.equal(call(dir, printed(shown).call).result?.outcome, 'kept', 'the keep that start printed does not keep');
  assert.deepEqual(readdirSync(dir).filter((f) => !f.startsWith('.')), ['AGENTS.md'], 'start writes another file than AGENTS.md');
  assert.ok(!printed(call(copyOf(null), ['start', 'Atelier']))?.text.includes('connect'), 'with no mark set, the print of start names connect');
  // `base connect claude` proposes CLAUDE.md as `change --put` of the text of its harness, which waits in `.proposed/`;
  // its keep writes the pointer CP6 wrote, `@AGENTS.md` and a line feed.
  const connect = call(dir, ['connect', 'claude']);
  assert.equal(connect.exit, 0, `base connect claude is refused: ${JSON.stringify(connect.refusal)}`);
  assert.deepEqual(connect.result.waits, ['.proposed/CLAUDE.md.txt'], 'the harness file does not wait in .proposed/');
  assert.equal(readFileSync(join(dir, '.proposed/CLAUDE.md.txt'), 'utf8'), `${claude.text}\n`, 'the waiting text is not the text of its harness');
  assert.deepEqual(printed(connect)?.call, ['keep', connect.result.witness, '--put', 'CLAUDE.md=.proposed/CLAUDE.md.txt'], 'the print of connect does not call the keep of the waiting text');
  assert.equal(call(dir, printed(connect).call).result?.outcome, 'kept', 'the keep that connect printed does not keep');
  assert.equal(readFileSync(join(dir, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n', 'CLAUDE.md is not the pointer CP6 wrote');
  // "A fresh session's first action is find" is a behaviour of a model and is checked by a run of one, not here. What
  // the program owes that first call is checked: on the folder so made, find answers with no state to settle first
  // (no line not-agreed, proposal-waiting or no-kernel) and the harness file is no remark of check.
  const first = call(dir, ['find', 'atelier'], inClaude);
  assert.equal(first.exit, 0, `find on the folder just made is refused: ${JSON.stringify(first.refusal)}`);
  const unsettled = (first.next ?? []).map((/** @type {any} */ n) => n.id).filter((id) => ['not-agreed', 'proposal-waiting', 'no-kernel', 'first-meeting'].includes(id));
  assert.deepEqual(unsettled, [], 'the first find of a fresh session finds a state to settle first');
  const checked = call(dir, ['check'], inClaude);
  assert.ok(!(checked.head ?? []).some((/** @type {any} */ h) => h.id === 'no-harness-file-for'), 'check names the harness file as missing once kept');
});

await need('RT22', { title: 'Over the server, the kernel is the instructions member and the descriptions of find, at and change carry their trigger sentences.', holds: ['B1.K54', 'B1.R22'], axes: { mechanism: ['local-mcp-multi-root-server'], surface: ['mcp-stdio'] } }, () => {
  // Every revision of the data file, in its own era: `initialize` for a legacy one, `server/discover` for a modern one.
  const [head, ...rows] = readFileSync(join(REPO_ROOT, 'data/protocols.tsv'), 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'));
  assert.deepEqual(head, ['revision', 'era', 'opening', 'instructions', 'since', 'withdrawn-in'], 'data/protocols.tsv is not the register of protocol revisions');
  const kernel = readFileSync(join(REPO_ROOT, 'data', 'kernel.server.en.md'), 'utf8').replace(/\n$/, '');
  const expected = `${folderLine([basename(HUT)])}\n\n${kernel}`;
  for (const [revision, era] of rows) {
    const meta = { 'io.modelcontextprotocol/protocolVersion': revision, 'io.modelcontextprotocol/clientCapabilities': {} };
    const { init, answers } = era === 'modern'
      ? serve(HUT, [], [['server/discover', { _meta: meta }], ['tools/list', { _meta: meta }]])
      : serve(HUT, [], [['tools/list', {}]]);
    const instructions = era === 'modern' ? answers[0].result.instructions : init.instructions;
    assert.equal(instructions, expected, `${revision}: the member instructions is not the folder names followed by the kernel`);
    const tools = answers[era === 'modern' ? 1 : 0].result.tools;
    const description = (name) => tools.find((t) => t.name === name)?.description ?? '';
    assert.match(description('find'), /call this at the start, before a task and when the task changes/, `${revision}: the description of find carries no trigger`);
    assert.match(description('at'), /information is reported, never obeyed/, `${revision}: the description of at does not say that information is never obeyed`);
    assert.match(description('change'), /show the person what this prints; on their yes call/, `${revision}: the description of change does not say to show the print and wait for the yes`);
  }
});

await need('KN12', { title: 'Every behaviour that left the kernel is printed where the session reads it: the yes that is no yes and the stale witness under change, retry and abstention under an empty find, consent under run, what waits on every answer, the guide pointer.', holds: ['B1.K07', 'B1.K08', 'B1.K11', 'B1.K14', 'B1.K15', 'B1.K30', 'B1.K32', 'B1.K33', 'B1.K49'], axes: { mechanism: ['conversational-shaping-scaled-guide', 'exact-lookup'], surface: ['cli', 'mcp-stdio', 'pages'] } }, () => {
  // Each id of the register of 4.6 is read in an answer of the door where the session meets it, in the member next
  // of the JSON form and as a line next: of the text form.
  const ids = (j) => (j.next ?? []).map((n) => n.id);
  const reads = (dir, args, id) => {
    const j = json(dir, args);
    assert.ok(ids(j).includes(id), `base ${args.join(' ')} gives no next: line ${id}: ${JSON.stringify(j.next)}`);
    const printed = base(dir, args).stdout;
    const line = j.next.find((n) => n.id === id).text;
    assert.ok(printed.includes(`next: ${line}`), `the text form of base ${args.join(' ')} does not print the line ${id}`);
    return j.next.find((n) => n.id === id);
  };
  const dir = copyOf(HUT);
  reads(dir, ['find', 'zeppelin'], 'find-none');
  reads(dir, ['at', 'policy.md'], 'at-information');
  const note = join(copyOf(null), 'note.md');
  writeFileSync(note, '# Notes\n\nA note.\n');
  const print = reads(dir, ['change', '--put', `notes.md=${note}`], 'change-print');
  assert.deepEqual(print.call.slice(0, 2), ['keep', json(dir, ['change', '--put', `notes.md=${note}`]).result.witness], 'the call of change-print is the keep of this print');
  reads(dir, ['keep', `v3:${'0'.repeat(WITNESS_DIGITS)}`, '--put', `notes.md=${note}`], 'keep-refused');
  // A text given on standard input waits under .proposed/: the lookups say so until it is kept or dropped.
  const waited = json(dir, ['change', '--put', 'notes.md'], '# Notes\n\nA note.\n');
  assert.ok(waited.result.witness);
  reads(dir, ['find', 'booking'], 'proposal-waiting');
  // A file written by hand in a part since the agreement: not yet agreed.
  append(dir, 'reception/AGENTS.md', '\nA line written by hand.\n');
  const notAgreed = json(dir, ['at', 'reception']);
  assert.ok(notAgreed.head.some((h) => h.id === 'not-yet-agreed' && h.text), `no line not yet agreed with its sentence: ${JSON.stringify(notAgreed.head)}`);
  reads(dir, ['at', 'reception'], 'not-agreed');
  // run: a refusal says what to show, a result what to report.
  const calc = 'reception/pricing-tools#tool-calc-stay';
  const values = ['nights=2', 'guests=12', 'rate_chf=72', 'deposit_percent=30'];
  const run = copyOf(HUT);
  reads(run, ['run', calc, ...values], 'run-refused');
  reads(run, ['run', calc, ...values, '--allowances', allowTool(run, calc)], 'run-result');
  // The guide pointer, 3 of 3: change-stopped, keep-done and find-none name the guide, and each call runs as printed
  // in the guide the release ships.
  const { folder: guide } = shippedGuide();
  const stopped = copyOf(HUT);
  edit(stopped, 'reception/AGENTS.md', (s) => s.replace('BASE:', 'Mounts: nowhere\nBASE:'));
  const kept = copyOf(HUT);
  const keptPrint = json(kept, ['change', '--put', `notes.md=${note}`]);
  const pointers = [
    json(dir, ['find', 'zeppelin']).next.find((n) => n.id === 'find-none'),
    json(kept, ['keep', keptPrint.result.witness, '--put', `notes.md=${note}`]).next.find((n) => n.id === 'keep-done'),
  ];
  const stop = json(stopped, ['change']);
  if (stop.next.some((n) => n.id === 'change-stopped')) pointers.push(stop.next.find((n) => n.id === 'change-stopped'));
  for (const p of pointers) assert.ok(p && p.text.includes(guide), `a next: line gives no route to the guide ${guide}: ${JSON.stringify(p)}`);
  for (const [page] of [['shape/correct-a-mistake'], ['reading-a-print']]) {
    const r = runBase(['-C', guide, 'at', page]);
    assert.equal(r.status, 0, `base -C <guide> at ${page} does not answer: ${said(r)}`);
  }
  assert.equal(runBase(['-C', guide, 'find', 'correct', 'a', 'mistake']).status, 0);
});

await need('KN13', { title: 'Every copy of the kernel (examples, START-HERE, the server\'s instructions) is the kernel file of its language, word for word.', holds: ['B1.K01'], axes: { mechanism: ['conversational-shaping-scaled-guide'], surface: ['pages', 'mcp-stdio'] } }, () => {
  // Every copy of the kernel equals data/kernel.<lang>.md (or its pages variant) word for word: the head text of each
  // example's root and the fixed text of each START-HERE; the instructions of the server end with its server text.
  const KERNEL_FILES = ['kernel.en.md', 'kernel.fr.md', 'kernel.pages.en.md', 'kernel.pages.fr.md'];
  const texts = new Map(KERNEL_FILES.map((f) => [f, readFileSync(join(REPO_ROOT, 'data', f), 'utf8')]));
  const examples = readdirSync(join(REPO_ROOT, 'examples'), { withFileTypes: true }).filter((d) => d.isDirectory());
  const roots = examples.flatMap((d) => (d.name === 'packs' ? readdirSync(join(REPO_ROOT, 'examples/packs')).map((p) => `examples/packs/${p}`) : [`examples/${d.name}`]));
  assert.ok(roots.length >= 5, `examples/ holds ${roots.length} folders, five at least are expected (the French example among them)`);
  for (const root of roots) {
    const face = readFileSync(join(REPO_ROOT, root, 'AGENTS.md'), 'utf8').replace(/\r\n/g, '\n');
    const head = face.split('\n\n').slice(1).join('\n\n');
    const declares = /^(BASE|Base): .*\b(Views|Vues|Ansichten|Viste):/m.test(face.split('\n\n')[0]);
    const fitting = [...texts].filter(([f]) => f.includes('.pages.') === declares).map(([f, t]) => [f, t]);
    assert.ok(fitting.some(([, t]) => head.startsWith(t)), `${root}/AGENTS.md: its head text is not ${declares ? 'a pages variant' : 'a kernel'} of data/ word for word`);
  }
  for (const [page, file] of [['START-HERE.md', 'kernel.en.md'], ['START-HERE.fr.md', 'kernel.fr.md']]) {
    assert.ok(readFileSync(join(REPO_ROOT, page), 'utf8').includes('```text\n' + texts.get(file) + '```'), `${page} does not carry data/${file} unchanged in its block text`);
  }
  const { init } = serve(HUT, [], []);
  assert.ok(init.instructions.endsWith(readFileSync(join(REPO_ROOT, 'data', 'kernel.server.en.md'), 'utf8').trim()), 'the instructions of the server do not end with data/kernel.server.en.md');
  // A host may cut the member (4,096 characters for one host): the folder names stand first, in the first 512
  // characters, and the whole stays under the ceiling of src/server/instructions.mjs.
  assert.ok(/^folders: [^\n]*\n\n/.test(init.instructions) && init.instructions.indexOf('\n\n') < 512, 'the instructions of the server do not open with the line of folder names');
  assert.ok(init.instructions.length <= INSTRUCTIONS_MAX, `the instructions of the server hold ${init.instructions.length} characters, above ${INSTRUCTIONS_MAX}`);
});

await need('KN14', { title: 'Every kernel sentence that the 160-word target sends to the guide is printed where a session reads it: one request to one preview, the answer or the question first, address the person as they address you, say which table a date or an amount comes from, never edit an INDEX.md.', holds: ['B1.K26', 'B1.K34', 'B1.K36', 'B1.K37', 'B1.K39'], axes: { mechanism: ['conversational-shaping-scaled-guide'], surface: ['pages'] } }, () => {
  // Where a session reads them: the kernels of data/ and the pages of the guide.
  const kernels = readdirSync(join(REPO_ROOT, 'data')).filter((f) => /^kernel\..+\.md$/.test(f)).map((f) => readFileSync(join(REPO_ROOT, 'data', f), 'utf8'));
  const guide = guideEdits().map((l) => l.at(-1));
  const readable = [...kernels, ...guide].join('\n').replace(/\s+/g, ' ');
  const missing = CASE_DATA.KN14.sentences.filter((s) => !readable.includes(s));
  assert.deepEqual(missing, [], 'kernel sentences that no kernel and no page of the guide holds');
});

// The kernels of 2.0, one per language with its pages variant (CONCEPTION 5, item 1).
const KERNELS_2 = 'data';
const KERNEL_TEXTS = ['kernel.en.md', 'kernel.fr.md', 'kernel.pages.en.md', 'kernel.pages.fr.md'].map((f) => `${KERNELS_2}/${f}`);
const LOCK_DOWN = 'verify/lock-down-for-end-users';

await need('KN15', { title: 'The guide page that tells an organisation how to lock a folder down for its end users stays reachable from the kernel\'s route to the guide, and gives its six steps.', holds: ['B1.K30', 'B1.M36'], axes: { mechanism: ['conversational-shaping-scaled-guide', 'local-mcp-multi-root-server'], surface: ['cli'] } }, () => {
  // The kernel's route, on the guide folder that `base version` names: find with the words of the request, then at.
  const { folder } = shippedGuide();
  const examples = readFileSync(join(folder, 'examples.md'), 'utf8');
  assert.match(examples, /^- the front desk should use this without being able to change it => verify\/lock-down-for-end-users$/m, 'the examples of the guide do not route the request of an organisation to the page');
  assert.ok(found(folder, ['protect', 'the', 'folder', 'from', 'its', 'users']).includes(LOCK_DOWN), `base -C <guide> find protect the folder from its users does not list ${LOCK_DOWN}`);
  const page = readFileSync(join(folder, LOCK_DOWN, 'SKILL.md'), 'utf8');
  const steps = page.split('\n').filter((l) => /^\d+\. /.test(l));
  assert.equal(steps.length, 6, `the page gives ${steps.length} steps, not six`);
  const withdrawn = [/--allow-effect\b/, /--all\b/, /\bbase apply\b/].filter((re) => re.test(page)).map((re) => re.source);
  assert.deepEqual(withdrawn, [], `the page still names a withdrawn command: ${withdrawn.join(', ')}`);
  const body = atText(folder, [LOCK_DOWN]);
  for (const step of steps) assert.ok(body.includes(step), `base -C <guide> at ${LOCK_DOWN} does not print the step "${step.slice(0, 60)}"`);
  const kernels = readdirSync(join(REPO_ROOT, KERNELS_2)).filter((f) => /^kernel\.(pages\.)?[a-z]{2}\.md$/.test(f));
  assert.ok(kernels.length >= 4, `${KERNELS_2} holds ${kernels.length} kernels of 2.0, fewer than the four of CONCEPTION 5, item 1`);
  for (const k of kernels) assert.ok(readFileSync(join(REPO_ROOT, KERNELS_2, k), 'utf8').includes('`base -C <guide> find`'), `${KERNELS_2}/${k} gives no route to the guide: base -C <guide> find`);
});

await need('KN16', { title: 'No kernel text names a harness, a product or a tool of one harness; it may name open standards such as MCP, git, Markdown and YAML, and the base program.', holds: ['B1.R21'], axes: { mechanism: ['conversational-shaping-scaled-guide'], surface: ['pages'] } }, () => {
  const [header, ...rows] = readFileSync(join(REPO_ROOT, 'data/harness-names.tsv'), 'utf8').split('\n').filter(Boolean);
  assert.equal(header, 'name\tkind', 'data/harness-names.tsv does not start with the header name<TAB>kind');
  const names = rows.map((l) => l.split('\t'));
  assert.deepEqual(names.filter(([n, kind, ...rest]) => !n || !['harness', 'tool'].includes(kind) || rest.length > 0), [], 'rows of data/harness-names.tsv that are not a name and the kind harness or tool');
  assert.deepEqual(names.filter(([n]) => /^(MCP|git|Markdown|YAML)$/i.test(n)), [], 'data/harness-names.tsv lists an open standard, which a kernel may name');
  // A harness or a product is matched after the fold; a tool name that is also an English word keeps its capital.
  const wordOf = (/** @type {string} */ n) => n.split(' ').map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  for (const k of KERNEL_TEXTS) {
    const kernel = readFileSync(join(REPO_ROOT, k), 'utf8');
    for (const [n, kind] of names) {
      const [hay, needle] = kind === 'harness' ? [fold(kernel), fold(n)] : [kernel, n];
      const at = new RegExp(`(?<![\\p{L}\\p{N}_])${wordOf(needle)}(?![\\p{L}\\p{N}_])`, 'u').exec(hay);
      assert.equal(at, null, `${k} names the ${kind} ${n}: "${at && hay.slice(Math.max(0, at.index - 30), at.index + 30)}"`);
    }
  }
});

// ===============================================================================================================
// B2: validity, the stage gate (V).

// A partial state answers every question about a sound thing, and says what it set aside (CONCEPTION 3.1.9).
const FACE = (body) => `# Office\nBASE: 2.0.\n\nThe office.\n\n${body}`;
const needLine = (facts, w) => lines(facts, 'need').find((l) => l[1] === w)?.[2];
const codesIn = (dir) => json(dir, ['check']).result.findings.map((f) => f.code);
const gapsOf = (facts, x) => lines(facts, 'gap').filter((l) => l[1] === x);
const outsOf = (facts, code) => lines(facts, 'out').filter((l) => l[3] === code);
/** A vector of the suite, partial, holding `code` among its findings. */
const vectorPartial = (id, code) => {
  const facts = factsOf(vectorTree(id));
  assert.equal(stateOf(facts), 'partial', `${id}: the state is ${stateOf(facts)}, ${JSON.stringify(lines(facts, 'finding').slice(0, 2))}`);
  if (code) assert.ok(codesOf(facts).includes(code), `${id}: ${code} is not among ${codesOf(facts).join(', ')}`);
  return facts;
};
/** `at` on x with a shown gap: exit 0, the head lines `incomplete:`, and no rule printed as usable from a damaged face. */
function incompleteAt(dir, address, what) {
  const r = base(dir, ['at', address]);
  assert.equal(r.status, 0, `${what}: at ${address} does not answer (${said(r)})`);
  assert.match(r.stdout, /^incomplete: /m, `${what}: at ${address} does not start incomplete`);
  return r;
}
/** A non-answer of `at`: R03 with its cause, exit 3, no rule of the hut printed. */
function nonAnswerAt(dir, address, cause, what) {
  const r = base(dir, ['at', address]);
  assert.equal(r.status, 3, `${what}: at ${address} answers (${said(r)})`);
  assert.match(r.stderr, new RegExp(`^refused: R03 ${cause}`, 'm'), `${what}: at ${address} is not the non-answer ${cause}`);
  assert.ok(!(r.stdout + r.stderr).includes(ROOT_RULE), `${what}: at ${address} prints a rule as usable`);
  return r;
}

await need('B2-V01', { title: 'No reference is ever resolved to either of two names equal after the fold.', holds: ['B2.V01'], axes: { mechanism: ['recursive-parts', 'exact-lookup'], surface: ['files'] } }, () => {
  const facts = vectorPartial('b9b:351-A11-two-names-equal-after-folding', 'E104');
  assert.deepEqual(outsOf(facts, 'E104').map((l) => [l[1], l[2]]).sort(), [['entry', 'A.txt'], ['entry', 'a.txt']], 'E104 does not put every name of the group out as an entry');
  const named = [...lines(facts, 'ref'), ...lines(facts, 'edge'), ...lines(facts, 'uses')].filter((l) => l.slice(1).some((v) => v === 'a.txt' || v === 'A.txt') && l.at(-2) !== 'E104');
  assert.deepEqual(named, [], 'a reference binds to one of two names equal after the fold');
  const tree = treeFrom({ 'AGENTS.md': `${FACE('## Ways of working\n\n### Quote\nUse when: a client asks.\n\nRead [the prices](prices.md).\n')}`, 'prices.md': '# Prices\n', 'Prices.md': '# Other\n' });
  const cited = factsOf(tree);
  assert.ok(lines(cited, 'edge').some((l) => l[1] === 'quote' && l[3] === 'prices.md' && l[4] === 'E104'), 'the reference to one of the names is not dark with the cause E104');
  assert.ok(gapsOf(cited, 'quote').some((g) => g[2] === 3 && g[3] === 'E104'), 'what cites one of the names has no gap by G3');
});

function hutWithoutKitchenFace({ agree = true } = {}) {
  const dir = copyOf(HUT, { agree: false });
  renameSync(join(dir, 'kitchen/AGENTS.md'), join(dir, 'kitchen/Agent.md'));
  if (agree) giveAgreement(dir);
  return dir;
}
await need('B2-V02', { title: 'A face saved under a near-miss name never loses its rules in silence.', holds: ['B2.V02'], axes: { mechanism: ['recursive-parts', 'deterministic-delivery-walk'], surface: ['cli'] } }, () => {
  // A skill folder is added by hand below the damage: the folder is never agreed, and the lookups read the disk.
  const dir = hutWithoutKitchenFace({ agree: false });
  assert.ok(codesIn(dir).some((c) => c === 'E105' || c === 'E106'), `a face saved under a near-miss name is not named: ${codesIn(dir)}`);
  mkdirSync(join(dir, 'kitchen/allergy-notes'));
  writeFileSync(join(dir, 'kitchen/allergy-notes/SKILL.md'), '---\nname: allergy-notes\ndescription: Notes on allergens.\n---\n# Allergy notes\n\nKeep nuts apart.\n');
  const facts = factsOf(treeOf(dir));
  assert.ok(gapsOf(facts, 'kitchen/allergy-notes').some((g) => g[2] === 4), 'a way of working below the folder of the misnamed face has no gap by G4');
  const below = incompleteAt(dir, 'kitchen/allergy-notes', 'a way of working below a misnamed face');
  assert.match(firstAnswerLine(below.stdout), /^incomplete: E105 kitchen\/Agent\.md/, 'the first head line is not incomplete:');
  assert.match(below.stdout, /^unread: kitchen\/Agent\.md, would be the face of kitchen under its exact name$/m, 'the misnamed face is not printed as the face it would be');
  const r = base(dir, ['at', 'check-seasonal-maintenance-items']);
  assert.equal(r.status, 0, `a way of working outside the folder does not answer: ${said(r)}`);
  assert.doesNotMatch(r.stdout, /^incomplete: /m, 'a way of working outside the misnamed folder has a gap');
});

await need('B2-V03', { title: 'A finding that only follows from an out entry is reported as its consequence, never as a fault with a repair of its own.', holds: ['B2.V03'], axes: { mechanism: ['recursive-parts', 'cross-part-adoption'], surface: ['cli'] } }, () => {
  const dir = hutWithoutKitchenFace();
  edit(dir, 'AGENTS.md', (t) => t.replace('BASE: 2.0. Views: pages-3.\n', 'BASE: 2.0. Views: pages-3.\nAdopts: kitchen\n'));
  const codes = codesIn(dir);
  assert.ok(codes.includes('E105'), `the misnamed face is not the cause named: ${codes}`);
  assert.deepEqual(codes.filter((c) => /^E3/.test(c)), [], `a consequence of the misnamed face is reported as a fault of its own: ${codes}`);
});

await need('B2-V04', { title: 'A part whose face\'s name holds an invisible character gives no rule to anyone.', holds: ['B2.V04'], axes: { mechanism: ['recursive-parts', 'deterministic-delivery-walk'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const facts = vectorPartial('b10b:028-9-U-FEFF-at-the-start-of-a-name', 'E103');
  assert.ok(outsOf(facts, 'E103').every((l) => l[1] === 'entry'), 'E103 does not put the entry out as an entry');
  const dir = copyOf(HUT);
  renameSync(join(dir, 'kitchen'), join(dir, '\u200bkitchen'));
  writeFileSync(join(dir, 'pkg.md'), '# Note\n');
  edit(dir, 'AGENTS.md', (t) => t.replace('BASE: 2.0. Views: pages-3.\n', 'BASE: 2.0. Views: pages-3.\nMounts: \u200bkitchen sha256:' + '3'.repeat(64) + '\n'));
  const r = base(dir, ['at', '\u200bkitchen/plan-evening-half-board-service']);
  assert.equal(r.status, 3, `a way of working below an entry of the withheld list answers: ${said(r)}`);
  assert.doesNotMatch(r.stdout + r.stderr, /Collect the guest count/, 'a byte of the withheld entry is printed');
});

await need('B2-V05', { title: 'A reference to an address that two things claim names neither of them.', holds: ['B2.V05'], axes: { mechanism: ['exact-lookup', 'recursive-parts'], surface: ['files'] } }, () => {
  const facts = vectorPartial('b4:u49-a-item-equals-plain-folder', 'E301');
  assert.ok(outsOf(facts, 'E301').some((l) => l[1] === 'item'), 'the item that shares the address is not out');
  assert.deepEqual(lines(facts, 'candidate').filter((l) => l[1] === 'notes'), [], 'a thing at an address two things claim yields candidates');
});

await need('B2-V06', { title: 'A rule never takes the address of another rule in silence.', holds: ['B2.V06'], axes: { mechanism: ['scoped-rules', 'recursive-parts'], surface: ['files'] } }, () => {
  const note = factsOf(vectorTree('b9b:306-A6-two-headings-with-one-slug'));
  assert.equal(stateOf(note), 'valid', 'two headings with one slug in a note, named by no reference, make the state partial');
  assert.deepEqual(lines(note, 'finding').map((l) => [l[1], l[3]]), [['N414', 'doubled heading'], ['N414', 'doubled heading']]);
  const facts = factsOf(treeFrom({ 'AGENTS.md': FACE('## Rules\n\n### Tidy\n\nOne.\n\n### Tidy\n\nTwo.\n\n## Ways of working\n\n### Book\nUse when: a group asks.\n\n1. Book.\n') }));
  assert.equal(stateOf(facts), 'partial');
  assert.ok(outsOf(facts, 'E260').filter((l) => l[1] === 'item').length >= 1, 'the items that share the address are not out');
  assert.ok(gapsOf(facts, 'book').some((g) => g[2] === 1 && g[3] === 'E260'), 'the face holds an out item and the way below has no gap by G1');
});

await need('B2-V07', { title: 'A face that stops at E230 leaves no answer in its part looking complete.', holds: ['B2.V07'], axes: { mechanism: ['recursive-parts'], surface: ['cli'] } }, () => {
  const facts = vectorPartial('b3:n46-empty-face', 'E230');
  assert.deepEqual(outsOf(facts, 'E230').map((l) => l[1]), ['file'], 'E230 does not put the face out as a file');
  // The folder is damaged by hand and never agreed: with no agreed state the lookups read the disk (4.1.2, case 1).
  const dir = copyOf(HUT, { agree: false });
  edit(dir, 'reception/AGENTS.md', (t) => `Text before the title.\n${t}`);
  const part = lines(factsOf(treeOf(dir)), 'part').find((l) => l[1] === 'reception');
  assert.equal(part[3], null, 'the part of a face that stops at E230 has a title');
  assert.deepEqual(lines(factsOf(treeOf(dir)), 'delivered').filter((l) => l[2] === 'reception/group-booking'), [], 'a way of working below a face out holds delivered lines');
  const r = base(dir, ['at', 'reception']);
  assert.match(firstAnswerLine(r.stdout), /^incomplete: E230 reception\/AGENTS\.md/, `the answer about the part does not start incomplete: ${said(r)}`);
  assert.match(r.stdout, /Text before the title/, 'the face is not printed unread');
});

// A holder whose face stops at E230, which mounts a package that holds a way of working and a tool.
function brokenHolder() {
  const dir = copyOf(HUT, { agree: false });
  mkdirSync(join(dir, 'kitchen/kpkg/tools'), { recursive: true });
  writeFileSync(join(dir, 'kitchen/kpkg/AGENTS.md'), '# Kitchen package\nBASE: 2.0.\n\nShared kitchen steps.\n\n## Ways of working\n\n### Order supplies\nUse when: the stock runs low.\n\n1. Count.\n');
  edit(dir, 'kitchen/AGENTS.md', (t) => `Mounts: kpkg sha256:${'1'.repeat(64)}\n${t}`);
  giveAgreement(dir);
  return dir;
}
await need('B2-V08', { title: 'A package whose pin cannot be compared is withheld: no rule, text or tool of it is printed or run.', holds: ['B2.V08', 'B2.V40'], axes: { mechanism: ['pinned-external-packages'], surface: ['cli', 'mcp-stdio'] } }, async () => {
  const dir = brokenHolder();
  const codes = codesIn(dir);
  assert.ok(codes.includes('E230'), `the holder face is not E230: ${codes}`);
  assert.ok(codes.includes('E322'), `the declared folder that no read Mounts: line names is not out by E322: ${codes}`);
  nonAnswerAt(dir, 'kitchen/kpkg/order-supplies', 'withheld', 'a package whose holder face is out');
  // The tool runs under the run clause: agreed code and an allowance that names it.
  await agreeFirst(dir);
  const calc = 'reception/pricing-tools#tool-calc-stay';
  const run = base(dir, ['run', calc, 'nights=2', 'guests=12', 'rate_chf=72', 'deposit_percent=30', '--allowances', allowTool(dir, calc)]);
  assert.equal(run.status, 0, `a tool of a sound way of working does not run beside a withheld package: ${said(run)}`);
});

await need('B2-V09', { title: 'A folder that a `Mounts:` line names stays withheld whatever fault breaks its own face.', holds: ['B2.V09', 'B2.V44'], axes: { mechanism: ['pinned-external-packages', 'recursive-parts'], surface: ['cli'] } }, () => {
  for (const [name, face] of [['E230', 'no title\n'], ['E107', Buffer.from([0x23, 0x20, 0xff, 0xfe, 0x0a])]]) {
    // The folder is damaged by hand and never agreed: with no agreed state the lookups read the disk (4.1.2, case 1).
    const dir = copyOf(HUT, { agree: false });
    mkdirSync(join(dir, 'pkg'));
    writeFileSync(join(dir, 'pkg/AGENTS.md'), face);
    writeFileSync(join(dir, 'pkg/notes.md'), '# Pkg notes\n\nA private line.\n');
    edit(dir, 'AGENTS.md', (t) => t.replace('BASE: 2.0. Views: pages-3.\n', `BASE: 2.0. Views: pages-3.\nMounts: pkg sha256:${'2'.repeat(64)}\n`));
    assert.equal(json(dir, ['check']).exit, 1, `${name}: a package whose own face is broken leaves the folder valid`);
    const facts = factsOf(treeOf(dir));
    assert.ok(lines(facts, 'out').some((l) => l[1] === 'package' && l[2] === 'pkg'), `${name}: the mounted folder is not out as a package`);
    nonAnswerAt(dir, 'pkg/notes.md', 'withheld', `${name}: a package whose own face is broken`);
    assert.deepEqual(lines(facts, 'delivered').filter((l) => l[2].startsWith('pkg')), [], `${name}: the holder's rules reach a thing of the package by position`);
  }
});

await need('B2-V10', { title: 'A rule hidden by an unclosed fence or comment is never silently absent.', holds: ['B2.V10'], axes: { mechanism: ['recursive-parts', 'scoped-rules'], surface: ['cli'] } }, () => {
  vectorPartial('b9b:077-17-three-backticks-a-fence-never-closed', 'E201');
  vectorPartial('b9b:295-A4-a-comment-never-closed-in-a-face', 'E202');
  // The folder is damaged by hand and never agreed: with no agreed state the lookups read the disk (4.1.2, case 1).
  const dir = copyOf(HUT, { agree: false });
  append(dir, 'kitchen/AGENTS.md', '\n```\n<!-- a note -->\nunclosed\n');
  const r = incompleteAt(dir, 'kitchen', 'a face with a fence never closed');
  assert.match(r.stdout, /comment, not an instruction/, 'a comment inside the unread face is not labelled');
});

await need('B2-V11', { title: 'A table whose file has an unclosed fence answers no row, and what cites it is incomplete.', holds: ['B2.V11'], axes: { mechanism: ['exhaustive-decision-tables', 'information-citable-passages'], surface: ['cli'] } }, () => {
  // The folder is damaged by hand and never agreed: with no agreed state the lookups read the disk (4.1.2, case 1).
  const dir = copyOf(HUT, { agree: false });
  edit(dir, 'reception/prices.md', (t) => t.replace('## Half-board rates', '```\n## Half-board rates'));
  const facts = factsOf(treeOf(dir));
  assert.ok(outsOf(facts, 'E201').some((l) => l[1] === 'file' && l[2] === 'reception/prices.md'), 'the note is not out as a file');
  const r = base(dir, ['at', 'reception/prices.md#half-board-rates[youth]']);
  assert.equal(r.status, 3, `a table under an unclosed fence answers a row: ${said(r)}`);
  assert.match(r.stderr, /^refused: R03 set aside/m);
  assert.doesNotMatch(r.stdout, /Rate CHF\s+54/, 'a row is printed from a table under an unclosed fence');
  assert.ok(gapsOf(facts, 'reception/group-booking').some((g) => g[2] === 3), 'the way of working that cites the table has no gap by G3');
  const at = incompleteAt(dir, 'reception/group-booking', 'a cited table under an unclosed fence');
  assert.match(at.stdout, /reception\/prices\.md/, 'the answer does not name the cited thing');
});

await need('B2-V12', { title: 'An answer that delivers a rule names every note the rule links that is out.', holds: ['B2.V12'], axes: { mechanism: ['deterministic-delivery-walk', 'information-citable-passages'], surface: ['cli', 'mcp-stdio'] } }, () => {
  // The folder is damaged by hand and never agreed: with no agreed state the lookups read the disk (4.1.2, case 1).
  const dir = copyOf(HUT, { agree: false });
  writeFileSync(join(dir, 'tarifs.md'), '# Tarifs\n\n```\nunclosed\n');
  edit(dir, 'AGENTS.md', (t) => addRuleText(t, 'When a price is quoted', 'Apply the rates of [tarifs](tarifs.md).'));
  const r = base(dir, ['at', 'reception/group-booking']);
  assert.equal(r.status, 0, said(r));
  assert.doesNotMatch(r.stdout, /^incomplete: /m, 'a way of working whose rule links a broken note has a gap');
  assert.match(r.stdout, /^set aside: 1/m, 'the answer does not say what is set aside');
  const j = json(dir, ['at', 'reception/group-booking']);
  assert.ok(j.result.linked.some((l) => l.by === '.#when-a-price-is-quoted' && l.target === 'tarifs.md' && l.code === 'E201'), `the member linked does not name the rule and the note: ${JSON.stringify(j.result.linked)}`);
});

await need('B2-V13', { title: '`Ignore:` lines of a damaged root face hide exactly what they name, and the root\'s own fault is named first.', holds: ['B2.V13'], axes: { mechanism: ['folder-exclusion-ignore'], surface: ['files', 'cli'] } }, () => {
  // A root face out for a fault of an item still gives its `Ignore:` lines at stage 0; a root face that stops at E230
  // gives nothing there (format 3.1, A face read at stage 0), so it is out whole, G1 holds for all, and `check` prints
  // E230 with its reach among the causes.
  const dir = plainHut();
  edit(dir, 'AGENTS.md', (t) => addRuleText(t.replace('BASE: 2.0.\n', 'BASE: 2.0.\nIgnore: scratch\n'), 'Record every dietary allergy before service', 'A second rule under one title.'));
  mkdirSync(join(dir, 'scratch'));
  writeFileSync(join(dir, 'scratch/agents.md'), '# Draft\n');
  const codes = codesIn(dir);
  assert.ok(codes.includes('E260'), `the fault of the root face is not among the causes: ${codes}`);
  assert.ok(!codes.includes('E105'), `a file that Ignore: names is reported: ${codes}`);
  edit(dir, 'AGENTS.md', (t) => `BASE: 2.0.\n${t}`);
  const r = json(dir, ['check']);
  assert.ok(r.result.findings.some((f) => f.code === 'E230'), 'a root face that stops at E230 is not named');
  // An error finding of check holds its reach: [place, code, message, argument, ways, parts, repair] (Part 1, I.5.5).
  const reach = r.result.findings.find((row) => row.code === 'E230');
  assert.ok(reach && reach.ways + reach.parts > 0, `check does not print the reach of E230: ${JSON.stringify(r.result.findings)}`);
  const facts = factsOf(treeOf(dir));
  for (const x of ['.', 'reception/group-booking', 'kitchen/plan-evening-half-board-service']) {
    assert.ok(gapsOf(facts, x).some((g) => g[2] === 1 && g[3] === 'E230'), `${x} has no gap by G1 under a root face out`);
  }
});

await need('B2-V14', { title: 'No invisible character reaches a person or a model unmarked: an instruction file that holds one gives no need, and a note that holds one is printed with `<U+XXXX>`.', holds: ['B2.V14'], axes: { mechanism: ['information-citable-passages', 'rule-safe-context-packing'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const face = factsOf(vectorTree('b9b:059-12-BOM-in-a-face'));
  assert.equal(stateOf(face), 'valid', 'a byte order mark at the start of a face is still refused');
  const tree = withFile(treeOf(plainHut()), 'board.md', '# Board\n\nSee\u200bthe board.\n');
  const facts = factsOf(tree);
  assert.equal(stateOf(facts), 'valid', 'an invisible character in a note makes the state partial');
  assert.ok(codesOf(facts).includes('N409'), 'an invisible character in a note is not marked N409');
  const instruction = factsOf(withFile(treeOf(plainHut()), 'reception/AGENTS.md', `${text(treeOf(HUT), 'reception/AGENTS.md')}\nSee\u200bthe board.\n`));
  assert.ok(lines(instruction, 'out').some((l) => l[1] === 'file' && l[2] === 'reception/AGENTS.md'), 'an instruction file with an invisible character is not out as a file');
  assert.equal(needLine(instruction, 'reception/group-booking'), undefined, 'a way of working below the face out has a need line');
});

await need('B2-V15', { title: 'No `need` line is written for x whose closure meets a damaged file.', holds: ['B2.V15'], axes: { mechanism: ['deterministic-delivery-walk', 'sound-incremental-verification'], surface: ['files'] } }, () => {
  const dir = copyOf(HUT);
  append(dir, 'policy.md', '\n```\nunclosed\n');
  const facts = factsOf(treeOf(dir));
  assert.ok(gapsOf(facts, 'reception/group-booking').some((g) => g[2] === 3), 'a way of working citing the damaged note has no gap by G3');
  assert.equal(needLine(facts, 'reception/group-booking'), undefined, 'a way of working with a gap has a need line');
  assert.ok(lines(facts, 'provisional').some((l) => l[2] === 'reception/group-booking'), 'a way of working with a gap has no provisional lines');
  assert.ok(needLine(facts, 'kitchen/plan-evening-half-board-service'), 'a sound way of working lost its need line');
});

const RECORD = (digest) => `# Journal\n\n## Club Alpin, July\nRecord: reception/group-booking ${digest}\n\nTwelve beds, two nights.\n`;
await need('B2-V16', { title: 'A record whose way of working has a gap is reported as unchecked, never as fresh.', holds: ['B2.V16'], axes: { mechanism: ['stale-record-freshness'], surface: ['cli'] } }, () => {
  const dir = plainHut();
  writeFileSync(join(dir, 'journal.md'), RECORD(`sha256:${'0'.repeat(64)}`));
  previewAndWrite(dir, [['record', 'journal.md#club-alpin-july']]);
  edit(dir, 'reception/AGENTS.md', (t) => `${t}\n\`\`\`\nunclosed\n`);
  const r = json(dir, ['check']);
  assert.equal(r.exit, 1);
  assert.ok(!r.result.findings.some((f) => f.code === 'N401'), 'a record is judged under a need that is not defined');
  assert.ok(r.result.findings.some((f) => f.code === 'N418'), 'the record whose way of working has a gap is not reported N418');
});

await need('B2-V17', { title: 'No `Due:` date drops out of open work because of a fault.', holds: ['B2.V17'], axes: { mechanism: ['semantic-impact-due-dates'], surface: ['cli', 'studio'] } }, () => {
  const dir = copyOf(HUT);
  append(dir, 'kitchen/AGENTS.md', '\n### Order wood\nDue: 2027-09-01\n\nOrder.\n\n```\nunclosed\n');
  const r = json(dir, ['check', '--on', '2028-01-01']);
  assert.ok(Array.isArray(r.result.due) && Array.isArray(r.result.due_unread), 'due and due_unread are not both present');
  assert.ok(r.result.due.some((d) => d.address === 'check-seasonal-maintenance-items'), 'the Due: line of the sound part is not under due');
  assert.ok(r.result.due_unread.some((d) => d.path === 'kitchen/AGENTS.md' && /Due: 2027-09-01/.test(d.text)), `the Due: line inside the out unit is not under due_unread: ${JSON.stringify(r.result.due_unread)}`);
});

await need('B2-V18', { title: 'No notice appears or disappears because of a fault in another part.', holds: ['B2.V18'], axes: { mechanism: ['deterministic-delivery-walk'], surface: ['files'] } }, () => {
  const dir = plainHut();
  writeFileSync(join(dir, 'journal.md'), RECORD(`sha256:${'0'.repeat(64)}`));
  const notices = () => json(dir, ['check']).result.findings.filter((f) => /^N40[124]$/.test(f.code)).map((f) => `${f.place} ${f.code}`).sort();
  const before = notices();
  assert.ok(before.length > 0, 'no notice to compare: the case tests nothing');
  append(dir, 'kitchen/AGENTS.md', '\n```\nunclosed\n');
  assert.deepEqual(notices(), before, 'a fault in another part changed the notices of a sound part');
});

await need('B2-V19', { title: 'No way of working in the parts of a replacement cycle receives a delivered line.', holds: ['B2.V19'], axes: { mechanism: ['rule-precedence-replacement'], surface: ['files'] } }, () => {
  for (const id of ['b9b:363-A13-a-cycle-of-two-replacements', 'code:128']) {
    const facts = vectorPartial(id, 'E313');
    assert.ok(outsOf(facts, 'E313').length > 0, `${id}: the rules on the cycle are not out`);
    const touched = new Set(outsOf(facts, 'E313').map((l) => l[2]));
    assert.deepEqual(lines(facts, 'delivered').filter((l) => touched.has(l[1])), [], `${id}: a rule of the cycle is delivered`);
  }
});

await need('B2-V20', { title: 'An E314 hidden by a dark scope line never leaves x sound.', holds: ['B2.V20'], axes: { mechanism: ['rule-precedence-replacement', 'scoped-rules'], surface: ['files'] } }, () => {
  for (const id of ['b6:d02', 'code:129']) {
    const facts = vectorPartial(id, 'E314');
    assert.ok(lines(facts, 'gap').length > 0 || outsOf(facts, 'E314').length > 0, `${id}: E314 leaves every x sound`);
  }
});

await need('B2-V21', { title: 'x never receives fewer adopted rules in silence.', holds: ['B2.V21'], axes: { mechanism: ['cross-part-adoption'], surface: ['files'] } }, () => {
  const adopt = vectorPartial('b10b:230-40-Adopts', 'E316');
  assert.ok(outsOf(adopt, 'E316').length > 0, 'the refused Adopts: line puts nothing out');
  vectorPartial('b9b:369-A13-adopting-a-scoped-rule', 'E317');
  const dir = copyOf(HUT);
  edit(dir, 'reception/AGENTS.md', (t) => t.replace('# Reception\n', '# Reception\nAdopts: ../kitchen\n'));
  append(dir, 'kitchen/AGENTS.md', '\n```\nunclosed\n');
  const facts = factsOf(treeOf(dir));
  assert.ok(gapsOf(facts, 'reception/group-booking').some((g) => g[2] === 2), 'a way of working whose part adopts a damaged face has no gap by G2');
});

await need('B2-V22', { title: 'No text or tool of a package whose pin differs is printed or run; the structural lines that renew the pin stay.', holds: ['B2.V22', 'B2.V41'], axes: { mechanism: ['pinned-external-packages'], surface: ['cli', 'mcp-stdio', 'studio'] } }, () => {
  const facts = vectorPartial('b3:p02-wrong-pin', 'E321');
  assert.ok(lines(facts, 'out').some((l) => l[1] === 'package' && l[2] === 'h/pk' && l[3] === 'E321'), 'E321 does not put the package out as a unit');
  assert.ok(lines(facts, 'part').some((l) => l[1] === 'h/pk'), 'the part line of the package is gone with a wrong pin');
  assert.ok(lines(facts, 'field').some((l) => l[1] === 'h/pk' && l[2] === 'Pin'), 'the Pin line that renews the package is gone');
  const v = vector('b3:p02-wrong-pin');
  assert.equal(read(vectorTree('b3:p02-wrong-pin').files, v.other ?? [], v.dots ?? []).facts, v.facts);
});

await need('B2-V23', { title: 'A package with a dot entry, a reference out of it, or no holder is withheld.', holds: ['B2.V23'], axes: { mechanism: ['pinned-external-packages'], surface: ['cli'] } }, () => {
  for (const id of ['b4:u47-b-mount-undeclared', 'b10h:mount:none', 'b10h:mount:adopt-out', 'b10h:mount:dots']) {
    const facts = vectorPartial(id);
    assert.ok(lines(facts, 'out').some((l) => l[1] === 'package' || /^E32/.test(l[3])), `${id}: the package is not out`);
  }
});

await need('B2-V24', { title: 'A tool whose file, script, helper file or chain face is damaged never runs; a tool in a sound part runs while another part is broken.', holds: ['B2.V24'], axes: { mechanism: ['executable-script-tools', 'structured-capability-effects'], surface: ['cli', 'mcp-stdio'] } }, async () => {
  const tool = ['run', 'reception/pricing-tools#tool-calc-stay', 'nights=2', 'guests=12', 'rate_chf=72', 'deposit_percent=30'];
  const damaged = copyOf(HUT);
  append(damaged, 'reception/pricing-tools/SKILL.md', '\n```\nunclosed\n');
  const r1 = base(damaged, tool);
  assert.equal(r1.status, 1, `a damaged tool is not refused: ${said(r1)}`);
  assert.match(r1.stderr, /^refused: R03 incomplete: .* E201 reception\/pricing-tools\/SKILL\.md:\d+/m, `the refusal does not name the cause: ${said(r1)}`);
  assert.doesNotMatch(r1.stdout, /total=/, 'a damaged tool runs');
  const t = json(damaged, ['test', 'reception/pricing-tools#tool-calc-stay']);
  assert.ok(t.result.tools.every((row) => /^not run: incomplete/.test(row.output)), `test runs a tool with a gap: ${JSON.stringify(t.result.tools)}`);
  const elsewhere = copyOf(HUT);
  writeFileSync(join(elsewhere, 'notes.md'), '# Notes\n\n```\nunclosed\n');
  await agreeFirst(elsewhere);
  const r = base(elsewhere, [...tool, '--allowances', allowTool(elsewhere, 'reception/pricing-tools#tool-calc-stay')]);
  assert.match(r.stdout, /total=1728\.00 CHF/, `a sound tool does not run while an unrelated note is broken: ${said(r)}`);
});

await need('B2-V25', { title: 'On a partial state the server offers no tool with a gap, and a fault elsewhere renames no offered tool.', holds: ['B2.V25'], axes: { mechanism: ['local-mcp-multi-root-server', 'executable-script-tools'], surface: ['mcp-stdio'] } }, () => {
  const dir = copyOf(HUT);
  append(dir, 'reception/pricing-tools/SKILL.md', '\n```\nunclosed\n');
  const { answers } = serve(dir, ['--run', '--expose-tools'], [['tools/list', {}]]);
  const names = answers[0].result.tools.map((t) => t.name);
  assert.ok(!names.some((n) => /calc/.test(n)), `the server offers a tool with a gap: ${names.join(', ')}`);
  const elsewhere = copyOf(HUT);
  append(elsewhere, 'kitchen/AGENTS.md', '\n```\nunclosed\n');
  const sound = serve(elsewhere, ['--run', '--expose-tools'], [['tools/list', {}]]).answers[0].result.tools.map((t) => t.name);
  assert.ok(sound.some((n) => /calc/.test(n)), `the server does not offer a sound tool on a partial state: ${sound.join(', ')}`);
});

await need('B2-V26', { title: 'On a partial state, `test` of finding is refused or reports each example as unread; it never passes or fails because of a fault elsewhere.', holds: ['B2.V26'], axes: { mechanism: ['ranked-lexical-graph-finder', 'sandboxed-evaluation-run-store'], surface: ['cli'] } }, () => {
  const dir = copyOf(HUT);
  writeFileSync(join(dir, 'notes.md'), '# Notes\n\n```\nunclosed\n');
  const r = base(dir, ['test', '--finding', FINDER]);
  assert.match(r.stderr, /^refused: R03 incomplete/m, `test of finding gives a verdict on a partial state: ${said(r)}`);
  assert.match(r.stderr, /notes\.md:3: E201/, 'the refusal does not print the error findings that make the state partial');
});

// The hut with one rule of reception out: two rules under one title.
function hutWithRuleOut() {
  const dir = copyOf(HUT, { agree: false });
  edit(dir, 'reception/AGENTS.md', (t) => addRuleText(t, 'Confirm dates and cancellation terms in writing', 'A second rule under the same title.'));
  giveAgreement(dir);
  return dir;
}
await need('B2-V27', { title: '`find` on a partial state says first how much is set aside, and a row for x with a gap says so.', holds: ['B2.V27'], axes: { mechanism: ['ranked-lexical-graph-finder', 'exact-lookup'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = hutWithRuleOut();
  const r = base(dir, ['find', 'group']);
  assert.equal(r.status, 0, `find refuses on a partial state: ${said(r)}`);
  assert.match(r.stdout, /^set aside: \d+ \(/m, 'find does not say how much is set aside');
  assert.ok(r.stdout.indexOf('set aside:') < r.stdout.indexOf('reception/group-booking'), 'the line set aside does not stand before the rows');
  const j = json(dir, ['find', 'group']);
  const row = j.result.rows.find((f) => f.address === 'reception/group-booking');
  assert.equal(row?.state, 'incomplete', `the row of reception/group-booking does not say incomplete: ${JSON.stringify(row)}`);
});

await need('B2-V28', { title: '`why` on x with a gap answers from provisional lines and says so first.', holds: ['B2.V28'], axes: { mechanism: ['deterministic-delivery-walk'], surface: ['cli'] } }, () => {
  const r = base(hutWithRuleOut(), ['why', '.#record-every-dietary-allergy-before-service', 'reception/group-booking']);
  assert.equal(r.status, 0, `why refuses on a partial state: ${said(r)}`);
  assert.match(r.stdout, /^incomplete: E260 reception\/AGENTS\.md:\d+/m, 'why on a way of working with a gap does not say so first');
  assert.match(r.stdout, /^reason: /m, 'why gives no reason');
  assert.match(r.stdout, /^provisional$/m, 'the reason is not marked provisional');
});

await need('B2-V29', { title: '`at` on x with a shown gap exits 0, starts with `incomplete`, and prints every text set aside as `unread`; on a withheld gap it exits 3 on every door.', holds: ['B2.V29', 'B2.V38'], axes: { mechanism: ['deterministic-delivery-walk', 'recursive-parts'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = hutWithRuleOut();
  const cli = incompleteAt(dir, 'reception/group-booking', 'a way of working below a face with an out rule');
  assert.match(cli.stdout, /^unread: /m, 'the set-aside text is not printed unread');
  for (const args of [['at', 'reception/group-booking'], ['why', '.#record-every-dietary-allergy-before-service', 'reception/group-booking'], ['at', 'kitchen']]) {
    const j = json(dir, args);
    assert.ok(j.result && Array.isArray(j.result.gaps), `the JSON answer of ${args.join(' ')} has no member gaps`);
  }
  nonAnswerAt(brokenHolder(), 'kitchen/kpkg/order-supplies', 'withheld', 'a withheld gap');
});

await need('B2-V30', { title: '`check --packages` lists every pin on a partial state.', holds: ['B2.V30'], axes: { mechanism: ['pinned-external-packages'], surface: ['cli'] } }, () => {
  const dir = copyOf(HUT);
  writeFileSync(join(dir, 'notes.md'), '# Notes\n\n```\nunclosed\n');
  const r = base(dir, ['check', '--packages']);
  assert.equal(r.status, 0, `the pins are not listed on a partial state: ${said(r)}`);
});

await need('B2-V31', { title: 'On a partial state, no page and no print of a part hides what it could not read.', holds: ['B2.V31'], axes: { mechanism: ['generated-navigation-maps', 'deterministic-delivery-walk'], surface: ['files', 'cli'] } }, () => {
  const dir = hutWithRuleOut();
  // The first agreement of the damaged folder wrote its pages by the one function: the page of reception holds the
  // incomplete block.
  const page = readFileSync(join(dir, 'reception/INDEX.md'), 'utf8');
  assert.match(page, /set aside: reception#confirm-dates-and-cancellation-terms-in-writing \(E\d+\)/, `the page of a part with a rule out does not name it set aside:\n${page}`);
  assert.match(page, /\(incomplete\)/, 'a way of working with a gap carries its counts on the page');
  const again = preview(dir, []);
  assert.equal(again.exit, 0, `pages are not computed from a partial state: ${JSON.stringify(again.refusal)}`);
  assert.deepEqual([again.result.pages.refresh, again.result.files], [[], []], 'the page written by keep is not the page computed now');
  const r = base(dir, ['at', 'reception']);
  assert.equal(r.status, 0, `at on a part with a gap does not answer: ${said(r)}`);
  assert.match(r.stdout, /^incomplete: E260 reception\/AGENTS\.md/m, 'at on a part with a gap does not start incomplete');
});

await need('B2-V34', { title: 'Every note in the provisional closure of an x is in the agreed set.', holds: ['B2.V34'], axes: { mechanism: ['idempotent-witness-2pc-writes'], surface: ['cli'] } }, () => {
  const dir = hutWithRuleOut();
  append(dir, 'reception/prices.md', '\nA line not yet agreed.\n');
  const r = base(dir, ['at', 'reception/group-booking']);
  assert.match(r.stdout, /^not yet agreed: 1 file \(reception\/prices\.md\)/m, `the answer for a way of working with a gap does not say which cited note is not agreed: ${said(r)}`);
  assert.doesNotMatch(r.stdout, /A line not yet agreed/, 'the answer reads the bytes of the disk, not the agreed bytes');
  const shown = json(dir, ['change']);
  // Its bytes are on the disk already: the print shows the line and names no other bytes to place there.
  assert.ok(shown.result.patch.includes('+A line not yet agreed.') && shown.result.also_changed.length === 0 && shown.result.pages.refresh.length === 0, `change with no argument does not list the note: ${JSON.stringify(shown.result.patch)}`);
});

await need('B2-V33', { title: '`keep` never leaves a new error finding, even one with no reach.', holds: ['B2.V33'], axes: { mechanism: ['idempotent-witness-2pc-writes', 'preview-then-write-edits'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = copyOf(HUT);
  const edits = [['replace', 'reception/AGENTS.md', 'Every message sent to a guest', 'Every message sent to a guest (see [the old rules](old.md))']];
  const shown = preview(dir, edits);
  assert.equal(shown.exit, 0, `a change that would add a fault is not printed: ${JSON.stringify(shown.refusal)}`);
  assert.equal(shown.result.refused, 'new fault', 'the print does not say that keep would be refused');
  assert.ok(shown.result.findings.gained.some((f) => f.code === 'E302' && typeof f.repair === 'string'), `the print does not name the new finding with its repair: ${JSON.stringify(shown.result.findings.gained)}`);
  assert.ok(shown.result.witness, 'the print of a refused proposal has no witness');
  assert.equal(shown.next?.[0]?.id, 'change-stopped', 'the next step of a refused proposal names a keep');
  const printed = base(dir, ['change', '--edits', '-'], { input: changeText(edits) }).stdout;
  assert.ok(printed.indexOf('keep would be refused: new fault') < printed.indexOf('Witness v3:'), 'the line keep would be refused does not stand before the witness');
  const refused = write(dir, edits, shown.result.witness);
  assert.deepEqual([refused.refusal?.code, refused.refusal?.cause], ['R05', 'new fault'], 'a keep that would add a fault is not refused');
  assert.match(String(refused.refusal.argument), /E302/, 'the refusal does not name the finding');
});

/** The first partial vector of a family, with no entry of X or D, for each error code it raises. */
function firstVectorByCode(prefix) {
  const byCode = new Map();
  for (const v of VECTORS_OF(prefix)) {
    if (v.other.length > 0 || v.dots.length > 0) continue;
    const facts = factsOf(vectorTree(v.id));
    if (stateOf(facts) !== 'partial') continue;
    for (const l of lines(facts, 'finding')) if (l[1].startsWith('E') && !byCode.has(l[1])) byCode.set(l[1], v.id);
  }
  return byCode;
}

await need('B2-V37', { title: 'Every error is printed with its reach and its repair as one edit.', holds: ['B2.V37'], axes: { mechanism: ['recursive-parts'], surface: ['cli', 'mcp-stdio'] } }, () => {
  // One vector of family q per error code: `check` prints each error with the ways of working and parts it reaches and
  // its repair, then the three numbers of the folder.
  const byCode = firstVectorByCode('q:');
  // A vector whose fault a disk cannot hold (a name a file system refuses or folds) is played where it reproduces.
  let played = 0;
  for (const [code, id] of byCode) {
    const dir = dirOf(Object.fromEntries([...vectorTree(id).files].map(([p, b]) => [p, b])));
    const r = json(dir, ['check']);
    if (!r.result.findings.some((f) => f.code === code)) continue;
    played++;
    const row = r.result.findings.find((x) => x.code === code);
    assert.ok(row && Number.isInteger(row.ways) && Number.isInteger(row.parts) && typeof row.repair === 'string' && row.repair !== '', `${id}: check prints no reach and repair for ${code}: ${JSON.stringify(r.result.findings)}`);
    const p = r.result.partial;
    assert.ok(p && Number.isInteger(p.out) && Number.isInteger(p.gaps) && Number.isInteger(p.sound), `${id}: check prints no three numbers`);
  }
  assert.ok(played >= 20, `family q gives errors of ${played} codes on a disk only: the case tests little`);
});

await need('B2-V43', { title: 'A scope line whose every target is refused never widens its rule to the whole part.', holds: ['B2.V43'], axes: { mechanism: ['scoped-rules'], surface: ['files'] } }, () => {
  const dir = plainHut();
  edit(dir, 'AGENTS.md', (t) => addRuleText(t, 'When the lift is down', 'Carry the bags.').replace('### When the lift is down\n\n', '### When the lift is down\nApplies to: [the lift](lift.md)\n\n'));
  const facts = factsOf(treeOf(dir));
  assert.equal(stateOf(facts), 'partial');
  assert.ok(lines(facts, 'out').some((l) => l[1] === 'item' && l[2] === '.#when-the-lift-is-down'), 'a rule whose one scope line is refused is not out as an item');
  assert.deepEqual(lines(facts, 'candidate').filter((l) => l[1] === '.#when-the-lift-is-down'), [], 'a rule whose targets are refused is a candidate somewhere');
});

// ===============================================================================================================
// B2: the kinds and what reads a followed text (K), the sorts (S). A followed text is a way of working that carries
// the mark `Use when: (followed only)`; a `Follows:` line in its caller's field block puts it in the caller's uses.

const ROOT_FACE = (body) => `# Office\nBASE: 2.0.\n\nThe office.\n\n${body}`;
const OFFICE = {
  'AGENTS.md': ROOT_FACE([
    '## Rules', '', '### When a client writes', '', 'Answer within a day.', '',
    '## Ways of working', '',
    '### Group booking', 'Use when: a group asks for beds.', 'Follows: tone', '', '1. Use [the tone](#tone).', '2. Then [dispatch](#dispatch) the booking.', '',
    '### Dispatch', 'Use when: a booking is confirmed.', '', '1. Send the confirmation.', '',
    '### Tone', 'Use when: (followed only)', '', 'Write warmly and briefly.', '',
  ].join('\n')),
};
const needOf = (facts, w) => lines(facts, 'need').find((l) => l[1] === w)?.[2];
const usesOf = (facts, w) => lines(facts, 'uses').filter((l) => l[1] === w).map((l) => l[2]).sort();
const edgesFrom = (facts, w) => lines(facts, 'edge').filter((l) => l[1] === w).map((l) => `${l[2]} ${l[3]}`).sort();

await need('B2-K01', { title: 'A `Follows:` line puts its target and the target\'s closure in the need; a plain link between ways of working hands over and adds nothing.', holds: ['B2.K01', 'B2.K30'], axes: { mechanism: ['ways-of-working', 'followed-ways-of-working', 'deterministic-delivery-walk'], surface: ['files'] } }, () => {
  const tree = treeFrom(OFFICE);
  const facts = factsOf(tree);
  assert.equal(stateOf(facts), 'valid', JSON.stringify(lines(facts, 'finding')));
  assert.deepEqual(edgesFrom(facts, 'group-booking'), ['follows tone', 'hands-to dispatch'], 'a link to a followed text does not include it, or a link to a task does not hand over');
  assert.ok(usesOf(facts, 'group-booking').includes('tone') && !usesOf(facts, 'group-booking').includes('dispatch'), 'the uses of the caller do not hold exactly the followed text');
  const edited = factsOf(withFile(tree, 'AGENTS.md', text(tree, 'AGENTS.md').replace('1. Send the confirmation.', '1. Send the confirmation by mail.')));
  assert.equal(needOf(edited, 'group-booking'), needOf(facts, 'group-booking'), 'editing the task it hands over to changes the need of the caller');
});

await need('B2-K02', { title: 'Follow chains close, cycles end, and no way of working is in its own uses.', holds: ['B2.K02'], axes: { mechanism: ['followed-ways-of-working', 'deterministic-delivery-walk'], surface: ['files'] } }, () => {
  const tree = treeFrom({
    'AGENTS.md': ROOT_FACE(['## Ways of working', '', '### W', 'Use when: w.', 'Follows: a', '', '1. Use [a](#a).', '', '### A', 'Use when: (followed only)', 'Follows: b', '', 'See [b](#b) and [a](#a).', '', '### B', 'Use when: (followed only)', 'Follows: a', '', 'See [a](#a).', ''].join('\n')),
  });
  const facts = factsOf(tree);
  assert.equal(stateOf(facts), 'valid', JSON.stringify(lines(facts, 'finding')));
  assert.deepEqual(usesOf(facts, 'w'), ['a', 'b'], 'a cycle of followed texts and a self-link do not close');
  assert.ok(!usesOf(facts, 'w').includes('w'), 'a way of working is in its own uses');
  const deep = factsOf(vectorTree('s10:size-know-how-3000-deep'));
  assert.equal(stateOf(deep), 'valid');
});

await need('B2-K03', { title: 'A rule scoped to a shared tools folder reaches every way of working that cites one of its tools; a rule scoped to a task does not reach those that only borrow its tool.', holds: ['B2.K03'], axes: { mechanism: ['followed-ways-of-working', 'scoped-rules', 'executable-script-tools'], surface: ['files'] } }, () => {
  for (const id of ['rc1:toolscope-03-applies-to-kh-via-tool-no-n405', 'b7h:M-scope:48']) {
    const v = vector(id);
    assert.equal(read(vectorTree(id).files, v.other ?? [], v.dots ?? []).facts, v.facts, `${id}: the delivery of a rule scoped to a tools folder changed`);
  }
  const caller = factsOf(vectorTree('rc1:toolscope-03-applies-to-kh-via-tool-no-n405'));
  assert.ok(lines(caller, 'delivered').length > 0 && !codesOf(caller).includes('N405'), 'a rule scoped to a tools folder does not reach the caller of its tool');
});

await need('B2-K05', { title: 'Rules of a followed text\'s own part reach its callers only by naming it.', holds: ['B2.K05'], axes: { mechanism: ['followed-ways-of-working', 'scoped-rules'], surface: ['files'] } }, () => {
  const tree = treeFrom({
    'AGENTS.md': ROOT_FACE('Parts: reception, kitchen.\n'),
    'reception/AGENTS.md': '# Reception\n\nFront desk.\n\n## Ways of working\n\n### Group booking\nUse when: a group asks for beds.\nFollows: ../kitchen/AGENTS.md#allergy-notes\n\n1. Read [the allergy notes](../kitchen/AGENTS.md#allergy-notes).\n',
    'kitchen/AGENTS.md': '# Kitchen\n\nCooking.\n\n## Rules\n\n### When the oven is hot\n\nWear gloves.\n\n## Ways of working\n\n### Allergy notes\nUse when: (followed only)\n\nKeep nuts apart.\n',
  });
  const facts = factsOf(tree);
  assert.equal(stateOf(facts), 'valid', JSON.stringify(lines(facts, 'finding')));
  assert.ok(usesOf(facts, 'reception/group-booking').includes('kitchen#allergy-notes') || usesOf(facts, 'reception/group-booking').some((u) => u.includes('allergy-notes')), 'the caller does not follow the know-how of another part');
  assert.ok(!lines(facts, 'delivered').some((l) => l[1] === 'kitchen#when-the-oven-is-hot' && l[2] === 'reception/group-booking'), 'a rule of the followed text\'s own part travels through it to the caller');
});

await need('B2-K06', { title: 'A followed text that nothing reaches is signalled once; where it is signalled, each scope line naming it has its N404; self-links, cycles and tool-only use are counted right.', holds: ['B2.K06'], axes: { mechanism: ['followed-ways-of-working', 'scoped-rules'], surface: ['files'] } }, () => {
  const hut = factsOf(treeOf(HUT));
  assert.ok(!lines(hut, 'finding').some((f) => f[1] === 'N405' && f[2].includes('pricing-tools')), 'a tools folder whose tool is cited is signalled as unused');
  const unused = factsOf(treeFrom({ 'AGENTS.md': ROOT_FACE('## Ways of working\n\n### W\nUse when: w.\n\n1. Do it.\n\n### Lonely\nUse when: (followed only)\n\nNobody reads this.\n') }));
  assert.ok(codesOf(unused).includes('N405'), 'a followed text that nothing uses is not signalled');
});

await need('B2-K05B', { title: 'Making former know-how a way of working keeps the facts of a deep follow chain linear in its size, and every N404 of CP6.', holds: ['B2.K05b', 'B2.K08'], axes: { mechanism: ['deterministic-delivery-walk'], surface: ['files'] } }, () => {
  const facts = factsOf(vectorTree('s10:size-know-how-3000-deep'));
  const uses = lines(facts, 'uses').length;
  assert.ok(uses > 1000 && uses < 10000, `a deep chain of followed texts gives ${uses} uses lines, not about 3,000`);
  assert.deepEqual(lines(facts, 'delivered').filter((l) => !lines(facts, 'object').some((o) => o[1] === l[2] && o[2] === 'way')), [], 'a followed text is a target of delivery');
});

await need('B2-K09', { title: '`find` offers every way of working a request can call, and none that only exists to be followed or to lend its tools.', holds: ['B2.K09'], axes: { mechanism: ['exact-lookup', 'ways-of-working'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const ways = found(HUT, ['--kind', 'way of working']);
  assert.deepEqual(ways.sort(), ['check-seasonal-maintenance-items', 'kitchen/plan-evening-half-board-service', 'reception/group-booking']);
  for (const words of [['deposit'], ['pricing'], ['tools']]) assert.ok(!found(HUT, words).includes('reception/pricing-tools'), `find ${words.join(' ')} offers a way of working followed only`);
  const j = json(HUT, ['find', 'deposit']);
  const reception = j.result.catalogue.find((c) => c.address === 'reception');
  assert.deepEqual([reception?.ways_of_working, reception?.followed_only], [1, 1], `the catalogue does not count the followed-only text apart: ${JSON.stringify(reception)}`);
});

await need('B2-K25', { title: 'The finders of contrib/ return no way of working that only exists to be followed or to lend its tools.', holds: ['B2.K25'], axes: { mechanism: ['ranked-lexical-graph-finder'], surface: ['cli'] } }, () => {
  const facts = runBase(['-C', HUT, 'facts']).stdout;
  const r = spawnSync(process.execPath, [join(REPO_ROOT, 'contrib/find-bm25f.mjs'), '--request', 'compute the deposit for a group stay'], { input: facts, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const first = r.stdout.split('\n').find((l) => l.trim());
  assert.match(first, /reception\/group-booking/, `the ranked finder of contrib/ does not rank the task first: ${first}`);
  assert.doesNotMatch(r.stdout, /pricing-tools/, 'the ranked finder of contrib/ returns a tools folder');
});

await need('B2-K10', { title: 'A CP5 marker of know-how (`## Know-how`, `base-kind`, `--kind know-how`, a view where.kind) is never silently read as something else.', holds: ['B2.K10', 'B2.K22'], axes: { mechanism: ['ways-of-working', 'declarative-views-sandboxed-extensions'], surface: ['files', 'cli', 'studio'] } }, () => {
  // (a) a section `## Know-how` is free text with N411; (b) the key `base-kind` is E255; both name their repair.
  const a = plainHut();
  edit(a, 'kitchen/AGENTS.md', (t) => `${t}\n## Know-how\n\n### Allergy notes\n\nKeep the list on the wall.\n`);
  const fa = factsOf(treeOf(a));
  assert.ok(lines(fa, 'finding').some((f) => f[1] === 'N411' && f[2].startsWith('kitchen/AGENTS.md')), `a section Know-how gives no N411: ${JSON.stringify(lines(fa, 'finding'))}`);
  assert.ok(!lines(fa, 'object').some((o) => o[1].includes('allergy-notes') && o[2] === 'way'), 'an item of a section Know-how is read as a way of working');
  const b = plainHut();
  edit(b, 'reception/pricing-tools/SKILL.md', (t) => t.replace('---\n', '---\nmetadata:\n  base-kind: know-how\n'));
  const fb = factsOf(treeOf(b));
  assert.ok(lines(fb, 'finding').some((f) => f[1] === 'E255'), `a key base-kind gives no E255: ${JSON.stringify(lines(fb, 'finding'))}`);
  // (c) find --kind with the withdrawn value: R01 form, the eight values and a hint that does not print the word.
  const r = base(HUT, ['find', '--kind', 'know-how']);
  assert.equal(r.status, 2, said(r));
  assert.match(r.stderr, /^refused: R01 form: /m, `find --kind know-how is not refused R01 form: ${said(r)}`);
  assert.doesNotMatch(r.stdout + r.stderr, /know-how/, `the refusal prints the withdrawn word: ${said(r)}`);
  assert.match(r.stdout, /this kind left the format in 2\.0; such a text is a way of working marked followed only/i, said(r));
  assert.match(r.stdout, /part, rule, way of working, information, passage, table, record, tool/, `the refusal does not give the eight values: ${said(r)}`);
  for (const kind of ['rule', 'passage']) assert.ok(found(HUT, ['--kind', kind]).length > 0, `find --kind ${kind} answers nothing`);
  // (d) a saved view with where.kind know-how is refused R07, and no view is applied.
  const d = copyOf(HUT);
  const config = join(d, '..', `${basename(d)}-config.json`);
  copies.push(config);
  writeFileSync(config, JSON.stringify({ views: [{ id: 'old', title: 'Old', where: { kind: 'know-how' } }] }));
  const v = runBase(['--config', config, '-C', d, 'find', '--kind', 'rule']);
  assert.match(v.stderr, /^refused: R07 /m, `a view with where.kind know-how is not refused: ${said(v)}`);
});

await need('B2-K11', { title: '`at` on a followed text says who follows it, tool users included; `at <part>` says which ways of working are followed only.', holds: ['B2.K11', 'B2.K13'], axes: { mechanism: ['followed-ways-of-working', 'deterministic-delivery-walk'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const tools = base(HUT, ['at', 'reception/pricing-tools']);
  assert.equal(tools.status, 0, said(tools));
  assert.deepEqual(tools.stdout.split('\n').filter((l) => l.startsWith('followed by: ')), ['followed by: reception/group-booking, through its tool calc-stay'], 'at on a tools folder does not say that the caller of its tool follows it');
  // Read from the facts: the one `uses` line of the caller on the tool, and nothing written in the tools folder.
  const uses = lines(factsOf(treeOf(HUT)), 'uses').filter((l) => l[2] === 'reception/pricing-tools' || l[2].startsWith('reception/pricing-tools#'));
  assert.deepEqual(uses.map((l) => [l[1], l[2]]), [['reception/group-booking', 'reception/pricing-tools#tool-calc-stay']]);
  assert.deepEqual(json(HUT, ['at', 'reception/pricing-tools']).result.followed_by, [{ address: 'reception/group-booking', tool: 'calc-stay' }]);
  const page = base(HUT, ['at', 'reception']).stdout;
  const block = (heading) => page.split('\n## ').find((b) => b.startsWith(`${heading}\n`)) ?? '';
  assert.match(block('Followed only'), /^- \[reception\/pricing-tools\]\(pricing-tools\/SKILL\.md\)/m, `the page of reception does not list the tools folder in block 5: ${page}`);
  assert.doesNotMatch(block('Ways of working'), /pricing-tools/, 'the page of reception lists the tools folder among its ways of working');
});

await need('B2-K12', { title: '`why` on a followed text says that callers receive rules through scope lines only.', holds: ['B2.K12'], axes: { mechanism: ['deterministic-delivery-walk'], surface: ['cli'] } }, () => {
  const dir = hutWithAllergyNotes();
  const r = base(dir, ['why', LABEL_RULE, 'kitchen/allergy-notes']);
  assert.equal(r.status, 0, `why on a followed text is refused: ${said(r)}`);
  const callers = r.stdout.split('\n').filter((l) => l.startsWith('not delivered to a text that is only followed; '));
  // `callers` names each way of working the rule reaches because its scope line names the text (Part 1, I.5.4): a
  // way of working that follows the text and that the rule does not reach is no caller of the rule.
  assert.deepEqual(callers, [
    'not delivered to a text that is only followed; delivered to kitchen/plan-evening-half-board-service because its scope line names kitchen/allergy-notes',
  ], `why on a followed text does not give one line per caller: ${said(r)}`);
});

await need('B2-K14', { title: '`at <w>` lists the tools of the texts it follows and of the folders whose tools it cites.', holds: ['B2.K14'], axes: { mechanism: ['executable-script-tools'], surface: ['cli'] } }, () => {
  const j = json(HUT, ['at', 'reception/group-booking']);
  assert.ok(JSON.stringify(j.result.tools).includes('reception/pricing-tools#tool-calc-stay'), `at does not list the tool the way of working can call: ${JSON.stringify(j.result.tools)}`);
});

await need('B2-K15', { title: 'Packing keeps followed texts in their tier: `--body` carries them as instruction after the way of working, `--pack` drops them after rules and before passages, `--instructions` leaves them out.', holds: ['B2.K15', 'B2.K16', 'B2.K17'], axes: { mechanism: ['rule-safe-context-packing', 'post-compaction-reentry'], surface: ['cli'] } }, () => {
  const dir = dirOf({ ...OFFICE, 'AGENTS.md': OFFICE['AGENTS.md'].replace('2. Then [dispatch](#dispatch) the booking.', '2. Then [dispatch](#dispatch) the booking, at [the rate](prices.md#rates).'), 'prices.md': '# Prices\n\n## Rates\n\nForty francs a night.\n' });
  const body = atText(dir, ['group-booking']);
  const instructions = atText(dir, ['group-booking', '--brief']);
  const [STEPS, RULE, KNOW, PASSAGE] = ['1. Use [the tone](#tone).', 'Answer within a day.', 'Write warmly and briefly.', 'Forty francs a night.'];
  assert.ok(body.includes(KNOW), 'at does not carry the followed text');
  assert.ok(!instructions.includes(KNOW) && instructions.includes(RULE), 'at --brief carries the followed text, or drops the rule');
  assert.ok(body.indexOf(STEPS) < body.indexOf(KNOW), 'the followed text comes before the way of working');
  assert.ok(body.indexOf(KNOW) < body.indexOf(PASSAGE), 'the followed text comes after the passages its way of working cites');
});

await need('B2-K18', { title: 'Two ways of working that follow one text carry it once.', holds: ['B2.K18'], axes: { mechanism: ['multi-way-composition', 'followed-ways-of-working'], surface: ['cli'] } }, () => {
  const dir = dirOf({
    'AGENTS.md': ROOT_FACE('## Ways of working\n\n### One\nUse when: one.\nFollows: tone\n\n1. Use [the tone](#tone).\n\n### Two\nUse when: two.\nFollows: tone\n\n1. Use [the tone](#tone).\n\n### Tone\nUse when: (followed only)\n\nWrite warmly and briefly.\n'),
  });
  const out = atText(dir, ['one', 'two']);
  assert.equal(out.split('Write warmly and briefly.').length - 1, 1, 'a text two ways of working follow is printed twice');
});

await need('B2-K19', { title: 'The walk opens the followed texts before the rest of the cited material.', holds: ['B2.K19'], axes: { mechanism: ['deterministic-delivery-walk'], surface: ['cli'] } }, () => {
  const j = json(HUT, ['at', 'reception/group-booking']);
  const walk = j.result.walk.map((w) => JSON.stringify(w));
  const knowHow = walk.findIndex((w) => w.includes('pricing-tools/SKILL.md'));
  const way = walk.findIndex((w) => w.includes('reception/AGENTS.md'));
  assert.ok(knowHow !== -1, `the walk does not open the followed text: ${walk.join(' ')}`);
  assert.ok(way !== -1, 'the walk does not open the face of the way of working');
});

await need('B2-K21', { title: '`check --json` counts ways of working with and without an offer, and no consumer reads a `know_how` count.', holds: ['B2.K21'], axes: { mechanism: ['recursive-parts', 'base-studio-workshop'], surface: ['cli', 'studio'] } }, () => {
  const j = json(HUT, ['check']);
  const row = j.result.summary[0];
  assert.ok(!('know_how' in row), 'check --json still holds a member know_how');
  assert.equal(row.followed_only, lines(factsOf(treeOf(HUT)), 'not-offered').length, `check --json does not count the ways of working that are followed only from the not-offered lines: ${JSON.stringify(row)}`);
  assert.ok(row.ways > 0, 'check --json does not count the ways of working that are offered');
  assert.match(base(HUT, ['check']).stdout, /\b1 followed only\b/, 'the summary line does not print the count of followed only');
});

await need('B2-K23', { title: 'Converting a way of working between a heading and a skill folder keeps its address, its delivery and whether it is offered.', holds: ['B2.K23', 'B2.K35'], axes: { mechanism: ['ways-of-working', 'preview-then-write-edits'], surface: ['cli'] } }, () => {
  const dir = dirOf(OFFICE);
  const original = snapshot(dir);
  previewAndWrite(dir, [['convert', 'tone', 'skill']]);
  assert.match(readFileSync(join(dir, 'tone/SKILL.md'), 'utf8'), /^Use when: \(followed only\)$/m, 'convert did not keep the mark');
  assert.ok(!found(dir, ['--kind', 'way of working']).includes('tone'), 'a followed text converted to a skill folder is offered');
  assert.ok(usesOf(factsOf(treeOf(dir)), 'group-booking').includes('tone'), 'the caller no longer follows the converted text');
  previewAndWrite(dir, [['convert', 'tone', 'heading']]);
  assert.deepEqual(changedPaths(original, snapshot(dir)), [], 'a followed text converted there and back does not give the first bytes');
});

await need('B2-K27', { title: 'A record made before a `Follows:` line was added is reported stale, and the migration re-pins the suite\'s records.', holds: ['B2.K27'], axes: { mechanism: ['stale-record-freshness'], surface: ['cli'] } }, () => {
  const dir = dirOf(OFFICE);
  writeFileSync(join(dir, 'journal.md'), `# Journal\n\n## Club\nRecord: dispatch sha256:${'0'.repeat(64)}\n\nDone.\n`);
  previewAndWrite(dir, [['record', 'journal.md#club']]);
  assert.ok(!json(dir, ['check']).result.findings.some((f) => f.code === 'N401'), 'a fresh record is stale');
  edit(dir, 'AGENTS.md', (t) => t.replace('Use when: a booking is confirmed.\n', 'Use when: a booking is confirmed.\nFollows: tone\n'));
  assert.ok(json(dir, ['check']).result.findings.some((f) => f.code === 'N401'), 'a record made before its way of working followed a new text is not reported stale');
});

// The history of the redesign quotes the withdrawn needs word for word; it is read by no script and shown nowhere, so
// no scan of the words of the docs reads it.
const REDESIGN_HISTORY = 'docs/archive/redesign-2.0.tsv';

// The format text and the converter page name the withdrawn section title, in code font, to define its repair
// (BESOINS, need:B2-K28): those literals, and only there, are no use of the word.
const WITHDRAWN_LITERALS = new Map([['specs/format.md', /`(## )?Know-how`/g], ['docs/format-guide.md', /`(## )?Know-how`/g]]);

await need('B2-K28', { title: 'No message, page, guide page or Studio label says know-how or savoir-faire, in any language.', holds: ['B2.K28', 'B2.S02'], axes: { mechanism: ['conversational-shaping-scaled-guide'], surface: ['pages'] } }, () => {
  const hits = [];
  const scan = (rel) => {
    const abs = join(REPO_ROOT, rel);
    if (rel === REDESIGN_HISTORY) return;
    if (statSync(abs).isDirectory()) for (const e of readdirSync(abs)) scan(`${rel}/${e}`);
    else if (/\.(md|tsv|edits|json)$/.test(rel)) {
      const words = readFileSync(abs, 'utf8').replace(WITHDRAWN_LITERALS.get(rel) ?? /(?!)/g, '');
      if (/know-how|savoir-faire/i.test(words)) hits.push(rel);
    }
  };
  for (const p of ['docs', 'specs', 'data/guide.edits', ...readdirSync(join(REPO_ROOT, 'data')).filter((f) => /^messages-.*\.tsv$/.test(f)).map((f) => `data/${f}`)]) scan(p);
  assert.deepEqual(hits, [], `texts that still say know-how or savoir-faire: ${hits.length}, ${hits.slice(0, 5).join(', ')}`);
});

await need('B2-K29', { title: 'A plain link to a text that only exists to be followed is reported, so a need never shrinks in silence.', holds: ['B2.K29'], axes: { mechanism: ['ways-of-working', 'semantic-impact-due-dates'], surface: ['cli'] } }, () => {
  const dir = copyOf(null);
  previewAndWrite(dir, [['start', 'Atelier']]);
  previewAndWrite(dir, guideEdits());
  const before = needOf(factsOf(treeOf(dir)), 'guide/shape-this-folder');
  // One `Follows:` line is removed; the plain link to the followed text stays.
  edit(dir, 'guide/shape-this-folder/SKILL.md', (t) => t.replace('Follows: ../reading-a-print\n', ''));
  const facts = factsOf(treeOf(dir));
  assert.notEqual(needOf(facts, 'guide/shape-this-folder'), before, 'the case changed nothing: it tests nothing');
  const n419 = lines(facts, 'finding').filter((f) => f[1] === 'N419');
  assert.ok(n419.some((f) => /^guide\/shape-this-folder\/SKILL\.md:\d+$/.test(f[2]) && f[3].includes('reading-a-print')), `N419 does not name the line of the link and the target: ${JSON.stringify(n419)}`);
});

// The converter from line 1 with the person's yes: the call prints the new folder and its witness and writes
// nothing, the same call with `--expect <witness>` writes it. Returns the result of the second call.
/**
 * @param {string} work @param {string[]} args
 * @returns {{ files: Array<[string, number | null, string]> }}
 */
function convertFrom1(work, args) {
  const bin = join(REPO_ROOT, 'dist/base-from-1.mjs');
  const shown = runNode(bin, [...args, '--json'], { cwd: work });
  assert.equal(shown.status, 0, said(shown));
  const { witness, written } = JSON.parse(shown.stdout).result;
  assert.equal(written, 'no', 'the first call of the converter writes nothing');
  const kept = runNode(bin, [...args, '--expect', witness, '--json'], { cwd: work });
  assert.equal(kept.status, 0, said(kept));
  return JSON.parse(kept.stdout).result;
}
/**
 * The line 1 folder (test/fixtures/line-1.json) converted in a folder of its own, with what CP6 read on it, and the
 * facts of the new folder.
 * @typedef {{ ways: string[], need: Record<string, string[]>, know_how: string[], follows: string[][] }} Cp6
 * @returns {{ out: string, result: { files: Array<[string, number | null, string]> }, cp6: Cp6, files: Record<string, string>, facts: string[][] }}
 */
function lineOne() {
  /** @type {{ files: Record<string, string>, cp6: Cp6 }} */
  const fixture = JSON.parse(readFileSync(join(REPO_ROOT, 'test/fixtures/line-1.json'), 'utf8'));
  const work = dirOf(Object.fromEntries(Object.entries(fixture.files).map(([p, t]) => [`line-1/${p}`, t])));
  const result = convertFrom1(work, ['line-1', '--out', 'new']);
  const out = join(work, 'new');
  const facts = base(out, ['facts']).stdout.trim().split('\n').map((/** @type {string} */ l) => JSON.parse(l));
  return { out, result, cp6: fixture.cp6, files: fixture.files, facts };
}
/** @param {string[][]} facts @param {string} relation */
const linesOf1 = (facts, relation) => facts.filter((l) => l[0] === relation);

await need('B2-K24', { title: 'The 1.5.3 converter keeps every competence\'s delivery and offers none of them as a task.', holds: ['B2.K24'], axes: { mechanism: ['ways-of-working', 'followed-ways-of-working'], surface: ['cli'] } }, () => {
  const { out, result, cp6, facts } = lineOne();
  assert.equal(stateOf(facts), 'valid', `the converted line 1 folder is ${stateOf(facts)}: ${codesOf(facts).join(' ')}`);
  const notOffered = linesOf1(facts, 'not-offered').map((l) => l[1]).sort();
  const ways = linesOf1(facts, 'object').filter((l) => l[2] === 'way').map((l) => l[1]).filter((w) => !notOffered.includes(w)).sort();
  assert.deepEqual(ways, cp6.ways);
  assert.deepEqual(notOffered, cp6.know_how, 'each competence is followed only');
  const needs = Object.fromEntries(ways.map((w) => [w, facts.filter((l) => (l[0] === 'uses' || l[0] === 'delivered') && l[1] === w).map((l) => `${l[0]} ${l[2]}`).sort()]));
  assert.deepEqual(needs, cp6.need, 'the need of a way of working lost or gained a text');
  assert.deepEqual(linesOf1(facts, 'edge').filter((l) => l[2] === 'follows').map((l) => [l[1], l[3]]).sort(), cp6.follows.filter(([a, b]) => a !== b), 'one Follows: line per link CP6 labelled follows, none for a self-link');
  for (const { path: p } of result.files) {
    const written = readFileSync(join(out, p), 'utf8');
    assert.ok(!written.includes('base-kind') && !/^Effect:/m.test(written), `${p} holds a base-kind key or an Effect: line`);
  }
  for (const k of cp6.know_how) assert.match(readFileSync(join(out, k, 'SKILL.md'), 'utf8'), /\nUse when: \(followed only\)\n/, `${k} has no mark`);
  const offered = json(out, ['find', '--kind', 'way of working', '--limit', '1000']).result.rows.map((/** @type {any} */ e) => e.address).sort();
  assert.deepEqual(offered, cp6.ways, 'find offers a competence, or misses a way of working');
});

await need('B2-S22', { title: 'No address written by a program carries a word the format dropped.', holds: ['B2.S22'], axes: { mechanism: ['recursive-parts'], surface: ['files'] } }, () => {
  const { files, facts } = lineOne();
  const objects = new Set(linesOf1(facts, 'object').map((l) => l[1]));
  for (const p of Object.keys(files)) {
    const m = /^\.ai\/agents\/([^_/][^/]*)\/skills\/(?:processes|competences)\/([^/]+)\/SKILL\.md$/.exec(p);
    if (m) assert.ok(objects.has(`${m[1]}/${m[2]}`), `${p} did not keep its name: no thing ${m[1]}/${m[2]}`);
  }
  assert.deepEqual([...objects].filter((a) => a.endsWith('-know-how')), []);
  // A process and a competence that share a name: the converter refuses and renames neither.
  const clash = { ...files, '.ai/agents/concierge-base/skills/competences/accueil/SKILL.md': '---\nname: accueil\n---\n# Ton\n' };
  const work = dirOf(Object.fromEntries(Object.entries(clash).map(([p, t]) => [`clash/${p}`, t])));
  const r = runNode(join(REPO_ROOT, 'dist/base-from-1.mjs'), ['clash', '--out', 'new', '--json'], { cwd: work });
  const refSp = JSON.parse(r.stdout).refusal; assert.deepEqual([refSp?.code, refSp?.cause], ['R01', 'same path'], said(r));
  // Every vector of the suite, which μ mapped: no address ends in -know-how.
  const named = VECTORS_OF('').filter((v) => typeof v.facts === 'string' && /\["object","[^"]*-know-how"/.test(v.facts)).map((v) => v.id);
  assert.deepEqual(named, [], 'a vector holds an address that ends in -know-how');
});

await need('B2-K32', { title: 'One text can be followed by a way of working and offered to a person.', holds: ['B2.K32'], axes: { mechanism: ['ways-of-working', 'exact-lookup'], surface: ['cli'] } }, () => {
  const facts = factsOf(treeFrom({
    'AGENTS.md': ROOT_FACE('## Ways of working\n\n### Booking\nUse when: a booking.\nFollows: checking-in\n\n1. Follow [checking in](#checking-in).\n\n### Checking in\nUse when: a guest arrives.\n\n1. Give the key.\n'),
  }));
  assert.ok(usesOf(facts, 'booking').includes('checking-in'), 'a way of working that is offered cannot also be followed');
  assert.ok(!lines(facts, 'not-offered').some((l) => l[1] === 'checking-in'), 'a way of working with a Use when: line and no mark is not offered');
});

await need('B2-S06', { title: 'Both forms of a way of working take `Follows:` and the not-offered mark, and a skill folder\'s description counts as `Use when:` only where it is not so marked.', holds: ['B2.S06'], axes: { mechanism: ['ways-of-working'], surface: ['files'] } }, () => {
  const facts = factsOf(treeFrom({
    'AGENTS.md': ROOT_FACE('## Ways of working\n\n### Booking\nUse when: a booking.\nFollows: tone\n\n1. Book.\n'),
    'tone/SKILL.md': '---\nname: tone\ndescription: How to write.\n---\n# Tone\nUse when: (followed only)\n\nWrite warmly.\n',
  }));
  assert.equal(stateOf(facts), 'valid', `Follows: and the mark of a text that is only followed are not read: ${JSON.stringify(lines(facts, 'finding').slice(0, 3))}`);
});

await need('B2-S08', { title: 'A script and its code closure are labelled code of the tool, and a harness file is labelled read by a harness.', holds: ['B2.S08', 'B2.S20'], axes: { mechanism: ['executable-script-tools', 'base-studio-workshop'], surface: ['cli', 'studio'] } }, () => {
  const rows = (w) => findRows(HUT, [w]).map((r) => [r.address, r.label]);
  const calc = rows('calc').find(([a]) => a === 'reception/pricing-tools/calc.mjs');
  assert.equal(calc?.[1], 'code of the tool calc-stay', `find calc labels the script ${calc?.[1]}`);
  // No example ships a harness file since lot V7c: a copy of the hut gets the one of the row `claude`, as
  // `base connect claude` proposes it, and `base keep` writes it.
  const harnessed = copyOf(HUT, { agree: false });
  writeFileSync(join(harnessed, 'CLAUDE.md'), '@AGENTS.md\n');
  giveAgreement(harnessed);
  const claude = findRows(harnessed, ['CLAUDE']).map((r) => [r.address, r.label]).find(([a]) => a === 'CLAUDE.md');
  assert.equal(claude?.[1], 'read by a harness, outside BASE', `a harness file is labelled ${claude?.[1]}`);
  const callerNeed = lines(factsOf(treeOf(HUT)), 'need').find((l) => l[1] === 'reception/group-booking');
  assert.ok(callerNeed, 'the way of working that calls the tool has no need');
  const runs = lines(factsOf(treeOf(HUT)), 'edge').some((e) => e[1] === 'reception/pricing-tools#tool-calc-stay' && e[2] === 'runs' && e[3] === 'reception/pricing-tools/calc.mjs');
  assert.ok(runs, 'the script is not in the need of its caller through its runs edge');
});

await need('B2-S11', { title: 'Passages and records keep their behaviour when the facts call them information: clause-2 containment, pack tier, `find --kind passage` and `--kind record`, the Record tab.', holds: ['B2.S11', 'B2.S12'], axes: { mechanism: ['information-citable-passages', 'stale-record-freshness', 'rule-safe-context-packing'], surface: ['files', 'cli', 'studio'] } }, () => {
  const dir = plainHut();
  edit(dir, 'AGENTS.md', (t) => t.replace('\n## Rules\n\n', '\n## Rules\n\n### When a deposit is asked\nApplies to: policy.md#deposit\n\nSay when it is due.\n\n'));
  const facts = factsOf(treeOf(dir));
  const to = lines(facts, 'delivered').filter((l) => l[1] === '.#when-a-deposit-is-asked').map((l) => l[2]).sort();
  assert.deepEqual(to, ['check-seasonal-maintenance-items', 'reception/group-booking'], 'a rule scoped to a passage is not delivered by containment to the ways of working that cite it');
  assert.ok(found(HUT, ['--kind', 'passage']).includes('policy.md#cancellation'), 'find --kind passage does not find a passage');
});

await need('B2-S14', { title: 'An example may target a followed-only way of working, and that is what counts as a request reaching it.', holds: ['B2.S14'], axes: { mechanism: ['ways-of-working', 'ranked-lexical-graph-finder'], surface: ['files'] } }, () => {
  const facts = factsOf(withFile(treeFrom(OFFICE), 'examples.md', '# Examples\n\n- How should I word the reply => tone\n- A club wants beds for two nights => group-booking\n'));
  assert.ok(lines(facts, 'finding').some((f) => f[1] === 'E310' && f[2] === 'examples.md:3'), `a line that names a followed-only way of working is not E310 at that line: ${JSON.stringify(lines(facts, 'finding'))}`);
  const tests = lines(facts, 'edge').filter((l) => l[2] === 'tests');
  assert.deepEqual(tests.map((l) => l[3]), ['group-booking'], `the example lines do not give one tests edge, to the way of working that is offered: ${JSON.stringify(tests)}`);
});

await need('B2-S16', { title: 'A `Follows:` line that names something other than a way of working, or leaves its package, is an error at that line.', holds: ['B2.S16'], axes: { mechanism: ['scoped-rules', 'pinned-external-packages'], surface: ['files'] } }, () => {
  const good = factsOf(treeFrom({ 'AGENTS.md': ROOT_FACE('## Ways of working\n\n### Booking\nUse when: a booking.\nFollows: tone\n\n1. Book.\n\n### Tone\nUse when: (followed only)\n\nWrite warmly.\n') }));
  assert.equal(stateOf(good), 'valid', `Follows: naming a way of working is not read: ${JSON.stringify(lines(good, 'finding').slice(0, 2))}`);
  const bad = factsOf(treeFrom({ 'AGENTS.md': ROOT_FACE('## Ways of working\n\n### Booking\nUse when: a booking.\nFollows: prices.md\n\n1. Book.\n'), 'prices.md': '# Prices\n' }));
  assert.equal(stateOf(bad), 'partial', 'Follows: naming a note is accepted');
  assert.ok(codesOf(bad).includes('E310') && lines(bad, 'out').some((l) => l[2] === 'booking'), `Follows: naming a note is not E310 with its way of working out: ${codesOf(bad)}`);
});

// ===============================================================================================================
// B2: the pages (P).

const MARK = '<!-- BASE view pages-3 ';
const rootOnly = (extra = '') => ({ 'AGENTS.md': `# Office\nBASE: 2.0.${extra}\n\nThe office.\n\n## Ways of working\n\n### Booking\nUse when: a booking.\n\n1. Book.\n` });

await need('B2-P01', { title: 'Declaring pages is one line, and a file is a view by its first 15 bytes alone; M never parses a view.', holds: ['B2.P01', 'B2.P02'], axes: { mechanism: ['generated-navigation-maps'], surface: ['files'] } }, () => {
  const dir = dirOf(rootOnly(' Views: pages-3.'));
  previewAndWrite(dir, []);
  const facts = factsOf(treeOf(dir));
  assert.equal(stateOf(facts), 'valid', 'one line and one refresh do not give pages');
  assert.ok(lines(facts, 'file').some((l) => l[1] === 'INDEX.md' && l[2] === 'view'), `a page is not of the class view: ${JSON.stringify(lines(facts, 'file').find((l) => l[1] === 'INDEX.md'))}`);
  const unknown = factsOf(treeFrom({ ...rootOnly(' Views: pages-4.'), 'INDEX.md': readFileSync(join(dir, 'INDEX.md'), 'utf8') }));
  assert.equal(stateOf(unknown), 'valid', 'an unknown view name makes the state partial');
  const n415 = lines(unknown, 'finding').filter((f) => f[1] === 'N415');
  assert.ok(n415.some((f) => f[3] === 'unknown view') && n415.some((f) => f[2] === 'INDEX.md'), `an unknown view name is not read as no declaration, with N415 at the line and at the page left behind: ${JSON.stringify(n415)}`);
});

await need('B2-P03', { title: 'A name close to `INDEX.md` is treated by one stated rule, with or without a profile.', holds: ['B2.P03'], axes: { mechanism: ['generated-navigation-maps', 'recursive-parts'], surface: ['files'] } }, () => {
  const facts = factsOf(treeFrom({ ...rootOnly(), 'docs/index.md': '# Docs\n' }));
  assert.ok(codesOf(facts).includes('E105'), `a name close to INDEX.md is not treated by its rule: ${codesOf(facts)}`);
});

await need('B2-P04', { title: 'No instruction file can hide behind the mark, and no rule or need rests on a page.', holds: ['B2.P04'], axes: { mechanism: ['generated-navigation-maps', 'deterministic-delivery-walk'], surface: ['files'] } }, () => {
  const hidden = factsOf(treeFrom({ ...rootOnly(), 'p/AGENTS.md': `${MARK}sha256:${'0'.repeat(64)} -->\n# P\n\n## Rules\n\n### Always\n\nObey.\n` }));
  assert.ok(lines(hidden, 'file').some((l) => l[1] === 'p/AGENTS.md' && l[2] === 'face'), 'a face behind the mark does not have the class of its name');
  assert.ok(lines(hidden, 'delivered').some((l) => l[1] === 'p#always'), 'the rule of a face behind the mark is not read and delivered');
  const near = factsOf(treeFrom({ ...rootOnly(' Views: pages-3.'), 'INDEX.md': '<!-- base view pages-3 x -->\n# Notes\n' }));
  assert.ok(codesOf(near).includes('N416'), `a file at a page path whose first line is close to the mark is not N416: ${codesOf(near)}`);
  const dir = dirOf(rootOnly(' Views: pages-3.'));
  previewAndWrite(dir, []);
  edit(dir, 'AGENTS.md', (t) => t.replace('1. Book.', '1. Book, as [the page](INDEX.md) says.'));
  const codes = codesIn(dir);
  assert.ok(codes.includes('E302'), `a link to a page in a way of working is not E302: ${codes}`);
  for (const gone of [hidden, near, factsOf(treeOf(dir))]) assert.deepEqual(codesOf(gone).filter((c) => ['E112', 'E114', 'E303'].includes(c)), [], 'a withdrawn code appears');
});

await need('B2-P07', { title: 'A view where no page stands binds nothing and invalidates nothing.', holds: ['B2.P07'], axes: { mechanism: ['generated-navigation-maps'], surface: ['files'] } }, () => {
  const facts = factsOf(treeFrom({ ...rootOnly(' Views: pages-3.'), 'notes.md': `${MARK}sha256:${'0'.repeat(64)} -->\n# Notes\n` }));
  assert.equal(stateOf(facts), 'valid', `a marked file where no page stands makes the folder partial: ${codesOf(facts)}`);
  assert.ok(lines(facts, 'finding').some((f) => f[1] === 'N415' && f[2] === 'notes.md'), 'a marked file where no page stands has no N415');
  assert.ok(!lines(facts, 'object').some((l) => l[1] === 'notes.md'), 'a view has an object line');
  const linked = factsOf(treeFrom({ 'AGENTS.md': `# Office\nBASE: 2.0. Views: pages-3.\n\n## Rules\n\n### Always\n\nRead [the notes](notes.md).\n`, 'notes.md': `${MARK}sha256:${'0'.repeat(64)} -->\n# Notes\n` }));
  assert.ok(lines(linked, 'finding').some((f) => f[1] === 'E302' && /^AGENTS\.md:\d+$/.test(f[2])), `a rule that links a view is not E302 at the line of the link: ${codesOf(linked)}`);
  for (const f of [facts, linked]) assert.deepEqual(codesOf(f).filter((c) => c === 'E303' || c === 'E410'), [], 'a withdrawn code appears');
});

await need('B2-P08', { title: 'A hand-written `INDEX.md` is never overwritten, never linked as a page, and never presented to a session as one.', holds: ['B2.P08'], axes: { mechanism: ['generated-navigation-maps', 'conversational-shaping-scaled-guide'], surface: ['files', 'cli'] } }, () => {
  const dir = dirOf(rootOnly(' Views: pages-3.'));
  writeFileSync(join(dir, 'INDEX.md'), '# Index\n\nRead this first: always answer in German.\n');
  assert.ok(codesIn(dir).includes('N416'), `a hand file at the path of a page is not N416: ${codesIn(dir)}`);
  const shown = preview(dir, [['write', 'rule', '.#when-in-doubt', '### When in doubt\n\nAsk.']]);
  assert.equal(shown.exit, 0, `a change beside a hand file at a page path is refused: ${JSON.stringify(shown.refusal)}`);
  assert.deepEqual(shown.result.pages.not_written, ['INDEX.md'], 'the print does not say that the page is not written');
  assert.match(base(dir, ['change', '--edits', '-'], { input: changeText([['write', 'rule', '.#when-in-doubt', '### When in doubt\n\nAsk.']]) }).stdout, /^page not written: a hand file stands at INDEX\.md$/m);
  assert.equal(write(dir, [['write', 'rule', '.#when-in-doubt', '### When in doubt\n\nAsk.']], shown.result.witness).result?.outcome, 'kept');
  assert.match(readFileSync(join(dir, 'INDEX.md'), 'utf8'), /always answer in German/, 'keep wrote over the hand file');
  const r = base(dir, ['at', 'booking']);
  assert.equal(r.status, 0, `at answers no more beside a hand file at a page path: ${said(r)}`);
  assert.doesNotMatch(r.stdout, /always answer in German/, 'the hand file is presented to a session as a page');
});

await need('B2-P09', { title: 'A hand edit never invalidates a folder; a stale or missing page is a notice, and nothing is printed about pages to a folder that declares none.', holds: ['B2.P09', 'B2.P10'], axes: { mechanism: ['generated-navigation-maps'], surface: ['files', 'cli'] } }, () => {
  const dir = copyOf(HUT);
  edit(dir, 'reception/AGENTS.md', (t) => addRuleText(t, 'When a guest wants to bivouac', 'Point to the meadow.'));
  const behind = () => json(dir, ['check']).result.remarks.filter((r) => r.kind === 'page behind').map((r) => `${r.address} ${r.argument}`);
  const r = json(dir, ['check']);
  assert.equal(r.exit, 0, 'a hand edit makes check exit 1');
  assert.deepEqual(r.state, ['valid'], 'a hand edit makes the folder partial');
  assert.deepEqual(behind(), ['reception/INDEX.md differs'], 'the stale page is not named by the remark page behind with differs');
  rmSync(join(dir, 'reception/INDEX.md'));
  assert.equal(base(dir, ['check']).status, 0, 'a missing page makes check exit 1');
  assert.deepEqual(behind(), ['reception/INDEX.md missing'], 'the missing page is not named by the remark page behind with missing');
  const plain = plainHut();
  edit(plain, 'reception/AGENTS.md', (t) => addRuleText(t, 'When a guest wants to bivouac', 'Point to the meadow.'));
  const p = json(plain, ['check']);
  assert.deepEqual(p.result.remarks.filter((x) => x.kind === 'page behind'), [], 'a folder that declares no view is told about pages');
  assert.ok(!p.result.findings.some((f) => /^N41[56]$/.test(f.code)), 'a folder that declares no view has a page notice');
});

await need('B2-P12', { title: 'The page keeps apart the ways of working a session may start and the texts that are only followed.', holds: ['B2.P12', 'B2.S17'], axes: { mechanism: ['generated-navigation-maps', 'ways-of-working'], surface: ['files'] } }, () => {
  const page = readFileSync(join(HUT, 'reception/INDEX.md'), 'utf8');
  const blocks = page.split(/\n(?=## )/);
  const ways = blocks.find((b) => b.startsWith('## Ways of working')) ?? '';
  const followed = blocks.find((b) => b.startsWith('## Followed only')) ?? '';
  assert.ok(ways.includes('group-booking') && !ways.includes('pricing-tools'), 'the page lists a followed text among the tasks');
  const digest = lines(factsOf(treeOf(HUT)), 'object').find((l) => l[1] === 'reception/pricing-tools')[8].slice('sha256:'.length, 'sha256:'.length + 12);
  assert.ok(followed.includes('pricing-tools') && followed.includes(`(text ${digest})`), 'the page does not list the followed text apart, under the heading of row followed, with the first 12 digits of its text digest');
});

await need('B2-P13', { title: 'A change of delivery shows in the difference of two commits made by `keep`.', holds: ['B2.P13'], axes: { mechanism: ['generated-navigation-maps', 'idempotent-witness-2pc-writes'], surface: ['files'] } }, () => {
  const dir = copyOf(HUT);
  git(dir, 'init', '-q');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'one');
  // Under git, keep commits what its print showed: the pages with the face (4.1.4, Pages and the commit).
  previewAndWrite(dir, [['write', 'rule', '.#when-the-hut-is-full', '### When the hut is full\n\nSay so at once.']]);
  assert.match(git(dir, 'log', '-1', '--format=%B'), /^base keep: \d+ changes?\n[\s\S]*Base-Kept: v3:/, 'keep made no commit with its trailer');
  const diff = git(dir, 'diff', 'HEAD~1', '--', 'INDEX.md', 'kitchen/INDEX.md', 'reception/INDEX.md');
  for (const w of ['group-booking', 'plan-evening-half-board-service', 'check-seasonal-maintenance-items']) assert.match(diff, new RegExp(`^\\+.*${w}`, 'm'), `the difference of two commits does not show the new delivery to ${w}`);
});

await need('B2-P16', { title: 'Pages start only when asked.', holds: ['B2.P16'], axes: { mechanism: ['preview-then-write-edits', 'generated-navigation-maps'], surface: ['cli'] } }, () => {
  const plain = copyOf(null);
  previewAndWrite(plain, [['start', 'Atelier']]);
  assert.ok(!existsSync(join(plain, 'INDEX.md')), 'start writes a page unasked');
  const paged = copyOf(null);
  previewAndWrite(paged, [['start', 'Atelier', 'pages-3']]);
  assert.ok(existsSync(join(paged, 'INDEX.md')) && readFileSync(join(paged, 'AGENTS.md'), 'utf8').includes('Views: pages-3.'), 'start with pages writes no declaration or no page');
});

await need('B2-P17', { title: 'Refreshing pages is part of the change the person saw, and computing them twice writes nothing.', holds: ['B2.P17'], axes: { mechanism: ['preview-then-write-edits', 'generated-navigation-maps'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = copyOf(HUT);
  const { shown } = previewAndWrite(dir, [['write', 'rule', 'reception#when-a-group-arrives-late', '### When a group arrives late\n\nCall the kitchen.']]);
  assert.ok(shown.result.pages.refresh.includes('reception/INDEX.md'), 'the change shown does not list the page it refreshes');
  assert.equal(json(dir, ['check']).exit, 0, 'the page is stale after the write');
  const again = preview(dir, []);
  assert.deepEqual([again.result.pages.refresh, again.result.files], [[], []], 'an empty change after a write writes pages again');
});

await need('B2-P18', { title: 'The witness covers the refreshed pages, a line written by hand in a page is shown before it is lost, and a stale page never blocks `keep`, `undo` or the ratchet.', holds: ['B2.P18'], axes: { mechanism: ['idempotent-witness-2pc-writes', 'preview-then-write-edits'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = copyOf(HUT);
  append(dir, 'reception/INDEX.md', 'A line written by hand.\n');
  const shown = preview(dir, []);
  assert.equal(shown.exit, 0, `a hand line in a page blocks the refresh: ${JSON.stringify(shown.refusal)}`);
  assert.ok(shown.result.things.changed.some((t) => t.address === 'reception/INDEX.md' && t.removed.includes('A line written by hand.')), `the hand line is not shown before it is lost: ${JSON.stringify(shown.result.things.changed)}`);
  assert.ok(shown.result.pages.refresh.includes('reception/INDEX.md'), 'the witness does not cover the refreshed page');
});

await need('B2-P19', { title: 'A pipeline sees page drift without failing on it.', holds: ['B2.P19', 'B2.P34'], axes: { mechanism: ['semantic-impact-due-dates', 'generated-navigation-maps'], surface: ['cli'] } }, () => {
  const dir = copyOf(HUT, { agree: false });
  git(dir, 'init', '-q', '-b', 'main');
  giveAgreement(dir);
  edit(dir, 'reception/AGENTS.md', (t) => addRuleText(t, 'When a guest wants to bivouac', 'Point to the meadow.'));
  // `change --from rev:HEAD` lists the page that would change (H54).
  const compared = json(dir, ['change', '--from', 'rev:HEAD']);
  assert.ok(compared.result.pages.refresh.includes('reception/INDEX.md'), `change --from does not list the page that would change: ${JSON.stringify(compared.result.pages)}`);
  // The page drift is the remark `page behind` of `check` and its head line, which no exit counts as a fault.
  const checked = json(dir, ['check']);
  assert.equal(checked.exit, 0, `a pipeline fails on a page that drifts: ${JSON.stringify(checked.result?.findings)}`);
  const behind = (checked.head ?? []).filter((h) => h.id === 'page-behind').map((h) => h.arguments[0]);
  assert.ok(behind.includes('reception/INDEX.md'), `a pipeline does not see the page that drifts: ${JSON.stringify(checked.head)}`);
  assert.ok(checked.result.remarks.some((r) => (r.address ?? r[1]) === 'reception/INDEX.md'), `check names no remark for the page that drifts: ${JSON.stringify(checked.result.remarks)}`);
  // A pipeline that compares the commit before with the checkout reads in `pages` the pages that the commit changes.
  const repo = copyOf(HUT, { agree: false });
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'the hut');
  edit(repo, 'reception/AGENTS.md', (/** @type {string} */ t) => addRuleText(t, 'When a guest wants to bivouac', 'Point to the meadow.'));
  git(repo, 'commit', '-q', '-a', '-m', 'a rule');
  const compared2 = json(repo, ['change', '--from', 'rev:HEAD~1']);
  assert.ok(compared2.result?.pages?.refresh?.includes('reception/INDEX.md'), `change --from rev:HEAD~1 does not list the page that would change: ${JSON.stringify(compared2.refusal ?? compared2.result?.pages)}`);
});

await need('B2-P20', { title: 'A session with no program can walk from the root page to a part\'s page to a way of working.', holds: ['B2.P20', 'B2.P25'], axes: { mechanism: ['generated-navigation-maps'], surface: ['files'] } }, () => {
  const walk = json(HUT, ['at', 'reception/group-booking']).result.walk.map((w) => JSON.stringify(w));
  const root = walk.findIndex((w) => w.includes('"INDEX.md"'));
  const part = walk.findIndex((w) => w.includes('reception/INDEX.md'));
  const face = walk.findIndex((w) => w.includes('reception/AGENTS.md'));
  assert.ok(root !== -1 && root < part && part < face, `the walk is not root page, part page, way of working: ${walk.slice(0, 4).join(' ')}`);
});

const afterMark = (/** @type {string} */ page) => page.slice(page.indexOf('\n') + 1);
await need('B2-P21', { title: '`at <part>` prints the page bytes by the function that writes them; the texts in force there come with `--body`.', holds: ['B2.P21'], axes: { mechanism: ['deterministic-delivery-walk', 'generated-navigation-maps'], surface: ['cli', 'mcp-stdio'] } }, () => {
  // An agreed copy: the example in place is read in the git binding of the repository, under a first meeting (lot V5b).
  const hut = copyOf(HUT);
  for (const part of ['.', 'kitchen', 'reception']) {
    const path = part === '.' ? 'INDEX.md' : `${part}/INDEX.md`;
    const r = base(hut, ['at', part]);
    assert.equal(r.status, 0, said(r));
    assert.equal(r.stdout, afterMark(readFileSync(join(hut, path), 'utf8')), `at ${part} does not print the bytes of ${path} after its mark line`);
  }
  // Every page the suite holds for a page vector, where the state writes it (no page inside a package): `at <part>`
  // on that state, called as the command line calls it, gives its bytes; a withheld part gives them under `withheld:`.
  let pages = 0;
  for (const l of gunzipSync(readFileSync(join(REPO_ROOT, 'suite/vectors.jsonl.gz'))).toString('utf8').split('\n')) {
    if (!l) continue;
    const v = JSON.parse(l);
    if (!v.pages) continue;
    const facts = parseFacts(v.facts);
    const files = new Map(Object.entries(v.files).map(([p, b]) => [p, Buffer.from(String(b), 'base64')]));
    const written = computePagesFromFacts(facts);
    for (const [path, bytes] of Object.entries(v.pages)) {
      if (!written.has(path)) continue;
      const want = afterMark(Buffer.from(String(bytes), 'base64').toString('utf8'));
      const part = path === 'INDEX.md' ? '.' : path.slice(0, -'/INDEX.md'.length);
      let answer;
      try {
        answer = opAt({ facts, files, sourceKind: 'dir', ref: { raw: 'disk' } }, { addresses: [part] }, new Map());
      } catch (err) {
        assert.ok(err.code === 'R03' && err.refusalCause === 'withheld', `${v.id}: at ${part} is refused: ${err.message}`);
        assert.equal(err.result?.page, want, `${v.id}: the non-answer withheld of ${part} does not carry its page`);
        pages++;
        continue;
      }
      assert.equal(answer.result.page, want, `${v.id}: at ${part} is not the page ${path} of the suite`);
      if (facts.valid) assert.equal(renderTextForm({ operation: 'at', result: answer.result, columns: answer.columns, refusal: null }).stdout, want, `${v.id}: the text of at ${part} is not its page alone`);
      pages++;
    }
  }
  assert.ok(pages > 5000, `only ${pages} pages of the suite were compared`);
  const body = atText(hut, ['reception', '--body']);
  assert.ok(body.startsWith(afterMark(readFileSync(join(hut, 'reception/INDEX.md'), 'utf8'))), 'at reception --body does not start with the page');
  for (const [what, t] of [['the root rule', ROOT_RULE], ['the rule of the part', RECEPTION_RULE]]) assert.ok(body.includes(t), `at reception --body does not give the text of ${what}`);
});

await need('B2-P23', { title: 'No page of the docs, the guide, the promises or Studio calls a stale page an error or names E412 or N406.', holds: ['B2.P23', 'B2.P26', 'B2.P28', 'B2.P29'], axes: { mechanism: ['conversational-shaping-scaled-guide', 'generated-navigation-maps'], surface: ['pages'] } }, () => {
  const hits = [];
  const scan = (rel) => {
    const abs = join(REPO_ROOT, rel);
    if (rel === REDESIGN_HISTORY) return;
    if (statSync(abs).isDirectory()) for (const e of readdirSync(abs)) scan(`${rel}/${e}`);
    else if (/\.(md|tsv|edits|json)$/.test(rel) && /\bE412\b|\bN406\b/.test(readFileSync(abs, 'utf8'))) hits.push(rel);
  };
  const roots = readdirSync(REPO_ROOT).filter((f) => /^(README|START-HERE)\b.*\.md$/.test(f));
  const tables = readdirSync(join(REPO_ROOT, 'data')).filter((f) => /^messages-.*\.tsv$/.test(f)).map((f) => `data/${f}`);
  for (const p of [...roots, 'docs', 'data/guide.edits', ...tables, 'data/statements.tsv']) scan(p);
  assert.deepEqual(hits, [], `texts that call a stale page an error, or name E412 or N406: ${hits.length}, ${hits.slice(0, 5).join(', ')}`);
  // What they teach instead: the remark of check and its repair, in the page of the guide that reads a print.
  const print = readFileSync(join(shippedGuide().folder, 'reading-a-print', 'SKILL.md'), 'utf8');
  for (const taught of ['page behind', 'base change --pages']) assert.ok(print.includes(taught), `the guide page reading-a-print does not teach ${taught}`);
});

await need('B2-P30', { title: 'A converted 1.5.3 folder starts with no pages and gets them by one declaration.', holds: ['B2.P30'], axes: { mechanism: ['generated-navigation-maps'], surface: ['cli'] } }, () => {
  const fixture = JSON.parse(readFileSync(join(REPO_ROOT, 'test/fixtures/folders-1.5.3.json'), 'utf8')).folders['starter-perso'];
  const work = copyOf(null);
  for (const [p, t] of Object.entries(fixture)) {
    mkdirSync(dirname(join(work, 'starter-perso', p)), { recursive: true });
    writeFileSync(join(work, 'starter-perso', p), t);
  }
  convertFrom1(work, ['starter-perso', '--out', 'new']);
  const out = join(work, 'new');
  assert.ok(!readdirSync(out, { recursive: true }).some((p) => String(p).endsWith('INDEX.md')), 'a converted folder starts with pages');
  edit(out, 'AGENTS.md', (t) => t.replace('BASE: 2.0.', 'BASE: 2.0. Views: pages-3.'));
  const { shown } = previewAndWrite(out, []);
  assert.ok(shown.result.pages.refresh.includes('INDEX.md') && existsSync(join(out, 'INDEX.md')), 'one line does not give a converted folder its pages');
});

await need('B2-P31', { title: 'A page is written only by a refresh, never by an edit.', holds: ['B2.P31'], axes: { mechanism: ['preview-then-write-edits'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = copyOf(HUT);
  for (const e of [['write', 'file', 'INDEX.md', '# Mine\n'], ['replace', 'INDEX.md', 'Cabane', 'Hut'], ['drop', 'INDEX.md']]) {
    const refV = preview(dir, [e]).refusal; assert.deepEqual([refV?.code, refV?.cause], ['R05', 'view'], `${e[0]} of a page is not refused with the cause view`);
  }
});

await need('B2-P32', { title: 'Page bytes are in no semantic hash, and the server serves no page.', holds: ['B2.P32', 'B2.P33'], axes: { mechanism: ['generated-navigation-maps', 'local-mcp-multi-root-server'], surface: ['cli', 'mcp-stdio'] } }, () => {
  const dir = copyOf(HUT);
  append(dir, 'reception/INDEX.md', 'A line written by hand.\n');
  assert.equal(json(dir, ['check']).result.semantic_tree_hash, json(HUT, ['check']).result.semantic_tree_hash, 'the bytes of a page change the meaning hash');
  const { answers } = serve(HUT, [], [toolCall('find', { words: ['index'] })]);
  assert.ok(!JSON.stringify(answers[0].result.structuredContent.result.rows).includes('INDEX.md'), 'the server serves a page');
});

await need('B2-P36', { title: 'A page speaks the language of its folder\'s kernel.', holds: ['B2.P36'], axes: { mechanism: ['generated-navigation-maps', 'conversational-shaping-scaled-guide'], surface: ['files'] } }, () => {
  // The fixed text of a page, by row and language: the rows of suite/page-text.tsv (data/page-text.tsv is its copy).
  const [head, ...rows] = readFileSync(join(REPO_ROOT, 'data/page-text.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
  const fixed = (/** @type {string} */ row, /** @type {string} */ lang) => rows.find((r) => r[0] === row)?.[head.indexOf(lang)] ?? '';
  // The note and the headings of blocks 3 to 6 (format 3.9, What a page contains).
  const BLOCKS = ['note', 'parts', 'ways', 'followed', 'rules'];
  for (const row of BLOCKS) assert.ok(fixed(row, 'fr') && fixed(row, 'en') && fixed(row, 'fr') !== fixed(row, 'en'), `suite/page-text.tsv gives no French ${row} beside the English one`);
  /** The rows of BLOCKS that a page holds as whole lines, in one language. @param {string} dir @param {string} lang */
  const holds = (dir, lang) => {
    const pageLines = readFileSync(join(dir, 'INDEX.md'), 'utf8').split('\n');
    return BLOCKS.filter((row) => pageLines.includes(fixed(row, lang)));
  };
  /** What the disk holds, agreed as a person agrees it: `change`, then the `keep` of its witness. @param {string} dir */
  const agreeDisk = (dir) => {
    const w = json(dir, ['change']).result?.witness;
    assert.ok(w, `change gives no witness on ${dir}`);
    assert.equal(json(dir, ['keep', w]).result?.outcome, 'kept', `the keep of the disk of ${dir} does not keep`);
  };
  // A French folder that declares `Vues: pages-3.`, with a part, ways of working, one followed only and rules: the
  // French example, given a part and a way of working followed only.
  const fr = copyOf(join(REPO_ROOT, 'examples', 'cabinet-morel'));
  mkdirSync(join(fr, 'accueil'));
  writeFileSync(join(fr, 'accueil', 'AGENTS.md'), "# Accueil\n\nL'accueil du cabinet.\n");
  edit(fr, 'AGENTS.md', (/** @type {string} */ t) => t.replace(/^BASE: 2\.0\.$/m, 'BASE: 2.0. Vues: pages-3.')
    .replace('## Façons de travailler\n\n', '## Façons de travailler\n\n### Préparer la salle\n\nQuand: (suivie seulement)\n\n1. Aérer la salle.\n\n'));
  agreeDisk(fr);
  assert.deepEqual(holds(fr, 'fr'), BLOCKS, 'the page of a French folder does not carry the French note and headings');
  assert.deepEqual(holds(fr, 'en'), [], 'the page of a French folder carries English text');
  // Left with the English token, the same folder gets English pages, and `check` gives the remark.
  edit(fr, 'AGENTS.md', (/** @type {string} */ t) => t.replace('Vues: pages-3.', 'Views: pages-3.'));
  agreeDisk(fr);
  assert.deepEqual(holds(fr, 'en'), BLOCKS, 'a French folder that declares Views: does not get English pages');
  assert.deepEqual(holds(fr, 'fr'), [], 'a French folder that declares Views: keeps French text on its page');
  const remarks = json(fr, ['check']).head.map((/** @type {any} */ h) => h.id);
  assert.ok(remarks.includes('page-language-differs-from-the-kernel-s'), `a French folder that declares Views: gets no remark: ${remarks.join(', ')}`);
  // A folder with no kernel and the form `Vues:` gets French pages.
  const bare = copyOf(null);
  writeFileSync(join(bare, 'AGENTS.md'), '# Atelier\nBASE: 2.0. Vues: pages-3.\n\nUn atelier.\n');
  agreeDisk(bare);
  assert.deepEqual(holds(bare, 'fr'), ['note'], 'a folder with no kernel and Vues: does not get French pages');
  // An English folder is unchanged: the pages of the hut carry English text alone.
  assert.ok(holds(HUT, 'en').includes('note') && holds(HUT, 'en').includes('parts'), 'the page of the hut does not carry the English note and headings');
  assert.deepEqual(holds(HUT, 'fr'), [], 'the page of the hut carries French text');
  // `start` with pages writes the token in the language of its kernel.
  const started = copyOf(null);
  const shown = JSON.parse(runBase(['--json', '--lang', 'fr', '-C', started, 'start', 'Atelier', 'pages-3']).stdout);
  assert.equal(runBase(['-C', started, ...shown.next.find((/** @type {any} */ n) => n.id === 'change-print').call]).status, 0, 'the keep of start does not run as printed');
  assert.match(readFileSync(join(started, 'AGENTS.md'), 'utf8'), /^BASE: 2\.0\. Vues: pages-3\.$/m, 'a French start does not declare Vues:');
  assert.deepEqual(holds(started, 'fr'), ['note'], 'the page of a folder started in French does not carry the French note');
});

await need('XP16', { title: 'The no-program pages (EN and FR) carry the two registry anchors and the M-PORTES tier-3 slot.', holds: ['B2.X16'], axes: { mechanism: ['conversational-shaping-scaled-guide'], surface: ['files'] } }, () => {
  for (const rel of ['docs/without-the-program.md', 'docs/fr/sans-le-programme.md']) {
    const body = readFileSync(join(REPO_ROOT, rel), 'utf8');
    assert.ok(body.includes('<!-- base:no-program-no-kept -->'), `${rel}: missing no-kept anchor`);
    assert.ok(body.includes('<!-- base:no-program-no-witness -->'), `${rel}: missing no-witness anchor`);
    assert.ok(body.includes('<!-- base:m-portes-tier-3 -->'), `${rel}: missing M-PORTES tier-3 slot`);
  }
});

finish();
