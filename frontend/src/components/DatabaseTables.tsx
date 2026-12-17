import { SavedText, type TextChange } from "./SavedText";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, RefreshCw, Search } from "lucide-react";
import { database } from "../services/learning";

const tables = {
  checks: "Textprüfungen",
  findings: "Fehlermuster je Prüfung",
  translation_requests: "Übersetzungsanfragen",
  translation_items: "Ausdrücke je Anfrage",
  vocabulary_preferences: "Wortschatz",
  reviews: "Übungsversuche",
  learning_settings: "Einstellungen",
};
type TableName = keyof typeof tables;
type Page = {
  columns: string[];
  rows: Record<string, string | number | boolean | TextChange[] | null>[];
  total: number;
  sort: string;
  order: "asc" | "desc";
};

const links: Partial<Record<TableName, [string, TableName]>> = {
  checks: ["id", "findings"],
  findings: ["check_id", "checks"],
  translation_requests: ["id", "translation_items"],
  translation_items: ["request_id", "translation_requests"],
};

type GridProps = {
  name: TableName;
  query: string;
  onSort: (column: string, descending: boolean) => void;
  onLink: (name: TableName, value: string) => void;
};

function Grid({ name, query, onSort, onLink }: GridProps) {
  const [selected, setSelected] = useState<string>();
  const [page, setPage] = useState<Page>();
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const link = links[name];
  const count = page?.rows.length ?? 0;
  const more = page && count < page.total;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    database<Page>(`/tables/${name}?${query}&offset=${offset}`).then(result => {
      if (!active) return;
      setPage(prev => ({ ...result, rows: [...(prev?.rows ?? []), ...result.rows] }));
    }).catch(e => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [name, query, offset, retry]);

  useEffect(() => {
    if (!more || loading || error || !sentinel.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setOffset(count);
    }, { root: viewport.current, rootMargin: "0px 0px 160px" });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [more, count, loading, error]);

  return <>
    {selected && <SavedText area={name === "checks" ? "writing" : "translation"}
      id={selected} close={() => setSelected(undefined)}/>}
    <div className="learnLine tableInfo">
      <span role="status">{page && `${count} von ${page.total} Zeilen`}{loading && " Lädt …"}</span>
      {link && <span>Über <code>{link[0]}</code> zu <code>{link[1]}</code></span>}
    </div>
    <div className="tableViewport" ref={viewport} tabIndex={0} role="region" aria-label={name}>
      {page && <table aria-label={name}>
        <thead><tr>
          <th scope="col">#</th>
          {page.columns.map(column => {
            const sorted = page.sort === column;
            const descending = page.order === "desc";
            const Icon = !sorted ? ArrowUpDown : descending ? ArrowDown : ArrowUp;
            return <th scope="col" key={column} aria-sort={sorted ? descending ? "descending" : "ascending" : "none"}>
              <button onClick={() => onSort(column, sorted && !descending)}>
                {column}<Icon size={14} aria-hidden="true"/>
              </button>
            </th>;
          })}
        </tr></thead>
        <tbody>{page.rows.map((row, i) => <tr key={i}>
          <th scope="row">{i+1}</th>
          {page.columns.map(column => {
            const value = row[column];
            if (value !== null && ["original_text", "corrected_text", "explanation", "errors"].includes(column)) {
              const preview = Array.isArray(value) ? JSON.stringify(value) : String(value);
              return <td key={column}>
                <button className="textPreview" title="Gesamten Eintrag anzeigen"
                  onClick={() => setSelected(String(row.id))}>
                  <span>{preview || "–"}</span>
                </button>
              </td>;
            }
            return <td key={column}>
              {link && column === link[0]
                ? <button className="rowLink" title={`In ${link[1]} anzeigen`}
                    onClick={() => onLink(link[1], String(value))}>{String(value)}</button>
                : value === null ? <em>NULL</em> : String(value)}
            </td>;
          })}
        </tr>)}</tbody>
      </table>}
      {page && !count && <div className="learnEmpty">{page.total === 0 && query.includes("q=") ?
        "Keine passenden Zeilen." : "Diese Tabelle ist leer."}</div>}
      {error ? <div role="alert">{error} <button onClick={() => setRetry(n => n+1)}>Erneut versuchen</button></div>
        : more && <div ref={sentinel} className="tableMore">
          <button disabled={loading} onClick={() => setOffset(count)}>Weitere Zeilen laden</button>
        </div>}
    </div>
  </>;
}

export function DatabaseTables() {
  const [name, setName] = useState<TableName>("checks");
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("");
  const [descending, setDescending] = useState(false);
  const [revision, refresh] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(input.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [input]);

  function select(next: TableName, value = "") {
    setName(next);
    setInput(value);
    setSearch(value);
    setSort("");
  }

  const params = new URLSearchParams();
  if (search) params.set("q", search);
  if (sort) {
    params.set("sort", sort);
    params.set("order", descending ? "desc" : "asc");
  }
  const query = params.toString();

  return <section className="tableBrowser">
    <div className="learnActions">
      <select aria-label="Tabelle" value={name} onChange={e => select(e.target.value as TableName)}>
        {Object.entries(tables).map(([key, title]) =>
          <option value={key} key={key}>{key} · {title}</option>)}
      </select>
      <label className="recordSearch">
        <Search size={16}/>
        <input aria-label="Tabelle durchsuchen" type="search" value={input} maxLength={100}
          placeholder="Alle Spalten durchsuchen" onChange={e => setInput(e.target.value)}/>
      </label>
      <button aria-label="Tabelle aktualisieren" title="Aktualisieren" onClick={() => refresh(n => n+1)}>
        <RefreshCw size={16}/>
      </button>
    </div>
    <Grid key={name + ":" + query + ":" + revision} name={name} query={query}
      onSort={(col, desc) => { setSort(col); setDescending(desc); }} onLink={select}/>
  </section>;
}
