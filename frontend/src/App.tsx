import { useRef, useState, useEffect } from "react";
import type { CheckResponse, Locale, OpenCodeModel, TextRevision, WritingStyle } from "./types";
import { checkText } from "./services/api";
import { TextEditor } from "./components/TextEditor";
import { Toolbar } from "./components/Toolbar";
import { SuggestionPanel } from "./components/SuggestionPanel";
import { DEFAULT_MODEL, modelOptions } from "./modelOptions";

const starterText =
  "Das ist ein sehr sehr wichtiger Text, der eigentlich zeigen soll, wie gut dieser Schreibassistent funktioniert. Im Vorraus prüft er Standart-Fehler und macht Vorschläge.";

const INITIAL_SPLIT = 0.62;
const MIN_SPLIT = 0.25;
const MAX_SPLIT = 0.85;

function getStoredSplit(): number {
  if (typeof window === "undefined") return INITIAL_SPLIT;
  try {
    const stored = localStorage.getItem("splitRatio");
    if (stored) {
      const parsed = parseFloat(stored);
      if (!Number.isNaN(parsed) && parsed >= MIN_SPLIT && parsed <= MAX_SPLIT) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return INITIAL_SPLIT;
}

function storeSplit(ratio: number) {
  try {
    localStorage.setItem("splitRatio", String(ratio));
  } catch {
    // ignore
  }
}

function computeStats(value: string) {
  const words = value.trim() ? value.trim().split(/\s+/).length : 0;
  const sentences = value.split(/[.!?]+(?:\s|$)/).filter((part) => part.trim().length > 0).length;
  return { characters: value.length, words, sentences };
}

export function App() {
  const [text, setText] = useState(starterText);
  const [locale, setLocale] = useState<Locale>("DE");
  const [style, setStyle] = useState<WritingStyle>("Neutral");
  const [model, setModel] = useState<OpenCodeModel>(DEFAULT_MODEL);
  const [analysis, setAnalysis] = useState<CheckResponse>({
    corrected_text: "",
    explanation: "Noch keine Prüfung gestartet. Schreibe oder füge einen Text ein und klicke auf „Prüfen“.",
    stats: computeStats(starterText),
  });
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [isChecking, setIsChecking] = useState(false);
  const [revision, setRevision] = useState<TextRevision | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [statusMessage, setStatusMessage] = useState<string | undefined>();
  const [splitRatio, setSplitRatio] = useState<number>(getStoredSplit);
  const [isResizing, setIsResizing] = useState(false);
  const lastCheckTriggerAt = useRef(0);

  useEffect(() => {
    storeSplit(splitRatio);
  }, [splitRatio]);

  function handleResizeStart(event: React.PointerEvent) {
    event.preventDefault();
    setIsResizing(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }

  useEffect(() => {
    if (!isResizing) return;
    function onPointerMove(event: PointerEvent) {
      const container = document.querySelector(".workspace") as HTMLElement;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const newRatio = (event.clientX - rect.left) / rect.width;
      const clamped = Math.max(MIN_SPLIT, Math.min(MAX_SPLIT, newRatio));
      setSplitRatio(clamped);
    }
    function onPointerUp() {
      setIsResizing(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    }
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    return () => {
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerUp);
    };
  }, [isResizing]);

  function commitText(nextText: string) {
    setUndoStack((stack) => [...stack.slice(-24), text]);
    setRedoStack([]);
    setRevision(null);
    setText(nextText);
  }

  async function runCheck(nextText = text) {
    if (isChecking) return;
    setIsChecking(true);
    setError(undefined);
    setStatusMessage("Prüfung gestartet …");
    try {
      const payload = await checkText(nextText, locale, style, model);
      setAnalysis(payload);
      setRevision(
        payload.corrected_text && payload.corrected_text !== nextText
          ? { original: nextText, corrected: payload.corrected_text }
          : null,
      );
      setStatusMessage("Prüfung abgeschlossen.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unbekannter Fehler");
    } finally {
      setIsChecking(false);
    }
  }

  function triggerCheckFromButton() {
    const now = Date.now();
    if (now - lastCheckTriggerAt.current < 500) return;
    lastCheckTriggerAt.current = now;
    runCheck();
  }

  function undo() {
    const previous = undoStack[undoStack.length - 1];
    if (previous === undefined) return;
    setRedoStack((stack) => [...stack, text]);
    setUndoStack((stack) => stack.slice(0, -1));
    setText(previous);
  }

  function redo() {
    const next = redoStack[redoStack.length - 1];
    if (next === undefined) return;
    setUndoStack((stack) => [...stack, text]);
    setRedoStack((stack) => stack.slice(0, -1));
    setText(next);
  }

  function exportFile(format: "txt" | "doc") {
    const content =
      format === "txt"
        ? text
        : `<html><head><meta charset="utf-8"></head><body><main>${text
            .split("\n")
            .map((line) => `<p>${escapeHtml(line)}</p>`)
            .join("")}</main></body></html>`;
    const blob = new Blob([content], {
      type: format === "txt" ? "text/plain;charset=utf-8" : "application/msword;charset=utf-8",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = format === "txt" ? "text.txt" : "text.doc";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <main className="appShell">
      <Toolbar
        locale={locale}
        style={style}
        model={model}
        models={modelOptions}
        characters={text.length}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        isChecking={isChecking}
        onLocaleChange={setLocale}
        onStyleChange={setStyle}
        onModelChange={setModel}
        onCheck={triggerCheckFromButton}
        onCheckPointer={triggerCheckFromButton}
        onUndo={undo}
        onRedo={redo}
        onExport={exportFile}
      />

      {error && <div className="errorBanner">{error}</div>}
      {statusMessage && !error && <div className="statusBanner">{statusMessage}</div>}

      <section className="workspace">
        <div className="editorPane" style={{ flex: `${splitRatio} 1 0%` }}>
          <TextEditor text={text} onTextChange={commitText} onCheck={triggerCheckFromButton} />
        </div>
        <div
          className="resizeHandle"
          onPointerDown={handleResizeStart}
          aria-label="Bereiche vergrößern/verkleinern"
          role="separator"
          aria-orientation="vertical"
          tabIndex={0}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <line x1="12" y1="4" x2="12" y2="20" />
            <line x1="8" y1="12" x2="16" y2="12" />
          </svg>
        </div>
        <aside className="sidePanel" style={{ flex: `${1 - splitRatio} 1 0%` }}>
          <SuggestionPanel
            explanation={analysis.explanation}
            correctedText={analysis.corrected_text}
            isChecking={isChecking}
            revision={revision}
            stats={computeStats(text)}
            onUseCorrection={() => commitText(analysis.corrected_text)}
          />
        </aside>
      </section>
    </main>
  );
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const map: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return map[character];
  });
}
