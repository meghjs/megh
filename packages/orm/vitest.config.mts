import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // esbuild cannot emit decorator metadata, which models rely on. SWC reads
  // it from tsconfig.json.
  plugins: [swc.vite()],
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/dist/**"],
    // Tests boot Megh apps, which lazily import Fastify plugins.
    testTimeout: 30_000,
  },
});
