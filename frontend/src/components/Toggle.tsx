import { Check } from "lucide-react";

interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

export function Toggle({ label, checked, onChange, disabled }: ToggleProps) {
  return (
    <label className={`toggle${disabled ? " toggleDisabled" : ""}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="toggleTrack" aria-hidden="true">
        <span className="toggleThumb">
          <Check size={10} strokeWidth={3.5} />
        </span>
      </span>
      <span className="toggleLabel">{label}</span>
    </label>
  );
}
