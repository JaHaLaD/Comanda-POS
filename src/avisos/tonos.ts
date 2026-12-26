/** Sonidos propios, hechos con números: suenan igual en el navegador y en la app de Android, y no hay archivos que descargar. */
export const FRECUENCIA = 22_050
/** [frecuencia en Hz, segundo en que parte, duración] */
type Nota = [number, number, number]
export const TONOS = [
  { id: 'campana', nombre: 'Campana', notas: [[1047, 0, 0.9], [1568, 0.18, 1.1]] },
  { id: 'timbre', nombre: 'Timbre doble', notas: [[1319, 0, 0.16], [1319, 0.24, 0.16], [1760, 0.6, 0.16], [1760, 0.84, 0.3]] },
  { id: 'marimba', nombre: 'Marimba', notas: [[523, 0, 0.3], [659, 0.14, 0.3], [784, 0.28, 0.3], [1047, 0.42, 0.6]] },
  { id: 'alerta', nombre: 'Alerta fuerte', notas: [[988, 0, 0.22], [740, 0.24, 0.22], [988, 0.48, 0.22], [740, 0.72, 0.22], [988, 0.96, 0.4]] },
] as const satisfies readonly { id: string; nombre: string; notas: readonly Nota[] }[]
export type Tono = (typeof TONOS)[number]['id']

export function muestras(tono: Tono): Float32Array<ArrayBuffer> {
  const notas = TONOS.find((t) => t.id === tono)!.notas
  const x = new Float32Array(Math.ceil((Math.max(...notas.map(([, a, d]) => a + d)) + 0.05) * FRECUENCIA))
  for (const [f, parte, dura] of notas)
    for (let i = 0, n = Math.floor(dura * FRECUENCIA), o = Math.floor(parte * FRECUENCIA); i < n; i++) {
      const t = i / FRECUENCIA
      const forma = Math.min(1, t / 0.005) * Math.exp((-4 * t) / dura) * Math.min(1, (n - i) / 200)
      x[o + i] += forma * (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t) + 0.12 * Math.sin(6 * Math.PI * f * t))
    }
  const tope = x.reduce((a, b) => Math.max(a, Math.abs(b)), 0)
  return x.map((v) => (v / tope) * 0.95)
}
