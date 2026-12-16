// Regions: the page redraws the part that changed and nothing else. Typing in the filter keeps the field, its
// focus and its caret; a chip keeps the scroll offset; neither sends a request; the theme sends none and draws
// nothing again. "No request" counts every request of the page, not only the calls of tools.
//
// The steps are one visit, in order: each goes on from the screen the one before left (the folder opened, then the
// filter typed and cleared, then the table layout, then a chip), as a person does. A step that fails leaves the
// steps after it unplayed.

import { settled } from './flow.mjs';

// The cards the Folder shows: those of the ways of working and those of the list of everything (which repeats no way).
const listed = (page) => page.evaluate(() => document.querySelectorAll('[data-el="folder-ways-cards"] article, [data-el="folder-results-list"] article').length);

export const journey = {
  id: 'regions',
  title: 'Regions: filter field, chip, theme redraw their part alone and send no request (F1)',
  fixture: 'F1',
  flags: ['--write', '--run'],
  async run(t) {
    const page = t.page;

    await t.step('open the folder', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-results-list');
    });

    await t.step('typing in the filter keeps the same field, its focus and its caret, and sends no request', async () => {
      const field = t.el('folder-filter-input');
      const everything = await listed(page);
      await field.click();
      const calls = t.requests.length;
      await page.evaluate(() => { window.__field = document.querySelector('[data-el="folder-filter-input"]'); });
      for (const key of ['g', 'r', 'o']) {
        await page.keyboard.type(key);
        await settled(page);
        const now = await page.evaluate(() => {
          const node = document.querySelector('[data-el="folder-filter-input"]');
          return { same: node === window.__field, connected: window.__field.isConnected, focused: document.activeElement === node, value: node.value, caret: node.selectionStart };
        });
        t.equal(now.same && now.connected, true, `after "${key}", the filter field is the node it was`);
        t.equal(now.focused, true, `after "${key}", the filter field has the focus`);
        t.equal(now.caret, now.value.length, `after "${key}", the caret is at the end of what was typed`);
      }
      t.equal(await field.inputValue(), 'gro', 'the field holds what was typed');
      await page.waitForFunction(() => /[#&]filter=gro(&|$)/.test(location.hash), null, { timeout: 5000 });
      t.equal(t.requests.length, calls, 'requests sent while typing');
      const shown = await listed(page);
      t.equal(shown > 0 && shown < everything, true, `the cards for the text typed: ${shown} of the ${everything} the Folder shows`);
    });

    await t.step('a click that changes nothing above it keeps the scroll offset and sends no request', async () => {
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.press('Backspace');
      await page.waitForFunction(() => !/[#&]filter=/.test(location.hash), null, { timeout: 5000 });
      await t.el('folder-layout-table').scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollBy(0, 40));
      const before = await page.evaluate(() => window.scrollY);
      t.equal(before > 0, true, 'the page is scrolled before the click');
      const calls = t.requests.length;
      await t.click('folder-layout-table');
      await page.waitForFunction(() => /[#&]layout=table(&|$)/.test(location.hash), null, { timeout: 5000 });
      await settled(page);
      t.equal(await page.evaluate(() => window.scrollY), before, 'scroll offset after the click on Table');
      t.equal(t.requests.length, calls, 'requests sent for a change of layout');
    });

    await t.step('a chip of the filters stays where it was on the screen and sends no request', async () => {
      // A chip filters the zone above it too, which may get shorter: the chip pressed keeps its place in the window.
      const label = await t.el('folder-kinds-list').locator('button[aria-pressed="false"]').first().innerText();
      const chip = t.el('folder-kinds-list').getByRole('button', { name: label, exact: true });
      const top = async () => Math.round((await chip.boundingBox()).y);
      const before = await top();
      const calls = t.requests.length;
      await chip.click();
      await page.waitForFunction(() => /[#&]kinds=/.test(location.hash), null, { timeout: 5000 });
      await settled(page);
      t.equal(Math.abs((await top()) - before) <= 1, true, 'the chip pressed is at the same height of the window');
      t.equal(await chip.getAttribute('aria-pressed'), 'true', 'the chip is pressed');
      t.equal(await chip.evaluate((node) => node === document.activeElement), true, 'the chip pressed has the focus');
      t.equal(t.requests.length, calls, 'requests sent for a chip');
    });

    await t.step('the theme sends no request and draws nothing again', async () => {
      await t.click('chrome-menu-btn');
      await t.visible('chrome-menu');
      const all = t.requests.length;
      await page.evaluate(() => {
        window.__kept = ['chrome-header', 'folder-zone-all', 'folder-results-list', 'theme-btn-dark'].map((id) => document.querySelector(`[data-el="${id}"]`));
      });
      await t.click('theme-btn-dark');
      await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark', null, { timeout: 5000 });
      await settled(page);
      const kept = await page.evaluate(() => ['chrome-header', 'folder-zone-all', 'folder-results-list', 'theme-btn-dark'].map((id, i) => document.querySelector(`[data-el="${id}"]`) === window.__kept[i]));
      t.equal(kept.join(','), 'true,true,true,true', 'the header, the zone, the list and the button are the nodes they were');
      t.equal(t.requests.length, all, 'requests sent by the theme switch');
      t.equal(await t.el('theme-btn-dark').getAttribute('aria-pressed'), 'true', 'the pressed state of the Dark button');
      t.equal(await page.evaluate(() => /[#&]theme=dark(&|$)/.test(location.hash)), true, 'the fragment holds the theme');
    });
  },
};
