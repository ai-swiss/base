#!/usr/bin/env node
// Lecteur en commande (port `routing.reader`): sert à BASE les décisions qu'un lecteur à modèle a écrites pour une
// passe, SANS les corriger: c'est `validerDecision` qui juge. Usage: node rejoueur.mjs <dossier de passe>
// Entrée standard: la lecture BASE. Sortie: la décision brute. Aucune décision pour cette demande: code 4 (panne).
import fs from "node:fs";
import path from "node:path";
const passe = process.argv[2];
const lecture = JSON.parse(fs.readFileSync(0, "utf8"));
const cle = (d, a) => `${d}\u0000${a ?? ""}`;
const voulu = cle(lecture.demande, lecture.contexte?.mode_d_emploi_actif);
for (const lot of fs.readdirSync(passe).filter((x) => x.startsWith("lot-")).sort()) {
  const dem = path.join(passe, lot, "demandes.jsonl"), dec = path.join(passe, lot, "decisions.jsonl");
  const ligne = fs.readFileSync(dem, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)).find((x) => cle(x.demande, x.contexte?.mode_d_emploi_actif) === voulu);
  if (!ligne) continue;
  if (!fs.existsSync(dec)) { process.stderr.write(`rejoueur: ${lot} n'a pas rendu de décisions\n`); process.exit(4); }
  for (const l of fs.readFileSync(dec, "utf8").split("\n")) {
    if (!l.trim()) continue;
    let r; try { r = JSON.parse(l); } catch { continue; }
    if (r.n === ligne.n) { process.stdout.write(typeof r.decision === "string" ? r.decision : JSON.stringify(r.decision ?? null)); process.exit(0); }
  }
  process.stderr.write(`rejoueur: aucune décision pour la demande n°${ligne.n} (${lot})\n`); process.exit(4);
}
process.stderr.write("rejoueur: demande absente de cette passe\n"); process.exit(4);
