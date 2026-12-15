#!/usr/bin/env node
// Le pas de plus du bras «boucle»: une seconde recherche avec d'autres mots, ou l'ouverture d'une fiche nommée.
// Usage: node pas.mjs <dossier du lot> <n de la demande> chercher "<mots>"
//        node pas.mjs <dossier du lot> <n de la demande> ouvrir <identifiant>
// Un seul pas par demande: le second est refusé (code 1). Chaque pas est écrit dans <lot>/pas.jsonl.
import fs from "node:fs";
import path from "node:path";
import { chargerFiches, moteur } from "./corpus.mjs";
import { carteCandidat } from "./cartes.mjs";
import { echec, lireJsonl } from "./commun.mjs";
const [lot, nTxt, geste, ...reste] = process.argv.slice(2);
const arg = reste.join(" ").trim();
if (!lot || !nTxt || !["chercher", "ouvrir"].includes(geste) || !arg) echec('usage: pas.mjs <lot> <n> chercher "<mots>" | ouvrir <identifiant>');
const conf = JSON.parse(fs.readFileSync(path.join(lot, "pas.json"), "utf8"));
const n = Number(nTxt);
if (!(n >= conf.premier && n <= conf.dernier)) echec(`pas: la demande ${nTxt} n'est pas dans ce lot (${conf.premier} à ${conf.dernier})`);
const journal = path.join(lot, "pas.jsonl");
if (fs.existsSync(journal) && lireJsonl(journal).some((p) => p.n === n)) echec(`pas: le pas de la demande ${n} est déjà pris. Décide avec ce que tu as.`);
const fiches = chargerFiches();
let sortie;
if (geste === "chercher") sortie = moteur(fiches, conf.variante).chercher(arg, 10).map((x, j) => carteCandidat(fiches.find((f) => f.ref === x.ref), j + 1)).join("\n") || "(aucun résultat)";
else { const f = fiches.find((x) => x.ref === arg) ?? echec(`pas: identifiant inconnu: ${arg}. Copie-le tel qu'il est écrit dans une liste.`); sortie = carteCandidat(f, 0); }
fs.appendFileSync(journal, JSON.stringify({ n, geste, arg, octets: Buffer.byteLength(sortie) }) + "\n");
console.log(sortie);
