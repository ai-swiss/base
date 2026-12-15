// At 390 px: the health popover and the digest it shows stay inside the window, and the page never scrolls sideways;
// a table wider than its box can be reached and scrolled with the keyboard (a named region in the order of Tab) and
// shows a shade where it is cut.

import { settled, sideways } from './flow.mjs';

export const journey = {
  id: 'narrow',
  title: 'At 390 px: health popover and digest inside the window, overflowing tables reachable and shaded (F1)',
  fixture: 'F1',
  flags: ['--write', '--run'],
  async run(t) {
    const page = t.page;
    await page.setViewportSize({ width: 390, height: 900 });

    await t.step('the health popover and its digest stay inside the window', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-zone-ways');
      t.equal(await sideways(page), 0, 'pixels the Folder scrolls sideways at 390');
      await t.click('health-chip');
      await t.visible('health-popover');
      // The digest is folded under its summary: opened, it must fit the window too.
      await t.el('health-popover').locator('summary').first().click();
      await t.visible('health-digest');
      await settled(page);
      const boxes = await page.evaluate(() => ['health-popover', 'health-digest'].map((id) => {
        const r = document.querySelector(`[data-el="${id}"]`).getBoundingClientRect();
        return { id, left: r.left, right: r.right, width: window.innerWidth };
      }));
      for (const b of boxes) t.equal(b.left >= 0 && b.right <= b.width, true, `${b.id} lies inside the window: ${JSON.stringify(b)}`);
      t.equal(await sideways(page), 0, 'pixels the page scrolls sideways with the popover open');
    });

    await t.step('a table wider than its box is a named region in the order of Tab, with a shade', async () => {
      await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
      await t.visible('thing-text-panel');
      await settled(page);
      const scrolls = await page.evaluate(() => [...document.querySelectorAll('[data-el="thing-text-panel"] .table-scroll')].map((n) => {
        const by = (n.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)).filter(Boolean);
        return {
          over: n.scrollWidth > n.clientWidth + 1,
          tabindex: n.getAttribute('tabindex'),
          role: n.getAttribute('role'),
          named: Boolean((n.getAttribute('aria-label') || '').trim() || by.some((x) => x.textContent.trim())),
          shade: getComputedStyle(n).backgroundImage,
        };
      }));
      const over = scrolls.filter((s) => s.over);
      t.equal(over.length >= 1, true, `the text of group-booking at 390 px has a table wider than its box (${scrolls.length} tables)`);
      for (const s of over) {
        t.equal(s.tabindex === '0' && s.role === 'region' && s.named, true, `an overflowing table is a named region in the order of Tab: ${JSON.stringify(s)}`);
        t.equal(/gradient/.test(s.shade), true, `an overflowing table shows a shade: ${s.shade}`);
      }
      t.equal(await sideways(page), 0, 'pixels the Thing scrolls sideways at 390');
    });
  },
};
