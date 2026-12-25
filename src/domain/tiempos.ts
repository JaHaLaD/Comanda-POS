import type { Estacion } from './types'

/** Cuánto puede esperar una comanda en cada estación antes de cambiar de color. */
export interface Tiempos { naranjo: number; rojo: number }
export type Demora = 'a_tiempo' | 'naranjo' | 'rojo'
export const MAX_TIEMPO = 240

const COCINA: Tiempos = { naranjo: 15, rojo: 25 }
const BARRA: Tiempos = { naranjo: 3, rojo: 5 }
/** Las barras de fábrica parten con tiempos de bebida; todo se cambia en Configuración → Estaciones. */
export const tiemposDe = (e: Estacion): Tiempos => e.tiempos ?? (e.id === 'alcohol' || e.id === 'sin_alcohol' ? BARRA : COCINA)
export function demoraDe(e: Estacion, minutos: number): Demora {
  const t = tiemposDe(e)
  return minutos >= t.rojo ? 'rojo' : minutos >= t.naranjo ? 'naranjo' : 'a_tiempo'
}
/** El rojo siempre va después del naranjo: si uno alcanza al otro, lo empuja. */
export function ajustar(t: Tiempos, cual: keyof Tiempos, minutos: number): Tiempos {
  const n = Math.min(MAX_TIEMPO, Math.max(cual === 'rojo' ? 2 : 1, Math.round(minutos) || 0))
  return cual === 'rojo' ? { rojo: n, naranjo: Math.min(t.naranjo, n - 1) } : { naranjo: Math.min(n, MAX_TIEMPO - 1), rojo: Math.max(t.rojo, Math.min(n, MAX_TIEMPO - 1) + 1) }
}
const PEOR: Demora[] = ['a_tiempo', 'naranjo', 'rojo']
export const peor = (ds: Demora[]): Demora => PEOR[Math.max(0, ...ds.map((d) => PEOR.indexOf(d)))]
