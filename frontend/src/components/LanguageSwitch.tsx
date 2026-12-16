import { ChevronDown } from "lucide-react";
import { LANGUAGES } from "../languages";
import type { Language } from "../types";

interface LanguageSwitchProps {
  language: Language;
  label: string;
  disabled?: boolean;
  onChange: (language: Language) => void;
}

export function LanguageSwitch({
  language,
  label,
  disabled = false,
  onChange,
}: LanguageSwitchProps) {
  return (
    <div className="languageSwitch">
      <select
        className="languageSelect"
        aria-label={label}
        title={label}
        value={language}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as Language)}
      >
        {LANGUAGES.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
      <ChevronDown size={13} className="languageSwitchChevron" aria-hidden="true" />
    </div>
  );
}
