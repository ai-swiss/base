# The oracle

`test/oracle/cp5/` is the reader of BASE 2.0 as the CP6 suite was written against it, and the facts that suite
expects, kept as data. A converted state is judged against it: the clause `conservation` of the conformance runner and
the suite generator read a state with it and compare. It is read only. No byte of it changes while it stands, and
`test/cases/format-oracle.mjs` fails when one does.

## What it holds

| File | Taken from | Bytes |
|---|---|---|
| `m.mjs` | `src/core/m.mjs` | the same |
| `data.mjs` | `src/core/data.mjs` | the same but one line (below) |
| `hash.mjs`, `order.mjs`, `text.mjs` | `src/core/` | the same |
| `data/chars-16.0.0.txt`, `data/casefold-16.0.0.txt` | `data/` | the same, under the same names |
| `vectors.jsonl.gz`, `codes.tsv` | `suite/` | the same |
| `SHA256SUMS` | written here | the SHA-256 of every other file of `cp5/` |

`m.mjs` imports exactly the four modules beside it, and reads two data files, the Unicode tables. `codes.tsv` names
the finding codes that the facts of `vectors.jsonl.gz` carry.

The files were copied at the commit `16ce0870` (step 2 of the migration: the two specification files renamed, so the
first line of `m.mjs` names `specs/format.md`).

## The one line that differs

`data.mjs`, line 40, the folder that `devDataDir` resolves:

```text
src/core/data.mjs:40          return resolve(here, '..', '..', 'data');
test/oracle/cp5/data.mjs:40   return resolve(here, 'data');
```

From `src/core/` the data files are two folders up; from `test/oracle/cp5/` they are in `data/` beside the module, so
the oracle reads its own copy of the tables and not the tables of the program, which the migration renames.

## The one known difference from CP5

The reader of the checkpoint CP5 (commit `3a3af7b9`) and the oracle differ by one fix: the byte order fix of lot B2
(CP6a, finding F147). CP5 found the files of a part by a binary search that compared paths with `<`, the order of
UTF-16 code units, on a list sorted by UTF-8 bytes. The two orders differ for the characters from U+E000 to U+FFFF
beside supplementary characters, so a part named with such a character, beside paths that begin with a supplementary
character, got the digest of an empty list. The oracle searches with the order of the bytes.

Its cases, played by `test/cases/format-oracle.mjs` (last field of the `part` line, the digest of the part):

| Folder | Part | CP5 `3a3af7b9` | The oracle |
|---|---|---|---|
| `AGENTS.md`, `Ａ/AGENTS.md`, `Ａ/x.md`, `😀.md`, `😀2.md`, `😀3.md` | `Ａ` | `sha256:e3b0c442…b855` (empty list) | `sha256:0cfc8648…a713` |
| `AGENTS.md` mounting `～` and `𠀀`, `𠀀/AGENTS.md`, `～/AGENTS.md` | `𠀀` | `sha256:e3b0c442…b855` (empty list) | `sha256:040557f6…128a` |

The difference stays in the `part` lines: of the 300 seeded folders of `test/cases/format-byte-order.mjs`, the reader of
`3a3af7b9` and the oracle give other facts for 97, and in each of them only `part` lines differ. No vector of the suite
meets the case: on all 13,250 vectors the two give the same facts. Both counts were played once, when the oracle was
taken. The other changes to these five files since CP5 change no fact: the
Unicode tables are read on first use instead of at load, and `data.mjs` sorts its own lists by bytes and refuses a
path written twice in `guide.change`, which the reader does not read.

## How it is checked

`test/cases/format-oracle.mjs`:

1. Every file of `cp5/` has the digest of its line in `SHA256SUMS`, no file is missing or added, and `SHA256SUMS` has
   the digest the test holds. A changed byte fails with the file named.
2. The same check fails on a copy of the oracle with one byte changed, on a copy with its list rewritten to match, and
   on a copy with a file added.
3. The oracle runs: each of the 13,250 vectors of `cp5/vectors.jsonl.gz`, read by `cp5/m.mjs`, gives the facts that
   the vector expects, and each page vector its pages. The CP6 reader `src/core/m.mjs` it was copied from left `src/`
   at the swap; nothing of `src/` imports the oracle.
4. The known difference above: the oracle gives the digests of the fix.

By hand, from `test/oracle/cp5/`: `shasum -a 256 -c SHA256SUMS`.

## How to use it

Import `cp5/m.mjs` by a computed URL, as `test/cases/format-oracle.mjs` does:

```js
const oracle = await import(pathToFileURL(join(REPO_ROOT, 'test', 'oracle', 'cp5', 'm.mjs')).href);
```

The type checker follows a literal import into the file it names, even a file that `tsconfig.json` leaves out, and the
frozen files cannot be edited to pass it. A module that imports the oracle lives under `test/`: rule L11 of
`.dependency-cruiser.cjs` refuses an import of `test/` from anywhere else.

## Left out of the rules

`test/oracle/` is left out of every rule of `scripts/check-rules.mjs` (the list `LEFT_OUT`), and of `tsconfig.json`,
`knip.json`, `.jscpd.json` and `.dependency-cruiser.cjs`. The licence check still reads it: `REUSE.toml` gives the
Unicode tables their Unicode licence and the vectors and codes the licence of the suite.

## How long it stays

Until the last regeneration of the suite (steps 8 and 9 of the migration). Then it moves to the archive.

`test/oracle/cp6/` holds the four kernels of CP6 (`kernel.none.en.md`, `kernel.pages-3.en.md`, `kernel.loop.en.md`,
`kernel.server.en.md`), read only. The kernels of 2.0 are ported from `none` and `pages-3` (MIGRATION A.10), and
`test/kernel-port.mjs` applies the eleven rows of the port to them, pinned by their digests, and compares the bytes
with `data/kernel.en.md` and `data/kernel.pages.en.md`.
