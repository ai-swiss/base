---
track: governance
audience: "journalistes, partenaires, institutions publiques"
role: press-kit
next: "docs/fr/preuves.md, docs/fr/limites.md, docs/fr/fondements.md"
---
# Dossier de presse

*English version: [docs/public/press.md](press.md)*

Produire du texte coûte de moins en moins cher; en garder la maîtrise reste exigeant. BASE est un cadre ouvert qui propose un standard en texte brut (non ratifié par un organisme de normalisation) pour structurer une méthode de travail avec l'IA, associé à un programme de référence libre (open source) qui s'exécute localement sur votre machine, porté par AI Swiss. Ce dossier rassemble les éléments publics stables de la version `2.0.0`.

## En une phrase

BASE (Bâtir des Assistants avec une Structure d'Expertise) associe un **format ouvert en texte brut** où vous décrivez vos règles, vos façons de travailler, vos tableaux vérifiés et vos outils dans des fichiers Markdown qui vous appartiennent, et un **programme libre exécuté localement** (ligne de commande, serveur MCP, BASE Studio) qui apporte par le code les garanties exactes qu'un modèle de langage ne peut pas offrir seul.

## Le problème

L'IA générative a ramené vers zéro le coût d'un brouillon plausible, tandis que sa vérification demeure tout aussi exigeante: partout où l'IA produit des résultats fiables en programmation ou en mathématiques, le modèle s'appuie sur un vérificateur extérieur, alors que dans la plupart des métiers aucun compilateur n'existe et aucun modèle ne connaît les règles, les seuils ou les exceptions d'une organisation. Attendre un modèle plus puissant ne suffit donc pas, et former durablement à l'IA repose désormais sur la science de l'interaction humain-IA et sur la manière de structurer l'information. Dans le même temps, la dépendance technologique se déplace des modèles et des données vers les méthodes de travail elles-mêmes: la mémoire automatique d'un assistant retient ce que l'outil sélectionne, tandis qu'une méthode écrite conserve ce qu'une équipe a choisi de formuler et de relire. Sans structure durable en texte brut que l'on possède, les règles s'éparpillent dans des interfaces propriétaires, la trace de ce qui a été vérifié disparaît et l'organisation cède la maîtrise de ses méthodes à des outils qu'elle ne contrôle pas.

## Les quatre objets

- La **méthode** est la manière de travailler: étapes, sources faisant autorité, règles, contrôles et décisions humaines.
- Le **format BASE 2.0** décrit cette méthode et ses relations dans des fichiers Markdown possédés par la personne ou l'organisation.
- La **référence** est l'état approuvé et versionné de cette méthode. Le programme de référence la vérifie de manière déterministe, calcule la portée exacte des règles et l'expose à tout outil compatible.
- L'**exécution** est ce qu'un modèle, un outil ou une intégration fait effectivement à partir de cette référence. Elle varie selon le modèle, les données, les permissions et l'intégration.

Dès qu'un assistant IA dispose d'un terminal ou d'une connexion MCP, ces vérifications et la livraison des règles se calculent localement, hors de la mécanique interne de la plateforme d'IA. BASE n'utilise aucun langage propriétaire d'orchestration d'agents. Il articule trois couches complémentaires: de la prose lisible pour l'intention et la responsabilité humaines, des tableaux de décision que les personnes lisent et que le logiciel prouve complets, et du code ordinaire pour les calculs, testé par le programme.

Le programme de référence distingue une consigne, que le modèle suit de manière faillible, d'un mécanisme que le logiciel applique lorsque l'action passe par la ligne de commande, le serveur MCP ou BASE Studio. Il pose deux points de décision. Avant toute écriture de fichier, il montre un aperçu, et l'écriture demande une confirmation liée à cet aperçu exact. Avant tout appel d'outil ayant un effet externe, l'appel reste bloqué tant qu'aucune autorisation explicite ne le couvre.

Son cœur fonctionne avec Node.js (à la version minimale que `package.json` nomme sous `engines`), en un seul fichier sans dépendance d'exécution. Des spécifications normatives et une suite de conformité reproductible l'accompagnent.

## Ce que BASE n'est pas

- **Il ne remplace aucune brique de sécurité ou de conformité d'entreprise:** IAM, SSO, RBAC, DLP et archivage légal demeurent dans l'infrastructure de l'organisation, et le format ne porte aucun champ vérifié désignant la personne responsable d'une méthode ou celle qui lui succède (les droits de revue relèvent de Git et de `CODEOWNERS`).
- **Il ne garantit ni la justesse des réponses d'un modèle ni son obéissance à la prose:** le programme garantit la livraison des règles et la lecture des tableaux, tandis que l'interprétation du langage naturel par le modèle reste probabiliste.
- **Il ne prouve pas à lui seul qu'une personne a lu un aperçu:** un témoin cryptographique prouve ce que l'aperçu a affiché, et sur la ligne de commande BASE ne sait pas qui a tapé une autorisation; la barrière humaine repose sur un harnais qui demande confirmation à la personne, ou sur un serveur démarré sans `--write` ni `--run`.
- **Il n'est ni un modèle ni un service cloud:** le choix du modèle, son hébergement et la juridiction des données restent extérieurs au dépôt.

## Origine et gouvernance

BASE a été **créé par Charles-Édouard Bardyn** (directeur scientifique, vice-président et cofondateur d'**[AI Swiss](https://a-i.swiss)**, association suisse indépendante à but non lucratif); il est aujourd'hui **maintenu par une seule personne** sous l'intendance d'AI Swiss et reste ouvert à la contribution et à la co-maintenance. Une revue de sécurité indépendante est prévue et n'a pas encore été menée. [Innovaud](https://innovaud.ch), l'agence de promotion de l'innovation du canton de Vaud, est partenaire du projet et aide à amorcer les cas d'usage des PME. BASE constitue une **proposition de standard ouvert** et un **commun ouvert**, sans être un standard ratifié par un organisme tiers: ses licences libres (Apache-2.0 / CC BY 4.0) garantissent que les versions publiées demeurent disponibles et réutilisables sans pouvoir être refermées, mais ne garantissent pas la continuité de la maintenance active. Les mécanismes déterministes du format et de la recherche ont été arrêtés par hypothèses et mesures sur corpus synthétiques ([Fondements scientifiques](../fr/fondements.md), [Registre de preuves](../fr/preuves.md)), et l'ensemble reste ouvert aux équipes de recherche et de terrain pour les éprouver et les étendre sur d'autres outils et modèles ([Limites](../fr/limites.md)).

## Licence et disponibilité

- Quatre licences: **Apache-2.0** pour le code, **CC BY 4.0** pour les contenus, **Unicode-3.0** pour les tables de caractères Unicode embarquées (version indiquée dans `suite/MANIFEST`) et **OFL-1.1** pour la police Inter embarquée (voir [Licence](../../LICENSING.fr.md)).
- Dépôt public: [github.com/ai-swiss/base](https://github.com/ai-swiss/base); premiers pas dans le [démarrage rapide en 15 minutes](../fr/demarrage-rapide.md).

## Citations

À part l'exergue du [Manifeste](../../MANIFESTO.fr.md), les citations attribuables ne sont pas publiées dans ce dépôt. Une citation datée ou une prise de parole doit être confirmée par AI Swiss.

## Visuels et démo

Les logos officiels sont versionnés dans [les visuels publics](https://github.com/ai-swiss/base/tree/main/docs/public/assets), sous licence CC BY 4.0, avec l'attribution recommandée «BASE, par AI Swiss, https://a-i.swiss». Les exemples exécutables dans [`examples/`](../../examples/) (`Dupont SA` et `Cabane du Grand Lue` sont des démonstrations fictives) permettent de préparer une démonstration locale; les réponses observées dépendent toutefois du modèle et de l'exécution choisis.

## Faits utiles

- Public visé: personnes indépendantes, PME, équipes, institutions; pensé d'abord pour un public francophone suisse, puis international.
- Approche: exécution locale sur votre poste, souveraineté cognitive sur la méthode autour des modèles (complémentaire de la souveraineté des données, sans s'y substituer), alliance du modèle et de la vérification par le code sous décision humaine.

Pour tout jalon daté ou chiffre en vue d'une publication, merci de vérifier l'état à jour auprès d'AI Swiss.

## Contact presse

Envoyez votre demande média par le [canal officiel d'AI Swiss](https://a-i.swiss), avec le sujet, l'échéance, le média, la langue souhaitée et le format attendu.
