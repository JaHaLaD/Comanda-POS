import { redondeoEfectivo } from './dinero'
import { borradores, envioDe, saldoCuenta, totalLinea, vigentes } from './cuenta'
import { ANCHO, conSangria, cortar } from './ticket'
import type { AppExterna, Canal, Cliente, Comanda, Config, ConfigReparto, Cuenta, ModSeleccionado, Salida } from './types'
import { clp } from '../lib/formato'

/** Delivery, retiro y apps: columnas del tablero, rendición del repartidor, etiqueta de la bolsa y ficha del cliente. */

const BASE: ConfigReparto = {
  cobro: 'sector', precioFijo: 2000, sectores: [{ id: 'cerca', nombre: 'Sector cercano', precio: 1500 }, { id: 'lejos', nombre: 'Sector lejano', precio: 2500 }],
  envioPara: 'parte', pagoEntrega: 1000, rinde: { pedido: true, salida: true, turno: false }, celular: false, repartidores: [{ id: 'r1', nombre: 'Repartidor 1' }],
  ciudad: '', qr: true, minutosDelivery: 45, minutosRetiro: 20,
}
export const repartoDe = (c: Config): ConfigReparto => ({ ...BASE, ...c.reparto })
/** Sin definir, sigue al delivery: quien reparte suele vender también por apps. */
export const conApps = (c: Config) => c.canales.app ?? c.canales.delivery
export const appsDe = (c: Config): AppExterna[] =>
  c.apps ?? [{ id: 'pedidosya', nombre: 'PedidosYa', comision: 0 }, { id: 'ubereats', nombre: 'Uber Eats', comision: 0 }, { id: 'rappi', nombre: 'Rappi', comision: 0 }]
/** Lo que gana el repartidor por una entrega. */
export const pagoDe = (r: ConfigReparto, envio: number) => (r.envioPara === 'local' ? 0 : r.envioPara === 'repartidor' ? envio : r.pagoEntrega)

export const CANALES_PEDIDO = ['delivery', 'retiro', 'habitacion', 'app'] as const satisfies Canal[]
export type CanalPedido = (typeof CANALES_PEDIDO)[number]
export const esPedido = (c: Cuenta) => (CANALES_PEDIDO as readonly Canal[]).includes(c.canal)

export type Fase = 'nuevo' | 'preparacion' | 'listo' | 'camino' | 'entregado'
export const FASES: { id: Fase; nombre: string; corto: string }[] = [
  { id: 'nuevo', nombre: 'Nuevo', corto: 'Nuevo' }, { id: 'preparacion', nombre: 'En preparación', corto: 'Prepara' }, { id: 'listo', nombre: 'Listo', corto: 'Listo' },
  { id: 'camino', nombre: 'En camino', corto: 'Camino' }, { id: 'entregado', nombre: 'Entregado', corto: 'Entregado' },
]
const itemsDe = (c: Cuenta, comandas: Comanda[]) => comandas.filter((k) => k.cuentaId === c.id).flatMap((k) => k.items).filter((i) => i.estado !== 'anulado')
/** La columna sale de lo que marca cocina: nadie tiene que mover las tarjetas dos veces. */
export function faseDe(c: Cuenta, comandas: Comanda[]): Fase {
  if (c.reparto?.entregadoEn || c.estado === 'cerrada') return 'entregado'
  if (c.reparto?.salidaId) return 'camino'
  const items = itemsDe(c, comandas)
  if (!items.length) return 'nuevo'
  if (!borradores(c).length && items.every((i) => i.estado === 'listo' || i.estado === 'entregado')) return 'listo'
  return items.some((i) => i.estado !== 'pendiente') ? 'preparacion' : 'nuevo'
}
export const siguienteItem = (c: Cuenta, comandas: Comanda[], de: 'pendiente' | 'todos') => itemsDe(c, comandas).filter((i) => (de === 'pendiente' ? i.estado === 'pendiente' : i.estado === 'pendiente' || i.estado === 'preparando')).map((i) => i.id)

/** En efectivo se redondea; con otros medios, no. */
export const porCobrar = (c: Cuenta, efectivo = true) => { const s = Math.max(0, saldoCuenta(c)); return efectivo ? s + redondeoEfectivo(s) : s }
export const vueltoDe = (c: Cuenta) => ((c.reparto?.previsto ?? 'efectivo') === 'efectivo' && c.reparto?.pagaCon ? Math.max(0, c.reparto.pagaCon - porCobrar(c)) : 0)

export interface Rendicion { faltan: number; efectivo: number; pago: number; debe: number; entregas: number }
/** Lo que el repartidor tiene que entregar: el vuelto que llevaba, más lo cobrado en efectivo, menos lo que ganó. */
export function rendicionDe(s: Salida, cuentas: Cuenta[]): Rendicion {
  const r: Rendicion = { faltan: 0, efectivo: 0, pago: 0, debe: 0, entregas: 0 }
  for (const p of s.paradas) {
    const c = cuentas.find((x) => x.id === p.id)
    if (!p.resultado) r.faltan++
    if (p.resultado !== 'entregado' || !c) continue
    r.entregas++
    r.pago += c.reparto?.pago ?? 0
    if ((p.metodo ?? 'efectivo') === 'efectivo') r.efectivo += porCobrar(c)
  }
  return { ...r, debe: s.cambio + r.efectivo - r.pago }
}

export const direccionMapa = (c: Cuenta, r: ConfigReparto) => [c.cliente?.direccion, r.ciudad].filter(Boolean).join(', ')
export const enlaceMapa = (direccion: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(direccion)}`

const horaDe = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
/** Lo que va bajo el número grande de la etiqueta. */
export function textoEtiqueta(c: Cuenta): string {
  const fina = '-'.repeat(ANCHO)
  const dato = (k: string, v?: string) => (v ? conSangria(v, `${k}: `) : [])
  const saldo = saldoCuenta(c)
  const previsto = c.reparto?.previsto ?? 'efectivo'
  const aCobrar = porCobrar(c, previsto === 'efectivo')
  return [
    ...dato('CLIENTE', c.cliente?.nombre), ...dato('FONO', c.cliente?.telefono), ...dato('HAB.', c.cliente?.habitacion),
    ...dato('DIRECCIÓN', c.cliente?.direccion), ...dato('REFERENCIA', c.cliente?.referencia), ...dato('SECTOR', c.reparto?.sector), ...dato('PARA LAS', c.reparto?.para && horaDe(c.reparto.para)),
    fina,
    ...vigentes(c).flatMap((l) => [...conSangria(l.nombre, `${l.cantidad}x `), ...(l.mods.length ? conSangria(l.mods.map((m) => m.nombre).join(', '), '   ') : []), ...(l.nota ? conSangria(l.nota, '   * ') : [])]),
    fina,
    ...(envioDe(c) ? [`Productos ${clp(vigentes(c).reduce((a, l) => a + totalLinea(l), 0))} + envío ${clp(envioDe(c))}`].flatMap((t) => cortar(t, ANCHO)) : []),
    ...(c.app || saldo <= 0 ? ['*** PAGADO - NO COBRAR ***'] : [
      ...cortar(`>>> COBRAR ${clp(aCobrar)} <<<`, ANCHO),
      ...(previsto === 'efectivo' ? (vueltoDe(c) ? cortar(`Efectivo: paga con ${clp(c.reparto!.pagaCon!)}, vuelto ${clp(vueltoDe(c))}`, ANCHO) : ['Efectivo']) : [previsto === 'transferencia' ? 'Transferencia: revisar comprobante' : 'Tarjeta: llevar máquina']),
    ]),
  ].join('\n')
}

// ---------- Clientes ----------
/** «+56 9 1234 5678» y «912345678» son la misma persona. */
export function claveTelefono(t?: string): string | undefined {
  const n = (t ?? '').replace(/\D/g, '')
  return n.length >= 8 ? n.slice(-9) : undefined
}
export const conClave = (c: Cliente): Cliente => { const clave = claveTelefono(c.telefono); const { clave: _, ...r } = c; return clave ? { ...r, clave } : r }
export interface FichaCliente {
  nombre: string
  telefono: string
  pedidos: number
  direcciones: { direccion: string; referencia?: string; sector?: string }[]
  ultimo: { fecha: string; lineas: { productoId: string; nombre: string; cantidad: number; mods: ModSeleccionado[]; nota?: string }[] }
}
/** La ficha sale de sus propios pedidos: no hay una agenda aparte que mantener al día. */
export function fichaDe(cuentas: Cuenta[]): FichaCliente | undefined {
  const cs = [...cuentas].sort((a, b) => b.abiertaEn.localeCompare(a.abiertaEn))
  if (!cs.length) return
  const dir = new Map<string, FichaCliente['direcciones'][number]>()
  for (const { cliente: x, reparto } of cs)
    if (x?.direccion && !dir.has(x.direccion.toLowerCase())) dir.set(x.direccion.toLowerCase(), { direccion: x.direccion, referencia: x.referencia, sector: reparto?.sector })
  const conPedido = cs.find((c) => vigentes(c).length) ?? cs[0]
  return {
    nombre: cs[0].cliente!.nombre, telefono: cs[0].cliente!.telefono ?? '', pedidos: cs.length, direcciones: [...dir.values()].slice(0, 4),
    ultimo: { fecha: conPedido.abiertaEn, lineas: vigentes(conPedido).map(({ productoId, nombre, cantidad, mods, nota }) => ({ productoId, nombre, cantidad, mods, nota })) },
  }
}
/** Deja la venta y quita a quién fue. */
export function olvidar(c: Cuenta): Cuenta {
  const { reparto, ...r } = c
  return { ...r, ...(reparto && { reparto: { ...reparto, sector: undefined } }), cliente: { nombre: 'Cliente' }, comensales: c.comensales.map((x) => ({ ...x, nombre: 'Cliente' })) }
}
export const olvidarComanda = (k: Comanda): Comanda => ({
  ...k, destino: k.canal === 'delivery' ? 'Delivery' : 'Retiro', ...(k.cabecera && { cabecera: { ...k.cabecera, valor: '—' } }), items: k.items.map((i) => ({ ...i, comensal: '', comensales: [] })),
})
