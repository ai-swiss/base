// J25. A harness setting (F1, with --write): an assistant, with its own edit tool, adds to the folder's
// `.claude/settings.json` a rule that lets it keep a change by itself. Sasha opens Studio: the Folder lists the file
// under `Waiting for your yes` with what the setting lets happen, and the control beside it copies that for her
// assistant. The line opens Changes on `Not yet agreed`; she keeps the file on her yes, in the sheet whose trust lines
// say it first. The setting then stands as one calm line on the Folder, outside `Worth a look`. Played in English.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { allowClipboard, byEl, clipboardText, readAfterWrite, snapshotFolder, tabTo, watchCalls } from './flow.mjs';

const FILE = '.claude/settings.json';
const RULE = 'Bash(base keep *)';
const SETTINGS = `${JSON.stringify({ permissions: { allow: [RULE] } }, null, 2)}\n`;

/** @param {any} t @param {any} folder */
async function theAssistantAddsARule(t, folder) {
  mkdirSync(join(t.folder, '.claude'), { recursive: true });
  folder.write(FILE, SETTINGS);
}

/** @param {any} t */
async function sashaSeesIt(t) {
  await t.open('folder&lang=en&theme=light');
  await t.page.reload();
  await t.visible('folder-waiting-setting');
  const line = await t.el('folder-waiting-setting').innerText();
  t.equal(line.includes(FILE) && line.includes(RULE), true, `the line names the file and the rule: ${line}`);
  await allowClipboard(t.page);
  await t.click('folder-setting-copy-assistant');
  const copied = await clipboardText(t.page);
  t.equal(copied.includes(FILE) && copied.includes(RULE), true, `the copy holds the file and the setting: ${copied}`);
  await t.axe('the Folder where a setting waits');
}

/** @param {any} t @param {Array<{ name: string, args: any }>} calls */
async function sashaKeepsIt(t, calls) {
  await tabTo(t.page, byEl('folder-waiting-setting'));
  await t.page.keyboard.press('Enter');
  await t.page.waitForFunction(() => /^#change(&|$)/.test(location.hash));
  await t.visible('change-disk-files');
  t.equal((await t.el('change-disk-files').innerText()).includes(FILE), true, 'Not yet agreed lists the settings file');
  await t.click('change-disk-keep');
  await t.visible('confirm-sheet');
  const trust = await t.el('confirm-sheet').locator(byEl('change-trust')).innerText();
  t.equal(trust.includes(RULE), true, `the sheet says the setting in its trust lines: ${trust}`);
  const read = readAfterWrite(t.page);
  await t.click('confirm-btn-write');
  await read;
  t.equal(calls.filter((c) => c.name === 'keep').length, 1, 'the keeps sent');
}

/** @param {any} t */
async function itStandsOnTheFolder(t) {
  await t.open('folder&lang=en&theme=light');
  await t.page.reload();
  await t.visible('folder-agreed-setting');
  t.equal((await t.el('folder-agreed-setting').innerText()).includes(FILE), true, 'the standing line names the file');
  t.equal(await t.el('folder-waiting-setting').count(), 0, 'the setting still waits after the yes');
  t.equal(await t.el('folder-zone-look').locator(byEl('folder-agreed-setting')).count(), 0, 'the standing line is folded into Worth a look');
}

export const journey = {
  id: 'J25',
  title: 'J25 A harness setting: an assistant allows itself to keep, the Folder says it under Waiting for your yes, Sasha keeps it on her yes, and it stands on the Folder (F1)',
  fixture: 'F1',
  flags: ['--write'],
  /** @param {any} t */
  async run(t) {
    const folder = snapshotFolder(t.folder);
    const calls = watchCalls(t.page);
    try {
      await t.step('an assistant adds a rule to the settings file that lets it keep by itself', () => theAssistantAddsARule(t, folder));
      await t.step('Sasha finds it under Waiting for your yes with what it lets happen, and copies it for her assistant', () => sashaSeesIt(t));
      await t.step('the line opens Not yet agreed; she keeps the file on her yes, the trust lines saying the setting', () => sashaKeepsIt(t, calls));
      await t.step('the setting stands on the Folder, outside Worth a look', () => itStandsOnTheFolder(t));
    } finally {
      folder.restore();
    }
  },
};
