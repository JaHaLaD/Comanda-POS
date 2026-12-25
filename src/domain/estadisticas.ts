import { totalLinea } from './cuenta'
import { contextoDe, diaSemana } from './dias'
import { repartir } from './dinero'
import { jornadaDe } from './tiempo'
import type { Clima, Contexto, Cuenta, Datos, Producto } from './types'

/** Estadísticas del dueño. Se suman cuenta por cuenta para no cargar años de ventas de una vez. */

export interface DiaVenta extends Contexto { jornada: string; ventas: number; cuentas: number; personas: number }
export interface ProductoVenta {
  id: string
  nombre: string
  categoria: string
  unidades: number
  venta: number
  /** Por unidad, en pesos sin IVA y descontada la comisión de las apps. Sin receta no se conoce. */
  margen?: number
  /** Margen sobre el precio sin IVA. */
  margenPct?: number
}
export interface Estadisticas {
  desde: string
  hasta: string
  dias: DiaVenta[]
  /** Venta de productos según el día de la jornada (0 = lunes) y la hora en que se pidió. */
  calor: { dia: number; hora: number; venta: number }[]
  zonas: { nombre: string; climas: Partial<Record<Clima, number>>; total: number }[]
  productos: ProductoVenta[]
}
export type Entrada = Pick<Datos, 'config' | 'dias' | 'productos' | 'categorias' | 'insumos' | 'mesas' | 'zonas'>

const IVA = 1.19
export const costoReceta = (p: Pick<Producto, 'componentes'>, costos: Map<string, number>) =>
  p.componentes.flatMap((c) => c.receta).reduce((a, r) => a + r.cantidad * (costos.get(r.insumoId) ?? 0), 0)

export const jornadaCuenta = (c: Cuenta, corte: string): string | undefined =>
  c.estado !== 'cerrada' || !c.cerradaEn ? undefined : (c.pagos.at(-1)?.jornada ?? jornadaDe(new Date(c.cerradaEn), corte))

export function acumular(e: Entrada, desde: string, hasta: string): { sumar: (c: Cuenta) => void; resultado: () => Estadisticas } {
  const costos = new Map(e.insumos.map((i) => [i.id, i.costo]))
  const carta = new Map(e.productos.map((p) => [p.id, p]))
  const zonaDe = new Map(e.mesas.map((m) => [m.id, e.zonas.find((z) => z.id === m.zonaId)?.nombre]))
  const categoria = (p?: Producto) => e.categorias.find((c) => c.id === p?.categoriaId)?.nombre ?? 'Otros'
  const dias = new Map<string, { ventas: number; cuentas: number; personas: number }>()
  const calor = new Map<string, number>()
  const zonas = new Map<string, Map<string, number>>()
  const productos = new Map<string, { nombre: string; categoria: string; unidades: number; venta: number; neto: number; costo: number; conCosto: number }>()

  const sumar = (c: Cuenta) => {
    const j = jornadaCuenta(c, e.config.horaCorte)
    if (!j || j < desde || j > hasta) return
    const ls = c.lineas.filter((l) => l.estado === 'comandada')
    if (!ls.length && !c.pagos.length) return
    const d = dias.get(j) ?? { ventas: 0, cuentas: 0, personas: 0 }
    const pagado = c.pagos.reduce((a, p) => a + p.monto, 0)
    dias.set(j, { ventas: d.ventas + pagado, cuentas: d.cuentas + 1, personas: d.personas + (c.canal === 'mesa' ? c.comensales.length : 0) })
    if (c.canal === 'mesa') {
      const z = zonaDe.get(c.mesaId ?? '') ?? 'Sin zona'
      if (!zonas.has(z)) zonas.set(z, new Map())
      zonas.get(z)!.set(j, (zonas.get(z)!.get(j) ?? 0) + pagado)
    }
    const montos = c.app ? repartir(c.app.total, ls.map(totalLinea)) : ls.map(totalLinea)
    const comisiones = c.app ? repartir(c.app.comision, montos) : []
    ls.forEach((l, i) => {
      const clave = `${diaSemana(j)}|${new Date(l.enviadaEn ?? c.abiertaEn).getHours()}`
      calor.set(clave, (calor.get(clave) ?? 0) + montos[i])
      // Lo que come el personal no dice nada de lo que prefieren los clientes.
      if (l.consumoPersonal) return
      const p = carta.get(l.productoId)
      const x = productos.get(l.productoId) ?? { nombre: p?.nombre ?? l.nombre, categoria: categoria(p), unidades: 0, venta: 0, neto: 0, costo: 0, conCosto: 0 }
      const costo = l.costoUnit ?? (p ? costoReceta(p, costos) : 0)
      x.unidades += l.cantidad
      x.venta += montos[i]
      if (costo > 0) { x.neto += (montos[i] - (comisiones[i] ?? 0)) / IVA; x.costo += costo * l.cantidad; x.conCosto += l.cantidad }
      productos.set(l.productoId, x)
    })
  }

  const resultado = (): Estadisticas => {
    const lista = [...dias].sort((a, b) => a[0].localeCompare(b[0])).map(([jornada, v]): DiaVenta => ({ jornada, ...v, ...contextoDe(jornada, e.dias.find((x) => x.id === jornada)) }))
    const climaDe = new Map(lista.map((d) => [d.jornada, d.clima]))
    // Los que nadie pidió también importan: son los primeros candidatos a salir de la carta.
    for (const p of e.productos) if (p.activo && !productos.has(p.id)) productos.set(p.id, { nombre: p.nombre, categoria: categoria(p), unidades: 0, venta: 0, neto: 0, costo: 0, conCosto: 0 })
    return {
      desde, hasta, dias: lista,
      calor: [...calor].map(([k, venta]) => { const [dia, hora] = k.split('|').map(Number); return { dia, hora, venta } }),
      zonas: [...zonas].map(([nombre, m]) => {
        const climas: Partial<Record<Clima, number>> = {}
        for (const [j, n] of m) { const k = climaDe.get(j); if (k) climas[k] = (climas[k] ?? 0) + n }
        return { nombre, climas, total: [...m.values()].reduce((a, n) => a + n, 0) }
      }).sort((a, b) => b.total - a.total),
      productos: [...productos].map(([id, x]): ProductoVenta => {
        const base = { id, nombre: x.nombre, categoria: x.categoria, unidades: x.unidades, venta: x.venta }
        if (x.conCosto) return { ...base, margen: Math.round((x.neto - x.costo) / x.conCosto), ...(x.neto > 0 && { margenPct: Math.round((1 - x.costo / x.neto) * 100) }) }
        const p = carta.get(id)
        const costo = x.unidades || !p ? 0 : costoReceta(p, costos)
        return costo > 0 && p!.precio > 0 ? { ...base, margen: Math.round(p!.precio / IVA - costo), margenPct: Math.round((1 - costo / (p!.precio / IVA)) * 100) } : base
      }).sort((a, b) => b.unidades - a.unidades || b.venta - a.venta),
    }
  }
  return { sumar, resultado }
}

// ---------- Lecturas ----------
/** Con menos jornadas que esto, un promedio puede ser casualidad. */
export const MIN_DIAS = 3
export const POCOS_DIAS = 14
const promedio = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

export type Clase = 'estrella' | 'caballo' | 'rompecabezas' | 'perro'
export const CLASES: Record<Clase, { nombre: string; que: string; consejo: string }> = {
  estrella: { nombre: 'Estrellas', que: 'Se venden harto y dejan buen margen', consejo: 'Cuídalas: que nunca falten y que se vean primero en la carta.' },
  caballo: { nombre: 'Caballos de batalla', que: 'Se venden harto, con poco margen', consejo: 'Revisa la porción, el costo o el precio: un pequeño ajuste rinde mucho.' },
  rompecabezas: { nombre: 'Rompecabezas', que: 'Se venden poco, con buen margen', consejo: 'Ofrécelos más: recomendación del garzón, mejor nombre o lugar en la carta.' },
  perro: { nombre: 'Perros', que: 'Se venden poco y dejan poco margen', consejo: 'Evalúa cambiarlos o sacarlos de la carta.' },
}
export interface Menu { filas: (ProductoVenta & { margen: number; clase: Clase })[]; sinCosto: ProductoVenta[]; corteUnidades: number; corteMargen: number }
/** Método clásico de ingeniería de menú: popular es vender al menos el 70% del promedio; buen margen, superar el margen medio por unidad vendida. */
export function clasificar(productos: ProductoVenta[]): Menu {
  const con = productos.filter((p): p is ProductoVenta & { margen: number } => p.margen !== undefined)
  const unidades = con.reduce((a, p) => a + p.unidades, 0)
  const corteUnidades = con.length ? (unidades / con.length) * 0.7 : 0
  const corteMargen = unidades ? con.reduce((a, p) => a + p.margen * p.unidades, 0) / unidades : promedio(con.map((p) => p.margen))
  return {
    corteUnidades, corteMargen, sinCosto: productos.filter((p) => p.margen === undefined),
    filas: con.map((p) => {
      const [popular, rinde] = [p.unidades > 0 && p.unidades >= corteUnidades, p.margen >= corteMargen]
      return { ...p, clase: popular ? (rinde ? 'estrella' : 'caballo') : rinde ? 'rompecabezas' : 'perro' }
    }),
  }
}

export const jornadasPorDia = (e: Pick<Estadisticas, 'dias'>) => e.dias.reduce((a, d) => { a[diaSemana(d.jornada)]++; return a }, [0, 0, 0, 0, 0, 0, 0])
/** Horas con ventas, en el orden de la jornada: después de medianoche va al final. */
export function horasDe(e: Pick<Estadisticas, 'calor'>, corte: string): number[] {
  const inicio = Number(corte.split(':')[0])
  const lugar = (h: number) => (h - inicio + 24) % 24
  const hs = e.calor.map((x) => lugar(x.hora))
  if (!hs.length) return []
  const [min, max] = [Math.min(...hs), Math.max(...hs)]
  return Array.from({ length: max - min + 1 }, (_, i) => (min + i + inicio) % 24)
}

export const jornadasConClima = (e: Pick<Estadisticas, 'dias'>) => e.dias.reduce<Partial<Record<Clima, number>>>((a, d) => { if (d.clima) a[d.clima] = (a[d.clima] ?? 0) + 1; return a }, {})
export interface PuntoCojo { zona: string; clima: Clima; promedio: number; otros: number; baja: number; dias: number }
/** Zonas que con cierto clima venden al menos un cuarto menos que el resto de los días. */
export function puntosCojos(e: Estadisticas): PuntoCojo[] {
  const n = jornadasConClima(e)
  const climas = Object.keys(n) as Clima[]
  return e.zonas.flatMap((z) => climas.flatMap((c) => {
    const resto = climas.filter((x) => x !== c)
    const diasResto = resto.reduce((a, x) => a + n[x]!, 0)
    if (n[c]! < MIN_DIAS || diasResto < MIN_DIAS) return []
    const [p, otros] = [(z.climas[c] ?? 0) / n[c]!, resto.reduce((a, x) => a + (z.climas[x] ?? 0), 0) / diasResto]
    const baja = otros > 0 ? Math.round((1 - p / otros) * 100) : 0
    return baja >= 25 ? [{ zona: z.nombre, clima: c, promedio: Math.round(p), otros: Math.round(otros), baja, dias: n[c]! }] : []
  })).sort((a, b) => b.baja - a.baja)
}

export interface Efecto { nombre: string; dias: number; promedio: number; otros: number; cambio?: number }
/** Venta promedio de los días con algo especial, contra los demás. */
export function efectos(e: Pick<Estadisticas, 'dias'>): Efecto[] {
  const grupos = new Map<string, Set<string>>()
  const poner = (k: string, j: string) => { if (!grupos.has(k)) grupos.set(k, new Set()); grupos.get(k)!.add(j) }
  for (const d of e.dias) {
    if (diaSemana(d.jornada) >= 4) poner('Viernes a domingo', d.jornada)
    if (d.feriado) poner('Feriado', d.jornada)
    if (d.pago) poner('Quincena o fin de mes', d.jornada)
    for (const x of d.eventos) poner(x, d.jornada)
  }
  return [...grupos].map(([nombre, js]) => {
    const [con, sin] = [e.dias.filter((d) => js.has(d.jornada)), e.dias.filter((d) => !js.has(d.jornada))]
    const [p, otros] = [promedio(con.map((d) => d.ventas)), promedio(sin.map((d) => d.ventas))]
    return { nombre, dias: con.length, promedio: Math.round(p), otros: Math.round(otros), ...(con.length >= MIN_DIAS && sin.length >= MIN_DIAS && otros > 0 && { cambio: Math.round((p / otros - 1) * 100) }) }
  }).sort((a, b) => b.dias - a.dias)
}
