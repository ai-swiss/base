---
track: start
audience: "tout public"
role: guide
next: "START-HERE.fr.md, docs/fr/demarrage-rapide.md"
---
# Utiliser BASE sans le programme

*English version: [docs/without-the-program.md](../without-the-program.md)*

Vous pouvez organiser un dossier au format texte BASE 2.0 et travailler avec un assistant IA même lorsque le programme `base` n'est pas installé. Cette page donne le texte exact à coller à votre assistant, dit qui BASE 2.0 ne sert pas encore et précise ce que cette voie perd.

## Qui BASE 2.0 ne sert pas encore

BASE 2.0 demande un dossier local que vous et votre assistant pouvez lire. Si vous utilisez uniquement une conversation sur le web ou au téléphone, sans dossier local, BASE 2.0 ne peut ni garder vos documents, ni suivre vos changements, ni vérifier vos règles. Si vous gardez le dossier sur votre propre machine, une conversation sur le web peut lire des fichiers joints et proposer des changements, que vous écrivez ensuite avec le programme: voir [Utiliser BASE depuis le web](depuis-le-web.md).

## Ce que cette voie perd

Sans le programme `base`:

- Aucune vérification déterministe ne contrôle les liens, les titres ou les tableaux de décision avant une réponse.
- Aucun état convenu n'enregistre la version d'une règle que vous avez approuvée.
- Aucune barrière d'effet ne bloque un script avant votre oui explicite.
- Votre assistant lit lui-même les fichiers Markdown à chaque tour: le respect des règles repose sur le modèle, et aucun contrôle mécanique ne le vérifie.

## Texte à coller à votre assistant

Copiez et collez le bloc ci-dessous au début d'une session sans le programme `base`:

```text
Tu n'as pas le programme `base` dans cette session. Lis directement les fichiers Markdown de ce dossier (`AGENTS.md`, `SKILL.md` et les fichiers qu'ils lient).
<!-- base:no-program-no-kept -->
Ne dis jamais à la personne qu'un changement est «gardé» ou «en vigueur» dans un état convenu: sans le programme, il n'y a pas d'état convenu. Dis clairement que tu as modifié un simple fichier sur disque (ou montré un texte à coller).
<!-- base:no-program-no-witness -->
N'invente, ne cite et n'imprime jamais un témoin (`v3:...` ou `r3:...`): seuls les calculs du programme `base` produisent un témoin.
Montre toujours le texte exact de chaque changement proposé et attends un oui explicite avant d'écrire.
```

Le texte qu'imprime `base connect claude-web`, `base connect chatgpt` ou `base connect paste` est le noyau du dossier, écrit pour un assistant qui lit les fichiers du dossier et dispose du programme: collez le bloc ci-dessus avec lui.

## Hôtes sur fichiers seuls mesurés en conversation

<!-- base:m-portes-tier-3 -->
*Aucun hôte fonctionnant sans terminal ni connexion MCP n'a encore fait l'objet d'une campagne de conversations mesurée ([Limites](limites.md)).*
