// The message register of the page: English and French compiled in, with the overrides of /studio-config
// (program §7.4, Messages).

let currentLang = "en";
/** @type {Record<string, Record<string, string>>} */
let configOverrides = {};

// build.mjs injects the compiled tables as COMPILED_MESSAGES = { en: {...}, fr: {...} }.
// The overrides are kept per language and only where they are text: t() fills a value as a template, and a number or
// an object there would throw inside a draw. What is left out is returned, as "<lang>.<key>", and said on the console.
/** @param {unknown} overrides */
export function setConfigMessages(overrides) {
  configOverrides = {};
  /** @type {string[]} */
  const dropped = [];
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) return dropped;
  for (const [lang, table] of Object.entries(overrides)) {
    if (!table || typeof table !== "object" || Array.isArray(table)) {
      dropped.push(lang);
      continue;
    }
    /** @type {Record<string, string>} */
    const kept = {};
    for (const [key, value] of Object.entries(table)) {
      if (typeof value === "string") kept[key] = value;
      else dropped.push(lang + "." + key);
    }
    configOverrides[lang] = kept;
  }
  if (dropped.length) console.warn(`Studio: messages of the configuration left out, not text: ${dropped.join(", ")}`);
  return dropped;
}

export function setCurrentLang(lang) {
  currentLang = lang || "en";
}

export function getCurrentLang() {
  return currentLang;
}

/**
 * The label of a view or an extension in the language of the page: one string for every language, or one per
 * language with `en` as the fallback (program §7.1); the id where there is none.
 * @param {{ id?: string, label?: string | Record<string, string> } | null | undefined} item
 * @returns {string}
 */
export function labelOf(item) {
  const label = item && item.label;
  if (typeof label === "string" && label !== "") return label;
  if (label && typeof label === "object") return label[currentLang] || label.en || (item && item.id) || "";
  return (item && item.id) || "";
}

/** Whether `tag` holds every Studio key of the English table (no partial language offered in the toggle). */
function isCompleteLang(tag) {
  const base = typeof COMPILED_MESSAGES !== "undefined" ? COMPILED_MESSAGES : { en: {}, fr: {} };
  if (tag === "en") return true;
  const enKeys = Object.keys(base.en || {});
  if (enKeys.length === 0) return true;
  const compiled = base[tag];
  const over = configOverrides[tag];
  for (const k of enKeys) {
    const has = (over && Object.prototype.hasOwnProperty.call(over, k)) || (compiled && Object.prototype.hasOwnProperty.call(compiled, k));
    if (!has) return false;
  }
  return true;
}

export function getAvailableLangs() {
  const base = typeof COMPILED_MESSAGES !== "undefined" ? COMPILED_MESSAGES : { en: {}, fr: {} };
  const langs = ["en", "fr"];
  for (const tag of Object.keys(base)) {
    if (!langs.includes(tag) && isCompleteLang(tag)) langs.push(tag);
  }
  for (const tag of Object.keys(configOverrides)) {
    if (!langs.includes(tag) && isCompleteLang(tag)) langs.push(tag);
  }
  return langs;
}

// Whether t() has a message for the code, by the same lookup as t().
export function hasMessage(code) {
  return tableOf(code) !== null;
}

// The plural category of a count in the interface language (`one`, `other`, and the others of Intl): French says
// 0 in the singular, English does not.
function pluralCategory(n) {
  try {
    return new Intl.PluralRules(currentLang).select(n);
  } catch (_) {
    return new Intl.PluralRules("en").select(n);
  }
}

// The table that answers a code: the overrides of the language of the page, its compiled table, then the same two
// in English; null when none holds it.
function tableOf(code) {
  const base = typeof COMPILED_MESSAGES !== "undefined" ? COMPILED_MESSAGES : { en: {}, fr: {} };
  for (const table of [configOverrides[currentLang], base[currentLang], configOverrides.en, base.en]) {
    if (table && Object.prototype.hasOwnProperty.call(table, code)) return table;
  }
  return null;
}

// A message with a count `n` takes the form of its plural category when the table that answers it holds one
// (`<code>_one`); the key itself is the form of every other count. A caller names the message, never its form.
export function t(code, vars) {
  const table = tableOf(code);
  if (!table) return code;
  let tpl = table[code];
  if (vars && typeof vars.n === "number" && Number.isFinite(vars.n)) {
    const form = code + "_" + pluralCategory(vars.n);
    if (form !== code + "_other" && Object.prototype.hasOwnProperty.call(table, form)) tpl = table[form];
  }
  if (!vars) return tpl;
  return tpl.replace(/\{([A-Za-z0-9_]+)\}/g, (_, k) =>
    Object.prototype.hasOwnProperty.call(vars, k) && vars[k] !== undefined && vars[k] !== null
      ? String(vars[k])
      : "{" + k + "}"
  );
}

const KIND_CODE_MAP = {
  rule: "S.kind.rule",
  "way of working": "S.kind.way_of_working",
  table: "S.kind.table",
  tool: "S.kind.tool",
  record: "S.kind.record",
  information: "S.kind.information",
  passage: "S.kind.passage",
  part: "S.kind.part",
  example: "S.kind.example",
  row: "S.kind.row",
  file: "S.kind.file",
  page: "S.kind.page",
  face: "S.kind.face"
};

// `at` and `why` write reasons in fixed English forms; the page translates them from those forms by S. keys,
// never by a model. A form the page does not know is shown as the program wrote it (program §2.7, `at`, and
// §2.9, `why`).
const REASON_FORMS = [
  [/^delivered from beside: (.+)$/, "S.reason.beside", "reason"],
  [/^not delivered: (.+)$/, "S.reason.not_delivered", "cause"],
  [/^delivered: (.+)$/, "S.reason.delivered", "reason"],
  [/^inside (.+)$/, "S.reason.inside", "part"],
  [/^adopted by (.+)$/, "S.reason.adopted", "part"],
  [/^named (.+)$/, "S.reason.named", "thing"],
  [/^replaced by (.+)$/, "S.reason.replaced", "thing"],
  [/^cited by delivered rule (.+)$/, "S.reason.cited_by", "thing"],
  [/^cited by delivered rule$/, "S.reason.cited", null],
  [/^no scope line holds$/, "S.reason.no_scope", null],
  [/^above its package$/, "S.reason.above_package", null],
  [/^on the way down$/, "S.reason.way_down", null],
  [/^on the way up$/, "S.reason.way_up", null],
  [/^the lines of its table$/, "S.reason.table_lines", null],
  [/^not on the way$/, "S.reason.not_on_way", null]
];

// `nameOf` turns an address of a reason (a part, a rule) into the words the page shows for it (its title).
export function reasonLabel(text, nameOf) {
  if (text === null || text === undefined || text === "") return "";
  const raw = String(text);
  // Several reasons for one rule are joined by "; " in their sorted order (program §2.7, `at`).
  if (raw.includes("; ")) return raw.split("; ").map((x) => reasonLabel(x, nameOf)).join("; ");
  for (const [re, key, slot] of REASON_FORMS) {
    const m = re.exec(raw);
    if (!m) continue;
    if (!slot) return t(key);
    const inner =
      slot === "reason" || slot === "cause"
        ? reasonLabel(m[1], nameOf)
        : typeof nameOf === "function"
        ? nameOf(m[1])
        : m[1];
    return t(key, { [slot]: inner });
  }
  return raw;
}

// The name of a member of a result in Details: its words in the interface language when the register has them.
export function memberLabel(name) {
  const key = "S.member." + String(name);
  return hasMessage(key) ? t(key) : String(name).replace(/_/g, " ");
}

// A field line of the facts names its token as the file writes it (`Use when`, `Applies to`); `title`, `name` and
// `description` are members the program derives, which the format does not count among its tokens.
const DERIVED_FIELDS = new Set(["title", "name", "description"]);

export function isFieldToken(token) {
  return !DERIVED_FIELDS.has(String(token));
}

// The words of the page for a token of the format, or the empty text for a token the tables do not know.
export function fieldLabel(token) {
  const key = "S.field." + String(token).toLowerCase().replace(/ /g, "_");
  return hasMessage(key) ? t(key) : "";
}

// The type of an input, which a tool declares in the words of the format (`whole number`, `one of a, b`), said in
// the interface language. The members of `one of` and the two values of `yes or no` stay as the person must type
// them. A type the format does not have is shown as written.
const INPUT_TYPES = { "whole number": "S.input_type.whole_number", number: "S.input_type.number", "yes or no": "S.input_type.yes_or_no", date: "S.input_type.date", text: "S.input_type.text" };

export function inputTypeLabel(type) {
  const raw = String(type || "");
  if (Object.prototype.hasOwnProperty.call(INPUT_TYPES, raw)) return t(INPUT_TYPES[raw]);
  if (raw.startsWith("one of ")) return t("S.input_type.one_of", { list: raw.slice("one of ".length) });
  return raw;
}

export function kindLabel(kind) {
  const code = KIND_CODE_MAP[kind];
  return code ? t(code) : String(kind || "");
}

export function kindFamily(kind) {
  if (kind === "table" || kind === "tool" || kind === "record") return "solid";
  if (kind === "rule" || kind === "way of working") return "dashed";
  return "plain";
}

export function columnLabel(colName) {
  const mapped = {
    started_at: "S.runs.col.when",
    module_id: "S.runs.col.module",
    duration_ms: "S.runs.col.time"
  };
  if (mapped[colName]) return t(mapped[colName]);
  return String(colName).replace(/_/g, " ");
}

// A date of the folder (YYYY-MM-DD) as the interface language writes a date alone, the same words as the dates of
// `Runs`; the spaces are no-break spaces, so a date never breaks across two lines. A value that is not
// such a date is returned as it is.
export function localDate(iso) {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso === undefined || iso === null ? "" : String(iso);
  const d = new Date(iso + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return localMoment(d, { dateStyle: "medium", timeZone: "UTC" }).replace(/\s/g, "\u00a0");
  } catch (_) {
    return iso;
  }
}

// The locale of a date of the page per interface language, the Swiss one for the national languages; another
// language writes it as British English does.
/** @type {Record<string, string>} */
const DATE_LOCALES = { fr: "fr-CH", de: "de-CH", it: "it-CH" };

// A moment in the words of the interface language. French writes the first day of a month «1er» («1er juin 2027»),
// which Intl does not: the day is taken from the parts of the date, never by matching the text.
export function localMoment(date, options) {
  const parts = new Intl.DateTimeFormat(DATE_LOCALES[currentLang] || "en-GB", options).formatToParts(date);
  return parts.map((p) => (currentLang === "fr" && p.type === "day" && p.value === "1" ? "1er" : p.value)).join("");
}
