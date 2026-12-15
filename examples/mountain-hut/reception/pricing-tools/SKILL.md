---
name: pricing-tools
description: Compute group stay totals and deposits from nightly CHF rates and a deposit percent.
---
# Pricing tools
Use when: (followed only)

Deterministic arithmetic helpers for reception quotes. The deposit percent comes from [Deposit](../../policy.md#deposit), which gives 0 where no deposit is due. Amounts are in CHF with two decimals, and the deposit is rounded to the centime, half up.

## Tool: calc-stay
Script: calc.mjs
Input: nights, number
Input: guests, number
Input: rate_chf, number
Input: deposit_percent, number
Effect: hut.price.compute (none): computes the stay total and the deposit from its four inputs

| nights | guests | rate_chf | deposit_percent | gives |
| --- | --- | --- | --- | --- |
| 2 | 12 | 72 | 30 | total=1728.00 CHF, deposit=518.40 CHF |
| 1 | 8 | 86 | 30 | total=688.00 CHF, deposit=206.40 CHF |
| 1 | 1 | 72.35 | 30 | total=72.35 CHF, deposit=21.71 CHF |
