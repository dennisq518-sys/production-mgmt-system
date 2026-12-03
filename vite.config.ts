import { defineConfig } from 'vite';
import path from 'path';

// Base path is set dynamically for GitHub Pages:
// If deploying to https://<user>.github.io/<repo>/, set VITE_BASE_PATH="/<repo>/" as an env var
// (the included GitHub Actions workflow sets this automatically from the repo name).
export default defineConfig({
  base: process.env.VITE_BASE_PATH || './',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
});
