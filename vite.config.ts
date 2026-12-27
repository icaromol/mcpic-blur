import { defineConfig } from "vitest/config";
import { pageHeaders } from "./security-headers.ts";

export default defineConfig({
  // jSquash loads its WebAssembly with import.meta.url, which pre-bundling would break.
  optimizeDeps: { exclude: ["@jsquash/webp"] },
  // Playwright runs against `vite preview`, so e2e tests run under the real CSP.
  preview: { headers: { ...pageHeaders } },
  build: {
    license: { fileName: "licenses.md" },
    rollupOptions: {
      input: [
        "index.html",
        "404.html",
        "blur-license-plate/index.html",
        "blur-text-in-screenshot/index.html",
        "blur-face-in-photo/index.html",
        "privacy-check/index.html",
        "privacy-policy/index.html",
      ],
    },
  },
  test: {
    include: ["src/**/*.test.ts", "server/**/*.test.ts", "*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/core/**", "src/mcp/**", "server/proxy/**"],
      exclude: ["**/*.test.ts"],
      thresholds: { lines: 90, functions: 90, statements: 90, branches: 85 },
    },
  },
});
