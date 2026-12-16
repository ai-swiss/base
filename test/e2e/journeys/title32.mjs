// A folder whose title has 32 characters (Cabane du Grand Lue, Haut Valais) shows its whole title in the top bar at
// 1280 and 1440 px, and the page does not scroll sideways.

import { openAnew, settled, sideways } from './flow.mjs';

export const journey = {
  id: 'title32',
  title: 'A title of 32 characters is shown whole at 1280 and 1440 px (F5)',
  fixture: 'F5',
  flags: ['--write', '--run'],
  async run(t) {
    const page = t.page;
    for (const width of [1280, 1440]) {
      await t.step(`at ${width} px the title of the folder is shown whole`, async () => {
        await page.setViewportSize({ width, height: 900 });
        // A page drawn from nothing at this width: the width before leaves no measure behind.
        await openAnew(t, 'folder&lang=en&theme=light');
        await t.visible('folder-zone-ways');
        await settled(page);
        const title = await page.evaluate(() => {
          const n = /** @type {HTMLElement} */ (document.querySelector('[data-el="chrome-root-title"]'));
          return { text: (n.textContent || '').trim(), scroll: n.scrollWidth, client: n.clientWidth };
        });
        t.equal(title.text, 'Cabane du Grand Lue, Haut Valais', 'the title in the top bar');
        t.equal(title.scroll <= title.client, true, `the title is cut: ${JSON.stringify(title)}`);
        t.equal(await sideways(page), 0, 'pixels the page scrolls sideways');
      });
    }
  },
};
