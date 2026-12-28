import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decodeImage } from "./image-file.ts";
import { storedAs, tiff, unreliablePngs, withExif } from "./png-fixtures.ts";
import { tools } from "./tools.ts";

let directory = "";
let png = "";

function run(args: Record<string, unknown>) {
  const tool = tools.find(({ name }) => name === "blur");
  if (!tool) throw new Error("blur is not exported");
  return tool.run(args);
}

const text = async (args: Record<string, unknown>) =>
  (await run(args)).content[0]?.text ?? "";

// Black and white 3 px squares.
function checker(width = 80, height = 60) {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#000";
  for (let y = 0; y < height; y += 3) {
    for (let x = (y / 3) % 2 ? 3 : 0; x < width; x += 6) {
      context.fillRect(x, y, 3, 3);
    }
  }
  return canvas;
}

async function pixels(path: string) {
  return decodeImage(await readFile(path));
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "blur-mcp-"));
  png = join(directory, "shot.png");
  await writeFile(png, await checker().encode("png"));
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("tool definitions", () => {
  it("exports exactly one tool, named blur", () => {
    expect(tools.map(({ name }) => name)).toEqual(["blur"]);
  });

  it("describes the synonyms and warns that a blur is not redaction", () => {
    const description = tools[0]?.description ?? "";
    expect(description).toContain("pixelate");
    expect(description).toContain("mosaic");
    expect(description).toContain("not redaction");
  });
});

describe("blur", () => {
  it.each(["gaussian", "pixelate", "motion"])(
    "%s processes a region of a file and leaves the rest",
    async (effect) => {
      const target = join(directory, `${effect}.png`);
      const result = await run({
        path: png,
        effect,
        intensity: 100,
        x: 10,
        y: 10,
        width: 30,
        height: 20,
        output_path: target,
      });
      expect(result.isError).toBeUndefined();
      const before = await pixels(png);
      const after = await pixels(target);
      let inside = 0;
      let outside = 0;
      for (let i = 0; i < before.data.length; i += 4) {
        if (before.data[i] === after.data[i]) continue;
        const x = (i / 4) % 80;
        const y = Math.floor(i / 4 / 80);
        if (x >= 10 && x < 40 && y >= 10 && y < 30) inside++;
        else outside++;
      }
      expect(inside).toBeGreaterThan(100);
      expect(outside).toBe(0);
    },
  );

  it("writes <name>-blurred beside the image and never overwrites by default", async () => {
    const target = join(directory, "shot-blurred.png");
    const first = await run({ path: png, effect: "gaussian" });
    expect(JSON.parse(first.content[0]?.text ?? "")).toMatchObject({
      output_path: target,
      width: 80,
      height: 60,
      region: "whole",
    });
    const written = await readFile(target);
    expect(await text({ path: png, effect: "pixelate" })).toContain(
      "already exists",
    );
    expect(await readFile(target)).toEqual(written);
    const replaced = await run({
      path: png,
      effect: "pixelate",
      overwrite: true,
    });
    expect(replaced.isError).toBeUndefined();
    expect(await readFile(target)).not.toEqual(written);
  });

  it.each(["jpg", "jpeg", "webp"])("reads and writes %s", async (extension) => {
    const source = join(directory, `photo.${extension}`);
    const type = extension === "webp" ? "webp" : "jpeg";
    await writeFile(source, await checker().encode(type, 95));
    const result = await run({ path: source, effect: "pixelate" });
    expect(result.isError).toBeUndefined();
    const out = await pixels(join(directory, `photo-blurred.${extension}`));
    expect([out.width, out.height]).toEqual([80, 60]);
  });

  it.each(["gif", "avif"] as const)("reads %s and writes PNG", async (type) => {
    const source = join(directory, `still-${type}.${type}`);
    const canvas = checker();
    await writeFile(
      source,
      type === "gif" ? await canvas.encode("gif") : await canvas.encode("avif"),
    );
    const result = await run({ path: source, effect: "gaussian" });
    expect(result.isError).toBeUndefined();
    const out = await readFile(join(directory, `still-${type}-blurred.png`));
    expect(out.subarray(1, 4).toString()).toBe("PNG");
  });

  it("reads bmp", async () => {
    // 2x2, 24 bits: a 54 byte header and two padded rows.
    const bmp = Buffer.alloc(70, 0x80);
    bmp.fill(0, 0, 54);
    bmp.write("BM");
    for (const [offset, value] of [
      [2, 70],
      [10, 54],
      [14, 40],
      [18, 2],
      [22, 2],
    ] as const) {
      bmp.writeUInt32LE(value, offset);
    }
    bmp.writeUInt16LE(1, 26);
    bmp.writeUInt16LE(24, 28);
    const source = join(directory, "tiny.bmp");
    await writeFile(source, bmp);
    const result = await run({ path: source, effect: "gaussian" });
    expect(result.isError).toBeUndefined();
  });

  it("applies EXIF rotation and writes no metadata", async () => {
    const jpeg = await checker().encode("jpeg", 95);
    // APP1 Exif block with Orientation = 6 (rotate 90 degrees).
    const exif = Buffer.concat([
      Buffer.from("Exif\0\0"),
      Buffer.from([
        0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0,
        0, 0, 0, 0, 0,
      ]),
    ]);
    const source = join(directory, "phone.jpg");
    await writeFile(
      source,
      Buffer.concat([
        jpeg.subarray(0, 2),
        Buffer.from([0xff, 0xe1, 0, exif.length + 2]),
        exif,
        jpeg.subarray(2),
      ]),
    );
    const result = await run({ path: source, effect: "gaussian" });
    expect(JSON.parse(result.content[0]?.text ?? "")).toMatchObject({
      width: 60,
      height: 80,
    });
    const out = await readFile(join(directory, "phone-blurred.jpg"));
    expect(out.includes("Exif")).toBe(false);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    "blurs the region as displayed in a PNG with orientation %i",
    async (orientation) => {
      // A red corner makes every orientation differ from the others.
      const canvas = checker();
      const context = canvas.getContext("2d");
      context.fillStyle = "#f00";
      context.fillRect(0, 0, 20, 12);
      const upright = await canvas.encode("png");
      const files = {
        plain: upright,
        tagged: withExif(
          await storedAs(upright, orientation),
          tiff(orientation),
        ),
      };
      const results = [];
      for (const [name, bytes] of Object.entries(files)) {
        const source = join(directory, `${name}-${orientation}.png`);
        const output_path = join(directory, `${name}-${orientation}-out.png`);
        await writeFile(source, bytes);
        const result = await run({
          path: source,
          effect: "pixelate",
          x: 45,
          y: 5,
          width: 30,
          height: 20,
          output_path,
        });
        expect(result.isError).toBeUndefined();
        results.push(await pixels(output_path));
      }
      expect(results[1]).toEqual(results[0]);
    },
  );

  it("refuses a PNG whose orientation is not certain", async () => {
    const output_path = join(directory, "unsure-out.png");
    for (const [name, bytes] of unreliablePngs(await readFile(png))) {
      const source = join(directory, "unsure.png");
      await writeFile(source, bytes);
      const result = await run({
        path: source,
        effect: "gaussian",
        output_path,
      });
      expect(result.isError, name).toBe(true);
      expect(result.content[0]?.text, name).toContain("Could not process");
    }
    await expect(readFile(output_path)).rejects.toThrow();
  });

  it("accepts an upright tag wherever it is", async () => {
    const source = join(directory, "upright-after.png");
    await writeFile(source, withExif(await readFile(png), tiff(1), "IEND"));
    const result = await run({ path: source, effect: "gaussian" });
    expect(result.isError).toBeUndefined();
  });

  it("flattens transparency onto white for JPEG", async () => {
    const source = join(directory, "clear.png");
    await writeFile(source, await createCanvas(10, 10).encode("png"));
    const target = join(directory, "clear.jpg");
    await run({ path: source, effect: "gaussian", output_path: target });
    expect((await pixels(target)).data[0]).toBeGreaterThan(250);
  });

  it("explains each way it can fail", async () => {
    const base = { path: png, effect: "gaussian" };
    const out = join(directory, "never.png");
    expect(await text({})).toContain("Missing `path`");
    expect(await text({ ...base, path: "relative.png" })).toContain("absolute");
    expect(await text({ ...base, path: "/x.tiff" })).toContain("Unsupported");
    expect(await text({ ...base, effect: "sepia" })).toContain("`effect`");
    expect(await text({ ...base, intensity: 0 })).toContain("`intensity`");
    expect(await text({ ...base, angle: 200 })).toContain("`angle`");
    expect(await text({ ...base, x: 1 })).toContain("region needs");
    expect(await text({ ...base, x: 0, y: 0, width: -1, height: 5 })).toContain(
      "region needs",
    );
    expect(
      await text({
        ...base,
        output_path: out,
        x: 500,
        y: 0,
        width: 5,
        height: 5,
      }),
    ).toContain("outside the image");
    expect(await text({ ...base, output_path: "out.png" })).toContain(
      "`output_path`",
    );
    expect(await text({ ...base, output_path: "/x.gif" })).toContain(
      "must end in",
    );
    expect(
      await text({ ...base, path: join(directory, "none.png") }),
    ).toContain("Could not find");
    const broken = join(directory, "broken.png");
    await writeFile(broken, "not an image");
    expect(await text({ ...base, path: broken, output_path: out })).toContain(
      "Could not process",
    );
    expect(
      await text({
        ...base,
        output_path: join(directory, "missing", "out.png"),
      }),
    ).toContain("Could not write");
    await expect(readFile(out)).rejects.toThrow();
  });
});
