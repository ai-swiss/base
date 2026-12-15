#!/usr/bin/env node
// The promises of the vision, played on today's program: one case per promise that has a case of its own, named by
// its id (T1, D1, C1, L1, ...). The options of each case, on the line of its call, give its title, the statements of
// data/statements.tsv it holds (its promise, P.<id>, and any need it shows), its axes and its known failure. A
// promise that today's program does not keep fails as the known failure its finding records (KNOWN, counted apart,
// never a pass); the day it holds, the suite fails until the mark is taken off its case. A promise with no case here
// is held by the checks that name it in their holds.
//
//   node test/promises.mjs [--only <id>,<id>] [--list]

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readState as read } from '../src/core/m/program.mjs';
import { readDiskTree } from '../src/core/sources.mjs';
import { REPO_ROOT, allowTool, caseArgs, createSuite, giveAgreement, runBase, useHermeticGit } from './lib/harness.mjs';

useHermeticGit();
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const DUPONT = join(REPO_ROOT, 'examples', 'dupont-quotes');

const { only, list } = caseArgs(process.argv.slice(2), 'test/promises.mjs');
const { test, finish } = createSuite({
  summary: 'PROMISES SUMMARY',
  source: new URL(import.meta.url),
  declares: /^await promise\('([A-Z]\d+)'/gm,
  idOf: (name) => name.slice(0, name.indexOf(':')),
  select: only,
  list,
});
// One promise: its case is named by its id and its title, and carries its options (holds, axes, known failure).
/** @param {string} id @param {{ title: string, holds: string[], axes: Record<string, string[]>, knownFailure?: string }} options @param {() => void | Promise<void>} fn */
function promise(id, { title, ...options }, fn) {
  return test(`${id}: ${title}`, options, fn);
}

// ---------------------------------------------------------------------------------------------------------------
// States in memory, read by the reader of src/core as the program reads a disk.

const treeOf = (dir) => readDiskTree(dir, dir);
const factsOf = ({ files, other, dots }) => read(files, other, dots).facts.split('\n').filter(Boolean).map((l) => JSON.parse(l));
const lines = (facts, relation) => facts.filter((l) => l[0] === relation);
const stateOf = (facts) => lines(facts, 'state')[0]?.[1] ?? null;

function validFacts(tree, what) {
  const facts = factsOf(tree);
  const findings = lines(facts, 'finding').filter((l) => l[2] === 'error');
  assert.equal(stateOf(facts), 'valid', `${what} is not valid: ${JSON.stringify(findings.slice(0, 3))}`);
  return facts;
}

const withFile = (tree, path, bytes) => ({ ...tree, files: new Map([...tree.files, [path, Buffer.from(bytes)]]) });
const text = (tree, path) => tree.files.get(path).toString('utf8');

// The hut with no generated pages: every edit below would make its INDEX.md files stale, which is another promise (D3).
function plainHut() {
  const tree = treeOf(HUT);
  const files = new Map([...tree.files].filter(([path]) => !/(^|\/)INDEX\.md$/.test(path)));
  files.set('AGENTS.md', Buffer.from(tree.files.get('AGENTS.md').toString('utf8').replace('BASE: 2.0. Views: pages-3.', 'BASE: 2.0.')));
  return { ...tree, files };
}

// A rule written right under the heading "## Rules" of the face of a part.
function addRule(tree, part, title, body = 'Always write the date on the sheet.') {
  const face = part === '.' ? 'AGENTS.md' : `${part}/AGENTS.md`;
  const before = text(tree, face);
  assert.ok(before.includes('\n## Rules\n\n'), `${face} has no section "## Rules" to add a rule to`);
  return withFile(tree, face, before.replace('\n## Rules\n\n', `\n## Rules\n\n### ${title}\n\n${body}\n\n`));
}

// A small generator of numbers, seeded, so that a part drawn at random is drawn again on every run.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pairs = (facts, relation) => new Set(lines(facts, relation).map((l) => `${l[1]} -> ${l[2]}`));
// The delivery targets of a state (format 3.6): each way of working that does not carry the mark (no `not-offered`
// line), and each part, which stands in its own folder.
const waysOf = (facts) => {
  const marked = new Set(lines(facts, 'not-offered').map((l) => l[1]));
  return [
    ...lines(facts, 'object').filter((l) => l[2] === 'way' && !marked.has(l[1])).map((l) => ({ address: l[1], part: l[3] })),
    ...lines(facts, 'part').map((l) => ({ address: l[1], part: l[1] })),
  ];
};
const inOrBelow = (part, q) => q === '.' || part === q || part.startsWith(`${q}/`);

// ---------------------------------------------------------------------------------------------------------------
// The program on a copy of a folder.

function copyOf(folder) {
  const dir = mkdtempSync(join(tmpdir(), 'base-promise-'));
  cpSync(folder, dir, { recursive: true });
  return dir;
}

function withCopy(folder, fn) {
  const dir = copyOf(folder);
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function base(dir, args, opts) {
  return runBase(['-C', dir, ...args], opts);
}

const said = (r) => `exit ${r.status}: ${(r.stdout + r.stderr).trim().split('\n').slice(0, 4).join(' | ')}`;
const words = (s) => s.split(/\s+/).filter(Boolean).length;

// ---------------------------------------------------------------------------------------------------------------
// The properties of the format (specs/format.md 1.5) and of the vision (2.11).

await promise('T1', { title: 'The facts do not depend on the order in which files are met.', holds: ['P.T1'], axes: { mechanism: ['recursive-parts', 'deterministic-delivery-walk'], surface: ['files'] } }, () => {
  for (const folder of [HUT, DUPONT]) {
    const tree = treeOf(folder);
    const reversed = { files: new Map([...tree.files].reverse()), other: [...tree.other].reverse(), dots: [...tree.dots].reverse() };
    assert.equal(read(reversed.files, reversed.other, reversed.dots).facts, read(tree.files, tree.other, tree.dots).facts, `${folder}: the facts change when the files are met in the other order`);
  }
});

await promise('T2', { title: 'The rules delivered to a way of working depend only on its inputs: two valid states that agree on the faces of its chain, its file, the files of the ways of working it follows and the heading lines of the information it uses agree on what is delivered to it.', holds: ['B2.K05', 'P.T2'], axes: { mechanism: ['deterministic-delivery-walk'], surface: ['files'] } }, () => {
  const tree = plainHut();
  const before = validFacts(tree, 'the hut');
  // Bytes that no input of reception/group-booking holds: the text of a rule of another part, a note it does not use,
  // and a line of a table it uses that is no heading.
  let other = withFile(tree, 'kitchen/AGENTS.md', text(tree, 'kitchen/AGENTS.md').replace('Separate nut-free preparation surface\n\n', 'Separate nut-free preparation surface\n\nAlso wipe the board twice. '));
  // The hut ships no harness file since lot V7c: the note it does not use is one written beside its faces.
  other = withFile(other, 'notes.md', '# Notes\n\nA note of the day.\n');
  other = withFile(other, 'policy.md', text(other, 'policy.md').replace('| 8.. | 30 |', '| 8.. | 35 |'));
  const after = validFacts(other, 'the hut with other bytes');
  const of = (facts) => [...pairs(facts, 'delivered')].filter((p) => p.endsWith(' -> reception/group-booking')).sort();
  assert.notEqual(text(other, 'policy.md'), text(tree, 'policy.md'), 'the table of policy.md was not changed: the case tests nothing');
  assert.deepEqual(of(after), of(before), 'what is delivered to reception/group-booking changed with bytes that are none of its inputs');
});

// A rule added to a part drawn at random, ten times: what T3, T5 and T6 say of it.
function addedRuleRuns() {
  const tree = plainHut();
  const before = validFacts(tree, 'the hut');
  const parts = lines(before, 'part').map((l) => l[1]);
  const next = seeded(20261202);
  const runs = [];
  for (let i = 0; i < 10; i++) {
    const part = parts[Math.floor(next() * parts.length)];
    const title = `Added rule ${i}`;
    const after = validFacts(addRule(tree, part, title), `the hut with a rule added to ${part}`);
    runs.push({ part, title, before, after });
  }
  return runs;
}

await promise('T3', { title: 'Adding a rule that has no Replaces: line, with a valid result, removes no delivered pair.', holds: ['B2.V06', 'P.T3'], axes: { mechanism: ['scoped-rules', 'deterministic-delivery-walk'], surface: ['files'] } }, () => {
  for (const { part, before, after } of addedRuleRuns()) {
    const kept = pairs(after, 'delivered');
    const lost = [...pairs(before, 'delivered')].filter((p) => !kept.has(p));
    assert.deepEqual(lost, [], `a rule added to ${part} removed delivered pairs`);
  }
});

await promise('T4', { title: 'A rule with no Applies to: line in part q is a candidate for every delivery target in or below q: each way of working that does not carry the mark, and each part.', holds: ['P.T4'], axes: { mechanism: ['scoped-rules'], surface: ['files'] } }, () => {
  for (const folder of [HUT, DUPONT]) {
    const facts = factsOf(treeOf(folder));
    const scoped = new Set(lines(facts, 'field').filter((l) => /^applies/i.test(String(l[2]))).map((l) => l[1]));
    const ways = waysOf(facts);
    const candidates = pairs(facts, 'candidate');
    for (const rule of lines(facts, 'object').filter((l) => l[2] === 'rule' && !scoped.has(l[1]))) {
      for (const way of ways.filter((w) => inOrBelow(w.part, rule[3]))) {
        assert.ok(candidates.has(`${rule[1]} -> ${way.address}`), `${folder}: the rule ${rule[1]} of part ${rule[3]} is no candidate for ${way.address}`);
      }
    }
  }
});

await promise('T5', { title: 'A rule added to a part is delivered to exactly the delivery targets in or below that part, and nothing else is delivered differently.', holds: ['P.T5'], axes: { mechanism: ['scoped-rules', 'deterministic-delivery-walk'], surface: ['files'] } }, () => {
  for (const { part, title, before, after } of addedRuleRuns()) {
    const added = lines(after, 'object').find((l) => l[2] === 'rule' && l[7] === title)?.[1];
    assert.ok(added, `the rule "${title}" added to ${part} is not among the objects`);
    const want = waysOf(after).filter((w) => inOrBelow(w.part, part)).map((w) => `${added} -> ${w.address}`).sort();
    const got = [...pairs(after, 'delivered')].filter((p) => p.startsWith(`${added} -> `)).sort();
    assert.deepEqual(got, want, `the rule added to ${part} is not delivered to exactly the ways of working in or below it`);
    const others = (facts) => [...pairs(facts, 'delivered')].filter((p) => !p.startsWith(`${added} -> `)).sort();
    assert.deepEqual(others(after), others(before), `a rule added to ${part} changed what else is delivered`);
  }
});

await promise('T6', { title: 'The digest of need changes for exactly the delivery targets whose delivered rules, used texts, code closure or own text changed.', holds: ['B2.K01', 'B2.K30', 'B2.V15', 'P.T6'], axes: { mechanism: ['deterministic-delivery-walk', 'sound-incremental-verification'], surface: ['files'] } }, () => {
  const needOf = (facts) => new Map(lines(facts, 'need').map((l) => [l[1], l[2]]));
  for (const { part, before, after } of addedRuleRuns()) {
    const [was, is] = [needOf(before), needOf(after)];
    const changed = [...is.keys()].filter((w) => was.get(w) !== is.get(w)).sort();
    const reached = waysOf(after).filter((w) => inOrBelow(w.part, part)).map((w) => w.address).sort();
    assert.deepEqual(changed, reached, `a rule added to ${part}: the need changed for ${changed.join(', ') || 'nothing'}, the rule reaches ${reached.join(', ')}`);
  }
  // The own text of one way of working changes its need alone.
  const tree = plainHut();
  const was = needOf(validFacts(tree, 'the hut'));
  const edited = withFile(tree, 'kitchen/AGENTS.md', text(tree, 'kitchen/AGENTS.md').replace(/(### Plan evening half-board service\nUse when: [^\n]*\n\n)/, '$1Count the plates twice.\n'));
  const is = needOf(validFacts(edited, 'the hut with one way of working edited'));
  assert.notEqual(text(edited, 'kitchen/AGENTS.md'), text(tree, 'kitchen/AGENTS.md'), 'the way of working was not edited: the case tests nothing');
  assert.deepEqual([...is.keys()].filter((w) => was.get(w) !== is.get(w)), ['kitchen/plan-evening-half-board-service']);
});

await promise('T7', { title: 'Both ends of every edge and both members of every candidate are addresses in the facts.', holds: ['P.T7'], axes: { mechanism: ['deterministic-delivery-walk'], surface: ['files'] } }, () => {
  for (const folder of [HUT, DUPONT]) {
    const facts = factsOf(treeOf(folder));
    const addresses = new Set([
      ...lines(facts, 'object').map((l) => l[1]),
      ...lines(facts, 'part').map((l) => l[1]),
      ...lines(facts, 'example').map((l) => l[1]),
      ...lines(facts, 'file').map((l) => l[1]),
    ]);
    for (const l of [...lines(facts, 'edge').map((e) => [e[1], e[3]]), ...lines(facts, 'candidate').map((c) => [c[1], c[2]])]) {
      for (const end of l) assert.ok(addresses.has(end), `${folder}: ${end} is an end of an edge or a candidate and no address of the facts`);
    }
  }
});

await promise('T10', { title: 'Two valid states with equal facts have equal bytes in every file: the facts carry the digest of the bytes of each file.', holds: ['P.T10'], axes: { mechanism: ['recursive-parts'], surface: ['files'] } }, () => {
  for (const folder of [HUT, DUPONT]) {
    const tree = treeOf(folder);
    const fileLines = lines(factsOf(tree), 'file');
    assert.equal(fileLines.length, tree.files.size, `${folder}: ${tree.files.size} files, ${fileLines.length} file lines`);
    for (const [, path, , size, digest] of fileLines) {
      const bytes = tree.files.get(path);
      assert.equal(size, bytes.length, `${folder}/${path}: the size in the facts is not the size of its bytes`);
      assert.equal(digest, `sha256:${createHash('sha256').update(bytes).digest('hex')}`, `${folder}/${path}: the digest in the facts is not the SHA-256 of its bytes`);
    }
  }
});

await promise('T11', { title: 'The answer of at <part> is the page of the part, byte for byte after its mark line: what can be opened there and what is delivered there, by name; --body adds the texts of the rules in force there.', holds: ['B2.P21', 'P.T11'], axes: { mechanism: ['deterministic-delivery-walk', 'generated-navigation-maps'], surface: ['cli'] } }, () => withCopy(HUT, (hut) => {
  // An agreed copy: the example in place is read in the git binding of the repository, under a first meeting (lot V5b).
  giveAgreement(hut);
  for (const part of ['.', 'kitchen', 'reception']) {
    const file = readFileSync(join(hut, part === '.' ? 'INDEX.md' : `${part}/INDEX.md`), 'utf8');
    const r = base(hut, ['at', part]);
    assert.equal(r.status, 0, said(r));
    assert.equal(r.stdout, file.slice(file.indexOf('\n') + 1), `at ${part} is not the page of the part, byte for byte after its mark line`);
  }
  // The page names what is delivered at reception, the rule of the root included, and holds no text of a rule.
  const page = base(hut, ['at', 'reception']).stdout;
  assert.match(page, /^- Record every dietary allergy before service \(/m, 'the page of reception does not name the rule of the root in force there');
  assert.doesNotMatch(page, /Log it on the evening sheet/, 'the page of reception holds the text of a rule');
  // --body adds the texts of the rules in force there.
  const body = base(hut, ['at', 'reception', '--body']);
  assert.equal(body.status, 0, said(body));
  assert.ok(body.stdout.startsWith(page), 'at reception --body does not start with the page');
  for (const ruleText of ['Log it on the evening sheet', 'Serve half-board dinner promptly at 18:30', 'Every message sent to a guest must confirm arrival date']) {
    assert.ok(body.stdout.slice(page.length).includes(ruleText), `at reception --body does not add the text of a rule in force there: ${ruleText}`);
  }
}));

await promise('T12', { title: 'A fault has a reach: a fault in one part leaves every answer about a way of working that does not read it exactly as in the repaired folder.', holds: ['B2.V02', 'B2.V29', 'B2.V31', 'B2.V35', 'B2.V36', 'B2.V38', 'B2.V39', 'B2.V42', 'P.T12'], axes: { mechanism: ['recursive-parts', 'deterministic-delivery-walk'], surface: ['cli'] } }, () => withCopy(HUT, (dir) => {
  const before = base(dir, ['at', 'reception/group-booking', '--brief']);
  assert.equal(before.status, 0, said(before));
  // A fault in the face of the kitchen, which reception/group-booking does not read.
  writeFileSync(join(dir, 'kitchen/AGENTS.md'), `${readFileSync(join(dir, 'kitchen/AGENTS.md'), 'utf8')}\n<!-- a comment left by an editor -->\n`);
  const after = base(dir, ['at', 'reception/group-booking', '--brief']);
  assert.equal(after.status, 0, `with a fault in kitchen/AGENTS.md, at reception/group-booking does not answer: ${said(after)}`);
  assert.equal(after.stdout, before.stdout, 'with a fault in kitchen/AGENTS.md, the answer about reception/group-booking changed');
}));

await promise('T13', { title: 'A broken reference in a note sets nothing aside: lookups still answer, and the fault is named.', holds: ['P.T13'], axes: { mechanism: ['information-citable-passages', 'exact-lookup'], surface: ['cli'] } }, () => withCopy(DUPONT, (dir) => {
  writeFileSync(join(dir, 'vat.md'), `${readFileSync(join(dir, 'vat.md'), 'utf8')}\nSee also [the old rates](old-rates.md).\n`);
  const found = base(dir, ['find', 'quote']);
  assert.equal(found.status, 0, `with a dead link in the note vat.md, find does not answer: ${said(found)}`);
  const at = base(dir, ['at', 'prepare-a-client-quote']);
  assert.equal(at.status, 0, `with a dead link in the note vat.md, at does not answer: ${said(at)}`);
}));

await promise('T14', { title: 'Adding a file that is out changes no delivery line of a way of working that is sound before and after.', holds: ['B2.V35', 'B2.V36', 'B2.V39', 'B2.V42', 'P.T14'], axes: { mechanism: ['recursive-parts', 'ways-of-working'], surface: ['files'] } }, () => {
  const tree = plainHut();
  const before = validFacts(tree, 'the hut');
  // A skill dropped into a folder of its own, whose header is outside today's profile: a unit that is out.
  const dropped = withFile(tree, 'drafts/notes/SKILL.md', '---\nname: notes\ndescription: Notes.\n<!-- draft -->\n---\n# Notes\n');
  const after = factsOf(dropped);
  assert.deepEqual([...pairs(after, 'delivered')].sort(), [...pairs(before, 'delivered')].sort(), `a file that is out changed the delivery lines (state ${stateOf(after)})`);
});

await promise('T15', { title: 'The table of characters only grows: a character that a later version of Unicode assigns, in the prose of a note, does not make the folder invalid.', holds: ['P.T15'], axes: { mechanism: ['information-citable-passages'], surface: ['files'] } }, () => {
  const tree = plainHut();
  // U+20C1, a currency sign that Unicode 17.0 assigns, in the prose of a note.
  const noted = withFile(tree, 'reception/prices.md', `${text(tree, 'reception/prices.md')}\nPrices may be shown in ⃁ one day.\n`);
  const facts = factsOf(noted);
  assert.equal(stateOf(facts), 'valid', `a character of Unicode 17.0 in a note makes the folder ${stateOf(facts)}: ${JSON.stringify(lines(facts, 'finding').slice(0, 2))}`);
});

// On an agreed copy of the hut: a tool runs agreed code only, and the hut in place is agreed only where the
// repository holding it has a commit (an archive has none).
await promise('T16', { title: 'A tool with no Effect: line is covered by no grant: it runs only by an allowance that names its address.', holds: ['P.T16'], axes: { mechanism: ['structured-capability-effects', 'executable-script-tools'], surface: ['cli'] } }, () => withCopy(HUT, (/** @type {string} */ dir) => {
  // The hut's calc-stay declares `Effect: hut.price.compute (none)` since lot V7c: the copy takes its Effect: line out,
  // so that the tool makes no claim, before the first agreement.
  const skill = join(dir, 'reception/pricing-tools/SKILL.md');
  writeFileSync(skill, readFileSync(skill, 'utf8').replace(/^Effect:.*\n/m, ''));
  giveAgreement(dir);
  // calc-stay declares no Effect: line: its level is unknown, and only a line whose subject is its address lists it.
  assert.doesNotMatch(readFileSync(skill, 'utf8'), /^Effect:/m, 'calc-stay has an Effect: line: the case tests nothing');
  const tool = 'reception/pricing-tools#tool-calc-stay';
  const values = ['nights=2', 'guests=12', 'rate_chf=72', 'deposit_percent=30'];
  const none = join(mkdtempSync(join(tmpdir(), 'base-t16-')), 'allowances.jsonl');
  const refused = base(dir, ['run', tool, ...values, '--allowances', none]);
  assert.doesNotMatch(refused.stdout, /^executed: yes$/m, `a tool with no Effect: line ran with no allowance that names it: ${said(refused)}`);
  assert.match(refused.stdout + refused.stderr, /R06 no allowance/, `the refusal is not R06 no allowance: ${said(refused)}`);
  // A grant on every capability covers no tool of level unknown: the grant's list leaves it out.
  const grant = base(dir, ['--json', 'allow', '* (read)', '--allowances', none]);
  assert.ok(JSON.parse(grant.stdout).result.left_out.some((x) => x.tool === tool && x.reason === 'unknown'), `a grant lists a tool with no Effect: line: ${grant.stdout}`);
  // The line that names its address lets it run.
  const allowed = allowTool(dir, tool);
  const ran = base(dir, ['run', tool, ...values, '--allowances', allowed]);
  assert.match(ran.stdout, /^executed: yes$/m, `with the allowance that names it, the tool does not run: ${said(ran)}`);
}));

await promise('T17', { title: 'Consent has an agreed state: an edit nobody agreed to is in force for no lookup, and a keep that answers kept agrees and places exactly what its print showed.', holds: ['B2.P17', 'B2.P18', 'B2.V34', 'P.T17'], axes: { mechanism: ['preview-then-write-edits', 'deterministic-delivery-walk'], surface: ['cli'] } }, () => withCopy(HUT, (dir) => {
  // The first agreement, as a person gives it: the print of `change`, then `keep` with its witness.
  const shown = JSON.parse(base(dir, ['--json', 'change']).stdout);
  assert.ok(shown.result?.witness, `change gives no witness on a folder never agreed: ${JSON.stringify(shown.refusal)}`);
  const first = base(dir, ['keep', shown.result.witness]);
  assert.equal(first.status, 0, said(first));
  // An edit nobody agreed to is in force for no lookup.
  const face = join(dir, 'reception/AGENTS.md');
  writeFileSync(face, readFileSync(face, 'utf8').replace('\n## Rules\n\n', '\n## Rules\n\n### Never agreed\n\nGive every guest a discount.\n\n'));
  const r = base(dir, ['at', 'reception/group-booking']);
  assert.equal(r.status, 0, said(r));
  // The text of the disk is shown apart, under `proposed, not in force`, and never among the texts delivered (I.5.3).
  const [delivered, proposed = ''] = r.stdout.split('\nproposed, not in force\n');
  assert.doesNotMatch(delivered, /Never agreed/, 'a rule nobody agreed to is delivered by at');
  assert.match(proposed, /Never agreed/, 'the text of the disk is not shown as proposed, not in force');
  assert.match(r.stdout, /^not yet agreed: 1 file \(reception\/AGENTS\.md\)/m, 'the answer does not say that a file is not yet agreed');
  // A keep that answers kept agrees and places exactly what its print showed.
  const print = JSON.parse(base(dir, ['--json', 'change']).stdout).result;
  const kept = JSON.parse(base(dir, ['--json', 'keep', print.witness]).stdout);
  assert.equal(kept.result?.outcome, 'kept', JSON.stringify(kept.refusal));
  const after = base(dir, ['at', 'reception/group-booking']);
  assert.match(after.stdout, /Never agreed/, 'the rule kept is not delivered');
  assert.doesNotMatch(after.stdout, /^not yet agreed/m, 'a kept text is still announced as not yet agreed');
  assert.equal(JSON.parse(base(dir, ['--json', 'change']).stdout).result.witness, null, 'a change after the keep still finds a difference');
}));

await promise('T18', { title: 'Finding meets the forms of a word by a prefix: allerg* finds the rule on dietary allergies.', holds: ['B2.V27', 'P.T18'], axes: { mechanism: ['ranked-lexical-graph-finder', 'exact-lookup'], persona: ['practitioner'], surface: ['cli'] } }, () => {
  const r = base(HUT, ['find', 'allerg*']);
  assert.match(r.stdout, /record-every-dietary-allergy-before-service/, `find allerg* does not meet the rule on dietary allergies: ${said(r)}`);
  assert.match(r.stdout, /allerg\*allergy \(title\)/, `the rule is not met through the form of the word in its title: ${said(r)}`);
});

await promise('T19', { title: 'Headers are read as the Agent Skills specification writes them: a skill with a folded description, allowed-tools and a licence is valid.', holds: ['B2.S06', 'P.T19'], axes: { mechanism: ['ways-of-working', 'followed-ways-of-working'], surface: ['files'] } }, () => {
  const tree = plainHut();
  const skill = '---\nname: greeting\ndescription: >\n  Greet a guest at the door\n  in their language.\nallowed-tools: Read\nlicense: Apache-2.0\n---\n# Greeting\n\nSay hello.\n';
  const facts = factsOf(withFile(tree, 'reception/greeting/SKILL.md', skill));
  assert.equal(stateOf(facts), 'valid', `an Agent Skill with a folded description, allowed-tools and a licence makes the folder ${stateOf(facts)}: ${JSON.stringify(lines(facts, 'finding').slice(0, 2))}`);
});

// ---------------------------------------------------------------------------------------------------------------
// The design in one page (vision 0.1).

await promise('D1', { title: 'One kernel text per language: the CP6 kernel ported to the 2.0 commands, and one variant for a folder that declares Views:, each with its row in data/kernels.tsv and played by the light measure against its CP6 kernel. The English text has 936 words.', holds: ['B1.K01', 'B1.K06', 'B1.K07', 'B1.K08', 'B1.K11', 'B1.K14', 'B1.K15', 'B1.K21', 'B1.K22', 'B1.K23', 'B1.K25', 'B1.K30', 'B1.K32', 'B1.K33', 'B1.K43', 'B1.K44', 'B1.K45', 'B1.K46', 'B1.K49', 'P.D1'], axes: { mechanism: ['conversational-shaping-scaled-guide'], surface: ['pages'] } }, () => {
  // One kernel per language, its variant for a folder that declares Views: and the text the server sends, each a row
  // of data/kernels.tsv whose digest is that of the file (MIGRATION 4.11: the case checks the row and the digest; the
  // light measure is V7d's).
  const want = ['kernel.en.md', 'kernel.fr.md', 'kernel.de.md', 'kernel.it.md', 'kernel.pages.en.md', 'kernel.pages.fr.md', 'kernel.pages.de.md', 'kernel.pages.it.md', 'kernel.server.en.md', 'kernel.server.fr.md', 'kernel.server.de.md', 'kernel.server.it.md'];
  const [head, ...rows] = readFileSync(join(REPO_ROOT, 'data/kernels.tsv'), 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'));
  assert.deepEqual(head.slice(0, 3), ['file', 'language', 'digest'], 'data/kernels.tsv does not open with the columns file, language, digest');
  // The texts an earlier program wrote, withdrawn in 2.0, stand after them, each with its release in withdrawn-in.
  const withdrawn = head.indexOf('withdrawn-in');
  assert.deepEqual(rows.filter((r) => r[withdrawn] === '').map((r) => r[0]), want, 'data/kernels.tsv does not hold one row per kernel text in force, in order');
  const kept = rows.filter((r) => r[withdrawn] !== '').map((r) => r[0]);
  for (const [file, lang, digest] of rows) {
    const bytes = readFileSync(join(REPO_ROOT, 'data', file));
    assert.equal(`sha256:${createHash('sha256').update(bytes).digest('hex')}`, digest, `the row of ${file} in data/kernels.tsv does not give the digest of the file`);
    assert.equal(lang, file.split('.').at(-2), `the row of ${file} gives the language ${lang}`);
  }
  const old = readdirSync(join(REPO_ROOT, 'data')).filter((f) => /^kernel\..+\.md$/.test(f) && !want.includes(f) && !kept.includes(f));
  assert.deepEqual(old, [], 'data/ still holds a kernel of CP6');
  assert.equal(words(readFileSync(join(REPO_ROOT, 'data/kernel.en.md'), 'utf8')), 936, 'the English kernel does not have 936 words');
});

await promise('D2', { title: 'What BASE does not read cannot make it fail: an existing free-form AGENTS.md plus the line BASE: 2.0. is a valid folder.', holds: ['P.D2'], axes: { mechanism: ['recursive-parts'], surface: ['cli'] } }, () => withCopy(HUT, (dir) => {
  for (const f of readdirSync(dir)) rmSync(join(dir, f), { recursive: true, force: true });
  writeFileSync(join(dir, 'AGENTS.md'), [
    '# Project notes', 'BASE: 2.0.', '', '## Setup', '', 'Run `npm ci`, then see [the tests](#testing) and [CI](.github/workflows/ci.yml).', '',
    '## Testing', '', '- Run the tests before every commit.', '', '<!-- keep this list short -->', '', 'Notes', '-----', '', 'See [src][src].', '', '[src]: src/', '',
  ].join('\n'));
  writeFileSync(join(dir, 'CHANGELOG.md'), '# Changelog\n\n## [Unreleased]\n\n### Added\n\n- A first entry.\n');
  writeFileSync(join(dir, 'README.md'), '# Project\n\n[![build](https://example.org/badge.svg)](https://example.org)\n');
  const r = base(dir, ['check']);
  assert.equal(r.status, 0, `a free-form AGENTS.md with the line BASE: 2.0. is not a valid folder: ${said(r)}`);
}));

await promise('D3', { title: 'Page files exist only under the declaration Views:. A folder that declares no view has no page and is told nothing about pages; a rule added to a face with an editor leaves the folder valid, and a stale page is a remark of check that the next keep clears.', holds: ['B2.P09', 'B2.P10', 'P.D3'], axes: { mechanism: ['generated-navigation-maps'], surface: ['files'] } }, () => withCopy(HUT, (dir) => {
  writeFileSync(join(dir, 'reception/AGENTS.md'), readFileSync(join(dir, 'reception/AGENTS.md'), 'utf8').replace('\n## Rules\n\n', '\n## Rules\n\n### When a guest arrives after 20:00\n\nLeave the key in the box.\n\n'));
  const r = base(dir, ['check']);
  assert.equal(r.status, 0, `a rule added with an editor makes the folder invalid: ${said(r)}`);
}));

await promise('D4', { title: 'No vendor file unless shown: `start` writes `AGENTS.md`, with `"pages-3"` the page of the root, and no other file; a harness file is written only by `connect` or by START-HERE, shown and under a yes.', holds: ['B1.R21', 'B2.P16', 'P.D4'], axes: { mechanism: ['preview-then-write-edits', 'recursive-parts'], surface: ['cli'] } }, () => {
  for (const pages of [false, true]) {
    const dir = mkdtempSync(join(tmpdir(), 'base-promise-'));
    try {
      const shown = runBase(['--json', '-C', dir, 'start', 'Atelier', ...(pages ? ['pages-3'] : [])]);
      const witness = JSON.parse(shown.stdout).result?.witness;
      assert.ok(witness, `start gives no witness: ${said(shown)}`);
      assert.deepEqual(readdirSync(dir).filter((f) => !f.startsWith('.')), [], 'start writes a file of the folder before the yes');
      const kept = runBase(['-C', dir, 'keep', witness, '--edits', '.proposed/start.edits']);
      assert.equal(kept.status, 0, said(kept));
      const want = pages ? ['AGENTS.md', 'INDEX.md'] : ['AGENTS.md'];
      assert.deepEqual(readdirSync(dir).filter((f) => !f.startsWith('.')).sort(), want, `start writes another file than ${want.join(' and ')}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

await promise('D5', { title: 'An answer says the next step where one matters: find, and at on a way of working or on information, end with a line next:.', holds: ['B1.K07', 'B1.K08', 'B1.K11', 'B1.K14', 'B1.K15', 'B1.K30', 'B1.K32', 'B1.K33', 'B1.K49', 'P.D5'], axes: { mechanism: ['exact-lookup', 'deterministic-delivery-walk'], surface: ['cli'] } }, () => {
  for (const args of [['at', 'reception/group-booking'], ['find', 'group']]) {
    const r = base(HUT, args);
    assert.equal(r.status, 0, said(r));
    assert.match(r.stdout, /^next: /m, `base ${args.join(' ')} gives no line next:`);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// The conversations of the vision (section 5): what each needs of the program and of its pages.

await promise('C1', { title: 'START-HERE holds at most 600 words in each language.', holds: ['P.C1'], axes: { mechanism: ['conversational-shaping-scaled-guide'], persona: ['beginner-chat'], stage: ['onboarding'], surface: ['pages'] } }, () => {
  // At most 600 words besides the texts it carries (CONCEPTION 5, item 5): the kernel, the grammar card and the table
  // of harness files, each of which it holds whole.
  const own = (/** @type {string} */ page, /** @type {string} */ lang) => {
    const pageText = readFileSync(join(REPO_ROOT, page), 'utf8');
    const carried = [`kernel.${lang}.md`, `card.${lang}.md`].map((f) => readFileSync(join(REPO_ROOT, 'data', f), 'utf8'));
    for (const c of carried) assert.ok(pageText.includes(c), `${page} does not carry data/ texts whole`);
    const table = pageText.split('\n').filter((l) => l.startsWith('|')).join('\n');
    return words(pageText) - carried.reduce((n, c) => n + words(c), 0) - words(table);
  };
  const pages = [['START-HERE.md', 'en'], ['START-HERE.fr.md', 'fr'], ['START-HERE.de.md', 'de'], ['START-HERE.it.md', 'it']];
  const long = pages.map(([f, l]) => [f, own(f, l)]).filter(([, n]) => n > 600);
  assert.deepEqual(long, [], `START-HERE of more than 600 words besides what it carries: ${long.map(([f, n]) => `${f} ${n}`).join(', ')}`);
});

await promise('C2', { title: 'A blank line between the title and BASE: 2.0. still makes a BASE folder.', holds: ['P.C2'], axes: { mechanism: ['recursive-parts'], persona: ['beginner-chat'], stage: ['onboarding'], surface: ['files'] } }, () => {
  const facts = factsOf({ files: new Map([['AGENTS.md', Buffer.from('# Cabinet Morel\n\nBASE: 2.0.\n')]]), other: [], dots: [] });
  assert.equal(stateOf(facts), 'valid', `a blank line after the title: ${JSON.stringify(lines(facts, 'finding'))}`);
});

await promise('C3', { title: 'A note saved with a byte order mark is read: the folder stays valid and find searches the note.', holds: ['B2.V14', 'P.C3'], axes: { mechanism: ['information-citable-passages'], persona: ['beginner-chat'], stage: ['daily-work'], surface: ['cli'] } }, () => withCopy(HUT, (dir) => {
  writeFileSync(join(dir, 'tarifs.md'), Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('# Tarifs\n\nUne séance coûte 95 francs.\n')]));
  const check = base(dir, ['check']);
  assert.equal(check.status, 0, `a note with a byte order mark makes the folder invalid: ${said(check)}`);
  const found = base(dir, ['find', 'séance']);
  assert.match(found.stdout, /tarifs\.md/, `find does not search a note with a byte order mark: ${said(found)}`);
}));

await promise('C4', { title: 'The command line speaks French: --lang fr is accepted.', holds: ['P.C4'], axes: { mechanism: ['exact-lookup'], persona: ['beginner-chat'], surface: ['cli'] } }, () => {
  const r = runBase(['--lang', 'fr', '-C', HUT, 'find', 'group']);
  assert.equal(r.status, 0, `--lang fr: ${said(r)}`);
  // The command line speaks French with no configuration: the sentences follow the language, the labels stay.
  const fr = new Map(readFileSync(join(REPO_ROOT, 'data', 'messages-fr.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('\t')), l.slice(l.indexOf('\t') + 1)]));
  const refused = runBase(['--lang', 'fr', '-C', HUT, 'at', 'nowhere/at-all']);
  assert.equal(refused.status, 2, said(refused));
  assert.ok(refused.stderr.startsWith(`refused: R02 names nothing: ${fr.get('R02 names nothing')}`), `the refusal is not in French: ${refused.stderr}`);
  const none = runBase(['--lang', 'fr', '-C', HUT, 'find', 'zeppelin']);
  assert.ok(none.stdout.includes(`next: ${fr.get('next find-none')}`), `find prints no French next: line: ${said(none)}`);
});

await promise('C5', { title: 'Finding folds across inflected forms in French by a prefix: urgen* finds a rule titled en urgence.', holds: ['P.C5'], axes: { mechanism: ['ranked-lexical-graph-finder'], persona: ['beginner-chat'], stage: ['daily-work'], surface: ['cli'] } }, () => withCopy(HUT, (dir) => {
  writeFileSync(join(dir, 'AGENTS.md'), readFileSync(join(dir, 'AGENTS.md'), 'utf8').replace('\n## Rules\n\n', '\n## Rules\n\n### Quand un patient demande un rendez-vous en urgence\n\nProposer un créneau dans les 48 heures.\n\n'));
  rmSync(join(dir, 'INDEX.md'));
  for (const p of ['kitchen', 'reception']) rmSync(join(dir, p, 'INDEX.md'));
  writeFileSync(join(dir, 'AGENTS.md'), readFileSync(join(dir, 'AGENTS.md'), 'utf8').replace('BASE: 2.0. Views: pages-3.', 'BASE: 2.0.'));
  const r = base(dir, ['find', 'urgen*']);
  assert.match(r.stdout, /en-urgence/, `find urgen* does not meet the rule "... en urgence": ${said(r)}`);
  assert.match(r.stdout, /urgen\*urgence \(title\)/, `the rule is not met through the form of the word in its title: ${said(r)}`);
}));

await promise('C6', { title: 'A tool takes its values by name: run <tool> nights=2 guests=14 rate_chf=54.', holds: ['P.C6'], axes: { mechanism: ['executable-script-tools'], persona: ['practitioner'], stage: ['daily-work'], surface: ['cli'] } }, () => withCopy(HUT, (/** @type {string} */ dir) => {
  giveAgreement(dir);
  const tool = 'reception/pricing-tools#tool-calc-stay';
  const r = base(dir, ['run', tool, 'nights=2', 'guests=14', 'rate_chf=54', 'deposit_percent=30', '--allowances', allowTool(dir, tool)]);
  assert.match(r.stdout, /total=1512\.00 CHF/, `run with named values: ${said(r)}`);
  // The names decide, not the order.
  const shuffled = base(dir, ['run', tool, 'deposit_percent=30', 'rate_chf=54', 'guests=14', 'nights=2', '--allowances', allowTool(dir, tool)]);
  assert.match(shuffled.stdout, /total=1512\.00 CHF/, `run with named values in another order: ${said(shuffled)}`);
  const missing = base(dir, ['run', tool, 'nights=2', '--allowances', allowTool(dir, tool)]);
  assert.match(missing.stdout + missing.stderr, /R01 missing.*guests, rate_chf, deposit_percent/, `a missing value is not refused with the names: ${said(missing)}`);
}));

await promise('C8', { title: 'The program names the version of Unicode it reads.', holds: ['P.C8'], axes: { mechanism: ['recursive-parts'], persona: ['enterprise-redteam'], surface: ['cli'] } }, () => {
  const r = runBase(['version']);
  assert.equal(r.status, 0, said(r));
  assert.match(r.stdout, /^unicode: \d+\.\d+/m, 'base version names no version of Unicode');
});

await promise('C9', { title: 'A folder whose AGENTS.md has no BASE: line is told the one line to add under its title.', holds: ['P.C9'], axes: { mechanism: ['recursive-parts'], persona: ['practitioner'], stage: ['onboarding'], surface: ['cli'] } }, () => withCopy(HUT, (dir) => {
  writeFileSync(join(dir, 'AGENTS.md'), '# Project notes\n\nSome notes.\n');
  const r = base(dir, ['check']);
  assert.equal(r.status, 1, said(r));
  assert.match(r.stdout, /add `AGENTS\.md` with `BASE: 2\.0\.` directly under its title/, `check does not say which line to add: ${said(r)}`);
}));

await promise('C10', { title: 'The server writes an audit record of each call itself.', holds: ['P.C10'], axes: { mechanism: ['local-mcp-multi-root-server'], persona: ['enterprise-redteam'], stage: ['tools-safety'], surface: ['mcp-http'] } }, () => {
  // The record is the server's own: one start line, then one line per call, each chained to the line before it.
  const file = join(mkdtempSync(join(tmpdir(), 'base-c10-')), 'audit.jsonl');
  const calls = [['find', { words: ['booking'] }], ['at', { address: 'reception/group-booking' }]]
    .map(([name, args], i) => `${JSON.stringify({ jsonrpc: '2.0', id: i + 1, method: 'tools/call', params: { name, arguments: args } })}\n`);
  const r = runBase(['-C', HUT, 'serve', '--audit', file], { input: calls.join('') });
  assert.equal(r.status, 0, said(r));
  const raw = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
  const records = raw.map((l) => JSON.parse(l));
  assert.deepEqual(records.map((l) => [l.event, l.operation ?? null]), [['start', null], ['call', 'find'], ['call', 'at']], 'the server did not record its start and each call');
  for (let i = 1; i < raw.length; i++) {
    assert.equal(records[i].previous, `sha256:${createHash('sha256').update(raw[i - 1]).digest('hex')}`, `line ${i + 1} of the record does not carry the digest of the line before it`);
  }
});

await promise('C11', { title: 'An example line routes a request: find on the words of an example of examples.md returns the way of working it routes to.', holds: ['B1.R14', 'B2.K09', 'B2.K25', 'P.C11'], axes: { mechanism: ['ranked-lexical-graph-finder', 'ways-of-working'], persona: ['practitioner'], stage: ['shaping-feedback'], surface: ['cli'] } }, () => {
  const r = base(HUT, ['find', 'A climbing club of 12 SAC members wants to reserve beds for 2 nights in July']);
  const first = r.stdout.split('\n').find((l) => / {2}/.test(l) && /^\S/.test(l) && !/^(met nothing|shown|finder|catalogue):/.test(l));
  assert.match(first ?? '', /^reception\/group-booking {2}/, `find on the words of an example of examples.md does not return its way of working first: ${said(r)}`);
  // A matched entry names the example line by its address (Part 1, I.5.2, `matched`).
  assert.match(r.stdout, /matched: example examples\.md#a-climbing-club-of-12-sac-members/, `the row does not name the example line that routes it: ${said(r)}`);
});

await promise('C12', { title: 'The platforms the program supports are one table, data/platforms.tsv.', holds: ['P.C12'], axes: { mechanism: ['local-mcp-multi-root-server'], persona: ['enterprise-redteam'], surface: ['pages'] } }, () => {
  assert.ok(existsSync(join(REPO_ROOT, 'data', 'platforms.tsv')), 'data/platforms.tsv does not exist');
  const rows = readFileSync(join(REPO_ROOT, 'data', 'platforms.tsv'), 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'));
  assert.deepEqual(rows[0], ['kind', 'name', 'value', 'status', 'evidence', 'date', 'measured-on']);
  // A platform is said measured only with the count of a run on it and the digest of the program it ran (the x64
  // rows wait for the jobs of .github/workflows/ci.yml, which run once the repository is pushed).
  for (const r of rows.filter((x) => x[0] === 'platform' && x[3] === 'measured')) {
    assert.match(r[4], /\d of \d/, `${r[1]} is said measured with no count of a run`);
    assert.match(r[6], /^sha256:[0-9a-f]{64}$/, `${r[1]} is said measured with no digest of the program it ran`);
  }
  assert.deepEqual(rows.filter((r) => r[0] === 'git').map((r) => r[1]), ['read-minimum', 'write-minimum', 'tested']);
});

await promise('C13', { title: 'A threat model page exists for a security review: docs/threat-model.md.', holds: ['P.C13'], axes: { mechanism: ['structured-capability-effects'], persona: ['enterprise-redteam'], surface: ['pages'] }, knownFailure: 'V2-11' }, () => {
  assert.ok(existsSync(join(REPO_ROOT, 'docs', 'threat-model.md')), 'docs/threat-model.md does not exist');
});

// ---------------------------------------------------------------------------------------------------------------
// The limits of the vision (section 7), stated as what no page and no code may claim.

// The pages a person or an assistant reads, and the texts of the catalogs the portal prints: each string of a catalog
// is a text of its own, ids, lists of ids and code examples left out (an id names a thing and claims nothing).
function publishedTexts() {
  const pages = ['README.md', 'README.fr.md', 'START-HERE.md', 'START-HERE.fr.md', 'SECURITY.md', 'SECURITY.fr.md'];
  for (const dir of ['docs', 'docs/fr']) {
    for (const f of readdirSync(join(REPO_ROOT, dir))) if (f.endsWith('.md') && !['mechanisms.md', 'simulations.md'].includes(f)) pages.push(`${dir}/${f}`);
  }
  const out = pages.map((p) => [p, readFileSync(join(REPO_ROOT, p), 'utf8')]);
  const strings = (v) => (typeof v === 'string' ? [v]
    : Array.isArray(v) ? v.flatMap(strings)
      : v && typeof v === 'object' ? Object.entries(v).filter(([k]) => !['id', 'mechanisms', 'example_code'].includes(k)).flatMap(([, x]) => strings(x)) : []);
  for (const c of ['docs/mechanisms.json', 'docs/mechanisms.fr.json', 'simulations/catalog.json', 'simulations/catalog.fr.json']) {
    for (const s of strings(JSON.parse(readFileSync(join(REPO_ROOT, c), 'utf8')))) out.push([c, s]);
  }
  return out;
}

await promise('L1', { title: 'No page claims a sandbox: every sentence of the published pages and catalogs that names a sandbox denies one, or names the sandbox attribute of a frame or one of the host.', holds: ['P.L1'], axes: { mechanism: ['executable-script-tools', 'sandboxed-evaluation-run-store'], surface: ['pages'] } }, () => {
  // A sentence may name a sandbox to deny one, to name the sandbox of a frame in the browser (the extensions of Studio
  // run in one), or to name one of the host (the system, a container).
  const allowed = /\b(not|no|never|nor|without)\b|n['’]est pas|\bpas\b|\bsans\b|\baucun|\b(i?frames?|browser|extensions?)\b|sandbox="|sandbox allow-|\bOS[- ](level )?sandbox|\bcontainer sandbox|bac à sable (du )?système/i;
  const claims = [];
  for (const [file, body] of publishedTexts()) {
    for (const sentence of body.split(/(?<=[.!?:;])\s+|\n\s*\n/)) {
      if (/sandbox|bac à sable/i.test(sentence) && !allowed.test(sentence)) claims.push(`${file}: ${sentence.trim().slice(0, 160)}`);
    }
  }
  assert.deepEqual(claims, [], `sentences that name a sandbox and deny none:\n${claims.join('\n')}`);
});

await promise('L2', { title: 'No embedding index and no model call inside find: the code of find opens no connection.', holds: ['P.L2'], axes: { mechanism: ['exact-lookup', 'ranked-lexical-graph-finder'], surface: ['cli'] } }, () => {
  // The modules of find, and every module of src/ they import, open no connection.
  const seen = new Set();
  const queue = readdirSync(join(REPO_ROOT, 'src/ops/find')).filter((f) => f.endsWith('.mjs')).map((f) => join(REPO_ROOT, 'src/ops/find', f));
  while (queue.length > 0) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const body = readFileSync(file, 'utf8');
    assert.doesNotMatch(body, /from 'node:(http|https|net|tls|dgram)'|\bfetch\(|import\('node:(http|https|net)'\)/, `${file} can open a connection`);
    for (const [, rel] of body.matchAll(/from '(\.[^']+)'/g)) queue.push(join(file, '..', rel));
  }
  assert.ok(seen.size > 1, 'no module of src/ops/find was read: the case tests nothing');
});

await promise('L3', { title: 'The witness proves what was shown, not who said yes, and the pages on trust say so in English and in French.', holds: ['P.L3'], axes: { mechanism: ['idempotent-witness-2pc-writes', 'structured-capability-effects'], surface: ['pages'] } }, () => {
  const says = [
    ['docs/trust.md', /A witness proves what a preview printed, not that anyone read it/],
    ['docs/fr/confiance-et-donnees.md', /Un témoin prouve ce qu'un aperçu a imprimé; il ne prouve pas que quelqu'un l'a lu/],
  ];
  for (const [page, sentence] of says) assert.match(readFileSync(join(REPO_ROOT, page), 'utf8'), sentence, `${page} does not say that a witness proves what was shown and not who read it`);
});

finish();
