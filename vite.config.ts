import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/** pdf.js pide estos dos por nombre al abrir facturas escaneadas. */
const paraPdf = (): Plugin => ({
  name: 'para-pdf',
  generateBundle() {
    for (const f of ['jbig2_nowasm_fallback.js', 'openjpeg_nowasm_fallback.js']) this.emitFile({ type: 'asset', fileName: `pdf/${f}`, source: readFileSync(`node_modules/pdfjs-dist/wasm/${f}`) })
  },
})

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    paraPdf(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icono.svg', 'apple-touch-icon.png'],
      // El lector de PDF pesa 2 MB y solo se usa en Compras: se baja cuando hace falta.
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'], globIgnores: ['pdf/**', 'assets/pdf*'], navigateFallbackDenylist: [/^\/api\//] },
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
