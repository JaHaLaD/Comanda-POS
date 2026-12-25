import type { CSSProperties } from 'react'
import { activos, participantes } from '../domain/cuenta'
import { tonoDe } from '../domain/colores'
import type { Cuenta, Linea } from '../domain/types'

const MAX = 5
export const estiloTono = (c: Cuenta, id: string): CSSProperties => {
  const [h, s] = tonoDe(c.comensales, id)
  return { '--h': h, '--s': `${s}%` } as CSSProperties
}
const nombre = (c: Cuenta, id: string) => c.comensales.find((x) => x.id === id)?.nombre ?? ''

/** Círculo del color de una persona. Con número, dice cuántos se le van a pedir. */
export const Punto = ({ cuenta, id, n }: { cuenta: Cuenta; id: string; n?: number }) => (
  <span className="tono cifra grid h-6.5 min-w-6.5 shrink-0 place-items-center rounded-full border-2 px-1 text-sm leading-none font-extrabold" style={estiloTono(cuenta, id)}>
    {n}<span className="sr-only"> {nombre(cuenta, id)}</span>
  </span>
)
/** Un solo círculo con los colores de todos los que comparten, como una torta. */
export function fondoTonos(cuenta: Cuenta, ids: string[]): CSSProperties {
  const color = (id: string) => { const [h, s] = tonoDe(cuenta.comensales, id); return `hsl(${h} ${s}% 62% / .42)` }
  const paso = 360 / ids.length
  return { background: `conic-gradient(${ids.map((id, i) => `${color(id)} ${i * paso}deg ${(i + 1) * paso}deg`).join(', ')}), var(--panel)` }
}
/** Un círculo por cada persona que comparte. */
export function Puntos({ cuenta, ids, n = 1 }: { cuenta: Cuenta; ids: string[]; n?: number }) {
  const ver = ids.length > MAX ? ids.slice(0, MAX - 1) : ids
  return (
    <span className="flex shrink-0 items-center">
      {ver.map((id, i) => <span key={id} className={i ? '-ml-2.5' : ''}><Punto cuenta={cuenta} id={id} /></span>)}
      {ids.length > ver.length && <span className="cifra -ml-2 grid h-6.5 place-items-center rounded-full border-2 border-linea bg-panel px-1.5 text-xs font-bold">+{ids.length - ver.length}</span>}
      {n > 1 && <span className="cifra ml-0.5 rounded-full bg-accion px-1.5 text-xs leading-5 font-bold text-accion-tx">×{n}</span>}
    </span>
  )
}

/** Para quién es lo que está por enviarse de un producto: un número por persona y un grupo de círculos si es compartido. */
export function Marcas({ cuenta, lineas }: { cuenta: Cuenta; lineas: Linea[] }) {
  const por = new Map<string, { ids: string[]; n: number }>()
  for (const l of lineas) {
    const ids = participantes(cuenta, l)
    const k = ids.join()
    por.set(k, { ids, n: (por.get(k)?.n ?? 0) + l.cantidad })
  }
  // En el orden de los nombres de arriba; lo compartido, al final.
  const orden = activos(cuenta).map((c) => c.id)
  const todas = [...por.values()].sort((a, b) => Number(a.ids.length > 1) - Number(b.ids.length > 1) || orden.indexOf(a.ids[0]) - orden.indexOf(b.ids[0]))
  const ver = todas.length > MAX ? [...todas.slice(0, MAX - 1)] : todas
  const resto = todas.slice(ver.length).reduce((a, m) => a + m.n, 0)
  return (
    <span className="absolute -top-3 right-1.5 flex max-w-full items-center gap-0.5">
      {ver.map((m) => (m.ids.length === 1 ? <Punto key={m.ids[0]} cuenta={cuenta} id={m.ids[0]} n={m.n} /> : <Puntos key={m.ids.join()} cuenta={cuenta} ids={m.ids} n={m.n} />))}
      {resto > 0 && <span className="cifra grid h-6.5 place-items-center rounded-full bg-accion px-1.5 text-xs font-bold text-accion-tx">+{resto}</span>}
    </span>
  )
}
