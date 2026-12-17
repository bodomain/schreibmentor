import { useEffect } from "react";
import type { AnalysisMode, Language } from "../types";
import { htmlLang } from "../languages";
import { useVimTextarea } from "../hooks/useVimTextarea";
import { LanguageSwitch } from "./LanguageSwitch";

interface TextEditorProps {
  text: string;
  mode: AnalysisMode;
  language: Language;
  onLanguageChange: (language: Language) => void;
  onTextChange: (text: string) => void;
  onCheck: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
}

export function TextEditor({
  text,
  mode,
  language,
  onLanguageChange,
  onTextChange,
  onCheck,
  onUndo,
  onRedo,
}: TextEditorProps) {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  const checkHint = isMac ? "⌘ + ↵" : "Strg + ↵";
  const isTranslationMode = mode === "Übersetzen";
  const vim = useVimTextarea({ text, onTextChange, onUndo, onRedo });

  const { textareaRef } = vim;

  useEffect(() => {
    function focusSource(event: KeyboardEvent) {
      if (event.key !== "F2" || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
          event.defaultPrevented || event.isComposing || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      textareaRef.current?.focus();
    }
    document.addEventListener("keydown", focusSource);
    return () => document.removeEventListener("keydown", focusSource);
  }, [textareaRef]);

  return (
    <section className="panel editorCard" aria-label="Texteditor">
      <header className="panelHeader">
        <div className="panelHeading">
          <div>
            <p className="panelKicker">Eingabe</p>
            <h2 className="panelTitle">Ausgangstext</h2>
          </div>
        </div>
        <LanguageSwitch
          language={language}
          label={isTranslationMode ? "Ausgangssprache" : "Sprache des Ausgangstextes"}
          onChange={onLanguageChange}
        />
      </header>
      <textarea
        ref={textareaRef}
        aria-label="Ausgangstext"
        aria-keyshortcuts="F2"
        className={`textInput${vim.vimMode === "normal" ? " vimNormal" : ""}`}
        value={text}
        spellCheck={false}
        readOnly={vim.vimMode === "normal"}
        onChange={(event) => onTextChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            onCheck();
            return;
          }
          vim.handleKeyDown(event);
        }}
        lang={htmlLang(language)}
        placeholder={
          isTranslationMode
            ? "Text eingeben oder einfügen – die Übersetzung erscheint automatisch …"
            : language === "DE"
              ? "Füge hier deinen deutschen Ausgangstext ein …"
              : "Paste your English source text here …"
        }
      />
      <footer className="editorFooter">
        <span><strong>{words.toLocaleString("de-DE")}</strong> Wörter</span>
        <span className="editorFooterDot" aria-hidden="true">/</span>
        <span><strong>{text.length.toLocaleString("de-DE")}</strong> Zeichen</span>
        <span
          className={`vimModeBadge vimMode${vim.vimMode === "normal" ? "Normal" : "Insert"}`}
          title="Esc: Vim-Normalmodus · i: Einfügen · hjkl / w / b / gg / G"
        >
          {vim.vimMode === "normal" ? "Normal" : "Einfügen"}
        </span>
        <span className="editorFooterHint">
          {checkHint} zum{" "}
          {mode === "Lektorieren" ? "Lektorieren" : mode === "Übersetzen" ? "Übersetzen" : "Prüfen"}
        </span>
      </footer>
    </section>
  );
}
