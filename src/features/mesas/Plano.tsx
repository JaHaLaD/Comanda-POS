import { Check, Link2, Lock, Pencil, Plus, Split, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { abierta, grupoDe } from '../../domain/mesas'
import type { Mesa, Zona } from '../../domain/types'
import { clp, duracion, hora } from '../../lib/formato'
import { useStore } from '../../store'
import { pedirAutorizacion } from '../../ui/autorizacion'
import { confirmar, resultado } from '../../ui/avisos'
import { Boton, Campo, Contador, Lista, Modal, Segmentos } from '../../ui/kit'
import { ESTILO_ESTADO, type MesaViva } from './useSalon'

const medidas = (m: Mesa) => ({ w: m.forma === 'barra' ? 15 : m.capacidad >= 6 ? 20 : 17, h: 23 })

/** Primer hueco del plano donde cabe una mesa sin tapar otra. */
function lugarLibre(mesas: Mesa[]): { x: number; y: number } {
  for (let y = 4; y <= 76; y += 4)
    for (let x = 2; x <= 82; x += 4)
      if (mesas.every((m) => x + 18 <= m.x || m.x + medidas(m).w + 1 <= x || y + 24 <= m.y || m.y + 24 <= y)) return { x, y }
  return { x: 40, y: 38 }
}

export function Plano({ zona, salon, onTocar }: { zona: Zona; salon: MesaViva[]; onTocar: (m: MesaViva) => void }) {
  const s = useStore()
  const editando = !!s.edicionPlano
  const mesas = s.mesas.filter((m) => m.zonaId === zona.id)
  const lienzo = useRef<HTMLDivElement>(null)
  const [arrastre, setArrastre] = useState<{ id: string; x: number; y: number; dx: number; dy: number; movido: boolean } | null>(null)
  const [marcadas, setMarcadas] = useState<string[]>([])
  const [ficha, setFicha] = useState<Partial<Mesa> | null>(null)
  const [zonas, setZonas] = useState(false)
  // La autorización vale mientras se está en el plano.
  const { cerrarEdicionPlano } = s
  useEffect(() => cerrarEdicionPlano, [cerrarEdicionPlano])
  const elegidas = marcadas.filter((id) => mesas.some((m) => m.id === id))
  const una = elegidas.length === 1 ? mesas.find((m) => m.id === elegidas[0]) : undefined
  const unida = elegidas.some((id) => grupoDe(mesas.find((m) => m.id === id)!, s.mesas).length > 1)

  const empezarEdicion = async () => {
    const id = await pedirAutorizacion({ permiso: 'aut_editar_plano', detalle: `Modificar la distribución de ${zona.nombre}` })
    if (id) resultado(s.abrirEdicionPlano(id))
  }
  const punto = (e: PointerEvent) => {
    const r = lienzo.current!.getBoundingClientRect()
    return { px: ((e.clientX - r.left) / r.width) * 100, py: ((e.clientY - r.top) / r.height) * 100 }
  }
  const bajar = (e: PointerEvent<HTMLButtonElement>, m: Mesa) => {
    if (!editando) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const { px, py } = punto(e)
    setArrastre({ id: m.id, x: m.x, y: m.y, dx: px - m.x, dy: py - m.y, movido: false })
  }
  const mover = (e: PointerEvent, m: Mesa) => {
    if (arrastre?.id !== m.id) return
    const { px, py } = punto(e)
    const { w, h } = medidas(m)
    const x = Math.min(100 - w, Math.max(0, px - arrastre.dx))
    const y = Math.min(100 - h, Math.max(0, py - arrastre.dy))
    if (arrastre.movido || Math.abs(x - m.x) + Math.abs(y - m.y) > 1.2) setArrastre({ ...arrastre, x, y, movido: true })
  }
  const soltar = () => {
    if (arrastre?.movido) s.moverMesa(arrastre.id, Math.round(arrastre.x), Math.round(arrastre.y))
    else if (arrastre) alternar(arrastre.id)
    setArrastre(null)
  }
  const alternar = (id: string) => setMarcadas((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]))
  const pos = (m: Mesa) => (arrastre?.id === m.id ? arrastre : m)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {editando ? (
          <>
            <p className="w-full text-sm text-tinta2">Arrastra para mover. Toca una o más mesas para elegirlas.</p>
            <Boton variante="borde" onClick={() => setFicha({ zonaId: zona.id, capacidad: 4, mesas: 1, forma: 'cuadrada', nombre: '', ...lugarLibre(mesas) })}><Plus size={20} /> Agregar mesa</Boton>
            <Boton variante="borde" disabled={elegidas.length < 2} onClick={() => resultado(s.unirMesas(elegidas), 'Mesas unidas') && setMarcadas([])}><Link2 size={20} /> Unir{elegidas.length > 1 && ` (${elegidas.length})`}</Boton>
            <Boton variante="borde" disabled={!unida} onClick={() => { elegidas.forEach((id) => s.dividirMesas(id)); setMarcadas([]); resultado(undefined, 'Mesas divididas') }}><Split size={20} /> Dividir</Boton>
            <Boton variante="borde" disabled={!una} onClick={() => una && setFicha(una)}><Pencil size={20} /> Editar</Boton>
            <Boton
              variante="borde" disabled={!una}
              onClick={async () => { if (una && await confirmar({ titulo: `¿Quitar ${una.nombre}?`, accion: 'Quitar mesa', peligro: true })) resultado(s.eliminarMesa(una.id), 'Mesa quitada') && setMarcadas([]) }}
            >
              <Trash2 size={20} /> Quitar
            </Boton>
            <Boton variante="borde" onClick={() => setZonas(true)}>Zonas</Boton>
            <Boton className="sm:ml-auto" onClick={() => { s.cerrarEdicionPlano(); setMarcadas([]) }}><Check size={20} /> Terminar edición</Boton>
          </>
        ) : <Boton variante="borde" className="ml-auto" onClick={empezarEdicion}><Lock size={18} /> Editar plano</Boton>}
      </div>
      <div className="overflow-x-auto rounded-2xl bg-panel">
        <div
          ref={lienzo}
          className={`relative aspect-[16/10] w-full min-w-[660px] ${editando ? 'bg-[radial-gradient(var(--linea)_1.5px,transparent_1.5px)] bg-size-[24px_24px]' : ''}`}
        >
          <svg className="absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            {mesas.filter((m) => m.unidaA).map((m) => {
              const p = mesas.find((x) => x.id === m.unidaA)
              if (!p) return null
              const [a, b] = [pos(m), pos(p)]
              const [ma, mb] = [medidas(m), medidas(p)]
              return <line key={m.id} x1={a.x + ma.w / 2} y1={a.y + ma.h / 2} x2={b.x + mb.w / 2} y2={b.y + mb.h / 2} stroke="var(--tinta)" strokeWidth="10" vectorEffect="non-scaling-stroke" />
            })}
            {s.cuentas.filter(abierta).flatMap((c) => (c.prestamos ?? []).map((k) => {
              const [m, p] = [mesas.find((x) => x.id === k.mesaId), mesas.find((x) => x.id === c.mesaId)]
              if (!m || !p) return null
              const [a, b, ma, mb] = [pos(m), pos(p), medidas(m), medidas(p)]
              return <line key={k.id} x1={a.x + ma.w / 2} y1={a.y + ma.h / 2} x2={b.x + mb.w / 2} y2={b.y + mb.h / 2} stroke="var(--ocupada)" strokeWidth="8" strokeDasharray="12 7" vectorEffect="non-scaling-stroke" />
            }))}
          </svg>
          {mesas.map((m) => {
            const viva = salon.find((v) => v.mesa.id === (m.unidaA ?? m.id))
            if (!viva) return null
            const { w, h } = medidas(m)
            const p = pos(m)
            const marcada = elegidas.includes(m.id)
            const e = ESTILO_ESTADO[viva.estado]
            return (
              <button
                key={m.id} type="button" aria-pressed={editando ? marcada : undefined}
                aria-label={`${m.nombre}, ${viva.prestadaA ? `unida a ${viva.prestadaA.nombre}` : e.nombre}`}
                onPointerDown={(ev) => bajar(ev, m)} onPointerMove={(ev) => mover(ev, m)} onPointerUp={soltar} onPointerCancel={() => setArrastre(null)}
                onClick={(ev) => { if (!editando) onTocar(viva); else if (ev.detail === 0) alternar(m.id) }}
                style={{ left: `${p.x}%`, top: `${p.y}%`, width: `${w}%`, height: `${h}%` }}
                className={`absolute flex flex-col items-center justify-center overflow-hidden px-2 text-center leading-tight ${viva.prestadaA ? 'border-2 border-dashed border-ocupada bg-panel' : e.clase} ${m.forma === 'redonda' ? 'rounded-[45%]' : m.forma === 'barra' ? 'rounded-t-[40%] rounded-b-xl' : 'rounded-2xl'} ${editando ? 'touch-none cursor-grab' : 'active:scale-95'} ${marcada ? 'outline-4 outline-offset-2 outline-tinta' : ''} ${viva.alerta && !editando ? 'anim-latir' : ''} ${arrastre?.id === m.id ? 'z-10 shadow-2xl' : ''}`}
              >
                <span className="text-base font-extrabold sm:text-lg">{m.nombre}</span>
                <span className="text-xs font-bold sm:text-sm">{m.unidaA || viva.prestadaA ? 'Unida' : e.nombre}</span>
                {!m.unidaA && viva.cuenta && <span className="cifra text-sm font-bold">{clp(viva.total)}</span>}
                {!m.unidaA && viva.alerta && <span className="text-xs font-bold">{duracion(viva.sinPedir)} sin pedir</span>}
                {!m.unidaA && !viva.cuenta && viva.reserva && <span className="cifra text-xs font-semibold">{hora(viva.reserva.fechaHora)} {viva.reserva.nombre.split(' ')[0]}</span>}
                {viva.estado === 'libre' && !viva.prestadaA && <span className="text-xs">{m.unidaA ? m.capacidad : viva.grupo.length > 1 ? m.capacidad : viva.capacidad} pers.</span>}
              </button>
            )
          })}
        </div>
      </div>
      {ficha && <FichaMesa mesa={ficha} onCerrar={() => setFicha(null)} />}
      {zonas && <Zonas onCerrar={() => setZonas(false)} />}
    </div>
  )
}

function FichaMesa({ mesa, onCerrar }: { mesa: Partial<Mesa>; onCerrar: () => void }) {
  const { zonas, guardarMesa } = useStore()
  const [m, setM] = useState({ x: 40, y: 38, nombre: '', zonaId: zonas[0].id, capacidad: 4, forma: 'cuadrada' as Mesa['forma'], ...mesa })
  return (
    <Modal
      titulo={mesa.id ? `Editar ${mesa.nombre}` : 'Agregar mesa'} onCerrar={onCerrar}
      pie={<Boton className="w-full" onClick={() => { const { unidaA: _u, unionTemporal: _t, ...datos } = m; if (resultado(guardarMesa(datos), 'Mesa guardada')) onCerrar() }}>Guardar mesa</Boton>}
    >
      <div className="space-y-4">
        <Campo etiqueta="Nombre" placeholder="Mesa 17" value={m.nombre} onChange={(e) => setM({ ...m, nombre: e.target.value })} />
        <Lista etiqueta="Zona" value={m.zonaId} disabled={!!mesa.unidaA} onChange={(e) => setM({ ...m, zonaId: e.target.value })}>{zonas.map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}</Lista>
        <Segmentos etiqueta="Forma" valor={m.forma} onCambio={(forma) => setM({ ...m, forma })} opciones={[{ id: 'cuadrada', nombre: 'Rectangular' }, { id: 'redonda', nombre: 'Redonda' }, { id: 'barra', nombre: 'Puesto de barra' }]} />
        <div className="flex items-center justify-between gap-3"><span><span className="block font-semibold">Sillas</span><span className="block text-sm text-tinta2">Cuántas personas se sientan.</span></span><Contador etiqueta="Sillas" valor={m.capacidad} onMenos={() => setM({ ...m, capacidad: Math.max(1, m.capacidad - 1) })} onMas={() => setM({ ...m, capacidad: m.capacidad + 1 })} /></div>
        {m.forma !== 'barra' && (
          <div className="flex items-center justify-between gap-3"><span><span className="block font-semibold">Mesas que la forman</span><span className="block text-sm text-tinta2">Con más de una, puede prestar solo una parte a la mesa vecina.</span></span><Contador etiqueta="Mesas que la forman" valor={m.mesas ?? 1} onMenos={() => setM({ ...m, mesas: Math.max(1, (m.mesas ?? 1) - 1) })} onMas={() => setM({ ...m, mesas: Math.min(20, (m.mesas ?? 1) + 1) })} /></div>
        )}
      </div>
    </Modal>
  )
}

function Zonas({ onCerrar }: { onCerrar: () => void }) {
  const { zonas, guardarZona, eliminarZona } = useStore()
  const [nueva, setNueva] = useState('')
  return (
    <Modal titulo="Zonas del local" onCerrar={onCerrar}>
      <div className="space-y-2">
        {zonas.map((z) => (
          <div key={z.id} className="flex items-end gap-2">
            <Campo etiqueta="Nombre" className="flex-1" defaultValue={z.nombre} onBlur={(e) => { if (e.target.value !== z.nombre) resultado(guardarZona(z.id, e.target.value), 'Zona actualizada') }} />
            <Boton variante="peligro" onClick={() => resultado(eliminarZona(z.id), 'Zona eliminada')} aria-label={`Eliminar ${z.nombre}`}><Trash2 size={20} /></Boton>
          </div>
        ))}
        <div className="flex items-end gap-2 border-t border-linea pt-4">
          <Campo etiqueta="Nueva zona" className="flex-1" value={nueva} placeholder="Segundo piso" onChange={(e) => setNueva(e.target.value)} />
          <Boton onClick={() => resultado(guardarZona(undefined, nueva), 'Zona agregada') && setNueva('')}>Agregar</Boton>
        </div>
      </div>
    </Modal>
  )
}
