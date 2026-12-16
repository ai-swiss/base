# BASE-Manifest

> Dies ist eine Übersetzung. Die [französische Fassung](MANIFESTO.fr.md) ist massgebend. Auch verfügbar: [English](MANIFESTO.md) · [Italiano](MANIFESTO.it.md).
<!-- fr-synced: 4e293c9c00cc18a4b89fd3c0b97e2cc202cb274d -->

**Die Struktur der eigenen Expertise besitzen, im Zeitalter der KI.**

---

> «Transparenz ist die Voraussetzung für Verantwortung, wenn die Folgen real sind. Eine Organisation muss in klarer Sprache und an einem einzigen Ort sehen können, was ihre KI-gestützten Arbeitsweisen tun sollen.»
>
> Charles-Édouard Bardyn, AI Swiss

Generative KI verändert vieles. Trotzdem weiss sie immer noch nicht, was Sie wissen. Ein Modell beherrscht eine Vielzahl von Fachgebieten, kennt aber weder Ihre Kundschaft noch die Geschichte Ihrer Dossiers. Ihre Rahmenbedingungen sind ihm fremd, und nichts sagt ihm, welches Risiko Sie akzeptieren oder wie Sie entscheiden. Ein rohes Modell behält nichts von einer Sitzung zur nächsten; und verfügt ein Assistent über ein automatisches Gedächtnis, speichert er das, was das Werkzeug auswählt, während eine geschriebene Methode festhält, was Sie bewusst benannt und zum Nachlesen bestimmt haben. Die Sprache, die ein Modell steuert, ist unterspezifiziert: Das macht es flexibel und zugleich fragil. Ohne schriftliche Anweisungen improvisiert es. Sind diese Anweisungen über mehrere Oberflächen verstreut, kann sie niemand mehr pflegen.

Die SaaS-Plattformen haben einen Reflex eingeübt: diese Zusammenarbeit in geschlossene Räume zu sperren. Jeder Agent wird dort von Hand konfiguriert. Anweisungen und Berechtigungen verteilen sich auf mehrere Bildschirme, und Sie müssen selbst im Kopf behalten, welchen Agenten Sie wählen. Entwürfe häufen sich, ohne dass jemand weiss, was sie geleitet hat. Sie können nicht mehr sagen, was geprüft wurde oder was sich wiederverwenden lässt. Welcher Teil in menschlicher Verantwortung bleibt, wird unklar. Am Ende erhöht die KI die mentale Last der Menschen, die sie nutzen.

BASE geht den umgekehrten Weg.

Der Kipppunkt ist einfach. Texte werden in der Herstellung immer billiger. Sie zu prüfen kostet weiterhin Zeit und Aufmerksamkeit. In den meisten Berufen übernimmt kein äusseres Werkzeug diese Kontrolle für Sie, so wie es ein Compiler für Code tut. Eine Person muss die Fehler erkennen und korrigieren. Sie muss auch beurteilen, ob die Antwort ihrer Absicht dient, und zwar so gründlich, wie es das akzeptierte Risiko verlangt. Alles Weitere in diesem Manifest folgt aus dieser Feststellung: Menschen müssen auf Dauer **fähig bleiben zu prüfen**, ohne überfordert zu werden.

## Was wir für wahr halten

1. **Der dauerhafte Wert liegt in der Struktur Ihrer Expertise.** Modelle und Plattformen ändern sich rasch. Die Dateien, in denen Sie Ihre Methoden beschreiben und Ihre Entscheidungen festhalten, müssen Ihnen gehören.
2. **Der Text ist massgebend.** Alles ist in Markdown geschrieben. Jeder Editor kann diese Dateien lesen, und Git verfolgt ihre Geschichte. Keine proprietäre Datenbank hindert Sie daran, sie mitzunehmen oder zu prüfen.
3. **Prüfen kostet mehr als Generieren.** Jede KI-Ausgabe bleibt eine Hypothese, bis eine Person sie geprüft hat. Eine gute Struktur macht diese Prüfung leichter. Eine Struktur, die sie erschwert, ist schlecht gebaut.
4. **Eine Garantie ist nur real, wenn sie durchgesetzt wird.** Eine Anweisung ist ein Text, und nur ein kooperatives Modell befolgt sie. Ein Mechanismus wird vom deterministischen Programm durchgesetzt (auf der Kommandozeile, als MCP-Server oder in BASE Studio). BASE hält beides auseinander und dokumentiert die Grenze dazwischen.
5. **Die wichtige Entscheidung bleibt menschlich und sichtbar.** Explizite Vorschau-Zeugen und Fähigkeitsfreigaben, gestützt auf die Freigabeschranken der Umgebung oder des Servers, lassen die Menschen am Steuer. Versionierte Einträge bewahren das Gedächtnis dessen, was getan wurde.
6. **Souveränität zeigt sich im Detail.** Der lokale Kern von BASE ruft von sich aus keinen externen Dienst auf. Ausnahmen sind nur die expliziten Git-Aufrufe `check --behind` und eine Änderung `fetch`, die ein deklariertes Repository abfragen. Daten können dennoch über ein KI-Werkzeug oder ein optionales Modul, das Sie anschliessen, nach aussen gelangen; BASE filtert keinen ausgehenden Datenverkehr zu einem Modell oder einer API und steuert nur Aufrufe, die über BASE laufen (Effekt-Freigaben, Geheimnisbereinigung für Module). Als Ergänzung zur Datensouveränität, ohne sie je zu ersetzen, beruht kognitive Souveränität auf einer konkreten Tatsache: Ihre Referenzdateien gehören Ihnen. Sie bleiben lesbar und portabel, und Sie können das Werkzeug wechseln, ohne sie zu verlieren. Diese Souveränität entscheidet sich **rund um die Modelle**, in der Freiheit, Ihr Denken zu ordnen und auf Ihre Weise mit ihnen zu arbeiten.
7. **Was zählt, muss sichtbar bleiben.** Man sollte nie wühlen müssen, um zum Wesentlichen zu gelangen. BASE zeigt zuerst, was zu prüfen oder zu entscheiden ist. Es weist auf den nächsten Schritt hin, und die Hilfe ist nur ein Wort entfernt. Jedes vergrabene Element schwächt die Prüfung ein wenig.

## Was wir nicht versprechen

BASE macht die KI nicht unfehlbar. Es ersetzt weder Sicherheitswerkzeuge (IAM, DLP) noch die rechtssichere Archivierung, und eine grosse Organisation behält ihre eigene Governance. BASE arbeitet mit dem Modell und der Oberfläche Ihrer Wahl, gleich von welchem Anbieter. Es behauptet nicht, dass alles automatisiert werden müsste. Ebenso wenig schreibt es der KI garantierte Absicht oder garantiertes Verständnis zu. Jede Grenze ist auf der [Seite zu den Grenzen, auf Englisch](docs/limits.md) beschrieben.

BASE verspricht wenig und stützt sich auf eine **anspruchsvolle Methode**. Diese Methode strukturiert die Zusammenarbeit zwischen Menschen und KI, damit sich die Arbeit prüfen lässt und Bestand hat. Die Stärke von BASE kommt aus dieser Struktur und ihren Leitplanken. Man arbeitet in Iterationen und holt das Modell zurück, wenn es abschweift. Es muss erklären, was es tut. Eine Person bleibt an den Punkten präsent, die zählen, und validiert gemäss dem akzeptierten Risiko.

Damit diese Prüfung leicht bleibt, ohne vom Inneren einer KI-Umgebung abzuhängen, verlagert BASE alles exakt Berechenbare aus dem Modell heraus. Sobald eine Umgebung mit Text umgehen und einen Befehl im Terminal ausführen oder einen MCP-Server aufrufen kann, stellt sie einen Rechner bereit, auf dem eine deterministische Referenzmaschine zugestellte Regeln, geprüfte Tabellen, Suche, Änderungsvorschauen und Effektkontrollen ausserhalb ihrer internen Mechanik berechnet. Die menschliche Aufmerksamkeit kann sich dann auf den Sinn und die bindenden Entscheidungen richten. Die Befolgung der Prosa bleibt beim Modell, und die Rückfrage beim Menschen vor dem Schreiben oder Ausführen bleibt Sache der Umgebung oder der Serverberechtigungen. Wo sich diese Mechanik unabhängig von einem Anbieter prüfen liess, ging BASE 2.0 nach Hypothesen und Messungen vor, bis sich die Gewinne auf den Testkorpora stabilisierten ([Nachweisregister, auf Englisch](docs/evidence.md#5-reference-measurements-private-archive)). BASE hält das Feld offen für alle, die diesen Ansatz auf weiteren Umgebungen und Modellen messen und weiterführen wollen.

## Warum das zählt, auf jeder Ebene

Die gleichen Grundsätze dienen einer selbständigen Person und, in grösserem Massstab, einem Team oder einer ganzen Verwaltung. Fortschritt entsteht, wenn man **die Beziehung zur KI strukturiert**. Das Urteil bleibt bei den Menschen. Sie schreiben auf, was das System wissen muss, und grenzen ein, was es tun darf. Die Entscheidungen, die Sie binden, bleiben sichtbar. Dann können Sie mit der KI vorankommen, **ohne von einer einzigen Plattform abzuhängen**. Die Struktur Ihrer Arbeit begleitet Sie von einem Werkzeug zum nächsten.

In einem mehrsprachigen Land zählt auch die Sprache. Fachinhalte schreiben Sie in der Sprache Ihrer Wahl. Die Struktur-Schlüsselwörter gibt es auf Deutsch, Französisch, Italienisch und Englisch, und ein Ordner ergibt in jeder dieser Sprachen dieselben Fakten, was ihn portabel hält; einige wenige Wörter des Formats haben nur eine Form, auf Englisch. Die Dokumentation des Rahmens wird auf Französisch und Englisch gepflegt. Ihre Übersetzungen bilden ein Gemeingut, das alle bereichern können.

---

BASE ist ein offenes Gemeingut, getragen von [AI Swiss](https://a-i.swiss). Der Code steht unter Apache-2.0, Dokumentation und Ressourcen unter CC BY 4.0. Sie dürfen es frei anpassen und mitnehmen, wohin Sie wollen.

*Schreiben Sie auf, was zählt und wie Sie arbeiten: Ihre Struktur gehört Ihnen, und die Entscheidungen, die binden, trifft ein Mensch.*
