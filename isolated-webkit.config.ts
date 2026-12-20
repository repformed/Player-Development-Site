import { defineConfig, devices, webkit } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  workers: 1,
  retries: 0,
  timeout: 90000,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:5107",
    browserName: "webkit",
    launchOptions: { executablePath: webkit.executablePath() },
    serviceWorkers: "block",
  },
  projects: [
    { name: "phone", use: { ...devices["iPhone 13"] } },
    { name: "tablet", use: { ...devices["iPad Pro 11"], viewport: { width: 820, height: 1180 } } },
  ],
});
