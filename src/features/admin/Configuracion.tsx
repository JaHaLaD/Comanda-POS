import {
  ArrowLeft, ChefHat, ClipboardCheck, ChevronRight, DatabaseBackup, FlaskConical, Download, LayoutGrid, MessageSquareText, Minus, Package, Plus, Printer, Receipt, RotateCcw, Server, ShieldAlert, Store, Trash2, Truck, Upload, Waypoints, type LucideIcon, FileSpreadsheet } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ocupacion } from '../../domain/mesas'
import { frasesDe } from '../../domain/notas'
import { ajustar, tiemposDe } from '../../domain/tiempos'
import { puestosExtra } from '../../domain/union'
import { criticoDe, diasAvisoDe, toleranciaConteo } from '../../domain/insumos'
import type { Canal, Config, Estacion, TipoLocal } from '../../domain/types'
import { soloDatos, useStore } from '../../store'
import { confirmar, resultado } from '../../ui/avisos'
import { LOCAL } from '../../nube/modo'
import { usePuerta } from '../../nube/local'
import { plural } from '../../lib/formato'
import { conApps, repartoDe } from '../../domain/reparto'
import { ConfigurarReparto } from '../reparto/ConfigurarReparto'
import { Accesos } from './Accesos'
import { Nube } from './Nube'
import { CargarDatos } from './Planilla'
import { PracticaYPuesta } from './Practica'
import { Respaldos } from './Respaldos'
import { Traspaso } from './Traspaso'
import { alternarEstacion, guardarImprimeAlEnviar, imprimeAlEnviar, recibirComandas, usePreferencias } from '../produccion/impresion'
import { ir, useRuta } from '../../ui/hooks'
import { Boton, Campo, CampoNumero, Interruptor, Lista, Modal, Panel } from '../../ui/kit'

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
  { id: 'app', nombre: 'Apps externas', detalle: 'Buzón para anotar lo vendido por PedidosYa, Uber Eats o Rappi, con su comisión.' },
  { id: 'habitacion', nombre: 'Cargo a habitación', detalle: 'Pedidos de huéspedes y «A la habitación» como medio de pago.' },
]

const CORTO: Record<Canal, string> = { mesa: 'Mesas', mostrador: 'Mostrador', delivery: 'Delivery', retiro: 'Retiro', habitacion: 'Habitación', app: 'Apps' }

type Seccion = 'datos' | 'establecimiento' | 'canales' | 'estaciones' | 'notas' | 'mesas' | 'stock' | 'cobro' | 'cierre' | 'reparto' | 'nube' | 'accesos' | 'impresion' | 'respaldo' | 'practica'
const GRUPOS: { nombre: string; secciones: { id: Seccion; nombre: string; Icono: LucideIcon }[] }[] = [
  { nombre: 'Mi local', secciones: [
    { id: 'establecimiento', nombre: 'Establecimiento', Icono: Store },
    { id: 'canales', nombre: 'Canales de venta', Icono: Waypoints },
    { id: 'datos', nombre: 'Cargar carta y datos', Icono: FileSpreadsheet },
  ] },
  { nombre: 'Operación', secciones: [
    { id: 'mesas', nombre: 'Mesas y reservas', Icono: LayoutGrid },
    { id: 'estaciones', nombre: 'Estaciones de producción', Icono: ChefHat },
    { id: 'notas', nombre: 'Notas a estación', Icono: MessageSquareText },
    { id: 'stock', nombre: 'Bodega y stock', Icono: Package },
    { id: 'cobro', nombre: 'Propinas, comprobantes y jornada', Icono: Receipt },
    { id: 'cierre', nombre: 'Cierre de caja', Icono: ClipboardCheck },
    { id: 'reparto', nombre: 'Delivery, retiro y apps', Icono: Truck },
  ] },
  { nombre: 'Este equipo', secciones: [
    ...(LOCAL ? [{ id: 'nube' as const, nombre: 'Servidor y equipos', Icono: Server }, { id: 'accesos' as const, nombre: 'Registro de accesos', Icono: ShieldAlert }] : []),
    { id: 'impresion', nombre: 'Impresión', Icono: Printer },
    ...(LOCAL ? [{ id: 'practica' as const, nombre: 'Práctica y puesta en marcha', Icono: FlaskConical }] : []),
    { id: 'respaldo', nombre: LOCAL ? 'Respaldos' : 'Pruebas y respaldo', Icono: DatabaseBackup },
  ] },
]

export function Configuracion() {
  const ruta = useRuta()[1]
  const elegida = GRUPOS.flatMap((g) => g.secciones).find((x) => x.id === ruta)?.id
  /** En pantallas anchas el menú y la sección se ven a la vez. */
  const visible = elegida ?? 'establecimiento'
  useEffect(() => { window.scrollTo(0, 0) }, [ruta])
  const s = useStore()
  const c = s.config
  const alertas = usePuerta((p) => p.alertas)
  const practica = usePuerta((p) => p.practica)
  const [nueva, setNueva] = useState('')
  const [borrar, setBorrar] = useState<string | null>(null)
  const [imprime, setImprime] = useState(imprimeAlEnviar)
  const recibe = usePreferencias()
  const archivo = useRef<HTMLInputElement>(null)
  const tipo = TIPOS.find((t) => t.id === c.tipo)!
  const activo = (k: Canal) => (k === 'app' ? conApps(c) : c.canales[k])

  const descargar = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(soloDatos(s))], { type: 'application/json' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `comanda-respaldo-${new Date().toISOString().slice(0, 10)}.json` })
    a.click()
    URL.revokeObjectURL(url)
  }

  const contenido: Record<Seccion, ReactNode> = {
    establecimiento: (
      <Panel titulo="Establecimiento">
        <div className="space-y-4">
          <Campo etiqueta="Nombre del local" value={c.nombreLocal} maxLength={50} onChange={(e) => s.configurar({ nombreLocal: e.target.value })} />
          <Lista etiqueta="Tipo de negocio" value={c.tipo} onChange={(e) => s.configurar({ tipo: e.target.value as TipoLocal })}>{TIPOS.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</Lista>
          <Boton variante="borde" className="w-full" onClick={async () => { if (await confirmar({ titulo: `¿Usar los ajustes típicos de ${tipo.nombre.toLowerCase()}?`, detalle: 'Cambia canales, apertura de mesa, alerta y hora de corte. Tu carta y tus mesas no se tocan.', accion: 'Usar ajustes' })) { s.configurar(tipo.ajustes); resultado(undefined, 'Ajustes aplicados') } }}>Usar ajustes típicos de {tipo.nombre.toLowerCase()}</Boton>
          <CampoNumero etiqueta="Aforo máximo" valor={c.aforoMaximo} onValor={(aforoMaximo) => s.configurar({ aforoMaximo })} ayuda={`Ahora hay ${ocupacion(s.cuentas)} personas sentadas. Al superar el aforo, el garzón ve un aviso al abrir mesa.`} />
        </div>
      </Panel>
    ),
    canales: (
      <Panel titulo="Canales activos" bajada="Lo que apagues desaparece del menú de todo el equipo.">
        {CANALES.map((k) => <Interruptor key={k.id} titulo={k.nombre} detalle={k.detalle} activo={activo(k.id)} onCambio={(v) => s.configurar({ canales: { ...c.canales, [k.id]: v } })} />)}
      </Panel>
    ),
    estaciones: (
      <Panel titulo="Estaciones de producción" bajada="Cada producto o parte de un combo llega a su estación. En Producción, cada comanda cambia de color según los minutos que lleva esperando.">
        <ul className="space-y-2">
          {s.estaciones.map((e) => (
            <li key={e.id} className="space-y-3 rounded-2xl border-2 border-linea p-3">
              <div className="flex items-center gap-2">
              <input aria-label="Nombre de la estación" defaultValue={e.nombre} maxLength={30} onBlur={(ev) => { if (ev.target.value !== e.nombre && !resultado(s.guardarEstacion(e.id, ev.target.value), 'Estación actualizada')) ev.target.value = e.nombre }} className="min-h-12 min-w-0 flex-1 rounded-xl border-2 border-linea bg-panel px-3 font-semibold" />
              <Boton variante="peligro" disabled={s.estaciones.length === 1} aria-label={`Eliminar ${e.nombre}`} onClick={() => setBorrar(e.id)}><Trash2 size={19} /></Boton>
              </div>
              <p className="cifra -mt-1 text-sm text-tinta2">{plural(s.productos.filter((p) => p.componentes.some((k) => k.estacionId === e.id)).length, 'producto', 'productos')}</p>
              <TiemposEstacion estacion={e} />
            </li>
          ))}
        </ul>
        <form className="mt-3 flex items-end gap-2 border-t border-linea pt-3" onSubmit={(e) => { e.preventDefault(); if (resultado(s.guardarEstacion(undefined, nueva), 'Estación creada')) setNueva('') }}>
          <Campo etiqueta="Nueva estación" className="flex-1" value={nueva} maxLength={30} placeholder="Ej. Parrilla" onChange={(e) => setNueva(e.target.value)} />
          <Boton type="submit">Crear</Boton>
        </form>
      </Panel>
    ),
    notas: <Frases />,
    mesas: (
      <Panel titulo="Mesas y reservas">
        <div className="space-y-5">
          <Opcion titulo="Apertura de mesa" valor={c.apertura} onCambio={(apertura) => s.configurar({ apertura })} opciones={[
            ['directa', 'Directa', 'Tocar una mesa libre abre el pedido con un comensal. Puedes sumar más después.'],
            ['comensales', 'Preguntar comensales', 'Pide cuántos son y sus apodos. Alimenta el aforo y facilita dividir la cuenta.'],
          ]} />
          <CampoNumero etiqueta="Puestos extra al unir mesas" valor={puestosExtra(c)} onValor={(n) => s.configurar({ puestosExtraUnion: Math.min(8, n) })} ayuda="Personas de más que caben en las cabeceras cuando se juntan dos o más mesas. Las mesas y sillas de cada una se definen en Mesas → Plano → Editar plano." />
          <CampoNumero etiqueta="Alerta de mesa sin pedidos (minutos)" valor={c.minutosAlerta} onValor={(n) => s.configurar({ minutosAlerta: Math.min(600, n) })} ayuda="Pasado este tiempo, la tarjeta de la mesa late suavemente y muestra cuánto lleva sin pedir." />
          <CampoNumero etiqueta="Bloqueo previo de reservas (minutos)" valor={c.reservaAntelacionMin} onValor={(n) => s.configurar({ reservaAntelacionMin: Math.min(1440, n) })} ayuda="Con esta anticipación la mesa se pinta morada." />
          <CampoNumero etiqueta="Espera de reservas (minutos)" valor={c.reservaToleranciaMin} onValor={(n) => s.configurar({ reservaToleranciaMin: Math.min(1440, n) })} ayuda="Si el cliente no llega en este plazo, la mesa vuelve a estar libre." />
        </div>
      </Panel>
    ),
    stock: (
      <Panel titulo="Bodega y stock">
        <div className="space-y-5">
          <Opcion titulo="Bodega" valor={c.bodega} onCambio={(bodega) => s.configurar({ bodega })} opciones={[
            ['unica', 'Única (central)', 'Todas las ventas descuentan de un solo stock.'],
            ['multi', 'Multi-bodega por estación', 'Cada estación descuenta de lo suyo y puedes transferir entre bodegas. El stock actual se reparte entre las estaciones que lo usan.'],
          ]} />
          <Opcion titulo="Cuando el stock llega a 0" valor={c.stockCero} onCambio={(stockCero) => s.configurar({ stockCero })} opciones={[
            ['bloquear', 'Bloquear el plato', 'Aparece «Agotado» en la carta y no se puede pedir.'],
            ['advertir', 'Solo advertir', 'Se marca «Sin stock», pero se puede vender. El stock queda en negativo.'],
          ]} />
          <div className="grid gap-4 border-t border-linea pt-4 sm:grid-cols-3">
            <CampoNumero etiqueta="Tolerancia al contar (±%)" valor={toleranciaConteo(c)} onValor={(n) => s.configurar({ toleranciaConteo: Math.min(100, n) })} ayuda="Si el conteo se aleja más que esto, pide un motivo. Cada insumo puede tener la suya." />
            <CampoNumero etiqueta="Rojo desde (% del mínimo)" valor={criticoDe(c)} onValor={(n) => s.configurar({ stockCriticoPct: Math.min(100, n) })} ayuda="Con 50, un mínimo de 2 kg se pone rojo al llegar a 1 kg. Lo agotado siempre es rojo." />
            <CampoNumero etiqueta="Avisar antes de vencer (días)" valor={diasAvisoDe(c)} onValor={(n) => s.configurar({ diasVencimiento: Math.min(60, n) })} ayuda="Usa las fechas de vencimiento anotadas en Compras." />
          </div>
        </div>
      </Panel>
    ),
    cobro: (
      <Panel titulo="Propinas, comprobantes y jornada">
        <div className="space-y-5">
          <Opcion titulo="Propinas" valor={c.propinas} onCambio={(propinas) => s.configurar({ propinas })} opciones={[
            ['comun', 'Fondo común', 'La caja muestra el total repartido por igual entre quienes atendieron.'],
            ['individual', 'Individual por garzón', 'La caja muestra lo que recibió cada garzón en sus mesas.'],
          ]} />
          <CampoNumero etiqueta="Propina sugerida (%)" valor={c.propinaPct} onValor={(n) => s.configurar({ propinaPct: Math.min(100, n) })} ayuda="Se muestra en el pedido, la pre-cuenta y el cobro." />
          <Opcion titulo="Comprobantes" valor={c.comprobantes} onCambio={(comprobantes) => s.configurar({ comprobantes })} opciones={[
            ['interno', 'Control interno', 'Imprime pre-cuenta y comprobante interno, sin validez tributaria.'],
            ['sii', 'Integración API SII Chile', 'Cada cuenta pagada queda en una cola de boletas. Aún no se envían: falta conectar un proveedor certificado.'],
          ]} />
          <Campo etiqueta="Hora de corte de la jornada" type="time" value={c.horaCorte} onChange={(e) => e.target.value && s.configurar({ horaCorte: e.target.value })} ayuda="Lo cobrado antes de esta hora suma a la jornada del día anterior." />
        </div>
      </Panel>
    ),
    cierre: (
      <Panel titulo="Cierre de caja">
        <div className="space-y-5">
          <Opcion titulo="Reporte de cierre" valor={c.cierre ?? 'jornada'} onCambio={(cierre) => s.configurar({ cierre })} opciones={[
            ['jornada', 'Uno por jornada', 'Suma todas las cajas del día. Sale al cerrar la última, con el arqueo de cada una.'],
            ['caja', 'Uno por caja', 'Cada caja emite su reporte al cerrar, solo con lo que cobró.'],
          ]} />
          <Interruptor titulo="Arqueo ciego" detalle="Quien cuenta el efectivo no ve cuánto debería haber hasta que cierra la caja." activo={c.arqueoCiego !== false} onCambio={(arqueoCiego) => s.configurar({ arqueoCiego })} />
        </div>
      </Panel>
    ),
    reparto: <ConfigurarReparto />,
    nube: <Nube />,
    accesos: <Accesos />,
    impresion: (
      <Panel titulo="Impresión" bajada="Solo afecta al celular, tablet o computador que estás usando.">
        <Interruptor titulo="Imprimir las comandas de todos los equipos" detalle="Las que lleguen de los celulares salen solas en este equipo. Enciéndelo en el que tiene la impresora y deja Comanda abierta ahí." activo={recibe.recibir} onCambio={(v) => { recibirComandas(v); setImprime(imprimeAlEnviar()) }} />
        {recibe.recibir && (
          <fieldset className="mb-3 rounded-xl bg-suave px-3 pt-3 pb-1">
            <legend className="sr-only">Estaciones que imprime este equipo</legend>
            <p className="text-sm text-tinta2">Estaciones que imprime este equipo:</p>
            {s.estaciones.map((e) => (
              <label key={e.id} className="flex min-h-12 items-center gap-3 font-semibold">
                <input type="checkbox" checked={!recibe.sinEstaciones.includes(e.id)} onChange={(x) => alternarEstacion(e.id, x.target.checked)} className="size-5 shrink-0 accent-(--accion)" /> {e.nombre}
              </label>
            ))}
          </fieldset>
        )}
        <Interruptor disabled={recibe.recibir} titulo="Imprimir comandas al enviar" detalle="Al enviar un pedido o cobrar una venta rápida se abre la impresión de 80 mm, una hoja por estación. Actívalo solo donde haya impresora." activo={imprime} onCambio={(v) => { guardarImprimeAlEnviar(v); setImprime(v) }} />
      </Panel>
    ),
    datos: <CargarDatos />,
    practica: <PracticaYPuesta />,
    respaldo: LOCAL ? <div className="space-y-4"><Respaldos /><Traspaso /></div> : (
      <Panel titulo="Pruebas y respaldo">
        <Interruptor titulo="Modo de pruebas" detalle="Permite cambiar de perfil desde el encabezado sin PIN. Apágalo antes de operar de verdad." activo={c.modoPruebas} onCambio={(modoPruebas) => s.configurar({ modoPruebas })} />
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Boton variante="borde" onClick={descargar}><Download size={20} /> Descargar respaldo</Boton>
          <Boton variante="borde" onClick={() => archivo.current?.click()}><Upload size={20} /> Cargar respaldo</Boton>
          <Boton variante="peligro" className="sm:col-span-2" onClick={async () => { if (await confirmar({ titulo: '¿Restablecer los datos de prueba?', detalle: 'Se borran ventas, mesas, carta y equipo de este dispositivo. Descarga un respaldo antes si los necesitas.', accion: 'Borrar y restablecer', peligro: true })) resultado(s.reiniciarDatos(), 'Datos de prueba restablecidos') }}><RotateCcw size={20} /> Restablecer datos de prueba</Boton>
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
    ),
  }
  const resumen: Record<Seccion, string> = {
    establecimiento: `${c.nombreLocal} · ${tipo.nombre}`,
    canales: CANALES.filter((k) => activo(k.id)).map((k) => CORTO[k.id]).join(', ') || 'Ninguno activo',
    estaciones: s.estaciones.map((e) => e.nombre).join(', '),
    notas: frasesDe(c).join(', ') || 'Solo texto libre',
    mesas: `${c.apertura === 'directa' ? 'Apertura directa' : 'Con comensales'} · alerta ${c.minutosAlerta} min`,
    stock: `${c.bodega === 'unica' ? 'Bodega única' : 'Bodega por estación'} · ${c.stockCero === 'bloquear' ? 'bloquea sin stock' : 'solo advierte'}`,
    cobro: `Propina ${c.propinaPct}% · corte ${c.horaCorte}`,
    cierre: `Un reporte por ${c.cierre ?? 'jornada'}${c.arqueoCiego === false ? '' : ' · arqueo ciego'}`,
    reparto: `Envío ${{ fijo: 'a precio fijo', sector: 'por sector', mano: 'a mano' }[repartoDe(c).cobro]} · ${plural(repartoDe(c).repartidores.length, 'repartidor', 'repartidores')}`,
    nube: s.sinc.soloLocal ? 'Operación 100% Local' : 'Comparte datos',
    accesos: alertas ? `${plural(alertas, 'aviso', 'avisos')} por revisar` : 'Ingresos, equipos e intentos rechazados',
    impresion: recibe.recibir ? 'Imprime lo de todos los equipos' : imprime ? 'Imprime al enviar' : 'Impresión manual',
    datos: `Excel y cartas listas · ${plural(s.productos.length, 'producto', 'productos')}`,
    practica: practica ? 'Modo práctica encendido' : 'Probar sin tocar lo real · borrar ventas de prueba',
    respaldo: LOCAL ? 'Copia diaria cifrada' : c.modoPruebas ? 'Modo de pruebas encendido' : 'Descargar o cargar datos',
  }

  return (
    <div className="mx-auto max-w-6xl p-3 sm:p-5 lg:grid lg:grid-cols-[20rem_1fr] lg:items-start lg:gap-6">
      <nav aria-label="Secciones de configuración" className={`space-y-4 ${elegida ? 'hidden lg:block' : ''}`}>
        <div>
          <h1 className="text-2xl">Configuración</h1>
          <p className="text-tinta2">Los cambios se guardan al instante.</p>
        </div>
        {GRUPOS.map((g) => (
          <section key={g.nombre} aria-label={g.nombre}>
            <h2 className="mb-1.5 px-1 text-sm text-tinta2">{g.nombre}</h2>
            <ul className="divide-y divide-linea overflow-hidden rounded-2xl bg-panel">
              {g.secciones.map(({ id, nombre, Icono }) => (
                <li key={id}>
                  <button
                    type="button" onClick={() => ir(`configuracion/${id}`)} aria-current={id === elegida ? 'page' : undefined}
                    className={`flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left active:bg-suave ${id === visible ? 'lg:bg-suave' : ''}`}
                  >
                    <Icono size={22} className="shrink-0" />
                    <span className="min-w-0 flex-1"><strong className="block">{nombre}</strong><span className="block truncate text-sm text-tinta2">{resumen[id]}</span></span>
                    <ChevronRight size={20} className="shrink-0 text-tinta2 lg:hidden" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
      <div className={`min-w-0 ${elegida ? '' : 'hidden lg:block'}`}>
        <Boton variante="suave" tam="sm" className="mb-3 bg-panel! lg:hidden" onClick={() => ir('configuracion')}><ArrowLeft size={18} /> Configuración</Boton>
        {contenido[visible]}
      </div>
      {borrar && <EliminarEstacion id={borrar} onCerrar={() => setBorrar(null)} />}
    </div>
  )
}

const MAX_FRASE = 40
function Frases() {
  const { config, configurar } = useStore()
  const frases = frasesDe(config)
  const [nueva, setNueva] = useState('')
  const guardar = (lista: string[], exito: string) => resultado(void configurar({ frasesEstacion: lista }), exito)
  /** El punto medio separa las frases dentro de una nota. */
  const limpiar = (x: string) => x.replace(/·/g, ' ').replace(/\s+/g, ' ').trim()
  const repetida = (x: string, menos = -1) => frases.some((f, i) => i !== menos && f.toLowerCase() === x.toLowerCase())
  const cambiar = (i: number, el: HTMLInputElement) => {
    const x = limpiar(el.value)
    if (x === frases[i]) { el.value = x; return }
    if (!x || repetida(x, i)) { resultado(x ? 'Esa frase ya está en la lista.' : 'La frase no puede quedar vacía. Para quitarla, usa el basurero.'); el.value = frases[i]; return }
    guardar(frases.map((f, n) => (n === i ? x : f)), 'Frase actualizada')
  }
  const agregar = () => {
    const x = limpiar(nueva)
    if (!x) return resultado('Escribe una frase.')
    if (repetida(x)) return resultado('Esa frase ya está en la lista.')
    guardar([...frases, x], 'Frase agregada')
    setNueva('')
  }
  return (
    <Panel titulo="Notas a estación" bajada="Frases listas que se eligen con un toque en «Nota a Estación / Tiempos», antes de enviar un pedido.">
      <ul className="space-y-2">
        {frases.map((f, i) => (
          <li key={f} className="flex items-center gap-2">
            <input aria-label={`Frase ${i + 1}`} defaultValue={f} maxLength={MAX_FRASE} onBlur={(e) => cambiar(i, e.target)} className="min-h-12 min-w-0 flex-1 rounded-xl border-2 border-linea bg-panel px-3 font-semibold" />
            <Boton variante="peligro" aria-label={`Quitar ${f}`} onClick={() => guardar(frases.filter((x) => x !== f), 'Frase quitada')}><Trash2 size={19} /></Boton>
          </li>
        ))}
      </ul>
      {!frases.length && <p className="text-tinta2">Sin frases, solo se podrá escribir texto libre.</p>}
      <form className="mt-3 flex items-end gap-2 border-t border-linea pt-3" onSubmit={(e) => { e.preventDefault(); agregar() }}>
        <Campo etiqueta="Nueva frase" className="flex-1" value={nueva} maxLength={MAX_FRASE} placeholder="Ej. Servir al final" onChange={(e) => setNueva(e.target.value)} />
        <Boton type="submit">Agregar</Boton>
      </form>
    </Panel>
  )
}

export function Opcion<T extends string>({ titulo, valor, opciones, onCambio }: { titulo: string; valor: T; opciones: [T, string, string][]; onCambio: (v: T) => void }) {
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

/** Cuándo una comanda de esta estación pasa a naranjo y a rojo. */
function TiemposEstacion({ estacion: e }: { estacion: Estacion }) {
  const guardar = useStore((s) => s.tiemposEstacion)
  const t = tiemposDe(e)
  const min = (a: number, b: number) => (a >= b ? `${b} min` : `${a} a ${b} min`)
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {([['naranjo', 'Naranjo desde'], ['rojo', 'Rojo desde']] as const).map(([k, nombre]) => (
        <div key={k} className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-semibold"><span className={`size-4 shrink-0 rounded-full ${k === 'rojo' ? 'bg-atrasada' : 'bg-ocupada'}`} />{nombre}</span>
          <Minutos key={t[k]} etiqueta={`${nombre}, ${e.nombre}`} valor={t[k]} onValor={(n) => guardar(e.id, ajustar(t, k, n))} />
        </div>
      ))}
      <p className="cifra grid grid-cols-3 overflow-hidden rounded-xl text-center text-sm font-bold sm:col-span-2" aria-label="Así se verá en Producción">
        <span className="bg-accion px-1 py-2 text-accion-tx">{min(0, t.naranjo - 1)}</span>
        <span className="bg-ocupada px-1 py-2 text-ocupada-tx">{min(t.naranjo, t.rojo - 1)}</span>
        <span className="bg-atrasada px-1 py-2 text-atrasada-tx">{t.rojo} min o más</span>
      </p>
    </div>
  )
}
/** Con botones para afinar, o se escribe el número. */
function Minutos({ etiqueta, valor, onValor }: { etiqueta: string; valor: number; onValor: (n: number) => void }) {
  const [v, setV] = useState(String(valor))
  const boton = 'grid size-11 shrink-0 place-items-center rounded-xl bg-suave active:scale-95'
  return (
    <div role="group" aria-label={etiqueta} className="flex shrink-0 items-center gap-1">
      <button type="button" aria-label="Un minuto menos" className={boton} onClick={() => onValor(valor - 1)}><Minus size={18} /></button>
      <input aria-label={`${etiqueta} (minutos)`} inputMode="numeric" value={v} maxLength={3} onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))}
        onBlur={() => { if (v && Number(v) !== valor) onValor(Number(v)); setV(String(valor)) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        className="cifra h-11 w-13 rounded-xl border-2 border-linea bg-panel text-center font-bold" />
      <button type="button" aria-label="Un minuto más" className={boton} onClick={() => onValor(valor + 1)}><Plus size={18} /></button>
    </div>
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
