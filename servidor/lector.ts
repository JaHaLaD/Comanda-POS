import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

/** Lee el texto de una foto en este mismo PC: la factura nunca sale del local. */
export interface Lector { leer: (imagen: Buffer) => Promise<{ filas: string[] } | { error: string }>; cerrar: () => Promise<void> }
export const MAX_FOTO = 12 * 1024 * 1024
const MAX_EN_FILA = 4
const ESPERA_MS = 90_000
const DESCANSO_MS = 3 * 60_000

const esImagen = (b: Buffer) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) || b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))

interface Trabajador { recognize: (b: Buffer, o: object, s: object) => Promise<{ data: { text: string } }>; setParameters: (p: object) => Promise<unknown>; terminate: () => Promise<unknown> }

/** «carpeta» trae node_modules e idioma (servidor/copiar-lector.mjs). */
export function abrirLector(carpeta: string): Lector {
  let listo: Promise<Trabajador> | undefined
  let fila: Promise<unknown> = Promise.resolve()
  let esperando = 0
  let descanso: NodeJS.Timeout | undefined

  const cerrar = async () => {
    clearTimeout(descanso)
    const t = listo
    listo = undefined
    await (await t?.catch(() => undefined))?.terminate().catch(() => undefined)
  }
  const partir = async (): Promise<Trabajador> => {
    const { createWorker } = createRequire(join(carpeta, 'lector.cjs'))('tesseract.js') as { createWorker: (...x: unknown[]) => Promise<Trabajador> }
    const t = await createWorker('spa', 1, { langPath: join(carpeta, 'idioma'), cacheMethod: 'none', gzip: true, errorHandler: () => { /* llega como rechazo */ } })
    // Tabla de una sola columna de filas, conservando los espacios entre celdas.
    await t.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' })
    return t
  }
  const una = async (imagen: Buffer): Promise<{ filas: string[] } | { error: string }> => {
    clearTimeout(descanso)
    let reloj: NodeJS.Timeout | undefined
    try {
      const demora = new Promise<never>((_, no) => { reloj = setTimeout(() => no(new Error('demoró demasiado')), ESPERA_MS) })
      const x = await Promise.race([(async () => (await (listo ??= partir())).recognize(imagen, { rotateAuto: true }, { text: true }))(), demora])
      return { filas: x.data.text.split('\n').map((f) => f.trim()).filter(Boolean).slice(0, 400) }
    } catch (e) {
      console.error('No se pudo leer una foto:', e)
      void cerrar()
      return { error: 'No se pudo leer la foto. Prueba con otra o ingresa los productos a mano.' }
    } finally {
      clearTimeout(reloj)
      descanso = setTimeout(() => void cerrar(), DESCANSO_MS).unref()
    }
  }
  return {
    cerrar,
    async leer(imagen) {
      if (!existsSync(join(carpeta, 'idioma'))) return { error: 'Este servidor no trae el lector de fotos. Ingresa los productos a mano.' }
      if (!esImagen(imagen)) return { error: 'Ese archivo no es una foto válida.' }
      if (esperando >= MAX_EN_FILA) return { error: 'Hay varias facturas leyéndose. Espera un momento.' }
      esperando++
      const turno = fila.then(() => una(imagen))
      fila = turno
      try { return await turno } finally { esperando-- }
    },
  }
}
