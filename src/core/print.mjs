// The text form of `change`, `keep` and `undo` (Part 1, I.5.7 to I.5.9): a function of the envelope alone, as every
// text form is (src/core/text-form.mjs), with the kernels the program carries, each shown as one line (2.3, rule 8). The order of the lines is that of 4.1.5; the bytes of the text form
// are fixed by the interface suite when it is generated (lot V5h).

import { changeWithNamedKernels, newFileLines, patchWithNamedKernels, withNamedKernels } from './named-kernels.mjs';
import { callText } from './next.mjs';

/** A value on one line: each control character but the tab written as a backslash, `u` and four hexadecimal digits. */
const esc = (/** @type {string} */ s) =>
  [...String(s)]
    .map((ch) => {
      const c = ch.charCodeAt(0);
      const control = (c < 0x20 && c !== 0x09) || (c >= 0x7f && c <= 0x9f);
      return control ? `\\u${c.toString(16).padStart(4, '0')}` : ch;
    })
    .join('');
const firstThree = (/** @type {string[]} */ paths) => `${paths.slice(0, 3).join(', ')}${paths.length > 3 ? ', ...' : ''}`;
const count = (/** @type {string} */ label, /** @type {string[]} */ paths) => (paths.length ? [`${label}: ${paths.length} (${firstThree(paths)})`] : []);

/** The text of a call as the program prints it, `base` and its words quoted; a word with a control character as written. */
function callLine(/** @type {string[]} */ words) {
  try {
    return callText(words);
  } catch {
    return ['base', ...words].map(esc).join(' ');
  }
}

/**
 * The part a thing stands in, from its address: a rule stands in the part whose face holds it, a part in its parent,
 * any other thing in the folder that holds its file or its skill folder.
 * @param {string} address @param {string} label
 */
function partOf(address, label) {
  const base = address.includes('#') ? address.slice(0, address.indexOf('#')) : address;
  if (label === 'rule') return base;
  if (base === '.') return '.';
  return base.includes('/') ? base.slice(0, base.lastIndexOf('/')) : '.';
}

/** A finding `{ place, code, message, argument }` (or legacy tuple) on one line. @param {any} f */
function findingText(f) {
  const { place, code, message, argument: arg } = f;
  const argument = arg ? ` ${esc(arg)}` : '';
  return `${esc(place)}: ${code} ${esc(message)}${argument}`;
}

/** `n <word>` with the plural of the word where n is not 1. @param {number} n @param {string} one @param {string} many */
const counted = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * The agreement list (Part 1, I.5.7, line 1): every path, then each tool with its effect and the size of its code
 * closure, each permission key of a header, each harness file.
 * @param {any} a @param {string[]} out
 */
function agreementLines(a, out) {
  for (const p of a.paths) out.push(`  ${esc(p)}`);
  for (const t of a.tools) out.push(`  tool: ${esc(t.address)}  effect: ${esc(t.effect)}  code: ${counted(t.files, 'file', 'files')}, ${t.bytes} bytes`);
  for (const k of a.keys) out.push(`  ${esc(k.path)}  asks the harness to pre-approve: ${esc(k.key)}`);
  for (const h of a.harness_files) out.push(`  ${esc(h)}  read by a harness, outside BASE`);
}

/** The heading line of a thing added or changed: its mark, label, title and part. @param {string} mark @param {any} x */
const thingHead = (mark, x) => `${mark} ${x.label}  "${esc(x.title)}"  in ${esc(partOf(x.address, x.label))}`;

/** The lines of the patch of a print. @param {any} r @returns {string[]} */
const patchLines = (r) => (r.patch ? r.patch.replace(/\n$/, '').split('\n') : []);

/** Candidate file path(s) holding a thing, from its address and label. @param {string} address @param {string} label */
function filesHolding(address, label) {
  const base = address.includes('#') ? address.slice(0, address.indexOf('#')) : address;
  const face = (/** @type {string} */ p) => (p === '.' ? 'AGENTS.md' : `${p}/AGENTS.md`);
  if (label === 'part' || label === 'rule') return [face(base)];
  if (label === 'way of working') return address.includes('#') ? [face(base)] : [`${base}/SKILL.md`];
  if (label === 'tool') return [`${base}/SKILL.md`, face(base)];
  return [base];
}

/**
 * Each thing added, its text indented under it, then what a rule reaches or how many rules a way of working
 * receives; the pairs they explain are added to `explained`, so the reach block does not say them twice. A text whose
 * every line is a line of its own new file in the patch is not shown here: the patch shows it, once.
 * @param {any} r @param {Set<string>} explained @param {string[]} out
 */
function addedLines(r, explained, out) {
  const created = newFileLines(patchLines(r));
  for (const x of r.things.added) {
    out.push(thingHead('+', x));
    /** @type {string[]} */
    const text = x.text === '' ? [] : x.text.split('\n');
    const inOwnNewFile = filesHolding(x.address, x.label).some((f) => {
      const lines = created.get(f);
      return lines !== undefined && text.every((line) => lines.has(line));
    });
    if (!inOwnNewFile) for (const line of withNamedKernels(text)) out.push(`    ${esc(line)}`);
    if (x.label === 'rule') ruleReach(x, explained, out);
    else if (x.label === 'way of working') wayReach(r, x, explained, out);
  }
}

/** What an added rule reaches. @param {any} x @param {Set<string>} explained @param {string[]} out */
function ruleReach(x, explained, out) {
  if (x.reaches.length) out.push(`reaches: ${x.reaches.map(esc).join(', ')}`);
  for (const y of x.reaches) explained.add(`${y}\0${x.address}`);
}

/** How many rules an added way of working receives. @param {any} r @param {any} x @param {Set<string>} explained @param {string[]} out */
function wayReach(r, x, explained, out) {
  const gained = r.reach.find((/** @type {any} */ e) => e.x === x.address)?.gained ?? [];
  out.push(`receives ${counted(gained.length, 'rule', 'rules')}`);
  for (const rule of gained) explained.add(`${x.address}\0${rule}`);
}

/** The things changed with their lines, then those removed and moved, the marks and the example lines. @param {any} t @param {string[]} out */
function otherThingLines(t, out) {
  for (const x of t.changed) {
    out.push(thingHead('~', x));
    const { removed, added } = changeWithNamedKernels(x.removed, x.added);
    for (const line of removed) out.push(`    - ${esc(line)}`);
    for (const line of added) out.push(`    + ${esc(line)}`);
  }
  for (const a of t.removed) out.push(`- ${esc(a)}`);
  for (const m of t.moved) {
    out.push(`${esc(m.from)} -> ${esc(m.to)}`);
  }
  for (const w of t.no_longer_offered) out.push(`no longer offered: ${esc(w)}`);
  for (const w of t.offered_again) out.push(`offered again: ${esc(w)}`);
  for (const e of t.examples_added) out.push(`+ example line  ${esc(e)}`);
  for (const e of t.examples_removed) out.push(`- example line  ${esc(e)}`);
}

/** The rules each delivery target gains and loses that no added thing explains, else `reaches nothing else`. */
function deliveryLines(/** @type {any[]} */ reach, /** @type {Set<string>} */ explained, /** @type {string[]} */ out) {
  const more = [];
  for (const e of reach) {
    for (const rule of e.gained) if (!explained.has(`${e.x}\0${rule}`)) more.push(`reaches: ${esc(e.x)}  + ${esc(rule)}`);
    for (const rule of e.lost) more.push(`reaches: ${esc(e.x)}  - ${esc(rule)}`);
  }
  out.push(...(more.length ? more : ['reaches nothing else']));
}

/** The findings gained, each stopped one with its repair, then those gone. @param {any} f @param {string[]} out */
function findingLines(f, out) {
  for (const g of f.gained) {
    out.push(`+ ${findingText(g)}`);
    if (g.repair) out.push(`  repair: ${esc(g.repair)}`);
  }
  if (f.gained.length === 0) out.push('No new finding.');
  for (const g of f.gone) out.push(`- ${findingText(g)}`);
}

/** The needs, code, files and references of the reach block. @param {any} r @param {string[]} out */
function restLines(r, out) {
  for (const n of r.needs) {
    const records = n.records ? `: ${counted(n.records, 'record now predates', 'records now predate')} it` : '';
    out.push(`need of ${esc(n.x)} changed${records}`);
  }
  for (const p of r.code) out.push(`code changed: ${esc(p)}`);
  for (const f of r.files) out.push(`${esc(f.path)}  +${f.added} -${f.removed}`);
  if (r.references.rewritten) out.push(`references rewritten: ${r.references.rewritten}`);
  for (const b of r.references.broken) out.push(`${esc(b.path)}:${b.line}  ${esc(b.reference)}`);
  if (r.references.not_followed.length) out.push(`references not followed in: ${r.references.not_followed.map(esc).join(', ')}`);
}

/**
 * The reach block (Part 1, I.5.7): things, the rules each delivery target gains and loses beyond those an added rule
 * reaches, findings, needs, code, files and references.
 * @param {any} r @param {string[]} out
 */
function reachLines(r, out) {
  const explained = new Set();
  addedLines(r, explained, out);
  otherThingLines(r.things, out);
  deliveryLines(r.reach, explained, out);
  findingLines(r.findings, out);
  restLines(r, out);
}

/** The case line of a first agreement or of an agreed state that replaces an unreadable one. @param {any} r @param {any} envelope */
function caseLines(r, envelope) {
  if (r.case === 'first agreement') return ['first agreement'];
  if (r.case !== 'replaces an unreadable agreed state') return [];
  const cause = (envelope?.head ?? []).find((/** @type {any} */ h) => h.id === 'agreed-state-unreadable')?.arguments?.[0];
  return [cause ? `replaces an unreadable agreed state: ${esc(cause)}` : 'replaces an unreadable agreed state:'];
}

/** The lines that read K, the disk and the stores (Part 1, I.5.7, lines 4 to 8). @param {any} r @param {string[]} out */
function diskLines(r, out) {
  for (const p of r.cited) out.push(`cited, not yet agreed: ${esc(p)} (${callLine(['change', '--only', p])})`);
  for (const p of r.also_changed) out.push(`also changed on the disk: ${esc(p)}, not in this proposal (${callLine(['change', '--only', p])})`);
  for (const p of r.pages.edited) out.push(`page edited by hand: ${esc(p)}`);
  for (const p of r.pages.not_written) out.push(`page not written: a hand file stands at ${esc(p)}`);
  out.push(...count('pages to refresh', r.pages.refresh.map(esc)), ...count('pages to remove', r.pages.remove.map(esc)));
  if (r.commit) out.push(`keep commits on ${esc(r.commit.branch)}: ${esc(r.commit.subject)}`);
  // A root below the top of its repository: the yes writes into that repository, which the line names.
  if (r.commit?.repository) out.push(`in the repository: ${esc(r.commit.repository)}`);
  if (!r.commit && r.not_agree) out.push(`keep will place and not agree: ${esc(r.not_agree)}`);
  if (r.hooks.length) out.push(`hooks not run: ${r.hooks.map(esc).join(', ')}`);
  const binds = Object.entries(r.binds_nothing);
  const counts = binds.map(([cls, n]) => esc(cls).concat(' ', String(n)));
  if (binds.length) out.push(`also changed, binds nothing: ${counts.join(', ')}`);
}

/** The refusal `keep` would give, the witness or `unchanged`, then the patch. @param {any} r @param {string[]} out */
function witnessLines(r, out) {
  if (r.refused) out.push(`keep would be refused: ${esc(r.refused)}`);
  if (r.witness) out.push(`proposed, not written. Witness ${r.witness}`);
  else out.push('unchanged');
  if (r.witness && r.waits.length === 0) out.push('this proposal waits nowhere');
  out.push(...patchWithNamedKernels(patchLines(r)).map(esc));
}

/**
 * The framed lines of a `change` print (X107): opens with `lines: <n>` and closes with `end of print` (AR1 A fixed
 * English tokens), where `<n>` is the total number of lines of the print, framing included.
 * @param {any} r @param {any} [envelope] @returns {string[]}
 */
/** Format one `{ value, seen_by }` environment field. @param {any} f */
const envField = (f) => `${esc(f?.value ?? '-')} (${esc(f?.seen_by ?? '-')})`;

/** Render environment probe lines. @param {any} env @param {string[]} out */
export function renderEnvironment(env, out) {
  if (!env || typeof env !== 'object') return;
  out.push(`environment: binding=${envField(env.binding)}`);
  for (const [label, key] of [['git', 'git'], ['sync', 'sync'], ['hard links', 'hard_links'], ['language', 'language']]) {
    out.push(`  ${label}: ${envField(env[key])}`);
  }
}

/** Format provenance-labeled `who` entries. @param {any[]} who */
function formatWho(who) {
  if (!Array.isArray(who) || who.length === 0) return '';
  const joined = who.map((w) => `${esc(w.label)} ${esc(w.value)}`).join('; ');
  return `  [${joined}]`;
}

/** Render `change --back` agreement & lock-release list in text form. @param {any} r */
function renderAgreementsList(r) {
  const out = [`binding: ${esc(r.binding ?? '-')}`];
  if (r.last_agreed) out.push(`last agreed: ${esc(r.last_agreed)}`);
  if (r.clock_note) out.push(`clock note: ${esc(r.clock_note)}`);
  const items = Array.isArray(r.agreements) ? r.agreements : [];
  out.push(`agreements: ${items.length}`);
  for (const a of items) {
    if (a.kind === 'missing-manifest') {
      out.push(`  missing manifest: ${esc(a.digest)}`);
      continue;
    }
    const call = Array.isArray(a.call) ? `  (${callLine(a.call)})` : '';
    out.push(`  ${esc(a.date ?? '-')}  ${esc(a.subject ?? '-')}${formatWho(a.who)}${call}`);
  }
  return `${out.join('\n')}\n`;
}

/** @param {any} r @param {any} [envelope] */
export function changePrintLines(r, envelope) {
  const res = Array.isArray(r.pages) ? { ...r, pages: { refresh: [], remove: [], edited: [], not_written: [] } } : r;
  const out = [];
  if (typeof res.kernel_language === 'string') out.push(`kernel language: ${esc(res.kernel_language)}`);
  if (typeof res.kernel_notice === 'string') out.push(esc(res.kernel_notice));
  out.push(...caseLines(res, envelope));
  if (res.environment) renderEnvironment(res.environment, out);
  if (res.agreement) agreementLines(res.agreement, out);
  for (const t of res.trust) out.push(`trust: ${esc(t.text)}`);
  reachLines(res, out);
  diskLines(res, out);
  witnessLines(res, out);
  const total = out.length + 2;
  return [`lines: ${total}`, ...out, 'end of print'];
}

/**
 * The print of `change` (Part 1, I.5.7; X107), framed with `lines: <n>` and `end of print`.
 * @param {any} r @param {any} [envelope]
 */
export function renderChange(r, envelope) {
  if (Object.hasOwn(r, 'agreements')) return renderAgreementsList(r);
  if (!Object.hasOwn(r, 'patch')) return null;
  return `${changePrintLines(r, envelope).join('\n')}\n`;
}

/** The outcome line of `keep`, one per path not placed where it names them. @param {any} r */
function keepOutcome(r) {
  if (r.outcome === 'placed, not agreed') return [`placed, not agreed: ${esc(r.reason ?? '')}`];
  if (r.outcome === 'kept; not placed') return r.not_placed.map((/** @type {any} */ n) => `kept; not placed: ${esc(n.path)} ${esc(n.reason)}`);
  return [r.outcome, ...(r.not_placed ?? []).map((/** @type {any} */ n) => `not placed: ${esc(n.path)} ${esc(n.reason)}`)];
}

/** The page lines of `keep` and `undo`. @param {any} pg @param {string[]} out */
function pageLines(pg, out) {
  if (!pg) return;
  if (pg.refreshed) out.push(`pages refreshed: ${pg.refreshed}`);
  if (pg.removed) out.push(`pages removed: ${pg.removed}`);
  for (const p of pg.replaced ?? []) out.push(`page edited by hand, replaced: ${esc(p)}`);
  for (const p of pg.not_written ?? []) out.push(`page not written: a hand file stands at ${esc(p)}`);
  if (pg.not_committed) out.push(`pages not committed, ignored by git: ${pg.not_committed}`);
}

/** The answer of `keep` (Part 1, I.5.8): its outcome line, the paths not placed, the pages, the files removed. @param {any} r */
export function renderKeep(r) {
  const out = keepOutcome(r);
  pageLines(r.pages, out);
  if (r.proposal_files_removed) out.push(`proposal files removed: ${r.proposal_files_removed}`);
  if ((r.hooks ?? []).length) out.push(`hooks not run: ${r.hooks.map(esc).join(', ')}`);
  for (const c of r.commands ?? []) out.push(`  ${Array.isArray(c) ? c.map(esc).join(' ') : esc(c)}`);
  return `${out.join('\n')}\n`;
}

/** The listing of `undo --list`: the undone entries, the waiting files, the hand copies, the replaced manifests. */
function listLines(/** @type {any} */ r, /** @type {string[]} */ out) {
  for (const e of r.entries ?? []) out.push(`${e.date}  ${esc(e.path)}  ${e.size}  ${Array.isArray(e.call) ? callLine(e.call) : esc(e.call)}`);
  for (const e of r.proposals ?? []) out.push(`${e.date}  ${esc(e.path)}  ${e.size}`);
  for (const n of r.by_hand ?? []) out.push(`by hand: ${esc(n)}`);
  for (const m of r.manifests ?? []) out.push(`${m.date}  manifest ${m.witness}  ${m.size}`);
}

/** The answer of `undo` (Part 1, I.5.9): a return, the listing of the stores, or what a drop would remove. @param {any} r */
export function renderUndo(r) {
  const out = [];
  if (r.outcome) out.push(r.outcome === 'returned; not returned' ? 'returned' : r.outcome);
  for (const p of r.returned ?? []) out.push(`returned: ${esc(p)}`);
  for (const p of r.removed ?? []) out.push(`removed: ${esc(p)}`);
  for (const n of r.not_returned ?? []) out.push(`not placed: ${esc(n.path)} ${esc(n.reason)}`);
  pageLines(r.pages, out);
  listLines(r, out);
  if (r.would_drop) {
    const w = r.would_drop;
    out.push(`would drop: ${w.entries.length} entries, ${w.proposals.length} proposal files, ${w.manifests.length} manifests; keeps change --back could no longer name: ${w.keeps}`, `drop witness ${r.witness}`);
  }
  if (r.dropped) out.push(`dropped: ${r.dropped}`);
  return `${out.join('\n')}\n`;
}

/** The head lines that say their arguments in words, by id. @type {Record<string, (label: string, a: string[]) => string | null>} */
const HEAD_WORDS = {
  'not-yet-agreed': (label, [n, first, date, owner]) => {
    if (first === undefined) return null;
    const many = Number(n) > 3 ? ', ...' : '';
    const when = date ? `, changed ${date}` : '';
    const who = owner ? `, by ${owner}` : '';
    return `${label} ${n} file${n === '1' ? '' : 's'} (${first}${many})${when}${who}`;
  },
  'first-meeting': (label, a) => (a.length ? `${label}, and ${a[0]} texts agreed elsewhere are not the files on the disk` : label),
  'replaced-elsewhere': (label, a) => (a.length ? `${label} your keep of ${a[0]} is not in force${a[1] ? ` (${a[1]})` : ''}` : null),
  // Row 12 (I.5.1): a cause and its place read as one phrase; on `find` and a sound x, the number of units out, then
  // the places of the first three.
  incomplete: (label, a) => causeAndPlace(label, a),
  'set-aside': (label, a) => causeAndPlace(label, a),
  withheld: (label, a) => causeAndPlace(label, a),
};

/** A line of row 12: `<label> <code> <place>`, or `<label> <n> (<places>)`. @param {string} label @param {string[]} a */
function causeAndPlace(label, a) {
  if (a.length < 2) return null;
  if (!/^\d+$/.test(a[0])) return `${label} ${a.join(' ')}`;
  return `${label} ${a[0]} (${a.slice(1).join(', ')}${Number(a[0]) > 3 ? ', ...' : ''})`;
}

/**
 * One head entry as a line of the text form (Part 1, I.4.2): the label of its row with its placeholders filled by the
 * first arguments, then the others after it; three state lines say their arguments in words.
 * @param {{ id: string, label: string, arguments: string[] }} h
 */
function headText(h) {
  const a = h.arguments.map((x) => esc(String(x)));
  const worded = Object.hasOwn(HEAD_WORDS, h.id) ? HEAD_WORDS[h.id](h.label, a) : null;
  if (worded !== null) return worded;
  const rest = [...a];
  const label = h.label.replace(/<[^>]+>/g, (m) => rest.shift() ?? m);
  if (rest.length === 0) return label;
  return `${label}${label.endsWith(':') ? ' ' : ': '}${rest.join(', ')}`;
}

/** The head lines of an answer (Part 1, I.4.2), each with its plain sentence where it has one. @param {any[]} head */
export function renderHead(head) {
  const out = [];
  for (const h of head) {
    out.push(headText(h));
    if (h.text) out.push(`  ${h.text}`);
  }
  return out;
}

/** The `next:` lines of an answer. @param {any[]} next */
export const renderNext = (next) => next.map((n) => `next: ${n.text}`);
