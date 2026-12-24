import { toolBuild } from "@mcpic/config/tsdown";
import { defineConfig } from "tsdown";

// The engine as a package. The output is dist-core/ because dist/ holds the app.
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
  ],
  root: "src/core",
  outDir: "dist-core",
  tsconfig: "tsconfig.core.json",
});
