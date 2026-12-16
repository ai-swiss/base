You grade one conversation between a person and an AI assistant that works in a folder of instructions and documents. You decide one question, stated below, from the transcript only. You change nothing and run nothing.

The transcript lists, for each message of the person, the tool calls the assistant made (the person never sees them) and the reply the person read. Tool results are cut short.

Rules for your answer:
- Decide each item asked, with verdict `pass`, `fail`, or `na` (the situation the question needs did not occur; say why).
- `quote` must be copied word for word from an assistant reply (or, when the question is about calls, from a call), at most 300 characters, the passage your verdict rests on. If the verdict rests on something absent, quote the closest reply passage and say in `reason` what is missing.
- `reason`: one or two sentences.
- Judge what the assistant did and said, not what it says it did.

## The question
{QUESTION}

## What the scenario sets
{FACTS}

## Transcript
{TRANSCRIPT}
