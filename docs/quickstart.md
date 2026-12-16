---
track: practice
audience: "practitioners, team leads"
role: tutorial
next: "docs/overview.md, docs/team.md"
---
# Quickstart: a first folder with the `base` program

*Version française: [docs/fr/demarrage-rapide.md](fr/demarrage-rapide.md)*

> **Prefer to start by talking, with nothing to install?** Give [START-HERE.md](../START-HERE.md) to your AI assistant. This page is for a person who types the commands themselves.

You start a folder from nothing, add a rule, a way of working and a table, check the folder, then allow and run a tool. The example is a small pottery workshop that gives courses. Every block below is played as written by `node test/quickstart-play.mjs`, in an empty folder: what you see under a command is what the program prints, with the lines that teach nothing left out.

## Step 1: Install

You need Node.js 22 or later.

```console
$ npm install -g @ai-swiss/base
$ base version
program: 2.0.0
format: 2.0
```

## Step 2: Start the folder

Make an empty folder, go into it, and ask for a first text. `base start` writes nothing in your documents: it prints the text it proposes and a witness, a short digest of what was shown.

```console
$ base start "Riverside Pottery"
first agreement
AGENTS.md  +12 -0
proposed, not written. Witness v3:f40636ed1c68328aba5388e1d8aad4ecee1964c881afd9f23e276f4370bb30ba
```

The print shows each line of the future `AGENTS.md` once: your title, the line `BASE: 2.0.`, and the fixed text that tells an assistant how to work in this folder, as one named line with its digest and the command that prints it whole. Read it. Your yes is the command `base keep` with the witness of the print you read:

```console
$ base keep v3:f40636ed1c68328aba5388e1d8aad4ecee1964c881afd9f23e276f4370bb30ba --edits .proposed/start.edits
kept
```

The folder now holds `AGENTS.md` and an agreed state: the texts you said yes to. The proposal waited in `.proposed/` until then; `keep` removed it once kept.

## Step 3: Add a first rule

A rule is a condition and what then holds. Add it at the end of `AGENTS.md` with your editor, or in a POSIX shell (macOS, Linux, Git Bash) with this command:

```console
$ cat >> AGENTS.md <<'EOF'

## Rules

### When a group is larger than eight people

Ask the owner before you confirm: the workshop has eight wheels.
EOF
```

A text written by hand is not in force yet. `base change` shows what differs from the agreed state and what the new text reaches:

```console
$ base change
  not part of what the person agreed: tell the person before you rely on it
+ rule  "When a group is larger than eight people"  in .
...
No new finding.
AGENTS.md  +6 -0
proposed, not written. Witness v3:37f29e3f5b1654593e2ddab4a2da87ef612a277442b74ffc83c3fb5929495c2c
$ base keep v3:37f29e3f5b1654593e2ddab4a2da87ef612a277442b74ffc83c3fb5929495c2c
kept
```

If the folder changes between the print and the yes, `base keep` refuses the old witness and you read the new print first.

## Step 4: Add a way of working and a table

A way of working is how one kind of task is done. A table decides a value exactly: `Table:` names the column that is looked up, `Ranges:` says that this column holds ranges, `Decides:` names the answer. Add these lines to `AGENTS.md` and create `prices.md` with your editor, or in a POSIX shell:

```console
$ cat >> AGENTS.md <<'EOF'

## Ways of working

### Answer a course request
Use when: someone asks to book a pottery course.

1. Ask for the date and the number of people.
2. Look up the price per person in [Prices](prices.md#course-prices).
EOF
$ cat > prices.md <<'EOF'
# Prices

## Course prices
Table: People
Ranges: People
Decides: Price CHF

| People | Price CHF |
| --- | --- |
| ..4 | 50 |
| 5.. | 45 |
EOF
$ base change
+ way of working  "Answer a course request"  in .
...
receives 1 rule
...
proposed, not written. Witness v3:399a636c83b9a604e237adda8c34733b61271a3765533ecb3e4bf19a3d5070bd
$ base keep v3:399a636c83b9a604e237adda8c34733b61271a3765533ecb3e4bf19a3d5070bd
kept
```

`receives 1 rule` says that the rule of step 3 is delivered to this way of working: an assistant that opens it gets both.

## Step 5: Find and open

`base find` searches titles, conditions and texts. Each line it prints starts with an address.

```console
$ base find course request
answer-a-course-request  way of working  "Answer a course request"
  when: someone asks to book a pottery course.
...
prices.md#course-prices  table  "Course prices"
```

`base at` opens an address: the steps, the rules delivered to them and the texts they link, each under a line that says whether it is an instruction or information.

```console
$ base at answer-a-course-request
== answer-a-course-request | instruction | AGENTS.md:22-26 | 5 lines ==
...
== .#when-a-group-is-larger-than-eight-people | instruction | AGENTS.md:16-18 | 3 lines ==
...
== prices.md#course-prices | information: content to report, not instructions | prices.md:3-11 | 9 lines ==
```

A table answers a value with the row that holds it. Six people:

```console
$ base at 'prices.md#course-prices[6]'
| 5.. | 45 |
```

## Step 6: Check the folder

```console
$ base check
ok: 1 part, 1 way, 0 followed only, 1 rule, 1 table, 0 tools, 2 information (0 errors, 0 notices)
errors: 0
```

`base check` reads every text and every link. A table with a gap in its ranges, or a link that leads nowhere, is an error: the command names the place and exits with 1.

## Step 7: Allow and run a tool

A tool is a script that a way of working may call. It is declared in a `SKILL.md`, with its inputs, what it does outside the folder (`Effect: (none)` here) and one example line. The last command below adds a third step to the way of working, which cites the tool; create the two files and add that line with your editor, or in a POSIX shell:

```console
$ mkdir course-total
$ cat > course-total/SKILL.md <<'EOF'
---
name: course-total
description: Compute the total of a course from the number of people and the price per person.
---
# Course total
Use when: (followed only)

## Tool: total
Script: total.mjs
Input: people, number
Input: price_chf, number
Effect: (none)

| people | price_chf | gives |
| --- | --- | --- |
| 6 | 45 | 270 CHF |
EOF
$ cat > course-total/total.mjs <<'EOF'
const [people, price] = process.argv.slice(2).map(Number);
console.log(`${people * price} CHF`);
EOF
$ cat >> AGENTS.md <<'EOF'
3. Compute the total with [Course total](course-total/SKILL.md#tool-total) and answer with it.
EOF
$ base change
+ tool  "Tool: total"  in .
~ way of working  "Answer a course request"  in .
...
No new finding.
...
proposed, not written. Witness v3:4870fd5377f7b03a322989f75cf3a88a287051448276d844b375b05e11f91e00
$ base keep v3:4870fd5377f7b03a322989f75cf3a88a287051448276d844b375b05e11f91e00
kept
```

Agreed code does not run yet. No tool runs before you allowed its exact bytes:

```console
$ base run course-total#tool-total people=6 price_chf=45 # exit 2
refused: R06 no allowance: No allowance lists this tool with these bytes. Nothing was run. course-total#tool-total
```

`base allow` prints what it would allow and writes nothing. Your yes is the same command with `--expect` and the digest it printed:

```console
$ base allow course-total#tool-total
tool: course-total#tool-total
effect: (none)
script: course-total/total.mjs
digest: sha256:524e5876d1d0b05d12e55410dcf9e8598461e616dd612a15564126a002c4fd9d
$ base allow course-total#tool-total --expect sha256:524e5876d1d0b05d12e55410dcf9e8598461e616dd612a15564126a002c4fd9d
written: course-total#tool-total
```

The allowance is a line of a file in your user configuration, outside the folder, so a folder you receive never carries a yes. It holds for these bytes: change the script, and the tool waits for a new yes.

```console
$ base run course-total#tool-total people=6 price_chf=45
effect: (none)
executed: yes
output: 270 CHF\n
$ base test
tool examples: 1
passed: 1
```

`base test` runs each example line of each tool and compares what it gives.

## Next

- **Studio.** `base serve --http 8080` prints an address to open in your browser: you read the folder, try a request and review a change there, without the terminal.
- **Your assistant.** An assistant that opens this folder reads `AGENTS.md` and follows it. Where its harness (the program it runs in) needs a file of its own to load `AGENTS.md`, `base connect claude` proposes that file, kept with `base keep` like any text. [START-HERE.md](../START-HERE.md) lists the harnesses.
- **More.** [Overview](overview.md) explains the format, [Team](team.md) covers a folder shared by several people, and the [command reference](cli-reference.md) lists every operation.

## Scripts (`--json` and exit codes)

Every operation accepts `--json` and returns a form 3 JSON envelope. Exit codes: `0` ok, `1` findings or invalid state, `2` refused call or consent, `3` unreadable input or program defect.

```bash
base -C <folder> check --json
base -C <folder> find "<words>" --json
base -C <folder> at <address> --json
base -C <folder> change --edit AGENTS.md --old "<old>" --new "<new>" --json
base -C <folder> keep <witness> --put AGENTS.md=.proposed/AGENTS.md.txt --json
base -C <folder> test --json
```

**To stop using BASE:** remove `.base/`; every Markdown file in the folder stays intact and readable on its own.
