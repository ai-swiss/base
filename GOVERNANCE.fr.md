# Gouvernance

[English](GOVERNANCE.md) · **Français**

Ce document décrit qui décide quoi dans BASE, comment les décisions se prennent et comment la responsabilité s'élargit. Il obéit à la règle d'honnêteté qui vaut pour le reste du projet: décrire ce qui est, sans l'embellir.

## État actuel, sans fard

BASE a été créé par **Charles-Édouard Bardyn** (directeur scientifique, vice-président et cofondateur d'[AI Swiss](https://a-i.swiss), association suisse indépendante à but non lucratif) et sa maintenance repose aujourd'hui sur une seule personne. Le «bus factor» (le nombre de personnes dont l'absence arrêterait le projet) est donc de 1: c'est le premier risque pesant sur la pérennité du projet, et ce document existe pour en organiser la réduction. Deux garanties protègent déjà la continuité:

- **Tout ce qui est normatif est texte et vérifié automatiquement.** Les spécifications (`specs/`), les suites de conformité et de vérification (`suite/`, `test/`) et la liste de contrôle de publication ([`RELEASING.md`](RELEASING.md)) rendent le projet reprenable par une personne compétente, sans aucune connaissance orale.
- **La licence est irrévocable.** Le code et les deux suites de la norme relèvent d'Apache-2.0, le texte de la norme et les contenus de CC BY 4.0 ([LICENSING.fr.md](LICENSING.fr.md)): nul ne peut refermer ce qui est publié, AI Swiss pas davantage, et toute personne reste libre de forker (créer sa propre copie indépendante du projet, sous un autre nom).

## L'intendance d'AI Swiss

AI Suisse (AI Swiss), association au sens des articles 60 et suivants du Code civil suisse, Neuchâtel, IDE CHE-338.248.751, assure l'intendance de BASE au titre de sa mission d'intérêt public en faveur de la littératie IA: elle publie BASE en vertu d'une licence écrite de son auteur, qui en garde le droit d'auteur ([LICENSING.fr.md](LICENSING.fr.md)), elle porte les noms «BASE», «BASE 2.0» et «BASE Studio» pour ce projet ([TRADEMARKS.fr.md](TRADEMARKS.fr.md)), elle est seule à éditer la norme, et elle maintient le projet neutre vis-à-vis des modèles et des fournisseurs. Aucun partenariat exclusif ne liera à une plateforme les personnes ou les organisations qui adoptent BASE. Voilà ce qu'une association sans but lucratif peut garantir, là où un acteur commercial ne le pourrait pas.

BASE ne désigne aucun successeur, et ce choix est délibéré. Si AI Swiss ne pouvait plus assurer cette intendance, elle s'engage à l'annoncer publiquement et sans délai. La continuité repose donc sur la réversibilité: licences ouvertes (Apache-2.0, CC BY 4.0), cœur sans dépendance, et des fichiers qui vous appartiennent. Adopter BASE n'enferme personne; quiconque, institution ou personne, peut reprendre le projet et le poursuivre.

## Rôles

| Rôle | Qui | Responsabilité |
| ---- | --- | -------------- |
| Maintenance | Charles-Édouard Bardyn | Revue et fusion des contributions, publication des versions, arbitrage final en cas de désaccord. |
| Suppléance | Stéphane Fallet | Publication d'un correctif quand la maintenance ne le peut pas. Aucun rôle d'arbitrage. |
| Intendance | AI Swiss | Édition de la norme et publication de ses éditions; garantie de cohérence de la spécification et de stabilité de la surface publique ([`specs/format.md`](specs/format.md), [`RELEASING.md`](RELEASING.md)); détention de la licence de l'auteur et des noms; hébergement institutionnel neutre et sans but lucratif. |
| Partenaire | [Innovaud](https://innovaud.ch) | Amorçage des cas d'usage PME; pas de rôle décisionnel sur le code ou la spécification. |
| Contribution | Vous | Tickets (issues), corrections, traductions, exemples, retours d'expérience. |

## Comment les décisions se prennent

1. **Les petites décisions** (correction, clarification, exemple) se règlent dans la pull request, sous la revue de la maintenance.
2. **Les décisions de surface publique** (format, commandes CLI, outils MCP, schémas, contrats des modules) passent par la spécification: une modification de `specs/format.md` ou `specs/program.md` dans la même contribution, et une ligne dans le `CHANGELOG`. Ce qui ne figure pas dans les specs ne constitue pas un engagement.
3. **Les orientations** (ce que le projet refuse de devenir) sont encadrées par le [Manifeste](MANIFESTO.fr.md) et la section «Ce que le projet évite délibérément» de [Contribuer](CONTRIBUTING.fr.md). Les remettre en cause demande une discussion publique avant toute modification.

En cas de désaccord persistant, la maintenance tranche et en consigne la raison. Le désaccord demeure légitime, et le fork reste un droit.

## Le standard et son édition

Le format nomme qui édite le standard ([`specs/format.md`](specs/format.md), section 3.10): la personne ou l'instance qui tranche, par écrit dans le fil d'un ticket, quand un vecteur et le texte divergent, et dont les lecteurs écrivent la sortie attendue de chaque vecteur. **AI Swiss est seule à éditer la norme nommée «BASE 2.0».** Aujourd'hui, la maintenance fait ce travail pour AI Swiss.

Trois conséquences en découlent. Par elles, AI Swiss garde à la norme son unité alors que ses fichiers restent ouverts.

- **Seule AI Swiss publie une édition.** Une édition de BASE 2.0 est l'ensemble des fichiers qu'AI Swiss a publiés sous ce nom, à une étiquette du dépôt `ai-swiss/base`: le texte de `specs/` et les deux suites, dont le `MANIFEST` de chaque suite donne les condensats. Les licences permettent à chacun de copier, de traduire et d'adapter ces fichiers ([LICENSING.fr.md](LICENSING.fr.md)). Un texte modifié ou une suite modifiée n'est pas une édition de BASE et prend un autre nom ([TRADEMARKS.fr.md](TRADEMARKS.fr.md)).
- **La conformité se déclare contre une édition publiée.** Un programme peut être dit conforme à BASE 2.0 seulement s'il passe les suites publiées pour l'édition qu'il nomme, dans les termes de la page [Conformité](docs/fr/conformite.md#qui-peut-se-dire-conforme). AI Swiss ne certifie aucun programme. Un seul programme passe les suites aujourd'hui, le programme de référence que publie AI Swiss; aucun programme écrit de façon indépendante ne les a passées en entier, et la page de conformité le dit.
- **Le texte est écrit par qui édite la norme.** Pour proposer un changement du format, ouvrez un ticket (issue) dans le suivi du projet, qui nomme la clause et donne un petit dossier montrant le cas; un défaut de vecteur se signale de la même façon. Un changement du format vient dans une nouvelle édition du standard: le texte de `specs/format.md`, un vecteur pour le point, et une ligne dans la table des changements de l'édition et dans le `CHANGELOG`. Jusque-là, les vecteurs de l'édition en cours tiennent. Quand une phrase ou un vecteur est repris d'une contribution, les conditions de [CONTRIBUTING.fr.md](CONTRIBUTING.fr.md#les-conditions-dune-contribution) s'y appliquent.

## Licences et brevets

- **Qui décide.** Un changement de la licence d'un fichier est décidé par le comité d'AI Swiss, sur proposition de la maintenance, et s'écrit dans `REUSE.toml`, dans [LICENSING.fr.md](LICENSING.fr.md) et dans le `CHANGELOG`. Il vaut pour ce qui est publié après lui. Ce qui a été publié avant reste sous la licence de sa publication.
- **Ce que l'association peut changer.** L'auteur de BASE l'a concédé par écrit à l'association: elle peut le publier sous les licences de ce projet, et sous les versions ultérieures de ces licences qu'elle choisit pour ses propres éditions. Pour toute autre licence, elle s'adresse à l'auteur. Pour ce qu'une autre personne a apporté, elle dispose des licences que cette personne a données ([CONTRIBUTING.fr.md](CONTRIBUTING.fr.md#les-conditions-dune-contribution)) et lui demande toute autre licence.
- **Brevets.** Ni l'auteur ni AI Swiss n'ont déposé de demande de brevet sur BASE, et aucune promesse de brevet n'a été faite pour le texte de la norme, qui ne s'accompagne d'aucune licence de brevet ([LICENSING.fr.md](LICENSING.fr.md#brevets)). Le programme et les deux suites portent la clause de brevet de la licence Apache 2.0.

## Rejoindre la maintenance

Le projet cherche activement à élargir sa maintenance. Le chemin est progressif et fondé sur une confiance démontrée:

1. plusieurs contributions de qualité déjà fusionnées (du code avec ses tests, ou de la documentation tenue à la même exigence);
2. des revues utiles portées sur les contributions des autres;
3. une proposition de la maintenance, puis des droits de revue et de fusion sur un périmètre donné (MCP, Studio, docs, traductions);
4. à terme, le partage des droits de publication.

Aucune étape n'a de durée fixe. Le critère est simple: la personne protège-t-elle les invariants du projet (honnêteté documentaire, zéro dépendance du cœur, sobriété) sans qu'on ait à le lui rappeler?

## Vers une gouvernance partagée

BASE est aujourd'hui maintenu par une seule personne, sous l'intendance d'AI Swiss; cette concentration est assumée et clairement nommée. Le projet est pensé pour s'ouvrir, et sa vocation est concrète: servir de socle commun aux ateliers et aux formations d'AI Swiss, dont celles menées en partenariat avec Innovaud. Une communauté en ligne accompagnera cette diffusion, pour poser des questions et partager des retours d'expérience (une plateforme est envisagée avec Innovaud).

À mesure que d'autres personnes s'engageront durablement à contribuer et à co-maintenir, la décision se partagera et l'amendement de la spécification passera par une discussion publique. On ne bâtit pas de structure avant que des personnes soient là pour la porter. Les licences ouvertes et la spécification garantissent la réversibilité et le droit au fork, même si le maintien vivant du projet dépend des personnes qui y contribuent.

## Publication et sécurité

- Une version se publie en suivant [`RELEASING.md`](RELEASING.md), de bout en bout, depuis un état propre. Sans exception. Aucune cadence fixe: une version paraît lorsqu'un ensemble de changements stables et vérifiés le justifie, jamais selon un calendrier.
- Les vulnérabilités se signalent en privé via [SECURITY.fr.md](SECURITY.fr.md). Les correctifs de sécurité priment sur tout le reste.

## Évolution de ce document

Ce document changera uniquement lorsque la réalité changera. L'arrivée d'une personne de plus à la maintenance, un changement d'intendance, de l'édition de la norme ou d'une licence, ou une modification du processus de décision passe par une pull request visible, accompagnée d'une ligne de `CHANGELOG`.

---

BASE est un cadre porté par [AI Swiss](https://a-i.swiss). Cas d'usage en partenariat avec [Innovaud](https://innovaud.ch).
