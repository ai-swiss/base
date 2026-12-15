#!/usr/bin/env node
// Ce que le routeur sans modèle décide sur chaque cas du banc, racine par racine, puis sur l'espace.
// Aucun modèle. Sert à comparer deux états du cadre (avant et après un changement de règle de routage).
// Usage: node mesurer-sans-modele.mjs <terrain construit> <cas.jsonl> [--cadre <dossier BASE>] > sortie.json
// Sortie: une ligne par cas { id, terrain, attendu, juste_proposee, racines: { <id>: { status, code, propose, top } },
// espace: { status, code, racine, options } }. `options`: les destinations que la réponse d'espace montre à la
// personne («racine:métier/fiche»): les options de la question d'une racine, ou le premier candidat de chaque
// racine pour «quelle racine». `juste_proposee`: une destination acceptée par le cas figure parmi ces options.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ici = path.dirname(fileURLToPath(import.meta.url));
const opt = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const [terrain, casFile] = process.argv.slice(2);
if (!terrain || !casFile) { console.error("usage: mesurer-sans-modele.mjs <terrain> <cas.jsonl> [--cadre <dossier BASE>]"); process.exit(2); }
const cadre = path.resolve(opt("--cadre", process.env.BASE_DIR || path.resolve(ici, "../../../..")));
const charger = (rel) => import(pathToFileURL(path.join(cadre, rel)).href);
const { inventoryResources, resolveConfig } = await charger("tools/base-core.mjs");
const { computeRoute } = await charger("tools/core/route-service.mjs");
const { proposerSansPrendre } = await charger("tools/core/route-candidats.mjs");
const { decideWorkspaceRoute } = await charger("tools/core/route-workspace.mjs");
const { withoutTrace } = await charger("tools/core/trace.mjs");

const destination = (racine, c) => {
  const p = String(c?.resource?.path ?? "").split(path.sep).join("/");
  const m = p.match(/\.ai\/agents\/([^/]+)\//);
  return m && c.resource.type === "process" ? `${racine}:${m[1]}/${c.resource.id}` : null;
};
const premiers = (racine, result, n) => (result.candidates ?? []).map((c) => destination(racine, c)).filter(Boolean).slice(0, n);
const espace = JSON.parse(fs.readFileSync(path.join(terrain, "base.workspace.json"), "utf8"));
const racines = [];
for (const r of espace.roots) {
  const p = path.resolve(terrain, r.path);
  racines.push({ id: r.id, path: p, resources: await inventoryResources(p), cfg: await resolveConfig(p) });
}
const cas = fs.readFileSync(casFile, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));

await withoutTrace(async () => {
  for (const c of cas) {
    const attempts = [];
    const parRacine = {};
    for (const r of racines) {
      const plancher = await computeRoute(r.path, c.demande, r.resources, r.cfg, {});
      const result = proposerSansPrendre(plancher, c.demande, r.resources);
      attempts.push({ root: { id: r.id, path: r.path }, result });
      parRacine[r.id] = { status: plancher.status, code: plancher.reason_code ?? null, propose: result.status, top: plancher.candidates?.[0]?.score ?? 0 };
    }
    const d = decideWorkspaceRoute(attempts, { request: c.demande, workspaceScope: { mode: "workspace" } });
    const racine = d.scope?.root?.id ?? null;
    const options = d.status === "out_of_scope" ? []
      : racine ? (d.status === "routed" ? [`${racine}:${d.agent?.id}/${d.process?.id}`] : premiers(racine, d, 3))
      : d.candidates.map((w) => { const a = attempts.find((x) => w.reasons?.[0] === `root:${x.root.id}`); return a ? premiers(a.root.id, a.result, 1)[0] : null; }).filter(Boolean);
    const acceptees = [c.attendu, ...(c.accepte_aussi ?? [])].flatMap((x) => x.destinations ?? []);
    process.stdout.write(JSON.stringify({ id: c.id, terrain: c.terrain, attendu: c.attendu.issue, juste_proposee: options.some((o) => acceptees.includes(o)), racines: parRacine, espace: { status: d.status, code: d.reason_code ?? null, racine, options } }) + "\n");
  }
});
