// J11. The exported view (F1): `serve --export` writes one file that opens offline, in a browser context with no
// network, and sends no request; it says that it is an export, hides Runs and every mode of Try but the walk, shows
// the text of a way of working as the recorded answer of `at` holds it (`at` on a way of working gives its texts,
// with no option), says where a preview is not in an export, and offers no control that writes.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { runBase } from '../../lib/harness.mjs';

export const journey = {
  id: 'J11',
  title: 'J11 Export: one file, no request, the export notice, walk only, the recorded text of a thing, no control that writes (F1)',
  fixture: 'F1',
  flags: [],
  async run(t) {
    // Written in the directory of the journey, which the run removes at its end.
    const file = join(t.work, 'hut.html');
    const made = runBase(['-C', t.folder, 'serve', '--export', file]);
    t.equal(made.status, 0, `serve --export: ${made.stderr}`);
    // A context of its own, offline: the export is read as a person reads a file with no network.
    const context = await t.page.context().browser().newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light', locale: 'en-US', timezoneId: 'Europe/Zurich', reducedMotion: 'reduce' });
    await context.setOffline(true);
    const page = await context.newPage();
    // What the export may say is what it recorded: every file name it shows is held against the answers it carries
    // (program §5.10, Craft: restraint, the seven laws, the pills, light and dark).
    const recorded = readFileSync(file, 'utf8');
    const judge = (label) => t.judge(page, `export: ${label}`, recorded);
    const sent = [];
    const errors = [];
    page.on('request', (req) => { if (!req.url().startsWith('file:') && !req.url().startsWith('data:')) sent.push(req.url()); });
    page.on('pageerror', (e) => errors.push(e.message));
    const el = (id) => page.locator(`[data-el="${id}"]`).first();
    const open = (fragment) => page.goto(pathToFileURL(file).href + '#' + fragment);
    try {
      await t.step('the export opens from a file, says what it is, and has no tab Runs', async () => {
        await open('folder&lang=en&theme=light');
        await el('folder-zone-ways').waitFor();
        await el('banner-export-notice').waitFor();
        t.equal(await el('tab-runs').count(), 0, 'the tab Runs in an export');
        t.equal(await page.locator('.btn-primary').count(), 0, 'filled buttons on the Folder of an export');
        await judge('Folder');
      });

      await t.step('a thing shows its text as the export recorded it, and offers no edit', async () => {
        await open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
        await page.reload();
        await el('thing-text-panel').waitFor();
        const step = 'Look up the nightly rate in';
        const shown = await el('thing-text-panel').innerText();
        t.equal(recorded.includes(step), true, `the export records the text of the way of working: "${step}"`);
        t.equal(shown.includes(step) && !shown.includes('File text is not included in an exported view.'), true, `the tab Text of an export: ${shown.slice(0, 160)}`);
        for (const id of ['thing-btn-edit', 'thing-btn-add-feedback', 'thing-btn-add-date', 'thing-btn-ai']) t.equal(await el(id).count(), 0, `${id} in an export`);
        await judge('Thing');
      });

      await t.step('Try offers the walk alone, and Changes neither a write nor a comparison', async () => {
        await open('try&lang=en&theme=light');
        await page.reload();
        await el('try-panel').waitFor();
        t.equal(await el('try-rail').locator('.rail-btn').count(), 1, 'modes of Try in an export');
        await el('try-nav-walk').waitFor();
        await judge('Try');
        await open('change&lang=en&theme=light');
        await page.reload();
        await el('change-edits-section').waitFor();
        t.equal((await el('change-btn-write').count()) + (await el('change-compare-form').count()), 0, 'Write... and Compare in an export');
        await judge('Changes');
      });

      await t.step('the export sent no request and threw nothing', async () => {
        t.equal(sent.join(', '), '', 'requests of the export');
        t.equal(errors.join(', '), '', 'errors of the export');
      });
    } finally {
      await context.close();
    }
  },
};
