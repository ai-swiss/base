#!/usr/bin/env node
// Tableau des bras à lecteur, depuis les passes archivées et resultats/couts.tsv. Aucun modèle: rejoue la notation.
// Usage: node synthese.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { banc, bancRoutage, ici, cp, pct } from "./commun.mjs";
import { chargerCas } from "./corpus.mjs";
const ids = path.join(process.env.TMPDIR || "/tmp", `ids-${process.pid}.txt`);
fs.writeFileSync(ids, chargerCas().map((c) => c.id).join("\n") + "\n");
const noter = (p, extra = []) => JSON.parse(execFileSync("node", [path.join(ici, "noter-lecteurs.mjs"), p, "--json", ...extra], { encoding: "utf8" }));
const couts = fs.readFileSync(path.join(banc, "resultats/couts.tsv"), "utf8").trim().split("\n").slice(1).map((l) => l.split("\t"));
const cout = (role) => { const x = couts.filter((c) => c[0] === role); return { sessions: x.length, jetons: x.reduce((s, c) => s + Number(c[3]), 0), ms: x.reduce((s, c) => s + Number(c[5]), 0) }; };
const BRAS = [
  ["(c) carte à deux étages, lue par Fable 5.2 (référence, carte des six racines)", path.join(bancRoutage, "resultats/passes/S1"), null, ["--ids", ids]],
  ["(c) carte à deux étages, lue par Opus 5.5 (carte des six racines)", "c-opus-5-5", "lecteur-carte"],
  ["(d) dix premiers de la recherche sur repères (demande brute), lus par Opus 5.5", "d-opus-5-5", "lecteur-dix"],
  ["(e) la même chose, plus un pas au choix du lecteur", "e-opus-5-5", "lecteur-boucle"],
  ["(f) requête écrite par le modèle, recherche sur les fiches telles quelles, dix premiers lus; aucun repère", "f-opus-5-5", "lecteur-requete-corps"],
  ["(g) requête écrite par le modèle, recherche sur fiches et repères, dix premiers lus avec repères", "g-opus-5-5", "lecteur-requete-reperes"],
];
const c2 = (k, n) => { const [b, h] = cp(k, n); return `${k} (${pct(k / n)} % [${pct(b)} à ${pct(h)}])`; };
console.log("| Bras | Routes justes sur 95 | Fausses | Une destination de trop | Questions à tort | Abstentions à tort | Hors périmètre justes sur 15 | Jetons par demande, lot compris | Secondes par demande |\n|---|---|---|---|---|---|---|---|---|");
for (const [titre, p, role, extra] of BRAS) {
  const dir = path.isAbsolute(p) ? p : path.join(banc, "resultats/passes", p);
  if (!fs.existsSync(dir)) { console.log(`| ${titre} | passe absente | | | | | | | |`); continue; }
  const r = noter(dir, extra ?? []), R = r.par.route, H = r.par.hors_perimetre, k = role ? cout(role) : null;
  console.log(`| ${titre} | ${c2(R.juste, R.n)} | ${c2(R.faux, R.n)} | ${R.destination_de_trop} | ${R.question_a_tort} | ${R.abstention_a_tort} | ${H.juste} | ${k ? `${Math.round(k.jetons / 112)} (${k.sessions} sessions)` : "voir la mesure d'origine"} | ${k ? (k.ms / 112000).toFixed(1).replace(".", ",") : ""} |`);
}
const total = couts.reduce((s, c) => s + Number(c[3]), 0);
const roles = [...new Set(couts.map((c) => c[0]))].map((r) => `${r} ${cout(r).jetons} (${cout(r).sessions})`);
console.log(`\nCoût de toutes les sessions de mesure (claude-opus-5-5): ${total} jetons en ${couts.length} sessions. Par rôle: ${roles.join("; ")}.`);
fs.rmSync(ids, { force: true });
