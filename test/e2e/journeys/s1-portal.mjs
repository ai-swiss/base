// S1, the documentation portal opened from a file: docs/mechanisms.html draws every view with no request at all,
// docs/simulations.html forwards to it and keeps the fragment and the query, the address is the only source of the
// view, a filter redraws the results and keeps its field, the palette is driven by the keyboard and gives the focus
// back, the language and theme switches say which choice is on, a copy that fails says so, and axe finds no
// violation in any view, in both themes and both languages. At 390 px nothing is cut and code never breaks inside a
// word; the doors and the levels are explained; an address that names nothing says so.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { REPO_ROOT } from '../../lib/harness.mjs';
import { filledControls } from '../lib/invariants.mjs';
import { PALETTE_KEY } from './flow.mjs';

// The words of the portal, from the table the build of the portal reads: a word changed there changes here.
const WORDS = JSON.parse(readFileSync(join(REPO_ROOT, 'scripts', 'portal-strings.json'), 'utf8'));

const VIEWS = [
  ['mechanisms', '#mechanisms'],
  ['mechanism', '#recursive-parts'],
  ['lanes', '#mechanisms/lanes'],
  ['flows', '#mechanisms/flows/SIM-03'],
  ['map', '#mechanisms/map'],
  ['simulations', '#simulations'],
  ['guides', '#guides'],
  ['overview', '#overview'],
  ['ask', '#ask'],
];

export const journey = {
  id: 's1-portal',
  title: 'S1: the documentation portal from a file (views, forwarding page, filter, palette, switches, axe)',
  async run(s) {
    const portal = pathToFileURL(join(s.repo, 'docs', 'mechanisms.html')).href;
    const forward = pathToFileURL(join(s.repo, 'docs', 'simulations.html')).href;
    // A page opened from a file asks for itself and for nothing else.
    const own = (url) => url.split(/[?#]/)[0] === portal || url.split(/[?#]/)[0] === forward || url.startsWith('data:') || url === 'about:blank';
    const page = await s.openPage(portal, { width: 1280, theme: 'light', lang: 'en', allowed: own });
    const state = () => page.evaluate(() => ({
      hash: location.hash,
      lang: document.documentElement.lang,
      theme: document.documentElement.getAttribute('data-theme'),
      h1: (document.querySelector('#portal-root h1') || {}).textContent || '',
      tab: (document.querySelector('.tab[aria-current="page"]') || { dataset: {} }).dataset.view || '',
      focus: document.activeElement ? (document.activeElement.id || document.activeElement.tagName) : '',
    }));
    const pressed = (attr) => page.evaluate((a) => [...document.querySelectorAll(`[${a}]`)].map((b) => `${b.getAttribute(a)}=${b.getAttribute('aria-pressed')}`).join(' '), attr);
    // The view follows the address one task later: `data-drawn-for` names the fragment the content was drawn for.
    const drawn = (fragment, on = page) => on.waitForFunction((f) => document.getElementById('portal-root').dataset.drawnFor === f, fragment, { timeout: 10000 })
      .catch(() => { throw new Error(`the view for ${fragment || 'an empty fragment'} was not drawn`); });
    const go = async (fragment) => {
      await page.evaluate((f) => { location.hash = f; }, fragment);
      await drawn(fragment);
    };

    await s.step('docs/mechanisms.html opens on the list of mechanisms', async () => {
      await drawn('');
      await page.evaluate(() => document.fonts.ready);
      const now = await state();
      s.equal(now.tab, 'mechanisms', 'the tab marked as current');
      s.equal(now.lang, 'en', 'the language of the document');
      s.equal(await page.locator('#results .card').count() > 0, true, 'the list draws cards');
    });

    await s.step('docs/simulations.html forwards to the simulations view', async () => {
      await page.goto(forward);
      await page.waitForURL((url) => url.pathname.endsWith('/mechanisms.html'), { timeout: 10000 });
      await drawn('#simulations');
      const now = await state();
      s.equal(now.hash, '#simulations', 'the fragment after forwarding');
      s.equal(now.tab, 'simulations', 'the tab marked as current');
    });

    await s.step('the forwarding page keeps the fragment and the query, and the card named by the fragment is in view', async () => {
      await page.goto(`${forward}?lang=fr#SIM-12`);
      await page.waitForURL((url) => url.pathname.endsWith('/mechanisms.html'), { timeout: 10000 });
      await drawn('#SIM-12');
      const now = await state();
      s.equal(now.hash, '#SIM-12', 'the fragment after forwarding');
      s.equal(now.lang, 'fr', 'the language asked by the query');
      s.equal(now.focus, 'SIM-12', 'the element that holds the focus');
      const top = await page.evaluate(() => Math.round(document.getElementById('SIM-12').getBoundingClientRect().top));
      s.equal(top >= 0 && top < 400, true, `the card is near the top of the window (top ${top} px)`);
    });

    await s.step('a fragment that is malformed or unknown leaves the view as it is', async () => {
      await page.goto(`${portal}?lang=en#overview`);
      await drawn('#overview');
      const before = (await state()).h1;
      // Nothing is drawn for such a fragment. Each one is set in a task of its own, and the step waits for its
      // hashchange event: a listener added after the portal's runs right after it, in the same dispatch, and reads
      // the view the portal left. Every later draw is written down too, until a known fragment is drawn: a draw for
      // the bad fragment made one task later would be recorded under its name.
      await page.evaluate(() => {
        const root = document.getElementById('portal-root');
        window.__draws = [];
        new MutationObserver(() => window.__draws.push(root.dataset.drawnFor)).observe(root, { attributes: true, attributeFilter: ['data-drawn-for'] });
      });
      for (const bad of ['#%E0%A4%A', '#no-such-view', '#mechanisms/flows/SIM-999']) {
        const after = await page.evaluate((f) => new Promise((done) => {
          window.__draws.length = 0;
          window.addEventListener('hashchange', () => done({
            drawnFor: document.getElementById('portal-root').dataset.drawnFor,
            h1: (document.querySelector('#portal-root h1') || {}).textContent || '',
            tab: (document.querySelector('.tab[aria-current="page"]') || { dataset: {} }).dataset.view || '',
          }), { once: true });
          location.hash = f;
        }), bad);
        s.equal(after.drawnFor, '#overview', `the fragment the view is drawn for after ${bad}`);
        s.equal(after.h1, before, `the title after ${bad}`);
        s.equal(after.tab, 'overview', `the tab after ${bad}`);
        await go('#guides');
        s.equal((await page.evaluate(() => window.__draws)).filter((f) => f !== '#guides').join(' '), '', `views drawn after ${bad} for another fragment than #guides`);
        await go('#overview');
      }
    });

    await s.step('every tab is a link, and going back restores the view', async () => {
      await go('#overview');
      await page.locator('.tab[data-view="guides"]').click();
      await drawn('#guides');
      s.equal((await state()).tab, 'guides', 'the tab after the click');
      await page.goBack();
      await drawn('#overview');
      s.equal((await state()).tab, 'overview', 'the tab after going back');
    });

    await s.step('typing in the filter redraws the results and keeps the field, its text and the focus', async () => {
      await go('#mechanisms');
      const field = page.locator('[data-filter="mechQuery"]');
      await field.click();
      await page.evaluate(() => { window.__filterField = document.querySelector('[data-filter="mechQuery"]'); });
      const all = await page.locator('#results .card').count();
      await page.keyboard.type('table');
      const facts = await page.evaluate(() => {
        const now = document.querySelector('[data-filter="mechQuery"]');
        return { same: now === window.__filterField, focused: document.activeElement === now, value: now.value, caret: now.selectionStart, status: document.getElementById('results-status').textContent };
      });
      const shown = await page.locator('#results .card').count();
      s.equal(facts.same, true, 'the field is the node that was typed in');
      s.equal(facts.focused, true, 'the field holds the focus');
      s.equal(facts.value, 'table', 'the text of the field');
      s.equal(facts.caret, 5, 'the caret');
      s.equal(shown > 0 && shown < all, true, `fewer cards than the whole list (${shown} of ${all})`);
      s.equal(facts.status.includes(String(shown)), true, `the status line counts the cards ("${facts.status}")`);
      await page.locator('[data-choose="pillar"]').nth(1).click();
      s.equal((await pressed('data-choose')).split(' ').filter((p) => p.endsWith('=true')).length, 1, 'one pillar chip is pressed');
      s.equal(await page.evaluate(() => document.querySelector('[data-filter="mechQuery"]') === window.__filterField), true, 'the field survives a chip');
      await field.fill('zzzz-no-match');
      s.equal(await page.locator('#results .card').count(), 0, 'no card for words that match nothing');
      s.equal((await page.locator('#results').innerText()).trim().length > 0, true, 'the empty list says so');
      await field.fill('');
    });

    await s.step('the palette opens with the keyboard, arrows move the active entry, Tab stays inside', async () => {
      await go('#mechanisms');
      await page.locator('#palette-open').focus();
      await page.keyboard.press(PALETTE_KEY);
      await page.locator('#palette').waitFor({ state: 'visible', timeout: 5000 });
      s.equal((await state()).focus, 'palette-input', 'the focus when the palette opens');
      s.equal(await page.evaluate(() => [...document.querySelectorAll('[data-behind-palette]')].every((el) => el.inert)), true, 'the page behind is inert');
      await page.keyboard.type('witness');
      const active = () => page.evaluate(() => {
        const input = document.getElementById('palette-input');
        const id = input.getAttribute('aria-activedescendant');
        const option = id && document.getElementById(id);
        return { id, selected: option ? option.getAttribute('aria-selected') : null, expanded: input.getAttribute('aria-expanded'), options: document.querySelectorAll('#palette-list [role="option"]').length };
      });
      const first = await active();
      s.equal(first.options > 1, true, `several entries for "witness" (${first.options})`);
      s.equal(first.id, 'palette-hit-0', 'the first entry is active');
      s.equal(first.selected, 'true', 'the active entry is marked as selected');
      s.equal(first.expanded, 'true', 'the field says the list is open');
      await page.keyboard.press('ArrowDown');
      s.equal((await active()).id, 'palette-hit-1', 'ArrowDown moves to the second entry');
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('ArrowUp');
      s.equal((await active()).id, `palette-hit-${first.options - 1}`, 'ArrowUp from the first entry goes to the last');
      await page.keyboard.press('ArrowDown');
      s.equal((await active()).id, 'palette-hit-0', 'ArrowDown from the last entry goes to the first');
      s.equal((await state()).focus, 'palette-input', 'the focus stays in the field while the arrows move');
      await page.keyboard.press('Tab');
      s.equal((await state()).focus, 'palette-close', 'Tab goes to the close button');
      await page.keyboard.press('Tab');
      s.equal((await state()).focus, 'palette-input', 'Tab comes back to the field');
    });

    await s.step('Escape closes the palette and gives the focus back; Enter follows the active entry', async () => {
      await page.keyboard.press('Escape');
      await page.locator('#palette').waitFor({ state: 'hidden', timeout: 5000 });
      const now = await state();
      s.equal(now.focus, 'palette-open', 'the focus after Escape');
      s.equal(await page.evaluate(() => [...document.querySelectorAll('[data-behind-palette]')].some((el) => el.inert)), false, 'the page behind is live again');
      await page.keyboard.press('Enter');
      await page.locator('#palette').waitFor({ state: 'visible', timeout: 5000 });
      s.equal(await page.locator('#palette-input').inputValue(), '', 'the palette opens empty');
      await page.keyboard.type('witness');
      const label = await page.locator('#palette-hit-0 .palette__label').innerText();
      await page.keyboard.press('Enter');
      await page.locator('#palette').waitFor({ state: 'hidden', timeout: 5000 });
      // The view follows the address, which changes one task after the key.
      await page.waitForFunction((title) => (document.querySelector('#portal-root h1') || {}).textContent === title, label.trim(), { timeout: 5000 })
        .catch(() => { throw new Error(`Enter on "${label.trim()}" did not draw that view`); });
      const after = await state();
      s.equal(after.focus, 'content', 'the focus goes to the new content');
    });

    await s.step('a copy that fails says so on its button, a copy that works too', async () => {
      await go('#recursive-parts');
      const button = page.locator('[data-copy]').first();
      const label = await button.innerText();
      await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('refused')) } }); });
      await button.click();
      await page.waitForFunction((was) => document.querySelector('[data-copy]').textContent !== was, label, { timeout: 2000 });
      s.equal(await button.innerText(), WORDS.en.copyFailed, 'the button after a refused copy');
      await go('#ask');
      await page.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text) => { window.__copied = text; return Promise.resolve(); } } }); });
      const other = page.locator('[data-copy]').first();
      const wanted = await other.getAttribute('data-copy');
      await other.click();
      await page.waitForFunction((copied) => document.querySelector('[data-copy]').textContent === copied, WORDS.en.copied, { timeout: 2000 });
      s.equal(await page.evaluate(() => window.__copied), wanted, 'the text handed to the clipboard');
    });

    await s.step('the language and theme switches set the document and say which choice is on', async () => {
      await go('#mechanisms');
      s.equal(await pressed('data-lang'), 'en=true fr=false', 'the language buttons at the start');
      await page.locator('[data-lang="fr"]').click();
      s.equal((await state()).lang, 'fr', 'the language of the document');
      s.equal(await pressed('data-lang'), 'en=false fr=true', 'the language buttons after the click');
      s.equal(await page.locator('[data-theme-choice="light"]').innerText(), WORDS.fr.themeLight, 'the light choice is a word');
      s.equal(await page.locator('[data-theme-choice="dark"]').innerText(), WORDS.fr.themeDark, 'the dark choice is a word');
      s.equal(await pressed('data-theme-choice'), 'light=true dark=false', 'the theme buttons follow the system at the start');
      await page.locator('[data-theme-choice="dark"]').click();
      s.equal((await state()).theme, 'dark', 'the theme of the document');
      s.equal(await pressed('data-theme-choice'), 'light=false dark=true', 'the theme buttons after the click');
      await page.locator('[data-theme-choice="light"]').click();
      await page.locator('[data-lang="en"]').click();
      s.equal(await pressed('data-theme-choice'), 'light=true dark=false', 'the theme buttons back on light');
    });

    for (const lang of ['en', 'fr']) {
      for (const theme of ['light', 'dark']) {
        await s.step(`axe finds no violation in any view (${lang}, ${theme})`, async () => {
          await page.locator(`[data-lang="${lang}"]`).click();
          await page.locator(`[data-theme-choice="${theme}"]`).click();
          for (const [name, fragment] of VIEWS) {
            await go(fragment);
            await s.axe(page, `${name}, ${lang}, ${theme}`);
          }
          await page.keyboard.press(PALETTE_KEY);
          await page.locator('#palette').waitFor({ state: 'visible', timeout: 5000 });
          await page.keyboard.type('table');
          await s.axe(page, `palette, ${lang}, ${theme}`);
          await page.keyboard.press('Escape');
        });
      }
    }

    await s.step('at 390 px nothing is cut: tabs, sub-tabs and chips wrap, code is never broken inside a word, placeholders fit, one filled control', async () => {
      const narrow = await s.openPage(`${portal}#mechanisms`, { width: 390, theme: 'light', lang: 'en', allowed: own });
      await drawn('#mechanisms', narrow);
      await narrow.evaluate(() => document.fonts.ready);
      // SIM-17 has code in its title; it is listed under the mechanism recursive-parts.
      for (const fragment of ['#mechanisms', '#mechanisms/lanes', '#mechanisms/map', '#recursive-parts', '#simulations', '#overview', '#ask']) {
        for (const lang of ['en', 'fr']) {
          await narrow.locator(`[data-lang="${lang}"]`).click();
          await narrow.evaluate((f) => { location.hash = f; }, fragment);
          await drawn(fragment, narrow);
          const faults = await narrow.evaluate(() => {
            const out = [];
            const width = document.documentElement.clientWidth;
            if (document.documentElement.scrollWidth > width) out.push(`the page scrolls ${document.documentElement.scrollWidth - width} px sideways`);
            for (const n of document.querySelectorAll('.tab, .subtab, .chip, .seg__item, .search-trigger')) {
              const r = n.getBoundingClientRect();
              if (r.width > 0 && (r.left < -0.5 || r.right > width + 0.5)) out.push(`"${n.textContent.trim()}" runs out of the window (${Math.round(r.left)} to ${Math.round(r.right)} of ${width})`);
              for (let p = n.parentElement; p; p = p.parentElement) {
                const pr = p.getBoundingClientRect();
                if (getComputedStyle(p).overflowX !== 'visible' && (r.left < pr.left - 0.5 || r.right > pr.right + 0.5)) out.push(`"${n.textContent.trim()}" is cut by ${p.className || p.tagName}`);
              }
            }
            // Inline code breaks between its words (runs of letters and digits), never inside one: one line box per
            // word at most. Drawn letter by letter, `convert` takes four lines for one word.
            for (const code of document.querySelectorAll('#portal-root :not(pre) > code')) {
              const words = Math.max(1, (code.textContent.match(/[\p{L}\p{N}_]+/gu) || []).length);
              const lines = new Set([...code.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
              if (lines > words) out.push(`the code "${code.textContent}" is drawn on ${lines} lines for ${words} word(s)`);
            }
            const ctx = document.createElement('canvas').getContext('2d');
            for (const input of document.querySelectorAll('input[placeholder]')) {
              if (!input.getClientRects().length) continue;
              const cs = getComputedStyle(input);
              ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
              const room = input.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
              if (ctx.measureText(input.placeholder).width > room + 1) out.push(`the placeholder "${input.placeholder}" is cut (${Math.round(ctx.measureText(input.placeholder).width)} px in ${Math.round(room)} px)`);
            }
            return out;
          });
          s.equal(faults, [], `faults at 390 px on ${fragment} (${lang})`);
          s.equal((await filledControls(narrow)).length <= 1, true, `at most one filled control on ${fragment} (${lang}): ${(await filledControls(narrow)).join(', ')}`);
        }
      }
      await narrow.locator('[data-lang="en"]').click();
      await narrow.context().close();
    });

    await s.step('the doors and the levels are explained under the intro, and a level leads to its lane', async () => {
      await page.locator('[data-lang="en"]').click();
      await go('#mechanisms');
      const legend = page.locator('#portal-root details.legend');
      await legend.locator('summary').click();
      const text = await legend.innerText();
      for (const door of ['Door A', 'Door B', 'Door C']) s.equal(text.includes(door), true, `the legend names ${door}`);
      s.equal(text.includes('not an OS process/network sandbox'), true, 'the legend gives the summary of a door');
      s.equal(text.includes('dashed outline'), true, 'the legend says what a dashed outline means');
      await page.locator('#results a.pill').first().click();
      await drawn('#mechanisms/lanes');
    });

    await s.step('an address that names nothing says so and keeps the view', async () => {
      await go('#overview');
      await page.evaluate(() => { location.hash = '#no-such-view'; });
      await page.waitForFunction(() => document.getElementById('route-status').textContent !== '', null, { timeout: 5000 });
      s.equal(await page.locator('#route-status').innerText(), 'Nothing is found at #no-such-view: the page shown stays as it was.', 'the status line');
      await go('#guides');
      s.equal(await page.locator('#route-status').isVisible(), false, 'the status line goes once a known address is followed');
    });

    await s.step('at 390 px the page does not scroll sideways and the list of guides is a select', async () => {
      const narrow = await s.openPage(`${portal}#guides`, { width: 390, theme: 'light', lang: 'en', allowed: own });
      await drawn('#guides', narrow);
      const over = await narrow.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      s.equal(over, 0, 'pixels of sideways scroll');
      s.equal(await narrow.locator('.rail-select select').isVisible(), true, 'the select is shown');
      s.equal(await narrow.locator('.rail').isVisible(), false, 'the side list is hidden');
      await s.axe(narrow, 'guides at 390 px');
    });
  },
};

// A state of the portal for test/e2e/states.mjs: the page opened from its file on `fragment`, in the language of the
// combination, its theme following the system as it does at the start; with `palette`, the palette open with those
// words typed. The page says the language and the theme it was asked for, in its own words, or the state fails.
/** @param {string} fragment @param {{ palette?: string | null }} [options] */
export function portalView(fragment, { palette = null } = {}) {
  return {
    prepare: (s) => ({ url: pathToFileURL(join(s.repo, 'docs', 'mechanisms.html')).href }),
    async draw(s, combo, { url }) {
      const page = await s.openPage(`${url}?lang=${combo.lang}${fragment}`, { ...combo, allowed: (u) => u.split(/[?#]/)[0] === url || u.startsWith('data:') || u === 'about:blank' });
      await page.waitForFunction((f) => document.getElementById('portal-root').dataset.drawnFor === f, fragment, { timeout: 10000 })
        .catch(() => { throw new Error(`the view for ${fragment} was not drawn`); });
      await page.evaluate(() => document.fonts.ready);
      s.equal(await page.locator('html').getAttribute('lang'), combo.lang, 'the language of the document');
      s.equal(await page.locator(`[data-theme-choice="${combo.theme}"]`).getAttribute('aria-pressed'), 'true', `the theme ${combo.theme} is the one on`);
      s.equal(await page.locator(`[data-theme-choice="${combo.theme}"]`).innerText(), WORDS[combo.lang][combo.theme === 'dark' ? 'themeDark' : 'themeLight'], 'the word of the theme, in the language of the page');
      if (palette) {
        await page.keyboard.press(PALETTE_KEY);
        await page.locator('#palette').waitFor({ state: 'visible', timeout: 5000 });
        await page.keyboard.type(palette);
        await page.locator('#palette-hit-0').waitFor({ state: 'visible', timeout: 5000 });
      }
      return page;
    },
  };
}
