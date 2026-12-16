// The answers of the modules of a play of the bench (scripts/bench.mjs `--play`; program §7.3): the module
// `conversation` and each verifier. Each answer is checked whole before any of it is used, and an answer of another
// shape, or that names what the state does not hold, is refused (R08).

import { RefusalError } from '../../src/core/envelope.mjs';

const VALID_EVENTS = new Set(['opened', 'applied', 'called', 'wrote', 'replied']);
const VALID_VERIFIER_VERDICTS = new Set(['passed', 'failed', 'skipped', 'error']);

// The addresses of examples and the targets of edges, one set per facts, built at the first question.
const extraAddresses = new WeakMap();

/**
 * Whether an address names something of the facts: a part, an object, a file, an example, or the target of an edge
 * (a row of a table). A play may open any of these, and a scenario may ask for any of them to be opened.
 */
export function namesSomething(facts, address) {
  if (facts.parts.has(address) || facts.objects.has(address) || facts.files.has(address)) return true;
  let extra = extraAddresses.get(facts);
  if (!extra) {
    extra = new Set();
    for (const e of facts.examples) extra.add(e.address);
    for (const e of facts.edges) extra.add(e.to);
    extraAddresses.set(facts, extra);
  }
  return extra.has(address);
}

/** The answer of the module `conversation`: the events of the conversation, each [kind, subject, detail]. */
export function validateConversationAnswer(ans, facts) {
  const keys = Object.keys(ans);
  for (const k of keys) {
    if (k !== 'events' && k !== 'module_id') throw new RefusalError('R08', 'shape', 'conversation');
  }
  if (!Array.isArray(ans.events)) throw new RefusalError('R08', 'shape', 'conversation');
  if (ans.module_id !== undefined && typeof ans.module_id !== 'string') {
    throw new RefusalError('R08', 'shape', 'conversation');
  }
  for (const ev of ans.events) {
    if (!Array.isArray(ev) || ev.length !== 3 || typeof ev[0] !== 'string') {
      throw new RefusalError('R08', 'shape', 'conversation');
    }
    const [kind, subject, detail] = ev;
    if (!VALID_EVENTS.has(kind)) throw new RefusalError('R08', 'shape', 'conversation');
    if (kind === 'opened') {
      if (typeof subject !== 'string' || (detail !== null && typeof detail !== 'string')) {
        throw new RefusalError('R08', 'shape', 'conversation');
      }
      if (!namesSomething(facts, subject)) {
        throw new RefusalError('R08', 'unknown address', `conversation ${subject}`);
      }
    } else if (kind === 'applied') {
      if (typeof subject !== 'string' || (detail !== null && typeof detail !== 'string')) {
        throw new RefusalError('R08', 'shape', 'conversation');
      }
      const o = facts.objects.get(subject);
      if (!o) throw new RefusalError('R08', 'unknown address', `conversation ${subject}`);
      if (o.kind !== 'rule') throw new RefusalError('R08', 'address of another kind', `conversation ${subject}`);
    } else if (kind === 'called') {
      if (typeof subject !== 'string' || typeof detail !== 'string') {
        throw new RefusalError('R08', 'shape', 'conversation');
      }
      let parsedVals;
      try {
        parsedVals = JSON.parse(detail);
      } catch {
        throw new RefusalError('R08', 'shape', 'conversation');
      }
      if (!Array.isArray(parsedVals) || !parsedVals.every((v) => typeof v === 'string')) {
        throw new RefusalError('R08', 'shape', 'conversation');
      }
      const o = facts.objects.get(subject);
      if (!o) throw new RefusalError('R08', 'unknown address', `conversation ${subject}`);
      if (o.kind !== 'tool') throw new RefusalError('R08', 'address of another kind', `conversation ${subject}`);
    } else if (kind === 'wrote') {
      if (typeof subject !== 'string' || detail !== null) {
        throw new RefusalError('R08', 'shape', 'conversation');
      }
    } else if (kind === 'replied') {
      if (subject !== null || typeof detail !== 'string') {
        throw new RefusalError('R08', 'shape', 'conversation');
      }
    }
  }
  return ans;
}

/** The answer of a verifier: its verdict and a detail, nothing else. */
export function validateVerifierAnswer(vfAns, id) {
  const vKeys = Object.keys(vfAns);
  for (const k of vKeys) {
    if (k !== 'verdict' && k !== 'detail') {
      throw new RefusalError('R08', 'shape', `verifier:${id}`);
    }
  }
  if (typeof vfAns.verdict !== 'string' || !VALID_VERIFIER_VERDICTS.has(vfAns.verdict)) {
    throw new RefusalError('R08', 'shape', `verifier:${id}`);
  }
  if (typeof vfAns.detail !== 'string') {
    throw new RefusalError('R08', 'shape', `verifier:${id}`);
  }
  return [id, vfAns.verdict, vfAns.detail];
}
