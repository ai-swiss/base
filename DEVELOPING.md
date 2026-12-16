# Developing BASE

*Version française: [DEVELOPING.fr.md](DEVELOPING.fr.md)*

## Prerequisites

- Node.js 22.0.0 or newer to run the program (zero npm runtime dependencies). `npm run test:docs` needs Node.js 22.15 or newer.
- Git (for `rev:<revision>` state reads and history provenance).
- Python 3 (required by `npm run test:core`: `test/test-contrib.mjs` checks that the Python twin of `contrib/find-bm25f.mjs` ranks exactly like the JavaScript one, by the integer ranking of the specification, Annex D).
- For the gate (`npm run check:all`), Linux or macOS, the network, and the tools CI installs in its own steps: the rule tools that `node scripts/check-rules.mjs --print-install` lists (`reuse` among them, which `npm run test:docs` also needs), and `osv-scanner` 2.7.0, which the job `rules` of `.github/workflows/ci.yml` installs with `go install`.
- For the browser suite (`npm run test:e2e`), two test tools and one browser, none of which enters the published package:

  ```bash
  npm ci                                                 # playwright-core and axe-core, at the versions of package-lock.json
  npx playwright-core install chromium-headless-shell    # the headless Chromium that playwright-core drives
  ```

  `BASE_E2E_NODE_MODULES` names another `node_modules` folder and `BASE_E2E_CHROMIUM` another browser executable. If the environment sets `PLAYWRIGHT_BROWSERS_PATH` to an empty cache folder, unset it or point it to where `playwright-core` installed the browser (for example `$HOME/Library/Caches/ms-playwright` on macOS). When a piece is missing, the suite stops with exit code `2` and the command to run. A sandbox that forbids starting a browser stops it the same way.

## Common commands

```bash
npm run build            # Compiles data/studio.html, completes data/guide.edits, bundles dist/base.mjs, dist/base-from-1.mjs and dist/SHA256SUMS
npm run build:catalogs   # Writes the portal docs/mechanisms.html, docs/simulations.html, the two catalogs in Markdown and the two CLI reference pages again
npm run check:build      # Writes nothing: names each built file of data/ and docs/ that is not the build of its sources
npm run build:repro      # Builds twice and checks that both builds give the same bytes
npm test                 # npm run test:core, then npm run test:e2e
npm run test:core        # Core, surfaces, converter, Contrib, build scripts, tokens, guide assets, Studio units, probes, workflows (no browser)
npm run test:e2e         # Studio and the other pages in headless Chromium: journeys, sweep of the screens, axe
npm run sim -- --tier 0  # Persona simulation bench (deterministic tier 0)
npm run test:conformance # Normative conformance suite (suite/MANIFEST and all vector files)
npm run test:docs        # Links, anchors, EN/FR pairs, fr-synced, typography, evidence counts, REUSE, package, examples, live snippets
npm run test:studio      # Studio unit tests only
npm run test:contrib     # contrib/ modules only (needs Python 3)
npm run test:surfaces    # Hints, refusals, messages
npm run test:from-1      # Converter of 1.5.3 folders
npm run test:tokens      # Design tokens only
npm run test:build       # Build scripts only
npm run test:probes      # Adversarial probes only
npm run test:simulations # End-to-end workflows only
npm run sim:list         # Lists the persona simulations
npm run checks -- --holds B1.M16  # Plays the checks that hold a statement
npm run checks -- --kind conversation  # Lists the checks that wait for a live model (pending, never played)
npm run checks -- --requires network,privileged --readings  # What the weekly watch plays; appends to data/readings.tsv
npm run check:all        # The gate, in the order below
```

The weekly watch (`.github/workflows/watch.yml`) plays the checks that need a network or a privileged machine, the git version matrix (`test/git-matrix.mjs`, which needs docker) among them; `scripts/real-hosts.mjs` needs the CLIs of the hosts and their login, so it is run by hand and its readings are added to `data/readings.tsv` by hand.

## One command before pushing

```bash
npm run check:all                         # node scripts/gate.mjs: every step, then the receipt of the tree
node scripts/gate.mjs --fast              # the steps without a time limit of their own, on any tree; no receipt
node scripts/gate.mjs --list              # each step, played or left, with why
node scripts/gate.mjs --receipt <commit>  # the receipt of the tree of a commit, or why it has none
node scripts/gate.mjs --fails-before <ref> <test>...  # every step, then the proof that each test fails before its fix
```

The gate is `scripts/gate.mjs`. It reads its steps from `.github/workflows/ci.yml`: the steps of the jobs `verify` and `rules` that a push to `main` runs, in their order, so that the gate and CI are one list. It leaves the actions of the runner, the steps that install its tools (here, the [prerequisites](#prerequisites)), the steps of a pull request only, and the jobs `windows` and `dco`; `--list` says why for each. It plays each step as the runner of Ubuntu or macOS does, with bash, `CI=true` and a private home, and stops at the first that fails.

On a clean working tree, once every step has passed, the gate writes a receipt named by the tree of the commit (`git write-tree`) into the git directory: `base-gate/<tree>.json` under `git rev-parse --git-common-dir`. A dirty tree is refused before any step, and a tree that a step changed gets no receipt. **No commit is a candidate without the receipt of its tree:** `node scripts/gate.mjs --receipt <commit>` prints it, or says why none holds.

A commit that fixes a defect names the tests that prove the fix: `node scripts/gate.mjs --fails-before <ref> <test>...` plays every step, then `scripts/fails-before.mjs`, which plays each test named on this tree and against `src/`, `ui/`, `contrib/` and `dist/` of `<ref>`, the commit before the fix. Each test must pass here and fail there, and each case it adds must print its PASS line here and none there; otherwise there is no receipt. The receipt holds the proof under `fails_before`, and `--receipt` names it.

The steps, in this order:

| Step | Command | What it proves |
| --- | --- | --- |
| 1. Specification and data agree | `node scripts/extract-data.mjs --check` | Writes nothing; names each file of `data/` that differs from `specs/program.md` or from `suite/`, and stops with exit code `1`. |
| 2. Built files | `npm run check:build` | Writes nothing. `node ui/studio/build.mjs --check` compares `data/studio.html` and the four tables of messages in `data/` with the build of `ui/studio/`; `node scripts/build-catalogs.mjs --check` compares `docs/mechanisms.md`, `docs/mechanisms.html`, `docs/simulations.md`, `docs/simulations.html`, `docs/cli-reference.md` and `docs/fr/reference-cli.md` with the build of their sources. Each file that differs is named. CI runs it. |
| 3. Reproducible build | `npm run build:repro -- --check-committed` | Two consecutive builds of `data/studio.html`, `data/guide.edits`, `dist/base.mjs`, `dist/base-from-1.mjs`, `dist/SHA256SUMS` and the pages of step 2 match byte for byte, and match the committed files. |
| 4. Tests | `npm run test:core` | All 13 operations, MCP stdio and HTTP Studio, the surfaces suite, the converter suite, Contrib JS/Python parity tests, the build scripts, the design tokens, the guide assets, Studio unit tests (including the `data-el` register of `ui/studio/test/elements.tsv` against the source), the probes, the workflow simulations, the property tests and the legal checks: the four rows below (exact counts in [docs/evidence.md](docs/evidence.md)). |
| | `npm run test:probes` | Adversarial and invariant probes covering refusals `R01` to `R07`, the 11-point effect lattice, path/symlink and `Ignore:` confinement, Run Store blob hash verification, cross-origin `Link` protection, TOCTOU lock re-verification, 1-hop rule-cited tables, live `find` ranking, and HTTP security. |
| | `npm run test:simulations` | End-to-end user & agent journeys across MCP stdio, MCP HTTP, pure CLI, brownfield document adoption, proposition & decision sheets, several folders with `serve --folders`, packages, evaluation by the bench (`scripts/bench.mjs --play`), end-user lock-down, `prog.mjs` work ledger, and tracker sync. |
| | `npm run test:properties` | Seeded property tests with fixed seeds: the reader and the parsers of the side store are total, the witness is injective and does not depend on order, an edit changes only its place, the finder orders totally; then `test/property-reader.mjs` reads 20,000 seeded folders with the reader of `src/core/m/`. |
| | `npm run check:legal` | Writes nothing. `scripts/check-legal.mjs` holds the licence texts of `LICENSES/` to the published ones, the licences of the standard and of the two suites to `LICENSING.md`, one licence per set of bytes, and the points that `NOTICE`, `LICENSING`, `TRADEMARKS`, `GOVERNANCE` and `CONTRIBUTING` must say. |
| 5. Browser | `npm run test:e2e` | Studio in headless Chromium: the journeys of `test/e2e/journeys/`, then every state of `test/e2e/states.mjs` (Studio, the portal, the two sheets of the guide, the co-thinker panel) at each width, theme and language of its matrix, some with a control under keyboard focus or the text at 200 %, with axe-core and the invariants of `test/e2e/lib/invariants.mjs` after every step. The portal, the two sheets and the panel also have their own journeys. `-- --capture <dir>` keeps a capture of each screen of the states and writes `index.json` beside them, each capture with its state and its axes (schema `test/e2e/captures.schema.json`). |
| 6. Persona simulations | `npm run sim -- --tier 0` | Canonical persona scenarios across user archetypes (`simulations/catalog.json`). With `--out <dir>`, each protocol walk written in the bench writes a `base.run-store.v1` entry; workflow-backed runs write none. |
| 7. Conformance | `npm run test:conformance` | `suite/MANIFEST` integrity and counts, every format vector (with every page vector held to the one page function of the reader, `src/core/m/`), tool vector, invalid-state vector, non-UTF-8 name replacement, and malformed-line refusal in `suite/`. |
| 8. Documentation | `npm run test:docs` | Runnable examples, internal links, anchors, EN/FR pairs, `fr-synced`, typography hygiene, the counts of the evidence record, REUSE coverage, the list of the npm package, and live doc snippets. |
| 9. Rules | `npm run check:rules` | The rules of the code hold their ceilings (`rules/ceilings.json`), with the tools of `rules/tools.json`; a missing tool stops the run with exit code `2` and its install command. |
| 10. Known vulnerabilities (npm) | `npm audit --audit-level=low` | No advisory of the npm registry, at any level, for a package of `package-lock.json`. It needs the network. |
| 11. Known vulnerabilities (OSV) | `osv-scanner scan source --lockfile package-lock.json` | No known vulnerability of the OSV database for `package-lock.json`. It needs `osv-scanner` and the network. |

## Sources and generated files

Edit the source and run the command that writes the generated file; never edit a generated file by hand. A row whose source is the file itself names a file written by hand that the generated files read.

| Generated | Source | Command |
| --- | --- | --- |
| `data/studio.html`, `data/messages-studio.*.tsv` | `ui/studio/`, `ui/tokens/` | `npm run build` |
| `data/guide.edits`: one line per page of the guide, then one per release asset | `assets/guide/pages/` (one file per page, in the order of `GUIDE_PAGE_PATHS` in `scripts/guide-change.mjs`), and the three release assets of that folder | `npm run build` |
| The block of tokens between its two markers in `assets/guide/pages/start/propose-adoption/proposition.html`, `assets/guide/pages/work/create-a-decision-sheet/render-decision-sheet.mjs` and `contrib/studio-cothinker/panel.html` | `ui/tokens/` | `node ui/tokens/build-tokens.mjs --write <file>` |
| `dist/base.mjs`, `dist/base-from-1.mjs`, `dist/SHA256SUMS` | `src/`, `data/` | `npm run build` |
| Annex C of `specs/program.md` (C.2 to C.5, C.7 to C.9 and the digests of C.1) | `data/operations.tsv`, `data/refusals.tsv`, `data/messages-en.tsv`, `data/help.en.txt` and the kernel tables | `node scripts/extract-data.mjs --from-data`; `--check` also holds the registers to their rules, the French table to the English one, and the rows in force of `data/operations.tsv` and `data/options.tsv` to `src/ops/table.mjs` |
| `data/kinds.tsv`, `data/lines.tsv`, `data/next.tsv`, `data/operations.tsv`, `data/options.tsv`, `data/refusals.tsv`, `data/sfold.tsv`, and `suite-interface/MANIFEST` | `suite-interface/` | `node scripts/extract-data.mjs` |
| `data/MANIFEST`, `data/codes.tsv` and the tables of the reader (`data/casefold.txt`, `data/chars.txt` and the others that `SUITE_COPIES` of `scripts/extract-data.mjs` names) | `suite/` | `node scripts/extract-data.mjs` |
| Annex B, 8.2 and 8.3 of `specs/program.md` | `assets/guide/pages/`, `data/kernel.*.en.md`, `data/kernels.tsv` | `npm run build`, then `node scripts/extract-data.mjs --from-data` |
| The column `level` of `data/statements.tsv` | the other columns of `data/statements.tsv`, written by hand, and `data/checks.json`, which says which checks hold each statement | `npm run build` (through `scripts/build-checks.mjs`); `npm run check:build` holds it |
| `test/checks/case-data.json`: the data a case of `test/needs.mjs` reads | itself, written by hand | none |
| `simulations/conversations.json`: the checks that need a live model, reported pending | itself, written by hand | none |
| `data/readings.tsv`, one reading per line, tied to a digest; appended, never rewritten | the runs of `test/bench/replay-find.mjs --log` and `test/checks.mjs --readings` | those two runners append to it |
| The column `verdict` of `data/kernels.tsv`, the columns `status` and `evidence` of `data/platforms.tsv` | `data/readings.tsv` | `node scripts/build-readings.mjs`; `npm run check:build` holds them with `--check` |
| `data/checks.json` | `test/checks/`, and the suites, journeys and simulations that declare checks | `npm run build` |
| The table of harness files of `START-HERE.md` and `START-HERE.fr.md` | `suite-interface/harness-files.tsv` (the files), `data/harnesses.tsv` (the text `connect` proposes) | `npm run build:catalogs` (`node scripts/harness-table.mjs`); `npm run check:build` holds it |
| The vectors of `suite/`, their pages included | `test/oracle/draft-1/`, `src/core/m/` | `node scripts/suite/generate.mjs` |
| `docs/mechanisms.md`, `docs/mechanisms.html`, `docs/simulations.md`, `docs/simulations.html`, `docs/cli-reference.md`, `docs/fr/reference-cli.md` | `docs/mechanisms.json`, `docs/mechanisms.fr.json`, `simulations/catalog.json`, `simulations/catalog.fr.json`, `scripts/portal-client.js`, `scripts/portal.css`, `scripts/portal-strings.json`, `ui/tokens/`, `ui/studio/src/markdown.js`, `docs/public/assets/logo-ai-swiss-80.png`, `docs/public/assets/logo-ai-swiss-white-80.png`, `docs/*.md`, `docs/fr/*.md`, `base help` | `npm run build:catalogs` |

## Working discipline

1. **Files describe the current state; the changelog (`CHANGELOG.md`, `CHANGELOG.fr.md`) carries history.** Keep docs and code timeless. Never clutter public docs with historical comparisons.
2. **Numbers are measured, never invented.** Every figure quoted in `docs/evidence.md` or public pages must come from a reproducible run with its exact denominator, and every public claim comes with its limit.
3. **Specifications and code move together.** A change to `src/`, `data/` or `ui/` that changes what the program prints changes `specs/` in the same contribution.
4. **Never commit secrets, private working notes, or `.temp/` artifacts.**
5. **The kernels have a word budget.** `scripts/extract-data.mjs` holds a ceiling for each `data/kernel.<variant>.en.md` (`KERNEL_WORDS_MAX`) and refuses, by name, a kernel above it or a variant without one, in `--check` and `--from-data`, so in `npm run check:all`. A word added to a kernel is paid by a word removed from the same kernel. A correction goes first to a guide page, the help, a message or a check; a ceiling is raised only in that file, on purpose, with the conversation that proves the words are needed.
6. **A comment states an invariant or a reason.** It says what must stay true or why the code is as it is, in words that stand alone. It tells no history (what the code was, which change brought it) and cites no section number without saying what the section holds.
7. **Every page draws with the shared tokens.** Colours, sizes, weights, radii and durations come from `ui/tokens/tokens.css`, in both themes; a style sheet of Studio (`ui/studio/src/styles/`, one cascade layer per file) writes no colour, height or text size of its own and no `!important`. `npm run test:tokens` and `npm run test:studio` refuse a value written outside the tokens. A page that carries the tokens is declared in `ui/tokens/surfaces/`.
8. **A check fails aloud.** A test or a build check that cannot do its work stops with a sentence that names the file and the command to run. None skips in silence, and none falls back to another path without saying so.
9. **A suite never touches the folders of the person who runs it.** Every script of `test/`, `simulations/` and `scripts/` that starts the program runs it under a home of its own run (`usePrivateHome` of `scripts/lib/private-home.mjs`, which `test/lib/harness.mjs` calls when it is imported): the user record (`met.jsonl`), the allowance file and the cache of the program are folders of that run, removed when it ends. `runChildSuite`, which `npm run test:core` runs every suite with, and `npm run checks` start each suite with these folders on a sentinel and fail a suite that writes there, naming the paths; `node test/home-guard.mjs <script> [<argument>...]` does the same for any script. Neither passes on where the person's home is. docker keeps its own configuration there (`~/.docker`, whose context names the engine): `npm run checks` gives it, as `DOCKER_CONFIG`, to the checks that need the network alone (the git matrix), and `test/git-matrix.mjs` run by hand reads it in the home it started with.
