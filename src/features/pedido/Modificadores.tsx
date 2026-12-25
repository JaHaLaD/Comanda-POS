import { ArrowLeft, Check } from 'lucide-react'
import { useState } from 'react'
import { precioVigente } from '../../domain/promos'
import type { ModSeleccionado, Paso, Producto } from '../../domain/types'
import { clp } from '../../lib/formato'
import { useStore } from '../../store'
import { Boton, Contador, Modal } from '../../ui/kit'

/** Recorre los pasos del producto en cascada y termina en la nota libre. */
export function Modificadores({ producto, para, fijas, onListo, onCerrar }: {
  /** Unidades ya repartidas entre varias personas. */
  producto: Producto; para?: string; fijas?: number; onCerrar: () => void
  onListo: (o: { mods: ModSeleccionado[]; nota: string; cantidad: number }) => void
}) {
  const promos = useStore((s) => s.promociones)
  const [sel, setSel] = useState<Record<string, string[]>>({})
  const [i, setI] = useState(0)
  const [nota, setNota] = useState('')
  const [cantidad, setCantidad] = useState(fijas ?? 1)

  const visiblesCon = (s: Record<string, string[]>) => {
    const out: Paso[] = []
    for (const p of producto.pasos) {
      const d = p.dependeDe
      if (!d || (out.some((x) => x.id === d.pasoId) && s[d.pasoId]?.includes(d.opcionId))) out.push(p)
    }
    return out
  }
  const pasos = visiblesCon(sel)
  const paso = pasos[i]
  const mods = pasos.flatMap((p) => p.opciones.filter((o) => sel[p.id]?.includes(o.id)).map((o) => ({ pasoId: p.id, titulo: p.titulo, opcionId: o.id, nombre: o.nombre, precio: o.precio })))
  const unitario = precioVigente(producto, promos, new Date()).precio + mods.reduce((a, m) => a + m.precio, 0)

  const elegir = (opcionId: string) => {
    const previas = sel[paso.id] ?? []
    if (paso.max === 1) {
      const quitar = previas.includes(opcionId) && !paso.obligatorio
      setSel({ ...sel, [paso.id]: quitar ? [] : [opcionId] })
      // Elección única: avanza sola para ahorrar un toque.
      if (!quitar) setTimeout(() => setI((x) => x + 1), 140)
    } else if (previas.includes(opcionId)) setSel({ ...sel, [paso.id]: previas.filter((x) => x !== opcionId) })
    else if (previas.length < paso.max) setSel({ ...sel, [paso.id]: [...previas, opcionId] })
  }
  const elegidas = paso ? (sel[paso.id] ?? []) : []

  return (
    <Modal
      titulo={producto.nombre} bajada={para && <>Para <strong className="text-tinta">{para}</strong></>} onCerrar={onCerrar}
      pie={
        <div className="flex gap-3">
          {i > 0 && <Boton variante="borde" tam="lg" onClick={() => setI(i - 1)} aria-label="Paso anterior"><ArrowLeft /></Boton>}
          {paso
            ? <Boton tam="lg" className="flex-1" disabled={paso.obligatorio && !elegidas.length} onClick={() => setI(i + 1)}>{elegidas.length ? 'Continuar' : paso.obligatorio ? 'Elige una opción' : 'Sin cambios, seguir'}</Boton>
            : <Boton tam="lg" className="flex-1" onClick={() => onListo({ mods, nota, cantidad })}>Agregar{fijas ? ` ${fijas}` : ''} · <span className="cifra">{clp(unitario * cantidad)}</span></Boton>}
        </div>
      }
    >
      <div className="mb-4 flex gap-1.5" role="img" aria-label={`Paso ${i + 1} de ${pasos.length + 1}`}>
        {Array.from({ length: pasos.length + 1 }, (_, k) => <span key={k} className={`h-1.5 flex-1 rounded-full ${k <= i ? 'bg-tinta' : 'bg-linea'}`} />)}
      </div>
      {paso ? (
        <div key={paso.id} className="anim-subir">
          <h3 className="text-2xl">{paso.titulo}</h3>
          <p className="mb-3 text-tinta2">{paso.obligatorio ? 'Obligatorio' : 'Opcional'}{paso.max > 1 && ` · hasta ${paso.max}`}</p>
          <div className="grid grid-cols-2 gap-2.5">
            {paso.opciones.map((o) => {
              const si = elegidas.includes(o.id)
              return (
                <button key={o.id} type="button" aria-pressed={si} onClick={() => elegir(o.id)} disabled={!si && paso.max > 1 && elegidas.length >= paso.max}
                  className={`flex min-h-20 flex-col justify-center rounded-2xl border-2 px-4 py-2 text-left transition active:scale-[.97] disabled:opacity-40 ${si ? 'border-accion bg-accion text-accion-tx' : 'border-linea'}`}>
                  <span className="flex items-center justify-between gap-2 text-lg leading-tight font-bold">{o.nombre}{si && <Check size={20} className="shrink-0" />}</span>
                  {o.precio > 0 && <span className="cifra">+ {clp(o.precio)}</span>}
                </button>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="anim-subir space-y-4">
          {mods.length > 0 && <ul className="rounded-xl bg-suave p-3">{mods.map((m) => <li key={m.pasoId + m.opcionId} className="flex justify-between gap-3"><span><span className="text-tinta2">{m.titulo}: </span><strong>{m.nombre}</strong></span>{m.precio > 0 && <span className="cifra">+ {clp(m.precio)}</span>}</li>)}</ul>}
          <label className="block">
            <span className="mb-1 block text-lg font-bold">Nota libre <span className="font-normal text-tinta2">(opcional)</span></span>
            <textarea rows={2} maxLength={140} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej. sin cebolla, alergia a los frutos secos" className="w-full rounded-xl border-2 border-linea bg-panel p-3" />
          </label>
          {fijas ? <p className="text-tinta2">Estas opciones valen para los {fijas}. Si alguien lo quiere distinto, agrégalo aparte.</p> : <div className="flex items-center justify-between"><span className="text-lg font-bold">Cantidad</span><Contador etiqueta="Cantidad" valor={cantidad} onMenos={() => setCantidad(Math.max(1, cantidad - 1))} onMas={() => setCantidad(cantidad + 1)} /></div>}
        </div>
      )}
    </Modal>
  )
}
