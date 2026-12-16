---
track: governance
audience: "DPO, CISO, legal teams, public institutions"
role: guide
next: "docs/positioning.md, docs/limits.md"
---
# Trust, Data Protection, and Institutional Pilot

*Version française: [docs/fr/confiance-et-donnees.md](fr/confiance-et-donnees.md)*

This guide is for DPOs, CISOs, legal teams, and institutional reviewers evaluating BASE 2.0.

> **Disclaimer:** This document is informative engineering guidance, not legal advice. Your institution's legal counsel and DPO remain responsible for any formal compliance assessment or DPIA.

## 1. Data-flow candour (Swiss FADP / LPD, GDPR, CLOUD Act)

- **What stays local by default:** `dist/base.mjs` is a local, deterministic Node.js executable with no external runtime dependency and no telemetry. It opens no network connection itself: what reaches a network is a module you configure (way 1 below) or one of the two git commands of way 3. BASE Studio binds exclusively to `127.0.0.1` with a per-session Bearer token.
- **Where data or network calls can leave:** Data or network traffic leaves your machine only through these three ways:
  1. An AI model, IDE harness, or a module you configure (a finder given by `--finding <cmd>` or the configuration, a verifier, a Studio extension backend `studio_extensions` in `--config`, the `contrib/` adapters).
  2. A tool script that BASE starts. No tool runs until its code is agreed and the person allowed it: `base allow` prints the tool (its `Effect:` line, its script, the digest of its code) and writes an allowance line, outside the folder, only on the person's yes; the line holds the digest, so a changed byte asks again. A tool with no `Effect:` line makes no claim: its level is unknown, no grant covers it, and it runs only by an allowance that names its own address. A tool that acts outside the folder and is not idempotent also needs the witness of the call that was shown, and an `(attest)` tool runs only at the person's terminal. The script runs in a private copy of its code with a scrubbed environment. BASE confines neither the script nor what it reaches: an `Effect:` line is the author's word, to be read in review, and a tool of level local or above writes in the folder (an instruction file it writes waits for a yes). On the command line, BASE cannot tell who typed `base allow ... --expect` or a witness: they bind the bytes and the values that were shown, and neither proves that a person said yes. The gate that holds is a harness that asks the person, or `base serve`, whose allowances are read from a file when it starts, and where no call adds one ([Limits](limits.md#3-data-sovereignty-depends-on-your-model-provider-and-tools)).
  3. Git package commands that contact a remote repository declared in your folder (`base check --behind`, which runs `git ls-remote`, and `base change` / `base keep` with a `fetch` edit, which runs `git fetch` using your local Git credentials; both are gated behind `--run` on the MCP server).
- **CLOUD Act and jurisdiction candour:** Using a plain-text BASE folder with a US-headquartered cloud LLM provider does **not** shield the text sent in prompts from US CLOUD Act jurisdiction. Institutions handling sensitive or personal data under Swiss FADP (LPD) or EU GDPR must pair BASE with a sovereign, self-hosted, or contractually compliant model provider, and separate confidential documents into dedicated access-controlled repositories.

## 2. DPIA control mapping (BASE 2.0 mechanisms)

| Control area | What BASE 2.0 provides mechanically | What stays with the institution |
| --- | --- | --- |
| Integrity & prompt-injection hygiene | `base check` rejects invalid UTF-8, file names not in Unicode form C, invisible, bidirectional-override or tag characters, HTML comments inside a line of an instruction, and symbolic links. It reports a comment on whole lines, which `base at` leaves out. An entry under a path that `Ignore:` removes is not read and raises nothing; no write, `move` or `fetch` goes through a link, even one under such a path. | Human review of rule and document content via Git PRs and `CODEOWNERS`. |
| Change accountability | Two-phase `change` previews exact diffs and semantic impact against the last Git commit (`base change --from rev:HEAD`); `keep <witness>` writes only that exact change on that exact agreed state (using the 256-bit `v3:...` witness printed by `change`) and commits cleanly under Git plumbing or writes to the plain side store. A witness proves what a preview printed, not that anyone read it: an assistant that can run `keep` can preview and confirm alone. A stale write whose folder or edit changed since the preview is refused, and the refusal names what differs and prints no witness. | Asking the person before each write (a harness that asks, or `base serve` with neither `--write` nor `--run`), enforcing branch protection, signed commits, and peer review. |
| Side-effect least privilege | `base serve` is read-only by default; no tool runs without agreed code and an allowance line the person gave by `base allow`, a tool with no `Effect:` line only by a line that names its address, and an external tool that is not idempotent only with the witness of a shown call; the refusal prints the tool and the call that the person's yes would be; an instruction or harness file that a tool of level `local` or above wrote is returned to its agreed bytes, and what the tool wrote waits under `.proposed/`; an `(attest)` tool is never exposed on MCP and asks, on the terminal of the person, for a code drawn for that call. | Reviewing and OS-sandboxing custom tool scripts before allowing them. |
| Harness configuration | The settings files and hook folders of a harness that the register names belong to the agreed set: a changed one counts as not yet agreed until it is kept. `base check` reports, among the settings its register names, those that let a write or a command run without a yes, and `base change` prints first, in its `trust` block, each edit that widens trust. | Settings outside the folder, personal files that git ignores, launch options, choices made in the interface of the harness, and the updates of each harness ([Limits](limits.md)). |
| Audit trail | `base check --json`, written by the operator to a file, is a deterministic verification report with the SHA-256 digest of the state; an audit record, which `base serve` or the command line writes when asked ([command reference](cli-reference.md)), is written so that a stop, a torn write or a full disk hides no act made and claims none that was not made, and a cut line reads as a fragment; its chain detects an accident, and a rewrite of the whole file escapes it; the evaluation bench (`scripts/bench`) writes a content-addressed Run Store (`blobs/sha256/<hex>`) that the operator keeps or purges. | Archiving reports and retaining or purging Run Stores and model or tool logs under institutional retention policies. |
| Access separation | Separate Git repositories, each served by its own process; `--folders` lets one person switch between folders they can already read, and gives no access separation. | IAM, encryption at rest, and DLP controls. |

**Conditions for "no external action without approval".** A guarantee such as "no client email leaves without human approval" holds mechanically only when all three deployment conditions are met: (1) the external action is declared as a BASE tool in the folder; (2) the AI host has no other connector or shell route to perform that action outside BASE; and (3) the MCP door is read-only or the tool declares `(attest)`. Any host that sends mail through its own built-in connector bypasses BASE entirely and falls outside this guarantee.

**A record of calls.** The program writes no log of searches (`find`, `at`, `facts`, `why`, `check`), so read queries remain strictly read-only. For every `run` of a tool at level `local`, `external` or `attest` (at every door, command line included), the program always writes a hash-chained local execution log in the user's configuration directory (`run-log.jsonl`, `started` flushed before the act and `outcome` after, with input values hashed by default unless requested in clear via `BASE_RUN_LOG_CLEAR=1`). No setting disables it; an interrupted `started` line without an outcome is flagged as unknown outcome on the next run, and `base check` reports the log path and size. Because the SHA-256 digest of a short input value can be recovered by guessing, `run-log.jsonl` counts as personal data in the inventory below: the person can erase it (leaving one dated erasure line recording how many lines were removed), and an organization that must retain execution logs copies it off-machine via its backup or log-shipping procedure. A team that also needs a full record of read calls keeps it outside the program, in one of two ways:

- *A wrapper around the command.* The wrapper runs each `base` call with `--json` and appends the one line it prints: the envelope of the call, with `operation`, `arguments` (the values given to a tool included), `digest` (the state of the folder it answered on), `exit`, `refusal`, and for `run` the `script_digest`, the `grant`, `executed`, `code` and `output`.
- *A relay in front of `serve --http`.* A relay on the same machine forwards each `POST /mcp` with its `Authorization` header and the `Host` `127.0.0.1:<port>`, and logs the request and the answer: the answer of a `tools/call` carries the same envelope in `structuredContent`. When cryptographic proof of human approval is required before mutating calls (`keep` or `run`), `contrib/attest-relay.mjs` provides a reference loopback relay that verifies WebAuthn Passkey assertions (with User Verification), Ed25519/P-256 signatures, or OpenSSH `allowed_signers` signatures over the exact `v3:` or `r3:` witness and writes an append-only `base.attest-log.v1` receipt log.

Such a record shows what was asked and what the program answered. It does not show who asked, since the program knows no person, nor what a tool did outside beyond its `output` line. It holds the values and outputs of the calls, so it enters the inventory below with its own retention.

## 3. Where personal data can appear (trace inventory)

Before completing a DPIA, note every place where text from a session or folder may be stored (BASE never purges these automatically):

| Trace / file | Written by | What it can hold | Retention / deletion |
| --- | --- | --- | --- |
| `examples.md` | Human or assistant via `change` and `keep` | Example user requests (avoid pasting real client names) | Tracked in Git history |
| `.base/objects/` and `.base/undone/` | `base keep` and `base undo` (plain binding) | Every replaced text kept as a content-addressed object and every undone copy (`undone/` is never purged automatically) | Delete specific objects or remove `.base/` and re-agree on each machine; `base check` names any broken manifest history |
| `.proposed/` | `base change` and Studio drafts | Waiting proposal files, set-aside tool outputs (`.aside`), and unsaved Studio editor drafts | Local to the folder; delete once applied or discarded |
| Git commits & diffs | `base keep` or developer (`git commit`) | Every historical version of rules, tables, and notes | Managed by your Git hosting policy |
| `met.jsonl` and allowances file (`~/.config/base/`) | `base keep` and `base allow` | Local paths of folders met, binding metadata, tool addresses and code digests allowed | Local user configuration directory; edit or delete per machine |
| `run-log.jsonl` | `base run` (local/external/attest) | Hash-chained execution records (or clear values under `BASE_RUN_LOG_CLEAR=1`), timestamps, outputs | Erase via local erasure procedure (leaves one dated erasure line) |
| `check --json`, written to a file | Operator CLI | File paths, findings with their arguments (which can quote table values, such as a client named in a key column), the digest of the state (no document bodies) | Operator-managed file |
| Run Store (`--out <runs-dir>`) | Evaluation bench (`scripts/bench.mjs`) | Test transcripts, prompts, and blobs (`blobs/sha256/`) | Operator-managed directory (keep outside Git) |
| Connected AI model / tool logs | External provider or script | Any file text or user prompt sent during a session | Governed by provider contract and local OS |
| Sync-service conflict copies | Cloud sync clients (iCloud, OneDrive, Dropbox) | Copies of modified Markdown files or `.base/kept` created during concurrent edits | Reported by `base check`; resolve and delete on every synced machine |
| `serve --export <file>` | The person who runs it | Addresses, titles, descriptions, findings, and the values of tool examples (no body of a rule, way of working or passage), which can be personal data such as an email address | File kept by whoever exports it; it travels when shared |
| A record of calls (wrapper or relay, section 2) | The team that keeps it | Each envelope: the values given to tools, their outputs, refusals | As the team decides; BASE keeps none |

## 4. Copyable DPIA skeleton (starting template)

Copy this skeleton into your compliance register and replace every `[TO COMPLETE]` placeholder before any production use with personal data:

```markdown
# DPIA: BASE 2.0 Folder ([TO COMPLETE: Unit / Project Name])

- Data controller: [TO COMPLETE]
- DPO / Security contact: [TO COMPLETE]
- Folder repository & access group: [TO COMPLETE]
- Personal data categories in folder or prompts: [TO COMPLETE: none / public only / internal / sensitive]
- Model provider & hosting jurisdiction: [TO COMPLETE: e.g., local Ollama / Swiss host / EU contract]
- Authorized external tools (lines of the allowance file, written by `base allow`): [TO COMPLETE: none / list exact grants]
- Mounted external packages (`Mounts:` lines, origins in `packages.md`): [TO COMPLETE: none / list repos and pinned tags]
- Retention policy for Git history, reports written from `check --json`, and Run Store: [TO COMPLETE]
- Residual risk accepted by: [TO COMPLETE: name, role, date]
```

## 5. 90-Minute Institutional Pilot (non-personal data only)

Run this timed pilot using non-personal public or synthetic operational rules (never personal data) to verify what BASE 2.0 does mechanically:

1. **Minutes 0 to 20 (Inspect and verify):** From the BASE clone, run the commands of the [Two-Turn Demo](demo-60-seconds.md), including its optional "break the table" step, and `base -C examples/mountain-hut test`. The demo triggers an intentional refusal of a call not shown to the person and a missing-table-case error in `base check`.
2. **Minutes 20 to 50 (Create a synthetic institutional folder):** Make an empty temporary folder `<folder>` and run `git init` in it. Every `base` command of the pilot names that folder with `-C`: run from the BASE clone without it, `base` works on the clone itself. Preview the start with `printf '["start","Pilot Office"]\n' | base -C <folder> change --edits -` and confirm with the same line piped to `base -C <folder> keep <witness> --edits -`; a change kept in a file lives outside the folder (`../start.json`) or under `.proposed/`, which BASE treats as waiting proposals and which you leave out of every commit; anywhere else it becomes information of the folder. Add 2 real public rules, 1 checked decision table, and 3 test queries in `examples.md` the same way. Verify with `base -C <folder> check` and `base -C <folder> find`.
3. **Minutes 50 to 75 (Inspect in BASE Studio and test two-phase write):** Launch `base -C <folder> serve --http 8420 --write`, edit a rule in BASE Studio, inspect the semantic diff preview, confirm with witness, and verify `git log -1` and `base -C <folder> change --from rev:HEAD~1` (comparing against the prior commit). If `-C` names a folder that does not exist, the call is refused as not read, naming the path. If port 8420 is already in use, `serve` is also refused as not read, naming `127.0.0.1:8420`: pick another port.
4. **Minutes 75 to 90 (Decision review: continue or stop):** Review the [Limits and Open Questions](limits.md) checklist and the [Mechanism, Harness, or Instruction](overview.md#mechanism-harness-or-instruction) table with IT security and business owners.

**Scope of the pilot:** It establishes transparently what the format, verifier, and server do mechanically. It is not by itself a production security sign-off for personal data.
