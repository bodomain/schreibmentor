export type Area = "writing" | "translation";
export type Settings = Record<Area, { enabled: boolean; generation: string }>;
export type Profile = { settings: Settings; catalog: Record<string, [string, string]> };
export type Item = {
  key: string; prompt: string; answer: string; category?: string; hits: number;
  texts: number; latest: string | null; status?: "saved" | "hidden" | "normal";
  due: boolean; due_at?: string; attempts: number; successes: number;
};
export type Summary = { total: number; words: number; items: Item[] };
export type Finding = { check_id: string; hits: number; excluded: boolean; created_at: string; source: string };

export async function database<T>(path: string, method = "GET", data?: unknown): Promise<T> {
  const res = await fetch((import.meta.env.VITE_API_BASE ?? "") + "/api/database" + path, {
    method, cache: "no-store", signal: AbortSignal.timeout(7000),
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(typeof body?.detail === "string" ? body.detail : "Lerndatenbank nicht erreichbar.");
  }
  return res.json();
}

const variants: Record<string, [string[], string[]]> = {
  anticipate: [["sich auf etwas freuen", "ich freue mich auf"], ["looking forward to"]],
  used: [["sich an etwas gewöhnen"], ["getting used to"]],
  consider: [[], ["consider", "take into consideration"]],
  postpone: [[], ["postpone", "putting off"]],
  requirement: [["Voraussetzungen"], ["prerequisites"]],
  challenge: [["Herausforderungen"], ["challenges"]],
  opportunity: [["Gelegenheiten"], ["opportunities"]],
};

function normalized(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function translationEvent(profile: Profile, direction: string, text: string, result: string) {
  const input = normalized(text);
  const target = normalized(result);
  const index = direction === "DE-EN" ? 0 : 1;
  const matches: string[] = [];
  let exact: string | undefined;
  for (const [key, pair] of Object.entries(profile.catalog)) {
    const aliases = variants[key]?.[index] ?? [];
    const forms = [pair[index], ...aliases].map(normalized);
    if (index && input.startsWith("to ")) forms.push("to " + forms[0]);
    if (input === "bank" && !index && target === normalized(pair[1]) && ["bench", "bank"].includes(key)) forms.push("bank");
    if (input === "bank" && index && target === "sitzbank") continue;
    if (forms.some(form => (" " + input + " ").includes(" " + form + " "))) matches.push(key);
    if (forms.includes(input)) exact = key;
  }
  const payload = {
    id: crypto.randomUUID(), direction, generation: profile.settings.translation.generation,
    word_count: text.trim().split(/\s+/).length,
  };
  return { payload, matches, exact };
}
export type TranslationEvent = ReturnType<typeof translationEvent>;
