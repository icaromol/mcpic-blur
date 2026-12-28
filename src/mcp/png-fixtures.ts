import { crc32 } from "node:zlib";
import { createCanvas, loadImage } from "@napi-rs/canvas";

// The stored pixel (x, y) of a w x h PNG, mapped to where it shows for each orientation.
const SHOWN: ((x: number, y: number, w: number, h: number) => number[])[] = [
  (x, y) => [x, y],
  (x, y, w) => [w - 1 - x, y],
  (x, y, w, h) => [w - 1 - x, h - 1 - y],
  (x, y, _w, h) => [x, h - 1 - y],
  (x, y) => [y, x],
  (x, y, _w, h) => [h - 1 - y, x],
  (x, y, w, h) => [h - 1 - y, w - 1 - x],
  (x, y, w) => [y, w - 1 - x],
];

// The pixels to store so that an image tagged with `orientation` shows as `upright`.
export async function storedAs(
  upright: Buffer,
  orientation: number,
): Promise<Buffer> {
  const image = await loadImage(upright);
  const source = createCanvas(image.width, image.height).getContext("2d");
  source.drawImage(image, 0, 0);
  const shown = source.getImageData(0, 0, image.width, image.height);
  const swapped = orientation > 4;
  const w = swapped ? image.height : image.width;
  const h = swapped ? image.width : image.height;
  const canvas = createCanvas(w, h);
  const context = canvas.getContext("2d");
  const stored = context.createImageData(w, h);
  const map = SHOWN[orientation - 1];
  if (!map) throw new Error(`no orientation ${orientation}`);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [sx = 0, sy = 0] = map(x, y, w, h);
      const from = (sy * image.width + sx) * 4;
      stored.data.set(shown.data.subarray(from, from + 4), (y * w + x) * 4);
    }
  }
  context.putImageData(stored, 0, 0);
  return canvas.encode("png");
}

// A TIFF block whose only entry is the orientation.
export function tiff(orientation: number): Buffer {
  const block = Buffer.from(
    "4d4d002a00000008000101120003000000010000000000000000",
    "hex",
  );
  block.writeUInt16BE(orientation, 18);
  return block;
}

export function withExif(
  png: Buffer,
  data: Buffer,
  place: "IDAT" | "IEND" = "IDAT",
): Buffer {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write("eXIf", 4, "latin1");
  data.copy(chunk, 8);
  chunk.writeUInt32BE(
    crc32(chunk.subarray(4, 8 + data.length)),
    8 + data.length,
  );
  const at = png.indexOf(place, 8, "latin1") - 4;
  return Buffer.concat([png.subarray(0, at), chunk, png.subarray(at)]);
}

// PNGs whose orientation viewers do not agree on, or that cannot be read.
export function unreliablePngs(png: Buffer): [string, Buffer][] {
  const badChecksum = withExif(png, tiff(6));
  const at = badChecksum.indexOf("eXIf", 8, "latin1");
  badChecksum.writeUInt8(1, at + 4 + tiff(6).length);
  const twice = withExif(withExif(png, tiff(6)), tiff(1));
  return [
    ["after the pixels", withExif(png, tiff(6), "IEND")],
    [
      "with a JPEG prefix",
      withExif(png, Buffer.concat([Buffer.from("Exif\0\0"), tiff(6)])),
    ],
    ["with a bad checksum", badChecksum],
    ["given twice", twice],
    ["out of range", withExif(png, tiff(9))],
    ["not TIFF", withExif(png, Buffer.from("garbage!"))],
    ["cut short", withExif(png, tiff(6).subarray(0, 12))],
    ["cut inside an entry", withExif(png, tiff(6).subarray(0, 20))],
    ["one byte short of an entry", withExif(png, tiff(6).subarray(0, 21))],
    ["in a file without its end", withExif(png, tiff(6)).subarray(0, -12)],
  ];
}
