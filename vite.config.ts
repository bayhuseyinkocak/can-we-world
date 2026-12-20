/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: 'Can We World?',
        short_name: 'Can We World?',
        description: 'Flags & Wars — fill the globe with flags and watch countries battle.',
        lang: 'en',
        display: 'standalone',
        orientation: 'any',
        background_color: '#06121f',
        theme_color: '#06121f',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,json,png,woff2}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  // three.js + h3-js make one ~820 kB bundle; everything is precached for offline use, so splitting buys nothing here.
  build: { chunkSizeWarningLimit: 900 },
  test: { environment: 'jsdom', testTimeout: 30000 },
});
