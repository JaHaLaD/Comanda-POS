const clpFmt = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 })
const numFmt = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 })

export const clp = (n: number) => (n < 0 ? `−${clpFmt.format(-n)}` : clpFmt.format(n))
export const num = (n: number) => numFmt.format(n)
export const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false })
export const fechaCorta = (iso: string) =>
  new Date(iso).toLocaleDateString('es-CL', { weekday: 'short', day: '2-digit', month: 'short' })
export const fechaHora = (iso: string) => `${fechaCorta(iso)} · ${hora(iso)}`

export function duracion(minutos: number): string {
  if (minutos < 1) return 'recién'
  if (minutos < 60) return `${minutos} min`
  return `${Math.floor(minutos / 60)} h ${String(minutos % 60).padStart(2, '0')} min`
}

/** Búsqueda sin tildes ni mayúsculas. */
export const normalizar = (t: string) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
