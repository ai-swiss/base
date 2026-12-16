# Incident Severity and SLA Tables

Universal operational triage tables for engineering and service teams.

## Severity Matrix
Table: User impact, Data risk
Decides: Severity, Postmortem

| User impact | Data risk | Severity | Postmortem |
| --- | --- | --- | --- |
| outage | * | S1 | required within 48h |
| degraded | yes | S1 | required within 48h |
| degraded | else | S2 | required within 5d |
| minor | yes | S2 | required within 5d |
| minor | else | S3 | summary in weekly log |
| else | * | S4 | optional |

## Response Windows
Table: Outage duration
Ranges: Outage duration
Decides: Escalation

| Outage duration | Escalation |
| --- | --- |
| ..14.9 min | on-call responder |
| 15.0..59.9 min | service lead + status update |
| 60.0.. min | incident commander + executive notice |

Before you look up a duration, round it down to a tenth of a minute, the precision of this table.
