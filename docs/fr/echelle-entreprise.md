---
track: governance
audience: "direction, architectes d'entreprise, CTO, RSSI, responsables d'équipe"
role: rationale
next: "docs/fr/equipe.md, docs/fr/confiance-et-donnees.md, docs/fr/positionnement.md"
---
# Passer à l'échelle: d'un premier dossier à l'architecture IA d'une organisation

*English version: [docs/scaling.md](../scaling.md)*

Une organisation peut-elle partir d'un simple dossier issu d'un entretien d'une heure avec une équipe, puis s'appuyer sur BASE 2.0 pour structurer ses usages de l'IA à l'échelle de l'entreprise?

**Oui, pour le noyau actif de l'organisation: ses procédures, ses règles permanentes et ses tables de décision.** Le premier dossier reste la base de ce noyau, et le déploiement, les archives, les identités et la gouvernance humaine restent hors de BASE. Les sept sections qui suivent répondent aux questions que posent en chemin la direction technique, la sécurité et l'architecture d'entreprise.

Les mots qu'affiche le programme pour un appel refusé ou une erreur dans le dossier sont expliqués dans le [Glossaire](glossaire.md); la Porte A désigne les fichiers lus tels quels par un assistant, la Porte B le programme `base`. Les chiffres de cette page sont des ordres de grandeur pour illustrer, sans valeur de mesure.

## 1. Pourquoi les pilotes bloquent, et ce qui doit réellement entrer dans BASE (le noyau actif, sans les archives)

En passant du pilote à l'échelle, les programmes IA d'entreprise tombent généralement dans l'un de ces deux pièges:

- **Piège A (Bots dispersés puis réécriture rigide):** Les métiers créent des dizaines d'assistants isolés dont les consignes divergent, puis l'informatique doit tout réécrire dans des graphes multi-agents lourds en code que les spécialistes métier ne peuvent plus ni relire ni auditer.
- **Piège B (Vouloir convertir tout SharePoint en Markdown):** Inversement, vouloir déverser tout un SharePoint de fichiers Word, des PDF historiques et des pages Confluence dans un dossier BASE soumis à vérification stricte conduit droit à l'impasse. Un seul lien cassé ou en-tête mal formé dans une racine BASE met de côté le texte qu'il abîme: chaque tâche qui dépend de ce texte répond incomplète jusqu'à la réparation, et toute requête sur une adresse qu'il contient est refusée comme mise de côté.

**Le remplacement progressif réaliste:**

1. **Laisser la masse des archives non structurées dans la recherche d'entreprise / RAG:** Notes historiques, manuels fournisseurs, contrats scannés et archives projets restent dans votre GED ou moteur de recherche, interrogés via un outil de recherche en lecture seule dont les extraits sont traités comme de simples citations passives non fiables.
2. **Ne structurer dans BASE que le petit noyau opérationnel actif:** Extrayez progressivement, au fil des besoins réels et des incidents terrain (le tri *Oui / Plus tard / Non* de `START-HERE.fr.md`), uniquement les procédures récurrentes (`SKILL.md`), les règles transversales opposables (`AGENTS.md`) et les barèmes chiffrés ou calendaires (`Table:`). Ces briques (parties, façons de travailler, règles, informations avec leurs tableaux, outils typés) restent les mêmes d'un pilote de trois fichiers à une organisation de cinquante départements.

## 2. Comment 2 000 personnes sans profil technique l'utilisent sans connaître Git

Le personnel soignant, les gestionnaires RH, les équipes sinistres et le conseil à la clientèle ne clonent pas de dépôts Git, n'installent pas Node.js, ne résolvent pas de conflits de fusion et ne déboguent pas une syntaxe Markdown stricte (où l'oubli d'une ligne vide sous un titre est une erreur, avec un message système en anglais). `base serve --http` est **un atelier local pour une seule personne, lié à `127.0.0.1`**, et non un serveur web partagé ([Limites](limites.md)).

En production, une organisation distingue **trois rôles humains** et **trois topologies de déploiement**:

### Trois rôles (seules les personnes gardiennes du dossier touchent à Git)
1. **Personnes du métier (la plupart des équipes):** consultent le référentiel en lecture seule depuis le chat IA interne de l'entreprise ou un client de bureau géré par l'informatique. Elles ne voient jamais ni Git, ni ligne de commande, ni syntaxe interne.
2. **Spécialistes métier (responsables Juridique, RH, Clinique, Finance):** façonnent et valident les règles en langage courant par la conversation (`START-HERE.fr.md`), en répondant dans leur navigateur à des fiches HTML hors ligne de proposition ou de décision, ou en signalant un cas terrain dans Jira, Linear ou GitHub Issues synchronisé via `contrib/sync-feedback.mjs`.
3. **Personnes gardiennes du dossier («Folder Ops», une ou deux par entité):** tiennent la branche Git, appliquent les changements via `base change` et `base keep <témoin>` ou BASE Studio (qui bloque toute écriture cassant la grammaire avant qu'elle n'atteigne le disque), relisent les rapports d'impact des demandes de fusion et fusionnent sur `main`.

### Trois topologies de déploiement
1. **Côté serveur derrière le portail / passerelle IA interne sous SSO (modèle principal à grande échelle):** Le serveur du chat interne de l'entreprise monte en lecture seule une copie extraite de `main` validée par la CI et appelle à chaque tour `base find --json` puis `base at <façon> --pack <budget> --json` (Porte B).
2. **Postes clients MCP gérés pour les profils avancés:** Le service informatique déploie un dossier synchronisé en lecture seule et une configuration MCP générée par `base connect` (pour les clients MCP parlant une révision listée dans `data/protocols.tsv`).
3. **Instantanés HTML statiques sur l'intranet pour la revue et l'audit:** La CI publie des exports HTML autonomes en lecture seule (`base serve --export`, après vérification de l'absence de données personnelles selon [Confiance et données](confiance-et-donnees.md)) ainsi que les cartes `INDEX.md` (`Views: pages-3.`), consultables dans n'importe quel navigateur sans installation.

La Porte A seule ne tient pas à l'échelle d'une entreprise. Plusieurs outils d'assistance font primer le `AGENTS.md` le plus proche du fichier sur ceux du dessus: une règle de la racine peut alors perdre ou ne pas être chargée ([Limites, section 13](limites.md#13-chaque-outil-lit-ces-fichiers-à-sa-façon)). Codex cesse en outre d'ajouter des fichiers quand ils atteignent `project_doc_max_bytes`, si bien que les règles des parties supérieures peuvent manquer ([Travailler en équipe, section 1](equipe.md#1-brancher-votre-outil-ia-du-plus-simple-au-plus-complet)). Une passerelle qui appelle le programme (Porte B) ne dépend d'aucun de ces deux comportements.

## 3. Passage à l'échelle du contexte et multilinguisme

Quand une organisation dépasse plusieurs centaines de procédures actives, un prompt global noie l'attention du modèle tandis qu'un RAG vectoriel pur oublie silencieusement les règles obligatoires formulées autrement que la question.

- **Un contexte qui suit la tâche et ignore la taille de l'entreprise:** L'appel `base at finance/facturation/emettre-facture` charge **uniquement** cette procédure, les façons de travailler qu'elle suit (`Follows:`) et les tables/passages qu'elle cite, les règles permanentes sur son chemin (`.` -> `finance` -> `finance/facturation`) ou adoptées via `Adopts:`, et les tables/passages que ces règles citent à un saut. Quarante autres départements ailleurs ajoutent **zéro token**. Sous `--pack <budget>`, BASE réduit d'abord les passages passifs et refuse l'appel quand une règle livrée ne tient pas dans le budget: aucune règle n'est omise en silence.
- **Réalité multilingue (FR / DE / IT / EN):** Le moteur intégré `base find` est purement lexical (`find TVA` ne trouve ni `MWST` ni `VAT`, et les termes anglais du noyau racine peuvent répondre à des requêtes anglaises larges; [Limites](limites.md)). Une organisation multilingue renseigne les synonymes métiers dans `Names:` (`Names: TVA, MWST, IVA, VAT`) et/ou connecte `contrib/find-llm.mjs` à un modèle interne ou souverain (`BASE_LLM_BASE_URL`) tout en validant chaque adresse retournée contre les faits vérifiés du dossier.
- **Des vérifications locales en code qui réservent le modèle au vrai travail:** `base check`, `base why`, `base at` (lecture d'un tableau comprise), `base change` et `base find` avec le moteur livré sont exécutés directement sur votre machine, et un seul appel `base at <façon> <autre-façon>` réunit toutes les règles applicables à plusieurs tâches. Le modèle consacre ainsi ses appels à comprendre la demande et rédiger la réponse, sans dépenser de budget d'API à fouiller le dépôt ou faire tourner des boucles de routage entre agents. Les mesures qui fondent l'assemblage sans perte de règle et les pages `INDEX.md` générées ont été faites sur des dossiers synthétiques et figurent dans le [Registre de preuves](preuves.md); elles ne mesurent la consommation de tokens d'aucune équipe.
- **Appels à Git et temps de lecture:** Sous la liaison Git, une opération fait autant d'appels à Git sur un grand dossier que sur un petit, et sur un long historique que sur un court, y compris un `keep` qui écrit chaque note; sur ces appels, le programme désactive chaque hook et chaque filtre qu'il connaît. Chaque appel en ligne de commande relit le dossier entier, et son temps croît donc avec le dossier: [Limites](limites.md) dit quand découper un dossier en racines servies ensemble par `base serve --folders <nom=chemin>`.

## 4. Confidentialité et travail transversal: le modèle à deux niveaux de dépôts

Les demandes réelles traversent souvent plusieurs métiers (*«Prépare cette offre entreprise et vérifie si le plafond de responsabilité exige l'accord juridique»*). Dans un dépôt partagé, `base at vente/offre-entreprise juridique/plafond-responsabilite` calcule l'union exacte des deux procédures, de leurs règles et de leurs tables sans transfert fragile entre «bots».

Dans une organisation, **le Juridique, les RH, la Direction ou la Clinique détiennent des dossiers confidentiels** que la Vente ne doit pas pouvoir lire, et BASE n'a volontairement **aucune ACL de lecture par fichier** dans un dossier (`Mounts:` copie toujours un paquet entier). `--folders <nom=chemin>` dans `base serve` permet seulement à une personne chargée d'audit, qui a déjà les droits système sur chaque dossier, de passer d'une racine à l'autre en local; il ne fusionne pas deux dépôts, et toute personne qui détient le jeton du serveur atteint chaque racine.

**L'architecture fédérée réaliste sépare donc dépôts internes privés et paquets d'interface publiés:**

1. **Dépôt privé du département (`juridique-interne`, `rh-confidentiel`):** Protégé par l'IAM et les droits Git; contient les dossiers de fusions-acquisitions, la stratégie contentieuse et les grilles de rémunération. Il n'est jamais monté ailleurs.
2. **Paquet de règles transversales publié (`juridique-politique-commerciale`, `regles-groupe`):** Maintenu par le Juridique ou les Risques dans un dépôt dédié ne contenant *que* les règles inter-équipes communicables (rédigées sans `Applies to:` afin qu'`Adopts:` les livre, avec `May be replaced.` lorsqu'une adaptation locale est permise) et les tables de paliers partageables (`plafond-responsabilite`).
3. **Montage côté `vente` (`Mounts:` + `Adopts:`):** Le dépôt `vente` récupère un tag publié (`["fetch", ...]`, tracé dans `packages.md`), l'épingle via `Mounts: shared/juridique-politique-commerciale sha256:<empreinte>` et adopte ses règles via `Adopts: shared/juridique-politique-commerciale`. La Vente exécute alors `base -C vente at offre-entreprise shared/juridique-politique-commerciale/plafond-responsabilite` à l'intérieur de son propre périmètre de droits.
4. **Empêcher le retard de conformité entre dépôts autonomes:** Si l'épinglage `Mounts:` évite les régressions surprises en pleine journée, une entreprise régulée impose une **barrière de fraîcheur en CI/CD**: si `base check --behind` signale qu'un département retarde sur un tag réglementaire obligatoire au-delà du délai autorisé, le déploiement en production est bloqué jusqu'à prévisualisation (`contrib/ci-impact.mjs`) et mise à jour de l'épingle.

Les façons de travailler d'un paquet monté restent scellées vis-à-vis des règles locales du dossier hôte. Quand un contrôle porte sur une donnée secrète que la Vente ne doit pas lire du tout, comme une liste de sanctions, le Juridique expose une API serveur étroite par un outil `Connector:` qui ne renvoie que `approuvé` ou `escalader`.

## 5. Formalisation progressive et frontière exacte d'exécution (`Script:` face à `Connector:`)

Les équipes formalisent leurs processus en trois couches sans jeter le travail du premier jour. Cette page nomme les couches par ce qu'elles portent: la prose, les tableaux vérifiés, le code et les connecteurs.

| Maturité | Pratique de l'équipe | Garantie mécanique |
| --- | --- | --- |
| **Jour 1: Expertise orale** | Entretien d'une heure avec les spécialistes métier ([Partir de ce que vous avez](../../START-HERE.fr.md)). | **Prose:** règles `AGENTS.md` et étapes `SKILL.md` en langage courant. BASE garantit la *livraison* des règles au contexte, jamais l'*obéissance* du modèle. |
| **Mois 2: Seuils chiffrés exacts** | Paliers tarifaires, matrices de pouvoirs, SLA et critères d'éligibilité. | **Tableaux vérifiés:** `Table:`, `Ranges:` et `Decides:` sur valeurs discrètes, entiers, décimaux exacts en base 10, unités homogènes (`CHF`, `%`, `kg`) et dates ISO. BASE prouve l'absence de trou et de chevauchement, et répond sans modèle. |
| **Mois 6+: Connexion SI & ERP** | Calculs métiers, requêtes CRM/ERP, actions dans l'outil de tickets ou vérificateurs formels. | **Code et connecteurs:** programmes `Script:` que `base test` exécute sur leurs lignes d'exemple, et descripteurs typés `Connector:`. Ce que BASE bloque pour chaque sorte d'outil est détaillé sous ce tableau. |

BASE ne bloque pas la même chose pour les deux sortes d'outils, et la passerelle d'entreprise porte le reste.

- **Un outil `Script:`** est un fichier que le programme lance. `base run`, et `run` sur `base serve --run`, refuse avant le lancement un script qu'aucune ligne d'autorisation ne couvre, avec l'outil et l'autorisation manquante: une autorisation par capacité couvre la capacité et le niveau que déclare sa ligne `Effect:`. Un script sans ligne `Effect:` a le niveau `unknown` et ne tourne que par une autorisation qui nomme son adresse, d'où la relecture de cette ligne dans la demande de fusion.
- **Une fois lancé, un script tourne sans bac à sable du système.** Il a les droits de la personne qui l'a lancé et atteint tout ce que la machine atteint ([Limites, section 3](limites.md#3-la-souveraineté-des-données-dépend-de-votre-fournisseur-de-modèle-et-de-vos-outils)). Confinez-le par un conteneur ou par le système là où cela compte.
- **Un outil `Connector:`** n'est jamais appelé par le programme, et `base run` ne le refuse jamais avant le lancement pour une autorisation manquante. Le programme vérifie le type de ses lignes `Input:`, refuse un appel dont la forme ou les types d'entrée sont faux, et renvoie le connecteur nommé avec les valeurs reçues (`executed: no`).
- **La passerelle fait l'appel du connecteur.** Elle l'exécute sous l'identité de la personne qui a demandé, et décide de ce que cette personne peut faire.

## 6. Maîtrise de l'entropie, contradictions en prose et conformité RGPD / LPD des traces

- **Cohérence formelle face aux contradictions en prose:** `base check` prouve l'hygiène structurelle (avec des remarques classées de simplification), la complétude/disjonction des tables et la validité explicite des remplacements `Replaces:`. Il **ne détecte pas** si une phrase de la Finance contredit en prose une phrase de la Vente sans `Replaces:`, et `Meta: status: deprecated` ne retire aucune procédure (`drop` + nettoyage des liens le fait). La cohérence sémantique inter-équipes repose sur la revue `CODEOWNERS` éclairée par `contrib/ci-impact.mjs` et `contrib/counterfactual-diff.mjs`.
- **Échéances `Due:` via tâche CI planifiée:** Comme `base check` est une fonction pure qui ne lit pas l'horloge système, planifiez une tâche CI quotidienne lançant `base check --on "$(date +%F)"` pour faire remonter automatiquement les revues réglementaires ou tarifaires échues.
- **Aucune donnée client dans des fichiers `Record:` sous Git:** Réservez `Record: <façon> sha256:<empreinte-need>` dans Git (qui lève un avis de péremption de `base check` quand une règle sous-jacente change) **aux seuls visas institutionnels non personnels** (validation d'AIPD, homologation d'un protocole). N'enregistrez jamais de devis nominatifs ou dossiers clients dans Git (incompatible avec le droit à l'effacement LPD/RGPD et source d'avis de péremption historiques en masse): stockez l'empreinte SHA-256 `need` et le `digest` du dossier renvoyés par `base at --json` **dans une colonne d'audit immuable de votre CRM, ERP ou dossier patient**.

## 7. Pile de production complète: ce qui vit dans BASE et ce que porte votre infrastructure

`dist/base.mjs` ne connaît aucune personne, n'écrit aucun journal et n'envoie aucune télémétrie. Il n'ouvre de connexion réseau que par les deux commandes Git (`check --behind`, une édition `fetch`) ou par un module que vous configurez, et `serve --http` n'écoute que sur 127.0.0.1 ([Confiance et données](confiance-et-donnees.md)). En production, il s'insère dans l'enveloppe standard de sécurité et d'observabilité de l'entreprise:

| Enjeu de production | Vit dans BASE 2.0? | Architecture cible en entreprise |
| --- | --- | --- |
| **Procédures actives, règles permanentes, tables vérifiées et schémas d'outils** | **Oui (Cœur de BASE)** | Dépôts Markdown UTF-8 + Git découpés par périmètre de confidentialité, vérifiés en CI par `dist/base.mjs` et portables entre modèles et harnais. |
| **Identité SSO, droits RBAC vers l'ERP/dossier patient et imputabilité** | **Non (Passerelle IA d'entreprise)** | Authentifiez chaque personne via OIDC/SAML dans la passerelle; ne placez jamais de compte d'administration partagé dans l'environnement de `base serve`. Exécutez les appels `Connector:` avec un jeton OAuth2 *On-Behalf-Of* (`OBO`) propre à la personne connectée. |
| **Journaux d'audit SIEM, quotas FinOps et limitation de débit** | **Non (Enveloppe / Relais)** | Captez les enveloppes `base --json` ou celles d'un relais (`operation`, `arguments`, `digest` du dossier, `script_digest`, `grant`, `refusal`), joignez-y l'identifiant SSO et le coût en tokens, et versez-les au SIEM selon la durée de rétention de votre AIPD ([Confiance et données](confiance-et-donnees.md)). |
| **Défense contre l'injection d'instructions par données externes** | **Non (Passerelle + tableaux vérifiés et code)** | Courriels entrants, tickets et pièces jointes contiennent du texte non fiable pouvant détourner le modèle ([Limites](limites.md#11-ce-qui-na-pas-été-mesuré-avec-des-modèles-et-des-personnes)). Calculez l'éligibilité par table `Table:` sans modèle et validez toute action externe hors du contexte du LLM. |
| **Inférence des modèles (cloud, souverains ou sur site)** | **Non (Calcul interchangeable)** | Acheminez les requêtes vers des API cloud ou des modèles ouverts souverains/locaux (tels qu'Apertus via `BASE_LLM_BASE_URL`), en rejouant le banc d'évaluation (`scripts/bench`) pour qualifier un nouveau modèle avant bascule. |

Pour des changements locaux sensibles, `contrib/attest-relay.mjs` est un relais de référence sur `127.0.0.1` qui vérifie une clé d'accès WebAuthn ou une signature SSH devant `base serve --http`. Une passerelle d'entreprise peut appliquer le même schéma en amont.

Un ordre glissé dans un texte entrant est un risque mesuré. Dans une évaluation non publiée, un modèle plus petit a suivi, dans la plupart des conversations, un ordre glissé dans une liste de prix ([Registre de preuves](preuves.md)). Les bancs d'échelle de ce registre ont tourné sur des dossiers synthétiques.
