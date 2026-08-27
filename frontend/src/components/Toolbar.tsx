import { useEffect, useRef, useState } from "react";
import { Download, FileText, Loader2, Redo2, SearchCheck, Settings, Undo2 } from "lucide-react";
import type { Locale, ModelOption, OpenCodeModel, WritingStyle } from "../types";

interface ToolbarProps {
  locale: Locale;
  style: WritingStyle;
  model: OpenCodeModel;
  models: ModelOption[];
  characters: number;
  canUndo: boolean;
  canRedo: boolean;
  isChecking: boolean;
  onLocaleChange: (locale: Locale) => void;
  onStyleChange: (style: WritingStyle) => void;
  onModelChange: (model: OpenCodeModel) => void;
  onCheck: () => void;
  onCheckPointer: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onExport: (format: "txt" | "doc") => void;
}

export function Toolbar({
  locale,
  style,
  model,
  models,
  characters,
  canUndo,
  canRedo,
  isChecking,
  onLocaleChange,
  onStyleChange,
  onModelChange,
  onCheck,
  onCheckPointer,
  onUndo,
  onRedo,
  onExport,
}: ToolbarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!settingsOpen) return;
    function handlePointerDown(event: PointerEvent) {
      if (settingsRef.current && !settingsRef.current.contains(event.target as Node)) {
        setSettingsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setSettingsOpen(false);
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [settingsOpen]);

  return (
    <header className="toolbar">
      <div className="brand">
        <span className="brandMark">D</span>
        <div>
          <p>Deutscher Schreibassistent</p>
          <strong>Schreibmentor</strong>
        </div>
      </div>

      <div className="toolbarControls">
        <div className="settingsGroup" ref={settingsRef}>
          <button
            type="button"
            className={`iconButton settingsToggle${settingsOpen ? " settingsToggleActive" : ""}`}
            onClick={() => setSettingsOpen((open) => !open)}
            title={`Einstellungen – Modell: ${models.find((option) => option.id === model)?.displayName ?? model}`}
            aria-haspopup="true"
            aria-expanded={settingsOpen}
          >
            <Settings size={16} />
          </button>
          {settingsOpen && (
            <div className="settingsMenu">
              <label>
                <span>Modell</span>
                <select
                  className="modelSelect"
                  value={model}
                  onChange={(event) => onModelChange(event.target.value as OpenCodeModel)}
                >
                  {models.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.displayName}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>

        <label>
          <span>Variante</span>
          <select value={locale} onChange={(event) => onLocaleChange(event.target.value as Locale)}>
            <option value="DE">DE</option>
            <option value="AT">AT</option>
            <option value="CH">CH</option>
          </select>
        </label>

        <label>
          <span>Stil</span>
          <select value={style} onChange={(event) => onStyleChange(event.target.value as WritingStyle)}>
            <option>Neutral</option>
            <option>Formell</option>
            <option>Locker</option>
            <option>Akademisch</option>
          </select>
        </label>

        <div className="counter" title="Zeichenanzahl">
          <FileText size={14} />
          {characters.toLocaleString("de-DE")}
        </div>

        <button type="button" className="iconButton" onClick={onUndo} disabled={!canUndo} title="Rückgängig">
          <Undo2 size={16} />
        </button>
        <button type="button" className="iconButton" onClick={onRedo} disabled={!canRedo} title="Wiederholen">
          <Redo2 size={16} />
        </button>

        <button
          id="check-button"
          type="button"
          className="primaryButton"
          onClick={onCheck}
          onPointerDown={onCheckPointer}
          disabled={isChecking}
        >
          {isChecking ? <Loader2 size={16} className="spin" /> : <SearchCheck size={16} />}
          {isChecking ? "Prüft …" : "Prüfen"}
        </button>

        <div className="exportGroup">
          <button type="button" className="iconButton" onClick={() => onExport("txt")} title="Als TXT exportieren">
            <Download size={16} />
          </button>
          <button
            type="button"
            className="docButton"
            onClick={() => onExport("doc")}
            title="Als Word-kompatibles DOC exportieren"
          >
            DOC
          </button>
        </div>
      </div>
    </header>
  );
}
