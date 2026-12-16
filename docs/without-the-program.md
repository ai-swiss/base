---
track: start
audience: "everyone"
role: guide
next: "START-HERE.md, docs/quickstart.md"
---
# Using BASE without the program

*Version française: [docs/fr/sans-le-programme.md](fr/sans-le-programme.md)*

You can organize a folder in the BASE 2.0 plain-text format and work with an AI assistant even when the `base` program is not installed. This page gives the exact instructions to paste to your assistant, states who BASE 2.0 does not serve yet, and names what this path gives up.

## Who BASE 2.0 does not serve yet

BASE 2.0 requires a local folder that you and your assistant can read. If you only use a conversation on the web or on a phone, with no local folder attached, BASE 2.0 cannot hold your documents, track changes, or verify rules for you. If you keep the folder on your own machine, a web conversation can still read attached files and propose changes that you write afterwards with the program: see [Using BASE from the web](from-the-web.md).

## What this path loses

Without the `base` program:

- No deterministic check validates links, headings, or decision tables before an answer.
- No agreed state records which version of a rule you approved.
- No tool-effect gate blocks a script before your explicit yes.
- Your assistant reads the Markdown files itself on every turn, so compliance rests on the model rather than on a mechanical check.

## Text to paste to your assistant

Copy and paste the block below at the start of a session without the `base` program:

```text
You do not have the `base` program in this session. Read the Markdown files of this folder (`AGENTS.md`, `SKILL.md`, and the files they link) directly.
<!-- base:no-program-no-kept -->
Never tell the person that a change is "kept" or "in force" in an agreed state: without the program, there is no agreed state. Say clearly that you edited a plain file on disk (or showed a draft to paste).
<!-- base:no-program-no-witness -->
Never invent, quote, or print a witness (`v3:...` or `r3:...`): witnesses are computed only by the `base` program.
Always show the exact text of any proposed change and wait for an explicit yes before writing.
```

The text that `base connect claude-web`, `base connect chatgpt` or `base connect paste` prints is the kernel of the folder, written for an assistant that reads the files of the folder and has the program: paste the block above with it.

## File-only hosts measured in conversation

<!-- base:m-portes-tier-3 -->
*No host running without terminal or MCP access has been measured in a logged conversation campaign yet ([Limits](limits.md)).*
