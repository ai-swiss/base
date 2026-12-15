#!/usr/bin/env node
// Prépare une passe de lecteur: découpe les cas en lots SANS étiquettes, écrit la consigne et la table de lancement.
// Usage: node preparer-lots.mjs <cas.jsonl> <dossier de passe> --mode deux-etages|plat|par-racine|trois-etages
//          [--taille 20] [--racine] [--confirmation] [--ids fichier d'identifiants, un par ligne]
//   --racine: chaque demande porte contexte.racine (le champ `terrain` du cas).
// Le lecteur ne reçoit que n, demande, contexte. La correspondance n -> id reste dans <passe>/cle.json, hors des lots.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
const banc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [casFile, passe] = process.argv.slice(2);
const opt = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const mode = opt("--mode"), taille = Number(opt("--taille", 20));
const avecRacine = process.argv.includes("--racine"), confirmation = process.argv.includes("--confirmation");
const blocs = JSON.parse(fs.readFileSync(path.join(banc, "consignes/lecteur-blocs.json"), "utf8"));
if (!casFile || !passe || !blocs.carte[mode]) { console.error("usage: preparer-lots.mjs <cas.jsonl> <passe> --mode <mode> [--taille n] [--racine] [--confirmation] [--ids f]"); process.exit(2); }
let cas = fs.readFileSync(casFile, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const idsFile = opt("--ids");
if (idsFile) { const garde = new Set(fs.readFileSync(idsFile, "utf8").split("\n").map((l) => l.trim()).filter(Boolean)); cas = cas.filter((c) => garde.has(c.id)); }
if (!cas.length) { console.error("preparer-lots: aucun cas"); process.exit(1); }
if (fs.existsSync(path.join(passe, "cle.json"))) { console.error(`preparer-lots: ${passe} existe déjà; une passe ne se prépare qu'une fois`); process.exit(1); }
const h = (s) => crypto.createHash("sha256").update(s).digest("hex");
const melange = (xs) => [...xs].sort((a, b) => h(a.id).localeCompare(h(b.id))); // ordre fixe, sans lien avec l'auteur ni le type
const groupes = [melange(cas.filter((c) => !c.contexte)), melange(cas.filter((c) => c.contexte))];
fs.mkdirSync(passe, { recursive: true });
const cle = {}, lancement = ["lot\tdemandes\tdecisions\tn"];
let lot = 0, n = 0;
for (const g of groupes) for (let i = 0; i < g.length; i += taille) {
  lot++;
  const nom = `lot-${String(lot).padStart(2, "0")}`;
  const lignes = g.slice(i, i + taille).map((c) => {
    n++; cle[n] = c.id;
    const contexte = { ...(c.contexte ? { mode_d_emploi_actif: c.contexte.mode_d_emploi_actif, tours: c.contexte.tours ?? [] } : {}), ...(avecRacine && c.terrain ? { racine: c.terrain } : {}) };
    return JSON.stringify({ n, demande: c.demande, ...(Object.keys(contexte).length ? { contexte } : {}) });
  });
  fs.mkdirSync(path.join(passe, nom), { recursive: true });
  fs.writeFileSync(path.join(passe, nom, "demandes.jsonl"), lignes.join("\n") + "\n");
  lancement.push(`${nom}\t${path.join(passe, nom, "demandes.jsonl")}\t${path.join(passe, nom, "decisions.jsonl")}\t${lignes.length}`);
}
fs.writeFileSync(path.join(passe, "cle.json"), JSON.stringify(cle));
fs.writeFileSync(path.join(passe, "lancement.tsv"), lancement.join("\n") + "\n");
const consigne = fs.readFileSync(path.join(banc, "consignes/lecteur.md"), "utf8").replace("{{CARTE}}", blocs.carte[mode]).replace("{{CONFIRMATION}}", confirmation ? blocs.confirmation : "");
fs.writeFileSync(path.join(passe, "CONSIGNE.md"), consigne);
fs.writeFileSync(path.join(passe, "passe.json"), JSON.stringify({ mode, taille, avecRacine, confirmation, cas: path.resolve(casFile), n: cas.length, lots: lot }, null, 1) + "\n");
console.log(`${passe}: ${cas.length} cas, ${lot} lots, mode ${mode}${avecRacine ? ", racine dite" : ""}${confirmation ? ", confirmation" : ""}`);
