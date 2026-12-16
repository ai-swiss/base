# Manifesto BASE

> Questa è una traduzione. La [versione francese](MANIFESTO.fr.md) fa fede. Disponibile anche in: [English](MANIFESTO.md) · [Deutsch](MANIFESTO.de.md).
<!-- fr-synced: 4e293c9c00cc18a4b89fd3c0b97e2cc202cb274d -->

**Possedere la struttura della propria competenza, nell'era dell'IA.**

---

> «La trasparenza è la condizione della responsabilità quando le conseguenze sono reali. Un'organizzazione deve poter vedere, in un linguaggio chiaro e in un unico luogo, ciò che i suoi modi di lavorare assistiti dall'IA sono incaricati di fare.»
>
> Charles-Édouard Bardyn, AI Swiss

L'IA generativa cambia molte cose. Eppure continua a non sapere ciò che sapete voi. Un modello padroneggia moltissimi domini, ma non conosce né la vostra clientela né la storia delle vostre pratiche. Ignora i vostri vincoli, e nulla gli dice quale rischio accettate o come decidete. Un modello grezzo non conserva memoria da una sessione all'altra; e quando un assistente dispone di una memoria automatica, trattiene ciò che lo strumento seleziona, mentre un metodo scritto conserva ciò che avete scelto di indicare e rileggere. Il linguaggio che lo guida è sotto-specificato, e questo lo rende flessibile e insieme fragile. Senza istruzioni scritte, improvvisa. Quando queste istruzioni sono disperse tra più interfacce, nessuno riesce più a mantenerle.

Le piattaforme SaaS hanno diffuso un riflesso: rinchiudere questa collaborazione in spazi chiusi. Ogni agente vi si configura a mano. Istruzioni e permessi sono sparsi su più schermi, e tocca a voi ricordare quale agente scegliere. Le bozze si accumulano senza che si sappia che cosa le ha guidate. Non si riesce più a dire che cosa è stato verificato né che cosa si può riutilizzare. La parte che resta sotto responsabilità umana diventa vaga. Alla fine l'IA aumenta il carico mentale delle persone che la usano.

BASE prende la strada opposta.

Il punto di svolta è semplice. Produrre testo costa sempre meno. Verificarlo richiede ancora tempo e attenzione. Nella maggior parte dei mestieri nessuno strumento esterno fa questo controllo al posto vostro, come fa un compilatore per il codice. Una persona deve individuare gli errori e correggerli. Deve anche giudicare se la risposta serve la sua intenzione, con un rigore proporzionato al rischio che accetta. Il resto di questo manifesto discende da questa constatazione: le persone devono restare **capaci di verificare** nel tempo, senza esserne sommerse.

## Ciò che riteniamo vero

1. **Il valore durevole sta nella struttura della vostra competenza.** Modelli e piattaforme cambiano rapidamente. I file in cui descrivete i vostri metodi e registrate le vostre decisioni devono appartenervi.
2. **Il testo fa fede.** Tutto è scritto in Markdown. Qualsiasi editor legge questi file, e Git ne segue la storia. Nessun database proprietario vi impedisce di portarli con voi o di ispezionarli.
3. **Verificare costa più che generare.** Ogni produzione dell'IA resta un'ipotesi finché una persona non l'ha verificata. Una buona struttura alleggerisce questa verifica. Una struttura che la appesantisce è progettata male.
4. **Una garanzia è reale solo se viene applicata.** Un'istruzione è un testo, e solo un modello cooperativo la segue. Un meccanismo è applicato dal programma deterministico (dalla riga di comando, come server MCP o in BASE Studio). BASE tiene distinte le due cose e documenta il confine che le separa.
5. **La decisione importante resta umana e visibile.** Testimoni di anteprima espliciti e autorizzazioni di capacità, sostenuti dalle soglie di approvazione dell'ambiente ospite o del server, lasciano il comando alle persone. Le tracce versionate conservano la memoria di ciò che è stato fatto.
6. **La sovranità si dimostra nei dettagli.** Il cuore locale di BASE non chiama da solo alcun servizio remoto. Fanno eccezione soltanto le chiamate Git esplicite `check --behind` e una modifica `fetch`, che interrogano un repository dichiarato. I dati possono tuttavia uscire attraverso uno strumento IA o un modulo facoltativo che collegate; BASE non filtra le uscite verso un modello o un'API e governa soltanto le chiamate che passano per BASE (autorizzazioni d'effetto, pulizia dei segreti dei moduli). Complementare alla sovranità dei dati senza mai sostituirla, la sovranità cognitiva poggia su un fatto concreto: i vostri file di riferimento vi appartengono. Restano leggibili e portabili, e potete cambiare strumento senza perderli. Questa sovranità si gioca **attorno ai modelli**, nella libertà di organizzare il vostro pensiero e di lavorare con loro a modo vostro.
7. **Ciò che conta deve restare visibile.** Non si dovrebbe mai dover frugare per raggiungere l'essenziale. BASE mostra per primo ciò che va verificato o deciso. Indica il passo successivo, e l'aiuto è a una parola di distanza. Ogni elemento sepolto indebolisce un po' la verifica.

## Ciò che non promettiamo

BASE non rende l'IA infallibile. Non sostituisce gli strumenti di sicurezza (IAM, DLP) né l'archiviazione legale, e una grande organizzazione mantiene la propria governance. BASE funziona con il modello e l'interfaccia che scegliete, qualunque sia il fornitore. Non pretende che tutto debba essere automatizzato. Né attribuisce all'IA un'intenzione o una comprensione garantite. Ogni limite è descritto nella [pagina dei limiti, in inglese](docs/limits.md).

BASE promette poco e si appoggia su un **metodo esigente**. Questo metodo struttura la collaborazione tra le persone e l'IA, perché il lavoro si possa verificare e duri nel tempo. La forza di BASE viene da questa struttura e dalle sue salvaguardie. Si procede per iterazioni e si riporta il modello in carreggiata quando divaga. Il modello deve spiegare ciò che fa. Una persona resta presente nei punti che contano e convalida secondo il rischio accettato.

Perché questa verifica resti leggera senza dipendere dall'interno di un ambiente IA, BASE sposta fuori dal modello tutto ciò che si può calcolare con esattezza. Non appena un ambiente sa lavorare con il testo ed eseguire un comando in un terminale o chiamare un server MCP, espone un calcolatore su cui una macchina di riferimento deterministica calcola le regole consegnate, le tabelle verificate, la ricerca, l'anteprima delle modifiche e il controllo degli effetti fuori dalla sua meccanica interna. L'attenzione umana può così concentrarsi sul senso e sulle scelte che impegnano, mentre l'obbedienza alla prosa resta legata al modello e la richiesta di accordo prima di scrivere o di agire resta affidata all'ambiente ospite o ai permessi del server. Dove questa meccanica poteva essere messa alla prova senza dipendere da un fornitore, BASE 2.0 ha proceduto per ipotesi e misurazioni fino alla stabilizzazione dei guadagni sui propri corpus di prova ([registro delle prove, in inglese](docs/evidence.md#5-reference-measurements-private-archive)), lasciando il campo aperto a chiunque voglia misurare e portare oltre questo approccio su altri ambienti e modelli.

## Perché conta, a ogni scala

Gli stessi principi servono chi lavora in proprio e, su scala più ampia, un team o un'intera amministrazione. Il progresso nasce dallo **strutturare la relazione** con l'IA. Il giudizio resta alle persone. Scrivete ciò che il sistema deve sapere e delimitate ciò che può fare. Le decisioni che vi impegnano restano visibili. Potete allora avanzare con l'IA **senza dipendere da un'unica piattaforma**. La struttura del vostro lavoro vi segue da uno strumento all'altro.

In un Paese plurilingue conta anche la lingua. I contenuti di lavoro si scrivono nella lingua che preferite. Le parole chiave di struttura esistono in italiano, francese, tedesco e inglese, e una cartella dà gli stessi fatti in ciascuna, il che la mantiene portabile; poche parole del formato hanno una sola forma, in inglese. La documentazione del framework è mantenuta in francese e in inglese. Le sue traduzioni formano un bene comune che chiunque può arricchire.

---

BASE è un bene comune aperto, sostenuto da [AI Swiss](https://a-i.swiss). Il codice è rilasciato sotto licenza Apache-2.0, la documentazione e le risorse sotto CC BY 4.0. Potete adattarlo liberamente e portarlo dove volete.

*Scrivete ciò che conta e il modo in cui lavorate: la vostra struttura vi appartiene, e le decisioni che impegnano passano da una persona.*
