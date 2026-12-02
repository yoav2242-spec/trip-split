import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  define: { __APP_BUILT__: JSON.stringify(new Date().toISOString()) },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'worker/**/*.test.ts'] },
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'icon.svg'],
      manifest: {
        name: 'חצי-חצי — חלוקת הוצאות בטיול',
        id: './',
        short_name: 'חצי-חצי',
        description: 'חלוקת הוצאות בטיול לשניים',
        lang: 'he',
        dir: 'rtl',
        theme_color: '#e9f0ee',
        background_color: '#e9f0ee',
        categories: ['finance', 'travel'],
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'] },
    }),
  ],
})
