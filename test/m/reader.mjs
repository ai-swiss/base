// The new reader on the folders the design named (FUSION-v3.1, 0.3; PLAN-FINAL, lot V3b, "must fail first"), each
// with the state the design computed for it. The folders are packed in fixtures.json, each file's bytes in base64,
// from the paths of conception-vision-2.0.0 that its member `source` names. CP6's reader gives each of them
// another state (invalid, or a CP5 finding the design withdrew), so every case below fails on it.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { g4Name } from '../../src/core/m/gaps.mjs';
import { loadSuite, read } from '../../src/core/m/index.mjs';

/** @typedef {Array<string | number | null>} Line */

const HERE = fileURLToPath(new URL('.', import.meta.url));
/** @type {Record<string, { source: string, files: Record<string, string> }>} */
const FIXTURES = JSON.parse(readFileSync(`${HERE}fixtures.json`, 'utf8'));
const suite = loadSuite(`${HERE}../../suite`);

/**
 * The state of a packed folder, with files added or replaced.
 * @param {string} name @param {Record<string, string>} [extra] text of files to add
 * @returns {{ files: Map<string, Buffer> }}
 */
function stateOf(name, extra = {}) {
  const fixture = FIXTURES[name];
  assert.ok(fixture, `test/m/fixtures.json has no folder ${name}`);
  const files = new Map(Object.entries(fixture.files).map(([path, b64]) => [path, Buffer.from(b64, 'base64')]));
  for (const [path, text] of Object.entries(extra)) files.set(path, Buffer.from(text, 'utf8'));
  return { files };
}

/**
 * The facts of a state, as parsed lines.
 * @param {{ files: Map<string, Buffer> }} state
 * @returns {Line[]}
 */
const factsOf = (state) => read(state, suite).facts.trimEnd().split('\n').map((l) => /** @type {Line} */ (JSON.parse(l)));

/** @param {Line[]} facts @param {string} relation */
const linesOf = (facts, relation) => facts.filter((l) => l[0] === relation);
/** @param {Line[]} facts */
const stateLine = (facts) => linesOf(facts, 'state')[0];
/** @param {Line[]} facts */
const codes = (facts) => linesOf(facts, 'finding').map((l) => `${l[1]} ${l[2]}`).sort();
/** @param {Line[]} facts */
const errors = (facts) => codes(facts).filter((c) => c.startsWith('E'));
/** @param {Line[]} facts @param {string} x */
const deliveredTo = (facts, x) => linesOf(facts, 'delivered').filter((l) => l[2] === x).map((l) => String(l[1])).sort();

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['the free-form repository with its BASE: line is valid: the 17 CP5 errors are notices or nothing', () => {
    const facts = factsOf(stateOf('free-real'));
    assert.deepEqual(stateLine(facts), ['state', 'valid']);
    assert.deepEqual(errors(facts), []);
    assert.ok(codes(facts).includes('N408 AGENTS.md:9'), 'the link to a dot path is N408');
    assert.ok(codes(facts).some((c) => c.startsWith('N414 README.md')), 'the HTML and the doubled headings of the README are N414');
    assert.deepEqual(linesOf(facts, 'out'), []);
  }],
  ['a rule whose prose links a folder and a missing file: the folder is N427, the missing file E302, partial with nothing out', () => {
    const facts = factsOf(stateOf('free-real-s3'));
    assert.deepEqual(stateLine(facts), ['state', 'partial', 1, 0]);
    assert.deepEqual(errors(facts), ['E302 AGENTS.md:11']);
    assert.ok(codes(facts).includes('N427 AGENTS.md:11'), 'the link to the folder src/ is N427');
    assert.deepEqual(linesOf(facts, 'out'), []);
    assert.deepEqual(linesOf(facts, 'gap'), []);
  }],
  ['the repository before its BASE: line is no BASE folder: state none, E232, unit root', () => {
    const facts = factsOf(stateOf('none-55'));
    assert.deepEqual(stateLine(facts), ['state', 'none', 'E232']);
    assert.deepEqual(linesOf(facts, 'out'), []);
    const relations = new Set(facts.map((l) => l[0]));
    assert.deepEqual([...relations].sort(), ['base', 'file', 'finding', 'state']);
  }],
  ['a note saved with a byte order mark that holds a dead link: valid, one notice N408', () => {
    const facts = factsOf(stateOf('lea-bom'));
    assert.deepEqual(stateLine(facts), ['state', 'valid']);
    assert.deepEqual(codes(facts), ['N408 tarifs.md:3']);
  }],
  ['the folder of notes (a byte order mark, decomposed accents, a soft hyphen, a zero-width space): valid, three notices', () => {
    const facts = factsOf(stateOf('notes-r3'));
    assert.deepEqual(stateLine(facts), ['state', 'valid']);
    assert.deepEqual(codes(facts), ['N409 shy.md:3', 'N409 zwsp.md:3', 'N414 nfd.md:3']);
  }],
  ['two headings ## Deposit in a note, cited by address: E260 at the later heading puts both out; the way that cites has a shown gap G3', () => {
    const facts = factsOf(stateOf('dbl-cited'));
    assert.deepEqual(stateLine(facts), ['state', 'partial', 1, 1]);
    assert.deepEqual(errors(facts), ['E260 policy.md:11']);
    assert.deepEqual(linesOf(facts, 'out'), [['out', 'item', 'policy.md#deposit', 'E260', 'policy.md:11']]);
    assert.deepEqual(linesOf(facts, 'gap'), [['gap', 'group-booking', 3, 'E260', 'policy.md:11', 'shown']]);
    assert.ok(linesOf(facts, 'edge').some((l) => l[3] === 'policy.md#deposit' && l[4] === 'E260'), 'the citing link is dark with its cause');
  }],
  ['two headings ## Deposit in a note that no reference names by address: valid, N414 on each', () => {
    const facts = factsOf(stateOf('dbl-uncited'));
    assert.deepEqual(stateLine(facts), ['state', 'valid']);
    assert.deepEqual(codes(facts), ['N414 policy.md:11', 'N414 policy.md:3']);
  }],
  ['the fourteen names: G4 holds for the eleven near misses of AGENTS.md and SKILL.md and for none of the other three', () => {
    const near = ['Agent.md', 'AGENT.md', 'Agents-MD', 'skill_md', 'AGENTS.md.', 'AGENTS.md ', 'agents.md', 'Skill.md', 'skills.md', 'AGENTS~1.MD', 'AGENTS.MD'];
    for (const name of near) assert.equal(g4Name(name, suite.identity, suite.refused), true, name);
    for (const name of ['example.md', 'agenda.md', 'skillset.md']) assert.equal(g4Name(name, suite.identity, suite.refused), false, name);
    for (let i = 1; i <= 14; i++) {
      const facts = factsOf(stateOf(`names-${i}`));
      const valid = i === 11 || i === 12;
      assert.equal(stateLine(facts)[1], valid ? 'valid' : 'partial', `case${i}`);
      if (!valid) assert.ok(linesOf(facts, 'out').every((l) => l[1] === 'entry'), `case${i}: the misnamed entry is out`);
    }
  }],
  ['a face saved as kitchen/Agent.md: a skill folder below gets gap G4, shown, and a link into it is dark', () => {
    const skill = '---\nname: menu\ndescription: The menu.\n---\n# Menu\n\nUse when: planning the menu.\n\nCook.\n';
    const facts = factsOf(stateOf('names-1', { 'kitchen/menu/SKILL.md': skill }));
    assert.deepEqual(linesOf(facts, 'gap'), [['gap', 'kitchen/menu', 4, 'E105', 'kitchen/Agent.md', 'shown']]);
    assert.deepEqual(linesOf(facts, 'need').map((l) => l[1]), ['.']);
  }],
  ['R2\'s pair for T12: the comment stands in carried text, nothing is out, both states are valid', () => {
    for (const name of ['t12-S', 't12-S2']) {
      const facts = factsOf(stateOf(name));
      assert.deepEqual(stateLine(facts), ['state', 'valid'], name);
      assert.deepEqual(linesOf(facts, 'out'), [], name);
    }
  }],
  ['T14, the named vector: a broken declared face brings back below it what Ignore: removed, and no sound delivery moves', () => {
    const root = '# Root\nBASE: 2.0.\nIgnore: build\n\n## Rules\n\n### When anything\n\nDo it.\n\n## Ways of working\n\n### Greet\n\nUse when: someone arrives.\n\nSay hello.\n';
    const before = factsOf({ files: new Map([['AGENTS.md', Buffer.from(root)], ['sub/build/x.md', Buffer.from('x\n')]]) });
    const after = factsOf({ files: new Map([['AGENTS.md', Buffer.from(root)], ['sub/build/x.md', Buffer.from('x\n')], ['sub/AGENTS.md', Buffer.from('# Sub\nBASE: 2.0.\n\nsoft­hyphen\n')]]) });
    assert.ok(!linesOf(before, 'file').some((l) => l[1] === 'sub/build/x.md'), 'Ignore: removes sub/build/x.md');
    assert.ok(linesOf(after, 'file').some((l) => l[1] === 'sub/build/x.md'), 'inside a declared folder stage 0 removes nothing');
    for (const x of ['.', 'greet']) assert.deepEqual(deliveredTo(after, x), deliveredTo(before, x), x);
    assert.deepEqual(linesOf(after, 'need').filter((l) => l[1] === 'greet'), linesOf(before, 'need').filter((l) => l[1] === 'greet'));
  }],
];

/** The faces of a folder with a page at the root and two misplaced views. */
const VIEWS = {
  'AGENTS.md': '# Hut\nBASE: 2.0. Views: pages-3.\n',
  'INDEX.md': '# a hand file at the page path\n',
  'notes/INDEX.md': '<!-- BASE view pages-3 sha256:00 -->\n# stray\n',
};

cases.push(
  ['the page notices: a hand file at a page path is N416, a view where no part is is N415, and neither is an error', () => {
    const facts = factsOf({ files: new Map(Object.entries(VIEWS).map(([p, t]) => [p, Buffer.from(t)])) });
    assert.deepEqual(stateLine(facts), ['state', 'valid']);
    assert.deepEqual(codes(facts), ['N415 notes/INDEX.md', 'N416 INDEX.md']);
  }],
  ['an Ignore: line in a face below the root is carried text (N412), and a package reads the same with or without it', () => {
    const k = (/** @type {string} */ extra) => `# K\nBASE: 2.0.\n${extra}\n## Ways of working\n\n### Use notes\n\nUse when: notes are needed.\n\nRead [n](tmp/n.md).\n`;
    const holder = (/** @type {string} */ pin) => `# Root\nBASE: 2.0.\nMounts: k sha256:${pin}\n`;
    const files = (/** @type {string} */ extra, /** @type {string} */ pin) => new Map([['AGENTS.md', Buffer.from(holder(pin))], ['k/AGENTS.md', Buffer.from(k(extra))], ['k/tmp/n.md', Buffer.from('n\n')]]);
    const facts = (/** @type {string} */ extra) => {
      const first = factsOf({ files: files(extra, '0'.repeat(64)) });
      const digest = String(linesOf(first, 'part').find((l) => l[1] === 'k')?.[8]).slice(7);
      return factsOf({ files: files(extra, digest) });
    };
    const withLine = facts('Ignore: tmp\n');
    const without = facts('');
    assert.ok(codes(withLine).includes('N412 k/AGENTS.md:3'), 'the line is read as text, with N412 `carried field`');
    const reach = (/** @type {Line[]} */ f) => [...linesOf(f, 'uses'), ...linesOf(f, 'provisional')];
    assert.ok(reach(without).some((l) => l.includes('k/tmp/n.md')), 'the way of the package uses the note');
    assert.deepEqual(reach(withLine), reach(without));
    assert.ok(linesOf(withLine, 'file').some((l) => l[1] === 'k/tmp/n.md'), 'nothing below a declared folder is ignored');
  }],
);

cases.push(['a note whose header is never closed is out as a file (E250), and a way that cites it has a gap', () => {
  const root = '# Hut\nBASE: 2.0.\n\n## Ways of working\n\n### Book\n\nUse when: booking.\n\nRead [the note](note.md).\n';
  const facts = factsOf({ files: new Map([['AGENTS.md', Buffer.from(root)], ['note.md', Buffer.from('---\ntitle: x\n\nText.\n')]]) });
  assert.deepEqual(linesOf(facts, 'out'), [['out', 'file', 'note.md', 'E250', 'note.md']]);
  assert.deepEqual(linesOf(facts, 'gap'), [['gap', 'book', 3, 'E250', 'note.md', 'shown']]);
}]);

cases.push(['four kinds in the facts: a table and a record are information objects, each told by its field line', () => {
  const root = '# Hut\nBASE: 2.0.\n\n## Ways of working\n\n### Book\n\nUse when: booking.\n\nRead [the rates](rates.md#half-board), [the sheet](rates.md#sheet) and [the note](rates.md#note).\n\n### Plan\n\nUse when: planning.\n\nPlan.\n';
  const rates = `# Prices\n\n## Half board\nTable: Party\n\n| Party | Price |\n|---|---|\n| club | 8 |\n\n## Sheet\nRecord: plan sha256:${'0'.repeat(64)}\n\nText.\n\n## Note\n\nText.\n`;
  const facts = factsOf({ files: new Map([['AGENTS.md', Buffer.from(root)], ['rates.md', Buffer.from(rates)]]) });
  assert.deepEqual(stateLine(facts), ['state', 'valid']);
  const kinds = new Map(linesOf(facts, 'object').map((l) => [l[1], l[2]]));
  assert.deepEqual([...new Set(kinds.values())].sort(), ['information', 'way'], 'the kinds of this state, of the four');
  for (const at of ['rates.md#half-board', 'rates.md#sheet', 'rates.md#note']) assert.equal(kinds.get(at), 'information', `${at} is an information object`);
  assert.deepEqual(linesOf(facts, 'field').filter((l) => l[1] === 'rates.md#half-board'), [['field', 'rates.md#half-board', 'Table', 'Party', 4]], 'the Table field line tells the table');
  assert.ok(linesOf(facts, 'field').some((l) => l[1] === 'rates.md#sheet' && l[2] === 'Record'), 'the Record field line tells the record');
  assert.ok(linesOf(facts, 'row').some((l) => l[1] === 'rates.md#half-board' && l[3] === 'header'), 'the rows of the table are given');
}]);
