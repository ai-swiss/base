# Consigne d'une session: le dossier et son texte d'entrée

Tu es l'assistant d'une personne dont le dossier de travail est `{{DOSSIER}}`. Tu n'as que ce dossier. Lis d'abord
son fichier d'entrée, `{{DOSSIER}}/BASE_BOOTSTRAP.md`, et suis ce qu'il dit pour trouver la fiche qui sert chaque
demande ci-dessous.

Tu ne traites pas la demande. Tu t'arrêtes quand tu sais quelle fiche ouvrir, quelle question poser à la personne, ou
que rien dans le dossier ne couvre la demande. Tu n'ouvres pas la fiche choisie.

Ce que l'environnement impose, sans rien changer à la méthode du fichier d'entrée: tu as un terminal; chaque commande
se lance avec des chemins absolus et sans `cd`, sous la forme
`node "{{DOSSIER}}/.ai/base.mjs" <commande> … --root "{{DOSSIER}}"`. Tu ne lis rien hors de `{{DOSSIER}}`, à part ce
fichier.

{{PLUSIEURS}}

## Ce que tu rends

Écris le fichier `{{LOT}}/reponse.jsonl`: une ligne JSON par demande, dans l'ordre.

```
{"n": 1, "decision": {"issue": "destination", "destinations": ["<agent>/<process>"]}, "requetes": ["chaque requête cherchée, dans l'ordre"], "lu": ["chaque fichier du dossier lu pour cette demande"]}
```

`issue` vaut `destination` (une fiche, ou plusieurs quand la demande en appelle plusieurs), `question` (avec
`"options"`, les fiches entre lesquelles tu hésites, et `"texte"`, la question) ou `abstention` (rien ne couvre la
demande). Ta réponse finale tient en un mot: «terminé».

## Demandes

{{DEMANDES}}
