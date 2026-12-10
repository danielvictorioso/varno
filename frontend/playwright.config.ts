import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  // The suite drives the whole Docker stack (nginx, API, Postgres) beside its own browsers on one machine.
  // At 8 workers the Docker VM itself pauses for 1-3 s at times (nginx static files stall together with the API),
  // while the API alone serves 32 concurrent shoppers at p95 under 150 ms. 10 s keeps assertions about behaviour,
  // not about the host's spare CPU.
  expect: { timeout: 10_000 },
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:8088" },
});
