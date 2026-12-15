// The witnesses that tie a print to the yes that follows it: `v3:` of a proposal (here), `r3:` of a call of `run`
// (run-clause.mjs) and `d3:` of a drop of the undone store (ops/undo.mjs). Each carries the whole SHA-256 of its text:
// whoever writes a proposal chooses both the text shown and the text kept, and a shorter witness would leave them a
// collision search, done offline, as the price of a yes to a text nobody was shown.

import { sha256Hex } from './hash.mjs';
import { cmpBytes } from './order.mjs';

/** The hexadecimal digits of every witness: the whole SHA-256. */
export const WITNESS_DIGITS = 64;

/** The form of a witness of a kind (`v3`, `r3`, `d3`); any other value given for it is R01 `form`. @param {string} kind */
export const witnessForm = (kind) => new RegExp(`^${kind}:[0-9a-f]{${WITNESS_DIGITS}}$`);

/** A text or a pair the encoding cannot hold: a lone surrogate, a field or list past its length prefix, or a duplicate path. */
export class WitnessInputError extends Error {}

/**
 * The witness of a kind over a text, as its UTF-8 bytes. A lone surrogate is refused: UTF-8 would write it as U+FFFD,
 * and two texts would share a witness.
 * @param {string} kind @param {string} text
 */
export function witnessOf(kind, text) {
  if (typeof text !== 'string' || !text.isWellFormed()) throw new WitnessInputError('text must contain Unicode scalar values only');
  return `${kind}:${sha256Hex(Buffer.from(text, 'utf8'))}`;
}

// ---------------------------------------------------------------------------------------------------------------
// The bytes of a pair (K, D') (CONCEPTION 4.1.6; Part 1, I.5.7, The witness). Defined on maps whose keys and values
// are sequences of Unicode scalar values (`isWellFormed()`): any lone surrogate is refused before UTF-8 encoding so it
// can never collide with U+FFFD (`EF BF BD`). Every field is its byte length as four bytes big-endian, then its UTF-8
// bytes; a list is its entry count as four bytes big-endian, then for each entry sorted by UTF-8 bytes (`cmpBytes`),
// the field of the path and the field of the digest. `readPair` decodes with strict UTF-8 (no replacement, no BOM
// strip) and rejects EOF before any short read, giving an exact left inverse on scalar-value maps (`H102-proof.md`).

/** @typedef {Array<[string, string]>} Entries `[path, digest]` */

const LABEL = 'v3';
const MAX = 0xffffffff;
const UTF8_STRICT = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** Four bytes big-endian. @param {number} n */
function u32(n) {
  if (!Number.isSafeInteger(n) || n < 0 || n > MAX) throw new WitnessInputError(`a length past four bytes: ${n}`);
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

/** True when `s` contains a lone UTF-16 surrogate (U+D800..U+DFFF without its pair). @param {string} s */
function hasLoneSurrogate(s) {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = s.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) i++;
      else return true;
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      return true;
    }
  }
  return false;
}

/** A field: its length, then its UTF-8 bytes; refuses non-strings and lone surrogates before hashing. @param {string} text */
function field(text) {
  if (typeof text !== 'string' || hasLoneSurrogate(text)) throw new WitnessInputError('field must contain Unicode scalar values only');
  const b = Buffer.from(text, 'utf8');
  return Buffer.concat([u32(b.length), b]);
}

/** A list of entries, sorted by UTF-8 bytes of the path; a path listed twice is refused. @param {Entries} entries */
function listBytes(entries) {
  for (const [p, d] of entries) {
    if (typeof p !== 'string' || hasLoneSurrogate(p) || typeof d !== 'string' || hasLoneSurrogate(d)) {
      throw new WitnessInputError('entry must contain Unicode scalar values only');
    }
  }
  const rows = [...entries].sort((a, b) => cmpBytes(a[0], b[0]));
  for (let i = 1; i < rows.length; i++) if (rows[i][0] === rows[i - 1][0]) throw new WitnessInputError(`a path listed twice: ${JSON.stringify(rows[i][0])}`);
  return Buffer.concat([u32(rows.length), ...rows.flatMap(([p, d]) => [field(p), field(d)])]);
}

/** The bytes the witness of a proposal digests. @param {Entries} agreed @param {Entries} proposed */
export function pairBytes(agreed, proposed) {
  return Buffer.concat([field(LABEL), listBytes(agreed), listBytes(proposed)]);
}

/**
 * The pair the bytes of `pairBytes` hold, the strict left inverse of `pairBytes` on Unicode scalar-value maps:
 * `{ agreed, proposed }`, each list sorted by UTF-8 bytes of the path. Cut-short buffers, invalid UTF-8, trailing
 * bytes, wrong labels, or unsorted/duplicate paths are refused with `WitnessInputError`.
 * @param {Buffer} bytes
 * @returns {{ agreed: Entries, proposed: Entries }}
 */
export function readPair(bytes) {
  let at = 0;
  const take = (/** @type {number} */ n) => {
    if (at + n > bytes.length) throw new WitnessInputError('bytes cut short');
    const out = bytes.subarray(at, at + n);
    at += n;
    return out;
  };
  const num = () => take(4).readUInt32BE(0);
  const text = () => {
    const slice = take(num());
    try {
      return UTF8_STRICT.decode(slice);
    } catch {
      throw new WitnessInputError('invalid UTF-8 bytes');
    }
  };
  const list = () => {
    const count = num();
    /** @type {Entries} */
    const out = [];
    for (let i = 0; i < count; i++) {
      const pair = /** @type {[string, string]} */ ([text(), text()]);
      if (i > 0 && cmpBytes(out[i - 1][0], pair[0]) >= 0) throw new WitnessInputError('paths not strictly sorted');
      out.push(pair);
    }
    return out;
  };
  if (text() !== LABEL) throw new WitnessInputError('no label v3');
  const agreed = list();
  const proposed = list();
  if (at !== bytes.length) throw new WitnessInputError('bytes left over');
  return { agreed, proposed };
}

/** The witness of a proposal, the form `change` prints and `keep` takes: `v3:` and the 64-digit SHA-256 of
 * `pairBytes(K, D')`. @param {Entries} agreed the agreed lines of K @param {Entries} proposed the lines of D' */
export function proposalWitness(agreed, proposed) {
  return `v3:${sha256Hex(pairBytes(agreed, proposed))}`;
}

const V3 = witnessForm('v3');

/** Whether a value has the form of the witness of a proposal; another form is R01 `form`. @param {unknown} w */
export const isProposalWitness = (w) => typeof w === 'string' && V3.test(w);

/** Whether `w` has the retired `v2:` witness prefix. */
export const isRetiredWitness = (/** @type {unknown} */ w) => typeof w === 'string' && /^v2:[0-9a-f]{16,64}$/.test(w);

/** Whether `given` is a witness of a proposal and the one `computed`, all 64 digits. @param {string} given @param {string} computed */
export function witnessMatches(given, computed) {
  return isProposalWitness(given) && isProposalWitness(computed) && given === computed;
}

/**
 * Which side moved since the print of a witness `given` that is not the one computed now (R05 `changed since shown`,
 * its argument): `agreed state` or `proposal`. `history` lists the agreed lines of the agreed states that came before
 * K, newest first; `proposed` is the lines of D' now. The digits name no side: a state of the history that gives
 * `given` with D' as it is now says that K alone moved; otherwise the proposal moved, and K may have moved too, which
 * one digest cannot tell.
 * @param {string} given @param {Entries} proposed @param {Iterable<Entries>} history
 */
export function sideMoved(given, proposed, history) {
  for (const k of history) if (witnessMatches(given, proposalWitness(k, proposed))) return 'agreed state';
  return 'proposal';
}
