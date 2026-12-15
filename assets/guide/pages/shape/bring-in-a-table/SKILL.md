---
name: bring-in-a-table
description: "A price list, tariff, or schedule held in a spreadsheet (CSV or pasted cells) enters the folder as a checked Table: with exact digits and a column checksum before the person's yes."
---
# Bring in a table
Follows: ../../reading-a-print

Never let a model transcribe spreadsheet figures by hand: `base check` proves that a table is consistent and cannot prove that it equals the source spreadsheet (a 4 typed as 9 in a rate still passes).

1. Ask the person for the CSV export or pasted cells from their spreadsheet, which columns are the keys (`Table:`), which hold ranges (`Ranges:`), and which columns are decided (`Decides:`).
2. Run the model-free converter `contrib/import-table.mjs` against the CSV or pasted cells; it previews through `base change --put <target.md>` and saves the exact waiting file under `.proposed/<target.md>.txt`:

   `node contrib/import-table.mjs -C <folder> --input <source.csv> --file <target.md> --title "<Title>" --keys <k1,k2> --decides <d1,d2>`

3. Show the person the converter's equality proof before asking for their yes: the row count, the exact decimal sum of every numeric column, and the SHA-256 digest of every column. Ask them to compare the row count and each column sum with `=SUM(...)` in their spreadsheet.
4. Show the preview printed by `base change` (files, gaps or overlaps `E275`/`E276`, and witness `v3:...`).
5. Wait for the person's explicit yes, then run the exact `base keep <witness> --put <target.md>=.proposed/<target.md>.txt` command printed in `next:`.

Use [Choosing the kind](../../kind-choice.md) and follow [Reading a print](../../reading-a-print/SKILL.md).
