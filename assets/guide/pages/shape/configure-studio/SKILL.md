---
name: configure-studio
description: "The person wants the Studio to show views of their own, a tab or panel of their own or the co-thinker, their own words or another language, or wants a finder or a verifier to run with the tests. For a tool that a task calls, use integrate-a-tool instead."
---
# Configure the Studio
Names: studio configuration
Follows: ../../speaking-and-consent

1. Say first what the configuration is: one JSON file that lives outside the folder and is named when the program starts, with `--config` or the variable `BASE_CONFIG`. Nothing in the folder can name a program to run, so a folder received from someone else configures nothing, and the program refuses a configuration that lies inside the folder.
2. Start from [the example configuration](config.example.json): copy it to a place outside the folder, such as the place where the machine keeps its settings, and keep only the keys the person needs. Every path in it is a path outside the folder; put the real ones in their place.
3. A view of their own is an entry of `studio_views`: an identifier, a label, which things it lists (by kind, by part, by a value of a key of their own), its columns, and the columns it groups by. It runs no code. Ask which list the person looks for each week ("the open feedback by severity", "the rules in review by owner") and write one entry per list. A column of a key of their own is written `meta.` and the key. The kind `table` lists the information files that hold a `Table:` line.
4. A panel is an entry of `studio_extensions`: an identifier, a label, where it stands (`top-tab`, `thing-drawer` or `simulate-panel`), the one HTML file of its frame, and optionally the command of its backend with a time limit. The co-thinker that ships beside the program is such an entry, in the drawer of a thing: it proposes edits that the person reviews, and never writes. Say that a panel runs in a frame the Studio does not trust, reaches nothing but its own backend, and is closed before every write.
5. Their own words, or another language, are a table named under `messages`: one line per code, the code, a tab, the words. A line whose code starts with `S.` replaces a word of the Studio. Write only the lines that change, and keep the places between braces of the English words.
6. A finder is the command under `modules`, at the key `finding`: the lexical finder that ships beside the program, a model-backed one, or the team's own. With it, `base test` runs the examples of finding and no longer only counts them; `base test --finding <command>` tries another one once.
7. A verifier is an entry of `verifiers`: a command that judges the copy of the folder after a play, under its own time limit. Add one for each thing that is never to happen in a play, such as a secret written to a file.
8. No key and no password goes into this file: the program refuses a configuration with a key it does not know. A module reads its key from the environment of the machine.
9. Check it before relying on it: `base version --config` and the file prints the file in use, each module and each table. A refusal names the entry, the wrong word and every word allowed there: correct that word and run it again. Then start the Studio with `base serve --http <port> --config` and the file, adding `--run` where a panel has a backend (a program the server starts), and open each view and each panel once. A change of the folder made from the Studio is previewed and kept like any other: the Studio shows the print, and keeps on the person's yes.
10. Tell the person where the file is and how the Studio is started with it. A configuration shared in a team is kept where the team keeps the settings of its machines, never in the folder.

Follow [Speaking and consent](../../speaking-and-consent/SKILL.md) when you ask which lists and which words the person wants.
