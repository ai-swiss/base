// A text typed in Studio and not yet proposed is not lost when the tab closes or the page goes: the browser asks
// first, and the person who stays finds the text as typed. With nothing typed the page goes without a question.

import { TO_END, settled, snapshotFolder } from './flow.mjs';

const ASKED = /native dialog \(beforeunload\)/;
const TYPED = '\n4. Ask for the name of the group leader.';

export const journey = {
  id: 'leave-guard',
  title: 'Leaving with text typed and not proposed makes the browser ask; with nothing typed it asks nothing (F1)',
  fixture: 'F1',
  flags: ['--write', '--run'],
  /** @param {any} t the toolbox of a journey (test/e2e/run.mjs) */
  async run(t) {
    const page = t.page;
    const folder = snapshotFolder(t.folder);
    try {
      await t.step('nothing typed: the page loads again without a question', async () => {
        await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
        await t.visible('thing-header');
        // The editor open on the text of the file holds nothing typed; the press gives the page the gesture a browser
        // needs before it may ask.
        await t.click('thing-btn-edit');
        await t.visible('thing-edit-field');
        await page.reload();
        await t.visible('thing-header');
        t.equal(t.forgive(ASKED), 0, 'questions before a page with nothing typed goes');
      });

      await t.step('a text typed in the editor: closing the tab makes the browser ask, and the text stays', async () => {
        await t.click('thing-btn-edit');
        await t.el('thing-edit-field').focus();
        await page.keyboard.press(TO_END);
        await page.keyboard.type(TYPED);
        const asked = page.waitForEvent('dialog', { timeout: 10000 });
        // The watcher of the run dismisses the question: the person stays on the page.
        await page.close({ runBeforeUnload: true });
        const dialog = await asked;
        t.equal(dialog.type(), 'beforeunload', 'the question the browser asks');
        await settled(page);
        t.equal(page.isClosed(), false, 'the page closed although the person stayed');
        t.equal((await t.el('thing-edit-field').inputValue()).endsWith(TYPED), true, 'the text typed after the question');
        t.equal(t.forgive(ASKED), 1, 'questions before the page with a text typed goes');
      });
    } finally {
      folder.restore();
    }
  },
};
