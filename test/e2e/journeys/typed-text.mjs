// What a person typed is not lost before it is written: it survives Cancel on `You confirm`, a call that fails, and
// a folder that moved since the preview (R05), where it joins the active change.

const HAPPENED = 'The key box was empty on arrival.';
const EXPECTED = 'A key for each group.';

const fields = (page) => page.evaluate(() => ['thing-fb-happened', 'thing-fb-expected', 'thing-fb-reporter'].map((id) => {
  const node = document.getElementById(id);
  return node ? node.value : null;
}));

const isWrite = (request) => request.method() === 'POST' && /"name":"keep"/.test(request.postData() || '');

export const journey = {
  id: 'typed-text',
  title: 'Typed text survives Cancel, a failed call and R05 at Write (F4)',
  fixture: 'F4',
  flags: ['--write', '--run'],
  globals: (f) => ['--config', f.F4config],
  async run(t) {
    const page = t.page;
    const submit = () => t.el('thing-feedback-form').locator('button[type="submit"]').click();
    const typed = [HAPPENED, EXPECTED, 'Lea'].join('|');

    await t.step('type a feedback on a thing', async () => {
      await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
      await t.visible('thing-header');
      await t.click('thing-btn-add-feedback');
      await t.visible('thing-feedback-form');
      await page.locator('#thing-fb-happened').fill(HAPPENED);
      await page.locator('#thing-fb-expected').fill(EXPECTED);
      await page.locator('#thing-fb-reporter').fill('Lea');
    });

    await t.step('Cancel on You confirm keeps what was typed', async () => {
      await submit();
      await t.visible('confirm-sheet');
      await t.click('confirm-sheet-close');
      await t.gone('confirm-sheet');
      t.equal((await fields(page)).join('|'), typed, 'the three fields after Cancel');
    });

    await t.step('a Write the network drops is said in the sheet, and Cancel keeps what was typed', async () => {
      await page.route('**/mcp', (route) => (isWrite(route.request()) ? route.abort() : route.continue()));
      await submit();
      await t.visible('confirm-sheet');
      await t.click('confirm-btn-write');
      await t.el('confirm-sheet').locator('[data-el="refusal-box"]').waitFor({ state: 'visible', timeout: 10000 });
      t.equal(t.forgive(/console error: Failed to load resource/) > 0, true, 'the browser reported the dropped request');
      await page.unroute('**/mcp');
      t.equal(await t.el('confirm-btn-write').isEnabled(), true, 'Write can be pressed again');
      await t.click('confirm-sheet-close');
      await t.gone('confirm-sheet');
      t.equal((await fields(page)).join('|'), typed, 'the three fields after the failed Write');
      t.equal(await page.locator('[data-el="banner-write-ack"]').count(), 0, 'no acknowledgement of a write');
    });

    await t.step('R05 at Write: nothing is written, the edit joins the active change, the sentence is said', async () => {
      // The witness of the preview is altered on its way, as if the folder had moved since: the program answers R05.
      await page.route('**/mcp', (route) => {
        const request = route.request();
        if (!isWrite(request)) return route.continue();
        const body = JSON.parse(request.postData());
        const witness = body.params.arguments.witness;
        const at = witness.indexOf(':') + 1;
        body.params.arguments.witness = witness.slice(0, at) + (witness[at] === '0' ? '1' : '0') + witness.slice(at + 1);
        return route.continue({ postData: JSON.stringify(body) });
      });
      await submit();
      await t.visible('confirm-sheet');
      await t.click('confirm-btn-write');
      await t.gone('confirm-sheet');
      await page.unroute('**/mcp');
      await t.visible('change-edits-section');
      t.equal(await page.evaluate(() => /^#change(&|$)/.test(location.hash)), true, 'the screen is Change');
      t.equal(await t.el('tab-change-count').count(), 1, 'the tab Change counts the edit');
      t.equal(await page.locator('[data-el="banner-write-ack"]').count(), 0, 'no acknowledgement of a write');
      t.equal(await page.locator('main .banner-info').count() > 0, true, 'the banner says the folder moved');
      t.equal((await t.el('change-edits-section').innerText()).includes('reception/group-booking'), true, 'the edit kept names the thing');
    });
  },
};
