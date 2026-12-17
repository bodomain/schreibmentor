export type Language =
  | "DE"
  | "EN"
  | "FR"
  | "ES"
  | "IT"
  | "PT"
  | "NL"
  | "PL"
  | "RU"
  | "UK"
  | "TR"
  | "SV"
  | "DA"
  | "NO"
  | "FI"
  | "CS"
  | "RO"
  | "HU"
  | "EL"
  | "JA"
  | "ZH"
  | "KO"
  | "AR";
export type TranslationSource = Language | "AUTO";
export type LanguagePair = "DE-DE" | "EN-EN" | "DE-EN" | "EN-DE";
export type LanguageDirection = LanguagePair;
export type WritingStyle = "Neutral" | "Formell" | "Locker" | "Akademisch";
export type AnalysisMode = "Prüfen" | "Lektorieren" | "Übersetzen";
export type ModelProvider = "openai" | "opencode-go" | "opencode";
export type OpenCodeModel = `${ModelProvider}/${string}`;
export type Category = "Rechtschreibung" | "Grammatik" | "Zeichensetzung" | "Stil";
export type Severity = "Fehler" | "Warnung" | "Vorschlag";

export interface ModelOption {
  displayName: string;
  id: OpenCodeModel;
}

export interface TextRevision {
  original: string;
  corrected: string;
}

export interface Issue {
  id: string;
  start: number;
  end: number;
  category: Category;
  severity: Severity;
  message: string;
  explanation: string;
  suggestions: string[];
  rationale: string;
}

export interface CheckResponse {
  learning?: { source: "KI" | "Lokal"; hits: Record<string, number> } | null;
  corrected_text: string;
  explanation: string;
  stats: {
    characters: number;
    words: number;
    sentences: number;
  };
  comments: EditorialComment[];
}

export interface EditorialComment {
  category: "Ausdruck" | "Stil" | "Lesbarkeit";
  title: string;
  comment: string;
  original: string;
  suggestion: string;
}

export interface FollowUpContext {
  originalText: string;
  correctedText: string;
  explanation: string;
  comments: EditorialComment[];
  sourceLanguage: Language;
  targetLanguage: Language;
  style: WritingStyle;
  model: OpenCodeModel;
  mode: AnalysisMode;
}

export interface FollowUpTurn {
  role: "user" | "assistant";
  content: string;
}

export interface TranslationResponse {
  translation: string;
  detected_source_language: Language | null;
  alternatives: string[];
  explanation: string;
}
