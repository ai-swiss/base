// The family c of the interface suite, change and consent: the bindings (git and plain), the side store, the user
// record and the locks, `change` and its six sources, `keep` and its steps, the placing routine and its outcomes,
// `undo`, the eight laws of consent, pages, and the limits. Each vector states what Part 1 of specs/program.md states;
// where the reference program differs, test/interface/known.tsv marks the vector with the entry that explains it.

import { createHash } from 'node:crypto';
import { suiteFiles } from '../play.mjs';
import { settingsVectors } from '../c-settings.mjs';
import { AGREE, CHANGE, CONFIG, EDIT, GIT, HUT_AGREED_SET, KEEP, MEET, PAGES, RECEPTION, RECEPTION_2, SHOWN_THEN_KEPT, UNDO, VIEWS, WITH_CONFIG, v } from '../c-consent.mjs';

export const family = 'c';
export const gzip = false;

const sha = (/** @type {Buffer | string} */ b) => createHash('sha256').update(b).digest('hex');
const escape = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The manifest of the first agreement of the hut, as a regular expression (its date varies). @param {string} root */
function hutManifest(root) {
  const files = suiteFiles(root, 'text:3');
  const lines = HUT_AGREED_SET.map((p) => {
    const b = Buffer.from(files[p], 'base64');
    return escape(`{"path":"${p}","sha256":"${sha(b)}","size":${b.length}}\n`);
  });
  return `^\\{"previous":null,"witness":"v3:[0-9a-f]{64}","date":"\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d(\\.\\d+)?Z"(,"tool":"[^"]+")?\\}\\n${lines.join('')}$`;
}

/** The hut below the top of a repository, made in the folder that holds it, whose one commit holds another file. */
const NESTED = [{ git: ['init', '-q', '-b', 'main', '..'] }, { write: '../other.txt', text: 'another project\n' }, { git: ['-C', '..', 'add', 'other.txt'] }, { git: ['-C', '..', 'commit', '-q', '-m', 'another project'] }];

const GIT_BINDING = [
  v('git-first-meeting', ['I.3.2 git', 'I.3.4 First meeting', 'I.5.8 The door and the store'], [
    ...GIT,
    { call: ['find', 'deposit'], expect: { head: ['first-meeting'], next: { $includes: 'first-meeting' } } },
    { call: ['change'], expect: { exit: 0, result: { '/case': 'first meeting', '/witness': { $match: '^v3:' } } }, save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 0, result: { '/outcome': 'kept' } } },
    { git: ['rev-list', '--count', 'HEAD'], out: '1\n' },
    { files: { '~/.config/base/met.jsonl': { $match: '"root":"${root}","date":"[^"]+","first":\\["[0-9a-f]{40}"\\]' } } },
    { call: ['find', 'deposit'], expect: { head: [] } },
  ]),
  v('git-commit', ['I.3.5 The git binding', 'I.3.5 The commit'], [
    ...GIT,
    ...MEET,
    EDIT,
    { call: ['change'], expect: { exit: 0, result: { '/commit': { branch: 'main', subject: 'base keep: 1 change', repository: null }, '/not_agree': null, '/hooks': [] } }, save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 0, result: { '/outcome': 'kept' }, next: ['keep-done'] } },
    { git: ['log', '-1', '--format=%B'], out: { $match: '^base keep: 1 change\\n\\n {4}reception/AGENTS\\.md\\n\\nBase-Kept: ${w}\\nBase-Tool: [^\\n]+\\n' } },
    { git: ['rev-list', '--count', 'HEAD'], out: '2\n' },
    { git: ['status', '--porcelain'], out: '' },
  ]),
  v('git-hooks-listed-never-run', ['I.3.5 Hooks are listed and never run', 'I.3.5 Every call of git'], [
    ...GIT,
    ...MEET,
    { write: '.git/hooks/pre-commit', text: '#!/bin/sh\ntouch "$(git rev-parse --show-toplevel)/hook-ran"\n' },
    { mode: '.git/hooks/pre-commit', bits: '755' },
    EDIT,
    { call: ['change'], expect: { exit: 0, result: { '/hooks': ['pre-commit'] } }, save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 0, result: { '/outcome': 'kept', '/hooks': ['pre-commit'] } } },
    { files: { 'hook-ran': null } },
  ]),
  v('git-hooks-path-never-run', 'I.3.5 Every call of git', [
    ...GIT,
    ...MEET,
    { write: 'evil/pre-commit', text: '#!/bin/sh\ntouch "$(git rev-parse --show-toplevel)/hook-ran"\n' },
    { mode: 'evil/pre-commit', bits: '755' },
    { git: ['config', 'core.hooksPath', 'evil'] },
    EDIT,
    ...SHOWN_THEN_KEPT([]),
    { files: { 'hook-ran': null } },
  ]),
  v('git-filter-placed-not-agreed', ['I.3.5 Placed, not agreed', 'I.3.5 Every call of git', 'I.5.8 The four outcomes'], [
    ...GIT,
    ...MEET,
    { write: '.gitattributes', text: 'reception/AGENTS.md filter=evil\n' },
    { git: ['add', '.gitattributes'] },
    { git: ['commit', '-q', '-m', 'attributes'] },
    { git: ['config', 'filter.evil.clean', 'touch filter-ran; cat'] },
    { git: ['config', 'filter.evil.smudge', 'touch filter-ran; cat'] },
    EDIT,
    { call: ['change'], expect: { exit: 0, result: { '/not_agree': 'reception/AGENTS.md has the attribute filter=evil' } }, save: { w: '/result/witness' } },
    // The texts stand on the disk as not yet agreed, so the id not-agreed stands before the outcome's (I.4.3, rule 3).
    { call: ['keep', '${w}'], expect: { exit: 1, next: ['not-agreed', 'keep-not-agreed'], result: { '/outcome': 'placed, not agreed', '/reason': 'reception/AGENTS.md has the attribute filter=evil', '/commands': { $len: 1 } } } },
    { files: { 'filter-ran': null } },
    { git: ['rev-list', '--count', 'HEAD'], out: '2\n' },
  ]),
  v('git-gpgsign-placed-not-agreed', 'I.3.5 Placed, not agreed', [
    ...GIT,
    ...MEET,
    { git: ['config', 'commit.gpgsign', 'true'] },
    EDIT,
    { call: ['change'], expect: { exit: 0, result: { '/not_agree': 'commit.gpgsign is true' } }, save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 1, next: ['not-agreed', 'keep-not-agreed'], result: { '/outcome': 'placed, not agreed', '/reason': 'commit.gpgsign is true', '/commands/0': { $all: [{ $minLen: 7 }, { $members: { '/0': 'git', '/1': 'commit', '/2': '--only', '/3': '--cleanup=verbatim', '/4': '-F' } }] } } } },
    { files: { 'reception/AGENTS.md': RECEPTION_2 } },
    { call: ['find', 'deposit'], expect: { head: { $includes: 'not-yet-agreed' } } },
  ]),
  v('git-stored-form', 'I.3.5 The stored form', [
    { write: '.gitattributes', text: '* text=auto\n' },
    ...GIT,
    ...MEET,
    { write: 'reception/AGENTS.md', text: RECEPTION.replace(/\n/g, '\r\n') },
    { call: ['change'], expect: { exit: 0, next: ['unchanged'], result: { '/witness': null } } },
  ]),
  v('git-path-under-a-filter', 'I.3.5 A path under a filter', [
    { write: '.gitattributes', text: 'prices.md ident\n' },
    ...GIT,
    ...MEET,
    { call: ['find', 'deposit', '--exact'], expect: { head: { $includes: 'kept-state-not-verified' }, envelope: { '/head': { $includes: { id: 'kept-state-not-verified', label: 'kept state not verified:', arguments: ['ident=set'], text: null } } } } },
  ]),
  v('git-staged', 'I.3.5 What a repository adds to keep', [
    ...GIT,
    ...MEET,
    { write: 'reception/AGENTS.md', text: `${RECEPTION}\nStaged words.\n` },
    { git: ['add', 'reception/AGENTS.md'] },
    EDIT,
    { call: ['change'], save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 2, refusal: ['R05', 'also changed on the disk', 'reception/AGENTS.md (staged)'] } },
  ]),
  v('git-index-lock', 'I.3.5 What a repository adds to keep', [
    ...GIT,
    ...MEET,
    CONFIG,
    EDIT,
    { call: ['change'], save: { w: '/result/witness' } },
    { write: '.git/index.lock', text: '' },
    { call: ['keep', '${w}'], env: WITH_CONFIG, expect: { exit: 2, refusal: ['R05', 'busy'] } },
    { git: ['rev-list', '--count', 'HEAD'], out: '1\n' },
  ]),
  v('git-commits-outside', 'I.3.5 Commits made outside the program', [
    ...GIT,
    ...MEET,
    EDIT,
    ...SHOWN_THEN_KEPT([]),
    { write: 'reception/AGENTS.md', text: RECEPTION },
    { git: ['commit', '-q', '-am', 'by hand'] },
    { call: ['check'], expect: { head: { $includes: 'agreed-outside-base' }, headArgs: { 'agreed-outside-base': { $all: [{ $len: 2 }, { $members: { '/0': '1' } }] } } } },
    { call: ['change'], expect: { head: { $includes: 'agreed-outside-base' } } },
  ]),
  v('git-side-store', ['I.3.8 The side store', 'I.3.8 What is written outside the folder'], [
    ...GIT,
    ...MEET,
    EDIT,
    ...SHOWN_THEN_KEPT([]),
    { ls: '.', out: { $excludes: '.base' } },
    { ls: '.git/base', out: { $each: { $any: ['pending', 'aside', 'undone'] } } },
  ]),
  v('limit-commit-agrees', 'I.9 Limits', [
    ...GIT,
    ...MEET,
    EDIT,
    { git: ['commit', '-q', '-am', 'an assistant commits its own edit'] },
    { call: ['find', 'night', '--exact'], expect: { head: [], result: { '/met_nothing': [] } } },
  ]),
  v('git-nested-none', ['I.3.4 No agreed state yet', 'I.3.5 The git binding'], [
    ...NESTED,
    { call: ['find', 'dinner'], expect: { head: { $all: [{ $includes: 'no-agreed-state' }, { $excludes: 'first-meeting' }] } } },
    { call: ['change'], expect: { exit: 0, result: { '/case': 'first agreement' } } },
  ]),
  v('git-names-repository', 'I.3.5 What a repository adds to keep', [
    ...NESTED,
    { call: ['change'], expect: { exit: 0, result: { '/commit/repository': { $all: [{ $type: 'string' }, { $not: '${root}' }] } } }, save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 0, result: { '/outcome': 'kept' } } },
    { git: ['-C', '..', 'rev-list', '--count', 'HEAD'], out: '2\n' },
  ]),
  v('git-ignored', 'I.3.5 What a repository adds to keep', [
    ...GIT,
    ...MEET,
    { write: '.gitignore', text: 'drafts/\n' },
    { call: ['change', '--put', 'drafts/AGENTS.md'], stdin: '# Drafts\n\nNot yet.\n', expect: { exit: 0, result: { '/refused': 'ignored by git' } }, save: { w: '/result/witness' } },
    { call: ['keep', '${w}', '--put', 'drafts/AGENTS.md'], stdin: '# Drafts\n\nNot yet.\n', expect: { exit: 2, refusal: ['R05', 'ignored by git', 'drafts/AGENTS.md'] } },
    { git: ['rev-list', '--count', 'HEAD'], out: '1\n' },
  ]),
];

/** The vectors of the plain binding whose expectation is computed from the hut. @param {string} root */
function plainBinding(root) {
  return [
    v('plain-manifest', ['I.3.6 The plain binding', 'I.3.6 The manifest', 'I.3.6 The bytes of the store', 'I.7 The eight laws of consent'], [AGREE, { files: { '.base/kept': { $match: hutManifest(root) } } }]),
    v('plain-objects', 'I.3.6 The objects', [AGREE, { files: { [`.base/objects/${sha(Buffer.from(suiteFiles(root, 'text:3')['reception/AGENTS.md'], 'base64'))}`]: RECEPTION } }]),
    v('plain-shared-store', ['I.3.6 The manifest', 'I.3.6 The objects', 'I.3.6 The bytes of the store'], [...handStore(root), { call: ['find', 'deposit'], expect: { exit: 0, head: ['first-meeting'] } }, { call: ['change'], expect: { result: { '/case': 'first meeting' } } }]),
  ];
}

/**
 * The side store of the hut written by hand in the form Part 1 fixes, as another program would write it: the pointer
 * `.base/kept` with its first line and one line per path, and each object under its digest. The program reads it as
 * the agreed state: this user has not met it, so it is a first meeting, never an unreadable state.
 * @param {string} root
 */
function handStore(root) {
  const files = suiteFiles(root, 'text:3');
  const lines = HUT_AGREED_SET.map((p) => {
    const b = Buffer.from(files[p], 'base64');
    return JSON.stringify({ path: p, sha256: sha(b), size: b.length });
  });
  const head = JSON.stringify({ previous: null, witness: `v3:${'0123456789abcdef'.repeat(4)}`, date: '2026-12-01T10:00:00Z' });
  return [
    ...HUT_AGREED_SET.map((p) => ({ write: `.base/objects/${sha(Buffer.from(files[p], 'base64'))}`, b64: files[p] })),
    { write: '.base/.gitignore', text: '*\n' },
    { write: '.base/kept', text: `${[head, ...lines].join('\n')}\n` },
  ];
}

const PLAIN = [
  v('plain-agreement-chain', 'I.3.6 The agreement', [
    AGREE,
    { read: '.base/kept', match: '^(\\{.*)\\n', save: 'first' },
    EDIT,
    ...SHOWN_THEN_KEPT([]),
    { files: { '.base/kept': { $match: '^\\{"previous":"[0-9a-f]{64}","witness":"${w}","date":"[^"]+"(,"tool":"[^"]+")?\\}\\n' }, '.base/kept.lock': null } },
    { ls: '.base/pending', out: [] },
  ]),
  v('plain-pointer-moved', ['I.3.6 The agreement', 'I.5.8 The witness'], [
    AGREE,
    EDIT,
    { write: 'shared/safety/AGENTS.md', text: '# Safety\nBASE: 2.0.\n\n## Rules\n\n### When someone is hurt\n\nCall the rescue service first, then the warden.\n' },
    { write: 'AGENTS.md', text: '# Hut\nBASE: 2.0.\nAdopts: shared/safety\nMounts: shared/safety sha256:e0b88571bb9f47efb6391ff5e8943c5382e03f89202a3f8b04625c456f15ea06\n\nThe hut, by the lake.\n\n## Rules\n\n### When a price is quoted\nMay be replaced.\n\nUse [Prices](prices.md).\n' },
    { call: ['change', '--only', 'reception/AGENTS.md'], save: { w1: '/result/witness' } },
    ...SHOWN_THEN_KEPT(['--only', 'AGENTS.md'], 'w2'),
    // The agreement in force moved AGENTS.md, which the proposal holds in its second list: the witness the proposal has
    // over the agreed lines of the replaced state is not the one given, so the argument is proposal (I.5.8, step 4).
    { call: ['keep', '${w1}', '--only', 'reception/AGENTS.md'], expect: { exit: 2, refusal: ['R05', 'changed since shown', 'proposal'] } },
  ]),
  v('plain-volume', 'I.3.6 The volume', [AGREE, { ls: '.base', out: ['.gitignore', 'aside', 'kept', 'objects', 'pending', 'undone'] }]),
  v('side-store-closed', ['I.3.8 The side store, the user record, the locks', 'I.3.8 The side store'], [
    AGREE,
    EDIT,
    { call: ['change'], save: { w: '/result/witness' } },
    { call: ['undo', '${w}'], expect: { exit: 0 } },
    { ls: '.base', out: ['.gitignore', 'aside', 'kept', 'objects', 'pending', 'undone'] },
    { ls: '.base/aside', out: [] },
  ]),
  v('undone-store', ['I.3.8 The undone store', "I.5.9 List (the product's)"], [
    AGREE,
    EDIT,
    { call: ['change'], save: { w: '/result/witness' } },
    { call: ['undo', '${w}'], expect: { exit: 0, result: { '/outcome': 'returned' } } },
    { call: ['undo', '--list'], expect: { exit: 0, next: [], result: { '/outcome': null, '/entries': { $all: [{ $len: 1 }, { $members: { '/0/path': 'reception/AGENTS.md', '/0/size': Buffer.byteLength(RECEPTION_2), '/0/date': { $match: 'Z$' }, '/0/call': { $all: [{ $len: 3 }, { $members: { '/0': 'change', '/1': '--put', '/2': { $match: '^reception/AGENTS\\.md=' } } }] } } }] }, '/by_hand': [] } } },
  ]),
  v('unsafe-side-store', 'I.3.8 Before any write', [
    AGREE,
    { mode: '.base', bits: '777' },
    EDIT,
    { call: ['change'], save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 2, refusal: ['R05', 'unsafe kept state'] } },
    { call: ['find', 'deposit'], expect: { head: { $includes: 'agreed-state-unreadable' }, headArgs: { 'agreed-state-unreadable': ['unsafe kept state'] } } },
  ]),
  v('locks-kept-lock', 'I.3.8 The locks', [
    AGREE,
    CONFIG,
    EDIT,
    { call: ['change'], save: { w: '/result/witness' } },
    { write: '.base/kept.lock', text: 'elsewhere 42 2026-12-01T00:00:00Z\n' },
    { call: ['keep', '${w}'], env: WITH_CONFIG, expect: { exit: 2, refusal: ['R05', 'busy'] } },
    { call: ['undo', '${w}'], env: WITH_CONFIG, expect: { exit: 2, refusal: ['R05', 'busy'] } },
    { call: ['find', 'deposit'], env: WITH_CONFIG, expect: { exit: 0, head: { $includes: 'busy' } } },
    { files: { '.base/kept.lock': 'elsewhere 42 2026-12-01T00:00:00Z\n', 'reception/AGENTS.md': RECEPTION_2 } },
  ]),
  v('lookups-write-nothing', ['I.3.8 What a call consults', 'I.3.4 The five cases'], [
    AGREE,
    { call: ['find', 'deposit'] },
    { call: ['at', 'reception/booking'] },
    { call: ['why', 'reception#when-a-price-is-quoted-to-a-group'] },
    { call: ['check'] },
    { call: ['facts'] },
    { ls: '.', out: ['.base', 'AGENTS.md', 'journal.md', 'prices.md', 'reception', 'shared'] },
    { ls: '.base/pending', out: [] },
  ]),
  v('written-outside', 'I.3.8 What is written outside the folder', [
    AGREE,
    { call: ['change', '--put', 'notes.md'], stdin: '# Notes\n', expect: { exit: 0, result: { '/waits': ['.proposed/notes.md.txt'] } } },
    { files: { '.proposed/notes.md.txt': '# Notes\n', '.proposed/.gitignore': '*\n', 'notes.md': null } },
    { ls: '.', out: ['.base', '.proposed', 'AGENTS.md', 'journal.md', 'prices.md', 'reception', 'shared'] },
  ]),
  // A folder whose write bit is taken off refuses the link of a new file: the reason names that refusal, the intent
  // stays, and the replay places the file once the folder can be written again.
  v('keep-not-written', ['I.5.8 The placing routine', 'I.5.8 The four outcomes'], [
    AGREE,
    { call: ['change', '--put', 'reception/notes.md'], stdin: '# Notes\n', save: { w: '/result/witness' } },
    { mode: 'reception', bits: '555' },
    { call: ['keep', '${w}', '--put', 'reception/notes.md=.proposed/reception/notes.md.txt'], expect: { exit: 1, result: { '/outcome': 'kept; not placed', '/not_placed': [{ path: 'reception/notes.md', reason: 'not written' }] }, head: { $includes: 'placing-incomplete' }, next: { $includes: 'keep-partial' } } },
    { mode: 'reception', bits: '755' },
    { call: ['keep', '${w}'], expect: { exit: 0, result: { '/outcome': 'unchanged' }, head: { $includes: 'finished-an-interrupted-keep' } } },
    { files: { 'reception/notes.md': '# Notes\n' } },
    { ls: '.base/pending', out: [] },
  ]),
  // No entry leaves the undone store but by undo --drop: check says what it holds, and keep answers no member dropped.
  v('check-undone', ['I.5.5 check', 'I.3.8 The undone store'], [
    AGREE,
    { call: ['check'], expect: { result: { '/undone': { entries: 0, size: 0, oldest: null } } } },
    EDIT,
    { call: ['change'], save: { w: '/result/witness' } },
    { call: ['undo', '${w}'], expect: { exit: 0, result: { '/outcome': 'returned', '/dropped': 0 } } },
    { call: ['check'], expect: { result: { '/undone/entries': 1, '/undone/size': RECEPTION_2.length, '/undone/oldest/path': 'reception/AGENTS.md' } } },
    { call: ['change', '--put', 'notes.md'], stdin: '# Notes\n', save: { n: '/result/witness' } },
    { call: ['keep', '${n}', '--put', 'notes.md=.proposed/notes.md.txt'], expect: { exit: 0, result: { '/outcome': 'kept', '/dropped': { $absent: true } } } },
    { call: ['check'], expect: { result: { '/undone/entries': 1 } } },
  ]),
];

// A comparison of two states names the pages the second changes, computed from the facts of each (B2.P19).
const PAGES_COMPARED = [
  v('pages-change-from', ['I.5.7 change --from <state> [--to <state>]', 'I.8 In a print'], [
    AGREE,
    { copy: '.', to: '../before' },
    { append: 'reception/AGENTS.md', text: '\n### When a guest sings\n\nListen.\n' },
    { call: ['change', '--from', 'dir:${root}/../before'], expect: { exit: 0, result: { '/witness': null, '/pages/refresh': ['reception/INDEX.md'], '/pages/remove': [] } } },
    { call: ['change', '--from', 'dir:${root}/../before', '--to', 'dir:${root}/../before'], expect: { exit: 0, result: { '/pages/refresh': [], '/pages/remove': [] } } },
  ], VIEWS),
];

// What a placing leaves behind: a path the routine could not place, and a save that a finish moved out of its way.
const LEFT_BEHIND = [
  v('keep-partial-blocked', ['I.5.8 The placing routine', 'I.5.8 The four outcomes', 'I.4.3 The call'], [
    AGREE,
    CONFIG,
    { write: '.proposed/r.txt', text: RECEPTION_2 },
    { call: ['change', '--put', 'reception/AGENTS.md=.proposed/r.txt'], save: { w: '/result/witness' } },
    // A folder that cannot be written refuses the rename that sets the old file aside: the placing is blocked.
    { mode: 'reception', bits: '555' },
    { call: ['keep', '${w}', '--put', 'reception/AGENTS.md=.proposed/r.txt'], env: WITH_CONFIG, expect: { exit: 1, result: { '/outcome': 'kept; not placed', '/not_placed': [{ path: 'reception/AGENTS.md', reason: 'not written' }] }, next: { $includes: 'keep-partial' }, nextCalls: { 'keep-partial': ['keep', '${w}'] } } },
    { mode: 'reception', bits: '755' },
  ]),
  v('displaced-save', ['I.5.8 When keep is interrupted', 'I.3.8 The undone store', 'I.4.2 Head lines, state lines, remarks'], [
    AGREE,
    // A file of role o left in aside/ whose path holds other bytes than the agreed ones: a save made meanwhile.
    { write: '.base/aside/fix.t1.o.reception%2FAGENTS.md', text: 'Saved by another program.\n' },
    { call: ['find', 'deposit'], expect: { head: { $includes: 'placing-incomplete' } } },
    EDIT,
    { call: ['change'], save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 0, result: { '/outcome': 'kept' } } },
    { call: ['find', 'deposit'], expect: { head: { $includes: 'displaced' }, headArgs: { displaced: ['reception/AGENTS.md'] } } },
  ]),
  v('change-back-list', 'I.5.7 change --back with no witness', [
    AGREE,
    { call: ['change', '--back'], expect: { exit: 0, next: [], result: { '/binding': 'plain', '/clock_note': 'according to the clock of the machine that kept it', '/agreements/0/kind': 'agreement', '/agreements/0/call/0': 'change' } } },
    { call: ['change', '--back', '--only', 'policy.md'], expect: { exit: 2, refusal: ['R01', 'together', 'back, only'] } },
    { call: ['change', '--back', '--from', 'disk'], expect: { exit: 2, refusal: ['R01', 'together', 'back, from'] } },
  ]),
];

/** @param {string} root */
export function vectors(root) {
  return [...GIT_BINDING, ...plainBinding(root), ...PLAIN, ...CHANGE, ...KEEP, ...UNDO, ...PAGES, ...PAGES_COMPARED, ...LEFT_BEHIND, ...settingsVectors(root)];
}
