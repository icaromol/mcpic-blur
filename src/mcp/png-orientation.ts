// A PNG carries its orientation in an eXIf chunk, which the canvas does not apply.
import { crc32 } from "node:zlib";
import { type Canvas, createCanvas, type Image } from "@napi-rs/canvas";

const SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");

function unreliable(): never {
  throw new Error(
    "the orientation of this PNG cannot be determined reliably; save an upright copy or take a new screenshot",
  );
}

// IFD0 of the TIFF structure inside the chunk. No orientation tag means upright.
function tiffOrientation(tiff: Buffer): number {
  const order = tiff.toString("latin1", 0, 2);
  if (order !== "II" && order !== "MM") unreliable();
  const short = (at: number) => {
    if (at + 2 > tiff.length) unreliable();
    return order === "II" ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at);
  };
  const long = (at: number) => {
    if (at + 4 > tiff.length) unreliable();
    return order === "II" ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at);
  };
  if (short(2) !== 42) unreliable();
  const directory = long(4);
  if (directory < 8) unreliable();
  const count = short(directory);
  let orientation: number | undefined;
  for (let index = 0; index < count; index++) {
    const entry = directory + 2 + index * 12;
    if (entry + 12 > tiff.length) unreliable();
    if (short(entry) !== 0x0112) continue;
    const value = short(entry + 8);
    const isShort = short(entry + 2) === 3 && long(entry + 4) === 1;
    if (orientation !== undefined || !isShort || value < 1 || value > 8) {
      unreliable();
    }
    orientation = value;
  }
  return orientation ?? 1;
}

// 1 for anything that is not a PNG: the canvas orients the other formats itself.
function pngOrientation(bytes: Buffer): number {
  if (!bytes.subarray(0, SIGNATURE.length).equals(SIGNATURE)) return 1;
  let orientation: number | undefined;
  let afterPixels = false;
  let at = SIGNATURE.length;
  while (true) {
    // A chunk is a length, a type, the data and a checksum.
    if (at + 12 > bytes.length) unreliable();
    const end = at + 12 + bytes.readUInt32BE(at);
    if (end > bytes.length) unreliable();
    const type = bytes.toString("latin1", at + 4, at + 8);
    if (type === "IEND") return orientation ?? 1;
    if (type === "IDAT") afterPixels = true;
    if (type === "eXIf") {
      const checksum = crc32(bytes.subarray(at + 4, end - 4));
      if (
        orientation !== undefined ||
        checksum !== bytes.readUInt32BE(end - 4)
      ) {
        unreliable();
      }
      let data = bytes.subarray(at + 8, end - 4);
      const prefixed = data.toString("latin1", 0, 6) === "Exif\0\0";
      if (prefixed) data = data.subarray(6);
      orientation = tiffOrientation(data);
      // Common viewers ignore the chunk in these two forms and others may not.
      if (orientation !== 1 && (afterPixels || prefixed)) unreliable();
    }
    at = end;
  }
}

// The decoded image on a canvas, the way viewers display it.
export function drawUpright(bytes: Buffer, image: Image): Canvas {
  const orientation = pngOrientation(bytes);
  const { width: w, height: h } = image;
  const canvas = orientation > 4 ? createCanvas(h, w) : createCanvas(w, h);
  const context = canvas.getContext("2d");
  const transforms = [
    [1, 0, 0, 1, 0, 0],
    [-1, 0, 0, 1, w, 0],
    [-1, 0, 0, -1, w, h],
    [1, 0, 0, -1, 0, h],
    [0, 1, 1, 0, 0, 0],
    [0, 1, -1, 0, h, 0],
    [0, -1, -1, 0, h, w],
    [0, -1, 1, 0, 0, w],
  ] as const;
  const [a, b, c, d, e, f] = transforms[orientation - 1] ?? unreliable();
  context.setTransform(a, b, c, d, e, f);
  context.drawImage(image, 0, 0);
  context.resetTransform();
  return canvas;
}
