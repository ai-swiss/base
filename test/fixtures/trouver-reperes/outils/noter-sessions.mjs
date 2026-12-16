#!/usr/bin/env node
// Note une passe de sessions (preparer-sessions.mjs): rend à chaque destination `agent/process` sa racine du banc,
// écrit lot-*/decisions.jsonl au format des autres passes, puis donne le tableau (règle de verdict de BASE), la part
// des sessions d'une seule demande, les requêtes cherchées par demande et le texte que ces recherches ont rendu.
// Usage: node noter-sessions.mjs <dossier de passe> [--dossier <dossier BASE>] [--json]
// Avec --dossier, chaque requête rapportée est rejouée par `base discover` et chaque fichier rapporté lu est mesuré, pour
// compter le texte lu par demande (caractères / 4), hors fichier d'entrée. Un index lu une fois pour plusieurs demandes
// d'un lot est compté à chaque demande qui le rapporte: c'est un majorant.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { bancRoutage, lireJsonl, lireTerrain, cellule, echec } from "./commun.mjs";
import { verdictDe } from "../../../../tools/eval/route-eval-reader.mjs";
const passe = process.argv[2] ?? echec("usage: noter-sessions.mjs <passe> [--dossier <dossier BASE>] [--json]");
const opt = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const dossier = opt("--dossier");
const cle = JSON.parse(fs.readFileSync(path.join(passe, "cle.json"), "utf8"));
const cas = new Map(lireJsonl(path.join(bancRoutage, "cas/cas.jsonl")).map((c) => [c.id, c]));
const ref = new Map(lireTerrain(["groupe", "banque"]).map((f) => [`${f.metier}/${f.id}`, f.ref]));
const versRef = (d) => ref.get(String(d).replace(/^[^:]+:/, "")) ?? String(d);
const V = ["juste", "faux", "destination_de_trop", "question_a_tort", "abstention_a_tort", "partiel", "sans_reponse"];
const vide = () => Object.fromEntries([["n", 0], ...V.map((v) => [v, 0])]);
const par = { tout: { route: vide(), hors_perimetre: vide() }, seules: { route: vide(), hors_perimetre: vide() }, lots: { route: vide(), hors_perimetre: vide() } };
const details = [], vus = new Set();
let horsCarte = 0, menent = 0, nRequetes = 0, nDemandes = 0, plusDUne = 0, jetons = 0;
const cache = new Map();
let nFichiers = 0;
const taille = (f) => { if (!dossier) return 0; const p = path.isAbsolute(f) ? f : path.join(dossier, f); try { return fs.statSync(p).isFile() ? fs.statSync(p).size : 0; } catch { return 0; } };
const rendu = (q) => {
  if (!dossier) return 0;
  if (!cache.has(q)) cache.set(q, execFileSync("node", [path.join(dossier, ".ai/base.mjs"), "discover", q, "--root", dossier], { encoding: "utf8" }).length);
  return cache.get(q);
};
for (const lot of fs.readdirSync(passe).filter((x) => x.startsWith("lot-")).sort()) {
  const f = path.join(passe, lot, "reponse.jsonl");
  if (!fs.existsSync(f)) { console.error(`sans réponse: ${lot}`); continue; }
  const lignes = lireJsonl(f), sortie = [];
  for (const l of lignes) {
    const id = cle[l.n] ?? echec(`${lot}: n inconnu ${l.n}`), c = cas.get(id), d = l.decision ?? {};
    const decision = { ...d, ...(d.destinations ? { destinations: d.destinations.map(versRef) } : {}), ...(d.options ? { options: d.options.map(versRef) } : {}) };
    sortie.push({ n: l.n, decision });
    let rep;
    if (d.issue === "destination") rep = { issue: "route", destinations: decision.destinations ?? [] };
    else if (d.issue === "question") rep = { issue: "question", entre: decision.options ?? [] };
    else if (d.issue === "abstention") rep = { issue: "hors_perimetre" };
    else echec(`${id}: issue inconnue ${JSON.stringify(d)}`);
    let { verdict } = verdictDe(c, rep);
    const connus = new Set(ref.values());
    if ([...(rep.destinations ?? []), ...(rep.entre ?? [])].some((x) => !connus.has(x))) { horsCarte++; if (rep.issue === "route") verdict = "faux"; }
    const ok = new Set([c.attendu, ...(c.accepte_aussi || [])].flatMap((a) => a.destinations || []));
    if (verdict === "question_a_tort" && (rep.entre || []).some((x) => ok.has(x))) menent++;
    const requetes = Array.isArray(l.requetes) ? l.requetes : [];
    nDemandes++; nRequetes += requetes.length; if (requetes.length > 1) plusDUne++;
    const fichiers = (Array.isArray(l.lu) ? l.lu : []).filter((f) => !/BASE_BOOTSTRAP\.md$/.test(f));
    nFichiers += fichiers.length;
    const lu = requetes.reduce((s, q) => s + rendu(q), 0) + fichiers.reduce((s, f) => s + taille(f), 0); jetons += lu / 4;
    for (const g of ["tout", lignes.length === 1 ? "seules" : "lots"]) { par[g][c.attendu.issue].n++; par[g][c.attendu.issue][verdict]++; }
    vus.add(id);
    details.push({ id, lot, attendu: c.attendu.issue, langue: c.langue, verdict, requetes: requetes.length, decision });
  }
  fs.writeFileSync(path.join(passe, lot, "decisions.jsonl"), sortie.map((x) => JSON.stringify(x)).join("\n") + "\n");
}
const manquent = Object.values(cle).filter((id) => !vus.has(id));
const rapport = { passe: path.basename(passe), par, hors_carte: horsCarte, questions_a_tort_qui_menent_juste: menent, demandes: nDemandes, requetes: nRequetes, demandes_a_plus_d_une_requete: plusDUne, fichiers_lus: nFichiers, jetons_lus_par_demande: dossier && nDemandes ? Math.round(jetons / nDemandes) : null, sans_reponse: manquent, details };
if (process.argv.includes("--json")) { console.log(JSON.stringify(rapport)); process.exit(0); }
for (const [g, titre] of [["tout", "Toutes les demandes"], ["seules", "Sessions d'une seule demande"], ["lots", "Sessions de plusieurs demandes"]]) {
  console.log(`\n${titre}\n\n| Issue attendue | n | Justes | Faux | Une destination de trop | Questions à tort | Abstentions à tort |\n|---|---|---|---|---|---|---|`);
  for (const [k, v] of Object.entries(par[g])) console.log(`| ${k} | ${v.n} | ${cellule(v.juste, v.n)} | ${cellule(v.faux, v.n)} | ${v.destination_de_trop} | ${v.question_a_tort} | ${v.abstention_a_tort} |`);
}
console.log(`\nIdentifiants hors carte: ${horsCarte}. Questions à tort dont une option est la bonne fiche: ${menent}. Demandes sans réponse: ${manquent.length}.`);
console.log(`Requêtes cherchées: ${nRequetes} pour ${nDemandes} demandes (${(nRequetes / Math.max(1, nDemandes)).toFixed(2)} par demande, ${plusDUne} demandes à plus d'une requête).${rapport.jetons_lus_par_demande ? ` Fichiers du dossier lus, hors fichier d'entrée: ${nFichiers}. Texte lu (recherches et fichiers): environ ${rapport.jetons_lus_par_demande} jetons par demande (caractères / 4).` : ""}`);
for (const d of details.filter((x) => x.verdict !== "juste")) console.log(`- ${d.id} [${d.lot}, ${d.langue}, attendu ${d.attendu}] ${d.verdict}: ${JSON.stringify(d.decision)}`);
