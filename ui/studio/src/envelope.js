// Between the page and the program: the arguments of a call as the program takes them, and the envelope of an
// answer in the form the screens read (rows as objects by the names of `columns`, a refusal as an object, the
// hunks of a preview). The answer of the program is never changed in meaning, only in shape.

import { compileEditsToChange, putsOf } from "./change-lines.js";

// The tools that only read: all an export answers, and all an extension may call.
export const READ_TOOLS = ["facts", "at", "find", "why", "check"];

export function isStateRef(s) {
  return typeof s === "string" && (/^disk$/.test(s) || /^(dir:|rev:|facts:).+/.test(s));
}

// What a person types for a state to compare with: nothing is the last saved version, a name without `:` is a
// saved version of the history, and a text with `:` is a state reference as written.
export function toStateRef(typed) {
  const text = String(typed || "").trim();
  if (text === "") return "rev:HEAD";
  return text.includes(":") ? text : "rev:" + text;
}

const REQUESTS = {
  facts(args) {
    const out = {};
    if (Array.isArray(args.relations) && args.relations.length) out.relations = args.relations;
    if (typeof args.state === "string" && args.state) out.state = args.state;
    return out;
  },
  at(args) {
    const out = {};
    if (Array.isArray(args.address)) out.address = args.address.length === 1 ? args.address[0] : args.address;
    else if (typeof args.address === "string") out.address = args.address;
    if (args.body) out.body = true;
    else if (args.brief) out.brief = true;
    if (args.pack !== undefined) out.pack = args.pack;
    if (args.state !== undefined) out.state = args.state;
    return out;
  },
  // The edits of the page become the lines of the member `edits`; a change that only asks for the pages again is
  // the member `pages` (Part 1, I.5.7); a comparison names its state as a reference.
  change(args) {
    const out = proposalMembers(args);
    if (args.from !== undefined) out.from = toStateRef(args.from);
    return out;
  },
  keep: (args) => Object.assign({ witness: args.witness }, proposalMembers(args)),
  undo: (args) => (args.list ? { list: true } : Object.assign({ witness: args.witness }, Array.isArray(args.only) && args.only.length ? { only: args.only } : {})),
  runs(args) {
    if (args.action === "list") return { limit: args.limit || 50 };
    if (args.action === "get") return { run_id: args.run_id };
    if (args.action === "trace") return Object.assign({ run_id: args.run_id }, args.blob_sha256 ? { blob_sha256: args.blob_sha256 } : {});
    return args;
  }
};

// The members of a proposal, shared by `change` and `keep`: the edits of the page as lines, or `pages` alone, and the
// proposals it opened as `put`. A change that holds both lines and proposals sends both, and the program refuses it.
function proposalMembers(args) {
  const out = {};
  if (Array.isArray(args.edits)) Object.assign(out, editMembers(args.edits));
  else if (typeof args.edits === "string") out.edits = args.edits;
  for (const k of ["only", "back", "pages"]) if (args[k] !== undefined) out[k] = args[k];
  return out;
}

/** @param {any[]} edits */
function editMembers(edits) {
  const put = putsOf(edits);
  const rest = edits.filter((e) => !(e && e.op === "put"));
  /** @type {Record<string, unknown>} */
  const out = put.length > 0 ? { put } : {};
  if (rest.length > 0 && rest.every((e) => e && e.op === "rebuild_pages")) out.pages = true;
  else if (rest.length > 0 || put.length === 0) out.edits = compileEditsToChange(rest);
  return out;
}

// The arguments of a call as the program takes them. A tool the page sends as written has no entry.
export function adaptToolRequest(tool, rawArgs) {
  const args = Object.assign({}, rawArgs || {});
  return Object.prototype.hasOwnProperty.call(REQUESTS, tool) ? REQUESTS[tool](args) : args;
}

function parseMarkdownTableFromBody(body) {
  if (typeof body !== "string") return null;
  const lines = body.split(/\r?\n/);
  const splitRow = (s) => s.slice(1, -1).split("|").map((c) => c.trim());
  for (let i = 0; i < lines.length - 1; i++) {
    const l0 = lines[i].trim();
    const l1 = lines[i + 1].trim();
    if (!(l0.startsWith("|") && l0.endsWith("|") && /^\|[\s:|-]+\|$/.test(l1))) continue;
    const rows = [];
    for (let j = i + 2; j < lines.length; j++) {
      const lj = lines[j].trim();
      if (!lj.startsWith("|") || !lj.endsWith("|")) break;
      rows.push(splitRow(lj));
    }
    return { header: splitRow(l0), rows };
  }
  return null;
}

// The member `patch` of a print (Part 1, I.5.7) read back into files and hunks, the shape DocumentDiff draws: per
// file its path, `new`, `removed` or `changed`, and its hunks with the number of each line before and after. A new
// file also keeps its added lines as one text, which Page 0 shows.
/** @param {any} patch @returns {any[]} */
export function filesOfPatch(patch) {
  /** @type {any[]} */
  const files = [];
  /** @type {any} */
  let file = null;
  /** @type {any} */
  let hunk = null;
  const at = { oldLine: 0, newLine: 0 };
  for (const line of String(patch || "").split("\n")) {
    if (line.startsWith("--- ")) {
      file = { path: "", status: line === "--- /dev/null" ? "new" : "changed", hunks: [] };
      files.push(file);
      hunk = null;
    } else if (file && line.startsWith("+++ ")) {
      if (line === "+++ /dev/null") file.status = "removed";
      file.path = line.replace(/^\+\+\+ (b\/)?/, "");
    } else if (file && /^@@ -\d+(,\d+)? \+\d+(,\d+)? @@/.test(line)) {
      const m = /** @type {RegExpExecArray} */ (/^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line));
      at.oldLine = Number(m[1]);
      at.newLine = Number(m[2]);
      hunk = { index: file.hunks.length, added: 0, removed: 0, lines: [] };
      file.hunks.push(hunk);
    } else if (hunk && line.startsWith("\\ ")) {
      // `\ No newline at end of file`: the line before it ends the file without a line feed.
      file.noFinalNewline = true;
    } else if (hunk && line.length > 0) {
      readHunkLine(hunk, line, at);
    }
  }
  for (const f of files) keepNewText(f);
  return files;
}

// A new file keeps its added lines as one text; the mark of a missing final line feed goes.
/** @param {any} f */
function keepNewText(f) {
  const added = f.hunks.flatMap((/** @type {any} */ h) => h.lines.filter((/** @type {any} */ l) => l.type === "add").map((/** @type {any} */ l) => l.text));
  if (f.status === "new") f.newText = added.length === 0 ? "" : added.join("\n") + (f.noFinalNewline ? "" : "\n");
  delete f.noFinalNewline;
}

// One line of a hunk: added, removed or the same, numbered before and after; `at` holds the next numbers.
/** @param {any} hunk @param {string} line @param {{ oldLine: number, newLine: number }} at */
function readHunkLine(hunk, line, at) {
  const mark = line[0];
  const text = line.slice(1);
  if (mark === "+") {
    hunk.added++;
    hunk.lines.push({ type: "add", oldLine: null, newLine: at.newLine++, text });
  } else if (mark === "-") {
    hunk.removed++;
    hunk.lines.push({ type: "del", oldLine: at.oldLine++, newLine: null, text });
  } else if (mark === " ") {
    hunk.lines.push({ type: "eq", oldLine: at.oldLine++, newLine: at.newLine++, text });
  }
}

// Every file a print names (`files`, the pages among them), with its hunks where the patch gives some: a page and a
// file that is no text have none.
function writesOfPrint(res) {
  const byPath = new Map(filesOfPatch(res.patch).map((f) => [f.path, f]));
  const pages = res.pages && typeof res.pages === "object" ? res.pages : {};
  const removedPages = new Set(Array.isArray(pages.remove) ? pages.remove : []);
  const out = [];
  for (const f of Array.isArray(res.files) ? res.files : []) {
    const path = f && typeof f === "object" ? f.path : String(f);
    out.push(byPath.get(path) || { path, status: removedPages.has(path) ? "removed" : "changed", hunks: [] });
    byPath.delete(path);
  }
  return out.concat([...byPath.values()]);
}

// A refusal `{ code, cause, message, argument }` (form 3), enriched with display helpers for Studio's refusal box.
function refusalObject(env, rawEnv) {
  const r = env.refusal;
  const code = r.code || "";
  const cause = r.cause || "";
  const message = typeof r.message === "string" ? r.message : "";
  const arg = r.argument === undefined || r.argument === null ? "" : String(r.argument);
  return {
    code,
    cause,
    message,
    argument: arg,
    reason: message ? (arg ? `${message} (${arg})` : message) : String(cause),
    detail: arg,
    findings: Array.isArray(rawEnv.findings)
      ? rawEnv.findings
          .filter((f) => f && f.code)
          .map((f) => ({
            place: f.place == null ? "" : String(f.place),
            code: String(f.code),
            message: typeof f.message === "string" ? f.message : "",
            argument: f.argument == null ? "" : String(f.argument)
          }))
      : [],
    result: env.result && typeof env.result === "object" ? env.result : null,
    hint: hintOf(env.result),
    next: nextEntriesOf(rawEnv)
  };
}

// The `next:` entries of a refusal: where a refusal has one, its hint is the text of that entry and its result holds
// none (Part 1, I.4.4).
/** @param {any} rawEnv @returns {any[]} */
function nextEntriesOf(rawEnv) {
  return Array.isArray(rawEnv.next) ? rawEnv.next.filter((n) => n && typeof n === "object") : [];
}

// The hint of the program, which the result of a refusal carries (program §2.4): the raw answer of the refusal box
// says it. None is the empty text.
/** @param {any} result @returns {string} */
function hintOf(result) {
  return result && typeof result.hint === "string" ? result.hint : "";
}

// What a `find` answer says of each thing it lists, as `[address, { kind, description }]`: rpc.js keeps it for the
// titles of the root shown. The adapter itself writes nothing outside the answer.
function seenDescriptionsOf(hits) {
  const out = [];
  for (const h of hits) {
    if (h && typeof h.address === "string" && typeof h.kind === "string") {
      out.push([h.address, { kind: h.kind, description: typeof h.description === "string" ? h.description : "" }]);
    }
  }
  return out;
}

// The level of a finding by its code: the codes of the format (data/codes.tsv) are `E` errors and `N` notices, and a
// unit test holds every code of that table to this rule. A code of another letter, which the page does not know, is
// shown as an error: a finding is never quieted for being unknown.
export function findingLevel(code) {
  return String(code || "").startsWith("N") ? "notice" : "error";
}

function adaptRunCases(items) {
  const seen = new Map();
  return items.map((it, idx) => {
    let id = (it.example || `case-${idx + 1}`) + (it.trial ? `#t${it.trial}` : "");
    const prev = seen.get(id) || 0;
    seen.set(id, prev + 1);
    if (prev > 0) id = `${id}#${prev + 1}`;
    return {
      id,
      trial: it.trial || 1,
      request: it.request || "",
      verdict: it.holds === true ? "holds" : it.holds === false ? "lacks" : "not judged",
      opened: it.way_of_working || (Array.isArray(it.opened_files) ? it.opened_files[0] : "") || "-",
      trace: it.trace || null,
      item: it
    };
  });
}

// The `Effect:` line of the tool an answer of `at` names, as written; none for a tool without one, which `at` gives
// as `unknown` (Part 1, I.5.3) and the page treats as a tool with no declared effect.
/** @param {any} res @param {string} address */
function effectLineOf(res, address) {
  const tool = Array.isArray(res.tools) ? res.tools.find((/** @type {any} */ x) => x && x.address === address) : null;
  return tool && tool.effect !== "unknown" ? String(tool.effect) : "";
}

// One function per tool whose result the screens read in another shape; each changes `res` in place.
const RESULTS = {
  check(res) {
    // Form 3 (AR2 B): `packages`, `remarks`, `due` and `findings` are already lists of named objects.
    if (Array.isArray(res.remarks)) {
      res.remarkList = res.remarks
        .filter((r) => r && typeof r === "object" && r.kind !== "advice")
        .map((r) => ({ kind: String(r.kind || ""), address: r.address, argument: r.argument === undefined ? null : r.argument, message: typeof r.message === "string" ? r.message : "" }));
    }
    res.dueList = Array.isArray(res.due)
      ? res.due
          .filter((d) => d && typeof d === "object")
          .map((d) => Object.assign({ date: d.day }, d))
      : [];
    if (Array.isArray(res.findings)) {
      res.findings = res.findings.map((f) => {
        if (!f || typeof f !== "object") return f;
        const code = String(f.code || "");
        return Object.assign({ where: f.place, level: findingLevel(code) }, f);
      });
    }
  },
  find(res) {
    if (!Array.isArray(res.rows)) return;
    res.hits = res.rows.map((h) => {
      const whole = h.label === "information" && !String(h.address).includes("#");
      let description = whole ? null : h.title;
      if (h.label === "way of working") description = h.when;
      return Object.assign({}, h, { kind: h.label, description, summary: typeof description === "string" ? description : "" });
    });
    res.seenDescriptions = seenDescriptionsOf(res.hits);
  },
  facts(res) {
    if (!Array.isArray(res.lines)) return;
    // `not-offered` lists the ways of working that are followed only, one address each.
    const rels = { object: [], field: [], delivered: [], meta: [], example: [], row: [], notOffered: [] };
    const titles = {};
    for (const line of res.lines) {
      let arr;
      try { arr = typeof line === "string" ? JSON.parse(line) : line; } catch (_) { continue; }
      if (!Array.isArray(arr) || arr.length < 2) continue;
      const rel = arr[0];
      if (rel === "object") {
        rels.object.push({ address: arr[1], kind: arr[2], part: arr[3], file: arr[4], first: arr[5], last: arr[6], description: typeof arr[7] === "string" ? arr[7] : "" });
      } else if (rel === "delivered") {
        rels.delivered.push({ rule: arr[1], way: arr[2] });
      } else if (rel === "field") {
        const [, addr, token, val] = arr;
        rels.field.push({ address: addr, token, value: val });
        if (token === "title" && typeof val === "string" && typeof addr === "string" && !(addr in titles)) titles[addr] = val;
      } else if (rel === "meta") {
        rels.meta.push({ address: arr[1], key: arr[2], value: arr[3] });
      } else if (rel === "example") {
        rels.example.push(arr);
      } else if (rel === "row") {
        rels.row.push({ address: arr[1], line: arr[2], type: arr[3] });
      } else if (rel === "not-offered" && typeof arr[1] === "string") {
        rels.notOffered.push(arr[1]);
      }
    }
    // The facts have four kinds: a table is an `information` object with a `Table` field line. The page names it
    // a table, as `find` and `at` do; a call that asks for no `field` line leaves it `information`.
    const tables = new Set(rels.field.filter((f) => f.token === "Table").map((f) => f.address));
    for (const o of rels.object) if (o.kind === "information" && tables.has(o.address)) o.kind = "table";
    res.relations = rels;
    res.titles = titles;
  },
  at(res) {
    // The answer of `at` (Part 1, I.5.3) in the shape the screens read: `raw` holds its members, its lists of objects
    // as the rows the screens draw; what the facts say of the thing beside it (its fields, links, references, the
    // reach of a rule, the rows of a table, what a row decides) is added by thing-facts.js once they are read.
    const many = Array.isArray(res.address);
    const one = (v) => (many && Array.isArray(v) ? v[0] : v);
    const texts = Array.isArray(res.texts) ? res.texts : [];
    const rows = (list, names) => (Array.isArray(list) ? list.map((o) => (o && typeof o === "object" && !Array.isArray(o) ? names.map((n) => o[n]) : o)) : list);
    const raw = Object.assign({}, res, {
      address: one(res.address),
      file: one(res.file),
      first: texts[0] ? texts[0].first : undefined,
      last: texts[0] ? texts[0].last : undefined,
      description: one(res.when) || one(res.title) || null,
      tools: rows(res.tools, ["address", "effect", "inputs"]),
      walk: rows(res.walk, ["step", "label", "address", "file", "lines", "bytes", "note"]),
      read_not_delivered: rows(res.read_not_delivered, ["rule", "cause"]),
      delivered_from_beside: rows(res.delivered_from_beside, ["rule", "reason"]),
      followed_by: rows(res.followed_by, ["address", "tool"])
    });
    const kinds = { "way of working": "way of working", part: "part", rule: "rule", tool: "tool", table: "table", information: "information" };
    const entry = Object.assign({}, res, {
      address: raw.address,
      kind: kinds[one(res.label)] || (one(res.label) === null ? "example" : "information"),
      title: one(res.title) || "",
      summary: one(res.when) || "",
      effect: effectLineOf(res, raw.address),
      body: texts[0] ? texts[0].text : (typeof res.page === "string" ? res.page : ""),
      file: raw.file,
      raw,
      due: []
    });
    if ((entry.kind === "table") && entry.body) {
      const tbl = parseMarkdownTableFromBody(entry.body);
      if (tbl) {
        entry.header = tbl.header;
        entry.rows = tbl.rows.map((cells) => ({ line: null, cells }));
      }
    }
    Object.assign(res, entry);
    res.entries = [entry];
  },
  // A print: the files it writes with their hunks, and the page paths it writes again.
  change(res) {
    res.writes = writesOfPrint(res);
    const pages = res.pages && typeof res.pages === "object" && !Array.isArray(res.pages) ? res.pages : {};
    res.pagePaths = [].concat(pages.refresh || [], pages.remove || []);
  },
  runs(res) {
    if (Array.isArray(res.runs)) {
      res.runs = res.runs.map((r) => {
        const id = r.id || r.run_id || "";
        return { ...r, id, run_id: id };
      });
    }
    if (res.run && typeof res.run === "object") {
      Object.assign(res, res.run);
      res.id = res.id || res.run_id || "";
      if (!Array.isArray(res.cases) && Array.isArray(res.items)) res.cases = adaptRunCases(res.items);
    } else if (res.blob && typeof res.blob === "object") {
      Object.assign(res, res.blob);
    }
  }
};

// The envelope of the program in the shape the screens read. `ok` is true for an answer that is no refusal;
// `check` answers with exit 1 when it has findings, and `test` when an example failed or was not executed (2.15),
// which are answers: their result holds the verdicts.
export function adaptEnvelope(tool, rawEnv) {
  if (!rawEnv || typeof rawEnv !== "object") return rawEnv;
  const env = Object.assign({}, rawEnv);
  env.ok = !env.refusal && (env.exit === 0 || ((tool === "check" || tool === "test") && env.exit === 1));
  if (env.refusal && typeof env.refusal === "object") env.refusal = refusalObject(env, rawEnv);
  if (!env.result || typeof env.result !== "object") return env;
  const res = Object.assign({}, env.result);
  if (Object.prototype.hasOwnProperty.call(RESULTS, tool)) RESULTS[tool](res, env);
  env.result = res;
  return env;
}
