import { skyBuild } from "./scripts/sky-build.mjs";
import { createHash } from "node:crypto";
import { realpathSync, readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { demoPlugin } from "./demo-server.js";
export default defineConfig(({ command }) => ({
  cacheDir: process.env.UNITAKIP_UI_DEMO_COK ? ".ufuk-vite-cache-cok" : ".ufuk-vite-cache",
  plugins: [
    react(),
    skyBuild(command === "serve" && process.env.UNITAKIP_UI_DEMO === "1"),
    tailwindcss(),
    ...(command === "serve" && process.env.UNITAKIP_UI_DEMO === "1"
      ? [demoPlugin(), {
        name:"ufuk-local-preview",
        transformIndexHtml: html=>html.replace("<head>",'<head><meta name="ufuk-local-preview" content="1">')
      }]
      : []),
  ],
  define: {
    __UBYS_HELPER_SHA256__: JSON.stringify(createHash("sha256")
      .update(readFileSync(new URL("./src/windows/unitakip-ubys.py", import.meta.url))).digest("hex")),
    __LOCAL_PREVIEW__: JSON.stringify(
      command === "serve" && process.env.UNITAKIP_UI_DEMO === "1",
    ),
  },
  server: {
    fs: {allow: [".", realpathSync("./node_modules/@fontsource-variable")]},
    host: "127.0.0.1",
    port: 5174,
    strictPort: true,
    proxy: process.env.UNITAKIP_UI_DEMO === '1' ? {} : {
      "/api": "http://127.0.0.1:8787",
      "/auth": "http://127.0.0.1:8787",
    },
  },
  // Hiçbir varlık data: URI olarak gömülmez: CSP font-src/img-src yalnızca 'self' izin verir.
  build: { sourcemap: false, chunkSizeWarningLimit: 600, assetsInlineLimit: 0 },
}));
