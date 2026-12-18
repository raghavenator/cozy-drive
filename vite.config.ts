import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths, so the build works under /cozy-drive/ on GitHub Pages.
  base: './',
  build: { chunkSizeWarningLimit: 1200 },
});
