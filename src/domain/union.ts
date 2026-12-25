import { abierta, cuentaDeMesa, reservaActiva } from './mesas'
import type { Config, Cuenta, Mesa, Prestamo, Reserva } from './types'

/**
 * Una «mesa» del plano puede estar armada con varias mesas y sus sillas. Cuando llega más gente de la que cabe, una vecina
 * libre presta una parte o todo. El préstamo vive en la cuenta: al cerrarla, las mesas vuelven solas a su lugar.
 */

export const PUESTOS_EXTRA = 2
/** Al juntar mesas se ganan las cabeceras. */
export const puestosExtra = (c: Config) => c.puestosExtraUnion ?? PUESTOS_EXTRA

export interface Piezas { mesas: number; sillas: number }

export const prestamosDe = (mesaId: string, cuentas: Cuenta[]) =>
  cuentas.filter(abierta).flatMap((cuenta) => (cuenta.prestamos ?? []).filter((p) => p.mesaId === mesaId).map((p) => ({ cuenta, ...p })))

/** Lo que le queda en su lugar después de prestar. */
export function disponible(m: Mesa, cuentas: Cuenta[]): Piezas {
  const p = prestamosDe(m.id, cuentas)
  const mesas = Math.max(0, (m.mesas ?? 1) - p.reduce((a, x) => a + x.mesas, 0))
  return { mesas, sillas: mesas ? Math.max(0, m.capacidad - p.reduce((a, x) => a + x.sillas, 0)) : 0 }
}
/** Sillas que se van con «n» mesas; con la última se van todas las que queden. */
export const sillasCon = (d: Piezas, n: number) => (n >= d.mesas ? d.sillas : Math.floor((d.sillas * n) / d.mesas))

export type Union = Record<string, number>
/** Cuántos caben: sillas propias, más las prestadas, más las cabeceras si hay mesas juntas. */
export function puestos(grupo: Mesa[], cuenta: Cuenta | undefined, cuentas: Cuenta[], cfg: Config, union: Union = {}, mesas: Mesa[] = []): { sillas: number; maximo: number } {
  const nuevas = mesas.filter((m) => union[m.id]).map((m) => sillasCon(disponible(m, cuentas), union[m.id]))
  const prestadas = cuenta?.prestamos ?? []
  const sillas = grupo.reduce((a, m) => a + disponible(m, cuentas).sillas, 0) + prestadas.reduce((a, p) => a + p.sillas, 0) + nuevas.reduce((a, n) => a + n, 0)
  return { sillas, maximo: sillas + (grupo.length + prestadas.length + nuevas.length > 1 ? puestosExtra(cfg) : 0) }
}

/** El plano es más ancho que alto. */
const distancia = (a: Mesa, b: Mesa) => Math.hypot(a.x - b.x, (a.y - b.y) * 0.625)

/** Mesas libres de la misma zona que pueden prestar, de la más cercana a la más lejana. */
export function vecinas(base: Mesa, s: { mesas: Mesa[]; cuentas: Cuenta[]; reservas: Reserva[]; config: Config }, ahora: Date): Mesa[] {
  if (base.forma === 'barra') return []
  return s.mesas
    .filter((m) => m.id !== base.id && m.zonaId === base.zonaId && m.forma !== 'barra' && !m.unidaA && !s.mesas.some((x) => x.unidaA === m.id)
      && !cuentaDeMesa(m.id, s.cuentas) && !reservaActiva([m.id], s.reservas, s.config, ahora) && disponible(m, s.cuentas).mesas > 0)
    .sort((a, b) => distancia(base, a) - distancia(base, b))
}

/** La forma más simple de llegar a «faltan» sillas: una sola vecina si alcanza; si no, se suman las más cercanas. */
export function sugerir(faltan: number, candidatas: Mesa[], cuentas: Cuenta[]): Union {
  for (const m of candidatas) {
    const d = disponible(m, cuentas)
    for (let n = 1; n <= d.mesas; n++) if (sillasCon(d, n) >= faltan) return { [m.id]: n }
  }
  const union: Union = {}
  let llevo = 0
  for (const m of candidatas) {
    if (llevo >= faltan) break
    const d = disponible(m, cuentas)
    for (let n = 1; n <= d.mesas; n++) {
      union[m.id] = n
      if (llevo + sillasCon(d, n) >= faltan) break
    }
    llevo += sillasCon(d, union[m.id])
  }
  return union
}

/** Vuelve a revisar al guardar: otro garzón pudo ocuparla mientras tanto. */
export function prestar(union: Union, candidatas: Mesa[], cuentas: Cuenta[], uid: () => string): Prestamo[] | { error: string } {
  const out: Prestamo[] = []
  for (const [mesaId, n] of Object.entries(union)) {
    if (!n) continue
    const m = candidatas.find((x) => x.id === mesaId)
    const d = m && disponible(m, cuentas)
    if (!d || d.mesas < n) return { error: 'Una de esas mesas ya no está disponible. Elige otra.' }
    out.push({ id: uid(), mesaId, mesas: n, sillas: sillasCon(d, n) })
  }
  return out
}
