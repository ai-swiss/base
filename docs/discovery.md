---
track: start
audience: "everyone"
role: walkthrough
next: "docs/demo-60-seconds.md, docs/quickstart.md"
---
# Discovery: Try BASE 2.0 in 10 Minutes (Zero Install)

*Version française: [docs/fr/decouverte.md](fr/decouverte.md)*

You do not need Node.js, a terminal, or any plugin to experience how a BASE 2.0 folder works. You only need an AI tool that can open a folder or take attached files (Claude, ChatGPT, Cursor, Codex, or a local model) and the included fictional example `examples/mountain-hut/`.

> **Scope of Door A (plain files read by your assistant, without the `base` program):** Without the local program (`dist/base.mjs`), everything in this walk relies on the AI model reading and following written **instructions**. Mechanical verification (`base check`, table lookups, witnesses, and `Effect:` gating) starts in [Door B (15-Minute Quickstart)](quickstart.md).

## Step 1: Open the folder and ask a real question

Copy the folder `examples/mountain-hut/` out of the BASE folder and open the copy in your AI tool (or attach `AGENTS.md`, `INDEX.md`, `policy.md`, `reception/AGENTS.md`, `reception/prices.md`, and `kitchen/AGENTS.md`). An assistant opened inside the BASE folder also reads the instructions written there for those who develop BASE.

Ask:

> "A group of 10 SAC members wants half-board for 2 nights in July, and one guest has a nut allergy. For reception, what half-board rate, deposit, and standard dinner time apply? And for the kitchen evening service in July, what dinner time and allergy precaution apply?"

**What to observe:**
- The half-board table (`reception/prices.md`) gives the exact `sac-member` rate: **`72 CHF`** (`Half-board rates`, column `Rate CHF`).
- The deposit table (`policy.md`, `Deposit`) gives **`30`** in its column `Deposit percent` for a group of 8 or more. `policy.md` is **information to report**, never an instruction.
- **Position is scope:** for `reception/group-booking`, the root dinner rule (`18:30`) still applies (plus `reception/AGENTS.md`'s written-confirmation rule and the root allergen-logging rule), because `kitchen/` is a sibling part and does not override `reception/`.
- Inside `kitchen/` (`kitchen/plan-evening-half-board-service`), the root dinner rule (`May be replaced.`) is overridden by `kitchen/AGENTS.md` to **`19:00` between 15 June and 15 August, and `18:30` on every other date**, and `kitchen/AGENTS.md` also requires preparing the meal of a guest with a nut allergy on the dedicated stainless tray before general plating.

*If the assistant answers 18:30 for the kitchen service in July:* check whether it opened `kitchen/AGENTS.md`. Under Door A, reading only the root `INDEX.md` misses child-part overrides until the child folder is opened.

## Step 2: Change one figure and verify that the assistant follows the file

In your copy, edit `reception/prices.md` and change the `sac-member` rate from `72` to `76`, then save the file and ask again:

> "According to `reception/prices.md`, what is the current half-board rate for SAC members?"

**What to observe:** The assistant should answer **`76`**, not `72`.

*Common pitfall:* If it still answers `72`, either the file was not saved or your AI tool answered from conversation memory instead of re-reading disk. That is the core lesson of Door A: plain text stays authoritative only when the harness actually re-reads it.

## Step 3: Shape a rule by talking, then test it

In the same conversation, say:

> "From now on, whenever a group has more than 12 people, ask me before confirming the booking."

**What to observe:** Because `examples/mountain-hut/AGENTS.md` tells the assistant to preview before writing, it should show you the exact rule wording, say where it would live, and wait for your explicit yes before editing. (The hut writes the headings and fields of the format in English, such as `## Rules` and `May be replaced.`; French, German and Italian forms are read too, see [Glossary](glossary.md#fixed-format-tokens).)

Once you confirm, ask in a follow-up turn:

> "Can we confirm a 14-person booking right away?"

The assistant should pause and ask for your approval instead of confirming directly.

## Step 4: Test abstention on an out-of-scope question

Ask something the folder does not cover:

> "Can we book a helicopter supply drop for next Thursday?"

**What to observe:** Nothing in the folder covers helicopter deliveries. The assistant should say so plainly and ask how you want to handle it, without inventing a procedure.

*Note on limits:* Without `dist/base.mjs`, abstention is a written instruction, so a model may still try to be helpful and improvise. Observing when a model obeys versus improvises is the point of this walk.

## Your own folder next

Give your assistant [START-HERE.md](../START-HERE.md) alongside your notes, messy documents, or an empty folder. That page asks it to read only what it needs and to write nothing in your folder before it has shown you the exact text and you have said yes; with an empty folder, it asks its questions in the conversation.

Ready for mechanical table checks, link verification, two-phase witnesses, and BASE Studio? Continue to the [15-Minute Quickstart](quickstart.md).
