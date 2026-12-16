# State: {{programme}}

Rendered from the state by the runner at sequence {{seq}}. Do not edit: run the runner.

## Where the work stands

{{done}} of {{total}} items done, {{ready}} ready, {{claimed}} claimed, {{blocked}} waiting for a decision, {{abandoned}} abandoned.

## Ready now

{{#ready_items}}
- {{id}}: {{title}} ({{weight}})
{{/ready_items}}

## Held by a lane

{{#claimed_items}}
- {{id}}: {{title}}, lane {{lane}}, until {{until}}
{{/claimed_items}}

## Waiting for a decision

{{#pending}}
- {{id}}: {{title}}, holds {{holds}}
{{/pending}}

## Handed back by relay, to verify

{{#relayed_items}}
- {{id}}: {{title}}, left: {{left}}
{{/relayed_items}}

## Abandoned

{{#abandoned_items}}
- {{id}}: {{title}}, because {{reason}}
{{/abandoned_items}}
