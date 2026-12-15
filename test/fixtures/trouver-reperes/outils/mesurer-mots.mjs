#!/usr/bin/env node
// Mesure sans modèle: où la recherche par mots place la fiche attendue, par variante de texte indexé.
// Usage: node mesurer-mots.mjs [--variantes a,b,…] [--sans-reperes] [--json]
// La recherche par mots ne sait pas dire «aucune»: «premier» est ce qu'elle vaudrait si son premier résultat était pris pour une route.
import { chargerFiches, chargerCas, moteur, VARIANTES } from "./corpus.mjs";
import { cellule } from "./commun.mjs";
const opt = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const sansReperes = process.argv.includes("--sans-reperes");
const noms = (opt("--variantes") || (sansReperes ? "corps,entete-origine" : Object.keys(VARIANTES).join(","))).split(",");
const fiches = chargerFiches({ exigerReperes: !sansReperes });
const cas = chargerCas().filter((c) => c.attendu.issue === "route");
const acceptes = (c) => new Set([c.attendu, ...(c.accepte_aussi || [])].flatMap((a) => a.destinations || []));
const langues = ["fr", "de", "en", "it"];
const rapport = {};
for (const nom of noms) {
  const m = moteur(fiches, nom);
  const r = { n: cas.length, premier: 0, dix: 0, absents: 0, par_langue: Object.fromEntries(langues.map((x) => [x, { n: 0, premier: 0, dix: 0 }])), rangs: {} };
  for (const c of cas) {
    const ok = acceptes(c);
    const rang = m.chercher(c.demande, 10).findIndex((h) => ok.has(h.ref));
    const L = r.par_langue[c.langue];
    L.n++;
    if (rang === 0) { r.premier++; L.premier++; }
    if (rang >= 0) { r.dix++; L.dix++; } else r.absents++;
    r.rangs[c.id] = rang;
  }
  rapport[nom] = r;
}
if (process.argv.includes("--json")) { console.log(JSON.stringify(rapport)); process.exit(0); }
console.log(`Corpus: ${fiches.length} fiches (racines groupe et banque). Demandes à route attendue: ${cas.length}. Intervalles de Clopper-Pearson à 95 %.\n`);
console.log("| Texte indexé | En premier | Dans les dix | fr 1er / 10 | de | en | it |");
console.log("|---|---|---|---|---|---|---|");
for (const nom of noms) { const r = rapport[nom]; console.log(`| ${VARIANTES[nom].titre} | ${cellule(r.premier, r.n)} | ${cellule(r.dix, r.n)} | ${langues.map((x) => `${r.par_langue[x].premier} / ${r.par_langue[x].dix} sur ${r.par_langue[x].n}`).join(" | ")} |`); }
