import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths, so the build works under /cozy-drive/ on GitHub Pages.
  base: './',
  // The language model's worker loads its own files, which needs module workers.
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1200 },
});
