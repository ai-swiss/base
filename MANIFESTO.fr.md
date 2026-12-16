# Manifeste BASE

**Posséder la structure de son expertise, à l'âge de l'IA.**

[English](MANIFESTO.md) · **Français** · [Deutsch](MANIFESTO.de.md) · [Italiano](MANIFESTO.it.md)

---

> «La transparence est la condition de la responsabilité quand les conséquences sont réelles. Une organisation doit pouvoir voir, en langage clair et en un lieu unique, ce que ses façons de travailler assistées par l'IA sont chargées de faire.»
>
> Charles-Édouard Bardyn, AI Swiss

L'IA générative change beaucoup de choses. Elle ne sait pourtant toujours pas ce que vous savez. Un modèle maîtrise quantité de domaines, mais il ne connaît ni votre clientèle ni l'histoire de vos dossiers. Il ignore vos contraintes, et rien ne lui dit quel risque vous acceptez ou comment vous tranchez. Un modèle brut ne garde aucune mémoire d'une session à l'autre; et lorsqu'un assistant dispose d'une mémoire automatique, il retient ce que l'outil sélectionne, tandis qu'une méthode écrite conserve ce que vous avez choisi de désigner et de relire. Le langage qui le pilote reste sous-spécifié, ce qui lui donne sa souplesse et le rend fragile. Sans instructions écrites, il improvise. Quand ces instructions sont dispersées entre plusieurs interfaces, plus personne ne peut les maintenir.

Les plateformes SaaS ont installé un réflexe: enfermer cette collaboration dans des espaces clos. Chaque agent s'y configure à la main. Les instructions et les permissions sont réparties sur plusieurs écrans, et c'est à vous de vous rappeler quel agent choisir. Les textes s'accumulent sans qu'on sache ce qui a guidé leur production. Plus personne ne peut dire ce qui a été vérifié ni ce qui peut resservir. La part qui relève d'une responsabilité humaine devient floue. L'IA finit par alourdir la charge mentale des personnes qui l'utilisent.

BASE prend le chemin inverse.

Le point de bascule est simple. Le texte coûte de moins en moins cher à produire. Le vérifier demande toujours du temps et de l'attention. Dans la plupart des métiers, aucun outil extérieur ne fait ce contrôle à votre place, comme un compilateur le fait pour du code. Une personne doit repérer les erreurs et les corriger. Elle doit aussi juger si la réponse sert son intention, avec une exigence proportionnée au risque qu'elle accepte. Le reste de ce manifeste découle de ce constat: les personnes doivent rester **capables de vérifier** sur la durée, sans être submergées.

## Ce que nous tenons pour vrai

1. **La valeur durable réside dans la structure de votre expertise.** Les modèles et les plateformes changent vite. Les fichiers où vous décrivez vos méthodes et consignez vos décisions doivent vous appartenir.
2. **Le texte fait foi.** Tout est écrit en Markdown. N'importe quel éditeur lit ces fichiers, et Git en suit l'historique. Aucune base de données propriétaire ne vous empêche de les emporter ou de les auditer.
3. **La vérification coûte plus que la génération.** Toute production de l'IA reste une hypothèse tant qu'une personne ne l'a pas vérifiée. Une bonne structure allège cette vérification. Une structure qui l'alourdit est mal conçue.
4. **Une garantie n'est réelle que si elle est appliquée.** Une consigne est un texte, et seul un modèle coopératif la suit. Un mécanisme est appliqué par le programme déterministe (en ligne de commande, comme serveur MCP ou dans BASE Studio). BASE distingue les deux et documente la frontière qui les sépare.
5. **La décision importante reste humaine et visible.** Les témoins d'aperçu explicites et les autorisations de capacités, appuyés sur les portes d'accord du harnais ou du serveur, laissent la main aux personnes. Les traces versionnées gardent la mémoire de ce qui a été fait.
6. **La souveraineté se démontre dans le détail.** Le cœur local de BASE n'appelle de lui-même aucun service distant. Seules font exception les appels Git explicites `check --behind` et une édition `fetch`, qui interrogent un dépôt déclaré. Des données peuvent toutefois sortir par un outil IA ou par un module facultatif que vous connectez; BASE ne filtre pas les sorties vers un modèle ou une API et n'encadre que les appels qui passent par lui (autorisations d'effet, nettoyage de secrets des modules). Complémentaire de la souveraineté des données sans jamais s'y substituer, la souveraineté cognitive repose sur un fait concret: vos fichiers de référence vous appartiennent. Ils restent lisibles et portables, et vous pouvez changer d'outil sans les perdre. Cette souveraineté se joue **autour des modèles**, dans la liberté d'organiser votre pensée et de travailler avec eux à votre façon.
7. **Ce qui compte doit rester visible.** On ne devrait jamais avoir à fouiller pour atteindre l'essentiel. BASE affiche en premier ce qu'il faut vérifier ou décider. Il indique la suite à donner, et l'aide reste à portée d'un mot. Chaque élément enfoui affaiblit un peu la vérification.

## Ce que nous ne promettons pas

BASE ne rend pas l'IA infaillible. Il ne remplace pas les outils de sécurité (IAM, DLP) ni l'archivage légal, et une grande organisation garde sa propre gouvernance. BASE fonctionne avec le modèle et l'interface de votre choix, quel qu'en soit le fournisseur. Il ne prétend pas que tout doive être automatisé. Il ne prête pas non plus à l'IA une intention ou une compréhension garanties. Chaque limite est décrite dans la [page des limites](docs/fr/limites.md).

BASE promet peu et s'appuie sur une **méthode exigeante**. Cette méthode structure la collaboration entre les personnes et l'IA, pour que le travail se vérifie et dure. La force de BASE vient de cette structure et de ses garde-fous. On avance par itérations et on recentre le modèle quand il dérive. Il doit expliquer ce qu'il fait. Une personne reste présente aux points qui comptent et valide selon le risque accepté.

Pour que cette vérification reste légère sans dépendre de l'intérieur d'un harnais d'IA, BASE déporte hors du modèle tout ce qui se calcule exactement. Dès qu'un harnais sait manipuler du texte et lancer une commande dans un terminal ou appeler un serveur MCP, il expose un ordinateur sur lequel une machine de référence déterministe calcule les règles livrées, les tableaux vérifiés, la recherche, l'aperçu des changements et le contrôle des effets hors de sa mécanique interne. L'attention humaine peut alors se concentrer sur le sens et les choix qui engagent, tandis que l'obéissance à la prose demeure liée au modèle et que la demande d'accord avant d'écrire ou d'agir demeure liée au harnais ou aux permissions du serveur. Là où cette mécanique pouvait être éprouvée sans dépendre d'un fournisseur, BASE 2.0 a procédé par hypothèses et mesures jusqu'à stabilisation des gains sur ses corpus d'essai ([registre de preuves](docs/fr/preuves.md#5-mesures-de-référence-archive-privée)), et laisse le terrain ouvert à toute personne qui voudra la mesurer et la porter plus loin sur d'autres harnais et modèles.

## Pourquoi cela compte, à toute échelle

Les mêmes principes servent une personne indépendante et, à plus grande échelle, une équipe ou une administration entière. Le progrès consiste à **structurer la relation** avec l'IA. Le jugement reste aux personnes. Vous écrivez ce que le système doit savoir et vous bornez ce qu'il peut faire. Les décisions qui engagent restent visibles. Vous pouvez alors avancer avec l'IA **sans dépendre d'une seule plateforme**. La structure de votre travail vous suit d'un outil à l'autre.

Dans un pays plurilingue, la langue compte aussi. Le contenu métier s'écrit dans la langue de votre choix. Les mots-clés de structure existent en français, en allemand, en italien et en anglais, et un dossier donne les mêmes faits dans chacune, ce qui le garde portable; quelques mots du format n'ont qu'une forme, en anglais. La documentation du cadre est tenue en français et en anglais. Ses traductions forment un commun que toute personne peut enrichir.

---

BASE est un commun ouvert, porté par [AI Swiss](https://a-i.swiss). Le code est sous licence Apache-2.0, la documentation et les ressources sous CC BY 4.0. Vous pouvez l'adapter librement et l'emporter où vous voulez.

*Écrivez ce qui compte et votre façon de travailler: votre structure vous appartient, et les décisions qui engagent passent par une personne.*
