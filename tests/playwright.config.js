const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  // The container can only read the repository.
  outputDir: '/tmp/test-results',

  fullyParallel: true,

  reporter: 'list',

  use: {
    viewport: { width: 1280, height: 720 },
  },
});
