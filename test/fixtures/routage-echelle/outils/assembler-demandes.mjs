#!/usr/bin/env node
// Réunit les demandes écrites à l'aveugle, les contrôle, et prépare les lots des deux étiquetages indépendants.
// Usage: node assembler-demandes.mjs <dossier des écrivains de demandes> <dossier d'étiquetage>
// Écrit cas/demandes.jsonl (tout, avec type voulu et intention) et <étiquetage>/{A,B}/lot-NN/demandes.jsonl
// (id, racine, demande, premier_message, tours: ni type voulu, ni intention, ni style). A et B sont découpés autrement.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
const banc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [src, dest] = process.argv.slice(2);
if (!src || !dest) { console.error("usage: assembler-demandes.mjs <demandes des écrivains> <étiquetage>"); process.exit(2); }
const RACINES = ["groupe", "assurance", "banque", "sante", "immo", "energie"];
const TYPES = ["route", "ambigu", "hors", "rester", "changer", "sortir"], TOURS = ["rester", "changer", "sortir"];
const erreurs = [], tout = [], vues = new Set(), ids = new Set();
for (const d of fs.readdirSync(src).sort()) {
  const f = path.join(src, d, "demandes.jsonl");
  if (!fs.existsSync(f)) { erreurs.push(`${d}: demandes.jsonl absent`); continue; }
  fs.readFileSync(f, "utf8").split("\n").forEach((l, i) => {
    if (!l.trim()) return;
    let c; try { c = JSON.parse(l); } catch { erreurs.push(`${d}:${i + 1}: JSON illisible`); return; }
    const ou = `${d}:${c.id ?? i + 1}`;
    if (typeof c.id !== "string" || !c.id.startsWith(`${d}-`) || ids.has(c.id)) erreurs.push(`${ou}: identifiant absent, hors préfixe ou en double`);
    if (!RACINES.includes(c.racine)) erreurs.push(`${ou}: racine inconnue ${c.racine}`);
    if (!TYPES.includes(c.type_voulu)) erreurs.push(`${ou}: type_voulu inconnu ${c.type_voulu}`);
    if (!["fr", "de", "it", "en"].includes(c.langue)) erreurs.push(`${ou}: langue inconnue ${c.langue}`);
    if (typeof c.demande !== "string" || c.demande.trim().length < 3) erreurs.push(`${ou}: demande vide`);
    if (TOURS.includes(c.type_voulu) && (typeof c.premier_message !== "string" || !Array.isArray(c.tours) || !c.tours.length)) erreurs.push(`${ou}: demande à plusieurs tours sans premier_message ou sans tours`);
    const k = String(c.demande).trim().toLowerCase();
    if (vues.has(k)) erreurs.push(`${ou}: demande en double`);
    vues.add(k); ids.add(c.id); tout.push(c);
  });
}
if (erreurs.length) { console.error(`assembler-demandes: ${erreurs.length} défauts\n${erreurs.join("\n")}`); process.exit(1); }
fs.writeFileSync(path.join(banc, "cas/demandes.jsonl"), tout.map((c) => JSON.stringify(c)).join("\n") + "\n");
const h = (s, sel) => crypto.createHash("sha256").update(sel + s).digest("hex");
for (const [passe, sel] of [["A", "a"], ["B", "b"]]) {
  let lot = 0; const table = ["lot\tracine\tdemandes\tetiquettes\tn"];
  for (const r of RACINES) {
    const xs = tout.filter((c) => c.racine === r).sort((a, b) => h(a.id, sel).localeCompare(h(b.id, sel)));
    const moitie = Math.ceil(xs.length / 2);
    for (const part of [xs.slice(0, moitie), xs.slice(moitie)]) {
      if (!part.length) continue;
      lot++; const nom = `lot-${String(lot).padStart(2, "0")}`, dir = path.join(dest, passe, nom);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "demandes.jsonl"), part.map((c) => JSON.stringify({ id: c.id, racine: c.racine, demande: c.demande, ...(TOURS.includes(c.type_voulu) ? { premier_message: c.premier_message, tours: c.tours } : {}) })).join("\n") + "\n");
      table.push(`${nom}\t${r}\t${path.join(dir, "demandes.jsonl")}\t${path.join(dir, "etiquettes.jsonl")}\t${part.length}`);
    }
  }
  fs.writeFileSync(path.join(dest, passe, "lancement.tsv"), table.join("\n") + "\n");
}
const cpt = (k) => Object.entries(tout.reduce((m, c) => ((m[c[k]] = (m[c[k]] || 0) + 1), m), {})).map(([a, b]) => `${a} ${b}`).join(", ");
console.log(`${tout.length} demandes. Types: ${cpt("type_voulu")}. Langues: ${cpt("langue")}. Racines: ${cpt("racine")}. Styles: ${cpt("style")}.`);
