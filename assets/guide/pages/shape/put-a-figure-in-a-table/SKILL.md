---
name: put-a-figure-in-a-table
description: "A figure that depends on a few values is added, changed, goes up or down: a price, such as the club price, a deadline, a quota."
---
# Put a figure in a table
Follows: ../../reading-a-print

1. Find the table. If there is none, and the figure depends on one or two values (who, how many, when), propose a table: a heading, the line that names its key columns, the line that names what it decides, a header row and the rows. Write it as a new passage of an information file: a table is information with a `Table:` line. A table answers every value of its keys, or the preview reports a new fault (`E275`) and `keep` would be refused: give it an `else` row, with what the person said holds for a value that is not listed; if they said nothing, ask, or write `-` there, never a value of your own. Under a table the person will read, add one sentence in their words that says how to read it: `else` in a column stands for every value that the column does not list, `*` for any value, a range `n..` reads "n or more", `..n` "up to n" and `m..n` "from m to n". To the person, call an `else` row by what it stands for ("any other service"), never by the word `else`. Copy no figure of the table into that sentence, not even a bound of a range: the table holds them, and a copy is wrong after the next change. A price made of a base for the first units and a price per unit beyond is one row per service, keyed by the service, with three decided columns (the base, the units it covers, the price per unit beyond) and an `else` row for a service with no price yet: each figure is written once, and a change of one of them is one cell.
2. For an existing table, write one edit line with one cell per column, in the order of the header: `["row", "<table>", "<cell>", "<cell>", "<cell>"]`. A row with the same key cells is replaced; otherwise the row is added.
3. Preview with `base change --edits` and the file of the line. Read the row before and the row after to the person.
4. Say how many ways of working use the table and whether any rule mentions it. If a record was made under the old figure, the print says that it now predates the change: tell the person, and do not renew it unless they ask.
5. If the print reports a gap or an overlap between rows, show it and ask which row should hold.
6. Wait for the yes, then keep with the witness of that preview.

To give the figure for given values, ask the program: `base at '<table>[<value>,...]'`, one value per key column, prints the row that answers and, under `decides:`, what it decides. `matched: else` says that a value given is listed nowhere in its column and a row with `else` answered: say so to the person, since it may be a typing mistake.

Use [Choosing the kind](../../kind-choice.md) and follow [Reading a print](../../reading-a-print/SKILL.md).
