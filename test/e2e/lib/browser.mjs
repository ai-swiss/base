// Playwright, axe-core and Chromium for the E2E suite: where they come from, which versions run, and one sentence with
// the command to run when a piece is missing. A missing piece ends the run with exit 2; nothing is skipped.
//
// Modules: BASE_E2E_NODE_MODULES (a node_modules directory) when set, else the node_modules of the repository, whose
// versions must be the ones package.json pins. Browser: BASE_E2E_CHROMIUM (an executable) when set, else the
// headless shell that this playwright-core installs.

import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { browsersPath } from '../../../scripts/lib/private-home.mjs';
import { REPO_ROOT } from '../../lib/harness.mjs';

export class MissingPiece extends Error {}

const missing = (sentence) => new MissingPiece(sentence);

// A package.json read whole, or a missing piece that names it: a file cut short or damaged is an install to redo.
/** @param {string} file @param {string} remedy */
function readPackageJson(file, remedy) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw missing(`${file} cannot be read as JSON (${String(err && err.message || err).split('\n')[0]}): ${remedy}.`);
  }
}

/** @param {string} dir @param {string} name */
function readVersion(dir, name) {
  const file = join(dir, name, 'package.json');
  if (!existsSync(file)) return null;
  return readPackageJson(file, 'run `npm ci` to install it again').version;
}

// playwright-core reads where its browsers are (PLAYWRIGHT_BROWSERS_PATH) once, as it loads: the path, by default
// under the home the run started with, is given to it then and taken off again, so that no child of the suite (a
// server of Studio, git) sees a path into that home (scripts/lib/private-home.mjs).
/** @param {NodeJS.Require} req */
function loadPlaywright(req) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = browsersPath();
  try {
    return req('playwright-core');
  } finally {
    delete process.env.PLAYWRIGHT_BROWSERS_PATH;
  }
}

// Resolves the two modules. Returns { chromium, axeSource, versions, origin } or throws MissingPiece.
export function resolveModules(env = process.env) {
  const pinned = readPackageJson(join(REPO_ROOT, 'package.json'), 'correct the package.json of the repository, then run `npm ci`').devDependencies || {};
  const override = env.BASE_E2E_NODE_MODULES;
  let dir;
  let origin;
  if (override !== undefined) {
    if (override === '' || !existsSync(override) || !statSync(override).isDirectory()) {
      throw missing(`BASE_E2E_NODE_MODULES names "${override}", which is not a directory: point it at a node_modules that holds playwright-core and axe-core, or unset it and run \`npm ci\`.`);
    }
    dir = override;
    origin = `BASE_E2E_NODE_MODULES=${override}`;
  } else {
    dir = join(REPO_ROOT, 'node_modules');
    origin = 'node_modules of the repository';
  }
  const versions = { playwright: readVersion(dir, 'playwright-core'), axe: readVersion(dir, 'axe-core') };
  const absent = Object.entries({ 'playwright-core': versions.playwright, 'axe-core': versions.axe }).filter(([, v]) => v === null).map(([n]) => n);
  if (absent.length > 0) {
    throw missing(override !== undefined
      ? `BASE_E2E_NODE_MODULES names "${override}", which holds no ${absent.join(' and no ')}: point it at a node_modules that holds both, or unset it and run \`npm ci\`.`
      : `${absent.join(' and ')} ${absent.length === 1 ? 'is' : 'are'} not installed in ${dir}: run \`npm ci\`, then \`npx playwright-core install chromium-headless-shell\`.`);
  }
  if (override === undefined) {
    const drift = [['playwright-core', versions.playwright], ['axe-core', versions.axe]].filter(([n, v]) => pinned[n] !== v);
    if (drift.length > 0) {
      throw missing(`${drift.map(([n, v]) => `${n} ${v} is installed where package.json pins ${pinned[n]}`).join('; ')}: run \`npm ci\`.`);
    }
  }
  const req = createRequire(join(dir, 'noop.js'));
  const { chromium } = loadPlaywright(req);
  const axeSource = readFileSync(req.resolve('axe-core/axe.min.js'), 'utf8');
  return { chromium, axeSource, versions, origin, pinned: { playwright: pinned['playwright-core'], axe: pinned['axe-core'] } };
}

// Launches Chromium, headless. A launch the system refuses, or a browser that is not there, becomes one sentence.
export async function launchChromium(chromium, env = process.env) {
  const executablePath = env.BASE_E2E_CHROMIUM;
  if (executablePath !== undefined && !existsSync(executablePath)) {
    throw missing(`BASE_E2E_CHROMIUM names "${executablePath}", which does not exist: point it at an installed chrome-headless-shell, or unset it and run \`npx playwright-core install chromium-headless-shell\`.`);
  }
  try {
    return await chromium.launch({ headless: true, timeout: 30000, ...(executablePath ? { executablePath } : {}) });
  } catch (err) {
    const text = String(err && err.message || err);
    if (/mach_port_rendezvous|bootstrap_check_in|MachPortRendezvous|Permission denied \(1100\)/.test(text)) {
      throw missing('Chromium cannot start inside this sandbox: run `npm run test:e2e` outside it.');
    }
    const absent = /Executable doesn't exist at (\S+)/.exec(text);
    if (absent) {
      throw missing(`The Chromium headless shell this playwright-core drives is not installed (${absent[1]}): run \`npx playwright-core install chromium-headless-shell\`, or set BASE_E2E_CHROMIUM to an installed chrome-headless-shell.`);
    }
    throw missing(`Chromium did not start: ${text.split('\n').filter(Boolean).slice(0, 3).join(' / ')}. Run \`npx playwright-core install chromium-headless-shell\`, or set BASE_E2E_CHROMIUM to an installed chrome-headless-shell.`);
  }
}

// Runs axe in the page and returns its violations and the number of rules that passed. The source is evaluated
// through the debugging protocol, which the CSP of the page does not govern, so the CSP under test stays the real
// one (no bypassCSP).
export async function runAxe(page, axeSource, tags) {
  const loaded = await page.evaluate(() => typeof window.axe !== 'undefined');
  if (!loaded) await page.evaluate(axeSource);
  return page.evaluate(async (runTags) => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: runTags }, resultTypes: ['violations'] });
    return {
      passes: r.passes.length,
      violations: r.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.map((n) => n.target.join(' ')),
      })),
    };
  }, tags);
}
