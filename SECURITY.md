# Security Policy

*Version française: [SECURITY.fr.md](SECURITY.fr.md)*

## Reporting a vulnerability

Please report security vulnerabilities privately via GitHub Security Advisories on this repository or by contacting Association AI Swiss (`security@a-i.swiss`). Do not open public issues for undisclosed vulnerabilities.

### Response commitments

- **Acknowledgement**: within 3 business days.
- **Initial triage and severity assessment**: within 10 business days.
- **Coordinated disclosure window**: up to 90 days from report to public advisory, or earlier once a fix is released.

## Scope of the reference implementation (`dist/base.mjs`)

The following mechanical controls are in scope and covered by `test/probes.mjs`:

1. **Path and symlink confinement.** Every read, write, and script execution path is canonicalized and confined inside the declared BASE root. Symlink escapes and traversal (`..`) are refused in the format reader (`E101`, `E300`), in `change` and `keep` (`R04`, `R05`), in configuration (`R07`), and in server `state`/`from` confinement (`R01`).
2. **Input hygiene against hidden prompt injection.** The format reader rejects invalid UTF-8 (`E107`), file names not in Unicode form C (`E102`), invisible, bidirectional or tag control characters (`E111`), and an HTML comment inside a line of an instruction file (`E203`). A comment that takes whole lines is reported (`N410`) and is left out of what `base at` gives an assistant; an assistant that opens the file itself still reads it.
3. **Two-phase agreed writes with witness verification under lock.** `change` previews changes and emits a 256-bit state witness (`v3:...`); `keep <witness>` writes only that exact change on that exact agreed state under `.base/kept.lock` (or Git plumbing under a Git repository), writes an intent record in `.base/pending/`, re-verifies the disk and agreed state under lock, fails closed with `R05` on drift, and places files via `fsync` and atomic hard-link/rename. The refusal names what differs and prints no witness, so a refused write cannot be confirmed by copying a value. The witness proves what was shown, not who read it.
4. **Environment isolation and execution logging.** `base test` (pure tool witness tables) and `base run` run tool scripts in a private copy with a scrubbed environment (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `AWS_*`, `GITHUB_TOKEN`, etc. removed unless explicitly listed with `--env` and allowed); optional OS sandboxing (`tool_sandbox: true`) applies Seatbelt on macOS or bubblewrap on Linux. Every `run` at level `local`, `external`, or `attest` writes a hash-chained trace-before-act entry (`started` before launch, `outcome` after) to the local execution log `run-log.jsonl`.
5. **An `Effect:` line in ten forms for tools** (or no `Effect:` line). Tools declaring `Effect:` are refused (`R06`) unless explicitly allowed by `base allow` (written outside the folder and pinned to the tool's code digest). On the command line, BASE cannot tell who typed `base allow`: neither a witness nor an allowance proves that a person said yes, so no text can stop an assistant with a shell from authorizing itself. The gate that holds is a harness that asks the person, or `base serve`, whose allowances are read from a file at startup and where no call adds one. `attest`-mode effects are never exposed over MCP.
6. **Read-only MCP server by default.** `base serve` exposes no write or tool-execution capability unless started with `--write` or `--run`.
7. **Loopback binding and Bearer authentication.** `base serve --http` binds strictly to `127.0.0.1`, requires a per-session Bearer token on mutating and RPC routes, and validates `Origin` headers to prevent cross-site local attacks.

## Support and security-fix commitment

AI Swiss commits to providing security fixes for BASE 2.0 for 12 months after publication, renewed in writing each year, and ensures that any future edition reads `BASE: 2.0.` folders directly or ships a deterministic converter. See [GOVERNANCE.md](GOVERNANCE.md).

## Explicitly out of scope

BASE 2.0 does **not** replace or provide:

- Identity and access management (IAM) or per-file reading permissions inside a shared folder. Put confidential material in a separate repository with OS/Git access controls.
- Data loss prevention (DLP) or network egress filtering over cloud model providers or custom user scripts.
- Default OS sandboxing of tool scripts that BASE starts (opt-in via `tool_sandbox: true` on macOS and Linux; no built-in OS sandbox on Windows).
- Guarantee of LLM obedience to natural-language instructions.
- Proof that a person said yes. A witness proves what a preview printed and an allowance what was permitted, not that anyone read the one or who typed the other; the human gate belongs to the harness or to `base serve` without `--write` and `--run` (see [Limits](docs/limits.md#7-a-witness-proves-what-a-preview-printed-not-that-anyone-read-it)).

An independent third-party security audit is planned and has not yet been conducted; current assurance rests on the public code, normative specifications, and automated adversarial probes (`test/probes.mjs`, [Evidence Record](docs/evidence.md)). See [Limits and Open Questions](docs/limits.md) and [Trust and Data Protection](docs/trust.md).
