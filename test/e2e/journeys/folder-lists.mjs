// The lists of the Folder: a filter of part, kind or words reduces the cards of the ways of working as it reduces the
// list of everything; the first chip of the kinds is All kinds and the table has a Kind column; sorting sends no
// request. And a thing opened with `from` shows the difference with that revision, marks inside the lines included.

import { openAnew, settled } from './flow.mjs';

const WAYS = ['Way of working', 'Know-how'];

// The titles of the ways of working in their zone, and those of the list of everything whose kind is a way.
const shown = (page) => page.evaluate((ways) => {
  const titles = (root, keep) => [...(root ? root.querySelectorAll('article') : [])].filter(keep).map((a) => a.querySelector('h3').textContent.trim()).sort();
  const kindOf = (a) => (a.querySelector('.pill') || { textContent: '' }).textContent.trim();
  return {
    cards: titles(document.querySelector('[data-el="folder-ways-cards"]'), () => true),
    list: titles(document.querySelector('[data-el="folder-results-list"]'), (a) => ways.includes(kindOf(a))),
  };
}, WAYS);

export const journey = {
  id: 'folder-lists',
  title: 'Folder lists: no way of working in the list, part and words reduce the ways, a kind leaves them, All kinds and Kind, sort sends nothing, from diff (F1)',
  fixture: 'F1',
  flags: ['--write', '--run'],
  async run(t) {
    const page = t.page;

    await t.step('the list repeats no way of working, and every filter reduces the cards of the ways', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-ways-cards');
      const all = await shown(page);
      t.equal(all.cards.length >= 3, true, `the Folder shows ${all.cards.length} ways of working, fewer than mountain-hut holds`);
      t.equal(all.list.join('|'), '', 'the ways of working that the list repeats, with no filter');
      const listed = () => page.evaluate(() => document.querySelectorAll('[data-el="folder-results-list"] article').length);
      const everything = await listed();
      const filters = [
        ['a part', () => t.el('folder-parts-list').getByRole('button', { name: 'Kitchen', exact: true }).click(), /[#&]part=/],
        ['the words dinner', () => t.el('folder-filter-input').fill('dinner'), /[#&]filter=dinner/],
        ['the kind Rule', () => t.el('folder-kinds-list').getByRole('button', { name: 'Rule', exact: true }).click(), /[#&]kinds=rule/],
      ];
      for (const [what, apply, mark] of filters) {
        // A Folder drawn from nothing, so that the filter acts on a Folder drawn without the filter before.
        await openAnew(t, 'folder&lang=en&theme=light');
        await t.visible('folder-results-list');
        await apply();
        await page.waitForFunction((src) => new RegExp(src).test(location.hash), mark.source, { timeout: 5000 });
        await settled(page);
        const now = await shown(page);
        t.equal(now.list.join('|'), '', `the ways of working that the list repeats, filtered by ${what}`);
        // A kind is a kind of the list: it leaves the zone of the ways as it is.
        t.equal(what === 'the kind Rule' ? now.cards.length === all.cards.length : now.cards.length < all.cards.length, true, `the cards of the ways under ${what}: ${now.cards.join('|')}`);
        t.equal(now.cards.filter((title) => !all.cards.includes(title)).join('|'), '', `cards of the ways that ${what} adds`);
        t.equal((await listed()) < everything, true, `${what} keeps every card of the list`);
      }
    });

    await t.step('the first chip of the kinds is All kinds, and the table names its column Kind', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-kinds-list');
      t.equal((await t.el('folder-kinds-list').locator('button').first().innerText()).trim(), 'All kinds', 'the first chip of the kinds');
      await t.click('folder-layout-table');
      await page.waitForFunction(() => /[#&]layout=table(&|$)/.test(location.hash), null, { timeout: 5000 });
      await settled(page);
      const heads = await t.el('folder-results-list').locator('th').allInnerTexts();
      t.equal(heads.map((h) => h.trim()).includes('Kind'), true, `the heads of the table: ${heads.join(', ')}`);
    });

    await t.step('a sort sends no request', async () => {
      const calls = t.requests.length;
      const options = await t.el('folder-sort-select').locator('option').evaluateAll((os) => os.map((o) => o.value));
      t.equal(options.length >= 2, true, `the sort offers ${options.length} orders, two or more expected`);
      const current = await t.el('folder-sort-select').inputValue();
      const other = options.find((v) => v !== current);
      t.equal(typeof other, 'string', `an order of the sort other than the current one, ${current}, among ${options.join(', ')}`);
      await t.el('folder-sort-select').selectOption(/** @type {string} */ (other));
      await page.waitForFunction(() => /[#&]sort=/.test(location.hash), null, { timeout: 5000 });
      await settled(page);
      t.equal(t.requests.length, calls, 'requests sent for a sort');
    });

    await t.step('a thing opened with from shows its difference with that revision, with marks inside the lines', async () => {
      await t.open('thing&at=season.md&from=rev:HEAD&tab=text&lang=en&theme=light');
      await t.visible('diff-root');
      const diff = t.el('diff-root');
      t.equal(await diff.locator('[data-el="diff-hunk"]').count() >= 1, true, 'hunks of the difference with rev:HEAD');
      const text = await diff.innerText();
      t.equal(text.includes('15 June') && text.includes('20 June'), true, `the difference names the two dates: ${text.slice(0, 200)}`);
      t.equal(await diff.locator('.diff-mark').count() >= 2, true, 'marks of what differs inside the pair of lines');
    });
  },
};
