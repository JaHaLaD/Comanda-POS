import { BellRing, Clock, Copy, LayoutGrid, Link2, Map, Users } from 'lucide-react'
import { useState } from 'react'
import { activos, totalCuenta } from '../../domain/cuenta'
import { clp, duracion, hora, plural } from '../../lib/formato'
import { nombreUsuario, usePuede, useStore } from '../../store'
import { resultado } from '../../ui/avisos'
import { ir } from '../../ui/hooks'
import { Boton, Modal, Segmentos, Vacio } from '../../ui/kit'
import { AbrirMesa } from './AbrirMesa'
import { Plano } from './Plano'
import { ESTILO_ESTADO, useSalon, type MesaViva } from './useSalon'

export function Mesas() {
  const { zonas, config, vistaMesas, usuarioId, elegirVista, abrirMesa } = useStore()
  const puede = usePuede()
  const salon = useSalon()
  const [zona, setZona] = useState('todas')
  const [abrir, setAbrir] = useState<MesaViva | null>(null)
  const [reservada, setReservada] = useState<MesaViva | null>(null)
  const [doble, setDoble] = useState<MesaViva | null>(null)
  const vista = vistaMesas[usuarioId!] ?? 'cuadricula'
  const zonaPlano = zonas.find((z) => z.id === zona) ?? zonas[0]

  const abrirLibre = (m: MesaViva) => {
    if (config.apertura === 'comensales') return setAbrir(m)
    const r = abrirMesa(m.mesa.id, ['Comensal 1'])
    if ('error' in r) resultado(r.error)
    else ir(`cuenta/${r.id}`)
  }
  const tocar = (m: MesaViva) => {
    if (m.prestadaA) ir(`cuenta/${m.prestadaA.cuenta.id}`)
    else if (m.abiertas.length > 1) setDoble(m)
    else if (m.cuenta) ir(`${m.estado === 'cuenta' && puede('cobrar') ? 'cobro' : 'cuenta'}/${m.cuenta.id}`)
    else if (m.reserva) setReservada(m)
    else abrirLibre(m)
  }
  const cuantas = (e: MesaViva['estado']) => salon.filter((m) => m.estado === e && !m.prestadaA).length

  return (
    <div className="space-y-4 p-3 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <Segmentos
          etiqueta="Vista de mesas" valor={vista} onCambio={elegirVista} className="w-full sm:w-72 bg-panel!"
          opciones={[{ id: 'cuadricula', nombre: <><LayoutGrid size={18} /> Tarjetas</> }, { id: 'plano', nombre: <><Map size={18} /> Plano</> }]}
        />
        <Segmentos
          etiqueta="Zona" valor={vista === 'plano' ? (zonaPlano?.id ?? '') : zona} onCambio={setZona} className="w-full sm:w-auto bg-panel!"
          opciones={[...(vista === 'plano' ? [] : [{ id: 'todas', nombre: 'Todas' }]), ...zonas.map((z) => ({ id: z.id, nombre: z.nombre }))]}
        />
        <p className="cifra flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-tinta2 sm:ml-auto">
          {(['libre', 'ocupada', 'cuenta', 'reservada'] as const).map((e) => (
            <span key={e} className="flex items-center gap-1.5"><span className={`size-3.5 rounded ${ESTILO_ESTADO[e].clase}`} />{ESTILO_ESTADO[e].nombre} {cuantas(e)}</span>
          ))}
        </p>
      </div>

      {vista === 'plano' && zonaPlano ? (
        <Plano zona={zonaPlano} salon={salon.filter((m) => m.mesa.zonaId === zonaPlano.id)} onTocar={tocar} />
      ) : (
        zonas.filter((z) => zona === 'todas' || z.id === zona || !zonas.some((x) => x.id === zona)).map((z) => {
          const lista = salon.filter((m) => m.mesa.zonaId === z.id)
          return (
            <section key={z.id}>
              <h2 className="mb-2 text-lg">{z.nombre}</h2>
              {lista.length ? (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">{lista.map((m) => <Tarjeta key={m.mesa.id} m={m} onClick={() => tocar(m)} />)}</div>
              ) : <Vacio>Esta zona no tiene mesas. Agrégalas desde el Plano.</Vacio>}
            </section>
          )
        })
      )}

      {abrir && <AbrirMesa m={abrir} onCerrar={() => setAbrir(null)} />}
      {doble && <MesaDoble m={doble} onCerrar={() => setDoble(null)} />}
      {reservada?.reserva && <MesaReservada m={reservada} onCerrar={() => setReservada(null)} />}
    </div>
  )
}

function Tarjeta({ m, onClick }: { m: MesaViva; onClick: () => void }) {
  const estado = useStore()
  if (m.prestadaA)
    return (
      <button type="button" onClick={onClick} className="flex min-h-40 flex-col rounded-2xl border-2 border-dashed border-ocupada bg-panel p-3.5 text-left transition active:scale-[.98]">
        <span className="text-xl leading-tight font-extrabold [font-stretch:110%]">{m.nombre}</span>
        <span className="mt-auto flex items-center gap-1.5 font-bold"><Link2 size={18} className="shrink-0" /> Unida a {m.prestadaA.nombre}</span>
      </button>
    )
  const e = ESTILO_ESTADO[m.estado]
  const gente = m.cuenta ? activos(m.cuenta) : []
  return (
    <button type="button" onClick={onClick} className={`flex min-h-40 flex-col rounded-2xl p-3.5 text-left transition active:scale-[.98] ${e.clase} ${m.alerta ? 'anim-latir' : ''}`}>
      <span className="flex w-full items-start justify-between gap-2">
        <span className="text-xl leading-tight font-extrabold [font-stretch:110%]">{m.nombre}</span>
        <span className="cifra flex items-center gap-1 text-sm font-bold"><Users size={16} />{m.cuenta ? `${gente.length}/` : ''}{m.capacidad}</span>
      </span>
      <span className="font-bold">{e.nombre}</span>
      {m.uniones.map((x) => <span key={x} className="flex items-center gap-1 text-sm font-semibold"><Link2 size={15} className="shrink-0" /> {x}</span>)}
      {m.cuenta && (
        <>
          <span className="mt-1 line-clamp-2 text-sm leading-snug">{gente.map((c) => c.nombre).join(', ')}</span>
          <span className="mt-auto flex w-full flex-wrap items-end justify-between gap-x-2 pt-2">
            <span className="cifra text-xl font-extrabold">{clp(m.total)}</span>
            <span className="text-xs font-semibold">{nombreUsuario(estado, m.cuenta.garzonId).split(' ')[0]}</span>
          </span>
          {m.abiertas.length > 1 && <Aviso><Copy size={16} /> {m.abiertas.length} cuentas abiertas</Aviso>}
          {m.listos > 0 && <Aviso><BellRing size={16} /> {plural(m.listos, 'listo', 'listos')} para servir</Aviso>}
          {m.alerta && <Aviso><Clock size={16} /> {duracion(m.sinPedir)} sin pedir</Aviso>}
        </>
      )}
      {m.reserva && !m.cuenta && (
        <span className="mt-auto pt-2">
          <span className="block leading-tight font-bold">{m.reserva.nombre}</span>
          <span className="cifra text-sm">{hora(m.reserva.fechaHora)} · {plural(m.reserva.personas, 'persona', 'personas')}</span>
        </span>
      )}
      {m.estado === 'libre' && <span className="mt-auto text-sm font-semibold">Toca para abrir</span>}
    </button>
  )
}
const Aviso = ({ children }: { children: React.ReactNode }) => (
  <span className="mt-2 flex w-full items-center gap-1.5 rounded-lg bg-black/80 px-2 py-1.5 text-sm font-bold text-white">{children}</span>
)

function MesaDoble({ m, onCerrar }: { m: MesaViva; onCerrar: () => void }) {
  const estado = useStore()
  return (
    <Modal titulo={`${m.nombre}: ${m.abiertas.length} cuentas`} onCerrar={onCerrar} ancho="max-w-md" bajada="Se abrió en dos equipos a la vez, o llegó un pedido después de cerrarla.">
      <ul className="space-y-2">
        {m.abiertas.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => ir(`cuenta/${c.id}`)} className="flex min-h-14 w-full items-center gap-3 rounded-xl bg-suave px-3 py-2 text-left">
              <span className="min-w-0 flex-1"><strong className="block break-words">{activos(c).map((x) => x.nombre).join(', ')}</strong><span className="text-sm text-tinta2">{hora(c.abiertaEn)} · {nombreUsuario(estado, c.garzonId)}</span></span>
              <span className="cifra font-bold">{clp(totalCuenta(c))}</span>
            </button>
          </li>
        ))}
      </ul>
      <Boton className="mt-4 w-full" onClick={() => { estado.juntarCuentas(m.mesa.id); onCerrar() }}>Son la misma mesa: juntarlas</Boton>
      <p className="mt-2 text-sm text-tinta2">Los comensales, consumos y pagos quedan en una sola cuenta.</p>
    </Modal>
  )
}

function MesaReservada({ m, onCerrar }: { m: MesaViva; onCerrar: () => void }) {
  const { abrirMesa, estadoReserva } = useStore()
  const r = m.reserva!
  const sentar = () => {
    const x = abrirMesa(m.mesa.id, Array.from({ length: r.personas }, (_, i) => (i ? `Comensal ${i + 1}` : r.nombre.split(' ')[0])), r.id)
    if ('error' in x) resultado(x.error)
    else ir(`cuenta/${x.id}`)
  }
  return (
    <Modal titulo={`${m.nombre} · Reservada`} onCerrar={onCerrar} ancho="max-w-md">
      <p className="text-2xl font-bold">{r.nombre}</p>
      <p className="cifra text-lg">{hora(r.fechaHora)} · {plural(r.personas, 'persona', 'personas')}</p>
      <a className="cifra underline" href={`tel:${r.telefono.replace(/\s/g, '')}`}>{r.telefono}</a>
      {r.nota && <p className="mt-3 rounded-xl bg-suave p-3">{r.nota}</p>}
      <div className="mt-5 grid gap-2">
        <Boton tam="lg" onClick={sentar}>Llegaron: abrir mesa</Boton>
        <Boton variante="borde" onClick={() => { estadoReserva(r.id, 'no_llego'); onCerrar() }}>No llegaron: liberar mesa</Boton>
      </div>
    </Modal>
  )
}
