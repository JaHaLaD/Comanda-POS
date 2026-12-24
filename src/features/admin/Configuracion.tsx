import { Download, RotateCcw, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { ocupacion } from '../../domain/mesas'
import type { Canal, Config, TipoLocal } from '../../domain/types'
import { soloDatos, useStore } from '../../store'
import { confirmar, resultado } from '../../ui/avisos'
import { vinculado } from '../../store/almacen'
import { Nube } from './Nube'
import { guardarImprimeAlEnviar, imprimeAlEnviar } from '../produccion/Comandas'
import { Boton, Campo, CampoNumero, Interruptor, Lista, Modal, Pagina, Panel } from '../../ui/kit'

const TIPOS: { id: TipoLocal; nombre: string; ajustes: Partial<Config> & { canales: Config['canales'] } }[] = [
  { id: 'bar', nombre: 'Bar', ajustes: { canales: { mesa: true, mostrador: true, delivery: false, retiro: false, habitacion: false }, apertura: 'comensales', minutosAlerta: 20, horaCorte: '05:00' } },
  { id: 'cafeteria', nombre: 'Cafetería', ajustes: { canales: { mesa: true, mostrador: true, delivery: false, retiro: true, habitacion: false }, apertura: 'directa', minutosAlerta: 40, horaCorte: '00:00' } },
  { id: 'restobar', nombre: 'Restobar', ajustes: { canales: { mesa: true, mostrador: true, delivery: true, retiro: true, habitacion: false }, apertura: 'comensales', minutosAlerta: 25, horaCorte: '05:00' } },
  { id: 'restaurante', nombre: 'Restaurante', ajustes: { canales: { mesa: true, mostrador: false, delivery: true, retiro: true, habitacion: false }, apertura: 'comensales', minutosAlerta: 30, horaCorte: '03:00' } },
  { id: 'hotel', nombre: 'Hotel', ajustes: { canales: { mesa: true, mostrador: true, delivery: false, retiro: false, habitacion: true }, apertura: 'comensales', minutosAlerta: 30, horaCorte: '05:00' } },
]
const CANALES: { id: Canal; nombre: string; detalle: string }[] = [
  { id: 'mesa', nombre: 'Atención en mesas', detalle: 'Muestra el salón, el plano y las reservas.' },
  { id: 'mostrador', nombre: 'Venta rápida en barra o mostrador', detalle: 'Cobro directo sin abrir mesa. La comanda sale al pagar.' },
  { id: 'delivery', nombre: 'Delivery', detalle: 'Pedidos con dirección y teléfono.' },
  { id: 'retiro', nombre: 'Retiro en local', detalle: 'Pedidos que el cliente pasa a buscar.' },
  { id: 'habitacion', nombre: 'Cargo a habitación', detalle: 'Pedidos de huéspedes y «A la habitación» como medio de pago.' },
]

export function Configuracion() {
  const s = useStore()
  const c = s.config
  const [nueva, setNueva] = useState('')
  const [borrar, setBorrar] = useState<string | null>(null)
  const [imprime, setImprime] = useState(imprimeAlEnviar)
  const archivo = useRef<HTMLInputElement>(null)
  const tipo = TIPOS.find((t) => t.id === c.tipo)!

  const descargar = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(soloDatos(s))], { type: 'application/json' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `comanda-respaldo-${new Date().toISOString().slice(0, 10)}.json` })
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Pagina titulo="Configuración" bajada="Los cambios se guardan al instante y afectan a todos los perfiles de este equipo.">
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="space-y-4">
          <Panel titulo="Establecimiento">
            <div className="space-y-4">
              <Campo etiqueta="Nombre del local" value={c.nombreLocal} maxLength={50} onChange={(e) => s.configurar({ nombreLocal: e.target.value })} />
              <Lista etiqueta="Tipo de negocio" value={c.tipo} onChange={(e) => s.configurar({ tipo: e.target.value as TipoLocal })}>{TIPOS.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</Lista>
              <Boton variante="borde" className="w-full" onClick={async () => { if (await confirmar({ titulo: `¿Usar los ajustes típicos de ${tipo.nombre.toLowerCase()}?`, detalle: 'Cambia canales, apertura de mesa, alerta y hora de corte. Tu carta y tus mesas no se tocan.', accion: 'Usar ajustes' })) { s.configurar(tipo.ajustes); resultado(undefined, 'Ajustes aplicados') } }}>Usar ajustes típicos de {tipo.nombre.toLowerCase()}</Boton>
              <CampoNumero etiqueta="Aforo máximo" valor={c.aforoMaximo} onValor={(aforoMaximo) => s.configurar({ aforoMaximo })} ayuda={`Ahora hay ${ocupacion(s.cuentas)} personas sentadas. Al superar el aforo, el garzón ve un aviso al abrir mesa.`} />
            </div>
          </Panel>
          <Panel titulo="Canales activos" bajada="Lo que apagues desaparece del menú de todo el equipo.">
            {CANALES.map((k) => <Interruptor key={k.id} titulo={k.nombre} detalle={k.detalle} activo={c.canales[k.id]} onCambio={(v) => s.configurar({ canales: { ...c.canales, [k.id]: v } })} />)}
          </Panel>
          <Panel titulo="Estaciones de producción" bajada="Cada producto o parte de un combo llega a su estación.">
            <ul className="space-y-2">
              {s.estaciones.map((e) => (
                <li key={e.id} className="flex items-center gap-2">
                  <input aria-label="Nombre de la estación" defaultValue={e.nombre} maxLength={30} onBlur={(ev) => { if (ev.target.value !== e.nombre && !resultado(s.guardarEstacion(e.id, ev.target.value), 'Estación actualizada')) ev.target.value = e.nombre }} className="min-h-12 min-w-0 flex-1 rounded-xl border-2 border-linea bg-panel px-3 font-semibold" />
                  <span className="cifra w-24 text-right text-sm text-tinta2">{s.productos.filter((p) => p.componentes.some((k) => k.estacionId === e.id)).length} productos</span>
                  <Boton variante="peligro" disabled={s.estaciones.length === 1} aria-label={`Eliminar ${e.nombre}`} onClick={() => setBorrar(e.id)}><Trash2 size={19} /></Boton>
                </li>
              ))}
            </ul>
            <form className="mt-3 flex items-end gap-2 border-t border-linea pt-3" onSubmit={(e) => { e.preventDefault(); if (resultado(s.guardarEstacion(undefined, nueva), 'Estación creada')) setNueva('') }}>
              <Campo etiqueta="Nueva estación" className="flex-1" value={nueva} maxLength={30} placeholder="Ej. Parrilla" onChange={(e) => setNueva(e.target.value)} />
              <Boton type="submit">Crear</Boton>
            </form>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel titulo="Cómo funciona el local">
            <div className="space-y-5">
              <Opcion titulo="Bodega" valor={c.bodega} onCambio={(bodega) => s.configurar({ bodega })} opciones={[
                ['unica', 'Única (central)', 'Todas las ventas descuentan de un solo stock.'],
                ['multi', 'Multi-bodega por estación', 'Cada estación descuenta de lo suyo y puedes transferir entre bodegas. El stock actual se reparte entre las estaciones que lo usan.'],
              ]} />
              <Opcion titulo="Cuando el stock llega a 0" valor={c.stockCero} onCambio={(stockCero) => s.configurar({ stockCero })} opciones={[
                ['bloquear', 'Bloquear el plato', 'Aparece «Agotado» en la carta y no se puede pedir.'],
                ['advertir', 'Solo advertir', 'Se marca «Sin stock», pero se puede vender. El stock queda en negativo.'],
              ]} />
              <Opcion titulo="Apertura de mesa" valor={c.apertura} onCambio={(apertura) => s.configurar({ apertura })} opciones={[
                ['directa', 'Directa', 'Tocar una mesa libre abre el pedido con un comensal. Puedes sumar más después.'],
                ['comensales', 'Preguntar comensales', 'Pide cuántos son y sus apodos. Alimenta el aforo y facilita dividir la cuenta.'],
              ]} />
              <Opcion titulo="Propinas" valor={c.propinas} onCambio={(propinas) => s.configurar({ propinas })} opciones={[
                ['comun', 'Fondo común', 'La caja muestra el total repartido por igual entre quienes atendieron.'],
                ['individual', 'Individual por garzón', 'La caja muestra lo que recibió cada garzón en sus mesas.'],
              ]} />
              <Opcion titulo="Comprobantes" valor={c.comprobantes} onCambio={(comprobantes) => s.configurar({ comprobantes })} opciones={[
                ['interno', 'Control interno', 'Imprime pre-cuenta y comprobante interno, sin validez tributaria.'],
                ['sii', 'Integración API SII Chile', 'Cada cuenta pagada queda en una cola de boletas. Aún no se envían: falta conectar un proveedor certificado.'],
              ]} />
            </div>
          </Panel>
          <Panel titulo="Tiempos">
            <div className="space-y-4">
              <Campo etiqueta="Hora de corte de la jornada" type="time" value={c.horaCorte} onChange={(e) => e.target.value && s.configurar({ horaCorte: e.target.value })} ayuda="Lo cobrado antes de esta hora suma a la jornada del día anterior." />
              <CampoNumero etiqueta="Alerta de mesa sin pedidos (minutos)" valor={c.minutosAlerta} onValor={(n) => s.configurar({ minutosAlerta: Math.min(600, n) })} ayuda="Pasado este tiempo, la tarjeta de la mesa late suavemente y muestra cuánto lleva sin pedir." />
              <CampoNumero etiqueta="Bloqueo previo de reservas (minutos)" valor={c.reservaAntelacionMin} onValor={(n) => s.configurar({ reservaAntelacionMin: Math.min(1440, n) })} ayuda="Con esta anticipación la mesa se pinta morada." />
              <CampoNumero etiqueta="Espera de reservas (minutos)" valor={c.reservaToleranciaMin} onValor={(n) => s.configurar({ reservaToleranciaMin: Math.min(1440, n) })} ayuda="Si el cliente no llega en este plazo, la mesa vuelve a estar libre." />
              <CampoNumero etiqueta="Propina sugerida (%)" valor={c.propinaPct} onValor={(n) => s.configurar({ propinaPct: Math.min(100, n) })} ayuda="Se muestra en el pedido, la pre-cuenta y el cobro." />
            </div>
          </Panel>
          <Nube />
          <Panel titulo="Este equipo" bajada="Solo afecta al celular, tablet o computador que estás usando.">
            <Interruptor titulo="Imprimir comandas al enviar" detalle="Al enviar un pedido o cobrar una venta rápida se abre la impresión de 80 mm, una hoja por estación. Actívalo solo donde haya impresora." activo={imprime} onCambio={(v) => { guardarImprimeAlEnviar(v); setImprime(v) }} />
          </Panel>
          <Panel titulo="Pruebas y respaldo">
            <Interruptor disabled={vinculado()} titulo="Modo de pruebas" detalle="Permite cambiar de perfil desde el encabezado sin PIN. Apágalo antes de operar de verdad." activo={c.modoPruebas} onCambio={(modoPruebas) => s.configurar({ modoPruebas })} />
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Boton variante="borde" onClick={descargar}><Download size={20} /> Descargar respaldo</Boton>
              <Boton variante="borde" onClick={() => archivo.current?.click()}><Upload size={20} /> Cargar respaldo</Boton>
              <Boton variante="peligro" className="sm:col-span-2" onClick={async () => { if (await confirmar({ titulo: '¿Restablecer los datos de prueba?', detalle: 'Se borran ventas, mesas, carta y equipo de este dispositivo. Descarga un respaldo antes si los necesitas.', accion: 'Borrar y restablecer', peligro: true })) { s.reiniciarDatos(); resultado(undefined, 'Datos de prueba restablecidos') } }}><RotateCcw size={20} /> Restablecer datos de prueba</Boton>
            </div>
            <input
              ref={archivo} type="file" accept="application/json,.json" className="hidden" aria-label="Archivo de respaldo"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f && await confirmar({ titulo: '¿Reemplazar todos los datos?', detalle: `Se cargará «${f.name}» y se perderá lo que hay ahora en este dispositivo.`, accion: 'Reemplazar', peligro: true })) resultado(s.importarDatos(await f.text()), 'Respaldo cargado')
              }}
            />
          </Panel>
        </div>
      </div>
      {borrar && <EliminarEstacion id={borrar} onCerrar={() => setBorrar(null)} />}
    </Pagina>
  )
}

function Opcion<T extends string>({ titulo, valor, opciones, onCambio }: { titulo: string; valor: T; opciones: [T, string, string][]; onCambio: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 font-bold">{titulo}</legend>
      <div className="grid gap-2">
        {opciones.map(([id, nombre, detalle]) => (
          <label key={id} className={`flex cursor-pointer gap-3 rounded-xl border-2 p-3 ${valor === id ? 'border-tinta bg-suave' : 'border-linea'}`}>
            <input type="radio" name={titulo} checked={valor === id} onChange={() => onCambio(id)} className="mt-0.5 size-5 shrink-0 accent-(--accion)" />
            <span><span className="block font-semibold">{nombre}</span><span className="block text-sm text-tinta2">{detalle}</span></span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function EliminarEstacion({ id, onCerrar }: { id: string; onCerrar: () => void }) {
  const { estaciones, eliminarEstacion } = useStore()
  const otras = estaciones.filter((e) => e.id !== id)
  const [destino, setDestino] = useState(otras[0].id)
  return (
    <Modal titulo={`Eliminar ${estaciones.find((e) => e.id === id)?.nombre}`} bajada="Sus productos, comandas y stock pasan a otra estación." onCerrar={onCerrar} ancho="max-w-md" pie={<Boton variante="peligro" className="w-full" onClick={() => resultado(eliminarEstacion(id, destino), 'Estación eliminada') && onCerrar()}>Eliminar estación</Boton>}>
      <Lista etiqueta="Pasar todo a" value={destino} onChange={(e) => setDestino(e.target.value)}>{otras.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</Lista>
    </Modal>
  )
}
