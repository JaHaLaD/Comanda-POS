import { ChevronDown, ChevronRight, FileDown } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { CLIMAS, DIAS_SEMANA, diaSemana, sumarDias, verContexto } from '../../domain/dias'
import { CLASES, clasificar, efectos, horasDe, jornadasConClima, jornadasPorDia, MIN_DIAS, POCOS_DIAS, puntosCojos, type Clase, type Estadisticas as Datos } from '../../domain/estadisticas'
import { aCsv, hojasDe } from '../../domain/exportar'
import { jornadaDe } from '../../domain/tiempo'
import type { Clima } from '../../domain/types'
import { clp, num, plural } from '../../lib/formato'
import { escribirXlsx } from '../../lib/xlsx'
import { enviarYa, pedirEstadisticas } from '../../nube/estadisticas'
import { useStore } from '../../store'
import { resultado } from '../../ui/avisos'
import { useAhora } from '../../ui/hooks'
import { Boton, Campo, Chip, Lista, Modal, Pagina, Panel, Vacio } from '../../ui/kit'
import { ContextoDia, ICONO_CLIMA, useDia } from '../caja/ContextoDia'
import { Barra, Columnas, MapaCalor, Matriz, type Columna } from './Graficos'

const PERIODOS = [{ n: 7, nombre: '7 días' }, { n: 30, nombre: '30 días' }, { n: 90, nombre: '3 meses' }, { n: 365, nombre: '1 año' }]
const CON_CLIMA: Record<Clima, string> = { despejado: 'con cielo despejado', nublado: 'cuando está nublado', lluvia: 'con lluvia', viento: 'con viento' }
const verFecha = (j: string, o: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(`${j}T12:00`).toLocaleDateString('es-CL', o)

export function Estadisticas() {
  const corte = useStore((s) => s.config.horaCorte)
  const hoy = jornadaDe(useAhora(60_000), corte)
  const [periodo, setPeriodo] = useState(30)
  const [propio, setPropio] = useState({ desde: sumarDias(hoy, -29), hasta: hoy })
  const [desde, hasta] = periodo ? [sumarDias(hoy, 1 - periodo), hoy] : [propio.desde, propio.hasta]
  const [r, setR] = useState<{ clave: string; datos?: Datos; error?: string }>()
  const [vez, setVez] = useState(0)
  const clave = `${desde}|${hasta}|${vez}`
  const valido = !!desde && !!hasta && desde <= hasta && sumarDias(desde, 366) >= hasta
  useEffect(() => {
    if (!valido) return
    let vigente = true
    void pedirEstadisticas(desde, hasta).then((x) => { if (vigente) setR('error' in x ? { clave, error: x.error } : { clave, datos: x }) })
    return () => { vigente = false }
  }, [clave, desde, hasta, valido])
  const recargar = useCallback(() => setVez((n) => n + 1), [])
  const e = r?.datos
  return (
    <Pagina titulo="Estadísticas" bajada="Cuándo, dónde y qué se vende mejor en tu local." accion={e && e.dias.length > 0 ? <Exportar e={e} /> : undefined}>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Período">
        {PERIODOS.map((p) => <Chip key={p.n} activo={periodo === p.n} onClick={() => setPeriodo(p.n)}>{p.nombre}</Chip>)}
        <Chip activo={!periodo} onClick={() => { setPropio({ desde, hasta }); setPeriodo(0) }}>Elegir fechas</Chip>
      </div>
      {!periodo && (
        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <Campo etiqueta="Desde" type="date" max={hoy} value={propio.desde} onChange={(x) => setPropio({ ...propio, desde: x.target.value })} />
          <Campo etiqueta="Hasta" type="date" max={hoy} value={propio.hasta} onChange={(x) => setPropio({ ...propio, hasta: x.target.value })} />
        </div>
      )}
      {!valido ? <Vacio>Elige un período de hasta un año, con la primera fecha antes que la segunda.</Vacio>
        : r?.error && r.clave === clave ? <Vacio accion={<Boton onClick={recargar}>Reintentar</Boton>}>{r.error}</Vacio>
        : !e ? <p role="status" className="p-6 text-center text-tinta2">Calculando…</p>
        : <div aria-busy={r.clave !== clave} className={`space-y-4 ${r.clave !== clave ? 'opacity-60' : ''}`}>{e.dias.length ? <Tablero e={e} corte={corte} onCambio={recargar} /> : <Vacio>No hay ventas cerradas en este período.</Vacio>}</div>}
    </Pagina>
  )
}

function Tablero({ e, corte, onCambio }: { e: Datos; corte: string; onCambio: () => void }) {
  const ventas = e.dias.reduce((a, d) => a + d.ventas, 0)
  const cuentas = e.dias.reduce((a, d) => a + d.cuentas, 0)
  const { columnas, agrupado } = useMemo(() => porColumnas(e), [e])
  return (
    <>
      {e.dias.length < POCOS_DIAS && <p role="status" className="rounded-2xl border-2 border-linea bg-panel p-4"><strong>Todavía son pocos datos: {plural(e.dias.length, 'jornada', 'jornadas')} con ventas.</strong> Úsalo como referencia; con {POCOS_DIAS} o más, las conclusiones son más confiables.</p>}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([['Ventas', clp(ventas)], ['Promedio por jornada', clp(Math.round(ventas / e.dias.length))], ['Cuentas cerradas', num(cuentas)], ['Promedio por cuenta', clp(cuentas ? Math.round(ventas / cuentas) : 0)]] as const).map(([k, v]) => (
          <div key={k} className="min-w-0 rounded-2xl bg-panel p-4"><dt className="text-sm text-tinta2">{k}</dt><dd className="cifra text-xl font-extrabold break-words sm:text-2xl">{v}</dd></div>
        ))}
      </dl>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel titulo={agrupado ? 'Ventas por semana' : 'Ventas por jornada'}><Columnas key={e.desde + e.hasta} datos={columnas} ayuda="Toca una columna para ver el detalle." /></Panel>
        <Efectos e={e} />
        <Panel titulo="Días y horas" bajada="Venta promedio de productos, según la hora del pedido."><MapaCalor calor={e.calor} jornadas={jornadasPorDia(e)} horas={horasDe(e, corte)} /></Panel>
        <Zonas e={e} />
      </div>
      <IngenieriaMenu e={e} />
      <Dias e={e} onCambio={onCambio} />
    </>
  )
}

/** Con más de dos meses, las columnas diarias no se distinguen: se agrupan de lunes a domingo. */
function porColumnas(e: Datos): { columnas: Columna[]; agrupado: boolean } {
  const largo = (Date.parse(e.hasta) - Date.parse(e.desde)) / 86_400_000 + 1
  const de = new Map(e.dias.map((d) => [d.jornada, d]))
  const primero = e.dias[0].jornada
  if (largo <= 62) {
    const columnas: Columna[] = []
    for (let j = primero; j <= e.hasta; j = sumarDias(j, 1)) {
      const d = de.get(j)
      columnas.push({ id: j, nombre: verFecha(j), corto: verFecha(j, { day: 'numeric', month: 'numeric' }), valor: d?.ventas ?? 0, detalle: d ? [plural(d.cuentas, 'cuenta', 'cuentas'), verContexto(d)].filter(Boolean).join(' · ') : 'sin ventas' })
    }
    return { columnas, agrupado: false }
  }
  const columnas: Columna[] = []
  for (let l = sumarDias(primero, -diaSemana(primero)); l <= e.hasta; l = sumarDias(l, 7)) {
    const ds = e.dias.filter((d) => d.jornada >= l && d.jornada < sumarDias(l, 7))
    columnas.push({ id: l, nombre: `Semana del ${verFecha(l, { day: 'numeric', month: 'long' })}`, corto: verFecha(l, { day: 'numeric', month: 'numeric' }), valor: ds.reduce((a, d) => a + d.ventas, 0), detalle: plural(ds.length, 'jornada con ventas', 'jornadas con ventas') })
  }
  return { columnas, agrupado: true }
}

function Efectos({ e }: { e: Datos }) {
  const xs = efectos(e)
  const max = Math.max(...xs.map((x) => x.promedio), 1)
  return (
    <Panel titulo="Días especiales" bajada="Venta promedio por jornada de esos días, contra los demás.">
      {xs.length ? <ul className="space-y-3">{xs.slice(0, 8).map((x) => (
        <Barra key={x.nombre} nombre={x.nombre} valor={x.promedio} max={max} detalle={`${plural(x.dias, 'jornada', 'jornadas')} · ${x.cambio === undefined ? 'pocos datos para comparar' : x.cambio === 0 ? 'igual que los demás días' : `${Math.abs(x.cambio)}% ${x.cambio > 0 ? 'más' : 'menos'} que los demás días (${clp(x.otros)})`}`} />
      ))}</ul> : <p className="text-tinta2">Ningún día de este período tuvo algo especial.</p>}
    </Panel>
  )
}

function Zonas({ e }: { e: Datos }) {
  const n = jornadasConClima(e)
  const climas = (Object.keys(CLIMAS) as Clima[]).filter((c) => n[c])
  const cojos = puntosCojos(e)
  const max = Math.max(...e.zonas.flatMap((z) => climas.map((c) => (z.climas[c] ?? 0) / n[c]!)), 1)
  return (
    <Panel titulo="Zonas y clima" bajada="Venta promedio por jornada de las mesas de cada zona.">
      {!climas.length ? <p className="text-tinta2">Falta anotar el clima. Se elige al cerrar la caja, o más abajo en «Jornada por jornada».</p> : !e.zonas.length ? <p className="text-tinta2">No hubo ventas en mesas.</p> : (
        <div className="space-y-5">
          {cojos.length > 0 && <ul className="space-y-2">{cojos.slice(0, 4).map((c) => <li key={c.zona + c.clima} className="rounded-xl border-2 border-peligro p-3"><strong>{c.zona} vende {c.baja}% menos {CON_CLIMA[c.clima]}</strong><span className="block text-sm text-tinta2">{clp(c.promedio)} por jornada, contra {clp(c.otros)} con otro clima</span></li>)}</ul>}
          {e.zonas.map((z) => (
            <section key={z.nombre}>
              <h3 className="mb-2 font-bold">{z.nombre}</h3>
              <ul className="space-y-2">{climas.map((c) => { const I = ICONO_CLIMA[c]; return <Barra key={c} nombre={<span className="flex items-center gap-2"><I size={16} aria-hidden /> {CLIMAS[c]} <span className="text-sm text-tinta2">{plural(n[c]!, 'jornada', 'jornadas')}</span></span>} valor={Math.round((z.climas[c] ?? 0) / n[c]!)} max={max} /> })}</ul>
            </section>
          ))}
          {climas.some((c) => n[c]! < MIN_DIAS) && <p className="text-sm text-tinta2">Con menos de {MIN_DIAS} jornadas de un clima, el promedio puede ser casualidad.</p>}
        </div>
      )}
    </Panel>
  )
}

function IngenieriaMenu({ e }: { e: Datos }) {
  const [cat, setCat] = useState('')
  const [ver, setVer] = useState<Clase | 'sin_costo'>()
  const categorias = [...new Set(e.productos.map((p) => p.categoria))]
  const actual = categorias.includes(cat) ? cat : ''
  const menu = useMemo(() => clasificar(e.productos.filter((p) => !actual || p.categoria === actual)), [e, actual])
  return (
    <Panel titulo="Ingeniería de menú" bajada="Cuánto se vende cada producto y cuánto deja, sin IVA.">
      <Lista etiqueta="Comparar" className="mb-4 max-w-sm" value={actual} onChange={(x) => { setCat(x.target.value); setVer(undefined) }}>
        <option value="">Toda la carta</option>{categorias.map((c) => <option key={c} value={c}>Solo {c}</option>)}
      </Lista>
      {menu.filas.length < 4 ? <p className="rounded-xl bg-suave p-4">Para clasificar hacen falta al menos 4 productos con costo. Agrega su receta en <a className="font-semibold underline" href="#/carta">Carta</a> y el costo de los insumos en <a className="font-semibold underline" href="#/inventario">Inventario</a>.</p> : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Matriz key={actual} menu={menu} />
          <ul className="space-y-2">
            {(Object.keys(CLASES) as Clase[]).map((c) => {
              const xs = menu.filas.filter((p) => p.clase === c)
              return (
                <Plegable key={c} abierto={ver === c} onCambio={() => setVer(ver === c ? undefined : c)} titulo={CLASES[c].nombre} n={xs.length} detalle={CLASES[c].que}>
                  <p className="mb-2 text-sm font-semibold">{CLASES[c].consejo}</p>
                  <ul className="divide-y divide-linea">{xs.map((p) => <li key={p.id} className="flex justify-between gap-3 py-2"><span className="min-w-0 break-words">{p.nombre}<span className="block text-sm text-tinta2">{p.unidades ? plural(p.unidades, 'vendido', 'vendidos') : 'Sin ventas en el período'}</span></span><span className="cifra shrink-0 text-right font-bold">{clp(p.margen)}<span className="block text-sm font-normal text-tinta2">{p.margenPct !== undefined && `${p.margenPct}% · `}por unidad</span></span></li>)}</ul>
                </Plegable>
              )
            })}
          </ul>
        </div>
      )}
      {menu.sinCosto.length > 0 && (
        <ul className="mt-4"><Plegable abierto={ver === 'sin_costo'} onCambio={() => setVer(ver === 'sin_costo' ? undefined : 'sin_costo')} titulo="Sin costo conocido" n={menu.sinCosto.length} detalle="No tienen receta, así que no se sabe cuánto dejan">
          <ul className="divide-y divide-linea">{menu.sinCosto.map((p) => <li key={p.id} className="flex justify-between gap-3 py-2"><span className="min-w-0 break-words">{p.nombre}</span><span className="cifra shrink-0">{plural(p.unidades, 'vendido', 'vendidos')}</span></li>)}</ul>
        </Plegable></ul>
      )}
    </Panel>
  )
}

const Plegable = ({ titulo, n, detalle, abierto, onCambio, children }: { titulo: string; n: number; detalle: string; abierto: boolean; onCambio: () => void; children: React.ReactNode }) => (
  <li className="rounded-xl border-2 border-linea">
    <button type="button" aria-expanded={abierto} disabled={!n} onClick={onCambio} className="flex w-full items-center gap-3 p-3 text-left"><strong className="cifra w-10 shrink-0 text-center text-2xl">{n}</strong><span className="min-w-0 flex-1"><strong className="block">{titulo}</strong><span className="block text-sm text-tinta2">{detalle}</span></span>{n > 0 && <ChevronDown size={20} aria-hidden className={abierto ? 'rotate-180' : ''} />}</button>
    {abierto && n > 0 && <div className="max-h-96 overflow-y-auto border-t border-linea p-3">{children}</div>}
  </li>
)

function Dias({ e, onCambio }: { e: Datos; onCambio: () => void }) {
  const [editar, setEditar] = useState<string>()
  const [cuantos, setCuantos] = useState(7)
  const sinClima = e.dias.filter((d) => !d.clima).length
  const lista = [...e.dias].reverse()
  return (
    <Panel titulo="Jornada por jornada" bajada={sinClima ? `${plural(sinClima, 'jornada no tiene', 'jornadas no tienen')} clima anotado. Toca una para completarla.` : 'Toca una para corregir el clima o los eventos.'}>
      <ul className="divide-y divide-linea">
        {lista.slice(0, cuantos).map((d) => (
          <li key={d.jornada}><button type="button" onClick={() => setEditar(d.jornada)} className="flex w-full items-center gap-3 py-3 text-left">
            <span className="min-w-0 flex-1"><strong className="block">{verFecha(d.jornada, { weekday: 'long', day: 'numeric', month: 'short' })}</strong><span className="block text-sm text-tinta2">{[!d.clima && 'Sin clima', verContexto(d), plural(d.cuentas, 'cuenta', 'cuentas')].filter(Boolean).join(' · ')}</span></span>
            <strong className="cifra">{clp(d.ventas)}</strong><ChevronRight size={20} aria-hidden className="shrink-0 text-tinta2" />
          </button></li>
        ))}
      </ul>
      {lista.length > cuantos && <Boton variante="borde" className="mt-3 w-full" onClick={() => setCuantos(cuantos + 30)}>Ver más jornadas</Boton>}
      {editar && <EditarDia key={editar} jornada={editar} onCerrar={() => setEditar(undefined)} onCambio={onCambio} />}
    </Panel>
  )
}

function EditarDia({ jornada, onCerrar, onCambio }: { jornada: string; onCerrar: () => void; onCambio: () => void }) {
  const [dia, setDia] = useDia(jornada)
  const guardarDia = useStore((s) => s.guardarDia)
  const guardar = async () => {
    if (!resultado(guardarDia(dia), 'Día guardado')) return
    onCerrar()
    // El PC suma con lo que ya recibió: primero se envía el cambio.
    await enviarYa()
    onCambio()
  }
  return (
    <Modal titulo={`${DIAS_SEMANA[diaSemana(jornada)][0].toUpperCase()}${DIAS_SEMANA[diaSemana(jornada)].slice(1)} ${verFecha(jornada, { day: 'numeric', month: 'long' })}`} onCerrar={onCerrar} ancho="max-w-md" pie={<Boton tam="lg" className="w-full" onClick={() => void guardar()}>Guardar</Boton>}>
      <ContextoDia dia={dia} onDia={setDia} />
    </Modal>
  )
}

function Exportar({ e }: { e: Datos }) {
  const [abierto, setAbierto] = useState(false)
  const hojas = hojasDe(e)
  const bajar = (partes: BlobPart, tipo: string, nombre: string) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([partes], { type: tipo }))
    a.download = nombre
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
    setAbierto(false)
  }
  const base = `comanda-estadisticas-${e.desde}-a-${e.hasta}`
  return (
    <>
      <Boton onClick={() => setAbierto(true)}><FileDown size={20} /> Exportar</Boton>
      {abierto && (
        <Modal titulo="Exportar estadísticas" bajada={`Del ${verFecha(e.desde)} al ${verFecha(e.hasta)}`} onCerrar={() => setAbierto(false)} ancho="max-w-md">
          <Boton tam="lg" className="w-full" onClick={() => bajar(escribirXlsx(hojas), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `${base}.xlsx`)}>Excel con todas las tablas</Boton>
          <h3 className="mt-6 mb-2 font-bold">O una tabla en CSV</h3>
          <div className="grid grid-cols-2 gap-2">{hojas.map((h) => <Boton key={h.nombre} variante="borde" onClick={() => bajar(aCsv(h), 'text/csv;charset=utf-8', `${base}-${h.nombre.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(/ /g, '-')}.csv`)}>{h.nombre}</Boton>)}</div>
        </Modal>
      )}
    </>
  )
}
