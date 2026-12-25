import { History } from 'lucide-react'
import { useEffect, useState } from 'react'
import { pagado } from '../../domain/cuenta'
import { claveTelefono, repartoDe, type CanalPedido, type FichaCliente } from '../../domain/reparto'
import type { Cliente, Cuenta, MetodoPago, Reparto } from '../../domain/types'
import { clp, fechaCorta, plural } from '../../lib/formato'
import { buscarCliente } from '../../nube/clientes'
import { useStore } from '../../store'
import { avisar, resultado } from '../../ui/avisos'
import { ir } from '../../ui/hooks'
import { Boton, Campo, CampoNumero, Chip, Interruptor, Modal, Segmentos } from '../../ui/kit'

export const NOMBRE_PEDIDO = { delivery: 'Delivery', retiro: 'Retiro', habitacion: 'Habitación', app: 'App' }
export const PREVISTOS: { id: MetodoPago; nombre: string }[] = [{ id: 'efectivo', nombre: 'Efectivo' }, { id: 'debito', nombre: 'Débito' }, { id: 'credito', nombre: 'Crédito' }, { id: 'transferencia', nombre: 'Transferencia' }]

const enMinutos = (n: number) => { const d = new Date(Date.now() + n * 60_000); return `${String(d.getHours()).padStart(2, '0')}:${String(Math.floor(d.getMinutes() / 5) * 5).padStart(2, '0')}` }
/** La hora más próxima a ahora: a las 23:50, «00:30» es mañana. */
function cuando(hora: string): string | undefined {
  if (!/^\d\d:\d\d$/.test(hora)) return
  const d = new Date()
  d.setHours(Number(hora.slice(0, 2)), Number(hora.slice(3)), 0, 0)
  if (d.getTime() < Date.now() - 12 * 3600_000) d.setDate(d.getDate() + 1)
  return d.toISOString()
}

/** Crea un pedido o corrige sus datos. */
export function FichaPedido({ canales, cuenta, onCerrar }: { canales: Exclude<CanalPedido, 'app'>[]; cuenta?: Cuenta; onCerrar: () => void }) {
  const s = useStore()
  const r = repartoDe(s.config)
  const [canal, setCanal] = useState(cuenta ? (cuenta.canal as Exclude<CanalPedido, 'app'>) : canales[0])
  const x = cuenta?.reparto
  const [c, setC] = useState({ nombre: cuenta?.cliente?.nombre ?? '', telefono: cuenta?.cliente?.telefono ?? '', direccion: cuenta?.cliente?.direccion ?? '', referencia: cuenta?.cliente?.referencia ?? '', habitacion: cuenta?.cliente?.habitacion ?? '' })
  const [sector, setSector] = useState(r.sectores.find((k) => k.nombre === x?.sector)?.id ?? (r.sectores.length === 1 ? r.sectores[0].id : ''))
  const [mano, setMano] = useState(x?.envio ?? 0)
  const prometer = (k: typeof canal) => enMinutos(k === 'delivery' ? r.minutosDelivery : r.minutosRetiro)
  const [para, setPara] = useState(() => (x?.para ? new Date(x.para).toTimeString().slice(0, 5) : prometer(canal)))
  const [previsto, setPrevisto] = useState<MetodoPago>(x?.previsto ?? 'efectivo')
  const [pagaCon, setPagaCon] = useState(x?.pagaCon ?? 0)
  const [ficha, setFicha] = useState<FichaCliente>()
  const [repetir, setRepetir] = useState(false)
  const campo = (k: keyof typeof c) => ({ value: c[k], maxLength: 120, autoComplete: 'off', onChange: (e: { target: { value: string } }) => setC((v) => ({ ...v, [k]: e.target.value })) })
  const yaPago = !!cuenta && pagado(cuenta) > 0

  const usar = (d: FichaCliente['direcciones'][number]) => {
    setC((v) => ({ ...v, direccion: d.direccion, referencia: d.referencia ?? '' }))
    const k = r.sectores.find((z) => z.nombre === d.sector)
    if (k) setSector(k.id)
  }
  const clave = canal === 'habitacion' ? undefined : claveTelefono(c.telefono)
  useEffect(() => {
    setFicha(undefined)
    setRepetir(false)
    if (!clave || cuenta) return
    let vigente = true
    const t = setTimeout(async () => {
      const f = await buscarCliente(clave)
      if (!vigente || !f) return
      setFicha(f)
      setC((v) => ({ ...v, nombre: v.nombre || f.nombre, ...(!v.direccion && f.direcciones[0] && { direccion: f.direcciones[0].direccion, referencia: f.direcciones[0].referencia ?? '' }) }))
      const z = r.sectores.find((k) => k.nombre === f.direcciones[0]?.sector)
      if (z) setSector((v) => v || z.id)
    }, 350)
    return () => { vigente = false; clearTimeout(t) }
    // Solo al completar otro teléfono: los sectores no cambian con el formulario abierto.
  }, [clave]) // eslint-disable-line react-hooks/exhaustive-deps

  const guardar = () => {
    if (!c.nombre.trim()) return avisar('Escribe el nombre del cliente.', 'error')
    if (canal === 'delivery' && !c.direccion.trim()) return avisar('Escribe la dirección de despacho.', 'error')
    if (canal === 'delivery' && r.cobro === 'sector' && r.sectores.length && !sector) return avisar('Elige el sector para calcular el envío.', 'error')
    if (canal === 'habitacion' && !c.habitacion.trim()) return avisar('Escribe el número de habitación.', 'error')
    const visibles = canal === 'habitacion' ? { habitacion: c.habitacion } : canal === 'delivery' ? { telefono: c.telefono, direccion: c.direccion, referencia: c.referencia } : { telefono: c.telefono }
    const cliente = Object.fromEntries(Object.entries({ nombre: c.nombre, ...visibles }).flatMap(([k, v]) => (v.trim() ? [[k, v.trim()]] : []))) as unknown as Cliente
    const z = r.sectores.find((k) => k.id === sector)
    const envio = yaPago ? x?.envio ?? 0 : canal !== 'delivery' ? 0 : r.cobro === 'fijo' ? r.precioFijo : r.cobro === 'sector' ? z?.precio ?? 0 : mano
    const reparto: Reparto = { envio, ...(canal === 'delivery' && r.cobro === 'sector' && z && { sector: z.nombre }), para: cuando(para), ...(canal !== 'habitacion' && { previsto, pagaCon: previsto === 'efectivo' && pagaCon ? pagaCon : undefined }) }
    if (cuenta) { if (resultado(s.editarPedido(cuenta.id, cliente, reparto), 'Datos guardados')) onCerrar(); return }
    const id = s.crearPedido(canal, cliente, { reparto })
    if (repetir && ficha) {
      const faltan = s.repetirPedido(id, ficha.ultimo.lineas)
      if (faltan.length) avisar(`No se pudo repetir: ${faltan.join(', ')}. Agrégalo a mano si corresponde.`, 'error')
    }
    ir(`cuenta/${id}`)
  }

  return (
    <Modal titulo={cuenta ? 'Datos del pedido' : 'Nuevo pedido'} onCerrar={onCerrar} pie={<Boton tam="lg" className="w-full" onClick={guardar}>{cuenta ? 'Guardar' : repetir ? 'Repetir y revisar' : 'Elegir productos'}</Boton>}>
      <div className="space-y-5">
        {!cuenta && canales.length > 1 && <Segmentos etiqueta="Tipo de pedido" valor={canal} onCambio={(k) => { setCanal(k); setPara(prometer(k)) }} opciones={canales.map((id) => ({ id, nombre: NOMBRE_PEDIDO[id] }))} />}
        {canal === 'habitacion' ? <Campo etiqueta="Habitación" inputMode="numeric" placeholder="304" {...campo('habitacion')} /> : (
          <Campo etiqueta="Teléfono" type="tel" placeholder="9 1234 5678" ayuda={cuenta || ficha ? undefined : 'Si ya compró antes, se completan sus datos.'} {...campo('telefono')} />
        )}
        {ficha && (
          <section aria-label="Cliente conocido" className="space-y-3 rounded-2xl bg-suave p-3">
            <p><strong>{ficha.nombre}</strong> <span className="text-tinta2">· {plural(ficha.pedidos, 'pedido', 'pedidos')} · último el {fechaCorta(ficha.ultimo.fecha)}</span></p>
            {canal === 'delivery' && ficha.direcciones.length > 1 && (
              <div className="grid gap-2">{ficha.direcciones.map((d) => <Boton key={d.direccion} variante={d.direccion === c.direccion ? 'primario' : 'borde'} className="h-auto min-w-0 shrink justify-start py-2 text-left break-words whitespace-normal" onClick={() => usar(d)}>{d.direccion}</Boton>)}</div>
            )}
            {ficha.ultimo.lineas.length > 0 && (
              <div className="border-t border-linea pt-2">
                <Interruptor titulo="Repetir su último pedido" detalle={ficha.ultimo.lineas.map((l) => `${l.cantidad} ${l.nombre}`).join(', ')} activo={repetir} onCambio={setRepetir} />
                {repetir && <p className="flex gap-2 text-sm text-tinta2"><History size={18} className="shrink-0" /> Se agrega a precio de hoy. Podrás cambiarlo antes de enviarlo.</p>}
              </div>
            )}
          </section>
        )}
        <Campo etiqueta={canal === 'habitacion' ? 'Huésped' : 'Nombre'} {...campo('nombre')} />
        {canal === 'delivery' && (
          <>
            <Campo etiqueta="Dirección" placeholder="Calle, número, depto." {...campo('direccion')} />
            <Campo etiqueta="Referencia (opcional)" placeholder="Portón verde, timbre malo…" {...campo('referencia')} />
            <div>
              <p className="mb-2 text-sm font-semibold">Envío</p>
              {yaPago ? <p className="text-tinta2">{clp(x?.envio ?? 0)}. Ya hay un pago, así que no se puede cambiar.</p>
                : r.cobro === 'fijo' ? <p>{clp(r.precioFijo)}</p>
                  : r.cobro === 'mano' ? <CampoNumero etiqueta="Monto del envío" valor={mano} onValor={setMano} />
                    : r.sectores.length ? <div className="flex flex-wrap gap-2">{r.sectores.map((k) => <Chip key={k.id} activo={k.id === sector} onClick={() => setSector(k.id)} className="h-auto shrink py-1.5 text-left whitespace-normal">{k.nombre} · {clp(k.precio)}</Chip>)}</div>
                      : <p className="text-tinta2">No hay sectores. Agrégalos en Configuración → Delivery, retiro y apps.</p>}
            </div>
          </>
        )}
        <Campo etiqueta="Prometido para las" type="time" value={para} onChange={(e) => setPara(e.target.value)} />
        {canal !== 'habitacion' && !yaPago && (
          <div>
            <p className="mb-2 text-sm font-semibold">¿Cómo va a pagar?</p>
            <div className="flex flex-wrap gap-2">{PREVISTOS.map((k) => <Chip key={k.id} activo={previsto === k.id} onClick={() => setPrevisto(k.id)}>{k.nombre}</Chip>)}</div>
            {canal === 'delivery' && previsto === 'efectivo' && <CampoNumero className="mt-3" etiqueta="¿Con cuánto paga? (opcional)" valor={pagaCon} onValor={setPagaCon} ayuda="Sirve para que el repartidor lleve el vuelto justo." />}
          </div>
        )}
      </div>
    </Modal>
  )
}
