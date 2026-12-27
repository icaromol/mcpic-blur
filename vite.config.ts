import { fileURLToPath } from "node:url";
import VueI18nPlugin from "@intlify/unplugin-vue-i18n/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";
import { pageHeaders } from "./security-headers.ts";

const react = process.env.BLUR_UI === "react";

export default defineConfig({
  plugins: [
    vue(),
    ...(react
      ? [
          {
            name: "blur-react-entry",
            transformIndexHtml: {
              order: "pre" as const,
              handler: (html: string) =>
                html.replace("/src/main.ts", "/src/react/main.tsx"),
            },
          },
        ]
      : [
          // Compiles the message files at build time, so the bundle ships vue-i18n's runtime
          // without its message compiler. Also sets the __VUE_I18N_*__ feature flags.
          VueI18nPlugin({
            include: [
              fileURLToPath(new URL("./src/i18n/messages/**", import.meta.url)),
            ],
            runtimeOnly: true,
            dropMessageCompiler: true,
            compositionOnly: true,
            fullInstall: false,
          }),
        ]),
  ],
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
