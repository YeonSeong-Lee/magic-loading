import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 20_000,
  reporter: 'list',
  use: {
    // The new headless mode, which has WebGPU. CHROMIUM_PATH reuses an installed browser.
    channel: process.env.CHROMIUM_PATH ? undefined : 'chromium',
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH || undefined,
      // Software rendering for both backends, so results do not depend on a GPU.
      args: [
        '--enable-unsafe-swiftshader',
        '--enable-unsafe-webgpu',
        '--use-webgpu-adapter=swiftshader',
        '--enable-features=Vulkan',
      ],
    },
  },
});
