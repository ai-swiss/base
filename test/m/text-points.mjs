// Points where the reader must say what the format text says, each on a small state built here: an untitled heading
// in an examples file, field lines of a passage with no `Table:`, a heading with no slug in a skill file, a reference
// to an address two things share, a mounted folder that holds a misnamed face, the label of a dark link, the code
// closure of a followed skill, the reserved default-ignorable code points, a joiner inside a slug, the characters of a
// view, the classes of the character table, four forms of the header scanner, the findings of a face that stops at
// E230, the lines of a state none, and the line of the title of a skill file. Each case asserts that point and
// little else.

import assert from 'node:assert/strict';
import { factsOf, findingsOf, holds, suite, withRelation } from './states.mjs';

const ROOT = '# Hut\nBASE: 2.0.\n';
const WAYS = '\n## Ways of working\n\n';

/** A skill folder `s` whose header holds the given lines after `name`. @param {string} lines */
const skillWith = (lines) => ({ 'AGENTS.md': ROOT, 's/SKILL.md': `---\nname: s\n${lines}---\n# S\n\nDo it.\n` });

/** A way of working `book` whose text links `target`, beside a file. @param {string} target @param {Record<string, string>} more */
const citing = (target, more) => ({ 'AGENTS.md': `${ROOT}${WAYS}### Book\nUse when: booking.\n\nRead [it](${target}).\n`, ...more });

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['an untitled heading in an examples file is E206, and the line is blank for every other test', () => {
    const facts = factsOf({ 'AGENTS.md': `${ROOT}${WAYS}### Do\nUse when: asked.\n\nDo.\n`, 'examples.md': '###\n- a => do\n' });
    assert.deepEqual(findingsOf(facts), ['E206 examples.md:1']);
    assert.ok(holds(facts, ['edge', 'examples.md#a', 'tests', 'do']), 'the example after it is read');
  }],
  ['Ranges: and Decides: without Table: in a passage are E272 at its heading, the passage is out, and a way that cites it has a gap', () => {
    const facts = factsOf(citing('prices.md#deposit', { 'prices.md': '# Prices\n\n## Deposit\nRanges: People\nDecides: Deposit\n\n| People | Deposit |\n|---|---|\n| 1.. | half |\n' }));
    assert.deepEqual(findingsOf(facts), ['E272 prices.md:3']);
    assert.ok(holds(facts, ['out', 'item', 'prices.md#deposit', 'E272', 'prices.md:3']), 'the passage is out');
    assert.ok(withRelation(facts, 'gap').some((l) => l[1] === 'book' && l[3] === 'E272'), 'the way that cites it has a gap');
  }],
  ['a heading with no slug in the body of a skill file is E239, and its way of working is out', () => {
    const facts = factsOf({ 'AGENTS.md': ROOT, 's/SKILL.md': '---\nname: s\ndescription: d\n---\n# S\n\nDo it.\n\n## ???\n\nMore.\n' });
    assert.deepEqual(findingsOf(facts), ['E239 s/SKILL.md:9']);
    assert.ok(holds(facts, ['out', 'item', 's', 'E239', 's/SKILL.md:9']), 'the way of working of the skill folder is out');
  }],
  ['a Follows: line to an address that a way of working and a file share is dark by E301: no E310, and the follower has a gap', () => {
    const way = `${ROOT}${WAYS}### Greet\nUse when: a guest arrives.\nFollows: tone\n\nSay hello.\n\n### Tone\nUse when: (followed only) how to write.\n\nBe brief.\n`;
    const facts = factsOf({ 'AGENTS.md': way, tone: 'a file\n' });
    assert.deepEqual(findingsOf(facts), ['E301 tone']);
    assert.ok(holds(facts, ['edge', 'greet', 'follows', 'tone', 'E301', 'tone']), 'the follows edge is dark with its cause');
    assert.ok(!withRelation(facts, 'out').some((l) => l[2] === 'greet'), 'the follower stays in');
    assert.ok(holds(facts, ['gap', 'greet', 1, 'E301', 'tone', 'shown']), 'the follower has a gap by E301 (G1 first: its face holds the out item)');
  }],
  ['a mounted folder whose face is misnamed is out by the finding of that entry, with no E320', () => {
    const facts = factsOf({ 'AGENTS.md': `# Hut\nMounts: kitchen sha256:${'0'.repeat(64)}\nBASE: 2.0.\n`, 'kitchen/Agents.md': '# Kitchen\nBASE: 2.0.\n' });
    assert.deepEqual(findingsOf(facts), ['E105 kitchen/Agents.md']);
    assert.ok(holds(facts, ['out', 'package', 'kitchen', 'E105', 'kitchen/Agents.md']), 'the folder is out as a package by E105');
  }],
  ['a dark link from a way of working to a file that is no part has the label cites, and the way has a gap', () => {
    const facts = factsOf(citing('prices.MD#deposit', { 'prices.MD': '# Prices\n\n## Deposit\n\nHalf.\n' }));
    assert.ok(holds(facts, ['edge', 'book', 'cites', 'prices.MD#deposit', 'E106', 'prices.MD']), 'the label is cites');
    assert.ok(withRelation(facts, 'gap').some((l) => l[1] === 'book' && l[3] === 'E106'), 'the citing way has a gap');
  }],
  ['a dark link to a folder that holds neither SKILL.md nor AGENTS.md has the label cites', () => {
    const facts = factsOf(citing('notes', { 'notes/Agents.md': '# N\n', 'notes/a.md': 'a\n' }));
    assert.ok(withRelation(facts, 'edge').some((l) => l[1] === 'book' && l[3] === 'notes' && l[2] === 'cites'), 'no SKILL.md in notes: cites');
  }],
  ['a way of working that follows a skill folder uses the code closure of its tools', () => {
    const skill = '---\nname: booking\ndescription: Books a room.\n---\n# Booking\n\nTake it.\n\n## Tool: quote\n\nScript: quote.sh\nEffect: (none)\n\nGives the price.\n';
    const facts = factsOf({ 'AGENTS.md': `${ROOT}${WAYS}### Group booking\nFollows: booking\nAsk first.\n`, 'booking/SKILL.md': skill, 'booking/quote.sh': 'echo 120\n' });
    assert.ok(holds(facts, ['uses', 'group-booking', 'booking/quote.sh']), 'the follower uses the script of the followed skill');
  }],
  ['a reserved default-ignorable code point is class I: E111 in a text, E103 alone in a name, and not counted in u(S)', () => {
    const rule = `${ROOT}\n## Rules\n\n### Always\n\nBe\u{E0000} kind.\n`;
    const text = factsOf({ 'AGENTS.md': rule });
    assert.deepEqual(findingsOf(text), ['E111 AGENTS.md:8']);
    assert.deepEqual(withRelation(text, 'base')[0][3], 0);
    const name = factsOf({ 'AGENTS.md': ROOT, 'a⁥b.md': 'x\n' });
    assert.deepEqual(findingsOf(name), ['E103 a⁥b.md']);
  }],
  ['a joiner between two letters of a heading ends a run of its slug, and the heading keeps its address', () => {
    const facts = factsOf({ 'AGENTS.md': `${ROOT}\n## Rules\n\n### é‍é\n\nBe kind.\n` });
    assert.ok(holds(facts, ['delivered', '.#é-é', '.']), 'the rule has the address .#é-é');
  }],
  ['the characters of a view are characters of S: they count in v(S) and u(S)', () => {
    const facts = factsOf({ 'AGENTS.md': '# Hut\nBASE: 2.0. Views: pages-3.\n', 'INDEX.md': '<!-- BASE view pages-3 -->\n࢏ and ͸\n' });
    assert.deepEqual(withRelation(facts, 'base'), [['base', '2.0', '17.0.0', 1]]);
  }],
  ['the character table gives class S to the symbols and holds no surrogate', () => {
    for (const ch of ['+', '$', '^', '©']) assert.equal(suite.identity.classOf(/** @type {number} */ (ch.codePointAt(0))), 'S', ch);
    assert.equal(suite.identity.classOf(0xd800), 'U');
    assert.equal(suite.identity.classOf(0x2e), 'O');
  }],
  ['a heading of an examples file with an empty slug is E239, and one whose slug an earlier heading has is E260, each beside E281', () => {
    const way = `${ROOT}${WAYS}### Do\nUse when: asked.\n\nDo.\n`;
    assert.deepEqual(findingsOf(factsOf({ 'AGENTS.md': way, 'examples.md': '# Examples\n# Examples\n- a => do\n## ???\n' })),
      ['E239 examples.md:4', 'E260 examples.md:2', 'E281 examples.md:2', 'E281 examples.md:4']);
  }],
  ['a field line of a passage nested in a record is taken by its own field block: no E220 in the record', () => {
    const pin = `sha256:${'0'.repeat(64)}`;
    const facts = factsOf({ 'AGENTS.md': `# H\nBASE: 2.0.${WAYS}### W\nUse when: u\n\nDo.\n`, 'j.md': `# J\nRecord: w ${pin}\n\nx\n\n## K\nRecord: w ${pin}\nDue: 2027-01-01\n` });
    assert.deepEqual(findingsOf(facts), ['N401 j.md#j', 'N401 j.md#k']);
  }],
  ['a block sequence of a harness key may hold comment lines: its scalars in clear, with N413', () => {
    const facts = factsOf(skillWith('description: d\nallowed-tools:\n  - Read # a note\n  # another\n  - Grep\n'));
    assert.deepEqual(findingsOf(facts), ['N413 s/SKILL.md']);
    assert.ok(holds(facts, ['meta', 's', 'allowed-tools', 'Read, Grep', 4]), 'the sequence is read');
  }],
  ['a description on the line below its key may be quoted or start with a dash glued to a word', () => {
    for (const [below, value] of [['"Plan"', 'Plan'], ["'Plan'", 'Plan'], ['-Plan', '-Plan'], ['"Plan\n  the week"', 'Plan the week']]) {
      const facts = factsOf(skillWith(`description:\n  ${below}\n`));
      assert.deepEqual(findingsOf(facts), [], below);
      assert.ok(holds(facts, ['field', 's', 'description', value, 3]), `${below} gives ${value}`);
    }
  }],
  ['a key ends before the spaces and tabs before its colon', () => {
    const facts = factsOf(skillWith('description: d\nk\t: v\nm \t : w\n'));
    assert.ok(holds(facts, ['meta', 's', 'k', 'v', 4]), 'k<TAB>: v gives the key k');
    assert.ok(holds(facts, ['meta', 's', 'm', 'w', 5]), 'm<SP><TAB><SP>: w gives the key m');
  }],
  ['a face that stops at E230 keeps the findings of its lexical pass, each at its line', () => {
    const face = '# Due: x\n# Due: x\nBASE: 2.0.\n\n###\n\n### ???\n  ## Heading-like\nText\n===\nSee [a](b c).\n';
    assert.deepEqual(findingsOf(factsOf({ 'AGENTS.md': face })),
      ['E204 AGENTS.md:8', 'E205 AGENTS.md:10', 'E206 AGENTS.md:5', 'E208 AGENTS.md:11', 'E224 AGENTS.md:1', 'E224 AGENTS.md:2', 'E230 AGENTS.md', 'E239 AGENTS.md:7', 'E260 AGENTS.md:2']);
  }],
  ['the field block of a plain passage is read: no N412, and a Due: value outside its grammar is N429, the passage staying in', () => {
    const ok = factsOf({ 'AGENTS.md': ROOT, 'n.md': '# N\n\n## Beds\nDue: 2027-01-01\n\nText.\n' });
    assert.deepEqual(findingsOf(ok), []);
    assert.ok(holds(ok, ['field', 'n.md#beds', 'Due', '2027-01-01', 4]), 'the Due: line of the passage is read');
    const bad = factsOf({ 'AGENTS.md': ROOT, 'n.md': '# N\n\n## Beds\nDue: tomorrow\n\nText.\n' });
    assert.deepEqual(findingsOf(bad), ['N429 n.md:4']);
    assert.ok(!bad.some((l) => l[0] === 'out'), 'the passage stays in');
    assert.ok(!bad.some((l) => l[0] === 'field' && l[2] === 'Due'), 'the Due: line is not read');
  }],
  ['a state none holds the base line, the file lines, its one finding of unit root and the state line, and no other line', () => {
    const facts = factsOf({ 'AGENTS.md': '# Notes\n\n## Rules\n\n### ???\n\nSee [a](b c).\n', 'p/AGENTS.md': '# P\nBASE: 2.0.\n' });
    assert.deepEqual(findingsOf(facts), ['E232 AGENTS.md']);
    assert.deepEqual([...new Set(facts.map((l) => l[0]))].sort(), ['base', 'file', 'finding', 'state']);
    assert.ok(holds(facts, ['state', 'none', 'E232']), 'the state line names the code');
  }],
  ['the title fact of a skill folder carries the line of its heading, whatever stands below it', () => {
    const below = { 'field under it': '\nUse when: quoting.\n\nDo it.\n', 'a blank line, then a field': '\n\nUse when: quoting.\n\nDo it.\n', 'no field': '\n\nDo it.\n', 'nothing': '\n' };
    for (const [shape, body] of Object.entries(below)) {
      const facts = factsOf({ 'AGENTS.md': ROOT, 's/SKILL.md': `---\nname: s\ndescription: d\n---\n# Quote a stay${body}` });
      assert.deepEqual(withRelation(facts, 'field').filter((l) => l[1] === 's' && l[2] === 'title'), [['field', 's', 'title', 'Quote a stay', 5]], shape);
    }
    const late = factsOf({ 'AGENTS.md': ROOT, 's/SKILL.md': '---\nname: s\ndescription: d\n---\n\n\n# Quote a stay\n\nDo it.\n' });
    assert.ok(holds(late, ['field', 's', 'title', 'Quote a stay', 7]), 'a title after blank lines');
  }],
];
