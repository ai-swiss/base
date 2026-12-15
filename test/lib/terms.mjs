// The register of interface terms (ui/studio/terms.tsv) read and held against the four Studio message tables and the
// two copies of the register in TRANSLATING.md and TRANSLATING.fr.md. Every problem is one sentence that names the
// line of the register, the key or the page, and the command that checks it again.

export const TERMS_FILE = "ui/studio/terms.tsv";
export const TERMS_COMMAND = "node test/test-studio-units.mjs";
/** The languages of Studio, each with its term, its forms and its not-list in the register. */
export const LANGS = /** @type {const} */ (["en", "fr", "de", "it"]);
const COLUMNS = ["id", ...LANGS, "keys", ...LANGS.map((l) => `not_${l}`), "note"];

/** @typedef {typeof LANGS[number]} Lang */
/** @typedef {Record<Lang, string[]>} ByLang */
/** @typedef {{ line: number, id: string, terms: ByLang, keys: string[], not: ByLang, note: string }} Term */
/** @typedef {Record<Lang, Record<string, string>>} Tables */
/** @typedef {{ en: string, fr: string }} Pages */

/** @param {string} cell */
const list = (cell) => (cell ? cell.split("|").filter(Boolean) : []);

// A code span (`Table:`) is a token of the format, which stays in English in every language: it is not read.
/** @param {string} value */
const prose = (value) => value.replace(/`[^`]*`/g, " ");

// A form matches on whole words, case ignored: no letter or digit touches either end. `{n}` counts as a non-letter.
/** @param {string} form */
export function wordPattern(form) {
  const escaped = form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "iu");
}

/** One line of the register as a row, or a thrown sentence. @param {string[]} cells @param {number} line @param {string} file */
function rowOf(cells, line, file) {
  /** @param {(lang: Lang) => string} cell @returns {ByLang} */
  const byLang = (cell) => ({ en: list(cell("en")), fr: list(cell("fr")), de: list(cell("de")), it: list(cell("it")) });
  /** @param {string} name */
  const at = (name) => cells[COLUMNS.indexOf(name)];
  const terms = byLang((l) => at(l));
  if (!at("id") || !at("note") || LANGS.some((l) => terms[l].length === 0)) throw new Error(`${file}:${line}: id, ${LANGS.join(", ")} and note must not be empty`);
  return { line, id: at("id"), terms, keys: list(at("keys")), not: byLang((l) => at(`not_${l}`)), note: at("note") };
}

/** Rows of the register, or a thrown sentence that names the line that cannot be read. @param {string} text @returns {Term[]} */
export function readTerms(text, file = TERMS_FILE) {
  /** @type {Term[]} */
  const rows = [];
  let header = false;
  text.split("\n").forEach((line, i) => {
    if (line === "" || line.startsWith("#")) return;
    const cells = line.split("\t");
    if (line.includes("\r")) throw new Error(`${file}:${i + 1}: the line ends in a carriage return; save the file with LF line ends`);
    if (cells.length !== COLUMNS.length) throw new Error(`${file}:${i + 1}: ${cells.length} columns, ${COLUMNS.length} expected (${COLUMNS.join(", ")}); check the tabs of that line`);
    if (header) rows.push(rowOf(cells, i + 1, file));
    else if (cells.join("\t") === COLUMNS.join("\t")) header = true;
    else throw new Error(`${file}:${i + 1}: the header must be ${COLUMNS.join(" ")}`);
  });
  if (!header) throw new Error(`${file}: no header line (${COLUMNS.join(" ")})`);
  return rows;
}

/** Each id once. @param {Term[]} rows @param {(r: Term) => string} at */
function idProblems(rows, at) {
  const seen = new Map();
  return rows.flatMap((r) => {
    if (seen.has(r.id)) return [`${at(r)}: the id is also on line ${seen.get(r.id)}; give each notion one line`];
    seen.set(r.id, r.line);
    return [];
  });
}

/** Every key of a row says a form of its term, in each table. @param {Term[]} rows @param {Tables} tables @param {(r: Term) => string} at */
function keyProblems(rows, tables, at) {
  return rows.flatMap((r) => r.keys.flatMap((key) => LANGS.flatMap((lang) => {
    const value = tables[lang][key];
    if (value === undefined) return [`${at(r)}: the key ${key} is not in messages-studio.${lang}.tsv; correct the keys column or add the key`];
    if (r.terms[lang].some((form) => wordPattern(form).test(prose(value)))) return [];
    return [`${at(r)}: ${key} [${lang}] says none of ${r.terms[lang].join(", ")}: "${value}"; use the term of the register`];
  })));
}

/** The rows of which `rx` matches a form in `lang`. @param {Term[]} rows @param {RegExp} rx @param {Lang} lang */
const holdersOf = (rows, rx, lang) => rows.filter((other) => other.terms[lang].some((form) => rx.test(form)));

/** No message says a word set aside, and no notion sets aside the term of another. @param {Term[]} rows @param {Tables} tables @param {(r: Term) => string} at */
function banProblems(rows, tables, at) {
  return rows.flatMap((r) => LANGS.flatMap((lang) => r.not[lang].flatMap((ban) => {
    const rx = wordPattern(ban);
    const said = Object.entries(tables[lang]).filter(([, value]) => rx.test(prose(value))).map(([key, value]) => `${at(r)}: ${key} [${lang}] says "${ban}", which the register sets aside: "${value}"`);
    const taken = holdersOf(rows, rx, lang).map((other) => `${at(r)}: "${ban}" is set aside, yet it is a form of ${other.id} (line ${other.line}) [${lang}]`);
    return [...said, ...taken];
  })));
}

// The pages carry the register as tables: four cells for English and French (term, term, set-aside words, set-aside
// words), five for German and Italian (the English term, term, term, set-aside words, set-aside words).
/** @param {Term} r */
const pageRows = (r) => [
  [r.terms.en[0], r.terms.fr[0], r.not.en.join(", "), r.not.fr.join(", ")],
  [r.terms.en[0], r.terms.de[0], r.terms.it[0], r.not.de.join(", "), r.not.it.join(", ")],
];

/** Both pages carry every row of the register. @param {Term[]} rows @param {Pages} pages @param {(r: Term) => string} at */
function pageProblems(rows, pages, at) {
  return /** @type {const} */ (["en", "fr"]).flatMap((lang) => {
    const page = lang === "en" ? "TRANSLATING.md" : "TRANSLATING.fr.md";
    const tableRows = new Set(pages[lang].split("\n").filter((l) => l.startsWith("| ")).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()).join("\t")));
    return rows.flatMap((r) => pageRows(r).filter((cells) => !tableRows.has(cells.join("\t"))).map((cells) => `${at(r)}: ${page} has no row | ${cells.join(" | ")} |; the page and the register must say the same`));
  });
}

/**
 * Problems of the register against the four Studio tables and the two pages (TRANSLATING.md and TRANSLATING.fr.md).
 * An empty list means they agree.
 * @param {Term[]} rows @param {Tables} tables @param {Pages} pages
 */
export function termProblems(rows, tables, pages, file = TERMS_FILE) {
  /** @param {Term} r */
  const at = (r) => `${file}:${r.line} (${r.id})`;
  return [...idProblems(rows, at), ...keyProblems(rows, tables, at), ...banProblems(rows, tables, at), ...pageProblems(rows, pages, at)];
}
