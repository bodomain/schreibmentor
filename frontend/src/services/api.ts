import type {
  AnalysisMode,
  CheckResponse,
  EditorialComment,
  FollowUpTurn,
  Language,
  OpenCodeModel,
  TranslationResponse,
  TranslationSource,
  WritingStyle,
} from "../types";

const API_BASE = import.meta.env.VITE_API_BASE ?? "";

export async function checkText(
  text: string,
  sourceLanguage: Language,
  targetLanguage: Language,
  style: WritingStyle,
  model: OpenCodeModel,
  mode: AnalysisMode,
  includeFindings = false,
): Promise<CheckResponse> {
  const response = await fetch(`${API_BASE}/api/check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      source_language: sourceLanguage,
      target_language: targetLanguage,
      style,
      model,
      mode,
      include_findings: includeFindings,
    }),
  });

  if (!response.ok) {
    throw new Error("Textanalyse fehlgeschlagen");
  }

  return response.json();
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const payload = (await response.json()) as { detail?: unknown };
    if (typeof payload.detail === "string" && payload.detail.trim()) {
      return payload.detail;
    }
  } catch {
    // Keep the fallback when a proxy returns a non-JSON error page.
  }
  return fallback;
}

export async function translateText(
  input: {
    text: string;
    sourceLanguage: TranslationSource;
    targetLanguage: Language;
    style: WritingStyle;
    model: OpenCodeModel;
  },
  signal?: AbortSignal,
): Promise<TranslationResponse> {
  const response = await fetch(`${API_BASE}/api/translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: input.text,
      source_language: input.sourceLanguage,
      target_language: input.targetLanguage,
      style: input.style,
      model: input.model,
      alternatives: true,
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, "Übersetzung fehlgeschlagen"));
  }

  const payload = (await response.json()) as Partial<TranslationResponse>;
  return {
    translation: payload.translation ?? "",
    detected_source_language: payload.detected_source_language ?? null,
    alternatives: Array.isArray(payload.alternatives) ? payload.alternatives : [],
    explanation: payload.explanation ?? "",
  };
}

export async function askFollowUp(input: {
  question: string;
  originalText: string;
  correctedText: string;
  explanation: string;
  comments: EditorialComment[];
  sourceLanguage: Language;
  targetLanguage: Language;
  style: WritingStyle;
  model: OpenCodeModel;
  mode: AnalysisMode;
  history: FollowUpTurn[];
}): Promise<string> {
  const response = await fetch(`${API_BASE}/api/followup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question: input.question,
      original_text: input.originalText,
      corrected_text: input.correctedText,
      explanation: input.explanation,
      comments: input.comments,
      source_language: input.sourceLanguage,
      target_language: input.targetLanguage,
      style: input.style,
      model: input.model,
      mode: input.mode,
      history: input.history,
    }),
  });

  if (!response.ok) {
    let message = "Rückfrage fehlgeschlagen";
    try {
      const payload = (await response.json()) as { detail?: unknown };
      if (typeof payload.detail === "string" && payload.detail.trim()) {
        message = payload.detail;
      }
    } catch {
      // Keep the fallback when a proxy returns a non-JSON error page.
    }
    throw new Error(message);
  }

  const payload = (await response.json()) as { answer?: string };
  return payload.answer ?? "";
}

export async function correctText(text: string, language: Language, style: WritingStyle): Promise<string> {
  const response = await fetch(`${API_BASE}/api/correct`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, language, style }),
  });

  if (!response.ok) {
    throw new Error("Korrektur fehlgeschlagen");
  }

  const payload = await response.json();
  return payload.corrected_text;
}

export async function getSynonyms(word: string): Promise<string[]> {
  const response = await fetch(`${API_BASE}/api/synonyms?word=${encodeURIComponent(word)}`);

  if (!response.ok) {
    throw new Error("Synonymsuche fehlgeschlagen");
  }

  const payload = await response.json();
  return payload.synonyms;
}

export async function transcribeAudio(file: Blob, filename = "recording.webm"): Promise<string> {
  const form = new FormData();
  form.append("file", file, filename);

  const response = await fetch(`${API_BASE}/api/transcribe`, {
    method: "POST",
    body: form,
  });

  if (!response.ok) {
    let message = "Transkription fehlgeschlagen";
    try {
      const payload = (await response.json()) as { detail?: unknown };
      if (typeof payload.detail === "string" && payload.detail.trim()) {
        message = payload.detail;
      }
    } catch {
      // The fallback remains useful even if a proxy returns HTML or an empty body.
    }
    throw new Error(message);
  }

  const payload = await response.json();
  return payload.text ?? "";
}

export async function synthesizeSpeech(text: string, language: Language, signal?: AbortSignal): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/speech`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, language }),
      signal,
    });
  } catch (caught) {
    if (caught instanceof DOMException && caught.name === "AbortError") throw caught;
    throw new Error("Der Sprachdienst ist derzeit nicht erreichbar.");
  }

  if (!response.ok) {
    let message = "Spracherzeugung fehlgeschlagen";
    try {
      const payload = (await response.json()) as { detail?: unknown };
      if (typeof payload.detail === "string" && payload.detail.trim()) {
        message = payload.detail;
      }
    } catch {
      // Keep the fallback when a proxy returns a non-JSON error page.
    }
    throw new Error(message);
  }

  const audio = await response.blob();
  if (audio.size === 0) {
    throw new Error("Der Sprachdienst hat keine Audiodaten geliefert.");
  }
  return audio;
}
