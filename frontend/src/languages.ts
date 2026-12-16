import type { Language, LanguagePair } from "./types";

export const LANGUAGES: Array<{ code: Language; name: string }> = [
  { code: "DE", name: "Deutsch" },
  { code: "EN", name: "Englisch" },
];

export const LANGUAGE_PAIRS: Array<{
  direction: LanguagePair;
  source: Language;
  target: Language;
  label: string;
  description: string;
  translates: boolean;
}> = [
  {
    direction: "DE-DE",
    source: "DE",
    target: "DE",
    label: "DE-DE",
    description: "Deutschen Text prüfen und lektorieren",
    translates: false,
  },
  {
    direction: "EN-EN",
    source: "EN",
    target: "EN",
    label: "EN-EN",
    description: "Englischen Text prüfen und lektorieren",
    translates: false,
  },
  {
    direction: "DE-EN",
    source: "DE",
    target: "EN",
    label: "DE-EN",
    description: "Deutsch nach Englisch übersetzen",
    translates: true,
  },
  {
    direction: "EN-DE",
    source: "EN",
    target: "DE",
    label: "EN-DE",
    description: "Englisch nach Deutsch übersetzen",
    translates: true,
  },
];

export const LANGUAGE_LABELS = Object.fromEntries(
  LANGUAGES.map(({ code, name }) => [code, name]),
) as Record<Language, string>;

const HTML_LANG_CODES: Record<Language, string> = {
  DE: "de",
  EN: "en",
  FR: "fr",
  ES: "es",
  IT: "it",
  PT: "pt",
  NL: "nl",
  PL: "pl",
  RU: "ru",
  UK: "uk",
  TR: "tr",
  SV: "sv",
  DA: "da",
  NO: "no",
  FI: "fi",
  CS: "cs",
  RO: "ro",
  HU: "hu",
  EL: "el",
  JA: "ja",
  ZH: "zh",
  KO: "ko",
  AR: "ar",
};

export function htmlLang(language: Language): string {
  return HTML_LANG_CODES[language] ?? "de";
}

export function languageName(language: Language | "AUTO"): string {
  return language === "AUTO" ? "Automatisch erkennen" : LANGUAGE_LABELS[language] ?? language;
}
