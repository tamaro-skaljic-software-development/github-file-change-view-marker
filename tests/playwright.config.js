const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  // The container can only read the repository.
  outputDir: '/tmp/test-results',

  fullyParallel: true,

  reporter: 'list',

  // The page runs on a simulated clock and without a network, so only a busy machine makes it slow.
  timeout: 30_000,

  expect: { timeout: 5_000 },

  use: {
    actionTimeout: 5_000,
    viewport: { width: 1280, height: 720 },
  },
});
