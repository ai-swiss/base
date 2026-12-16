// In the first text of a thing, each span that the member `references` of `at` names is a link to that thing, and
// following one opens the thing it names (program §5.12, The `Thing` view). This journey reads the Markdown source;
// J05 holds the same of the readable view. reception/group-booking cites Prices, Pricing tools and Deposit, Deposit twice
// (the step that looks up the percent and the step that cites it).

const TARGETS = ['reception/prices.md#half-board-rates', 'reception/pricing-tools#tool-calc-stay', 'policy.md#deposit', 'policy.md#deposit'];

// The targets of the links of the first text of the panel, read from their href.
const linkTargets = (page) => page.evaluate(() => {
  const first = document.querySelector('[data-el="thing-text-panel"] article');
  return [...(first ? first.querySelectorAll('a[href^="#thing"]') : [])].map((a) => {
    const at = /[#&]at=([^&]*)/.exec(a.getAttribute('href'));
    return at ? decodeURIComponent(at[1]) : a.getAttribute('href');
  });
});

export const journey = {
  id: 'references',
  title: 'References of the first text are links to their things, in the Markdown source (F1)',
  fixture: 'F1',
  flags: ['--write', '--run'],
  async run(t) {
    const page = t.page;

    await t.step('in the Markdown source, the references of the first text are links to their things', async () => {
      await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
      await t.visible('thing-view-source');
      await t.click('thing-view-source');
      await page.waitForFunction(() => document.querySelector('[data-el="thing-view-source"]').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
      t.equal((await linkTargets(page)).sort().join(', '), [...TARGETS].sort().join(', '), 'the targets of the links of the source');
    });

    await t.step('a link of the first text in the source opens the thing it names', async () => {
      await t.el('thing-text-panel').locator('article').first().locator('a[href*="at=policy.md"]').first().click();
      await page.waitForFunction(() => /[#&]at=policy\.md(%23|#)deposit(&|$)/.test(location.hash), null, { timeout: 5000 });
      // The header of the thing before stays until the new one is drawn: wait for the title of the thing named.
      const opened = await page.waitForFunction(() => {
        const h = document.querySelector('[data-el="thing-header"]');
        return Boolean(h && h.innerText.includes('policy.md#deposit') && h.innerText.includes('Deposit'));
      }, null, { timeout: 10000 }).then(() => true, () => false);
      t.equal(opened, true, 'the header of the thing opened by the link names policy.md#deposit');
    });
  },
};
