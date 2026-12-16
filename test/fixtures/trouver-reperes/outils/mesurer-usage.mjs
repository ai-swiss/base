#!/usr/bin/env node
// Essai «l'usage nourrit la structure», sans modèle: les demandes d'une moitié du jeu sont ajoutées comme questions à leur
// fiche attendue (ce que ferait une proposition validée après un cas manqué), et l'on mesure l'AUTRE moitié, que ces
// questions n'ont jamais vue. Deux plis, sommés. Dit aussi combien de questions ajoutées échouent au contrôle (une autre fiche passe devant).
import crypto from "node:crypto";
import { chargerFiches, chargerCas, moteur } from "./corpus.mjs";
import { cellule } from "./commun.mjs";
const cas = chargerCas().filter((c) => c.attendu.issue === "route");
const pli = (c) => parseInt(crypto.createHash("sha256").update(c.id).digest("hex").slice(0, 2), 16) % 2;
const ok = (c) => new Set([c.attendu, ...(c.accepte_aussi || [])].flatMap((a) => a.destinations || []));
const r = { n: 0, avant1: 0, avant10: 0, apres1: 0, apres10: 0, ajoutees: 0, disputees: 0, memes_fiches: 0 };
for (const p of [0, 1]) {
  const appris = cas.filter((c) => pli(c) === p), tenus = cas.filter((c) => pli(c) !== p);
  const avant = moteur(chargerFiches(), "reperes");
  const fiches = chargerFiches();
  const nourries = new Set();
  for (const c of appris) { const f = fiches.find((x) => x.ref === c.attendu.destinations[0]); f.reperes = { ...f.reperes, questions: [...f.reperes.questions, c.demande] }; nourries.add(f.ref); r.ajoutees++; }
  const apres = moteur(fiches, "reperes");
  for (const c of appris) if (apres.chercher(c.demande, 1)[0]?.ref !== c.attendu.destinations[0]) r.disputees++;
  for (const c of tenus) {
    const o = ok(c), a = avant.chercher(c.demande, 10).findIndex((h) => o.has(h.ref)), b = apres.chercher(c.demande, 10).findIndex((h) => o.has(h.ref));
    r.n++; if (a === 0) r.avant1++; if (a >= 0) r.avant10++; if (b === 0) r.apres1++; if (b >= 0) r.apres10++;
    if ([...o].some((x) => nourries.has(x))) r.memes_fiches++;
  }
}
console.log(`Demandes tenues à part: ${r.n}. Questions ajoutées depuis l'autre moitié: ${r.ajoutees}; une autre fiche passe devant pour ${r.disputees} d'entre elles.`);
console.log(`En premier: ${cellule(r.avant1, r.n)} avant, ${cellule(r.apres1, r.n)} après. Dans les dix: ${r.avant10} avant, ${r.apres10} après.`);
console.log(`Demandes tenues à part dont la fiche attendue a reçu une question de l'autre moitié: ${r.memes_fiches}.`);
