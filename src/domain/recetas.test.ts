import { beforeEach, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } }
  Object.assign(globalThis, { localStorage: mem(), sessionStorage: mem() })
})
import { escribirXlsx, leerXlsx, type Celda, type Hoja } from '../lib/xlsx'
import { useStore } from '../store'
import { conPlantilla } from './plantillas'
import { armarRecetas, esDeRecetas, revisarRecetas, sinExistencias } from './recetas'
import { consumoDe } from './stock'

const S = () => useStore.getState()
const prod = (n: string) => S().productos.find((p) => p.nombre === n)!
const insumo = (n: string) => S().insumos.find((i) => i.nombre === n)!
const receta = (n: string, k = 0) => prod(n).componentes[k].receta.map((r) => [S().insumos.find((i) => i.id === r.insumoId)!.nombre, r.cantidad])
const vuelta = () => leerXlsx(escribirXlsx(armarRecetas(S())))
const hoja = (h: Hoja[], n: string) => h.find((x) => x.nombre === n)!.filas
const poner = (h: Hoja[], n: string, busca: Celda[], col: string, v: Celda) => {
  const f = hoja(h, n)
  const casos = f.slice(1).filter((x) => busca.every((b) => x.includes(b)))
  expect(casos.length, `${n}: ${busca}`).toBeGreaterThan(0)
  for (const x of casos) x[f[0].indexOf(col)] = v
}
const precio = (h: Hoja[], i: string, p: number, trae: number, extra: Record<string, Celda> = {}) => { for (const [c, v] of Object.entries({ 'Precio de compra': p, 'Cuánto trae': trae, ...extra })) poner(h, 'Insumos', [i], c, v) }
const tipos = (p: { filas: { tipo: string }[] }) => p.filas.reduce<Record<string, number>>((a, f) => ({ ...a, [f.tipo]: (a[f.tipo] ?? 0) + 1 }), {})
beforeEach(() => { S().reiniciarDatos(); useStore.setState(conPlantilla(S(), 'via_veneto')) })

it('la planilla de Vía Veneto entiende todos los ingredientes de la carta', () => {
  const h = vuelta()
  expect(esDeRecetas(h)).toBe(true)
  expect(JSON.stringify(h)).not.toMatch(/¿[^"]*\?"/)
  const productos = new Set(hoja(h, 'Recetas').slice(1).map((f) => `${f[0]}|${f[1]}`))
  expect(productos.size).toBe(187)
  expect(hoja(h, 'Porciones').some((f) => /barril|Chorrillanas/.test(f.join()))).toBe(false)
  const lista = new Set(hoja(h, 'Insumos').slice(1).map((f) => f[0]))
  for (const [n, c] of [['Recetas', 3], ['Porciones', 1], ['Opciones', 4]] as const) for (const f of hoja(h, n).slice(1)) if (f[c]) expect(lista, String(f[c])).toContain(f[c])
  for (const f of hoja(h, 'Recetas').slice(1)) if (f[6] && f[6] !== 'Según la opción elegida') expect(prod(String(f[6])), String(f[6])).toBeTruthy()
})
it('sin llenar no carga nada ni da errores', () => {
  const p = revisarRecetas(vuelta(), S())
  expect([p.insumos, p.recetas]).toEqual([[], []])
  expect(Object.keys(tipos(p))).toEqual(['falta'])
})
it('llena por partes: carga solo lo completo, con merma, porciones y opciones', () => {
  const h = vuelta()
  precio(h, 'Palta', 3500, 1000, { 'Rendimiento %': 65 })
  precio(h, 'Tomate', 1200, 1000)
  precio(h, 'Vienesa', 250, 1)
  precio(h, 'Pan de completo', 180, 1)
  precio(h, 'Mayonesa casera', 3000, 1000, { 'Medidas propias': 'cucharada=15' })
  poner(h, 'Porciones', ['Vienesas', 'Palta'], 'Porción', 60)
  poner(h, 'Porciones', ['Vienesas', 'Tomate'], 'Porción', '0,05')
  poner(h, 'Porciones', ['Vienesas', 'Tomate'], 'Medida', 'kg')
  poner(h, 'Opciones', ['Mayonesa', 'Mayonesa casera'], 'Cantidad', 2)
  poner(h, 'Opciones', ['Mayonesa', 'Mayonesa casera'], 'Medida', 'cucharada')
  const p = revisarRecetas(h, S())
  expect(tipos(p).error).toBeUndefined()
  expect(p.filas.find((f) => f.nombre === 'Palta')!.detalle).toContain('$5.385 por kg')
  expect(S().importarPlanilla(p)).toBeUndefined()
  expect(insumo('Palta')).toMatchObject({ rendimiento: 65, unidad: 'g' })
  expect(receta('Vienesa italiana')).toEqual([['Pan de completo', 1], ['Vienesa', 1], ['Palta', 60], ['Tomate', 50]])
  expect(receta('Promo Completo italiano + papas + Pepsi')).toEqual([]) // faltan las papas
  expect(prod('Vienesa completo').componentes[0].receta).toEqual([]) // falta el chucrut
  const mayo = (n: string) => prod(n).pasos.find((x) => x.titulo === 'Mayonesa')!.opciones[0]
  expect(mayo('Vienesa italiana')).toMatchObject({ insumoId: insumo('Mayonesa casera').id, cantidad: 30, medida: { veces: 2 } })
  expect(mayo('Vienesa completo').insumoId).toBeUndefined()
  expect(consumoDe(prod('Vienesa italiana'), [{ pasoId: 'mayonesa', titulo: '', opcionId: 'mayonesa_casera', nombre: '', precio: 0 }], 1, 'unica')).toHaveLength(5)
  // Volver a cargar la misma planilla no cambia nada, y la descarga nueva tampoco.
  for (const x of [h, vuelta()]) { const q = revisarRecetas(x, S()); expect([q.insumos, q.recetas, tipos(q).error]).toEqual([[], [], undefined]) }
})
it('copia recetas, junta combos y espera las opciones', () => {
  const h = vuelta()
  for (const [i, p, t] of [['Palta', 5, 1], ['Tomate', 1, 1], ['Vienesa', 250, 1], ['Pan de completo', 180, 1], ['Papas fritas', 1500, 1000], ['Pepsi 250 ml', 300, 1], ['Bebida de lata', 500, 1], ['Hamburguesa', 700, 1], ['Pan de sándwich', 250, 1]] as const) precio(h, i, p, t)
  for (const [c, i, n] of [['Vienesas', 'Palta', 60], ['Vienesas', 'Tomate', 50], ['Sándwiches', 'Palta', 80], ['Sándwiches', 'Tomate', 70], ['Promociones', 'Papas fritas', 200]] as const) poner(h, 'Porciones', [c, i], 'Porción', n)
  expect(revisarRecetas(h, S()).filas.find((f) => f.nombre === 'Promo Completo italiano + papas + Pepsi')!.detalle).toContain('completar sus opciones')
  precio(h, 'Bebida de medio', 600, 1)
  expect(S().importarPlanilla(revisarRecetas(h, S()))).toBeUndefined()
  const promo = 'Promo Completo italiano + papas + Pepsi'
  expect([receta(promo).length, receta(promo, 1), receta(promo, 2)]).toEqual([4, [['Papas fritas', 200]], []])
  expect(prod(promo).pasos[0].opciones.map((o) => S().insumos.find((i) => i.id === o.insumoId)?.nombre)).toEqual(['Pepsi 250 ml', 'Bebida de lata', 'Bebida de medio'])
  expect(receta('Promo 2 hamburguesas (11:00 a 15:00)')).toEqual([['Pan de sándwich', 2], ['Hamburguesa', 2], ['Palta', 160], ['Tomate', 140]])
})
it('explica los errores y no toca lo demás', () => {
  const h = vuelta()
  precio(h, 'Palta', 3500, 0)
  poner(h, 'Insumos', ['Ron'], 'Precio de compra', 6000)
  precio(h, 'Shop Royal (barril)', 40000, 30000, { 'Medidas propias': 'schop' })
  precio(h, 'Shop Cristal (barril)', 36000, 30000)
  poner(h, 'Recetas', ['Shop Cristal'], 'Medida', 'vaso')
  hoja(h, 'Recetas').push(['Shop', 'Shop Cristal', '', 'Hielo', 1, 'un', '', ''], ['', 'Pizza', '', 'Palta', 1, 'g', '', ''])
  const p = revisarRecetas(h, S())
  const errores = p.filas.filter((f) => f.tipo === 'error').map((f) => `${f.nombre}: ${f.detalle}`).join('\n')
  for (const t of ['Cuánto trae no es válido', 'Ron: Falta cuánto trae', 'No se entiende la medida «schop»', 'Pizza: No existe en la carta', 'no se mide en «vaso»']) expect(errores).toContain(t)
  expect(p.recetas).toEqual([])
})
it('avisa qué insumos dejarían productos bloqueados, y la carta de ejemplo se descarga y carga igual', () => {
  const h = vuelta()
  precio(h, 'Cristal lata', 700, 1)
  precio(h, 'Escudo lata', 700, 1, { 'Stock actual': 24 })
  const p = revisarRecetas(h, S())
  expect(sinExistencias(p, S())).toEqual(['Cristal lata'])
  S().importarPlanilla(p)
  expect(insumo('Escudo lata').stock.central).toBe(24)
  S().reiniciarDatos()
  const q = revisarRecetas(vuelta(), S())
  expect([q.insumos, q.recetas, tipos(q).error]).toEqual([[], [], undefined])
})
