import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';
import { includeManifestIcons, manifest, workboxPrecache } from './src/app/pwa.config';

// ADR-005/007 — single-package PWA. Vite's root is the field-PWA entry (src/app);
// the v3 app at the repo root (index.html / app.js / sw.js) is never seen by Vite
// and keeps serving from GitHub Pages untouched. Build output → repo-root dist/
// (gitignored; v4 does not deploy in this slice).
const abs = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: 'src/app',
  // Env files (.env.local etc.) live at the repo root — next to package.json,
  // where you'd expect them (see .env.example) — not the Vite root.
  envDir: abs('.'),
  publicDir: abs('./public'),
  build: {
    outDir: abs('./dist'),
    emptyOutDir: true,
    // Multi-page: the public welcome page (#442) ships beside the app — its own
    // entry. Amends J-21 (Alex, 2026-07-13): a FIRST visit to the bare root
    // redirects to it (inline script in index.html); every later visit, all deep
    // links and every installed (standalone) launch (Alex, 2026-10-13, #523)
    // cold-open straight into the app.
    rollupOptions: {
      input: {
        main: abs('./src/app/index.html'),
        welcome: abs('./src/app/welcome.html'),
      },
    },
  },
  // Phone-on-LAN dev: pinned so the same URL works every session. `host: true`
  // binds all interfaces (reach it from a phone on the same Wi-Fi); the fixed
  // port + strictPort keep the bookmark http://<your-mac>.local:5199 valid
  // (without strictPort Vite would silently drift to 5200 if 5199 is busy).
  server: {
    host: true,
    port: 5199,
    strictPort: true,
    // Vite's DNS-rebinding guard 403s any Host it doesn't recognise. Raw IPs are
    // allowed by default; this also allows Bonjour `.local` names so the phone
    // bookmark http://<your-mac>.local:5199 works (the leading dot = any *.local,
    // so it survives a computer rename). `.local` can't be hit by a rebind attack.
    allowedHosts: ['.local'],
  },
  resolve: {
    alias: {
      '@core': abs('./src/core'),
      '@data': abs('./src/data'),
      '@ui': abs('./src/ui'),
      '@app': abs('./src/app'),
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Manifest + precache scope live in src/app/pwa.config.ts (unit-tested).
      manifest,
      includeManifestIcons,
      // ADR-007 — vite-plugin-pwa (Workbox) retires the hand-maintained sw.js.
      // The one behavior that survives from v3's sw.js: Firebase realtime traffic
      // is NEVER cached. (Inert in this slice — data/sync is a local stub — but the
      // route is written now so the rule is not forgotten when real Firebase lands.)
      workbox: {
        globPatterns: workboxPrecache.globPatterns,
        globIgnores: workboxPrecache.globIgnores,
        // The public welcome page is its own entry — without this, offline
        // navigations to /welcome.html get the app shell instead, and the app
        // router 404s a page that is sitting right there in the precache.
        navigateFallbackDenylist: [/^\/welcome\.html/],
        // Network first for that page only, so an update shows on the first open.
        importScripts: ['welcome-sw.js'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              /firebaseio\.com$/.test(url.hostname) || url.protocol === 'wss:',
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
});
