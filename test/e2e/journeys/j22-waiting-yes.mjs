// J22. Waiting for your yes (F1, with --write): Noa, an assistant, leaves a proposal through the server; Sasha opens
// Studio and finds it on the Folder under `Waiting for your yes`, reaches it by the keyboard and opens it: Changes
// prints it as `change --put` takes it; she keeps it on her yes, in the sheet with its witness, and the group, with
// nothing left in it, is gone. Played in English and in French.

import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { byEl, mcpCall, oneFilled, openAnew, readAfterWrite, said, snapshotFolder, tabTo, watchCalls } from './flow.mjs';

const OLD = 'Cancellations up to 48 hours before arrival are free of charge.';
const NEW = 'Cancellations up to 72 hours before arrival are free of charge.';
const PUT = ['policy.md=.proposed/policy.md.txt'];

/** @param {any} t */
async function noaProposes(t) {
  const answer = await mcpCall(t.page, 'change', { edit: ['policy.md'], old: [OLD], new: [NEW] });
  t.equal(answer.refusal, null, `the server refused the proposal of Noa: ${JSON.stringify(answer.refusal)}`);
  t.equal(existsSync(join(t.folder, '.proposed', 'policy.md.txt')), true, 'the proposal waits under .proposed/');
  t.equal(t.read('policy.md').includes(OLD), true, 'the proposal wrote the file');
  const check = await mcpCall(t.page, 'check', {});
  const waiting = (check.next || []).find((/** @type {any} */ n) => n.id === 'proposal-waiting');
  t.equal(JSON.stringify(waiting && waiting.call), JSON.stringify(['change', '--put', ...PUT]), `the server does not say that the proposal waits as this person's (head ${JSON.stringify(check.head)})`);
}

/** @param {any} t @param {string} lang */
async function sashaFindsIt(t, lang) {
  // The page Noa's call was made from is opened anew: Sasha's Studio reads the folder as the proposal left it.
  await openAnew(t, `folder&lang=${lang}&theme=light`);
  await t.visible('folder-waiting');
  t.equal((await t.el('folder-waiting').locator('h3').innerText()).trim(), said(lang, 'S.folder.waiting_count', { n: 1 }), 'the heading of the group');
  t.equal((await t.el('folder-waiting-proposal').innerText()).includes('policy.md'), true, 'the line of the proposal names its file');
  await oneFilled(t, 'a Folder where a proposal waits', []);
  await t.axe('the Folder where a proposal waits');
}

/** @param {any} t @param {Array<{ name: string, args: any }>} calls @param {string} lang */
async function sashaOpensIt(t, calls, lang) {
  await tabTo(t.page, byEl('folder-waiting-proposal'));
  await t.page.keyboard.press('Enter');
  await t.page.waitForFunction(() => /^#change(&|$)/.test(location.hash));
  await t.visible('change-btn-write');
  const printed = calls.filter((c) => c.name === 'change' && Array.isArray(c.args.put));
  t.equal(JSON.stringify(printed.map((c) => c.args.put)), JSON.stringify([PUT]), 'the print of Changes puts the proposal');
  t.equal((await t.el('change-edits-section').innerText()).includes(said(lang, 'S.change.op.put')), true, 'the edit names the proposal in words');
  t.equal((await t.el('main-content').innerText()).includes('72 hours'), true, 'the print shows the proposed text');
  t.equal(calls.some((c) => c.name === 'keep'), false, 'a write sent by opening the proposal');
}

/** @param {any} t @param {Array<{ name: string, args: any }>} calls */
async function sashaKeepsIt(t, calls) {
  await t.click('change-btn-write');
  await t.visible('confirm-sheet');
  const read = readAfterWrite(t.page);
  await t.click('confirm-btn-write');
  await read;
  const kept = calls.filter((c) => c.name === 'keep');
  t.equal(kept.length, 1, 'the keeps sent');
  t.equal(JSON.stringify(kept[0].args.put), JSON.stringify(PUT), 'the keep puts the proposal');
  t.equal(/^v3:[0-9a-f]+$/.test(String(kept[0].args.witness)), true, `the keep carries the witness of the print: ${kept[0].args.witness}`);
  t.equal(t.read('policy.md').includes(NEW), true, 'the file after the yes');
  t.equal(existsSync(join(t.folder, '.proposed', 'policy.md.txt')), false, 'the proposal still waits after the yes');
}

/** @param {any} t @param {string} lang */
async function theGroupLetsItGo(t, lang) {
  await t.open(`folder&lang=${lang}&theme=light`);
  await t.page.reload();
  await t.visible('folder-zone-ways');
  t.equal(await t.el('folder-waiting').count(), 0, 'the group is drawn with nothing left in it');
}

/** @param {string} lang */
function journeyIn(lang) {
  return {
    id: lang === 'en' ? 'J22' : `J22-${lang}`,
    title: `J22 Waiting for your yes, ${lang}: Noa proposes through the server, Sasha finds the proposal on the Folder, opens it in Changes and keeps it on her yes (F1)`,
    fixture: 'F1',
    flags: ['--write'],
    /** @param {any} t */
    async run(t) {
      const folder = snapshotFolder(t.folder);
      const calls = watchCalls(t.page);
      const tt = Object.assign(Object.create(t), { read: folder.read });
      try {
        await t.open(`folder&lang=${lang}&theme=light`);
        await t.step('Noa leaves a proposal through the server, which writes nothing but the proposal', () => noaProposes(tt));
        await t.step('Sasha opens Studio and finds it under Waiting for your yes', () => sashaFindsIt(t, lang));
        await t.step('she reaches it by the keyboard and opens it: Changes prints it put, and nothing is written', () => sashaOpensIt(t, calls, lang));
        await t.step('she keeps it on her yes, in the sheet, with the witness of the print', () => sashaKeepsIt(tt, calls));
        await t.step('the group, with nothing left in it, is gone', () => theGroupLetsItGo(t, lang));
      } finally {
        folder.restore();
      }
    },
  };
}

export const journey = journeyIn('en');
export const journeyFr = journeyIn('fr');
