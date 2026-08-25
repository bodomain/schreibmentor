import { useRef, useState } from "react";
import type { CheckResponse, Locale, OpenCodeModel, WritingStyle } from "./types";
import { checkText } from "./services/api";
import { TextEditor } from "./components/TextEditor";
import { Toolbar } from "./components/Toolbar";
import { SuggestionPanel } from "./components/SuggestionPanel";
import { modelOptions } from "./modelOptions";

const starterText =
  "Das ist ein sehr sehr wichtiger Text, der eigentlich zeigen soll, wie gut dieser Schreibassistent funktioniert. Im Vorraus prüft er Standart-Fehler und macht Vorschläge.";

function computeStats(value: string) {
  const words = value.trim() ? value.trim().split(/\s+/).length : 0;
  const sentences = value.split(/[.!?]+(?:\s|$)/).filter((part) => part.trim().length > 0).length;
  return { characters: value.length, words, sentences };
}

export function App() {
  const [text, setText] = useState(starterText);
  const [locale, setLocale] = useState<Locale>("DE");
  const [style, setStyle] = useState<WritingStyle>("Neutral");
  const [model, setModel] = useState<OpenCodeModel>("opencode-go/qwen3.7-plus");
  const [analysis, setAnalysis] = useState<CheckResponse>({
    corrected_text: "",
    explanation: "Noch keine Prüfung gestartet. Schreibe oder füge einen Text ein und klicke auf „Prüfen“.",
    stats: computeStats(starterText),
  });
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [statusMessage, setStatusMessage] = useState<string | undefined>();
  const lastCheckTriggerAt = useRef(0);

  function commitText(nextText: string) {
    setUndoStack((stack) => [...stack.slice(-24), text]);
    setRedoStack([]);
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
        <TextEditor text={text} onTextChange={commitText} />
        <SuggestionPanel
          explanation={analysis.explanation}
          correctedText={analysis.corrected_text}
          isChecking={isChecking}
          stats={computeStats(text)}
          onUseCorrection={() => commitText(analysis.corrected_text)}
        />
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
