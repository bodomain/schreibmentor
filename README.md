# Deutscher Schreibassistent

Ein Duden-Mentor inspirierter Schreibassistent fuer deutsche Texte mit React/TypeScript im Frontend und FastAPI im Backend.

## Funktionen

- Textanalyse fuer Rechtschreibung, Grammatik, Zeichensetzung und Stil
- Varianten DE, AT und CH
- Korrekturstile Neutral, Formell, Locker und Akademisch
- Live-Vorschau mit farbigen Hervorhebungen
- Detailpanel mit Accept/Reject fuer einzelne Vorschlaege
- 1-Klick-Korrektur fuer eindeutige Fehler
- Undo/Redo, Zeichenzahl, Lesbarkeitsscore
- Umformulierungsvarianten, Synonym-Endpoint und TXT/DOC-Export
- OpenCode-Anbindung ueber `OPENCODE_API_KEY` oder `OPENCODE_GO_API_KEY`

## Backend starten

```bash
cd backend
python3 -m pip install -r requirements.txt
python3 -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Die API ist danach unter `http://127.0.0.1:8000` erreichbar. FastAPI stellt die Dokumentation unter `/docs` bereit.

## Mit Docker starten

Das Projekt nutzt zwei Container:

- `backend`: FastAPI + Python unter Port `8000` im Compose-Netzwerk
- `frontend`: nginx liefert den React-Build aus und proxyt `/api` zum Backend

Diese Trennung haelt Python- und Node-Builds sauber getrennt und bildet die spaetere Produktionsstruktur besser ab als ein einzelner All-in-one-Container. Beide Container nutzen Host-Networking: FastAPI hoert auf `127.0.0.1:8000`, nginx hoert auf `127.0.0.1:5173` und proxyt `/api` zu `127.0.0.1:8000`. Das vermeidet Docker-Bridge-Probleme beim OpenCode-Zugriff.

```bash
cp .env.example .env
# optional: OPENCODE_GO_API_KEY in .env setzen
docker compose up --build
```

Die App ist danach unter `http://localhost:5173` erreichbar. Der Browser spricht nur nginx an; nginx leitet `/api/*` intern an FastAPI weiter.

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
```

`OPENCODE_API_URL` und `OPENCODE_MODEL` haben diese Werte bereits als Defaults. Ohne Key nutzt das Backend lokale Heuristiken.
`OPENCODE_ENABLE_CHECK_LLM=true` sendet bei "Pruefen" zusaetzlich eine OpenCode-Anfrage. Lokale Treffer bleiben immer erhalten; wenn OpenCode nicht rechtzeitig antwortet, werden lokale Treffer zurueckgegeben.

## Frontend starten

```bash
cd frontend
npm install
npm run dev
```

Das Frontend laeuft standardmaessig unter `http://localhost:5173` und nutzt `http://localhost:8000` als API. Fuer eine andere API-Basis kann `VITE_API_BASE` gesetzt werden.

## Produktionsbuild

```bash
cd frontend
npm run build
```

## API

- `POST /api/check`
- `POST /api/correct`
- `POST /api/rephrase`
- `GET /api/synonyms?word=...`

Ohne OpenCode-Key verwendet das Backend deterministische lokale Heuristiken, damit die Anwendung sofort nutzbar bleibt.
