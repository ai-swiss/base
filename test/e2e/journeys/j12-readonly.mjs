// J12. A read-only server (F1, no --write): the top bar says so; an edit of the text is previewed as on any
// server, and the sheet gives a command in place of Write; the command carries the witness of the preview shown;
// run in the folder, it writes exactly the edit.

import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

import { REPO_ROOT } from '../../lib/harness.mjs';
import { TO_END, allowClipboard, clipboardText, snapshotFolder, toastSays, watchCalls } from './flow.mjs';
import { WITNESS_DIGITS } from '../../../src/core/witness.mjs';

const LINE = 'Ask whether the group brings its own guide.';

export const journey = {
  id: 'J12',
  title: 'J12 Read-only: the pill, an edit previewed, a command with the witness in place of Write, which writes when run (F1)',
  fixture: 'F1',
  flags: [],
  async run(t) {
    const page = t.page;
    const folder = snapshotFolder(t.folder);
    const calls = watchCalls(page);
    await allowClipboard(page);
    try {
      let command = '';
      await t.step('the top bar says Read-only, and the edit of a text is previewed as on any server', async () => {
        await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
        await t.visible('chrome-readonly-pill');
        await t.click('thing-btn-edit');
        await t.el('thing-edit-field').focus();
        await page.keyboard.press(TO_END);
        await page.keyboard.type('\n4. ' + LINE);
        await page.keyboard.press('Control+Enter');
        await t.visible('confirm-sheet');
        t.equal((await t.el('confirm-btn-write').innerText()).trim(), 'Copy command', 'the filled button of the sheet');
      });

      await t.step('the command carries the witness of the preview, and Copy copies it and says so', async () => {
        command = (await t.el('confirm-sheet').locator('.cli-box code').innerText()).trim();
        const m = new RegExp(`\\| base keep '(v3:[0-9a-f]{${WITNESS_DIGITS}})' --edits -$`).exec(command);
        t.equal(Boolean(m), true, `the command ends with base keep and a witness: ${command.slice(-120)}`);
        await t.click('confirm-btn-write');
        await toastSays(t, /^Copied$/);
        t.equal(await clipboardText(page), command, 'the clipboard after Copy CLI command');
        t.equal(calls.some((c) => c.name === 'keep'), false, 'a write sent by a read-only page');
      });

      await t.step('the command, run in the folder, writes the edit', async () => {
        const base = `"${process.execPath}" "${join(REPO_ROOT, 'dist', 'base.mjs')}"`;
        t.equal(command.includes('| base keep '), true, 'the command pipes the change into base keep');
        const ran = spawnSync('sh', ['-c', command.replace('| base keep ', `| ${base} keep `)], { cwd: t.folder, encoding: 'utf8' });
        t.equal(ran.status, 0, `the command ended with ${ran.status}: ${ran.stderr}`);
        t.equal(folder.read('reception/AGENTS.md').includes('4. ' + LINE), true, 'the file after the command');
      });
    } finally {
      folder.restore();
    }
  },
};
