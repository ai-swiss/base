---
track: reference
audience: "implementers, standard reviewers"
role: guide
next: "specs/format.md, docs/evidence.md"
---
# Conformance Suite Guide

*Version française: [docs/fr/conformite.md](fr/conformite.md)*

The two conformance suites of BASE 2.0 live in `suite/` (the format) and `suite-interface/` (the interface). Both are part of the standard and are published under the Apache License 2.0, so that a program can run and ship them with its own tests.

## Contents of `suite/`

| File | Scope |
| --- | --- |
| `suite/MANIFEST` | SHA-256 integrity manifest and canonical vector counts covering every file of the suite (including uncompressed `vectors.jsonl`). Exact counts for the current issue are recorded in `suite/MANIFEST` and the [Evidence Record](evidence.md). |
| `suite/vectors.jsonl.gz` | Gzip-compressed normative format Stages 1 to 4, the error codes and notices of the register `suite/codes.tsv`, canonical facts, and view page generation vectors (uncompressed via `npm run suite:unpack`). |
| `suite/tools.jsonl` | Tool input type validation (`fits()`) and output cell normalization (`cellForm()`) cases. |
| `suite/nostate.jsonl` | Invalid-state path refusal maps (`noState()`: dot segments, non-UTF-8 paths, duplicate/malformed paths). |
| `suite/notvectors.jsonl` | Malformed negative lines per [format, section 3.10, Conformance](../specs/format.md#310-conformance) (validates strict suite line parsers). |
| `suite/annex-a.abnf`, `suite/casefold.txt`, `suite/ccc.txt`, `suite/chars.txt`, `suite/compose.txt`, `suite/decomp.txt`, `suite/ignorable.txt`, `suite/codes.tsv`, `suite/names.tsv` | Normative ABNF grammar, the Unicode tables of the reader (case folding, character classes, normalisation, default-ignorable code points; their versions in `suite/MANIFEST`), finding code register, and invalid-UTF-8 filename replacement table. |

## Running the conformance suite

```bash
npm run test:conformance
```

This runs `test/run-conformance.mjs`, which:

1. Decompresses `suite/vectors.jsonl.gz` in memory (or reads unpacked `suite/vectors.jsonl` if present) and verifies every file against its exact byte length and SHA-256 entry in `suite/MANIFEST` (failing immediately on any drift or tampering). `suite/MANIFEST` is read strictly: its name line, its file lines, the versions of its tables and its counts; a line of another form fails the run.
2. Reads each line of `suite/vectors.jsonl` first with the strict suite line reader; a line it refuses, or an id given twice, fails the run. Then runs every vector against the deterministic reader (`read()` in `src/core/m/`), asserting byte-identical canonical `facts`. Every page of a page vector is compared with the one page function of the reader, the one that `change` and `check` use.
3. Compares the counts of `suite/MANIFEST` with the counts of the files.
4. Runs every vector in `suite/nostate.jsonl` against `noState()` in `src/core/m/program.mjs`, after checking its form (members `id`, `files`, `other`, `dots`, `path`, lists in code point order).
5. Runs every vector in `suite/tools.jsonl` against `fits()` and `cellForm()` in `src/core/m/tool.mjs`; a vector that gives the whole value of an `Input:` line is first cut by `cutInput()`. A line that has neither the form of a value case (`fits`) nor that of a cell case (`output`) fails the run.
6. Validates every non-UTF-8 entry name replacement case in `suite/names.tsv` against `decodeEntryName()` (`src/core/text.mjs`), and every malformed negative line in `suite/notvectors.jsonl` against the strict suite line parser (duplicate JSON keys, lone UTF-16 surrogates, non-byte-sorted arrays, dot segments), failing if any line is accepted.
7. Compares the counts of the run with the `claim` that `base version` prints for the program built beside it (`dist/base.mjs`), and fails if one differs.

If an external implementation expects an uncompressed `suite/vectors.jsonl` file on disk, run:

```bash
npm run suite:unpack
```

## Running the suite against another reader

`test/run-conformance.mjs` calls the reader of this repository. To run the suite against another reader, do what it does with that reader in its place:

```text
for each line of suite/MANIFEST: the file it names has that size and that SHA-256
for each vector v of vectors.jsonl (one JSON object per line):
    files = v.files, each value decoded from base64
    facts = your reader on (files, v.other, v.dots), written as the facts text of format 3.7 (The facts)
    facts claim: facts == v.facts, byte for byte
    delivery claim: the state line, and for a valid vector the delivered and replaced lines, equal those of v.facts
    if v has pages: your pages of that state have exactly the paths of v.pages, each with its decoded bytes
for each line n of nostate.jsonl: your reader refuses the map (n.files, n.other, n.dots) and names n.path
if your program runs tools: for each line t of tools.jsonl, your fit of t.value is t.fits, or your cell form of t.output is t.result
if your program parses suite lines itself: it refuses every line of notvectors.jsonl
count what passed, and write the claim of format 3.10 (Conformance) with those counts
```

## Contents and execution of `suite-interface/`

`suite/` tests how a reader turns the bytes of a folder into facts; `suite-interface/` tests what the operations of the program answer, write and decline, as [specs/program.md](../specs/program.md) states them.

```bash
node test/run-interface.mjs
```

- **Vectors bound to clauses:** every vector names the clause of the program text it tests, every clause of the interface part is named by a vector, and `suite-interface/MANIFEST` holds the digest and the size of each file of vectors and of each register.
- **A family must catch a defect:** each family of vectors is also played on a copy of the reference program that carries one seeded defect, and the run fails if the vectors that defect should break pass there.
- **The same result through both doors:** the suite can play each vector that has a server counterpart as a call to the MCP server, judged by the same expected result, and can be run against another program; the head of `test/run-interface.mjs` gives the options.

## Declaring conformance

A program that reads BASE folders declares its conformance against a named issue of the standard. This release is the issue `2.0`: the text (section 3 and Annex A of [specs/format.md](../specs/format.md)) and the suite in `suite/`. A published issue never changes: a corrected vector or text comes in a new issue, under a new name (`2.0.1` after `2.0`). The rules are in [format, section 3.10, Conformance](../specs/format.md#310-conformance); in short:

| Claim | What the program writes, for every vector of the issue |
| --- | --- |
| **Delivery** | the same `state` line, stage included, and for a valid vector the same `delivered` and `replaced` lines. For a harness, a server or an assistant that needs to know whether a folder may be used and which rules go with which way of working. |
| **Facts** | the same bytes as the vector's `facts`. Facts conformance includes delivery conformance. For anything whose output is compared or signed: differences between two states, pins, records, a pipeline. |
| **Pages** | the exact paths and bytes of `pages` on every page vector. Made beside one of the two classes, never alone. |

A claim is one sentence that names the class, the issue, where the program takes its states from (memory, a git revision, a disk), the counts it passed, and the version of Unicode by which it reads (that of the tables of the suite, which every facts text names; `base version` prints under `unicode` the version of its runtime, which may be later), in the form `"Reads BASE 2.0: facts conformance with pages, edition 2.0, from a git revision and from memory, <v> of <v> vectors, <p> of <p> page vectors, <m> of <m> maps that are no state refused, <s> of <s> size vectors done, Unicode through 17.0.0, texts up to <n> bytes."` A program that reads a disk whose file system folds case or normalizes names adds `"from a disk that changes names"`. `"Compatible with BASE"`, `"supports BASE 2.0"` or `"conformant"` without the class and the issue are not claims, and a program claims only an issue whose vectors it ran in full. In these sentences, `issue` names an edition of the standard, not a ticket in the project's tracker. A size vector is a vector of `suite/vectors.jsonl` whose id starts with `s10:size-` or `s11:size-` ([format, section 3.2, F6](../specs/format.md#32-stages-units-and-the-reach-of-a-fault)); `<s>` is their count in that file.

The quoted sentence above is the normative conformance declaration written in a reader's documentation ([format, section 3.10, Conformance](../specs/format.md#310-conformance)). The reference program also prints a condensed `claim:` summary line in `base version` (including the `tools.jsonl` count):

```text
claim: Reads BASE 2.0: facts conformance with pages, edition 2.0-draft.1, from memory, 15047 of 15047 vectors, 2717 of 2717 page vectors, 100 of 100 maps that are no state refused, 28 of 28 size vectors done, 111 of 111 cases of a tool, Unicode through 17.0.0, texts up to 536,870,888 bytes.
```

The reference program reads a git revision through the same reader, and its claim names memory only: the suite runs from memory, and reading a revision is tested on a few states compared with the disk. The conformance suite (`npm run test:conformance`) and the format differential pass on macOS, Linux and Windows. On each platform that `data/platforms.tsv` marks as measured, a clean install of the packed archive also gives the witnesses that the [quickstart](quickstart.md) prints; what is not measured on a platform is said in the same file and in [Limits](limits.md).

**When a vector and the text disagree.** The text governs. If the clause that a vector names decides the state otherwise, the vector is a defect: a program may depart from it, naming the vector and the clause beside its claim, and the next issue corrects the vector. If the clause does not decide, the vector stands for every claim against the issue, and the next issue writes the sentence. Either way, report the defect in the project's issue tracker.

## Who may claim conformance

A claim of conformance is a statement of fact that anyone can replay, and whoever writes it answers for it.

- **Only a full, unchanged run counts.** A program may be called conformant to BASE 2.0 only if it passes every vector that its claim covers in the suites that AI Swiss published for the edition it names. The suite of an edition is the set of files whose sizes and digests its `MANIFEST` lists: a run on a file that differs from them, or on a part of the vectors, supports no claim.
- **The claim is the sentence of the standard.** It names the class, the edition, where the program takes its states from and the counts it passed ([format, section 3.10, Conformance](../specs/format.md#310-conformance)). "Conformant" without the class and the edition, "compatible with BASE" and "supports BASE 2.0" are not claims of conformance.
- **Nobody certifies.** AI Swiss certifies no program and keeps no register of claims. "Certified", "official" and "approved by AI Swiss" are not available to anyone ([TRADEMARKS.md](../TRADEMARKS.md)). A claim that someone contests is discussed in the project's issue tracker, with the vector and the output; AI Swiss may say publicly that a claim is unverified or false.
- **One program passes today.** The reference program of this repository, which AI Swiss publishes, passes the suites of this edition; its claim is the line `claim:` that `base version` prints. No program written independently has passed the two suites in full. The readers written blind that the vectors record read the format only, and were written by language models from the editor's own text ([format, section 3.10, What conformance does not show](../specs/format.md#310-conformance)). The text form is not required of a second program; a program that prints one uses the fixed English words.
- **You may run, embed and ship the suites.** They are under the Apache License 2.0 ([LICENSING.md](../LICENSING.md#the-standard)). A changed suite is not the suite of an edition and is not presented as one.
- **Only AI Swiss publishes an edition.** The text of the standard is under CC BY 4.0: you may copy, translate and adapt it. A changed text is not an edition of BASE, takes another name, and supports no claim of conformance to BASE 2.0 ([GOVERNANCE.md](../GOVERNANCE.md#the-standard-and-its-editor)).

## Admitting a new vector

A new conformance vector is admitted only when:

1. It cites the exact normative clause in [specs/format.md](../specs/format.md) or [specs/program.md](../specs/program.md) that decides its state.
2. It passes deterministically with zero dependence on wall-clock time (dates passed explicitly via `on`), locale, or filesystem ordering.
3. `suite/MANIFEST` is updated and `npm run check:all` exits `0`.

Each vector also records which readers written independently from the text alone produced its expected output at their first run: the member `blind` for the facts, `blind_delivery` for the delivery, and `pages_blind` for the pages of a page vector. A vector whose list is empty is provisional for that output: it binds a claim like any other, and it is the first thing a new independent implementation checks (see the [Evidence Record](evidence.md) for the exact counts of this issue).

## When the bytes of a page change

The pages of the page vectors are written again from the repository, never by hand:

```bash
node scripts/suite/generate.mjs        # writes suite/ again, the pages included, and suite/MANIFEST
node scripts/extract-data.mjs          # copies suite/MANIFEST to data/MANIFEST
npm run build
npm run check:all
```

The script refuses, and writes nothing, when the two generators differ on a vector, when a vector's facts are not the facts that `read()` gives, or when it would add or remove a page. It changes only the `pages` of a vector whose pages differ, and it empties that vector's `pages_blind`, since no independent generator wrote the new bytes: the vector becomes provisional for its pages ([format, section 3.10, Conformance](../specs/format.md#310-conformance)). Every other byte of `vectors.jsonl` is kept.

The repository holds no independent generator of its own, so the script can only remove names from `pages_blind`, and no check can tell whether a name added by hand is earned. The prose of [format, section 3.9, Views](../specs/format.md#39-views) is held to the bytes by the vectors: a change to that prose needs a reading against the page vectors, since `check:all` does not read prose.
