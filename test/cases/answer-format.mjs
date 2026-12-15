#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["sound-incremental-verification"]},"title":{"en":"Format cases (`test/cases/answer-format.mjs`): envelope JSON Schema from `results.tsv`, named-object envelopes, `lines: <n>` / `end of print`, provider conflict separation, and `met_nothing`.","fr":"Cas format (`test/cases/answer-format.mjs`): schéma JSON d'enveloppe depuis `results.tsv`, enveloppes en objets nommés, `lines: <n>` et `end of print`, séparation des copies en conflit et `met_nothing`."}}
// Group A (format): A49 (JSON Schema generated from results.tsv), X4 (AR2 B named objects everywhere, refusal as
// object, no `columns`, form 3, member order matches results.tsv, evolution rule ignores unknown members), X6 (AR8 C:
// conflict-names in ring 3, zero N420 vectors in suite/), X107 (text print opens with `lines: <n>` and closes with
// `end of print`, JSON carries `lines`), Y5 (`met_nothing` definition outside `--exact` and partition sentence).

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { REPO_ROOT, createSuite, runNode } from '../lib/harness.mjs';
import { tableMembers } from '../lib/part1.mjs';
import { parseResultsTsv, validateSchema } from '../../scripts/envelope-schema.mjs';
import { callRecord } from '../../src/server/audit.mjs';
import { refuseIncomplete } from '../../src/ops/test.mjs';
import { createMessageCatalog } from '../../src/core/messages.mjs';
import { parseFacts } from '../../src/core/facts.mjs';
import { readState } from '../../src/core/m/program.mjs';
import { runMain } from '../../src/cli.mjs';

const { test, finish } = createSuite({ summary: 'ANSWER FORMAT', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const SCHEMA = JSON.parse(readFileSync(join(REPO_ROOT, 'suite-interface', 'envelope.schema.json'), 'utf8'));
const RESULTS_BY_OP = parseResultsTsv(readFileSync(join(REPO_ROOT, 'suite-interface', 'results.tsv'), 'utf8'));
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-c2-format-')));

/** @param {string} dir @param {string[]} args @param {Record<string, unknown>} [opts] */
/** @param {string} dir @param {string[]} args @param {Record<string, unknown>} [opts] */
function runJson(dir, args, opts = {}) {
  const r = runNode(CLI, ['-C', dir, '--json', ...args], opts);
  return { status: r.status, env: JSON.parse(r.stdout), stderr: r.stderr };
}
/** @param {string} op */
const opMembers = (op) => (RESULTS_BY_OP.get(op) ?? []).map((m) => m.member);

try {
  const dir = join(work, 'hut');
  mkdirSync(join(dir, 'sales', 'quote'), { recursive: true });
  writeFileSync(join(dir, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n\n## Rules\n\n### Discount cap\n\nNever exceed 15%.\n');
  writeFileSync(join(dir, 'sales', 'AGENTS.md'), '# Sales\n\nSales desk.\n');
  writeFileSync(join(dir, 'sales', 'quote', 'SKILL.md'), '---\nname: quote\ndescription: "Draft a customer quote."\n---\n# Quote\n\nApply [cap](../../AGENTS.md#discount-cap).\n');

  await test('A49 + X4: find, at, why, check, facts, change, keep, undo produce valid form-3 object envelopes with no columns', () => {
    const ch = runJson(dir, ['change']);
    assert.equal(ch.status, 0);
    assert.equal(ch.env.form, 3);
    assert.equal(Object.hasOwn(ch.env, 'columns'), false, 'envelope must not carry columns');
    assert.deepEqual(validateSchema(ch.env, SCHEMA), [], JSON.stringify(ch.env));
    assert.deepEqual(tableMembers(ch.env.result), opMembers('change'));

    const kp = runJson(dir, ['keep', ch.env.result.witness]);
    assert.equal(kp.status, 0);
    assert.deepEqual(validateSchema(kp.env, SCHEMA), [], JSON.stringify(kp.env));
    assert.deepEqual(tableMembers(kp.env.result), opMembers('keep'));

    const fi = runJson(dir, ['find', 'quote']);
    assert.equal(fi.status, 0);
    assert.deepEqual(validateSchema(fi.env, SCHEMA), [], JSON.stringify(fi.env));
    assert.deepEqual(tableMembers(fi.env.result), opMembers('find'));
    assert.ok(fi.env.result.rows.length > 0 && !Array.isArray(fi.env.result.rows[0]));
    assert.equal(fi.env.result.rows[0].address, 'sales/quote');
    assert.ok(fi.env.result.rows[0].matched.length > 0 && !Array.isArray(fi.env.result.rows[0].matched[0]));
    assert.equal(fi.env.result.rows[0].matched[0].word, 'quote');

    const at = runJson(dir, ['at', 'sales/quote']);
    assert.equal(at.status, 0);
    assert.deepEqual(validateSchema(at.env, SCHEMA), [], JSON.stringify(at.env));
    assert.deepEqual(tableMembers(at.env.result), opMembers('at'));
    assert.ok(at.env.result.delivered.length > 0 && !Array.isArray(at.env.result.delivered[0]));

    const why = runJson(dir, ['why', '.#discount-cap', 'sales/quote']);
    assert.equal(why.status, 0);
    assert.deepEqual(validateSchema(why.env, SCHEMA), [], JSON.stringify(why.env));
    assert.deepEqual(tableMembers(why.env.result), opMembers('why'));

    const chk = runJson(dir, ['check']);
    assert.equal(chk.status, 0);
    assert.deepEqual(validateSchema(chk.env, SCHEMA), [], JSON.stringify(chk.env));
    assert.deepEqual(tableMembers(chk.env.result), opMembers('check'));
    assert.equal(chk.env.result.summary[0].valid, true);

    const fa = runJson(dir, ['facts', 'state']);
    assert.equal(fa.status, 0);
    assert.deepEqual(validateSchema(fa.env, SCHEMA), [], JSON.stringify(fa.env));
    assert.ok(Array.isArray(fa.env.result.lines[0]), 'facts lines remain format arrays');
  });

  await test('A49 + X4: refusal is an object {code, cause, message, argument}, falsified vector fails schema, unknown extra member passes', () => {
    const ref = runJson(dir, ['at', 'no-such-thing']);
    assert.equal(ref.status, 2);
    assert.equal(ref.env.form, 3);
    assert.equal(Object.hasOwn(ref.env, 'columns'), false);
    assert.equal(ref.env.refusal.code, 'R02');
    assert.equal(ref.env.refusal.cause, 'names nothing');
    assert.equal(typeof ref.env.refusal.message, 'string');
    assert.equal(ref.env.refusal.argument, 'no-such-thing');
    assert.deepEqual(validateSchema(ref.env, SCHEMA), [], JSON.stringify(ref.env));

    // Evolution rule: unknown extra member is ignored and validates cleanly
    const withExtra = { ...ref.env, future_member: 'ignored-by-client' };
    assert.deepEqual(validateSchema(withExtra, SCHEMA), []);

    // Falsified vector (tuple refusal or `columns` present) fails schema
    const badTupleRefusal = { ...ref.env, refusal: ['R02', 'names nothing', 'msg', 'x'] };
    assert.ok(validateSchema(badTupleRefusal, SCHEMA).length > 0, 'tuple refusal must fail schema');
    const badColumns = { ...ref.env, columns: {} };
    assert.ok(validateSchema(badColumns, SCHEMA).length > 0, 'presence of columns must fail schema');
  });

  await test('X107: text print opens with `lines: <n>` and closes with `end of print`, and JSON carries `lines`', () => {
    const dir2 = join(work, 'x107');
    mkdirSync(dir2, { recursive: true });
    writeFileSync(join(dir2, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n');
    const txt = runNode(CLI, ['-C', dir2, 'change']);
    assert.equal(txt.status, 0, txt.stderr);
    const json = runJson(dir2, ['change']);
    assert.equal(json.status, 0);
    assert.equal(Number.isInteger(json.env.result.lines), true);
    assert.ok(json.env.result.lines >= 3);
    const outLines = txt.stdout.trimEnd().split('\n');
    const firstPrintIdx = outLines.findIndex((l) => /^lines: \d+$/.test(l));
    const endPrintIdx = outLines.indexOf('end of print');
    assert.ok(firstPrintIdx >= 0, `print must open with lines: <n>:\n${txt.stdout}`);
    assert.ok(endPrintIdx > firstPrintIdx, `print must close with end of print:\n${txt.stdout}`);
    const declared = Number(outLines[firstPrintIdx].slice('lines: '.length));
    assert.equal(endPrintIdx - firstPrintIdx + 1, declared, 'declared line count must equal actual print line count');
    assert.equal(json.env.result.lines, declared, 'JSON result.lines must match text print line count');
  });

  await test('X6: AR8 C: zero N420 vectors in suite/, conflict-names lives in data/ (ring 3)', () => {
    const vectors = gunzipSync(readFileSync(join(REPO_ROOT, 'suite', 'vectors.jsonl.gz'))).toString('utf8').split('\n').filter(Boolean);
    const n420 = vectors.filter((l) => l.includes('"N420"'));
    assert.equal(n420.length, 0, `expected 0 N420 vectors in suite/, found ${n420.length}`);
    const conflictFile = readFileSync(join(REPO_ROOT, 'data', 'conflict-names.tsv'), 'utf8');
    assert.ok(conflictFile.includes('OneDrive') || conflictFile.includes('conflicted copy'));
  });

  await test('Y5: Part 1 states met_nothing outside --exact consistently with stem/near-word finders', () => {
    const prog = readFileSync(join(REPO_ROOT, 'specs', 'program.md'), 'utf8');
    assert.ok(prog.includes('met_nothing') && prog.includes('meets no thing searched literally') || prog.includes('meet no thing searched literally'));
    assert.ok(prog.includes('may still appear in a `matched` entry'), 'Part 1 must allow a met_nothing word to carry non-literal ~ matches without --exact');
  });

  // --- B2: new fault repair & R05 argument ---
  await test('X4 (B2): change with a new fault sets repair and keep R05 argument names code and place', () => {
    const d = join(work, 'b2-fault');
    mkdirSync(join(d, 'sales', 'quote'), { recursive: true });
    writeFileSync(join(d, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n');
    writeFileSync(join(d, 'sales', 'AGENTS.md'), '# Sales\n');
    writeFileSync(join(d, 'sales', 'quote', 'SKILL.md'), '---\nname: quote\ndescription: "Draft quote."\n---\n# Quote\n\nOk.\n');
    const init = runJson(d, ['change']);
    assert.equal(runJson(d, ['keep', init.env.result.witness]).status, 0);
    // Introduce a broken link (E300)
    writeFileSync(join(d, 'sales', 'quote', 'SKILL.md'), '---\nname: quote\ndescription: "Draft quote."\n---\n# Quote\n\nSee [missing](../../no-such.md).\n');
    const ch = runJson(d, ['change']);
    assert.equal(ch.status, 0);
    assert.equal(ch.env.result.refused, 'new fault');
    assert.ok(ch.env.result.findings.gained.length > 0);
    assert.equal(typeof ch.env.result.findings.gained[0].repair, 'string', 'stopped finding must carry non-null repair');
    const kp = runJson(d, ['keep', ch.env.result.witness]);
    assert.equal(kp.status, 2);
    assert.equal(kp.env.refusal.code, 'R05');
    assert.equal(kp.env.refusal.cause, 'new fault');
    assert.ok(!kp.env.refusal.argument.includes('undefined'), `R05 argument must not contain undefined: ${kp.env.refusal.argument}`);
    assert.match(kp.env.refusal.argument, /E\d{3} /);
  });

  // --- B3: form-3 named objects in test, allow (grant), refuseIncomplete, and runMain R09 ---
  await test('X4 (B3): test, allow grant, refuseIncomplete, and runMain R09 emit form-3 named objects', async () => {
    const d = join(work, 'b3-ops');
    mkdirSync(join(d, 'ops', 'calc'), { recursive: true });
    writeFileSync(join(d, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n');
    writeFileSync(join(d, 'ops', 'AGENTS.md'), '# Ops\n');
    writeFileSync(join(d, 'ops', 'calc', 'echo.mjs'), 'process.stdout.write(process.argv[2] || "");\n');
    writeFileSync(
      join(d, 'ops', 'calc', 'SKILL.md'),
      '---\nname: calc\ndescription: "Calculate."\n---\n# Calc\n\n## Tool: echo\nScript: echo.mjs\nInput: x, text\nEffect: ops.echo (none): echoes its input\n\n| x | gives |\n| --- | --- |\n| hi | hi |\n\n## Tool: ext\nScript: echo.mjs\nInput: x, text\nEffect: ops.ext (idempotent): external call\n\n| x | gives |\n| --- | --- |\n| hi | hi |\n',
    );
    writeFileSync(join(d, 'examples.md'), '# Examples\n\n- calculate => ops/calc\n');
    const init = runJson(d, ['change']);
    assert.equal(runJson(d, ['keep', init.env.result.witness]).status, 0);

    const allowFile = join(work, 'b3-allow.jsonl');
    const allow = runJson(d, ['allow', '* (none)', '--allowances', allowFile]);
    assert.equal(allow.status, 0);
    assert.ok(allow.env.result.tools.length > 0);
    assert.equal(Array.isArray(allow.env.result.tools[0]), false, 'allow grant tools must be form-3 objects');
    assert.equal(allow.env.result.tools[0].tool, 'ops/calc#tool-echo');
    assert.ok(allow.env.result.left_out.length > 0);
    assert.equal(Array.isArray(allow.env.result.left_out[0]), false, 'allow grant left_out must be form-3 objects');
    assert.equal(allow.env.result.left_out[0].tool, 'ops/calc#tool-ext');
    // Commit grant, modify script, keep, then renew to verify `changes` rows are form-3 objects
    assert.equal(runJson(d, ['allow', '* (none)', '--expect', allow.env.result.digest, '--allowances', allowFile]).status, 0);
    writeFileSync(join(d, 'ops', 'calc', 'echo.mjs'), 'process.stdout.write((process.argv[2] || "").trim());\n');
    const upd = runJson(d, ['change']);
    assert.equal(runJson(d, ['keep', upd.env.result.witness]).status, 0);
    const renew = runJson(d, ['allow', '* (none)', '--allowances', allowFile]);
    assert.equal(renew.status, 0);
    assert.ok(renew.env.result.changes.length > 0);
    assert.equal(Array.isArray(renew.env.result.changes[0]), false, 'allow grant changes must be form-3 objects');
    assert.equal(renew.env.result.changes[0].change, 'changed');
    assert.equal(renew.env.result.changes[0].tool, 'ops/calc#tool-echo');

    const tst = runJson(d, ['test']);
    assert.ok(tst.env.result.tools.length > 0);
    assert.equal(Array.isArray(tst.env.result.tools[0]), false, 'test tools rows must be form-3 objects');
    assert.equal(tst.env.result.tools[0].example, 'ops/calc#tool-echo[hi]');
    assert.ok(tst.env.result.finding.length > 0);
    assert.equal(Array.isArray(tst.env.result.finding[0]), false, 'test finding rows must be form-3 objects');
    assert.equal(tst.env.result.finding[0].verdict, 'holds');

    // refuseIncomplete emits form-3 finding objects
    const badFacts = parseFacts(readState(new Map([['AGENTS.md', Buffer.from('# Hut\nBASE: 2.0.\n\n## Rules\n\n### Bad\n\nSee [x](missing.md).\n')]])).facts);
    /** @type {{ findings?: Array<{ code?: string }> } | null} */
    let caught = null;
    try {
      refuseIncomplete(badFacts, createMessageCatalog('en'));
    } catch (e) {
      caught = /** @type {{ findings?: Array<{ code?: string }> }} */ (e);
    }
    assert.ok(caught && Array.isArray(caught.findings) && caught.findings.length > 0);
    assert.equal(Array.isArray(caught.findings[0]), false, 'refuseIncomplete findings must be form-3 objects');
    assert.equal(typeof caught.findings[0].code, 'string');

    // runMain R09 fallback emits form-3 refusal object
    let out = '';
    const origWrite = process.stdout.write.bind(process.stdout);
    const origErr = process.stderr.write.bind(process.stderr);
    process.stdout.write = (chunk) => { out += String(chunk); return true; };
    process.stderr.write = () => true;
    try {
      const code = await runMain(['--json'], async () => { throw new Error('boom'); });
      assert.equal(code, 3);
    } finally {
      process.stdout.write = origWrite;
      process.stderr.write = origErr;
    }
    const r09 = JSON.parse(out);
    assert.equal(Array.isArray(r09.refusal), false, 'runMain R09 refusal must be a form-3 object');
    assert.equal(r09.refusal.code, 'R09');
    assert.equal(r09.refusal.cause, 'defect');
  });

  // --- B4: server audit refusal formatting ---
  await test('X4 (B4): server audit records form-3 refusal code and cause, never undefined', () => {
    const rec = callRecord({
      folder: join(work, 'hut-audit'),
      subject: null,
      tool: 'at',
      envelope: {
        operation: 'at',
        arguments: { address: 'missing' },
        digest: 'sha256:00',
        exit: 2,
        refusal: { code: 'R02', cause: 'names nothing', message: 'Names nothing.', argument: 'missing' },
      },
      wordsOf: () => null,
      allowance: null,
    });
    assert.equal(rec.refusal, 'R02 names nothing');
  });

  // --- B5: contrib/ci-impact.mjs works with form-3 findings and due items ---
  await test('X4 (B5): contrib/ci-impact.mjs reports form-3 errors, due items, and ratchet findings without TypeError', () => {
    const dBefore = join(work, 'b5-before');
    const dAfter = join(work, 'b5-after');
    mkdirSync(dBefore, { recursive: true });
    mkdirSync(dAfter, { recursive: true });
    writeFileSync(join(dBefore, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n');
    writeFileSync(join(dAfter, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n\n## Rules\n\n### Review prices\nDue: 2026-01-01\n\nSee [broken](missing.md).\n');
    const r = runNode(join(REPO_ROOT, 'contrib', 'ci-impact.mjs'), ['-C', dAfter, '--from', `dir:${dBefore}`, '--on', '2026-12-06', '--base', CLI]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /1 error\(s\)/, `expected 1 error in summary table:\n${r.stdout}`);
    assert.match(r.stdout, /1 due item\(s\)/, `expected 1 due item:\n${r.stdout}`);
    assert.match(r.stdout, /E302/, `expected E302 listed:\n${r.stdout}`);
    assert.match(r.stdout, /2026-01-01/, `expected due date listed:\n${r.stdout}`);
  });

  // --- B8: specs/program.md Part 1 and Part 2 specify form-3 [{...}] without [[...]] or active columns ---
  await test('X4 (B8): specs/program.md Part 1 (I.5) and Part 2 use form-3 [{...}] with no [[...]] result tables', () => {
    const prog = readFileSync(join(REPO_ROOT, 'specs', 'program.md'), 'utf8');
    const p1Start = prog.indexOf('### I.5.2');
    const p1End = prog.indexOf('## I.6');
    const p1Ops = prog.slice(p1Start, p1End);
    assert.equal(/\|\s*`\[\[/.test(p1Ops) || /`\[\[[^\]]+\]\]`/.test(p1Ops), false, 'Part 1 I.5 must not contain [[...]] form-2 types');
    const p2Env = prog.slice(prog.indexOf('### 2.2'), prog.indexOf('### 2.3'));
    assert.equal(p2Env.includes('| `columns` |'), false, 'Part 2.2 must not specify columns as an active envelope member');
  });

  // --- M1: tight JSON Schema (no {} holes) + live validation of all 9 operations including run, undo, check --on, at tool ---
  await test('A49 (M1): envelope schema types nested members without {} holes and validates all 9 live operations', () => {
    // Verify nested members reject wrong types (proving no `{}` holes)
    const badCheckSummary = {
      base: '2.0', issue: '2.0', form: 3, format: '2.0', operation: 'check', arguments: {}, source: 'disk',
      state: ['valid'], digest: 'sha256:' + '0'.repeat(64), exit: 0, refusal: null, findings: [], head: [], next: [],
      result: {
        summary: [{ valid: 'not-a-bool', parts: 1, ways: 0, followed_only: 0, rules: 0, tables: 0, tools: 0, information: 0, errors: 0, notices: 0 }],
        errors: 0, notices: 0, findings: [], partial: { out: 0, gaps: 0, sound: 1 }, due: null, due_unread: null, remarks: [],
        tree_hash: 'sha256:' + '0'.repeat(64), semantic_tree_hash: 'sha256:' + '0'.repeat(64),
      },
    };
    assert.ok(validateSchema(badCheckSummary, SCHEMA).length > 0, 'check.summary[].valid must reject string');

    const badRunClosure = {
      base: '2.0', issue: '2.0', form: 3, format: '2.0', operation: 'run', arguments: {}, source: 'disk',
      state: ['valid'], digest: 'sha256:' + '0'.repeat(64), exit: 0, refusal: null, findings: [], head: [], next: [],
      result: {
        tool: 't', connector: null, inputs: [], effect: 'x', script: 'a.mjs', closure: { files: 'bad', bytes: 10 },
        digest: 'sha256:' + '0'.repeat(64), allowance: null, environment: null, env: [], executed: 'yes', code: 0, output: '', wrote: null, witness: null,
      },
    };
    assert.ok(validateSchema(badRunClosure, SCHEMA).length > 0, 'run.closure.files must reject string');

    // Validate live envelopes for ALL 9 operations including check --on, at with tool+walk, undo --list, undo, and run
    const d9 = join(work, 'm1-all9');
    mkdirSync(join(d9, 'ops', 'calc'), { recursive: true });
    writeFileSync(join(d9, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n\n## Rules\n\n### Review\nDue: 2026-01-01 check rates\n\nCheck prices.\n');
    writeFileSync(join(d9, 'ops', 'AGENTS.md'), '# Ops\n');
    writeFileSync(join(d9, 'ops', 'calc', 'echo.mjs'), 'process.stdout.write(process.argv[2] || "");\n');
    writeFileSync(
      join(d9, 'ops', 'calc', 'SKILL.md'),
      '---\nname: calc\ndescription: "Calculate."\n---\n# Calc\n\n## Tool: echo\nScript: echo.mjs\nInput: x, text\nEffect: ops.echo (none): echoes input\n\n| x | gives |\n| --- | --- |\n| hi | hi |\n',
    );
    const ch9 = runJson(d9, ['change']);
    assert.equal(ch9.status, 0);
    assert.deepEqual(validateSchema(ch9.env, SCHEMA), [], JSON.stringify(ch9.env));
    const kp9 = runJson(d9, ['keep', ch9.env.result.witness]);
    assert.equal(kp9.status, 0);
    assert.deepEqual(validateSchema(kp9.env, SCHEMA), [], JSON.stringify(kp9.env));

    // check --on
    const chkOn = runJson(d9, ['check', '--on', '2026-12-06']);
    assert.equal(chkOn.status, 0);
    assert.deepEqual(validateSchema(chkOn.env, SCHEMA), [], JSON.stringify(chkOn.env));
    assert.equal(chkOn.env.result.due.length, 1);

    // at with tools & walk
    const atWay = runJson(d9, ['at', 'ops/calc']);
    assert.equal(atWay.status, 0);
    assert.deepEqual(validateSchema(atWay.env, SCHEMA), [], JSON.stringify(atWay.env));
    assert.ok(atWay.env.result.tools.length > 0 && atWay.env.result.walk.length > 0);

    // run
    const allowFile = join(work, 'm1-allow.jsonl');
    const al = runJson(d9, ['allow', 'ops/calc#tool-echo', '--allowances', allowFile]);
    assert.equal(runJson(d9, ['allow', 'ops/calc#tool-echo', '--expect', al.env.result.digest, '--allowances', allowFile]).status, 0);
    const rn = runJson(d9, ['run', 'ops/calc#tool-echo', 'hello', '--allowances', allowFile]);
    assert.equal(rn.status, 0, JSON.stringify(rn.env));
    assert.deepEqual(validateSchema(rn.env, SCHEMA), [], JSON.stringify(rn.env));
    assert.deepEqual(tableMembers(rn.env.result), opMembers('run'));

    // undo --list and live undo
    writeFileSync(join(d9, 'ops', 'AGENTS.md'), '# Ops\n\nUnsaved draft.\n');
    const chDraft = runJson(d9, ['change']);
    assert.equal(chDraft.status, 0);
    const undoList = runJson(d9, ['undo', '--list']);
    assert.equal(undoList.status, 0);
    assert.deepEqual(validateSchema(undoList.env, SCHEMA), [], JSON.stringify(undoList.env));
    const undoLive = runJson(d9, ['undo', chDraft.env.result.witness]);
    assert.equal(undoLive.status, 0, JSON.stringify(undoLive.env));
    assert.deepEqual(validateSchema(undoLive.env, SCHEMA), [], JSON.stringify(undoLive.env));
    assert.deepEqual(tableMembers(undoLive.env.result), opMembers('undo'));

    // check --json on empty/non-BASE folder (null counts in summary) and on examples/mountain-hut (integer argument in remarks)
    const emptyDir = join(work, 'm1-empty');
    mkdirSync(emptyDir, { recursive: true });
    const chkEmpty = runJson(emptyDir, ['check']);
    assert.deepEqual(validateSchema(chkEmpty.env, SCHEMA), [], JSON.stringify(chkEmpty.env));
    assert.equal(chkEmpty.env.result.summary[0].parts, null);
    const chkHut = runJson(join(REPO_ROOT, 'examples', 'mountain-hut'), ['check']);
    assert.equal(chkHut.status, 0, JSON.stringify(chkHut.env));
    assert.deepEqual(validateSchema(chkHut.env, SCHEMA), [], JSON.stringify(chkHut.env));
    assert.ok(chkHut.env.result.remarks.some((/** @type {{ argument?: unknown }} */ r) => typeof r.argument === 'number'));
  });

  await test('C2 finitions: buildVerifyReportObject aligns on checkForm and mixed-EOL replace preserves CRLF', async () => {
    const { buildVerifyReportObject, opCheck } = await import('../../src/ops/check.mjs');
    const { loadState } = await import('../../src/core/sources.mjs');
    const hut = join(REPO_ROOT, 'examples', 'mountain-hut');
    const st = loadState('disk', { standDir: hut });
    const chk = opCheck(st, {}, /** @type {any} */ (createMessageCatalog('en')));
    const rep = buildVerifyReportObject(st.facts, chk.result, null);
    assert.equal(typeof rep.summary.parts, 'number', 'verify report summary must be a named object');
    assert.ok(rep.remarks.every((/** @type {{ kind?: unknown }} */ r) => r && !Array.isArray(r) && typeof r.kind === 'string'), 'verify report remarks must be named objects');

    // Mixed-EOL replace: replacing a multi-line span that contains CRLF preserves CRLF on inserted line breaks.
    const mixDir = join(work, 'c2-m5-mixed-eol');
    mkdirSync(mixDir, { recursive: true });
    writeFileSync(join(mixDir, 'AGENTS.md'), '# Mix\nBASE: 2.0.\n');
    writeFileSync(join(mixDir, 'note.md'), '# Note\n\nline1\nline2\r\nline3\r\n');
    const edits = `${JSON.stringify(['replace', 'note.md', 'line1\nline2\nline3', 'a\nb\nc'])}\n`;
    const chg = runJson(mixDir, ['change', '--edits', '-'], { input: edits });
    assert.equal(chg.status, 0, JSON.stringify(chg.env));
    const kept = runJson(mixDir, ['keep', chg.env.result.witness, '--edits', '-'], { input: edits });
    assert.equal(kept.status, 0, JSON.stringify(kept.env));
    const after = readFileSync(join(mixDir, 'note.md'), 'utf8');
    assert.ok(after.includes('a\r\nb\r\nc\r\n'), `expected CRLF preserved in replaced block, got ${JSON.stringify(after)}`);
  });

  await test('O1-S2: relative --put file resolves against standDir consistently across Part 1, Part 2, and CLI', () => {
    const putDir = join(work, 'o1-s2-put');
    mkdirSync(join(putDir, 'sub'), { recursive: true });
    writeFileSync(join(putDir, 'AGENTS.md'), '# Root\nBASE: 2.0.\n');
    writeFileSync(join(putDir, '.in.txt'), '# From root\n');
    writeFileSync(join(putDir, 'sub', '.in.txt'), '# From sub\n');
    const res = runJson(join(putDir, 'sub'), ['change', '--put', 'notes.md=.in.txt']);
    assert.equal(res.status, 0, JSON.stringify(res.env));
    assert.ok(res.env.result.patch.includes('+# From sub'), `relative --put must read from standDir: ${res.env.result.patch}`);
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
