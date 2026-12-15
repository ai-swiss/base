// Addresses: what is near one that names nothing, the refusal that says so, the tool an address names, and the
// tools a way of working holds. Every operation that takes an address reads it through these, so that no
// operation imports another for them.

import { splitRowAddress } from './facts.mjs';
import { RefusalError } from './envelope.mjs';
import { key as baseKey } from './m/program.mjs';
import { cmpBytes } from './order.mjs';

/**
 * The addresses near one that names nothing, as rows of one cell in byte order: every address of a part, an object or
 * an example, and every path of a file that is no information object, whose key is not empty and holds the key of the
 * address given, or is held by it. An address whose key is empty has none (program §2.7, Near addresses).
 *
 * @param {object} facts the facts of the state (facts.mjs, parseFacts)
 * @param {string} rawAddr the address that names nothing, as given
 * @returns {string[][]} rows `[address]`
 */
export function lookupAddressNear(facts, rawAddr) {
  const k = baseKey(rawAddr);
  if (!k) return [];
  const candidates = new Set();
  for (const p of facts.parts.keys()) candidates.add(p);
  for (const o of facts.objects.keys()) candidates.add(o);
  for (const e of facts.examples) candidates.add(e.address);
  const objFiles = new Set([...facts.objects.values()].filter((o) => o.kind === 'information').map((o) => o.file));
  for (const f of facts.files.keys()) {
    if (!objFiles.has(f)) candidates.add(f);
  }
  const near = [];
  for (const cand of candidates) {
    const ck = baseKey(cand);
    if (!ck) continue;
    if (ck.includes(k) || k.includes(ck)) near.push(cand);
  }
  near.sort(cmpBytes);
  return near.map((a) => [a]);
}

/**
 * The refusal R02 `names nothing` of `address`, whose result lists the addresses near it (program §2.4, The refusal
 * register). A caller that offers only some kinds, or a hint, passes the result it computed.
 *
 * @param {object} facts the facts of the state
 * @param {string} address the address that names nothing
 * @param {{near: string[][], hint?: string}} [result] the result of the refusal; by default every near address
 * @returns {RefusalError} the refusal, to be thrown by the caller
 */
export function namesNothing(facts, address, result = { near: lookupAddressNear(facts, address) }) {
  const near = Array.isArray(result.near) ? result.near.map((x) => (Array.isArray(x) ? { address: x[0] } : x)) : result.near;
  return new RefusalError('R02', 'names nothing', address, { result: { ...result, near } });
}

/**
 * The tool that `address` names, or the refusal of `run` for it: R02 `names nothing` with the tools near it, or
 * R02 `kind` with the tools of the way of working that was named in its place (program §2.4, §2.14).
 *
 * @param {object} facts the facts of the state (facts.mjs, parseFacts)
 * @param {string} address the address given to `run`
 * @returns {object} the object of kind `tool` that the address names
 * @throws {RefusalError} R02 `names nothing` or R02 `kind`
 */
export function toolAt(facts, address) {
  const obj = facts.objects.get(address);
  if (!obj) throw notATool(facts, address);
  if (obj.kind !== 'tool') {
    // A way of working was named where its tool was meant: the refusal lists its tools (program §2.4,
    // The refusal register, R02 `kind`).
    const near = toolsInPlaceOf(facts, obj);
    throw new RefusalError(
      'R02',
      'kind',
      address,
      near === null ? {} : { result: { near: near.map(([a]) => ({ address: a })) } }
    );
  }
  return obj;
}

/** The refusal of `run` for an address that names no object: a part, a file, an example, or nothing. @param {any} facts @param {string} address */
function notATool(facts, address) {
  if (facts.parts.has(address)) return new RefusalError('R02', 'kind', address);
  if (facts.files.has(address)) return new RefusalError('R02', 'kind', address);
  if (facts.examples.some((/** @type {{ address: string }} */ e) => e.address === address)) {
    // The address of an example of a tool (`<tool>[<values>]`) was meant as its tool, with those values.
    const { base: tool } = splitRowAddress(address);
    const near = facts.objects.get(tool)?.kind === 'tool' ? [{ address: tool }] : null;
    return new RefusalError('R02', 'kind', address, near === null ? {} : { result: { near } });
  }
  return namesNothing(facts, address, { near: nearTools(facts, address).map((a) => ({ address: a })) });
}

/**
 * The tools near an address that names nothing, for `run`, which takes a tool and nothing else (program §2.4, R02
 * `names nothing`): the near addresses that are tools, and the tools that two spellings of the address meant.
 */
function nearTools(facts, address) {
  const isTool = (a) => facts.objects.get(a)?.kind === 'tool';
  const near = new Set(lookupAddressNear(facts, address).map(([a]) => a).filter(isTool));
  const hash = address.indexOf('#');
  // The tool whose fragment is the one typed with `tool-` before it (`#calc-stay` for `#tool-calc-stay`).
  if (hash !== -1 && !address.slice(hash + 1).startsWith('tool-')) {
    const meant = `${address.slice(0, hash)}#tool-${address.slice(hash + 1)}`;
    if (isTool(meant)) near.add(meant);
  }
  // A tool named after its way of working with a `/` (`reception/calc/calc-stay`) is read the same:
  // the last `/` stands where `#tool-` stands.
  const slash = address.lastIndexOf('/');
  if (hash === -1 && slash > 0 && slash < address.length - 1) {
    const meant = `${address.slice(0, slash)}#tool-${address.slice(slash + 1)}`;
    if (isTool(meant)) near.add(meant);
  }
  return [...near].sort(cmpBytes);
}

/**
 * The tools listed when a way of working is named in the place of a tool, as rows of one cell in byte
 * order, or null for an object of another kind. A way of working with no tool of its own lists the tools of the ways
 * of working it hands to, at one hop, so that the list still names a tool to copy (`reception/group-booking` hands
 * to `reception/pricing-tools`).
 */
function toolsInPlaceOf(facts, obj) {
  if (obj.kind === 'way' && facts.notOffered?.has(obj.address)) return toolsHeldBy(facts, obj.address).map((a) => [a]);
  if (obj.kind !== 'way') return null;
  const own = toolsOfWay(facts, obj.address);
  if (own.length > 0) return own.map(([a]) => [a]);
  const handed = new Set();
  for (const e of facts.edgesFrom.get(obj.address) || []) {
    if (e.label === 'hands-to') for (const [a] of toolsOfWay(facts, e.to)) handed.add(a);
  }
  return [...handed].sort(cmpBytes).map((a) => [a]);
}

/**
 * The tools that a way of working holds, in byte order: those whose address is the address of the holder,
 * `#` and a fragment. A tool's fragment is the slug of its heading `Tool: ...`, so it starts with `tool-`.
 *
 * @param {object} facts the facts of the state
 * @param {string} holder the address of a way of working
 * @returns {string[]}
 */
export function toolsHeldBy(facts, holder) {
  const out = [];
  for (const o of facts.objects.values()) {
    if (o.kind === 'tool' && o.address.startsWith(`${holder}#`)) out.push(o.address);
  }
  return out.sort(cmpBytes);
}

/**
 * The tools of a way of working, those it holds and those it uses, as `[address, description]` in byte order.
 *
 * @param {object} facts the facts of the state
 * @param {string} wayAddr the address of a way of working
 * @returns {string[][]}
 */
export function toolsOfWay(facts, wayAddr) {
  const toolAddrs = new Set(toolsHeldBy(facts, wayAddr));
  for (const u of facts.uses) {
    if (u.way === wayAddr) {
      const obj = facts.objects.get(u.target);
      if (obj && obj.kind === 'tool') toolAddrs.add(u.target);
    }
  }
  return [...toolAddrs]
    .sort(cmpBytes)
    .map((addr) => [addr, facts.objects.get(addr)?.description ?? '']);
}
