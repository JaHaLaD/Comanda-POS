import { ChevronRight, MessageSquareText, Send, TicketCheck } from 'lucide-react'
import { useState } from 'react'
import { activos, borradores, sumar, totalLinea, unidades, vigentes } from '../../domain/cuenta'
import { alternarFrase, frasesDe, MAX_NOTA, tieneFrase } from '../../domain/notas'
import type { Cuenta, Estacion, Linea } from '../../domain/types'
import { clp, plural } from '../../lib/formato'
import { usePuede, useStore } from '../../store'
import { pedirAutorizacion } from '../../ui/autorizacion'
import { resultado } from '../../ui/avisos'
import { ir } from '../../ui/hooks'
import { estiloTono, Puntos } from '../../ui/Tonos'
import { Boton, Chip, Contador, Modal } from '../../ui/kit'
import { Carrito, type AccionLinea } from './Carrito'

export function VerPedido({ cuenta, titulo, onCerrar, onEnviado, onComandas }: {
  cuenta: Cuenta; titulo: string; onCerrar: () => void; onEnviado: () => void; onComandas: () => void
}) {
  const s = useStore()
  const puede = usePuede()
  const [accion, setAccion] = useState<AccionLinea | null>(null)
  const notas = cuenta.notasEstacion ?? {}
  const [verNotas, setVerNotas] = useState(false)
  const lineas = vigentes(cuenta)
  const nuevos = borradores(cuenta)
  const mostrador = cuenta.canal === 'mostrador'
  const total = sumar(lineas)
  const propina = Math.round((total * s.config.propinaPct) / 100)
  const estaciones = new Set(nuevos.flatMap((l) => s.productos.find((p) => p.id === l.productoId)?.componentes.map((c) => c.estacionId) ?? []))
  const conPedido = s.estaciones.filter((e) => estaciones.has(e.id))
  const conNota = conPedido.filter((e) => notas[e.id]?.trim())

  return (
    <Modal
      hoja ancho="max-w-2xl" titulo={titulo} bajada={plural(unidades(lineas), 'ítem', 'ítems')} onCerrar={onCerrar}
      pie={
        <div className="space-y-3">
          <div className="cifra">
            <p className="flex justify-between gap-4 text-lg"><strong>Total con propina</strong><span className="font-extrabold">{clp(total + propina)}</span></p>
            <p className="text-sm text-tinta2">Consumo {clp(total)} + propina {s.config.propinaPct}% {clp(propina)}</p>
          </div>
          {mostrador ? (
            puede('cobrar') ? <Boton tam="lg" className="min-h-15 w-full text-lg sm:min-h-18 sm:text-xl" onClick={() => ir(`cobro/${cuenta.id}/pagar`)}>Cobrar {clp(total)}</Boton>
              : <p className="text-center text-tinta2">Pide a caja que cobre este pedido.</p>
          ) : nuevos.length ? (
            <Boton tam="lg" className="min-h-15 w-full text-lg sm:min-h-18 sm:text-xl" onClick={() => { if (resultado(s.enviarComanda(cuenta.id), 'Comanda enviada')) onEnviado() }}><Send /> Enviar Comanda a Cocina</Boton>
          ) : (
            <Boton variante="cuenta" tam="lg" className="w-full" onClick={() => { const pide = cuenta.estado !== 'pidiendo_cuenta'; s.pedirCuenta(cuenta.id, pide); if (pide) ir(`cobro/${cuenta.id}`) }}>
              {cuenta.estado === 'pidiendo_cuenta' ? 'Seguir atendiendo' : 'Pedir la cuenta'}
            </Boton>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        <Carrito cuenta={cuenta} onAccion={setAccion} />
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
      {accion?.tipo === 'mover' && <Mover cuenta={cuenta} linea={accion.linea} onCerrar={() => setAccion(null)} />}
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

/** Cada unidad se puede mover por separado: 3 schops son 1 + 1 + 1. */
function Mover({ cuenta, linea, onCerrar }: { cuenta: Cuenta; linea: Linea; onCerrar: () => void }) {
  const mover = useStore((s) => s.moverLinea)
  const [n, setN] = useState(1)
  const gente = activos(cuenta)
  const actual = linea.comensalId ? cuenta.comensales.find((c) => c.id === linea.comensalId)?.nombre : 'todos'
  const a = (id: string | null, nombre: string) => { if (resultado(mover(cuenta.id, linea.id, id, n), `${n} ${linea.nombre} → ${nombre}`)) onCerrar() }
  return (
    <Modal titulo={`Mover ${linea.nombre}`} bajada={linea.cantidad > 1 ? `Hay ${linea.cantidad} de ${actual}.` : `Ahora es de ${actual}.`} onCerrar={onCerrar} ancho="max-w-md">
      {linea.cantidad > 1 && (
        <section className="mb-5">
          <h3 className="mb-2">¿Cuántos quieres mover?</h3>
          <div className="flex items-center justify-between gap-3">
            <Contador etiqueta="Cantidad a mover" valor={n} onMenos={() => setN(Math.max(1, n - 1))} onMas={() => setN(Math.min(linea.cantidad, n + 1))} />
            <Chip activo={n === linea.cantidad} onClick={() => setN(n === linea.cantidad ? 1 : linea.cantidad)}>Los {linea.cantidad}</Chip>
          </div>
          <p role="status" className="mt-2 text-sm text-tinta2">{n < linea.cantidad ? `${actual === 'todos' ? 'Quedan compartidos' : `${actual} se queda con`} ${linea.cantidad - n}.` : 'Se mueven todos.'}</p>
        </section>
      )}
      <h3 className="mb-2">¿Para quién?</h3>
      <div className="grid gap-2">
        {linea.comensalId && <Boton variante="borde" onClick={() => a(null, 'Todos')}>Todos / Compartido <Puntos cuenta={cuenta} ids={gente.map((c) => c.id)} /></Boton>}
        {gente.filter((c) => c.id !== linea.comensalId).map((c) => <Boton key={c.id} variante="borde" className="tono" style={estiloTono(cuenta, c.id)} onClick={() => a(c.id, c.nombre)}>{c.nombre}</Boton>)}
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
