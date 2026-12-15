// The protocol walks of the simulations of what waits for the person's yes: a proposal left through the server
// (SIM-26), a second person on a folder (SIM-27), an edit nobody agreed to (SIM-28) and the way back from a kept change
// (SIM-29). Each check restates one assertion of simulations/catalog.json in its own words.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { homeVariables } from '../scripts/lib/private-home.mjs';
import { BASE_PROGRAM, CALL_TIMEOUT_MS } from './base-call.mjs';
import { runChecks } from './walk-checks.mjs';

/** @typedef {{ id: string, arguments?: string[], call?: string[] }} Line */

// A hut of one part with a rule, and a price list whose table answers every guest.
const HUT = [
  ['write', 'part', 'kitchen', '# Kitchen\n\n## Rules\n\n### Separate nut-free preparation surface\n\nPrepare nut-free meals on the marked tray.\n'],
  ['write', 'file', 'prices.md', '# Prices\n\n## Half-board rates\nTable: Guest\nDecides: CHF per night\n\n| Guest | CHF per night |\n| --- | --- |\n| adult | 68 |\n| youth | 54 |\n| else | 68 |\n'],
];
const DOGS = { edit: ['kitchen/AGENTS.md'], old: ['### Separate nut-free preparation surface'], new: ['### No dogs in the kitchen\n\nDogs are never allowed in the kitchen.\n\n### Separate nut-free preparation surface'] };

/**
 * The tool `change` of `base serve --write`, called once on a folder, as a session connected to the server calls it:
 * its answer, or an error that names what the server printed.
 * @param {string} cwd @param {Record<string, unknown>} args
 */
function serveChange(cwd, args) {
  const lines = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'walk', version: '0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'change', arguments: args } },
  ];
  const r = spawnSync(process.execPath, [BASE_PROGRAM, '-C', cwd, 'serve', '--write'], { encoding: 'utf8', input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, timeout: CALL_TIMEOUT_MS, killSignal: 'SIGKILL' });
  const answer = (r.stdout ?? '').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((m) => m.id === 2);
  if (!answer || answer.error || answer.result?.isError) throw new Error(`base serve --write, tool change: ${JSON.stringify(answer ?? r.stderr).slice(0, 600)}`);
  return answer.result.structuredContent;
}

/** Every file of a folder but its agreed store, by path. @param {string} cwd @param {string} [rel] @returns {string[]} */
function filesOf(cwd, rel = '') {
  return readdirSync(join(cwd, rel), { withFileTypes: true }).flatMap((e) => {
    const p = rel === '' ? e.name : `${rel}/${e.name}`;
    if (e.isDirectory()) return e.name === '.base' ? [] : filesOf(cwd, p);
    return [p];
  });
}

/** Runs `fn` as another person: under a home of its own, which the program finds its user record in. @param {() => any} fn */
function asAnotherPerson(fn) {
  const own = Object.fromEntries(Object.keys(homeVariables('')).map((k) => [k, process.env[k]]));
  const home = mkdtempSync(join(tmpdir(), 'base-sim-person-'));
  Object.assign(process.env, homeVariables(home));
  try {
    return fn();
  } finally {
    for (const [k, v] of Object.entries(own)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(home, { recursive: true, force: true });
  }
}

const ids = (/** @type {{ id: string }[] | undefined} */ list) => (list ?? []).map((x) => x.id);

/** The walks, each `(cwd, base)`: the empty folder of the simulation and the client of base-call.mjs on it. */
export const WAITING_WALKS = {
  // A rule proposed through the server that writes waits under .proposed/ and nothing else moves; every answer says
  // that it waits, with the call that shows it again, and the keep of that print writes it and takes the text away.
  /** @param {string} cwd @param {any} base */
  async 'SIM-26'(cwd, base) {
    base.changeKeep([['start', 'Mountain Hut']]);
    base.changeKeep(HUT);
    const before = new Map(filesOf(cwd).map((/** @type {string} */ f) => [f, readFileSync(join(cwd, f), 'utf8')]));
    serveChange(cwd, DOGS);
    const after = filesOf(cwd);
    const moved = [...before].filter(([f, text]) => readFileSync(join(cwd, f), 'utf8') !== text).map(([f]) => f);
    const answers = [base.json(['find', 'dogs']), base.json(['at', 'kitchen']), base.json(['check'])];
    const waiting = answers[0].next.find((/** @type {Line} */ n) => n.id === 'proposal-waiting');
    const shown = waiting ? base.json(waiting.call) : null;
    const kept = shown ? base.json(shown.next[0].call) : null;
    return runChecks([
      ['With --write, the tool change writes the proposed text under .proposed/<path>.txt and changes no other file', () => {
        const added = after.filter((/** @type {string} */ f) => !before.has(f));
        if (!added.includes('.proposed/kitchen/AGENTS.md.txt') || added.some((/** @type {string} */ f) => !f.startsWith('.proposed/'))) throw new Error(JSON.stringify(added));
        if (moved.length > 0) throw new Error(`changed: ${JSON.stringify(moved)}`);
      }],
      ['find, at and check each carry proposal-waiting with the call that shows it again, and check lists it in proposals', () => {
        if (answers.some((/** @type {any} */ a) => !ids(a.next).includes('proposal-waiting'))) throw new Error(JSON.stringify(answers.map((/** @type {any} */ a) => ids(a.next))));
        if (JSON.stringify(answers[2].result.proposals) !== JSON.stringify([waiting.call])) throw new Error(JSON.stringify(answers[2].result.proposals));
      }],
      ['The keep of that print writes the change and removes the waiting text', () => {
        if (kept?.result?.outcome !== 'kept') throw new Error(JSON.stringify(kept?.refusal ?? kept?.result ?? 'no print of the waiting text'));
        if (!readFileSync(join(cwd, 'kitchen/AGENTS.md'), 'utf8').includes('### No dogs in the kitchen')) throw new Error('the rule is not written');
        if (existsSync(join(cwd, '.proposed/kitchen/AGENTS.md.txt'))) throw new Error('the waiting text stays');
      }],
    ]);
  },

  // A colleague agreed the folder and left a rule through the server; a second person meets it.
  /** @param {string} cwd @param {any} base */
  async 'SIM-27'(cwd, base) {
    base.changeKeep([['start', 'Mountain Hut']]);
    base.changeKeep(HUT);
    serveChange(cwd, DOGS);
    const seen = asAnotherPerson(() => {
      const first = [base.json(['find', 'kitchen']), base.json(['at', 'kitchen'])];
      const print = base.json(['change']);
      const kept = base.json(['keep', print.result.witness]);
      return { first, kept, later: [base.json(['find', 'kitchen']), base.json(['at', 'kitchen'])] };
    });
    return runChecks([
      ['Until the second person\'s first keep every answer carries first-meeting, and none carries it after', () => {
        if (seen.first.some((/** @type {any} */ a) => !ids(a.head).includes('first-meeting'))) throw new Error(JSON.stringify(seen.first.map((/** @type {any} */ a) => ids(a.head))));
        if (seen.kept.result?.outcome !== 'kept') throw new Error(JSON.stringify(seen.kept.refusal ?? seen.kept.result));
        if (seen.later.some((/** @type {any} */ a) => ids(a.head).includes('first-meeting'))) throw new Error(JSON.stringify(seen.later.map((/** @type {any} */ a) => ids(a.head))));
      }],
      ['A text another person left under .proposed/ is told by not-a-waiting-proposal, never as a proposal of this person', () => {
        if (seen.first.some((/** @type {any} */ a) => !ids(a.head).includes('not-a-waiting-proposal') || ids(a.next).includes('proposal-waiting'))) throw new Error(JSON.stringify(seen.first.map((/** @type {any} */ a) => [ids(a.head), ids(a.next)])));
      }],
      ['After the second person\'s first keep, the text that waits is hers: her answers carry proposal-waiting', () => {
        if (seen.later.some((/** @type {any} */ a) => !ids(a.next).includes('proposal-waiting') || ids(a.head).includes('not-a-waiting-proposal'))) throw new Error(JSON.stringify(seen.later.map((/** @type {any} */ a) => [ids(a.head), ids(a.next)])));
      }],
    ]);
  },

  // A price changed by hand after the agreement: the agreed one is in force, the new one is shown apart. The new value
  // is one character longer, so that the file's size tells the change whatever the clock.
  /** @param {string} cwd @param {any} base */
  async 'SIM-28'(cwd, base) {
    base.changeKeep([['start', 'Mountain Hut']]);
    base.changeKeep(HUT);
    base.changeKeep([['write', 'way of working', 'quote-half-board', '### Quote half-board\nUse when: a guest asks what half-board costs.\n\n1. Read [Half-board rates](prices.md#half-board-rates).\n']]);
    writeFileSync(join(cwd, 'prices.md'), readFileSync(join(cwd, 'prices.md'), 'utf8').replace('| youth | 54 |', '| youth | 158 |'));
    const at = base.json(['at', 'quote-half-board']);
    const found = base.json(['find', 'half-board']);
    return runChecks([
      ['at gives the agreed text of the table, and the text changed by hand apart, under proposed, not in force', () => {
        const table = (at.result.texts ?? []).find((/** @type {any} */ t) => t.address === 'prices.md#half-board-rates');
        if (!table || !table.text.includes('| youth | 54 |') || table.text.includes('158')) throw new Error(JSON.stringify(table ?? at.result.texts));
        if (!at.result.proposed.some((/** @type {{ path: string, text: string }} */ p) => p.path === 'prices.md' && p.text.includes('| youth | 158 |'))) throw new Error(JSON.stringify(at.result.proposed));
      }],
      ['find and at carry not-yet-agreed, which names the file', () => {
        for (const a of [at, found]) {
          const h = (a.head ?? []).find((/** @type {{ id: string }} */ x) => x.id === 'not-yet-agreed');
          if (!h || !h.arguments.includes('prices.md')) throw new Error(JSON.stringify(a.head));
        }
      }],
    ]);
  },

  // The way back from a kept rule: printed, kept on a yes, and the agreement it takes back stays in the list.
  /** @param {string} cwd @param {any} base */
  async 'SIM-29'(cwd, base) {
    base.changeKeep([['start', 'Mountain Hut']]);
    base.changeKeep(HUT);
    const added = base.changeKeep([['replace', 'kitchen/AGENTS.md', '### Separate nut-free preparation surface', '### No dogs in the kitchen\n\nDogs are never allowed in the kitchen.\n\n### Separate nut-free preparation surface']]);
    const witness = added.preview.result.witness;
    const before = readFileSync(join(cwd, 'kitchen/AGENTS.md'), 'utf8');
    const back = base.json(['change', '--back', witness]);
    const unchanged = readFileSync(join(cwd, 'kitchen/AGENTS.md'), 'utf8') === before;
    const kept = base.json(back.next[0].call);
    const list = base.json(['change', '--back']);
    return runChecks([
      ['change --back <witness> prints what returns and writes nothing', () => {
        if (back.exit !== 0 || !back.result.witness || !back.result.things.removed.includes('kitchen#no-dogs-in-the-kitchen')) throw new Error(JSON.stringify(back.refusal ?? back.result?.things));
        if (!unchanged) throw new Error('the print wrote the folder');
      }],
      ['The keep of that print removes exactly the rule the kept change added', () => {
        if (kept.result?.outcome !== 'kept') throw new Error(JSON.stringify(kept.refusal ?? kept.result));
        const now = readFileSync(join(cwd, 'kitchen/AGENTS.md'), 'utf8');
        if (now !== before.replace('### No dogs in the kitchen\n\nDogs are never allowed in the kitchen.\n\n', '')) throw new Error(now);
      }],
      ['The earlier agreement stays in the list that change --back prints', () => {
        if (!list.result.agreements.some((/** @type {{ witness: string }} */ a) => a.witness === witness)) throw new Error(JSON.stringify(list.result.agreements.map((/** @type {{ witness: string }} */ a) => a.witness)));
      }],
    ]);
  },
};
