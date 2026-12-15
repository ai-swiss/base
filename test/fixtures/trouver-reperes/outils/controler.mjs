#!/usr/bin/env node
// Contrôle sans modèle et sans seuil des repères: chaque fiche retrouve-t-elle ses propres questions en premier?
// Usage: node controler.mjs [--reperes <dossier>] [--voisines <dossier de fiches ajoutées>] [--sans-loo] [--json] [--detail]
// Rend, par question: «tenue» (sa fiche est première), ou «disputée» (une autre fiche passe devant: les deux sont nommées).
// Second regard, dit «sans elle»: la question est retirée de sa fiche avant la recherche. Il dit si les autres repères de la
// fiche portent la question, pas seulement la question elle-même. Contrôles de forme: renvoi «voir» vers une fiche qui existe,
// empreinte de la fiche égale à celle de l'écriture. Code de sortie 1 si une question est disputée, un renvoi cassé ou une empreinte périmée.
import path from "node:path";
import crypto from "node:crypto";
import { banc, texteFiche, indexer } from "./commun.mjs";
import { chargerFiches } from "./corpus.mjs";
const opt = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const fiches = chargerFiches({ dossierReperes: opt("--reperes", path.join(banc, "reperes")), voisines: opt("--voisines", null) });
const texte = (f, sans) => { const r = f.reperes; return [f.title, ...r.questions.filter((x) => x !== sans), ...Object.values(r.questions_langues ?? {}).filter((x) => x !== sans), r.utiliser_quand].join("\n"); };
const idx = indexer(fiches.map((f) => ({ ref: f.ref, texte: texte(f) })));
const refs = new Set(fiches.map((f) => f.ref));
const r = { fiches: fiches.length, questions: 0, tenues: 0, disputees: [], sans_elle: { premier: 0, dix: 0 }, renvois: 0, renvois_casses: [], perimees: [], fiches_en_echec: new Set() };
for (const f of fiches) {
  if (f.reperes.empreinte && f.reperes.empreinte !== crypto.createHash("sha256").update(texteFiche(f)).digest("hex").slice(0, 16)) { r.perimees.push(f.ref); r.fiches_en_echec.add(f.ref); }
  for (const e of f.reperes.eviter_si ?? []) { if (!e?.voir) continue; r.renvois++; if (!refs.has(`${f.racine}:${f.metier}/${e.voir}`)) { r.renvois_casses.push(`${f.ref} -> ${e.voir}`); r.fiches_en_echec.add(f.ref); } }
  const qs = [...f.reperes.questions, ...Object.values(f.reperes.questions_langues ?? {})];
  for (const q of qs) {
    r.questions++;
    const [un, deux] = idx.chercher(q, 2);
    if (un?.ref === f.ref && un.score !== deux?.score) r.tenues++;
    else { r.disputees.push({ ajoutee: !!f.ajoutee, fiche: f.ref, question: q, devant: un?.ref === f.ref ? deux.ref : un?.ref ?? null, egalite: un?.ref === f.ref }); r.fiches_en_echec.add(f.ref); }
    // Sans elle: l'index des autres fiches ne change pas; seule la fiche de la question est réindexée sans cette question.
    if (process.argv.includes("--sans-loo")) continue;
    const loo = indexer(fiches.map((x) => ({ ref: x.ref, texte: x === f ? texte(f, q) : texte(x) }))).chercher(q, 10).findIndex((h) => h.ref === f.ref);
    if (loo === 0) r.sans_elle.premier++;
    if (loo >= 0) r.sans_elle.dix++;
  }
}
const echecs = r.fiches_en_echec.size;
r.fiches_en_echec = [...r.fiches_en_echec];
if (process.argv.includes("--json")) console.log(JSON.stringify(r));
else {
  console.log(`${r.fiches} fiches, ${r.questions} questions. Tenues: ${r.tenues}. Disputées: ${r.disputees.length}. Fiches en échec: ${echecs}.`);
  if (!process.argv.includes("--sans-loo")) console.log(`Sans la question elle-même: sa fiche reste première ${r.sans_elle.premier} fois sur ${r.questions}, dans les dix ${r.sans_elle.dix} fois.`);
  console.log(`Renvois «voir»: ${r.renvois}, cassés: ${r.renvois_casses.length}. Empreintes périmées: ${r.perimees.length}.`);
  for (const d of r.disputees.slice(0, process.argv.includes("--detail") ? Infinity : 15)) console.log(`- dispute${d.egalite ? " (égalité)" : ""}: «${d.question}» est écrite pour ${d.fiche}, mais ${d.devant} passe devant.`);
  for (const x of r.renvois_casses) console.log(`- renvoi cassé: ${x}`);
  for (const x of r.perimees) console.log(`- repères périmés (la fiche a changé depuis leur écriture): ${x}`);
}
process.exit(echecs ? 1 : 0);
