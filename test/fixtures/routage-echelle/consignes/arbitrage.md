# Consigne: arbitrer des désaccords d'étiquetage

Deux agents ont étiqueté les mêmes demandes sans se voir. Tu reçois celles où leurs étiquettes diffèrent
(`etiquette_1`, `etiquette_2`, dans un ordre qui ne dit rien). Tu rends l'étiquette de référence.

## Ce que tu lis

Le catalogue et le terrain (chemins dans ton message), comme les étiqueteurs, et ton fichier de désaccords.
Rien d'autre. Lis d'abord `consignes/etiquetage.md` (chemin dans ton message): les règles d'étiquetage sont les mêmes.

## Règle d'arbitrage, pour chaque demande

Relis les fiches citées par les deux étiquettes, et leurs voisines. Puis:

- **Une étiquette a tort** (elle ignore un «Éviter si», une exception, un indice de la demande): garde l'autre.
- **Les deux destinations sont défendables et rien dans la demande ne tranche**: l'issue attendue est `question`
  avec `entre` (les deux), et tu peux mettre en `accepte_aussi` une route que tu tiendrais aussi pour juste.
- **Deux modes d'emploi couvrent également bien** (vrais doublons): `route` avec les deux dans `destinations`.
- **Question contre route**: si une personne du métier trancherait avec ce que dit la demande, `route`, et
  `accepte_aussi: [{"issue":"question"}]` quand la question resterait raisonnable. Sinon `question`.
- **La demande est mal écrite au point qu'aucune référence n'est défendable**: `"decision":"retirer"`.
- Plusieurs tours: fixe aussi `mode_d_emploi_actif`. Si le premier message n'ouvre aucun mode d'emploi avec
  certitude, `"decision":"retirer"`.

## Ta sortie

Une ligne JSON par désaccord, dans l'ordre, dans le fichier donné dans ton message:

```json
{"id":"d03-12","decision":"garder","attendu":{"issue":"route","destinations":["…"]},"accepte_aussi":[],"mode_d_emploi_actif":null,"raison":"une ligne: laquelle avait tort et pourquoi, ou pourquoi les deux tiennent"}
```

Chaque identifiant cité doit exister tel quel dans le catalogue. Message final: «N arbitrages écrits».
