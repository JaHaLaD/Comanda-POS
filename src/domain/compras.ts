import { normalizar } from '../lib/formato'
import { usableDe } from './insumos'
import type { Compra, Insumo, LineaCompra, TipoDocumento } from './types'

/** Recepción de compras. Nada entra a bodega hasta que una persona cuenta cada línea y confirma. */

export const DOCUMENTOS: { id: TipoDocumento; nombre: string }[] = [
  { id: 'factura', nombre: 'Factura' }, { id: 'exenta', nombre: 'Factura exenta' }, { id: 'boleta', nombre: 'Boleta' }, { id: 'guia', nombre: 'Guía de despacho' }, { id: 'otro', nombre: 'Otro' },
]
export const nombreDocumento = (d: TipoDocumento) => DOCUMENTOS.find((x) => x.id === d)?.nombre ?? 'Documento'
export const RECLAMAR = 'Recepción Incompleta - Reclamar Nota de Crédito'

export interface LineaBorrador extends Omit<LineaCompra, 'rendimiento'> {
  /** Una persona la contó o la descartó. Sin esto no se puede confirmar. */
  revisada: boolean
  /** Los números de la foto no calzan entre sí. */
  dudosa?: boolean
  /** Se decidió que no va a bodega. */
  fuera?: boolean
}
export interface Borrador extends Omit<Compra, 'id' | 'fecha' | 'usuarioId' | 'lineas' | 'incompleta' | 'reclamo' | 'agotadas'> { lineas: LineaBorrador[]; avisos: string[] }

/** Costo por gramo, ml o unidad que de verdad se puede usar. */
export const costoLimpio = (precio: number, factor: number, rendimiento: number) => precio / (factor * (rendimiento / 100))
/** Mezcla lo que quedaba con lo que entra. Si no quedaba nada, manda el precio nuevo. */
export function costoPromedio(habia: number, costo: number, entra: number, nuevo: number): number {
  const previo = Math.max(0, habia)
  return entra <= 0 ? costo : Math.round(((previo * costo + entra * nuevo) / (previo + entra)) * 1e4) / 1e4
}

/** Misma factura, mismo id: el servidor rechaza la segunda aunque la ingresen a la vez en dos equipos. */
export function idCompra(c: Pick<Compra, 'rut' | 'proveedor' | 'documento' | 'numero'>, libre: string): string {
  const limpiar = (t: string) => normalizar(t).replace(/[^a-z0-9]+/g, '')
  const numero = limpiar(c.numero).replace(/^0+(?=.)/, '')
  return numero ? `compra-${limpiar(c.rut || c.proveedor)}-${c.documento}-${numero}` : libre
}

export interface Falta { descripcion: string; cantidad: number; unidad: string; monto: number }
export const faltasDe = (lineas: Pick<LineaCompra, 'descripcion' | 'facturado' | 'recibido' | 'unidad' | 'precio'>[]): Falta[] =>
  lineas.filter((l) => l.recibido < l.facturado).map((l) => {
    const cantidad = Math.round((l.facturado - l.recibido) * 1000) / 1000
    return { descripcion: l.descripcion, cantidad, unidad: l.unidad, monto: Math.round(cantidad * l.precio) }
  })
export const porReclamar = (c: Compra) => c.incompleta && !c.reclamo
export const totalCompra = (lineas: Pick<LineaCompra, 'facturado' | 'precio'>[]) => Math.round(lineas.reduce((a, l) => a + l.facturado * l.precio, 0))

export function revisarBorrador(b: Borrador, insumos: Insumo[]): string | undefined {
  if (!b.proveedor.trim()) return 'Escribe el proveedor.'
  if (!/^\d{4}-\d\d-\d\d$/.test(b.emitida)) return 'Falta la fecha del documento.'
  if (!b.lineas.length) return 'Agrega al menos un producto.'
  for (const l of b.lineas) {
    const quien = l.descripcion.trim() || 'Una línea'
    if (!l.fuera && !insumos.some((i) => i.id === l.insumoId)) return `«${quien}»: elige a qué insumo corresponde.`
    if (!l.fuera && !(l.factor > 0)) return `«${quien}»: indica cuánto trae cada envase.`
    if (![l.facturado, l.recibido, l.precio].every((n) => Number.isFinite(n) && n >= 0)) return `«${quien}»: revisa las cantidades y el precio.`
    if (!l.facturado && !l.recibido) return `«${quien}»: falta la cantidad.`
    if (!l.revisada) return `«${quien}»: falta que la cuentes y la marques.`
  }
}

/** A qué insumo corresponde lo que dice la factura: primero lo que ya se vinculó con ese proveedor, después el nombre. */
export function vincular(descripcion: string, proveedor: string, compras: Compra[], insumos: Insumo[], rut?: string): Pick<LineaCompra, 'insumoId' | 'factor' | 'unidad'> | undefined {
  const d = normalizar(descripcion).trim()
  const mismo = (c: Compra) => (rut && c.rut ? c.rut === rut : normalizar(c.proveedor) === normalizar(proveedor))
  for (const c of [...compras].sort((a, b) => b.fecha.localeCompare(a.fecha))) {
    const l = mismo(c) && c.lineas.find((x) => normalizar(x.descripcion).trim() === d && insumos.some((i) => i.id === x.insumoId))
    if (l) return { insumoId: l.insumoId, factor: l.factor, unidad: l.unidad }
  }
  const palabras = (t: string) => normalizar(t).split(/[^a-z0-9]+/).filter((p) => p.length > 2 && !['de', 'del', 'con', 'para'].includes(p)).map((p) => p.replace(/(es|s|e)$/, ''))
  const suyas = new Set(palabras(d))
  const calzan = insumos.map((i) => ({ i, p: palabras(i.nombre) })).filter((x) => x.p.length && x.p.every((p) => suyas.has(p))).sort((a, b) => b.p.length - a.p.length)
  // Si dos insumos calzan igual de bien, que elija la persona.
  if (!calzan.length || calzan[1]?.p.length === calzan[0].p.length) return
  const i = calzan[0].i
  return { insumoId: i.id, ...envaseDe(d, i) }
}
/** «kg», «750 cc», «1,5 lt» en la descripción dicen cuánto trae cada unidad. */
export function envaseDe(texto: string, i: Pick<Insumo, 'unidad'>, unidad = ''): Pick<LineaCompra, 'factor' | 'unidad'> {
  if (i.unidad === 'un') return { factor: 1, unidad: 'un' }
  const u = normalizar(unidad).replace(/[^a-z]/g, '')
  const [chica, grande, nombre] = i.unidad === 'g' ? [/^(g|gr|grs)$/, /^(kg|kgs|kilo|kilos|k)$/, 'kg'] : [/^(ml|cc)$/, /^(l|lt|lts|litro|litros)$/, 'L']
  if (grande.test(u)) return { factor: 1000, unidad: nombre }
  if (chica.test(u)) return { factor: 1, unidad: i.unidad }
  const m = [...normalizar(texto).matchAll(/(\d+(?:[.,]\d+)?)\s*(kgs?|kilos?|grs?|g|lts?|litros?|l|ml|cc)\b/g)].at(-1)
  if (m) {
    const n = Number(m[1].replace(',', '.'))
    if (grande.test(m[2]) && n > 0) return n === 1 ? { factor: 1000, unidad: nombre } : { factor: n * 1000, unidad: 'envase' }
    if (chica.test(m[2]) && n > 0) return { factor: n, unidad: 'envase' }
  }
  return { factor: 1000, unidad: nombre }
}

/** Qué pasa con cada insumo si se confirma. Una misma compra puede traerlo en varias líneas. */
export function efecto(lineas: (Pick<LineaCompra, 'insumoId' | 'recibido' | 'factor' | 'precio' | 'rendimiento'>)[], insumos: Insumo[], total: (i: Insumo) => number): Map<string, { entra: number; costo: number }> {
  const out = new Map<string, { entra: number; costo: number }>()
  for (const l of lineas) {
    const i = insumos.find((x) => x.id === l.insumoId)
    const entra = usableDe(l)
    if (!i || !(entra > 0)) continue
    const p = out.get(i.id) ?? { entra: 0, costo: i.costo }
    // Sin precio (regalo o guía) entra el producto y el costo no se toca.
    out.set(i.id, { entra: p.entra + entra, costo: l.precio > 0 ? costoPromedio(total(i) + p.entra, p.costo, entra, costoLimpio(l.precio, l.factor, l.rendimiento)) : p.costo })
  }
  return out
}
