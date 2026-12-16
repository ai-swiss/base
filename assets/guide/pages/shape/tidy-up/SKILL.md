---
name: tidy-up
description: "The person asks whether there is anything to clean up or improve, or a task has just ended and one remark of the check is worth a question."
---
# Tidy up
Follows: ../../reading-a-print
Follows: ../../speaking-and-consent

1. Run the check with the date of the day (`base check --on <date>`). Errors come first: each has its repair in its message. Repair them one at a time, each through a preview.
2. Then the lines that are due. Read each to the person and ask what happened: done, moved to another date, or dropped.
3. Then the evidence of use, before any idea of your own. Read the open feedback items (`base find --part feedback --meta status=open`) and what the last runs of `base test` printed. Propose a change only where one of them points. Three refusals or corrections by the person on the same topic are a signal: stop adjusting the wording of your answers and propose a change of the folder, with [Correct a mistake](../correct-a-mistake/SKILL.md).
4. Then the notices and the remarks. They say that something could be simpler or is behind; they never block anything. When they carry a repair, the check proposes them as one change: say it in the person's words, ask once in this conversation, and let a no stand. Otherwise start at the top, turn each into a question, and ask at most one after a task:

   - a rule read on the way and not delivered, or delivered from beside: "This rule lives in one place and holds in another. Should it move?"
   - a document that nothing cites: "Nothing uses this yet. Keep it for later, or link it from the task that needs it?" If it is a draft of produced work, propose a folder of drafts that one `Ignore:` line takes out, and say what it spares the person: being asked again for a yes because a draft changed.
   - a table or a document used by one area only: "Only bookings use this. Should it live there?"
   - the same rule in every area below: "These areas each have this rule. Should it be written once, above them?"
   - two ways of working with the same text or the same other name: "These two look the same. Is one of them the one to keep?"
   - a way of working that others follow and that is still offered as a task: "This is only ever a part of other tasks. Should it be marked as followed only?"
   - a shadowed ignore line: "This ignore line is already covered by an earlier one. Should it go?"
   - `page behind`: a page is behind the folder. It is no error: the next `keep` writes it, and `base change --pages` shows the pages alone, kept on a yes like any change.

5. Every yes goes through its own preview. Never tidy in bulk.

Follow [Reading a print](../../reading-a-print/SKILL.md).
