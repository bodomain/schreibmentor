import type { AnalysisMode, Language } from "../types";
import { htmlLang } from "../languages";
import { LanguageSwitch } from "./LanguageSwitch";

interface TextEditorProps {
  text: string;
  mode: AnalysisMode;
  language: Language;
  onLanguageChange: (language: Language) => void;
  onTextChange: (text: string) => void;
  onCheck: () => void;
}

export function TextEditor({
  text,
  mode,
  language,
  onLanguageChange,
  onTextChange,
  onCheck,
}: TextEditorProps) {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  const checkHint = isMac ? "⌘ + ↵" : "Strg + ↵";
  const isTranslationMode = mode === "Übersetzen";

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
        className="textInput"
        value={text}
        spellCheck={false}
        onChange={(event) => onTextChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            onCheck();
          }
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
        <span className="editorFooterHint">
          {checkHint} zum{" "}
          {mode === "Lektorieren" ? "Lektorieren" : mode === "Übersetzen" ? "Übersetzen" : "Prüfen"}
        </span>
      </footer>
    </section>
  );
}
