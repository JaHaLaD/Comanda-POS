// Deja junto al servidor lo que lee fotos de facturas en el propio PC, sin internet (Tesseract, licencia Apache 2.0).
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const [de, a] = [join(raiz, 'node_modules'), join(raiz, 'dist-local', 'lector')]
rmSync(a, { recursive: true, force: true })
// En Node, tesseract.js siempre pide las variantes completas (sin «-lstm»), una según el procesador.
const nucleos = ['tesseract-core', 'tesseract-core-simd', 'tesseract-core-relaxedsimd'].flatMap((n) => [`${n}.js`, `${n}.wasm`])
const copiar = (paquete, partes) => { for (const p of partes) cpSync(join(de, paquete, p), join(a, 'node_modules', paquete, p), { recursive: true }) }
copiar('tesseract.js', ['src', 'package.json', 'LICENSE.md'])
copiar('tesseract.js-core', [...nucleos, 'package.json', 'LICENSE'])
for (const p of ['is-url', 'regenerator-runtime', 'wasm-feature-detect', 'bmp-js']) copiar(p, ['.'])
mkdirSync(join(a, 'idioma'), { recursive: true })
cpSync(join(de, '@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz'), join(a, 'idioma/spa.traineddata.gz'))
