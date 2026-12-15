#!/usr/bin/env node
// Essai d'amorçage: un dossier de fichiers Markdown sans en-tête, des repères proposés par un modèle (amorcage/propositions.json),
// un contrôle sans modèle avant d'accepter, et la mesure sur des questions de fait écrites à part (amorcage/cas.jsonl).
// Usage: node amorcage.mjs [--detail]
import fs from "node:fs";
import path from "node:path";
import { banc, indexer, lireJsonl, cellule } from "./commun.mjs";
const racine = path.join(banc, "amorcage"), dossier = path.join(racine, "dossier");
const lister = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? lister(path.join(d, e.name)) : e.name.endsWith(".md") ? [path.join(d, e.name)] : []));
const norm = (s) => String(s ?? "").replace(/^#+\s*/, "").trim().toLowerCase();
// Sections: un passage par titre ##; ce qui précède le premier ## est le chapeau du fichier.
const sections = [];
for (const f of lister(dossier).sort()) {
  const chemin = path.relative(dossier, f), lignes = fs.readFileSync(f, "utf8").split("\n");
  if (lignes[0].trim() === "---") { console.error(`${chemin}: le fichier a un en-tête, l'essai porte sur des fichiers sans en-tête`); process.exit(1); }
  const titre = (lignes.find((l) => l.startsWith("# ")) ?? chemin).replace(/^#\s*/, "");
  let cur = { chemin, titre, section: "", texte: [] };
  for (const l of lignes) { if (l.startsWith("## ")) { sections.push(cur); cur = { chemin, titre, section: l.replace(/^##\s*/, "").trim(), texte: [] }; } else cur.texte.push(l); }
  sections.push(cur);
}
const cle = (chemin, section) => `${chemin}#${norm(section)}`;
const parCle = new Map(sections.map((s) => [cle(s.chemin, s.section), s]));
const fichiers = new Set(sections.map((s) => s.chemin));
// 1. Les propositions, contrôlées sans modèle.
const prop = JSON.parse(fs.readFileSync(path.join(racine, "propositions.json"), "utf8"));
const refus = [], questions = [];
const quand = new Map();
for (const p of prop.fichiers) {
  if (!fichiers.has(p.chemin)) { refus.push(`fichier inconnu: ${p.chemin}`); continue; }
  quand.set(p.chemin, p.utiliser_quand ?? "");
  for (const q of p.questions ?? []) { if (!parCle.has(cle(p.chemin, q.section))) refus.push(`${p.chemin}: section inconnue «${q.section}»`); else questions.push({ ...q, chemin: p.chemin, k: cle(p.chemin, q.section) }); }
  for (const e of p.eviter_si ?? []) if (e.voir && !fichiers.has(e.voir)) refus.push(`${p.chemin}: renvoi vers un fichier inconnu «${e.voir}»`);
}
const sansProp = [...fichiers].filter((f) => !quand.has(f));
const qPar = new Map(); for (const q of questions) { if (!qPar.has(q.k)) qPar.set(q.k, []); qPar.get(q.k).push(q.q); }
const docs = {
  corps: (s) => [s.titre, s.section, ...s.texte].join("\n"),
  reperes: (s) => [s.titre, s.section, ...(qPar.get(cle(s.chemin, s.section)) ?? []), s.section === "" ? quand.get(s.chemin) ?? "" : ""].join("\n"),
  ensemble: (s) => [s.titre, s.section, ...s.texte, ...(qPar.get(cle(s.chemin, s.section)) ?? []), s.section === "" ? quand.get(s.chemin) ?? "" : ""].join("\n"),
};
const idx = Object.fromEntries(Object.entries(docs).map(([n, d]) => [n, indexer(sections.map((s) => ({ ref: cle(s.chemin, s.section), texte: d(s) })))]));
let tenues = 0; const disputes = [];
for (const q of questions) { const [un, deux] = idx.reperes.chercher(q.q, 2); if (un?.ref === q.k && un.score !== deux?.score) tenues++; else disputes.push(`«${q.q}» est proposée pour ${q.k}, mais ${un?.ref === q.k ? deux.ref : un?.ref} passe devant`); }
const avecFaits = sections.filter((s) => s.section !== "").length;
console.log(`Dossier: ${fichiers.size} fichiers, ${sections.length} passages dont ${avecFaits} sections titrées.`);
console.log(`Propositions: ${prop.fichiers.length} fichiers, ${questions.length + refus.filter((r) => r.includes("section inconnue")).length} questions, ${(prop.remarques ?? []).length} remarques pour la personne.`);
console.log(`Refusées par la forme (fichier, section ou renvoi inconnu): ${refus.length}. Fichiers sans proposition: ${sansProp.length}. Sections titrées sans question: ${sections.filter((s) => s.section !== "" && !qPar.has(cle(s.chemin, s.section))).length}.`);
console.log(`Contrôle «retrouve ses propres questions»: ${tenues} tenues sur ${questions.length}, ${disputes.length} disputées.`);
if (process.argv.includes("--detail")) { for (const r of refus) console.log(`- refus: ${r}`); for (const d of disputes) console.log(`- dispute: ${d}`); for (const r of prop.remarques ?? []) console.log(`- remarque: ${r}`); }
// 2. La mesure sur les questions tenues à part.
const cas = lireJsonl(path.join(racine, "cas.jsonl"));
const invalides = cas.filter((c) => !parCle.has(cle(c.attendu.chemin, c.attendu.section)));
if (invalides.length) { console.error(`cas dont l'endroit attendu n'existe pas: ${invalides.map((c) => c.id).join(", ")}`); process.exit(1); }
console.log(`\nQuestions de fait tenues à part: ${cas.length}. Intervalles de Clopper-Pearson à 95 %.\n\n| Texte indexé, par section | Bonne section en premier | Dans les dix | Bon fichier en premier |\n|---|---|---|---|`);
for (const [n, t] of [["corps", "le texte des sections (aujourd'hui)"], ["reperes", "titres et questions proposées, sans le texte"], ["ensemble", "texte et questions proposées"]]) {
  let p = 0, d = 0, fch = 0;
  for (const c of cas) { const h = idx[n].chercher(c.question, 10), k = cle(c.attendu.chemin, c.attendu.section), rg = h.findIndex((x) => x.ref === k); if (rg === 0) p++; if (rg >= 0) d++; if (h[0]?.ref.split("#")[0] === c.attendu.chemin) fch++; }
  console.log(`| ${t} | ${cellule(p, cas.length)} | ${cellule(d, cas.length)} | ${cellule(fch, cas.length)} |`);
}
