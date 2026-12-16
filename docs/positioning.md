---
track: governance
audience: "decision-makers, architects, evaluators"
role: rationale
next: "docs/scaling.md, docs/trust.md, docs/public/press.md, docs/foundations.md"
---
# Positioning: Where BASE 2.0 Fits

*Version française: [docs/fr/positionnement.md](fr/positionnement.md)*

BASE 2.0 leaves your AI model, your editor, Git, and your enterprise IAM untouched, and fills one missing layer: an owned, verifiable plain-text method for [human-AI co-thinking](co-thinking.md) that outlasts tool and model changes. Everything a team agrees on (rules, ways of working, checked tables, and decision records) lives in ordinary files in the folder, with nothing trapped in a harness's session memory: switching harnesses leaves the folder intact. Rather than waiting for each vendor to standardize rule scoping, table completeness, and change previews internally, BASE computes those invariants in a local deterministic program over generic file and terminal or MCP primitives, leaving interactive permission prompts to the harness and open-ended prose judgment to the model.

The table below shows how BASE relates to the five categories of AI tooling commonly found in organizations today:

| Category | What it excels at | What it leaves open | How BASE 2.0 relates |
| --- | --- | --- | --- |
| **Raw `AGENTS.md` / `SKILL.md` piles** (Claude Code, Cursor, Codex, Gemini CLI, Copilot…) | Fast to start; zero tooling required. | Blurs passive facts, cross-cutting standing rules, procedures, and executable tools into one flat heap; misses cross-department rules mid-conversation; broken links and table gaps go undetected. | **Compatible, with a stricter header.** A `SKILL.md` written for another tool can be refused when its header uses YAML forms that BASE does not read, and tools that let the nearest `AGENTS.md` win read rules differently ([Limits, section 13](limits.md#13-assistant-tools-read-these-files-their-own-way)). BASE 2.0 uses `AGENTS.md` and `SKILL.md` directly (Door A: the plain files, read by your assistant), distinguishes executable from passive natures, and adds deterministic structure and table verification (`base check`), multi-task rule delivery (`base at`), checked tables, and conversational shaping (the shaping guide, `check` remarks) in Door B (the `base` program, on the command line or as an MCP server) and Door C (BASE Studio in the browser). |
| **RAG / Vector databases** | Semantic search across thousands of unstructured PDFs or wiki pages. | Probabilistic retrieval; cannot distinguish an authoritative standing rule from an outdated memo; no mechanical decision tables or write witnesses. | **Complementary.** Keep BASE for rules, ways of working, and checked tables; plug a semantic or BM25 finder (`contrib/find-bm25f.mjs`, `contrib/find-llm.mjs`) as an optional module. |
| **Agent orchestrators, SaaS builders, and custom internal harnesses** | Visual pipelines, hosted connectors, turnkey UIs, or bespoke company agent loops. | Expertise gets locked inside proprietary consoles or custom harness code that demands heavy ongoing maintenance; multi-agent coordinator handoffs multiply token spend; prompts drift as tools churn. | **Portable method substrate.** Keep rules, tables, and ways of working in Git under BASE 2.0 so any IDE, CLI harness, or internal orchestrator reads the same human-auditable source of truth over MCP or CLI, letting you upgrade models or switch harnesses without rewriting your codified practices. |
| **Standalone MCP servers** | Standard protocol to expose tools and data to AI hosts. | Defines transport, not how a company structures rules, overrides, checked tables, or preview witnesses. | **Native MCP server.** `base serve` exposes read-only queries by default, gates writes behind `--write` + witnesses, and gates tools behind `--run` + an allowance file (`--allowances <file>`). |
| **Enterprise IAM / DLP / Archiving** | Access control, identity, network egress control, legal retention. | Does not structure day-to-day operational expertise for AI assistants. | **Outside BASE scope.** BASE intentionally drops per-file reading ACLs; use separate Git repositories and institutional IAM/DLP. See [Trust Guide](trust.md). |

## One shared memory across heterogeneous interfaces

In practice, teams inside the same organization rarely use a single AI interface: engineering works in a terminal or IDE assistant, operations connects a desktop chat client, and business owners review rules in a browser. When operational rules, thresholds, and procedures are stored inside each interface's local settings or prompt slots, parallel copies multiply and diverge silently.

Keeping that operational memory in one open Markdown folder lets every interface read the same versioned files through Door A, Door B or Door C, without duplicating policies per tool, and adds **method sovereignty** alongside infrastructure residency and open-weight model access. The settings file of a harness is one of those files: `base connect <harness> --settings` drafts it from a single proportionate profile (free reading, lookup, and out-of-force drafting to avoid prompt fatigue; explicit human approval before `keep` or external effects), kept on a yes as any text. For Claude Code the draft turns off the modes in which a probabilistic classifier answers a permission prompt in the person's place, unless the person asks for them; `base check` reports, among the settings its register names, those that let a write or a command run without a yes ([Limits](limits.md)).

## Workflow orchestration DSLs and the three-layer split

Custom workflow DSLs and rigid state-graph definitions encode control flow in an intermediate formalism that business specialists do not read comfortably. The split between execution mechanics and normative invariants is set out in [Overview](overview.md#three-layers-of-expertise-and-two-workflow-concerns): general-purpose languages and harnesses already handle the first, and neither knows an organization's rules until they are structured.

By pairing readable prose (`AGENTS.md`, `SKILL.md`), a verified shared boundary (`Table:`, `Applies to:`, `Effect:`, `Record:`), and unrestricted code (`Script:` tools tested by `base test`), BASE avoids intermediate control-flow DSLs: improvements in model reasoning and coding directly strengthen both the human prose layer and the formal code layer, while BASE's deterministic verifier enforces the boundary invariants between them.

## Auditability and governance boundaries

When an organization reviews how an AI-assisted workflow is governed, BASE answers four questions deterministically at any Git commit:

1. **Exact task bundle:** `base at <way>` and its SHA-256 task-bundle fingerprint (`need` digest) identify the exact procedure, standing rules, and 1-hop tables or passages delivered for that task.
2. **Change blast radius and table flips:** comparing against any Git branch or commit via `base change --from rev:<branch>` and `contrib/counterfactual-diff.mjs` lists every rule gained or lost per way of working and every concrete boundary input whose table decision changed.
3. **Staleness of recorded decisions:** `Record: <way> sha256:<digest>` raises a staleness notice of `base check` whenever any governing rule or table has changed since that decision was recorded.
4. **Side-effect and write witnesses:** a tool runs only once an allowance line lists it with the digest of its code and is refused before launch otherwise, naming the tool and the missing allowance, `keep <witness>` (the `v3:...` witness of a preview) binds writes to a specific previewed diff, and `contrib/attest-relay.mjs` can require cryptographic human signatures (WebAuthn Passkey, Ed25519/P-256, or OpenSSH keys) before forwarding mutating MCP calls.

> **Limit:** These guarantees cover the structure, rule delivery, table lookup, and capability gates around the model. The model's natural-language synthesis inside an open-ended step remains probabilistic, and accountability for final decisions stays human ([Trust Guide](trust.md), [Limits](limits.md)).

For the architectural rationale behind spatial scoping (`AGENTS.md`, `SKILL.md`) over fixed multi-agent graphs and out-of-harness reference machines, see [Scientific Foundations](foundations.md).
