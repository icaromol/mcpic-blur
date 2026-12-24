import { toolBuild } from "@mcpic/config/tsdown";
import { defineConfig } from "tsdown";

// The engine and the MCP tools as a package. The output is dist-core/ because dist/ holds the app.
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
});
