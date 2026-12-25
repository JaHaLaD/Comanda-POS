import type { Celda, Hoja } from '../lib/xlsx'
import { rendimientoDe, unidadesDe } from './insumos'
import { clave, numero, texto, UNIDADES, type ConInsumo, type FilaPlan, type Plan } from './planilla'
import { SEGUN_OPCION, sugerirOpcion, sugerirReceta, unidadSugerida, type Sugerencia } from './plantillas/viaVenetoRecetas'
import type { Componente, Datos, Insumo, Medida, Producto } from './types'

/**
 * Recetas y costos en un Excel aparte. Un producto se carga solo si su receta está completa y con precios:
 * a medias, su costo parecería menor y el margen saldría falso.
 */

const INSUMOS = ['Insumo', 'Unidad', 'Precio de compra', 'Cuánto trae', 'Rendimiento %', 'Medidas propias', 'Stock actual']
const PORCIONES = ['Categoría', 'Insumo', 'Porción', 'Medida']
const RECETAS = ['Categoría', 'Producto', 'Parte', 'Insumo', 'Cantidad', 'Medida', 'Igual que', 'Nota']
const OPCIONES = ['Categoría', 'Producto', 'Paso', 'Opción', 'Insumo', 'Cantidad', 'Medida', 'Nota']
const TODAS = 'Todas', TODOS = 'Todos'
const USA_PORCION = 'Usa la hoja Porciones'
const red = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d
/** Aquí cada producto lleva lo suyo: una porción común no sirve. */
const sinPorcion = (categoria: string, insumo: string) => clave(categoria) === 'chorrillanas y tablas' || insumo.endsWith('(barril)')

const conMedida = (i: Insumo | undefined, x: { cantidad?: number; medida?: { id: string; veces: number } }): [Celda, string] => {
  const m = x.medida && i?.medidas?.find((y) => y.id === x.medida!.id)
  return m ? [x.medida!.veces, m.nombre] : [x.cantidad ?? null, i?.unidad ?? '']
}

/** Renglones cortos: en el celular, las planillas no parten el texto solas. */
const enRenglones = (filas: string[][]): Celda[][] => filas.flatMap(([t], k) => {
  const r = t.split(' ').reduce<string[]>((l, p) => (l.length && (l[l.length - 1] + ' ' + p).length <= 78 ? [...l.slice(0, -1), `${l[l.length - 1]} ${p}`] : [...l, p]), [])
  return [...r.map((x) => [x]), ...(k ? [[]] : [])]
})

export function armarRecetas(s: Datos): Hoja[] {
  const usados = new Map(s.insumos.map((i) => [clave(i.nombre), i.nombre]))
  const insumo = (id?: string) => s.insumos.find((i) => i.id === id)
  const propio = (nombre: string) => s.insumos.find((i) => clave(i.nombre) === clave(nombre))
  const unidad = (nombre: string) => propio(nombre)?.unidad ?? unidadSugerida(nombre)
  const anotar = (nombre?: string) => { if (nombre && !usados.has(clave(nombre))) usados.set(clave(nombre), nombre) }

  const recetas: Hoja = { nombre: 'Recetas', anchos: [22, 44, 26, 30, 11, 12, 26, 52], filas: [RECETAS], porLlenar: new Set() }
  const blancos = new Map<string, { categoria: string; insumo: string; filas: number[] }>()
  for (const cat of s.categorias) for (const p of s.productos.filter((x) => x.categoriaId === cat.id)) for (const c of p.componentes) {
    const parte = p.componentes.length > 1 ? c.nombre : ''
    if (c.receta.length) {
      for (const r of c.receta) recetas.filas.push([cat.nombre, p.nombre, parte, insumo(r.insumoId)?.nombre ?? '', ...conMedida(insumo(r.insumoId), r), '', ''])
      continue
    }
    for (const x of sugerirReceta(p, c) ?? [{} as Sugerencia]) {
      anotar(x.insumo)
      const f = recetas.filas.push([cat.nombre, p.nombre, parte, x.insumo ?? '', x.cantidad ?? null, x.insumo ? unidad(x.insumo) : '', x.igual ?? '', x.nota ?? '']) - 1
      if (x.insumo && x.cantidad === undefined) {
        recetas.porLlenar!.add(`${f},4`)
        if (!sinPorcion(cat.nombre, x.insumo)) {
          const k = `${cat.id}|${clave(x.insumo)}`
          blancos.set(k, { categoria: cat.nombre, insumo: x.insumo, filas: [...(blancos.get(k)?.filas ?? []), f] })
        }
      } else if (!x.insumo && !x.igual) for (const col of [3, 4]) recetas.porLlenar!.add(`${f},${col}`)
    }
  }
  const porciones: Hoja = { nombre: 'Porciones', anchos: [26, 34, 12, 12], filas: [PORCIONES], porLlenar: new Set() }
  for (const b of blancos.values()) {
    if (b.filas.length < 2) continue
    porciones.porLlenar!.add(`${porciones.filas.push([b.categoria, b.insumo, null, unidad(b.insumo)]) - 1},2`)
    for (const f of b.filas) {
      recetas.porLlenar!.delete(`${f},4`)
      recetas.filas[f][7] = [USA_PORCION, texto(recetas.filas[f][7])].filter(Boolean).join('. ')
    }
  }

  // Las opciones iguales en toda la carta van en una sola fila; las que cambian, por categoría o por producto.
  const opciones: Hoja = { nombre: 'Opciones', anchos: [22, 44, 20, 30, 30, 11, 12, 52], filas: [OPCIONES], porLlenar: new Set() }
  type Fila = { cat: string; prod: string; datos: Celda[] }
  const grupos = new Map<string, { titulo: string; opcion: string; filas: Fila[] }>()
  for (const cat of s.categorias) for (const p of s.productos.filter((x) => x.categoriaId === cat.id)) for (const paso of p.pasos) for (const o of paso.opciones) {
    const g = o.insumoId ? undefined : sugerirOpcion(p, paso.titulo, o.nombre)
    if (!o.insumoId && !g) continue
    anotar(g?.insumo)
    const datos: Celda[] = g ? [g.insumo ?? '', g.cantidad ?? null, g.insumo ? unidad(g.insumo) : '', g.nota ?? ''] : [insumo(o.insumoId)?.nombre ?? '', ...conMedida(insumo(o.insumoId), o), '']
    const k = `${clave(paso.titulo)}|${clave(o.nombre)}`
    if (!grupos.has(k)) grupos.set(k, { titulo: paso.titulo, opcion: o.nombre, filas: [] })
    grupos.get(k)!.filas.push({ cat: cat.nombre, prod: p.nombre, datos })
  }
  const iguales = (l: Fila[]) => l.every((x) => JSON.stringify(x.datos) === JSON.stringify(l[0].datos))
  for (const g of grupos.values()) {
    const poner = (cat: string, prod: string, d: Celda[]) => { const f = opciones.filas.push([cat, prod, g.titulo, g.opcion, ...d]) - 1; if (d[0] && d[1] === null) opciones.porLlenar!.add(`${f},5`) }
    // «Todas» solo si ninguna otra opción igual quedó sin insumo: si no, se le agregaría sin querer.
    const total = s.productos.filter((p) => s.categorias.some((c) => c.id === p.categoriaId)).flatMap((p) => p.pasos.filter((x) => clave(x.titulo) === clave(g.titulo)).flatMap((x) => x.opciones.filter((o) => clave(o.nombre) === clave(g.opcion)))).length
    if (iguales(g.filas) && g.filas.length === total && new Set(g.filas.map((f) => f.cat)).size > 1) poner(TODAS, TODOS, g.filas[0].datos)
    else if (iguales(g.filas) && g.filas.length === total && g.filas.length > 1) poner(g.filas[0].cat, TODOS, g.filas[0].datos)
    else for (const f of g.filas) poner(f.cat, f.prod, f.datos)
  }

  const insumos: Hoja = { nombre: 'Insumos', anchos: [40, 10, 18, 14, 16, 26, 14], filas: [INSUMOS], porLlenar: new Set() }
  for (const nombre of [...usados.values()].sort((a, b) => a.localeCompare(b, 'es'))) {
    const i = propio(nombre)
    const u = unidad(nombre)
    const trae = u === 'un' ? 1 : i?.costo || u === 'g' ? 1000 : null
    const f = insumos.filas.push([nombre, u, i?.costo ? red(i.costo * trae! * rendimientoDe(i) / 100) : null, trae, i?.rendimiento ?? null, (i?.medidas ?? []).map((m) => `${m.nombre}=${String(m.cantidad).replace('.', ',')}`).join('; '), null]) - 1
    if (!i?.costo) for (const c of trae === null ? [2, 3] : [2]) insumos.porLlenar!.add(`${f},${c}`)
  }

  return [
    { nombre: 'Cómo llenarla', anchos: [80], filas: enRenglones([
      ['Planilla de recetas y costos'],
      ['Llena las celdas amarillas, en este orden: Insumos, Porciones, Opciones y Recetas. Puedes cargarla por partes: lo que falte queda pendiente.'],
      ['INSUMOS. Precio de compra es sin IVA, y Cuánto trae va en la unidad del insumo. Ejemplo: una botella de 750 ml a $6.000 → 6000 y 750. Palta a $3.500 el kilo → 3500 y 1000.'],
      ['Rendimiento %: lo que queda después de limpiar. Vacío = 100. Si de 10 kg de palta usas 6,5 kg, escribe 65.'],
      ['Medidas propias (opcional): shot=45; cucharada=15. Después puedes usar shot o cucharada en la columna Medida.'],
      ['Stock actual (opcional): cuánto hay hoy, limpio y en la unidad del insumo.'],
      ['PORCIONES. Cuánto lleva normalmente cada producto de esa categoría. Sirve para todas las recetas que tengan la cantidad vacía.'],
      ['RECETAS. Si un producto lleva otra cantidad, escríbela en su fila: vale más que la porción. Agrega una fila por cada insumo que falte y borra las que no correspondan.'],
      ['Igual que: copia la receta de otro producto. Con cantidad 2, la copia dos veces.'],
      ['OPCIONES. Lo que se elige al pedir, como mayonesas y agregados. «Todas» y «Todos» valen para toda la carta.'],
      ['Medida: un, g, kg, ml, L o una medida propia. Escribe siempre lo que se sirve, no lo que se compra.'],
      ['Los insumos se reconocen por su nombre: tiene que ser igual en todas las hojas. No cambies los títulos de la primera fila.'],
      ['Cárgala en Configuración → Cargar carta y datos → Cargar planilla. Antes de guardar verás qué entra y qué falta.'],
    ]) },
    insumos, porciones, opciones, recetas,
  ]
}

const titulosDe = (h: Hoja, pide: string[]) => h.filas.slice(0, 15).findIndex((f) => { const t = f.map((c) => clave(texto(c))); return pide.every((x) => t.includes(clave(x))) })
export const esDeRecetas = (hojas: Hoja[]) => hojas.some((h) => [['Insumo', 'Cuánto trae'], ['Insumo', 'Porción'], ['Producto', 'Insumo', 'Cantidad']].some((t) => titulosDe(h, t) >= 0))

/** «0,125» es un octavo; lo demás se lee como en la otra planilla. */
const cifra = (c: Celda | undefined): number | undefined => (/^0[.,]\d+$/.test(texto(c)) ? Number(texto(c).replace(',', '.')) : numero(c))

type Lee = (t: string) => Celda | undefined
interface Ficha { previo?: Insumo; nombre: string; unidad: Insumo['unidad']; medidas: Medida[]; costo?: number; malo?: boolean }
type Resuelto = { items: ConInsumo[] } | { falta: string } | { error: string }

export function revisarRecetas(hojas: Hoja[], s: Datos): Plan {
  const plan: Plan = { filas: [], iguales: 0, productos: [], insumos: [], mesas: [], recetas: [] }
  const anotar = (hoja: FilaPlan['hoja'], fila: number, nombre: string, tipo: FilaPlan['tipo'], detalle: string) => plan.filas.push({ hoja, fila, nombre: nombre || 'Sin nombre', tipo, detalle })
  const leer = (pide: string[]): [number, Lee][] => hojas.flatMap((h) => {
    const y = titulosDe(h, pide)
    if (y < 0) return []
    const titulos = h.filas[y].map((c) => clave(texto(c)))
    return h.filas.slice(y + 1).flatMap((f, k): [number, Lee][] => (f.some((c) => texto(c)) ? [[y + k + 2, (t) => { const i = titulos.indexOf(clave(t)); return i < 0 ? null : f[i] }]] : []))
  })

  // ---------- Insumos ----------
  const fichas = new Map<string, Ficha>(s.insumos.map((i) => [clave(i.nombre), { previo: i, nombre: i.nombre, unidad: i.unidad, medidas: i.medidas ?? [], costo: i.costo || undefined }]))
  const vistos = new Set<string>()
  for (const [fila, col] of leer(['Insumo', 'Cuánto trae'])) {
    const nombre = texto(col('Insumo'))
    const k = clave(nombre)
    const previo = fichas.get(k)?.previo
    try {
      if (!nombre) throw 'Falta el nombre del insumo.'
      if (nombre.length > 90) throw 'El nombre es demasiado largo.'
      if (vistos.has(k)) throw 'Está repetido en la planilla.'
      vistos.add(k)
      const u = clave(texto(col('Unidad'))).replace('.', '')
      const unidad = UNIDADES[u] ?? (u ? undefined : previo?.unidad)
      if (!unidad) throw 'Unidad debe ser un, g o ml.'
      if (previo && previo.unidad !== unidad) throw `En Comanda se mide en ${previo.unidad}: cambia la unidad en Inventario.`
      const [precio, trae, rinde, stock] = ['Precio de compra', 'Cuánto trae', 'Rendimiento %', 'Stock actual'].map((t) => cifra(col(t)))
      if (precio !== undefined && !(precio >= 0 && precio < 1e9)) throw `Precio de compra no es válido: «${texto(col('Precio de compra'))}».`
      if (trae !== undefined && !(trae > 0 && trae < 1e9)) throw `Cuánto trae no es válido: «${texto(col('Cuánto trae'))}».`
      if (rinde !== undefined && !(rinde >= 1 && rinde <= 100)) throw 'El rendimiento va de 1 a 100.'
      if (stock !== undefined && !(stock >= 0 && stock < 1e9)) throw `Stock actual no es válido: «${texto(col('Stock actual'))}».`
      if (precio !== undefined && trae === undefined) throw `Falta cuánto trae por ese precio, en ${unidad}.`
      const medidas = [...(previo?.medidas ?? [])]
      for (const t of texto(col('Medidas propias')).split(';').map((x) => x.trim()).filter(Boolean)) {
        const [n, c] = t.split('=').map((x) => x.trim())
        const cantidad = cifra(c)
        if (!n || n.length > 30 || !(cantidad! > 0) || unidadesDe({ unidad }).some((x) => clave(x.nombre) === clave(n))) throw `No se entiende la medida «${t}». Escríbela así: shot=45`
        const ya = medidas.find((m) => clave(m.nombre) === clave(n))
        if (ya && red(ya.cantidad) !== red(cantidad!)) throw `La medida «${n}» ya existe con otra cantidad: cámbiala en Inventario.`
        if (!ya) medidas.push({ id: `m-${clave(n).replace(/[^a-z0-9]+/g, '-')}-${medidas.length}`, nombre: n, cantidad: cantidad! })
      }
      const rendimiento = rinde ?? previo?.rendimiento ?? 100
      const costo = precio === undefined ? undefined : red(precio / (trae! * rendimiento / 100), 6)
      const cambios: string[] = []
      const pesos = (c: number) => `$${red(c * (unidad === 'un' ? 1 : 1000), 0).toLocaleString('es-CL')} por ${unidad === 'un' ? 'unidad' : unidad === 'g' ? 'kg' : 'L'}`
      const otroCosto = costo !== undefined && Math.abs(costo - (previo?.costo ?? 0)) > Math.max(1e-4, costo * 1e-6)
      const otroRinde = rinde !== undefined && rinde !== (previo?.rendimiento ?? 100)
      if (otroCosto) cambios.push(`Costo limpio: ${pesos(costo!)}`)
      if (otroRinde) cambios.push(`Rendimiento: ${rinde}%`)
      if (medidas.length > (previo?.medidas?.length ?? 0)) cambios.push(`Medidas: ${medidas.map((m) => m.nombre).join(', ')}`)
      if (stock !== undefined && stock !== (previo?.stock.central ?? 0)) cambios.push(`Stock: ${stock.toLocaleString('es-CL')} ${unidad}`)
      fichas.set(k, { previo, nombre: previo?.nombre ?? nombre, unidad, medidas, costo: costo ?? (previo?.costo || undefined) })
      if (!previo && costo === undefined) { anotar('Insumos', fila, nombre, 'falta', 'Falta el precio de compra.'); continue }
      if (previo && !cambios.length) { plan.iguales++; continue }
      plan.insumos.push({ id: previo?.id, nombre: previo?.nombre ?? nombre, unidad, ...(otroCosto && { costo }), ...(otroRinde && { rendimiento: rinde }), ...(medidas.length && { medidas }), ...(stock !== undefined && { stock }) })
      anotar('Insumos', fila, nombre, previo ? 'cambia' : 'nuevo', cambios.join(' · ') || 'Sin costo')
    } catch (e) {
      if (typeof e !== 'string') throw e
      anotar('Insumos', fila, nombre, 'error', e)
      if (nombre && !previo) fichas.set(k, { nombre, unidad: 'un', medidas: [], malo: true })
    }
  }

  // ---------- Porciones ----------
  const porciones = new Map<string, Lee>()
  for (const [fila, col] of leer(['Insumo', 'Porción'])) {
    const [cat, ins] = [texto(col('Categoría')), texto(col('Insumo'))]
    const k = `${clave(cat)}|${clave(ins)}`
    if (texto(col('Porción')) === '') continue
    if (!s.categorias.some((c) => clave(c.nombre) === clave(cat))) anotar('Porciones', fila, ins, 'error', `No existe la categoría «${cat}».`)
    else if (!fichas.has(clave(ins))) anotar('Porciones', fila, ins, 'error', 'No está en la hoja Insumos.')
    else if (porciones.has(k)) anotar('Porciones', fila, ins, 'error', `Está repetida en ${cat}.`)
    else porciones.set(k, col)
  }

  /** Un insumo con su cantidad, en la unidad en que se guarda. */
  const item = (col: Lee, cat: string): ConInsumo | { falta: string } => {
    const nombre = texto(col('Insumo'))
    const i = fichas.get(clave(nombre))
    if (!i) throw `«${nombre}» no está en la hoja Insumos.`
    if (i.malo) throw `Corrige «${nombre}» en la hoja Insumos.`
    const propia = texto(col('Cantidad')) !== ''
    const porcion = propia ? undefined : porciones.get(`${clave(cat)}|${clave(nombre)}`)
    const n = cifra(propia ? col('Cantidad') : porcion?.('Porción'))
    if (n === undefined) return { falta: `cuánto lleva de ${i.nombre}` }
    if (!(n > 0 && n < 1e6)) throw `La cantidad de ${i.nombre} no es válida.`
    const m = clave(texto((propia ? col : porcion!)('Medida'))).replace(/\.$/, '')
    const u = !m || UNIDADES[m] === i.unidad ? { id: i.unidad, nombre: i.unidad, factor: 1 } as ReturnType<typeof unidadesDe>[number] : unidadesDe(i).find((x) => clave(x.nombre) === m)
    if (!u) throw `${i.nombre} no se mide en «${m}». Usa ${unidadesDe(i).map((x) => x.nombre).join(', ')}, o agrega la medida en Insumos.`
    if (i.costo === undefined) return { falta: `el precio de ${i.nombre}` }
    return { insumo: i.nombre, cantidad: red(n * u.factor, 3), ...(u.medida && { medida: { id: u.id, veces: n } }) }
  }

  // ---------- Opciones ----------
  const categoriaDe = (p: Producto) => s.categorias.find((c) => c.id === p.categoriaId)?.nombre ?? ''
  type Eleccion = { fila: number; nivel: number; r: ConInsumo | { falta: string } | { error: string } }
  const elegidas = new Map<string, Eleccion>()
  const claveOpcion = (p: string, paso: string, op: string) => `${p}|${paso}|${op}`
  const filasOpcion = new Map<number, { nombre: string; productos: Set<string>; cambian: number; esperan: number }>()
  for (const [fila, col] of leer(['Paso', 'Opción', 'Insumo'])) {
    if (!texto(col('Insumo'))) continue
    const [cat, prod, paso, op] = ['Categoría', 'Producto', 'Paso', 'Opción'].map((t) => clave(texto(col(t))))
    const nombre = `${texto(col('Paso'))}: ${texto(col('Opción'))}`
    const enTodas = !cat || cat === clave(TODAS), enTodos = !prod || prod === clave(TODOS)
    const nivel = enTodos ? (enTodas ? 0 : 1) : 2
    const casos = s.productos.filter((p) => (enTodas || clave(categoriaDe(p)) === cat) && (enTodos || clave(p.nombre) === prod))
      .flatMap((p) => p.pasos.filter((x) => clave(x.titulo) === paso).flatMap((x) => x.opciones.filter((o) => clave(o.nombre) === op).map((o) => [p, claveOpcion(p.id, x.id, o.id)] as const)))
    if (!casos.length) { anotar('Opciones', fila, nombre, 'error', 'Ningún producto tiene esa opción.'); continue }
    let r: Eleccion['r'] | undefined
    if (casos.some(([, k]) => elegidas.get(k)?.nivel === nivel)) r = { error: 'Está repetida: cada opción lleva un solo insumo.' }
    else {
      try { r = item(col, enTodas ? '' : cat) } catch (e) { if (typeof e !== 'string') throw e; r = { error: e } }
    }
    if ('error' in r) anotar('Opciones', fila, nombre, 'error', r.error)
    else if ('falta' in r) anotar('Opciones', fila, nombre, 'falta', `Falta ${r.falta}.`)
    else filasOpcion.set(fila, { nombre, productos: new Set(), cambian: 0, esperan: 0 })
    for (const [, k] of casos) if ((elegidas.get(k)?.nivel ?? -1) < nivel) elegidas.set(k, { fila, nivel, r })
  }

  // ---------- Recetas ----------
  const filas = new Map<string, { fila: number; cols: Lee[]; p: Producto; c: Componente }>()
  for (const [fila, col] of leer(['Producto', 'Insumo', 'Igual que'])) {
    const [cat, prod, parte] = ['Categoría', 'Producto', 'Parte'].map((t) => texto(col(t)))
    const ps = s.productos.filter((p) => clave(p.nombre) === clave(prod) && (!cat || clave(categoriaDe(p)) === clave(cat)))
    if (ps.length !== 1) { anotar('Recetas', fila, prod, 'error', ps.length ? 'Hay más de un producto con ese nombre.' : `No existe en la carta${cat ? `, en ${cat}` : ''}.`); continue }
    const [p] = ps
    const cs = p.componentes.length === 1 ? p.componentes : p.componentes.filter((c) => clave(c.nombre) === clave(parte))
    if (cs.length !== 1) { anotar('Recetas', fila, prod, 'error', `En Parte escribe una de estas: ${p.componentes.map((c) => c.nombre).join(', ')}.`); continue }
    if (!texto(col('Insumo')) && !texto(col('Igual que'))) continue
    const k = `${p.id}|${cs[0].id}`
    filas.set(k, { fila: filas.get(k)?.fila ?? fila, cols: [...(filas.get(k)?.cols ?? []), col], p, c: cs[0] })
  }
  const listas = new Map<string, Resuelto>()
  const actual = (c: Componente): ConInsumo[] => c.receta.flatMap((r) => { const i = s.insumos.find((x) => x.id === r.insumoId); return i ? [{ insumo: i.nombre, cantidad: r.cantidad, ...(r.medida && { medida: r.medida }) }] : [] })
  /** Los pasos obligatorios que consumen insumos de esa parte tienen que estar completos. */
  const porOpcion = (p: Producto, c: Componente): string | undefined => {
    const pasos = p.pasos.filter((x) => x.obligatorio && (x.componenteId ?? p.componentes[0].id) === c.id)
    const completo = (x: Producto['pasos'][number]) => x.opciones.every((o) => { const e = elegidas.get(claveOpcion(p.id, x.id, o.id)); return e ? 'insumo' in e.r : !!o.insumoId })
    return pasos.some(completo) ? undefined : 'completar sus opciones en la hoja Opciones'
  }
  const resolver = (p: Producto, c: Componente, camino: string[] = []): Resuelto => {
    const k = `${p.id}|${c.id}`
    if (listas.has(k)) return listas.get(k)!
    if (camino.includes(k)) return { error: 'Se copia a sí misma en «Igual que».' }
    const f = filas.get(k)
    if (!f) return c.receta.length ? { items: actual(c) } : { falta: `la receta de ${c.nombre}` }
    const items: ConInsumo[] = []
    const faltan: string[] = []
    let r: Resuelto
    try {
      for (const col of f.cols) {
        const igual = texto(col('Igual que'))
        if (!igual) {
          const x = item(col, categoriaDe(p))
          if ('falta' in x) faltan.push(x.falta)
          else items.push(x)
          continue
        }
        if (texto(col('Insumo'))) throw 'Usa «Insumo» o «Igual que», no los dos en la misma fila.'
        if (clave(igual) === clave(SEGUN_OPCION)) { const falta = porOpcion(p, c); if (falta) faltan.push(falta); continue }
        const otros = s.productos.filter((x) => clave(x.nombre) === clave(igual))
        if (otros.length !== 1 || otros[0].componentes.length !== 1) throw `No se puede copiar la receta de «${igual}»: ${otros.length > 1 ? 'hay varios con ese nombre' : otros.length ? 'es un combo de varias partes' : 'no está en la carta'}.`
        const veces = cifra(col('Cantidad')) ?? 1
        if (!(veces > 0 && veces <= 100)) throw 'La cantidad de «Igual que» no es válida.'
        const o = resolver(otros[0], otros[0].componentes[0], [...camino, k])
        if ('items' in o) items.push(...o.items.map((x) => ({ insumo: x.insumo, cantidad: red(x.cantidad * veces, 3), ...(x.medida && { medida: { ...x.medida, veces: red(x.medida.veces * veces) } }) })))
        else faltan.push(`la receta de ${otros[0].nombre}`)
      }
      if (new Set(items.map((x) => clave(x.insumo))).size < items.length) throw 'Un insumo está repetido: súmalo en una sola fila.'
      r = faltan.length ? { falta: [...new Set(faltan)].join(', ') } : { items }
    } catch (e) {
      if (typeof e !== 'string') throw e
      r = { error: e }
    }
    listas.set(k, r)
    return r
  }
  const huella = (l: ConInsumo[]) => l.map((x) => `${clave(x.insumo)}:${red(x.cantidad, 3)}:${x.medida?.id ?? ''}`).sort().join('|')
  for (const p of s.productos) {
    const suyas = p.componentes.flatMap((c) => filas.get(`${p.id}|${c.id}`) ?? [])
    const partes = p.componentes.map((c) => ({ c, r: resolver(p, c) }))
    const varias = p.componentes.length > 1
    const lista = partes.every((x) => 'items' in x.r)
    const cambios = lista ? partes.flatMap(({ c, r }) => { const { items } = r as { items: ConInsumo[] }; return huella(items) === huella(actual(c)) ? [] : [{ id: c.id, receta: items }] }) : []
    if (suyas.length) {
      const mal = partes.filter((x) => 'error' in x.r)
      if (mal.length) for (const { c, r } of mal) anotar('Recetas', filas.get(`${p.id}|${c.id}`)?.fila ?? suyas[0].fila, varias ? `${p.nombre} (${c.nombre})` : p.nombre, 'error', (r as { error: string }).error)
      else if (!lista) anotar('Recetas', suyas[0].fila, p.nombre, 'falta', `Falta ${[...new Set(partes.flatMap(({ r }) => ('falta' in r ? [r.falta] : [])))].join(', ')}.`)
      else if (!cambios.length) plan.iguales++
      else {
        const costo = partes.flatMap(({ r }) => (r as { items: ConInsumo[] }).items).reduce((a, x) => a + x.cantidad * (fichas.get(clave(x.insumo))?.costo ?? 0), 0)
        const segun = suyas.some((f) => f.cols.some((col) => clave(texto(col('Igual que'))) === clave(SEGUN_OPCION)))
        anotar('Recetas', suyas[0].fila, p.nombre, partes.every(({ c }) => !c.receta.length) ? 'nuevo' : 'cambia', `Costo ${segun ? 'sin lo que se elige' : 'de la receta'}: $${Math.round(costo).toLocaleString('es-CL')} sin IVA`)
      }
    }
    // Sin la receta completa, sus opciones darían un costo falso.
    const opciones: NonNullable<Plan['recetas']>[number]['opciones'] = []
    for (const x of p.pasos) for (const o of x.opciones) {
      const e = elegidas.get(claveOpcion(p.id, x.id, o.id))
      if (!e || !('insumo' in e.r)) continue
      const f = filasOpcion.get(e.fila)!
      const previo = s.insumos.find((i) => i.id === o.insumoId)
      f.productos.add(p.id)
      if (previo && huella([{ insumo: previo.nombre, cantidad: o.cantidad ?? 0, medida: o.medida }]) === huella([e.r])) continue
      if (!lista) { f.esperan++; continue }
      f.cambian++
      opciones.push({ pasoId: x.id, opcionId: o.id, ...e.r })
    }
    if (cambios.length || opciones.length) plan.recetas!.push({ productoId: p.id, componentes: cambios, opciones })
  }
  for (const [fila, f] of filasOpcion) {
    if (f.cambian) anotar('Opciones', fila, f.nombre, 'nuevo', `En ${f.cambian} ${f.cambian === 1 ? 'opción' : 'opciones'} de la carta`)
    if (f.esperan) anotar('Opciones', fila, f.nombre, 'falta', `${f.esperan} ${f.esperan === 1 ? 'producto espera' : 'productos esperan'} su receta completa.`)
    if (!f.cambian && !f.esperan) plan.iguales++
  }
  return plan
}

/** Insumos de las recetas nuevas que quedarían en 0: con «bloquear sin stock», esos productos no se podrían vender. */
export function sinExistencias(plan: Plan, s: Datos): string[] {
  const usa = new Set((plan.recetas ?? []).flatMap((r) => r.componentes.flatMap((c) => c.receta.map((x) => clave(x.insumo)))))
  return [...usa].flatMap((k) => {
    const [i, n] = [s.insumos.find((x) => clave(x.nombre) === k), plan.insumos.find((x) => clave(x.nombre) === k)]
    const hay = n?.stock ?? (i ? Object.values(i.stock).reduce((a, b) => a + b, 0) : 0)
    return hay > 0 ? [] : [n?.nombre ?? i?.nombre ?? k]
  })
}
