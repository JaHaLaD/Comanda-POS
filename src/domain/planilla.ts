import { normalizar } from '../lib/formato'
import type { Celda, Hoja } from '../lib/xlsx'
import { CENTRAL } from './stock'
import type { Datos, Insumo, ItemReceta, Mesa, Producto } from './types'

/** Carta, inventario y mesas en un Excel: se descarga con lo que hay, se edita y se vuelve a cargar. Nunca borra. */

const CARTA = ['Categoría', 'Producto', 'Descripción', 'Precio', 'Estación', 'Visible']
const INVENTARIO = ['Insumo', 'Unidad', 'Costo por unidad', 'Stock', 'Stock mínimo', 'Stock óptimo', 'Rendimiento %']
const MESAS = ['Mesa', 'Zona', 'Sillas', 'Mesas que la forman']
const VARIAS = ' + '

const estacionesDe = (p: Producto, s: Pick<Datos, 'estaciones'>) => [...new Set(p.componentes.map((c) => s.estaciones.find((e) => e.id === c.estacionId)?.nombre ?? ''))].join(VARIAS)

export function armarPlanilla(s: Datos): Hoja[] {
  const nombre = (l: { id: string; nombre: string }[], id: string) => l.find((x) => x.id === id)?.nombre ?? ''
  return [
    { nombre: 'Instrucciones', anchos: [110], filas: [
      ['Cómo usar esta planilla'],
      ['Las hojas Carta, Inventario y Mesas traen lo que hay hoy en Comanda. Cambia lo que quieras, agrega filas al final y guarda como .xlsx.'],
      ['Cárgala en Configuración → Cargar carta y datos. Antes de guardar verás qué se agrega, qué cambia y qué filas tienen errores.'],
      ['No se borra nada: una fila que quites de aquí sigue en Comanda. Para ocultar un producto escribe No en Visible.'],
      ['Los productos, insumos y mesas se reconocen por su nombre. Si cambias el nombre, se crea uno nuevo.'],
      ['Una celda vacía deja el dato como está. No cambies los títulos de la primera fila.'],
      [`Estación: ${s.estaciones.map((e) => e.nombre).join(', ')}. Se crean en Configuración → Estaciones de producción.`],
      ['Unidad: un (unidades), g (gramos) o ml (mililitros).'],
      ['Tamaños, mayonesas y agregados se editan en Carta, dentro de Comanda. Las recetas y sus costos van en la «planilla de recetas», que se descarga aparte.'],
    ] },
    { nombre: 'Carta', anchos: [24, 42, 60, 12, 30, 10], filas: [CARTA, ...s.categorias.flatMap((c) => s.productos.filter((p) => p.categoriaId === c.id)).map((p): Celda[] => [
      nombre(s.categorias, p.categoriaId), p.nombre, p.descripcion ?? '', p.precio, estacionesDe(p, s), p.activo ? 'Sí' : 'No'])] },
    { nombre: 'Inventario', anchos: [34, 10, 18, 12, 14, 14, 16], filas: [INVENTARIO, ...s.insumos.map((i): Celda[] => [i.nombre, i.unidad, i.costo, i.stock[CENTRAL] ?? 0, i.minimo, i.optimo ?? '', i.rendimiento ?? 100])] },
    { nombre: 'Mesas', anchos: [20, 20, 10, 22], filas: [MESAS, ...s.mesas.map((m): Celda[] => [m.nombre, nombre(s.zonas, m.zonaId), m.capacidad, m.mesas ?? 1])] },
  ]
}

export interface FilaPlan { hoja: 'Carta' | 'Inventario' | 'Mesas' | 'Insumos' | 'Porciones' | 'Recetas' | 'Opciones'; fila: number; nombre: string; tipo: 'nuevo' | 'cambia' | 'error' | 'falta'; detalle: string }
type Campos<T> = Partial<T> & { nombre: string; id?: string }
export type ConInsumo = Omit<ItemReceta, 'insumoId'> & { insumo: string }
export interface Plan {
  filas: FilaPlan[]
  iguales: number
  productos: (Campos<Pick<Producto, 'descripcion' | 'precio' | 'activo'>> & { categoria?: string; estacionId?: string })[]
  insumos: (Campos<Pick<Insumo, 'unidad' | 'costo' | 'minimo' | 'optimo' | 'rendimiento' | 'medidas'>> & { stock?: number })[]
  mesas: (Campos<Pick<Mesa, 'capacidad' | 'mesas'>> & { zona?: string })[]
  /** De la planilla de recetas. Los insumos van por nombre: algunos se crean en la misma carga. */
  recetas?: { productoId: string; componentes: { id: string; receta: ConInsumo[] }[]; opciones: ({ pasoId: string; opcionId: string } & ConInsumo)[] }[]
}

export const texto = (c: Celda | undefined) => (c === null || c === undefined ? '' : String(c).replace(/\s+/g, ' ').trim())
export const clave = (t: string) => normalizar(t).replace(/\s+/g, ' ').trim()
/** undefined = vacía; NaN = no es un número. «$5.300» y «5,300» son cinco mil trescientos. */
export function numero(c: Celda | undefined): number | undefined {
  if (typeof c === 'number') return c
  const t = texto(c).replace(/[$\s]/g, '')
  if (!t) return undefined
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) return Number(t.replace(/[.,]/g, ''))
  return /^\d+([.,]\d+)?$/.test(t) ? Number(t.replace(',', '.')) : NaN
}
export const UNIDADES: Record<string, Insumo['unidad']> = { un: 'un', unidad: 'un', unidades: 'un', u: 'un', g: 'g', gr: 'g', gramo: 'g', gramos: 'g', ml: 'ml', mililitro: 'ml', mililitros: 'ml' }

export function revisarPlanilla(hojas: Hoja[], s: Datos): Plan | { error: string } {
  const plan: Plan = { filas: [], iguales: 0, productos: [], insumos: [], mesas: [] }
  let reconocidas = 0
  for (const h of hojas) {
    const y = h.filas.slice(0, 15).findIndex((f) => { const t = f.map((c) => clave(texto(c))); return (t.includes('producto') && t.includes('precio')) || t.includes('insumo') || (t.includes('mesa') && t.includes('sillas')) })
    if (y < 0) continue
    const titulos = h.filas[y].map((c) => clave(texto(c)))
    const hoja = titulos.includes('producto') ? 'Carta' : titulos.includes('insumo') ? 'Inventario' : 'Mesas'
    reconocidas++
    const vistos = new Set<string>()
    const nombres = h.filas.map((f) => clave(texto(f[titulos.indexOf(hoja === 'Carta' ? 'producto' : hoja === 'Inventario' ? 'insumo' : 'mesa')])))
    h.filas.slice(y + 1).forEach((f, k) => {
      if (!f.some((c) => texto(c))) return
      const col = (t: string) => { const i = titulos.indexOf(clave(t)); return i < 0 ? null : f[i] }
      const nombre = texto(col(hoja === 'Carta' ? 'Producto' : hoja === 'Inventario' ? 'Insumo' : 'Mesa'))
      const cambios: string[] = []
      const anotar = (tipo: FilaPlan['tipo'], detalle: string) => plan.filas.push({ hoja, fila: y + k + 2, nombre: nombre || 'Sin nombre', tipo, detalle })
      const error = (e: string) => anotar('error', e)
      const cerrar = (nuevo: boolean, agregar: () => void, resumen: string) => {
        if (!nuevo && !cambios.length) return void plan.iguales++
        agregar()
        anotar(nuevo ? 'nuevo' : 'cambia', nuevo ? resumen : cambios.join(' · '))
      }
      const comparar = <T>(rotulo: string, antes: T | undefined, ahora: T | undefined, ver: (v: T) => string = String) => {
        if (antes !== undefined && ahora !== undefined && ahora !== antes) cambios.push(`${rotulo}: ${ver(antes) || 'vacío'} → ${ver(ahora)}`)
      }
      const cifra = (t: string, min: number, entero = true) => {
        const n = numero(col(t))
        if (n !== undefined && !(n >= min && n < 1e9 && (!entero || Number.isInteger(n)))) throw `${t} no es válido: «${texto(col(t))}».`
        return n
      }
      const vez = (id: string) => { if (vistos.has(id)) throw 'Está repetido en la planilla.'; vistos.add(id) }
      try {
        if (!nombre) throw 'Falta el nombre.'
        if (nombre.length > (hoja === 'Mesas' ? 30 : 90)) throw 'El nombre es demasiado largo.'
        if (hoja === 'Carta') {
          const categoria = texto(col('Categoría')) || undefined
          const deCategoria = (p: Producto) => clave(s.categorias.find((c) => c.id === p.categoriaId)?.nombre ?? '')
          const mismos = s.productos.filter((p) => clave(p.nombre) === clave(nombre))
          const exacto = categoria ? mismos.filter((p) => deCategoria(p) === clave(categoria)) : mismos
          if (exacto.length > 1 || (!exacto.length && mismos.length > 1)) throw 'Hay más de un producto con ese nombre: cámbialo en Carta.'
          // Mismo nombre en dos categorías de la planilla son dos productos; si aparece una sola vez, cambió de categoría.
          const previo = exacto[0] ?? (nombres.filter((n) => n === clave(nombre)).length === 1 ? mismos[0] : undefined)
          vez(previo?.id ?? `${clave(nombre)}|${clave(categoria ?? '')}`)
          const precio = cifra('Precio', 0)
          const est = texto(col('Estación'))
          const estacion = s.estaciones.find((e) => clave(e.nombre) === clave(est))
          const combo = !!previo && previo.componentes.length > 1
          if (combo && est && clave(est) !== clave(estacionesDe(previo, s))) throw 'Es un combo de varias partes: cambia sus estaciones en Carta.'
          if (!combo && est && !estacion) throw `No existe la estación «${est}». Hay: ${s.estaciones.map((e) => e.nombre).join(', ')}.`
          const v = clave(texto(col('Visible')))
          if (v && !['si', 'no'].includes(v)) throw 'Visible debe decir Sí o No.'
          if (!previo && !categoria) throw 'Falta la categoría.'
          if (!previo && precio === undefined) throw 'Falta el precio.'
          if (!previo && !estacion) throw 'Falta la estación.'
          const descripcion = texto(col('Descripción')) || undefined
          const activo = v ? v === 'si' : undefined
          if (previo) {
            comparar('Precio', previo.precio, precio, (n) => `$${n.toLocaleString('es-CL')}`)
            if (categoria && deCategoria(previo) !== clave(categoria)) cambios.push(`Categoría: ${categoria}`)
            if (!combo && estacion) comparar('Estación', previo.componentes[0].estacionId, estacion.id, (id) => s.estaciones.find((e) => e.id === id)?.nombre ?? '—')
            comparar('Descripción', previo.descripcion ?? '', descripcion)
            comparar('Visible', previo.activo, activo, (x) => (x ? 'Sí' : 'No'))
          }
          cerrar(!previo, () => plan.productos.push({ id: previo?.id, nombre: previo?.nombre ?? nombre, precio, descripcion, activo, categoria, estacionId: combo ? undefined : estacion?.id }), `${categoria} · $${precio?.toLocaleString('es-CL')} · ${estacion?.nombre}`)
        } else if (hoja === 'Inventario') {
          const previo = s.insumos.find((i) => clave(i.nombre) === clave(nombre))
          vez(clave(nombre))
          const u = clave(texto(col('Unidad'))).replace('.', '')
          const unidad = UNIDADES[u]
          if (u && !unidad) throw 'Unidad debe ser un, g o ml.'
          if (!previo && !unidad) throw 'Falta la unidad: un, g o ml.'
          const [costo, stock, minimo] = [cifra('Costo por unidad', 0, false), cifra('Stock', -1e9, false), cifra('Stock mínimo', 0, false)]
          const [optimo, rendimiento] = [cifra('Stock óptimo', 0, false), cifra('Rendimiento %', 1, false)]
          if (rendimiento !== undefined && rendimiento > 100) throw 'El rendimiento va de 1 a 100.'
          if (previo) {
            comparar('Unidad', previo.unidad, unidad)
            comparar('Costo', previo.costo, costo)
            comparar('Stock', previo.stock[CENTRAL] ?? 0, stock)
            comparar('Mínimo', previo.minimo, minimo)
            comparar('Óptimo', previo.optimo ?? 0, optimo)
            comparar('Rendimiento', previo.rendimiento ?? 100, rendimiento)
          }
          cerrar(!previo, () => plan.insumos.push({ id: previo?.id, nombre: previo?.nombre ?? nombre, unidad, costo, stock, minimo, optimo, rendimiento }), `Stock ${stock ?? 0} ${unidad}`)
        } else {
          const previo = s.mesas.find((m) => clave(m.nombre) === clave(nombre))
          vez(clave(nombre))
          const [capacidad, mesas, zona] = [cifra('Sillas', 1), cifra('Mesas que la forman', 1), texto(col('Zona')) || undefined]
          if (!previo && !capacidad) throw 'Falta cuántas sillas tiene.'
          if ((capacidad ?? 1) > 100 || (mesas ?? 1) > 50) throw 'Revisa la cantidad de sillas y mesas.'
          if (previo) {
            comparar('Sillas', previo.capacidad, capacidad)
            comparar('Mesas', previo.mesas ?? 1, mesas)
            const antes = s.zonas.find((z) => z.id === previo.zonaId)?.nombre ?? ''
            if (zona && clave(antes) !== clave(zona)) cambios.push(`Zona: ${zona}`)
          }
          cerrar(!previo, () => plan.mesas.push({ id: previo?.id, nombre: previo?.nombre ?? nombre, capacidad, mesas, zona }), `${zona ?? s.zonas[0]?.nombre ?? 'Salón'} · ${capacidad} sillas`)
        }
      } catch (e) {
        if (typeof e !== 'string') throw e
        error(e)
      }
    })
  }
  if (!reconocidas) return { error: 'No encontré hojas de Carta, Inventario ni Mesas. Descarga la planilla y copia tus datos ahí.' }
  return plan
}
