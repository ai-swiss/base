// J14. Runs (a run store, --runs): the screen has its heading and one line that says what it lists; the list has
// the columns the program spec names, in its order; a chip of a revision keeps its runs; a run opens its detail,
// and a run with no case says so in a sentence; no button of the screen is filled.

import { hashOf, oneFilled, screenDrawn, settled } from './flow.mjs';

export const journey = {
  id: 'J14',
  title: 'J14 Runs: heading and lead, the columns in their order, a revision chip, the detail of a run, a run with no case (R)',
  fixture: 'Rfolder',
  flags: (f) => ['--runs', f.R],
  async run(t) {
    const page = t.page;

    await t.step('the screen has its heading, its lead and the columns of the list in their order', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('tab-runs');
      await t.click('tab-runs');
      await t.visible('runs-list');
      t.equal((await t.el('main-content').locator('h1').innerText()).trim(), 'Runs', 'the heading of the screen');
      t.equal((await t.el('main-content').locator('.page-head .lead').innerText()).trim(), 'What a model did with the examples of this folder, run by run.', 'the lead of the screen');
      const heads = (await t.el('runs-list').locator('th').allInnerTexts()).map((h) => h.trim());
      t.equal(heads.join(' | '), 'When | Module | Folder | Passed | Time', 'the columns of the list');
      t.equal(await t.el('runs-list').locator('tbody tr').count(), 3, 'runs listed');
      await oneFilled(t, 'Runs', []);
    });

    await t.step('a chip of a revision keeps the runs of that revision, with no request', async () => {
      await screenDrawn(page);
      await t.quiet();
      const before = t.requests.length;
      await t.el('runs-chips-rev').locator('.filter-chip').first().click();
      await page.waitForFunction(() => /[#&]filter=rev/.test(location.hash));
      await settled(page);
      t.equal(await t.el('runs-list').locator('tbody tr').count() < 3, true, 'runs kept by the chip');
      t.equal(t.requests.slice(before).join(', '), '', 'requests sent by a chip');
      await t.el('runs-chips-rev').locator('.filter-chip[aria-pressed="true"]').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-el="runs-list"] tbody tr').length === 3);
    });

    // The list orders the three runs of the fixture R by their instants: its second row is the run of the middle one.
    await t.step('a run, opened by the keyboard, shows its detail and can be compared with another', async () => {
      await t.el('runs-list').locator('tbody tr').nth(1).locator('button').focus();
      await page.keyboard.press('Enter');
      await t.visible('runs-detail');
      t.equal(new RegExp(`[#&]run=${t.fixtures.Rruns[1]}`).test(await hashOf(page)), true, `the fragment names the run: ${await hashOf(page)}`);
      await t.visible('runs-compare-select');
      const options = await t.el('runs-compare-select').locator('option').allInnerTexts();
      t.equal(options.some((o) => /\(-\)/.test(o)), false, `an option of Compare with that names a count the run lacks: ${options.join(' | ')}`);
    });

    await t.step('a run with no case says so in a sentence', async () => {
      await t.open(`runs&run=${t.fixtures.Rruns[2]}&lang=en&theme=light`);
      await t.visible('runs-detail');
      t.equal((await t.el('runs-detail').innerText()).includes('No case was played by a model in this run.'), true, 'the sentence of a run with no case');
    });
  },
};
