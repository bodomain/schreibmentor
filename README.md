# Schreibmentor

Ein Duden-Mentor inspirierter Schreibassistent fuer deutsche und englische Texte mit React/TypeScript im Frontend und FastAPI im Backend.

## Funktionen

- Textanalyse fuer Rechtschreibung, Grammatik, Zeichensetzung und Stil
- Eigener Lektoratsmodus fuer Ausdruck, Stil und Lesbarkeit mit begruendeten Kommentaren und Formulierungsvorschlaegen
- Sprachprüfung und Lektorat für deutsche und englische Texte
- Korrekturstile Neutral, Formell, Locker und Akademisch
- Live-Vorschau mit farbigen Hervorhebungen
- Detailpanel mit Accept/Reject fuer einzelne Vorschlaege
- 1-Klick-Korrektur fuer eindeutige Fehler
- Undo/Redo, Zeichenzahl, Lesbarkeitsscore
- Umformulierungsvarianten, Synonym-Endpoint und TXT/DOC-Export
- OpenAI-gestuetzte Vorlesefunktion fuer die korrigierte oder lektorierte Fassung
- OpenCode-Anbindung ueber `OPENCODE_API_KEY` oder `OPENCODE_GO_API_KEY`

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

Das Projekt nutzt zwei Container:

- `backend`: FastAPI + Python unter Port `8618` im Compose-Netzwerk
- `frontend`: nginx liefert den React-Build aus und proxyt `/api` zum Backend

Diese Trennung haelt Python- und Node-Builds sauber getrennt und bildet die spaetere Produktionsstruktur besser ab als ein einzelner All-in-one-Container. Beide Container nutzen Host-Networking: FastAPI hoert auf `127.0.0.1:8618`, nginx hoert auf `127.0.0.1:8619` und proxyt `/api` zu `127.0.0.1:8618`. Das vermeidet Docker-Bridge-Probleme beim OpenCode-Zugriff.

```bash
cp .env.example .env
# optional: OPENCODE_GO_API_KEY in .env setzen
docker compose up --build
```

Die App ist danach unter `http://localhost:8619` erreichbar. Der Browser spricht nur nginx an; nginx leitet `/api/*` intern an FastAPI weiter.

Nuetzliche Befehle:

```bash
docker compose ps
docker compose logs -f backend
docker compose logs -f frontend
docker compose down
```

## OpenCode-Konfiguration

Die App liest `.env` aus dem Projektroot oder aus `backend/.env`.

```bash
OPENCODE_GO_API_KEY=dein_key
OPENCODE_API_URL=https://opencode.ai/zen/go/v1/chat/completions
OPENCODE_MODEL=qwen3.7-plus
OPENCODE_CHECK_TIMEOUT_SECONDS=60
OPENCODE_ENABLE_CHECK_LLM=true
OPENAI=dein_openai_key
OPENAI_TTS_MODEL=gpt-4o-mini-tts
OPENAI_TTS_VOICE=marin
```

`OPENCODE_API_URL` und `OPENCODE_MODEL` haben diese Werte bereits als Defaults. Ohne Key nutzt das Backend lokale Heuristiken.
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
- `POST /api/correct`
- `POST /api/rephrase`
- `POST /api/transcribe`
- `POST /api/speech` mit `{ "text": "...", "language": "DE" }`; liefert `audio/mpeg`
- `GET /api/synonyms?word=...`

Ohne OpenCode-Key verwendet das Backend deterministische lokale Heuristiken, damit die Anwendung sofort nutzbar bleibt.
Transkription und Sprachausgabe benoetigen einen OpenAI-Key in `OPENAI` oder `OPENAI_API_KEY`. Die Sprachausgabe nutzt standardmaessig `gpt-4o-mini-tts` mit der Stimme `marin`; Modell, Stimme, Endpoint und Timeout lassen sich ueber die `OPENAI_TTS_*`-Variablen aus `.env.example` anpassen. Lange Ergebnisse werden im Browser abschnittsweise erzeugt und abgespielt; Audiodaten werden nicht dauerhaft gespeichert.
