import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { appsDe, conApps, repartoDe } from '../../domain/reparto'
import type { ConfigReparto } from '../../domain/types'
import { uid } from '../../lib/id'
import { borrarCliente } from '../../nube/clientes'
import { useStore } from '../../store'
import { avisar, confirmar, resultado } from '../../ui/avisos'
import { Boton, Campo, CampoDecimal, CampoNumero, Interruptor, Lista, Panel } from '../../ui/kit'
import { Opcion } from '../admin/Configuracion'

export function ConfigurarReparto() {
  const s = useStore()
  const c = s.config
  const r = repartoDe(c)
  const apps = appsDe(c)
  const poner = (x: Partial<ConfigReparto>) => s.configurar({ reparto: { ...r, ...x } })
  const rinde = (k: keyof ConfigReparto['rinde'], v: boolean) => {
    const x = { ...r.rinde, [k]: v }
    if (!x.pedido && !x.salida && !x.turno) return avisar('Deja al menos una forma de rendir.', 'error')
    poner({ rinde: x })
  }
  const enUso = (id: string) => s.salidas.some((x) => !x.rendidaEn && x.repartidorId === id)
  return (
    <div className="space-y-4">
      {!c.canales.delivery && <p className="rounded-2xl bg-panel p-4">Delivery está apagado: solo se ofrece retiro en local. Se enciende en Canales de venta.</p>}
      <Panel titulo="Envío">
        <div className="space-y-5">
          <Opcion titulo="¿Cómo se cobra?" valor={r.cobro} onCambio={(cobro) => poner({ cobro })} opciones={[['sector', 'Por sector', 'Cada sector tiene su precio.'], ['fijo', 'Precio fijo', 'Todos pagan lo mismo.'], ['mano', 'A mano', 'Se escribe en cada pedido.']]} />
          {r.cobro === 'fijo' && <CampoNumero etiqueta="Precio del envío" valor={r.precioFijo} onValor={(precioFijo) => poner({ precioFijo })} />}
          {r.cobro === 'sector' && <Listado titulo="Sectores" nuevo="Nuevo sector" ejemplo="Ej. Centro" xs={r.sectores} etiquetaValor="Precio" valorDe={(x) => x.precio} onCambio={(xs) => poner({ sectores: xs })} crear={(nombre) => ({ id: uid(), nombre, precio: 0 })} conValor={(x, precio) => ({ ...x, precio })} />}
          <Opcion titulo="¿Quién se queda con el envío?" valor={r.envioPara} onCambio={(envioPara) => poner({ envioPara })} opciones={[['parte', 'Se reparte', 'El repartidor gana un monto por entrega y el resto es del local.'], ['local', 'El local', 'El repartidor no recibe nada por entrega.'], ['repartidor', 'El repartidor', 'Se le paga el envío completo al rendir.']]} />
          {r.envioPara === 'parte' && <CampoNumero etiqueta="El repartidor gana por entrega" valor={r.pagoEntrega} onValor={(pagoEntrega) => poner({ pagoEntrega })} ayuda="Se descuenta del efectivo que entrega al volver." />}
        </div>
      </Panel>
      <Panel titulo="Repartidores">
        <Listado titulo="Personas" nuevo="Nuevo repartidor" ejemplo="Nombre" xs={r.repartidores} onCambio={(xs) => poner({ repartidores: xs })} crear={(nombre) => ({ id: uid(), nombre })} fijo={(x) => (enUso(x.id) ? 'Está en camino: primero debe rendir.' : undefined)} />
        <fieldset className="mt-5 border-t border-linea pt-4">
          <legend className="sr-only">Cómo rinden</legend>
          <p className="font-bold">¿Cuándo rinden el dinero?</p>
          <p className="text-sm text-tinta2">Puedes dejar varias: se elige al despachar.</p>
          <Interruptor titulo="Pedido por pedido" detalle="Sale con uno y rinde al volver." activo={r.rinde.pedido} onCambio={(v) => rinde('pedido', v)} />
          <Interruptor titulo="Por salida" detalle="Lleva varios juntos y rinde todo al volver." activo={r.rinde.salida} onCambio={(v) => rinde('salida', v)} />
          <Interruptor titulo="Al final del turno" detalle="Sale varias veces sin rendir. Anda con más dinero encima." activo={r.rinde.turno} onCambio={(v) => rinde('turno', v)} />
        </fieldset>
        <div className="mt-3 border-t border-linea pt-3">
          <Interruptor titulo="El repartidor usa Comanda en su celular" detalle="Ve solo sus entregas y las marca, dentro del wifi del local. La caja confirma al rendir." activo={r.celular} onCambio={(celular) => poner({ celular })} />
          {r.celular && (
            <div className="mt-2 space-y-3">
              {r.repartidores.map((x) => (
                <Lista key={x.id} etiqueta={`Perfil de ${x.nombre}`} value={x.usuarioId ?? ''} onChange={(e) => poner({ repartidores: r.repartidores.map((k) => (k.id === x.id ? { id: k.id, nombre: k.nombre, ...(e.target.value && { usuarioId: e.target.value }) } : k)) })}>
                  <option value="">Sin celular</option>{s.usuarios.filter((u) => u.activo).map((u) => <option key={u.id} value={u.id}>{u.nombre} {u.id}</option>)}
                </Lista>
              ))}
              <p className="text-sm text-tinta2">Su perfil necesita el permiso «Marcar sus propias entregas», en Equipo.</p>
            </div>
          )}
        </div>
      </Panel>
      <Panel titulo="Tiempos y etiqueta">
        <div className="space-y-4">
          <CampoNumero etiqueta="Delivery: minutos prometidos" valor={r.minutosDelivery} onValor={(n) => poner({ minutosDelivery: Math.min(600, n) })} />
          <CampoNumero etiqueta="Retiro: minutos prometidos" valor={r.minutosRetiro} onValor={(n) => poner({ minutosRetiro: Math.min(600, n) })} ayuda="Se proponen al crear el pedido y se pueden cambiar en cada uno." />
          <Interruptor titulo="Código QR con la ruta en la etiqueta" detalle="El repartidor lo escanea y se abre Google Maps en su celular. La dirección llega a Google solo cuando alguien lo escanea." activo={r.qr} onCambio={(qr) => poner({ qr })} />
          <Campo etiqueta="Comuna o ciudad" value={r.ciudad} maxLength={60} placeholder="Ej. Ñuñoa, Santiago" onChange={(e) => poner({ ciudad: e.target.value })} ayuda="Se agrega a la dirección para que el mapa no la busque en otra ciudad." />
        </div>
      </Panel>
      {conApps(c) && (
        <Panel titulo="Apps externas" bajada="Escribe la comisión que cobra cada una, según tu contrato.">
          <Listado titulo="Apps" nuevo="Nueva app" ejemplo="Nombre" xs={apps} decimal etiquetaValor="Comis. %" valorDe={(x) => x.comision} onCambio={(xs) => s.configurar({ apps: xs })} crear={(nombre) => ({ id: uid(), nombre, comision: 0 })} conValor={(x, n) => ({ ...x, comision: Math.min(100, n) })} />
        </Panel>
      )}
      <Olvidar />
    </div>
  )
}

/** Nombres con, a veces, un número al lado. */
function Listado<T extends { id: string; nombre: string }>({ titulo, nuevo, ejemplo, xs, onCambio, crear, etiquetaValor, valorDe, conValor, decimal, fijo }: {
  titulo: string; nuevo: string; ejemplo: string; xs: T[]; onCambio: (xs: T[]) => void; crear: (nombre: string) => T
  etiquetaValor?: string; valorDe?: (x: T) => number; conValor?: (x: T, n: number) => T; decimal?: boolean; fijo?: (x: T) => string | undefined
}) {
  const [nombre, setNombre] = useState('')
  const Numero = decimal ? CampoDecimal : CampoNumero
  return (
    <div>
      <p className="mb-2 font-bold">{titulo}</p>
      <ul className="space-y-2">
        {xs.map((x) => (
          <li key={x.id} className="flex items-end gap-2">
            <Campo etiqueta="Nombre" className="flex-1" defaultValue={x.nombre} maxLength={30} onBlur={(e) => { const v = e.target.value.trim(); if (!v) e.target.value = x.nombre; else if (v !== x.nombre) onCambio(xs.map((k) => (k.id === x.id ? { ...k, nombre: v } : k))) }} />
            {valorDe && <div className="w-22 shrink-0"><Numero etiqueta={etiquetaValor!} valor={valorDe(x)} onValor={(n) => onCambio(xs.map((k) => (k.id === x.id ? conValor!(k, n) : k)))} /></div>}
            <Boton variante="peligro" aria-label={`Quitar ${x.nombre}`} onClick={() => { const no = fijo?.(x); if (no) avisar(no, 'error'); else onCambio(xs.filter((k) => k.id !== x.id)) }}><Trash2 size={19} /></Boton>
          </li>
        ))}
      </ul>
      <form className="mt-3 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (nombre.trim()) { onCambio([...xs, crear(nombre.trim())]); setNombre('') } }}>
        <Campo etiqueta={nuevo} className="flex-1" value={nombre} maxLength={30} placeholder={ejemplo} onChange={(e) => setNombre(e.target.value)} />
        <Boton type="submit">Agregar</Boton>
      </form>
    </div>
  )
}

function Olvidar() {
  const [telefono, setTelefono] = useState('')
  return (
    <Panel titulo="Borrar los datos de un cliente" bajada="Si alguien lo pide. Se conservan las ventas, sin nombre, teléfono ni dirección.">
      <form className="flex items-end gap-2" onSubmit={async (e) => {
        e.preventDefault()
        if (await confirmar({ titulo: '¿Borrar sus datos?', detalle: `Se quitan de todos los pedidos con el teléfono ${telefono}. Los respaldos ya hechos los conservan hasta que se reemplacen.`, accion: 'Borrar datos', peligro: true }) && resultado(await borrarCliente(telefono), 'Datos borrados')) setTelefono('')
      }}>
        <Campo etiqueta="Teléfono" type="tel" className="flex-1" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
        <Boton type="submit" variante="peligro" disabled={telefono.replace(/\D/g, '').length < 8}>Borrar</Boton>
      </form>
    </Panel>
  )
}
