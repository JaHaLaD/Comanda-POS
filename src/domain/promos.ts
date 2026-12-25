import { repartir } from './dinero'
import { minutosDe } from './tiempo'
import type { Horario, Linea, Producto, Promocion } from './types'

export const promoVigente = (p: Promocion, ahora: Date): boolean => p.activa && enHorario(p, ahora)

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
/** Minutos para enviar lo que se anotó a tiempo. */
export const GRACIA = 15
/** Por qué no se puede pedir ahora; undefined si se puede. */
export function fueraDeHorario(prod: Pick<Producto, 'horario'>, ahora: Date, gracia = 0): string | undefined {
  const h = prod.horario
  if (!h || enHorario(h, ahora) || (gracia && enHorario(h, new Date(ahora.getTime() - gracia * 60_000)))) return undefined
  const dias = h.dias.length === 7 ? '' : ` (${[1, 2, 3, 4, 5, 6, 0].filter((d) => h.dias.includes(d)).map((d) => DIAS[d].slice(0, 3)).join(', ')})`
  return `Solo de ${h.desde} a ${h.hasta}${dias}`
}

export function enHorario(p: Horario, ahora: Date): boolean {
  const t = ahora.getHours() * 60 + ahora.getMinutes()
  const desde = minutosDe(p.desde)
  const hasta = minutosDe(p.hasta)
  const hoy = ahora.getDay()
  if (desde < hasta) return p.dias.includes(hoy) && t >= desde && t < hasta
  // Cruza la medianoche: la madrugada pertenece al día en que empezó.
  return (p.dias.includes(hoy) && t >= desde) || (p.dias.includes((hoy + 6) % 7) && t < hasta)
}

const alcanza = (p: Promocion, prod: Producto) =>
  p.productoIds.includes(prod.id) || p.categoriaIds.includes(prod.categoriaId)

/** Mejor promoción vigente para el cliente. En 2x1 el precio unitario no cambia: se descuenta por pares. */
export function precioVigente(
  prod: Producto,
  promos: Promocion[],
  ahora: Date,
): { precio: number; promo?: Promocion } {
  let mejor: { precio: number; efectivo: number; promo?: Promocion } = { precio: prod.precio, efectivo: prod.precio }
  for (const p of promos) {
    if (!alcanza(p, prod) || !promoVigente(p, ahora)) continue
    const efectivo =
      p.tipo === '2x1' ? prod.precio / 2
      : p.tipo === 'precio_fijo' ? p.valor
      : Math.round(prod.precio * (1 - p.valor / 100))
    if (efectivo < mejor.efectivo)
      mejor = { precio: p.tipo === '2x1' ? prod.precio : efectivo, efectivo, promo: p }
  }
  return { precio: mejor.precio, promo: mejor.promo }
}

/** Recalcula el 2x1 sobre las líneas en borrador, sumando unidades de todos los comensales. */
export function aplicar2x1(lineas: Linea[]): void {
  const grupos = new Map<string, Linea[]>()
  for (const l of lineas) {
    if (l.estado !== 'borrador' || l.promo?.tipo !== '2x1') continue
    const k = `${l.promo.id}|${l.productoId}`
    grupos.set(k, [...(grupos.get(k) ?? []), l])
  }
  for (const g of grupos.values()) {
    const unidades = g.reduce((a, l) => a + l.cantidad, 0)
    const partes = repartir(Math.floor(unidades / 2) * g[0].precioLista, g.map((l) => l.cantidad))
    g.forEach((l, i) => (l.descuentoPromo = partes[i]))
  }
}
