#!/usr/bin/env node
// Met en fichiers la carte reçue par le port (base.carte.v1), pour un lecteur qui la lit par étages.
// Usage: node etages.mjs <carte.json> <dossier de sortie> --mode deux-etages|plat|par-racine|trois-etages
//   deux-etages : etage1.md (tous les agents), agents/<racine>__<agent>.md (ses modes d'emploi)
//   plat        : carte.md (tous les modes d'emploi, un seul étage)
//   par-racine  : etage1.md (les racines, avec la liste de leurs agents), racines/<racine>.md (tous ses modes d'emploi)
//   trois-etages: etage0.md (les racines), racines/<racine>.md (ses agents), agents/<racine>__<agent>.md
// N'invente rien: titres, «Quand l'utiliser» et «Éviter si» viennent de la carte. Seule exception, dite: en
// trois étages, la ligne de description d'une racine vient de racines.json (le contrat n'a pas ce champ).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const [carteFile, out] = process.argv.slice(2);
const mode = process.argv[process.argv.indexOf("--mode") + 1];
const MODES = ["deux-etages", "plat", "par-racine", "trois-etages"];
if (!carteFile || !out || !MODES.includes(mode)) { console.error(`usage: etages.mjs <carte.json> <sortie> --mode ${MODES.join("|")}`); process.exit(2); }
const carte = JSON.parse(fs.readFileSync(carteFile, "utf8"));
if (carte.schema_version !== "base.carte.v1" || !Array.isArray(carte.agents)) { console.error("etages: ce fichier n'est pas une carte base.carte.v1"); process.exit(1); }
fs.rmSync(out, { recursive: true, force: true });
const ecrire = (rel, t) => { const f = path.join(out, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); return Buffer.byteLength(t); };
const racineDe = (id) => (id.includes(":") ? id.split(":")[0] : "");
const fichierAgent = (a) => `agents/${a.id.replace(":", "__")}.md`;
const ligneAgent = (a, lien) => [`### ${a.title ?? a.id}: \`${a.id}\`${lien ? ` (fichier \`${lien}\`)` : ""}`, ...(a.use_when ? [`**Quand l'utiliser**: ${a.use_when}`] : []), ""];
const ficheProc = (p) => [`### ${p.title ?? p.id}: \`${p.id}\``, ...(p.use_when ? [`**Quand l'utiliser**: ${p.use_when}`] : []), ...(p.avoid ? [`**Éviter si**: ${p.avoid}`] : []), ...(p.sortie && p.sortie !== "ouverte" ? [`**Sortie**: ${p.sortie}`] : []), ""];
const pageAgent = (a) => [`# ${a.title ?? a.id} (\`${a.id}\`): modes d'emploi`, "", ...(a.use_when ? [`**Quand utiliser cet agent**: ${a.use_when}`, ""] : []), ...a.processes.flatMap(ficheProc)].join("\n");
const racines = [...new Set(carte.agents.map((a) => racineDe(a.id)))];
const tailles = {};
if (mode === "deux-etages") {
  const l = ["# Carte de routage, étage 1: les agents", "", "Choisissez le ou les agents dont le «Quand l'utiliser» couvre la demande, puis ouvrez leur fichier.", ""];
  for (const r of racines) { if (r) l.push(`## Racine \`${r}\``, ""); for (const a of carte.agents.filter((x) => racineDe(x.id) === r)) l.push(...ligneAgent(a, fichierAgent(a))); }
  tailles["etage1.md"] = ecrire("etage1.md", l.join("\n"));
  for (const a of carte.agents) tailles[fichierAgent(a)] = ecrire(fichierAgent(a), pageAgent(a));
} else if (mode === "plat") {
  const l = ["# Carte de routage: tous les modes d'emploi", ""];
  for (const a of carte.agents) { l.push(`## Agent \`${a.id}\`: ${a.title ?? ""}`, ""); l.push(...a.processes.flatMap(ficheProc)); }
  tailles["carte.md"] = ecrire("carte.md", l.join("\n"));
} else if (mode === "par-racine") {
  const l = ["# Carte de routage, étage 1: les racines et leurs agents", "", "Choisissez la ou les racines utiles, puis ouvrez leur fichier: il contient tous leurs modes d'emploi.", ""];
  for (const r of racines) {
    l.push(`## Racine \`${r}\` (fichier \`racines/${r}.md\`)`, "");
    const as = carte.agents.filter((x) => racineDe(x.id) === r);
    for (const a of as) l.push(...ligneAgent(a, null));
    const p = [`# Racine \`${r}\`: tous les modes d'emploi`, ""];
    for (const a of as) { p.push(`## Agent \`${a.id}\`: ${a.title ?? ""}`, ""); p.push(...a.processes.flatMap(ficheProc)); }
    tailles[`racines/${r}.md`] = ecrire(`racines/${r}.md`, p.join("\n"));
  }
  tailles["etage1.md"] = ecrire("etage1.md", l.join("\n"));
} else {
  const desc = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../terrain/racines.json"), "utf8"));
  const l = ["# Carte de routage, étage 0: les racines", "", "Choisissez la ou les racines utiles, puis ouvrez leur fichier pour voir leurs agents.", ""];
  for (const r of racines) {
    if (!desc[r]) { console.error(`etages: racine sans description dans racines.json: ${r}`); process.exit(1); }
    l.push(`### ${desc[r].label}: \`${r}\` (fichier \`racines/${r}.md\`)`, `**Quand l'utiliser**: ${desc[r].use_when}`, "");
    const p = [`# Racine \`${r}\`, étage 1: ses agents`, ""];
    for (const a of carte.agents.filter((x) => racineDe(x.id) === r)) p.push(...ligneAgent(a, fichierAgent(a)));
    tailles[`racines/${r}.md`] = ecrire(`racines/${r}.md`, p.join("\n"));
  }
  tailles["etage0.md"] = ecrire("etage0.md", l.join("\n"));
  for (const a of carte.agents) tailles[fichierAgent(a)] = ecrire(fichierAgent(a), pageAgent(a));
}
ecrire("tailles.json", JSON.stringify(tailles, null, 1) + "\n");
const v = Object.values(tailles);
console.log(`${mode}: ${v.length} fichiers, ${v.reduce((a, b) => a + b, 0)} octets, le plus gros ${Math.max(...v)} octets`);
