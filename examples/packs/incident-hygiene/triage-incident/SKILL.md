---
name: triage-incident
description: Classify an operational incident, compute remaining uptime budget, and coordinate rollback or escalation.
---
# Triage an Operational Incident
Names: Triage d'incident
Names: Vorfall-Triage
Names: Triage incidente

1. Determine the severity level and postmortem requirement from [Severity Matrix](../severity.md#severity-matrix).
2. Check the escalation tier for the elapsed duration in [Response Windows](../severity.md#response-windows).
3. Compute the remaining minutes of a 99.9% monthly SLA over a 30-day month (43,200 minutes, a budget of 43 whole minutes) with [Tool: sla-budget](#tool-sla-budget).
4. Prepare the status summary and rollback command for the responder to confirm.

## Tool: sla-budget
Script: sla.mjs
Input: downtime_minutes, whole number
Effect: incident.budget.compute (none): computes the minutes left of a 99.9% monthly downtime budget

| downtime_minutes | gives |
| --- | --- |
| 10 | 33 minutes remaining (within 99.9% SLA) |
| 43 | 0 minutes remaining (within 99.9% SLA) |
| 50 | -7 minutes (99.9% SLA breached) |
