// J23. The return to the tab (F1, with --write): Lou has Studio open on the Folder. A return to the tab while the
// folder is unchanged reads `check` once and says nothing; an agreed file written outside Studio, then a return,
// raises the banner of the changed folder with `See what changed` and `Reload`, the screen staying as it was drawn;
// the link opens Changes read afresh, its section `Not yet agreed` in focus and naming the file; back on the Folder the
// file waits under `Waiting for your yes`, and its line opens the same section. Played in English and in French.

import { leaveAndReturn, said, settled, snapshotFolder, watchCalls } from './flow.mjs';

const ALLERGY = '### Record every dietary allergy before service\n';

/** @param {any} t @param {Array<{ name: string, args: any }>} calls */
async function returnReadsOnce(t, calls) {
  const before = calls.length;
  const answered = t.page.waitForResponse((/** @type {any} */ r) => r.url().endsWith('/mcp') && /"name":"check","arguments":\{\}/.test(r.request().postData() || ''));
  await leaveAndReturn(t.page);
  await answered;
  await settled(t.page);
  t.equal(JSON.stringify(calls.slice(before)), JSON.stringify([{ name: 'check', args: {} }]), 'the calls of a return to the tab');
  t.equal(await t.el('banner-stale-folder').count(), 0, 'the banner of a changed folder over a folder that did not change');
}

/** @param {any} t @param {Array<{ name: string, args: any }>} calls @param {string} lang */
async function bannerOnReturn(t, calls, lang) {
  t.write('AGENTS.md', t.read('AGENTS.md').replace(ALLERGY, `${ALLERGY}May be replaced.\n`));
  const before = calls.length;
  await leaveAndReturn(t.page);
  await t.visible('banner-stale-folder');
  await t.visible('btn-stale-reload');
  await t.visible('banner-stale-changes');
  t.equal((await t.el('banner-stale-changes').innerText()).trim(), said(lang, 'S.chrome.stale_changes'), 'the link of the banner');
  t.equal(JSON.stringify(calls.slice(before).map((c) => c.name)), JSON.stringify(['check']), 'the calls of the return');
  t.equal(await t.el('folder-waiting').count(), 0, 'the screen did not stay as it was drawn');
  await t.axe('the banner of a changed folder on a return to the tab');
}

/** @param {any} t */
async function seeWhatChanged(t) {
  await t.click('banner-stale-changes');
  await t.page.waitForFunction(() => /^#change(&|$)/.test(location.hash) && !document.querySelector('#screen[aria-busy]'));
  await t.visible('change-disk-files');
  t.equal((await t.el('change-disk-files').innerText()).includes('AGENTS.md'), true, 'Not yet agreed names the file written outside Studio');
  t.equal(await focusIn(t), 'H2 in change-disk-section', 'the focus after See what changed');
  t.equal(await t.el('banner-stale-folder').count(), 0, 'the banner over Changes read afresh');
}

// The element that holds the focus, and the data-el of the nearest element around it that has one.
/** @param {any} t @returns {Promise<string>} */
const focusIn = (t) => t.page.evaluate(() => {
  const a = document.activeElement;
  return a ? `${a.tagName} in ${a.closest('[data-el]')?.getAttribute('data-el')}` : '';
});

/** @param {any} t @param {string} lang */
async function waitsOnTheFolder(t, lang) {
  await t.open(`folder&lang=${lang}&theme=light`);
  await t.visible('folder-waiting-not-agreed');
  t.equal((await t.el('folder-waiting-not-agreed').innerText()).includes(said(lang, 'S.folder.waiting.not_agreed', { n: 1 })), true, 'the line counts one file not yet agreed');
  t.equal((await t.el('folder-waiting-not-agreed').innerText()).includes('AGENTS.md'), true, 'the line names the file');
  await t.click('folder-waiting-not-agreed');
  await t.page.waitForFunction(() => /^#change(&|$)/.test(location.hash) && !document.querySelector('#screen[aria-busy]'));
  await t.visible('change-disk-files');
  t.equal(await focusIn(t), 'H2 in change-disk-section', 'the focus after the line of the files not yet agreed');
}

/** @param {string} lang */
function journeyIn(lang) {
  return {
    id: lang === 'en' ? 'J23' : `J23-${lang}`,
    title: `J23 Return to the tab, ${lang}: Lou comes back after a write outside Studio, sees the banner and follows See what changed to Not yet agreed (F1)`,
    fixture: 'F1',
    flags: ['--write'],
    /** @param {any} t */
    async run(t) {
      const folder = snapshotFolder(t.folder);
      const calls = watchCalls(t.page);
      const tt = Object.assign(Object.create(t), { write: folder.write, read: folder.read });
      try {
        await t.step('Lou has Studio open on the Folder', async () => {
          await t.open(`folder&lang=${lang}&theme=light`);
          await t.visible('folder-zone-ways');
          t.equal(await t.el('folder-waiting').count(), 0, 'a group of what waits on the hut as built');
        });
        await t.step('a return to the tab with the folder unchanged reads check once and says nothing', () => returnReadsOnce(t, calls));
        await t.step('a write outside Studio, then a return: the banner, and the screen as it was drawn', () => bannerOnReturn(tt, calls, lang));
        await t.step('See what changed opens Changes read afresh, on Not yet agreed, which names the file', () => seeWhatChanged(t));
        await t.step('back on the Folder the file waits for a yes, and its line opens Not yet agreed', () => waitsOnTheFolder(t, lang));
      } finally {
        folder.restore();
      }
    },
  };
}

export const journey = journeyIn('en');
export const journeyFr = journeyIn('fr');
