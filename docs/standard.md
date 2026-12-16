---
track: reference
audience: "architects, standard reviewers, implementers"
role: summary
next: "docs/mechanisms.md, specs/format.md, specs/program.md"
---
# The BASE 2.0 Standard in One Page

*Version française: [docs/fr/le-standard.md](fr/le-standard.md)*

This page is a non-normative summary for architects, reviewers, and implementers. The binding specifications are [specs/format.md](../specs/format.md) and [specs/program.md](../specs/program.md), verified by the conformance suite ([`suite/`](https://github.com/ai-swiss/base/tree/main/suite)). The suite is in the repository and in `base.zip`, the archive of the tagged commit that a release attaches to its files (see `RELEASING.md`).

## Three laws of the format

1. **Position is scope.** A folder with `AGENTS.md` is a part; rules written in a part reach every way of working inside it unless narrowed (`Applies to:`) or overridden (`May be replaced.` / `Replaces:`), or pulled across parts (`Adopts:`).
2. **Place decides the kind.** No mandatory YAML header for ordinary documents: what a text is follows from its file name and from the heading it stands under. `AGENTS.md` is a face (where `## Rules` and `## Ways of working` type each `###` heading), `SKILL.md` is a skill file (its folder is a skill folder), `examples.md` holds finding examples, a `.md` file that starts with `<!-- BASE view ` is a generated page (`INDEX.md` under `pages-3`), and every other file is information (data, never instructions).
3. **One pure function produces all facts (`M`).** Given the exact byte tree of a folder, the deterministic staged reader (Stage 0 drops what `Ignore:` names, Stage 1 bytes/UTF-8/NFC/Unicode hygiene, Stage 2 grammar/tables, Stage 3 links/scopes/packages, Stage 4 delivery/records/freshness) emits a canonical sorted stream of JSON-line facts and a single SHA-256 state digest.

## Eight fundamental primitives

Everything in BASE 2.0 rests on eight orthogonal primitives (every entry in the [Catalog of Mechanisms](mechanisms.md) is a projection, surface, or concrete guarantee built on top of them):

1. **Place and kind** (`AGENTS.md`, `SKILL.md`, information, `Ignore:`)
2. **Deterministic delivery** (nesting, `Applies to:`, `Replaces:`, `Adopts:`)
3. **Closed task bundle (`need`)** (`base at <way of working>` or `--brief` for the steps and rules alone, each with an optional `--pack` budget, multi-way union, plus 1-hop rule-cited tables/passages)
4. **Structured lookup** (`base find` ranked by the shipped finder, or exact AND with `--exact`, narrowed by `--kind`, `--part` and `--meta`, plus optional `finding` module)
5. **Witnessed two-phase change** (`base change` preview, impact diff, `base keep <witness>`, exclusive per-root lock, symlink-safe staged rename)
6. **Declared action and effects** (`Script:` / `Connector:`, typed `Input:`, an `Effect:` line in one of the forms the format lists, refused before launch unless an allowance covers it)
7. **Checked decision table** (`Table:`, `Ranges:`, `Decides:`, proven overlap-free and exhaustive)
8. **Pinned digest** (preview/execution witnesses `v3:...` and `r3:...`, mounted external Git packages `Mounts:`, compliance records `Record:` with a staleness notice of `base check`)

## Operations

- **Read operations:** `facts`, `at`, `find`, `why`, `check` (with `--packages` for the mounted packages and `--behind` for their origins).
- **Act operations:** `change` (preview, or two states compared with `--from`), `keep` (witnessed write), `undo`, `start`, `connect`, `allow` (the allowance line, on the person's yes), `run` (typed tool execution under allowance lines), `test` (tool examples and finding examples); the evaluation bench (`node scripts/bench.mjs --play`) runs trials on throwaway copies of the folder, recorded in a content-addressed Run Store; the copies take the file writes of a trial, and its scripts keep your rights and network.
- **Exit codes:** The exit code says whether the call answered, found an invalid folder, was refused, or could not be answered; [specs/program.md](../specs/program.md) gives the code of each refusal.

## Independent implementation

Any engineer can implement BASE 2.0 in Rust, Go, Python, or TypeScript directly from `specs/format.md`, `specs/program.md`, and the normative conformance suite in `suite/` (`npm run test:conformance`). The standard assumes zero vendor-specific harness APIs: UTF-8 files suffice in Door A (the plain files, read by your assistant), and a POSIX shell or an MCP client suffices in Door B (the `base` program, on the command line or as an MCP server) and Door C (BASE Studio in the browser) to run every deterministic check outside the harness's internal mechanics. For the theoretical model and empirical design choices, see [Scientific Foundations](foundations.md), [Conformance Suite Guide](conformance.md), [Evidence Record](evidence.md), and [Limits](limits.md).
