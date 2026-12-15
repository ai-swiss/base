// The effect of a tool as the program reads it, and a grant (CONCEPTION 3.5, 4.4). The value of an `Effect:` line is
// read by the reader's table (`suite/effects.tsv`) into a capability, a level and marks; a tool with no `Effect:` line
// has the level `unknown`. `none < read < local < external` is a chain, `attest` is outside it, `unknown` is above
// every level. A grant is a prefix and a level of the chain; it is what a person says yes to with `base allow
// "<grant>"`, frozen into a list of tools on the day it is given. Nothing here reads an allowance: that is
// allowances.mjs.

import { RefusalError, refusalWithHint } from './envelope.mjs';
import { UNKNOWN, atOrAbove, effectOf } from './m/effect.mjs';
import { programSuite } from './m/program.mjs';

/** @typedef {import('./m/effect.mjs').Effect} Effect */
/** @typedef {import('./m/effect.mjs').Level} Level */
/** @typedef {{ raw: string, prefix: string, level: 'none' | 'read' | 'local' | 'external' }} Grant */

const CHAIN = ['none', 'read', 'local', 'external'];
const SEGMENT = /^[a-z][a-z0-9-]*$/;

/**
 * The effect of the value of an `Effect:` line, or of no line (`null`): `unknown`. A valid state holds no line outside
 * the grammar (E222), so one here is a defect of the caller, never a guess.
 * @param {string | null | undefined} value
 * @returns {Effect}
 */
export function effectOfValue(value) {
  if (value === null || value === undefined) return UNKNOWN;
  const eff = effectOf(value.trim(), programSuite().effects);
  if (eff === null) throw new Error(`effect.mjs: the Effect: line "${value}" is outside its grammar; a valid state holds none`);
  return eff;
}

/** The effect of a tool of the facts, by its `Effect:` field. */
export function toolEffect(facts, address) {
  const field = (facts.fieldsByAddr.get(address) || []).find((f) => f.token === 'Effect');
  return effectOfValue(field ? field.value : null);
}

/** Whether a level is in the chain `none < read < local < external`. */
function inChain(level) {
  return CHAIN.includes(level);
}


/**
 * The annotations the server and the queries give a tool, `{ read_only, idempotent, destructive, open_world }`, from
 * its effect alone. `none` and `read` read; `unknown` and `attest` are announced as the worst case; `local` touches
 * the folder; `external` reaches outside it. Destructive unless marked `reversible`.
 * @param {string | null | undefined} effectValue the value of the `Effect:` line, or null
 */
export function effectAnnotations(effectValue) {
  const eff = effectOfValue(effectValue);
  if (eff.level === 'none') return { read_only: true, idempotent: true, destructive: false, open_world: false };
  if (eff.level === 'read') return { read_only: true, idempotent: true, destructive: false, open_world: true };
  if (eff.level === 'unknown' || eff.level === 'attest') return { read_only: false, idempotent: false, destructive: true, open_world: true };
  return {
    read_only: false,
    idempotent: eff.marks.includes('idempotent'),
    destructive: !eff.marks.includes('reversible'),
    open_world: eff.level === 'external',
  };
}

/**
 * A grant, `prefix [SP "(" level ")"]`, parsed, or R06 `invalid grant` with the grant as given, before anything else
 * is read. With no parenthetical the level is `read`. `*` needs a parenthetical and takes `none` or `read` alone. A
 * level outside the chain (`attest`, `unknown`), a mark, a trailing `.*` or any other text is refused; for the word
 * of CP5 `write` the hint names `external`.
 * @param {unknown} raw
 * @returns {Grant}
 */
export function parseGrant(raw) {
  const given = typeof raw === 'string' ? raw : String(raw);
  const m = /^(\*|[^\s()]+)(?: \(([^()]*)\))?$/.exec(given);
  if (!m) throw new RefusalError('R06', 'invalid grant', given);
  const [, prefix, written] = m;
  if (prefix !== '*' && !prefix.split('.').every((s) => SEGMENT.test(s))) throw new RefusalError('R06', 'invalid grant', given);
  if (written === 'write') throw refusalWithHint('R06', 'invalid grant', given, 'hint grant write');
  const level = written === undefined ? 'read' : written;
  if (!CHAIN.includes(level)) throw new RefusalError('R06', 'invalid grant', given);
  if (prefix === '*' && (written === undefined || (level !== 'none' && level !== 'read'))) throw new RefusalError('R06', 'invalid grant', given);
  return { raw: given, prefix, level: /** @type {Grant['level']} */ (level) };
}

/** The canonical form of a grant: the level is always written (`erp.invoice (external)`). */
export function canonicalGrant(grant) {
  return `${grant.prefix} (${grant.level})`;
}

/** Whether a prefix matches a capability: `*`, equal, or the capability starts with the prefix and a full stop. */
export function prefixMatches(prefix, capability) {
  if (prefix === '*') return true;
  if (capability === '') return false;
  return capability === prefix || capability.startsWith(`${prefix}.`);
}

/**
 * Whether a grant covers an effect by its prefix and its level alone: the level of the tool is in the chain and at
 * most the level granted. The other conditions of a grant's list (X1, a package tool) are the caller's.
 * @param {Grant} grant @param {Effect} eff
 */
export function grantCoversEffect(grant, eff) {
  return prefixMatches(grant.prefix, eff.capability) && inChain(eff.level) && atOrAbove(grant.level, eff.level);
}
