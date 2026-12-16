# Licensing

**English** · [Français](LICENSING.fr.md) (authoritative)
<!-- fr-synced: 75fe5c0d5de7a6ece83ff5491f249af9d4dd2068 -->
<!-- REUSE-IgnoreStart: the tags and notices on this page describe other files; REUSE.toml gives the licence of this one. -->

BASE: Build Assistants with a Structure of Expertise

Copyright 2026 Charles-Edouard Bardyn and contributors. Published by AI Suisse (AI Swiss), https://a-i.swiss

Use cases in partnership with Innovaud (https://innovaud.ch)

BASE was created by Charles-Edouard Bardyn, who is its author and keeps the copyright. It is published by AI Suisse (AI Swiss), an association under articles 60 and following of the Swiss Civil Code, Neuchâtel, IDE CHE-338.248.751, under a written license from the author: the association may publish BASE under the licenses of this page and edits the standard. Each person who contributes keeps the copyright in their contribution and licenses it under the terms of [CONTRIBUTING.md](CONTRIBUTING.md).

BASE uses four licenses, which separate executable code and the test suites, the text of the standard with the documentation, Unicode data, and the text font. The tests also hold files of another project, under Apache-2.0 and MIT. This page is a summary. The license of each file is the one `REUSE.toml` gives it, and the terms are those of the legal texts under `LICENSES/`: where this page and one of them differ, the legal text governs.

## Code and the two suites

Code files, scripts, tests, the two conformance suites of the standard, build tooling, package configurations, and optional integration modules are published under the Apache License 2.0.

This includes in particular:

- `src/`
- `ui/` (except the text font under `ui/tokens/fonts/`, under `OFL-1.1`)
- `scripts/`
- `test/` (except the schemas of the tool protocol under `test/fixtures/mcp-schema/`, see [Schemas of the tool protocol](#schemas-of-the-tool-protocol), the kernels kept under `test/oracle/draft-2/`, under CC-BY-4.0, and two Unicode tables under `Unicode-3.0`)
- `suite/` (except its Unicode tables, under `Unicode-3.0`)
- `suite-interface/`
- the tables of `data/` that the build copies byte for byte from a suite (`data/MANIFEST`, `data/codes.tsv`, `data/conflict-names.tsv`, `data/effects.tsv`, `data/harness-files.tsv`, `data/harness-keys.tsv`, `data/kinds.tsv`, `data/lines.tsv`, `data/names-refused.tsv`, `data/next.tsv`, `data/operations.tsv`, `data/options.tsv`, `data/page-text.tsv`, `data/refusals.tsv`, `data/sfold.tsv`, `data/trust-differences.tsv`, `data/words.tsv`) and six runtime data files of the program (`data/harnesses.tsv`, `data/refusal-doors.tsv`, `data/finders.tsv`, `data/function-words.tsv`, `data/find-constants.tsv`, `data/checks.json`)
- `dist/` (the two programs also fall under the licenses of what they embed, see [Built files](#built-files))
- `contrib/`
- `simulations/`
- `data/studio.html` and `data/messages-studio.*.tsv` (the page of Studio and its four tables of messages, copies of those of `ui/studio/`)
- the three release assets of the guide folder (`assets/guide/pages/**/*.mjs` and `assets/guide/pages/**/*.html`)
- the demonstration scripts of the examples (`examples/**/*.mjs`)
- `.github/`
- `package.json`, `NOTICE`

SPDX-License-Identifier: Apache-2.0

Full legal text, distributed with this repository and the package: `LICENSES/Apache-2.0.txt` (verbatim copy of https://www.apache.org/licenses/LICENSE-2.0). `LICENSE`, at the root, is the same file. `NOTICE`, at the root, holds the attribution notices that section 4(d) of that license asks a redistributor to keep.

## The text of the standard, documentation, examples, and educational content

The normative specifications, Markdown files, kernels, messages, examples, guides, and visual assets are published under the Creative Commons Attribution 4.0 International license (CC BY 4.0), unless stated otherwise in a given file.

This includes in particular:

- `specs/` (the text of the standard, see [The standard](#the-standard))
- `README.md`, `README.fr.md`, `START-HERE.md`, `START-HERE.fr.md`
- `MANIFESTO.md`, `MANIFESTO.fr.md`, `MANIFESTO.de.md`, `MANIFESTO.it.md`
- `GOVERNANCE.md`, `GOVERNANCE.fr.md`, `CODE_OF_CONDUCT.md`, `CODE_OF_CONDUCT.fr.md` (adapted from the Contributor Covenant 2.1, itself under CC BY 4.0)
- `CONTRIBUTING.md`, `CONTRIBUTING.fr.md`
- `SECURITY.md`, `SECURITY.fr.md`
- `LICENSING.md`, `LICENSING.fr.md`, `TRADEMARKS.md`, `TRADEMARKS.fr.md`
- `ARCHITECTURE.md`, `ARCHITECTURE.fr.md`, `DEVELOPING.md`, `DEVELOPING.fr.md`, `TRANSLATING.md`, `TRANSLATING.fr.md`
- `CHANGELOG.md`, `CHANGELOG.fr.md`, `RELEASING.md`, `AGENTS.md`, `CLAUDE.md`
- `docs/` (except the two built pages `docs/mechanisms.html` and `docs/simulations.html`, see [Built files](#built-files))
- `examples/` (except its demonstration scripts `*.mjs`, under Apache-2.0)
- `data/` for the kernels, the cards, the messages, `statements.tsv`, `readings.tsv`, `platforms.tsv`, `protocols.tsv`, `harness-names.tsv`, `agent-skills-limits.tsv` and the help texts (the tables copied from a suite, the six runtime data files listed above, and the page of Studio are under Apache-2.0; the Unicode tables are under `Unicode-3.0`; `data/guide.edits` is a built file, see [Built files](#built-files))

You are free to share, copy, redistribute, adapt, and transform this content, including for commercial purposes, provided that you credit the source, give a link to the license, and indicate if you made changes (section 3(a) of the license).

Recommended attribution:

BASE, Build Assistants with a Structure of Expertise, by AI Swiss, https://a-i.swiss, under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)

The files under `docs/public/assets/` that show the logos of BASE and of AI Swiss are under this license for their copyright only. Section 2(b)(2) of the license grants no trademark right: [TRADEMARKS.md](TRADEMARKS.md) says what these logos and names may be used for.

Full legal text, distributed with this repository and the package: `LICENSES/CC-BY-4.0.txt` (verbatim copy of https://creativecommons.org/licenses/by/4.0/legalcode)

SPDX-License-Identifier: CC-BY-4.0

## The standard

The standard BASE 2.0 has two normative parts, and each has one license.

- **Its text** (`specs/format.md` and `specs/program.md`) is under CC BY 4.0 alone. AI Swiss offers it under no second license. You may copy it, translate it, quote it and adapt it with attribution; a changed text is not an edition of BASE and takes another name ([GOVERNANCE.md](GOVERNANCE.md), [TRADEMARKS.md](TRADEMARKS.md)).
- **Its two suites** (`suite/` and `suite-interface/`) are under Apache-2.0, the license of code, so that a program can run them, embed them and ship them with its own tests without a question of license.

A piece of content that stands in both parts, such as the grammar of Annex A, the register of codes or a sentence that a vector quotes, is available under the license of the file you take it from.

## Patents

**The text of the standard comes with no patent licence.** CC BY 4.0 licenses copyright and similar rights only: its section 2(b)(2) states that patent and trademark rights are not licensed. Whoever writes a program from the text of `specs/` receives the right to copy and adapt that text, and receives from the author and from AI Swiss no licence and no promise under any patent on what the text describes. Neither has signed a patent promise for the standard (no Open Web Foundation agreement, no second license that carries a patent clause).

The Apache License 2.0 holds a patent clause (section 3). It covers the files under that license, which are the program, its tests and the two suites: each contributor grants a licence on the patent claims it can license and that its own contribution, alone or combined with the work it was contributed to, necessarily infringes. That licence ends for whoever brings a patent suit over the work. It reaches the files as published and what is derived from them, and it is not a promise about a program written separately from the text.

At the date of this edition, neither the author nor AI Swiss has filed a patent application on what the standard describes. No statement on this page is an assurance about patents held by others.

## Unicode data

The tables `casefold.txt`, `ccc.txt`, `chars.txt`, `compose.txt`, `decomp.txt` and `ignorable.txt` (under `data/` and `suite/`), two tables kept under `test/oracle/draft-1/data/`, and the programs `dist/base.mjs` and `dist/base-from-1.mjs` that embed them, hold data derived from the Unicode Character Database (the version of each table is in `suite/MANIFEST`). This data is under the Unicode License v3, Copyright (c) 1991-2026 Unicode, Inc.

Full legal text, distributed with this repository and the package: `LICENSES/Unicode-3.0.txt` (verbatim copy of https://www.unicode.org/license.txt)

SPDX-License-Identifier: Unicode-3.0

## Text font

The file `ui/tokens/fonts/Inter-latin.var.woff2` is a Latin subset of the Inter font, Copyright (c) 2016 The Inter Project Authors (https://github.com/rsms/inter), published under the SIL Open Font License, Version 1.1. A file that embeds this font keeps its own license and also falls under OFL-1.1 for the font it holds: `REUSE.toml` names each of these files.

Full legal text, distributed with this repository and the package: `LICENSES/OFL-1.1.txt` (verbatim copy of the license file of Inter, https://github.com/rsms/inter/blob/master/LICENSE.txt)

SPDX-License-Identifier: OFL-1.1

## Schemas of the tool protocol

The files `test/fixtures/mcp-schema/*/schema.json` are the official JSON schemas of the Model Context Protocol, one per revision the server announces, copied unmodified from https://github.com/modelcontextprotocol/modelcontextprotocol at commit `e1effa02221f6406a7ae04940df16801c9e16351` (`test/fixtures/mcp-schema/SOURCES.tsv` names each file and its digest). Copyright (c) 2024-2025 Model Context Protocol a Series of LF Projects, LLC. That project is moving from the MIT License to Apache-2.0 contribution by contribution and does not say which lines are which, so these files are under both. They serve the tests only: the package does not ship them.

Full legal text, distributed with this repository: `test/fixtures/mcp-schema/LICENSE` (the license file of that repository at the same commit, byte for byte), `LICENSES/MIT.txt` and `LICENSES/Apache-2.0.txt`. That repository ships no NOTICE file at that commit.

SPDX-License-Identifier: Apache-2.0 AND MIT

## Built files

A built file falls under the licenses of everything it holds: its declaration is the union of these licenses.

- `dist/base.mjs`: `Apache-2.0 AND CC-BY-4.0 AND OFL-1.1 AND Unicode-3.0`. It holds the code of the program, the texts and tables of `data/` (kernels, messages, tables, the pages of the guide), the Inter font inside `data/studio.html` and `data/guide.edits`, and the Unicode tables.
- `dist/base-from-1.mjs`: `Apache-2.0 AND CC-BY-4.0 AND Unicode-3.0`. It holds the code of the converter, the twelve kernel files and messages in four languages (`en`, `fr`, `de`, `it`), and the Unicode tables, with no font.
- `data/guide.edits`: `Apache-2.0 AND CC-BY-4.0 AND OFL-1.1`. Its lines before the last three are the pages of the guide (CC-BY-4.0). Its last three lines carry the release assets `assets/guide/pages/start/propose-adoption/proposition.html`, `assets/guide/pages/work/create-a-decision-sheet/render-decision-sheet.mjs` and `assets/guide/pages/work/run-a-work-ledger/prog.mjs` (Apache-2.0, with the font in the first two).
- `docs/mechanisms.html`: `Apache-2.0 AND CC-BY-4.0 AND OFL-1.1`. It holds the code of the portal and the design tokens, the documents and catalogs it lets one read, and the font.
- `docs/simulations.html`: `Apache-2.0`. Its build script writes the whole page, which forwards to the portal.

The two programs state their SPDX license expression, their copyright notices, the files that bring each license, and pointers to the full license texts in `LICENSES/` in their first lines, which `scripts/bundle.mjs` writes. When distributing a standalone program file outside the package or archive, include the corresponding `LICENSES/` texts alongside it.

## Per file

`REUSE.toml`, at the root, applies this rule to every tracked path of the repository in the form of the REUSE specification: a tool reads the license of a file without interpreting this prose. Two kinds of file also state their license in their own first lines, because they travel alone: the two programs under `dist/` and the two texts of the standard under `specs/`. `npm run test:docs` runs `reuse lint`, verifies that each path is covered once, and verifies that the declaration of each built file is the union of the licenses of what it holds. `node scripts/check-legal.mjs` verifies, without any tool to install, that the license texts under `LICENSES/` are the published ones, that the text of the standard and the two suites carry the licenses of this page, and that this page still states the patent limit.

## Contributions

A contribution is licensed by the person who makes it, under the license of the file it changes, and certified by a `Signed-off-by` line under the Developer Certificate of Origin 1.1. A contribution to the standard (`specs/`, `suite/`, `suite-interface/` and the tables they share with `data/`) is licensed under both Apache-2.0 and CC BY 4.0. Nobody is asked for a transfer of copyright. The terms are in [CONTRIBUTING.md](CONTRIBUTING.md#the-terms-of-a-contribution).

## No warranty

These licenses cover the code and the content **without any warranty** and **without liability** on the part of the author, of AI Swiss or of the contributors, to the extent permitted by law. The full clauses are in the legal texts: `LICENSES/Apache-2.0.txt` (sections 7 "Disclaimer of Warranty" and 8 "Limitation of Liability"), `LICENSES/CC-BY-4.0.txt` (section 5), `LICENSES/Unicode-3.0.txt`, and `LICENSES/OFL-1.1.txt` (section "Disclaimer").

These clauses apply as far as the applicable law allows, which is what their own words say ("unless required by applicable law", "to the extent possible"). Where Swiss law applies, liability for unlawful intent or gross negligence cannot be excluded in advance (Code of Obligations, art. 100 para. 1), and the clauses are read within that limit. BASE is given free of charge: it is a tool for people who check what they do with it, and no statement in this repository is advice for a particular situation.

## Name and stewardship

The Apache-2.0 and CC-BY-4.0 licenses do not grant trademark rights (Apache-2.0, section 6; CC BY 4.0, section 2(b)(2)). AI Swiss holds the names "BASE", "BASE 2.0" and "BASE Studio" for this project and its standard, and the logos of BASE and of AI Swiss. Forks are explicitly welcome under these licenses, provided they take another name and do not imply official AI Swiss endorsement. [TRADEMARKS.md](TRADEMARKS.md) says what the names and the words "conformant" and "compatible" may be used for.

## Applicable law

The four license texts name no applicable law and no court, and AI Swiss adds none to them: they are used as published, without a change.

## In case of ambiguity

`REUSE.toml` decides. For a file it would not cover: a file that is executable or intended to be imported by a machine falls under the Apache-2.0 license; a file intended primarily to be read as documentation, specification, method, example, or agent instruction falls under CC-BY-4.0.

Between this page and its French version, the French version governs. Between either page and a legal text under `LICENSES/`, the legal text governs, in the language it is published in.

<!-- REUSE-IgnoreEnd -->
