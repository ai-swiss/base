// J16. Packages and dates (F4, --run): the folder lists its package, and a check of its origin says it is behind;
// the form that brings a package opens; the date of Open work is a control that sets `on`; an overdue date is the
// one amber thing of the page, and no button of a healthy folder is filled.

import { oneFilled, settled } from './flow.mjs';

export const journey = {
  id: 'J16',
  title: 'J16 Packages and dates: a package behind its origin, the form to bring one, the date of Open work, amber on an overdue date only (F4)',
  fixture: 'F4',
  flags: ['--write', '--run'],
  globals: (f) => ['--config', f.F4config],
  async run(t) {
    const page = t.page;

    await t.step('Open work lists what is due, and an overdue age is the one amber thing of the page', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-open-work-list');
      t.equal(await t.el('folder-open-work-list').locator('li').count() >= 3, true, 'rows of Open work');
      const amber = await page.evaluate(() => {
        const all = [...document.querySelectorAll('.text-warn')];
        return { n: all.length, inside: all.every((n) => n.closest('[data-el="folder-open-work"]')) };
      });
      t.equal(amber.n >= 1 && amber.inside, true, `amber on the page: ${JSON.stringify(amber)}`);
      await oneFilled(t, 'a healthy folder', []);
    });

    await t.step('the date of Open work is a control that sets the key on', async () => {
      await t.click('folder-as-of-btn');
      await t.visible('folder-as-of-input');
      await t.el('folder-as-of-input').fill('2027-04-01');
      await page.waitForFunction(() => /[#&]on=2027-04-01(&|$)/.test(location.hash));
      await t.visible('folder-open-work');
      await settled(page);
      t.equal(await page.locator('[data-el="folder-open-work"] .text-warn').count(), 0, 'amber before the date was due');
    });

    await t.step('the package is listed, a check of its origin says it is behind, and the form to bring one opens', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-packages');
      t.equal((await t.el('folder-packages').innerText()).includes('incidents'), true, 'the package of the folder');
      await t.click('folder-btn-check-updates');
      await t.visible('folder-btn-renew-pkg');
      await t.click('folder-btn-bring-pkg');
      await t.visible('folder-bring-pkg-form');
      await oneFilled(t, 'the folder with the package form open', []);
    });
  },
};
