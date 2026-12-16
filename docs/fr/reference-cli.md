---
track: practice
audience: "équipes métier, ingénierie"
role: reference
next: "docs/fr/le-standard.md, specs/program.md"
---
# Référence de la ligne de commande (générée)

*English version: [docs/cli-reference.md](../cli-reference.md)*

<!-- Généré par scripts/build-catalogs.mjs depuis `node dist/base.mjs help`. Ne pas éditer à la main. -->

Cette référence est générée depuis `dist/base.mjs help`: elle reste identique au programme livré. L'aide du programme est en anglais, comme ses commandes et ses messages. Dans ces pages, `base` désigne `node dist/base.mjs`, lancé depuis un clone du dépôt.

```text
base: read, check and change a BASE folder.

Usage: base [-C <folder>] [--state <reference>] [--json] [--lang <tag>] [--config <file>] <word> ...
       base [<word>] --help
       base --version

Read
  facts [<relation>...]
  at <address>... [--body | --brief] [--pack <budget_tokens>]
  find [<word-or-prefix*>...] [--exact] [--part <part>] [--kind <kind>] [--meta <key>=<value>...] [--limit <n>] [--finder <name>]
  why <rule> [<way of working>]
  check [--on <date>] [--pin sha256:<digest>] [--packages] [--behind]

Act
  change [--put <path>[=<file>]...] [--edit <path> --old <text> --new <text>...] [--only <path>...] [--pages] [--back <witness>] [--from <state>] [--to <state>] [--edits <file>]
  keep <witness> [the arguments of its change]
  undo [<witness>] [--only <path>...] [--list] [--drop <date>] [--expect <drop witness>]
  start <title> [pages-3]
  connect <harness> [--settings] [--set <capability>=<level>...]
  run <tool> [<value>...] [--expect <run witness>] [--env <name>...] [--allowances <file>]
  test [<address>] [--request <text>] [--finding <cmd>] [--allowances <file>] [--finder <name>]
  allow [<tool or grant>] [--expect <digest>] [--list] [--drop <subject>] [--allowances <file>]

Other
  serve [--http <port or address:port or socket>] [--write] [--write-mode <read|write>] [--run] [--allowances <file>] [--expose-tools] [--runs <runs-dir>] [--folders <name=path>...] [--pin <digest>] [--audit <file>] [--audit-words] [--subject-header <name>] [--export <file>]
  data [<name> | guide | <page> | guide <page>]
  version
  help [<name>]

A reference is disk, dir:<folder>, rev:<revision> or facts:<file>.
An address is what find prints. <table>[<value>,...] names the row of a table that answers these values, one per key column: at prints what that row decides.
find searches every word in titles, when values, texts and example lines of every thing; --exact keeps the things that hold every word. Quote a prefix that ends with *, as in 'cancel*': the shell expands it otherwise.
check --on <date> also lists the lines due on or before that date; check reads no clock.
check --packages lists the mounted packages and opens no connection; check --behind asks their origins, on the hosts of behind_hosts in the configuration only.
An option written with ... is given once per value: --meta a=1 --meta b=2.
A grant is one quoted word, "<capability prefix> (<level>)", where <level> is none, read, local or external; without the brackets it is read. Example: base allow "mail.send (external)". base allow prints what it would allow and writes the line only with --expect and the digest it printed, on the person's yes.
test --finding takes its <cmd> as one quoted word, cut into words as a shell cuts them: quotes keep a space inside a word, and nothing is expanded. Example: --finding "node '/opt/my tools/finder.mjs'".
change prints what a change would do and writes nothing; keep, with the witness it printed and the same arguments, once the person said yes to that print, writes it. The witness covers every file the print reads: keep with the witness of the print the person saw, never one printed after their yes; if the folder moved since, keep is refused and the new print needs the yes again. A print that your own session stops before it runs wrote nothing and waits for nobody's permission: read base data reading-a-print before you answer.
change --edits takes a file of edits, one JSON array per line, or - for standard input; the edits are listed in base data guide/grammar-card.md
run takes the values of a tool by name, <name>=<value>; one value without its name serves a tool with one input. No tool runs without agreed code and an allowance of the person (base allow); a tool that acts outside the folder and is not idempotent runs with --expect and the witness of the call that was shown; a refused call prints the tool and what the person's yes would be, and runs nothing.
A new folder starts with the change ["start","<title>"].
Read guide pages on demand without installing them in your folder: base data guide lists them, and base data <page> reads one by its path or by its name alone, as base data reading-a-print does; the index is base data guide/AGENTS.md
Optional full guide change (for mounting inside a repo): base data guide.edits
The names of the fields of a list: add --json.
serve without --http serves on standard input and output; --runs and --subject-header need --http, --allowances needs --run, --audit-words needs --audit, and --pin stands without --folders. serve --export <file> writes Studio as one file with recorded answers and takes no other option of serve.
--help, or -h, after any word prints the usage of that word, as base help <word> does, and runs nothing.
--version, or -V, prints one line, base and the release, and runs nothing; base version prints what the program says of itself.
Exit codes: 0 answered; 1 the folder is not as it should be; 2 the call is refused; 3 not answered. A line that starts with refused: says why, whatever the code.
What each operation does: base data operations.tsv
```

## Colonnes de `find`

Sous sa forme texte, `find` imprime sa première ligne (`met nothing:`, `not searched:`, `common:`), puis chaque ligne trouvée avec son adresse, son étiquette et son titre entre guillemets droits, une ligne `when:` quand elle porte une valeur `Use when:`, et une ligne `matched:`, puis le catalogue par partie. Avec `--json`, chaque élément du membre `rows` porte ces colonnes, que le membre `columns` nomme. Dans l'ordre:

| N° | Colonne | Valeur |
| --- | --- | --- |
| 1 | `address` | l'adresse de la chose, telle que `at` la prend |
| 2 | `label` | ce qu'elle est, dans le mot anglais que le programme imprime: `part`, `rule`, `way of working`, `information`, `table` ou `tool`, ou l'étiquette d'un fichier d'outil ou lu par un harnais |
| 3 | `title` | son titre; pour un fichier d'information, son nom |
| 4 | `when` | sa valeur `Use when:`, pour une façon de travailler |
| 5 | `state` | `incomplete` ou `withheld` quand la chose a une lacune |
| 6 | `matched` | comment chaque mot l'a rencontrée: le mot, `=`, `*` ou `~`, le mot du texte, le champ, la ligne d'exemple |

## Ce que prend `at`

`base at <adresse>` imprime les textes de toute chose: une façon de travailler avec ses règles livrées et les textes qu'elles citent, une règle, un tableau, une ligne de tableau, un outil ou un passage. `--body` prend une partie et y ajoute les textes en vigueur; `--brief` prend une façon de travailler et n'en garde que les étapes et les règles livrées; deux adresses ou plus prennent des façons de travailler. Toute autre adresse avec ces options est refusée par `R02 kind`.

Pour la spécification normative complète de chaque opération, code de refus (`R01` à `R09`), enveloppe JSON et schéma MCP, voir [specs/program.md](../../specs/program.md).
