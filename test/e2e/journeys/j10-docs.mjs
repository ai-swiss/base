// J10. The documentation (F1): the tab lists the documents in a rail and shows the guide; a document opens at the
// reading measure with its title said once and no Markdown mark left; its address opens it again; the history
// goes back to the guide; in French the rail lists the French documents.

import { hashOf, settled } from './flow.mjs';

export const journey = {
  id: 'J10',
  title: 'J10 Docs: rail and guide, a document at the reading measure with one title and no Markdown mark, deep link, history, French (F1)',
  fixture: 'F1',
  flags: [],
  async run(t) {
    const page = t.page;
    const gets = () => t.requests.filter((r) => r.startsWith('GET ') && r.includes('/docs'));

    await t.step('the tab shows the guide beside the rail of the documents', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-zone-ways');
      await t.click('tab-docs');
      await t.visible('docs-screen');
      await page.locator('#docs-rail-en\\/discovery').waitFor({ state: 'visible', timeout: 10000 });
      t.equal((await t.el('docs-screen').locator('article h1').innerText()).trim(), 'BASE 2.0 Guide', 'the title of the guide');
      t.equal(gets().length >= 1, true, 'the list of the documents is asked of the server');
      t.equal(await t.el('docs-screen').locator('nav .rail-btn').count() > 10, true, 'documents in the rail');
      t.equal(await t.el('docs-screen').locator('.btn-primary').count(), 0, 'filled buttons on Docs');
    });

    await t.step('a document opens at the reading measure, with its title once and no Markdown mark', async () => {
      await page.locator('#docs-rail-en\\/discovery').click();
      await page.locator('.guide-doc-article').waitFor();
      await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'docs-article-title');
      t.equal(/[#&]doc=en(%2F|\/)discovery/.test(await hashOf(page)), true, `the fragment names the document: ${await hashOf(page)}`);
      t.equal(gets().some((r) => /\/docs\/.*discovery/.test(r)), true, 'the document is asked of the server');
      const article = await t.el('docs-screen').locator('article').innerText();
      t.equal(/\]\(|\*\*|^#{1,6} /m.test(article), false, 'a Markdown mark in the document');
      // The page is titled by the document's own first heading, which its text then does not repeat; the short
      // title of the list stays in the rail. The open document has the focus on its title.
      const title = (await t.el('docs-screen').locator('article h1').innerText()).trim();
      t.equal(title, 'Discovery: Try BASE 2.0 in 10 Minutes (Zero Install)', 'the title of the document is its own first heading');
      const heads = await t.el('docs-screen').locator('article :is(h1, h2, h3, h4)').allInnerTexts();
      t.equal(heads.filter((h) => /^Discovery/.test(h.trim())).length, 1, `the titles of the document on its page: ${heads.slice(0, 3).join(' | ')}`);
      t.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'docs-article-title', 'the focus on the title of the document opened');
      const measure = await page.evaluate(() => {
        const p = document.querySelector('.guide-doc-article > p');
        return p.getBoundingClientRect().width / parseFloat(getComputedStyle(p).fontSize);
      });
      t.equal(measure <= 45, true, `the width of a paragraph in em (68ch is about 37 em): ${measure.toFixed(1)}`);
      // Code in a sentence stands against the comma or the parenthesis that follows it: its tint takes at its sides
      // less than a third of the space between two words.
      const code = await page.evaluate(() => {
        const node = document.querySelector('.guide-doc-article :is(p, li) > code');
        if (!node) return null;
        const probe = document.createElement('span');
        probe.textContent = '\u00a0';
        node.parentElement.appendChild(probe);
        const space = probe.getBoundingClientRect().width;
        probe.remove();
        const cs = getComputedStyle(node);
        return { side: Math.max(parseFloat(cs.paddingInlineStart), parseFloat(cs.paddingInlineEnd)), space, tinted: cs.backgroundColor !== 'rgba(0, 0, 0, 0)' };
      });
      t.equal(code !== null, true, 'the document docs/discovery.md holds code in a sentence, which this step measures');
      t.equal(code.tinted, true, 'code in a sentence keeps its tint');
      t.equal(code.side * 3 <= code.space, true, `the room at a side of code in a sentence: ${code.side} px, where the space between two words is ${code.space.toFixed(1)} px`);
    });

    await t.step('the guide of the rail takes the document out of the address, the address of a document opens it, and the history goes back', async () => {
      await page.locator('#docs-rail-guide').click();
      await page.waitForFunction(() => document.querySelector('[data-el="docs-screen"] article h1').textContent.trim() === 'BASE 2.0 Guide' && !/[#&]doc=/.test(location.hash));
      await t.open('docs&doc=en/glossary&lang=en&theme=light');
      await page.locator('.guide-doc-article').waitFor();
      t.equal(await page.locator('#docs-rail-en\\/glossary').getAttribute('aria-current'), 'true', 'the rail marks the document open');
      await page.goBack();
      await page.waitForFunction(() => document.querySelector('[data-el="docs-screen"] article h1').textContent.trim() === 'BASE 2.0 Guide');
    });

    await t.step('in French the rail lists the French documents', async () => {
      await t.open('docs&lang=fr&theme=light');
      await page.reload();
      await t.visible('docs-screen');
      // The list of documents is read from the server after the screen is drawn: the rail holds it once it came.
      await page.waitForFunction(() => document.querySelectorAll('[data-el="docs-screen"] nav .rail-btn').length > 1, null, { timeout: 15000 }).catch(() => {});
      await settled(page);
      const ids = await t.el('docs-screen').locator('nav .rail-btn').evaluateAll((nodes) => nodes.map((n) => n.id));
      t.equal(ids.some((id) => id.startsWith('docs-rail-fr/')), true, `documents of the rail in French: ${ids.slice(0, 5).join(', ')}`);
    });
  },
};
