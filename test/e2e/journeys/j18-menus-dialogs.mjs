// J18. What the other journeys leave unopened on a healthy folder (F1, --write, a configuration with a German table
// of messages): a language the configuration adds is offered in More and taken; at 390 px in French the tabs scroll
// in their line under a shade and the tab of the screen shown is scrolled into it; `Shape with your assistant` opens its dialog,
// whose button copies the prompt, and whose foot keeps its buttons inside it at every width of the sweep in both
// languages; `New date...` opens its form, whose button is then the one filled; Thing with no
// thing named offers the way back to Folder; and a write of a change that the folder already holds (kept on the
// command line with the same witness: keep answers `unchanged`) says so in a banner, not as a success.

import { runBase } from '../../lib/harness.mjs';
import { dialogFooterFaults, filledControls } from '../lib/invariants.mjs';
import { WIDTHS } from '../states.mjs';
import { TO_END, allowClipboard, clipboardText, oneFilled, readAfterWrite, settled, snapshotFolder, toastSays, watchCalls } from './flow.mjs';

// Prints a change on the command line (`change`), then keeps it with the witness of that print (`keep`), as a person
// does at a terminal: the witness is the one the page was shown for the same change on the same agreed state.
/** @param {string} dir @param {string} change */
function keepOnDisk(dir, change) {
  const printed = JSON.parse(runBase(['-C', dir, '--json', 'change', '--edits', '-'], { input: change }).stdout);
  if (printed.exit !== 0) throw new Error(`the print of the change on the command line was refused: ${JSON.stringify(printed.refusal)}`);
  const kept = JSON.parse(runBase(['-C', dir, '--json', 'keep', printed.result.witness, '--edits', '-'], { input: change }).stdout);
  if (kept.exit !== 0 || kept.result.outcome !== 'kept') throw new Error(`the change was not kept on the command line: ${JSON.stringify(kept.refusal || kept.result)}`);
  return printed.result.witness;
}

export const journey = {
  id: 'J18',
  title: 'J18 Menus and dialogs: a language the configuration adds, the tabs at 390 px in French, Shape with your assistant and its copy, New date..., a write already made (F1)',
  fixture: 'F1',
  flags: ['--write'],
  // The foot of Shape with your assistant is opened at four widths in two languages.
  timeoutMs: 60000,
  // A configuration that names a table of messages for German (fixture F1de): a few labels, the rest in English.
  globals: (f) => ['--config', f.F1de],
  async run(t) {
    const page = t.page;
    const folder = snapshotFolder(t.folder);
    const calls = watchCalls(page);
    await allowClipboard(page);
    try {
      await t.step('More offers Deutsch and Italiano natively, and a configured extra language as its own button', async () => {
        await t.open('folder&lang=en&theme=light');
        await t.visible('folder-zone-ways');
        await t.click('chrome-menu-btn');
        await t.visible('lang-btn-de');
        await t.visible('lang-btn-it');
        await t.visible('lang-btn-extra');
        t.equal((await t.el('lang-btn-de').innerText()).trim(), 'Deutsch', 'German button shows native Deutsch');
        t.equal((await t.el('lang-btn-it').innerText()).trim(), 'Italiano', 'Italian button shows native Italiano');
        await t.click('lang-btn-extra');
        await page.waitForFunction(() => /[#&]lang=es(&|$)/.test(location.hash));
        await page.waitForFunction(() => document.querySelector('[data-el="tab-folder"]').textContent.trim() === 'Carpeta');
        if (!(await t.el('lang-btn-de').isVisible())) await t.click('chrome-menu-btn');
        await t.click('lang-btn-de');
        await page.waitForFunction(() => /[#&]lang=de(&|$)/.test(location.hash));
        await page.waitForFunction(() => document.querySelector('[data-el="tab-folder"]').textContent.trim() === 'Ordner');
        t.equal((await t.el('tab-try').innerText()).trim(), 'Ausprobieren', 'a label the German table holds');
        t.equal((await t.el('tab-change').innerText()).trim() !== 'Changes', true, 'German table is complete with no English fallback');
      });

      await t.step('at 390 px in French every tab lies whole in its line, or the line scrolls under a shade and the last tab, shown, is scrolled into it whole', async () => {
        await page.setViewportSize({ width: 390, height: 844 });
        try {
          // The box of the line within its padding: what lies past it is under the shade or out of the window.
          const inner = () => page.evaluate(() => {
            const nav = document.querySelector('[data-el="chrome-nav"]');
            const r = nav.getBoundingClientRect();
            const s = getComputedStyle(nav);
            return { from: r.left + parseFloat(s.paddingLeft), to: r.right - parseFloat(s.paddingRight), scrolls: nav.scrollWidth > nav.clientWidth, shaded: /gradient/.test(s.backgroundImage) };
          });
          await t.open('folder&lang=fr&theme=light');
          await t.visible('folder-zone-ways');
          // The address changes the language of a page already drawn in another one: the line is measured once its
          // tabs are the French ones, in the font of the page, not while they are drawn again.
          await page.waitForFunction(() => document.querySelector('[data-el="tab-folder"]').textContent.trim() === 'Dossier', null, { timeout: 10000 });
          await page.evaluate(() => document.fonts.ready);
          await settled(page);
          const line = await inner();
          // The French labels may all fit the line (Docs, not Documentation): then each tab lies whole in it, and
          // there is nothing to scroll.
          if (!line.scrolls) {
            const tabs = await page.locator('[data-el="chrome-nav"] [data-tab]').evaluateAll((ns) => ns.map((n) => ({ id: n.getAttribute('data-el'), left: n.getBoundingClientRect().left, right: n.getBoundingClientRect().right })));
            t.equal(tabs.length >= 4, true, `the line holds the tabs of the screens: ${tabs.length}`);
            const cut = tabs.filter((r) => r.left < line.from - 0.5 || r.right > line.to + 0.5).map((r) => r.id);
            t.equal(cut.join(', '), '', 'tabs that do not lie whole in a line that does not scroll');
            return;
          }
          const fourth = page.locator('[data-el="chrome-nav"] [data-tab]').last();
          const id = await fourth.getAttribute('data-el');
          t.equal(/^tab-[a-z]+$/.test(id || ''), true, `the last tab of the line names its screen: ${id}`);
          const right = await fourth.evaluate((n) => n.getBoundingClientRect().right);
          t.equal(right > line.to + 0.5, true, `the last tab runs past the edge of the line that scrolls (${right} px, edge at ${line.to} px)`);
          t.equal(line.shaded, true, 'the line of tabs shows a shade where it scrolls');
          // The screen is opened by its address, so that nothing but the page brings its tab into view.
          await t.open(`${id.slice('tab-'.length)}&lang=fr&theme=light`);
          await page.waitForFunction((el) => document.querySelector(`[data-el="${el}"]`)?.getAttribute('aria-current') === 'page', id, { timeout: 10000 });
          await settled(page);
          const box = await inner();
          const shown = await fourth.evaluate((n) => ({ left: n.getBoundingClientRect().left, right: n.getBoundingClientRect().right }));
          t.equal(shown.left >= box.from - 0.5 && shown.right <= box.to + 0.5, true, `the tab of the screen shown lies whole in the line: ${JSON.stringify({ ...shown, ...box })}`);
        } finally {
          await page.setViewportSize({ width: 1280, height: 900 });
        }
      });

      await t.step('Shape with your assistant opens its dialog; its button copies the prompt and the page says so', async () => {
        await t.open('folder&lang=en&theme=light');
        await page.reload();
        await t.visible('folder-btn-ai');
        await t.click('folder-btn-ai');
        await t.visible('ai-bridge-dialog');
        t.equal(await t.el('ai-bridge-dialog').evaluate((n) => n.getAttribute('aria-modal') === 'true' || n.tagName === 'DIALOG'), true, 'the dialog of Shape with your assistant is modal');
        await t.click('ai-bridge-copy');
        await toastSays(t, /^Copied$/);
        const prompt = await clipboardText(page);
        t.equal(prompt.includes('Cabane du Grand Lue'), true, `the prompt names the folder: ${prompt.slice(0, 160)}`);
        await page.keyboard.press('Escape');
        await t.gone('ai-bridge-dialog');
        t.equal(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-el')), 'folder-btn-ai', 'the focus after Escape');
      });

      await t.step('at every width of the sweep, in French and in English, the buttons of the foot of Shape with your assistant stay inside the dialog', async () => {
        try {
          for (const width of WIDTHS) for (const lang of ['fr', 'en']) {
            await page.setViewportSize({ width, height: 844 });
            await t.open(`thing&at=reception/group-booking&tab=text&lang=${lang}&theme=light`);
            await t.visible('thing-text-panel');
            await t.click('thing-btn-ai');
            await t.visible('ai-bridge-dialog');
            // A preset fills the field of the goal: the dialog as a person sees it once they have chosen.
            await t.el('ai-bridge-dialog').locator('.modal-body .filter-chip').first().click();
            await settled(page);
            const buttons = await t.el('ai-bridge-dialog').locator('.modal-footer button').count();
            t.equal(buttons >= 2, true, `buttons in the foot of the dialog at ${width} px in ${lang}: ${buttons}`);
            t.equal((await dialogFooterFaults(page)).join('; '), '', `the foot of Shape with your assistant at ${width} px in ${lang}`);
            await page.keyboard.press('Escape');
            await t.gone('ai-bridge-dialog');
          }
        } finally {
          await page.setViewportSize({ width: 1280, height: 900 });
        }
      });

      await t.step('New date... opens its form, whose button is then the one filled button of the screen', async () => {
        await t.open('thing&at=policy.md%23deposit&tab=text&lang=en&theme=light');
        // A thing with no date offers `New date...` in its head.
        await t.visible('thing-btn-add-date');
        await t.click('thing-btn-add-date');
        await t.visible('thing-action-form');
        const filled = await filledControls(page, '[data-el="thing-action-form"]');
        t.equal(filled.join(', '), 'in [data-el="thing-action-form"]', 'the filled buttons with New date... open');
        await page.keyboard.press('Escape');
      });

      await t.step('Thing with no thing named in the address offers the way back to Folder, with nothing filled', async () => {
        await t.open('thing&lang=en&theme=light');
        await t.visible('thing-empty');
        t.equal((await t.el('thing-empty').innerText()).includes('Choose a thing on Folder'), true, 'the sentence of an empty Thing');
        await oneFilled(t, 'Thing with no thing', []);
      });

      await t.step('a change the folder already holds is answered unchanged, said in a banner and not as a success', async () => {
        await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
        await t.click('thing-btn-edit');
        await t.el('thing-edit-field').focus();
        await page.keyboard.press(TO_END);
        await page.keyboard.type('\n4. Ask whether the group brings its own guide.');
        await page.keyboard.press('ControlOrMeta+Enter');
        await t.visible('confirm-sheet');
        const preview = calls.filter((c) => c.name === 'change').pop();
        t.equal(typeof preview?.args?.edits, 'string', `the preview sent its change: ${JSON.stringify(preview)}`);
        const confirmed = await page.locator('[data-el="confirm-sheet"] .witness-code').textContent();
        const witness = keepOnDisk(t.folder, preview.args.edits);
        t.equal((confirmed || '').trim(), witness, 'the witness of the sheet, and the one the command line printed for the same change');
        const reread = readAfterWrite(page);
        await t.click('confirm-btn-write');
        await t.visible('banner-write-ack');
        await reread;
        t.equal((await t.el('banner-write-ack').locator('span').first().innerText()).trim(), 'There was nothing to keep: the agreed state already said this.', 'the banner of a change already kept');
        t.equal(calls.filter((c) => c.name === 'keep').length, 1, 'keeps sent');
        await oneFilled(t, 'the thing after a write already made', []);
      });
    } finally {
      folder.restore();
    }
  },
};
