// The rich folder (F4) with a configuration that adds, to that of the fixture, a view of the open feedback of low
// severity with columns of meta: the view keeps the rows whose meta match and shows their meta values; an extension
// of the slot top-tab mounts its frame on Folder and on Try; and the Record tab of a stale record says it is behind,
// with the fingerprint it holds and that of today.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

// The configuration of F4, plus one view whose `where` reads meta and whose columns are meta.<key>.
function withMetaView(f) {
  const config = JSON.parse(readFileSync(f.F4config, 'utf8'));
  config.studio_views.push({
    id: 'low-feedback',
    label: 'Low feedback',
    where: { part: 'feedback', meta: { status: 'open', severity: 'low' } },
    columns: ['address', 'meta.severity', 'meta.reporter', 'meta.reported'],
  });
  const file = join(dirname(f.F4config), 'rich-meta.config.json');
  writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
  return file;
}

export const journey = {
  id: 'rich',
  title: 'Rich folder: a view by meta with meta columns, a top-tab extension on each screen, the Record tab (F4)',
  fixture: 'F4',
  flags: ['--write', '--run'],
  globals: (f) => ['--config', withMetaView(f)],
  async run(t) {
    const page = t.page;

    await t.step('a view by meta keeps the open feedback of low severity and shows its meta columns', async () => {
      await t.open('view=low-feedback&lang=en&theme=light');
      await t.visible('view-table-root');
      const root = t.el('view-table-root');
      const heads = (await root.locator('th').allInnerTexts()).map((h) => h.trim().toLowerCase());
      for (const col of ['severity', 'reporter', 'reported']) {
        t.equal(heads.some((h) => h.includes(col)), true, `the view has a column for meta.${col}: ${heads.join(', ')}`);
      }
      const rows = await root.locator('tbody tr').allInnerTexts();
      t.equal(rows.length, 1, `rows of the view: ${rows.join(' | ')}`);
      t.equal(rows[0].includes('fb-20270510-a1b2-late-dinner') && rows[0].includes('low') && rows[0].includes('Lea'), true, `the row of the view: ${rows[0]}`);
      t.equal(rows[0].includes('Noa'), false, 'the feedback of medium severity is kept');
    });

    await t.step('the extension of the slot top-tab mounts its frame on Folder and on Try', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('tab-ext');
      await t.click('tab-ext');
      await t.visible('ext-frame-iframe');
      t.equal(await page.evaluate(() => /[#&]ext=probe-tab(&|$)/.test(location.hash)), true, 'the fragment names the extension');
      await t.open('try&ext=probe-tab&lang=en&theme=light');
      await t.visible('ext-frame-iframe');
      t.equal(await t.el('ext-frame-iframe').count(), 1, 'frames of the extension on Try');
      await t.click('tab-folder');
      await t.gone('ext-frame-iframe');
    });

    await t.step('the Record tab of a stale record says it is behind, with both fingerprints', async () => {
      await t.open('thing&at=records.md%23opening-check&tab=delivery&lang=en&theme=light');
      await t.visible('thing-record-status');
      const text = await t.el('main-content').innerText();
      for (const words of ['Recorded fingerprint', 'Fingerprint today', 'Behind its text']) {
        t.equal(text.includes(words), true, `the Record tab says ${words}`);
      }
      const prints = [...new Set(text.match(/sha256:[0-9a-f]{64}/g) || [])];
      t.equal(prints.length >= 2, true, `the Record tab shows the fingerprint it holds and that of today: ${prints.join(', ')}`);
    });
  },
};
