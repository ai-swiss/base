// The measures of the design on the built page: the height of the top bar, the sizes of a control and their size
// under a finger, one filled button at most, red for errors alone, and faults of the look that the tokens rule out
// (a failed call drawn in the colour of a notice, chips in the size of body text, a trend bar of two colours, a
// counter with two fonts, a disabled button faded below contrast).

import { settled, sideways } from './flow.mjs';

const heightOf = (page, selector) => page.evaluate((sel) => Math.round(document.querySelector(sel).getBoundingClientRect().height), selector);
const heightsOf = (page, selector) => page.evaluate((sel) => [...new Set([...document.querySelectorAll(sel)].filter((n) => n.getClientRects().length > 0).map((n) => Math.round(n.getBoundingClientRect().height)))].sort((a, b) => a - b).join(','), selector);

// What the page computes for an element of these classes, drawn in the main region for the time of the reading.
// `tokens` are read on the same element, as colours.
const probe = (page, tag, classes, attrs, tokens) => page.evaluate(([tagName, cls, attributes, names]) => {
  const node = document.createElement(tagName);
  node.className = cls;
  for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
  node.textContent = '7';
  document.querySelector('main').appendChild(node);
  const style = getComputedStyle(node);
  const out = { color: style.color, background: style.backgroundColor, border: style.borderTopColor, opacity: style.opacity, fontSize: style.fontSize, fontFamily: style.fontFamily, tokens: {} };
  for (const name of names) {
    node.style.color = `var(${name})`;
    out.tokens[name] = getComputedStyle(node).color;
  }
  node.remove();
  return out;
}, [tag, classes, attrs || {}, tokens || []]);

// The elements a person sees whose text, fill or edge is drawn in one of these colours.
const drawnIn = (page, colours) => page.evaluate((wanted) => {
  const found = [];
  for (const node of document.querySelectorAll('body *')) {
    if (node.getClientRects().length === 0) continue;
    const s = getComputedStyle(node);
    const edge = parseFloat(s.borderTopWidth) > 0 ? s.borderTopColor : '';
    const own = [...node.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    if ((own && wanted.includes(s.color)) || wanted.includes(s.backgroundColor) || wanted.includes(edge)) found.push(node.getAttribute('data-el') || node.className || node.tagName);
  }
  return found;
}, colours);

export const journey = {
  id: 'layout',
  title: 'Layout: bar of 56 px (96 at 390), controls of 28, 34 and 44 under a finger, no filled button or red on a healthy Folder, five style faults (F1)',
  fixture: 'F1',
  flags: ['--write', '--run'],
  async run(t) {
    const page = t.page;

    await t.step('at 1280 px the bar is one line and the controls have their sizes', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-zone-all');
      await settled(page);
      const bar = await heightOf(page, '[data-el="chrome-header"]');
      t.equal(bar <= 56, true, `the height of the top bar at 1280 px: ${bar}`);
      t.equal(await heightsOf(page, '.filter-chip'), '28', 'the heights of the chips');
      t.equal(await heightsOf(page, '.segmented'), '28', 'the height of the segments');
      t.equal(await heightsOf(page, '.health-chip, .search-trigger, .btn-sm'), '28', 'the heights of the utilities');
      t.equal(await heightsOf(page, '.btn:not(.btn-sm):not(.btn-lg), .input, .select'), '34', 'the heights of the buttons and of the fields');
      t.equal(await sideways(page), 0, 'pixels the Folder scrolls sideways at 1280');
    });

    await t.step('a healthy Folder has a visible title, no filled button and nothing red', async () => {
      const h1 = await page.evaluate(() => [...document.querySelectorAll('h1')].filter((n) => n.getClientRects().length > 0 && n.getBoundingClientRect().width > 1).map((n) => n.textContent.trim()).join('|'));
      t.equal(h1, 'Cabane du Grand Lue', 'the headings of level 1 a person sees');
      t.equal(await page.locator('.btn-primary:visible').count(), 0, 'filled buttons on a healthy Folder');
      const reds = await probe(page, 'span', 'muted', {}, ['--danger', '--danger-bg', '--danger-strong']);
      t.equal((await drawnIn(page, Object.values(reds.tokens))).join(', '), '', 'elements of a healthy Folder drawn in a colour of danger');
    });

    await t.step('a failed call is red, a chip is small, a trend has one colour, a counter one font, a disabled button no fade', async () => {
      const banner = await probe(page, 'div', 'banner banner-danger', {}, ['--danger']);
      t.equal(banner.color, banner.tokens['--danger'], 'the colour of the banner of a call that failed is --danger');
      const chip = await page.evaluate(() => getComputedStyle(document.querySelector('.filter-chip')).fontSize);
      t.equal(chip, '13px', 'the text size of a chip');
      const fill = await probe(page, 'span', 'trend-bar-fill', {}, ['--ink-soft']);
      t.equal(fill.background, fill.tokens['--ink-soft'], 'the one colour of a bar of the trend');
      const counter = await probe(page, 'span', 'count-pill', {}, []);
      const body = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
      t.equal(`${counter.fontSize} ${counter.fontFamily}`, `12px ${body}`, 'the font of a counter is the font of the page at the smallest size');
      const off = await probe(page, 'button', 'btn btn-primary', { disabled: '' }, ['--sunken', '--muted']);
      t.equal(`${off.opacity} ${off.background} ${off.color}`, `1 ${off.tokens['--sunken']} ${off.tokens['--muted']}`, 'a disabled filled button: opacity, fill and text');
    });

    await t.step('the menu More holds the language, the theme and Reload (help is the tab Docs), and Escape closes it', async () => {
      await t.click('chrome-menu-btn');
      await t.visible('chrome-menu');
      for (const id of ['lang-btn-en', 'lang-btn-fr', 'theme-btn-light', 'theme-btn-dark', 'btn-reload']) await t.visible(id);
      t.equal(await t.el('btn-guide').count(), 0, 'a second entry for help beside the tab Docs');
      const box = await page.evaluate(() => {
        const r = document.querySelector('[data-el="chrome-menu"]').getBoundingClientRect();
        return r.left >= 0 && r.right <= window.innerWidth;
      });
      t.equal(box, true, 'the menu lies inside the window');
      await page.keyboard.press('Escape');
      await t.gone('chrome-menu');
      t.equal(await t.el('chrome-menu-btn').evaluate((n) => n === document.activeElement), true, 'Escape gives the focus back to More');
    });

    await t.step('a card is one link, and Try stands beside it', async () => {
      const cards = await page.evaluate(() => [...document.querySelectorAll('[data-el="folder-zone-ways"] article')].map((a) => ({
        links: a.querySelectorAll('a').length,
        nested: a.querySelectorAll('a button, button a').length,
      })));
      t.equal(cards.length >= 3 && cards.every((c) => c.links === 1 && c.nested === 0), true, `each card of the ways holds one link and no control inside a control: ${JSON.stringify(cards)}`);
      await page.locator('[data-el="folder-zone-ways"] article a').first().click();
      await t.visible('thing-header');
    });

    await t.step('at 390 px the bar takes two lines at most and every control is 44 px high, a card link by its card', async () => {
      await page.setViewportSize({ width: 390, height: 900 });
      await t.open('folder&lang=fr&theme=light');
      await t.visible('folder-zone-all');
      await settled(page);
      const bar = await heightOf(page, '[data-el="chrome-header"]');
      t.equal(bar <= 96, true, `the height of the top bar at 390 px: ${bar}`);
      // The link of a card is a line of text whose ::after covers its card: the place a finger presses is the card,
      // whose box is measured in its stead.
      const low = await page.evaluate(() => [...document.querySelectorAll('button, select, input, a.thing-card-link')].filter((n) => n.getClientRects().length > 0).map((n) => {
        const target = n.matches('a.thing-card-link') ? n.closest('.thing-card') || n : n;
        return { name: n.getAttribute('data-el') || n.className, height: target.getBoundingClientRect().height, segment: Boolean(n.closest('.segmented')) };
      }).filter((x) => x.height < 43.5 && !x.segment).map((x) => `${x.name}:${Math.round(x.height)}`));
      t.equal(low.join(', '), '', 'controls under 44 px at 390 px');
      t.equal(await heightsOf(page, '.segmented'), '44', 'the height of the segments at 390 px');
      t.equal(await sideways(page), 0, 'pixels the Folder scrolls sideways at 390');
      await page.setViewportSize({ width: 1280, height: 900 });
    });

    await t.step('under a coarse pointer the controls are 44 px high at any width', async () => {
      const touch = await t.openDevice('folder&lang=en&theme=light', { hasTouch: true, isMobile: true });
      await touch.locator('[data-el="folder-zone-all"]').waitFor({ state: 'visible', timeout: 10000 });
      t.equal(await touch.evaluate(() => matchMedia('(pointer: coarse)').matches), true, 'the second page has a coarse pointer');
      t.equal(await heightsOf(touch, '.filter-chip'), '44', 'the heights of the chips under a finger');
      t.equal(await heightsOf(touch, '.btn:not(.btn-sm):not(.btn-lg), .input, .select'), '44', 'the heights of the buttons and of the fields under a finger');
    });
  },
};
