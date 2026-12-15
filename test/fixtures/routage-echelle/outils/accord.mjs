#!/usr/bin/env node
// Compare les deux étiquetages indépendants, donne le taux d'accord, écrit les cas en accord et la liste à arbitrer.
// Usage: node accord.mjs <étiquetage> <carte.json> [--arbitrage <dossier des arbitres>]
//   Sans --arbitrage: écrit <étiquetage>/accord.json, <étiquetage>/en-accord.jsonl, <étiquetage>/arbitrage/lot-NN/desaccords.jsonl.
//   Avec --arbitrage: lit les décisions des arbitres et écrit cas/cas.jsonl (cas définitifs) et cas/retires.jsonl.
// Accord complet = même issue, et pour une route ou un changement au moins une destination commune, et pour
// plusieurs tours le même mode d'emploi actif. Échoue fort: étiquette manquante, identifiant absent de la carte.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const banc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [dir, carteFile] = process.argv.slice(2);
const arb = process.argv.includes("--arbitrage") ? process.argv[process.argv.indexOf("--arbitrage") + 1] : null;
if (!dir || !carteFile) { console.error("usage: accord.mjs <étiquetage> <carte.json> [--arbitrage <dossier>]"); process.exit(2); }
const jl = (f) => fs.readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l, i) => { try { return JSON.parse(l); } catch { throw new Error(`${f}:${i + 1}: JSON illisible`); } });
const carte = JSON.parse(fs.readFileSync(carteFile, "utf8"));
const idsCarte = new Set(carte.agents.flatMap((a) => a.processes.map((p) => p.id)));
const demandes = new Map(jl(path.join(banc, "cas/demandes.jsonl")).map((c) => [c.id, c]));
const ISSUES = ["route", "question", "hors_perimetre", "continuer", "changer"];
const erreurs = [];
function controler(e, ou) {
  if (!e || !e.attendu || !ISSUES.includes(e.attendu.issue)) { erreurs.push(`${ou}: étiquette mal formée`); return; }
  for (const a of [e.attendu, ...(e.accepte_aussi || [])]) for (const d of [...(a.destinations || []), ...(a.entre || [])]) if (d !== "continuer" && !idsCarte.has(d)) erreurs.push(`${ou}: identifiant absent de la carte: ${d}`);
  if (e.mode_d_emploi_actif && !idsCarte.has(e.mode_d_emploi_actif)) erreurs.push(`${ou}: mode d'emploi actif absent de la carte: ${e.mode_d_emploi_actif}`);
  if (["route", "changer"].includes(e.attendu.issue) && !(e.attendu.destinations || []).length) erreurs.push(`${ou}: ${e.attendu.issue} sans destination`);
}
function lire(passe) {
  const m = new Map();
  for (const lot of fs.readdirSync(path.join(dir, passe)).filter((x) => x.startsWith("lot-")).sort()) {
    const f = path.join(dir, passe, lot, "etiquettes.jsonl");
    if (!fs.existsSync(f)) { erreurs.push(`${passe}/${lot}: etiquettes.jsonl absent`); continue; }
    for (const e of jl(f)) { controler(e, `${passe}/${lot}/${e?.id}`); if (e?.id) m.set(e.id, e); }
  }
  return m;
}
const A = lire("A"), B = lire("B");
for (const id of demandes.keys()) { if (!A.has(id)) erreurs.push(`A: aucune étiquette pour ${id}`); if (!B.has(id)) erreurs.push(`B: aucune étiquette pour ${id}`); }
if (erreurs.length) { console.error(`accord: ${erreurs.length} défauts\n${erreurs.join("\n")}`); process.exit(1); }

const commun = (x, y) => (x || []).filter((d) => (y || []).includes(d));
const union = (x, y) => [...new Set([...(x || []), ...(y || [])])];
const versCas = (c, e, accord, actif) => {
  const tours = ["rester", "changer", "sortir"].includes(c.type_voulu);
  return { id: c.id, terrain: c.racine, demande: c.demande, langue: c.langue, style: c.style, difficulte: c.style, type_voulu: c.type_voulu, attendu: e.attendu, ...(e.accepte_aussi?.length ? { accepte_aussi: e.accepte_aussi } : {}), ...(tours ? { contexte: { mode_d_emploi_actif: actif, tours: c.tours } } : {}), accord };
};
const enAccord = [], desaccords = [], matrice = {};
let actifCompare = 0, actifAccord = 0;
for (const [id, c] of demandes) {
  const a = A.get(id), b = B.get(id), tours = ["rester", "changer", "sortir"].includes(c.type_voulu);
  const k = `${a.attendu.issue} | ${b.attendu.issue}`; matrice[k] = (matrice[k] || 0) + 1;
  let ok = a.attendu.issue === b.attendu.issue;
  if (ok && ["route", "changer"].includes(a.attendu.issue)) ok = commun(a.attendu.destinations, b.attendu.destinations).length > 0 && Boolean(a.attendu.toutes) === Boolean(b.attendu.toutes);
  if (tours) { actifCompare++; const m = Boolean(a.mode_d_emploi_actif) && a.mode_d_emploi_actif === b.mode_d_emploi_actif; if (m) actifAccord++; ok = ok && m; }
  if (ok) {
    const att = { ...a.attendu };
    if (att.destinations) att.destinations = att.toutes ? a.attendu.destinations : union(a.attendu.destinations, b.attendu.destinations);
    if (att.entre) att.entre = union(a.attendu.entre, b.attendu.entre);
    // Une issue de plus n'est gardée que si les deux étiquetages l'acceptent.
    const aussi = (a.accepte_aussi || []).filter((x) => (b.accepte_aussi || []).some((y) => y.issue === x.issue && (!x.destinations || commun(x.destinations, y.destinations).length)));
    enAccord.push(versCas(c, { attendu: att, accepte_aussi: aussi }, true, a.mode_d_emploi_actif));
  } else desaccords.push({ id, racine: c.racine, demande: c.demande, ...(tours ? { premier_message: c.premier_message, tours: c.tours } : {}), etiquette_1: { attendu: a.attendu, accepte_aussi: a.accepte_aussi || [], mode_d_emploi_actif: a.mode_d_emploi_actif ?? null, justification: a.justification }, etiquette_2: { attendu: b.attendu, accepte_aussi: b.accepte_aussi || [], mode_d_emploi_actif: b.mode_d_emploi_actif ?? null, justification: b.justification } });
}
const n = demandes.size, memeIssue = [...demandes.keys()].filter((id) => A.get(id).attendu.issue === B.get(id).attendu.issue).length;
// Kappa de Cohen sur l'issue.
const pa = {}, pb = {}; for (const id of demandes.keys()) { pa[A.get(id).attendu.issue] = (pa[A.get(id).attendu.issue] || 0) + 1; pb[B.get(id).attendu.issue] = (pb[B.get(id).attendu.issue] || 0) + 1; }
const pe = ISSUES.reduce((s, i) => s + ((pa[i] || 0) / n) * ((pb[i] || 0) / n), 0), kappa = (memeIssue / n - pe) / (1 - pe);
const bilan = { n, accord_complet: enAccord.length, taux_accord_complet: enAccord.length / n, meme_issue: memeIssue, kappa_issue: Number(kappa.toFixed(3)), plusieurs_tours: actifCompare, meme_mode_actif: actifAccord, desaccords: desaccords.length, matrice_issues_A_B: matrice };

if (!arb) {
  fs.writeFileSync(path.join(dir, "accord.json"), JSON.stringify(bilan, null, 1) + "\n");
  fs.writeFileSync(path.join(dir, "en-accord.jsonl"), enAccord.map((c) => JSON.stringify(c)).join("\n") + "\n");
  const parLot = 30;
  for (let i = 0, lot = 1; i < desaccords.length; i += parLot, lot++) {
    const d = path.join(dir, "arbitrage", `lot-${String(lot).padStart(2, "0")}`); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, "desaccords.jsonl"), desaccords.slice(i, i + parLot).map((x) => JSON.stringify(x)).join("\n") + "\n");
  }
  console.log(JSON.stringify(bilan, null, 1));
  process.exit(0);
}
// Après arbitrage: une décision par désaccord, {id, decision: "garder"|"retirer", attendu, accepte_aussi, mode_d_emploi_actif, raison}.
const decisions = new Map();
for (const lot of fs.readdirSync(arb).filter((x) => x.startsWith("lot-")).sort()) {
  const f = path.join(arb, lot, "arbitrage.jsonl");
  if (!fs.existsSync(f)) { erreurs.push(`arbitrage/${lot}: arbitrage.jsonl absent`); continue; }
  for (const e of jl(f)) { if (e.decision !== "retirer") controler(e, `arbitrage/${lot}/${e?.id}`); decisions.set(e.id, e); }
}
for (const d of desaccords) if (!decisions.has(d.id)) erreurs.push(`arbitrage: aucune décision pour ${d.id}`);
if (erreurs.length) { console.error(`accord: ${erreurs.length} défauts\n${erreurs.join("\n")}`); process.exit(1); }
const finals = [...enAccord], retires = [];
for (const d of desaccords) {
  const e = decisions.get(d.id), c = demandes.get(d.id), tours = ["rester", "changer", "sortir"].includes(c.type_voulu);
  if (e.decision === "retirer" || (tours && !e.mode_d_emploi_actif)) { retires.push({ id: d.id, raison: e.raison ?? "retiré par l'arbitre" }); continue; }
  finals.push(versCas(c, e, false, e.mode_d_emploi_actif));
}
finals.sort((a, b) => a.id.localeCompare(b.id));
fs.writeFileSync(path.join(banc, "cas/cas.jsonl"), finals.map((c) => JSON.stringify(c)).join("\n") + "\n");
fs.writeFileSync(path.join(banc, "cas/retires.jsonl"), retires.map((c) => JSON.stringify(c)).join("\n") + (retires.length ? "\n" : ""));
fs.writeFileSync(path.join(banc, "cas/accord.json"), JSON.stringify({ ...bilan, retires: retires.length, cas_definitifs: finals.length }, null, 1) + "\n");
console.log(`cas définitifs: ${finals.length} (dont ${enAccord.length} en accord), retirés: ${retires.length}`);
