import { defineConfig } from "vite";

// The editor as a component library. React, PixiJS and the WebP encoder stay the host's to resolve.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: "dist-core/react",
    emptyOutDir: true,
    lib: {
      entry: "src/react/blur-editor.tsx",
      formats: ["es"],
      fileName: "blur-editor",
      cssFileName: "style",
    },
    rollupOptions: {
      external: [
        /^react(-dom)?(\/|$)/,
        /^pixi\.js(\/|$)/,
        "pixi-filters",
        /^@jsquash\/webp(\/|$)/,
      ],
    },
  },
});
