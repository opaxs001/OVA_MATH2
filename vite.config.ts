import path from "path";
import { fileURLToPath } from "url";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** Sinú Quest: Three.js + TypeScript sin React ni Tailwind. Un único HTML autónomo, sin peticiones al iniciar. */
export default defineConfig({
  plugins: [viteSingleFile()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  build: {
    cssCodeSplit: false,
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 5000,
    // No hay módulos externos que precargar: evita el polyfill con fetch() en el HTML autónomo.
    modulePreload: false,
  },
});
