---
name: pre-commit-and-review
description: "The person keeps the folder under Git and wants it checked before each commit, and a change reviewed by a session that has seen nothing of how it was made."
---
# Check before a commit, review in a clean room
Names: pre-commit hook
Names: clean-room review
Follows: ../../reading-a-print

1. Check that the folder is under Git (`git rev-parse --git-dir`). If it is not, skip the hook and say so: the same two commands, `base check` and `base test`, are run by hand before a change is handed over, and the review of step 5 still applies.
2. Find where the folder lies in its repository: `git rev-parse --show-prefix`, run at the root of the folder, prints nothing when the folder is the top of the repository, and otherwise its path from the top. Git starts a hook at the top, and the program looks for a folder upward and never downward, so a folder below the top is named in the hook.
3. Propose the pre-commit hook, three lines, and show them before writing anything. It is a file of Git and no file of the folder's state:

   ```
   #!/bin/sh
   command -v base >/dev/null 2>&1 || { echo "pre-commit: base not found, check skipped" >&2; exit 0; }
   base -C . check || { echo "pre-commit: the folder does not hold; read the lines above, repair, and commit again" >&2; exit 1; }
   ```

   The first line names the shell. The second lets a commit through, with one sentence, on a machine that has no program. The third stops the commit when the check finds an error, and says what to do; put the path of step 2 in place of the dot when there is one. The hook runs the check alone, which runs no script and stays fast. If the person wants the examples of the tools to hold a commit too, and their scripts are quick, write `base -C . check && base -C . test` in the third line; say that a slow script would then slow every commit. With the person's yes, write the lines to the file named pre-commit in the hooks folder of Git and make it executable. Say that the hook is local to this copy: each person who commits installs it once. Say also what it reads: the folder as it lies on the disk, not what is staged; `base check --state rev:HEAD` checks the commit as made. Under git, `base keep` makes its own commit, and its print names the hooks it does not run (`hooks not run:`): the hook guards the commits a person makes, while `keep` already refuses a change that adds a fault.
4. Probe it, each time in a throwaway copy, and read the outcome to the person:

   - a healthy folder: the commit passes, and the hook exits 0
   - a folder with one error: the commit is stopped, the hook exits 1, and the last line printed is the sentence of the hook
   - a failing tool example: the commit passes with the hook as proposed, and is stopped once the third line also runs the examples
   - no program on the path: the commit passes, and the one sentence says that the check was skipped
   - a folder below the top of its repository: the commit passes with the path in the hook, and an error in the folder stops it
   - an error on the disk in a file that is not staged: the commit is stopped, since the hook reads the disk
   - no Git: there is no hook, and step 1 said so

5. Review in a clean room. Open a fresh session that has seen nothing of the conversation that made the change. Give it three things and no more: the folder as committed, the print of `base change --from rev:HEAD~1 --to rev:HEAD` (the change from the revision before), and one instruction, to say what is wrong or unclear and to cite the line. It does not get the request, the reasons or the author's summary: a reviewer who knows what was meant reads what was meant.
6. Bring its findings back as a list, each with its line. The person decides which are repaired. A repair is a change of its own, with its preview.

Follow [Reading a print](../../reading-a-print/SKILL.md).
