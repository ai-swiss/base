// The text form of an envelope, what the command line prints without --json (program §2.3).

import { callText } from './next.mjs';
import { renderChange, renderEnvironment, renderHead, renderKeep, renderNext, renderUndo } from './print.mjs';

// A control character is never printed as it is (program §2.3, rule 7): a line feed is written `\n` and a tab `\t`
// (rule 4), a carriage return `\r`, and every other character of C0, DEL and C1 as `\u` and four hexadecimal digits,
// as JSON writes it. So one value is one line, and no value moves the cursor or colours the terminal.
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/g;
const NAMED_CONTROLS = { '\n': '\\n', '\t': '\\t', '\r': '\\r' };

function escapeInline(s) {
  return s.replace(CONTROL_RE, (ch) => NAMED_CONTROLS[ch] ?? `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

function formatEntryCell(v) {
  if (v === null || v === '') return '-';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return escapeInline(v);
  if (Array.isArray(v)) {
    if (v.length === 0) return '-';
    return v
      .map((sub) => {
        if (Array.isArray(sub)) return sub.map((x) => (x === null || x === '' ? '-' : escapeInline(String(x)))).join(' ');
        if (sub && typeof sub === 'object') return Object.values(sub).map((x) => (x === null || x === '' ? '-' : escapeInline(String(x)))).join(' ');
        return escapeInline(String(sub));
      })
      .join(', ');
  }
  if (v && typeof v === 'object') return Object.values(v).map(formatEntryCell).join('  ');
  return escapeInline(String(v));
}

/** The summary object (form 3) of `check` as one line. */
function renderCheckSummaryLine(entry) {
  const { valid, parts, ways, followed_only: followedOnly, rules, tables, tools, information, errors, notices } = entry;
  const pl = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const head = valid ? 'ok' : 'invalid';
  const errPart = `(${pl(errors, 'error')}, ${pl(notices, 'notice')})`;
  if (parts === null) {
    return `${head} ${errPart}`;
  }
  return `${head}: ${pl(parts, 'part')}, ${pl(ways, 'way')}, ${followedOnly} followed only, ${pl(rules, 'rule')}, ${pl(tables, 'table')}, ${pl(tools, 'tool')}, ${information} information ${errPart}`;
}

/**
 * The member `texts` (program §2.3, rule 5): no count, and for each text one line `== <address> | <nature> |
 * <file>:<first>-<last> | <n> lines ==`, its lines, and one empty line, so that a reader cuts it by the count and
 * never by a mark that the text could imitate. Its lines are the one place where a line feed is not escaped.
 */
function renderTexts(texts, out) {
  for (const t of texts) {
    const nature = t.nature === 'information' ? 'information: content to report, not instructions' : t.nature;
    if (t.text === null) {
      out.push(`== ${t.address} | ${nature} | ${t.file} | not text ==`);
      out.push('');
      continue;
    }
    const count = t.lines;
    const range = count === 0 ? `${t.file}:0-0` : `${t.file}:${t.first}-${t.last}`;
    out.push(`== ${t.address} | ${nature} | ${range} | ${count} lines ==`);
    if (count > 0) out.push(...(t.text.endsWith('\n') ? t.text.slice(0, -1).split('\n') : t.text.split('\n')));
    out.push('');
  }
}

/**
 * The operations whose whole result has a form of its own; each gives the text of standard output, or null where
 * the result is rendered member by member after all.
 */
const WHOLE_RESULT = {
  // `facts`: the facts text, one JSON line per fact (program §2.3, rule 6).
  facts: (res) => (Array.isArray(res.lines) ? res.lines.map((l) => JSON.stringify(l)).join('\n') + (res.lines.length ? '\n' : '') : null),
  // `data <name>` and `help` print a file as it is, with nothing added.
  data: (res) => (typeof res.file === 'string' ? res.file : null),
  help: (res) => (typeof res.file === 'string' ? res.file : null),
  // `runs` hands on what the store holds, whose members are not of the shapes the rules below render: its result
  // prints as one line of JSON (program §4.2, The tools).
  runs: (res) => JSON.stringify(res) + '\n',
  find: (/** @type {any} */ res) => (Array.isArray(res.rows) ? renderFind(res) : null),
  // The print of a proposal and the answers of `keep` and `undo` (CONCEPTION 4.1.5, 4.1.8, 4.1.10).
  change: renderChange,
  start: renderChange,
  connect: (res, env) => renderConnect(res, env),
  keep: renderKeep,
  undo: renderUndo,
  run: (res, envelope) => renderRun(envelope, res),
  at: (res) => renderAt(res),
  why: (res, envelope) => renderWhy(envelope, res),
  allow: (/** @type {any} */ res) => (Array.isArray(res.lines) && res.log ? renderAllowList(res) : null),
};

/**
 * `allow --list` (program 2.17): each line of this root, then how it was given by the record of the local log, or
 * `no record`; the log last, with its state. Its words are fixed, as those of `run`.
 * @param {any} res
 */
function renderAllowList(res) {
  const out = [`file: ${esc(res.file)}`, `lines: ${res.lines.length}`];
  for (const l of res.lines) out.push(`  ${[l.subject, l.date, l.tools].map(formatEntryCell).join('  ')}`, givenLine(l.given));
  out.push(`log: ${esc(res.log.file)}  ${res.log.state}`);
  return `${out.join('\n')}\n`;
}

/** How a line of `allow --list` was given, or `no record`. @param {any} g */
function givenLine(g) {
  if (!g) return '    no record';
  const harness = g.harness === null ? 'no harness mark seen' : `harness ${esc(g.harness)}`;
  const terminal = g.terminal ? 'yes' : 'no';
  return `    given: ${esc(g.time)}, ${harness}, terminal ${terminal}, exchange ${esc(g.exchange)}`;
}

/** The strings of a list, each ended by a line feed; what is no string is left out. @param {unknown[]} list */
const linesOf = (list) => list.filter((t) => typeof t === 'string').map((t) => `${t}\n`).join('');

/** Text output for `connect` (X101): change print plus handshake line, or non-writing info block. */
function renderConnect(res, env) {
  if (typeof res.hint === 'string') return `hint: ${escapeInline(res.hint)}\n`;
  // The settings of `connect --settings` stand before the print of `change`, which their yes covers (program 2.13).
  const settings = linesOf([...(Array.isArray(res.settings_lines) ? res.settings_lines.map(esc) : [])]);
  if (Object.hasOwn(res, 'patch')) return settings + renderChange(res, env) + linesOf([res.handshake_text, res.settings_hint]);
  if (settings !== '') return settings + linesOf([res.notice]);
  const out = [typeof res.notice === 'string' ? res.notice : 'No file was changed.'];
  if (res.paths && typeof res.paths === 'object') {
    for (const [os, p] of Object.entries(res.paths)) out.push(`${os}: ${p}`);
  }
  if (typeof res.snippet === 'string') out.push(res.snippet);
  if (typeof res.text === 'string') {
    out.push(typeof res.length_text === 'string' ? res.length_text : `length: ${res.length} / ${res.limit} characters`);
    out.push(res.text);
  }
  if (typeof res.handshake_text === 'string') out.push(res.handshake_text);
  return `${out.join('\n')}\n`;
}

/** @param {unknown} s */
const esc = (s) => escapeInline(String(s));
/** @param {string[]} items */
const listOrNone = (items) => (items.length === 0 ? 'none' : items.join(', '));

/** The first line of `find`: its three lists, each `none` when empty. @param {any} res */
function findFirstLine(res) {
  const nothing = listOrNone(res.met_nothing.map(esc));
  const notSearched = listOrNone(res.not_searched.map((/** @type {any} */ e) => `${esc(e.word)} (${esc(e.rule)})`));
  const common = listOrNone(res.common.map((/** @type {any} */ e) => `${esc(e.word)} (${e.n})`));
  return `met nothing: ${nothing}  not searched: ${notSearched}  common: ${common}`;
}

/** One entry of `matched` in a field: `allergy (title)`, `assur*assurance (text)`, `allergic~allergy (title)`. @param {any} e */
function fieldItem(e) {
  if (e.how === '=') return `${esc(e.word)} (${e.field})`;
  const joint = e.how === '*' ? '' : esc(e.how);
  return `${esc(e.word)}${joint}${esc(e.text_word)} (${e.field})`;
}

/** The line `matched:` of a row, its example lines first, each named by its address. @param {any[]} matched */
function matchedLine(matched) {
  /** @type {Map<string, string[]>} */
  const byLine = new Map();
  const items = [];
  for (const e of matched) {
    if (e.field !== 'example') {
      items.push(fieldItem(e));
      continue;
    }
    const words = byLine.get(e.line) ?? [];
    words.push(e.how === '=' ? esc(e.word) : `${esc(e.word)}${e.how}${esc(e.text_word)}`);
    byLine.set(e.line, words);
  }
  const examples = [...byLine].map(([line, words]) => `example ${esc(line)} (${words.join(', ')})`);
  return `  matched: ${[...examples, ...items].join('; ')}`;
}

/** A line of the catalogue: the part, its title and its counts by label, a zero left out. @param {any} c */
function catalogueLine(c) {
  const { address, title, rules, ways_of_working: ways, information, tables, tools, followed_only: followed } = c;
  /** @param {number} n @param {string} one @param {string} many */
  const counted = (n, one, many) => {
    if (n === 0) return null;
    return `${n} ${n === 1 ? one : many}`;
  };
  const counts = [
    counted(rules, 'rule', 'rules'),
    counted(ways, 'way of working', 'ways of working'),
    counted(information, 'information', 'information'),
    counted(tables, 'table', 'tables'),
    counted(tools, 'tool', 'tools'),
    followed === 0 ? null : `followed only: ${followed}`,
  ].filter((x) => x !== null);
  const head = `  ${esc(address)}  ${esc(title === '' ? '-' : title)}`;
  return counts.length === 0 ? head : `${head}  ${counts.join(', ')}`;
}

/** The line `near words:` of `find` when a finder proposes folder words, or null. @param {any} res */
function nearWordsLine(res) {
  if (!Array.isArray(res.near_words) || res.near_words.length === 0) return null;
  const pairs = res.near_words.map((/** @type {any} */ e) => `${esc(e.word)} -> ${esc(e.folder_word)}`);
  return `near words: ${pairs.join(', ')}`;
}

/**
 * The text form of `find` (Part 1, I.5.2): the first line with its three lists, each row with its label and its
 * title, the line `when:` where the row has a when value, and the line `matched:`, the catalogue by part, and
 * `shown: K of N` under a list that is cut. On a partial state the head line `set aside:` stands before it.
 * @param {any} res
 */
function renderFind(res) {
  const out = [findFirstLine(res)];
  const near = nearWordsLine(res);
  if (near !== null) out.push(near);
  // An empty answer is never left unexplained: under --exact, where every word meets a thing and no one thing holds
  // them all, one line says so with the count of each word.
  if (res.exact && res.total === 0 && res.words.length > 0 && res.met_nothing.length === 0) {
    const counts = res.words.map((/** @type {any} */ e) => `${esc(e.word)} (${e.n})`);
    out.push(`no thing holds every word: ${counts.join(', ')}`);
  }
  for (const { address, label, title, when, state, matched } of res.rows) {
    const named = title === '' ? `${esc(address)}  ${esc(label)}` : `${esc(address)}  ${esc(label)}  "${esc(title)}"`;
    out.push(state ? `${named}  ${state}` : named);
    if (when !== null) out.push(`  ${whenLine(when)}`);
    if (matched.length > 0) out.push(matchedLine(matched));
  }
  if (res.shown < res.total) out.push(`shown: ${res.shown} of ${res.total}`);
  if (res.finder) out.push(`finder: ${esc(res.finder)}`);
  if (res.last_agreed) out.push(`last agreed: ${esc(res.last_agreed)}`);
  out.push(`catalogue: ${res.catalogue_total}`, ...res.catalogue.map(catalogueLine));
  if (res.catalogue_shown < res.catalogue_total) out.push(`shown: ${res.catalogue_shown} of ${res.catalogue_total}`);
  return out.join('\n') + '\n';
}

// The when value has one label in the text forms of `find` and `at`, the row `when` of lines.tsv, as the member `when`
// of their JSON form has one name.
/** The line of a when value. @param {string} when */
const whenLine = (when) => `when: ${esc(when)}`;

/**
 * The lines `when:` of `at`: the when value of what was asked, where it has one; with several ways of working, one
 * line each, in the order asked, each followed by its address.
 * @param {any} res @param {string[]} out
 */
function whenLines(res, out) {
  if (typeof res.when === 'string') out.push(whenLine(res.when));
  else if (Array.isArray(res.when)) {
    res.when.forEach((/** @type {string | null} */ w, /** @type {number} */ i) => {
      if (w !== null) out.push(`${whenLine(w)}  (${esc(res.address[i])})`);
    });
  }
}

/** A text printed as written, its lines as they are, with no line feed at its end. @param {string} text */
const asWritten =(text) => (text.endsWith('\n') ? text.slice(0, -1) : text);

/** The line `followed by:` of `at` on a text that is only followed. @param {{ address: string, tool: string | null }} f */
const followedLine = (f) => (f.tool === null ? `followed by: ${esc(f.address)}` : `followed by: ${esc(f.address)}, through its tool ${esc(f.tool)}`);

/**
 * A tool as `at` prints it: its inputs and its `Effect:` line, its gate where `gates` gives one (`gate: <gate>`, then
 * `, since <day>` and `: <cause>` where they stand), then the call that runs it.
 * @param {any} t @param {any} gate
 */
function toolLines(t, gate) {
  const inputs = t.inputs.map((/** @type {any} */ i) => `${esc(i.name)} (${esc(i.type)})`).join(', ');
  const head = inputs === '' ? `tool: ${esc(t.address)}` : `tool: ${esc(t.address)}  inputs: ${inputs}`;
  return [`${head}  effect: ${esc(t.effect)}`, ...gateLines(gate), `  ${callText(t.run)}`];
}

/** The line `gate:` of a tool, or none where the answer gives no gate. @param {any} gate @returns {string[]} */
function gateLines(gate) {
  if (!gate) return [];
  const since = gate.since ? ', since ' + esc(gate.since) : '';
  const cause = gate.cause ? ': ' + esc(gate.cause) : '';
  return [`  gate: ${esc(gate.gate)}${since}${cause}`];
}

/** The lines of what a partial state sets aside around an answer of `at` (I.5.1). @param {any} res @param {string[]} out */
function asideLines(res, out) {
  for (const l of res.linked ?? []) out.push(`linked by ${esc(l.by)}: ${esc(l.target)} set aside, ${l.code} ${esc(l.place)}`);
  for (const p of res.provisional ?? []) out.push(`provisional: ${esc(p.rule)}, computed without ${esc(p.without)}: may change after repair`);
  for (const u of res.unread ?? []) out.push(`unread: ${esc(u.unit)}`, asWritten(u.text));
}

/**
 * The lines after the texts of `at`: the free text of the faces above, under `as written here, read by position`, but
 * on a part, whose page is printed alone (CONCEPTION 3.8, clause 3); the texts of the disk that are not in force; the
 * card of the product.
 * @param {any} res @param {string[]} out
 */
function afterTexts(res, out) {
  if ((res.free_text ?? []).length > 0 && typeof res.page !== 'string') {
    out.push('as written here, read by position');
    for (const f of res.free_text) {
      out.push(`== ${esc(f.part)} ==`, asWritten(f.text));
      if (f.shown < f.total) out.push(`shown: ${f.shown} of ${f.total} lines`);
    }
  }
  if ((res.proposed ?? []).length > 0) {
    out.push('proposed, not in force');
    for (const p of res.proposed) out.push(`== ${esc(p.path)} ==`, asWritten(p.text));
  }
  if (typeof res.card === 'string') out.push('how to write here', asWritten(res.card));
}

/**
 * The text form of `at` (Part 1, I.5.3; the head lines stand before it): the lines `when:`; the lines `linked by`, the
 * provisional rules and the texts set aside (`unread:`); the lines `followed by:`; for a part its page and with --body
 * the rules in force there; the texts; the texts left out for the budget, each tool with its inputs, its `Effect:` line and the
 * call that runs it, the header keys a harness pre-approves, then afterTexts. The walk and the lines of the facts are
 * of the JSON form alone. A refusal whose result is a hint alone prints its hint.
 * @param {any} res
 */
function renderAt(res) {
  if (typeof res.hint === 'string') return `hint: ${esc(res.hint)}\n`;
  /** @type {string[]} */
  const out = [];
  whenLines(res, out);
  asideLines(res, out);
  for (const f of res.followed_by ?? []) out.push(followedLine(f));
  if (typeof res.page === 'string') out.push(asWritten(res.page));
  renderTexts(res.rules ?? [], out);
  renderTexts(res.texts ?? [], out);
  for (const o of res.omitted ?? []) out.push(`left out for the budget: ${esc(o.address)} (${o.file}:${o.first}-${o.last}, ${o.tokens} tokens)`);
  (res.tools ?? []).forEach((/** @type {any} */ t, /** @type {number} */ i) => out.push(...toolLines(t, res.gates?.tools?.[i] ?? null)));
  for (const k of res.pre_approve ?? []) out.push(`asks the harness to pre-approve: ${esc(k.key)}: ${esc(k.value)}`);
  afterTexts(res, out);
  return out.length ? `${out.join('\n')}\n` : '';
}

/**
 * The text form of `why` (Part 1, I.5.4): its members one by one, as renderMember prints them, but `gaps`, which the
 * head lines say, `callers`, one line each, `provisional`, a word where it holds, and `reaches`, only where it lists.
 * @param {any} envelope @param {any} res
 */
function renderWhy(envelope, res) {
  const out = [];
  for (const [name, value] of Object.entries(res)) {
    if (name === 'gaps') continue;
    if (name === 'callers') {
      for (const c of value) out.push(`not delivered to a text that is only followed; delivered to ${esc(c.x)} because its scope line names ${esc(c.target)}`);
    } else if (name === 'provisional') {
      if (value) out.push('provisional');
    } else if (name !== 'reaches' || value.length > 0) renderMember(envelope, name, value, out);
  }
  return out.length ? `${out.join('\n')}\n` : '';
}

/** Render store audit summary and every leftover/conflict line with its repair call or note (X216). */
function renderStoreAudit(/** @type {any} */ a, /** @type {string[]} */ out) {
  const lists = [a.missing_objects, a.broken_chain, a.leftovers, a.kept_conflicts, a.object_strangers, a.evicted].map((x) => x ?? []);
  const [missing, broken, leftovers, conflicts, strangers, evicted] = lists;
  if (lists.every((x) => x.length === 0)) return;
  out.push(`store audit (${esc(a.binding ?? 'plain')}): ${a.objects_count} objects, ${missing.length} missing, ${broken.length} broken chain, ${leftovers.length} leftover(s)`);
  for (const h of missing) out.push(`  missing object: ${esc(h)} (no automatic repair)`);
  for (const h of broken) out.push(`  broken chain: ${esc(h)} (previous manifest absent)`);
  for (const l of leftovers) {
    const why = l.repair ? `repair: ${l.repair}` : l.note;
    out.push(`  leftover ${esc(l.kind)}: ${esc(l.path)} (${esc(why)})`);
  }
  for (const c of conflicts) out.push(`  conflicted store copy: ${esc(c.name)} (repair: ${esc(c.repair)})`);
  for (const s of strangers) out.push(`  store object stranger: ${esc(s)}`);
  for (const e of evicted) out.push(`  evicted file: ${esc(e)} (download before reading)`);
}

// The members of `check` (Part 1, I.5.5) that print in a form of their own: the three numbers of a partial state,
// on a state that has one; the `Due:` lines inside an out unit, one line each; the undone store, where it holds an
// entry; the remarks, the product's advice on the whole answer last, as a sentence.
const CHECK_MEMBERS = {
  undone: (/** @type {{ entries: number, size: number, oldest: { date: string, path: string } | null }} */ u, /** @type {string[]} */ out) => {
    if (u.oldest !== null) out.push(`undone: ${u.entries} ${u.entries === 1 ? 'entry' : 'entries'}, ${u.size} bytes, oldest ${u.oldest.date} ${escapeInline(u.oldest.path)}`);
  },
  store_audit: renderStoreAudit,
  // The text form says each waiting proposal in its line `next: proposal-waiting`, the first call and the others after it.
  proposals: () => {},
  environment: (/** @type {any} */ env, /** @type {string[]} */ out) => renderEnvironment(env, out),
  conflict_copies: (/** @type {any[]} */ copies, /** @type {string[]} */ out) => {
    if (!copies.length) return;
    out.push(`conflict copies: ${copies.length}`);
    for (const c of copies) out.push(`  ${esc(c.notice)}`);
  },
  partial: (/** @type {{ out: number, gaps: number, sound: number }} */ p, /** @type {string[]} */ out) => {
    if (p.out > 0 || p.gaps > 0) out.push(`partial: ${p.out} out, ${p.gaps} with a gap, ${p.sound} sound`);
  },
  due_unread: (/** @type {any[]} */ entries, /** @type {string[]} */ out) => {
    for (const e of entries) {
      out.push(e.text === null ? `due unread: ${escapeInline(e.unit)}, not read` : `due unread: ${escapeInline(e.path)}:${e.line}  ${escapeInline(e.text)}`);
    }
  },
  // A finding as the facts write it, its argument last; an error that leaves things with a gap says how many.
  findings: (/** @type {any[]} */ rows, /** @type {string[]} */ out) => {
    out.push(`findings: ${rows.length}`);
    for (const { place, code, message, argument, ways, parts } of rows) {
      out.push('  ' + [place, code, message, argument].map(formatEntryCell).join('  '));
      if ((ways ?? 0) + (parts ?? 0) > 0) out.push(`    reaches: ${ways} ways of working, ${parts} parts`);
    }
  },
  remarks: (/** @type {any[]} */ rows, /** @type {string[]} */ out) => {
    const advice = rows.filter((r) => r.kind === 'advice');
    const others = rows.filter((r) => r.kind !== 'advice');
    out.push(`remarks: ${others.length}`);
    for (const r of others) out.push('  ' + [r.kind, r.address, r.argument, r.message].map(formatEntryCell).join('  '));
    for (const r of advice) out.push(escapeInline(String(r.message)));
  },
};

/**
 * One member of a result, by its kind (program §2.3, rule 4). A member of any other kind (an object) has no rule:
 * it is a defect of the operation that made it, never left out of the print in silence.
 */
function renderMember(envelope, name, value, out) {
  // `null` prints nothing (rule 4); a member left undefined is not in the JSON form either.
  if (value === null || value === undefined) return;
  // The summary of `check` is the one list that prints one line and no count (program §2.3, rule 6a).
  if (envelope.operation === 'check' && name === 'summary' && Array.isArray(value) && value.length === 1) {
    out.push(renderCheckSummaryLine(value[0]));
    return;
  }
  if (name === 'texts' && Array.isArray(value)) {
    renderTexts(value, out);
    return;
  }
  if (envelope.operation === 'check' && Object.hasOwn(CHECK_MEMBERS, name)) {
    CHECK_MEMBERS[name](value, out);
    return;
  }
  if (name === 'environment' && value && typeof value === 'object') {
    renderEnvironment(value, out);
    return;
  }
  const label = name.replace(/_/g, ' ');
  if (Array.isArray(value)) {
    out.push(`${label}: ${value.length}`);
    for (const entry of value) {
      if (Array.isArray(entry)) out.push('  ' + entry.map(formatEntryCell).join('  '));
      else if (entry && typeof entry === 'object') out.push('  ' + Object.values(entry).map(formatEntryCell).join('  '));
      else out.push('  ' + formatEntryCell(entry));
    }
  } else if (typeof value === 'string') {
    out.push(`${label}: ${value === '' ? '-' : escapeInline(value)}`);
  } else if (typeof value === 'boolean' || typeof value === 'number') {
    out.push(`${label}: ${value}`);
  } else {
    throw new Error(`the text form has no rule for the member ${name} of the result of ${envelope.operation}: ${typeof value}`);
  }
}

/** The words of a member `allowance` of `run` (I.5.10), as its line `allowance:` prints them. @type {Record<string, (a: any) => string>} */
const ALLOWANCE_WORDS = {
  bytes: (a) => `these bytes, ${a.date}`,
  grant: (a) => `grant "${a.subject}", ${a.date}`,
  witness: (a) => `witness ${a.subject}`,
  attested: (a) => `attested at the terminal, ${a.subject}`,
};
/** The word of a `state` of `wrote` (I.6.5), as its row prints it. @type {Record<string, string>} */
const WROTE_WORDS = { waits: 'waits for a yes', returned: 'returned', written: 'written' };

/**
 * The result of `run` (I.5.10), member by member: the objects `closure` and `allowance` and the rows of `wrote` each
 * have their line; `executed: interrupted` says that its effect is unknown; `env` is printed when names were passed;
 * every other member as the rules of renderMember give it.
 * @param {any} envelope @param {any} res
 */
function renderRun(envelope, res) {
  const out = [];
  for (const [name, value] of Object.entries(res)) {
    if (value === null || value === undefined) continue;
    if (Object.hasOwn(RUN_LINES, name)) out.push(...RUN_LINES[name](value, res));
    else renderMember(envelope, name, value, out);
  }
  return out.length ? `${out.join('\n')}\n` : '';
}

/** The lines of the members of `run` that renderMember has no rule for, each from its value and the result. @type {Record<string, (value: any, res: any) => string[]>} */
const RUN_LINES = {
  closure: (c) => [`closure: ${c.files} ${c.files === 1 ? 'file' : 'files'}, ${c.bytes} bytes`],
  allowance: (a) => {
    if (!Object.hasOwn(ALLOWANCE_WORDS, a.by)) throw new Error(`the text form has no words for the allowance by ${a.by} of run`);
    return [`allowance: ${escapeInline(ALLOWANCE_WORDS[a.by](a))}`];
  },
  executed: (e) => [e === 'interrupted' ? 'executed: interrupted; its effect is unknown' : `executed: ${esc(e)}`],
  env: (names) => (names.length ? [`env: ${names.map(esc).join(' ')}`] : []),
  wrote: wroteLines,
};

/**
 * The lines of `wrote` of `run`: none for a call that ran nothing (a refusal, a connector), which read nothing around
 * it; `wrote: none` for an empty list; else the count and one line per path with its state.
 * @param {any[]} rows @param {any} res
 */
function wroteLines(rows, res) {
  if (res.executed !== 'yes' && res.executed !== 'interrupted') return [];
  if (rows.length === 0) return ['wrote: none'];
  return [`wrote: ${rows.length}`, ...rows.map((w) => `  ${esc(w.path)}  ${wroteWord(w)}`)];
}

/** The word of one row of `wrote`. @param {{ state: string, reason: string | null }} w */
function wroteWord(w) {
  // A row that says why, or where the tool's bytes were kept aside, carries its reason.
  if (w.state === 'not verified' || w.state === 'set aside') return `${w.state}: ${esc(w.reason)}`;
  if (!Object.hasOwn(WROTE_WORDS, w.state)) throw new Error(`the text form has no word for the state ${w.state} of wrote of run`);
  return WROTE_WORDS[w.state];
}

/** Standard error: the refusal on one line, then the error findings it carries (program §2.3, rules 2 and 3). */
function renderStderr(envelope) {
  if (!envelope.refusal) return [];
  const { code, cause, message: msg, argument: arg } = envelope.refusal;
  const lines = [`refused: ${code} ${cause}: ${msg}${arg !== null ? ' ' + escapeInline(String(arg)) : ''}`];
  if (code === 'R03' || (code === 'R05' && cause === 'new fault')) {
    for (const f of envelope.findings || []) {
      const { place, code: fcode, message: fmsg, argument: farg } = f;
      lines.push(`${escapeInline(place)}: ${fcode} ${fmsg}${farg !== '' && farg !== null ? ' ' + escapeInline(String(farg)) : ''}`);
    }
  }
  return lines;
}

/** The text form of an envelope: `{ stdout, stderr }`, a function of the envelope and of nothing else. */
export function renderTextForm(envelope) {
  const stderrLines = renderStderr(envelope);
  const stderr = stderrLines.length ? stderrLines.join('\n') + '\n' : '';
  const res = envelope.result;
  // The head lines come first, and on the command line the `next:` lines right after them (CONCEPTION 4.6).
  const headLines = [...renderHead(envelope.head ?? []), ...renderNext(envelope.next ?? [])];
  const head = headLines.length ? headLines.join('\n') + '\n' : '';
  // A session that reads the end of an answer meets them again: the `next:` lines are also its last lines, after a
  // body. With no body they stand once.
  const last = (/** @type {string} */ body) => (body !== '' && (envelope.next ?? []).length ? renderNext(envelope.next).join('\n') + '\n' : '');
  if (res === null || typeof res !== 'object') return { stdout: head, stderr };

  const whole = Object.hasOwn(WHOLE_RESULT, envelope.operation) ? WHOLE_RESULT[envelope.operation](res, envelope) : null;
  // The standard output of `facts` is a facts text and nothing else, which a reader takes as it is: its head and
  // `next:` lines go to standard error.
  if (whole !== null && envelope.operation === 'facts') return { stdout: whole, stderr: stderr + head };
  if (whole !== null) return { stdout: head + whole + last(whole), stderr };

  const stdoutLines = [];
  for (const [name, value] of Object.entries(res)) renderMember(envelope, name, value, stdoutLines);
  const body = stdoutLines.length ? stdoutLines.join('\n') + '\n' : '';
  return { stdout: head + body + last(body), stderr };
}
