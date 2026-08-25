import { Check, Loader2, Sparkles } from "lucide-react";

interface SuggestionPanelProps {
  explanation: string;
  correctedText: string;
  isChecking: boolean;
  stats: {
    characters: number;
    words: number;
    sentences: number;
  };
  onUseCorrection: () => void;
}

export function SuggestionPanel({
  explanation,
  correctedText,
  isChecking,
  stats,
  onUseCorrection,
}: SuggestionPanelProps) {
  return (
    <aside className="sidePanel">
      <div className="panel statsCard">
        <div className="stat">
          <span>Wörter</span>
          <strong>{stats.words.toLocaleString("de-DE")}</strong>
        </div>
        <div className="stat">
          <span>Zeichen</span>
          <strong>{stats.characters.toLocaleString("de-DE")}</strong>
        </div>
        <div className="stat">
          <span>Sätze</span>
          <strong>{stats.sentences.toLocaleString("de-DE")}</strong>
        </div>
      </div>

      <section className="panel resultCard" aria-label="Korrigierte Fassung">
        <header className="panelHeader">
          <h2 className="panelTitle">
            Korrigierte Fassung
            {isChecking && <Loader2 size={14} className="spin" style={{ marginLeft: 8, verticalAlign: "-2px" }} />}
          </h2>
          <button className="darkButton" type="button" onClick={onUseCorrection}>
            <Check size={15} />
            Übernehmen
          </button>
        </header>
        {correctedText ? (
          <div className="previewText">{correctedText}</div>
        ) : (
          <div className="previewText">
            <div className="previewEmpty">
              <Sparkles size={20} />
              Nach der Prüfung erscheint die korrigierte Fassung hier.
            </div>
          </div>
        )}
      </section>

      <section className="panel explainCard" aria-label="Erläuterung der Korrekturen">
        <h2 className="panelTitle">Erläuterung</h2>
        <p>{explanation}</p>
      </section>
    </aside>
  );
}
