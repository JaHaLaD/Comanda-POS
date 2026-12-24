export const minutosDe = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export const fechaLocal = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Día contable: antes de la hora de corte todavía cuenta como el día anterior. */
export function jornadaDe(fecha: Date, horaCorte: string): string {
  const d = new Date(fecha)
  if (d.getHours() * 60 + d.getMinutes() < minutosDe(horaCorte)) d.setDate(d.getDate() - 1)
  return fechaLocal(d)
}

export const minutosDesde = (iso: string, ahora: Date) =>
  Math.max(0, Math.floor((ahora.getTime() - new Date(iso).getTime()) / 60_000))
