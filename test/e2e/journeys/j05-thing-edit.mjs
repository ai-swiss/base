// J05. Reading and editing a thing, by the keyboard alone for the edit (F1, --write): the readable view draws a
// reference as a link that opens its thing, and leaves out the heading the title already says; `Edit` puts the
// field where the reader stood, with the focus in it; Escape asks before it drops what was typed; Ctrl-Enter opens
// the difference before anything is written; Write writes exactly the line typed. One filled button at most at
// every step. Then a cell of a table, marked as one that is edited in place, and kept in the active change.

import { TO_END, byEl, changeCount, hashOf, oneFilled, readAfterWrite, settled, snapshotFolder, tabTo, watchCalls } from './flow.mjs';

const LINE = 'Confirm the number of vegetarian meals.';
// What a cell of a grid draws under its value: the line (its kind, and how far its colour stands from the ground
// under the cell, as a contrast ratio), or `none`. `cell` is the element that holds the value: the button of a cell
// that is edited in place, the td of a cell that is not.
const underValue = (page, selector) => page.locator(selector).first().evaluate((cell) => {
  const rgb = (c) => {
    const m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(c);
    if (!m) throw new Error(`a colour that is not rgb(): ${c}`);
    return { v: m.slice(1, 4).map(Number), a: m[4] === undefined ? 1 : Number(m[4]) };
  };
  const lum = (v) => v.map((x) => x / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0);
  const cs = getComputedStyle(cell);
  if (cs.textDecorationLine === 'none') return { line: 'none', contrast: 0 };
  let ground = null;
  for (let n = cell; n && !ground; n = n.parentElement) {
    const bg = rgb(getComputedStyle(n).backgroundColor);
    if (bg.a === 1) ground = bg.v;
    else if (bg.a !== 0) throw new Error(`a ground that is half clear under the cell: ${getComputedStyle(n).backgroundColor}`);
  }
  const ink = rgb(cs.textDecorationColor);
  if (ink.a !== 1 || !ground) return { line: `${cs.textDecorationLine} ${cs.textDecorationStyle}`, contrast: 0 };
  const [hi, lo] = [lum(ink.v), lum(ground)].sort((a, b) => b - a);
  return { line: `${cs.textDecorationLine} ${cs.textDecorationStyle}`, contrast: (hi + 0.05) / (lo + 0.05) };
});

const focusEl = (page) => page.evaluate(() => (document.activeElement ? document.activeElement.getAttribute('data-el') : null));

export const journey = {
  id: 'J05',
  title: 'J05 Thing: readable references, edit in place by keyboard, Escape asks, diff before writing, one filled button (F1)',
  fixture: 'F1',
  flags: ['--write', '--run'],
  async run(t) {
    const page = t.page;
    const folder = snapshotFolder(t.folder);
    const calls = watchCalls(page);
    try {
      await t.step('the readable view says the title once, shows the address once, and draws no filled button', async () => {
        await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
        await t.visible('thing-text-panel');
        const titles = await page.evaluate(() => [...document.querySelectorAll('[data-el="main-content"] h1, [data-el="thing-text-panel"] .readable-sheet :is(h1, h2, h3, h4)')].map((h) => h.textContent.trim()));
        t.equal(titles.filter((x) => x === 'Group booking').length, 1, `the title of the thing on its page: ${titles.join(' | ')}`);
        const main = await t.el('main-content').innerText();
        t.equal(main.split('reception/group-booking').length - 1, 1, 'times the address of the thing is written on its page');
        t.equal(await t.el('thing-actions').count(), 0, 'a second row of actions under the panel');
        await oneFilled(t, 'a thing at rest', []);
        t.equal(await t.el('thing-view-readable').getAttribute('aria-pressed'), 'true', 'the readable view is the one shown first');
        t.equal(((await t.el('thing-view-readable').innerText()) + '|' + (await t.el('thing-view-source').innerText())).trim(), 'Readable|Source', 'the two views');
      });

      await t.step('a reference of the readable view is a link that opens its thing', async () => {
        const link = t.el('thing-text-panel').locator('.readable-sheet a.doc-link', { hasText: 'Prices' }).first();
        t.equal(await link.count(), 1, 'the reference Prices is a link in the readable view');
        await link.click();
        await page.waitForFunction(() => (document.querySelector('[data-el="main-content"] h1') || {}).textContent === 'Half-board rates');
        t.equal(/at=reception\/prices\.md%23half-board-rates/.test(await hashOf(page)), true, `the fragment after the reference: ${await hashOf(page)}`);
        await page.goBack();
        await t.visible('thing-text-panel');
      });

      await t.step('Edit, reached by Tab, puts the field in the place of the reader with the focus in it', async () => {
        await page.evaluate(() => document.activeElement && document.activeElement.blur());
        await tabTo(page, byEl('thing-btn-edit'));
        await page.keyboard.press('Enter');
        await t.visible('thing-edit-field');
        t.equal(await focusEl(page), 'thing-edit-field', 'the focus after Edit');
        t.equal(await t.el('thing-view-readable').count(), 0, 'Readable | Source while the text is edited');
        t.equal(await t.el('thing-edit-field').evaluate((n) => Boolean(n.closest('[data-el="thing-text-panel"]'))), true, 'the field stands in the panel of the text');
        t.equal(await t.el('thing-edit-preview').isDisabled(), true, 'Preview change with nothing typed');
        t.equal((await t.el('thing-edit-field').inputValue()).startsWith('### Group booking\n'), true, 'the field holds the source of the thing');
      });

      await t.step('Escape with nothing typed puts the reader back and stages nothing', async () => {
        await page.keyboard.press('Escape');
        await t.gone('thing-edit-field');
        await t.visible('thing-view-readable');
        t.equal(await focusEl(page), 'thing-btn-edit', 'the focus after Escape');
        t.equal(await t.el('thing-draft-bar').count(), 0, 'a draft after Escape');
        await page.keyboard.press('Enter');
        await t.visible('thing-edit-field');
      });

      await t.step('Escape with a line typed asks first, and the answer that keeps has the focus', async () => {
        await page.keyboard.press(TO_END);
        await page.keyboard.type('\n4. ' + LINE);
        await settled(page);
        t.equal(await t.el('thing-edit-preview').isDisabled(), false, 'Preview change once the text differs');
        await oneFilled(t, 'a thing whose text is edited', ['thing-edit-preview']);
        await page.keyboard.press('Escape');
        await t.visible('ask-dialog');
        await page.waitForFunction(() => document.activeElement && document.activeElement.getAttribute('data-el') === 'ask-dialog-keep');
        await page.keyboard.press('Enter');
        await t.gone('ask-dialog');
        t.equal((await t.el('thing-edit-field').inputValue()).includes(LINE), true, 'what was typed, after Keep editing');
      });

      await t.step('Ctrl-Enter opens the difference, and nothing is written yet', async () => {
        await t.el('thing-edit-field').focus();
        await page.keyboard.press('Control+Enter');
        await t.visible('confirm-sheet');
        const preview = calls.filter((c) => c.name === 'change').pop();
        t.equal(JSON.stringify(preview.args).includes(LINE), true, 'the preview carries the line typed');
        t.equal(calls.some((c) => c.name === 'keep'), false, 'a write before the person confirmed');
        const sheet = await t.el('confirm-sheet').innerText();
        t.equal(sheet.includes('reception/AGENTS.md') && sheet.includes(LINE), true, 'the sheet names the file and shows the line added');
        t.equal(folder.read('reception/AGENTS.md').includes(LINE), false, 'the file before Write');
        t.equal(await t.el('confirm-sheet').locator('.btn-primary').count(), 1, 'filled buttons in the sheet');
      });

      await t.step('Write, reached by Tab, writes the line and nothing else, and the reader shows it', async () => {
        const before = folder.read('reception/AGENTS.md');
        // Focus starts on the diff: Enter while on the diff writes nothing; once tabbed to Write, Enter activates it.
        await page.keyboard.press('Enter');
        await settled(page);
        t.equal(calls.some((c) => c.name === 'keep'), false, 'a write after Enter on the diff');
        await tabTo(page, byEl('confirm-btn-write'), 30);
        const reread = readAfterWrite(page);
        await page.keyboard.press('Enter');
        await t.gone('confirm-sheet');
        await t.visible('banner-write-ack');
        t.equal((await t.el('banner-write-ack').innerText()).includes('reception/AGENTS.md'), true, 'write receipt names file');
        await reread;
        const after = folder.read('reception/AGENTS.md');
        const added = after.split('\n').filter((l) => !before.split('\n').includes(l));
        t.equal(added.join('|'), '4. ' + LINE, 'the lines the write added');
        t.equal(after.split('\n').length, before.split('\n').length + 1, 'lines of the file after the write');
        await t.visible('thing-view-readable');
        t.equal((await t.el('thing-text-panel').innerText()).includes(LINE), true, 'the reader shows the line written');
        await oneFilled(t, 'the thing after the write', []);
      });

      await t.step('a text of information stands in its frame, and the source view numbers its lines', async () => {
        await t.open('thing&at=policy.md&tab=text&lang=en&theme=light');
        await t.visible('thing-info-frame');
        await t.click('thing-view-source');
        await settled(page);
        t.equal(await t.el('thing-text-panel').locator('.numbered-line').count() > 3, true, 'numbered lines in the source view');
      });

      await t.step('a cell that is edited in place is told from one that is not by a line under its value, in both themes', async () => {
        for (const theme of ['light', 'dark']) {
          // The grid of Try is the same table, read only: its cells are the plain ones.
          await t.open(`try&lang=en&theme=${theme}`);
          await t.visible('try-panel');
          await t.click('try-nav-row');
          // The hut has two tables; the row of `youth` is one of the half-board rates.
          const halfBoard = page.locator('.try-picker .filter-chip', { hasText: /half-board/i }).first();
          await halfBoard.waitFor({ state: 'visible', timeout: 10000 });
          await halfBoard.click();
          await page.locator('#try-row-col-0').waitFor({ state: 'visible', timeout: 10000 });
          await page.locator('#try-row-col-0').fill('youth');
          await page.keyboard.press('Enter');
          await page.locator('[data-region="try.answer"] [data-el="thing-table-grid"] tbody td').first().waitFor();
          const plain = await underValue(page, '[data-region="try.answer"] [data-el="thing-table-grid"] tbody td');
          await t.open(`thing&at=reception/prices.md%23half-board-rates&tab=delivery&lang=en&theme=${theme}`);
          await t.visible('thing-table-grid');
          const edited = await underValue(page, '[data-el="thing-table-grid"] button.cell-btn');
          t.equal(plain.line, 'none', `the line under the value of a cell that is not edited in place, ${theme} theme`);
          t.equal(edited.line !== 'none', true, `a cell edited in place draws under its value what a plain cell draws (${plain.line}), ${theme} theme: no mark tells it apart`);
          // 3:1 is what WCAG 1.4.11 asks of the mark that tells a control.
          t.equal(edited.contrast >= 3, true, `the line under an editable value against its ground, ${theme} theme: ${edited.contrast.toFixed(2)}:1, under 3:1`);
        }
      });

      await t.step('a cell of a table is edited in place and kept in the active change, whose bar holds the filled button', async () => {
        await t.open('thing&at=reception/prices.md%23half-board-rates&tab=delivery&lang=en&theme=light');
        await t.visible('thing-table-grid');
        await t.el('thing-table-grid').locator('button.cell-btn', { hasText: '54' }).click();
        await page.locator('#thing-cell-edit').fill('56');
        await page.keyboard.press('Enter');
        await t.visible('confirm-sheet');
        const row = calls.filter((c) => c.name === 'change').pop();
        t.equal(JSON.stringify(row.args).includes('56'), true, 'the preview of the row carries the new value');
        await t.click('confirm-btn-batch');
        await t.gone('confirm-sheet');
        await t.visible('thing-draft-bar');
        await oneFilled(t, 'a thing with an edit kept', ['thing-btn-preview-change']);
        await changeCount(page, 1);
      });
    } finally {
      folder.restore();
    }
  },
};
