const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  // The container can only read the repository.
  outputDir: '/tmp/test-results',

  fullyParallel: true,

  reporter: 'list',

  // The page runs on a simulated clock and without a network, so nothing in it takes long.
  timeout: 15_000,

  expect: { timeout: 2_000 },

  use: {
    actionTimeout: 2_000,
    viewport: { width: 1280, height: 720 },
  },
});
