import { ArrowRightLeft, Ban, ChevronRight, MessageSquareText, Pencil, Send, TicketCheck } from 'lucide-react'
import { useState } from 'react'
import { activos, borradores, desglose, participantes, sumar, totalLinea, unidades, vigentes } from '../../domain/cuenta'
import { alternarFrase, frasesDe, MAX_NOTA, tieneFrase } from '../../domain/notas'
import type { Cuenta, EstadoItem, Estacion, Linea } from '../../domain/types'
import { clp, plural } from '../../lib/formato'
import { usePuede, useStore } from '../../store'
import { pedirAutorizacion } from '../../ui/autorizacion'
import { resultado } from '../../ui/avisos'
import { ir } from '../../ui/hooks'
import { estiloTono, Punto, Puntos } from '../../ui/Tonos'
import { Boton, Chip, Contador, Modal } from '../../ui/kit'

const NOMBRE_ESTADO: Record<EstadoItem, string> = { pendiente: 'En cola', preparando: 'Preparando', listo: 'Listo', entregado: 'Entregado', anulado: 'Anulado' }
const ORDEN: EstadoItem[] = ['pendiente', 'preparando', 'listo', 'entregado']

export function VerPedido({ cuenta, titulo, onCerrar, onEnviado, onComandas }: {
  cuenta: Cuenta; titulo: string; onCerrar: () => void; onEnviado: () => void; onComandas: () => void
}) {
  const s = useStore()
  const puede = usePuede()
  const [accion, setAccion] = useState<{ tipo: 'nota' | 'mover' | 'anular'; linea: Linea } | null>(null)
  const notas = cuenta.notasEstacion ?? {}
  const [verNotas, setVerNotas] = useState(false)
  const lineas = vigentes(cuenta)
  const nuevos = borradores(cuenta)
  const mostrador = cuenta.canal === 'mostrador'
  const total = sumar(lineas)
  const propina = Math.round((total * s.config.propinaPct) / 100)
  const grupos = [{ id: null as string | null, nombre: cuenta.canal === 'mesa' ? 'Todos / Compartido' : 'Productos' }, ...cuenta.comensales]
    .map((c) => ({ ...c, ls: lineas.filter((l) => l.comensalId === c.id) })).filter((g) => g.ls.length)
  const estaciones = new Set(nuevos.flatMap((l) => s.productos.find((p) => p.id === l.productoId)?.componentes.map((c) => c.estacionId) ?? []))
  const conPedido = s.estaciones.filter((e) => estaciones.has(e.id))
  const conNota = conPedido.filter((e) => notas[e.id]?.trim())
  const estadoDe = (l: Linea) => {
    const e = s.comandas.flatMap((k) => k.items).filter((i) => i.lineaId === l.id).map((i) => ORDEN.indexOf(i.estado))
    return e.length ? NOMBRE_ESTADO[ORDEN[Math.max(0, Math.min(...e))]] : 'Enviado'
  }

  return (
    <Modal
      hoja ancho="max-w-2xl" titulo={titulo} bajada={plural(unidades(lineas), 'ítem', 'ítems')} onCerrar={onCerrar}
      pie={
        <div className="space-y-3">
          <dl className="cifra grid grid-cols-[1fr_auto] gap-x-4">
            <dt className="text-tinta2">Consumo</dt><dd className="text-right">{clp(total)}</dd>
            <dt className="text-tinta2">Propina sugerida {s.config.propinaPct}%</dt><dd className="text-right">{clp(propina)}</dd>
            <dt className="text-lg font-bold">Total con propina</dt><dd className="text-right text-lg font-extrabold">{clp(total + propina)}</dd>
          </dl>
          {mostrador ? (
            puede('cobrar') ? <Boton tam="lg" className="min-h-18 w-full text-xl" onClick={() => ir(`cobro/${cuenta.id}/pagar`)}>Cobrar {clp(total)}</Boton>
              : <p className="text-center text-tinta2">Pide a caja que cobre este pedido.</p>
          ) : nuevos.length ? (
            <Boton tam="lg" className="min-h-18 w-full text-xl" onClick={() => { if (resultado(s.enviarComanda(cuenta.id), 'Comanda enviada')) onEnviado() }}><Send /> Enviar Comanda a Cocina</Boton>
          ) : (
            <Boton variante="cuenta" tam="lg" className="w-full" onClick={() => { const pide = cuenta.estado !== 'pidiendo_cuenta'; s.pedirCuenta(cuenta.id, pide); if (pide) ir(`cobro/${cuenta.id}`) }}>
              {cuenta.estado === 'pidiendo_cuenta' ? 'Seguir atendiendo' : 'Pedir la cuenta'}
            </Boton>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {grupos.map((g) => (
          <section key={g.id ?? 'todos'}>
            <h3 className="flex items-center justify-between gap-2 border-b-2 border-tinta pb-1"><span className="flex min-w-0 items-center gap-2">{cuenta.canal === 'mesa' && (g.id ? <Punto cuenta={cuenta} id={g.id} /> : <Puntos cuenta={cuenta} ids={activos(cuenta).map((c) => c.id)} />)}<span className="min-w-0 break-words">{g.nombre}</span></span><span className="cifra">{clp(sumar(g.ls))}</span></h3>
            <ul className="divide-y divide-linea">
              {g.ls.map((l) => {
                const nuevo = l.estado === 'borrador'
                return (
                  <li key={l.id} className="py-3">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold">{!nuevo && <span className="cifra">{l.cantidad} × </span>}{l.nombre}</p>
                        {l.mods.length > 0 && <p className="text-sm text-tinta2">{l.mods.map((m) => m.nombre).join(' · ')}</p>}
                        {l.nota && <p className="text-sm font-semibold">«{l.nota}»</p>}
                        {l.promo && <p className="text-sm text-tinta2">{l.promo.nombre}</p>}
                        {!l.comensalId && l.compartidaEntre && l.compartidaEntre.length < activos(cuenta).length && <p className="text-sm text-tinta2">Entre {participantes(cuenta, l).map((id) => cuenta.comensales.find((c) => c.id === id)?.nombre).join(', ')}</p>}
                        {desglose(l).item > 0 && <p className="text-sm text-tinta2">{l.motivoDescuento ?? 'Descuento'} (−{clp(desglose(l).item)})</p>}
                        {desglose(l).cuenta > 0 && <p className="text-sm text-tinta2">A toda la cuenta · {l.motivoCuenta} (−{clp(desglose(l).cuenta)})</p>}
                      </div>
                      <div className="text-right">
                        <p className="cifra font-bold">{totalLinea(l) < desglose(l).bruto && <s className="mr-1.5 text-sm font-normal text-tinta2">{clp(desglose(l).bruto)}</s>}{clp(totalLinea(l))}</p>
                        {!nuevo && <p className="text-sm font-semibold text-tinta2">{estadoDe(l)}</p>}
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {nuevo && <Contador etiqueta={`Cantidad de ${l.nombre}`} valor={l.cantidad} onMenos={() => s.cambiarCantidad(cuenta.id, l.id, -1)} onMas={() => resultado(s.cambiarCantidad(cuenta.id, l.id, 1))} />}
                      {nuevo && <Boton tam="sm" variante="suave" onClick={() => setAccion({ tipo: 'nota', linea: l })}><Pencil size={16} /> Nota</Boton>}
                      {cuenta.canal === 'mesa' && cuenta.comensales.length > 1 && <Boton tam="sm" variante="suave" onClick={() => setAccion({ tipo: 'mover', linea: l })}><ArrowRightLeft size={16} /> Mover</Boton>}
                      {!nuevo && <Boton tam="sm" variante="peligro" onClick={() => setAccion({ tipo: 'anular', linea: l })}><Ban size={16} /> Anular</Boton>}
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
        {s.comandas.some((k) => k.cuentaId === cuenta.id) && <Boton variante="suave" className="w-full" onClick={onComandas}><TicketCheck size={20} /> Ver o reimprimir comandas</Boton>}
        {!lineas.length && <p className="py-6 text-center text-tinta2">El pedido quedó vacío.</p>}

        {nuevos.length > 0 && (
          <section>
            <Boton variante="borde" className="h-auto w-full py-2" onClick={() => setVerNotas(true)}>
              <MessageSquareText size={20} className="shrink-0" />
              <span className="min-w-0 flex-1 text-left">
                <span className="block">Nota a Estación / Tiempos</span>
                {conNota.map((e) => <span key={e.id} className="block text-sm font-normal break-words text-tinta2">{e.nombre}: {notas[e.id]}</span>)}
              </span>
              <ChevronRight size={20} className="shrink-0" />
            </Boton>
          </section>
        )}
      </div>

      {verNotas && nuevos.length > 0 && <NotasEstacion cuenta={cuenta} estaciones={conPedido} onCerrar={() => setVerNotas(false)} />}
      {accion?.tipo === 'nota' && <NotaLinea linea={accion.linea} onCerrar={() => setAccion(null)} onGuardar={(n) => { s.notaLinea(cuenta.id, accion.linea.id, n); setAccion(null) }} />}
      {accion?.tipo === 'mover' && (
        <Modal titulo={`¿Para quién es ${accion.linea.nombre}?`} onCerrar={() => setAccion(null)} ancho="max-w-md">
          <div className="grid gap-2">
            {[{ id: null as string | null, nombre: 'Todos / Compartido', retirado: false }, ...cuenta.comensales].filter((c) => !c.retirado).map((c) => (
              <Boton key={c.id ?? 'todos'} aria-pressed={c.id === accion.linea.comensalId} {...(c.id && { className: 'tono', style: estiloTono(cuenta, c.id) })} variante={c.id === accion.linea.comensalId ? 'primario' : 'borde'} onClick={() => { resultado(s.moverLinea(cuenta.id, accion.linea.id, c.id)); setAccion(null) }}>{c.nombre}</Boton>
            ))}
          </div>
        </Modal>
      )}
      {accion?.tipo === 'anular' && <Anular cuenta={cuenta} linea={accion.linea} titulo={titulo} onCerrar={() => setAccion(null)} />}
    </Modal>
  )
}

/** Solo las estaciones que recibirán algo de este envío: frases listas primero, texto libre después. */
function NotasEstacion({ cuenta, estaciones, onCerrar }: { cuenta: Cuenta; estaciones: Estacion[]; onCerrar: () => void }) {
  const s = useStore()
  const frases = frasesDe(s.config)
  const queVa = (id: string) => borradores(cuenta).flatMap((l) =>
    s.productos.find((p) => p.id === l.productoId)?.componentes.some((k) => k.estacionId === id) ? [`${l.cantidad} ${l.nombre}`] : []).join(', ')
  return (
    <Modal hoja titulo="Nota a Estación / Tiempos" bajada="Llega con la próxima comanda." onCerrar={onCerrar} pie={<Boton className="w-full" onClick={onCerrar}>Listo</Boton>}>
      <div className="space-y-6">
        {estaciones.map((e) => {
          const nota = cuenta.notasEstacion?.[e.id] ?? ''
          return (
            <section key={e.id} aria-label={e.nombre}>
              <h3 className="text-lg">{e.nombre}</h3>
              <p className="mb-2 text-sm break-words text-tinta2">{queVa(e.id)}</p>
              {frases.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-2">
                  {frases.map((f) => <Chip key={f} className="text-sm" activo={tieneFrase(nota, f)} onClick={() => s.notaEstacion(cuenta.id, e.id, alternarFrase(nota, f))}>{f}</Chip>)}
                </div>
              )}
              <input
                aria-label={`Nota para ${e.nombre}`} value={nota} maxLength={MAX_NOTA} placeholder="O escribe otra nota"
                onChange={(ev) => s.notaEstacion(cuenta.id, e.id, ev.target.value)} className="min-h-12 w-full rounded-xl border-2 border-linea bg-panel px-3"
              />
            </section>
          )
        })}
      </div>
    </Modal>
  )
}

function NotaLinea({ linea, onGuardar, onCerrar }: { linea: Linea; onGuardar: (n: string) => void; onCerrar: () => void }) {
  const [n, setN] = useState(linea.nota ?? '')
  return (
    <Modal titulo={`Nota para ${linea.nombre}`} onCerrar={onCerrar} ancho="max-w-md" pie={<Boton className="w-full" onClick={() => onGuardar(n)}>Guardar nota</Boton>}>
      <textarea autoFocus aria-label="Nota" rows={3} maxLength={140} value={n} onChange={(e) => setN(e.target.value)} placeholder="Ej. sin cebolla" className="w-full rounded-xl border-2 border-linea bg-panel p-3" />
    </Modal>
  )
}

const MOTIVOS = ['Error al pedir', 'Cliente se arrepintió', 'Demora en cocina', 'Plato en mal estado']

function Anular({ cuenta, linea, titulo, onCerrar }: { cuenta: Cuenta; linea: Linea; titulo: string; onCerrar: () => void }) {
  const { anularLinea } = useStore()
  const [n, setN] = useState(linea.cantidad)
  const [motivo, setMotivo] = useState('')
  const seguir = async () => {
    const id = await pedirAutorizacion({
      permiso: 'aut_anular', detalle: `${n} × ${linea.nombre} · ${titulo} · ${motivo}`, monto: Math.round((totalLinea(linea) * n) / linea.cantidad),
    })
    if (id && resultado(anularLinea(cuenta.id, linea.id, n, motivo, id), 'Plato anulado')) onCerrar()
  }
  return (
    <Modal titulo={`Anular ${linea.nombre}`} bajada="Ya fue enviado, así que necesita la aprobación de un encargado." onCerrar={onCerrar} ancho="max-w-md" pie={<Boton className="w-full" disabled={!motivo} onClick={seguir}>Pedir autorización</Boton>}>
      {linea.cantidad > 1 && <div className="mb-4 flex items-center justify-between"><span className="font-semibold">¿Cuántos?</span><Contador etiqueta="Cantidad a anular" valor={n} onMenos={() => setN(Math.max(1, n - 1))} onMas={() => setN(Math.min(linea.cantidad, n + 1))} /></div>}
      <p className="mb-2 font-semibold">Motivo</p>
      <div className="grid grid-cols-2 gap-2">{MOTIVOS.map((m) => <Boton key={m} variante={m === motivo ? 'primario' : 'borde'} className="shrink text-sm" onClick={() => setMotivo(m)}>{m}</Boton>)}</div>
    </Modal>
  )
}
