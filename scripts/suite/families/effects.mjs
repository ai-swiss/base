// Family `e`: declared effects and the code closure of a tool (format 3.4 The level of a tool, The grammar of each
// value; 3.6 The code closure of a tool). The level is the author's statement and is no fact: what the facts show is
// the `Effect` field as written, E222 for a value outside its grammar, N407 for a tool with no line, and the files of
// the code closure as `runs` and `beside` edges and as members of `uses`.

import { rootFace, toolSkill, vector, wayFace } from './uewn-common.mjs';

/** @typedef {import('./uewn-common.mjs').Vector} Vector */

const LEVEL = '3.4 The level of a tool';
const GRAMMAR = '3.4 The grammar of each value';
const CLOSURE = '3.6 The code closure of a tool';
const SCRIPT = 'echo 120\n';

/**
 * A skill folder `booking` with one tool `quote` whose script is `quote.sh`, and the files beside it.
 * @param {string} fields the field lines of the tool, each ended by a line feed
 * @param {Record<string, string>} [beside] more files of the folder, by path relative to it
 * @returns {Record<string, string>}
 */
function booking(fields, beside = {}) {
  /** @type {Record<string, string>} */
  const files = { 'booking/SKILL.md': toolSkill('booking', `Tool: quote\n\n${fields}\nGives the price of a stay.\n`), 'booking/quote.sh': SCRIPT };
  for (const [path, text] of Object.entries(beside)) files[`booking/${path}`] = text;
  return files;
}

/**
 * Each written form of `effects.tsv` on the `Effect:` line of a tool, and the line left out: id and the line.
 * @type {Array<[string, string]>}
 */
const WRITTEN = [
  ['none-alone', 'Effect: (none)'],
  ['none-alone-with-description', 'Effect: (none): computes a price from its inputs'],
  ['none-with-capability', 'Effect: price.compute (none): computes a price'],
  ['read', 'Effect: erp.prices (read): reads the price list'],
  ['local', 'Effect: desk.drafts (local): writes a draft quote'],
  ['local-idempotent', 'Effect: desk.drafts (local, idempotent): writes the draft quote of the booking'],
  ['local-reversible', 'Effect: desk.drafts (local, reversible): writes a draft quote'],
  ['local-idempotent-reversible', 'Effect: desk.drafts (local, idempotent, reversible): writes the draft quote'],
  ['external-idempotent', 'Effect: erp.invoice.send (idempotent): sends the invoice to the customer'],
  ['external-reversible', 'Effect: erp.booking.hold (reversible): holds a room'],
  ['external-idempotent-reversible', 'Effect: erp.booking.hold (idempotent, reversible): holds the room of the booking'],
  ['external-marks-reversed', 'Effect: erp.booking.hold (reversible, idempotent): holds the room of the booking'],
  ['local-marks-reversed', 'Effect: desk.drafts (local, reversible, idempotent): writes the draft quote'],
  ['external-no-parenthetical', 'Effect: erp.invoice.send: sends the invoice to the customer'],
  ['attest', 'Effect: desk.approval (attest): states that the manager approved the price'],
  ['capability-three-segments', 'Effect: erp.invoice.send-now (read): reads the invoice queue'],
  ['capability-digits-and-hyphens', 'Effect: erp-2.v2-rates (read): reads the rates'],
  ['description-with-colons', 'Effect: erp.prices (read): reads: rates, taxes: all'],
  ['tab-after-colon', 'Effect: erp.prices (read):\treads the price list'],
];

/**
 * Values outside the grammar of `Effect:` (E222): id and the line.
 * @type {Array<[string, string]>}
 */
const REFUSED = [
  ['capability-one-segment', 'Effect: erp (read): reads the price list'],
  ['capability-upper-case', 'Effect: Erp.prices (read): reads the price list'],
  ['capability-segment-starts-with-digit', 'Effect: erp.2prices (read): reads the price list'],
  ['capability-empty-segment', 'Effect: erp..prices (read): reads the price list'],
  ['parenthetical-empty', 'Effect: erp.prices (): reads the price list'],
  ['parenthetical-read-local', 'Effect: erp.prices (read, local): reads the price list'],
  ['parenthetical-mark-before-local', 'Effect: desk.drafts (idempotent, local): writes the draft quote'],
  ['parenthetical-word-twice', 'Effect: erp.booking.hold (idempotent, idempotent): holds a room'],
  ['parenthetical-external', 'Effect: erp.invoice.send (external): sends the invoice'],
  ['parenthetical-unknown', 'Effect: erp.invoice.send (unknown): sends the invoice'],
  ['parenthetical-once', 'Effect: erp.invoice.send (once): sends the invoice'],
  ['parenthetical-irreversible', 'Effect: erp.invoice.send (irreversible): sends the invoice'],
  ['parenthetical-upper-case', 'Effect: (None)'],
  ['parenthetical-french', 'Effect: (aucun)'],
  ['parenthetical-no-comma-space', 'Effect: desk.drafts (local,idempotent): writes a draft quote'],
  ['no-space-before-parenthetical', 'Effect: erp.prices(read): reads the price list'],
  ['two-spaces-before-parenthetical', 'Effect: erp.prices  (read): reads the price list'],
  ['space-after-open', 'Effect: erp.prices ( read): reads the price list'],
  ['space-before-close', 'Effect: erp.prices (read ): reads the price list'],
  ['capability-without-description', 'Effect: erp.prices (read)'],
  ['capability-colon-without-description', 'Effect: erp.prices (read):'],
  ['none-colon-without-description', 'Effect: (none):'],
  ['none-then-text-without-colon', 'Effect: (none) computes a price'],
  ['description-alone', 'Effect: computes a price'],
];

/** @returns {Vector[]} */
function forms() {
  return [
    ...WRITTEN.map(([id, line]) => vector(`e:written-${id}`, LEVEL, 'facts', booking(`Script: quote.sh\n${line}\n`))),
    vector('e:unknown-no-effect-line', LEVEL, 'facts', booking('Script: quote.sh\n')),
    vector('e:unknown-connector', LEVEL, 'facts', { 'booking/SKILL.md': toolSkill('booking', 'Tool: mail\n\nConnector: mail\n\nSends the quote.\n') }),
    vector('e:unknown-line-below-text', LEVEL, 'delivery', booking('Script: quote.sh\n\nGives a price.\nEffect: (none)\n')),
    vector('e:effect-twice', '3.4 The field block', 'delivery', booking('Script: quote.sh\nEffect: (none)\nEffect: erp.prices (read): reads the price list\n')),
    ...REFUSED.map(([id, line]) => vector(`e:refused-${id}`, GRAMMAR, 'delivery', booking(`Script: quote.sh\n${line}\n`))),
  ];
}

/** @returns {Vector[]} */
function closures() {
  const effect = 'Script: quote.sh\nEffect: (none)\n';
  const view = '<!-- BASE view pages-3 -->\nA page.\n';
  const second = 'Gives the price of a stay.\n\n## Tool: rates\n\nScript: rates.sh\nEffect: (none)\n\nGives the rates.\n';
  return [
    vector('e:closure-script-alone', CLOSURE, 'delivery', {
      'booking/SKILL.md': toolSkill('booking', 'Tool: quote\n\nScript: bin/quote.sh\nEffect: (none)\n\nGives the price of a stay.\n'), 'booking/bin/quote.sh': SCRIPT,
    }),
    vector('e:closure-files-beside', CLOSURE, 'delivery', booking(effect, { 'rates.csv': 'room,price\n', 'lib/round.sh': 'echo\n' })),
    vector('e:closure-view-left-out', CLOSURE, 'delivery', booking(effect, { 'page.md': view })),
    vector('e:closure-other-instruction-folder-left-out', CLOSURE, 'delivery', booking(effect, { 'desk/AGENTS.md': '# Desk\n', 'desk/list.md': '# List\n' })),
    vector('e:closure-two-tools', CLOSURE, 'delivery', {
      ...booking(effect), 'booking/SKILL.md': toolSkill('booking', `Tool: quote\n\n${effect}\n${second}`), 'booking/rates.sh': SCRIPT,
    }),
    vector('e:closure-connector-tool', CLOSURE, 'delivery', {
      'booking/SKILL.md': toolSkill('booking', 'Tool: mail\n\nConnector: mail\nEffect: mail.send: sends the quote\n\nSends the quote.\n'), 'booking/template.txt': 'Dear guest\n',
    }),
    vector('e:closure-in-need-of-a-follower', CLOSURE, 'delivery', { ...booking(effect), 'AGENTS.md': wayFace('Group booking', 'Follows: booking\n') }),
    vector('e:closure-in-need-of-a-citer', CLOSURE, 'delivery', { ...booking(effect), 'AGENTS.md': wayFace('Group booking', '', 'Price it with [the quote](booking#tool-quote).') }),
    vector('e:closure-not-in-need-of-a-rule', CLOSURE, 'delivery', { ...booking(effect), 'AGENTS.md': rootFace('\n## Rules\n\n### Quotes\n\nApplies to: booking#tool-quote\n\nRound every quote.\n') }),
  ];
}

/** @returns {Vector[]} */
export function vectors() {
  return [...forms(), ...closures()];
}
