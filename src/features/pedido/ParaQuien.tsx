import { ArrowLeft, Users } from 'lucide-react'
import { useRef, useState } from 'react'
import { activos } from '../../domain/cuenta'
import { precioVigente } from '../../domain/promos'
import type { Cuenta, Producto } from '../../domain/types'
import { clp } from '../../lib/formato'
import { useStore } from '../../store'
import { Boton, Contador, Modal } from '../../ui/kit'
import { estiloTono, Punto, Puntos } from '../../ui/Tonos'

/** null: para compartir. */
export type Destino = string | null | { comensalId: string; cantidad: number }[]
export const unidadesDe = (d: Destino) => (Array.isArray(d) ? d.reduce((a, x) => a + x.cantidad, 0) : 1)
export function nombreDestino(cuenta: Cuenta, d: Destino): string {
  const nombre = (id: string) => cuenta.comensales.find((c) => c.id === id)?.nombre ?? ''
  if (!Array.isArray(d)) return d === null ? 'compartir' : nombre(d)
  return d.map((x) => nombre(x.comensalId) + (x.cantidad > 1 ? ` ×${x.cantidad}` : '')).join(', ').replace(/, ([^,]*)$/, ' y $1')
}

/** Aparece al tocar un producto: un toque en el nombre lo agrega. */
export function ParaQuien({ cuenta, producto, onElegir, onCerrar }: { cuenta: Cuenta; producto: Producto; onElegir: (d: Destino) => void; onCerrar: () => void }) {
  const promos = useStore((s) => s.promociones)
  const gente = activos(cuenta)
  const { precio } = precioVigente(producto, promos, new Date())
  const [varios, setVarios] = useState<Record<string, number> | null>(null)
  // Un doble toque en el producto no debe elegir a quien quedó bajo el dedo.
  const [abierta] = useState(() => performance.now())
  const usada = useRef(false)
  const elegir = (d: Destino) => {
    if (usada.current || performance.now() - abierta < 300) return
    usada.current = true
    onElegir(d)
  }
  const reparto = gente.map((c) => ({ comensalId: c.id, cantidad: varios?.[c.id] ?? 0 })).filter((x) => x.cantidad > 0)
  const total = unidadesDe(reparto)
  const poner = (id: string, n: number) => setVarios({ ...varios, [id]: Math.max(0, n) })
  return (
    <Modal
      titulo={varios ? '¿Cuántos para cada uno?' : '¿Para quién?'} bajada={<><strong className="text-tinta">{producto.nombre}</strong> · <span className="cifra">{clp(precio)}</span></>} ancho="max-w-md" onCerrar={onCerrar}
      pie={varios ? (
        <div className="flex gap-3">
          <Boton variante="borde" tam="lg" aria-label="Volver a elegir una persona" onClick={() => setVarios(null)}><ArrowLeft /></Boton>
          <Boton tam="lg" className="flex-1" disabled={!total} onClick={() => elegir(reparto.length === 1 && total === 1 ? reparto[0].comensalId : reparto)}>
            {!total ? 'Suma al menos uno' : producto.pasos.length ? `Elegir opciones para ${total}` : <>Agregar {total} · <span className="cifra">{clp(precio * total)}</span></>}
          </Boton>
        </div>
      ) : undefined}
    >
      {varios ? (
        <ul className="space-y-2">
          {gente.map((c) => (
            <li key={c.id} className="tono flex min-h-14 items-center gap-2 rounded-2xl border-2 py-1 pr-2 pl-4" style={estiloTono(cuenta, c.id)}>
              <span className="min-w-0 flex-1 text-lg leading-tight font-bold break-words">{c.nombre}</span>
              <Contador etiqueta={c.nombre} valor={varios[c.id] ?? 0} onMenos={() => poner(c.id, (varios[c.id] ?? 0) - 1)} onMas={() => poner(c.id, (varios[c.id] ?? 0) + 1)} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            {gente.map((c) => (
              <button key={c.id} type="button" onClick={() => elegir(c.id)} className="tono min-h-16 min-w-0 rounded-2xl border-2 px-3 py-2 text-lg leading-tight font-bold break-words transition active:scale-[.97]" style={estiloTono(cuenta, c.id)}>{c.nombre}</button>
            ))}
          </div>
          <button type="button" onClick={() => elegir(null)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 border-linea px-4 py-2 text-left transition active:scale-[.98]">
            <Puntos cuenta={cuenta} ids={gente.map((c) => c.id)} />
            <span className="min-w-0"><strong className="block text-lg leading-tight">Para compartir</strong><span className="block text-sm text-tinta2">Uno, dividido entre todos</span></span>
          </button>
          <button type="button" onClick={() => setVarios({})} className="flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 border-linea px-4 py-2 text-left transition active:scale-[.98]">
            <Users className="shrink-0" />
            <span className="min-w-0"><strong className="block text-lg leading-tight">Para varios…</strong><span className="block text-sm text-tinta2">Uno o más para cada persona</span></span>
          </button>
        </div>
      )}
    </Modal>
  )
}

/** Barra bajo el nombre de la mesa: fija a una persona para tomarle el pedido completo sin que pregunte cada vez. */
export function BarraFijar({ cuenta, fijo, onFijar, children }: { cuenta: Cuenta; fijo: string | null | undefined; onFijar: (id: string | null | undefined) => void; children: React.ReactNode }) {
  const gente = activos(cuenta)
  const chip = (activo: boolean) => `tono inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border-2 px-4 font-semibold whitespace-nowrap transition active:scale-95 ${activo ? 'shadow-[0_0_0_1px_var(--tinta)]' : ''}`
  return (
    <div>
      {gente.length > 1 && (fijo === undefined
        ? <p className="px-4 pb-1.5 text-sm text-tinta2">Fija a quien pida varias cosas seguidas:</p>
        : (
          <div className={`mx-3 mb-2 flex min-h-11 items-center gap-2 rounded-xl border-2 pl-3 sm:mx-4 ${fijo ? 'tono' : 'border-tinta'}`} style={fijo ? estiloTono(cuenta, fijo) : undefined}>
            {fijo ? <Punto cuenta={cuenta} id={fijo} /> : <Puntos cuenta={cuenta} ids={gente.map((c) => c.id)} />}
            <p role="status" className="min-w-0 flex-1 truncate">Pidiendo para <strong>{nombreDestino(cuenta, fijo)}</strong></p>
            <button type="button" onClick={() => onFijar(undefined)} className="min-h-11 shrink-0 px-3 font-bold underline underline-offset-4">Soltar</button>
          </div>
        ))}
      <div className="sin-barra flex gap-2 overflow-x-auto px-3 pb-2 sm:px-4" role="group" aria-label="Fijar a una persona">
        {gente.length > 1 && gente.map((c) => <button key={c.id} type="button" aria-pressed={fijo === c.id} onClick={() => onFijar(fijo === c.id ? undefined : c.id)} className={chip(fijo === c.id)} style={estiloTono(cuenta, c.id)}>{c.nombre}</button>)}
        {children}
      </div>
    </div>
  )
}
