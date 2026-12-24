import { CalendarPlus, Phone } from 'lucide-react'
import { useState } from 'react'
import { fechaLocal } from '../../domain/tiempo'
import type { Reserva } from '../../domain/types'
import { hora, plural } from '../../lib/formato'
import { useStore } from '../../store'
import { confirmar, resultado } from '../../ui/avisos'
import { useAhora } from '../../ui/hooks'
import { Boton, Campo, Chip, Contador, Modal, Pagina, Panel, Vacio } from '../../ui/kit'

const NOMBRE_ESTADO: Record<Reserva['estado'], string> = { pendiente: 'Pendiente', sentada: 'Sentada', cancelada: 'Cancelada', no_llego: 'No llegó' }

export function Reservas() {
  const s = useStore()
  const ahora = useAhora()
  const [editar, setEditar] = useState<Reserva | 'nueva' | null>(null)
  const nombreMesas = (r: Reserva) => r.mesaIds.map((id) => s.mesas.find((m) => m.id === id)?.nombre ?? 'Mesa eliminada').join(', ')
  const desde = new Date(ahora.getTime() - 12 * 3600_000).toISOString()
  const dias = new Map<string, Reserva[]>()
  for (const r of [...s.reservas].filter((r) => r.fechaHora > desde).sort((a, b) => a.fechaHora.localeCompare(b.fechaHora))) {
    const d = fechaLocal(new Date(r.fechaHora))
    dias.set(d, [...(dias.get(d) ?? []), r])
  }
  const hoy = fechaLocal(ahora)
  return (
    <Pagina
      titulo="Reservas" bajada={`Las mesas se bloquean en morado ${s.config.reservaAntelacionMin} min antes y se liberan solas si no llegan en ${s.config.reservaToleranciaMin} min.`}
      accion={<Boton tam="lg" onClick={() => setEditar('nueva')}><CalendarPlus /> Nueva reserva</Boton>}
    >
      {!dias.size && <Vacio>No hay reservas próximas.</Vacio>}
      {[...dias].map(([d, rs]) => (
        <Panel key={d} titulo={d === hoy ? 'Hoy' : new Date(`${d}T12:00`).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })}>
          <ul className="divide-y divide-linea">
            {rs.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <span className="cifra w-16 text-2xl font-extrabold">{hora(r.fechaHora)}</span>
                <span className="min-w-40 flex-1"><strong className="text-lg">{r.nombre}</strong><span className="block text-sm text-tinta2">{plural(r.personas, 'persona', 'personas')} · {nombreMesas(r)}{r.nota && ` · ${r.nota}`}</span></span>
                {r.estado === 'pendiente' ? (
                  <span className="flex gap-2">
                    <a href={`tel:${r.telefono.replace(/\s/g, '')}`} aria-label={`Llamar a ${r.nombre}`} className="grid size-12 place-items-center rounded-xl bg-suave"><Phone size={20} /></a>
                    <Boton variante="borde" onClick={() => setEditar(r)}>Editar</Boton>
                    <Boton variante="peligro" onClick={async () => { if (await confirmar({ titulo: `¿Cancelar la reserva de ${r.nombre}?`, accion: 'Cancelar reserva', peligro: true })) s.estadoReserva(r.id, 'cancelada') }}>Cancelar</Boton>
                  </span>
                ) : <span className="font-semibold text-tinta2">{NOMBRE_ESTADO[r.estado]}</span>}
              </li>
            ))}
          </ul>
        </Panel>
      ))}
      {editar && <Ficha reserva={editar === 'nueva' ? undefined : editar} onCerrar={() => setEditar(null)} />}
    </Pagina>
  )
}

function Ficha({ reserva, onCerrar }: { reserva?: Reserva; onCerrar: () => void }) {
  const { zonas, mesas, guardarReserva } = useStore()
  const inicial = reserva ? new Date(reserva.fechaHora) : new Date(Math.ceil((Date.now() + 3600_000) / 900_000) * 900_000)
  const [r, setR] = useState({
    nombre: reserva?.nombre ?? '', telefono: reserva?.telefono ?? '', personas: reserva?.personas ?? 2, nota: reserva?.nota ?? '', mesaIds: reserva?.mesaIds ?? ([] as string[]),
    dia: fechaLocal(inicial), hora: `${String(inicial.getHours()).padStart(2, '0')}:${String(inicial.getMinutes()).padStart(2, '0')}`,
  })
  const cupos = mesas.filter((m) => r.mesaIds.includes(m.id)).reduce((a, m) => a + m.capacidad, 0)
  const guardar = () => {
    const fecha = new Date(`${r.dia}T${r.hora}`)
    const fechaHora = Number.isNaN(fecha.getTime()) ? '' : fecha.toISOString()
    if (resultado(guardarReserva({ id: reserva?.id, nombre: r.nombre.trim(), telefono: r.telefono.trim(), personas: r.personas, nota: r.nota.trim() || undefined, mesaIds: r.mesaIds, fechaHora }), 'Reserva guardada')) onCerrar()
  }
  return (
    <Modal titulo={reserva ? 'Editar reserva' : 'Nueva reserva'} onCerrar={onCerrar} pie={<Boton tam="lg" className="w-full" onClick={guardar}>Guardar reserva</Boton>}>
      <div className="space-y-4">
        <Campo etiqueta="Nombre" value={r.nombre} onChange={(e) => setR({ ...r, nombre: e.target.value })} />
        <Campo etiqueta="Teléfono" type="tel" placeholder="+56 9 1234 5678" value={r.telefono} onChange={(e) => setR({ ...r, telefono: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Día" type="date" value={r.dia} onChange={(e) => setR({ ...r, dia: e.target.value })} />
          <Campo etiqueta="Hora" type="time" value={r.hora} onChange={(e) => setR({ ...r, hora: e.target.value })} />
        </div>
        <div className="flex items-center justify-between"><span className="font-semibold">Personas</span><Contador etiqueta="Personas" valor={r.personas} onMenos={() => setR({ ...r, personas: Math.max(1, r.personas - 1) })} onMas={() => setR({ ...r, personas: r.personas + 1 })} /></div>
        <div>
          <p className="font-semibold">Mesas</p>
          <p className={`mb-2 text-sm ${r.mesaIds.length && cupos < r.personas ? 'font-semibold text-peligro' : 'text-tinta2'}`}>{r.mesaIds.length ? `${plural(cupos, 'puesto', 'puestos')} para ${r.personas}` : 'Elige una o más'}</p>
          {zonas.map((z) => (
            <div key={z.id} className="mb-3"><p className="mb-1 text-sm text-tinta2">{z.nombre}</p>
              <div className="flex flex-wrap gap-2">{mesas.filter((m) => m.zonaId === z.id).map((m) => <Chip key={m.id} activo={r.mesaIds.includes(m.id)} onClick={() => setR({ ...r, mesaIds: r.mesaIds.includes(m.id) ? r.mesaIds.filter((x) => x !== m.id) : [...r.mesaIds, m.id] })}>{m.nombre} <span className="cifra text-sm font-normal opacity-70">{m.capacidad}</span></Chip>)}</div>
            </div>
          ))}
        </div>
        <Campo etiqueta="Nota (opcional)" value={r.nota} onChange={(e) => setR({ ...r, nota: e.target.value })} placeholder="Ej. cumpleaños, silla de bebé" />
      </div>
    </Modal>
  )
}
