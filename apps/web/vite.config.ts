import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// The production build emits a single self-contained dist/index.html:
// all JS (including the base64-embedded Rapier WASM) and CSS are inlined
// so the game runs directly from file://. Dev server is unaffected.
export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [viteSingleFile({ removeViteModuleLoader: true })],
  build: {
    target: "esnext",
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false
  },
  define: {
    '__DEV__': mode === 'development',
    '__TEST__': mode === 'test',
  }
}));
