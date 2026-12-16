# Exemples BASE 2.0 exécutables et paquets de départ

[English](README.md) · **Français**

Chaque dossier de `examples/` est un dossier BASE 2.0 autonome, vérifié en direct par `npm run test:docs`. Chaque `AGENTS.md` racine commence par son titre, sa ligne `BASE:` et le noyau de sa langue, tels que `base start` les écrit. Vous pouvez en ouvrir un directement dans un assistant IA (Porte A: les fichiers lus tels quels par votre assistant), l'interroger en ligne de commande ou par MCP (Porte B: le programme `base`, en ligne de commande ou comme serveur MCP), ou l'examiner dans BASE Studio (Porte C: BASE Studio dans le navigateur). Aucun exemple ne contient de `CLAUDE.md`: pour un assistant qui ne lit que son propre fichier, écrivez ce fichier dans votre copie avec `base connect <assistant>` (pour Claude Code, la seule ligne `@AGENTS.md`).

## Dossiers d'équipe complets

| Dossier | Ce qu'il montre | Commandes rapides (depuis la racine du dépôt) |
| --- | --- | --- |
| [`dupont-quotes/`](dupont-quotes/) | Un flux minimal de devis commerciaux (`AGENTS.md`, la table vérifiée `vat.md`, `policies/discounts.md` et un outil de démonstration `send-quote` soumis à `Effect:`). Sert à la [démo en deux tours](../docs/fr/demo-60-secondes.md). | `node dist/base.mjs -C examples/dupont-quotes check`<br>`node dist/base.mjs -C examples/dupont-quotes at 'vat.md#swiss-vat-rates[standard]'` |
| [`mountain-hut/`](mountain-hut/) | Une organisation en plusieurs parties (`reception/`, `kitchen/`, pages `INDEX.md` générées sous `Views: pages-3.`, héritage des règles et remplacements `May be replaced.` / `Replaces:`, un outil de tarification pur qui déclare `Effect: hut.price.compute (none)`). Sert à la [découverte en 10 minutes](../docs/fr/decouverte.md). | `node dist/base.mjs -C examples/mountain-hut check`<br>`node dist/base.mjs -C examples/mountain-hut at reception`<br>`node dist/base.mjs -C examples/mountain-hut serve --http 8420` |
| [`cabinet-morel/`](cabinet-morel/) | Un cabinet de physiothérapie à Sion, écrit entièrement en français: le noyau français, les mots réservés en français (`## Règles`, `## Façons de travailler`, `Quand:`, `## Outil:`, `Effet:`), trois règles, une façon de travailler sous un titre et une dans un dossier de skill, une table vérifiée des tarifs des séances et un outil pur qui calcule le montant d'une série de séances. | `node dist/base.mjs -C examples/cabinet-morel check`<br>`node dist/base.mjs -C examples/cabinet-morel at 'tarifs.md#tarifs-des-séances[individuelle]'` |

## Paquets de départ universels à monter (`Mounts:`)

Ces paquets ne contiennent le droit d'aucun pays: aucun changement de loi n'oblige à les mettre à jour. Copiez l'un des deux dossiers sous `shared/<nom>` dans votre propre dossier BASE 2.0. Écrivez la ligne d'édition `["pin","shared/<nom>"]` dans un fichier sous `.proposed/` et prévisualisez l'épingle avec `node dist/base.mjs -C <votre-dossier> change --edits .proposed/pin.edits`. Une fois que la personne a dit oui, écrivez-la avec l'appel `keep` que donne l'aperçu (`base keep <témoin> --edits .proposed/pin.edits`). Reprenez ses règles avec `Adopts: shared/<nom>`, et remplacez dans votre propre `AGENTS.md` toute règle marquée `May be replaced.` ([Travailler en équipe](../docs/fr/equipe.md)).

| Paquet | Ce qu'il apporte | Vérification rapide |
| --- | --- | --- |
| [`packs/co-thinking/`](packs/co-thinking/) | Des tables de calibrage de la relecture humain-IA (`calibration.md`, dont des tranches de taux d'erreur en pour cent), la discipline de citation `[TO VALIDATE]`, la séparation entre produire et apprendre (`May be replaced.`), des noms en plusieurs langues (`Names:`) et un outil pur de score de préparation, dont la ligne `Effect:` déclare le niveau `none`. | `node dist/base.mjs -C examples/packs/co-thinking check`<br>`node dist/base.mjs -C examples/packs/co-thinking at 'calibration.md#error-rate-bands[0.55%]'` |
| [`packs/incident-hygiene/`](packs/incident-hygiene/) | Des tables de gravité et de délais de réponse aux incidents (`severity.md`, avec des plages de durée en `min`), la discipline du retour arrière obligatoire, des règles d'escalade adaptables (`May be replaced.`) et un calcul pur du budget de disponibilité d'un SLA à 99,9 %, dont la ligne `Effect:` déclare le niveau `none`. | `node dist/base.mjs -C examples/packs/incident-hygiene check`<br>`node dist/base.mjs -C examples/packs/incident-hygiene at 'severity.md#response-windows[20.0 min]'` |

La décimale la plus fine écrite dans une colonne de plages en fixe le pas, donc une valeur écrite avec plus de décimales ne trouve aucune ligne ([Glossaire](../docs/fr/glossaire.md)). `calibration.md` écrit ses tranches à deux décimales, donc `0.55%` trouve sa ligne. `severity.md` écrit ses délais à une décimale de minute, donc `14.95 min` est refusée avec `R02 no row`. Chaque table dit sous elle comment arrondir une valeur avant de la chercher.

## Essayer les outils

`base test` n'exécute les exemples d'un outil que dans un dossier validé, une fois que la personne a autorisé cet outil. Dans une copie d'un exemple: `base change`, puis l'appel `base keep <témoin>` que donne son aperçu, puis `base allow <outil>` et, après le oui de la personne, le même appel avec `--expect` et l'empreinte qu'il a affichée. `base test` exécute alors les lignes d'exemple de chaque outil de niveau `none` ou `read`. Il n'exécute jamais le bouchon `send-quote` de `dupont-quotes`, dont l'effet est externe.

## Remarques sur les dossiers complets

- Dans `dupont-quotes`, `check` n'affiche aucun constat. Le dossier ne déclare aucune vue: il n'a pas de page et rien n'est affiché à propos des pages ([démo en deux tours](../docs/fr/demo-60-secondes.md)).
- Dans `mountain-hut`, le pourcentage d'acompte est écrit une seule fois, dans la table vérifiée de `policy.md#deposit`. La réservation de groupe le cherche là et le passe à l'outil `calc-stay`: un changement de la politique se fait donc dans cette table seule. Les lignes d'exemple de `calc-stay` donnent le pourcentage en entrée: elles testent le calcul et restent justes quand la politique change.
- Dans `mountain-hut`, la règle de cuisine «Summer season late dinner timing» fixe 19:00 du 15 juin au 15 août. Aux autres dates, elle renvoie à l'heure de la règle racine qu'elle remplace, et cette heure reste écrite une seule fois.
- Dans `cabinet-morel`, le tarif d'une séance est écrit une seule fois, dans la table vérifiée de `tarifs.md`. L'outil `calcul-serie` le reçoit en entrée. Les mots du format qui n'ont qu'une forme y restent en anglais: la colonne `gives` des lignes d'exemple d'un outil, la ligne `else` d'une table, le niveau `(none)` de `Effet:`, les types de `Entrée:` et les clés d'en-tête `name` et `description` d'un fichier de skill.
