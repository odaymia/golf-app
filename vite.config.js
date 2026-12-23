import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { resolve } from 'node:path';
import { GUIDES } from './src/lib/guides.js';
import { guidePage, guideSlugFromPath } from './src/lib/guidePages.js';

// The how-to guides at /guides/: every page's HTML comes from src/lib/guides.js.
const guidePages = {
  name: 'guide-pages',
  transformIndexHtml: {
    order: 'pre',
    handler(html, ctx) {
      const slug = guideSlugFromPath(ctx.path);
      return slug === undefined ? html : guidePage(slug);
    },
  },
};

// Web: served at the root of https://scribblegolfclub.com (GitHub Pages
// custom domain): the website at / (index.html), the app at /app/
// (app/index.html), and the privacy/terms pages.
// Native (`vite build --mode native`, used by `npm run build:native`): just
// the app, into dist-native/ for Capacitor's iPhone and Android projects.
export default defineConfig(({ mode }) => {
  const native = mode === 'native';
  return {
  base: '/',
  build: native
    ? { outDir: 'dist-native', emptyOutDir: true, rollupOptions: { input: { app: resolve(__dirname, 'app/index.html') } } }
    : {
        rollupOptions: {
          input: {
            site: resolve(__dirname, 'index.html'),
            app: resolve(__dirname, 'app/index.html'),
            privacy: resolve(__dirname, 'privacy/index.html'),
            terms: resolve(__dirname, 'terms/index.html'),
            support: resolve(__dirname, 'support/index.html'),
            guides: resolve(__dirname, 'guides/index.html'),
            ...Object.fromEntries(GUIDES.map((g) => [`guide-${g.slug}`, resolve(__dirname, `guides/${g.slug}/index.html`)])),
            admin: resolve(__dirname, 'admin/index.html'),
            live: resolve(__dirname, 'live/index.html'),
          },
          // The video shrinker (lib/media.js) loads only when a video is
          // posted, as its own file kept out of the offline cache below.
          output: { manualChunks: (id) => (id.includes('/node_modules/mediabunny/') ? 'mediabunny' : undefined) },
        },
      },
  plugins: [
    guidePages,
    react(),
    VitePWA({
      // The store apps bundle everything; no service worker needed there.
      disable: native,
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'logo.png'],
      manifest: {
        name: 'Scribble Golf Club',
        short_name: 'Scribble',
        description: 'Score your round and settle up your side games.',
        theme_color: '#f7f8f4',
        background_color: '#f7f8f4',
        display: 'standalone',
        orientation: 'portrait',
        // The home-screen icon opens the app, not the website.
        start_url: '/app/',
        scope: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // The owner dashboard and the public leaderboard always load fresh
        // (never served from the app's offline cache); the video shrinker
        // (~800 KB) loads only when someone posts a video.
        globIgnores: ['admin/**', 'assets/admin-*', 'live/**', 'assets/live-*', 'assets/mediabunny-*'],
        // Offline, any /app/... address opens the app shell.
        navigateFallback: '/app/index.html',
        navigateFallbackAllowlist: [/^\/app(\/|$)/],
      },
    }),
  ],
  test: {
    environment: 'node',
  },
  };
});
