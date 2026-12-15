---
track: practice
audience: "practitioners, team leads, evaluators"
role: rationale
next: "docs/team.md, docs/scaling.md, docs/foundations.md"
---
# Overview and Rationale

*Version française: [docs/fr/vue-d-ensemble.md](fr/vue-d-ensemble.md)*

Language models excel at open-ended dialogue, synthesis, drafting, and writing code at near-zero marginal cost; verifying that an answer respects an organization's rules, thresholds, and sign-off boundaries still requires human judgment backed by exact checks ([Human-AI Co-Thinking](co-thinking.md)). Wherever AI systems achieve reliable results in software engineering or formal mathematics, model generation is paired with a deterministic verifier (a compiler, a test suite, a proof checker). In operational, commercial, legal, or clinical work, no such verifier exists by default, and waiting for a stronger model is not enough because no model knows your internal rules or can guarantee deterministic compliance on its own. Without an explicit structure pairing model reasoning with code guarantees, teams either lock their ways of working inside a closed vendor console or pile up flat `AGENTS.md` and `SKILL.md` files that waste context, lose cross-team rules when long sessions compact, and leave missing cases or broken links undetected.

BASE 2.0 is a hybrid layer that pairs language models with deterministic verification in plain UTF-8 Markdown files you own. It stays directly readable by existing tools (Claude Code, Cursor, Codex, Gemini CLI, GitHub Copilot, and MCP clients) while separating **five distinct natures** in the folder: folders per team or domain (**parts**, each carrying an `AGENTS.md`), step-by-step **ways of working**, standing **rules** delivered automatically by scope, passive **information** to cite without ever obeying as instructions, and machine-checked **decision tables and tools**.

You shape and refine the folder week after week by talking about your work, turning real cases and exceptions into durable shared memory without maintaining a custom agent framework in code. Guided on demand by the built-in shaping guide (`base -C <guide> find <words>`), your assistant drafts and previews changes before writing (`base change`, then `base keep` after your agreement; moving, renaming, or converting an item between a heading and a `SKILL.md` folder rewrites its links in the same preview, and `contrib/import-table.mjs` converts CSV or TSV sheets into checked `Table:` blocks with exact decimal sums). For complex multi-step or multi-week projects, procedures compose modularly (`Follows:`), cross-domain requests assemble every applicable rule in one lookup (`base find`, `base at <way> <other-way>`), deterministic progress ledgers (`prog.mjs`) gather open human choices into offline HTML decision sheets, and a local program (`dist/base.mjs`) checks structure, tables, simplifications, due reviews (`Due:`), and outdated decision records (`Record:`) so human attention stays focused on the decisions that commit you.

## The cognitive sovereignty chain

1. **You own the text.** Every rule, way of working, table, and document is readable Markdown versioned in Git with zero proprietary database.
2. **You choose the model and host.** Switch between Claude Code, Cursor, Codex, local open-weight models, or future tools without rewriting your expertise.
3. **You keep the boundary visible.** What is checked by software is distinguished explicitly from what is only instructed to a model.

> **Limit:** Cognitive sovereignty over your working method complements data sovereignty and never replaces it. BASE governs only your method files; if you connect a cloud model provider or authorize an external tool script, data sent in that session leaves your machine under that provider's jurisdiction and terms ([Trust Guide](trust.md)).

## Progressive discovery (the library picture)

Giving an assistant raw access to a repository or a giant context window is not enough to control how information is used: unfocused file searches waste context, model precision degrades over long inputs, and session compaction silently drops standing rules. BASE organizes a folder like a well-kept library so the right context arrives when needed:

1. **The aisle (Root `AGENTS.md`)**: lists the top-level parts and standing rules that apply across the folder.
2. **The shelf (Child `AGENTS.md`)**: scopes departmental rules and ways of working to one team (such as `reception/` or `kitchen/`).
3. **The back cover (`Use when:` and `SKILL.md` description)**: lets a session find the right way of working without opening unrelated bodies.
4. **The exact passage (`address#heading` or `table[key]`)**: `base at <address>` loads the chosen way of working together with every standing rule that applies to it and the tables and passages those rules cite at one hop; `--pack <budget>` fits that within a token budget; if a rule does not fit, the call is refused, and no rule is dropped in silence. `base at <way> --brief` prints only the way of working and the rules delivered to it, read from the state in force: a session that has lost part of its context reads them again there, and a text proposed through `base change` and not yet kept waits under `.proposed/`.

## Three layers of expertise, and two workflow concerns

A single rigid notation locks teams in, and a threshold buried in free-form prose drifts silently across edits (boundary cases such as `..9` versus `10..` or `2.5 kg`). BASE 2.0 therefore spans three complementary layers:

1. **Human layer (`AGENTS.md`, `SKILL.md`):** readable prose for intent, task decomposition, domain judgment, and accountability, legible and editable by every stakeholder.
2. **Shared boundary layer (`Table:`, `Applies to:`, `Effect:`, `Record:`):** readable by humans at a glance and verified exhaustively by BASE's deterministic folder reader (the one function that reads a folder; the specification calls it `M`: zero missing cases or overlapping rows across whole numbers, fixed-point decimals, units, and calendar dates; exact rule scope; explicit capability gates; freshness digests).
3. **Formal and algorithmic layer (`Script:` tools and verifiers):** unrestricted code or formal checkers (exact calculators today; constraint solvers, Datalog/SMT verifiers, or multi-session work-ledger scripts such as the guide's `prog.mjs` when needed), co-authored with the model, tested mechanically by `base test`, and gated by allowance lines and cryptographic preview/execution witnesses (`v3:...`, `r3:...`).

This split reflects two distinct concerns whenever a complex multi-step or parallel workflow runs:

- **Execution mechanics** (looping over fifty files, spawning parallel sub-agents, retrying an external API, maintaining a work queue): modern harnesses and general-purpose languages (`Python`, `JavaScript`, or a deterministic work-ledger script like the guide's `prog.mjs`) are already Turing-complete, and models are well suited to writing and running real code.
- **Normative and epistemic invariants** (which standing rules govern a sub-task, which tariff row applies, which source is passive information, to report without following it, which side effect requires a grant, what invalidates a prior sign-off): neither a programming language nor a harness knows an organization's rules until they are structured explicitly.

## Mechanism, Harness, or Instruction

As soon as an assistant harness (the host tool running the model) can read and write text and run a terminal command (or call an MCP server), it exposes a general-purpose computer on which BASE runs a deterministic reference machine outside the harness's internal mechanics. The program computes folder validity, delivered rules, checked table answers, lexical lookup, blast-radius previews, and side-effect refusals; the host harness (or a read-only server) holds the prompt that asks a person before writing or acting; and the language model handles open-ended phrasing, prose rules, and dialogue. This is the single authoritative classification of every BASE 2.0 capability:

| Capability | Held by | What it guarantees | Limit |
| --- | --- | --- | --- |
| Folder grammar, UTF-8/NFC, no hidden Unicode tags, no HTML comments in instructions, link resolution | **Mechanism** (Format reader) | Bit-identical verification on any state source: the working folder (`disk`), another directory (`dir:<path>`), a Git commit (`rev:<rev>`), or a saved facts file (`facts:<file>`). A fault is confined to the file or the item it damages: sound ways of working elsewhere keep their facts and their rules, a task that needs a damaged text says `incomplete` or is refused, and `change` / `keep` refuses an edit that adds a fault while letting a repair through. | Checks structure and hygiene, never prose accuracy. |
| Checked decision tables (`Table:`, `Ranges:`, `Decides:`) | **Mechanism** (Format reader + `base at`) | Proves zero overlaps and complete coverage across discrete values, whole numbers, fixed-point decimals, consistent units, and ISO dates; `at <table>[<value>,...]` prints the row that answers and the value it decides, and says when the `else` row answered (`matched: else`). | Covers only the columns, unit, and decimal scale written in the table. |
| Rule delivery and override provenance (`Applies to:`, `May be replaced.`, `Replaces:`, `base why`) | **Mechanism** (Format reader + `base at`) | Computes the exact set of rules delivered to any way of working and explains why a rule applies or was replaced. | Guarantees the rule is delivered into context, not that the model obeys it. |
| Agreed state in force and two-phase staged writes (`change`, then `keep <witness>` + lock) | **Mechanism** (CLI / MCP server) | Once a folder has an agreed state, keeps an unagreed edit on the disk to an instruction, examples or harness settings file out of force in `find`, `at`, `why` and `run` until it is kept, and runs no tool whose code is not agreed. Previews the exact diff and its semantic impact; re-verifies the state under an exclusive lock, refuses a stale write when the folder has drifted since the preview, and commits via per-file `fsync` and atomic rename. A `keep` killed part-way (tested with `SIGKILL`, in each binding) is finished by the next writing call, which leaves each named file at its agreed bytes; a lock it left is removed by hand first ([Limits](limits.md)). | Applies only to lookups, runs and edits that go through `base` or Studio: a harness that reads the files itself sees the bytes of the disk; a witness proves what a preview printed, not that anyone read it; POSIX guarantees per-file rename atomicity, not multi-file power-loss transactions. |
| Tool side-effect gating (an `Effect:` line in one of the forms the format lists + allowance lines of `base allow`) | **Mechanism** (CLI / MCP server) | Blocks before launch any tool that no allowance line lists with the digest of its code, naming the tool; never runs a human-only `(attest)` tool through the server. | Does not OS-sandbox a script once allowed; on the command line, cannot tell who typed `base allow --expect` or `base run --expect`. |
| Read-only MCP default & loopback/Bearer HTTP protection | **Mechanism** (MCP / HTTP server) | Exposes no write or run tool without `--write`/`--run`; binds only to `127.0.0.1` with session Bearer token. | Does not restrict local processes running as the same OS user with access to the token. |
| Due dates (`Due: YYYY-MM-DD`) and freshness reports | **Mechanism** (`base check --on`) | Lists every item due on or before the date given with `--on`, deterministically, in CLI, MCP, and BASE Studio; without `--on`, a `hint:` line counts the `Due` fields not looked at. | Reads no clock; does not force anyone to update the outdated file. |
| Finding examples and tool examples | **Mechanism** (`base test`) | Runs tool scripts against their example rows; scores finding examples with a finding module (`--finding`). | Runs the examples of a tool only once its code is agreed and an allowance line lists it; when no example ran, the exit code stays `0` and a `hint:` line says so; behavioral evaluations of the bench (`node scripts/bench.mjs --play`) are probabilistic signals, not mathematical proofs. |
| Reading order, abstention when nothing fits, citation discipline, preview-before-write consent | **Instruction** (Kernel + rules) | Clear, auditable guidance carried in `AGENTS.md` and operational kernels (application-specific markers such as `[TO VALIDATE]` live in your folder rules, as in `examples/dupont-quotes/AGENTS.md`). | Depends on the AI model and host harness following the prompt. |
| File-level access control and reading permissions | **Harness / OS / Git** (Outside BASE) | Separate repositories enforce real OS and Git permissions. | BASE 2.0 intentionally has no per-file reading ACLs inside a shared folder. |

## Intention, retrieval, and lexical bounds

A person expresses an **intention** ("handle a rush order over CHF 5,000"), whereas a folder stores discrete objects (rules, ways of working, checked tables, passages). Moving invariants out of probabilistic prose into structure (links, `Use when:`, checked tables, `Applies to:`, `Replaces:`) makes delivery deterministic once a way of working is chosen, without claiming the program understands human intent.

- `base find` is a deterministic lexical and metadata scorer across all kinds (`--exact` for literal AND matching); `contrib/find-bm25f.mjs` adds exact integer field-weighted lexical and graph ranking.
- An optional semantic finder (`contrib/find-llm.mjs`) can bridge vocabulary gaps, at the cost of a model call.
- Multi-turn evaluation runs (`scripts/bench`) run probabilistic trials as a signal, never a mathematical proof.

For the unified epistemic and computer-science rationale behind BASE 2.0 (verification asymmetry, computational universality, four-layer recursive machines, and hypothesis-driven design), see [Scientific Foundations](foundations.md) ([Evidence Record](evidence.md), [Limits](limits.md)). For every individual mechanism with concrete examples, see the [Catalog of Mechanisms](mechanisms.md) ([interactive HTML](mechanisms.html)).
