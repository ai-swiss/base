#!/usr/bin/env node
// The bench of BASE: `test` with plays by a model, trials, scenarios, a Run Store and a strict gate of finding. It is
// a tool of the repository, outside the program: it is not in dist/base.mjs and no row of the operation table names
// it (program §2.15, The bench). It reads the folder, the configuration and the messages as `base` does, runs the
// operation `test` of the program for what `test` computes, and prints the envelope of `test` with the plays added.
//
//   node scripts/bench.mjs [-C <folder>] [--config <file>] [--json] [<address>] [--request <text>]
//       [--finding <cmd>] [--play] [--jobs <n>] [--trials <n>] [--out <runs-dir>] [--strict-finding]
//       [--scenarios <file>]
//
// `--play` needs the module `conversation` of the configuration (and runs its `verifiers`); `--out` writes the Run
// Store that `base serve --http <port> --runs <runs-dir>` and Studio's Runs screen read. Exit codes are those of
// `base`: 0 answered, 1 an example failed (or, with --strict-finding, one of finding lacks), 2 refused, 3 not
// answered; a word the bench does not know is a usage error, exit 2, named on standard error.

import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { isStartedScript } from './lib/entry.mjs';
import { loadConfig } from '../src/core/config.mjs';
import { answerEnvelope, makeRefusalEnvelope, RefusalError, refusalWithHint, stateContext } from '../src/core/envelope.mjs';
import { createMessageCatalog } from '../src/core/messages.mjs';
import { findRoot, loadState } from '../src/core/sources.mjs';
import { renderTextForm } from '../src/core/text-form.mjs';
import { benchArguments, benchTest } from './bench/bench-test.mjs';

const USAGE = 'usage: node scripts/bench.mjs [-C <folder>] [--config <file>] [--json] [<address>] [--request <text>] '
  + '[--finding <cmd>] [--play] [--jobs <n>] [--trials <n>] [--out <runs-dir>] [--strict-finding] [--scenarios <file>]';
const VALUES = new Map([
  ['-C', 'dir'], ['--config', 'config'], ['--request', 'request'], ['--finding', 'finding'], ['--jobs', 'jobs'],
  ['--trials', 'trials'], ['--out', 'out'], ['--scenarios', 'scenarios'],
]);
const FLAGS = new Map([['--json', 'json'], ['--play', 'play'], ['--strict-finding', 'strict_finding']]);

class UsageError extends Error {}

/**
 * The words of a call of the bench: every option once, one address at most. A whole number is kept as typed when it
 * is outside its form, so that the refusal (R01 `form`) and `arguments` show it as it was given.
 * @param {string[]} argv
 */
function readBenchWords(argv) {
  /** @type {Record<string, any>} */
  const own = {};
  let address = null;
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i];
    const name = VALUES.get(word) ?? FLAGS.get(word);
    if (name === undefined) {
      if (word.startsWith('-') || address !== null) throw new UsageError(`${word}: no word of the bench`);
      address = word;
      continue;
    }
    if (Object.hasOwn(own, name)) throw new UsageError(`${word}: given twice`);
    if (FLAGS.has(word)) {
      own[name] = true;
      continue;
    }
    if (i + 1 >= argv.length) throw new UsageError(`${word}: needs a value`);
    own[name] = argv[++i];
  }
  const whole = (/** @type {string | undefined} */ v) => (v !== undefined && /^[1-9]\d*$/.test(v) ? parseInt(v, 10) : v);
  return {
    dir: own.dir ?? null,
    config: own.config ?? null,
    json: own.json === true,
    args: benchArguments({ ...own, address, jobs: whole(own.jobs), trials: whole(own.trials) }),
  };
}

/** @param {any} envelope @param {boolean} asJson */
function print(envelope, asJson) {
  if (asJson) {
    process.stdout.write(JSON.stringify(envelope) + '\n');
    return;
  }
  const { stdout, stderr } = renderTextForm(envelope);
  if (stdout) process.stdout.write(stdout);
  if (stderr) process.stderr.write(stderr);
}

/**
 * One call of the bench, printed; returns its exit code. A refusal is printed as `base` prints it, with the
 * arguments read and, once the state is read, its source, state and digest.
 * @param {string[]} argv
 */
async function runBench(argv) {
  let words;
  try {
    words = readBenchWords(argv);
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    process.stderr.write(`bench: ${err.message}\n${USAGE}\n`);
    return 2;
  }
  let catalog = createMessageCatalog('en');
  /** @type {Record<string, any>} */
  let ref = {};
  try {
    const standDir = words.dir !== null ? resolve(words.dir) : process.cwd();
    if (words.dir !== null && (!existsSync(standDir) || !statSync(standDir).isDirectory())) {
      throw refusalWithHint('R04', 'not read', words.dir, 'hint no folder');
    }
    const standRoot = findRoot(standDir);
    const loaded = loadConfig(/** @type {any} */ ({ configPath: words.config, langFlag: null, standDir, rootDir: standRoot, rootDirs: [standRoot] }));
    catalog = loaded.catalog;
    const stateObj = loadState('disk', /** @type {any} */ ({ standDir, name: 'state', foundRoot: standRoot }));
    ref = stateContext(stateObj, catalog);
    const out = await benchTest(stateObj, words.args, loaded.config, catalog, standDir);
    const env = answerEnvelope('test', words.args, /** @type {any} */ (ref), out);
    print(env, words.json);
    return env.exit;
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    const refusal = err instanceof RefusalError ? err : new RefusalError('R09', 'defect', /** @type {any} */ (why));
    // An R03 that names no finding of its own carries those of the state, as `base` prints it.
    if (refusal.code === 'R03' && (!refusal.findings || refusal.findings.length === 0)) refusal.findings = ref.errorFindings;
    const { source, state, digest } = ref;
    const env = makeRefusalEnvelope(refusal, { operation: 'test', argumentsObj: words.args, source, state, digest }, catalog);
    print(env, words.json);
    return env.exit;
  }
}

if (isStartedScript(import.meta.url)) {
  runBench(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      process.stderr.write(`bench: stopped: ${err instanceof Error ? err.stack : String(err)}\n`);
      process.exitCode = 3;
    }
  );
}
