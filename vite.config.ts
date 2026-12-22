import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';

// BASE_PATH lets the same build work at a domain root or under /<repo>/ on GitHub Pages.
const base = process.env.BASE_PATH ?? '/';

// Only the app itself and the Apps Script endpoint (which redirects to googleusercontent) are reachable.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self' https://script.google.com https://script.googleusercontent.com",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const cspInBuild: Plugin = {
  name: 'csp-in-build',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
  ],
};

export default defineConfig({
  base,
  plugins: [
    cspInBuild,
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'Relevés cuisine',
        short_name: 'Relevés',
        description: 'Tableau journalier de la cuisine, envoyé en PDF sur Google Drive.',
        lang: 'fr',
        display: 'standalone',
        background_color: '#f6f4ef',
        theme_color: '#1f3a32',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
    }),
  ],
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: { include: ['src/**/*.ts'], exclude: ['src/main.ts', 'src/ui/**'] },
  },
});
