// The family q of the interface suite: the claim, the terms, the agreed state and its five cases, the state in
// force, the envelope (its bytes, head lines, `next:` entries, refusals and exits, the pattern that confirms, `show`),
// a partial state, `check` and `facts`. Each vector states what Part 1 of specs/program.md states; where the reference
// program differs, test/interface/known.tsv marks the vector with the entry of the list of defects that explains it.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { suiteFiles } from '../play.mjs';

export const family = 'q';
export const gzip = false;

const HUT = 'suite:text:3';
// The state digest of the hut, as Example I-1 prints it.
const HUT_DIGEST = 'sha256:62cd1d1d6b92c933d0314e6f26c7866a3ceeb7097f37ca55b20751184f59a571';
// Witnesses of the right form that name nothing, and the 32-digit form a witness had before it carried the whole
// SHA-256 (I.4.5): that form is R01 `form`.
const W0 = `v3:${'0'.repeat(64)}`;
const D0 = `d3:${'0'.repeat(64)}`;
const W32 = `v3:${'0'.repeat(32)}`;
const D32 = `d3:${'0'.repeat(32)}`;
const AGREE = { agree: true };
const EDIT = { append: 'reception/AGENTS.md', text: '- Watch the zebra.\n' };
// A byte that is no UTF-8 in a face of the hut: the unit is out (E107), a new fault against the agreed hut.
const BAD_BYTE = { write: 'reception/AGENTS.md', b64: Buffer.from('# Reception\n\n## Rules\n\n### When a price is quoted to a group\nReplaces: ..#when-a-price-is-quoted\n\nQuote per \xff person.\n', 'latin1').toString('base64') };
// A folder whose state is none: no root face.
const NONE = { files: { 'notes.md': '# Notes\n\nNothing here.\n' } };
// The configuration of a call that waits one second for a lock, read through BASE_CONFIG.
const CONFIG = { write: '~/config.json', text: '{"lock_time_limit":1}\n' };
const WITH_CONFIG = { BASE_CONFIG: '${home}/config.json' };

/** @param {string} id @param {string | string[]} clause @param {any[]} steps @param {any} [folder] */
const v = (id, clause, steps, folder = HUT) => ({ id: `q:${id}`, clause, folder, steps });

/**
 * The witness of the first agreement of a folder of the format's suite (I.5.7, The witness), written here from the
 * clause and not from the program: the field of the label `v3`, an empty list for K, then the list of `[path, digest]`
 * for each path given, sorted by bytes; a field is its length as four bytes big-endian, then its bytes, and a list is
 * its number of entries the same way, then its fields.
 * @param {string} root @param {string} id @param {string[]} paths
 */
function firstWitness(root, id, paths) {
  const files = suiteFiles(root, id);
  const u32 = (/** @type {number} */ n) => {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(n);
    return b;
  };
  const field = (/** @type {string} */ t) => Buffer.concat([u32(Buffer.byteLength(t)), Buffer.from(t, 'utf8')]);
  const digest = (/** @type {string} */ p) => createHash('sha256').update(Buffer.from(files[p], 'base64')).digest('hex');
  const rows = [...paths].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))).flatMap((p) => [field(p), field(digest(p))]);
  const bytes = Buffer.concat([field('v3'), u32(0), u32(paths.length), ...rows]);
  return `v3:${createHash('sha256').update(bytes).digest('hex')}`;
}

// The agreed set of the hut (I.3.1): its four instruction files, the examples file, the table its way of working uses
// and the code of its tool. journal.md holds a record and nothing any x uses: it binds nothing.
const HUT_AGREED_SET = ['AGENTS.md', 'prices.md', 'reception/AGENTS.md', 'reception/booking/SKILL.md', 'reception/booking/quote.py', 'reception/examples.md', 'shared/safety/AGENTS.md'];

/** @param {string} root */
function claim(root) {
  return [
    v('claim-nine-operations', 'I.1 The claim', [
      AGREE,
      { call: ['find', 'deposit'], expect: { envelope: { '/operation': 'find', '/form': 3 } } },
      { call: ['at', 'reception'], expect: { envelope: { '/operation': 'at' } } },
      { call: ['why', 'reception#when-a-price-is-quoted-to-a-group', 'reception/booking'], expect: { envelope: { '/operation': 'why' } } },
      { call: ['check'], expect: { envelope: { '/operation': 'check' } } },
      { call: ['facts', 'state'], expect: { envelope: { '/operation': 'facts' } } },
      { call: ['change'], expect: { envelope: { '/operation': 'change' } } },
      { call: ['keep', W0], expect: { envelope: { '/operation': 'keep' } } },
      { call: ['undo', W0], expect: { envelope: { '/operation': 'undo' } } },
      { call: ['run', 'reception/booking#tool-quote', '2'], expect: { envelope: { '/operation': 'run' } } },
    ]),
    v('two-texts', 'I.1 Two texts', [AGREE, { call: ['facts'], expect: { exit: 0, result: { '/lines': factsLines(root) } } }]),
    v('registers-withdrawn-option', 'I.1 Registers', [AGREE, { call: ['at', 'reception', '--instructions'], expect: { exit: 2, refusal: ['R01', 'unknown word'], envelope: { '/arguments': {} } } }]),
    v('registers-unknown-option', ['I.1 Registers', 'I.4.4 Exit codes'], [{ call: ['find', 'deposit', '--nosuch'], expect: { exit: 2, refusal: ['R01', 'unknown word'], envelope: { '/arguments': {}, '/result': { $any: [null, { $keys: ['hint'] }] } } } }]),
    v('example-I-2', ['I.1 Reading this part', 'I.4.4 Results that are a hint alone', 'I.5.2 Call'], [
      AGREE,
      { call: ['find'], expect: { exit: 2, refusal: ['R01', 'form', 'words'], head: [], next: [], envelope: { '/arguments': { words: [], exact: false, part: null, kind: null, meta: [], limit: null, finder: null }, '/digest': HUT_DIGEST, '/result': { $keys: ['hint'] } } } },
    ]),
  ];
}

/** The lines of the facts of the hut, as the format's suite gives them (its member `facts`). @param {string} root */
function factsLines(root) {
  const line = gunzipSync(readFileSync(join(root, 'suite', 'vectors.jsonl.gz'))).toString('utf8').split('\n').find((l) => l.includes('"id":"text:3"'));
  if (!line) throw new Error('suite:text:3 is no vector of the format\'s suite');
  return JSON.parse(line).facts.split('\n').filter(Boolean).map((/** @type {string} */ l) => JSON.parse(l));
}

/** @param {string} root */
function terms(root) {
  return [
    v('term-d-and-e', ['I.2 D', 'I.3.3 The state in force'], [
      AGREE,
      { append: 'reception/AGENTS.md', text: '\n### When a guest sings\n\nListen.\n' },
      { call: ['find', 'deposit', '--exact'], expect: { exit: 0, envelope: { '/digest': HUT_DIGEST } } },
      { call: ['facts', 'state'], expect: { exit: 0, envelope: { '/digest': { $not: HUT_DIGEST } } } },
      { call: ['check'], expect: { envelope: { '/digest': { $not: HUT_DIGEST } } } },
    ]),
    v('term-agreed-set', ['I.2 A(S)', 'I.3.1 The agreed set and the agreed lines'], [{ call: ['change'], expect: { exit: 0, result: { '/case': 'first agreement', '/agreement/paths': HUT_AGREED_SET } } }]),
    v('term-named-path', 'I.2 Named path', [
      AGREE,
      { call: ['change', '--put', 'notes.md'], stdin: '# Notes\n\nA new file.\n', expect: { exit: 0, next: ['change-print'], result: { '/witness': { $match: '^v3:' } } }, save: { w: '/result/witness' } },
      { call: ['keep', '${w}', '--put', 'notes.md=.proposed/notes.md.txt'], expect: { exit: 0, result: { '/outcome': 'kept' } } },
      { files: { 'notes.md': '# Notes\n\nA new file.\n' } },
    ]),
    v('term-binding-plain', ['I.2 Binding', 'I.3.2 plain'], [AGREE, { files: { '.base/kept': { $match: '^\\{"previous":null,"witness":"v3:[0-9a-f]{64}","date":"' }, '.base/.gitignore': '*\n' } }]),
    v('term-head-line', ['I.2 Head line', 'I.4.2 Head lines, state lines, remarks'], [
      { call: ['find', 'deposit'], expect: { head: ['no-agreed-state'], envelope: { '/head': { $each: { $keys: ['id', 'label', 'arguments', 'text'] } }, '/head/0/label': 'no agreed state yet', '/head/0/arguments': [], '/head/0/text': { $type: 'string' } } } },
    ]),
    v('term-door', ['I.2 Door', 'I.4.4 The two doors'], [AGREE, { call: ['find', 'deposit'], expect: { exit: 0, head: { $excludes: 'folder' } } }]),
    v('term-show', ['I.2 show', 'I.4.6 show'], [
      AGREE,
      { write: 'reception/AGENTS.md', text: '# Reception\n\n## Rules\n\n### When a price is quoted to a group\nReplaces: ..#when-a-price-is-quoted\n\nQuote per\u200b person.\n' },
      { call: ['at', 'reception/booking'], expect: { exit: 0, result: { '/proposed': { $includes: { path: 'reception/AGENTS.md', text: '# Reception\n\n## Rules\n\n### When a price is quoted to a group\nReplaces: ..#when-a-price-is-quoted\n\nQuote per<U+200B> person.\n' } } } } },
    ]),
    v('term-real-path', ['I.2 Real path', 'I.3.8 The user record'], [AGREE, { files: { '~/.config/base/met.jsonl': { $match: '^\\{"root":"${root}","date":"\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d(\\.\\d+)?Z","manifest":"[0-9a-f]{64}"\\}\\n$' } } }]),
    v('term-digest', ['I.2 Digest', 'I.4.5 One pattern confirms'], [
      { call: ['change'], expect: { envelope: { '/digest': { $match: '^sha256:[0-9a-f]{64}$' } }, result: { '/witness': { $match: '^v3:[0-9a-f]{64}$' } } } },
      { call: ['keep', 'v3:0000'], expect: { exit: 2, refusal: ['R01', 'form'] } },
      { call: ['keep', D0], expect: { exit: 2, refusal: ['R01', 'form'] } },
      { call: ['keep', W32], expect: { exit: 2, refusal: ['R01', 'form'] } },
      { call: ['keep', W0], expect: { exit: 2, refusal: ['R05', 'changed since shown'], envelope: { '/result': null } } },
    ]),
    v('terms', 'I.2 Terms', [AGREE, { call: ['change'], expect: { exit: 0, next: ['unchanged'], result: { '/witness': null } } }]),
    v('witness-first-agreement', ['I.5.7 The witness', 'I.3.1 The agreed set and the agreed lines'], [{ call: ['change'], expect: { result: { '/witness': firstWitness(root, 'text:3', HUT_AGREED_SET) } } }]),
  ];
}

const AGREED_STATE = [
  v('agreed-texts-only', ['I.3 The agreed state', 'I.7 The eight laws of consent'], [
    AGREE,
    EDIT,
    { call: ['at', 'reception/booking'], expect: { exit: 0, result: { '/texts': { $each: { $members: { '/text': { $any: [null, { $match: '^(?![\\s\\S]*zebra)' }] } } } } } } },
    { call: ['find', 'zebra', '--exact'], expect: { exit: 0, result: { '/met_nothing': ['zebra'] } } },
  ]),
  v('retired-word', 'I.4.4 Refusals and exit codes', [{ call: ['apply'], expect: { exit: 2, refusal: ['R01', 'retired word', 'apply'] } }]),
  v('harness-file-claude', 'I.3.1 The harness files', [
    AGREE,
    { write: 'CLAUDE.md', text: '@AGENTS.md\n' },
    { call: ['change'], expect: { exit: 0, next: ['not-agreed', 'change-print'] }, save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 0, result: { '/outcome': 'kept' } } },
    { files: { '.base/kept': { $match: '\\{"path":"CLAUDE.md","sha256":"[0-9a-f]{64}","size":11\\}' } } },
  ]),
  v('harness-file-gemini', 'I.3.1 The harness files', [AGREE, { write: 'GEMINI.md', text: '@AGENTS.md\n' }, { call: ['change'], expect: { exit: 0, next: ['not-agreed', 'change-print'] } }]),
  v('harness-file-copilot', 'I.3.1 The harness files', [
    AGREE,
    { write: '.github/copilot-instructions.md', text: 'Read AGENTS.md at the root of this repository and follow it.\n' },
    { call: ['change'], expect: { exit: 0, next: ['not-agreed', 'change-print'] } },
  ]),
  v('binding-declared', ['I.3.2 declared', 'I.3.7 The declared binding'], [
    { call: ['check', '--pin', HUT_DIGEST], expect: { exit: 0, refusal: null, head: { $excludes: 'first-meeting' }, envelope: { '/arguments/pin': HUT_DIGEST } } },
    { call: ['check', '--pin', 'sha256:0000000000000000000000000000000000000000000000000000000000000000'], expect: { exit: 1, refusal: ['R03', 'served state differs from the pinned one', `${HUT_DIGEST} sha256:0000000000000000000000000000000000000000000000000000000000000000`], envelope: { '/result': null } } },
    { call: ['check', '--pin', 'md5:abc'], expect: { exit: 2, refusal: ['R01', 'form'] } },
  ]),
  v('two-questions', 'I.3.2 The two questions and the three bindings', [
    AGREE,
    { append: 'journal.md', text: '\nA line that binds nothing.\n' },
    { call: ['change'], expect: { exit: 0, next: ['unchanged'], result: { '/witness': null } } },
    EDIT,
    { call: ['change'], expect: { exit: 0, next: ['not-agreed', 'change-print'] } },
  ]),
  v('state-reference-form', 'I.3.3 The state in force', [
    AGREE,
    { call: ['check', '--state', 'nowhere'], expect: { exit: 2, refusal: ['R01', 'form'] } },
    { call: ['check', '--state', 'dir:no-such-folder'], expect: { exit: 3, refusal: ['R04', 'not read'] } },
    { call: ['change', '--state', 'disk'], expect: { exit: 2, refusal: ['R01', 'source'] } },
    { call: ['keep', W0, '--state', 'disk'], expect: { exit: 2, refusal: ['R01', 'source'] } },
  ]),
  v('state-in-force', 'I.3.3 The state in force', [
    AGREE,
    { append: 'reception/AGENTS.md', text: '\n### When a guest sings\n\nListen.\n' },
    { call: ['check', '--state', 'in-force'], expect: { exit: 0, envelope: { '/digest': HUT_DIGEST, '/source': 'disk' } } },
  ]),
  v('not-yet-agreed-line', 'I.3.3 Not yet agreed', [
    AGREE,
    EDIT,
    { call: ['find', 'deposit'], expect: { head: ['not-yet-agreed'], next: ['not-agreed', 'find-rows'], nextCalls: { 'not-agreed': ['change'] }, envelope: { '/head/0/label': 'not yet agreed:', '/head/0/arguments': { $all: [{ $len: 3 }, { $members: { '/0': '1', '/1': 'reception/AGENTS.md', '/2': { $match: '^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\dZ$' } } }] } } } },
  ]),
  v('not-yet-agreed-on-check', 'I.3.3 Not yet agreed', [AGREE, EDIT, { call: ['check'], expect: { head: { $includes: 'not-yet-agreed' }, next: { $includes: 'not-agreed' } } }]),
  v('not-yet-agreed-on-change', 'I.3.3 Not yet agreed', [AGREE, EDIT, { call: ['change'], expect: { head: { $includes: 'not-yet-agreed' } } }]),
  // A first keep that names a harness file alone agrees no text of the folder: the texts are read as before it,
  // counted as not yet agreed, by the lookups and by check alike, never agreed code for a tool, and the next change
  // is the first agreement.
  v('partial-first-agreement', ['I.3.3 The state in force', 'I.3.3 Not yet agreed', 'I.6.1 The three conditions', 'I.5.7 change'], [
    { call: ['change', '--put', '.cursor/mcp.json'], stdin: '{"mcpServers":{}}\n', expect: { exit: 0, result: { '/case': 'first agreement' } }, save: { w: '/result/witness' } },
    { call: ['keep', '${w}', '--put', '.cursor/mcp.json=.proposed/.cursor/mcp.json.txt'], expect: { exit: 0, result: { '/outcome': 'kept' } } },
    { call: ['find', 'deposit'], expect: { exit: 0, refusal: null, head: ['not-yet-agreed'], next: { $includes: 'not-agreed' } } },
    { call: ['at', 'prices.md'], expect: { exit: 0, refusal: null, head: ['not-yet-agreed'] } },
    { call: ['check'], expect: { exit: 0, head: { $includes: 'not-yet-agreed' } } },
    { write: 'mail/SKILL.md', text: '---\nname: mail\ndescription: Sends a note.\n---\n\n# Mail\n\n## Tool: send\n\nConnector: mail.send\nEffect: mail.send: sends one note\n' },
    { call: ['run', 'mail#tool-send'], expect: { exit: 1, refusal: ['R03', 'not yet agreed code', 'mail/SKILL.md'] } },
    { call: ['change'], expect: { exit: 0, result: { '/case': 'first agreement' } }, save: { all: '/result/witness' } },
    { call: ['keep', '${all}'], expect: { exit: 0, result: { '/outcome': 'kept' } } },
    { call: ['find', 'deposit'], expect: { exit: 0, head: [] } },
  ]),
];

const corrupt = { write: '.base/kept', text: 'this is no manifest\n' };
const FIVE_CASES = [
  v('case-1-lookups', ['I.3.4 The five cases', 'I.3.4 No agreed state yet'], [
    { call: ['find', 'deposit'], expect: { exit: 0, head: ['no-agreed-state'], next: ['not-agreed', 'find-rows'], nextCalls: { 'not-agreed': ['change'] } } },
    { call: ['at', 'reception/booking'], expect: { exit: 0, head: ['no-agreed-state'], next: { $includes: 'not-agreed' } } },
  ]),
  v('case-1-queries', 'I.3.4 No agreed state yet', [
    { call: ['check'], expect: { head: { $includes: 'no-agreed-state' }, next: { $includes: 'not-agreed' } } },
    { call: ['facts', 'state'], expect: { head: ['no-agreed-state'], next: ['not-agreed'] } },
  ]),
  v('case-1-no-run', 'I.3.4 No agreed state yet', [{ call: ['run', 'reception/booking#tool-quote', '2'], expect: { exit: 1, refusal: ['R03', 'not yet agreed code', 'reception/booking/SKILL.md'], next: ['run-refused'] } }]),
  v('case-2-lookups', 'I.3.4 Agreed state unreadable', [
    AGREE,
    corrupt,
    { call: ['find', 'deposit'], expect: { exit: 3, refusal: ['R03', 'agreed state unreadable', 'manifest malformed'], head: ['agreed-state-unreadable'], next: ['not-agreed'], envelope: { '/result': null } } },
    { call: ['at', 'reception'], expect: { exit: 3, refusal: ['R03', 'agreed state unreadable'] } },
  ]),
  v('case-2-check', 'I.3.4 Agreed state unreadable', [AGREE, corrupt, { call: ['check'], expect: { exit: 0, head: ['agreed-state-unreadable'], envelope: { '/headArgs': { $absent: true } } } }]),
  v('case-2-change-keep', ['I.3.4 Agreed state unreadable', 'I.5.7 The exits and ids of change'], [
    AGREE,
    corrupt,
    // The line agreed-state-unreadable stands, so the id not-agreed does too (I.4.3, Which ids, rule 3).
    { call: ['change'], expect: { exit: 0, next: ['not-agreed', 'change-print'], result: { '/case': 'replaces an unreadable agreed state', '/agreement/paths': HUT_AGREED_SET } }, save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 0, result: { '/outcome': 'kept' } } },
    { call: ['find', 'deposit'], expect: { exit: 0, head: [] } },
  ]),
  v('case-3-object-missing', 'I.3.4 One agreed object missing', [
    AGREE,
    { write: 'reception/AGENTS.md', text: '# Reception\n\n## Rules\n\n### When a price is quoted to a group\nReplaces: ..#when-a-price-is-quoted\n\nQuote per room.\n' },
    { remove: '.base/objects' },
    { mkdir: '.base/objects' },
    { call: ['find', 'deposit'], expect: { exit: 0, head: { $includes: 'set-aside' }, next: { $includes: 'set-aside' } } },
  ]),
  v('case-4-first-meeting', 'I.3.4 First meeting', [
    AGREE,
    { call: ['find', 'deposit'], user: 'b', expect: { exit: 0, head: ['first-meeting'], next: ['first-meeting', 'find-rows'], nextCalls: { 'first-meeting': ['change'] } } },
    { call: ['check'], user: 'b', expect: { head: { $excludes: 'first-meeting' } } },
    { call: ['facts', 'state'], user: 'b', expect: { head: { $excludes: 'first-meeting' } } },
    // K exists and can be read, so the head line since stands on change beside first-meeting (I.4.2, row 15).
    { call: ['change'], user: 'b', expect: { exit: 0, head: ['first-meeting', 'since'], result: { '/case': 'first meeting' } }, save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], user: 'b', expect: { exit: 0, result: { '/outcome': 'kept' } } },
    { call: ['find', 'deposit'], user: 'b', expect: { exit: 0, head: [] } },
  ]),
  v('case-4-differing-text', 'I.3.4 First meeting', [
    AGREE,
    EDIT,
    { call: ['find', 'zebra', '--exact'], user: 'b', expect: { head: { $includes: 'first-meeting' }, envelope: { '/head/0/arguments': ['1'] }, result: { '/met_nothing': ['zebra'] } } },
    // The face is out as an entry that cannot be read (E116), which is on the withheld list of the format (3.2
    // Withheld): the part answers the non-answer R03 `withheld` (I.5.1), whose result holds the gap.
    { call: ['at', 'reception'], user: 'b', expect: { exit: 3, refusal: ['R03', 'withheld'], result: { '/gaps': { $includes: { $members: { '/code': 'agreed elsewhere, not met here', '/place': 'reception/AGENTS.md', '/repair': { $type: 'string' }, '/withheld': true } } } } } },
  ]),
  // Pages computed from E, where a face edited by hand is out, would remove every page K holds: only the print of
  // `change --pages` is refused, naming that face; `change` and a change of another file answer as before.
  v('case-4-pages-not-met', ['I.3.4 First meeting', 'I.8 Pages'], [
    { write: 'AGENTS.md', text: '# Hut\nBASE: 2.0. Views: pages-3.\n\nThe hut.\n' },
    AGREE,
    EDIT,
    { call: ['change', '--pages'], user: 'b', expect: { exit: 2, refusal: ['R05', 'not met here', 'reception/AGENTS.md'], next: ['change-stopped'], nextCalls: { 'change-stopped': ['change'] } } },
    { call: ['change'], user: 'b', expect: { exit: 0, refusal: null, result: { '/case': 'first meeting' } } },
    { call: ['change', '--only', 'prices.md'], user: 'b', expect: { exit: 0, refusal: null } },
  ]),
  v('case-5-replaced-elsewhere', 'I.3.4 Replaced elsewhere', [
    AGREE,
    { remove: '.base' },
    { agree: true, user: 'b' },
    { call: ['find', 'deposit'], expect: { exit: 0, head: { $includes: 'replaced-elsewhere' }, next: { $includes: 'replaced-elsewhere' }, nextCalls: { 'replaced-elsewhere': ['change'] } } },
  ]),
];

const ENVELOPE = [
  v('json-form-example-I-1', ['I.4 The envelope', 'I.4.1 The JSON form', 'I.4.1 The bytes', 'I.5.6 facts'], [
    AGREE,
    { call: ['facts', 'state'], expect: { exit: 0, stdout: `{"base":"2.0","issue":"2.0","form":3,"format":"2.0","operation":"facts","arguments":{"relations":["state"]},"source":"disk","state":["valid"],"digest":"${HUT_DIGEST}","exit":0,"refusal":null,"findings":[],"result":{"lines":[["state","valid"]]},"head":[],"next":[]}\n` } },
  ]),
  v('json-form-members', 'I.4.1 The JSON form', [
    { call: ['nosuch'], expect: { exit: 2, refusal: ['R01', 'unknown word'], envelope: { '': { $keys: ['base', 'issue', 'form', 'format', 'operation', 'arguments', 'source', 'state', 'digest', 'exit', 'refusal', 'findings', 'result', 'head', 'next'] }, '/operation': null, '/arguments': {}, '/state': null, '/digest': null, '/source': 'disk' } } },
  ]),
  v('bytes-escapes', 'I.4.1 The bytes', [
    AGREE,
    { call: ['find', 'tab\there'], expect: { envelope: { '/arguments/words': ['tab\there'] } } },
    { call: ['find', 'tab\there', '--exact'], expect: { stdout: { $match: '"words":\\["tab\\\\there"\\]' } } },
  ]),
  v('members-of-a-result', 'I.4.1 Members of a result', [
    AGREE,
    { call: ['find', 'deposit', '--exact'], expect: { envelope: { '/form': 3, '/result/words/0': { $keys: ['word', 'n'] }, '/result/rows/0': { $keys: ['address', 'label', 'title', 'when', 'state', 'matched'] } } } },
  ]),
  v('arguments-of-each', 'I.4.1 arguments', [
    AGREE,
    { call: ['at', 'reception'], expect: { envelope: { '/arguments': { address: 'reception', body: false, brief: false, pack: null } } } },
    { call: ['why', 'reception#when-a-price-is-quoted-to-a-group'], expect: { envelope: { '/arguments': { rule: 'reception#when-a-price-is-quoted-to-a-group', way_of_working: null } } } },
    { call: ['check'], expect: { envelope: { '/arguments': { $members: { '/on': null, '/pin': null } } } } },
    { call: ['facts', 'state', 'part'], expect: { envelope: { '/arguments': { relations: ['state', 'part'] } } } },
    { call: ['change'], expect: { envelope: { '/arguments': { $members: { '/put': [], '/edit': [], '/old': [], '/new': [], '/only': [], '/pages': false, '/back': null, '/from': null, '/to': null } } } } },
    { call: ['undo', W0], expect: { envelope: { '/arguments': { $members: { '/witness': W0, '/only': [] } } } } },
    { call: ['run', 'reception/booking#tool-quote', '2'], expect: { envelope: { '/arguments': { address: 'reception/booking#tool-quote', values: ['2'], expect: null, env: [], allowances: null } } } },
  ]),
  v('arguments-order', 'I.4.1 arguments', [
    AGREE,
    { call: ['change'], expect: { envelope: { '/arguments': { $all: [{ $type: 'object' }, { $members: { '': { $not: null } } }] } }, stdout: { $match: '"arguments":\\{"put":\\[\\],"edit":\\[\\],"old":\\[\\],"new":\\[\\],"only":\\[\\],"pages":false,"back":null,"from":null,"to":null' } } },
    { call: ['undo', W0], expect: { stdout: { $match: `"arguments":\\{"witness":"${W0}","only":\\[\\]` } } },
  ]),
  // The product's options of undo follow its standard ones (I.4.1, arguments).
  v('arguments-undo-product', ['I.4.1 arguments', "I.5.9 List (the product's)"], [
    AGREE,
    { call: ['undo', '--list'], expect: { envelope: { '/arguments': { $members: { '/witness': null, '/only': [], '/list': true, '/drop': null, '/expect': null } } } } },
    { call: ['undo', '--list'], expect: { stdout: { $match: '"arguments":\\{"witness":null,"only":\\[\\],"list":true,"drop":null,"expect":null' } } },
  ]),
  v('head-order-and-text', 'I.4.2 Head lines, state lines, remarks', [
    AGREE,
    EDIT,
    CONFIG,
    { write: '.base/kept.lock', text: 'host 1 2026-01-01T00:00:00Z\n' },
    { call: ['find', 'deposit'], env: WITH_CONFIG, expect: { head: ['busy', 'not-yet-agreed'], envelope: { '/head/0/arguments': { $all: [{ $len: 1 }, { $members: { '/0': { $match: '(^|/)\\.base/kept\\.lock$' } } }] }, '/head/0/text': { $type: 'string' }, '/head/1/text': { $type: 'string' } } } },
  ]),
  v('head-labels-are-rows', 'I.4.2 Head lines, state lines, remarks', [
    AGREE,
    EDIT,
    { call: ['find', 'deposit'], expect: { envelope: { '/head/0/label': 'not yet agreed:' } } },
  ]),
  // The when value of a way of working, the member `when` of `at` and of a row of `find`, has one label in both text
  // forms: the row `when` of lines.tsv, printed as the row writes it.
  v('label-when-in-both-text-forms', 'I.4.2 Head lines, state lines, remarks', [
    { call: ['at', 'reception/booking'], expect: { exit: 0, result: { '/when': 'A group asks for beds.' } } },
    { call: ['at', 'reception/booking'], text: true, expect: { exit: 0, stdout: { $match: '(^|\\n)when: A group asks for beds\\.\\n' } } },
    { call: ['find', 'beds', '--exact'], text: true, expect: { exit: 0, stdout: { $match: '\\n {2}when: A group asks for beds\\.\\n' } } },
  ], 'suite:code:001'),
  v('remark-kept-state-not-verified-record', 'I.4.2 Head lines, state lines, remarks', [
    { mkdir: '~/.config/base/met.jsonl' },
    { call: ['change'], expect: { exit: 0 }, save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 0, result: { '/outcome': 'kept' }, head: { $includes: 'kept-state-not-verified' } } },
  ]),
  v('next-which-ids', ['I.4.3 The next: register', 'I.4.3 Which ids'], [
    { call: ['find', 'deposit'], expect: { next: ['not-agreed', 'find-rows'], envelope: { '/next': { $each: { $keys: ['id', 'text', 'call'] } } } } },
    { call: ['find', 'deposit', '--state', 'facts:nowhere.facts'], expect: { next: [] } },
  ]),
  v('next-refusal-ids', 'I.4.3 Which ids', [
    AGREE,
    { call: ['keep', 'xyz'], expect: { exit: 2, refusal: ['R01', 'form'], next: ['keep-refused'] } },
    { call: ['change', '--put', 'a\\b.md=x'], expect: { exit: 2, refusal: ['R01', 'form'], next: ['change-stopped'] } },
    { call: ['at', 'nowhere'], expect: { exit: 2, refusal: ['R02', 'names nothing'], next: [] } },
  ]),
  v('next-no-base-folder-alone', 'I.4.3 Which ids', [{ call: ['find', 'deposit'], expect: { exit: 3, refusal: ['R03', 'no BASE folder'], next: ['no-base-folder'] } }], NONE),
  v('next-call-change-print', 'I.4.3 The call', [
    AGREE,
    EDIT,
    { call: ['change', '--only', 'reception/AGENTS.md'], save: { w0: '/result/witness' } },
    { call: ['change', '--only', 'reception/AGENTS.md'], expect: { next: { $includes: 'change-print' }, nextCalls: { 'change-print': ['keep', '${w0}', '--only', 'reception/AGENTS.md'] } } },
  ]),
  v('next-call-keep-done', 'I.4.3 The call', [
    AGREE,
    EDIT,
    { call: ['change'], save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { next: ['keep-done'], nextCalls: { 'keep-done': ['change', '--back', '${w}'] } } },
  ]),
  v('next-call-undo-done', ['I.4.3 The call', "I.5.9 List (the product's)"], [
    AGREE,
    EDIT,
    { call: ['change'], save: { w: '/result/witness' } },
    { call: ['undo', '${w}'], expect: { exit: 0, next: ['undo-done'], nextCalls: { 'undo-done': ['undo', '--list'] } } },
  ]),
  v('next-call-proposal-waiting', 'I.4.3 The call', [
    AGREE,
    { call: ['change', '--put', 'notes.md'], stdin: '# Notes\n' },
    { call: ['find', 'deposit'], expect: { next: { $includes: 'proposal-waiting' }, nextCalls: { 'proposal-waiting': ['change', '--put', 'notes.md=.proposed/notes.md.txt'] } } },
  ]),
  v('next-call-change-stopped', 'I.4.3 The call', [
    AGREE,
    BAD_BYTE,
    { call: ['change'], save: { w: '/result/witness' } },
    // The line not-yet-agreed stands, so the id not-agreed does too, first in the order of the register (I.4.3, rule 3).
    { call: ['change'], expect: { exit: 0, next: ['not-agreed', 'change-stopped'], nextCalls: { 'change-stopped': ['undo', '${w}'] }, result: { '/refused': 'new fault' } } },
    { call: ['keep', '${w}'], expect: { exit: 2, refusal: ['R05', 'new fault'], next: ['keep-refused'], envelope: { '/findings': { $minLen: 1 } } } },
  ]),
  v('refusals-closed', 'I.4.4 Refusals and exit codes', [
    AGREE,
    { call: ['at', 'reception', '--pack', '0'], expect: { exit: 2, refusal: ['R01', 'form'] } },
    { call: ['why', 'nowhere#rule'], expect: { exit: 2, refusal: ['R02', 'names nothing'] } },
    { call: ['why', 'reception/booking'], expect: { exit: 2, refusal: ['R02', 'kind'] } },
  ]),
  v('refusal-leaves-folder', ['I.4.4 What a refusal leaves', 'I.7 The eight laws of consent'], [
    AGREE,
    EDIT,
    { call: ['keep', W0], expect: { exit: 2, refusal: ['R05', 'changed since shown', 'proposal'], envelope: { '/result': null } } },
    { files: { 'reception/AGENTS.md': { $match: 'zebra' }, '.base/pending': null } },
    { call: ['change'], expect: { next: ['not-agreed', 'change-print'] } },
  ]),
  v('order-of-tests', 'I.4.4 The order of the tests', [
    { call: ['find', 'deposit', '--nosuch', '--state', 'dir:no-such-folder'], expect: { exit: 2, refusal: ['R01', 'unknown word'] } },
    { call: ['find', 'deposit', '--state', 'nowhere:x'], expect: { exit: 2, refusal: ['R01', 'form'] } },
    { call: ['find', 'deposit', '--state', 'dir:no-such-folder'], expect: { exit: 3, refusal: ['R04', 'not read'] } },
    { call: ['find', 'deposit'], expect: { exit: 3, refusal: ['R03', 'no BASE folder'] } },
    { call: ['find', 'deposit', '--part', 'nowhere'], expect: { exit: 3, refusal: ['R03', 'no BASE folder'] } },
  ], NONE),
  v('exit-codes', 'I.4.4 Exit codes', [
    BAD_BYTE,
    { call: ['check'], expect: { exit: 1, envelope: { '/exit': 1 } } },
    { call: ['facts', 'state'], expect: { exit: 0 } },
  ]),
  v('member-hint', 'I.4.4 The member hint', [
    AGREE,
    { call: ['at', 'nowhere'], expect: { exit: 2, refusal: ['R02', 'names nothing'], envelope: { '/result': { $any: [null, { $keys: ['hint'] }] } } } },
    { call: ['find', 'deposit'], expect: { exit: 0, result: { '/hint': { $absent: true } } } },
    { call: ['check'], expect: { result: { '/hint': { $absent: true } } } },
  ]),
  v('hint-alone-non-answers', 'I.4.4 Results that are a hint alone', [{ call: ['at', 'notes.md'], expect: { exit: 3, refusal: ['R03', 'no BASE folder'], next: ['no-base-folder'], envelope: { '/result': { $any: [null, { $keys: ['hint'] }] } } } }], NONE),
  v('pattern-drop-witness', ['I.4.5 One pattern confirms', "I.5.9 Drop (the product's)"], [
    AGREE,
    { call: ['undo', '--drop', '2999-01-01'], expect: { exit: 0, result: { '/witness': { $match: '^d3:[0-9a-f]{64}$' } } }, save: { d: '/result/witness' } },
    { call: ['undo', '--drop', '2999-01-01', '--expect', W0], expect: { exit: 2, refusal: ['R01', 'form'] } },
    { call: ['undo', '--drop', '2999-01-01', '--expect', D32], expect: { exit: 2, refusal: ['R01', 'form'] } },
    { call: ['undo', '--drop', '2999-01-01', '--expect', D0], expect: { exit: 2, refusal: ['R05', 'changed since shown'] } },
    { call: ['undo', '--drop', '2999-01-01', '--expect', '${d}'], expect: { exit: 0 } },
  ]),
  v('show-out-unit', 'I.4.6 show', [
    BAD_BYTE,
    // No agreed state yet: a non-answer carries the state lines of rows 2 to 12 that hold (I.4.2), no-agreed-state first.
    { call: ['at', 'reception#when-a-price-is-quoted-to-a-group'], expect: { exit: 3, refusal: ['R03', 'set aside'], head: ['no-agreed-state', 'set-aside'], next: ['set-aside'], result: { '/unread/0/text': { $match: '<0xFF>' } } } },
  ]),
];

const OUT = { write: 'kitchen/AGENTS.md', b64: Buffer.from('# Kitchen\n\nBad byte \xff here.\n', 'latin1').toString('base64') };
const PARTIAL_AND_QUERIES = [
  v('nine-operations-options', 'I.5 The nine operations', [
    AGREE,
    { call: ['find', 'deposit', '--lang', 'fr'], expect: { exit: 0 } },
    { call: ['find', 'deposit', '--state', 'disk'], expect: { exit: 0 } },
    { call: ['change', '--lang', 'fr'], expect: { exit: 0 } },
  ]),
  v('partial-none', 'I.5.1 A partial state', [
    { call: ['find', 'x'], expect: { exit: 3, refusal: ['R03', 'no BASE folder'] } },
    { call: ['why', 'x#y'], expect: { exit: 3, refusal: ['R03', 'no BASE folder'] } },
    { call: ['check'], expect: { exit: 1, refusal: null, envelope: { '/state/0': 'none' } } },
    { call: ['facts'], expect: { exit: 0, refusal: null } },
    { call: ['change'], expect: { exit: 0, refusal: null } },
  ], NONE),
  v('partial-find', 'I.5.1 A partial state', [
    OUT,
    { call: ['find', 'deposit'], expect: { exit: 0, head: { $includes: 'set-aside' }, next: { $includes: 'set-aside' } } },
  ]),
  v('partial-gaps-member', 'I.5.1 A partial state', [AGREE, { call: ['at', 'reception/booking'], expect: { exit: 0, result: { '/gaps': [] } } }, { call: ['why', 'reception#when-a-price-is-quoted-to-a-group', 'reception/booking'], expect: { result: { '/gaps': [] } } }]),
  v('check-call', ['I.5.5 check', 'I.5.5 Call'], [
    AGREE,
    { call: ['check', '--on', 'tomorrow'], expect: { exit: 2, refusal: ['R01', 'form'] } },
    { call: ['check', '--on', '2027-12-31'], expect: { exit: 0, result: { '/due': [{ day: '2027-01-05', address: 'journal.md#stay-of-the-walking-club', words: 'deposit' }], '/due_unread': [] } } },
    { call: ['check'], expect: { exit: 0, result: { '/due': null, '/due_unread': null, '/errors': 0, '/tree_hash': { $match: '^sha256:[0-9a-f]{64}$' }, '/semantic_tree_hash': { $match: '^sha256:[0-9a-f]{64}$' } } } },
  ]),
  v('check-partial', 'I.5.5 check', [OUT, { call: ['check'], expect: { exit: 1, result: { '/partial': { $keys: ['out', 'gaps', 'sound'] } } } }]),
  v('check-head-page-behind', 'I.5.5 The head', [
    { write: 'AGENTS.md', text: '# Hut\nBASE: 2.0. Views: pages-3.\n\nThe hut.\n' },
    { call: ['check'], expect: { head: { $includes: 'page-behind' }, envelope: { '/head': { $includes: { id: 'page-behind', label: 'page behind:', arguments: ['INDEX.md', 'missing'], text: null } } } } },
  ], { files: { 'AGENTS.md': '# Hut\nBASE: 2.0.\n\nThe hut.\n' } }),
  v('facts-call', ['I.5.6 Call', 'I.5.6 facts'], [
    AGREE,
    { call: ['facts', 'nosuch'], expect: { exit: 2, refusal: ['R01', 'unknown word'] } },
    { call: ['facts', 'state'], expect: { exit: 0, result: { '/lines': [['state', 'valid']] }, next: [] } },
  ]),
];

// The hut with a way of working that is followed only and that nothing follows: the notice N405 is raised in it.
const LONELY = { suite: 'text:3', files: { 'reception/AGENTS.md': '# Reception\n\n## Rules\n\n### When a price is quoted to a group\nReplaces: ..#when-a-price-is-quoted\n\nQuote per person.\n\n## Ways of working\n\n### Lonely\nUse when: (followed only)\n\nNobody reads this.\n' } };
const GIT = [{ git: ['init', '-q', '-b', 'main'] }, { git: ['add', '-A'] }, { git: ['commit', '-q', '-m', 'the hut'] }];

// The ids of the register brought by a condition of the state or of the thing opened.
const IDS_BY_CONDITION = [
  v('tidy-check-and-at', ['I.4.3 Which ids', 'I.5.5 check', 'I.5.3 at'], [
    AGREE,
    { call: ['check'], expect: { exit: 0, next: { $includes: 'tidy' } } },
    { call: ['at', 'reception/lonely'], expect: { exit: 0, next: { $includes: 'tidy' } } },
    { call: ['at', 'reception/booking'], expect: { exit: 0, next: { $excludes: 'tidy' } } },
  ], LONELY),
  v('not-agreed-git-unreadable', ['I.4.3 The call', 'I.3.4 Agreed state unreadable'], [
    ...GIT,
    // The branch names a commit the repository does not hold: HEAD cannot be read.
    { write: '.git/refs/heads/main', text: '0123456789abcdef0123456789abcdef01234567\n' },
    // Under git the repair of the repository comes first: `not-agreed` calls nothing.
    { call: ['check'], expect: { head: { $includes: 'agreed-state-unreadable' }, next: { $includes: 'not-agreed' }, nextCalls: { 'not-agreed': null } } },
  ]),
  v('conflicted-copy-of-part', ['I.4.2 Head lines, state lines, remarks', 'I.5.3 at'], [
    AGREE,
    { copy: 'reception/AGENTS.md', to: 'reception/AGENTS (conflicted copy).md' },
    { call: ['at', 'reception'], expect: { exit: 0, head: { $includes: 'conflicted-copy-of' }, headArgs: { 'conflicted-copy-of': ['AGENTS.md'] } } },
    { call: ['at', '.'], expect: { exit: 0, head: { $excludes: 'conflicted-copy-of' } } },
  ]),
  v('first-meeting-differ', ['I.3.4 First meeting', 'I.4.2 Head lines, state lines, remarks'], [
    ...GIT,
    { append: 'reception/AGENTS.md', text: '- Watch the zebra.\n' },
    { call: ['find', 'deposit'], expect: { head: { $includes: 'first-meeting' }, headArgs: { 'first-meeting': ['1'] }, next: { $includes: 'first-meeting' }, nextCalls: { 'first-meeting': ['change'] } } },
  ]),
];

/** @param {string} root */
export function vectors(root) {
  return [...claim(root), ...terms(root), ...AGREED_STATE, ...FIVE_CASES, ...ENVELOPE, ...PARTIAL_AND_QUERIES, ...IDS_BY_CONDITION];
}
