import type { CheckResponse, Locale, OpenCodeModel, WritingStyle } from "../types";

const API_BASE = import.meta.env.VITE_API_BASE ?? "";

export async function checkText(
  text: string,
  locale: Locale,
  style: WritingStyle,
  model: OpenCodeModel,
): Promise<CheckResponse> {
  const response = await fetch(`${API_BASE}/api/check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, locale, style, model }),
  });

  if (!response.ok) {
    throw new Error("Textanalyse fehlgeschlagen");
  }

  return response.json();
}

export async function correctText(text: string, locale: Locale, style: WritingStyle): Promise<string> {
  const response = await fetch(`${API_BASE}/api/correct`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, locale, style }),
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
