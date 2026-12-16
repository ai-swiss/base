# Brief: {{programme}}

Rendered from the state by the runner at sequence {{seq}}. Do not edit: run the runner.

{{done}} of {{total}} items done, {{ready}} ready, {{claimed}} claimed, {{blocked}} waiting for a decision, {{abandoned}} abandoned.

## Do first

{{first}}

## Held by a lane

{{#claimed_items}}
- {{id}}: {{title}}, lane {{lane}}, until {{until}}
{{/claimed_items}}

## Ready

{{#ready_items}}
- {{id}}: {{title}} ({{weight}})
{{/ready_items}}

## Waiting for the person

{{#pending}}
- {{id}}: {{title}}, holds {{holds}}
{{/pending}}

## Handed back by relay, to verify

{{#relayed_items}}
- {{id}}: {{title}}, left: {{left}}
{{/relayed_items}}
