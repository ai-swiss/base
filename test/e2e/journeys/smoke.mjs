// Smoke: the healthy folder opens, the palette opens on Cmd/Ctrl-K and closes on Escape with focus in its field, each
// tab draws its screen, and the language and theme switches set the document. Anchored on `data-el` only.

import { PALETTE_KEY } from './flow.mjs';

export const journey = {
  id: 'smoke',
  title: 'Smoke: folder, palette, tabs, language and theme (F1)',
  fixture: 'F1',
  flags: ['--write', '--run'],
  async run(t) {
    await t.step('open the folder', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-zone-ways');
      await t.visible('chrome-header');
      await t.visible('tab-folder');
    });

    await t.step('open the palette with the keyboard', async () => {
      await t.page.keyboard.press(PALETTE_KEY);
      await t.visible('palette-dialog');
      const focused = await t.page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-el'));
      t.equal(focused, 'palette-input', 'the palette opens with the focus in its field');
    });

    await t.step('close the palette with Escape', async () => {
      await t.page.keyboard.press('Escape');
      await t.gone('palette-dialog');
    });

    for (const [tab, screen] of [['tab-try', 'try-rail'], ['tab-change', 'change-edits-section'], ['tab-docs', 'docs-screen'], ['tab-folder', 'folder-zone-ways']]) {
      await t.step(`${tab} draws ${screen}`, async () => {
        await t.click(tab);
        await t.visible(screen);
      });
    }

    await t.step('switch to French', async () => {
      await t.click('chrome-menu-btn');
      await t.click('lang-btn-fr');
      await t.page.waitForFunction(() => document.documentElement.getAttribute('lang') === 'fr', null, { timeout: 5000 });
    });

    await t.step('switch to the dark theme', async () => {
      // The menu stays open after a choice: the theme is chosen in the same visit.
      await t.click('theme-btn-dark');
      await t.page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark', null, { timeout: 5000 });
    });
  },
};
