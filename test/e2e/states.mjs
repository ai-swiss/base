// The states of the browser suite, one list for the sweep and for the captures: each screen a person meets, on the
// folder or the page that shows it best, drawn in every combination of its matrix. Every screen holds the invariants of
// its surface and passes axe, and `npm run test:e2e -- --capture <dir>` keeps one capture of each, named and listed in
// a manifest by test/e2e/lib/captures.mjs. A state that cannot be drawn fails the run with its id.
//
// Every state has an id, a title, its axes in the index of checks (test/checks/axes.json; its one surface is the
// surface of its captures), and may narrow its `matrix` ({ widths, themes, langs }, each some of the lists below) and
// take a `mode`: `focus` (a control of one kind reached by the keyboard, `focus: { kind, selector, open? }`, its ring
// held to be drawn; `open` is a control that shows the target when pressed, as the filter of a narrow Folder) or
// `zoom200` (the text of the browser at 200 %, held to be followed by the page).
//
// A state of Studio names its fixture, the flags of its server (a list, or a function of the fixtures), the global
// options before `serve`, `env(dir)` for a server that runs with variables of its own (dir is a directory of the state),
// the fragment that opens it (a string, or a function of the fixtures), `before(page)` for what is set before the page
// loads, the `data-el` that says it is drawn, what is pressed then (`then(page, fixtures)`), for a screen that a
// fragment alone does not open, and `forgive`, the breaches the screen provokes on purpose (a request it aborts).
// `known: { widths?, langs?, finding }` declares the screens of those combinations a known failure: drawn and captured
// whatever they break, counted apart with the finding, and a fault the day they hold.
// `window: true` captures the window as it stands rather than the whole page: a dialog fixed over the page is drawn
// where a person sees it, not stretched over a page drawn whole.
//
// A state of another surface (portal, sheet, panel) begins its id with its surface and gives `prepare(s)`, run once,
// and `draw(s, combo, prepared)`, which opens its page with the toolbox of the surface journeys at the combination
// (`s.openPage(url, { ...combo })`) and returns it drawn. Its drawing lives beside the journey of its surface.

import { combinationsOf, stateFaults } from './lib/captures.mjs';
import { TO_END, leaveAndReturn } from './journeys/flow.mjs';
import { portalView } from './journeys/s1-portal.mjs';
import { propositionSheet } from './journeys/s2-proposition.mjs';
import { decisionSheet } from './journeys/s3-decision-sheet.mjs';
import { panelState } from './journeys/s4-panel.mjs';

export const WIDTHS = [390, 1024, 1280, 1440];
export const THEMES = ['light', 'dark'];
export const LANGS = ['en', 'fr'];
// The languages Studio ships. German and Italian are drawn by the narrow states below only: Page 0 and Changes at a
// narrow and a wide window.
export const SHIPPED_LANGS = ['en', 'fr', 'de', 'it'];
const OTHER_LANGS_MATRIX = { widths: [390, 1280], langs: ['de', 'it'] };

const rich = (f) => ['--config', f.F4config];

const PORTAL = { mechanism: ['conversational-shaping-scaled-guide'], surface: ['portal'] };
const SHEET_DECISION = { mechanism: ['conversational-shaping-scaled-guide', 'semantic-impact-due-dates'], surface: ['sheet'] };
const PANEL = { mechanism: ['declarative-views-sandboxed-extensions', 'conversational-shaping-scaled-guide'], surface: ['panel'] };
// A focus ring is judged in both themes, at a wide and a narrow window; text at 200 % at 1280 and 390 px, in both
// languages, French being the longer. The panel is a drawer of Studio, whose widths are 390, 1280 and 1440.
const FOCUS_MATRIX = { widths: [390, 1280] };
const ZOOM_MATRIX = { widths: [390, 1280], themes: ['light'] };
const PANEL_MATRIX = { widths: [390, 1280, 1440] };

// The text panel of a way of working opens its editor, a line is typed, and the preview opens the sheet that confirms
// the write. Nothing is written.
async function openConfirmSheet(page) {
  const editBtn = page.locator('[data-el="thing-btn-edit"]');
  const field = page.locator('[data-el="thing-edit-field"]');
  // Multiple screens of one sweep state share a server; an earlier screen may have auto-saved a .proposed/ draft,
  // which reopens the editor automatically on load (X135).
  await page.locator('[data-el="thing-btn-edit"], [data-el="thing-edit-field"]').first().waitFor({ state: 'visible', timeout: 10000 });
  if (!(await field.isVisible())) await editBtn.click();
  await field.waitFor({ state: 'visible', timeout: 10000 });
  const cur = await field.inputValue();
  if (!cur.includes('Ask for the name of the group leader.')) {
    await field.focus();
    await page.keyboard.press(TO_END);
    await page.keyboard.type('\n4. Ask for the name of the group leader.');
  }
  await page.locator('[data-el="thing-edit-preview"]').click();
  await page.locator('[data-el="confirm-sheet"]').waitFor({ state: 'visible', timeout: 10000 });
  // The field typed in scrolled the page; the sheet stands over its top, as when the sheet is opened from there. A
  // link left half under the sticky bar of the page would be judged by axe as a target too small.
  await page.evaluate(() => window.scrollTo(0, 0));
}

// A state of the folder of the hut whose control of one kind takes the focus from the keyboard.
const focusOn = (kind, selector, open) => ({
  axes: { mechanism: ['base-studio-workshop'], surface: ['studio'] },
  fixture: 'F1',
  flags: ['--write', '--run'],
  fragment: 'folder',
  ready: 'folder-zone-ways',
  mode: 'focus',
  focus: { kind, selector, ...(open ? { open } : {}) },
  matrix: FOCUS_MATRIX,
});

// A state of the sweep with the text at 200 %: the fields of the state it zooms; the zoomed state gives its own id
// and title after them. At 390 px too the page scrolls nothing sideways and its top bar cuts nothing (WCAG 1.4.10).
/** @param {string} id */
function zoomed(id) {
  const base = BASE_STATES.find((s) => s.id === id);
  if (!base) throw new Error(`test/e2e/states.mjs: no state ${id} to draw with the text at 200 %`);
  return { ...base, mode: 'zoom200', matrix: ZOOM_MATRIX };
}

/** @type {import('./lib/captures.mjs').State[]} */
const BASE_STATES = [
  { id: 'page0', title: 'Page 0 (folder with no AGENTS.md)', axes: { mechanism: ['base-studio-workshop', 'conversational-shaping-scaled-guide'], surface: ['studio'] }, fixture: 'F0', flags: ['--write'], fragment: 'folder', ready: 'page0-card' },
  { id: 'broken', title: 'Folder with a dead link to correct', axes: { mechanism: ['base-studio-workshop', 'recursive-parts'], surface: ['studio'] }, holds: ['B2.V32'], fixture: 'F3', flags: ['--write', '--run'], fragment: 'folder', ready: 'folder-to-repair' },
  { id: 'broken-pin', title: 'Folder with a mounted package changed', axes: { mechanism: ['base-studio-workshop', 'pinned-external-packages', 'recursive-parts'], surface: ['studio'] }, holds: ['B2.V22', 'B2.V32', 'B2.V41'], fixture: 'F3pin', flags: ['--write'], fragment: 'folder', ready: 'folder-btn-review-pin' },
  { id: 'broken-pages', title: 'Folder with an index page edited by hand', axes: { mechanism: ['base-studio-workshop', 'generated-navigation-maps'], surface: ['studio'] }, holds: ['B1.M16', 'B2.P22'], fixture: 'F3pages', flags: ['--write'], fragment: 'folder', ready: 'folder-btn-update-pages' },
  { id: 'broken-tool', title: 'Folder with an error no repair computes', axes: { mechanism: ['base-studio-workshop', 'executable-script-tools'], surface: ['studio'] }, fixture: 'F3tool', flags: ['--write'], fragment: 'folder', ready: 'folder-btn-copy-assistant' },
  { id: 'bare', title: 'Folder just started, with no way of working', axes: { mechanism: ['base-studio-workshop', 'ways-of-working'], surface: ['studio'] }, fixture: 'F6', flags: ['--write'], fragment: 'folder', ready: 'folder-ways-empty' },
  { id: 'hut', title: 'Folder: mountain-hut', axes: { mechanism: ['base-studio-workshop', 'recursive-parts'], surface: ['studio'] }, holds: ['B2.K26', 'B2.K33', 'B2.S08', 'B2.S20', 'B2.S23'], fixture: 'F1', flags: ['--write', '--run'], fragment: 'folder', ready: 'folder-zone-ways' },
  { id: 'dupont', title: 'Folder: dupont-quotes', axes: { mechanism: ['base-studio-workshop', 'structured-capability-effects'], surface: ['studio'] }, fixture: 'F2', flags: ['--write', '--run'], fragment: 'folder', ready: 'folder-zone-all' },
  { id: 'rich', title: 'Folder with open work, a package behind, a view and extensions', axes: { mechanism: ['base-studio-workshop', 'declarative-views-sandboxed-extensions', 'semantic-impact-due-dates', 'pinned-external-packages'], surface: ['studio'] }, fixture: 'F4', flags: ['--write', '--run'], globals: rich, fragment: 'folder', ready: 'folder-open-work' },
  { id: 'thing', title: 'Thing: a way of working, its text', axes: { mechanism: ['base-studio-workshop', 'ways-of-working'], surface: ['studio'] }, fixture: 'F1', flags: ['--write'], fragment: 'thing&at=reception/group-booking&tab=text', ready: 'thing-text-panel' },
  { id: 'table', title: 'Thing: a table, what a session reads', axes: { mechanism: ['base-studio-workshop', 'exhaustive-decision-tables'], surface: ['studio'] }, fixture: 'F1', flags: ['--write'], fragment: 'thing&at=reception/prices.md%23half-board-rates&tab=delivery', ready: 'thing-table-grid' },
  { id: 'try', title: 'Try: the walk', axes: { mechanism: ['base-studio-workshop', 'deterministic-delivery-walk', 'executable-script-tools'], surface: ['studio'] }, fixture: 'F1', flags: ['--run'], fragment: 'try', ready: 'try-panel' },
  { id: 'change', title: 'Changes, with the comparison with the last revision', axes: { mechanism: ['base-studio-workshop', 'preview-then-write-edits'], surface: ['studio'] }, holds: ['B1.M21'], fixture: 'F1', flags: ['--write'], fragment: 'change', ready: 'change-compare-form' },
  { id: 'change-bare', title: 'Changes of a folder with no revision, which has nothing to compare with', axes: { mechanism: ['base-studio-workshop', 'preview-then-write-edits'], surface: ['studio'] }, fixture: 'F6', flags: ['--write'], fragment: 'change', ready: 'change-no-revision' },
  { id: 'docs', title: 'Docs', axes: { mechanism: ['base-studio-workshop', 'conversational-shaping-scaled-guide'], surface: ['studio'] }, fixture: 'F1', flags: [], fragment: 'docs', ready: 'docs-screen' },
  { id: 'runs', title: 'Runs', axes: { mechanism: ['base-studio-workshop', 'sandboxed-evaluation-run-store'], surface: ['studio'] }, fixture: 'Rfolder', flags: (f) => ['--runs', f.R], fragment: 'runs', ready: 'runs-list' },
  { id: 'runs-none', title: 'Runs of an empty store', axes: { mechanism: ['base-studio-workshop', 'sandboxed-evaluation-run-store'], surface: ['studio'] }, fixture: 'F1', flags: (f) => ['--runs', f.R0], fragment: 'runs', ready: 'runs-empty' },
  { id: 'page0-langs', title: 'Page 0 in German and Italian', axes: { mechanism: ['base-studio-workshop', 'conversational-shaping-scaled-guide'], surface: ['studio'] }, fixture: 'F0', flags: ['--write'], fragment: 'folder', ready: 'page0-card', matrix: OTHER_LANGS_MATRIX },
  { id: 'change-langs', title: 'Changes in German and Italian, with the comparison with the last revision', axes: { mechanism: ['base-studio-workshop', 'preview-then-write-edits'], surface: ['studio'] }, fixture: 'F1', flags: ['--write'], fragment: 'change', ready: 'change-compare-form', matrix: OTHER_LANGS_MATRIX },
  {
    id: 'palette',
    title: 'The palette open over Folder',
    axes: { mechanism: ['base-studio-workshop', 'exact-lookup'], surface: ['studio'] },
    fixture: 'F4',
    flags: ['--write', '--run'],
    globals: rich,
    fragment: 'folder',
    ready: 'folder-zone-ways',
    async then(page) {
      // The shortcut, at every width: under 640 px the button of the palette leaves the bar for More.
      await page.keyboard.press('ControlOrMeta+k');
      await page.locator('[data-el="palette-input"]').first().waitFor({ state: 'visible', timeout: 10000 });
    },
  },
];

/** @type {import('./lib/captures.mjs').State[]} */
export const STATES = [
  ...BASE_STATES,

  // Errors a person meets: the server that does not answer (Retry), a write refused by the program with its hint, and
  // Page 0 on a server that cannot write. The folder to repair stands above (broken), in both languages.
  {
    id: 'unreachable',
    title: 'Folder whose server does not answer: the fault, with Retry',
    axes: { mechanism: ['base-studio-workshop'], surface: ['studio'] },
    fixture: 'F1',
    flags: ['--write'],
    fragment: 'folder',
    // Every call of the page fails as a network that drops it does; the page itself was served.
    before: (page) => page.route('**/mcp', (route) => route.abort()),
    forgive: [/^console error: Failed to load resource/],
    ready: 'banner-network-error',
    async then(page) {
      await page.locator('[data-el="banner-network-error"] button').waitFor({ state: 'visible', timeout: 10000 })
        .catch(() => { throw new Error('the fault of a screen that could not load offers no button to load it again (Retry)'); });
    },
  },
  {
    id: 'refused-write',
    window: true,
    title: 'A write keep would refuse (read-only: the folder cannot be written here), said in the sheet that asked for it, with no Keep',
    axes: { mechanism: ['base-studio-workshop', 'preview-then-write-edits', 'idempotent-witness-2pc-writes'], surface: ['studio'] },
    // A keep takes its lock in the store of the agreed state: in F1locked no one may write there. The print of change
    // already says that keep would refuse it (`refused: read-only`, Part 1, I.5.7), so the sheet says so before the
    // files and offers no Keep (need B2-V32): nothing is sent that the program would refuse.
    fixture: 'F1locked',
    flags: ['--write'],
    fragment: 'thing&at=reception/group-booking&tab=text',
    ready: 'thing-text-panel',
    async then(page) {
      await openConfirmSheet(page);
      const banner = page.locator('[data-el="confirm-sheet"] [data-el="change-refused"]');
      await banner.waitFor({ state: 'visible', timeout: 10000 }).catch(() => { throw new Error('the sheet of a print keep would refuse says nothing of it'); });
      const said = await banner.innerText();
      if (!/cannot be written here|ne peut pas être écrit ici/.test(said)) throw new Error(`the sheet does not say that the folder cannot be written here: ${said.replace(/\s+/g, ' ').slice(0, 200)}`);
      if (await page.locator('[data-el="confirm-sheet"] [data-el="confirm-btn-write"]').count() > 0) throw new Error('the sheet of a print keep would refuse offers Keep');
    },
  },
  {
    id: 'stale-return',
    title: 'Folder on a return to its tab, the folder written meanwhile: the banner with See what changed and Reload',
    axes: { mechanism: ['base-studio-workshop', 'preview-then-write-edits'], surface: ['studio'] },
    fixture: 'F1',
    flags: ['--write'],
    fragment: 'folder',
    // The read of a return answers the digest of another state, as it does once another hand wrote in the folder: the
    // fixture, which other states read at the same time, is left as it is.
    before: (/** @type {import('playwright-core').Page} */ page) => page.route('**/mcp', async (route) => {
      const sent = route.request().postDataJSON();
      if (sent?.params?.name !== 'check' || Object.keys(sent.params.arguments || {}).length > 0) return route.continue();
      const response = await route.fetch();
      const json = await response.json();
      json.result.structuredContent.digest = `sha256:${'0'.repeat(64)}`;
      return route.fulfill({ response, json });
    }),
    ready: 'folder-zone-ways',
    /** @param {import('playwright-core').Page} page */
    async then(page) {
      await leaveAndReturn(page);
      await page.locator('[data-el="banner-stale-changes"]').waitFor({ state: 'visible', timeout: 10000 })
        .catch(() => { throw new Error('a return to the tab over a folder written meanwhile raises no banner with See what changed'); });
    },
  },
  { id: 'page0-readonly', title: 'Page 0 on a server that cannot write: the command to run instead', axes: { mechanism: ['base-studio-workshop', 'idempotent-witness-2pc-writes'], surface: ['studio'] }, fixture: 'F0', flags: [], fragment: 'folder', ready: 'page0-readonly-cli' },
  {
    id: 'filter-empty',
    title: 'Folder whose filter matches nothing',
    axes: { mechanism: ['base-studio-workshop', 'exact-lookup'], surface: ['studio'] },
    fixture: 'F1',
    flags: ['--write'],
    fragment: 'folder',
    ready: 'folder-zone-all',
    async then(page) {
      const toggle = page.locator('[data-el="folder-filter-toggle-mobile"]');
      if (await toggle.isVisible()) await toggle.click();
      await page.locator('[data-el="folder-filter-input"]').fill('zzzz-nothing-matches');
      await page.waitForFunction(() => {
        const list = /** @type {HTMLElement | null} */ (document.querySelector('[data-el="folder-results-list"]'));
        return list !== null && list.querySelectorAll('a').length === 0 && list.innerText.trim().length > 0;
      }, null, { timeout: 10000 }).catch(() => { throw new Error('the filter that matches nothing leaves results, or says nothing'); });
    },
  },
  { id: 'hut-table', title: 'Folder: mountain-hut, its things as a table', axes: { mechanism: ['base-studio-workshop', 'recursive-parts'], surface: ['studio'] }, fixture: 'F1', flags: ['--write', '--run'], fragment: 'folder&layout=table', ready: 'folder-zone-all', then: (page) => page.locator('[data-el="folder-results-list"] table').first().waitFor({ state: 'visible', timeout: 10000 }) },
  { id: 'runs-trend', title: 'Runs of a store whose run was played: the trend', axes: { mechanism: ['base-studio-workshop', 'sandboxed-evaluation-run-store'], surface: ['studio'] }, fixture: 'RPfolder', flags: (f) => ['--runs', f.RP], fragment: 'runs', ready: 'runs-trend' },
  {
    id: 'runs-trace',
    title: 'Runs: the trace of a case of a played run',
    axes: { mechanism: ['base-studio-workshop', 'sandboxed-evaluation-run-store'], surface: ['studio'] },
    fixture: 'RPfolder',
    flags: (f) => ['--runs', f.RP],
    fragment: (f) => `runs&run=${f.RPrun}`,
    ready: 'runs-detail',
    async then(page) {
      await page.locator('#runs-panel-cases tbody tr button').first().click();
      await page.locator('[data-el="runs-trace-viewer"]').waitFor({ state: 'visible', timeout: 10000 });
    },
  },
  {
    id: 'runs-compare',
    title: 'Runs: a run compared with another',
    axes: { mechanism: ['base-studio-workshop', 'sandboxed-evaluation-run-store'], surface: ['studio'] },
    fixture: 'Rfolder',
    flags: (f) => ['--runs', f.R],
    fragment: (f) => `runs&run=${f.Rruns[1]}&with=${f.Rruns[0]}`,
    ready: 'runs-detail',
    then: (page) => page.locator('.compare-box').first().waitFor({ state: 'visible', timeout: 10000 }),
  },
  {
    id: 'confirm-sheet',
    window: true,
    title: 'The sheet that confirms a write: the difference of an edit, before it is written',
    axes: { mechanism: ['base-studio-workshop', 'preview-then-write-edits'], surface: ['studio'] },
    fixture: 'F1',
    flags: ['--write'],
    fragment: 'thing&at=reception/group-booking&tab=text',
    ready: 'thing-text-panel',
    then: (page) => openConfirmSheet(page),
  },

  // Keyboard focus on each kind of control of Studio, its ring drawn.
  { ...focusOn('tab', '.nav-tab'), id: 'hut-tab-focus', title: 'Folder: a tab of the bar holds the keyboard focus' },
  { ...focusOn('chip', '.filter-chip', '[data-el="folder-filter-toggle-mobile"]'), id: 'hut-chip-focus', title: 'Folder: a chip of the filters holds the keyboard focus' },
  { ...focusOn('card', 'a.thing-card-link'), id: 'hut-card-focus', title: 'Folder: a card holds the keyboard focus' },
  { ...focusOn('button', '[data-el="folder-btn-ai"]'), id: 'hut-button-focus', title: 'Folder: a button holds the keyboard focus' },
  {
    ...focusOn('link', 'a.doc-link'),
    id: 'thing-link-focus',
    title: 'Thing: a link of the text holds the keyboard focus',
    fragment: 'thing&at=reception/group-booking&tab=text',
    ready: 'thing-text-panel',
  },

  // The text of the browser at 200 %, at 1280 and 390 px.
  { ...zoomed('hut'), id: 'hut-zoom200', title: 'Folder: mountain-hut, text at 200 %' },
  { ...zoomed('thing'), id: 'thing-zoom200', title: 'Thing: a way of working, text at 200 %' },
  { ...zoomed('try'), id: 'try-zoom200', title: 'Try: the walk, text at 200 %' },
  { ...zoomed('change'), id: 'change-zoom200', title: 'Changes, text at 200 %' },
  { ...zoomed('runs'), id: 'runs-zoom200', title: 'Runs, text at 200 %' },

  // The documentation portal, opened from a file: each page in English and French, at every width, in both themes;
  // a chip and a card reached by the keyboard; the text at 200 %.
  { id: 'portal-mechanisms', title: 'Portal: the list of mechanisms', axes: PORTAL, ...portalView('#mechanisms') },
  { id: 'portal-simulations', title: 'Portal: the simulations', axes: PORTAL, ...portalView('#simulations') },
  { id: 'portal-article', title: 'Portal: the article of a mechanism', axes: PORTAL, ...portalView('#recursive-parts') },
  { id: 'portal-palette', title: 'Portal: the palette open, with results', axes: PORTAL, ...portalView('#mechanisms', { palette: 'table' }) },
  { id: 'portal-chip-focus', title: 'Portal: a chip of the filters holds the keyboard focus', axes: PORTAL, mode: 'focus', focus: { kind: 'chip', selector: '.chip' }, matrix: FOCUS_MATRIX, ...portalView('#mechanisms') },
  { id: 'portal-card-focus', title: 'Portal: the link of a card holds the keyboard focus', axes: PORTAL, mode: 'focus', focus: { kind: 'card', selector: '#results .card a:not(.pill)' }, matrix: FOCUS_MATRIX, ...portalView('#mechanisms') },
  { id: 'portal-mechanisms-zoom200', title: 'Portal: the list of mechanisms, text at 200 %', axes: PORTAL, mode: 'zoom200', matrix: ZOOM_MATRIX, ...portalView('#mechanisms') },
  { id: 'portal-article-zoom200', title: 'Portal: the article of a mechanism, text at 200 %', axes: PORTAL, mode: 'zoom200', matrix: ZOOM_MATRIX, ...portalView('#recursive-parts') },

  // The two offline sheets of the guide, in English and French: the proposition sheet answered with what blocks its
  // save shown, the decision sheet with two cards answered, and its export dialog.
  { id: 'sheet-proposition', title: 'Proposition sheet: answered, what blocks the save shown', axes: { mechanism: ['conversational-shaping-scaled-guide', 'information-citable-passages'], surface: ['sheet'] }, ...propositionSheet },
  { id: 'sheet-decision', title: 'Decision sheet: two cards answered', axes: SHEET_DECISION, ...decisionSheet() },
  { id: 'sheet-decision-dialog', title: 'Decision sheet: the export asks about the cards left open', axes: SHEET_DECISION, matrix: { widths: [390, 1280] }, ...decisionSheet({ dialog: true }) },

  // The panel of the co-thinker, served by Studio, Studio's side played by the state: a question of the model, the
  // edits proposed, no model, a backend that could not answer, and the panel opened alone.
  { id: 'panel-questions', title: 'Co-thinker panel: the model asks a question', axes: PANEL, matrix: PANEL_MATRIX, ...panelState('questions') },
  { id: 'panel-edits', title: 'Co-thinker panel: after a conversation, edits proposed and edits left out', axes: PANEL, matrix: PANEL_MATRIX, ...panelState('edits') },
  { id: 'panel-not-ready', title: 'Co-thinker panel: no model answers', axes: PANEL, matrix: PANEL_MATRIX, ...panelState('not-ready') },
  { id: 'panel-unavailable', title: 'Co-thinker panel: the backend could not answer a question', axes: PANEL, matrix: PANEL_MATRIX, ...panelState('unavailable') },
  { id: 'panel-alone', title: 'Co-thinker panel: opened outside Studio, in English (no Studio gives it a language)', axes: PANEL, matrix: { ...PANEL_MATRIX, langs: ['en'] }, ...panelState('alone') },
];

const faults = stateFaults(STATES, { widths: WIDTHS, themes: THEMES, langs: LANGS }, { widths: WIDTHS, themes: THEMES, langs: SHIPPED_LANGS });
if (faults.length > 0) throw new Error(`test/e2e/states.mjs: ${faults.join('; ')}`);

// The combinations of a state as a sentence names them, for the line of a state that passed: "4 widths, light and
// dark, en and fr". With no state, those of the whole sweep.
/** @param {Record<string, any>} [state] */
export function combinationsSaid(state = {}) {
  const m = { widths: WIDTHS, themes: THEMES, langs: LANGS, ...(state.matrix || {}) };
  /** @param {Array<string | number>} xs */
  const and = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  const widths = m.widths.length === WIDTHS.length ? `${WIDTHS.length} widths` : `${and(m.widths)} px`;
  return [widths, and(m.themes), and(m.langs), state.mode].filter(Boolean).join(', ');
}

// The combinations of a state (with no state, of the whole sweep), in the order of the capture files.
/** @param {import('./lib/captures.mjs').State} [state] */
export function combinations(state = { id: '', axes: {} }) {
  return combinationsOf(state, { widths: WIDTHS, themes: THEMES, langs: LANGS });
}
