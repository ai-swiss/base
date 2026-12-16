#!/usr/bin/env node
// Mesure ce que change un lecteur en panne. Chaque premier message est routé dans la racine de la personne
// (`terrain` du cas), une fois sans lecteur configuré, une fois avec un lecteur qui tombe en panne.
// Usage: node mesurer-repli.mjs <terrain construit> <cas.jsonl> [--json]      (Node seul, aucun modèle)
// La trace est suspendue: rien n'est écrit dans le terrain. Code 1 si une route est prise à la place du lecteur en panne.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ici = path.dirname(fileURLToPath(import.meta.url));
const cadre = process.env.BASE_DIR || path.resolve(ici, "../../../..");
const [terrain, casFile] = process.argv.slice(2);
if (!terrain || !casFile) { console.error("usage: mesurer-repli.mjs <terrain construit> <cas.jsonl> [--json]"); process.exit(2); }
const { routeRequest } = await import(pathToFileURL(path.join(cadre, "tools/base-core.mjs")).href);
const { withoutTrace } = await import(pathToFileURL(path.join(cadre, "tools/core/trace.mjs")).href);
const cas = fs.readFileSync(casFile, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)).filter((c) => !c.contexte);
const enPanne = { id: "en-panne", call: () => { throw new Error("panne simulée"); } };
const compte = () => ({ n: 0, routed: 0, routed_juste: 0, routed_faux: 0, question: 0, question_avec_la_bonne: 0, abstention: 0, repli_dit: 0 });
const sans = compte(), avec = compte();
const acceptees = (c) => [c.attendu, ...(c.accepte_aussi || [])].flatMap((a) => a.destinations || []);
await withoutTrace(async () => {
  for (const c of cas) {
    const root = path.join(terrain, "racines", c.terrain);
    for (const [t, opts] of [[sans, {}], [avec, { reader: enPanne }]]) {
      const r = await routeRequest(root, c.demande, opts);
      t.n++;
      if (r.repli) t.repli_dit++;
      const bonnes = acceptees(c);
      if (r.status === "routed") {
        t.routed++;
        const id = `${c.terrain}:${r.agent?.id}/${r.process?.id}`;
        if (bonnes.includes(id)) t.routed_juste++; else t.routed_faux++;
      } else if (r.status === "out_of_scope") t.abstention++;
      else { t.question++; if ((r.issue?.options || []).some((o) => bonnes.includes(`${c.terrain}:${o}`))) t.question_avec_la_bonne++; }
    }
  }
});
if (process.argv.includes("--json")) console.log(JSON.stringify({ sans_lecteur: sans, lecteur_en_panne: avec }, null, 1));
else {
  const l = (nom, t) => `| ${nom} | ${t.n} | ${t.routed} | ${t.routed_juste} | ${t.routed_faux} | ${t.question} | ${t.question_avec_la_bonne} | ${t.abstention} | ${t.repli_dit} |`;
  console.log(["| Réglage | n | routes prises | dont justes | dont fausses | questions | dont la bonne fiche en option | abstentions | repli dit |", "|---|---|---|---|---|---|---|---|---|", l("aucun lecteur configuré", sans), l("lecteur configuré, en panne", avec)].join("\n"));
  console.log("\nChaque demande est routée dans la seule racine de la personne: une route «fausse» comprend les demandes dont la bonne fiche est dans une autre racine ou qui sont hors périmètre.");
}
process.exit(avec.routed > 0 ? 1 : 0);
