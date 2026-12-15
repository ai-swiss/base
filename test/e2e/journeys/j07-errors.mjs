// J07. A fault loses nothing that was typed (F1, --write): a preview the network drops is said under the header in
// the words of the page, the editor keeps its text, and the sentence follows the language without a reload; once
// the network is back the same press opens the difference. A refusal of the program (a way of working that does
// not exist) is said in a refusal box and the field keeps its value.

import { TO_END, settled } from './flow.mjs';

const TYPED = 'Ask for the name of the group leader.';

export const journey = {
  id: 'J07',
  title: 'J07 Faults keep what was typed: a dropped preview said in the page language, then retried; a refusal keeps its field (F1)',
  fixture: 'F1',
  flags: ['--write'],
  async run(t) {
    const page = t.page;

    await t.step('a preview the network drops is said under the header, and the editor keeps its text', async () => {
      await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
      await t.visible('thing-text-panel');
      await t.click('thing-btn-edit');
      await t.el('thing-edit-field').focus();
      await page.keyboard.press(TO_END);
      await page.keyboard.type('\n4. ' + TYPED);
      await page.route('**/mcp', (route) => route.abort());
      await t.click('thing-edit-preview');
      await t.visible('banner-network-error');
      await page.unroute('**/mcp');
      t.equal(t.forgive(/console error: Failed to load resource/) >= 1, true, 'the dropped request is seen by the browser');
      // The fault no control caught reaches the page, which says it in its banner: that is the sentence read below.
      t.forgive(/page error: network/);
      t.equal(await t.el('confirm-sheet').count(), 0, 'the sheet after a dropped preview');
      t.equal((await t.el('thing-edit-field').inputValue()).includes(TYPED), true, 'the editor after a dropped preview');
    });

    await t.step('the sentence of the fault follows the language of the page, with no reload and the text kept', async () => {
      const en = (await t.el('banner-network-error').innerText()).trim();
      const loads = await page.evaluate(() => performance.getEntriesByType('navigation').length);
      await t.click('chrome-menu-btn');
      await t.click('lang-btn-fr');
      await page.waitForFunction((before) => document.querySelector('[data-el="banner-network-error"]').innerText.trim() !== before, en);
      const fr = (await t.el('banner-network-error').innerText()).trim();
      t.equal(fr !== en && fr.length > 10, true, `the fault in French: ${fr}`);
      t.equal(await page.evaluate(() => performance.getEntriesByType('navigation').length), loads, 'loads of the page');
      t.equal((await t.el('thing-edit-field').inputValue()).includes(TYPED), true, 'the editor after the change of language');
      await t.click('lang-btn-en');
      await page.keyboard.press('Escape');
      await settled(page);
    });

    await t.step('with the network back, the same press opens the difference', async () => {
      await t.click('thing-edit-preview');
      await t.visible('confirm-sheet');
      t.equal(await t.el('banner-network-error').count(), 0, 'the banner of the fault once a call answered');
      t.equal((await t.el('confirm-sheet').innerText()).includes(TYPED), true, 'the sheet shows the line typed');
      await t.click('confirm-sheet-close');
      await t.gone('confirm-sheet');
      t.equal((await t.el('thing-edit-field').inputValue()).includes(TYPED), true, 'the editor after Cancel on the sheet');
    });

    await t.step('a refusal of the program is said in a box, and the field keeps its value', async () => {
      await t.open('thing&at=.%23record-every-dietary-allergy-before-service&tab=delivery&lang=en&theme=light');
      await t.visible('thing-why-form');
      await t.el('thing-why-input').fill('reception/no-such-way');
      await t.click('thing-why-submit');
      await t.visible('refusal-box');
      t.equal(await t.el('thing-why-input').inputValue(), 'reception/no-such-way', 'the field after the refusal');
      t.equal(await t.el('thing-why-submit').evaluate((n) => n.classList.contains('btn-primary')), false, 'Why is a filled button');
    });

    await t.step('a configuration the server could not give is said in its own banner, and the folder still shows', async () => {
      await page.route('**/studio-config', (route) => route.fulfill({ status: 500, body: '' }));
      await t.open('folder&lang=en&theme=light');
      await page.reload();
      await t.visible('banner-config-unread');
      await t.visible('folder-zone-ways');
      await page.unroute('**/studio-config');
      t.forgive(/console error: Failed to load resource/);
    });
  },
};
