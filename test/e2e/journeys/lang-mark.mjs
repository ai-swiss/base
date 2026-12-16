// A French page of Studio that shows a fixed English word of the program (the code and cause of a refusal, which stay
// English in every language) marks it with its language, so that a screen reader says it in English (WCAG 3.1.2);
// axe finds nothing on the page, at 1280 and 390 px.

import { settled } from './flow.mjs';

export const journey = {
  id: 'lang-mark',
  title: 'A fixed English word in a French page carries lang=en, and axe finds nothing there (F1)',
  fixture: 'F1',
  flags: ['--write', '--run'],
  /** @param {any} t the toolbox of a journey (test/e2e/run.mjs) */
  async run(t) {
    const page = t.page;
    for (const width of [1280, 390]) {
      await t.step(`the refusal of an address that names nothing, in French at ${width} px`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await t.open('thing&at=reception/nothing-of-that-name&lang=fr&theme=light');
        await page.reload();
        await t.visible('refusal-box');
        await t.el('refusal-box').locator('summary').first().click();
        await settled(page);
        const words = await page.evaluate(() => [...document.querySelectorAll('[data-el="refusal-box"] dd')]
          .filter((n) => /^R\d\d\b/.test((n.textContent || '').trim()))
          .map((n) => ({ text: n.textContent.trim(), lang: n.closest('[lang]')?.getAttribute('lang') ?? null })));
        t.equal(words.length, 1, `the code and cause of the refusal shown in its details: ${JSON.stringify(words)}`);
        t.equal(words[0].lang, 'en', `the language of "${words[0].text}" in a French page`);
        t.equal(await page.evaluate(() => document.documentElement.lang), 'fr', 'the language of the page');
        await t.axe(`the refusal in French at ${width} px`);
      });
    }
  },
};
