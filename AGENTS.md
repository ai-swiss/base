# BASE 2.0 Repository Guide

If a person asked you to help organize their own work or try BASE rather than modify BASE's source code, read [START-HERE.md](START-HERE.md) ([START-HERE.fr.md](START-HERE.fr.md) in French) instead of this contributor guide.

This repository contains the BASE 2.0 format specification, deterministic verifier and CLI (`dist/base.mjs`), MCP server, local BASE Studio, conformance suite (`suite/`), documentation (`docs/`), and runnable example folders (`examples/`). The program is version `2.0.0`; it reads edition (issue) `2.0` of the format.

## Rules for working in this repository

- Keep specifications (`specs/format.md`, `specs/program.md`) and implementation (`src/`, `ui/`, `data/`) in exact lockstep. Every finding code (`E101` to `E341`, notices `N401` to `N429`), refusal code (`R01` to `R09`), and command output is defined normatively in `specs/`. A change of output bytes also changes the specification, the suite, the messages, the guide, the docs and Studio that quote it.
- Edit the source, never a generated file. [Sources and generated files](DEVELOPING.md#sources-and-generated-files) in `DEVELOPING.md` gives each generated file, its source and the command that writes it (`npm run build`, `npm run build:catalogs` or `node scripts/extract-data.mjs`). Every file a build reads is tracked by Git (`npm run test:docs` fails otherwise).
- The kernels (`data/kernel.<variant>.en.md`) and `data/kernels.tsv` are their own source: after changing one, carry it into the specification with `node scripts/extract-data.mjs --from-data`. Each kernel has a word ceiling in `scripts/extract-data.mjs` (`KERNEL_WORDS_MAX`): a word added to a kernel is paid by a word removed from it, and a ceiling is raised only there, on purpose, with the replayed conversation that proves it (`DEVELOPING.md`, working discipline 5).
- An English page and its French pair say the same thing: change both together. `MANIFESTO.fr.md`, `GOVERNANCE.fr.md`, and `LICENSING.fr.md` are authoritative; after changing one, update the `fr-synced` marker of its translations to `git hash-object` of the French file.
- Pair every claim about BASE with its limit (see `docs/limits.md`). Never invent adoption figures or unmeasured gains.
- Never use em dashes or en dashes in Markdown or HTML pages. In French text: no non-breaking space anywhere, no space before `:;!?»` and none after `«`, one space before `%`; no «ce n'est pas X, c'est Y» or «plutôt que» contrast, no rhetorical triad, no hollow connector («en effet», «par ailleurs», «il convient de»), epicene wording for roles.
- Propose no commit and no release without the receipt of its tree: commit, then run `npm run check:all` (the gate, `scripts/gate.mjs`) on the clean tree; `node scripts/gate.mjs --receipt <commit>` prints the receipt, or why none holds.

## Key commands

- Build: `npm run build`; verify that two builds give the same bytes: `npm run build:repro`
- Run the unit, surfaces, converter, Contrib, Studio unit, adversarial probe and live workflow suites, then Studio in a headless browser: `npm test` (`npm run test:core`, then `npm run test:e2e`, which needs `npm ci` and `npx playwright-core install chromium-headless-shell` once)
- Run the normative conformance suite (`suite/`): `npm run test:conformance`
- Verify examples, links, typography, and documentation commands: `npm run test:docs`
- Check that the specification, `suite/`, `suite-interface/` and `data/` agree and that the registers keep their rules (every message has its French row), writing nothing: `node scripts/extract-data.mjs --check`
- Try the two-turn Dupont SA demo ([docs/demo-60-seconds.md](docs/demo-60-seconds.md)): `node dist/base.mjs -C examples/dupont-quotes check`, then `node dist/base.mjs -C examples/dupont-quotes at 'vat.md#swiss-vat-rates[standard]'` and `node dist/base.mjs -C examples/dupont-quotes run dispatch#tool-send-quote recipient=billing@dupont.example quote_id=Q-2026-041`
- Try the multi-part Mountain Hut example: `node dist/base.mjs -C examples/mountain-hut check && node dist/base.mjs -C examples/mountain-hut test`

## Where things live

- `specs/format.md` and `specs/program.md`: normative Format Standard and Reference Program specifications.
- `src/` and `ui/studio/`: source code for the single-file `dist/base.mjs` program and BASE Studio.
- `data/`: the tables, messages, kernels, guide and compiled Studio that the program embeds (`node dist/base.mjs data` lists them).
- `assets/guide/pages/`: the guide, shipped as a BASE folder (`base version` names it): its pages, and its three release assets (`prog.mjs`, `proposition.html`, `render-decision-sheet.mjs`) beside the pages that link them. `data/guide.edits` is its build.
- `scripts/`: build, reproducibility, agreement of specification and data, page vectors, catalogs.
- `test/` and `simulations/`: the test suites and the persona simulation bench.
- `docs/` and `docs/fr/`: public documentation in English and French, quickstart, overview, scientific foundations, mechanisms catalog (`docs/mechanisms.html` and `docs/mechanisms.md`), trust guide, evidence record, and limits.
- `examples/`: standalone BASE 2.0 folders (`dupont-quotes`, `mountain-hut`, `cabinet-morel`) and universal mountable starter packages (`packs/co-thinking`, `packs/incident-hygiene`) checked by `base check` and `base test`.
- `contrib/`: opt-in isolated modules (`find-bm25f.mjs`, `find-llm.mjs`, `conversation-adapter.mjs`, `studio-cothinker/`, `sync-feedback.mjs`, `counterfactual-diff.mjs`, `ci-impact.mjs`, `attest-relay.mjs`, `import-table.mjs`, `gateway/`).
- `suite/`: normative conformance suite (`MANIFEST`, `vectors.jsonl.gz`, `tools.jsonl`, `nostate.jsonl`, `notvectors.jsonl`).
