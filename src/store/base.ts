import type { Cuenta, Datos, PermisoAutorizacion } from '../domain/types'
import { sobrepagada } from '../domain/cuenta'
import { CENTRAL } from '../domain/stock'
import { uid } from '../lib/id'
import { produce } from 'immer'

export interface Sesion {
  /** Se guarda por pestaña, no se comparte: cada equipo puede tener su propio perfil activo. */
  usuarioId: string | null
  /** Autorización vigente para editar el plano. */
  edicionPlano: string | null
}
export type Base = Datos & Sesion
export type Set = (fn: (s: Base) => void) => void
export type Get = () => Base
/** Mensaje de error para mostrar, o undefined si salió bien. */
export type Fallo = string | undefined

export const ahoraIso = () => new Date().toISOString()
export const cuentaDe = (s: Datos, id: string) => s.cuentas.find((c) => c.id === id)
export const cajaAbierta = (s: Datos) => s.cajas.find((c) => !c.cerradaEn)

/** Comprueba que la autorización exista, corresponda a la acción y no se haya usado. */
export function autorizacionValida(s: Datos, autId: string, permiso: PermisoAutorizacion): boolean {
  const a = s.autorizaciones.find((x) => x.id === autId)
  return !!a && a.permiso === permiso && a.resultado === 'aprobada' && !a.usada
}
export function usarAutorizacion(s: Datos, autId: string): string {
  const a = s.autorizaciones.find((x) => x.id === autId)!
  a.usada = true
  return a.apruebaId
}

/** Aplica el cambio en una copia y avisa si alguien quedaría con pagos por sobre su consumo. */
export function dejariaSobrepago(c: Cuenta, cambio: (c: Cuenta) => void): boolean {
  return c.pagos.length > 0 && sobrepagada(produce(c, cambio))
}
export const MSJ_SOBREPAGO = 'Ese consumo ya fue pagado, no se puede modificar.'

export function moverStock(s: Base, insumoId: string, bodegaId: string, delta: number, motivo: string): void {
  const i = s.insumos.find((x) => x.id === insumoId)
  if (!i || !delta) return
  const valida = bodegaId === CENTRAL || (s.config.bodega === 'multi' && s.estaciones.some((e) => e.id === bodegaId))
  const b = valida ? bodegaId : CENTRAL
  i.stock[b] = (i.stock[b] ?? 0) + delta
  s.movimientosStock.unshift({ id: uid(), fecha: ahoraIso(), insumoId, bodegaId: b, delta, motivo, usuarioId: s.usuarioId ?? '—' })
  if (s.movimientosStock.length > 500) s.movimientosStock.length = 500
}
