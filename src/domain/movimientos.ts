import type { Compra, Datos } from './types'

/**
 * Cada acción se guarda como un movimiento: la lista exacta de lo que cambió. El servidor los aplica en orden y una
 * sola vez (servidor/nucleo.ts); las mismas reglas de aquí permiten volver a poner lo pendiente encima.
 */
export type Paso = string | { id: string }
export interface Cambio {
  t: string
  id: string
  op: 'alta' | 'baja' | 'poner' | 'quitar' | 'sumar'
  ruta?: Paso[]
  v?: unknown
  /** El elemento nuevo va al principio de la lista. */
  ini?: boolean
  /** Estado que tenía la línea: si otro equipo ya la cambió, el servidor rechaza el movimiento. */
  si?: string
  /** Líneas enviadas que veía quien cerró la cuenta: si llegaron más, la cuenta sigue abierta. */
  n?: number
}
export interface Movimiento {
  id: string
  fecha: string
  usuarioId: string
  cambios: Cambio[]
}
export interface Fila {
  t: string
  id: string
  borrado?: boolean
  orden?: number
  datos?: Record<string, unknown>
}

/** Lista de la app → tabla del servidor. Personas y perfiles van aparte, con PIN y permisos. */
export const TABLAS = {
  config: 'config', turnos: 'turnos', autorizaciones: 'autorizaciones', estaciones: 'estaciones', insumos: 'insumos',
  movimientosStock: 'movimientos_stock', categorias: 'categorias', productos: 'productos', promociones: 'promociones', zonas: 'zonas',
  compras: 'compras', cierres: 'cierres', salidas: 'salidas', dias: 'dias',
  mesas: 'mesas', reservas: 'reservas', comandas: 'comandas', cuentas: 'cuentas', cajas: 'cajas',
} as const satisfies Partial<Record<keyof Datos, string>>
type Clave = keyof typeof TABLAS
const CLAVES = Object.keys(TABLAS) as Clave[]
const CLAVE_DE = Object.fromEntries(CLAVES.map((k) => [TABLAS[k], k])) as Record<string, Clave>
/** En estas, dos personas pueden tocar partes distintas a la vez: se compara elemento por elemento. */
const COMPARTIDAS: Clave[] = ['cuentas', 'comandas', 'cajas', 'salidas']

type Objeto = Record<string, unknown>
type ConId = Objeto & { id: string }
const esObjeto = (x: unknown): x is Objeto => typeof x === 'object' && x !== null && !Array.isArray(x)
const esLista = (x: unknown): x is ConId[] => Array.isArray(x) && x.every((e) => esObjeto(e) && typeof e.id === 'string')
const igual = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)
const redondear = (n: number) => Math.round(n * 1e6) / 1e6

function comparar(a: unknown, b: unknown, ruta: Paso[], profundo: boolean, emitir: (c: Omit<Cambio, 't' | 'id'>) => void): void {
  if (a === b) return
  if (esObjeto(a) && esObjeto(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const [x, y] = [a[k], b[k]]
      if (x === y) continue
      const r = [...ruta, k]
      if (y === undefined) emitir({ op: 'quitar', ruta: r })
      else if (x === undefined) emitir({ op: 'poner', ruta: r, v: y })
      else if (profundo) comparar(x, y, r, true, emitir)
      else if (!igual(x, y)) emitir({ op: 'poner', ruta: r, v: y })
    }
  } else if (profundo && esLista(a) && esLista(b)) {
    const antes = new Map(a.map((x) => [x.id, x]))
    const ahora = new Set(b.map((x) => x.id))
    for (const x of a) if (!ahora.has(x.id)) emitir({ op: 'baja', ruta: [...ruta, { id: x.id }] })
    b.forEach((y, i) => {
      const x = antes.get(y.id)
      const r = [...ruta, { id: y.id }]
      if (x) comparar(x, y, r, true, emitir)
      else emitir({ op: 'alta', ruta: r, v: y, ...(i === 0 && a.length > 0 && { ini: true }) })
    })
  } else if (!igual(a, b)) emitir({ op: 'poner', ruta, v: b })
}

/** El modo de pruebas es de cada equipo: no viaja. */
function filasDe(d: Datos, k: Clave): ConId[] {
  if (k !== 'config') return (d[k] ?? []) as unknown as ConId[]
  const { modoPruebas: _, ...config } = d.config
  return [{ id: 'config', ...config }]
}
const enviadas = (c: ConId) => (c.lineas as { estado: string }[]).filter((l) => l.estado !== 'borrador').length

export function diferencias(antes: Datos, ahora: Datos): Cambio[] {
  const cambios: Cambio[] = []
  for (const k of CLAVES) {
    if (antes[k] === ahora[k]) continue
    const t = TABLAS[k]
    const [a, b] = [filasDe(antes, k), filasDe(ahora, k)]
    const previas = new Map(a.map((x) => [x.id, x]))
    for (const y of b) {
      const x = previas.get(y.id)
      previas.delete(y.id)
      if (x === y) continue
      if (!x) { cambios.push({ t, id: y.id, op: 'alta', v: y }); continue }
      if (k === 'insumos') {
        const { stock: s0, ...x0 } = x as ConId & { stock: Record<string, number> }
        const { stock: s1, ...y0 } = y as ConId & { stock: Record<string, number> }
        comparar(x0, y0, [], false, (c) => cambios.push({ t, id: y.id, ...c }))
        for (const b0 of new Set([...Object.keys(s0), ...Object.keys(s1)]))
          if (s1[b0] === undefined) cambios.push({ t, id: y.id, op: 'quitar', ruta: ['stock', b0] })
          else if (s1[b0] !== s0[b0] || s0[b0] === undefined) cambios.push({ t, id: y.id, op: 'sumar', ruta: ['stock', b0], v: redondear(s1[b0] - (s0[b0] ?? 0)) })
        continue
      }
      comparar(x, y, [], COMPARTIDAS.includes(k), (c) => {
        const r = c.ruta!
        const extra: Partial<Cambio> = {}
        if (k === 'cuentas' && r[0] === 'lineas' && r[2] === 'estado') {
          const linea = (x.lineas as ConId[]).find((l) => l.id === (r[1] as ConId).id)
          extra.si = linea!.estado as string
        }
        if (k === 'cuentas' && r[0] === 'estado' && (y.estado === 'cerrada' || y.estado === 'anulada')) extra.n = enviadas(y)
        cambios.push({ t, id: y.id, ...c, ...extra })
      })
    }
    // El historial de stock se recorta en el equipo por espacio: eso no es borrar.
    if (k !== 'movimientosStock') for (const id of previas.keys()) cambios.push({ t, id, op: 'baja' })
  }
  return cambios
}

/** Misma regla que privado.aplicar_en: si cambia una, cambia la otra. */
export function aplicarEn(d: unknown, ruta: Paso[], c: Pick<Cambio, 'op' | 'v' | 'ini'>): unknown {
  const [seg, ...resto] = ruta
  const ultimo = !resto.length
  if (typeof seg === 'object') {
    const lista = (Array.isArray(d) ? d : []) as ConId[]
    const i = lista.findIndex((x) => x.id === seg.id)
    if (i < 0) return c.op !== 'alta' || !ultimo ? lista : c.ini ? [c.v, ...lista] : [...lista, c.v]
    if (ultimo) return c.op === 'baja' ? lista.filter((_, n) => n !== i) : lista
    return lista.map((x, n) => (n === i ? aplicarEn(x, resto, c) : x))
  }
  const o: Objeto = esObjeto(d) ? { ...d } : {}
  if (!ultimo) return !(seg in o) && (c.op === 'quitar' || c.op === 'baja') ? o : { ...o, [seg]: aplicarEn(o[seg], resto, c) }
  if (c.op === 'quitar') delete o[seg]
  else o[seg] = c.op === 'sumar' ? redondear(Number(o[seg] ?? 0) + (c.v as number)) : c.v
  return o
}

/** Las listas con fecha se ordenan igual en todos los equipos; las demás usan el lugar que dio el servidor. */
const POR_FECHA: Partial<Record<Clave, [string, 1 | -1]>> = {
  cuentas: ['abiertaEn', 1], comandas: ['creadaEn', 1], cajas: ['abiertaEn', -1], turnos: ['inicio', -1], autorizaciones: ['fecha', -1], movimientosStock: ['fecha', -1], compras: ['fecha', -1], cierres: ['fecha', -1], salidas: ['fecha', -1],
}
const MAX_STOCK = 500
const DIAS_8 = 8 * 86_400_000
/** Las de los últimos 90 días, las que esperan nota de crédito y las que tienen algo por vencer. */
const compraVigente = (c: Compra, ahora: number) => ahora - Date.parse(c.fecha) < 90 * 86_400_000 || (c.incompleta && !c.reclamo)
  || c.lineas.some((l) => l.vence && !c.agotadas?.includes(l.id) && Date.parse(l.vence) > ahora - 30 * 86_400_000)

/** Deja las filas como las tiene el servidor y vuelve a poner encima lo que este equipo aún no envía. */
export function recibir(d: Datos, filas: Fila[], pendientes: Movimiento[], orden: Record<string, number>, ahora = Date.now()): Partial<Datos> {
  const porClave = new Map<Clave, Map<string, ConId | null>>()
  for (const f of filas) {
    const k = CLAVE_DE[f.t]
    if (!k) continue
    if (!porClave.has(k)) porClave.set(k, new Map())
    porClave.get(k)!.set(f.id, f.borrado || !f.datos ? null : ({ ...f.datos, id: f.id }))
  }
  for (const c of pendientes.flatMap((m) => m.cambios)) {
    const mapa = porClave.get(CLAVE_DE[c.t])
    if (!mapa?.has(c.id)) continue
    const x = mapa.get(c.id)!
    if (!c.ruta?.length) mapa.set(c.id, c.op === 'baja' ? null : (x ?? (c.v as ConId)))
    else if (x) mapa.set(c.id, aplicarEn(x, c.ruta, c) as ConId)
  }
  const nuevo: Partial<Datos> = {}
  for (const [k, mapa] of porClave) {
    if (k === 'config') {
      const x = mapa.get('config')
      if (x) { const { id: _, ...config } = x; nuevo.config = { ...config, modoPruebas: d.config.modoPruebas } as unknown as Datos['config'] }
      continue
    }
    let lista: ConId[] = []
    for (const x of filasDe(d, k)) {
      const y = mapa.has(x.id) ? mapa.get(x.id) : x
      mapa.delete(x.id)
      if (y) lista.push(y)
    }
    for (const y of mapa.values()) if (y) lista.push(y)
    const fecha = POR_FECHA[k]
    if (fecha) lista.sort((a, b) => fecha[1] * String(a[fecha[0]]).localeCompare(String(b[fecha[0]])))
    else if (k !== 'reservas') lista.sort((a, b) => (orden[a.id] ?? Infinity) - (orden[b.id] ?? Infinity) || 0)
    if (k === 'movimientosStock') lista = lista.slice(0, MAX_STOCK)
    // Lo cerrado hace días queda en el servidor: el celular tiene poco espacio.
    if (k === 'cuentas') lista = lista.filter((c) => !c.cerradaEn || ahora - Date.parse(c.cerradaEn as string) < DIAS_8)
    if (k === 'compras') lista = (lista as unknown as Compra[]).filter((c) => compraVigente(c, ahora)) as unknown as ConId[]
    ;(nuevo as Objeto)[k] = lista
  }
  if (nuevo.comandas || nuevo.cuentas) {
    const vivas = new Set((nuevo.cuentas ?? d.cuentas).map((c) => c.id))
    nuevo.comandas = (nuevo.comandas ?? d.comandas).filter((k) => vivas.has(k.cuentaId) || ahora - Date.parse(k.creadaEn) < DIAS_8)
    nuevo.contadores = {
      cuenta: Math.max(d.contadores.cuenta, ...(nuevo.cuentas ?? d.cuentas).map((c) => c.folio)),
      comanda: Math.max(d.contadores.comanda, ...nuevo.comandas.map((k) => k.numero)),
    }
  }
  return nuevo
}

/** Listas vacías para descargar todo de nuevo; solo queda lo que este equipo aún no envía. */
export function vaciar(d: Datos, pendientes: Movimiento[]): Partial<Datos> {
  const vacio = Object.fromEntries(CLAVES.filter((k) => k !== 'config').map((k) => [k, []])) as Partial<Datos>
  const altas = pendientes.flatMap((m) => m.cambios).filter((c) => c.op === 'alta' && !c.ruta?.length)
  return { ...vacio, ...recibir({ ...d, ...vacio }, altas.map((c) => ({ t: c.t, id: c.id, borrado: true })), pendientes, {}) }
}

/** Todo lo que hay en el equipo, en partes chicas para que una mala señal no obligue a empezar de cero. */
export function cargaInicial(d: Datos, porParte = 40): Cambio[][] {
  // CLAVES pone las comandas antes que las cuentas: así ninguna comanda vieja reabre una cuenta cerrada.
  const altas = CLAVES.flatMap((k) => filasDe(d, k).map((x): Cambio => ({ t: TABLAS[k], id: x.id, op: 'alta', v: x })))
  return Array.from({ length: Math.ceil(altas.length / porParte) }, (_, i) => altas.slice(i * porParte, (i + 1) * porParte))
}

/** Para explicarle a una persona qué no se aplicó. */
export function describir(m: Movimiento): string {
  const de = (t: string, campo?: string) => m.cambios.find((c) => c.t === t && c.op === 'alta' && c.ruta?.[0] === campo)?.v as Objeto | undefined
  const [pago, comanda] = [de('cuentas', 'pagos'), de('comandas')]
  const salida = m.cambios.find((c) => c.t === 'salidas')
  if (salida) return salida.op === 'alta' ? 'Salida de reparto' : 'Rendición de reparto'
  if (pago) return `Pago de $${Number(pago.monto).toLocaleString('es-CL')} (${pago.etiqueta})`
  if (comanda) return `Pedido a ${comanda.destino}: ${(comanda.items as { cantidad: number; nombre: string }[]).map((i) => `${i.cantidad} ${i.nombre}`).join(', ')}`
  const compra = de('compras')
  if (compra) return `Compra a ${compra.proveedor}${compra.numero ? ` N° ${compra.numero}` : ''}`
  if (de('cierres') || m.cambios.some((c) => c.t === 'cajas' && c.ruta?.[0] === 'cerradaEn')) return 'Cierre de caja'
  const c = m.cambios.find((x) => x.t === 'cuentas') ?? m.cambios[0]
  const nombres: Record<string, string> = {
    cuentas: 'una cuenta', comandas: 'una comanda', config: 'la configuración', insumos: 'el inventario', productos: 'la carta', categorias: 'la carta',
    promociones: 'las promociones', mesas: 'el plano', zonas: 'el plano', reservas: 'una reserva', cajas: 'la caja', autorizaciones: 'una autorización', estaciones: 'las estaciones', compras: 'una compra', cierres: 'un cierre', salidas: 'una salida de reparto', dias: 'el contexto del día',
  }
  if (c?.t === 'cuentas' && c.ruta?.[0] === 'estado') return 'Cierre de una cuenta'
  return `Cambio en ${nombres[c?.t] ?? 'los datos'}`
}
