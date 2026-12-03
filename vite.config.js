import { defineConfig } from 'vite';

// GitHub Pages serves the project under /Zero-Day/.
export default defineConfig({
  base: process.env.GITHUB_PAGES ? '/Zero-Day/' : '/',
  build: { chunkSizeWarningLimit: 1600 },
  test: { include: ['tests/**/*.test.js'] },
});
