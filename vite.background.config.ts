import { defineConfig } from "vite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

const target = process.env.FULLSNAP_TARGET === "firefox" ? "firefox" : "chrome";

export default defineConfig({
  define: {
    __FULLSNAP_TARGET__: JSON.stringify(target),
  },
  publicDir: false,
  build: {
    outDir: `dist/${target}`,
    emptyOutDir: false,
    sourcemap: false,
    lib: {
      entry: resolve(root, "src/background/index.ts"),
      formats: ["es"],
      fileName: () => "background.js",
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
