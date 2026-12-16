---
name: facturer-des-seances
description: Une personne demande le montant de ses séances ou sa facture.
---
# Facturer des séances

1. Chercher le tarif du type de séance dans les [tarifs des séances](../tarifs.md#tarifs-des-séances).
2. Calculer le montant avec l'outil `calcul-serie`, en lui donnant le nombre de séances et ce tarif.
3. Donner le montant et dire de quelle table vient le tarif. L'outil calcule seulement: ne jamais dire qu'une facture est envoyée.

## Outil: calcul-serie
Script: serie.mjs
Entrée: seances, whole number
Entrée: tarif_chf, number
Effet: cabinet.facture.calcul (none): calcule le montant d'une série de séances à partir de ses deux entrées

| seances | tarif_chf | gives |
| --- | --- | --- |
| 1 | 110 | montant=110.00 CHF |
| 9 | 95 | montant=855.00 CHF |
| 4 | 62.50 | montant=250.00 CHF |
