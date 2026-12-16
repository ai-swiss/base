---
name: bring-in-a-package
description: "Rules or ways of working made by someone else, such as the rules an office sent us, are brought into the folder as a package, or a newer version of them."
---
# Bring in a package
Follows: ../../reading-a-print

1. Ask where the package comes from, which version, and which digest its publisher announced. Without the digest, say that nothing can be compared. For a newer version of a package the folder already has, ask the program which packages are behind their origin (`base check --packages --behind`, which asks the hosts of the allowed list only), and take the repository and the version from its answer.
2. Write the one edit line that fetches it: `["fetch", "<folder>", "<repository>", "<tag>"]`. A `fetch` line contacts its host when `base change` previews it: before you preview it, name the address to the person and ask their yes to contacting it. Never type a fetching command yourself. `base keep` contacts no host: it writes what the preview fetched.
3. The print shows the commit, the number of files and the digest of what arrived. Read the digest out next to the publisher's. If they differ, stop: these are not the publisher's files.
4. Show what the package changes here before anything is written: the new pin under `trust:`, rules gained and lost, texts changed, records that now predate it. Wait for the yes, then keep with `base keep <witness>` and the same `--edits` file.
5. Rules of a package hold only where an area adopts them. Propose the adoption as a change of one line, and show who then follows what.
6. Nobody edits a file inside a package, and your own rules do not reach its ways of working: those work as their publisher wrote them. For your own tasks, a rule of your own can replace one of its rules where you work. To have one of its tasks done differently, write a way of working of your own. A tool of a package runs only once a person allows that tool by its own address.
7. Give the package a date to be looked at again, in the same change as the fetch: a line `Due: <date> look for a newer version of <package>` under the heading of the journal entry or the team sheet that says why it was brought in. On that date `base check --on <date>` lists it; then `base check --packages --behind` says which packages are behind their origin, and you go back to step 1 for a newer version.

`base check --packages` lists the mounted packages and opens no connection.

Follow [Reading a print](../../reading-a-print/SKILL.md).
