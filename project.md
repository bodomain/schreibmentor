Basierend auf dem Duden Schreibassistenten habe ich einen umfassenden Prompt für deinen Coding-Agenten erstellt:

---

## Prompt für Coding-Agenten: Deutscher Schreibassistent (Duden-Klon)

**Projekt:** Entwicklung eines KI-gestützten Schreibassistenten für deutsche Texte

### Technologie-Stack
- **Frontend:** React mit TypeScript
- **Backend:** FastAPI (Python)
- **KI-Integration:** OpenCode API (über API Key)

### Kernfunktionalitäten

**1. Textanalyse & Korrektur**
- Rechtschreibprüfung (inkl. länderspezifischer Varianten: DE, AT, CH)
- Grammatikprüfung
- Zeichensetzung prüfen
- Stilanalyse (Füllwörter, Wortwiederholungen, Redundanzen)
- Lesbarkeitsanalyse

**2. KI-Features**
- 1-Klick-Gesamtkorrektur
- Satzweise Umformulierungsvorschläge
- Synonymvorschläge
- Stilverbesserungen auf Knopfdruck

**3. Benutzeroberfläche**
- Texteditor mit Live-Vorschau
- Fehler/Verbesserungen visuell hervorheben (verschiedene Farben für verschiedene Kategorien)
- Hover-Tooltips mit Erklärungen und Korrekturvorschlägen
- Undo/Redo-Funktionalität
- Zeichenzähler
- Korrektur-Stile auswählbar (z.B. "Formell", "Locker", "Akademisch")

### API-Architektur (FastAPI)

**Endpoints:**
```
POST /api/check
- Input: Text, Spracheinstellung (DE/AT/CH), Korrekturstil
- Output: Liste von Fehlern/Verbesserungen mit Position, Kategorie, Erklärung, Vorschlägen

POST /api/correct
- Input: Text, Spracheinstellung, Korrekturstil
- Output: Vollständig korrigierter Text

POST /api/rephrase
- Input: Satz/Textabschnitt, gewünschter Stil
- Output: Umformulierte Varianten

GET /api/synonyms
- Input: Wort
- Output: Liste von Synonymen
```

### KI-Integration (OpenCode API)

**Prompt-Design für Textanalyse:**
```
Du bist ein Experte für deutsche Sprache und Rechtschreibung. Analysiere den folgenden Text auf:
1. Rechtschreibfehler
2. Grammatikfehler
3. Zeichensetzungsfehler
4. Stilprobleme (Füllwörter, Wiederholungen, komplexe Sätze)

Für jedes Problem gib zurück:
- Position (Start- und Endindex im Text)
- Kategorie (Rechtschreibung/Grammatik/Zeichensetzung/Stil)
- Schweregrad (Fehler/Warnung/Vorschlag)
- Erklärung des Problems
- Korrekturvorschläge (Liste)
- Begründung für die Korrektur

Berücksichtige die deutsche Rechtschreibung für: {land}
Text: {text}
```

### Projektstruktur

```
/backend
  /app
    main.py              # FastAPI App
    /routers
      text_analysis.py   # Textanalyse-Endpoints
      correction.py      # Korrektur-Endpoints
    /services
      opencode_client.py # OpenCode API Client
      text_processor.py  # Textverarbeitung
    /models
      schemas.py         # Pydantic Models
    /prompts
      analysis.py        # Prompt-Templates
/frontend
  /src
    /components
      TextEditor.tsx     # Haupteditor
      ErrorHighlight.tsx # Fehler-Hervorhebung
      SuggestionPanel.tsx# Vorschlags-Panel
      Toolbar.tsx        # Toolbar mit Einstellungen
    /services
      api.ts             # API-Calls
    /types
      index.ts           # TypeScript Types
```

### UI/UX-Anforderungen

**Editor-Bereich:**
- Rich-Text-Editor mit Syntax-Highlighting für Fehler
- Farbcodierung: Rot (Rechtschreibung), Orange (Grammatik), Gelb (Stil), Blau (Zeichensetzung)
- Klickbare Fehler öffnen Detail-Panel

**Sidebar/Panel:**
- Liste aller gefundenen Probleme
- Filter nach Kategorie
- "Alle korrigieren"-Button
- Einzelne Korrektur-Vorschläge mit Accept/Reject

**Toolbar:**
- Sprachauswahl (DE/AT/CH)
- Korrekturstil-Dropdown
- Zeichenanzahl-Anzeige
- Export-Funktionen (TXT, DOCX)

### Implementierungs-Priorität

**Phase 1 (MVP):**
1. Backend mit FastAPI aufsetzen
2. OpenCode API Integration
3. Einfacher Texteditor mit Rechtschreibprüfung
4. Fehler-Anzeige und Einzelkorrektur

**Phase 2:**
5. Grammatik- und Zeichensetzungsprüfung
6. Stilanalyse
7. 1-Klick-Gesamtkorrektur
8. Undo/Redo

**Phase 3:**
9. Synonym-Vorschläge
10. Umformulierungsfunktion
11. Erweiterte UI-Features
12. Export-Funktionen

### Technische Hinweise
- Verwende Streaming für lange Textanalysen
- Implementiere Request-Caching für wiederholte Anfragen
- Rate-Limiting für API-Calls
- Error-Handling für API-Ausfälle
- Responsive Design für Desktop und Tablet

---

Dieser Prompt gibt dem Coding-Agenten eine klare Roadmap für die Implementierung. Soll ich einzelne Teile weiter spezifizieren oder anpassen?