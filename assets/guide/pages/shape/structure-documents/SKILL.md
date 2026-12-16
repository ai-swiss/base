---
name: structure-documents
description: "The person has reference documents, policy files, manuals or outside skills and wants answers with citations: easy to search, cite and trust."
---
# Structure documents
Follows: ../../reading-a-print

1. Keep reference documents as information: never turn background facts into standing rules. Cut long documents with clear headings of level 2 in the words a person searches for, and put the direct answer in the first sentences under each heading so that opening one passage gives what is needed.
2. Where a figure or an outcome depends on a few values, turn the prose into a checked table with [Put a figure in a table](../put-a-figure-in-a-table/SKILL.md) so gaps and overlaps are caught without a model.
3. Where people ask questions in everyday words that differ from the headings of an official text, keep a document of common questions in that area whose lines link each question to the passage that answers it, and add a rule with [Add a rule](../add-a-rule/SKILL.md) asking answers to quote only passages they opened and to name the passage. An entry of a glossary links the passage that speaks of the term, so that a search that lands on the glossary leads on.
4. When bringing in a skill file written outside this folder, put its header description in double quotes if it holds a colon and a space, leave one blank line under each heading, turn any code span that names an existing path of the folder into a link, remove any header key that starts with `base-`, and run the check.
5. Mark what nobody has confirmed, in the text itself: `[TO VERIFY]` after a figure, a name or a date, `[LEGAL REVIEW]` after a sentence that binds, or a mark of the team's own in the same form. A draft that nobody has read at all stays in the inbox, outside what the assistant reads, until someone has.
6. Preview each change with `base change`, wait for the yes, and keep it with `base keep <witness>`.
7. Prove the retrieval at once. For each document you structured, take two questions it answers, search with the words a person would use (`base find <words> --limit 5`), and check that the passage that answers is among the five listed: the top-5 check. Open it (`base at <address>`), and check that the answer stands in its first sentences. Then ask one held-out neighbour query, a nearby question that another passage answers, or none: it is to find its own passage, or nothing, and a heading that now draws the neighbour to the wrong passage is too wide. For each way of working that reads it, run `base at <way of working> --json` and check that the passage is listed under `walk`, what the session is told to open. Then run `base test`. A question that misses is repaired now, by a heading or by a line of common questions, and asked again.

Use [Choosing the kind](../../kind-choice.md) and follow [Reading a print](../../reading-a-print/SKILL.md).
