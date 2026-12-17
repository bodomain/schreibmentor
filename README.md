# Schreibmentor

Ein Duden-Mentor inspirierter Schreibassistent fuer deutsche und englische Texte mit React/TypeScript im Frontend und FastAPI im Backend.

## Funktionen

Mit **F2** springst du in allen drei Modi zum Ausgangstext. Cursorposition, Auswahl und Vim-Modus bleiben erhalten.

- Textanalyse fuer Rechtschreibung, Grammatik, Zeichensetzung und Stil
- Rueckfragen zu den Hinweisen einer Pruefung oder eines Lektorats
- Eigener Lektoratsmodus fuer Ausdruck, Stil und Lesbarkeit mit begruendeten Kommentaren und Formulierungsvorschlaegen
- Sprachprüfung und Lektorat für deutsche und englische Texte
- DeepL-ähnlicher Übersetzungsmodus nur Deutsch ↔ Englisch mit Schnellwahl DE-DE, EN-EN, DE-EN und EN-DE, Sprachtausch und Live-Übersetzung beim Tippen
- Alternative Übersetzungsvorschläge, Kopieren in die Zwischenablage und Vorlesen der Übersetzung
- Korrekturstile Neutral, Formell, Locker und Akademisch
- Live-Vorschau mit farbigen Hervorhebungen
- Detailpanel mit Accept/Reject fuer einzelne Vorschlaege
- 1-Klick-Korrektur fuer eindeutige Fehler
- Undo/Redo, Zeichenzahl, Lesbarkeitsscore
- Umformulierungsvarianten, Synonym-Endpoint und TXT/DOC-Export
- OpenAI-gestuetzte Vorlesefunktion fuer die korrigierte oder lektorierte Fassung
- OpenCode-Anbindung ueber `OPENCODE_API_KEY` oder `OPENCODE_GO_API_KEY`

## Persönliches Sprachtraining

Unter **database** in der Werkzeugleiste lässt sich die Sammlung für **Schreiben** und **Übersetzen** getrennt aktivieren. Beide Bereiche sind anfangs ausgeschaltet. Diese lokale Installation verwendet ein gemeinsames Profil ohne Anmeldung. Alle Personen mit lokalem Zugriff auf die API haben Zugriff auf dieses Profil.

- **Tabellen** öffnet die sieben PostgreSQL-Tabellen der App mit ihren Originalspalten und gespeicherten Werten im Lesemodus. Die Kopfzeile sortiert, die Suche filtert alle Spalten und beim Scrollen laden weitere Zeilen nach. Die ID einer Prüfung oder Übersetzung öffnet die verknüpften Zeilen in `findings` oder `translation_items`.
- **Daten durchsuchen** öffnet den chronologischen Verlauf von Prüfungen, Übersetzungen und Übungsversuchen. Weitere Einträge laden beim Scrollen automatisch nach. Filter grenzen die Liste nach Art, Sprache oder Richtung und Zeitraum ein. Die Suche erfasst beide Seiten der gespeicherten Wortpaare sowie Fehlermuster und Kategorien. Einträge ohne Zuordnung bleiben im ungefilterten Verlauf sichtbar.
- **Schreiben** zählt erst die erste mit **Übernehmen** bestätigte Prüfung pro Entwurf und Sprache. Leeren des Editors, vollständiges Ersetzen durch Einfügen oder Neuladen beginnt einen neuen Entwurf. Die App vergleicht den Ausgangstext mit der übernommenen Fassung. Sie erkennt unter anderem Kommaänderungen, Groß- und Kleinschreibung, Wortwiederholungen, bekannte Verwechslungen und bestimmte Artikel- und Verbformen. Ähnliche Wortformen können mehrere Ursachen haben und werden daher nur allgemein erfasst. Angezeigte Beispiele stammen aus dem Katalog. „Kein Fehlermuster zugeordnet“ lässt offen, ob der Text fehlerfrei war. „Verlauf“ erlaubt das Ausschließen einzelner Funde.
- **Übersetzen** speichert DE → EN und EN → DE erst beim Klick auf **Übernehmen**. Manuelle und automatische Anfragen, Kopieren und die Wahl einer Alternative lösen keine Speicherung aus. „Beim Übernehmen merken“ wählt Ausdrücke bis zur Bestätigung vor. Der Beispieltext ist ausgenommen. Für kurze Anfragen erkennt die App Einträge aus einem festen zweisprachigen Katalog. Bei längeren Texten lassen sich erkannte Ausdrücke einzeln merken. Andere Anfragen fließen nur in die Summen ein.
- **Üben** zeigt Lernkarten mit Selbstbewertung. „Noch üben“ legt die nächste Wiederholung auf zehn Minuten. „Gewusst“ verlängert den Abstand über 1, 3, 7 und 14 bis auf 30 Tage. Der Zeitraum der Statistik bezieht sich auf Prüfungen und Anfragen. Gemerkte Karten und Übungsergebnisse bleiben über den gesamten Verlauf sichtbar.
- PostgreSQL speichert Zeitpunkte, Wortzahlen, Sprache, technische IDs, Regel- und Katalogschlüssel sowie Bewertungen. Bei aktivierter Sammlung speichert „Übernehmen“ auch den vollständigen Eingabetext, die übernommene Fassung und die Erklärung der ursprünglichen Antwort lokal im Klartext. Bei Prüfungen enthält `errors` die konkreten Textänderungen mit nullbasierten Zeichenpositionen. Die Endposition ist exklusiv. Übersetzungen gelten nicht als Fehler. Audiodateien werden nicht in der Lerndatenbank gespeichert. Die Verarbeitung durch das gewählte Sprachmodell bleibt unverändert. „Pausieren“ erhält die Daten. „Alle Lerndaten löschen“ entfernt die Einträge beider Bereiche und deaktiviert die Sammlung.

In **database → Tabellen** öffnen Textzellen in `checks` und `translation_requests` die Detailansicht. Im Verlauf heißt die Schaltfläche „Text anzeigen“. Bei älteren Einträgen bleiben die Textspalten leer. Beim ersten Zugriff ergänzt `backend/app/services/accepted_text.sql` die Spalten automatisch.

## Backend starten

```bash
cd backend
python3 -m pip install -r requirements.txt
python3 -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8618
```

Die API ist danach unter `http://127.0.0.1:8618` erreichbar. FastAPI stellt die Dokumentation unter `/docs` bereit.

Die Ports sind bewusst untypisch gewaehlt, damit sie nicht mit Standardports anderer Tools kollidieren (z. B. Next.js/React `3000`, Flask `5000`, Vite `5173`, Django/FastAPI `8000`):

- Backend (FastAPI): `8618`
- Frontend (Vite dev / nginx): `8619`

## Mit Docker starten

Das Projekt nutzt drei Container. Die Dienste sind nur über die lokale Loopback-Adresse erreichbar.

- `postgres` speichert das Lernprofil im Volume `learning_data` und lauscht auf Port `8620`.
- `backend` stellt FastAPI auf Port `8618` bereit.
- `frontend`: nginx liefert den React-Build aus und proxyt `/api` zum Backend

Diese Trennung haelt Python- und Node-Builds sauber getrennt und bildet die spaetere Produktionsstruktur besser ab als ein einzelner All-in-one-Container. Alle Container nutzen Host-Networking: FastAPI hoert auf `127.0.0.1:8618`, nginx hoert auf `127.0.0.1:8619` und proxyt `/api` zu `127.0.0.1:8618`. Das vermeidet Docker-Bridge-Probleme beim OpenCode-Zugriff.

Das Backend verwendet feste DNS-Server (`1.1.1.1` und `1.0.0.1`), damit ein WLAN- oder Routerwechsel keine veralteten DNS-Adressen im laufenden Container hinterlässt. Die Server lassen sich über `BACKEND_DNS_PRIMARY` und `BACKEND_DNS_SECONDARY` in `.env` ändern. Danach `docker compose up -d` ausführen, damit der Container mit der neuen DNS-Konfiguration erstellt wird. Verbindungs- und Antwortzeitüberschreitungen werden in der App getrennt von API-Schlüsselfehlern angezeigt.

```bash
./start.sh
```

Beim ersten Start ergänzt das Skript in `.env` ein zufälliges `POSTGRES_PASSWORD`. Das Passwort zusammen mit dem Volume aufbewahren. Bei einem vorhandenen Datenbestand ändert ein neuer Wert in der Datei das Datenbankpasswort nicht. Für einen Start ohne Compose kann `DATABASE_URL` auf eine eigene PostgreSQL-Datenbank mit Rechten zum Erstellen von Tabellen zeigen. Beim ersten Zugriff wird das Schema aus `backend/app/services/learning.sql` angelegt. Ohne Datenbank funktionieren Editor und Sprachdienste weiter.

Die App ist danach unter `http://127.0.0.1:8619` erreichbar. Der Browser spricht nur nginx an; nginx leitet `/api/*` intern an FastAPI weiter.

Nuetzliche Befehle:

```bash
docker compose ps
docker compose logs -f backend
docker compose logs -f frontend
docker compose down
```

## OpenCode-Konfiguration

Die App liest `.env` aus dem Projektroot oder aus `backend/.env`.
Die Textprüfung, das Lektorat und Rückfragen verwenden standardmäßig `openai/gpt-6-luna` und benötigen dafür `OPENAI` oder `OPENAI_API_KEY`. Im Modellmenü lassen sich alternativ OpenCode-Modelle auswählen.
Unter **Einstellungen → Modelle verwalten** können alle Modelle einschließlich der Vorgaben bearbeitet und aus der Auswahl entfernt werden. **Modell hinzufügen** nimmt weitere Textmodelle von OpenAI, OpenCode Go und OpenCode Console auf. Dafür Anbieter und dessen Modell-ID angeben; ein Anzeigename ist optional. Die gesamte Liste und die aktuelle Auswahl werden lokal im Browser gespeichert; entfernte Vorgaben erscheinen nach dem Neuladen nicht erneut. Der API-Schlüssel des jeweiligen Anbieters bleibt in der Backend-Konfiguration.

```bash
OPENCODE_GO_API_KEY=dein_key
OPENCODE_API_URL=https://opencode.ai/inference/go/openai/v1/chat/completions
OPENCODE_ZEN_API_URL=https://opencode.ai/inference/openai/v1/chat/completions
OPENCODE_MODEL=qwen3.7-plus
OPENCODE_CHECK_TIMEOUT_SECONDS=60
OPENCODE_TRANSLATE_TIMEOUT_SECONDS=60
OPENCODE_ENABLE_CHECK_LLM=true
OPENCODE_SESSION_ID=
OPENCODE_USER_AGENT=schreibmentor/0.1
OPENAI=dein_openai_key
OPENAI_TTS_MODEL=gpt-4o-mini-tts
OPENAI_TTS_VOICE=marin
```

`OPENCODE_API_URL` und `OPENCODE_MODEL` haben diese Werte bereits als Defaults. Ohne Key nutzt das Backend lokale Heuristiken.
OpenCode nutzt die [Inference-API](https://opencode.ai/v2/docs/console/harnesses/). Das Backend wählt je nach Modell Chat Completions, Anthropic Messages (Qwen, Claude und MiniMax außer M3.1 Flash) oder OpenAI Responses (GPT, Grok und Muse). Alte `https://opencode.ai/zen/...`-URLs werden automatisch auf die neuen Endpoints umgestellt. Eigene Gateway-URLs bleiben erhalten. `OPENCODE_GO_API_KEY` wird für Go bevorzugt, `OPENCODE_API_KEY` für OpenCode Console; wenn nur einer gesetzt ist, wird er für beide verwendet. Go-Anfragen senden weiterhin einen stabilen `x-opencode-session`-Header. Abgelaufene Schlüssel und andere Anbieterfehler werden in den Hinweisen angezeigt.
`OPENCODE_ENABLE_CHECK_LLM=true` sendet bei "Pruefen" zusaetzlich eine OpenCode-Anfrage. Lokale Treffer bleiben immer erhalten; wenn OpenCode nicht rechtzeitig antwortet, werden lokale Treffer zurueckgegeben.

## Frontend starten

```bash
cd frontend
npm install
npm run dev
```

Das Frontend laeuft standardmaessig unter `http://localhost:8619` und nutzt `http://localhost:8618` als API. Fuer eine andere API-Basis kann `VITE_API_BASE` gesetzt werden.

## Produktionsbuild

```bash
cd frontend
npm run build
```

## API

- `POST /api/check`
- `POST /api/followup` mit Frage, Prüfungskontext und bisherigem Verlauf; liefert `{ "answer": "..." }`
- `POST /api/translate` mit `text`, `source_language` (`DE`, `EN` oder `AUTO`), `target_language` (`DE` oder `EN`), `style`, `model` und optional `alternatives`; liefert `{ "translation": "...", "detected_source_language": "...", "alternatives": [...], "explanation": "..." }`
- `POST /api/correct`
- `POST /api/rephrase`
- `POST /api/transcribe`
- `POST /api/speech` mit `{ "text": "...", "language": "DE" }`; liefert `audio/mpeg`
- `GET /api/synonyms?word=...`

Ohne OpenCode-Key verwendet das Backend deterministische lokale Heuristiken, damit die Anwendung sofort nutzbar bleibt.
Transkription und Sprachausgabe benoetigen einen OpenAI-Key in `OPENAI` oder `OPENAI_API_KEY`. Die Sprachausgabe nutzt standardmaessig `gpt-4o-mini-tts` mit der Stimme `marin`; Modell, Stimme, Endpoint und Timeout lassen sich ueber die `OPENAI_TTS_*`-Variablen aus `.env.example` anpassen. Lange Ergebnisse werden im Browser abschnittsweise erzeugt und abgespielt; Audiodaten werden nicht dauerhaft gespeichert.


## Tests für das Lernprofil

Im Backend führt `python -m pytest` die Tests aus. Mit `TEST_DATABASE_URL` für eine separate PostgreSQL-Testdatenbank laufen zusätzlich die Integrationstests. Sie erstellen und löschen pro Test ein eigenes Schema. Der Frontend-Build wird mit `npm run build` im Verzeichnis `frontend` geprüft.
