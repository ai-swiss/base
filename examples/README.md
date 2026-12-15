# Runnable BASE 2.0 Examples & Starter Packages

**English** · [Français](README.fr.md)

Every folder inside `examples/` is a standalone, live-verified BASE 2.0 folder tested continuously by `npm run test:docs`. Each root `AGENTS.md` starts with its title, its `BASE:` line and the kernel of its language, as `base start` writes it. You can open any of them directly in an AI assistant (Door A: the plain files, read by your assistant), query them from the command line or MCP (Door B: the `base` program, on the command line or as an MCP server), or inspect them in BASE Studio (Door C: BASE Studio in the browser). No example holds a `CLAUDE.md`: for a harness that reads only its own file, write that file in your copy with `base connect <harness>` (for Claude Code, the one line `@AGENTS.md`).

## Complete team folders

| Folder | What it demonstrates | Quick commands (from repo root) |
| --- | --- | --- |
| [`dupont-quotes/`](dupont-quotes/) | Minimal commercial quote workflow (`AGENTS.md`, `vat.md` checked table, `policies/discounts.md`, and an `Effect:`-gated `send-quote` tool stub). Used in the [Two-Turn Demo](../docs/demo-60-seconds.md). | `node dist/base.mjs -C examples/dupont-quotes check`<br>`node dist/base.mjs -C examples/dupont-quotes at 'vat.md#swiss-vat-rates[standard]'` |
| [`mountain-hut/`](mountain-hut/) | Multi-part organization (`reception/`, `kitchen/`, generated `INDEX.md` pages under `Views: pages-3.`, rule inheritance and `May be replaced.` / `Replaces:` overrides, a pure pricing tool that declares `Effect: hut.price.compute (none)`). Used in the [10-Minute Discovery](../docs/discovery.md). | `node dist/base.mjs -C examples/mountain-hut check`<br>`node dist/base.mjs -C examples/mountain-hut at reception`<br>`node dist/base.mjs -C examples/mountain-hut serve --http 8420` |
| [`cabinet-morel/`](cabinet-morel/) | A physiotherapy practice in Sion, written wholly in French: the French kernel, reserved words in French (`## Règles`, `## Façons de travailler`, `Quand:`, `## Outil:`, `Effet:`), three rules, a way of working as a heading and one as a skill folder, a checked table of session rates and a pure tool that computes the amount of a series of sessions. | `node dist/base.mjs -C examples/cabinet-morel check`<br>`node dist/base.mjs -C examples/cabinet-morel at 'tarifs.md#tarifs-des-séances[individuelle]'` |

## Universal mountable starter packages (`Mounts:`)

These packages hold no law of any country, so no change of law forces an update. Copy either folder under `shared/<name>` in your own BASE 2.0 folder. Write the edit line `["pin","shared/<name>"]` in a file under `.proposed/` and preview the pin with `node dist/base.mjs -C <your-folder> change --edits .proposed/pin.edits`. Once the person said yes, write it with the `keep` call that the print gives (`base keep <witness> --edits .proposed/pin.edits`). Adopt its rules with `Adopts: shared/<name>`, and override any rule marked `May be replaced.` in your own `AGENTS.md` ([Working as a Team](../docs/team.md)).

| Package | What it provides | Quick check |
| --- | --- | --- |
| [`packs/co-thinking/`](packs/co-thinking/) | Human-AI review calibration tables (`calibration.md`, including error-rate bands in percent), `[TO VALIDATE]` citation discipline, producing-vs-learning separation (`May be replaced.`), multilingual `Names:`, and a pure readiness-scoring tool, whose `Effect:` line declares the level `none`. | `node dist/base.mjs -C examples/packs/co-thinking check`<br>`node dist/base.mjs -C examples/packs/co-thinking at 'calibration.md#error-rate-bands[0.55%]'` |
| [`packs/incident-hygiene/`](packs/incident-hygiene/) | Incident severity and response-window tables (`severity.md`, with `min` duration ranges), mandatory rollback discipline, customizable escalation rules (`May be replaced.`), and a pure 99.9% SLA uptime budget calculator, whose `Effect:` line declares the level `none`. | `node dist/base.mjs -C examples/packs/incident-hygiene check`<br>`node dist/base.mjs -C examples/packs/incident-hygiene at 'severity.md#response-windows[20.0 min]'` |

The finest decimal written in a range column sets its step, so a value written with more decimals matches no row ([Glossary](../docs/glossary.md)). `calibration.md` writes its bands to two decimals, so `0.55%` answers. `severity.md` writes its windows to one decimal of a minute, so `14.95 min` is refused with `R02 no row`. Each table says under it how to round a value before you look it up.

## Trying the tools

`base test` runs the examples of a tool only in an agreed folder, once the person allowed that tool. In a copy of an example: `base change`, then the `base keep <witness>` call that its print gives, then `base allow <tool>` and, on the person's yes, the same call with `--expect` and the digest it printed. `base test` then runs the example rows of each tool of level `none` or `read`. It never runs the stub `send-quote` of `dupont-quotes`, whose effect is external.

## Notes on the complete folders

- In `dupont-quotes`, `check` prints no finding. The folder declares no view, so it has no page and nothing is printed about pages ([Two-Turn Demo](../docs/demo-60-seconds.md)).
- In `mountain-hut`, the deposit percent is written once, in the checked table of `policy.md#deposit`. The group booking looks it up there and hands it to the `calc-stay` tool, so a change of the policy is a change of that table alone. The example rows of `calc-stay` give the percent as an input: they test the arithmetic, and they stay right when the policy changes.
- In `mountain-hut`, the kitchen rule "Summer season late dinner timing" sets 19:00 from 15 June to 15 August. On other dates it sends the reader to the time of the root rule that it replaces, so that time is written once.
- In `cabinet-morel`, the rate of a session is written once, in the checked table of `tarifs.md`. The tool `calcul-serie` takes it as an input. The words of the format that have one form only stay in English there: the column `gives` of the example rows of a tool, the row `else` of a table, the level `(none)` of `Effet:`, the types of `Entrée:` and the header keys `name` and `description` of a skill file.
