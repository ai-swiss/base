// J09. The modes of Try. On F1 (--run, and the allowance file F1allow that names the tool, since the server runs a
// tool only where that file lists it): a tool is run by the keyboard alone, its inputs named and typed, its banner
// ticked (calc-stay declares `Effect: hut.price.compute (none)`, and a tool with an `Effect:` line runs only once its
// banner is ticked, program 5.3), an example row filling them; the walk and the search by words answer in words; a mode that needs a model says, as a
// notice, that none is plugged in. On F2 (--run, no grant): a tool with an effect runs only once its effect is
// ticked, and is then refused for want of a grant; a tool of the mode (attest) never runs from here.

import { SELECT_ALL, byEl, oneFilled, settled, tabTo, watchCalls } from './flow.mjs';

const answer = (/** @type {any} */ page) => page.locator('[data-region="try.answer"] > *').first();

export const journey = {
  id: 'J09',
  title: 'J09 Try: a tool run by keyboard with named inputs and an example row, walk, words, no module said as a notice (F1)',
  fixture: 'F1',
  flags: (/** @type {Record<string, string>} */ f) => ['--run', '--allowances', f.F1allow],
  async run(t) {
    const page = t.page;
    const calls = watchCalls(page);

    await t.step('a tool is chosen by its chip and its inputs are fields named with their type', async () => {
      await t.open('try&lang=en&theme=light');
      await t.visible('try-panel');
      await tabTo(page, byEl('try-nav-tool'));
      await page.keyboard.press('Enter');
      await page.locator('#try-input-tool').waitFor();
      await tabTo(page, '.try-picker .filter-chip');
      t.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'calc-stay', 'the chip of the tool says its name, without the word Tool');
      await page.keyboard.press('Enter');
      await page.locator('#try-tool-arg-3').waitFor();
      // The name a screen reader says for each input, as the accessibility tree of the browser computes it: the name
      // of the input, then its type. The label draws the two with no space between them, so the name runs them
      // together ("nightsnumber"); the pattern takes a separator once the label gives one, and must then require it.
      const names = [];
      for (const i of [0, 1, 2, 3]) {
        const snapshot = await page.locator('#try-tool-arg-' + i).ariaSnapshot();
        names.push((/"(.*)"/.exec(snapshot) || [null, `(no name: ${snapshot})`])[1]);
      }
      const expected = ['nights', 'guests', 'rate_chf', 'deposit_percent'].map((name) => new RegExp(`^${name}\\W*number\\W*$`));
      t.equal(names.every((name, i) => expected[i].test(name)), true, `the accessible names of the inputs, each its name then its type: ${names.join(' | ')}`);
      await tabTo(page, byEl('try-effect-checkbox'));
      await page.keyboard.press('Space');
      await settled(page);
      await oneFilled(t, 'Try, Run a tool', ['try-btn-run']);
    });

    await t.step('an example row fills the inputs, and Enter runs the tool with them', async () => {
      await tabTo(page, '[data-region="try.tool"] .try-picker .filter-chip');
      await page.keyboard.press('Enter');
      await settled(page);
      const filled = await page.evaluate(() => [0, 1, 2, 3].map((i) => document.querySelector('#try-tool-arg-' + i).value).join(','));
      t.equal(/^[\d.]+(?:,[\d.]+){3}$/.test(filled), true, `the inputs after the example row: ${filled}`);
      await tabTo(page, '#try-tool-arg-0');
      await page.keyboard.press(SELECT_ALL);
      await page.keyboard.type('3');
      await page.keyboard.press('Enter');
      await answer(page).waitFor();
      const run = calls.filter((c) => c.name === 'run').pop();
      t.equal(run.args.address, 'reception/pricing-tools#tool-calc-stay', 'the tool run');
      const names = ['nights', 'guests', 'rate_chf', 'deposit_percent'];
      t.equal(run.args.values.join(','), ['3', ...filled.split(',').slice(1)].map((v, i) => `${names[i]}=${v}`).join(','), 'the values sent, each at its input name');
      const text = await page.locator('[data-region="try.answer"]').innerText();
      t.equal(/total=\d+\.\d{2} CHF/.test(text) && text.includes('The script ran.'), true, `the answer of the run: ${text.slice(0, 160)}`);
    });

    await t.step('the walk of a way of working and the search by words answer in words', async () => {
      await t.click('try-nav-walk');
      await page.locator('#try-input-walk').fill('reception/group-booking');
      await page.keyboard.press('Enter');
      await page.locator('[data-region="try.answer"] .walk-list').waitFor();
      t.equal(await page.locator('[data-region="try.answer"] .walk-step').count() >= 5, true, 'steps of the walk');
      // The address was typed, not chosen by its chip: the chips are drawn again with the answer, and the one of the
      // way walked is the one pressed.
      const pressed = await page.locator('[data-el="try-panel"] .try-picker .filter-chip[aria-pressed="true"]').allInnerTexts();
      t.equal(pressed.map((s) => s.trim()).join(', '), 'Group booking', 'the chips pressed after a walk run by Enter');
      await oneFilled(t, 'Try, Walk a way of working', ['try-btn-run']);
      await t.click('try-nav-words');
      await page.locator('#try-input-words').fill('group deposit');
      await page.keyboard.press('Enter');
      await t.visible('try-found');
      t.equal(JSON.stringify(calls.filter((c) => c.name === 'find').pop().args.words), '["group","deposit"]', 'the words sent');
    });

    await t.step('a finder request answers with the shipped built-in finder (AR5 C), and R06 no module renders as a notice', async () => {
      await t.click('try-nav-finder');
      await page.locator('#try-input-finder').fill('a club wants beds');
      await page.keyboard.press('Enter');
      await page.locator('[data-region="try.answer"] > *').first().waitFor({ timeout: 10000 });
      t.equal(await t.el('refusal-box').count(), 0, 'a refusal box for a finder request');
      // When a configured finder module is absent (`R06 no module`), Try renders the notice box instead of a refusal.
      // Each request the stand-in answers is awaited before the route is taken away: a request still fetching when
      // the route goes would be answered twice.
      const answering = new Set();
      await page.route('**/mcp', (route) => {
        const done = standIn(route);
        answering.add(done);
        return done.finally(() => answering.delete(done));
      });
      async function standIn(/** @type {any} */ route) {
        const raw = route.request().postData() || '';
        let req;
        try { req = JSON.parse(raw); } catch { req = null; }
        if (req?.method === 'tools/call' && req?.params?.name === 'test' && req?.params?.arguments?.request) {
          const orig = await route.fetch();
          const origJson = await orig.json();
          const realEnv = origJson?.result?.structuredContent || {};
          const env = {
            base: '2.0', issue: '2.0', form: 3, format: '2.0', operation: 'test',
            arguments: req.params.arguments, source: 'disk', state: realEnv.state || ['valid'], digest: realEnv.digest || null,
            exit: 2, refusal: { code: 'R06', cause: 'no module', message: 'No finding module is configured.', argument: 'finding' },
            findings: [], result: null, head: [], next: [],
          };
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { isError: true, content: [{ type: 'text', text: JSON.stringify(env) }], structuredContent: env } }),
          });
          return;
        }
        await route.continue();
      }
      await page.locator('#try-input-finder').fill('needs a plugged-in module');
      await page.keyboard.press('Enter');
      await t.visible('try-no-module');
      await Promise.all([...answering]);
      await page.unroute('**/mcp');
      t.equal(await t.el('refusal-box').count(), 0, 'a refusal box for R06 no module');
    });
  },
};

export const effect = {
  id: 'J09-effect',
  title: 'J09 Try, the lock of an effect: Run stays off until the effect is ticked, no grant refuses it, attest never runs (F2)',
  fixture: 'F2',
  flags: ['--run'],
  async run(t) {
    const page = t.page;

    await t.step('a tool with an effect says it, and Run stays off until the person ticks it', async () => {
      await t.open('try&lang=en&theme=light');
      await t.visible('try-panel');
      await t.click('try-nav-tool');
      await page.locator('#try-input-tool').fill('dispatch#tool-send-quote');
      await t.visible('try-effect-banner');
      const banner = (await t.el('try-effect-banner').innerText()).trim();
      t.equal(banner.startsWith('I confirm this call, whose declared effect is "mail.send'), true, `the banner of the effect: ${banner}`);
      t.equal(await t.el('try-btn-run').isDisabled(), true, 'Run before the effect is ticked');
      await t.el('try-effect-checkbox').focus();
      await page.keyboard.press('Space');
      await page.waitForFunction(() => !document.querySelector('[data-el="try-btn-run"]').disabled);
    });

    await t.step('with no grant the run is refused in a sentence that names the grant, and nothing ran', async () => {
      await page.locator('#try-tool-arg-0').fill('client@example.org');
      await page.locator('#try-tool-arg-1').fill('Q-2027-014');
      await t.click('try-btn-run');
      await t.visible('refusal-box');
      const said = (await t.el('refusal-box').innerText()).trim();
      t.equal(/Nothing was run\./.test(said) && said.includes('mail.send'), true, `the refusal of the effect: ${said.slice(0, 200)}`);
      t.equal(await t.el('try-effect-checkbox').isChecked(), false, 'the tick after a run');
    });

    await t.step('a tool of the mode attest says why it never runs here, and Run stays off', async () => {
      await page.locator('#try-input-tool').fill('dispatch#tool-sign-quote');
      await page.waitForFunction(() => /quote\.sign/.test((document.querySelector('[data-el="try-effect-banner"]') || {}).textContent || ''));
      t.equal(await t.el('try-effect-checkbox').count(), 0, 'a tick for an attest tool');
      t.equal(await t.el('try-btn-run').isDisabled(), true, 'Run for an attest tool');
    });
  },
};
