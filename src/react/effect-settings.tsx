import { type EffectId, effectCatalog } from "../core/effect-catalog";
import { angle as angleIcon } from "../ui/icons";
import { useTranslation } from "./i18n";
import { SliderCard } from "./slider-card";

export function EffectSettings({
  effect,
  angle,
  onAngle,
}: {
  effect: EffectId;
  angle: number;
  onAngle: (angle: number) => void;
}) {
  const { t, n } = useTranslation();

  if (!effectCatalog[effect].hasAngle) return null;
  return (
    <div className="box">
      <SliderCard
        id="angle"
        model={angle}
        onChange={onAngle}
        icon={angleIcon}
        label={t("toolbar.angle")}
        value={t("toolbar.angleValue", { angle: n(angle) })}
        min={0}
        max={180}
      />
    </div>
  );
}
