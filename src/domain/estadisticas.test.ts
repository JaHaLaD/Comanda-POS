import { describe, expect, it } from 'vitest'
import { datosDePrueba } from '../store/seed'
import { contextoDe, diaSemana, feriadoDe, pagoDe } from './dias'
import { acumular, clasificar, efectos, horasDe, puntosCojos, type ProductoVenta } from './estadisticas'
import { aCsv, hojasDe } from './exportar'
import type { Cuenta, Datos, Linea } from './types'

const iso = (j: string, h: number) => { const [a, m, d] = j.split('-').map(Number); return new Date(a, m - 1, d, h, 10).toISOString() }
const linea = (x: Partial<Linea>): Linea => ({ id: 'l', productoId: 'p', nombre: 'P', cantidad: 1, precioLista: 11900, precioUnit: 11900, mods: [], comensalId: null, estado: 'comandada', descuentoPromo: 0, descuento: 0, insumos: [], ...x })
let n = 0
const cuenta = (j: string, h: number, monto: number, x: Partial<Cuenta> = {}, l: Partial<Linea> = {}): Cuenta => ({
  id: `c${++n}`, folio: n, canal: 'mesa', garzonId: '#01', estado: 'cerrada', comensales: [{ id: 'a', nombre: 'A' }, { id: 'b', nombre: 'B' }], padrinos: {}, subgrupos: [], abiertaEn: iso(j, h), cerradaEn: iso(j, h),
  lineas: [linea({ precioUnit: monto, precioLista: monto, enviadaEn: iso(j, h), ...l })], pagos: [{ id: 'g', fecha: iso(j, h), jornada: j, cajaId: 'k', usuarioId: '#01', metodo: 'efectivo', monto, propina: 500, redondeo: 0 } as Cuenta['pagos'][number]], ...x,
}) as Cuenta
const calcular = (d: Datos, cs: Cuenta[], desde = '2026-03-01', hasta = '2026-03-31') => { const a = acumular(d, desde, hasta); cs.forEach(a.sumar); return a.resultado() }

describe('contexto del día', () => {
  it('conoce los feriados de Chile, también los que se mueven', () => {
    for (const j of ['2024-03-29', '2025-04-18', '2026-04-03', '2026-04-04', '2024-06-20', '2025-06-20', '2026-06-21', '2023-06-21', '2025-09-18', '2026-12-25', '2024-09-20', '2027-09-17', '2023-01-02']) expect(feriadoDe(j), j).toBeTruthy()
    expect([feriadoDe('2023-06-26'), feriadoDe('2023-06-29')]).toEqual(['San Pedro y San Pablo', undefined])
    expect([feriadoDe('2023-10-09'), feriadoDe('2023-10-27')]).toEqual(['Encuentro de Dos Mundos', 'Iglesias Evangélicas'])
    expect([feriadoDe('2024-10-31'), feriadoDe('2026-12-24')]).toEqual(['Iglesias Evangélicas', undefined])
  })
  it('quincena, fin de mes y corrección a mano', () => {
    expect(['2026-02-27', '2026-02-26', '2026-03-02', '2026-03-03', '2026-03-15', '2026-03-31'].map(pagoDe)).toEqual(['Fin de mes', undefined, 'Fin de mes', undefined, 'Quincena', 'Fin de mes'])
    expect(contextoDe('2026-12-25', { id: '', eventos: [], usuarioId: '', feriado: false }).feriado).toBeUndefined()
    expect(contextoDe('2026-12-22', { id: '', eventos: ['Show'], usuarioId: '', feriado: true })).toMatchObject({ feriado: 'Feriado', eventos: ['Show'] })
    expect(diaSemana('2026-12-25')).toBe(4)
  })
})

describe('estadísticas', () => {
  it('la madrugada cuenta en su jornada, con su hora real; lo anulado, lo abierto y lo de afuera del período no cuenta', () => {
    const d = datosDePrueba()
    // Sábado 7 a la 01:10, de la jornada del viernes 6.
    const tarde = cuenta('2026-03-07', 1, 10_000)
    tarde.pagos[0].jornada = '2026-03-06'
    const e = calcular(d, [tarde, cuenta('2026-03-06', 21, 5_000), cuenta('2026-03-06', 21, 9_000, { estado: 'abierta', cerradaEn: undefined }), cuenta('2026-02-28', 21, 7_000), cuenta('2026-03-06', 22, 0, { pagos: [], lineas: [linea({ estado: 'anulada' })] })])
    expect(e.dias).toEqual([expect.objectContaining({ jornada: '2026-03-06', ventas: 15_000, cuentas: 2, personas: 4 })])
    expect(e.calor).toEqual([{ dia: 4, hora: 1, venta: 10_000 }, { dia: 4, hora: 21, venta: 5_000 }])
    expect(horasDe(e, '05:00')).toEqual([21, 22, 23, 0, 1])
  })
  it('el margen descuenta IVA, costo del día de la venta y comisión de la app', () => {
    const d = datosDePrueba()
    const p = d.productos[0]
    const e = calcular(d, [
      cuenta('2026-03-02', 13, 23_800, {}, { productoId: p.id, cantidad: 2, precioUnit: 11_900, costoUnit: 4_000 }),
      cuenta('2026-03-02', 13, 0, { canal: 'app', app: { nombre: 'Rappi', total: 11_900, comision: 2_380 } as Cuenta['app'] }, { productoId: p.id, cantidad: 1, precioUnit: 9_000, costoUnit: 4_000 }),
      cuenta('2026-03-02', 13, 0, {}, { productoId: p.id, cantidad: 5, consumoPersonal: true, costoUnit: 4_000 }),
    ])
    // Neto: 20.000 + (11.900 − 2.380) / 1,19 = 28.000; costo 12.000; 3 unidades.
    expect(e.productos.find((x) => x.id === p.id)).toMatchObject({ unidades: 3, venta: 35_700, margen: 5_333, margenPct: 57 })
    expect(e.productos.filter((x) => x.unidades === 0).length).toBe(d.productos.filter((x) => x.activo).length - 1)
  })
  it('clasifica en los cuatro grupos y deja aparte lo que no tiene costo', () => {
    const p = (id: string, unidades: number, margen?: number): ProductoVenta => ({ id, nombre: id, categoria: 'x', unidades, venta: 0, margen })
    const m = clasificar([p('estrella', 100, 6000), p('caballo', 90, 1000), p('rompe', 5, 7000), p('perro', 0, 500), p('nada', 50)])
    expect(m.filas.map((x) => x.clase)).toEqual(['estrella', 'caballo', 'rompecabezas', 'perro'])
    expect(m.sinCosto.map((x) => x.id)).toEqual(['nada'])
    expect(clasificar([p('a', 0, 100), p('b', 0, 300)]).filas.map((x) => x.clase)).toEqual(['perro', 'rompecabezas'])
  })
  it('detecta la terraza con lluvia solo si hay días suficientes, y un día sin ventas en la zona cuenta como cero', () => {
    const d = datosDePrueba()
    const [z1, z2] = d.zonas
    const mesa = (z: string) => d.mesas.find((m) => m.zonaId === z)!.id
    const dias = ['02', '03', '04', '05', '06', '07'].map((x) => `2026-03-${x}`)
    d.dias = dias.map((id, i) => ({ id, clima: i < 3 ? 'lluvia' : 'despejado', eventos: i < 3 ? ['Partido'] : [], usuarioId: '#01' }))
    const cs = dias.flatMap((j, i) => [cuenta(j, 20, 30_000, { mesaId: mesa(z1.id) }), ...(i === 0 || i >= 3 ? [cuenta(j, 20, 60_000, { mesaId: mesa(z2.id) })] : [])])
    const e = calcular(d, cs)
    expect(puntosCojos(e)).toEqual([{ zona: z2.nombre, clima: 'lluvia', promedio: 20_000, otros: 60_000, baja: 67, dias: 3 }])
    expect(efectos(e).find((x) => x.nombre === 'Partido')).toEqual({ nombre: 'Partido', dias: 3, promedio: 50_000, otros: 90_000, cambio: -44 })
    d.dias.pop()
    d.dias.shift()
    expect(puntosCojos(calcular(d, cs))).toEqual([])
  })
  it('exporta tablas que Excel no puede ejecutar como fórmula', () => {
    const d = datosDePrueba()
    d.dias = [{ id: '2026-03-02', clima: 'lluvia', temperatura: 0, eventos: ['=HYPERLINK("x");1'], usuarioId: '#01' }]
    const hojas = hojasDe(calcular(d, [cuenta('2026-03-02', 13, 1000)]))
    expect(hojas.map((h) => h.nombre)).toEqual(['Días', 'Día y hora', 'Zona y clima', 'Menú'])
    expect(aCsv(hojas[0]).split('\r\n')[1]).toBe(`2026-03-02;Lunes;1000;1;2;Lluvia;0;;Fin de mes;"'=HYPERLINK(""x"");1"`)
  })
})
