export type Language = "DE" | "EN";
export type LanguageDirection = "DE-DE" | "EN-EN" | "DE-EN" | "EN-DE";
export type WritingStyle = "Neutral" | "Formell" | "Locker" | "Akademisch";
export type AnalysisMode = "Prüfen" | "Lektorieren";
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
