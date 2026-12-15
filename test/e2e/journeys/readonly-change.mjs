import { WITNESS_DIGITS } from '../../../src/core/witness.mjs';
// A read-only server (no --write) stages an edit as any server does and gives the command that writes it: the sheet
// You confirm shows that command instead of Write, the edit can be kept in the active change, and Change gives the
// same kind of command. Each command carries the witness of the preview it follows. The sheet keeps Tab inside it.

const WITNESS = new RegExp(`\\| base keep '(v3:[0-9a-f]{${WITNESS_DIGITS}})' --edits -$`);

export const journey = {
  id: 'readonly-change',
  title: 'Read-only: feedback gives a command with --expect, kept in Change, which gives one too (F1, no --write)',
  fixture: 'F1',
  flags: [],
  async run(t) {
    const page = t.page;
    const previews = [];
    page.on('response', async (response) => {
      if (!response.url().endsWith('/mcp') || response.request().method() !== 'POST') return;
      const sent = JSON.parse(response.request().postData() || '{}');
      if (!sent.params || sent.params.name !== 'change') return;
      try { previews.push((await response.json()).result.structuredContent.result.witness); } catch { previews.push(null); }
    });
    const lastWitness = () => previews.filter(Boolean).pop();

    await t.step('a feedback on a read-only server opens You confirm with the command, and Copy CLI command in place of Write', async () => {
      await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
      await t.visible('thing-btn-add-feedback');
      await t.click('thing-btn-add-feedback');
      await t.visible('thing-feedback-form');
      await page.locator('#thing-fb-happened').fill('The key box was empty.');
      await t.el('thing-feedback-form').locator('button[type="submit"]').click();
      await t.visible('confirm-sheet');
      // On a read-only server the filled button of the sheet copies the command: it never says Write.
      t.equal((await t.el('confirm-btn-write').innerText()).trim(), 'Copy command', 'the filled button of the sheet on a read-only server');
      const cli = (await t.el('confirm-sheet').locator('.cli-box code').innerText()).trim();
      const m = WITNESS.exec(cli);
      t.equal(Boolean(m), true, `the command of the sheet ends with base keep and a witness: ${cli}`);
      t.equal(cli.includes(' | base keep '), true, 'the command pipes the change into base keep');
      t.equal(m[1], lastWitness(), 'the witness of the command and that of the preview');
    });

    await t.step('the sheet keeps Tab and Shift-Tab inside it', async () => {
      const inside = () => page.evaluate(() => Boolean(document.activeElement && document.activeElement.closest('[data-el="confirm-sheet"]')));
      for (const key of ['Tab', 'Shift+Tab']) {
        for (let i = 0; i < 8; i++) {
          await page.keyboard.press(key);
          t.equal(await inside(), true, `the focus after ${i + 1} x ${key} in the sheet`);
        }
      }
    });

    await t.step('the edit kept in the active change is given on Change with a command and its witness', async () => {
      await t.click('confirm-btn-batch');
      await t.gone('confirm-sheet');
      await t.open('change&lang=en&theme=light');
      await t.visible('change-edits-section');
      await t.visible('change-btn-copy-cli');
      const cli = (await t.el('main-content').locator('.cli-box code').first().innerText()).trim();
      const m = WITNESS.exec(cli);
      t.equal(Boolean(m), true, `the command of Change ends with base keep and a witness: ${cli}`);
      t.equal(m[1], lastWitness(), 'the witness of the command of Change and that of its preview');
      t.equal(await t.el('change-btn-write').count(), 0, 'Write... on a read-only server');
    });
  },
};
