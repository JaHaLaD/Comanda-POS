import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  const mem = () => {
    const m = new Map<string, string>()
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
  }
  Object.assign(globalThis, { localStorage: mem(), sessionStorage: mem() })
})
import { armarCierre, cobrosTardios, diferenciaDe, propinasDe, textoCierre } from './cierre'
import { soloDatos, useStore } from '../store'
import { datosDePrueba } from '../store/seed'
import type { Cierre, Insumo } from './types'

const S = () => useStore.getState()
const prod = (n: string) => S().productos.find((p) => p.nombre.startsWith(n))!
const vender = (producto: string, cantidad: number, metodo: 'efectivo' | 'debito', propina = 0) => {
  const id = S().crearPedido('mostrador')
  for (let i = 0; i < cantidad; i++) expect(S().agregarProducto(id, prod(producto), { comensalId: null })).toBeUndefined()
  const monto = S().cuentas.find((c) => c.id === id)!.lineas.reduce((a, l) => a + l.precioUnit * l.cantidad, 0)
  expect(S().registrarPago(id, { monto, propina, metodo, etiqueta: 'Todo' })).toBeUndefined()
  S().cerrarCuenta(id)
  return { id, monto }
}

beforeEach(() => {
  S().reiniciarDatos()
  useStore.setState({ promociones: [], cuentas: [], comandas: [], cajas: [], cierres: [], usuarioId: '#01' })
  S().abrirCaja(20_000)
})

describe('reporte de cierre', () => {
  it('lo vendido, los medios de pago y el arqueo cuadran entre sí', () => {
    const a = vender('Schop', 3, 'efectivo', 1000)
    const b = vender('Limonada', 2, 'debito', 500)
    const esperado = 20_000 + S().cuentas.flatMap((c) => c.pagos).filter((p) => p.metodo === 'efectivo').reduce((x, p) => x + p.monto + p.propina + p.redondeo, 0)
    expect(S().cerrarCaja(esperado - 700)).toBeUndefined()
    const c = S().cierres[0]
    expect([c.ventas, c.propina, c.cuentas, c.arqueos[0].esperado, diferenciaDe(c)]).toEqual([a.monto + b.monto, 1500, 2, esperado, -700])
    expect(c.productos.reduce((x, k) => x + k.monto, 0)).toBe(c.ventas)
    expect(c.productos.flatMap((k) => k.items).map((x) => x.cantidad).sort()).toEqual([2, 3])
    expect(c.medios.reduce((x, m) => x + m.ventas, 0)).toBe(c.ventas)
  })
  it('la jornada junta sus cajas y espera a la última; por caja, cada una lo suyo', () => {
    vender('Schop', 1, 'debito'); S().cerrarCaja(20_000)
    S().abrirCaja(0); vender('Schop', 2, 'debito'); S().cerrarCaja(0)
    expect(S().cierres[0].arqueos).toHaveLength(2)
    expect(S().cierres[0].productos[0].items[0].cantidad).toBe(3)
    S().configurar({ cierre: 'caja' })
    S().abrirCaja(0); vender('Schop', 4, 'debito')
    // Otra caja abierta en un equipo sin conexión no detiene el cierre por caja.
    S().cerrarCaja(0)
    expect([S().cierres[0].arqueos.length, S().cierres[0].productos[0].items[0].cantidad]).toEqual([1, 4])
    S().configurar({ cierre: 'jornada' })
    const n = S().cierres.length
    S().abrirCaja(0)
    useStore.setState((s) => ({ cajas: [...s.cajas, { ...s.cajas[0], id: 'otra' }] }))
    S().cerrarCaja(0)
    expect(S().cierres).toHaveLength(n)
    S().cerrarCaja(0)
    expect(S().cierres).toHaveLength(n + 1)
  })
  it('cada venta guarda lo que costó ese día', () => {
    const { id } = vender('Piscola', 2, 'debito')
    const costo = S().cuentas.find((c) => c.id === id)!.lineas[0].costoUnit!
    expect(costo).toBeGreaterThan(0)
    useStore.setState((s) => ({ insumos: s.insumos.map((i) => ({ ...i, costo: i.costo * 2 })) }))
    expect(S().cuentas.find((c) => c.id === id)!.lineas[0].costoUnit).toBe(costo)
  })
  it('avisa si después llegan cobros a una caja ya cerrada', () => {
    const { id } = vender('Schop', 1, 'debito'); S().cerrarCaja(20_000)
    const c = S().cierres[0]
    expect(cobrosTardios(c, S())).toBe(0)
    useStore.setState((s) => ({ cuentas: s.cuentas.map((x) => (x.id === id ? { ...x, pagos: [...x.pagos, { ...x.pagos[0], id: 'tarde', monto: 4000 }] } : x)) }))
    expect(cobrosTardios(c, S())).toBe(4000)
  })
  it('el fondo común reparte hasta el último peso', () => {
    const p = (garzonId: string, propina: number) => ({ p: { propina }, c: { garzonId } }) as Parameters<typeof propinasDe>[0][number]
    expect(propinasDe([p('a', 100), p('b', 0), p('c', 0)], 'comun').reduce((x, y) => x + y.monto, 0)).toBe(100)
  })
})

describe('inventario al cierre', () => {
  const insumo = (id: string, central: number, mas: Partial<Insumo> = {}): Insumo => ({ id, nombre: id, unidad: 'g', costo: 1, minimo: 1000, optimo: 5000, stock: { central }, ...mas })
  const dia = (n: number) => { const d = new Date(2026, 5, 10 + n); return `2026-06-${String(d.getDate()).padStart(2, '0')}` }
  const con = (insumos: Insumo[], vence?: string): Cierre => {
    const caja = { ...S().cajas[0], cerradaEn: S().cajas[0].abiertaEn, cerradaPor: '#01', contado: 20_000 }
    const compras = vence ? [{ id: 'c', fecha: '2026-06-01', proveedor: 'X', bodegaId: 'central', lineas: [{ id: 'l', insumoId: insumos[0].id, recibido: 1, factor: 1000, rendimiento: 100, vence }] }] : []
    return armarCierre({ ...soloDatos(S()), insumos, compras: compras as never, cajas: [caja] }, { id: 'x', cajaId: caja.id, usuarioId: '#01', ahora: new Date(2026, 5, 10, 23) })
  }
  it('todo sobre el mínimo es óptimo', () => expect(textoCierre(con([insumo('Palta', 4000)]))).toContain('[OK] INVENTARIO ÓPTIMO (VERDE)'))
  it('separa bajo de agotado, con cuánto comprar', () => {
    const t = textoCierre(con([insumo('Palta', 0, { rendimiento: 50 }), insumo('Tomate', 900)]))
    expect(t).toMatch(/\[X\] CRÍTICO[\s\S]*Palta \(AGOTADO\)[\s\S]*COMPRAR 10 kg[\s\S]*\[!\] STOCK BAJO[\s\S]*Tomate[\s\S]*COMPRAR 4,1 kg/)
    expect(t).not.toContain('[OK]')
  })
  it('lo que vence en 48 horas es urgente, y a los tres días todavía no', () => {
    expect(con([insumo('Leche', 4000)], dia(2)).inventario.porVencer).toMatchObject([{ nombre: 'Leche', dias: 2 }])
    expect(con([insumo('Leche', 4000)], dia(3)).inventario.porVencer).toEqual([])
  })
  it('sin insumos no dice que está óptimo', () => expect(textoCierre(con([]))).toContain('Sin insumos cargados.'))
  it('ninguna línea se pasa de 40 columnas', () => {
    const largo = 'Solomillo de cerdo marinado en cerveza artesanal ahumada con merkén'
    const c = con([insumo(largo, 0), insumo('Corto', 900)])
    c.productos = [{ categoria: largo, cantidad: 1, monto: 156_000, items: [{ nombre: largo, cantidad: 124, monto: 1_156_000 }, { nombre: 'Churrasco Italiano', cantidad: 24, monto: 156_000 }] }]
    c.local = largo; c.responsable = largo; c.propinas.personas = [{ nombre: largo, monto: 5 }]; c.propina = 5
    const ls = textoCierre(c).split('\n')
    expect(ls.filter((l) => l.length > 40)).toEqual([])
    expect(ls).toContain('24x Churrasco Italiano          $156.000')
  })
})

describe('respaldos antiguos', () => {
  it('se cargan aunque no traigan compras ni cierres', () => {
    const { compras: _c, cierres: _k, ...viejo } = datosDePrueba()
    expect(S().importarDatos(JSON.stringify(viejo))).toBeUndefined()
    expect([S().compras, S().cierres]).toEqual([[], []])
  })
  it('un archivo cualquiera se rechaza', () => {
    for (const x of ['null', '{}', '[]', 'hola']) expect(S().importarDatos(x)).toBeDefined()
  })
})
