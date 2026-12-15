// J24. What waits for a yes on a server that cannot write, and in an export (F4, read-only): a record behind its text
// stands in `Waiting for your yes` and no longer in Worth a look, and opens on its tab Record; each file of edit lines
// that waits beside a text is a line of its own, named with the command that opens it; a proposal opens Changes, which gives the command that keeps it
// with its witness, and that command, run in the folder, writes it; an export draws the group with no link to
// Changes, says once why, keeps the link to the record, and underlines a name only in a link.

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { REPO_ROOT, runBase } from '../../lib/harness.mjs';
import { snapshotFolder, watchCalls } from './flow.mjs';

const RECORD = 'records.md#opening-check';
const NEW_LINE = 'Groups confirm their arrival time the day before.';
const EDITS = ['.proposed/hand.edits', '.proposed/second.edits'];

/** @param {any} t */
async function recordWaits(t) {
  await t.open('folder&lang=en&theme=light');
  await t.visible('folder-waiting-record');
  await t.visible('folder-waiting-edits');
  const edits = await t.page.locator('[data-el="folder-waiting-edits"]').allInnerTexts();
  t.equal(JSON.stringify(EDITS.map((file) => edits.filter((/** @type {string} */ text) => text.includes(`base change --edits ${file}`)).length)), JSON.stringify([1, 1]), `each file of edit lines is one line named with its command: ${JSON.stringify(edits)}`);
  t.equal(await t.page.locator('[data-el="folder-waiting-edits"] a, [data-el="folder-waiting-edits"] button').count(), 0, 'the line of a file of edit lines holds a control');
  t.equal(await t.page.locator('[data-el="folder-waiting-proposal"]').count(), 1, 'the text that waits beside the files of edit lines is not its own line');
  const lookLinks = await t.page.locator(`[data-el="folder-zone-look"] a[href*="opening-check"]`).count();
  t.equal(lookLinks, 0, 'Worth a look still lists the record behind its text');
  await t.axe('the Folder of a read-only server where a record waits');
  await t.click('folder-waiting-record');
  await t.visible('thing-record-status');
  const hash = await t.page.evaluate(() => location.hash);
  const params = new URLSearchParams(hash.slice(hash.indexOf('&') + 1));
  t.equal(`${hash.split('&')[0]} ${params.get('at')} ${params.get('tab')}`, `#thing ${RECORD} delivery`, 'the record opens on its tab Record');
}

/** @param {any} t @param {Array<{ name: string, args: any }>} calls */
async function proposalReadOnly(t, calls) {
  await t.open('folder&lang=en&theme=light');
  await t.page.reload();
  await t.click('folder-waiting-proposal');
  await t.visible('change-btn-copy-cli');
  const command = (await t.page.locator('.cli-box code').first().innerText()).trim();
  t.equal(/^base keep 'v3:[0-9a-f]+' --put 'policy\.md=\.proposed\/policy\.md\.txt'$/.test(command), true, `the command of a read-only page: ${command}`);
  t.equal(calls.some((c) => c.name === 'keep'), false, 'a write sent by a read-only page');
  const base = `"${process.execPath}" "${join(REPO_ROOT, 'dist', 'base.mjs')}"`;
  const ran = spawnSync('/bin/sh', ['-c', command.replace(/^base /, `${base} `)], { cwd: t.folder, encoding: 'utf8' });
  t.equal(ran.status, 0, `the command ended with ${ran.status}: ${ran.stderr}`);
  t.equal(t.read('policy.md').includes(NEW_LINE), true, 'the file after the command');
}

/** @param {any} t @param {string} file */
async function exportDrawsIt(t, file) {
  const context = await t.page.context().browser().newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light', locale: 'en-US', timezoneId: 'Europe/Zurich', reducedMotion: 'reduce' });
  try {
    await context.setOffline(true);
    const page = await context.newPage();
    await page.goto(`${pathToFileURL(file).href}#folder&lang=en&theme=light`);
    const el = (/** @type {string} */ id) => page.locator(`[data-el="${id}"]`).first();
    await el('folder-waiting').waitFor({ state: 'visible', timeout: 10000 });
    const tags = await page.locator('[data-el^="folder-waiting-"]:not([data-el="folder-waiting-list"])').evaluateAll((/** @type {Element[]} */ els) => els.map((e) => `${e.getAttribute('data-el')} ${e.tagName}`));
    t.equal(JSON.stringify(tags), JSON.stringify(['folder-waiting-proposal SPAN', 'folder-waiting-record A']), 'the lines of an export');
    t.equal(await page.locator('[data-el="folder-waiting"] p.muted').count(), 1, 'the export does not say once why a line is no link');
    const underlined = await page.locator('[data-el^="folder-waiting-"] .open-work-thing').evaluateAll((/** @type {Element[]} */ els) => els.map((e) => `${e.closest('[data-el]')?.getAttribute('data-el')} ${getComputedStyle(e).textDecorationLine}`));
    t.equal(JSON.stringify(underlined), JSON.stringify(['folder-waiting-proposal none', 'folder-waiting-record underline']), 'a name is underlined outside a link, or not inside one');
    await t.judge(page, 'export: Waiting for your yes', readFileSync(file, 'utf8'));
  } finally {
    await context.close();
  }
}

export const journey = {
  id: 'J24',
  title: 'J24 Waiting for your yes on a read-only server and in an export: a stale record, two files of edit lines beside a text, a proposal kept by its command (F4)',
  fixture: 'F4',
  flags: [],
  globals: (/** @type {any} */ f) => ['--config', f.F4config],
  /** @param {any} t */
  async run(t) {
    const folder = snapshotFolder(t.folder);
    const calls = watchCalls(t.page);
    const tt = Object.assign(Object.create(t), { read: folder.read });
    const policy = folder.read('policy.md').replace('## Deposit', `${NEW_LINE}\n\n## Deposit`);
    try {
      mkdirSync(join(t.folder, '.proposed'), { recursive: true });
      folder.write(EDITS[0], '["set","reception/group-booking","Due","2027-06-01"]\n');
      folder.write(EDITS[1], '["set","reception/group-booking","Due","2027-06-02"]\n');
      folder.write('.proposed/policy.md.txt', policy);
      await t.step('a record behind its text, a text and two files of edit lines wait, one line each; the record opens on its tab Record', () => recordWaits(t));
      for (const file of EDITS) unlinkSync(join(t.folder, file));
      const file = join(t.work, 'rich.html');
      const made = runBase(['-C', t.folder, '--config', t.fixtures.F4config, 'serve', '--export', file]);
      t.equal(made.status, 0, `serve --export: ${made.stderr}`);
      await t.step('a proposal opens Changes, which gives the command that keeps it, and the command writes it', () => proposalReadOnly(tt, calls));
      await t.step('an export draws the group with no link to Changes, says once why, and links to the record', () => exportDrawsIt(t, file));
    } finally {
      folder.restore();
    }
  },
};
