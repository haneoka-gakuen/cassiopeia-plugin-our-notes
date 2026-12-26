import { defineConfig } from "vite";
export default defineConfig({
  build: {
    lib: {
      entry: {
        index: "src/index.ts",
        authored: "src/authored.ts",
        background: "src/presentation/LightweightBackground.ts",
        "gekisou-hud": "src/gekisou-hud.ts",
      },
      formats: ["es"],
      fileName: (_format, name) => name + ".js",
    },
    minify: false,
    sourcemap: true,
    target: "es2022",
    rollupOptions: {
      // The entry animation and the optional mission HUD both use transform math.
      // Keep the math independent so ordinary playback can skip the HUD profile.
      output: { manualChunks: (id) => id.endsWith("/authored/sourceTransform.ts") ? "source-transform" : undefined },
      // Preserve static asset URLs for the consuming application bundler.
      // Library mode otherwise embeds every PNG in this package's JS.
      external: (id) =>
        id === "./noteTextures.js" ||
        id === "./gekisouStageSource.js" ||
        id.startsWith("@haneoka/") ||
        id.startsWith("@sonolus/") ||
        id === "three" ||
        id === "vue",
    },
  },
});
