import { SavedText } from "./SavedText";
import { useEffect, useRef, useState } from "react";
import { BookOpenCheck, Languages, RefreshCw, Search, SpellCheck } from "lucide-react";
import { database } from "../services/learning";

const kinds = {
  writing: { name: "Prüfung", icon: SpellCheck },
  translation: { name: "Übersetzung", icon: Languages },
  review: { name: "Übung", icon: BookOpenCheck },
};
const triggers: Record<string, string> = {
  accept: "Übernommen", manual: "Manuell", copy: "Kopiert", alternative: "Alternative gewählt", bookmark: "Gemerkter Ausdruck",
};
type Entry = {
  id: string;
  has_text: boolean;
  kind: keyof typeof kinds;
  created_at: string;
  scope: string;
  word_count: number | null;
  origin: string;
  known: boolean | null;
  due_at: string | null;
  items: Array<{
    prompt: string; answer: string; category?: string; hits?: number;
    excluded?: boolean; status?: string;
  }>;
};
type Page = { entries: Entry[]; more: boolean };

const timestamp = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });

function RecordRow({ entry }: { entry: Entry }) {
  const [showText, setShowText] = useState(false);
  const { name, icon: Icon } = kinds[entry.kind];
  const origin = entry.kind === "review" ? (entry.known ? "Gewusst" : "Noch üben")
    : triggers[entry.origin] ?? entry.origin;
  return <article className="recordRow">
    <span className="recordIcon"><Icon size={18}/></span>
    <div>
      <div className="learnLine">
        <strong>{name} · {entry.scope.replace("-", " → ")}</strong>
        <time dateTime={entry.created_at}>{timestamp.format(new Date(entry.created_at))}</time>
      </div>
      <p>{origin}
        {entry.word_count !== null && ` · ${entry.word_count} ${entry.word_count === 1 ? "Wort" : "Wörter"}`}
        {entry.due_at && " · Wiederholung angesetzt für " + timestamp.format(new Date(entry.due_at))}
      </p>
      {!entry.items.length && <p>{entry.kind === "writing" ? "Kein Fehlermuster zugeordnet" : "Kein Ausdruck zugeordnet"}</p>}
      {entry.items.map(item => <div className="recordItem" key={item.prompt + item.answer}>
        <span>{entry.kind === "writing" && item.answer && "Beispiel · "}{item.prompt}{item.answer && " → " + item.answer}</span>
        <span>{item.category}{item.hits && ` · ${item.hits} Treffer`}{item.excluded && " · Ausgeschlossen"}
          {item.status === "saved" && "Gemerkt"}{item.status === "hidden" && "Ausgeblendet"}</span>
      </div>)}
      {entry.has_text && <button className="showSaved" onClick={() => setShowText(true)}>Text anzeigen</button>}
      {showText && entry.kind !== "review" &&
        <SavedText area={entry.kind} id={entry.id} close={() => setShowText(false)}/>}
    </div>
  </article>;
}

function RecordList({ query }: { query: string }) {
  const [rows, setRows] = useState<Entry[]>([]);
  const [cursor, setCursor] = useState("");
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    database<Page>("/events?" + query + cursor).then(page => {
      if (!active) return;
      setRows(prev => [...prev, ...page.entries]);
      setMore(page.more);
    }).catch(e => {
      if (active) setError(e.message);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query, cursor, retry]);

  function loadMore() {
    const row = rows[rows.length - 1];
    if (!row || loading || !more) return;
    setCursor("&" + new URLSearchParams({
      before: row.created_at, before_id: row.id, before_kind: row.kind,
    }));
  }

  useEffect(() => {
    if (!next.current || loading || !more || error) return;
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) loadMore();
    }, { root: list.current, rootMargin: "0px 0px 180px" });
    observer.observe(next.current);
    return () => observer.disconnect();
  }, [loading, more, rows, error]);

  return <>
    <p role="status">{rows.length} {rows.length === 1 ? "Eintrag" : "Einträge"} geladen
      {loading && " · Lädt …"}</p>
    <div ref={list} className="recordList" tabIndex={0} role="region" aria-label="Gespeicherte Einträge">
      {rows.map(row => <RecordRow key={row.kind + row.id} entry={row}/>)}
      {!rows.length && !loading && !error && <div className="learnEmpty">
        <strong>Keine Einträge gefunden</strong>
        <p>Prüfe deine Filter oder aktiviere die Sammlung unter Schreiben oder Übersetzen.</p>
      </div>}
      {error ? <div role="alert">{error} <button onClick={() => setRetry(n => n+1)}>Erneut versuchen</button></div>
        : more && !loading && <button ref={next} onClick={loadMore}>Weitere Einträge laden</button>}
    </div>
  </>;
}

export function DatabaseBrowser() {
  const [kind, setKind] = useState("");
  const [scope, setScope] = useState("");
  const [days, setDays] = useState("0");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [version, refresh] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(text.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [text]);

  const params = new URLSearchParams({ days, q: search });
  if (kind) params.set("kind", kind);
  if (scope) params.set("scope", scope);
  const query = params.toString();

  return <section className="recordBrowser">
    <div className="learnActions">
      <label className="recordSearch">
        <Search size={16}/>
        <input type="search" aria-label="Fehlermuster und Wortpaare suchen" placeholder="Muster oder Wort suchen"
          maxLength={100} value={text} onChange={e => setText(e.target.value)}/>
      </label>
      <button onClick={() => refresh(n => n+1)} aria-label="Aktualisieren" title="Aktualisieren"><RefreshCw size={15}/></button>
    </div>
    <div className="learnActions">
      <select aria-label="Eintragsart" value={kind} onChange={e => {
        setKind(e.target.value);
        if ((e.target.value === "writing" && scope.includes("-")) ||
            (e.target.value === "translation" && !scope.includes("-"))) setScope("");
      }}>
        <option value="">Alle Einträge</option><option value="writing">Prüfungen</option>
        <option value="translation">Übersetzungen</option><option value="review">Übungen</option>
      </select>
      <select aria-label="Sprache oder Richtung" value={scope} onChange={e => setScope(e.target.value)}>
        <option value="">Alle Sprachen</option>
        {kind !== "translation" && <><option value="DE">Deutsch</option><option value="EN">Englisch</option></>}
        {kind !== "writing" && <><option value="DE-EN">DE → EN</option><option value="EN-DE">EN → DE</option></>}
      </select>
      <select aria-label="Zeitraum" value={days} onChange={e => setDays(e.target.value)}>
        <option value="0">Gesamt</option><option value="7">7 Tage</option><option value="30">30 Tage</option>
      </select>
      {(text || kind || scope || days !== "0") && <button onClick={() => {
        setKind(""); setScope(""); setDays("0"); setText(""); setSearch("");
      }}>Zurücksetzen</button>}
    </div>
    <RecordList key={query + ":" + version} query={query}/>
  </section>;
}
