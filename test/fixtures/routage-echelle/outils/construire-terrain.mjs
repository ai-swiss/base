#!/usr/bin/env node
// Construit l'espace de travail du banc (six racines BASE) depuis terrain/fiches/<racine>/<agent>.json.
// Usage: node construire-terrain.mjs <dossier de sortie> [--degrade] [--cloisonnee]   (Node seul; lance `base build` et `base validate`)
//   --degrade: retire `routing.examples` et `routing.avoid_when` de toutes les fiches (essai de qualité des fiches).
//   --cloisonnee: chaque racine se déclare cloisonnée (`routing.policy.cloisonnee`), pour mesurer le périmètre par racine.
// Échoue fort: fiche mal formée, identifiant en double dans une racine, métier attendu absent, validation en erreur.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ici = path.dirname(fileURLToPath(import.meta.url));
const banc = path.resolve(ici, "..");
const cadre = process.env.BASE_DIR || path.resolve(banc, "../../..");
const sortie = process.argv[2];
const degrade = process.argv.includes("--degrade");
const cloisonnee = process.argv.includes("--cloisonnee");
if (!sortie) { console.error("usage: construire-terrain.mjs <dossier de sortie> [--degrade] [--cloisonnee]"); process.exit(2); }
const dest = path.resolve(sortie);
const echec = (m) => { console.error(`construire-terrain: ${m}`); process.exit(1); };

const LIBELLES = { groupe: "Arvelin Services", assurance: "Arvelin Assurances", banque: "Banque Arvelin", sante: "Cliniques Arvelin", immo: "Arvelin Immobilier", energie: "Arvelin Énergies" };
const profils = JSON.parse(fs.readFileSync(path.join(banc, "terrain/profils.json"), "utf8"));
const q = (s) => JSON.stringify(String(s ?? "")); // une chaîne JSON est un scalaire YAML valide
const liste = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()) : []);
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

fs.rmSync(dest, { recursive: true, force: true });
const ecrire = (rel, texte) => { const f = path.join(dest, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, texte); };
let total = 0;
const homonymes = [];
const racines = [];
for (const racine of Object.keys(LIBELLES)) {
  const dir = path.join(banc, "terrain/fiches", racine);
  if (!fs.existsSync(dir)) echec(`racine absente: ${dir}`);
  const attendus = Object.keys(profils).filter((k) => k.startsWith(`${racine}:`)).map((k) => k.split(":")[1]);
  // BASE exige un identifiant unique par racine. Un même identifiant dans deux métiers est un homonyme réel du
  // terrain: il est gardé (même titre) et son identifiant reçoit le nom du métier en suffixe, dans tous les métiers touchés.
  const compte = new Map();
  for (const agentId of attendus) {
    const f = path.join(dir, `${agentId}.json`);
    if (!fs.existsSync(f)) echec(`métier attendu absent: ${f}`);
    try { for (const p of JSON.parse(fs.readFileSync(f, "utf8")).fiches ?? []) compte.set(p?.id, (compte.get(p?.id) || 0) + 1); } catch (e) { echec(`${f}: JSON illisible (${e.message})`); }
  }
  const vus = new Set();
  for (const agentId of attendus) {
    const f = path.join(dir, `${agentId}.json`);
    if (!fs.existsSync(f)) echec(`métier attendu absent: ${f}`);
    let src;
    try { src = JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { echec(`${f}: JSON illisible (${e.message})`); }
    const a = src.agent;
    if (!a || a.id !== agentId || !a.title || !a.use_when) echec(`${f}: bloc agent mal formé (id attendu ${agentId})`);
    if (!Array.isArray(src.fiches) || !src.fiches.length) echec(`${f}: aucune fiche`);
    ecrire(`racines/${racine}/.ai/agents/${agentId}/AGENT.md`, [
      "---", "schema_version: base.resource.v1", `id: ${agentId}`, "type: agent", `title: ${q(a.title)}`, `description: ${q(a.description || a.title)}`,
      "scope: team", "status: active", "sensitivity: internal", `use_when: ${q(a.use_when)}`, "keywords:", ...(liste(a.keywords).length ? liste(a.keywords) : [agentId]).map((k) => `  - ${q(k)}`), "---", "",
      `# ${a.title}`, "", `**Quand ce fichier est chargé, agis comme l'assistant «${a.title}» de ${LIBELLES[racine]}.**`, "", a.description || "", "",
      "## Ce que tu ne fais jamais", "", "- Décider à la place de la personne responsable: tu prépares, elle valide.", "",
    ].join("\n"));
    for (const p of src.fiches) {
      if (!p || !ID.test(p.id || "")) echec(`${f}: identifiant de fiche invalide: ${JSON.stringify(p?.id)}`);
      if (!p.title || !p.use_when) echec(`${f}: fiche ${p.id} sans titre ou sans use_when`);
      if (compte.get(p.id) > 1) { homonymes.push(`${racine}:${agentId}/${p.id}`); p.id = `${p.id}-${agentId}`; }
      if (vus.has(p.id)) echec(`${racine}: identifiant en double dans la racine: ${p.id} (${agentId})`);
      vus.add(p.id);
      const ex = degrade ? [] : liste(p.examples), ev = degrade ? [] : liste(p.avoid_when);
      const kw = liste(p.keywords).length ? liste(p.keywords) : [p.id.split("-")[0]];
      ecrire(`racines/${racine}/.ai/agents/${agentId}/skills/processes/${p.id}/SKILL.md`, [
        "---", "schema_version: base.resource.v1", `id: ${p.id}`, "type: process", `title: ${q(p.title)}`, `description: ${q(p.description || p.title)}`,
        "scope: team", "status: active", "sensitivity: internal", `use_when: ${q(p.use_when)}`,
        "keywords:", ...kw.map((k) => `  - ${q(k)}`),
        ...(ex.length || ev.length ? ["routing:"] : []),
        ...(ex.length ? ["  examples:", ...ex.map((e) => `    - ${q(e)}`)] : []),
        ...(ev.length ? ["  avoid_when:", ...ev.map((e) => `    - ${q(e)}`)] : []),
        "---", "", `# ${p.title}`, "", p.description || "", "", "## Étapes", "",
        ...liste(p.etapes).map((e, i) => `${i + 1}. ${e}`), "",
        "## Ce que tu ne fais jamais", "", "- Exécuter sans validation de la personne responsable.", "",
      ].join("\n"));
      total++;
    }
  }
  if (cloisonnee) ecrire(`racines/${racine}/base.config.json`, JSON.stringify({ routing: { policy: { cloisonnee: true } } }, null, 2) + "\n");
  ecrire(`racines/${racine}/README.md`, `# ${LIBELLES[racine]}: dossier BASE synthétique\n\nEntité inventée du Groupe Arvelin, construite pour le banc de routage à grande échelle.\n`);
  racines.push({ id: racine, label: LIBELLES[racine], path: `racines/${racine}`, ...(racine === "groupe" ? { default: true } : {}) });
}
ecrire("base.workspace.json", JSON.stringify({ schema_version: "base.workspace.v1", id: "groupe-arvelin", label: "Groupe Arvelin (banc de routage, inventé)", roots: racines }, null, 2) + "\n");

const base = path.join(cadre, "tools/base.mjs");
for (const r of racines) {
  const root = path.join(dest, r.path);
  try {
    execFileSync("node", [base, "build", "routing-index", "--write", "--root", root], { stdio: ["ignore", "pipe", "inherit"] });
    execFileSync("node", [base, "validate", "--root", root], { stdio: ["ignore", "pipe", "inherit"] });
  } catch (e) { echec(`racine ${r.id}: build ou validate en erreur (code ${e.status})`); }
  fs.rmSync(path.join(root, ".ai/trace"), { recursive: true, force: true });
  fs.rmSync(path.join(root, ".ai/feedback"), { recursive: true, force: true });
}
if (homonymes.length) console.log(`homonymes suffixés (${homonymes.length}): ${homonymes.join(", ")}`);
console.log(`terrain${degrade ? " dégradé" : ""}${cloisonnee ? " cloisonné" : ""}: ${racines.length} racines, ${Object.keys(profils).length} métiers, ${total} modes d'emploi -> ${dest}`);
