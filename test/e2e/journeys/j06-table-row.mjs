// J06. Simulating a row of a table, by the keyboard alone (F1, --run): the table is chosen by its chip, its key
// column becomes a labelled field with the values the table lists, the answer is one sentence above the table
// with the row that answers marked, and a value the table does not list gets the row `else` and keeps the field.

import { SELECT_ALL, boxOfItsOwn, byEl, oneFilled, settled, tabTo, watchCalls } from './flow.mjs';

const TABLE = 'reception/prices.md#half-board-rates';

// The last call of the tool `name` the page sent, or a failure that says the page sent none.
/** @param {Array<{ name: string, args: Record<string, unknown> }>} calls @param {string} name @param {string} what */
function lastCall(calls, name, what) {
  const call = calls.filter((c) => c.name === name).pop();
  if (!call) throw new Error(`${what}: the page sent no call of the tool ${name} (calls sent: ${calls.map((c) => c.name).join(', ') || 'none'})`);
  return call;
}

export const journey = {
  id: 'J06',
  title: 'J06 Try a table row by keyboard: chip, labelled key field with listed values, sentence and marked row (F1)',
  fixture: 'F1',
  flags: ['--run'],
  async run(t) {
    const page = t.page;
    const calls = watchCalls(page);

    await t.step('the mode and the table are chosen by the keyboard, and the key column becomes a labelled field', async () => {
      await t.open('try&lang=en&theme=light');
      await t.visible('try-panel');
      await tabTo(page, byEl('try-nav-row'));
      await page.keyboard.press('Enter');
      await page.locator('#try-input-row').waitFor();
      await oneFilled(t, 'Try, Check a table row', ['try-btn-run']);
      t.equal(await boxOfItsOwn(t.el('try-panel').locator('.try-picker')), '', 'what draws a box around the picker');
      // The hut has two tables, the deposit of policy.md first: Tab goes on to the chip of the half-board rates.
      await tabTo(page, '.try-picker .filter-chip');
      for (let i = 0; i < 10 && !/half-board/i.test(await page.evaluate(() => document.activeElement.textContent)); i++) await page.keyboard.press('Tab');
      t.equal(/half-board/i.test(await page.evaluate(() => document.activeElement.textContent)), true, 'Tab reaches the chip of the half-board rates');
      await page.keyboard.press('Enter');
      await page.locator('#try-row-col-0').waitFor();
      t.equal(await page.locator('#try-input-row').inputValue(), TABLE, 'the address the chip filled');
      const label = await page.evaluate(() => document.querySelector('#try-row-col-0').closest('label').querySelector('span').textContent.trim());
      t.equal(label, 'Category', 'the label of the key field');
      const listed = await page.locator('.try-field .filter-chip').allInnerTexts();
      t.equal(listed.join(','), 'sac-member,non-member,youth,guide', 'the values the table lists, without else');
      const read = lastCall(calls, 'at', 'the read of the table');
      t.equal(JSON.stringify(read.args), JSON.stringify({ address: TABLE }), 'the call that reads the table');
    });

    await t.step('a listed value, typed and sent with Enter, is answered in a sentence with its row marked', async () => {
      await tabTo(page, '#try-row-col-0');
      await page.keyboard.type('youth');
      await page.keyboard.press('Enter');
      await page.locator('[data-region="try.answer"] .answer-line').waitFor();
      const sent = lastCall(calls, 'at', 'the read of the row');
      t.equal(JSON.stringify(sent.args), JSON.stringify({ address: TABLE + '[youth]' }), 'the call of the row');
      t.equal((await page.locator('.answer-line').innerText()).trim(), 'The row youth answers: Rate CHF = 54.', 'the sentence of the answer');
      const marked = await page.locator('[data-region="try.answer"] tr.row-answering').allInnerTexts();
      t.equal(marked.length === 1 && /youth\s+54/.test(marked[0]), true, `the row marked: ${marked.join(' | ')}`);
      const place = await page.evaluate(() => {
        const header = document.querySelector('[data-el="chrome-header"]').getBoundingClientRect();
        const line = document.querySelector('.answer-line').getBoundingClientRect();
        return line.top >= header.bottom && line.bottom <= window.innerHeight;
      });
      t.equal(place, true, 'the sentence of the answer stands between the top bar and the foot of the window');
    });

    await t.step('a value the table does not list gets the row else, and the field keeps what was typed', async () => {
      await page.locator('#try-row-col-0').focus();
      await page.keyboard.press(SELECT_ALL);
      await page.keyboard.type('family');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => /family/.test((document.querySelector('.answer-line') || {}).textContent || ''));
      t.equal((await page.locator('.answer-line').innerText()).trim(), 'The value "family" is not in the table: the row for every other value (else) answers: Rate CHF = 86.', 'the sentence for another value');
      t.equal(await page.locator('#try-row-col-0').inputValue(), 'family', 'the field after the answer');
      await settled(page);
      await oneFilled(t, 'Try after an answer', ['try-btn-run']);
    });
  },
};
