# Groupe Arvelin: les entités et leurs métiers

Organisation inventée pour un banc de mesure. Aucune personne, aucune société réelle.

Le Groupe Arvelin est une coopérative suisse romande fictive d'environ 6 000 personnes, présente aussi en Suisse
alémanique et au Tessin. Elle réunit six entités. Chaque entité a ses équipes, son vocabulaire et ses habitudes.
Les personnes qui y travaillent s'adressent à un assistant ouvert dans le dossier de leur entité. Certaines choses
se règlent dans l'entité, d'autres au centre de services du groupe, et la frontière n'est pas toujours connue de
la personne qui demande.

Langues de travail: français surtout, allemand (Berne, Zurich), italien (Lugano), anglais (informatique, clientèle
internationale).

## Entité `groupe`: Arvelin Services (centre de services partagés)

Sert les cinq autres entités et son propre personnel.

| Métier | Identifiant | Ce que fait l'équipe |
|---|---|---|
| Paie et administration du personnel | `rh-paie` | Salaires, certificats, absences, allocations, assurances sociales, entrées et départs, pour tout le groupe sauf les plannings et gardes du personnel soignant. |
| Recrutement et formation | `rh-developpement` | Ouverture de postes, annonces, entretiens, intégration, formation continue, entretiens annuels, mobilité interne. |
| Comptabilité et trésorerie du groupe | `finances` | Factures fournisseurs, notes de frais, clôtures, budgets, TVA, trésorerie, refacturation entre entités. |
| Achats | `achats` | Appels d'offres, contrats-cadres, commandes, fournisseurs, pour tout ce qui n'est pas médical ni technique de réseau. |
| Support informatique | `it-support` | Postes de travail, comptes et accès, téléphonie, imprimantes, pannes d'applications de bureau, matériel. |
| Projets et sécurité informatiques | `it-securite-projets` | Incidents de sécurité, sauvegardes, mises en production, demandes de développement, gestion des droits sensibles, continuité. |
| Juridique | `juridique` | Contrats, litiges, procurations, protection des données, propriété intellectuelle, droit du travail en appui des RH. |
| Conformité et risques du groupe | `conformite-risques` | Cadre de contrôle interne, conflits d'intérêts, cadeaux, alertes internes, cartographie des risques, audits. Ne traite pas la lutte contre le blanchiment de la banque. |
| Communication | `communication` | Communiqués, intranet, réseaux sociaux, événements internes, identité visuelle, gestion de crise médiatique. |
| Services généraux | `services-generaux` | Locaux du groupe, badges, salles, véhicules de service, courrier, déménagements internes, sécurité des bâtiments administratifs. |

## Entité `assurance`: Arvelin Assurances

Assurance maladie complémentaire, accident, ménage, responsabilité civile, véhicules, pour particuliers et entreprises.

| Métier | Identifiant | Ce que fait l'équipe |
|---|---|---|
| Souscription particuliers | `souscription-particuliers` | Offres, propositions, questionnaires de santé, acceptation, réserves, modifications de couverture des particuliers. |
| Souscription entreprises | `souscription-entreprises` | Contrats collectifs (perte de gain, accident, flotte de véhicules), appels d'offres de courtiers, renouvellements. |
| Prestations maladie | `prestations-maladie` | Remboursement des factures de soins, garanties de paiement, médecines complémentaires, séjours à l'étranger. |
| Prestations accident et perte de gain | `prestations-accident` | Déclarations d'accident, indemnités journalières, incapacités de travail, rentes, coordination avec les employeurs. |
| Sinistres choses et responsabilité civile | `sinistres-choses` | Dégâts d'eau, vols, bris de glace, incendies, collisions, dommages causés à des tiers, expertises. |
| Service à la clientèle | `service-clients` | Changements d'adresse, attestations, cartes d'assuré·e, résiliations, réclamations, accès au portail. |
| Primes, encaissement et contentieux | `encaissement-contentieux` | Factures de primes, plans de paiement, rappels, poursuites, remboursements de primes, subsides. |
| Courtiers et partenaires | `courtiers` | Conventions de courtage, commissions, mandats de gestion, litiges de portefeuille. |
| Produits et actuariat | `produits-actuariat` | Tarifs, conditions générales, provisions, statistiques de sinistralité, lancement et retrait de produits. |
| Médecin-conseil et gestion de cas | `medecin-conseil` | Avis médicaux, levée du secret, réinsertion, cas complexes, expertises médicales, fraude médicale. |

## Entité `banque`: Banque Arvelin

Banque de détail et de PME.

| Métier | Identifiant | Ce que fait l'équipe |
|---|---|---|
| Comptes et données de base | `comptes` | Ouverture, clôture, procurations, changements d'adresse et d'état civil, comptes de mineurs, attestations. |
| Cartes | `cartes` | Commande, blocage, codes, limites, opérations contestées, cartes d'entreprise. |
| Paiements | `paiements` | Ordres permanents, virements à l'étranger, paiements rejetés ou retournés, prélèvements, recherches de fonds. |
| Crédits hypothécaires | `hypotheques` | Demandes, tenue des charges, renouvellements de taux, amortissements, crédits de construction, cédules. |
| Crédits aux entreprises et aux particuliers | `credits` | Limites en compte courant, leasing, crédits privés, cautionnements, dossiers en difficulté, restructurations. |
| Placements | `placements` | Profil d'investissement, mandats, ordres de bourse, dépôts-titres, opérations sur titres, relevés fiscaux. |
| Prévoyance | `prevoyance` | Troisième pilier, libre passage, retraits anticipés pour le logement, rachats, versements à la retraite. |
| Conformité bancaire | `conformite-bancaire` | Lutte contre le blanchiment, personnes politiquement exposées, sanctions, clarifications de transactions, obligations fiscales étrangères. |
| Guichets et caisse | `guichets` | Retraits et versements d'espèces, change, coffres-forts, automates, différences de caisse. |
| Successions et mesures de protection | `successions` | Décès de client·e, certificats d'héritiers, curatelles, mandats pour cause d'inaptitude, avoirs sans contact. |

## Entité `sante`: Cliniques Arvelin

Deux cliniques (Morges, Sion) et quatre centres ambulatoires.

| Métier | Identifiant | Ce que fait l'équipe |
|---|---|---|
| Admissions | `admissions` | Préadmission, entrée, garanties des assureurs, identité des patient·es, transferts, sorties administratives. |
| Facturation des patient·es | `facturation-patients` | Factures de séjour et ambulatoires, tarifs, rejets des assureurs, acomptes, contestations, patient·es étrangers. |
| Bloc opératoire | `bloc-operatoire` | Programme opératoire, urgences à intercaler, matériel et implants, annulations, traçabilité. |
| Soins infirmiers | `soins` | Transmissions, chutes, contentions, plans de soins, sorties, éducation thérapeutique, isolements. |
| Pharmacie | `pharmacie` | Commandes, stupéfiants, ruptures, préparations, retraits de lots, erreurs médicamenteuses. |
| Laboratoire et imagerie | `labo-imagerie` | Demandes d'examens, résultats critiques, examens externes, pannes d'appareils, radioprotection. |
| Planification du personnel soignant | `planification-soignants` | Plannings, gardes et piquets, remplacements au pied levé, heures supplémentaires et temps de repos du personnel soignant. Exception du groupe: ces sujets ne passent pas par la paie du groupe. |
| Qualité et sécurité des patient·es | `qualite` | Événements indésirables, plaintes de patient·es, audits, hygiène hospitalière, accréditations, vigilance des dispositifs. |
| Hôtellerie et logistique | `hotellerie-logistique` | Repas, linge, nettoyage, transports internes, stérilisation, déchets, stocks non médicaux. |
| Dossiers médicaux | `dossiers-medicaux` | Demandes de copie, archivage, rectifications, accès de tiers, codage médical, transmission aux médecins traitants. |

## Entité `immo`: Arvelin Immobilier

Gérance d'immeubles locatifs et de copropriétés, pour le groupe et pour des propriétaires tiers.

| Métier | Identifiant | Ce que fait l'équipe |
|---|---|---|
| Location | `location` | Candidatures, baux, garanties de loyer, sous-location, transferts de bail, résiliations, colocations. |
| États des lieux | `etats-des-lieux` | Entrées, sorties, constats, répartition des dégâts, remise des clés, décomptes de sortie. |
| Charges et loyers | `charges-loyers` | Décomptes de chauffage et de frais accessoires, hausses et baisses de loyer, contestations, indexations. |
| Entretien et travaux | `entretien-travaux` | Pannes, réparations, devis d'entreprises, rénovations, contrats d'entretien, amiante, suivi de chantier. |
| Sinistres d'immeuble | `sinistres-immeuble` | Dégâts d'eau, incendies, bris, déclarations à l'assurance du bâtiment, relogement, recours contre les responsables. |
| Copropriétés | `coproprietes` | Assemblées, procès-verbaux, fonds de rénovation, répartition des charges, conflits entre copropriétaires. |
| Contentieux locatif | `contentieux-locatif` | Loyers impayés, mises en demeure, résiliations pour défaut de paiement, conciliations, expulsions. |
| Mise en location et commercialisation | `commercialisation` | Annonces, visites, fixation du loyer de relocation, vacants, dossiers de vente. |
| Comptabilité des propriétaires | `comptabilite-proprietaires` | Décomptes de gérance, versements aux propriétaires, budgets d'immeuble, honoraires, factures d'immeuble. |
| Conciergerie et voisinage | `conciergerie` | Concierges, nuisances, règles de maison, buanderies, places de parc, déchets, sécurité des communs. |

## Entité `energie`: Arvelin Énergies

Distribution d'électricité et de gaz, chauffage à distance, installations solaires.

| Métier | Identifiant | Ce que fait l'équipe |
|---|---|---|
| Raccordements | `raccordements` | Nouveaux raccordements, augmentations de puissance, raccordements provisoires de chantier, suppressions. |
| Facturation de l'énergie | `facturation-energie` | Factures, acomptes, estimations, corrections, déménagements de client·es, contestations, changements de titulaire. |
| Comptage | `comptage` | Relevés, compteurs défectueux, remplacements, compteurs intelligents, contrôles d'étalonnage, accès refusés. |
| Dépannage du réseau | `depannage-reseau` | Coupures, odeurs de gaz, lignes endommagées, piquet, interruptions planifiées, information des client·es touchés. |
| Solaire et autoconsommation | `solaire` | Annonces d'installation, reprise de l'énergie injectée, regroupements de consommation, subventions, mises en service. |
| Chauffage à distance | `chauffage-distance` | Contrats de chaleur, sous-stations, pannes de chauffage, décomptes de chaleur, extensions de réseau. |
| Clientèle entreprises | `clients-entreprises` | Contrats de fourniture négociés, marché libre, profils de charge, offres multi-sites, garanties d'origine. |
| Tarifs et régulation | `tarifs-regulation` | Publication des tarifs, rapports au régulateur, comptabilité analytique du réseau, réclamations tarifaires. |
| Chantiers et génie civil | `chantiers` | Fouilles, autorisations de voirie, coordination avec les communes, plans de réseau, dégâts aux conduites par des tiers. |
| Recouvrement et coupures | `recouvrement-coupures` | Rappels, arrangements de paiement, compteurs à prépaiement, coupures pour impayés, rétablissements. |
