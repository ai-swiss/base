// What holds after every step of every journey and on every screen of the sweep. A screen that breaks one fails its
// step, with a sentence that names the rule, the element and what it shows.
//
// Held on the page as a whole: no request outside the Studio server (none at all for a page opened from a file), no
// console error (a CSP violation is one), no uncaught page error, no native dialog.
//
// Held on each screen drawn (`checkScreen`). The laws are those of the program spec, named here by their number
// (program §5.10, Craft: restraint, the seven laws, the pills, light and dark):
// - the register: every `data-el` drawn is a line of ui/studio/test/elements.tsv;
// - one question, one element (law 5): an identifier is drawn at most once, unless its register line says `per ...`;
// - nothing scrolls sideways (`Size and reach`, in the same section);
// - every button of the foot of an open dialog lies inside the dialog, its label inside the button;
// - red and amber say one thing each (law 6): red (`--danger`, `--danger-strong`, `--danger-bg`) only inside
//   `To repair`, the health chip when it counts errors, a refusal, a network error and the removed lines of a diff,
//   and on no button, link, tab, chip, pill or counter there but the chip; amber (`--warn`, `--warn-bg`) only on an
//   age. A colour is the token when its red, green and blue are the token's, at any opacity; a colour mixed from a
//   token (color-mix, a gradient, a filter) is not recognised as the token;
// - a zero is stated once (law 7): no zero stands alone in what the page says, outside the text of the folder;
// - every file name is rendered from a result (law 3): each one the page says is a name the answers of the server
//   hold, whole (a path they hold, or the end of one after a slash), not a piece of a longer word;
// - no message key is missing: no text and no accessible name shows a key (`S.x.y`) or a `{name}` left unfilled;
// - no text is wrapped letter by letter: a text of six characters or more never holds fewer than three a line;
// - no control is cut: a button, a link or a field that shows in part is not cut by the edge of a box around it (a
//   box that scrolls sideways included); the row of tabs of the bar, which scrolls with a shade, is judged by J17;
// - a question that destroys fills its safe answer: with the ask dialog open, `ask-dialog-keep` is filled and
//   `ask-dialog-yes` is not;
// - at 390 px and less, the first screen holds the field of the task: the field of the panel of Try starts above the
//   bottom of the window when the page is at its top.
//
// The text of the folder (a document read, a table, a source, an answer of Try, a difference, a field) is the
// folder's and not the page's: the laws of file names and of zeros and the check of keys read what is outside it.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { REPO_ROOT } from '../../lib/harness.mjs';

export const REGISTER_FILE = join(REPO_ROOT, 'ui', 'studio', 'test', 'elements.tsv');

// The register of Studio: id, screen, condition, as ui/studio/test/elements.tsv holds them. A line that ends in a
// carriage return and an identifier on two lines are refused with their line numbers: a Map would keep the last
// line of an identifier and a condition with the return in it.
/** @param {string} text @param {string} [file] */
export function parseRegister(text, file = REGISTER_FILE) {
  /** @type {Map<string, { id: string, screen: string, condition: string, line: number }>} */
  const rows = new Map();
  const faults = [];
  text.split('\n').forEach((line, i) => {
    if (line.includes('\r')) faults.push(`line ${i + 1} ends in a carriage return (save the file with LF endings)`);
    if (!line || line.startsWith('#')) return;
    const [id, screen, condition] = line.replace(/\r$/, '').split('\t');
    const first = rows.get(id);
    if (first) faults.push(`data-el "${id}" is on line ${first.line} and again on line ${i + 1}`);
    else rows.set(id, { id, screen, condition, line: i + 1 });
  });
  if (faults.length > 0) throw new Error(`${file}: ${faults.join('; ')}. Correct the register, then run \`npm run test:e2e\` again.`);
  return rows;
}

export function readRegister(file = REGISTER_FILE) {
  return parseRegister(readFileSync(file, 'utf8'), file);
}

// The documents a page loads, counted at the request of each (a change of fragment sends none), and the document
// that sent each request: until a new document is in place, a request is the old one's. A body that could not be read
// because the page has left the document that asked for it (the browser drops the bodies of a document left) is
// explained: the page that would say a name from it is gone. Any other body that cannot be read is a breach, since a
// name the page says from it could not be held.
/** @param {import('playwright-core').Page} page */
function documentsOf(page) {
  let loads = 0;
  let leaving = false;
  const sentBy = new WeakMap();
  page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) leaving = false; });
  page.on('request', (req) => {
    if (req.isNavigationRequest() && req.frame() === page.mainFrame()) {
      loads++;
      leaving = true;
    }
    sentBy.set(req, leaving ? loads - 1 : loads);
  });
  return {
    /** @param {import('playwright-core').Request} req @returns {number} */
    of: (req) => sentBy.get(req) ?? loads,
    now: () => loads,
  };
}

/** The name of the tool a call to the tool server names, or the method of a call that names none. @param {string | null} body */
function toolOf(body) {
  try {
    const msg = JSON.parse(body || '');
    return msg?.params?.name || msg?.method || '';
  } catch {
    return '';
  }
}

/** A request as a fault names it: its method and address, and the tool it calls. @param {import('playwright-core').Request} req */
const requestSaid = (req) => [req.method(), req.url(), req.method() === 'POST' && req.url().endsWith('/mcp') ? toolOf(req.postData()) : ''].filter(Boolean).join(' ');

/** The requests of a page not answered yet, each as a fault names it: the page may act on the head of an answer and leave its body unread. @param {import('playwright-core').Page} page */
function openRequests(page) {
  /** @type {Map<import('playwright-core').Request, string>} */
  const open = new Map();
  page.on('request', (req) => {
    // A new document ends what the one before it was waiting for.
    if (req.isNavigationRequest() && req.frame() === page.mainFrame()) open.clear();
    if (req.url().startsWith('http')) open.set(req, requestSaid(req));
  });
  page.on('response', (res) => open.delete(res.request()));
  page.on('requestfailed', (req) => open.delete(req));
  return () => [...open.values()];
}

// Watches one page. `allowed(url)` says which requests belong to the page under test. `requests` names every request
// sent, in order, and `unanswered` those that wait for their answer. The bodies of the answers of the server are kept:
// the file names the page says are held against them.
export function watchPage(page, { allowed }) {
  const breaches = [];
  const requests = [];
  const unanswered = openRequests(page);
  const answers = [];
  const pending = new Set();
  const documents = documentsOf(page);
  page.on('request', (req) => {
    const url = req.url();
    requests.push(requestSaid(req));
    if (!allowed(url)) breaches.push(`request outside the server: ${req.method()} ${url}`);
  });
  /** @param {string} url @param {unknown} err @param {number} at */
  const lost = (url, err, at) => {
    if (documents.now() === at && !page.isClosed()) breaches.push(`the body of ${url} could not be read: ${String(err instanceof Error ? err.message : err).split('\n')[0]}`);
  };
  page.on('response', (res) => {
    const url = res.url();
    if (!url.startsWith('http://127.0.0.1:')) return;
    if (!/\/(mcp|studio-config|docs)(\/|$|\?)/.test(new URL(url).pathname + '/')) return;
    const at = documents.of(res.request());
    const read = res.text().then((body) => { answers.push(body); }, (err) => lost(url, err, at)).finally(() => pending.delete(read));
    pending.add(read);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') breaches.push(`console error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => breaches.push(`page error: ${err.message}`));
  page.on('dialog', (dialog) => {
    breaches.push(`native dialog (${dialog.type()}): ${dialog.message()}`);
    dialog.dismiss().catch(() => {});
  });
  return {
    requests,
    unanswered,
    // Every answer of the server read so far, once the bodies under way have been read.
    async corpus() {
      await Promise.all([...pending]);
      return answers.join('\n');
    },
    // A step that provokes a fault on purpose (a request it aborts) takes the breaches that say so out of the list
    // and returns how many there were, for the step to assert that the fault did happen.
    forgive(pattern) {
      const before = breaches.length;
      for (let i = breaches.length - 1; i >= 0; i--) if (pattern.test(breaches[i])) breaches.splice(i, 1);
      return before - breaches.length;
    },
    // Throws with every breach seen since the last call, naming the step.
    hold(step) {
      if (breaches.length === 0) return;
      const seen = breaches.splice(0);
      throw new Error(`after "${step}": ${seen.join('; ')}`);
    },
  };
}

// Adds to `union` the identifiers drawn now on `page`, without judging the screen: for an element a journey waited
// for or pressed, which may be gone when its step ends.
export async function noteDrawn(page, union) {
  const ids = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-el]')].map((n) => n.getAttribute('data-el')))]);
  for (const id of ids) union.add(id);
}

// The file names the format itself fixes: the page says them as words of the standard, not as names a result gave.
const FORMAT_FILES = new Set(['AGENTS.md', 'CLAUDE.md', 'INDEX.md', 'SKILL.md']);

// A file name as a person reads it: a path of words, the last of which may hold dots, and one extension of a file a
// folder holds. It stands between spaces, brackets, quotes or the punctuation of a sentence, and may be followed by
// the anchor of an address (`#`).
const FILE_EXTENSIONS = 'md|markdown|json|jsonl|mjs|cjs|js|ts|html|htm|css|tsv|csv|yaml|yml|toml|xml|txt|py|sh|svg|png|pdf';
export const FILE_NAME = new RegExp(`(?:^|[\\s(\\[\`'"«])((?:[\\w-]+\\/)*[\\w-]+(?:\\.[\\w-]+)*\\.(?:${FILE_EXTENSIONS}))(?=$|[\\s).,:;!?\\]\`'"»#])`, 'g');

// The same name inside the answers, which are JSON and may hold JSON again: the escapes of a string (a quote, a line,
// a slash) are read as the spaces they stand for, and a name is bounded by any character no name holds.
const NAME_IN_ANSWER = new RegExp(`(?<![\\w.-])((?:[\\w-]+\\/)*[\\w-]+(?:\\.[\\w-]+)*\\.(?:${FILE_EXTENSIONS}))(?![\\w-])`, 'g');

// The names the answers hold, whole: every path a name of a file makes in them, and the end of each after each of
// its slashes (an answer that holds reception/prices.md names prices.md too).
/** @param {string} corpus */
export function namesIn(corpus) {
  // A run of backslashes and the letter it escapes, at any depth of JSON (a run that escapes no letter goes too).
  const text = corpus.replace(/\\+(?:[nrt"/]|u[0-9a-fA-F]{4})?/g, ' ');
  const names = new Set();
  for (const m of text.matchAll(NAME_IN_ANSWER)) {
    const parts = m[1].split('/');
    for (let i = 0; i < parts.length; i++) names.add(parts.slice(i).join('/'));
  }
  return names;
}

// The buttons of the foot of an open dialog that do not fit in it: one that reaches past an edge of its dialog, or
// whose label runs past its own box. One sentence each, naming the button, its dialog and the two boxes; an empty
// list when no dialog is open or every button fits.
export function dialogFooterFaults(page) {
  return page.evaluate(() => {
    const out = [];
    for (const btn of document.querySelectorAll('[aria-modal="true"] .modal-footer button, [aria-modal="true"] .modal-footer .btn')) {
      if (btn.getClientRects().length === 0) continue;
      const dialog = btn.closest('[aria-modal="true"]');
      const b = btn.getBoundingClientRect();
      const d = dialog.getBoundingClientRect();
      const name = btn.getAttribute('data-el') || btn.textContent.trim().slice(0, 40);
      const where = dialog.getAttribute('data-el') || 'a dialog';
      if (b.left < d.left - 0.5 || b.right > d.right + 0.5) {
        out.push(`the button "${name}" of the foot of ${where} reaches past the dialog: button ${Math.round(b.left)} to ${Math.round(b.right)} px, dialog ${Math.round(d.left)} to ${Math.round(d.right)} px, window ${window.innerWidth} px`);
      } else if (btn.scrollWidth > btn.clientWidth + 1) {
        out.push(`the label of the button "${name}" of the foot of ${where} runs past the button: ${btn.scrollWidth} px of text in ${btn.clientWidth} px`);
      }
    }
    return out;
  });
}

// The controls a person sees that are filled with the ink of an action (as it is at rest or under the pointer), by
// their data-el or their words. With a dialog open the screen is the dialog: what lies under its backdrop takes no
// press. A control inside `group` (a selector) is named "in <group>" instead. This is the one definition of a filled
// control: the sweep (one at most), J17, J18 and `oneFilled` of the journeys read it.
export const filledControls = (page, group = null) => page.evaluate((group) => {
  const probe = document.createElement('span');
  document.body.appendChild(probe);
  const ink = ['--action', '--action-hover'].map((token) => {
    probe.style.backgroundColor = `var(${token})`;
    return getComputedStyle(probe).backgroundColor;
  });
  probe.remove();
  const scope = document.querySelector('[aria-modal="true"]') || document;
  return [...scope.querySelectorAll('button, a[href], select, summary, input[type="submit"], input[type="button"], [role="button"], [role="tab"]')]
    .filter((n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden' && n.getBoundingClientRect().bottom > 0)
    .filter((n) => ink.includes(getComputedStyle(n).backgroundColor))
    .map((n) => (group && n.closest(group) ? `in ${group}` : n.getAttribute('data-el') || n.textContent.trim().slice(0, 30)));
}, group);

// The rules of the look of a screen that the head of this file names after the key check: wrapping, cut controls, the
// safe answer and the field of the task. Run in the page; one sentence per breach. Exported for the journey that
// proves each rule on a page that breaks it once.
export function lookBreaches(page) {
  return page.evaluate(() => {
    const out = [];
    const visible = (n) => n instanceof Element && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden' && getComputedStyle(n).display !== 'none';
    const name = (n) => {
      const host = n.closest('[data-el]');
      return host ? `[data-el="${host.getAttribute('data-el')}"]` : n.tagName.toLowerCase();
    };
    // Wrapping: the lines of a text node are the distinct tops of the boxes of its range.
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const text = t.textContent.replace(/\s+/g, ' ').trim();
      if (text.length < 6 || !t.parentElement || !visible(t.parentElement) || t.parentElement.closest('pre, textarea, script, style')) continue;
      const range = document.createRange();
      range.selectNodeContents(t);
      const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
      if (tops.size > 1 && text.length / tops.size < 3) out.push(`text wrapped letter by letter: "${text.slice(0, 40)}" stands on ${tops.size} lines in ${name(t.parentElement)}, ${Math.round(t.parentElement.getBoundingClientRect().width)} px wide`);
    }
    // Cut controls: the nearest box that clips (overflow other than visible) holds the control whole, or not at all.
    for (const c of document.querySelectorAll('button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"]')) {
      if (!visible(c) || c.closest('.chrome-nav')) continue;
      const r = c.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      for (let box = c.parentElement; box && box !== document.body; box = box.parentElement) {
        if (getComputedStyle(box).overflowX === 'visible') continue;
        const b = box.getBoundingClientRect();
        const inside = r.left >= b.left - 1 && r.right <= b.right + 1;
        const outside = r.right <= b.left + 1 || r.left >= b.right - 1;
        if (!inside && !outside) out.push(`a control is cut by the edge of its box: ${name(c)} "${(c.textContent || c.getAttribute('aria-label') || '').trim().slice(0, 30)}" spans ${Math.round(r.left)} to ${Math.round(r.right)} px, its box ${Math.round(b.left)} to ${Math.round(b.right)} px`);
        break;
      }
    }
    // The safe answer of a destructive question.
    const yes = document.querySelector('[data-el="ask-dialog-yes"]');
    if (yes && visible(yes)) {
      const probe = document.createElement('span');
      document.body.appendChild(probe);
      probe.style.backgroundColor = 'var(--action)';
      const ink = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const keep = document.querySelector('[data-el="ask-dialog-keep"]');
      if (getComputedStyle(yes).backgroundColor === ink) out.push('the ask dialog fills its destructive answer [data-el="ask-dialog-yes"]: the filled control of a question that destroys is the safe answer');
      else if (!keep || getComputedStyle(keep).backgroundColor !== ink) out.push('the ask dialog does not fill its safe answer [data-el="ask-dialog-keep"]');
    }
    // The field of the task in the first screen of a phone.
    if (window.innerWidth <= 390 && window.scrollY === 0) {
      const field = document.querySelector('[data-el="try-panel"] input:not([type="checkbox"]):not([type="hidden"]), [data-el="try-panel"] textarea');
      if (field && visible(field) && field.getBoundingClientRect().top >= window.innerHeight) out.push(`the field of the task is below the first screen at ${window.innerWidth} px: it starts at ${Math.round(field.getBoundingClientRect().top)} px in a window ${window.innerHeight} px high (${name(field)})`);
    }
    return out;
  });
}

// What the page draws now, judged by the rules of the head of this file. Adds the identifiers drawn to `union`.
// `corpus` is every answer the page was given, against which its file names are held. Returns the breaches, one
// sentence each; an empty list is a screen that holds.
export async function checkScreen(page, register, union, corpus = '') {
  // A page that was never opened draws nothing (a journey that works in a page of its own leaves its first one so).
  if (page.url() === 'about:blank') return [];
  const facts = await page.evaluate(() => {
    // The text of the folder, and what a person types: the page's own words are outside these.
    const FOLDER_TEXT = [
      'code', 'pre', 'kbd', 'samp', 'textarea', 'input', 'select', 'iframe', '[contenteditable]',
      '[data-el="thing-text-panel"]', '[data-el="thing-table-grid"]', '[data-el="thing-info-frame"]',
      '[data-el="docs-screen"] article', '.doc-article', '.markdown', '[data-el="diff-root"]',
      '[data-el="try-panel"] .answer', '[data-el="try-panel"] table', '[data-el="runs-trace-viewer"]',
      '[data-el="view-table-root"] tbody', '[data-el="folder-results-list"]', '[data-el="thing-header"] h1',
      '[data-el="palette-listbox"]', '[data-el="runs-list"] tbody', '[data-el="runs-detail"] table',
      '[data-el="thing-delivery-panel"] table', '[data-el="thing-facts-panel"] table',
    ].join(', ');
    // The value of a member of a result (a cell, a term of a list of details) is a fact the program gave, not a
    // message: the law of zeros speaks of what a message says.
    const VALUE = 'td, dd';
    const visible = (n) => {
      if (!(n instanceof Element)) return false;
      if (n.getClientRects().length === 0) return false;
      const s = getComputedStyle(n);
      return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) !== 0;
    };
    const describe = (n) => {
      const el = n.closest('[data-el]');
      const tag = n.tagName.toLowerCase() + (n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\s+/).join('.') : '');
      return el ? `${tag} in [data-el="${el.getAttribute('data-el')}"]` : tag;
    };

    // The register, and an identifier drawn at most once.
    const counts = {};
    for (const node of document.querySelectorAll('[data-el]')) {
      const id = node.getAttribute('data-el');
      counts[id] = (counts[id] || 0) + 1;
    }

    // Colours, normalised by the canvas, which writes every colour of CSS as #rrggbb (or rgba() when it is not opaque).
    const ctx = document.createElement('canvas').getContext('2d');
    const norm = (c) => { ctx.fillStyle = '#000001'; ctx.fillStyle = c; return ctx.fillStyle; };
    const root = getComputedStyle(document.documentElement);
    const token = (name) => {
      const v = root.getPropertyValue(name).trim();
      return v ? norm(v) : null;
    };
    const RED = new Map([['--danger', token('--danger')], ['--danger-strong', token('--danger-strong')], ['--danger-bg', token('--danger-bg')]]);
    const AMBER = new Map([['--warn', token('--warn')], ['--warn-bg', token('--warn-bg')]]);
    const missingTokens = [...RED, ...AMBER].filter(([, v]) => !v).map(([k]) => k);
    // Red, green and blue of a normalised colour, its opacity left out: a token drawn half clear is still the token.
    const rgbOf = (c) => {
      if (c.startsWith('#')) return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).join(',');
      const m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(c);
      return m && Number(m[4] ?? 1) > 0 ? m.slice(1, 4).join(',') : null;
    };
    const which = (map, c) => {
      const rgb = rgbOf(c);
      if (rgb === null) return null;
      for (const [k, v] of map) if (v && rgbOf(v) === rgb) return k;
      return null;
    };
    const paints = (n, s) => {
      const out = [['color', s.color], ['background', s.backgroundColor]];
      for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
        if (s[`border${side}Style`] !== 'none' && parseFloat(s[`border${side}Width`]) > 0) out.push([`border-${side.toLowerCase()}`, s[`border${side}Color`]]);
      }
      if (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) out.push(['outline', s.outlineColor]);
      if (n instanceof SVGElement) out.push(['fill', s.fill], ['stroke', s.stroke]);
      // A colour that paints nothing is no colour drawn: text colour on an element with no text of its own, say, is
      // only inherited by its children, which are judged themselves.
      const ownText = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
      return out.filter(([what]) => what !== 'color' || ownText || n instanceof SVGElement);
    };
    const RED_PLACES = '[data-el="folder-to-repair"], .refusal-box, [data-el="refusal-box"], [data-el="banner-network-error"], .health-chip-error, .diff-line-del';
    const CONTROL = 'button, a, [role="tab"], [role="button"], .chip, .pill, .filter-chip, .count, .badge, [data-el$="-count"]';
    const RED_CONTROLS_ALLOWED = '.health-chip-error';
    const colours = [];
    for (const n of document.querySelectorAll('body *')) {
      if (!visible(n)) continue;
      const s = getComputedStyle(n);
      for (const [what, raw] of paints(n, s)) {
        if (!raw || raw === 'none') continue;
        const c = norm(raw);
        const red = which(RED, c);
        if (red) {
          const place = n.closest(RED_PLACES);
          if (!place) colours.push(`law 6: ${red} as ${what} of ${describe(n)}, outside To repair, a refusal, a network error, the chip that counts errors and the removed lines of a diff`);
          else if (n.closest(CONTROL) && !n.closest(RED_CONTROLS_ALLOWED)) colours.push(`law 6: ${red} as ${what} of a control, ${describe(n)}`);
        }
        const amber = which(AMBER, c);
        if (amber && !n.closest('.text-warn')) colours.push(`law 6: ${amber} as ${what} of ${describe(n)}, which is not an age`);
      }
    }

    // Text the page says: visible text nodes outside the text of the folder, and the accessible names it gives.
    const said = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const text = t.textContent.trim();
      if (!text) continue;
      const host = t.parentElement;
      if (!host || !visible(host) || host.closest(FOLDER_TEXT)) continue;
      said.push({ text, where: describe(host), value: Boolean(host.closest(VALUE)) });
    }
    for (const n of document.querySelectorAll('[aria-label], [title], [placeholder], [aria-description]')) {
      if (n.closest(FOLDER_TEXT) && !n.matches('input, textarea, select')) continue;
      for (const a of ['aria-label', 'title', 'placeholder', 'aria-description']) {
        const v = n.getAttribute(a);
        if (v && v.trim()) said.push({ text: v.trim(), where: `${a} of ${describe(n)}` });
      }
    }

    const docEl = document.documentElement;
    return { counts, scrollWidth: docEl.scrollWidth, clientWidth: docEl.clientWidth, colours, said, missingTokens };
  });

  const breaches = [];
  const named = namesIn(corpus);
  if (facts.missingTokens.length > 0) breaches.push(`the page defines no ${facts.missingTokens.join(', ')}: law 6 cannot be judged (ui/tokens)`);
  for (const [id, n] of Object.entries(facts.counts)) {
    union.add(id);
    const row = register.get(id);
    if (!row) breaches.push(`data-el "${id}" is not in ui/studio/test/elements.tsv`);
    else if (n > 1 && !/^per\b/.test(row.condition)) breaches.push(`law 5: data-el "${id}" drawn ${n} times on one screen (register: ${row.condition})`);
  }
  if (facts.scrollWidth > facts.clientWidth) breaches.push(`the page scrolls sideways: ${facts.scrollWidth} px of content in ${facts.clientWidth} px`);
  breaches.push(...(await dialogFooterFaults(page)));
  breaches.push(...(await lookBreaches(page)));
  breaches.push(...new Set(facts.colours));

  for (const { text, where, value } of facts.said) {
    const key = /\bS\.[a-z0-9_]+\.[A-Za-z0-9_.]*[A-Za-z0-9_]\b/.exec(text);
    if (key) breaches.push(`a message key shows as text, ${key[0]} (${where}): the table of messages lacks it`);
    const hole = /\{[A-Za-z0-9_]+\}/.exec(text);
    if (hole) breaches.push(`a message shows ${hole[0]} unfilled (${where}): "${text.slice(0, 80)}"`);
    if (!value && /(^|[\s(])0(?=$|[\s).,:;])/.test(text)) breaches.push(`law 7: a zero stands alone in "${text.slice(0, 80)}" (${where})`);
    for (const m of text.matchAll(FILE_NAME)) {
      const name = m[1];
      if (FORMAT_FILES.has(name)) continue;
      if (!named.has(name)) breaches.push(`law 3: the file name ${name} is in no answer of the server (${where})`);
    }
  }
  return [...new Set(breaches)];
}
