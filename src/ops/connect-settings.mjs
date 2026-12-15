// `base connect <harness> --settings [--set <capability>=<level>]...` (program 2.13): drafts the settings files of a
// harness from the profile of suite-interface/harness-profile.tsv and the table data/harness-drafts.tsv, says one
// sentence per capability, and proposes the files through `change`, as every text: each draft waits under
// `.proposed/<file>.txt`, and `keep` writes it on the person's yes. A file the program may not write (outside the
// folder, commented, of another form) is printed for the person and never written. Nothing is fetched: the day and
// the source of the rows used are printed, so that a newer harness can be compared with its documentation.

import { join, relative } from 'node:path';
import { NOT_REGULAR } from '../core/consent.mjs';
import { RefusalError, refusalWithHint } from '../core/envelope.mjs';
import { DiskPort } from '../core/fsport.mjs';
import { fillMessage } from '../core/messages.mjs';
import { fileCauses } from '../core/settings/causes.mjs';
import { LEVELS, settingsRegisters } from '../core/settings/registers.mjs';
import { PROPOSED, writeWaiting } from '../core/waiting.mjs';
import { opChange } from './change.mjs';
import { UNREADABLE, chosenLevels, draftFiles, draftHarness, draftHarnessList, draftRows, oldestRow, usedRows } from './settings-draft.mjs';

// The reasons a text cannot wait that are causes of R05; any other answer of the system is a folder it cannot write.
const WAIT_CAUSES = new Set(['link on the path', 'unsafe kept state']);
/** The guide page that says how to check the mapping against a newer harness, or map an unknown one. */
const GUIDE_PAGE = 'guide/verify/set-up-a-harness/SKILL.md';

/**
 * The levels asked by `--set`, by capability. A word of another form, a capability or a level outside the profile, is
 * R01 `form`; one capability asked twice is R01 `twice`.
 * @param {string[]} specs
 * @returns {Map<string, string>}
 */
function askedLevels(specs) {
  const capabilities = new Set(settingsRegisters().profile.map((c) => c.capability));
  /** @type {Map<string, string>} */
  const asked = new Map();
  for (const spec of specs) {
    const eq = spec.indexOf('=');
    const cap = spec.slice(0, eq);
    const level = spec.slice(eq + 1);
    if (eq < 0 || !capabilities.has(cap) || !LEVELS.includes(/** @type {any} */ (level))) {
      throw refusalWithHint('R01', 'form', `set: ${spec}`, 'hint connect settings set', { capabilities: [...capabilities].join(', '), levels: LEVELS.join(', ') });
    }
    if (asked.has(cap)) throw new RefusalError('R01', 'twice', `set ${cap}`);
    asked.set(cap, level);
  }
  return asked;
}

/**
 * The bytes a file of the folder holds, null where none stands, UNREADABLE where one stands that is no regular file
 * reached without a link.
 * @param {string} root @param {string} file @returns {Buffer | null | typeof UNREADABLE}
 */
function onDisk(root, file) {
  const port = new DiskPort(root);
  if (port.unsafePath(file) !== null) return UNREADABLE;
  if (!port.exists(file)) return null;
  const b = port.read(file);
  return b === null || b === NOT_REGULAR ? UNREADABLE : Buffer.from(b);
}

/** The bytes a file holds, for what a draft keeps: none where it cannot be read. @param {string} root @param {string} file */
const bytesOf = (root, file) => {
  const b = onDisk(root, file);
  return b === UNREADABLE ? null : b;
};

/**
 * The lines of the print that come before the print of `change`, in the language of the call: the harness, its files
 * and the day of the rows used; one sentence per capability; those one of its files holds and another cannot, under
 * the files of each; those no file of the harness can express; its own notes; the
 * texts to add by hand; and where to compare with a newer harness.
 * @param {any} catalog @param {string} harness @param {any[]} settings @param {any[]} snippets @param {any} verified
 * @param {string[]} files
 */
function settingsText(catalog, harness, settings, snippets, verified, files) {
  const get = (/** @type {string} */ key, values = {}) => fillMessage(catalog.get(key), values);
  const out = [get('hint connect settings head', { harness, files: files.join(', ') || '-', date: verified?.date ?? '-' })];
  for (const s of settings.filter((x) => x.expressed === 'yes' || x.expressed === 'by default')) out.push(`  ${s.line}`);
  // A level one file holds and another cannot: under one heading per pair of file lists, so that the print says what
  // each file enforces.
  /** @type {Map<string, string[]>} */
  const split = new Map();
  for (const s of settings.filter((x) => x.expressed === 'partly')) {
    const names = (/** @type {boolean} */ holds) => s.files.filter((/** @type {any} */ f) => (f.expressed !== 'no') === holds).map((/** @type {any} */ f) => f.file).join(', ');
    const heading = get('hint connect settings partly', { held: names(true), missing: names(false) });
    split.set(heading, [...(split.get(heading) ?? []), `  ${s.line}`]);
  }
  for (const [heading, lines] of split) out.push(heading, ...lines);
  const unexpressed = settings.filter((x) => x.expressed === 'no');
  if (unexpressed.length > 0) {
    out.push(get('hint connect settings not expressed', { harness }));
    for (const s of unexpressed) out.push(`  ${s.line}`);
  }
  out.push(get(`hint connect settings note ${harness}`));
  for (const s of snippets) {
    out.push(get('hint connect settings by hand', { file: s.file }));
    out.push(...s.text.trimEnd().split('\n').map((/** @type {string} */ l) => `  ${l}`));
  }
  out.push(get('hint connect settings newer', { date: verified?.date ?? '-', page: GUIDE_PAGE }));
  return out;
}

/**
 * `connect <harness> --settings`.
 * @param {any} stateObj @param {{ harness: string, set: string[] }} args @param {any} ctx
 */
export async function opConnectSettings(stateObj, args, ctx) {
  const harness = draftHarness(args.harness);
  if (harness === null) throw refusalWithHint('R01', 'form', `harness: ${args.harness}`, 'hint connect settings harness', { harnesses: draftHarnessList(), page: GUIDE_PAGE });
  const asked = askedLevels(args.set);
  const chosen = chosenLevels(harness, asked);
  const rows = usedRows(harness, chosen);
  const root = stateObj.rootDir;
  const drafted = draftFiles(rows, (file) => onDisk(root, file));
  const catalog = ctx.catalog;
  const settings = chosen.map((c) => ({ capability: c.capability, level: c.level, class: c.cls, expressed: c.expressed, files: c.files, line: catalog.get(`setting ${c.capability} ${c.level}`) }));
  const snippets = drafted.flatMap((d) => ('snippet' in d ? [{ file: d.file, text: d.snippet }] : []));
  const writes = drafted.flatMap((d) => ('bytes' in d ? [d] : []));
  // What a file already held that the draft leaves in place and that lets something happen without the person's yes.
  const kept = writes.flatMap((d) => {
    const now = bytesOf(root, d.file);
    if (now === null) return [];
    const after = new Set(fileCauses(d.file, d.bytes).map((c) => `${c.cause}\0${c.detail}`));
    return fileCauses(d.file, now).filter((c) => after.has(`${c.cause}\0${c.detail}`));
  });
  const verified = oldestRow(rows.length > 0 ? rows : draftRows().filter((r) => r.harness === harness));
  const text = settingsText(catalog, harness, settings, snippets, verified, [...new Set(rows.map((r) => r.file))]);
  const extra = { settings, kept, verified, snippets, settings_lines: text };
  if (writes.length === 0) return { exit: 0, result: { host: harness, written: false, notice: catalog.get('hint connect nothing'), ...extra } };
  // Each draft waits under .proposed/ as the text a `--put` names, so that the call of the keep can be typed again.
  const put = writes.map((d) => {
    const rel = `${d.file}.txt`;
    const left = writeWaiting(root, rel, d.bytes);
    if (left !== null) throw new RefusalError('R05', WAIT_CAUSES.has(left.reason) ? left.reason : 'read-only', left.at ?? `${PROPOSED}/${rel}`);
    return `${d.file}=${relative(ctx.standDir ?? root, join(root, PROPOSED, ...rel.split('/'))).split('\\').join('/')}`;
  });
  const out = await opChange(stateObj, { put }, { ...ctx, edits_file: undefined });
  if (out.result && typeof out.result === 'object') Object.assign(out.result, extra);
  return out;
}
