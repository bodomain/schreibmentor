import { DatabaseTables } from "./DatabaseTables";
import { useEffect, useRef, useState } from "react";
import { Bookmark, Database, GraduationCap, Trash2, X } from "lucide-react";
import { database, type Area, type Finding, type Item, type Profile, type Settings, type Summary } from "../services/learning";
import { DatabaseBrowser } from "./DatabaseBrowser";
import "./database.css";

type Props = {
  initialScope: string;
  onProfile: (value: Profile) => void;
  onClose: () => void;
};

function day(date: string) {
  return new Date(date).toLocaleDateString("de-DE", { day: "numeric", month: "short", year: "numeric" });
}

export function DatabaseDialog({ initialScope, onProfile, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<"overview" | "events" | "tables">("overview");
  const [scope, setScope] = useState(initialScope);
  const [days, setDays] = useState(30);
  const [profile, setProfile] = useState<Profile>();
  const [summary, setSummary] = useState<Summary>();
  const [error, setError] = useState("");
  const [revision, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState("");
  const [offset, setOffset] = useState(0);
  const [history, setHistory] = useState<Finding[]>([]);
  const [card, setCard] = useState<Item>();
  const [revealed, reveal] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [hidden, showHidden] = useState(false);
  const translating = scope.includes("-");
  const area: Area = translating ? "translation" : "writing";
  const setting = profile?.settings[area];
  const items = summary?.items.filter(i => !translating || (i.status === "hidden") === hidden) ?? [];
  const due = items.filter(i => i.answer && i.due && (i.hits || i.status === "saved") && i.status !== "hidden");
  const hits = items.reduce((sum, i) => sum + i.hits, 0);

  useEffect(() => { ref.current?.showModal(); }, []);
  useEffect(() => {
    let active = true;
    setError("");
    Promise.all([
      database<Profile>("/settings"),
      database<Summary>(`/summary?scope=${scope}&days=${days}`),
      detail ? database<Finding[]>(`/findings?key=${encodeURIComponent(detail)}&days=${days}&offset=${offset}`) : [],
    ]).then(([next, data, findings]) => {
      if (!active) return;
      setProfile(next);
      onProfile(next);
      setSummary(data);
      setHistory(findings);
    }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [scope, days, revision, detail, offset, onProfile]);

  function reset(nextScope: string, period = days) {
    setScope(nextScope);
    setDays(period);
    setSummary(undefined);
    setCard(undefined);
    setDetail("");
    setHistory([]);
    setConfirm(false);
    showHidden(false);
    refresh(n => n + 1);
  }

  async function change(path: string, method: string, body?: object, settings = false) {
    setBusy(true);
    try {
      const result = await database<Settings | true>(path, method, body);
      if (settings && result !== true && profile) {
        const updated = { ...profile, settings: result };
        setProfile(updated);
        onProfile(updated);
      }
      if (method === "DELETE") reset(scope);
      if (path === "/reviews") setCard(undefined);
      refresh(n => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Speichern fehlgeschlagen.");
    } finally { setBusy(false); }
  }

  function practice(item: Item) {
    setCard(item);
    reveal(false);
  }

  return <dialog className="learning" ref={ref} aria-labelledby="learning-title" onClose={onClose}>
    <header className="learnLine">
      <div><small><Database size={14}/> database</small><h2 id="learning-title">{view === "tables" ? "PostgreSQL-Tabellen" : view === "events" ? "Datenbankverlauf" : "Mein Sprachtraining"}</h2></div>
      <div className="learnActions">
      {!card && <>
        {view !== "overview" && <button onClick={() => setView("overview")}>Zur Übersicht</button>}
        {view !== "events" && <button onClick={() => { setView("events"); setConfirm(false); }}>Daten durchsuchen</button>}
        {view !== "tables" && <button className="solid" onClick={() => { setView("tables"); setConfirm(false); }}>Tabellen</button>}
      </>}
      <button aria-label="Schließen" onClick={() => ref.current?.close()}><X size={18}/></button></div>
    </header>
    {view === "tables" ? <DatabaseTables/> : view === "events" ? <DatabaseBrowser/> : <>
    {error && <div className="learnLine" role="alert">{error}
      <button onClick={() => reset(scope)}>Erneut versuchen</button></div>}
    {!error && !summary && <p role="status">Lerndaten werden geladen …</p>}
    {card && setting ? <section className="learnCard">
      <small>{translating ? "Übersetze" : "Korrigiere"} · {scope.replace("-", " → ")}</small>
      <h2>{card.prompt}</h2>
      {revealed ? <>
        <h3>{card.answer}</h3>
        <p>Wie sicher warst du?</p>
        <div className="learnActions">{[false,true].map(known =>
          <button key={String(known)} disabled={busy} onClick={() => change("/reviews", "POST", {
            id: crypto.randomUUID(), scope, key: card.key, known, generation: setting.generation,
          })}>{known ? "Gewusst" : "Noch üben"}</button>)}</div>
      </> : <button className="solid" onClick={() => reveal(true)}>Lösung zeigen</button>}
      <p><button onClick={() => setCard(undefined)}>Zur Übersicht</button></p>
    </section> : <>
      <nav className="learnLine">
        <div className="learnActions">
          <button aria-pressed={!translating} onClick={() => reset(scope.slice(0,2))}>Schreiben</button>
          <button aria-pressed={translating} onClick={() => reset(scope.startsWith("DE") ? "DE-EN" : "EN-DE")}>Übersetzen</button>
        </div>
        <div className="learnActions">
          <select aria-label="Sprache oder Richtung" value={scope} onChange={e => reset(e.target.value)}>
            {translating ? <><option value="DE-EN">DE → EN</option><option value="EN-DE">EN → DE</option></>
              : <><option value="DE">Deutsch</option><option value="EN">Englisch</option></>}
          </select>
          <select aria-label="Zeitraum" value={days} onChange={e => reset(scope, Number(e.target.value))}>
            <option value="7">7 Tage</option><option value="30">30 Tage</option><option value="0">Gesamt</option>
          </select>
        </div>
      </nav>
      {setting && summary && profile && <>
        <section className="learnNotice">
          <div className="learnLine"><strong>{translating ? "Übersetzungen" : "Prüfungen"} sammeln</strong>
            <button disabled={busy} className={setting.enabled ? "" : "solid"} onClick={() =>
              change("/settings", "PATCH", { area, enabled: !setting.enabled, generation: setting.generation }, true)}>
              {setting.enabled ? "Pausieren" : "Aktivieren"}</button>
          </div>
          <p>{translating
            ? "Erst „Übernehmen“ speichert die Übersetzung und die zum Üben ausgewählten Ausdrücke. Nur bekannte Katalogausdrücke erscheinen als Lernkarten."
            : "Pro Entwurf zählt die erste mit „Übernehmen“ bestätigte Prüfung. Leere den Editor für einen neuen Entwurf. Die App vergleicht Ausgangstext und Korrektur. Die Beispiele stammen aus dem Übungskatalog. Nicht jede Änderung lässt sich einer Regel zuordnen."}
            {" "}Mit „Übernehmen“ speicherst du den vollständigen Eingabetext, die gewählte Fassung und die Erklärung lokal in PostgreSQL. Bei Prüfungen werden auch die konkreten Änderungen gespeichert.</p>
        </section>
        <section className="learnStats">
          <div><b>{summary.total}</b>{translating ? (summary.total === 1 ? "Anfrage" : "Anfragen") : (summary.total === 1 ? "Text" : "Texte")}</div>
          <div><b>{summary.words}</b>{summary.words === 1 ? "Wort" : "Wörter"}</div>
          <div><b>{translating ? summary.items.filter(i => i.status === "saved").length : hits}</b>{translating ? "Gemerkt" : "Treffer"}</div>
          <div><b>{translating ? summary.items.filter(i => i.texts > 1 && i.status !== "hidden").length :
            summary.words ? (hits * 1000 / summary.words).toLocaleString("de-DE", { maximumFractionDigits: 1 }) : "–"}</b>
            {translating ? "Mehrere Tage" : "Je 1.000 Wörter"}</div>
        </section>
        <div className="learnLine">
          <h3>{translating ? "Wortschatz" : "Fehlermuster"}</h3>
          <div className="learnActions">
            {translating && <button onClick={() => showHidden(!hidden)}>{hidden ? "Zurück" : "Ausgeblendete"}</button>}
            {setting.enabled && due.length > 0 && <button className="solid" onClick={() => practice(due[0])}>
              <GraduationCap size={17}/> Jetzt üben ({due.length})</button>}
          </div>
        </div>
        {translating && <p>Gemerkte Karten bleiben bei jedem Zeitraum sichtbar.</p>}
        {!items.length && <div className="learnEmpty">{hidden ? "Keine ausgeblendeten Einträge." :
          translating ? "Noch keine passenden Ausdrücke. Probiere „Voraussetzung“ oder „nevertheless“." :
          "Hier erscheinen erkannte Muster nach der ersten passenden Prüfung."}</div>}
        {items.map(item => {
          const key = item.key;
          const generation = setting.generation;
          const preference = (status: string) => change("/vocabulary", "PUT", { direction: scope, key, generation, status });
          return <article key={key}>
            <div className="learnLine">
              <div><strong>{!translating && item.answer && "Beispiel · "}{item.prompt}{item.answer && " → " + item.answer}</strong>
                <p>{item.category && item.category + " · "}{item.hits} Treffer · {item.texts} {translating ? (item.texts === 1 ? "Tag" : "Tage") : (item.texts === 1 ? "Text" : "Texte")}
                  {item.latest && " · " + day(item.latest)}{item.texts >= 2 && " · Wiederkehrend"}</p>
                {!!item.attempts && <p>{item.successes} von {item.attempts} gewusst · {item.due ? "Jetzt fällig" :
                  "Wiederholen am " + new Date(item.due_at!).toLocaleString("de-DE", {dateStyle:"short", timeStyle:"short"})}</p>}
              </div>
              <div className="learnActions">
                {translating ? <>
                  {!hidden && <button disabled={busy} aria-pressed={item.status === "saved"} onClick={() => preference(item.status === "saved" ? "normal" : "saved")}>
                    <Bookmark size={14}/>{item.status === "saved" ? "Gemerkt" : "Merken"}</button>}
                  <button disabled={busy} onClick={() => preference(hidden ? "normal" : "hidden")}>{hidden ? "Einblenden" : "Ausblenden"}</button>
                </> : <button onClick={() => {setDetail(detail === key ? "" : key); setHistory([]); setOffset(0);}}>Verlauf</button>}
                {!hidden && item.answer && setting.enabled && (!!item.hits || item.status === "saved") &&
                  <button onClick={() => practice(item)}>Üben</button>}
              </div>
            </div>
            {detail === key && <section className="learnNotice">
              {history.map(h => <div className="learnLine" key={h.check_id}>
                <span>{day(h.created_at)} · {h.source} · {h.hits} Treffer</span>
                <button disabled={busy} onClick={() => change("/findings","PATCH",{
                  generation, key, check_id: h.check_id, excluded: !h.excluded,
                })}>{h.excluded ? "Wieder werten" : "Ausschließen"}</button>
              </div>)}
              {offset > 0 && <button onClick={() => setOffset(offset-10)}>Zurück</button>}
              {history.length === 10 && <button onClick={() => setOffset(offset+10)}>Weiter</button>}
            </section>}
          </article>;
        })}
        <footer className="learnLine">
          {confirm ? <><span>Beide Bereiche samt Übungsverlauf unwiderruflich löschen?</span>
            <button onClick={() => setConfirm(false)}>Abbrechen</button>
            <button className="danger" disabled={busy} onClick={() => change(
              `?writing=${profile.settings.writing.generation}&translation=${profile.settings.translation.generation}`,
              "DELETE", undefined, true)}>Endgültig löschen</button></> :
            <button className="danger" onClick={() => setConfirm(true)}><Trash2 size={14}/> Alle Lerndaten löschen</button>}
        </footer>
      </>}
    </>}
    </>}
  </dialog>;
}
