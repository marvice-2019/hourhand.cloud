import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    // Each database test file creates its own database, runs every migration and seeds it in beforeAll. With all the
    // files doing that at once against CI's one Postgres, a setup sometimes passes vitest's 10 s default and fails the
    // run ("Hook timed out in 10000ms", seen twice in calendar/push.test.ts), so setup gets a minute.
    hookTimeout: 60_000,
  },
});
