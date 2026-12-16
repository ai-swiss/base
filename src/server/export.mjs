// The page of the Studio written to a file, with the answers of the calls it makes recorded in it: a page that
// reads no server and writes nothing (program §5.8, The export).

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { getData } from '../core/data.mjs';
import { RefusalError, refusalWithHint } from '../core/envelope.mjs';
import { stateInForce } from '../core/inforce.mjs';
import { cmpBytes } from '../core/order.mjs';
import { loadState } from '../core/sources.mjs';
import { createMcpCore } from './core.mjs';
import { buildExportAudit, buildExportSearchIndex } from './export-audit.mjs';
import { shippedStudioMessages } from './http-helpers.mjs';

/**
 * The calls of `find` the page makes for the full list of the things of a folder, one per kind of the facts, each
 * with a limit no folder reaches: the same calls as `fullListCalls` of ui/studio/src/find-all.js, since a recorded
 * answer is found by its exact call. test/test-studio-units.mjs holds the two lists equal.
 */
export const EXPORT_FIND_CALLS = ['part', 'rule', 'way of working', 'information', 'tool'].map((kind) => ({ kind, limit: 1000000 }));

/**
 * The relations of the call of `facts` that the screens of a thing make, beside the answer of `at`: the same list as
 * `THING_RELATIONS` of ui/studio/src/thing-facts.js. test/test-studio-units.mjs holds the two lists equal.
 */
export const EXPORT_THING_RELATIONS = ['candidate', 'delivered', 'edge', 'example', 'field', 'meta', 'name', 'need', 'not-offered', 'object', 'part', 'ref', 'replaced', 'row', 'uses'];

/**
 * The addresses the page may open: each row of the full list, then each way of working followed only.
 * @param {any[]} findResults @param {any} notOffered @returns {Set<string>}
 */
function addressesToOpen(findResults, notOffered) {
  const rows = findResults.flatMap((res) => memberOf(res, 'rows'));
  // JSON.parse, as these lines are those of a result `facts` gave in this call, from the facts text of its state.
  const lines = memberOf(notOffered, 'lines').map((line) => (typeof line === 'string' ? JSON.parse(line) : line));
  const followed = lines.filter((arr) => arr[0] === 'not-offered');
  return new Set([...rows.map((row) => (Array.isArray(row) ? row[0] : row?.address)).filter(Boolean), ...followed.map((arr) => arr[1])]);
}

/** A list member of the result of a recorded answer; none in a refusal. @param {any} answer @param {string} member */
function memberOf(answer, member) {
  return answer?.structuredContent?.result?.[member] ?? [];
}

/**
 * A function of one argument that asks `fn` once per value of `keyOf` of its argument.
 * @param {(arg: any) => string} keyOf @param {(arg: any) => any} fn
 */
function askedOnce(keyOf, fn) {
  const answers = new Map();
  return (/** @type {any} */ arg) => {
    const key = keyOf(arg);
    if (!answers.has(key)) answers.set(key, fn(arg));
    return answers.get(key);
  };
}

/**
 * The state in force of the folder exported, read once for every call the export records: nothing writes while it
 * runs, and one reading makes one page. The lines and the remarks of its agreed state, which ask git each time they
 * are read, are kept with it by their argument.
 * @param {any} st the state read from the folder's disk
 */
function readOnce(st) {
  const f = /** @type {any} */ (stateInForce(st.rootDir, st, st.facts));
  const K = f.K;
  const pathsKey = (/** @type {Iterable<string> | null | undefined} */ paths) => (paths ? [...paths].sort(cmpBytes).join('\n') : '');
  const held = { ...K, lines: askedOnce((o) => (o?.agreed ? `agreed\n${pathsKey(o.agreed)}` : ''), (o) => K.lines(o)) };
  if (typeof K.remarks === 'function') held.remarks = askedOnce(pathsKey, (paths) => K.remarks(paths));
  return { ...f, K: held };
}

/**
 * The reading of readOnce, or null where the program refuses to read the folder (git found inside it, say): each
 * call then reads it as it would on a server, and its answer is that refusal, recorded like any other.
 * @param {any} st
 */
function heldOrRefused(st) {
  try {
    return readOnce(st);
  } catch (err) {
    if (err instanceof RefusalError) return null;
    throw err;
  }
}

/**
 * Write the exported page to `outPath`; `rawPath` is the path as the call gave it, which a refusal names. Returns the
 * number of things whose texts the page holds: the recorded answers of `at` that give texts, which leave the machine
 * with the file (program §5.8).
 */
export async function exportStudioPage(outPath, opts, rawPath = outPath) {
  const diskState = loadState('disk', {
    standDir: opts.rootDir,
    allowStdin: false,
    allowedRoots: [opts.rootDir],
  });
  const fixedDiskState = { ...diskState, heldInForce: heldOrRefused(diskState) };
  const core = createMcpCore({ ...opts, fixedDiskState });
  /** @type {[string, any, any][]} */
  const recorded = [];

  const recordCall = async (tool, args) => {
    const { result } = await core.callTool(tool, args);
    recorded.push([tool, args, result]);
    return result;
  };

  await recordCall('check', {});
  const findResults = [];
  for (const args of EXPORT_FIND_CALLS) findResults.push(await recordCall('find', { ...args }));
  await recordCall('check', { packages: true });
  // The titles and the list `Delivered to` of the page come from these three relations, recorded in this order,
  // which is the order the page asks them in: a recorded answer is found by the exact call that asked for it.
  await recordCall('facts', { relations: ['delivered', 'field', 'object'] });
  // The ways of working that are followed only, which `find` never lists: the Folder makes their cards from the
  // facts, and each is opened like a thing found.
  const notOffered = await recordCall('facts', { relations: ['not-offered'] });
  // What the screens of a thing show beside the answer of `at`: the facts of the thing, read once.
  await recordCall('facts', { relations: EXPORT_THING_RELATIONS });

  for (const addr of addressesToOpen(findResults, notOffered)) await recordCall('at', { address: addr });

  const rawLang = typeof opts.exportLang === 'string' && opts.exportLang ? opts.exportLang : opts.catalog?.lang || 'en';
  if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(rawLang)) throw new RefusalError('R01', 'form', rawLang);
  const lang = rawLang;
  const searchIndex = buildExportSearchIndex(findResults, recorded);
  const audit = buildExportAudit(fixedDiskState, { packageDir: opts.packageDir, date: opts.exportDate });
  const extraMessages = lang !== 'en' && lang !== 'fr' ? shippedStudioMessages(lang) : null;
  recorded.push(['__export_meta', {}, { lang, searchIndex, audit, ...(extraMessages ? { messages: { [lang]: extraMessages } } : {}) }]);

  const studioHtml = getData('studio.html');
  const localizedHtml = lang === 'en' ? studioHtml : studioHtml.replace('<html lang="en"', `<html lang="${lang}"`);
  const payload = JSON.stringify(recorded).replace(/</g, '\\u003c');
  const replaced = localizedHtml.replace(
    /<script\s+id=["']recorded["']\s+type=["']application\/json["']><\/script>/,
    () => `<script id="recorded" type="application/json">${payload}</script>`
  );
  // A page without the empty placeholder would be written without its calls: a defect of the build, never a page.
  if (replaced === localizedHtml) throw new Error('data/studio.html holds no empty <script id="recorded"> placeholder');
  try {
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, replaced, 'utf8');
  } catch {
    throw refusalWithHint('R04', 'not read', rawPath, 'hint not written');
  }
  return recorded.filter(([tool, , result]) => tool === 'at' && (result?.structuredContent?.result?.texts ?? []).length > 0).length;
}
