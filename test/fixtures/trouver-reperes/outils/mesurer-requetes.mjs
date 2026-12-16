#!/usr/bin/env node
// Même mesure que mesurer-mots.mjs, mais la recherche reçoit la requête écrite par un modèle qui n'a vu que la demande
// (resultats/requetes-*/requetes.jsonl), seule ou accolée à la demande d'origine.
// Usage: node mesurer-requetes.mjs <requetes.jsonl> [--variantes a,b]
import { chargerFiches, chargerCas, moteur, VARIANTES } from "./corpus.mjs";
import { cellule, lireJsonl, echec } from "./commun.mjs";
const f = process.argv[2] ?? echec("usage: mesurer-requetes.mjs <requetes.jsonl> [--variantes a,b]");
const opt = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const req = new Map(lireJsonl(f).map((x) => [x.id, x.requete]));
const fiches = chargerFiches(), cas = chargerCas().filter((c) => c.attendu.issue === "route");
const ok = (c) => new Set([c.attendu, ...(c.accepte_aussi || [])].flatMap((a) => a.destinations || []));
console.log("| Texte indexé | Ce que la recherche reçoit | En premier | Dans les dix | Dans les trente | fr 1er / 10 | autres langues 1er / 10 |\n|---|---|---|---|---|---|---|");
for (const v of opt("--variantes", "corps,reperes,reperes-corps").split(",")) {
  const m = moteur(fiches, v);
  for (const [nom, q] of [["la demande", (c) => c.demande], ["la requête du modèle", (c) => req.get(c.id) ?? echec(`requête absente: ${c.id}`)], ["la demande et la requête", (c) => `${c.demande}\n${req.get(c.id)}`]]) {
    const r = { p: 0, d: 0, t: 0, fr: [0, 0, 0], au: [0, 0, 0] };
    for (const c of cas) { const rg = m.chercher(q(c), 30).findIndex((h) => ok(c).has(h.ref)); const L = c.langue === "fr" ? r.fr : r.au; L[2]++; if (rg === 0) { r.p++; L[0]++; } if (rg >= 0 && rg < 10) { r.d++; L[1]++; } if (rg >= 0) r.t++; }
    console.log(`| ${VARIANTES[v].titre} | ${nom} | ${cellule(r.p, cas.length)} | ${cellule(r.d, cas.length)} | ${r.t} | ${r.fr[0]} / ${r.fr[1]} sur ${r.fr[2]} | ${r.au[0]} / ${r.au[1]} sur ${r.au[2]} |`);
  }
}
