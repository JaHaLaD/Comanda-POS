import { activos } from './cuenta'
import type { Config, Cuenta, Mesa, Reserva } from './types'

export type EstadoMesa = 'libre' | 'ocupada' | 'cuenta' | 'reservada'

export const abierta = (c: Cuenta) => c.estado === 'abierta' || c.estado === 'pidiendo_cuenta'

/** Mesa principal seguida de las que tiene unidas. */
export function grupoDe(mesa: Mesa, mesas: Mesa[]): Mesa[] {
  const raiz = mesa.unidaA ? (mesas.find((m) => m.id === mesa.unidaA) ?? mesa) : mesa
  return [raiz, ...mesas.filter((m) => m.unidaA === raiz.id)]
}

export function nombreGrupo(g: Mesa[]): string {
  if (g.length === 1) return g[0].nombre
  return [g[0].nombre, ...g.slice(1).map((m) => m.nombre.replace(/^Mesa\s+/i, ''))].join(' + ')
}

export const cuentaDeMesa = (mesaId: string, cuentas: Cuenta[]) =>
  cuentas.find((c) => c.mesaId === mesaId && abierta(c))

/** Reserva pendiente que hoy tiene bloqueada alguna mesa del grupo. */
export function reservaActiva(ids: string[], reservas: Reserva[], cfg: Config, ahora: Date): Reserva | undefined {
  return reservas
    .filter((r) => {
      if (r.estado !== 'pendiente' || !r.mesaIds.some((m) => ids.includes(m))) return false
      const faltan = (new Date(r.fechaHora).getTime() - ahora.getTime()) / 60_000
      return faltan <= cfg.reservaAntelacionMin && faltan >= -cfg.reservaToleranciaMin
    })
    .sort((a, b) => a.fechaHora.localeCompare(b.fechaHora))[0]
}

export function estadoMesa(cuenta: Cuenta | undefined, reserva: Reserva | undefined): EstadoMesa {
  if (cuenta) return cuenta.estado === 'pidiendo_cuenta' ? 'cuenta' : 'ocupada'
  return reserva ? 'reservada' : 'libre'
}

const DURACION_RESERVA_MIN = 120

/** Otra reserva pendiente en la misma mesa a menos de dos horas. */
export const choqueReserva = (r: Pick<Reserva, 'fechaHora' | 'mesaIds'> & { id?: string }, reservas: Reserva[]) =>
  reservas.find(
    (o) =>
      o.id !== r.id &&
      o.estado === 'pendiente' &&
      o.mesaIds.some((m) => r.mesaIds.includes(m)) &&
      Math.abs(new Date(o.fechaHora).getTime() - new Date(r.fechaHora).getTime()) < DURACION_RESERVA_MIN * 60_000,
  )

/** Personas sentadas ahora mismo en el local. */
export const ocupacion = (cuentas: Cuenta[]) =>
  cuentas.filter((c) => c.canal === 'mesa' && abierta(c)).reduce((a, c) => a + activos(c).length, 0)
