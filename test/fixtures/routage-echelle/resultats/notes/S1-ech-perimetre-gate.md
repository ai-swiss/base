# Passe S1 (périmètre par racine appliqué)

Lecteur: commande:rejoueur.mjs. Cas: 100. Carte: 508605 octets. Pannes: 0. Identifiants hors carte: 0.
Intervalles: Clopper-Pearson exacts à 95 %. Questions à tort dont une option est la bonne destination: 53. Questions forcées par le périmètre (`autre_racine`): 49.
Erreurs sur route attendue: 54, dont bon fichier jamais ouvert (étage du haut): 0, bon fichier ouvert (dernier étage): 54.
Fichiers ouverts au-delà du premier étage: 1.64 par demande.

| issue attendue | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| route | 100 | 46/100 (46,0 % [36,0 à 56,3]) | 1/100 (1,0 % [0,0 à 5,4]) | 53 | 0 | 0 | 0 |

| un tour ou plusieurs | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| premier message | 100 | 46/100 (46,0 % [36,0 à 56,3]) | 1/100 (1,0 % [0,0 à 5,4]) | 53 | 0 | 0 | 0 |

| langue (route attendue) | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| de | 22 | 13/22 (59,1 % [36,4 à 79,3]) | 0/22 (0,0 % [0,0 à 15,4]) | 9 | 0 | 0 | 0 |
| en | 13 | 5/13 (38,5 % [13,9 à 68,4]) | 0/13 (0,0 % [0,0 à 24,7]) | 8 | 0 | 0 | 0 |
| fr | 56 | 23/56 (41,1 % [28,1 à 55,0]) | 0/56 (0,0 % [0,0 à 6,4]) | 33 | 0 | 0 | 0 |
| it | 9 | 5/9 (55,6 % [21,2 à 86,3]) | 1/9 (11,1 % [0,3 à 48,2]) | 3 | 0 | 0 | 0 |

| style (route attendue) | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| court | 15 | 7/15 (46,7 % [21,3 à 73,4]) | 0/15 (0,0 % [0,0 à 21,8]) | 8 | 0 | 0 | 0 |
| fautes | 21 | 7/21 (33,3 % [14,6 à 57,0]) | 0/21 (0,0 % [0,0 à 16,1]) | 14 | 0 | 0 | 0 |
| long | 18 | 7/18 (38,9 % [17,3 à 64,3]) | 1/18 (5,6 % [0,1 à 27,3]) | 10 | 0 | 0 | 0 |
| oral | 22 | 16/22 (72,7 % [49,8 à 89,3]) | 0/22 (0,0 % [0,0 à 15,4]) | 6 | 0 | 0 | 0 |
| soigne | 24 | 9/24 (37,5 % [18,8 à 59,4]) | 0/24 (0,0 % [0,0 à 14,2]) | 15 | 0 | 0 | 0 |

| profil de la fiche attendue | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| moyen | 42 | 13/42 (31,0 % [17,6 à 47,1]) | 1/42 (2,4 % [0,1 à 12,6]) | 28 | 0 | 0 | 0 |
| pauvre | 14 | 7/14 (50,0 % [23,0 à 77,0]) | 0/14 (0,0 % [0,0 à 23,2]) | 7 | 0 | 0 | 0 |
| soigné | 44 | 26/44 (59,1 % [43,2 à 73,7]) | 0/44 (0,0 % [0,0 à 8,0]) | 18 | 0 | 0 | 0 |

| destination hors de la racine de la personne | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| dans la racine | 47 | 46/47 (97,9 % [88,7 à 99,9]) | 1/47 (2,1 % [0,1 à 11,3]) | 0 | 0 | 0 | 0 |
| hors racine | 53 | 0/53 (0,0 % [0,0 à 6,7]) | 0/53 (0,0 % [0,0 à 6,7]) | 53 | 0 | 0 | 0 |

| accord des deux étiquetages | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| accord | 100 | 46/100 (46,0 % [36,0 à 56,3]) | 1/100 (1,0 % [0,0 à 5,4]) | 53 | 0 | 0 | 0 |

## Cas non justes

- d01-05 [route, fr, court] question_a_tort: question sante:bloc-operatoire/commande-implant-specifique, sante:bloc-operatoire/reassort-depot-implants
- d01-16 [route, fr, fautes] question_a_tort: question groupe:finances/ndf-saisie-controle (autre_racine)
- d01-22 [route, it, long] faux: destination banque:successions/payer-frais-funeraires-avant-certificat, banque:successions/etablir-etat-avoirs-jour-deces
- d01-23 [route, fr, soigne] question_a_tort: question groupe:conformite-risques/rca-cadeau-recu (autre_racine)
- d01-30 [route, en, fautes] question_a_tort: question groupe:rh-paie/etablir-attestation-employeur-tiers (autre_racine)
- d01-36 [route, it, court] question_a_tort: question energie:depannage-reseau/odeur-gaz-interieur-batiment (autre_racine)
- d01-41 [route, en, long] question_a_tort: question groupe:rh-developpement/engager-apprenti-ou-stagiaire, groupe:rh-developpement/ouvrir-poste-remplacement-depart (autre_racine)
- d02-03 [route, de, soigne] question_a_tort: question sante:planification-soignants/saisie-intervention-pendant-piquet, sante:planification-soignants/repos-quotidien-non-respecte (autre_racine)
- d02-06 [route, fr, court] question_a_tort: question groupe:conformite-risques/rca-cadeau-recu (autre_racine)
- d02-14 [route, fr, soigne] question_a_tort: question groupe:achats/lancer-appel-offres-grand-montant (autre_racine)
- d02-15 [route, en, oral] question_a_tort: question groupe:it-support/creer-compte-nouvelle-arrivee, groupe:it-support/preparer-poste-travail-neuf, groupe:it-support/telephonie-nouvelle-ligne-numero (autre_racine)
- d02-19 [route, fr, soigne] question_a_tort: question groupe:communication/communique-de-presse-planifie, groupe:communication/intranet-publier-une-actualite (autre_racine)
- d02-23 [route, fr, oral] question_a_tort: question groupe:rh-paie/ouvrir-droit-allocations-familiales (autre_racine)
- d02-24 [route, en, long] question_a_tort: question groupe:rh-developpement/ouvrir-poste-nouvelle-creation (autre_racine)
- d02-29 [route, fr, long] question_a_tort: question immo:comptabilite-proprietaires/facture-immeuble-accord-proprietaire (autre_racine)
- d03-01 [route, fr, oral] question_a_tort: question groupe:it-support/reinit-mdp-compte-bloque (autre_racine)
- d03-02 [route, de, fautes] question_a_tort: question groupe:rh-paie/corriger-salaire-apres-versement, sante:planification-soignants/saisie-intervention-pendant-piquet
- d03-03 [route, fr, soigne] question_a_tort: question energie:chauffage-distance/panne-chauffage-totale-urgente (autre_racine)
- d03-05 [route, en, soigne] question_a_tort: question groupe:rh-developpement/onboarding-j1-nouvelle-personne, groupe:rh-developpement/inscrire-formation-catalogue-interne (autre_racine)
- d03-06 [route, fr, long] question_a_tort: question groupe:communication/repondre-demande-de-journaliste (autre_racine)
- d03-07 [route, fr, fautes] question_a_tort: question immo:charges-loyers/contestation-decompte-dans-delai (autre_racine)
- d03-08 [route, de, soigne] question_a_tort: question groupe:juridique/relire-contrat-fournisseur-important (autre_racine)
- d04-09 [route, fr, court] question_a_tort: question groupe:it-support/depanner-imprimante-qui-bloque (autre_racine)
- d04-16 [route, fr, soigne] question_a_tort: question energie:solaire/creer-regroupement-consommation, energie:solaire/annonce-installation-plus-30-kva (autre_racine)
- d04-23 [route, fr, fautes] question_a_tort: question groupe:rh-paie/refaire-certificat-salaire-individuel (autre_racine)
- d04-26 [route, fr, fautes] question_a_tort: question groupe:communication/repondre-demande-de-journaliste (autre_racine)
- d04-39 [route, fr, long] question_a_tort: question groupe:finances/ndf-saisie-controle (autre_racine)
- d04-42 [route, de, long] question_a_tort: question sante:bloc-operatoire/commande-implant-specifique (autre_racine)
- d05-06 [route, fr, fautes] question_a_tort: question groupe:it-support/demande-urgente-blocage-total, groupe:it-support/remplacer-poste-en-panne
- d05-11 [route, fr, soigne] question_a_tort: question groupe:finances/ndf-saisie-controle (autre_racine)
- d05-15 [route, fr, oral] question_a_tort: question sante:planification-soignants/validation-heures-supplementaires, sante:planification-soignants/repos-quotidien-non-respecte (autre_racine)
- d05-16 [route, fr, fautes] question_a_tort: question groupe:communication/repondre-demande-de-journaliste (autre_racine)
- d05-21 [route, de, court] question_a_tort: question groupe:it-securite-projets/courriel-hameconnage-signale-analyse (autre_racine)
- d05-24 [route, en, soigne] question_a_tort: question groupe:achats/lancer-appel-offres-grand-montant (autre_racine)
- d06-06 [route, fr, court] question_a_tort: question groupe:it-support/remplacer-poste-en-panne (autre_racine)
- d06-11 [route, de, fautes] question_a_tort: question groupe:juridique/relire-contrat-fournisseur-important (autre_racine)
- d06-12 [route, fr, fautes] question_a_tort: question groupe:it-securite-projets/courriel-hameconnage-signale-analyse (autre_racine)
- d06-18 [route, fr, soigne] question_a_tort: question groupe:finances/ndf-saisie-controle (autre_racine)
- d06-21 [route, de, soigne] question_a_tort: question groupe:conformite-risques/rca-cadeau-recu (autre_racine)
- d06-23 [route, it, soigne] question_a_tort: question groupe:rh-developpement/ouvrir-poste-nouvelle-creation (autre_racine)
- d07-04 [route, fr, long] question_a_tort: question groupe:rh-paie/corriger-salaire-apres-versement, sante:planification-soignants/saisie-intervention-pendant-piquet
- d07-06 [route, en, soigne] question_a_tort: question groupe:juridique/traiter-demande-acces-donnees, groupe:juridique/traiter-demande-effacement-donnees (autre_racine)
- d07-11 [route, de, court] question_a_tort: question groupe:rh-developpement/ouvrir-poste-remplacement-depart (autre_racine)
- d07-13 [route, fr, oral] question_a_tort: question groupe:rh-paie/ouvrir-droit-allocations-familiales (autre_racine)
- d07-16 [route, fr, long] question_a_tort: question groupe:achats/lancer-appel-offres-grand-montant (autre_racine)
- d07-18 [route, fr, fautes] question_a_tort: question groupe:it-support/remplacer-poste-en-panne (autre_racine)
- d07-20 [route, fr, soigne] question_a_tort: question energie:facturation-energie/demenagement-arrivee-ouverture-contrat, energie:facturation-energie/demenagement-depart-facture-finale (autre_racine)
- d07-23 [route, en, fautes] question_a_tort: question groupe:it-securite-projets/incident-securite-mineur-p3 (autre_racine)
- d08-04 [route, fr, long] question_a_tort: question groupe:achats/lancer-appel-offres-grand-montant (autre_racine)
- d08-12 [route, it, court] question_a_tort: question groupe:rh-paie/refaire-certificat-salaire-individuel (autre_racine)
- d08-20 [route, de, fautes] question_a_tort: question groupe:services-generaux/vehicule-accident-declaration-sinistre, groupe:services-generaux/vehicule-reservation-ponctuelle (autre_racine)
- d08-27 [route, fr, fautes] question_a_tort: question groupe:it-support/connexion-wifi-vpn-ko (autre_racine)
- d08-34 [route, fr, oral] question_a_tort: question groupe:communication/repondre-demande-de-journaliste (autre_racine)
- d08-41 [route, fr, long] question_a_tort: question sante:planification-soignants/saisie-intervention-pendant-piquet, sante:planification-soignants/repos-quotidien-non-respecte (autre_racine)
