// J15. Views and extensions (F4 with its configuration): a view groups its rows; the drawer of a thing-drawer
// extension is opened by the keyboard, stands in the drawer of the shell, docked at the right of the page, and
// stays open from one thing to the next with a frame for the new thing; its frame takes the room of the drawer and
// shows the foot of its page at 390, 1024 and 1280 px; a change of theme is told to the live
// frame, which is not made again; Escape closes the drawer and gives the focus back to its button; an extension of
// a drawer named in the address is not understood; Try has the panel of its extension.

import { byEl, settled, tabTo } from './flow.mjs';

const frameText = (page) => page.frameLocator('[data-el="thing-ext-drawer"] iframe').locator('#said').innerText();
const mark = (page) => page.evaluate(() => { document.querySelector('[data-el="thing-ext-drawer"] iframe').dataset.kept = 'yes'; });
const marked = (page) => page.evaluate(() => document.querySelector('[data-el="thing-ext-drawer"] iframe').dataset.kept === 'yes');
// The theme the frame of the drawer took: the one its root names, and whether its page is drawn dark (the sum of the
// three channels of its background under half of white).
const frameTheme = (page) => page.frameLocator('[data-el="thing-ext-drawer"] iframe').locator('body').evaluate((body) => {
  const [r, g, b] = getComputedStyle(body).backgroundColor.match(/\d+/g).map(Number);
  return { theme: document.documentElement.getAttribute('data-theme'), dark: r + g + b < 383 };
});

// What keeps the frame of the drawer from showing its page whole: a frame that leaves room of the drawer unused, a
// drawer that reaches past the window, or a foot of the probe (its last element) outside the window of the frame.
// The room between the frame and an edge of the drawer is the padding of the drawer and nothing more.
const ROOM = 24;
async function drawerFrameFaults(page) {
  const out = await page.evaluate((room) => {
    const drawer = document.querySelector('[data-el="thing-ext-drawer"]');
    const d = drawer.getBoundingClientRect();
    const h = drawer.querySelector('.drawer-head').getBoundingClientRect();
    const f = drawer.querySelector('iframe').getBoundingClientRect();
    const px = (r) => `${Math.round(r.left)} to ${Math.round(r.right)} px across, ${Math.round(r.top)} to ${Math.round(r.bottom)} px down`;
    const faults = [];
    if (d.top < -0.5 || d.left < -0.5 || d.bottom > window.innerHeight + 0.5 || d.right > window.innerWidth + 0.5) faults.push(`the drawer reaches past the window: ${px(d)}, window ${window.innerWidth} by ${window.innerHeight} px`);
    if (f.top - h.bottom > room || d.bottom - f.bottom > room || f.left - d.left > room || d.right - f.right > room || f.bottom > d.bottom + 0.5 || f.top < h.bottom - 0.5) faults.push(`the frame does not fill the drawer under its head: frame ${px(f)}, drawer ${px(d)}, head down to ${Math.round(h.bottom)} px`);
    return faults;
  }, ROOM);
  const foot = await page.frameLocator('[data-el="thing-ext-drawer"] iframe').locator('#foot').evaluate((n) => {
    const r = n.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: window.innerHeight, inside: r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight };
  });
  if (!foot.inside) out.push(`the foot of the page of the frame lies outside the window of the frame: ${foot.top} to ${foot.bottom} px down in a window of ${foot.height} px`);
  return out;
}

export const journey = {
  id: 'J15',
  title: 'J15 Views and extensions: a grouped view, the drawer docked and kept from thing to thing, theme told to the live frame (F4)',
  fixture: 'F4',
  flags: ['--write', '--run'],
  globals: (f) => ['--config', f.F4config],
  async run(t) {
    const page = t.page;

    await t.step('a view of the configuration groups its rows by part', async () => {
      await t.open('view=rules-and-ways&lang=en&theme=light');
      await t.visible('view-table-root');
      t.equal(await page.locator('[data-el="view-table-group"]').count() >= 2, true, 'groups of the view');
    });

    await t.step('the drawer, opened by the keyboard, stands in the drawer of the shell, docked beside the page', async () => {
      await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
      await t.visible('thing-text-panel');
      // Shape with your assistant keeps its place beside the button of a drawer extension (R0048).
      t.equal(await t.el('thing-btn-ai').count(), 1, 'Shape with your assistant beside a drawer extension');
      await tabTo(page, byEl('thing-btn-ext-drawer'));
      await page.keyboard.press('Enter');
      await t.visible('thing-ext-drawer');
      // The head is drawn again on the frame after the drawer: the button then says that it is open.
      await page.waitForFunction(() => document.querySelector('[data-el="thing-btn-ext-drawer"]').getAttribute('aria-expanded') === 'true');
      await page.waitForFunction(() => document.activeElement && document.activeElement.getAttribute('data-el') === 'thing-ext-drawer');
      const place = await page.evaluate(() => {
        const drawer = document.querySelector('[data-el="thing-ext-drawer"]');
        const d = drawer.getBoundingClientRect();
        const m = document.querySelector('[data-el="main-content"]').getBoundingClientRect();
        const h = document.querySelector('[data-el="chrome-header"]').getBoundingClientRect();
        return { inShell: drawer.parentElement.id === 'drawer', right: Math.round(d.right) === window.innerWidth, beside: m.right <= d.left + 1, under: d.top >= h.bottom - 1, wide: document.documentElement.scrollWidth <= document.documentElement.clientWidth };
      });
      t.equal(JSON.stringify(place), JSON.stringify({ inShell: true, right: true, beside: true, under: true, wide: true }), 'the place of the drawer');
      t.equal(await frameText(page), 'Extension probe: port received.', 'the frame of the drawer');
    });

    await t.step('the frame takes the room of the drawer and shows the foot of its page at 390, 1024 and 1280 px', async () => {
      await mark(page);
      for (const [width, height] of [[390, 844], [1024, 900], [1280, 900]]) {
        await page.setViewportSize({ width, height });
        await settled(page);
        t.equal((await drawerFrameFaults(page)).join('; '), '', `the frame of the drawer at ${width} px`);
      }
      t.equal(await marked(page), true, 'the frame after the window changed its width is the one that was there');
    });

    await t.step('a change of theme is told to the live frame, which is not made again', async () => {
      await t.click('chrome-menu-btn');
      await t.click('theme-btn-dark');
      await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
      await page.frameLocator('[data-el="thing-ext-drawer"] iframe').locator('#said', { hasText: 'theme dark' }).waitFor();
      t.equal(await marked(page), true, 'the frame after the change of theme is the one that was there');
      t.equal(JSON.stringify(await frameTheme(page)), JSON.stringify({ theme: 'dark', dark: true }), 'the theme of the frame after the page turned dark');
      await t.click('theme-btn-light');
      await page.frameLocator('[data-el="thing-ext-drawer"] iframe').locator('#said', { hasText: 'theme light' }).waitFor();
      t.equal(JSON.stringify(await frameTheme(page)), JSON.stringify({ theme: 'light', dark: false }), 'the theme of the frame after the page turned light again');
      await page.keyboard.press('Escape');
      await settled(page);
    });

    await t.step('a tab of the thing leaves the frame; another thing keeps the drawer open with a frame of its own', async () => {
      await t.click('thing-tab-facts');
      await t.visible('thing-facts-panel');
      t.equal(await marked(page), true, 'the frame after another tab');
      await t.click('thing-tab-text');
      await t.visible('thing-text-panel');
      await t.el('thing-text-panel').locator('.text-entry-head .btn-link').first().click();
      await page.waitForFunction(() => !/at=reception(%2F|\/)group-booking/.test(location.hash));
      await t.visible('thing-ext-drawer');
      await page.waitForFunction(() => document.querySelector('[data-el="thing-ext-drawer"] iframe') && document.querySelector('[data-el="thing-ext-drawer"] iframe').dataset.kept !== 'yes');
      t.equal(await frameText(page), 'Extension probe: port received.', 'the frame for the thing now shown');
    });

    await t.step('Escape closes the drawer and gives the focus back to its button', async () => {
      await t.el('thing-ext-drawer').focus();
      await page.keyboard.press('Escape');
      await t.gone('thing-ext-drawer');
      t.equal(await page.evaluate(() => document.activeElement.getAttribute('data-el')), 'thing-btn-ext-drawer', 'the focus after Escape');
      t.equal(await page.evaluate(() => document.documentElement.classList.contains('drawer-docked')), false, 'the page still leaves room for a drawer');
    });

    await t.step('a drawer opened in the dark theme has a frame in the dark theme from its first message', async () => {
      await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=dark');
      await t.visible('thing-text-panel');
      await t.click('thing-btn-ext-drawer');
      await t.visible('thing-ext-drawer');
      await page.frameLocator('[data-el="thing-ext-drawer"] iframe').locator('#said', { hasText: 'port received' }).waitFor();
      t.equal(JSON.stringify(await frameTheme(page)), JSON.stringify({ theme: 'dark', dark: true }), 'the theme of a frame opened in the dark theme');
      await page.keyboard.press('Escape');
      await t.gone('thing-ext-drawer');
    });

    await t.step('an extension of a drawer named in the address is not understood, and Try has the panel of its extension', async () => {
      await t.open('folder&ext=probe-drawer&lang=en&theme=light');
      await t.visible('banner-fragment-error');
      await t.open('try&lang=en&theme=light');
      await t.visible('try-nav-ext');
      await t.click('try-nav-ext');
      await t.visible('ext-frame-iframe');
    });
  },
};
