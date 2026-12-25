import { defineConfig } from 'vite'

/** Junta el servidor en un solo archivo, sin dependencias que instalar en el PC. */
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: { ssr: 'servidor/index.ts', outDir: 'dist-local', emptyOutDir: false, target: 'node22', rollupOptions: { output: { entryFileNames: 'servidor.mjs' } } },
})
