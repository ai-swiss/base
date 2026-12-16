// The documentation the server holds: its list, the document open and the text typed to filter the list. Shared by
// the screen `Docs` and by the guide drawer of Page 0.

import { invalidate } from "./render.js";
import { fetchDocContent, fetchDocsList } from "./rpc.js";
import { app } from "./state.js";

// The sections of the guide the page carries, by the keys of their title and their text.
export const GUIDE_SECTIONS = [
  ["S.guide.kinds_title", "S.guide.kinds_body"],
  ["S.guide.shaping_title", "S.guide.shaping_body"],
  ["S.guide.doors_title", "S.guide.doors_body"],
  ["S.guide.pack_title", "S.guide.pack_body"],
  ["S.guide.limits_title", "S.guide.limits_body"]
];

const SHOWING_THE_DOCUMENT = ["docs.rail", "docs.article", "guide.body"];
const SHOWING_THE_LIST = ["docs.list", "guide.list"];

// Reads the list once. A read that fails leaves no list and records the status, which the screen says.
export async function loadDocsList() {
  const res = await fetchDocsList(app.params.token || "");
  app.docsList = res.ok ? res.value : null;
  app.docsUnread = res.ok ? null : res.status;
}

// The document as the page holds it: read, or marked `failed` when the server could not give it.
export async function readDoc(docId) {
  const res = await fetchDocContent(docId, app.params.token || "");
  return res.ok ? res.value : { id: docId, title: docId, text: "", failed: true };
}

// Each choice of a document takes a number; a read places its document only while its number is the last one, so
// a slower earlier read never replaces a later choice, and a close during a read stays closed.
let docSeq = 0;

// Reads the document and holds it, unless another choice came meanwhile. Returns whether it was placed.
export async function loadDoc(docId) {
  const mine = ++docSeq;
  const doc = await readDoc(docId);
  if (mine !== docSeq) return false;
  app.activeDoc = doc;
  return true;
}

export async function openDoc(docId) {
  app.activeDoc = { id: docId, title: docId, text: "...", loading: true };
  invalidate(...SHOWING_THE_DOCUMENT);
  if (await loadDoc(docId)) invalidate(...SHOWING_THE_DOCUMENT);
}

// No document: the guide is shown, and a read under way is dropped when it answers.
export function forgetDoc() {
  docSeq++;
  app.activeDoc = null;
}

export function closeDoc() {
  forgetDoc();
  invalidate(...SHOWING_THE_DOCUMENT);
}

// The field keeps its node while the person types: only the lists are drawn again.
export function setDocsQuery(query) {
  app.docsQuery = query;
  invalidate(...SHOWING_THE_LIST);
}

// The title of a listed document. The server titles a page of the guide by its first `# ` heading, else by its
// path, which is then said as words.
export function docTitle(d) {
  if (!d) return "";
  if (d.group === "guide" && d.title && !/\.md$/.test(d.title)) return String(d.title);
  if (d.group === "guide") {
    const segs = String(d.title || d.id || "").replace(/^guide\//, "").split("/").filter(Boolean);
    const last = segs[segs.length - 1] || String(d.id || "");
    const words = last.replace(/\.md$/i, "").replace(/[-_]+/g, " ").trim();
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : String(d.id || "");
  }
  return String(d.title || d.id || "");
}

// The documents the lists show for the text typed: those of the interface language (the English ones where it has
// none) and the pages of the guide; never the faces of the guide (AGENTS.md, INDEX.md), which are no page to read.
export function listedDocs(app) {
  const list = Array.isArray(app.docsList) ? app.docsList : [];
  const q = (app.docsQuery || "").trim().toLowerCase();
  const isFace = (d) => d.group === "guide" && /(^|\/)(AGENTS|INDEX|CLAUDE)\.md$/.test(d.id);
  const hasOwnLang = list.some((d) => d.group === "docs" && d.lang === app.lang);
  return list.filter((d) => {
    if (isFace(d)) return false;
    if (d.group === "docs" && (hasOwnLang ? d.lang !== app.lang : d.lang !== "en")) return false;
    return !q || (docTitle(d) + " " + d.id).toLowerCase().includes(q);
  });
}
