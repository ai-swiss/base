#!/usr/bin/env node
// Prépare une passe de lecteur sur le corpus des deux racines, sans étiquette.
// Usage: node preparer-lecteurs.mjs <dossier de passe> --bras dix|boucle [--taille 20] [--variante reperes]
//   dix    : chaque demande arrive avec les dix premières fiches de la recherche par mots sur les repères.
//   boucle : la même chose, et le lecteur peut faire UN pas de plus par demande avec `pas.mjs` (chercher avec d'autres mots, ou ouvrir une fiche).
//   --requetes <requetes.jsonl>: la recherche reçoit la requête écrite par un modèle au lieu de la demande.
//   --cartes origine: les candidats sont montrés avec leur en-tête d'origine, sans repères.
// Pour le bras «carte à deux étages», utiliser preparer-lots.mjs du banc de routage avec ids.txt (écrit ici).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { banc, echec } from "./commun.mjs";
import { chargerFiches, chargerCas, moteur } from "./corpus.mjs";
import { carteCandidat } from "./cartes.mjs";
const passe = process.argv[2];
const opt = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const bras = opt("--bras"), taille = Number(opt("--taille", 20)), variante = opt("--variante", "reperes");
if (!passe || !["dix", "boucle", "ids"].includes(bras)) echec("usage: preparer-lecteurs.mjs <passe> --bras dix|boucle|ids [--taille n] [--variante v]");
if (fs.existsSync(path.join(passe, "cle.json"))) echec(`${passe} existe déjà: une passe ne se prépare qu'une fois`);
const cas = chargerCas();
fs.mkdirSync(passe, { recursive: true });
if (bras === "ids") { fs.writeFileSync(path.join(passe, "ids.txt"), cas.map((c) => c.id).join("\n") + "\n"); console.log(`${cas.length} identifiants de cas -> ${path.join(passe, "ids.txt")}`); process.exit(0); }
const origine = opt("--cartes", "reperes") === "origine";
const req = opt("--requetes", null) ? new Map(fs.readFileSync(opt("--requetes"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).map((x) => [x.id, x.requete])) : null;
const fiches = chargerFiches();
const parRef = new Map(fiches.map((f) => [f.ref, f]));
const m = moteur(fiches, variante);
const h = (s) => crypto.createHash("sha256").update(s).digest("hex");
const ordre = [...cas].sort((a, b) => h(a.id).localeCompare(h(b.id)));
const cle = {}, lancement = ["lot\tn"], octets = [];
let n = 0, lot = 0;
for (let i = 0; i < ordre.length; i += taille) {
  lot++;
  const nom = `lot-${String(lot).padStart(2, "0")}`, d = path.join(passe, nom);
  fs.mkdirSync(d, { recursive: true });
  const blocs = [];
  for (const c of ordre.slice(i, i + taille)) {
    n++; cle[n] = c.id;
    const liste = m.chercher(req ? (req.get(c.id) ?? echec(`requête absente: ${c.id}`)) : c.demande, 10).map((x, j) => carteCandidat(parRef.get(x.ref), j + 1, origine)).join("\n");
    octets.push(Buffer.byteLength(liste));
    blocs.push(`## Demande ${n}\n\n> ${c.demande.replace(/\n/g, " ")}\n\nCandidats rendus par la recherche par mots:\n\n${liste || "(aucun résultat)"}\n`);
  }
  fs.writeFileSync(path.join(d, "demandes.md"), blocs.join("\n"));
  if (bras === "boucle") fs.writeFileSync(path.join(d, "pas.json"), JSON.stringify({ variante, premier: Number(Object.keys(cle).at(-1)) - blocs.length + 1, dernier: n }));
  lancement.push(`${d}\t${blocs.length}`);
}
const consigne = fs.readFileSync(path.join(banc, "consignes", bras === "dix" ? "lecteur-dix.md" : "lecteur-boucle.md"), "utf8").replaceAll("{{OUTILS}}", path.join(banc, "outils"));
fs.writeFileSync(path.join(passe, "CONSIGNE.md"), consigne);
fs.writeFileSync(path.join(passe, "cle.json"), JSON.stringify(cle));
fs.writeFileSync(path.join(passe, "lancement.tsv"), lancement.join("\n") + "\n");
const moy = Math.round(octets.reduce((a, b) => a + b, 0) / octets.length);
fs.writeFileSync(path.join(passe, "passe.json"), JSON.stringify({ bras, variante, cartes: origine ? "origine" : "reperes", requetes: req ? path.basename(path.dirname(opt("--requetes"))) : null, taille, n, lots: lot, octets_candidats_moyenne: moy, octets_candidats_max: Math.max(...octets) }, null, 1) + "\n");
console.log(`${passe}: ${n} cas, ${lot} lots, bras ${bras}; candidats: ${moy} octets en moyenne par demande`);
