// J04. The palette (F4): the shortcut opens it with the focus in its field, in well under a second; a word keeps
// the hits that hold it; a hit is its title with its address beside it, and what it does shows on the hit the
// arrows have reached; Enter opens the thing; Escape gives the focus back to what opened it; a `Do` entry acts on
// the screen as it stands.

import { PALETTE_KEY, hashOf, screenDrawn, settled } from './flow.mjs';

// Well under a second: the palette answers a key as a menu does.
const PALETTE_OPEN_MS = 1000;

// Runs in the page: at the next key, notes in `window.__paletteMs` the time from the key down to the frame after the
// field of the palette is drawn.
function timePalette() {
  const w = /** @type {any} */ (window);
  w.__paletteMs = null;
  let from = 0;
  const done = () => { w.__paletteMs = performance.now() - from; };
  const seen = () => requestAnimationFrame(document.querySelector('[data-el="palette-input"]') ? done : seen);
  document.addEventListener('keydown', () => { from = performance.now(); seen(); }, { capture: true, once: true });
}

const activeOption = (page) => page.evaluate(() => document.querySelector('[data-el="palette-input"]').getAttribute('aria-activedescendant'));
const hintsShown = (page) => page.evaluate(() =>
  [...document.querySelectorAll('[data-el="palette-option"]')].map((o) => getComputedStyle(o.querySelector('.palette-option-hint')).visibility === 'visible'));

export const journey = {
  id: 'J04',
  title: 'J04 Palette: shortcut, hits with title and address, arrows, Enter, Escape, a Do entry that acts (F4)',
  fixture: 'F4',
  flags: ['--write', '--run'],
  globals: (f) => ['--config', f.F4config],
  async run(t) {
    const page = t.page;

    await t.step('the shortcut opens the palette with the focus in its field', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-zone-ways');
      // The key goes to a screen that has drawn its load: a key pressed while a load redraws the screen is not this test.
      await screenDrawn(page);
      // Timed inside the page, from the key down to the frame after the field is drawn: the time of the test's own
      // calls to the browser is left out.
      await page.evaluate(timePalette);
      await page.keyboard.press(PALETTE_KEY);
      await t.visible('palette-input');
      await page.waitForFunction(() => /** @type {any} */ (window).__paletteMs !== null);
      const ms = await page.evaluate(() => /** @type {any} */ (window).__paletteMs);
      t.equal(ms > 0, true, `the clock of the page moved between the key and the frame after the field (${ms} ms): a clock that stands still measures nothing`);
      t.equal(ms < PALETTE_OPEN_MS, true, `the palette drawn ${Math.round(ms)} ms after the key, where ${PALETTE_OPEN_MS} ms is the limit`);
      t.equal(await page.evaluate(() => document.activeElement.getAttribute('data-el')), 'palette-input', 'the focus after the shortcut');
    });

    await t.step('a word keeps the hits that hold it; a hit shows its title and its address, and its hint when reached', async () => {
      await t.el('palette-input').fill('deposit');
      await settled(page);
      const hits = await page.locator('[data-el="palette-option"]').allInnerTexts();
      t.equal(hits.length >= 1 && hits.every((h) => /deposit/i.test(h)), true, `the hits for deposit: ${hits.join(' | ')}`);
      const hit = page.locator('[data-el="palette-option"]').filter({ has: page.locator('.palette-option-label', { hasText: /^Deposit$/ }) });
      t.equal(await hit.count(), 1, 'hits titled Deposit');
      t.equal((await hit.locator('.palette-option-address').innerText()).trim(), 'policy.md#deposit', 'the address beside the title');
      await t.el('palette-input').fill('re');
      await settled(page);
      t.equal(await activeOption(page), 'palette-option-0', 'the hit the field points to');
      await page.keyboard.press('ArrowDown');
      await settled(page);
      t.equal(await activeOption(page), 'palette-option-1', 'the hit the field points to after ArrowDown');
      const shown = await hintsShown(page);
      t.equal(shown[1] === true && shown.filter(Boolean).length === 1, true, `the hint shows on the hit reached, and on no other: ${shown.join(',')}`);
    });

    await t.step('Enter opens the thing of the hit reached', async () => {
      await t.el('palette-input').fill('policy.md#deposit');
      await settled(page);
      await page.keyboard.press('Enter');
      await t.gone('palette-dialog');
      await t.visible('thing-header');
      t.equal(/[#&]at=policy\.md%23deposit/.test(await hashOf(page)), true, `the fragment after Enter: ${await hashOf(page)}`);
    });

    await t.step('Escape closes the palette and gives the focus back to its button', async () => {
      await t.click('btn-palette');
      await t.visible('palette-input');
      await page.keyboard.press('Escape');
      await t.gone('palette-dialog');
      t.equal(await page.evaluate(() => document.activeElement.getAttribute('data-el')), 'btn-palette', 'the focus after Escape');
    });

    await t.step('a Do entry of the palette acts on the thing shown', async () => {
      await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
      await t.visible('thing-text-panel');
      await page.keyboard.press(PALETTE_KEY);
      await t.visible('palette-input');
      await t.el('palette-input').fill('Edit');
      await settled(page);
      t.equal((await page.locator('[data-el="palette-option"]').first().locator('.palette-option-label').innerText()).trim(), 'Edit', 'the first hit for Edit');
      await page.keyboard.press('Enter');
      await t.gone('palette-dialog');
      await t.visible('thing-edit-field');
      await t.visible('thing-edit-bar');
    });
  },
};
