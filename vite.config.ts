import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig({
  plugins: [
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'SiteSnap · HVAC field inspections',
        short_name: 'SiteSnap',
        display: 'standalone',
        theme_color: '#153c35',
        background_color: '#f5f6f2',
        icons: [192, 512].map((size) => ({
          src: '/icon-' + size + '.png',
          sizes: size + 'x' + size,
          type: 'image/png',
        })),
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 20_000_000,
        globPatterns: ['**/*.{js,html,css,png,ttf,woff2,webmanifest}'],
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
});
