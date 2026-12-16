# Contributing, adapting, reusing

*Version française: [CONTRIBUTING.fr.md](CONTRIBUTING.fr.md)*

BASE is built as a clean, open starting point you can use as is, adapt internally, or fork freely under [Apache-2.0](LICENSE) (code and the two suites) and CC BY 4.0 (the text of the standard, documentation and examples). [LICENSING.md](LICENSING.md) gives the license of each part, and [TRADEMARKS.md](TRADEMARKS.md) says which name a fork takes.

## How to contribute

1. **Read the normative specs first.** Format rules live in [specs/format.md](specs/format.md); CLI, MCP, and Studio rules live in [specs/program.md](specs/program.md).
2. **Keep changes minimal and verified.** Every new behaviour or bug fix must include a conformance vector, unit test, adversarial probe (`test/probes.mjs`), or workflow simulation (`test/simulations.mjs`).
3. **Run the full gate locally:** commit, then run `npm run check:all` on the clean tree, once the [prerequisites](DEVELOPING.md#prerequisites) of `DEVELOPING.md` are in place (Python 3, `npm ci`, `npx playwright-core install chromium-headless-shell`, the rule tools). The gate plays the steps of the CI and stops at the first step that misses one of them; `node scripts/gate.mjs --fast` plays the short steps on a tree not yet committed.
4. **Sign off your commits (DCO):** `git commit -s` adds the line `Signed-off-by: Your Name <your address>`, by which you certify, under the [Developer Certificate of Origin 1.1](https://developercertificate.org), that you have the right to contribute the work under [the terms below](#the-terms-of-a-contribution). The CI refuses a commit without that line.

## The terms of a contribution

BASE takes contributions under the Developer Certificate of Origin and asks for no contributor agreement and no transfer of copyright. You keep the copyright in what you write. By sending a contribution with a `Signed-off-by` line, you agree to the following.

1. **You license your contribution under the license of the file it changes**, the one [`REUSE.toml`](REUSE.toml) gives that file ([LICENSING.md](LICENSING.md)): Apache-2.0 for code and for the two suites, CC BY 4.0 for the text of the standard and for documentation. A new file takes the license of the folder it goes in.
2. **A contribution to the standard is licensed under both Apache-2.0 and CC BY 4.0**, whatever file it changes. The standard is `specs/`, `suite/`, `suite-interface/` and the tables these share with `data/`. The same sentence, grammar rule or table often stands in the text and in a suite, which carry different licenses: the two licenses let AI Swiss, the editor of the standard, place your contribution in either. Under Apache-2.0, section 3, they also carry your patent licence for what you contributed.
3. **You certify the Developer Certificate of Origin 1.1** for each commit: the work is yours, or you have the right to submit it under these terms, including where an employer or a client holds rights in what you write. This also holds for what a tool wrote for you: you answer for it as for your own text.
4. **Your sign-off is public and stays.** The name and the address of the `Signed-off-by` line are kept in the history of the repository, which anyone can read and copy. Use the name and the address you accept to see published.

AI Swiss publishes contributions under the same licenses it receives them under. A license that these terms do not give, AI Swiss asks you for.

## Where to put changes

- **Format reader or operations**: `src/core/`, `src/ops/`, and `specs/format.md` or `specs/program.md` (rebuild `dist/base.mjs` with `npm run build`; [DEVELOPING.md](DEVELOPING.md) lists every generated file and its source).
- **BASE Studio**: `ui/studio/` (rebuild with `npm run build`, then run `npm run test:studio` for the unit tests and `npm run test:e2e` for the page in a browser).
- **Opt-in model or gateway integrations**: `contrib/` (never add model SDKs or API keys to `src/`).
- **Documentation and examples**: `docs/` (English and French parity) and `examples/` (must pass `base check` and `base test`).
- **Translations** of the pages, of the messages and of the Studio: [TRANSLATING.md](TRANSLATING.md).

## What the project deliberately avoids

- Third-party runtime dependencies in `dist/base.mjs`.
- Hidden background daemons, telemetry, or cloud lock-in.
- Undocumented heuristics or silent fallbacks that weaken determinism.
- Claims without explicit limits or unmeasured performance promises.

## MCP protocol maintenance

Supported MCP protocol versions are negotiated explicitly in `src/server/core.mjs` and covered by `test/probes.mjs` and `test/simulations.mjs`. When a new MCP specification revision is added, update `specs/program.md`, `src/server/core.mjs`, and the protocol negotiation probes together.

See [GOVERNANCE.md](GOVERNANCE.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for project decision-making and community standards, and [TRADEMARKS.md](TRADEMARKS.md) for the names.
