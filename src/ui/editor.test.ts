import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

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

import { CodedError } from "../errors";
import { useEditor } from "./editor";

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

    expect(editor.fileName.value).toBe("newer.png");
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

    expect(editor.error.value).toBe("");
    expect(editor.fileName.value).toBe("newer.png");
  });

  it("drops a link whose fetch finishes after a file was opened", async () => {
    const fetching = deferred<Blob>();
    mocks.fetchImage.mockImplementationOnce(() => fetching.promise);
    mocks.decodeImage.mockResolvedValue(decoded());
    const editor = useEditor();

    const link = editor.openUrl(new URL("https://images.test/slow.png"));
    expect(editor.loading.value).toBe(true);
    await editor.open(blob, "file.png");
    expect(editor.loading.value).toBe(false);
    fetching.resolve(blob);
    await link;

    expect(editor.fileName.value).toBe("file.png");
    expect(mocks.renderer.setImage).toHaveBeenCalledOnce();
    expect(editor.loading.value).toBe(false);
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
    expect(editor.loading.value).toBe(true);
    expect(editor.fileName.value).toBe("");

    newerFetch.resolve(blob);
    await newer;
    expect(editor.loading.value).toBe(false);
    expect(editor.fileName.value).toBe("newer.png");
  });

  it("clears the reduction notice when the next image needed no reduction", async () => {
    mocks.decodeImage.mockResolvedValueOnce({
      ...decoded(),
      originalSize: { width: 12000, height: 6000 },
    });
    const editor = useEditor();
    await editor.open(blob, "big.png");
    expect(editor.notice.value).not.toBeNull();

    mocks.decodeImage.mockResolvedValueOnce(decoded());
    await editor.open(blob, "small.png");

    expect(editor.fileName.value).toBe("small.png");
    expect(editor.notice.value).toBeNull();
  });

  it("keeps the previous image and its notice when the next file fails to decode", async () => {
    const original = { width: 12000, height: 6000 };
    mocks.decodeImage.mockResolvedValueOnce({
      ...decoded(),
      originalSize: original,
    });
    const editor = useEditor();
    await editor.open(blob, "big.png");
    const notice = editor.notice.value;
    expect(notice).not.toBeNull();

    mocks.decodeImage.mockRejectedValueOnce(new CodedError("decode_failed"));
    await editor.open(blob, "broken.png");

    expect(editor.error.value).toBe("decode_failed");
    expect(editor.fileName.value).toBe("big.png");
    expect(editor.notice.value).toEqual(notice);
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

    expect(editor.maxBrush.value).toBe(4000);
    editor.actualSize();
    expect(editor.maxBrush.value).toBe(800);
    editor.zoom.value = 0.5;
    expect(editor.maxBrush.value).toBe(1600);
  });

  it("keeps the minimum brush size before the viewport is measured", async () => {
    mocks.decodeImage.mockResolvedValueOnce({
      bitmap: { width: 2, height: 2, close: vi.fn() },
    });
    const editor = useEditor();
    await editor.open(blob, "tiny.png");

    expect(editor.maxBrush.value).toBe(4);
  });

  it("clamps the size to the maximum when the zoom makes the screen narrower", async () => {
    const editor = useEditor();
    editor.setViewport({ width: 800, height: 600 });
    await editor.open(blob, "photo.png");
    editor.brushSize.value = 4000;

    editor.actualSize();
    await nextTick();
    expect(editor.brushSize.value).toBe(800);
  });

  it("keeps the keyboard shortcuts between the minimum and the new maximum", async () => {
    const editor = useEditor();
    editor.setViewport({ width: 800, height: 600 });
    await editor.open(blob, "photo.png");
    editor.actualSize();

    editor.brushSize.value = 800;
    editor.resizeBrush(1.25);
    expect(editor.brushSize.value).toBe(800);

    editor.brushSize.value = 5;
    editor.resizeBrush(0.8);
    expect(editor.brushSize.value).toBe(4);
  });
});

describe("the whole-image checkbox", () => {
  beforeEach(() => mocks.decodeImage.mockResolvedValue(decoded()));

  it("applies the whole image on the next canvas click and disarms", async () => {
    const editor = useEditor();
    await editor.open(blob, "edge.png");
    editor.settings.intensity = 80;
    editor.wholeImageArmed.value = true;

    editor.beginStroke({ x: 5, y: 5 }, 10);

    const operations = mocks.renderer.render.mock.lastCall?.[0] ?? [];
    expect(operations.at(-1)?.mask).toBe("whole");
    expect(operations.at(-1)?.settings.intensity).toBe(80);
    expect(editor.wholeImageArmed.value).toBe(false);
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
    editor.wholeImageArmed.value = true;

    await editor.open(blob, "second.png");

    expect(editor.wholeImageArmed.value).toBe(false);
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
    editor.format.value = "webp";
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

  it("refuses while the WebGL context is lost and downloads again after", async () => {
    mocks.decodeImage.mockResolvedValue(decoded());
    mocks.encodeImage.mockResolvedValue(new Blob(["encoded"]));
    const editor = useEditor();
    await editor.open(blob, "photo.png");

    mocks.renderer.contextLost = true;
    await editor.download();
    expect(editor.error.value).toBe("webgl_context_lost");
    expect(mocks.renderer.toCanvas).not.toHaveBeenCalled();
    expect(mocks.downloadBlob).not.toHaveBeenCalled();

    mocks.renderer.contextLost = false;
    await editor.download();
    expect(editor.error.value).toBe("");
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
    expect(editor.notice.value).toEqual(notice);

    mocks.renderer.contextLost = true;
    await editor.open(blob, "second.png");

    expect(editor.error.value).toBe("webgl_context_lost");
    expect(editor.fileName.value).toBe("first.png");
    expect(editor.notice.value).toEqual(notice);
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
    expect(editor.canUndo.value).toBe(true);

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
    expect(editor.error.value).toBe("webgl_context_lost");
    expect(editor.fileName.value).toBe("first.png");
    expect(editor.canUndo.value).toBe(true);
    expect(editor.notice.value).toEqual(notice);
  });

  it("refuses a link while the context is lost without fetching it", async () => {
    mocks.decodeImage.mockResolvedValue(decoded());
    const editor = useEditor();
    await editor.open(blob, "first.png");

    mocks.renderer.contextLost = true;
    await editor.openUrl(new URL("https://images.test/other.png"));

    expect(editor.error.value).toBe("webgl_context_lost");
    expect(editor.fileName.value).toBe("first.png");
    expect(editor.loading.value).toBe(false);
    expect(mocks.fetchImage).not.toHaveBeenCalled();
  });

  it("shows an error when the context is lost and clears it when restored", async () => {
    mocks.decodeImage.mockResolvedValue(decoded());
    const editor = useEditor();
    await editor.open(blob, "photo.png");

    mocks.renderer.canvas.dispatchEvent(new Event("webglcontextlost"));
    expect(editor.error.value).toBe("webgl_context_lost");

    mocks.renderer.canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(editor.error.value).toBe("");
  });

  it("keeps an unrelated error when the context is restored", async () => {
    mocks.decodeImage.mockResolvedValue(decoded());
    const editor = useEditor();
    await editor.open(blob, "photo.png");

    editor.error.value = "decode_failed";
    mocks.renderer.canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(editor.error.value).toBe("decode_failed");
  });
});
