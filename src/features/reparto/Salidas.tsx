import { Bike, MapPin, Phone, Tag } from 'lucide-react'
import { useState } from 'react'
import { saldoCuenta } from '../../domain/cuenta'
import { direccionMapa, enlaceMapa, faseDe, porCobrar, rendicionDe, repartoDe, vueltoDe } from '../../domain/reparto'
import type { Cuenta, Parada, Salida } from '../../domain/types'
import { clp, hora, plural } from '../../lib/formato'
import { useStore } from '../../store'
import { resultado } from '../../ui/avisos'
import { Boton, CampoNumero, Chip, Interruptor, Modal } from '../../ui/kit'
import { Etiquetas } from './Etiqueta'
import { PREVISTOS } from './FichaPedido'

const COBROS = { efectivo: 'en efectivo', debito: 'con débito', credito: 'con crédito', transferencia: 'por transferencia', habitacion: '', app: '' }
const queCobra = (c: Cuenta) => (saldoCuenta(c) <= 0 ? 'Pagado' : `Cobra ${clp(porCobrar(c, (c.reparto?.previsto ?? 'efectivo') === 'efectivo'))} ${COBROS[c.reparto?.previsto ?? 'efectivo']}`)

export function Despachar({ inicial, onCerrar }: { inicial: string; onCerrar: () => void }) {
  const s = useStore()
  const r = repartoDe(s.config)
  const listos = s.cuentas.filter((c) => c.canal === 'delivery' && faseDe(c, s.comandas) === 'listo')
  const [ids, setIds] = useState([inicial])
  const elegidos = listos.filter((c) => ids.includes(c.id))
  const enCalle = (id: string) => s.salidas.find((x) => !x.rendidaEn && x.repartidorId === id)
  const libres = r.repartidores.filter((x) => !enCalle(x.id) || enCalle(x.id)!.turno)
  const [quien, setQuien] = useState(libres.length === 1 ? libres[0].id : '')
  const soloTurno = r.rinde.turno && !r.rinde.pedido && !r.rinde.salida
  const [turno, setTurno] = useState(soloTurno)
  const previa = enCalle(quien)
  const sugerido = elegidos.reduce((a, c) => a + vueltoDe(c), 0)
  const [cambio, setCambio] = useState<number>()
  const [etiquetas, setEtiquetas] = useState(false)
  const varios = r.rinde.salida || r.rinde.turno
  const alternar = (id: string) => setIds((v) => (v.includes(id) ? v.filter((x) => x !== id) : varios ? [...v, id] : [id]))
  const salir = () => { if (resultado(s.despachar(elegidos.map((c) => c.id), quien, cambio ?? sugerido, turno || !!previa?.turno), `${r.repartidores.find((x) => x.id === quien)?.nombre} salió con ${plural(elegidos.length, 'pedido', 'pedidos')}`)) onCerrar() }
  return (
    <Modal
      titulo="Despachar" onCerrar={onCerrar}
      pie={<Boton tam="lg" className="w-full" disabled={!elegidos.length || !quien} onClick={salir}><Bike /> {!elegidos.length ? 'Elige un pedido' : !quien ? 'Elige quién lo lleva' : `Sale con ${plural(elegidos.length, 'pedido', 'pedidos')}`}</Boton>}
    >
      <div className="space-y-6">
        <section>
          <h3 className="mb-2">¿Qué se lleva?</h3>
          <ul className="space-y-2">
            {listos.map((c) => (
              <li key={c.id}>
                <label className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3 ${ids.includes(c.id) ? 'border-tinta bg-suave' : 'border-linea'}`}>
                  <input type="checkbox" checked={ids.includes(c.id)} onChange={() => alternar(c.id)} className="size-5 shrink-0 accent-(--accion)" />
                  <span className="min-w-0 flex-1"><strong className="block break-words">#{c.folio} {c.cliente?.nombre}</strong><span className="block text-sm break-words text-tinta2">{[c.cliente?.direccion, c.reparto?.sector].filter(Boolean).join(' · ')}</span><span className="cifra block text-sm font-semibold">{queCobra(c)}{vueltoDe(c) > 0 && ` · vuelto ${clp(vueltoDe(c))}`}</span></span>
                </label>
              </li>
            ))}
          </ul>
          {elegidos.length > 0 && <Boton variante="borde" className="mt-2 w-full" onClick={() => setEtiquetas(true)}><Tag size={19} /> {elegidos.length > 1 ? 'Etiquetas' : 'Etiqueta'} para la bolsa</Boton>}
        </section>
        <section>
          <h3 className="mb-2">¿Quién lo lleva?</h3>
          <div className="flex flex-wrap gap-2">
            {r.repartidores.map((x) => { const e = enCalle(x.id); return <Chip key={x.id} disabled={!!e && !e.turno} activo={quien === x.id} onClick={() => setQuien(x.id)}>{x.nombre}{e && !e.turno && ' · en camino'}</Chip> })}
          </div>
          {!r.repartidores.length && <p className="text-tinta2">Agrega repartidores en Configuración → Delivery, retiro y apps.</p>}
          {quien && <p className="mt-2 text-sm text-tinta2">{previa?.turno || turno ? 'Rinde todo al terminar el turno.' : elegidos.length > 1 ? 'Rinde todo junto al volver.' : 'Rinde al volver.'}</p>}
        </section>
        {r.rinde.turno && !soloTurno && !previa && <Interruptor titulo="Rendir al final del turno" detalle="Puede seguir saliendo con más pedidos sin rendir cada vez." activo={turno} onCambio={setTurno} />}
        <CampoNumero etiqueta="Efectivo que lleva para dar vuelto" valor={cambio ?? sugerido} onValor={setCambio} ayuda={sugerido ? `Los clientes necesitan ${clp(sugerido)} de vuelto.` : 'Sale del cajón y lo devuelve al rendir.'} />
      </div>
      {etiquetas && <Etiquetas cuentas={elegidos} onCerrar={() => setEtiquetas(false)} />}
    </Modal>
  )
}

export function Rendir({ salida, onCerrar }: { salida: Salida; onCerrar: () => void }) {
  const s = useStore()
  const r = rendicionDe(salida, s.cuentas)
  const [entregado, setEntregado] = useState(0)
  const paga = r.debe < 0
  const dif = entregado - r.debe
  return (
    <Modal
      titulo={`Rendición de ${salida.repartidor}`} bajada={`Salió a las ${hora(salida.fecha)} con ${plural(salida.paradas.length, 'pedido', 'pedidos')}`} onCerrar={onCerrar}
      pie={<Boton tam="lg" className="w-full" disabled={r.faltan > 0} onClick={() => { if (resultado(s.rendir(salida.id, entregado), 'Rendición guardada')) onCerrar() }}>{r.faltan ? `Falta marcar ${plural(r.faltan, 'pedido', 'pedidos')}` : 'Guardar rendición'}</Boton>}
    >
      <ul className="space-y-3">{salida.paradas.map((p) => <ParadaFila key={p.id} salida={salida} parada={p} />)}</ul>
      <section className="mt-6 rounded-2xl bg-suave p-4">
        <dl className="cifra grid grid-cols-[1fr_auto] gap-y-1">
          <dt>Vuelto que llevaba</dt><dd className="text-right">{clp(salida.cambio)}</dd>
          <dt>Cobró en efectivo</dt><dd className="text-right">{clp(r.efectivo)}</dd>
          <dt>Gana por {plural(r.entregas, 'entrega', 'entregas')}</dt><dd className="text-right">{clp(-r.pago)}</dd>
          <dt className="mt-2 text-lg font-bold">{paga ? 'Págale' : 'Debe entregar'}</dt><dd className="mt-1 text-right text-3xl font-extrabold">{clp(Math.abs(r.debe))}</dd>
        </dl>
      </section>
      {!r.faltan && !paga && (
        <div className="mt-4">
          <CampoNumero etiqueta="Efectivo que entregó" valor={entregado} onValor={setEntregado} />
          <div className="mt-2"><Chip activo={entregado === r.debe} onClick={() => setEntregado(r.debe)}>Justo · {clp(r.debe)}</Chip></div>
          {dif !== 0 && <p role="status" className="cifra mt-3 font-bold text-peligro">{dif < 0 ? `Faltan ${clp(-dif)}` : `Sobran ${clp(dif)}`}. Quedará anotado en el cierre.</p>}
        </div>
      )}
    </Modal>
  )
}

/** Qué pasó con un pedido. Lo usa la caja al rendir y el repartidor en su celular. */
export function ParadaFila({ salida, parada: p, ruta = false }: { salida: Salida; parada: Parada; ruta?: boolean }) {
  const s = useStore()
  const c = s.cuentas.find((x) => x.id === p.id)
  if (!c) return null
  const debe = saldoCuenta(c) > 0
  const metodo = p.metodo ?? c.reparto?.previsto ?? 'efectivo'
  const marcar = (x: Omit<Parada, 'id'>) => s.marcarParada(salida.id, c.id, x)
  const direccion = direccionMapa(c, repartoDe(s.config))
  return (
    <li className="rounded-2xl border-2 border-linea p-3">
      <strong className="block break-words">#{c.folio} {c.cliente?.nombre}</strong>
      <span className="block text-sm break-words text-tinta2">{[c.cliente?.direccion, c.cliente?.referencia].filter(Boolean).join(' · ')}</span>
      <span className="cifra block font-semibold">{debe ? `Cobrar ${clp(porCobrar(c, metodo === 'efectivo'))}` : 'Ya estaba pagado'}{ruta && debe && metodo === 'efectivo' && vueltoDe(c) > 0 && ` · vuelto ${clp(vueltoDe(c))}`}</span>
      {ruta && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <a href={enlaceMapa(direccion)} target="_blank" rel="noreferrer" className="flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-linea font-semibold"><MapPin size={19} /> Mapa</a>
          {c.cliente?.telefono && <a href={`tel:${c.cliente.telefono.replace(/[^\d+]/g, '')}`} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-linea font-semibold"><Phone size={19} /> Llamar</a>}
        </div>
      )}
      <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label={`Resultado de #${c.folio}`}>
        <Boton variante={p.resultado === 'entregado' ? 'primario' : 'borde'} aria-pressed={p.resultado === 'entregado'} className="shrink" onClick={() => marcar({ resultado: 'entregado', metodo })}>Entregado</Boton>
        <Boton variante={p.resultado === 'fallido' ? 'primario' : 'borde'} aria-pressed={p.resultado === 'fallido'} className="shrink" onClick={() => marcar({ resultado: 'fallido' })}>No se pudo</Boton>
      </div>
      {p.resultado === 'entregado' && debe && (
        <div className="mt-3"><p className="mb-2 text-sm font-semibold">¿Cómo le pagaron?</p><div className="flex flex-wrap gap-2">{PREVISTOS.map((k) => <Chip key={k.id} activo={metodo === k.id} onClick={() => marcar({ metodo: k.id })}>{k.nombre}</Chip>)}</div></div>
      )}
      {p.resultado === 'fallido' && <p className="mt-2 text-sm text-tinta2">Vuelve a «Listo»: se puede despachar otra vez o anular.</p>}
    </li>
  )
}
