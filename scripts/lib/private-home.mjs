// The folders of the person who runs the repository's suites, benches and build scripts are never the program's. The
// program keeps its user record (`met.jsonl`) and the allowance file in the user's configuration directory, and the
// private copies of tool code in the user's cache directory (src/core/config.mjs userConfigDir, src/core/tool-script.mjs
// userCacheDir): both are found from HOME, XDG_CONFIG_HOME, XDG_CACHE_HOME, APPDATA and LOCALAPPDATA. A suite that
// started the program with the person's own variables would add a line per temporary folder to the person's record,
// read the person's allowances, and fill the person's cache.
//
// usePrivateHome gives a process, and every child that inherits its environment, a folder of its own for the five
// variables: made once per process tree (the tree shares it through BASE_TEST_HOME) and removed when the process that
// made it exits. homeGuard is the check that holds it: it runs a command with the five variables on a sentinel folder
// and names every file the command wrote there, so a suite that would have written into the person's folders fails
// with its name and the paths. Neither passes on where the person's home is: a child that could find it could write
// there unseen. Two things a few checks need are found from that home: docker's configuration (its context names the
// engine) and the browsers of Playwright (by default under the home's cache). Both are read once, when this module is
// first evaluated, before usePrivateHome replaces HOME and takes PLAYWRIGHT_BROWSERS_PATH off; neither is put in the
// environment of any child. The runner of the checks gives each to the child that needs it alone (test/checks.mjs:
// DOCKER_CONFIG to the network check, PLAYWRIGHT_BROWSERS_PATH to the browser suites), and test/e2e/lib/browser.mjs
// gives the path of the browsers to playwright-core alone, while it loads.

import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';

/** The variables the program finds the user's configuration and cache directories by, on every system. */
const HOME_VARIABLES = ['HOME', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'APPDATA', 'LOCALAPPDATA'];

// The identity of every commit a suite or the program makes, in the configuration git reads from HOME.
const TEST_GITCONFIG = '[user]\n\tname = BASE Test\n\temail = test@base.invalid\n[commit]\n\tgpgsign = false\n[tag]\n\tgpgsign = false\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n';

/**
 * Where Playwright keeps its browsers by default, under the real home: a private HOME must not hide them.
 * @param {string} realHome @returns {string}
 */
function defaultBrowsersPath(realHome) {
  if (process.platform === 'darwin') return join(realHome, 'Library', 'Caches', 'ms-playwright');
  if (process.platform === 'win32') return join(process.env.LOCALAPPDATA || join(realHome, 'AppData', 'Local'), 'ms-playwright');
  return join(process.env.XDG_CACHE_HOME || join(realHome, '.cache'), 'ms-playwright');
}

// The home this process started with, and where the browsers of Playwright are for it (the path its environment
// names, else their default place under that home): read before usePrivateHome can replace either.
const STARTING_HOME = homedir();
const STARTING_BROWSERS = process.env.PLAYWRIGHT_BROWSERS_PATH || defaultBrowsersPath(STARTING_HOME);

/**
 * The folder the private homes are made in. Elsewhere than on Windows, the temporary folder: mkdtemp makes the home
 * with mode 0700. On Windows a folder takes the access list of its parent, and the temporary folder of SYSTEM and of a
 * service account is C:\\Windows\\Temp, where every account may add a folder: the program refuses to run a tool whose
 * private copy lies below it (src/core/tool-script.mjs, unsafeAncestor), since another account could place code
 * there. The temporary folder of the account's own profile, where a person's TEMP points, is written by the account,
 * SYSTEM and the administrators alone. @returns {string}
 */
function homesFolder() {
  if (process.platform !== 'win32') return tmpdir();
  const dir = join(STARTING_HOME, 'AppData', 'Local', 'Temp');
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** The home this process started with, for docker's configuration of the network check alone. @returns {string} */
export const startingHome = () => STARTING_HOME;

/** Where the browsers of Playwright are, for a browser suite alone. @returns {string} */
export const browsersPath = () => STARTING_BROWSERS;

/**
 * The five variables for a home folder: the configuration under `<home>/.config`, the cache under `<home>/.cache`.
 * @param {string} home @returns {Record<string, string>}
 */
export function homeVariables(home) {
  return { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), APPDATA: join(home, '.config'), LOCALAPPDATA: join(home, '.cache') };
}

/**
 * The five variables as this process has them, for a child whose environment is built rather than inherited: given
 * none, the program falls back to the account's own home, the person's.
 * @returns {Record<string, string>}
 */
export function homeEnv() {
  /** @type {Record<string, string>} */
  const out = {};
  for (const k of HOME_VARIABLES) if (process.env[k] !== undefined) out[k] = String(process.env[k]);
  return out;
}

/**
 * Give this process, and every child that inherits its environment, a home of its own (see the head of this file).
 * The folder made higher in the process tree is kept while the five variables still name it; a process whose variables
 * were moved elsewhere (a guard, a case that plays another home) gets a folder of its own. Returns the folder.
 * @returns {string}
 */
export function usePrivateHome() {
  delete process.env.PLAYWRIGHT_BROWSERS_PATH;
  const given = process.env.BASE_TEST_HOME;
  if (given && Object.entries(homeVariables(given)).every(([k, v]) => process.env[k] === v)) return given;
  const home = mkdtempSync(join(homesFolder(), 'base-test-home-'));
  writeFileSync(join(home, '.gitconfig'), TEST_GITCONFIG);
  mkdirSync(join(home, '.config', 'base'), { recursive: true });
  process.once('exit', () => rmSync(home, { recursive: true, force: true }));
  Object.assign(process.env, { BASE_TEST_HOME: home, ...homeVariables(home) });
  return home;
}

/**
 * Every file and folder below `dir`, as paths relative to it with `/`; a folder is listed only when it is empty, as
 * its files name it otherwise.
 * @param {string} dir @returns {string[]}
 */
function writtenBelow(dir) {
  /** @type {string[]} */
  const out = [];
  /** @param {string} folder */
  const walk = (folder) => {
    const entries = readdirSync(folder, { withFileTypes: true });
    if (entries.length === 0 && folder !== dir) out.push(`${relative(dir, folder).split(sep).join('/')}/`);
    for (const e of entries) {
      const full = join(folder, e.name);
      if (e.isDirectory()) walk(full);
      else out.push(relative(dir, full).split(sep).join('/'));
    }
  };
  walk(dir);
  return out.sort();
}

// The paths a failure names at most: the program's own folders (a segment `base`) first, then the rest in order.
const SHOWN_PATHS = 12;
/** @param {string} p */
const isProgramPath = (p) => p.split('/').includes('base');

/**
 * A sentinel for one command: `env` puts the five variables on folders of a fresh sentinel and takes BASE_TEST_HOME
 * off, so that the command makes its own private home or writes into the sentinel; `check(shown)` then throws a
 * sentence naming the command and every path written there, and removes the sentinel either way.
 * @returns {{ dir: string, env: Record<string, string | undefined>, check: (shown: string) => void }}
 */
export function homeGuard() {
  const dir = mkdtempSync(join(tmpdir(), 'base-home-guard-'));
  /** @type {Record<string, string>} */
  const vars = { HOME: join(dir, 'home'), XDG_CONFIG_HOME: join(dir, 'xdg-config'), XDG_CACHE_HOME: join(dir, 'xdg-cache'), APPDATA: join(dir, 'appdata'), LOCALAPPDATA: join(dir, 'localappdata') };
  for (const folder of Object.values(vars)) mkdirSync(folder);
  // BASE_TEST_HOME and the path of the browsers are left undefined rather than deleted, so that they stay off when a
  // runner adds process.env under them.
  /** @type {Record<string, string | undefined>} */
  const env = { ...process.env, ...vars, BASE_TEST_HOME: undefined, PLAYWRIGHT_BROWSERS_PATH: undefined };
  return {
    dir,
    env,
    check(shown) {
      const roots = new Set(Object.values(vars).map((v) => `${relative(dir, v)}/`));
      const below = writtenBelow(dir).filter((p) => !roots.has(p));
      const written = [...below.filter(isProgramPath), ...below.filter((p) => !isProgramPath(p))];
      rmSync(dir, { recursive: true, force: true });
      if (written.length > 0) {
        const named = written.length > SHOWN_PATHS ? `${written.slice(0, SHOWN_PATHS).join(', ')} and ${written.length - SHOWN_PATHS} more` : written.join(', ');
        throw new Error(`${shown} wrote into the folders of the person who runs it (HOME, XDG_CONFIG_HOME, XDG_CACHE_HOME, APPDATA and LOCALAPPDATA were on the sentinel ${dir}): ${named}. A suite that starts the program runs under a private home: import test/lib/harness.mjs, or call usePrivateHome of scripts/lib/private-home.mjs before the first start.`);
      }
    },
  };
}
