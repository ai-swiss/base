---
name: set-up-a-harness
description: "The person wants their assistant's tool to ask before what carries their yes and to stop asking for the rest, or uses a tool that is newer than the settings BASE knows, or one that BASE does not know."
---
# Set up a harness

Follows: ../../speaking-and-consent

1. Read the profile and the mapping: `base data harness-profile.tsv` gives the fifteen capabilities with their level and class, and `base data harness-settings.tsv` the files and keys BASE reads for each tool, each row with the day it was checked and its source.
2. When the tool is one that `base connect <harness> --settings` knows, preview it. The print says, one sentence per capability, what the tool will do without asking and what it will ask, what it cannot express in a file of this folder, and the day its rows were checked. Say those sentences to the person in the words of their work, with no command or file name, and ask. A change of level is `--set <capability>=<level>` and a new preview; a yes covers the preview shown and nothing else.
3. When the tool may be newer than that day, compare before you propose. If your tool may read the web, open the `source` of each row used; otherwise ask the person to paste the page of their tool's documentation on permissions, or to say what its settings screen shows. Say what differs. Where the mapping still holds, propose through `base connect <harness> --settings`; where a key changed, edit the text that waits under `.proposed/` and preview it with `base change --put <file>=.proposed/<file>.txt`, whose print gives what the edited text lets happen. Report the difference as feedback, so that the next edition corrects the row.
4. When BASE does not know the tool, find in its documentation where a settings file of the folder lives and how it allows, asks and refuses commands. Map the fifteen capabilities to it, show the person the whole file with the sentence of each capability, ask, and write it by hand on their yes, as an instruction file is written without the program. Say three things plainly: BASE does not read this file; it is outside the agreed set, so a later change to it will not show as waiting; and the six capabilities of class G should be checked by the person in the tool's own settings screen. Where the tool also reads a file BASE knows (several read `.claude/settings.json` or `.mcp.json`), that file is checked.
5. Say what no file of the folder covers: the person's own settings outside the folder, a personal file the tool keeps, the options it was started with, and the choices made in its interface. A tool may ignore its settings, so after the keep, ask the person to try one harmless preview and one `base keep` they refuse, and see that the second was asked.

Follow [Speaking and consent](../../speaking-and-consent/SKILL.md).
