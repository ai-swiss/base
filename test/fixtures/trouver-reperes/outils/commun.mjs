// Pièces communes du banc «repères»: lecture du terrain du banc de routage, identifiants, intervalles.
// Node seul. Aucun seuil réglé: k1 et b de BM25 sont les constantes usuelles (1,2 et 0,75), comme dans tools/core/find/bm25.mjs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ici = path.dirname(fileURLToPath(import.meta.url));
export const banc = path.resolve(ici, "..");
export const bancRoutage = path.resolve(banc, "../routage-echelle");
export const echec = (m) => { console.error(m); process.exit(1); };
export const lireJsonl = (f) => fs.readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l, i) => { try { return JSON.parse(l); } catch (e) { echec(`${f}:${i + 1}: ligne illisible (${e.message})`); } });

/** Les fiches d'une liste de racines, avec les identifiants du terrain construit (homonymes suffixés du nom du métier). */
export function lireTerrain(racines) {
  const profils = JSON.parse(fs.readFileSync(path.join(bancRoutage, "terrain/profils.json"), "utf8"));
  const fiches = [];
  for (const racine of racines) {
    const metiers = Object.keys(profils).filter((k) => k.startsWith(`${racine}:`)).map((k) => k.split(":")[1]);
    if (!metiers.length) echec(`racine inconnue du banc: ${racine}`);
    const sources = metiers.map((m) => [m, JSON.parse(fs.readFileSync(path.join(bancRoutage, "terrain/fiches", racine, `${m}.json`), "utf8"))]);
    const compte = new Map();
    for (const [, s] of sources) for (const p of s.fiches) compte.set(p.id, (compte.get(p.id) || 0) + 1);
    for (const [metier, s] of sources) for (const p of s.fiches) {
      const id = compte.get(p.id) > 1 ? `${p.id}-${metier}` : p.id;
      fiches.push({ ref: `${racine}:${metier}/${id}`, racine, metier, id, profil: profils[`${racine}:${metier}`], agent: s.agent, ...p, id });
    }
  }
  return fiches;
}

/** Le texte d'une fiche tel qu'il est dans le terrain construit (en-tête lisible et corps). */
export function texteFiche(f) {
  const l = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()) : []);
  return [`### \`${f.id}\`: ${f.title}`, "", f.description || "", "", `Quand l'utiliser: ${f.use_when}`,
    ...(l(f.keywords).length ? [`Mots-clés: ${l(f.keywords).join(", ")}`] : []),
    ...(l(f.examples).length ? ["Exemples:", ...l(f.examples).map((e) => `- ${e}`)] : []),
    ...(l(f.avoid_when).length ? ["Éviter si:", ...l(f.avoid_when).map((e) => `- ${e}`)] : []),
    "", "Étapes:", ...l(f.etapes).map((e, i) => `${i + 1}. ${e}`), ""].join("\n");
}

/** Intervalle exact de Clopper-Pearson à 95 % (bissection sur la loi binomiale). */
export function cp(k, n, a = 0.05) {
  if (!n) return [0, 1];
  const lc = (x) => { let s = 0; for (let i = 2; i <= x; i++) s += Math.log(i); return s; };
  const cdf = (kk, p) => { if (p <= 0) return 1; if (p >= 1) return kk >= n ? 1 : 0; let s = 0; for (let i = 0; i <= kk; i++) s += Math.exp(lc(n) - lc(i) - lc(n - i) + i * Math.log(p) + (n - i) * Math.log(1 - p)); return Math.min(1, s); };
  const bis = (f) => { let lo = 0, hi = 1; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (f(m)) lo = m; else hi = m; } return (lo + hi) / 2; };
  const bas = k === 0 ? 0 : bis((p) => 1 - cdf(k - 1, p) < a / 2);
  const haut = k === n ? 1 : bis((p) => cdf(k, p) > a / 2);
  return [bas, haut];
}
export const pct = (x) => (100 * x).toFixed(1).replace(".", ",");
export const cellule = (k, n) => { const [b, h] = cp(k, n); return `${k} sur ${n} (${pct(n ? k / n : 0)} % [${pct(b)} à ${pct(h)}])`; };

const normaliser = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
export const mots = (t) => normaliser(t).split(/[^a-z0-9]+/).filter(Boolean);
const K1 = 1.2, Bb = 0.75, PREFIXE = 5;

/** Index BM25 sur des documents {ref, texte}. Même règle de concordance que BASE: mot entier, ou début du mot dès cinq lettres. */
export function indexer(docs) {
  const D = docs.map((d) => ({ ref: d.ref, tokens: mots(d.texte) })).filter((d) => d.tokens.length);
  const moyenne = D.reduce((s, d) => s + d.tokens.length, 0) / (D.length || 1);
  const postings = new Map(); // token -> Map(doc index -> tf)
  D.forEach((d, i) => { for (const t of d.tokens) { if (!postings.has(t)) postings.set(t, new Map()); const m = postings.get(t); m.set(i, (m.get(i) || 0) + 1); } });
  const vocab = [...postings.keys()].sort();
  const tfDe = (terme) => {
    const tf = new Map();
    if (terme.length < PREFIXE) { for (const [i, n] of postings.get(terme) ?? []) tf.set(i, n); return tf; }
    let lo = 0, hi = vocab.length; while (lo < hi) { const m = (lo + hi) >> 1; if (vocab[m] < terme) lo = m + 1; else hi = m; }
    for (let j = lo; j < vocab.length && vocab[j].startsWith(terme); j++) for (const [i, n] of postings.get(vocab[j])) tf.set(i, (tf.get(i) || 0) + n);
    return tf;
  };
  return {
    taille: D.length,
    chercher(question, limite = 10) {
      const score = new Map();
      for (const terme of new Set(mots(question))) {
        const tf = tfDe(terme); if (!tf.size) continue;
        const idf = Math.log(1 + (D.length - tf.size + 0.5) / (tf.size + 0.5));
        for (const [i, n] of tf) score.set(i, (score.get(i) || 0) + idf * (n * (K1 + 1)) / (n + K1 * (1 - Bb + Bb * D[i].tokens.length / moyenne)));
      }
      return [...score].map(([i, s]) => ({ ref: D[i].ref, score: Number(s.toFixed(4)) })).sort((x, y) => y.score - x.score || (x.ref < y.ref ? -1 : 1)).slice(0, limite);
    },
  };
}
