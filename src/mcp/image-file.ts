// Decoding and encoding with @napi-rs/canvas (Skia), the Node stand-in for the browser's
// createImageBitmap and canvas.toBlob.
import { createCanvas, loadImage } from "@napi-rs/canvas";
import type { RasterImage } from "../core/raster.ts";
import { drawUpright } from "./png-orientation.ts";

export const MAX_PIXELS = 100_000_000;
// The quality the web app exports with (src/export/encode.ts).
const QUALITY = 92;

export type OutputFormat = "png" | "jpeg" | "webp";

// EXIF orientation is applied, and an animation gives its first frame.
export async function decodeImage(bytes: Buffer): Promise<RasterImage> {
  const image = await loadImage(bytes);
  if (image.width * image.height > MAX_PIXELS)
    throw new Error(
      `${image.width}x${image.height} is over the ${MAX_PIXELS / 1_000_000} megapixel limit`,
    );
  const canvas = drawUpright(bytes, image);
  const { width, height } = canvas;
  const context = canvas.getContext("2d");
  return {
    width,
    height,
    data: context.getImageData(0, 0, width, height).data,
  };
}

// Only pixels are written, so no EXIF metadata reaches the file.
export function encodeImage(
  image: RasterImage,
  format: OutputFormat,
): Promise<Buffer> {
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext("2d");
  const target = context.createImageData(image.width, image.height);
  target.data.set(image.data);
  // JPEG has no transparency, so transparent pixels are flattened onto white.
  if (format === "jpeg") flattenOnWhite(target.data);
  context.putImageData(target, 0, 0);
  return format === "png"
    ? canvas.encode("png")
    : canvas.encode(format, QUALITY);
}

function flattenOnWhite(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const alpha = (data[i + 3] ?? 0) / 255;
    for (let c = 0; c < 3; c++)
      data[i + c] = (data[i + c] ?? 0) * alpha + 255 * (1 - alpha);
    data[i + 3] = 255;
  }
}
