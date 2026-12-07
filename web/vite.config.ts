import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import { writeFileSync, mkdirSync } from "node:fs";

// Her derlemenin kendi sürüm numarası olur; telefonlar yeni sürümü fark edip yenilemeyi önerir.
const SURUM = new Date().toISOString().replace(/\D/g, "").slice(0, 12);

export default defineConfig({
  base: "./",
  define: { __SURUM__: JSON.stringify(SURUM) },
  plugins: [
    preact(),
    {
      name: "surum-dosyasi",
      closeBundle() {
        mkdirSync("dist", { recursive: true });
        writeFileSync("dist/surum.json", JSON.stringify({ surum: SURUM }));
      },
    },
  ],
});
