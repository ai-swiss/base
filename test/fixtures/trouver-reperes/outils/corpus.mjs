// Le corpus du banc: fiches de deux racines, repères écrits, cas retenus, et les variantes de texte indexé.
import fs from "node:fs";
import path from "node:path";
import { banc, bancRoutage, lireTerrain, lireJsonl, texteFiche, echec, indexer } from "./commun.mjs";

export const RACINES = ["groupe", "banque"];

/** Fiches des deux racines, avec leurs repères s'ils sont écrits (reperes/<racine>__<metier>.json). */
export function chargerFiches({ dossierReperes = path.join(banc, "reperes"), exigerReperes = true, voisines = null } = {}) {
  const fiches = lireTerrain(RACINES);
  // Fiches ajoutées après coup (essai «50 voisines»): <voisines>/<racine>__<métier>.json, chacune avec ses repères.
  const ajoutees = [];
  if (voisines) for (const nom of fs.readdirSync(voisines).filter((x) => x.endsWith(".json")).sort()) {
    const [racine, metier] = nom.replace(/\.json$/, "").split("__");
    for (const v of JSON.parse(fs.readFileSync(path.join(voisines, nom), "utf8"))) {
      const ref = `${racine}:${metier}/${v.id}`;
      if (fiches.some((f) => f.ref === ref) || ajoutees.some((f) => f.ref === ref)) echec(`fiche voisine en double: ${ref}`);
      ajoutees.push({ ...v, ref, racine, metier, ajoutee: true, reperes: { ...v.reperes, id: v.id } });
    }
  }
  const manquants = [];
  const parMetier = new Map();
  for (const f of fiches) {
    const k = `${f.racine}__${f.metier}`;
    if (!parMetier.has(k)) { const p = path.join(dossierReperes, `${k}.json`); parMetier.set(k, fs.existsSync(p) ? new Map(JSON.parse(fs.readFileSync(p, "utf8")).map((r) => [r.id, r])) : null); }
    const r = parMetier.get(k)?.get(f.id) ?? null;
    if (!r) manquants.push(f.ref);
    f.reperes = r;
  }
  if (exigerReperes && manquants.length) echec(`repères absents pour ${manquants.length} fiches, par exemple ${manquants.slice(0, 3).join(", ")}`);
  fiches.push(...ajoutees);
  return fiches;
}

/** Les cas du banc de routage qui se jugent sur ce corpus: route attendue dans les deux racines, et hors périmètre ou question posés depuis ces racines. */
export function chargerCas() {
  const dans = (d) => RACINES.includes(d.split(":")[0]);
  const tous = lireJsonl(path.join(bancRoutage, "cas/cas.jsonl")).filter((c) => !c.contexte);
  const cas = [];
  for (const c of tous) {
    const a = c.attendu;
    if (a.issue === "route" && a.destinations.every(dans)) cas.push(c);
    else if (a.issue === "hors_perimetre" && RACINES.includes(c.terrain) && (c.accepte_aussi || []).every((x) => (x.destinations || []).every(dans))) cas.push(c);
    else if (a.issue === "question" && RACINES.includes(c.terrain) && (a.entre || []).every(dans)) cas.push(c);
  }
  return cas;
}

const l = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()) : []);
const q = (r) => l(r?.questions);
const ql = (r) => Object.values(r?.questions_langues ?? {}).filter((x) => typeof x === "string");
const ev = (r) => (r?.eviter_si ?? []).map((e) => e?.si).filter(Boolean);

/** Les variantes de texte indexé. Chaque variante rend, pour une fiche, une liste de documents (un ou plusieurs). */
export const VARIANTES = {
  "corps": { titre: "(a) fiche entière: en-tête d'origine et étapes", docs: (f) => [texteFiche(f)] },
  "entete-origine": { titre: "en-tête d'origine seul (titre, description, quand, mots-clés, exemples)", docs: (f) => [[f.title, f.description, f.use_when, ...l(f.keywords), ...l(f.examples)].join("\n")] },
  "reperes": { titre: "(b) repères: titre, questions (quatre langues), utiliser quand", docs: (f) => [[f.title, ...q(f.reperes), ...ql(f.reperes), f.reperes?.utiliser_quand].join("\n")] },
  "reperes-fr": { titre: "repères en français seul", docs: (f) => [[f.title, ...q(f.reperes), f.reperes?.utiliser_quand].join("\n")] },
  "questions": { titre: "questions seules (quatre langues), sans «utiliser quand»", docs: (f) => [[...q(f.reperes), ...ql(f.reperes)].join("\n")] },
  "utiliser-quand": { titre: "«utiliser quand» seul, sans questions", docs: (f) => [[f.title, f.reperes?.utiliser_quand].join("\n")] },
  "reperes-eviter": { titre: "repères, «éviter si» indexé aussi", docs: (f) => [[f.title, ...q(f.reperes), ...ql(f.reperes), f.reperes?.utiliser_quand, ...ev(f.reperes)].join("\n")] },
  "reperes-corps": { titre: "repères et fiche entière ensemble", docs: (f) => [[...q(f.reperes), ...ql(f.reperes), f.reperes?.utiliser_quand, texteFiche(f)].join("\n")] },
  "index-questions": { titre: "index de questions: une ligne par question, la fiche prend son meilleur rang", docs: (f) => [...q(f.reperes), ...ql(f.reperes), [f.title, f.reperes?.utiliser_quand].join("\n")] },
};

/** Un moteur par variante: chercher(question, limite) rend des fiches distinctes, dans l'ordre. */
export function moteur(fiches, variante) {
  const v = VARIANTES[variante] ?? echec(`variante inconnue: ${variante}. Valeurs: ${Object.keys(VARIANTES).join(", ")}`);
  const docs = [];
  for (const f of fiches) v.docs(f).forEach((t, i) => docs.push({ ref: `${f.ref}\u0000${i}`, texte: t }));
  const idx = indexer(docs);
  return {
    chercher(question, limite = 10) {
      const vus = new Set(), out = [];
      for (const h of idx.chercher(question, Number.MAX_SAFE_INTEGER)) { const ref = h.ref.split("\u0000")[0]; if (vus.has(ref)) continue; vus.add(ref); out.push({ ref, score: h.score }); if (out.length >= limite) break; }
      return out;
    },
  };
}
