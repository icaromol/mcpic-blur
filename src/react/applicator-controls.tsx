import { MAX_INTENSITY, MIN_INTENSITY } from "../core/intensity";
import { intensity as intensityIcon } from "../ui/icons";
import type { Applicator } from "./editor-store";
import { useTranslation } from "./i18n";
import { SliderCard } from "./slider-card";
import "./applicator-controls.css";

const applicators: Applicator[] = ["solid", "brush", "spray"];

interface ApplicatorControlsProps {
  applicator: Applicator;
  intensity: number;
  onApplicator: (applicator: Applicator) => void;
  onIntensity: (intensity: number) => void;
}

export function ApplicatorControls({
  applicator,
  intensity,
  onApplicator,
  onIntensity,
}: ApplicatorControlsProps) {
  const { t, n } = useTranslation();

  return (
    <div className="box applicator-controls">
      <div
        className="applicators"
        role="radiogroup"
        aria-label={t("toolbar.applicator")}
      >
        {applicators.map((id) => (
          <label
            key={id}
            className={`applicator${applicator === id ? " selected" : ""}`}
          >
            <input
              type="radio"
              name="applicator"
              value={id}
              checked={applicator === id}
              onChange={() => onApplicator(id)}
            />
            {t(`toolbar.${id}`)}
          </label>
        ))}
      </div>
      <SliderCard
        id="intensity"
        model={intensity}
        onChange={onIntensity}
        icon={intensityIcon}
        label={t("toolbar.intensity")}
        value={n(intensity)}
        min={MIN_INTENSITY}
        max={MAX_INTENSITY}
      />
    </div>
  );
}
