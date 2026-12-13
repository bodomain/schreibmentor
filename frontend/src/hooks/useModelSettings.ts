import { useState } from "react";
import { DEFAULT_MODEL, modelOptions } from "../modelOptions";
import type { ModelOption, OpenCodeModel } from "../types";

const STORAGE_KEY = "schreibmentor.models";
const MODEL_PATTERN = /^(openai|opencode-go|opencode)\/[A-Za-z0-9][A-Za-z0-9._:/-]*$/;

interface ModelSettings {
  models: ModelOption[];
  selectedModel: OpenCodeModel | "";
}

export function isModelId(value: unknown): value is OpenCodeModel {
  return typeof value === "string" && value.length <= 200 && MODEL_PATTERN.test(value);
}

function readSettings(): ModelSettings {
  const fallback: ModelSettings = { models: modelOptions, selectedModel: DEFAULT_MODEL };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!saved) return fallback;
    // Migrate existing custom entries while preserving intentional empty lists.
    const entries = Array.isArray(saved.models) ? saved.models
      : Array.isArray(saved.customModels) ? [...modelOptions, ...saved.customModels] : null;
    if (!entries) return fallback;
    const ids = new Set<string>();
    const models: ModelOption[] = [];
    for (const item of entries) {
      if (!item || !isModelId(item.id) || ids.has(item.id)) continue;
      if (typeof item.displayName !== "string" || !item.displayName.trim() || item.displayName.length > 80) continue;
      models.push({ id: item.id, displayName: item.displayName.trim() });
      ids.add(item.id);
    }
    return {
      models,
      selectedModel: isModelId(saved.selectedModel) && ids.has(saved.selectedModel) ? saved.selectedModel : models[0]?.id ?? "",
    };
  } catch {
    return fallback;
  }
}

export function useModelSettings() {
  const [settings, setSettings] = useState<ModelSettings>(readSettings);
  const [storageError, setStorageError] = useState<string>();
  const models = settings.models;

  function store(next: ModelSettings): string | undefined {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setSettings(next);
      setStorageError(undefined);
    } catch {
      const message = "Die Modelle konnten nicht gespeichert werden. Erlaube das Speichern von Websitedaten im Browser.";
      setStorageError(message);
      return message;
    }
  }

  function selectModel(selectedModel: OpenCodeModel) {
    if (models.some(({ id }) => id === selectedModel)) store({ ...settings, selectedModel });
  }

  function saveModel(option: ModelOption, previousId?: OpenCodeModel): string | undefined {
    if (!isModelId(option.id)) return "Bitte gib eine gültige Modell-ID ohne Leerzeichen ein.";
    if (!option.displayName.trim() || option.displayName.length > 80) return "Der Anzeigename darf höchstens 80 Zeichen enthalten.";
    if (models.some(({ id }) => id === option.id && id !== previousId)) return "Dieses Modell ist bereits in der Auswahl vorhanden.";
    const nextModels = previousId
      ? models.map((item) => item.id === previousId ? option : item)
      : [...models, option];
    return store({ models: nextModels, selectedModel: option.id });
  }

  function removeModel(id: OpenCodeModel) {
    const remaining = models.filter((item) => item.id !== id);
    return store({
      models: remaining,
      selectedModel: settings.selectedModel === id ? remaining[0]?.id ?? "" : settings.selectedModel,
    });
  }

  return { models, model: settings.selectedModel, storageError, selectModel, saveModel, removeModel };
}
