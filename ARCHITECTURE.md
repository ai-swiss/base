# Architecture

*Version française: [ARCHITECTURE.fr.md](ARCHITECTURE.fr.md)*

BASE 2.0 is deliberately minimal: a pure format reader, operations declared in one table (`src/ops/table.mjs`) that the command line, the server and Studio all read, a single-file runtime bundle (`dist/base.mjs`) with zero external runtime dependencies, a self-contained local BASE Studio, and isolated opt-in extensions under `contrib/`.

## Design invariants

Every change to the codebase must preserve these invariants:

1. **Specification authority.** `specs/format.md` and `specs/program.md` are the single normative truth. The program does nothing that they do not say: no hidden heuristic, undocumented flag, or silent fallback.
2. **One pure reader of the state.** Every operation reads the same canonical facts, which the reader of `src/core/m/` computes in four stages (bytes and Unicode; grammar and tables; links, scopes and packages; delivery and records). For any given folder state (`disk`, `dir:<path>`, `rev:<git>`, `facts:<file>`), the reader produces bit-identical facts, tree hashes, semantic tree hashes, and view pages.
3. **Instruction and mechanism kept apart.** `AGENTS.md` and `SKILL.md` files carry instructions; every other file is information. Checked tables, delivery of rules, write witnesses, and the `Effect:` lattice are computed by the program.
4. **Fail-closed safety boundaries.**
   - Read-only by default in `base serve` (`--write` required to expose `keep` and `undo`, `--run` and an allowance file, `--allowances <file>`, required to run tools).
   - Two-phase atomic writes (`src/ops/change.mjs`, `src/ops/keep.mjs`, `src/core/consent.mjs`, `src/core/lock.mjs`): `change` previews and prints a witness `v3:...`; `keep <witness>` checks the state again under the lock of the folder (`.base/kept.lock`, made with `O_EXCL`), refuses a stale state (`R05`), writes the files with `fsync` and places them by hard link and atomic rename; a writing call stopped half way is finished by the next one.
   - Strict path and symlink confinement inside the BASE root, on every ancestor and on `Ignore:` paths; output paths (the file of `serve --export`, the Run Store of `node scripts/bench.mjs --out`) cannot write inside the BASE state tree.
   - HTTP server binds exclusively to `127.0.0.1` with origin checks. Every request it answers carries a per-session Bearer token, except two: the page itself (`GET /`) and the extension pages (`GET /ext/<id>/`) hold nothing of the folder and need none.
5. **Zero runtime dependencies.** `dist/base.mjs` runs on plain Node.js 22+ with all static data (`data/MANIFEST`, the Unicode tables of the suite, kernels, messages, `guide.edits`, and compiled `studio.html`) embedded directly into the single bundle.
6. **Self-contained local workshop.** BASE Studio (`ui/studio/`, compiled to `data/studio.html`) is one HTML file with no dependency and no external URL (its text font, Inter, is embedded), served on `127.0.0.1` with a Bearer token and a same-origin `/docs` reader, or written to a file with `serve --export`.
7. **Reproducible builds.** `npm run build:repro` builds the repository twice, in two fresh copies, and compares the bytes of every file: the generated files that `BUILT` of `scripts/verify-reproducible.mjs` lists (`data/studio.html`, `data/guide.edits` and the pages of `npm run build:catalogs`), the bundles that `scripts/bundle.mjs` reports (`dist/base.mjs`, `dist/base-from-1.mjs`) and `dist/SHA256SUMS`.

## Code map

```text
base/
  specs/
    format.md          Normative Format Standard (stages 1 to 4, findings E101..E341 and N401..N429)
    program.md         Normative Reference Program (the operations, CLI, MCP, Studio, R01..R09)
  src/
    core/                  What every operation shares, one job per file
      m/                   The pure reader of the format and its one page function (program.mjs: as the program uses it)
      facts.mjs            The facts of a state as the program uses them: parsed, indexed, hashed
      views.mjs            The pages-3 pages of a state, by the one page function of the reader
      sources.mjs, git.mjs A state from its reference (disk, dir:, rev:, facts:), the root of a call, the calls of git
      envelope.mjs         The envelope of every answer and its refusals; text-form.mjs prints it as text
      messages.mjs, hints.mjs
                           The tables of messages and their filling; the nearest word, the 1.x commands
      witness.mjs, lock.mjs, consent.mjs
                           The witnesses (v3: of a change, r3: of a run), the lock of a root, the steps of keep and undo
      effect.mjs, tool-script.mjs, subprocess.mjs, run-store.mjs
                           Effects and grants, the run of a tool, child processes, the Run Store
      config.mjs, data.mjs, version.mjs
                           The configuration, the data files the program carries (operations.tsv among them), the
                           version numbers and the claim of conformance
      addresses.mjs, paths.mjs, header.mjs, diff.mjs, find-shape.mjs, text.mjs, hash.mjs, order.mjs,
      collections.mjs      Small shared pieces (addresses, path guards, file header, line diff, UTF-8, SHA-256, byte order)
    ops/                   The operations, one file each: facts, at, find, why, check, change, keep, undo, start,
                           connect, allow, run, test. The parts of the larger ones sit in a folder of their name:
      table.mjs            The one table of the operations: the arguments and options of each, declared once, and
                           the tools of the server. It imports nothing; cli.mjs, server/tools.mjs, Studio (through
                           ui/studio/build.mjs) and scripts/extract-data.mjs (against data/operations.tsv and data/options.tsv)
                           read it
      index.mjs            The call of each operation, read by cli.mjs and by server/core.mjs alike
      apply/               The change and its plan, the state before and after, the confirmation with a witness,
                           the references that follow a move, and edits/<word>.mjs, one file per edit
      at/, find/, check/, test/
    server/                MCP server: tools.mjs (the tools), core.mjs (one call in, one envelope out; protocol
                           versions), stdio.mjs, http.mjs (Studio, headers, token, /ext-call), export.mjs (--export)
    cli.mjs                CLI entrypoint: reads the words of a call, then hands it to one handler: help, version,
                           data, serve, or the operation
    base-from-1.mjs        Entry of the standalone converter of 1.5.3 folders into BASE 2.0 folders
    from-1/                The converter: the folder read and the folder written, the 1.5.3 header, the plan,
                           what each kind of file becomes (carry.mjs), tools, texts, questions
  ui/
    tokens/                Design tokens shared by every page of the project: tokens.css (light and dark), base.css,
                           the Inter text font (fonts/, OFL-1.1), build-tokens.mjs, contrast.mjs, and surfaces/
                           (one descriptor per page that carries the tokens)
    studio/                BASE Studio, built into data/studio.html
      src/                 main.js (entry), state.js, render.js (regions), shell.js, navigation.js, write.js (the
                           one way the page writes), rpc.js (the one place that sends a request), and their helpers:
                           dom.js (the DOM builder), text.js (UTF-8, byte order, dates), sha256.js, cli-command.js
                           (the base command of a call, from the table of the operations that build.mjs embeds)
        screens/           One job per module: folder*.js, page0.js, thing*.js, try*.js, runs*.js, change*.js, docs.js
        components/        One module per shared component: dialog, confirm sheet, document diff, palette, toast, ...
        styles/            shell.css, controls.css, components.css, screens.css: one cascade layer each
      messages-studio.en.tsv, messages-studio.fr.tsv, messages-studio.de.tsv, messages-studio.it.tsv
                           The four tables of messages of the page
      build.mjs            Deterministic build -> data/studio.html and the four tables in data/ (ui/studio/build.mjs --check writes nothing)
      test/elements.tsv    Register of the data-el identifiers of the page
  data/                    The data files the program carries: copies of suite/ and suite-interface/ (codes.tsv,
                           operations.tsv, refusals.tsv among them), one table of messages per language (messages-en.tsv,
                           messages-fr.tsv, messages-de.tsv, messages-it.tsv), kernels, guide.edits, studio.html; the source of Annex C of specs/program.md
  dist/                    base.mjs (the single-file program), base-from-1.mjs (the converter) and SHA256SUMS
  assets/guide/pages/      The guide, shipped as a BASE folder that base version names: its pages, one file each, and
                           its three release assets beside the pages that link them; the source of data/guide.edits and
                           of Annex B
  contrib/                 Isolated opt-in modules (find-bm25f.mjs, find-llm.mjs, conversation-adapter.mjs,
                           studio-cothinker/, sync-feedback.mjs, counterfactual-diff.mjs, ci-impact.mjs,
                           attest-relay.mjs, import-table.mjs, gateway/) and lib/, what they share
  suite/                   Normative conformance suite: MANIFEST lists its files, among them vectors.jsonl.gz, tools.jsonl,
                           nostate.jsonl, notvectors.jsonl, the grammar of Annex A, the Unicode tables, codes, names, messages
  suite-interface/         The registers of the interface (operations, options, refusals, next: ids, lines of an answer,
                           kinds, sfold), hashed in its MANIFEST and copied byte for byte into data/
  examples/                Runnable, verified BASE 2.0 folders (dupont-quotes, mountain-hut, cabinet-morel, packs/co-thinking, packs/incident-hygiene)
  docs/                    Public documentation in English and French (docs/fr/), reference portal, generated CLI reference
    mechanisms.json        Mechanism catalog, the source of docs/mechanisms.md and docs/mechanisms.html
    mechanisms.fr.json     French text of the mechanism catalog
    mechanisms.html        The offline reference portal, one page: mechanisms, simulations, guides
    simulations.html       A short page that forwards to the simulations view of the portal
  scripts/
    bundle.mjs             Single-file deterministic bundler -> dist/base.mjs, dist/base-from-1.mjs, dist/SHA256SUMS
    inline-modules.mjs     The one module inliner (one closure per module), used by bundle.mjs, ui/studio/build.mjs
                           and build-catalogs.mjs
    guide-change.mjs       The pages of the guide (assets/guide/pages/) and the line format of data/guide.edits,
                           shared by bundle.mjs and extract-data.mjs
    verify-reproducible.mjs Byte-for-byte reproducibility verifier
    extract-data.mjs       Copies suite/ and suite-interface/ into data/, writes Annex C of specs/program.md from data/
                           (scripts/extract-data.mjs --from-data), and holds the registers to their rules (with --check)
    suite/                 The generator of the suite (generate.mjs), which writes suite/ again, its pages included
    build-catalogs.mjs     The portal docs/mechanisms.html, the forwarding page docs/simulations.html, docs/mechanisms.md,
                           docs/simulations.md and the CLI reference pages, from their sources (scripts/build-catalogs.mjs --check)
    portal-client.js, portal.css, portal-strings.json
                           Browser script, stylesheet and interface strings of the portal, embedded by build-catalogs.mjs
  simulations/
    catalog.json           Persona simulation catalog
    catalog.fr.json        French text of the simulation catalog
    run.mjs                The simulation bench
  test/
    test-all.mjs           Orchestrator of npm run test:core: its own groups, then each suite below as a child
    probes.mjs             Adversarial, security, concurrency, effect-lattice, and scale probes
    simulations.mjs        Live end-to-end user & agent workflow simulations
    test-surfaces.mjs      Surfaces suite: hints, refusals and their arguments, outputs, tables of messages, on the command line and the server
    test-from-1.mjs        Converter suite against the 1.5.3 fixtures (test/fixtures/folders-1.5.3.json)
    test-contrib.mjs       JS + Python parity and security tests for contrib modules (annex-d.py is the Python build)
    test-build-scripts.mjs The module inliner, the check modes of the build scripts, the encoding of guide.edits
    test-tokens.mjs        Design tokens: contrast in both themes, deterministic output, every page on the shared tokens
    test-guide-assets.mjs  The three release assets of the guide
    test-studio-units.mjs  Studio unit tests: the data-el register against the source, the message tables, the modules and components run in Node
    e2e/                   Browser suite (npm run test:e2e), in headless Chromium
      run.mjs              Plays the journeys, then sweeps the screens of states.mjs at every width, theme and language
      journeys/            The journeys, listed in index.mjs (a file may hold several): Studio, then the portal, the two
                           sheets and the panel; flow.mjs is what the guided flows share
      fixtures.mjs, states.mjs, lib/
                           The fixture folders, the states of the sweep, and the browser, server and invariant helpers
    lib/                   The one harness of the suites (harness.mjs), a small DOM for Node, CSS and font readers
    run-conformance.mjs    Normative conformance suite runner (suite/MANIFEST and all vector files)
    verify-docs.mjs        Repository-wide link, typography, EN/FR pair, evidence count, REUSE, package, example and live snippet verifier
  LICENSES/                The text of each licence that REUSE.toml names
  REUSE.toml               The licence and copyright of every file
  .github/                 The workflows of CI and of a release, the forms of an issue and of a pull request,
                           CODEOWNERS and the Dependabot settings
```

## Dependencies

The imports point one way, from the surfaces down to the reader:

- `src/core/` imports only `src/core/` and the built-in modules of Node.js.
- `src/ops/` imports `src/core/` and itself; `src/ops/table.mjs` imports nothing.
- `src/server/` and `src/cli.mjs` import `src/ops/` and `src/core/`; the server never imports `src/cli.mjs`.
- `src/from-1/` and `src/base-from-1.mjs` import `src/core/` only.
- `ui/studio/src/` imports only `ui/studio/src/`: what the page needs of the program (its messages, the table of the operations) is embedded by `ui/studio/build.mjs`.

`.dependency-cruiser.cjs` writes these as rules, and `npm run check:rules` counts their violations (`layering`): none in `src/`.

## Extension boundary

Core `dist/base.mjs` never holds API keys, never calls an LLM, and never imports third-party packages. Optional capabilities that talk to models or external gateways live strictly outside core under `contrib/` and communicate over documented JSON/HTTP seams (`--finding`, the bench's `node scripts/bench.mjs --play`, `/ext-call`). A Git pre-commit hook that runs `base check` is described in the guide.
