/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import workflow from "@convex-dev/workflow/test";
import { convexTest } from "convex-test";
import schema from "./schema";

export const modules = import.meta.glob([
  "./**/*.{js,ts}",
  "!./**/*.d.ts",
  "!./**/*.test.ts",
  "!./test.*.ts",
]);

export function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t, "rateLimiter");
  workflow.register(t, "workflow");
  return t;
}

export type Harness = ReturnType<typeof setup>;
