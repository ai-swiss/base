#!/usr/bin/env node
// Note une passe de lecteur avec la règle de verdict de BASE (verdictDe de tools/eval/route-eval-reader.mjs).
// Usage: node noter-lecteurs.mjs <dossier de passe> [--ids fichier] [--json]
// Une passe: cle.json (n -> id de cas) et lot-*/decisions.jsonl. Un identifiant absent du terrain est compté «hors carte» et faux.
import fs from "node:fs";
import path from "node:path";
import { bancRoutage, lireJsonl, lireTerrain, cellule, echec } from "./commun.mjs";
import { verdictDe } from "../../../../tools/eval/route-eval-reader.mjs";
const passe = process.argv[2];
const opt = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
if (!passe) echec("usage: noter-lecteurs.mjs <passe> [--ids fichier] [--json]");
const cle = JSON.parse(fs.readFileSync(path.join(passe, "cle.json"), "utf8"));
const garde = opt("--ids") ? new Set(fs.readFileSync(opt("--ids"), "utf8").split("\n").map((x) => x.trim()).filter(Boolean)) : null;
const cas = new Map(lireJsonl(path.join(bancRoutage, "cas/cas.jsonl")).map((c) => [c.id, c]));
const connus = new Set(lireTerrain(["groupe", "assurance", "banque", "sante", "immo", "energie"]).map((f) => f.ref));
const decisions = new Map();
for (const lot of fs.readdirSync(passe).filter((x) => x.startsWith("lot-")).sort()) {
  const f = path.join(passe, lot, "decisions.jsonl");
  if (!fs.existsSync(f)) { console.error(`sans décisions: ${lot}`); continue; }
  for (const d of lireJsonl(f)) decisions.set(cle[d.n], d.decision);
}
const V = ["juste", "faux", "destination_de_trop", "question_a_tort", "abstention_a_tort", "partiel", "sans_reponse"];
const vide = () => Object.fromEntries([["n", 0], ...V.map((v) => [v, 0])]);
const par = { route: vide(), question: vide(), hors_perimetre: vide() };
let horsCarte = 0, questionsQuiMenent = 0;
const details = [];
for (const id of Object.values(cle)) {
  if (garde && !garde.has(id)) continue;
  const c = cas.get(id) ?? echec(`cas inconnu: ${id}`);
  if (c.contexte) continue;
  const d = decisions.get(id);
  let rep = null, inconnu = false;
  if (d) {
    const ids = d.destinations ?? d.options ?? [];
    inconnu = ids.some((x) => x !== "continuer" && !connus.has(x));
    if (d.issue === "destination" || d.issue === "changer") rep = { issue: "route", destinations: d.destinations ?? [] };
    else if (d.issue === "question") rep = { issue: "question", entre: d.options ?? [] };
    else if (d.issue === "abstention") rep = { issue: "hors_perimetre" };
    else echec(`${id}: issue inconnue ${JSON.stringify(d)}`);
  }
  let { verdict } = verdictDe(c, rep);
  if (inconnu) { horsCarte++; verdict = "faux"; }
  const ok = new Set([c.attendu, ...(c.accepte_aussi || [])].flatMap((a) => a.destinations || []));
  if (verdict === "question_a_tort" && (rep.entre || []).some((x) => ok.has(x))) questionsQuiMenent++;
  par[c.attendu.issue].n++; par[c.attendu.issue][verdict]++;
  details.push({ id, attendu: c.attendu.issue, langue: c.langue, verdict, decision: d ?? null });
}
const rapport = { passe: path.basename(passe), par, hors_carte: horsCarte, questions_a_tort_qui_menent_juste: questionsQuiMenent, details };
if (process.argv.includes("--json")) { console.log(JSON.stringify(rapport)); process.exit(0); }
console.log("| Issue attendue | n | Justes | Faux | Une destination de trop | Questions à tort | Abstentions à tort | Sans réponse |\n|---|---|---|---|---|---|---|---|");
for (const [k, v] of Object.entries(par)) console.log(`| ${k} | ${v.n} | ${cellule(v.juste, v.n)} | ${cellule(v.faux, v.n)} | ${v.destination_de_trop} | ${v.question_a_tort} | ${v.abstention_a_tort} | ${v.sans_reponse} |`);
console.log(`\nIdentifiants hors carte: ${horsCarte}. Questions à tort dont une option est la bonne fiche: ${questionsQuiMenent}.`);
for (const d of details.filter((x) => x.verdict !== "juste")) console.log(`- ${d.id} [${d.langue}, attendu ${d.attendu}] ${d.verdict}: ${JSON.stringify(d.decision)}`);
