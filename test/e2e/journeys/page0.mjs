import { WITNESS_DIGITS } from '../../../src/core/witness.mjs';
// Page 0 of a folder that is not a BASE yet (Hut, ordinary documents, no AGENTS.md). On a server that writes, the card
// holds the words of the table of Page 0 in the program spec, the chrome excepted: the folder named, the two files
// with their jobs, the guarantee, the title field filled with the name of the folder, Start..., the prompt button and
// the finding. On a read-only server the card gives instead the command to copy, which carries the witness of the
// preview the page asked for.

const WITNESS = new RegExp(`\\| base keep '(v3:[0-9a-f]{${WITNESS_DIGITS}})' --edits -$`);
const wordsOf = (text) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));

export const journey = {
  id: 'page0',
  title: 'Page 0: the card holds the 36 words of its rows in the spec table (F0, --write)',
  fixture: 'F0',
  flags: ['--write'],
  async run(t) {
    await t.step('the card of Page 0 holds the words of its rows of the table, and the title field the name of the folder', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('page0-card');
      await t.visible('page0-btn-start');
      const card = wordsOf(await t.el('page0-card').innerText());
      const title = await t.el('page0-title-input').inputValue();
      t.equal(title, 'Hut', 'the title field');
      // The spec counts the words of the whole screen (program §5.11, Page 0 and Page 1): those of the card are held
      // here, and those of the chrome, which make up the rest, right below.
      // `start` adds AGENTS.md alone since lot V5b (promise D4): the row of CLAUDE.md and its ten words left the card.
      t.equal(card.length + wordsOf(title).length, 36, `the words of the card: ${card.join(' ')} + ${title}`);
      const chrome = wordsOf(await t.el('chrome-header').innerText()).join(' ');
      t.equal(chrome, 'AI SWISS BASE Studio More', 'the words of the chrome');
    });

    await t.step('Page 0 has no tabs: the menu More holds the one entry for help, named Docs', async () => {
      await t.click('chrome-menu-btn');
      await t.visible('btn-guide');
      t.equal((await t.el('btn-guide').innerText()).trim(), 'Docs', 'the entry for help in the menu of Page 0');
      await t.page.keyboard.press('Escape');
      await t.gone('chrome-menu');
    });
  },
};

export const readonlyJourney = {
  id: 'readonly-page0',
  title: 'Page 0 read-only: the command to copy carries the witness of the preview (F0, no --write)',
  fixture: 'F0',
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

    await t.step('the command of Page 0 pipes the start into base keep with the witness of the print', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('page0-readonly-cli');
      t.equal(await t.el('page0-btn-start').count(), 0, 'Start... on a read-only server');
      const cli = (await t.el('page0-readonly-cli').locator('code').innerText()).trim();
      const m = WITNESS.exec(cli);
      t.equal(Boolean(m), true, `the command of Page 0 ends with base keep and a witness: ${cli}`);
      t.equal(cli.startsWith("printf '%s\\n' '[\"start\",\"Hut\"]' | base keep "), true, `the command prints the start of Hut into base keep: ${cli}`);
      t.equal(previews.length >= 1, true, 'the page asked for no preview');
      t.equal(m[1], previews[previews.length - 1], 'the witness of the command and that of the preview');
    });
  },
};
