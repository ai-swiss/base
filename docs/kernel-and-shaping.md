---
track: practice
audience: "practitioners, tool integrators"
role: guide
next: "docs/cli-reference.md, docs/foundations.md"
---
# Kernel and Shaping

*Version française: [docs/fr/noyau-et-faconnage.md](fr/noyau-et-faconnage.md)*

BASE 2.0 separates **machine-checked folder state** from the **short operational instructions** an AI session reads when working inside a folder. Those operational instructions are shipped as immutable release files beside the program (`data/kernel.<lang>.md`, `data/kernel.pages.<lang>.md` and `data/kernel.server.<lang>.md`, each in `en`, `fr`, `de` and `it`). They name the three doors to a folder: Door A (the plain files, read by your assistant), Door B (the `base` program, on the command line or as an MCP server), and Door C (BASE Studio in the browser).

## The operational kernels

Read any kernel directly in its release file, `data/<name>`; `base version` lists the kernel files with their digests:

| Kernel data file | When it applies | Core discipline |
| --- | --- | --- |
| `kernel.<lang>.md` | Folder whose root declares no `Views:` (Door A, or Door B on the command line); `base start` writes it at the top of the root `AGENTS.md`. | Look at the folders, open the `AGENTS.md` of the part that fits and go down to the way of working; search again with words of your own before saying that nothing fits; follow the rules delivered to it, from the part up to the root, honouring `Replaces:` and `Adopts:`; with `base`, use `base find` and `base at <address>`; after a break, see what changed and reopen the way of working under way, with `--brief` when the budget is tight; write only with `base change`, then `base keep` and the witness of the preview shown, after the person's yes; add `base allow --expect` or `base run --expect` only after telling the person what the call does and getting their yes. Full text: `data/kernel.en.md`. |
| `kernel.pages.<lang>.md` | Folder whose root declares `Views:` (generated `INDEX.md` pages). | The same text but for the walk: open `INDEX.md`, then the `INDEX.md` of the part that fits, then the way of working, without answering from a page alone; go back up one page when no line fits; never edit an `INDEX.md`. Full text: `data/kernel.pages.en.md`. |
| `kernel.server.<lang>.md` | Session connected to `base serve` over MCP (Door B). | Call the MCP tool `find` with words of your own, then `at` on the way or ways of working that fit (after compaction the same two calls, with `brief: true` when the budget is tight), so every text arrives through `at`; call `run` only after the person, told what the call does as its `Effect:` line says and with which values, said yes to it, then report what `effect` and `output` say; preview edits with `change`, wait for the person's yes, then call `keep` with the witness of the preview shown, and ask for the yes again if the yes brings a change or the folder changed since. The server sends it after one line that names the folders it serves. Full text: `data/kernel.server.en.md`. |

All three end on how to speak to the person: about their work, starting with the answer or the question, with detail only if it serves the request.

When a folder started with `["start","<title>"]` (`kernel.<lang>.md`) later adds `Views: pages-3.` to its root `BASE:` line, the change that adds the declaration also gives the root `AGENTS.md` the pages variant in that language, `kernel.pages.<lang>.md` (and the change that removes it gives back the first), so Door A sessions navigate `INDEX.md` and never hand-edit it.

## Reading order for an assistant

1. **Locate, do not dump.** Start with `find` (or the root `AGENTS.md` / map) to identify the candidate way of working.
2. **Search again before abstaining.** If `find` returns nothing, search again with other words of your own. If no way of working fits and the person asks a question of fact, look up the passage or table that answers and cite its address. Otherwise say that nothing here covers it, and ask.
3. **Load with rules attached.** Open the chosen way of working with `at <way of working>`, which brings its delivered rules, the ways of working it follows and the tables and passages they cite at one hop. With `--pack <budget>`, no delivered rule is ever dropped to fit: if the rules do not fit, the call is refused because the mandatory rules need more tokens than the budget.
4. **Compute before guessing.** Use `at <table>[<key>]` for checked tables and `run` for declared tools, without estimating from prose.
5. **Propose before writing.** Preview every change with `change`, say what it prints in the words of the work, and write it with `keep` and the witness of that preview only after the person's yes.

## Shaping a folder by conversation (the guide folder and `guide.edits`)

BASE ships a shaping guide with each release, as a BASE folder that `base version` names on its line `guide: <folder>`, across four areas (starting a folder, shaping it, verifying it, and working across sessions; exact page count in the [Evidence Record](evidence.md)). An assistant does **not** need to install these files into a person's folder: it searches the guide with `base -C <guide> find <words>` and reads only the page it needs with `base -C <guide> at <page>`, keeping everyday conversations lean:

- **Speaking in the words of the work (`speaking-and-consent`, `reading-a-print`)**: leading with the answer or one useful question at a time, stating assumptions so the person can correct them, and translating `base change` prints into domain impact without ever claiming a change is "right".
- **Proposals and decision sheets before edits (`start/propose-adoption`, `work/create-a-decision-sheet`)**: reading raw notes to triage tasks into **Yes / Later / No** (`Due:` items) or rendering an offline multi-option decision sheet with trade-offs and one explicit recommendation before changing the folder.
- **Climbing the lock ladder (`kind-choice.md`, `shape/add-a-rule`, `shape/correct-a-mistake`)**: matching the safeguard to what one miss costs, from prose guidance (level 1) and delivered rules (level 2) to model-free checked tables or pure tools (level 3) and external capability gates or human sign-off (level 4), and pairing live fixes with a held-out neighbour example in `examples.md`.
- **Continuity across sessions (`work/keep-a-journal`, `work/run-a-work-ledger`)**: keeping dated decision traces or running a deterministic multi-session work ledger (`prog.mjs`, shipped in the guide folder at `work/run-a-work-ledger/prog.mjs` and installed with `guide.edits`) that queues open human choices into a decision sheet without blocking unrelated lanes.

If a team explicitly wants an editable copy of the full guide inside its own repository (after `["start","<title>"]`), the release file of edit lines `guide.edits` proposes it as the part `guide/`. Preview it:

```bash
base -C <folder> change --edits <guide.edits>
```

Review the preview and its witness; once the person says yes, write it:

```bash
base -C <folder> keep <witness>
```

Once installed, a page is read with `base at guide/<page>`, and a newer release proposes the difference the same way.

## Human-AI co-thinking inside BASE Studio (`contrib/studio-cothinker/`)

In Door C (`base serve --http`), an operator can enable the optional **Co-thinker** drawer (`contrib/studio-cothinker/panel.html` and `backend.mjs`) via `studio_extensions` in `--config` (guide page `shape/configure-studio`), on a server started with `--run`, since its backend is a program the server starts. It keeps AI in the human's loop inside the browser workshop:

- **Visible data boundary**: a header badge displays `{model} · {host}` (or `on this computer`) before any prompt is sent, and a method strip under each reply lists the exact read-only queries run and `Sent to the model: the text of <address>.`
- **Clarify before proposing**: when a request leaves a choice open, the drawer renders clarifying questions and drops premature edits until the person answers.
- **Hypothesis only, zero write authority**: the drawer runs in an opaque null-origin `<iframe sandbox="allow-scripts">`, can only call `read` and `propose` (`fetch` blocked), stages proposed edits on `Changes` behind `Keep` / `Discard`, and is hard-unmounted from the DOM before any `Write` confirmation sheet opens.

Normative kernel definitions, Studio extension contract, and the pages of the guide: [specs/program.md](../specs/program.md). See also [Human-AI Co-Thinking](co-thinking.md) and [Scientific Foundations](foundations.md).
