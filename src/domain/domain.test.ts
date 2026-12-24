import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { hashPin, sha256 } from '../lib/sha256'
import {
  congelarCompartidos, consumoPorComensal, crearLinea, parteSiguiente, saldoCuenta, saldos, unidadesDePago, vincularPadrino,
} from './cuenta'
import { redondeoEfectivo, repartir } from './dinero'
import { aplicar2x1, precioVigente, promoVigente } from './promos'
import { faltantes, migrarBodegas, porciones, stockTotal } from './stock'
import { jornadaDe } from './tiempo'
import type { Cuenta, Insumo, Pago, Producto, Promocion } from './types'

const prod = (id: string, precio: number, extra: Partial<Producto> = {}): Producto => ({
  id, nombre: id, categoriaId: 'cat', precio, activo: true, pasos: [],
  componentes: [{ id: 'c', nombre: id, estacionId: 'barra', receta: [{ insumoId: 'i', cantidad: 50 }] }], ...extra,
})
const linea = (precio: number, comensalId: string | null) => ({
  ...crearLinea(prod('p', precio), { comensalId }, [], new Date()), estado: 'comandada' as const,
})
const cuenta = (lineas: Cuenta['lineas']): Cuenta => ({
  id: 'x', folio: 1, canal: 'mesa', garzonId: '#04', estado: 'abierta', abiertaEn: '', pagos: [], padrinos: {}, subgrupos: [],
  comensales: [{ id: 'a', nombre: 'Ana' }, { id: 'b', nombre: 'Beto' }, { id: 'c', nombre: 'Caro' }], lineas,
})
const pago = (monto: number, cubre: Record<string, number>) => ({ monto, cubre }) as Pago
const promo = (p: Partial<Promocion>): Promocion => ({
  id: 'h', nombre: 'HH', tipo: 'porcentaje', valor: 30, dias: [5], desde: '17:00', hasta: '20:00', categoriaIds: ['cat'], productoIds: [], activa: true, ...p,
})

it('sha256 coincide con la implementación de Node', () => {
  for (const t of ['', 'abc', 'ñandú 🍷', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(200)])
    expect(sha256(t)).toBe(createHash('sha256').update(t).digest('hex'))
  expect(hashPin('123456', 's1')).not.toBe(hashPin('123456', 's2'))
})

describe('dinero', () => {
  it('repartir nunca pierde ni crea pesos', () => {
    expect(repartir(10000, [1, 1, 1])).toEqual([3334, 3333, 3333])
    for (const [m, p] of [[9999, [3, 1, 7]], [1, [5, 5]], [0, [1, 2]]] as [number, number[]][])
      expect(repartir(m, p).reduce((a, b) => a + b, 0)).toBe(m)
  })
  it('redondeo de efectivo', () => {
    expect([1000, 1001, 1005, 1006, 1009].map((n) => n + redondeoEfectivo(n))).toEqual([1000, 1000, 1000, 1010, 1010])
  })
})

describe('cuenta', () => {
  it('reparte lo compartido y cuadra con el total', () => {
    const c = cuenta([linea(5000, 'a'), linea(10000, null)])
    expect(consumoPorComensal(c)).toEqual({ a: 8334, b: 3333, c: 3333 })
  })
  it('padrinos sin cadenas: el ahijado de un ahijado pasa al padrino final', () => {
    const c = cuenta([linea(1000, 'a'), linea(2000, 'b'), linea(4000, 'c')])
    vincularPadrino(c, 'b', 'a')
    vincularPadrino(c, 'a', 'c')
    expect(c.padrinos).toEqual({ a: 'c', b: 'c' })
    expect(unidadesDePago(c)).toMatchObject([{ titulo: 'Caro', saldo: 7000 }])
    vincularPadrino(c, 'c', 'a')
    expect(c.padrinos.c).toBeUndefined()
  })
  it('subgrupos absorben a los ahijados de sus miembros', () => {
    const c = cuenta([linea(1000, 'a'), linea(2000, 'b'), linea(4000, 'c')])
    c.subgrupos = [{ id: 'g', nombre: 'Pareja', comensalIds: ['a'] }]
    vincularPadrino(c, 'b', 'a')
    expect(unidadesDePago(c).map((u) => u.saldo)).toEqual([3000, 4000])
  })
  it('quien pagó y se fue no vuelve a deber por lo compartido', () => {
    const c = cuenta([linea(9000, null)])
    congelarCompartidos(c)
    c.pagos.push(pago(3000, { a: 3000 }))
    c.comensales[0].retirado = true
    c.lineas.push(linea(4000, null))
    expect(saldos(c)).toEqual({ a: 0, b: 5000, c: 5000 })
  })
  it('partes iguales suman exactamente la cuenta', () => {
    const c = cuenta([linea(10000, null)])
    const cobrado: number[] = []
    for (let i = 0; i < 3; i++) {
      const m = parteSiguiente(c, 3)
      cobrado.push(m)
      c.pagos.push(pago(m, {}))
      c.partes = { total: 3, pagadas: i + 1 }
    }
    expect(cobrado.reduce((a, b) => a + b)).toBe(10000)
    expect(saldoCuenta(c)).toBe(0)
  })
})

describe('promociones', () => {
  const vie = (h: number, d = 6) => new Date(2025, 5, d, h) // 6 jun 2025 = viernes
  it('respeta día y rango, incluida la madrugada', () => {
    expect([16, 17, 19, 20].map((h) => promoVigente(promo({}), vie(h)))).toEqual([false, true, true, false])
    const noche = promo({ desde: '22:00', hasta: '02:00' })
    expect(promoVigente(noche, vie(23))).toBe(true)
    expect(promoVigente(noche, vie(1, 7))).toBe(true)
    expect(promoVigente(noche, vie(1, 6))).toBe(false)
  })
  it('elige la más conveniente', () => {
    const r = precioVigente(prod('p', 1000), [promo({}), promo({ id: 'f', tipo: 'precio_fijo', valor: 600 })], vie(18))
    expect(r.precio).toBe(600)
  })
  it('2x1 junta unidades de distintos comensales y no regala los extras', () => {
    const p = [promo({ tipo: '2x1' })]
    const ls = ['a', 'b', 'c'].map((id) => crearLinea(prod('p', 5000), {
      comensalId: id, mods: [{ pasoId: '', titulo: '', opcionId: '', nombre: '', precio: 500 }],
    }, p, vie(18)))
    aplicar2x1(ls)
    expect(ls.reduce((a, l) => a + l.descuentoPromo, 0)).toBe(5000)
    expect(ls[0].precioUnit).toBe(5500)
  })
})

describe('stock', () => {
  const ins = (stock: Record<string, number>): Insumo => ({ id: 'i', nombre: 'Pisco', unidad: 'ml', costo: 1, minimo: 0, stock })
  it('porciones y faltantes según bodega', () => {
    const p = prod('p', 1)
    expect(porciones(p, [ins({ central: 120 })], 'unica')).toBe(2)
    expect(porciones(p, [ins({ central: 120 })], 'multi')).toBe(0)
    expect(faltantes([{ insumoId: 'i', bodegaId: 'central', cantidad: 70 }, { insumoId: 'i', bodegaId: 'central', cantidad: 70 }], [ins({ central: 120 })])).toEqual(['Pisco'])
  })
  it('migrar de bodega conserva el total', () => {
    const is = [ins({ central: 101 })]
    const ps = [prod('p', 1), prod('q', 1, { componentes: [{ id: 'z', nombre: 'q', estacionId: 'fria', receta: [{ insumoId: 'i', cantidad: 1 }] }] })]
    migrarBodegas(is, ps, 'multi')
    expect(is[0].stock).toEqual({ barra: 51, fria: 50 })
    migrarBodegas(is, ps, 'unica')
    expect(stockTotal(is[0])).toBe(101)
    expect(is[0].stock).toEqual({ central: 101 })
  })
})

it('la jornada nocturna corta a la hora configurada', () => {
  expect(jornadaDe(new Date(2025, 5, 7, 4, 59), '05:00')).toBe('2025-06-06')
  expect(jornadaDe(new Date(2025, 5, 7, 5, 0), '05:00')).toBe('2025-06-07')
})
