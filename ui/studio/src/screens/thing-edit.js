// Thing: every edit in place. The editor that takes the place of the reader, the date form, a cell of a table, a
// field of the tab Details, the feedback form and the one-click edits (remove a date, close an item of feedback,
// renew a record).
//
// Each edit goes through `previewAndConfirm`. What the person typed lives in the state of the screen and is
// cleared only by `onTaken`, once the edit is written or kept in the active change: Cancel, Escape, a failed call
// and a refusal leave it as it was. A refusal of the preview is shown under the header, where every edit of this
// screen shows it, and nothing else is drawn again.

import { formatCellValue, el } from "../dom.js";
import { sha256HexSync } from "../sha256.js";
import { isoDateOf, slugifyText, todayIsoDate } from "../text.js";
import { isExportMode } from "../recorded.js";
import { fieldLabel, isFieldToken, memberLabel, t } from "../messages.js";
import { updateParams } from "../navigation.js";
import { openAskDialog } from "../overlays.js";
import { declareRegions, invalidate, redraw } from "../render.js";
import { fetchDrafts, postDraft } from "../rpc.js";
import { app as appState } from "../state.js";
import { findAll } from "../find-all.js";
import { canWrite, previewAndConfirm } from "../write.js";

declareRegions("thing.header", "thing.refusal", "thing.action", "thing.tabs", "thing.panel", "thing.table", "thing.draftbar");

// The kind of the `write` edit for the kind of the thing, or null where the thing has no text of its own to write
// (a row, an example).
export function writeKindFor(entry) {
  if (!entry) return null;
  const k = entry.kind;
  if (k === "rule" || k === "tool" || k === "part") return k;
  if (k === "passage" || k === "table" || k === "record") return "passage";
  if (k === "information") return "file";
  if (k === "way of working") {
    return /(^|\/)SKILL\.md$/.test(String(entry.file || "")) ? "skill" : k;
  }
  return null;
}

// The text that the `write` of that kind replaces: the entry of `texts` that is the thing itself, else the first.
export function ownText(entry) {
  const raw = (entry && entry.raw) || {};
  const texts = Array.isArray(raw.texts) ? raw.texts : [];
  const own = texts.find((x) => x && x.address === entry.address) || texts[0];
  return own && typeof own.text === "string" ? own.text : null;
}

// The heading text that `set ... title` writes: the field `title` for a part or a skill, else the first line of
// the thing's own text after its `#` marks.
function headingText(entry) {
  const fields = Array.isArray(entry.raw && entry.raw.fields) ? entry.raw.fields : [];
  const tf = fields.find((f) => Array.isArray(f) && f[0] === "title");
  if (tf) return String(tf[1] ?? "");
  const own = ownText(entry);
  if (own) {
    const first = own.split("\n")[0];
    if (/^#{1,6}\s/.test(first)) return first.replace(/^#{1,6}\s+/, "");
  }
  return typeof entry.description === "string" ? entry.description : "";
}

function canSetTitle(entry) {
  return ["rule", "way of working", "passage", "table", "record", "tool", "part"].includes(entry.kind);
}

// The local date `days` days from today, as the dates of the folder are written.
function inDaysIso(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return isoDateOf(d);
}

// A refusal of a preview is drawn under the header and brought into view: the form that asked may stand far below.
function showRefusal(state, refusal) {
  state.refusal = refusal;
  redraw("thing.refusal");
  const box = document.querySelector("[data-region='thing.refusal'] > *");
  if (box) box.scrollIntoView({ block: "nearest" });
}

// What every taken edit draws again besides its own form: the bar at the foot and the count on the tab `Changes`.
function taken(...regions) {
  invalidate("thing.draftbar", "chrome", ...regions);
}

async function stage(state, edit, onTaken) {
  const res = await previewAndConfirm(edit, { onTaken });
  if (!res.ok) showRefusal(state, res.refusal);
}

// One form or the editor at a time: opening one closes the other. The header marks the button of the one open,
// and the bar at the foot follows.
function setAction(state, action) {
  state.activeAction = action;
  invalidate("thing.header", "thing.action", "thing.draftbar");
}

// --- The editor of the text, in the place of the reader ---

const EDIT_FIELD = "thing-edit-text";

function textChanged(state) {
  return state.actionValue !== ownText(state.entry);
}

/**
 * Whether the screen holds words the person typed and has not yet put in a change: the editor's text that differs
 * from the file, a feedback, a cell changed, a field of Details typed. The page asks before it goes while it does.
 * @param {any} state
 */
export function thingTyped(state) {
  if (!state || !state.entry) return false;
  const typed = (/** @type {unknown} */ v) => String(v ?? "").trim() !== "";
  if (state.activeAction === "edit_text" && textChanged(state)) return true;
  if (state.activeAction === "feedback" && [state.feedbackHappened, state.feedbackExpected, state.feedbackReporter].some(typed)) return true;
  if (state.cellEdit && state.cellEdit.value !== state.cellEdit.from) return true;
  return Object.keys(state.fieldDrafts || {}).length > 0;
}

// The field is as high as its text, between a few lines and a long screen.
function editorRows(text) {
  return String(Math.min(40, Math.max(6, String(text).split("\n").length + 1)));
}

/** @type {ReturnType<typeof setTimeout> | null} */
let draftTimer = null;
/** @type {Map<string, Promise<any>>} */
const draftChains = new Map();

/** The digest of the text the editor opened on, which a draft carries as its base. @param {any} entry */
export function draftBase(entry) {
  return "sha256:" + sha256HexSync(String(ownText(entry) ?? ""));
}

// The draft follows the editor: saved while its text differs from the file's, removed once it is the file's again,
// the edit is taken or the editor closes. Each answer is read: a draft the server did not keep is said in the bar.
/** @param {any} state @param {"save" | "discard"} action */
function syncDraft(state, action) {
  if (draftTimer) {
    clearTimeout(draftTimer);
    draftTimer = null;
  }
  if (isExportMode() || !canWrite() || !state.entry || !state.entry.file) return;
  const kind = action === "save" && !textChanged(state) ? "discard" : action;
  if (kind === "discard" && !state.draftHeld) return;
  const entry = state.entry;
  const req = kind === "save"
    ? { action: "save", address: entry.address, file: entry.file, text: String(state.actionValue ?? ""), base: draftBase(entry) }
    : { action: "discard", address: entry.address, file: entry.file };
  state.draftHeld = kind === "save";
  const key = entry.file + "\0" + entry.address;
  const prev = draftChains.get(key) || Promise.resolve();
  const next = prev.then(() => postDraft(appState.rpcCtx(), /** @type {any} */ (req))).then(async (/** @type {any} */ res) => {
    const unsaved = !res.ok && !(res.status === 502 && (await draftStandsAsAsked(req)));
    if (unsaved !== Boolean(state.draftUnsaved)) {
      state.draftUnsaved = unsaved;
      invalidate("thing.draftbar");
    }
    return res;
  });
  draftChains.set(key, next);
}

/**
 * Whether the drafts the server holds now are what a request asked for: its text saved, or no draft left. A 502 can
 * follow an act that was made (the line of its outcome could not be added to the audit record), so the bar reads the
 * drafts again instead of saying a kept draft was lost.
 * @param {{ action: string, address: string, file: string, text?: string }} req
 */
async function draftStandsAsAsked(req) {
  const listed = await fetchDrafts(appState.rpcCtx());
  if (!listed.ok) return false;
  const found = listed.drafts.find((/** @type {any} */ d) => d.address === req.address && d.file === req.file);
  return req.action === "save" ? Boolean(found) && found.text === req.text : !found;
}

/** @param {any} state */
function queueDraftSave(state) {
  if (draftTimer) clearTimeout(draftTimer);
  draftTimer = setTimeout(() => syncDraft(state, "save"), 200);
}

function closeEditor(state) {
  syncDraft(state, "discard");
  state.activeAction = null;
  state.draftRestored = null;
  redraw("thing.header", "thing.action", "thing.panel", "thing.draftbar");
  const edit = document.querySelector("[data-el='thing-btn-edit']");
  if (edit) edit.focus();
}

// Leaves the editor and stages nothing. Typed text is not dropped on one key: the page asks first, and
// the answer that keeps the editor has the focus.
function leaveEditor(state) {
  if (!textChanged(state)) return closeEditor(state);
  return openAskDialog({ text: t("S.thing.edit.leave_ask"), items: [], yes: t("S.thing.edit.leave_yes"), no: t("S.thing.edit.leave_no"), onYes: () => closeEditor(state) });
}

/**
 * The edit of the editor is taken, kept or joined to the active change: the text is no longer the editor's, and its
 * draft goes with the editor, whichever way it was taken.
 * @param {any} state
 */
export function afterEditTaken(state) {
  syncDraft(state, "discard");
  state.activeAction = null;
  state.draftRestored = null;
  state.refusal = null;
  taken("thing.header", "thing.refusal", "thing.panel");
}

function previewEdit(state) {
  if (!textChanged(state)) return null;
  const entry = state.entry;
  return stage(state, { op: "write_text", kind: writeKindFor(entry), address: entry.address, text: state.actionValue }, () => afterEditTaken(state));
}

// `Edit`: the reader of the tab Text becomes a field with the text as the file holds it, and the field takes the
// focus. Pressed while the editor is open, it leaves it. No draft is written before the text differs from the file.
export function toggleTextEditor(state, app) {
  if (state.activeAction === "edit_text") return leaveEditor(state);
  state.actionValue = ownText(state.entry);
  setAction(state, "edit_text");
  if (app.params.tab !== "text") updateParams({ tab: "text" });
  redraw("thing.header", "thing.action", "thing.tabs", "thing.panel", "thing.draftbar");
  const field = document.getElementById(EDIT_FIELD);
  if (field) field.focus();
  return null;
}

// The keys of the editor: Escape leaves it, Ctrl-Enter or Cmd-Enter previews the change.
export function editorKeyDown(ev, state) {
  if (ev.key === "Escape") {
    ev.preventDefault();
    ev.stopPropagation();
    return leaveEditor(state);
  }
  if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) {
    ev.preventDefault();
    return previewEdit(state);
  }
  return null;
}

// The field that stands where the reader stood. It keeps its node while the person types: a key changes the state,
// and the bar at the foot only when the text starts or stops to differ from the file.
export function renderTextEditor(state) {
  return el(
    "label",
    { class: "field-label text-editor" },
    el("span", {}, t("S.thing.edit.field")),
    el("textarea", {
      class: "textarea textarea-code",
      id: EDIT_FIELD,
      "data-el": "thing-edit-field",
      rows: editorRows(state.actionValue),
      spellcheck: "false",
      value: state.actionValue,
      onInput: (ev) => {
        const before = textChanged(state);
        state.actionValue = ev.target.value;
        ev.target.rows = editorRows(state.actionValue);
        queueDraftSave(state);
        if (textChanged(state) !== before) invalidate("thing.draftbar");
      },
      onKeyDown: (ev) => editorKeyDown(ev, state)
    })
  );
}

// The bar of the editor, at the foot of the window: what is edited, Cancel, and Preview change, which opens the
// difference with the file before anything is written.
export function renderEditBar(state) {
  const raw = state.entry.raw || {};
  return el(
    "div",
    { class: "draft-bar", "data-el": "thing-edit-bar", role: "group", "aria-label": t("S.thing.act.edit_text") },
    el(
      "span",
      {},
      t("S.thing.edit.bar", { file: raw.file || state.entry.file || state.entry.address }),
      state.draftRestored === "current" ? " · " + t("S.thing.draft.restored") : "",
      state.draftRestored === "stale" ? " · " + t("S.thing.draft.stale") : "",
      state.draftUnsaved ? " · " + t("S.thing.draft.not_saved") : ""
    ),
    el(
      "div",
      { class: "row-actions" },
      el("button", { type: "button", class: "btn btn-ghost", "data-el": "thing-edit-cancel", onClick: () => leaveEditor(state) }, t("S.confirm.cancel")),
      el("button", { type: "button", class: "btn btn-primary", "data-el": "thing-edit-preview", disabled: !textChanged(state), onClick: () => previewEdit(state) }, t("S.thing.preview_change"))
    )
  );
}

// --- The forms opened from the header and the strip ---

// The new date starts a week from today and keeps the words of the date it replaces.
export function openDueForm(state, due) {
  state.actionValue = inDaysIso(7);
  state.actionWords = (due && due.words) || "";
  setAction(state, "set_due");
}

export function toggleFeedbackForm(state) {
  setAction(state, state.activeAction === "feedback" ? null : "feedback");
}

export function removeDueDate(state) {
  return stage(state, { op: "set_field", address: state.entry.address, token: "Due", values: [], labelKey: "S.thing.act.remove_date" }, () => taken());
}

export function closeFeedbackItem(state, path) {
  return stage(state, { op: "close_feedback", where: path }, () => taken());
}

// The button that renews a record behind the way of working it records.
export function renderRenewButton(state) {
  const renew = () => stage(state, { op: "renew_record", address: state.entry.address }, () => taken());
  return el("button", { type: "button", class: "btn", onClick: renew }, t("S.thing.record.renew_btn"));
}

function submitDue(state) {
  const words = state.actionWords ? " " + state.actionWords : "";
  const edit = { op: "set_field", address: state.entry.address, token: "Due", values: [state.actionValue + words], labelKey: "S.thing.act.new_date" };
  return stage(state, edit, () => {
    state.activeAction = null;
    state.refusal = null;
    taken("thing.header", "thing.action", "thing.refusal");
  });
}

function formField(labelKey, field) {
  return el("label", { class: "field-label" }, el("span", {}, t(labelKey)), field);
}

function stateInput(state, id, key, type) {
  return el("input", {
    type: type || "text",
    id,
    class: "input",
    value: state[key] || "",
    onInput: (ev) => {
      state[key] = ev.target.value;
    }
  });
}

function dueFields(state) {
  return el(
    "div",
    { class: "form-grid" },
    formField("S.thing.form.due_date", stateInput(state, "thing-due-date", "actionValue", "date")),
    formField("S.thing.form.due_words", stateInput(state, "thing-due-words", "actionWords"))
  );
}

// --- The feedback form ---

// The id of an item: fb-<YYYYMMDD>-<hhhh>, from the day, the reporter, the address of the thing and the first
// line, with -2, -3... when an item of the part `feedback` already has it. No part `feedback` (R02): the edit
// makes it. Any other refusal of `find` is shown and nothing is previewed.
async function feedbackId(state, app, seed) {
  const res = await findAll(app.rpcCtx(), { part: "feedback" });
  if (res.envelope.ok) {
    const used = ((res.envelope.result && res.envelope.result.hits) || []).map((h) => String(h.address || ""));
    // The first suffix no item uses: the list of items is finite, so some k beyond its length is always free.
    const taken = (id) => used.some((a) => a.startsWith("feedback/" + id + "-"));
    let k = 1;
    let id = seed;
    while (taken(id)) {
      k += 1;
      id = seed + "-" + k;
    }
    return { id, makePart: false };
  }
  const refusal = res.envelope.refusal || { uiKey: "S.refusal.other" };
  if (refusal.code === "R02") return { id: seed, makePart: true };
  showRefusal(state, refusal);
  return null;
}

async function submitFeedback(state, app) {
  const entry = state.entry;
  const happened = state.feedbackHappened.trim();
  if (!happened) return;
  const firstLine = happened.split(/\r?\n/)[0];
  const day = todayIsoDate();
  const reporter = state.feedbackReporter.trim();
  const hhhh = sha256HexSync(day + "\n" + reporter + "\n" + entry.address + "\n" + firstLine).slice(0, 4);
  const named = await feedbackId(state, app, "fb-" + day.replace(/-/g, "") + "-" + hhhh);
  if (!named) return;
  const edit = {
    op: "add_feedback",
    address: entry.address,
    file: entry.file || "",
    kind: entry.kind || "",
    id: named.id,
    slug: slugifyText(firstLine).slice(0, 40).replace(/-+$/, "") || "item",
    date: day,
    happened,
    expected: state.feedbackExpected.trim() || undefined,
    reporter: reporter || undefined,
    make_part: named.makePart
  };
  await stage(state, edit, () => {
    state.feedbackHappened = "";
    state.feedbackExpected = "";
    state.feedbackReporter = "";
    state.activeAction = null;
    taken("thing.action", "thing.header");
  });
}

function feedbackFields(state) {
  const happened = el("textarea", {
    class: "textarea",
    id: "thing-fb-happened",
    rows: "3",
    required: true,
    value: state.feedbackHappened,
    onInput: (ev) => {
      state.feedbackHappened = ev.target.value;
    }
  });
  return [
    formField("S.thing.fb.happened", happened),
    el(
      "div",
      { class: "form-grid" },
      formField("S.thing.fb.expected", stateInput(state, "thing-fb-expected", "feedbackExpected")),
      formField("S.thing.fb.reporter", stateInput(state, "thing-fb-reporter", "feedbackReporter"))
    )
  ];
}

// The form open under the header (a new date, or a feedback item), or nothing. Its button is the filled one of
// the screen while it is open; it previews the change, and nothing is written before the person confirms.
export function renderActionForm(state, app) {
  const feedback = state.activeAction === "feedback";
  if (!feedback && state.activeAction !== "set_due") return null;
  const named = feedback
    ? { "data-el": "thing-feedback-form", "aria-label": t("S.thing.act.add_feedback") }
    : { "data-el": "thing-action-form", "aria-label": t("S.thing.act.new_date") };
  return el(
    "form",
    Object.assign(named, {
      class: "card inline-form",
      onSubmit: (ev) => {
        ev.preventDefault();
        return feedback ? submitFeedback(state, app) : submitDue(state);
      }
    }),
    feedback ? feedbackFields(state) : dueFields(state),
    el(
      "div",
      { class: "row-actions" },
      el("button", { type: "submit", class: "btn btn-primary" }, t("S.thing.preview_change")),
      el("button", { type: "button", class: "btn btn-ghost", onClick: () => setAction(state, null) }, t("S.confirm.cancel"))
    )
  );
}

// --- A cell of a table ---

function stageCell(state, entry, row, cIdx) {
  const tableAddress = entry.kind === "row" ? entry.raw?.table || entry.address : entry.address;
  const cells = row.cells.slice();
  cells[cIdx] = state.cellEdit.value;
  return stage(state, { op: "row", address: tableAddress, cells }, () => {
    state.cellEdit = null;
    taken("thing.table");
  });
}

function cellInput(entry, state, row, rIdx, cIdx, header) {
  return el("input", {
    type: "text",
    id: "thing-cell-edit",
    class: "input",
    "data-el": "thing-inline-field",
    "aria-label": (header[cIdx] || "") + " " + (rIdx + 1),
    value: state.cellEdit.value,
    onInput: (ev) => {
      state.cellEdit.value = ev.target.value;
    },
    onKeyDown: (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        return stageCell(state, entry, row, cIdx);
      }
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        state.cellEdit = null;
        invalidate("thing.table");
      }
      return null;
    }
  });
}

// One cell of the grid of Thing: a button that opens it, or the field of the cell open.
export function renderEditableCell(entry, state, row, rIdx, cIdx, header) {
  const c = row.cells[cIdx];
  if (state.cellEdit && state.cellEdit.r === rIdx && state.cellEdit.c === cIdx) return el("td", {}, cellInput(entry, state, row, rIdx, cIdx, header));
  return el(
    "td",
    {},
    el(
      "button",
      {
        type: "button",
        class: "cell-btn",
        "data-el": "thing-inline-field",
        onClick: () => {
          state.cellEdit = { r: rIdx, c: cIdx, value: c, from: c };
          redraw("thing.table");
          const input = document.getElementById("thing-cell-edit");
          if (input) input.focus();
        }
      },
      formatCellValue(c)
    )
  );
}

// --- The fields of the tab Details ---

// A field shows what the person typed until the edit is taken (`state.fieldDrafts`, by the id of the field).
// Once taken, the field keeps its node and the value staged.
function fieldInput(state, id, label, value, onStage) {
  return el("input", {
    type: "text",
    id,
    class: "input",
    "data-el": "thing-inline-field",
    "aria-label": label,
    value: id in state.fieldDrafts ? state.fieldDrafts[id] : value,
    readOnly: isExportMode(),
    onInput: (ev) => {
      state.fieldDrafts[id] = ev.target.value;
    },
    onKeyDown: (ev) => {
      if (isExportMode()) return null;
      if (ev.key === "Enter") {
        ev.preventDefault();
        return onStage(ev.target.value);
      }
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        delete state.fieldDrafts[id];
        ev.target.value = value;
        ev.target.blur();
      }
      return null;
    }
  });
}

// One `set` per token with every value of that token. `ids` are the fields whose drafts the edit takes.
function stageField(state, token, values, label, ids) {
  return stage(state, { op: "set_field", address: state.entry.address, token, values, label }, () => {
    for (const id of ids) delete state.fieldDrafts[id];
    taken();
  });
}

function groupedFields(raw) {
  const fields = Array.isArray(raw.fields) ? raw.fields.filter((f) => Array.isArray(f) && f[0] !== "title") : [];
  const groups = new Map();
  for (const f of fields) {
    const token = String(f[0]);
    if (!groups.has(token)) groups.set(token, []);
    groups.get(token).push(String(f[1] ?? ""));
  }
  return groups;
}

// The name of a field row. A token of the format is a word the person writes in the file: the row says it in
// the words of the page, then quotes it as the file writes it, in the type of code; a token the tables do not
// know is quoted alone. `name` and `description` are members the program derives, with no word in the file.
function fieldName(token, written) {
  if (!isFieldToken(token)) return { words: memberLabel(token), parts: memberLabel(token) };
  const words = fieldLabel(token);
  return { words: words || written, parts: [words ? el("span", {}, words) : null, el("code", { class: "field-token" }, written)] };
}

function fieldGroupRow(state, token, values, nextId) {
  const ids = values.map(() => nextId());
  const current = values.slice();
  const name = fieldName(token, token + ":");
  const shown = values.map((v, i) => {
    if (token === "name") return el("span", { class: "mono" }, v);
    return fieldInput(state, ids[i], name.words, v, (nv) => {
      current[i] = nv;
      return stageField(state, token, current.slice(), name.words, ids);
    });
  });
  return [el("dt", {}, name.parts), el("dd", { class: "field-values" }, shown)];
}

// The rows of the tab Details that edit: the title, the field lines grouped by token, and the meta values (token
// `meta.<key>`). The field `name` is read only.
export function renderFieldRows(entry, state) {
  const raw = entry.raw || {};
  const rows = [];
  let n = 0;
  const nextId = () => "thing-field-" + n++;
  if (canSetTitle(entry)) {
    const label = t("S.thing.field.title");
    rows.push(el("dt", {}, el("label", { for: "thing-field-title" }, label)));
    rows.push(el("dd", {}, fieldInput(state, "thing-field-title", label, headingText(entry), (v) => stageField(state, "title", [v], label, ["thing-field-title"]))));
  }
  for (const [token, values] of groupedFields(raw)) rows.push(...fieldGroupRow(state, token, values, nextId));
  for (const m of Array.isArray(raw.meta) ? raw.meta : []) {
    if (!Array.isArray(m)) continue;
    const token = "meta." + String(m[0]);
    const id = nextId();
    const name = fieldName("Meta", String(m[0]) + ":");
    const label = name.words + " " + String(m[0]);
    rows.push(el("dt", {}, name.parts));
    rows.push(el("dd", {}, fieldInput(state, id, label, String(m[1] ?? ""), (v) => stageField(state, token, [v], label, [id]))));
  }
  return rows;
}
