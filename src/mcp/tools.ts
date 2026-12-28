import { readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join } from "node:path";
import { type EffectId, effectIds } from "../core/effect-catalog.ts";
import { MAX_INTENSITY, MIN_INTENSITY } from "../core/intensity.ts";
import { type Region, renderOperations } from "../core/raster.ts";
import { decodeImage, encodeImage, type OutputFormat } from "./image-file.ts";
import type { ToolDefinition, ToolResult } from "./tool.ts";

const MAX_INPUT_BYTES = 100 * 1024 * 1024;
// The editor's starting intensity (src/ui/editor.ts).
const DEFAULT_INTENSITY = 50;

const INPUT_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".avif",
  ".bmp",
];
const OUTPUT_FORMATS: Record<string, OutputFormat> = {
  ".png": "png",
  ".jpg": "jpeg",
  ".jpeg": "jpeg",
  ".webp": "webp",
};

const REGION_KEYS = ["x", "y", "width", "height"] as const;

function fail(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

// A region, "whole" when no coordinate is given, or the message saying what is wrong.
function parseRegion(
  args: Record<string, unknown>,
): Region | "whole" | { error: string } {
  if (REGION_KEYS.every((key) => args[key] === undefined)) return "whole";
  const [x, y, width, height] = REGION_KEYS.map((key) => args[key]);
  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof width !== "number" ||
    typeof height !== "number" ||
    ![x, y, width, height].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0
  ) {
    return {
      error:
        "A region needs `x`, `y`, `width` and `height` as numbers, with a positive width and height. Omit all four to process the whole image.",
    };
  }
  return { x, y, width, height };
}

async function applyToFile(args: Record<string, unknown>): Promise<ToolResult> {
  const { path, effect, output_path, overwrite } = args;
  const intensity = args.intensity ?? DEFAULT_INTENSITY;
  const angle = args.angle ?? 0;

  if (typeof path !== "string" || path === "") {
    return fail("Missing `path`: give the absolute path of the image.");
  }
  if (!isAbsolute(path))
    return fail(`\`path\` must be absolute, got "${path}".`);
  const extension = extname(path).toLowerCase();
  if (!INPUT_EXTENSIONS.includes(extension)) {
    return fail(
      `Unsupported file type "${extension || "none"}". Accepted: ${INPUT_EXTENSIONS.join(", ")}.`,
    );
  }
  if (!effectIds.includes(effect as EffectId)) {
    return fail(`\`effect\` must be one of: ${effectIds.join(", ")}.`);
  }
  if (
    typeof intensity !== "number" ||
    !(intensity >= MIN_INTENSITY && intensity <= MAX_INTENSITY)
  ) {
    return fail(
      `\`intensity\` must be a number from ${MIN_INTENSITY} to ${MAX_INTENSITY}.`,
    );
  }
  if (typeof angle !== "number" || !(angle >= 0 && angle <= 180)) {
    return fail("`angle` must be a number from 0 to 180.");
  }
  const region = parseRegion(args);
  if (typeof region === "object" && "error" in region) {
    return fail(region.error);
  }

  let target: string;
  if (output_path === undefined) {
    const suffix = extension in OUTPUT_FORMATS ? extension : ".png";
    target = join(
      dirname(path),
      `${basename(path, extname(path))}-blurred${suffix}`,
    );
  } else if (typeof output_path === "string" && isAbsolute(output_path)) {
    target = output_path;
  } else {
    return fail("`output_path` must be an absolute path.");
  }
  const format = OUTPUT_FORMATS[extname(target).toLowerCase()];
  if (!format) {
    return fail(
      `The output file must end in ${Object.keys(OUTPUT_FORMATS).join(", ")}, got "${target}".`,
    );
  }

  let size: number;
  try {
    size = (await stat(path)).size;
  } catch {
    return fail(`Could not find "${path}".`);
  }
  if (size > MAX_INPUT_BYTES) {
    return fail(
      `The file is over the ${MAX_INPUT_BYTES / 1024 / 1024} MB limit.`,
    );
  }
  const taken = `"${target}" already exists. Pass overwrite: true or choose another output_path.`;
  if (overwrite !== true && (await exists(target))) return fail(taken);

  let bytes: Buffer;
  let width: number;
  let height: number;
  try {
    const image = await decodeImage(await readFile(path));
    ({ width, height } = image);
    if (
      region !== "whole" &&
      (region.x >= width ||
        region.y >= height ||
        region.x + region.width <= 0 ||
        region.y + region.height <= 0)
    ) {
      return fail(
        `The region is outside the image, which is ${width}x${height} pixels.`,
      );
    }
    const result = renderOperations(image, [
      {
        kind: "effect",
        settings: { effect: effect as EffectId, intensity, angle },
        mask: region,
      },
    ]);
    bytes = await encodeImage(result, format);
  } catch (error) {
    return fail(`Could not process "${path}" (${reason(error)}).`);
  }

  try {
    // "wx" fails with EEXIST if the file appeared after the check above.
    await writeFile(target, bytes, { flag: overwrite === true ? "w" : "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return fail(taken);
    return fail(`Could not write "${target}" (${reason(error)}).`);
  }

  const summary = {
    output_path: target,
    width,
    height,
    effect,
    intensity,
    region,
    note: "Blurred or pixelated text can sometimes be recovered. To hide a secret, cover it with a solid box instead.",
  };
  return {
    content: [{ type: "text", text: JSON.stringify(summary, null, 2) }],
  };
}

export const tools: ToolDefinition[] = [
  {
    name: "blur",
    title: "Blur or pixelate an image",
    description:
      "Applies a gaussian blur, pixelation or motion blur to a local image file, on this machine: " +
      "to one rectangle (x, y, width, height) or to the whole image. " +
      'Use it to blur, pixelate or mosaic an image; "mosaic" is what photo editors call the pixelate effect. ' +
      "Writes a new file next to the image " +
      "(or to output_path) without metadata. The image is read from disk and is not sent anywhere. " +
      "This is a visual blur, not redaction: blurred or pixelated content may be recoverable.",
    inputSchema: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: `Absolute path of the image. Accepted: ${INPUT_EXTENSIONS.join(", ")}.`,
        },
        effect: {
          type: "string",
          description: `One of: ${effectIds.join(", ")}.`,
        },
        intensity: {
          type: "number",
          description: `Strength from ${MIN_INTENSITY} to ${MAX_INTENSITY}, relative to the image's shorter side. Defaults to ${DEFAULT_INTENSITY}.`,
        },
        angle: {
          type: "number",
          description:
            "Motion blur direction in degrees, 0 (horizontal) to 180, counterclockwise. Defaults to 0.",
        },
        x: {
          type: "number",
          description:
            "Left edge of the region, in pixels of the image as displayed (after EXIF rotation). Give x, y, width and height together, or none for the whole image.",
        },
        y: {
          type: "number",
          description: "Top edge of the region, in pixels.",
        },
        width: { type: "number", description: "Region width in pixels." },
        height: { type: "number", description: "Region height in pixels." },
        output_path: {
          type: "string",
          description: `Absolute path for the result, ending in ${Object.keys(OUTPUT_FORMATS).join(", ")}. Defaults to <name>-blurred next to the image (PNG for gif, avif and bmp inputs).`,
        },
        overwrite: {
          type: "boolean",
          description:
            "Replace the output file if it exists. Defaults to false.",
        },
      },
      required: ["path", "effect"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      // overwrite: true replaces an existing file, so the tool can destroy content.
      destructiveHint: true,
    },
    run: applyToFile,
  },
];
