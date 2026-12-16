// The answers of an export: a page saved with `--export` holds, in its block `recorded`, the calls made when it
// was saved and their answers, and answers from them in place of a server.

/** @type {any[] | null} */
let recordedEntries = null;
/** @type {any} */
let exportMeta = null;

// Reads the block once, at boot. A block that is empty or does not parse holds no export: the page talks to the server.
export function initRecordedData() {
  recordedEntries = null;
  exportMeta = null;
  const block = document.getElementById("recorded");
  const raw = block ? (block.textContent || "").trim() : "";
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      recordedEntries = parsed;
      const meta = parsed.find((e) => Array.isArray(e) && e[0] === "__export_meta");
      if (meta && meta[2] && typeof meta[2] === "object") exportMeta = meta[2];
    }
  } catch (_) {
    recordedEntries = null;
    exportMeta = null;
  }
  return recordedEntries !== null;
}

export function isExportMode() {
  return recordedEntries !== null;
}

export function getExportLang() {
  return exportMeta && typeof exportMeta.lang === "string" ? exportMeta.lang : null;
}

export function getExportSearchIndex() {
  return exportMeta && exportMeta.searchIndex && typeof exportMeta.searchIndex === "object" ? exportMeta.searchIndex : null;
}

export function getExportAudit() {
  return exportMeta && exportMeta.audit && typeof exportMeta.audit === "object" ? exportMeta.audit : null;
}

export function getExportMessages() {
  return exportMeta && exportMeta.messages && typeof exportMeta.messages === "object" ? exportMeta.messages : null;
}

// Two argument objects are the same call when they hold the same members, whatever their order; a member that is
// undefined counts as absent.
function canonicalEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    return a.length === b.length && a.every((x, i) => canonicalEqual(x, b[i]));
  }
  if (typeof a === "object") {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && canonicalEqual(a[k], b[k]));
  }
  return false;
}

// The recorded answer of a call, or null when the export never made it. An export records one root: `root` is no
// part of the call.
export function lookupRecorded(tool, args) {
  if (!recordedEntries) return null;
  const cleanArgs = {};
  for (const [k, v] of Object.entries(args && typeof args === "object" ? args : {})) {
    if (v !== undefined && k !== "root") cleanArgs[k] = v;
  }
  for (const entry of recordedEntries) {
    if (Array.isArray(entry) && entry.length >= 3 && entry[0] === tool && canonicalEqual(entry[1] || {}, cleanArgs)) return entry[2];
  }
  return null;
}
