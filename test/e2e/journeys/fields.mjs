// Every field the page draws has a name that is not its placeholder: a label around it, a label for its id, an
// aria-label or an aria-labelledby that resolves to text. And every tab list follows the pattern of tabs: exactly one
// tab in the order of Tab, the selected one. Checked on each screen and form a person reaches, each of which must
// show at least the fields it is known to draw, so that a screen that drew none would not pass for a screen whose
// fields are all named.

const unnamedFields = (page) => page.evaluate(() => {
  const out = [];
  let checked = 0;
  for (const n of document.querySelectorAll('input:not([type="hidden"]), textarea, select')) {
    // A field drawn in a box (a checkbox drawn by its label, a field of a fixed dialog included) counts.
    if (n.getClientRects().length === 0) continue;
    checked++;
    const label = n.closest('label') || (n.id && document.querySelector(`label[for="${CSS.escape(n.id)}"]`));
    const aria = (n.getAttribute('aria-label') || '').trim();
    const by = (n.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)).filter(Boolean);
    const named = (label && label.textContent.trim()) || aria || by.some((x) => x.textContent.trim());
    if (!named) out.push(n.getAttribute('data-el') || n.id || n.outerHTML.slice(0, 80));
  }
  return { out, checked };
});

const badTablists = (page) => page.evaluate(() => [...document.querySelectorAll('[role="tablist"]')].map((list) => {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const inOrder = tabs.filter((x) => x.tabIndex === 0);
  const selected = tabs.filter((x) => x.getAttribute('aria-selected') === 'true');
  return inOrder.length === 1 && selected.length === 1 && inOrder[0] === selected[0] ? null : `${list.getAttribute('data-el') || 'tablist'}: ${inOrder.length} in the order of Tab, ${selected.length} selected`;
}).filter(Boolean));

// The fields each mode of Try draws on mountain-hut, measured on the page. Tool draws the address and the values:
// the witness field comes only with a tool whose effect is not attest, and no tool is picked here.
const TRY_FIELDS = { 'try-nav-walk': 1, 'try-nav-words': 1, 'try-nav-row': 2, 'try-nav-tool': 2, 'try-nav-examples': 1, 'try-nav-finder': 1 };

export const journey = {
  id: 'fields',
  title: 'Fields: every field is named, every tab list has one tab in the order of Tab (F1)',
  fixture: 'F1',
  flags: ['--write', '--run'],
  async run(t) {
    const page = t.page;
    // `min` is the number of fields the screen is known to draw at least.
    const check = async (where, min) => {
      const { out, checked } = await unnamedFields(page);
      t.equal(checked >= min, true, `${where}: ${checked} fields checked, where the screen draws ${min} at least`);
      t.equal(out.join(', '), '', `${where}: fields with no name`);
      t.equal((await badTablists(page)).join('; '), '', `${where}: tab lists`);
    };

    await t.step('Folder, with the date of Open work open', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-filter-input');
      await check('Folder', 2);
      await t.click('folder-as-of-btn');
      await t.visible('folder-as-of-input');
      await check('Folder with the date field', 3);
    });

    await t.step('Thing, its feedback form and its editor', async () => {
      await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
      await t.visible('thing-text-panel');
      await check('Thing', 0);
      await t.click('thing-btn-add-feedback');
      await t.visible('thing-feedback-form');
      await check('Thing with the feedback form', 3);
      await t.click('thing-btn-edit');
      await t.visible('thing-edit-field');
      await check('Thing with the editor', 1);
    });

    await t.step('Try, in each of its modes', async () => {
      await t.open('try&lang=en&theme=light');
      await t.visible('try-panel');
      for (const mode of ['try-nav-walk', 'try-nav-words', 'try-nav-row', 'try-nav-tool', 'try-nav-examples', 'try-nav-finder']) {
        await t.click(mode);
        await t.visible('try-panel');
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        await check(`Try, ${mode}`, TRY_FIELDS[mode]);
      }
    });

    await t.step('Change, Documentation and the palette', async () => {
      await t.open('change&lang=en&theme=light');
      await t.visible('change-edits-section');
      await check('Change', 1);
      await t.open('docs&lang=en&theme=light');
      await t.visible('docs-screen');
      await check('Documentation', 0);
      await t.click('btn-palette');
      await t.visible('palette-input');
      await check('the palette', 2);
    });
  },
};
