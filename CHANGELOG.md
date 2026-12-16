# Changelog

**English** · [Français](CHANGELOG.fr.md)

All notable changes to BASE are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/).

BASE follows a versioned compatibility policy. The program version has three numbers: the first two identify the format edition it reads, and the third counts releases for that format. A published operation, option, refusal code or cause keeps its meaning across point releases, and a retired operation is refused explicitly without becoming a silent alias. The format is specified in [`specs/format.md`](specs/format.md), the program and its versioning in [`specs/program.md`](specs/program.md), and the release procedure in [`RELEASING.md`](RELEASING.md).

## [2.0.0] - 2026-12-16

BASE 2.0 pairs the flexibility of language models with deterministic verification in plain UTF-8 Markdown files you own. Folder position now defines scope directly, and file names or reserved headings define each item's role without per-file YAML metadata (only a `SKILL.md` file carries a minimal `name:` and `description:` header). A standalone zero-dependency program, `dist/base.mjs`, validates the folder, computes exact rule delivery and checked decision tables, and writes changes only after a confirmed preview.

**Upgrading from 1.5.3.** BASE 1.5.3 stored its resources under `.ai/`, whereas BASE 2.0 organizes parts directly in the folder tree. The standalone converter `dist/base-from-1.mjs` migrates an existing folder non-destructively: `node dist/base-from-1.mjs <folder> --out <new-folder>` previews the converted 2.0 folder, lists what was carried over, the code spans that become links and any open choices for the owner, and prints a witness; repeating the call with `--expect <witness>` writes the new folder while leaving the 1.5.3 folder untouched ([program specification](specs/program.md#9-coming-from-the-last-public-release)). Typing a 1.x command prints its 2.0 counterpart (`doctor` points to `base check`).

### Added
- **Open plain-text format and normative specification** ([`specs/format.md`](specs/format.md)), backed by a public conformance suite (`suite/`). A folder with an `AGENTS.md` is a **part**, its **rules** (`## Rules`) govern ways of working inside its scope, a **way of working** lives under `## Ways of working` or in a `SKILL.md` folder, and every other file is **information** to cite rather than obey as instructions.
- **Deterministic rule delivery and provenance.** `Applies to:` narrows a rule's reach, `May be replaced.` and `Replaces:` handle explicit local exceptions, and `Adopts:` shares rules across parts. `base at <way>` assembles a procedure together with its applicable rules and one-hop cited tables or passages (with optional `--brief` reload and rule-safe `--pack` token budgeting), and `base why` explains why any rule applies or was replaced.
- **Checked decision tables** (`Table:`, `Ranges:`, `Decides:`) over discrete values, whole numbers, exact base-10 decimals, consistent units (`%`, `kg`, `CHF`) and ISO dates. `base check` proves complete coverage (`E275` on a gap) and mutual exclusion (`E276` on an overlap), and `base at` resolves table lookups directly in code.
- **Typed tools and capability allowances** (`Script:` or `Connector:`, `Input:`, `Effect:`). `base run` validates input types and blocks effectful scripts (`R06`) until allowed by `base allow` (pinned outside the folder to the script's exact code digest) or confirmed for a shown call. `Connector:` declarations validate arguments and attach rules while leaving authenticated execution to the host harness or gateway.
- **Review deadlines, freshness records, and pinned packages.** `Due:` dates surface deterministically under `base check --on <date>` without reading a system clock; `Record:` pins a decision to the SHA-256 digest of the texts that governed it (`N401` once any of them changes); `Mounts:` pins shared external BASE folders by SHA-256 digest, with upstream tag checks (`base check --packages --behind`) and previewed updates (`fetch`).
- **Thirteen operations and four commands in one executable:** `facts`, `at`, `find`, `why`, `check`, `change`, `keep`, `undo`, `run`, `start`, `connect`, `test`, `allow`, alongside `serve`, `data`, `version` and `help`. Every operation answers in human-readable text or structured JSON (`--json`) with four exit codes.
- **Local Model Context Protocol server** (`base serve`, over stdio or loopback HTTP), read-only by default, unlocking writes only with `--write` and tool execution only with `--run` and `--allowances`, and serving multiple named folders with `--folders`.
- **Harness connection and settings governance** (`base connect <harness>` and `base connect <harness> --settings`). Generates minimal entry files or balanced permission profiles (free reading, lookup, and out-of-force drafting; human confirmation before `keep`, `undo`, `allow`, `run`, `test`, `serve` or commits; write denials for non-interactive CLIs such as `.cursor/cli.json`). Known harness settings files and hook directories belong to the agreed set, and `base check` flags settings that bypass human confirmation.
- **BASE Studio** (`base serve --http <port>`), a self-contained local browser workshop in four languages (English, French, German and Italian) across five tabs (`Folder`, `Try`, `Runs`, `Changes`, `Docs`), with inline table and text editing, semantic diff previews, keyboard-complete navigation, responsive layout from 390 px, light and dark themes, embedded Inter typography with zero network requests, and single-file read-only HTML exports (`base serve --export <file>`).
- **Conversational shaping and on-demand guide.** [`START-HERE.md`](START-HERE.md) guides an assistant from rough notes or an empty folder through previewed proposals, and `base data guide` provides modular ways of working on demand (including four-language HTML proposal sheets, offline HTML decision sheets, and a deterministic multi-session work ledger) without cluttering user repositories.
- **Optional integration modules** (`contrib/`), invoked only when configured:
  - `find-bm25f.mjs` (64-bit integer lexical and graph search, bit-identical in JavaScript and Python) and `find-llm.mjs` (model-assisted semantic search);
  - `conversation-adapter.mjs` (live model trials for the evaluation bench `scripts/bench.mjs --play`);
  - `studio-cothinker/` (isolated read/propose AI drafting panel inside BASE Studio);
  - `sync-feedback.mjs` (issue synchronization with GitHub Issues, Jira, or Linear);
  - `counterfactual-diff.mjs` and `ci-impact.mjs` (pull-request rule-delivery and decision-table flip reports);
  - `attest-relay.mjs` (WebAuthn Passkey, Ed25519/P-256, and OpenSSH cryptographic human attestation over `v3:` and `r3:` witnesses);
  - `import-table.mjs` (lossless CSV/TSV conversion into checked `Table:` blocks) and `gateway/` (authenticated multi-user read-only relay).
- **Runnable examples, starter packages, and conversation scene library:** `examples/dupont-quotes`, `examples/mountain-hut`, `examples/cabinet-morel` (in French), universal mountable packages `examples/packs/co-thinking` and `examples/packs/incident-hygiene`, and the multilingual evaluation scene library (`simulations/scenes/`).
- **Bilingual English and French documentation**, paired with the offline single-file reference portal (`docs/mechanisms.html`):
  - [human-AI co-thinking](docs/co-thinking.md), [ten-minute discovery](docs/discovery.md), [quickstart](docs/quickstart.md) and [two-turn demo](docs/demo-60-seconds.md);
  - [overview](docs/overview.md), [scientific foundations](docs/foundations.md), [glossary](docs/glossary.md), [kernel and shaping](docs/kernel-and-shaping.md) and [positioning](docs/positioning.md);
  - [working as a team](docs/team.md), [from the web](docs/from-the-web.md), [without the program](docs/without-the-program.md), [trust and data protection](docs/trust.md), [scaling](docs/scaling.md) and [limits](docs/limits.md);
  - [standard summary](docs/standard.md), [conformance guide](docs/conformance.md), [evidence record](docs/evidence.md), [command reference](docs/cli-reference.md) and [press kit](docs/public/press.md).
- **Embedded open assets with full REUSE compliance:** character tables through Unicode 17.0.0 under `Unicode-3.0` ([`LICENSES/Unicode-3.0.txt`](LICENSES/Unicode-3.0.txt)) and the Inter variable font under `OFL-1.1` ([`LICENSES/OFL-1.1.txt`](LICENSES/OFL-1.1.txt)).

### Changed
- **Single-file, zero-dependency runtime.** `dist/base.mjs` and `dist/base-from-1.mjs` run on Node.js 22 or later with zero external npm runtime dependencies and byte-for-byte two-pass build reproducibility verified against `dist/SHA256SUMS`.
- **Two-phase witnessed writes and agreed state.** `base change` previews exact text diffs and task-delivery effects and prints a 256-bit `v3:` witness; `base keep <witness>` records the agreed state via Git commits or `.base/` while keeping unagreed disk edits out of force in programmatic lookups and staging waiting proposals under `.proposed/`.
- **Reference-preserving structural moves.** Moving or renaming a part, skill folder, rule, way of working, passage or table, or converting a way of working between a heading and a `SKILL.md` folder, rewrites internal references automatically within the same previewed change and refuses any edit that introduces a new validation error (`R05`).
- **Multilingual format tokens and operational kernels.** Format headings, field names, CLI diagnostics, operational kernels (`data/kernels.tsv`, marked `trial` or `not measured` per variant) and BASE Studio ship in English, French, German and Italian.

### Removed
- **BASE 1.x CLI commands and MCP tool names** are superseded by the 2.0 operation set (with helpful migration hints on the CLI and strict `-32602` rejection on MCP):
  - `init` becomes `start` (followed by `connect` when a harness file is needed);
  - `status`, `validate` and `doctor` unite into `check`;
  - `route` and `discover` unite into `find`;
  - `open` and `context` unite into `at`;
  - `propose`, `approve` and `commit` streamline into `change` and `keep`;
  - `invoke` becomes `run`;
  - `route-test` and `route-eval` move to `test` (with multi-trial live benchmarks in `scripts/bench.mjs --play`);
  - `studio` becomes `serve --http`.
- **The `.ai/agents/` directory layout, `base.resource.v1` YAML headers, and generated per-tool entry trees:** ordinary folders with `AGENTS.md` and `SKILL.md` replace them directly across tools.
- **In-folder `confidential` flags, `local-only` markers, and `base.workspace.json`:** because `dist/base.mjs` calls no model, access separation uses dedicated Git repositories or distinct roots under `base serve --folders`, and cross-team sharing uses pinned `Mounts:` packages and declarative `studio_views`.
- **Built-in case ledgers (`instance`, `fiche`, `frictions`) and bundled Studio chat/embeddings:** replaced by Git history, `Record:` and `Due:` fields, the guide's offline HTML sheets and deterministic work ledger, and modular `contrib/studio-cothinker/` and `contrib/find-llm.mjs` extensions.

### Security
- **Strict root and symlink confinement:** every read, write, move, package fetch and converter output is canonicalized and confined inside its declared root, rejecting symbolic links (`E101`, `E300`, `R04`, `R05`, `R07`) and treating harness settings and hook folders as guarded paths across filesystem case and Unicode spellings.
- **Input hygiene against hidden prompt injection:** the format reader rejects invalid UTF-8 (`E107`), non-NFC filenames (`E102`), invisible, bidirectional-override or tag characters (`E111`), and an HTML comment inside a line of an instruction file (`E203`); a comment on whole lines is reported (`N410`) and never delivered by `base at`.
- **Locked atomic writes and scrubbed tool environments:** `keep` re-verifies folder state under an exclusive lock (`R05` on drift) before per-file `fsync` and atomic rename; `run` executes scripts from a private copy with ambient API secrets scrubbed, hash-chained pre-execution logging (`run-log.jsonl`), and optional OS sandboxing (`tool_sandbox` via Seatbelt on macOS or bubblewrap on Linux).
- **Loopback-only HTTP server and cryptographic attestation relay:** `base serve --http` binds exclusively to `127.0.0.1` (or a private Unix socket) with a per-session Bearer token, `Origin` validation, startup-fixed allowances, and isolated null-origin extension frames unmounted before write confirmation; `contrib/attest-relay.mjs` verifies signed nonces and logs them before forwarding mutating calls, and `simulations/run.mjs` isolates custom API endpoints (`SIM_USER_API_KEY`).
- **Hardened release supply chain and explicit non-guarantees:** GitHub Actions pinned by commit SHA, clean-CI and reproducible-build gates before release drafting, fail-closed DCO and licence checks, and full disclosure of model and host boundaries in [Limits and Open Questions](docs/limits.md).

## 1.x series

Release notes for the 1.x series are archived in French under [`docs/archive/CHANGELOG-1.x.md`](https://github.com/ai-swiss/base/blob/v2.0.0/docs/archive/CHANGELOG-1.x.md).

[2.0.0]: https://github.com/ai-swiss/base/compare/v1.5.3...v2.0.0
