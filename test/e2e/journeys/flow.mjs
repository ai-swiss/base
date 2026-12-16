// What the journeys of the guided flows share: the keyboard as the one way to reach a control, the count of filled
// buttons a screen shows, the calls the page sends, a folder put back as it was after a journey wrote in it, a call of
// an assistant to the server of the page, a return of the person to the tab, and a message of the page by its key.

import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REPO_ROOT, git } from '../../lib/harness.mjs';

import { filledControls } from '../lib/invariants.mjs';

export const settled = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

export const hashOf = (page) => page.evaluate(() => location.hash);

// The screen has drawn the load of its route (ui/studio/src/main.js holds aria-busy on it until then), so the calls of
// that load are behind a step that counts the requests a control sends.
/** @param {import('playwright-core').Page} page */
export const screenDrawn = (page) => page.waitForFunction(() => !document.getElementById('screen')?.hasAttribute('aria-busy')).then(() => settled(page));

// Waits until every request of the page is answered and none was sent for `ms`: a call of the load of a screen that a
// slow machine sends once another is answered, after aria-busy is lifted, is behind the step that counts or measures,
// not inside it. A page that is not quiet within `limit` fails, with the requests it still waits for.
/** @param {import('playwright-core').Page} page @param {{ requests: string[], unanswered: () => string[] }} watch @param {number} [ms] @param {number} [limit] */
export async function quiet(page, { requests, unanswered }, ms = 300, limit = 10000) {
  const end = Date.now() + limit;
  let [seen, since] = [requests.length, Date.now()];
  while (Date.now() - since < ms) {
    await settled(page);
    if (Date.now() > end) throw new Error(`the page is not quiet after ${limit} ms; not answered: ${unanswered().join(', ') || 'none'}; last sent: ${requests.slice(-4).join(', ')}`);
    if (unanswered().length > 0 || requests.length !== seen) [seen, since] = [requests.length, Date.now()];
  }
}

// Presses Tab until the focus is on the first element `selector` names, and fails when it never gets there: a
// control the keyboard cannot reach fails the journey that needs it.
export async function tabTo(page, selector, max = 120) {
  const there = () => page.evaluate((sel) => {
    const a = document.activeElement;
    return Boolean(a && a !== document.body && a.matches(sel));
  }, selector);
  for (let i = 0; i < max; i++) {
    if (await there()) return;
    await page.keyboard.press('Tab');
  }
  if (await there()) return;
  throw new Error(`Tab never reached ${selector} in ${max} presses`);
}

// The keys that select all, go to the end of a field and open the palette, on the system the browser runs on.
// Playwright's ControlOrMeta is Meta on macOS and Control elsewhere; going to the end has no such pair.
export const SELECT_ALL = 'ControlOrMeta+a';
export const TO_END = process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End';
export const PALETTE_KEY = 'ControlOrMeta+k';

// The number a pill of a count starts with, read whole: a pill that says 10 does not count 1.
export const PILL_NUMBER = /^\s*(\d+)/;

/** @param {string} text @param {number} want */
export function pillHolds(text, want) {
  const m = PILL_NUMBER.exec(text);
  return m !== null && Number(m[1]) === want;
}

// Waits until the tab Changes counts `n` edits, by the rule of `pillHolds` (the page reads the same expression).
/** @param {import('playwright-core').Page} page @param {number} n */
export const changeCount = (page, n) => page.waitForFunction(({ want, source }) => {
  const pill = document.querySelector('[data-el="tab-change-count"]');
  const m = pill === null ? null : new RegExp(source).exec(pill.textContent || '');
  return m !== null && Number(m[1]) === want;
}, { want: n, source: PILL_NUMBER.source });

// The pixels the page scrolls sideways: the width of its content past the width of its window without the scroll
// bar, the measure the invariants of lib/invariants.mjs hold.
/** @param {import('playwright-core').Page} page */
export const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// Opens a fragment and loads the page again. A change of fragment alone redraws the screen in the page as it stands;
// the load gives a screen drawn from nothing, with no note, field or menu left open by a step before.
/** @param {{ open: (fragment: string) => Promise<unknown>, page: import('playwright-core').Page }} t @param {string} fragment */
export async function openAnew(t, fragment) {
  await t.open(fragment);
  await t.page.reload();
}

// What gives an element a box of its own, as a person sees it: a border drawn on all four sides (a style other than
// none and a width above zero) or a ground that is not fully clear. A line on one side or two is a rule between rows,
// not a box. An empty string is no box. The colour is read by its alpha, whatever the browser writes it as.
/** @param {import('playwright-core').Locator} locator */
export const boxOfItsOwn = (locator) => locator.evaluate((n) => {
  const s = getComputedStyle(n);
  const drawn = ['Top', 'Right', 'Bottom', 'Left'].filter((side) => s.getPropertyValue(`border-${side.toLowerCase()}-style`) !== 'none' && parseFloat(s.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0);
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.fillStyle = s.backgroundColor;
  ctx.fillRect(0, 0, 1, 1);
  const alpha = ctx.getImageData(0, 0, 1, 1).data[3];
  const out = [];
  if (drawn.length === 4) out.push('a border on every side');
  if (alpha > 0) out.push(`a ground ${s.backgroundColor}`);
  return out.join(' and ');
});

export const byEl = (id) => `[data-el="${id}"]`;

// The filled controls of the screen (filledControls of lib/invariants.mjs, the one definition) are those expected.
export async function oneFilled(t, where, expected) {
  const found = await filledControls(t.page);
  t.equal(found.join(', '), expected.join(', '), `the filled buttons of ${where}`);
}

// Every tools/call the page sends from now on: [{ name, args }].
export function watchCalls(page) {
  const calls = [];
  page.on('request', (req) => {
    if (req.method() !== 'POST' || !req.url().endsWith('/mcp')) return;
    let sent;
    try { sent = JSON.parse(req.postData() || '{}'); } catch { return; }
    if (sent.method === 'tools/call' && sent.params) calls.push({ name: sent.params.name, args: sent.params.arguments || {} });
  });
  return calls;
}

// The files and the directories under `dir`, its history apart, as paths relative to it.
/** @param {string} dir @param {string} [base] @param {{ files: string[], dirs: string[] }} [out] */
function entriesUnder(dir, base = dir, out = { files: [], dirs: [] }) {
  for (const name of readdirSync(dir)) {
    if (name === '.git') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      out.dirs.push(full.slice(base.length + 1));
      entriesUnder(full, base, out);
    } else {
      out.files.push(full.slice(base.length + 1));
    }
  }
  return out;
}

// Resolves once the page has read the folder as a write left it. Armed before the press that writes: the answer of
// `keep` carries the digest of the state it leaves, and a later answer of the server that carries that digest proves
// that the page read the folder again. A screen chains its reads (`at`, then the `facts` of the thing, then its
// draft), and between two of them no call is in flight: the wait then lasts until the screen region is no longer busy
// (ui/studio/src/main.js holds aria-busy on it from the start of the load of a route until that load has drawn), and
// then until no call to the server is in flight. A page that reads nothing after the write fails the wait, with the
// digest it waited for. No delay stands in for it: a read of the page before this resolves may see the folder before
// the write.
export function readAfterWrite(page, { timeout = 15000 } = {}) {
  let after = null;
  let inFlight = 0;
  const isCall = (/** @type {any} */ req) => req.method() === 'POST' && req.url().endsWith('/mcp');
  const started = (/** @type {any} */ req) => { if (isCall(req)) inFlight++; };
  const ended = (/** @type {any} */ req) => { if (isCall(req)) inFlight--; };
  page.on('request', started);
  page.on('requestfinished', ended);
  page.on('requestfailed', ended);
  const idle = async () => {
    const until = Date.now() + timeout;
    while (inFlight > 0) {
      if (Date.now() > until) throw new Error(`calls to the server still in flight ${timeout} ms after the read of the folder as the write left it`);
      await new Promise((r) => setTimeout(r, 25));
      await settled(page);
    }
    page.off('request', started);
    page.off('requestfinished', ended);
    page.off('requestfailed', ended);
  };
  const drawn = () => page.waitForFunction(() => !document.querySelector('#screen[aria-busy]'), null, { timeout }).catch((/** @type {Error} */ err) => {
    throw new Error(`the screen was still loading ${timeout} ms after the read of the folder as the write left it: ${err.message.split('\n')[0]}`);
  });
  const answered = page.waitForResponse(async (res) => {
    if (res.request().method() !== 'POST' || !res.url().endsWith('/mcp')) return false;
    let sent;
    let answer;
    try {
      sent = JSON.parse(res.request().postData() || '{}');
      answer = (await res.json())?.result?.structuredContent;
    } catch {
      return false;
    }
    if (!answer || sent.method !== 'tools/call') return false;
    if (sent.params?.name === 'keep') {
      after = answer.refusal ? null : answer.digest ?? null;
      return false;
    }
    return after !== null && answer.digest === after;
  }, { timeout });
  const read = answered.then(
    () => settled(page).then(drawn).then(idle).then(() => settled(page)),
    (err) => { throw new Error(`the page read nothing of the folder after the write (digest after the write: ${after ?? 'no keep answered'}): ${err.message}`); }
  );
  // A step that fails before it awaits this wait closes the page, which ends the wait: the step's own failure is the
  // one said, and this rejection, awaited by no one, must not end the whole run.
  read.catch(() => {});
  return read;
}

// The files of a fixture folder as they stand, with their bytes and their permission bits, the side store of its
// agreed state among them, and under git the commit HEAD names. `restore()` writes each back, takes away a file or a
// directory the journey added (the deepest first, once its files are gone), gives each file its bits again, and puts
// HEAD and the index back where a keep committed (a write of Studio is a keep), so the journeys that
// follow find the folder the fixtures built.
/** @param {string} dir */
export function snapshotFolder(dir) {
  const head = existsSync(join(dir, '.git')) ? git(dir, 'rev-parse', 'HEAD').trim() : null;
  const at = entriesUnder(dir);
  const before = new Map(at.files.map((rel) => [rel, { bytes: readFileSync(join(dir, rel)), mode: statSync(join(dir, rel)).mode & 0o7777 }]));
  const dirsBefore = new Set(at.dirs);
  return {
    dir,
    /** @param {string} rel */
    read: (rel) => readFileSync(join(dir, rel), 'utf8'),
    /** @param {string} rel @param {string} text */
    write: (rel, text) => writeFileSync(join(dir, rel), text),
    restore() {
      const now = entriesUnder(dir);
      for (const rel of now.files) if (!before.has(rel)) unlinkSync(join(dir, rel));
      const added = now.dirs.filter((rel) => !dirsBefore.has(rel)).sort((a, b) => b.split(/[\\/]/).length - a.split(/[\\/]/).length);
      for (const rel of added) rmdirSync(join(dir, rel));
      for (const [rel, { bytes, mode }] of before) {
        const full = join(dir, rel);
        if (!existsSync(dirname(full))) mkdirSync(dirname(full), { recursive: true });
        if (!existsSync(full) || !readFileSync(full).equals(bytes)) writeFileSync(full, bytes);
        if ((statSync(full).mode & 0o7777) !== mode) chmodSync(full, mode);
      }
      if (head !== null && git(dir, 'rev-parse', 'HEAD').trim() !== head) {
        git(dir, 'update-ref', 'HEAD', head);
        git(dir, 'read-tree', head);
      }
    },
  };
}

// The clipboard is the person's: a journey that reads what a button copied is given it.
export const allowClipboard = (page) => page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
export const clipboardText = (page) => page.evaluate(() => navigator.clipboard.readText());

export async function toastSays(t, pattern) {
  // WCAG 2.2.1: write outcomes render in the persistent named region `banner-write-ack`.
  const isWriteAck = /Kept|Written|Returned|Unchanged|Not placed/i.test(pattern.source);
  const elName = isWriteAck ? 'banner-write-ack' : 'toast';
  await t.visible(elName);
  const text = (await t.el(elName).innerText()).trim();
  t.equal(pattern.test(text), true, `the ${elName} says ${pattern}: ${text}`);
}

// A call of an assistant to the server of the page, as any client of the tool server makes it: with the token of the
// page and without the header of Studio. Returns the envelope of the answer.
/** @param {import('playwright-core').Page} page @param {string} tool @param {Record<string, unknown>} args @returns {Promise<any>} */
export async function mcpCall(page, tool, args) {
  const url = new URL(page.url());
  const token = /[#&]token=([^&]+)/.exec(url.hash);
  if (!token) throw new Error(`the address of the page holds no token: ${url.hash}`);
  const res = await fetch(`${url.origin}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token[1]}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } }),
  });
  const body = await res.json();
  if (!body.result || !body.result.structuredContent) throw new Error(`the server answered ${tool} with no envelope: ${JSON.stringify(body).slice(0, 200)}`);
  return body.result.structuredContent;
}

// The person leaves the tab and comes back to it: the page is told that it is hidden, then visible, as a browser
// tells it when another tab or window is brought in front of it and then left.
/** @param {import('playwright-core').Page} page */
export function leaveAndReturn(page) {
  return page.evaluate(() => {
    for (const shown of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { value: shown, configurable: true });
      Object.defineProperty(document, 'hidden', { value: shown === 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });
}

/** @type {Map<string, Map<string, string>>} */
const TABLES = new Map();

// The message `key` of the table of the page in `lang`, its places filled and the form of a count of one taken as the
// page takes it: what the page says by that key.
/** @param {string} lang @param {string} key @param {Record<string, string | number>} [vars] */
export function said(lang, key, vars = {}) {
  if (!TABLES.has(lang)) {
    const rows = readFileSync(join(REPO_ROOT, 'ui', 'studio', `messages-studio.${lang}.tsv`), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
    TABLES.set(lang, new Map(rows.map((l) => [l.slice(0, l.indexOf('\t')), l.slice(l.indexOf('\t') + 1)])));
  }
  const table = /** @type {Map<string, string>} */ (TABLES.get(lang));
  const one = vars.n === 1 && table.has(`${key}_one`) ? `${key}_one` : key;
  const text = table.get(one);
  if (text === undefined) throw new Error(`ui/studio/messages-studio.${lang}.tsv has no message ${key}`);
  return text.replace(/\{(\w+)\}/g, (/** @type {string} */ m, /** @type {string} */ name) => (name in vars ? String(vars[name]) : m));
}
