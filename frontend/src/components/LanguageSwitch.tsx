import type { Language } from "../types";

interface LanguageSwitchProps {
  language: Language;
  label: string;
  disabled?: boolean;
  onChange: (language: Language) => void;
}

const LANGUAGES: Array<{ code: Language; name: string }> = [
  { code: "DE", name: "Deutsch" },
  { code: "EN", name: "Englisch" },
];

export function LanguageSwitch({ language, label, disabled = false, onChange }: LanguageSwitchProps) {
  return (
    <div className="languageSwitch" role="group" aria-label={label}>
      {LANGUAGES.map(({ code, name }) => {
        const isActive = language === code;
        return (
          <button
            key={code}
            type="button"
            className={`languageButton${isActive ? " languageButtonActive" : ""}`}
            onClick={() => onChange(code)}
            disabled={disabled}
            aria-pressed={isActive}
            title={`${name} auswählen`}
          >
            <strong>{code}</strong>
            <span>{name}</span>
          </button>
        );
      })}
    </div>
  );
}
