import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// Static pages (e.g. /orlando-2027) read the public Supabase URL + anon key from /runtime-config.json,
// written at build time from the same VITE_ variables the app uses (both values are already public in the app bundle).
function runtimeConfig(): Plugin {
  return {
    name: "runtime-config",
    apply: "build",
    generateBundle() {
      const env = loadEnv("production", import.meta.dirname, "VITE_");
      const url = env.VITE_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? "";
      const anon = env.VITE_SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY ?? "";
      this.emitFile({ type: "asset", fileName: "runtime-config.json", source: JSON.stringify({ supabaseUrl: url, supabaseAnonKey: anon }) });
    },
  };
}

export default defineConfig({
  plugins: [react(), runtimeConfig()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  root: path.resolve(import.meta.dirname, "client"),
  envDir: path.resolve(import.meta.dirname),
  base: "./",
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});
