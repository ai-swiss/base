// The player of the family a (lot V5h): `at <part>` on a folder of the format's suite, judged against what Part 1
// gives for it (I.5.3, the texts table, row "a part"; I.8): the page of the part as the suite gives it (the member
// `pages` of the vector, the mark line taken off, since `page` holds page(q, M(S)) [3.9 One function]), the exit and
// the refusal of I.5.1, the ids of `head` and `next` (I.4.2, I.4.3: `at` on a part has no id of its own), with
// `--body` the texts of the rules in force there, and a folder that the lookup left as it found it (I.3.4, I.8).
//
// A vector of this player: `{id, clause, play: "part", folder, address, agree, body, expect}`, where `folder` is
// read as test/interface/play.mjs reads it, `agree` asks for the agreement of the folder first (change, then keep),
// and `expect` holds `exit`, `refusal` (null or [code, cause]) and, each only where Part 1 fixes it for that state,
// `page` (a string or null), `head` and `next` (lists of ids) and `rules` (the text entries of `--body`). The members
// `kind` (the answer of I.5.1 for the part) and `rule` (the rule of test/interface/a-parts.mjs that chose the pair)
// say why the vector stands and are not read here.

import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';
import { agreeAll, callJson, inFolder, mismatch } from './play.mjs';

/** @typedef {import('./play.mjs').Vector} Vector */
/** @typedef {import('./play.mjs').Program} Program */

// The id that Part 1 leaves to the product (I.4.3: "The id `no-kernel` reads data of the product"): it may stand,
// in its place of the register, and is never expected.
const PRODUCT_ID = 'no-kernel';

/** Strings in the order of their UTF-8 bytes. @param {string} a @param {string} b */
const byBytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));

/**
 * Every entry at or below a directory, path -> digest of its bytes (or of the target of a link, or `dir`).
 * @param {string} dir @param {string} [rel] @param {Map<string, string>} [out]
 * @returns {Map<string, string>}
 */
function snapshot(dir, rel = '', out = new Map()) {
  for (const name of readdirSync(join(dir, rel)).sort(byBytes)) {
    const r = rel === '' ? name : `${rel}/${name}`;
    const st = lstatSync(join(dir, r));
    if (st.isDirectory()) {
      out.set(r, 'dir');
      snapshot(dir, r, out);
    } else if (st.isSymbolicLink()) out.set(r, `link ${readlinkSync(join(dir, r))}`);
    else out.set(r, createHash('sha256').update(readFileSync(join(dir, r))).digest('hex'));
  }
  return out;
}

/** The entries that differ between two snapshots, each named once. @param {Map<string, string>} a @param {Map<string, string>} b */
function changed(a, b) {
  return [...new Set([...a.keys(), ...b.keys()])].filter((p) => a.get(p) !== b.get(p)).sort(byBytes);
}

/** The ids of the register `next.tsv` in their order. @param {string} root */
function registerOrder(root) {
  return readFileSync(join(root, 'suite-interface', 'next.tsv'), 'utf8').split('\n').slice(1).filter(Boolean).map((l) => l.split('\t')[0]);
}

/**
 * The ids of `next` against those expected: equal once the product's id is taken off, and in the order of the
 * register with it. Null when they hold, else a sentence.
 * @param {string[]} got @param {string[]} want @param {string[]} order
 */
function nextMismatch(got, want, order) {
  const own = got.filter((id) => id !== PRODUCT_ID);
  const w = mismatch(own, want);
  if (w) return w;
  const at = got.map((id) => order.indexOf(id));
  return at.every((n, i) => n >= 0 && (i === 0 || at[i - 1] < n)) ? null : `${JSON.stringify(got)}, not in the order of suite-interface/next.tsv`;
}

/**
 * What an envelope of `at <part>` holds against the expectation of its vector: a list of sentences.
 * @param {Vector} v @param {{ status: number, envelope: any }} got @param {string[]} order
 */
function judgePart(v, got, order) {
  const e = got.envelope;
  const x = v.expect;
  /** @type {string[]} */
  const out = [];
  const check = (/** @type {string} */ what, /** @type {string | null} */ w) => {
    if (w) out.push(`${what}: ${w}`);
  };
  check('the exit code', mismatch(got.status, x.exit));
  check('the member exit', mismatch(e.exit, x.exit));
  check('the member operation', mismatch(e.operation, 'at'));
  check('the member arguments', mismatch(e.arguments, { address: v.address, body: Boolean(v.body), brief: false, pack: null }));
  let refPair = null;
  if (e.refusal !== null) refPair = Array.isArray(e.refusal) ? e.refusal.slice(0, 2) : [e.refusal.code, e.refusal.cause];
  check('the refusal (code, cause)', mismatch(refPair, x.refusal));
  if (Object.hasOwn(x, 'page')) check('result/page', mismatch(e.result?.page, x.page));
  if (Object.hasOwn(x, 'rules')) check('result/rules', mismatch(e.result?.rules, x.rules));
  if (Object.hasOwn(x, 'head')) check('the ids of head', mismatch(e.head.map((/** @type {any} */ h) => h.id), x.head));
  if (Object.hasOwn(x, 'next')) check('the ids of next', nextMismatch(e.next.map((/** @type {any} */ n) => n.id), x.next, order));
  return out;
}

/**
 * Plays a vector of the family a with `play: "part"`; throws every failure as one error.
 * @param {Vector} v @param {Program} program
 */
export function playPart(v, program) {
  const order = registerOrder(program.root);
  inFolder(v.folder, program, (play) => {
    if (v.agree) agreeAll(play);
    const before = snapshot(play.root);
    const got = callJson(play, ['at', v.address, ...(v.body ? ['--body'] : [])]);
    const wrong = [...got.door, ...judgePart(v, got, order)];
    const written = changed(before, snapshot(play.root));
    if (written.length) wrong.push(`the folder after the lookup: ${JSON.stringify(written)} written, where a lookup writes nothing`);
    if (wrong.length) {
      const call = `base at ${v.address}${v.body ? ' --body' : ''} on ${typeof v.folder === 'string' ? v.folder : 'its folder'}${v.agree ? ', agreed' : ''}`;
      throw new Error(`${v.id}, ${call}:\n        ${wrong.join('\n        ')}\n        the envelope: ${JSON.stringify(got.envelope).slice(0, 1600)}`);
    }
  });
}
