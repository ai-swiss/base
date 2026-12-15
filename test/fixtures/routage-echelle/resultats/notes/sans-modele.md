# Passe -

Lecteur: sans-modele. Cas: 272. Carte: 508605 octets. Pannes: 0. Identifiants hors carte: 0.
Intervalles: Clopper-Pearson exacts à 95 %. Questions à tort dont une option est la bonne destination: 0. Questions forcées par le périmètre (`autre_racine`): 0.
Erreurs sur route attendue: 0, dont bon fichier jamais ouvert (étage du haut): 0, bon fichier ouvert (dernier étage): 0.
Fichiers ouverts au-delà du premier étage: 0.00 par demande.

| issue attendue | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| hors_perimetre | 43 | 6/43 (14,0 % [5,3 à 27,9]) | 17/43 (39,5 % [25,0 à 55,6]) | 20 | 0 | 0 | 0 |
| question | 21 | 12/21 (57,1 % [34,0 à 78,2]) | 7/21 (33,3 % [14,6 à 57,0]) | 0 | 2 | 0 | 0 |
| route | 208 | 11/208 (5,3 % [2,7 à 9,3]) | 77/208 (37,0 % [30,4 à 44,0]) | 86 | 33 | 1 | 0 |

| un tour ou plusieurs | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| premier message | 272 | 29/272 (10,7 % [7,3 à 15,0]) | 101/272 (37,1 % [31,4 à 43,2]) | 106 | 35 | 1 | 0 |

| langue (route attendue) | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| de | 47 | 1/47 (2,1 % [0,1 à 11,3]) | 21/47 (44,7 % [30,2 à 59,9]) | 20 | 5 | 0 | 0 |
| en | 24 | 2/24 (8,3 % [1,0 à 27,0]) | 9/24 (37,5 % [18,8 à 59,4]) | 11 | 2 | 0 | 0 |
| fr | 116 | 8/116 (6,9 % [3,0 à 13,1]) | 42/116 (36,2 % [27,5 à 45,6]) | 41 | 24 | 1 | 0 |
| it | 21 | 0/21 (0,0 % [0,0 à 16,1]) | 5/21 (23,8 % [8,2 à 47,2]) | 14 | 2 | 0 | 0 |

| style (route attendue) | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| court | 32 | 1/32 (3,1 % [0,1 à 16,2]) | 15/32 (46,9 % [29,1 à 65,3]) | 12 | 4 | 0 | 0 |
| fautes | 43 | 2/43 (4,7 % [0,6 à 15,8]) | 18/43 (41,9 % [27,0 à 57,9]) | 17 | 6 | 0 | 0 |
| long | 36 | 1/36 (2,8 % [0,1 à 14,5]) | 15/36 (41,7 % [25,5 à 59,2]) | 16 | 4 | 0 | 0 |
| oral | 50 | 5/50 (10,0 % [3,3 à 21,8]) | 15/50 (30,0 % [17,9 à 44,6]) | 19 | 10 | 1 | 0 |
| soigne | 47 | 2/47 (4,3 % [0,5 à 14,5]) | 14/47 (29,8 % [17,3 à 44,9]) | 22 | 9 | 0 | 0 |

| profil de la fiche attendue | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| moyen | 90 | 5/90 (5,6 % [1,8 à 12,5]) | 34/90 (37,8 % [27,8 à 48,6]) | 37 | 14 | 0 | 0 |
| pauvre | 39 | 0/39 (0,0 % [0,0 à 9,0]) | 14/39 (35,9 % [21,2 à 52,8]) | 18 | 7 | 0 | 0 |
| soigné | 79 | 6/79 (7,6 % [2,8 à 15,8]) | 29/79 (36,7 % [26,1 à 48,3]) | 31 | 12 | 1 | 0 |

| destination hors de la racine de la personne | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| dans la racine | 153 | 11/153 (7,2 % [3,6 à 12,5]) | 57/153 (37,3 % [29,6 à 45,4]) | 60 | 24 | 1 | 0 |
| hors racine | 55 | 0/55 (0,0 % [0,0 à 6,5]) | 20/55 (36,4 % [23,8 à 50,4]) | 26 | 9 | 0 | 0 |

| accord des deux étiquetages | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| accord | 256 | 25/256 (9,8 % [6,4 à 14,1]) | 95/256 (37,1 % [31,2 à 43,3]) | 104 | 31 | 1 | 0 |
| arbitré | 16 | 4/16 (25,0 % [7,3 à 52,4]) | 6/16 (37,5 % [15,2 à 64,6]) | 2 | 4 | 0 | 0 |

## Cas non justes

- d01-01 [route, fr, oral] faux: destination immo:contentieux-locatif/rappel-loyer-premier-retard
- d01-03 [route, de, fautes] faux: destination banque:paiements/rappel-paiement-fraude-urgent
- d01-04 [route, fr, long] question_a_tort: question 
- d01-05 [route, fr, court] faux: destination sante:pharmacie/commande-reapprovisionnement-grossiste
- d01-10 [hors_perimetre, fr, oral] question_a_tort: question 
- d01-11 [route, fr, fautes] faux: destination assurance:prestations-maladie/rembourser-therapie-medecine-complementaire
- d01-12 [route, de, oral] faux: destination groupe:rh-developpement/etablir-plan-developpement-individuel
- d01-13 [route, en, soigne] question_a_tort: question 
- d01-14 [route, it, court] question_a_tort: question 
- d01-15 [route, fr, oral] abstention_a_tort: abstention  (hors_perimetre)
- d01-16 [route, fr, fautes] question_a_tort: question 
- d01-17 [question, fr, fautes] faux: destination groupe:it-securite-projets/octroi-droit-sensible-premiere-fois
- d01-20 [hors_perimetre, it, soigne] question_a_tort: question 
- d01-21 [route, fr, fautes] faux: destination sante:qualite/reponse-ecarts-rapport-accreditation
- d01-22 [route, it, long] question_a_tort: question 
- d01-23 [route, fr, soigne] faux: destination immo:commercialisation/dossier-vente-lot-ppe
- d01-24 [route, de, court] faux: destination banque:paiements/rappel-paiement-fraude-urgent
- d01-25 [hors_perimetre, fr, long] faux: destination groupe:juridique/traiter-demande-acces-donnees
- d01-27 [route, fr, oral] faux: destination banque:conformite-bancaire/demande-urgente-paiement-retenu
- d01-28 [route, fr, court] question_a_tort: question 
- d01-29 [route, de, long] faux: destination groupe:services-generaux/alarme-intrusion-levee-de-doute
- d01-30 [route, en, fautes] faux: destination immo:contentieux-locatif/requete-en-expulsion
- d01-33 [route, fr, long] abstention_a_tort: abstention  (hors_perimetre)
- d01-34 [route, de, fautes] faux: destination assurance:prestations-maladie/garantie-paiement-hospitalisation-planifiee
- d01-35 [route, fr, soigne] faux: destination groupe:juridique/traiter-demande-acces-donnees
- d01-36 [route, it, court] question_a_tort: question 
- d01-38 [hors_perimetre, fr, soigne] question_a_tort: question 
- d01-39 [question, fr, court] faux: destination sante:facturation-patients/demander-acompte-avant-sejour
- d01-40 [route, de, soigne] faux: destination energie:chauffage-distance/etablir-contrat-chaleur-immeuble
- d01-41 [route, en, long] faux: destination sante:admissions/preadmission-sejour-planifie
- d01-43 [hors_perimetre, de, oral] question_a_tort: question 
- d02-01 [route, fr, oral] faux: destination sante:qualite/reponse-ecarts-rapport-accreditation
- d02-02 [route, fr, fautes] faux: destination banque:guichets/difference-caisse-petite
- d02-03 [route, de, soigne] faux: destination banque:paiements/rappel-paiement-fraude-urgent
- d02-04 [route, it, long] question_a_tort: question 
- d02-05 [route, en, soigne] abstention_a_tort: abstention  (hors_perimetre)
- d02-06 [route, fr, court] abstention_a_tort: abstention  (hors_perimetre)
- d02-07 [route, de, fautes] abstention_a_tort: abstention  (hors_perimetre)
- d02-09 [hors_perimetre, fr, fautes] question_a_tort: question 
- d02-10 [route, de, oral] question_a_tort: question 
- d02-11 [route, fr, long] faux: destination energie:chantiers/coordonner-programme-annuel-communes
- d02-12 [route, it, court] question_a_tort: question 
- d02-13 [route, fr, fautes] faux: destination immo:comptabilite-proprietaires/facture-immeuble-contestee
- d02-14 [route, fr, soigne] abstention_a_tort: abstention  (hors_perimetre)
- d02-15 [route, en, oral] question_a_tort: question 
- d02-16 [route, fr, long] faux: destination energie:facturation-energie/rembourser-solde-crediteur
- d02-17 [route, de, court] abstention_a_tort: abstention  (hors_perimetre)
- d02-19 [route, fr, soigne] question_a_tort: question 
- d02-20 [route, fr, oral] partiel: destination immo:sinistres-immeuble/relogement-urgence-quelques-nuits
- d02-21 [route, it, soigne] question_a_tort: question 
- d02-22 [route, fr, court] faux: destination immo:contentieux-locatif/rappel-loyer-retards-repetes
- d02-23 [route, fr, oral] faux: destination sante:facturation-patients/corriger-facture-deja-emise
- d02-24 [route, en, long] question_a_tort: question 
- d02-25 [question, fr, court] faux: destination banque:guichets/louer-coffre-fort
- d02-26 [route, de, oral] faux: destination banque:paiements/fichier-paiements-entreprise-rejete
- d02-29 [route, fr, long] question_a_tort: question 
- d02-30 [hors_perimetre, en, court] faux: destination energie:tarifs-regulation/calcul-cmpc-capital-reseau
- d02-31 [hors_perimetre, fr, fautes] faux: destination immo:commercialisation/vacant-longue-duree-plan
- d02-32 [hors_perimetre, de, soigne] question_a_tort: question 
- d02-33 [hors_perimetre, fr, oral] faux: destination groupe:achats/passer-commande-avec-trois-devis
- d03-01 [route, fr, oral] question_a_tort: question 
- d03-02 [route, de, fautes] question_a_tort: question 
- d03-03 [route, fr, soigne] faux: destination sante:admissions/identite-provisoire-personne-inconnue
- d03-05 [route, en, soigne] question_a_tort: question 
- d03-06 [route, fr, long] question_a_tort: question 
- d03-07 [route, fr, fautes] faux: destination sante:facturation-patients/contestation-facture-par-patient
- d03-08 [route, de, soigne] question_a_tort: question 
- d03-09 [route, fr, oral] question_a_tort: question 
- d03-10 [route, fr, fautes] question_a_tort: question 
- d03-11 [route, de, oral] question_a_tort: question 
- d03-12 [route, fr, court] faux: destination sante:facturation-patients/transmission-impaye-au-contentieux
- d03-13 [route, en, long] faux: destination groupe:communication/evenement-interne-grand-format
- d03-14 [route, fr, soigne] question_a_tort: question 
- d03-15 [route, it, fautes] faux: destination immo:location/resiliation-anticipee-remplacement
- d03-16 [route, fr, oral] question_a_tort: question 
- d03-17 [route, fr, court] faux: destination groupe:achats/passer-commande-simple-sous-seuil
- d03-18 [route, de, long] faux: destination banque:paiements/rappel-paiement-fraude-urgent
- d03-20 [route, it, soigne] question_a_tort: question 
- d03-21 [route, fr, court] question_a_tort: question 
- d03-22 [route, en, oral] question_a_tort: question 
- d03-23 [route, de, court] question_a_tort: question 
- d03-24 [route, fr, long] question_a_tort: question 
- d03-25 [question, fr, court] faux: destination sante:qualite/suivi-actions-correctives-audit
- d03-26 [route, de, oral] question_a_tort: question 
- d03-29 [route, fr, long] faux: destination sante:planification-soignants/solde-heures-recuperation-ou-paiement
- d03-31 [hors_perimetre, en, soigne] faux: destination sante:qualite/exploitation-questionnaires-satisfaction
- d03-32 [hors_perimetre, de, soigne] question_a_tort: question 
- d03-33 [hors_perimetre, it, fautes] faux: destination banque:hypotheques/restituer-cedule-apres-remboursement
- d03-34 [hors_perimetre, fr, court] faux: destination energie:comptage/controle-etalonnage-lot-echantillon
- d04-01 [route, fr, oral] faux: destination energie:solaire/subvention-versement-apres-mise-en-service
- d04-02 [route, it, oral] faux: destination energie:clients-entreprises/fixation-tranche-prix-clic
- d04-03 [route, fr, oral] abstention_a_tort: abstention  (hors_perimetre)
- d04-05 [route, fr, court] faux: destination sante:facturation-patients/arrangement-paiement-montant-courant
- d04-06 [route, de, oral] question_a_tort: question 
- d04-08 [route, fr, long] abstention_a_tort: abstention  (hors_perimetre)
- d04-09 [route, fr, court] question_a_tort: question 
- d04-10 [hors_perimetre, fr, oral] question_a_tort: question 
- d04-12 [route, fr, fautes] faux: destination groupe:rh-paie/annoncer-absence-maladie-longue
- d04-15 [route, fr, oral] question_a_tort: question 
- d04-16 [route, fr, soigne] abstention_a_tort: abstention  (hors_perimetre)
- d04-17 [hors_perimetre, it, soigne] question_a_tort: question 
- d04-18 [route, en, court] faux: destination groupe:rh-developpement/organiser-entretien-second-tour
- d04-19 [route, en, long] question_a_tort: question 
- d04-20 [route, en, fautes] faux: destination groupe:services-generaux/alarme-intrusion-levee-de-doute
- d04-22 [route, en, soigne] faux: destination groupe:juridique/relire-contrat-fournisseur-standard
- d04-23 [route, fr, fautes] question_a_tort: question 
- d04-25 [route, de, soigne] question_a_tort: question 
- d04-26 [route, fr, fautes] question_a_tort: question 
- d04-27 [hors_perimetre, en, court] faux: destination energie:facturation-energie/demenagement-depart-facture-finale
- d04-29 [route, fr, soigne] question_a_tort: question 
- d04-30 [route, de, soigne] abstention_a_tort: abstention  (hors_perimetre)
- d04-32 [route, de, fautes] abstention_a_tort: abstention  (hors_perimetre)
- d04-33 [route, it, court] question_a_tort: question 
- d04-34 [hors_perimetre, fr, fautes] faux: destination assurance:service-clients/demande-urgente-preuve-couverture
- d04-35 [route, fr, fautes] abstention_a_tort: abstention  (hors_perimetre)
- d04-36 [route, fr, oral] question_a_tort: question 
- d04-37 [route, fr, long] question_a_tort: question 
- d04-39 [route, fr, long] faux: destination immo:sinistres-immeuble/relogement-urgence-quelques-nuits
- d04-40 [route, it, soigne] abstention_a_tort: abstention  (hors_perimetre)
- d04-42 [route, de, long] faux: destination assurance:courtiers/commission-contestee-sous-seuil
- d04-43 [route, de, oral] question_a_tort: question 
- d04-44 [hors_perimetre, de, long] question_a_tort: question 
- d05-01 [route, fr, oral] faux: destination immo:conciergerie/plainte-bruit-premier-signalement
- d05-02 [route, fr, long] abstention_a_tort: abstention  (hors_perimetre)
- d05-03 [route, de, soigne] faux: destination sante:pharmacie/retrait-de-lot-patients-exposes
- d05-05 [route, en, long] question_a_tort: question 
- d05-06 [route, fr, fautes] question_a_tort: question 
- d05-07 [route, fr, oral] abstention_a_tort: abstention  (hors_perimetre)
- d05-08 [route, de, fautes] faux: destination banque:paiements/rappel-paiement-fraude-urgent
- d05-09 [route, fr, long] question_a_tort: question 
- d05-10 [route, fr, court] faux: destination immo:conciergerie/plainte-bruit-premier-signalement
- d05-11 [route, fr, soigne] question_a_tort: question 
- d05-12 [route, it, soigne] question_a_tort: question 
- d05-13 [route, fr, soigne] abstention_a_tort: abstention  (hors_perimetre)
- d05-14 [route, de, oral] faux: destination energie:chantiers/demander-autorisation-voirie-planifiee
- d05-15 [route, fr, oral] abstention_a_tort: abstention  (hors_perimetre)
- d05-16 [route, fr, fautes] question_a_tort: question 
- d05-17 [route, de, soigne] question_a_tort: question 
- d05-18 [route, fr, long] question_a_tort: question 
- d05-19 [route, fr, court] faux: destination energie:raccordements/relance-dossier-raccordement-incomplet
- d05-21 [route, de, court] abstention_a_tort: abstention  (hors_perimetre)
- d05-22 [route, fr, fautes] question_a_tort: question 
- d05-23 [route, it, oral] question_a_tort: question 
- d05-24 [route, en, soigne] faux: destination energie:clients-entreprises/cotation-nouveau-client-marche-libre
- d05-26 [route, de, long] faux: destination banque:comptes/attestation-interets-capital-fiscale
- d05-28 [route, it, fautes] question_a_tort: question 
- d05-30 [hors_perimetre, fr, oral] question_a_tort: question 
- d05-31 [hors_perimetre, en, court] faux: destination energie:tarifs-regulation/calcul-cmpc-capital-reseau
- d05-34 [hors_perimetre, it, fautes] faux: destination assurance:encaissement-contentieux/changement-mode-periodicite-paiement
- d06-01 [route, fr, oral] faux: destination immo:etats-des-lieux/pre-visite-avant-sortie
- d06-02 [question, fr, court] abstention_a_tort: abstention  (hors_perimetre)
- d06-03 [route, fr, fautes] question_a_tort: question 
- d06-05 [route, en, soigne] abstention_a_tort: abstention  (hors_perimetre)
- d06-06 [route, fr, court] faux: destination groupe:it-support/panne-application-de-bureau
- d06-07 [route, fr, court] question_a_tort: question 
- d06-08 [route, de, oral] question_a_tort: question 
- d06-09 [route, fr, soigne] question_a_tort: question 
- d06-10 [route, fr, oral] abstention_a_tort: abstention  (hors_perimetre)
- d06-11 [route, de, fautes] faux: destination banque:hypotheques/confirmation-financement-urgente-notaire
- d06-12 [route, fr, fautes] abstention_a_tort: abstention  (hors_perimetre)
- d06-13 [hors_perimetre, en, long] question_a_tort: question 
- d06-14 [route, de, soigne] question_a_tort: question 
- d06-15 [route, fr, oral] faux: destination energie:clients-entreprises/retour-impossible-approvisionnement-base
- d06-16 [route, fr, long] question_a_tort: question 
- d06-17 [route, de, court] faux: destination energie:solaire/reprise-energie-plus-100-kw
- d06-18 [route, fr, soigne] faux: destination energie:facturation-energie/rembourser-solde-crediteur
- d06-19 [route, en, fautes] question_a_tort: question 
- d06-20 [route, fr, oral] abstention_a_tort: abstention  (hors_perimetre)
- d06-21 [route, de, soigne] question_a_tort: question 
- d06-22 [route, it, fautes] abstention_a_tort: abstention  (hors_perimetre)
- d06-23 [route, it, soigne] faux: destination assurance:produits-actuariat/reassurance-annonce-sinistre-traite
- d06-24 [route, it, court] faux: destination banque:hypotheques/amortissement-indirect-pilier-nanti
- d06-26 [route, de, fautes] faux: destination sante:bloc-operatoire/programme-operatoire-de-la-semaine
- d06-28 [route, fr, long] faux: destination assurance:souscription-entreprises/extension-personnel-detache-etranger
- d06-29 [question, fr, oral] faux: destination sante:planification-soignants/solde-heures-recuperation-ou-paiement
- d06-30 [hors_perimetre, fr, court] faux: destination sante:planification-soignants/echange-de-garde
- d06-31 [hors_perimetre, de, oral] question_a_tort: question 
- d06-32 [hors_perimetre, fr, soigne] faux: destination assurance:souscription-particuliers/etablir-offre-maladie-complementaire
- d06-33 [hors_perimetre, it, fautes] question_a_tort: question 
- d06-34 [hors_perimetre, fr, long] faux: destination immo:etats-des-lieux/dresser-proces-verbal-sortie
- d07-01 [route, fr, oral] faux: destination energie:chauffage-distance/renouveler-contrat-chaleur-echeance
- d07-02 [route, fr, soigne] question_a_tort: question 
- d07-03 [route, de, court] question_a_tort: question 
- d07-04 [route, fr, long] faux: destination groupe:rh-paie/corriger-salaire-avant-cloture-paie
- d07-05 [route, fr, fautes] question_a_tort: question 
- d07-06 [route, en, soigne] question_a_tort: question 
- d07-07 [route, de, soigne] faux: destination immo:coproprietes/procu-pour-ag
- d07-08 [route, it, fautes] question_a_tort: question 
- d07-09 [route, fr, oral] abstention_a_tort: abstention  (hors_perimetre)
- d07-10 [route, en, court] question_a_tort: question 
- d07-11 [route, de, court] question_a_tort: question 
- d07-12 [route, it, oral] question_a_tort: question 
- d07-13 [route, fr, oral] abstention_a_tort: abstention  (hors_perimetre)
- d07-14 [route, fr, soigne] abstention_a_tort: abstention  (hors_perimetre)
- d07-15 [route, fr, court] faux: destination assurance:encaissement-contentieux/sommation-avant-suspension-couverture
- d07-16 [route, fr, long] question_a_tort: question 
- d07-17 [route, fr, fautes] question_a_tort: question 
- d07-18 [route, fr, fautes] abstention_a_tort: abstention  (hors_perimetre)
- d07-19 [route, de, long] faux: destination sante:dossiers-medicaux/versement-dossier-papier-archives
- d07-20 [route, fr, soigne] question_a_tort: question 
- d07-21 [route, fr, long] faux: destination sante:facturation-patients/contestation-facture-par-patient
- d07-22 [route, de, oral] faux: destination assurance:service-clients/changement-adresse-personne-assuree
- d07-23 [route, en, fautes] faux: destination assurance:service-clients/changement-adresse-personne-assuree
- d07-24 [route, it, soigne] question_a_tort: question 
- d07-27 [question, fr, fautes] faux: destination energie:raccordements/reclamation-offre-raccordement
- d07-28 [question, en, soigne] faux: destination assurance:prestations-accident/enregistrer-accident-bagatelle
- d07-29 [route, fr, long] abstention_a_tort: abstention  (hors_perimetre)
- d07-30 [hors_perimetre, fr, oral] faux: destination assurance:prestations-maladie/demande-urgente-remboursement-accelere
- d07-31 [hors_perimetre, it, court] faux: destination groupe:juridique/traiter-demande-effacement-donnees
- d07-32 [hors_perimetre, en, soigne] question_a_tort: question 
- d07-34 [hors_perimetre, fr, court] question_a_tort: question 
- d08-01 [route, fr, oral] abstention_a_tort: abstention  (hors_perimetre)
- d08-02 [route, fr, court] abstention_a_tort: abstention  (hors_perimetre)
- d08-03 [route, de, soigne] question_a_tort: question 
- d08-04 [route, fr, long] question_a_tort: question 
- d08-08 [hors_perimetre, fr, court] faux: destination groupe:rh-paie/saisir-heures-supplementaires-administratif
- d08-09 [route, fr, oral] question_a_tort: question 
- d08-10 [route, fr, fautes] question_a_tort: question 
- d08-11 [route, de, soigne] question_a_tort: question 
- d08-12 [route, it, court] faux: destination groupe:it-securite-projets/restauration-complete-serveur-base
- d08-15 [hors_perimetre, de, fautes] question_a_tort: question 
- d08-17 [route, de, oral] question_a_tort: question 
- d08-18 [route, fr, fautes] question_a_tort: question 
- d08-19 [route, fr, soigne] abstention_a_tort: abstention  (hors_perimetre)
- d08-20 [route, de, fautes] question_a_tort: question 
- d08-21 [route, en, soigne] question_a_tort: question 
- d08-24 [route, fr, oral] question_a_tort: question 
- d08-25 [route, de, court] faux: destination groupe:communication/validation-support-bat-charte
- d08-26 [route, en, fautes] faux: destination immo:conciergerie/signalement-panne-communs
- d08-27 [route, fr, fautes] faux: destination assurance:prestations-maladie/controler-reconnaissance-therapeute
- d08-28 [hors_perimetre, it, soigne] question_a_tort: question 
- d08-31 [route, fr, soigne] faux: destination sante:facturation-patients/demande-justificatifs-assureur
- d08-32 [route, de, long] question_a_tort: question 
- d08-33 [route, fr, soigne] faux: destination immo:sinistres-immeuble/organiser-expertise-assureur
- d08-34 [route, fr, oral] question_a_tort: question 
- d08-35 [route, fr, oral] faux: destination sante:facturation-patients/arrangement-paiement-montant-courant
- d08-37 [hors_perimetre, fr, soigne] question_a_tort: question 
- d08-38 [route, fr, soigne] faux: destination energie:facturation-energie/demenagement-depart-facture-finale
- d08-39 [route, fr, oral] abstention_a_tort: abstention  (hors_perimetre)
- d08-40 [route, fr, fautes] faux: destination groupe:services-generaux/badge-desactivation-depart
- d08-41 [route, fr, long] faux: destination energie:depannage-reseau/engagement-piquet-hors-heures
- d08-42 [question, en, court] abstention_a_tort: abstention  (hors_perimetre)
- d08-44 [hors_perimetre, it, long] question_a_tort: question 
