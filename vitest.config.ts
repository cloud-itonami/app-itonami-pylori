import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@itonami/pylori-sdk": fileURLToPath(
        new URL("./ontology/sdk/dist/index.js", import.meta.url),
      ),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    server: {
      deps: {
        inline: ["@osdk/react-components", /^@blueprintjs\//],
      },
    },
  },
});
