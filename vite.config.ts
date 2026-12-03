import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Served from the GitHub Pages project subpath: https://career200.github.io/rps-decks/
  base: "/rps-decks/",
  plugins: [react()],
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
  },
});
