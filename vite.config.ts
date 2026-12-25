import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icono.svg', 'apple-touch-icon.png'],
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
      manifest: {
        name: 'Comanda · POS gastronómico',
        short_name: 'Comanda',
        description: 'Punto de venta y gestión para bares, cafeterías, restaurantes y hoteles.',
        lang: 'es-CL',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#eef1f0',
        theme_color: '#14201c',
        icons: [
          { src: 'icono-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icono-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icono-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  // GitHub Pages sirve el sitio bajo el nombre del repositorio (distingue mayúsculas).
  base: mode === 'servidor' ? '/' : '/Comanda-POS/',
  build: { outDir: mode === 'servidor' ? 'dist-local/app' : 'dist' },
}))
