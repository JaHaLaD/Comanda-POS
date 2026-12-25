import type { Comensal } from './types'

/** Tonos pastel de los comensales: [matiz, saturación]. Los primeros son los más fáciles de distinguir entre sí. */
export const TONOS: [number, number][] = [
  [350, 90], [48, 95], [150, 65], [212, 90], [282, 80], [22, 95], [184, 75], [88, 70],
  [250, 85], [320, 80], [30, 30], [210, 12],
]
const FACILES = 8

/** Uno al azar entre los que nadie usa en la mesa. */
export function colorNuevo(gente: Comensal[], azar = Math.random): number {
  const usados = new Set(gente.map((c, i) => c.color ?? i % TONOS.length))
  const libres = TONOS.map((_, i) => i).filter((i) => !usados.has(i))
  const faciles = libres.filter((i) => i < FACILES)
  const entre = faciles.length ? faciles : libres.length ? libres : TONOS.map((_, i) => i)
  return entre[Math.floor(azar() * entre.length)]
}
export function conColores(gente: Comensal[]): Comensal[] {
  const out: Comensal[] = []
  for (const c of gente) out.push({ ...c, color: colorNuevo(out) })
  return out
}
/** Las cuentas abiertas antes de esta versión no traen color: se usa el lugar en la mesa. */
export function tonoDe(gente: Comensal[], id: string): [number, number] {
  const i = gente.findIndex((c) => c.id === id)
  return TONOS[(gente[i]?.color ?? Math.max(0, i)) % TONOS.length]
}
