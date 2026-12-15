# Translating BASE

*Version française: [TRANSLATING.fr.md](TRANSLATING.fr.md)*

BASE is translated in two places: the pages of this repository, and the words that the program and BASE Studio print. Each has its own rule, and `npm run test:docs` or the program itself tells when a translation has fallen behind its source.

## The pages of the repository

**English and French pairs.** The public pages exist in English and in French: `README.md` and `README.fr.md` and the other pages at the root, `docs/<name>.md` and `docs/fr/<nom>.md` in the documentation, `docs/public/press.md` and `docs/public/presse.md`, `CHANGELOG.md` and `CHANGELOG.fr.md`, `examples/README.md` and `examples/README.fr.md`. A few pages have one language: `RELEASING.md`, `AGENTS.md` and `CLAUDE.md` are in English; `docs/mechanisms.md`, `docs/simulations.md` and `contrib/README.md` are in English (the offline portal has a French version); `docs/public/assets/README.md` holds both languages. A page and its pair say the same thing, so one change touches both. `npm run test:docs` checks that each pair it lists exists.

**Pages whose French text is authoritative.** The French text of `MANIFESTO`, `GOVERNANCE` and `LICENSING` is authoritative, as their English pages say. `MANIFESTO.fr.md` is translated into `MANIFESTO.md`, `MANIFESTO.de.md` and `MANIFESTO.it.md`, `GOVERNANCE.fr.md` into `GOVERNANCE.md`, and `LICENSING.fr.md` into `LICENSING.md`. Each of these five translations holds one marker, the git blob SHA-1 of the French file it follows:

```text
<!-- fr-synced: ef6b7c4b9d21f34d0898f628e68c434bf70b3274 -->
```

After a change to the French file, carry the change into each translation, then write the new value in each marker:

```bash
git hash-object MANIFESTO.fr.md
```

`npm run test:docs` fails while a marker differs from the French file on disk.

**Terms.** [docs/glossary.md](docs/glossary.md) and [docs/fr/glossaire.md](docs/fr/glossaire.md) give, for each concept, its English word and its French word. Use those words, so that a page and its pair name things the same way. The tokens of the format are read in English, French, German and Italian (`## Rules`, `Use when:`, `Table:`, and the rest of "Fixed format tokens" in the glossary): a page keeps the form of the folder it shows, and the words that have one form only stay in English, as do commands, paths, options, and the codes of findings and refusals.

**Typography and style**, outside code:

- no em dash or en dash in any Markdown page;
- no non-breaking space anywhere (U+00A0, U+202F);
- in a French page, no space before `;`, `:`, `!`, `?` or `»`, none after `«`, and one space before `%` (`50 %`);
- in a French page, none of the forbidden turns listed in `AGENTS.md` (contrasts «ce n'est pas X, c'est Y» or «plutôt que», rhetorical triads, hollow connectors), and epicene wording for roles.

`npm run test:docs` checks the dashes, the spaces around French punctuation, the space before `%` and a non-breaking space next to punctuation. The rest is checked in review.

## One word per notion

The interface names each notion with one word in each language: Studio and its messages, the co-thinker panel, the portal of mechanisms, and the proposal and decision sheets. The register below gives that word. A label, a hint, a message or a sheet uses it in the form its sentence needs (plural, tense, agreement), and uses no word of the two "Not in" columns: such a word names the notion otherwise, or belongs to another notion.

- A notion that the glossary also names has the same word in both. Where Studio and the glossary differed, the register keeps the word that is clearer for a person who starts, and the glossary follows it.
- A sentence that sends the person to a screen or a button names it by its label, word for word: the Changes screen, the button "Correct...".
- A format token stays in English in every language, and the interface gives it a label in the language of the page: the label of `Use when:` is "When to open it".
- A new notion gets its line in this register, in both pages, before its messages are written.

The register is also data: `ui/studio/terms.tsv` holds one line per notion, with the Studio message keys that must say its term. `node test/test-studio-units.mjs` holds the four Studio message tables (English, French, German, Italian) and the tables of this page and of its French pair against that file, and names every line that disagrees. A code span (`Use when:`) is a token of the format and is not read.

### Screens

| English | French | Not in English | Not in French |
|---|---|---|---|
| Folder | Dossier |  |  |
| Thing | Objet |  |  |
| Try | Essayer |  |  |
| Runs | Exécutions |  |  |
| Changes | Modifications | on Change, of Change | dans Modifier, de Modifier |
| Docs | Docs |  |  |

### What a folder holds

| English | French | Not in English | Not in French |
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

### Names and proofs

| English | French | Not in English | Not in French |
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

### Reading and checking a folder

| English | French | Not in English | Not in French |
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

### Trying with a model

| English | French | Not in English | Not in French |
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

### Changing the folder

| English | French | Not in English | Not in French |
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

### Sheets and portal

| English | French | Not in English | Not in French |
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

### German and Italian

Studio and the program also speak German and Italian. Each notion has one German word and one Italian word, taken from what the German and Italian tables, kernels and sheets already said, with no new vocabulary; where no German or Italian text named a notion yet (the decision sheet, the portal and its simulations), the word follows the English and French ones. These terms await a review by a native speaker of each language; until then they hold the tables together and are not a judgement on the words. The German and Italian sentences of the harness settings (the rows `setting <capability> <level>`, `remark harness setting <cause>` and `hint connect settings ...` of `data/messages-de.tsv` and `data/messages-it.tsv`) are drafts of the same standing, awaiting that review. Two pairs of notions share a German word, to be settled in that review: hunk and passage (Abschnitt), review and check (prüfen).

| English | German | Italian | Not in German | Not in Italian |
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

### Choices worth knowing

- **Keep, discard, remove.** An edit is kept in Changes, and discarded from Changes before it is written. Remove names what a written edit takes out of a file. Draft, batch and stage are not used.
- **Write.** Writing puts the kept edits on disk, after the preview and the confirmation. Save is not used; a saved state of the folder in Git is a revision.
- **Link.** A Markdown link from one text to another is a link, also when it leads nowhere (E302). A rule that links a table cites it.
- **Finding.** Alone, the word names what check reports. The search for a way of working comes only in "finding module" and "finding example", and a finding example is found or not found.
- **Checked table.** The adjective follows the check command. French says tableau, never table.
- **Record and face in French.** Studio's words relevé and présentation de la partie stay; the glossary's enregistrement and face follow them.
- **Scope and reach in French.** Portée names the scope lines of a rule. Where a rule is delivered, part by part, is its étendue.
- **Assistant and co-thinker.** The assistant is the AI the person uses outside Studio, and "Shape with your assistant" copies a prompt for it. The co-thinker (Compagnon in French) is a model plugged into Studio, in a drawer that proposes edits and cannot write.

## The words of the program and of the Studio

The program prints its messages from one table per language, `messages-<tag>.tsv` (`specs/program.md`, section 7.4): the messages of findings and of the program, the plain sentences of state lines and the sentences of `next:` lines. A table is a text file: one line per code, the code, a tab, the message. The program ships English, French, German and Italian. A language is made of three kinds of file, and each can be added alone:

| What | File | Without it |
|---|---|---|
| the messages of findings and of the program | `messages-<tag>.tsv` | printed in English, with ` [en]` |
| the words of the Studio | `messages-studio.<tag>.tsv` | the Studio shows English |
| the kernel | `kernel.<variant>.<tag>.md` (section 8.4) | a new folder starts with the English kernel |

**A table for your own use.** Write one table that holds the codes you translate, name it under `messages` in a configuration file outside the folder, and call the program with `--lang`:

```bash
node dist/base.mjs data messages-en.tsv > messages-en.tsv   # the English source
node dist/base.mjs -C <folder> --config /path/config.json --lang de check
```

with `{"messages": {"de": "/path/messages.de.tsv"}}` in `config.json`. The rules of the table:

- its first line is `# source sha256:<digest> <name>` for each English table whose codes it holds; `node dist/base.mjs data` prints the digest of each;
- each message keeps the places of the English one (`{name}`);
- a code it lacks is printed in English, followed by ` [en]`.

`node dist/base.mjs version` lists every table in use, with `current` or `stale`. A table becomes stale when the English table it names changes: translate the changed lines and write the new digest. A table that cannot be used is refused (R07 `no messages`) with the number of its first faulty line. Lines whose code starts with `S.` translate the Studio the same way, and `base serve --http` adds the language to its language toggle.

**The French messages of the program.** The source is `data/messages-fr.tsv`. Its first line is `# source sha256:<digest of data/messages-en.tsv> messages-en.tsv`. The English table is the register of the keys: a key added there needs its French line with the same places, and a changed English message needs its French line changed and the new digest. `node scripts/extract-data.mjs --check` fails until both are done and names each key, so a release never ships a French table that lags behind.

**The French Studio of this repository.** The source is `ui/studio/messages-studio.fr.tsv`. Its first line is `# source sha256:<digest of ui/studio/messages-studio.en.tsv>`. After a change to the English table, translate the changed lines and write the new digest: `npm run test:studio` fails until both are done, and `npm run build` refuses a key that one table has and the other lacks, or whose placeholders or code spans differ from English. The build writes the copies in `data/`; never edit them.

**Code spans and review ledger.** Every translated key of `data/messages-*.tsv` and `ui/studio/messages-studio.*.tsv` keeps the exact backtick code spans of English, byte for byte and in the same count (`ui/studio/build.mjs` and `test/cases/languages.mjs` refuse any mismatch). `docs/reviews/translations.tsv` holds one row per shipped translated table with its current `sha256` and review status (`reviewed` naming a file under `docs/reviews/` that names this digest, or `awaiting-native-review` with `pending-native-review`); `npm run test:docs` refuses any shipped table whose current digest has no row, and a `reviewed` row whose review file does not name its digest: a table changed since its review is reviewed again, or marked `awaiting-native-review`.

**A language in a release.** A release ships a table only if it holds every code of its English table and is current at the tag, and a translated kernel only if it is current. This release ships English, French, German and Italian for findings and program messages, for the kernels (each non-English kernel carrying the `not measured` notice), for the help texts, and for the Studio. Adding a language to a release adds data files of the program (section 10.1 of `specs/program.md`): open an issue before you start, so that the specification, the suite and the build change with it.

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to propose the change.
