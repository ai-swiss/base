# Co-Thinking Calibration Tables

Reference tables for calibrating human oversight and quality thresholds across any domain or jurisdiction.

## Review Calibration
Table: Error cost, Verifier
Decides: Review mode, Record

| Error cost | Verifier | Review mode | Record |
| --- | --- | --- | --- |
| low | yes | spot-check sample | none |
| low | else | skim before sending | none |
| medium | yes | inspect verifier output and edge cases | optional |
| medium | else | full line-by-line human review | recommended |
| high | yes | verify inputs, run verifier, sign off explicitly | required |
| high | else | human-led drafting with AI critique only | required |
| else | * | full line-by-line human review | required |

## Error Rate Bands
Table: Defect rate
Ranges: Defect rate
Decides: Action

| Defect rate | Action |
| --- | --- |
| ..0.50% | keep current check and monitor |
| 0.51%..2.50% | add a targeted rule or example row |
| 2.51%.. | move the invariant into a checked table or pure tool |

Before you look up a defect rate, round it to two decimals, the precision of this table.
