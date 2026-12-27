import type { ReactNode } from "react";
import {
  brushSize as brushSizeIcon,
  effectGaussian,
  redo,
  undo,
} from "../ui/icons";
import type { Command } from "../ui/shortcuts";
import { AppIcon } from "./app-icon";
import { ApplicatorControls } from "./applicator-controls";
import { EditorCanvas } from "./editor-canvas";
import { useEditorState, useEditorStore } from "./editor-context";
import { MIN_BRUSH } from "./editor-store";
import { EffectSettings } from "./effect-settings";
import { ExportControls } from "./export-controls";
import { useTranslation } from "./i18n";
import { SliderCard } from "./slider-card";
import { ToolRail } from "./tool-rail";
import { ZoomControls } from "./zoom-controls";
import "./editor-workspace.css";

interface EditorWorkspaceProps {
  canvas: HTMLCanvasElement;
  messages: ReactNode;
  input: ReactNode;
  onCommand: (command: Command) => void;
}

export function EditorWorkspace({
  canvas,
  messages,
  input,
  onCommand,
}: EditorWorkspaceProps) {
  const { t, n } = useTranslation();
  const editor = useEditorStore();
  const {
    settings,
    tool,
    applicator,
    wholeImageArmed,
    brushSize,
    maxBrush,
    softness,
    format,
    canUndo,
    canRedo,
    hasImage,
    imageSize,
    zoom,
  } = useEditorState();

  return (
    <div className="workspace editor-workspace">
      <div className="rail">
        <ToolRail
          tool={tool}
          effect={settings.effect}
          onTool={(chosen) => editor.update({ tool: chosen })}
          onEffect={(effect) => editor.updateSettings({ effect })}
        />
      </div>

      <div className="stage">
        {messages}
        <div className="frame">
          <EditorCanvas
            canvas={canvas}
            brushSize={brushSize}
            zoom={zoom}
            imageSize={imageSize}
            onStrokeStart={editor.beginStroke}
            onStrokeMove={editor.extendStroke}
            onStrokeEnd={editor.endStroke}
            onCommand={onCommand}
            onViewport={editor.setViewport}
            onZoomWheel={editor.wheelZoom}
          />
          <div className="bar">
            <div className="history">
              <button
                type="button"
                className="icon-button"
                disabled={!canUndo}
                aria-label={t("toolbar.undo")}
                aria-keyshortcuts="Control+Z Meta+Z"
                data-tip={t("toolbar.undoTitle", { shortcut: "Ctrl+Z" })}
                onClick={editor.undo}
              >
                <AppIcon icon={undo} />
              </button>
              <button
                type="button"
                className="icon-button"
                disabled={!canRedo}
                aria-label={t("toolbar.redo")}
                aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z"
                data-tip={t("toolbar.redoTitle", { shortcut: "Ctrl+Shift+Z" })}
                onClick={editor.redo}
              >
                <AppIcon icon={redo} />
              </button>
            </div>
            <ZoomControls />
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="col">
          <EffectSettings
            effect={settings.effect}
            angle={settings.angle}
            onAngle={(angle) => editor.updateSettings({ angle })}
          />
          {tool === "blur" && (
            <ApplicatorControls
              applicator={applicator}
              intensity={settings.intensity}
              onApplicator={(chosen) => editor.update({ applicator: chosen })}
              onIntensity={(intensity) => editor.updateSettings({ intensity })}
            />
          )}
          <div className="box">
            <label className="whole-image">
              <input
                type="checkbox"
                checked={wholeImageArmed}
                onChange={(event) =>
                  editor.update({ wholeImageArmed: event.target.checked })
                }
                aria-label={t("toolbar.blurEntire")}
                disabled={!hasImage}
              />
              <span>{t("toolbar.blurEntire")}</span>
            </label>
          </div>
          <div className="box">
            <SliderCard
              id="brush-size"
              model={brushSize}
              onChange={(size) => editor.update({ brushSize: size })}
              icon={brushSizeIcon}
              label={t("toolbar.brushSize")}
              value={t("toolbar.brushSizeValue", { size: n(brushSize) })}
              min={MIN_BRUSH}
              max={maxBrush}
              keyshortcuts="[ ]"
              title={t("toolbar.brushSizeTitle", { smaller: "[", larger: "]" })}
            />
          </div>
          {tool === "blur" && applicator === "spray" && (
            <div className="box">
              <SliderCard
                id="softness"
                model={softness}
                onChange={(value) => editor.update({ softness: value })}
                icon={effectGaussian}
                label={t("toolbar.softness")}
                value={n(softness)}
                min={0}
                max={100}
                title={t("toolbar.softnessTitle")}
              />
            </div>
          )}
        </div>
        <div className="col">
          <div className="part">
            <ExportControls
              format={format}
              onFormat={(chosen) => editor.update({ format: chosen })}
              onDownload={editor.download}
            />
          </div>
          <div className="part">{input}</div>
        </div>
      </div>
    </div>
  );
}
