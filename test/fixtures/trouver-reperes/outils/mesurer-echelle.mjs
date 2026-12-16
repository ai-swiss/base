#!/usr/bin/env node
// Les mêmes 95 demandes, cherchées dans les 1 260 fiches des six racines (fiches telles quelles, sans repères):
// la demande brute, puis la requête écrite par un modèle. Dit si le rappel tient quand le corpus triple.
// Usage: node mesurer-echelle.mjs <requetes.jsonl>
import { lireTerrain, texteFiche, indexer, lireJsonl, cellule, echec } from "./commun.mjs";
import { chargerCas } from "./corpus.mjs";
const req = new Map(lireJsonl(process.argv[2] ?? echec("usage: mesurer-echelle.mjs <requetes.jsonl>")).map((x) => [x.id, x.requete]));
const cas = chargerCas().filter((c) => c.attendu.issue === "route");
const ok = (c) => new Set([c.attendu, ...(c.accepte_aussi || [])].flatMap((a) => a.destinations || []));
console.log("| Corpus | Ce que la recherche reçoit | En premier | Dans les dix | Dans les trente |\n|---|---|---|---|---|");
for (const [nom, racines] of [["deux racines, 420 fiches", ["groupe", "banque"]], ["six racines, 1 260 fiches", ["groupe", "assurance", "banque", "sante", "immo", "energie"]]]) {
  const idx = indexer(lireTerrain(racines).map((f) => ({ ref: f.ref, texte: texteFiche(f) })));
  for (const [q, f] of [["la demande", (c) => c.demande], ["la requête du modèle", (c) => req.get(c.id)]]) {
    let p = 0, d = 0, t = 0;
    for (const c of cas) { const rg = idx.chercher(f(c), 30).findIndex((h) => ok(c).has(h.ref)); if (rg === 0) p++; if (rg >= 0 && rg < 10) d++; if (rg >= 0) t++; }
    console.log(`| ${nom} | ${q} | ${cellule(p, cas.length)} | ${cellule(d, cas.length)} | ${t} |`);
  }
}
