import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));

// A static site: `npm run build` writes ./dist, which any static host can serve.
// The base is relative, so the same build works at a domain root, under a sub-path
// (GitHub Pages project sites) and from a kiosk's local file server alike.
export default defineConfig({
  root,
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
  build: {
    target: 'es2022',
    // (One chunk, and a large one: two thirds of it is the map itself, 28,000 building outlines.)
    chunkSizeWarningLimit: 3600,
    rollupOptions: {
      input: {
        app: fileURLToPath(new URL('./index.html', import.meta.url)),
      },
    },
  },
});
