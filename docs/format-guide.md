---
track: reference
audience: "authors, implementers, standard reviewers"
role: guide
next: "specs/format.md, docs/evidence.md"
---
# The BASE format, a guide

This guide explains the BASE format and shows it at work. It is no part of the standard: the format is `specs/format.md` (ring 1), what the standard operations answer is Part 1 of `specs/program.md` (ring 2), and the reference program is Part 2 of that file (ring 3). Where this guide and those texts differ, they stand and this guide is wrong. What is checked on each build is in `docs/evidence.md`, and what BASE does not do is in `docs/limits.md`.

The order: 1 the idea and the laws; 2 the folder as a person sees it; 3 the operations and the agreed state; 4 composition; 5 shaping by talking.

---

## 1. The idea and the laws

### 1.1 The idea

A BASE folder is a tree of plain text files that says how the work of a person or an organisation is done, written so that a person can read it, a model can follow it, and a program can compute from it.

A folder with a file `AGENTS.md` is a **part** of the work. That file is the part's **face**. A face holds **rules** (one condition, and what must then hold) under `## Rules` and **ways of working** (how one kind of task is done) under `## Ways of working`. A way of working can also be a folder of its own with a file `SKILL.md`, the form that Agent Skills reads. Every other file is **information**: it is read, cited and digested, and it never instructs. A person meets six labels and no other: part, rule, way of working, information, table, tool.

A way of working that is a step of others and no task of its own carries one mark, `Use when: (followed only)`. A way of working that includes another writes the line `Follows: <the other>`. A plain link from one way of working to another hands over and includes nothing. These two lines replace a separate kind that the earlier format had for such texts, so a person sees in the text what is included and what is a task.

One function, written M, turns the bytes of the folder into **facts**: lines of text in a fixed order. Everything the program says is a question asked of those lines. The central question is: which rules are **delivered** to a way of working. The answer follows from where things sit: a rule is delivered to the ways of working in its part and below, unless a line narrows it, another rule replaces it, or another part adopts it.

The format is exact. A file is read by a written procedure, and a suite of vectors is normative beside the text, so two readers written from the text write the same facts. A fault in a file does not stop the whole folder: it sets one unit aside (an item, a file, an entry or a package), and what depends on that unit is said to be incomplete, while the rest answers. Because M depends on the bytes of the folder alone, what is delivered to a task does not depend on the internal mechanics of any harness or model; whether an assistant opens those texts and follows natural-language prose still depends on the model and the harness (`docs/limits.md`).

### 1.2 Loudness and reach

> **Loudness.** In a file the format reads, every line is recognised, or carried as written where carried text may stand, or a finding with a code. A near miss of a reserved name, heading, token or field is a finding with a code. Nothing the format reserves is ever read silently as something else.

**Near miss** has one definition. The **key** of a text is what remains after compatibility normalisation and case folding when everything that is not a letter, a mark or a number is removed. A near miss of a reserved spelling is a text with the same key that is not the same bytes, or the exact spelling in a place where it is not allowed. `agents.md` and `Agents-MD` are near misses of `AGENTS.md`. Reserved words exist in four languages (English, French, German, Italian) and are matched after folding, so `applies to:` and `S'applique à :` are both the field `Applies to:`.

**Computed text and carried text.** A face is free-form outside what BASE knows: the title and its field lines, the sections `## Rules` and `## Ways of working`, and the items under them. Everything else (a description, a section BASE does not know, a heading of level 4 inside an item) is **carried**: it stays in the file, a harness that loads the face shows it to the model, and BASE computes nothing from it. Carried text never raises an error that sets an item aside; what an item would refuse is a notice there. So any `AGENTS.md` with a title is read, and adding the line `BASE: 2.0.` under the title makes a folder a BASE folder whose free text is carried.

**Reach of a fault.** An error sets aside the smallest unit that holds it: one rule, one way of working, one table, one file, one entry, or one mounted package. A way of working whose texts do not touch that unit is **sound**, and its delivery is computed in full. One whose texts might be missing a line because of the fault has a **gap**: its answer is given with the head line `incomplete:`, with the texts that are set aside printed as not read. A gap whose missing text cannot be shown (a package that is not pinned, a file that cannot be read) is **withheld**, and no rule is printed as usable.

**What loudness cannot give**, said here once so that nobody reads more into the word:

- **A deletion or a rename leaves a valid folder.** A face deleted, a part renamed to a dot name, a scope line deleted (the rule widens), a rule moved under another section: each result is a folder a person could have meant. No test on one state can tell them from intent. They are shown by the comparison of two states, which every proposal prints (section 3).
- **A wrong word in carried text.** A field written in the description of a face or below the first line of an item's text is text, with a notice where it has the shape of a field.
- **Whether the right thing was written.** A link to the wrong way of working, a scope line that names the wrong table and a rule in the wrong part are valid. Notices narrow this: a scope line that holds for nothing (N404), a followed-only way of working that nothing uses (N405), a plain link to a followed-only way of working (N419), and a way of working that another follows and that is still proposed for a task (N421).

**What a harness's loading of a face means.** A harness is the program that runs the model and holds the conversation. Most harnesses load the `AGENTS.md` files from the working folder upward and put their whole text before the model. So the free text of a face is seen in every session started in that part, whatever BASE computes. BASE never calls it a rule: it has no scope line, no replacement, no adoption, and it is printed "as written here, read by position".

### 1.3 Glossary: each term once

| Term | Meaning |
|---|---|
| state | the bytes of a folder at one moment: a map from path to bytes, and the list of entries that are not regular files |
| valid, partial | a state with no error finding, or with at least one that sets a unit aside |
| part | the root folder, or a folder that holds a face |
| face | the file `AGENTS.md` of a part |
| free text | the lines of a face that BASE carries as written and computes nothing from |
| rule | an item under `## Rules`: a heading (the condition) and a text |
| way of working | how one kind of task is done: an item under `## Ways of working`, or a skill folder |
| followed only | said of a way of working whose `Use when:` value is the mark `(followed only)`: a step of others, proposed for no task |
| skill folder | a folder that holds `SKILL.md` and is not a part |
| information | every other file, and each passage of such a file |
| table | a passage whose field lines declare `Table:` |
| tool | a section `## Tool: <name>` of a skill file: a script or a connector with declared inputs and an effect |
| address | the name of one thing, as a relative path with at most one `#` |
| delivered | a rule that reaches a way of working or a part and is not replaced there |
| need | a way of working, what it follows and cites, and the rules delivered to it: the closed set of texts for one task |
| package | a part other than the root whose face has a `BASE:` line: a unit that can be mounted |
| unit, out | what one error sets aside, and the state of being set aside |
| gap, sound | a way of working may lack a text because of a fault; with no gap it is sound |
| agreed state | the last state a person agreed: the tree of `HEAD` under git, or the manifest under `.base/` |
| state in force | the agreed texts where an agreement exists, the disk elsewhere: what lookups answer on |
| view | a generated page, marked on its first line |
| finding | an error or a notice, with a code and a place |

| The program never says | It says | Why |
|---|---|---|
| a rule "applies", "is in force", "holds" | "delivered" | whether a condition is true is read by the model; no program computes it |
| "conflict", "contradiction" | "replaced by", "two rules replace one rule" | two delivered rules may or may not conflict; only replacement is written |
| "case" | "example" | in the workflow literature a case is one instance of a process |
| "verified", "tested" for a way of working | "has examples", "example passed" | only a finder and a tool are scored by program |

### 1.4 The laws

- **L1. Position is scope.** A thing is named by its relative path. A rule written in the face of a part is a candidate for the delivery targets in that part and below, and never above or beside, unless a part adopts it.
- **L2. Place decides kind.** What a text is follows from the file and the heading it stands under, with no exception. Text in no reserved place is information, a table and a record included: a `Table:` or a `Record:` line is a property of the passage, not another kind. One mark, read from the lines of the thing alone, says that a way of working is no task.
- **L3. One function.** The facts are M(state): what a folder means. An answer is that meaning for the state in force, inside an envelope whose lines are registered.

**Principles.**

- **Loudness** (1.2). Every line is recognised, carried or a finding.
- **Admission.** A mechanism exists only if the program computes from it something a person or a model would otherwise have to check by reading, and that git, the forge or the harness does not already give.
- **Closed unless opened.** A rule is replaced only if its own text says `May be replaced.` A package refers to nothing outside itself. A generated page is written only where a declaration names it.
- **Bounded inclusion.** What a way of working needs is a finite set computed from its `Follows:` lines and links: itself, the ways of working it follows to the end, the information and tools those cite, and the rules delivered to it. Links from information, from rules and from descriptions include nothing.
- **Consent.** No text that nobody agreed is delivered as in force, and the program writes only what a print showed and a person said yes to (section 3).
- **Trust runs from the holder.** A part decides for itself and below. What comes from elsewhere (a mounted package) is pinned by a digest that the holder writes, and can reach nothing outside its own folder.
- **Observed data is validated and never becomes truth.** A record and an example are checked against the facts. They change no fact about rules. A record made under a text that has since changed is reported as such.

### 1.5 The properties

Each is a testable statement of the format text, of the interface or of both. T1 to T10 hold for valid states and for the sound delivery targets of a partial state.

| | Statement |
|---|---|
| T1 order | The facts do not depend on the order in which files are met. |
| T2 inputs | The rules delivered to a delivery target x depend only on: the faces of the parts from the root to the part of x; the faces of the parts those adopt from; the file of x; the files of the ways of working x follows; the heading lines of the information files x uses. |
| T3 monotony | Adding a rule that has no `Replaces:` line removes no delivered pair. |
| T4 downward | A rule with no `Applies to:` line in part q is a candidate for every delivery target in or below q. |
| T5 exact effect | The rule added in T3 is delivered to exactly the delivery targets in or below its part and the parts adopting from it; nothing else changes. |
| T6 need | The digest of need changes for exactly the delivery targets whose delivered rules, used texts or own text changed. |
| T7 closed references | Both ends of every edge, and both members of every candidate, are addresses in the facts. |
| T8 adoption | Adoption is one step, and adopting twice is adopting once. |
| T9 replacement | A rule is removed for x only by a candidate for x that names it. A chain keeps the last. Nothing is reinstated. |
| T10 completeness | Two states with equal facts have equal bytes in every file. |
| T11 pages | A page is a function of the facts; whenever what is delivered changes, a page changes, where pages are declared. |
| T12 reach | A fault changes no delivery line of a target that is sound before and after (format text, 3.2). |
| T13, T14 | An error that sets nothing aside, and a notice, give no `out` and no `gap` line; adding a file that is set aside changes no delivery line of a sound target. |
| T15 table | A newer character table changes no facts of a state whose characters an older table holds. |
| T16 tools | A tool with no `Effect:` line is covered by no grant; no line lists an `attest` tool (interface). |
| T17 consent | The eight laws of consent of the interface. |
| T18 find | Under `find --exact`, two implementations give the same rows, order and `matched` (interface). |
| T19 header | For a header that a YAML 1.2.2 processor accepts, `name` and `description` are the scalars the processor reads (format text, 3.4). |
| T20 follows | `uses` and `need` depend on the links of a way of working by their form alone: a `Follows:` line adds its target and its closure, a plain link to a way of working adds nothing. |

---

## 2. The folder as a person sees it

Five sizes, from one file to several organisations.

### 2.1 The smallest folder

One file, two lines.

```text
AGENTS.md
```

```markdown
# The hut
BASE: 2.0.
```

The facts are a few lines: the format and the character table, the file, the part with its title and its `BASE:` line, and the state line. Any folder of documents with a face like this one is a BASE folder: every other document is information, and a document that BASE cannot read as text (a file that is not UTF-8, a name that a disk cannot store on every system) is set aside with a finding that names it, while the rest of the folder answers. The format refuses names and constructs that would mislead a reader (`index.md`, a near miss of a reserved name; a symbolic link; a heading written with an underline inside a rule), and in the prose of a document it only notes them: no prose of a note is ever an error.

### 2.2 One person: one face and a price list

```text
AGENTS.md      examples.md      prices.md      INDEX.md (generated)
```

`AGENTS.md`:

```markdown
# Cabane du Grand Lue
BASE: 2.0. Views: pages-3.

I am the warden of the Cabane du Grand Lue (52 beds). Drafts to guests come to me before they go out.

## Rules

### When a reply goes to a guest

Write in the guest's language. Sign "Cabane du Grand Lue, the hut team".

### When a group of ten or more books
Due: 2027-03-01 check the rate with the committee

Ask for the deposit that [Deposit](prices.md#deposit) gives, payable within 14 days.

## Ways of working

### Group booking
Use when: a club, a school or a company asks for beds for several people.
Names: Gruppenbuchung
Follows: tone

1. Ask for the dates, the number of people and the meal needs.
2. Read the deposit from [Deposit](prices.md#deposit).
3. Give the offer to the warden as a draft, written as [Tone](#tone) says.

### Tone
Use when: (followed only)

Short sentences. No exclamation marks.
```

`prices.md`:

```markdown
# Prices

## Deposit
Table: Party, People
Ranges: People
Decides: Deposit

| Party | People | Deposit |
|---|---|---|
| school | * | none, the class pays on arrival |
| club | ..9 | none |
| club | 10.. | 50% of the stay |
| else | * | ask the warden |
```

`examples.md`:

```markdown
- A walking club of twelve wants two nights in July => group-booking
- What is the capital of Peru => none
```

What the program computes from these files: one part; two rules; two ways of working, `group-booking`, which is proposed for tasks, and `tone`, which is followed only; one table; both rules delivered to `group-booking` and to the part; `group-booking` follows `tone`, so the text of `tone` is in its need, and cites `prices.md#deposit`; the table answers every party and every number of people with exactly one row; one line due on 2027-03-01; two examples, one naming a way of working that exists. The page `INDEX.md` lists `group-booking` under "Ways of working" and `tone` under "Followed only".

### 2.3 A small team: parts, skill folders, a tool

A tree of 13 files:

```text
AGENTS.md                       root: 2 rules
prices.md                       two tables
writing-to-guests/SKILL.md      followed only
kitchen/AGENTS.md               a part: 1 rule
kitchen/suppliers.md
kitchen/delivery-check/SKILL.md
reception/AGENTS.md             a part: 4 rules
reception/forms.md
reception/examples.md
reception/group-booking/SKILL.md
reception/group-booking/scripts/quote.py
reception/change-a-booking/SKILL.md
reception/key-loan/SKILL.md
```

`reception/AGENTS.md`:

```markdown
# Reception

Bookings, guests, payments.

## Rules

### When a group of ten or more books

Take the deposit from [Deposit](../prices.md#deposit) and say when it is due.

### When a booking is accepted

Say that dinner is at 18:30 and ask for the arrival time.

### When a key is lent for more than one night
Applies to: forms.md#key-register

A second person signs the key register as witness.

### When a price is quoted to a group
Replaces: ..#when-a-price-is-quoted
Applies to: group-booking

Quote per person and in total.
```

`reception/group-booking/SKILL.md`:

```markdown
---
name: group-booking
description: A club, a school or a company asks for beds for several people.
---
# Group booking
Names: Gruppenbuchung
Names: Un club voudrait venir à douze
Follows: ../../writing-to-guests

1. Ask for the dates, the number of people, the kind of party and the meal needs.
2. Work out the price with the tool below; never by hand.
3. Read the deposit from [Deposit](../../prices.md#deposit), by row.
4. Write the offer as [Writing to a guest](../../writing-to-guests/SKILL.md) says, and give it to the warden as a draft.

## Tool: quote
Script: scripts/quote.py
Input: nights, whole number
Input: adults, whole number
Input: half-board, yes or no
Effect: (none)

| nights | adults | half-board | gives |
|---|---|---|---|
| 2 | 12 | yes | 1632.00 816.00 |
| 1 | 4 | no | 168.00 0.00 |
```

What a person can see here without a program: the third rule of reception has a scope line, so it is for the ways of working that use the key register and for no other; the fourth replaces a rule of the root, which the root allows by `May be replaced.`, and only for group bookings. `group-booking` follows `writing-to-guests`, so that text is in its need and a rule scoped to it reaches group bookings. The tool says `Effect: (none)`: a call computes its result from its inputs and touches nothing. The facts say the same: the key rule is a candidate for `reception/key-loan` alone, with the reason `named reception/forms.md#key-register`; for `reception/group-booking` the root rule is `replaced` by the reception rule, and it stays delivered to the four other ways of working.

### 2.4 An organisation

A tree written for a whole organisation holds thousands of files. A person never sees that as one list. They see the folder of their own part, its face, and the generated page `INDEX.md` beside it, which lists the parts below and the ways of working here, each with the number of rules delivered to it. A fault in one file sets that file aside: the other parts answer as before, and the page of the part that holds the fault names it under "Incomplete".

### 2.5 Several organisations sharing a package

A tree of 14 files:

```text
AGENTS.md                                 the federation: 1 rule
office/                                   a part
sarziere/AGENTS.md                        a section: mounts and adopts hut-safety
sarziere/shared/hut-safety/AGENTS.md      a package: its face has a BASE: line
sarziere/shared/hut-safety/incident-report/SKILL.md
sarziere/grand-lue/AGENTS.md              replaces one rule of the package
sarziere/lauihuette/...
```

`sarziere/AGENTS.md` begins:

```markdown
# Sarziere section
Adopts: shared/hut-safety
Mounts: shared/hut-safety sha256:c17ea70775e69847cab8a551332a843cf132187f091347b7f0a7e291e8651fcf
```

`Mounts:` pins the bytes of the package: one changed byte below `shared/hut-safety` sets the package aside (E321) until a person reads the difference and writes the new digest; the ways of working that rest on it have a withheld gap, and the rest of the federation answers. `Adopts:` makes the unscoped rules of the package candidates for every way of working of the section, though the package sits beside the huts and not above them. `sarziere/grand-lue/AGENTS.md` replaces the package's rule on injuries, which the package marks `May be replaced.`

---

## 3. The operations and the agreed state

The operations are ring 2, and `specs/program.md` (Part 1) is their text. This section says what they are for.

### 3.1 Nine standard names

| Name | What it does |
|---|---|
| `find` | finds the ways of working, parts and things that a request names, and lists the parts as a catalogue |
| `at` | opens one address: a way of working with the rules delivered to it and the texts it follows, a rule with its reach, a part with its page, a row of a table |
| `why` | says why a rule is delivered to a target, or why not |
| `check` | lists the findings, the reach of each fault and its repair, and the lines due |
| `facts` | prints M(state) |
| `change` | builds a proposed state from a text, an edit or a list of edit lines, and prints what it would change, with a witness; `change --from` compares two states |
| `keep` | writes the proposed state of a print, given its witness |
| `undo` | returns to the state before a `keep` |
| `run` | runs a tool under the run clause: a tool is run only under an allowance or a witness its holder gave |

### 3.2 The agreed state

A text that nobody agreed is never delivered as in force. The program keeps an **agreed state**: under git, the tree of `HEAD`; elsewhere, a manifest under `.base/`. The lookups (`find`, `at`, `why`, `run`) answer on the **state in force**: the agreed texts where an agreement exists, the disk elsewhere. A rule written by hand into a face is shown as `not yet agreed` until a person agrees it. With no agreed state yet, answers read the disk and say so.

A change goes through one model, whatever door it comes by: `change` builds the proposed state and prints what it changes (rules gained and lost per way of working, texts added and removed, the digests of need that change, the pages that change), with a witness; the person reads the print and says yes; `keep <witness>` writes exactly what was printed; `undo` returns.

### 3.3 What only a comparison shows

`check` reads one state. It names damage; it cannot see an edit whose result is a folder a person could have meant (1.2). Those edits are seen by the print of `change`, and by `change --from` between two states: a face deleted (every rule of it lost for each way of working below), a scope line deleted (the rule gained by more ways of working), a rule moved, a way of working that stopped following another (its digest of need changed). The standard recipe of a pipeline is therefore three commands, in this order:

```text
base check
base test
base change --from rev:<target branch>
```

The first two fail the pipeline on an error. The third never fails it: it writes the review comment, and a reviewer reads there what the change does to delivery.

### 3.4 The surfaces

- **Command line.** `base [-C <folder>] [--json] <name> [arguments]`. Each call reads the folder, computes the facts and answers.
- **Tool server.** `base serve` offers the operations as tools. `keep` and `undo` are offered under `--write`, `run` under `--run`.
- **Studio.** One page in a browser that shows the facts and runs the same operations through the server: the parts, one thing with what is delivered to it, the rules with their reach, find, tables, findings, and the proposals with their print. A change made there is a proposal that a person keeps.

---

## 4. Composition

### 4.1 Three ways across the tree, each opened by the one who is affected

A rule goes downward by position. Three written lines let something cross that, and each is written by the party it affects.

| Line | Written by | Effect | Refused when |
|---|---|---|---|
| `Adopts: <part or rule>` | the part that receives | the rules named become candidates for the adopting part and below | the source is above the adopter already (E316); the rule has a scope line (E317) |
| `May be replaced.` and `Replaces: <rule>` | the first by the author of the rule, the second by the replacer | where both are candidates, the replaced rule is not delivered | the rule is not opened (E312); a cycle (E313); two replacers for one target (E314) |
| `Mounts: <part> sha256:<digest>` | the holder | the package's bytes are pinned | the digest differs (E321); the target is no package (E320) |

### 4.2 Packages

A package is a part with its own `BASE:` line. It is self-contained: no reference leaves it (E324), no dot name hides in it (E325), and it is mounted by a part above it (E322 otherwise). Its rules reach its own ways of working by position, and the package is sealed against its holder: no rule of a holder reaches into it by position, by a scope line or by adoption. To let a package's rules reach the holder's other parts, the holder adopts them. To change one of them in the holder's own parts, the holder replaces it, if the package opened it. A way of working of the holder may follow one of the package by a `Follows:` line. A package is published as a folder at a tag; a copy of its files and the pin are all the format holds of it.

### 4.3 Replaceable parts

A replaceable part is a command declared outside the format (in the program's own configuration, by the person who runs it), that reads a request and writes lines. The core validates everything it returns against the facts and names its failure as a failure. Storage, finding, views, execution, the played conversation, the messages and the reader itself are such parts; `specs/program.md` lists them. A replaceable part is never declared inside the folder: a declaration there would let a folder obtained from someone else choose what runs on the reader's machine.

### 4.4 One role each

| | Its role | What BASE therefore does not have |
|---|---|---|
| git | the store of states where a folder is a repository: history, the agreed state, a branch as a draft, the other state of a comparison, the transport of a package | a second history, a proposal queue, a cache |
| forge | people and gates: identity, review, owners by path, the required pipeline (`check`, `test`, then `change --from` against the target branch as the review comment) | approvals, roles, a registry |
| harness | the conversation: loading the faces, the model, connectors, schedules, session records | a chat, a model call, a scheduler |
| BASE | the format, the function M, the agreed state, the nine operations | |

---

## 5. Shaping by talking

### 5.1 The kernel

The kernel is the description of the root part: the only prose every session sees whatever the task. It is no part of the format: M does not test it, and a folder without it is valid. The program ships one kernel per language, and a variant for folders that declare pages; the line `start` writes one into a new folder, and `base connect` proposes the harness file that points a harness at it. `specs/program.md` gives their text and how each is measured.

### 5.2 A change of text

The assistant decides the label from what was said (a standing "from now on" with a condition is a rule; a figure is a row; "this is how we do X" is a way of working), drafts it, runs `change`, and shows the exact text, its home in the words of the work and the tasks that would receive it.

> **Person.** For groups, ask for the deposit only at booking, not when we invoice.
>
> *The assistant drafts a scope line for the rule in the face of reception and runs `change`. It prints: no longer delivered to 19 ways of working, all in billing; 1 page changes; a witness.*
>
> **Assistant.** Here is the rule as it would read: "When a group of ten or more people books: ask for a deposit of 50% of the stay, payable within 14 days." It stays with reception. It would no longer reach the 19 payment tasks, for example deposit reminders and group invoices, and would still reach the 25 booking tasks. Shall I?
>
> **Person.** Yes.
>
> *The assistant runs `keep` with the witness of that print.*

If the draft adds a fault, the print says so before the person sees anything, and `keep` refuses a proposal that adds one (the ratchet). Without the program the assistant says what it counted and how, and never claims a check it did not run.

### 5.3 A change of structure

> **Person.** Packed lunches are really a supplies matter.
>
> *The assistant runs `change` with the move of `packed-lunch` from meals to supply. It prints: gains 6 rules, loses 4; no reference to rewrite; 5 pages change.*
>
> **Assistant.** I can move "packed lunch" from meals to supplies. It would then receive the supplies rules. It would no longer receive four kitchen rules: allergies, food intolerances, alcohol under 16, no hot meal after 20:00. The allergy rule matters for a packed lunch. Move it, leave it, or move it and keep the allergy rule for it?
>
> **Person.** Move it and keep the allergy rule.
>
> *The assistant adds an `Applies to:` line to the allergy rule in the face above both parts, runs `change` again (gains 6, loses 3), and on a yes runs `keep` with the new witness.*

Creating a part is the same change: a new folder with a face, and moves. A rule reaches only downward, so an empty new part changes nothing for anyone.

### 5.4 What "self-organising" means in BASE

A folder does not reorganise itself. Three steps of four are computed. **Noticed**, by the program, each an equality or an emptiness read from the facts: a rule whose scope lines name exactly one part; the same rule text in every part below one part; two ways of working with equal text; the notices N402, N404, N405, N419 and N421. **Proposed**, by the assistant: at most one, after the person's task, as a question in the words of the work. **Computed**, by `change`. **Agreed**, by the person, with `keep`. No mechanism supplies a model that offers the right reorganisation at the right time.

### 5.5 Migration

**From a 1.5.3 folder.** `specs/program.md` specifies the converter `base-from-1` and gives every mapping. Each agent becomes a part, each of its processes a skill folder, and each competence a skill folder followed only; route tests become lines of examples files. The prose of an agent goes to `about.md`, an information file beside its face, and the converter asks, once per agent, whether each block of it is a rule, a step of a way of working or text to keep. A tool section gets no `Effect:` line until a person answers the one question the converter asks for it.

The new root takes the name of the folder read as its title, or the one given with `base-from-1 <folder> --title <title>`. A code span that names a carried file becomes a link, which a way of working delivers; the report lists each with its file, its line and where it leads, so that the person can reject it before saying yes.

A freshly converted folder has no agreed state until the person keeps it: until then `base at` reads the disk and says so. `base change` prints the first agreement, and `base keep` with its witness keeps it.
