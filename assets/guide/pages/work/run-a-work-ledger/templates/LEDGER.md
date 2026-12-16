# Ledger: {{programme}}

Rendered from the state by the runner at sequence {{seq}}. Do not edit: run the runner.

## Items

| Item | Title | Status | Lane | Needs | Waits for | Rests on | Left |
|---|---|---|---|---|---|---|---|
{{#items}}
| {{id}} | {{title}} | {{status}} | {{lane}} | {{needs}} | {{blocked_by}} | {{decisions}} | {{left}} |
{{/items}}

## Produced files

| Item | File | Digest | Revision | Handed back |
|---|---|---|---|---|
{{#artifacts}}
| {{item}} | {{path}} | {{sha256}} | {{rev}} | {{source}} |
{{/artifacts}}

## Tests run by the runner

| Item | Command | Exit | Digest of the output | At |
|---|---|---|---|---|
{{#tests}}
| {{item}} | {{command}} | {{exit}} | {{sha256}} | {{at}} |
{{/tests}}
