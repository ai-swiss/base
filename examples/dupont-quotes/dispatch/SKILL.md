---
name: dispatch
description: "An approved quote is to go to a client by email, after human validation. In this demo no email leaves: the tool only prints the quote number and its recipient."
---
# Dispatch tools

Only use these tools once the quote is approved and contains no `[TO VALIDATE]` markers.

## Tool: send-quote
Script: send-quote.mjs
Effect: mail.send: sends no email; only prints the quote number and its recipient
Input: recipient, text
Input: quote_id, text

| recipient | quote_id | gives |
| --- | --- | --- |
| billing@dupont.example | Q-2026-041 | Quote Q-2026-041 for billing@dupont.example, not sent: this demo sends no email |
