import { AppIcon } from "./app-icon";
import "./slider-card.css";

interface SliderCardProps {
  id: string;
  icon: string;
  label: string;
  value: string;
  min: number;
  max: number;
  title?: string;
  keyshortcuts?: string;
  model: number;
  onChange: (value: number) => void;
}

export function SliderCard({
  id,
  icon,
  label,
  value,
  min,
  max,
  title,
  keyshortcuts,
  model,
  onChange,
}: SliderCardProps) {
  return (
    <div className="field slider-card">
      <span className="field-head">
        <AppIcon icon={icon} className="field-icon" />
        <label htmlFor={id}>{label}</label>{" "}
        <output htmlFor={id}>{value}</output>
      </span>
      <input
        id={id}
        value={model}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        type="range"
        min={min}
        max={max}
        title={title}
        aria-keyshortcuts={keyshortcuts}
      />
    </div>
  );
}
