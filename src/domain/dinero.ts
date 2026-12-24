/** Reparte un monto entero según pesos; la suma del resultado siempre es exactamente el monto. */
export function repartir(monto: number, pesos: number[]): number[] {
  const total = pesos.reduce((a, b) => a + b, 0)
  if (!pesos.length) return []
  if (total <= 0) return pesos.map(() => 0)
  const exactos = pesos.map((p) => (monto * p) / total)
  const base = exactos.map(Math.floor)
  let resto = monto - base.reduce((a, b) => a + b, 0)
  const orden = exactos.map((e, i) => [e - base[i], i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  for (const [, i] of orden) {
    if (resto <= 0) break
    base[i]++
    resto--
  }
  return base
}

/** Ley de redondeo (Chile): terminados en 1–5 bajan, en 6–9 suben. Solo en efectivo. */
export function redondeoEfectivo(monto: number): number {
  const u = monto % 10
  return u === 0 ? 0 : u <= 5 ? -u : 10 - u
}
