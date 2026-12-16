# Politique de sécurité

*English version: [SECURITY.md](SECURITY.md)*

## Signaler une vulnérabilité

Signalez toute vulnérabilité de sécurité en privé via les GitHub Security Advisories de ce dépôt ou par courriel à l'Association AI Swiss (`security@a-i.swiss`). N'ouvrez pas d'issue publique pour une faille non divulguée.

### Engagements de réponse

- **Accusé de réception**: sous 3 jours ouvrés.
- **Triage initial et évaluation de sévérité**: sous 10 jours ouvrés.
- **Fenêtre de divulgation coordonnée**: jusqu'à 90 jours entre le signalement et l'avis public, ou plus tôt dès qu'un correctif est publié.

## Périmètre de l'implémentation de référence (`dist/base.mjs`)

Les contrôles mécaniques suivants entrent dans le périmètre et sont couverts par `test/probes.mjs`:

1. **Confinement des chemins et liens symboliques.** Chaque chemin de lecture, d'écriture ou de script est canonisé et confiné à l'intérieur de la racine BASE déclarée. Les évasions par lien symbolique ou traversée (`..`) sont refusées par le lecteur du format (`E101`, `E300`), par `change` et `keep` (`R04`, `R05`), dans la configuration (`R07`) et par le confinement de `state`/`from` sur le serveur (`R01`).
2. **Hygiène d'entrée contre l'injection cachée.** Le lecteur du format refuse l'UTF-8 invalide (`E107`), les noms de fichiers hors de la forme C d'Unicode (`E102`), les caractères de contrôle invisibles, bidirectionnels ou d'étiquette (`E111`) et un commentaire HTML dans une ligne d'un fichier d'instructions (`E203`). Un commentaire qui occupe des lignes entières est signalé (`N410`) et reste hors de ce que `base at` donne à l'assistant; un assistant qui ouvre lui-même le fichier le lit encore.
3. **Écritures convenues en deux phases avec revérification du témoin sous verrou.** `change` prévisualise le changement et émet un témoin d'état sur 256 bits (`v3:...`); `keep <témoin>` n'écrit que ce changement exact sur cet état convenu sous `.base/kept.lock` (ou la plomberie Git dans un dépôt Git), inscrit une intention dans `.base/pending/`, revérifie le disque et l'état convenu sous verrou, refuse toute dérive (`R05`) et pose les fichiers par `fsync` puis lien physique ou renommage atomique. Le refus nomme ce qui diffère et n'imprime aucun témoin: recopier une valeur ne suffit pas à confirmer une écriture refusée. Le témoin prouve ce qui a été montré et ne dit pas qui l'a lu.
4. **Isolation d'environnement et journal d'exécution.** `base test` (outils purs) et `base run` exécutent les scripts d'outils dans une copie privée avec un environnement nettoyé (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `AWS_*`, `GITHUB_TOKEN`, etc. retirés sauf mention explicite par `--env` et autorisation); le bac à sable système optionnel (`tool_sandbox: true`) applique Seatbelt sur macOS ou bubblewrap sur Linux. Chaque exécution `run` de niveau `local`, `external` ou `attest` écrit une trace chaînée avant l'acte (`started` avant lancement, `outcome` après) dans le journal local `run-log.jsonl`.
5. **Une ligne `Effect:` en dix formes pour les outils** (ou aucune ligne `Effect:`). Les outils déclarant `Effect:` sont refusés (`R06`) sauf autorisation explicite par `base allow` (écrite hors du dossier et épinglée à l'empreinte du code de l'outil). Sur la ligne de commande, BASE ne peut pas savoir qui a tapé `base allow`: ni un témoin ni une autorisation ne prouvent qu'une personne a dit oui, et aucun texte ne peut donc empêcher un assistant doté d'un shell de s'autoriser lui-même. La porte qui tient est un harnais qui demande à la personne, ou `base serve`, dont les autorisations sont lues dans un fichier au démarrage et où aucun appel n'en ajoute. Les effets en mode `attest` ne sont jamais exposés en MCP.
6. **Serveur MCP en lecture seule par défaut.** `base serve` n'expose aucune capacité d'écriture ou d'exécution d'outil sans `--write` ou `--run`.
7. **Écoute locale et authentification Bearer.** `base serve --http` écoute strictement sur `127.0.0.1`, exige un jeton Bearer par session sur les routes RPC et d'écriture, et valide l'en-tête `Origin` contre les attaques locales intersites.

## Engagement de maintenance et correctifs de sécurité

AI Swiss s'engage à fournir des correctifs de sécurité pour l'édition 2.0 pendant 12 mois après la publication, reconduits par écrit chaque année, et garantit que toute édition suivante lit les dossiers `BASE: 2.0.` directement ou livre un convertisseur déterministe. Voir [GOVERNANCE.fr.md](GOVERNANCE.fr.md).

## Explicitement hors périmètre

BASE 2.0 ne remplace et ne fournit **pas**:

- La gestion des identités et des accès (IAM) ni des droits de lecture par fichier dans un dossier partagé. Placez les données confidentielles dans un dépôt séparé protégé par le système ou Git.
- La prévention des fuites de données (DLP) ni le filtrage réseau vers les fournisseurs de modèles cloud ou vos propres scripts.
- Un bac à sable système activé par défaut pour les scripts d'outils que BASE lance (optionnel via `tool_sandbox: true` sur macOS et Linux; aucun bac à sable système natif sous Windows).
- La garantie qu'un modèle de langage obéisse à des instructions en langage naturel.
- La preuve qu'une personne a dit oui. Un témoin prouve ce qu'un aperçu a imprimé, une autorisation ce qui a été permis; le premier ne prouve pas que quelqu'un l'a lu, la seconde ne dit pas qui l'a tapée. La porte humaine relève du harnais ou de `base serve` sans `--write` ni `--run` (voir [Limites](docs/fr/limites.md#7-ce-que-prouve-un-témoin)).

Une revue de sécurité indépendante par un tiers est prévue et n'a pas encore été menée; l'assurance actuelle repose sur le code public, les spécifications normatives et les sondes adversariales automatisées (`test/probes.mjs`, [Registre de preuves](docs/fr/preuves.md)). Voir [Limites et questions ouvertes](docs/fr/limites.md) et [Confiance et protection des données](docs/fr/confiance-et-donnees.md).
