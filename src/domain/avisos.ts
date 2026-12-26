import { minutosDesde } from './tiempo'
import { abierta, grupoDe, nombreGrupo } from './mesas'
import { tiemposDe } from './tiempos'
import type { Comanda, Config, Cuenta, Estacion, ItemComanda, Mesa, Usuario } from './types'

/** Qué se avisa, cuándo y a quién. Lo calculan igual la pantalla de cada equipo y el PC, que se lo manda a la app de Android. */

export type TipoAviso = 'listo' | 'sin_retirar' | 'sin_retirar_jefe' | 'sin_pedido' | 'sin_pedir' | 'cuenta' | 'atrasado' | 'comanda'
export interface ReglaAviso {
  activo: boolean
  /** 0: apenas ocurre. */
  minutos: number
  /** Quien atiende la mesa (ATIENDE) o los perfiles que lo reciben. */
  para: string[]
}
export interface Aviso {
  tipo: TipoAviso
  /** De qué se trata: al responder «Ya voy» se callan todos los de la misma clave hasta que pase algo nuevo. */
  clave: string
  /** El hecho que lo provocó. */
  desde: string
  titulo: string
  texto: string
  ruta: string
  estacionId?: string
}

export const ATIENDE = 'atiende'
export const TIPOS_AVISO: { id: TipoAviso; nombre: string; detalle: string; sinTiempo?: boolean; fabrica: ReglaAviso }[] = [
  { id: 'listo', nombre: 'Pedido listo para servir', detalle: 'Apenas cocina o barra lo marca listo.', sinTiempo: true, fabrica: { activo: true, minutos: 0, para: [ATIENDE] } },
  { id: 'sin_retirar', nombre: 'Listo y sin retirar', detalle: 'El plato sigue esperando en la estación.', fabrica: { activo: true, minutos: 3, para: [ATIENDE] } },
  { id: 'sin_retirar_jefe', nombre: 'Listo y sin retirar: segundo aviso', detalle: 'Para que otra persona ayude.', fabrica: { activo: true, minutos: 6, para: ['encargado', 'admin'] } },
  { id: 'sin_pedido', nombre: 'Mesa abierta que no ha pedido nada', detalle: 'Desde que se abrió la mesa.', fabrica: { activo: true, minutos: 10, para: [ATIENDE] } },
  { id: 'sin_pedir', nombre: 'Mesa que no pide hace rato', detalle: 'Desde su último pedido. Es el mismo tiempo que destaca la mesa en el salón.', fabrica: { activo: true, minutos: 20, para: [ATIENDE] } },
  { id: 'cuenta', nombre: 'Pidió la cuenta y no se ha cobrado', detalle: 'Desde que se marcó «Pedir la cuenta».', fabrica: { activo: true, minutos: 5, para: [ATIENDE, 'cajero'] } },
  { id: 'atrasado', nombre: 'Pedido atrasado en una estación', detalle: 'Usa el tiempo rojo de cada una, en Estaciones de producción.', sinTiempo: true, fabrica: { activo: true, minutos: 0, para: ['encargado', 'admin'] } },
  { id: 'comanda', nombre: 'Entró una comanda nueva', detalle: 'Para quienes preparan.', sinTiempo: true, fabrica: { activo: true, minutos: 0, para: ['produccion'] } },
]
export const MAX_MIN_AVISO = 240

export function reglaDe(c: Config, tipo: TipoAviso): ReglaAviso {
  const r = { ...TIPOS_AVISO.find((t) => t.id === tipo)!.fabrica, ...c.avisos?.[tipo] }
  return tipo === 'sin_pedir' ? { ...r, minutos: c.minutosAlerta } : r
}
export function conRegla(c: Config, tipo: TipoAviso, cambio: Partial<ReglaAviso>): Partial<Config> {
  const minutos = cambio.minutos === undefined ? undefined : Math.min(MAX_MIN_AVISO, Math.max(1, Math.round(cambio.minutos) || 1))
  const r = { ...reglaDe(c, tipo), ...cambio, ...(minutos && { minutos }) }
  return { avisos: { ...c.avisos, [tipo]: r }, ...(tipo === 'sin_pedir' && minutos && { minutosAlerta: minutos }) }
}

export interface DatosAvisos { config: Config; estaciones: Estacion[]; cuentas: Cuenta[]; comandas: Comanda[]; mesas: Mesa[] }

/** Lo que quedó sin marcar de un turno anterior no molesta. */
const VIEJA_MIN = 6 * 60
/** Una comanda nueva es noticia solo un momento. */
const NUEVA_MIN = 2
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const listar = (is: ItemComanda[]) => is.map((i) => `${i.cantidad}x ${i.nombre}`).join(', ')
const ultimo = (xs: string[]) => xs.reduce((a, b) => (a > b ? a : b))
const primero = (xs: string[]) => xs.reduce((a, b) => (a < b ? a : b))

export function avisosPara(d: DatosAvisos, u: Pick<Usuario, 'id' | 'perfilId'>, ahora: Date): Aviso[] {
  const salida: Aviso[] = []
  const reglas = new Map(TIPOS_AVISO.map((t) => [t.id, reglaDe(d.config, t.id)]))
  const agregar = (tipo: TipoAviso, garzonId: string, minutos: number, a: Omit<Aviso, 'tipo'>) => {
    const r = reglas.get(tipo)!
    if (r.activo && minutos >= r.minutos && (r.para.includes(u.perfilId) || (r.para.includes(ATIENDE) && garzonId === u.id))) salida.push({ tipo, ...a })
  }
  const cuentas = new Map(d.cuentas.map((c) => [c.id, c]))
  const lugar = (c: Cuenta | undefined, k?: Comanda) => {
    const m = d.mesas.find((x) => x.id === c?.mesaId)
    return m ? nombreGrupo(grupoDe(m, d.mesas)) : k?.destino ?? c?.cliente?.nombre ?? `Pedido #${c?.folio}`
  }

  const listos = new Map<string, { k: Comanda; e: Estacion; items: ItemComanda[]; horas: string[] }>()
  for (const k of d.comandas) {
    const espera = minutosDesde(k.creadaEn, ahora)
    const cuenta = cuentas.get(k.cuentaId)
    if (espera > VIEJA_MIN || cuenta?.estado === 'anulada') continue
    for (const e of d.estaciones) {
      const items = k.items.filter((i) => i.estacionId === e.id)
      const hechos = items.filter((i) => i.estado === 'listo')
      if (hechos.length) {
        const x = listos.get(`${k.cuentaId}|${e.id}`) ?? { k, e, items: [], horas: [] }
        x.items.push(...hechos)
        x.horas.push(...hechos.map((i) => i.listoEn ?? k.creadaEn))
        listos.set(`${k.cuentaId}|${e.id}`, x)
      }
      const faltan = items.filter((i) => i.estado === 'pendiente' || i.estado === 'preparando')
      if (!faltan.length) continue
      const donde = lugar(cuenta, k)
      if (espera >= tiemposDe(e).rojo) agregar('atrasado', k.garzonId, espera, { clave: `atrasado:${k.id}:${e.id}`, desde: k.creadaEn, titulo: `${e.nombre}: pedido atrasado`, texto: `${donde} · enviado a las ${hora(k.creadaEn)}`, ruta: 'produccion', estacionId: e.id })
      if (espera < NUEVA_MIN && items.every((i) => i.estado === 'pendiente' || i.estado === 'anulado')) agregar('comanda', k.garzonId, espera, { clave: `comanda:${k.id}:${e.id}`, desde: k.creadaEn, titulo: `${e.nombre}: comanda nueva`, texto: `${donde} · ${listar(faltan)}`, ruta: 'produccion', estacionId: e.id })
    }
  }
  for (const { k, e, items, horas } of listos.values()) {
    const c = cuentas.get(k.cuentaId)
    const garzon = c?.garzonId ?? k.garzonId
    const donde = lugar(c, k)
    const a = { clave: `listo:${k.cuentaId}:${e.id}`, desde: ultimo(horas), texto: `${listar(items)} · ${e.nombre}`, ruta: `cuenta/${k.cuentaId}` }
    agregar('listo', garzon, 0, { ...a, titulo: `${donde}: listo para servir` })
    // Un delivery o un retiro espera al repartidor o al cliente, no al garzón.
    if (k.canal === 'delivery' || k.canal === 'retiro' || k.canal === 'app') continue
    const min = minutosDesde(primero(horas), ahora)
    agregar('sin_retirar', garzon, min, { ...a, titulo: `${donde}: sigue sin retirarse` })
    agregar('sin_retirar_jefe', garzon, min, { ...a, clave: `jefe:${a.clave}`, titulo: `${donde}: nadie ha retirado` })
  }
  for (const c of d.cuentas) {
    if (c.canal !== 'mesa' || !abierta(c)) continue
    const base = { ruta: `cuenta/${c.id}` }
    const donde = lugar(c)
    if (c.estado === 'pidiendo_cuenta') {
      if (c.cuentaPedidaEn) agregar('cuenta', c.garzonId, minutosDesde(c.cuentaPedidaEn, ahora), { ...base, clave: `cuenta:${c.id}`, desde: c.cuentaPedidaEn, titulo: `${donde}: espera para pagar`, texto: `Pidió la cuenta a las ${hora(c.cuentaPedidaEn)}` })
    } else if (c.ultimoPedidoEn) agregar('sin_pedir', c.garzonId, minutosDesde(c.ultimoPedidoEn, ahora), { ...base, clave: `pedir:${c.id}`, desde: c.ultimoPedidoEn, titulo: `${donde}: hace rato que no pide`, texto: `Último pedido a las ${hora(c.ultimoPedidoEn)}` })
    else agregar('sin_pedido', c.garzonId, minutosDesde(c.abiertaEn, ahora), { ...base, clave: `pedir:${c.id}`, desde: c.abiertaEn, titulo: `${donde}: todavía no pide`, texto: `Mesa abierta a las ${hora(c.abiertaEn)}` })
  }
  // El segundo aviso reemplaza al primero.
  return salida.filter((a) => a.tipo !== 'listo' || !salida.some((o) => o.tipo === 'sin_retirar' && o.clave === a.clave))
}

/** Lo ya atendido o avisado: hasta qué momento, por clave. */
export type Vistos = Record<string, string>
export const visto = (v: Vistos, clave: string, desde: string) => (v[clave] ?? '') >= desde
