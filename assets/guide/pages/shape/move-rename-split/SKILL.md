---
name: move-rename-split
description: "Something should live elsewhere, be called differently, change between heading and skill folder, an area should become two or have its own area, or a personal draft should become the team's."
---
# Move, rename or split
Follows: ../../reading-a-print

1. Say what moves, converts, or splits, from where to where, in the words of the work.
2. Write it as edit lines. `["move", "<address>", "<address>"]` moves or renames a part, a skill folder, a file, a folder or a thing; `["set", "<address>", "title", "<new title>"]` retitles a thing where it stands; `["write", "part", ...]` makes a new area; `["convert", "<address>", "skill"]` or `"heading"` changes a way of working between a heading and a skill folder with no remaining tools. `move` and `set title` rewrite every link that points to the thing, so no reference breaks. Never copy text to a new place and delete the old one by hand, and never rename a file or a heading by hand. Keep the lines in `.proposed/<name>.edits`.
3. Preview with `base change --edits .proposed/<name>.edits`. The print shows each thing moved or retitled, and for each the rules it gains and the rules it loses, each by its name. A thing takes the rules of where it lives. A part that leaves an area, or a rule that a task would no longer follow, stands first, under `trust:`.
4. Name any lost rule that looks as if it still matters, and ask. What stands around a thing also matters, and no program computes that.
5. Say how many references were rewritten, as a number (`references rewritten: N`). Show them only if the person asks.
6. Wait for the yes, then keep with the witness of that preview and the same `--edits` file.

If someone already moved or renamed a file by hand, the check prints E302 for each link that still points to the old place. Ask which place to keep. To keep the old place, put the file back by hand. To keep the new place there are two repairs, and both give the same folder: put the file back by hand and write the `move`, which rewrites every link in one edit; or write one `replace` for each link. Name both, even when you recommend one, and show the links: the replaces leave the file where it now is; the `move` needs the file put back first, by the person, or by you after their yes to it.

Promoting a personal draft, or a personal way of writing, to a part the team shares takes this checklist first, each line said to the person:

- people are out of it: a role in place of a name, no address, no number that belongs to someone
- it has a description that says when to open it and where the nearest other thing begins
- it has at least two examples of how a person would ask for it, in the examples file of the area it moves to
- a way of working that is never a task on its own carries `Use when: (followed only)` and is named on a `Follows:` line of a task that uses it
- the owner of the receiving area has seen the preview
- after the write, `base check` and `base test` are run, and what they print is read out

Follow [Reading a print](../../reading-a-print/SKILL.md).
