import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    // the tests share one database and truncate it between cases, so files run one after another
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
