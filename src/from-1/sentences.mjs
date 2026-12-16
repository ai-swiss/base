// The sentences of the converter, one row per id in each language it speaks (program §9.1, The language). The
// converter is a program of its own, so its sentences stand outside the registry of `base`: the six causes of its
// own, its hints, the reasons of `not_carried`, the words of `carried` and the questions of §9.3. A part of the
// converter says what it found as a `Said`, an id and the values of its places; the report renders it in the language
// of the call. A place is `{name}`, filled as a message of `base` is (core/messages.mjs). scripts/extract-data.mjs
// holds every language to the ids and places of the English table; test/test-from-1.mjs holds the French to the
// rules of the house and the English to the quotes of program §9.

import { fillMessage } from '../core/messages.mjs';

/** @type {Readonly<Record<string, string>>} */
const EN = Object.freeze({
  'R01 exists': 'The new folder exists. Nothing was written.',
  'R01 inside': 'The new folder lies in the folder read. Nothing was written.',
  'R01 not 1.5.3': 'The folder read holds no `.ai/agents`. Nothing was written.',
  'R01 same path': 'Two files read would be written at one path of the new folder. Nothing was written.',
  'R01 work left': 'A conversion that stopped before its end left a partial folder beside the new folder. Nothing was written.',
  'R05 changed since shown': 'The new folder is not the one that was shown: the yes no longer covers it. Nothing was written. Convert again without --expect, show the print and ask for the yes again.',
  'hint workspace': 'The folder read is a workspace of 1.x: each of its roots is converted alone, by one call each.',
  'hint workspace roots': 'The folder read is a workspace of 1.x: each of its roots is converted alone, by one call each. Its roots: {roots}.',
  'hint same name': 'A process and a competence of the agent {agent} share the name {name}: rename one of the two folders in the folder read, then convert again.',
  'hint partial folder': 'The new folder was not written, and the partial folder {folder} could not be removed: remove it, then convert again.',
  'hint one name': 'The paths {first} and {second} of the new folder differ only in case or in the form of their letters, and most disks hold them as one: rename one of the two in the folder read, then convert again.',
  'hint work left': 'The partial folder {folder} is the work of a conversion that stopped: none of it is in force. Remove it, then convert again.',
  'help': 'Usage: base-from-1 <folder> --out <new folder> [--title <title>] [--expect <witness>] [--repin] [--lang en|fr|de|it] [--json]. It converts a folder of 1.5.3 into a new folder of the format 2.0. A first call prints the whole new folder and its witness and writes nothing; the same call with --expect <witness> writes it, and changes nothing in the folder read. --title gives the title of the new root, the name of the folder read without it; --repin rewrites the pins that the conversion changed; --lang gives the language of the kernel and of the report, English without it.',
  'in force shown': 'nothing is written yet: the folder read is the one in force',
  'in force written': 'the new folder is the one in force: 2.0 reads nothing of the folder read, which is unchanged until the new folder takes the place of its content; it has no agreed state until the person keeps it, and until then 2.0 answers from the disk and says so',
  'reason link': 'a link, not read',
  'reason repository': 'a repository of its own, not read',
  'reason not a file': 'neither a file, a folder nor a link, not read',
  'reason empty folder': 'an empty folder, not carried',
  'reason generated': 'generated: it holds the mark',
  'reason dot name': 'a dot name',
  'reason backslash': 'a name with a backslash, outside the names 2.0 reads',
  'reason scaffold': 'a scaffold of 1.5.3: an agent folder whose name starts with `_`, which no request reached',
  'reason old program': 'generated or of the old program',
  'reason old configuration': 'configuration of the old program',
  'reason tool id': 'a tool whose id `{id}` is no name of 2.0: the tool is not carried, its sheet is copied',
  'reason test request': 'a test whose request is empty or holds ` => `: {request}',
  'reason test agent': 'a test whose agent `{agent}` is no agent of the folder: {request}',
  'reason test outcome': 'a test with the outcome `{status}`, which 2.0 does not have: {request}',
  'reason no example': 'route tests: no test gave a line of an examples file',
  'reason header line': 'header line not read: {line}',
  'reason header value': 'header value {key}: {value}',
  'what agent face': 'agent: title and description',
  'what agent rest': 'agent: the rest, as information',
  'what process': 'process',
  'what competence': 'competence',
  'what tool sheet': 'tool sheet: its text, as information',
  'what tool folder': 'tool with {users} users: a skill folder of its own',
  'what script': 'script of a tool',
  'what route tests': 'route tests',
  'what copied': 'copied',
  'what copied spans': 'copied; code spans that name carried files made links',
  'what copied links': 'copied; links to carried files lead to their new paths',
  'what copied both': 'copied; code spans made links, links lead to the new paths',
  'what document': 'document: header reduced',
  'what pre-release root': 'the root of a pre-release of 2.0: its kernel replaced by the kernel of 2.0',
  'question agent': 'each block of these instructions: a rule (with which condition), a step of one way of working, a part of the description, or prose to keep',
  'question competence': 'is this followed only (a way of working with the mark) or looked up (information); and which ways of working follow it',
  'question may use': '`may_use` names `{member}`, which is no carried file',
  'question avoid': 'avoid when: {line}',
  'question confidential': 'marked confidential or sensitive: where does it live now',
  'question fallback': 'the fallback was `{fallback}`: keep it as the way of working for a request that nothing fits, or drop it',
  'question workspace': 'a workspace: one folder per root, or one folder that mounts the others',
  'question effect confirms': 'tool `{id}` at `{address}`: it has no `Effect:` line, so what a call changes is `unknown` (N407); 1.5.3 asked for a yes before each call, so it changes something: write the `Effect:` line that says what, and `Effect: (none)` only if a call changes nothing',
  'question effect': 'tool `{id}` at `{address}`: it has no `Effect:` line, so what a call changes is `unknown` (N407): write `Effect: (none)` if a call changes nothing, or the `Effect:` line that says what it changes',
  'question inputs': 'tool `{id}` at `{address}`: its `Input:` lines with their types, and at least one example',
  'question no script': 'tool `{id}`: its sheet names no script, and a tool of 2.0 runs one: write a `## Tool:` section with its `Script:` line in the skill file of the way of working that uses it, or keep the sheet as information',
  'question old paths': 'the text names paths below `.ai/`, which the new folder does not have: {paths}',
  'path now': '`{path}` (now `{now}`)',
  'question kernel': 'the kernel is in English: keep it, or convert again with `--lang` and the language of the work',
  'question old entry': 'the old entry file: keep as information, or drop',
  'question claude both': '`CLAUDE.md` does not import `AGENTS.md`, and imports {files}, which the new folder does not have: add the line `@AGENTS.md`, keep or drop the rest',
  'question claude root': '`CLAUDE.md` does not import `AGENTS.md`: add the line `@AGENTS.md`, keep or drop the rest',
  'question claude absent': '`CLAUDE.md` imports {files}, which the new folder does not have: point each to a file of the new folder, or drop it',
  'and': '{first} and {last}',
  'question pin': 'the pin of the package `{package}` (line {line}) no longer matches: the converter rewrote its files, which now have the digest `{digest}`: convert again with `--repin` to write it, or keep the pin, and `check` reports E321 until the package matches',
});

/** @type {Readonly<Record<string, string>>} */
const FR = Object.freeze({
  'R01 exists': 'Le nouveau dossier existe. Rien n\'a été écrit.',
  'R01 inside': 'Le nouveau dossier se trouve dans le dossier lu. Rien n\'a été écrit.',
  'R01 not 1.5.3': 'Le dossier lu ne contient pas de `.ai/agents`. Rien n\'a été écrit.',
  'R01 same path': 'Deux fichiers lus seraient écrits au même chemin du nouveau dossier. Rien n\'a été écrit.',
  'R01 work left': 'Une conversion arrêtée avant sa fin a laissé un dossier partiel à côté du nouveau dossier. Rien n\'a été écrit.',
  'R05 changed since shown': 'Le nouveau dossier n\'est pas celui qui a été montré: le oui ne le couvre plus. Rien n\'a été écrit. Convertissez de nouveau sans --expect, montrez l\'aperçu et redemandez le oui.',
  'hint workspace': 'Le dossier lu est un espace de travail de la 1.x: chacune de ses racines se convertit seule, par un appel qui lui est propre.',
  'hint workspace roots': 'Le dossier lu est un espace de travail de la 1.x: chacune de ses racines se convertit seule, par un appel qui lui est propre. Ses racines: {roots}.',
  'hint same name': 'Un process et une compétence de l\'agent {agent} portent le même nom, {name}: renommez l\'un des deux dossiers dans le dossier lu, puis convertissez de nouveau.',
  'hint partial folder': 'Le nouveau dossier n\'a pas été écrit, et le dossier partiel {folder} n\'a pas pu être retiré: retirez-le, puis convertissez de nouveau.',
  'hint one name': 'Les chemins {first} et {second} du nouveau dossier ne diffèrent que par la casse ou par la forme de leurs lettres, et la plupart des disques les tiennent pour un seul: renommez l\'un des deux dans le dossier lu, puis convertissez de nouveau.',
  'hint work left': 'Le dossier partiel {folder} est le travail d\'une conversion arrêtée: rien de lui n\'est en vigueur. Retirez-le, puis convertissez de nouveau.',
  'help': 'Usage: base-from-1 <dossier> --out <nouveau dossier> [--title <titre>] [--expect <témoin>] [--repin] [--lang en|fr|de|it] [--json]. Il convertit un dossier de la 1.5.3 en un nouveau dossier au format 2.0. Un premier appel affiche tout le nouveau dossier et son témoin, et n\'écrit rien; le même appel avec --expect <témoin> l\'écrit, sans rien changer au dossier lu. --title donne le titre de la nouvelle racine, le nom du dossier lu sans lui; --repin réécrit les épinglages que la conversion a changés; --lang donne la langue du noyau et du rapport, l\'anglais sans lui.',
  'in force shown': 'rien n\'est encore écrit: le dossier lu est celui qui est en vigueur',
  'in force written': 'le nouveau dossier est celui qui est en vigueur: la 2.0 ne lit rien du dossier lu, qui reste inchangé jusqu\'à ce que le nouveau dossier prenne la place de son contenu; il n\'a pas d\'état convenu tant que la personne ne l\'a pas gardé, et d\'ici là la 2.0 répond depuis le disque et le dit',
  'reason link': 'un lien, non lu',
  'reason repository': 'un dépôt à part, non lu',
  'reason not a file': 'ni un fichier, ni un dossier, ni un lien, non lu',
  'reason empty folder': 'un dossier vide, non repris',
  'reason generated': 'généré: il porte la marque',
  'reason dot name': 'un nom qui commence par un point',
  'reason backslash': 'un nom avec une barre oblique inversée, hors des noms que lit la 2.0',
  'reason scaffold': 'un modèle de la 1.5.3: un dossier d\'agent dont le nom commence par `_`, qu\'aucune demande n\'atteignait',
  'reason old program': 'généré, ou de l\'ancien programme',
  'reason old configuration': 'configuration de l\'ancien programme',
  'reason tool id': 'un outil dont l\'id `{id}` n\'est pas un nom de la 2.0: l\'outil n\'est pas repris, sa fiche est copiée',
  'reason test request': 'un test dont la demande est vide ou contient ` => `: {request}',
  'reason test agent': 'un test dont l\'agent `{agent}` n\'est pas un agent du dossier: {request}',
  'reason test outcome': 'un test au résultat `{status}`, que la 2.0 n\'a pas: {request}',
  'reason no example': 'tests de routage: aucun test n\'a donné de ligne à un fichier d\'exemples',
  'reason header line': 'ligne d\'en-tête non lue: {line}',
  'reason header value': 'valeur d\'en-tête {key}: {value}',
  'what agent face': 'agent: titre et description',
  'what agent rest': 'agent: le reste, comme information',
  'what process': 'process',
  'what competence': 'compétence',
  'what tool sheet': 'fiche d\'outil: son texte, comme information',
  'what tool folder': 'outil utilisé par {users} process: un dossier `SKILL.md` qui lui est propre',
  'what script': 'script d\'un outil',
  'what route tests': 'tests de routage',
  'what copied': 'copié',
  'what copied spans': 'copié; les extraits de code qui nomment des fichiers repris sont devenus des liens',
  'what copied links': 'copié; les liens vers des fichiers repris mènent à leurs nouveaux chemins',
  'what copied both': 'copié; des extraits de code sont devenus des liens, les liens mènent aux nouveaux chemins',
  'what document': 'document: en-tête réduit',
  'what pre-release root': 'la racine d\'une préversion de la 2.0: son noyau remplacé par celui de la 2.0',
  'question agent': 'chaque bloc de ces consignes: une règle (avec quelle condition), une étape d\'une façon de travailler, une partie de la description, ou de la prose à garder',
  'question competence': 'est-ce suivi seulement (une façon de travailler avec la marque) ou consulté (une information); et quelles façons de travailler le suivent',
  'question may use': '`may_use` nomme `{member}`, qui n\'est pas un fichier repris',
  'question avoid': 'à éviter quand: {line}',
  'question confidential': 'marqué confidentiel ou sensible: où vit-il désormais',
  'question fallback': 'le repli était `{fallback}`: gardez-le comme façon de travailler pour une demande que rien ne couvre, ou retirez-le',
  'question workspace': 'un espace de travail: un dossier par racine, ou un dossier qui monte les autres',
  'question effect confirms': 'outil `{id}` à `{address}`: il n\'a pas de ligne `Effect:`, donc ce qu\'un appel change est `unknown` (N407); la 1.5.3 demandait un oui avant chaque appel, donc il change quelque chose: écrivez la ligne `Effect:` qui dit quoi, et `Effect: (none)` seulement si un appel ne change rien',
  'question effect': 'outil `{id}` à `{address}`: il n\'a pas de ligne `Effect:`, donc ce qu\'un appel change est `unknown` (N407): écrivez `Effect: (none)` si un appel ne change rien, ou la ligne `Effect:` qui dit ce qu\'il change',
  'question inputs': 'outil `{id}` à `{address}`: ses lignes `Input:` avec leurs types, et au moins un exemple',
  'question no script': 'outil `{id}`: sa fiche ne nomme aucun script, et un outil de la 2.0 en lance un: écrivez une section `## Tool:` avec sa ligne `Script:` dans le `SKILL.md` de la façon de travailler qui l\'utilise, ou gardez la fiche comme information',
  'question old paths': 'le texte nomme des chemins sous `.ai/`, que le nouveau dossier n\'a pas: {paths}',
  'path now': '`{path}` (maintenant `{now}`)',
  'question kernel': 'le noyau est en français: gardez-le, ou convertissez de nouveau avec `--lang` et la langue du travail',
  'question old entry': 'l\'ancien fichier d\'entrée: gardez-le comme information, ou retirez-le',
  'question claude both': '`CLAUDE.md` n\'importe pas `AGENTS.md`, et importe {files}, que le nouveau dossier n\'a pas: ajoutez la ligne `@AGENTS.md`, gardez ou retirez le reste',
  'question claude root': '`CLAUDE.md` n\'importe pas `AGENTS.md`: ajoutez la ligne `@AGENTS.md`, gardez ou retirez le reste',
  'question claude absent': '`CLAUDE.md` importe {files}, que le nouveau dossier n\'a pas: faites pointer chacun vers un fichier du nouveau dossier, ou retirez-le',
  'and': '{first} et {last}',
  'question pin': 'l\'épinglage du paquet `{package}` (ligne {line}) ne correspond plus: le convertisseur a réécrit ses fichiers, dont l\'empreinte est maintenant `{digest}`: convertissez de nouveau avec `--repin` pour l\'écrire, ou gardez l\'épinglage, et `check` signale E321 tant que le paquet ne correspond pas',
});

/** @type {Readonly<Record<string, string>>} */
const DE = Object.freeze({
  'R01 exists': 'Der neue Ordner existiert bereits. Nichts wurde geschrieben.',
  'R01 inside': 'Der neue Ordner liegt im gelesenen Ordner. Nichts wurde geschrieben.',
  'R01 not 1.5.3': 'Der gelesene Ordner enthält kein `.ai/agents`. Nichts wurde geschrieben.',
  'R01 same path': 'Zwei gelesene Dateien würden am selben Pfad des neuen Ordners geschrieben. Nichts wurde geschrieben.',
  'R01 work left': 'Eine vorzeitig gestoppte Konvertierung hat neben dem neuen Ordner einen Teilordner hinterlassen. Nichts wurde geschrieben.',
  'R05 changed since shown': 'Der neue Ordner entspricht nicht dem gezeigten: das Ja deckt ihn nicht mehr ab. Nichts wurde geschrieben. Konvertiere erneut ohne --expect, zeige die Vorschau und frage erneut nach dem Ja.',
  'hint workspace': 'Der gelesene Ordner ist ein 1.x-Arbeitsbereich: jede seiner Wurzeln wird mit einem eigenen Aufruf allein konvertiert.',
  'hint workspace roots': 'Der gelesene Ordner ist ein 1.x-Arbeitsbereich: jede seiner Wurzeln wird mit einem eigenen Aufruf allein konvertiert. Seine Wurzeln: {roots}.',
  'hint same name': 'Ein Prozess und eine Kompetenz des Agenten {agent} teilen den Namen {name}: benenne einen der beiden Ordner im gelesenen Ordner um und konvertiere erneut.',
  'hint partial folder': 'Der neue Ordner wurde nicht geschrieben, und der Teilordner {folder} konnte nicht entfernt werden: entferne ihn und konvertiere erneut.',
  'hint one name': 'Die Pfade {first} und {second} des neuen Ordners unterscheiden sich nur in Gross-/Kleinschreibung oder Zeichenform, was die meisten Laufwerke als eins betrachten: benenne einen im gelesenen Ordner um und konvertiere erneut.',
  'hint work left': 'Der Teilordner {folder} stammt aus einer abgebrochenen Konvertierung: nichts davon gilt. Entferne ihn und konvertiere erneut.',
  'help': 'Verwendung: base-from-1 <folder> --out <new folder> [--title <title>] [--expect <witness>] [--repin] [--lang en|fr|de|it] [--json]. Konvertiert einen 1.5.3-Ordner in einen neuen Ordner im Format 2.0. Ein erster Aufruf zeigt den neuen Ordner samt Zeugen und schreibt nichts; derselbe Aufruf mit --expect <witness> schreibt ihn, ohne den gelesenen Ordner zu ändern. --title gibt den Titel der neuen Wurzel an, sonst gilt der Name des gelesenen Ordners; --repin erneuert geänderte Pins; --lang wählt die Sprache von Kern und Bericht.',
  'in force shown': 'noch nichts geschrieben: der gelesene Ordner ist weiterhin in Kraft',
  'in force written': 'der neue Ordner ist in Kraft: 2.0 liest nichts aus dem gelesenen Ordner, der unverändert bleibt, bis der neue Ordner seinen Inhalt ersetzt; er hat keinen vereinbarten Stand, bis die Person ihn behält, und bis dahin antwortet 2.0 von der Festplatte und sagt es',
  'reason link': 'ein Link, nicht gelesen',
  'reason repository': 'ein eigenes Repository, nicht gelesen',
  'reason not a file': 'weder Datei noch Ordner noch Link, nicht gelesen',
  'reason empty folder': 'ein leerer Ordner, nicht übernommen',
  'reason generated': 'erzeugt: trägt die Markierung',
  'reason dot name': 'ein Punktname',
  'reason backslash': 'ein Name mit Backslash, ausserhalb der von 2.0 gelesenen Namen',
  'reason scaffold': 'ein 1.5.3-Gerüst: ein Agentenordner mit führendem `_`, den keine Anfrage erreichte',
  'reason old program': 'erzeugt oder vom alten Programm',
  'reason old configuration': 'Konfiguration des alten Programms',
  'reason tool id': 'ein Werkzeug mit Kennung `{id}`, kein 2.0-Name: das Werkzeug wird nicht übernommen, sein Blatt wird kopiert',
  'reason test request': 'ein Test mit leerer Anfrage oder ` => `: {request}',
  'reason test agent': 'ein Test mit Agent `{agent}`, der nicht im Ordner vorkommt: {request}',
  'reason test outcome': 'ein Test mit Ausgang `{status}`, den 2.0 nicht kennt: {request}',
  'reason no example': 'Routing-Tests: kein Test ergab eine Zeile für eine Beispieldatei',
  'reason header line': 'Kopfzeile nicht gelesen: {line}',
  'reason header value': 'Kopfwert {key}: {value}',
  'what agent face': 'Agent: Titel und Beschreibung',
  'what agent rest': 'Agent: der Rest als Information',
  'what process': 'Prozess',
  'what competence': 'Kompetenz',
  'what tool sheet': 'Werkzeugblatt: sein Text als Information',
  'what tool folder': 'Werkzeug mit {users} Nutzern: ein eigener Skill-Ordner',
  'what script': 'Skript eines Werkzeugs',
  'what route tests': 'Routing-Tests',
  'what copied': 'kopiert',
  'what copied spans': 'kopiert; Codeabschnitte mit übernommenen Dateien als Links geschrieben',
  'what copied links': 'kopiert; Links auf übernommene Dateien auf neue Pfade umgestellt',
  'what copied both': 'kopiert; Codeabschnitte als Links geschrieben und Links auf neue Pfade umgestellt',
  'what document': 'Dokument: Kopf reduziert',
  'what pre-release root': 'Wurzel einer Vorabversion von 2.0: ihr Kern durch den 2.0-Kern ersetzt',
  'question agent': 'jeder Block dieser Anweisungen: eine Regel (mit welcher Bedingung), ein Schritt einer Arbeitsweise, ein Teil der Beschreibung oder zu behaltender Text',
  'question competence': 'wird dies nur befolgt (Arbeitsweise mit Markierung) oder nachgeschlagen (Information); und welche Arbeitsweisen folgen ihm',
  'question may use': '`may_use` nennt `{member}`, was keine übernommene Datei ist',
  'question avoid': 'vermeiden wenn: {line}',
  'question confidential': 'als vertraulich oder sensibel markiert: wo es künftig liegen soll',
  'question fallback': 'der Rückfall war `{fallback}`: als Arbeitsweise für Unpassendes behalten oder entfernen',
  'question workspace': 'ein Arbeitsbereich: ein Ordner pro Wurzel oder ein Ordner, der die anderen einbindet',
  'question effect confirms': 'Werkzeug `{id}` unter `{address}`: es fehlt eine `Effect:`-Zeile, sodass die Wirkung `unknown` ist (N407); 1.5.3 fragte vor jedem Aufruf nach einem Ja, also ändert es etwas: schreibe die `Effect:`-Zeile für seine Wirkung, und `Effect: (none)` nur wenn ein Aufruf nichts ändert',
  'question effect': 'Werkzeug `{id}` unter `{address}`: es fehlt eine `Effect:`-Zeile, sodass die Wirkung `unknown` ist (N407): schreibe `Effect: (none)` wenn nichts geändert wird, sonst die passende `Effect:`-Zeile',
  'question inputs': 'Werkzeug `{id}` unter `{address}`: seine `Input:`-Zeilen mit Typen und mindestens ein Beispiel',
  'question no script': 'Werkzeug `{id}`: sein Blatt nennt kein Skript, ein 2.0-Werkzeug führt aber eines aus: schreibe einen Abschnitt `## Tool:` mit `Script:` in der Skill-Datei der nutzenden Arbeitsweise, oder behalte das Blatt als Information',
  'question old paths': 'der Text nennt Pfade unter `.ai/`, die der neue Ordner nicht hat: {paths}',
  'path now': '`{path}` (jetzt `{now}`)',
  'question kernel': 'der Kern ist auf Deutsch: behalte ihn oder konvertiere erneut mit `--lang` und der Arbeitssprache',
  'question old entry': 'die alte Einstiegsdatei: als Information behalten oder entfernen',
  'question claude both': '`CLAUDE.md` importiert `AGENTS.md` nicht und importiert {files}, die der neue Ordner nicht hat: füge `@AGENTS.md` hinzu, behalte oder entferne den Rest',
  'question claude root': '`CLAUDE.md` importiert `AGENTS.md` nicht: füge `@AGENTS.md` hinzu, behalte oder entferne den Rest',
  'question claude absent': '`CLAUDE.md` importiert {files}, die der neue Ordner nicht hat: richte jeden Verweis auf eine Datei im neuen Ordner aus oder entferne ihn',
  'and': '{first} und {last}',
  'question pin': 'der Pin des Pakets `{package}` (Zeile {line}) stimmt nicht mehr: der Konverter hat seine Dateien neu geschrieben, deren Digest nun `{digest}` ist: konvertiere erneut mit `--repin` zum Schreiben oder behalte den Pin, und `check` meldet E321 bis das Paket passt',
});

/** @type {Readonly<Record<string, string>>} */
const IT = Object.freeze({
  'R01 exists': 'La nuova cartella esiste già. Nulla è stato scritto.',
  'R01 inside': 'La nuova cartella si trova dentro la cartella letta. Nulla è stato scritto.',
  'R01 not 1.5.3': 'La cartella letta non contiene `.ai/agents`. Nulla è stato scritto.',
  'R01 same path': 'Due file letti verrebbero scritti allo stesso percorso nella nuova cartella. Nulla è stato scritto.',
  'R01 work left': 'Una conversione interrotta prima della fine ha lasciato una cartella parziale accanto alla nuova cartella. Nulla è stato scritto.',
  'R05 changed since shown': 'La nuova cartella non corrisponde a quanto mostrato: il sì non la copre più. Nulla è stato scritto. Converti di nuovo senza --expect, mostra l\'anteprima e richiedi il sì.',
  'hint workspace': 'La cartella letta è un workspace 1.x: ciascuna radice si converte da sola, con una chiamata ciascuna.',
  'hint workspace roots': 'La cartella letta è un workspace 1.x: ciascuna radice si converte da sola, con una chiamata ciascuna. Le sue radici: {roots}.',
  'hint same name': 'Un processo e una competenza dell\'agente {agent} condividono il nome {name}: rinomina una delle due cartelle nella cartella letta, poi converti di nuovo.',
  'hint partial folder': 'La nuova cartella non è stata scritta e la cartella parziale {folder} non è stata rimossa: rimuovila e converti di nuovo.',
  'hint one name': 'I percorsi {first} e {second} della nuova cartella differiscono solo per maiuscole o forma delle lettere e molti dischi li trattano come uno solo: rinominane uno nella cartella letta e converti di nuovo.',
  'hint work left': 'La cartella parziale {folder} è frutto di una conversione interrotta: nulla di essa è in vigore. Rimuovila e converti di nuovo.',
  'help': 'Uso: base-from-1 <folder> --out <new folder> [--title <title>] [--expect <witness>] [--repin] [--lang en|fr|de|it] [--json]. Converte una cartella 1.5.3 in una nuova cartella in formato 2.0. Una prima chiamata stampa la nuova cartella e il suo testimone senza scrivere nulla; la stessa chiamata con --expect <witness> la scrive senza modificare la cartella letta. --title dà il titolo della nuova radice, altrimenti il nome della cartella letta; --repin aggiorna i pin cambiati; --lang imposta la lingua del nucleo e del rapporto.',
  'in force shown': 'nulla è ancora scritto: la cartella letta resta in vigore',
  'in force written': 'la nuova cartella è in vigore: la 2.0 non legge nulla dalla cartella letta, che resta invariata finché la nuova non ne prende il posto; non ha uno stato concordato finché la persona non la conserva, e fino ad allora la 2.0 risponde dal disco e lo dice',
  'reason link': 'un collegamento, non letto',
  'reason repository': 'un repository a sé, non letto',
  'reason not a file': 'né file, né cartella né collegamento, non letto',
  'reason empty folder': 'una cartella vuota, non portata',
  'reason generated': 'generato: porta il contrassegno',
  'reason dot name': 'un nome che inizia con un punto',
  'reason backslash': 'un nome con barra rovesciata, fuori dai nomi letti dalla 2.0',
  'reason scaffold': 'uno scheletro 1.5.3: cartella agente che inizia con `_`, mai raggiunta da alcuna richiesta',
  'reason old program': 'generato o del vecchio programma',
  'reason old configuration': 'configurazione del vecchio programma',
  'reason tool id': 'uno strumento con id `{id}` non valido nella 2.0: lo strumento non è portato, la sua scheda è copiata',
  'reason test request': 'un test con richiesta vuota o contenente ` => `: {request}',
  'reason test agent': 'un test il cui agente `{agent}` non esiste nella cartella: {request}',
  'reason test outcome': 'un test con esito `{status}`, inesistente nella 2.0: {request}',
  'reason no example': 'test di instradamento: nessun test ha prodotto una riga per un file di esempi',
  'reason header line': 'riga di intestazione non letta: {line}',
  'reason header value': 'valore di intestazione {key}: {value}',
  'what agent face': 'agente: titolo e descrizione',
  'what agent rest': 'agente: il resto come informazione',
  'what process': 'processo',
  'what competence': 'competenza',
  'what tool sheet': 'scheda strumento: testo come informazione',
  'what tool folder': 'strumento con {users} utilizzatori: cartella skill dedicata',
  'what script': 'script di uno strumento',
  'what route tests': 'test di instradamento',
  'what copied': 'copiato',
  'what copied spans': 'copiato; frammenti di codice con file portati trasformati in collegamenti',
  'what copied links': 'copiato; collegamenti a file portati aggiornati ai nuovi percorsi',
  'what copied both': 'copiato; frammenti trasformati in collegamenti e collegamenti aggiornati ai nuovi percorsi',
  'what document': 'documento: intestazione ridotta',
  'what pre-release root': 'radice di una pre-release 2.0: nucleo sostituito con il nucleo 2.0',
  'question agent': 'ogni blocco di queste istruzioni: una regola (con quale condizione), un passo di un modo di lavorare, una parte della descrizione o testo da conservare',
  'question competence': 'è solo seguito (modo di lavorare con contrassegno) o consultato (informazione); e quali modi di lavorare lo seguono',
  'question may use': '`may_use` nomina `{member}`, che non è un file portato',
  'question avoid': 'evitare quando: {line}',
  'question confidential': 'segnato confidenziale o sensibile: dove deve stare ora',
  'question fallback': 'il ripiego era `{fallback}`: conservarlo come modo di lavorare per ciò che non corrisponde o eliminarlo',
  'question workspace': 'un workspace: una cartella per radice oppure una cartella che monta le altre',
  'question effect confirms': 'strumento `{id}` a `{address}`: manca la riga `Effect:`, quindi ciò che cambia è `unknown` (N407); la 1.5.3 chiedeva un sì prima di ogni chiamata, quindi modifica qualcosa: scrivi la riga `Effect:` adeguata, e `Effect: (none)` solo se non modifica nulla',
  'question effect': 'strumento `{id}` a `{address}`: manca la riga `Effect:`, quindi ciò che cambia è `unknown` (N407): scrivi `Effect: (none)` se non modifica nulla, oppure la riga `Effect:` che dice cosa cambia',
  'question inputs': 'strumento `{id}` a `{address}`: le sue righe `Input:` con i tipi e almeno un esempio',
  'question no script': 'strumento `{id}`: la scheda non nomina alcuno script, e uno strumento 2.0 ne esegue uno: scrivi una sezione `## Tool:` con `Script:` nel file skill del modo di lavorare che lo usa, oppure tieni la scheda come informazione',
  'question old paths': 'il testo nomina percorsi sotto `.ai/`, assenti nella nuova cartella: {paths}',
  'path now': '`{path}` (ora `{now}`)',
  'question kernel': 'il nucleo è in italiano: conservalo, oppure converti di nuovo con `--lang` e la lingua del lavoro',
  'question old entry': 'il vecchio file di ingresso: conservare come informazione o rimuovere',
  'question claude both': '`CLAUDE.md` non importa `AGENTS.md` e importa {files}, assenti nella nuova cartella: aggiungi `@AGENTS.md`, conserva o rimuovi il resto',
  'question claude root': '`CLAUDE.md` non importa `AGENTS.md`: aggiungi `@AGENTS.md`, conserva o rimuovi il resto',
  'question claude absent': '`CLAUDE.md` importa {files}, assenti nella nuova cartella: fai puntare ciascuno a un file della nuova cartella o rimuovilo',
  'and': '{first} e {last}',
  'question pin': 'il pin del pacchetto `{package}` (riga {line}) non corrisponde più: il convertitore ha riscritto i suoi file, il cui digest ora è `{digest}`: converti di nuovo con `--repin` per scriverlo oppure mantieni il pin, e `check` segnala E321 finché il pacchetto non corrisponde',
});

/** The table of each language the converter speaks, English first. */
export const SENTENCES = Object.freeze({ en: EN, fr: FR, de: DE, it: IT });

/** The languages the converter speaks: `--lang` takes one of these and no other word. */
export const LANGUAGES = Object.freeze(Object.keys(SENTENCES));

/**
 * A sentence before its language: the id of its row and the values of its places. A value is a text, a number, a
 * sentence, or a list of texts and sentences, which is printed joined by a comma and a space.
 * @typedef {{ id: string, values: Record<string, Value> }} Said
 * @typedef {string | number | Said | Array<string | Said>} Value
 */

/**
 * A sentence of the table. An id with no English row is a defect of the converter, thrown where it is said.
 * @param {string} id @param {Record<string, Value>} [values] @returns {Said}
 */
export function said(id, values = {}) {
  if (!Object.hasOwn(EN, id)) throw new Error(`src/from-1/sentences.mjs holds no sentence ${JSON.stringify(id)}`);
  return { id, values };
}

/** Whether a value is a sentence of the table. @param {unknown} v @returns {v is Said} */
export const isSaid = (v) => typeof v === 'object' && v !== null && !Array.isArray(v) && typeof (/** @type {any} */ (v).id) === 'string';

/**
 * A sentence in a language the converter speaks, its places filled, a sentence among its values rendered first.
 * @param {string} lang @param {Said} s @returns {string}
 */
export function render(lang, s) {
  const table = /** @type {Record<string, string>} */ (/** @type {any} */ (SENTENCES)[lang]);
  if (!table) throw new Error(`the converter speaks no language ${JSON.stringify(lang)}`);
  /** @param {Value} v @returns {string | number} */
  const flat = (v) => {
    if (Array.isArray(v)) return v.map((x) => (isSaid(x) ? render(lang, x) : x)).join(', ');
    return isSaid(v) ? render(lang, v) : v;
  };
  return fillMessage(table[s.id], Object.fromEntries(Object.entries(s.values).map(([k, v]) => [k, flat(v)])));
}
