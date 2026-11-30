import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));

// Where the build will be published, if that is known when it is built: SITE_URL=https://example.org/las-vegas/
// Link previews need whole addresses (a picture's address cannot be relative there), so index.html's
// %SITE% is filled in from it. Without one the page still works everywhere; the canonical address and
// og:url are left out, and the preview picture's address stays relative.
const site = (process.env.SITE_URL ?? '').trim().replace(/\/*$/, '');
const siteUrl = {
  name: 'site-url',
  transformIndexHtml(html: string): string {
    if (site) return html.replaceAll('%SITE%', `${site}/`);
    return html
      .split('\n')
      .filter((line) => !/rel="canonical"|property="og:url"/.test(line))
      .join('\n')
      .replaceAll('%SITE%', './');
  },
};

// A static site: `npm run build` writes ./dist, which any static host can serve.
// The base is relative, so the same build works at a domain root, under a sub-path
// (GitHub Pages project sites) and from a kiosk's local file server alike.
export default defineConfig({
  root,
  base: './',
  plugins: [siteUrl],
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
