import { toolBuild } from "@mcpic/config/tsdown";
import { build as buildTypes, defineConfig } from "tsdown";
import { build as buildScript } from "vite";

// The engine and the MCP tools as a package. The output is dist-core/ because dist/ holds the app.
// The React editor goes to dist-core/react/ once the engine is built: Vite builds its JS and CSS,
// tsdown its declarations.
export default defineConfig({
  ...toolBuild,
  entry: [
    "src/core/history.ts",
    "src/core/brush-geometry.ts",
    "src/core/pincel.ts",
    "src/core/soft-stroke.ts",
    "src/core/effect-catalog.ts",
    "src/core/effect-params.ts",
    "src/core/intensity.ts",
    "src/core/image-size.ts",
    "src/core/raster.ts",
    "src/mcp/tools.ts",
  ],
  root: "src",
  outDir: "dist-core",
  unbundle: true,
  async onSuccess() {
    await buildScript({ configFile: "vite.config.react.ts" });
    await buildTypes({
      ...toolBuild,
      config: false,
      entry: ["src/react/blur-editor.tsx"],
      outDir: "dist-core/react",
      clean: false,
      dts: { generator: "oxc", dtsOnly: true },
    });
  },
});
