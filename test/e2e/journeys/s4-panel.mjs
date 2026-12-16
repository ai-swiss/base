// The panel of the co-thinker, served by Studio at /ext/<id>/ under the policy of an extension. The journey plays the
// part of Studio: it sends `init` with a port and answers the requests of the panel as scripted. The panel names the
// model and where it runs, asks, shows questions, proposes edits and says how many were left out; a backend that
// refuses or stays silent ends with the panel saying so, with the next step, and a field that cannot be used; a request
// with no answer gives the form back. Opened alone, the panel says it works inside Studio. Every width, theme and
// language of each state a person meets is a state panel-* of test/e2e/states.mjs, drawn by `panelState` below.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { REPO_ROOT } from '../../lib/harness.mjs';

const ADDRESS = 'AGENTS.md#deposit';
const NOT_READY = 'No model answers the co-thinker on this computer, so it cannot help here yet. Meanwhile, Shape with your assistant in the Folder works with any chat assistant by copy and paste; to set up the co-thinker, see contrib/README.md.';

// How long the panel waits for an answer of Studio, read from the panel itself (STUDIO_WAIT_MS of
// contrib/studio-cothinker/panel.html); the clock of the page is moved past it by a second.
const PANEL_HTML = join(REPO_ROOT, 'contrib', 'studio-cothinker', 'panel.html');
const PANEL_WAIT_MS = (() => {
  const m = /\bconst STUDIO_WAIT_MS = (\d+);/.exec(readFileSync(PANEL_HTML, 'utf8'));
  if (!m) throw new Error(`${PANEL_HTML} defines no \`const STUDIO_WAIT_MS = <ms>;\`, the wait test/e2e/journeys/s4-panel.mjs moves the clock past: correct one or the other.`);
  return Number(m[1]);
})();
const PAST_THE_WAIT_MS = PANEL_WAIT_MS + 1000;

const WORDS = {
  en: { ask: 'Make the deposit rule shorter', answer: 'for clubs only', question: 'For which groups?', reply: 'Here is a shorter rule for clubs.', asking: 'Which groups do you mean?', review: 'Your turn: review 1 proposed edit', noModel: 'No model' },
  fr: { ask: "Raccourcir la règle de l'acompte", answer: 'pour les clubs seulement', question: 'Pour quels groupes?', reply: 'Voici une règle plus courte pour les clubs.', asking: 'De quels groupes parlez-vous?', review: 'À vous: relisez 1 modification proposée', noModel: 'Aucun modèle' },
};

// Runs in the page: Studio's side of the channel. `script` says how each kind of request is answered; `silent`
// answers nothing. What the panel sent is kept in `window.__seen`.
function playStudio({ address, lang, theme, script }) {
  const channel = new MessageChannel();
  window.__seen = [];
  window.__script = script;
  let calls = 0;
  channel.port1.onmessage = (ev) => {
    const msg = ev.data;
    window.__seen.push(msg);
    const s = window.__script;
    let answer;
    if (msg.op === 'read') answer = s.read;
    else if (msg.op === 'propose') answer = s.propose;
    else if (msg.payload && msg.payload.hello) answer = s.hello;
    else answer = s.calls[Math.min(calls++, s.calls.length - 1)];
    if (answer !== 'silent') channel.port1.postMessage({ id: msg.id, ...answer });
  };
  window.postMessage({ type: 'init', extension: 'cothinker', slot: 'thing-drawer', address, lang, theme, context: {} }, '*', [channel.port2]);
}

function script(lang, over = {}) {
  const w = WORDS[lang];
  return {
    hello: { ok: true, result: { module_id: 'local:demo-model', host: 'localhost:11434' } },
    read: { ok: true, result: { result: { kind: 'rule', address: ADDRESS, texts: [{ text: 'A club of ten or more pays half the stay.' }] } } },
    calls: [
      // A first answer that asks: its edit is not proposed.
      { ok: true, result: { reply: w.asking, questions: [w.question], edits: [['set', ADDRESS, 'too early']] } },
      // A second answer with two edits, one of which would load an address, and one more the backend left out.
      { ok: true, result: { reply: w.reply, questions: [], edits: [['set', ADDRESS, 'A club pays half the stay.'], ['fetch', 'somewhere']], dropped: 1 } },
    ],
    propose: { ok: true, result: { staged: 1 } },
    ...over,
  };
}

// Studio on F1 with the panel as an extension: the address of the panel.
async function servePanel(s) {
  const config = join(s.work, 'cothinker.config.json');
  writeFileSync(config, JSON.stringify({
    studio_extensions: [{ id: 'cothinker', label: 'Co-thinker', slot: 'thing-drawer', file: join(s.repo, 'contrib', 'studio-cothinker', 'panel.html') }],
  }, null, 2) + '\n');
  const studio = await s.startStudio(s.fixtures.F1, { globals: ['--config', config] });
  return `${studio.origin}/ext/cothinker/`;
}

// The panel opened, with Studio's side played as `playOptions.script` says.
async function openPanel(s, url, options, playOptions) {
  const page = await s.openPage(url, { ...options, allowed: (u) => u === url });
  await page.evaluate(playStudio, { address: ADDRESS, lang: options.lang || 'en', theme: options.theme || 'light', ...playOptions });
  return page;
}

// A question asked with the keyboard, until the model asks one back.
async function ask(page, lang) {
  await page.locator('#ask-submit:enabled').waitFor({ timeout: 10000 });
  await page.locator('#ask-input').focus();
  await page.keyboard.type(WORDS[lang].ask);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
}

// One whole conversation: a question, its answer, a proposal.
async function converse(page, lang) {
  await ask(page, lang);
  await page.locator('#q-input-0').waitFor({ state: 'visible', timeout: 10000 });
  await page.locator('#q-input-0').focus();
  await page.keyboard.type(WORDS[lang].answer);
  await page.keyboard.press('Enter');
  await page.locator('.turn__review').waitFor({ state: 'visible', timeout: 10000 });
}

export const journey = {
  id: 's4-panel',
  title: 'Co-thinker panel: served by Studio, handshake, questions, proposal, edits left out, a silent backend ends busy, axe in both themes',
  async run(s) {
    const url = await servePanel(s);
    const open = (options, playOptions) => openPanel(s, url, options, playOptions);
    const seen = (page, op) => page.evaluate((wanted) => window.__seen.filter((m) => m.op === wanted), op);
    const text = (page, selector) => page.locator(selector).innerText();

    await s.step('the panel names the model and where it runs', async () => {
      const page = await open({}, { script: script('en') });
      await page.locator('#ask-submit:enabled').waitFor({ timeout: 10000 });
      s.equal(await text(page, '#model-badge'), 'demo-model · on this computer', 'the badge after the handshake');
      s.equal(await text(page, '#thing-label'), ADDRESS, 'the thing the panel serves');
      s.equal(await text(page, '#drawer-foot'), 'The co-thinker cannot change your files: you review each proposal first.', 'the foot says what the panel cannot do');
      s.equal(await page.locator('#intro').isVisible(), true, 'an empty conversation says what the panel does');
      s.equal(await page.locator('#status').isVisible(), false, 'no status after a handshake that held');
      s.equal((await seen(page, 'ext_call'))[0].payload, { form: 1, hello: true }, 'the first request is the handshake');
      await s.axe(page, 'the panel after the handshake');

      await converse(page, 'en');
      const calls = (await seen(page, 'ext_call')).map((m) => m.payload).filter((p) => !p.hello);
      // The id of a request is the panel's own counter: it is held to be a number of its own, not a given value.
      const [{ id: readId, ...read }] = await seen(page, 'read');
      s.equal(read, { op: 'read', tool: 'at', arguments: { address: ADDRESS } }, 'the panel reads the thing before it asks');
      s.ok(Number.isInteger(readId) && readId !== (await seen(page, 'ext_call'))[0].id, `the read has an id of its own, not the handshake's: ${readId}`);
      s.equal([calls[0].ask, calls[0].address, calls[0].kind, calls[0].text, calls[0].lang, calls[0].before], [WORDS.en.ask, ADDRESS, 'rule', 'A club of ten or more pays half the stay.', 'en', []], 'what is sent to the model');
      s.equal([calls[1].ask, calls[1].before], [`${WORDS.en.question} ${WORDS.en.answer}`, [{ ask: WORDS.en.ask, reply: WORDS.en.asking }]], 'the answers are sent with the conversation so far');
      const proposals = await seen(page, 'propose');
      s.equal(proposals.map((m) => [m.change, m.note]), [['["set","AGENTS.md#deposit","A club pays half the stay."]\n', WORDS.en.reply]], 'one proposal, of the edit that loads nothing, after the last question');
      s.equal(await page.locator('.turn').count(), 2, 'the turns of the conversation');
      s.equal(await page.locator('.turn__dropped').allInnerTexts(), [
        '1 edit from the model was left out: the co-thinker cannot propose it.',
        '2 edits from the model were left out: the co-thinker cannot propose them.',
      ], 'each turn says how many edits were left out');
      s.equal(await text(page, '.turn__review'), 'Your turn: review 1 proposed edit', 'the turn says what waits for review');
      s.ok((await page.locator('.turn__method').last().innerText()).includes(`Sent to the model: the text of ${ADDRESS}.`), 'the method strip says what was sent to the model');
      s.equal(await page.locator('#questions-form').isVisible(), false, 'the questions leave once answered');
      s.equal(await page.locator('#intro').isVisible(), false, 'the line that says what the panel does leaves once there is a turn');
      await s.axe(page, 'the panel after a conversation');
    });

    await s.step('a backend that refuses the handshake: the next step is said, and the field cannot be used', async () => {
      const page = await open({}, { script: script('en', { hello: { ok: false, code: 'E_EXT' } }) });
      await page.locator('#status').waitFor({ state: 'visible', timeout: 10000 });
      s.equal([await text(page, '#model-badge'), await text(page, '#status')], ['No model', NOT_READY], 'the badge and the status');
      s.equal(await page.locator('#status').getAttribute('class'), 'notice', 'the status is a notice, not an error');
      s.equal([await page.locator('#ask-input').isDisabled(), await page.locator('#ask-submit').isDisabled()], [true, true], 'the field and its button are disabled');
      await s.axe(page, 'the panel with no backend');
    });

    await s.step('a backend that stays silent ends with the panel saying so and the form given back', async () => {
      const silent = await open({ clock: 'installed' }, { script: script('en', { hello: 'silent' }) });
      s.equal(await text(silent, '#model-badge'), 'Connecting...', 'the badge while the handshake waits');
      s.equal(await silent.locator('#ask-input').isDisabled(), true, 'the field waits for the handshake');
      await silent.clock.fastForward(31000);
      await silent.locator('#status').waitFor({ state: 'visible', timeout: 10000 });
      s.equal([await text(silent, '#model-badge'), await text(silent, '#status')], ['No model', NOT_READY], 'a handshake with no answer');
      s.equal(await silent.locator('#ask-submit').isDisabled(), true, 'the button stays disabled');
      const page = await open({ clock: 'installed' }, { script: script('en', { read: 'silent' }) });
      await page.locator('#ask-submit:enabled').waitFor({ timeout: 10000 });
      await page.locator('#ask-input').fill('Anything');
      await page.locator('#ask-submit').click();
      s.equal(await page.locator('#ask-submit').isDisabled(), true, 'the form is held while the panel waits');
      await page.clock.fastForward(PAST_THE_WAIT_MS);
      await page.locator('#ask-submit:enabled').waitFor({ timeout: 10000 });
      s.equal(await text(page, '#status'), 'No answer came in time. You can ask again.', 'a request with no answer');
    });

    await s.step('opened alone, the panel says that it works inside Studio', async () => {
      const page = await s.openPage(url, { clock: 'installed', allowed: (u) => u === url });
      await page.clock.fastForward(3500);
      await page.locator('#status').waitFor({ state: 'visible', timeout: 10000 });
      s.equal([await text(page, '#model-badge'), await text(page, '#status')], ['Not in Studio', 'This panel works inside BASE Studio: open it from the drawer of a thing in Studio.'], 'the badge and the status');
      s.equal(await page.locator('#ask-input').isDisabled(), true, 'the field cannot be used');
      await s.axe(page, 'the panel opened alone');
      await page.context().close();
    });

    await s.step('a refusal of the model call or of the proposal is said with its code', async () => {
      const refused = await open({}, { script: script('en', { calls: [{ ok: false, code: 'E_EXT_TIMEOUT' }] }) });
      await refused.locator('#ask-submit:enabled').waitFor({ timeout: 10000 });
      await refused.locator('#ask-input').fill('Anything');
      await refused.locator('#ask-submit').click();
      await refused.locator('#status').waitFor({ state: 'visible', timeout: 10000 });
      s.equal(await text(refused, '#status'), 'The co-thinker backend could not answer (E_EXT_TIMEOUT).', 'a model call that failed');
      s.equal(await refused.locator('#ask-submit').isEnabled(), true, 'the form is given back');
    });
  },
};

// The states panel-* of test/e2e/states.mjs, one per state of the panel a person meets, on one Studio for all their
// combinations: `questions`, the model asks one back; `edits`, a whole conversation that ends with an edit proposed
// and edits left out; `not-ready`, no model answers the handshake; `unavailable`, the backend could not answer a
// question; `alone`, opened outside Studio. Studio gives the panel its language and theme, so each capture holds to
// them; opened alone the panel has none to follow and speaks English, the only language its state declares.
export function panelState(kind) {
  return {
    prepare: (s) => servePanel(s),
    async draw(s, combo, url) {
      const w = WORDS[combo.lang];
      if (kind === 'alone') {
        const page = await s.openPage(url, { ...combo, clock: 'installed', allowed: (u) => u === url });
        await page.clock.fastForward(3500);
        await page.locator('#status').waitFor({ state: 'visible', timeout: 10000 });
        s.equal(await page.locator('#ask-input').isDisabled(), true, 'the field cannot be used');
        s.equal(await page.locator('html').getAttribute('lang'), combo.lang, 'the language of the panel');
        return page;
      }
      const over = { 'not-ready': { hello: { ok: false, code: 'E_EXT' } }, unavailable: { calls: [{ ok: false, code: 'E_EXT_TIMEOUT' }] } }[kind] || {};
      const page = await openPanel(s, url, combo, { script: script(combo.lang, over) });
      if (kind === 'questions') {
        await ask(page, combo.lang);
        await page.locator('#q-input-0').waitFor({ state: 'visible', timeout: 10000 });
      } else if (kind === 'edits') {
        await converse(page, combo.lang);
        s.equal(await page.locator('.turn__review').innerText(), w.review, 'what waits for review, in the language Studio gave');
      } else if (kind === 'not-ready') {
        await page.locator('#status').waitFor({ state: 'visible', timeout: 10000 });
        s.equal(await page.locator('#model-badge').innerText(), w.noModel, 'the badge, in the language Studio gave');
      } else if (kind === 'unavailable') {
        await ask(page, combo.lang);
        await page.locator('#status').waitFor({ state: 'visible', timeout: 10000 });
        s.ok((await page.locator('#status').innerText()).includes('E_EXT_TIMEOUT'), 'the status names the code of the backend');
      } else {
        throw new Error(`panelState: no state ${kind}`);
      }
      s.equal([await page.locator('html').getAttribute('lang'), await page.locator('html').getAttribute('data-theme')], [combo.lang, combo.theme], 'the language and the theme Studio gave');
      s.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'the page fits its width');
      return page;
    },
  };
}
