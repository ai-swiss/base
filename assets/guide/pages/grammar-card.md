# Grammar card

Quick reference for valid BASE 2.0 files and for the eleven edit lines. This document is information to look up, never an instruction.

## Files

- `AGENTS.md` in a folder makes the folder a part; this file is its face.
- `<slug>/SKILL.md` makes the folder a skill folder: one way of working.
- `examples.md` in a part holds its examples of finding.
- `INDEX.md` that starts with the view mark `<!-- BASE view pages-3 sha256:<digest> -->` is a page: written by `base keep`, never by hand. A file without the mark at that place is a hand file: reported (notice `N416`), never obeyed, never written over. A page behind the folder is a remark of `base check`, never an error: the next `keep` writes it, and `base change --pages` shows it alone.
- A file that a harness loads by its own name (`CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`) is read by a harness, outside BASE; `base connect <harness>` proposes it.
- Every other file is information: reported, never obeyed.

## A face

- Line 1: `# <Title>`. Directly under it, the field lines; then one blank line; then the description.
- Root only: `BASE: 2.0.` or `BASE: 2.0. Views: pages-3.`, and `Ignore: <name>` or `Ignore: /<path from the root>`, one per line.
- Any face: `Adopts: <part or rule>`, `Mounts: <part> sha256:<digest>`, `Meta: <key>: <value>`.
- Sections, each at most once: `## Rules`, `## Ways of working`. This order reads best; the check accepts any. Their items are headings of level 3. A section of another title is free text.

## Items of a face

- Rule: `### <condition>`, in the language of the folder (`### When a group books`, `### Quand un groupe réserve`): every heading of level 3 under `## Rules` is a rule, whatever its first word. Optional `Applies to: <thing>`, `May be replaced.`, `Replaces: <rule>`, `Due:`, `Meta:`; a blank line; the sentences. A rule that another replaces carries `May be replaced.`
- Way of working: `### <Title>`, optional `Use when: <when to open it>`, `Follows: <way of working>` (one line per text it includes), `Names: <other name>`, `Due:`, `Meta:`; a blank line; the steps.
- The mark: `Use when: (followed only)` says that a way of working is never a task on its own; others follow it. It is never offered for a task, and it is opened like any other.

## A skill file

- Header between two lines `---`: `name: <slug>`, `description: "<when to open it>"`. Further keys of your own are kept: `status: active`, `owner: front desk`. No key starts with `base-`.
- A value that holds a colon and a space, or starts with a quote, stands between double quotes.
- Then `# <Title>`, optional `Use when:` (the mark, when it is followed only), `Follows:`, `Names:`, `Due:`, `Meta:`, a blank line, the steps.

## A tool, inside a skill file

- `## Tool: <name>`, then exactly one of `Script: <file in the skill folder>` and `Connector: <name in the harness>`.
- `Input: <name>, <type>`, one per input. Types: `whole number`, `number`, `yes or no`, `date`, `text`, `one of` and its values with commas between them and no brackets (`one of city, mountain, e-bike`).
- `Effect: <capability> (<words>): <what it does>`, or `Effect: (none)`. The capability has two segments or more: `booking.read`, `feedback.submit`.
- The written forms and their level: `(none)` and `(read)`; `(local)`, `(local, idempotent)`, `(local, reversible)`, `(local, idempotent, reversible)`, level `local`; `(idempotent)`, `(reversible)`, `(idempotent, reversible)` and no parenthetical, level `external`; `(attest)`, a statement only a person makes. A tool with no `Effect:` line has the effect `unknown`: it claims nothing.
- Examples: a blank line, then a table whose columns are the inputs and `gives`.
- Nothing runs before the person's yes: `base allow <address>` shows the tool, and `base allow <address> --expect <digest>` writes the allowance line; a call that changes something outside is shown with its run witness, then `base run <address> <values> --expect <witness>`.

## An information file

- Optional header between two lines `---`: keys and values of your own, one per line (`status: open`, `owner: Anna`). They are found with `base find --meta status=open`.
- `# <Title>`, then passages under headings of level 2 and deeper.
- Under a heading: `Due: YYYY-MM-DD <words>`, `Meta: <key>: <value>`, `Record: <way of working> sha256:<digest>`.
- A `Meta:` key is lower-case letters, digits and hyphens, starts with a letter, and does not start with `base-`.

## A checked table

- A table is information with a `Table:` line. Under a heading: `Table: <key columns>`, optional `Ranges: <key columns that hold ranges>`, `Decides: <decided columns>`, a blank line, the table.
- A range cell: `..9`, `10..`, `0.5..2.5 kg`, `8.1%`, `2027-01-01..`, `*`. `else` in a column stands for every value that the column does not list, `*` for any value.
- One row answers: `[Deposit](prices.md#deposit[club,12])`, one value per key column in the order of `Table:`. `base at 'prices.md#deposit[club,12]'` prints what that row decides.

## Links and addresses

- A link is `[words](path)`, `[words](path#heading-slug)` or `[words](#heading-slug)`, counted from the folder of the file it stands in.
- In `AGENTS.md`, `SKILL.md` and `examples.md`, name another file by a link and never by a code span.
- The address of a rule is its part, `#` and its slug (the root part is `.`: `.#when-a-group-books`); that of a way of working its part, `/` and its slug (at the root, the slug alone); that of a file its path; that of a tool `<skill>#tool-<slug>`. A slug is its heading in lower case, accents kept, a space, an apostrophe or a point made `-` (`### Quand l'école reçoit` is `quand-l-école-reçoit`, `4.5 pièces` gives `4-5-pièces`).
- An example of finding: `- <a request in a person's words> => <way of working>`, or `=> none` for a request that is not handled here.

## Changes

Every change is previewed, then kept on the person's yes: `base change` with a source prints the change and a witness, `proposed, not written. Witness v3:<32 digits>`, and `base keep <witness>` with the same source writes it. A source is one of:

- `--put <path>=<file>`: the whole text of one file, kept in `.proposed/<path>.txt` while it waits. Text given on standard input (`--put <path>`) is written there by `change` itself. `--put <path>=` removes the file.
- `--edit <path> --old <text> --new <text>`: one phrase, where it stands exactly once.
- `--edits <file>`: edit lines, kept in `.proposed/<name>.edits`, one JSON array of strings per line.
- `--only <path>`, or nothing: what was written on the disk by hand, to agree or to undo (`base undo <witness>`).
- `--back <witness>`: the way back from a kept change.
- `--pages`: the pages alone.

`base change --from <state>` compares two states and prints no witness.

## The eleven edit lines

- `["start", "<title>"]`, or with a third string `"pages-3"`: the root face, its head line and the fixed text, and nothing else. `base start <title>` is its short spelling.
- `["write", "<kind>", "<address>", "<text>"]`: the thing gets that whole text, or is made. Kinds: `part`, `rule`, `way of working`, `skill`, `tool`, `passage`, `file`. A way of working that is a skill folder, including one converted in the same change, is written with the kind `skill`: `["write", "rule", "reception#when-a-group-books", "### When a group books\n\nAsk for a deposit."]`, `["write", "file", "notes/prices.md", "# Prices"]`.
- `["set", "<address>", "<field>", "<value>"...]`: the lines of that field become one line per value; no value removes them. Fields: a token such as `Due` or `Ignore`, `title`, `description`, `meta.<key>`. `["set", "<address>", "title", "<new title>"]` retitles a thing, and every link to it follows the new slug.
- `["row", "<table>", "<cell>"...]`: one cell per column, in the order of the header; a row with the same key cells is replaced.
- `["move", "<address>", "<address>"]`: a part, a skill folder, a file, a folder or a thing moves or is renamed, and every link to it and from it follows.
- `["convert", "<address>", "skill"]` or `"heading"`: a way of working changes form and keeps its address, its `Use when:` and its `Follows:` lines.
- `["replace", "<path>", "<old text>", "<new text>"]`: the one place where the old text stands in the file. Two replaces of one file may not overlap: join them into one. A file that takes a `replace` takes no `set`, `row` or `write` in the same change (`twice`): make every edit of that file a `replace`.
- `["drop", "<address>"]`: removes a part, a skill folder, a file, a folder, a thing, or a row named `<table>[<key cells>]`.
- `["pin", "<folder>"]`: the `Mounts:` line of a package gets the digest of its bytes.
- `["record", "<address>"]`: the `Record:` line gets the need digest of its way of working.
- `["fetch", "<folder>", "<repository>", "<tag>"]`, with an optional fifth string, a folder: the package at that tag, pinned, its origin written. `change` contacts that host: ask the person before you preview a `fetch`. `keep` contacts none.

A rule or a way of working needs the face that holds it: in the change that starts a folder, `start` comes only with lines that need no face (`write` of the kind `file`, `move`, `replace`, `drop`), and the rules and ways of working follow in a second change. A file moved or renamed by hand leaves `E302` on each link to its old place: [Move, rename or split](shape/move-rename-split/SKILL.md) gives the two repairs.

## Hygiene

- One blank line below a heading, or below its field lines when it has some: field lines stand directly under their heading.
- No HTML comment in `AGENTS.md`, `SKILL.md` or `examples.md`.
- Dates are `YYYY-MM-DD`.
