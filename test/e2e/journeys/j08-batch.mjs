// J08. Several edits in one change, and the comparison with a revision (F1, --write): two edits on two files are
// kept in the active change; Changes lists them without a box each, shows the difference by file and what the
// change does, with `Write...` as its one filled button; Enter in the sheet writes nothing; Write writes both
// files; `Compare with revision` asks `impact` from the last revision, then from the revision typed.

import { boxOfItsOwn, changeCount, oneFilled, readAfterWrite, settled, snapshotFolder, toastSays, watchCalls } from './flow.mjs';

async function keepInBatch(t) {
  await t.visible('confirm-sheet');
  await t.click('confirm-btn-batch');
  await t.gone('confirm-sheet');
}

export const journey = {
  id: 'J08',
  title: 'J08 Changes: two edits kept, listed and previewed by file, one filled button, Enter writes nothing, compare with a revision (F1)',
  fixture: 'F1',
  flags: ['--write'],
  timeoutMs: 60000,
  async run(t) {
    const page = t.page;
    const folder = snapshotFolder(t.folder);
    const calls = watchCalls(page);
    try {
      await t.step('an empty change says so in one sentence, with no filled button', async () => {
        await t.open('change&lang=en&theme=light');
        await t.visible('change-edits-section');
        t.equal((await t.el('change-edits-section').locator('h1').innerText()).trim(), 'Changes', 'the heading of the screen');
        t.equal((await t.el('change-edits-section').locator('.empty-state').innerText()).trim(), 'No edits kept yet.', 'the sentence of an empty change');
        await oneFilled(t, 'an empty change', []);
      });

      await t.step('two edits on two files are kept in the active change', async () => {
        await t.open('thing&at=reception/prices.md%23half-board-rates&tab=delivery&lang=en&theme=light');
        await t.visible('thing-table-grid');
        await t.el('thing-table-grid').locator('button.cell-btn', { hasText: '54' }).click();
        await page.locator('#thing-cell-edit').fill('56');
        await page.keyboard.press('Enter');
        await keepInBatch(t);
        await t.open('thing&at=policy.md%23deposit&tab=facts&lang=en&theme=light');
        await t.visible('thing-facts-panel');
        await page.locator('#thing-field-title').fill('Group deposit');
        await page.keyboard.press('Enter');
        await keepInBatch(t);
        await changeCount(page, 2);
      });

      await t.step('Changes lists the edits as lines, shows the difference by file, and fills Write... alone', async () => {
        await t.click('tab-change');
        await t.visible('change-btn-write');
        const items = t.el('change-edits-section').locator('.edit-item');
        t.equal(await items.count(), 2, 'edits listed');
        t.equal(await boxOfItsOwn(items.first()), '', 'what draws a box around an edit of the list');
        await oneFilled(t, 'a change with edits', ['change-btn-write']);
        const files = await page.locator('[data-el="diff-root"]').first().innerText();
        t.equal(files.includes('reception/prices.md') && files.includes('policy.md'), true, 'the difference names both files');
      });

      await t.step('Enter in the sheet writes nothing; Write writes both files', async () => {
        await t.click('change-btn-write');
        await t.visible('confirm-sheet');
        await t.el('confirm-sheet').focus();
        await page.keyboard.press('Enter');
        await settled(page);
        t.equal(calls.some((c) => c.name === 'keep'), false, 'a write after Enter in the sheet');
        await t.visible('confirm-sheet');
        const reread = readAfterWrite(page);
        await t.click('confirm-btn-write');
        await t.gone('confirm-sheet');
        await toastSays(t, /^Kept: /);
        await reread;
        t.equal(folder.read('reception/prices.md').includes('| youth | 56 |'), true, 'the row written');
        t.equal(folder.read('policy.md').includes('## Group deposit'), true, 'the title written');
        t.equal(await t.el('tab-change-count').count(), 0, 'the count on the tab Changes after the write');
      });

      await t.step('Compare with revision asks change from the last revision, then from the revision typed', async () => {
        // The screen is judged once the answer of its own `change` with `from` is drawn: the screen asks
        // `change` for the disk too, so neither the last call nor a file name already on screen says the comparison is there.
        const impactAnswered = (from) => page.waitForResponse((r) => {
          if (!r.url().endsWith('/mcp')) return false;
          const body = r.request().postData() || '';
          return body.includes('"change"') && body.includes(`"from":"${from}"`);
        }, { timeout: 10000 });
        await t.open('folder&lang=en&theme=light');
        await t.visible('folder-zone-ways');
        const opened = impactAnswered('rev:HEAD');
        await t.open('change&lang=en&theme=light');
        await opened;
        await settled(page);
        await t.visible('change-compare-form');
        const froms = () => calls.filter((c) => c.name === 'change' && c.args.from !== undefined).map((c) => c.args.from);
        t.equal(froms().pop(), 'rev:HEAD', 'the revision the screen compares with when it opens');
        // The keep above committed both files: the last revision differs from the disk by the change of season.md
        // that the fixture left uncommitted.
        await page.waitForFunction(() => /season\.md/.test(document.querySelector('[data-el="main-content"]').innerText));
        await oneFilled(t, 'Changes with no edit, compared with the last revision', []);
        const typed = impactAnswered('rev:HEAD~1');
        await page.locator('#change-compare-input').fill('HEAD~1');
        await page.keyboard.press('Enter');
        await typed;
        await settled(page);
        await page.waitForFunction(() => /policy\.md/.test(document.querySelector('[data-el="main-content"]').innerText));
        t.equal(froms().pop(), 'rev:HEAD~1', 'the revision typed without its prefix');
        await oneFilled(t, 'Changes with a comparison', []);
      });

      await t.step('an agreed file edited on disk shows Not yet agreed with trust, Keep and Undo, and Undo restores it', async () => {
        const before = folder.read('AGENTS.md');
        folder.write('AGENTS.md', before.replace('### Record every dietary allergy before service\n', '### Record every dietary allergy before service\nMay be replaced.\n'));
        await t.open('folder&lang=en&theme=light');
        await t.open('change&lang=en&theme=light');
        await t.visible('change-disk-files');
        await t.visible('change-trust');
        await t.visible('change-disk-keep');
        await t.visible('change-disk-undo');
        t.equal((await t.el('change-disk-files').innerText()).includes('AGENTS.md'), true, 'the unagreed file listed');
        await t.click('change-disk-keep');
        await t.visible('confirm-sheet');
        t.equal(await t.el('confirm-sheet').locator('[data-el="change-trust"]').count(), 1, 'the sheet shows the trust block');
        await t.click('confirm-sheet-close');
        await t.gone('confirm-sheet');
        await t.click('change-disk-undo');
        await t.visible('ask-dialog');
        await t.click('ask-dialog-yes');
        await t.gone('ask-dialog');
        await t.visible('toast');
        await t.gone('change-disk-files');
        await settled(page);
        t.equal(folder.read('AGENTS.md'), before, 'Undo puts the agreed bytes back on disk');
      });

      await t.step('Agreements lists kept agreements, previews a diff on View, and opens You confirm on Return', async () => {
        await t.visible('change-agreements-list');
        await t.visible('agreement-btn-view');
        await t.visible('agreement-btn-return');
        await t.el('agreement-btn-view').first().click();
        await t.visible('agreement-preview');
        await t.el('agreement-btn-return').first().click();
        await t.visible('confirm-sheet');
        await t.click('confirm-sheet-close');
        await t.gone('confirm-sheet');
      });
    } finally {
      folder.restore();
    }
  },
};
