import { Printer, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { ticketDe } from '../../domain/ticket'
import { minutosDesde } from '../../domain/tiempo'
import { demoraDe, peor, type Demora } from '../../domain/tiempos'
import type { Comanda, EstadoItem, Estacion, ItemComanda } from '../../domain/types'
import { duracion } from '../../lib/formato'
import { useStore } from '../../store'
import { useAhora } from '../../ui/hooks'
import { Boton, Segmentos, Vacio } from '../../ui/kit'
import { Comandas } from './Comandas'

const PENDIENTES: EstadoItem[] = ['pendiente', 'preparando']
const COLOR: Record<Demora, string> = { a_tiempo: 'bg-accion text-accion-tx', naranjo: 'bg-ocupada text-ocupada-tx', rojo: 'bg-atrasada text-atrasada-tx' }

export function Produccion() {
  const { comandas, estaciones } = useStore()
  const ahora = useAhora(10_000)
  const [sel, setSel] = useState('todas')
  const estacion = estaciones.some((e) => e.id === sel) ? sel : 'todas'
  const cola = comandas.flatMap((k) =>
    estaciones.filter((e) => estacion === 'todas' || e.id === estacion).map((e) => ({ k, e, items: k.items.filter((i) => i.estacionId === e.id) })))
  const activas = cola.filter((t) => t.items.some((i) => PENDIENTES.includes(i.estado)))
  const listas = cola.filter((t) => !t.items.some((i) => PENDIENTES.includes(i.estado)) && t.items.some((i) => i.estado === 'listo'))
  const minutos = (k: Comanda) => minutosDesde(k.creadaEn, ahora)
  const contador = (e: Estacion) => {
    const ks = comandas.filter((k) => k.items.some((i) => i.estacionId === e.id && PENDIENTES.includes(i.estado)))
    const d = peor(ks.map((k) => demoraDe(e, minutos(k))))
    return ks.length > 0 && <span className={`cifra rounded-full px-2 ${d === 'a_tiempo' ? 'bg-linea text-tinta' : COLOR[d]}`}>{ks.length}</span>
  }

  return (
    <div className="space-y-4 p-3 sm:p-5">
      <Segmentos
        etiqueta="Estación" className="bg-panel!" valor={estacion} onCambio={setSel}
        opciones={[{ id: 'todas', nombre: 'Todas' }, ...estaciones.map((e) => ({ id: e.id, nombre: <>{e.nombre}{contador(e)}</> }))]}
      />
      {activas.length ? (
        <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {activas.map((t) => <TarjetaComanda key={t.k.id + t.e.id} comanda={t.k} estacion={t.e} items={t.items} minutos={minutos(t.k)} />)}
        </div>
      ) : <Vacio>Todo al día. Las comandas nuevas aparecen aquí solas.</Vacio>}
      {listas.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg">Esperando retiro</h2>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {listas.map(({ k, e, items }) => (
              <li key={k.id + e.id} className="flex items-center gap-2 rounded-xl border-2 border-libre-borde bg-libre p-3 text-libre-tx">
                <span className="min-w-0 flex-1"><strong className="block truncate">{k.destino}</strong><span className="block truncate text-sm">{items.filter((i) => i.estado === 'listo').map((i) => `${i.cantidad} ${i.nombre}`).join(', ')}</span></span>
                <span className={`cifra shrink-0 rounded-full px-2 text-sm font-bold ${demoraDe(e, minutos(k)) === 'a_tiempo' ? '' : COLOR[demoraDe(e, minutos(k))]}`}>{duracion(minutos(k))}</span>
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

function TarjetaComanda({ comanda, estacion, items, minutos }: { comanda: Comanda; estacion: Estacion; items: ItemComanda[]; minutos: number }) {
  const s = useStore()
  const [papel, setPapel] = useState(false)
  const t = ticketDe(comanda, estacion, s.usuarios)
  const vivos = items.filter((i) => PENDIENTES.includes(i.estado))
  const sinEmpezar = vivos.some((i) => i.estado === 'pendiente')
  const demora = demoraDe(estacion, minutos)
  return (
    <article className="ticket min-w-0 rounded-t-2xl bg-panel" aria-label={`${t.area}, ${t.cabecera.clave} ${t.cabecera.valor}`}>
      <header className={`rounded-t-2xl px-4 py-3 ${COLOR[demora]}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="min-w-0 text-lg leading-tight break-words">{t.area}</h2>
          <span className="cifra flex shrink-0 items-center gap-1.5 font-bold">{demora === 'rojo' && <TriangleAlert size={18} aria-label="Atrasada" />}{duracion(minutos)}</span>
        </div>
        <dl className="cifra mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
          <Dato nombre="Sector" valor={t.cabecera.sector} />
          <Dato nombre={t.cabecera.clave.toLowerCase()} valor={t.cabecera.valor} grande />
          {t.comensales.length > 0 && <Dato nombre="Comensales" valor={t.comensales.join(', ')} className="col-span-2" />}
          <Dato nombre="Garzón" valor={t.garzon} />
          <Dato nombre="Hora" valor={t.hora} />
        </dl>
      </header>
      <ul className="divide-y-2 divide-dashed divide-linea px-4">
        {t.platos.map(({ item: i, numero, mods }) => {
          const hecho = i.estado === 'listo' || i.estado === 'entregado'
          return (
            <li key={i.id}>
              <button
                type="button" disabled={i.estado === 'anulado' || i.estado === 'entregado'} aria-pressed={hecho}
                onClick={() => s.marcarItems([i.id], hecho ? 'preparando' : 'listo')}
                className={`flex w-full gap-2 py-3 text-left ${hecho ? 'opacity-45' : ''}`}
              >
                <span className="cifra pt-0.5 text-sm text-tinta2">[{numero}]</span>
                <span className="min-w-0 flex-1 break-words">
                  <span className={`block text-lg leading-tight font-bold ${hecho || i.estado === 'anulado' ? 'line-through' : ''}`}><span className="cifra">{i.cantidad}x</span> {i.nombre} {i.comensal && <span className="text-base font-medium text-tinta2">({i.comensal})</span>}</span>
                  {i.estado === 'anulado' && <strong className="block text-peligro">Anulado: no preparar</strong>}
                  {i.parteDe && <span className="block text-sm text-tinta2">de {i.parteDe}</span>}
                  {mods.map((m, n) => <span key={n} className="block pl-1 font-semibold">› {m}</span>)}
                  {i.nota && <span className="mt-1.5 block rounded-lg bg-suave px-3 py-2"><span className="block text-xs font-extrabold tracking-wide">NOTA</span><span className="block font-bold">{i.nota}</span></span>}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {t.mensaje && <p className="mx-4 rounded-xl border-2 border-tinta p-3"><span className="block text-xs font-extrabold">MENSAJE PARA {t.area}</span><span className="block text-lg leading-snug font-extrabold break-words">{t.mensaje}</span></p>}
      <div className="flex gap-2 p-4">
        <Boton variante="borde" className="px-3!" aria-label="Ver e imprimir comanda" title="Ver e imprimir comanda" onClick={() => setPapel(true)}><Printer size={20} /></Boton>
        {sinEmpezar && <Boton variante="borde" className="flex-1" onClick={() => s.marcarItems(vivos.map((i) => i.id), 'preparando')}>Empezar</Boton>}
        <Boton className="flex-1 px-2!" onClick={() => s.marcarItems(vivos.map((i) => i.id), 'listo')}>Todo listo</Boton>
      </div>
      {papel && <Comandas tickets={[t]} titulo={comanda.destino} onCerrar={() => setPapel(false)} />}
    </article>
  )
}

const Dato = ({ nombre, valor, grande, className = '' }: { nombre: string; valor: string; grande?: boolean; className?: string }) => (
  <div className={`min-w-0 ${className}`}>
    <dt className="text-xs capitalize opacity-80">{nombre}</dt>
    <dd className={`leading-tight font-bold break-words ${grande ? 'text-xl' : ''}`}>{valor}</dd>
  </div>
)
