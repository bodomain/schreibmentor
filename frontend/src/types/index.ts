export type Language = "DE" | "EN";
export type LanguageDirection = "DE-DE" | "EN-EN" | "DE-EN" | "EN-DE";
export type WritingStyle = "Neutral" | "Formell" | "Locker" | "Akademisch";
export type AnalysisMode = "Prüfen" | "Lektorieren";
export type OpenCodeModel =
  | "opencode-go/glm-5.2"
  | "opencode-go/glm-5.1"
  | "opencode-go/kimi-k2.7-code"
  | "opencode-go/kimi-k2.6"
  | "opencode-go/mimo-v2.5"
  | "opencode-go/mimo-v2.5-pro"
  | "opencode-go/minimax-m3"
  | "opencode-go/minimax-m2.7"
  | "opencode-go/qwen3.7-max"
  | "opencode-go/qwen3.7-plus"
  | "opencode-go/qwen3.6-plus"
  | "opencode-go/deepseek-v4-pro"
  | "opencode-go/deepseek-v4-flash"
  | "openai/gpt-4.1-nano";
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
