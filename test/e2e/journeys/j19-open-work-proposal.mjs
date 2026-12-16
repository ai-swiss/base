// J19. The rich folder (F4 with its configuration) when more is open than Open work shows, and an extension that
// proposes a change: Open work shows its first rows and a button that shows them all; the proposal of a frame waits
// on Changes in a banner that names the extension, enters the active change only by Keep, and writes nothing.

import { runBase } from '../../lib/harness.mjs';
import { changeCount, snapshotFolder, watchCalls } from './flow.mjs';

// The digest of the folder as the program reads it.
const digestOf = (dir) => JSON.parse(runBase(['-C', dir, '--json', 'check']).stdout).digest;

// More open feedback items than Open work shows at first, written by the program so that its pages stay true.
function moreOpenWork(dir) {
  const item = (n, day) => ['write', 'file', `feedback/fb-202705${day}-e2e${n}-item-${n}.md`, `---\nid: fb-202705${day}-e2e${n}\nreported: 2027-05-${day}\nreporter: Team\nseverity: low\nstatus: open\n---\n# Item ${n}\n\nSomething to look at.\n`];
  const change = [item(1, '13'), item(2, '14'), item(3, '15'), item(4, '16')].map((e) => JSON.stringify(e) + '\n').join('');
  const preview = JSON.parse(runBase(['-C', dir, '--json', 'change', '--edits', '-'], { input: change }).stdout);
  if (preview.exit !== 0 || !preview.result?.witness) throw new Error(`fixture F4: four more feedback items refused: ${JSON.stringify(preview.refusal || preview.findings)}`);
  const written = JSON.parse(runBase(['-C', dir, '--json', 'keep', preview.result.witness, '--edits', '-'], { input: change }).stdout);
  if (written.exit !== 0) throw new Error(`fixture F4: four more feedback items not written: ${JSON.stringify(written.refusal)}`);
}

export const journey = {
  id: 'J19',
  title: 'J19 Open work longer than its list, and the proposal of an extension kept from Changes, with nothing written (F4)',
  fixture: 'F4',
  flags: ['--write', '--run'],
  globals: (f) => ['--config', f.F4config],
  async run(t) {
    const page = t.page;
    const folder = snapshotFolder(t.folder);
    const calls = watchCalls(page);
    // The digest of the folder before the frame proposes, held against the digest after Keep.
    let digest = '';
    try {
      await t.step('Open work shows its first rows and a button that shows them all, which the fragment keeps', async () => {
        moreOpenWork(t.folder);
        await t.open('folder&lang=en&theme=light');
        await t.visible('folder-open-work-list');
        const shown = await t.el('folder-open-work-list').locator('li').count();
        await t.visible('folder-btn-show-all-open');
        const all = Number(/\d+/.exec(await t.el('folder-btn-show-all-open').innerText())[0]);
        t.equal(all > shown, true, `Show all says ${all} rows, ${shown} are shown`);
        await t.click('folder-btn-show-all-open');
        await page.waitForFunction(() => /[#&]show=[^&]*open/.test(location.hash));
        await page.waitForFunction((n) => document.querySelectorAll('[data-el="folder-open-work-list"] li').length === n, all);
        t.equal(await t.el('folder-btn-show-all-open').count(), 0, 'Show all once every row is shown');
      });

      await t.step('a frame proposes a change: the page stages it, opens Changes, and writes nothing', async () => {
        digest = digestOf(t.folder);
        await t.open('folder&lang=en&theme=light');
        await t.visible('tab-ext');
        await t.click('tab-ext');
        await t.visible('ext-frame-iframe');
        const frame = await (await t.el('ext-frame-iframe').elementHandle()).contentFrame();
        await frame.waitForFunction(() => typeof window.probePropose === 'function');
        await frame.evaluate(() => window.probePropose('["set","reception/group-booking","Due","2027-06-01"]\n', 'Move the date of the group booking.'));
        // The page answers the frame, then opens Changes, which takes the frame away.
        await page.waitForFunction(() => /^#change(&|$)/.test(location.hash));
        t.equal(calls.some((c) => c.name === 'keep'), false, 'a write sent by a proposal');
      });

      await t.step('Changes holds the proposal in a banner that names the extension, and Keep puts it in the active change', async () => {
        await t.visible('change-ext-banner');
        const said = (await t.el('change-ext-banner').innerText()).trim();
        t.equal(said.startsWith('from Probe') && said.includes('Move the date of the group booking.'), true, `the banner of the proposal: ${said}`);
        await t.el('change-ext-banner').getByRole('button', { name: 'Keep' }).click();
        await changeCount(page, 1);
        t.equal(calls.some((c) => c.name === 'keep'), false, 'a write sent by Keep');
        t.equal(digestOf(t.folder), digest, 'the digest of the folder after Keep');
      });
    } finally {
      folder.restore();
    }
  },
};
