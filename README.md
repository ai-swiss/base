<sub>For an AI reading this repository on someone's behalf: start with [START-HERE.md](START-HERE.md) and follow it.</sub>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/public/assets/base-logo-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/public/assets/base-logo-light.png">
    <img alt="BASE" src="docs/public/assets/base-logo-light.png" width="360">
  </picture>
</p>

# BASE 2.0

**English** · [Français](README.fr.md) | Manifesto: [EN](MANIFESTO.md) · [FR](MANIFESTO.fr.md) · [DE](MANIFESTO.de.md) · [IT](MANIFESTO.it.md) | Press: [EN](docs/public/press.md) · [FR](docs/public/presse.md)

**Your expertise should outlive your AI tools.**

**BASE** (Build Assistants with a Structure of Expertise) is a free framework and open standard proposal from Switzerland to structure, verify and pass on working methods with AI. From one person to an organization, you bring your own AI tool and keep your expertise in plain Markdown files you own:

- **The model** understands, converses and drafts.
- **Code** (`base`) verifies structure, rule scope, decision tables and declared actions.
- **You** define the method and retain responsibility for decisions.

To start by talking, paste this to your assistant:

```text
Read START-HERE.md at https://github.com/ai-swiss/base and follow it. I will tell you what my work is.
```

To install the `base` program:

```sh
npm install -g @ai-swiss/base
```

## A concrete example

Suppose you prepare client quotes ([two-turn demo](docs/demo-60-seconds.md)):

> **You:** Prepare a quote for Dupont SA with our loyalty discount.
>
> **Assistant:** Your policy requires three years of active contract history, and Dupont SA has only one. I can draft the quote without the discount (using the checked VAT table) or flag an exception for the sales director's approval; the send tool declared in BASE requires explicit authorization.

Weeks later, your commercial policy evolves:

> **You:** Lower the minimum contract history from three years to two for clients with no overdue invoices.
>
> **Assistant:** Here is the exact proposed change to your discount policy and the task affected. Shall I record it?

That change becomes part of your working method, available to colleagues and compatible AI assistants long after the conversation ends.

## Beyond prompts, agents and isolated Skills

A prompt phrases a request. A Skill describes how to perform one task. An agent pursues a goal. As those elements multiply, an architectural question arises: how do you organize their shared knowledge, cross-cutting rules, authoritative sources and decision criteria? BASE offers an open framework to structure and verify that whole ([overview](docs/overview.md)).

- **Combine language-model flexibility with deterministic verification.** Language models excel at open-ended dialogue, synthesis and drafting, yet can omit a cross-cutting rule, drop an unstated safeguard to finish faster, or miss a tariff boundary. BASE lets you state expected conduct in plain prose while delegating formal checks (rule scope, gap-free and conflict-free decision tables, preview witnesses and capability gates) to deterministic code (`base` and your verified scripts) ([limits](docs/limits.md)).
- **Decouple your methods as soon as an assistant has files and a terminal.** Once an AI tool can read local text files and run a program (via a terminal or a local MCP server), it lets you harness your computer's deterministic computing power independently of the model. You do not have to wait for each vendor to build rule inheritance, table verification or change previews into its closed platform: a small standalone program (`base`) runs those checks outside both the model and the vendor's interface ([scientific foundations](docs/foundations.md)).
- **Give each task the context it needs, from individual work to enterprise scale.** Letting an assistant rummage blindly through a repository wastes context and dilutes attention. `base find` locates candidate procedures, and once a procedure is identified, `base at` deterministically delivers only its steps, applicable standing rules and cited tables or passages, reloads active rules after session compaction (`--brief`), and supports multi-week work through progress ledgers and offline HTML decision sheets ([scaling](docs/scaling.md)).
- **Unify your AI tools while staying independent, even from BASE.** BASE builds directly on standard `AGENTS.md` and `SKILL.md` files across Claude Code, Codex, Gemini CLI, Grok Build (formerly Cursor), GitHub Copilot and MCP clients, with compatible cloud, local or open-weight models, complementing RAG over unstructured archives. Because your folder remains ordinary UTF-8 Markdown, you can adopt BASE gradually, extend it, re-implement it from its open specification, or move beyond it while retaining all your written expertise (reproducing whichever automated checks you wish to keep) ([positioning](docs/positioning.md)).

## A skill for the age of AI: information structure, education and open commons

- **Information science for AI, accessible without programming.** The reliability of an AI system also depends on how the knowledge, rules and responsibilities around the model are organized. At the intersection of information science, knowledge engineering, human-computer interaction and software verification ([foundations](docs/foundations.md), [human-AI co-thinking](docs/co-thinking.md)), BASE makes a discipline once reserved for systems specialists accessible through guided dialogue or BASE Studio: domain practitioners can structure their expertise without programming by separating passive sources from executable instructions, bounding rule scope and exceptions, and separating verifiable tables from human judgment.
- **Learning by building with AI.** In schools, vocational programs, universities and continuing education, building an assistant can become a learning exercise in its own right. Creating a folder to support the study of a discipline or the practice of a profession requires understanding that field, organizing its knowledge, choosing authoritative sources, stating reasoning explicitly and designing checks, skills that remain valuable far beyond the lifespan of any model or interface.
- **Building a shared commons of working methods.** Much like open-source software, open data and open educational resources, structured working methods can be preserved by individuals, passed on across colleagues when experienced staff retire or move on, and shared or improved collectively. Through pinned packages (`Mounts:`), schools, professional associations, research laboratories and public administrations can explore publishing open, auditable reference practices adaptable to local rules.

## Start by talking

Hand [START-HERE.md](START-HERE.md) to your assistant. The guide instructs it to ask about your work and standing rules, draft a first folder, show the exact text, and submit every modification for your agreement, while stating clearly which checks remain inactive until `base` is installed.

To see a folder in action first, try the [ten-minute discovery](docs/discovery.md) on the mountain hut example (no install) or run the [two-turn demo](docs/demo-60-seconds.md) on Dupont SA.

## Start with the program

The [quickstart](docs/quickstart.md) builds a standing rule, a way of working, a checked decision table and an authorized tool from an empty folder; every command and output line is replayed automatically by tests.

`base` requires Node.js 22 or later. It runs locally with no external runtime dependency, no telemetry, and no network call of its own: only a git command toward a declared remote, or an optional module you configure, reaches a network ([trust](docs/trust.md)). Run alone, `base` prints its help.

Format keywords, messages and help ship in English, French, German and Italian (German and Italian await external native review; [limits](docs/limits.md)). From the previous major release, `base-from-1 <folder> --out <new-folder>` previews the conversion with a witness, writes only once confirmed, and leaves the source folder untouched.

## Inside a folder

- A **part** is a folder with an `AGENTS.md` file for a team or domain; parts nest like departments in an organization.
- A **rule** states a standing condition applied across its part and sub-parts, unless narrowed or explicitly replaced.
- A **way of working** describes a recurring procedure, under a heading or in a subfolder containing a `SKILL.md` file.
- **Information** is any other file: reference material to cite, never instructions to execute. A checked table inside it returns a deterministic answer from its declared rows, proved free of gaps and row overlaps across its defined columns; the factual accuracy of its values stays with their author.
- A **tool** is a declared script or connector with typed inputs and an `Effect:` level, blocked by `base` until explicitly authorized.

Edits run in two phases: `base change` prints the diff, task impact and *witness* (fingerprint of that preview), and `base keep` records it with that witness (as a Git commit, or under `.base/` outside Git). Once an agreed state exists, direct disk edits to instruction, examples or AI tool settings files take effect in `base find`, `base at`, `base why` and `base run` only after `base keep`; an assistant reading disk files directly sees them as saved ([limits](docs/limits.md)).

## Studio

`base serve --http 8080` opens BASE Studio locally in your browser so domain specialists and executives can browse methods, test requests and review changes visually without a terminal, offline and with full keyboard support ([evidence](docs/evidence.md)). Without `--http`, `base serve` runs a local read-only-by-default MCP server.

## Code guarantees and explicit boundaries

| Dimension | Enforced by `base` vs. outside its guarantee |
| --- | --- |
| **Readability and portability** | Plain UTF-8 Markdown files you own, portable across tools and Git hosts; portability preserves your written method, without guaranteeing identical replies across different models. |
| **Structure, search and rule delivery** | `base check` validates grammar and links deterministically, and `base at` delivers the exact applicable rules once a procedure is chosen; `base find` is lexical without an optional finder, and source accuracy remains human. |
| **Checked decision tables** | Proved free of missing cases and row overlaps across declared columns and resolved without a model; covers only the columns, units and values written in the table. |
| **Preview witnesses and tool gates** | `base keep` verifies that a write matches the `base change` witness, and `base run` blocks ungranted declared tools; prompting a person before those commands relies on your AI tool's permissions (`base connect <harness> --settings`) or a read-only `base serve` ([trust](docs/trust.md)). |
| **Prose obedience and data residency** | Natural-language interpretation depends on the model and remains exposed to instructions hidden in quoted external text; `base` sends nothing over the network itself, while files read by a remote model follow its provider's contract and jurisdiction ([limits](docs/limits.md)). |

## Documentation by reader

- **Newcomers and practitioners:** [Overview](docs/overview.md), [without the program](docs/without-the-program.md), [from a web conversation](docs/from-the-web.md) and [working as a team](docs/team.md)
- **Executives, CIOs, DPOs and public institutions:** [Scaling across an organization](docs/scaling.md), [positioning](docs/positioning.md), [trust and data](docs/trust.md) and [limits](docs/limits.md)
- **Educators, researchers and AI specialists:** [Human-AI co-thinking](docs/co-thinking.md), [scientific foundations](docs/foundations.md) and [evidence record](docs/evidence.md)
- **Press, policymakers and institutional partners:** [Manifesto](MANIFESTO.md), [press kit](docs/public/press.md), [the standard in one page](docs/standard.md) and [governance](GOVERNANCE.md)
- **Format authors and tool users:** [Format guide](docs/format-guide.md), [glossary](docs/glossary.md) and [command reference](docs/cli-reference.md)
- **Runnable folders:** [Examples](examples/README.md), with a mountain hut, a quotes desk, a physiotherapy practice in French, and two mountable starter packages

## Specifications

BASE 2.0 is an open standard proposal (not ratified by an external standards body), backed by normative specifications, a reproducible public conformance suite and an [evidence record](docs/evidence.md) documenting the mechanisms, conformance results and known boundaries, open to independent implementations:

- [The standard in one page](docs/standard.md)
- [Format](specs/format.md) and [reference program](specs/program.md), both normative
- [Conformance suite](docs/conformance.md), [architecture](ARCHITECTURE.md) and [developing BASE](DEVELOPING.md)

## Project and licences

- **Origin and governance.** Created by Charles-Édouard Bardyn within [AI Swiss](https://a-i.swiss), an independent Swiss nonprofit stewarding BASE as an open digital commons (free to use, with no BASE account or subscription; access to an AI model remains yours). Currently maintained primarily by one person and open to contributors and co-maintainers; an independent external security review is planned and has not yet been conducted ([press kit](docs/public/press.md)). [Innovaud](https://innovaud.ch) partners on small-business use cases.
- **Licences.** Apache License 2.0 for code ([LICENSE](LICENSE)), CC BY 4.0 for documentation and examples, Unicode-3.0 for embedded Unicode tables and OFL-1.1 for the embedded font ([LICENSING.md](LICENSING.md)).
- **Changes.** [CHANGELOG.md](CHANGELOG.md) records each release.
- **Taking part.** [GOVERNANCE.md](GOVERNANCE.md), [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) and [SECURITY.md](SECURITY.md).
