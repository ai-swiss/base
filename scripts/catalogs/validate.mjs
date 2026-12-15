// What the two catalogs and their French tables must be before a page is built from them. Every function here is
// pure: it takes the parsed files and returns a list of problems, one sentence each, naming the file and the entry.
// scripts/build-catalogs.mjs stops on the first list that is not empty.

import { schemaProblems } from './schema.mjs';

// The text sections of a mechanism, in the order the page shows them, and the key of docs/mechanisms.json that fills
// each one. The page renders these sections in this order, except `base_does`, which it shows in the technical
// drawer; test/verify-docs.mjs reads the list back from the page. A key renamed in the data and not here (or the
// reverse) stops the build rather than rendering an empty section.
export const MECHANISM_SECTIONS = [
  { title: 'What it is', key: 'what' },
  { title: 'Why it matters', key: 'why' },
  { title: 'Real-world ask', key: 'user_says' },
  { title: 'What BASE does', key: 'base_does' },
];

/** Throws one error that lists every problem, under `header`, when there is one. */
export function stopOn(problems, header) {
  if (problems.length) throw new Error(`build-catalogs: ${header}:\n${problems.join('\n')}`);
}

/**
 * docs/mechanisms.json: its shape (docs/mechanisms.schema.json), then the links between its entries. `docExists`
 * says whether a path of the repository exists.
 */
export function mechanismsProblems(data, schema, docExists) {
  const shape = schemaProblems(schema, data, 'docs/mechanisms.json');
  if (shape.length) return shape;
  const problems = [];
  const ids = (list) => new Set(list.map((e) => e.id));
  const pillars = ids(data.pillars);
  const levels = ids(data.guarantee_levels);
  const natures = ids(data.natures);
  const doors = ids(data.doors);
  const mechanisms = ids(data.mechanisms);
  for (const [i, m] of data.mechanisms.entries()) {
    const where = `docs/mechanisms.json mechanisms[${i}] (${m.id})`;
    if (!pillars.has(m.pillar)) problems.push(`${where}: pillar "${m.pillar}" is not among the pillars`);
    if (!levels.has(m.guarantee_level)) problems.push(`${where}: guarantee_level "${m.guarantee_level}" is not among guarantee_levels`);
    if (!natures.has(m.nature)) problems.push(`${where}: nature "${m.nature}" is not among natures`);
    for (const door of m.doors) if (!doors.has(door)) problems.push(`${where}: door "${door}" is not among doors`);
  }
  // The roles of the view "What can I ask": each names mechanisms of this catalog and documents that exist.
  for (const [i, r] of data.roles.entries()) {
    const where = `docs/mechanisms.json roles[${i}] (${r.id})`;
    for (const id of r.mechanisms) if (!mechanisms.has(id)) problems.push(`${where}: mechanism "${id}" is not in the catalog`);
    for (const path of r.docs) {
      if (!/^(?:[A-Z-]+|docs\/[a-z0-9-]+)\.md$/.test(path) || !docExists(path)) problems.push(`${where}: document "${path}" is not an English document the portal embeds (a .md at the root or under docs/)`);
    }
  }
  return problems;
}

const SIMULATION_TEXT_KEYS = ['id', 'slug', 'title', 'persona', 'stage', 'door', 'user_goal'];
// `surface` is a list of the surface ids of test/checks/axes.json, as the index of checks reads it. A simulation that
// has no assertion at tier 0 says why in `no_tier0`: it is decided in conversation alone, by the scenes that play it.
const SIMULATION_LIST_KEYS = ['mechanisms', 'user_turns', 'surface'];
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isTextList = (v) => Array.isArray(v) && v.length > 0 && v.every(isText);

/**
 * What a simulation says of its tier 0 and of the statements it holds: assertions, or in no_tier0 why it has none; the
 * statements it holds, or in no_holds why it holds none. One with no tier 0 holds nothing: its statements are those of
 * the conversation checks its scenes give units to.
 * @param {any} s @param {string} where
 */
function tierZeroProblems(s, where) {
  const problems = [];
  const none = isText(s.no_tier0);
  if (none ? !(Array.isArray(s.assertions) && s.assertions.length === 0) : !isTextList(s.assertions)) problems.push(`${where}: "assertions" must be a non-empty list of texts, or an empty list with "no_tier0" saying why`);
  const holds = Array.isArray(s.holds) && s.holds.length > 0 && s.holds.every(isText);
  const said = [holds, isText(s.no_holds), none].filter(Boolean).length;
  if (said !== 1) problems.push(`${where}: a simulation holds statements ("holds"), says in "no_holds" why it holds none, or has no tier 0 ("no_tier0"), and only one of these`);
  return problems;
}

/** simulations/catalog.json, and the ids it shares with docs/mechanisms.json (mechanisms and doors). */
export function simulationsProblems(sim, mech) {
  const problems = [];
  const file = 'simulations/catalog.json';
  for (const key of ['title', 'subtitle']) if (!isText(sim[key])) problems.push(`${file}: "${key}" is missing or empty`);
  for (const key of ['tiers', 'personas', 'stages', 'simulations']) {
    if (!Array.isArray(sim[key]) || sim[key].length === 0) problems.push(`${file}: "${key}" is missing or empty`);
  }
  if (problems.length) return problems;
  const textKeys = (list, name, keys) => list.forEach((e, i) => {
    for (const key of keys) {
      if (key === 'id' && name === 'tiers' ? !Number.isInteger(e.id) : !isText(e[key])) problems.push(`${file} ${name}[${i}]${isText(e.id) ? ` (${e.id})` : ''}: "${key}" is missing or empty`);
    }
  });
  textKeys(sim.tiers, 'tiers', ['id', 'name', 'cost', 'summary']);
  textKeys(sim.personas, 'personas', ['id', 'name', 'role', 'mindset']);
  textKeys(sim.stages, 'stages', ['id', 'name']);
  sim.personas.forEach((p, i) => { if (!isTextList(p.red_lines)) problems.push(`${file} personas[${i}] (${p.id}): "red_lines" must be a non-empty list of texts`); });
  const personas = new Set(sim.personas.map((p) => p.id));
  const stages = new Set(sim.stages.map((s) => s.id));
  const mechanisms = new Set(mech.mechanisms.map((m) => m.id));
  const doors = new Set(mech.doors.map((d) => d.id));
  sim.simulations.forEach((s, i) => {
    const where = `${file} simulations[${i}]${isText(s.id) ? ` (${s.id})` : ''}`;
    for (const key of SIMULATION_TEXT_KEYS) if (!isText(s[key])) problems.push(`${where}: "${key}" is missing or empty`);
    for (const key of SIMULATION_LIST_KEYS) if (!isTextList(s[key])) problems.push(`${where}: "${key}" must be a non-empty list of texts`);
    problems.push(...tierZeroProblems(s, where));
    if (isText(s.persona) && !personas.has(s.persona)) problems.push(`${where}: persona "${s.persona}" is not among personas`);
    if (isText(s.stage) && !stages.has(s.stage)) problems.push(`${where}: stage "${s.stage}" is not among stages`);
    if (isText(s.door) && !doors.has(s.door)) problems.push(`${where}: door "${s.door}" is not among the doors of docs/mechanisms.json`);
    for (const id of Array.isArray(s.mechanisms) ? s.mechanisms : []) {
      if (!mechanisms.has(id)) problems.push(`${where}: mechanism "${id}" is not in docs/mechanisms.json`);
    }
  });
  return problems;
}

/** What a French text of the portal must be: present, and written by the typographic rules of the repository. */
export function frenchTextProblems(where, val) {
  if (typeof val !== 'string' || val.trim() === '') return [`${where}: missing or empty French text`];
  const issues = [];
  if (/[\u2014\u2013\u00a0\u202f]/.test(val)) issues.push(`${where}: forbidden dash or NBSP in "${val.slice(0, 60)}"`);
  if (/\s[;:!?»]|«\s/.test(val)) issues.push(`${where}: spaced French punctuation in "${val.slice(0, 60)}"`);
  if (/\d%/.test(val)) issues.push(`${where}: missing space before % in "${val.slice(0, 60)}"`);
  if (/ce n['\u2019]est pas/i.test(val)) issues.push(`${where}: forbidden "ce n'est pas" in "${val.slice(0, 60)}"`);
  return issues;
}

// Each French table, by the English list it translates: `file` and `section` say where the French entry is, `list`
// gives the English entries, and `keys` the texts each French entry must hold. `id` is the key of an entry.
const FRENCH_TABLE = [
  { file: 'docs/mechanisms.fr.json', section: 'roles', list: (c) => c.mech.roles, keys: ['title', 'badge', 'summary', 'prompt'] },
  { file: 'docs/mechanisms.fr.json', section: 'primitives', list: (c) => c.mech.primitives, keys: ['name', 'summary'] },
  { file: 'docs/mechanisms.fr.json', section: 'doors', list: (c) => c.mech.doors, keys: ['short', 'label', 'summary'] },
  { file: 'docs/mechanisms.fr.json', section: 'natures', list: (c) => c.mech.natures, keys: ['label', 'summary'] },
  { file: 'docs/mechanisms.fr.json', section: 'guarantee_levels', list: (c) => c.mech.guarantee_levels, keys: ['label', 'summary'] },
  { file: 'docs/mechanisms.fr.json', section: 'pillars', list: (c) => c.mech.pillars, keys: ['name', 'short_name', 'summary'] },
  { file: 'docs/mechanisms.fr.json', section: 'mechanisms', list: (c) => c.mech.mechanisms, keys: ['name', 'tagline', 'what', 'why', 'user_says', 'base_does', 'guarantee', 'limit', 'example_title'] },
  { file: 'simulations/catalog.fr.json', section: 'tiers', list: (c) => c.sim.tiers, keys: ['name', 'cost', 'summary'] },
  { file: 'simulations/catalog.fr.json', section: 'personas', list: (c) => c.sim.personas, keys: ['name', 'role', 'mindset'] },
  { file: 'simulations/catalog.fr.json', section: 'stages', list: (c) => c.sim.stages, keys: ['name'] },
  { file: 'simulations/catalog.fr.json', section: 'simulations', list: (c) => c.sim.simulations, keys: ['title', 'user_goal'], lists: ['assertions'], optional: ['no_tier0'] },
];

/** Every French text the portal shows exists, is written by the rules, and every list has the length of its English. */
export function frenchProblems(mech, mechFr, sim, simFr) {
  const issues = [];
  const fr = { 'docs/mechanisms.fr.json': mechFr, 'simulations/catalog.fr.json': simFr };
  for (const s of MECHANISM_SECTIONS) issues.push(...frenchTextProblems(`docs/mechanisms.fr.json sections.${s.key}`, mechFr.sections && mechFr.sections[s.key]));
  for (const row of FRENCH_TABLE) {
    const table = fr[row.file][row.section] || {};
    for (const en of row.list({ mech, sim })) issues.push(...frenchEntryProblems(row, en, table[String(en.id)]));
  }
  return issues;
}

/**
 * What one French entry lacks against its English one: its texts, those the English gives of its optional keys, its lists.
 * @param {any} row @param {any} en @param {any} entry
 */
function frenchEntryProblems(row, en, entry) {
  /** @type {string[]} */
  const issues = [];
  const where = `${row.file} ${row.section}.${en.id}`;
  const keys = [...row.keys, ...(row.optional ?? []).filter((k) => en[k] !== undefined)];
  for (const key of keys) issues.push(...frenchTextProblems(`${where}.${key}`, entry && entry[key]));
  for (const key of row.lists || []) {
    if (!entry || !Array.isArray(entry[key]) || entry[key].length !== en[key].length) issues.push(`${where}.${key}: expected ${en[key].length} items`);
    else entry[key].forEach((text, i) => issues.push(...frenchTextProblems(`${where}.${key}[${i}]`, text)));
  }
  return issues;
}

// ---------------------------------------------------------------------------
// Parity of English and French where a text states a guarantee or where it stops. A French text that drops a
// sentence, a code, a flag, a variable or a refusal of its English weakens the statement for its readers; this check
// names each such drop.

// The texts that bound a guarantee, by the English list and the French table that translates it.
const BOUNDING = [
  { file: 'docs/mechanisms.fr.json', section: 'mechanisms', list: (c) => c.mech.mechanisms, keys: ['guarantee', 'limit'] },
  { file: 'docs/mechanisms.fr.json', section: 'doors', list: (c) => c.mech.doors, keys: ['summary'] },
  { file: 'docs/mechanisms.fr.json', section: 'guarantee_levels', list: (c) => c.mech.guarantee_levels, keys: ['summary'] },
  { file: 'docs/mechanisms.fr.json', section: 'natures', list: (c) => c.mech.natures, keys: ['summary'] },
  { file: 'simulations/catalog.fr.json', section: 'tiers', list: (c) => c.sim.tiers, keys: ['summary'] },
];
// The texts that may name a refusal or a finding by its code; every code must be kept.
const CODED = [
  { file: 'docs/mechanisms.fr.json', section: 'mechanisms', list: (c) => c.mech.mechanisms, keys: ['tagline', 'what', 'why', 'base_does', 'guarantee', 'limit'] },
];
// Words of a safety limit and how French says them: an English text that holds the first holds a French that
// holds the second.
const LIMIT_WORDS = [
  { en: /\bsandbox/i, fr: /bac à sable|cloisonn|confin/i, name: 'sandbox' },
  { en: /\bnot (?:be )?covered by a witness|\bno witness\b/i, fr: /témoin/i, name: 'witness' },
];

const CODES = /(?<![\w-])([RENW]\d{2,3})(?![\w-])/g;

/** The tokens of a text that a translation keeps as they are. */
export function keptTokens(text) {
  const out = new Set();
  for (const m of text.matchAll(/`([^`]+)`/g)) {
    // A word of an interface between backticks (`Keep`, `Copy link`) is translated with the interface.
    if (!/^[A-Z][a-z]+(?: [a-z]+)*$/.test(m[1])) out.add(m[1]);
  }
  const bare = text.replace(/`[^`]*`/g, ' ');
  for (const m of bare.matchAll(/(?<![\w-])(--[a-z][a-z0-9-]*|\$?[A-Z][A-Z0-9]*_[A-Z0-9_]+|\$[A-Z][A-Z0-9_]*)/g)) out.add(m[1]);
  for (const m of bare.matchAll(CODES)) out.add(m[1]);
  return out;
}

// Sentences, counted alike in both languages: a code span or a parenthesis cannot end one, and `;` and `:` end one as
// `.` does, since a French translation may join two English sentences with either.
const sentences = (text) => text.replace(/`[^`]*`/g, 'C').replace(/\([^()]*\)/g, 'P').split(/(?<=[.;:!?])\s+/).filter((s) => s.trim()).length;
// A placeholder between angle brackets is a word, and is translated: `<address>` is `<adresse>` in French.
const shape = (text) => text.replace(/<[^<>]*>/g, '<>');

/** The drops of the French catalogs, one line each. */
export function parityProblems(mech, mechFr, sim, simFr) {
  const fr = { 'docs/mechanisms.fr.json': mechFr, 'simulations/catalog.fr.json': simFr };
  const problems = [];
  const each = (rows, check) => {
    for (const row of rows) {
      for (const en of row.list({ mech, sim })) {
        const entry = (fr[row.file][row.section] || {})[String(en.id)] || {};
        for (const key of row.keys) {
          if (typeof en[key] === 'string' && typeof entry[key] === 'string') check(`${row.file} ${row.section}.${en.id}.${key}`, en[key], entry[key]);
        }
      }
    }
  };
  each(BOUNDING, (where, en, frText) => {
    const missing = [...keptTokens(en)].filter((tok) => !shape(frText).includes(shape(tok)));
    if (missing.length) problems.push(`${where}: the French drops ${missing.map((tok) => `"${tok}"`).join(', ')}`);
    for (const word of LIMIT_WORDS) if (word.en.test(en) && !word.fr.test(frText)) problems.push(`${where}: the English states a limit about the ${word.name}; the French does not`);
    const [ne, nf] = [sentences(en), sentences(frText)];
    if (nf < ne) problems.push(`${where}: ${ne} sentences in English, ${nf} in French; translate each one`);
  });
  each(CODED, (where, en, frText) => {
    const missing = [...en.matchAll(CODES)].map((m) => m[1]).filter((code) => !frText.includes(code));
    if (missing.length) problems.push(`${where}: the French drops the code ${[...new Set(missing)].join(', ')}`);
  });
  return [...new Set(problems)];
}
