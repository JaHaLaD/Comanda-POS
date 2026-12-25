import { stockTotal } from './stock'
import type { Compra, Config, Insumo, LineaCompra, Medida } from './types'

/** Rendimiento, medidas estimadas, conteos, vencimientos y reposición. El stock siempre está en producto limpio. */

export const rendimientoDe = (i: Pick<Insumo, 'rendimiento'>) => i.rendimiento ?? 100
export const optimoDe = (i: Insumo) => Math.max(i.optimo ?? i.minimo * 2, i.minimo)
export const toleranciaConteo = (c: Config) => c.toleranciaConteo ?? 5
export const toleranciaDe = (i: Insumo, c: Config) => i.tolerancia ?? toleranciaConteo(c)
export const criticoDe = (c: Config) => c.stockCriticoPct ?? 50
export const diasAvisoDe = (c: Config) => c.diasVencimiento ?? 3

/** Formas de escribir una cantidad: la unidad, su múltiplo de mil y las medidas del insumo. */
export interface Unidad { id: string; nombre: string; factor: number; medida?: boolean }
export const GRANDE = { g: 'kg', ml: 'L' } as const
export function unidadesDe(i: Pick<Insumo, 'unidad' | 'medidas'>): Unidad[] {
  return [
    ...(i.unidad === 'un' ? [{ id: 'un', nombre: 'un', factor: 1 }] : [{ id: i.unidad, nombre: i.unidad, factor: 1 }, { id: GRANDE[i.unidad], nombre: GRANDE[i.unidad], factor: 1000 }]),
    ...(i.medidas ?? []).map((m) => ({ id: m.id, nombre: m.nombre, factor: m.cantidad, medida: true })),
  ]
}
export const SUGERIDAS: Record<Insumo['unidad'], Omit<Medida, 'id'>[]> = {
  g: [{ nombre: 'porción', cantidad: 100 }, { nombre: 'cucharada', cantidad: 15 }, { nombre: 'cucharadita', cantidad: 5 }],
  ml: [{ nombre: 'shot', cantidad: 45 }, { nombre: 'golpe', cantidad: 5 }, { nombre: 'cucharada', cantidad: 15 }],
  un: [{ nombre: 'media', cantidad: 0.5 }],
}
/** «6,5 kg», «800 g», «3 un». */
export function verCantidad(n: number, unidad: Insumo['unidad']): string {
  const f = (x: number, d: number) => x.toLocaleString('es-CL', { maximumFractionDigits: d })
  return unidad !== 'un' && Math.abs(n) >= 1000 ? `${f(n / 1000, 2)} ${GRANDE[unidad]}` : `${f(n, unidad === 'un' ? 2 : 0)} ${unidad}`
}
/** El costo se guarda por gramo o ml, pero las personas piensan en kilos y litros. */
export const porMayor = (unidad: Insumo['unidad']) => (unidad === 'un' ? 1 : 1000)
export const nombreMayor = (unidad: Insumo['unidad']) => (unidad === 'un' ? 'unidad' : GRANDE[unidad])

/** Ganancia sobre el precio sin IVA: los costos también se guardan sin IVA. */
export const margenDe = (precio: number, costo: number) => (precio > 0 ? Math.round((1 - costo / (precio / 1.19)) * 100) : undefined)

export function revisarConteo(i: Insumo, habia: number, contado: number, c: Config): { delta: number; pct: number; fuera: boolean } {
  const delta = contado - habia
  const pct = delta === 0 ? 0 : habia > 0 ? (delta / habia) * 100 : 100 * Math.sign(delta)
  return { delta, pct, fuera: Math.abs(pct) > toleranciaDe(i, c) + 1e-9 }
}

// ---------- Vencimientos ----------
export const fechaLocal = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const dias = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T12:00Z`) - Date.parse(`${desde}T12:00Z`)) / 86_400_000)
export const usableDe = (l: Pick<LineaCompra, 'recibido' | 'factor' | 'rendimiento'>) => Math.round(l.recibido * l.factor * l.rendimiento * 1000) / 100_000

export interface Lote { compraId: string; lineaId: string; insumo: Insumo; proveedor: string; vence: string; quedan: number; dias: number; bodegaId: string }
/**
 * Lo que probablemente queda de cada compra con vencimiento. Es una estimación: supone que siempre se usa primero lo que
 * vence antes, así que el stock actual corresponde a lo que vence más tarde.
 */
export function lotes(insumos: Insumo[], compras: Compra[], hoy: string): Lote[] {
  const por = new Map<string, Lote[]>()
  for (const c of compras)
    for (const l of c.lineas) {
      const insumo = insumos.find((i) => i.id === l.insumoId)
      if (!insumo || !l.vence || c.agotadas?.includes(l.id) || !(l.recibido > 0)) continue
      por.set(insumo.id, [...(por.get(insumo.id) ?? []), { compraId: c.id, lineaId: l.id, insumo, proveedor: c.proveedor, vence: l.vence, quedan: usableDe(l), dias: dias(hoy, l.vence), bodegaId: c.bodegaId }])
    }
  const out: Lote[] = []
  for (const ls of por.values()) {
    let stock = Math.max(0, stockTotal(ls[0].insumo))
    for (const l of ls.sort((a, b) => b.vence.localeCompare(a.vence))) {
      const quedan = Math.min(stock, l.quedan)
      stock -= quedan
      if (quedan > 0) out.push({ ...l, quedan })
    }
  }
  return out.sort((a, b) => a.vence.localeCompare(b.vence))
}

// ---------- Alertas y reposición ----------
export type Nivel = 'bien' | 'bajo' | 'critico'
export function nivelDe(i: Insumo, c: Config): Nivel {
  const n = stockTotal(i)
  return n <= 0 || n <= (i.minimo * criticoDe(c)) / 100 ? 'critico' : n <= i.minimo ? 'bajo' : 'bien'
}
export interface Sugerencia { insumo: Insumo; nivel: Nivel; stock: number; faltan: number; comprar: number }
/** Cuánto comprar para volver al óptimo, contando lo que se pierde al limpiar. */
export function sugerencia(i: Insumo, c: Config): Sugerencia {
  const stock = stockTotal(i)
  const faltan = Math.max(0, optimoDe(i) - stock)
  const bruto = faltan / (rendimientoDe(i) / 100)
  // Hacia arriba, en cantidades que se puedan pedir: unidades enteras o de a 100 g.
  const paso = i.unidad === 'un' ? 1 : bruto >= 1000 ? 100 : 10
  return { insumo: i, nivel: nivelDe(i, c), stock, faltan, comprar: Math.ceil(Math.round((bruto / paso) * 1e6) / 1e6) * paso }
}
export function alertasDe(insumos: Insumo[], compras: Compra[], c: Config, hoy = fechaLocal()): { reponer: Sugerencia[]; criticos: number; bajos: number; porVencer: Lote[] } {
  const reponer = insumos.map((i) => sugerencia(i, c)).filter((x) => x.nivel !== 'bien')
    .sort((a, b) => Number(b.nivel === 'critico') - Number(a.nivel === 'critico') || a.insumo.nombre.localeCompare(b.insumo.nombre))
  const criticos = reponer.filter((x) => x.nivel === 'critico').length
  return { reponer, criticos, bajos: reponer.length - criticos, porVencer: lotes(insumos, compras, hoy).filter((l) => l.dias <= diasAvisoDe(c)) }
}
