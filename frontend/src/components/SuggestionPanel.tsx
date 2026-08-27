import { useMemo, useState } from "react";
import { Check, Loader2, Sparkles } from "lucide-react";
import type { TextRevision } from "../types";
import { diffWords } from "../utils/diff";
import { Toggle } from "./Toggle";

interface SuggestionPanelProps {
  explanation: string;
  correctedText: string;
  isChecking: boolean;
  revision: TextRevision | null;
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
  revision,
  stats,
  onUseCorrection,
}: SuggestionPanelProps) {
  const [showMarks, setShowMarks] = useState(true);
  const [showChanges, setShowChanges] = useState(true);

  const segments = useMemo(
    () => (revision ? diffWords(revision.original, revision.corrected) : null),
    [revision],
  );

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
          <div className="panelToggles">
            <Toggle label="Markierungen" checked={showMarks} onChange={setShowMarks} disabled={segments === null} />
            <Toggle label="Änderungen" checked={showChanges} onChange={setShowChanges} disabled={segments === null} />
          </div>
          {isChecking && <Loader2 size={14} className="spin" />}
        </header>
        {segments ? (
          <div className="diffView" aria-label="Text mit Änderungsmarkierungen">
            {segments.map((segment, index) => {
              if (segment.type === "delete" && !showChanges) return null;
              const classNames = [
                segment.type === "delete" ? "diffDelete" : "",
                segment.type === "insert" ? "diffInsert" : "",
                segment.type !== "equal" && showMarks ? "diffMarked" : "",
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <span key={index} className={classNames || undefined}>
                  {segment.text}
                </span>
              );
            })}
          </div>
        ) : (
          <div className="previewText">
            {correctedText ? (
              correctedText
            ) : (
              <div className="previewEmpty">
                <Sparkles size={20} />
                Nach der Prüfung erscheint die korrigierte Fassung hier.
              </div>
            )}
          </div>
        )}
        {correctedText && (
          <footer className="resultFooter">
            <button className="darkButton" type="button" onClick={onUseCorrection}>
              <Check size={15} />
              Übernehmen
            </button>
          </footer>
        )}
      </section>

      <section className="panel explainCard" aria-label="Erläuterung der Korrekturen">
        <h2 className="panelTitle">Erläuterung</h2>
        <p>{explanation}</p>
      </section>
    </aside>
  );
}
