import { useState } from 'react'
import { minutosDesde } from '../../domain/tiempo'
import type { Comanda, EstadoItem, ItemComanda } from '../../domain/types'
import { duracion, hora } from '../../lib/formato'
import { nombreUsuario, useStore } from '../../store'
import { useAhora } from '../../ui/hooks'
import { Boton, Segmentos, Vacio } from '../../ui/kit'

const PENDIENTES: EstadoItem[] = ['pendiente', 'preparando']

export function Produccion() {
  const { comandas, estaciones } = useStore()
  const ahora = useAhora(10_000)
  const [sel, setSel] = useState('todas')
  const estacion = estaciones.some((e) => e.id === sel) ? sel : 'todas'
  const cola = comandas.flatMap((k) =>
    estaciones.filter((e) => estacion === 'todas' || e.id === estacion).map((e) => ({ k, e, items: k.items.filter((i) => i.estacionId === e.id) })))
  const activas = cola.filter((t) => t.items.some((i) => PENDIENTES.includes(i.estado)))
  const listas = cola.filter((t) => !t.items.some((i) => PENDIENTES.includes(i.estado)) && t.items.some((i) => i.estado === 'listo'))
  const cuantas = (id: string) => comandas.filter((k) => k.items.some((i) => i.estacionId === id && PENDIENTES.includes(i.estado))).length

  return (
    <div className="space-y-4 p-3 sm:p-5">
      <Segmentos
        etiqueta="Estación" className="bg-panel!" valor={estacion} onCambio={setSel}
        opciones={[{ id: 'todas', nombre: 'Todas' }, ...estaciones.map((e) => ({ id: e.id, nombre: <>{e.nombre}{cuantas(e.id) > 0 && <span className="cifra rounded-full bg-ocupada px-2 text-ocupada-tx">{cuantas(e.id)}</span>}</> }))]}
      />
      {activas.length ? (
        <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {activas.map((t) => <Ticket key={t.k.id + t.e.id} comanda={t.k} estacion={t.e} items={t.items} minutos={minutosDesde(t.k.creadaEn, ahora)} />)}
        </div>
      ) : <Vacio>Todo al día. Las comandas nuevas aparecen aquí solas.</Vacio>}
      {listas.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg">Esperando retiro</h2>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {listas.map(({ k, e, items }) => (
              <li key={k.id + e.id} className="flex items-center gap-2 rounded-xl border-2 border-libre-borde bg-libre p-3 text-libre-tx">
                <span className="min-w-0 flex-1"><strong className="block truncate">{k.destino}</strong><span className="block truncate text-sm">{items.filter((i) => i.estado === 'listo').map((i) => `${i.cantidad} ${i.nombre}`).join(', ')}</span></span>
                <EntregarBoton ids={items.filter((i) => i.estado === 'listo').map((i) => i.id)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function EntregarBoton({ ids }: { ids: string[] }) {
  const marcar = useStore((s) => s.marcarItems)
  return <Boton tam="sm" onClick={() => marcar(ids, 'entregado')}>Retirado</Boton>
}

function Ticket({ comanda, estacion, items, minutos }: { comanda: Comanda; estacion: { id: string; nombre: string }; items: ItemComanda[]; minutos: number }) {
  const s = useStore()
  const vivos = items.filter((i) => PENDIENTES.includes(i.estado))
  const sinEmpezar = vivos.some((i) => i.estado === 'pendiente')
  const tarde = minutos >= 15
  return (
    <article className="ticket rounded-t-2xl bg-panel">
      <header className={`rounded-t-2xl px-4 py-3 ${tarde ? 'bg-ocupada text-ocupada-tx' : 'bg-accion text-accion-tx'}`}>
        <div className="flex items-baseline justify-between gap-2"><h2 className="truncate text-xl">{comanda.destino}</h2><span className="cifra font-bold">{duracion(minutos)}</span></div>
        <p className="cifra truncate text-sm">#{comanda.numero} · {estacion.nombre} · {hora(comanda.creadaEn)} · {nombreUsuario(s, comanda.garzonId).split(' ')[0]}</p>
      </header>
      {comanda.notas[estacion.id] && <p className="border-b-2 border-dashed border-linea bg-suave px-4 py-3 text-lg font-extrabold">{comanda.notas[estacion.id]}</p>}
      <ul className="divide-y divide-linea px-4">
        {items.map((i) => {
          const hecho = i.estado === 'listo' || i.estado === 'entregado'
          return (
            <li key={i.id}>
              <button
                type="button" disabled={i.estado === 'anulado' || i.estado === 'entregado'} aria-pressed={hecho}
                onClick={() => s.marcarItems([i.id], hecho ? 'preparando' : 'listo')}
                className={`w-full py-3 text-left ${hecho ? 'opacity-45' : ''}`}
              >
                <span className={`block text-lg leading-tight font-bold ${hecho || i.estado === 'anulado' ? 'line-through' : ''}`}><span className="cifra">{i.cantidad} ×</span> {i.nombre}</span>
                {i.estado === 'anulado' && <strong className="text-peligro">Anulado: no preparar</strong>}
                {i.parteDe && <span className="block text-sm text-tinta2">de {i.parteDe}</span>}
                {i.mods.length > 0 && <span className="block font-semibold">{i.mods.join(' · ')}</span>}
                {i.nota && <span className="block font-bold">«{i.nota}»</span>}
                {i.comensal && <span className="block text-sm text-tinta2">{i.comensal}</span>}
              </button>
            </li>
          )
        })}
      </ul>
      <div className="flex gap-2 p-4 pt-2">
        {sinEmpezar && <Boton variante="borde" className="flex-1" onClick={() => s.marcarItems(vivos.map((i) => i.id), 'preparando')}>Empezar</Boton>}
        <Boton className="flex-1" onClick={() => s.marcarItems(vivos.map((i) => i.id), 'listo')}>Todo listo</Boton>
      </div>
    </article>
  )
}
