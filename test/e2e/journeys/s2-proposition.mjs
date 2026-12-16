// The proposition sheet, opened as a file with no server: it draws its sections, is answered with the keyboard, says
// what blocks the save by the title of a card, saves a file that holds the answers, finds them again after a reload,
// and opens on one line when its data is wrong. Every width, theme and language is the state sheet-proposition of
// test/e2e/states.mjs, drawn by `propositionSheet` below.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const DATA_BLOCK = /(<script type="application\/json" id="proposition">)([\s\S]*?)(<\/script>)/;

const SHIPPED = ['assets', 'guide', 'pages', 'start', 'propose-adoption', 'proposition.html'];

// The data block of the shipped sheet, or a sentence that names the file and the tag it lacks.
function dataBlockOf(html) {
  const m = DATA_BLOCK.exec(html);
  if (!m) throw new Error('assets/guide/pages/start/propose-adoption/proposition.html holds no <script type="application/json" id="proposition"> block: the journey cannot read or replace its data');
  return m;
}

// The shipped sheet holds the French example. The English one is the same hut, so both languages are drawn.
const ENGLISH = {
  form: 1,
  lang: 'en',
  folder: 'hut',
  date: '2026-11-20',
  starting_point: ['needs', 'documents'],
  title: 'An assistant for the hut',
  intro: 'Here is what an assistant could take on in your folder, and what stays in your hands.',
  summary: [
    { title: 'Your activity', lines: ['Groups and hikers are welcomed in season.', 'Requests arrive by email all year.'] },
    { title: 'What weighs today', lines: ['The same answers on prices and deposits, again and again.', 'The 2027 price grid for transport is still awaited.'] },
  ],
  groups: [{ id: 'welcome', title: 'What the assistant will do for you' }],
  points: [
    { id: 'P1', group: 'welcome', title: 'Prepare the answer to a group request', context: 'Groups ask for prices, free dates and the deposit. Today each answer is written from scratch.', seen: 'the price list and the meeting notes of 18 November', recommendation: 'Yes. The assistant prepares the answer; the front desk reads it and sends it.', verdict: 'yes' },
    { id: 'P2', group: 'welcome', title: 'Price the helicopter transport', context: 'Some groups ask for their equipment to be flown up. The 2027 prices are not set yet.', seen: 'meeting notes of 18 November', recommendation: 'Later. The 2027 price grid is still missing; Noa says when it arrives.', verdict: 'later', condition: 'the 2027 price grid has arrived', person: 'Noa' },
    { id: 'P3', group: 'welcome', title: 'Promise an arrival date to a group', context: 'Groups ask for a firm date before paying the deposit. Places depend on the plan of the season.', seen: 'meeting notes of 18 November', recommendation: 'The assistant promises no date: you give it, once you have seen the plan.', verdict: 'no', beyond: true },
  ],
  choices: [
    { id: 'C1', title: 'Where you will find what to do for a group', context: 'What to do is kept in one place. If you have no preference, the recommendation applies.', options: [
      { id: 'moment', label: 'The welcome, then the stay, then the closing', detail: 'What to do is found at the step where it is used.', recommended: true },
      { id: 'person', label: 'The front desk, the kitchen, the management', detail: 'What to do is found with the person in charge of it.' },
    ] },
    { id: 'C2', title: 'Where to start', context: 'Starting with one concrete task lets you check the result on real cases.', options: [
      { id: 'p1', label: 'The answer to a group request', detail: 'Frequent, and framed by the price list.', recommended: true },
      { id: 'later', label: 'Wait for the 2027 grid', detail: 'Start on both subjects together.' },
    ] },
  ],
  more_ideas: ['A weekly summary of bookings: set aside, nobody asked for it.'],
  structure: ['A step-by-step guide for the answer to group requests.', 'The price list kept as it is, up to date.'],
  never: ['Send a guest a message nobody has read: the assistant has no way to send, and the front desk reads each answer.'],
  limits: [{ text: 'A price that is out of date gives a wrong amount written with confidence.', fact: 'The 2027 grid for the helicopter is not published yet.' }],
};

// The shipped sheet with another data block, written in the directory of the journey or state: its address.
function variantOf(s, name, dataText) {
  const shipped = readFileSync(join(s.repo, ...SHIPPED), 'utf8');
  const [, open, , close] = dataBlockOf(shipped);
  const file = join(s.work, name);
  writeFileSync(file, shipped.replace(DATA_BLOCK, () => `${open}\n${dataText}\n${close}`));
  return pathToFileURL(file).href;
}

export const journey = {
  id: 's2-proposition',
  title: 'Proposition sheet: offline, keyboard, blockers by title, save, reload, fault line, axe in both themes',
  async run(s) {
    const shippedFile = join(s.repo, ...SHIPPED);
    const variant = (name, dataText) => variantOf(s, name, dataText);
    const shippedUrl = pathToFileURL(shippedFile).href;
    const french = JSON.parse(dataBlockOf(readFileSync(shippedFile, 'utf8'))[2]);

    const page = await s.openPage(shippedUrl, { lang: 'fr' });
    // Every file the sheet saves is counted for the whole journey: a press that must save nothing is held to it at the
    // end, after the one save that is meant, so that a late download cannot slip past a wait.
    let downloads = 0;
    page.on('download', () => { downloads++; });
    const pressed = (id) => page.locator(`#${id}`).getAttribute('aria-pressed');
    const blockers = () => page.locator('#export-blockers li').allInnerTexts();

    await s.step('the shipped sheet draws its seven sections', async () => {
      await page.locator('#btn-export').waitFor({ state: 'visible', timeout: 10000 });
      s.equal(await page.locator('[data-section]').evaluateAll((els) => els.map((e) => e.getAttribute('data-section'))), ['1', '2', '3', '4', '5', '6', '7'], 'the sections, in their order');
      s.equal(await page.title(), french.title, 'the title of the page');
      s.equal(await page.locator('html').getAttribute('lang'), 'fr', 'the language of the document');
      s.equal(await page.locator('.sheet-head__note').count(), 1, 'the line that says the conversation counts is drawn once');
      s.ok((await page.locator('.sheet-head__note').innerText()).trim().length > 0, 'the line that says the conversation counts is empty');
      // The fixed line stands right above the buttons of each task card.
      s.equal(await page.locator('[data-point]').evaluateAll((cards) => cards.map((c) => {
        const label = c.querySelector('.answer-label');
        return Boolean(label && label.innerText.trim() && label.nextElementSibling === c.querySelector('.verdicts'));
      })), french.points.map(() => true), 'each task card says what its buttons answer, right above them');
      // A card is named by its title: no identifier of the format is shown anywhere.
      const shown = await page.locator('body').innerText();
      for (const id of [...french.points, ...french.choices].map((x) => x.id)) {
        s.ok(!new RegExp(`\\b${id}\\b`).test(shown), `the sheet shows the card identifier ${id}`);
      }
      s.equal(await page.locator('[class*="lang-"], [id*="lang-"]').count(), 0, 'the sheet carries no language selector');
      // The recommended answer of each task is marked on its button, as the recommended option of a choice is.
      for (const p of french.points) {
        s.equal(await page.locator(`[data-point="${p.id}"] .verdict__rec`).evaluateAll((els) => els.map((e) => e.closest('button').getAttribute('data-verdict'))), [p.verdict], `the recommended answer of ${p.title}`);
      }
      s.equal(await page.locator('#btn-accept-all').innerText(), 'Accepter les recommandations', 'the bulk action says what it accepts');
      s.equal(await page.locator('#export-blockers').isVisible(), false, 'nothing blocks before the first gesture');
      s.equal(await page.locator('#btn-export').getAttribute('aria-disabled'), 'true', 'the save is refused while no name is given');
      await s.axe(page, 'the proposition sheet as opened');
    });

    await s.step('the skip link leads to the content', async () => {
      await page.keyboard.press('Tab');
      s.equal(await page.evaluate(() => document.activeElement.className), 'skip-link', 'the first Tab stop');
      await page.keyboard.press('Enter');
      s.equal(await page.evaluate(() => document.activeElement.id), 'main-proposal', 'the focus after the skip link');
    });

    await s.step('a card is answered with the keyboard', async () => {
      await page.keyboard.press('Tab');
      s.equal(await page.evaluate(() => document.activeElement.id), 'v-P1-yes', 'the first control of the content');
      await page.keyboard.press('Space');
      s.equal(await pressed('v-P1-yes'), 'true', 'Space presses the answer');
      s.equal(await page.evaluate(() => document.activeElement.id), 'v-P1-yes', 'the pressed button keeps the focus');
      s.equal(await page.locator('[data-count="yes"]').innerText(), 'Oui: 1', 'the count of yes');
      s.equal(await page.locator('[data-count="open"]').innerText(), 'Sans réponse: 2', 'the count of cards left open');
      s.equal(await blockers(), ['Indiquez au moins un prénom dans «Votre prénom».'], 'what blocks once the person has answered');
    });

    await s.step('a later card names what it lacks by its title, and its field keeps the text typed', async () => {
      await page.locator('#v-P2-later').click();
      s.equal(await page.locator('#cond-P2').inputValue(), french.points[1].condition, 'later brings the proposed condition');
      s.equal(await page.locator('#person-P2').inputValue(), french.points[1].person, 'later brings the proposed person');
      await page.locator('#cond-P2').fill('');
      const said = (await blockers()).join(' | ');
      s.ok(said.includes(`«${french.points[1].title}»`) && !/\bP2\b/.test(said), `the blocker names the card by its title: ${said}`);
      await page.locator('#cond-P2').focus();
      await page.evaluate(() => { window.__field = document.getElementById('cond-P2'); });
      await page.keyboard.type('la grille est reçue');
      s.equal(await page.evaluate(() => [document.activeElement === window.__field, window.__field.isConnected, window.__field.value]), [true, true, 'la grille est reçue'], 'the field typed in is the same element, in the page, with the whole text');
    });

    await s.step('a press of Save while something blocks says why (the file count is held at the end of the journey)', async () => {
      // The button says it is unavailable and still answers a press: it is pressed as a person would, with the keyboard.
      await page.locator('#btn-export').focus();
      await page.keyboard.press('Enter');
      s.equal(await page.locator('#export-blockers').isVisible(), true, 'what blocks is shown');
    });

    let exported = '';
    await s.step('the answers are saved to a file and shown to copy', async () => {
      await page.locator('#answered-by').fill('Noa, Lou');
      s.equal(await page.locator('#export-blockers').isVisible(), false, 'nothing blocks once the name is given');
      s.equal(await page.locator('#btn-export').getAttribute('aria-disabled'), 'false', 'the save is open');
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.locator('#btn-export').click()]);
      s.equal(download.suggestedFilename(), '2027-05-20_proposition-filled.md', 'the name of the saved file');
      exported = readFileSync(await download.path(), 'utf8');
      s.equal(downloads, 1, 'files saved so far: none while a name was missing, then this one');
      s.ok(/<!-- base-proposition \{.*"answered_by":\["Noa","Lou"\].*\} -->\n$/.test(exported), 'the saved file ends with the block of answers and names who answered');
      s.equal(await page.locator('.export-copy textarea').inputValue(), exported, 'the text shown to copy is the saved file');
      s.ok((await page.locator('#export-status').innerText()).includes('2027-05-20_proposition-filled.md'), 'the status names the saved file');
      await s.axe(page, 'the proposition sheet after the save');
    });

    await s.step('the answers come back after a reload, and the sheet saved one file in all', async () => {
      await page.reload();
      await page.locator('#btn-export').waitFor({ state: 'visible', timeout: 10000 });
      s.equal([await pressed('v-P1-yes'), await pressed('v-P2-later'), await pressed('v-P3-no')], ['true', 'true', 'false'], 'the answers kept by the browser');
      s.equal(await page.locator('#cond-P2').inputValue(), 'la grille est reçue', 'the condition kept by the browser');
      s.equal(await page.locator('#answered-by').inputValue(), 'Noa, Lou', 'the names kept by the browser');
      s.equal(downloads, 1, 'files saved by the sheet in the whole journey');
    });

    await s.step('a sheet with wrong data opens on one line that names the fault', async () => {
      const broken = await s.openPage(variant('proposition-not-json.html', '{ "form": 1, '), { lang: 'fr' });
      s.equal(await broken.locator('[data-fault]').count(), 1, 'the fault line of a data block that is no JSON');
      s.equal(await broken.locator('[data-fault]').getAttribute('role'), 'alert', 'the fault line is announced');
      s.equal(await broken.locator('#btn-export').count(), 0, 'a faulty sheet draws nothing to answer');
      const noCondition = { ...french, points: french.points.map((p) => (p.id === 'P2' ? { ...p, condition: '' } : p)) };
      const untitled = await s.openPage(variant('proposition-no-condition.html', JSON.stringify(noCondition)), { lang: 'fr' });
      const fault = await untitled.locator('[data-fault]').innerText();
      s.ok(fault.includes(`"${french.points[1].title}"`) && fault.includes('condition'), `the fault names the card by its title and what it lacks: ${fault}`);
    });
  },
};

// The state sheet-proposition of test/e2e/states.mjs: the shipped sheet (French) and the same hut in English, the
// recommendations accepted and Save pressed with no name given, so that what blocks it is drawn. The capture of each
// language shows that language: the document says it, and so do its title and its bulk action.
export const propositionSheet = {
  prepare: (s) => ({
    fr: { url: pathToFileURL(join(s.repo, ...SHIPPED)).href, title: JSON.parse(dataBlockOf(readFileSync(join(s.repo, ...SHIPPED), 'utf8'))[2]).title, acceptAll: 'Accepter les recommandations' },
    en: { url: variantOf(s, 'proposition-en.html', JSON.stringify(ENGLISH, null, 2)), title: ENGLISH.title, acceptAll: 'Accept the recommendations' },
  }),
  async draw(s, combo, sheets) {
    const sheet = sheets[combo.lang];
    const page = await s.openPage(sheet.url, combo);
    await page.locator('#btn-export').waitFor({ state: 'visible', timeout: 10000 });
    s.equal(await page.locator('html').getAttribute('lang'), combo.lang, 'the language of the document');
    s.equal(await page.title(), sheet.title, 'the title of the page, in the language of the capture');
    s.equal(await page.locator('#btn-accept-all').innerText(), sheet.acceptAll, 'the bulk action, in the language of the capture');
    await page.locator('#btn-accept-all').click();
    await page.locator('#btn-export').focus();
    await page.keyboard.press('Enter');
    s.equal(await page.locator('#export-blockers').isVisible(), true, 'what blocks is drawn');
    s.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'the page fits its width');
    return page;
  },
};
