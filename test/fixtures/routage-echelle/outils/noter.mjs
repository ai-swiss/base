#!/usr/bin/env node
// Note une passe de lecteur. Les décisions passent par le port `routing.reader` (commande rejoueur.mjs) et par
// `base route-eval`: une seule validation, celle de BASE. Ce script ajoute des découpes et des intervalles exacts.
// Usage: node noter.mjs <passe> --espace <dossier du terrain construit> --cas <cas.jsonl> [--perimetre] [--lecteur spec] [--json]
//   --perimetre: `contexte.racine` = racine du cas. La validation n'en fait une question («autre racine») que si cette
//                racine se déclare cloisonnée: construire le terrain avec `construire-terrain.mjs --cloisonnee`.
//   --lecteur  : note un autre lecteur que le rejoueur de la passe (par exemple `sans-modele`); <passe> peut alors valoir `-`.
// Sortie: tableau Markdown (ou JSON). Code 1 si route-eval refuse le fichier de cas.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ici = path.dirname(fileURLToPath(import.meta.url));
const cadre = process.env.BASE_DIR || path.resolve(ici, "../../../..");
const opt = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const passe = process.argv[2], espace = opt("--espace"), casFile = opt("--cas"), perimetre = process.argv.includes("--perimetre");
if (!passe || !espace || !casFile) { console.error("usage: noter.mjs <passe> --espace <terrain> --cas <cas.jsonl> [--perimetre] [--lecteur spec] [--json]"); process.exit(2); }
const lecteur = opt("--lecteur", JSON.stringify(["node", path.join(ici, "rejoueur.mjs"), path.resolve(passe)]));

// Intervalle exact de Clopper-Pearson à 95 % (bissection sur la loi binomiale; aucun seuil réglé).
function binCdf(k, n, p) {
  // Somme en logarithmes: (1 - p)^n déborde vers zéro dès que n est grand et p proche de 1.
  if (p <= 0) return 1; if (p >= 1) return k >= n ? 1 : 0;
  let s = 0, lc = 0; const lp = Math.log(p), lq = Math.log(1 - p);
  for (let i = 0; i <= k; i++) { if (i > 0) lc += Math.log((n - i + 1) / i); s += Math.exp(lc + i * lp + (n - i) * lq); }
  return Math.min(1, s);
}
function bis(f, cible) { let lo = 0, hi = 1; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (f(m) > cible) lo = m; else hi = m; } return (lo + hi) / 2; }
export function exact(k, n) {
  if (!n) return [0, 1];
  const bas = k === 0 ? 0 : bis((p) => (p <= 0 ? 1 : binCdf(k - 1, n, p)), 0.975);
  const haut = k === n ? 1 : bis((p) => (p >= 1 ? 0 : binCdf(k, n, p)), 0.025);
  return [bas, haut];
}
const pc = (x) => (100 * x).toFixed(1).replace(".", ",");
const cel = (k, n) => (n ? `${k}/${n} (${pc(k / n)} % [${pc(exact(k, n)[0])} à ${pc(exact(k, n)[1])}])` : "sans objet");

const cas = fs.readFileSync(casFile, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
let garde = cas;
const cleFile = path.join(passe, "cle.json");
if (passe !== "-" && fs.existsSync(cleFile)) { const ids = new Set(Object.values(JSON.parse(fs.readFileSync(cleFile, "utf8")))); garde = cas.filter((c) => ids.has(c.id)); }
const tmp = path.join(process.env.TMPDIR || "/tmp", `noter-${process.pid}.jsonl`);
fs.writeFileSync(tmp, garde.map((c) => JSON.stringify(c)).join("\n") + "\n");
const r = spawnSync("node", [path.join(cadre, "tools/base.mjs"), "route-eval", "--workspace", path.join(espace, "base.workspace.json"), "--reader", lecteur, "--cas", tmp, "--json", ...(perimetre ? ["--racine-du-cas"] : [])], { encoding: "utf8", maxBuffer: 1 << 28 });
fs.rmSync(tmp, { force: true });
let res; try { res = JSON.parse(r.stdout); } catch { console.error(`noter: route-eval n'a pas rendu de JSON (code ${r.status})\n${r.stderr}\n${r.stdout.slice(0, 500)}`); process.exit(1); }
if (res.refuse) { console.error(`noter: fichier de cas refusé\n${res.erreurs.join("\n")}`); process.exit(1); }

// Ce que le lecteur a ouvert, par cas (pour dire à quel étage une erreur est née).
const ouverts = new Map(), tailles = {};
if (passe !== "-" && fs.existsSync(cleFile)) {
  const cle = JSON.parse(fs.readFileSync(cleFile, "utf8"));
  for (const lot of fs.readdirSync(passe).filter((x) => x.startsWith("lot-"))) {
    const f = path.join(passe, lot, "decisions.jsonl");
    if (!fs.existsSync(f)) continue;
    for (const l of fs.readFileSync(f, "utf8").split("\n")) { if (!l.trim()) continue; try { const d = JSON.parse(l); ouverts.set(cle[d.n], Array.isArray(d.ouverts) ? d.ouverts : []); } catch { /* ligne illisible: comptée sans réponse par route-eval */ } }
  }
  const t = opt("--tailles"); if (t) Object.assign(tailles, JSON.parse(fs.readFileSync(t, "utf8")));
}
const profils = JSON.parse(fs.readFileSync(path.join(ici, "../terrain/profils.json"), "utf8"));
const parId = new Map(garde.map((c) => [c.id, c]));
const acceptees = (c) => [c.attendu, ...(c.accepte_aussi || [])].flatMap((a) => a.destinations || []);
const agentDe = (d) => d.split("/")[0];
const lignes = res.details.map((d) => {
  const c = parId.get(d.id), acc = acceptees(c), o = ouverts.get(d.id) || [];
  const fichiers = acc.map((x) => `agents/${agentDe(x).replace(":", "__")}.md`).concat(acc.map((x) => `racines/${x.split(":")[0]}.md`));
  const routeAttendue = ["route", "changer"].includes(c.attendu.issue);
  return {
    ...d, type: c.attendu.issue, langue: c.langue, style: c.style, tours: Boolean(c.contexte), accord: c.accord !== false,
    hors_racine: routeAttendue ? !acc.some((x) => x.startsWith(`${c.terrain}:`)) : null,
    profil: routeAttendue && acc.length ? profils[agentDe(acc[0])] ?? null : null,
    question_qui_mene_juste: d.verdict === "question_a_tort" && routeAttendue && d.destinations.some((x) => acc.includes(x)),
    bon_fichier_ouvert: routeAttendue && ouverts.has(d.id) ? o.some((x) => fichiers.includes(x)) : null,
    octets_etage2: o.reduce((s, x) => s + (tailles[x] || 0), 0), n_ouverts: o.length,
  };
});
const V = ["juste", "faux", "destination_de_trop", "question_a_tort", "abstention_a_tort", "partiel", "sans_reponse"];
const compte = (xs) => Object.fromEntries([["n", xs.length], ...V.map((v) => [v, xs.filter((x) => x.verdict === v).length])]);
const par = (cle) => { const m = new Map(); for (const l of lignes) { const k = typeof cle === "function" ? cle(l) : l[cle]; if (k == null) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(l); } return [...m.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]))); };
const routes = lignes.filter((l) => l.type === "route" || l.type === "changer");
const erreursRoute = routes.filter((l) => l.verdict !== "juste" && l.bon_fichier_ouvert !== null);
const synthese = {
  passe: path.basename(path.resolve(passe)), perimetre, n: lignes.length, lecteur: res.lecteur, carte_octets: res.carte_octets, pannes: res.pannes, hors_carte: res.hors_carte,
  par_type: Object.fromEntries(par("type").map(([k, xs]) => [k, compte(xs)])),
  toutes_routes_fausses: lignes.filter((l) => l.verdict === "faux").length,
  destinations_de_trop: lignes.filter((l) => l.verdict === "destination_de_trop").length,
  dont_la_bonne_en_tete: lignes.filter((l) => l.verdict === "destination_de_trop" && l.drapeau === "la bonne en tête").length,
  questions_a_tort_qui_menent_juste: lignes.filter((l) => l.question_qui_mene_juste).length,
  questions_autre_racine: lignes.filter((l) => l.motif === "autre_racine").length,
  etage: { erreurs_sur_route: erreursRoute.length, bon_fichier_jamais_ouvert: erreursRoute.filter((l) => !l.bon_fichier_ouvert).length, bon_fichier_ouvert: erreursRoute.filter((l) => l.bon_fichier_ouvert).length },
  ouverts_moyens: lignes.length ? lignes.reduce((s, l) => s + l.n_ouverts, 0) / lignes.length : 0,
  octets_etage2_moyens: lignes.length ? Math.round(lignes.reduce((s, l) => s + l.octets_etage2, 0) / lignes.length) : 0,
};
if (process.argv.includes("--json")) { console.log(JSON.stringify({ synthese, lignes }, null, 1)); process.exit(0); }
const tab = (titre, groupes) => [`| ${titre} | n | justes | routes fausses | une destination de trop | questions à tort | abstentions à tort | partiels | sans réponse |`, "|---|---|---|---|---|---|---|---|---|", ...groupes.map(([k, xs]) => { const c = compte(xs); return `| ${k} | ${c.n} | ${cel(c.juste, c.n)} | ${cel(c.faux, c.n)} | ${cel(c.destination_de_trop, c.n)} | ${c.question_a_tort} | ${c.abstention_a_tort} | ${c.partiel} | ${c.sans_reponse} |`; })].join("\n");
const out = [
  `# Passe ${synthese.passe}${perimetre ? " (périmètre par racine appliqué)" : ""}`, "",
  `Lecteur: ${res.lecteur}. Cas: ${lignes.length}. Carte: ${res.carte_octets} octets. Pannes: ${res.pannes}. Identifiants hors carte: ${res.hors_carte}.`,
  `Intervalles: Clopper-Pearson exacts à 95 %. Une destination de trop: ${synthese.destinations_de_trop}, dont la bonne en tête: ${synthese.dont_la_bonne_en_tete}. Questions à tort dont une option est la bonne destination: ${synthese.questions_a_tort_qui_menent_juste}. Questions forcées par le périmètre (\`autre_racine\`): ${synthese.questions_autre_racine}.`,
  `Erreurs sur route attendue: ${synthese.etage.erreurs_sur_route}, dont bon fichier jamais ouvert (étage du haut): ${synthese.etage.bon_fichier_jamais_ouvert}, bon fichier ouvert (dernier étage): ${synthese.etage.bon_fichier_ouvert}.`,
  `Fichiers ouverts au-delà du premier étage: ${synthese.ouverts_moyens.toFixed(2)} par demande${synthese.octets_etage2_moyens ? `, ${synthese.octets_etage2_moyens} octets` : ""}.`, "",
  tab("issue attendue", par("type")), "",
  tab("un tour ou plusieurs", par((l) => (l.tours ? "plusieurs tours" : "premier message"))), "",
  tab("langue (route attendue)", par((l) => (l.type === "route" || l.type === "changer" ? l.langue : null))), "",
  tab("style (route attendue)", par((l) => (l.type === "route" || l.type === "changer" ? l.style : null))), "",
  tab("profil de la fiche attendue", par("profil")), "",
  tab("destination hors de la racine de la personne", par((l) => (l.hors_racine == null ? null : l.hors_racine ? "hors racine" : "dans la racine"))), "",
  tab("accord des deux étiquetages", par((l) => (l.accord ? "accord" : "arbitré"))), "",
  "## Cas non justes", "",
  ...lignes.filter((l) => l.verdict !== "juste").map((l) => `- ${l.id} [${l.type}, ${l.langue}, ${l.style}] ${l.verdict}${l.drapeau ? ` (${l.drapeau})` : ""}: ${l.issue ?? l.motif} ${l.destinations.join(", ")}${l.motif && l.issue ? ` (${l.motif})` : ""}`),
];
console.log(out.join("\n"));
