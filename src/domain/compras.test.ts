import { describe, expect, it } from 'vitest'
import { costoLimpio, costoPromedio, efecto, envaseDe, faltasDe, idCompra, vincular } from './compras'
import { fechaDe, leerTexto, leerXml, rutValido } from './factura'
import { alertasDe, lotes, nivelDe, revisarConteo, sugerencia, unidadesDe, verCantidad } from './insumos'
import type { Compra, Config, Insumo } from './types'

const palta: Insumo = { id: 'palta', nombre: 'Palta Hass', unidad: 'g', costo: 0, minimo: 2000, rendimiento: 65, stock: { central: 0 } }
const config = {} as Config
const con = (i: Insumo, central: number, mas: Partial<Insumo> = {}): Insumo => ({ ...i, ...mas, stock: { central } })
const total = (i: Insumo) => i.stock.central
const linea = (x: object = {}) => ({ id: 'l', descripcion: 'PALTA HASS', insumoId: 'palta', factor: 1000, unidad: 'kg', facturado: 10, recibido: 10, precio: 3500, rendimiento: 65, ...x })
const compra = (id: string, lineas: object[], mas: object = {}) => ({ id, fecha: '2026-01-01T00:00:00Z', proveedor: 'Feria', bodegaId: 'central', lineas, ...mas }) as unknown as Compra

describe('rendimiento y costo', () => {
  it('10 kg de palta al 65% a $3.500 dan 6,5 kg limpios a $5.385', () => {
    const e = efecto([linea()], [palta], total).get('palta')!
    expect(e.entra).toBe(6500)
    expect(Math.round(e.costo * 1000)).toBe(5385)
    expect(Math.round(costoLimpio(3500, 1000, 65) * 1000)).toBe(5385)
  })
  it('promedia con lo que quedaba, y parte de cero si el stock estaba en negativo', () => {
    expect(Math.round(costoPromedio(2000, 4, 6500, 35000 / 6500) * 1000)).toBe(5059)
    expect(costoPromedio(-300, 4, 100, 7)).toBe(7)
  })
  it('sin precio entra el producto y el costo no cambia', () => expect(efecto([linea({ precio: 0 })], [con(palta, 100, { costo: 5 })], total).get('palta')).toEqual({ entra: 6500, costo: 5 }))
  it('dos líneas del mismo insumo se suman', () => expect(efecto([linea(), linea({ recibido: 2 })], [palta], total).get('palta')!.entra).toBe(7800))
})

describe('recepción incompleta', () => {
  it('facturan 8 y llegan 6: se reclaman 2', () => expect(faltasDe([linea({ facturado: 8, recibido: 6 })])).toEqual([{ descripcion: 'PALTA HASS', cantidad: 2, unidad: 'kg', monto: 7000 }]))
  it('si llega de más no hay reclamo', () => expect(faltasDe([linea({ recibido: 11 })])).toEqual([]))
  it('la misma factura siempre tiene el mismo id', () => {
    const a = idCompra({ proveedor: 'X', rut: '76.123.456-0', documento: 'factura', numero: '00123' }, 'u')
    expect(idCompra({ proveedor: 'Equis Ltda', rut: '76.123.456-0', documento: 'factura', numero: '123' }, 'v')).toBe(a)
    expect(idCompra({ proveedor: 'X', documento: 'otro', numero: '' }, 'libre')).toBe('libre')
  })
})

describe('medidas y conteo', () => {
  it('ofrece kilos y las medidas propias', () => expect(unidadesDe({ unidad: 'g', medidas: [{ id: 'c', nombre: 'cucharada', cantidad: 15 }] }).map((u) => [u.nombre, u.factor])).toEqual([['g', 1], ['kg', 1000], ['cucharada', 15]]))
  it('respeta la tolerancia general y la propia', () => {
    expect(revisarConteo(palta, 1000, 950, config).fuera).toBe(false)
    expect(revisarConteo(palta, 1000, 940, config).fuera).toBe(true)
    expect(revisarConteo({ ...palta, tolerancia: 10 }, 1000, 940, config).fuera).toBe(false)
    expect(revisarConteo(palta, 0, 10, config).fuera).toBe(true)
    expect(revisarConteo(palta, 0, 0, config).fuera).toBe(false)
  })
  it('escribe cantidades legibles', () => expect([verCantidad(6500, 'g'), verCantidad(800, 'ml'), verCantidad(3, 'un')]).toEqual(['6,5 kg', '800 ml', '3 un']))
})

describe('alertas', () => {
  it('amarillo bajo el mínimo, rojo desde la mitad', () => expect([2001, 2000, 1001, 1000, 0, -5].map((n) => nivelDe(con(palta, n), config))).toEqual(['bien', 'bajo', 'bajo', 'critico', 'critico', 'critico']))
  it('sugiere comprar contando la merma: faltan 6,5 kg limpios, hay que pedir 10', () => expect(sugerencia(con(palta, 500, { optimo: 7000 }), config)).toMatchObject({ faltan: 6500, comprar: 10000 }))
  it('las unidades se piden enteras', () => expect(sugerencia({ ...palta, unidad: 'un', rendimiento: 90, optimo: 10, minimo: 5, stock: { central: 0 } }, config).comprar).toBe(12))
  it('estima que se usa primero lo que vence antes', () => {
    const cs = [compra('a', [linea({ id: 'a1', vence: '2026-01-10' })]), compra('b', [linea({ id: 'b1', vence: '2026-01-20' })])]
    expect(lotes([con(palta, 8000)], cs, '2026-01-08').map((l) => [l.vence, l.quedan, l.dias])).toEqual([['2026-01-10', 1500, 2], ['2026-01-20', 6500, 12]])
    expect(alertasDe([con(palta, 6500)], cs, config, '2026-01-08').porVencer).toEqual([])
    expect(alertasDe([con(palta, 8000)], cs, config, '2026-01-12').porVencer[0].dias).toBe(-2)
    expect(lotes([con(palta, 8000)], [{ ...cs[0], agotadas: ['a1'] }], '2026-01-08')).toEqual([])
  })
})

describe('leer el XML del SII', () => {
  const xml = (tipo: string, mas = '') => `<?xml version="1.0" encoding="ISO-8859-1"?><DTE><Documento ID="F1"><Encabezado><IdDoc><TipoDTE>${tipo}</TipoDTE><Folio>4521</Folio><FchEmis>2026-01-12</FchEmis>${mas}</IdDoc><Emisor><RUTEmisor>76086428-5</RUTEmisor><RznSoc>Frutas &amp; Verduras Ltda</RznSoc></Emisor></Encabezado>
    <Detalle><NroLinDet>1</NroLinDet><NmbItem>PALTA HASS</NmbItem><QtyItem>10</QtyItem><UnmdItem>KG</UnmdItem><PrcItem>4000</PrcItem><DescuentoMonto>5000</DescuentoMonto><MontoItem>35000</MontoItem></Detalle>
    <Detalle><NmbItem>LIMON</NmbItem><QtyItem>2.5</QtyItem><PrcItem>1190</PrcItem><MontoItem>2975</MontoItem></Detalle></Documento></DTE>`
  it('trae proveedor, folio y precios con su descuento', () => expect(leerXml(xml('33'))).toMatchObject({
    documento: 'factura', numero: '4521', proveedor: 'Frutas & Verduras Ltda', rut: '76.086.428-5', emitida: '2026-01-12',
    lineas: [{ descripcion: 'PALTA HASS', unidad: 'KG', cantidad: 10, precio: 3500 }, { descripcion: 'LIMON', cantidad: 2.5, precio: 1190 }],
  }))
  it('si los precios vienen con IVA, los deja netos', () => expect(leerXml(xml('33', '<MntBruto>1</MntBruto>'))).toMatchObject({ lineas: [{}, { precio: 1000 }] }))
  it('no acepta notas de crédito ni otros archivos', () => { expect(leerXml(xml('61'))).toHaveProperty('error'); expect(leerXml('<a/>')).toHaveProperty('error') })
})

describe('leer texto', () => {
  const filas = `DISTRIBUIDORA LOS ANDES LTDA R.U.T.: 76.086.428-5
Venta de frutas FACTURA ELECTRONICA
Av. Matta 123 N° 004521
Fecha Emisión: 12 de Enero del 2026
Señor(es): VIA VENETO SPA RUT 77.111.111-1
Código Descripción Cant. Unidad Precio Unit. Total
001 PALTA HASS 10 KG 3.500 35.000
002 COCA COLA 350 CC 24 UN 650 15.600
003 QUESO GAUDA 2,5 KG 8.990 22.475
004 HARINA 10.000 1.000 10.000
005 ACEITE 12 $ 2.000 21.600
MONTO NETO $ 104.675
I.V.A. 19% $ 19.888
TOTAL $ 124.563`.split('\n')
  const x = leerTexto(filas)
  it('encabezado', () => expect(x).toMatchObject({ documento: 'factura', numero: '4521', rut: '76.086.428-5', emitida: '2026-01-12', proveedor: 'DISTRIBUIDORA LOS ANDES LTDA' }))
  it('productos, usando que cantidad × precio = total', () => expect(x.lineas.map((l) => [l.descripcion, l.cantidad, l.precio, !!l.dudosa])).toEqual([
    ['PALTA HASS', 10, 3500, false], ['COCA COLA 350 CC', 24, 650, false], ['QUESO GAUDA', 2.5, 8990, false], ['HARINA', 10, 1000, false], ['ACEITE', 12, 1800, true],
  ]))
  it('avisa si las líneas no suman el neto', () => { expect(x.avisos).toEqual([]); expect(leerTexto(filas.filter((f) => !f.includes('PALTA'))).avisos[0]).toMatch(/puede faltar/) })
  it('una foto ilegible no inventa nada', () => expect(leerTexto(['~~ x', '3 4'])).toMatchObject({ lineas: [], avisos: [/No se reconocieron/] }) as unknown)
  it('si no se lee la cantidad, la saca del total y la deja por revisar', () =>
    expect(leerTexto(['Detalle Cantidad Precio Total', 'F01 PALTA HASS 3.500| 35.000', 'NETO 35.000']).lineas).toEqual([{ descripcion: 'F01 PALTA HASS', unidad: '', cantidad: 10, precio: 3500, dudosa: true }]))
  it('fechas', () => expect([fechaDe('12/01/26'), fechaDe('31-02-2026'), fechaDe('5 sept 2026')]).toEqual(['2026-01-12', undefined, '2026-09-05']))
  it('RUT con dígito malo no vale', () => expect([rutValido('76.086.428-5'), rutValido('76.086.428-6')]).toEqual(['76.086.428-5', undefined]))
})

describe('vincular con la bodega', () => {
  const insumos = [palta, con({ ...palta, id: 'tomate', nombre: 'Tomate' }, 0), { ...palta, id: 'pisco', nombre: 'Pisco', unidad: 'ml' as const }]
  it('por nombre', () => expect(vincular('TOMATES LARGA VIDA', 'X', [], insumos)).toEqual({ insumoId: 'tomate', factor: 1000, unidad: 'kg' }))
  it('recuerda lo que se eligió antes con ese proveedor', () => expect(vincular('COD 88 FRUTA VERDE', 'Feria', [compra('a', [linea({ descripcion: 'Cod 88 fruta verde' })])], insumos)).toMatchObject({ insumoId: 'palta' }))
  it('si no sabe, no adivina', () => expect(vincular('SERVILLETAS', 'X', [], insumos)).toBeUndefined())
  it('saca el envase de la descripción', () => { expect(envaseDe('pisco 35 750 cc', insumos[2])).toEqual({ factor: 750, unidad: 'envase' }); expect(envaseDe('harina 25 kg', palta)).toEqual({ factor: 25000, unidad: 'envase' }) })
})
