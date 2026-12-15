// The walk of a way of working (Part 1, I.5.3, The walk): the files that a session reading by hand opens, in order,
// and the two lists that name every difference between that reading and the `delivered` lines. All three come from
// the facts alone.

import { toolsOfWay } from '../../core/addresses.mjs';
import { splitRowAddress } from '../../core/facts.mjs';
import { cmpBytes } from '../../core/order.mjs';
import { facePath, isSkillFile } from '../../core/paths.mjs';

/** @typedef {{ step: number, label: string | null, address: string, file: string, lines: number | null, bytes: number | null, note: string | null }} Step */

/**
 * The walk of the way of working `obj`: for each part from the root down, its `INDEX.md` when it is a page, then its
 * `AGENTS.md`, then each rule of that face; the way of working; each delivered rule that no face of the walk holds;
 * the texts it follows; what else it uses; its tools; what a delivered rule cites. `labelOf` gives the label of
 * `kinds.tsv` of an address.
 * @param {any} facts @param {any} obj @param {(address: string) => string | null} labelOf
 * @returns {{ walk: Step[], read_not_delivered: { rule: string, cause: string }[], delivered_from_beside: { rule: string, reason: string }[] }}
 */
export function walkOfWay(facts, obj, labelOf) {
  const way = obj.address;
  const reasonOf = (/** @type {string} */ rule) => facts.candidates.find((/** @type {any} */ c) => c.rule === rule && c.way === way)?.reason ?? '';
  const delivered = new Map(facts.delivered.filter((/** @type {any} */ d) => d.way === way).map((/** @type {any} */ d) => [d.rule, reasonOf(d.rule)]));
  /** @type {Step[]} */
  const walk = [];
  const push = (/** @type {Omit<Step, 'step'>} */ s) => walk.push({ step: walk.length + 1, ...s });
  const { notDelivered, onTheWay } = walkDown(facts, obj, delivered, push);
  const wayFile = facts.files.get(obj.file);
  push({ label: 'way of working', address: way, file: obj.file, lines: obj.last - obj.first + 1, bytes: isSkillFile(obj.file) && wayFile ? wayFile.size : null, note: null });
  /** @type {{ rule: string, reason: string }[]} */
  const beside = [];
  for (const [rule, reason] of delivered) {
    const r = facts.objects.get(rule);
    if (onTheWay.has(rule) || !r) continue;
    beside.push({ rule, reason });
    push({ label: 'rule', address: rule, file: r.file, lines: r.last - r.first + 1, bytes: null, note: `delivered from beside: ${reason}` });
  }
  walkUses(facts, way, [...delivered.keys()], { listed: new Set([way, ...onTheWay, ...beside.map((b) => b.rule)]), labelOf, push });
  return { walk, read_not_delivered: notDelivered, delivered_from_beside: beside.sort((x, y) => cmpBytes(x.rule, y.rule)) };
}

/**
 * The way down, from the root to the part of the way of working: for each part its page where it is a view, its
 * face, and each rule of that face, by line, with why it is delivered or not.
 * @param {any} facts @param {any} obj @param {Map<string, string>} delivered @param {(s: Omit<Step, 'step'>) => void} push
 */
function walkDown(facts, obj, delivered, push) {
  const chain = new Set(facts.chainOf(obj.part));
  const replacedBy = new Map(facts.replaced.filter((/** @type {any} */ r) => r.way === obj.address).map((/** @type {any} */ r) => [r.rule, r.replacer]));
  const rules = [...facts.objects.values()].filter((/** @type {any} */ o) => o.kind === 'rule');
  /** @type {{ rule: string, cause: string }[]} */
  const notDelivered = [];
  const onTheWay = new Set();
  const causeOf = (/** @type {any} */ r) => {
    if (!chain.has(r.part)) return 'above its package';
    return replacedBy.has(r.address) ? `replaced by ${replacedBy.get(r.address)}` : 'no scope line holds';
  };
  for (const p of partsDownTo(facts, obj.part)) {
    const index = p === '.' ? 'INDEX.md' : `${p}/INDEX.md`;
    const page = facts.files.get(index);
    if (page && page.cls === 'view') push({ label: 'page', address: p, file: index, lines: null, bytes: page.size, note: 'on the way down' });
    const face = facePath(p);
    push({ label: 'face', address: p, file: face, lines: null, bytes: facts.files.get(face)?.size ?? null, note: 'on the way down' });
    for (const r of rules.filter((/** @type {any} */ o) => o.part === p).sort((/** @type {any} */ x, /** @type {any} */ y) => x.first - y.first)) {
      onTheWay.add(r.address);
      let note = `delivered: ${delivered.get(r.address)}`;
      if (!delivered.has(r.address)) {
        const cause = causeOf(r);
        notDelivered.push({ rule: r.address, cause });
        note = `not delivered: ${cause}`;
      }
      push({ label: 'rule', address: r.address, file: r.file, lines: r.last - r.first + 1, bytes: null, note });
    }
  }
  return { notDelivered, onTheWay };
}

/**
 * The steps after the rules: the texts the way of working follows, what else it uses, its tools, and what a delivered
 * rule cites, each once.
 * @param {any} facts @param {string} way @param {string[]} rules the rules delivered to it
 * @param {{ listed: Set<string>, labelOf: (address: string) => string | null, push: (s: Omit<Step, 'step'>) => void }} walk
 */
function walkUses(facts, way, rules, { listed, labelOf, push }) {
  const step = (/** @type {string} */ address) => {
    if (listed.has(address)) return;
    listed.add(address);
    push(stepOf(facts, way, address, labelOf));
  };
  const uses = facts.uses.filter((/** @type {any} */ u) => u.way === way).map((/** @type {any} */ u) => u.target);
  const followed = (/** @type {string} */ u) => facts.objects.get(u)?.kind === 'way';
  for (const u of uses.filter(followed)) step(u);
  for (const u of uses.filter((target) => !followed(target))) step(u);
  for (const [t] of toolsOfWay(facts, way)) step(t);
  for (const r of rules) {
    for (const e of facts.edgesFrom.get(r) || []) {
      if (e.label === 'replaces' || e.label === 'applies-to') continue;
      const target = facts.objects.get(e.to);
      if (splitRowAddress(e.to).suffix || (target && ['table', 'passage', 'record'].includes(target.kind))) step(e.to);
    }
  }
}

/** The parts from the root down to `part`, by `parent`. @param {any} facts @param {string} part */
function partsDownTo(facts, part) {
  const down = [];
  /** @type {string | null} */
  let cur = part;
  while (cur) {
    down.push(cur);
    if (cur === '.') break;
    cur = facts.parts.get(cur)?.parent || null;
  }
  return down.reverse();
}

/**
 * The step of a thing the way of working uses or a rule cites: a row is read in the lines of its table. M writes a
 * `uses` line only to a thing it read, so a target that names no object is a facts text that M did not write; it is
 * reported by the address and the line, and never read as an object.
 * @param {any} facts @param {string} way @param {string} address @param {(address: string) => string | null} labelOf
 * @returns {Omit<Step, 'step'>}
 */
function stepOf(facts, way, address, labelOf) {
  const { base, suffix } = splitRowAddress(address);
  const objAddr = suffix && !facts.objects.has(address) ? base : address;
  const o = facts.objects.get(objAddr);
  if (!o) {
    const what = objAddr === address ? 'which is no object of the facts' : `whose table ${objAddr} is no object of the facts`;
    throw new Error(`the facts hold ["uses",${JSON.stringify(way)},${JSON.stringify(address)}], ${what}`);
  }
  // A whole information file, or a way of working that is a skill file, is read whole; a section is read by its lines.
  const whole = o.kind === 'information' || (o.kind === 'way' && isSkillFile(o.file));
  const size = facts.files.get(o.file)?.size ?? null;
  return { label: labelOf(address), address, file: o.file, lines: o.file.endsWith('.md') ? o.last - o.first + 1 : null, bytes: whole ? size : null, note: null };
}
