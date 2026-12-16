---
name: triage-task
description: Decide how to split a recurring workflow between human judgment, checked tables, and pure scripts.
---
# Triage an AI-Assisted Workflow
Names: Cadrage d'une tâche IA
Names: KI-Aufgabenprüfung
Names: Valutazione compito IA

1. Look up the stakes and deterministic check status in [Review Calibration](../calibration.md#review-calibration).
2. If observed errors exist, look up the remediation tier in [Error Rate Bands](../calibration.md#error-rate-bands).
3. Compute the readiness score with [Tool: readiness-score](#tool-readiness-score) over four yes/no criteria: clear goal, authoritative source, bounded failure cost, and named human reviewer. It names any missing criterion and the next step that closes it.
4. Propose the narrowest structure needed (a rule, a checked table, or a script) and leave final sign-off to the named owner.

## Tool: readiness-score
Script: score.mjs
Input: goal_clear, yes or no
Input: source_named, yes or no
Input: failure_bounded, yes or no
Input: owner_named, yes or no
Effect: review.readiness.score (none): computes a readiness score from four answers of yes or no

| goal_clear | source_named | failure_bounded | owner_named | gives |
| --- | --- | --- | --- | --- |
| yes | yes | yes | yes | 4/4 ready |
| no | yes | yes | yes | 3/4 clarify-goal-first (missing: goal_clear) |
| yes | no | yes | yes | 3/4 name-source-first (missing: source_named) |
| yes | yes | no | yes | 3/4 add-verifier-first (missing: failure_bounded) |
| yes | yes | yes | no | 3/4 name-reviewer-first (missing: owner_named) |
| yes | yes | no | no | 2/4 clarify-before-automating (missing: failure_bounded, owner_named) |
| no | yes | no | no | 1/4 clarify-before-automating (missing: goal_clear, failure_bounded, owner_named) |
