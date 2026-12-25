import { expect, it } from 'vitest'
import { datosDePrueba } from '../../store/seed'
import { PLANTILLAS } from '.'
import { CARTA } from './viaVenetoCarta'

const de = (id: string) => PLANTILLAS.find((p) => p.id === id)!.armar(datosDePrueba())

it.each(PLANTILLAS.map((p) => p.id))('la plantilla %s queda bien armada', (id) => {
  const c = de(id)
  for (const l of [c.estaciones, c.insumos, c.categorias, c.productos, c.promociones, c.zonas, c.mesas]) expect(new Set(l.map((x) => x.id)).size).toBe(l.length)
  for (const p of c.productos) {
    expect(c.categorias.some((x) => x.id === p.categoriaId)).toBe(true)
    expect(p.componentes.length && p.componentes.every((k) => c.estaciones.some((e) => e.id === k.estacionId))).toBe(true)
    for (const x of p.pasos) {
      expect(new Set(x.opciones.map((o) => o.id)).size).toBe(x.opciones.length)
      expect(x.opciones.every((o) => o.precio >= 0)).toBe(true)
      if (x.componenteId) expect(p.componentes.some((k) => k.id === x.componenteId)).toBe(true)
    }
    expect(new Set(p.pasos.map((x) => x.id)).size).toBe(p.pasos.length)
  }
  expect(c.mesas.every((m) => c.zonas.some((z) => z.id === m.zonaId))).toBe(true)
})
it('Vía Veneto trae la carta completa, con el precio grande y cada parte en su estación', () => {
  const { productos } = de('via_veneto')
  expect(productos).toHaveLength(Object.values(CARTA).flat().length + 16)
  const p = (n: string) => productos.find((x) => x.nombre === n)!
  expect(p('Vienesa italiana').precio + p('Vienesa italiana').pasos[0].opciones[1].precio).toBe(2950)
  expect(p('Pitcher Cristal + papas fritas').componentes.map((k) => k.estacionId)).toEqual(['alcohol', 'caliente'])
  expect(p('Promo Completo italiano + papas + Pepsi').componentes.map((k) => k.estacionId)).toEqual(['caliente', 'caliente', 'sin_alcohol'])
  expect(p('Corona Cero 330 cc').componentes[0].estacionId).toBe('sin_alcohol')
})
