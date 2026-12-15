---
track: science
audience: "researchers, computer scientists, systems architects"
role: thesis
next: "docs/evidence.md, docs/limits.md, specs/format.md"
---
# Scientific Foundations: Human-AI Co-Thinking, Delegated Checks, and Nested Machines

*Version française: [docs/fr/fondements.md](fr/fondements.md)*

Language models have driven the marginal cost of plausible prose toward zero while leaving the cost of verifying correctness intact. Seeking reliability from the model alone leads to a dead end: by nature, a probabilistic model cannot guarantee the exact reach of a rule, the absence of gaps or overlaps in a decision table, or the exact list of tasks affected by an edit, and handing those checks to a second model only produces one more inference to verify. Starting from **human-AI co-thinking**, BASE 2.0 sets out a hybrid architecture: as soon as an AI harness (the host tool around the model) can read UTF-8 files and run a local program, every **decidable check** is handled by deterministic code outside the model and vendor interface, pairing exact algorithms, model interpretation, and human decision-making each in its proper domain.

For the normative rules, see [specs/format.md](../specs/format.md) and [specs/program.md](../specs/program.md). For reproducible build checks and benchmark figures, see the [Evidence Record](evidence.md). For every explicit non-guarantee, see [Limits and Open Questions](limits.md).

## 1. Systemic reliability and the framework of human-AI co-thinking

In engineering, **reliability is built**: through error detection (verification) and correction. Traditional software gave guaranteed accuracy at the cost of rigid programming. Language models drop the marginal cost of plausible prose toward zero, at the cost of reliability. Even where AI systems solve hard coding or mathematical problems, their reliability comes from an external deterministic verifier (a compiler, a test suite, a formal proof checker) rejecting invalid candidates, whereas in operational, legal, educational, clinical, or administrative work no such compiler checks the output by default. Unchecked claims accumulate into **verification debt**. BASE keeps verification outside the model: what a program can decide (the reach of a rule, the completeness of a table, the exact effect of an edit) is computed by a deterministic program, which gives the same answer on the same bytes. None of these checks is given to a model, the first or a second one: the reading of one model by another is one more reading to check, and what no program can decide stays with a person. Human monitors are no reliable safeguard on their own: studies of automation report complacency and bias even among experienced operators (Bainbridge, 1983; Parasuraman & Manzey, 2010).

The framework of human-AI co-thinking and the fields it draws on are set out in [Human-AI Co-Thinking: Framework and Principles](co-thinking.md); the [BASE Manifesto](../MANIFESTO.md) states the commitments of the project. Principle 14 of co-thinking ("Don't let the tool dictate the process", [co-thinking, section 3](co-thinking.md#v-method-over-tools)) matters most here. Reliability depends on the whole arrangement around a model, so work splits across three verification regimes. **Deterministic algorithms** give formal guarantees (Principle 7). **Structured protocols** carry multi-step context and ways of working (Principles 6, 8, 9, 10). **Human judgment** answers for intent and reality (Principles 1, 2, 4).

Principle 14 meets a practical obstacle when AI products lock instructions inside proprietary interfaces. The model itself then has to interpret rule inheritance, numeric thresholds, and the reach of a change. At the scale of a team or an institution, co-thinking needs plain-text files where every decidable invariant is computed by a deterministic program, outside both the model and the vendor interface.

## 2. The narrow waist: when an AI harness exposes a computer

Closed AI agent platforms tie an organization's working methods to vendor-specific internals: proprietary system-prompt slots, opaque retrieval chunkers, custom skill loaders, and incompatible rule-precedence heuristics. BASE does not wait for every vendor harness to build hierarchical rule inheritance, disjoint decision tables, or preview witnesses into its own internals.

It needs two generic primitives from a harness:

1. **Plain UTF-8 files** in a local workspace; and
2. **Program execution**, either via a POSIX terminal (`node dist/base.mjs ...`) or via a standard local tool protocol such as MCP (`base serve`).

The claim BASE relies on is narrow. Once a harness can run a local program or call an MCP server, every **decidable check** (a rule's reach, a table's completeness, the exact effect of an edit) can be computed outside the model by a deterministic program. The model keeps what no program can decide. The design follows a familiar pattern of systems design, the narrow waist (a minimal interface that decouples what lies above it from what lies below). The cases below are analogies that illustrate the pattern; they are no proof of the claim:

- **Operating system processes and byte streams** decoupled compilers, databases, and user-space tools from kernel internals;
- **Internetworking packets** decoupled application protocols above from physical links below;
- **Git** defined a content-addressed, distributed state machine over ordinary files with a stable command-line interface, which any editor and any hosting forge can drive;
- **Standalone compilers and language servers** decoupled language semantics and type checking from text editors.

BASE 2.0 applies the same move to AI-assisted expertise. It ships a zero-dependency, deterministic reference machine (`dist/base.mjs`) that any terminal- or MCP-capable harness can invoke on plain Markdown folders.

## 3. Nested machines: four layers, each in its computational class

Once a program can run beneath the harness, machines can be nested. BASE 2.0 separates "the AI" into four distinct interpreters, each restricted to what its computational class can guarantee. Each layer is designated by its name:

| Layer | Computational nature | What it holds and guarantees |
| --- | --- | --- |
| **Host** (harness, OS, Git, forge) | Interactive system & versioned storage | Workspace files, Git history and branches, identity and merge rules on a forge. The host also shows the **consent prompt** before a write or an effectful command runs (`specs/program.md`). |
| **Model** (any cloud or local LLM) | Probabilistic sequence model | Open-ended natural-language interpretation. It maps a person's words to candidate lookups, evaluates prose conditions, and drafts responses. It asks one clarifying question when a choice is open. It translates mechanical prints into the words of the work. |
| **BASE machine** (pure folder-evaluation function `M` + the operations of the interface + Studio) | Pure deterministic state function & capability gate | Bit-identical folder validation (`check`). Scoped rule delivery (`at`, `why`) and rule-safe context packing (`--pack`). Overlap-free and exhaustive decision tables (`Table:`). Lexical lookup (`find`). Diffs of what a change reaches (`change`, `change --from`). Preview witnesses (`v3:...`) that bind the state before, the state after and the exact edits. Allowance lines that pin each tool to the digest of its code, by the level of its `Effect:` line (refused before launch when no allowance lists it). |
| **Tools** (`Script:`, `Connector:`, `studio-cothinker`) | Domain sub-machines & zero-trust UI frames | **Outward:** scripts (`Script:`) run by BASE, and host connectors (`Connector:`) that the host calls, both under explicit effect grants. A script runs with the user's rights and network: BASE is no OS sandbox. **Inward:** BASE Studio is the local browser workshop (Door C). There, the optional `contrib/studio-cothinker/` drawer embeds a model in an opaque null-origin `<iframe sandbox="allow-scripts">`. That frame can only `read` and `propose`, and it is removed before any write confirmation opens. |

This nesting explains the **lock ladder** taught in the shaping guide (the page `shape/add-a-rule`, read with `base -C <guide> at shape/add-a-rule`). It also explains why BASE avoids bespoke agent workflow DSLs. The three layers of authored expertise, and the split between execution mechanics and normative invariants, are set out in [Overview](overview.md#three-layers-of-expertise-and-two-workflow-concerns). As the cost of a single mistake rises, a team moves a constraint up the four levels of the ladder, as the guide numbers them. Level 1 is prose guidance (read by the model). Level 2 is a rule delivered by scope (BASE machine and model). Level 3 is a model-free checked table or pure tool (BASE machine and tools). Level 4 is a capability grant or a human sign-off (BASE machine and host).

## 4. Beyond fixed agent personas: place, scope, and the pure function `M`

Many AI frameworks model an organization as a graph of named agent personas ("the sales bot", "the legal bot", "the finance bot") passing natural-language messages to one another. In real work, cross-cutting constraints emerge mid-task: preparing a commercial quote suddenly crosses a discount threshold, an export restriction, or a seasonal policy. Partitioning knowledge across isolated personas forces a trade-off between **omission** (the active persona never sees another department's rule) and **coordination drift** (stochastic multi-agent handoffs multiply token cost, latency, and verification burden). BASE does not count on a request to repeat what must always hold. A condition that holds whatever the task is written once, as a rule under `## Rules`, apart from the steps of any way of working; `base at <way>` delivers with the steps each rule that applies to that way of working, and when a token budget is set it refuses the call if a delivered rule does not fit, so that none is dropped in silence. The program guarantees the delivery; whether the model obeys a prose rule lies outside it ([Limits](limits.md)).

BASE 2.0 replaces fixed agent personas with **three format laws** (`specs/format.md`):

1. **Position is scope.** A folder carrying `AGENTS.md` is a **part**. Rules in a part reach every way of working (`<slug>/SKILL.md`, or a `###` heading under `## Ways of working`) nested in that part or below, unless narrowed by `Applies to:`, superseded via `May be replaced.` / `Replaces:`, or pulled across parts via `Adopts:`.
2. **File and heading decide the kind.** `AGENTS.md` is a part's face (its entry file, where `## Rules` and `## Ways of working` type each `###` item), `SKILL.md` is a skill file (a way of working, followed only when it carries `Use when: (followed only)`, holding `## Tool: <name>` sections), `examples.md` holds finding examples, a `.md` file starting with `<!-- BASE view ` is a generated map (`INDEX.md`), and every other file is **information** (data to cite and digest, never instructions to obey).
3. **One pure function produces all facts.** A staged reader `M(state)` maps the exact byte tree of a folder to a canonical sorted stream of JSON-line facts and a single SHA-256 state digest (`specs/format.md`). The byte tree is taken from the disk (`disk`, `dir:<folder>`) or from a Git revision (`rev:<rev>`). An operation can also take a stored facts text (`facts:<file>`), the output of an earlier `M`, in place of running `M`.

When a task spans multiple concerns, `base at <way> <other-way>` computes the exact union of standing rules delivered to those ways of working, together with the checked tables and information passages those rules cite at one hop. A set of invariants characterizes `M` ([specs/format.md](../specs/format.md)). Some hold by definition; the others are properties tested on generated states. They include independence from traversal order, input locality, and monotonicity of unbroken delivery. `Adopts:` reaches one step and is not transitive, and `Replaces:` never reinstates a rule. The digest of a task bundle is exact (`need`: the closed set of texts a way of working receives), and view-page bytes are deterministic.

## 5. The dual boundary: what no external machine can prove alone

A scientifically defensible architecture must state its **impossibility boundaries** as clearly as its guarantees. Because `dist/base.mjs` runs as a deterministic user-space program alongside a probabilistic model and inside a host environment, two boundaries are irreducible:

1. **The semantic boundary (Model-bound).** No pure function of folder bytes understands open-ended human intent, guarantees that an assistant will call the right tool, or forces a language model to obey natural-language prose once delivered into its context window. Because current language models process instructions and quoted data in a single token context, an imperative sentence hidden inside an information file can still influence model behavior despite kernel rules instructing the model to treat information strictly as passive data (observed in an internal small-model evaluation; [Limits](limits.md)). In **Door A** (plain files without running `dist/base.mjs`), the host harness's own file loader only approximates `M`'s rule delivery ([Limits](limits.md)).
2. **The authority and confused-deputy boundary (Host-bound).** A program called *by* an assistant harness cannot prevent that harness from bypassing it with raw shell commands or direct file edits, and separating designation from ambient shell authority creates the classic confused-deputy boundary (Hardy, 1988). Likewise, on a command line, `dist/base.mjs` cannot distinguish whether `keep <witness>`, `allow --expect` or `run --expect` was typed by a human or synthesized by an unattended agent: a witness cryptographically binds the before-state digest, target digest, and diff printed by a preview, proving *what the preview showed*, never *who read it*. Physical restraint against unapproved writes or side effects therefore resides in the **host gate**: interactive command approval in the harness, OS-level sandboxing, or starting `base serve` without `--write` and `--run` ([Trust Guide](trust.md)).

## 6. Hypothesis-driven design and open research agenda

To ensure that BASE 2.0's mechanisms rest on portable computer-science invariants, independent of a prompt tuned for a single vendor snapshot, four core subsystems were settled by testing explicit structural and algorithmic hypotheses on synthetic benchmark corpora up to diminishing returns (protocols, sample sizes, and exact figures in the [Evidence Record](evidence.md)):

- **Specification closure through independent readers.** Successive implementations of `M` were written by language models from the prose of `specs/format.md` alone, with no access to the conformance vectors or the reference code. Each disagreement exposed an ambiguity of the prose, which was then removed, until first-run byte-exact agreement converged on the benchmark states. The [Evidence Record](evidence.md) gives the counts.
- **Hierarchical progressive disclosure (`pages-3`) versus harness hooks.** Controlled multi-turn trials across large multi-part trees showed why `PostToolUse` hooks on file-read tools fail in shell-capable harnesses (models routinely read files via shell utilities, bypassing the hook) and why compact generated `INDEX.md` maps carrying `Names:` and one-line rule links (`pages-3`, the generated map profile that lists a part's ways of working by name) match flat-folder accuracy at substantially lower byte read volume while preventing the model from answering from the map without opening `SKILL.md`.
- **Rule-safe context packing (`at --pack`).** Under tight token budgets, naive outgoing-link traversal drops standing rules (which reach tasks through their scope, with no outgoing link from the task), while undirected graph traversal re-injects superseded parent rules. Two-phase packing locks every mandatory delivered rule first, ranks supporting material in deterministic priority tiers, and refuses the call as soon as a rule does not fit: no rule is dropped in silence.
- **64-bit integer lexical-graph retrieval (`contrib/find-bm25f.mjs`, Annex D).** Combining field-weighted BM25F, character 3-grams, and 1-hop `M` graph edges in exact 64-bit integer arithmetic with coverage-weighted rank fusion and quarter-octave fanout dampening (`hub(F)`) let no hub page through on the hub-trap queries of one synthetic corpus ([Evidence Record](evidence.md)). The integer arithmetic gives bit-identical rankings in JavaScript and Python on the Annex D vectors that are tested.

Design-phase conversations ran in a single host harness, and the logged runs on the shipped kernels recorded in `data/readings.tsv` applied no decision rule: `data/kernels.tsv` therefore marks the played kernels `trial` (signal only) and the remaining variants `not measured`. Four research directions are open to the scientific and engineering community:

1. **Cross-harness and cross-model behavioral benchmarks**, using the evaluation bench (`scripts/bench`) and the content-addressed `base.run-store.v1` format to measure rule adherence, tool invocation, and abstention across diverse harnesses and open-weight or frontier models;
2. **Defenses against indirect prompt injection** inside quoted information files;
3. **Controlled ablation studies on operational kernels** under strict word-budget constraints;
4. **Human-factors studies of structured human-AI co-thinking**, measuring how domain specialists outside the project author folders, interpret deterministic error, notice, and refusal diagnostics, and allocate constraints across prose rules, checked tables, and tools.

## 7. References

The references of human-AI co-thinking (Shannon, Clark and Brennan, Wiener, Ashby, Locke and Latham, Bai et al., Bainbridge, Parasuraman and Manzey, Bjork and Bjork, Risko and Gilbert) are listed in [Human-AI Co-Thinking](co-thinking.md#5-references).

- Hardy, N. (1988). The Confused Deputy: (or why capabilities might have been invented). *ACM SIGOPS Operating Systems Review*, 22(4), 36-38.

Next: [Evidence Record](evidence.md) · [Limits and Open Questions](limits.md) · [specs/format.md](../specs/format.md)
