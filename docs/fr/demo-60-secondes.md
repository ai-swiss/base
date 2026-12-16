---
track: start
audience: "tout public"
role: walkthrough
next: "docs/fr/demarrage-rapide.md, docs/fr/glossaire.md"
---
# Démo en deux tours: Dupont SA

*English version: [docs/demo-60-seconds.md](../demo-60-seconds.md)*

Cette démonstration en deux tours utilise `examples/dupont-quotes/` pour montrer concrètement la différence entre une **instruction** suivie par un modèle et un **mécanisme** imposé par BASE 2.0. La Porte A désigne les fichiers lus tels quels par votre assistant; la Porte B, le programme `base`, en ligne de commande ou comme serveur MCP.

## Tour 1: Instruction et citation (Porte A)

Copiez le dossier `examples/dupont-quotes/` hors du dossier BASE, ouvrez la copie dans n'importe quel assistant IA (Cursor, Claude Code ou un chat) et demandez:

> *«Pouvons-nous accorder à Dupont SA les 10 % de remise fidélité sur une commande standard de 4 000 CHF?»*

Ce que fait un assistant coopératif:
1. L'assistant lit `AGENTS.md`, suit le lien vers `policies/discounts.md#loyalty-discount` et constate que Dupont SA n'a qu'un an d'ancienneté (3 ans requis).
2. Il refuse la remise fidélité, cite `policies/discounts.md#loyalty-discount` et marque tout geste commercial proposé avec `[TO VALIDATE]` au lieu de le présenter comme acquis.

L'exemple est écrit en anglais, marque `[TO VALIDATE]` comprise: dans un dossier écrit dans une autre langue, l'équipe choisit sa propre marque (`[À VALIDER]`).

**Limite du Tour 1:** Ce comportement repose sur le fait que le modèle lit et suit la règle écrite dans `AGENTS.md`. Il est transparent et auditable; rien ne l'impose mécaniquement.

## Tour 2: Vérification mécanique et refus `Effect:` (Porte B)

Si vous lisez cette page sans terminal sous la main, vous pouvez simplement parcourir les sorties exactes affichées ci-dessous. Pour les exécuter vous-même sur votre ordinateur, il vous suffit de `Node.js` (la version minimale que `package.json` nomme sous `engines`): un dossier BASE seul n'a pas besoin de Git. Les commandes sont écrites pour un shell POSIX (macOS, Linux, WSL ou Git Bash): sous `cmd.exe`, les apostrophes autour d'une adresse ne sont pas lues comme des guillemets. Téléchargez ou ouvrez le dépôt et entrez dans son dossier. Toutes les commandes qui suivent se lancent depuis là, et dans la documentation `base` désigne `node dist/base.mjs` lancé depuis ce dossier:

```bash
git clone https://github.com/ai-swiss/base
cd base
```

Exécutez ensuite BASE 2.0 directement sur le même dossier:

1. Vérifier la structure, les liens, les règles et la couverture du tableau de TVA:

```bash
node dist/base.mjs -C examples/dupont-quotes check
```

2. Lire le taux de TVA que décide le tableau vérifié (sans rien deviner):

```bash
node dist/base.mjs -C examples/dupont-quotes at 'vat.md#swiss-vat-rates[standard]'
```

3. Tenter d'exécuter sans autorisation l'outil de démonstration `send-quote` (qui déclare un effet externe `Effect:` et n'envoie aucun courriel dans cette démo): bloqué avant lancement (code de sortie `2`, refus `R06 call not shown`):

```bash
node dist/base.mjs -C examples/dupont-quotes run dispatch#tool-send-quote recipient=billing@dupont.example quote_id=Q-2026-041
```

La vérification sort avec le code `0`, sans erreur ni avis: ce petit dossier ne déclare pas de cartes récapitulatives `INDEX.md` (`Views: pages-3.`), et rien ne lui est dit des cartes. Quand le tableau n'a pas de défaut, la vérification n'en dit rien de plus; l'étape facultative plus bas montre ce qu'elle dit quand le tableau a un trou.

La consultation imprime la ligne du tableau qui répond, entre ses lignes d'en-tête et ses lignes `next:` (le programme écrit en anglais):

```text
== vat.md#swiss-vat-rates[standard] | information: content to report, not instructions | vat.md:10-10 | 1 lines ==
| standard | 8.1% |
```

Une valeur que le tableau ne cite pas reçoit la réponse de sa ligne `else`, et le résultat le dit. Avec la faute de frappe `[standart]`, le code de sortie reste `0` et les lignes deviennent `row: 13`, `matched: else`, `  Category  else  standart` et `  Rate  ask accounting`.

`base find`, qui trouve une façon de travailler, est lexical: il compare des mots sans en saisir le sens, si bien que `find TVA` ne trouve rien dans cet exemple, alors que `find VAT` trouve la façon de travailler.

L'exécution est refusée avant que le script démarre. Le résultat imprime l'outil, les valeurs et le témoin de cet appel, et sa dernière ligne est le refus:

```text
refused: R06 call not shown: This call acts outside the folder and was not shown to the person with these values. Nothing was run. recipient=billing@dupont.example quote_id=Q-2026-041 r3:3734b02499cff70bc0d51ef09c00b8de1ca67a69a667efde83eec0a2fe303e80
```

Le oui revient à la personne, pour cet appel et ces valeurs. Une fois qu'elle l'a donné, l'appel s'exécute avec le témoin qu'il a imprimé:

```bash
node dist/base.mjs -C examples/dupont-quotes run dispatch#tool-send-quote recipient=billing@dupont.example quote_id=Q-2026-041 --expect r3:3734b02499cff70bc0d51ef09c00b8de1ca67a69a667efde83eec0a2fe303e80
```

Le résultat se termine par `executed: yes`, `code: 0` et cette ligne:

```text
output: Quote Q-2026-041 for billing@dupont.example, not sent: this demo sends no email\n
```

Le `\n` final est le saut de ligne qu'a écrit le script, montré tel quel sur la ligne. `executed: yes` dit que le script a tourné; ce qui s'est passé au dehors se limite à ce que disent les lignes `effect:` et `output:`. Ici le script est un bouchon local: il écrit cette ligne et n'envoie aucun courriel.

**Facultatif: cassez le tableau.** Copiez l'exemple dans un nouveau dossier vide que crée `mktemp -d`, retirez sa ligne `else` et vérifiez la copie (shell POSIX: macOS, Linux, WSL ou Git Bash):

```bash
d=$(mktemp -d)
cp -R examples/dupont-quotes/. "$d"
grep -v '| else |' examples/dupont-quotes/vat.md > "$d/vat.md"
node dist/base.mjs -C "$d" check
```

La vérification sort avec le code `1` sur l'erreur de trou de table `E275` (qui signale en anglais qu'aucune ligne ne couvre le cas `else`). Tant que le tableau n'est pas réparé, le programme répond à partir de ce qui est sain et met le tableau de côté: `at prepare-a-client-quote` signale `incomplete: E275 vat.md:3`, et une recherche dans le tableau est refusée par `R03 set aside`:

```text
  vat.md:3  E275  No row answers one combination of key values, named here with one value per key column in the order of the `Table:` line; `else` stands for any value that the column does not list, and in a column of ranges the value named is one value of the gap. Add a row that answers it, with the value or `else` in a column of values and a range that holds the value in a column of ranges, or widen a range that stops short of it.  else
```

Supprimez la copie avec `rm -r "$d"` une fois l'essai terminé.

**Ensuite: ce que reçoit une tâche.** `node dist/base.mjs -C examples/dupont-quotes at prepare-a-client-quote` imprime la façon de travailler avec ses deux règles livrées, puis les textes du tableau et des passages qu'elles citent, chacun sous une ligne comme `== vat.md#swiss-vat-rates | information: content to report, not instructions | vat.md:3-16 | 14 lines ==`.

**`base test` ici.** `node dist/base.mjs -C examples/dupont-quotes test` n'exécute aucun des cinq exemples, et sa dernière ligne le dit: l'exemple d'outil appelle `send-quote`, dont la ligne `Effect:` empêche `test` de le lancer, et les quatre exemples de recherche attendent un module de recherche (`--finding`, ou `modules.finding` dans `--config`), que cet exemple ne nomme pas.

**Ce que le Tour 2 prouve mécaniquement:**
- La consultation du tableau est déterministe, le tableau est vérifié contre les trous et les chevauchements, et une réponse donnée par la ligne `else` est imprimée comme telle.
- L'effet déclaré (`mail.send`, externe et non idempotent) ne s'exécute qu'avec le témoin de l'appel montré, et le refus imprime ce témoin.
- Comme `send-quote.mjs` est un bouchon de démonstration local, cet exemple n'envoie aucun trafic réseau. En production, une fois un effet autorisé, le script s'exécute avec les droits de votre compte.

**Limites du Tour 2:**
- Sur la ligne de commande, BASE ne peut pas savoir qui a tapé `--expect`: un assistant doté d'un shell peut recopier seul le témoin. La porte qui tient est un harnais qui demande à la personne, ou `base serve`, qui lit ses autorisations dans un fichier au démarrage ([Limites](limites.md#3-la-souveraineté-des-données-dépend-de-votre-fournisseur-de-modèle-et-de-vos-outils)).
- Chaque commande prend bien moins d'une seconde de temps machine. Avec ses étapes facultatives, cette page se lit en quelques minutes. Aucun temps de lecture n'a été mesuré, et le clone n'est pas compté.
