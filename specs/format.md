<!--
SPDX-FileCopyrightText: 2026 Charles-Edouard Bardyn and contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# The BASE format

Edition `2.0`, status `draft`. This text is ring 1 of BASE: the format. It says how the bytes of a folder become facts, and nothing else. It stands alone: it uses no other document and no script. The interface, ring 2, which says what the standard operations answer, is Part 1 of `specs/program.md`; the reference program, ring 3, is Part 2 of that file. An explanation of the format for a person, with worked folders, is `docs/format-guide.md`; it is no part of the standard and no sentence here depends on it.

The standard has two normative parts: this text, with Annex A, and the suite of 3.10 (states with their expected facts, and the data files). **The text governs.** A vector is in the suite because a clause of the text decides it, and it names that clause. Where a reader that follows the text writes other facts than a vector, the procedure of 3.10 ("Text against vectors") gives the answer.

## Conventions

**Statements are requirements.** The text says what is, in the indicative. A sentence that says what a state holds, what a reader writes or what a finding is states a requirement on a conforming reader, with the force that BCP 14 (RFC 2119 and RFC 8174) gives to MUST; a sentence that says what a reader "may" do states a permission (MAY). What is not so is an error with its code, or a defect of the reader. The capitalised key words of BCP 14 are not used, and a reader of the text applies this mapping in their place.

**Every term once.** Every term the format uses is defined in this text, at its first use, in bold. A term that the text does not define has its plain English meaning and decides nothing.

**One place per rule.** A rule is written in the clause it belongs to and nowhere else. Where another place needs it, it names the clause; where a table gathers rules for the eye, the text says there that the table is an index. If an index and its clause ever differ, the clause is the rule and the index is the defect.

**Clauses.** A **clause** is a subsection of section 3 with a number (`3.4`), or a paragraph or list item of it that opens with words in bold. It is named by its number and those words: `3.4 Field lines`, `3.2 Containment`. A vector of the suite names the clause that decides it (3.10).

**The ring rule.** Ring 1 holds exactly what changes a byte of M(S), or of a data file that M reads, and the function `page` of 3.9 with its data file `page-text.tsv`. What an operation prints, refuses or writes is ring 2 or ring 3 and stands in `specs/program.md`; no sentence of this text depends on it. Each clause of ring 1 is named by at least one vector of `suite/`, and a release test fails on a clause that none names.

**Editions and registers.** The edition is named in the first line of this file, in the `MANIFEST` of the suite and in its deposit, and in no file name. An edition never changes after its deposit: a correction is a new edition. Nothing of `suite/` changes within an edition: codes, reserved words, the page text, the view mark. Every register of the suite (the codes, the reserved words, the harness keys, the refused names) is a data file with the columns `since` and `withdrawn-in`: no number and no word is reused, and a withdrawal is announced one minor edition and twelve months ahead. A reader of edition 2.(n+1) writes, for every state that is valid under 2.n, the same facts for the relations of 2.n; a change that breaks this is a new major version of the format.

**Normative references.** The Unicode Standard, through the tables of the suite (3.3), which name their version, and Unicode Standard Annex 15 for the definitions of the normalisation forms, which the suite's tables carry; UTF-8 (RFC 3629); JSON (RFC 8259) for the facts and the vectors; SHA-256 (FIPS 180-4); ABNF (RFC 5234, with the case-sensitive strings of RFC 7405) for Annex A; base64 (RFC 4648, section 4) for the vectors; BCP 14 for the mapping above; CommonMark 0.31.2 and YAML 1.2.2 only as the languages of which the constructs of 3.4 are stated to be restrictions. A reader takes no character property, no normalisation and no case folding from its runtime. Nothing else is needed to write a reader.

---

## 3. The format

The format is section 3 and Annex A. Annex B is experimental and Annex C is informative.

### 3.1 State, and bytes to lines

**State.** A **state** is (F, X, D). A **path** is one or more **segments** joined by `/`; a segment is a name: one or more characters other than `/`, each a **Unicode scalar value** (any code point except the surrogates, U+D800 to U+DFFF). U+0000 is no exception: no disk stores it in a name, a map from memory can hold it, and it is then a control character in a name (E103, "Names" below). A **dot name** is a segment that starts with `.`. A **dot entry** is a path whose last segment is a dot name and none of whose earlier segments is: the first dot name met on the way down.

- **F** maps each path that holds no dot name to the bytes of a regular file, or to the mark *unread* for an entry that could not be read or listed (3.2, What is left of an out unit in the facts); such an entry is a file of F for every test of names, and its bytes are tested by nothing.
- **X** is the set of paths that hold no dot name and are entries that are neither regular files nor folders: symbolic links and special files. Which of the two an entry is, does not belong to the state: no fact depends on it.
- **D** is the set of dot entries: of a regular file, a folder or any other entry, alike. What lies below a dot entry is not part of the state.

<!-- example: 3.1 State -->
*Example:* the vector `s9:bd-map-only-dots` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- facts: the finding, out, gap and state lines
["finding","E232","AGENTS.md",""]
["state","none","E232"]
```
<!-- end of the example -->

A **folder** exists if a path of F or X lies in it; an empty folder does not exist.

**Maps that are no state.** A program can hand over, from memory or as a line of a file, three collections of paths that are no state. The function M of 3.7 is defined on states and on nothing else: a reader that is handed such a map writes no facts and names one path. There are exactly five cases, and this table is the whole list.

| Case | The map is no state when | The path named | Examples |
|---|---|---|---|
| 1 | a path of F, of X or of D has an empty segment | that path, as given | the empty path, `/`, `/a`, `a/`, `a//b` |
| 2 | a path given as a member of D holds no dot name | that path | `a` handed over as a dot entry |
| 3 | a path is in F and in X | that path | `a` as a file and as a link |
| 4 | **a path is a file or a folder, never both**: a path of F or of X is also a folder of another path of F or of X | that path, the folder | `a` beside `a/b` |
| 5 | a string given as a path of F, of X or of D holds a code point that is no Unicode scalar value: a surrogate that stands alone, which a string of some runtimes can hold | that string, as given | `a`, U+D800, `b.txt` |

Case 5 is tested first, on the strings as given: such a string is no path, it has no UTF-8 bytes, and the order of the other cases cannot be asked of it; the string named is the first in the order of code points. Then cases 1 and 2 are tested on the paths as given; then the dot step of "Taking a state" below is made; cases 3 and 4 are tested on what remains in F and X. The first case, in this order, that some path meets is the one reported, and for cases 1 to 4 the path named is the first of the paths that meet it, in byte order of their UTF-8 bytes. In a runtime whose strings are made of 16-bit units, two surrogates that form a pair are one scalar value and not case 5; in a runtime whose strings hold scalar values only, case 5 cannot arise. Everything else is a state, and four things are said here so that nobody looks for a sixth case: the map with no path at all is a state (a root with no face, E232, so the state `none`); a path whose segments are `.` or `..` has a dot name and goes to D by the dot step; D is not used in cases 3 and 4, so a dot entry below a file (`a` in F, `a/.x` in D) is a state; and no size is refused (F6 of 3.2). No disk and no well-formed tree of a store can hold a map of the five cases; only a program can build one. The suite holds maps of every case in `nostate.jsonl` (3.10), so that the refusal can be tested.

**Taking a state.** A state is taken from a source by these rules, and a product says which source it reads (3.10):

- Every entry is taken by its name as stored, byte for byte, read as UTF-8. A name that is not valid UTF-8 is taken with each maximal run of invalid bytes replaced by one U+FFFD; U+FFFD in a name is an error (E103), so such a name never passes. A **maximal run of invalid bytes** is the longest sequence of consecutive bytes none of which belongs to a well-formed UTF-8 sequence of RFC 3629: a sequence cut short and a bad byte directly after it are one run and give one U+FFFD. The data file `names.tsv` of the suite gives names as bytes and as taken.
- If two entries of one folder have the same name after that replacement, the state holds one entry of that name: the one whose stored bytes come first in byte order. The other is dropped, and if it is a folder, everything below it is dropped with it; the name is E103 in any case.
- Links are not followed. An entry whose name is a dot name becomes a member of D, whatever it is, and nothing below it is taken; a loader need not descend into it. A folder that holds only dot entries does not exist; its dot entries are in D.
- An entry that is neither a regular file nor a folder is a member of X: a symbolic link, a device, a socket, and in a git revision an entry of a submodule (mode 160000). A hard link is a regular file: two names of one file are two files with the same bytes. In a git revision every entry whose mode starts with `100` is a regular file (100644, 100755, and the 100664 of old trees), whatever follows the `100`; an entry of mode `40000` is a folder; an entry of every other mode is a member of X. The executable bit and every other attribute are not part of a state.
- The root is the folder as given. If it is reached through a link, the link is followed, for the root alone; the root's own name is not read, so it may be a dot name. If what is given does not exist or is no folder, no state is taken.
- An entry that cannot be read, or a folder that cannot be listed, after a bounded retry for a sharing violation, is taken as an entry of the state that is out by E116, with the reason the system gave (3.2, What is left of an out unit in the facts); a folder that cannot be listed is taken with nothing below it. The loader goes on with the other entries. A dot entry is never opened, so one that cannot be read or listed raises nothing: it is a member of D like any other.
- **The dot step.** A path handed over in memory, in any of the three collections, with a segment that is a dot name is taken as a disk entry would be: its shortest prefix that ends in a dot name becomes a member of D, and nothing else of it is taken.
- **A git revision** is anything that git resolves to one tree: a commit, a tag of one, or a tree, however it is named; a tree named by a path inside a commit (`HEAD:shared/safety`) is one, and the state is then that folder read as a root. The state is that tree; nothing else of a commit belongs to it. A tree that is not well formed (two entries with the same bytes as name, a name that is empty or holds `/`) is no source: no state is taken, and the loader says which tree. An object that the store does not hold (a blob or a tree of a partial clone) is an entry that cannot be read, out by E116 ("Taking a state", above); whether a product fetches it first is its own affair.
- A loader reads a disk once and does not check that the folder stood still. If the folder changes while it is read, what was taken may be a map that the disk never held as a whole; it is a state or it is one of the cases above, like any other map. A product that needs a state that existed reads a revision.
- **A store of states** (a git revision, read from its tree objects) and **memory** (a state built by a program, such as a vector of 3.10) hold every state.
- **A folder on a disk** holds only the states its file system can hold. Where the file system folds case or normalises names, two names equal after folding are one file and a name not in form C may be handed over changed, so a reader of such a disk cannot see E104 and may not see E102. A file system may also refuse a name outright, so that it is never stored: a name that is not UTF-8, a name with an unassigned character; a reader of such a disk cannot see E103 for those causes. On what the disk does hold, its facts are those of M. No fact says what the source was: the facts are a function of the state alone, and a product that reads such a disk says so in its claim (3.10).

<!-- example: 3.1 Taking a state -->
*Example:* the vector `b6:g32` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.

## Ways of working

### k
Use when: (followed only) x
Names: n

t
-- facts: the finding, out, gap and state lines
["finding","N405","k",""]
["state","valid"]
```
<!-- end of the example -->

**Outside the format.** Everything at or below a dot entry is outside the format: it has no fact, it does not exist for any test of this section (a link, a `Script:` line, a code span and an item's address never meet it), and it is in no digest. One exception: a dot entry inside a package (3.5) is an error (E325, raised once per dot entry, at its path), because a harness may load it and the pin would not cover it. A dot entry is inside a package if its path is at or below the package's folder, at any depth. **Files the system writes by itself.** An operating system writes some files in a folder a person opens, with no act of that person: the entries whose name is `.DS_Store`, `Thumbs.db` or `desktop.ini`, character for character, or starts with `._`. Such an entry is outside the format too, wherever it stands, whether its name is a dot name or not: a regular file of F with one of these names is taken out at stage 0, before any test, and is in no fact and no digest. Inside a package it raises notice N423 at its path in place of E325, so the package stays in service and its pin holds. The list is closed: another name, `thumbs.db` included, is read as any entry is. **Two consequences, both meant.** On a disk, a `.git` entry inside a mounted package is E325: a package is a set of bytes under a pin, and a reader cannot tell a harmless dot file from one a harness loads; the repair is to delete the entry, or to read the git revision, which does not hold what git ignores. And a package cannot be a git submodule: on a disk the submodule's `.git` entry is E325, and in a revision the submodule is one entry of mode 160000, a member of X (E101), whose files the revision does not hold. A package is vendored as plain files. Stage 0, below, says which entries the `Ignore:` lines of the root take out of the state. Nothing that it leaves is exempt from anything, with one exception that 3.6 states: a view is in no digest of a part.

<!-- example: 3.1 Outside the format -->
*Example:* the vector `d:package-system-file-apple-double` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (24 lines, in the suite)
-- kitchen/AGENTS.md (15 lines, in the suite)
-- prices.md (16 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- reception/desk/AGENTS.md (10 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","N423","kitchen/._AGENTS.md",""]
["state","valid"]
```
<!-- end of the example -->

**Stage 0: what is ignored.** M works on a state in five stages, numbered 0 to 4 (3.2). Stage 0 comes before every test. It reads the face of the root for `Ignore:` lines and takes the entries they name out of F and X. It raises no finding, and it is a step of M and not of a loader, so a disk, a git revision and a vector give the same facts. Four definitions, then the rule.

- **A face read at stage 0.** Let `q/AGENTS.md` be a path of F (`AGENTS.md` itself for the root). If its bytes are not valid UTF-8, it gives nothing. Otherwise its text is cut into lines (Lines, below) and steps 1 to 4 of the procedure "A face" (3.4) are made on it exactly as they are written there, with the tokens of its place: those of the head of the root's face for `AGENTS.md`, those of the head of any other face for every other path. The findings of those steps are not kept. If the reading stops at E230, the file gives nothing. Otherwise it gives its field block, and the face is **declared at stage 0** if step 4 calls it declared (3.4, a face, step 4): the block holds a `BASE:` line whose value passed. A text that stage 1 refuses for another cause (E109, E111) is read all the same, so that stage 0 has one answer for every state. A face that is out for another cause still declares its folder. This is the word "declared" of that step and not the question "declared at its root" of 3.4, which asks more.
- **The patterns** are the values of the `Ignore:` lines of the field block that the root's face gives, taken where the value passes the grammar of `Ignore:` (3.4, The grammar of each value). A line whose value is refused there gives no pattern; it is E222 in stage 2. That grammar refuses the two values that would match the path `AGENTS.md`, so no pattern matches it and the face that holds the lines is never ignored. If F has no path `AGENTS.md`, or that file gives nothing, there is no pattern.
- **The tested path** of a path p of F or of X. If there is a folder d, other than the root, such that p lies below d (d followed by `/` starts p) and `d/AGENTS.md` is declared at stage 0, the tested path of p is the shortest such d: p cut at, and including, the outermost declared folder. Otherwise it is p itself.
- **Matching.** A pattern with no `/` is a name: it matches a path one of whose segments is that name. A pattern `/q` is a path from the root: it matches the path q and every path that starts with q and a `/`. The comparison is character for character (F4): nothing is folded, normalised or expanded, and `*` and `?` are characters like any other, so a pattern is no glob.

<!-- example: 3.1 Stage 0: what is ignored -->
*Example:* the vector `rc1:ignore-33-root-without-base-runs-stage0` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
Ignore: drop
-- drop/x.md
# Dropped even when E232
-- facts: the finding, out, gap and state lines
["finding","E232","AGENTS.md",""]
["state","none","E232"]
```
<!-- end of the example -->

**F' and X'.** F' is F without the paths whose tested path a pattern matches, and X' is X without those of X. D is not changed: a dot entry has no fact, and the one test that reads D (E325) asks for a package, which is a part of F'. **Stages 1 to 4 read F' and X' and nothing else**: wherever this section, in a test or in a fact, says F, X, the state, a file or a folder, or says that something exists, it means those of F' and X'. So the sentence before this clause stands as it is written: stage 0 defines F', and nothing of F' is exempt from anything, but for the one exception that sentence names.

<!-- example: 3.1 F' and X' -->
*Example:* the vector `rc1:ignore-34-dot-entry-untouched-in-pkg` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
Ignore: other
Mounts: pkg sha256:2fe8afaffe661fa3356a7e54d4191030eea2920f4a5890fdabe60b876055a74d
-- pkg/AGENTS.md
# Pkg
BASE: 2.0.
-- pkg/sub/notes.md
# Notes

Kept inside package.
-- facts: the finding, out, gap and state lines
["finding","E325","pkg/.git",""]
["gap","pkg",1,"E325","pkg/.git","withheld"]
["out","package","pkg","E325","pkg/.git"]
["state","partial",1,1]
```
<!-- end of the example -->

**Four consequences, all meant.** (1) *What is ignored is gone whole.* `Ignore: node_modules` removes every path with a segment `node_modules`. A declared folder `node_modules/pkg` is the tested path of everything in it, and that path holds the segment, so its face and its files go together: nothing inside raises a finding of any stage, there is no E322 for a package that nobody mounts and no E325 for a dot entry in it. (2) *A pattern never cuts into a declared folder.* Where d is a declared folder and no folder above d other than the root is declared, every path below d has the one tested path d, so d stays whole or goes whole, with every declared folder inside it. The root's `Ignore: dist` leaves `k/dist/app.js` in F' when `k/AGENTS.md` is declared, and the digest of the part `k`, which a `Mounts:` line pins (E321), is the digest of the same files in every state that holds the package and in the package read alone. A pattern that names the folder itself or a folder above it (`Ignore: k`, `Ignore: /k`) removes it whole, and a `Mounts:` line that names it then names nothing (E320). (3) *A loader may skip.* A loader that descends from the root may leave unread a folder whose own path a pattern matches, when no folder above it other than the root is declared at stage 0: every path at or below such a folder is removed, whatever the folder holds. The facts of the state without those entries are the facts of the state with them, so the loader need not open them, and an entry there that cannot be read stops nothing, as with a dot entry. (4) *`Ignore:` is hygiene and no secrecy.* An ignored file is still on the disk and in the revision, and every program and every model that is given the folder can read it. What is confidential is kept in another folder, with access of its own.

**Entries that are no regular files.** Each member of X is an error (E101, at its path). A symbolic link whose own name is a dot name is no member of X (it is in D, by "Taking a state"). Each puts its entry out (3.2).

<!-- example: 3.1 Entries that are no regular files -->
*Example:* the vector `b9m:04` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- facts: the finding, out, gap and state lines
["finding","E232","AGENTS.md",""]
["state","none","E232"]
```
<!-- end of the example -->

**Names.** Each segment of a path is in Unicode normalisation form C (E102). It holds no invisible character (class I of 3.3) and no reserved code point that `ignorable.txt` lists as default-ignorable, no U+FFFD, no backslash, no number sign `#` and no colon; it does not end in a full stop or a space; and it is no device name that `suite/names-refused.tsv` lists, compared after the fold of 3.3 with any extension removed (E103). These tests hold on every platform, whatever the file system of the source can store. The number sign is refused because it cuts a reference and an address in two: no reference could name such a path, and an address that held it could not be read. A character that the reader's table does not hold (class U of 3.3) in a name is E115. The place of E102, E103, E105, E106 and E115 is the path up to and including the segment that fails, so a bad folder name is reported once, at the folder, however many files lie in it. The joiners that 3.1 allows in text are not allowed in a name: a name is compared byte for byte by file systems, by git and by every reference, and a character nobody sees in a listing has no place in it. Two or more names in one folder that are equal after the fold of 3.3 are an error (E104), raised once for the group, at the path of the name that is smallest in byte order; every name of the group is out (3.2). A name that is close to a **reserved name** and is not it is an error (E105). The reserved names are `AGENTS.md`, `SKILL.md`, `examples.md` and `INDEX.md`. The rule: the name is none of them; and either its key ends in `md` and its **stem** is `agent`, `skill`, `example` or `index`, where the stem is the key with that final `md` removed and then one final `s` removed, if there is one; or it is a short form of a reserved name listed in `suite/names-refused.tsv`. `agents.md`, `AGENT.md`, `Skills.md`, `example.md`, `Agents-MD` and `skill_md` are refused by this; `agenda.md`, `skillset.md` and folders named `skills` or `index` are not. A name whose fold ends in `.md` and that does not end in `.md` is an error (E106). A name can raise both: `AGENTS.MD` is E105 and E106, since it is two mistakes with two repairs. These checks run on every path of F and of X, and on every folder name on those paths. A folder whose name is exactly a reserved name raises nothing for that. The "names in one folder" of E104 are the names of the files, of the members of X and of the folders in it, together, a folder known only through a member of X included; dot entries are no names of the state. The tests of a name (E102 to E106, E115) are independent of the tests of a file's bytes, and each puts its entry out (3.2, Units).

<!-- example: 3.1 Names -->
*Example:* the vector `s8:fold-folders-through-other` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- facts: the finding, out, gap and state lines
["finding","E101","A/c",""]
["finding","E101","a/b",""]
["finding","E104","A",""]
["out","entry","A","E104","A"]
["out","entry","A/c","E101","A/c"]
["out","entry","a","E104","A"]
["out","entry","a/b","E101","a/b"]
["state","partial",3,0]
```
<!-- end of the example -->

**A conflicted copy** (N420). A copy that a synchronising service made beside a file it could not merge carries a conflict suffix at the end of the stem of its name. A program may hold its own list of such suffixes; a file whose name, once a suffix of that list is removed from the end of its stem, is a reserved name raises N420 at its path, with the reserved name as argument. N420 is a notice: the file keeps the class its own name gives. The list is no part of the format, since the names that services write change faster than an edition: the suite holds none and no vector with N420, a reader with no list raises none, and the facts of two programs differ on such a name by the N420 line alone.

**Classes of files.** Every file of F has one **class**, written on its `file` line, and the class follows from the name and the first bytes alone, never from where the file stands. A file named `AGENTS.md` is a **face** (`face`), one named `SKILL.md` a **skill file** (`skill`), one named `examples.md` an **examples file** (`examples`), whatever its first bytes. Any other `.md` file whose bytes start with the 15 bytes `<!-- BASE view ` is a **view** (`view`, 3.9); its content is not parsed. Every other file is `information`; a file whose name does not end in `.md` is digested and never parsed. So a `SKILL.md` at the root has the class `skill` and is refused for its place (E263), and no instruction file hides behind the mark of a view.

<!-- example: 3.1 Classes of files -->
*Example:* the vector `b7h:O-view:8` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
<!-- BASE view
-- facts: the finding, out, gap and state lines
["finding","E202","AGENTS.md:1",""]
["finding","E230","AGENTS.md","1"]
["gap",".",1,"E202","AGENTS.md:1","shown"]
["gap",".",1,"E230","AGENTS.md","shown"]
["out","file","AGENTS.md","E202","AGENTS.md:1"]
["out","file","AGENTS.md","E230","AGENTS.md"]
["state","partial",2,1]
```
<!-- end of the example -->

**Folders.** The **root** is the folder of the state itself; its path is empty and its address is `.`. A **part** is a folder that holds a face, out or not (3.2); the root is a part when it holds one. A **skill folder** is a folder that holds a skill file and is not a part. A **plain folder** is any other folder. An **instruction file** is a face or a skill file: the two kinds of file whose computed lines a model is given as instruction. The things a part holds (**rules**, **ways of working**, **tools**) and the things an information file holds (**passages**, **tables**, **records**) are defined in 3.4 by the procedure that reads them, and their addresses in 3.5. Place decides kind, with no exception: the kind of a thing (3.7) follows from the class of its file and from the heading it stands under, and no line written in the thing changes it. So everything an information file holds is information: a `Table:` line makes a passage a table and a `Record:` line makes it a record, and each is a property of an `information` object that its field line carries; and the mark of a way of working (3.6) says that it is no task and leaves it a way of working.

**Text.** The bytes of a `.md` file that is not a view are UTF-8 with no error (E107). A file that raises E107 has no text: no other test of any stage is made on its bytes, so E107 is their only finding, and the file still has the findings of its name. A byte order mark at offset 0 of a `.md` file of any class is skipped: it is no character of the text, it raises nothing, and it stays in the digested bytes. The text is in normalisation form C (E109). It holds no **refused character** (E111): a character of category Cc other than line feed, carriage return and tab; a character of category Cf, Zl or Zp; a reserved code point that `ignorable.txt` lists as default-ignorable. This includes the zero-width space, the soft hyphen, the controls that change the direction of text and the tag characters U+E0000 to U+E007F, each of which can hide text from a person that a model still reads. One exception, for writing in scripts and with emoji that need it: U+200C (zero width non-joiner) and U+200D (zero width joiner) are not refused where the character directly before and the character directly after both exist, both are U+0080 or above, and neither is itself of category Cc, Cf, Zl or Zp or of class U. So a family emoji and a Persian word are text; a joiner beside an ASCII letter, at the start or end of a line or of the file, or beside another joiner is refused. A character of class U (3.3) is E115 where a text binds or names. Where each of E109, E111 and E115 is raised, and what it puts out, is 3.2 (The unit of a code, by place); each is raised once per unit it puts out, at the first such character. Its place is the path, `:`, and the line of that character; the argument of E111, E115 and N409 is `U+` and the code point in at least four upper-case hexadecimal digits. The line is counted by the line endings before the character. The form C test is made on each maximal run of the text that holds no character of class U. Nothing is normalised silently. A file that is not `.md` is not text: none of this is checked on it, and it has no lines.

<!-- example: 3.1 Text -->
*Example:* the vector `b9b:069-15-E111-with-four-digits` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# R
BASE: 2.0.
-- n.md
a​b
-- facts: the finding, out, gap and state lines
["finding","N409","n.md:1","U+200B"]
["state","valid"]
```
<!-- end of the example -->

**Lines.** The text is cut at each **line ending**: a line feed, a carriage return followed by a line feed, or a carriage return alone. If the text ends with a line ending, no empty last line is added. Lines are counted from 1. A file of no bytes has no line; where the facts give its first and last line they give 0 and 0. A **blank line** is a line that is empty or holds only spaces (U+0020) and tabs (U+0009). To **trim** a text is to remove the spaces and tabs at its two ends; no other character is white space anywhere in this section unless a clause names it.

<!-- example: 3.1 Lines -->
*Example:* the vector `s9:bd-file-one-line-feed` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md

-- facts: the finding, out, gap and state lines
["finding","E230","AGENTS.md",""]
["gap",".",1,"E230","AGENTS.md","shown"]
["out","file","AGENTS.md","E230","AGENTS.md"]
["state","partial",1,1]
```
<!-- end of the example -->

### 3.2 Stages, units and the reach of a fault

The reader works in five stages, numbered 0 to 4: (0) what is ignored, 3.1 (Stage 0), which raises no finding and leaves F' and X', the state that every later stage reads; (1) names and bytes, 3.1; (2) the grammar of each file, 3.4; (3) everything that needs the whole folder: references (3.5), paths in code spans (N425), would-be links (N426), packages (E322, E324, E325); (4) what is delivered, 3.6. The register (3.8) gives the stage of every code, and that column is the rule: no code is raised in two stages, except the codes to which the register gives two stages (E115, E260, N414, N415), which are raised in the stage of the test that meets them. Every stage runs on every state, but for one case: a finding of unit `root` (Units, below) ends the reading, and the state is `none`. Otherwise a fault puts one unit out (Units, below), and what depends on that unit is said to be incomplete, while the rest is read and answers. The strata of this clause say in which order out is computed.

<!-- example: 3.2 Stages -->
*Example:* the vector `s7:zone-line-refdef` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.

## Rules

### r
[a]: x

t
-- facts: the finding, out, gap and state lines
["finding","N412","AGENTS.md:7","item field"]
["finding","N428","AGENTS.md:7",""]
["state","valid"]
```
<!-- end of the example -->

Six rules, F1 to F6, hold for every clause of this section.

**F1. One finding per cause.** A finding is the triple of code, place and argument, and the facts are a set, so the same triple is one line. Where one cause covers several lines or several names, the finding is raised once, at the first line or at the name smallest in byte order: a group of names equal after folding (E104) once. Where each line is a cause of its own, each line has its finding: every line with a would-be link (N426, once per line), every heading-like line (E204). A clause that says "an error (E...)" with no more means: one finding at the line the clause speaks of.

**F2. One code per cause.** Where two codes could describe one mistake, the text names the one that is raised, and the table below lists every such case. The table is an index: each row is stated in the clause that its last column names, and the table adds no rule. A heading line with no title is E206 and nothing else: it is not a heading, and from then on **every test treats it as a blank line**. It ends a field block, it is no line of an item that counts for E240 (so an item that holds only such a line is also E240), no line between the header and the title of a skill file, no line of an examples file (E281), not the first line of a face for E230, and not the line above an underline for E205; the inline scan does not run on it.

| When this is raised | this is not raised | On | Stated in |
|---|---|---|---|
| E202 (a comment never closed) | E203 | that comment | 3.4, lexical pass, step 2: E203 is of a closed comment |
| E206 (a heading with no title) | any other code | that line | this rule, F2 |
| E221 (a field line too many) | E222, E234 | that line | 3.4, the field block |
| E222 or E234 on a `BASE:` line | E232 | that face | "A field line is present", below: E232 asks for a line that is present |
| E224 (a token in a heading) | E220 | that line | 3.4, Tokens out of place: the lines it tests |
| E107 (not UTF-8) | E109, E111, E115 | that file | 3.1, Text |
| a code of the resolver | a second code of the resolver, E324, E310 and the codes of the further conditions | that reference | 3.5, the sentence of the resolver on the first step that fails, and What each use accepts |
| E324 | E310 and the codes of the further conditions | that reference | 3.5, Packages |
| E320 | every code of the resolver, E324, E310 | that `Mounts:` line | 3.5, What each use accepts, the row of `Mounts:` |

<!-- example: 3.2 F2. One code per cause -->
*Example:* the vector `rc1:info-e220-05-e206-ends-run` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- notes.md
# Notes

##
Script: not in a run because E206 is blank
-- facts: the finding, out, gap and state lines
["finding","N412","notes.md:4","carried field"]
["finding","N414","notes.md:3","refused markdown"]
["state","valid"]
```
<!-- end of the example -->

**Everything else is raised where its cause is.** A place is a line, a heading or a path, and it can hold two mistakes: a line of an item that holds `<!--` and a would-be link is E203 and N426; a heading with an empty slug that opens an item with no text is E239 and E240; a name can break two rules of names, and a header two rules of headers. Two codes on one place then mean two causes, and no clause forbids the pair.

**F3. Where reading stops.** Every file is read to the end of its procedure, and every check of the procedure is made, with these exceptions and no other: a face stops at E230; a skill file stops at E261, at E263 and at E250; an information file stops at E250; an examples file stops at E280; the checks of one table stop where the clause "for a table" of 3.4 says. A stop ends the reading of that file or that table only. No other finding stops anything: a passage that raised E272 for `Record:` beside `Table:` still has its table checked. An unclosed fence or comment does not stop anything: the lines to the end are inert, and the checks go on; what a check does with an inert line is said in the clause of that check (in a face an inert line is a line of text that is not blank; in an examples file it is a line that is no example).

**A field line is present** when it was taken into a field block, whether or not its value was accepted. A test that asks whether a token is there (`BASE:` for E232, `Table:`, `Ranges:`, `Decides:` and `Record:` for E272, `Script:` and `Connector:` for E279) counts a line whose value raised E222 as there. A line that raised E221 is not a second presence.

**F4. Written forms.** A value is taken as written, with the spaces and tabs at its two ends removed, and is never changed otherwise: not folded, not normalised, not re-spelled. A list (the names of `Table:`, `Ranges:`, `Decides:`; the targets of an example; the values of a row address; the members of a type `one of`) is cut at each comma, and each item is trimmed in the same way. In the facts a list of names or targets is written with its items joined by a comma and a space; the values of a row address are joined by a comma alone, because they stand inside an address. An item that is empty after trimming is an error where the clause of that list says so. One thing is changed on the way into the facts: in a cell of a table (and in values read from that cell into a `row` line or an example's inputs) `\|` is written `|`, because the backslash there is the way to write a bar and not part of the value; outside a table cell, such as inside a prose link's row address (`[r](p.md#deposit[a\|b,1])`), `\|` stays two characters as written.

**F5. Digits are ASCII.** Wherever this section says a digit, a number, a date, a version or a hexadecimal digit, the characters are `0` to `9` (and `a` to `f`), and no other character of Unicode counts: not full-width digits, not Arabic-Indic digits. `Due: ２０２７-03-01` is E222, `BASE: ２.0.` is E222, a range cell `１０..` is E274, a list mark of the heading-like test is made of ASCII digits. Letters are not restricted: the identity functions of 3.3 work on all of Unicode.

**F6. One limit on size.** The format has one limit and no other: the 100,000 combinations of a decision table (E277, 3.4). A reader may have one limit of its own, the largest single text it holds, which it states in its claim; a text above it is out by E116 (3.2, What is left of an out unit in the facts) and stops nothing else. Everything else is as large as it is written, and M is defined for it: a name, a path, a file, a line, a whole number, a list, the number of files, of rows, of columns and of items, and the depth of folders, of parts, of a chain of `Follows:` lines and of a chain of replacements. Beyond that stated limit a reader has no limit of its own. It does not refuse, cut or change an input for its size, and a limit of its runtime that is met before the memory of the machine is used up (on the digits of a whole number, on the depth of a call, on the length of a line) is a defect of the reader. The one limit stands because the combinations are a product: 17 columns of two test points ask for 131,072 searches in a table of a few lines, so there the work grows faster than the text; everywhere else the work grows with the folder. **When the machine gives out.** A reader that cannot finish, for want of memory or of time, writes no facts and says that the folder was not read. It never writes the facts of some of a state's files, and what it says is no finding and no result of M. The suite holds states at sizes that runtimes are known to stop at (their ids start with `s10:size-`; they are the **size vectors**, with those of `s11:size-` below), and a reader that conforms writes their facts. One of them is a table of one key column with 99,999 values: a search that tests every row against every combination makes about 10,000,000,000 tests there, and an index of the column by value makes about 200,000 steps. The standard asks for the facts and not for a method, but a reader that claims this edition has run that table. **A reader that does not finish.** No limit also means that a reader finishes. A reader that would write the right facts for a state and does not finish in practice has a limit of its own, and that is a defect of the reader like a refused size: to the person who waits, a reader that needs hours for a folder of a few hundred thousand bytes has refused it. The text names no number of seconds, because machines differ; the size vectors are the test, and a program that runs the suite reports each of them as done or not done. Three more are in the suite for this reason (their ids start with `s11:size-`): a range column of 33,333 single numbers with `else`, 60 packages nested one in the other and each pinned, and 3,000 rules each scoped to a passage beside 300 ways of working. **The size of the facts.** The facts can be far larger than the folder: every rule that a way of working could receive has a `candidate` line for it (3.7), so 301 faces nested 3,000 deep, a folder of about 23,000 bytes, have facts of about 646,000,000 bytes. That is a size like any other and no limit is set for it. A reader may write the facts as a stream, line after line, and need not hold them in memory.

<!-- example: 3.2 F6. No limit on size -->
*Example:* the vector `s10:size-1500-value-columns-two-rows` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- t.md
# T

## X
Table: c0, c1, c2, c3, c4, c5, c6, c7, c8, c9, c10, c11, c12, c13, c14, c15, c16, c17, c18, c19, c20, c21, c22, c23, c24, c25, c26, c27, c28, c29, c30, c31, c32, c33, c34, c35, c36, c37, c38, c39, c40, c41, c42, c43, c44, c45, c46, c47, c48, c49, c50, c51, c52, c53, c54, c55, c56, c57, c58, c59, c60, c61, c62, c63, c64, c65, c66, c67, c68, c69, c70, c71, c72, c73, c74, c75, c76, c77, c78, c79, c80, c81, c82, c83, c84, c85, c86, c87, c88, c89, c90, c91, c92, c93, c94, c95, c96, c97, c98, c99, c100, c101, c102, c103, c104, c105, c106, c107, c108, c109, c110, c111, c112, c113, c114, c115, c116, c117, c118, c119, c120, c121, c122, c123, c124, c125, c126, c127, c128, c129, c130, c131, c132, c133, c134, c135, c136, c137, c138, c139, c140, c141, c142, c143, c144, c145, c146, c147, c148, c149, c150, c151, c152, c153, c154, c155, c156, c157, c158, c159, c160, c161, c162, c163, c164, c165, c166, c167, c168, c169, c170, c171, c172, c173, c174, c175, c176, c177, c178, c179, c180, c181, c182, c183, c184, c185, c186, c187, c188, c189, c190, c191, c192, c193, c194, c195, c196, c197, c198, c199, c200, c201, c202, c203, c204, c205, c206, c207, c208, c209, c210, c211, c212, c213, c214, c215, c216, c217, c218, c219, c220, c221, c222, c223, c224, c225, c226, c227, c228, c229, c230, c231, c232, c233, c234, c235, c236, c237, c238, c239, c240, c241, c242, c243, c244, c245, c246, c247, c248, c249, c250, c251, c252, c253, c254, c255, c256, c257, c258, c259, c260, c261, c262, c263, c264, c265, c266, c267, c268, c269, c270, c271, c272, c273, c274, c275, c276, c277, c278, c279, c280, c281, c282, c283, c284, c285, c286, c287, c288, c289, c290, c291, c292, c293, c294, c295, c296, c297, c298, c299, c300, c301, c302, c303, c304, c305, c306, c307, c308, c309, c310, c311, c312, c313, c314, c315, c316, c317, c318, c319, c320, c321, c322, c323, c324, c325, c326, c327, c328, c329, c330, c331, c332, c333, c334, c335, c336, c337, c338, c339, c340, c341, c342, c343, c344, c345, c346, c347, c348, c349, c350, c351, c352, c353, c354, c355, c356, c357, c358, c359, c360, c361, c362, c363, c364, c365, c366, c367, c368, c369, c370, c371, c372, c373, c374, c375, c376, c377, c378, c379, c380, c381, c382, c383, c384, c385, c386, c387, c388, c389, c390, c391, c392, c393, c394, c395, c396, c397, c398, c399, c400, c401, c402, c403, c404, c405, c406, c407, c408, c409, c410, c411, c412, c413, c414, c415, c416, c417, c418, c419, c420, c421, c422, c423, c424, c425, c426, c427, c428, c429, c430, c431, c432, c433, c434, c435, c436, c437, c438, c439, c440, c441, c442, c443, c444, c445, c446, c447, c448, c449, c450, c451, c452, c453, c454, c455, c456, c457, c458, c459, c460, c461, c462, c463, c464, c465, c466, c467, c468, c469, c470, c471, c472, c473, c474, c475, c476, c477, c478, c479, c480, c481, c482, c483, c484, c485, c486, c487, c488, c489, c490, c491, c492, c493, c494, c495, c496, c497, c498, c499, c500, c501, c502, c503, c504, c505, c506, c507, c508, c509, c510, c511, c512, c513, c514, c515, c516, c517, c518, c519, c520, c521, c522, c523, c524, c525, c526, c527, c528, c529, c530, c531, c532, c533, c534, c535, c536, c537, c538, c539, c540, c541, c542, c543, c544, c545, c546, c547, c548, c549, c550, c551, c552, c553, c554, c555, c556, c557, c558, c559, c560, c561, c562, c563, c564, c565, c566, c567, c568, c569, c570, c571, c572, c573, c574, c575, c576, c577, c578, c579, c580, c581, c582, c583, c584, c585, c586, c587, c588, c589, c590, c591, c592, c593, c594, c595, c596, c597, c598, c599, c600, c601, c602, c603, c604, c605, c606, c607, c608, c609, c610, c611, c612, c613, c614, c615, c616, c617, c618, c619, c620, c621, c622, c623, c624, c625, c626, c627, c628, c629, c630, c631, c632, c633, c634, c635, c636, c637, c638, c639, c640, c641, c642, c643, c644, c645, c646, c647, c648, c649, c650, c651, c652, c653, c654, c655, c656, c657, c658, c659, c660, c661, c662, c663, c664, c665, c666, c667, c668, c669, c670, c671, c672, c673, c674, c675, c676, c677, c678, c679, c680, c681, c682, c683, c684, c685, c686, c687, c688, c689, c690, c691, c692, c693, c694, c695, c696, c697, c698, c699, c700, c701, c702, c703, c704, c705, c706, c707, c708, c709, c710, c711, c712, c713, c714, c715, c716, c717, c718, c719, c720, c721, c722, c723, c724, c725, c726, c727, c728, c729, c730, c731, c732, c733, c734, c735, c736, c737, c738, c739, c740, c741, c742, c743, c744, c745, c746, c747, c748, c749, c750, c751, c752, c753, c754, c755, c756, c757, c758, c759, c760, c761, c762, c763, c764, c765, c766, c767, c768, c769, c770, c771, c772, c773, c774, c775, c776, c777, c778, c779, c780, c781, c782, c783, c784, c785, c786, c787, c788, c789, c790, c791, c792, c793, c794, c795, c796, c797, c798, c799, c800, c801, c802, c803, c804, c805, c806, c807, c808, c809, c810, c811, c812, c813, c814, c815, c816, c817, c818, c819, c820, c821, c822, c823, c824, c825, c826, c827, c828, c829, c830, c831, c832, c833, c834, c835, c836, c837, c838, c839, c840, c841, c842, c843, c844, c845, c846, c847, c848, c849, c850, c851, c852, c853, c854, c855, c856, c857, c858, c859, c860, c861, c862, c863, c864, c865, c866, c867, c868, c869, c870, c871, c872, c873, c874, c875, c876, c877, c878, c879, c880, c881, c882, c883, c884, c885, c886, c887, c888, c889, c890, c891, c892, c893, c894, c895, c896, c897, c898, c899, c900, c901, c902, c903, c904, c905, c906, c907, c908, c909, c910, c911, c912, c913, c914, c915, c916, c917, c918, c919, c920, c921, c922, c923, c924, c925, c926, c927, c928, c929, c930, c931, c932, c933, c934, c935, c936, c937, c938, c939, c940, c941, c942, c943, c944, c945, c946, c947, c948, c949, c950, c951, c952, c953, c954, c955, c956, c957, c958, c959, c960, c961, c962, c963, c964, c965, c966, c967, c968, c969, c970, c971, c972, c973, c974, c975, c976, c977, c978, c979, c980, c981, c982, c983, c984, c985, c986, c987, c988, c989, c990, c991, c992, c993, c994, c995, c996, c997, c998, c999, c1000, c1001, c1002, c1003, c1004, c1005, c1006, c1007, c1008, c1009, c1010, c1011, c1012, c1013, c1014, c1015, c1016, c1017, c1018, c1019, c1020, c1021, c1022, c1023, c1024, c1025, c1026, c1027, c1028, c1029, c1030, c1031, c1032, c1033, c1034, c1035, c1036, c1037, c1038, c1039, c1040, c1041, c1042, c1043, c1044, c1045, c1046, c1047, c1048, c1049, c1050, c1051, c1052, c1053, c1054, c1055, c1056, c1057, c1058, c1059, c1060, c1061, c1062, c1063, c1064, c1065, c1066, c1067, c1068, c1069, c1070, c1071, c1072, c1073, c1074, c1075, c1076, c1077, c1078, c1079, c1080, c1081, c1082, c1083, c1084, c1085, c1086, c1087, c1088, c1089, c1090, c1091, c1092, c1093, c1094, c1095, c1096, c1097, c1098, c1099, c1100, c1101, c1102, c1103, c1104, c1105, c1106, c1107, c1108, c1109, c1110, c1111, c1112, c1113, c1114, c1115, c1116, c1117, c1118, c1119, c1120, c1121, c1122, c1123, c1124, c1125, c1126, c1127, c1128, c1129, c1130, c1131, c1132, c1133, c1134, c1135, c1136, c1137, c1138, c1139, c1140, c1141, c1142, c1143, c1144, c1145, c1146, c1147, c1148, c1149, c1150, c1151, c1152, c1153, c1154, c1155, c1156, c1157, c1158, c1159, c1160, c1161, c1162, c1163, c1164, c1165, c1166, c1167, c1168, c1169, c1170, c1171, c1172, c1173, c1174, c1175, c1176, c1177, c1178, c1179, c1180, c1181, c1182, c1183, c1184, c1185, c1186, c1187, c1188, c1189, c1190, c1191, c1192, c1193, c1194, c1195, c1196, c1197, c1198, c1199, c1200, c1201, c1202, c1203, c1204, c1205, c1206, c1207, c1208, c1209, c1210, c1211, c1212, c1213, c1214, c1215, c1216, c1217, c1218, c1219, c1220, c1221, c1222, c1223, c1224, c1225, c1226, c1227, c1228, c1229, c1230, c1231, c1232, c1233, c1234, c1235, c1236, c1237, c1238, c1239, c1240, c1241, c1242, c1243, c1244, c1245, c1246, c1247, c1248, c1249, c1250, c1251, c1252, c1253, c1254, c1255, c1256, c1257, c1258, c1259, c1260, c1261, c1262, c1263, c1264, c1265, c1266, c1267, c1268, c1269, c1270, c1271, c1272, c1273, c1274, c1275, c1276, c1277, c1278, c1279, c1280, c1281, c1282, c1283, c1284, c1285, c1286, c1287, c1288, c1289, c1290, c1291, c1292, c1293, c1294, c1295, c1296, c1297, c1298, c1299, c1300, c1301, c1302, c1303, c1304, c1305, c1306, c1307, c1308, c1309, c1310, c1311, c1312, c1313, c1314, c1315, c1316, c1317, c1318, c1319, c1320, c1321, c1322, c1323, c1324, c1325, c1326, c1327, c1328, c1329, c1330, c1331, c1332, c1333, c1334, c1335, c1336, c1337, c1338, c1339, c1340, c1341, c1342, c1343, c1344, c1345, c1346, c1347, c1348, c1349, c1350, c1351, c1352, c1353, c1354, c1355, c1356, c1357, c1358, c1359, c1360, c1361, c1362, c1363, c1364, c1365, c1366, c1367, c1368, c1369, c1370, c1371, c1372, c1373, c1374, c1375, c1376, c1377, c1378, c1379, c1380, c1381, c1382, c1383, c1384, c1385, c1386, c1387, c1388, c1389, c1390, c1391, c1392, c1393, c1394, c1395, c1396, c1397, c1398, c1399, c1400, c1401, c1402, c1403, c1404, c1405, c1406, c1407, c1408, c1409, c1410, c1411, c1412, c1413, c1414, c1415, c1416, c1417, c1418, c1419, c1420, c1421, c1422, c1423, c1424, c1425, c1426, c1427, c1428, c1429, c1430, c1431, c1432, c1433, c1434, c1435, c1436, c1437, c1438, c1439, c1440, c1441, c1442, c1443, c1444, c1445, c1446, c1447, c1448, c1449, c1450, c1451, c1452, c1453, c1454, c1455, c1456, c1457, c1458, c1459, c1460, c1461, c1462, c1463, c1464, c1465, c1466, c1467, c1468, c1469, c1470, c1471, c1472, c1473, c1474, c1475, c1476, c1477, c1478, c1479, c1480, c1481, c1482, c1483, c1484, c1485, c1486, c1487, c1488, c1489, c1490, c1491, c1492, c1493, c1494, c1495, c1496, c1497, c1498, c1499
Decides: d

| c0 | c1 | c2 | c3 | c4 | c5 | c6 | c7 | c8 | c9 | c10 | c11 | c12 | c13 | c14 | c15 | c16 | c17 | c18 | c19 | c20 | c21 | c22 | c23 | c24 | c25 | c26 | c27 | c28 | c29 | c30 | c31 | c32 | c33 | c34 | c35 | c36 | c37 | c38 | c39 | c40 | c41 | c42 | c43 | c44 | c45 | c46 | c47 | c48 | c49 | c50 | c51 | c52 | c53 | c54 | c55 | c56 | c57 | c58 | c59 | c60 | c61 | c62 | c63 | c64 | c65 | c66 | c67 | c68 | c69 | c70 | c71 | c72 | c73 | c74 | c75 | c76 | c77 | c78 | c79 | c80 | c81 | c82 | c83 | c84 | c85 | c86 | c87 | c88 | c89 | c90 | c91 | c92 | c93 | c94 | c95 | c96 | c97 | c98 | c99 | c100 | c101 | c102 | c103 | c104 | c105 | c106 | c107 | c108 | c109 | c110 | c111 | c112 | c113 | c114 | c115 | c116 | c117 | c118 | c119 | c120 | c121 | c122 | c123 | c124 | c125 | c126 | c127 | c128 | c129 | c130 | c131 | c132 | c133 | c134 | c135 | c136 | c137 | c138 | c139 | c140 | c141 | c142 | c143 | c144 | c145 | c146 | c147 | c148 | c149 | c150 | c151 | c152 | c153 | c154 | c155 | c156 | c157 | c158 | c159 | c160 | c161 | c162 | c163 | c164 | c165 | c166 | c167 | c168 | c169 | c170 | c171 | c172 | c173 | c174 | c175 | c176 | c177 | c178 | c179 | c180 | c181 | c182 | c183 | c184 | c185 | c186 | c187 | c188 | c189 | c190 | c191 | c192 | c193 | c194 | c195 | c196 | c197 | c198 | c199 | c200 | c201 | c202 | c203 | c204 | c205 | c206 | c207 | c208 | c209 | c210 | c211 | c212 | c213 | c214 | c215 | c216 | c217 | c218 | c219 | c220 | c221 | c222 | c223 | c224 | c225 | c226 | c227 | c228 | c229 | c230 | c231 | c232 | c233 | c234 | c235 | c236 | c237 | c238 | c239 | c240 | c241 | c242 | c243 | c244 | c245 | c246 | c247 | c248 | c249 | c250 | c251 | c252 | c253 | c254 | c255 | c256 | c257 | c258 | c259 | c260 | c261 | c262 | c263 | c264 | c265 | c266 | c267 | c268 | c269 | c270 | c271 | c272 | c273 | c274 | c275 | c276 | c277 | c278 | c279 | c280 | c281 | c282 | c283 | c284 | c285 | c286 | c287 | c288 | c289 | c290 | c291 | c292 | c293 | c294 | c295 | c296 | c297 | c298 | c299 | c300 | c301 | c302 | c303 | c304 | c305 | c306 | c307 | c308 | c309 | c310 | c311 | c312 | c313 | c314 | c315 | c316 | c317 | c318 | c319 | c320 | c321 | c322 | c323 | c324 | c325 | c326 | c327 | c328 | c329 | c330 | c331 | c332 | c333 | c334 | c335 | c336 | c337 | c338 | c339 | c340 | c341 | c342 | c343 | c344 | c345 | c346 | c347 | c348 | c349 | c350 | c351 | c352 | c353 | c354 | c355 | c356 | c357 | c358 | c359 | c360 | c361 | c362 | c363 | c364 | c365 | c366 | c367 | c368 | c369 | c370 | c371 | c372 | c373 | c374 | c375 | c376 | c377 | c378 | c379 | c380 | c381 | c382 | c383 | c384 | c385 | c386 | c387 | c388 | c389 | c390 | c391 | c392 | c393 | c394 | c395 | c396 | c397 | c398 | c399 | c400 | c401 | c402 | c403 | c404 | c405 | c406 | c407 | c408 | c409 | c410 | c411 | c412 | c413 | c414 | c415 | c416 | c417 | c418 | c419 | c420 | c421 | c422 | c423 | c424 | c425 | c426 | c427 | c428 | c429 | c430 | c431 | c432 | c433 | c434 | c435 | c436 | c437 | c438 | c439 | c440 | c441 | c442 | c443 | c444 | c445 | c446 | c447 | c448 | c449 | c450 | c451 | c452 | c453 | c454 | c455 | c456 | c457 | c458 | c459 | c460 | c461 | c462 | c463 | c464 | c465 | c466 | c467 | c468 | c469 | c470 | c471 | c472 | c473 | c474 | c475 | c476 | c477 | c478 | c479 | c480 | c481 | c482 | c483 | c484 | c485 | c486 | c487 | c488 | c489 | c490 | c491 | c492 | c493 | c494 | c495 | c496 | c497 | c498 | c499 | c500 | c501 | c502 | c503 | c504 | c505 | c506 | c507 | c508 | c509 | c510 | c511 | c512 | c513 | c514 | c515 | c516 | c517 | c518 | c519 | c520 | c521 | c522 | c523 | c524 | c525 | c526 | c527 | c528 | c529 | c530 | c531 | c532 | c533 | c534 | c535 | c536 | c537 | c538 | c539 | c540 | c541 | c542 | c543 | c544 | c545 | c546 | c547 | c548 | c549 | c550 | c551 | c552 | c553 | c554 | c555 | c556 | c557 | c558 | c559 | c560 | c561 | c562 | c563 | c564 | c565 | c566 | c567 | c568 | c569 | c570 | c571 | c572 | c573 | c574 | c575 | c576 | c577 | c578 | c579 | c580 | c581 | c582 | c583 | c584 | c585 | c586 | c587 | c588 | c589 | c590 | c591 | c592 | c593 | c594 | c595 | c596 | c597 | c598 | c599 | c600 | c601 | c602 | c603 | c604 | c605 | c606 | c607 | c608 | c609 | c610 | c611 | c612 | c613 | c614 | c615 | c616 | c617 | c618 | c619 | c620 | c621 | c622 | c623 | c624 | c625 | c626 | c627 | c628 | c629 | c630 | c631 | c632 | c633 | c634 | c635 | c636 | c637 | c638 | c639 | c640 | c641 | c642 | c643 | c644 | c645 | c646 | c647 | c648 | c649 | c650 | c651 | c652 | c653 | c654 | c655 | c656 | c657 | c658 | c659 | c660 | c661 | c662 | c663 | c664 | c665 | c666 | c667 | c668 | c669 | c670 | c671 | c672 | c673 | c674 | c675 | c676 | c677 | c678 | c679 | c680 | c681 | c682 | c683 | c684 | c685 | c686 | c687 | c688 | c689 | c690 | c691 | c692 | c693 | c694 | c695 | c696 | c697 | c698 | c699 | c700 | c701 | c702 | c703 | c704 | c705 | c706 | c707 | c708 | c709 | c710 | c711 | c712 | c713 | c714 | c715 | c716 | c717 | c718 | c719 | c720 | c721 | c722 | c723 | c724 | c725 | c726 | c727 | c728 | c729 | c730 | c731 | c732 | c733 | c734 | c735 | c736 | c737 | c738 | c739 | c740 | c741 | c742 | c743 | c744 | c745 | c746 | c747 | c748 | c749 | c750 | c751 | c752 | c753 | c754 | c755 | c756 | c757 | c758 | c759 | c760 | c761 | c762 | c763 | c764 | c765 | c766 | c767 | c768 | c769 | c770 | c771 | c772 | c773 | c774 | c775 | c776 | c777 | c778 | c779 | c780 | c781 | c782 | c783 | c784 | c785 | c786 | c787 | c788 | c789 | c790 | c791 | c792 | c793 | c794 | c795 | c796 | c797 | c798 | c799 | c800 | c801 | c802 | c803 | c804 | c805 | c806 | c807 | c808 | c809 | c810 | c811 | c812 | c813 | c814 | c815 | c816 | c817 | c818 | c819 | c820 | c821 | c822 | c823 | c824 | c825 | c826 | c827 | c828 | c829 | c830 | c831 | c832 | c833 | c834 | c835 | c836 | c837 | c838 | c839 | c840 | c841 | c842 | c843 | c844 | c845 | c846 | c847 | c848 | c849 | c850 | c851 | c852 | c853 | c854 | c855 | c856 | c857 | c858 | c859 | c860 | c861 | c862 | c863 | c864 | c865 | c866 | c867 | c868 | c869 | c870 | c871 | c872 | c873 | c874 | c875 | c876 | c877 | c878 | c879 | c880 | c881 | c882 | c883 | c884 | c885 | c886 | c887 | c888 | c889 | c890 | c891 | c892 | c893 | c894 | c895 | c896 | c897 | c898 | c899 | c900 | c901 | c902 | c903 | c904 | c905 | c906 | c907 | c908 | c909 | c910 | c911 | c912 | c913 | c914 | c915 | c916 | c917 | c918 | c919 | c920 | c921 | c922 | c923 | c924 | c925 | c926 | c927 | c928 | c929 | c930 | c931 | c932 | c933 | c934 | c935 | c936 | c937 | c938 | c939 | c940 | c941 | c942 | c943 | c944 | c945 | c946 | c947 | c948 | c949 | c950 | c951 | c952 | c953 | c954 | c955 | c956 | c957 | c958 | c959 | c960 | c961 | c962 | c963 | c964 | c965 | c966 | c967 | c968 | c969 | c970 | c971 | c972 | c973 | c974 | c975 | c976 | c977 | c978 | c979 | c980 | c981 | c982 | c983 | c984 | c985 | c986 | c987 | c988 | c989 | c990 | c991 | c992 | c993 | c994 | c995 | c996 | c997 | c998 | c999 | c1000 | c1001 | c1002 | c1003 | c1004 | c1005 | c1006 | c1007 | c1008 | c1009 | c1010 | c1011 | c1012 | c1013 | c1014 | c1015 | c1016 | c1017 | c1018 | c1019 | c1020 | c1021 | c1022 | c1023 | c1024 | c1025 | c1026 | c1027 | c1028 | c1029 | c1030 | c1031 | c1032 | c1033 | c1034 | c1035 | c1036 | c1037 | c1038 | c1039 | c1040 | c1041 | c1042 | c1043 | c1044 | c1045 | c1046 | c1047 | c1048 | c1049 | c1050 | c1051 | c1052 | c1053 | c1054 | c1055 | c1056 | c1057 | c1058 | c1059 | c1060 | c1061 | c1062 | c1063 | c1064 | c1065 | c1066 | c1067 | c1068 | c1069 | c1070 | c1071 | c1072 | c1073 | c1074 | c1075 | c1076 | c1077 | c1078 | c1079 | c1080 | c1081 | c1082 | c1083 | c1084 | c1085 | c1086 | c1087 | c1088 | c1089 | c1090 | c1091 | c1092 | c1093 | c1094 | c1095 | c1096 | c1097 | c1098 | c1099 | c1100 | c1101 | c1102 | c1103 | c1104 | c1105 | c1106 | c1107 | c1108 | c1109 | c1110 | c1111 | c1112 | c1113 | c1114 | c1115 | c1116 | c1117 | c1118 | c1119 | c1120 | c1121 | c1122 | c1123 | c1124 | c1125 | c1126 | c1127 | c1128 | c1129 | c1130 | c1131 | c1132 | c1133 | c1134 | c1135 | c1136 | c1137 | c1138 | c1139 | c1140 | c1141 | c1142 | c1143 | c1144 | c1145 | c1146 | c1147 | c1148 | c1149 | c1150 | c1151 | c1152 | c1153 | c1154 | c1155 | c1156 | c1157 | c1158 | c1159 | c1160 | c1161 | c1162 | c1163 | c1164 | c1165 | c1166 | c1167 | c1168 | c1169 | c1170 | c1171 | c1172 | c1173 | c1174 | c1175 | c1176 | c1177 | c1178 | c1179 | c1180 | c1181 | c1182 | c1183 | c1184 | c1185 | c1186 | c1187 | c1188 | c1189 | c1190 | c1191 | c1192 | c1193 | c1194 | c1195 | c1196 | c1197 | c1198 | c1199 | c1200 | c1201 | c1202 | c1203 | c1204 | c1205 | c1206 | c1207 | c1208 | c1209 | c1210 | c1211 | c1212 | c1213 | c1214 | c1215 | c1216 | c1217 | c1218 | c1219 | c1220 | c1221 | c1222 | c1223 | c1224 | c1225 | c1226 | c1227 | c1228 | c1229 | c1230 | c1231 | c1232 | c1233 | c1234 | c1235 | c1236 | c1237 | c1238 | c1239 | c1240 | c1241 | c1242 | c1243 | c1244 | c1245 | c1246 | c1247 | c1248 | c1249 | c1250 | c1251 | c1252 | c1253 | c1254 | c1255 | c1256 | c1257 | c1258 | c1259 | c1260 | c1261 | c1262 | c1263 | c1264 | c1265 | c1266 | c1267 | c1268 | c1269 | c1270 | c1271 | c1272 | c1273 | c1274 | c1275 | c1276 | c1277 | c1278 | c1279 | c1280 | c1281 | c1282 | c1283 | c1284 | c1285 | c1286 | c1287 | c1288 | c1289 | c1290 | c1291 | c1292 | c1293 | c1294 | c1295 | c1296 | c1297 | c1298 | c1299 | c1300 | c1301 | c1302 | c1303 | c1304 | c1305 | c1306 | c1307 | c1308 | c1309 | c1310 | c1311 | c1312 | c1313 | c1314 | c1315 | c1316 | c1317 | c1318 | c1319 | c1320 | c1321 | c1322 | c1323 | c1324 | c1325 | c1326 | c1327 | c1328 | c1329 | c1330 | c1331 | c1332 | c1333 | c1334 | c1335 | c1336 | c1337 | c1338 | c1339 | c1340 | c1341 | c1342 | c1343 | c1344 | c1345 | c1346 | c1347 | c1348 | c1349 | c1350 | c1351 | c1352 | c1353 | c1354 | c1355 | c1356 | c1357 | c1358 | c1359 | c1360 | c1361 | c1362 | c1363 | c1364 | c1365 | c1366 | c1367 | c1368 | c1369 | c1370 | c1371 | c1372 | c1373 | c1374 | c1375 | c1376 | c1377 | c1378 | c1379 | c1380 | c1381 | c1382 | c1383 | c1384 | c1385 | c1386 | c1387 | c1388 | c1389 | c1390 | c1391 | c1392 | c1393 | c1394 | c1395 | c1396 | c1397 | c1398 | c1399 | c1400 | c1401 | c1402 | c1403 | c1404 | c1405 | c1406 | c1407 | c1408 | c1409 | c1410 | c1411 | c1412 | c1413 | c1414 | c1415 | c1416 | c1417 | c1418 | c1419 | c1420 | c1421 | c1422 | c1423 | c1424 | c1425 | c1426 | c1427 | c1428 | c1429 | c1430 | c1431 | c1432 | c1433 | c1434 | c1435 | c1436 | c1437 | c1438 | c1439 | c1440 | c1441 | c1442 | c1443 | c1444 | c1445 | c1446 | c1447 | c1448 | c1449 | c1450 | c1451 | c1452 | c1453 | c1454 | c1455 | c1456 | c1457 | c1458 | c1459 | c1460 | c1461 | c1462 | c1463 | c1464 | c1465 | c1466 | c1467 | c1468 | c1469 | c1470 | c1471 | c1472 | c1473 | c1474 | c1475 | c1476 | c1477 | c1478 | c1479 | c1480 | c1481 | c1482 | c1483 | c1484 | c1485 | c1486 | c1487 | c1488 | c1489 | c1490 | c1491 | c1492 | c1493 | c1494 | c1495 | c1496 | c1497 | c1498 | c1499 | d |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | v |
| * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | * | else | w |
-- facts: the finding, out, gap and state lines
["finding","E276","t.md:3","else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else, else (lines 9, 10)"]
["out","item","t.md#x","E276","t.md:3"]
["state","partial",1,0]
```
<!-- end of the example -->

**Units.** An error finding puts one **unit** out. The column `unit` of the register (3.8, and the file `codes.tsv` of the suite) gives each code a value from a closed set; a reader takes the unit of a finding from that column and, for a code whose value is `by-place`, from the clause of "The unit of a code, by place" below that names the code.

|Unit|What goes out|Its address on the `out` line|Its lines|
|---|---|---|---|
|`item`|one rule, way of working, tool, table or record; one line of an examples file; one field line of the head of a face; for E260, one passage of an information file|its address (3.5); when it has none (a heading with E239, an example line, a head line), the path, a colon and the text of its first line|the lines of the thing (3.4, The lines of a thing); for a line, that line|
|`file`|one file. It keeps its `file` line and has no `object` line|its path|all its bytes|
|`entry`|one path, and for a folder everything below|its path|the entry and everything below|
|`package`|one mounted folder, without its text|the path of its folder|every file of F' at or below its folder|

<!-- example: 3.2 Units -->
*Example:* the vector `q:E101-head` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- kitchen/AGENTS.md (8 lines, in the suite)
-- prices.md (16 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","E232","AGENTS.md",""]
["state","none","E232"]
```
<!-- end of the example -->

Two values name no unit. `none`: the finding puts nothing out (every notice; a refused reference in the prose of a rule, clause 4 of "The unit of a code, by place"). `root` (E232, E234, and E222 by clause 7 of that clause): the folder is no BASE folder of this format; the facts hold the `base` line, the `file` lines, that finding and `["state","none",<code>]`, and no other line. E221, E316 and E317 on a field line of the head of a face have that line as their item, and so has every other code of unit `item` that stands on such a line. An address never holds a line number alone. The body of a skill file outside its tool sections is the text of its way of working, so a fault there has that way of working as its item.

**Containment.** A thing is **out** if it is the unit of an error finding, or if its lines lie inside the lines of a unit that is out (an item of an out file, a tool section of an out skill file). Five findings put out more than one unit: E104 puts out every name of its group; E260 and E301 every item that shares the address; E313 every rule on the cycle; E314 the replaced rule and the rules that replace it for the delivery target of the conflict. And one finding puts a second unit out: an entry out by a finding of "Mounted folders stay closed" (below) inside a mounted folder puts that folder out as `package`, with one more `out` line that carries the same code and place.

<!-- example: 3.2 Containment -->
*Example:* the vector `q:E104-part` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (23 lines, in the suite)
-- Kitchen/notes.md (1 lines, in the suite)
-- kitchen/AGENTS.md (8 lines, in the suite)
-- prices.md (16 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","E104","Kitchen",""]
["gap","kitchen",1,"E104","Kitchen","shown"]
["out","entry","Kitchen","E104","Kitchen"]
["out","entry","kitchen","E104","Kitchen"]
["state","partial",1,1]
```
<!-- end of the example -->

**Carried text.** Three kinds of lines are carried and not computed:

- in a face: every line that is not the title, a line of the head field block, or a line of an item (the description under the head field block, a section the format does not know, text of a known section before its first item), and the lines of a whole-line comment (3.4, The lexical pass);
- in an information file: every line outside a table (a passage with a `Table:` line) and outside a record (a passage with a `Record:` line), but the heading and the field block of each passage, which are read (3.4, An information file, step 2);
- in a file of class `view` (3.9): every byte.

The carried lines of a face outside its description are its **free text**.

**The rule of carried text.** In carried text only two kinds of finding exist: those of unit `file` or `entry`, and notices. What an item would refuse is a notice on a carried line: N414 with its cause (3.8); N408 for a refused reference, with the code, a space and the reference as written as argument; N412 for a line with the shape of a known field (cause `carried field`); N409 for a character of class U, and in an information file for a character of class I. The one place of E109, E111 and E115 is "The unit of a code, by place", below: E109 and E111 keep their unit `file` in the carried text of an instruction file, since a harness puts that text before a model. `<!--` inside a line raises nothing there. A heading of carried text with no slug, or one that holds a character of class I or U, has no address. One exception stands in an information file: two headings whose shared address a reference names ("Two headings of an information file with one address", below). A fence is recognised before a comment and before an HTML block, so their opening characters inside a fence are text of the fence.

<!-- example: 3.2 The rule of carried text -->
*Example:* the vector `u:face-description-u0378` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.

The front͸ desk.
-- facts: the finding, out, gap and state lines
["finding","N409","AGENTS.md:4","U+0378"]
["state","valid"]
```
<!-- end of the example -->

**Bytes of an information file.** The bytes of an information file are kept as they are, and the file is searched and addressed through the fold of 3.3.

**Two headings of an information file with one address** (outside a table or a record), and two plain headings of the body of a skill file with one slug (neither a tool heading: 3.4, Heading). While no reference of the state names that address, each heading gets N414 (`doubled heading`) and neither has an address. When a reference names it, the headings that share it are out, each with its passage (E260, unit `item`, stratum 3a). The reference is then dark and raises no code. The thing that cites is not out; whether a way of working or a part has a gap by it is gap rule G3.

**The unit of a code, by place.** Clauses 1 to 5 and 7 are the rules of the `by-place` codes; clause 6 gives E324 its one unit.

1. **E109, E111.** In an instruction file or an examples file, its carried text included: `file`. On a line of a table or a record of an information file: `item`. In the carried text of an information file: no error (N414 `not form C`; N409). In a view: no test.
2. **E115.** In a name: `entry`. In the title of an instruction file: `file`. On a line of an item of an instruction file, of a table or of a record: `item`. On a line of an examples file: `item` (that line). In carried text: N409.
3. **E301.** Each item that shares the address is out as `item`. A skill folder at that address is out as `file` (its `SKILL.md`). A plain folder, a part or a file at that address is not out.
4. **A refused reference** (E209, E300, E302, E305, E306, E310), by where it stands:

|Where|Result|
|---|---|
|carried text: the description and the free text of a face, an information file outside a record|N408 at the line; its argument is the code, a space, the reference as written|
|a `Record:` value|`item` (the record)|
|the target of an example line|`item` (that line)|
|the prose of a rule (label `mentions`)|`none`: the edge is absent, the state is `partial`, and the finding puts nothing out|
|a field of a rule (`Applies to:`, `Replaces:`); the text or a field of a way of working or of a tool, a `Follows:` line included|`item`|
|a field line of the head of a face (`Adopts:`, `Mounts:`, `Ignore:`)|`item` (that line); for `Mounts:`, clause 5|

5. **E320.** `package` when its line names a folder of F'; else `item` (the head line).
6. **E324** has one unit wherever the reference stands, a `Follows:` line included: `package`, the innermost package that holds the file of the reference. E325 puts out the innermost package that holds the dot entry.
7. **E222.** A fault in the format value of the `BASE:` line of the root face: `root`. The state is `none` with that code. An unknown view name is no E222 (3.9). On any other line: `item`.

<!-- example: 3.2 The unit of a code, by place -->
*Example:* the vector `u:part-title-u0378` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- desk/AGENTS.md
# Desk͸
-- facts: the finding, out, gap and state lines
["finding","E115","desk/AGENTS.md:1","U+0378"]
["gap","desk",1,"E115","desk/AGENTS.md:1","shown"]
["out","file","desk/AGENTS.md","E115","desk/AGENTS.md:1"]
["state","partial",1,1]
```
<!-- end of the example -->

**Whole-line comments, HTML.** The lexical pass of 3.4 says which comments are read as no text (N410), and its clause "HTML inside an item" which lines are E212.

**Mounted folders stay closed.** A folder of F' that a `Mounts:` line names is **mounted**, whatever the folder holds; the line counts when it passes its grammar, in a face that is out or not. A mounted folder is a sound package only if its own face declares it and stratum 4 compared its pin and found it equal. In every other case the folder is out as a unit `package`:

- by E321 when the pin differs;
- by E320 when its face does not declare it (it is missing, has no `BASE:` line, stopped at E230 or is not UTF-8), when another line mounts it too, or when the line mounts over the head of another package (3.5, Packages);
- by the finding of the entry, with no E320 and no E321, when the folder holds an entry that gap rule G4 covers or an entry out by E116.

<!-- example: 3.2 Mounted folders stay closed -->
*Example:* the vector `q:E322-part` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (23 lines, in the suite)
-- kitchen/AGENTS.md (9 lines, in the suite)
-- prices.md (16 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","E322","kitchen/AGENTS.md",""]
["gap","kitchen",1,"E322","kitchen/AGENTS.md","withheld"]
["gap","kitchen/order",1,"E322","kitchen/AGENTS.md","withheld"]
["out","package","kitchen","E322","kitchen/AGENTS.md"]
["state","partial",1,2]
```
<!-- end of the example -->

A declared folder below the root that no `Mounts:` line read by M names is out by E322, whatever kept the line from being read. A package is withheld when the face of its holder could not be read for its `Mounts:` line, or when its pin was not compared and found equal, and a folder that a `Mounts:` line names is a package for withholding even when its own face is out. The holder's rules never reach its things by position, and none of its text is a text of a need. A package whose holder's face is out for another reason keeps its mount, since the line is read.

**What is left of an out unit in the facts.**

- A folder is a part iff F' holds its `AGENTS.md` of class `face`, out or not. Its `part` line has `null` for the title when the face stopped at E230.
- The head field block of an out face is read where its lines pass their grammar: `Ignore:` and "declared" at stage 0 (3.1), `Mounts:` and `Adopts:` at stage 3. A face that stopped at E230, is not UTF-8 or could not be read gives nothing at either stage.
- An out face still declares its folder at stage 0, so adding a broken declared face changes F' below it.
- The code closure of a tool (3.6) counts its files, out or not.
- An out unit gives none of the lines that its things would give (`object`, `field`, `meta`, `name`, `ref`, `edge`, `row`, `section`, `example`): it gives its `out` line, and its file keeps its `file` line. One exception: the lines of the head field block of an out face that are read (the second item of this list) give their lines, so a `Mounts:` line gives its `mounts` edge and its `Pin` field line, an `Adopts:` line its `adopts` edge, an `Ignore:` line its `field` line, and the `BASE:` line its `BASE` and `Views` field lines.
- **An entry that cannot be read.** Digests are computed by streaming, with no size limit. An entry whose bytes cannot be read, after a bounded retry for a sharing violation, is out by E116 with the reason given by the system as argument. It has the class of its name, and its `file` line holds `null` for the size and the digest. A file that is read but whose text the reader cannot hold is out by E116 too, with the reason `too large for this reader: <n> bytes`, never by E107; its `file` line keeps its size and its digest, and the reader states its limit in its claim (3.10).

**Strata.** Out is computed in six strata. No stratum reads a set that a later stratum writes.

|Stratum|Tests|On|Gives|
|---|---|---|---|
|0|stage 0 (3.1)|F|F' and "declared"|
|1|stage 1; E116|every path of F'; the byte tests on no file of class `view`|O1: the units of its findings|
|2|stage 2, outside carried text|every file whose path lies in no unit of O1 and whose class is not `view`|O2: O1 and the units of its findings, closed under containment|
|3a|E301; E260 for the headings of an information file, or the plain headings of a skill file, whose shared address a reference names|the things of the files not in O2; the references as written in those files, outside the lines of a unit of O2|O3a: O2 and its units|
|3b|every other test of stage 3 (3.5)|the things not in O3a|O3: O3a and the units of its findings|
|4|E313 on the graph of `replaces` edges among rules not in O3; E314 on pairs of rules not in O3, with candidates computed by the conventions of "Provisional lines" read with O3 in place of O; E321 on every mounted folder that its face declares||O: O3 and the units of its findings|

**The resolver in stratum 3b has three outcomes.** A reference resolves, is refused, or is given no code. It is given no code, and no test of stage 3 is made on it, in two cases:

- (a) it names an address that belongs to a unit of O3a (an out item; an out file or an address inside it; a path at or below an out entry or package);
- (b) the resolver or the kind test would refuse it, and its path is a folder d, or lies below a folder d, in which an entry is out by a finding for which gap rule G4 holds.

<!-- example: 3.2 The resolver in stratum 3b has three outcomes -->
*Example:* the vector `q:v03-adopts` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (24 lines, in the suite)
-- kitchen/Agents.md (8 lines, in the suite)
-- prices.md (16 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","E105","kitchen/Agents.md",""]
["gap",".",2,"E105","kitchen/Agents.md","shown"]
["gap","greet",2,"E105","kitchen/Agents.md","shown"]
["gap","reception",2,"E105","kitchen/Agents.md","shown"]
["gap","reception/booking",2,"E105","kitchen/Agents.md","shown"]
["gap","tone",2,"E105","kitchen/Agents.md","shown"]
["out","entry","kitchen/Agents.md","E105","kitchen/Agents.md"]
["state","partial",1,5]
```
<!-- end of the example -->

A reference to a thing that stratum 3b or 4 itself puts out is tested in full and raises its code. A reference that resolves is never touched by (b).

**Dark.** After stratum 4, a reference is **dark** if its target lies in O, or if case (b) gave it no code. It raises no code. The address of a skill folder is the address of the way of working its `SKILL.md` holds, so when that file is out, whatever puts it out (E250 included), the address lies in O: a reference to the folder is dark by the finding of the file, and never E302 (the folder names a thing that is out, not nothing). Its `ref` and `edge` lines carry the **cause**: the error finding whose unit holds the target, or the finding of the entry in case (b); if several, the first in the order of the facts.

**The label of a dark link** is one label, read from the source and the form of the address. The rows are tried in order and the first that matches gives the label. An address has the form of a skill folder when it is a path with no `#` that names a folder holding `SKILL.md` in F', and the form of a part when it is `.` or a path with no `#` that names a folder holding `AGENTS.md` in F'; in case (b) the reference has neither form unless its path names such a folder.

|Dark reference|Label|
|---|---|
|a `Follows:` line; a plain link to an address that a `Follows:` line of the same source names|`follows`|
|a plain link, from a way of working or a tool section, whose address has the form of a skill folder|`hands-to`|
|a plain link, from a way of working or a tool section, whose address has the form of a part or the form `<part>#<slug>`; a plain link from any other source|`mentions`|
|any other plain link from a way of working or a tool section|`cites`|

The edge line carries the label and the cause.

**Damaged.** A file is **damaged** by c, the error finding of a unit that is out, when it is out by c, lies at or below an entry or a package that is out by c, or holds a unit that is out by c.

**Feeds.** A reference **feeds** `uses(x)` when 3.6 puts its target in `uses`: a `Follows:` line, a `cites` link, a `Script:` line, in the text of x or of a thing already in the closure. A `hands-to` link and a `mentions` link feed nothing.

**Gaps.** For x a way of working (followed only or not) or a part, `gap(x, c)` holds if one of these holds:

|Gap rule|Name|Condition|
|---|---|---|
|G1|place|the face of a part of `chain(x)` is damaged by c|
|G2|adoption|a part of `chain(x)` has an `Adopts:` line that names a rule or a part whose face is damaged by c, or that is dark by c|
|G3|use|the file of x is damaged by c; or a reference that feeds `uses(x)` names a thing in a file damaged by c, or is dark by c; or a file of a code closure in `uses(x)` is damaged by c|
|G4|name|an entry is out by c, it stands in a folder d, and its name is one that a repair by rename turns into a face or a skill file of d. That is: it is `AGENTS.md` or `SKILL.md` once trailing full stops and spaces are removed (the exact name included: a link, an unreadable file, or one of two names equal after the fold); or the rule of E105 refuses it with the stem `agent` or `skill` (3.1, Names); or it is a short form of one of the two names listed in `suite/names-refused.tsv`. Then every x at or below d|

<!-- example: 3.2 Gaps -->
*Example:* the vector `n:short-form-agents-1-md` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- desk/AGENTS.md
# Desk

## Rules

### Greet

Answer within a day.
-- desk/AGENTS~1.MD
# Note
-- facts: the finding, out, gap and state lines
["finding","E105","desk/AGENTS~1.MD",""]
["finding","E106","desk/AGENTS~1.MD",""]
["gap","desk",4,"E105","desk/AGENTS~1.MD","shown"]
["out","entry","desk/AGENTS~1.MD","E105","desk/AGENTS~1.MD"]
["out","entry","desk/AGENTS~1.MD","E106","desk/AGENTS~1.MD"]
["state","partial",2,1]
```
<!-- end of the example -->

Here `chain(x)` is the list of parts from the root of x to the part of x (3.6). A near miss of `examples.md` or of `INDEX.md` gives no gap: neither file is a text of a need. A `hands-to` or `mentions` target in a damaged file gives no gap: its `ref` and `edge` lines carry the cause. x is **sound** if it has no gap. A tool has the gaps of the way of working whose skill file declares it.

**Withheld.** The **withheld list** is written here and nowhere else: an entry out by E101, E102, E103, E115 or E116. A gap of x by c is **withheld** iff c puts a unit `package` out (by any gap rule, G3 included), or c puts an entry of the withheld list out and the gap holds by G1, G2 or G4. Every other gap is **shown**. The last column of the `gap` line says which (3.7).

**Out, gaps and the state, in the facts.**

|Relation|Columns|
|---|---|
|`out`|kind of unit, address of the unit, code, place|
|`gap`|way of working or part, the number of the gap rule (1 to 4), code, place, `shown` or `withheld`|
|`provisional`|`delivered`, x, rule, how; or `uses`, x, thing|
|`free`|path, first line, last line, `text` or `comment`|
|`state`|`["state","valid",...]`; `["state","partial",<error findings>,<things with a gap>]`; `["state","none",<code>]`|

<!-- example: 3.2 A state that is invalid in stage 4 -->
*Example:* the vector `rc1:meta-14-stage4-invalid-keeps-meta` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (18 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","E313",".#a",""]
["finding","E313",".#b",""]
["gap",".",1,"E313",".#a","shown"]
["gap",".",1,"E313",".#b","shown"]
["out","item",".#a","E313",".#a"]
["out","item",".#b","E313",".#b"]
["state","partial",2,1]
```
<!-- end of the example -->

A state is **valid** if it has no error finding, **partial** if it has one and none of unit `root`, and **none** if a finding of unit `root` stands. The delivery lines (`candidate`, `delivered`, `replaced`, `uses`, `need`) are written for a sound x that is a delivery target (3.6), and for no other.

**Provisional lines.** For a delivery target x that has a gap and is not itself out, M writes what the clauses of 3.6 give on the things that are not out, under five conventions: a rule that is out is no candidate; a dark `Applies to:` reference holds for nothing; a dark `Replaces:` reference replaces nothing; an `Adopts:` line that is out or names something dark adopts nothing; a dark `Follows:` line follows nothing. The closure of `uses` stops at a thing that is out. The results are `provisional` lines, and x has no `delivered`, `uses` or `need` line. The `provisional` lines of form `uses` name every thing of that closure.

**The property of reach.**

> **T12.** Let x be sound in S. Let S' differ from S in two ways only: (i) the bytes of files that are damaged in S, and which files exist at or below an entry or a package that is out in S; (ii) an entry that is out in S is removed, or renamed within its folder, and takes the name `AGENTS.md` or `SKILL.md` only if G4 held by it in S. If x is sound in S', then M(S) and M(S') hold the same `candidate`, `delivered`, `replaced`, `uses` and `need` lines whose way of working or part is x.

<!-- example: 3.2 The property of reach -->
*Example:* the vector `q:t13-E300` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (24 lines, in the suite)
-- kitchen/AGENTS.md (8 lines, in the suite)
-- prices.md (16 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","E300","AGENTS.md:11",""]
["state","partial",1,0]
```
<!-- end of the example -->

Corollary: no byte of a damaged file is in the text of a member of `need(x)`. `ref`, `field` and `object` lines carry line numbers and are outside the conclusion. For x with a gap the claim is weaker: every `provisional` line is a line the clauses give on the things that are not out.

> **T13.** An error that puts nothing out, and a notice, give no `out` line and no `gap` line.
>
> **T14.** Adding a file that is out changes no delivery line of any x that is sound before and after.

**Notices on a partial state.** A notice speaks only of what is defined.

- N401 is raised only for a record whose way of working is sound. For a record whose way of working has a gap, N401 is replaced by N418 "record not checked: <cause>", whose argument is the code and the place of the first gap. When the way of working is itself out, the `Record:` value is dark, the record is not out, and N418 carries the cause of the dark reference.
- N402 and N404 are raised only if no way of working or part in their domain has a gap.
- N405 is raised only when no instruction file of the state is damaged, since a `Follows:` line may stand in any of them.
- N419 is raised only when its target is not out, and N421 only when neither its way of working nor its source is out.
- The notices that read one item, one line or one name alone (N407 to N414, N420) are raised always. The view notices N415 and N416 follow 3.9.

### 3.3 Identity: fold, key, slug, reserved words

**The table is cumulative and says which class it means.** The suite holds `chars.txt`, with lines `<first>..<last> <class> <age>`. Its **base table** gives, for every code point assigned in the freeze version, its class in that version and its Age: **L** (general category L), **M** (M), **N** (N), **I** (Cc, Cf, Zl, Zp: invisible), **S** (general category S: symbols), **O** (every other assigned character). The surrogates, which cannot occur in UTF-8, have no line. The **freeze version** is the newest version of Unicode published when this edition is frozen. An **annex** gives, for each code point it adds, its class in the version that assigns it. An annex adds lines and changes none. A script of the suite produces it from the Unicode Character Database, and it is published within 90 days of each version of Unicode. An annex is no new edition of the format and no file of the suite: it is published beside the suite, and by T15 a reader that reads with an annex conforms to the edition.

<!-- example: 3.3 The table is cumulative and says which class it means -->
*Example:* the vector `u:name-file-u088f` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- docs/a࢏b.md
# Note
-- facts: the finding, out, gap and state lines
["state","valid"]
```
<!-- end of the example -->

**A reader normalises with the suite's tables, or with its runtime's at their version.** The suite holds `decomp.txt` (canonical and compatibility decompositions), `ccc.txt` (canonical combining classes) and `compose.txt` (composition pairs and exclusions), each with an age column, beside `chars.txt`, `casefold.txt` (full case folding with no locale: a code point and the code points it folds to; a code point with no line folds to itself) and `ignorable.txt` (the reserved code points that Unicode lists as default-ignorable). No file name carries a version: the version of a table is the greatest age in it and is written in the `MANIFEST`. Every reader carries a normaliser over these tables: the test for normalisation form C, NFC and NFKC are computed from `decomp.txt`, `ccc.txt` and `compose.txt` by the algorithms of Unicode Standard Annex 15. A reader may compute them with the normaliser of its runtime instead, only while the runtime's Unicode version is the version of these tables (the greatest age, written in the `MANIFEST`): at one version the two give the same result for every character. A runtime of another version normalises some characters otherwise, so the reader then uses its own normaliser over the tables.

<!-- example: 3.3 A reader normalises with the suite's tables, never with its runtime's -->
*Example:* the vector `u:nfc-decomposed-face-description` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.

The café opens at seven.
-- facts: the finding, out, gap and state lines
["finding","E109","AGENTS.md",""]
["gap",".",1,"E109","AGENTS.md","shown"]
["out","file","AGENTS.md","E109","AGENTS.md"]
["state","partial",1,1]
```
<!-- end of the example -->

**The facts name the table they needed.** The `base` line is `["base","2.0",<v(S)>,<u(S)>]`. v(S) is the greatest age among the characters of S that the reader's table holds, as a version (`16.0.0`); a state with no such character, the empty state among them, needs no version, and v(S) is then the smallest age of the table (`1.1.0`), which every table holds. u(S) is the number of characters of S that the table does not hold, as a whole number. The characters of S are those of the names of the files of F' and of the text of each `.md` file, a view included when its bytes are UTF-8; a reserved code point that `ignorable.txt` lists is held there. A reader states its table in its claim (3.10).

<!-- example: 3.3 The facts name the table they needed -->
*Example:* the vector `u:base-age-6-3-0` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- notes.md
# Notes

Write ؜ on the card.
-- facts: the finding, out, gap and state lines
["finding","N409","notes.md:3","U+061C"]
["state","valid"]
```
<!-- end of the example -->

**Class U.** A character the reader's table does not hold has class **U**. What it raises is decided by place (3.2, The unit of a code, by place, clause 2): E115 where a text binds or names; N409 in carried text; nothing in a file of class `view`. For the lexical pass and for `key`, a character of class U is a character of class O. A heading or a field line of an item, or a row of a table, that holds one has no slug and no value: its item is out by E115. A reserved code point that `ignorable.txt` lists is treated as a character of class I wherever it stands: E111 in a text, E103 in a name. The message of E115 says that the character is not in the newest version of Unicode the reader knows, and that the repair is a newer reader or the removal of the character.

**One escape.** If Unicode reclassifies an assigned character as invisible, the editor may move it to class I. That changes facts, so it is a new edition of the format and never an annex.

> **T15.** If every character of S is in table C, then for every table C' made of C and annexes, M under C' equals M under C.

u(S) on the `base` line is how a caller sees a state that a newer table may read otherwise.

**The three functions.**

- **fold(s)** = NFKC(casefold(NFKC(s))).
- **key(s)** = fold(s) with every character removed whose class is not L, M or N.
- **slug(s)** = the maximal runs of characters of class L, M or N in fold(s), joined by one `-`.

| Text | key | slug |
|---|---|---|
| `When a "group" books (10+)!` | `whenagroupbooks10` | `when-a-group-books-10` |
| `Über 16 Jahre: Straße` | `über16jahrestrasse` | `über-16-jahre-strasse` |
| `When ½ price` | `when12price` | `when-1-2-price` |
| `When x²` | `whenx2` | `when-x2` |
| `東京 の rule` | `東京のrule` | `東京-の-rule` |
| `Ways  of_working` | `waysofworking` | `ways-of-working` |
| `ﬁle №5` | `fileno5` | `file-no5` |
| `???` | (empty) | (empty) |

<!-- example: 3.3 The three functions -->
*Example:* the vector `u:slug-empty` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.

## Rules

### ???

Answer within a day.
-- facts: the finding, out, gap and state lines
["finding","E239","AGENTS.md:6",""]
["gap",".",1,"E239","AGENTS.md:6","shown"]
["out","item","AGENTS.md:### ???","E239","AGENTS.md:6"]
["state","partial",1,1]
```
<!-- end of the example -->

Addresses are compared byte for byte. The key is used only to detect near misses; the slug only to name headings. A joiner allowed in a text (3.1) is of class I, so it is not in a key and it ends a run in a slug: `é`, joiner, `é` has the slug `é-é`.

**Reserved words exist in four languages.** `suite/words.tsv` gives each reserved word with its forms in English, French, German and Italian. A form is matched after the fold, and with any spaces or no-break spaces between its last word and its colon removed; the colon is U+003A, matched before the fold, so `Quand :` is read as `Quand:` and `use when:` as `Use when:`. A reader writes the canonical English word in the facts, so facts, addresses and digests of fields do not depend on the language; the text digest of a thing covers its lines as written. One form carries data: `Views:`, whose spelling gives the language of the pages (3.9). A form is reserved in every folder, whatever its language, and a file may mix languages. Each row has a class, `delivery` or `annotating`, which says what a field line of that word costs when it is not read (3.4, What a field line that is not read costs); E220 names the languages of the form it met, so a sentence of one language that starts with a reserved word of another is told as such.

|Canonical (English)|French|
|---|---|
|`## Rules`|`## Règles`|
|`## Ways of working`|`## Façons de travailler`|
|`## Tool: <name>`|`## Outil: <nom>`|
|`Views:` (in the value of `BASE:`)|`Vues:`|
|`Adopts:`|`Adopte:`|
|`Mounts:`|`Monte:`|
|`Ignore:`|`Ignore:`|
|`Meta:`|`Méta:`|
|`Applies to:`|`S'applique à:`|
|`Replaces:`|`Remplace:`|
|`May be replaced.`|`Peut être remplacée.`|
|`Due:`|`Échéance:`|
|`Use when:`|`Quand:`|
|`(followed only)`|`(suivie seulement)`|
|`Follows:`|`Suit:`|
|`Names:`|`Autre nom:`|
|`Table:`|`Table:`|
|`Ranges:`|`Plages:`|
|`Decides:`|`Décide:`|
|`Record:`|`Enregistrement:`|
|`Script:`|`Script:`|
|`Connector:`|`Connecteur:`|
|`Input:`|`Entrée:`|
|`Effect:`|`Effet:`|

<!-- example: 3.3 Reserved words exist in four languages -->
*Example:* the vector `w:spelling-accent-left-out` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.

## Rules

### Greet
Echeance: 2027-01-31
Answer within a day.
-- facts: the finding, out, gap and state lines
["finding","N412","AGENTS.md:7","item field"]
["state","valid"]
```
<!-- end of the example -->

The table is an index of `words.tsv`, which has 24 rows and holds the German and Italian forms beside these. `BASE:` is a name and has one form. The words inside a value with a closed grammar (the parentheticals of `Effect:`, the types of `Input:`, `sha256:`) have one form, the English one. Each row carries a column `reviewed`, and the first line of the file says who reviewed the forms. A word in no row is text (N412 when it has the shape of a field line, 3.4), never a fault. A table in which one folded form stands in two rows, or in which two languages share one form of `Views:`, fails a release test. Wherever this text names a reserved word in English, it means every form of its row.

### 3.4 The grammar of each file

**The Markdown subset.** BASE reads five constructs of Markdown: the heading, the fenced code block, the comment, the code span and the inline link. Each is defined here in full, and each is a restriction of the construct of the same name in CommonMark 0.31.2: on a file with no error, what BASE reads as a heading, a fenced code block, a code span or an inline link is one in CommonMark too, with the divergences listed at the end of this clause.

<!-- example: 3.4 The Markdown subset -->
*Example:* the vector `s9:bd-heading-like-1-space` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- n.md
# N

 # a
-- facts: the finding, out, gap and state lines
["finding","N414","n.md:3","refused markdown"]
["state","valid"]
```
<!-- end of the example -->

**The lexical pass** goes over the lines of a file, from a first line given by the caller (after a header, if any). Each line becomes **live** or **inert**. It is one pass from the first line to the last: every line is live until the pass makes it inert, and a fence or a comment opens only on a line that is live when the pass reaches it. No line has the form of both openers, so the two tests below are tried at each such line in either order. What opens first therefore wins, and what stands inside it opens and closes nothing: a line of fence form inside a comment is a line of the comment (in an information file `<!--`, three backticks, `-->` is one closed comment and no fence); a `<!--` or a `-->` on a line of a fence is code; the line that closes a comment is inert as a whole, so backticks after its `-->` open nothing; a `-->` on a live line with no comment open means nothing. The line that opens a fence may hold `<!--` after its run, and the line that opens a comment may hold backticks or tildes: each is the opener it is and nothing more. The pass reads no backslash and no code span: `\<!--` at the start of a line starts with a backslash and opens no comment. A line of a header is no line of the pass and opens nothing.

1. **Fence.** A live line of the form: 0 to 3 spaces, then 3 or more backticks or 3 or more tildes, then anything (for backticks: anything with no backtick) opens a fence. It is closed by the next line of the form: 0 to 3 spaces, at least as many of the same character, then only spaces and tabs. The count of the opening line is its whole run: every backtick or tilde that follows the first without a break, so after a run of tildes "anything" starts at a character that is no tilde. The opening line, the closing line and all lines between are inert. A fence that is never closed is an error (E201) and makes inert everything to the end.

   <!-- example: 3.4 Fence -->
   *Example:* the vector `b10b:063-17-three-backticks-never-closed` of the suite, its files, and the lines of its facts that say what it holds.

   ````text
   -- AGENTS.md
   # T
   BASE: 2.0.

   ```
   -- facts: the finding, out, gap and state lines
   ["finding","E201","AGENTS.md:4",""]
   ["gap",".",1,"E201","AGENTS.md:4","shown"]
   ["out","file","AGENTS.md","E201","AGENTS.md:4"]
   ["state","partial",1,1]
   ````
   <!-- end of the example -->
2. **Comment.** A live line that starts, after 0 to 3 spaces, with `<!--` opens a comment, which ends with the first line that holds `-->` after that opening (the same line counts). The search for `-->` starts at the character after the four characters `<!--`, so `<!-->` and `<!--->` do not close themselves. Those lines are inert. A comment never closed is an error (E202, at its first line), and makes inert everything to the end. A closed comment is a **whole-line comment** when its last line ends with `-->` (trailing spaces and tabs aside). In an instruction file and an examples file a whole-line comment is not read: its lines are in no text digest of a thing, and it gives a `free` line of kind `comment` (3.7) and notice N410 at its first line, except when it belongs to an SPDX header ("An SPDX header", below), which gives the `free` line and no notice. Any other closed comment, and a live line that holds `<!--` anywhere (on a heading line, inside a code span, in a cell of a table and after a backslash too: the four characters are looked for as written), is an error (E203) when it stands in the lines of an item of an instruction file or of an examples file, and raises nothing in carried text. In an information file every comment is inert and allowed.

   <!-- example: 3.4 Comment -->
   *Example:* the vector `b6:a01` of the suite, its files, and the lines of its facts that say what it holds.

   ```text
   -- AGENTS.md
   <!-- c -->
   # Hut
   BASE: 2.0.
   -- facts: the finding, out, gap and state lines
   ["finding","N410","AGENTS.md:1",""]
   ["state","valid"]
   ```
   <!-- end of the example -->
3. Then for each live line, in order; a line that is a heading gets the heading test alone, and a line that is none gets every other test below, each on its own, so one line can raise two of them. The tests of a line's form (heading, heading-like line, underline, reference definition, and further down field line, table row and example line) read the characters of the line as written: a backslash is a character like any other for them, with the one exception of `\|` in a table row, and only the inline scan and the would-be links read an escape. So `\- Replaces: y` is tested for a token out of place like `- Replaces: y`, `\> ## x` is no heading-like line, and `\| a | b |` is no row.
   - **Heading.** 1 to 6 `#` at the start of the line, followed by the end of the line or by a space or a tab. The title is found from the rest in this order: the spaces and tabs at its two ends are trimmed; then a closing run of `#` is removed if it is all that is left or if it stands after a space or a tab; then the spaces and tabs at the two ends are trimmed again. So trailing spaces and tabs are trimmed before the closing run is looked for: `## Rules ## ` with a space at its end has the title `Rules`, and `## Rules##` has the title `Rules##`. An empty title is an error (E206) and nothing else: the line is no heading, opens nothing, and by F2 every later test treats it as a blank line. Otherwise the line is a heading with a level, a title and a slug. An empty slug is an error (E239); the line stays a heading for everything that follows: in a face it is a section or an item and every check of that place is made on it (E240); in an information file it opens no passage, as clause 2 there says, so a field line under it is carried text with N412. A slug that is not empty and that an earlier heading of the same file has, of whatever level, is an error (E260, at the later heading) when both headings open items of an instruction file, and it puts out every item whose heading has that slug; a heading of the carried text of a face that shares a slug raises N414 (`doubled heading`) and has no address; in an information file the clause "Two headings of an information file with one address" of 3.2 decides (N414 `doubled heading`, or E260 in stratum 3a), and so it does for two headings of the body of a skill file that are no tool heading: such headings are passages of the way of working, as a processor shows them, and an address that no reference names harms nothing. A tool heading that shares a slug with an earlier heading of its skill file, or that a later heading shares, is E260 on the item of the later one: a tool's address would be shared. A heading inside an item of a face (level 4 or deeper) is a line of its text: it has no address, so it shares and takes no slug. Two headings with an empty slug are E239 each and never E260. In an instruction file one more thing is checked on a heading line in this stage: a reserved token in the title (E224; see "Tokens in a heading" below). Nothing else is checked on a heading line in stage 2, and the inline scan does not run on it; a link in a heading is therefore no reference, and in an instruction file it is a would-be link (N426, below).

     <!-- example: 3.4 Heading -->
     *Example:* the vector `b6:a05` of the suite, its files, and the lines of its facts that say what it holds.

     ```text
     -- AGENTS.md
     # 
     -- facts: the finding, out, gap and state lines
     ["finding","E206","AGENTS.md:1",""]
     ["finding","E230","AGENTS.md",""]
     ["gap",".",1,"E230","AGENTS.md","shown"]
     ["out","file","AGENTS.md","E230","AGENTS.md"]
     ["state","partial",2,1]
     ```
     <!-- end of the example -->
   - **Heading-like line** (E204). In an information file: 1 to 3 spaces, then 1 to 6 `#`, then the end of the line, a space or a tab. In an instruction file the test is wider. Take the line; remove leading spaces and tabs; then remove, as often as one is there, a quote mark (`>` and the spaces and tabs after it) or a list mark (`-`, `*` or `+`, or digits followed by `.` or `)`, in each case followed by at least one space or tab, and every space and tab after the mark goes with it). The quote mark needs no space after it (`>###x` loses its `>`); the list marks need one; the digits of a list mark are ASCII (F5). If a character remains, and the NFKC form of that first character starts with `#`, and the line is not of the form of a heading (the first sentence of "Heading" above), the line is an error, with one exemption: the character after that first one exists, is not a space or a tab, and its NFKC form does not start with `#`. That is one single number sign glued to a word: `#1 priority`, `#urgent`, `- #3 on the list`. So `###When`, `##Rules`, a heading after one space, four spaces or a tab, `- ### When`, `> ### When`, `> # Dear guest`, a heading written with full-width number signs and a line of seven `#` are all E204; `#214 changed this` is text. A title of level 1 that lost its space (`#Hut`) is E230 in a face; in a skill file the title is optional and carries nothing. A person who means a line of text that starts with `#` and a space writes a backslash before it. A heading starts in the first column, with `#`, and a space follows.

     <!-- example: 3.4 Heading-like line -->
     *Example:* the vector `b4:u24-b-title-indented` of the suite, its files, and the lines of its facts that say what it holds.

     ```text
     -- AGENTS.md
      # Hut
     BASE: 2.0.
     -- facts: the finding, out, gap and state lines
     ["finding","E204","AGENTS.md:1",""]
     ["finding","E230","AGENTS.md","1"]
     ["gap",".",1,"E230","AGENTS.md","shown"]
     ["out","file","AGENTS.md","E230","AGENTS.md"]
     ["state","partial",2,1]
     ```
     <!-- end of the example -->
   - **Underline** (E205). A line of 0 to 3 spaces and then one or more `=` only, or one or more `-` only (with trailing spaces or tabs), is an error if the line directly above it is live, is not blank, is not of the form of a heading and is not such a line itself. In Markdown such a pair is a heading written with an underline, which this format does not read: a rule written that way would be lost in silence, so the pair is refused, in every kind of file that has a lexical pass, information files included. A person who means a horizontal rule puts a blank line above it (then the line is text, and nothing is raised); a person who means a heading writes `## Title`. Headings are written with `#` only. A line of a header is not live, so the first line of a body is never such an underline. The line above may be any live line that the sentence does not exclude: a field line, a row of a table, a list item. An inert line above (the last line of a comment or of a fence) raises nothing. A mark before the run makes another form: `- ---` is a list item and no underline.

     <!-- example: 3.4 Underline -->
     *Example:* the vector `b10b:265-48-an-underline-under-a-field-line` of the suite, its files, and the lines of its facts that say what it holds.

     ```text
     -- AGENTS.md
     # T
     BASE: 2.0.
     ---
     -- facts: the finding, out, gap and state lines
     ["finding","N414","AGENTS.md:3","refused markdown"]
     ["state","valid"]
     ```
     <!-- end of the example -->
   - **Reference definition** (E207, N428). 0 to 3 spaces, then `[`, one or more characters other than `]`, then `]:`. `[]:` is not one. A definition whose label starts with `^` is a footnote, `[^1]: text`: an error (E207), because a processor that reads footnotes (GFM) shows the note at the end of the file, out of the item that holds it, while CommonMark shows the line as text; the person cannot know which a reader of the file sees. Any other definition is a link by reference, `[p]: prices.md`: every processor shows the links that use it and hides the line, and BASE reads neither as a link, so the line is text with notice N428, and the item stays in force. The notice says what BASE does not follow: a link written in full, `[text](destination)`, is a reference; a link through a definition is not.

     <!-- example: 3.4 Reference definition -->
     *Example:* the vector `b10b:235-41-a-reference-definition-after-three-space` of the suite, its files, and the lines of its facts that say what it holds.

     ```text
     -- AGENTS.md
     # T
     BASE: 2.0.
     -- a.md
        [a]: b
     -- facts: the finding, out, gap and state lines
     ["finding","N428","a.md:1",""]
     ["state","valid"]
     ```
     <!-- end of the example -->
   - **Inline scan**, left to right. A backslash followed by an ASCII punctuation character skips both. A run of n backticks opens a **code span** if a later run of exactly n backticks exists on the line; the span ends there and its content is not scanned. The **content** of a code span is the text between the two runs, and its **trimmed content** is the content with the spaces (U+0020, not tabs) at its two ends removed. The run is counted from where the scan stands, so a backtick directly after an escaped backtick opens a run (in `` \``a` `` the span is `a`); the closing run is looked for with no regard to backslashes. The scan has one position and what it meets first wins: a code span that opens in the text of a link and closes after the `](` holds that `](` in its content, and no link is read there; after a link that was read the scan goes on behind its `)`, so a backtick, a `)` or a `](` inside its title belongs to the title and opens nothing. A `]` directly followed by `(` starts a **link destination**: either `<`, characters other than `<` and `>`, `>`; or one or more characters other than space, tab, `<` and `>`, in which every `(` is closed by a later `)`, ending before the first `)` that closes none (balanced parentheses, as CommonMark reads them: `[huts](https://example.org/wiki/Hut_(building))` is one link); then optionally a **link title**: one or more spaces or tabs, `"`, zero or more characters other than `"`, `"` (no escape is read inside it, and the title is not kept); then optional spaces or tabs; then `)`. Anything else after `](` is an error (E208), and the scan goes on after the `](`. The destination is **percent-decoded**: each `%` followed by two hexadecimal digits (of either case) is replaced by the byte they write, and a `%` not followed by two such digits stays as it is; the bytes are then read as UTF-8. If the result is empty, is not UTF-8 or is not in form C, that is an error (E208). Annex A gives the same form in ABNF (`link-tail`). This sentence and the one before it are the whole of E208: a `](` on a live line that is no heading, outside a code span, that is not followed by a well-formed destination. It is raised in stage 2, in every kind of file that is scanned, and nowhere else in this text.

     <!-- example: 3.4 Inline scan -->
     *Example:* the vector `b6:a07` of the suite, its files, and the lines of its facts that say what it holds.

     ```text
     -- AGENTS.md
     # A
     # B
     [a](b c)
     -- facts: the finding, out, gap and state lines
     ["finding","E208","AGENTS.md:3",""]
     ["finding","E230","AGENTS.md","2"]
     ["gap",".",1,"E230","AGENTS.md","shown"]
     ["out","file","AGENTS.md","E230","AGENTS.md"]
     ["state","partial",2,1]
     ```
     <!-- end of the example -->

<!-- example: 3.4 The lexical pass -->
*Example:* the vector `s11:lex-fence-never-closed-holds-a-comment-opener` of the suite, its files, and the lines of its facts that say what it holds.

````text
-- AGENTS.md
# Hut
BASE: 2.0.
-- n.md
```
<!--
x
-- facts: the finding, out, gap and state lines
["finding","E201","n.md:1",""]
["out","file","n.md","E201","n.md:1"]
["state","partial",1,0]
````
<!-- end of the example -->

**HTML inside an item** (E212; this clause is the whole of E212). Inside the lines of an item of an instruction file, a table or a record, a live line that, read alone, meets a start condition 1 to 7 of a CommonMark 0.31.2 HTML block, other than a comment ruled by the lexical pass, is an error (E212). For start conditions 1 to 5 the line that meets the end condition raises it too, for the item it stands in. In carried text such a line raises N414 (`html block`).

**In carried text** (3.2, Carried text) the tests of this clause that would refuse a line give a notice in place of the error: E204 to E208 give N414 (`refused markdown`); a link by reference definition has its N428 there too; a heading with an empty slug (E239) gives N414 (`no slug`); E109, E111 and E115 follow 3.2 (The unit of a code, by place, clauses 1 and 2); a refused reference (E209, E300, E302, E305, E306, E310) gives N408; N425, N426 and N427 are notices wherever they stand. E201 and E202, which make every line to the end inert, stay errors of unit `file`.

**Would-be links** (N426, stage 3), in an instruction file (3.1) only. This clause is the whole of N426. A would-be link is text with the shape of a link that the inline scan does not read as one. A Markdown processor shows it as text or as code, with the meaning the person wrote, and BASE follows none of it, so it is a notice and puts nothing out. It is noticed only if it names something that exists, so the test is exact and has no threshold. For each line of the file after its header, a list of **would-be destinations** is taken, each of the kind *reference* or *label*, by these five steps.

1. **Lines not searched.** A line of a comment gives nothing: a comment is no text that a model is given as a link. Every other line is searched; the opening and the closing line of a fence are lines of a fence.
2. **Starting points.** A **starting point** is a position of the line. On a heading line and on a line of a fence, every position of the line is a starting point: backslashes and backticks mean nothing there. Any other live line is read from left to right, and at each position the first of these that applies is done:
   - (i) **An escape**: a backslash directly before an ASCII punctuation character. Neither position is a starting point, with one exception: if the character is `]`, form (a) alone is tried at it. Reading goes on after the character. So `[Tone\](#tone)` gives the reference `#tone`, and `\<a/b>` gives nothing.
   - (ii) **A code span**: an opening run of backticks and the next run of the same length, as in the inline scan. None of its positions, backticks included, is a starting point of the line; its content is handled by step 4. Reading goes on after the closing run. A run of backticks with no closing run is no code span; reading goes on after the run.
   - (iii) **A link that the inline scan read**: a `]` directly followed by `(` and a well-formed destination up to its `)`. No position from that `]` to that `)` is a starting point. One thing is tried at the `)`: if `[`, characters other than `]`, `]` follow it directly, they are a label, unless they are themselves the text of a link (directly followed by `(` and a well-formed destination up to its `)`). Reading goes on after the `)`. Two links with nothing between them are therefore two links and nothing else.
   - (iv) Otherwise the position is a starting point, and reading goes on at the next position.

   A `]` directly followed by `(` that is no well-formed link is not a case of this step: it is E208 at stage 2, and a line with E208 is searched by this clause like any other.
3. **Forms.** At each starting point each of four forms is tried, and each form that matches there gives one destination. A form reads the line as written from its starting point, with no regard to anything else, step 2 included, so two forms may overlap and one starting point may give several destinations. The forms: (a) `]`, optional spaces or tabs, `(`, an optional `<`, then one or more characters other than space, tab, `(`, `)`, `<`, `>`, as many as there are: those characters are a reference; (b) `]` or `)` directly followed by `[`, one or more characters other than `]`, `]`: those characters are a label; (c) `]` directly followed by `{`, one or more characters other than `{` and `}`, `}`: a reference; (d) `<`, one or more characters other than space, tab, `<`, `>`, then `>`, if they hold a `/` or a `#`: a reference.
4. **The content of a code span** of step 2 (ii) is searched apart, as a line of its own where every position is a starting point, by step 3; and the trimmed content (the inline scan defines it) is a reference if it holds a `#` and no space or tab.
5. **The result.** A would-be reference is taken as written and is not percent-decoded. The line has N426 if at least one destination of its list names something, so the order of the list and a destination found twice change nothing; its argument is the first destination of the list that names something, as written.

<!-- example: 3.4 Would-be links -->
*Example:* the vector `b6:k29` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.

[a\](p.md)
-- p.md
# P
-- facts: the finding, out, gap and state lines
["finding","N426","AGENTS.md:4","p.md"]
["state","valid"]
```
<!-- end of the example -->

Two consequences of the steps. The text of a link, the characters before its `]`, is searched like the rest of the line: `[see <forms.md#key> here](forms.md)` gives the reference `forms.md#key`. And the exception for a label that is itself the text of a link is made at the `)` of a read link only (step 2 (iii)): in `[a][tone](prices.md)` the first `]` is a starting point by (iv), form (b) reads the label `tone` there, and the line has N426 if the file has a heading `Tone`.

A reference **names something** if the resolver of 3.5, called as for a link of that file, returns an address: a text with a scheme or a leading `/` names nothing, and a reference that resolves and would then be refused for leaving a package (E324) does name something. A label names something if it does so as a reference, or if its slug is not empty and `#` followed by that slug does. A line with at least one would-be destination that names something has N426, once.

So `[Tone] (#tone)`, `(Tone)[#tone]`, `[Tone][tone]` where the file has a heading `Tone`, `[the register]{../forms.md#key}`, `<../forms.md#key>`, `` `../forms.md#key` ``, `` `[Tone](#tone)` ``, `[Tone\](#tone)`, a real link inside a fence and a link in a heading have N426. `rows[0][1]`, `See the note [1] (page 3)`, `Usage: quote [--total] (nights)` and a checklist are not, **as long as what stands in the second pair of brackets names nothing**. The test looks at what is named and not at what was meant, so the same shapes have N426 when the name exists: `see [1] (logo.png)` beside a file `logo.png`; `[x][Hut]` and `f(x)[tone]` in a file that has a heading `Hut` or `Tone`. The repair is one of two: write the link, or separate the two brackets (a word between them, or a backslash before the second `[`). Two links with nothing between them, `[A](forms.md)[Tone](#tone)`, are two links. **To show link syntax in an instruction file**, write the sample in a code span or a fence with a destination that names nothing, such as `[label](path-to-the-file)`: the test passes it, and it stays unread as a reference. A reference by label to a heading of another file (`[Key][key]` where `key` is a heading of `forms.md`) names nothing by this test and stays silent; N404, N405 and N419 are then the trace (3.6).

**Paths in code spans** (N425, stage 3). A link is a reference from the place where it stands. A code span is not a reference. The test is made on every code span that the inline scan finds in **instruction files (`face` and `skill`) and `examples` files**; information `.md` files (such as `README.md` or `docs/*.md`), headers, heading lines, inert lines and files not ending in `.md` have no such test, so technical documentation may quote code paths like `` `src/api/auth.ts` `` freely, while in every instruction file a path written as code is said, so that `uses(w)` and delivery never drop a source in silence. The test takes the trimmed content of the span (the inline scan defines it). If that content has a `/`, no space and no tab, no scheme and does not start with `/`, it is read as a path from the folder of its file: the segments are cut at `/`; an empty segment and `.` are skipped (so trailing and doubled slashes do not matter); if any raw segment is a dot name other than `.` or `..` (such as `.x/../prices.md`), the span names nothing and has no N425; `..` goes up, and the test ends with no error if it would go above the root. If the resulting path is not the root, and it is the path of a file of F, or of a folder that holds a file named `AGENTS.md` or `SKILL.md`, the span has notice N425 (stage 3), whose argument is its trimmed content: a path written as code looks like a reference and is none. A processor shows it as code, with the meaning the person wrote, so nothing goes out; the notice says that BASE delivers nothing of what it names, and that a link would. Those are what a link can name; a plain folder (3.1) in a code span is text, and a code span is the way to mention one, since a link to a plain folder brings no text (N427, 3.5, step 5). A path at or below a dot entry names nothing here (3.1). A code span that is the whole text of a link (`[` before it, `](` after it) is exempt; the test looks at those three characters and at nothing else, so the `[` may be an escaped one.

<!-- example: 3.4 Paths in code spans -->
*Example:* the vector `b9b:346-A10-a-code-span-that-names-a-part` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# R
BASE: 2.0.

See `p/`.
-- p/AGENTS.md
# P
-- facts: the finding, out, gap and state lines
["finding","N425","AGENTS.md:4","p/"]
["state","valid"]
```
<!-- end of the example -->

*Divergences from CommonMark, all on the side of reading more or refusing more*: a heading inside a block quote, a list item or an HTML block is not a heading for BASE if indented or prefixed (E204 covers the indented case); a line of four or more leading spaces is not treated as code, so a link in it is read; `](` with no opening bracket is read as a link; a link whose destination spans two lines, or holds parentheses, is an error. A renderer and BASE can therefore differ only where BASE raised an error or read one reference more.

**Field lines.** The reserved tokens and where each may stand. Each token is a row of `suite/words.tsv` (3.3), and every form of the row is the token.

| Token | Where | What the value says (its form is in the next table, what it may name in 3.5) | How many |
|---|---|---|---|
| `BASE:` | head of a face | the version of the format, and the view if any | one |
| `Adopts:` | head | a part or a rule to adopt | lines repeat |
| `Mounts:` | head | a package and the digest it is pinned to | lines repeat |
| `Ignore:` | head of the root's face, and of no other face | a name, or a path from the root, that stage 0 takes out of the state (3.1) | lines repeat |
| `Meta:` | head, item of any section, skill file, passage, tool | a key and a value of the author's own, given in a `meta` line of the facts (3.7) | lines repeat |
| `Applies to:` | rule | what the rule is about | lines repeat |
| `Replaces:` | rule | the rule it replaces | lines repeat |
| `May be replaced.` | rule | nothing: the line has no value | one |
| `Due:` | item of any section, skill file, passage | a date, and words about it | lines repeat |
| `Use when:` | item under Ways of working; skill file | when the way of working is the one to open, or the mark (3.6) | one |
| `Follows:` | item under Ways of working; skill file | a way of working whose text this one includes (3.6) | lines repeat |
| `Names:` | item under Ways of working; skill file | one other name of the thing | lines repeat |
| `Table:` | passage | the key columns | one |
| `Ranges:` | passage | the key columns that hold ranges | one |
| `Decides:` | passage | the columns that the keys decide | one |
| `Record:` | passage | a way of working and the digest of its need when the record was made | one |
| `Script:` | tool | a file inside the skill folder | one |
| `Connector:` | tool | a connector of the harness | one |
| `Input:` | tool | the name of an input and its type | lines repeat |
| `Effect:` | tool | the capability and the level of effect of calling the tool | one |

<!-- example: 3.4 Field lines -->
*Example:* the vector `s9:bd-one-line-token-twice` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.

## Rules

### r
May be replaced.
May be replaced.

x
-- facts: the finding, out, gap and state lines
["finding","E221","AGENTS.md:8",""]
["gap",".",1,"E221","AGENTS.md:8","shown"]
["out","item",".#r","E221","AGENTS.md:8"]
["state","partial",1,1]
```
<!-- end of the example -->

A **field line** is a line that is exactly: a form of a token of the table at the start of the line, its colon, at least one space or tab, a value that is not empty, optional trailing spaces or tabs; or a form of the line `May be replaced.` with optional trailing spaces or tabs. A form is matched as 3.3 says (after the fold, spaces before the colon removed). One value per line. The value is the text after the spaces and tabs that follow the colon, without the trailing ones (F4). A token with its colon and no value is no field line: it ends a field block.

**The grammar of each value.** A value outside its grammar is an error (E222), unless another code is named. For a field that annotates (`Due:`, `Meta:`; the class of 3.3) it is notice N429 instead, and the item stays in force (Tokens out of place, What a field line that is not read costs).

| Token | Value, exactly |
|---|---|
| `BASE:` | digits, a full stop, digits, a full stop; then optionally one space, a form of `Views:` (3.3), one space, one or more view names (lower-case ASCII letters, digits and hyphens) joined by a comma and one space, and a full stop. The tests run in this order and the first that fails gives the one code: the form (E222), so a view name that is not made of lower-case letters, digits and hyphens is E222 whatever the version; the version, which is `2.0`, compared as text, so `02.0.` is another version: on the `BASE:` line of the root's face another version is E234 (a reader reads its own version only, and the folder is no folder of this format); on the face of any other part it is E222, unit `item`, and that face declares nothing. Edition 2.0 has one view, `pages-3` (3.9). A value of this form that names another view, or two views, is no fault of the line: it is read as no declaration of a view, with N415 (`unknown view`) at the line (3.9). |
| `Adopts:`, `Applies to:`, `Replaces:`, `Follows:` | a reference: the whole value, spaces included. It is handed to the resolver as it is, so `Applies to: k and r` is a reference to a path with spaces, which names nothing (E302), and not a list. |
| `Mounts:`, `Record:` | a reference of one or more characters other than space and tab, one space, `sha256:`, 64 lower-case hexadecimal digits. Only the space and the tab are excluded: any other character, a no-break space included, belongs to the reference and goes to the resolver (`Record: a` + U+00A0 + `b sha256:...` is E302 in stage 3, not E222). |
| `Due:` | a **date**: `YYYY-MM-DD` that exists in the calendar (four, two and two ASCII digits; the year is 0001 to 9999; the proleptic Gregorian calendar, so `2027-02-29` is refused; this is the one definition of a date, for a cell and for a row address too); then optionally one space and at least one character of any kind, so two spaces before the words are accepted |
| `Use when:`, `Names:`, `Connector:` | any text; for `Use when:` the mark is one value of it (3.6) |
| `Ignore:` | a pattern in one of two forms. A **name**: one or more characters, none of them `/`, the first of them not a full stop (`node_modules`, `dist`). Or a **path from the root**: `/` and a name, one or more times (`/inbox`, `/build/out`), so no segment is empty (no `//`, no `/` at the end) and none is a dot name. Every other character is allowed and stands for itself, a space inside the value and `*` included: a pattern is no glob (3.1, Stage 0, Matching). Two values of these forms are refused: `AGENTS.md` and `/AGENTS.md`, the two patterns that would match the path `AGENTS.md`, so the face that holds the lines is never ignored. The token is allowed in the head of the root's face alone. In the head of any other face an `Ignore:` line is no field line of that place: it ends the field block and is carried text of the description, with N412 (`carried field`). Below a blank line it is carried text too. |
| `Meta:` | a key, a colon, one or more spaces or tabs, and a value of at least one character: `Meta: owner: the front desk`. The key matches `[a-z][a-z0-9-]*` and does not start with `base-`. It ends at the first colon of the value, so what follows may hold colons and commas; it is taken as written (F4), as one text and no list. The same key may stand on several lines, and each line gives one `meta` line of the facts (3.7). **Keys that start with `base-`** are kept for the format wherever an author writes a key, and each place answers in its own clause: in a `Meta:` line such a key is E222, by this row; in the header of a skill file it is E255 (a skill file, clause (h)); in the header of an information file the line is passed over in silence (an information file, step 1), because another tool may have written that header. |
| `Effect:` | one of two forms. **With a capability:** a capability; then optionally one space and a parenthetical; then a colon, one or more spaces or tabs, and a description of at least one character: `Effect: erp.invoice.send (idempotent): sends the invoice to the customer`. **Without:** the parenthetical `(none)` alone, optionally followed by a colon, one or more spaces or tabs and a description: `Effect: (none)` is a whole line. The **capability** is two or more segments joined by full stops, each matching `[a-z][a-z0-9-]*`. The **parenthetical** is one of exactly ten texts, character for character: `(none)`, `(read)`, `(attest)`, `(idempotent)`, `(reversible)`, `(idempotent, reversible)`, `(local)`, `(local, idempotent)`, `(local, reversible)`, `(local, idempotent, reversible)`; or one of the two that hold both marks with the marks in the other order, `(reversible, idempotent)` and `(local, reversible, idempotent)`, which give what `(idempotent, reversible)` and `(local, idempotent, reversible)` give. So `none`, `read` and `attest` stand alone, and the other words stand with `local` first and the two marks after it in either order, joined by a comma and one space. Everything else is E222: a capability of one segment; `()`; `(read, local)`; `(idempotent, local)`; a word twice; a word that is none of the six, the words `external`, `unknown`, `once` and `irreversible` included; no space or two spaces before `(`; a space after `(` or before `)`; a capability with no description. The capability and the parenthetical hold no colon, so the colon that ends them is the first colon of the value, and the description, which is the rest, may hold colons. What each written form gives is the next clause. |

| `Table:`, `Ranges:`, `Decides:` | names cut at commas and trimmed (F4). No value is refused at the field line: the names are tested by the checks (b) and (c) of an information file, step 4. |
| `Script:` | any text in stage 2. What it must be is tested in stage 3 (3.5, the last row of What each use accepts). |
| `Input:` | a name, a comma, one space, a type. The type is `whole number`, `number`, `yes or no`, `date`, `text`, or `one of ` followed by at least one character. The name is everything before the last comma-and-space that is followed by a type to the end of the value, so a name may hold a comma: in `Input: a, b, text` the name is `a, b`. Two spaces after the comma are E222. An empty name (`Input: , text`) is E222. The name is not trimmed: in `Input: n , text` the name is `n` and a space, which is not the column `n` (E278). |

<!-- example: 3.4 The grammar of each value -->
*Example:* the vector `b10h:face:12` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# T
BASE: x
-- facts: the finding, out, gap and state lines
["finding","E222","AGENTS.md:2",""]
["state","none","E222"]
```
<!-- end of the example -->

**The level of a tool.** The value of `Effect:` is read into a capability, a **level** and **marks**. `suite/effects.tsv` holds the eleven written forms, what each gives, and the levels; this table is its index. A parenthetical whose two marks stand in the other order is read as the row that holds them in the order of the table.

|Written|Level|Marks|
|---|---|---|
|`(none)`|`none`||
|`(read)`|`read`||
|`(local)`, `(local, idempotent)`, `(local, reversible)`, `(local, idempotent, reversible)`|`local`|as written|
|`(idempotent)`, `(reversible)`, `(idempotent, reversible)`, no parenthetical|`external`|as written|
|`(attest)`|`attest`||
|no `Effect:` line|`unknown`||

<!-- example: 3.4 The level of a tool -->
*Example:* the vector `e:unknown-connector` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- booking/SKILL.md
---
name: booking
description: Books a room for a guest.
---
# Booking

Take the booking.

## Tool: mail

Connector: mail

Sends the quote.
-- facts: the finding, out, gap and state lines
["finding","N407","booking#tool-mail",""]
["state","valid"]
```
<!-- end of the example -->

`(none)` says that a call computes its result from its inputs and touches nothing. `read`: a call reads outside the place where the tool runs and changes nothing. `local`: a call changes something, and nothing outside the place where the tool runs. `external`: a call changes something outside; with no mark, a second call is a second change and the change cannot be undone. `idempotent`: a second call with the same inputs changes nothing more. `reversible`: what a call changed can be undone. `attest`: a call stands for the statement of a person, and only a person makes it. A tool that writes no capability has the empty capability. **A tool with no `Effect:` line makes no claim:** it has the level `unknown` and raises N407 at its address. The six levels are ordered: `none < read < local < external` is a chain; `attest` is outside the chain; `unknown` is above every level and above `attest`. The level is the author's statement: the format tests the form of the line and gives its value in the facts (3.7). It does not test that a tool does what its line says, and what a program allows for which level is no part of the format.

**The field block** under a heading starts at the first line after the heading that is not blank: blank lines may stand between a heading and its fields. It takes lines while each is a live field line whose token is allowed in that place, and ends at the first other line, a blank line included, so no blank line stands between two fields of one block. Under the title of a face the block is that of the head, and the `BASE:` line stands in it. A token that allows one line and has more is an error at each line after the first (E221, once per such line), and the value of such a line is not tested: it raises no E222 and no E234. A line refused by E221 is still a field line of the block: the block goes on after it, and it does not count as a line of an item (E240), so a rule that holds `May be replaced.` twice and nothing more is E221 at the second line and E240 at its heading.

<!-- example: 3.4 The field zone -->
*Example:* the vector `b6:f19` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE:
-- facts: the finding, out, gap and state lines
["finding","E232","AGENTS.md",""]
["state","none","E232"]
```
<!-- end of the example -->

<!-- example: 3.4 The field block -->
*Example:* the vector `b8s:face-17` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# A
BASE: 2.0.
BASE: x
-- facts: the finding, out, gap and state lines
["finding","E221","AGENTS.md:3",""]
["gap",".",1,"E221","AGENTS.md:3","shown"]
["out","item","AGENTS.md:BASE: x","E221","AGENTS.md:3"]
["state","partial",1,1]
```
<!-- end of the example -->

**The first line of an item's text.** The line after the field block of an item, of a tool or of the title of a skill file, if it is not blank, is the first line of the text: no blank line is needed between the fields and the text. If that line has the shape of a field line (one to four words, a colon, then a space, a tab or the end of the line) and its key, folded, is in no row of `suite/words.tsv`, it raises notice N412 (`item field`): "this line looks like a field and is read as text". So `Applies for: x` written directly under a heading is text with a notice, and the field it was meant to be is not read; a known token that is not allowed in that place is tested by "Tokens out of place", below, and is text when its token is not in the set of that place. In carried text a line with the shape of a known field raises N412 (`carried field`).

**Tokens in a heading** (E224; this clause is the whole of E224). In an instruction file, a heading whose title holds a reserved token followed directly by its colon, at the start of the title or after a space or a tab, or holds `May be replaced.` in the same position, is an error: it is a field line that lost its line break. The tool heading `## Tool: <name>` is not touched by this: `Tool` is no field token. The test is made on the title, after a closing run of `#` is removed, and a token is matched as 3.3 says, with its colon. A tool heading with a token in its title is a tool and E224.

<!-- example: 3.4 Tokens in a heading -->
*Example:* the vector `b9b:396-Q5-E224-stays-when-the-face-stops-at-E230` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
## Use when: x
-- facts: the finding, out, gap and state lines
["finding","E224","AGENTS.md:1",""]
["finding","E230","AGENTS.md","1"]
["gap",".",1,"E230","AGENTS.md","shown"]
["out","file","AGENTS.md","E230","AGENTS.md"]
["state","partial",2,1]
```
<!-- end of the example -->

**Tokens out of place** (E220; this clause is the whole of E220). After a file is read, every live line that is not carried text (3.2), is not a heading and was not taken into a field block is tested against a set of tokens; a line of carried text with the shape of a known field has N412 instead (3.2, The rule of carried text). If the line has a colon, and the text before its first colon is 1 to 40 characters long and has the key of a form of a token of the set (3.3), the line is an error; and where `May be replaced` is in the set, so is a line whose whole text has its key. This second test is made on every line that is tested, with or without a colon: `May be: replaced` and `May be replaced:` are E220. The 40 characters are code points, counted on the line as it stands, from the first column, with leading spaces, list marks and quote marks included; the colon is U+003A and no other (a full-width colon is no colon here). A field token that follows only blank lines under its heading is no token out of place: it starts the field block (The field block, above). The set depends on the place:

| Place | Tokens tested |
|---|---|
| a face; a skill file outside its tool sections | the ten that change delivery, what is ignored, or the `meta` lines: `BASE`, `Adopts`, `Mounts`, `Ignore`, `Applies to`, `Replaces`, `Use when`, `Follows`, `May be replaced`, `Meta` |
| a tool section of a skill file (from the tool heading to the end of the tool) | those ten and `Script`, `Connector`, `Input`, `Effect` |
| a table or a record of an information file, below its field block | `Table`, `Ranges`, `Decides`, `Record`, `Due`, `Meta` |

<!-- example: 3.4 Tokens out of place -->
*Example:* the vector `b9b:256-A1-Due-out-of-place-in-an-information-file` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# R
BASE: 2.0.
-- n.md
Due: 2027-01-01
-- facts: the finding, out, gap and state lines
["finding","N412","n.md:1","carried field"]
["state","valid"]
```
<!-- end of the example -->

In an information file only the lines of a table or a record below its field block are tested; every other line of it is carried text, where a line with the shape of a known field has N412 (`carried field`), `Script:` and `Connector:` under any heading included: a tool written into an information file is a tool that no program calls, and the notice makes it seen.

So `- Replaces: y`, `May be replaced: yes` and a scope line written below the first line of text are errors in the lines of an item, and `applies to: x` under a rule's heading is the field line it looks like (3.3). `Meta` is in all three sets, because a `Meta:` line that stands where no field is read would be lost in silence, with no `meta` line and no finding: a `Meta:` line below the field block of an item, a tool, a table or a record has N429 (below), and in carried text it has N412 (what is said of a whole information file goes into its header, an information file, step 1). A sentence that starts `Input:`, `Effect:`, `Names:` or `Due:` in the text of a rule or a way of working is text: these are ordinary first words of a sentence, and no delivery depends on them there. So a `Due:` or `Names:` line typed below the first line of an item's text is text, in silence: the date is in no `field` line and the name in no `name` line.

**What a field line that is not read costs.** The column `class` of `words.tsv` (3.3) gives each reserved word one of two classes. A field of class `delivery` decides what is delivered, to what, or what is read: `Adopts`, `Mounts`, `Ignore`, `Applies to`, `Replaces`, `May be replaced`, `Use when` and its mark, `Follows`, `Table`, `Ranges`, `Decides`, `Record`, `Script`, `Connector`, `Input`, `Effect` (and the words of sections and headings, which are no field lines). Such a line that is not read misleads the person who believes the thing limited, replaced or computed, so it keeps its error: E220 here, E222 by The grammar of each value, and its item is out. A field of class `annotating` only says something about its thing: `Due`, `Meta`, `Names`. Such a line out of place, by the test of this clause, or with a value outside its grammar is notice N429 in place of E220 or E222; its argument is the canonical word; the line gives no `field`, `meta` or `name` line; and the item stays in force, since no sentence of it changes. The argument of E220 is the language tags of the forms of the token that have the key of the line (`en`, `fr`, `de`, `it`, in that order, joined by a comma and a space): `Suit: the guest gets a towel.` in an English rule is E220 with the argument `fr`, and the person learns that the first word is a reserved word of another language.

**A face** is read by this procedure.

1. Lexical pass over the whole file, as an instruction file.
2. The first live line that is not blank, a whole-line comment excluded, is one heading of level 1; otherwise E230, at the path of the face, and the reading of this face stops: the findings of step 1 stay and no later step is made. The argument of E230 is the number of the line that breaks the rule, in ASCII digits: the first live line that is not blank, a whole-line comment excluded; it is empty if the face has no such line. A whole-line comment before the title is passed over by this test, and an SPDX header stands there (3.4); a fence before the title is E230. Its title is the part's title.
3. The **head** runs from the title to the first heading of level 2, or to the end. Its field block (place: head) is the block under the title. The **description** is the rest of the head: it is carried text (3.2), whatever it holds, a heading of any level included. Links in the head are references from the part.
4. `BASE:`: the value is tested by its row of "The grammar of each value" (E222, E234). A face with a `BASE:` line whose value passed is **declared**. E232 is raised, at `AGENTS.md`, in exactly two cases: the root has no face; or the root's face was read to this step (it did not stop at E230) and its field block has no `BASE:` line that is present (3.2), so a line with a refused value raises its own code and not E232. A root face that stopped at E230 raises E230 alone. A free-form `AGENTS.md` with a title and a `BASE:` line under it is a valid face that holds no computed rule and only carried text.
5. Each heading of level 2 opens a **section** to the next heading of level 2, or to the end. A section whose title is a form of `Rules` or of `Ways of working` (3.3) is a **known section**, and the format computes from it. Every other section is carried text, free text of the face, with notice N411 at the first line of each run of carried lines. A **run** is a maximal sequence of consecutive carried lines that holds no whole-line comment; its first and last lines are its first and last lines that are not blank, and it gives one `free` line of kind `text`. Links in the description and in the free text are references from the part. A section titled `Know-how` gets N411 with a message that names the repair: "this section left the format in 2.0: move its items under `## Ways of working` and write `Use when: (followed only)` under each title". A second section with the title of a known section is carried text too, with N411. A heading of level 1 after the title opens no section, and inside a known section it closes none. Within an item of a known section it is an error of that item (E213): every Markdown processor shows it as a title of the file, and the person may have meant a sentence that starts with `#` (`# 6 people at most`); reading it as a title would end the section in silence and lose the rules after it, so the item goes out, the items after it stay items, and the message says to write `\#` at the start of the line or to reword it. Between the heading of a known section and its first item it is carried text with the lines around it (point 6). Outside a known section, it and the lines after it, to the next heading of level 2, are carried text with N411.
6. In a known section, the lines between the section heading and its first heading of level 3 are carried text (N411 at the first that is not blank). Each heading of level 3 is an **item**, to the next heading of level 3 or 2, or the end; a heading of level 1 inside it is E213 (point 5). The word has this one meaning: an item under `## Rules` is a **rule**, and an item under `## Ways of working` is a **way of working written as a heading**. A heading of level 4 or deeper inside an item is a line of its text.
7. An item is its heading and **its lines**: every line after the heading up to the heading that ends it. The field block (its tokens are those that the table of tokens allows in a rule, for a rule, and in an item under Ways of working, for a way of working) is a test on the first of those lines. An item none of whose lines counts is an error (E240). A line counts if it is not blank and is no field line of the field block; an inert line counts. So an item that holds only field lines is E240. `Use when:` is optional. Links in an item are references from that item, a link on one of its field lines included (`Use when: see [Tone](#tone)`).
8. Tokens out of place, over the whole file outside carried text.

<!-- example: 3.4 A face -->
*Example:* the vector `b6:d46` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- facts: the finding, out, gap and state lines
["finding","E232","AGENTS.md",""]
["state","none","E232"]
```
<!-- end of the example -->

**Whether a folder is declared, asked before anything else is read.** A program that must decide whether a folder is a BASE folder at all (before it writes there, or to say "this is no BASE folder" and not a list of findings) asks M, and no rule of its own: a folder is **declared at its root** if it holds a regular file `AGENTS.md` and the facts of the state that holds that one file alone (F is `AGENTS.md` with its bytes, X and D empty) hold no finding of stage 1, no E230 and no E232. Those facts may hold other errors (an `Adopts:` line that names a part which is not in the one-file state is E302 there, a `Mounts:` line E320), and they do not matter for this question: the state of that one-file state is `partial` or `valid`, never `none` by E232. If they hold a finding of stage 1, the face could not be read as text and the folder is not known to be declared; the finding says why. The test by eye, "line 2 starts with `BASE: `", is not this test: a comment may stand before the title, a tab may follow the colon, and a `BASE:` line in a fence or below the first line of the description declares nothing. So the root test is the reader on one file, and it has no second definition that could drift. A `BASE:` line whose value is refused raises E222 or E234 and not E232 (3.4, a face, step 4): by this test the folder is declared at its root, and the finding says what to correct.

**A skill file** is read by this procedure, for a folder s that holds `SKILL.md`.

1. At the root: E263, stop. If s is a part: E261, stop (a folder is a part or a way of working); the skill file is out and the face stays. For each folder above s that is a skill folder: E262, at this skill file. A skill folder is no part (3.1), so the root and a folder that raised E261 do not count here: the skill files below them raise nothing for that. For each part below s: E262 at that face.
2. **Header.** Line 1 is exactly `---`; the header ends at the next line that is exactly `---`. If line 1 is not `---`, or no closing line follows: E250, at the path of the file, and the reading of this file stops. The closing `---` may be the last line of the file, with no line ending. Between the two lines, a line scanner reads the header by clauses (a) to (h) below. It takes two values, `name` and `description`, and gives every other key to the facts as an opaque value. Each E250 of the scanner stops the reading of the file and names in its message the clause and the form it met.
3. Lexical pass from the line after the header, as an instruction file.
4. If the first heading has level 1 and only blank lines precede it, it is the title; an inert line before it (a fence) means the file has no title. The field block (place: skill file) stands under the title, or at the first line of the body that is not blank if there is no title.
5. A heading of level 2 whose title is a form of `Tool: ` (3.3; one space) followed directly by a character that is not a space (U+0020) or a tab (U+0009) is a **tool**, to the next heading of level 1 or 2; its name is the rest of the title, and its address is the skill folder's, `#tool-` and the slug of its name, whatever form of `Tool:` the heading uses. No other character counts as white space here: a no-break space or an ideographic space after `Tool: ` is the first character of the name. `## Tool:  q` with two spaces is not one and falls under the next sentence. Any other heading, of any level and the title of the file included, that has a colon and whose text before its first colon has the key `tool` or `run`, or the key of another form of `Tool`, is an error (E256). Other headings are text of the way of working.
6. A tool has a field block (place: tool). Exactly one of `Script:` and `Connector:` (E279). `Input:` names are distinct and none is `gives` (E222, at the line that repeats a name or uses `gives`). The **input names** of the tool are the names of the `Input:` lines that were accepted, in order, each once; a refused line adds none. If a live line of the section after the block starts with `|` once its leading spaces and tabs are removed (the trimming of the table clause below, so an indented table is a table), the first such line starts the tool's **examples table**: its header is the input names in order, then `gives` (E278; also when the lines are no table, and also when an `Input:` line was refused: the comparison is always made, with the accepted names). After E278 the table has no example and E282 is not tested. Each row is an example; two rows with equal inputs are an error (E282, at the later row). The inputs of two rows are equal when their input cells, joined by commas, are the same characters, which is when the two examples would have one address (3.5): the rows `| 1,2 | 3 |` and `| 1 | 2,3 |` have equal inputs, and so have two rows with the same cells. So no two examples of a tool have one address, and E301 is never asked for them.
7. All links of the body are references from the skill folder's way of working, those inside a tool section included. Then tokens out of place.

<!-- example: 3.4 A skill file -->
*Example:* the vector `s9:bd-header-09` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- s/SKILL.md
---
-- facts: the finding, out, gap and state lines
["finding","E250","s/SKILL.md",""]
["out","file","s/SKILL.md","E250","s/SKILL.md"]
["state","partial",1,0]
```
<!-- end of the example -->

**The header scanner.**

- **(a) Key line.** A line that starts in column 1 with a key, then optional spaces and tabs, then a colon followed by a space, a tab or the end of the line. The key ends before those spaces and tabs, as YAML reads it: `k`, a tab, `: v` gives the key `k`. A key is a **plain key** (one or more characters, the first not one of `- ? : , [ ] { } # & * ! | > ' " % @` or a backtick, holding no colon followed by a space and no space followed by `#`) or a **quoted key** between double or single quotes, compared after unquoting.
- **(b) Block.** The block of a key runs to the next key line. A line in column 1 that is `-` or starts with `- ` continues the block above.
- **(c) Refused in column 1,** each E250 with its name in the message: a line that starts with `? `; a line that starts with `{` or `[`; the line `...`; a line `--- ` with content; a line that starts with `%`; a line that is no key line of (a), no `-` line of (b), no comment of (h) and not blank; and, while a quoted scalar or a flow collection is open, any line in column 1 that is not blank, with one exception: while a flow collection is open and no quote is, a line that holds only closing brackets (`]`, `}`) and an optional comment. The scanner tracks quotes and flow brackets on every line of every block, opaque ones included and at every depth, by two reading rules.
  - *Text.* A line is text, and nothing opens on it, when it belongs to a block scalar or continues a plain scalar. A block scalar starts where a line ends, outside a quote and a flow collection, in a header `|` or `>` of (e); a plain scalar is the unquoted text a line ends in. Either holds every following line that is blank or indented more than the key whose value it is (more than the `-`, for a sequence entry with no key).
  - *Structure.* On every other line a quote or a flow bracket opens only where YAML lets a node start: as the first thing of the line after its indentation and any `- `; after a colon and spaces (a tag or an anchor in between is skipped); and after `[`, `{` or `,` inside a flow collection. A quote closes by the quoting rules of (e); brackets are counted outside quotes; a `#` after a space, outside a quote, ends the line.
- **(d)** A key that stands twice in column 1 is E250.
- **(d') The closed subset.** A header is read only if all of it is written in YAML's block style: block mappings and block sequences, at any depth; keys plain or quoted, each once in its mapping; the five scalar forms of (e); a flow sequence of scalars that closes on its line; comments and blank lines; no tab in an indentation. Any other form is E250 on that file, with the form named: a flow mapping, an anchor, an alias, a tag, an explicit key, a directive, a flow sequence over several lines or holding a collection, a plain scalar that holds a colon followed by a space or ends in a colon, a double-quoted escape that YAML 1.2.2 does not have, a block scalar whose leading blank line is wider than its first line or that holds a line indented less than its content and more than its key, a line that belongs to no node.
- **(e) The two values.** For `name` and `description` the block is one of five scalar forms, each with its folding and chomping as YAML 1.2.2 defines them: plain (a space followed by `#` starts a comment; continuation lines are indented and folded), double-quoted, single-quoted, folded (`>`), literal (`|`). A block scalar header is `>` or `|`, then optionally one indentation digit 1 to 9 and one chomping sign `-` or `+` in either order, then an optional comment. The content of a block scalar is indented by the digit, counted from the column of the key, or else as its first line that is not blank; a leading blank line with more spaces than that first line does not follow the form. It ends before the first line that is not blank and is indented less. If such a line still belongs to the block, it starts with `#` and is a comment, and every line of the block after it is blank or a comment; a block where it is anything else does not follow the form. Any other form for these two keys (a sequence, a mapping, an anchor, an alias, a tag, a tab in the indentation) is E250 on that file, with the form named. The scalar may start on the key's line or on a line below it, as YAML reads a node: `description:` then `  "Plan"` gives `Plan`, and so does `  'Plan'`; `  -Plan` is a plain scalar. The value is the content of the scalar node before tag resolution (the failsafe schema): `name: 123` gives the text `123`.
- **(f) Opaque keys.** Every other key gives `meta` lines (3.7) at the address of the skill folder. The form of the block is read from the first character after the colon and its spaces: `"` or `'` starts a quoted scalar; `|` or `>` a block scalar; `[` or `{` a flow collection; `&`, `*` or `!` an anchor, an alias or a tag; any other character a plain scalar. When nothing stands on the key's line (a comment there counts as nothing), the lines of the block decide: no line is the empty scalar; a first line that is a key line of (a) starts a mapping; a first line that starts with a character a plain key may not start with, or that is `-` or starts with `- `, falls under rule 4; any other first line starts a plain scalar. A comment line ends a plain scalar: text below it in the same block puts the block under rule 4. The first rule that fits gives the value:
  1. **A scalar.** The block has one of the five scalar forms of (e) and follows it. The value is the content of that scalar, by the function that reads `description`.
  2. **A mapping of one level.** Nothing stands on the key's line, and every line below is a key line of (a) at one same indentation, with its own block. Each gives one `meta` line `<key>.<sub>`, with the line of the sub-key and the value that rules 1, 3 and 4 give for its block. A sub-key whose block is itself a mapping takes rule 4; the other sub-keys keep rule 2.
  3. **A collection in line:** a flow sequence of scalars whose brackets close on the key's line, with nothing after them but an optional comment, and no line below in the block. The value is the characters after the colon, trimmed, as written.
  4. **Any other block.** The value is `sha256:` and the digest of the lines of the block, the key line included, joined by line feeds as in every digest of lines (3.7).

  A scalar that starts as one of the five forms and does not follow it is outside the subset (d'). Inside an opaque block two tests are made and no other: that of (c), and E255 of (h).
- **(g) Keys a harness reads as a permission.** `suite/harness-keys.tsv` lists header keys that some harness reads as a permission or a hook (`allowed-tools` first, then `hooks`), each in force from its `since` until its `withdrawn-in`. Such a key is read as a scalar or a sequence of scalars, or as a mapping of the block form (nothing on the key's line but an optional comment, and a first line below that is a key line of (a)), the form a harness writes hooks in; anything else is E250 on that file. It gives a `meta` line with its value in clear (a sequence: its scalars joined by a comma and a space; a mapping: the digest of rule 4 of (f)) and notice N413 at the path of the skill file, with the key as argument.
- **(h)** `name` equals the folder's name (E252; also when `name` is missing). `description` is present and not empty (E253). A comment line of a header is a line that starts in column 1 with `#` while no scalar and no collection is open; it is skipped. A key whose name starts with `base-` is reserved: E255, unit `file`, for such a key in column 1, for such a sub-key of a mapping of rule 2, and for such a key at any depth below an opaque key or a mapping of (g), that is on any line of structure of rule *Structure* of (c) whose text after its indentation and its `- ` entries is a key line of (a) (`metadata:`, `  sub:`, `    base-x: 1` is E255; a line of a block scalar is text and holds no key). For the key `metadata.base-kind`, which an earlier edition read, the message of E255 names the repair: remove the key and write `Use when: (followed only)` under the title. A header value of `name` or `description` that holds `](` is an error (E251): a header holds no reference.

> **T19.** For a header with no E250 that a YAML 1.2.2 processor accepts as one document, the content of the scalars at the keys `name` and `description` is the text the scanner gives.

<!-- example: 3.4 The header scanner -->
*Example:* the vector `h:file-no-header` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- s/SKILL.md
# S
-- facts: the finding, out, gap and state lines
["finding","E250","s/SKILL.md",""]
["out","file","s/SKILL.md","E250","s/SKILL.md"]
["state","partial",1,0]
```
<!-- end of the example -->

Every header that the scanner reads without E250 is a YAML 1.2.2 document that a processor reads, and where rule 1 gives a value, also for a sub-key of rule 2, the processor reads a scalar at that key with that content.

**An SPDX header** is a run of comments before the title of a face, with only blank lines between them, each of one of two forms: one line `<!--`, a tag line, `-->`; or a line `<!--` alone, then lines that are blank or tag lines, then a line `-->` alone. A tag line starts, after optional spaces, with one of the three tags `SPDX-License-Identifier`, `SPDX-FileCopyrightText` and `SPDX-FileContributor` followed directly by a colon, or with `Copyright ` or `©`. An SPDX header raises no finding, and each of its comments gives its own `free` line of kind `comment`. A skill file starts with its header, so its route is a comment line of the header (clause (h)) that holds the tag, or a sidecar file `SKILL.md.license`, which is an information file.

**An example of a tool** says: called with these values, the tool gives this. What that means is of the format, so that a row means the same to every program that tests it. M tests none of it: an example that does not hold is no finding, it is what a program that tests the tool reports. The suite file `tools.jsonl` holds cases of points 1 and 2.

1. **A value fits a type** by this table. The digits are ASCII (F5) and there is no limit on their number (F6).

   | Type | A value fits if it is |
   |---|---|
   | `whole number` | an optional `-`, then one or more digits |
   | `number` | a whole number, optionally followed by a full stop and one or more digits |
   | `yes or no` | `yes` or `no` |
   | `date` | a date (the row of `Due:` in "The grammar of each value") |
   | `text` | any text, the empty text included |
   | `one of <list>` | one of the members of the list, character for character; the members are the list cut at each comma and trimmed (F4), so `one of a,,b` has an empty member |

   A type that is none of these six fits no value: `Text`, `one of ` with nothing after it, the empty text. No valid state holds one, since an `Input:` line with such a type is E222; the sentence is for a program that is handed a type from elsewhere, and `tools.jsonl` holds the cases.

2. **The result of a call** is what the call gave back, read as UTF-8; if it is not UTF-8 there is no result. A result has two forms:
   - **2a. Raw output**: the exact decoded UTF-8 bytes written by a script to standard output, preserved verbatim, line endings included; for a tool with a `Connector:` line, the text that the harness hands back ("How a script is called", below), preserved in the same way.
   - **2b. Cell form**: derived from 2a by replacing each line ending (3.1) with one space and then trimming (3.1), used when comparing against a `gives` cell in point 3. Nothing else is changed: a no-break space at an end stays, and so does a byte order mark.
3. **The example holds** when every input cell fits the type of its input, the tool ended without failure, there is a result, and its **cell form** (2b) equals the `gives` cell, character for character (F4).

**How a script is called.** A script receives, after its own path, one argument per `Input:` line, in the order of the lines (the facts give the line of each, 3.7), each the value as written. Its standard input is empty, what it wrote is its standard output, and it ended without failure when its exit code is 0. That is what the author of a script writes against, and it is the same under every program. Where a script runs, which interpreter starts it, how long it may run and what its environment holds are not of the format: the interface (ring 2) states them for the standard operations, and the format names none of them. A tool with a `Connector:` line is called by the harness and not by a program of the format; what the harness hands back is compared by points 2 and 3. A vector holds a state and not a run, so no vector says that an example holds; two programs give one verdict when they agree on the three points and on the call, and on a machine where the same interpreter starts the script.

**A table** (used by tools and by passages): a header row, a delimiter row, then rows up to the first line that is blank, inert or a heading, or to the end of the passage or tool section. Each line is first trimmed of spaces and tabs at both ends, so a row may be indented; after that it starts and ends with `|`, and the last `|` is not preceded by a backslash. Cells are cut at each `|` not preceded by a backslash; `\|` is a bar inside a cell, and the cell's value holds `|` (F4); cells are trimmed. Only the one character before the bar is looked at: a bar after two backslashes is a bar inside the cell too, and there is no way to end a cell with a backslash. The delimiter cells are hyphens with an optional colon at either end. Header cells are distinct and not empty. The delimiter row and every row have as many cells as the header. A line that is one `|` alone is no row. A table may have no row after the delimiter. Otherwise there is no table: one line of the run that fails makes the whole run no table. The **run** is the lines from the first line of the table down to the first line that is blank, inert or a heading: a comment or a fence between the header row and the delimiter row leaves a run with no delimiter row, which is no table, and one between two rows ends the table, so the rows after it are text. The second line of the run is the delimiter row and no other line is: a later row whose cells are hyphens is a row. The cut looks at each bar and at the one character before it, and at nothing else: a code span and a link do not protect a bar, so `` | `a|b` | c | `` has three cells. The inline scan runs on a row as on any live line, and a link in a cell is a reference.

<!-- example: 3.4 A table -->
*Example:* the vector `s9:bd-table-shape-07` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- t.md
# T
Table: K
Decides: V

|
|
-- facts: the finding, out, gap and state lines
["finding","E270","t.md:1",""]
["out","item","t.md#t","E270","t.md:1"]
["state","partial",1,0]
```
<!-- end of the example -->

**An information file** ending in `.md`:

1. **Header.** If line 1 is exactly `---`, the file has a header: it ends at the next line that is exactly `---`, and its lines, the two `---` lines included, are inert. If no such line follows before the end of the file: E250, at the path of the file, and the reading of this file stops. This is the header of line 1 and of no other line: a line `---` anywhere else in the file is a line of the body (a horizontal rule, or an underline, E205) and opens nothing. Nothing in a header is scanned, so it holds no reference. Once the header is closed, each line between the two `---` lines is tested alone against one form, the form `key ":" SP hvalue` of Annex A (`info-frontmatter-line`): a key matching `[a-z][a-z0-9-]*` at the start of the line, a colon, exactly one space, and a value that is plain or double-quoted by the form `hvalue` of Annex A, with nothing after it. A line of that form whose key does not start with `base-` gives a `meta` line of the facts (3.7) at the address of the file: the key, the value unquoted (the text between the quotes with `\"` read as `"` and `\\` as `\`, so `""` gives the empty text; a plain value as its characters), and the number of the line. A line that starts with a key matching `base-[a-z0-9-]*` followed by a colon and a space, a tab or the end of the line gives no `meta` line, whatever its value, and raises N422 at that line with the key as argument: such keys are reserved, as in a skill header (clause (h)), and the line is read no further. Every other line of the header gives nothing and raises nothing: a line of another form (an item of a list, a line of a block, an indented or nested line, a comment, a key with no value, a value outside the subset, a blank line). One key on two lines gives two `meta` lines. So a header that another tool wrote is never an error here, the one way to be wrong is to leave it open, and two readers take the same lines from it.
2. Lexical pass (comments allowed). The file is one object. Each heading that has an address (3.2, The rule of carried text) opens a **passage**, to the next heading of the same or a higher level. Its field block (place: passage) ends at the latest at the next heading of any level; the heading and the field block of a passage are read, and the other lines outside a table or a record are carried (3.2, Carried text). A field line before the first heading, or under a heading that has no address, stands in no passage: it is carried text, with N412.
3. `Ranges:` or `Decides:` without `Table:` is E272; so is `Record:` with `Table:`. Each is raised once for the passage, at its heading line, and "with" and "without" ask whether the line is present (3.2): a `Record:` line whose value was refused is E222 and, beside `Table:`, also E272. E272 stops nothing (F3): with `Table:` the passage is a **table** and step 4 runs, whatever else stands in the block; with `Record:` and no `Table:` it is a **record**.
4. For a table, the checks run in this order, and each "stop" ends the checks of this table (F3). (a) The first line after the field block that is not blank starts the table; it is looked for inside the passage only, and if there is none, or what stands there is no table: E270, stop. A heading line with no title (E206) is a blank line here as everywhere (F2): the search passes over it, and inside a run it ends the run as a blank line does. (b) Every column named by `Table:` or `Decides:` is in the header, no name is empty and none stands twice in the two lists together; otherwise E271, stop. A name is compared, character for character (F4), with the value of a header cell, that is after `\|` was read as `|`: the column written `a\|b` in the header is named by `Table: a|b`; the same holds for the names of `Ranges:` and for the input names of a tool. (c) `Ranges:` names key columns only; otherwise E272, stop; an empty name is no key column, so it is E272, and a name twice in `Ranges:` is no error. (d) Then every key column is checked, and both codes can be raised, each once for the table: a key cell that is empty is E273; in a range column, a cell that is no value of a range column, or a column that mixes numbers and dates or uses different units across its numeric cells, is E274 (an empty cell in a range column is therefore both). If (d) raised anything, stop. (e) Without `Decides:`, two rows with the same key cells are E273, and the checks end; key cells are the same when they are the same characters (F4), so `7`, `007` and `7.0` in a range column are distinct key cells here although they are one number. With `Decides:`, the decision check below, where all three answer 7. A key cell is `*` (any value), `else` (any value that no other cell of that column answers, `*` and `else` aside, taken over all rows of the table), or a value. In a range column a value is a **number** (an optional `-`, one or more ASCII digits, and optionally a full stop and one or more ASCII digits, of any number of digits by F6; no `+`, no separator; `007` is 7, `2.50` is 2.5 and `-0.0` is 0) optionally followed by a **unit** (`[ SP ] unit-seg *( "/" unit-seg )`, where `unit-seg` is one or more ASCII letters or `%`, `$`, `£`, `¥`, `°`, `µ`, `μ`, `‰`, `€`: `8.1%`, `2.5 kg`, `99.95 CHF`, `50 km/h`), a date (the row of `Due:` in "The grammar of each value" defines it), or a range `a..b`, `a..` or `..b` with both ends included and a not above b, written with no space around `..` except an optional trailing unit on `a..` (`2.01.. kg`, `8.1..%`) or a shared unit written once on `b` in `a..b` (`0.5..2.5 kg`, `0..8.1%`); if both ends of `a..b` carry a unit, the two units are equal character for character; `..` alone is no value, and neither is a range whose ends are a number and a date. A cell of a range column answers a value given for its column (3.5, The resolver, step 7) as follows: a number or a date answers the value equal to it, numbers compared by their value; a range `a..b` answers every value from a to b; `a..` every value from a up, with no upper end; `..b` every value up to b. So the cell `10..` answers the value `12` of the row address `prices.md#deposit[club,12]`, and the cell `..9` does not. Every numeric cell of one range column carries the same unit as written (either none, or the same unit text on every numeric cell of the column). The **scale** *s* of a range column of numbers is the largest number of digits after the full stop written in any end of the column (*s* = 0 when every end is a whole number), and its **step** is 10^(−*s*). With `Decides:` the table is a **decision table**: for every combination of test points exactly one row answers; none is E275, more than one is E276, each raised once for the table with its witness as its argument ("The witness of a decision table", below), both may be raised, and a table with no row is E275. Test points are counted as distinct values, and the table below this list gives them for each kind of column. The number of combinations is the product of the numbers of test points of the key columns; more than 100,000 is E277, with that number in decimal digits as its argument, and then neither E275 nor E276 is tested. All of E270 to E277 are raised at the heading line of the passage.
5. Links are references from the innermost passage that holds them, or from the file.
6. Tokens out of place.

<!-- example: 3.4 An information file -->
*Example:* the vector `b10h:info:16` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# T
BASE: 2.0.
-- a.md
---
# A
-- facts: the finding, out, gap and state lines
["finding","E250","a.md",""]
["out","file","a.md","E250","a.md"]
["state","partial",1,0]
```
<!-- end of the example -->

**The test points of a key column** (step 4). An **end** is each number or date written in a cell of a range column: a single value is one end, `a..b` has two, `a..` and `..b` have one.

| The column | Its test points |
|---|---|
| a value column | each value written in a cell of the column, and one value that is none of them. `*` and `else` are not values written: a column whose cells are all `*` or `else` has one test point |
| a range column of numbers (scale *s*, step *u* = 10^(−*s*)) | for each end `e`: `e - u`, `e` and `e + u` |
| a range column of dates | for each end `e`: the day before `e`, `e` and the day after `e`, each only if it is a date of the format. The day before `0001-01-01` and the day after `9999-12-31` are no dates and no test points |
| a range column where no cell has an end (only `*` and `else`) | the number 0; a row address may then give a number (with or without a unit) or a date for that column |

So a table of dates can be closed by its rows: `0001-01-01..2027-06-30` and `2027-07-01..9999-12-31` leave no day without a row, and so does the one row `0001-01-01..`. No cell and no row address can name a day outside the format (`0000-12-31` in a cell is E274, in a row address E306), so no decision is ever asked for one. A number has no first and no last value: `..9` and `10..` close a column of whole numbers (*s* = 0, step 1), `..2.5 kg` and `2.6.. kg` close a column of tenths (*s* = 1, step 0.1), `..9.99 CHF` and `10.00.. CHF` close a column of hundredths (*s* = 2, step 0.01), and `..9` alone leaves 10 without a row (E275).

**The witness of a decision table** (the argument of E275 and of E276; this clause is the whole of it). A **combination** is one test point for each key column. It is written as its test points in the order of the columns on the `Table:` line, joined by a comma and one space, and each test point is written by this table.

| The test point | Written |
|---|---|
| a number: in a range column of numbers, and the number 0 of a range column where no cell has an end | in canonical decimal: `-` if it is below zero, its integer ASCII digits with no leading zero (a single `0` before `.` when its magnitude is below 1), optionally `.` and its fractional ASCII digits with trailing zeros removed, followed by the column's unit as written; zero is `0` (plus the column's unit, if any), never `-0` |
| a date | `YYYY-MM-DD` |
| a value written in a cell of a value column | the value of that cell (A table: trimmed, with `\|` given as `|`) |
| in a value column, the one value that is none of those written | `else` |

<!-- example: 3.4 The witness of a decision table -->
*Example:* the vector `rc1:witness-08-e275-val-else-only` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- t.md
# T

## D
Table: K
Decides: Out

| K | Out |
|---|---|
| a | 1 |
-- facts: the finding, out, gap and state lines
["finding","E275","t.md:3","else"]
["out","item","t.md#d","E275","t.md:3"]
["state","partial",1,0]
```
<!-- end of the example -->

Combinations are ordered as tuples: by their first column, then among equals by the second, and so on, in the order of the `Table:` line. Within a column the order is: numbers by their value; dates by the calendar; in a value column the written values by the bytes of their UTF-8 form, and after all of them the value that is none of them. The argument of E275 is the smallest combination that no row answers. The argument of E276 is the smallest combination that more than one row answers, then a space, `(lines `, the two smallest line numbers among the rows that answer it, the smaller first, joined by a comma and one space, and `)`: `club, 10 (lines 12, 14)`. A line number is the number of the row's line in its file, in ASCII digits. So a table with no row has the witness that holds `else` for each value column and `0` for each range column: under `Table: Party, People` and `Ranges: People` it is `else, 0`. The word `else` is safe for the value that is none of those written, since `else` in a cell is no value written (the table of test points), so no written value is that word. A written value may hold a comma, so the witness is a text to show and to compare byte for byte, and no program cuts it at its commas.

**An examples file** stands directly in a part's folder; elsewhere it is E280 and is not read further (F3). The root folder counts as a part's folder for this test even when it has no face: the missing face is one cause and has one finding (E232), so an `examples.md` at such a root is not E280 and is read. Lexical pass as a file where comments are errors; it is not an instruction file, so N426, E220 and E224 are not raised in it and the heading-like test (E204) is the one of an information file. Blank lines are skipped, and so is a heading line with no title (E206, a blank line by F2), also when the blank line stands inside a fence or a comment. **Every other line is a heading or an example, or it is E281**: this includes each inert line that is not blank (every non-blank line of a fence and of a comment, the opening and closing lines too, beside the E201, E202 or E203 of that fence or comment) and a line that raised E204 or E205. One heading of level 1 may stand before the first example; a heading of another level, a second heading of level 1 and a heading after an example are E281, and a refused heading of another level does not use up the place of the first. The two tests that the lexical pass makes on every heading are made here too: a heading with an empty slug is E239 and a heading whose slug an earlier heading of the file has is E260, each beside the E281 that the line may raise. Every other line is `- <request> => <targets>`, with `- ` in the first column, cut at the last ` => `, which is looked for with no regard to code spans, links or backslashes; the request, trimmed, has a slug that is not empty; the targets are `none` alone, or references cut at commas and trimmed, none of them empty (F4). `none` beside another target is E281 (in stage 2; it is not read as a reference that names nothing). Anything else is E281. Two examples with one request slug are E282, at the later one; only a line that is an example is compared, so a line refused with E281 never raises E282 and never makes another line raise it. The inline scan runs on these lines like on any live line, so a malformed link is E208 and a path in a code span has N425; but a link in a request is text of the request and is not a reference: only the targets are. A target that names a way of working that is followed only is E310 (3.5). An example with targets means: a finder's answer is right if it holds every target. `none` means: the finder returns nothing.

<!-- example: 3.4 An examples file -->
*Example:* the vector `s7:ex-root-no-face-bad-line` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- examples.md
text
-- facts: the finding, out, gap and state lines
["finding","E232","AGENTS.md",""]
["state","none","E232"]
```
<!-- end of the example -->

**The lines of a thing.** A thing written under a heading (an item, a tool, a passage, a table, a record) reaches from its heading to the line before the heading that ends it, or to the end of the file, as its clause says. Its **last line** is the last of those lines that is not blank (3.1). The blank lines after the last line, down to the next heading or the end of the file, belong to no thing: they are in no digest of a thing's text (3.6), and adding or removing one changes no thing. The same holds for the object of a skill folder, whose last line is the last line of the file that is not blank, and for the head of a face, whose last line is the last line that is not blank before the first heading of level 2. A heading is never blank, a header ends with `---` and a title is a heading, so each of them has a last line. A line that holds only a no-break space, the closing line of a fence and the closing line of a comment are not blank. An information file is one object of all its bytes: its lines are all the lines of the file, blank ones at the end included. Every other clause that asks in which thing a line stands (the owner of a link, the lines of an item for E240, a passage that contains another) reaches to the ending heading as before; a blank line holds no link and does not count, so no answer depends on which of the two ends is taken.

<!-- example: 3.4 The run under a heading -->
*Example:* the vector `rc1:info-e220-03-script-under-empty-slug-h2-e220` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- notes.md
# Notes

## !!!
Script: x.py
-- facts: the finding, out, gap and state lines
["finding","N412","notes.md:4","carried field"]
["finding","N414","notes.md:3","no slug"]
["state","valid"]
```
<!-- end of the example -->

<!-- example: 3.4 The lines of a thing -->
*Example:* the vector `s12:last-head-alone-no-blank-line` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- facts: the finding, out, gap and state lines
["state","valid"]
```
<!-- end of the example -->

### 3.5 Addresses and the one resolver

**Addresses.**

| Thing | Address | Example |
|---|---|---|
| the root part; any other part | `.`; its path | `reception` |
| a rule | part, `#`, slug of its heading | `.#when-a-reply-goes-to-a-guest`, `reception#when-a-booking-is-accepted` |
| a way of working in a skill folder | the folder's path | `reception/group-booking` |
| a way of working written as a heading | the part's path, `/`, slug (at the root: the slug) | `kitchen/order` |
| an information file; a passage | its path; path, `#`, slug | `prices.md#deposit` |
| a tool | skill folder, `#tool-`, slug of its name (3.4, a skill file, step 5) | `reception/group-booking#tool-quote` |
| an example of finding | examples file, `#`, slug of the request | `reception/examples.md#we-are-now-eleven` |
| an example of a tool | the tool's address, `[`, the input cells joined by commas, `]` | `reception/group-booking#tool-quote[2,12,yes]` |
| a row of a table | the table's address, `[`, the values cut at commas, each trimmed, joined by commas (F4), `]` | `prices.md#deposit[club,12]`; a destination written in angle brackets as `<prices.md#deposit[club, 12]>` names the same address (without the brackets a space ends a destination, E208) |

<!-- example: 3.5 Addresses -->
*Example:* the vector `b7h:H-sec:20` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.

## Ways of working

### A
Use when: (followed only) x

y
-- facts: the finding, out, gap and state lines
["finding","N405","a",""]
["state","valid"]
```
<!-- end of the example -->

Two things with one address are an error (E301, at the address, once): the address of a way of working written as a heading (a path, with no `#`) is compared with the path of every file of F, of any class, and of every folder, a plain folder included. For example such an item `### Notes` at the root beside a file named `notes`, or `### Docs` beside a folder `docs`. E301 is tested in stratum 3a, before every other test of stage 3 (3.2, Strata): each thing that shares the address is out (3.2, The unit of a code, by place, clause 3), and a reference to that address is dark.

**The resolver.** One function resolves every reference: a link destination, and the value of `Adopts:`, `Mounts:`, `Applies to:`, `Replaces:`, `Record:` and an example's targets. It takes the folder the reference is read from (the folder of the file; for fields of a face, the part's folder) and the text: for a link, the destination after percent-decoding (3.4, the inline scan), so step 2 cuts a `#` that the destination wrote as `%23`; for a field and a target, the value as written.

1. A text that starts with a scheme (`[A-Za-z][A-Za-z0-9+.-]*:`) names something outside: a link to it is ignored; in a field or as an example's target it is E209. A text that starts with `/` is E209, in a link, a field and a target alike. A link that starts with `#` is read as the same file.
2. Cut at the first `#` into path and fragment. If the fragment ends with `]` and holds `[`, cut the row from it: the row is the text between the first `[` of the fragment and the final `]`, and the fragment is then the text before that `[`. A fragment that is empty or is not its own slug is E305 (`#Deposit` is a near miss of `#deposit`).
3. Remove one trailing `/`. An empty path is E302, except for a link that started with `#`. In a field and in a target of an examples file a reference that starts with `#` has an empty path: it is E302 here if its fragment passed step 2 (`Replaces: #when-x`), and E305 at step 2 if it did not (`Replaces: #Bad`, `Applies to: #`); a rule of the same face is written `.#slug`. Then walk the segments from the starting folder, one by one, and stop at the first that fails: an empty segment is E302; `.` stays; `..` goes up, and above the root is E300; any other segment that starts with `.` is E302, at the moment it is met, so `.x/../p.md` is refused although the path it would end at exists. The walk is made on the text alone: no segment is tested for existence on the way, so `nothing/../prices.md` names `prices.md`.
4. A path that ends in the `AGENTS.md` of a part or the `SKILL.md` of a skill folder names that folder. A file of class `view` names nothing (E302).
5. With no fragment: a part; a way of working, whether it is a skill folder or an item of a face (the path is then its address: `Applies to: tone` at the root names the item `### Tone`); an information file. A link with no row to a plain folder of F' (a folder that holds no face and no skill file) brings no text: it is no reference, has no `ref` line, puts nothing out and has notice N427, whose argument is the reference as written; every processor follows it to the folder, and the notice says that no text of it is delivered (the repair, when a text is meant, is a link to a file in it). Anything else is E302: a plain folder named by a field or a target, a folder that does not exist, an examples file, and an example, with or without a fragment; examples have addresses in the facts and are the target of no reference.
6. With a fragment: the heading of that slug in the face of the part, in the skill file, or in the information file. No such heading is E302, and so is a fragment after a path that names an item of a face (`tone#x`). A heading that opens an object (an item, a tool, a passage) names that object. Any other heading of a face names the part. Any other heading of a skill file names the skill folder's object, and this includes a heading that lies inside a tool section and is not the tool's own heading: it does not name the tool.
7. With a row: the object is a table (E306). There is one value per key column, and the values stand in the order of the columns on the `Table:` line: the first value is for the first column named there, whatever the order of the columns in the header row. A value for a range column is one number of at most the column's scale *s* fractional digits with the column's unit as written (3.4, an information file, step 4 (e); when no cell of the column has an end, any number with or without a unit or any date) or one date, of the column's kind; exactly one row answers (E306): a row answers when each of its key cells answers the value given for its column, and what `*`, `else` and a value answer is defined in 3.4, an information file, step 4 (e), so an `else` cell answers a value that no other cell of its column answers, over all rows of the table. Another number of values, or a value of the wrong kind, unit or scale for a range column, is E306 too.

<!-- example: 3.5 The resolver -->
*Example:* the vector `b10h:face:13` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# T
Adopts: p
BASE: 2.0.
-- facts: the finding, out, gap and state lines
["finding","E302","AGENTS.md:2","p"]
["gap",".",1,"E302","AGENTS.md:2","shown"]
["out","item","AGENTS.md:Adopts: p","E302","AGENTS.md:2"]
["state","partial",1,1]
```
<!-- end of the example -->

The resolver raises E209, E300, E302, E305 and E306, all in stage 3, and no other code; a link to a plain folder has N427 (step 5). In stratum 3b it may give no code at all (3.2, The resolver in stratum 3b has three outcomes). The first step that fails gives the code (F2). Of these E302 alone has an argument: **the reference as written**, which is exactly the text that the column "The reference as written" of the table of the `ref` line (3.7) defines for the use. For a link it is the characters between `<` and `>` if the destination is written in angle brackets, and otherwise the destination up to the space, tab or `)` that ends it (a `)` that closes a `(` of the destination ends nothing), with its percent escapes as written and not decoded; for a field and for a target of an examples file it is the text which that table names. A reference that names nothing, and is not dark (3.2), has no `ref` line, so the finding is the one place where a program finds how it was spelled.

**What each use accepts.** The reference is resolved first; if the resolver fails, its code is the finding and nothing below is tested, with the one exception of `Mounts:`. Then the kind is tested (otherwise E310 unless another code is given), then the further conditions in the order written. A row of a table is accepted by a link alone: a row address in a field or in a target is E310.

| Use | Accepts | Further conditions |
|---|---|---|
| link | anything | none |
| `Applies to:` | a part, a way of working, information, a passage, a table, a record, a tool | inside the rule's part (E311): the target's folder (for a part or a skill folder) or file (for anything else; for an item, its face) lies at or below the folder of the rule's part; not the rule's own part (E318: the line would change nothing) |
| `Replaces:` | a rule, not itself (a rule that names itself is E310) | the rule has `May be replaced.` (E312) |
| `Adopts:` | a part, or a rule | for a rule, first: it has no `Applies to:` line (E317); then, for a part or a rule: not the adopting part or one above it, nor a rule of those (E316: it is a candidate already). A scoped rule of a part above raises E317 alone. |
| `Mounts:` | a declared part strictly below the holder (by folder path), mounted once, with no other package between the two (Packages, below) | E320 for every failure, also when the reference resolves to nothing or fails in the resolver: a mount line has one code. When two lines mount one part, each is E320 and the part is out as a package (3.2, Mounted folders stay closed): a package has one holder, and the repair is to delete one line. Where the root mounts `a` and, over its head, `a/k`, and `a` mounts `k`, the root's second line is E320 and `k` is out. A reference with a fragment that names a heading of a face which is no item names the part (3.5, step 6), here and in `Adopts:`: `Mounts: k#rules` mounts `k`. |
| `Follows:` | a way of working, followed only or not, other than the one that holds the line (3.5, The `Follows:` line) | none |
| `Record:` | a way of working that is not followed only | none |
| example target | a way of working that is not followed only | none |
| `Script:` | not a reference, and not handed to the resolver: the value, cut at `/`, has no empty segment (so no leading `/`), no `.` or `..` segment and no dot name, and, read from the skill folder, is the path of a file of F whose class is `information` | E341 for every failure, at the line |

<!-- example: 3.5 What each use accepts -->
*Example:* the vector `b10b:230-40-Adopts` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# T
BASE: 2.0.
Adopts: .
-- facts: the finding, out, gap and state lines
["finding","E316","AGENTS.md:3",""]
["gap",".",1,"E316","AGENTS.md:3","shown"]
["out","item","AGENTS.md:Adopts: .","E316","AGENTS.md:3"]
["state","partial",1,1]
```
<!-- end of the example -->

**Packages.** A **package** is a part other than the root whose face is declared (3.4, a face, step 4). A reference from a file inside a package to anything outside that package is an error (E324). This covers every reference that resolves: links, fields and example targets; `Script:` is no reference. It is tested after the resolver succeeds and before the kind is tested, and it is then the only finding of that reference; a `Mounts:` line keeps E320 alone. "Inside" is by the innermost package that holds the file; the place of the thing named is its folder for a part and a skill folder, and its file for everything else. A declared folder below the root that no `Mounts:` line read by M names is an error (E322, at the path of its face; 3.2, Mounted folders stay closed). A folder that a refused `Mounts:` line names is mounted all the same, and out by E320, not by E322. Even when out by E322, a declared package still governs its own page paths (3.9) by its own `BASE:` declaration.

<!-- example: 3.5 Packages -->
*Example:* the vector `b10h:mount:none` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# T
BASE: 2.0.
-- k/AGENTS.md
# K
BASE: 2.0.
-- facts: the finding, out, gap and state lines
["finding","E322","k/AGENTS.md",""]
["gap","k",1,"E322","k/AGENTS.md","withheld"]
["out","package","k","E322","k/AGENTS.md"]
["state","partial",1,1]
```
<!-- end of the example -->

**A package is mounted from its own surroundings.** A `Mounts:` line is accepted only if the innermost package that holds the part it names, that part itself not counted, is the package of the holder (the root's, if no package holds the holder); otherwise the line is E320. So a holder mounts `k`, and `k` mounts `k/j`; a holder cannot mount `k/j` over the head of `k`. This is what makes a package a root of its own: **if a state is valid, the folder of each of its packages, read alone as a root, is valid too**. The refused line is E320 and puts `k/j` out as a package (3.2, Mounted folders stay closed); the repair is to move the line into the face of `k`.

**A package means the same wherever it is mounted.** The part that holds a `Mounts:` line is the **holder** of the package; this section uses no other word for it. The **address of a thing in its package** is the address it has when the folder of the innermost package that holds it is read as the root: with the package `k`, `k` is `.`, `k#when-x` is `.#when-x`, `k/check` is `check` and `k/list.md#deposit` is `list.md#deposit`; a thing that no package holds has its address. Three rules make the sentence in bold true, and each is stated in its own clause: the chain of a delivery target starts at its package, so no rule of a holder reaches it by position, by a scope line or by adoption (3.6); the addresses in a digest of need, and the addresses compared to name a replacer, are taken in the package (3.6); and nothing inside a package refers outside it (E324, above). So for every delivery target inside a package, its `candidate`, `delivered`, `replaced`, `uses` and `need` lines in the facts of a valid state are, once each address is taken in the package, exactly the lines that the package read alone as a root gives, with the same digest of need. A record made by the publisher of a package therefore stays fresh in every holder, and the page of a package says in every holder what is delivered there. What a holder may do with a package: link to anything in it, adopt its rules for the holder's own ways of working, and follow one of its ways of working by a `Follows:` line from a way of working of its own, which the holder's rules then govern as the caller (3.6). What it cannot do is change what a way of working of the package receives; for that it writes a way of working of its own. A holder's rule whose scope line names something inside a package holds for no delivery target of the package, and N404 says so if it holds for none of the holder's.

<!-- example: 3.5 A package means the same wherever it is mounted -->
*Example:* the vector `d:package-package-wrong-pin-withheld` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (24 lines, in the suite)
-- kitchen/AGENTS.md (15 lines, in the suite)
-- prices.md (16 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- reception/desk/AGENTS.md (10 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","E321","kitchen",""]
["gap","kitchen",1,"E321","kitchen","withheld"]
["gap","kitchen/order",1,"E321","kitchen","withheld"]
["out","package","kitchen","E321","kitchen"]
["state","partial",1,2]
```
<!-- end of the example -->

**What a package is on disk.** A package is plain files and folders at its path in the holder's tree, the same as any other part: the files of one edition of the package, copied there. It is not a submodule (an entry of mode 160000 is E101, 3.1) and not a clone standing inside the tree (its `.git` entry is a dot entry inside a package, E325). So the format has one way to hold a package, a copy, and the pin on the `Mounts:` line says which bytes were copied. Which command makes the copy and where the publisher keeps its editions are outside the format; they are a program's business, and a program that fetches a package ends with these files and this line and nothing else. **No pattern inside a package, and none that reaches into one.** `Ignore:` is a field of the head of the root's face alone (3.4). In the face of a package, as in every face that is not the root's, an `Ignore:` line under the title is carried text with N412 and ignores nothing; a folder whose own root used the field has the line removed before it is published as a package. And the patterns of the root do not thin a package: stage 0 (3.1) keeps a declared folder whole or removes it whole, so the files under a pin are the files that were copied.

**The label of a link** is computed from the kinds of its two ends and from the `Follows:` lines of its source, and is not written by anyone:

|From|To a way of working that a `Follows:` line of the source names|To a way of working that no `Follows:` line of the source names|To information, a passage, a table, a record, a row, a tool|To a part or a rule|
|---|---|---|---|---|
|a way of working (its text, and the tool sections of its skill file)|`follows`|`hands-to`|`cites`|`mentions`|
|a rule, a part's description, information|`mentions`|`mentions`|`mentions`|`mentions`|

A `Follows:` line gives the edge `follows` whether or not the text also links the target. A plain link to a target that a `Follows:` line of the same source names has the label `follows` too, and the facts hold one `edge` line for the pair. The label of a dark link is given by the table of 3.2 (The label of a dark link).

**The `Follows:` line.**

- *Where it may stand.* In the field block of a way of working, in both forms: under the heading of an item of `## Ways of working` in a face, and in the field block of a skill file. Nowhere else. In a tool section, in a rule and deeper in the text of an item, a line that starts with the token is a token out of place (E220, unit `item`). In carried text, the head of a face included, the line is text, with N412.
- *The value.* One reference: the whole value, spaces included, handed to the resolver exactly as the value of `Adopts:`. Lines repeat, one target per line. The same target named on two lines is one target.
- *What it accepts.* A way of working, in either form, followed only or not; another kind is E310. The way of working that holds the line is E310. From inside a package, nothing outside it (E324). A way of working of a holder may follow one of a mounted package.
- *A refused target* (the resolver refuses it, or its kind is wrong) puts the way of working that holds the line out as `item`, with the code at the line.
- *A dark target* (3.2) raises no code of its own. The edge has the label `follows` and carries the cause, and the source has a gap by gap rule G3.
- *In the facts.* Each `Follows:` line gives one `field` line (token `Follows`, the value as written), one `ref` line and one `edge` line.

<!-- example: 3.5 The `Follows:` line -->
*Example:* the vector `t20:below-the-text` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (23 lines, in the suite)
-- kitchen/AGENTS.md (8 lines, in the suite)
-- prices.md (16 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","E220","AGENTS.md:18","en"]
["gap",".",1,"E220","AGENTS.md:18","shown"]
["gap","greet",1,"E220","AGENTS.md:18","shown"]
["gap","kitchen",1,"E220","AGENTS.md:18","shown"]
["gap","kitchen/order",1,"E220","AGENTS.md:18","shown"]
["gap","reception",1,"E220","AGENTS.md:18","shown"]
["gap","reception/booking",1,"E220","AGENTS.md:18","shown"]
["gap","tone",1,"E220","AGENTS.md:18","shown"]
["out","item","greet","E220","AGENTS.md:18"]
["state","partial",1,7]
```
<!-- end of the example -->

### 3.6 What is delivered

**The mark.** A way of working is **followed only** when the value of its `Use when:` line is a form of `(followed only)` (3.3), or starts with such a form and one space. The rest of the value is its description. This is **the mark**. It is read from the lines of the thing alone: no line written elsewhere gives it or takes it away. A `Use when:` value that does not carry the mark is text. It raises N412 (`near mark`), "this value looks like the mark and is read as text", only when it starts with `(` and the first word after it, folded, is the first word of a form of the mark. Any other value that starts with a parenthesis raises nothing.

<!-- example: 3.6 What is delivered -->
*Example:* the vector `b7h:M-rec:1` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (15 lines, in the suite)
-- j.md (8 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","N401","j.md#j","w"]
["finding","N401","j.md#k","w"]
["state","valid"]
```
<!-- end of the example -->

<!-- example: 3.6 The mark -->
*Example:* the vector `t20:mark-near-word` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (23 lines, in the suite)
-- kitchen/AGENTS.md (8 lines, in the suite)
-- prices.md (16 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","N412","AGENTS.md:21","near mark"]
["state","valid"]
```
<!-- end of the example -->

**The when value.** The **when value** of a way of working is the value of its `Use when:` line if it has one; else, in a skill folder, the header `description`; else nothing. Only the mark, written in the body, makes a skill folder followed only: a header `description` never carries the mark.

**Proposed for a task.** A way of working is proposed for a task iff it is not followed only. The test is local: a way of working that another names on a `Follows:` line is still proposed, and its author hides it by writing the mark. The facts hold one line `["not-offered",<address>]` per followed-only way of working (3.7).

<!-- example: 3.6 Proposed for a task -->
*Example:* the vector `t20:mark-two-followed-only` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (28 lines, in the suite)
-- kitchen/AGENTS.md (8 lines, in the suite)
-- prices.md (16 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","N405","style",""]
["state","valid"]
```
<!-- end of the example -->

**Delivery targets.** W is the set of ways of working, W° the set of those that are not followed only, and P the set of parts. Delivery is defined for x in **T = W° ∪ P**, the **delivery targets**, on the things that are not out (3.2). A followed-only way of working is no delivery target: the facts hold no `candidate`, `delivered`, `replaced`, `uses` or `need` line for it. For a delivery target x, **chain(x)** is the list of parts from the root of x to the part of x (for a part q, to q itself; for a skill folder, to the nearest part above it), where the **root of x** is the innermost package that holds x, or the root of the state if no package holds it. A part above the root of x is not in chain(x): a package is closed to the rules of its holder (3.5, Packages). "Taken in the package of x" below means the address of a thing in its package (3.5) when a package holds x, and its address otherwise; every thing so named lies in that package.

- **direct(x)**, for x a way of working: the targets of its `Follows:` lines and the targets of its links with the label `cites` (3.5). For a part q, direct(q) is empty.
- **uses(x)**: for x a way of working, the least set U such that for every t in direct(x): if t is a way of working, t is in U and so is uses(t), computed the same way; if t is information, a passage, a table, a record, a row or a tool, t is in U. A way of working reached by a plain link alone, a part and a rule are never in U. x is not in uses(x), also when a cycle of `Follows:` lines leads back to it. If a tool is in U or declared in x, each file of its code closure is in U (below). For a part, uses(q) is empty.
- **x uses a way of working t** when t is in uses(x), or t is followed only and a tool of t is in uses(x). A **tool of** a skill folder is a tool whose section stands in its skill file (3.4); its address is the folder's, `#` and a slug. This one definition is read by clause 2 of `candidate` and by N405, so the two cannot differ; it adds nothing to uses(x) and nothing to a need.
- **adopted(q)**: for each line `Adopts: t` of q: t itself if t is a rule; if t is a part, every rule of that part with no `Applies to:` line. Nothing follows from the lines of the part adopted from.
- **candidate(r, x)** holds if one of these holds; the **reason** is the first that holds, in this order:
  1. the part of r is in chain(x) and r has no `Applies to:` line: `inside <part>`;
  2. the part of r is in chain(x) and a scope line of r names t, taken in written order, with: t a part in chain(x); or t = x; or t a way of working that x uses (the definition above); or t a tool in uses(x), or a tool declared in x (a tool of the skill folder x); or t information, a passage, a table or a record such that some member a of uses(x) of those kinds (a row counts as its table) is t, or lies in the same file with one of the two containing the other (a file contains each of its passages; a passage contains another when its lines include the other's lines): `named <t>`;
  3. r is in adopted(q) for a part q of chain(x); the q nearest to x is named: `adopted by <q>`.
- **replaced(r, x)** holds if r is a candidate for x and some candidate for x has a line `Replaces: r`; that candidate need not itself be delivered. The fact names the replacer with the smallest address, the addresses compared being taken in the package of x, by their bytes.
- **delivered(r, x)** = candidate and not replaced.
- **need(x)** = {x} with uses(x) and the rules delivered to x. Its **digest** is the SHA-256 of the lines `<digest of the thing's text>`, two spaces, `<address>`, line feed, where each address is taken in the package of x and the lines are sorted by the bytes of the address so taken; the digest of the thing's text is written here as in the facts, with `sha256:` before the 64 digits. A row takes the digest of its table, a file of a code closure the digest of its bytes, and a part the digest of its head (the `part` line, 3.7). So the digest of need of a way of working of a package is the same number in every holder and in the package read alone; the `need` line itself names x by its address in the state.

**A followed text is governed by its caller.** Of a followed target t and a source x, three things hold and no other: the text of t is in need(x), with the text of everything t follows and cites; a rule whose scope line names t, in a part of chain(x), is delivered to x; a rule that holds at the place of t (a rule with no scope line in a part of the chain of t, or one adopted there) does not reach x through t. A rule scoped to a way of working without the mark reaches that way of working and those that follow it, and never those that only cite one of its tools. A rule about one tool names the tool, `Applies to: <skill folder>#tool-<name>`, and is then a candidate, by clause 2, for every delivery target in or below its part that cites that tool or declares it.

<!-- example: 3.6 A followed text is governed by its caller -->
*Example:* the vector `t20:caller-governs-by-scope` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (24 lines, in the suite)
-- kitchen/AGENTS.md (13 lines, in the suite)
-- prices.md (16 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","N405","tone",""]
["state","valid"]
```
<!-- end of the example -->

**The code closure of a tool** is the file its `Script:` line names and every other file, the skill file itself excepted, at or below the folder of its `SKILL.md` that lies under no other instruction file's folder and is not of class `view`. A connector tool has no script, and its code closure is those other files. In uses(x) each file of a code closure enters by the edge `runs` for the script and `beside` for the others (3.7).

<!-- example: 3.6 The code closure of a tool -->
*Example:* the vector `e:closure-view-left-out` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (2 lines, in the suite)
-- booking/SKILL.md (14 lines, in the suite)
-- booking/page.md (2 lines, in the suite)
-- booking/quote.sh (1 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","N415","booking/page.md","no declared view"]
["state","valid"]
```
<!-- end of the example -->

**The digest of a tool, d(t),** is the SHA-256 of these lines, each ended by one line feed:

1. the line `tool <address>`;
2. the line `<sha256>  section`, over the lines of the tool's section as its `object` line delimits them;
3. sorted by path in byte order, one line `<sha256>  <path>` for each file of the code closure.

Each `<sha256>` is 64 lower-case hexadecimal digits, and d(t) is written `sha256:` and 64 such digits. d(t) is a function of a state, taken over the bytes as the state holds them; for a state taken from a git revision these are the bytes of its stored objects (3.1, Taking a state).

**Stage 4 errors.** A cycle of `Replaces:` lines (E313, at each rule that can reach itself); for some x, two different rules, both candidates for x, that each replace one rule which is itself a candidate for x, neither replacing the other through a chain (E314, at the address of the replaced rule, once; one rule that names the same rule in two `Replaces:` lines is one replacer and raises nothing); a `Mounts:` pin that differs from the digest of the mounted part (E321, at the address of the mounted part). "A cycle" and "through a chain" are read on the graph of all `Replaces:` lines among rules that are not out, whoever is a candidate for whom. E313 and E314 put out the rules that 3.2 (Containment) names.

<!-- example: 3.6 Stage 4 errors -->
*Example:* the vector `b10h:mount:wrong-pin` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# T
BASE: 2.0.
Mounts: k sha256:0000000000000000000000000000000000000000000000000000000000000000
-- k/AGENTS.md
# K
BASE: 2.0.
-- facts: the finding, out, gap and state lines
["finding","E321","k",""]
["gap","k",1,"E321","k","withheld"]
["out","package","k","E321","k"]
["state","partial",1,1]
```
<!-- end of the example -->

**Notices.** Each notice of this table is raised in stage 4, and each is an emptiness read from the facts: something written that has no effect today. On a partial state each is raised only as 3.2 (Notices on a partial state) says.

| Code | Place, argument | Raised when |
|---|---|---|
| N401 | the record, the way of working | the record's digest differs from the digest of need of its way of working today |
| N402 | the replacing rule, the replaced rule | a `Replaces:` line whose two rules are candidates together for no delivery target |
| N404 | the rule, the resolved address of the line's target | an `Applies to:` line that holds for no delivery target: there is no x in T, in or below the rule's part, for which the condition of clause 2 is true of this line (whether or not another line of the rule gives the reason first). Raised per line |
| N405 | the followed-only way of working | a followed-only way of working t that no way of working of W° uses, by the definition "x uses a way of working t" above. A self-link and a cycle among followed-only ways of working silence nothing; one cited tool silences it |
| N419 | the line of the link, the address of the target | a plain link from a way of working to a followed-only way of working that no `Follows:` line of the same source names: the link hands over to a text that is only followed, and adds nothing to a need |
| N421 | the way of working, the address of x | a way of working that a `Follows:` line names, with neither the mark nor a `Use when:` line; x is the first source in the order of the facts: it is followed and proposed for a task |

<!-- example: 3.6 Notices -->
*Example:* the vector `b4:u49-b-item-equals-file-stem` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.

## Ways of working

### Notes
Use when: (followed only)

t
-- notes.md
x
-- facts: the finding, out, gap and state lines
["finding","N405","notes",""]
["state","valid"]
```
<!-- end of the example -->

N404 and N405 read the one definition "x uses a way of working t", so they speak together: where N405 is raised for t, every scope line that names t has its N404. The converse does not hold and is not meant: N405 asks every way of working of the state, N404 only the delivery targets in or below the rule's part. A rule with no scope line always has its part as a target, so no notice is raised for it. They are notices and not errors because a folder under construction passes through them.

**Digests.** The digest of a file is the SHA-256 of its bytes. The digest of a thing's text is the SHA-256 of its lines (from its heading to its last line, as cut in 3.1; the last line is the last that is not blank, 3.4, The lines of a thing) joined by line feeds; for an information file, of its bytes. The **digest of a part** is the SHA-256 of the lines `<64 hex of the file's SHA-256>` (here without `sha256:`), two spaces, `<path relative to the part's folder>`, line feed, for every file of F' (3.1, Stage 0) at or below that folder that is not of class `view`, sorted by the bytes of the relative path. A part at or below which an entry is out by E116 with a `null` digest has `null` for the digest of the part. A view is in no digest of a part, in no code closure and in no need, so no pin, no digest and no record moves for a page. A file that stage 0 removed is in no digest, and inside a declared folder stage 0 removes nothing, so the digest of a package covers every file of its folder that is no dot entry and no view. Digests are written `sha256:` and 64 lower-case hexadecimal digits.

<!-- example: 3.6 Digests -->
*Example:* the vector `n:byte-order-private-use-part` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- /AGENTS.md
# Private
-- /x.md
# X
-- 😀.md
# a
-- facts: the finding, out, gap and state lines
["state","valid"]
```
<!-- end of the example -->

**Properties.** These statements follow from the clauses above; each is checked by vectors and, where it speaks of every edit, by the generators of the suite. For a partial state they hold for the sound delivery targets, and T12, T13 and T14 (3.2) say what a fault changes.

| | Statement |
|---|---|
| T1 order | The facts do not depend on the order in which files are met. |
| T2 inputs | The rules delivered to a delivery target x depend only on: the faces of the parts of chain(x); the faces of the parts those adopt from; the file of x; the files of the ways of working x uses; the heading lines of the information files x uses. |
| T3 monotony | Adding a rule that has no `Replaces:` line, with no new fault, removes no delivered pair. |
| T4 downward | A rule with no `Applies to:` line in part q is a candidate for every delivery target in or below q. |
| T5 exact effect | The rule added in T3 is delivered to exactly the delivery targets in or below its part and the parts adopting from it; nothing else changes. |
| T6 need | The digest of need changes for exactly the delivery targets whose delivered rules, used texts or own text changed. |
| T7 closed references | Both ends of every edge, and both members of every candidate, are addresses in the facts: the address of a `part`, `object` or `example` line, the path of a `file` line (for `runs` and `beside`), or a row address whose table has an `object` line. |
| T8 adoption | Adoption is one step: if q adopts from p and p adopts from o, q receives nothing of o by that. Adopting twice is adopting once. A part cannot adopt from itself or a part above it (E316). |
| T9 replacement | A rule is removed for x only by a candidate for x that names it. A chain keeps the last. Nothing is reinstated. A cycle is an error (E313). Two replacers of one rule for one target, neither replacing the other, are an error (E314). |
| T10 completeness | Two states with equal facts have equal bytes in every file that is not out by E116. |
| T20 follows | `uses(x)` and `need(x)` depend on the links of x by their form alone: a `Follows:` line adds its target and its closure, a plain link to a way of working adds nothing. |

T8 and T9 follow from the definitions of this clause. T10 follows from the `file` line, which carries the SHA-256 of each file's bytes, and holds unless SHA-256 collides.

### 3.7 The facts

**M** is the function from a state to its **facts**: a text, the same bytes for every conforming reader. Each fact is one line: a JSON array with no space after `,` or `:`, whose members are strings, whole numbers in ASCII digits, or `null`. A string is written in UTF-8 between double quotes with exactly these escapes and no other: `\"` for the quote, `\\` for the backslash, `\b` for U+0008, `\t` for U+0009, `\n` for U+000A, `\f` for U+000C, `\r` for U+000D, and `\u00` with two lower-case hexadecimal digits for every other character below U+0020. U+007F, `/` and every character above U+007F are written as they are. The lines are distinct, sorted by bytes, each ended by a line feed. Lines of files are counted as 3.1 says; a missing parent is `null`.

| Relation | Columns | Written for |
|---|---|---|
| `base` | format version, the version v(S) of the table the state needed, the count u(S) of characters the table does not hold (3.3) | every state |
| `file` | one line per file of F' (3.1, Stage 0): path, class (`face`, `skill`, `examples`, `information`, `view`), size in bytes, digest; `null` for the size and the digest of an entry out by E116 that could not be read | every state |
| `finding` | code, place, argument | every state |
| `state` | `valid`; `partial` with the number of error findings and the number of things with a gap; `none` with the code (3.2) | every state |
| `out` | kind of unit, address of the unit, code, place (3.2) | every state that is not `none` |
| `gap` | way of working or part, gap rule, code, place, `shown` or `withheld` (3.2) | every state that is not `none` |
| `free` | path, first line, last line, `text` or `comment`: one line per run of carried lines of a face outside its description and per whole-line comment (3.2, 3.4) | every state that is not `none` |
| `part` | address, parent, title, value of `BASE:` or empty, first and last line of the head, digest of the head, digest of the part | every state that is not `none` |
| `object` | address, kind (`rule`, `way`, `information`, `tool`), part, file, first line, last line, description, digest of its text | the things that are not out |
| `not-offered` | address of a followed-only way of working (3.6) | the ways of working that are not out |
| `example` | address, `route` or `tool`, part, file, line, request or inputs, what is expected | the examples that are not out |
| `name` | address, other name | the things that are not out |
| `field` | address, token, value, line: for `BASE`, `Views` (the view and its language, below), `Ignore` (at the root part alone), `Due`, `May be replaced`, `Use when`, `Follows`, `Names`, `Table`, `Ranges`, `Decides`, `Record` (the digest), `Script`, `Connector`, `Input`, `Effect`, for `Pin` on a mounted part, and for `title`, `name` and `description`, which are no tokens (below) | the things that are not out |
| `meta` | address, key, value, line: one line for each `Meta:` field line, for each opaque key of the header of a skill file (3.4, clause (f)), and for each line taken from the header of an information file (The `meta` line, below) | the things that are not out |
| `edge` | from, label, to, and for a dark reference its cause: `follows`, `hands-to`, `cites`, `mentions`, `applies-to`, `replaces`, `adopts`, `mounts`, `records`, `tests`, `runs` (tool to script), `beside` (tool to another file of its code closure) | the references and lines of things that are not out |
| `ref` | file, line, first column, last column, use, target, and for a dark reference its cause: where each reference is written | as `edge` |
| `row` | address of a table or of a tool, line, `header` or `row`, then one column per cell; or a row address, line, `answer` | the tables and tools that are not out |
| `section` | part, `rules` or `ways-of-working`, line | the known sections of faces that are not out |
| `candidate` | rule, delivery target, reason | sound delivery targets (3.2) |
| `delivered` | rule, delivery target | sound delivery targets |
| `replaced` | rule, delivery target, replacer | sound delivery targets |
| `uses` | way of working, thing used | sound ways of working of W° |
| `need` | delivery target, digest | sound delivery targets |
| `provisional` | `delivered`, x, rule, how; or `uses`, x, thing (3.2) | delivery targets with a gap that are not out |

<!-- example: 3.7 The facts -->
*Example:* the vector `s13:f13-section-twice` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.

## Rules

### When a

Text.

## Rules

### When b

Text.
-- facts: the finding, out, gap and state lines
["finding","N411","AGENTS.md:10",""]
["finding","N414","AGENTS.md:10","doubled heading"]
["state","valid"]
```
<!-- end of the example -->

<!-- example: 3.7 M -->
*Example:* the vector `n:byte-order-file-lines` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
-- Ａ.md
# b
-- ￼.md
# c
-- 𐀀.md
# d
-- 😀.md
# a
-- facts: the finding, out, gap and state lines
["state","valid"]
```
<!-- end of the example -->

A state `none` holds the `base` and `file` lines, the finding of unit `root` and its `state` line, and no other line (3.2, Units).

The forms of four of these lines, as every conforming reader writes them: an `edge` or a `ref` line of a dark reference ends with two more members, the code and the place of its cause, after the columns of the table (`["edge","reception/booking","cites","prices.md#deposit[club,12]","E201","prices.md:18"]`); a `provisional` line is `["provisional","delivered",<x>,<rule>,<how>]` or `["provisional","uses",<x>,<thing>]`; the `state` line of a partial state is `["state","partial",<n>,<m>]`, n the number of error findings and m the number of things with a gap, two whole numbers and no list; the `state` line of a valid state is `["state","valid"]`, with no other member.

**The facts are the one interface.** Everything a program needs to answer a question about a state is in the facts: no program above a reader parses a file of the state a second time. The facts hold no text of any file; a program that prints or rewrites text takes the lines, and for a reference the columns, that the facts name, and reads nothing else of the grammar. If a question cannot be answered from the facts, either the facts lack a line, which is a defect of this clause, or the question is none that the format supports. Three questions are of the second kind and are named here so that nobody builds them on a second parser. The first: what an out unit holds. Its facts say which unit is out, by which finding, at which place; a program prints its bytes as text that was not read, and nothing of its things can be relied on until it is repaired. The second: which row of a table answers values that no reference of the state names. The facts give every row of every table with its cells (`row`, below), so a program can show the table and can search it; that its search is the search of 3.5, step 7, is then the program's claim and not the reader's, and a program that needs the reader's answer writes the row address into a state and reads the `answer` line. The third: which entries stage 0 removed (3.1). They are outside the state that the facts describe: the facts hold each pattern, as a `field` line `Ignore`, and no line for an entry that a pattern removed. The principle is about what is read. A program that writes a file reads that file's lines and writes them again; the facts tell it which lines and, for a reference, which columns. The table above lists columns. The tables below say **what produces each line**.

**The `object` line of each kind of thing.** Four kinds stand in the third member: `rule`, `way`, `information`, `tool`. Place decides kind (3.1, Folders), so a table and a record are `information` objects. "Lines a to b" means the lines of the file as cut in 3.1; the digest of lines is the SHA-256 of those lines joined by line feeds, with no line feed after the last. The column Address is an index of the table of addresses of 3.5, which is the statement.

| Thing | Kind | Address | File | First line | Last line | Description | Digest |
|---|---|---|---|---|---|---|---|
| rule | `rule` | part, `#`, slug | the face | its heading | its last line: the last line that is not blank before the heading that ends the item | the title of its heading (the condition) | of lines first to last |
| way of working written as a heading | `way` | part path, `/`, slug (at the root: the slug) | the face | as a rule | as a rule | its when value without the mark (3.6), or empty | of lines first to last |
| skill folder | `way` | the folder's path | its `SKILL.md` | 1: the header is inside | the last line of the file that is not blank | its when value without the mark (3.6), or empty | of lines 1 to last (not of the file's bytes: line endings and blank lines at the end do not count) |
| tool | `tool` | skill folder, `#tool-`, slug of its name (3.4, a skill file, step 5) | the `SKILL.md` | its heading | the last line that is not blank before the next heading of level 1 or 2, or before the end of the file | the whole title, `Tool: quote` | of lines first to last |
| information file ending in `.md` | `information` | its path | itself | 1, or 0 if the file has no byte | the number of its lines | empty | of the file's bytes |
| any file not ending in `.md` | `information` | its path | itself | 0, whatever its bytes | 0 | empty | of the file's bytes |
| passage | `information` | file, `#`, slug | the file | its heading | the last line that is not blank before the next heading of the same or a higher level, or before the end of the file | the title of its heading | of lines first to last |
| record | `information` | as a passage | as a passage | as a passage | as a passage | as a passage | as a passage |
| table | `information` | as a passage | as a passage | as a passage | as a passage | as a passage | as a passage |

A passage is an `information` object with a `#` in its address; a record is an `information` object with a `Record` field line, and a table is an `information` object with a `Table` field line. Every table that has an `object` line has its `Table` field line, since an E221 or an E222 on that line puts the passage out (3.2), and an `information` object with both lines is none, since E272 puts it out (3.4, an information file, step 3). The part column of every object is the address of the part that holds its file: the nearest folder with a face at or above it, or `.`. A view has a `file` line and no `object` line. An examples file has a `file` line and no `object` line; its examples have `example` lines. A row has no `object` line: its address appears as the target of `cites` and `uses`, it is an address in the facts in the sense that its table has an `object` line, and the line of the table that answers it is on a `row` line (below).

**The `part` line.** Address; the parent (the nearest part above, `null` for the root); the title; the value of the `BASE:` line as written, or the empty string; first line of the head, 1, or 0 for a face of no bytes: the head starts at line 1 of the face also when comments or blank lines stand before the title, and the digest of the head covers those lines; last line of the head, the last line that is not blank before the first heading of level 2 or before the end of the face (3.4, The lines of a thing); the digest of those lines; the digest of the part (3.6).

**The `field` line.** Address, token, value, and the number of the line that holds the field line in its file. Each field line of the tokens named in the table gives one line, so two `Due:` lines with one value are two facts. The line gives the order: the inputs of a tool are its `Input` lines in the order of their line numbers. For `Pin` the address is the mounted part and the line is the line of the accepted `Mounts:` line, in the face of the holder, which the `mounts` edge names. The file of every other field line is the file of the object at the address, and for a part its face. For `Ignore` the address is `.`, since the token stands in the head of the root's face alone, and the value is the pattern as written: a name, or `/` and a path from the root, in which `*` is a character and no wildcard (3.1, Stage 0). Like every structural line it is in the facts of every state that is not `none` while the root's face is not out, although the pattern did its work at stage 0. Where the root's face is out, the `file` lines are still those of F', so a pattern shows only in the files that have no line. For `Effect` the value is the whole value of the line, the capability, the parenthetical if there is one, the colon and the description, as one text; a program that needs the parts cuts it by the grammar of 3.4, which makes one cut possible. For `Follows` the value is the reference as written. For `Views` the address is the part whose `BASE:` line declares the view, the line is that of the `BASE:` line, and the value is the view name, one space and the code of the language of the form of `Views:` written there (`en`, `fr`, `de` or `it`, 3.9); a `BASE:` line that declares no view, or a view that is not known, gives no `Views` line. Every token is written in its canonical English form, whatever form the line uses (3.3).

**Every field line of a thing that is not out is in the facts with its line.** A field line of a field block gives a `field` line, a `ref` line, a `meta` line, or a pair: `Adopts`, `Applies to` and `Replaces` give a `ref` line (and an edge); `Mounts`, `Record`, `Script` and `Follows` give a `ref` line and a `field` line (`Pin`, `Record`, `Script`, `Follows`); `Meta` gives a `meta` line (below); every other token gives a `field` line. Three of them have a line that is easy to overlook: `BASE`, at the address of the part, with the value as written; `Use when`, at the address of the item; `Names`, at the address of the item or of the skill folder, one line per field line, so the same name written on two lines is one `name` line and two `field` lines. So a program that removes, rewrites or adds a field line knows from the facts which line it is and where the block is, and reads no line to find it.

**The `meta` line.** `["meta",<address>,<key>,<value>,<line>]`: what an author, or another tool, wrote about a thing in words of their own. The format carries it and reads nothing in it. Three sources give it, and this table is the whole list.

| Source | Address | Key | Value | Line |
|---|---|---|---|---|
| a `Meta:` field line of a field block (3.4) | the thing the block belongs to: the part for a head, the item, the skill folder, the tool, the passage | the key of the value | the text after the key's colon and the spaces and tabs that follow it | the line of the field line |
| an opaque key of the header of a skill file (3.4, clause (f)) | the skill folder | the key as written, unquoted if it is a quoted key; `<key>.<sub>` for a sub-key of a mapping of rule 2 | the value that rules 1 to 4 of clause (f) give | the line of the key, or of the sub-key |
| a line of the header of an information file (3.4, an information file, step 1) | the file | the key | the value, unquoted | the line of that line of the header |

<!-- example: 3.7 The `meta` line -->
*Example:* the vector `rc1:meta-02-duplicate-keys-all-emitted` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0.
Meta: tag: alpha
Meta: tag: beta
Meta: tag: alpha
-- facts: the finding, out, gap and state lines
["state","valid"]
```
<!-- end of the example -->

One line of a file gives at most one `meta` line, and one key on two lines gives two. The line number is exact, and it tells the sources apart where one address has two: at the address of a skill folder a line of the header lies between the two `---` lines, from line 2 to the line before the closing `---`, and a `Meta:` field line lies below the header, under the title or at the first line of the body. At the address of an information file every `meta` line comes from the header, since a `Meta:` field line of that file stands in a passage and has the passage's address. So a program that rewrites a `meta` line knows which line of which file it is, and whether to write `Meta: key: value` or `key: value`.

**Lines that are no field lines**, of three words, are given in the same form, with a word in lower case in the place of the token, which no token is, so nothing can be mistaken:

| Word | Address | Value | Line |
|---|---|---|---|
| `title` | a part | the title of its face, as on the `part` line | the line of the one heading of level 1 |
| `title` | a skill folder whose file has a title (3.4, a skill file, step 4) | the title | the line of that heading; a skill folder without a title has no such line |
| `name` | a skill folder | the value of the key `name` of its header, unquoted | the line of the header that starts with `name:` |
| `description` | a skill folder | the value of the key `description`, unquoted, as on the `object` line | the line of the header that starts with `description:` |

These two kinds of thing are the ones whose first line is not their title: a face may start with inert or blank lines, and the object of a skill folder starts at the header. For every other thing with a heading (a rule, an item, a tool, a passage) the title is on the first line of the `object` line. A sub-key of a mapping is indented and is neither of the two keys.

**The `row` line** gives the cells of a table, so that a program can show, search and write a row without cutting a line. For every table (an `information` object with a `Table` field line, whose table passed the checks of 3.4), and for every tool whose examples table passed the check of 3.4: one line for the header row, `[<address of the table or of the tool>, <line>, "header", <cell>, ...]`, and one for each row after the delimiter row, `[<address>, <line>, "row", <cell>, ...]`. The cells are the values of 3.4 (A table): cut at each `|` that no `\` stands before, trimmed, `\|` given as `|`; every column of the table is there, also one that no `Table:` or `Decides:` line names; an empty cell is the empty string. The lines have as many members as the table has columns, plus four. The delimiter row has no line: it is the line after the header. For a tool the cells are those of its examples table, the inputs in the order of the columns and `gives` last, and a row that E282 would refuse is in no valid state. So nobody splits column 7 of an `example` line again: the cells of the example at line n are the `row` line of the tool at line n.

**The row that answers.** For each row address that is the target of an edge or of a `ref` line: `[<row address>, <line>, "answer"]`, where the line is the line of the one row of the table that answers the values (3.5, step 7). Two spellings that the resolver gives as two addresses (`[club,12]` and `[club,012]`) are two lines. An address that no reference of the state names has none.

**The `section` line.** For each section of a face that the grammar reads (3.4, a face, step 5): `[<part>, <slug of the section>, <line of its heading>]`, the slug being `rules` or `ways-of-working`, whatever the language of the heading (3.3). A part has at most one line of each. A section with no item has its line, which is how a program knows where a first rule goes; a part without the section has none, and a program that adds the first rule of a part writes the section after the last line of the face.

**The `ref` line** says where a reference is written, so that a program can show it, follow it and write it again without reading the grammar. There is one line for each reference of the state that names something inside the state, one for each dark reference (3.2, Dark), whose target is the address it names, or the reference as written when it names nothing, and one for each `Script:` value: the path of the file; the number of the line; the columns of the first and of the last character of the reference as written, counted in characters from 1 on that line as 3.1 cuts it; the use; and the address named, as on the edge that the reference gives. A character is one Unicode scalar value, so a letter outside the Basic Multilingual Plane counts once and a combining mark counts as its own character.

| Use | The reference as written | Target |
|---|---|---|
| `link` | the destination of a link that the inline scan read (3.4): the characters between `<` and `>` if it is written in angle brackets, otherwise the characters up to the space, tab or `)` that ends it, a `)` that closes a `(` of the destination not ending it. Percent escapes are counted as written; a title is not included | the address named; a row address for a row |
| `Adopts`, `Applies to`, `Replaces`, `Follows` | the whole value of the field line | the address named |
| `Mounts`, `Record` | the value up to the space before `sha256:` | the package; the way of working |
| `Script` | the whole value | the path of the script, as on the `runs` edge |
| `example` | each target of a line of an examples file, trimmed | the way of working |

A link to something outside (a scheme) gives no line, the target `none` gives none, and an example of a tool gives none: its `tests` edge is written nowhere. Two references on one line are two lines, and the same destination written twice is two lines, which is how `ref` differs from `edge`. To write a reference again a program replaces the characters first to last by another text of the same use; what that text must be is in 3.4 for a destination and in 3.5 for an address, and which spelling it takes is the program's choice.

**Every `edge`, by label.** There are no other edges.

| Label | From | To | Produced by |
|---|---|---|---|
| `follows` | a way of working | a way of working | each `Follows:` line, and a plain link to a target that a `Follows:` line of the same source names (3.5, the label table) |
| `hands-to` | a way of working | a way of working | a link in its text to a target that no `Follows:` line of the source names |
| `cites` | a way of working | information, a passage, a table, a record, a row address, a tool | a link in its text |
| `mentions` | whatever the link stands in: a part (for its head), a rule, a skill folder's or an item's way of working, a passage, an information file | whatever the link names | every other link |
| `applies-to` | the rule | the resolved target | each `Applies to:` line |
| `replaces` | the replacing rule | the replaced rule | each `Replaces:` line |
| `adopts` | the adopting part | the part or rule named | each `Adopts:` line |
| `mounts` | the holding part | the package | each accepted `Mounts:` line; the same line gives the `field` line `Pin` on the package |
| `records` | the record | the way of working | its `Record:` line |
| `tests` | an example of finding | each of its resolved targets | each target of the line; `none` gives no edge |
| `tests` | an example of a tool | its tool | each row of the tool's table |
| `runs` | the tool | the path of the script | its `Script:` line |
| `beside` | the tool | the path of each other file of its code closure (3.6) | the code closure |

The same pair with the same label is one line, however often it is written. A link in the text of a tool section is a link of the skill folder's way of working (3.4, a skill file, step 7). A link to something outside (a scheme) gives no edge.

**The `example` line.** For an example of finding: address (examples file, `#`, slug of the request); `route`; the part of the examples file; the file; its line; the request, trimmed; what is expected. For an example of a tool: address (the tool, `[`, the input cells joined by commas, `]`); `tool`; the part; the skill file; the line of the row; the input cells, one per `Input:` line in the order of the lines, joined by a line feed; the `gives` cell. A cell can hold a comma and cannot hold a line feed, so column 7 gives each cell back and the address does not: a tool with no input has the empty text there, and so has a tool with one input whose cell is empty, which the number of `Input` lines tells apart.

**Written forms in the facts** (F4), column by column (counting columns 1-based from the relation name in column 1):

- `field` for `Table`, `Ranges`, `Decides`: the names, trimmed, joined by a comma and a space. For `Follows`: the value as written. For `Views`: the view name, one space and the language code. For `Due`: the value as written. For `May be replaced`: the empty string. For `Record` and `Pin`: `sha256:` and the digest. For `Input`, `Script`, `Connector`, `BASE`, `Use when`, `Names`: the value as written, which is the value of the field line, trimmed (3.4). For `title`: the title as 3.4 takes it from the heading. For `name` and `description`: the value after unquoting.
- `field` for `Ignore`: the pattern as written, which is the value of the field line, trimmed, with its leading `/` if it is a path from the root; nothing in it is expanded or decoded. The address is `.`.
- `field` for `Effect`: the whole value as written, trimmed: the capability, then the space and the parenthetical if the line has one, then the colon, the spaces or tabs after it as they stand, and the description. The facts do not split it.
- `meta`: column 2 is the address; column 3 is the key as written, or the key, a full stop and the sub-key for a mapping of rule 2 in the header of a skill file; column 4 is the value: for a `Meta:` line the text after the key's colon and the spaces and tabs that follow it, with the trailing ones already gone, for an opaque key of a skill file the value that clause (f) gives, which may be the empty string or `sha256:` and 64 digits, and for a line of the header of an information file the value after unquoting; column 5 is a whole number, the line.
- `row`: each cell as 3.4 gives it. `section`: the slug.
- `example`, route: column 7 is the request, trimmed. Column 8 is `none`, or the targets as written (not resolved), trimmed, joined by a comma and a space. The resolved targets are the `tests` edges.
- `example`, tool: column 7 is the input cells joined by a line feed (written `\n` in the JSON string); column 8 is the `gives` cell.
- `field`: column 5 is a whole number, the line of the field line. `ref`: column 2 is the file path; columns 3, 4 and 5 are whole numbers (the line, the first column and the last column).
- `object` for an information file of no bytes: first and last line 0 and 0.
- `part`: column 5 is the value of the `BASE:` line as written, or the empty string.
- `finding`: the place and the argument are those of the code's row in the register (3.8). The argument is the empty string except for the codes whose row names one.
- `base`: column 2 is the string `2.0`; column 3 is v(S), a string, and column 4 is u(S), a whole number (3.3).

**A findings line, in full.** `["finding","E220","reception/AGENTS.md:9","en"]`: code, place, argument. One line per distinct triple (F1).

**Two whole outputs.** The facts of the vectors `text:2` (one face, a price list with a decision table, an examples file and a page) and `text:3` (a part below the root, a skill folder with a header, a tool with a script and an example, a table cited by row, a record, a file that is not Markdown, a mounted package that is adopted, a replaced rule) are in `suite/vectors.jsonl` and can be inspected by eye before running the full suite.

### 3.8 The register of findings

E is an error and N is a notice. A state with an error finding is partial or none (3.2); a notice changes no state. There are 98 codes: 73 errors and 25 notices. The table below is the register: one row per code, with its stage, its unit (3.2), the place of its finding, its argument and its cause. It is normative, and as data it is the file `codes.tsv` of the suite, with the columns code, stage, unit, form of the place, argument, causes, since and withdrawn-in. No code is raised in a stage its row does not give, and no finding has a place or an argument of another form than its row says. The columns Stage, Unit, Place, Argument and Causes are the statement of those things, and a clause that repeats one of them points here. The column Cause is an index: it names the code in a few words, the clause that raises the code states when it is raised, and nothing is decided by the words of that column.

A code may hold a closed set of **causes**, written in the column Causes; each of its findings carries one of them as its argument. A place has one of four forms. **path**: a path of the state. **path:line**: a path, `:`, and a line number in ASCII digits, counted from 1. **address**: an address of 3.5. **`.`**: the root. Which form a place has follows from the code and the clause that raises it, so a path that itself ends in a colon and digits is not ambiguous. An argument is the empty string unless the row names one. "Line" in the column Place means path:line with the line the row describes. A unit `by-place` is given by 3.2 (The unit of a code, by place).

**Withdrawn codes.** E112, E114, E210, E211, E223, E231, E236, E237, E238, E241, E254, E303, E410, E411, N403 and N406 are withdrawn (E210 and E211 became the notices N425 and N426 in 2.0): their rows stay in `codes.tsv` with the edition in the column withdrawn-in, and their numbers are never reused. N417 is not assigned. Two rules stand nowhere else: a heading of level 4 or deeper inside an item is text of the item; and a reference that names a view names nothing (E302, or N408 in carried text).

**Messages.** The messages are no part of this text. Where a clause of this text names the repair of a code (E115, E213, E255, N401, N411, N412, N415, N416, N419, N421, N427, N429), the message of that code carries that repair.

| Code | Stage | Unit | Place | Argument | Causes | Cause |
|---|---|---|---|---|---|---|
| E101 | 1 | `entry` | path of the entry |  |  | not a regular file: a symbolic link or a special file |
| E102 | 1 | `entry` | path up to and including the segment |  |  | a name not in form C |
| E103 | 1 | `entry` | path up to and including the segment |  |  | a name with an invisible character or a default-ignorable reserved code point, U+FFFD, a backslash, a number sign, a colon, a final full stop or space, or a device name of `names-refused.tsv` |
| E104 | 1 | `entry` | path of the smallest name of the group |  |  | two or more names in one folder equal after folding; every name of the group is out |
| E105 | 1 | `entry` | path up to and including the segment |  |  | near miss of a reserved file name, that name in the singular or the plural, or a short form of it in `names-refused.tsv` |
| E106 | 1 | `entry` | path up to and including the segment |  |  | near miss of the extension `.md` |
| E107 | 1 | `file` | path of the file |  |  | not UTF-8 (the only finding of that file); the file is out |
| E109 | 1, 2 | `by-place` | the path of the file; on a line of a table or a record, that line |  |  | text not in form C, by place (3.2) |
| E111 | 1, 2 | `by-place` | line of the first refused character | `U+` and its code point |  | a refused character in a text, by place (3.2) |
| E115 | 1, 2 | `by-place` | by place: the path, or the line | `U+` and the code point |  | a character the reader's table does not hold (class U), where a text binds or names (3.3) |
| E116 | 1 | `entry` | path of the entry | the reason |  | an entry that could not be read, or a text too large for this reader (3.2) |
| E201 | 2 | `file` | line that opens the fence |  |  | a fence never closed |
| E202 | 2 | `file` | line that opens the comment |  |  | a comment never closed |
| E203 | 2 | `item` | first line of the comment; the line that holds `<!--` |  |  | in an item of an instruction file or an examples file, a comment that is not a whole-line comment, or `<!--` inside a live line |
| E204 | 2 | `item` | the line |  |  | a heading-like line that is no heading |
| E205 | 2 | `item` | the line of hyphens or equals signs |  |  | an underline directly under a line of text |
| E206 | 2 | `item` | the line |  |  | a heading with no title |
| E207 | 2 | `item` | the line |  |  | a footnote definition (`[^label]: text`); a link by reference definition is N428 |
| E208 | 2 | `item` | the line |  |  | a link malformed after `](` |
| E209 | 3 | `by-place` | line of the reference |  |  | a reference that starts with `/`, or a field or an example's target with a scheme |
| E212 | 2 | `item` | the line |  |  | inside an item, a line that starts an HTML block of types 1 to 7 (3.4) |
| E213 | 2 | `item` | the line |  |  | a heading of level 1 inside an item of a known section of a face (3.4, a face, point 5) |
| E220 | 2 | `item` | the line | the language tags of the forms of the token that have the key of the line, joined by a comma and a space |  | a field token out of place, `Follows:` included; for a field that annotates, N429 (3.4) |
| E221 | 2 | `item` | each line after the first |  |  | a field more than once where one is allowed |
| E222 | 2 | `by-place` | the field line |  |  | a value outside its grammar; at the format value of the root's `BASE:` line the folder is no BASE folder; for a field that annotates, N429 (3.4) |
| E224 | 2 | `item` | the heading line |  |  | a field token, or `May be replaced.`, in a heading of an instruction file |
| E230 | 2 | `file` | path of the face | the line that breaks the rule, or empty |  | a face whose first line that is not blank or a whole-line comment is not one title of level 1 |
| E232 | 2 | `root` | `AGENTS.md` |  |  | the root has no face, or its face has no `BASE:` line; the folder is no BASE folder |
| E234 | 2 | `root` | the `BASE:` line |  |  | another format version; the folder is no BASE folder |
| E239 | 2 | `item` | the heading line |  |  | a heading with an empty slug |
| E240 | 2 | `item` | the heading line of the item |  |  | an item none of whose lines counts (3.4, a face, step 7) |
| E250 | 2 | `file` | path of the file |  |  | a header missing or not closed, or refused by the header scanner (3.4, clauses (c) to (g)), with the clause and the form in the message |
| E251 | 2 | `file` | path of the file |  |  | a link in the value of `name` or `description` |
| E252 | 2 | `file` | path of the file |  |  | `name` is missing or is not the folder's name |
| E253 | 2 | `file` | path of the file |  |  | no description |
| E255 | 2 | `file` | path of the file |  |  | a header key that starts with `base-`, `metadata.base-kind` included |
| E256 | 2 | `item` | the heading line |  |  | near miss of a tool heading |
| E260 | 2, 3 | `item` | the later heading line |  |  | two headings of one file with one slug: in an instruction file when both open items or one is a tool heading, or in an information file or the body of a skill file when a reference names the address (stratum 3a) |
| E261 | 2 | `file` | path of the skill file |  |  | a folder that holds a face and a skill file; the skill file is out, the face stays |
| E262 | 2 | `file` | path of the inner skill file or face |  |  | a skill folder or a part inside a skill folder |
| E263 | 2 | `file` | `SKILL.md` |  |  | a skill file at the root |
| E270 | 2 | `item` | the heading line of the passage |  |  | `Table:` and no table follows |
| E271 | 2 | `item` | the heading line of the passage |  |  | a named column missing, an empty name or a name twice |
| E272 | 2 | `item` | the heading line of the passage |  |  | `Ranges:` or `Decides:` without `Table:`, `Record:` with `Table:`, or `Ranges:` naming no key column |
| E273 | 2 | `item` | the heading line of the passage |  |  | an empty key cell, or two rows with one key |
| E274 | 2 | `item` | the heading line of the passage |  |  | a cell that is no value of a range column, numbers mixed with dates, or different units in one column |
| E275 | 2 | `item` | the heading line of the passage | the witness: the smallest combination that no row answers, written as 3.4 says (The witness of a decision table) |  | a combination that no row answers |
| E276 | 2 | `item` | the heading line of the passage | the witness: the smallest combination that more than one row answers, then ` (lines <l1>, <l2>)` with the two smallest lines of such rows (3.4, the same clause) |  | a combination that two rows answer |
| E277 | 2 | `item` | the heading line of the passage | the number of combinations, in decimal digits (3.4, An information file, step 4) |  | more than 100,000 combinations |
| E278 | 2 | `item` | the heading line of the tool |  |  | a tool's table does not fit its inputs |
| E279 | 2 | `item` | the heading line of the tool |  |  | not exactly one of `Script:` and `Connector:` |
| E280 | 2 | `file` | path of the file |  |  | an examples file outside a part's folder |
| E281 | 2 | `item` | the line |  |  | a line of an examples file that is no example |
| E282 | 2 | `item` | the later line |  |  | an example twice (two requests with one slug; two rows of a tool with equal inputs) |
| E300 | 3 | `by-place` | line of the reference |  |  | a reference that leaves the folder |
| E301 | 3 | `by-place` | the address |  |  | two things with one address; each is out (stratum 3a) |
| E302 | 3 | `by-place` | line of the reference | the reference as written: the text that the column "The reference as written" of the `ref` table (3.7) defines for its use, not decoded (3.5, the resolver) |  | a reference that names nothing, a view included |
| E305 | 3 | `by-place` | line of the reference |  |  | a fragment that is empty or is not its own slug |
| E306 | 3 | `by-place` | line of the reference |  |  | a row address on what is no table, or that no row or several rows answer |
| E310 | 3 | `by-place` | line of the reference |  |  | a reference to the wrong kind; a `Record:` line or an example target that names a followed-only way of working; a `Follows:` line that names its own way of working |
| E311 | 3 | `item` | line of the scope line |  |  | a scope outside the rule's part |
| E312 | 3 | `item` | line of the `Replaces:` line |  |  | replacing a rule that is not marked `May be replaced.` |
| E313 | 4 | `item` | address of each rule on the cycle |  |  | a cycle of replacements; each rule on it is out |
| E314 | 4 | `item` | address of the replaced rule |  |  | two different replacers of one rule for one delivery target; each rule of the conflict is out |
| E316 | 3 | `item` | line of the `Adopts:` line |  |  | adopting what is already above |
| E317 | 3 | `item` | line of the `Adopts:` line |  |  | adopting a rule with a scope line |
| E318 | 3 | `item` | line of the scope line |  |  | a scope naming the rule's own part |
| E320 | 3 | `by-place` | line of the `Mounts:` line |  |  | a mount line that fails for any reason; the folder it names is out as a package |
| E321 | 4 | `package` | address of the mounted part |  |  | the pin of a mounted part differs from its digest; the package is out |
| E322 | 3 | `package` | path of the package's face |  |  | a declared folder below the root that no `Mounts:` line read names; it is out as a package |
| E324 | 3 | `package` | line of the reference |  |  | a reference out of a package |
| E325 | 3 | `package` | path of the dot entry |  |  | a dot entry in a package, but a file the system writes by itself (N423) |
| E341 | 3 | `item` | line of the `Script:` line |  |  | a script that is not an information file of the skill folder |
| N401 | 4 | `none` | address of the record | address of its way of working |  | a record whose need is not its way of working's need today (3.6); on a partial state, N418 |
| N402 | 4 | `none` | address of the replacing rule | address of the replaced rule |  | a replacement that meets its rule for no delivery target |
| N404 | 4 | `none` | address of the rule | resolved address of the line's target |  | a scope line that holds for no delivery target in or below the rule's part (3.6, clause 2) |
| N405 | 4 | `none` | address of the way of working |  |  | a followed-only way of working that no way of working of W° uses (3.6) |
| N407 | 2 | `none` | address of the tool |  |  | a tool with no `Effect:` line: its level is `unknown` (3.4) |
| N408 | 3 | `none` | the line | the code, a space, the reference as written |  | a refused reference in carried text (3.2) |
| N409 | 1 | `none` | the line | `U+` and the code point |  | a character of class I or U in carried text (3.2) |
| N410 | 2 | `none` | first line of the comment |  |  | a whole-line comment, not read; none for an SPDX header (3.4) |
| N411 | 2 | `none` | first line of the run |  |  | free text of a face, one notice per run of carried lines; for the title `Know-how` the message names the repair (3.4) |
| N412 | 2 | `none` | the line | the cause | `carried field`, `item field`, `near mark` | a line that looks like a field and is read as text: `carried field`, `item field`, `near mark` (3.4, 3.6) |
| N413 | 2 | `none` | path of the skill file | the key |  | a header key that a harness reads as a permission (3.4, clause (g)) |
| N414 | 1, 2 | `none` | the line | the cause | `not form C`, `refused markdown`, `no slug`, `doubled heading`, `html block` | text carried as written: `not form C`, `refused markdown`, `no slug`, `doubled heading`, `html block` (3.2, 3.4) |
| N415 | 2, 3 | `none` | the path, or the `BASE:` line | the cause | `no declared view`, `unknown view` | a view where no declared view writes one (`no declared view`), or a view name that is not known (`unknown view`) (3.9) |
| N416 | 3 | `none` | path of the file |  |  | a file without the mark of a view at a page path: a hand file (3.9) |
| N418 | 4 | `none` | address of the record | the code and the place of the first gap |  | a record whose way of working has a gap: not checked (3.2) |
| N419 | 4 | `none` | line of the link | address of the target |  | a plain link that hands over to a followed-only way of working (3.6) |
| N420 | 1 | `none` | path of the file | the reserved name |  | a conflicted copy of a reserved name (3.1) |
| N421 | 4 | `none` | address of the way of working | address of the first source |  | a way of working that a `Follows:` line names, with neither the mark nor a `Use when:` line (3.6) |
| N422 | 2 | `none` | the line | the key |  | a line of the header of an information file whose key starts with `base-`, reserved: not read (3.4) |
| N423 | 3 | `none` | path of the file |  |  | a file the system writes by itself inside a package, outside the format: in place of E325 (3.1) |
| N425 | 3 | `none` | line of the code span | the trimmed content of the span |  | a code span that names a file, a part or a skill folder: no reference (3.4, Paths in code spans) |
| N426 | 3 | `none` | the line (once per line) | the first would-be destination that names something, as written |  | in an instruction file, a would-be link whose destination names something (3.4, Would-be links) |
| N427 | 3 | `none` | line of the link | the reference as written |  | a link to a plain folder: it brings no text (3.5, the resolver, step 5) |
| N428 | 2 | `none` | the line |  |  | a link by reference definition, read as text (3.4, Reference definition) |
| N429 | 2 | `none` | the field line | the canonical word of the field |  | a field that annotates (`Due`, `Meta`, `Names`) out of place or with a value outside its grammar: not read, and the item stays in force (3.4, Tokens out of place) |

### 3.9 Views

`pages-3` is an optional generated view. One sentence rules every finding about it: **no finding about a page is an error, except a fault of its entry (E101 to E106, E115, E116), which holds for any path.** A page that is stale, missing, edited, damaged or misplaced is a notice, or no finding of M at all. It changes no state line, no digest, no pin and no need.

<!-- example: 3.9 Views -->
*Example:* the vector `s7:page-title-brackets` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# Hut
BASE: 2.0. Views: pages-3.
-- a/AGENTS.md
# A [x] \\ b

## Ways of working

### W
Use when: x

t
-- facts: the finding, out, gap and state lines
["state","valid"]
```
<!-- end of the example -->

**The declaration.** A root, or a package, declares the view on its `BASE:` line: `BASE: 2.0. Views: pages-3.` (3.4, the row of `BASE:`; one view, `pages-3`; a value outside the grammar is E222, 3.2, The unit of a code, by place, clause 7). Another view name, or two, is read as no declaration, with N415 (`unknown view`) at that line and N415 (`no declared view`) for each page file left behind. The declaration that **governs** a part is the `BASE:` line of the innermost package that holds the part, or the root's. A folder that declares nothing has no page.

<!-- example: 3.9 The declaration -->
*Example:* the vector `p:view-without-full-stop` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (23 lines, in the suite)
-- kitchen/AGENTS.md (8 lines, in the suite)
-- prices.md (16 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","E222","AGENTS.md:2",""]
["state","none","E222"]
```
<!-- end of the example -->

**What a page is on disk.** A **view** is a `.md` file whose bytes start with the 15 bytes `<!-- BASE view ` and whose name is not reserved for an instruction or examples file (3.1, Classes of files). A **page path** is `INDEX.md` in the folder of a part whose governing declaration names the view. A **page** is a view at a page path. M does not parse a view: it reads its first 15 bytes and its path and tests nothing else of it, so no byte of a page can raise a finding. The first line of a page is **the view mark**, `<!-- BASE view pages-3 sha256:<digest> -->`, where the digest is the SHA-256, in 64 lower-case hexadecimal digits, of the text after the line end of the mark, with each CR LF read as LF. A page is written with LF and compared in that reading. A page whose mark does not hold the digest of its text was edited by hand.

<!-- example: 3.9 Where a page stands -->
*Example:* the vector `b9b:274-A3-a-hand-written-INDEX-md-where-a-page-sta` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md
# R
BASE: 2.0. Views: pages-3.
-- INDEX.md
hello
-- facts: the finding, out, gap and state lines
["finding","N416","INDEX.md",""]
["state","valid"]
```
<!-- end of the example -->

**One function.** `page(q, M(S))` gives the bytes of the page of the part q from the facts of the state S, and from nothing else. A page file is the mark line and those bytes. `pages(S)` is the set of pairs (page path, mark line and `page(q, M(S))`) for the parts q that the root's own declaration governs in S, whose face has a title, and at whose page path no file without the mark stands. It is empty when S declares no view, and it holds no path inside a mounted package.

> **T11.** `page(q, M(S))` is a function of the facts of S and of nothing else. Whenever what is delivered to a way of working of q changes, the page of q changes.

**What a page contains.** A page holds no text of a rule and no step of a way of working. It is a list: what can be opened here, and what is delivered here, by name. A page is the mark line and then **blocks**. A block is one or more lines. The first block starts on the line directly after the mark line. The lines of a block are joined by a line feed, the blocks by one empty line, and the page ends with one line feed; there is no other byte. No fact that a page uses depends on the bytes of a page: a page is no object, no rule and no text of a need, and its `file` line is not used. So computing the pages twice gives the same bytes. Inside a package's page a thing of the package has the address it has in the package (`.#slug` for a rule of the package's own face), whatever holder mounts it. "Sorted" means sorted by the bytes of the address. In the page of the part q, a **relative path** to a file is the shortest path from the folder of q: the file's path with the folder's path and a slash removed if it lies below, otherwise one `..` for each folder to leave, as the function `relpath` of POSIX path libraries gives it. **Two writings.** A **destination** (every `<relative path ...>` and the link of a skill folder) is written with each of these six characters replaced by `%` and its two upper-case hexadecimal digits: `%`, space, `(`, `)`, `<`, `>`; so `my part (old)/INDEX.md` is written `my%20part%20%28old%29/INDEX.md`. A **link text** (a title in block 3, an address in blocks 4, 5 and 6) is written with a backslash before each backslash, `[` and `]`. Nothing else is changed anywhere. For a way of working, `<also>` is empty where it has no `name` line in the facts; otherwise it is the text of row `also`, its names sorted by their bytes and joined by `; `, and a full stop. The link of a way of working is `AGENTS.md#<slug>` for an item of the face and the relative path of the `SKILL.md` for a skill folder. Every text written in this clause as `row <name>` is the text of that row of `page-text.tsv` in the language of the page. The blocks, in this order, each only if its condition holds:

1. Always: `# ` and the title of the part.
2. Always: the text of row `note`, one line. After it, with no number of its own: the incomplete block, if its condition holds ("On a partial state", below).
3. If a part has q as its parent: the heading of row `parts`, then a block with one line per such part, sorted: `- [<title>](<relative path of its folder>/INDEX.md)`, with its address in place of a title that is `null`, if that part has a page in this state, otherwise the same with `AGENTS.md`; a part with a gap, a part whose face is out included, is listed all the same, followed by a space and the text of row `incomplete-mark`. A part of this root has a page when a declaration governs it, its face has a title (a face stopped before its title, E230, gives no page), and no file without the mark stands at its page path. A part inside a mounted package has one when the facts hold a `file` line of class `view` at its page path.
4. If q has a way of working that is not followed only: the heading of row `ways`, then a block with one line per such way of working, sorted: `- [<address>](<link>): <description><also> (<count-rules> <n>, <count-need> <d>)`, with n the number of its `delivered` lines in ASCII digits, d the first 12 hexadecimal digits of its `need` line, and the description its when value.
5. If q has a followed-only way of working: the heading of row `followed`, then a block with one line per such way of working, sorted: `- [<address>](<link>)`, then `: <description>` if it has one, then `<also>`, then ` (<count-text> <d>)` with the first 12 digits of the text digest on its `object` line. Its description is the text that follows the mark in its `Use when:` value and nothing else; the header `description` of a skill folder is never printed in this block.
6. If a rule is delivered to at least one way of working of q: the heading of row `rules`, then one block for all rules, one line per rule, sorted: `- <the rule's title> (<where>). <delivered> <reach>.`, where `<where>` is `[<address>](<relative path of its face>#<its slug>)`, `<delivered>` the text of row `delivered`, and `<reach>` the text of row `every` if the rule is delivered to every way of working of q that is a delivery target, otherwise the text of row `only` and the addresses of those that receive it, in the sorted order of block 4, joined by a comma and a space.

<!-- example: 3.9 What a page contains -->
*Example:* the vector `p:part-title-null` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (23 lines, in the suite)
-- kitchen/AGENTS.md (8 lines, in the suite)
-- prices.md (16 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","E230","kitchen/AGENTS.md","1"]
["gap","kitchen",1,"E230","kitchen/AGENTS.md","shown"]
["out","file","kitchen/AGENTS.md","E230","kitchen/AGENTS.md"]
["state","partial",1,1]
```
<!-- end of the example -->

**The fixed text and its language.** Every byte of a page that is not taken from the facts comes from `suite/page-text.tsv`: one row per fixed text, in English, French, German and Italian, 17 rows, each translated column with a column `reviewed`, and a first line that says who reviewed it. The language of a page has one source: the form of the token `Views:` on the governing `BASE:` line (3.3), so `Vues: pages-3.` gives pages in French. The facts carry the language: the `field` line of token `Views` on the declaring part holds `pages-3`, one space and the language code (`en`, `fr`, `de`, `it`).

|Row|English|French|
|---|---|---|
|`note`|This page is a list and not the work itself. Before you act, open the way of working that fits and follow its steps. If no line here fits the task, go up one page and look in another part.|Cette page est une liste. Avant d'agir, ouvre la façon de travailler qui convient et suis ses étapes. Si aucune ligne ne convient à la tâche, remonte d'une page et cherche dans une autre partie.|
|`parts`|`## Parts`|`## Parties`|
|`ways`|`## Ways of working`|`## Façons de travailler`|
|`followed`|`## Followed only`|`## Suivies seulement`|
|`rules`|`## Rules delivered here`|`## Règles en vigueur ici`|
|`delivered`|`Delivered here`|`En vigueur ici`|
|`every`|`to every way of working`|`pour chaque façon de travailler`|
|`only`|`only to: `|`seulement pour: `|
|`also`|` Also: `|` Aussi: `|
|`count-rules`|`rules`|`règles`|
|`count-need`|`need`|`empreinte`|
|`count-text`|`text`|`texte`|
|`incomplete`|`## Incomplete`|`## Incomplet`|
|`incomplete-note`|Part of this folder could not be read. The lists below may lack lines. Read the `AGENTS.md` of this part.|Une partie de ce dossier n'a pas pu être lue. Des lignes peuvent manquer dans les listes ci-dessous. Lis le fichier `AGENTS.md` de cette partie.|
|`set-aside`|`- set aside: `|`- mis à l'écart: `|
|`incomplete-line`|`- incomplete: `|`- lecture incomplète: `|
|`incomplete-mark`|`(incomplete)`|`(lecture incomplète)`|

The table is an index of `page-text.tsv`, which holds the German and Italian texts beside these.

**On a partial state.** A page is computed by the one function on every state. Blocks 4 and 6 read `delivered` lines only: a rule that reaches q through `provisional` lines alone is not listed, and `every` is tested over the sound delivery targets of q. The **incomplete block** holds the heading of row `incomplete`, the text of row `incomplete-note`, then one line per out unit whose lines stand in the face of q or in a skill file of q, sorted by the bytes of the whole line: `<set-aside><address of the unit> (<code>)`, then one line per pair gap(x, c) with x = q or x a way of working of q, sorted by the bytes of the whole line: `<incomplete-line><x> (<code> <place>)`. Its condition is that it has at least one such line. In block 4 a way of working with a gap has the text of row `incomplete-mark` in place of `(<count-rules> <n>, <count-need> <d>)`, and in block 3 a part with a gap has it after its link, so that a part that cannot be read stays on the page of its parent. A unit that is out is no object: it stands in this block and in no list. A withheld gap is named like any other, since a page holds the text of nothing.

<!-- example: 3.9 On a partial state -->
*Example:* the vector `p:incomplete-gap-only` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (23 lines, in the suite)
-- kitchen/AGENTS.md (8 lines, in the suite)
-- prices.md (15 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","E275","prices.md:3","else, 8"]
["gap","reception/booking",3,"E275","prices.md:3","shown"]
["out","item","prices.md#deposit","E275","prices.md:3"]
["state","partial",1,1]
```
<!-- end of the example -->

**The view notices.** N415 and N416 read a path and 15 bytes, or the `BASE:` line. Neither is raised in a folder with no `Views:` token and no view.

- **N415**, cause `no declared view`: a view under another name than `INDEX.md`, an `INDEX.md` with the mark in a folder that is no part, or one in a part whose governing declaration names no view. The file is carried whole. Its message names the repair: delete the file, or declare the view.
- **N416**: a file without the mark at a page path. Such a file is a **hand file**, written outside the program: it is information, never a page. Its message adds, when the first line of the file is close to the mark, that the file is to be deleted so that the page can be written.

<!-- example: 3.9 The view notices -->
*Example:* the vector `p:n416-hand-file-in-part` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (23 lines, in the suite)
-- kitchen/AGENTS.md (8 lines, in the suite)
-- kitchen/INDEX.md (1 lines, in the suite)
-- prices.md (16 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","N416","kitchen/INDEX.md",""]
["state","valid"]
```
<!-- end of the example -->

A name close to `INDEX.md` stays E105 (unit `entry`): a fault of name, which holds for any path. No reference resolves to a file of class `view`: in a rule, a way of working or a field it names nothing (E302), and in carried text it is N408. So no rule and no need rests on a page.

**Pages of a package.** The pages of a package are the pages of the package's folder read alone as a root, written by its publisher, with the package's folder as the root, before anyone pins it; a holder never writes inside a mounted package. A view outside a page path inside a package is N415 in every holder. Because a package means the same wherever it is mounted (3.5), the page of a package can be computed from the facts of the holder's state: the lines of the things inside the package, each address taken in its package, are the lines that the package read alone gives for every relation that a page uses.

<!-- example: 3.9 Pages of a package -->
*Example:* the vector `p:package-unmounted-holder-declared` of the suite, its files, and the lines of its facts that say what it holds.

```text
-- AGENTS.md (23 lines, in the suite)
-- kitchen/AGENTS.md (9 lines, in the suite)
-- prices.md (16 lines, in the suite)
-- reception/AGENTS.md (7 lines, in the suite)
-- reception/booking/SKILL.md (16 lines, in the suite)
-- reception/booking/quote.py (1 lines, in the suite)
-- facts: the finding, out, gap and state lines
["finding","E322","kitchen/AGENTS.md",""]
["gap","kitchen",1,"E322","kitchen/AGENTS.md","withheld"]
["gap","kitchen/order",1,"E322","kitchen/AGENTS.md","withheld"]
["out","package","kitchen","E322","kitchen/AGENTS.md"]
["state","partial",1,2]
```
<!-- end of the example -->

### 3.10 Conformance

A text alone does not make two programs equal: readers written from it agree on what is valid and on what is delivered, and differ in the bytes of the facts wherever a sentence leaves a choice. So the standard is the text and a suite, and conformance is defined against a named edition of both.

**An edition.** An **edition** is a set of files with one name, and a name is given to one set of files only: the files of a published edition do not change, and a correction of the text or of a file of the suite (a vector corrected by the procedure of "Text against vectors", below, or a message improved) makes a new edition, with a new name. The first edition of a format with the status `release` is named by the format alone, and each later one by the format, a dot and its number from 1 (`2.0`, then `2.0.1`); an edition with the status `draft` or `rc` (a candidate, which is no draft and no release) is named by the release it prepares, a hyphen, its status, a dot and a number (`2.0.1-rc.1`). This is the edition `2.0-draft.1`, with the status `draft`: release `2.0.0` ships it without a separate formal freeze (see `suite/MANIFEST` and `docs/limits.md`). It is made of the text (this file, section 3 and Annex A) and the **suite**, one folder that holds every data file of ring 1. The folder is `suite/`, and the first line of its `MANIFEST` names the edition; a reader needs nothing outside it. **Where it is.** In the repository of the standard, the suite of the edition that this text states is the folder `suite/`, beside `specs/`, and the first line of its `MANIFEST` names the edition. The repository holds `vectors.jsonl` compressed with gzip, as `vectors.jsonl.gz`; the file of the suite is the decompressed one, and the `MANIFEST` gives its digest and its size. The interface has a suite of its own, `suite-interface/`, which is no part of this edition of the format.

| File of the suite | What it is |
|---|---|
| `annex-a.abnf` | the grammar of Annex A, the same characters as the block printed there, so that a program can read it |
| `nostate.jsonl` | maps that are no state (3.1), each with the path that 3.1 names for it |
| `notvectors.jsonl` | lines that are no vector (below), one per way of being none |
| `names.tsv` | how a loader takes a name that is not UTF-8 (3.1): the stored bytes in hexadecimal, a tab, the name in the state |
| `chars.txt` | the classes of characters (3.3): lines `<first>..<last> <class> <age>`, code points in hexadecimal |
| `casefold.txt` | full case folding (3.3): lines of a code point, a space, the code points it folds to, a space and its age; a code point with no line folds to itself |
| `ignorable.txt` | the reserved code points that Unicode lists as default-ignorable (3.3): lines `<first>..<last> <age>` |
| `decomp.txt` | canonical and compatibility decompositions (3.3): a code point, `canonical` or `compatibility`, the code points it decomposes to, its age |
| `ccc.txt` | canonical combining classes other than 0 (3.3): lines `<first>..<last> <class> <age>` |
| `compose.txt` | the canonical composition pairs and the composition exclusions (3.3): two code points and the code point they compose to, or a code point and `excluded`, with an age |
| `codes.tsv` | the register (3.8): code, stage, unit, form of the place, argument, causes, since, withdrawn-in |
| `words.tsv` | the reserved words (3.3): canonical form, its forms in English, French, German and Italian, reviewed, since, withdrawn-in |
| `page-text.tsv` | the fixed text of a page (3.9): row, its text in English, French, German and Italian, each translated column with its column `reviewed` |
| `effects.tsv` | the written forms of `Effect:` (3.4): written form, level, marks |
| `names-refused.tsv` | the device names that a name may not be (E103) and the short forms of the reserved names (E105, gap rule G4) (3.1): name, reason, since, withdrawn-in |
| `harness-keys.tsv` | the header keys that some harness reads as a permission or a hook (3.4, clause (g)): key, harness, since, withdrawn-in |
| `tools.jsonl` | cases of a tool (3.4, "An example of a tool"), one JSON object per line. A case of point 1 has `id`, `type` (the type as written after the comma of an `Input:` line), `value` and `fits` (true or false); in place of `type` it may have `input`, the whole value of an `Input:` line, whose type is the one that line gives by the grammar of 3.4 (The grammar of each value), so that the cut of the line is tested with the fit. A case of point 2 has `id`, `output` (the bytes the tool wrote, as a base64 text) and `result`: the **cell form (2b)** of the result, or `null` where there is no result. The raw output (2a) is `output` itself, decoded, so no member repeats it |
| `vectors.jsonl` | the vectors |
| `MANIFEST` | the name of the edition; the SHA-256 of this text, of `specs/program.md` and of its Part 1 as one command extracts it; then one line per data file above: its SHA-256, its size in bytes, its name; then the version of each character table (the greatest age in it); then the number of vectors, of page vectors, of maps that are no state, of lines that are no vector, of cases of a tool, of provisional vectors and of open vectors |

Each TSV file of the suite starts with two lines: a line that starts with `#` and says what the file is (and, for `words.tsv` and `page-text.tsv`, who reviewed the forms), then the names of its columns, separated by tabs. Each `.txt` table starts with one line that starts with `#` and says what the file is and the form of its lines. Every other line is a row.

No file of the standard lies outside the suite folder, and the digest of each is in the `MANIFEST`. The edition is identified by the digests of its `MANIFEST` lines.

**A vector** is one line of `vectors.jsonl`: a JSON object (RFC 8259, UTF-8, one line feed after it) with these members. The table says what each member holds; the form of each, which a program tests, is stated once, in "A line that is no vector" below.

| Member | What it holds |
|---|---|
| `id` | a name; the part before the colon names the source of the state |
| `clause` | the clause of this text that decides the state: the number of the subsection and the words in bold that open the clause, for example `3.4 Field lines`. It names a clause whose sentence a reader has to get right to write these facts, and never the clause that only gives the form of the output: `3.7 The facts` stands on the two worked examples of 3.7 and on no other vector, and `3.6 What is delivered` stands where delivery is the point: a `delivered` or `replaced` line is in the facts, or the point is that there is none. A clause is named by its number and its opening words in bold (Conventions) |
| `class` | `delivery` or `facts`: where the point of the vector shows. `delivery`: a reader that gets the point wrong writes another `state`, `out` or `gap` line, other `delivered` or `replaced` lines, or other pages. `facts`: it can get the point wrong and still write those lines right. The member is a help for reading a failure and binds nothing: a reader of either class runs every vector |
| `files` | the map F: from each path to the file's bytes |
| `other` | the set X |
| `dots` | the set D |
| `facts` | the text M writes for the state: every line of 3.7 with its line feed, as one JSON string |
| `blind` | the names of the readers written blind that wrote exactly these bytes at their first run, before any correction |
| `blind_delivery` | the same for the lines and pages of the class Delivery (The classes, below) |
| `pages` | only in a **page vector**: the pages of 3.9 for this state, from each path to the page's bytes: the pages that a generator run at the root writes (3.9) and, for each package, the pages of the package read alone as a root, under the package's path |
| `pages_blind` | only in a page vector: the names of the generators written blind that wrote exactly these pages at their first run |

A vector is a page vector if its state is not `none` and a declaration in it names the view. No path of `files` or `other` has a segment that is a dot name: a map with such a path is taken by the dot step of 3.1, and a vector holds the state after that step, with the dot entry in `dots`. A vector holds a state as data and not as a folder, because some states cannot be put on every disk. **Escapes.** The file is JSON, so the escapes of a vector are those of RFC 8259 and nothing else: any JSON text with the same value is the same vector, and the digest in the `MANIFEST` is of the file as shipped. The escapes inside `facts`, once the JSON string is decoded, are those of 3.7. A path is a JSON string: it holds any character, a control character included, written with a JSON escape. And the three members together are a state: the map is none of the five cases of 3.1 (so a JSON text with a lone surrogate in a path, case 5, is no vector), and every path of `dots` is a dot entry.

**A line that is no vector.** A line of `vectors.jsonl` is read strictly, and this paragraph is the statement of its form. It is one JSON object, in UTF-8 with no byte order mark, with every member of the table above except the last two, and with no other member; `pages` and `pages_blind` stand together or not at all; an open vector has `readings` in place of `facts`. No member stands twice, at any depth, a path in `files` included. `id`, `clause` and `facts` are strings; `class` is one of the two words; `files` and `pages` are objects whose values are base64 texts; `other`, `dots`, `blind`, `blind_delivery` and `pages_blind` are lists of strings; the paths of `other` and of `dots` stand in byte order, each once. A **base64 text** is exactly the text that the encoding of RFC 4648, section 4, writes for some bytes: the alphabet of that section, padding to a multiple of four characters, no other character, and the bits of the last group that carry no byte are zero, so each sequence of bytes has one text (`QQ==` is one; `QR==`, `QQ`, `QQ ==` and `-_-_` are none). `readings` is a list of two or more objects, each with the two members `facts` and `clause`, both strings, and no other. Every string is a string of Unicode scalar values. An object with no member and a list with no member are values like any other: the vector whose `files`, `other` and `dots` are all empty holds the map with no path, which is a state. A line that fails any sentence of this paragraph or of the one before it is **no vector**: a program that runs the suite stops at it, names the line by its number, and reports no result for the suite. One rule is of the file and not of a line: no two lines of `vectors.jsonl`, and no two of `nostate.jsonl`, have the same `id`; a program that runs the suite stops at the second. A line of `nostate.jsonl` is read by the same rules, with its own members, and its map is one of the five cases; one difference: a path in it (a name in `files`, a member of `other` or of `dots`, and `path`) may hold a lone surrogate, written as its JSON escape, because a map of case 5 can be written in no other way, and its lists then stand in the order of code points. The suite of an edition holds no line that is no vector in those two files; `notvectors.jsonl` holds lines that are no vector, one or more per sentence broken, and a program that runs the suite refuses each of them. Each of its lines is refused under both forms: it is no line of `vectors.jsonl` and no line of `nostate.jsonl`, so a program need not know which of the two a line was meant to resemble. No line of it can show the rule of the file.

**Maps that are no state.** `nostate.jsonl` holds one JSON object per line with the members `id`, `files`, `other`, `dots` (as in a vector, but with the paths as a program might hand them over: an empty segment, a dot name, a path in two members and a lone surrogate can stand there) and `path`: the path, or for case 5 the string, that the list of 3.1 names for the map. A program that takes states from memory or from such lines is right on a line if it writes no facts for it and names that path. A program that reads only disks or revisions can never meet one and is not tested on the file.

**What a vector cannot hold, and why that is acceptable.** (1) A name that is not UTF-8 cannot be a JSON string. By 3.1 such a name is taken with U+FFFD in place of the bad bytes and is then E103; a vector holds the name after that step, so what M sees is represented and the raw bytes are not; the step itself is held by `names.tsv`: a loader gives the name of the second column for the bytes of the first. The other sentences of "Taking a state" (two names equal after the step, an entry that cannot be read, the root reached through a link, a submodule entry) need a disk or a tree and are held by no file of the suite; a loader is tested on them where it runs. (2) Whether a member of `other` is a symbolic link or a special file is not held: no fact depends on it. (3) What lies at or below a dot entry is not held: it does not belong to the state. (4) A state too large for the machine that runs the suite is not held. No size is refused (F6 of 3.2), and the suite holds states at the sizes that runtimes are known to stop at (row 45 of the table below); what a reader does when the machine gives out is said in F6 and can be tested by no file. (5) An order of entries is not held: a state has none. (6) The dot step of 3.1 is not held by a vector ("A vector" above says what a vector holds in its place). Lines of `nostate.jsonl` hold paths with dot names where the order of the cases depends on the step. (7) A map of case 5 is held by `nostate.jsonl` alone, and a program can be handed it only from memory or from such a line. One kind of such a map no line can hold: a string in which a high surrogate stands directly before a low one, because in JSON the two escapes are a pair and one scalar value.

**The boundaries of the input.** Every domain of the input has an edge: the empty value, the shortest and the longest, the first and the last of a range, the count one below and one above a limit. The table lists every such edge of 3.1, of 3.10 and of the value grammars of 3.4 and 3.5, with the clause that decides it. It is an index and adds no rule: each row is decided where the last column says, and the suite holds at least one vector, one line of `nostate.jsonl` or one line of `notvectors.jsonl` for every row (their ids start with `s9:bd-`, `s10:`, `s11:`, `s12:`, `b10b:`, `rc1:` and `nv:`; the vectors of rows 61 to 65 are provisional: "What is provisional in this edition", below). The one limit of size is row 30; row 45 holds the sizes that have none (F6 of 3.2).

| Row | Domain | The edge | Decided by |
|---|---|---|---|
| 1 | the map | no path at all; only members of X; only dot entries | 3.1 Maps that are no state; 3.4 a face, step 4 |
| 2 | a path | an empty segment: the empty path, `/`, `//`, `/a`, `a/`, `a//b`, in each of the three collections | 3.1 Maps that are no state, case 1 |
| 3 | a path | only dots (`.`, `..`, `...`); a dot name inside; a dot entry below a file | 3.1 the dot step; Maps that are no state |
| 4 | D | a member with no dot name; a member below a dot name | 3.1 case 2; the dot step |
| 5 | F and X | one path in both | 3.1 case 3 |
| 6 | a map of several cases | which case is reported and which path is named; the dot step between cases 2 and 3 | 3.1 Maps that are no state |
| 7 | a name | U+0000 in it | 3.1 State; Names |
| 8 | a name, a path | one character; one space; 300 characters; 61 segments | 3.1 Names; 3.2, F6 |
| 9 | a name | a byte order mark in it | 3.1 Names |
| 10 | a file | no bytes: a face, a skill file, an examples file, an information file, a file that is not `.md` | 3.1 Lines; the procedures of 3.4 |
| 11 | a file | one line ending and nothing else; no line ending after the last line | 3.1 Lines |
| 12 | a file | a byte order mark as its first character: in a face, a skill file, a file that would be a view, an information file, a file that is not `.md`; a byte order mark after the first character | 3.1 Text; Classes of files |
| 13 | bytes | not UTF-8 in a `.md` file, in another file, in a name | 3.1 Text; Taking a state, with `names.tsv` |
| 14 | a view | the 15 bytes and nothing else; 14 of them | 3.1 Classes of files |
| 15 | a refused character | the argument of E111 with four digits and with six; a joiner as the last character of a file | 3.1 Text |
| 16 | a heading | six and seven `#` | 3.4 the Markdown subset |
| 17 | a fence | two and three backticks; three and four leading spaces | 3.4 the Markdown subset |
| 18 | a heading-like line | one, three and four leading spaces | 3.4 the Markdown subset |
| 19 | a heading | a title that is only a closing run of `#` | 3.4 the Markdown subset |
| 20 | a list mark | twelve digits | 3.4 the Markdown subset |
| 21 | a token out of place | 40 and 41 characters before the colon | 3.4 Tokens out of place |
| 22 | `BASE:` | the shortest value; no final stop; a leading zero; 400 digits; a list of views that is empty, has no final stop, or names one view twice; an unknown view name; each form of `Views:` | 3.4 The grammar of each value; 3.9 The declaration |
| 23 | `Due:` | the first and the last date; the year `0000` and a year of five digits; 29 February in three kinds of year; month `00` and `13`; day `00` and `32`; words after one space, two spaces, a tab, none | 3.4 The grammar of each value |
| 24 | `Mounts:`, `Record:` | 63, 64 and 65 hexadecimal digits; upper case; two spaces; a reference of one character | 3.4 The grammar of each value |
| 25 | `Input:` | the shortest value; `one of` with one character and with none; an empty name; a comma in the name; no space or two after the comma | 3.4 The grammar of each value |
| 26 | `Table:`, `Ranges:`, `Decides:` | an empty name; a name twice; the token with no value | 3.4 The grammar of each value; Field lines |
| 27 | a cell of a range column | `0` and `-0`; leading zeros; `-` alone and `+1`; `a..a`; a above b; `..` alone; three dots; two ranges; a space inside; 60 digits; a number and a date | 3.4 an information file, step 4 |
| 28 | a column of dates | `0001-01-01` and `9999-12-31` as an end; a day missing at either edge | 3.4 The test points of a key column |
| 29 | a row address | the first and the last date; a day outside the format; a number where a date is due | 3.5 the resolver, step 7 |
| 30 | the combinations | 100,000 and 110,000 | 3.4 an information file, step 4 |
| 31 | a table | no row; one column; a delimiter cell of one hyphen; of colons only; an empty header cell; one bar alone as header and as row | 3.4 A table |
| 32 | the header of a skill file | no key; an empty quoted value; a key of one letter; a key that starts with a capital or a digit; a trailing space; `key:` alone; no closing line; one line; each of the five scalar forms for `name` and `description`; a block scalar header with each indicator; each rule of clause (f) | 3.4 The header scanner |
| 33 | a tool heading | a name of one character; no name; no space and two spaces after the colon | 3.4 a skill file, step 5 |
| 34 | a link destination | empty, bare and in angle brackets; `%` alone, cut short, with no hexadecimal digits; `%00`; an encoded `/`, `#` and `.`; bytes that are not UTF-8; not in form C | 3.4 the inline scan; 3.5 the resolver |
| 35 | a reference | `.`; `..` at the root; `./`; `#` alone; an empty fragment; an empty row; a row not closed; two rows; one and two trailing slashes; `/` alone | 3.5 the resolver, steps 1 to 7 |
| 36 | a line of an examples file | `none`; an empty request; a request with an empty slug; an empty target; `none` twice; spaces around a target; no space before `=>` | 3.4 An examples file |
| 37 | `Script:` | one segment; a `.` segment; an empty segment; a leading and a trailing slash; a file that is not there | 3.5 What each use accepts |
| 38 | a token that allows one line | two and three lines | 3.4 Field lines |
| 39 | a value | one character; none | 3.4 Field lines; The first line of an item's text |
| 40 | a reference in a field | `.`; `#`; `/`; a scheme of one letter | 3.5 the resolver; What each use accepts |
| 41 | a construct that allows 0 to 3 spaces | a comment, an underline and a reference definition after three and after four | 3.4 the Markdown subset |
| 42 | the spaces of a header | one, two and three spaces before a sub-key of a mapping; two spaces and no space after a colon; a tab in the indentation | 3.4 The header scanner |
| 43 | a line of the suite | a member missing, of another JSON type, twice, unknown; a text that is not base64, with padding bits that are not zero, with padding inside or alone, of another alphabet; `readings` that is no list, has one member, or has a member of another form; a lone surrogate; a list out of order; a path twice; a map that is no state; a line of `nostate.jsonl` whose map is a state or that names another path | 3.10 A line that is no vector |
| 44 | a string given as a path | a surrogate alone: in a file name, a folder name, a member of X, a dot entry, below a dot name; beside a path of another case; two such strings; the last scalar value before the surrogates and the first after them | 3.1 Maps that are no state, case 5; Names |
| 45 | sizes | a whole number of 5,000 digits in a cell and in a row address, two that differ in the last digit, 5,000 zeros before a digit; 1,500 key columns; ways of working that follow each other by `Follows:` lines 3,000 deep; 3,000 replacements in a chain; a path of 3,000 segments; a name of 100,000 characters; a value column of 99,999 values and of 100,000; a range column of 33,333 single numbers; 60 packages nested one in the other, each pinned; 3,000 rules each scoped to a passage, beside 300 ways of working | 3.2, F6; 3.4 an information file, step 4; row 30 |
| 46 | a fence and a comment | a line of fence form inside a comment; a comment opener and a `-->` inside a fence; an opener that holds the other's characters | 3.4 The lexical pass |
| 47 | the closing run of a heading | spaces after the run; the run glued to the title; the run alone | 3.4 the Markdown subset, Heading |
| 48 | an underline | under a field line; under a heading with no title; two underlines; under a row of a table; after a list mark | 3.4 the Markdown subset, Underline |
| 49 | a skill file | at the root with no face; beside a face in one folder | 3.4 a skill file, step 1 |
| 50 | the test points of a value column | a column of `*` alone, of `else` alone; 17 such columns; 17 columns of one value each | 3.4 The test points of a key column |
| 51 | a cell | a bar after a backslash at the end of a row; a bar inside a code span or a link | 3.4 A table |
| 52 | the rows of a tool | two rows with the same cells; two rows whose cells differ and whose joined inputs are the same | 3.4 a skill file, step 6 |
| 53 | the address of an item | the path of a file; the path of a plain folder | 3.5 Addresses |
| 54 | a mount | over the head of a package; two holders of one package | 3.5 Packages |
| 55 | a tool heading | a no-break space, an ideographic space or a tab directly after `Tool: ` | 3.4 a skill file, step 5 |
| 56 | a token that allows one line, twice, and nothing more in the item | `May be replaced.` twice; `Use when:` twice | 3.4 The field block |
| 57 | a `row` line | a table with no row; a cell that is empty; a cell with `\|`; a column that no field names; one row named by two spellings of its values; a tool with no input | 3.7 The `row` line |
| 58 | a `section` line and the lines of a header | a section with no item; sections in another order; a key that starts like `name`; `name` as a sub-key of a mapping; a skill file with no title | 3.7 The `field` line; The `section` line |
| 59 | the faults of stratum 4 | each of E313, E314, E321 alone; E313 and E321 together; the same folder with an error of stage 3 | 3.2 Strata |
| 60 | a control character below U+0020 | in a row, a link tail, a fence opening, a reference definition, each would-be form, a header value, a target, a code span | 3.1 Text; Annex A |
| 61 | `Ignore:` | a name of one character; `/` alone; a slash at the end and two together; a dot name as a segment; `*` in a name; `AGENTS.md` and `/AGENTS.md`; a pattern that names a declared folder, a folder above it and a folder inside it; a root face that is not UTF-8, is a view or stops at E230; the line in a face that is not the root's | 3.1 Stage 0; 3.4 The grammar of each value |
| 62 | `Meta:` | a key of one letter; a key that starts with a capital, with a digit or with `base-`; no space and two spaces after the key's colon; no value; a value with a comma and with a colon; one key on two lines; the line after a blank line | 3.4 The grammar of each value; Tokens out of place |
| 63 | `Effect:` | a capability of one segment and of two; each of the ten parentheticals; `(none)` alone and with a description; `()`; two words in the other order; a word twice; a word that is none of the six; no space and two spaces before `(`; no description; a colon in the description | 3.4 The grammar of each value |
| 64 | the header of an information file | closed on line 2; never closed; a line `---` below line 1 and no header; a quoted value and an empty quoted value; an item of a list, a line of a block, an indented line and a comment; a key that starts with `base-`; one key twice | 3.4 An information file, step 1 |
| 65 | the witness of a decision table | a table with no row; a combination whose value is none of those written; a number one below and one above an end, below zero and zero; the first and the last date; a value with a comma; three rows that answer one combination; both codes on one table | 3.4 The witness of a decision table |

**How a vector is admitted.** A vector is **admitted** when two things are true. (a) A clause of the text decides the state, and the vector names it. (b) At least one reader written blind (from the text of an edition and the data tables of its suite alone, by someone who had seen no vector, no reader and no trial, and frozen before its first run) wrote the expected output at its first run; `blind` and `blind_delivery` record which. A vector that meets (a) and not yet (b) is **provisional**: it is in the suite, it binds a claim against this edition like any other, and it is the first work of the next reader written blind. The expected facts of every vector, admitted or provisional, are written by every reader that the editor of the edition maintains; an edition is not made while two of them differ on a vector. So the expected output of an admitted vector does not rest on readers that were corrected against each other: a reader that had never seen them wrote the same bytes. The `pages` of a page vector are admitted by the same rule, with generators in place of readers: the editor's generators agree on them, and `pages_blind` names the blind generators that wrote them at their first run.

**What is provisional in this edition.** The vectors that have an empty `blind` are provisional for their facts, and the page vectors that have an empty `pages_blind` are provisional for their pages; the `MANIFEST` gives their number, and its target is zero. The lists are kept strict. `blind` names a frozen reader only where that reader, as frozen, writes exactly the facts of this edition. `pages_blind` names a blind generator only where its program, as frozen, writes exactly these pages when it is handed the facts of this edition; a generator reads facts and no file. Until a reader written blind writes them, a provisional vector rests on the readers of the editor: an edition is not made while two of them differ on a vector ("How a vector is admitted", above).

**The grammar is read by a program.** An edition is not made unless a program has read `annex-a.abnf` as ABNF (RFC 5234 and RFC 7405) and found it the same characters as the block of Annex A, every rule that it cites defined there or among the five core rules that the annex names, and no rule defined twice. No program compares the grammar with the lines of the vectors: where the annex and the prose differ, the prose stands (Annex A).

**Open vectors.** A vector may be **open**: it then has no `facts` member, and has `readings` (its form is in "A line that is no vector"): two or more readings, each the facts of one reading and the clause it rests on. An open vector records a state on which the text allows two readings, on the day it is found, before the text decides. It binds nobody. A draft edition may hold open vectors; an edition with the status `release` holds none; and when the text decides, the vector becomes provisional with the same `id`. The suite therefore never drops a state because readers differ on it: that state is exactly a vector the standard needs.

**Text against vectors.** The text governs (start of this text). When a reader that follows the text writes other facts than a vector, the procedure is: (1) the vector's `clause` is read; (2) if the clause, with F1 to F6, decides the state, the clause stands and the vector is a defect; (3) if the clause does not decide, the vector stands for every claim against this edition; (4) in both cases the defect is reported and the next edition closes it, by correcting the vector or by writing the sentence, with a line in its table of changes and a vector for the point. Who rules between (2) and (3): the maintainer of the standard, alone, in writing, within the edition's record. Until that ruling the vector stands, because a vector can be run and a sentence cannot. A product may depart from a vector in a claim only after a written ruling under (2) that names it, and the claim then names the vector and the ruling. A later edition of one format version never changes the facts of a vector of an earlier one except by this procedure.

**The classes.** A **reader** is a program that computes M. It conforms in one of two classes, always to a named edition.

| Class | What the reader writes, for every vector of the edition that is not open | What the class is for |
|---|---|---|
| **Delivery** | the same `state`, `out` and `gap` lines as the vector; the same set of `delivered` lines and the same set of `replaced` lines; and, for a page vector, exactly the paths and the bytes of `pages`, by the function `page` of 3.9 | a harness, a server or an assistant that needs to know which part of a folder may be used, which rules go with which delivery target, and what the pages say |
| **Facts** | the same bytes as the vector's `facts` | anything whose output is compared or signed: differences between two states, pins, records, a pipeline |

A reader of class Facts need not compute pages; facts conformance with pages includes delivery conformance. A reader that fails a vector does not conform in that class, with the one exception of a departure that a written ruling under (2) names. Conformance is a statement about the output of M and of `page` and about nothing else a product does. A product of the delivery class that also writes pins or record digests is not tested on them by this class, and its claim says "delivery" so that nobody takes those digests for the facts.

**The source of the state.** A claim says where the product takes its states from (3.1), because that bounds what it can see.

| Source | What the reader can be tested on | What it cannot see |
|---|---|---|
| memory (the vectors as they are) | every vector | nothing |
| a git revision | every vector written as a tree object | nothing; names are bytes in git, and a symbolic link is an entry of its own mode |
| a disk | the vectors that the disk in use can hold | what 3.1 says of a folder on a disk (the names a file system folds, changes or refuses) and of a dot entry inside a package. The folder it reads can therefore be valid while the commit it came from is not, and the other way round |

So a product that reads a disk says so, and a pipeline that has to refuse what the format refuses reads the revision, not the checkout.

**A facts text as a source.** A program that answers questions above M may compute on a facts text in place of a state: by the principle of 3.7 the facts hold everything it reads. What it prints is then as good as the text. It is M of some state only if a reader wrote it, and a program that takes a facts text from somewhere else says so beside what it prints. A facts text is no source for a reader: conformance is about computing M from a state.

**What a product may say.** One sentence, with the things that make it testable: the class, the edition, the source, the counts, the character table it reads by (the versions of the tables of the suite or of a later annex, 3.3, which the `base` line of every facts text reflects), the largest text it holds, in bytes (3.2, An entry that cannot be read), and any vector it departs from under a ruling. For example, with the counts of the `MANIFEST` of the edition in the place of *v*, *p* and *m*, and the number of size vectors in the place of *s*: "Reads BASE 2.0: delivery conformance, edition 2.0, from a git revision and from memory, *v* of *v* vectors, *p* of *p* page vectors, *m* of *m* maps that are no state refused, *s* of *s* size vectors done, Unicode through 17.0.0, texts up to 2,147,483,647 bytes." A product that reads a disk whose file system folds case or normalises names adds "from a disk that changes names", because no fact can say it (3.1). A product may not say "compatible with BASE", "supports BASE 2.0" or "conformant" without the class and the edition; it may not claim an edition whose vectors it did not all run; and against an edition that is no release, a draft or a candidate, it may claim only that edition. A format version (`2.0`) is what a folder declares; an edition is what a program is tested against.

**The compatibility claims.** Four published conventions meet the format, and each claim holds in one direction.

|Standard|Claim|Limit|
|---|---|---|
|AGENTS.md|every `AGENTS.md` with a title is read; what the format knows is computed, the rest is carried by position (3.2, Carried text)|the format does not claim what a given harness loads|
|Agent Skills|every header of the published form is read; `name` and `description` are the two values (3.4, clause (e))|one direction only: a header valid here may break a limit of that specification on `name` or `description`, which the format does not test|
|REUSE and SPDX|an SPDX header is inert (3.4); `REUSE.toml` and sidecar files `<name>.license` are information files|inside a package the sidecars are under the pin|
|CommonMark|for every vector of the suite, the headings and fences the format reads are those a CommonMark 0.31.2 parser reads|inside items, tables and records the grammar is a restriction with refusals (E204, E205, E207, E212); carried text is not restricted|

**What conformance does not show.** Equal output on the vectors is not equal output on every state. The bytes of a page are tested on the page vectors only, and the page vectors whose `pages_blind` is empty were written by no blind generator. The readers that agree on the format were written by language models from one editor's text: their agreement shows the text unambiguous to that family, no more. The sentences of the loader that need a disk are tested by no file. The strict reading of a line of the suite is tested by `notvectors.jsonl` on the program that runs the suite, which is not a reader. The messages are no part of the format and no reader is tested on printing them. Whether an example of a tool holds is tested by no vector: `tools.jsonl` holds the two points that are functions of a text (a value fits a type; the cell form of what was written), and the call itself needs a machine. And for the vectors whose `blind` is empty, equal output shows agreement with the editor's readers and with no reader written blind.

### Annex A (normative). The forms of lines and values, in ABNF

The notation is ABNF as defined by RFC 5234, with the case-sensitive strings (`%s"..."`) of RFC 7405. A terminal is a Unicode code point. The core rules `ALPHA`, `DIGIT`, `DQUOTE`, `HTAB` and `SP` are those of RFC 5234, Appendix B, and are not defined again. An element of the form `<P1>` is a prose value in the sense of RFC 5234: it matches the empty string and names a **condition**, in the list after the grammar, on the text matched by the rule it stands in. A text has the form of a rule only if it matches the rule and every condition named in it holds. The conditions are normative; a comment (after `;`) never is. This annex states the forms that 3.1, 3.4, 3.5 and 3.9 state in words, and of 3.7 the form of the `meta` line; a reserved token is written here in its canonical English form, and every form of its row of `words.tsv` (3.3) is matched where it is; what happens when a line has or lacks a form (which code, at which place) is said there and not here. A difference between the annex and the prose is a defect of the edition, closed by the procedure of 3.10; until it is closed the prose stands. How a program reads the annex is said in 3.10.

```abnf
; ---- characters (3.1)
WS           = SP / HTAB
LHEX         = DIGIT / %x61-66                 ; lower-case hexadecimal digit
any          = %x00-09 / %x0B-0C / %x0E-D7FF / %xE000-10FFFF   ; a line holds no LF, no CR and no surrogate
nonws        = %x00-08 / %x0B-0C / %x0E-1F / %x21-D7FF / %xE000-10FFFF   ; any but space, tab and a surrogate
eol          = %x0D.0A / %x0A / %x0D <P1>      ; line ending
blank        = *WS                             ; blank line
indent3      = 0*3SP

; ---- the lexical pass (3.4), each rule is a whole line
fence-open   = indent3 ( 3*"`" *no-tick / 3*"~" *any ) <P2>
no-tick      = %x00-09 / %x0B-0C / %x0E-5F / %x61-10FFFF    ; any minus the backtick
fence-close  = indent3 ( 3*"`" / 3*"~" ) *WS <P3>
comment-open = indent3 "<!--" *any             ; closed by the first "-->" that starts after these four
heading      = 1*6"#" [ WS *any ]              ; title: the rest, trimmed, a closing run of "#" removed (3.4)
tool-title   = %s"Tool:" <P23> SP nonws *any  ; the title of a heading of level 2 that starts a tool
hl-prefix    = *WS *( ">" *WS / list-mark ) <P4>   ; heading-like test: what is removed before the first character
list-mark    = ( "-" / "*" / "+" / 1*DIGIT ( "." / ")" ) ) 1*WS
underline    = indent3 ( 1*"=" / 1*"-" ) *WS
ref-def      = indent3 "[" 1*no-rb "]:" *any    ; a label that starts with "^" is a footnote (E207), any other a link by reference (N428)
no-rb        = %x00-09 / %x0B-0C / %x0E-5C / %x5E-10FFFF    ; any minus "]"

; ---- links (3.4, inline scan): what follows "](" up to and including ")"
link-tail    = destination [ 1*WS title ] *WS ")"
destination  = "<" *in-angle ">" / 1*bare-part
bare-part    = 1*bare / "(" *bare-part ")"     ; parentheses in balanced pairs, as CommonMark reads them
in-angle     = %x00-09 / %x0B-0C / %x0E-3B / %x3D / %x3F-10FFFF   ; any minus "<" and ">"
bare         = %x00-08 / %x0B-0C / %x0E-1F / %x21-27 / %x2A-3B / %x3D / %x3F-D7FF / %xE000-10FFFF
                                               ; any minus SP, HTAB, "(", ")", "<", ">"
title        = DQUOTE *no-dq DQUOTE
no-dq        = %x00-09 / %x0B-0C / %x0E-21 / %x23-10FFFF    ; any minus DQUOTE
code-span    = 1*"`" *any 1*"`" <P5>           ; from the first character of a line position

; ---- would-be links (3.4): the four forms, each tried at a starting point
wb-a         = "]" *WS "(" [ "<" ] 1*bare <P6>              ; the reference is the 1*bare
wb-b         = ( "]" / ")" ) "[" 1*no-rb "]"                ; the label is the 1*no-rb
wb-c         = "]" "{" 1*no-brace "}"                       ; the reference is the 1*no-brace
wb-d         = "<" 1*no-angle ">" <P7>                      ; the reference is the 1*no-angle
no-brace     = %x00-09 / %x0B-0C / %x0E-7A / %x7C / %x7E-10FFFF   ; any minus "{" and "}"
no-angle     = %x00-08 / %x0B-0C / %x0E-1F / %x21-3B / %x3D / %x3F-10FFFF   ; any minus SP, HTAB, "<", ">"

; ---- field lines (3.4)
field-line   = token ":" 1*WS value *WS / flag *WS   ; token and flag: <P23>
flag         = %s"May be replaced."
token        = %s"BASE" / %s"Adopts" / %s"Mounts" / %s"Ignore" / %s"Meta" / %s"Applies to"
             / %s"Replaces" / %s"Due" / %s"Use when" / %s"Follows" / %s"Names" / %s"Table" / %s"Ranges"
             / %s"Decides" / %s"Record" / %s"Script" / %s"Connector" / %s"Input" / %s"Effect"
value        = nonws [ *any nonws ]

; ---- the value of each token
base-value   = 1*DIGIT "." 1*DIGIT "." [ SP views-token SP view-name *( "," SP view-name ) "." ]
views-token  = %s"Views:" <P21>                ; any form of the row of Views: in words.tsv (3.3)
view-name    = 1*( %x61-7A / DIGIT / "-" )     ; the version is "2.0" (E234); a name other than "pages-3", or two, is N415 (3.9)
pinned-value = 1*nonws SP digest               ; Mounts, Record
digest       = %s"sha256:" 64LHEX
due-value    = date [ SP 1*any ]
date         = 4DIGIT "-" 2DIGIT "-" 2DIGIT <P8>
input-value  = input-name "," SP type <P9>
input-name   = 1*any
type         = %s"whole number" / %s"number" / %s"yes or no" / %s"date" / %s"text" / %s"one of " 1*any
list-value   = item *( "," item )              ; Table, Ranges, Decides; each item is trimmed (3.4)
item         = *no-comma
no-comma     = %x00-2B / %x2D-10FFFF           ; any scalar value but "," (lines cut by 3.1; percent-decoded in row-values)
free-value   = value                           ; Adopts, Applies to, Replaces, Follows, Use when, Names, Script, Connector
followed-mark = %s"(followed only)" <P21>         ; the mark at the start of a Use when value (3.6), any form of its row
ignore-value = ( i-seg / 1*( "/" i-seg ) ) <P18>  ; Ignore: a name, or a path from the root; no character is a wildcard
i-seg        = i-first *i-char                 ; a name: not empty, no "/", and no dot name
i-first      = %x00-09 / %x0B-0C / %x0E-2D / %x30-10FFFF   ; any minus "." and "/"
i-char       = %x00-09 / %x0B-0C / %x0E-2E / %x30-10FFFF   ; any minus "/"
meta-value   = key ":" 1*WS value <P19>        ; Meta: the key is the `key` of a header; the value may hold ":" and ","
effect-value = capability [ SP "(" mods ")" ] ":" 1*WS value   ; Effect: the description is the `value`
             / %s"(none)" [ ":" 1*WS value ]                 ; Effect: (none), alone or with a description
capability   = key 1*( "." key )               ; two segments or more, each of the form of a `key`
mods         = %s"none" / %s"read" / %s"attest" / write-mods   ; the ten legal parentheticals, and no other
write-mods   = %s"local" [ "," SP %s"idempotent" ] [ "," SP %s"reversible" ]
             / %s"idempotent" [ "," SP %s"reversible" ]
             / %s"reversible"

; ---- the header of a skill file (3.4, the header scanner): the forms that clauses (a) and (e) name
header       = dashes eol *( *any eol ) dashes [ eol ] <P10>
dashes       = %s"---"
key-line     = ( plain-key / quoted-key ) *WS ":" ( SP / HTAB / eol-end ) <P11>
plain-key    = pk-first *any                  ; the first character is none of the indicators of clause (a)
pk-first     = %x00-08 / %x0B-0C / %x0E-1F / %x24 / %x28-29 / %x2B / %x2E-39 / %x3B-3D / %x41-5A / %x5C
             / %x5E-5F / %x61-7A / %x7E-D7FF / %xE000-10FFFF
quoted-key   = DQUOTE *no-dq DQUOTE / "'" *( no-sq / "''" ) "'"
no-sq        = %x00-09 / %x0B-0C / %x0E-26 / %x28-D7FF / %xE000-10FFFF   ; any minus "'"
eol-end      = ""                              ; the end of the line
block-header = ( "|" / ">" ) [ ind-digit [ chomp ] / chomp [ ind-digit ] ] [ 1*WS "#" *any ]
ind-digit    = %x31-39
chomp        = "-" / "+"
key          = %x61-7A *( %x61-7A / DIGIT / "-" )   ; the key of a Meta: value and of an information file's header
hvalue       = quoted / plain                 ; a value of the header of an information file
quoted       = DQUOTE *( q-char / "\" DQUOTE / "\\" ) DQUOTE
q-char       = %x00-09 / %x0B-0C / %x0E-21 / %x23-5B / %x5D-10FFFF   ; any minus DQUOTE and "\"
plain        = ( p-first / ":" ) *any <P22>
p-first      = %x00-08 / %x0B-0C / %x0E-1F / %x24 / %x28-29 / %x2B / %x2E-39 / %x3B-3D / %x41-5A / %x5C
             / %x5E-5F / %x61-7A / %x7E-D7FF / %xE000-10FFFF
                                               ; any minus SP HTAB " ' [ ] { } > | * & ! % @ # , - ? : and the backtick

; ---- the header of an information file (3.4): the one form of a line that gives a meta line
info-frontmatter-line = key ":" SP hvalue <P20>            ; the whole line; every other line of the header gives nothing

; ---- tables (3.4), each line after trimming
row          = "|" 1*( cell "|" )
cell         = *( cell-char / 1*"\" ( "|" / cell-char ) )   ; a "|" directly after a "\" is inside the cell; no cell ends with "\"
cell-char    = %x00-09 / %x0B-0C / %x0E-5B / %x5D-7B / %x7D-10FFFF   ; any minus "\" and "|"
delimiter    = "|" 1*( *WS [ ":" ] 1*"-" [ ":" ] *WS "|" )
range-cell   = "*" / %s"else" / qty / date / ( qty ".." [ qty / unit ] / ".." qty
             / date ".." [ date ] / ".." date ) <P12>
qty          = number [ unit ]
number       = [ "-" ] 1*DIGIT [ "." 1*DIGIT ]
unit         = [ SP ] unit-seg *( "/" unit-seg )
unit-seg     = 1*unit-char
unit-char    = ALPHA / "%" / "$" / %xA3 / %xA5 / %xB0 / %xB5 / %x03BC / %x2030 / %x20AC

; ---- an examples file (3.4)
example      = "-" SP request SP "=>" SP targets <P13>
request      = 1*any <P14>
targets      = *WS %s"none" *WS / target *( "," target )
target       = *WS no-cw [ *no-comma no-cw ] *WS <P15>      ; a target is not empty after trimming
no-cw        = %x00-08 / %x0B-0C / %x0E-1F / %x21-2B / %x2D-10FFFF   ; any minus SP, HTAB and ","

; ---- references and addresses (3.5)
scheme       = ALPHA *( ALPHA / DIGIT / "+" / "." / "-" ) ":"
reference    = [ ref-path ] [ "#" fragment [ "[" row-values "]" ] ]
ref-path     = 1*no-hash                       ; cut at "/" and walked as step 3 of 3.5 says
no-hash      = %x00-22 / %x24-10FFFF           ; any but "#": a reference is the text after percent-decoding, so it may hold any code point
fragment     = 1*no-lb <P16>
no-lb        = %x00-5A / %x5C-10FFFF           ; any but "["
row-values   = item *( "," item )
address      = "." / a-path / [ a-path / "." ] "#" a-slug [ "[" row-values "]" ] / a-slug
a-path       = a-seg *( "/" a-seg )            ; a path of the state: 3.1 says which names it may hold
a-seg        = 1*( %x20-22 / %x24-2E / %x30-5B / %x5D-10FFFF )   ; any but HTAB, "#", "/" and "\"
a-slug       = 1*( %x2D / %x30-39 / %x61-10FFFF ) <P17>

; ---- the mark of a view (3.9)
view-start   = %s"<!-- BASE view "             ; the 15 bytes that make a file a view
mark         = view-start %s"pages-3" SP digest SP "-->"

; ---- the meta line of the facts (3.7): address, key, value, line
meta-fact    = "[" DQUOTE %s"meta" DQUOTE "," j-string "," j-string "," j-string "," line-no "]"
j-string     = DQUOTE *( j-char / j-escape ) DQUOTE
j-char       = %x20-21 / %x23-5B / %x5D-D7FF / %xE000-10FFFF ; from U+0020 on, minus DQUOTE, "\" and a surrogate
j-escape     = "\" ( DQUOTE / "\" / %s"b" / %s"t" / %s"n" / %s"f" / %s"r" / %s"u00" j-low )
j-low        = "0" ( %x30-37 / %s"b" / %s"e" / %s"f" ) / "1" LHEX
                                               ; the characters below U+0020 that have no escape of one letter
line-no      = %x31-39 *DIGIT                  ; a line number: from 1, with no leading zero
```

**The conditions.** Each is on the text matched by the rule that names it.

| | Rule | Condition |
|---|---|---|
| P1 | `eol` | The longest alternative is taken: a carriage return directly followed by a line feed is one line ending. |
| P2 | `fence-open` | The run of fence characters is the longest run at that place: `~~~~ a` opens with four tildes, and the rest of the line starts after them. |
| P3 | `fence-close` | The character is that of the opening line of the fence, and the run is at least as long as the opening run. |
| P4 | `hl-prefix` | Each repetition takes a mark if one is there, and each `*WS` and `1*WS` takes every space and tab at that place; so the prefix is the longest one. |
| P5 | `code-span` | The two runs of backticks have the same length n; the opening run starts where the inline scan stands, so it is not directly preceded by a backtick, except by one that the scan skipped as escaped (in `` \``a` `` the run is the second backtick); the closing run is the first later run of exactly n backticks on the line. |
| P6 | `wb-a` | The `1*bare` is the longest at that place. (So are the labels and references of `wb-b`, `wb-c` and `wb-d`, which their closing character already fixes.) |
| P7 | `wb-d` | The reference holds a `/` or a `#`. |
| P8 | `date` | It is a day of the proleptic Gregorian calendar, with a year from 0001 to 9999. |
| P9 | `input-value` | The value is cut at its last `, ` that a `type` follows to the end of the value; where a `type` could be read two ways (`a, one of b, text`), the cut that is furthest to the right is taken, so the name is `a, one of b` and the type `text`. |
| P10 | `header` | The first `dashes` is the first line of the file, and the second is the first later line that is exactly `---`. What lies between is read by the clauses of the header scanner (3.4), which are the rule. |
| P11 | `key-line` | A plain key holds no colon followed by a space and no space followed by `#`, and does not end in a space or a tab (those before the colon are no part of the key); the line starts in column 1. |
| P12 | `range-cell` | In a range with two ends the first is not greater than the second, both ends are of one kind, any unit written on the first end equals the unit of the cell, and every date satisfies P8. |
| P13 | `example` | The line is cut at its last ` => `. |
| P14 | `request` | Its slug (3.3) is not empty. |
| P15 | `target` | Trimmed, it is not `none`. |
| P16 | `fragment` | It is equal to its own slug (3.3). |
| P17 | `a-slug` | It is a slug: equal to its own slug (3.3). |
| P18 | `ignore-value` | The value is neither `AGENTS.md` nor `/AGENTS.md`: no pattern matches the path of the root's face. |
| P19 | `meta-value` | The key does not start with `base-`. |
| P20 | `info-frontmatter-line` | The key does not start with `base-`. |
| P21 | `views-token`, `followed-mark` | The text is any form of the row of the token in `words.tsv`, matched as 3.3 says. |
| P23 | `token`, `flag`, `tool-title` | The text is any form of the row of the token in `words.tsv`, matched as 3.3 says (after the fold, spaces before the colon removed); the strings written here are the canonical English forms. |
| P22 | `plain` | The value holds no colon followed by a space, no space followed by `#`, and does not end with a colon, a space or a tab. |

Eight things the grammar leaves to the prose, because they are no forms: the reading of a header by the scanner, which tracks quotes, brackets and indentation across lines (3.4); which characters a text may hold (3.1); which entries stage 0 removes, that is, the comparison of an `ignore-value` with a tested path (3.1, Stage 0); the three functions fold, key and slug (3.3); the order in which lines are tested and which lines are inert (3.4); the tests that compare a key with a token (E105, E220, E255, E256); the last two steps of the heading-like test (E204), which look at the NFKC form of one or two characters after `hl-prefix`; and the starting points of the would-be forms on a live line (3.4, Would-be links).

### Annex B (experimental, not normative). Page designs that are not in the format

Nothing in this annex is part of format 2.0. A reader of this edition reads the names below in a `Views:` value as no declaration (N415, 3.9), and no claim of conformance can name them. `pages-3` entered the format (3.9) after a measurement of the three designs against each other, and the two below did not. They stay written down so that a later measurement can use them as arms.

| Design | A line of a way of working carries | Rules delivered here | A note under the title |
|---|---|---|---|
| (`pages-3`, normative, for comparison) | name, link, description, its other names, number of rules, digest of need | each as one line with a link, no text | yes |
| `pages-2` | the same | each with its text | no |
| `pages-1` | the same without the other names | each with its text | no |

Both are `pages-3` (3.9) with these changes and no other.

- `pages-1` and `pages-2`: there is no block 2.
- `pages-1` and `pages-2`: block 5 is not written; in block 6 each rule has three blocks in place of its one line. `### <the rule's title>`. Then `From <where>. Delivered here <reach>.` Then the rule's text, byte for byte: the lines of the rule from its first line to its last, without everything up to and including the first blank line, and without blank lines at the start and the end.
- `pages-1`: `<also>` is always empty.

**How a view enters the format, and the choice between two.** A view enters only by a new edition, after a measurement with the rule of decision written before the run: a design is kept if it is not worse than the view in force on due rules applied (the upper end of the 95% interval of the difference is at or above zero) and better on right ways of working opened (the lower end of the 95% interval is above zero). The format holds one view, so if two or more designs are kept, exactly one is chosen, by the first of these tests that separates them: (1) more right ways of working opened, with the lower end of the 95% interval of the difference above zero; (2) more due rules applied, by the same test; (3) the lower cost per conversation as measured; (4) the design that differs from the view in force in fewer things. A harm that the two measures do not count (replies in the wrong language, for example) is reported beside the result and decides nothing by itself; it is a reason to measure again before an edition with the status `release`. If no design is kept, the view in force stays.

`pages-2` differs from `pages-1` in one thing, the other names, so the difference between those two is the effect of the names. `pages-3` differs from `pages-2` in three things: the rule text leaves the page, the page says that it is a list, and the second paragraph of the kernel changes. A design that is not written down here, `pages-2` with the note of `pages-3` and the rule text kept, would separate the effect of the note from the effect of removing the text.

### Annex C (informative). Strata and gaps as a Datalog program

This annex states strata 0 to 4 (3.2, Strata), the outcomes of the resolver, dark references, damaged files, the gap rules G1 to G4, the withheld gaps, soundness and the delivery lines (3.6) as one stratified Datalog program. It is informative: the clauses of section 3 are the statement, and a difference between them and this annex is a defect of the annex. The program is the input of two checks: `node scripts/check-strata.mjs` checks its stratification at every release, and the exhaustive search of T12 runs on it.

**What the program takes as given.** Each stratum has **base relations**: what a reader gives in that stratum and the annex does not restate. They are the findings of the stratum's tests, as if each test were run on everything, and the structure the stratum reads (paths, things, lines, references and what the resolver would do with each). A rule of the stratum then keeps the findings of its own domain: stratum 2 the files in no unit of O1 and of no class `view`, stratum 3a the things of the files not in O2, stratum 3b the things and references not in O3a. So what a stratum reads is written in its rules, and the check below can see it. A finding is the pair of its code `C` and its place `L`, as on an `out` and a `gap` line.

**The notation.** `strata` gives the order of the strata, earliest first. `stratum S.` opens the part of the program that stratum S writes. `base p(...)` declares a base relation of that stratum; `pred p(...)` declares a relation that the rules below it write. A rule is a Horn clause `head :- literal, ... .`, a literal is an atom, `not` and an atom, or `X != Y`; a rule with no body is a fact. An argument that starts with a capital letter is a variable, `_` is a variable used once, and a lower-case word or a quoted string is a constant. `%` starts a comment.

**Stratification.** No rule of a stratum reads a relation that a later stratum writes; every relation is written by one stratum; every relation read is declared; every variable of a rule's head, of a negated atom and of `!=` stands in a positive atom of its body. A negated relation is written by an earlier stratum, or by the same stratum when no cycle of its rules passes through that negation: strata 3b, 4 and `g` use the second form (`nocode` in 3b, `rep_path` in 4, `has_gap`, `dark_any` and `superseded` in `g`), and none of those relations depends on the rule that negates it. The last stratum, `g`, holds the gaps and delivery: it reads O and writes nothing that a test reads.

```datalog
% Annex C: strata and gaps. A finding is (C, L): its code and its place.

strata 0 1 2 3a 3b 4 g.

% ------------------------------------------------------------------ stratum 0: stage 0, F' and "declared"
stratum 0.
base file_class(F, K).        % F is a file of F' of class K: face, skill, examples, information or view
base at_or_below(P, D).       % the path or address P is D or lies at or below the path D (P = D included)
base stands_in(E, D).         % the entry E stands directly in the folder D
base declared(D).             % the face of the folder D declares it with a BASE: line
base part(Q).                 % F' holds the AGENTS.md of class face of the folder Q, out or not
base face_of(F, Q).           % F is that face
base part_chain(Q, P).        % the part Q is in the chain of the part P, from the root of P (its innermost package, or the root) down to P

pred view(F).
view(F) :- file_class(F, view).

pred withheld_code(C).        % the withheld list (3.2, Withheld)
withheld_code("E101").
withheld_code("E102").
withheld_code("E103").
withheld_code("E115").
withheld_code("E116").

pred withheld_rule(G).        % the gap rules by which an entry of that list withholds
withheld_rule(g1).
withheld_rule(g2).
withheld_rule(g4).

% ------------------------------------------------------------------ stratum 1: stage 1 and E116 on every path of F'
stratum 1.
base f1(C, L, K, U).          % a test of stage 1, or E116, raised the error C at L with the unit U of kind K (no byte test on a view)
base rename_reserved(E).      % a repair by rename turns the name of the entry E into a face or a skill file of its folder (G4)

pred o1(U, K, C, L).          % O1
o1(U, K, C, L) :- f1(C, L, K, U).

pred gone1(X).                % X lies in a unit of O1
gone1(U) :- o1(U, _, _, _).
gone1(X) :- o1(U, _, _, _), at_or_below(X, U).

pred g4(E, D, C, L).          % G4: the entry E, out by (C, L), stands in the folder D and its name is near a reserved one
g4(E, D, C, L) :- o1(E, entry, C, L), stands_in(E, D), rename_reserved(E).

pred g4_cover(P, C, L).       % P is such a folder or lies below it
g4_cover(P, C, L) :- g4(_, D, C, L), at_or_below(P, D).

% ------------------------------------------------------------------ stratum 2: stage 2, outside carried text
stratum 2.
base raw2(C, L, K, U, F).     % a test of stage 2 on the file F raises the error C at L with the unit U of kind K
base thing_kind(T, K).        % T is a thing of kind rule, way, information or tool (a table is information)
base thing_file(T, F).        % F is the file of T (an information file is its own file)
base part_of(T, Q).           % Q is the part of the thing T
base inside(X, Y).            % X (a thing, a line, a reference, an address) lies inside the lines of Y (an item, a file)
base reference(R).            % R is a reference as written
base ref_place(R, L).         % L is the line of R
base ref_names(R, A).         % R names the address A, as written
base scope_line(Rl, R).       % R is an Applies to: line of the rule Rl
base replaces_line(Rl, R).    % R is a Replaces: line of the rule Rl
base adopts_line(Q, R).       % R is an Adopts: line of the face of the part Q
base mount_line(R, D).        % R is a Mounts: line that passes its grammar, in a face out or not, and names the folder D
base followed_only(W).        % the way of working W carries the mark
base tool_of(T, W).           % the section of the tool T stands in the skill file of W
base nests(A, T).             % A and T are information, passages, tables or records of one file, and A is T or lies inside T (a row counts as its table)

pred tested2(F).              % the domain of stratum 2
tested2(F) :- file_class(F, _), not view(F), not gone1(F).

pred f2(C, L, K, U).
f2(C, L, K, U) :- raw2(C, L, K, U, F), tested2(F).

pred o2(U, K, C, L).          % O2: O1 and the units of f2, closed under containment by gone2
o2(U, K, C, L) :- o1(U, K, C, L).
o2(U, K, C, L) :- f2(C, L, K, U).

pred gone2(X).
gone2(U) :- o2(U, _, _, _).
gone2(X) :- o2(U, _, _, _), at_or_below(X, U).
gone2(X) :- inside(X, Y), gone2(Y).

pred in_chain(Q, X).          % the part Q is in chain(x), for x a part or a thing
in_chain(Q, X) :- part_chain(Q, X).
in_chain(Q, X) :- part_of(X, P), part_chain(Q, P).

pred scoped(Rl).
scoped(Rl) :- scope_line(Rl, _).

pred mounted(D).
mounted(D) :- mount_line(_, D).

% ------------------------------------------------------------------ stratum 3a: E301, and E260 for cited headings
stratum 3a.
base e301(U, K, A).           % U, of kind K (an item, or the SKILL.md of a skill folder as a file), shares the address A (E301)
base doubled_heading(H, A, F, L). % H is a plain heading of the information file F whose address A another plain heading of F has; L the later heading line

pred f3a(C, L, K, U).
f3a("E301", A, K, U) :- e301(U, K, A), not gone2(U).
f3a("E260", L, item, H) :- doubled_heading(H, A, F, L), not gone2(F), ref_names(R, A), not gone2(R).

pred o3a(U, K, C, L).         % O3a
o3a(U, K, C, L) :- o2(U, K, C, L).
o3a(U, K, C, L) :- f3a(C, L, K, U).

pred gone3a(X).
gone3a(U) :- o3a(U, _, _, _).
gone3a(X) :- o3a(U, _, _, _), at_or_below(X, U).
gone3a(X) :- inside(X, Y), gone3a(Y).

% ------------------------------------------------------------------ stratum 3b: the resolver and every other test of stage 3
stratum 3b.
base resolver_target(R, T).   % the resolver and the kind test take R to the thing or path T
base resolver_refuses(R, C).  % the resolver or the kind test refuses R with the code C
base refusal_unit(R, K, U).   % a refusal of R puts out U of kind K, by where R stands (none where it puts out no unit)
base raw3b(C, L, K, U).       % E311, E312, E316 to E318, E320, E322, E324, E325, E341 raise C at L with the unit U of kind K
base feeding(S, R).           % R, in the text of S, feeds uses: a Follows: line or cites link of a way of working S, a Script: line or beside file of a tool S
base code_file(T, F).         % F is a file of the code closure of the tool T, out or not

pred live3b(R).               % R stands outside every unit of O3a
live3b(R) :- reference(R), not gone3a(R).

pred nocode_a(R).             % case (a): R names an address that belongs to a unit of O3a
nocode_a(R) :- live3b(R), ref_names(R, A), gone3a(A).

pred nocode_b(R, C, L).       % case (b): R would be refused, and names a path that G4 covers by (C, L)
nocode_b(R, C, L) :- live3b(R), resolver_refuses(R, _), ref_names(R, A), g4_cover(A, C, L).

pred nocode(R).               % given no code
nocode(R) :- nocode_a(R).
nocode(R) :- nocode_b(R, _, _).

pred resolves(R, T).          % resolves; (b) never touches it
resolves(R, T) :- live3b(R), resolver_target(R, T), not nocode_a(R).

pred refused(R, C).           % refused
refused(R, C) :- live3b(R), resolver_refuses(R, C), not nocode(R).

pred refused_any(R).
refused_any(R) :- refused(R, _).

pred f3b(C, L, K, U).
f3b(C, L, K, U) :- refused(R, C), ref_place(R, L), refusal_unit(R, K, U).
f3b(C, L, K, U) :- raw3b(C, L, K, U), not gone3a(U).
f3b(C, L, package, D) :- mounted(D), g4(E, _, C, L), at_or_below(E, D).
f3b("E116", L, package, D) :- mounted(D), o1(E, entry, "E116", L), at_or_below(E, D).

pred o3(U, K, C, L).          % O3
o3(U, K, C, L) :- o3a(U, K, C, L).
o3(U, K, C, L) :- f3b(C, L, K, U).

pred gone3(X).
gone3(U) :- o3(U, _, _, _).
gone3(X) :- o3(U, _, _, _), at_or_below(X, U).
gone3(X) :- inside(X, Y), gone3(Y).

% ------------------------------------------------------------------ stratum 4: E313, E314 with candidates read on O3, E321
stratum 4.
base pin_differs(D).          % the pin of the Mounts: line that names D differs from the digest of D

pred rep(A, B).               % a Replaces: line of the rule A resolves to the rule B, both outside O3
rep(A, B) :- replaces_line(A, R), resolves(R, B), not gone3(A), not gone3(B).

pred rep_path(A, B).
rep_path(A, B) :- rep(A, B).
rep_path(A, C) :- rep_path(A, B), rep(B, C).

pred target3(X).
target3(X) :- part(X).
target3(X) :- thing_kind(X, way), not followed_only(X), not gone3(X).

pred reach3(X, T).
reach3(X, X) :- target3(X).
reach3(X, T) :- reach3(X, S), feeding(S, R), resolves(R, T), not gone3(T).

pred uses3(X, T).
uses3(X, T) :- reach3(X, T), X != T.

pred uses_way3(X, T).
uses_way3(X, T) :- uses3(X, T), thing_kind(T, way).
uses_way3(X, T) :- uses3(X, U), tool_of(U, T), followed_only(T).

pred named3(T, X).
named3(T, X) :- target3(X), in_chain(T, X).
named3(X, X) :- target3(X).
named3(T, X) :- uses_way3(X, T).
named3(T, X) :- uses3(X, T), thing_kind(T, tool).
named3(T, X) :- target3(X), tool_of(T, X).
named3(T, X) :- uses3(X, A), nests(A, T).
named3(T, X) :- uses3(X, A), nests(T, A).

pred live_rule3(Rl).
live_rule3(Rl) :- thing_kind(Rl, rule), not gone3(Rl).

pred adopted3(Rl, Q).
adopted3(Rl, Q) :- adopts_line(Q, R), not gone3(R), resolves(R, Rl), live_rule3(Rl).
adopted3(Rl, Q) :- adopts_line(Q, R), not gone3(R), resolves(R, P), part(P), part_of(Rl, P), live_rule3(Rl), not scoped(Rl).

pred cand3(Rl, X).
cand3(Rl, X) :- target3(X), live_rule3(Rl), part_of(Rl, Q), in_chain(Q, X), not scoped(Rl).
cand3(Rl, X) :- target3(X), live_rule3(Rl), part_of(Rl, Q), in_chain(Q, X), scope_line(Rl, R), resolves(R, T), not gone3(T), named3(T, X).
cand3(Rl, X) :- target3(X), adopted3(Rl, Q), in_chain(Q, X).

pred f4(C, L, K, U).
f4("E313", A, item, A) :- rep_path(A, A).
f4("E314", B, item, B) :- cand3(A1, X), cand3(A2, X), cand3(B, X), rep(A1, B), rep(A2, B), A1 != A2, not rep_path(A1, A2), not rep_path(A2, A1).
f4("E321", D, package, D) :- mounted(D), declared(D), pin_differs(D).

pred out(U, K, C, L).         % O, and the out lines of the facts
out(U, K, C, L) :- o3(U, K, C, L).
out(U, K, C, L) :- f4(C, L, K, U).

pred lies_in(X, C, L).        % X lies in a unit of O that (C, L) puts out
lies_in(U, C, L) :- out(U, _, C, L).
lies_in(X, C, L) :- out(U, _, C, L), at_or_below(X, U).
lies_in(X, C, L) :- inside(X, Y), lies_in(Y, C, L).

pred gone(X).
gone(X) :- lies_in(X, _, _).

% ------------------------------------------------------------------ stratum g: dark, damaged, gaps, withheld, sound, delivery
stratum g.
pred dark(R, C, L).           % a dark reference and its cause
dark(R, C, L) :- live3b(R), not refused_any(R), ref_names(R, A), lies_in(A, C, L).
dark(R, C, L) :- nocode_b(R, C, L).

pred dark_any(R).
dark_any(R) :- dark(R, _, _).

pred damaged(F, C, L).        % F is out by (C, L), lies at or below an entry or package out by it, or holds a unit out by it
damaged(F, C, L) :- file_class(F, _), lies_in(F, C, L).
damaged(F, C, L) :- file_class(F, _), out(U, _, C, L), inside(U, F).

pred subject(X).              % x of a gap rule: a part, or a way of working (followed only or not) that is not out
subject(X) :- part(X).
subject(X) :- thing_kind(X, way), not gone(X).

pred reach(X, T).             % x, and the closure of uses(x), which stops at a thing that is out
reach(X, X) :- subject(X).
reach(X, T) :- reach(X, S), feeding(S, R), resolves(R, T), not gone(T).

pred feeds(X, R).             % R feeds uses(x)
feeds(X, R) :- reach(X, S), feeding(S, R).

pred gap(X, G, C, L).
gap(X, g1, C, L) :- subject(X), in_chain(Q, X), face_of(F, Q), damaged(F, C, L).
gap(X, g2, C, L) :- subject(X), in_chain(Q, X), adopts_line(Q, R), resolves(R, T), thing_file(T, F), damaged(F, C, L).
gap(X, g2, C, L) :- subject(X), in_chain(Q, X), adopts_line(Q, R), resolves(R, P), face_of(F, P), damaged(F, C, L).
gap(X, g2, C, L) :- subject(X), in_chain(Q, X), adopts_line(Q, R), dark(R, C, L).
gap(X, g3, C, L) :- subject(X), thing_file(X, F), damaged(F, C, L).
gap(X, g3, C, L) :- feeds(X, R), resolves(R, T), thing_file(T, F), damaged(F, C, L).
gap(X, g3, C, L) :- feeds(X, R), dark(R, C, L).
gap(X, g3, C, L) :- reach(X, T), code_file(T, F), damaged(F, C, L).
gap(X, g4, C, L) :- subject(X), thing_file(X, F), g4_cover(F, C, L).
gap(X, g4, C, L) :- part(X), face_of(F, X), g4_cover(F, C, L).

pred has_gap(X).
has_gap(X) :- gap(X, _, _, _).

pred withheld(X, G, C, L).    % a withheld gap; every other gap is shown
withheld(X, G, C, L) :- gap(X, G, C, L), out(_, package, C, L).
withheld(X, G, C, L) :- gap(X, G, C, L), out(_, entry, C, L), withheld_code(C), withheld_rule(G).

pred sound(X).
sound(X) :- subject(X), not has_gap(X).

pred target(X).               % the delivery targets W° and P, not out
target(X) :- part(X).
target(X) :- thing_kind(X, way), not followed_only(X), not gone(X).

pred in_uses(X, T).           % uses(x), on the things not out; x is not in it
in_uses(X, T) :- reach(X, T), X != T.

pred uses_way(X, T).          % x uses the way of working t
uses_way(X, T) :- in_uses(X, T), thing_kind(T, way).
uses_way(X, T) :- in_uses(X, U), tool_of(U, T), followed_only(T).

pred named(T, X).             % a scope line that names t holds for x (clause 2 of candidate)
named(T, X) :- target(X), in_chain(T, X).
named(X, X) :- target(X).
named(T, X) :- target(X), uses_way(X, T).
named(T, X) :- target(X), in_uses(X, T), thing_kind(T, tool).
named(T, X) :- target(X), tool_of(T, X).
named(T, X) :- target(X), in_uses(X, A), nests(A, T).
named(T, X) :- target(X), in_uses(X, A), nests(T, A).

pred live_rule(Rl).           % a rule that is out is no candidate
live_rule(Rl) :- thing_kind(Rl, rule), not gone(Rl).

pred adopted(Rl, Q).          % an Adopts: line that is out or names something dark adopts nothing
adopted(Rl, Q) :- adopts_line(Q, R), not gone(R), not dark_any(R), resolves(R, Rl), live_rule(Rl).
adopted(Rl, Q) :- adopts_line(Q, R), not gone(R), not dark_any(R), resolves(R, P), part(P), part_of(Rl, P), live_rule(Rl), not scoped(Rl).

pred cand(Rl, X).             % a dark Applies to: line holds for nothing
cand(Rl, X) :- target(X), live_rule(Rl), part_of(Rl, Q), in_chain(Q, X), not scoped(Rl).
cand(Rl, X) :- target(X), live_rule(Rl), part_of(Rl, Q), in_chain(Q, X), scope_line(Rl, R), not dark_any(R), resolves(R, T), named(T, X).
cand(Rl, X) :- target(X), adopted(Rl, Q), in_chain(Q, X).

pred replacer(S, Rl, X).      % a dark Replaces: line replaces nothing
replacer(S, Rl, X) :- cand(Rl, X), cand(S, X), replaces_line(S, R), not dark_any(R), resolves(R, Rl).

pred superseded(Rl, X).
superseded(Rl, X) :- replacer(_, Rl, X).

% The delivery lines, for a sound delivery target. The replaced line of the facts names the replacer with the
% smallest address among those of replaced/3.
pred candidate(Rl, X).
candidate(Rl, X) :- sound(X), cand(Rl, X).

pred replaced(Rl, X, S).
replaced(Rl, X, S) :- sound(X), replacer(S, Rl, X).

pred delivered(Rl, X).
delivered(Rl, X) :- sound(X), cand(Rl, X), not superseded(Rl, X).

pred uses(X, T).
uses(X, T) :- sound(X), target(X), in_uses(X, T).

% The provisional lines, for a delivery target with a gap that is not out.
pred provisional_delivered(X, Rl).
provisional_delivered(X, Rl) :- target(X), has_gap(X), cand(Rl, X), not superseded(Rl, X).

pred provisional_uses(X, T).
provisional_uses(X, T) :- target(X), has_gap(X), in_uses(X, T).
```

**Reading the program against the clauses.**

- The strata read only backwards. Stratum 3a reads O2 and the references as written (`ref_names`), and no outcome of the resolver, so E260 for a cited heading is decided before any reference resolves. Stratum 3b reads O3a for its two cases of no code. Stratum 4 reads O3 for E313, E314 and E321, and computes its candidates with its own relations (`cand3` and the relations it reads), on O3 in place of O.
- A package goes out by the finding of an entry below it (3.2, Mounted folders stay closed) in stratum 3b, where the `Mounts:` lines are read; the `out` line of the package carries the code and the place of the entry's finding.
- A followed-only way of working has gaps and can be sound, but is no delivery target: `target` leaves it out, so it has no delivery line and no provisional line.
