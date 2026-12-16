---
name: come-from-the-last-release
description: "The folder was made with the old version, the last public release 1.5.3, and should be brought to this format."
---
# Come from the last release
Follows: ../../reading-a-print

1. A folder of release 1.5.3 keeps its content under `.ai/`, which this format does not read: `base check` prints `E232` there, and neither `["start", "<title>"]` nor a `BASE:` line written by hand brings that content in. Run the converter, `node <path-to-base>/dist/base-from-1.mjs <folder> --out <new folder>`, with `--lang fr` when the work is in French and `--title "<title>"` when the name of the folder is no good title: it reads the old folder and prints first, writing nothing. The print shows every file of the new folder, its root `AGENTS.md` and any `CLAUDE.md` included, and ends with the same call and `--expect <witness>`. Nothing is written before that call, and the old folder never changes. A folder that holds only a workspace of 1.x is refused, and the hint names its roots: convert each root by a call of its own.
2. Read its report to the person in four parts: what would be carried (including preserved custom metadata), what would not be carried and why, the code spans that would become links (`links made`), and the questions. A link delivers the file it names with the text that holds it: read the line of each, and ask about one that speaks of a file elsewhere, such as the same file in each project. To keep it as text, the person rewords it in the old folder so that it no longer names that file, and you print again. On their yes, run the call that the print ends with: it writes the new folder that was shown, and nothing else.
3. Run the check in the new folder and repair any errors it reports, each through a preview.
4. Give the new folder its first agreed state: `base change` with no argument prints `first agreement`, every file that binds and each tool with its effect line. Tell the person what this folder can do, tool by tool, and keep it on their yes with `base keep <witness>`. Until then, answers read the disk and say so.
5. Take the questions one at a time, in their order, each as a change with its preview:

   - the standing instructions of an old agent are now a document. For each block, ask: is it a rule, with which condition? a step of one task? part of the description? or prose to keep?
   - for each old competence, ask whether it is a task of its own or only ever part of other tasks; in the second case it is marked `Use when: (followed only)` and named on a `Follows:` line of the tasks that use it
   - for each line that said when to avoid a task, ask whether it goes into the description, becomes an example that expects nothing, or goes away
   - for each tool, named by its old id and its new address, refine its effect line, its inputs and one example; a tool with no effect line now claims nothing (`unknown`) and runs only once allowed
   - if the old `CLAUDE.md` does not import `AGENTS.md`, propose `base connect claude`, which shows the one line `@AGENTS.md` for that file: without it, an assistant that reads `CLAUDE.md` does not read the new root
   - for each text that still names a path below `.ai/`, show the line and the new path the question gives, and change the words only if the person agrees

6. Do not answer a question for the person. An unanswered question stays in the report; the folder works meanwhile.
7. Commit the new folder on a branch in place of the old content, so that the whole conversion can be read as one comparison.

Use [Choosing the kind](../../kind-choice.md) and follow [Reading a print](../../reading-a-print/SKILL.md).
