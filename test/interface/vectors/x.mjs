// The family x of the interface suite (lot V5h): `run` and the run clause (I.5.10, I.6). Each vector holds a folder
// with tools of one level each (the kit of test/interface/x-kit.mjs, and the hut, `suite:text:3`), the allowance lines
// a person's yes would have written, and the calls whose answers Part 1 states.
//
// d(t) and the run witness are computed from the bytes of the folder (x-kit.mjs), so that a vector states each digest
// and each witness as a value, never as what the program said before. The member checks of a result stand in vectors
// of their own (`x:member-*`, in test/interface/x-more.mjs), so that a vector of content passes where the content is
// right.
//
// Scripts are `.mjs` (node is always there). The hut's tool is a Python script: the one vector that runs it,
// `x:hut-runs`, needs `python3` on the PATH of the suite.

import { AGREE, ALLOWANCES, DAY, HUT_TOOL, ZERO, allow, allowanceLine, hutDigest, kit, kitDigest, own, packageKit, refused, skillFile, witnessOf } from '../x-kit.mjs';
import { memberVectors, wroteVectors } from '../x-more.mjs';

export const family = 'x';
export const gzip = false;

/** @param {string} root */
export function vectors(root) {
  return [
    ...hutVectors(root), ...orderVectors(), ...orderVectorsMore(), ...conditionVectors(), ...coverageVectors(), ...coverageVectorsMore(),
    ...grantVectors(), ...testLVectors(), ...witnessVectors(), ...environmentVectors(), ...wroteVectors(), ...memberVectors(),
  ];
}

/** The hut: Example I-4, and its tool of level `unknown` under test L. @param {string} root */
function hutVectors(root) {
  const d = hutDigest(root);
  const yes = allowanceLine(HUT_TOOL, [[HUT_TOOL, d]]);
  return [
    { id: 'x:hut-not-agreed', clause: ['I.5.10 run', 'I.6.1 The three conditions'], folder: 'suite:text:3', steps: [
      { call: ['run', HUT_TOOL, '2'], expect: { ...refused('R03', 'not yet agreed code', 'reception/booking/SKILL.md', 1), envelope: { '/operation': 'run', '/arguments': { address: HUT_TOOL, values: ['2'], expect: null, env: [], allowances: null }, '/result': null, '/head': [] }, next: ['run-refused'], nextCalls: { 'run-refused': null } } },
    ] },
    { id: 'x:hut-no-allowance', clause: ['I.6.3 The refusals of X2', 'I.6.3 The table of coverage'], folder: 'suite:text:3', steps: [
      AGREE,
      { call: ['run', HUT_TOOL, '2'], expect: { ...refused('R06', 'no allowance', HUT_TOOL), next: ['run-refused'], nextCalls: { 'run-refused': null }, result: { '/tool': HUT_TOOL, '/digest': d, '/script': 'reception/booking/quote.py' } } },
    ] },
    { id: 'x:hut-runs', clause: ['I.6.3 The table of coverage', 'I.6.2 Test L', 'I.2 Allowance line'], folder: 'suite:text:3', steps: [
      AGREE, allow(yes),
      { call: ['run', HUT_TOOL, '2'], expect: { exit: 0, refusal: null, next: ['run-result'], result: { '/tool': HUT_TOOL, '/executed': 'yes', '/code': 0, '/output': '64\n', '/digest': d } } },
    ] },
    { id: 'x:hut-unknown-needs-address', clause: ['I.6.3 The table of coverage', 'I.6.2 Test L'], folder: 'suite:text:3', steps: [
      AGREE, allow(allowanceLine('reception (read)', [[HUT_TOOL, d]])),
      { call: ['run', HUT_TOOL, '2'], expect: refused('R06', 'no allowance', HUT_TOOL) },
    ] },
  ];
}

/** The tests of I.5.10 in their order, each with its code, cause and argument. */
function orderVectors() {
  const call = ['I.5.10 Call'];
  return [
    { id: 'x:names-nothing', clause: call, folder: kit(['echo']), steps: [
      AGREE,
      { call: ['run', 'nowhere#tool-none', 'hi'], expect: { ...refused('R02', 'names nothing', 'nowhere#tool-none'), next: ['run-refused'], nextCalls: { 'run-refused': null }, envelope: { '/result': null } } },
    ] },
    { id: 'x:address-before-expect', clause: call, folder: kit(['echo']), steps: [
      AGREE,
      { call: ['run', 'nowhere#tool-none', 'hi', '--expect', 'r3:not-a-witness'], expect: refused('R02', 'names nothing') },
    ] },
    { id: 'x:no-tool', clause: call, folder: kit(['echo']), steps: [
      AGREE,
      { call: ['run', 'echo', 'hi'], expect: refused('R02', 'kind', 'echo') },
    ] },
    { id: 'x:value-alone-of-two', clause: call, folder: kit(['mail']), steps: [
      AGREE,
      { call: ['run', 'mail#tool-mail', 'ana'], expect: { ...refused('R01', 'form', 'ana'), next: ['run-refused'] } },
    ] },
    { id: 'x:two-values-one-input', clause: call, folder: kit(['echo']), steps: [
      AGREE,
      { call: ['run', 'echo#tool-echo', 'word=a', 'word=b'], expect: refused('R01', 'form') },
    ] },
    { id: 'x:value-missing', clause: call, folder: kit(['mail']), steps: [
      AGREE,
      { call: ['run', 'mail#tool-mail', 'to=ana'], expect: { ...refused('R01', 'missing', 'body'), next: ['run-refused'] } },
    ] },
    { id: 'x:value-named-or-alone', clause: call, folder: kit(['echo']), steps: [
      AGREE, allow(own('echo')),
      { call: ['run', 'echo#tool-echo', 'word=a=b'], expect: { exit: 0, result: { '/output': 'a=b\n' } } },
      { call: ['run', 'echo#tool-echo', 'other=c'], expect: { exit: 0, result: { '/output': 'other=c\n' } } },
    ] },
  ];
}

/** The tests of I.5.10 in their order, continued: the expect token, --env, the allowance file and the script. */
function orderVectorsMore() {
  const call = ['I.5.10 Call'];
  return [
    { id: 'x:expect-form', clause: call, folder: kit(['echo']), steps: [
      AGREE,
      { call: ['run', 'echo#tool-echo', 'hi', '--expect', `v3:${'0'.repeat(64)}`], expect: { ...refused('R01', 'form', `v3:${'0'.repeat(64)}`), next: ['run-refused'] } },
    ] },
    { id: 'x:env-level-none', clause: call, folder: kit(['calm']), steps: [
      AGREE, allow(own('calm')),
      { call: ['run', 'calm#tool-calm', 'hi', '--env', 'LANG'], expect: { ...refused('R01', 'together'), next: ['run-refused'] } },
    ] },
    { id: 'x:values-before-allowance-file', clause: call, folder: kit(['mail']), steps: [
      AGREE, { write: ALLOWANCES, text: '{oops\n' },
      { call: ['run', 'mail#tool-mail', 'to=ana'], expect: refused('R01', 'missing') },
    ] },
    { id: 'x:allowance-file-before-x1', clause: [...call, 'I.6.2 The allowance file'], folder: kit(['echo']), steps: [
      { write: ALLOWANCES, text: '{oops\n' },
      { call: ['run', 'echo#tool-echo', 'hi'], expect: refused('R07', 'not JSON') },
    ] },
    { id: 'x:no-interpreter', clause: [...call, 'I.6.4 The environment of a call'], folder: kit(['zz']), steps: [
      AGREE, allow(own('zz')),
      { call: ['run', 'zz#tool-zz'], expect: { ...refused('R06', 'no interpreter', '.zz'), next: ['run-refused'], nextCalls: { 'run-refused': null } } },
    ] },
    { id: 'x:copy-not-safe', clause: [...call, 'I.6.4 The environment of a call'], folder: kit(['echo']), steps: [
      AGREE, allow(own('echo')),
      { mkdir: '~/Library/Caches/base' }, { mode: '~/Library/Caches/base', bits: '777' },
      { mkdir: '~/.cache/base' }, { mode: '~/.cache/base', bits: '777' },
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { exit: 3, next: ['run-refused'], envelope: { '/refusal/code': 'R04', '/refusal/cause': 'not read', '/refusal/argument': { $any: ['${home}/Library/Caches/base', '${home}/.cache/base'] } } } },
    ] },
  ];
}

/** X1, X3 and their order (I.6.1). */
function conditionVectors() {
  const p = packageKit();
  const gap = kit(['echo'], { 'echo/SKILL.md': skillFile('echo').replace('Effect: kit.echo (read)', 'Effect: kit.echo (write)') });
  return [
    { id: 'x:x1-incomplete', clause: ['I.6.1 The three conditions'], folder: gap, steps: [
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { ...refused('R03', 'incomplete', 'E222 echo/SKILL.md:10', 1), next: ['run-refused'], nextCalls: { 'run-refused': null } } },
    ] },
    { id: 'x:x1-incomplete-head', clause: ['I.6.1 The three conditions', 'I.5.10 run'], folder: gap, steps: [
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { ...refused('R03', 'incomplete', 'E222 echo/SKILL.md:10', 1), head: ['incomplete'], headArgs: { incomplete: ['E222', 'echo/SKILL.md:10'] }, envelope: { '/result': null } } },
    ] },
    { id: 'x:x1-script-moved', clause: ['I.6.1 The three conditions'], folder: kit(['echo']), steps: [
      AGREE, allow(own('echo')),
      { append: 'echo/echo.mjs', text: '// moved\n' },
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { ...refused('R03', 'not yet agreed code', 'echo/echo.mjs', 1), next: ['run-refused'] } },
    ] },
    { id: 'x:x1-first-path-by-bytes', clause: ['I.6.1 The three conditions'], folder: kit(['echo']), steps: [
      AGREE, allow(own('echo')),
      { append: 'echo/echo.mjs', text: '// moved\n' },
      { write: 'echo/SKILL.md', text: skillFile('echo').replace('says the word back', 'says the word back, louder') },
      { call: ['run', 'echo#tool-echo', 'hi'], expect: refused('R03', 'not yet agreed code', 'echo/SKILL.md', 1) },
    ] },
    { id: 'x:x1-other-section', clause: ['I.6.1 The three conditions'], folder: kit(['echo']), steps: [
      AGREE, allow(own('echo')),
      { write: 'echo/SKILL.md', text: skillFile('echo').replace('# echo\n', '# echo\n\nSay it twice if asked.\n') },
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { exit: 0, refusal: null, result: { '/output': 'hi\n', '/executed': 'yes', '/digest': kitDigest('echo') } } },
    ] },
    { id: 'x:x1-file-beside', clause: ['I.6.1 The three conditions', 'I.6.5 What a tool wrote'], folder: kit(['echo']), steps: [
      AGREE, allow(own('echo')),
      { write: 'echo/notes.txt', text: 'a file beside the script\n' },
      { call: ['run', 'echo#tool-echo', 'hi'], expect: refused('R03', 'not yet agreed code', 'echo/notes.txt', 1) },
    ] },
    { id: 'x:x1-no-agreed-state', clause: ['I.6.1 The three conditions', 'I.6.2 Test L'], folder: kit(['echo']), steps: [
      allow(own('echo')),
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { ...refused('R03', 'not yet agreed code', 'echo/SKILL.md', 1), next: ['run-refused'] } },
    ] },
    { id: 'x:x3-star-grant', clause: ['I.6.1 The three conditions', 'I.6.2 A grant'], folder: p.folder, steps: [
      AGREE, allow(allowanceLine('* (read)', [[p.address, p.digest]])),
      { call: ['run', p.address, 'hi'], expect: { ...refused('R06', 'package tool', p.address), next: ['run-refused'], nextCalls: { 'run-refused': null } } },
    ] },
    { id: 'x:x3-own-line', clause: ['I.6.1 The three conditions'], folder: p.folder, steps: [
      AGREE, allow(allowanceLine(p.address, [[p.address, p.digest]])),
      { call: ['run', p.address, 'hi'], expect: { exit: 0, refusal: null, result: { '/output': 'stamped hi\n', '/digest': p.digest } } },
    ] },
    { id: 'x:x3-prefix-grant', clause: ['I.6.1 The three conditions', 'I.6.2 A grant'], folder: p.folder, steps: [
      AGREE, allow(allowanceLine('pkg (read)', [[p.address, p.digest]])),
      { call: ['run', p.address, 'hi'], expect: { exit: 0, refusal: null, result: { '/output': 'stamped hi\n' } } },
    ] },
  ];
}

/** The table of coverage, on the command line, row by row (I.6.3), and the connector tools. */
function coverageVectors() {
  const table = ['I.6.3 The table of coverage', 'I.6.3 Levels, the run witness and coverage'];
  const ran = (/** @type {string} */ output) => ({ exit: 0, refusal: null, next: ['run-result'], nextCalls: { 'run-result': null }, result: { '/executed': 'yes', '/code': 0, '/output': output } });
  const mailW = witnessOf('mail#tool-mail', kitDigest('mail'), ['ana', 'hi']);
  return [
    { id: 'x:cover-none', clause: [...table, 'I.6.2 Test L', 'I.2 Allowance line'], folder: kit(['calm']), steps: [
      AGREE,
      { call: ['run', 'calm#tool-calm', 'hi'], expect: refused('R06', 'no allowance', 'calm#tool-calm') },
      allow(own('calm')),
      { call: ['run', 'calm#tool-calm', 'hi'], expect: ran('hi\n') },
    ] },
    { id: 'x:cover-read', clause: [...table, 'I.6.2 Test L'], folder: kit(['echo']), steps: [
      AGREE,
      { call: ['run', 'echo#tool-echo', 'hi'], expect: refused('R06', 'no allowance', 'echo#tool-echo') },
      allow(own('echo')),
      { call: ['run', 'echo#tool-echo', 'hi'], expect: ran('hi\n') },
    ] },
    { id: 'x:cover-local', clause: table, folder: kit(['scribe']), steps: [
      AGREE,
      { call: ['run', 'scribe#tool-scribe', 'paths=notes.md', 'body=one'], expect: refused('R06', 'no allowance', 'scribe#tool-scribe') },
      { files: { 'notes.md': null } },
      allow(own('scribe')),
      { call: ['run', 'scribe#tool-scribe', 'paths=notes.md', 'body=one'], expect: ran('done; key absent\n') },
      { files: { 'notes.md': 'one\n' } },
    ] },
    { id: 'x:cover-idempotent', clause: table, folder: kit(['sync']), steps: [
      AGREE,
      { call: ['run', 'sync#tool-sync', 'hi'], expect: refused('R06', 'no allowance', 'sync#tool-sync') },
      allow(own('sync')),
      { call: ['run', 'sync#tool-sync', 'hi'], expect: ran('synced hi; key absent\n') },
    ] },
    { id: 'x:cover-external-not-shown', clause: [...table, 'I.6.3 The refusals of X2', 'I.5.10 Call'], folder: kit(['mail']), steps: [
      AGREE, allow(own('mail')),
      { call: ['run', 'mail#tool-mail', 'to=ana', 'body=hi'], expect: { exit: 2, envelope: { '/refusal/code': 'R06', '/refusal/cause': 'call not shown', '/refusal/argument': { $match: `${mailW}$` } }, result: { '/witness': mailW }, next: ['run-refused'], nextCalls: { 'run-refused': ['run', 'mail#tool-mail', 'to=ana', 'body=hi', '--expect', mailW] } } },
    ] },
    { id: 'x:cover-external-witness', clause: [...table, 'I.6.3 The run witness'], folder: kit(['mail']), steps: [
      AGREE,
      { call: ['run', 'mail#tool-mail', 'to=ana', 'body=hi', '--expect', mailW], expect: ran(`sent to ana; key ${mailW}\n`) },
    ] },
  ];
}

/** The table of coverage, continued: attest, unknown, and the connector tools. */
function coverageVectorsMore() {
  const table = ['I.6.3 The table of coverage', 'I.6.3 Levels, the run witness and coverage'];
  const ran = (/** @type {string} */ output) => ({ exit: 0, refusal: null, next: ['run-result'], nextCalls: { 'run-result': null }, result: { '/executed': 'yes', '/code': 0, '/output': output } });
  return [
    { id: 'x:cover-attest', clause: [...table, 'I.6.3 The refusals of X2', 'I.6.3 The terminal exchange'], folder: kit(['sign']), steps: [
      AGREE,
      { call: ['run', 'sign#tool-sign', 'hi'], detached: true, expect: { ...refused('R06', 'attest needs a person', 'sign#tool-sign'), next: ['run-refused'], nextCalls: { 'run-refused': null } } },
    ] },
    { id: 'x:cover-attest-no-line', clause: [...table, 'I.6.2 Test L', 'I.6.3 The terminal exchange'], folder: kit(['sign']), steps: [
      AGREE, allow(own('sign')),
      { call: ['run', 'sign#tool-sign', 'hi'], detached: true, expect: refused('R06', 'attest needs a person', 'sign#tool-sign') },
    ] },
    { id: 'x:cover-unknown', clause: [...table, 'I.6.2 Test L'], folder: kit(['loose']), steps: [
      AGREE, allow(allowanceLine('* (read)', [['loose#tool-loose', kitDigest('loose')]])),
      { call: ['run', 'loose#tool-loose', 'hi'], expect: refused('R06', 'no allowance', 'loose#tool-loose') },
      allow(own('loose')),
      { call: ['run', 'loose#tool-loose', 'hi'], expect: ran('hi\n') },
    ] },
    { id: 'x:connector', clause: ['I.6.3 A connector tool', ...table], folder: kit(['post']), steps: [
      AGREE,
      { call: ['run', 'post#tool-post', 'hi'], expect: refused('R06', 'no allowance', 'post#tool-post') },
      allow(own('post')),
      { call: ['run', 'post#tool-post', 'hi'], expect: { exit: 0, refusal: null, next: ['run-result'], result: { '/tool': 'post#tool-post', '/connector': 'post-office', '/script': null, '/executed': 'no', '/code': null, '/output': null, '/digest': kitDigest('post') } } },
    ] },
    { id: 'x:connector-not-shown', clause: ['I.6.3 A connector tool', 'I.6.3 The refusals of X2'], folder: kit(['fax']), steps: [
      AGREE,
      { call: ['run', 'fax#tool-fax', 'hi'], expect: { exit: 2, envelope: { '/refusal/code': 'R06', '/refusal/cause': 'call not shown' }, nextCalls: { 'run-refused': ['run', 'fax#tool-fax', 'hi', '--expect', witnessOf('fax#tool-fax', kitDigest('fax'), ['hi'])] } } },
      { call: ['run', 'fax#tool-fax', 'hi', '--expect', witnessOf('fax#tool-fax', kitDigest('fax'), ['hi'])], expect: { exit: 0, refusal: null, result: { '/connector': 'fax-line', '/executed': 'no' } } },
    ] },
    { id: 'x:connector-attest', clause: ['I.6.3 A connector tool', 'I.6.3 The refusals of X2'], folder: kit(['ask']), steps: [
      AGREE, allow(own('ask')),
      { call: ['run', 'ask#tool-ask', 'hi'], detached: true, expect: refused('R06', 'attest needs a person', 'ask#tool-ask') },
    ] },
  ];
}

/** Test L, grants and the argument of R06 `no allowance` (I.6.2, I.6.3). */
function grantVectors() {
  const echo = /** @type {[string, string]} */ (['echo#tool-echo', kitDigest('echo')]);
  const calm = /** @type {[string, string]} */ (['calm#tool-calm', kitDigest('calm')]);
  const grant = ['I.6.2 A grant', 'I.6.3 The refusals of X2'];
  return [
    { id: 'x:grant-runs', clause: ['I.6.2 A grant', 'I.6.2 Test L'], folder: kit(['echo']), steps: [
      AGREE, allow(allowanceLine('kit (read)', [echo])),
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { exit: 0, refusal: null, result: { '/output': 'hi\n' } } },
    ] },
    { id: 'x:grant-new-under', clause: grant, folder: kit(['echo', 'calm']), steps: [
      AGREE, allow(allowanceLine('kit (read)', [calm])),
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { exit: 2, envelope: { '/refusal/code': 'R06', '/refusal/cause': 'no allowance', '/refusal/argument': { $match: `^echo#tool-echo\\b.*kit \\(read\\).*${DAY}.*new under grant$` } } } },
    ] },
    { id: 'x:grant-changed-under', clause: [...grant, 'I.6.2 Test L'], folder: kit(['echo']), steps: [
      AGREE, allow(allowanceLine('kit (read)', [echo])),
      { append: 'echo/echo.mjs', text: '// changed\n' }, AGREE,
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { exit: 2, envelope: { '/refusal/code': 'R06', '/refusal/cause': 'no allowance', '/refusal/argument': { $match: `^echo#tool-echo\\b.*kit \\(read\\).*${DAY}.*changed under grant$` } } } },
    ] },
    { id: 'x:grant-level-below', clause: grant, folder: kit(['echo', 'calm']), steps: [
      AGREE, allow(allowanceLine('kit (none)', [calm])),
      { call: ['run', 'echo#tool-echo', 'hi'], expect: refused('R06', 'no allowance', 'echo#tool-echo') },
    ] },
    { id: 'x:grant-other-prefix', clause: grant, folder: kit(['echo', 'calm']), steps: [
      AGREE, allow(allowanceLine('kitchen (read)', [calm])),
      { call: ['run', 'echo#tool-echo', 'hi'], expect: refused('R06', 'no allowance', 'echo#tool-echo') },
    ] },
  ];
}

/** Test L and the allowance file (I.6.2). */
function testLVectors() {
  const echo = /** @type {[string, string]} */ (['echo#tool-echo', kitDigest('echo')]);
  return [
    { id: 'x:test-l-other-root', clause: ['I.6.2 Test L', 'I.6.2 An allowance line'], folder: kit(['echo']), steps: [
      AGREE, allow(allowanceLine('echo#tool-echo', [echo], '/elsewhere/kit')),
      { call: ['run', 'echo#tool-echo', 'hi'], expect: refused('R06', 'no allowance', 'echo#tool-echo') },
    ] },
    { id: 'x:test-l-bytes-moved', clause: ['I.6.2 Test L', 'I.6.2 An allowance line'], folder: kit(['echo']), steps: [
      AGREE, allow(own('echo')),
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { exit: 0 } },
      { append: 'echo/echo.mjs', text: '// changed\n' }, AGREE,
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { ...refused('R06', 'no allowance', 'echo#tool-echo'), result: { '/digest': { $not: echo[1] } } } },
    ] },
    { id: 'x:allowances-option', clause: ['I.6.2 The allowance file', 'I.6.2 Allowance lines and the allowance file'], folder: kit(['echo']), steps: [
      AGREE, { write: '~/elsewhere.jsonl', text: `${own('echo')}\n` },
      { call: ['run', 'echo#tool-echo', 'hi'], expect: refused('R06', 'no allowance', 'echo#tool-echo') },
      { call: ['run', 'echo#tool-echo', 'hi', '--allowances', '${home}/elsewhere.jsonl'], expect: { exit: 0, refusal: null, result: { '/output': 'hi\n' }, envelope: { '/arguments/allowances': '${home}/elsewhere.jsonl' } } },
    ] },
    { id: 'x:allowances-inside-root', clause: ['I.6.2 The allowance file'], folder: kit(['echo']), steps: [
      AGREE,
      { call: ['run', 'echo#tool-echo', 'hi', '--allowances', '${root}/allowances.jsonl'], expect: { ...refused('R07', 'inside the root', '${root}/allowances.jsonl'), next: ['run-refused'] } },
    ] },
    { id: 'x:allowances-not-json', clause: ['I.6.2 The allowance file'], folder: kit(['echo']), steps: [
      AGREE, { write: ALLOWANCES, text: `${own('echo')}\n{oops\n` },
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { exit: 2, envelope: { '/refusal/code': 'R07', '/refusal/cause': 'not JSON', '/refusal/argument': { $match: 'allowances\\.jsonl\\D*2\\D*$' } } } },
    ] },
    { id: 'x:allowances-type', clause: ['I.6.2 The allowance file', 'I.6.2 An allowance line'], folder: kit(['echo']), steps: [
      AGREE, { write: ALLOWANCES, text: '["allow","/somewhere","echo#tool-echo"]\n' },
      { call: ['run', 'echo#tool-echo', 'hi'], expect: { exit: 2, envelope: { '/refusal/code': 'R07', '/refusal/cause': 'type', '/refusal/argument': { $match: 'allowances\\.jsonl\\D*1\\D*$' } } } },
    ] },
  ];
}

/** The run witness: its value, its values in the order of the Input: lines, the names of --env, a mismatch (I.6.3). */
function witnessVectors() {
  const d = kitDigest('mail');
  const sorted = witnessOf('mail#tool-mail', d, ['ana', 'hi'], ['ALPHA', 'ZED']);
  const clause = ['I.6.3 The run witness', 'I.4.5 One pattern confirms'];
  return [
    { id: 'x:witness-input-order', clause, folder: kit(['mail']), steps: [
      AGREE,
      { call: ['run', 'mail#tool-mail', 'body=hi', 'to=ana', '--expect', witnessOf('mail#tool-mail', d, ['ana', 'hi'])], expect: { exit: 0, refusal: null, result: { '/output': `sent to ana; key ${witnessOf('mail#tool-mail', d, ['ana', 'hi'])}\n` } } },
    ] },
    { id: 'x:witness-env-sorted', clause: [...clause, 'I.6.4 The environment of a call'], folder: kit(['mail']), steps: [
      AGREE,
      { call: ['run', 'mail#tool-mail', 'to=ana', 'body=hi', '--env', 'ZED', '--env', 'ALPHA'], expect: { exit: 2, envelope: { '/refusal/cause': 'call not shown' }, nextCalls: { 'run-refused': ['run', 'mail#tool-mail', 'to=ana', 'body=hi', '--env', 'ZED', '--env', 'ALPHA', '--expect', sorted] } } },
      { call: ['run', 'mail#tool-mail', 'to=ana', 'body=hi', '--env', 'ZED', '--env', 'ALPHA', '--expect', sorted], expect: { exit: 0, refusal: null, envelope: { '/arguments/env': ['ZED', 'ALPHA'] } } },
    ] },
    { id: 'x:witness-mismatch', clause: [...clause, 'I.6.3 The refusals of X2'], folder: kit(['mail']), steps: [
      AGREE,
      { call: ['run', 'mail#tool-mail', 'to=ana', 'body=hi', '--expect', ZERO], expect: { ...refused('R06', 'witness mismatch', 'call'), next: ['run-refused'], nextCalls: { 'run-refused': null } } },
      // The 32-digit form a run witness had before it carried the whole SHA-256 is no form of a run witness (I.4.5).
      { call: ['run', 'mail#tool-mail', 'to=ana', 'body=hi', '--expect', `r3:${'0'.repeat(32)}`], expect: refused('R01', 'form', `r3:${'0'.repeat(32)}`) },
    ] },
    { id: 'x:witness-other-values', clause, folder: kit(['mail']), steps: [
      AGREE,
      { call: ['run', 'mail#tool-mail', 'to=bob', 'body=hi', '--expect', witnessOf('mail#tool-mail', d, ['ana', 'hi'])], expect: refused('R06', 'witness mismatch', 'call') },
    ] },
    { id: 'x:witness-bytes-moved', clause, folder: kit(['mail']), steps: [
      AGREE,
      { append: 'mail/mail.mjs', text: '// changed\n' }, AGREE,
      { call: ['run', 'mail#tool-mail', 'to=ana', 'body=hi', '--expect', witnessOf('mail#tool-mail', d, ['ana', 'hi'])], expect: refused('R06', 'witness mismatch', 'call') },
    ] },
    { id: 'x:witness-on-local', clause: [...clause, 'I.6.4 The environment of a call'], folder: kit(['scribe']), steps: [
      AGREE, allow(own('scribe')),
      { call: ['run', 'scribe#tool-scribe', 'paths=notes.md', 'body=one', '--expect', witnessOf('scribe#tool-scribe', kitDigest('scribe'), ['notes.md', 'one'])], expect: { exit: 0, result: { '/output': `done; key ${witnessOf('scribe#tool-scribe', kitDigest('scribe'), ['notes.md', 'one'])}\n` } } },
    ] },
  ];
}

/** The environment of a call, the time limit, and what the clause does not enforce (I.6.4). */
function environmentVectors() {
  const env = ['I.6.4 The environment of a call'];
  const probe = (/** @type {string} */ token, /** @type {string} */ baseRoot) => [
    'HOME: an empty directory', 'temporary directory: an empty directory', 'PATH: the directory of the interpreter', 'LANG: C', 'LC_MESSAGES: C',
    `KIT_TOKEN: ${token}`, `BASE_ROOT: ${baseRoot}`, 'BASE_IDEMPOTENCY_KEY: absent', 'working directory: the copy of the code, outside the root', 'other variables: none', '',
  ].join('\n');
  const vars = { LANG: 'C', LC_MESSAGES: 'C', KIT_TOKEN: 'k-1', BASE_ROOT: '/not/the/root' };
  return [
    { id: 'x:env-scrubbed', clause: env, folder: kit(['probe']), steps: [
      AGREE, allow(own('probe')),
      { call: ['run', 'probe#tool-probe', '${root}'], env: vars, expect: { exit: 0, refusal: null, result: { '/output': probe('absent', '${root}') } } },
      { files: { 'here.txt': null, 'probe/here.txt': null } },
    ] },
    { id: 'x:env-passed', clause: env, folder: kit(['probe']), steps: [
      AGREE, allow(own('probe')),
      { call: ['run', 'probe#tool-probe', '${root}', '--env', 'KIT_TOKEN'], env: vars, expect: { exit: 0, refusal: null, result: { '/output': probe('k-1', '${root}') } } },
    ] },
    { id: 'x:env-read-no-root', clause: env, folder: kit(['look']), steps: [
      AGREE, allow(own('look')),
      { call: ['run', 'look#tool-look', '${root}'], env: vars, expect: { exit: 0, refusal: null, result: { '/output': probe('absent', 'absent') } } },
    ] },
    { id: 'x:time-limit', clause: ['I.6.4 A run past time_limit', 'I.5.10 run'], folder: kit(['slow']), steps: [
      AGREE, allow(own('slow')),
      { write: '~/.config/base/config.json', text: '{"time_limit": 1}\n' },
      { call: ['run', 'slow#tool-slow'], env: { BASE_CONFIG: '${home}/.config/base/config.json' }, expect: { exit: 1, refusal: null, next: ['run-result'], result: { '/executed': 'interrupted', '/output': 'started\n' } } },
    ] },
    { id: 'x:script-fails', clause: ['I.5.10 run'], folder: kit(['fail']), steps: [
      AGREE, allow(own('fail')),
      { call: ['run', 'fail#tool-fail'], expect: { exit: 1, refusal: null, next: ['run-result'], result: { '/executed': 'yes', '/code': 3, '/output': 'bad\n' } } },
    ] },
    { id: 'x:not-enforced', clause: ['I.6.4 What the clause does not enforce', 'I.6 The run clause'], folder: kit(['peek']), steps: [
      AGREE, allow(own('peek')),
      { write: '~/outside.txt', text: 'first\n' },
      { call: ['run', 'peek#tool-peek', '${home}/outside.txt'], expect: { exit: 0, refusal: null, result: { '/output': 'first\n', '/digest': kitDigest('peek') } } },
      { files: { '~/side.txt': 'written by a tool of level none\n' } },
      { write: '~/outside.txt', text: 'second\n' },
      { call: ['run', 'peek#tool-peek', '${home}/outside.txt'], expect: { exit: 0, refusal: null, result: { '/output': 'second\n', '/digest': kitDigest('peek') } } },
    ] },
  ];
}
