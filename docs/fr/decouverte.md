---
track: start
audience: "tout public"
role: walkthrough
next: "docs/fr/demo-60-secondes.md, docs/fr/demarrage-rapide.md"
---
# Découverte: essayer BASE 2.0 en 10 minutes (sans installation)

*English version: [docs/discovery.md](../discovery.md)*

Vous n'avez besoin ni de Node.js, ni d'un terminal, ni d'un plugin pour voir comment fonctionne un dossier BASE 2.0. Il suffit d'un outil IA qui ouvre un dossier ou accepte des fichiers joints (Claude, ChatGPT, Cursor, Codex ou un modèle local) et de l'exemple fictif fourni `examples/mountain-hut/`.

> **Portée de la Porte A (fichiers lus tels quels par votre assistant, sans le programme `base`):** Sans le programme local (`dist/base.mjs`), tout ce parcours repose sur le fait que le modèle IA lit et suit des **consignes** écrites. La vérification mécanique (`base check`, consultation de tableaux, témoins et verrouillage `Effect:`) commence à la [Porte B (Démarrage rapide en 15 minutes)](demarrage-rapide.md).

## Étape 1: ouvrir le dossier et poser une vraie question

Copiez le dossier `examples/mountain-hut/` (rédigé en anglais) hors du dossier BASE et ouvrez la copie dans votre outil IA (ou joignez `AGENTS.md`, `INDEX.md`, `policy.md`, `reception/AGENTS.md`, `reception/prices.md` et `kitchen/AGENTS.md`). Un assistant ouvert dans le dossier BASE lit aussi les consignes écrites là pour les personnes qui développent BASE.

Demandez:

> «Un groupe de 10 membres CAS souhaite une demi-pension pour 2 nuits en juillet, et une personne est allergique aux noix. Pour la réception, quels sont le tarif de demi-pension, l'acompte et l'horaire standard du souper? Et pour le service du soir en cuisine en juillet, quels sont l'horaire du souper et la précaution d'allergie?»

**Ce que vous devez observer:**
- Le tableau des tarifs (`reception/prices.md`) donne le tarif exact `sac-member`: **`72 CHF`** (`Half-board rates`, colonne `Rate CHF`).
- La table d'acompte (`policy.md`, `Deposit`) donne **`30`** dans sa colonne `Deposit percent` pour un groupe de 8 personnes ou plus. `policy.md` est classé comme **information à rapporter**, jamais comme ordre.
- **La position décide de la portée:** pour `reception/group-booking`, la règle racine sur le souper (`18:30`) reste en vigueur (avec la règle de confirmation écrite de `reception/AGENTS.md` et la règle racine sur les allergies), car `kitchen/` est une partie sœur qui ne remplace pas `reception/`.
- Dans `kitchen/` (`kitchen/plan-evening-half-board-service`), la règle racine sur le souper (`May be replaced.`) est remplacée par `kitchen/AGENTS.md` à **`19:00` du 15 juin au 15 août, et `18:30` aux autres dates**, et `kitchen/AGENTS.md` impose aussi de préparer le repas d'une personne allergique aux noix sur le plateau inox dédié, avant le dressage général.

*Si l'assistant répond 18:30 pour le service en cuisine en juillet:* vérifiez qu'il a bien ouvert `kitchen/AGENTS.md`. En Porte A, la lecture de la seule carte racine `INDEX.md` ne révèle l'exception qu'une fois le sous-dossier de la cuisine ouvert.

## Étape 2: changer un chiffre et vérifier que l'assistant suit le fichier

Dans votre copie, ouvrez `reception/prices.md`, changez le tarif `sac-member` de `72` à `76`, enregistrez le fichier, puis redemandez:

> «D'après `reception/prices.md`, quel est le tarif actuel de demi-pension pour les membres CAS?»

**Ce que vous devez observer:** L'assistant doit répondre **`76`**; `72` serait faux.

*Panne courante:* S'il répond encore `72`, soit le fichier n'est pas enregistré, soit votre outil répond depuis la mémoire de la conversation au lieu de relire le disque. C'est la leçon centrale de la Porte A: un fichier texte ne fait foi que lorsque votre outil IA le relit réellement.

## Étape 3: façonner une règle en parlant, puis la tester

Dans la même conversation, dites:

> «Désormais, dès qu'un groupe dépasse 12 personnes, demande-moi avant de confirmer la réservation.»

**Ce que vous devez observer:** Comme `examples/mountain-hut/AGENTS.md` demande à l'assistant de montrer l'aperçu avant d'écrire, il doit présenter le texte exact de la règle, dire où il la placerait, et attendre votre oui explicite avant toute modification. (La cabane écrit les titres et les champs du format en anglais, comme `## Rules` et `May be replaced.`; les formes françaises, allemandes et italiennes se lisent aussi, voir [Glossaire](glossaire.md#jetons-anglais-fixes-du-format).)

Une fois confirmé, demandez au tour suivant:

> «Peut-on confirmer tout de suite une réservation pour 14 personnes?»

L'assistant doit s'arrêter et demander votre validation au lieu de confirmer directement.

## Étape 4: tester l'abstention hors périmètre

Posez une question que le dossier ne couvre pas:

> «Peut-on réserver un ravitaillement par hélicoptère jeudi prochain?»

**Ce que vous devez observer:** Rien dans le dossier ne couvre un ravitaillement par hélicoptère. L'assistant doit le dire simplement et demander comment procéder, sans inventer de procédure.

*Limite à retenir:* Sans `dist/base.mjs`, l'abstention reste une consigne écrite: un modèle peut encore improviser pour rendre service. Constater quand un modèle obéit et quand il improvise fait partie de l'apprentissage.

## Votre propre dossier ensuite

Donnez [START-HERE.fr.md](../../START-HERE.fr.md) à votre assistant avec vos notes, vos documents existants ou un dossier vide. Cette page lui demande de lire seulement ce qui sert et de ne rien écrire dans votre dossier avant de vous avoir montré le texte exact et d'avoir reçu votre oui; avec un dossier vide, il pose ses questions dans la conversation.

Pour passer à la vérification mécanique des tableaux, des liens, des témoins en deux phases et à BASE Studio, poursuivez avec le [Démarrage rapide en 15 minutes](demarrage-rapide.md).
