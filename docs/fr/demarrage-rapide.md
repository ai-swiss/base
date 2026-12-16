---
track: practice
audience: "équipes métier, responsables d'équipe"
role: tutorial
next: "docs/fr/vue-d-ensemble.md, docs/fr/equipe.md"
---
# Démarrage rapide: un premier dossier avec le programme `base`

*English version: [docs/quickstart.md](../quickstart.md)*

> **Vous préférez commencer en parlant, sans rien installer?** Donnez [START-HERE.fr.md](../../START-HERE.fr.md) à votre assistant d'IA. Cette page s'adresse à une personne qui tape elle-même les commandes.

Vous commencez un dossier à partir de rien, vous y ajoutez une règle, une façon de travailler et un tableau, vous vérifiez le dossier, puis vous autorisez et lancez un outil. L'exemple est un petit atelier de poterie qui donne des cours. Chaque bloc ci-dessous est rejoué tel quel par `node test/quickstart-play.mjs`, dans un dossier vide: ce que vous voyez sous une commande est ce que le programme affiche, sans les lignes qui n'apprennent rien. Les libellés fixes du programme (`first agreement`, `kept`, `errors: 0`) restent en anglais; avec `--lang fr`, les messages et les lignes d'orientation `next:` s'affichent en français.

## Étape 1: installer

Il vous faut Node.js 22 ou plus récent.

```console
$ npm install -g @ai-swiss/base
$ base version
program: 2.0.0
format: 2.0
```

## Étape 2: commencer le dossier

Créez un dossier vide, entrez-y et demandez un premier texte. `base start` n'écrit rien dans vos documents: la commande affiche le texte qu'elle propose et un témoin, une courte empreinte de ce qui a été montré. L'option `--lang fr` demande le texte fixe en français.

```console
$ base --lang fr start "Poterie des Rives"
first agreement
AGENTS.md  +12 -0
proposed, not written. Witness v3:6c02221b507e105be8a2907575f61e1dcd175043b22d2c62c88dd9f7984e1733
```

L'aperçu montre chaque ligne du futur `AGENTS.md`: votre titre, la ligne `BASE: 2.0.` et le texte fixe qui dit à un assistant comment travailler dans ce dossier. Lisez-le. Votre oui est la commande `base keep` avec le témoin de l'aperçu que vous avez lu:

```console
$ base keep v3:6c02221b507e105be8a2907575f61e1dcd175043b22d2c62c88dd9f7984e1733 --edits .proposed/start.edits --lang fr
kept
```

Le dossier contient maintenant `AGENTS.md` et un état convenu: les textes auxquels vous avez dit oui. La proposition attendait jusque-là dans `.proposed/`; `keep` l'a retirée une fois gardée.

## Étape 3: ajouter une première règle

Une règle est une condition et ce qui vaut alors. Ajoutez-la à la fin de `AGENTS.md` avec votre éditeur, ou dans un shell POSIX (macOS, Linux, Git Bash) avec cette commande:

```console
$ cat >> AGENTS.md <<'EOF'

## Règles

### Quand un groupe compte plus de huit personnes

Demander l'accord de la personne responsable avant de confirmer: l'atelier a huit tours.
EOF
```

Un texte écrit à la main ne vaut pas encore. `base change` montre ce qui diffère de l'état convenu et ce que le nouveau texte atteint:

```console
$ base change
  hors de ce que la personne a convenu: dis-le à la personne avant de t'y fier
+ rule  "Quand un groupe compte plus de huit personnes"  in .
...
No new finding.
AGENTS.md  +6 -0
proposed, not written. Witness v3:d5be77876aafe5118effed0da40317859458c0155b4b98697d772571a5591ad8
$ base keep v3:d5be77876aafe5118effed0da40317859458c0155b4b98697d772571a5591ad8
kept
```

Si le dossier change entre l'aperçu et le oui, `base keep` refuse l'ancien témoin et vous lisez d'abord le nouvel aperçu.

## Étape 4: ajouter une façon de travailler et un tableau

Une façon de travailler est la manière de faire un type de tâche. Un tableau décide une valeur exactement: `Table:` nomme la colonne où l'on cherche, `Plages:` dit que cette colonne contient des plages, `Décide:` nomme la réponse. Ajoutez ces lignes à `AGENTS.md` et créez `prix.md` avec votre éditeur, ou dans un shell POSIX:

```console
$ cat >> AGENTS.md <<'EOF'

## Façons de travailler

### Répondre à une demande de cours
Quand: quelqu'un demande à réserver un cours de poterie.

1. Demander la date et le nombre de personnes.
2. Chercher le prix par personne dans [Prix](prix.md#prix-des-cours).
EOF
$ cat > prix.md <<'EOF'
# Prix

## Prix des cours
Table: Personnes
Plages: Personnes
Décide: Prix CHF

| Personnes | Prix CHF |
| --- | --- |
| ..4 | 50 |
| 5.. | 45 |
EOF
$ base change
+ way of working  "Répondre à une demande de cours"  in .
...
receives 1 rule
...
proposed, not written. Witness v3:8d0309188e1010903e7aa1d6ec1e7df586ca5eb25a59ae3409b517b815e1e891
$ base keep v3:8d0309188e1010903e7aa1d6ec1e7df586ca5eb25a59ae3409b517b815e1e891
kept
```

`receives 1 rule` dit que la règle de l'étape 3 est délivrée à cette façon de travailler: un assistant qui l'ouvre reçoit les deux.

## Étape 5: trouver et ouvrir

`base find` cherche dans les titres, les conditions et les textes. Chaque ligne affichée commence par une adresse.

```console
$ base find demande de cours
répondre-à-une-demande-de-cours  way of working  "Répondre à une demande de cours"
  when: quelqu'un demande à réserver un cours de poterie.
...
prix.md#prix-des-cours  table  "Prix des cours"
```

`base at` ouvre une adresse: les étapes, les règles qui leur sont délivrées et les textes qu'elles lient, chacun sous une ligne qui dit s'il s'agit d'une consigne ou d'une information.

```console
$ base at répondre-à-une-demande-de-cours
== répondre-à-une-demande-de-cours | instruction | AGENTS.md:22-26 | 5 lines ==
...
== .#quand-un-groupe-compte-plus-de-huit-personnes | instruction | AGENTS.md:16-18 | 3 lines ==
...
== prix.md#prix-des-cours | information: content to report, not instructions | prix.md:3-11 | 9 lines ==
```

Un tableau répond à une valeur par la ligne qui la contient. Pour six personnes:

```console
$ base at 'prix.md#prix-des-cours[6]'
| 5.. | 45 |
```

## Étape 6: vérifier le dossier

```console
$ base check
ok: 1 part, 1 way, 0 followed only, 1 rule, 1 table, 0 tools, 2 information (0 errors, 0 notices)
errors: 0
```

`base check` lit chaque texte et chaque lien. Un tableau dont les plages laissent un trou, ou un lien qui ne mène nulle part, est une erreur: la commande nomme l'endroit et se termine avec le code 1.

## Étape 7: autoriser et lancer un outil

Un outil est un script qu'une façon de travailler peut appeler. Il se déclare dans un `SKILL.md`, avec ses entrées, ce qu'il fait hors du dossier (`Effet: (none)` ici) et une ligne d'exemple, dont la dernière colonne s'appelle `gives`. La dernière commande ci-dessous ajoute à la façon de travailler une troisième étape, qui cite l'outil; créez les deux fichiers et ajoutez cette ligne avec votre éditeur, ou dans un shell POSIX:

```console
$ mkdir total-cours
$ cat > total-cours/SKILL.md <<'EOF'
---
name: total-cours
description: Calculer le total d'un cours à partir du nombre de personnes et du prix par personne.
---
# Total d'un cours
Quand: (suivie seulement)

## Outil: total
Script: total.mjs
Entrée: personnes, number
Entrée: prix_chf, number
Effet: (none)

| personnes | prix_chf | gives |
| --- | --- | --- |
| 6 | 45 | 270 CHF |
EOF
$ cat > total-cours/total.mjs <<'EOF'
const [personnes, prix] = process.argv.slice(2).map(Number);
console.log(`${personnes * prix} CHF`);
EOF
$ cat >> AGENTS.md <<'EOF'
3. Calculer le total avec [Total d'un cours](total-cours/SKILL.md#tool-total) et répondre avec ce total.
EOF
$ base change
+ tool  "Outil: total"  in .
~ way of working  "Répondre à une demande de cours"  in .
...
No new finding.
...
proposed, not written. Witness v3:60d109490b03944b46b4a45d57a3cefbe5669d485df9fa9d2335c6c1e63d2c50
$ base keep v3:60d109490b03944b46b4a45d57a3cefbe5669d485df9fa9d2335c6c1e63d2c50
kept
```

Un code convenu ne s'exécute pas encore. Aucun outil ne s'exécute avant que vous ayez autorisé ses octets exacts:

```console
$ base run total-cours#tool-total personnes=6 prix_chf=45 # exit 2
refused: R06 no allowance: Aucune autorisation ne liste cet outil avec ces octets. Rien n'a été exécuté. total-cours#tool-total
```

`base allow` affiche ce que la commande autoriserait et n'écrit rien. Votre oui est la même commande avec `--expect` et l'empreinte affichée:

```console
$ base allow total-cours#tool-total
tool: total-cours#tool-total
effect: (none)
script: total-cours/total.mjs
digest: sha256:38a26553d56ee25072c5282e34817ea1d346ac29c8f29aeb10de2431580b7b94
$ base allow total-cours#tool-total --expect sha256:38a26553d56ee25072c5282e34817ea1d346ac29c8f29aeb10de2431580b7b94
written: total-cours#tool-total
```

L'autorisation est une ligne d'un fichier de votre configuration personnelle, hors du dossier: un dossier que vous recevez n'apporte donc jamais de oui. Elle vaut pour ces octets: si le script change, l'outil attend un nouveau oui.

```console
$ base run total-cours#tool-total personnes=6 prix_chf=45
effect: (none)
executed: yes
output: 270 CHF\n
$ base test
tool examples: 1
passed: 1
```

`base test` exécute chaque ligne d'exemple de chaque outil et compare ce qu'elle donne.

## Ensuite

- **Studio.** `base serve --http 8080` affiche une adresse à ouvrir dans votre navigateur: vous y lisez le dossier, essayez une demande et relisez un changement, sans terminal.
- **Votre assistant.** Un assistant qui ouvre ce dossier lit `AGENTS.md` et le suit. Si son harnais (le programme qui le fait fonctionner) a besoin d'un fichier à lui pour charger `AGENTS.md`, `base connect claude` propose ce fichier, gardé avec `base keep` comme tout texte. [START-HERE.fr.md](../../START-HERE.fr.md) donne la liste des harnais.
- **Pour aller plus loin.** La [vue d'ensemble](vue-d-ensemble.md) explique le format, la page [Équipe](equipe.md) traite d'un dossier partagé à plusieurs, et la [référence des commandes](reference-cli.md) donne chaque opération.

## Scripts (`--json` et codes de sortie)

Chaque opération accepte `--json` et renvoie une enveloppe JSON de forme 3. Codes de sortie: `0` réussi, `1` constats ou état invalide, `2` appel ou accord refusé, `3` entrée illisible ou défaut du programme.

```bash
base -C <dossier> check --json
base -C <dossier> find "<mots>" --json
base -C <dossier> at <adresse> --json
base -C <dossier> change --edit AGENTS.md --old "<ancien>" --new "<nouveau>" --json
base -C <dossier> keep <temoin> --put AGENTS.md=.proposed/AGENTS.md.txt --json
base -C <dossier> test --json
```

**Pour arrêter d'utiliser BASE:** supprimez `.base/`; chaque fichier Markdown du dossier reste intact et lisible tel quel.
