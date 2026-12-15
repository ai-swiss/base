// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["executable-script-tools","structured-capability-effects"]},"title":{"en":"The `next:` line of `run` (`test/cases/run-next-lines.mjs`): each sentence of `run-result` starts as a sentence, in every shipped language.","fr":"La ligne `next:` de `run` (`test/cases/run-next-lines.mjs`): chaque phrase de `run-result` commence comme une phrase, dans chaque langue livrée."}}
// The `next:` line of `run` is read by an assistant as one text: the sentence that says what the result is, then the
// sentence of the register `run-result`. Joined, each sentence starts as a sentence does, in every shipped language,
// so no clause of the register is read as the tail of the sentence before it.
//
// Run: node test/cases/run-next-lines.mjs

import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_ROOT, agreeFolder, allowTool, createSuite, runBase, useHermeticGit } from '../lib/harness.mjs';

useHermeticGit();

const { test, finish } = createSuite({ summary: 'RUN NEXT LINES', source: new URL(import.meta.url), declares: /^await test\(/gm });

const TOOL = 'reception/pricing-tools#tool-calc-stay';
const VALUES = ['nights=2', 'guests=14', 'rate_chf=54', 'deposit_percent=30'];
// A full stop, then a space, then a lower-case letter: a sentence that starts as the tail of the one before it.
const GLUED = /[.!?] +\p{Ll}/u;

await test('run, in English and French: the next: line run-result is sentences that each start as a sentence', () => {
  const work = mkdtempSync(join(tmpdir(), 'v10e-run-next-'));
  try {
    const hut = join(work, 'mountain-hut');
    cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
    agreeFolder(hut);
    const allowances = allowTool(hut, TOOL);
    for (const lang of ['en', 'fr']) {
      const ran = runBase(['-C', hut, '--json', '--lang', lang, 'run', TOOL, ...VALUES, '--allowances', allowances]);
      const envelope = JSON.parse(ran.stdout);
      assert.equal(envelope.exit, 0, `base --lang ${lang} run ${TOOL}: ${ran.stdout}${ran.stderr}`);
      const line = envelope.next.find((/** @type {any} */ n) => n.id === 'run-result');
      assert.ok(line, `base --lang ${lang} run: no next: line run-result in ${JSON.stringify(envelope.next)}`);
      assert.doesNotMatch(line.text, GLUED, `base --lang ${lang} run: the next: line run-result glues a clause to the sentence before it (src/ops/next-lines.mjs runLines, data/messages-${lang}.tsv next run-result): ${line.text}`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

finish();
