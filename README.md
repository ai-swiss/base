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

AI models shift every quarter and tools every year; an AI deployment holds up over time through the structure built around them. **BASE** (Build Assistants with a Structure of Expertise) pairs the flexibility of language models with the guarantees of code in plain Markdown files you own: you structure all your work with AI, refine it week after week by talking, and let a local program check what a model cannot guarantee alone.

To start by talking, paste this to your assistant:

```text
Read START-HERE.md at https://github.com/ai-swiss/base and follow it. I will tell you what my work is.
```

To install the `base` program:

```sh
npm install -g @ai-swiss/base
```

## Why BASE

- **Combine model intelligence with code guarantees.** Language models excel at open-ended requests, dialogue, drafting and coding, yet their probabilistic nature prevents them from guaranteeing on their own that a cross-cutting rule is always loaded, that a tariff table covers every case, or that a sensitive action stays blocked. BASE gives language and contextual judgment to the model, and exact guarantees to code (`base` and your checked scripts) ([limits](docs/limits.md)).
- **One owned structure across all your AI tools.** Your working methods stay readable in plain Markdown files under your control, free from closed SaaS consoles and custom internal agent frameworks that become costly to maintain. The same folder guides your coding and chat assistants (Claude Code, Cursor, Codex, Gemini CLI, GitHub Copilot, MCP clients), using any cloud, local or open-weight model you choose.
- **A living method refined week after week by conversation.** Reliable deployments grow from real cases over time. Whenever an error or edge case appears, you tell your assistant how that case should be handled: it drafts the adjustment, previews the exact text and affected tasks, waits for your yes, and keeps the folder clean as it grows (`base check` flags structural simplifications, due reviews and decisions whose governing rules changed).
- **Complex work sustained over time, with the right context at the right moment.** Letting an assistant rummage through a whole repository wastes context and drops standing rules when long sessions compact. BASE delivers only the steps, rules and tables a task needs (`base find`, `base at`), combines multiple domains in one lookup, reloads active rules cleanly upon resuming (`--brief`), and supports multi-week work through deterministic progress ledgers and offline HTML decision sheets.

## Start by talking

[START-HERE.md](START-HERE.md) is an instruction page to hand to your assistant. It asks what your work consists of and what rule must always apply, prepares a first folder, shows you the exact text, and writes it only after your agreement. This works with plain files alone, in a chat window or in a coding tool; the page also states clearly what remains unchecked until the `base` program is installed.

To see a concrete folder in action before creating your own, try the [ten-minute discovery](docs/discovery.md) on the mountain hut example (nothing to install) or run the [two-turn demo](docs/demo-60-seconds.md) on Dupont SA.

## Start with the program

The [quickstart](docs/quickstart.md) starts from an empty folder to set up a standing rule, a way of working, a checked decision table and a tool gated by an explicit allowance. Every command and printed line on that page is replayed automatically by the tests.

The program requires Node.js 22 or later. It runs on your machine with no external dependency and no telemetry, and opens no network connection of its own: only a git command toward a remote you declared, or an optional module you plug in (for example to call a model during semantic search or evaluation), reaches a network ([trust](docs/trust.md)). Run alone, `base` prints its help.

Format headings and fields, messages and help ship in English, French, German and Italian; German and Italian have not yet been reviewed by native speakers outside the project ([limits](docs/limits.md)). Coming from the previous major version, `base-from-1 <folder> --out <new-folder>` previews the conversion with a witness (a fingerprint of what was shown), writes the new folder only once that witness is confirmed, and never modifies the source folder.

## What a folder holds

- A **part** is a folder containing an `AGENTS.md` file, for one team or area of work. Parts nest inside parts, as a department sits inside a company.
- A **rule** states a standing condition and what must hold. It applies to every task in its part and its sub-parts, unless its scope is narrowed or a more specific rule replaces it.
- A **way of working** describes the steps of a recurring task, under a plain heading or in a subfolder with a `SKILL.md` file.
- **Information** is every other file in the folder: reference material to read and cite, never an instruction to execute. A checked table placed in such a file gives an exact answer, with no gap and no overlap.
- A **tool** is a declared script or connector with typed inputs and an `Effect:` level. It can run only after your explicit authorization on the script's exact code or on the shown call.

Every edit runs in two phases: `base change` prints the exact preview and its *witness* (the fingerprint of that preview), and `base keep` records the change with that witness. Git is optional: inside a Git repository `base keep` creates a commit; outside Git it keeps the agreed state under `.base/`. Once an agreed state exists, a direct disk edit to an instruction file, an examples file or an AI tool's settings file takes effect in `base find`, `base at`, `base why` and `base run` only after `base keep` keeps it; an assistant opening files directly on disk sees the modified file as saved ([limits](docs/limits.md)).

## Studio

`base serve --http 8080` prints a local address to open in your browser. BASE Studio lets you browse the folder, test a request and review a change without using the terminal: the server listens on your machine only, the page runs without loading any external resource, and every action works from the keyboard ([evidence](docs/evidence.md)). Run without `--http`, `base serve` starts a local Model Context Protocol (MCP) server, read-only by default.

## Documentation

- **Core concepts and reference:** [Overview](docs/overview.md), [Glossary](docs/glossary.md), [Format guide](docs/format-guide.md) and [command reference](docs/cli-reference.md)
- **Daily practice and scale:** [Working as a team](docs/team.md), [from a web conversation](docs/from-the-web.md), [without the program](docs/without-the-program.md) and [scaling across an organization](docs/scaling.md)
- **Governance, data protection and proof:** [Trust and data](docs/trust.md), [limits](docs/limits.md) and [evidence](docs/evidence.md)
- **Scientific thesis and landscape:** [Foundations](docs/foundations.md), [human-AI co-thinking](docs/co-thinking.md) and [positioning](docs/positioning.md)
- **Runnable folders:** [Examples](examples/README.md), with a mountain hut, a quotes desk, a physiotherapy practice in French, and two mountable starter packages

## Specifications

- [The standard in one page](docs/standard.md)
- [Format](specs/format.md) and [reference program](specs/program.md), both normative
- [Conformance suite](docs/conformance.md), [architecture](ARCHITECTURE.md) and [developing BASE](DEVELOPING.md)

## Project and licences

- **Origin.** BASE was created by Charles-Édouard Bardyn within [AI Swiss](https://a-i.swiss), an independent Swiss nonprofit association that stewards it as an open commons. [Innovaud](https://innovaud.ch) contributes as a partner seeding small-business use cases.
- **Licences.** Apache License 2.0 for code ([LICENSE](LICENSE)), CC BY 4.0 for documentation and examples, Unicode-3.0 for embedded Unicode tables and OFL-1.1 for the embedded font. [LICENSING.md](LICENSING.md) gives the full breakdown.
- **Changes.** [CHANGELOG.md](CHANGELOG.md) records what each release changes.
- **Taking part.** [GOVERNANCE.md](GOVERNANCE.md), [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) and [SECURITY.md](SECURITY.md).
