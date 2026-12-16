// J20. Runs of a store whose run was played by a module (RP): the trend draws the rate of each run; the module of
// the run is a chip that keeps its runs with no request; the run opens its cases, and a case chosen by the keyboard
// shows its trace, read once from the store.

import { screenDrawn, settled } from './flow.mjs';

export const journey = {
  id: 'J20',
  title: 'J20 Runs played by a module: the trend, the chip of the module, the cases of a run and the trace of one (RP)',
  fixture: 'RPfolder',
  flags: (f) => ['--runs', f.RP],
  async run(t) {
    const page = t.page;

    await t.step('the trend draws the rate of the run, and the module of the run is a chip', async () => {
      await t.open('runs&lang=en&theme=light');
      await t.visible('runs-list');
      await t.visible('runs-trend');
      t.equal(await t.el('runs-trend').locator('.trend-bar-btn').count(), 1, 'bars of the trend');
      await t.visible('runs-chips-module');
      t.equal((await t.el('runs-chips-module').innerText()).includes('scripted e2e'), true, 'the chip of the module of the run');
    });

    await t.step('the chip of the module keeps its runs, with no request', async () => {
      await screenDrawn(page);
      await t.quiet();
      const before = t.requests.length;
      await t.el('runs-chips-module').locator('.filter-chip', { hasText: 'scripted e2e' }).click();
      await page.waitForFunction(() => /[#&]filter=mod/.test(location.hash));
      await settled(page);
      t.equal(await t.el('runs-list').locator('tbody tr').count(), 1, 'runs kept by the chip of the module');
      t.equal(t.requests.slice(before).join(', '), '', 'requests sent by a chip');
    });

    await t.step('the run shows its cases, and a case chosen by the keyboard shows its trace', async () => {
      await t.el('runs-list').locator('tbody tr').first().locator('button').focus();
      await page.keyboard.press('Enter');
      await t.visible('runs-detail');
      const cases = page.locator('#runs-panel-cases tbody tr');
      await cases.first().waitFor();
      t.equal(await cases.count(), 4, 'the cases of the run, one per example of finding');
      await cases.first().locator('button').focus();
      await page.keyboard.press('Enter');
      await t.visible('runs-trace-viewer');
      t.equal(/[#&]case=/.test(await page.evaluate(() => location.hash)), true, 'the fragment names the case');
      t.equal(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('case-open')), true, 'the focus stays on the button of the case chosen');
      t.equal((await t.el('runs-trace-viewer').innerText()).includes('Noted, the warden will answer.'), true, 'the trace holds the reply of the session');
    });
  },
};
