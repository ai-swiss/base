// J02. A folder in error and its repair (F3, --write): after an invalid `check` the page asks for no list; the
// finding is a sentence of the page in English and in French; its place is copied by its own button and the page
// says `Copied`; one button is filled, `Correct...`, then the submit of its form; a change that brings an error shows
// the verdict of the ratchet and offers no Keep; the repair is previewed as a difference, kept, and its finding is
// gone; an index page edited by hand is updated through `change` with `pages` and `keep` with the witness of that
// print; a file changed behind the page is said by the stale banner.

import { TO_END, allowClipboard, clipboardText, oneFilled, readAfterWrite, snapshotFolder, toastSays, watchCalls } from './flow.mjs';
import { witnessForm } from '../../../src/core/witness.mjs';

export const journey = {
  id: 'J02',
  title: 'J02 Broken folder: sentence in EN and FR, place copied, one filled button, the verdict before Keep, Correct... with diff, Update pages, stale banner (F3)',
  fixture: 'F3',
  flags: ['--write'],
  // Seven steps, three of them writes: the verdict before Keep and Update pages (lot V10a) take it past the default.
  timeoutMs: 60000,
  async run(t) {
    const page = t.page;
    const folder = snapshotFolder(t.folder);
    const calls = watchCalls(page);
    await allowClipboard(page);
    try {
      await t.step('an invalid check asks for no list, and the finding is a sentence of the page in each language', async () => {
        await t.open('folder&lang=fr&theme=light');
        await t.visible('folder-to-repair');
        const fr = (await t.el('folder-repair-list').locator('.repair-msg').first().innerText()).trim();
        await t.open('folder&lang=en&theme=light');
        await page.reload();
        await t.visible('folder-to-repair');
        const en = (await t.el('folder-repair-list').locator('.repair-msg').first().innerText()).trim();
        t.equal(en.length > 20 && fr.length > 20 && en !== fr, true, `the finding in English and in French: ${en} / ${fr}`);
        t.equal(/`/.test(en + fr), false, 'a backtick in the sentence of a finding');
        t.equal(calls.filter((c) => c.name === 'find' || (c.name === 'check' && c.args.packages)).length, 0, 'find or the packages asked on a broken folder');
        await oneFilled(t, 'the broken folder', ['folder-btn-correct']);
      });

      await t.step('the place of the finding is copied by its button, and the page says Copied', async () => {
        const place = (await t.el('folder-repair-list').locator('.repair-place').first().innerText()).trim();
        t.equal(/^reception\/AGENTS\.md:\d+$/.test(place), true, `the place of the finding: ${place}`);
        await t.click('folder-repair-copy-place');
        await toastSays(t, /^Copied$/);
        t.equal(await clipboardText(page), place, 'the clipboard after Copy');
        t.equal(await t.el('toast').evaluate((n) => n.closest('#toast') !== null && n.parentElement.getAttribute('role') === 'status'), true, 'the toast stands in the region #toast, a status');
      });

      await t.step('Correct... opens its form, whose submit is then the one filled button', async () => {
        await t.click('folder-btn-correct');
        await t.visible('folder-correct-form');
        await oneFilled(t, 'the broken folder with Correct... open', ['folder-correct-submit']);
        t.equal(await t.el('folder-correct-old').inputValue(), '../old-prices.md#rates', 'the reference as it stands');
        await t.el('folder-correct-new').fill('../policy.md#cancellation');
        await t.click('folder-correct-submit');
        await t.visible('change-btn-write');
        await page.locator('[data-el="diff-root"]').first().waitFor();
        const shown = await t.el('main-content').innerText();
        t.equal(shown.includes('../policy.md#cancellation') && shown.includes('../old-prices.md#rates'), true, 'Changes shows both sides of the repair');
        await oneFilled(t, 'Changes with the repair kept', ['change-btn-write']);
        await t.click('change-btn-write');
        await t.visible('confirm-sheet');
      });

      await t.step('Keep repairs the folder: the finding is gone and the page says Kept', async () => {
        const reread = readAfterWrite(page);
        await t.click('confirm-btn-write');
        await t.gone('confirm-sheet');
        await toastSays(t, /^Kept: .*reception\/AGENTS\.md/);
        await reread;
        await t.click('tab-folder');
        await t.visible('folder-zone-ways');
        t.equal(await t.el('folder-to-repair').count(), 0, 'To repair after the repair');
        t.equal(folder.read('reception/AGENTS.md').includes('[Last season](../policy.md#cancellation)'), true, 'the file holds the corrected reference');
      });

      // CONCEPTION 7.3: the print shows the verdict of the ratchet before Keep, and a print keep would refuse offers no Keep.
      await t.step('a change that brings an error shows the verdict of the ratchet, and the sheet offers no Keep', async () => {
        await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
        await t.click('thing-btn-edit');
        await t.el('thing-edit-field').focus();
        await page.keyboard.press(TO_END);
        await page.keyboard.type('\nSee [the old list](nowhere-at-all.md).');
        const keepsBefore = calls.filter((c) => c.name === 'keep').length;
        await page.keyboard.press('ControlOrMeta+Enter');
        await t.visible('confirm-sheet');
        await t.visible('change-refused');
        const sheet = await t.el('confirm-sheet').innerText();
        t.equal(sheet.includes('Keep would refuse this change: it brings an error the agreed state does not have.'), true, `the verdict in the sheet: ${sheet.slice(0, 300)}`);
        t.equal(await t.el('confirm-btn-write').count(), 0, 'a Keep offered for a print keep would refuse');
        const verdictFirst = await page.evaluate(() => {
          const verdict = document.querySelector('[data-el="change-refused"]');
          const files = document.querySelector('[data-el="confirm-sheet"] [data-el="diff-root"]');
          return Boolean(verdict && (!files || (verdict.compareDocumentPosition(files) & Node.DOCUMENT_POSITION_FOLLOWING)));
        });
        t.equal(verdictFirst, true, 'the verdict stands before the files of the print');
        await page.keyboard.press('Escape');
        await t.gone('confirm-sheet');
        t.equal(calls.filter((c) => c.name === 'keep').length, keepsBefore, 'a keep sent for a print keep would refuse');
        t.equal(folder.read('reception/AGENTS.md').includes('nowhere-at-all.md'), false, 'the file after a refused print');
      });

      // B2-P22: an index page edited by hand is a remark outside To repair; Update pages prints `change` with `pages`,
      // and the yes sends `keep` with the witness of that print and the same member.
      await t.step('Update pages prints the pages with change and keeps them with the witness of that print', async () => {
        folder.write('INDEX.md', folder.read('INDEX.md') + '\nA line written by hand.\n');
        await t.open('folder&lang=en&theme=light');
        await page.reload();
        await t.visible('folder-btn-update-pages');
        t.equal(await t.el('folder-to-repair').count(), 0, 'a page behind listed under To repair');
        await t.click('folder-btn-update-pages');
        await t.visible('change-btn-write');
        const printed = calls.filter((c) => c.name === 'change' && c.args.pages === true).pop();
        t.equal(Boolean(printed), true, 'the print of the pages is a change with pages');
        await t.click('change-btn-write');
        await t.visible('confirm-sheet');
        const reread = readAfterWrite(page);
        await t.click('confirm-btn-write');
        await t.gone('confirm-sheet');
        await reread;
        const kept = calls.filter((c) => c.name === 'keep').pop();
        t.equal(kept && kept.args.pages === true && witnessForm('v3').test(kept.args.witness), true, `the keep of the pages: ${JSON.stringify(kept && kept.args)}`);
        t.equal(folder.read('INDEX.md').includes('A line written by hand.'), false, 'the index page after Update pages');
        await t.click('tab-folder');
        await t.visible('folder-zone-ways');
        t.equal(await t.el('folder-btn-update-pages').count(), 0, 'Update pages after the pages were kept');
      });

      await t.step('a file changed behind the page is said by the stale banner, and Reload takes the folder again', async () => {
        folder.write('season.md', '# Season\n\nThe hut opens on 21 June.\n');
        await t.click('tab-try');
        await t.visible('banner-stale-folder');
        await t.click('btn-stale-reload');
        await t.gone('banner-stale-folder');
      });
    } finally {
      folder.restore();
    }
  },
};
