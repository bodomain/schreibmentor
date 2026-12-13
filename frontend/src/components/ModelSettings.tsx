import { useState, type FormEvent } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { isModelId } from "../hooks/useModelSettings";
import type { ModelOption, ModelProvider, OpenCodeModel } from "../types";

interface ModelSettingsProps {
  model: OpenCodeModel | "";
  models: ModelOption[];
  storageError?: string;
  onModelChange: (model: OpenCodeModel) => void;
  onModelSave: (option: ModelOption, previousId?: OpenCodeModel) => string | undefined;
  onModelRemove: (id: OpenCodeModel) => string | undefined;
}

export function ModelSettings({ model, models, storageError, onModelChange, onModelSave, onModelRemove }: ModelSettingsProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<OpenCodeModel>();
  const [provider, setProvider] = useState<ModelProvider>("openai");
  const [modelId, setModelId] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState("");

  function openForm(option?: ModelOption) {
    setEditingId(option?.id);
    const separator = option?.id.indexOf("/") ?? -1;
    setProvider(option ? option.id.slice(0, separator) as ModelProvider : "openai");
    setModelId(option ? option.id.slice(separator + 1) : "");
    setDisplayName(option?.displayName ?? "");
    setError(undefined);
    setNotice("");
    setFormOpen(true);
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const id = `${provider}/${modelId.trim()}`;
    if (!isModelId(id)) {
      setError("Bitte gib eine gültige Modell-ID ohne Leerzeichen ein.");
      return;
    }
    const problem = onModelSave({ id, displayName: displayName.trim() || modelId.trim() }, editingId);
    setError(problem);
    if (!problem) {
      setFormOpen(false);
      setNotice("Modell gespeichert und ausgewählt.");
    }
  }

  return (
    <>
      <label>
        <span>Modell</span>
        <select className="modelSelect" value={model} disabled={!models.length} onChange={(event) => onModelChange(event.target.value as OpenCodeModel)}>
          {!models.length && <option value="">Bitte ein Modell hinzufügen</option>}
          {models.map((option) => <option key={option.id} value={option.id}>{option.displayName}</option>)}
        </select>
      </label>

      <section className="customModelSettings" aria-labelledby="custom-model-heading">
        <div className="customModelHeading">
          <strong id="custom-model-heading">Modelle verwalten</strong>
          {!formOpen && <button type="button" className="modelAddButton" onClick={() => openForm()}><Plus size={14} /> Modell hinzufügen</button>}
        </div>
        <p className="modelSettingsHint">Modelle und Auswahl werden in diesem Browser gespeichert.</p>

        {models.length > 0 ? (
          <ul className="customModelList">
            {models.map((option) => (
              <li key={option.id}>
                <div><strong>{option.displayName}</strong><small>{option.id}</small></div>
                <button type="button" className="iconButton" aria-label={`${option.displayName} bearbeiten`} onClick={() => openForm(option)}><Pencil size={14} /></button>
                <button type="button" className="iconButton" aria-label={`${option.displayName} entfernen`} onClick={() => {
                  const problem = onModelRemove(option.id);
                  if (!problem) {
                    if (editingId === option.id) setFormOpen(false);
                    setNotice("Modell entfernt.");
                  }
                }}><Trash2 size={14} /></button>
              </li>
            ))}
          </ul>
        ) : <p className="modelSettingsHint">Die Liste ist leer. Füge ein Modell hinzu, um Texte zu prüfen.</p>}

        {formOpen && (
          <form className="customModelForm" onSubmit={save}>
            <strong>{editingId ? "Modell bearbeiten" : "Neues Modell"}</strong>
            <label><span>Anbieter</span><select value={provider} onChange={(event) => setProvider(event.target.value as ModelProvider)}>
              <option value="openai">OpenAI</option><option value="opencode-go">OpenCode Go</option><option value="opencode">OpenCode Console</option>
            </select></label>
            <label><span>Modell-ID</span><input autoFocus required maxLength={200 - provider.length - 1} value={modelId} onChange={(event) => setModelId(event.target.value)} placeholder="Modell-ID des Anbieters" autoComplete="off" spellCheck={false} /></label>
            <label><span>Anzeigename (optional)</span><input maxLength={80} value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Name in der Modellauswahl" autoComplete="off" /></label>
            <p className="modelSettingsHint">Verwendet den bereits hinterlegten API-Schlüssel des Anbieters. Trage ein Textmodell ein, das du mit diesem Schlüssel nutzen kannst.</p>
            {error && <p className="modelSettingsError" role="alert">{error}</p>}
            <div className="modelFormActions"><button type="button" className="modelCancelButton" onClick={() => { setFormOpen(false); setError(undefined); }}>Abbrechen</button><button type="submit" className="modelSaveButton">Modell speichern</button></div>
          </form>
        )}
        {storageError && storageError !== error && <p className="modelSettingsError" role="alert">{storageError}</p>}
        {notice && <p className="modelSettingsNotice" role="status">{notice}</p>}
      </section>
    </>
  );
}
