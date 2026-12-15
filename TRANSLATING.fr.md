# Traduire BASE

*English version: [TRANSLATING.md](TRANSLATING.md)*

BASE se traduit à deux endroits: les pages de ce dépôt, et les mots qu'impriment le programme et BASE Studio. Chacun a sa règle, et `npm run test:docs` ou le programme lui-même signale une traduction restée en retard sur sa source.

## Les pages du dépôt

**Paires anglais et français.** Les pages publiques existent en anglais et en français: `README.md` et `README.fr.md` et les autres pages à la racine, `docs/<name>.md` et `docs/fr/<nom>.md` dans la documentation, `docs/public/press.md` et `docs/public/presse.md`, `CHANGELOG.md` et `CHANGELOG.fr.md`, `examples/README.md` et `examples/README.fr.md`. Quelques pages ont une seule langue: `RELEASING.md`, `AGENTS.md` et `CLAUDE.md` sont en anglais; `docs/mechanisms.md`, `docs/simulations.md` et `contrib/README.md` sont en anglais (le portail hors ligne a une version française); `docs/public/assets/README.md` réunit les deux langues. Une page et sa paire disent la même chose, donc un changement touche les deux. `npm run test:docs` vérifie que chaque paire qu'il liste existe.

**Pages dont le texte français fait foi.** Le texte français de `MANIFESTO`, `GOVERNANCE` et `LICENSING` fait foi, comme le disent leurs pages anglaises. `MANIFESTO.fr.md` est traduit dans `MANIFESTO.md`, `MANIFESTO.de.md` et `MANIFESTO.it.md`, `GOVERNANCE.fr.md` dans `GOVERNANCE.md`, et `LICENSING.fr.md` dans `LICENSING.md`. Chacune de ces cinq traductions porte un marqueur, le SHA-1 de blob git du fichier français qu'elle suit:

```text
<!-- fr-synced: ef6b7c4b9d21f34d0898f628e68c434bf70b3274 -->
```

Après un changement du fichier français, reportez le changement dans chaque traduction, puis écrivez la nouvelle valeur dans chaque marqueur:

```bash
git hash-object MANIFESTO.fr.md
```

`npm run test:docs` échoue tant qu'un marqueur diffère du fichier français sur le disque.

**Termes.** [docs/fr/glossaire.md](docs/fr/glossaire.md) et [docs/glossary.md](docs/glossary.md) donnent, pour chaque notion, son mot français et son mot anglais. Employez ces mots, pour qu'une page et sa paire nomment les choses de la même façon. Les jetons du format se lisent en anglais, en français, en allemand et en italien (`## Rules`, `Use when:`, `Table:` et le reste des «Jetons anglais fixes du format» du glossaire): une page garde la forme du dossier qu'elle montre, et les mots qui n'ont qu'une forme restent en anglais, comme les commandes, les chemins, les options et les codes des constats et des refus.

**Typographie et style**, hors du code:

- aucun tiret cadratin ni demi-cadratin dans une page Markdown;
- aucune espace insécable nulle part (U+00A0, U+202F);
- dans une page française, aucune espace avant `;`, `:`, `!`, `?` ou `»`, aucune après `«`, et une espace avant `%` (`50 %`);
- dans une page française, aucune des tournures proscrites que liste `AGENTS.md` (contrastes rhétoriques comme «X, pas Y» ou «plutôt que», triades rhétoriques, relances creuses), et une formulation épicène pour les rôles.

`npm run test:docs` vérifie les tirets, les espaces autour de la ponctuation française, l'espace avant `%` et une espace insécable à côté d'une ponctuation. Le reste se vérifie en relecture.

## Un mot par notion

L'interface nomme chaque notion d'un seul mot dans chaque langue: Studio et ses messages, le panneau du Compagnon, le portail des mécanismes, les fiches de proposition et de décision. Le registre ci-dessous donne ce mot. Un libellé, une indication, un message ou une fiche l'emploie sous la forme que demande sa phrase (pluriel, temps, accord), et n'emploie aucun mot des deux colonnes «Pas en»: un tel mot nomme la notion autrement, ou appartient à une autre notion.

- Une notion que le glossaire nomme aussi porte le même mot dans les deux. Là où Studio et le glossaire différaient, le registre garde le mot le plus clair pour une personne qui débute, et le glossaire le suit.
- Une phrase qui envoie la personne vers un écran ou un bouton le nomme par son libellé, mot pour mot: l'écran Modifications, le bouton «Corriger...».
- Un jeton du format reste en anglais dans toutes les langues, et l'interface lui donne un libellé dans la langue de la page: le libellé de `Use when:` est «Quand l'ouvrir».
- Une notion nouvelle reçoit sa ligne dans ce registre, dans les deux pages, avant que ses messages s'écrivent.

Le registre existe aussi comme données: `ui/studio/terms.tsv` tient une ligne par notion, avec les clés des messages de Studio qui doivent dire son terme. `node test/test-studio-units.mjs` confronte à ce fichier les quatre tables de messages de Studio (anglais, français, allemand, italien) et les tableaux de cette page et de sa version anglaise, et nomme chaque ligne qui diverge. Un bout de code (`Use when:`) est un jeton du format et n'est pas lu.

### Écrans

| Anglais | Français | Pas en anglais | Pas en français |
|---|---|---|---|
| Folder | Dossier |  |  |
| Thing | Objet |  |  |
| Try | Essayer |  |  |
| Runs | Exécutions |  |  |
| Changes | Modifications | on Change, of Change | dans Modifier, de Modifier |
| Docs | Docs |  |  |

### Ce que contient un dossier

| Anglais | Français | Pas en anglais | Pas en français |
|---|---|---|---|
| part | partie |  |  |
| face of a part | présentation de la partie |  |  |
| way of working | façon de travailler | Way found, Way opened | Façon trouvée, Façon ouverte |
| know-how | savoir-faire |  |  |
| rule | règle |  |  |
| information | information |  |  |
| checked table | tableau vérifié | verified table, verified tables, verified decision table | table, tables |
| tool | outil |  |  |
| input | entrée |  |  |
| record | relevé |  | enregistrement, enregistrements |
| passage | passage |  |  |
| example | exemple |  |  |
| row | ligne |  |  |
| file | fichier |  |  |
| index page | page d'index |  |  |
| package | paquet |  |  |
| kind | sorte |  |  |
| thing | objet | this entry, No entries | cette fiche, aucune entrée dans cette vue |

### Noms et preuves

| Anglais | Français | Pas en anglais | Pas en français |
|---|---|---|---|
| address | adresse | the address it printed, in the address | l'adresse affichée, dans l'adresse, adresse du dépôt |
| URL | URL |  |  |
| fingerprint | empreinte | digest, digests, hash | condensé, condensés |
| witness | témoin | confirmation code | code de confirmation |
| revision | révision | commit, commits | commit, commits, version enregistrée |
| grant | autorisation |  |  |
| allowance | autorisation |  |  |
| permission | droit | the right to |  |
| declared effect | effet déclaré |  |  |

### Lire et vérifier un dossier

| Anglais | Français | Pas en anglais | Pas en français |
|---|---|---|---|
| finding | constat |  |  |
| to repair | à réparer |  |  |
| note | remarque |  |  |
| refusal | refus |  |  |
| delivered | livrée |  |  |
| delivered from beside | livrée d'à côté |  |  |
| replaced | remplacée |  |  |
| scope | portée |  |  |
| reach | étendue |  |  |
| session | session |  |  |
| walk | parcourir |  |  |
| check | vérifier |  |  |
| search | chercher |  | rechercher |
| link | lien | reference, references, citation, citations | référence, références, renvoi, renvois, citation, citations |
| due date | échéance |  |  |
| open work | travaux ouverts |  |  |
| when to open it | quand l'ouvrir |  |  |

### Essayer avec un modèle

| Anglais | Français | Pas en anglais | Pas en français |
|---|---|---|---|
| model | modèle |  |  |
| assistant | assistant | with AI | avec l'IA |
| shape | façonner |  |  |
| prompt | invite |  |  |
| Co-thinker | Compagnon | companion | co-thinker |
| finding module | module de recherche | finder, search module |  |
| finding example | exemple de recherche |  |  |
| tool example | exemple d'outil |  |  |
| found | trouvé |  |  |
| not found | non trouvé |  |  |
| passed | réussi |  |  |
| failed | échoué |  |  |
| not run | non exécuté | execute, executed, executes, executing |  |
| run | exécution |  |  |
| run | exécuter |  |  |
| play | jouer |  |  |
| request | demande |  |  |
| case | cas |  |  |
| trial | essai |  |  |
| subject | sujet |  |  |
| command | commande | CLI command |  |

### Modifier le dossier

| Anglais | Français | Pas en anglais | Pas en français |
|---|---|---|---|
| change | changement |  |  |
| edit | modification | drafts, drafted, batch | préparée, préparées, préparé, préparer, lot |
| edit | modifier |  |  |
| keep | garder | stage | conservée, conservées, prépare la modification |
| discard | écarter | Remove the edit, removes the following, removes the {n} edits | retire la modification, retire les modifications, retire les {n} modifications, Retirez plutôt |
| remove | retirer |  |  |
| write | écrire | save, saved | enregistrer comme |
| preview | aperçu |  |  |
| review | relire |  | valider, examiner et accepter |
| confirm | confirmer |  |  |
| cancel | annuler |  |  |
| difference | différence |  | écart, écarts |
| compare | comparer |  |  |
| hunk | bloc |  |  |
| start | démarrer |  |  |
| renew | renouveler |  |  |
| accept this version | accepter cette version | pin | épingler |
| bring in | apporter | fetch | import |
| update pages | mettre à jour les pages | rebuild |  |
| feedback | retour |  |  |
| exported view | vue exportée |  |  |
| read-only | lecture seule |  |  |

### Fiches et portail

| Anglais | Français | Pas en anglais | Pas en français |
|---|---|---|---|
| proposal sheet | fiche de proposition | proposition |  |
| decision sheet | fiche de décision |  |  |
| recommendation | recommandation |  |  |
| accept the recommendations | accepter les recommandations | accept all | tout accepter |
| not answered | sans réponse |  |  |
| door | porte |  |  |
| mechanism | mécanisme |  |  |
| simulation | simulation |  |  |
| persona | profil |  |  |
| tier | palier |  |  |
| lane | voie |  |  |

### Allemand et italien

Studio et le programme parlent aussi allemand et italien. Chaque notion a un mot allemand et un mot italien, pris dans ce que disaient déjà les tables, les noyaux et les fiches en allemand et en italien, sans vocabulaire nouveau; là où aucun texte allemand ou italien ne nommait encore une notion (la fiche de décision, le portail et ses simulations), le mot suit l'anglais et le français. Ces termes attendent la relecture d'une personne de langue maternelle pour chaque langue; d'ici là, ils tiennent les tables ensemble et ne jugent pas les mots. Les phrases allemandes et italiennes des réglages de harnais (les lignes `setting <capability> <level>`, `remark harness setting <cause>` et `hint connect settings ...` de `data/messages-de.tsv` et `data/messages-it.tsv`) sont des ébauches au même titre, en attente de cette relecture. Deux paires de notions partagent un mot allemand, à trancher dans cette relecture: bloc et passage (Abschnitt), relire et vérifier (prüfen).

| Anglais | Allemand | Italien | Pas en allemand | Pas en italien |
|---|---|---|---|---|
| Folder | Ordner | Cartella |  |  |
| Thing | Element | Elemento |  |  |
| Try | Ausprobieren | Prova |  |  |
| Runs | Läufe | Esecuzioni |  |  |
| Changes | Änderungen | Modifiche |  |  |
| Docs | Docs | Documenti |  |  |
| part | Teil | parte |  |  |
| face of a part | Beschreibung des Teils | presentazione della parte |  |  |
| way of working | Arbeitsweise | modo di lavorare |  |  |
| know-how | Know-how | know-how |  |  |
| rule | Regel | regola |  |  |
| information | Information | informazione |  |  |
| checked table | geprüfte Tabelle | tabella verificata |  |  |
| tool | Werkzeug | strumento |  |  |
| record | Nachweis | registro |  |  |
| passage | Abschnitt | passo |  |  |
| example | Beispiel | esempio |  |  |
| row | Zeile | riga |  |  |
| file | Datei | file |  |  |
| index page | Indexseite | pagina di indice |  |  |
| package | Paket | pacchetto |  |  |
| kind | Art | tipo |  |  |
| thing | Element | elemento |  |  |
| address | Adresse | indirizzo |  |  |
| URL | URL | URL |  |  |
| fingerprint | Fingerabdruck | impronta | Digest, Hash | digest, hash |
| witness | Zeuge | testimone | Bestätigungscode | codice di conferma |
| grant | Freigabe | concessione |  |  |
| allowance | Erlaubnis | autorizzazione |  |  |
| permission | Berechtigung | permesso |  |  |
| declared effect | deklarierte Wirkung | effetto dichiarato |  |  |
| finding | Befund | riscontro |  |  |
| to repair | zu beheben | da riparare |  |  |
| note | Hinweis | nota |  |  |
| refusal | Ablehnung | rifiuto |  |  |
| delivered | geliefert | consegnata |  |  |
| delivered from beside | von nebenan geliefert | consegnata da accanto |  |  |
| replaced | ersetzt | sostituita |  |  |
| scope | Geltungsbereich | ambito |  |  |
| reach | Reichweite | portata |  |  |
| session | Sitzung | sessione |  |  |
| model | Modell | modello |  |  |
| assistant | Assistent | assistente |  |  |
| shape | gestalten | modellare |  |  |
| Co-thinker | Co-thinker | Co-thinker |  |  |
| finding module | Suchmodul | modulo di ricerca |  |  |
| finding example | Suchbeispiel | esempio di ricerca |  |  |
| tool example | Werkzeugbeispiel | esempio di strumento |  |  |
| found | gefunden | trovato |  |  |
| not found | nicht gefunden | non trovato |  |  |
| passed | bestanden | superato |  |  |
| failed | fehlgeschlagen | fallito |  |  |
| not run | nicht ausgeführt | non eseguito |  |  |
| run | Lauf | esecuzione |  |  |
| run | ausführen | eseguire |  |  |
| play | durchspielen | svolgere |  |  |
| request | Anfrage | richiesta |  |  |
| case | Fall | caso |  |  |
| trial | Versuch | prova |  |  |
| revision | Revision | revisione | Commit, Commits | commit |
| difference | Unterschied | differenza |  |  |
| compare | vergleichen | confrontare |  |  |
| change | Änderung | cambiamento |  |  |
| edit | Bearbeitung | modifica |  |  |
| edit | bearbeiten | modificare |  |  |
| keep | behalten | conservare |  |  |
| discard | verwerfen | scartare |  |  |
| remove | entfernen | rimuovere |  |  |
| write | schreiben | scrivere |  |  |
| preview | Vorschau | anteprima |  |  |
| review | prüfen | rivedere |  |  |
| confirm | bestätigen | confermare |  |  |
| cancel | abbrechen | annullare |  |  |
| link | Link | collegamento |  |  |
| start | starten | avviare |  |  |
| renew | erneuern | rinnovare |  |  |
| accept this version | diese Version akzeptieren | accettare questa versione |  |  |
| bring in | hereinholen | importare |  |  |
| update pages | Seiten aktualisieren | aggiornare le pagine |  |  |
| feedback | Rückmeldung | segnalazione |  |  |
| due date | Fälligkeitsdatum | scadenza |  |  |
| open work | offene Aufgaben | lavori aperti |  |  |
| search | suchen | cercare |  |  |
| walk | durchgehen | percorrere |  |  |
| check | prüfen | verificare |  |  |
| input | Eingabe | ingresso |  |  |
| command | Befehl | comando |  |  |
| prompt | Prompt | prompt |  |  |
| exported view | exportierte Ansicht | vista esportata |  |  |
| read-only | schreibgeschützt | sola lettura |  |  |
| when to open it | wann öffnen | quando aprirlo |  |  |
| subject | Gegenstand | soggetto |  |  |
| hunk | Abschnitt | blocco |  |  |
| proposal sheet | Vorschlagsdatei | scheda di proposta |  |  |
| decision sheet | Entscheidungsdatei | scheda di decisione |  |  |
| recommendation | Empfehlung | raccomandazione |  |  |
| accept the recommendations | Empfehlungen annehmen | accettare le raccomandazioni |  |  |
| not answered | nicht beantwortet | senza risposta |  |  |
| door | Tür | porta |  |  |
| mechanism | Mechanismus | meccanismo |  |  |
| simulation | Simulation | simulazione |  |  |
| persona | Profil | profilo |  |  |
| tier | Stufe | livello |  |  |
| lane | Weg | via |  |  |

### Choix à connaître

- **Garder, écarter, retirer.** Une modification est gardée dans Modifications, et écartée de Modifications avant d'être écrite. Retirer nomme ce qu'une modification écrite enlève d'un fichier. Préparer, lot et brouillon ne servent pas.
- **Écrire.** Écrire pose les modifications gardées sur le disque, après l'aperçu et la confirmation. Un état du dossier enregistré dans Git est une révision.
- **Lien.** Un lien Markdown d'un texte vers un autre est un lien, même quand il ne mène nulle part (E302). Une règle qui lie un tableau le cite.
- **Constat et recherche.** En anglais, finding seul nomme ce que check signale. La recherche d'une façon de travailler apparaît seulement dans «module de recherche» et «exemple de recherche», et un exemple de recherche est trouvé ou non trouvé.
- **Tableau vérifié.** En anglais, l'adjectif suit la commande check (checked). Le français dit tableau, jamais table.
- **Relevé et présentation.** Les mots de Studio, relevé et présentation de la partie, restent; les mots enregistrement et face du glossaire les suivent.
- **Portée et étendue.** La portée nomme les lignes de portée d'une règle. Les parties où une règle est livrée forment son étendue.
- **Assistant et Compagnon.** L'assistant est l'IA que la personne emploie hors de Studio, et «Façonner avec votre assistant» copie une invite pour lui. Le Compagnon (Co-thinker en anglais) est un modèle branché sur Studio, dans un tiroir qui propose des modifications et ne peut pas écrire.

## Les mots du programme et du Studio

Le programme imprime ses messages à partir d'une table par langue, `messages-<tag>.tsv` (`specs/program.md`, section 7.4): les messages des constats et du programme, les phrases simples des lignes d'état et les phrases des lignes `next:`. Une table est un fichier texte: une ligne par code, le code, une tabulation, le message. Le programme fournit l'anglais, le français, l'allemand et l'italien. Une langue se compose de trois sortes de fichiers, et chacune peut s'ajouter seule:

| Quoi | Fichier | Sans lui |
|---|---|---|
| les messages des constats et du programme | `messages-<tag>.tsv` | imprimés en anglais, avec ` [en]` |
| les mots du Studio | `messages-studio.<tag>.tsv` | le Studio s'affiche en anglais |
| le noyau | `kernel.<variant>.<tag>.md` (section 8.4) | un nouveau dossier commence par le noyau anglais |

**Une table pour votre propre usage.** Écrivez une table qui contient les codes que vous traduisez, nommez-la sous `messages` dans un fichier de configuration placé hors du dossier, et appelez le programme avec `--lang`:

```bash
node dist/base.mjs data messages-en.tsv > messages-en.tsv   # la source anglaise
node dist/base.mjs -C <dossier> --config /chemin/config.json --lang de check
```

avec `{"messages": {"de": "/chemin/messages.de.tsv"}}` dans `config.json`. Les règles de la table:

- sa première ligne est `# source sha256:<empreinte> <nom>` pour chaque table anglaise dont elle contient des codes; `node dist/base.mjs data` imprime l'empreinte de chacune;
- chaque message garde les emplacements du message anglais (`{name}`);
- un code qui lui manque s'imprime en anglais, suivi de ` [en]`.

`node dist/base.mjs version` liste chaque table en usage, avec `current` ou `stale`. Une table devient `stale` quand la table anglaise qu'elle nomme change: traduisez les lignes changées et écrivez la nouvelle empreinte. Une table inutilisable est refusée (R07 `no messages`) avec le numéro de sa première ligne fautive. Les lignes dont le code commence par `S.` traduisent le Studio de la même façon, et `base serve --http` ajoute la langue à son sélecteur de langue.

**Les messages français du programme.** La source est `data/messages-fr.tsv`. Sa première ligne est `# source sha256:<empreinte de data/messages-en.tsv> messages-en.tsv`. La table anglaise tient le registre des clés: une clé ajoutée là demande sa ligne française avec les mêmes emplacements, et un message anglais changé demande sa ligne française changée et la nouvelle empreinte. `node scripts/extract-data.mjs --check` échoue tant que les deux ne sont pas faits et nomme chaque clé: une publication ne livre jamais une table française en retard.

**Le Studio français de ce dépôt.** La source est `ui/studio/messages-studio.fr.tsv`. Sa première ligne est `# source sha256:<empreinte de ui/studio/messages-studio.en.tsv>`. Après un changement de la table anglaise, traduisez les lignes changées et écrivez la nouvelle empreinte: `npm run test:studio` échoue tant que les deux ne sont pas faits, et `npm run build` refuse une clé que l'une des tables a et que l'autre n'a pas, ou dont les emplacements ou les passages en code diffèrent de l'anglais. La construction écrit les copies de `data/`; ne les modifiez jamais.

**Passages en code et registre de relecture.** Chaque clé traduite de `data/messages-*.tsv` et de `ui/studio/messages-studio.*.tsv` garde les passages en code exacts de l'anglais, octet pour octet et en même nombre (`ui/studio/build.mjs` et `test/cases/languages.mjs` refusent tout écart). Le fichier `docs/reviews/translations.tsv` tient une ligne par table traduite livrée avec son empreinte `sha256` actuelle et son état de relecture (`reviewed` en nommant un fichier sous `docs/reviews/` qui nomme cette empreinte, ou `awaiting-native-review` avec `pending-native-review`); `npm run test:docs` refuse toute table livrée dont l'empreinte actuelle manque, et toute ligne `reviewed` dont le fichier de relecture ne nomme pas l'empreinte: une table changée depuis sa relecture est relue, ou marquée `awaiting-native-review`.

**Une langue dans une publication.** Une publication livre une table seulement si elle contient chaque code de sa table anglaise et qu'elle est à jour au tag, et un noyau traduit seulement s'il est à jour. Cette publication livre l'anglais, le français, l'allemand et l'italien pour les constats et les messages du programme, pour les noyaux (chaque noyau traduit portant la mention `not measured`), pour les textes d'aide et pour le Studio. Ajouter une langue à une publication ajoute des fichiers de données du programme (section 10.1 de `specs/program.md`): ouvrez une issue avant de commencer, pour que la spécification, la suite et la construction changent avec elle.

Voir [CONTRIBUTING.fr.md](CONTRIBUTING.fr.md) pour proposer le changement.
