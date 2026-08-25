interface TextEditorProps {
  text: string;
  onTextChange: (text: string) => void;
}

export function TextEditor({ text, onTextChange }: TextEditorProps) {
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
        placeholder="Füge hier deinen deutschen Text ein …"
      />
    </section>
  );
}
