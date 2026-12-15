// axe, with the rules of WCAG 2.2 levels A and AA, reports nothing on the Folder, on Page 0, on a broken folder and
// on what opens over them (the palette, the menu More, the panel of the health chip), in both themes and both
// languages, at 1280 and 390 px.

import { PALETTE_KEY, settled } from './flow.mjs';

async function everyFace(t, ready, each) {
  for (const width of [1280, 390]) {
    for (const theme of ['light', 'dark']) {
      for (const lang of ['en', 'fr']) {
        const name = `${width} px, ${theme}, ${lang}`;
        await t.step(name, async () => {
          await t.page.setViewportSize({ width, height: 900 });
          // A load of the page, so that nothing a face opened stays open in the next.
          await t.open(`folder&lang=${lang}&theme=${theme}`);
          await t.page.reload();
          await t.visible(ready);
          await settled(t.page);
          await each(name);
        });
      }
    }
  }
}

export const folder = {
  id: 'axe-folder',
  title: 'axe: zero violation on the Folder, the palette, the menu More and the health panel (F1)',
  fixture: 'F1',
  flags: ['--write', '--run'],
  timeoutMs: 90000,
  async run(t) {
    const page = t.page;
    await everyFace(t, 'folder-zone-all', async (name) => {
      await t.axe(`the Folder at ${name}`);
      await page.keyboard.press(PALETTE_KEY);
      await t.visible('palette-dialog');
      await t.axe(`the palette at ${name}`);
      await page.keyboard.type('dinner');
      await settled(page);
      await t.axe(`the palette with results at ${name}`);
      await page.keyboard.press('Escape');
      await t.gone('palette-dialog');
      await t.click('chrome-menu-btn');
      await t.visible('chrome-menu');
      await t.axe(`the menu More at ${name}`);
      await page.keyboard.press('Escape');
      await t.click('health-chip');
      await t.visible('health-popover');
      await t.axe(`the health panel at ${name}`);
      await page.keyboard.press('Escape');
    });
  },
};

export const page0 = {
  id: 'axe-page0',
  title: 'axe: zero violation on Page 0, a row of the inventory open (F0, --write)',
  fixture: 'F0',
  flags: ['--write'],
  timeoutMs: 60000,
  async run(t) {
    await everyFace(t, 'page0-card', async (name) => {
      await t.axe(`Page 0 at ${name}`);
      await t.el('page0-inventory-row').locator('button').click();
      await t.visible('page0-inventory-preview');
      await t.axe(`Page 0 with a file open at ${name}`);
      t.equal(await t.page.locator('.btn-primary:visible').count(), 1, 'filled buttons on Page 0');
    });
  },
};

export const broken = {
  id: 'axe-broken',
  title: 'axe: zero violation on a broken folder, where red says what to repair and one button is filled (F3)',
  fixture: 'F3',
  flags: ['--write', '--run'],
  timeoutMs: 60000,
  async run(t) {
    await everyFace(t, 'folder-to-repair', async (name) => {
      await t.axe(`the broken folder at ${name}`);
      t.equal(await t.page.locator('.btn-primary:visible').count() <= 1, true, 'filled buttons on a broken folder');
      t.equal(await t.el('health-chip').evaluate((n) => n.classList.contains('health-chip-error')), true, 'the chip counts errors in red');
    });
  },
};
