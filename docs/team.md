---
track: practice
audience: "practitioners, team leads, engineers"
role: guide
next: "docs/scaling.md, docs/kernel-and-shaping.md, docs/trust.md"
---
# Working as a Team and Connecting Your Tools

*Version française: [docs/fr/equipe.md](fr/equipe.md)*

A BASE 2.0 folder is an ordinary Git repository. Teams collaborate through standard Git branches, pull requests, and `CODEOWNERS`, while BASE adds deterministic checks in CI and conflict-safe two-phase edits.

## 1. Connecting your AI tool (simplest first)

Each tool reaches a BASE folder in one of three modes. A tool with a terminal reads the files of the folder and runs `base` itself, with no MCP server. A local host without a terminal reaches the folder through the MCP server, `base serve`. A conversation on a website reaches no folder on your machine: you attach files and paste the kernel there to read and propose, and you write afterwards with the program on your own machine ([Using BASE from the web](from-the-web.md)). The library of scenes (`simulations/scenes/`) exercises the shipped kernels in live conversations; the runs recorded in `data/readings.tsv` applied no decision rule, so their readings carry verdict `trial` (signal only) and leave the other modes unmeasured ([Limits](limits.md#11-what-has-not-been-measured-with-models-and-people)). A file that `base connect <harness>` proposes is written by `base keep` after your yes.

| Tool | Recommended mode | How to connect it | Measured |
| --- | --- | --- | --- |
| **Claude Code** | Through the files and the command line, no MCP server. | Open the folder at its root. `base connect claude` proposes `CLAUDE.md` with the one line `@AGENTS.md`. Claude Code reads its `CLAUDE.md` files, and the root `AGENTS.md` through the import. Do not count on Claude Code to load the `AGENTS.md` of a part: the kernel tells the assistant to read the `AGENTS.md` of each folder from the part up to the root. With no `CLAUDE.md` in the folder or above it, Claude Code reads `AGENTS.md` itself (in recent versions). Let the assistant run `base` in its terminal. | Through the files and the terminal: `trial` subset on the shipped English folder kernel in `data/readings.tsv` (signal only, no decision rule, permission prompts answered by the test harness; design-phase runs used earlier kernel drafts; [Evidence Record](evidence.md)). Through the server alone: the connection and one `find` called on request; routing not measured. |
| **Codex CLI** | Through the files and the command line, no MCP server. | Open the repository at its root; Codex reads the `AGENTS.md` of each folder from the root down to the folder it works in, the deeper one overriding. An `AGENTS.override.md` is read in place of the `AGENTS.md` of its folder, and Codex stops adding files once they reach `project_doc_max_bytes`: keep that chain under the limit, or raise it. No harness file is needed. Let the agent run `base` in its terminal. | A few trial conversations, compared with nothing. Otherwise not measured. |
| **Cursor** | Through the files and the command line, no MCP server. | Open the folder at its root; Cursor reads `AGENTS.md` at the root and in subfolders, the more specific one taking precedence. Let the agent run `base` in its terminal. `base connect cursor` stays available: it proposes a `base serve` entry in `.cursor/mcp.json`. | Through the Cursor command line: `trial` runs in `data/readings.tsv` on the shipped folder kernels (English, French, German and Italian), on the English `pages-3` kernel, and with `base serve` connected beside the folder files (signal only, no decision rule). Through the server alone and in the Agents Window: not measured. |
| **Gemini CLI** | Through the files and the command line, no MCP server. | Open the folder at its root. `base connect gemini` proposes `GEMINI.md` with the one line `@AGENTS.md`: Gemini CLI reads `GEMINI.md`, and `AGENTS.md` through the import. Let the agent run `base` in its terminal. | Not measured, the import included. |
| **GitHub Copilot** (Copilot CLI, cloud agent) | Through the files and the command line, no MCP server. | Copilot cloud agent and Copilot CLI read `AGENTS.md`; the nearest `AGENTS.md` in the tree takes precedence. `base connect copilot` proposes `.github/copilot-instructions.md`, which sends Copilot to `AGENTS.md`. Let Copilot CLI run `base` in its terminal, and run `base check` in CI (section 3). | Not measured. |
| **VS Code chat** | Through the MCP server, started with `--write` for the person who keeps the folder, read-only for the others. | Copilot Chat in VS Code reads `AGENTS.md`. `base connect vscode` proposes a `base serve` entry in `.vscode/mcp.json`. | Not measured. |
| **Claude Desktop** | Through the MCP server, started with `--write` for the person who keeps the folder, read-only for the others. | `base connect claude-desktop` prints a JSON snippet that starts `base -C <path-to-folder> serve`, and the place of the configuration file of Claude Desktop on macOS, Windows and Linux; it writes nothing. Paste the snippet into that file, with the path of your folder. | Not measured. |
| **claude.ai, ChatGPT** | Attached files and the pasted kernel, to read and propose; the writing is done afterwards with the program on your own machine. | Attach `START-HERE.md`, or your `AGENTS.md` and the files it links. `base connect claude-web` or `base connect chatgpt` prints the kernel to paste, with its length against the limit the program holds for a pasted kernel; it writes nothing. Paste the block of [Using BASE without the program](without-the-program.md) with it. Then, on your machine, run `base change`, give your yes and run `base keep <witness>`. | Not measured. |

The server entry that `base connect claude-code`, `cursor` or `vscode` proposes, and the snippet of `claude-desktop`, start `base serve` without `--write`. Through that entry an assistant reads and shows a change, and a `keep` is refused before launch, naming the missing permission, until the person who keeps the folder adds `--write` to the arguments of the entry by hand. A session that gets both the files and a server entry receives two kernels, a combination not measured: choose one mode per folder ([Limits](limits.md#11-what-has-not-been-measured-with-models-and-people)).

A BASE `SKILL.md` is reached through the links of `AGENTS.md`, or with `base at`. Neither Claude Code nor Cursor loads it as a native Skill: Claude Code discovers Skills only in its own folders (`.claude/skills/` of the project, of a subfolder or of the person, and `skills/` of a plugin), and Cursor only in its skills folders (`.cursor/skills/`, `.agents/skills/`, and `.claude/skills/` for compatibility). Several tools let the `AGENTS.md` nearest to the work take precedence over those above it, while BASE delivers the rules of every `AGENTS.md` from the part up to the root: open the session at the root of the folder ([Limits](limits.md#13-assistant-tools-read-these-files-their-own-way)).

**Permissions of the harness.** `base connect <harness> --settings` drafts the settings file of a harness from one profile and proposes it as any change: the assistant reads, searches, previews (`base change`) and edits without asking, and the harness asks the person before `base keep`, `undo`, `allow`, `run`, `test`, `serve`, before a commit and before any other command. For Claude Code the draft also turns off the modes in which a classifier answers in the person's place, auto mode included, so a preview is no longer stopped by one; a person who prefers that mode asks for it with `--set person-answers=allow`, and the preview says first what it lets happen. Adjust a level with `--set <capability>=<level>`; nobody edits the JSON by hand. Once kept, the file is agreed: a later edit by anyone shows as not yet agreed, and `base check` says what a setting lets happen without the person's yes. What BASE cannot see, the person's own settings, `.claude/settings.local.json`, launch options and choices in the harness's interface, is in [Limits](limits.md#18-harness-settings).

`base serve` speaks the legacy revisions of MCP, which open with an `initialize` handshake, and the current one, in which no handshake opens the session: each request names its revision, and `server/discover` lists the revisions the server speaks. A client that speaks only the current revision connects; a client that asks `initialize` for it is answered with the highest legacy revision ([Limits](limits.md)). To connect an MCP host (`claude-code`, `cursor`, `vscode`, `claude-desktop`) without editing JSON by hand, run `base connect <host>`.

## 2. Coexisting with an existing repository

Before adding BASE 2.0 to a repository that already has AI files, note three clear rules:
- **`AGENTS.md`:** In a BASE 2.0 folder, `AGENTS.md` is the root face and must carry `BASE: 2.0.` directly under its `# Title` line (otherwise `base check` fails for a missing root `BASE:` declaration). You can keep your existing guidance inside the description or under `## Rules`.
- **`CLAUDE.md`:** `["start","<title>"]` writes no `CLAUDE.md` and leaves an existing one untouched. `base connect claude` proposes `CLAUDE.md` with the one line `@AGENTS.md`, written by `base keep` after your yes; for an existing `CLAUDE.md`, its print shows the whole file replaced by that line, so to keep your text, add the line `@AGENTS.md` to it yourself.
- **`SKILL.md` and dot-prefixed folders:** Every `SKILL.md` outside folders whose name begins with a dot is read as a BASE way of working. Dot-prefixed folders (`.cursor/`, `.claude/`, `.github/`, `.proposed/`) are outside the folder that BASE reads. To leave out another path, write an `Ignore:` line in the head of the root `AGENTS.md`.

## 3. Six decisions to write down once for a team repository

1. **Who reviews changes:** protect `main` and declare `CODEOWNERS` per part (`legal/`, `finance/`, `support/`).
2. **Which folders stay in separate repositories:** because BASE 2.0 intentionally has no per-file reading ACLs inside a shared folder, confidential HR, payroll, or legal material belongs in a separate access-controlled Git repository.
3. **What never gets committed:** keep the texts waiting under `.proposed/` and local model credentials out of Git via `.gitignore`, and store the Run Stores of the evaluation bench outside the BASE folder (`node scripts/bench.mjs --play --out ../runs`; writing output directories directly inside the folder outside a hidden dot-directory would pollute the folder's own files and is refused as a call whose form is wrong).
4. **Line endings:** pin `* text=auto eol=lf` in `.gitattributes` so cross-OS edits never create noisy CRLF diffs.
5. **Authoritative CI gate:** run `base check --state rev:HEAD` (where `rev:` reads a committed Git revision directly) and `base test` in CI rather than relying on a local pre-commit hook, which exits `0` with one warning line if `base` is missing from `PATH`. To post an automated pull-request review comment summarizing rule delivery changes (`base change --from rev:main`) and concrete decision-table outcome flips (`contrib/counterfactual-diff.mjs`), run `node contrib/ci-impact.mjs -C <folder> --from rev:main --fail-on-failure` (add `--lang fr` for a French comment).
6. **Serving large multi-part repositories safely:** because BASE computes the delivery of rules across all parts at once, one validation error sets aside the text it damages, and every task that needs that text answers incomplete until it is repaired (`at` says `incomplete`, and a query inside the damaged text is refused, the refusal saying the text is set aside). In large repositories, run end-user `base serve` against a verified checkout or worktree of `main` (gated by CI), and keep independent organizational domains in separate roots (`base serve --folders <name=path>`) or pinned `Mounts:` packages so an edit in one domain never blocks another.

## 4. Two people editing the same folder

1. **Preview and witness:** Alice previews a rule edit with `base change` and receives the witness of that preview (`v3:...`), which ties the agreed state before, the state after and the exact edits.
2. **Concurrent edit protection:** If Bob commits another change first (changing disk or agreed state), Alice's `base keep <old-witness>` is refused under the exclusive lock of the folder root as a stale write, naming what differs. Nothing is clobbered. The refusal prints no witness: Alice previews again (`base change`), shows the new preview, and asks for a new yes before writing. Note: this stale-state refusal guards a single writer against stale state; it does not replace Git pull-request review or multi-user merge workflows.
3. **Git stays the history:** In a Git repository, `base keep` commits clean UTF-8 files via Git plumbing (with a `Base-Kept:` trailer); when signed commits are required (`commit.gpgsign`), `keep` places the files and prints the exact `git commit` command so the person's signed commit is the agreement and carries a verifiable signer. Review with `git diff` and `base change --from rev:HEAD`, then open a pull request.
4. **Optional pre-commit hook:** The guide page `verify/pre-commit-and-review` (`base -C <guide> at verify/pre-commit-and-review`) gives a 3-line `.git/hooks/pre-commit` that runs `base check`. If `base` is not on `PATH`, the hook lets the commit through with one warning line. It checks the folder on disk, not what is staged, so CI remains the authoritative gate.

## 5. Sovereign or self-hosted models

The BASE 2.0 core (`dist/base.mjs`) never calls any model API. To run semantic finding or evaluation against a local or sovereign model (such as Ollama, vLLM, or a Swiss/EU OpenAI-compatible endpoint), configure `contrib/find-llm.mjs` or `contrib/conversation-adapter.mjs` via `--config`. See [Trust, Data Protection, and Institutional Pilot](trust.md).

## 6. Sharing and mounting starter packages (`Mounts:`)

A `Mounts:` package is an ordinary BASE 2.0 folder copied into a subfolder (for example `shared/co-thinking`) and pinned by its SHA-256 tree digest (`Mounts: shared/co-thinking sha256:<digest>`). No central registry is needed:

- **Universal starter packs in `examples/packs/`:** The repository ships two reference packages that hold no law of any country, so no change of law forces an update:
  1. `examples/packs/co-thinking`: human-AI review calibration tables (`calibration.md`, with error-rate bands in percent), citation rules with the marker `[TO VALIDATE]`, producing-versus-learning separation (`May be replaced.`), and a pure readiness-scoring tool.
  2. `examples/packs/incident-hygiene`: operational severity and response-window tables (`severity.md`, with `min` duration ranges), rollback discipline, customizable escalation rules (`May be replaced.`), and a pure SLA budget tool.
- **Adopting and specializing locally:** Copy a package into `shared/<name>`, preview its pin with `printf '["pin","shared/<name>"]\n' | base -C <folder> change --edits -`, then write it with the same line and `base -C <folder> keep <witness> --edits -`, adopt its standing rules with `Adopts: shared/<name>`, and override any rule marked `May be replaced.` in your own `AGENTS.md` using `Replaces: shared/<name>#<rule-slug>` (mandatory rules without `May be replaced.` refuse overrides).
- **Federated domain and national packages:** Country-specific or sector-specific rules (tax rates, statutory procurement thresholds, accounting standards, sector collective agreements) belong in dedicated Git repositories maintained by the domain stewards responsible for them (professional associations, chambers of commerce, public authorities), fetched at a tagged commit via `["fetch", ...]` and verified locally by `base check` and `base check --behind`.

## 7. Which rules held on a past date

An audit asks which rules governed the assistant on a given day. In a folder kept in Git, two commands answer it without a checkout and without writing anything. The first names the commit that the branch had at the end of that day, and the second asks `at` on that commit:

```bash
R=$(git -C <folder> rev-list -1 --first-parent --before="<date> 23:59:59" HEAD)
base -C <folder> --state rev:$R at <way of working>
```

On a way of working, `at` prints its steps and every rule delivered to it, each with the text it had in that commit. On the same commit, `at <part> --body` prints the rules in force in a part, and `why <rule> <way of working>` says why one rule reached a task or did not. `git rev-list --first-parent` keeps to the commits of the branch itself: a commit made on another branch before the date and merged after it was not yet in force on that date.

A worked example on the mountain hut of `examples/`: a copy of `examples/mountain-hut`, kept in Git as `hut`, was agreed on 1 March 2026, and an agreement on 1 April added "Tell the cook in person." to the allergy rule. On 14 March the rule did not say it yet:

```text
$ R=$(git -C hut rev-list -1 --first-parent --before="2026-03-14 23:59:59" HEAD)
$ base -C hut --state rev:$R at reception/group-booking
== .#record-every-dietary-allergy-before-service | instruction | AGENTS.md:18-20 | 3 lines ==
### Record every dietary allergy before service

Never treat a guest allergy note as informal. Log it on the evening sheet and verify with the kitchen before confirming half-board.
```

The print is cut to the allergy rule; the whole print also gives the steps of the way of working and its other rules. Without `--state`, the same call gives the rule of today, which ends with "Tell the cook in person."

The commit is what was agreed on that date. A commit made by hand, outside `base keep`, is read the same way, but no witness ties it to a preview shown to a person: `base check` counts such commits on its line `agreed outside base:`. Edits that stood on the disk without being committed, which a session may have read, leave no trace in the history. A folder outside Git cannot answer the question without changing anything ([Limits](limits.md#10-what-one-state-cannot-show)).
