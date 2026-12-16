---
track: governance
audience: "journalists, partners, public institutions"
role: press-kit
next: "docs/evidence.md, docs/limits.md, docs/foundations.md"
---
# Press Kit

*Version française: [docs/public/presse.md](presse.md)*

Generating text costs less and less; keeping control of it remains demanding. BASE is an open framework proposing a plain-text standard (not ratified by an external standards body) for describing working methods with AI, paired with an open-source reference program executed locally on your machine and stewarded by AI Swiss. This kit gathers stable public facts for release `2.0.0`.

## In one sentence

BASE (Build Assistants with a Structure of Expertise) pairs an **open plain-text format** for writing down rules, ways of working, checked tables, and tools in Markdown files you own with an **open-source, locally executed reference program** (CLI, MCP server, BASE Studio) that enforces in code the exact guarantees a language model cannot provide on its own.

## The problem

Generative AI has driven the cost of a plausible draft toward zero while leaving verification just as demanding: wherever AI delivers reliable results in software or mathematics, model generation is paired with an external verifier, whereas in most everyday work no compiler exists and no model knows an organization's internal rules, thresholds, or exceptions. Waiting for a stronger model is therefore not enough, and durable AI training shifts toward the science of human-AI interaction and structuring information. At the same time, vendor lock-in is moving from models and data to working methods themselves: built-in assistant memory keeps whatever a tool selects, whereas an explicit written method preserves what a team chose to state and review. Without an owned plain-text structure, rules scatter across proprietary interfaces, nobody can tell what was verified, and organizations hand control of their working methods to tools they do not own.

## The four objects

- The **method** is how work is done: steps, authoritative sources, standing rules, checks, and human approval points.
- The **BASE 2.0 format** records that method and its relationships in plain Markdown files owned by the person or organization.
- The **reference state** is the versioned, approved folder. The reference program verifies it deterministically, computes exact rule delivery, and exposes it to any compatible AI tool.
- The **execution** is what an AI model, tool, or integration actually does from that reference. It varies with the model, inputs, permissions, and host harness.

As soon as an AI assistant has a terminal or an MCP connection, these checks and rule delivery are computed locally, outside the AI platform's internal mechanics. BASE uses no proprietary agent workflow language. It spans three complementary layers: readable prose for human intent and accountability, decision tables that people read and software proves complete, and ordinary code for calculations, tested by the program.

The reference program distinguishes an instruction, which an AI model follows fallibly, from a mechanism that software enforces when an action passes through the command line, the MCP server or BASE Studio. It sets two decision points. Before any file write, it shows a preview, and the write needs a confirmation bound to that exact preview. Before any tool call with an external side effect, the call is blocked until an explicit permission covers it.

The core runs on Node.js (at the minimum version that `package.json` names under `engines`), as a single file with no runtime dependency. Normative specifications and a reproducible conformance suite back it.

## What BASE is not

- **It does not replace enterprise security or compliance platforms:** IAM, SSO, RBAC, DLP and legal archiving remain with the organization, and the format carries no machine-checked field for document owners or retired-procedure successors (review authority lives in Git and `CODEOWNERS`).
- **It does not guarantee model accuracy or prose obedience:** software guarantees rule delivery and table lookup, while how a model interprets natural-language prose remains probabilistic.
- **It does not prove by itself that a person read an approval:** a cryptographic witness proves what a preview printed, and on a command line BASE cannot tell who typed a grant; the human gate rests on a harness that prompts the person, or a server started without `--write` and `--run`.
- **It is not a hosted service or a model:** model choice, inference hosting and data jurisdiction remain outside the repository.

## Origin and governance

BASE was **created by Charles-Édouard Bardyn** (Chief Scientific Officer, VP, and cofounder of **[AI Swiss](https://a-i.swiss)**, an independent Swiss nonprofit association). It is currently maintained by one person under AI Swiss stewardship and is open to contributors and co-maintainers; an independent external security review is planned and has not yet been conducted. [Innovaud](https://innovaud.ch), the innovation promotion agency of the Canton of Vaud, is a partner helping seed SME use cases. BASE is an **open standard proposal** and an **open commons**, not an officially ratified norm: its open licenses (Apache-2.0 / CC BY 4.0) guarantee that published versions remain permanently available and forkable, without guaranteeing ongoing maintenance. The deterministic format and lookup mechanisms were settled through explicit hypotheses and benchmark measurements on synthetic test corpora ([Scientific Foundations](../foundations.md), [Evidence Record](../evidence.md)), and the whole stays open for researchers and practitioners to test and extend across further tools and models ([Limits](../limits.md)).

## License and availability

- Four licenses: **Apache-2.0** for code, **CC BY 4.0** for documentation and content, **Unicode-3.0** for the embedded Unicode character tables (version listed in `suite/MANIFEST`), and **OFL-1.1** for the embedded Inter font (see [Licensing](../../LICENSING.md)).
- Public repository: [github.com/ai-swiss/base](https://github.com/ai-swiss/base); first steps in the [15-Minute Quickstart](../quickstart.md).

## Quotes

Apart from the epigraph of the [Manifesto](../../MANIFESTO.md), attributable quotes are not published in this repository. A dated quote or a public statement must be confirmed by AI Swiss.

## Visuals and demos

Official logos live in [public assets](https://github.com/ai-swiss/base/tree/main/docs/public/assets) under CC BY 4.0 (recommended attribution: "BASE, by AI Swiss, https://a-i.swiss"). Runnable examples in [`examples/`](../../examples/) (`Dupont SA` and `Cabane du Grand Lue` are fictional demonstrations) support local demonstrations; observed replies still depend on the chosen model and runtime.

## Useful facts

- Audience: independent professionals, SMEs, teams, and institutions; designed first for French-speaking Switzerland, then for an international audience.
- Approach: local execution on your machine, cognitive sovereignty over working methods around models (complementary to, never a substitute for, data sovereignty), pairing model flexibility with code verification under human decision.

Please verify any dated milestone or figure with AI Swiss ahead of publication.

## Press contact

Send media inquiries through the [official AI Swiss channel](https://a-i.swiss) with your topic, deadline, outlet, language, and format.
