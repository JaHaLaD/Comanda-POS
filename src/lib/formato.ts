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

/** «1.500», «6,5» o «6.5»: el punto separa miles solo si le siguen tres cifras. */
export function leerDecimal(t: string): number {
  const x = t.trim().replace(/[^\d.,]/g, '')
  const n = Number(x.includes(',') ? x.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(x) ? x.replace(/\./g, '') : x)
  return Number.isFinite(n) ? Math.min(n, 999_999_999) : 0
}

/** Búsqueda sin tildes ni mayúsculas. */
export const normalizar = (t: string) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
