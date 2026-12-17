import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { database, type Area } from "../services/learning";

export type TextChange = { original: string; correction: string; start: number; end: number };
type Saved = {
  original_text: string;
  corrected_text: string;
  explanation: string;
  errors?: TextChange[];
};

export function SavedText({ area, id, close }: { area: Area; id: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<Saved>();
  const [error, setError] = useState("");
  useEffect(() => {
    ref.current?.showModal();
    let active = true;
    database<Saved>(`/texts/${area}/${id}`).then(result => {
      if (active) setData(result);
    }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [area, id]);

  return createPortal(<dialog className="learning savedText" ref={ref} aria-labelledby="savedTitle"
    onClose={e => { e.stopPropagation(); close(); }}>
    <header className="learnLine">
      <h2 id="savedTitle">{area === "writing" ? "Gespeicherte Prüfung" : "Gespeicherte Übersetzung"}</h2>
      <button onClick={() => ref.current?.close()} aria-label="Textansicht schließen"><X size={18}/></button>
    </header>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p role="status">Text wird geladen …</p>}
    {data && <>
      <div className="savedVersions">
        <section><h3>Eingabetext</h3><p>{data.original_text}</p></section>
        <section><h3>Übernommene Fassung</h3><p>{data.corrected_text}</p></section>
      </div>
      {data.errors && <section>
        <h3>Änderungen ({data.errors.length})</h3>
        {!data.errors.length && <p>Der Text wurde unverändert übernommen.</p>}
        {data.errors.map(change => <div key={change.start} className="savedChange">
          {change.original && <del>{change.original}</del>}
          {change.original && change.correction && " → "}
          {change.correction && <ins>{change.correction}</ins>}
          <span> · Zeichen {change.start + 1}</span>
        </div>)}
      </section>}
      <section><h3>Erklärung zur ursprünglichen Antwort</h3>
        <p>{data.explanation || "Keine Erklärung vorhanden."}</p>
      </section>
    </>}
  </dialog>, document.body);
}
