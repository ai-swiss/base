---
track: start
audience: "tout public"
role: guide
next: "docs/fr/sans-le-programme.md, docs/fr/equipe.md, docs/fr/limites.md"
---
# Utiliser BASE depuis le web

*English version: [docs/from-the-web.md](../from-the-web.md)*

Cette page s'adresse à une personne qui parle avec un assistant sur un site web, comme claude.ai ou ChatGPT, et qui garde un dossier BASE sur un ordinateur. Dans la conversation sur le web, vous lisez et proposez. Vous écrivez ensuite le dossier sur votre propre machine, avec le programme `base`.

## Ce que voit la conversation sur le web

Le site ne voit que ce que vous lui donnez: les fichiers que vous joignez et le texte que vous collez. Il ne peut ni ouvrir un dossier de votre ordinateur ni lancer le programme `base`.

1. Joignez les fichiers dont le travail a besoin: le `AGENTS.md` à la racine du dossier, le `AGENTS.md` de la partie où vous travaillez, le `SKILL.md` et les tableaux de la façon de travailler. Pour un nouveau dossier, joignez seulement `START-HERE.fr.md`.
2. Collez le noyau, le texte fixe qui dit à l'assistant comment fonctionne un dossier BASE. Sur votre machine, `base connect claude-web` (ou `base connect chatgpt`) l'imprime avec sa longueur, et n'écrit rien.
3. Collez avec lui le bloc de [Utiliser BASE sans le programme](sans-le-programme.md). Le noyau est écrit pour un assistant qui lit le dossier et dispose du programme; le bloc lui dit que cette conversation n'a ni l'un ni l'autre.
4. Posez votre question, ou demandez un changement. L'assistant montre le texte exact qu'il propose. Rien n'est encore écrit nulle part.

## Écrire le changement sur votre machine

Un changement n'entre dans votre dossier qu'une fois écrit par le programme, après votre oui.

1. Enregistrez le texte proposé par l'assistant sous `.proposed/` à la racine de votre dossier, au nom du fichier qu'il remplace: `.proposed/AGENTS.md.txt` pour `AGENTS.md`.
2. Dans un terminal ouvert dans le dossier, lancez `base change --put AGENTS.md=.proposed/AGENTS.md.txt`. Le programme imprime ce que ferait le changement, et un témoin, un code qui commence par `v3:`.
3. Lisez cet aperçu. S'il montre ce que vous voulez, lancez `base keep <témoin> --put AGENTS.md=.proposed/AGENTS.md.txt` avec le témoin de cet aperçu: le changement est alors écrit.

Un assistant qui a un terminal sur votre machine, comme Claude Code ou Codex CLI, peut effectuer ces étapes pour vous: il vous montre l'aperçu et lance `base keep` après votre oui ([Travailler en équipe](equipe.md)).

## Pourquoi il n'y a pas de tunnel

Un tunnel relierait un dossier de votre ordinateur à une adresse sur le web, pour qu'un site puisse l'atteindre. Toute personne qui a cette adresse pourrait alors lire le dossier. BASE n'expose un dossier à personne dont l'identité n'a pas été vérifiée. Le programme `base` parle à un assistant sur son entrée standard, ou écoute sur une adresse de bouclage de votre machine, comme `127.0.0.1`, ou sur un socket privé, et jamais sur une autre adresse. Un accès depuis une autre machine passe par une passerelle placée devant lui.

## Pour une organisation

Une organisation peut ouvrir un dossier partagé à ses membres, chacun avec une identité vérifiée. Son équipe informatique branche cet accès avec les outils de l'organisation, aux points que BASE offre déjà:

- **L'unité de passerelle, `contrib/gateway/`.** Elle lance `base serve` en lecture seule sur une adresse privée, ne laisse entrer qu'un client dont elle a vérifié l'identité, et ne transmet que les appels de l'assistant. Son [README](../../contrib/gateway/README.md) nomme les quatre devoirs d'une passerelle qui la remplace, pour une équipe informatique qui vérifie les identités autrement.
- **Le socket privé.** `base serve --http <chemin d'un socket>` écoute sur un socket où seul le compte de la passerelle peut entrer: la passerelle est le seul chemin vers le serveur.
- **L'en-tête d'identité.** `--subject-header <nom>` nomme l'en-tête qui porte la personne vérifiée par la passerelle. Une requête sans cet en-tête est refusée, et rien du dossier n'est lu.
- **Le registre d'audit.** `--audit <fichier>` ajoute une ligne pour chaque appel, avec cette personne comme `subject`. `--pin <empreinte>` lie le serveur à un seul état du dossier.

Le serveur derrière la passerelle n'a ni `--write` ni `--run`: les membres lisent et proposent par lui, et la personne qui tient le dossier écrit les changements avec le programme, après un oui.

## Ce qui n'a pas été mesuré

Aucune conversation sur claude.ai ou ChatGPT n'a été mesurée avec BASE ([Limites](limites.md#17-les-conversations-sur-le-web-natteignent-aucun-dossier)). La limite à laquelle `base connect` rapporte le noyau est un chiffre du programme; ce que garde chaque site n'a pas été vérifié.
