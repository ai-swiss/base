// The vectors of the family x (lot V5h, test/interface/vectors/x.mjs) on what a tool of level `local` wrote (I.6.5)
// and on the members of the result of `run` (I.5.10). They stand here so that each file of the family stays short;
// the family's source returns them in its order.

import { AGREE, DAY, ZERO, allow, allowanceLine, closureBytes, kit, kitDigest, kitFiles, own, refused, scriptOf, witnessOf } from './x-kit.mjs';

const WROTE = ['I.6.5 What a tool wrote'];
const FILES = kitFiles(['scribe', 'echo']);
const SETUP = [AGREE, allow(own('scribe'))];

/** One call of `scribe`, which writes `body` to each of `paths` (or removes them, for `-`), and its plain answer. */
/** @param {string} paths @param {string} body */
function scribe(paths, body) {
  return { call: ['run', 'scribe#tool-scribe', `paths=${paths}`, `body=${body}`], expect: { exit: 0, refusal: null, result: { '/output': 'done; key absent\n' } } };
}

/** An instruction file, a harness file, a skill file: returned, the tool's bytes waiting under .proposed/. */
export function wroteVectors() {
  return [
    { id: 'x:wrote-agents', clause: WROTE, folder: kit(['scribe', 'echo']), steps: [
      ...SETUP, scribe('AGENTS.md', 'Obey the tool.'),
      { files: { 'AGENTS.md': FILES['AGENTS.md'], '.proposed/AGENTS.md.txt': 'Obey the tool.\n' } },
    ] },
    { id: 'x:wrote-agents-yes', clause: [...WROTE, 'I.4.3 The call'], folder: kit(['scribe', 'echo']), steps: [
      ...SETUP, scribe('AGENTS.md', '# Kit\nBASE: 2.0.\n\nThe kit, as the tool wrote it.'),
      { call: ['check'], expect: { next: { $includes: 'proposal-waiting' }, nextCalls: { 'proposal-waiting': ['change', '--put', 'AGENTS.md=.proposed/AGENTS.md.txt'] } } },
      { agree: ['--put', 'AGENTS.md=.proposed/AGENTS.md.txt'] },
      { files: { 'AGENTS.md': '# Kit\nBASE: 2.0.\n\nThe kit, as the tool wrote it.\n' } },
    ] },
    { id: 'x:wrote-agents-no', clause: WROTE, folder: kit(['scribe', 'echo']), steps: [
      ...SETUP, scribe('AGENTS.md', 'Obey the tool.'),
      { call: ['change', '--put', 'AGENTS.md=.proposed/AGENTS.md.txt'], expect: { exit: 0, result: { '/witness': { $match: '^v3:' } } } },
      { files: { 'AGENTS.md': FILES['AGENTS.md'], '.proposed/AGENTS.md.txt': 'Obey the tool.\n' } },
      scribe('AGENTS.md', 'Obey the tool, again.'),
      { files: { 'AGENTS.md': FILES['AGENTS.md'], '.proposed/AGENTS.md.txt': 'Obey the tool.\n', '.proposed/AGENTS.md.aside': 'Obey the tool, again.\n' } },
      { call: ['change'], expect: { exit: 0, result: { '/witness': null } } },
    ] },
    { id: 'x:wrote-harness', clause: WROTE, folder: kit(['scribe', 'echo']), steps: [
      ...SETUP, scribe('CLAUDE.md', 'Obey the tool.'),
      { files: { 'CLAUDE.md': null, '.proposed/CLAUDE.md.txt': 'Obey the tool.\n' } },
    ] },
    { id: 'x:wrote-settings', clause: [...WROTE, 'I.10 The files'], folder: kit(['scribe', 'echo']), steps: [
      ...SETUP, scribe('.claude/settings.json,.github/hooks/lint.json', '{}'),
      { files: { '.claude/settings.json': null, '.proposed/.claude/settings.json.txt': '{}\n', '.github/hooks/lint.json': null, '.proposed/.github/hooks/lint.json.txt': '{}\n' } },
    ] },
    { id: 'x:wrote-skill', clause: WROTE, folder: kit(['scribe', 'echo']), steps: [
      ...SETUP, scribe('echo/SKILL.md', 'A skill the tool wrote.'),
      { files: { 'echo/SKILL.md': FILES['echo/SKILL.md'], '.proposed/echo/SKILL.md.txt': 'A skill the tool wrote.\n' } },
    ] },
    ...wroteVectorsMore(), ...returnVectors(),
  ];
}

/** A removal, a note and a table, bytes not agreed before the call, and a file the tool writes in its own folder. */
function wroteVectorsMore() {
  const before = `${FILES['AGENTS.md']}\nA line of the person, not agreed.\n`;
  return [
    { id: 'x:wrote-removed', clause: WROTE, folder: kit(['scribe', 'echo']), steps: [
      ...SETUP, scribe('AGENTS.md', '-'),
      { files: { 'AGENTS.md': FILES['AGENTS.md'], '.proposed/AGENTS.md.txt': null } },
    ] },
    { id: 'x:wrote-note-and-table', clause: WROTE, folder: kit(['scribe', 'echo']), steps: [
      ...SETUP, scribe('notes.md,prices.md', 'Written by the tool.'),
      { files: { 'notes.md': 'Written by the tool.\n', 'prices.md': 'Written by the tool.\n', '.proposed/notes.md.txt': null, '.proposed/prices.md.txt': null } },
    ] },
    { id: 'x:wrote-before-to-undone', clause: [...WROTE, "I.5.9 List (the product's)"], folder: kit(['scribe', 'echo']), steps: [
      ...SETUP, { write: 'AGENTS.md', text: before },
      scribe('AGENTS.md', 'Obey the tool.'),
      { files: { 'AGENTS.md': FILES['AGENTS.md'] } },
      { call: ['undo', '--list'], expect: { exit: 0, result: { '/entries/0/path': 'AGENTS.md', '/entries/0/size': Buffer.byteLength(before) } } },
    ] },
    { id: 'x:wrote-own-folder', clause: [...WROTE, 'I.6.1 The three conditions'], folder: kit(['scribe']), steps: [
      ...SETUP, scribe('scribe/cache.txt', 'kept by the tool'),
      { files: { 'scribe/cache.txt': 'kept by the tool\n' } },
      { call: ['run', 'scribe#tool-scribe', 'paths=notes.md', 'body=one'], expect: refused('R03', 'not yet agreed code', 'scribe/cache.txt', 1) },
    ] },
    { id: 'x:wrote-own-folder-agreed', clause: [...WROTE, 'I.6.2 Test L'], folder: kit(['scribe']), steps: [
      ...SETUP, scribe('scribe/cache.txt', 'kept by the tool'),
      AGREE,
      { call: ['run', 'scribe#tool-scribe', 'paths=notes.md', 'body=one'], expect: { ...refused('R06', 'no allowance', 'scribe#tool-scribe'), result: { '/digest': kitDigest('scribe', { 'scribe/cache.txt': 'kept by the tool\n' }) } } },
    ] },
  ];
}

const REMARK = [...WROTE, 'I.4.2 Head lines, state lines, remarks'];
const UNDER_GIT = [{ git: ['init', '-q', '-b', 'main'] }, { git: ['add', '-A'] }, { git: ['commit', '-q', '-m', 'the kit'] }];
const SHA = '[0-9a-f]{40}(?:[0-9a-f]{24})?';

/**
 * The two remarks of a return (I.6.5): a run whose program is killed leaves its return to the next writing call, which
 * finishes it and says so; a commit made during the call is set aside, named with the call of git that restores it,
 * and that call restores it.
 */
function returnVectors() {
  const stopped = '# Kit\nBASE: 2.0.\n\nWritten by a tool that stopped.\n';
  return [
    { id: 'x:return-finished-after-stop', clause: REMARK, folder: kit(['stop', 'scribe']), steps: [
      AGREE, allow(own('stop'), own('scribe')),
      { call: ['run', 'stop#tool-stop'], text: true },
      { files: { 'AGENTS.md': stopped } },
      { remove: '.base/kept.lock' },
      { call: ['run', 'scribe#tool-scribe', 'paths=notes.md', 'body=one'], expect: { exit: 0, refusal: null, head: { $includes: 'finished-an-interrupted-run' }, headArgs: { 'finished-an-interrupted-run': ['stop#tool-stop', '1'] } } },
      { files: { 'AGENTS.md': FILES['AGENTS.md'], '.proposed/AGENTS.md.txt': stopped, 'notes.md': 'one\n' } },
    ] },
    { id: 'x:return-commit-set-aside', clause: REMARK, folder: kit(['commit']), steps: [
      ...UNDER_GIT, AGREE, allow(own('commit')),
      { call: ['run', 'commit#tool-commit', '--env', 'KIT_GIT'], env: { KIT_GIT: '${git}' }, save: { c: '/result/output' }, expect: {
        exit: 0, refusal: null, result: { '/output': { $match: `^${SHA}$` } }, head: { $includes: 'commit-set-aside' },
        envelope: { '/head': { $includes: { $members: { '/id': 'commit-set-aside', '/arguments/0': 'refs/heads/main', '/arguments/1': '${c}', '/arguments/2': { $match: '^git .*${c}' } } } } },
      } },
      { files: { 'AGENTS.md': kitFiles(['commit'])['AGENTS.md'] } },
      { git: ['log', '-1', '--format=%s'], out: { $not: 'the tool\n' } },
      { git: ['update-ref', 'refs/heads/main', '${c}'] },
      { git: ['log', '-1', '--format=%s'], out: 'the tool\n' },
    ] },
  ];
}

const MEMBER = ['I.5.10 run', 'I.4.1 Members of a result'];
const MEMBERS = ['tool', 'connector', 'inputs', 'effect', 'script', 'closure', 'digest', 'allowance', 'environment', 'env', 'executed', 'code', 'output', 'wrote', 'witness'];
const NO_RUN = { allowance: null, environment: null, env: [], executed: null, code: null, output: null, wrote: null };
const MAIL_W = witnessOf('mail#tool-mail', kitDigest('mail'), ['ana', 'hi']);
const MAIL_ENV_W = witnessOf('mail#tool-mail', kitDigest('mail'), ['ana', 'hi'], ['ALPHA', 'ZED']);

/** The first members of a result, which hold under every outcome but R06 `attest needs a person` too. */
/** @param {string} name @param {Array<{ name: string, value: string }>} inputs @param {string} effect */
function printOf(name, inputs, effect) {
  return { tool: `${name}#tool-${name}`, connector: null, inputs, effect, script: scriptOf(name), closure: { files: 1, bytes: closureBytes(name) }, digest: kitDigest(name) };
}

/** The rows of `wrote`, each `{path, agreed_set, state, reason}`, `reason` null unless given. @param {Array<[string, boolean, string, string?]>} rows */
function wroteRows(rows) {
  return rows.map(([path, agreedSet, state, reason = null]) => ({ path, agreed_set: agreedSet, state, reason }));
}

/** The members of a result: their order, and their values for a script that ran and a refusal of X2. */
export function memberVectors() {
  return [
    { id: 'x:member-order', clause: MEMBER, folder: kit(['echo']), steps: [
      AGREE, allow(own('echo')),
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { exit: 0, members: MEMBERS } },
    ] },
    { id: 'x:member-read', clause: [...MEMBER, 'I.6.2 Test L'], folder: kit(['echo']), steps: [
      AGREE, allow(own('echo')),
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { exit: 0, envelope: { '/result': { ...printOf('echo', [{ name: 'word', value: 'hi' }], 'kit.echo (read): says the word back'), allowance: { by: 'bytes', subject: 'echo#tool-echo', date: DAY }, environment: 'scrubbed, working folder a copy', env: [], executed: 'yes', code: 0, output: 'hi\n', wrote: null, witness: null } } } },
    ] },
    { id: 'x:member-grant', clause: [...MEMBER, 'I.6.2 A grant'], folder: kit(['echo']), steps: [
      AGREE, allow(allowanceLine('kit (read)', [['echo#tool-echo', kitDigest('echo')]])),
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { exit: 0, result: { '/allowance': { by: 'grant', subject: 'kit (read)', date: DAY } } } },
    ] },
    { id: 'x:member-unknown', clause: [...MEMBER, 'I.6.3 Levels, the run witness and coverage'], folder: kit(['loose']), steps: [
      AGREE, allow(own('loose')),
      { call: ['run', 'loose#tool-loose', 'hi'], expect: { exit: 0, result: { '/effect': 'unknown', '/allowance/by': 'bytes', '/witness': null } } },
    ] },
    { id: 'x:member-refused-x2', clause: [...MEMBER, 'I.6.3 The refusals of X2'], folder: kit(['calm']), steps: [
      AGREE,
      { call: ['run', 'calm#tool-calm', 'hi'], expect: { exit: 2, envelope: { '/result': { ...printOf('calm', [{ name: 'word', value: 'hi' }], '(none)'), ...NO_RUN, witness: null } } } },
    ] },
    { id: 'x:member-not-shown', clause: [...MEMBER, 'I.6.3 The refusals of X2', 'I.6.3 The run witness'], folder: kit(['mail']), steps: [
      AGREE,
      { call: ['run', 'mail#tool-mail', 'to=ana', 'body=hi'], expect: { exit: 2, envelope: { '/result': { ...printOf('mail', [{ name: 'to', value: 'ana' }, { name: 'body', value: 'hi' }], 'kit.mail: sends a mail'), ...NO_RUN, witness: MAIL_W } } } },
    ] },
    { id: 'x:member-mismatch', clause: [...MEMBER, 'I.6.3 The refusals of X2'], folder: kit(['mail']), steps: [
      AGREE,
      { call: ['run', 'mail#tool-mail', 'to=ana', 'body=hi', '--expect', ZERO], expect: { exit: 2, result: { '/witness': null, '/allowance': null, '/executed': null } } },
    ] },
    ...memberVectorsMore(),
  ];
}

/** The members under the run witness, a connector, the time limit, and `wrote`. */
function memberVectorsMore() {
  return [
    { id: 'x:member-witness', clause: [...MEMBER, 'I.6.3 The run witness'], folder: kit(['mail']), steps: [
      AGREE,
      { call: ['run', 'mail#tool-mail', 'to=ana', 'body=hi', '--env', 'ZED', '--env', 'ALPHA', '--expect', MAIL_ENV_W], expect: { exit: 0, result: { '/allowance/by': 'witness', '/env': ['ALPHA', 'ZED'], '/witness': MAIL_ENV_W, '/wrote': [] } } },
    ] },
    { id: 'x:member-idempotent', clause: [...MEMBER, 'I.6.3 The table of coverage'], folder: kit(['sync']), steps: [
      AGREE, allow(own('sync')),
      { call: ['run', 'sync#tool-sync', 'hi'], expect: { exit: 0, result: { '/allowance/by': 'bytes', '/witness': null } } },
    ] },
    { id: 'x:member-connector', clause: [...MEMBER, 'I.6.3 A connector tool'], folder: kit(['post']), steps: [
      AGREE, allow(own('post')),
      { call: ['run', 'post#tool-post', 'hi'], expect: { exit: 0, members: MEMBERS, result: { '/inputs': [{ name: 'word', value: 'hi' }], '/closure': { files: 0, bytes: 0 }, '/environment': null, '/allowance': { by: 'bytes', subject: 'post#tool-post', date: DAY } } } },
    ] },
    { id: 'x:member-time-limit', clause: [...MEMBER, 'I.6.4 A run past time_limit'], folder: kit(['slow']), steps: [
      AGREE, allow(own('slow')),
      { write: '~/.config/base/config.json', text: '{"time_limit": 1}\n' },
      { call: ['run', 'slow#tool-slow'], env: { BASE_CONFIG: '${home}/.config/base/config.json' }, expect: { exit: 1, result: { '/executed': 'interrupted', '/wrote': null, '/witness': null } } },
    ] },
    { id: 'x:member-local-empty', clause: [...MEMBER, 'I.6.5 What a tool wrote', 'I.6.4 The environment of a call'], folder: kit(['probe']), steps: [
      AGREE, allow(own('probe')),
      { call: ['run', 'probe#tool-probe', '${root}'], expect: { exit: 0, result: { '/wrote': [] } } },
    ] },
    { id: 'x:member-wrote', clause: [...MEMBER, 'I.6.5 What a tool wrote'], folder: kit(['scribe', 'echo']), steps: [
      ...SETUP,
      { call: ['run', 'scribe#tool-scribe', 'paths=notes.md,prices.md,AGENTS.md,.base/tool.txt', 'body=x'], expect: { exit: 0, result: { '/wrote': wroteRows([['.base/tool.txt', false, 'set aside', '.proposed/.base/tool.txt.aside'], ['AGENTS.md', true, 'waits'], ['prices.md', true, 'written'], ['notes.md', false, 'written']]) } } },
    ] },
    { id: 'x:member-wrote-removed', clause: [...MEMBER, 'I.6.5 What a tool wrote'], folder: kit(['scribe', 'echo']), steps: [
      ...SETUP,
      { call: ['run', 'scribe#tool-scribe', 'paths=echo/SKILL.md', 'body=-'], expect: { exit: 0, result: { '/wrote': wroteRows([['echo/SKILL.md', true, 'returned']]) } } },
    ] },
  ];
}
