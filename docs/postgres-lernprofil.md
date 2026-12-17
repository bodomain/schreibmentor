# Projektplan für PostgreSQL und persönliches Sprachtraining

## Umsetzungsstand

Seit der Erweiterung um Volltexte werden beim Übernehmen auch Original, Ergebnis, Erklärung und bei Prüfungen die konkreten Änderungen gespeichert. Dies ersetzt die ursprüngliche Planung zur Speicherung ohne Volltexte.

Für neue Prüfungen und Übersetzungen gilt ausschließlich „Übernehmen“ als Auslöser. Das ersetzt die früher geplante automatische Erfassung und die Auslöser Kopieren, Merken und Alternativauswahl.

Die lokale Version enthält beide Auswertungen und Karteikarten mit zeitversetzter Wiederholung. Für das erste Schema verwendet die App psycopg und transaktionales SQL. Die gemeinsame Übersicht läuft über `GET /api/database/summary` mit `scope` und `days`. Die gültigen Routen stehen in der FastAPI-Dokumentation unter `/docs`. Die folgenden Abschnitte halten den ursprünglichen Plan fest. Automatisch erzeugte Übungssätze bleiben ein späterer Ausbau.

## Ziel und erster Umfang

Der Button **database** öffnet zwei Ansichten. „Schreiben“ zeigt wiederkehrende Fehler. „Übersetzen“ zeigt, welche Wörter und Wendungen ich häufiger nachschlage. Beide liefern Vorschläge für Übungen. Erst die Antworten in den Übungen zeigen, wie sicher ich ein Thema beherrsche.

Für die erste Version gehen wir von einer lokalen Installation für eine Person aus. Die Sammlung ist für Schreiben und Übersetzen getrennt schaltbar, zunächst ausgeschaltet und lässt sich im Dialog aktivieren, pausieren und löschen. Eine gemeinsam genutzte Installation braucht vor Freigabe eine Anmeldung und eine Trennung der Daten je Nutzer.

## Ablauf aus Nutzersicht

1. In der Werkzeugleiste neben den Einstellungen öffnet **database** einen Dialog. Der aktuelle Entwurf bleibt erhalten. Der Dialog erklärt vor dem Einschalten, welche Daten gespeichert werden.
2. Nach Aktivierung erfasst die App abgeschlossene Prüfungen in DE–DE und EN–EN. Für DE → EN und EN → DE gelten die unten beschriebenen Regeln. Lektorate, Rückfragen und unfertige Eingaben bleiben außen vor.
3. „Schreiben“ zeigt für die gewählte Sprache und den Zeitraum die Zahl geprüfter Texte und Wörter sowie eine Liste der Fehlermuster. Pro Muster erscheinen Kategorie, Beispiel, Treffer, betroffene Texte und letzter Fund. Ein Filter wechselt zwischen 7 Tagen, 30 Tagen und dem gesamten Verlauf.
4. Ein Klick auf ein Muster zeigt die Regel und die Fundhistorie. Falschmeldungen lassen sich aus der Wertung nehmen und wieder einblenden. Pausieren erhält den Verlauf. „Alle Lerndaten löschen“ erfordert eine Bestätigung und schaltet die Sammlung aus.

**Beispiel** — „Standart → Standard“ kommt fünfmal in drei Texten vor. Die Übersicht zeigt fünf Treffer und drei betroffene Texte. Ein anderer Fehler mit sechs Treffern in einem einzigen Text steht weiter unten. Die Empfehlung lautet „Schreibweise von Standard üben“.

## Was sich aus Übersetzungen lernen lässt

| Richtung | Wiederholt nachgeschlagenes Beispiel | Mögliche Übung |
| --- | --- | --- |
| DE → EN | „sich auf etwas freuen“ → „look forward to something“ | Selbst formulieren. „Ich freue mich darauf, dich zu sehen.“ → „I look forward to seeing you.“ |
| EN → DE | „to put off“ → „verschieben“ | Bedeutung im Kontext erkennen. Was bedeutet „They put off the meeting“? |

Die Richtung dient als Ausgangspunkt für die Übungsart. Wer eine ganze E-Mail übersetzt, kennt möglicherweise jedes einzelne Wort. Deshalb fließen Übersetzungsanfragen weder in die Fehlerquote noch automatisch in eine Liste vermeintlicher Schwächen ein.

„Übersetzen“ zeigt pro Richtung und Zeitraum die Zahl der Anfragen, wiederholt nachgeschlagene Ausdrücke, Tage mit Nachschlagen und die letzte Verwendung. „Zum Üben merken“ im Ergebnis und „Ausblenden“ in der Übersicht geben dem Nutzer die Kontrolle. Gemerkte Ausdrücke stehen oben, gefolgt von Ausdrücken mit Nachschlagen an mindestens zwei verschiedenen Tagen. Mehrere Anfragen am selben Tag erhöhen nur die Anfragezahl. Maßgeblich ist der lokale Kalendertag.

## Arbeitspakete in Reihenfolge

### 1. Erkennung mit Testfällen absichern

Der aktuelle Pfad in `backend/app/routers/text_analysis.py` liefert bei erfolgreicher KI-Prüfung einen Gesamttext und eine Erklärung. Die lokalen Einzelfunde aus `analyze_text` entstehen dort bisher nur beim Ausfall der KI. Ein Textvergleich allein verrät die grammatische Ursache einer Änderung nicht.

- In `backend/app/services/text_processor.py` trainierbaren Regeln dauerhafte Schlüssel geben, etwa `de.spelling.standard`. Kategorie, Kurzbeschreibung und feste Beispiele stehen in einem versionierten Regelkatalog.
- Lokale Regeln auch bei erfolgreicher KI-Prüfung auf den Ausgangstext anwenden. Nur Treffer zählen, deren vorgeschlagene Korrektur an der zugehörigen Stelle im Ergebnis eindeutig nachvollziehbar ist. Bei lokalem Ersatz greifen die tatsächlich angewandten Änderungen. Mehrdeutige Zuordnungen und Stilhinweise überspringen.
- Zuerst bekannte deutsche und englische Schreibweisen abdecken. Weitere Grammatik- und Kommaregeln schrittweise mit eigenen Testfällen ergänzen. Die Oberfläche benennt die eingeschränkte Abdeckung. Ein Fund ist ein Hinweis, keine bestätigte Wissenslücke.

### 2. PostgreSQL anbinden

- In `docker-compose.yml` einen PostgreSQL-Dienst mit benanntem Volume, Healthcheck und Portbindung an `127.0.0.1` ergänzen. Das Backend nutzt bereits das Host-Netzwerk und erreicht den Dienst über den lokalen Port.
- SQLAlchemy, psycopg und Alembic in `backend/requirements.txt` aufnehmen. Verbindung über `DATABASE_URL` im Backend konfigurieren. Variablen in `.env.example` dokumentieren. Migrationen für Compose und den lokalen Start mit `start.sh` berücksichtigen, einschließlich bestehender virtueller Umgebungen.
- Bei fehlender Verbindung funktionieren Prüfung und Editor weiter. Der Dialog meldet die Störung. Keine stillen Nachspeicherungen nach einer Pause.

| Tabelle | Wesentliche Felder | Zweck |
| --- | --- | --- |
| learning_settings | area, enabled, generation | Sammelstatus und Schutz vor verspäteten Schreibvorgängen |
| checks | id (UUID), draft_id, language, checked_at, word_count, source | Eine Prüfung, auch ohne Treffer. Quelle ist KI oder lokaler Ersatz |
| findings | check_id, rule_key, count, excluded | Treffer pro Regel und Prüfung, eindeutig je Kombination |
| translation_requests | id (UUID), direction, created_at, trigger, word_count | Eine bewusst ausgelöste oder genutzte Übersetzung |
| translation_items | request_id, expression_key | Pro Anfrage und Katalogeintrag höchstens ein Treffer |
| vocabulary_preferences | direction, expression_key, status | Gemerkt oder ausgeblendet je Richtung und Bedeutung |

Für die lokale Installation gibt es je einen Einstellungsdatensatz für Schreiben und Übersetzen. Fremdschlüssel mit Löschweitergabe verbinden Funde mit Prüfungen sowie Ausdrücke mit Übersetzungsanfragen. Indizes auf Sprache und Prüfzeit sowie Regelschlüssel unterstützen die Auswertung. Die Lerndaten enthalten keine Volltexte, freien Textausschnitte, Modellantworten, Audiodaten oder API-Schlüssel. Beispiele stammen aus dem Katalog.

### 3. Speicherung und Auswertung in FastAPI

- `App.tsx` vergibt eine zufällige Entwurfs-ID. Sie bleibt bei Bearbeitungen erhalten und wechselt bei neuem Text, etwa nach Leeren des Editors oder vollständigem Ersetzen durch Einfügen. Nach Neuladen beginnt ein neuer Entwurf. Die Zahl der Texte ist daher eine Näherung.
- `POST /api/check` um optionale Entwurfs- und Prüfungs-ID erweitern. Wiederholte Zustellung derselben Prüfungs-ID bleibt folgenlos. Pro Entwurf und Sprache nur die erste abgeschlossene Prüfung speichern, damit erneutes Prüfen beim Überarbeiten die Statistik nicht verzerrt. Dies über einen eindeutigen Datenbankindex absichern. Spätere Änderungen desselben Entwurfs fließen dadurch erst bei einem neuen Entwurf ein.
- Prüfung und Funde in einer Transaktion speichern. Sammelstatus und Generation vor der Analyse lesen und beim Schreiben unter Sperre erneut prüfen. Pausieren und Löschen erhöhen die Generation. Speicherfehler separat melden, das Prüfergebnis bleibt verfügbar.
- Neuen Router in `backend/app/main.py` registrieren. `GET/PATCH /api/database/settings` steuert die Sammlung. `GET /api/database/summary` liefert Kennzahlen nach Sprache und Zeitraum. `GET /api/database/findings` liefert paginierte Details pro Regel. `PATCH /api/database/findings/{check_id}/{rule_key}` ändert die Wertung. `DELETE /api/database` entfernt Prüfungen, Funde, Übersetzungsanfragen, Zuordnungen und persönliche Merkliste.
- Ab zwei betroffenen Entwürfen ein Muster als wiederkehrend markieren. Nach Zahl betroffener Entwürfe, dann nach Trefferzahl sortieren. Ausgeschlossene Funde ignorieren. Für den zeitlichen Vergleich Treffer pro 1.000 geprüfte Wörter anzeigen. Auch fehlerfreie Prüfungen zählen zum Nenner. Bei null Wörtern bleibt die Rate leer.

### 4. Übersetzungsanfragen auswerten

- In `App.tsx` löst die Live-Übersetzung bereits nach 650 ms Pause einen Aufruf von `POST /api/translate` aus. Deshalb erst im Frontend entscheiden, welches Ergebnis zählt. Eine manuelle Anfrage zählt nach erfolgreicher Anzeige. Eine automatische Anfrage zählt bei erfolgreichem Kopieren über die App, Auswahl einer Alternative oder „Zum Üben merken“. Nur gelesene Live-Ergebnisse bleiben damit ungezählt. Das ist bei der Anzeige der Statistik zu erklären.
- Pro Ergebnis eine UUID vergeben. In `SuggestionPanel.tsx` und `App.tsx` alle Aktionen auf dasselbe Ergebnis beziehen. Kopieren nach Auswahl einer Alternative zählt einmal. Abgebrochene, veraltete oder fehlgeschlagene Anfragen sowie der bloße Sprachtausch zählen nie. Die Richtung bei der Anfrage festhalten.
- Im ersten Schritt einen zweisprachigen Katalog mit stabilen Schlüsseln je Bedeutung verwenden. Kurze Anfragen als ganze Wörter oder Wendungen abgleichen, Großschreibung und Flexionsformen nur nach Katalogregeln vereinheitlichen. Bei mehrdeutigen Wörtern wie „bank“ die Übersetzung zur Unterscheidung heranziehen. Bei Unsicherheit nur die Anfrage zählen.
- Für längere Texte einzelne Katalogtreffer zur Auswahl anbieten. Nur explizit gemerkte Wendungen zuordnen. Unbekannte Ausdrücke bleiben vorerst ohne Eintrag in der Merkliste. Später kann die App neue Wortpaare zur Bestätigung vorschlagen.
- Den Abgleich im Browser durchführen. `POST /api/database/translations` erhält nur UUID, Richtung, Auslöser, Wortzahl, Katalogschlüssel und Generation. Serverseitig Schlüssel prüfen, Wiederholungen anhand der UUID zusammenführen und nachträgliche Zuordnungen ergänzen. Dieselbe Sperr- und Löschlogik wie bei Prüfungen verwenden. Die Übersetzung bleibt bei Speicherfehlern verfügbar.
- `GET /api/database/translations` liefert die Übersicht gefiltert nach Richtung und Zeitraum. `PUT /api/database/vocabulary/{direction}/{expression_key}` speichert die Auswahl. Die Merkliste bleibt unabhängig vom Zeitraum abrufbar.

### 5. Oberfläche und Abnahme

In `frontend/src/components/Toolbar.tsx` den sichtbaren Button **database** ergänzen. Einen eigenen Dialog mit Tastaturbedienung, Fokus-Rückgabe, Hell- und Dunkelmodus sowie mobiler Ansicht bauen. API-Zugriffe und Typen unter `frontend/src/services/api.ts` und `frontend/src/types` ergänzen.

Die erste Version ist fertig, wenn folgende Tests bestehen.

- Backend-Tests mit echter PostgreSQL-Instanz prüfen Migration, Neustart mit erhaltenen Daten, doppelte Anfragen, parallele Prüfungen, Löschung bei laufender Prüfung und Datenbankausfall.
- Testtexte mit „Standart“, „recieve“, fehlerfreien Sätzen und reinen Stiländerungen prüfen Erkennung, Sprachtrennung und Rangfolge bei KI-Erfolg und lokalem Ersatz.
- Im Browser Sammlung einschalten, zwei unterschiedliche Texte mit demselben Fehler prüfen, Übersicht öffnen und einen Fund ausschließen. Das Muster verliert die Markierung „wiederkehrend“. Nach Löschen und Neuladen bleibt die Übersicht leer.
- Im Browser einen Ausdruck mit mehreren Tippunterbrechungen übersetzen, eine Alternative auswählen und zweimal kopieren. Genau eine Anfrage erscheint. Ein Sprachtausch allein erzeugt keinen weiteren Eintrag. Eine bewusste Gegenübersetzung erscheint getrennt.
- Dasselbe Wort an zwei Tagen nachschlagen. Es erscheint als Übungsvorschlag, die Schreibfehlerquote bleibt unverändert. Eine lange E-Mail erzeugt ohne Auswahl keine Vokabelliste. Nach dem Löschen darf ein verspätetes Kopierereignis weder Anfrage noch Merkliste wiederherstellen.
- Bestehende Backend-Tests und Frontend-Build laufen weiterhin erfolgreich. README dokumentiert Einrichtung, gespeicherte Daten, Grenzen der Erkennung und Löschung.

## Nächster Ausbau für gezieltes Training

Aus häufigen Schreibfehlern und gemerkten oder wiederholt nachgeschlagenen Wendungen neue Übungssätze erstellen und über „Üben“ in der Detailansicht anbieten. Übungsversuche separat mit Regel- oder Ausdrucksschlüssel, Sprachrichtung, Aufgabentyp, Zeitpunkt und Ergebnis speichern. So kann die App später zwischen häufigen Schreibfehlern und bereits sicher gelösten Übungen unterscheiden. Für diesen Schritt werden keine früheren Nutzertexte benötigt.
