---
track: start
audience: "everyone"
role: reference
next: "docs/quickstart.md, docs/overview.md"
---
# Glossary (BASE 2.0)

*Version française: [docs/fr/glossaire.md](fr/glossaire.md)*

BASE 2.0 replaces ad-hoc piles of "agents" and "prompts" with a small, orthogonal vocabulary grounded in plain folder structure.

## Core objects in a folder

| Term | Plain meaning | Where it lives | Held by |
| --- | --- | --- | --- |
| **Part** | One area of work (company root, department, or team). Parts nest inside parts. | Any folder with an `AGENTS.md` file (its **face**). | The folder itself (plain in Studio) |
| **Way of working** | How one recurring task is carried out, step by step. | A heading under `## Ways of working` in `AGENTS.md`, or a `<slug>/SKILL.md` folder. | Read by the AI model (dashed outline in Studio) |
| **Followed only** | A way of working that is a step of others and no task of its own: other ways of working include it with a `Follows:` line, and it is never proposed for a task. | The line `Use when: (followed only)` under its title, in a face or in a `SKILL.md`. | Read by the AI model (dashed outline in Studio) |
| **Rule** | One standing condition and what holds when it is true. Delivered automatically to every way of working in its scope unless replaced. | A heading under `## Rules` in `AGENTS.md`. | Delivery computed by software; prose followed by model (dashed outline in Studio) |
| **Information** | Reference material: policies, price sheets, notes, client facts. Content to report, never instructions to follow. | Any other file, Markdown or not. A generated `INDEX.md` page is a view, not information. | Plain content (no outline in Studio) |
| **Table (checked)** | A decision table whose keys, ranges, and completeness are proven mechanically (`Table:`, `Ranges:`, `Decides:`). | A passage (a heading and its lines) of an information `.md` file. | Computed by software (solid outline in Studio) |
| **Tool** | A script (`Script:`) or host connector (`Connector:`) with typed `Input:` lines and optional `Effect:` declaration. | A `## Tool: <name>` section inside a skill folder (`SKILL.md`). | Checked by the program, which refuses the call without a grant when the tool declares an effect (solid outline in Studio) |
| **Record** | A dated trace of a completed task pinned to the exact digest of the rules and texts that governed it (`Record:`). | A passage of an information `.md` file; `base check` emits staleness notice `N401` once the texts it was made under change. | Freshness checked by software (solid outline in Studio) |

## Boundaries and guarantees

- **Mechanism:** Something `dist/base.mjs` computes or enforces deterministically (structure, table completeness, rule delivery, witness verification, and ungranted-`Effect:` refusal `R06`).
- **Harness:** The host tool around the model (Claude Code, Cursor, Codex, MCP client, OS, Git). BASE never requires custom harness plugins beyond generic file, terminal, or MCP tools.
- **Instruction:** Natural-language guidance read by the AI model (rules, steps, kernel wording). Valuable and transparent, never a mathematical lock.
- **Witness (`v3:...`):** A 256-bit content-addressed token tying the folder state before a change, the state after, and the exact edits. `base keep <witness>` writes nothing if the folder or the change is no longer the one shown (stale-witness refusal `R05`, which names what differs and prints no witness). It proves what a preview printed, not that anyone read it.
- **Grant (`base allow "<capability> (local)"`):** A capability and a level that cover the tools whose `Effect:` line names that capability at that level or below. `base allow` shows the tools it covers and, on the person's yes, writes the allowance line that holds each with the digest of its code, so a tool added or changed later is asked for again. It is the person's to give. On the command line, BASE cannot tell who typed it (see [Limits](limits.md#3-data-sovereignty-depends-on-your-model-provider-and-tools)).
- **Delivery:** The exact set of rules reaching a way of working, taking nesting, `Applies to:`, `May be replaced.`/`Replaces:`, and `Adopts:` into account.

## More words of the documentation and of Studio

| Term | Meaning |
| --- | --- |
| **Face** | The `AGENTS.md` of a part: its title, its description, and its rules and its ways of working. |
| **Passage** | A heading of an information file with its lines, down to the next heading of the same or a higher level. |
| **Address** | The name of one thing, as `find` prints it: a relative path with at most one `#` (`reception/group-booking`, `vat.md#swiss-vat-rates`), or a table row (`vat.md#swiss-vat-rates[standard]`). |
| **Example** | A line of `examples.md` (a request and the ways of working that should answer it), or a row of a tool's table (inputs and what the tool `gives`). |
| **Replaced** | A rule that another rule, written with `Replaces:`, takes the place of for a way of working. Only a rule marked `May be replaced.` can be replaced. |
| **Adopted** (Studio: *Delivered from beside*) | A rule a part receives through an `Adopts:` line in its head, from a part that is not above it. |
| **Package** | A part with its own `BASE:` line, mounted by a holder with a `Mounts:` line pinned to a digest. A package brought in by a `fetch` edit, shown by `base change` and written by `base keep`, keeps its origin in `packages.md`. |
| **Finding** | What `check` reports: an error (`E...`, the folder must be repaired; Studio: *To repair*) or a notice (`N...`, the folder stays valid). |
| **Refusal** | A call the program does not carry out (`R01` to `R09`), with a line that starts `refused:` and says why, whatever the exit code. |
| **Index page** (view) | A generated `INDEX.md` that lists what a part holds, written by the program when the root declares `Views: pages-3.`; never edited by hand. |
| **Kernel** | The fixed text in the folder's language (English, French, German or Italian) that tells an assistant how to work in the folder: `start` writes one as the description of the root `AGENTS.md`, and `base serve` sends its own to MCP clients. |
| **Fingerprint** | The digest of the exact contents of the folder (`tree hash`) or of one text; it changes as soon as one byte changes. |
| **Due date** | A `Due:` line; `base check --on <date>` lists what is due on or before that date (Studio: *Open work*). |
| **Finding module** | An optional command, given by `--finding` or the configuration, that answers the requests of `examples.md`; `contrib/` ships two. |
| **Run store** (Studio: *Runs*) | The folder that the evaluation bench (`scripts/bench`) writes outside the BASE folder, and that `serve --runs` shows. |
| **Door A, B, C** | The three ways into one folder: plain files read by any assistant that opens a folder (A), the `base` program on the command line or as an MCP server (B), and BASE Studio in a local browser (C). |
| **BASE Studio** | The local workshop that `base serve --http <port>` opens on `127.0.0.1`; `serve --export <file>` writes a read-only snapshot of it (an *exported view*). |
| **Issue (of the standard)** | A published edition of the format, named by two numbers (`2.0`); `base version` prints it on its line `issue:`. Not to be confused with an issue in the project's tracker. |

## Fixed format tokens

Structural headings (`## Rules`, `## Ways of working`, `## Tool:`) and field tokens (`BASE:`, `Use when:`, `Table:`, `Ranges:`, `Decides:`, `Applies to:`, `May be replaced.`, `Replaces:`, `Adopts:`, `Mounts:`, `Ignore:`, `Effect:`, `Input:`, `Script:`, `Connector:`, `Due:`, `Record:`, `Names:`, `Meta:`) are read in English, French, German and Italian (`## Règles`, `Quand:`, `Décide:`; `suite/words.tsv` lists every form), and each form gives the same facts, so a BASE 2.0 folder stays portable across tools and teams. `BASE:` has one form, and so do the words inside a value with a closed grammar (the parentheticals of `Effect:`, the types of `Input:`). Six tokens in table cells and lines have one form too:

| Token | Where | Meaning |
| --- | --- | --- |
| `*` | key cell of a checked table | any value |
| `else` | key cell of a checked table | any value that no other row of that column lists: the row that answers a value the table does not name |
| `a..b`, `a..`, `..b` | cell of a column named by `Ranges:` | every number (at the column's decimal scale and unit) or date from `a` to `b`, both ends included; `..b` has no lower end and `a..` no upper end |
| `gives` | header of a tool's example table | the column of the expected output |
| `=>` | line of `examples.md` | between a request and the addresses that should answer it |
| `none` | line of `examples.md` | the request should find nothing |

The finest decimal written in a range column sets its step (the format calls the number of decimals the column's scale): with `..2.5` and `2.6..`, the column holds values to one decimal, and a value written with more decimals (`2.55`) matches no row. `check` finds no gap between `2.5` and `2.6`, because no value of the column lies between them. Write the bounds with the precision of the values you will look up.

A mark such as `[TO VALIDATE]` is no token of the format: it belongs to the team and can be written in its language (`[À VALIDER]`). So that the person who owns a table can read it, one sentence in their words can say how to read `else` and ranges, without copying any figure: a copied figure does not follow the next change. Prose, titles, descriptions, and table values can be written in any language, as UTF-8 text.

## Words of release 1.5.3

The converter `dist/base-from-1.mjs` carries a folder of 1.5.3 into these words ([specs/program.md](../specs/program.md), section 9.2):

| In 1.5.3 | In 2.0 |
| --- | --- |
| agent (`.ai/agents/<a>/AGENT.md`) | part (`<a>/AGENTS.md`); the agent's instructions become information (`<a>/about.md`), to be sorted with the person |
| process | way of working (`<a>/<n>/SKILL.md`) |
| competence | a way of working followed only (a `SKILL.md` with the line `Use when: (followed only)`) |
| tool sheet | tool (`## Tool:` in the `SKILL.md` that uses it); the text of the sheet stays as information |
| document with a header | information (its header reduced to the keys of the person's own) |
| route test | example of finding (a line of `examples.md`) |

The title of the new root is the name of the folder read, or the one given with `base-from-1 <folder> --title <title>`. A code span that names a carried file becomes a link, and a way of working delivers what it links. The report lists each of these links with its file, its line and where it leads: read them before saying yes, since a sentence can name a path and mean another file. To keep one as text, reword it in the old folder and convert again.

A freshly converted folder has no agreed state until you keep it: until then `base at` reads the disk and says so. `base change` shows the first agreement, and `base keep` with its witness keeps it.
