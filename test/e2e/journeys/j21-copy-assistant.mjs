// J21. A folder with an error that no repair of the page computes (F3tool, E341): the finding is said in the
// sentence of the page with its place, and its one button copies for the assistant a text that names the code and
// the place; nothing is sent to the server and no button is filled.

import { allowClipboard, clipboardText, oneFilled, toastSays, watchCalls } from './flow.mjs';

export const journey = {
  id: 'J21',
  title: 'J21 An error no repair computes: its sentence and place, and Copy for your assistant with the code and the place (F3tool)',
  fixture: 'F3tool',
  flags: ['--write'],
  async run(t) {
    const page = t.page;
    const calls = watchCalls(page);
    await allowClipboard(page);

    await t.step('the finding is said with its place, and its button copies the code and the place for the assistant', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-to-repair');
      await oneFilled(t, 'a folder whose only error has no computed repair', []);
      const place = (await t.el('folder-repair-list').locator('.repair-place').first().innerText()).trim();
      t.equal(/^reception\/pricing-tools\/SKILL\.md:\d+$/.test(place), true, `the place of the finding: ${place}`);
      const before = calls.length;
      await t.click('folder-btn-copy-assistant');
      await toastSays(t, /^Copied$/);
      const copied = await clipboardText(page);
      t.equal(copied.includes('E341') && copied.includes(place), true, `the text copied for the assistant: ${copied.slice(0, 200)}`);
      t.equal(calls.length, before, 'calls sent by Copy for your assistant');
    });
  },
};
