// Try: a help note opens under its heading and leaves the heading as wide as it was; an example of a tool sent from
// its thing fills the inputs of Try with its values; the table of the declared examples shows the verdict right after
// the example; and at 390 px the title of an answer lands between the top bar and the foot of the window.

import { openAnew, settled } from './flow.mjs';

// The heading of the row that holds the open help button, and the note it opened.
const helpGeometry = (page) => page.evaluate(() => {
  const btn = document.querySelector('[data-el="try-panel"] button[aria-expanded][aria-controls^="help-tip-note-"]');
  if (!btn) return null;
  // The help button stands in its own wrapper, `help-tip-wrap` (ui/studio/src/components/help-tip.js), beside the
  // heading it helps with.
  const row = btn.closest('.help-tip-wrap').parentElement;
  const heading = [...row.children].find((c) => /^H[1-6]$/.test(c.tagName)) || row.firstElementChild;
  const note = document.getElementById(btn.getAttribute('aria-controls'));
  const h = heading.getBoundingClientRect();
  const n = note.getBoundingClientRect();
  return { headingWidth: h.width, headingBottom: h.bottom, noteTop: n.top, noteHidden: note.hidden, noteRight: n.right, innerWidth: window.innerWidth, btn: btn.getAttribute('aria-label') };
});

// A mode of Try chosen as a person does: under 1024 px the modes are folded behind one button, opened first.
async function pickMode(t, id) {
  if (await t.el('try-rail-toggle').isVisible()) await t.click('try-rail-toggle');
  await t.click(id);
}

export const journey = {
  id: 'try',
  title: 'Try: help note under its heading, tool example prefill, verdict after example, answer in view at 390 (F1)',
  fixture: 'F1',
  flags: ['--write', '--run'],
  async run(t) {
    const page = t.page;

    for (const width of [1280, 390]) {
      await t.step(`at ${width} px, the help note opens under its heading and leaves the heading as wide as it was`, async () => {
        await page.setViewportSize({ width, height: 900 });
        // A page drawn from nothing, so that no note is left open by the width before.
        await openAnew(t, 'try&lang=en&theme=light');
        await t.visible('try-panel');
        await pickMode(t, 'try-nav-walk');
        await settled(page);
        const closed = await helpGeometry(page);
        t.equal(Boolean(closed), true, 'Try, Walk a way of working, has a help button');
        t.equal(closed.btn, 'Help: walk', 'the name of the help button');
        await t.el('try-panel').getByRole('button', { name: 'Help: walk' }).first().click();
        await settled(page);
        const open = await helpGeometry(page);
        t.equal(open.noteHidden, false, 'the note after a click on Help');
        t.equal(open.noteTop >= open.headingBottom - 0.5, true, `the note stands under its heading (note top ${open.noteTop}, heading bottom ${open.headingBottom})`);
        t.equal(Math.abs(open.headingWidth - closed.headingWidth) <= 1, true, `the heading is as wide with the note open (${closed.headingWidth} then ${open.headingWidth})`);
        t.equal(open.noteRight <= open.innerWidth, true, 'the note stays inside the window');
      });
    }

    await t.step('an example of a tool sent from its thing fills the inputs of Try with its values', async () => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await t.open('thing&at=reception/pricing-tools%23tool-calc-stay&tab=delivery&lang=en&theme=light');
      await t.visible('thing-tab-delivery');
      const row = t.el('main-content').locator('tr', { has: page.getByRole('button', { name: 'Try this', exact: true }) }).first();
      await row.waitFor({ state: 'visible', timeout: 10000 });
      const values = (await row.locator('td').first().innerText()).split(', ').map((v) => v.trim());
      t.equal(values.length >= 2, true, `the first example of calc-stay has its values: ${values.join(', ')}`);
      await row.getByRole('button', { name: 'Try this', exact: true }).click();
      await t.visible('try-panel');
      await page.waitForFunction(() => /^#try(&|$)/.test(location.hash), null, { timeout: 5000 });
      const field = t.el('try-panel').locator('input[id^="try-tool-arg-"]');
      await field.first().waitFor({ state: 'visible', timeout: 10000 });
      const filled = await field.evaluateAll((ns) => ns.map((n) => n.value));
      t.equal(filled.slice(0, values.length).join(', '), values.join(', '), 'the inputs of Try after Try this');
    });

    await t.step('the table of the declared examples shows the verdict right after the example', async () => {
      await t.open('try&lang=en&theme=light');
      await t.click('try-nav-examples');
      await t.click('try-btn-run');
      const head = t.el('try-panel').locator('table thead tr').first();
      await head.waitFor({ state: 'visible', timeout: 15000 });
      const cols = (await head.locator('th').allInnerTexts()).map((s) => s.trim());
      t.equal(cols.slice(0, 2).join(', '), 'Example, Verdict', `the first columns of the result of the examples: ${cols.join(', ')}`);
    });

    await t.step('at 390 px the title of an answer stands between the top bar and the foot of the window', async () => {
      await page.setViewportSize({ width: 390, height: 900 });
      await t.open('try&lang=en&theme=light');
      await pickMode(t, 'try-nav-walk');
      await t.el('try-panel').getByRole('button', { name: 'Check seasonal maintenance items' }).first().click();
      await page.waitForFunction(() => {
        const host = document.querySelector("[data-region='try.answer']");
        return Boolean(host && host.firstElementChild);
      }, null, { timeout: 15000 });
      await settled(page);
      const place = await page.evaluate(() => {
        const answer = document.querySelector("[data-region='try.answer']").firstElementChild;
        const title = answer.querySelector('h1, h2, h3') || answer.firstElementChild || answer;
        const header = document.querySelector('[data-el="chrome-header"]').getBoundingClientRect();
        const r = title.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, headerBottom: Math.max(0, header.bottom), height: window.innerHeight, text: title.textContent.trim().slice(0, 60) };
      });
      t.equal(place.top >= place.headerBottom - 0.5 && place.bottom <= place.height, true, `the title of the answer is in view under the top bar: ${JSON.stringify(place)}`);
    });
  },
};
