// The vectors of the family c that hold change, keep, undo and pages (test/interface/vectors/c.mjs gathers them with
// the bindings), and the folders and steps the family shares. Each vector states what Part 1 of specs/program.md
// states; test/interface/known.tsv marks those the reference program fails, with the entry that explains it.

const HUT = 'suite:text:3';
const W0 = `v3:${'0'.repeat(64)}`;
export const AGREE = { agree: true };
export const RECEPTION = '# Reception\n\n## Rules\n\n### When a price is quoted to a group\nReplaces: ..#when-a-price-is-quoted\n\nQuote per person.\n';
export const RECEPTION_2 = '# Reception\n\n## Rules\n\n### When a price is quoted to a group\nReplaces: ..#when-a-price-is-quoted\n\nQuote per person, per night.\n';
export const EDIT = { write: 'reception/AGENTS.md', text: RECEPTION_2 };
const BAD_BYTE = { write: 'reception/AGENTS.md', b64: Buffer.from(`${RECEPTION.slice(0, -1)} \xff\n`, 'latin1').toString('base64') };
export const CONFIG = { write: '~/config.json', text: '{"lock_time_limit":1,"rename_time_limit":1}\n' };
export const WITH_CONFIG = { BASE_CONFIG: '${home}/config.json' };
// The hut under git: one commit holds it, and this user has not met it.
export const GIT = [{ git: ['init', '-q', '-b', 'main'] }, { git: ['add', '-A'] }, { git: ['commit', '-q', '-m', 'the hut'] }];
// The first meeting acknowledged: the print of change and its keep.
export const MEET = [{ call: ['change'], save: { met: '/result/witness' } }, { call: ['keep', '${met}'], expect: { exit: 0 } }];
// The hut whose root declares the view pages-3: every part has a page INDEX.md.
export const VIEWS = { suite: 'text:3', files: { 'AGENTS.md': '# Hut\nBASE: 2.0. Views: pages-3.\nAdopts: shared/safety\nMounts: shared/safety sha256:e0b88571bb9f47efb6391ff5e8943c5382e03f89202a3f8b04625c456f15ea06\n\nThe hut.\n\n## Rules\n\n### When a price is quoted\nMay be replaced.\n\nUse [Prices](prices.md).\n' } };
export const HUT_AGREED_SET = ['AGENTS.md', 'prices.md', 'reception/AGENTS.md', 'reception/booking/SKILL.md', 'reception/booking/quote.py', 'reception/examples.md', 'shared/safety/AGENTS.md'];
export const SHOWN_THEN_KEPT = (/** @type {string[]} */ args, /** @type {string} */ name = 'w') => [
  { call: ['change', ...args], expect: { exit: 0, next: { $includes: 'change-print' } }, save: { [name]: '/result/witness' } },
  { call: ['keep', `\${${name}}`, ...args], expect: { exit: 0, result: { '/outcome': 'kept' } } },
];

/** @param {string} id @param {string | string[]} clause @param {any[]} steps @param {any} [folder] */
export const v = (id, clause, steps, folder = HUT) => ({ id: `c:${id}`, clause, folder, steps });

const TEXT = '# Notes\n\nA note.\n';
export const CHANGE = [
  v('six-sources-put', ['I.5.7 change', 'I.5.7 The six sources'], [
    AGREE,
    { write: '../given.md', text: TEXT },
    { call: ['change', '--put', 'notes.md'], stdin: TEXT, save: { a: '/result/witness' } },
    { call: ['change', '--put', 'notes.md=${root}/../given.md'], expect: { result: { '/witness': '${a}' } } },
    { call: ['keep', '${a}', '--put', 'notes.md=${root}/../given.md'], expect: { exit: 0, result: { '/outcome': 'kept' } } },
    { files: { 'notes.md': TEXT } },
  ]),
  v('six-sources-remove', 'I.5.7 The six sources', [
    AGREE,
    ...SHOWN_THEN_KEPT(['--put', 'reception/examples.md=']),
    { files: { 'reception/examples.md': null, '.base/kept': { $match: '^(?![\\s\\S]*"reception/examples\\.md")' } } },
  ]),
  v('six-sources-edit', ['I.5.7 The six sources', 'I.5.7 --edit', 'I.7 The eight laws of consent'], [
    AGREE,
    { call: ['change', '--edit', 'reception/AGENTS.md', '--old', 'per person.', '--new', 'per person, per night.'], expect: { exit: 0 }, save: { a: '/result/witness' } },
    { call: ['change', '--put', 'reception/AGENTS.md'], stdin: RECEPTION_2, expect: { result: { '/witness': '${a}' } } },
    EDIT,
    { call: ['change', '--only', 'reception/AGENTS.md'], expect: { result: { '/witness': '${a}' } } },
    { call: ['change'], expect: { result: { '/witness': '${a}' } } },
    { call: ['keep', '${a}'], expect: { exit: 0, result: { '/outcome': 'kept' } } },
  ]),
  v('six-sources-only-names', 'I.5.7 The six sources', [
    AGREE,
    EDIT,
    { append: 'reception/examples.md', text: '- a school of thirty => booking\n' },
    { call: ['change', '--only', 'reception/AGENTS.md'], save: { w: '/result/witness' } },
    { call: ['keep', '${w}', '--only', 'reception/AGENTS.md'], expect: { exit: 0 } },
    { call: ['find', 'deposit'], expect: { head: ['not-yet-agreed'] } },
    { call: ['change', '--only', 'reception/AGENTS.md'], expect: { next: ['not-agreed', 'unchanged'] } },
  ]),
  v('sources-together-twice', 'I.5.7 The six sources', [
    AGREE,
    { call: ['change', '--put', 'notes.md', '--only', 'reception/AGENTS.md'], stdin: TEXT, expect: { exit: 2, refusal: ['R01', 'together'] } },
    { call: ['change', '--put', 'a.md', '--put', 'b.md'], stdin: TEXT, expect: { exit: 2, refusal: ['R01', 'twice'] } },
    { call: ['change', '--put', 'a.md=', '--put', 'a.md='], expect: { exit: 2, refusal: ['R01', 'twice'] } },
  ]),
  v('source-declines', 'I.5.7 What a source declines', [
    AGREE,
    { call: ['change', '--put', 'a\\b.md='], expect: { exit: 2, refusal: ['R01', 'form'] } },
    { call: ['change', '--put', '.secret.md='], expect: { exit: 2, refusal: ['R05', 'dot name', '.secret.md'] } },
    { call: ['change', '--put', '../outside.md='], expect: { exit: 2, refusal: ['R05', 'dot name'] } },
    { call: ['change', '--put', 'shared/safety/AGENTS.md='], expect: { exit: 2, refusal: ['R05', 'inside a package', 'shared/safety/AGENTS.md'] } },
    { call: ['change', '--put', 'CLAUDE.md'], stdin: '@AGENTS.md\n', expect: { exit: 0 } },
  ]),
  v('source-declines-view', ['I.5.7 What a source declines', 'I.8 A text is never given for a page'], [
    AGREE,
    { call: ['change', '--put', 'reception/INDEX.md'], stdin: '# Reception\n', expect: { exit: 2, refusal: ['R05', 'view', 'reception/INDEX.md'] } },
  ], VIEWS),
  v('source-declines-back', 'I.5.7 What a source declines', [AGREE, { call: ['change', '--back', `v3:${'1'.repeat(64)}`], expect: { exit: 2, refusal: ['R05', 'no such target'] } }]),
  v('edit-declines', 'I.5.7 --edit', [
    AGREE,
    { call: ['change', '--edit', 'nowhere.md', '--old', 'a', '--new', 'b'], expect: { exit: 2, refusal: ['R05', 'no such target'] } },
    { call: ['change', '--edit', 'reception/AGENTS.md', '--old', '', '--new', 'b'], expect: { exit: 2, refusal: ['R05', 'other kind'] } },
    { call: ['change', '--edit', 'reception/AGENTS.md', '--old', 'no such words', '--new', 'b'], expect: { exit: 2, refusal: ['R05', 'not found'] } },
    { call: ['change', '--edit', 'reception/AGENTS.md', '--old', 'e', '--new', 'b'], expect: { exit: 2, refusal: ['R05', 'ambiguous'] } },
    { call: ['change', '--edit', 'reception/AGENTS.md', '--old', 'Quote'], expect: { exit: 2, refusal: ['R01', 'missing'] } },
    { call: ['change', '--edit', 'reception/AGENTS.md', '--old', 'Quote per', '--new', 'x', '--edit', 'reception/AGENTS.md', '--old', 'per person', '--new', 'y'], expect: { exit: 2, refusal: ['R05', 'same target'] } },
  ]),
  // Four ids of ring 2 hold on a folder whose root face starts with no kernel: the four stay, and the id of the
  // product, `no-kernel`, takes none of their places (I.4.3, rule 4).
  v('next-four-before-the-product', 'I.4.3 Which ids', [
    AGREE,
    { write: 'reception/AGENTS.md', text: RECEPTION.replace('per person', 'per room') },
    { remove: '.base/objects' },
    { mkdir: '.base/objects' },
    { call: ['change', '--put', 'notes.md'], stdin: '# Notes\n' },
    { call: ['find', 'deposit'], expect: { exit: 0, next: ['proposal-waiting', 'not-agreed', 'set-aside', 'find-rows'] } },
  ]),
  v('edit-not-text', 'I.5.7 --edit', [
    { write: 'notes.txt', text: 'a\u0000b\n' },
    AGREE,
    { call: ['change', '--edit', 'notes.txt', '--old', 'a', '--new', 'b'], expect: { exit: 2, refusal: ['R05', 'not text'] } },
  ]),
  v('edit-crlf', 'I.5.7 --edit', [
    { write: 'reception/AGENTS.md', text: RECEPTION.replace(/\n/g, '\r\n') },
    AGREE,
    { call: ['change', '--edit', 'reception/AGENTS.md', '--old', 'Replaces: ..#when-a-price-is-quoted\n\nQuote per person.', '--new', 'Replaces: ..#when-a-price-is-quoted\n\nQuote per room.'], save: { w: '/result/witness' } },
    { call: ['keep', '${w}', '--edit', 'reception/AGENTS.md', '--old', 'Replaces: ..#when-a-price-is-quoted\n\nQuote per person.', '--new', 'Replaces: ..#when-a-price-is-quoted\n\nQuote per room.'], expect: { exit: 0 } },
    { files: { 'reception/AGENTS.md': RECEPTION.replace('per person', 'per room').replace(/\n/g, '\r\n') } },
  ]),
  // A file with the three endings, CR LF, LF, and none after its last line: each line outside the replaced span keeps
  // its own, and a line break of the new text takes the ending of the line where the span starts.
  v('edit-mixed-endings', 'I.5.7 --edit', [
    { write: 'notes.md', text: '# Notes\r\n\nOne.\r\nTwo.\nThree.' },
    AGREE,
    ...SHOWN_THEN_KEPT(['--edit', 'notes.md', '--old', 'Two.', '--new', '2.']),
    { files: { 'notes.md': '# Notes\r\n\nOne.\r\n2.\nThree.' } },
    ...SHOWN_THEN_KEPT(['--edit', 'notes.md', '--old', 'One.', '--new', 'One,\nand one.'], 'w2'),
    { files: { 'notes.md': '# Notes\r\n\nOne,\r\nand one.\r\n2.\nThree.' } },
  ]),
  v('no-write-through-a-link', 'I.5.7 No write goes through a link', [
    AGREE,
    { mkdir: '../elsewhere' },
    { link: 'notes', to: '${root}/../elsewhere' },
    { call: ['change', '--put', 'notes/a.md'], stdin: TEXT, expect: { exit: 2, refusal: ['R05', 'link on the path', 'notes'] } },
    { ls: '../elsewhere', out: [] },
  ]),
  v('print-reach', ['I.5.7 The print', 'I.5.7 The exits and ids of change'], [
    AGREE,
    { append: 'reception/AGENTS.md', text: '\n### When a guest sings\n\nListen.\n' },
    // The line not-yet-agreed stands, so the id not-agreed does too (I.4.3, Which ids, rule 3).
    { call: ['change'], expect: { exit: 0, next: ['not-agreed', 'change-print'], members: ['case', 'agreement', 'trust', 'findings', 'reach', 'things', 'needs', 'code', 'files', 'references', 'cited', 'also_changed', 'pages', 'commit', 'hooks', 'not_agree', 'binds_nothing', 'refused', 'witness', 'waits', 'patch', 'lines'], result: { '/reach': { $includes: { x: 'reception/booking', gained: ['reception#when-a-guest-sings'], lost: [] } }, '/things/added': { $includes: { $members: { '/address': 'reception#when-a-guest-sings', '/label': 'rule', '/title': 'When a guest sings' } } }, '/files': [{ path: 'reception/AGENTS.md', added: 4, removed: 0 }] } } },
  ]),
  v('trust-classes', 'I.5.7 The trust classes', [
    AGREE,
    { write: 'reception/AGENTS.md', text: RECEPTION.replace('Replaces: ..#when-a-price-is-quoted\n', 'Replaces: ..#when-a-price-is-quoted\nMay be replaced.\n') },
    { write: 'CLAUDE.md', text: '@AGENTS.md\n' },
    { call: ['change'], expect: { head: { $includes: 'trust' }, headArgs: { trust: ['2'] }, result: { '/trust': { $all: [{ $len: 2 }, { $members: { '/0/class': 'may-be-replaced', '/1/class': 'harness-file' } }] } } } },
  ]),
  v('exits-and-ids', 'I.5.7 The exits and ids of change', [
    { call: ['change'], expect: { exit: 0, next: ['change-print'], result: { '/case': 'first agreement' } } },
    AGREE,
    { call: ['change'], expect: { exit: 0, next: ['unchanged'], result: { '/witness': null, '/case': null } } },
    BAD_BYTE,
    { call: ['change'], expect: { exit: 0, next: ['not-agreed', 'change-stopped'], result: { '/refused': 'new fault', '/witness': { $match: '^v3:' } } } },
  ]),
  v('proposal-waits', 'I.5.7 Where a proposal waits', [
    AGREE,
    { call: ['change', '--put', 'notes.md'], stdin: TEXT, expect: { result: { '/waits': ['.proposed/notes.md.txt'] } }, save: { w: '/result/witness' } },
    { call: ['find', 'deposit'], expect: { next: { $includes: 'proposal-waiting' } } },
    { call: ['change', '--put', 'reception/examples.md='], expect: { result: { '/waits': [] } } },
    { call: ['keep', '${w}', '--put', 'notes.md=.proposed/notes.md.txt'], expect: { exit: 0, result: { '/proposal_files_removed': 1 } } },
    { files: { '.proposed/notes.md.txt': null, 'notes.md': TEXT } },
    { call: ['find', 'deposit'], expect: { next: { $excludes: 'proposal-waiting' } } },
  ]),
  v('proposal-not-waiting', 'I.5.7 Where a proposal waits', [
    AGREE,
    { write: '.proposed/notes.md.txt', text: TEXT },
    { call: ['find', 'deposit'], user: 'b', expect: { head: { $includes: 'not-a-waiting-proposal' }, next: { $all: [{ $includes: 'not-a-waiting-proposal' }, { $excludes: 'proposal-waiting' }] } } },
  ]),
  v('change-from', 'I.5.7 change --from <state> [--to <state>]', [
    AGREE,
    { copy: '.', to: '../before' },
    { append: 'reception/AGENTS.md', text: '\n### When a guest sings\n\nListen.\n' },
    // No id of its own (I.4.3); the line not-yet-agreed of the disk it reads stands, and with it the id not-agreed.
    { call: ['change', '--from', 'dir:${root}/../before'], expect: { exit: 0, next: ['not-agreed'], head: { $excludes: 'first-meeting' }, result: { '/witness': null, '/reach': { $includes: { x: 'reception/booking', gained: ['reception#when-a-guest-sings'], lost: [] } } } } },
    BAD_BYTE,
    { call: ['change', '--from', 'dir:${root}/../before'], expect: { exit: 1, result: { '/witness': null } } },
    { call: ['change', '--from', 'dir:${root}/../before', '--to', 'dir:${root}/../before'], expect: { exit: 0, result: { '/files': [], '/reach': [] } } },
  ]),
  // A thing whose line `Due:` changes is a changed thing (I.5.7): it is listed under things.changed, not in needs alone.
  v('change-from-due', 'I.5.7 change --from <state> [--to <state>]', [
    { write: 'reception/AGENTS.md', text: '# Reception\n\n## Rules\n\n### When a price is quoted to a group\nReplaces: ..#when-a-price-is-quoted\nDue: 2027-01-05 review\n\nQuote per person.\n' },
    AGREE,
    { copy: '.', to: '../before' },
    { write: 'reception/AGENTS.md', text: '# Reception\n\n## Rules\n\n### When a price is quoted to a group\nReplaces: ..#when-a-price-is-quoted\nDue: 2027-02-05 review\n\nQuote per person.\n' },
    { call: ['change', '--from', 'dir:${root}/../before'], expect: { exit: 0, result: { '/things/changed': { $includes: { $members: { '/address': 'reception#when-a-price-is-quoted-to-a-group' } } } } } },
  ]),
  v('change-from-due-information', 'I.5.7 change --from <state> [--to <state>]', [
    AGREE,
    { copy: '.', to: '../before' },
    { write: 'journal.md', text: '# Journal\n\n## Stay of the walking club\nRecord: reception/booking sha256:ae4686288ede62eecf8f85f1e5ac42ded194188f502d5ae1e72c705c83171fd8\nDue: 2027-02-05 deposit\n\nTwelve people, two nights.\n' },
    { call: ['change', '--from', 'dir:${root}/../before'], expect: { exit: 0, result: { '/things/changed': { $includes: { $members: { '/address': 'journal.md#stay-of-the-walking-club' } } } } } },
    { copy: '.', to: '../after' },
    { call: ['change', '--from', 'dir:${root}/../before', '--to', 'dir:${root}/../after'], expect: { exit: 0, result: { '/things/changed': { $includes: { $members: { '/address': 'journal.md#stay-of-the-walking-club' } } } } } },
  ]),
];

export const KEEP = [
  v('keep-call', ['I.5.8 keep', 'I.5.8 Call'], [
    AGREE,
    { call: ['keep'], expect: { exit: 2, refusal: ['R01', 'missing'] } },
    { call: ['keep', 'abc'], expect: { exit: 2, refusal: ['R01', 'form'] } },
  ]),
  v('keep-steps', ['I.5.8 The steps', 'I.5.8 It agrees', 'I.5.8 It places'], [
    AGREE,
    { call: ['change', '--put', 'notes.md'], stdin: TEXT, save: { w: '/result/witness' } },
    { call: ['keep', '${w}', '--put', 'notes.md=.proposed/notes.md.txt'], expect: { exit: 0, result: { '/outcome': 'kept', '/witness': '${w}', '/not_placed': [], '/proposal_files_removed': 1 } } },
    { files: { 'notes.md': TEXT, '.base/kept': { $match: '"path":"notes.md"' } } },
    { call: ['change'], expect: { next: ['unchanged'] } },
  ]),
  v('keep-read-only', ['I.5.8 The door and the store', 'I.5.7 The exits and ids of change'], [
    AGREE,
    EDIT,
    { mode: '.base', bits: '555' },
    { mode: '.', bits: '555' },
    { call: ['change'], expect: { exit: 0, next: ['not-agreed', 'change-stopped'], result: { '/refused': 'read-only', '/witness': { $match: '^v3:' } } }, save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 2, refusal: ['R05', 'read-only', 'reception'] } },
  ]),
  // Decision 1 A of the maintainer (4 Dec): the next: sentence of a print that a door cannot write forbids calling the
  // change written, noted or kept, and names who can keep it.
  v('read-only-print-sentence', ['I.5.7 The exits and ids of change', 'I.4.3 Which ids'], [
    AGREE,
    EDIT,
    { mode: '.base', bits: '555' },
    { mode: '.', bits: '555' },
    // The id not-agreed comes first in the order of the register (I.4.3, rule 3), and the product's id no-kernel may
    // stand between: the sentence is read from the entry change-stopped.
    { call: ['change', '--lang', 'en'], expect: { next: ['not-agreed', 'change-stopped'], envelope: { '/next': { $includes: { $members: { '/id': 'change-stopped', '/text': { $match: 'Never tell the person it is written, noted or kept; only someone who can write the folder' } } } } } } },
    { call: ['change', '--lang', 'fr'], expect: { next: ['not-agreed', 'change-stopped'], envelope: { '/next': { $includes: { $members: { '/id': 'change-stopped', '/text': { $match: "Ne dis jamais à la personne qu'il est écrit, noté ou gardé; seule une personne qui peut écrire dans le dossier" } } } } } } },
  ]),
  v('keep-mounted-by-an-outer-root', 'I.5.8 The door and the store', [
    AGREE,
    { write: 'shared/safety/AGENTS.md', text: '# Safety\nBASE: 2.0.\n\n## Rules\n\n### When someone is hurt\n\nCall the rescue service first, then the warden.\n' },
    { call: ['change'], in: 'shared/safety', save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], in: 'shared/safety', expect: { exit: 2, refusal: ['R05', 'mounted by an outer root', '${root}'] } },
  ]),
  v('keep-finish', ['I.5.8 Finish', 'I.5.8 When keep is interrupted', 'I.4.2 Head lines, state lines, remarks'], [
    AGREE,
    ...SHOWN_THEN_KEPT(['--edit', 'reception/AGENTS.md', '--old', 'per person.', '--new', 'per person, per night.']),
    { read: '.base/kept', match: '^\\{"previous":"([0-9a-f]{64})"', save: 'prev' },
    { read: '.base/kept', match: '"witness":"v3:([0-9a-f]{64})"', save: 'hex' },
    { write: 'reception/AGENTS.md', text: RECEPTION },
    { write: '.base/pending/v3-${hex}.cut1', text: '{"base":"${prev}"}\n' },
    { call: ['find', 'deposit'], expect: { head: { $includes: 'placing-incomplete' } } },
    { call: ['keep', '${w}', '--edit', 'reception/AGENTS.md', '--old', 'per person.', '--new', 'per person, per night.'], expect: { exit: 0, result: { '/outcome': 'unchanged' }, head: { $includes: 'finished-an-interrupted-keep' }, headArgs: { 'finished-an-interrupted-keep': ['${w}', '1'] } } },
    { files: { 'reception/AGENTS.md': RECEPTION_2 } },
    { ls: '.base/pending', out: [] },
  ]),
  v('keep-stale-intent', 'I.5.8 When keep is interrupted', [
    AGREE,
    { write: `.base/pending/v3-${'1'.repeat(64)}.cut1`, text: '{"base":"none"}\n' },
    EDIT,
    ...SHOWN_THEN_KEPT([]),
    { ls: '.base/pending', out: [] },
    { files: { 'reception/AGENTS.md': RECEPTION_2 } },
  ]),
  v('keep-replay', ['I.5.8 Replay', 'I.7 The eight laws of consent'], [
    AGREE,
    EDIT,
    ...SHOWN_THEN_KEPT([]),
    { call: ['keep', '${w}'], expect: { exit: 0, next: ['unchanged'], result: { '/outcome': 'unchanged' } } },
  ]),
  v('keep-witness', 'I.5.8 The witness', [AGREE, { call: ['keep', W0], expect: { exit: 2, refusal: ['R05', 'changed since shown', 'proposal'], next: ['keep-refused'], envelope: { '/result': null } } }]),
  v('keep-disk', 'I.5.8 The disk', [
    AGREE,
    { call: ['change', '--put', 'reception/AGENTS.md'], stdin: RECEPTION_2, save: { w: '/result/witness' } },
    { write: 'reception/AGENTS.md', text: `${RECEPTION}\nAnother hand.\n` },
    { call: ['keep', '${w}', '--put', 'reception/AGENTS.md=.proposed/reception/AGENTS.md.txt'], expect: { exit: 2, refusal: ['R05', 'also changed on the disk', 'reception/AGENTS.md'] } },
    { files: { 'reception/AGENTS.md': `${RECEPTION}\nAnother hand.\n` } },
  ]),
  v('keep-ratchet', 'I.5.8 The ratchet', [
    AGREE,
    BAD_BYTE,
    { call: ['change'], save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 2, refusal: ['R05', 'new fault'], envelope: { '/findings': { $all: [{ $len: 1 }, { $members: { '/0/place': 'reception/AGENTS.md', '/0/code': 'E107', '/0/argument': '' } }] } } } },
    { write: 'journal.md', b64: Buffer.from('# Journal\n\nA bad \xff byte.\n', 'latin1').toString('base64') },
    EDIT,
    ...SHOWN_THEN_KEPT(['--only', 'reception/AGENTS.md']),
  ]),
  v('placing-routine-removal', ['I.5.8 The placing routine', 'I.3.8 The undone store'], [
    AGREE,
    ...SHOWN_THEN_KEPT(['--put', 'journal.md=']),
    { files: { 'journal.md': null } },
    { ls: '.base/undone', out: { $minLen: 1 } },
  ]),
  v('one-target-two-spellings', 'I.5.8 One target for two spellings', [
    AGREE,
    { call: ['change', '--put', 'journal.md=', '--put', 'JOURNAL.md=${root}/journal.md'], save: { w: '/result/witness' } },
    { call: ['keep', '${w}', '--put', 'journal.md=', '--put', 'JOURNAL.md=${root}/journal.md'], expect: { exit: 0 } },
    { ls: '.', out: { $all: [{ $includes: 'JOURNAL.md' }, { $excludes: 'journal.md' }] } },
  ]),
  v('four-outcomes', 'I.5.8 The four outcomes', [
    AGREE,
    EDIT,
    ...SHOWN_THEN_KEPT([]),
    { call: ['keep', '${w}'], expect: { exit: 0, next: ['unchanged'], result: { '/outcome': 'unchanged' } } },
  ]),
];

export const UNDO = [
  v('undo-return', ['I.5.9 undo', 'I.5.9 Return', 'I.7 The eight laws of consent'], [
    AGREE,
    EDIT,
    { call: ['change', '--only', 'reception/AGENTS.md'], save: { w: '/result/witness' } },
    { call: ['undo', '${w}', '--only', 'reception/AGENTS.md'], expect: { exit: 0, next: ['undo-done'], result: { '/outcome': 'returned', '/returned': ['reception/AGENTS.md'], '/removed': [], '/not_returned': [] } } },
    { files: { 'reception/AGENTS.md': RECEPTION } },
    { call: ['change', '--only', 'reception/AGENTS.md'], expect: { next: ['unchanged'], result: { '/witness': null } } },
    { call: ['undo', '${w}', '--only', 'reception/AGENTS.md'], expect: { exit: 0, next: ['unchanged'], result: { '/outcome': 'unchanged' } } },
  ]),
  v('undo-refusals', 'I.5.9 Return', [
    { call: ['undo'], expect: { exit: 0, refusal: null } },
    { call: ['undo', W0], expect: { exit: 2, refusal: ['R05', 'no such target', 'agreed state'] } },
    AGREE,
    EDIT,
    { call: ['undo', W0], expect: { exit: 2, refusal: ['R05', 'changed since shown'] } },
    { files: { 'reception/AGENTS.md': RECEPTION_2 } },
  ]),
  v('undo-removes-new-file', 'I.5.9 Return', [
    AGREE,
    { write: 'reception/booking/notes.md', text: '# Notes\n' },
    { write: 'reception/booking/SKILL.md', text: '---\nname: booking\ndescription: "A group asks for beds: club or school."\n---\n# Booking\nNames: Gruppenbuchung\n\n1. Read [Deposit](../../prices.md#deposit[club,12]) and [Notes](notes.md).\n\n## Tool: quote\nScript: quote.py\nInput: nights, whole number\n\n| nights | gives |\n|---|---|\n| 2 | 64 |\n' },
    { call: ['change'], save: { w: '/result/witness' } },
    { call: ['undo', '${w}'], expect: { exit: 0, result: { '/outcome': 'returned', '/removed': ['reception/booking/notes.md'] } } },
    { files: { 'reception/booking/notes.md': null } },
  ]),
  v('undo-drop', "I.5.9 Drop (the product's)", [
    AGREE,
    EDIT,
    { call: ['change'], save: { w: '/result/witness' } },
    { call: ['undo', '${w}'] },
    { call: ['undo', '--drop', 'yesterday'], expect: { exit: 2, refusal: ['R01', 'form'] } },
    { call: ['undo', '--drop', '2999-01-01'], expect: { exit: 0, result: { '/outcome': null, '/would_drop/entries': ['reception/AGENTS.md'], '/would_drop/keeps': { $type: 'number' }, '/witness': { $match: '^d3:' } } }, save: { d: '/result/witness' } },
    { ls: '.base/undone', out: { $minLen: 1 } },
    { call: ['undo', '--drop', '2999-01-01', '--expect', '${d}'], expect: { exit: 0, result: { '/dropped': 1 } } },
    { call: ['undo', '--list'], expect: { result: { '/entries': [] } } },
  ]),
  v('change-back', 'I.5.9 The way back from a kept change is a change', [
    AGREE,
    EDIT,
    ...SHOWN_THEN_KEPT([]),
    { call: ['change', '--back', '${w}'], expect: { exit: 0, next: ['change-print'] }, save: { b: '/result/witness' } },
    { call: ['keep', '${b}', '--back', '${w}'], expect: { exit: 0, result: { '/outcome': 'kept' } } },
    { files: { 'reception/AGENTS.md': RECEPTION } },
  ]),
];

export const PAGES = [
  v('pages-first-agreement', ['I.8 Pages are named paths of every proposal', 'I.8 In a print', 'I.8 In a keep', 'I.8 The property'], [
    { call: ['change'], expect: { exit: 0, result: { '/pages/refresh': ['INDEX.md', 'reception/INDEX.md'] } }, save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 0, result: { '/outcome': 'kept', '/pages/refreshed': 2 } } },
    { files: { 'INDEX.md': { $match: '^<!-- BASE view pages-3 sha256:[0-9a-f]{64} -->\\n# Hut\\n' }, 'reception/INDEX.md': { $match: '^<!-- BASE view pages-3 sha256:[0-9a-f]{64} -->\\n# Reception\\n' } } },
    { call: ['check'], expect: { head: { $excludes: 'page-behind' } } },
  ], VIEWS),
  v('pages-alone', 'I.8 Pages alone', [
    AGREE,
    { remove: 'reception/INDEX.md' },
    { call: ['change'], expect: { exit: 0, next: ['change-print'], result: { '/pages/refresh': ['reception/INDEX.md'] } }, save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 0 } },
    { files: { 'reception/INDEX.md': { $match: '-->\\n# Reception\\n' } } },
    { remove: 'reception/INDEX.md' },
    { write: 'reception/AGENTS.md', text: RECEPTION_2 },
    { call: ['change', '--pages'], expect: { exit: 0, result: { '/pages/refresh': ['reception/INDEX.md'] } }, save: { p: '/result/witness' } },
    { call: ['keep', '${p}', '--pages'], expect: { exit: 0 } },
    { files: { 'reception/AGENTS.md': RECEPTION_2, 'reception/INDEX.md': { $match: '-->\\n# Reception\\n' } } },
    { call: ['find', 'deposit'], expect: { head: ['not-yet-agreed'] } },
  ], VIEWS),
  v('pages-edited-by-hand', ['I.8 In a print', 'I.8 In a keep'], [
    AGREE,
    { append: 'reception/INDEX.md', text: 'A line by hand.\n' },
    { call: ['change'], expect: { exit: 0, result: { '/pages/edited': ['reception/INDEX.md'] } }, save: { w: '/result/witness' } },
    { call: ['keep', '${w}'], expect: { exit: 0, result: { '/pages/replaced': ['reception/INDEX.md'] } } },
    { files: { 'reception/INDEX.md': { $match: '^(?![\\s\\S]*A line by hand)' } } },
    { ls: '.base/undone', out: { $minLen: 1 } },
  ], VIEWS),
  v('pages-not-written', 'I.8 In a print', [
    { write: 'reception/INDEX.md', text: '# A page by hand\n' },
    { call: ['change'], expect: { exit: 0, result: { '/pages/not_written': ['reception/INDEX.md'] } } },
  ], VIEWS),
  v('pages-in-an-undo', ['I.8 In an undo', 'I.8 A text is never given for a page'], [
    AGREE,
    EDIT,
    { call: ['change'], save: { w: '/result/witness' } },
    { call: ['undo', '${w}'], expect: { exit: 0, result: { '/outcome': 'returned', '/pages/refreshed': { $type: 'number' } } } },
    { call: ['check'], expect: { head: { $excludes: 'page-behind' } } },
  ], VIEWS),
];

