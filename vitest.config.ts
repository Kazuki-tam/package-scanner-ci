import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    pool: "forks",
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/entrypoints/**", "src/scan.ts", "src/scan-lib.ts"],
      // The run fails below these, so that a change cannot lower the coverage unnoticed.
      thresholds: { statements: 90, branches: 90, functions: 90, lines: 90 },
    },
  },
});
