import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Convex tests opt in with `// @vitest-environment edge-runtime`.
    environment: "node",
    include: ["{convex,src,shared}/**/*.test.ts"],
    server: { deps: { inline: ["convex-test"] } },
    passWithNoTests: true,
  },
});
