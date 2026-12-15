#!/usr/bin/env node
// Reçoit les repères écrits par une session (<dossier d'écriture>/<racine>__<métier>/reperes.json) et les range dans reperes/,
// avec l'empreinte de la fiche au moment de l'écriture. Échoue fort: fiche sans repères, identifiant inconnu, forme inattendue.
// Usage: node importer-reperes.mjs <dossier d'écriture> [--vers <dossier>] [--modele <nom>]
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { banc, lireTerrain, texteFiche, echec } from "./commun.mjs";
import { RACINES } from "./corpus.mjs";
const src = process.argv[2];
const opt = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const vers = opt("--vers", path.join(banc, "reperes")), modele = opt("--modele", "claude-opus-5-5");
if (!src) echec("usage: importer-reperes.mjs <dossier d'écriture> [--vers d] [--modele m]");
export const empreinte = (f) => crypto.createHash("sha256").update(texteFiche(f)).digest("hex").slice(0, 16);
const fiches = lireTerrain(RACINES);
const metiers = [...new Set(fiches.map((f) => `${f.racine}__${f.metier}`))];
fs.mkdirSync(vers, { recursive: true });
let total = 0, octets = 0; const defauts = [];
for (const k of metiers) {
  const f = path.join(src, k, "reperes.json");
  if (!fs.existsSync(f)) { defauts.push(`${k}: reperes.json absent`); continue; }
  let lus; try { lus = JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { defauts.push(`${k}: JSON illisible (${e.message})`); continue; }
  const siennes = fiches.filter((x) => `${x.racine}__${x.metier}` === k);
  // Une session ne voit que l'identifiant écrit dans son fichier: celui du terrain construit.
  const parId = new Map(lus.map((r) => [r.id, r]));
  const out = [];
  for (const x of siennes) {
    const r = parId.get(x.id);
    if (!r) { defauts.push(`${x.ref}: aucun repère`); continue; }
    if (!Array.isArray(r.questions) || r.questions.length < 1 || typeof r.utiliser_quand !== "string") { defauts.push(`${x.ref}: forme inattendue`); continue; }
    out.push({ id: x.id, empreinte: empreinte(x), ...(r.pauvre ? { pauvre: true } : {}), questions: r.questions, questions_langues: r.questions_langues ?? {}, utiliser_quand: r.utiliser_quand, eviter_si: Array.isArray(r.eviter_si) ? r.eviter_si : [] });
    octets += Buffer.byteLength(JSON.stringify({ q: r.questions, l: r.questions_langues, u: r.utiliser_quand, e: r.eviter_si }));
    total++;
  }
  for (const id of parId.keys()) if (!siennes.some((x) => x.id === id)) defauts.push(`${k}: identifiant inconnu du terrain: ${id}`);
  fs.writeFileSync(path.join(vers, `${k}.json`), "[\n" + out.map((o) => JSON.stringify(o)).join(",\n") + "\n]\n");
}
fs.writeFileSync(path.join(vers, "LISEZMOI.md"), `# Repères écrits\n\nÉcrits par des sessions ${modele}, une par métier, qui ne voyaient que les 21 fiches de ce métier et la consigne \`consignes/ecrivain-reperes.md\`. Aucune session n'a vu une demande du banc.\n`);
console.log(`${total} fiches avec repères, ${Math.round(octets / (total || 1))} octets de repères par fiche en moyenne`);
if (defauts.length) { console.error(defauts.join("\n")); process.exit(1); }
