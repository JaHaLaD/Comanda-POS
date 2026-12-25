import { Plus } from 'lucide-react'
import { useState } from 'react'
import { appsDe } from '../../domain/reparto'
import { jornadaDe } from '../../domain/tiempo'
import { clp, hora, plural } from '../../lib/formato'
import { useStore } from '../../store'
import { cajaAbierta } from '../../store/base'
import { avisar } from '../../ui/avisos'
import { ir, useAhora } from '../../ui/hooks'
import { Boton, Campo, CampoNumero, Chip, Interruptor, Modal, Panel, Vacio } from '../../ui/kit'

export function BuzonApps() {
  const s = useStore()
  const jornada = jornadaDe(useAhora(), s.config.horaCorte)
  const [nueva, setNueva] = useState(false)
  const ventas = s.cuentas.filter((c) => c.app && jornadaDe(new Date(c.abiertaEn), s.config.horaCorte) === jornada).reverse()
  const nombres = [...new Set(ventas.map((c) => c.app!.nombre))]
  return (
    <div className="space-y-4">
      <Panel titulo="Apps externas" bajada="La app cobra al cliente y le paga después al local. Nada de esto entra al cajón." accion={<Boton disabled={!cajaAbierta(s)} onClick={() => setNueva(true)}><Plus size={20} /> Anotar venta</Boton>}>
        {!cajaAbierta(s) && <p className="mb-3 font-semibold text-peligro">Abre la caja para anotar ventas.</p>}
        {nombres.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {nombres.map((n) => {
              const xs = ventas.flatMap((c) => (c.app!.nombre === n ? [c.app!] : []))
              const [bruto, comision] = [xs.reduce((a, x) => a + x.total, 0), xs.reduce((a, x) => a + x.comision, 0)]
              return (
                <li key={n} className="rounded-2xl bg-suave p-4">
                  <p className="flex justify-between gap-2"><strong className="break-words">{n}</strong><span className="text-tinta2">{plural(xs.length, 'pedido', 'pedidos')}</span></p>
                  <dl className="cifra mt-2 grid grid-cols-[1fr_auto] gap-y-1"><dt>Venta</dt><dd>{clp(bruto)}</dd><dt>Comisión</dt><dd>{clp(-comision)}</dd><dt className="font-bold">Por recibir</dt><dd className="font-bold">{clp(bruto - comision)}</dd></dl>
                </li>
              )
            })}
          </ul>
        ) : <Vacio>Todavía no hay ventas de apps en esta jornada.</Vacio>}
      </Panel>
      {ventas.length > 0 && (
        <Panel titulo="Ventas de la jornada">
          <ul className="divide-y divide-linea">
            {ventas.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2">
                <span className="cifra w-12 shrink-0 text-tinta2">{hora(c.abiertaEn)}</span>
                <span className="min-w-0 flex-1"><strong className="block break-words">{c.app!.nombre} {c.app!.codigo || `#${c.folio}`}</strong><span className="text-sm text-tinta2">Comisión {clp(c.app!.comision)}{c.estado !== 'cerrada' && ' · en curso, está en el tablero'}</span></span>
                <span className="cifra font-bold">{clp(c.app!.total)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {nueva && <NuevaVenta onCerrar={() => setNueva(false)} />}
    </div>
  )
}

function NuevaVenta({ onCerrar }: { onCerrar: () => void }) {
  const s = useStore()
  const apps = appsDe(s.config)
  const [id, setId] = useState(apps[0]?.id ?? '')
  const app = apps.find((a) => a.id === id)
  const [codigo, setCodigo] = useState('')
  const [total, setTotal] = useState(0)
  const [otra, setOtra] = useState<number>()
  const [cocina, setCocina] = useState(true)
  const comision = otra ?? Math.round((total * (app?.comision ?? 0)) / 100)
  const guardar = () => {
    if (!app) return
    const r = s.registrarApp({ id: app.id, nombre: app.nombre, ...(codigo.trim() && { codigo: codigo.trim() }), total, comision }, cocina)
    if ('error' in r) return avisar(r.error, 'error')
    if (cocina) return ir(`cuenta/${r.id}`)
    avisar('Venta anotada')
    onCerrar()
  }
  return (
    <Modal titulo="Venta de una app" onCerrar={onCerrar} pie={<Boton tam="lg" className="w-full" disabled={!app} onClick={guardar}>{cocina ? 'Elegir productos' : `Anotar ${clp(total)}`}</Boton>}>
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">{apps.map((a) => <Chip key={a.id} activo={a.id === id} onClick={() => { setId(a.id); setOtra(undefined) }}>{a.nombre}</Chip>)}</div>
        {!apps.length && <p className="text-tinta2">Agrega apps en Configuración → Delivery, retiro y apps.</p>}
        <Campo etiqueta="Código del pedido en la app" value={codigo} maxLength={20} autoComplete="off" onChange={(e) => setCodigo(e.target.value)} ayuda="Evita anotarlo dos veces." />
        <CampoNumero etiqueta="Total que pagó el cliente por los productos" valor={total} onValor={setTotal} />
        <CampoNumero etiqueta={`Comisión${app?.comision && otra === undefined ? ` (${app.comision}%)` : ''}`} valor={comision} onValor={setOtra} ayuda="Se calcula con el porcentaje de Configuración. Corrígela si la app muestra otro monto." />
        <p className="cifra flex justify-between rounded-xl bg-suave p-3 text-lg font-bold"><span>La app te pagará</span><span>{clp(Math.max(0, total - comision))}</span></p>
        <Interruptor titulo="Elegir los productos" detalle="Se envían a cocina y descuentan stock. Apágalo si ya se preparó y solo quieres anotar el monto." activo={cocina} onCambio={setCocina} />
      </div>
    </Modal>
  )
}
