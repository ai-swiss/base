// Operation `undo` (program, Part 1, I.5.9). `undo <witness>` returns the disk to the agreed state for the paths that
// a print of `change` (no argument, or `--only`) showed, on the person's yes; what it replaces goes to the undone
// store, whence `change --put` proposes it again. It touches no file outside the named paths and the pages, so work in
// progress is never reverted. `undo --list` prints the undone store, the files of `.proposed/` and the replaced
// manifests; `undo --drop <day>` prints what it would drop and a drop witness, and drops with `--expect`, under
// `kept.lock` and after the finish, as a return does.
//
// The steps of a return, in this order: (1) no witness, R01 `missing`; no agreed state, R05 `no such target`; (2) the
// tests of step 1 of `keep` (the side store, the volume, the names set aside, the root that cannot be written), then
// `kept.lock`, held to the end, then the finish of an interrupted keep; (3) nothing to return: `unchanged`; (4) under
// the lock, the witness computed again on K and the disk as they stand, and the agreed bytes of each named path; (5)
// the placing.

import { lstatSync, readdirSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';

import { MISSING, dropUndoneEntries, lockAgreed, openAgreed, refusalOf, releaseWriteLock, sideStoreOf, testsAgreed, undoAgreed } from '../core/agreed.mjs';
import { witnessTag } from '../core/consent.mjs';
import { RefusalError, refusalWithHint, stateContext } from '../core/envelope.mjs';
import { readOrNull, unlinkSafe } from '../core/fsport.mjs';
import { sha256Hex } from '../core/hash.mjs';
import { factsOfTree } from '../core/inforce.mjs';
import { cmpBytes } from '../core/order.mjs';
import { parseManifest } from '../core/plain.mjs';
import { readDiskTree } from '../core/sources.mjs';
import { undoneByHand, undoneEntries } from '../core/undone.mjs';
import { isProposalWitness, isRetiredWitness, witnessForm, witnessMatches, witnessOf } from '../core/witness.mjs';
import { PROPOSED } from '../core/waiting.mjs';
import { finishWriting, mountedByOuterRoot, partOfPath, readAgain, sameTargets, timeLimitsOf, withFinishedRun } from './keep.mjs';
import { placingLeft, remarkEntries } from './forms/keep.mjs';
import { buildProposal, keepNamed } from './proposal.mjs';

const DROP_WITNESS = witnessForm('d3');
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The plain files under a folder, recursively, as paths relative to it. @param {string} dir */
function filesUnder(dir) {
  const out = [];
  const walk = (/** @type {string} */ rel) => {
    let ents;
    try {
      ents = readdirSync(join(dir, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) out.push(p);
    }
  };
  walk('');
  return out.sort(cmpBytes);
}

/** A date-time of RFC 3339 in UTC to the second (Part 1, I.2), from a time or a date-time a store wrote. */
const toSecond = (/** @type {Date | string} */ t) => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');

/** A file of a store as `--put` takes it: relative to the root where it lies under it, else absolute. */
function putFile(/** @type {string} */ root, /** @type {string} */ abs) {
  const r = relative(root, abs);
  return r !== '' && !r.startsWith('..') && !isAbsolute(r) ? r.split(sep).join('/') : abs;
}

/** What `--list` and `--drop` read: the undone entries, the files by hand, the waiting files, the replaced manifests. */
function stores(/** @type {string} */ root) {
  const { side, plain } = sideStoreOf(root);
  const entries = undoneEntries(side).map((e) => ({ date: e.date, path: e.path, size: e.size, call: ['change', '--put', `${e.path}=${putFile(root, e.file)}`], sha256: e.sha256 }));
  const proposals = [];
  for (const p of filesUnder(join(root, PROPOSED))) {
    if (p === '.gitignore') continue;
    const abs = join(root, PROPOSED, p);
    let st;
    try {
      st = lstatSync(abs);
    } catch {
      continue;
    }
    if (!st.isFile()) continue;
    const bytes = readOrNull(abs);
    if (bytes === null) continue;
    proposals.push({ date: toSecond(st.mtime), path: `${PROPOSED}/${p}`, size: st.size, abs, sha256: sha256Hex(bytes) });
  }
  return { side, plain, entries, byHand: undoneByHand(side), proposals, manifests: plain ? replacedManifests(side) : [] };
}

/**
 * The digest of the manifest a finish still needs: the one the agreement in force replaced, while an intent file of
 * that agreement stands, since the finish reads it to know which bytes the agreement replaced. Null otherwise.
 * @param {string} side
 */
function manifestOfPendingFinish(side) {
  const keptBytes = readOrNull(join(side, 'kept'));
  const kept = keptBytes === null ? null : parseManifest(keptBytes);
  if (!kept || kept.corrupt || !kept.previous || !kept.witness) return null;
  const tag = `${witnessTag(kept.witness)}.`;
  let names;
  try {
    names = readdirSync(join(side, 'pending'));
  } catch {
    return null;
  }
  return names.some((f) => f.startsWith(tag) && !f.endsWith('.tmp')) ? kept.previous : null;
}

/** Modification time of `abs` to the second, or `'-'` when unreadable. @param {string} abs */
function dateOf(abs) {
  try {
    return toSecond(lstatSync(abs).mtime);
  } catch {
    return '-';
  }
}

/** The manifests the one in force replaced, walking `previous` until an object is missing or malformed. */
function replacedManifests(/** @type {string} */ side) {
  const out = [];
  let bytes = readOrNull(join(side, 'kept'));
  for (let n = 0; bytes !== null && n < 100000; n++) {
    const m = parseManifest(bytes);
    if (m.corrupt || !m.previous) break;
    const digest = m.previous;
    const abs = join(side, 'objects', digest);
    bytes = readOrNull(abs);
    if (bytes === null) break;
    const prev = parseManifest(bytes);
    if (prev.corrupt) out.push({ date: dateOf(abs), size: bytes.length, witness: null, digest, files: new Map() });
    else out.push({ date: Number.isNaN(Date.parse(prev.date)) ? dateOf(abs) : toSecond(prev.date), size: bytes.length, witness: prev.witness, digest, files: prev.files });
  }
  return out;
}

/** `undo --list`: it takes no lock and writes nothing. */
function list(/** @type {string} */ root) {
  const s = stores(root);
  return {
    exit: 0,
    result: undoResult({
      entries: s.entries.map(({ date, path, size, call }) => ({ date: toSecond(date), path, size, call })),
      proposals: s.proposals.map(({ date, path, size }) => ({ date, path, size })),
      by_hand: s.byHand,
      manifests: s.manifests.map(({ date, size, witness }) => ({ date, size, witness })),
    }),
  };
}

/** What a drop before `day` takes, and its witness. @param {any} s @param {string} day */
function dropPlan(s, day) {
  const older = (/** @type {string} */ d) => cmpBytes(String(d).slice(0, 10), day) < 0;
  const entries = s.entries.filter((/** @type {any} */ e) => older(e.date));
  const proposals = s.proposals.filter((/** @type {any} */ e) => older(e.date));
  const needed = s.plain ? manifestOfPendingFinish(s.side) : null;
  const manifests = s.manifests.filter((/** @type {any} */ m) => older(String(m.date)) && m.digest !== needed);
  const lines = [
    ...entries.map((/** @type {any} */ e) => `entry ${e.path} ${e.date}`),
    ...proposals.map((/** @type {any} */ e) => `proposal ${e.path} ${e.sha256}`),
    ...manifests.map((/** @type {any} */ m) => `manifest ${m.witness}`),
  ].sort(cmpBytes);
  const text = lines.map((l) => `${l}\n`).join('');
  const witness = witnessOf('d3', text);
  return { entries, proposals, manifests, witness };
}

/** `undo --drop <day> [--expect <drop witness>]`. */
async function drop(/** @type {string} */ root, /** @type {string} */ day, /** @type {string | null} */ expect, /** @type {any} */ timeLimits, /** @type {any} */ onProgress = null) {
  if (!DAY.test(day)) throw new RefusalError('R01', 'form', day);
  if (expect !== null && !DROP_WITNESS.test(expect)) throw new RefusalError('R01', 'form', expect);
  const shown = dropPlan(stores(root), day);
  const would = (/** @type {any} */ plan) => ({
    entries: plan.entries.map((/** @type {any} */ e) => e.path),
    proposals: plan.proposals.map((/** @type {any} */ e) => e.path),
    manifests: plan.manifests.map((/** @type {any} */ m) => m.witness),
    keeps: plan.manifests.length,
  });
  if (expect === null) return { exit: 0, result: undoResult({ witness: shown.witness, would_drop: would(shown) }) };
  // The drop writes: the tests of a writing call, then kept.lock, the finish of an interrupted writing call (which
  // reads the manifests and objects a drop may remove), and the witness computed again under the lock.
  const tests = testsAgreed(root, { timeLimits });
  const refused = refusalOf(tests, root, { readOnly: () => '.' });
  if (refused) throw refused;
  const lock = await lockAgreed(root, { timeLimit: timeLimits.lock, call: 'undo --drop', onProgress });
  let fin = null;
  try {
    fin = await finishWriting(root, timeLimits, { held: true });
    const s = stores(root);
    const plan = dropPlan(s, day);
    if (plan.witness !== expect) throw new RefusalError('R05', 'changed since shown', null);
    const picked = new Set(plan.entries.map((/** @type {any} */ e) => `${e.path}\0${e.date}`));
    let dropped = dropUndoneEntries(root, picked);
    for (const e of plan.proposals) {
      // The bytes the witness names: a text written at this path since the plan was read is not the one shown.
      const now = readOrNull(e.abs);
      if (now !== null && sha256Hex(now) === e.sha256 && unlinkSafe(e.abs)) dropped++;
    }
    dropped += dropManifests(s, plan.manifests);
    const head = remarkEntries(fin.finished ?? null, fin.remarks ?? [], fin.run);
    return { exit: 0, result: undoResult({ witness: plan.witness, dropped }), ...(head.length ? { head } : {}) };
  } catch (err) {
    throw withFinishedRun(err, fin?.run);
  } finally {
    releaseWriteLock(lock);
  }
}

/**
 * Drop replaced manifests, never the one in force, with the objects of paths that no manifest kept names. Returns the
 * number of manifests dropped.
 */
function dropManifests(/** @type {any} */ s, /** @type {any[]} */ chosen) {
  if (!s.plain || chosen.length === 0) return 0;
  const gone = new Set(chosen.map((m) => m.digest));
  const keptBytes = readOrNull(join(s.side, 'kept'));
  const kept = keptBytes === null ? null : parseManifest(keptBytes);
  const named = new Set(kept && !kept.corrupt ? [...kept.files.values()].map((f) => f.sha) : []);
  for (const m of s.manifests) if (!gone.has(m.digest)) for (const f of m.files.values()) named.add(f.sha);
  let n = 0;
  for (const m of chosen) {
    if (removeObject(s.side, m.digest)) n++;
    for (const f of m.files.values()) if (!named.has(f.sha)) removeObject(s.side, f.sha);
  }
  return n;
}

/** Remove an object of the plain store; false where it was gone meanwhile. */
function removeObject(/** @type {string} */ side, /** @type {string} */ digest) {
  return unlinkSafe(join(side, 'objects', digest));
}

/**
 * The bytes of a path on the disk, a harness file under a dot name included: the disk tree holds no dot entry, and
 * the state in force read those files beside it (I.3.1).
 * @param {any} P @param {any} st @param {string} p
 */
const onDisk = (P, st, p) => st.files.get(p) ?? P.inForce.diskDot.get(p) ?? null;

/**
 * The paths a return places, from the proposal of the print: each named path whose bytes on the disk are not its
 * agreed bytes (a page among them: undo writes the pages of the agreed state it returns to).
 * @param {any} P @param {any} st
 */
function shownOf(P, st) {
  const K = P.K;
  const isPage = (/** @type {string} */ p) => P.pages.refresh.includes(p) || P.pages.remove.includes(p) || P.factsD.files.get(p)?.cls === 'view';
  return [...P.named.keys()].filter((p) => {
    if (isPage(p) && !K.holds(p)) return false;
    const agreed = P.inForce.agreed.has(p) || (isPage(p) && K.holds(p)) ? K.bytes(p) : null;
    const d = onDisk(P, st, p);
    return agreed === MISSING || (agreed === null ? d !== null : d === null || !agreed.equals(d));
  }).sort(cmpBytes);
}

/**
 * `undo`: `--list`, `--drop`, or `undo <witness>` with the `--only` of its print.
 * @param {any} stateObj @param {any} args @param {any} ctx
 */
export async function opUndo(stateObj, args, ctx) {
  if (stateObj.sourceKind !== 'disk') throw new RefusalError('R01', 'source', stateObj.ref.raw);
  const root = stateObj.rootDir;
  const timeLimits = timeLimitsOf(ctx.config);
  if (args.list) return list(root);
  if (args.drop) return drop(root, args.drop, args.expect ?? null, timeLimits, ctx.onProgress ?? null);
  const w = args.witness;
  if (w === null || w === undefined) {
    const listed = list(root);
    return { ...listed, next: [{ id: 'unchanged', text: '', call: ['change', '--back'] }] };
  }
  if (isRetiredWitness(w)) throw refusalWithHint('R01', 'retired word', w, 'hint witness v2');
  if (!isProposalWitness(w)) throw new RefusalError('R01', 'form', w);
  // With no agreed state there is nothing to return to: every file on the disk would be removed. An agreed state that
  // cannot be read is told by the tests of the store (an unsafe side store), else by its cause, after them.
  const K0 = openAgreed(root);
  if (K0.state === 'none') throw new RefusalError('R05', 'no such target', 'agreed state');
  const build = (/** @type {any} */ st) => buildProposal({
    root, standDir: ctx.standDir, disk: { files: st.files, other: st.other, dots: st.dots }, diskFacts: st.facts, args: { only: args.only ?? [] },
    readStdin: () => Buffer.alloc(0), config: ctx.config, catalog: ctx.catalog,
  });
  let P = await build(stateObj);

  // Step 2: the tests of keep, then kept.lock until the end, then the finish.
  const shown0 = K0.state === 'agreed' ? shownOf(P, stateObj) : [];
  const tests = testsAgreed(root, { names: shown0, witness: w, timeLimits });
  const refused = refusalOf(tests, root, { readOnly: () => partOfPath(P.inForce.facts, shown0[0] ?? '.') });
  if (refused) throw refused;
  const mounted = mountedByOuterRoot(root, ctx.standDir, stateObj.facts);
  if (mounted) throw mounted;
  if (K0.state === 'unreadable') throw new RefusalError('R03', 'agreed state unreadable', /** @type {any} */ (K0.cause));
  const lock = await lockAgreed(root, { timeLimit: timeLimits.lock, call: 'undo', onProgress: ctx.onProgress ?? null });
  try {
    return await underLock(P, stateObj, w, build, timeLimits, ctx.catalog);
  } finally {
    releaseWriteLock(lock);
  }
}

/** Steps 2 (the finish) to 5 of a return, under kept.lock. */
async function underLock(/** @type {any} */ P0, /** @type {any} */ stateObj, /** @type {string} */ w, /** @type {(st: any) => Promise<any>} */ build, /** @type {any} */ timeLimits, /** @type {any} */ catalog) {
  const root = stateObj.rootDir;
  const fin = await finishWriting(root, timeLimits, { held: true });
  try {
    return await afterFinish(P0, stateObj, w, build, fin, timeLimits, catalog);
  } catch (err) {
    throw withFinishedRun(err, fin.run);
  }
}

/** Steps 3 to 5 of a return, once the finish has run. */
async function afterFinish(/** @type {any} */ P0, /** @type {any} */ stateObj, /** @type {string} */ w, /** @type {(st: any) => Promise<any>} */ build, /** @type {any} */ fin, /** @type {any} */ timeLimits, /** @type {any} */ catalog) {
  const root = stateObj.rootDir;
  const st = fin.touched ? readAgain(stateObj) : stateObj;
  const P = fin.touched ? await build(st) : P0;
  const K = P.K;
  const shown = shownOf(P, st);
  // Step 3: nothing to return. The witness is not computed again.
  if (shown.length === 0) return unchangedUndo(K, w, root, fin);
  // Step 4: under the lock, the witness on K and the disk as they stand, then the agreed bytes of each path.
  if (!witnessMatches(w, P.witness)) throw new RefusalError('R05', 'changed since shown', 'proposal');
  for (const p of shown) if (K.holds(p) && K.bytes(p) === MISSING) throw new RefusalError('R04', 'not read', p);
  // Step 5: the placing. A path it restores and a file it would remove that the disk holds as one entry (a rename by
  // case alone) are one target (I.5.8, One target for two spellings): the entry is compared once, by the bytes the
  // print saw, returned under the spelling of K, and never removed.
  const seenBytes = new Map(shown.map((p) => [p, onDisk(P, st, p)]));
  const respell = sameTargets(root, new Map(shown.map((p) => [p, K.holds(p) ? K.bytes(p) : null])));
  for (const [gone, kept] of respell) seenBytes.set(kept, seenBytes.get(gone) ?? null);
  const out = undoAgreed(root, { seenBytes, base: K.id, witness: w, respell: [...respell], tested: true, timeLimits });
  const refusal = refusalOf(out, root);
  if (refusal) throw refusal;
  return returnAnswer(P, shown.filter((p) => !respell.has(p)), out, { w, root, fin, catalog });
}

/** The answer of a return that placed (I.5.9): its outcome, members, head and the folder as the call leaves it. */
function returnAnswer(/** @type {any} */ P, /** @type {string[]} */ shown, /** @type {any} */ out, /** @type {any} */ { w, root, fin, catalog }) {
  const K = P.K;
  const isPage = (/** @type {string} */ p) => P.factsD.files.get(p)?.cls === 'view' || P.pages.refresh.includes(p) || P.pages.remove.includes(p);
  // The reasons of the layer, mapped to the reasons of Part 1 (I.5.8); a path moved to the undone store is returned.
  const notReturned = placingLeft(out.notPlaced ?? []);
  const left = new Set(notReturned.map((n) => n.path));
  const outcome = out.kind === 'returned; not returned' && notReturned.length === 0 ? 'returned' : out.kind;
  const pages = shown.filter((p) => isPage(p) && !left.has(p));
  return {
    exit: outcome === 'returned' ? 0 : 1,
    result: undoResult({
      outcome,
      witness: w,
      returned: shown.filter((p) => !isPage(p) && K.holds(p)).sort(cmpBytes),
      removed: shown.filter((p) => !isPage(p) && !K.holds(p)).sort(cmpBytes),
      not_returned: notReturned,
      pages: { refreshed: pages.length, removed: 0, replaced: pages.filter((p) => P.pages.edited.includes(p)), not_written: P.pages.not_written, not_committed: 0 },
    }),
    head: remarkEntries(fin.finished ?? out.finished ?? null, [...(fin.remarks ?? []), ...(out.remarks ?? [])], fin.run),
    // The envelope describes the folder as this call leaves it (Part 1, I.4.1).
    leaves: stateContext({ sourceKind: 'disk', facts: factsOfTree(readDiskTree(root, 'disk')) }, catalog),
  };
}

/**
 * The result of `undo`, every member of its table in the order of the table (I.5.9), each `null` or empty where it does
 * not apply.
 * @param {Record<string, any>} o
 */
function undoResult(o) {
  return {
    outcome: o.outcome ?? null, witness: o.witness ?? null, returned: o.returned ?? [], removed: o.removed ?? [], not_returned: o.not_returned ?? [],
    pages: o.pages ?? null, dropped: o.dropped ?? 0, entries: o.entries ?? null, proposals: o.proposals ?? null, by_hand: o.by_hand ?? null,
    manifests: o.manifests ?? null, would_drop: o.would_drop ?? null,
  };
}

/** The outcome `unchanged` of a return; where the witness names a kept change, the call that takes it back. */
function unchangedUndo(/** @type {any} */ K, /** @type {string} */ w, /** @type {string} */ root, /** @type {any} */ fin) {
  let next = [];
  try {
    keepNamed(K, w);
    // The witness names a kept change: next-lines.mjs says how to take it back, with this call.
    next = [{ id: 'unchanged', text: '', call: ['change', '--back', w] }];
  } catch { /* no keep carries it */ }
  const result = undoResult({ outcome: 'unchanged', witness: w, dropped: 0 });
  const head = remarkEntries(fin?.finished ?? null, fin?.remarks ?? [], fin?.run);
  return { exit: 0, result, next, ...(head.length ? { head } : {}) };
}
