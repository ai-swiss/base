#!/usr/bin/env node
// Prépare une passe de sessions qui n'ont que le dossier et son texte d'entrée généré: chaque session lit
// BASE_BOOTSTRAP.md et suit ce qu'il dit, avec les commandes de BASE. Les 95 demandes à route attendue et les 15 hors
// périmètre du banc; un échantillon tiré par empreinte en sessions d'une seule demande, le reste en lots.
// Usage: node preparer-sessions.mjs <dossier de passe> --dossier <dossier BASE des deux racines> [--seules 15] [--par-lot 12]
// Le dossier BASE se construit hors du dépôt: routage-echelle/outils/construire-terrain.mjs, les racines `groupe` et
// `banque` copiées dans un même dossier, puis `base init` et `base build all --write`.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { banc, bancRoutage, lireJsonl, echec } from "./commun.mjs";
const passe = process.argv[2];
const opt = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const dossier = opt("--dossier") ?? echec("usage: preparer-sessions.mjs <passe> --dossier <dossier BASE> [--seules n] [--par-lot n]");
const nSeules = Number(opt("--seules", "15")), parLot = Number(opt("--par-lot", "12"));
const ids = new Set(lireJsonl(path.join(banc, "resultats/requetes-opus-5-5/requetes.jsonl")).map((x) => x.id));
const h = (id) => createHash("sha1").update(id).digest("hex");
const cas = lireJsonl(path.join(bancRoutage, "cas/cas.jsonl")).filter((c) => ids.has(c.id) && !c.contexte && c.attendu.issue !== "question").sort((a, b) => h(a.id).localeCompare(h(b.id)));
const hors = cas.filter((c) => c.attendu.issue === "hors_perimetre"), routes = cas.filter((c) => c.attendu.issue === "route");
const nHors = Math.round(nSeules * hors.length / cas.length);
const seules = [...routes.slice(0, nSeules - nHors), ...hors.slice(0, nHors)];
const reste = cas.filter((c) => !seules.includes(c));
const lots = seules.map((c) => [c]);
for (let i = 0; i < reste.length; i += parLot) lots.push(reste.slice(i, i + parLot));
const consigne = fs.readFileSync(path.join(banc, "consignes/session-dossier.md"), "utf8");
const cle = {}, lancement = ["lot\tdemandes\tconsigne"];
let n = 0;
lots.forEach((lot, k) => {
  const nom = `lot-${String(k + 1).padStart(2, "0")}`, dir = path.join(passe, nom);
  fs.mkdirSync(dir, { recursive: true });
  const demandes = lot.map((c) => { n++; cle[n] = c.id; return `### ${n}\n\n> ${c.demande.replace(/\n/g, "\n> ")}\n`; }).join("\n");
  const plusieurs = lot.length > 1 ? "Chaque demande vient d'une personne différente et ouvre une nouvelle conversation: traite-les une à une, sans rien\nreporter de l'une à l'autre." : "";
  fs.writeFileSync(path.join(dir, "CONSIGNE.md"), consigne.replaceAll("{{DOSSIER}}", path.resolve(dossier)).replaceAll("{{LOT}}", path.resolve(dir)).replace("{{PLUSIEURS}}\n\n", plusieurs ? `${plusieurs}\n\n` : "").replace("{{DEMANDES}}", demandes));
  lancement.push(`${nom}\t${lot.length}\t${path.resolve(dir, "CONSIGNE.md")}`);
});
fs.writeFileSync(path.join(passe, "cle.json"), JSON.stringify(cle, null, 1));
fs.writeFileSync(path.join(passe, "lancement.tsv"), lancement.join("\n") + "\n");
console.log(`${lots.length} sessions: ${seules.length} d'une demande (${nHors} hors périmètre), ${lots.length - seules.length} lots pour ${reste.length} demandes.`);
