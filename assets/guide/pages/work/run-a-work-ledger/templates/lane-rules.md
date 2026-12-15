# Lane rules

How several sessions work on one programme without stepping on each other. This page is information for the sessions that share the ledger. It tells no state: where the work stands is in the brief.

## One lane, one scope

A lane is one session, or one branch started by a session. It has an identifier and a scope: the paths it may write. Two lanes never share a path. The scope is written in the state when the lane is declared, and the check refuses a lane that wrote outside it.

## Claim before working

A lane takes an item with a claim, which holds a lease for a stated time, two hours unless said otherwise. A lane renews the lease of what it still works on. A lease that ran out is an orphan: the check names it, and any lane may take the item again after reading what the first lane noted.

## Findings are appended, never rewritten

Each lane appends its findings to the findings file, one line each, with its lane and the time. No lane changes or removes a line. Two lanes that append at once merge without conflict, because the file is merged by union and the order of its lines carries no meaning.

## The state has one writer at a time

The state is written by the runner alone, under a lock, to a temporary file that then takes the place of the old one. A lane that finds the lock taken waits and tries again; it never writes around it.

## When to run in parallel

Two ready items can run at once when the paths they write are disjoint and neither needs the other. Work whose parts depend on each other stays in one lane.

## A proof is a file

What proves a claim is the raw output of a test or a measurement, kept as a file in the folder of the lane. Nothing that proves lives in a temporary folder or in a folder that Git ignores. A test that pins a decided value carries the tag of that decision, the letter D and its number.

## The hand-back

A lane ends by handing back what it holds, with the files it produced and with what it did not do. The runner runs the tests itself; a lane never says that they pass. A lane that comes near a limit writes its notes, whose last line starts with NEXT, and hands back a part with what is left, before it stops. The last message of a lane is no hand-back: what is in no file was not delivered.

## Relayed returns

A session that records what a branch returned says that it relays. The return is then listed until that session has verified the claims that matter and noted it.

## Abandoning

A lane that cannot go on abandons what it holds, with the reason. Nothing is removed: the item stays, with its reason, and can be reopened.

## What only the person decides

What a lane could not decide goes to the decision queue, never into a note. Pushing, tagging and publishing are the person's gestures.
