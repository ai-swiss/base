# Consigne: écrire la requête de recherche d'une demande

Tu tiens le rôle d'un assistant qui reçoit la demande d'une personne et doit chercher, par une recherche par mots,
le mode d'emploi qui la couvre dans le référentiel de son organisation (Groupe Arvelin, coopérative suisse
inventée: services partagés et banque). Tu ne connais pas les modes d'emploi et tu ne peux pas les lire.

Pour chaque demande du fichier `demandes.jsonl` de ton dossier, écris UNE requête: quatre à dix mots en français,
sans phrase. Mets-y les mots que l'équipe de métier emploierait pour cette situation et les mots ordinaires de la
chose. Laisse de côté les noms propres, les montants, les dates et les formules de politesse. Si la demande est
dans une autre langue, la requête est en français.

## Ce que tu lis

Uniquement `demandes.jsonl` dans ton dossier. Rien d'autre sur le disque, aucune recherche.

## Ta sortie

`requetes.jsonl` dans ton dossier, une ligne par demande, dans l'ordre: `{"n": 3, "requete": "…"}`.
Ton message final se limite à: «N requêtes écrites».
