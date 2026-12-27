import { expect, test } from "vitest";
import manifest from "../../package.json";

const modules = import.meta.glob(["../core/*.ts", "../mcp/tools.ts"]);

test("every module of the package loads in Node without a DOM", async () => {
  expect(typeof document).toBe("undefined");
  expect(typeof window).toBe("undefined");

  // The React entries are built by Vite and checked by scripts/check-react-export.mjs.
  const {
    "./react": _react,
    "./react/style.css": _style,
    ...engine
  } = manifest.exports;

  for (const entry of Object.values(engine)) {
    const source = entry.default
      .replace("./dist-core/", "../")
      .replace(/\.js$/, ".ts");
    const load = modules[source.replace("../core/", "./")] ?? modules[source];
    if (!load) throw new Error(`${entry.default} has no source in src`);
    await expect(load()).resolves.toBeDefined();
  }
});

test("the package is ready to be published as public", () => {
  expect("private" in manifest).toBe(false);
  expect(manifest.publishConfig).toEqual({ access: "public" });
  expect(manifest.license).toBe("AGPL-3.0-or-later");
  expect(manifest.repository.url).toContain("icaromol/mcpic-blur");
});

test("packing builds the engine and ships only it and the notices", () => {
  expect(manifest.scripts.prepack).toBe("tsdown");
  expect(manifest.files).toEqual(["dist-core", "NOTICE"]);
});

test("a consumer never has to fetch a Git dependency", () => {
  for (const spec of Object.values(manifest.dependencies)) {
    expect(spec).not.toMatch(/git|https?:|file:|workspace:/);
  }
});
