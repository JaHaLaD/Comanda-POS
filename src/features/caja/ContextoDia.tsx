import { Cloud, CloudRain, Sun, Wind, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { CLIMAS, contextoDe, eventosSugeridos, feriadoDe, pagoDe } from '../../domain/dias'
import type { Clima, Dia } from '../../domain/types'
import { useStore } from '../../store'
import { Boton, Campo, Chip } from '../../ui/kit'

export type Borrador = Omit<Dia, 'usuarioId'>
export const ICONO_CLIMA: Record<Clima, LucideIcon> = { despejado: Sun, nublado: Cloud, lluvia: CloudRain, viento: Wind }

export function useDia(jornada: string) {
  const guardado = useStore((s) => s.dias.find((d) => d.id === jornada))
  return useState<Borrador>(() => { const { usuarioId: _, ...d } = guardado ?? { usuarioId: '', id: jornada, eventos: [] }; return d })
}

export function ContextoDia({ dia, onDia }: { dia: Borrador; onDia: (d: Borrador) => void }) {
  const dias = useStore((s) => s.dias)
  const [otro, setOtro] = useState('')
  const [grados, setGrados] = useState(dia.temperatura === undefined ? '' : String(dia.temperatura))
  const feriado = contextoDe(dia.id, { ...dia, usuarioId: '' }).feriado
  const pago = pagoDe(dia.id)
  const eventos = [...new Set([...dia.eventos, ...eventosSugeridos({ dias })])]
  const marcar = (x: string) => onDia({ ...dia, eventos: dia.eventos.includes(x) ? dia.eventos.filter((e) => e !== x) : [...dia.eventos, x].slice(0, 8) })
  const agregar = () => { const t = otro.trim(); if (!t) return; const ya = eventos.find((x) => x.toLowerCase() === t.toLowerCase()) ?? t; if (!dia.eventos.includes(ya)) marcar(ya); setOtro('') }
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Clima" className="grid grid-cols-2 gap-2">
        {(Object.keys(CLIMAS) as Clima[]).map((c) => {
          const Icono = ICONO_CLIMA[c]
          return <Chip key={c} activo={dia.clima === c} onClick={() => { const { clima, ...d } = dia; onDia(clima === c ? d : { ...d, clima: c }) }} className="flex items-center justify-center gap-2"><Icono size={18} aria-hidden /> {CLIMAS[c]}</Chip>
        })}
      </div>
      <Campo etiqueta="Temperatura en °C (opcional)" value={grados} type="text" inputMode="text" maxLength={3} placeholder="Ej. 18" onChange={(e) => {
        const t = e.target.value.replace(/[^\d-]/g, '')
        setGrados(t)
        const { temperatura: _, ...d } = dia
        onDia(/^-?\d+$/.test(t) ? { ...d, temperatura: Number(t) } : d)
      }} />
      <div>
        <p className="mb-2 text-sm font-semibold">¿Pasó algo especial?</p>
        <div className="flex flex-wrap gap-2">
          <Chip activo={!!feriado} onClick={() => { const { feriado: _, ...d } = dia; const quiere = !feriado; onDia(quiere === !!feriadoDe(dia.id) ? d : { ...d, feriado: quiere }) }}>{feriado && feriado !== 'Feriado' ? `Feriado: ${feriado}` : 'Feriado'}</Chip>
          {eventos.map((x) => <Chip key={x} activo={dia.eventos.includes(x)} onClick={() => marcar(x)}>{x}</Chip>)}
        </div>
        <form className="mt-3 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); agregar() }}>
          <Campo etiqueta="Otro evento" className="flex-1" value={otro} maxLength={40} placeholder="Ej. Feria en la plaza" onChange={(e) => setOtro(e.target.value)} />
          <Boton type="submit" variante="borde" disabled={!otro.trim()}>Agregar</Boton>
        </form>
        {pago && <p className="mt-2 text-sm text-tinta2">{pago}: se anota solo, por la fecha.</p>}
      </div>
    </div>
  )
}
