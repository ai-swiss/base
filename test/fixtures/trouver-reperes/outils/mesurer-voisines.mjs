#!/usr/bin/env node
// Essai «fiches voisines ajoutées»: que devient le rang de la fiche attendue quand des fiches proches entrent dans le corpus?
// Usage: node mesurer-voisines.mjs <dossier de fiches ajoutées>
// Les étiquettes du banc ne connaissent pas les fiches ajoutées: une fiche ajoutée qui passe devant peut être une meilleure réponse. Le compte dit le déplacement, pas l'erreur.
import { chargerFiches, chargerCas, moteur } from "./corpus.mjs";
import { cellule, echec } from "./commun.mjs";
const dossier = process.argv[2] ?? echec("usage: mesurer-voisines.mjs <dossier>");
const cas = chargerCas().filter((c) => c.attendu.issue === "route");
const ok = (c) => new Set([c.attendu, ...(c.accepte_aussi || [])].flatMap((a) => a.destinations || []));
const avant = moteur(chargerFiches(), "reperes"), tout = chargerFiches({ voisines: dossier }), apres = moteur(tout, "reperes");
const ajoutees = new Set(tout.filter((f) => f.ajoutee).map((f) => f.ref));
const metiers = new Set([...ajoutees].map((r) => r.split("/")[0]));
const r = { avant: { premier: 0, dix: 0 }, apres: { premier: 0, dix: 0 }, touches: { n: 0, avant1: 0, apres1: 0, avant10: 0, apres10: 0 }, deplaces: [] };
for (const c of cas) {
  const a = avant.chercher(c.demande, 10), b = apres.chercher(c.demande, 10), o = ok(c);
  const ra = a.findIndex((h) => o.has(h.ref)), rb = b.findIndex((h) => o.has(h.ref));
  if (ra === 0) r.avant.premier++; if (ra >= 0) r.avant.dix++; if (rb === 0) r.apres.premier++; if (rb >= 0) r.apres.dix++;
  if ([...o].some((x) => metiers.has(x.split("/")[0]))) { r.touches.n++; if (ra === 0) r.touches.avant1++; if (rb === 0) r.touches.apres1++; if (ra >= 0) r.touches.avant10++; if (rb >= 0) r.touches.apres10++; }
  if (ra !== rb) r.deplaces.push(`${c.id}: rang ${ra + 1 || "hors des dix"} -> ${rb + 1 || "hors des dix"}; devant: ${b.slice(0, rb < 0 ? 10 : rb).filter((h) => ajoutees.has(h.ref)).map((h) => h.ref).join(", ")}`);
}
console.log(`Fiches ajoutées: ${ajoutees.size} dans ${metiers.size} métiers. Demandes: ${cas.length}, dont ${r.touches.n} attendues dans un métier touché.`);
console.log(`Toutes les demandes: en premier ${cellule(r.avant.premier, cas.length)} avant, ${cellule(r.apres.premier, cas.length)} après; dans les dix ${r.avant.dix} avant, ${r.apres.dix} après.`);
console.log(`Métiers touchés: en premier ${r.touches.avant1} avant, ${r.touches.apres1} après; dans les dix ${r.touches.avant10} avant, ${r.touches.apres10} après (sur ${r.touches.n}).`);
for (const d of r.deplaces) console.log(`- ${d}`);
