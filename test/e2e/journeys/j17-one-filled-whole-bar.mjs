// J17. Two laws of the look, held on the drawn page of a folder with a view, two extension tabs, a drawer
// extension and a store of runs.
//
// One filled control: on every screen, among the controls a person sees (inside the dialog when one is open), at
// most one is filled with the ink of an action. A chip or a segment that is on has the tint of a selection, an
// ink edge and ink text at weight 600.
//
// A whole bar: at 1024, 1280 and 1440 px, with the drawer docked or not, in English and in French, no element of
// the top bar is cut, lies outside the bar or stands over its neighbour; the tabs the bar has no room for stand
// in the menu More, and a tab chosen there comes back into the bar as the screen shown.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { filledControls, lookBreaches } from '../lib/invariants.mjs';
import { LOOK_PAGES } from '../lib/look-pages.mjs';
import { PALETTE_KEY, settled, sideways } from './flow.mjs';

// The configuration of the rich fixture with a second extension tab, written beside it.
export function twoTabsConfig(f) {
  const config = JSON.parse(readFileSync(f.F4config, 'utf8'));
  const first = config.studio_extensions.find((e) => e.slot === 'top-tab');
  if (!first) throw new Error(`${f.F4config}: no extension of the slot top-tab to copy; buildF4 in test/e2e/fixtures.mjs must declare one in studio_extensions.`);
  config.studio_extensions.push({ ...first, id: 'probe-tab-2', label: 'Second probe' });
  const file = join(dirname(f.F4config), 'two-extension-tabs.config.json');
  writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
  return file;
}

// What is wrong with the top bar as drawn, one fault each: an element outside the bar (`outside`), an element that
// holds more than its own box shows (`overflow`, with `holds` and `shows` in px), an element cut by a box around it
// (`cut`, by `other`), two parts of the bar over one another (`over`, `part` over `other`). `barSentence` says one.
/** @param {import('playwright-core').Page} page @returns {Promise<Array<{ kind: 'outside' | 'overflow' | 'cut' | 'over', part: string, other?: string, holds?: number, shows?: number }>>} */
export const barFaults = (page) => page.evaluate(() => {
  const bar = document.querySelector('[data-el="chrome-header"] .chrome-bar');
  const name = (n) => n.getAttribute('data-el') || (typeof n.className === 'string' && n.className) || n.tagName.toLowerCase();
  const drawn = (n) => n.getClientRects().length > 0 && n.getBoundingClientRect().width > 1;
  const edge = bar.getBoundingClientRect();
  const faults = [];
  for (const n of bar.querySelectorAll('*')) {
    // A panel opens under the bar, and the lines of an icon are drawn inside its box.
    if (!drawn(n) || n.closest('.popover-panel') || (n.closest('svg') && n.tagName.toLowerCase() !== 'svg')) continue;
    const r = n.getBoundingClientRect();
    if (r.left < edge.left - 0.5 || r.right > edge.right + 0.5) faults.push({ kind: 'outside', part: name(n) });
    if (getComputedStyle(n).overflowX !== 'visible' && n.scrollWidth > n.clientWidth + 1) faults.push({ kind: 'overflow', part: name(n), holds: n.scrollWidth, shows: n.clientWidth });
    for (let p = n.parentElement; p && p !== bar; p = p.parentElement) {
      if (getComputedStyle(p).overflowX === 'visible') continue;
      const box = p.getBoundingClientRect();
      if (r.left < box.left - 0.5 || r.right > box.right + 0.5) faults.push({ kind: 'cut', part: name(n), other: name(p) });
    }
  }
  const parts = [...bar.children].filter(drawn).map((n) => ({ n, r: n.getBoundingClientRect() })).sort((a, b) => a.r.left - b.r.left);
  for (let i = 1; i < parts.length; i++) {
    if (parts[i - 1].r.right > parts[i].r.left + 0.5) faults.push({ kind: 'over', part: name(parts[i - 1].n), other: name(parts[i].n) });
  }
  return faults;
});

// One fault of the bar as a sentence.
/** @param {{ kind: string, part: string, other?: string, holds?: number, shows?: number }} f */
export function barSentence(f) {
  if (f.kind === 'outside') return `${f.part} lies outside the bar`;
  if (f.kind === 'overflow') return `${f.part} holds ${f.holds} px in ${f.shows} px`;
  if (f.kind === 'cut') return `${f.part} is cut by ${f.other}`;
  return `${f.part} stands over ${f.other}`;
}

/** @param {import('playwright-core').Page} page */
const barSays = async (page) => (await barFaults(page)).map(barSentence).join('; ');

const tabsIn = (page, selector) => page.evaluate((sel) => [...document.querySelectorAll(`${sel} [data-tab]`)].map((n) => n.textContent.trim()), selector);

// The look of a choice that is on, as the page computes it, against the tokens read on the same element.
const chosenLook = (page, selector) => page.evaluate((sel) => {
  const node = document.querySelector(sel);
  if (!node) return null;
  const s = getComputedStyle(node);
  const got = { fill: s.backgroundColor, edge: s.borderTopColor, text: s.color, weight: s.fontWeight };
  const probe = document.createElement('span');
  node.appendChild(probe);
  const token = (v) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
  const want = { fill: token('--selected'), edge: token('--ink'), text: token('--ink'), weight: '600' };
  probe.remove();
  return { got, want };
}, selector);

export const journey = {
  id: 'J17',
  title: 'J17 One filled control on every screen, a chosen chip or segment tinted, and a top bar that cuts nothing with two extension tabs at 1024, 1280 and 1440 px (R, F4 configuration)',
  fixture: 'Rfolder',
  flags: (f) => ['--write', '--run', '--runs', f.R],
  globals: (f) => ['--config', twoTabsConfig(f)],
  timeoutMs: 240000,
  async run(t) {
    const page = t.page;
    const way = 'thing&at=reception/group-booking';
    const answer = () => page.locator('[data-region="try.answer"] > *').first().waitFor({ timeout: 10000 });

    const oneFilledAtMost = async (where) => {
      await settled(page);
      const filled = await filledControls(page);
      t.equal(filled.length <= 1, true, `controls filled with ink on ${where}: ${filled.join(', ')}`);
    };
    const chosen = async (selector, what) => {
      const look = await chosenLook(page, selector);
      t.equal(look !== null, true, `${what}: nothing matches ${selector}`);
      t.equal(JSON.stringify(look.got), JSON.stringify(look.want), `the look of ${what}`);
    };

    await t.step('Folder: a kind chosen in the filter is tinted, and nothing is filled', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-zone-all');
      await page.locator('.filter-chip[aria-pressed="false"]').first().click();
      await page.locator('.filter-chip[aria-pressed="true"]').first().waitFor();
      await settled(page);
      await chosen('.filter-chip[aria-pressed="true"]', 'a chosen chip of the Folder');
      await chosen('.segmented .seg-btn[aria-pressed="true"]', 'the chosen segment of the Folder');
      await oneFilledAtMost('the Folder with a chip chosen');
    });

    await t.step('the menu More, with its chosen language and theme, fills nothing', async () => {
      await t.click('chrome-menu-btn');
      await t.visible('chrome-menu');
      await chosen('[data-el="lang-btn-en"]', 'the segment of the language shown');
      await oneFilledAtMost('the menu More');
      await page.keyboard.press('Escape');
      await t.open('folder&lang=en&theme=dark');
      await t.visible('folder-zone-all');
      await t.click('chrome-menu-btn');
      await t.visible('chrome-menu');
      await chosen('[data-el="theme-btn-dark"]', 'the segment of the dark theme, in the dark theme');
      await oneFilledAtMost('the menu More in the dark theme');
      await page.keyboard.press('Escape');
    });

    await t.step('Thing: Readable is tinted; in the editor Preview change is the one filled control, and Write in the sheet', async () => {
      await t.open(`${way}&tab=text&lang=en&theme=light`);
      await t.visible('thing-text-panel');
      await chosen('[data-el="thing-text-panel"] .seg-btn[aria-pressed="true"]', 'the segment Readable');
      await oneFilledAtMost('a Thing');
      await t.click('thing-btn-add-feedback');
      await t.visible('thing-feedback-form');
      await oneFilledAtMost('a Thing with the feedback form');
      await t.open(`${way}&tab=facts&lang=en&theme=light`);
      await t.visible('thing-facts-panel');
      await oneFilledAtMost('the details of a Thing');
      await t.open(`${way}&tab=text&lang=en&theme=light`);
      await t.visible('thing-text-panel');
      await t.click('thing-btn-edit');
      await page.locator('#thing-edit-text').pressSequentially('A line typed. ');
      await oneFilledAtMost('a Thing in the editor');
      await page.keyboard.press('Control+Enter');
      await t.visible('confirm-sheet');
      await oneFilledAtMost('the sheet of a change');
      // The sheet closes without writing, then the test draft is discarded cleanly (drafts are kept across navigation).
      await page.keyboard.press('Escape');
      await t.gone('confirm-sheet');
      await t.click('thing-edit-cancel');
      await t.visible('ask-dialog');
      await t.click('ask-dialog-yes');
      await t.gone('ask-dialog');
      await settled(page);
    });

    await t.step('Try: the chosen table and value are tinted beside the one filled button, in each mode', async () => {
      await t.open('try&lang=en&theme=light');
      await t.visible('try-panel');
      await oneFilledAtMost('Try, on opening');
      await t.click('try-nav-row');
      await page.locator('#try-input-row').waitFor();
      await page.locator('.try-picker button').first().click();
      await page.locator('#try-row-col-0').waitFor();
      await page.locator('.try-field .filter-chip').first().click();
      await t.click('try-btn-run');
      await answer();
      await chosen('.try-field .filter-chip[aria-pressed="true"]', 'the chosen value of a key column');
      await oneFilledAtMost('Try, check a table row');
      await t.click('try-nav-tool');
      await page.locator('#try-input-tool').fill('reception/pricing-tools#tool-calc-stay');
      await page.locator('#try-tool-arg-0').waitFor();
      await oneFilledAtMost('Try, run a tool');
      await t.click('try-nav-words');
      await page.locator('#try-input-words').fill('group deposit school');
      await page.keyboard.press('Enter');
      await answer();
      await oneFilledAtMost('Try, search by words');
      await t.click('try-nav-examples');
      await t.click('try-btn-run');
      await answer();
      await oneFilledAtMost('Try, the declared examples');
    });

    await t.step('Runs, Changes, Docs, a view, an extension tab and the palette fill one control at most', async () => {
      await t.open('runs&lang=en&theme=light');
      await t.visible('runs-list');
      await page.locator('.filter-chip[aria-pressed="false"]').first().click();
      await page.locator('.filter-chip[aria-pressed="true"]').first().waitFor();
      await chosen('.filter-chip[aria-pressed="true"]', 'the chosen revision of the Runs');
      await oneFilledAtMost('the Runs with a revision chosen');
      for (const [fragment, ready] of [['change', 'change-edits-section'], ['docs', 'docs-screen'], ['folder&view=rules-and-ways', 'view-table-root'], ['folder&ext=probe-tab-2', 'ext-frame-iframe']]) {
        await t.open(`${fragment}&lang=en&theme=light`);
        await t.visible(ready);
        await oneFilledAtMost(fragment);
      }
      await page.keyboard.press(PALETTE_KEY);
      await t.visible('palette-input');
      await t.el('palette-input').fill('dep');
      await oneFilledAtMost('the palette');
      await page.keyboard.press('Escape');
    });

    for (const width of [1024, 1280, 1440]) {
      for (const lang of ['en', 'fr']) {
        await t.step(`at ${width} px in ${lang} the bar cuts nothing, with the drawer docked or not, and More holds the tabs that are not in the bar`, async () => {
          await page.setViewportSize({ width, height: 900 });
          await t.open(`${way}&tab=text&lang=${lang}&theme=light`);
          await t.visible('thing-text-panel');
          await page.evaluate(() => document.fonts.ready);
          await settled(page);
          t.equal(await barSays(page), '', `faults of the bar at ${width} px in ${lang}`);
          await t.click('thing-btn-ext-drawer');
          await t.visible('thing-ext-drawer');
          await settled(page);
          t.equal(await barSays(page), '', `faults of the bar at ${width} px in ${lang} with the drawer docked`);
          t.equal(await sideways(page), 0, `pixels the page scrolls sideways at ${width} px in ${lang}`);

          const inBar = await tabsIn(page, '[data-el="chrome-nav"]');
          await t.click('chrome-menu-btn');
          await t.visible('chrome-menu');
          await settled(page);
          const inMenu = await tabsIn(page, '[data-el="chrome-menu"]');
          // Every screen (Runs is offered), the view and both extensions: each tab stands once, in the bar or in More.
          t.equal(inBar.length + inMenu.length, 8, `tabs in the bar (${inBar.join(', ')}) and in More (${inMenu.join(', ')})`);
          t.equal(new Set([...inBar, ...inMenu]).size, 8, 'each tab stands once');
          t.equal(await barSays(page), '', `faults of the bar at ${width} px in ${lang} with More open`);
          await page.keyboard.press('Escape');
          await t.gone('chrome-menu');
          await page.keyboard.press('Escape');
          await t.gone('thing-ext-drawer');
        });
      }
    }

    // The room of the tabs is a fraction of a pixel, so a bar can be whole at one width and cut at the next: every
    // width of a range over which tabs leave the bar is drawn.
    await t.step('at each width from 1024 to 1280 px the bar cuts nothing', async () => {
      await t.open('folder&lang=fr&theme=light');
      await t.visible('folder-zone-all');
      await page.evaluate(() => document.fonts.ready);
      const cut = [];
      for (let width = 1024; width <= 1280; width++) {
        await page.setViewportSize({ width, height: 900 });
        await settled(page);
        const said = await barSays(page);
        if (said) cut.push(`${width} px: ${said}`);
      }
      t.equal(cut.join('; '), '', 'faults of the bar by width');
    });

    await t.step('at 1024 px a tab chosen in More opens its screen and comes back into the bar as the screen shown', async () => {
      await page.setViewportSize({ width: 1024, height: 900 });
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-zone-all');
      await settled(page);
      await t.click('chrome-menu-btn');
      await t.visible('chrome-menu');
      const held = page.locator('[data-el="chrome-menu"] [data-tab]', { hasText: 'Second probe' });
      t.equal(await held.count(), 1, 'the tab Second probe in More at 1024 px');
      await held.click();
      await t.visible('ext-frame-iframe');
      await t.gone('chrome-menu');
      await settled(page);
      const current = await page.evaluate(() => [...document.querySelectorAll('[data-el="chrome-nav"] [data-tab][aria-current="page"]')].map((n) => n.textContent.trim()).join(', '));
      t.equal(current, 'Second probe', 'the tab of the screen shown, in the bar');
      t.equal(await barSays(page), '', 'faults of the bar once the tab came back');
      await page.setViewportSize({ width: 1280, height: 900 });
    });

    // The rules of the look held on every screen (lookBreaches of lib/invariants.mjs), each on a page that breaks it
    // once, and none on a sound page; Studio is opened again before the step ends, so that the step is judged on it.
    await t.step('each rule of the look fires once on a page that breaks it, and none on a sound page', async () => {
      await page.setViewportSize({ width: 390, height: 900 });
      try {
        for (const [name, [html, expected]] of Object.entries(LOOK_PAGES)) {
          // A blank document first: written into a page of Studio, the pages would take its CSP, which refuses their
          // inline styles.
          await page.goto('about:blank');
          await page.setContent(html);
          const said = await lookBreaches(page);
          if (expected === null) t.equal(said.join('; '), '', 'the sound page breaks no rule');
          else {
            t.equal(said.length, 1, `the page "${name}" breaks exactly one rule: ${said.join('; ')}`);
            t.equal(expected.test(said[0] || ''), true, `the page "${name}" breaks the rule ${expected}: ${said.join('; ')}`);
          }
        }
      } finally {
        await page.setViewportSize({ width: 1280, height: 900 });
        await t.open('folder&lang=en&theme=light');
      }
    });
  },
};
