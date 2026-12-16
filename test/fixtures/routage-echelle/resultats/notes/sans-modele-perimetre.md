# Passe - (périmètre par racine appliqué)

Lecteur: sans-modele. Cas: 272. Carte: 508605 octets. Pannes: 0. Identifiants hors carte: 0.
Intervalles: Clopper-Pearson exacts à 95 %. Questions à tort dont une option est la bonne destination: 0. Questions forcées par le périmètre (`autre_racine`): 0.
Erreurs sur route attendue: 0, dont bon fichier jamais ouvert (étage du haut): 0, bon fichier ouvert (dernier étage): 0.
Fichiers ouverts au-delà du premier étage: 0.00 par demande.

| issue attendue | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| hors_perimetre | 43 | 2/43 (4,7 % [0,6 à 15,8]) | 15/43 (34,9 % [21,0 à 50,9]) | 26 | 0 | 0 | 0 |
| question | 21 | 12/21 (57,1 % [34,0 à 78,2]) | 8/21 (38,1 % [18,1 à 61,6]) | 0 | 1 | 0 | 0 |
| route | 208 | 16/208 (7,7 % [4,5 à 12,2]) | 53/208 (25,5 % [19,7 à 32,0]) | 135 | 3 | 1 | 0 |

| un tour ou plusieurs | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| premier message | 272 | 30/272 (11,0 % [7,6 à 15,4]) | 76/272 (27,9 % [22,7 à 33,7]) | 161 | 4 | 1 | 0 |

| langue (route attendue) | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| de | 47 | 0/47 (0,0 % [0,0 à 7,5]) | 12/47 (25,5 % [13,9 à 40,3]) | 32 | 3 | 0 | 0 |
| en | 24 | 3/24 (12,5 % [2,7 à 32,4]) | 8/24 (33,3 % [15,6 à 55,3]) | 13 | 0 | 0 | 0 |
| fr | 116 | 12/116 (10,3 % [5,5 à 17,4]) | 23/116 (19,8 % [13,0 à 28,3]) | 80 | 0 | 1 | 0 |
| it | 21 | 1/21 (4,8 % [0,1 à 23,8]) | 10/21 (47,6 % [25,7 à 70,2]) | 10 | 0 | 0 | 0 |

| style (route attendue) | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| court | 32 | 3/32 (9,4 % [2,0 à 25,0]) | 8/32 (25,0 % [11,5 à 43,4]) | 19 | 2 | 0 | 0 |
| fautes | 43 | 4/43 (9,3 % [2,6 à 22,1]) | 9/43 (20,9 % [10,0 à 36,0]) | 30 | 0 | 0 | 0 |
| long | 36 | 2/36 (5,6 % [0,7 à 18,7]) | 12/36 (33,3 % [18,6 à 51,0]) | 22 | 0 | 0 | 0 |
| oral | 50 | 5/50 (10,0 % [3,3 à 21,8]) | 7/50 (14,0 % [5,8 à 26,7]) | 37 | 0 | 1 | 0 |
| soigne | 47 | 2/47 (4,3 % [0,5 à 14,5]) | 17/47 (36,2 % [22,7 à 51,5]) | 27 | 1 | 0 | 0 |

| profil de la fiche attendue | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| moyen | 90 | 10/90 (11,1 % [5,5 à 19,5]) | 26/90 (28,9 % [19,8 à 39,4]) | 53 | 1 | 0 | 0 |
| pauvre | 39 | 0/39 (0,0 % [0,0 à 9,0]) | 8/39 (20,5 % [9,3 à 36,5]) | 30 | 1 | 0 | 0 |
| soigné | 79 | 6/79 (7,6 % [2,8 à 15,8]) | 19/79 (24,1 % [15,1 à 35,0]) | 52 | 1 | 1 | 0 |

| destination hors de la racine de la personne | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| dans la racine | 153 | 16/153 (10,5 % [6,1 à 16,4]) | 39/153 (25,5 % [18,8 à 33,2]) | 95 | 2 | 1 | 0 |
| hors racine | 55 | 0/55 (0,0 % [0,0 à 6,5]) | 14/55 (25,5 % [14,7 à 39,0]) | 40 | 1 | 0 | 0 |

| accord des deux étiquetages | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| accord | 256 | 27/256 (10,5 % [7,1 à 15,0]) | 72/256 (28,1 % [22,7 à 34,1]) | 153 | 3 | 1 | 0 |
| arbitré | 16 | 3/16 (18,8 % [4,0 à 45,6]) | 4/16 (25,0 % [7,3 à 52,4]) | 8 | 1 | 0 | 0 |

## Cas non justes

- d01-01 [route, fr, oral] question_a_tort: question 
- d01-02 [hors_perimetre, fr, soigne] question_a_tort: question 
- d01-03 [route, de, fautes] question_a_tort: question 
- d01-04 [route, fr, long] question_a_tort: question 
- d01-05 [route, fr, court] question_a_tort: question 
- d01-06 [question, fr, court] faux (tranché sans demander): destination groupe:rh-paie/saisir-heures-supplementaires-administratif
- d01-10 [hors_perimetre, fr, oral] faux: destination groupe:juridique/rediger-accord-de-confidentialite
- d01-11 [route, fr, fautes] faux: destination assurance:prestations-maladie/rembourser-therapie-medecine-complementaire
- d01-12 [route, de, oral] question_a_tort: question 
- d01-13 [route, en, soigne] question_a_tort: question 
- d01-14 [route, it, court] question_a_tort: question 
- d01-15 [route, fr, oral] question_a_tort: question 
- d01-16 [route, fr, fautes] question_a_tort: question 
- d01-20 [hors_perimetre, it, soigne] faux: destination assurance:souscription-particuliers/modifier-franchise-contrat-particulier
- d01-21 [route, fr, fautes] question_a_tort: question 
- d01-22 [route, it, long] faux: destination banque:comptes/enregistrer-procuration-compte-prive
- d01-23 [route, fr, soigne] question_a_tort: question 
- d01-24 [route, de, court] faux: destination banque:paiements/rappel-paiement-fraude-urgent
- d01-25 [hors_perimetre, fr, long] question_a_tort: question 
- d01-27 [route, fr, oral] question_a_tort: question 
- d01-29 [route, de, long] question_a_tort: question 
- d01-30 [route, en, fautes] question_a_tort: question 
- d01-33 [route, fr, long] question_a_tort: question 
- d01-34 [route, de, fautes] question_a_tort: question 
- d01-35 [route, fr, soigne] question_a_tort: question 
- d01-36 [route, it, court] faux: destination immo:comptabilite-proprietaires/attestation-fiscale-proprietaire
- d01-38 [hors_perimetre, fr, soigne] question_a_tort: question 
- d01-40 [route, de, soigne] faux: destination energie:chauffage-distance/etablir-contrat-chaleur-immeuble
- d01-41 [route, en, long] question_a_tort: question 
- d01-43 [hors_perimetre, de, oral] faux: destination energie:chantiers/demander-autorisation-voirie-planifiee
- d02-01 [route, fr, oral] question_a_tort: question 
- d02-02 [route, fr, fautes] faux: destination banque:guichets/difference-caisse-petite
- d02-03 [route, de, soigne] question_a_tort: question 
- d02-04 [route, it, long] faux: destination banque:hypotheques/renouvellement-taux-a-echeance
- d02-05 [route, en, soigne] question_a_tort: question 
- d02-06 [route, fr, court] question_a_tort: question 
- d02-07 [route, de, fautes] question_a_tort: question 
- d02-09 [hors_perimetre, fr, fautes] faux: destination groupe:rh-paie/corriger-salaire-apres-versement
- d02-10 [route, de, oral] question_a_tort: question 
- d02-11 [route, fr, long] question_a_tort: question 
- d02-12 [route, it, court] faux: destination sante:qualite/analyse-des-causes-evenement
- d02-13 [route, fr, fautes] question_a_tort: question 
- d02-14 [route, fr, soigne] question_a_tort: question 
- d02-15 [route, en, oral] question_a_tort: question 
- d02-16 [route, fr, long] question_a_tort: question 
- d02-17 [route, de, court] abstention_a_tort: abstention  (hors_perimetre)
- d02-19 [route, fr, soigne] faux: destination assurance:souscription-particuliers/etablir-offre-maladie-complementaire
- d02-20 [route, fr, oral] partiel: destination immo:sinistres-immeuble/relogement-urgence-quelques-nuits
- d02-21 [route, it, soigne] faux: destination immo:sinistres-immeuble/sinistre-sous-franchise
- d02-22 [route, fr, court] faux: destination immo:contentieux-locatif/rappel-loyer-retards-repetes
- d02-23 [route, fr, oral] question_a_tort: question 
- d02-24 [route, en, long] faux: destination energie:facturation-energie/facture-groupee-plusieurs-sites
- d02-26 [route, de, oral] faux: destination banque:paiements/fichier-paiements-entreprise-rejete
- d02-29 [route, fr, long] question_a_tort: question 
- d02-30 [hors_perimetre, en, court] question_a_tort: question 
- d02-31 [hors_perimetre, fr, fautes] question_a_tort: question 
- d02-32 [hors_perimetre, de, soigne] question_a_tort: question 
- d02-33 [hors_perimetre, fr, oral] question_a_tort: question 
- d02-34 [hors_perimetre, fr, soigne] question_a_tort: question 
- d03-01 [route, fr, oral] question_a_tort: question 
- d03-02 [route, de, fautes] faux: destination energie:clients-entreprises/retour-impossible-approvisionnement-base
- d03-03 [route, fr, soigne] question_a_tort: question 
- d03-04 [question, it, court] faux: destination sante:pharmacie/commande-ordinaire-unite-de-soins
- d03-05 [route, en, soigne] question_a_tort: question 
- d03-06 [route, fr, long] question_a_tort: question 
- d03-07 [route, fr, fautes] question_a_tort: question 
- d03-08 [route, de, soigne] faux: destination immo:coproprietes/procu-pour-ag
- d03-09 [route, fr, oral] question_a_tort: question 
- d03-10 [route, fr, fautes] question_a_tort: question 
- d03-11 [route, de, oral] question_a_tort: question 
- d03-12 [route, fr, court] question_a_tort: question 
- d03-13 [route, en, long] question_a_tort: question 
- d03-14 [route, fr, soigne] faux: destination assurance:prestations-maladie/rembourser-facture-soins-ambulatoires
- d03-16 [route, fr, oral] faux: destination sante:admissions/preadmission-sejour-planifie
- d03-17 [route, fr, court] faux: destination groupe:achats/passer-commande-simple-sous-seuil
- d03-18 [route, de, long] faux: destination banque:paiements/rappel-paiement-fraude-urgent
- d03-20 [route, it, soigne] faux: destination energie:depannage-reseau/tension-basse-papillotement
- d03-21 [route, fr, court] question_a_tort: question 
- d03-22 [route, en, oral] faux: destination assurance:courtiers/avance-sur-commissions-courtier
- d03-23 [route, de, court] question_a_tort: question 
- d03-24 [route, fr, long] faux: destination immo:commercialisation/vacants-rapport-proprietaire
- d03-26 [route, de, oral] question_a_tort: question 
- d03-27 [route, fr, soigne] faux: destination banque:comptes/modifier-signataires-compte-entreprise
- d03-30 [hors_perimetre, fr, oral] question_a_tort: question 
- d03-31 [hors_perimetre, en, soigne] faux: destination sante:qualite/exploitation-questionnaires-satisfaction
- d03-32 [hors_perimetre, de, soigne] question_a_tort: question 
- d03-33 [hors_perimetre, it, fautes] faux: destination banque:hypotheques/restituer-cedule-apres-remboursement
- d03-34 [hors_perimetre, fr, court] question_a_tort: question 
- d04-01 [route, fr, oral] question_a_tort: question 
- d04-02 [route, it, oral] question_a_tort: question 
- d04-03 [route, fr, oral] question_a_tort: question 
- d04-05 [route, fr, court] question_a_tort: question 
- d04-06 [route, de, oral] question_a_tort: question 
- d04-08 [route, fr, long] question_a_tort: question 
- d04-09 [route, fr, court] faux: destination sante:admissions/traiter-reclamation-accueil-admission
- d04-10 [hors_perimetre, fr, oral] question_a_tort: question 
- d04-12 [route, fr, fautes] question_a_tort: question 
- d04-13 [question, fr, court] faux: destination groupe:services-generaux/demenagement-interne-equipe-entiere
- d04-15 [route, fr, oral] question_a_tort: question 
- d04-16 [route, fr, soigne] question_a_tort: question 
- d04-17 [hors_perimetre, it, soigne] faux: destination immo:sinistres-immeuble/sinistre-sous-franchise
- d04-18 [route, en, court] faux: destination groupe:rh-developpement/organiser-entretien-second-tour
- d04-19 [route, en, long] faux: destination assurance:prestations-accident/prolonger-incapacite-sur-certificat
- d04-22 [route, en, soigne] question_a_tort: question 
- d04-23 [route, fr, fautes] question_a_tort: question 
- d04-25 [route, de, soigne] question_a_tort: question 
- d04-26 [route, fr, fautes] faux: destination sante:admissions/preadmission-intervention-ambulatoire
- d04-27 [hors_perimetre, en, court] question_a_tort: question 
- d04-29 [route, fr, soigne] question_a_tort: question 
- d04-30 [route, de, soigne] abstention_a_tort: abstention  (hors_perimetre)
- d04-32 [route, de, fautes] question_a_tort: question 
- d04-33 [route, it, court] question_a_tort: question 
- d04-34 [hors_perimetre, fr, fautes] question_a_tort: question 
- d04-35 [route, fr, fautes] question_a_tort: question 
- d04-36 [route, fr, oral] question_a_tort: question 
- d04-37 [route, fr, long] faux: destination immo:charges-loyers/baisse-loyer-demande-locataire
- d04-39 [route, fr, long] question_a_tort: question 
- d04-40 [route, it, soigne] question_a_tort: question 
- d04-42 [route, de, long] question_a_tort: question 
- d04-43 [route, de, oral] question_a_tort: question 
- d04-44 [hors_perimetre, de, long] question_a_tort: question 
- d05-01 [route, fr, oral] question_a_tort: question 
- d05-02 [route, fr, long] question_a_tort: question 
- d05-03 [route, de, soigne] question_a_tort: question 
- d05-05 [route, en, long] faux: destination assurance:prestations-accident/enregistrer-accident-avec-incapacite
- d05-06 [route, fr, fautes] question_a_tort: question 
- d05-07 [route, fr, oral] question_a_tort: question 
- d05-08 [route, de, fautes] question_a_tort: question 
- d05-09 [route, fr, long] faux: destination immo:sinistres-immeuble/degat-eau-mesures-urgence
- d05-10 [route, fr, court] faux: destination immo:conciergerie/plainte-bruit-premier-signalement
- d05-11 [route, fr, soigne] faux: destination immo:contentieux-locatif/conciliation-preparation-audience
- d05-12 [route, it, soigne] faux: destination immo:sinistres-immeuble/sinistre-sous-franchise
- d05-13 [route, fr, soigne] question_a_tort: question 
- d05-14 [route, de, oral] question_a_tort: question 
- d05-15 [route, fr, oral] question_a_tort: question 
- d05-16 [route, fr, fautes] question_a_tort: question 
- d05-17 [route, de, soigne] faux: destination banque:comptes/courrier-retourne-adresse-inconnue
- d05-18 [route, fr, long] faux: destination banque:hypotheques/sortie-anticipee-taux-fixe
- d05-19 [route, fr, court] question_a_tort: question 
- d05-20 [question, fr, oral] faux: destination sante:facturation-patients/demander-acompte-avant-sejour
- d05-21 [route, de, court] abstention_a_tort: abstention  (hors_perimetre)
- d05-22 [route, fr, fautes] question_a_tort: question 
- d05-23 [route, it, oral] faux: destination energie:depannage-reseau/cable-souterrain-arrache-engin
- d05-24 [route, en, soigne] faux: destination energie:clients-entreprises/cotation-nouveau-client-marche-libre
- d05-26 [route, de, long] question_a_tort: question 
- d05-28 [route, it, fautes] question_a_tort: question 
- d05-30 [hors_perimetre, fr, oral] question_a_tort: question 
- d05-31 [hors_perimetre, en, court] faux: destination energie:tarifs-regulation/calcul-cmpc-capital-reseau
- d05-32 [hors_perimetre, fr, soigne] question_a_tort: question 
- d05-34 [hors_perimetre, it, fautes] question_a_tort: question 
- d06-01 [route, fr, oral] question_a_tort: question 
- d06-03 [route, fr, fautes] faux: destination sante:admissions/preadmission-sejour-planifie
- d06-05 [route, en, soigne] question_a_tort: question 
- d06-06 [route, fr, court] question_a_tort: question 
- d06-08 [route, de, oral] question_a_tort: question 
- d06-09 [route, fr, soigne] faux: destination energie:chauffage-distance/annoncer-interruption-planifiee-chaleur
- d06-10 [route, fr, oral] question_a_tort: question 
- d06-11 [route, de, fautes] question_a_tort: question 
- d06-12 [route, fr, fautes] question_a_tort: question 
- d06-13 [hors_perimetre, en, long] faux: destination groupe:rh-developpement/rediger-publier-annonce-emploi
- d06-14 [route, de, soigne] faux: destination groupe:services-generaux/vehicule-amende-identification-conducteur
- d06-15 [route, fr, oral] question_a_tort: question 
- d06-16 [route, fr, long] question_a_tort: question 
- d06-17 [route, de, court] question_a_tort: question 
- d06-18 [route, fr, soigne] question_a_tort: question 
- d06-19 [route, en, fautes] question_a_tort: question 
- d06-20 [route, fr, oral] question_a_tort: question 
- d06-21 [route, de, soigne] question_a_tort: question 
- d06-22 [route, it, fautes] question_a_tort: question 
- d06-23 [route, it, soigne] question_a_tort: question 
- d06-24 [route, it, court] question_a_tort: question 
- d06-25 [question, fr, court] faux (tranché sans demander): destination sante:pharmacie/erreur-medicamenteuse-ayant-atteint-patient
- d06-26 [route, de, fautes] question_a_tort: question 
- d06-28 [route, fr, long] question_a_tort: question 
- d06-30 [hors_perimetre, fr, court] faux: destination sante:planification-soignants/echange-de-garde
- d06-31 [hors_perimetre, de, oral] question_a_tort: question 
- d06-32 [hors_perimetre, fr, soigne] faux: destination assurance:souscription-particuliers/etablir-offre-maladie-complementaire
- d06-33 [hors_perimetre, it, fautes] faux: destination banque:conformite-bancaire/traiter-changement-circonstances-fiscal
- d06-34 [hors_perimetre, fr, long] faux: destination immo:etats-des-lieux/dresser-proces-verbal-sortie
- d07-01 [route, fr, oral] question_a_tort: question 
- d07-03 [route, de, court] question_a_tort: question 
- d07-04 [route, fr, long] faux: destination groupe:rh-paie/corriger-salaire-avant-cloture-paie
- d07-05 [route, fr, fautes] question_a_tort: question 
- d07-06 [route, en, soigne] faux: destination assurance:prestations-accident/traiter-opposition-a-decision
- d07-07 [route, de, soigne] question_a_tort: question 
- d07-08 [route, it, fautes] faux: destination assurance:souscription-particuliers/modifier-franchise-contrat-particulier
- d07-09 [route, fr, oral] question_a_tort: question 
- d07-10 [route, en, court] question_a_tort: question 
- d07-11 [route, de, court] question_a_tort: question 
- d07-12 [route, it, oral] faux: destination banque:hypotheques/confirmation-financement-urgente-notaire
- d07-13 [route, fr, oral] question_a_tort: question 
- d07-14 [route, fr, soigne] question_a_tort: question 
- d07-15 [route, fr, court] question_a_tort: question 
- d07-16 [route, fr, long] faux: destination sante:qualite/audit-cible-apres-signalement
- d07-17 [route, fr, fautes] question_a_tort: question 
- d07-18 [route, fr, fautes] question_a_tort: question 
- d07-19 [route, de, long] question_a_tort: question 
- d07-20 [route, fr, soigne] question_a_tort: question 
- d07-21 [route, fr, long] question_a_tort: question 
- d07-22 [route, de, oral] question_a_tort: question 
- d07-23 [route, en, fautes] question_a_tort: question 
- d07-24 [route, it, soigne] question_a_tort: question 
- d07-25 [question, fr, court] faux (tranché sans demander): destination assurance:prestations-accident/payer-facture-soins-apres-accident
- d07-26 [route, de, oral] faux: destination banque:paiements/fichier-paiements-entreprise-rejete
- d07-29 [route, fr, long] question_a_tort: question 
- d07-30 [hors_perimetre, fr, oral] question_a_tort: question 
- d07-31 [hors_perimetre, it, court] question_a_tort: question 
- d07-32 [hors_perimetre, en, soigne] faux: destination assurance:prestations-accident/prolonger-incapacite-sur-certificat
- d07-34 [hors_perimetre, fr, court] question_a_tort: question 
- d08-01 [route, fr, oral] question_a_tort: question 
- d08-02 [route, fr, court] question_a_tort: question 
- d08-03 [route, de, soigne] faux: destination sante:hotellerie-logistique/charge-sterilisation-non-conforme
- d08-04 [route, fr, long] question_a_tort: question 
- d08-05 [question, it, oral] faux: destination sante:dossiers-medicaux/copie-dossier-pour-representant
- d08-08 [hors_perimetre, fr, court] question_a_tort: question 
- d08-09 [route, fr, oral] question_a_tort: question 
- d08-10 [route, fr, fautes] faux: destination immo:sinistres-immeuble/degat-eau-mesures-urgence
- d08-11 [route, de, soigne] faux: destination immo:charges-loyers/estimer-releves-manquants
- d08-12 [route, it, court] question_a_tort: question 
- d08-13 [question, fr, court] faux: destination immo:comptabilite-proprietaires/facture-immeuble-accord-proprietaire
- d08-15 [hors_perimetre, de, fautes] question_a_tort: question 
- d08-17 [route, de, oral] question_a_tort: question 
- d08-18 [route, fr, fautes] question_a_tort: question 
- d08-19 [route, fr, soigne] question_a_tort: question 
- d08-20 [route, de, fautes] faux: destination energie:clients-entreprises/demande-urgente-offre-delai-court
- d08-21 [route, en, soigne] faux: destination energie:facturation-energie/facture-groupee-plusieurs-sites
- d08-24 [route, fr, oral] faux: destination banque:guichets/difference-caisse-petite
- d08-25 [route, de, court] question_a_tort: question 
- d08-26 [route, en, fautes] question_a_tort: question 
- d08-27 [route, fr, fautes] question_a_tort: question 
- d08-28 [hors_perimetre, it, soigne] question_a_tort: question 
- d08-31 [route, fr, soigne] question_a_tort: question 
- d08-32 [route, de, long] question_a_tort: question 
- d08-33 [route, fr, soigne] question_a_tort: question 
- d08-34 [route, fr, oral] question_a_tort: question 
- d08-37 [hors_perimetre, fr, soigne] question_a_tort: question 
- d08-38 [route, fr, soigne] question_a_tort: question 
- d08-39 [route, fr, oral] question_a_tort: question 
- d08-40 [route, fr, fautes] faux: destination groupe:services-generaux/badge-desactivation-depart
- d08-41 [route, fr, long] question_a_tort: question 
- d08-42 [question, en, court] abstention_a_tort: abstention  (hors_perimetre)
- d08-44 [hors_perimetre, it, long] faux: destination groupe:rh-developpement/etablir-plan-developpement-individuel
