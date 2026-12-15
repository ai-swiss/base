// Frames of extensions: the frame of the drawer of a thing lives through a redraw that is not about it, and no frame
// is in the document while the sheet `You confirm` is open.

const frameCount = (page) => page.evaluate(() => document.querySelectorAll('iframe').length);

export const journey = {
  id: 'frames',
  title: 'Frames: the drawer frame survives other redraws; no frame under You confirm (F4)',
  fixture: 'F4',
  flags: ['--write', '--run'],
  globals: (f) => ['--config', f.F4config],
  async run(t) {
    const page = t.page;

    await t.step('open a thing and its drawer', async () => {
      await t.open('thing&at=reception/group-booking&tab=text&lang=en&theme=light');
      await t.visible('thing-header');
      await t.click('thing-btn-ext-drawer');
      await t.visible('ext-frame-iframe');
      await page.evaluate(() => { window.__frame = document.querySelector('[data-el="ext-frame-iframe"]'); });
    });

    await t.step('another tab and a form leave the frame as it is', async () => {
      await t.click('thing-tab-facts');
      await t.visible('thing-facts-panel');
      await t.click('thing-tab-text');
      await t.visible('thing-text-panel');
      await t.click('thing-btn-add-feedback');
      await t.visible('thing-feedback-form');
      await page.locator('#thing-fb-happened').fill('The key box was empty.');
      const same = await page.evaluate(() => window.__frame.isConnected && document.querySelector('[data-el="ext-frame-iframe"]') === window.__frame);
      t.equal(same, true, 'the frame of the drawer is the node it was, still in the document');
    });

    await t.step('no frame is in the document while You confirm is open', async () => {
      await t.el('thing-feedback-form').locator('button[type="submit"]').click();
      await t.visible('confirm-sheet');
      t.equal(await frameCount(page), 0, 'frames in the document under the sheet');
      t.equal(await page.evaluate(() => window.__frame.isConnected), false, 'the frame of the drawer left the document');
    });

    await t.step('Cancel closes the sheet and the drawer mounts a new frame', async () => {
      await t.click('confirm-sheet-close');
      await t.gone('confirm-sheet');
      await t.visible('ext-frame-iframe');
      t.equal(await page.evaluate(() => document.querySelector('[data-el="ext-frame-iframe"]') !== window.__frame), true, 'the frame after the sheet is a new one');
    });
  },
};
