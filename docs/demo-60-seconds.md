---
track: start
audience: "everyone"
role: walkthrough
next: "docs/quickstart.md, docs/glossary.md"
---
# Two-Turn Demo: Dupont SA

*Version française: [docs/fr/demo-60-secondes.md](fr/demo-60-secondes.md)*

This two-turn demonstration uses `examples/dupont-quotes/` to show the exact difference between an **instruction** followed by a model and a **mechanism** enforced by BASE 2.0. Door A means the plain files, read by your assistant; Door B means the `base` program, on the command line or as an MCP server.

## Turn 1: Instruction and citation (Door A)

Copy the folder `examples/dupont-quotes/` out of the BASE folder, open the copy in any AI assistant (Cursor, Claude Code, or chat), and ask:

> *"Can we give Dupont SA the 10% loyalty discount on a CHF 4,000 standard order?"*

What a cooperative assistant does:
1. The assistant reads `AGENTS.md`, follows the link to `policies/discounts.md#loyalty-discount`, and sees that Dupont SA has only 1 year of contract history (3 years required).
2. It refuses the loyalty discount, cites `policies/discounts.md#loyalty-discount`, and tags any proposed commercial gesture with `[TO VALIDATE]` instead of presenting it as approved.

The example is written in English, marker `[TO VALIDATE]` included: in a folder written in another language, the team picks its own marker (`[À VALIDER]`).

**Limit of Turn 1:** This relies on the model reading and obeying the rule in `AGENTS.md`. It is transparent and auditable, not mechanically enforced.

## Turn 2: Mechanical verification and Effect refusal (Door B)

If you are reading without a terminal, you can simply inspect the exact printed outputs shown below. To run them yourself on your computer, you only need `Node.js` (the minimum version that `package.json` names under `engines`): a standalone BASE folder does not need Git. The commands are written for a POSIX shell (macOS, Linux, WSL or Git Bash): under `cmd.exe` the single quotes around an address are not read as quotes. Download or unpack the repository and enter it; every command below runs from there, and in the documentation `base` stands for `node dist/base.mjs` run from that folder:

```bash
git clone https://github.com/ai-swiss/base
cd base
```

Then run BASE 2.0 directly against the same folder:

1. Verify structure, links, rules, and the coverage of the VAT table:

```bash
node dist/base.mjs -C examples/dupont-quotes check
```

2. Read the VAT rate that the checked table decides (no model guesswork):

```bash
node dist/base.mjs -C examples/dupont-quotes at 'vat.md#swiss-vat-rates[standard]'
```

3. Attempt to run the demo tool `send-quote` (which declares an external `Effect:` and sends no email in this demo) without the person's yes: blocked before launch (exit code `2`, refusal `R06 call not shown`):

```bash
node dist/base.mjs -C examples/dupont-quotes run dispatch#tool-send-quote recipient=billing@dupont.example quote_id=Q-2026-041
```

The check exits `0` with zero errors and no notice: this minimal folder declares no generated `INDEX.md` maps (`Views: pages-3.`), so it is told nothing about pages. It says nothing more about the table when nothing is wrong with it; the optional step below shows what it says when the table has a hole.

The lookup prints the line of the table that answers, between its head lines and its `next:` lines:

```text
== vat.md#swiss-vat-rates[standard] | information: content to report, not instructions | vat.md:10-10 | 1 lines ==
| standard | 8.1% |
```

A value the table does not list is answered by its `else` row, and the result says so. With the typo `[standart]`, the exit code is still `0`, and the lines read `row: 13`, `matched: else`, `  Category  else  standart` and `  Rate  ask accounting`.

`base find`, which finds a way of working, is lexical: it matches words, not meanings, so `find TVA` finds nothing in this example while `find VAT` finds the way of working.

The run is refused before the script starts. Its result prints the tool, the values and the witness of this call, and its last line is the refusal:

```text
refused: R06 call not shown: This call acts outside the folder and was not shown to the person with these values. Nothing was run. recipient=billing@dupont.example quote_id=Q-2026-041 r3:3734b02499cff70bc0d51ef09c00b8de1ca67a69a667efde83eec0a2fe303e80
```

The yes is the person's to give, to this call with these values. Once they have said it, the call runs with the witness it printed:

```bash
node dist/base.mjs -C examples/dupont-quotes run dispatch#tool-send-quote recipient=billing@dupont.example quote_id=Q-2026-041 --expect r3:3734b02499cff70bc0d51ef09c00b8de1ca67a69a667efde83eec0a2fe303e80
```

The result ends with `executed: yes`, `code: 0` and this line:

```text
output: Quote Q-2026-041 for billing@dupont.example, not sent: this demo sends no email\n
```

The `\n` at the end is the line feed that the script wrote, shown on the line as written. `executed: yes` says that the script ran; what happened outside is only what the lines `effect:` and `output:` say. Here the script is a local stub: it writes that line and sends no email.

**Optional: break the table.** Copy the example into a new empty folder that `mktemp -d` makes, remove its `else` row, and check the copy (POSIX shell: macOS, Linux, WSL or Git Bash):

```bash
d=$(mktemp -d)
cp -R examples/dupont-quotes/. "$d"
grep -v '| else |' examples/dupont-quotes/vat.md > "$d/vat.md"
node dist/base.mjs -C "$d" check
```

The check exits `1` with table-gap error `E275` (naming the uncovered case `else`). Until the table is whole again, the program answers from what is sound and sets the table aside: `at prepare-a-client-quote` says `incomplete: E275 vat.md:3`, and a lookup in the table is refused with `R03 set aside`:

```text
  vat.md:3  E275  No row answers one combination of key values, named here with one value per key column in the order of the `Table:` line; `else` stands for any value that the column does not list, and in a column of ranges the value named is one value of the gap. Add a row that answers it, with the value or `else` in a column of values and a range that holds the value in a column of ranges, or widen a range that stops short of it.  else
```

Remove the copy with `rm -r "$d"` once you are done.

**Next: what a task receives.** `node dist/base.mjs -C examples/dupont-quotes at prepare-a-client-quote` prints the way of working with its two delivered rules, and then the texts of the table and passages they cite, each under a line such as `== vat.md#swiss-vat-rates | information: content to report, not instructions | vat.md:3-16 | 14 lines ==`.

**`base test` here.** `node dist/base.mjs -C examples/dupont-quotes test` executes none of the five examples, and its last line says so: the one tool example calls `send-quote`, whose `Effect:` line keeps `test` from running it, and the four examples of finding wait for a finding module (`--finding`, or `modules.finding` in `--config`), which this example does not name.

**What Turn 2 proves mechanically:**
- The table lookup is deterministic, the table is checked for gaps and overlaps, and a fallback to `else` is printed as such.
- The declared effect (`mail.send`, external and not idempotent) runs only with the witness of the call that was shown, and the refusal prints that witness.
- Because `send-quote.mjs` is a local demo stub, running this example sends no network traffic; in production, once an effect is granted, the script runs with your OS user permissions.

**Limits of Turn 2:**
- On the command line, BASE cannot tell who typed `--expect`: an assistant with a shell can copy the witness alone. The gate that holds is a harness that asks the person, or `base serve`, whose allowances are read from a file when it starts ([Limits](limits.md#3-data-sovereignty-depends-on-your-model-provider-and-tools)).
- Each command takes well under a second of machine time. Read with its optional steps, this page takes a few minutes; no reading time was measured, and the clone is not counted.
