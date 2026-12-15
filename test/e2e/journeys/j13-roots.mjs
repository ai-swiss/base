// J13. Several folders (--folders hut=<F1> dupont=<F2>): the selector names each root by its title and its name; the
// root chosen is written in the fragment and carried by every call that follows, in the property `folder` that a
// server of several folders requires of each call.

import { hashOf, watchCalls } from './flow.mjs';

export const journey = {
  id: 'J13',
  title: 'J13 Roots: the selector names each root by title and name, and the root chosen is in the fragment and in every call',
  fixture: 'F1',
  flags: (f) => ['--folders', `hut=${f.F1}`, '--folders', `dupont=${f.F2}`],
  async run(t) {
    const page = t.page;
    const calls = watchCalls(page);

    await t.step('the selector names each root by its title and its name on the command line', async () => {
      await t.open('folder&lang=en&theme=light');
      await t.visible('folder-zone-ways');
      await t.visible('chrome-root-select');
      await page.waitForFunction(() => [...document.querySelectorAll('[data-el="chrome-root-select"] option')].every((o) => /\(.+\)$/.test(o.textContent.trim())));
      const names = await t.el('chrome-root-select').locator('option').allInnerTexts();
      t.equal(names.map((n) => n.trim()).join(' | '), 'Cabane du Grand Lue (hut) | Dupont SA Quote Assistant (dupont)', 'the roots of the selector');
      t.equal(await t.el('chrome-root-title').count(), 0, 'the title of the folder beside a selector');
    });

    await t.step('the root chosen is written in the fragment and carried by every call', async () => {
      const before = calls.length;
      await t.el('chrome-root-select').selectOption('dupont');
      await page.waitForFunction(() => /[#&]root=dupont(&|$)/.test(location.hash));
      await t.visible('folder-zone-ways');
      const after = calls.slice(before);
      t.equal(after.length > 0 && after.every((c) => c.args.folder === 'dupont'), true, `the folder of the calls after the choice: ${after.map((c) => c.name + ':' + c.args.folder).join(', ')}`);
      t.equal(after.some((c) => 'root' in c.args), false, `a call that still sends root: ${after.filter((c) => 'root' in c.args).map((c) => c.name).join(', ')}`);
      t.equal(/root=dupont/.test(await hashOf(page)), true, 'the fragment after the choice');
    });
  },
};
