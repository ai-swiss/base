---
track: start
audience: "pratique métier, enseignement, responsables d'équipe, recherche"
role: guide
next: "docs/fr/decouverte.md, docs/fr/vue-d-ensemble.md, docs/fr/fondements.md"
---
# Co-pensée humain-IA: cadre et principes

*English version: [docs/co-thinking.md](../co-thinking.md)*

*De nombreux cadres réglementaires et éthiques régissent l'usage de l'IA (protection des données, directives institutionnelles, codes de déontologie). La co-pensée humain-IA ne les remplace pas: elle donne des principes opérationnels, tirés des disciplines scientifiques citées plus bas, pour travailler avec rigueur à l'intérieur de ces cadres, en gardant la maîtrise et la responsabilité humaines au centre.*

## 1. Ce qu'est la co-pensée humain-IA

La **co-pensée humain-IA** est un cadre de principes pour la communication et la collaboration entre humains et systèmes d'IA, développé par AI Swiss. Il s'appuie sur la théorie de l'information, la cybernétique, l'informatique et les sciences cognitives, les disciplines qui étudient la communication fiable et le raisonnement conjoint entre entités aux profils cognitifs asymétriques. Sur cette page, le mot science désigne ces disciplines; la co-pensée est un ensemble de principes construit sur elles.

Une astuce de prompt ou une boucle mécanique de délégation (`entrée -> traitement -> sortie`) n'en donnent qu'une image partielle. La co-pensée fait passer de la communication *à travers* l'IA (consultée comme un oracle) à la communication *avec* l'IA (mobilisée comme partenaire de réflexion non humain): **l'IA entre dans la boucle de la personne**, et la personne ne se borne plus à valider en bout de chaîne automatisée.

La nécessité de la co-pensée découle d'une loi fondamentale d'ingénierie: **la fiabilité se construit**, et la construire exige détection d'erreurs (vérification) et correction. L'IA générative inverse le paradigme informatique classique: là où le logiciel traditionnel offrait une exactitude garantie au prix d'une programmation rigide, les modèles de langage offrent une création quasi gratuite de textes plausibles au prix de la fiabilité. Toute production de l'IA est donc une **hypothèse à mettre à l'épreuve**, jamais une conclusion acquise. Accepter des affirmations non contrôlées accumule une **dette de vérification**, passif d'hypothèses implicites qui s'effondre dès que le travail affronte un examen critique ou le réel. Comme les modèles et les interfaces changent en quelques mois, former durablement à l'IA à l'école, à l'université et dans les organisations ne consiste pas à apprendre les habitudes passagères d'un modèle ou des recettes de prompts: tout repose sur la science de l'interaction humain-IA et sur la manière de structurer l'information pour que chaque affirmation demeure vérifiable.

### Trois régimes de vérification, et pourquoi la personne reste indispensable

La fiabilité d'un travail humain-IA est **systémique**: elle dépend de tout le dispositif autour du modèle. La vérification se partage entre trois régimes distincts:

1. **Vérification formelle et déterministe (garantie par la machine):** mathématiques, exécution de code, conformité à une grammaire, complétude d'intervalles, différences exactes et contrôle de capacités, où des algorithmes dédiés offrent des garanties strictes.
2. **Cadrage protocolaire et structurel:** façons de travailler explicites étape par étape, règles à portée définie, citations de sources et conditions d'abstention qui bornent la dérive sur plusieurs étapes sans prétendre à une preuve mathématique sur la langue naturelle.
3. **Vérification d'intention, d'expérience vécue et de réalité (exclusivement humaine):** voix personnelle, empathie vécue, intuition morale, accord avec l'intention réelle et mise à l'épreuve causale face à la réalité physique, sociale et institutionnelle. Parce qu'un modèle de langage apprend des régularités statistiques sur du texte sans expérience incarnée ni accès à l'esprit de la personne, seule une personne peut assurer cette vérification.

Être indispensable ne suffit toutefois pas à vérifier avec justesse (Bainbridge, 1983; Parasuraman et Manzey, 2010). Automatiser la production courante laisse à la personne la charge des exceptions subtiles pendant que la réallocation de l'attention induit *complaisance* et *biais d'automatisation*, jusque chez des spécialistes d'expérience: une prose fluide inspire une confiance indue (**le piège de l'apparence**), une réponse obtenue sans effort endort l'esprit critique (**le piège de la facilité**), et les promesses commerciales incitent à la déférence (**le piège des promesses**). La co-pensée humain-IA répond à ces vulnérabilités cognitives par une **friction épistémique structurée** et une méthode explicite.

## 2. Quatre socles scientifiques

La co-pensée humain-IA spécialise des lois universelles de la collaboration et de la cognition autour de quatre socles:

| Socle | Question directrice | Lois scientifiques sous-jacentes |
| --- | --- | --- |
| **1. Décider** | *Quand utiliser l'IA, et quand s'en abstenir?* | Ce qui relève de l'identité personnelle (voix, vision, valeurs), de l'expérience humaine incarnée (empathie, jugement moral), d'un objectif d'apprentissage ou d'un rapport risque/coût défavorable ne se délègue pas. |
| **2. Compenser** | *Comment pallier les limites structurelles de l'IA?* | Le guidage par prompt et les méthodes d'alignement (par exemple Constitutional AI, Bai et al., 2022) infléchissent des probabilités. La position de ce cadre est qu'ils ne garantissent pas le respect d'une règle à chaque tour, tandis que la surveillance humaine demeure exposée à la complaisance et au biais d'automatisation (Bainbridge, 1983; Parasuraman et Manzey, 2010). Un travail fiable conjugue donc **jugement critique humain structuré** et **outils déterministes dédiés**. |
| **3. Collaborer** | *Qu'est-ce qui rend fiable un raisonnement conjoint entre cognitions différentes?* | **Théorie de l'information** (Shannon, 1948: transmettre de façon fiable sur un canal bruité exige encodage et correction d'erreurs; par analogie, une intention jamais formulée ne peut pas atteindre l'autre partie); **Ancrage conversationnel** (Clark et Brennan, 1991: toute action conjointe exige de coordonner à la fois le *contenu* et le *processus* en entretenant activement un *terrain commun* entre partenaires asymétriques selon les contraintes du médium, ou *empathie collaborative*); **Cybernétique et variété requise** (Wiener, 1948; Ashby, 1956: un processus en boucle ouverte dérive sans rétroaction correctrice, et la variété du régulateur doit égaler celle des états et perturbations de la tâche); **Spécification des objectifs** (Locke et Latham, 1990: la qualité de l'exécution croît avec des objectifs et contraintes précis et se dégrade sous des consignes vagues). |
| **4. Progresser** | *Comment préserver l'apprentissage et l'intuition humaine?* | **Produire et apprendre sont deux processus distincts.** L'effort de génération active, de tâtonnement et de correction d'erreurs construit la maîtrise durable et le transfert (*difficultés désirables*, Bjork et Bjork, 2011), tandis qu'un déchargement cognitif mal calibré affaiblit la rétention interne, gonfle l'illusion de savoir sans outil et érode les compétences (Risko et Gilbert, 2016). La co-pensée distingue le *mode produire* du *mode apprendre* et dépasse le face-à-face isolé (*une personne, une IA*) vers une **co-pensée multi-entités** où l'IA peut orchestrer la collaboration entre personnes sans se substituer au jugement social, au service de la co-agentivité (OCDE, 2019). |

Sur l'ensemble de ces quatre socles, **trois rôles partagent la responsabilité**:
- **La personne ou l'équipe métier** applique les socles au quotidien: discerner quand s'abstenir, vérifier face au réel, structurer l'échange et préserver l'effort là où la maîtrise compte.
- **Le corps enseignant, la formation ou la conduite d'équipe** agit en **architecte des conditions d'apprentissage et de travail**: modéliser le doute méthodique et calibrer un étayage progressif (de la préparation conceptuelle sans IA vers des cadres d'interaction contraints, puis vers l'autonomie métacognitive) afin que l'IA soutienne l'investigation sans court-circuiter l'effort humain.
- **La conception d'outils** construit des systèmes qui **servent les quatre socles**: rendre visibles les frontières du modèle et des données, associer vérifications déterministes et points de décision humains naturels, et distinguer aide à la production et étayage d'apprentissage, sans viser un engagement sans friction.

## 3. Les 14 principes de la co-pensée humain-IA

Ces 14 principes opérationnels s'organisent en cinq catégories: porter sa responsabilité, connaître ses contraintes de fiabilité, savoir interagir, éviter les pièges courants et privilégier la méthode aux outils.

### I. Portez votre responsabilité

1. **Soyez vous-même là où c'est essentiel.** Les tâches qui font appel à votre identité personnelle unique (votre voix, votre style, votre vision ou vos valeurs: vision stratégique, philosophie pédagogique, approche thérapeutique, signature architecturale) doivent être pilotées par vous. *Question clé: cette tâche requiert-elle ce qui me rend unique?*
2. **Faites appel à votre humanité là où c'est essentiel.** Les tâches qui exigent une expérience humaine incarnée (empathie, compréhension vécue, intuition morale: médiation de conflit, accompagnement sensible, évaluation éthique) doivent être conduites par un être humain. *Question clé: cela peut-il se faire sans éprouver le monde dans un corps humain?*
3. **Utilisez l'IA avec efficacité.** Une fois la décision prise d'utiliser l'IA, structurez vos demandes, vérifiez les sorties et n'employez pas l'IA sur ce qu'elle ne sait pas faire de manière fiable, afin d'éviter itérations vaines et allers-retours flous. *Question clé: mon usage est-il ciblé et fécond, ou est-ce un gaspillage de temps et de ressources?*
4. **Vérifiez par rapport à la réalité.** Les modèles de langage simulent, prédisent et émettent des hypothèses sans boucle causale ancrée dans le monde physique, social ou institutionnel. Seule une personne peut réaliser les vérifications réelles qui transforment une prédiction plausible en fait établi.
5. **Évaluez les risques, les coûts et les alternatives.** L'IA générative n'est pas toujours le bon choix. Avant chaque usage, soupesez les **risques** (confidentialité, biais, propriété intellectuelle, authenticité, souveraineté des données, conformité réglementaire), les **coûts** (énergie, budget, temps de cadrage et de vérification, perte de qualité, dépendance cognitive) et les **alternatives** (algorithmes déterministes, outils spécialisés, listes de contrôle et procédures établies, ou expertise humaine seule; voir [Noyau et façonnage](noyau-et-faconnage.md) et [Confiance et données](confiance-et-donnees.md)). *Question clé: l'IA générative apporte-t-elle ici un bénéfice net, ou une autre approche convient-elle mieux?*

### II. Connaissez vos contraintes de fiabilité

6. **Mesurez la complexité inhérente à la tâche.** Les tâches qui exigent de parcourir plusieurs documents, de retenir des états intermédiaires ou de suivre des dépendances en plusieurs étapes ne peuvent pas être «devinées» en une seule passe. Avec ou sans IA, la complexité intrinsèque d'un problème réclame des étapes, une structure et une mémoire de travail proportionnées.
7. **Tournez-vous vers des algorithmes dédiés pour obtenir des garanties.** Par nature, les modèles de langage ne fournissent aucune garantie stricte. Pour la certitude, recourez à des vérificateurs déterministes, calculateurs, moteurs de recherche, compilateurs, tableaux de décision vérifiés (`Table:`) et outils typés (`Tool:`) ([Vue d'ensemble: Mécanisme, Harnais ou Instruction](vue-d-ensemble.md#mécanisme-harnais-ou-instruction)).

### III. Sachez comment interagir

8. **Traitez la communication humain-IA comme une compétence complexe à part entière.** Le «prompt parfait en un coup» est un mythe. Ce qui compte est une communication structurée et adaptative sur plusieurs étapes: calibrer la fréquence de contrôle au risque et développer un sixième sens pour les dissonances cognitives là où la complétion statistique diverge de la compréhension humaine.
9. **Fournissez la connaissance qui compte le plus.** Ne laissez pas l'IA remplir sa mémoire de travail par des heuristiques floues et des recherches superficielles. Structurez votre savoir au bon grain (exigences extraites, décisions consignées, règles concises, `#titres` adressables) pour garder la cohérence à plusieurs mois d'intervalle.
10. **Façonnez le fonctionnement de l'IA.** Ne subissez ni les personas ni les enchaînements par défaut. Spécifiez explicitement *quelles* étapes suivre, *quand* poser une question ou s'abstenir, et *quelles* sources ou *quels* outils mobiliser (`AGENTS.md`, `SKILL.md`, fiches de proposition et de décision; voir [Noyau et façonnage](noyau-et-faconnage.md)).

### IV. Évitez les pièges courants

11. **Ne tombez pas dans le piège de la facilité.** Interroger une IA est immédiat; obtenir un résultat fiable et défendable demande spécification préalable, friction épistémique productive et maîtrise du processus, à rebours du travail improvisé sans contrôle.
12. **Ne tombez pas dans le piège de l'apparence.** Les sorties d'un modèle sont polies et assurées par construction. L'aisance de surface ne prouve ni l'exactitude des faits, ni la fidélité d'une citation, ni la solidité du raisonnement.
13. **Ne tombez pas dans le piège des promesses.** Décodez les promesses commerciales à partir des premiers principes de la complétion probabiliste ([Limites](limites.md), [Registre de preuves](preuves.md)):
    - *«Notre modèle n'hallucine pas»*: l'hallucination est inhérente à la complétion probabiliste; la vérification reste toujours requise.
    - *«Notre modèle est entraîné sur vos données»*: un ajustement fin ou une recherche documentaire peut réduire certaines erreurs, jamais abolir l'hallucination.
    - *«Notre modèle est totalement sécurisé»*: l'injection indirecte d'instructions est inhérente au partage d'un même flux entre consignes et textes non fiables; une sécurité externe au modèle demeure toujours indispensable.

### V. La méthode avant les outils

14. **Ne laissez pas l'outil dicter le processus.** La plupart des produits d'IA ne sont pas conçus pour vous aider à respecter les principes 1 à 13 et privilégient l'engagement sans friction. Résistez activement aux habitudes imposées par l'interface: faites primer votre méthode, choisissez des outils qui la servent et concevez des outils qui placent la barre plus haut.

## 4. Comment BASE 2.0 réalise opérationnellement la co-pensée humain-IA

BASE 2.0 est né directement du principe 14: offrir aux personnes indépendantes, équipes pédagogiques, entreprises et institutions un socle ouvert en texte brut où **la méthode humaine gouverne les outils** ([Manifeste BASE](../../MANIFESTO.fr.md), [Fondements scientifiques](fondements.md)):

- **La méthode possédée en texte brut (principes 9, 10, 14):** vos parties (`AGENTS.md`), façons de travailler (`SKILL.md`), règles permanentes, tableaux vérifiés et relevés de décision vivent dans de simples fichiers Markdown UTF-8 versionnés dans Git, portables d'un assistant et d'un fournisseur à l'autre.
- **Des algorithmes dédiés hors du modèle et du harnais (principes 6, 7, 13):** dès qu'un assistant dispose d'un terminal ou d'une connexion MCP, `dist/base.mjs` calcule de manière déterministe la validité du dossier (`check`), la livraison exacte des règles sous budget (`at --pack`), les tableaux de décision sans trou ni chevauchement (`Table:`), les tâches touchées par une modification (`change`, `change --from`), les témoins cryptographiques d'aperçu et le blocage des effets externes non autorisés (`Effect:`).
- **Friction épistémique productive et maîtrise humaine (principes 1 à 5, 8, 11, 12):** les noyaux opérationnels et le guide de façonnage livré avec le programme (`base -C <guide> find <mots>`) maintiennent l'IA dans la boucle de la personne par un dialogue à une question utile à la fois, l'abstention explicite quand rien ne couvre la demande, des fiches locales de proposition et de décision pour les choix à options multiples, et dans BASE Studio un tiroir optionnel **Compagnon** (`contrib/studio-cothinker/`, *Co-thinker*) sans droit d'écriture, qui ne peut que lire et proposer des modifications à relire.

## 5. Références

- Ashby, W. R. (1956). *An Introduction to Cybernetics*. Chapman & Hall.
- Bai, Y., Kadavath, S., Kundu, S., et al. (2022). Constitutional AI: Harmlessness from AI feedback. *arXiv:2212.08073*.
- Bainbridge, L. (1983). Ironies of automation. *Automatica*, 19(6), 775-779.
- Bjork, E. L., & Bjork, R. A. (2011). Making things hard on yourself, but in a good way: Creating desirable difficulties to enhance learning. In M. A. Gernsbacher et al. (Eds.), *Psychology and the Real World* (pp. 56-64). Worth Publishers.
- Clark, H. H., & Brennan, S. E. (1991). Grounding in communication. In L. B. Resnick, J. M. Levine, & S. D. Teasley (Eds.), *Perspectives on Socially Shared Cognition* (pp. 127-149). American Psychological Association.
- Locke, E. A., & Latham, G. P. (1990). *A Theory of Goal Setting and Task Performance*. Prentice Hall.
- OCDE. (2019). *OECD Future of Education and Skills 2030: OECD Learning Compass 2030*. Éditions OCDE.
- Parasuraman, R., & Manzey, D. H. (2010). Complacency and bias in human use of automation: An attentional integration. *Human Factors*, 52(3), 381-410.
- Risko, E. F., & Gilbert, S. J. (2016). Cognitive offloading. *Trends in Cognitive Sciences*, 20(9), 676-688.
- Shannon, C. E. (1948). A mathematical theory of communication. *Bell System Technical Journal*, 27(3), 379-423; 27(4), 623-656.
- Wiener, N. (1948). *Cybernetics: Or Control and Communication in the Animal and the Machine*. MIT Press / John Wiley & Sons.

Suite: [Découverte en 10 minutes](decouverte.md) · [Vue d'ensemble et principes](vue-d-ensemble.md) · [Fondements scientifiques](fondements.md)
