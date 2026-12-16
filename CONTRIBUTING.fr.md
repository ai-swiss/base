# Contribuer, adapter, réutiliser

*English version: [CONTRIBUTING.md](CONTRIBUTING.md)*

BASE est conçu comme un point de départ ouvert et sobre que vous pouvez utiliser tel quel, adapter en interne ou en faire librement une copie indépendante (fork) sous licences [Apache-2.0](LICENSE) (code et les deux suites) et CC BY 4.0 (texte de la norme, documentation et exemples). [LICENSING.fr.md](LICENSING.fr.md) donne la licence de chaque partie, et [TRADEMARKS.fr.md](TRADEMARKS.fr.md) dit quel nom prend une copie indépendante.

## Comment contribuer

1. **Lisez d'abord les spécifications normatives.** Les règles du format sont dans [specs/format.md](specs/format.md); celles de la CLI, du serveur MCP et du Studio sont dans [specs/program.md](specs/program.md).
2. **Gardez des changements sobres et vérifiés.** Chaque comportement ajouté ou corrigé doit être couvert par un vecteur de conformité, un test unitaire, une sonde adversariale (`test/probes.mjs`) ou une simulation (`test/simulations.mjs`).
3. **Exécutez la vérification complète localement:** validez votre commit, puis lancez `npm run check:all` sur l'arbre propre, une fois les [prérequis](DEVELOPING.fr.md#prérequis) de `DEVELOPING.fr.md` en place (Python 3, `npm ci`, `npx playwright-core install chromium-headless-shell`, les outils des règles). La vérification joue les étapes de la CI et s'arrête à la première étape à laquelle l'un d'eux manque; `node scripts/gate.mjs --fast` joue les étapes courtes sur un arbre pas encore validé.
4. **Signez vos commits (DCO):** `git commit -s` ajoute la ligne `Signed-off-by: Votre Nom <votre adresse>`, par laquelle vous attestez, selon le [Developer Certificate of Origin 1.1](https://developercertificate.org), que vous avez le droit d'apporter ce travail aux [conditions ci-dessous](#les-conditions-dune-contribution). La CI refuse un commit sans cette ligne.

## Les conditions d'une contribution

BASE reçoit les contributions sous le Developer Certificate of Origin et ne demande ni accord de contribution ni cession de droit d'auteur. Vous gardez le droit d'auteur sur ce que vous écrivez. En envoyant une contribution avec une ligne `Signed-off-by`, vous acceptez ce qui suit.

1. **Vous concédez votre contribution sous la licence du fichier qu'elle modifie**, celle que [`REUSE.toml`](REUSE.toml) donne à ce fichier ([LICENSING.fr.md](LICENSING.fr.md)): Apache-2.0 pour le code et pour les deux suites, CC BY 4.0 pour le texte de la norme et pour la documentation. Un nouveau fichier prend la licence du dossier où il va.
2. **Une contribution à la norme est concédée à la fois sous Apache-2.0 et sous CC BY 4.0**, quel que soit le fichier modifié. La norme comprend `specs/`, `suite/`, `suite-interface/` et les tables que ces dossiers partagent avec `data/`. Une même phrase, une même règle de grammaire ou une même table figure souvent dans le texte et dans une suite, qui portent des licences différentes: les deux licences permettent à AI Swiss, qui édite la norme, de placer votre contribution dans l'un ou dans l'autre. Par la section 3 d'Apache-2.0, elles portent aussi votre licence de brevet pour ce que vous avez apporté.
3. **Vous attestez le Developer Certificate of Origin 1.1** pour chaque commit: le travail est le vôtre, ou vous avez le droit de le soumettre à ces conditions, y compris quand un employeur ou un mandant détient des droits sur ce que vous écrivez. Cela vaut aussi pour ce qu'un outil a écrit pour vous: vous en répondez comme de votre propre texte.
4. **Votre signature est publique et le reste.** Le nom et l'adresse de la ligne `Signed-off-by` sont conservés dans l'historique du dépôt, que chacun peut lire et copier. Employez le nom et l'adresse que vous acceptez de voir publiés.

AI Swiss publie les contributions sous les licences auxquelles elle les reçoit. Une licence que ces conditions ne donnent pas, AI Swiss vous la demande.

## Où placer vos modifications

- **Lecteur du format ou opérations**: `src/core/`, `src/ops/`, et `specs/format.md` ou `specs/program.md` (reconstruisez `dist/base.mjs` avec `npm run build`; [DEVELOPING.fr.md](DEVELOPING.fr.md) donne chaque fichier généré et sa source).
- **BASE Studio**: `ui/studio/` (reconstruisez avec `npm run build`, puis lancez `npm run test:studio` pour les tests unitaires et `npm run test:e2e` pour la page dans un navigateur).
- **Intégrations optionnelles (modèles, passerelles)**: `contrib/` (n'ajoutez jamais de SDK modèle ni de clé API dans `src/`).
- **Documentation et exemples**: `docs/` (parité français/anglais) et `examples/` (doivent passer `base check` et `base test`).
- **Traductions** des pages, des messages et du Studio: [TRANSLATING.fr.md](TRANSLATING.fr.md).

## Ce que le projet évite délibérément

- Toute dépendance runtime externe dans `dist/base.mjs`.
- Les démons cachés en arrière-plan, la télémétrie ou le verrouillage fournisseur.
- Les heuristiques non documentées ou les replis silencieux qui affaiblissent le déterminisme.
- Les affirmations sans limite explicite ou les promesses de gains non mesurés.

## Maintenance du protocole MCP

Les révisions prises en charge du protocole MCP sont négociées explicitement dans `src/server/core.mjs` et couvertes par `test/probes.mjs` et `test/simulations.mjs`. Lors de l'ajout d'une nouvelle révision MCP, mettez à jour ensemble `specs/program.md`, `src/server/core.mjs` et les sondes de négociation.

Voir [GOVERNANCE.fr.md](GOVERNANCE.fr.md) et [CODE_OF_CONDUCT.fr.md](CODE_OF_CONDUCT.fr.md) pour la gouvernance et les règles de conduite, et [TRADEMARKS.fr.md](TRADEMARKS.fr.md) pour les noms.
