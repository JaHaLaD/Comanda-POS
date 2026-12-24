import { Plus } from 'lucide-react'
import { useState } from 'react'
import { saldoCuenta, sumar, vigentes } from '../../domain/cuenta'
import { abierta } from '../../domain/mesas'
import type { Canal, Cuenta } from '../../domain/types'
import { clp, duracion } from '../../lib/formato'
import { minutosDesde } from '../../domain/tiempo'
import { useStore } from '../../store'
import { avisar } from '../../ui/avisos'
import { ir, useAhora } from '../../ui/hooks'
import { Boton, Campo, Modal, Pagina, Segmentos, Vacio } from '../../ui/kit'

type CanalPedido = Extract<Canal, 'delivery' | 'retiro' | 'habitacion'>
const NOMBRES: Record<CanalPedido, string> = { delivery: 'Delivery', retiro: 'Retiro en local', habitacion: 'Habitaciones' }

export function Pedidos() {
  const { cuentas, comandas, config } = useStore()
  const ahora = useAhora()
  const canales = (Object.keys(NOMBRES) as CanalPedido[]).filter((c) => config.canales[c])
  const [elegido, setCanal] = useState<CanalPedido>(canales[0])
  const canal = canales.includes(elegido) ? elegido : canales[0]
  const [nuevo, setNuevo] = useState(false)
  const lista = cuentas.filter((c) => c.canal === canal && abierta(c))
  const fase = (c: Cuenta) => {
    const items = comandas.filter((k) => k.cuentaId === c.id).flatMap((k) => k.items).filter((i) => i.estado !== 'anulado')
    if (!items.length) return 'Sin enviar'
    if (items.every((i) => i.estado === 'entregado')) return 'Entregado'
    if (items.every((i) => i.estado === 'listo' || i.estado === 'entregado')) return canal === 'delivery' ? 'Listo para despachar' : 'Listo para entregar'
    return 'En preparación'
  }
  return (
    <Pagina titulo="Pedidos" bajada="Pedidos sin mesa: despacho, retiro y habitaciones." accion={<Boton tam="lg" onClick={() => setNuevo(true)}><Plus /> Nuevo pedido</Boton>}>
      {canales.length > 1 && <Segmentos etiqueta="Canal" className="bg-panel!" valor={canal} onCambio={setCanal} opciones={canales.map((id) => ({ id, nombre: NOMBRES[id] }))} />}
      {lista.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {lista.map((c) => {
            const f = fase(c)
            return (
              <li key={c.id}>
                <button type="button" onClick={() => ir(`cuenta/${c.id}`)} className="flex min-h-36 w-full flex-col rounded-2xl bg-panel p-4 text-left active:scale-[.98]">
                  <span className="flex justify-between gap-2"><strong className="text-lg leading-tight">{canal === 'habitacion' && `Hab. ${c.cliente?.habitacion} · `}{c.cliente?.nombre}</strong><span className="cifra text-tinta2">#{c.folio}</span></span>
                  <span className="text-sm text-tinta2">{[c.cliente?.direccion, c.cliente?.telefono].filter(Boolean).join(' · ')}</span>
                  <span className={`mt-2 self-start rounded-lg px-2 py-1 text-sm font-bold ${f.startsWith('Listo') ? 'bg-libre text-libre-tx' : 'bg-suave'}`}>{f}</span>
                  <span className="mt-auto flex items-end justify-between pt-2"><span className="cifra text-xl font-extrabold">{clp(sumar(vigentes(c)))}</span><span className="text-sm text-tinta2">{saldoCuenta(c) === 0 && c.pagos.length ? 'Pagado' : duracion(minutosDesde(c.abiertaEn, ahora))}</span></span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : <Vacio>No hay pedidos de {NOMBRES[canal].toLowerCase()} en curso.</Vacio>}
      {nuevo && <NuevoPedido canal={canal} onCerrar={() => setNuevo(false)} />}
    </Pagina>
  )
}

function NuevoPedido({ canal, onCerrar }: { canal: CanalPedido; onCerrar: () => void }) {
  const crearPedido = useStore((s) => s.crearPedido)
  const [c, setC] = useState({ nombre: '', telefono: '', direccion: '', habitacion: '' })
  const campo = (k: keyof typeof c) => ({ value: c[k], onChange: (e: { target: { value: string } }) => setC({ ...c, [k]: e.target.value }) })
  const crear = () => {
    if (!c.nombre.trim()) return avisar('Escribe el nombre del cliente.', 'error')
    if (canal === 'delivery' && !c.direccion.trim()) return avisar('Escribe la dirección de despacho.', 'error')
    if (canal === 'habitacion' && !c.habitacion.trim()) return avisar('Escribe el número de habitación.', 'error')
    ir(`cuenta/${crearPedido(canal, Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.trim() || undefined])) as unknown as { nombre: string })}`)
  }
  return (
    <Modal titulo={`Nuevo pedido · ${NOMBRES[canal]}`} onCerrar={onCerrar} pie={<Boton tam="lg" className="w-full" onClick={crear}>Elegir productos</Boton>}>
      <div className="space-y-4">
        {canal === 'habitacion' && <Campo etiqueta="Habitación" inputMode="numeric" placeholder="304" {...campo('habitacion')} />}
        <Campo etiqueta={canal === 'habitacion' ? 'Huésped' : 'Cliente'} autoComplete="off" {...campo('nombre')} />
        {canal !== 'habitacion' && <Campo etiqueta="Teléfono" type="tel" placeholder="+56 9 1234 5678" {...campo('telefono')} />}
        {canal === 'delivery' && <Campo etiqueta="Dirección" placeholder="Calle, número, depto., comuna" {...campo('direccion')} />}
      </div>
    </Modal>
  )
}
