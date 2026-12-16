// The keyboard: the skip link moves the focus into the main region and leaves the address alone; every stop of Tab
// shows where the focus is; the tabs of a thing move with the arrow keys, Home and End and keep the focus through the
// load they cause; a chip pressed with the keyboard keeps the focus; Escape closes the pill legend; the palette keeps
// Tab inside it and its Do group acts on the screen as it stands; in the dark theme no control keeps the light
// background the browser gives a bare button. Each step opens the page it needs, drawn from nothing.

import { hashOf, openAnew, settled } from './flow.mjs';

// The most presses of Tab a round of the Folder may take before the focus comes back to its first stop.
const TAB_ROUND_AT_MOST = 200;

// Presses Tab from where the focus is until it comes back to the first stop, and returns every stop, by its data-el
// or its words, and those that show no ring of focus. A stop shows a ring when, focused, it draws an outline or a
// shadow that it does not draw once the focus has left it: a shadow it always has is no ring.
/** @param {import('playwright-core').Page} page @param {number} max */
async function tabRound(page, max) {
  const stops = [];
  const bare = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const a = /** @type {HTMLElement & { __tabStop?: boolean }} */ (document.activeElement);
      if (!a || a === document.body) return null;
      const name = a.getAttribute('data-el') || a.tagName.toLowerCase() + ':' + (a.textContent || '').trim().slice(0, 30);
      const w = /** @type {any} */ (window);
      if (w.__firstStop === a) return { name, again: true, ring: true };
      w.__firstStop ??= a;
      const look = () => {
        const s = getComputedStyle(a);
        return { outline: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 ? `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}` : '', shadow: s.boxShadow === 'none' ? '' : s.boxShadow };
      };
      const on = look();
      a.blur();
      const off = look();
      a.focus({ preventScroll: true });
      return { name, again: false, ring: (on.outline !== '' && on.outline !== off.outline) || (on.shadow !== '' && on.shadow !== off.shadow) };
    });
    if (stop && stop.again) return { stops, bare, round: true };
    if (stop) {
      stops.push(stop.name);
      if (!stop.ring) bare.push(stop.name);
    }
  }
  return { stops, bare, round: false };
}
const active = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return a ? { el: a.getAttribute('data-el'), tag: a.tagName, id: a.id, text: a.textContent.trim(), href: a.getAttribute('href') } : null;
});

export const journey = {
  id: 'keyboard',
  title: 'Keyboard: skip link, focus ring, thing tabs, chips, legend, palette, dark controls (F1)',
  fixture: 'F1',
  flags: ['--write', '--run'],
  async run(t) {
    const page = t.page;

    await t.step('the skip link moves the focus to the main region and leaves the fragment as it was', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-zone-ways');
      await page.evaluate(() => document.activeElement && document.activeElement.blur());
      await page.keyboard.press('Tab');
      const first = await active(page);
      t.equal(first && first.tag === 'A' && first.href === '#main', true, `the first stop of Tab is the skip link (it is ${JSON.stringify(first)})`);
      const before = await hashOf(page);
      await page.keyboard.press('Enter');
      await settled(page);
      const now = await active(page);
      t.equal(now && now.el === 'main-content' && now.id === 'main', true, `the focus after the skip link is on the main region (it is ${JSON.stringify(now)})`);
      t.equal(await hashOf(page), before, 'the fragment after the skip link');
    });

    await t.step('the check of the ring tells a ring from a shadow a control always has', async () => {
      // A page of two buttons: the first has a shadow focused or not and no outline, the second the ring of the browser.
      const probe = await page.context().newPage();
      try {
        await probe.setContent('<button style="box-shadow: 0 1px 2px #000; outline: none">always</button><button>ringed</button>');
        const { bare, round } = await tabRound(probe, 10);
        t.equal(round, true, 'Tab came back to the first button of the probe');
        t.equal(bare.join(', '), 'button:always', 'the buttons of the probe that the check finds with no ring');
      } finally {
        await probe.close();
      }
    });

    await t.step('every stop of Tab shows a focus ring, all round the Folder', async () => {
      await openAnew(t, 'folder&lang=en&theme=light');
      await t.visible('folder-zone-ways');
      const { stops, bare, round } = await tabRound(page, TAB_ROUND_AT_MOST);
      t.equal(round, true, `Tab came back to its first stop within ${TAB_ROUND_AT_MOST} presses (${stops.length} stops seen)`);
      t.equal(new Set(stops).size >= 15, true, `Tab reached ${new Set(stops).size} controls of the Folder, fewer than it draws`);
      t.equal(bare.join(', '), '', 'stops of Tab whose outline and shadow are the same focused or not');
    });

    await t.step('the tabs of a thing move with the arrow keys, Home and End, and the tab reached keeps the focus', async () => {
      await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
      await t.visible('thing-text-panel');
      await t.el('thing-tab-text').focus();
      const moves = [['ArrowRight', 'thing-tab-delivery', 'delivery'], ['End', 'thing-tab-facts', 'facts'], ['ArrowRight', 'thing-tab-text', 'text'], ['ArrowLeft', 'thing-tab-facts', 'facts'], ['Home', 'thing-tab-text', 'text']];
      for (const [key, id, tab] of moves) {
        await page.keyboard.press(key);
        await page.waitForFunction((tab) => new RegExp('[#&]tab=' + tab + '(&|$)').test(location.hash), tab, { timeout: 5000 });
        await t.visible(id);
        await settled(page);
        const now = await active(page);
        t.equal(now && now.el, id, `after ${key}, the tab with the focus`);
        t.equal(await t.el(id).getAttribute('aria-selected'), 'true', `after ${key}, ${id} is selected`);
        t.equal(await t.el('thing-tabs').locator('[role="tab"][tabindex="0"]').count(), 1, `after ${key}, tabs in the order of Tab`);
      }
    });

    await t.step('a chip pressed with the keyboard keeps the focus', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-kinds-list');
      const chip = t.el('folder-kinds-list').locator('button[aria-pressed="false"]').first();
      const label = (await chip.innerText()).trim();
      await chip.focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => /[#&]kinds=/.test(location.hash), null, { timeout: 5000 });
      await settled(page);
      const now = await page.evaluate(() => {
        const a = document.activeElement;
        return { inList: Boolean(a && a.closest('[data-el="folder-kinds-list"]')), text: a ? a.textContent.trim() : '', pressed: a ? a.getAttribute('aria-pressed') : null };
      });
      t.equal(now.inList && now.text === label && now.pressed === 'true', true, `the chip ${label} pressed with Enter has the focus (focus: ${JSON.stringify(now)})`);
    });

    await t.step('Escape closes the pill legend and takes legend out of the fragment', async () => {
      await openAnew(t, 'folder&lang=en&theme=light');
      await t.click('pill-legend-trigger');
      await t.visible('pill-legend-panel');
      t.equal(await t.el('pill-legend-trigger').getAttribute('aria-expanded'), 'true', 'the trigger of an open legend');
      t.equal(await t.el('pill-legend-trigger').getAttribute('aria-controls'), await t.el('pill-legend-panel').getAttribute('id'), 'the trigger names the panel it opened');
      await page.keyboard.press('Escape');
      await t.gone('pill-legend-panel');
      t.equal(/[#&]show=[^&]*legend/.test(await hashOf(page)), false, 'the fragment still shows the legend');
      t.equal(await t.el('pill-legend-trigger').getAttribute('aria-expanded'), 'false', 'the trigger of a closed legend');
    });

    await t.step('the palette keeps Tab and Shift-Tab inside it', async () => {
      await openAnew(t, 'folder&lang=en&theme=light');
      await t.click('btn-palette');
      await t.visible('palette-dialog');
      const inside = () => page.evaluate(() => Boolean(document.activeElement && document.activeElement.closest('[data-el="palette-dialog"]')));
      t.equal(await inside(), true, 'the focus when the palette opens');
      for (const key of ['Tab', 'Shift+Tab']) {
        for (let i = 0; i < 6; i++) {
          await page.keyboard.press(key);
          t.equal(await inside(), true, `the focus after ${i + 1} x ${key} in the palette`);
        }
      }
      await page.keyboard.press('Escape');
      await t.gone('palette-dialog');
    });

    await t.step('a Do action of the palette acts on the screen as it stands after a redraw', async () => {
      await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
      await t.visible('thing-text-panel');
      await t.click('thing-tab-facts');
      await t.visible('thing-facts-panel');
      await t.click('btn-palette');
      await t.visible('palette-input');
      await t.el('palette-input').fill('Add feedback');
      await t.visible('palette-option');
      await page.keyboard.press('Enter');
      await t.gone('palette-dialog');
      await t.visible('thing-feedback-form');
    });

    await t.step('in the dark theme no control keeps the background the browser gives a bare button', async () => {
      await t.open('folder&lang=en&theme=dark');
      await t.visible('folder-zone-ways');
      const native = await page.evaluate(() => {
        const probe = document.createElement('button');
        probe.style.all = 'revert';
        document.body.appendChild(probe);
        const bare = getComputedStyle(probe).backgroundColor;
        probe.remove();
        const out = [];
        let checked = 0;
        for (const n of document.querySelectorAll('button, select, input:not([type="checkbox"]):not([type="radio"]), textarea')) {
          // Drawn in a box, a control of position: fixed included.
          if (n.getClientRects().length === 0) continue;
          checked++;
          if (getComputedStyle(n).backgroundColor === bare) out.push(n.getAttribute('data-el') || n.tagName.toLowerCase() + ':' + n.textContent.trim().slice(0, 30));
        }
        return { bare, out, checked };
      });
      t.equal(native.checked >= 15, true, `the dark Folder showed ${native.checked} controls, fewer than it draws`);
      t.equal(native.out.join(', '), '', `controls drawn with the native background ${native.bare} in the dark theme`);
    });
  },
};
