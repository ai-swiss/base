// Operation `keep <witness>` (program, Part 1, I.5.8): the yes to the exact text a print of `change` showed. It takes
// the arguments of that `change`, builds D' by the same function, and agrees and places the named paths only when the
// witness it computes is the one given. Four outcomes: `kept`, `unchanged`, `placed, not agreed` and `kept; not
// placed`. A refusal leaves the disk and the agreed state as they were (consent law 8), but for the finish of an
// interrupted keep, which comes first and stands.
//
// The steps, in this order: (1) the door and the store: the side store is safe, the volume keeps links, no name set
// aside is too long, the root can be written (R05 `read-only` names whom to send the proposal to); (2) the finish of
// an interrupted keep, with no yes; (3) the replay; (4) the witness, on K and the disk as the finish left them; (5) the
// disk; (6) the ratchet, then the causes of the binding; (7) the agreement; (8) the placing. A first meeting whose
// print names no path makes none of the tests of (1) and no finish: it compares the witness and writes the line of
// the user record alone. The layer under consent (src/core/consent.mjs) does the writing.

import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { readRegularBytes } from '../core/fsport.mjs';

import { acknowledgeMeeting, finishAgreed, keepAgreed, MISSING, openAgreed, refusalOf, testsAgreed, waitForAgreedLock, witnessDigests } from '../core/agreed.mjs';
import { findKeptEarlier, keptSince } from '../core/agreements.mjs';
import { casePairs } from '../core/consent.mjs';
import { RefusalError, refusalWithHint, stateContext } from '../core/envelope.mjs';
import { rmdirSafe, sameEntry, unlinkSafe } from '../core/fsport.mjs';
import { resolveRealpath } from '../core/paths.mjs';
import { factsOfTree } from '../core/inforce.mjs';
import { readDiskTree } from '../core/sources.mjs';
import { setAsideStoreCopy } from '../core/sync-store.mjs';
import { finishRun } from '../core/wrote.mjs';
import { isProposalWitness, isRetiredWitness, sideMoved, witnessMatches } from '../core/witness.mjs';
import { cmpBytes } from '../core/order.mjs';
import { placingLeft, remarkEntries } from './forms/keep.mjs';
import { agreedHistory, buildProposal, keepNamed, pathsDiffering, refusalOfPrint, sameBytes } from './proposal.mjs';
import { notThroughServer } from './server-door.mjs';

/**
 * Step 3: the witness is that of the last agreement, that agreement changed a path, and every path it changed and that
 * K holds stands on the disk with its agreed bytes. Nothing is read beyond K and those paths. An agreement that changed
 * no path (pages placed alone, whose digests K held already) is no replay here: step 7 compares its named paths with K,
 * and answers `unchanged` where nothing is to be placed.
 * @param {any} K @param {string} witness
 */
function isReplay(K, witness) {
  if (K.state !== 'agreed' || K.witness !== witness) return false;
  let changed;
  try {
    const { wrote, replaced } = keepNamed(K, witness);
    changed = pathsDiffering(replaced.files, wrote.files).filter((p) => K.holds(p));
  } catch {
    changed = [...K.files.keys()];
  }
  if (changed.length === 0) return false;
  // K.differing gives every path of K that differs on the disk: work in progress on another path is no concern of
  // the replay, which looks at the paths of the agreement only.
  const ofAgreement = new Set(changed);
  return K.differing(changed).filter((/** @type {string} */ p) => ofAgreement.has(p)).length === 0;
}

/**
 * What differs when a witness is not the one computed now (step 4), by `sideMoved` of the witness: the states of the
 * history are tried newest first, each with the paths of D' as it is now; the history is read in one call of its
 * binding, and its digests only as far as the first state that answers.
 * @param {any} P @param {string} given
 */
function whatDiffers(P, given, preloadedStates = null) {
  const K = P.K;
  if (K.state !== 'agreed') return 'proposal';
  const digests = witnessDigests(K);
  const states = preloadedStates ?? agreedHistory(K).states;
  // A path agreed before is in the lines of that state where it is in force now, or where K no longer holds it.
  const ofState = (/** @type {any} */ s) => {
    const paths = [...s.files.keys()].filter((p) => P.inForce.agreed.has(p) || !K.holds(p));
    const d = digests.agreed(paths, s.files);
    return paths.map((p) => /** @type {[string, string]} */ ([p, d.get(p)]));
  };
  const earlier = function* () {
    for (const s of states.slice(1)) yield ofState(s);
  };
  return sideMoved(given, P.proposedEntries, earlier());
}

/** The disk as a writing call reads it again, after its finish placed or resolved a file. @param {any} st */
export function readAgain(st) {
  const tree = readDiskTree(st.rootDir, 'disk');
  return { ...st, files: tree.files, other: tree.other, dots: tree.dots, facts: factsOfTree(tree) };
}

/**
 * The part of a path: the longest part address of the facts that is a folder above it, else the root `.`.
 * @param {any} facts @param {string} p
 */
export function partOfPath(facts, p) {
  let best = '.';
  for (const a of facts.parts.keys()) if (a !== '.' && p.startsWith(`${a}/`) && a.length > best.length) best = a;
  return best;
}

/**
 * What a keep agrees or places: each named path whose bytes in D' are not its agreed bytes or its bytes on the disk,
 * or that K does not hold yet.
 * @param {any} P @param {any} st
 */
function toKeepOf(P, st) {
  const K = P.K;
  const agreedBytes = (/** @type {string} */ p) => {
    if (!P.inForce.agreed.has(p)) return null;
    const b = K.bytes(p);
    return b === MISSING ? null : b;
  };
  // The disk P was built on (st), a harness file under a dot name included (the tree of the disk holds none).
  const onDisk = (/** @type {string} */ p) => st.files.get(p) ?? P.onDisk(p);
  return { agreedBytes, onDisk, toKeep: new Map([...P.named].filter(([p, b]) => !sameBytes(b, agreedBytes(p)) || !sameBytes(b, onDisk(p)) || !(K.state === 'agreed' && K.holds(p)))) };
}

/**
 * The replay of step 3 before the arguments are read: the witness of the agreement in force whose paths stand. `deep`,
 * asked once the arguments could not be read, also answers a witness an earlier agreement carries. A witness whose
 * arguments can be read is compared first (step 4): a proposal shown now may carry the witness of an older agreement.
 */
async function earlyReplayOf(/** @type {string} */ root, /** @type {any} */ stateObj, /** @type {string} */ w, /** @type {any} */ timeLimits, /** @type {string | undefined} */ standDir, /** @type {boolean} */ deep) {
  /** @type {any} */
  const K0 = openAgreed(root);
  if (K0.state !== 'agreed') return { replay: null, truncated: false, searched: 0 };
  if (K0.witness === w && isReplay(K0, w)) {
    return { replay: await replayed(root, stateObj, w, timeLimits, standDir, { date: K0.date ?? K0.committed ?? null, agreements_since: 0 }), truncated: false, searched: 1 };
  }
  if (!deep) return { replay: null, truncated: false, searched: 0 };
  const earlier = findKeptEarlier(root, w, { K: K0 });
  if (!earlier.found) return { replay: null, truncated: earlier.truncated, searched: earlier.searched };
  if (earlier.agreements_since === 0 && !isReplay(K0, w)) return { replay: null, truncated: false, searched: earlier.searched };
  return { replay: await replayed(root, stateObj, w, timeLimits, standDir, earlier), truncated: false, searched: earlier.searched };
}

/** Attach bounded-search truncation notice to an error when a witness was not found in the bounded window (X114, B7). */
function withBoundedNotice(/** @type {any} */ err, /** @type {number} */ searched) {
  if (err instanceof RefusalError) {
    const baseArg = err.argument ? `${err.argument}; ` : '';
    return new RefusalError(err.code, err.refusalCause, `${baseArg}not found among the last ${searched} agreements`);
  }
  return err;
}

/** Resolve `--edits` text lazily, falling back to deep replay check if the source file disappeared after keep (X114). */
async function resolveEditsOrReplay(/** @type {string} */ root, /** @type {any} */ stateObj, /** @type {any} */ args, /** @type {any} */ ctx, /** @type {any} */ timeLimits) {
  if (!ctx.readEditsText) return { args, replay: null };
  try {
    return { args: { ...args, edits: ctx.readEditsText() }, replay: null };
  } catch (err) {
    const deep = await earlyReplayOf(root, stateObj, args.witness, timeLimits, ctx.standDir, true);
    if (deep.replay) return { args, replay: deep.replay };
    throw deep.truncated ? withBoundedNotice(err, deep.searched) : err;
  }
}

/**
 * `keep --set-aside <name>`: moves a conflict copy out of the side store with no print.
 * It is a person's, at a terminal: a server refuses it, so no model removes a store file.
 */
async function handleKeepSpecial(/** @type {string} */ root, /** @type {any} */ args, /** @type {any} */ ctx) {
  if (ctx.door && args.set_aside) throw new RefusalError('R05', 'not through the server', '--set-aside');
  if (args.set_aside) {
    const res = setAsideStoreCopy(root, args.set_aside);
    if (!res.moved) throw new RefusalError('R05', 'no such target', `${args.set_aside}: ${res.reason}`);
    return answer('set aside', null, args.set_aside, {});
  }
  return null;
}

/** Build proposal silently before finish, letting only R01 word faults throw immediately. */
async function tryInitialBuild(/** @type {(st: any) => Promise<any>} */ build, /** @type {any} */ stateObj) {
  try { return await build(stateObj); } catch (err) {
    if (!(err instanceof RefusalError) || err.code === 'R01') throw err;
    return null;
  }
}

/** Validate proposal witness argument of `keep`. @param {unknown} w */
function requireKeepWitness(w) {
  if (w === null || w === undefined) throw new RefusalError('R01', 'missing', 'witness');
  if (!isProposalWitness(/** @type {string} */ (w))) throw new RefusalError('R01', 'form', /** @type {string} */ (w));
  return /** @type {string} */ (w);
}

/**
 * `keep <witness>` with the arguments of its `change`, or `--set-aside <name>`.
 * @param {any} stateObj the disk as the program read it
 * @param {any} args
 * @param {any} ctx `{ catalog, config, standDir, readStdin, allowFetch }`
 */
/** @param {any} stateObj @param {any} args @param {any} ctx */
export async function opKeep(stateObj, args, ctx) {
  if (stateObj.sourceKind !== 'disk') throw new RefusalError('R01', 'source', stateObj.ref.raw);
  const root = stateObj.rootDir;
  const special = await handleKeepSpecial(root, args, ctx);
  if (special) return special;
  if (isRetiredWitness(args.witness)) throw refusalWithHint('R01', 'retired word', args.witness, 'hint witness v2');
  const w = requireKeepWitness(args.witness);
  const timeLimits = timeLimitsOf(ctx.config);
  const early = await earlyReplayOf(root, stateObj, w, timeLimits, ctx.standDir, false);
  if (early.replay) return early.replay;
  const { args: resolvedArgs, replay } = await resolveEditsOrReplay(root, stateObj, args, ctx, timeLimits);
  if (replay) return replay;
  const build = builder(root, resolvedArgs, ctx);
  const P = await tryInitialBuild(build, stateObj);
  if (P && P.caseLine === 'first meeting' && toKeepOf(P, stateObj).toKeep.size === 0) {
    if (!witnessMatches(w, P.witness)) throw new RefusalError('R05', 'changed since shown', whatDiffers(P, w));
    return answer('kept', null, w, { remarks: acknowledgeMeeting(root, P.K) });
  }
  try {
    return await testedKeep(P, stateObj, w, build, { timeLimits, catalog: ctx.catalog, standDir: ctx.standDir, args: resolvedArgs, door: ctx.door, onProgress: ctx.onProgress ?? null });
  } catch (err) {
    if ((P?.K ?? openAgreed(root)).state !== 'agreed') dropEmptySideStore(root);
    throw err;
  }
}

/**
 * The paths a call names by its arguments (`--put`, `--edit`, `--only`), for the tests of step 1 where D' could not be
 * built before the finish.
 * @param {any} args
 */
function argumentPaths(args) {
  const put = (args.put ?? []).map((/** @type {string} */ spec) => (spec.includes('=') ? spec.slice(0, spec.indexOf('=')) : spec));
  return [...new Set([...put, ...(args.edit ?? []), ...(args.only ?? [])])].sort(cmpBytes);
}

/**
 * R05 `mounted by an outer root` (I.5.8, step 1): with no git, the folder the call names lies at or below a package
 * that the root mounts; the argument is that root. Null otherwise.
 * @param {string} root @param {string | undefined} standDir @param {any} facts the facts of the disk
 */
export function mountedByOuterRoot(root, standDir, facts) {
  if (!standDir || openAgreed(root).binding === 'git') return null;
  const at = relative(resolveRealpath(root), resolveRealpath(standDir)).split(sep).join('/');
  if (at === '' || at.startsWith('..')) return null;
  const inside = [...(facts?.packageRoots ?? [])].some((pkg) => at === pkg || at.startsWith(`${pkg}/`));
  return inside ? new RefusalError('R05', 'mounted by an outer root', /** @type {any} */ (resolveRealpath(root))) : null;
}

/** Steps 1 to 3 of a keep whose witness is already agreed: the tests, the finish, then `unchanged`. */
async function replayed(/** @type {string} */ root, /** @type {any} */ stateObj, /** @type {string} */ w, /** @type {any} */ timeLimits, /** @type {string | undefined} */ standDir, /** @type {any} */ earlier = null, /** @type {any} */ onProgress = null) {
  const refused = refusalOf(testsAgreed(root, { names: [], witness: w, timeLimits }), root, { readOnly: () => '.' });
  if (refused) throw refused;
  const mounted = mountedByOuterRoot(root, standDir, stateObj.facts);
  if (mounted) throw mounted;
  await waitForAgreedLock(root, { timeLimit: timeLimits.lock, onProgress });
  const fin = await finishWriting(root, timeLimits);
  const keptEarlier = earlier ? { date: earlier.date, agreements_since: earlier.agreements_since } : null;
  return unchanged(w, fin, keptEarlier);
}

/**
 * Step 2 of a writing call (I.5.8, I.6.5): the finish of a run whose return the program did not make (wrote.mjs), then
 * of an interrupted keep. The finish of a run changes the disk, so the call reads it again (`touched`); `run` holds
 * what it finished, which the answer says. `held`: the caller holds `kept.lock`.
 * @param {string} root @param {any} timeLimits @param {{ held?: boolean }} [opts]
 */
export async function finishWriting(root, timeLimits, { held = false } = {}) {
  const run = await finishRun(root, { timeLimits, held });
  const fin = finishAgreed(root, { tested: true, timeLimits });
  return run ? { ...fin, touched: true, run } : fin;
}

/**
 * A refusal of a writing call that finished a run says so in its head, as its answer would.
 * @param {unknown} err @param {{ tool: string, rows: unknown[] } | null | undefined} run
 */
export function withFinishedRun(err, run) {
  if (run && err instanceof RefusalError) /** @type {any} */ (err).head = [...(/** @type {any} */ (err).head ?? []), ...remarkEntries(null, [], run)];
  return err;
}

/** The time limits of a writing call, from the configuration. @param {any} config */
export function timeLimitsOf(config) {
  return { lock: config?.lock_time_limit ?? 10, rename: config?.rename_time_limit ?? 10 };
}

/**
 * The proposal of the arguments on a state of the disk. Standard input is read once: the proposal is built again
 * after the finish, on the disk as the finish left it.
 * @param {string} root @param {any} args @param {any} ctx
 */
function builder(root, args, ctx) {
  let stdin = /** @type {Buffer | null} */ (null);
  const readStdin = () => (stdin ??= ctx.readStdin ? ctx.readStdin() : Buffer.alloc(0));
  return (/** @type {any} */ st) => buildProposal({
    root, standDir: ctx.standDir, disk: { files: st.files, other: st.other, dots: st.dots }, diskFacts: st.facts, args, readStdin,
    config: ctx.config, catalog: ctx.catalog, allowFetch: ctx.allowFetch !== false, editsFile: ctx.edits_file,
    ...(ctx.readPut ? { readPut: ctx.readPut } : {}),
  });
}

/**
 * R05 `not through the server` (CONCEPTION 4.2): on a server, the first named path it leaves to a terminal.
 * @param {any} P @param {Map<string, Buffer>} files the files of the disk
 */
function doorRefusal(P, files) {
  // The disk the door compares with holds the harness files under a dot name too, which the disk tree leaves out.
  const outside = notThroughServer(P, new Map([...files, ...P.inForce.diskDot]));
  return outside === null ? null : new RefusalError('R05', 'not through the server', outside);
}

/**
 * Step 1, the door and the store: on a server, a path it does not write; the tests of the layer (the side store, the
 * volume, the names set aside, the root that cannot be written), then a folder that an outer root mounts. The names
 * are those of D', or those of the arguments where D' could not be built before the finish.
 * @param {any} P0 @param {any} stateObj @param {string} w @param {any} opts
 */
function doorAndStore(P0, stateObj, w, { timeLimits, standDir, args, door }) {
  const root = stateObj.rootDir;
  const outside = door && P0 ? doorRefusal(P0, stateObj.files) : null;
  if (outside) throw outside;
  const names = P0 ? [...P0.named.keys()].sort(cmpBytes) : argumentPaths(args);
  const facts = P0 ? P0.inForce.facts : stateObj.facts;
  const refused = refusalOf(testsAgreed(root, { names, witness: w, timeLimits }), root, { readOnly: () => partOfPath(facts, names[0] ?? '.') });
  if (refused) throw refused;
  const mounted = mountedByOuterRoot(root, standDir, stateObj.facts);
  if (mounted) throw mounted;
}

/**
 * Step 3, the replay, after the finish: `unchanged` where the agreement in force carries the witness and its paths
 * stand placed; `kept; not placed` where its finish left a path blocked by another program or behind a link (its
 * intent stays); else null, and the keep goes on.
 * @param {string} root @param {string} w @param {any} fin
 */
function replayOf(root, w, fin) {
  const K = openAgreed(root);
  if (isReplay(K, w)) return unchanged(w, fin);
  if (K.state !== 'agreed' || K.witness !== w) return null;
  const left = placingLeft(fin.notPlaced ?? []).filter((n) => n.reason !== 'changed during keep');
  return left.length > 0 ? answer('kept; not placed', null, w, { notPlaced: left, remarks: fin.remarks ?? [], finishedRun: fin.run }) : null;
}

/** Build proposal after finish, falling back to deep bounded replay on R04 `not read` (X114, B7). */
async function buildOrDeepReplay(/** @type {any} */ P0, /** @type {any} */ fin, /** @type {any} */ st, /** @type {(st: any) => Promise<any>} */ build, /** @type {any} */ ctx) {
  if (!fin.touched && P0) return { P: P0, replay: null };
  try {
    return { P: await build(st), replay: null };
  } catch (err) {
    if (err instanceof RefusalError && err.code === 'R04' && err.refusalCause === 'not read') {
      const deep = await earlyReplayOf(st.rootDir, st, ctx.w, ctx.timeLimits, ctx.standDir, true);
      if (deep.replay) return { P: null, replay: deep.replay };
      if (deep.truncated) throw withBoundedNotice(err, deep.searched);
    }
    throw err;
  }
}

/**
 * Step 4: a witness that is not the one computed now is refused, whatever agreement of the history carries it; the
 * argument says whether the agreed state or the proposal moved.
 */
function requireWitness(/** @type {any} */ P, /** @type {string} */ w) {
  if (witnessMatches(w, P.witness)) return;
  const states = P.K.state === 'agreed' ? agreedHistory(P.K).states : null;
  const err = new RefusalError('R05', 'changed since shown', whatDiffers(P, w, states));
  throw states !== null && states.length > 200 ? withBoundedNotice(err, 200) : err;
}

/** Enforce steps 5 and 6 (disk, staged index, ignored paths, ratchet, unreadable git) before agreeing. */
function checkPreAgree(/** @type {any} */ P, /** @type {any} */ st) {
  if (P.alsoChanged.length > 0) throw new RefusalError('R05', 'also changed on the disk', P.alsoChanged[0]);
  const toKeep = toKeepOf(P, st).toKeep;
  const staged = P.K.staged ? P.K.staged(toKeep) : null;
  if (staged !== null) throw new RefusalError('R05', 'also changed on the disk', staged);
  const ignored = P.K.ignored ? P.K.ignored(toKeep) : null;
  if (ignored !== null) throw new RefusalError('R05', 'ignored by git', ignored);
  const ratchet = refusalOfPrint(P);
  if (ratchet) throw ratchet;
  if (P.K.state === 'unreadable' && P.K.binding === 'git') throw new RefusalError('R04', 'not read', P.K.cause);
}

/**
 * Steps 1 to 6, then the agreement and the placing. `P0` is D' built before the finish, or null where a source declined
 * it: it is built again after the finish, and declines then if it still does.
 */
async function testedKeep(/** @type {any} */ P0, /** @type {any} */ stateObj, /** @type {string} */ w, /** @type {(st: any) => Promise<any>} */ build, /** @type {any} */ { timeLimits, catalog, standDir, args, door, onProgress = null }) {
  const root = stateObj.rootDir;
  // A lock held by a tool's run, an undo or a return is waited for here, without holding the program: the steps below
  // wait synchronously, for the short time of a compare and rename.
  await waitForAgreedLock(root, { timeLimit: timeLimits.lock, onProgress });
  // Step 1, the door and the store; step 2, the finish.
  doorAndStore(P0, stateObj, w, { timeLimits, standDir, args, door });
  const fin = await finishWriting(root, timeLimits);
  try {
    return await afterFinish(P0, stateObj, w, build, fin, { timeLimits, catalog, standDir, door });
  } catch (err) {
    throw withFinishedRun(err, fin.run);
  }
}

/** Steps 3 to 8 of a keep, once the finish has run. */
async function afterFinish(/** @type {any} */ P0, /** @type {any} */ stateObj, /** @type {string} */ w, /** @type {(st: any) => Promise<any>} */ build, /** @type {any} */ fin, /** @type {any} */ { timeLimits, catalog, standDir, door }) {
  const root = stateObj.rootDir;
  const st = fin.touched ? readAgain(stateObj) : stateObj;
  const replay = replayOf(root, w, fin);
  if (replay) return replay;

  const built = await buildOrDeepReplay(P0, fin, st, build, { w, timeLimits, standDir });
  if (built.replay) return built.replay;
  const P = built.P;
  const outside = door && P !== P0 ? doorRefusal(P, st.files) : null;
  if (outside) throw outside;
  requireWitness(P, w);
  checkPreAgree(P, st);
  return agreeAndPlace(P, st, w, fin, timeLimits, catalog);
}

/**
 * The bytes the print compared with, by path: where the disk holds bytes that are not agreed and that the print read
 * as in force (a file that binds nothing, a page, any file before the first agreement), the layer under consent takes
 * them as the bytes it replaces; a page edited by hand goes to the undone store (I.8).
 * @param {any} P @param {Map<string, Buffer | null>} toKeep @param {(p: string) => Buffer | null} onDisk @param {(p: string) => Buffer | null} agreedBytes
 */
function exemptOf(P, toKeep, onDisk, agreedBytes) {
  const exempt = new Map();
  for (const p of toKeep.keys()) {
    const d = onDisk(p);
    const page = P.pages.refresh.includes(p) || P.pages.remove.includes(p);
    // A page removed on the disk is exempt too (I.8): the placing writes it where nothing stands.
    if (d === null) {
      if (page) exempt.set(p, { bytes: null, hand: false });
      continue;
    }
    if (sameBytes(d, agreedBytes(p))) continue;
    if (sameBytes(d, P.inE(p)) || page) {
      exempt.set(p, { bytes: d, hand: P.pages.edited.includes(p) });
    }
  }
  return exempt;
}

/** The files of `.proposed/` this call read, removed once their text is agreed and while they hold the bytes read. */
function removeProposalFiles(/** @type {string} */ root, /** @type {Map<string, Buffer>} */ files) {
  let removed = 0;
  for (const [rel, bytes] of files) {
    try {
      if (readRegularBytes(join(root, rel)).equals(bytes) && unlinkSafe(join(root, rel))) removed++;
    } catch { /* gone meanwhile: nothing to remove */ }
  }
  return removed;
}

/**
 * The refusal of `keepAgreed`, thrown; but where the compare and swap was lost to the same keep made by another call
 * since `base`, the answer is `unchanged`. An older agreement that carries the witness is no such keep.
 */
function resolveKeepRefusal(/** @type {any} */ out, /** @type {string} */ root, /** @type {string} */ w, /** @type {any} */ fin, /** @type {string} */ base) {
  const refusal = refusalOf(out, root);
  if (!refusal) return null;
  if (out.cause === 'changed since shown') {
    const won = keptSince(root, w, base);
    if (won) return unchanged(w, fin, won);
  }
  throw refusal;
}

/** Steps 7 and 8, by the layer under consent; then what a kept change leaves to remove. */
async function agreeAndPlace(/** @type {any} */ P, /** @type {any} */ st, /** @type {string} */ w, /** @type {any} */ fin, /** @type {any} */ timeLimits, /** @type {any} */ catalog) {
  const root = st.rootDir;
  const K = P.K;
  const { agreedBytes, onDisk, toKeep } = toKeepOf(P, st);
  if (toKeep.size === 0) return unchanged(w, fin);
  const exempt = exemptOf(P, toKeep, onDisk, agreedBytes);
  const respell = sameTargets(root, toKeep);
  for (const [oldPath, newPath] of respell) exempt.set(newPath, { bytes: /** @type {Buffer} */ (onDisk(oldPath)), hand: false });
  const notAgreed = K.binding === 'git' && K.placeNotAgree ? K.placeNotAgree([...toKeep.keys()]) : null;
  const out = keepAgreed(root, { named: toKeep, witness: w, base: K.id ?? 'none', notAgreed, exempt: exempt.size ? exempt : null, respell: [...respell], tested: true, timeLimits });
  const concurrent = resolveKeepRefusal(out, root, w, fin, K.id ?? 'none');
  if (concurrent) return concurrent;
  const agreedNow = out.kind === 'kept' || out.kind === 'kept; not placed';
  if (agreedNow) removeEmptyFolders(root, [...toKeep].filter(([, b]) => b === null).map(([p]) => p).filter((p) => !respell.has(p)));
  const removed = agreedNow ? removeProposalFiles(root, P.proposalFiles) : 0;
  const left = placingLeft(out.notPlaced ?? []);
  const pagesKept = (/** @type {string[]} */ list) => list.filter((p) => toKeep.has(p) && !left.some((n) => n.path === p));
  const leftFacts = factsOfTree(readDiskTree(root, 'disk'));
  return answer(out.kind === 'kept; not placed' && left.length === 0 ? 'kept' : out.kind, out.reason ?? null, w, {
    notPlaced: left,
    pages: { refreshed: pagesKept(P.pages.refresh).length, removed: pagesKept(P.pages.remove).length, replaced: pagesKept(P.pages.edited), not_written: P.pages.not_written, not_committed: 0 },
    removed,
    dropped: 0,
    hooks: K.binding === 'git' && K.hooksNotRun ? K.hooksNotRun() : [],
    finished: fin.finished ?? out.finished ?? null,
    finishedRun: fin.run,
    remarks: [...(fin.remarks ?? []), ...(out.remarks ?? [])],
    commands: out.commands ?? [],
    leaves: stateContext({ sourceKind: 'disk', facts: leftFacts }, catalog),
  });
}

/** The outcome `unchanged`: nothing is agreed or placed; the finish, where it ran, is said. */
function unchanged(/** @type {string} */ w, /** @type {any} */ fin, /** @type {any} */ keptEarlier = null) {
  // Nothing is written on `unchanged` but the finish, which the head says.
  return answer('unchanged', null, w, { finished: fin?.finished ?? null, remarks: fin?.remarks ?? [], finishedRun: fin?.run, keptEarlier });
}

/**
 * The case-only renames of a proposal whose two spellings open one file on this disk: old path -> new path. The
 * probe is made at each keep; the platform is never assumed. The layer under consent gives the entry its new
 * spelling once placed, before the intent of the agreement goes.
 * @param {string} root @param {Map<string, Buffer | null>} named
 */
export function sameTargets(root, named) {
  return new Map(casePairs(named).filter(([p, q]) => sameEntry(join(root, p), join(root, q))));
}

/**
 * A first keep that is refused leaves no side store behind it: the folders the layer made, when they hold nothing,
 * and their `.gitignore` go (consent law 8: a refusal removes what the call made). A side store that holds a byte
 * stays as it is.
 */
function dropEmptySideStore(/** @type {string} */ root) {
  const side = join(root, '.base');
  let names;
  try {
    names = readdirSync(side);
  } catch {
    return;
  }
  for (const n of names) {
    if (n === '.gitignore') continue;
    if (!rmdirSafe(join(side, n))) return;
  }
  unlinkSafe(join(side, '.gitignore'));
  rmdirSafe(side);
}

/** Remove each folder a removal left empty, from the path up, never the root; a folder that holds an entry stays. */
function removeEmptyFolders(/** @type {string} */ root, /** @type {string[]} */ removed) {
  for (const p of removed) {
    const segs = p.split('/').slice(0, -1);
    while (segs.length > 0) {
      if (!rmdirSafe(join(root, ...segs))) break;
      segs.pop();
    }
  }
}

/** What an answer of `keep` holds where its call gives nothing (a member absent, or null). */
const ANSWER_DEFAULTS = /** @type {Record<string, any>} */ (Object.freeze({
  notPlaced: [], pages: { refreshed: 0, removed: 0, replaced: [], not_written: [], not_committed: 0 }, removed: 0, dropped: 0, hooks: [], commands: [],
  finished: null, finishedRun: null, remarks: [], leaves: null,
}));

/** The answer of `keep`: its outcome line and members (4.1.8). */
function answer(/** @type {string} */ outcome, /** @type {string | null} */ reason, /** @type {string} */ witness, /** @type {any} */ given) {
  const exit = outcome === 'kept' || outcome === 'unchanged' || outcome === 'set aside' ? 0 : 1;
  const o = { ...ANSWER_DEFAULTS, ...Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined && v !== null)) };
  return {
    exit,
    result: {
      outcome,
      reason,
      witness,
      not_placed: o.notPlaced,
      pages: o.pages,
      proposal_files_removed: o.removed,
      hooks: o.hooks,
      commands: o.commands,
      ...(o.keptEarlier ? { kept_earlier: o.keptEarlier } : {}),
      ...(o.audit ? { audit: o.audit } : {}),
    },
    head: remarkEntries(o.finished, o.remarks, o.finishedRun),
    ...(o.leaves ? { leaves: o.leaves } : {}),
  };
}
