import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { toImagePoint } from "../core/brush-geometry";
import type { Point } from "../core/history";
import type { ImageSize } from "../core/image-size";
import { type CanvasCommand, canvasCommandFor } from "../ui/shortcuts";
import { useTranslation } from "./i18n";
import "./editor-canvas.css";

interface EditorCanvasProps {
  canvas: HTMLCanvasElement;
  brushSize: number;
  zoom: number;
  imageSize: ImageSize;
  onStrokeStart: (point: Point, diameter: number, time: number) => void;
  onStrokeMove: (point: Point, time: number) => void;
  onStrokeEnd: () => void;
  onCommand: (command: CanvasCommand) => void;
  onViewport: (size: ImageSize) => void;
  onZoomWheel: (deltaY: number) => void;
}

export function EditorCanvas({
  canvas,
  brushSize,
  zoom,
  imageSize,
  onStrokeStart,
  onStrokeMove,
  onStrokeEnd,
  onCommand,
  onViewport,
  onZoomWheel,
}: EditorCanvasProps) {
  const { t } = useTranslation();
  const viewport = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [panning, setPanning] = useState(false);
  const pointerId = useRef<number | null>(null);
  const panStart = useRef({ x: 0, y: 0, left: 0, top: 0 });

  useEffect(() => {
    host.current?.prepend(canvas);
  }, [canvas]);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const report = () =>
      onViewport({ width: element.clientWidth, height: element.clientHeight });
    report();
    const resizeObserver = new ResizeObserver(report);
    resizeObserver.observe(element);
    return () => resizeObserver.disconnect();
  }, [onViewport]);

  // React registers wheel listeners as passive, which can't stop the page from scrolling.
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      onZoomWheel(event.deltaY);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [onZoomWheel]);

  function toImage(event: { clientX: number; clientY: number }): Point {
    return toImagePoint(
      event.clientX,
      event.clientY,
      canvas.width,
      canvas.getBoundingClientRect(),
    );
  }

  function trackCursor(event: ReactPointerEvent) {
    const rect = host.current?.getBoundingClientRect();
    if (rect)
      setCursor({ x: event.clientX - rect.left, y: event.clientY - rect.top });
  }

  function onDown(event: ReactPointerEvent) {
    if (event.button !== 0) return;
    if (spaceDown) {
      const element = viewport.current;
      if (!element) return;
      setPanning(true);
      panStart.current = {
        x: event.clientX,
        y: event.clientY,
        left: element.scrollLeft,
        top: element.scrollTop,
      };
      host.current?.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    if (pointerId.current !== null) return;
    pointerId.current = event.pointerId;
    canvas.setPointerCapture(event.pointerId);
    onStrokeStart(toImage(event), brushSize, event.timeStamp);
  }

  function onMove(event: ReactPointerEvent) {
    trackCursor(event);
    if (panning) {
      const element = viewport.current;
      if (element) {
        element.scrollLeft =
          panStart.current.left - (event.clientX - panStart.current.x);
        element.scrollTop =
          panStart.current.top - (event.clientY - panStart.current.y);
      }
      return;
    }
    if (event.pointerId !== pointerId.current) return;
    for (const coalesced of event.nativeEvent.getCoalescedEvents?.() ?? [
      event.nativeEvent,
    ])
      onStrokeMove(toImage(coalesced), coalesced.timeStamp);
  }

  function onKeydown(event: ReactKeyboardEvent) {
    if (event.key === " " || event.code === "Space") {
      if (!event.repeat) setSpaceDown(true);
      event.preventDefault();
      return;
    }
    const command = canvasCommandFor(event);
    if (!command) return;
    event.preventDefault();
    onCommand(command);
  }

  function onKeyup(event: ReactKeyboardEvent) {
    if (event.key !== " " && event.code !== "Space") return;
    setSpaceDown(false);
    event.preventDefault();
  }

  function onUp(event: ReactPointerEvent) {
    if (panning) {
      setPanning(false);
      return;
    }
    if (event.pointerId !== pointerId.current) return;
    pointerId.current = null;
    onStrokeEnd();
  }

  return (
    <div className="canvas-frame editor-canvas">
      <div ref={viewport} className="canvas-viewport">
        <div
          ref={host}
          className={`canvas-host${spaceDown ? " pan" : ""}${panning ? " panning" : ""}`}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: role="application" is a focusable widget; the image needs focus for its single-key shortcuts (WCAG 2.1.4).
          tabIndex={0}
          role="application"
          aria-label={t("canvas.label")}
          aria-keyshortcuts="B S E [ ] + = - _ 0 1"
          style={{
            width: `${imageSize.width * zoom}px`,
            height: `${imageSize.height * zoom}px`,
          }}
          onKeyDown={onKeydown}
          onKeyUp={onKeyup}
          onBlur={() => setSpaceDown(false)}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onPointerLeave={() => setCursor(null)}
        >
          {cursor && !spaceDown && (
            <div
              className="brush-cursor"
              aria-hidden="true"
              style={{
                width: `${brushSize * zoom}px`,
                height: `${brushSize * zoom}px`,
                left: `${cursor.x}px`,
                top: `${cursor.y}px`,
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
