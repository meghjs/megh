import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 60000,
    // Tests match plain CLI output. `lerna run test` (Nx) sets FORCE_COLOR,
    // which would otherwise wrap that output in ANSI codes.
    // MEGH_NO_UPDATE_CHECK keeps `megh doctor` from asking npm for new versions.
    // MEGH_SKIP_INSTALL keeps `megh sc:auth` from running a real install.
    env: { NO_COLOR: "1", MEGH_NO_UPDATE_CHECK: "1", MEGH_SKIP_INSTALL: "1" },
    // Coverage is opt-in: `npm run test:coverage` (or `vitest run --coverage`).
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["**/*.d.ts"],
      reportsDirectory: "coverage",
      // A slow test timing out under instrumentation still leaves a report.
      reportOnFailure: true,
      // Set slightly below measured coverage (2026-12-05: 82.3% stmts, 74.9%
      // branches, 84.0% funcs, 84.3% lines). Ratchet up as tests are added.
      thresholds: { statements: 80, branches: 72, functions: 82, lines: 82 },
    },
  },
});
