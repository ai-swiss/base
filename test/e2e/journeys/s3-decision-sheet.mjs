// The decision sheet, rendered from the shipped example and opened as a file with no server: the keyboard moves
// between cards and answers them, a comment keeps its text while the card around it changes, an answer of the
// person's own waits for its comment, the export asks about the cards left open and saves a file that the renderer
// reads back. Every width, theme and language is the state sheet-decision of test/e2e/states.mjs, and its export
// dialog the state sheet-decision-dialog, drawn by `decisionSheet` below.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { readGuidePage } from '../../../scripts/guide-change.mjs';
import { runNode } from '../../lib/harness.mjs';
const EXAMPLE_PATH = 'guide/work/create-a-decision-sheet/decision-spec.example.json';

// A sheet whose content is French, rendered with --lang fr: the words of the sheet are French too.
const FRENCH_SPEC = {
  form: 1,
  title: 'Réservations de groupe: deux points ouverts',
  intro: "L'option recommandée est choisie sur chaque carte. Confirmez-la ou prenez-en une autre. Vos commentaires sont lus en premier.",
  map: {
    title: 'Les deux points en un coup d\'œil',
    columns: ['Point', "Aujourd'hui", 'Proposé'],
    rows: [
      { card: 'D1', cells: ['Acompte des clubs', 'Dès dix personnes', 'Garder dix'] },
      { card: 'D2', cells: ["Rappel de l'acompte", 'Aucun', 'Quatorze jours avant'] },
    ],
  },
  sections: [{
    title: 'Acomptes',
    cards: [
      {
        id: 'D1', kind: 'real-choice', title: 'À partir de combien de personnes demander un acompte?',
        context: "Aujourd'hui la liste de prix demande la moitié du séjour aux clubs de dix personnes ou plus.",
        current: 'Un club de dix personnes ou plus verse la moitié du séjour. Un groupe plus petit paie à l\'arrivée.',
        proposed: 'Garder dix pour cette saison et revoir la question en automne.',
        why: 'Trois groupes de huit ou neuf personnes ont annulé tard la saison passée.',
        what_breaks: 'Sans décision, la réception continue de trancher au cas par cas.',
        scenario: 'Un club de neuf personnes réserve quatre chambres pour un week-end de juillet et annule cinq jours avant.',
        snippet: '| club | 10.. | moitié |',
        options: [
          { id: 'a', label: 'Garder dix', recommended: true, practice: 'Rien ne change dans la liste de prix.', pros: ['Aucun changement pour les clubs déjà inscrits'], cons: ['Les groupes de huit ou neuf annulent encore tard'] },
          { id: 'b', label: 'Descendre à huit', practice: 'Une ligne de la liste de prix change.', pros: ['Couvre les groupes qui ont annulé'], cons: ['Deux acomptes de plus à suivre par mois'], diff: '- | club | 10.. | moitié |\n+ | club | 8.. | moitié |' },
        ],
      },
      {
        id: 'D2', kind: 'real-choice', title: 'Rappeler son acompte à un club?',
        context: "Un acompte qui n'est pas versé à sa date n'est remarqué que si quelqu'un regarde.",
        current: 'Aucun rappel ne part. La réception contrôle les acomptes ouverts le lundi.',
        proposed: "L'assistant prépare un rappel quatorze jours avant la date. La réception le relit et l'envoie.",
        why: 'Deux acomptes sont arrivés après le séjour la saison passée.',
        what_breaks: 'Sans décision, le contrôle du lundi reste le seul filet.',
        mockup_html: '<p><strong>Rappel</strong>: votre acompte pour le séjour du 12 juillet est attendu le 1er juillet.</p>',
        holds: ['liste-de-prix.md'],
        options: [
          { id: 'a', label: 'Quatorze jours avant', recommended: true, practice: 'Un rappel par acompte ouvert est préparé, relu puis envoyé par la réception.' },
          { id: 'b', label: 'Aucun rappel', practice: 'Le contrôle du lundi reste tel quel.' },
        ],
      },
    ],
  }],
};

// The example of the guide (English, read from its page file) and FRENCH_SPEC rendered with --lang fr, as files of the
// directory `s.work`: their addresses, and the text of the example.
function renderSheets(s) {
  const renderer = join(s.repo, 'assets', 'guide', 'pages', 'work', 'create-a-decision-sheet', 'render-decision-sheet.mjs');
  const example = readGuidePage(s.repo, EXAMPLE_PATH).text;
  const render = (name, specText, extra = []) => {
    const specFile = join(s.work, `${name}.json`);
    const out = join(s.work, `${name}.html`);
    writeFileSync(specFile, specText);
    const r = runNode(renderer, [specFile, '--out', out, ...extra]);
    s.equal(r.status, 0, `render-decision-sheet.mjs on ${name} (${r.stderr.trim()})`);
    return pathToFileURL(out).href;
  };
  return { example, render, urls: { en: render('decision-en', example), fr: render('decision-fr', JSON.stringify(FRENCH_SPEC, null, 2), ['--lang', 'fr']) } };
}

export const journey = {
  id: 's3-decision-sheet',
  title: 'Decision sheet: offline, keyboard, comment kept while typing, export with open cards, --state round trip, axe in both themes',
  async run(s) {
    const { example, render, urls } = renderSheets(s);

    // The example holds a mockup, whose frame may run nothing: the page keeps its own clock, and the date of the
    // export is read from the page.
    const page = await s.openPage(urls.en, { clock: 'real' });
    const status = (id) => page.locator(`[data-card="${id}"] [data-status]`).innerText();
    const active = () => page.locator('.card--active').getAttribute('data-card');
    const counter = () => page.locator('#live-counter').innerText();
    const focusId = () => page.evaluate(() => document.activeElement.id);

    await s.step('the example draws its three cards, none confirmed', async () => {
      await page.locator('#btn-export').waitFor({ state: 'visible', timeout: 10000 });
      s.equal(await page.locator('[data-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-card'))), ['D1', 'D2', 'D3'], 'the cards, in their order');
      s.equal(await counter(), '0 of 3', 'the counter');
      s.equal([await status('D1'), await status('D2'), await status('D3')], ['recommended, not confirmed', 'recommended, not confirmed', 'recommended, not confirmed'], 'the status of each card');
      s.equal(await page.locator('[data-card="D1"] [data-option="a"] .option__pick').getAttribute('aria-pressed'), 'true', 'the recommended option is selected');
      // A card is named by its title and an option by its label: the ids stay in the data and the export.
      const spec = JSON.parse(example);
      const d1 = spec.sections[0].cards[0];
      s.equal(await page.locator('.card__id').count(), 0, 'a card shows its id');
      s.equal(await page.locator('[data-card="D1"] .option__label').allInnerTexts(), d1.options.map((o) => o.label), 'the options are named by their labels alone');
      s.equal((await page.locator('#confirm-D1').innerText()).split('\n')[0].trim(), `Confirm: ${d1.options.find((o) => o.recommended).label}`, 'the confirm button names the option it confirms');
      const frame = page.locator('iframe.mockup__frame');
      s.equal([await frame.getAttribute('sandbox'), await frame.getAttribute('referrerpolicy')], ['', 'no-referrer'], 'the frame of a mockup runs and sends nothing');
      s.ok((await frame.getAttribute('srcdoc')).includes("default-src 'none'"), 'the document of a mockup carries its policy');
      await s.axe(page, 'the decision sheet as opened');
    });

    await s.step('the keyboard moves between cards and answers them', async () => {
      await page.keyboard.press('j');
      s.equal(await active(), 'D2', 'j moves to the next card');
      await page.keyboard.press('k');
      s.equal(await active(), 'D1', 'k moves back');
      await page.keyboard.press('Enter');
      s.equal([await status('D1'), await counter()], ['confirmed', '1 of 3'], 'Enter confirms the recommendation');
      s.equal(await page.locator('#confirm-D1').isVisible(), false, 'a confirmed card no longer offers to confirm');
      await page.keyboard.press('2');
      s.equal(await status('D1'), 'override', 'a digit selects another option');
      s.equal(await page.locator('[data-card="D1"] [data-option="b"] .option__pick').getAttribute('aria-pressed'), 'true', 'the option selected by its digit');
    });

    await s.step('a comment keeps its text and its focus while the card around it changes', async () => {
      await page.keyboard.press('j');
      await page.keyboard.press('c');
      s.equal(await focusId(), 'comment-D2', 'c goes to the comment of the active card');
      await page.evaluate(() => { window.__field = document.activeElement; });
      await page.keyboard.type('agreed, see the note of 18 November');
      s.equal(await page.evaluate(() => [document.activeElement === window.__field, window.__field.isConnected, window.__field.value]), [true, true, 'agreed, see the note of 18 November'], 'the comment typed in is the same element, in the page, with the whole text');
      s.equal([await status('D2'), await counter()], ['confirmed', '2 of 3'], 'a comment on the recommended option confirms it');
      await page.keyboard.press('Escape');
      s.equal(await page.evaluate(() => document.activeElement.tagName), 'BODY', 'Escape leaves the comment');
    });

    await s.step('an answer of the person\'s own waits for its comment', async () => {
      await page.keyboard.press('k');
      await page.keyboard.press('o');
      s.equal([await status('D1'), await focusId()], ['own answer', 'comment-D1'], 'o answers with the person\'s own words and goes to the comment');
      await page.keyboard.press('Escape');
      await page.keyboard.press('e');
      s.equal(await page.locator('#comment-error-D1').isVisible(), true, 'the export names the comment that is missing');
      s.equal([await page.locator('#comment-D1').getAttribute('aria-invalid'), await focusId()], ['true', 'comment-D1'], 'the comment that is missing is marked and focused');
      s.equal(await page.locator('[role="dialog"]').count(), 0, 'no export while a comment is missing');
      await page.keyboard.type('ask each club in the autumn');
      s.equal(await page.locator('#comment-error-D1').isVisible(), false, 'the mark leaves once the comment is written');
      await page.keyboard.press('Escape');
    });

    let exported = '';
    await s.step('the export asks about the card left open, holds the focus, and saves a file', async () => {
      await page.keyboard.press('e');
      await page.locator('[role="dialog"]').waitFor({ state: 'visible', timeout: 5000 });
      s.equal(await page.locator('#modal-unconfirmed-title').innerText(), '1 card not confirmed', 'the dialog counts the cards left open');
      s.equal(await focusId(), 'modal-btn-confirm', 'the dialog opens with the focus on its first choice');
      const walked = [];
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press('Tab');
        walked.push(await focusId());
      }
      s.equal(walked, ['modal-btn-leave', 'modal-btn-cancel', 'modal-btn-confirm', 'modal-btn-leave'], 'Tab stays among the three choices');
      await page.keyboard.press('Escape');
      s.equal([await page.locator('[role="dialog"]').count(), await focusId()], [0, 'btn-export'], 'Escape closes the dialog and gives the focus back');
      await page.keyboard.press('Enter');
      await page.locator('[role="dialog"]').waitFor({ state: 'visible', timeout: 5000 });
      await s.axe(page, 'the decision sheet with its dialog');
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.locator('#modal-btn-leave').click()]);
      const today = await page.evaluate(() => window.__BASE_DECISIONS__.todayIso());
      s.equal(download.suggestedFilename(), `decisions-${today}.md`, 'the name of the saved file');
      exported = readFileSync(await download.path(), 'utf8');
      s.ok(exported.includes('- D1: none (own answer)') && exported.includes('- D3: no answer') && /<!-- base-decisions \{.*\} -->\n$/.test(exported), `the saved file holds the ledger and the block of answers: ${exported.slice(0, 200)}`);
      s.equal(await page.locator('.export-out textarea').inputValue(), exported, 'the text shown is the saved file');
      s.equal(await counter(), '2 of 3', 'the card left open stays open');
    });

    await s.step('the answers come back after a reload', async () => {
      await page.reload();
      await page.locator('#btn-export').waitFor({ state: 'visible', timeout: 10000 });
      s.equal([await status('D1'), await status('D2'), await status('D3'), await counter()], ['own answer', 'confirmed', 'recommended, not confirmed', '2 of 3'], 'the answers kept by the browser');
      s.equal(await page.locator('#comment-D1').inputValue(), 'ask each club in the autumn', 'the comment kept by the browser');
    });

    await s.step('the single-key shortcuts turn off with their switch, and stay off after a reload', async () => {
      const sw = page.locator('#shortcuts-switch');
      s.equal(await sw.getAttribute('aria-checked'), 'true', 'the shortcuts are on as the sheet opens');
      await sw.click();
      s.equal(await sw.getAttribute('aria-checked'), 'false', 'the switch turns them off');
      await page.evaluate(() => document.activeElement.blur());
      const before = [await counter(), await active()];
      await page.keyboard.press('a');
      await page.keyboard.press('j');
      s.equal([await counter(), await active()], before, 'a and j do nothing while the shortcuts are off');
      s.equal([await page.locator('#keys-list').isVisible(), await page.locator('#btn-accept-all').getAttribute('aria-keyshortcuts')], [false, null], 'neither the list nor the buttons announce keys that do nothing');
      await page.reload();
      await page.locator('#btn-export').waitFor({ state: 'visible', timeout: 10000 });
      s.equal(await page.locator('#shortcuts-switch').getAttribute('aria-checked'), 'false', 'the switch is kept with the answers');
      await page.locator('#shortcuts-switch').click();
      s.equal(await page.locator('#shortcuts-switch').getAttribute('aria-checked'), 'true', 'the switch turns them on again');
    });

    await s.step('the renderer reads the saved file back with --state', async () => {
      const stateFile = join(s.work, 'decisions.md');
      writeFileSync(stateFile, exported);
      const restored = await s.openPage(render('decision-restored', example, ['--state', stateFile]), { clock: 'real' });
      const at = (id) => restored.locator(`[data-card="${id}"] [data-status]`).innerText();
      s.equal([await at('D1'), await at('D2'), await at('D3')], ['own answer', 'confirmed', 'recommended, not confirmed'], 'the answers of the export');
      s.equal(await restored.locator('#comment-D2').inputValue(), 'agreed, see the note of 18 November', 'the comment of the export');
    });
  },
};

// The states sheet-decision and sheet-decision-dialog of test/e2e/states.mjs: the sheet in the language of the
// combination, another option chosen on its first card and its second card confirmed; with `dialog`, the second card
// left open and the export pressed, which asks about it. The words of the sheet are in the language of the capture.
export function decisionSheet({ dialog = false } = {}) {
  return {
    prepare: (s) => renderSheets(s).urls,
    async draw(s, combo, urls) {
      // The example holds a mockup, whose frame may run nothing: the page keeps its own clock.
      const page = await s.openPage(urls[combo.lang], { ...combo, clock: 'real' });
      s.equal(await page.locator('html').getAttribute('lang'), combo.lang, 'the language of the words of the sheet');
      await page.locator('[data-card="D1"] [data-option="b"] .option__pick').click();
      // With the dialog, the second card is left open, so that the export asks about it (the French sheet has two).
      if (!dialog) await page.locator('#confirm-D2').click();
      s.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'the page fits its width');
      if (dialog) {
        await page.locator('#btn-export').click();
        await page.locator('[role="dialog"]').waitFor({ state: 'visible', timeout: 5000 });
      }
      return page;
    },
  };
}
