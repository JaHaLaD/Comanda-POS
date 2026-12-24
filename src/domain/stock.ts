import type { Config, ConsumoInsumo, Estacion, Insumo, ModSeleccionado, Producto } from './types'

export const CENTRAL = 'central'

export const nombreBodega = (id: string, estaciones: Estacion[]) =>
  id === CENTRAL ? 'Bodega central' : (estaciones.find((e) => e.id === id)?.nombre ?? 'Estación eliminada')

export function consumoDe(
  prod: Producto,
  mods: ModSeleccionado[],
  cantidad: number,
  modo: Config['bodega'],
): ConsumoInsumo[] {
  const bodega = (estacionId: string) => (modo === 'unica' ? CENTRAL : estacionId)
  const out: ConsumoInsumo[] = []
  for (const c of prod.componentes)
    for (const r of c.receta)
      out.push({ insumoId: r.insumoId, bodegaId: bodega(c.estacionId), cantidad: r.cantidad * cantidad })
  for (const m of mods) {
    const paso = prod.pasos.find((p) => p.id === m.pasoId)
    const op = paso?.opciones.find((o) => o.id === m.opcionId)
    if (!op?.insumoId || !op.cantidad) continue
    const comp = prod.componentes.find((c) => c.id === paso?.componenteId) ?? prod.componentes[0]
    out.push({ insumoId: op.insumoId, bodegaId: bodega(comp.estacionId), cantidad: op.cantidad * cantidad })
  }
  return out
}

/** Nombres de los insumos que no alcanzan para el consumo pedido. */
export function faltantes(consumos: ConsumoInsumo[], insumos: Insumo[]): string[] {
  const suma = new Map<string, number>()
  for (const c of consumos) {
    const k = `${c.insumoId}|${c.bodegaId}`
    suma.set(k, (suma.get(k) ?? 0) + c.cantidad)
  }
  const out = new Set<string>()
  for (const [k, cant] of suma) {
    const [insumoId, bodegaId] = k.split('|')
    const ins = insumos.find((i) => i.id === insumoId)
    if (ins && (ins.stock[bodegaId] ?? 0) < cant) out.add(ins.nombre)
  }
  return [...out]
}

/** Porciones que se pueden preparar con el stock actual (Infinity si no tiene receta). */
export function porciones(prod: Producto, insumos: Insumo[], modo: Config['bodega']): number {
  if (prod.agotadoManual) return 0
  const suma = new Map<string, number>()
  for (const c of consumoDe(prod, [], 1, modo)) {
    const k = `${c.insumoId}|${c.bodegaId}`
    suma.set(k, (suma.get(k) ?? 0) + c.cantidad)
  }
  let min = Infinity
  for (const [k, cant] of suma) {
    const [insumoId, bodegaId] = k.split('|')
    const ins = insumos.find((i) => i.id === insumoId)
    if (ins && cant > 0) min = Math.min(min, Math.floor((ins.stock[bodegaId] ?? 0) / cant))
  }
  return Math.max(0, min)
}

export const stockTotal = (i: Insumo) => Object.values(i.stock).reduce((a, b) => a + b, 0)

/** Estaciones cuyas recetas usan cada insumo. */
export function estacionesPorInsumo(productos: Producto[]): Map<string, string[]> {
  const out = new Map<string, Set<string>>()
  const add = (insumoId: string, est: string) => out.set(insumoId, (out.get(insumoId) ?? new Set()).add(est))
  for (const p of productos) {
    for (const c of p.componentes) for (const r of c.receta) add(r.insumoId, c.estacionId)
    for (const paso of p.pasos) {
      const comp = p.componentes.find((c) => c.id === paso.componenteId) ?? p.componentes[0]
      for (const o of paso.opciones) if (o.insumoId && comp) add(o.insumoId, comp.estacionId)
    }
  }
  return new Map([...out].map(([k, v]) => [k, [...v]]))
}

/** Reubica el stock al cambiar entre bodega única y multi-bodega sin perder existencias. */
export function migrarBodegas(insumos: Insumo[], productos: Producto[], modo: Config['bodega']): void {
  const usos = estacionesPorInsumo(productos)
  for (const i of insumos) {
    const total = stockTotal(i)
    const destinos = modo === 'multi' ? (usos.get(i.id) ?? []) : []
    if (!destinos.length) {
      i.stock = { [CENTRAL]: total }
      continue
    }
    const cuota = Math.floor(total / destinos.length)
    i.stock = Object.fromEntries(destinos.map((d, n) => [d, n ? cuota : total - cuota * (destinos.length - 1)]))
  }
}
