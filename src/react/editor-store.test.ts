import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  decodeImage: vi.fn(),
  fetchImage: vi.fn(),
  encodeImage: vi.fn(),
  downloadBlob: vi.fn(),
  renderer: {
    maxTextureSize: 4096,
    canvas: new EventTarget(),
    contextLost: false,
    setImage: vi.fn(),
    render: vi.fn(),
    toCanvas: vi.fn(() => ({})),
    destroy: vi.fn(),
  },
}));

vi.mock("../browser/load-renderer", () => ({
  loadRenderer: async () => mocks.renderer,
}));
vi.mock("../input/decode", () => ({ decodeImage: mocks.decodeImage }));
vi.mock("../input/url", () => ({ fetchImage: mocks.fetchImage }));
vi.mock("../export/encode", async (original) => ({
  ...(await original<typeof import("../export/encode")>()),
  encodeImage: mocks.encodeImage,
}));
vi.mock("../export/download", async (original) => ({
  ...(await original<typeof import("../export/download")>()),
  downloadBlob: mocks.downloadBlob,
}));

import { speedStrength } from "../core/pincel";
import { CodedError } from "../errors";
import { createEditorStore } from "./editor-store";

const PROXY = "https://proxy.test/image";

function useEditor() {
  const store = createEditorStore(PROXY);
  return { ...store, state: store.getSnapshot };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function decoded() {
  return { bitmap: { width: 10, height: 10, close: vi.fn() } };
}

const blob = new Blob(["x"]);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.renderer.contextLost = false;
  mocks.renderer.canvas = new EventTarget();
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("cancelAnimationFrame", () => {});
});

describe("the store", () => {
  it("hands out the same snapshot until something changes and tells the listeners", () => {
    const editor = useEditor();
    const listener = vi.fn();
    const unsubscribe = editor.subscribe(listener);
    const before = editor.state();

    expect(editor.state()).toBe(before);
    editor.update({ tool: "eraser" });

    expect(editor.state()).not.toBe(before);
    expect(editor.state().tool).toBe("eraser");
    expect(listener).toHaveBeenCalledOnce();

    unsubscribe();
    editor.update({ tool: "blur" });
    expect(listener).toHaveBeenCalledOnce();
  });

  it("merges a change to the effect settings into the others", () => {
    const editor = useEditor();

    editor.updateSettings({ intensity: 80 });

    expect(editor.state().settings).toEqual({
      effect: "gaussian",
      intensity: 80,
      angle: 0,
    });
  });
});

describe("opening images", () => {
  it("drops a slower, older load that finishes after a newer one", async () => {
    const slow = deferred<ReturnType<typeof decoded>>();
    const older = decoded();
    const newer = decoded();
    mocks.decodeImage
      .mockImplementationOnce(() => slow.promise)
      .mockResolvedValueOnce(newer);
    const editor = useEditor();

    const first = editor.open(blob, "older.png");
    await vi.waitFor(() => expect(mocks.decodeImage).toHaveBeenCalledOnce());
    await editor.open(blob, "newer.png");
    slow.resolve(older);
    await first;

    expect(editor.state().fileName).toBe("newer.png");
    expect(mocks.renderer.setImage).toHaveBeenCalledOnce();
    expect(mocks.renderer.setImage).toHaveBeenCalledWith(newer.bitmap);
    expect(older.bitmap.close).toHaveBeenCalledOnce();
  });

  it("drops an older load that fails after a newer one succeeded", async () => {
    const slow = deferred<ReturnType<typeof decoded>>();
    mocks.decodeImage
      .mockImplementationOnce(() => slow.promise)
      .mockResolvedValueOnce(decoded());
    const editor = useEditor();

    const first = editor.open(blob, "older.png");
    await vi.waitFor(() => expect(mocks.decodeImage).toHaveBeenCalledOnce());
    await editor.open(blob, "newer.png");
    slow.reject(new Error("boom"));
    await first;

    expect(editor.state().error).toBe("");
    expect(editor.state().fileName).toBe("newer.png");
  });

  it("drops a link whose fetch finishes after a file was opened", async () => {
    const fetching = deferred<Blob>();
    mocks.fetchImage.mockImplementationOnce(() => fetching.promise);
    mocks.decodeImage.mockResolvedValue(decoded());
    const editor = useEditor();

    const url = new URL("https://images.test/slow.png");
    const link = editor.openUrl(url);
    expect(editor.state().loading).toBe(true);
    expect(mocks.fetchImage).toHaveBeenCalledWith(url, PROXY);
    await editor.open(blob, "file.png");
    expect(editor.state().loading).toBe(false);
    fetching.resolve(blob);
    await link;

    expect(editor.state().fileName).toBe("file.png");
    expect(mocks.renderer.setImage).toHaveBeenCalledOnce();
    expect(editor.state().loading).toBe(false);
  });

  it("keeps the spinner for the newest link when an older link finishes", async () => {
    const olderFetch = deferred<Blob>();
    const newerFetch = deferred<Blob>();
    mocks.fetchImage
      .mockImplementationOnce(() => olderFetch.promise)
      .mockImplementationOnce(() => newerFetch.promise);
    mocks.decodeImage.mockResolvedValue(decoded());
    const editor = useEditor();

    const older = editor.openUrl(new URL("https://images.test/older.png"));
    const newer = editor.openUrl(new URL("https://images.test/newer.png"));
    olderFetch.resolve(blob);
    await older;
    expect(editor.state().loading).toBe(true);
    expect(editor.state().fileName).toBe("");

    newerFetch.resolve(blob);
    await newer;
    expect(editor.state().loading).toBe(false);
    expect(editor.state().fileName).toBe("newer.png");
  });

  it("clears the reduction notice when the next image needed no reduction", async () => {
    mocks.decodeImage.mockResolvedValueOnce({
      ...decoded(),
      originalSize: { width: 12000, height: 6000 },
    });
    const editor = useEditor();
    await editor.open(blob, "big.png");
    expect(editor.state().notice).not.toBeNull();

    mocks.decodeImage.mockResolvedValueOnce(decoded());
    await editor.open(blob, "small.png");

    expect(editor.state().fileName).toBe("small.png");
    expect(editor.state().notice).toBeNull();
  });

  it("keeps the previous image and its notice when the next file fails to decode", async () => {
    const original = { width: 12000, height: 6000 };
    mocks.decodeImage.mockResolvedValueOnce({
      ...decoded(),
      originalSize: original,
    });
    const editor = useEditor();
    await editor.open(blob, "big.png");
    const notice = editor.state().notice;
    expect(notice).not.toBeNull();

    mocks.decodeImage.mockRejectedValueOnce(new CodedError("decode_failed"));
    await editor.open(blob, "broken.png");

    expect(editor.state().error).toBe("decode_failed");
    expect(editor.state().fileName).toBe("big.png");
    expect(editor.state().notice).toEqual(notice);
    expect(mocks.renderer.setImage).toHaveBeenCalledOnce();
  });
});

describe("brush size", () => {
  const large = {
    bitmap: { width: 4000, height: 3000, close: vi.fn() },
  };

  beforeEach(() => mocks.decodeImage.mockResolvedValue(large));

  it("follows the visible width and never passes the image width", async () => {
    const editor = useEditor();
    editor.setViewport({ width: 800, height: 600 });
    await editor.open(blob, "photo.png");

    expect(editor.state().maxBrush).toBe(4000);
    editor.actualSize();
    expect(editor.state().maxBrush).toBe(800);
    editor.zoomOut();
    editor.zoomOut();
    expect(editor.state().maxBrush).toBe(1600);
  });

  it("keeps the minimum brush size before the viewport is measured", async () => {
    mocks.decodeImage.mockResolvedValueOnce({
      bitmap: { width: 2, height: 2, close: vi.fn() },
    });
    const editor = useEditor();
    await editor.open(blob, "tiny.png");

    expect(editor.state().maxBrush).toBe(4);
  });

  it("clamps the size to the maximum when the zoom makes the screen narrower", async () => {
    const editor = useEditor();
    editor.setViewport({ width: 800, height: 600 });
    await editor.open(blob, "photo.png");
    editor.update({ brushSize: 4000 });
    expect(editor.state().brushSize).toBe(4000);

    editor.actualSize();
    expect(editor.state().brushSize).toBe(800);
  });

  it("keeps the keyboard shortcuts between the minimum and the new maximum", async () => {
    const editor = useEditor();
    editor.setViewport({ width: 800, height: 600 });
    await editor.open(blob, "photo.png");
    editor.actualSize();

    editor.update({ brushSize: 800 });
    editor.resizeBrush(1.25);
    expect(editor.state().brushSize).toBe(800);

    editor.update({ brushSize: 5 });
    editor.resizeBrush(0.8);
    expect(editor.state().brushSize).toBe(4);
  });
});

describe("zoom", () => {
  beforeEach(() => mocks.decodeImage.mockResolvedValue(decoded()));

  it("fits the image to the viewport and follows it while fitting", async () => {
    mocks.decodeImage.mockResolvedValue({
      bitmap: { width: 1600, height: 1200, close: vi.fn() },
    });
    const editor = useEditor();
    editor.setViewport({ width: 800, height: 600 });
    await editor.open(blob, "big.png");

    expect(editor.state().zoom).toBe(0.5);
    expect(editor.state().zoomPercent).toBe(50);

    editor.setViewport({ width: 400, height: 300 });
    expect(editor.state().zoom).toBe(0.25);

    editor.actualSize();
    editor.setViewport({ width: 800, height: 600 });
    expect(editor.state().zoom).toBe(1);

    editor.fitToScreen();
    expect(editor.state().zoom).toBe(0.5);
  });

  it("steps by the zoom ratio and stops at the limits", async () => {
    const editor = useEditor();
    await editor.open(blob, "edge.png");

    expect(editor.state().zoomPercent).toBe(100);
    editor.zoomIn();
    expect(editor.state().zoomPercent).toBe(141);
    editor.zoomOut();
    expect(editor.state().zoomPercent).toBe(100);

    for (let i = 0; i < 20; i++) editor.zoomIn();
    expect(editor.state().zoomPercent).toBe(800);
    expect(editor.state().canZoomIn).toBe(false);
    expect(editor.state().canZoomOut).toBe(true);

    for (let i = 0; i < 40; i++) editor.zoomOut();
    expect(editor.state().zoomPercent).toBe(10);
    expect(editor.state().canZoomOut).toBe(false);
  });

  it("zooms with the wheel and stops following the viewport", async () => {
    const editor = useEditor();
    await editor.open(blob, "edge.png");

    editor.wheelZoom(100);
    expect(editor.state().zoomPercent).toBe(86);
    editor.wheelZoom(-100);
    expect(editor.state().zoomPercent).toBe(100);
  });
});

describe("the whole-image checkbox", () => {
  beforeEach(() => mocks.decodeImage.mockResolvedValue(decoded()));

  it("applies the whole image on the next canvas click and disarms", async () => {
    const editor = useEditor();
    await editor.open(blob, "edge.png");
    editor.updateSettings({ intensity: 80 });
    editor.update({ wholeImageArmed: true });

    editor.beginStroke({ x: 5, y: 5 }, 10);

    const operations = mocks.renderer.render.mock.lastCall?.[0] ?? [];
    expect(operations.at(-1)?.mask).toBe("whole");
    expect(operations.at(-1)?.settings.intensity).toBe(80);
    expect(editor.state().wholeImageArmed).toBe(false);
    editor.endStroke();
    expect(mocks.renderer.render.mock.lastCall?.[0]).toHaveLength(1);
  });

  it("paints a stroke on the next canvas click when it is unchecked", async () => {
    const editor = useEditor();
    await editor.open(blob, "edge.png");

    editor.beginStroke({ x: 5, y: 5 }, 10);

    const operations = mocks.renderer.render.mock.lastCall?.[0] ?? [];
    expect(operations.at(-1)?.mask).not.toBe("whole");
    editor.endStroke();
  });

  it("returns to unchecked when a new image opens", async () => {
    const editor = useEditor();
    await editor.open(blob, "first.png");
    editor.update({ wholeImageArmed: true });

    await editor.open(blob, "second.png");

    expect(editor.state().wholeImageArmed).toBe(false);
  });
});

describe("painting", () => {
  beforeEach(() => mocks.decodeImage.mockResolvedValue(decoded()));

  function rendered() {
    return mocks.renderer.render.mock.lastCall?.[0] ?? [];
  }

  it("ignores a stroke while no image is open", () => {
    const editor = useEditor();

    editor.beginStroke({ x: 1, y: 1 }, 10);
    editor.extendStroke({ x: 2, y: 2 });
    editor.endStroke();

    expect(mocks.renderer.render).not.toHaveBeenCalled();
    expect(editor.state().canUndo).toBe(false);
  });

  it("paints a hard solid stroke by default", async () => {
    const editor = useEditor();
    await editor.open(blob, "edge.png");
    editor.updateSettings({ effect: "pixelate", intensity: 70 });

    editor.beginStroke({ x: 1, y: 1 }, 12);
    editor.extendStroke({ x: 4, y: 4 }, 16);
    editor.endStroke();

    expect(rendered()).toEqual([
      {
        kind: "effect",
        settings: { effect: "pixelate", intensity: 70, angle: 0 },
        mask: [
          {
            diameter: 12,
            points: [
              { x: 1, y: 1 },
              { x: 4, y: 4 },
            ],
          },
        ],
      },
    ]);
    expect(editor.state().canUndo).toBe(true);
  });

  it("paints a Pincel stroke whose strength follows the pointer speed", async () => {
    const editor = useEditor();
    await editor.open(blob, "edge.png");
    editor.update({ applicator: "brush" });

    editor.beginStroke({ x: 0, y: 0 }, 10, 100);
    editor.extendStroke({ x: 30, y: 40 }, 150);
    editor.extendStroke({ x: 30, y: 40 }, 200);
    editor.endStroke();

    const stroke = rendered()[0]?.mask[0];
    expect(stroke.pincel).toBe(true);
    expect(stroke.softness).toBeUndefined();
    expect(stroke.points).toHaveLength(3);
    expect(stroke.strength).toEqual([1, speedStrength(50, 50), 1]);
  });

  it("paints a spray stroke with the softness slider as a fraction", async () => {
    const editor = useEditor();
    await editor.open(blob, "edge.png");
    editor.update({ applicator: "spray", softness: 30 });

    editor.beginStroke({ x: 1, y: 1 }, 10);
    editor.endStroke();

    const stroke = rendered()[0]?.mask[0];
    expect(stroke.softness).toBe(0.3);
    expect(stroke.pincel).toBeUndefined();
    expect(stroke.strength).toBeUndefined();
  });

  it("keeps the settings a stroke was painted with when they change afterwards", async () => {
    const editor = useEditor();
    await editor.open(blob, "edge.png");
    editor.beginStroke({ x: 1, y: 1 }, 10);
    editor.endStroke();

    editor.updateSettings({ intensity: 90 });
    editor.update({ softness: 80 });

    const operation = rendered()[0];
    expect(operation?.settings.intensity).toBe(50);
    expect(operation?.mask[0].softness).toBeUndefined();
  });

  it("does not merge strokes of different applicators into one mask", async () => {
    const editor = useEditor();
    await editor.open(blob, "edge.png");

    editor.beginStroke({ x: 1, y: 1 }, 10);
    editor.endStroke();
    editor.update({ applicator: "spray" });
    editor.beginStroke({ x: 2, y: 2 }, 10);
    editor.endStroke();
    editor.update({ applicator: "brush" });
    editor.beginStroke({ x: 3, y: 3 }, 10);
    editor.endStroke();

    expect(rendered()).toHaveLength(3);
  });

  it("restores the original pixels with the eraser whatever the applicator", async () => {
    const editor = useEditor();
    await editor.open(blob, "edge.png");
    editor.update({ applicator: "spray" });
    editor.beginStroke({ x: 1, y: 1 }, 10);
    editor.endStroke();

    editor.update({ tool: "eraser" });
    editor.beginStroke({ x: 2, y: 2 }, 20);
    editor.extendStroke({ x: 3, y: 3 }, 16);
    editor.endStroke();

    const operations = rendered();
    expect(operations).toHaveLength(2);
    expect(operations[1]).toEqual({
      kind: "restore",
      mask: [
        {
          diameter: 20,
          points: [
            { x: 2, y: 2 },
            { x: 3, y: 3 },
          ],
        },
      ],
    });
  });

  it("ignores points after the stroke ended", async () => {
    const editor = useEditor();
    await editor.open(blob, "edge.png");
    editor.beginStroke({ x: 1, y: 1 }, 10);
    editor.endStroke();

    editor.extendStroke({ x: 5, y: 5 });
    editor.endStroke();

    expect(rendered()[0]?.mask[0].points).toEqual([{ x: 1, y: 1 }]);
  });

  it("keeps the whole-image checkbox armed through a stroke that never starts", async () => {
    const editor = useEditor();
    editor.update({ wholeImageArmed: true });

    editor.beginStroke({ x: 1, y: 1 }, 10);

    expect(editor.state().wholeImageArmed).toBe(true);
  });
});

describe("history", () => {
  beforeEach(() => mocks.decodeImage.mockResolvedValue(decoded()));

  it("enables undo and redo as edits come and go", async () => {
    const editor = useEditor();
    await editor.open(blob, "edge.png");
    expect(editor.state().canUndo).toBe(false);
    expect(editor.state().canRedo).toBe(false);

    editor.blurEntireImage();
    expect(editor.state().canUndo).toBe(true);

    editor.undo();
    expect(editor.state().canUndo).toBe(false);
    expect(editor.state().canRedo).toBe(true);

    editor.redo();
    expect(editor.state().canUndo).toBe(true);
    expect(editor.state().canRedo).toBe(false);
  });

  it("doesn't undo while a stroke is being painted", async () => {
    const editor = useEditor();
    await editor.open(blob, "edge.png");
    editor.blurEntireImage();

    editor.beginStroke({ x: 1, y: 1 }, 10);
    editor.undo();
    expect(editor.state().canRedo).toBe(false);

    editor.endStroke();
    editor.undo();
    expect(editor.state().canRedo).toBe(true);
  });
});

describe("download", () => {
  it("names the file and picks the format as they were when it started", async () => {
    mocks.decodeImage.mockResolvedValue(decoded());
    const encoding = deferred<Blob>();
    mocks.encodeImage.mockImplementationOnce(() => encoding.promise);
    const editor = useEditor();
    await editor.open(blob, "first.png");

    const saving = editor.download();
    editor.update({ format: "webp" });
    await editor.open(blob, "second.png");
    const encoded = new Blob(["encoded"]);
    encoding.resolve(encoded);
    await saving;

    expect(mocks.encodeImage).toHaveBeenCalledWith(expect.anything(), "png");
    expect(mocks.downloadBlob).toHaveBeenCalledWith(
      encoded,
      "first-blurred.png",
    );
  });

  it.each([
    ["png", "photo-blurred.png"],
    ["jpg", "photo-blurred.jpg"],
    ["jpeg", "photo-blurred.jpeg"],
    ["webp", "photo-blurred.webp"],
  ] as const)("saves %s as %s", async (format, fileName) => {
    mocks.decodeImage.mockResolvedValue(decoded());
    const encoded = new Blob(["encoded"]);
    mocks.encodeImage.mockResolvedValue(encoded);
    const editor = useEditor();
    await editor.open(blob, "photo.heic");
    editor.update({ format });

    await editor.download();

    expect(mocks.encodeImage).toHaveBeenCalledWith(expect.anything(), format);
    expect(mocks.downloadBlob).toHaveBeenCalledWith(encoded, fileName);
  });

  it("ignores a download while no image is open", async () => {
    const editor = useEditor();
    await editor.start();

    await editor.download();

    expect(mocks.encodeImage).not.toHaveBeenCalled();
    expect(mocks.downloadBlob).not.toHaveBeenCalled();
    expect(editor.state().error).toBe("");
  });

  it("shows the error and saves nothing when the export fails, then clears it on the next try", async () => {
    mocks.decodeImage.mockResolvedValue(decoded());
    mocks.encodeImage.mockRejectedValueOnce(new CodedError("export_failed"));
    const editor = useEditor();
    await editor.open(blob, "photo.png");

    await editor.download();
    expect(editor.state().error).toBe("export_failed");
    expect(mocks.downloadBlob).not.toHaveBeenCalled();

    mocks.encodeImage.mockResolvedValueOnce(new Blob(["encoded"]));
    await editor.download();
    expect(editor.state().error).toBe("");
    expect(mocks.downloadBlob).toHaveBeenCalledOnce();
  });

  it("reports an unexpected failure as unknown", async () => {
    mocks.decodeImage.mockResolvedValue(decoded());
    mocks.encodeImage.mockRejectedValueOnce(new Error("boom"));
    const editor = useEditor();
    await editor.open(blob, "photo.png");

    await editor.download();

    expect(editor.state().error).toBe("unknown");
    expect(mocks.downloadBlob).not.toHaveBeenCalled();
  });

  it("refuses while the WebGL context is lost and downloads again after", async () => {
    mocks.decodeImage.mockResolvedValue(decoded());
    mocks.encodeImage.mockResolvedValue(new Blob(["encoded"]));
    const editor = useEditor();
    await editor.open(blob, "photo.png");

    mocks.renderer.contextLost = true;
    await editor.download();
    expect(editor.state().error).toBe("webgl_context_lost");
    expect(mocks.renderer.toCanvas).not.toHaveBeenCalled();
    expect(mocks.downloadBlob).not.toHaveBeenCalled();

    mocks.renderer.contextLost = false;
    await editor.download();
    expect(editor.state().error).toBe("");
    expect(mocks.downloadBlob).toHaveBeenCalledOnce();
  });
});

describe("WebGL context loss", () => {
  it("refuses to open a file while the context is lost and keeps the open image", async () => {
    const original = { width: 12000, height: 6000 };
    mocks.decodeImage.mockResolvedValue({
      ...decoded(),
      originalSize: original,
    });
    const editor = useEditor();
    await editor.open(blob, "first.png");
    const notice = {
      original,
      scaled: { width: 10, height: 10 },
      max: 4096,
    };
    expect(editor.state().notice).toEqual(notice);

    mocks.renderer.contextLost = true;
    await editor.open(blob, "second.png");

    expect(editor.state().error).toBe("webgl_context_lost");
    expect(editor.state().fileName).toBe("first.png");
    expect(editor.state().notice).toEqual(notice);
    expect(mocks.decodeImage).toHaveBeenCalledOnce();
    expect(mocks.renderer.setImage).toHaveBeenCalledOnce();
  });

  it("keeps the open image, edits and notice when the context drops during decoding", async () => {
    const original = { width: 12000, height: 6000 };
    mocks.decodeImage.mockResolvedValueOnce({
      ...decoded(),
      originalSize: original,
    });
    const editor = useEditor();
    await editor.open(blob, "first.png");
    editor.blurEntireImage();
    const notice = {
      original,
      scaled: { width: 10, height: 10 },
      max: 4096,
    };
    expect(editor.state().canUndo).toBe(true);

    const pending = deferred<ReturnType<typeof decoded>>();
    mocks.decodeImage.mockReturnValueOnce(pending.promise);
    const reopening = editor.open(blob, "second.png");
    await vi.waitFor(() => expect(mocks.decodeImage).toHaveBeenCalledTimes(2));

    mocks.renderer.contextLost = true;
    const next = decoded();
    pending.resolve(next);
    await reopening;

    expect(mocks.renderer.setImage).toHaveBeenCalledOnce();
    expect(next.bitmap.close).toHaveBeenCalledOnce();
    expect(editor.state().error).toBe("webgl_context_lost");
    expect(editor.state().fileName).toBe("first.png");
    expect(editor.state().canUndo).toBe(true);
    expect(editor.state().notice).toEqual(notice);
  });

  it("refuses a link while the context is lost without fetching it", async () => {
    mocks.decodeImage.mockResolvedValue(decoded());
    const editor = useEditor();
    await editor.open(blob, "first.png");

    mocks.renderer.contextLost = true;
    await editor.openUrl(new URL("https://images.test/other.png"));

    expect(editor.state().error).toBe("webgl_context_lost");
    expect(editor.state().fileName).toBe("first.png");
    expect(editor.state().loading).toBe(false);
    expect(mocks.fetchImage).not.toHaveBeenCalled();
  });

  it("shows an error when the context is lost and clears it when restored", async () => {
    mocks.decodeImage.mockResolvedValue(decoded());
    const editor = useEditor();
    await editor.open(blob, "photo.png");

    mocks.renderer.canvas.dispatchEvent(new Event("webglcontextlost"));
    expect(editor.state().error).toBe("webgl_context_lost");

    mocks.renderer.canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(editor.state().error).toBe("");
  });

  it("keeps an unrelated error when the context is restored", async () => {
    mocks.decodeImage.mockResolvedValue(decoded());
    const editor = useEditor();
    await editor.open(blob, "photo.png");

    editor.update({ error: "decode_failed" });
    mocks.renderer.canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(editor.state().error).toBe("decode_failed");
  });
});
