// Operation `change` (CONCEPTION 4.1.4 to 4.1.7): it builds the proposed state D' from one of six sources and prints
// Δ(E, D') with one witness. It writes nothing that a lookup reads: a text given on standard input or as `--edit`
// waits in `.proposed/<path>.txt`, which no state holds. `change --from <state> [--to <state>]` compares two states
// for a pipeline, applies the ratchet and prints no witness.

import { accessSync, constants, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { RefusalError } from '../core/envelope.mjs';
import { listAgreements } from '../core/agreements.mjs';
import { probeEnvironment } from '../core/environment.mjs';
import { PROPOSED, writeWaiting } from '../core/waiting.mjs';
import { cmpBytes } from '../core/order.mjs';
import { diffFileLines } from '../core/diff.mjs';
import { isText } from '../core/text.mjs';
import { headEntry } from '../core/next.mjs';
import { agreedSet } from '../core/inforce.mjs';
import { isView } from '../core/m/program.mjs';
import { computePagesFromFacts } from '../core/views.mjs';
import { agreementList, handLines, reachBlock, trustDelta } from './delta.mjs';
import { buildProposal, keepNames, newFaults, sameBytes } from './proposal.mjs';
import { notThroughServer } from './server-door.mjs';
import { inForceOf } from './state-head.mjs';

/**
 * The hunks `@@ -a,b +c,d @@` of a unified difference from the rows of diffFileLines (marks `-n` with the number of
 * the line before, `+n` and `=n` with the number of the line after), three lines of context each.
 * @param {string[][]} rows
 */
function unifiedHunks(rows) {
  const out = [];
  let d = 0; // lines removed less lines added so far: an unchanged line n after is line n + d before
  let hunk = null;
  const flush = () => {
    if (!hunk) return;
    const os = hunk.oldCount === 0 ? hunk.oldAt - 1 : hunk.oldStart;
    const ns = hunk.newCount === 0 ? hunk.newAt - 1 : hunk.newStart;
    out.push(`@@ -${os},${hunk.oldCount} +${ns},${hunk.newCount} @@`, ...hunk.lines);
    hunk = null;
  };
  for (const [, mark, text] of rows) {
    const n = Number(mark.slice(1));
    const kind = mark[0];
    const oldNo = kind === '-' ? n : kind === '=' ? n + d : null;
    const newNo = kind === '+' || kind === '=' ? n : null;
    const newAt = newNo ?? n - d; // where the line stands, counted after
    if (hunk && newAt > hunk.lastNew + 1) flush();
    if (!hunk) hunk = { oldStart: null, newStart: null, oldCount: 0, newCount: 0, oldAt: kind === '+' ? n + d : (oldNo ?? 0), newAt, lastNew: newAt - 1, lines: [] };
    if (oldNo !== null) {
      hunk.oldStart ??= oldNo;
      hunk.oldCount++;
    }
    if (newNo !== null) {
      hunk.newStart ??= newNo;
      hunk.newCount++;
      hunk.lastNew = newNo;
    }
    hunk.lines.push(`${kind === '=' ? ' ' : kind}${text}`);
    if (kind === '-') d++;
    if (kind === '+') d--;
  }
  flush();
  return out;
}

/**
 * A unified difference of two maps of files over the paths given whose bytes differ; null when none differs.
 * @param {Map<string, Buffer>} before @param {Map<string, Buffer | null>} after @param {string[]} paths
 */
function patchOf(before, after, paths) {
  const out = [];
  for (const p of [...paths].sort(cmpBytes)) {
    const a = before.get(p) ?? null;
    const b = after.get(p) ?? null;
    if (sameBytes(a, b)) continue;
    if ((a !== null && !isText(a)) || (b !== null && !isText(b))) {
      out.push(`Binary files ${a === null ? '/dev/null' : `a/${p}`} and ${b === null ? '/dev/null' : `b/${p}`} differ`);
      continue;
    }
    const rows = diffFileLines(p, a === null ? '' : a.toString('utf8'), b === null ? '' : b.toString('utf8'));
    if (rows.length === 0) continue;
    out.push(`--- ${a === null ? '/dev/null' : `a/${p}`}`, `+++ ${b === null ? '/dev/null' : `b/${p}`}`, ...unifiedHunks(rows));
  }
  return out.length ? `${out.join('\n')}\n` : null;
}

/** The arguments that a `keep` of this print repeats, as words of the command line; texts given on standard input
 * are named by their waiting file. @param {any} args @param {Map<string, string>} waiting */
function repeatedArguments(args, waiting) {
  const words = [];
  for (const spec of args.put ?? []) {
    const p = spec.includes('=') ? spec.slice(0, spec.indexOf('=')) : spec;
    words.push('--put', spec.includes('=') ? spec : waiting.has(p) ? `${p}=${waiting.get(p)}` : p);
  }
  (args.edit ?? []).forEach((p, i) => {
    if (waiting.has(p)) words.push('--put', `${p}=${waiting.get(p)}`);
    else words.push('--edit', p, '--old', args.old[i], '--new', args.new[i]);
  });
  for (const p of args.only ?? []) words.push('--only', p);
  if (args.pages) words.push('--pages');
  if (args.back) words.push('--back', args.back);
  if (args.edits_file) words.push('--edits', args.edits_file);
  return words;
}

/** A date-time of RFC 3339 in UTC, to the second, from what a binding stores; null where it gives none. */
function toSecond(/** @type {string | null | undefined} */ stored) {
  if (!stored) return null;
  const t = new Date(stored);
  return Number.isNaN(t.getTime()) ? null : t.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * The head line `since` (Part 1, I.4.2, row 15): the date-time of the agreement compared with and, under git, its
 * commit; none where no agreed state can be read.
 * @param {any} K
 */
function sinceLine(K) {
  if (K.state !== 'agreed') return [];
  if (K.binding !== 'git') return [headEntry('since', [toSecond(K.date) ?? '-'])];
  // The date-time of the committer line of the commit, which the binding read with it.
  return [headEntry('since', [K.committed ? (toSecond(K.committed) ?? '-') : '-', K.id])];
}

/**
 * Where `keep` would commit under git: the branch HEAD names and the subject of the commit, as the git binding writes
 * it (src/core/gitbind.mjs, step gCommit); null in another binding, or where HEAD names no branch.
 * @param {any} K @param {number} n the number of paths keep would agree
 */
function commitOf(K, n) {
  if (K.binding !== 'git' || !K.repo || n === 0) return null;
  const r = K.repo.session.sync(['symbolic-ref', '-q', 'HEAD'], { encoding: 'utf8' });
  if (r.error || r.status !== 0) return null;
  return { branch: r.stdout.trim().replace(/^refs\/heads\//, ''), subject: `base keep: ${n} change${n === 1 ? '' : 's'}` };
}

/** The seen paths of K whose bytes on the disk are not K's, counted by class, sorted by class. @param {any} P */
function bindsNothing(P) {
  const K = P.K;
  if (K.state !== 'agreed') return {};
  const seen = [...K.files.keys()].filter((p) => !P.inForce.agreed.has(p));
  /** @type {Record<string, number>} */
  const counts = {};
  for (const p of K.differing(seen).filter((/** @type {string} */ q) => seen.includes(q))) {
    const cls = P.diskFacts.files.get(p)?.cls ?? P.inForce.facts.files.get(p)?.cls ?? 'absent';
    counts[cls] = (counts[cls] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort((a, b) => cmpBytes(a[0], b[0])));
}

/**
 * Whether `keep` would find the root or the side store unwritable (I.5.8, step 1), asked without writing: the root,
 * and the side store where it stands, else the folder it would be made in.
 * @param {string} root @param {any} K
 */
function cannotWrite(root, K) {
  const side = K.repo?.side ?? join(root, '.base');
  try {
    accessSync(root, constants.W_OK);
    accessSync(existsSync(side) ? side : dirname(side), constants.W_OK);
    return false;
  } catch {
    return true;
  }
}

/**
 * The cause `keep` would give for this print, as `refused` names it, or null, in the order of the steps of `keep`:
 * the door and the store, then the disk, then the ratchet.
 * @param {any} P @param {string} root @param {Map<string, Buffer>} disk the files of the disk
 */
function refusedCause(P, root, disk) {
  if (cannotWrite(root, P.K)) return 'read-only';
  if (P.alsoChanged.length > 0) return 'also changed on the disk';
  // Under git, an entry of the person's index that is neither HEAD's nor the one keep would write (I.3.5).
  const kept = new Map(keepNames(P, disk).map((p) => [p, P.named.get(p) ?? null]));
  if (P.K.staged && P.K.staged(kept) !== null) return 'also changed on the disk';
  if (P.K.ignored && P.K.ignored(kept) !== null) return 'ignored by git';
  return P.faults.length > 0 ? 'new fault' : null;
}

/**
 * The cause the server gives a `keep` of this print before its own tests (CONCEPTION 4.2): R06 `no permission` on a
 * server started without `--write`, R05 `not through the server` for a file it does not write; null on the command
 * line.
 * @param {any} P @param {Map<string, Buffer>} disk @param {{ write: boolean } | undefined} door
 */
function doorCause(P, disk, door) {
  if (!door) return null;
  if (!door.write) return 'no permission';
  // The disk the door compares with holds the harness files under a dot name too, which the disk tree leaves out.
  return notThroughServer(P, new Map([...disk, ...P.inForce.diskDot])) === null ? null : 'not through the server';
}

/**
 * The reach block of the print, Δ(E, D'), with the lines of each page edited by hand under `things.changed`: a page
 * is no thing, and the lines of it that the generated bytes lack are shown before they are lost (I.8).
 * @param {any} P @param {any} catalog
 */
function reachOf(P, catalog) {
  const block = reachBlock({ facts: P.inForce.facts, files: P.inForce.files }, { facts: P.factsD, files: P.files }, {
    catalog,
    stopped: new Set(P.faults.map((/** @type {any} */ f) => `${f.code}\0${f.place}\0${f.argument}`)),
    paths: [...P.named.keys()],
    // Where E is no valid state its references have no facts, and the edit lines follow none of them.
    notFollowed: P.engine && !P.inForce.facts.valid ? [...new Set(P.inForce.facts.outs.map((/** @type {any} */ o) => o.address))] : [],
  });
  for (const page of P.pages.edited) {
    const lines = handLines(P.inForce.files.get(page) ?? null, P.named.get(page) ?? null);
    if (lines.length) block.things.changed.push({ address: page, label: 'page', title: page, removed: lines, added: [] });
  }
  block.things.changed.sort((x, y) => cmpBytes(x.address, y.address));
  return block;
}

/** `commit`, `hooks` and `not_agree`: what `keep` would do under git (I.3.5). @param {any} P @param {Map<string, Buffer>} disk */
function gitMembers(P, disk) {
  const K = P.K;
  const agreedUnderGit = K.binding === 'git' && K.state === 'agreed';
  const hooks = agreedUnderGit && K.hooksNotRun ? K.hooksNotRun() : [];
  // Under git the layer plans the commit keep would make (lot V5ra): its branch and subject, and why keep would place
  // without agreeing where git would not take the files as they are.
  if (K.commitPlan) {
    const plan = K.commitPlan(P.named);
    return { commit: plan.commit, hooks, not_agree: plan.not_agree };
  }
  const kept = keepNames(P, disk);
  return { commit: commitOf(K, kept.length), hooks, not_agree: null };
}

/**
 * The remarks `tag-moved` of the edit lines (I.4.2, row 14): a `fetch` of a tag that names another commit than the one
 * its origin row wrote.
 * @param {any} P
 */
const tagsMoved = (P) => (P.engine?.c.tagsMoved ?? []).map((/** @type {string[]} */ moved) => headEntry('tag-moved', moved));

/**
 * The print of a proposal, built by `buildProposal`, as the result of `change` (Part 1, I.5.7); `withResultForm`
 * keeps the members of Part 1. The remarks of the edit lines, then the head lines `since:` and `trust:`, stand in `head`
 * (I.4.2, rows 14 to 16).
 * @param {any} P @param {Map<string, Buffer>} disk @param {any} catalog @param {string} root
 */
function printOf(P, disk, catalog, root) {
  const showWitness = P.differing.length > 0 || (P.caseLine !== null && P.source === 'none');
  const witness = showWitness ? P.witness : null;
  const pagePaths = new Set([...P.pages.refresh, ...P.pages.remove, ...P.pages.edited]);
  const agreedPaths = P.caseLine === 'first meeting' ? [...new Set([...P.AD, ...agreedSet(P.inForce.facts)])] : [...P.AD];
  const trust = trustDelta({ facts: P.inForce.facts, files: P.inForce.files }, { facts: P.factsD, files: P.files }, catalog, { firstYes: P.caseLine === 'first agreement' || P.caseLine === 'first meeting' });
  return {
    result: {
      case: P.caseLine,
      agreement: P.caseLine ? agreementList(P.factsD, agreedPaths.sort(cmpBytes)) : null,
      trust,
      ...reachOf(P, catalog),
      cited: P.cited,
      also_changed: P.alsoChanged,
      pages: P.pages,
      ...gitMembers(P, disk),
      binds_nothing: bindsNothing(P),
      refused: refusedCause(P, root, disk),
      witness,
      waits: /** @type {string[]} */ ([]),
      patch: patchOf(new Map([...P.inForce.files, ...P.inForce.dotFiles]), P.named, P.differing.filter((/** @type {string} */ p) => !pagePaths.has(p))),
    },
    head: [...tagsMoved(P), ...sinceLine(P.K), ...(trust.length > 0 ? [headEntry('trust', [trust.length])] : [])],
  };
}

/** Write waiting proposal files under `.proposed/` for texts given on stdin or as `--edit`. */
function stageWaitingFiles(/** @type {string} */ rootDir, /** @type {Map<string, Buffer>} */ toWait, /** @type {boolean} */ enabled) {
  const waiting = new Map();
  if (!enabled) return waiting;
  for (const [p, bytes] of toWait) {
    const rel = `${p}.txt`;
    const left = writeWaiting(rootDir, rel, bytes);
    if (left === null) waiting.set(p, `${PROPOSED}/${rel}`);
    else if (left.reason === 'link on the path' || left.reason === 'unsafe kept state') throw new RefusalError('R05', left.reason, left.at);
  }
  return waiting;
}

/** Attach X105 environment probe on first-agreement `change` print. */
function attachFirstEnv(/** @type {any} */ out, /** @type {any} */ P, /** @type {string} */ rootDir, /** @type {any} */ catalog) {
  if (P.caseLine !== 'first agreement') return;
  out.result.environment = probeEnvironment(rootDir, { probeLinks: false, lang: catalog?.lang ?? 'en', gitVersionValue: P.K?.gitVersion ?? null });
}

/** The members of `change` that take a value, in the order of the operation table. */
const CHANGE_MEMBERS = ['put', 'edit', 'old', 'new', 'only', 'pages', 'from', 'to', 'edits'];

/** Whether a member of the call was given: a non-empty list, a true flag or a value. @param {unknown} v */
const isGiven = (v) => (Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && v !== false);

/**
 * `change`: the print of a proposal, or with `from` the comparison of two states.
 * @param {any} stateObj the disk as the program read it
 * @param {any} args
 * @param {any} ctx `{ catalog, config, standDir, readStdin, loadFrom, allowFetch, edits_file, wait }`
 */
export async function opChange(stateObj, args, ctx) {
  // `back` with no witness lists the agreements and builds no proposal, so a member beside it would be dropped unread.
  if (args.back === '') {
    const beside = CHANGE_MEMBERS.filter((k) => isGiven(args[k]));
    if (beside.length > 0) throw new RefusalError('R01', 'together', ['back', ...beside].join(', '));
  }
  if (args.from) return compareStates(stateObj, args, ctx);
  if (stateObj.sourceKind !== 'disk') throw new RefusalError('R01', 'source', stateObj.ref.raw);
  // The agreements a `change --back <witness>` can return to, under either binding and on every door (Part 1, I.5.7).
  if (args.back === '') {
    const f = inForceOf(stateObj);
    stateObj.heldInForce = f;
    return { exit: 0, result: listAgreements(stateObj.rootDir, { relayLog: ctx.config?.attest_relay_log ?? null, catalog: ctx.catalog, agreed: f.K }), head: [], next: [] };
  }
  const disk = { files: stateObj.files, other: stateObj.other, dots: stateObj.dots };
  const P = await buildProposal({
    root: stateObj.rootDir, standDir: ctx.standDir, disk, diskFacts: stateObj.facts, args, readStdin: ctx.readStdin,
    config: ctx.config, catalog: ctx.catalog, allowFetch: ctx.allowFetch !== false, ...(ctx.readPut ? { readPut: ctx.readPut } : {}),
  });
  const out = printOf(P, stateObj.files, ctx.catalog, stateObj.rootDir);
  attachFirstEnv(out, P, stateObj.rootDir, ctx.catalog);
  if (out.result.witness) out.result.refused = doorCause(P, stateObj.files, ctx.door) ?? out.result.refused;
  const waiting = stageWaitingFiles(stateObj.rootDir, P.toWait, Boolean(out.result.witness) && ctx.wait !== false);
  out.result.waits = [...new Set([...waiting.values(), ...P.proposalFiles.keys()])].sort(cmpBytes);
  // No member of Part 1: next-lines.mjs reads it for the clause that says how a text can wait across a break.
  /** @type {any} */ (out.result).texts_wait_nowhere = P.textOutside;
  const words = repeatedArguments({ ...args, edits_file: ctx.edits_file }, waiting);
  const next = out.result.witness && !out.result.refused ? [{ id: 'change-print', text: '', call: ['keep', out.result.witness, ...words] }] : [];
  return { exit: 0, result: out.result, head: out.head, next };
}

/** Classify one page of state B against state A for `change --from` (H54). */
function classifyComparedPage(/** @type {string} */ p, /** @type {any} */ pg, /** @type {any} */ oldPg, /** @type {Buffer | undefined} */ onB, /** @type {any} */ out) {
  if (onB !== undefined && !isView(onB)) { out.not_written.push(p); return; }
  const textB = onB?.toString('utf8');
  if (oldPg && oldPg.digest === pg.digest && (textB === undefined || textB === pg.content)) return;
  out.refresh.push(p);
  if (onB !== undefined && isView(onB) && oldPg && textB !== oldPg.content && textB !== pg.content) out.edited.push(p);
}

/** Compute pages that would change between two states (B2.P19, H54). @param {any} A @param {any} B */
function comparedPages(A, B) {
  const pagesA = computePagesFromFacts(A.facts);
  const pagesB = computePagesFromFacts(B.facts);
  const inPkg = (/** @type {any} */ f, /** @type {string} */ p) => [...f.packageRoots].some((pkg) => p.startsWith(`${pkg}/`));
  const out = { refresh: /** @type {string[]} */ ([]), remove: /** @type {string[]} */ ([]), edited: /** @type {string[]} */ ([]), not_written: /** @type {string[]} */ ([]) };
  for (const [p, pg] of pagesB) {
    if (!pg.inPackage && !inPkg(B.facts, p)) classifyComparedPage(p, pg, pagesA.get(p), B.files?.get(p), out);
  }
  for (const [p, pg] of pagesA) {
    if (!pg.inPackage && !inPkg(A.facts, p) && !pagesB.has(p)) out.remove.push(p);
  }
  return { refresh: out.refresh.sort(cmpBytes), remove: out.remove.sort(cmpBytes), edited: out.edited.sort(cmpBytes), not_written: out.not_written.sort(cmpBytes) };
}

/**
 * `change --from <state> [--to <state>]`: Δ of two states, with the ratchet and no witness; exit 1 iff the second
 * holds a new fault. A state given as a facts text has no lines: `things.changed`, `files` and `patch` stay empty.
 * `pages` names the pages the second state changes, each computed from the facts of its state.
 */
function compareStates(/** @type {any} */ stateObj, /** @type {any} */ args, /** @type {any} */ ctx) {
  const from = ctx.loadFrom(args.from);
  const to = args.to ? ctx.loadFrom(args.to) : stateObj;
  const view = (/** @type {any} */ s) => ({ facts: s.facts, files: s.sourceKind === 'facts' ? null : (s.files ?? null) });
  const A = view(from);
  const B = view(to);
  const faults = newFaults(from.facts, to.facts, ctx.catalog);
  const paths = A.files && B.files ? [...new Set([...A.files.keys(), ...B.files.keys()])] : [];
  const block = reachBlock(A, B, { catalog: ctx.catalog, stopped: new Set(faults.map((f) => `${f.code}\0${f.place}\0${f.argument}`)), paths, notFollowed: [] });
  const isPage = (/** @type {string} */ p) => B.facts.files.get(p)?.cls === 'view' || A.facts.files.get(p)?.cls === 'view';
  return {
    exit: faults.length > 0 ? 1 : 0,
    result: {
      case: null,
      agreement: null,
      trust: trustDelta(A, B, ctx.catalog),
      ...block,
      cited: [],
      also_changed: [],
      pages: comparedPages(A, B),
      commit: null,
      hooks: [],
      not_agree: null,
      binds_nothing: {},
      refused: faults.length > 0 ? 'new fault' : null,
      witness: null,
      waits: [],
      patch: A.files && B.files ? patchOf(A.files, B.files, paths.filter((p) => !isPage(p))) : null,
    },
  };
}
