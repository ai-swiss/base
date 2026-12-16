#!/usr/bin/env node
// The browser suite of BASE Studio: `npm run test:e2e [-- --capture <dir>] [-- --only <id>,<id>]`.
//
// `--only` plays the journeys and states named and no other, for work on one of them: such a run judges no register
// and says on its last line that it is no gate.
//
// It prints the versions it drives, checks that dist serves the page ui/studio builds, builds the fixtures, plays the
// journeys, then sweeps the states of states.mjs, each at every combination of its matrix (widths, themes, languages)
// and in its mode (a control that holds the keyboard focus, the text at 200 %). After every step of a journey and on
// every screen of the sweep the invariants of lib/invariants.mjs hold, or the step or the screen fails. axe (WCAG 2.0,
// 2.1 and 2.2, A and AA) runs on every screen of the sweep, and one violation fails the screen; there is no list of
// exceptions, and no argument or variable turns a gate into a report. Each screen of Studio in the sweep also holds
// the two laws of the look of J17: one filled control at most, and a top bar that cuts nothing. The journeys of
// SURFACES play the pages that are not Studio (the documentation portal, the two offline sheets, the panel of the
// co-thinker), with the same rule for axe, and the states of those surfaces are swept as Studio's are.
//
// `--capture <dir>` keeps one capture of each screen of the sweep, named by lib/captures.mjs, and writes index.json
// beside them (the manifest, test/e2e/captures.schema.json): each capture with its state, the check of the index that
// plays it and its axes. The manifest holds exactly the states played times their matrices, or the run fails with
// the id of each state a capture of which is missing.
//
// At the end the identifiers drawn by all the steps and screens are held against ui/studio/test/elements.tsv: one
// that no step drew fails the run, named with the condition under which the register says it is drawn.
//
// Before any browser starts, the list of journeys is held against the modules of journeys/ (lib/runner.mjs): a
// journey a module exports and the list leaves out, or an id two of them share, fails the run.
//
// A capture of a page that failed (failure-<name>.png, outside the manifest) is written under --capture when it is
// given, else in a directory the run makes for them; its path is printed with the failure.
//
// Exit 0: every journey and screen passed and the register was drawn whole. Exit 1: one failed. Exit 2: a piece is
// missing (module, browser, a sandbox that refuses the browser, a wrong argument), said in one sentence with the
// command to run.

import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { REPO_ROOT, trackedLeft, useHermeticGit } from '../lib/harness.mjs';
import { MissingPiece, launchChromium, resolveModules, runAxe } from './lib/browser.mjs';
import { MANIFEST_FILE, TEXT_200, captureManifest, captureName, surfaceOf } from './lib/captures.mjs';
import { checkScreen, filledControls, noteDrawn, readRegister, watchPage } from './lib/invariants.mjs';
import { closeAll, journeyListFaults, keepBarFaults, settlesWithin } from './lib/runner.mjs';
import { stalePage, startStudio } from './lib/server.mjs';
import { buildFixtures, releaseFixtures, serverEnv, verifyRuns } from './fixtures.mjs';
import { LANGS, STATES, THEMES, WIDTHS, combinations, combinationsSaid } from './states.mjs';
import { JOURNEYS, SURFACES } from './journeys/index.mjs';
import { barFaults, barSentence } from './journeys/j17-one-filled-whole-bar.mjs';
import { quiet } from './journeys/flow.mjs';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const FIXED_TIME = '2027-05-20T09:00:00+02:00';
// The locale of the browser for each language a screen is drawn in; English for any other.
/** @type {Record<string, string>} */
const LOCALES = { fr: 'fr-CH', de: 'de-CH', it: 'it-CH' };
// The time a journey has, unless it sets `timeoutMs`: a surface journey sweeps widths, themes and languages itself.
const JOURNEY_MS = 45000;
const STEP_MS = 20000;
const SURFACE_MS = 120000;
const SCREEN_MS = 45000;
const READY_MS = 30000;
// How many states the sweep draws at once, each on a server or a page of its own: enough to keep the machine busy,
// few enough that a screen under load still ends well within READY_MS and SCREEN_MS. The heaviest screen, Folder of F4
// (`rich`, `palette`: about ten calls, five of them `find` through the finder of the configuration), takes about 5 s
// alone; at 12 at once on load 7 it missed 15 s in 5 to 8 of 16 screens, and at 10 at once on load 10 to 15 four to
// five of 706 screens missed 15 s (sweep 259 to 261 s, 2361 to 2375 s summed server drawing). At 6 at once with
// READY_MS 30 s and SCREEN_MS 45 s on load 10 to 17, all 706 of 706 screens pass (sweep 242 to 260 s, 1301 to 1419 s
// summed server drawing, total run 560 s).
const SWEEP_AT_ONCE = 6;
// How many presses of Tab a focus state may take to reach its control from the top of the page.
const FOCUS_TABS = 120;
// A journey that ran out of time is not stopped by the race that measured it: its page and its server are closed,
// which ends what it waits for, and it is then awaited this long, so that its own `finally` (which puts its folder
// back) has run before the next journey opens the same folder.
const SETTLE_MS = 15000;
// The ceiling of the whole run. It is there to end a run that hangs outside every journey and screen (the fixtures,
// a server that does not stop, the browser that does not close): a hang inside one of them is caught where it
// happens by the three limits above. It measures no speed, so it stands far above a run that passes: a run takes
// about 180 s on an idle machine; beside other full suites, under a load average of 20 to 28, the journeys alone
// took 576 to 649 s with every one passing, and the sweep takes about 260 s more; 1800 s is twice that. How long a
// run took, and where, is printed under its summary.
const RUN_MS = 1800000;
const t0 = Date.now();

function usage(sentence) {
  console.error(`E2E: ${sentence} Usage: npm run test:e2e [-- --capture <dir>] [-- --only <id>,<id>]`);
  process.exit(2);
}

// The variables the suite reads, both of them to find its pieces (lib/browser.mjs). No argument and no variable turns
// a gate into a report: any other variable of the prefix is refused, so that a variable meant as a switch fails
// loudly instead of being ignored.
const KNOWN_ENV = ['BASE_E2E_NODE_MODULES', 'BASE_E2E_CHROMIUM'];

function parseArgs(argv) {
  const unknownEnv = Object.keys(process.env).filter((k) => k.startsWith('BASE_E2E_') && !KNOWN_ENV.includes(k));
  if (unknownEnv.length > 0) usage(`${unknownEnv.join(', ')} is set, which the suite does not read: it reads ${KNOWN_ENV.join(' and ')}, and every check is a gate. Unset it.`);
  const opts = { capture: null, only: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--capture') {
      const dir = argv[i + 1];
      if (!dir || dir.startsWith('--')) usage('--capture needs a directory.');
      opts.capture = resolve(dir);
      i++;
    } else if (argv[i] === '--only') {
      const ids = argv[i + 1];
      if (!ids || ids.startsWith('--')) usage('--only needs the ids of journeys or states, separated by commas.');
      opts.only = new Set(ids.split(','));
      const known = new Set([...JOURNEYS, ...SURFACES, ...STATES].map((x) => x.id));
      const unknown = [...opts.only].filter((id) => !known.has(id));
      if (unknown.length > 0) usage(`--only names ${unknown.join(', ')}, which no journey or state of test/e2e has (they are ${[...known].join(', ')}).`);
      i++;
    } else {
      usage(`unknown argument ${argv[i]}.`);
    }
  }
  return opts;
}

function missingPiece(err) {
  if (!(err instanceof MissingPiece)) throw err;
  console.error(`E2E: ${err.message}`);
  process.exit(2);
}

const within = (ms, what, promise) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, fail) => { timer = setTimeout(() => fail(new Error(`${what} did not end within ${ms / 1000} s`)), ms); }),
  ]).finally(() => clearTimeout(timer));
};

async function newStudioPage(browser, { width, theme, lang, mode }) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: theme,
    locale: LOCALES[lang] ?? 'en-US',
    timezoneId: 'Europe/Zurich',
    reducedMotion: 'reduce',
  });
  await context.clock.setFixedTime(new Date(FIXED_TIME));
  const page = await context.newPage();
  if (mode === 'zoom200') await scaleText(page);
  return { context, page };
}

// The text of the browser at 200 %: its default sizes doubled, as a person sets them, before the page loads.
async function scaleText(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: TEXT_200 });
}

// What the mode of a state holds on its screen, once drawn, as sentences. `zoom200`: the page follows the text size of
// the browser (its root text is the size asked). `focus`: the control is reached from the top of the page by Tab alone
// (pressing on the way the control that shows it, when there is one), holds the focus as keyboard focus, and draws a
// ring: an outline or a shadow.
async function modeFaults(page, state) {
  if (state.mode === 'zoom200') {
    const size = await page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
    return size === `${TEXT_200.standard}px` ? [] : [`the page keeps its root text at ${size} where the browser asks for ${TEXT_200.standard}px (text at 200 %)`];
  }
  if (state.mode !== 'focus') return [];
  const { kind, selector, open = null } = state.focus;
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.scrollTo(0, 0);
  });
  for (let i = 0; i < FOCUS_TABS; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(([sel, op]) => {
      const a = document.activeElement;
      if (!a) return '';
      if (a.matches(sel)) return 'target';
      return op && a.matches(op) && a.getAttribute('aria-expanded') !== 'true' ? 'open' : '';
    }, [selector, open]);
    if (at === 'target') {
      // The control stands in the middle of the window, where the capture shows it and no sticky bar covers what is
      // around it.
      await page.evaluate(() => document.activeElement.scrollIntoView({ block: 'center' }));
      const ring = await page.evaluate(() => {
        const a = /** @type {HTMLElement} */ (document.activeElement);
        const cs = getComputedStyle(a);
        const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1;
        return { visible: a.matches(':focus-visible'), drawn: outline || cs.boxShadow !== 'none', what: `${a.tagName.toLowerCase()} "${(a.textContent || '').trim().slice(0, 40)}"`, style: `outline ${cs.outlineStyle} ${cs.outlineWidth}, shadow ${cs.boxShadow}` };
      });
      if (!ring.visible) return [`the ${kind} ${ring.what} holds the focus, which the page does not take as keyboard focus (:focus-visible)`];
      return ring.drawn ? [] : [`the ${kind} ${ring.what} holds the keyboard focus and draws no ring (${ring.style})`];
    }
    if (at === 'open') await page.keyboard.press('Enter');
  }
  return [`no ${kind} (${selector}) took the focus in ${FOCUS_TABS} presses of Tab from the top of the page`];
}

let register;
try {
  register = readRegister();
} catch (err) {
  console.error(`E2E: FAIL  ${err.message}`);
  process.exit(1);
}
const union = new Set();
const axeRuns = { screens: 0, passes: 0 };
// The captures drawn in the sweep, by file name: held against the states declared, at the end of a run that captures.
const drawn = new Set();
// The screens of the sweep declared as known failures that still fail, counted apart.
let knownScreens = 0;
let passed = 0;
let failed = 0;
// How long each journey took, for the line under the summary: [id, ms].
const took = [];
// How long the server of each state of the sweep took to start, to draw its screens and to stop: [id, start, screens,
// stop] in ms, for the line under the summary.
/** @type {Array<[string, number, number, number]>} */
const serverTimes = [];

// Throws when the screen breaks an invariant, naming the step and every breach.
function holdScreen(where, breaches) {
  if (breaches.length > 0) throw new Error(`after "${where}": ${breaches.join('; ')}`);
}

const axeSentence = (violations) => violations.map((v) => `axe ${v.id} (${v.impact}): ${v.help}, at ${v.nodes.slice(0, 3).join(', ')}`).join('; ');

// The directory of the captures of failures: --capture, else one the run makes at its first failure and keeps.
let failureDir = null;
async function failureCapture(page, name) {
  try {
    failureDir ??= opts.capture || mkdtempSync(join(tmpdir(), 'base-e2e-failures-'));
  } catch (err) {
    return `(no capture: no directory for it, ${err.message})`;
  }
  const file = join(failureDir, `failure-${name}.png`);
  try {
    await page.screenshot({ path: file, fullPage: true, timeout: 5000 });
    return file;
  } catch {
    return '(no capture: the page could not be drawn)';
  }
}

// One journey on a server of its own, in one browser context.
async function playJourney(browser, fixtures, work, j) {
  // `flags` is a list, or a function of the fixtures for a flag that names one of them (`--runs`, `--folders`).
  const globals = j.globals ? j.globals(fixtures) : [];
  const studio = await startStudio(fixtures[j.fixture], { flags: typeof j.flags === 'function' ? j.flags(fixtures) : j.flags, globals, env: serverEnv(fixtures, globals) });
  const { context, page } = await newStudioPage(browser, { width: 1280, theme: 'light', lang: 'en' });
  const watch = watchPage(page, { allowed: (url) => url.startsWith(studio.origin + '/') || url.startsWith('data:') || url === 'about:blank' });
  const el = (id) => page.locator(`[data-el="${id}"]`).first();
  let current = 'start';
  const devices = [];
  const t = {
    page,
    // The fixtures, the folder of this journey, and a directory of its own under the work directory of the run,
    // which the run removes at its end.
    fixtures,
    folder: fixtures[j.fixture],
    work: mkdtempSync(join(work, `${j.id}-`)),
    open: (fragment) => page.goto(studio.url(fragment)),
    // An element waited for or pressed counts as drawn, even when it is gone by the end of its step.
    async visible(id) {
      await el(id).waitFor({ state: 'visible', timeout: STEP_MS });
      await noteDrawn(page, union);
    },
    gone: (id) => el(id).waitFor({ state: 'detached', timeout: STEP_MS }),
    async click(id) {
      await el(id).waitFor({ state: 'visible', timeout: STEP_MS });
      await noteDrawn(page, union);
      await el(id).click({ timeout: STEP_MS });
    },
    el,
    requests: watch.requests,
    quiet: () => quiet(page, watch),
    forgive: (pattern) => watch.forgive(pattern),
    equal(actual, expected, what) {
      if (actual !== expected) throw new Error(`${what}: ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
    },
    // axe on a page as it stands: one violation fails the step. No exception applies here.
    async axe(where, target = page) {
      const { violations: left } = await runAxe(target, MODULES.axeSource, AXE_TAGS);
      if (left.length > 0) throw new Error(`axe on ${where}: ${left.map((v) => `${v.id} (${v.impact}) at ${v.nodes.slice(0, 3).join(', ')}`).join('; ')}`);
    },
    // A second page on the same server, for a device the journey's own page is not (a coarse pointer).
    async openDevice(fragment, options) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light', locale: 'en-US', timezoneId: 'Europe/Zurich', reducedMotion: 'reduce', ...options });
      devices.push(context);
      await context.clock.setFixedTime(new Date(FIXED_TIME));
      const other = await context.newPage();
      await other.goto(studio.url(fragment));
      return other;
    },
    async step(label, fn) {
      current = label;
      await fn();
      watch.hold(label);
      holdScreen(label, await checkScreen(page, register, union, await watch.corpus()));
    },
    // Judges a page the journey opened itself (a file, another context) by the same invariants. `corpus` is what the
    // page was given to say: the answers of its server, or the answers an export recorded.
    async judge(other, label, corpus) {
      holdScreen(label, await checkScreen(other, register, union, corpus));
    },
  };
  const start = Date.now();
  const running = Promise.resolve().then(() => j.run(t));
  let fault = null;
  try {
    await within(j.timeoutMs || JOURNEY_MS, `journey ${j.id}`, running);
  } catch (err) {
    fault = `at step "${current}": ${err.message.split('\n')[0]}\n      last capture: ${await failureCapture(page, j.id)}`;
  }
  const ms = Date.now() - start;
  took.push([j.id, ms]);
  const ends = await closeAll([...devices.map((d, i) => [`the page of device ${i + 1}`, () => d.close()]), ['the page', () => context.close()], ['the server', () => studio.stop()]]);
  if (t.folder) rmSync(join(t.folder, '.proposed'), { recursive: true, force: true });
  if (fault && !(await settlesWithin(running, SETTLE_MS))) ends.push(`the journey still ran ${SETTLE_MS / 1000} s after its page and its server were closed, so ${t.folder} may not be as the fixtures built it for the journeys after it`);
  journeyEnd(j, ms, fault, ends, watch.requests);
}

// Counts and prints the end of a journey: a fault of its steps, or a close that failed, fails it.
function journeyEnd(j, ms, fault, ends, requests) {
  const head = `[${String(ms).padStart(6)} ms] ${j.title}`;
  if (!fault && ends.length === 0) {
    passed++;
    console.log(`PASS  ${head}`);
    return;
  }
  failed++;
  const lines = [fault, ends.length > 0 ? `at its end: ${ends.join('; ')}` : null, `requests: ${requests.slice(-12).join('\n                ') || 'none'}`];
  console.error(`FAIL  ${head}\n      ${lines.filter(Boolean).join('\n      ')}`);
}

// axe on a page of a surface that is not Studio. A frame of these pages is one that may run nothing (the mockup of a
// decision card), so axe stays out of frames: entering one would be a script the page is right to refuse.
async function surfaceAxe(page) {
  if (!(await page.evaluate(() => typeof window.axe !== 'undefined'))) await page.evaluate(MODULES.axeSource);
  return page.evaluate(async (tags) => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'], iframes: false });
    return { passes: r.passes.length, violations: r.violations.map((v) => `${v.id} (${v.impact}) at ${v.nodes[0].target.join(' ')}`) };
  }, AXE_TAGS);
}

// The toolbox `s` of the pages that are not Studio, for a journey of SURFACES or a state of the sweep, working in the
// directory `dir`. It opens its own pages (a file, or a page of a server it starts); every page is watched, and a step
// ends only when no page made a request outside what it allows, logged an error or opened a native dialog. `close()`
// closes what it opened, the last first, and returns a sentence for each close that failed.
function surfaceToolbox(browser, fixtures, dir) {
  const closers = [];
  const watches = [];
  const box = { current: 'start', last: null };
  const s = {
    repo: REPO_ROOT,
    fixtures,
    work: dir,
    // `allowed` says which addresses the page may ask for; a page opened from a file may ask for itself only. `mode`
    // is that of a state of the sweep: `zoom200` opens the page with the text of the browser at 200 %.
    async openPage(url, { width = 1280, theme = 'light', lang = 'en', allowed = null, clock = 'fixed', mode = null } = {}) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        deviceScaleFactor: 1,
        colorScheme: theme,
        locale: LOCALES[lang] ?? 'en-US',
        timezoneId: 'Europe/Zurich',
        reducedMotion: 'reduce',
        hasTouch: width < 640,
      });
      closers.push(['a page', () => context.close()]);
      // 'fixed': the date is fixed and timers run. 'installed': the journey moves the time itself. 'real': the page
      // keeps its own clock, for a page with a frame that may run nothing, where the clock of the test is a script
      // the frame refuses out loud.
      if (clock === 'installed') await context.clock.install({ time: new Date(FIXED_TIME) });
      else if (clock === 'fixed') await context.clock.setFixedTime(new Date(FIXED_TIME));
      else if (clock !== 'real') throw new Error(`openPage: clock is 'fixed', 'installed' or 'real', not ${clock}`);
      const page = await context.newPage();
      if (mode === 'zoom200') await scaleText(page);
      const own = (u) => u === url || u.startsWith('data:') || u.startsWith('blob:') || u === 'about:blank' || u === 'about:srcdoc';
      watches.push(watchPage(page, { allowed: allowed || own }));
      await page.goto(url);
      box.last = page;
      return page;
    },
    async startStudio(folder, options) {
      const studio = await startStudio(folder, { ...options, env: { ...serverEnv(fixtures, options?.globals), ...options?.env } });
      closers.push(['a server', () => studio.stop()]);
      return studio;
    },
    async axe(page, where) {
      const { violations } = await surfaceAxe(page);
      if (violations.length > 0) throw new Error(`axe on ${where}: ${violations.join('; ')}`);
    },
    equal(actual, expected, what) {
      if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what}: ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
    },
    ok(value, what) {
      if (!value) throw new Error(what);
    },
    async step(label, fn) {
      box.current = label;
      await fn();
      for (const w of watches) w.hold(label);
    },
  };
  return { s, watches, box, close: () => closeAll(closers.splice(0).reverse()) };
}

// One journey of a surface that is not Studio, with the toolbox `s`.
async function playSurface(browser, fixtures, work, j) {
  const { s, watches, box, close } = surfaceToolbox(browser, fixtures, mkdtempSync(join(work, `${j.id}-`)));
  const start = Date.now();
  let fault = null;
  try {
    await within(j.timeoutMs || SURFACE_MS, `journey ${j.id}`, j.run(s));
  } catch (err) {
    fault = `at step "${box.current}": ${err.message.split('\n')[0]}\n      last capture: ${box.last ? await failureCapture(box.last, j.id) : '(no page was opened)'}`;
  }
  const ms = Date.now() - start;
  took.push([j.id, ms]);
  const ends = await close();
  journeyEnd(j, ms, fault, ends, watches.flatMap((w) => w.requests));
}

// One state at every combination, on one server. Each screen holds the invariants and passes axe, or is a fault.
// The look of a screen of the sweep, at its width: one control at most filled with the ink of an action, and a top
// bar that cuts nothing (the two laws of J17). J17 reads the parts of the bar as one row; under 640 px the tabs stand
// in a row of their own under the others, so two parts stand over one another only where their boxes meet in both
// directions. That row of tabs scrolls sideways: what it holds past its edges is no fault, provided it shows a shade
// where it scrolls and the tab of the screen shown is scrolled into it, whole.
async function lookFaults(page, width) {
  await page.evaluate(() => document.fonts.ready);
  const out = [];
  const filled = await filledControls(page);
  if (filled.length > 1) out.push(`${filled.length} controls filled with the ink of an action, where one at most is: ${filled.join(', ')}`);
  const meeting = await page.evaluate(() => {
    const bar = document.querySelector('[data-el="chrome-header"] .chrome-bar');
    const name = (n) => n.getAttribute('data-el') || (typeof n.className === 'string' && n.className) || n.tagName.toLowerCase();
    const parts = bar ? [...bar.children].filter((n) => n.getClientRects().length > 0).map((n) => [name(n), n.getBoundingClientRect()]) : [];
    const out = [];
    for (const [a, ra] of parts) {
      for (const [b, rb] of parts) {
        if (a !== b && ra.left < rb.right - 0.5 && rb.left < ra.right - 0.5 && ra.top < rb.bottom - 0.5 && rb.top < ra.bottom - 0.5) out.push([a, b]);
      }
    }
    return out;
  });
  const faults = await barFaults(page);
  let inLine = null;
  if (width < 640) {
    const line = await page.evaluate(() => {
      const nav = document.querySelector('[data-el="chrome-header"] .chrome-nav');
      if (!nav) return null;
      const name = (n) => n.getAttribute('data-el') || (typeof n.className === 'string' && n.className) || n.tagName.toLowerCase();
      const box = nav.getBoundingClientRect();
      const current = nav.querySelector('[aria-current="page"]');
      const r = current && current.getBoundingClientRect();
      return {
        names: [nav, ...nav.querySelectorAll('*')].map(name),
        scrolls: nav.scrollWidth > nav.clientWidth + 1,
        shaded: /gradient/.test(getComputedStyle(nav).backgroundImage),
        current: current ? name(current) : null,
        whole: !current || (r.left >= box.left - 0.5 && r.right <= box.right + 0.5),
      };
    });
    if (line) {
      inLine = new Set(line.names);
      if (line.scrolls && !line.shaded) out.push('the line of tabs scrolls sideways and shows no shade at its edge');
      if (!line.whole) out.push(`the tab of the screen shown, ${line.current}, is not scrolled whole into the line of tabs`);
    }
  }
  out.push(...keepBarFaults(faults, { meeting, inLine }).map((f) => `the top bar: ${barSentence(f)}`));
  return out;
}

// The breaches a state provokes on purpose (a request it aborts) taken out, each of which must have happened: a state
// that says it shows a fault and shows none is not drawn.
function forgiveOf(state, watch, name) {
  for (const pattern of state.forgive || []) {
    if (watch.forgive(pattern) === 0) throw new Error(`on ${name}: the state provokes a fault matching ${pattern}, and none was seen`);
  }
}

// A screen of a combination the state declares as a known failure (`known: { widths, finding }`): it is drawn and
// captured whatever it breaks, since the capture is what shows the fault, and it must break something. Its faults are
// counted apart with the finding; a known screen that holds fails the state, so that the declaration is taken out the
// day the screen is mended.
const isKnown = (state, combo) => Boolean(state.known) && (!state.known.widths || state.known.widths.includes(combo.width)) && (!state.known.langs || state.known.langs.includes(combo.lang));

// Ends the screen `name` of `state`: a fault is counted in `out.faults`, or, on a known screen, in `out.known`; a known
// screen with no fault is a fault. On a known screen that broke something, the capture is taken as it stands.
async function screenEnd(out, { state, combo, name, page, capture, error, shot }) {
  if (isKnown(state, combo)) {
    if (!error) {
      out.faults.push(`${name}: declared a known failure (${state.known.finding}) and it holds: take the known out of the state ${state.id} in test/e2e/states.mjs`);
      return;
    }
    out.known.push(`${name}: ${error.message.split('\n')[0]}`);
    if (page && !page.isClosed()) await keepCapture(page, state, combo, capture).catch(() => {});
    return;
  }
  if (error) out.faults.push(`${name}: ${error.message.split('\n')[0]} (last capture: ${await shot()})`);
  else out.ok++;
}

// One screen of the sweep, drawn: the capture of a run that captures, kept in `drawn` by its name.
async function keepCapture(page, state, combo, capture) {
  const file = captureName(state, combo);
  if (capture) await page.screenshot({ path: join(capture, file), fullPage: !state.window });
  drawn.add(file);
}

// One state of Studio at every combination of its matrix, on one server. Each screen holds the invariants, the look
// of J17 and the mode of the state, and passes axe, or is a fault.
async function sweepState(browser, fixtures, work, state, capture) {
  const dir = mkdtempSync(join(work, `state-${state.id}-`));
  const started = Date.now();
  const stateFlags = typeof state.flags === 'function' ? state.flags(fixtures) : state.flags;
  let stateRoot = fixtures[state.fixture];
  if (state.id === 'confirm-sheet') {
    stateRoot = join(dir, 'root');
    cpSync(fixtures[state.fixture], stateRoot, { recursive: true });
  }
  const globals = state.globals ? state.globals(fixtures) : [];
  const studio = await startStudio(stateRoot, {
    flags: stateFlags,
    globals,
    env: { ...serverEnv(fixtures, globals), ...(state.env ? state.env(dir) : {}) },
  });
  const fragment = typeof state.fragment === 'function' ? state.fragment(fixtures) : state.fragment;
  /** @type {{ ok: number, faults: string[], known: string[] }} */
  const out = { ok: 0, faults: [], known: [] };
  const t1 = Date.now();
  try {
    for (const combo of combinations(state)) {
      const name = captureName(state, combo).replace(/\.png$/, '');
      const { context, page } = await newStudioPage(browser, { ...combo, mode: state.mode });
      const watch = watchPage(page, { allowed: (url) => url.startsWith(studio.origin + '/') || url.startsWith('data:') || url === 'about:blank' });
      try {
        await within(SCREEN_MS, name, (async () => {
          if (state.before) await state.before(page);
          await page.goto(studio.url(`${fragment}&lang=${combo.lang}&theme=${combo.theme}`));
          await page.locator(`[data-el="${state.ready}"]`).first().waitFor({ state: 'visible', timeout: READY_MS });
          if (state.then) await state.then(page, fixtures);
          await quiet(page, watch);
          forgiveOf(state, watch, name);
          watch.hold(name);
          holdScreen(name, await checkScreen(page, register, union, await watch.corpus()));
          holdScreen(name, await lookFaults(page, combo.width));
          const { passes, violations } = await runAxe(page, MODULES.axeSource, AXE_TAGS);
          axeRuns.screens++;
          axeRuns.passes += passes;
          if (violations.length > 0) throw new Error(`on ${name}: ${axeSentence(violations)}`);
          // The mode after axe, which judges the screen as it opens: a control reached by Tab scrolls the page, and a
          // target left half under the sticky bar would then be judged too small.
          holdScreen(name, await modeFaults(page, state));
          watch.hold(`${name} (after axe)`);
          if (!isKnown(state, combo)) await keepCapture(page, state, combo, capture);
        })());
        await screenEnd(out, { state, combo, name, page, capture });
      } catch (err) {
        const shot = async () => `${await failureCapture(page, name)}; requests: ${watch.requests.slice(-6).join(', ') || 'none'}`;
        await screenEnd(out, { state, combo, name, page, capture, error: err, shot });
      } finally {
        out.faults.push(...(await closeAll([[`the page of ${name}`, () => context.close()]])));
        if (state.id === 'confirm-sheet') rmSync(join(stateRoot, '.proposed'), { recursive: true, force: true });
      }
    }
  } finally {
    // A server that does not end is a fault of its state, which names the process: the other states run on, and the
    // run ends with its summary.
    const t2 = Date.now();
    out.faults.push(...(await closeAll([['the server', () => studio.stop()]])));
    serverTimes.push([state.id, t1 - started, t2 - t1, Date.now() - t2]);
  }
  return out;
}

// One state of a surface that is not Studio at every combination of its matrix: `prepare` once (a file it writes, a
// server it starts), then for each combination a page drawn by `draw`, which holds the watch of its page, the mode of
// the state and axe, or is a fault.
async function sweepSurfaceState(browser, fixtures, work, state, capture) {
  const outer = surfaceToolbox(browser, fixtures, mkdtempSync(join(work, `state-${state.id}-`)));
  const out = { ok: 0, faults: [], known: [] };
  try {
    let prepared;
    try {
      prepared = state.prepare ? await within(SCREEN_MS, `${state.id} (prepare)`, state.prepare(outer.s)) : undefined;
    } catch (err) {
      out.faults.push(`${state.id}: what the state prepares failed: ${err.message.split('\n')[0]}`);
      return out;
    }
    for (const combo of combinations(state)) {
      const name = captureName(state, combo).replace(/\.png$/, '');
      const inner = surfaceToolbox(browser, fixtures, outer.s.work);
      let page = null;
      try {
        await within(SCREEN_MS, name, (async () => {
          page = await state.draw(inner.s, { ...combo, mode: state.mode || null }, prepared);
          for (const w of inner.watches) w.hold(name);
          const { passes, violations } = await surfaceAxe(page);
          axeRuns.screens++;
          axeRuns.passes += passes;
          if (violations.length > 0) throw new Error(`axe on ${name}: ${violations.join('; ')}`);
          holdScreen(name, await modeFaults(page, state));
          for (const w of inner.watches) w.hold(`${name} (after axe)`);
          if (!isKnown(state, combo)) await keepCapture(page, state, combo, capture);
        })());
        await screenEnd(out, { state, combo, name, page, capture });
      } catch (err) {
        const shot = async () => `${inner.box.last ? await failureCapture(inner.box.last, name) : '(no page was opened)'}; requests: ${inner.watches.flatMap((w) => w.requests).slice(-6).join(', ') || 'none'}`;
        await screenEnd(out, { state, combo, name, page, capture, error: err, shot });
      } finally {
        const ends = await inner.close();
        if (ends.length > 0) out.faults.push(`${name}: at its end: ${ends.join('; ')}`);
      }
    }
  } finally {
    const ends = await outer.close();
    if (ends.length > 0) out.faults.push(`${state.id}: at its end: ${ends.join('; ')}`);
  }
  return out;
}

// The states of the sweep, SWEEP_AT_ONCE at a time, each by the sweep of its surface; their results in their order.
async function sweepAll(browser, fixtures, work, states, capture) {
  const results = new Array(states.length);
  let next = 0;
  const worker = async () => {
    while (next < states.length) {
      const i = next++;
      const sweep = surfaceOf(states[i]) === 'studio' ? sweepState : sweepSurfaceState;
      // A state whose sweep throws (its server did not start) fails alone, with the error: the others run on.
      results[i] = await sweep(browser, fixtures, work, states[i], capture).catch((/** @type {Error} */ err) => ({ ok: 0, faults: [`the sweep of the state stopped: ${String(err && err.message || err).split('\n')[0]}`], known: [] }));
    }
  };
  await Promise.all(Array.from({ length: Math.min(SWEEP_AT_ONCE, states.length) }, worker));
  return results;
}

// --------------------------------------------------------------------------------------------------------------

const opts = parseArgs(process.argv.slice(2));
useHermeticGit();
const listFaults = await journeyListFaults(join(dirname(fileURLToPath(import.meta.url)), 'journeys'), [...JOURNEYS, ...SURFACES], { stateIds: STATES.map((s) => s.id) });
if (listFaults.length > 0) {
  console.error(`E2E: FAIL  the list of journeys of test/e2e/journeys/index.mjs: ${listFaults.join('; ')}.`);
  process.exit(1);
}
let MODULES;
try {
  MODULES = resolveModules();
} catch (err) {
  missingPiece(err);
}

const stale = stalePage();
if (stale) {
  console.error(`E2E: FAIL  ${stale}`);
  process.exit(1);
}

let browser;
try {
  browser = await launchChromium(MODULES.chromium);
} catch (err) {
  missingPiece(err);
}

const deadline = setTimeout(() => {
  console.error(`E2E: FAIL  the run did not end within ${RUN_MS / 1000} s, the ceiling of test/e2e/run.mjs (RUN_MS) that ends a run taken as hung; ${phases.journeys ? `the journeys took ${(phases.journeys / 1000).toFixed(1)} s and the sweep had not ended` : 'the journeys had not ended'}; still running: ${trackedLeft().join(', ') || 'nothing'}. Run \`npm run test:e2e\` again; if it ends here again on a machine that is not loaded, a step hangs: play it alone with \`npm run test:e2e -- --only <id>\`.`);
  process.exit(1);
}, RUN_MS);
deadline.unref();

const pinNote = (have, pin) => (have === pin ? `${have}` : `${have} (package.json pins ${pin})`);
console.log(`BASE Studio E2E: playwright-core ${pinNote(MODULES.versions.playwright, MODULES.pinned.playwright)}, axe-core ${pinNote(MODULES.versions.axe, MODULES.pinned.axe)}, Chromium ${browser.version()}${process.env.BASE_E2E_CHROMIUM ? ` (BASE_E2E_CHROMIUM=${process.env.BASE_E2E_CHROMIUM})` : ''}`);
console.log(`      modules: ${MODULES.origin}; clock fixed at ${FIXED_TIME}, Europe/Zurich`);

const work = mkdtempSync(join(tmpdir(), 'base-e2e-'));
const phases = { journeys: 0, sweep: 0 };
let fixtures;
// The states this run sweeps: all of them, or those --only names.
const picked = (x) => !opts.only || opts.only.has(x.id);
const states = STATES.filter(picked);
try {
  const tf = Date.now();
  try {
    fixtures = await buildFixtures(work);
    await verifyRuns(fixtures);
  } catch (err) {
    console.error(`E2E: FAIL  the fixtures could not be built: ${err.message}`);
    process.exitCode = 1;
    throw err;
  }
  console.log(`      fixtures F0 to F6, R, RP and R0 built in ${((Date.now() - tf) / 1000).toFixed(1)} s`);
  if (opts.capture) mkdirSync(opts.capture, { recursive: true });

  const tj = Date.now();
  for (const j of JOURNEYS.filter(picked)) await playJourney(browser, fixtures, work, j);
  for (const j of SURFACES.filter(picked)) await playSurface(browser, fixtures, work, j);
  phases.journeys = Date.now() - tj;

  const ts = Date.now();
  const sweeps = await sweepAll(browser, fixtures, work, states, opts.capture);
  phases.sweep = Date.now() - ts;
  states.forEach((s, i) => {
    const { ok, faults, known } = sweeps[i];
    const n = combinations(s).length;
    const failures = known.length === 1 ? 'known failure' : 'known failures';
    const knownSaid = known.length > 0 ? `, ${known.length} ${failures} (${s.known.finding})\n      KNOWN ${known.join('\n      KNOWN ')}` : '';
    knownScreens += known.length;
    if (faults.length === 0) {
      passed++;
      console.log(`PASS  state ${s.id}: ${s.title}, ${ok} of ${n} screens (${combinationsSaid(s)})${knownSaid}`);
    } else {
      failed++;
      console.error(`FAIL  state ${s.id}: ${s.title}, ${ok} of ${n} screens${knownSaid}\n      ${faults.join('\n      ')}`);
    }
  });
} finally {
  await browser.close();
  // F1locked holds a folder no one may write in, whose entries cannot be removed until it is writable again.
  releaseFixtures();
  rmSync(work, { recursive: true, force: true });
}

// The manifest of a run that captures: every capture the states swept declare, each with its state, its check and its
// axes. A capture missing (its screen failed, and its state with it) or one no state declares fails the run here too,
// naming the states, so that a manifest that does not hold exactly the states times their matrices never passes.
if (opts.capture) {
  const manifest = captureManifest(states, { widths: WIDTHS, themes: THEMES, langs: LANGS }, drawn);
  writeFileSync(join(opts.capture, MANIFEST_FILE), JSON.stringify(manifest, null, 2) + '\n');
  const short = [...new Set(manifest.missing.map((m) => m.state))];
  if (manifest.complete) {
    passed++;
    console.log(`PASS  the captures: ${manifest.captures.length} screens of ${states.length} states in ${opts.capture}, listed in ${MANIFEST_FILE}`);
  } else {
    failed++;
    const said = [
      `${manifest.captures.length} of ${manifest.captures.length + manifest.missing.length} declared screens were drawn in ${opts.capture}`,
      short.length ? `the states with a screen missing: ${short.join(', ')}` : null,
      manifest.extra.length ? `drawn and declared by no state: ${manifest.extra.join(', ')}` : null,
    ];
    console.error(`FAIL  the captures: ${said.filter(Boolean).join('; ')}. ${MANIFEST_FILE} lists them.`);
  }
}

// The register drawn whole: every identifier of ui/studio/test/elements.tsv was drawn by a step or a screen. An
// identifier outside the register already failed the screen that drew it.
const missingEls = [...register.values()].filter((row) => !union.has(row.id));
if (opts.only) {
  console.log(`\nE2E: ${passed} passed, ${failed} failed, of ${[...opts.only].join(', ')} alone. NOT A GATE: --only plays part of the suite and judges no register; run \`npm run test:e2e\` for the gate.`);
  process.exit(failed === 0 ? 0 : 1);
} else if (missingEls.length === 0) {
  passed++;
  console.log(`PASS  the register: the ${register.size} data-el of ui/studio/test/elements.tsv were all drawn`);
} else {
  failed++;
  console.error(`FAIL  the register: ${register.size - missingEls.length} of the ${register.size} data-el of ui/studio/test/elements.tsv were drawn; ${missingEls.length === 1 ? "no step drew this one" : `no step drew these ${missingEls.length}`}:`);
  for (const row of missingEls) console.error(`      ${row.id} (${row.screen}: ${row.condition})`);
  console.error('      Draw each in a journey of test/e2e/journeys/, or take it out of the register if the page no longer draws it.');
}

const seconds = ((Date.now() - t0) / 1000).toFixed(1);
const ran = [`${JOURNEYS.length + SURFACES.length} journeys`, `${STATES.length} states in ${STATES.reduce((n, st) => n + combinations(st).length, 0)} screens`, 'the register', opts.capture ? 'the captures' : null, `${seconds} s`];
const knownLine = knownScreens ? `; ${knownScreens} screens of the sweep fail as declared known failures` : '';
console.log(`\nE2E SUMMARY: ${passed} passed, ${failed} failed (${ran.filter(Boolean).join(', ')})${knownLine}`);
const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
console.log(`      time: ${seconds} s of the ${RUN_MS / 1000} s after which a run is ended as hung; journeys ${secs(phases.journeys)}, sweep ${secs(phases.sweep)}; slowest journeys: ${took.sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, ms]) => `${id} ${secs(ms)}`).join(', ')}`);
const sum = (/** @type {1 | 2 | 3} */ i) => secs(serverTimes.reduce((n, row) => n + row[i], 0));
const slowestStop = serverTimes.reduce((a, b) => (b[3] > a[3] ? b : a), /** @type {[string, number, number, number]} */ (['none', 0, 0, 0]));
console.log(`      servers of the sweep: ${serverTimes.length}, started in ${sum(1)}, drawing ${sum(2)}, stopped in ${sum(3)} (slowest stop ${slowestStop[0]} ${secs(slowestStop[3])}), summed over the ${SWEEP_AT_ONCE} states drawn at once`);
console.log(`      axe (${AXE_TAGS.join(', ')}) on ${axeRuns.screens} screens of the sweep, ${axeRuns.screens ? Math.round(axeRuns.passes / axeRuns.screens) : 0} rules passed per screen on average; data-el: ${[...union].filter((id) => register.has(id)).length} of ${register.size} drawn`);

process.exit(failed === 0 ? 0 : 1);
