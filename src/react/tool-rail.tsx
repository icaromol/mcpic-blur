import { type EffectId, effectIds } from "../core/effect-catalog";
import {
  effectGaussian,
  effectMotion,
  effectPixelate,
  toolBrush,
  toolEraser,
} from "../ui/icons";
import { AppIcon } from "./app-icon";
import type { Tool } from "./editor-store";
import { useTranslation } from "./i18n";
import "./tool-rail.css";

const effectIcons: Record<EffectId, string> = {
  gaussian: effectGaussian,
  pixelate: effectPixelate,
  motion: effectMotion,
};

interface ToolRailProps {
  tool: Tool;
  effect: EffectId;
  onTool: (tool: Tool) => void;
  onEffect: (effect: EffectId) => void;
}

export function ToolRail({ tool, effect, onTool, onEffect }: ToolRailProps) {
  const { t } = useTranslation();

  return (
    <div className="tools tool-rail">
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset can't take the grid layout the group needs on a phone. */}
      <div
        className="group tools-group"
        role="group"
        aria-label={t("toolbar.tools")}
      >
        <div className="tool-cards">
          <button
            type="button"
            className="tool-card"
            aria-pressed={tool === "blur"}
            aria-label={t("toolbar.blur")}
            aria-keyshortcuts="B"
            data-tip={t("toolbar.blurTitle", { key: "B" })}
            onClick={() => onTool("blur")}
          >
            {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: the hint is decoration; the button carries aria-keyshortcuts. */}
            <kbd data-key="B" aria-hidden="true" />
            <AppIcon icon={toolBrush} />
            {t("toolbar.blur")}
          </button>
          <button
            type="button"
            className="tool-card"
            aria-pressed={tool === "eraser"}
            aria-label={t("toolbar.eraser")}
            aria-keyshortcuts="E"
            data-tip={t("toolbar.eraserTitle", { key: "E" })}
            onClick={() => onTool("eraser")}
          >
            {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: the hint is decoration; the button carries aria-keyshortcuts. */}
            <kbd data-key="E" aria-hidden="true" />
            <AppIcon icon={toolEraser} />
            {t("toolbar.eraser")}
          </button>
        </div>
      </div>

      <div className="group" role="radiogroup" aria-labelledby="rail-effect">
        <p id="rail-effect" className="caption">
          {t("toolbar.effect")}
        </p>
        <div className="tool-cards effect-cards">
          {effectIds.map((id) => (
            <label
              key={id}
              className={`tool-card${effect === id ? " selected" : ""}`}
            >
              <input
                type="radio"
                name="effect"
                value={id}
                checked={effect === id}
                onChange={() => onEffect(id)}
              />
              <AppIcon icon={effectIcons[id]} />
              {t(`effects.${id}.label`)}
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
