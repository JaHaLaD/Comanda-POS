import { repartir } from './dinero'
import { precioVigente } from './promos'
import type { Comensal, Cuenta, Linea, ModSeleccionado, Producto, Promocion } from './types'
import { uid } from '../lib/id'

export function crearLinea(
  prod: Producto,
  o: { comensalId: string | null; cantidad?: number; mods?: ModSeleccionado[]; nota?: string },
  promos: Promocion[],
  ahora: Date,
): Linea {
  const { precio, promo } = precioVigente(prod, promos, ahora)
  const mods = o.mods ?? []
  return {
    id: uid(),
    productoId: prod.id,
    nombre: prod.nombre,
    cantidad: o.cantidad ?? 1,
    precioLista: prod.precio,
    precioUnit: precio + mods.reduce((a, m) => a + m.precio, 0),
    mods,
    nota: o.nota?.trim() || undefined,
    comensalId: o.comensalId,
    estado: 'borrador',
    promo: promo && { id: promo.id, nombre: promo.nombre, tipo: promo.tipo },
    descuentoPromo: 0,
    descuento: 0,
    insumos: [],
  }
}

export const brutoLinea = (l: Linea) => l.cantidad * l.precioUnit - l.descuentoPromo
export const totalLinea = (l: Linea) =>
  l.estado === 'anulada' || l.consumoPersonal ? 0 : Math.max(0, brutoLinea(l) - l.descuento)

/** Cómo se llega del precio de carta a lo que se cobra por una línea. */
export function desglose(l: Linea): { bruto: number; promo: number; item: number; cuenta: number; personal: number } {
  const bruto = l.cantidad * (l.precioLista + l.mods.reduce((a, m) => a + m.precio, 0))
  const cuenta = Math.min(l.descuento, l.descuentoCuenta ?? 0)
  const personal = l.consumoPersonal ? brutoLinea(l) - l.descuento : 0
  return { bruto, promo: bruto - brutoLinea(l), item: l.descuento - cuenta, cuenta, personal }
}
/** Descuentos a toda la cuenta, uno por motivo. */
export function descuentosDeCuenta(ls: Linea[]): { motivo: string; monto: number }[] {
  const m = new Map<string, number>()
  for (const l of ls) {
    const { cuenta } = desglose(l)
    if (cuenta) m.set(l.motivoCuenta ?? 'Descuento', (m.get(l.motivoCuenta ?? 'Descuento') ?? 0) + cuenta)
  }
  return [...m].map(([motivo, monto]) => ({ motivo, monto }))
}

/** Las unidades de un producto se pueden repartir en varias líneas; en la comanda siguen siendo una sola. */
export const raizDe = (l: Linea) => l.separadaDe ?? l.id
/** Saca «n» unidades a una línea nueva. Lo que se cobra y lo que se gastó de bodega, entre las dos, no cambia. */
export function separar(l: Linea, n: number, id: string): Linea {
  const queda = (l.cantidad - n) / l.cantidad
  const parte = (x: number) => Math.round(x * queda)
  const nueva: Linea = {
    ...l, id, cantidad: n, descuento: l.descuento - parte(l.descuento), descuentoPromo: l.descuentoPromo - parte(l.descuentoPromo),
    ...(l.descuentoCuenta && { descuentoCuenta: l.descuentoCuenta - parte(l.descuentoCuenta) }),
    insumos: l.insumos.map((i) => ({ ...i, cantidad: i.cantidad * (1 - queda) })),
  }
  l.descuento = parte(l.descuento)
  l.descuentoPromo = parte(l.descuentoPromo)
  if (l.descuentoCuenta) l.descuentoCuenta = parte(l.descuentoCuenta)
  l.insumos = l.insumos.map((i) => ({ ...i, cantidad: i.cantidad * queda }))
  l.cantidad -= n
  return nueva
}
/** Dos líneas por enviar que son el mismo pedido de la misma persona. */
export const mismoPedido = (a: Linea, b: Linea) =>
  a.estado === 'borrador' && b.estado === 'borrador' && a.productoId === b.productoId && a.comensalId === b.comensalId && a.nota === b.nota &&
  a.precioUnit === b.precioUnit && a.promo?.id === b.promo?.id && !a.descuento && !b.descuento &&
  a.mods.map((m) => m.pasoId + m.opcionId).join() === b.mods.map((m) => m.pasoId + m.opcionId).join()

export const borradores = (c: Cuenta) => c.lineas.filter((l) => l.estado === 'borrador')
export const vigentes = (c: Cuenta) => c.lineas.filter((l) => l.estado !== 'anulada')

/** En mostrador se cobra antes de comandar; en los demás canales solo lo ya enviado. */
export const cobrables = (c: Cuenta) =>
  c.lineas.filter((l) => l.estado === 'comandada' || (c.canal === 'mostrador' && l.estado === 'borrador'))

export const sumar = (ls: Linea[]) => ls.reduce((a, l) => a + totalLinea(l), 0)
export const unidades = (ls: Linea[]) => ls.reduce((a, l) => a + l.cantidad, 0)
export const activos = (c: Cuenta): Comensal[] => c.comensales.filter((x) => !x.retirado)

export function participantes(c: Cuenta, l: Linea): string[] {
  if (l.comensalId) return [l.comensalId]
  if (l.compartidaEntre?.length) return l.compartidaEntre
  const a = activos(c)
  return (a.length ? a : c.comensales).map((x) => x.id)
}

/** Lo que paga el cliente por el envío. Si se anuló todo el pedido, nada. */
export const envioDe = (c: Cuenta) => (c.reparto?.envio && vigentes(c).length ? c.reparto.envio : 0)

export function consumoPorComensal(c: Cuenta): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(c.comensales.map((x) => [x.id, 0]))
  const primero = activos(c)[0] ?? c.comensales[0]
  // En una app el precio lo pone la app: los productos solo dicen qué preparar.
  if (c.app) return { ...out, [primero.id]: c.app.total }
  if (envioDe(c)) out[primero.id] += envioDe(c)
  for (const l of cobrables(c)) {
    const ids = participantes(c, l)
    const partes = repartir(totalLinea(l), ids.map(() => 1))
    ids.forEach((id, i) => (out[id] = (out[id] ?? 0) + partes[i]))
  }
  return out
}

export function saldos(c: Cuenta): Record<string, number> {
  const out = consumoPorComensal(c)
  for (const p of c.pagos) for (const [id, m] of Object.entries(p.cubre)) out[id] = (out[id] ?? 0) - m
  return out
}

export const totalCuenta = (c: Cuenta) => (c.app ? c.app.total : sumar(cobrables(c)) + envioDe(c))
export const pagado = (c: Cuenta) => c.pagos.reduce((a, p) => a + p.monto, 0)
export const saldoCuenta = (c: Cuenta) => totalCuenta(c) - pagado(c)

/** Un cambio no es válido si deja a alguien habiendo pagado más de lo que consumió. */
export const sobrepagada = (c: Cuenta) => Object.values(saldos(c)).some((s) => s < 0)

/** Fija entre quiénes se repartió lo compartido, para que pagos ya hechos no cambien de valor. */
export function congelarCompartidos(c: Cuenta): void {
  for (const l of c.lineas)
    if (!l.comensalId && !l.compartidaEntre && l.estado !== 'anulada' && l.estado !== 'borrador')
      l.compartidaEntre = participantes(c, l)
}

export interface UnidadPago {
  id: string
  titulo: string
  comensalIds: string[]
  subgrupoId?: string
  saldo: number
}

/** Quién paga qué, combinando subgrupos y padrinos. */
export function unidadesDePago(c: Cuenta): UnidadPago[] {
  const s = saldos(c)
  const ahijados = (id: string) => c.comensales.filter((x) => c.padrinos[x.id] === id).map((x) => x.id)
  const nombre = (id: string) => c.comensales.find((x) => x.id === id)?.nombre ?? '—'
  const arma = (id: string, titulo: string, raices: string[], subgrupoId?: string): UnidadPago => {
    const ids = raices.flatMap((r) => [r, ...ahijados(r)])
    return { id, titulo, comensalIds: ids, subgrupoId, saldo: ids.reduce((a, i) => a + (s[i] ?? 0), 0) }
  }
  const agrupados = new Set(c.subgrupos.flatMap((g) => g.comensalIds))
  return [
    ...c.subgrupos.map((g) => arma(g.id, g.nombre, g.comensalIds, g.id)),
    ...c.comensales
      .filter((x) => !agrupados.has(x.id) && !c.padrinos[x.id])
      .map((x) => arma(x.id, nombre(x.id), [x.id])),
  ]
}

/** ahijadoId = invitado; padrinoId = null deshace el vínculo. No se permiten cadenas. */
export function vincularPadrino(c: Cuenta, ahijadoId: string, padrinoId: string | null): void {
  delete c.padrinos[ahijadoId]
  if (!padrinoId || padrinoId === ahijadoId) return
  const raiz = c.padrinos[padrinoId] ?? padrinoId
  if (raiz === ahijadoId) return
  for (const [a, p] of Object.entries(c.padrinos)) if (p === ahijadoId) c.padrinos[a] = raiz
  c.padrinos[ahijadoId] = raiz
  for (const g of c.subgrupos) g.comensalIds = g.comensalIds.filter((x) => x !== ahijadoId)
  c.subgrupos = c.subgrupos.filter((g) => g.comensalIds.length)
}

export function parteSiguiente(c: Cuenta, total: number): number {
  const pagadas = c.partes?.total === total ? c.partes.pagadas : 0
  return Math.ceil(saldoCuenta(c) / Math.max(1, total - pagadas))
}

export function destinoDe(c: Cuenta, nombreMesa?: string): string {
  if (c.canal === 'mesa') return nombreMesa ?? 'Mesa'
  if (c.canal === 'mostrador') return c.cliente?.nombre ? `Mostrador · ${c.cliente.nombre}` : `Mostrador #${c.folio}`
  if (c.app) return `${c.app.nombre} ${c.app.codigo || `#${c.folio}`}`
  if (c.canal === 'app') return `App #${c.folio}`
  if (c.canal === 'habitacion') return `Hab. ${c.cliente?.habitacion ?? '—'} · ${c.cliente?.nombre ?? ''}`
  return `${c.canal === 'delivery' ? 'Delivery' : 'Retiro'} · ${c.cliente?.nombre ?? ''}`
}
