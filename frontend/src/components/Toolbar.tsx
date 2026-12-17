import { useEffect, useRef, useState } from "react";
import { Database, BookOpenText, CircleHelp, Download, Languages, Loader2, Mic, Moon, Redo2, SearchCheck, Settings, Square, Sun, Undo2, X } from "lucide-react";
import type { AnalysisMode, ModelOption, OpenCodeModel, WritingStyle } from "../types";
import { ModelSettings } from "./ModelSettings";

interface ToolbarProps {
  onDatabase: () => void;
  style: WritingStyle;
  model: OpenCodeModel | "";
  mode: AnalysisMode;
  models: ModelOption[];
  modelStorageError?: string;
  onModelSave: (option: ModelOption, previousId?: OpenCodeModel) => string | undefined;
  onModelRemove: (id: OpenCodeModel) => string | undefined;
  canUndo: boolean;
  canRedo: boolean;
  isChecking: boolean;
  onStyleChange: (style: WritingStyle) => void;
  onModelChange: (model: OpenCodeModel) => void;
  onCheck: () => void;
  onCheckPointer: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onExport: (format: "txt" | "doc") => void;
  onDictate: () => void;
  audioDevices: Array<{ deviceId: string; label: string }>;
  selectedAudioDeviceId: string;
  onAudioDeviceChange: (deviceId: string) => void;
  onAudioDevicesRequest: () => void;
  audioLevel: number;
  isRecording: boolean;
  isTranscribing: boolean;
}

export function Toolbar({
  onDatabase,
  style,
  model,
  mode,
  models,
  modelStorageError,
  onModelSave,
  onModelRemove,
  canUndo,
  canRedo,
  isChecking,
  onStyleChange,
  onModelChange,
  onCheck,
  onCheckPointer,
  onUndo,
  onRedo,
  onExport,
  onDictate,
  audioDevices,
  selectedAudioDeviceId,
  onAudioDeviceChange,
  onAudioDevicesRequest,
  audioLevel,
  isRecording,
  isTranscribing,
}: ToolbarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("theme") as "light" | "dark") || "light";
    }
    return "light";
  });
  const settingsRef = useRef<HTMLDivElement>(null);
  const shortcutsRef = useRef<HTMLDivElement>(null);
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!settingsOpen) return;
    function closeOutside(event: PointerEvent | FocusEvent) {
      if (settingsRef.current && !settingsRef.current.contains(event.target as Node)) {
        setSettingsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setSettingsOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [settingsOpen]);

  useEffect(() => {
    if (!shortcutsOpen) return;
    function closeOutside(event: PointerEvent | FocusEvent) {
      if (shortcutsRef.current && !shortcutsRef.current.contains(event.target as Node)) {
        setShortcutsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setShortcutsOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [shortcutsOpen]);

  return (
    <header className="toolbar">
      <div className="toolbarInner">
        <div className="brand">
          <span className="brandMark" aria-hidden="true">
            <span>SM</span>
          </span>
          <div>
            <strong>Schreibmentor</strong>
            <p>{"Prüfen, Lektorieren & Übersetzen"}</p>
          </div>
        </div>

        <div className="toolbarControls">
          <label className="styleControl">
            <span>Tonalität</span>
            <select value={style} onChange={(event) => onStyleChange(event.target.value as WritingStyle)}>
              <option>Neutral</option>
              <option>Formell</option>
              <option>Locker</option>
              <option>Akademisch</option>
            </select>
          </label>

          <span className="toolbarDivider" aria-hidden="true" />

          <div className="historyGroup" aria-label="Bearbeitungsverlauf">
            <button type="button" className="iconButton" onClick={onUndo} disabled={!canUndo} title="Rückgängig" aria-label="Rückgängig">
              <Undo2 size={16} />
            </button>
            <button type="button" className="iconButton" onClick={onRedo} disabled={!canRedo} title="Wiederholen" aria-label="Wiederholen">
              <Redo2 size={16} />
            </button>
          </div>

          <div className="audioCaptureGroup">
            <div
              className={`audioMeter${isRecording ? " audioMeterActive" : ""}`}
              role="meter"
              aria-label="Mikrofonpegel"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(audioLevel * 100)}
              title={isRecording ? "Aktueller Mikrofonpegel" : "Mikrofonpegel während der Aufnahme"}
            >
              {[0.12, 0.3, 0.5, 0.72].map((threshold) => (
                <i key={threshold} className={audioLevel >= threshold ? "audioMeterBarOn" : undefined} />
              ))}
            </div>

            <button
              type="button"
              className={`iconButton${isRecording ? " recordingActive" : ""}`}
              onClick={onDictate}
              disabled={isTranscribing}
              title={isRecording ? "Aufnahme stoppen" : "Text diktieren"}
              aria-label={isRecording ? "Aufnahme stoppen" : "Text diktieren"}
            >
              {isTranscribing ? (
                <Loader2 size={16} className="spin" />
              ) : isRecording ? (
                <Square size={16} />
              ) : (
                <Mic size={16} />
              )}
            </button>
          </div>

          <div className="exportGroup">
            <button type="button" className="iconButton" onClick={() => onExport("txt")} title="Als TXT exportieren" aria-label="Als TXT exportieren">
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

          <span className="toolbarDivider" aria-hidden="true" />

          <button
            id="check-button"
            type="button"
            className={`primaryButton${mode === "Lektorieren" ? " editorialButton" : ""}`}
            onClick={onCheck}
            onPointerDown={onCheckPointer}
            disabled={isChecking || !model}
          >
            {isChecking ? (
              <Loader2 size={16} className="spin" />
            ) : mode === "Lektorieren" ? (
              <BookOpenText size={16} />
            ) : mode === "Übersetzen" ? (
              <Languages size={16} />
            ) : (
              <SearchCheck size={16} />
            )}
            {isChecking
              ? mode === "Lektorieren"
                ? "Text wird lektoriert …"
                : mode === "Übersetzen"
                  ? "Text wird übersetzt …"
                  : "Text wird geprüft …"
              : mode === "Lektorieren"
                ? "Text lektorieren"
                : mode === "Übersetzen"
                  ? "Text übersetzen"
                  : "Text prüfen"}
          </button>
        </div>

        <div className="toolbarUtilities">
          <button type="button" className="databaseButton" onClick={onDatabase} aria-haspopup="dialog">
            <Database size={15}/> database
          </button>
          <div className="settingsGroup" ref={settingsRef}>
              <button
                type="button"
                className={`iconButton settingsToggle${settingsOpen ? " settingsToggleActive" : ""}`}
                onClick={() => setSettingsOpen((open) => !open)}
                title={`Einstellungen – Modell: ${models.find((option) => option.id === model)?.displayName ?? "Kein Modell ausgewählt"}`}
                aria-label="Einstellungen"
                aria-haspopup="true"
                aria-expanded={settingsOpen}
              >
                <Settings size={16} />
              </button>
              {settingsOpen && (
                <div className="settingsMenu">
                  <div className="settingsMenuHeader">
                    <strong>Einstellungen</strong>
                    <span>Analysemodell und Audioeingang festlegen.</span>
                  </div>
                  <ModelSettings model={model} models={models} storageError={modelStorageError} onModelChange={onModelChange} onModelSave={onModelSave} onModelRemove={onModelRemove} />
                  <label className="settingsAudioControl">
                    <span>Mikrofon</span>
                    <select
                      aria-label="Mikrofon auswählen"
                      value={selectedAudioDeviceId}
                      onPointerDown={onAudioDevicesRequest}
                      onChange={(event) => onAudioDeviceChange(event.target.value)}
                      disabled={isRecording || isTranscribing}
                    >
                      <option value="">Systemstandard</option>
                      {audioDevices.map((device, index) => (
                        <option key={device.deviceId} value={device.deviceId}>
                          {device.label || `Mikrofon ${index + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
            </div>

            <button
              type="button"
              className="iconButton"
              onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
              title={theme === "light" ? "Dunkelmodus aktivieren" : "Hellmodus aktivieren"}
              aria-label={theme === "light" ? "Dunkelmodus" : "Hellmodus"}
            >
              {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
            </button>

          <div className="shortcutsGroup" ref={shortcutsRef}>
            <button
              type="button"
              className="iconButton"
              onClick={() => setShortcutsOpen((open) => !open)}
              title="Tastenkürzel anzeigen"
              aria-label="Tastenkürzel"
              aria-expanded={shortcutsOpen}
            >
              <CircleHelp size={16} />
            </button>
            {shortcutsOpen && (
              <div className="shortcutsMenu">
                <div className="shortcutsMenuHeader">
                  <strong>Tastenkürzel</strong>
                  <span>Die wichtigsten Shortcuts auf einen Blick.</span>
                </div>
                <div className="shortcutsList">
                  <div className="shortcutRow">
                    <kbd>F2</kbd>
                    <span>Ausgangstext fokussieren</span>
                  </div>
                  <div className="shortcutRow">
                    <kbd>{isMac ? "⌘" : "Strg"} + <kbd>↵</kbd></kbd>
                    <span>Text prüfen / lektorieren / übersetzen</span>
                  </div>
                  <div className="shortcutRow">
                    <kbd>{isMac ? "⌘" : "Strg"} + <kbd>Z</kbd></kbd>
                    <span>Rückgängig</span>
                  </div>
                  <div className="shortcutRow">
                    <kbd>{isMac ? "⌘⇧" : "Strg+Umschalt"} + <kbd>Z</kbd></kbd>
                    <span>Wiederholen</span>
                  </div>
                  <div className="shortcutRow">
                    <kbd>Esc</kbd>
                    <span>Dialoge schließen / Vim-Normalmodus</span>
                  </div>
                  <div className="shortcutRow">
                    <kbd>h j k l · w b e</kbd>
                    <span>Vim: bewegen · gg / G für Zeilenanfang/-ende</span>
                  </div>
                  <div className="shortcutRow">
                    <kbd>dd · yy · p · u</kbd>
                    <span>Vim: Zeile löschen, kopieren, einfügen, rückgängig</span>
                  </div>
                  <div className="shortcutRow">
                    <kbd>i · a · o</kbd>
                    <span>Vim: Einfügen vor/nach Cursor oder neue Zeile</span>
                  </div>
                  <div className="shortcutRow">
                    <kbd>Tab</kbd>
                    <span>Nächstes Element fokussieren</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
