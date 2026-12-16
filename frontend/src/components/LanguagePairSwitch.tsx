import { LANGUAGE_PAIRS } from "../languages";
import type { AnalysisMode, LanguageDirection, LanguagePair } from "../types";

interface LanguagePairSwitchProps {
  activeDirection: LanguageDirection;
  mode: AnalysisMode;
  disabled?: boolean;
  onSelect: (direction: LanguagePair) => void;
}

export function LanguagePairSwitch({
  activeDirection,
  mode,
  disabled = false,
  onSelect,
}: LanguagePairSwitchProps) {
  const sameLanguagePairs = LANGUAGE_PAIRS.filter((pair) => !pair.translates);
  const translationPairs = LANGUAGE_PAIRS.filter((pair) => pair.translates);

  function renderPair(pair: (typeof LANGUAGE_PAIRS)[number]) {
    const active =
      pair.direction === activeDirection &&
      (pair.translates ? mode === "Übersetzen" : mode !== "Übersetzen");
    const classNames = [
      active ? "pairActive" : "",
      active && pair.translates ? "pairActiveTranslate" : "",
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <button
        key={pair.direction}
        type="button"
        className={classNames || undefined}
        aria-pressed={active}
        aria-label={pair.description}
        title={pair.description}
        disabled={disabled}
        onClick={() => onSelect(pair.direction as LanguagePair)}
      >
        {pair.label}
      </button>
    );
  }

  return (
    <div className="pairSwitcher" role="group" aria-label="Sprachrichtung">
      {sameLanguagePairs.map(renderPair)}
      <span className="pairSwitcherDivider" aria-hidden="true" />
      {translationPairs.map(renderPair)}
    </div>
  );
}
