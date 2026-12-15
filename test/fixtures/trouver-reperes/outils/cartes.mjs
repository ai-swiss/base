// Ce qu'un lecteur voit d'une fiche candidate: son identifiant, son titre et ses repères. Jamais le corps.
// origine = true: la carte ne montre que l'en-tête d'origine de la fiche (aucun repère écrit).
export function carteCandidat(f, rang, origine = false) {
  if (origine) { const ev = (f.avoid_when ?? []).filter((x) => typeof x === "string" && x.trim()); return [`${rang ? `${rang}. ` : ""}\`${f.ref}\`: ${f.title}`, `   Utiliser quand: ${f.use_when}`, ...(ev.length ? [`   Éviter si: ${ev.join("; ")}`] : [])].join("\n"); }
  const r = f.reperes ?? {};
  const ev = (r.eviter_si ?? []).filter((e) => e?.si).map((e) => `${e.si}${e.voir ? ` (voir \`${f.racine}:${f.metier}/${e.voir}\`)` : ""}`);
  return [`${rang ? `${rang}. ` : ""}\`${f.ref}\`: ${f.title}`, `   Utiliser quand: ${r.utiliser_quand ?? f.use_when}`, ...(ev.length ? [`   Éviter si: ${ev.join("; ")}`] : [])].join("\n");
}
