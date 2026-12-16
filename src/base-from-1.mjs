#!/usr/bin/env node
// base-from-1: converts a folder of BASE 1.5.3 into a new folder of the format 2.0 (program §9, Annex A).
// A program of its own, run once: `base` holds no knowledge of the earlier format. It reads every file before it
// writes any, writes only into a new folder, and changes nothing in the folder it reads. A first call shows the whole
// new folder and its witness and writes nothing; the same call with `--expect <witness>` writes it, as `keep` does for
// a change.

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeEnvelope, makeRefusalEnvelope, RefusalError } from './core/envelope.mjs';
import { createMessageCatalog, shippedOverlay } from './core/messages.mjs';
import { quoteWord } from './core/next.mjs';
import { realPath } from './core/paths.mjs';
import { renderTextForm } from './core/text-form.mjs';
import { convertFrom1 } from './from-1/convert.mjs';
import { CONVERTER_MESSAGES } from './from-1/causes.mjs';
import { LANGUAGES, render, said } from './from-1/sentences.mjs';
import { Refusal } from './from-1/words.mjs';

const OPERATION = 'from-1';

// The options of the call: those that stand alone, and those that take the next word as their value.
const FLAGS = new Set(['--help', '--json', '--repin']);
const VALUED = new Set(['--expect', '--lang', '--out', '--title']);

/**
 * The words of the call: `<folder> --out <new folder> [--title <title>] [--expect <witness>] [--repin]
 * [--lang <language>] [--json]`, in any order, or `--help` with any of them; after `--` every word is a folder. An option given twice is R01 `twice`, one
 * with no word after it R01 `missing`. `--lang` takes a language the converter speaks (sentences.mjs); another word is
 * R01 `form`. `heard.lang` holds the language as soon as it is read, so that a refusal of a later word is said in it.
 * @param {string[]} argv @param {{ lang: string }} heard
 */
function readWords(argv, heard) {
  /** @type {Record<string, string>} */
  const values = {};
  const flags = new Set();
  /** @type {string | null} */
  let folder = null;
  let ended = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!ended && a === '--') ended = true;
    else if (!ended && FLAGS.has(a)) {
      if (flags.has(a)) throw new Refusal('R01', 'twice', a.slice(2));
      flags.add(a);
    } else if (!ended && VALUED.has(a)) {
      const name = a.slice(2);
      if (Object.hasOwn(values, name)) throw new Refusal('R01', 'twice', name);
      if (i + 1 >= argv.length) throw new Refusal('R01', 'missing', name);
      values[name] = argv[++i];
      if (name === 'lang') heard.lang = languageWord(values.lang);
    } else if (!ended && a.startsWith('-')) throw new Refusal('R01', 'unknown word', a);
    else if (folder === null) folder = a;
    else throw new Refusal('R01', 'too many', a);
  }
  const words = { help: flags.has('--help'), folder, out: values.out ?? null, title: values.title ?? null, expect: values.expect ?? null, repin: flags.has('--repin'), lang: values.lang ?? null };
  if (words.help) return words;
  if (folder === null) throw new Refusal('R01', 'missing', 'folder');
  if (words.out === null) throw new Refusal('R01', 'missing', 'out');
  return words;
}

/** A language the converter speaks, or R01 `form`. @param {string} word */
function languageWord(word) {
  if (!LANGUAGES.includes(word)) throw new Refusal('R01', 'form', `lang: ${word}`);
  return word;
}

/** The messages of the register of `base` in a language the converter speaks. @param {string} lang */
const catalogOf = (lang) => createMessageCatalog(lang, lang === 'en' ? null : shippedOverlay(lang).map);

// The register gives the exit code of each of its refusals; every cause of the converter's own exits 2.
const OWN_EXIT = 2;

/**
 * The envelope of a refused call, in the language of the call: makeRefusalEnvelope of the register for its refusals,
 * and the same members for the causes of the converter, which have no row in refusals.tsv. A failure that is no
 * refusal is a defect of the program (R09).
 * @param {any} err @param {Record<string, unknown>} argumentsObj @param {string} lang
 */
function refusalEnvelope(err, argumentsObj, lang) {
  // An error the converter did not expect: its trace stands on the standard error, never in the answer (program §2.4).
  if (!(err instanceof RefusalError)) process.stderr.write(`base-from-1: R09 defect: ${err?.stack ?? String(err)}\n`);
  const ref = err instanceof RefusalError ? err : new Refusal('R09', 'defect', null);
  const catalog = catalogOf(lang);
  const own = `${ref.code} ${ref.refusalCause}`;
  if (Object.hasOwn(CONVERTER_MESSAGES, own)) {
    const hintFor = /** @type {any} */ (ref).hintFor;
    const result = typeof hintFor === 'function' ? { hint: hintFor(catalog) } : null;
    return makeEnvelope({
      operation: OPERATION,
      argumentsObj,
      exit: OWN_EXIT,
      refusal: { code: ref.code, cause: ref.refusalCause, message: render(lang, said(own)), argument: ref.argument ?? null },
      result,
    });
  }
  return makeRefusalEnvelope(ref, { operation: OPERATION, argumentsObj }, catalog);
}

function wantsFrom1Json(/** @type {string[]} */ argv) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--') return false;
    if (VALUED.has(argv[i])) { i++; continue; }
    if (argv[i] === '--json') return true;
  }
  return false;
}

/** One call of the converter: it converts, prints the envelope as text or as JSON, and returns the exit code. */
export function runFrom1Cli(/** @type {string[]} */ argv) {
  const asJson = wantsFrom1Json(argv);
  const heard = { lang: 'en' };
  let env;
  /** @type {Record<string, unknown>} */
  let argumentsObj = {};
  try {
    const words = readWords(argv, heard);
    const { lang } = heard;
    if (words.help) return printed(makeEnvelope({ operation: OPERATION, argumentsObj: { help: true }, result: { help: render(lang, said('help')) } }), asJson);
    const { folder, out, title, expect, repin } = words;
    if (folder === null || out === null) throw new Refusal('R09', 'defect', 'words');
    argumentsObj = { folder, out };
    if (title !== null) argumentsObj.title = title;
    if (expect !== null) argumentsObj.expect = expect;
    if (repin) argumentsObj.repin = true;
    if (words.lang !== null) argumentsObj.lang = words.lang;
    if (folder === '') throw new Refusal('R01', 'form', 'folder: ');
    if (out === '') throw new Refusal('R01', 'form', 'out: ');
    const call = () => ['base-from-1', folder, '--out', out, ...(title !== null ? ['--title', title] : []), ...(repin ? ['--repin'] : []), ...(words.lang !== null ? ['--lang', words.lang] : [])].map((w) => quoteWord(w)).join(' ');
    const { result } = convertFrom1(folder, out, { expect, repin, title, call, lang });
    env = makeEnvelope({ operation: OPERATION, argumentsObj, result });
  } catch (err) {
    env = refusalEnvelope(err, argumentsObj, heard.lang);
  }
  return printed(env, asJson);
}

/** An envelope printed in the form the call asks; returns its exit code. @param {any} env @param {boolean} asJson */
function printed(env, asJson) {
  if (asJson) {
    process.stdout.write(JSON.stringify(env) + '\n');
  } else {
    const { stdout, stderr } = renderFrom1Text(env);
    if (stdout) process.stdout.write(stdout);
    if (stderr) process.stderr.write(stderr);
  }
  return env.exit;
}

/**
 * The text form of the converter's envelope: every member as program §2.3 renders it, and the member `patch`, the
 * whole new folder, last and as lines, as the member `texts` of a lookup is printed (its control characters are
 * already written as JSON writes them).
 */
function renderFrom1Text(/** @type {any} */ env) {
  const patch = env.result?.patch;
  if (typeof patch !== 'string') return renderTextForm(env);
  const rest = { ...env.result };
  delete rest.patch;
  const { stdout, stderr } = renderTextForm({ ...env, result: rest });
  return { stdout: `${stdout}patch:\n${patch}`, stderr };
}

// Whether this file is the program that was started. If the path of the program or of the script that was started
// cannot be resolved, the converter cannot tell, and says so (R09) instead of ending with no word and exit 0.
function startedAsMain() {
  if (!process.argv[1]) return { main: false };
  try {
    return { main: realPath(fileURLToPath(import.meta.url)) === realPath(resolve(process.argv[1])) };
  } catch (err) {
    return { main: false, failure: err };
  }
}

const started = startedAsMain();
if (started.failure) {
  // The words are not read: the defect of the start is said in English.
  const env = refusalEnvelope(started.failure, {}, 'en');
  if (wantsFrom1Json(process.argv.slice(2))) process.stdout.write(JSON.stringify(env) + '\n');
  else process.stderr.write(renderTextForm(env).stderr || '');
  process.exitCode = env.exit;
} else if (started.main) {
  process.exitCode = runFrom1Cli(process.argv.slice(2));
}
