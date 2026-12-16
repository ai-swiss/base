#!/usr/bin/env node
// Prépare l'écriture des repères: un dossier par métier, qui ne contient que ses fiches et la consigne.
// Usage: node preparer-ecriture.mjs <dossier de travail hors du dépôt> <racine> [<racine> …]
// Qui écrit les repères ne reçoit que ce dossier: aucune demande, aucun autre métier.
import fs from "node:fs";
import path from "node:path";
import { banc, lireTerrain, texteFiche, echec } from "./commun.mjs";
const [sortie, ...racines] = process.argv.slice(2);
if (!sortie || !racines.length) echec("usage: preparer-ecriture.mjs <dossier de travail> <racine> [<racine> …]");
const consigne = fs.readFileSync(path.join(banc, "consignes/ecrivain-reperes.md"), "utf8");
const fiches = lireTerrain(racines);
const parMetier = new Map();
for (const f of fiches) { const k = `${f.racine}__${f.metier}`; if (!parMetier.has(k)) parMetier.set(k, []); parMetier.get(k).push(f); }
const lancement = ["dossier\tfiches\toctets"];
for (const [k, fs_] of parMetier) {
  const d = path.join(sortie, k);
  fs.mkdirSync(d, { recursive: true });
  const texte = [`# ${fs_[0].agent.title}: ${fs_.length} modes d'emploi`, "", fs_[0].agent.description || "", "", ...fs_.map(texteFiche)].join("\n");
  fs.writeFileSync(path.join(d, "fiches.md"), texte);
  fs.writeFileSync(path.join(d, "CONSIGNE.md"), consigne);
  lancement.push(`${d}\t${fs_.length}\t${Buffer.byteLength(texte)}`);
}
fs.writeFileSync(path.join(sortie, "lancement.tsv"), lancement.join("\n") + "\n");
console.log(`${parMetier.size} dossiers d'écriture, ${fiches.length} fiches -> ${sortie}`);
