import { defineConfig } from "vite";

// ゲーム本体を1本の通常のscriptにする(sandboxのiframeや file:// で読めるように)
export default defineConfig({
  publicDir: false,
  define: { "process.env.NODE_ENV": '"production"' },
  build: {
    outDir: "public",
    emptyOutDir: false,
    lib: { entry: "src/runtime/player.ts", formats: ["iife"], name: "egmRuntime", fileName: () => "runtime.js" },
  },
});
