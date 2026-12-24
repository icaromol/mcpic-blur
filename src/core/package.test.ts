import { expect, test } from "vitest";
import manifest from "../../package.json";

const modules = import.meta.glob(["../core/*.ts", "../mcp/tools.ts"]);

test("every module of the package loads in Node without a DOM", async () => {
  expect(typeof document).toBe("undefined");
  expect(typeof window).toBe("undefined");

  for (const entry of Object.values(manifest.exports)) {
    const source = entry.default
      .replace("./dist-core/", "../")
      .replace(/\.js$/, ".ts");
    const load = modules[source.replace("../core/", "./")] ?? modules[source];
    if (!load) throw new Error(`${entry.default} has no source in src`);
    await expect(load()).resolves.toBeDefined();
  }
});
