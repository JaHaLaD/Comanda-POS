import { desglose, totalLinea } from './cuenta'
import { repartir } from './dinero'
import { alertasDe, fechaLocal, lotes, verCantidad } from './insumos'
import { ANCHO, centrar, conSangria, cortar } from './ticket'
import { jornadaDe } from './tiempo'
import type { Arqueo, Caja, Canal, Cierre, Cuenta, Datos, MetodoPago, Pago } from './types'
import { clp, fechaHora } from '../lib/formato'

/** Reporte de cierre: se calcula una vez, al cerrar, y queda guardado tal cual. */

export const NOMBRE_CANAL: Record<Canal, string> = { mesa: 'Mesas', mostrador: 'Mostrador', delivery: 'Delivery', retiro: 'Retiro', habitacion: 'Habitaciones' }
export const NOMBRE_METODO: Record<MetodoPago, string> = { efectivo: 'Efectivo', debito: 'Débito', credito: 'Crédito', transferencia: 'Transferencia', habitacion: 'A la habitación' }
/** Lo que vence dentro de este plazo es urgente en el reporte. */
const DIAS_URGENTE = 2

const total = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0)
export const alcanceDe = (d: Pick<Datos, 'config'>) => d.config.cierre ?? 'jornada'
export const esCiego = (d: Pick<Datos, 'config'>) => d.config.arqueoCiego !== false

export function arqueoDe(caja: Caja, pagos: Pago[]): Arqueo {
  const ef = pagos.filter((p) => p.cajaId === caja.id && p.metodo === 'efectivo')
  const mov = (t: 'ingreso' | 'retiro') => total(caja.movimientos.filter((m) => m.tipo === t), (m) => m.monto)
  const a = { inicial: caja.inicial, ventas: total(ef, (p) => p.monto), propinas: total(ef, (p) => p.propina), redondeo: total(ef, (p) => p.redondeo), ingresos: mov('ingreso'), retiros: mov('retiro') }
  return { id: caja.id, abiertaEn: caja.abiertaEn, cerradaEn: caja.cerradaEn!, cerradaPor: caja.cerradaPor!, ...a, esperado: a.inicial + a.ventas + a.propinas + a.redondeo + a.ingresos - a.retiros, contado: caja.contado ?? 0 }
}

/** A quién le toca cada peso de propina, según el modo del local. */
export function propinasDe(pagos: { p: Pago; c: Cuenta }[], modo: 'comun' | 'individual'): { usuarioId: string; monto: number }[] {
  const por = new Map<string, number>()
  for (const { p, c } of pagos) por.set(c.garzonId, (por.get(c.garzonId) ?? 0) + p.propina)
  const lista = [...por].sort((a, b) => b[1] - a[1])
  if (modo === 'individual') return lista.map(([usuarioId, monto]) => ({ usuarioId, monto }))
  const partes = repartir(total(lista, (x) => x[1]), lista.map(() => 1))
  return lista.map(([usuarioId], i) => ({ usuarioId, monto: partes[i] }))
}

/** Una cuenta es de la caja donde se terminó de pagar; si no pagó nada (cortesía), de la que estaba abierta al cerrarla. */
function cajaDe(c: Cuenta, cajas: Caja[]): string | undefined {
  if (c.pagos.length) return c.pagos.reduce((a, p) => (p.fecha > a.fecha ? p : a)).cajaId
  return cajas.find((k) => c.cerradaEn && c.cerradaEn >= k.abiertaEn && (!k.cerradaEn || c.cerradaEn <= k.cerradaEn))?.id
}

function productosDe(cuentas: Cuenta[], d: Datos): Cierre['productos'] {
  const por = new Map<string, Map<string, { nombre: string; cantidad: number; monto: number }>>()
  for (const l of cuentas.flatMap((c) => c.lineas).filter((x) => x.estado === 'comandada')) {
    const cat = d.categorias.find((k) => k.id === d.productos.find((p) => p.id === l.productoId)?.categoriaId)?.nombre ?? 'Otros'
    if (!por.has(cat)) por.set(cat, new Map())
    const items = por.get(cat)!
    const x = items.get(l.nombre) ?? { nombre: l.nombre, cantidad: 0, monto: 0 }
    items.set(l.nombre, { ...x, cantidad: x.cantidad + l.cantidad, monto: x.monto + totalLinea(l) })
  }
  return [...por].map(([categoria, m]) => {
    const items = [...m.values()].sort((a, b) => b.cantidad - a.cantidad || b.monto - a.monto)
    return { categoria, items, cantidad: total(items, (x) => x.cantidad), monto: total(items, (x) => x.monto) }
  }).sort((a, b) => b.monto - a.monto)
}

function inventarioDe(d: Datos, hoy: string): Cierre['inventario'] {
  const { reponer } = alertasDe(d.insumos, d.compras, d.config, hoy)
  const de = (nivel: 'bajo' | 'critico') => reponer.filter((x) => x.nivel === nivel).map((x) => ({
    nombre: x.insumo.nombre, agotado: x.stock <= 0, stock: verCantidad(x.stock, x.insumo.unidad), minimo: verCantidad(x.insumo.minimo, x.insumo.unidad), comprar: verCantidad(x.comprar, x.insumo.unidad),
  }))
  return {
    insumos: d.insumos.length, bajos: de('bajo'), criticos: de('critico'),
    porVencer: lotes(d.insumos, d.compras, hoy).filter((l) => l.dias <= DIAS_URGENTE).map((l) => ({ nombre: l.insumo.nombre, cantidad: verCantidad(l.quedan, l.insumo.unidad), vence: l.vence, dias: l.dias })),
  }
}

const pagosEn = (d: Pick<Datos, 'cuentas'>, ids: string[]) => d.cuentas.flatMap((c) => c.pagos.map((p) => ({ p, c }))).filter((x) => ids.includes(x.p.cajaId))

export function armarCierre(d: Datos, o: { id: string; cajaId: string; usuarioId: string; ahora: Date }): Cierre {
  const caja = d.cajas.find((c) => c.id === o.cajaId)!
  const jornada = jornadaDe(new Date(caja.abiertaEn), d.config.horaCorte)
  const alcance = alcanceDe(d)
  const cajas = d.cajas.filter((c) => c.cerradaEn && (alcance === 'caja' ? c.id === caja.id : jornadaDe(new Date(c.abiertaEn), d.config.horaCorte) === jornada)).sort((a, b) => a.abiertaEn.localeCompare(b.abiertaEn))
  const ids = cajas.map((c) => c.id)
  const pagos = pagosEn(d, ids)
  const cuentas = d.cuentas.filter((c) => c.estado === 'cerrada' && ids.includes(cajaDe(c, d.cajas) ?? ''))
  const lineas = cuentas.flatMap((c) => c.lineas)
  const nombre = (id: string) => d.usuarios.find((u) => u.id === id)?.nombre ?? id
  const suma = <K extends string>(clave: (x: (typeof pagos)[number]) => K) => {
    const m = new Map<K, { ventas: number; propinas: number; redondeo: number }>()
    for (const x of pagos) {
      const a = m.get(clave(x)) ?? { ventas: 0, propinas: 0, redondeo: 0 }
      m.set(clave(x), { ventas: a.ventas + x.p.monto, propinas: a.propinas + x.p.propina, redondeo: a.redondeo + x.p.redondeo })
    }
    return [...m].sort((a, b) => b[1].ventas - a[1].ventas)
  }
  const anuladas = lineas.filter((l) => l.estado === 'anulada')
  const vendidas = lineas.filter((l) => l.estado === 'comandada')
  return {
    id: o.id, fecha: o.ahora.toISOString(), jornada, alcance, usuarioId: o.usuarioId, responsable: nombre(o.usuarioId), local: d.config.nombreLocal,
    arqueos: cajas.map((c) => { const a = arqueoDe(c, pagos.map((x) => x.p)); return { ...a, cerradaPor: nombre(a.cerradaPor), esperado: c.esperado ?? a.esperado } }),
    ventas: total(pagos, (x) => x.p.monto), propina: total(pagos, (x) => x.p.propina), cuentas: cuentas.length,
    medios: suma((x) => x.p.metodo).map(([metodo, v]) => ({ metodo, ...v })),
    canales: suma((x) => x.c.canal).map(([canal, v]) => ({ canal, monto: v.ventas })),
    propinas: { modo: d.config.propinas, personas: propinasDe(pagos.filter((x) => x.p.propina > 0), d.config.propinas).map((x) => ({ nombre: nombre(x.usuarioId), monto: x.monto })) },
    descuentos: total(vendidas, (l) => { const x = desglose(l); return x.item + x.cuenta + x.personal }),
    anulados: { cantidad: total(anuladas, (l) => l.cantidad), monto: total(anuladas, (l) => l.cantidad * l.precioUnit) },
    productos: productosDe(cuentas, d), inventario: inventarioDe(d, fechaLocal(o.ahora)),
  }
}

export const diferenciaDe = (c: Cierre) => total(c.arqueos, (a) => a.contado - a.esperado)
/** Cobros que llegaron de un equipo sin conexión cuando la caja ya estaba cerrada. */
export const cobrosTardios = (c: Cierre, d: Pick<Datos, 'cuentas'>, ahora = Date.now()) =>
  // Pasados unos días el equipo ya no guarda todas las cuentas y no se puede comparar.
  ahora - Date.parse(c.fecha) < 5 * 86_400_000 ? Math.max(0, total(pagosEn(d, c.arqueos.map((a) => a.id)), (x) => x.p.monto) - c.ventas) : 0

export const verJornada = (j: string) => new Date(`${j}T12:00`).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })
export const venceEn = (dias: number) => (dias < 0 ? 'VENCIDO' : dias === 0 ? 'vence HOY' : dias === 1 ? 'vence mañana' : `vence en ${dias} días`)
export const verDiferencia = (n: number) => (n === 0 ? 'Cuadra' : `${n > 0 ? 'Sobran' : 'Faltan'} ${clp(Math.abs(n))}`)

/** Reporte en texto de 40 columnas para la impresora térmica: sin colores, todo se entiende por palabras y símbolos. */
export function textoCierre(c: Cierre): string {
  const doble = '='.repeat(ANCHO)
  const fina = '-'.repeat(ANCHO)
  const fila = (a: string, n: number, inicio = '') => {
    const monto = clp(n).replace('−', '-')
    const ls = conSangria(a, inicio)
    const ultima = ls.pop()!
    return ultima.length + 1 + monto.length <= ANCHO ? [...ls, ultima.padEnd(ANCHO - monto.length) + monto] : [...ls, ultima, monto.padStart(ANCHO)]
  }
  const titulo = (t: string) => [doble, ...cortar(t, ANCHO).map(centrar), doble]
  const i = c.inventario
  const lista = (xs: Cierre['inventario']['bajos']) => xs.flatMap((x) => [
    ...conSangria(`${x.nombre}${x.agotado ? ' (AGOTADO)' : ''}`, '[ ] ', '    '), ...conSangria(`Queda ${x.stock} (mín. ${x.minimo})`, '    '), ...conSangria(`COMPRAR ${x.comprar}`, '    '),
  ])
  return [
    ...titulo(c.alcance === 'jornada' ? 'CIERRE DE LA JORNADA' : 'CIERRE DE CAJA'),
    ...cortar(c.local, ANCHO).map(centrar), ...cortar(verJornada(c.jornada), ANCHO).map(centrar),
    ...cortar(`Emitido ${fechaHora(c.fecha)}`, ANCHO), ...cortar(`Responsable: ${c.responsable}`, ANCHO),
    fina, ...fila('VENTAS', c.ventas), ...fila('PROPINAS', c.propina), `Cuentas cerradas: ${c.cuentas}`,
    ...(c.descuentos ? fila('Descuentos dados', c.descuentos) : []), ...(c.anulados.cantidad ? fila(`Anulados (${c.anulados.cantidad})`, c.anulados.monto) : []),
    ...c.arqueos.flatMap((a, n) => [
      ...titulo(c.arqueos.length > 1 ? `ARQUEO DE EFECTIVO - CAJA ${n + 1}` : 'ARQUEO DE EFECTIVO'),
      ...cortar(`Cerró ${a.cerradaPor}`, ANCHO),
      ...fila('Inicial', a.inicial), ...fila('+ Ventas en efectivo', a.ventas), ...(a.propinas ? fila('+ Propinas en efectivo', a.propinas) : []), ...(a.redondeo ? fila('+/- Redondeo', a.redondeo) : []),
      ...(a.ingresos ? fila('+ Ingresos', a.ingresos) : []), ...(a.retiros ? fila('- Retiros', a.retiros) : []),
      fina, ...fila('Debía haber', a.esperado), ...fila('Se contó', a.contado), `>>> ${verDiferencia(a.contado - a.esperado).toLocaleUpperCase('es')} <<<`,
    ]),
    ...titulo('MEDIOS DE PAGO'), ...c.medios.flatMap((m) => [...fila(NOMBRE_METODO[m.metodo], m.ventas), ...(m.propinas ? fila('propina', m.propinas, '  ') : [])]), ...(c.medios.length ? [] : ['Sin pagos.']),
    ...(c.canales.length > 1 ? [...titulo('CANALES'), ...c.canales.flatMap((x) => fila(NOMBRE_CANAL[x.canal], x.monto))] : []),
    ...(c.propinas.personas.length ? [...titulo(c.propinas.modo === 'comun' ? 'PROPINAS - FONDO COMÚN' : 'PROPINAS POR GARZÓN'), ...c.propinas.personas.flatMap((x) => fila(x.nombre, x.monto))] : []),
    ...titulo('PRODUCTOS VENDIDOS'),
    ...c.productos.flatMap((k, n) => [...(n ? [fina] : []), ...fila(k.categoria.toLocaleUpperCase('es'), k.monto), ...k.items.flatMap((x) => fila(x.nombre, x.monto, `${x.cantidad}x `))]), ...(c.productos.length ? [] : ['Sin ventas.']),
    ...titulo('INVENTARIO Y REPOSICIÓN'),
    ...(!i.insumos ? ['Sin insumos cargados.'] : !i.bajos.length && !i.criticos.length && !i.porVencer.length ? ['[OK] INVENTARIO ÓPTIMO (VERDE)', 'Todo está sobre el mínimo.'] : [
      ...(i.criticos.length || i.porVencer.length ? [...cortar('[X] CRÍTICO / AGOTADO (ROJO) Y CADUCIDAD', ANCHO), ...cortar('Comprar antes del próximo turno:', ANCHO), ...lista(i.criticos),
        ...i.porVencer.flatMap((x) => [...conSangria(x.nombre, '[ ] ', '    '), ...conSangria(`${x.cantidad} aprox.: ${venceEn(x.dias)}`, '    ')])] : []),
      ...(i.bajos.length ? [...(i.criticos.length || i.porVencer.length ? [fina] : []), ...cortar('[!] STOCK BAJO - COMPRAR PRONTO (AMARILLO)', ANCHO), ...lista(i.bajos)] : []),
    ]),
    doble, 'Firma:', '', '_'.repeat(ANCHO),
  ].join('\n')
}
