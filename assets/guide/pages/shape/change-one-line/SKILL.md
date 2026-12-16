---
name: change-one-line
description: "One line or one phrase changes: a date that is now due later, a scope, a metadata tag, another name, an adoption, a title, or a wording fix. For a new rule, use add-a-rule instead."
---
# Change one line
Names: small change
Follows: ../../reading-a-print

1. Find the thing the line belongs to, and read it with its fields (`base at <address>`).
2. If the line belongs to a rule, check whose rule it is before changing it: the owner named on the rule or on its area (a line of their own such as `Meta: owner: front desk`), otherwise the person who keeps the folder. If the person in front of you is not the owner, say so, and propose that the owner sees the preview.
3. Choose the smallest source of the change:

   - one phrase that stands once in its file: `base change --edit <path> --old <text> --new <text>`, the text taken exactly as it stands;
   - a structured field: one edit line, `["set", "<address>", "<field>", "<value>"]`, kept in `.proposed/<name>.edits` and given with `--edits` (for a skill folder description, `description`; for custom metadata, `meta.<key>`). Several values give several lines; no value takes the field away;
   - a new title: `["set", "<address>", "title", "<new title>"]`. It rewrites the heading and every link that points to the thing, so no reference breaks; never retitle by editing the heading alone;
   - a text of several lines, or a whole file: write the new text to `.proposed/<path>.txt` and give it with `base change --put <path>=.proposed/<path>.txt`.

4. Preview. The print shows the line before and the line after. Read them to the person as they are.
5. If the print shows tasks that gain or lose a rule, say which, by their names. A scope or an adoption changes who follows a rule; a date, metadata tag or name does not. A new title shows as a thing retitled, with the number of references rewritten.
6. Wait for the yes, then write with `base keep` and the witness of that preview, with the same source, never with the witness of a preview made after the yes: if the folder changed meanwhile, `keep` is refused and [Reading a print](../../reading-a-print/SKILL.md) says what to do.
7. When the line belongs to a rule, the change carries a dated trace: one line with the date, the rule, who decided and why, in the journal of the area ([Keep a journal](../../work/keep-a-journal/SKILL.md)), added before the preview of step 4, so that the person sees it and one witness covers both. One call takes one source: several `--put` and `--edit` together, or one file of edit lines (the journal entry then a `write` line of the kind `passage` or `file`), never both. A message of a commit may repeat it.

Do not rewrite the whole thing to change one line: every retyped line is a chance to change what was not meant.

Follow [Reading a print](../../reading-a-print/SKILL.md).
