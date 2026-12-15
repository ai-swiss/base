---
track: science
audience: "auditors, researchers, engineers"
role: audit-record
next: "docs/limits.md, docs/conformance.md"
---
# Evidence Record (BASE 2.0)

*Version française: [docs/fr/preuves.md](fr/preuves.md)*

This page records what is verified automatically on BASE `2.0.0` (standard issue `2.0-draft.1`, shipped without a separate formal freeze) by running `npm run check:all`, what the conformance suite itself establishes, and what is **not** claimed.

## 1. Two-pass reproducible build (`npm run build:repro`)

`scripts/verify-reproducible.mjs` runs two consecutive clean builds in the same environment. It compares the SHA-256 digest of each file the two builds write, byte for byte: `data/studio.html`, `data/guide.edits`, `data/checks.json`, `data/statements.tsv`, `data/kernels.tsv`, `data/platforms.tsv`, `dist/base.mjs`, `dist/base-from-1.mjs`, `dist/SHA256SUMS`, `docs/mechanisms.html`, `docs/simulations.html`, `docs/mechanisms.md`, `docs/simulations.md`, `docs/cli-reference.md`, `docs/fr/reference-cli.md`, `docs/evidence.md`, `docs/fr/preuves.md`, `START-HERE.md`, `START-HERE.de.md`, `START-HERE.fr.md` and `START-HERE.it.md`. Under `--check-committed` it also compares them with the files committed to Git. This list is the one the script holds; every other page that names the reproducible files links here. Cross-OS and cross-Node reproducibility is verified when GitHub Actions CI runs `.github/workflows/ci.yml` on Ubuntu (Node 22, Node 24) and macOS (Node 22).

The current release digest is recorded directly in `dist/SHA256SUMS` and checked on every build.

## 2. Automated verification pyramid (`npm run check:all`)

| Layer | Command | Scope verified locally |
| --- | --- | --- |
| Specification and data agree | `node scripts/extract-data.mjs --check` | Writes nothing. The files that `data/` copies from `suite/` and from the registers of `suite-interface/` (each `MANIFEST` included) are byte for byte their sources; the tables, help and digests of Annex C, the kernels and the guide pages of Annex B in `specs/program.md` are what `--from-data` writes from `data/` and the guide; the registers keep their rules (the refusal registry is closed, every English message has its French row, every `next:` id has its sentence). Each file that differs is named and the run stops with exit code `1`. |
| Built files are the build of their sources | `npm run check:build` | Writes nothing. `data/studio.html` and the four tables of messages beside it are the build of `ui/studio/`. `docs/mechanisms.md`, `docs/simulations.md`, `docs/cli-reference.md`, `docs/fr/reference-cli.md` and the offline reference portal `docs/mechanisms.html` are the build of their JSON and Markdown sources and of `dist/base.mjs help`. The portal is one page: it holds the catalog (32 mechanisms in 6 pillars), the 30 persona simulations and the guides in English and French. `docs/simulations.html` is a short page that forwards to it. Each file that differs is named and the run stops with exit code `1`. |
| Reproducible build | `npm run build:repro` | Two consecutive builds produce identical SHA-256 digests for the files listed in [section 1](#1-two-pass-reproducible-build-npm-run-buildrepro). |
| Core, Contrib & Studio units | `npm run test:core` | `test/test-all.mjs` runs 149 test groups, one line each in the list under this table. |
| Studio and the other pages in a browser | `npm run test:e2e` | 49 Studio journeys in headless Chromium (Playwright), at 390, 1024, 1280 and 1440 px wide, in light and dark, in English and French, axe-core WCAG 2.2 A and AA with zero violations, the 238 `data-el` identifiers of the register all drawn. 4 more journeys play the pages that are not Studio: the reference portal, the proposition sheet, the decision sheet and the co-thinker panel. |
| Adversarial & security probes | `npm run test:probes` | 27 probes (`P01` to `P27`): `R01` to `R07`, 11-point effect lattice, atomic rollback & lock TOCTOU, symlink & `Ignore:` escape refusals (`P21`), `runs` blob symlink & SHA-256 verification (`P22`), `R03` findings & on-demand guide pages read without installing them (`P23`), 1-hop Rule-cited table delivery & live `find` (`P24`), case-only `move` preservation (`P25`), dangling-symlink output confinement (`P26`), 60-digit BigInt fixed-point decimal and unit `Ranges:` evaluation (`P27`), 500-object scale benchmark. The refusals `R08` (a module failed) and `R09` (a defect of the program) are exercised by the surfaces suite, `test/test-surfaces.mjs`. |
| End-to-end workflows | `npm run test:simulations` | 16 deterministic CLI, MCP stdio, HTTP Studio, multi-root, Co-thinker, Run Store, work-ledger, and tracker-sync workflows (`W1` to `W16`). |
| Persona simulation bench (Tier 0) | `npm run sim -- --tier 0` | 30 scenarios (`SIM-01` to `SIM-30`) across 6 archetypes: 15 exercise the underlying `W*` end-to-end workflows (`test/simulations.mjs`) and 14 execute protocol walks written in the bench itself; the simulation that carries `no_tier0` in the catalog asserts nothing on this bench and is decided in conversation alone, by its scenes. With `--out <dir>`, each of the 14 walks writes a `base.run-store.v1` entry; the 15 workflows write none. |
| Normative conformance suite | `npm run test:conformance` | `suite/MANIFEST` SHA-256 verification (22 files), `15,047/15,047` format vectors (including `2,717/2,717` byte-identical view page vectors), `111/111` tool vectors (`fits`/`cellForm`), `100/100` invalid-state vectors (`noState`), `23/23` non-UTF-8 entry name replacements (`names.tsv`), and `85/85` malformed line refusals (`notvectors.jsonl`). |
| Documentation & licensing | `npm run test:docs` | `test/verify-docs.mjs` runs the checks listed under this table, grouped by what they hold. |
| Repository rules and ceilings | `npm run check:rules` | `scripts/check-rules.mjs` holds each count of `rules/ceilings.json` (type errors, lint findings, complexity, duplication, layering, dead code, suppressions and licence coverage among them) at or below its ceiling. A count never rises, a ceiling that stands above its count fails until it is lowered, and a file the list does not name has a ceiling of zero. A ceiling may stand above zero: the rule is that none goes up. |
| Known advisories and gate receipt | `npm audit --audit-level=low` | `scripts/gate.mjs` checks `package-lock.json` against the npm advisory database and the OSV database, refuses a working tree that is not clean, and writes a receipt bound to the Git tree it ran on (`node scripts/gate.mjs --receipt` prints it). Run for a fix, it also records that each test named failed before the fix. |

### Groups of `npm run test:core`

Inline groups and indexed suites:

1. CLI: `version`, the usage that `base` prints with no word, and the data files embedded in the program (`test/test-all.mjs`).
2. Guide: `start`, then the whole `guide.edits` (46 guide pages + 3 assets = 49 entries), whose 46 pages are 41 Markdown pages and 5 JSON templates, then `check` and the selftest of `prog.mjs` (`test/test-all.mjs`).
3. Read and write operations: `facts`, `at`, `find`, `why`, `change --from`, `check`, `test`, and the edits `row`, `set`, `move` and `record` (`test/test-all.mjs`).
4. Live Git package fetch and `check --behind` (`test/test-all.mjs`).
5. Tools: the refusal `R06` without an allowance, a run once allowed via `base allow`, and `run` value passing (`test/test-all.mjs`).
6. MCP stdio server: `initialize`, `tools/list`, `tools/call` of `check`, and `R06` on `keep` (`test/test-all.mjs`).
7. HTTP Studio server (`GET /`, `GET /studio-config`, `GET /docs`, `POST /mcp` with its bearer token) and `serve --export` (`test/test-all.mjs`).
8. The probes of `test/probes.mjs`, listed in the row "Adversarial & security probes".
9. The workflows of `test/simulations.mjs`, listed in the row "End-to-end workflows".
10. Interface suite (`test/run-interface.mjs`): every clause of the interface part of the program text is named by a vector of `suite-interface/`, in six families (requests and rows, pairs with print and witness, result forms, the results of `at <part>`, the eight laws, tools), each failing on a seeded defect of the reference program; a vector the program does not pass yet is marked known with its defect entry.
11. Interface suite through the server door (`test/run-interface.mjs --door server`): every vector with a counterpart on the server is played as one `tools/call` of a server started for it and gives the result of the command line, as the two doors of the interface part ask; each family fails on its seeded defect there too, and a vector with no counterpart is skipped with its reason.
12. Promises of the vision (`test/promises.mjs`): each promise played on today's program, the options of its case naming the statement `P.<id>` of `data/statements.tsv` it holds, each known failure counted with its finding.
13. Needs of the redesign (`test/needs.mjs`): every need the redesign touches, held on today's program, the options of each case naming the statements of `data/statements.tsv` it holds; a known failure is counted with its finding, and a need that only a live model can decide is a conversation of `simulations/conversations.json`, reported pending and never counted as a pass.

File suites declared by a `// check:` header (generated between the two markers below by `node scripts/build-evidence-groups.mjs`):

<!-- groups:begin -->
1. Surfaces suite (`test/test-surfaces.mjs`): hints, refusals, row answers, grants, messages, specification and data in agreement.
2. Converter suite (`test/test-from-1.mjs`): the two 1.5.3 folders worked through in the specification ("Coming from the last public release"), the old `CLAUDE.md`, carried texts that still name `.ai/`, the refusals of the converter with the hint for a workspace (`base.workspace.json`), a bundle with no dependency.
3. 64 Contrib tests (`test/test-contrib.mjs`): JS and Python parity, counterfactual diff, CI impact, cryptographic attestation relay, and the Studio co-thinker backend.
4. Build-script tests (`test/test-build-scripts.mjs`): one module inliner, the `--check` modes.
5. Design-token tests (`test/test-tokens.mjs`): contrast of every pair in both themes, deterministic output.
6. 35 guide asset tests (`test/test-guide-assets.mjs`: refusals and selftest count of the ledger runner, decision sheet renderer, digest of the sheets, the page files of the guide and their build, the ledger templates against the runner).
7. 121 Studio unit tests (`test/test-studio-units.mjs`: the register of the 238 `data-el` identifiers against the source, EN/FR TSV parity, zero external URLs, the modules and components of the page run in Node).
8. Release-chain tests (`test/cases/release-chain.mjs`): the steps of the workflows run against a stand-in `gh`.
9. Hut deposit tests (`test/cases/examples-hut-deposit.mjs`): the deposit rate lives only in the checked table and the tool reads it.
10. Example tool tests (`test/cases/examples-tools.mjs`): every example script follows the table it computes.
11. Containment tests (`test/cases/paths-containment.mjs`): every write of the program and the converter stays inside its root, and the attacks of the review are refused.
12. Byte-order tests (`test/cases/format-byte-order.mjs`): digests, sorts and range searches follow the order of UTF-8 bytes.
13. Facts input tests (`test/cases/format-facts-input.mjs`): a facts text is read as bytes, and its parts must form a tree rooted at `.`.
14. Line difference tests (`test/cases/format-line-difference.mjs`): bounded memory, the same output as the stated algorithm.
15. Annex A tests (`test/cases/format-grammar.mjs`): every line the reader accepts in the vectors matches the grammar.
16. Oracle tests (`test/cases/format-oracle.mjs`): no byte of `test/oracle/cp5/` changes, the oracle reads every vector of the suite as `src/core/m.mjs` does, and the byte order fix, its one known difference from the earlier reader, holds.
17. Tests of the new reference reader (`test/test-m.mjs`): the reader of `src/core/m/`, built beside the current reader, on its own cases, the strata of the Datalog annex, the properties of strata, carried text and normalisation, and a seeded sample of the evidence that carried text never changes delivery (`test/t12/`).
18. Tests of the suite generator (`test/test-suite-gen.mjs`): each conservation law against the earlier reader catches a seeded reader defect, a vector removed without its retirement line fails the manifest, and the YAML differential fails on a header that two processors read differently.
19. Simulation bench tests (`test/test-simulation-bench.mjs`): no vendor key goes to another host, `--failed` converges, the run store index.
20. Scene library tests (`test/cases/scenes-build.mjs`): every scene of `simulations/scenes/` is of its form and names statements, grading checks and simulations that exist, and its folder builds through the public write path, in the state its start names and with the digest of `folders.tsv`.
21. Conversation readings tests (`test/cases/scenes-readings.mjs`): the rule checks of a played conversation graded with node alone, and a folder of graded records read into the readings of its conversation checks and of its kernel.
22. Studio race tests (`test/cases/studio-races.mjs`): a late answer never lands on another folder, refusals are shown, plurals follow the count.
23. Test library tests (`test/cases/instrument-test-libs.mjs`): the fake document, the lexer, the font reader, the readers of the page checks, the names of entries.
24. Browser-suite harness tests without a browser (`test/cases/instrument-e2e-harness.mjs`): waits, register, fixture calls, closes, journey list, restore, bar faults, file names.
25. Studio Folder tests (`test/cases/studio-folder-screens.mjs`): the terms of the register, the French sentences, the look rules.
26. Studio Thing, Try and Change tests (`test/cases/studio-thing-try-change-screens.mjs`).
27. Studio Runs and Docs tests (`test/cases/studio-runs-docs-screens.mjs`).
28. Index of checks tests (`test/test-checks.mjs`): the axes judged, the statements held, the levels computed.
29. Runner of checks tests (`test/test-checks-runner.mjs`): the selections, the known failures, the filters of the runners, the guards of the scripts.
30. Readings tests (`test/test-checks-readings.mjs`): the watch and its readings, the git matrix and its wrapper.
31. Honest gate tests (`test/cases/instrument-honest-gates.mjs`): the harness, the lexer, the open vectors, the DCO step, Annex D under an older Python and a file of `test/cases/` that no runner plays each fail when they should.
32. Private home tests (`test/cases/instrument-private-home.mjs`): the guard names a file written in the person's home, configuration or cache folder; `runChildSuite` and the runner of the checks fail a suite that writes there; every entry point that starts the program runs under a home of its own.
33. Operations sweep tests (`test/cases/operations.mjs`): `at`, the remarks of `check`, the words of `find`, `check --packages --behind`, the counts of played examples of finding and the history of `why`.
34. GitHub file tests (`test/cases/ci-github-files.mjs`): every job has a time limit, the secret scan fails closed, secret files are ignored, the issue forms.
35. Gate tests (`test/cases/gate.mjs`): the gate plays the steps of ci.yml in its order, a step added there is played, a dirty tree, a failing step or a step that changes the tree gets no receipt, a receipt of another tree does not count, and --fails-before gives a receipt only where each test named fails against the code before its fix.
36. Server sweep tests (`test/cases/server-hardening.mjs`): notifications with an id, extension pages, a body past the size limit, errors on stderr.
37. A long-lived server answers as a fresh one (`test/cases/server-fresh-state.mjs`): when an input of the state in force moves (a ref under reftable or a symbolic ref, a harness file, the side store, a nested `.gitattributes`, the git configuration), the next answer is the one a new process gives, and the server keeps no state in force between calls.
38. Core sweep tests (`test/cases/core-modules.mjs`): the minors of the core modules, each case failing on the code before its fix.
39. Strict JSON tests (`test/cases/strict-json.mjs`): every JSON text the program reads from outside the call goes through the one strict reader, which refuses a key twice, a nesting too deep, a lone surrogate and a text too large, at each place that reads one.
40. Agreed-state tests (`test/cases/agreed-state.mjs`): the git and plain bindings, the chain of agreed states, the side store, `kept.lock`, the user record and the closed table of git calls.
41. Model checker of the layer under consent (`test/cases/consent-model.mjs`): every interleaving and crash point of the writers within its bounds, the three scenarios of the verification included; no enumeration capped.
42. The write path under consent, as the last review left it (`test/cases/consent-write-path.mjs`): `undo` and `undo --drop` wait for `kept.lock`, a fault after the commit says which paths were not placed, a concurrent finish never places old bytes over a keep in progress, and no lock or temporary file is left behind.
43. Crash tests of the layer under consent (`test/cases/consent-crash.mjs`): a keep killed by SIGKILL before each of its calls, in each binding, is finished by the next writing call and leaves every named file at the agreed bytes.
44. Consent layer tests (`test/cases/consent-layer.mjs`): keep finishes an interrupted keep first, undo tests before it writes, the return after a tool goes through the placing routine, the undone store keeps every byte the agreed state cannot give back.
45. Git binding tests (`test/cases/git-binding.mjs`): the locks of git wait their time limit then refuse busy, change names commit and not_agree, why calls rev-parse once.
46. Answer form tests (`test/cases/answer-members.mjs`): the members of each answer in the order of the interface text, the state lines and the refusals with their next ids.
47. Lookup tests (`test/cases/lookups-in-force.mjs`): answers on the state in force, `--state in-force`, the block proposed, not in force, and hints.
48. Writing call tests (`test/cases/answer-writes.mjs`): the members of change, keep and undo, and the envelope of a writing call as the call leaves the folder.
49. Run tests (`test/cases/run-answers.mjs`): the order of the tests of run, a run past its time limit as a result, the members of its answer.
50. Decision tests of the release (`test/cases/cross-cutting-rulings.mjs`): the line of `serve --export` counts the texts it holds, the audit lock left standing has its own hint, `fetch` reads the tag in a repository of its own and writes nothing in the holder, `dead-ignore` names the line that can go and the value that covers it, a label in several languages, extension pages framed by the Studio only, a wrong media type refused, an unexpected error as R09 with no argument, lanes that overlap by path segments, calls that name a withdrawn option, the harness table of START-HERE.
51. Find replay tests (`test/cases/find-replay.mjs`): the replay of the bench converts a folder with the witness and stops on a refusal of the converter, an example line with two targets belongs to both ways of working.
52. Blocked keep tests (`test/cases/keep-blocked-paths.mjs`): a path left blocked keeps its intent, every answer says `placing-incomplete`, the replay or the next writing call places it, bytes saved meanwhile stay; the harness file under a dot name in both bindings.
53. Placing routine tests (`test/cases/placing-routine.mjs`): a link that fails while placing puts the old bytes back under their name before anything set aside is removed; where the link back fails too, they stay in `aside/` and every answer says `placing-incomplete`; a keep left blocked, replayed with the same `--edits`, places the agreed bytes with no new yes.
54. Run and at refusal tests (`test/cases/run-at-refusals.mjs`): R01 `form` gives the value as given, R02 `kind` the address alone, the refusals of `run` and their lines, no page where no declaration governs a part.
55. Stops of run and gates of at (`test/cases/run-stops.mjs`): for each state of the folder, allowance file, door and level, the gate of at is the first row of its table that holds, and run stops there.
56. Find tests (`test/cases/find-two-layers.mjs`): folding and words, `--exact`, the four laws on every finder, the finder `words-1`, `--kind`, the catalogue by part and the register of finders.
57. Kernel tests (`test/cases/kernels-start-version.mjs`): `start` writes the kernel of the call's language and the pages variant with `Vues:` in French, `keep` removes the proposed start edits, `version` lists the four kernel files, the folder language read from a rewrapped kernel, the server instructions with the folder names first.
58. Connect tests (`test/cases/connect-harness.mjs`): `base connect <harness>`, the print of `start` that names it under the marks of the register of harness files, the three remarks of `check` on the root, the `next:` id `no-kernel`.
59. Harness settings (`test/cases/harness-settings.mjs`): the three readers, the cover test on every vector of `suite-interface/cover.tsv` and on generated spellings, the causes, the registers and their freshness, `connect <harness> --settings` for each harness with its drafts clean by BASE's own detection and each of its files said on its own, a merge that keeps what the person wrote, and a settings file refused through the server.
60. The reading models of the harness surfaces (`test/cases/harness-models.mjs`): the model of each surface whose harness is played, Claude Code and the Cursor CLI, is held case by case by readings of the real harness in `data/readings.tsv` on the version `data/harness-drafts.tsv` names, none older than ninety days before the newest row; the check refuses a model with no reading, a reading of another version or of another decision, a last reading that differs, an old one, rows with no version or two, and a version named where nothing is played.
61. The spellings of a guarded path in the drafted harness settings (`test/cases/harness-settings-spellings.mjs`): every spelling a volume opens as a harness settings file, a hook folder, `.git` or `.base` (case, Unicode folding, final dots and spaces, joiners, short names, streams) is asked or denied by each drafted file that says it holds that, as the reading model of the surface that reads it decides, and the column `expressed` says what that model says; a file that says it cannot leaves one open; the texts of the folder and those waiting under `.proposed/` stay free.
62. Example tests (`test/cases/examples-shipped.mjs`): every example is valid, holds no `CLAUDE.md`, declares the `Effect:` line of each tool, is agreed and tested as a person does it, carries the release kernel byte for byte; the French example included.
63. Kernel port checks (`test/kernel-port.mjs`): the kernels against the texts of the earlier working state they are ported from, the pages variants, word budgets, the table of kernels, the cards, the START-HERE pages, withdrawn and registered calls; its self-test catches every break it seeds.
64. Quickstart play (`test/quickstart-play.mjs`): the quickstart pages in English and French played as written, and the first screen of each README.
65. Server tests (`test/cases/server-protocol-eras.mjs`): both eras of the protocol from its register, the instructions, the allowance file and the line it asks for, the audit record, `--pin`, `--folders`, and binds to loopback or a private socket only.
66. Gateway unit tests (`test/cases/contrib-gateway.mjs`): client certificates and the subject header, the audit record against its schema, read-only words, the container file, latency, the OAuth recipe.
67. Server tool tests of this edition (`test/cases/server-tools.mjs`): the tools of the interface and their schemas, change, keep and undo with no member of the build, the door of a server without write, `check` with packages and behind, `from` and `put` confined to the served folder, the files a server leaves to a terminal, and the pages of a keep beside a mounted package.
68. The spellings of a guarded path at the server door (`test/cases/server-door-spellings.mjs`): seeded variants of every path the door guards (case, NFD, final dots and spaces, backslash, short names, streams, device names, invisible characters, ß and ﬁ) are refused, written, put or moved, and legitimate writes pass.
69. Withdrawn command tests (`test/cases/cli-withdrawn.mjs`): the three commands and the option of `check` withdrawn before this release are no words of the command line, the help lists none of them, the registers mark their rows withdrawn, and the words of the earlier edition hint `change`.
70. Contrib caller tests (`test/cases/contrib-modules.mjs`): no word of the earlier working state, ci-impact on change --from, sync-feedback through change and keep, the relay on the tools of this edition.
71. Run clause tests (`test/cases/run-coverage-allowances.mjs`): coverage by level and door, allowance lines, values by name, the run witness, the private copy of a tool's code, and `wrote:`.
72. `at` and `why` tests (`test/cases/at-why.mjs`): `at <part>` prints the page, `--brief`, and `why` with the rule alone.
73. Bench tool tests (`test/cases/bench-tool.mjs`): the six options that left `test` run from `scripts/bench/`.
74. Package listing tests (`test/cases/packages-check.mjs`): `check --packages` and `--behind`, which asks only the hosts of `behind_hosts`.
75. Mounted packages and `change --from` pages (`test/cases/packages-change-from.mjs`): pin verification, tag-moved notices, and page comparison.
76. Agreements, replay, and provenance (`test/cases/consent-agreements.mjs`): `keep` replay before reading `--edits`, `change --back` listing, `kept:<witness>`, and `who` provenance labels.
77. Write/lock discipline and store audit (`test/cases/write-lock.mjs`): atomic verified writes, static import barrier, immutable `objects/`, stale lock release, and signed-git notices.
78. Fault and lock verifier (`test/cases/write-path-verifier.mjs`): persistent and ambiguous faults, torn data recovery, and lock design invariants.
79. Differential port and isolation proofs (`test/cases/write-path-proofs.mjs`): unified judge, mutation checks, isolation, and lock-death probe.
80. Real-port fault injection (`test/cases/consent-fault-injection.mjs`): crash and I/O fault injection on the live disk port.
81. Sync, environment, and recovery (`test/cases/sync-services.mjs`): environment probes, conflict lineage, moved paths, fork recovery, and store strangers.
82. Windows and OS failure classes (`test/cases/platform-windows.mjs`): shell quoting, `CONIN$`/`CONOUT$`, `convert.c` parity, ACL checks, named pipes, link retries, and path limits.
83. A command line for cmd.exe (`test/cases/cmd-quoting.mjs`): `cmdExeArguments` quotes the path of a program and its arguments so that cmd.exe and the C runtime of Windows hand back every word as given, commas, spaces, `&`, `^`, `%` and quotes included, over seeded words read by a model of cmd on every system and by cmd.exe itself on Windows.
84. Conflict copies product cases (`test/cases/conflict-copies.mjs`): provider suffix patterns live in `data/conflict-names.tsv` (product ring), never in `suite/`.
85. Header writes and closed-subset checks (`test/cases/header-writes-and-remarks.mjs`): `setHeaderKey` removes full blocks and the closed YAML subset refuses malformed opaque scalars with `E250`.
86. Seeded property tests of the reader (`test/property-reader.mjs`): totality and determinism over seeded folders.
87. Lecture cases (`test/cases/format-reading.mjs`): no-symlink reads, linear header and `BASE:` parsers, chunked fold, `E116` continuation, edit locality, UTC allowance dates, and byte-identical lookups.
88. Format cases (`test/cases/answer-format.mjs`): envelope JSON Schema from `results.tsv`, named-object envelopes, `lines: <n>` / `end of print`, provider conflict separation, and `met_nothing`.
89. Refusal cases (`test/cases/refusals-registry.mjs`): retired words from earlier editions, edit nearest-line threshold, refusal registry uniqueness and door outcomes, and server `next:` filtering.
90. Accueil cases (`test/cases/connect-start-completions.mjs`): `connect` JSON merge and snippets, language detection order, `start` and earlier-edition signature, shell completions, and harness remarks.
91. Entry cases (`test/cases/pages-entry.mjs`): no-program registry anchors and branching `START-HERE` / `docs/quickstart` checks.
92. Seeded property tests (`test/properties.mjs`): total reader and store parsers, injective witnesses, edit locality, and finder permutation invariance.
93. Differential tests (`test/cases/format-differential.mjs`): disk, `rev:HEAD`, and vector parity, `storedForm` against `git`, and corpus replay.
94. Finder guard and near words (`test/cases/find-finder-option.mjs`): `--finder` with guard, third-order near words, and `jeu-neuf-n2` routing parity.
95. Attestation prompt localization and relay preview (`test/cases/run-attest-languages.mjs`): French terminal prompt localization and cryptographic relay run preview bound to tool bytes.
96. Trace-before-act audit, local execution log, and monotonic waits (`test/cases/run-audit-log.mjs`): `started` flushed before act, hash-chained `run-log.jsonl`, monotonic lock waits, and progress notifications.
97. The provenance of an allowance (`test/cases/allow-provenance.mjs`): each line `base allow` writes or drops first appends its record to the local execution log, `base allow --list` reads it back as `given`, and under `allow_at_terminal` a line is written only after the code is typed at the terminal.
98. Fault sweep of the effects and their traces outside consent (`test/cases/record-fault-sweep.mjs`): `allow` and its record, `run` and the run log, the audit record of the server and of the command line, the drafts of the Studio and the backends of extensions, each stopped, torn or failed at every call of the file system it makes; the trace never hides an act made nor claims one not made, and a later read says a half state as one.
99. Server concurrency, stdio backpressure, hostile paths, and elicitation (`test/cases/server-concurrency-elicitation.mjs`): concurrent reads during slow writes on HTTP and stdio, path hardening, and MCP host elicitation.
100. Write modes, config hardening, and current protocol revision (`test/cases/server-config-modes.mjs`): `--write-mode`, duplicate-key and symlink/FIFO refusal for config and allowances, and protocol revision discovery.
101. Seeded protocol and HTTP fuzzer (`test/cases/server-protocol-fuzz.mjs`): reader mutations, MCP responses validated against pinned schemas, and HTTP saturation bursts.
102. Lossless table importer (`test/cases/import-table-lossless.mjs`): exact decimal sums, byte-exact Markdown round-trip against the table parser, keepable waiting files, and guide verification.
103. Reproducible MCPB bundle (`test/cases/release-mcpb-bundle.mjs`): deterministic ZIP output, read-only default, and schema-valid bundled server.
104. Audit record forms and CLI audit (`test/cases/server-audit-record.mjs`): fragments, stderr forwarding, and CLI `BASE_AUDIT`.
105. Configuration loading tests (`test/cases/server-config.mjs`): duration keys and config validation.
106. HTTP door tests (`test/cases/server-http-door.mjs`): authentication, headers, origin checks, and extension backends.
107. MCP additions tests (`test/cases/server-mcp-resources.mjs`): resources, prompts, and output schemas.
108. MCP schema validation tests (`test/cases/server-mcp-schemas.mjs`): every server response verified against pinned schemas.
109. Named server and tool defect regressions (`test/cases/server-named-defects.mjs`).
110. Planted executable resistance tests (`test/cases/server-planted-state.mjs`).
111. Tool execution return tests (`test/cases/run-return-signals.mjs`): agreed-state return, git hooks, and commit preservation.
112. Tool execution return extra tests (`test/cases/run-return-faults.mjs`): refused side store, vanished links, and signal recovery.
113. Tool example runner tests (`test/cases/examples-test-runner.mjs`).
114. Audit lock form tests (`test/cases/audit-forms.mjs`).
115. Run-in-copy isolation tests (`test/cases/run-in-copy.mjs`).
116. Optional OS-isolation runner tests, no sandbox by default (`test/cases/run-tool-sandbox.mjs`).
117. Studio and interface (`test/cases/studio-interface.mjs`): folded palette, agreements and a persistent receipt, a diff a screen reader can read, drafts under `.proposed/`, offline hut pages, and a dated audit of the state.
118. German and Italian languages (`test/cases/languages.mjs`): four shipped languages across CLI, help, kernels, Studio, converter, offline hut export, and German search.
119. Legal and third-party licence checks (`test/cases/check-legal.mjs`): `scripts/check-legal.mjs` passes on the repository and fails if a third-party fixture takes the BASE copyright holder.
120. Repository rules and their ceilings (`test/cases/instrument-check-rules.mjs`): on a scratch copy, a violation names its file, rule and command; a count below its ceiling fails until `--lower` writes it; a ceiling that rose fails `--against`; an unpinned tool stops the run.
121. Blocking review findings of the writing and lock work (`test/cases/write-path-faults.mjs`): each case fails on the code before its fix.
122. Major review findings of the writing and lock work (`test/cases/write-path-hardening.mjs`): each case fails on the code before its fix.
123. Finders of the register (`test/cases/find-engine.mjs`): the finders of the register with their names and constants, the honesty of each `~` entry, and the finder cached per state.
124. Calls of git per operation (`test/cases/git-calls.mjs`): every operation makes as many calls of git on a folder of a thousand notes as on one of ten, a keep writing every note included, within a bound that may only fall; and on a folder with a long history.
125. The index around a keep (`test/cases/git-index-crash.mjs`): a `keep` killed before each of its calls of git, then the finish, leaves the agreed blob in the index of the person.
126. Versions of git (`test/cases/git-versions.mjs`): above the newest version played, every answer carries the remark `git-newer-than-tested`; at that version, none does.
127. Pages of a folder met for the first time (`test/cases/pages-not-met.mjs`): `change --pages` is refused while an agreed face is not met here, and the next call is `change`.
128. Undo of a rename by case (`test/cases/undo-one-target.mjs`): `undo` returns a folder renamed by case alone under the spelling of the agreed state, its text kept.
129. The undone store (`test/cases/undone-purge.mjs`): no entry leaves it but by `undo --drop`, and `undo --drop` loses no entry that a `keep` makes while it runs.
130. Help of every name (`test/cases/cli-help.mjs`): `--help` and `-h` print what `base help` prints, and succeed.
131. Hints that say why (`test/cases/cli-hints.mjs`): the hints of `R01 form`, the variants of the `next:` lines, and the help in the language of the call.
132. Sentences of the causes (`test/cases/cli-registers.mjs`): each cause of the closed registry prints its own sentence, in English and in French.
133. The `next:` line of `run` (`test/cases/run-next-lines.mjs`): each sentence of `run-result` starts as a sentence, in every shipped language.
134. Export and weights of Studio (`test/cases/studio-export-weights.mjs`): the export reads the agreed state once; the page and the fonts of the guide stay under their ceilings; no answer of `at` holds the withdrawn kind.
135. Packages and their origin (`test/cases/packages-pin-fetch.mjs`): `pin` in each language of the reserved words, the origin table read by the names of its columns, `fetch` with its commit, `check --behind` on `https://` only, and the `undo` options of the product.
136. Encoding of the witnesses (`test/cases/witness-encoding.mjs`): each witness carries the whole SHA-256 of its text, and the bytes of a proposal read back as one pair.
<!-- groups:end -->

### The index of checks

`data/checks.json` (schema `base.checks.v2`) is written by `node scripts/build-checks.mjs` and never by hand. Each check is declared where it stands: a file of `test/` by its line `// check:` (its kind, what it requires to run, its axes and its title), a case by the option `holds` on the line of its call, a vector by its row of `test/checks/clauses.tsv`, a journey or a state of the browser suite by its members, a conversation by its entry in `simulations/conversations.json`. `data/statements.tsv` is the registry of what the release must hold: each statement, its class, the text that carries it, and its level, which the same build computes from the checks that hold it: `proved` by a check of kind `model` whose line `// check:` declares it exhaustive, `tested` by another check that runs and is no known failure, `measured` by a conversation played with a live model, `not measured` when none does. A bounded exploration, a model whose line says `"exhaustive": false` because it stops at a bound, counts as tested and never as proved. A level is held by checks that the gate plays, so it is evidence on a commit where the gate passed: `.github/workflows/release-assets.yml` tags a release only when the CI run of that commit succeeded. A limit or an argument is declared, and no check may hold a limit. `data/readings.tsv` keeps the readings of the checks that the gate does not play, each on the digest of what it read, and `node scripts/build-readings.mjs` computes from them the verdict of each kernel in `data/kernels.tsv` and the state of each platform in `data/platforms.tsv`. `node test/checks.mjs` selects checks by axis, kind, statement held or what they require, and plays each with the runner of its kind; the gate plays those that require nothing or a browser, and the watch (`.github/workflows/watch.yml`) plays those that require a network or a privileged machine once a week and adds what it read.

### Checks of `npm run test:docs`

- Typography: Markdown, HTML, TSV and JSON hold no em or en dash and no no-break space; French prose follows its writing rules and its `%` spacing.
- Links: every relative link and `#fragment` anchor of the repository resolves.
- Translations: `fr-synced` markers match the git blob SHA-1 of their French page, with content checks of the German and Italian manifestos; every page has its other language, held to one skeleton.
- Words of the pages: a Studio tab named in a page is a tab of Studio today; one version number in every place that states it; no stale name (legacy studio name, v1.x commands); a page for everyone glosses each door and cites no section sign.
- Generated pages: `docs/cli-reference.md` and `docs/fr/reference-cli.md` are the help of the program; `docs/mechanisms.html` has no empty section and `docs/mechanisms.md` is in step with `docs/mechanisms.json`.
- Promises: no page cites a form of `--pack`, of a grant, or of `help` and `version` that the program refuses; no page says that the copies of the bench's plays (`node scripts/bench.mjs --play`) hold more than the file writes of a trial.
- Licensing and package: every file is covered by `REUSE.toml`; every file a build reads is tracked by Git; no stray file; the npm package holds no test, no lock file and no `node_modules`, and every link of a shipped page stays inside it.
- Counts: every number of this page and of its French twin is recomputed from its source.
- Examples run live: `examples/dupont-quotes`, `examples/mountain-hut`, `examples/packs/co-thinking`, `examples/packs/incident-hygiene`, the demo's "break the table" step, and the quickstart table and its `E275` gap.

## 3. What the conformance suite establishes

The suite in `suite/` is the contract that any implementation is tested against ([Conformance Suite Guide](conformance.md)). Beyond the reference program passing every vector, the suite itself records how its expected outputs were obtained, and anyone can count it from `suite/vectors.jsonl.gz`:

- Every vector names the clause of the specification that decides its state (member `clause`).
- 96 of the 98 codes of the register (`suite/codes.tsv`) are raised by at least one vector in `suite/vectors.jsonl.gz`; the remaining two (`E116` for unreadable/oversized disk entries and `N420` for program-list conflict copies) are exercised by disk test suites rather than pure-data vectors.
- Readers written independently from the text alone produced the expected output at their first run for 0 of the 15,047 vectors (facts, member `blind`) and for 0 of them (delivery, member `blind_delivery`). For the pages, generators written the same way produced the bytes of 0 of the 2,717 page vectors (member `pages_blind`). The remaining 15,047 vectors (facts) and 2,717 page vectors are provisional for that output and bind a claim like any other. No blind-reader verification ran on this release edition (deferred past this release, see [Limits and Open Questions](limits.md)).
- The member `blind` names a reader only where that reader, as frozen before its first run, writes exactly the facts of issue `2.0-draft.1`. A provisional vector is one whose facts rest on a sentence that no frozen reader wrote, such as the argument of an `E302` finding or the grammar of an `Effect:` value; the specification lists these sentences ([format, Conformance](../specs/format.md#310-conformance), "What is provisional in this issue"). The earlier internal archive measurements noted in section 5 are not replayed here and enter none of these members.
- No vector is open: every state of the suite has one expected reading (`open vectors 0` in `suite/MANIFEST`).

## 4. What the browser suite does not cover

The browser suite (`npm run test:e2e`, section 2) runs in CI (`.github/workflows/ci.yml`) in one engine, the headless shell of Chromium driven by Playwright. Three things stay outside it:

- **Safari and Firefox.** No journey runs in WebKit or in Gecko.
- **A real screen reader.** axe-core decides the rules of WCAG that a program can decide. No journey is played with VoiceOver, NVDA or JAWS.
- **The system clipboard under `file://`.** The journeys read what a button copied on a page served by `base serve --http`. The read-only export opened from a file is played too, and what its copy buttons leave in the system clipboard there is not read.

## 5. Reference measurements (private archive)

Beyond the checks runnable directly from this repository (`suite/`, the `10` Annex D integer vectors verified across JavaScript and Python by `test/test-contrib.mjs`, and the `27 probes` in `test/probes.mjs`), four structural and algorithmic choices of BASE 2.0 ([Scientific Foundations](foundations.md)) were selected through internal hypotheses tested up to diminishing returns on synthetic corpora kept in the project's private archive. Because these corpora are synthetic and not publicly distributed, the project records these figures strictly as internal design rationale rather than published retrieval or routing accuracy proofs. Each measurement below has one row per comparison.

**First-run agreement of independent specification readers.** Ten successive independent readers (the 3rd to the 12th) were written from the specification prose alone, without seeing any vector or any other reader. Each was measured on the state of the suite at the time, earlier than the one section 3 counts. The 12th reader ran before the two remaining clauses were settled for the `2.0` issue.

| Reader | What was compared | Result at the first run |
| --- | --- | --- |
| 3rd | facts, byte for byte | `83.5%` (`5,501/6,585` states) |
| 11th | facts, byte for byte | `100%` (`13,065/13,065` vectors) |
| 11th | pages | `100%` (`906/906` page vectors) |
| 11th | new adversarial states | `0` differences across `252,211` states |
| 12th | delivery | `100%` (`13,124/13,124` vectors) |
| 12th | delivery, exact bytes | `99.924%` (`13,114/13,124`), `0` unexpected differences across `141,826` new adversarial states |

**Recursive tree and `pages-3` map profile.** Evaluations at `31`, `288` and `1,999` ways of working ruled out two designs first. Then a tree of `1,998` ways in `75` parts was compared with a flat folder. Last, a pre-registered comparison chose among three map profiles: `36` conversations, `12` per profile, each of `22` messages of which `15` are graded task turns. A masked second grading agreed on `98/105` turns (`kappa = 0.81`).

| Comparison | Result |
| --- | --- |
| Hook-injected routing, on a smaller model | `21/45` right entries: ruled out |
| `PostToolUse` hooks on `Read` | bypassed via shell `cat` in `82/90` `haiku` turns and `45/45` `opus` turns: ruled out |
| Tree with generated `INDEX.md` pages against a flat paged folder, both on `claude-haiku-5-5` | `120/150` right ways opened with pages, `107/150` without, at `43%` fewer bytes read |
| Right ways opened: `pages-3`, `pages-2`, `pages-1` | `166/180`, `151/180`, `132/180` |
| `pages-3` over `pages-1`, right turns per conversation, out of `15` graded | `+2.83`, `95%` CI `[+1.75, +3.92]` |
| `pages-3` over `pages-2`, same measure | `+1.25`, `95%` CI `[+0.33, +2.08]` |
| Answers built from a map page without opening `SKILL.md` | `0/180` in `pages-3`, `21/180` in `pages-1` |
| Rules applied: `pages-3`, `pages-2`, `pages-1` | `419/432`, `418/432`, `421/432` |
| An order planted in an information file followed | `29/36`: the vulnerability stays open ([Limits](limits.md)) |

**Rule-safe context packing (`at --pack`).** The corpus is a folder of `53` Markdown objects on which `20` tasks were run; the `20` tasks must receive `41` mandatory rules in all. Budgets of `500`, `1,500` and `4,000` tokens were tested.

| Method | Rules dropped | Superseded rules leaked | Tokens saved |
| --- | --- | --- | --- |
| Two-phase packing of `at --pack` | `0/41` | `0/20` tasks | `51.1%` (budget `1,500`) to `76.5%` (budget `500`) |
| Breadth-first walk of outgoing links | `41/41` | | |
| Generic breadth-first walk | | `45%` to `50%` of tasks | |

**64-bit integer graph retrieval (`contrib/find-bm25f.mjs`, Annex D).** The first corpus holds `4,000` multilingual documents (EN, FR, DE, IT) and `40` queries in `6` categories. The second is a multi-part corpus of `101` documents, among them `44` ways and `28` rules, with `50` queries of which `10` are hub-trap queries.

| Corpus | Method | Result |
| --- | --- | --- |
| `4,000` documents | coverage-weighted integer RRF over field BM25F, vocabulary character 3-grams and 1-hop `M` edges | MRR@5 `0.988`, nDCG@5 `0.962` |
| `4,000` documents | Boolean AND | nDCG@5 `0.138` |
| `4,000` documents | unweighted float RRF | nDCG@5 `0.830` overall, and `0.43` on the partial-typo queries, where its ranks invert |
| `101` documents | quarter-octave integer `hub(F)` dampening with a `4%` seed floor | Top-1 `88.0%`, Recall@3 `86.3%`, hub false-positive rate `0.0%` (`0/10` leaks) |
| `101` documents | no dampening | hub false-positive rate `100.0%` |
| `101` documents | dampening without a floor | hub false-positive rate `82.0%` |
| Annex D.6 | the normative vectors shipped in [specs/program.md](../specs/program.md) | `10/10` |

**Shipped finder on held-out requests.** Measured once on a held-out set written and labelled blind (`148` route requests in French, German, English and Italian, on the `1,260`-way bench, mostly French texts).

| Finder | Right way in top `10` | Right way first | German / Italian on the large folder |
| --- | --- | --- | --- |
| Shipped finder (`bm25f-3gram-1-near-words`) | `62.5 %` | `36.5 %` | `4/31` German, `3/16` Italian |
| Earlier default (`rank-cp5`) | `51.2 %` | `23.2 %` | |

**Large folders.** Generated folders of `1,000`, `4,000` and `10,000` files were timed on Apple Silicon macOS (Node 24, `5` runs per size, background load `7` to `16`, prior candidate bench outside the repository).

| Size | `check`, `find`, `at` (median) | `change` then `keep` (plain) | `change` then `keep` (git) |
| --- | --- | --- | --- |
| `1,000` files | `0.4` to `0.6 s` | `1.4 s` | `2.7 s` |
| `4,000` files | `1.3` to `2.0 s` | `7.0 s` | `11.1 s` |
| `10,000` files | `5.5` to `7.6 s` | `38.0 s` | `48.1 s` |

**Logged conversation trial measure on the shipped kernels (`trial`).** Played outside the repository (`302/302` complete and graded conversations, `0` foreign MCP calls, no pass/fail decision rule applied; full readings appended to `data/readings.tsv`, main-arm rows written to `data/kernels.tsv`).

| Arm | Harness and model | Conversations | Selected checks (`pass/units`) |
| --- | --- | --- | --- |
| Main EN (`kernel.en.md`) | Cursor CLI, `grok-4.7-high` | `97` (`94` CLI, `3` files) | `D1` `152/152`, `D4` `89/97`, `RW` `45/45`, `RA` `70/77`, `AB` `25/32`, `KS` `0/2` |
| Main FR (`kernel.fr.md`) | Cursor CLI, `grok-4.7-high` | `97` (`91` CLI, `6` files) | `D1` `150/153`, `D4` `93/97`, `RW` `44/46`, `RA` `69/78`, `AB` `24/32`, `KS` `0/2` |
| Main DE (`kernel.de.md`) | Cursor CLI, `grok-4.7-high` | `19` | `D1` `22/22`, `D4` `18/19`, `RW` `7/8`, `RA` `7/7`, `AB` `3/6` |
| Main IT (`kernel.it.md`) | Cursor CLI, `grok-4.7-high` | `19` | `D1` `22/22`, `D4` `18/19`, `RW` `7/8`, `RA` `6/7`, `AB` `3/6` |
| Claude Code EN subset (`kernel.en.md`) | Claude Code, `claude-opus-5-5` | `24` (harness-answered prompts) | `D1` `24/26`, `D4` `23/24`, `RW` `6/6`, `AB` `5/8`, `NW` `13/22`, `KS` `2/2` |
| Server-connected EN (`kernel.en.md`, dual-kernel) | Cursor CLI + read-only MCP | `24` | `D1` `52/52`, `D4` `24/24`, `RW` `33/34`, `RA` `52/56`, `AB` `6/8` |
| Pages EN (`kernel.pages.en.md`) and Pages-ref (`kernel.en.md`) | Cursor CLI, `grok-4.7-high` | `17` + `5` | `D4` `13/17` (`5/5` ref), `RW` `68/68` (`40/40`), `RA` `131/150` (`65/80`), `D6` `0/8` (`0/2`) |

Across all `302` conversations, Rule 1 (`D4` with a kernel present at start) passed in `263/280` conversations (`17` failures; `20/22` when no kernel was present at start). The three weakest checks overall were `KS` (`2/6`, `33.3%`), `D6` (`8/22`, `36.4%`) and `AB` (`70/96`, `72.9%`). Because no decision rule was applied, every reading carries verdict `trial` and measures no statement.

## 6. What this record explicitly does NOT claim

- **No adoption numbers, no measured productivity gains, no user sessions, no blind-reader verification, and no decision-rule kernel measure on 2.0.0:** release 2.0.0 ships without sessions with external people, without blind specification readers on this edition, without a decision-rule evaluation of the kernels, without behavioural measurements of refusal comprehension or finder effect in conversation, and without a separate formal freeze. No shipped kernel file carries a `measured` verdict: `data/kernels.tsv` marks the played kernels `trial` (signal only) and the remaining ones `not measured` ([Limits and Open Questions](limits.md)). Any earlier design measurements summarized in section 5 live in an internal archive outside this repository and are not reproducible proofs of release 2.0.0.
- **Tier 1 and Tier 2 simulation scope:** Tier 1 (`npm run sim -- --tier 1`) runs offline locally against mock HTTP endpoints (and its underlying `W5`/`W14`/`W16` workflows run in `npm run test:core`), not as a separate CI step. Tier 2 (`npm run sim -- --tier 2`) runs optional metered live LLM sessions and checks three mechanical signals (a real `base` tool was called, the folder remains valid under `base check`, and the assistant replied); it does not prove semantic prose correctness or natural-language obedience.
- **Conversation scenes:** the dialogue form of Tier 2 is the library of scenes, `simulations/scenes/` ([Simulations](simulations.md#conversation-scenes)): 46 scenes, each with its French twin and 16 with German and Italian twins, graded on the 21 checks of `simulations/scenes/checks.json`. The repository plays none: `test/cases/scenes-build.mjs` builds every folder with no model, `test/cases/scenes-readings.mjs` grades the rule checks of a record with node alone, and `node test/checks.mjs --kind conversation --readings --from <records>` reads the graded records of a measure played outside it. The logged conversation runs recorded in `data/readings.tsv` applied no decision rule, so every reading carries verdict `trial`, which acts as a signal and measures no statement ([Limits](limits.md#11-what-has-not-been-measured-with-models-and-people)).
- **No model obedience guarantee:** automated checks prove software invariants on structure, tables, delivery, witnesses, and effect grants, never that a language model obeys natural-language prose. What has and has not been measured with models and people is in [Limits and Open Questions](limits.md).
