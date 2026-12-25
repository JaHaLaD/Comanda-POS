import { beforeEach, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } }
  Object.assign(globalThis, { localStorage: mem(), sessionStorage: mem() })
})
import { escribirXlsx, leerXlsx, type Hoja } from '../lib/xlsx'
import { useStore } from '../store'
import { armarPlanilla, revisarPlanilla, type Plan } from './planilla'
import { conPlantilla, PLANTILLAS } from './plantillas'

const S = () => useStore.getState()
beforeEach(() => { S().reiniciarDatos() })
const revisar = (h: Hoja[]) => revisarPlanilla(h, S()) as Plan
const carta = (...filas: Hoja['filas']): Hoja[] => [{ nombre: 'x', filas: [['Categoría', 'Producto', 'Descripción', 'Precio', 'Estación', 'Visible'], ...filas] }]

it.each(PLANTILLAS.map((p) => p.id))('descargar y volver a cargar sin tocar nada no cambia nada (%s)', (id) => {
  const d = conPlantilla(S(), id)
  const p = revisarPlanilla(leerXlsx(escribirXlsx(armarPlanilla(d))), d) as Plan
  expect(p.filas).toEqual([])
  expect(p.iguales).toBe(d.productos.length + d.insumos.length + d.mesas.length)
})
it('conserva acentos, comillas y signos', () => {
  const h = [{ nombre: 'A & B', filas: [['Ñandú <"\'&> 🍺', 1.5, null, 'x']] }]
  expect(leerXlsx(escribirXlsx(h))).toEqual([{ nombre: 'A & B', filas: h[0].filas }])
})
it('entiende precios escritos como texto y avisa los que no', () => {
  const p = revisar(carta(['Cervezas', 'corona', '', '$5.300', '', ''], ['Nueva', 'Café "Ñ"', 'x', '1,500', 'barra sin alcohol', 'no'], ['Nueva', 'Té', '', 'mil', 'Cocina Fría', ''], ['Nueva', 'Pie', '', -5, 'Cocina Fría'], ['Nueva', 'Otro', '', 10, 'Parrilla'], ['Nueva', 'Otro 2', '', 10, ''], ['Combos', 'Piscola Alto del Carmen', '', 7000, 'Barra Alcohol'], ['Cervezas', 'CORONA', '', 1, '']))
  expect(p.productos.map((x) => [x.nombre, x.precio, x.activo])).toEqual([['Corona', 5300, undefined], ['Café "Ñ"', 1500, false]])
  expect(p.filas.filter((f) => f.tipo === 'error').map((f) => f.fila)).toEqual([4, 5, 6, 7, 8, 9])
})
it('carga productos, stock y mesas sin borrar ni tocar pasos y recetas', () => {
  const antes = structuredClone(S().productos.find((x) => x.id === 'pisco_sour')!)
  const total = S().productos.length
  const p = revisar([
    ...carta(['Cócteles', 'Pisco Sour', 'Con limón de pica', 6000, 'Barra Sin Alcohol', ''], ['Promos', 'Pack', '', 9000, 'Barra Alcohol', ''], ['Promos', 'Pack 2', '', 9000, 'Barra Alcohol', '']),
    { nombre: 'i', filas: [['Insumo', 'Unidad', 'Costo por unidad', 'Stock', 'Stock mínimo'], ['Corona botella', '', '', 100, ''], ['Hielo', 'unidades', 2.5, 40, 5]] },
    { nombre: 'm', filas: [['Mesa', 'Zona', 'Sillas', 'Mesas que la forman'], ['Mesa 1', 'Patio', 6, 2], ['Mesa 90', 'Patio', 4, '']] },
  ])
  expect(p.filas.map((f) => f.tipo)).toEqual(['cambia', 'nuevo', 'nuevo', 'cambia', 'nuevo', 'cambia', 'nuevo'])
  expect(S().importarPlanilla(p)).toMatch(/autoriza/)
  useStore.setState({ edicionPlano: 'x' })
  expect(S().importarPlanilla(p)).toBeUndefined()
  const s = S()
  expect(s.productos).toHaveLength(total + 2)
  expect(s.productos.find((x) => x.id === 'pisco_sour')).toEqual({ ...antes, descripcion: 'Con limón de pica', precio: 6000, componentes: [{ ...antes.componentes[0], estacionId: 'sin_alcohol' }] })
  expect(s.categorias.filter((c) => c.nombre === 'Promos')).toHaveLength(1)
  expect(s.insumos.find((i) => i.id === 'corona')!.stock.central).toBe(100)
  expect(s.insumos.find((i) => i.nombre === 'Hielo')).toMatchObject({ unidad: 'un', costo: 2.5, minimo: 5, stock: { central: 40 } })
  const [m1, m90] = [s.mesas.find((m) => m.id === 'm-1')!, s.mesas.find((m) => m.nombre === 'Mesa 90')!]
  expect(m1).toMatchObject({ capacidad: 6, mesas: 2 })
  expect(m90.zonaId).toBe(m1.zonaId)
  expect([m90.x, m90.y]).not.toEqual([m1.x, m1.y])
})
