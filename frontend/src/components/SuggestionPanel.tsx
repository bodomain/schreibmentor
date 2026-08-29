import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Gauge, Loader2, MessageSquareText, Pause, Play, ScanText, Square, Volume2 } from "lucide-react";
import type { AnalysisMode, EditorialComment, Language, TextRevision } from "../types";
import { diffWords } from "../utils/diff";
import { useSpeechPlayback } from "../hooks/useSpeechPlayback";
import { Toggle } from "./Toggle";
import { LanguageSwitch } from "./LanguageSwitch";

const MIN_EXPLANATION_HEIGHT = 110;
const MAX_EXPLANATION_HEIGHT = 560;
const EXPLANATION_HEIGHT_STORAGE_KEY = "explanationPanelHeight";

function clampExplanationHeight(height: number): number {
  return Math.max(MIN_EXPLANATION_HEIGHT, Math.min(MAX_EXPLANATION_HEIGHT, Math.round(height)));
}

function getStoredExplanationHeight(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const value = localStorage.getItem(EXPLANATION_HEIGHT_STORAGE_KEY);
    if (!value) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? clampExplanationHeight(parsed) : null;
  } catch {
    return null;
  }
}

function storeExplanationHeight(height: number | null) {
  try {
    if (height === null) localStorage.removeItem(EXPLANATION_HEIGHT_STORAGE_KEY);
    else localStorage.setItem(EXPLANATION_HEIGHT_STORAGE_KEY, String(height));
  } catch {
    // Resizing still works for the current session when storage is unavailable.
  }
}

interface SuggestionPanelProps {
  explanation: string;
  correctedText: string;
  comments: EditorialComment[];
  mode: AnalysisMode;
  targetLanguage: Language;
  isTranslation: boolean;
  isChecking: boolean;
  revision: TextRevision | null;
  stats: {
    characters: number;
    words: number;
    sentences: number;
  };
  onUseCorrection: () => void;
  onTargetLanguageChange: (language: Language) => void;
}

export function SuggestionPanel({
  explanation,
  correctedText,
  comments,
  mode,
  targetLanguage,
  isTranslation,
  isChecking,
  revision,
  stats,
  onUseCorrection,
  onTargetLanguageChange,
}: SuggestionPanelProps) {
  const [showMarks, setShowMarks] = useState(true);
  const [showChanges, setShowChanges] = useState(true);
  const [explanationHeight, setExplanationHeight] = useState<number | null>(getStoredExplanationHeight);
  const [isResizingExplanation, setIsResizingExplanation] = useState(false);
  const explanationRef = useRef<HTMLElement>(null);
  const resizeStartRef = useRef({ pointerY: 0, height: MIN_EXPLANATION_HEIGHT });
  const speech = useSpeechPlayback(correctedText, targetLanguage);

  const segments = useMemo(
    () => (revision && !isTranslation ? diffWords(revision.original, revision.corrected) : null),
    [isTranslation, revision],
  );

  useEffect(() => {
    if (!isResizingExplanation) return;

    function handlePointerMove(event: PointerEvent) {
      const { pointerY, height } = resizeStartRef.current;
      setExplanationHeight(clampExplanationHeight(height + pointerY - event.clientY));
    }

    function handlePointerUp() {
      setIsResizingExplanation(false);
      setExplanationHeight((current) => {
        storeExplanationHeight(current);
        return current;
      });
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    }

    document.addEventListener("pointermove", handlePointerMove);
    document.addEventListener("pointerup", handlePointerUp);
    return () => {
      document.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("pointerup", handlePointerUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizingExplanation]);

  function startExplanationResize(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    const currentHeight = explanationRef.current?.getBoundingClientRect().height ?? MIN_EXPLANATION_HEIGHT;
    resizeStartRef.current = {
      pointerY: event.clientY,
      height: clampExplanationHeight(currentHeight),
    };
    setIsResizingExplanation(true);
    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
  }

  function resizeExplanationWithKeyboard(event: React.KeyboardEvent<HTMLDivElement>) {
    const currentHeight = explanationHeight ?? explanationRef.current?.getBoundingClientRect().height ?? MIN_EXPLANATION_HEIGHT;
    let nextHeight: number | null = null;
    if (event.key === "ArrowUp") nextHeight = currentHeight + 24;
    else if (event.key === "ArrowDown") nextHeight = currentHeight - 24;
    else if (event.key === "Home") nextHeight = MIN_EXPLANATION_HEIGHT;
    else if (event.key === "End") nextHeight = MAX_EXPLANATION_HEIGHT;
    if (nextHeight === null) return;
    event.preventDefault();
    const clamped = clampExplanationHeight(nextHeight);
    setExplanationHeight(clamped);
    storeExplanationHeight(clamped);
  }

  function resetExplanationHeight() {
    setExplanationHeight(null);
    storeExplanationHeight(null);
  }

  return (
    <aside className="sidePanel">
      <section className="panel statsCard" aria-label="Textprofil">
        <div className="statsHeading">
          <span className="panelIcon statsIcon" aria-hidden="true">
            <Gauge size={16} />
          </span>
          <div>
            <p className="panelKicker">Dokument</p>
            <h2 className="panelTitle">Statistik</h2>
          </div>
        </div>
        <div className="statsValues">
          <div className="stat">
            <strong>{stats.words.toLocaleString("de-DE")}</strong>
            <span>Wörter</span>
          </div>
          <div className="stat">
            <strong>{stats.characters.toLocaleString("de-DE")}</strong>
            <span>Zeichen</span>
          </div>
          <div className="stat">
            <strong>{stats.sentences.toLocaleString("de-DE")}</strong>
            <span>Sätze</span>
          </div>
        </div>
      </section>

      <section className="panel resultCard" aria-label={mode === "Lektorieren" ? "Lektoratsfassung" : "Korrigierte Fassung"}>
        <header className="panelHeader">
          <div className="resultHeaderTop">
            <div className="panelHeading">
              <span className="panelIcon resultIcon" aria-hidden="true">
                <ScanText size={16} />
              </span>
              <div>
                <p className="panelKicker">Ergebnis</p>
                <h2 className="panelTitle">{mode === "Lektorieren" ? "Lektorierte Fassung" : "Korrigierte Fassung"}</h2>
              </div>
            </div>
            <div className="resultHeaderActions">
              {isChecking && <Loader2 size={16} className="spin" aria-label="Prüfung läuft" />}
              <LanguageSwitch
                language={targetLanguage}
                label="Sprache der korrigierten Fassung"
                disabled={isChecking}
                onChange={onTargetLanguageChange}
              />
            </div>
          </div>
          {isTranslation ? (
            <div className="translationModeHint">Korrigierte Übersetzung ohne Änderungsmarkierungen</div>
          ) : (
            <div className="panelToggles">
              <Toggle label="Markierungen" checked={showMarks} onChange={setShowMarks} disabled={segments === null} />
              <Toggle label="Änderungen" checked={showChanges} onChange={setShowChanges} disabled={segments === null} />
            </div>
          )}
        </header>
        {segments ? (
          <div
            className="diffView"
            lang={targetLanguage === "DE" ? "de" : "en"}
            aria-label="Text mit Änderungsmarkierungen"
          >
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
                <span key={index} className={classNames || undefined} style={{ animationDelay: `${index * 20}ms` }}>
                  {segment.text}
                </span>
              );
            })}
          </div>
        ) : (
          <div className="previewText" lang={targetLanguage === "DE" ? "de" : "en"}>
            {correctedText ? (
              correctedText
            ) : (
              <div className="previewEmpty">
                <strong>{mode === "Lektorieren" ? "Noch kein Lektorat" : "Noch keine Korrektur"}</strong>
                <span>
                  {mode === "Lektorieren"
                    ? "Starte das Lektorat. Die stilistisch überarbeitete Fassung erscheint anschließend hier."
                    : isTranslation
                      ? "Prüfe deinen Text. Die korrigierte Übersetzung erscheint anschließend hier."
                      : "Prüfe deinen Text. Die überarbeitete Fassung erscheint anschließend hier."}
                </span>
              </div>
            )}
          </div>
        )}
        {correctedText && (
          <footer className="resultFooter">
            <div className="speechMeta">
              <span className="speechDisclosure">
                <Volume2 size={13} aria-hidden="true" />
                KI-generierte Stimme
              </span>
              {speech.error && <span className="speechError" role="alert">{speech.error}</span>}
            </div>
            <div className="resultActions">
              <div className="speechControls" role="group" aria-label="Korrigierte Fassung vorlesen">
                <button
                  className="speechButton"
                  type="button"
                  onClick={speech.toggle}
                  disabled={isChecking || speech.state === "loading"}
                  aria-label={speech.state === "playing" ? "Vorlesen pausieren" : speech.state === "paused" ? "Vorlesen fortsetzen" : "Korrigierte Fassung vorlesen"}
                  aria-pressed={speech.state === "playing"}
                >
                  {speech.state === "loading" ? (
                    <Loader2 size={14} className="spin" aria-hidden="true" />
                  ) : speech.state === "playing" ? (
                    <Pause size={14} aria-hidden="true" />
                  ) : (
                    <Play size={14} aria-hidden="true" />
                  )}
                  {speech.state === "loading" ? "Wird geladen" : speech.state === "playing" ? "Pause" : speech.state === "paused" ? "Fortsetzen" : "Vorlesen"}
                </button>
                <button
                  className="speechStopButton"
                  type="button"
                  onClick={speech.stop}
                  disabled={speech.state === "idle"}
                  aria-label="Vorlesen stoppen"
                  title="Vorlesen stoppen"
                >
                  <Square size={12} aria-hidden="true" />
                </button>
              </div>
              <button className="darkButton" type="button" onClick={onUseCorrection}>
                <Check size={15} />
                Übernehmen
              </button>
            </div>
          </footer>
        )}
      </section>

      <section
        className={`panel explainCard${comments.length ? " editorialCommentsCard" : ""}`}
        ref={explanationRef}
        style={explanationHeight === null ? undefined : { height: `${explanationHeight}px` }}
        aria-label={mode === "Lektorieren" ? "Lektoratskommentare" : "Erläuterung der Korrekturen"}
      >
        <div
          className={`explainResizeHandle${isResizingExplanation ? " explainResizeHandleActive" : ""}`}
          onPointerDown={startExplanationResize}
          onKeyDown={resizeExplanationWithKeyboard}
          onDoubleClick={resetExplanationHeight}
          role="separator"
          tabIndex={0}
          aria-orientation="horizontal"
          aria-label="Hinweisbereich vergrößern oder verkleinern"
          aria-valuemin={MIN_EXPLANATION_HEIGHT}
          aria-valuemax={MAX_EXPLANATION_HEIGHT}
          aria-valuenow={Math.round(explanationHeight ?? MIN_EXPLANATION_HEIGHT)}
          title="Ziehen zum Vergrößern · Doppelklick zum Zurücksetzen"
        >
          <span aria-hidden="true" />
        </div>
        <div className="explainHeading">
          <MessageSquareText size={16} aria-hidden="true" />
          <h2 className="panelTitle">{mode === "Lektorieren" ? "Lektoratskommentare" : "Hinweise zur Prüfung"}</h2>
        </div>
        <p className="explanationSummary">{explanation}</p>
        {comments.length > 0 && (
          <div className="editorialComments">
            {comments.map((comment, index) => (
              <article className="editorialComment" key={`${comment.category}-${comment.title}-${index}`}>
                <div className="commentHeader">
                  <span className={`commentCategory category${comment.category}`}>{comment.category}</span>
                  <h3>{comment.title}</h3>
                </div>
                <p>{comment.comment}</p>
                {(comment.original || comment.suggestion) && (
                  <div className="commentRewrite">
                    {comment.original && (
                      <span>
                        <small>Original</small>
                        <del>{comment.original}</del>
                      </span>
                    )}
                    {comment.suggestion && (
                      <span>
                        <small>Vorschlag</small>
                        <ins>{comment.suggestion}</ins>
                      </span>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </aside>
  );
}
