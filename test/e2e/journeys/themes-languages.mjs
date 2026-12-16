// Themes and languages. With no key `theme` the page follows the system and follows it again when it changes; a
// choice in the menu More holds whatever the system says. Each language names the tabs as its table does, on one
// line, and no tab is cut.

import { settled, sideways } from './flow.mjs';

const canvas = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const tabs = (page) => page.evaluate(() => [...document.querySelectorAll('[data-el="chrome-nav"] .nav-tab')].map((n) => ({
  text: n.textContent.trim(),
  cut: n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1,
  top: Math.round(n.getBoundingClientRect().top),
})));

export const themes = {
  id: 'themes',
  title: 'Themes: the system setting is followed, a choice in More holds against it, the current tab is told by more than colour (F1)',
  fixture: 'F1',
  flags: ['--write', '--run'],
  async run(t) {
    const page = t.page;

    await t.step('with no key theme the page follows the system', async () => {
      await page.emulateMedia({ colorScheme: 'light' });
      await t.open('folder&lang=en');
      await t.visible('folder-zone-ways');
      const light = await canvas(page);
      await page.emulateMedia({ colorScheme: 'dark' });
      await settled(page);
      const dark = await canvas(page);
      t.equal(light !== dark, true, `the canvas under a light system and under a dark one: ${light}, ${dark}`);
      await t.click('chrome-menu-btn');
      await t.click('theme-btn-light');
      await settled(page);
      t.equal(await canvas(page), light, 'the canvas once Light is chosen under a dark system');
      t.equal(await page.evaluate(() => /[#&]theme=light(&|$)/.test(location.hash)), true, 'the fragment holds the choice');
      t.equal(await t.el('theme-btn-light').getAttribute('aria-pressed'), 'true', 'the pressed state of Light');
      await page.keyboard.press('Escape');
    });

    await t.step('the tab of the screen shown is underlined, in both themes', async () => {
      for (const theme of ['light', 'dark']) {
        await t.open(`folder&lang=en&theme=${theme}`);
        await t.visible('folder-zone-ways');
        const marks = await page.evaluate(() => [...document.querySelectorAll('[data-el="chrome-nav"] .nav-tab')].map((n) => {
          const s = getComputedStyle(n);
          return { current: n.getAttribute('aria-current') === 'page', line: s.borderBottomColor !== 'rgba(0, 0, 0, 0)' && parseFloat(s.borderBottomWidth) >= 2 };
        }));
        t.equal(marks.filter((m) => m.current).length, 1, `tabs marked current in ${theme}`);
        t.equal(marks.every((m) => m.current === m.line), true, `the underline stands under the current tab and no other in ${theme}: ${JSON.stringify(marks)}`);
      }
    });
  },
};

export const languages = {
  id: 'languages',
  title: 'Languages: the tabs in English and in French, on one line and whole at 390 and 1280 px (F1)',
  fixture: 'F1',
  flags: ['--write', '--run'],
  async run(t) {
    const page = t.page;
    const names = { en: 'Folder|Try|Changes|Docs', fr: 'Dossier|Essayer|Modifications|Docs' };
    for (const width of [1280, 390]) {
      for (const lang of ['en', 'fr']) {
        await t.step(`the tabs in ${lang} at ${width} px`, async () => {
          await page.setViewportSize({ width, height: 900 });
          await t.open(`folder&lang=${lang}&theme=light`);
          await t.visible('folder-zone-ways');
          await settled(page);
          t.equal(await page.evaluate(() => document.documentElement.getAttribute('lang')), lang, 'the language of the document');
          const shown = await tabs(page);
          t.equal(shown.map((x) => x.text).join('|'), names[lang], 'the names of the tabs');
          t.equal(shown.filter((x) => x.cut).map((x) => x.text).join('|'), '', 'tabs whose name is cut');
          t.equal(new Set(shown.map((x) => x.top)).size, 1, `the tabs stand on one line: ${JSON.stringify(shown)}`);
          t.equal(await sideways(page), 0, 'pixels the page scrolls sideways');
        });
      }
    }
  },
};
