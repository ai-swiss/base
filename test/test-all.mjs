#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli","mcp-stdio","mcp-http","studio"]},"title":{"en":"End-to-end suite of the program (`test/test-all.mjs`): the command line, the guide, a change, packages, tools, the two servers, then every other suite of `test/`, each run as a child.","fr":"Suite de bout en bout du programme (`test/test-all.mjs`): la ligne de commande, le guide, un changement, les paquets, les outils, les deux serveurs, puis chaque autre suite de `test/`, chacune lancée comme un processus enfant."}}
// End-to-end suite of the BASE 2.0 program: the command line, the guide, a change, packages, tools, the two servers,
// then every other suite of test/, each run as a child.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import vm from 'node:vm';
import { join } from 'node:path';

import {
  BASE_BIN, REPO_ROOT, createSuite, endProcess, git, requireCommands, runBase, runChildSuite, runNode, startHttpServer, track, useHermeticGit,
} from './lib/harness.mjs';
import { startGitHttpsServer } from './lib/git-https.mjs';
import { DATA_NAMES } from '../src/core/data.mjs';
import { GUIDE_PAGE_PATHS, GUIDE_RELEASE_ASSETS } from '../scripts/guide-change.mjs';

// One suite of test/, run as a child to its end under a time limit by runChildSuite of test/lib/harness.mjs. It passes
// when it exits 0 and its summary says that every case it declares ran and passed (or was skipped for a reason the
// suite lists, which is printed here again). The count is the suite's own, so a case added to a suite changes nothing
// here.
// Child-suite time limits, centralized here from measured runs (Apple Silicon macOS, Linux arm64/amd64 containers,
// Windows 11 ARM64 VM; Node 24) with stated margins so loaded machines or Rosetta do not fail sound suites while real
// hangs still stop loudly:
// - surfaces: 195 s calm macOS, 232 s macOS (load 10-19), 713 s loaded macOS -> 1200 s (1.7x loaded)
// - needs: 155-173 s macOS (load 9-10), 604 s Linux amd64 Rosetta -> 1200 s (2.0x Rosetta)
// - interface (CLI, 3 shards): serial 1721 s macOS (load 15-27) / 1447 s Linux arm64 (load 25-40); sharded 223 s macOS
//   (load 10-19), 208 s Linux arm64 (load 6-28), 721 s Linux amd64 Rosetta, 1203 s Windows VM -> 1800 s (2.5x Rosetta)
// - interface (server door, 3 shards): serial 1252 s loaded macOS / 2096 s Rosetta; sharded 305 s macOS (load 10-19),
//   668 s Windows VM, 676 s Linux amd64 Rosetta -> 2400 s (3.5x Rosetta)
const SURFACES_TIMEOUT_MS = 1200000;
const NEEDS_TIMEOUT_MS = 1200000;
const INTERFACE_TIMEOUT_MS = 1800000;
const SERVER_DOOR_TIMEOUT_MS = 2400000;

const childSuite = (file, summary, options = {}) => runChildSuite(file, { summary, ...options });

// The program run with --json: its standard output must be one JSON envelope. When it is not, the failure quotes the
// exit status, the output and the standard error, instead of a bare SyntaxError of JSON.parse.
function runBaseJson(args, opts) {
  const r = runBase(args, opts);
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`base ${args.join(' ')} exited ${r.status} and printed no JSON envelope:\n${r.stdout.slice(0, 2000)}\nstandard error: ${r.stderr.slice(0, 2000)}`);
  }
}

// A change as a person makes it: the print of `change --edits -`, then `keep <witness> --edits -` with the same edit
// lines and the witness of that print. Each call must answer; returns both envelopes.
/** @param {string} dir @param {string} edits @returns {{ print: any, kept: any }} */
function changeKeep(dir, edits) {
  const print = runBaseJson(['-C', dir, '--json', 'change', '--edits', '-'], { input: edits });
  assert.equal(print.exit, 0, JSON.stringify(print));
  assert.match(String(print.result.witness), /^v3:[0-9a-f]{64}$/, JSON.stringify(print));
  const kept = runBaseJson(['-C', dir, '--json', 'keep', print.result.witness, '--edits', '-'], { input: edits });
  assert.equal(kept.exit, 0, JSON.stringify(kept));
  assert.equal(kept.result.outcome, 'kept', JSON.stringify(kept));
  return { print, kept };
}

useHermeticGit();
// Python is not required here: a case that needs it is skipped by its suite, with the reason, where none is found.
requireCommands([
  { cmd: 'git', why: 'the suites build repositories for rev:, fetch and why' },
]);

// Each group below is one `await test(` at two spaces; its count is held against the number of groups that ran.
const NO_POSIX_SH = 'no POSIX sh on PATH to play quickstart shell blocks';
const { test, skip, finish } = createSuite({ summary: 'SUMMARY', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm, allowedSkips: [NO_POSIX_SH] });

const workRoot = mkdtempSync(join(tmpdir(), 'base20-e2e-'));
// The folders the cases share, made by the case that writes them first: every statement that can fail runs inside a
// case, so that it fails that case by name.
const guideFolder = join(workRoot, 'guide-bootstrap');
const opsFolder = join(workRoot, 'ops-test');
const snapBefore = join(workRoot, 'ops-before');

try {
  await test('CLI: version, help, and every data file the program carries embedded', () => {
    const v = runBase(['version', '--json']);
    assert.equal(v.status, 0);
    const vj = JSON.parse(v.stdout);
    assert.equal(vj.base, '2.0');
    assert.equal(vj.issue, '2.0');
    assert.equal(vj.result.program, '2.0.0');
    const progSpec = readFileSync(join(REPO_ROOT, 'specs', 'program.md'), 'utf8');
    const sec104 = progSpec.slice(progSpec.indexOf('\n### 10.4 What the program says of itself\n'), progSpec.indexOf('\n## Annex A.'));
    const specVersionKeys = [...sec104.matchAll(/^\| `([a-z_]+)` \|/gm)].map((m) => m[1]);
    assert.deepEqual(Object.keys(vj.result), [...specVersionKeys, 'environment', 'executable', 'language_rule'], `version keys differ from specs/program.md 10.4: ${Object.keys(vj.result)}`);
    // The guide as the release ships it: the folder and the file of edit lines (CONCEPTION 5, item 4).
    assert.ok(existsSync(join(vj.result.guide, 'AGENTS.md')), `base version names no guide folder: ${vj.result.guide}`);
    assert.ok(existsSync(vj.result.guide_edits), `base version names no guide.edits: ${vj.result.guide_edits}`);

    const d = runBase(['data', '--json']);
    assert.equal(d.status, 0);
    const dj = JSON.parse(d.stdout);
    // The bundle carries the files of DATA_NAMES, the one list (program Annex C.1), no more, no fewer.
    assert.deepEqual(dj.result.files.map((/** @type {any} */ f) => f.name).sort(), [...DATA_NAMES].sort());

    const h = runBase(['help']);
    assert.equal(h.status, 0);
    assert.ok(h.stdout.includes('base: read, check and change a BASE folder.'));
  });

  // The guide: `start`, the whole of guide.edits, and the selftest of the prog.mjs that it installs.
  await test('Keep start + the whole guide.edits that base version names + check valid + prog.mjs selftest', { holds: ['B1.M13', 'B1.M17', 'B1.M23'] }, () => {
    mkdirSync(guideFolder, { recursive: true });
    const startChange = '["start","Workshop"]\n';
    const dry = runBase(['-C', guideFolder, '--json', 'change', '--edits', '-'], { input: startChange });
    assert.equal(dry.status, 0, dry.stderr || dry.stdout);
    const dryJson = JSON.parse(dry.stdout);
    assert.match(dryJson.result.witness, /^v3:[0-9a-f]{64}$/);
    assert.equal(existsSync(join(guideFolder, 'AGENTS.md')), false, 'the print must not write disk');

    // A witness of no print is refused with R05 changed since shown
    const bad = runBase(['-C', guideFolder, '--json', 'keep', `v3:${'0'.repeat(64)}`, '--edits', '-'], { input: startChange });
    assert.equal(bad.status, 2);
    const badRef = JSON.parse(bad.stdout).refusal; assert.deepEqual([badRef.code, badRef.cause], ['R05', 'changed since shown']);

    // Keep start
    const commit = runBase(['-C', guideFolder, '--json', 'keep', dryJson.result.witness, '--edits', '-'], { input: startChange });
    assert.equal(commit.status, 0, commit.stderr || commit.stdout);
    assert.equal(existsSync(join(guideFolder, 'AGENTS.md')), true);

    // The whole of the shipped guide.edits: the pages of the guide, then its release assets.
    const gcRes = { stdout: readFileSync(JSON.parse(runBase(['version', '--json']).stdout).result.guide_edits, 'utf8') };
    const guideLines = GUIDE_PAGE_PATHS.length + GUIDE_RELEASE_ASSETS.length;
    assert.equal(gcRes.stdout.split('\n').filter(Boolean).length, guideLines, `guide.edits holds ${guideLines} lines, one per page and per release asset`);
    changeKeep(guideFolder, gcRes.stdout);

    // check passes with no error.
    const chk = runBase(['-C', guideFolder, '--json', 'check']);
    assert.equal(chk.status, 0, chk.stderr || chk.stdout);
    const chkJson = JSON.parse(chk.stdout);
    assert.deepEqual(chkJson.state, ['valid']);
    assert.equal(chkJson.result.summary[0].valid, true);
    assert.equal(chkJson.result.summary[0].errors, 0, 'expected 0 errors on guide folder');

    // Every release asset is installed, and the installed prog.mjs holds every case of its selftest.
    const propHtml = join(guideFolder, 'guide/start/propose-adoption/proposition.html');
    const sheetRenderer = join(guideFolder, 'guide/work/create-a-decision-sheet/render-decision-sheet.mjs');
    const progRunner = join(guideFolder, 'guide/work/run-a-work-ledger/prog.mjs');
    assert.ok(existsSync(propHtml));
    // The sheet speaks four languages: every block of words has the same keys, and the saved answers are in the
    // language of the proposal, with no English label and no `undefined` in a sheet given in German or Italian.
    {
      const html = readFileSync(propHtml, 'utf8');
      const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
      const sandbox = { window: {}, TextEncoder, console };
      vm.runInNewContext(code, sandbox);
      const api = sandbox.window.__BASE_PROPOSITION__;
      const shape = (o) => Object.keys(o).sort().map((k) => (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? `${k}{${shape(o[k])}}` : `${k}:${typeof o[k]}`)).join(',');
      for (const lang of ['fr', 'de', 'it']) assert.equal(shape(api.I18N[lang]), shape(api.I18N.en), `the words of ${lang} have the keys of en`);
      // Under the introduction the sheet says that the conversation counts, with nothing to fill in or save, and that
      // what is left unanswered takes the recommendation (program 8.11): a key missing everywhere would render an empty
      // paragraph in silence.
      for (const lang of ['fr', 'en', 'de', 'it']) assert.ok(typeof api.I18N[lang].answerNote === 'string' && api.I18N[lang].answerNote.length > 0, `${lang}: the sheet says that the conversation counts`);
      // Above the buttons of each task card, a fixed line says that they answer the task, not the recommendation
      // written just above them (8.11): a key missing in one language would print undefined there.
      for (const lang of ['fr', 'en', 'de', 'it']) assert.ok(typeof api.I18N[lang].answerLabel === 'string' && api.I18N[lang].answerLabel.trim().length > 0 && !api.I18N[lang].answerLabel.includes('undefined'), `${lang}: the sheet says what the buttons of a card answer`);
      // A card is named by its title in what blocks the save, in every language. What the page draws (the line once,
      // the label right above the buttons, no identifier shown, the blockers after the first gesture, no language
      // selector, a field that keeps its text) is played in a browser by test/e2e/journeys/s2-proposition.mjs.
      for (const lang of ['fr', 'en', 'de', 'it']) {
        for (const k of ['blockerLaterCondition', 'blockerLaterPerson']) {
          const said = api.I18N[lang][k]('Chiffrer le transport');
          assert.ok(said.includes('Chiffrer le transport') && !/\bP\d/.test(said), `${lang}: ${k} names the card by its title`);
        }
      }
      // The filled example is what an assistant copies (propose-adoption, step 5): it holds a card answered no, and that
      // card starts its recommendation with what the assistant will not do, never with the word No under the label.
      {
        const shipped = JSON.parse(html.match(/<script type="application\/json" id="proposition">([\s\S]*?)<\/script>/)[1]);
        const noCards = shipped.points.filter((p) => p.verdict === 'no');
        assert.ok(noCards.length > 0, 'the filled example holds a card answered no');
        for (const p of noCards) {
          const word = api.I18N[shipped.lang].verdict.no;
          assert.ok(!p.recommendation.startsWith(word), `the example card ${p.id} starts its recommendation with ${word}`);
        }
        // What was seen is said in the person's words (START-HERE: no file names in the proposal), and the example that an
        // assistant copies shows it: no `seen` of the example names a file.
        for (const p of shipped.points) assert.ok(!/\.(?:md|txt|eml|html?|pdf|docx?|xlsx?|csv|json)\b/i.test(p.seen), `the example card ${p.id} names a file in what was seen: ${p.seen}`);
        // A sheet an assistant fills breaks the same rule out loud: the sheet opens on one line that names the card
        // by its title, in every language, and a no card that starts otherwise, or a yes card that starts with Oui,
        // is taken.
        for (const lang of ['fr', 'en', 'de', 'it']) {
          const word = api.I18N[lang].verdict.no;
          const sheet = (recommendation, verdict = 'no') => JSON.stringify({ ...shipped, lang, points: shipped.points.map((p) => (p.id === noCards[0].id ? { ...p, recommendation, verdict } : p)) });
          // Punctuation before the word does not hide it: the sheet would still show «Non» above the three buttons.
          for (const r of [`${word}. L'assistant ne promet aucune date.`, `${word}: l'assistant ne promet rien.`, `${word.toUpperCase()}, vous décidez.`, `«${word}», vous décidez.`, `(${word}) l'assistant ne promet rien.`, `**${word}.** L'assistant ne promet rien.`, ` "${word}", vous décidez.`]) {
            const v = api.validateProposal(sheet(r));
            assert.equal(v.ok, false, `${lang}: a no card that starts with ${word} is refused: ${r}`);
            assert.ok(v.fault.includes(`"${noCards[0].title}"`) && v.fault.includes(word), `${lang}: the fault names the card by its title and the word: ${v.fault}`);
          }
          assert.equal(api.validateProposal(sheet(`${word}tamment, l'assistant ne promet rien.`)).ok, true, `${lang}: a word that only begins with ${word} is no verdict word`);
          assert.equal(api.validateProposal(sheet(noCards[0].recommendation)).ok, true, `${lang}: the example card is taken`);
        }
      }
      const proposal = {
        form: 1, lang: 'en', folder: 'f', date: '2026-11-20', starting_point: ['needs'], title: 'T', intro: 'I',
        summary: [{ title: 'S', lines: ['l'] }], groups: [{ id: 'g1', title: 'G' }],
        points: [
          { id: 'P1', group: 'g1', title: 'A', context: 'c', seen: 's', recommendation: 'r', verdict: 'yes', beyond: false },
          { id: 'P2', group: 'g1', title: 'B', context: 'c', seen: 's', recommendation: 'r', verdict: 'later', condition: 'x', person: 'Noa', beyond: false },
        ],
        choices: [{ id: 'C1', title: 'C', context: 'c', options: [{ id: 'a', label: 'La', detail: 'd', recommended: true }, { id: 'b', label: 'Lb', detail: 'd' }] }],
        more_ideas: ['idea'], structure: ['s'], never: ['n'], limits: [{ text: 't', fact: 'f' }],
      };
      const english = ['Starting point', 'Answered by', 'The tasks', 'Recommendation', 'Answer', 'What we are waiting for', 'Remark', 'Other ideas', 'none'];
      for (const lang of ['fr', 'en', 'de', 'it']) {
        const p = { ...proposal, lang };
        const st = api.createInitialState(p);
        st.answeredByText = 'Noa';
        const md = api.buildExportMarkdown(p, st, '0'.repeat(64), '2026-11-22');
        assert.ok(!md.includes('undefined'), `${lang}: no undefined in the export`);
        if (lang !== 'en') for (const w of english) assert.ok(!new RegExp(`(^|[-#] )${w}:`, 'm').test(md), `${lang}: the export holds the English label ${w}`);
        assert.ok(md.includes(api.I18N[lang].exp.tasks), `${lang}: the export titles the tasks in its language`);
      }
    }
    assert.ok(existsSync(sheetRenderer));
    assert.ok(existsSync(progRunner));

    const st = runNode(progRunner, ['selftest']);
    assert.equal(st.status, 0, st.stdout + st.stderr);
    assert.equal(st.stdout.trim().split('\n').pop(), 'selftest: 12 of 12 held', st.stdout);
  });

  // The read operations, and a change that adds a row, sets a field, moves a file and records the log again.
  await test('Core read and write operations: facts, at, find, why, change --from, check --json, test, and the edits row, set, move, record', { holds: ['B1.M37'] }, () => {
    mkdirSync(opsFolder, { recursive: true });
    changeKeep(opsFolder, '["start","Acme"]\n');

    const init = [
      '["write","part","sales","# Sales team\\n\\nHandles quotes and proposals.\\n\\n## Rules\\n\\n### Discount cap\\n\\nNever exceed 15% without approval.\\n"]',
      '["write","skill","sales/quote","---\\nname: quote\\ndescription: \\"Draft a customer quote.\\"\\n---\\n# Prepare a quote\\n\\nApply the [discount cap](../AGENTS.md#discount-cap) and check [pricing](../prices.md).\\n"]',
      '["write","file","sales/prices.md","# Price list\\n\\n## Prices\\nTable: item\\n\\n| item | price |\\n|---|---|\\n| basic | 100 |\\n"]',
      '["write","file","sales/log.md","# Sales log\\n\\n## Decisions\\nRecord: quote sha256:0000000000000000000000000000000000000000000000000000000000000000\\n\\n- 2026-11-21: Initial pricing.\\n"]',
      '["record","sales/log.md#decisions"]',
      '["write","file","sales/examples.md","- draft a quote for acme => quote\\n"]',
    ].join('\n') + '\n';

    changeKeep(opsFolder, init);

    // A copy of the folder before the change, for `change --from`.
    cpSync(opsFolder, snapBefore, { recursive: true });

    // facts
    const f = runBaseJson(['-C', opsFolder, '--json', 'facts', 'object']);
    assert.equal(f.exit, 0);
    assert.ok(f.result.lines.length >= 3);

    // at
    const a = runBaseJson(['-C', opsFolder, '--json', 'at', 'sales/quote']);
    assert.equal(a.exit, 0);
    assert.ok(a.result.texts.some((t) => t.address === 'sales/quote'));

    // find
    const fi = runBaseJson(['-C', opsFolder, '--json', 'find', 'quote']);
    assert.equal(fi.exit, 0);
    assert.ok(fi.result.rows.some((m) => m.address === 'sales/quote'));

    // why
    const w = runBaseJson(['-C', opsFolder, '--json', 'why', 'sales#discount-cap', 'sales/quote']);
    assert.equal(w.exit, 0, JSON.stringify(w));
    assert.equal(w.result.answer, 'delivered');

    // The change: row, set, move, record (which stamps the need digest again after the move).
    const mut = [
      '["row","sales/prices.md#prices","pro","250"]',
      '["set","sales/quote","meta.owner","finance"]',
      '["move","sales/prices.md","sales/catalog.md"]',
      '["record","sales/log.md#decisions"]',
    ].join('\n') + '\n';
    changeKeep(opsFolder, mut);

    // The move rewrote the link from prices.md to catalog.md.
    const skillTxt = readFileSync(join(opsFolder, 'sales/quote/SKILL.md'), 'utf8');
    assert.ok(skillTxt.includes('catalog.md'), 'move must rewrite references');
    assert.ok(skillTxt.includes('owner: finance'), 'set must add header key');

    // The comparison of two states: the folder before the change and the disk.
    const imp = runBaseJson(['-C', opsFolder, '--json', 'change', '--from', `dir:${snapBefore}`]);
    assert.equal(imp.exit, 0, JSON.stringify(imp));
    assert.ok(imp.result.files.some((/** @type {any} */ x) => x.path === 'sales/catalog.md'), JSON.stringify(imp.result.files));
    assert.ok(imp.result.things.changed.length >= 1, JSON.stringify(imp.result.things));

    // The report of check is its answer under --json, written where the caller wants it.
    const repPath = join(workRoot, 'verify-report.json');
    const chkRun = runBase(['-C', opsFolder, '--json', 'check']);
    writeFileSync(repPath, chkRun.stdout);
    const chk = JSON.parse(readFileSync(repPath, 'utf8'));
    assert.equal(chk.exit, 0, JSON.stringify(chk));
    assert.match(chk.digest, /^sha256:[0-9a-f]{64}$/);

    // test examples
    const tst = runBaseJson(['-C', opsFolder, '--json', 'test']);
    assert.equal(tst.exit, 0, JSON.stringify(tst));
  });

  await test('Live git package fetch + packages --behind', { holds: ['B1.M14', 'B1.M30', 'B1.M35'] }, async () => {
    const pkgRepo = join(workRoot, 'pkg-remote');
    mkdirSync(pkgRepo, { recursive: true });
    git(pkgRepo, 'init', '-q', '-b', 'main');
    const pStart = [
      '["start","SharedPkg"]',
      '["write","file","guide.md","# Shared guide\\n\\nHelpful shared knowledge.\\n"]',
    ].join('\n') + '\n';
    // In a Git work tree keep makes the commit.
    changeKeep(pkgRepo, pStart);
    git(pkgRepo, 'tag', 'v1.0.0');

    const consumer = join(workRoot, 'pkg-consumer');
    mkdirSync(consumer, { recursive: true });
    git(consumer, 'init', '-q', '-b', 'main');
    const cStart = '["start","Consumer"]\n';
    changeKeep(consumer, cStart);

    const gitHttps = await startGitHttpsServer({ shared: pkgRepo });
    try {
      const fetchChange = JSON.stringify(['fetch', 'shared', gitHttps.url('shared'), 'v1.0.0']) + '\n';
      changeKeep(consumer, fetchChange);
      assert.ok(existsSync(join(consumer, 'shared/guide.md')));

      // A new release tagged upstream: check --packages --behind asks the allowed https host and reports v2.0.0.
      writeFileSync(join(pkgRepo, 'guide.md'), '# Shared guide\n\nUpdated v2.\n');
      git(pkgRepo, 'add', '.');
      git(pkgRepo, 'commit', '-q', '-m', 'v2');
      git(pkgRepo, 'tag', 'v2.0.0');

      const behindConfig = join(workRoot, 'behind-hosts.json');
      writeFileSync(behindConfig, JSON.stringify({ behind_hosts: ['127.0.0.1'] }));
      const pkgs = runBaseJson(['-C', consumer, '--config', behindConfig, '--json', 'check', '--packages', '--behind']);
      assert.equal(pkgs.exit, 0, JSON.stringify(pkgs));
      assert.equal(pkgs.result.packages.length, 1);
      assert.equal(pkgs.result.packages[0].newest, 'v2.0.0', JSON.stringify(pkgs.result.packages));
      assert.equal(pkgs.result.packages[0].behind, 'yes', JSON.stringify(pkgs.result.packages));
    } finally {
      await gitHttps.close();
    }
  });

  await test('Tool execution: the run clause refuses a tool no allowance lists, runs it once allowed with its values by name; test --play is no option', () => {
    const toolFolder = join(workRoot, 'tool-test');
    mkdirSync(toolFolder, { recursive: true });
    const tStart = '["start","ToolDemo"]\n';
    changeKeep(toolFolder, tStart);

    const setup = [
      '["write","part","ops","# Operations\\n\\nOps tools.\\n"]',
      '["write","file","ops/echoer/SKILL.md","---\\nname: echoer\\ndescription: \\"Echo a word.\\"\\n---\\n# Echoer\\n\\n## Tool: Echo\\nScript: echo.mjs\\nEffect: local.custom (local): echoes input\\nInput: word, text\\n\\n| word | gives |\\n| --- | --- |\\n| hello | hi:hello |\\n"]',
      '["write","file","ops/echoer/echo.mjs","process.stdout.write(\\"hi:\\" + (process.argv[2] || \\"\\") + \\"\\\\n\\");\\n"]',
    ].join('\n') + '\n';
    // The code is agreed by the same change, as a person agrees it: the print of change, then keep with its witness.
    changeKeep(toolFolder, setup);
    const allowances = join(workRoot, 'tool-test-allowances.jsonl');
    writeFileSync(allowances, '');

    // No line lists the tool: refused R06 `no allowance`; the print names its level and the call of the person's yes.
    const denied = runBaseJson(['-C', toolFolder, '--json', 'run', 'ops/echoer#tool-echo', 'word=world', '--allowances', allowances]);
    assert.equal(denied.exit, 2, JSON.stringify(denied));
    assert.deepEqual([denied.refusal.code, denied.refusal.cause], ['R06', 'no allowance']);
    assert.match(denied.result.effect, /\(local\)/);
    assert.equal(denied.result.executed, null);
    assert.match(denied.next.find((n) => n.id === 'run-refused').text, /base allow ops\/echoer#tool-echo --expect sha256:[0-9a-f]{64}$/);

    // The line of `base allow`, given with the digest it showed, lets these bytes run.
    const digest = runBaseJson(['-C', toolFolder, '--json', 'allow', 'ops/echoer#tool-echo', '--allowances', allowances]).result.digest;
    assert.equal(runBase(['-C', toolFolder, 'allow', 'ops/echoer#tool-echo', '--expect', digest, '--allowances', allowances]).status, 0);
    const ok = runBaseJson(['-C', toolFolder, '--json', 'run', 'ops/echoer#tool-echo', 'word=world', '--allowances', allowances]);
    assert.equal(ok.exit, 0, JSON.stringify(ok));
    assert.equal(ok.result.output.trim(), 'hi:world');

    // `test` runs the example of the tool (hello gives hi:hello).
    const te = runBaseJson(['-C', toolFolder, '--json', 'test', 'ops/echoer#tool-echo', '--allowances', allowances]);
    assert.equal(te.exit, 0, JSON.stringify(te));

    // `--play` left `test` for the bench tool (addendum item 6): it is no word of the program.
    const tp = runBaseJson(['-C', toolFolder, '--json', 'test', 'ops/echoer#tool-echo', '--play']);
    assert.equal(tp.exit, 2, JSON.stringify(tp));
    assert.deepEqual([tp.refusal.code, tp.refusal.cause], ['R01', 'unknown word']);
    assert.equal(tp.refusal.argument, '--play');
  });

  // The two servers: MCP on standard input, and HTTP with Studio; then the offline page of `serve --export`.
  await test('MCP stdio server: initialize, tools/list, tools/call check & R06 on keep', { holds: ['B1.M19', 'B1.M20', 'B1.M36'] }, async () => {
    const child = track(spawn(process.execPath, [BASE_BIN, '-C', opsFolder, 'serve'], { stdio: ['pipe', 'pipe', 'pipe'] }));
    const responses = [];
    let buf = '';
    const waitForCount = (n) =>
      new Promise((res, rej) => {
        const timer = setTimeout(() => rej(new Error(`Timeout waiting for ${n} MCP responses (got ${responses.length})`)), 5000);
        const check = () => {
          if (responses.length >= n) { clearTimeout(timer); res(); }
        };
        child.stdout.on('data', (chunk) => {
          buf += chunk.toString('utf8');
          let idx;
          while ((idx = buf.indexOf('\n')) !== -1) {
            const line = buf.slice(0, idx).trim();
            buf = buf.slice(idx + 1);
            if (line) responses.push(JSON.parse(line));
          }
          check();
        });
        check();
      });

    const send = (obj) => child.stdin.write(JSON.stringify(obj) + '\n');
    try {
      send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
      send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'check', arguments: {} } });
      send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'keep', arguments: { witness: `v3:${'0'.repeat(64)}`, edits: '' } } });
      send({ jsonrpc: '2.0', id: 5, method: 'unknown/method', params: {} });
      await waitForCount(5);
    } finally {
      child.stdin.end();
      await endProcess(child);
    }

    // A response is matched to its request by its id: JSON-RPC does not promise that answers come in order.
    const byId = new Map(responses.map((r) => [r.id, r]));
    assert.deepEqual([...byId.keys()].sort(), [1, 2, 3, 4, 5], `one response per request, by id: ${JSON.stringify(responses)}`);
    assert.equal(byId.get(1).result.protocolVersion, '2025-11-25');
    assert.ok(byId.get(1).result.instructions.includes('BASE'));
    assert.ok(byId.get(2).result.tools.some((t) => t.name === 'check'));
    // A server started without --write offers no keep; a call of it is refused R06.
    assert.ok(!byId.get(2).result.tools.some((t) => t.name === 'keep'));
    assert.equal(byId.get(3).result.isError, false);
    assert.deepEqual(byId.get(3).result.structuredContent.state, ['valid']);
    assert.equal(byId.get(4).result.isError, true);
    assert.equal(byId.get(4).result.structuredContent.refusal.code, 'R06');
    assert.equal(byId.get(5).error.code, -32601);
  });

  await test('HTTP Studio server (GET /, GET /studio-config, GET /docs, POST /mcp + Bearer auth) & serve --export', async () => {
    // The offline page of Studio.
    const expPath = join(workRoot, 'exported-studio.html');
    const ex = runBase(['-C', opsFolder, 'serve', '--export', expPath]);
    assert.equal(ex.status, 0, ex.stderr);
    const expHtml = readFileSync(expPath, 'utf8');
    assert.ok(expHtml.includes('<!DOCTYPE html>') && expHtml.includes('<script id="recorded" type="application/json">'));

    const srv = await startHttpServer((port) => ['-C', opsFolder, 'serve', '--http', String(port), '--write']);
    try {
      const { token, origin: baseOrigin } = srv;

      // GET / returns Studio HTML
      const rHome = await fetch(`${baseOrigin}/`);
      assert.equal(rHome.status, 200);
      const homeText = await rHome.text();
      assert.ok(homeText.includes('<!DOCTYPE html>'));

      // POST /mcp without the bearer token: 401 with WWW-Authenticate: Bearer.
      const rNoAuth = await fetch(`${baseOrigin}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
      });
      assert.equal(rNoAuth.status, 401);
      assert.equal(rNoAuth.headers.get('www-authenticate'), 'Bearer');

      // GET /studio-config with the token: 200.
      const rCfg = await fetch(`${baseOrigin}/studio-config`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(rCfg.status, 200);
      const cfgJson = await rCfg.json();
      assert.ok(Array.isArray(cfgJson.views) && Array.isArray(cfgJson.extensions) && typeof cfgJson.messages === 'object');

      // GET /docs: without the token, 401 with WWW-Authenticate: Bearer and its fixed sentence; with it, the list,
      // a page by its id, and 404 for another id (program §4.5, The local port).
      const unauthorized = 'Unauthorized. This server answers only the page whose address, with its token, it printed when it was started. Nothing of the folder was read.\n';
      const rDocsNoAuth = await fetch(`${baseOrigin}/docs`);
      assert.equal(rDocsNoAuth.status, 401);
      assert.equal(rDocsNoAuth.headers.get('www-authenticate'), 'Bearer');
      assert.equal(rDocsNoAuth.headers.get('content-type'), 'text/plain; charset=utf-8');
      assert.equal(await rDocsNoAuth.text(), unauthorized);
      assert.equal(await rNoAuth.text(), unauthorized, 'every 401 has the same body');
      const auth = { headers: { Authorization: `Bearer ${token}` } };
      const rDocs = await fetch(`${baseOrigin}/docs`, auth);
      assert.equal(rDocs.status, 200);
      const docsList = (await rDocs.json()).docs;
      const guidePage = docsList.find((d) => d.group === 'guide' && d.id === 'guide/AGENTS.md');
      assert.ok(guidePage && guidePage.lang === 'en', 'GET /docs lists the guide pages the program holds');
      assert.ok(docsList.some((d) => d.group === 'docs' && d.lang === 'fr'), 'GET /docs lists the French pages beside the program');
      // Every page of the list is titled by a heading, never by a file name; the examples file is no document.
      assert.ok(!docsList.some((d) => d.id === 'guide/examples.md'), 'GET /docs lists the examples file of the guide');
      assert.deepEqual(docsList.filter((d) => /\.md$/i.test(d.title)).map((d) => d.id), [], 'a document of GET /docs is titled by its file name');
      const rDoc = await fetch(`${baseOrigin}/docs/${encodeURIComponent('guide/AGENTS.md')}`, auth);
      assert.equal(rDoc.status, 200);
      const docJson = await rDoc.json();
      assert.deepEqual(Object.keys(docJson), ['id', 'title', 'lang', 'group', 'text']);
      assert.ok(docJson.text.length > 0);
      const rNoDoc = await fetch(`${baseOrigin}/docs/no-such-page`, auth);
      assert.equal(rNoDoc.status, 404);
      assert.equal(await rNoDoc.text(), '');

      // POST /mcp, tools/call of check, with the token: 200.
      const rMcp = await fetch(`${baseOrigin}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 9,
          method: 'tools/call',
          params: { name: 'check', arguments: {} },
        }),
      });
      assert.equal(rMcp.status, 200);
      const mcpJson = await rMcp.json();
      assert.deepEqual(mcpJson.result.structuredContent.state, ['valid']);
    } finally {
      await endProcess(srv.proc);
    }
  });

  // The other suites, each run as a child: each counts its own cases, and every case it declares runs and passes.
  await test('Adversarial and invariant probes (test/probes.mjs)', () => childSuite('probes.mjs', 'PROBES SUMMARY'));

  await test('Live end-to-end user and agent workflow simulations (test/simulations.mjs)', () => childSuite('simulations.mjs', 'SIMULATIONS SUMMARY'));

  // What the program prints to whoever calls it: hints, refusals and their arguments, the row that answers,
  // grants and witnesses, the tables of messages, and the agreement of specification, suite and data files
  await test('Surfaces suite: hints, refusals, row answers, grants, messages, specification and data in agreement (test/test-surfaces.mjs)', () => childSuite('test-surfaces.mjs', 'SURFACES SUMMARY', { timeoutMs: SURFACES_TIMEOUT_MS }));

  await test('Converter suite: dist/base-from-1.mjs on the two folders of 1.5.3 (test/test-from-1.mjs)', () => childSuite('test-from-1.mjs', 'FROM-1 SUMMARY'));

  await test('Contrib modules suite, JS and Python parity (test/test-contrib.mjs)', () => childSuite('test-contrib.mjs', 'Summary'));

  await test('Build scripts suite: one module inliner, --check modes, guide.change encoding (test/test-build-scripts.mjs)', () => childSuite('test-build-scripts.mjs', 'Summary'));

  await test('Design tokens suite: shared tokens, contrast in both themes, determinism (test/test-tokens.mjs)', () => childSuite('test-tokens.mjs', 'Summary'));

  await test('Guide assets suite: ledger runner refusals and selftest count, decision sheet renderer, digest of the sheets (test/test-guide-assets.mjs)', () => childSuite('test-guide-assets.mjs', 'GUIDE ASSETS SUMMARY'));

  await test('Studio unit suite: build, registers of data-el and messages, modules and components run in Node (test/test-studio-units.mjs)', () => childSuite('test-studio-units.mjs', 'Summary'));

  await test('Release chain and DCO gate: the steps of .github/workflows run against a stand-in gh (test/cases/release-chain.mjs)', () => childSuite('cases/release-chain.mjs', 'RELEASE CHAIN'));

  await test('Hut example: the deposit rate lives only in the checked table and the tool reads it (test/cases/examples-hut-deposit.mjs)', () => childSuite('cases/examples-hut-deposit.mjs', 'EXAMPLES HUT DEPOSIT'));

  await test('Example tools: every example script follows the table it computes (test/cases/examples-tools.mjs)', () => childSuite('cases/examples-tools.mjs', 'EXAMPLES TOOLS'));

  await test('Containment and converter cases of lot B1 (test/cases/paths-containment.mjs)', () => childSuite('cases/paths-containment.mjs', 'PATHS CONTAINMENT'));

  await test('Byte order: digests, sorts and range searches follow UTF-8 byte order (test/cases/format-byte-order.mjs)', () => childSuite('cases/format-byte-order.mjs', 'FORMAT BYTE ORDER'));

  await test('Facts input: a facts text is read as bytes and its parts must form a tree (test/cases/format-facts-input.mjs)', () => childSuite('cases/format-facts-input.mjs', 'FORMAT FACTS INPUT'));

  await test('Line difference: bounded memory, same output as the stated algorithm (test/cases/format-line-difference.mjs)', () => childSuite('cases/format-line-difference.mjs', 'FORMAT LINE DIFFERENCE'));

  await test('Annex A grammar: every line the reader accepts matches the grammar (test/cases/format-grammar.mjs)', () => childSuite('cases/format-grammar.mjs', 'FORMAT GRAMMAR'));

  await test('The oracle: no byte of test/oracle/cp5 changes, it reads every vector as src/core/m.mjs does, and its one known difference from CP5 (test/cases/format-oracle.mjs)', () => childSuite('cases/format-oracle.mjs', 'FORMAT ORACLE'));

  await test('The 2.0 reference reader built beside the CP6 reader: units, strata, gaps, the code register, delivery with Follows:, four kinds, effects, headers, the normaliser, the pages (test/test-m.mjs)', () => childSuite('test-m.mjs', 'M SUMMARY'));

  await test('The generator of the suite: the two conservation laws catch a seeded reader defect, a vector removed without its retirement line fails the manifest, the YAML differential fails on a header two processors read differently (test/test-suite-gen.mjs)', () => childSuite('test-suite-gen.mjs', 'SUITE GENERATOR SUMMARY'));

  await test('Simulation bench suite: key routing of tier 2, --failed, the run store index (test/test-simulation-bench.mjs)', () => childSuite('test-simulation-bench.mjs', 'SIMULATION BENCH SUMMARY'));

  await test('The library of conversation scenes: each scene of its form, its folder built through the public write path in the state its start names and with its recorded digest (test/cases/scenes-build.mjs)', () => childSuite('cases/scenes-build.mjs', 'SCENES BUILD'));

  await test('The readings of a conversation measure: the rule checks graded with node alone, graded records read into readings of conversation checks and kernels (test/cases/scenes-readings.mjs)', () => childSuite('cases/scenes-readings.mjs', 'SCENES READINGS'));

  await test('Studio races, refusals and plurals of lot B8 (test/cases/studio-races.mjs)', () => childSuite('cases/studio-races.mjs', 'STUDIO RACES'));

  await test('Test libraries and readers: fake document, lexer, font reader, doc-check readers, entry names (test/cases/instrument-test-libs.mjs)', () => childSuite('cases/instrument-test-libs.mjs', 'INSTRUMENT TEST LIBS'));

  await test('E2E harness without a browser: waits, register, fixture calls, closes, journey list, restore, bar faults, file names (test/cases/instrument-e2e-harness.mjs)', () => childSuite('cases/instrument-e2e-harness.mjs', 'INSTRUMENT E2E HARNESS'));

  await test('Studio Folder screens: terms of the register, French sentences, look rules (test/cases/studio-folder-screens.mjs)', () => childSuite('cases/studio-folder-screens.mjs', 'STUDIO FOLDER SCREENS'));

  await test('Studio Thing, Try and Change screens (test/cases/studio-thing-try-change-screens.mjs)', () => childSuite('cases/studio-thing-try-change-screens.mjs', 'STUDIO THING TRY CHANGE SCREENS'));

  await test('Studio Runs and Docs screens (test/cases/studio-runs-docs-screens.mjs)', () => childSuite('cases/studio-runs-docs-screens.mjs', 'STUDIO RUNS DOCS SCREENS'));

  await test('Promises of the vision played on today\'s program, each known failure counted with its finding (test/promises.mjs)', () => childSuite('promises.mjs', 'PROMISES SUMMARY'));

  await test('Needs of the redesign held on today\'s program: keep and transition cases pass, each known failure counted with its finding (test/needs.mjs)', () => childSuite('needs.mjs', 'NEEDS SUMMARY', { timeoutMs: NEEDS_TIMEOUT_MS }));

  await test('The index of checks: axes judged, statements held, levels computed (test/test-checks.mjs)', () => childSuite('test-checks.mjs', 'CHECKS INDEX SUMMARY'));

  await test('The runner of the checks: selections, known failures, filters, guards of the scripts (test/test-checks-runner.mjs)', () => childSuite('test-checks-runner.mjs', 'CHECKS RUNNER SUMMARY'));

  await test('The watch and the git matrix: readings, alarms, versions played (test/test-checks-readings.mjs)', () => childSuite('test-checks-readings.mjs', 'CHECKS READINGS SUMMARY'));

  await test('The gates of test/ fail when they should: harness, lexer, open vectors, DCO step, Annex D under an older Python, a case no runner plays (test/cases/instrument-honest-gates.mjs)', () => childSuite('cases/instrument-honest-gates.mjs', 'INSTRUMENT HONEST GATES'));

  await test('No suite touches the person\'s folders: the guard sees a write, runChildSuite and the checks runner hold it, every entry point that starts the program runs under a private home (test/cases/instrument-private-home.mjs)', () => childSuite('cases/instrument-private-home.mjs', 'INSTRUMENT PRIVATE HOME'));

  await test('Operations sweep: at, check remarks, find words, packages --behind, test --play counts, why history (test/cases/operations.mjs)', () => childSuite('cases/operations.mjs', 'OPERATIONS'));

  await test('GitHub files and .gitignore: job time limits counted by check:rules, the secret scan fails closed, secret files ignored, issue forms (test/cases/ci-github-files.mjs)', () => childSuite('cases/ci-github-files.mjs', 'CI GITHUB FILES'));

  await test('The gate: the steps of ci.yml in its order, a receipt for a clean tree only, bound to that tree (test/cases/gate.mjs)', () => childSuite('cases/gate.mjs', 'GATE'));

  await test('Server minors of the sweep SW-server (test/cases/server-hardening.mjs)', () => childSuite('cases/server-hardening.mjs', 'SERVER HARDENING'));

  await test('A long-lived server answers as a fresh one when an input of the state in force moves, and keeps no state in force (test/cases/server-fresh-state.mjs)', () => childSuite('cases/server-fresh-state.mjs', 'SERVER FRESH STATE'));

  await test('Core sweep: the minors of the core modules, each case failing on the code before its fix (test/cases/core-modules.mjs)', () => childSuite('cases/core-modules.mjs', 'CORE MODULES'));

  await test('Strict JSON: every JSON text from outside the call read by the one strict reader, at each place that reads one (test/cases/strict-json.mjs)', () => childSuite('cases/strict-json.mjs', 'STRICT JSON'));

  await test('The agreed state of lot V5a: bindings, chain, side store, lock, user record, closed table of git (test/cases/agreed-state.mjs)', () => childSuite('cases/agreed-state.mjs', 'AGREED STATE'));

  await test('The consent model of lot V5a checked exhaustively within its bounds, three scenarios of the verification included (test/cases/consent-model.mjs)', () => childSuite('cases/consent-model.mjs', 'CONSENT MODEL'));

  await test('Review of 8 December, the write path under consent: lock of undo and drop, faults after the commit, concurrent finish, leftovers (test/cases/consent-write-path.mjs)', () => childSuite('cases/consent-write-path.mjs', 'CONSENT WRITE PATH'));
  await test('Crash tests of lot V5a: a keep killed at every step is finished by the next writing call (test/cases/consent-crash.mjs)', () => childSuite('cases/consent-crash.mjs', 'CONSENT CRASH'));

  await test('The layer under consent as Part 1 states it: keep finishes first, undo tests before it writes, the return after a tool through the placing routine, the undone store (test/cases/consent-layer.mjs)', () => childSuite('cases/consent-layer.mjs', 'CONSENT LAYER'));

  await test('The git binding as Part 1 states it: lock waits, busy, commit and not_agree, agreed-outside-base, why with one rev-parse (test/cases/git-binding.mjs)', () => childSuite('cases/git-binding.mjs', 'GIT BINDING'));

  await test('The members of each answer in the order of Part 1, the state lines, refusals with their next ids (test/cases/answer-members.mjs)', () => childSuite('cases/answer-members.mjs', 'ANSWER MEMBERS'));

  await test('Lookups on the state in force: --state in-force, the block proposed, not in force, hints without near (test/cases/lookups-in-force.mjs)', () => childSuite('cases/lookups-in-force.mjs', 'LOOKUPS IN FORCE'));

  await test('change, keep and undo: their members and the envelope of a writing call as the call leaves the folder (test/cases/answer-writes.mjs)', () => childSuite('cases/answer-writes.mjs', 'ANSWER WRITES'));

  await test('run: the order of its tests, a run past its time limit as a result, its members (test/cases/run-answers.mjs)', () => childSuite('cases/run-answers.mjs', 'RUN ANSWERS'));

  await test('The decisions of lot V5x: the export line, the audit lock left standing, fetch in a repository of its own, dead-ignore, labels by language, framing and 415, R09 with no argument, lanes by path segments, withdrawn options, the harness table of START-HERE (test/cases/cross-cutting-rulings.mjs)', () => childSuite('cases/cross-cutting-rulings.mjs', 'CROSS CUTTING RULINGS'));

  await test('find of lot V5x: the replay of the bench converts with the witness and stops on a refusal, an example line with two targets belongs to both (test/cases/find-replay.mjs)', () => childSuite('cases/find-replay.mjs', 'FIND REPLAY'));

  await test('keep of lot V5x: a path left blocked keeps its intent and is placed by the replay or the next writing call, the harness file under a dot name in both bindings (test/cases/keep-blocked-paths.mjs)', () => childSuite('cases/keep-blocked-paths.mjs', 'KEEP BLOCKED PATHS'));

  await test('The placing routine of lot VCfix: a link that fails puts the old bytes back before anything set aside is removed, or leaves them in aside/ announced, and a keep left blocked is replayed with its edits (test/cases/placing-routine.mjs)', () => childSuite('cases/placing-routine.mjs', 'PLACING ROUTINE'));

  await test('run and at of lot V5x: R01 form gives the value, R02 kind the address, X1 and the run refusals, no page where no declaration governs a part (test/cases/run-at-refusals.mjs)', () => childSuite('cases/run-at-refusals.mjs', 'RUN AT REFUSALS'));

  await test('Stops of run and gates of at over the product of folder states, allowance files, doors and levels, against the rows of I.5.3 (test/cases/run-stops.mjs)', () => childSuite('cases/run-stops.mjs', 'RUN STOPS'));

  await test('The interface suite: every clause of Part 1 named by a vector, six families (q, c, f, r, a, x), each failing on its seeded defect, known marks with their defect entry (test/run-interface.mjs)', () => childSuite('run-interface.mjs', 'INTERFACE SUMMARY', { timeoutMs: INTERFACE_TIMEOUT_MS }));

  // Part 1 gives the two doors the same result (I.4.4, The two doors): every vector is played again through the
  // server, those with no counterpart there skipped with their reason.
  await test('The interface suite through the server door: every vector with a counterpart on the server gives the result of the command line, each family failing on its seeded defect there too (test/run-interface.mjs --door server)', () => childSuite('run-interface.mjs', 'INTERFACE SERVER SUMMARY', { timeoutMs: SERVER_DOOR_TIMEOUT_MS, args: ['--door', 'server'] }));

  await test('find in two layers: sfold and words, --exact, the four laws on every finder, words-1, --kind, the catalogue, the register (test/cases/find-two-layers.mjs)', () => childSuite('cases/find-two-layers.mjs', 'FIND TWO LAYERS'));

  await test('The kernels of lot V7a: start writes the kernel of the call\'s language, the pages variant with Vues:, version lists the four files, the folder language from a rewrapped kernel, the server instructions (test/cases/kernels-start-version.mjs)', () => childSuite('cases/kernels-start-version.mjs', 'KERNELS START VERSION'));

  await test('connect of lot V7a: base connect <harness>, start names it under the marks of the register, the three root remarks, the next id no-kernel (test/cases/connect-harness.mjs)', () => childSuite('cases/connect-harness.mjs', 'CONNECT HARNESS'));

  await test('Harness settings: the readers, the cover test on its vectors and generated spellings, the causes, the registers and their freshness, connect --settings for each harness with clean drafts, the merge, and the server door (test/cases/harness-settings.mjs)', () => childSuite('cases/harness-settings.mjs', 'HARNESS SETTINGS'));

  await test('The reading models of the harness surfaces: each case of the models of Claude Code and the Cursor CLI held by a passing reading of the real harness on the version the drafts name, and a model not held refused (test/cases/harness-models.mjs)', () => childSuite('cases/harness-models.mjs', 'HARNESS MODELS'));

  await test('The spellings of a guarded path in the drafted harness settings: every spelling a volume opens as a settings file, a hook folder, .git or .base asked or denied by each file that says it holds that, as the reading model of its surface decides, the texts of the folder free (test/cases/harness-settings-spellings.mjs)', () => childSuite('cases/harness-settings-spellings.mjs', 'HARNESS SETTINGS SPELLINGS'));

  await test('The examples of lot V7c: valid, no CLAUDE.md, Effect: lines, agreed and tested as a person does, the release kernel byte for byte, the French example (test/cases/examples-shipped.mjs)', () => childSuite('cases/examples-shipped.mjs', 'EXAMPLES SHIPPED'));

  await test('The ported kernel and its START-HERE pages pass every check of test/kernel-port.mjs, and its self-test catches every break (test/kernel-port.mjs)', () => {
    const r = runNode(join(REPO_ROOT, 'test', 'kernel-port.mjs'), [], { cwd: REPO_ROOT, timeoutMs: 120000 });
    assert.equal(r.status, 0, `test/kernel-port.mjs exited ${r.status}:\n${r.stdout.slice(-4000)}${r.stderr.slice(-2000)}`);
    assert.ok(r.stdout.trimEnd().endsWith('every check passes'), r.stdout.slice(-2000));
    const s = runNode(join(REPO_ROOT, 'test', 'kernel-port.mjs'), ['--self-test'], { cwd: REPO_ROOT, timeoutMs: 120000 });
    assert.equal(s.status, 0, `test/kernel-port.mjs --self-test exited ${s.status}:\n${s.stdout.slice(-4000)}${s.stderr.slice(-2000)}`);
    // Its last line: "<script> --self-test: <n> of <n> breaks caught".
    const [caught, , seeded] = (s.stdout.trimEnd().split('\n').pop() ?? '').split(': ').pop()?.split(' ') ?? [];
    assert.ok(caught === seeded && s.stdout.trimEnd().endsWith('breaks caught'), `test/kernel-port.mjs --self-test: not every break caught:\n${s.stdout.slice(-2000)}`);
  });

  await test('The quickstart pages played as written and the first screen of each README (test/quickstart-play.mjs)', async () => {
    const { resolveProgram } = await import('../src/core/programs.mjs');
    if (resolveProgram('sh').path === null) skip(NO_POSIX_SH);
    const r = runNode(join(REPO_ROOT, 'test', 'quickstart-play.mjs'), [], { cwd: REPO_ROOT, timeoutMs: 300000 });
    assert.equal(r.status, 0, `test/quickstart-play.mjs exited ${r.status}:\n${r.stdout.slice(-4000)}${r.stderr.slice(-2000)}`);
  });

  await test('The server of lot V5e: both eras of the protocol, the allowance file, the audit record, --pin, --folders, loopback and private socket binds (test/cases/server-protocol-eras.mjs)', () => childSuite('cases/server-protocol-eras.mjs', 'SERVER PROTOCOL ERAS'));

  await test('The gateway unit of lot V10c: client certificates and the subject, the audit record against its schema, read-only words, the container file, latency, the OAuth recipe (test/cases/contrib-gateway.mjs)', () => childSuite('cases/contrib-gateway.mjs', 'CONTRIB GATEWAY'));

  await test('The server of lot V10a: the tools of CONCEPTION 6.3, the schemas, change, keep and undo with no member of the build, the door with no write, check with packages and behind, from and put confined, R05 not through the server, the pages of a keep beside a mounted package (test/cases/server-tools.mjs)', () => childSuite('cases/server-tools.mjs', 'SERVER TOOLS'));

  await test('The spellings of a guarded path at the server door: seeded variants refused written, put or moved, legitimate writes kept (test/cases/server-door-spellings.mjs)', () => childSuite('cases/server-door-spellings.mjs', 'SERVER DOOR SPELLINGS'));

  await test('The command line of lot V10a: apply, impact and check --report withdrawn, the 1.x words hint change, the registers mark the rows withdrawn (test/cases/cli-withdrawn.mjs)', () => childSuite('cases/cli-withdrawn.mjs', 'CLI WITHDRAWN'));

  await test('The contrib modules of lot V10c on the 2.0 commands: no CP6 word, ci-impact on change --from, sync-feedback through change and keep, the relay on the 2.0 tools (test/cases/contrib-modules.mjs)', () => childSuite('cases/contrib-modules.mjs', 'CONTRIB MODULES'));

  await test('The run clause of lot V5d: coverage by level and door, allowance lines, values by name, the run witness, the private copy, wrote: (test/cases/run-coverage-allowances.mjs)', () => childSuite('cases/run-coverage-allowances.mjs', 'RUN COVERAGE ALLOWANCES'));

  await test('at and why of lot V5d: at <part> prints the page, --brief, why with the rule alone (test/cases/at-why.mjs)', () => childSuite('cases/at-why.mjs', 'AT WHY'));

  await test('The bench tool of lot V5d: the six options that left test run from scripts/bench (test/cases/bench-tool.mjs)', () => childSuite('cases/bench-tool.mjs', 'BENCH TOOL'));

  await test('check --packages and --behind of lot V5d: the listing, behind_hosts, no connection by default (test/cases/packages-check.mjs)', () => childSuite('cases/packages-check.mjs', 'PACKAGES CHECK'));

  await test('C1 packages & change --from pages (test/cases/packages-change-from.mjs)', () => childSuite('cases/packages-change-from.mjs', 'PACKAGES CHANGE FROM'));

  await test('C1 agreements: replay, --back list, kept:, BR2:A, who provenance (test/cases/consent-agreements.mjs)', () => childSuite('cases/consent-agreements.mjs', 'CONSENT AGREEMENTS'));

  await test('C1 write/lock discipline, store audit, stale lock release, signed git (test/cases/write-lock.mjs)', () => childSuite('cases/write-lock.mjs', 'WRITE LOCK'));

  await test('C1 verifier: persistent/ambiguous faults, torn data, 3 lock designs (test/cases/write-path-verifier.mjs)', () => childSuite('cases/write-path-verifier.mjs', 'WRITE PATH VERIFIER'));

  await test('C1 proofs: diff ports, unified judge, mutation, isolation, lock-death probe (test/cases/write-path-proofs.mjs)', () => childSuite('cases/write-path-proofs.mjs', 'WRITE PATH PROOFS'));

  await test('C1 real-port fault injection (test/cases/consent-fault-injection.mjs)', () => childSuite('cases/consent-fault-injection.mjs', 'CONSENT FAULT INJECTION'));

  await test('C1 sync: environment, conflict lineage, moved path, fork recovery, store strangers, sync model (test/cases/sync-services.mjs)', () => childSuite('cases/sync-services.mjs', 'SYNC SERVICES'));

  await test('C7 Windows: shell quoting, CONIN$/CONOUT$, convert.c matrix, Windows ACLs, named pipes, M58 PowerShell quoting, H43 x64 platforms, H82 link failures, X238 OS failure classes (test/cases/platform-windows.mjs)', () => childSuite('cases/platform-windows.mjs', 'PLATFORM WINDOWS'));
  await test('A command line for cmd.exe: the path of a program and its arguments come back as given, over seeded words (test/cases/cmd-quoting.mjs)', () => childSuite('cases/cmd-quoting.mjs', 'CMD QUOTING'));

  await test('Conflict copies product cases (test/cases/conflict-copies.mjs)', () => childSuite('cases/conflict-copies.mjs', 'CONFLICT COPIES'));

  await test('Header writes and closed subset checks (test/cases/header-writes-and-remarks.mjs)', () => childSuite('cases/header-writes-and-remarks.mjs', 'HEADER WRITES AND REMARKS'));

  await test('Seeded property tests of the reader (test/property-reader.mjs)', () => childSuite('property-reader.mjs', 'PROPERTY SUMMARY'));

  await test('C2 lecture: no-symlink reads, total linear parsers, edit locality, determinism (test/cases/format-reading.mjs)', () => childSuite('cases/format-reading.mjs', 'FORMAT READING'));

  await test('C2 format: JSON schema, AR2 B form 3 objects, X107 print framing, AR8 C, Y5 (test/cases/answer-format.mjs)', () => childSuite('cases/answer-format.mjs', 'ANSWER FORMAT'));

  await test('C2 refus: retired words, edit nearest-line threshold, refusal registry gate, next door check (test/cases/refusals-registry.mjs)', () => childSuite('cases/refusals-registry.mjs', 'REFUSALS REGISTRY'));

  await test('C2 accueil: connect merge/snippets, language order, start/1.x, 4-shell completions, harness remarks (test/cases/connect-start-completions.mjs)', () => childSuite('cases/connect-start-completions.mjs', 'CONNECT START COMPLETIONS'));

  await test('C2 entree: no-program anchors and branching START-HERE (test/cases/pages-entry.mjs)', () => childSuite('cases/pages-entry.mjs', 'PAGES ENTRY'));

  await test('C2 properties: seeded totality, store parsers, witness, edit locality, finder order (test/properties.mjs)', () => childSuite('properties.mjs', 'PROPERTIES SUMMARY'));

  await test('C2 differential: disk/git/vector parity, storedForm vs git, corpus replay (test/cases/format-differential.mjs)', () => childSuite('cases/format-differential.mjs', 'FORMAT DIFFERENTIAL'));

  await test('C3 moteur: AR5 C --finder with guard, AR10 order 3 near_words, Y6, jeu-neuf-n2 (test/cases/find-finder-option.mjs)', () => childSuite('cases/find-finder-option.mjs', 'FIND FINDER OPTION'));

  await test('C4 attest prompt localization (test/cases/run-attest-languages.mjs)', () => childSuite('cases/run-attest-languages.mjs', 'RUN ATTEST LANGUAGES'));
  await test('C4 trace-before-act audit, local run-log, and monotonic wait/progress (test/cases/run-audit-log.mjs)', () => childSuite('cases/run-audit-log.mjs', 'RUN AUDIT LOG'));

  await test('The provenance of an allowance: each line allow writes or drops appends its record to the run log, --list reads it back as given, allow_at_terminal asks for the code first (test/cases/allow-provenance.mjs)', () => childSuite('cases/allow-provenance.mjs', 'ALLOW PROVENANCE'));
  await test('The effects and their traces outside consent (allow, run, the audit record, drafts, backends), stopped, torn or failed at every call of the file system (test/cases/record-fault-sweep.mjs)', () => childSuite('cases/record-fault-sweep.mjs', 'RECORD FAULT SWEEP'));
  await test('C4 server concurrency, stdio backpressure, hostile paths, and MCP elicitation (test/cases/server-concurrency-elicitation.mjs)', () => childSuite('cases/server-concurrency-elicitation.mjs', 'SERVER CONCURRENCY ELICITATION'));
  await test('C4 write-mode, config/allowances hardening, and 2026-07-28 revision (test/cases/server-config-modes.mjs)', () => childSuite('cases/server-config-modes.mjs', 'SERVER CONFIG MODES'));
  await test('C4 seeded protocol and HTTP fuzzer against pinned MCP schemas (test/cases/server-protocol-fuzz.mjs)', () => childSuite('cases/server-protocol-fuzz.mjs', 'SERVER PROTOCOL FUZZ'));
  await test('C4 lossless CSV/TSV table importer with exact checksums and waiting-file keep (test/cases/import-table-lossless.mjs)', () => childSuite('cases/import-table-lossless.mjs', 'IMPORT TABLE LOSSLESS'));
  await test('C4 reproducible MCPB bundle builder (test/cases/release-mcpb-bundle.mjs)', () => childSuite('cases/release-mcpb-bundle.mjs', 'RELEASE MCPB BUNDLE'));
  await test('Audit record fragments, stderr forwarding, and CLI BASE_AUDIT (test/cases/server-audit-record.mjs)', () => childSuite('cases/server-audit-record.mjs', 'SERVER AUDIT RECORD'));
  await test('Server configuration loading and overrides (test/cases/server-config.mjs)', () => childSuite('cases/server-config.mjs', 'SERVER CONFIG'));
  await test('HTTP door auth, origin, headers, and ext-call (test/cases/server-http-door.mjs)', () => childSuite('cases/server-http-door.mjs', 'SERVER HTTP DOOR'));
  await test('MCP server additions and resources (test/cases/server-mcp-resources.mjs)', () => childSuite('cases/server-mcp-resources.mjs', 'SERVER MCP RESOURCES'));
  await test('MCP responses against pinned 2025-11-25 and 2026-07-28 schemas (test/cases/server-mcp-schemas.mjs)', () => childSuite('cases/server-mcp-schemas.mjs', 'SERVER MCP SCHEMAS'));
  await test('Named server/tool defects regression suite (test/cases/server-named-defects.mjs)', () => childSuite('cases/server-named-defects.mjs', 'SERVER NAMED DEFECTS'));
  await test('Planted BASE state server tests (test/cases/server-planted-state.mjs)', () => childSuite('cases/server-planted-state.mjs', 'SERVER PLANTED STATE'));
  await test('Tool execution return, git hooks, and signal handling (test/cases/run-return-signals.mjs)', () => childSuite('cases/run-return-signals.mjs', 'RUN RETURN SIGNALS'));
  await test('Tool execution return extra: refused store, vanished link, SIGINT/SIGKILL (test/cases/run-return-faults.mjs)', () => childSuite('cases/run-return-faults.mjs', 'RUN RETURN FAULTS'));
  await test('Tool test-examples runner (test/cases/examples-test-runner.mjs)', () => childSuite('cases/examples-test-runner.mjs', 'EXAMPLES TEST RUNNER'));
  await test('Measure M55 audit forms (test/cases/audit-forms.mjs)', () => childSuite('cases/audit-forms.mjs', 'AUDIT FORMS'));
  await test('Measure M59 run-in-copy (test/cases/run-in-copy.mjs)', () => childSuite('cases/run-in-copy.mjs', 'RUN IN COPY'));
  await test('Measure M60 tool sandbox (test/cases/run-tool-sandbox.mjs)', () => childSuite('cases/run-tool-sandbox.mjs', 'RUN TOOL SANDBOX'));

  await test('Chantier C5 Studio & interface (X112, X117, X124, X135, X109, X308) (test/cases/studio-interface.mjs)', () => childSuite('cases/studio-interface.mjs', 'STUDIO INTERFACE'));

  await test('Chantier C6 langues (AR7 B, X9, H12, X125: DE & IT across CLI, Studio, converter, export) (test/cases/languages.mjs)', () => childSuite('cases/languages.mjs', 'LANGUAGES'));

  await test('Legal checks and third-party copyright holder guard (test/cases/check-legal.mjs)', () => childSuite('cases/check-legal.mjs', 'CHECK LEGAL SUMMARY'));

  await test('scripts/check-rules.mjs on a scratch copy: a violation names its file, rule and command, a stale ceiling fails until --lower, a ceiling that rose fails --against, an unpinned tool exits 2 (test/cases/instrument-check-rules.mjs)', () => childSuite('cases/instrument-check-rules.mjs', 'INSTRUMENT CHECK RULES'));

  await test('The blocking review findings B1 to B7 of lot C1, each case failing on the code before its fix (test/cases/write-path-faults.mjs)', () => childSuite('cases/write-path-faults.mjs', 'WRITE PATH FAULTS'));

  await test('The major review findings M1 to M10 of lot C1, each case failing on the code before its fix (test/cases/write-path-hardening.mjs)', () => childSuite('cases/write-path-hardening.mjs', 'WRITE PATH HARDENING'));

  await test('The finders of the register that are not shipped and what serves every finder: their names and constants, the honesty of each ~ entry, the finder cached per state (test/cases/find-engine.mjs)', () => childSuite('cases/find-engine.mjs', 'FIND ENGINE SUMMARY'));

  await test('The calls of git of every operation, the same on 10 notes and on 1000, and on a folder of 300 notes and 50 commits, each within a bound that may only fall (test/cases/git-calls.mjs)', () => childSuite('cases/git-calls.mjs', 'GIT CALLS'));

  await test('The person\'s index around a keep under git: a keep killed before each of its calls, then the finish, leaves the agreed blob in the index (test/cases/git-index-crash.mjs)', () => childSuite('cases/git-index-crash.mjs', 'GIT INDEX'));

  await test('The versions of git: above the newest version played every answer carries git-newer-than-tested, at it none does (test/cases/git-versions.mjs)', () => childSuite('cases/git-versions.mjs', 'GIT VERSIONS'));

  await test('change --pages in a folder met for the first time: refused while an agreed face is not met here, the next call is change (test/cases/pages-not-met.mjs)', () => childSuite('cases/pages-not-met.mjs', 'PAGES NOT MET'));

  await test('undo of a folder renamed by case alone returns it under the spelling of K, its text kept (test/cases/undo-one-target.mjs)', () => childSuite('cases/undo-one-target.mjs', 'UNDO ONE TARGET'));

  await test('The undone store on the real file system: no entry leaves it but by undo --drop, and undo --drop loses no entry that a keep makes while it runs (test/cases/undone-purge.mjs)', () => childSuite('cases/undone-purge.mjs', 'UNDONE PURGE'));

  await test('--help and -h of every name print what base help prints, exit 0 (test/cases/cli-help.mjs)', () => childSuite('cases/cli-help.mjs', 'CLI HELP'));

  await test('The hints that say why: R01 form with the value as given, the variants of the next: lines, help in the language of the call (test/cases/cli-hints.mjs)', () => childSuite('cases/cli-hints.mjs', 'CLI HINTS'));

  await test('Each cause of the closed registry prints its own sentence, in English and in French (test/cases/cli-registers.mjs)', () => childSuite('cases/cli-registers.mjs', 'CLI REGISTERS'));

  await test('The next: line run-result of run: each of its sentences starts as a sentence, in every shipped language (test/cases/run-next-lines.mjs)', () => childSuite('cases/run-next-lines.mjs', 'RUN NEXT LINES'));

  await test('The export of Studio reads the agreed state once, the page and the fonts of the guide weigh what their ceilings allow, no answer of at holds the withdrawn kind (test/cases/studio-export-weights.mjs)', () => childSuite('cases/studio-export-weights.mjs', 'STUDIO EXPORT WEIGHTS'));

  await test('Packages: pin in each language of the reserved words, the origin table read by the names of its columns, fetch and its commit, check --behind on https only, the undo options of the product (test/cases/packages-pin-fetch.mjs)', () => childSuite('cases/packages-pin-fetch.mjs', 'PACKAGES PIN FETCH'));

  await test('The witnesses carry the whole SHA-256 of their text, and the bytes of a proposal read back as one pair (test/cases/witness-encoding.mjs)', () => childSuite('cases/witness-encoding.mjs', 'WITNESS ENCODING'));
} finally {
  rmSync(workRoot, { recursive: true, force: true });
}

finish();
