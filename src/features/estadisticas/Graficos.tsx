import { useState } from 'react'
import { DIAS_SEMANA } from '../../domain/dias'
import { CLASES, type Clase, type Menu } from '../../domain/estadisticas'
import { clp, num, plural } from '../../lib/formato'

/** Todo gráfico tiene su lectura al tocarlo o enfocarlo; los mismos números están en las listas y en el Excel. */

export const corto = (n: number) => (n >= 1_000_000 ? `$${(n / 1_000_000).toLocaleString('es-CL', { maximumFractionDigits: 1 })} M` : n >= 10_000 ? `$${num(Math.round(n / 1000))} mil` : clp(Math.round(n)))
const redondo = (n: number) => { const p = 10 ** Math.floor(Math.log10(n || 1)); return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((x) => x * p).find((x) => x >= n) ?? n }

const Lectura = ({ valor, detalle }: { valor?: string; detalle: string }) => (
  <p aria-live="polite" className="mb-3 min-h-12 text-sm text-tinta2">{valor && <strong className="cifra mr-2 text-xl text-tinta">{valor}</strong>}{detalle}</p>
)

export interface Columna { id: string; nombre: string; corto: string; valor: number; detalle: string }
export function Columnas({ datos, ayuda }: { datos: Columna[]; ayuda: string }) {
  const [sel, setSel] = useState<string>()
  const tope = redondo(Math.max(...datos.map((d) => d.valor), 1))
  const x = datos.find((d) => d.id === sel)
  const cada = Math.ceil(datos.length / 6)
  return (
    <div>
      <Lectura valor={x && clp(x.valor)} detalle={x ? `${x.nombre} · ${x.detalle}` : ayuda} />
      <div className="flex gap-2">
        <div className="cifra flex h-44 w-16 shrink-0 flex-col justify-between text-right text-xs text-tinta2" aria-hidden><span className="-translate-y-1/2">{corto(tope)}</span><span>{corto(tope / 2)}</span><span className="translate-y-1/2">$0</span></div>
        <div className="min-w-0 flex-1">
          <div className="relative h-44 border-b border-linea">
            <div className="absolute inset-x-0 top-0 border-t border-linea" /><div className="absolute inset-x-0 top-1/2 border-t border-linea" />
            <ul className="absolute inset-0 flex items-stretch">
              {datos.map((d) => (
                <li key={d.id} className="min-w-0 flex-1">
                  <button type="button" aria-label={`${d.nombre}: ${clp(d.valor)}, ${d.detalle}`} onClick={() => setSel(d.id)} onFocus={() => setSel(d.id)} onPointerEnter={() => setSel(d.id)} className="flex h-full w-full items-end justify-center px-px">
                    <span className={`block w-full max-w-6 rounded-t bg-(--dato) ${sel && sel !== d.id ? 'opacity-50' : ''}`} style={{ height: `${(d.valor / tope) * 100}%`, minHeight: d.valor ? 2 : 0 }} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-1 flex text-xs text-tinta2" aria-hidden>{datos.map((d, i) => <span key={d.id} className="flex min-w-0 flex-1 justify-center overflow-visible whitespace-nowrap">{i % cada === 0 && i <= datos.length - cada / 2 ? <span>{d.corto}</span> : null}</span>)}</div>
        </div>
      </div>
    </div>
  )
}

const TONOS = 7
export function MapaCalor({ calor, jornadas, horas }: { calor: { dia: number; hora: number; venta: number }[]; jornadas: number[]; horas: number[] }) {
  const [sel, setSel] = useState<string>()
  const valor = new Map(calor.map((x) => [`${x.dia}|${x.hora}`, x.venta / (jornadas[x.dia] || 1)]))
  const max = Math.max(...valor.values(), 1)
  const [d, h] = sel?.split('|').map(Number) ?? []
  const verHora = (n: number) => `${String(n).padStart(2, '0')}:00`
  return (
    <div>
      <Lectura valor={sel ? clp(Math.round(valor.get(sel) ?? 0)) : undefined} detalle={sel ? `en promedio, ${DIAS_SEMANA[d]} desde las ${verHora(h)} · ${plural(jornadas[d], 'jornada', 'jornadas')}` : 'Toca un cuadro para ver cuánto se vende en esa hora.'} />
      <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] gap-0.5">
        <span aria-hidden />
        {DIAS_SEMANA.map((n) => <span key={n} className="pb-1 text-center text-xs font-semibold text-tinta2"><span aria-hidden>{n.slice(0, 3)}</span></span>)}
        {horas.map((hora) => [
          <span key={hora} className="cifra self-center text-xs text-tinta2">{verHora(hora)}</span>,
          ...DIAS_SEMANA.map((n, dia) => {
            const k = `${dia}|${hora}`
            const v = valor.get(k) ?? 0
            return (
              <button key={k} type="button" aria-label={`${n} ${verHora(hora)}: ${clp(Math.round(v))}`} onClick={() => setSel(k)} onFocus={() => setSel(k)} onPointerEnter={() => setSel(k)}
                className={`h-8 rounded ${sel === k ? 'outline-3 outline-tinta' : ''}`} style={{ background: v > 0 ? `var(--calor-${Math.max(1, Math.ceil((v / max) * TONOS))})` : 'var(--suave)' }} />
            )
          }),
        ])}
      </div>
      <div className="mt-3 flex items-center gap-2 text-xs text-tinta2"><span>Menos</span><span className="flex gap-0.5" aria-hidden>{Array.from({ length: TONOS }, (_, i) => <span key={i} className="h-3 w-5 rounded-sm" style={{ background: `var(--calor-${i + 1})` }} />)}</span><span>Más, hasta {corto(max)}</span></div>
    </div>
  )
}

const ESQUINA: Record<Clase, string> = { rompecabezas: 'left-2 top-1', estrella: 'right-2 top-1 text-right', perro: 'left-2 bottom-1', caballo: 'right-2 bottom-1 text-right' }
export function Matriz({ menu }: { menu: Menu }) {
  const [sel, setSel] = useState<string>()
  const max = Math.max(...menu.filas.map((p) => p.unidades), 1)
  // Un producto que arrasa no debe aplastar a los demás contra el borde: la escala es de raíz, no lineal.
  const x = (n: number) => 4 + Math.sqrt(n / max) * 92
  const ms = menu.filas.map((p) => p.margen)
  const [bajo, alto] = [Math.min(0, ...ms), Math.max(...ms, 1)]
  const y = (n: number) => 94 - ((n - bajo) / (alto - bajo)) * 84
  const p = menu.filas.find((f) => f.id === sel)
  const cerca = (ev: React.PointerEvent<HTMLDivElement>) => {
    const r = ev.currentTarget.getBoundingClientRect()
    const [px, py] = [ev.clientX - r.left, ev.clientY - r.top]
    let mejor = 40 * 40
    let id: string | undefined
    for (const f of menu.filas) { const d = ((x(f.unidades) / 100) * r.width - px) ** 2 + ((y(f.margen) / 100) * r.height - py) ** 2; if (d < mejor) { mejor = d; id = f.id } }
    if (id) setSel(id)
  }
  return (
    <div>
      <Lectura valor={p?.nombre} detalle={p ? `${CLASES[p.clase].nombre} · ${plural(p.unidades, 'vendido', 'vendidos')} · deja ${clp(p.margen)} por unidad` : 'Cada punto es un producto. Tócalo para ver cuál es.'} />
      <p className="mb-1 text-xs text-tinta2">↑ Más margen por unidad</p>
      <div className="relative h-72 touch-pan-y rounded-lg border border-linea" onPointerMove={cerca} onPointerDown={cerca}>
        {(Object.keys(CLASES) as Clase[]).map((c) => <span key={c} className={`absolute text-xs font-semibold text-tinta2 ${ESQUINA[c]}`}>{CLASES[c].nombre}</span>)}
        <div className="absolute inset-y-0 border-l border-dashed border-tinta2" style={{ left: `${x(menu.corteUnidades)}%` }} />
        <div className="absolute inset-x-0 border-t border-dashed border-tinta2" style={{ top: `${y(menu.corteMargen)}%` }} />
        {menu.filas.map((f) => <span key={f.id} aria-hidden className={`absolute size-3 -translate-1/2 rounded-full bg-(--dato) ring-2 ring-panel ${sel === f.id ? 'z-10 scale-150 outline-3 outline-tinta' : ''}`} style={{ left: `${x(f.unidades)}%`, top: `${y(f.margen)}%` }} />)}
      </div>
      <p className="mt-1 text-right text-xs text-tinta2">Más vendidos →</p>
    </div>
  )
}

/** Barras horizontales de una sola serie, con su número al lado. */
export const Barra = ({ nombre, valor, max, detalle }: { nombre: React.ReactNode; valor: number; max: number; detalle?: string }) => (
  <li>
    <p className="flex justify-between gap-3"><span className="min-w-0 break-words">{nombre}</span><strong className="cifra shrink-0">{clp(valor)}</strong></p>
    <div className="my-1 h-2.5"><div className="h-full rounded-r bg-(--dato)" style={{ width: `${max > 0 ? (valor / max) * 100 : 0}%`, minWidth: valor > 0 ? 2 : 0 }} /></div>
    {detalle && <p className="text-sm text-tinta2">{detalle}</p>}
  </li>
)
