import { defineConfig } from "vite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

const target = process.env.FULLSNAP_TARGET === "firefox" ? "firefox" : "chrome";

export default defineConfig({
  base: "./",
  publicDir: "public",
  define: {
    __FULLSNAP_TARGET__: JSON.stringify(target),
  },
  build: {
    outDir: `dist/${target}`,
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        result: resolve(root, "result.html"),
        editor: resolve(root, "editor.html"),
        options: resolve(root, "options.html"),
        files: resolve(root, "files.html"),
        download: resolve(root, "download.html"),
        stitch: resolve(root, "stitch.html"),
      },
      output: {
        entryFileNames: "assets/[name].js",
        chunkFileNames: "assets/[name].js",
        assetFileNames: "assets/[name][extname]",
      },
    },
  },
});
