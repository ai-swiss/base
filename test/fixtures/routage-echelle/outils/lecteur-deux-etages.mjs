#!/usr/bin/env node
// Lecteur à deux étages en commande, pour le port `routing.reader`, avec n'importe quel modèle.
// Usage, dans base.config.json:
//   "routing": { "reader": { "command": ["node", "lecteur-deux-etages.mjs", "--modele", "[\"ma-commande\",\"arg\"]"], "timeout_ms": 120000 } }
// `--modele` est une commande (tableau JSON) qui reçoit une consigne sur l'entrée standard et écrit la réponse du
// modèle sur la sortie standard. BASE n'embarque aucun client de modèle: c'est la pièce que l'on branche.
// Deux appels: étage 1 (les agents de la carte, le modèle en choisit), étage 2 (leurs modes d'emploi, le modèle décide).
// Aucun seuil. Échoue fort (code non nul, message sur la sortie d'erreur) si le modèle ne répond pas, répond sans
// JSON, ou choisit un agent absent de la carte: BASE replie alors sur le routeur sans modèle et le dit (code 3).
import fs from "node:fs";
import { spawnSync } from "node:child_process";
const i = process.argv.indexOf("--modele");
let commande; try { commande = JSON.parse(process.argv[i + 1]); } catch { commande = null; }
if (i < 0 || !Array.isArray(commande) || !commande.length) { process.stderr.write("lecteur-deux-etages: --modele '[\"commande\", …]' requis\n"); process.exit(2); }
const lecture = JSON.parse(fs.readFileSync(0, "utf8"));
const carte = lecture.carte, ctx = lecture.contexte || {};
const echec = (m, code = 5) => { process.stderr.write(`lecteur-deux-etages: ${m}\n`); process.exit(code); };
function demander(consigne) {
  const r = spawnSync(commande[0], commande.slice(1), { input: consigne, encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.error || r.status !== 0) echec(`la commande du modèle a échoué (${r.error?.message ?? `code ${r.status}`})`, 6);
  const debut = r.stdout.indexOf("{"), fin = r.stdout.lastIndexOf("}");
  if (debut < 0 || fin <= debut) echec(`réponse du modèle sans objet JSON: ${r.stdout.slice(0, 120)}`);
  try { return JSON.parse(r.stdout.slice(debut, fin + 1)); } catch { echec(`JSON du modèle illisible: ${r.stdout.slice(debut, debut + 120)}`); }
}
const situation = [
  `Demande de la personne: ${JSON.stringify(lecture.demande)}`,
  ...(ctx.racine ? [`La personne travaille dans la racine «${ctx.racine}». Sa demande peut se régler là ou ailleurs: les fiches le disent.`] : []),
  ...(ctx.mode_d_emploi_actif ? [`Un mode d'emploi est en cours: ${ctx.mode_d_emploi_actif}. Échanges précédents: ${JSON.stringify(ctx.tours ?? [])}. La demande est le nouveau message.`] : []),
].join("\n");
const ligne = (x) => `- \`${x.id}\` ${x.title ?? ""}. Quand l'utiliser: ${x.use_when ?? "(non dit)"}${x.avoid ? ` Éviter si: ${x.avoid}` : ""}`;

// Étage 1: quels agents ouvrir.
const e1 = demander([
  "Tu es un lecteur de routage. Voici les agents d'une carte de routage. Choisis ceux dont il faut lire les modes d'emploi pour décider où va la demande: un seul si c'est net, plusieurs si la demande est à une frontière, aucun si rien ne peut la couvrir.",
  ...(ctx.mode_d_emploi_actif ? ["L'agent du mode d'emploi en cours doit figurer dans ta liste."] : []),
  'Réponds par un seul objet JSON: {"agents":["<id>", …]}. Copie les identifiants tels quels.', "", situation, "", "Agents:", ...carte.agents.map(ligne),
].join("\n"));
const voulus = Array.isArray(e1.agents) ? e1.agents : echec("étage 1: champ `agents` absent");
const inconnus = voulus.filter((a) => !carte.agents.some((x) => x.id === a));
if (inconnus.length) echec(`étage 1: agent absent de la carte: ${inconnus.join(", ")}`);
if (!voulus.length) { process.stdout.write(JSON.stringify({ issue: "abstention", motif: "hors_perimetre", lecteur: { id: "deux-etages" } })); process.exit(0); }

// Étage 2: la décision, sur les fiches des agents choisis.
const choisis = carte.agents.filter((a) => voulus.includes(a.id));
const e2 = demander([
  "Tu es un lecteur de routage. Voici les modes d'emploi des agents retenus. Rends UNE décision en un seul objet JSON:",
  '- {"issue":"destination","destinations":["<id>"]}: un mode d\'emploi couvre clairement la demande (deux identifiants si la demande porte deux intentions distinctes).',
  '- {"issue":"question","texte":"…","options":["<id>","<id>"]}: au moins deux sont défendables et une information que la personne connaît trancherait.',
  '- {"issue":"abstention","motif":"hors_perimetre"}: aucun ne couvre la demande.',
  ...(ctx.mode_d_emploi_actif ? ['- {"issue":"continuer"}: la demande est la suite du mode d\'emploi en cours. {"issue":"changer","destinations":["<id>"]}: nouvelle intention couverte par un autre.'] : []),
  "Copie les identifiants tels quels, n'en invente pas, respecte les «Éviter si», ne devine pas.", "", situation, "",
  ...choisis.flatMap((a) => [`Agent \`${a.id}\` (${a.title ?? ""}):`, ...a.processes.map(ligne), ""]),
].join("\n"));
process.stdout.write(JSON.stringify({ ...e2, lecteur: { id: "deux-etages" } }));
