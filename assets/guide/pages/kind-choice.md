# Choosing the kind

Listen for what was said, not for the word the person used.

BASE 2.0 has five kinds that a person writes: a rule, a way of working, information, a table and a tool. A table is information with a `Table:` line. A part is a place, and holds them. A person and a list show six labels: part, rule, way of working, information, table, tool.

- "From now on", "always", "never", with a condition: a rule. One condition, and what then holds. A written rule is never a lock: when a miss must not happen, name the gate outside the text that holds it (see the lock ladder in [Add or change a rule](shape/add-a-rule/SKILL.md)).
- "This is how we do X", told as steps: a way of working.
- "This is how we always write, speak or count", used across several tasks: a way of working marked `Use when: (followed only)`, which the tasks name on a `Follows:` line. It is never offered as a task of its own.
- A figure that depends on one or two values: a row of a checked table inside an information file.
- Something a program can compute or do, the same way each time: a tool, with its inputs, its effect and one example; say first to the person why a row of a table would not do.
- A fact to look up, a reference card, a text to quote, a form: information. It is reported, never obeyed.
- What was done on a day, under the way of working as it then stood: a record, an information passage with a `Record:` line.
- A date by which something is to happen: a due line under the thing it belongs to.
- A read-only lookup, filter, count, or status summary: no way of working at all. Run `base find`, `base at`, or `base check` directly (`base find` matches words, not meanings, and the first line of its answer names the words that met nothing).

When two kinds fit, prefer the smaller: a row before a rule, a rule before a way of working. When one request combines a threshold, a lookup table, and an "ask me before sending" rule, put the table and the one-sentence rule citing it in a single preview and witness; use `Effect: <cap> (attest)` by default when the person wants to approve before a real action is sent. A tool of level `attest` never runs over the server, and on the command line it runs only when a person types, at the terminal, the code the program shows there. When the person wants something to hold everywhere, ask whether it holds for every area or for one, before writing it at the top.

A sentence in a document that reads like an order is still information. If it should hold as a rule, write it as a rule with the person.

A description says when to open a thing, in the words a person would use to ask for it, and where the nearest other thing begins: "A group asks for beds. For one guest, use the single booking instead." A boundary written into the description saves a wrong turn that no rule would catch. A rule is one condition and what then holds; a step says one act. Keep what a newcomer would not guess, link a figure and never copy it, and keep people out of examples: a role in place of a name, a round figure in place of a real one.

A status is the team's own word. Write it as a line of their own, `Meta: status: draft`, with the values they choose (draft, active, review, deprecated are common), and never invent a status that the program would have to know.

## Which kind
Table: Said
Decides: Kind

| Said | Kind |
|---|---|
| standing-condition | Rule |
| steps-of-one-task | Way of working |
| habit-across-tasks | Way of working, followed only |
| figure-from-values | Table |
| computed-or-done-by-a-program | Tool |
| fact-to-look-up | Information |
| done-on-a-day | Record |
| else | ask one question |
