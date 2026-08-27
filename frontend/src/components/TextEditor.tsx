interface TextEditorProps {
  text: string;
  onTextChange: (text: string) => void;
  onCheck: () => void;
}

export function TextEditor({ text, onTextChange, onCheck }: TextEditorProps) {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  const checkHint = isMac ? "⌘ + ↵" : "Strg + ↵";

  return (
    <section className="panel editorCard" aria-label="Texteditor">
      <header className="panelHeader">
        <h2 className="panelTitle">Dein Text</h2>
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
        placeholder="Füge hier deinen deutschen Text ein …"
      />
      <footer className="editorFooter">
        <span>{words.toLocaleString("de-DE")} Wörter</span>
        <span className="editorFooterDot" aria-hidden="true">·</span>
        <span>{text.length.toLocaleString("de-DE")} Zeichen</span>
        <span className="editorFooterHint">
          {checkHint} zum Prüfen
        </span>
      </footer>
    </section>
  );
}
