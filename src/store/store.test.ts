import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  const mem = () => {
    const m = new Map<string, string>()
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
  }
  Object.assign(globalThis, { localStorage: mem(), sessionStorage: mem() })
})
import { borradores, saldoCuenta, saldos, totalCuenta, unidadesDePago } from '../domain/cuenta'
import { cuentaDeMesa } from '../domain/mesas'
import { ticketsDe } from '../domain/ticket'
import type { PermisoAutorizacion } from '../domain/types'
import { efectivoEsperado } from './admin'
import { useStore } from './index'
import { descuentosDeCuenta, desglose } from '../domain/cuenta'
import { disponible } from '../domain/union'

const S = () => useStore.getState()
const PIN = '123456'
const prod = (id: string) => S().productos.find((p) => p.id === id)!
const stock = (id: string) => S().insumos.find((i) => i.id === id)!.stock
const aut = (permiso: PermisoAutorizacion, quien = '#02') => {
  const r = S().autorizar({ permiso, detalle: 'prueba' }, quien, PIN)
  if ('error' in r) throw new Error(r.error)
  return r.id
}
const abrir = (mesa: string, ...n: string[]) => {
  const r = S().abrirMesa(mesa, n)
  if ('error' in r) throw new Error(r.error)
  return r.id
}
const cuenta = (id: string) => S().cuentas.find((c) => c.id === id)!

beforeEach(() => {
  S().reiniciarDatos()
  useStore.setState({ promociones: [] })
  expect(S().iniciarTurno('#04', PIN)).toBeUndefined()
})

describe('PIN y autorizaciones', () => {
  it('exige el PIN correcto y bloquea tras cinco fallos', () => {
    for (let i = 0; i < 4; i++) expect(S().iniciarTurno('#03', '000000')).toMatch(/PIN incorrecto/)
    expect(S().iniciarTurno('#03', '000000')).toMatch(/Demasiados/)
    expect(S().iniciarTurno('#03', PIN)).toMatch(/Espera/)
  })
  it('registra quién pide y quién aprueba, y rechaza a quien no tiene permiso', () => {
    expect(S().autorizar({ permiso: 'aut_anular', detalle: 'x' }, '#05', PIN)).toHaveProperty('error')
    S().autorizar({ permiso: 'aut_anular', detalle: 'x' }, '#02', '999999')
    aut('aut_anular')
    expect(S().autorizaciones.map((a) => [a.solicitaId, a.apruebaId, a.resultado])).toEqual([['#04', '#02', 'aprobada'], ['#04', '#02', 'rechazada']])
  })
  it('una autorización sirve una sola vez y solo para su acción', () => {
    const c = cuentaDeMesa('m-5', S().cuentas)!
    const a = aut('aut_descuento')
    expect(S().anularLinea(c.id, c.lineas[0].id, 1, 'x', a)).toBeTruthy()
    const d = { tipo: 'porcentaje' as const, valor: 10, motivo: 'x' }
    expect(S().aplicarDescuento(c.id, d, a)).toBeUndefined()
    expect(S().aplicarDescuento(c.id, d, a)).toBeTruthy()
  })
  it('no permite quedarse sin administrador', () => {
    const admin = S().perfiles.find((p) => p.id === 'admin')!
    expect(S().guardarPerfil({ ...admin, permisos: ['mesas'] })).toMatch(/al menos una persona/)
  })
  it('exige PIN de exactamente seis dígitos', () => {
    for (const pin of ['12345', '1234567', '12a456'])
      expect(S().guardarUsuario({ nombre: 'N', perfilId: 'garzon', activo: true, pin })).toMatch(/6 dígitos/)
    expect(S().guardarUsuario({ nombre: 'N', perfilId: 'garzon', activo: true, pin: '654321' })).toBeUndefined()
    expect(S().usuarios.at(-1)!.id).toBe('#07')
  })
})

describe('comandas', () => {
  it('para varios: cada uno recibe los suyos, y si no alcanza el stock no se agrega ninguno', () => {
    const id = abrir('m-1', 'Biggie', 'Carlos', 'Cata')
    const [b, c, t] = cuenta(id).comensales.map((x) => x.id)
    const corona = S().productos.find((p) => p.id === 'corona')!
    expect(S().agregarProducto(id, corona, { para: b })).toBeUndefined()
    expect(S().agregarProducto(id, corona, { para: [{ comensalId: b, cantidad: 1 }, { comensalId: c, cantidad: 2 }] })).toBeUndefined()
    const ver = () => cuenta(id).lineas.map((l) => [l.comensalId, l.cantidad])
    expect(ver()).toEqual([[b, 2], [c, 2]])
    expect(S().agregarProducto(id, corona, { para: [{ comensalId: b, cantidad: 1 }, { comensalId: t, cantidad: 40 }] })).toMatch(/quedan/)
    expect(ver()).toEqual([[b, 2], [c, 2]])
  })
  it('un combo se divide entre estaciones y descuenta stock', () => {
    const id = abrir('m-3', 'Ana')
    const antes = [stock('whisky').central, stock('lata_coca').central]
    const mods = [{ pasoId: 'hielo', titulo: 'Hielo', opcionId: 'poco', nombre: 'Poco hielo', precio: 0 }]
    expect(S().agregarProducto(id, prod('combo_whisky'), { comensalId: null, cantidad: 2, mods })).toBeUndefined()
    S().notaEstacion(id, 'alcohol', ' Primero ')
    S().notaEstacion(id, 'caliente', 'no va')
    expect(S().enviarComanda(id)).toBeUndefined()
    const k = S().comandas.at(-1)!
    expect(k.items.map((i) => [i.estacionId, i.cantidad, i.mods])).toEqual([['alcohol', 2, ['Poco hielo']], ['sin_alcohol', 2, []]])
    expect(k.notas).toEqual({ alcohol: 'Primero' })
    expect([stock('whisky').central, stock('lata_coca').central]).toEqual([antes[0] - 120, antes[1] - 2])
  })
  it('stock en 0: bloquea o solo advierte', () => {
    const id = abrir('m-3', 'Ana')
    expect(S().agregarProducto(id, prod('salmon'), { comensalId: null })).toMatch(/agotado/)
    expect(S().agregarProducto(id, prod('cheesecake'), { comensalId: null, cantidad: 4 })).toMatch(/Solo quedan 3/)
    S().configurar({ stockCero: 'advertir' })
    expect(S().agregarProducto(id, prod('salmon'), { comensalId: null })).toBeUndefined()
    expect(S().enviarComanda(id)).toBeUndefined()
  })
  it('anular parcialmente devuelve insumos solo si no se empezó', () => {
    const id = abrir('m-3', 'Ana')
    S().agregarProducto(id, prod('coca'), { comensalId: null, cantidad: 3 })
    S().enviarComanda(id)
    const tras = stock('lata_coca').central
    const l = () => cuenta(id).lineas[0]
    expect(S().anularLinea(id, l().id, 1, 'error', aut('aut_anular'))).toBeUndefined()
    expect([l().cantidad, totalCuenta(cuenta(id)), stock('lata_coca').central]).toEqual([2, 4400, tras + 1])
    S().marcarItems(S().comandas.at(-1)!.items.map((i) => i.id), 'preparando')
    expect(S().anularLinea(id, l().id, 2, 'error', aut('aut_anular'))).toBeUndefined()
    expect([totalCuenta(cuenta(id)), stock('lata_coca').central]).toEqual([0, tras + 1])
  })
  it('multi-bodega descuenta de la estación', () => {
    S().configurar({ bodega: 'multi' })
    const antes = stock('lata_coca').sin_alcohol
    const id = abrir('m-3', 'Ana')
    S().agregarProducto(id, prod('coca'), { comensalId: null })
    S().enviarComanda(id)
    expect(stock('lata_coca').sin_alcohol).toBe(antes - 1)
  })
  it('eliminar una estación traspasa sus productos', () => {
    expect(S().eliminarEstacion('fria', 'fria')).toBeTruthy()
    expect(S().eliminarEstacion('fria', 'caliente')).toBeUndefined()
    expect(prod('ceviche').componentes[0].estacionId).toBe('caliente')
  })
})

describe('cobro', () => {
  const mesa = () => {
    const id = abrir('m-3', 'Ana', 'Beto', 'Caro')
    const [a, b, c] = cuenta(id).comensales.map((x) => x.id)
    S().agregarProducto(id, prod('schop'), { comensalId: a })
    S().agregarProducto(id, prod('corona'), { comensalId: b })
    S().agregarProducto(id, prod('chorrillana'), { comensalId: null })
    S().enviarComanda(id)
    return { id, a, b, c }
  }
  const pagar = (id: string, monto: number, comensalIds?: string[], extra = {}) =>
    S().registrarPago(id, { monto, comensalIds, propina: 0, metodo: 'debito', etiqueta: 't', ...extra })

  it('cobro anticipado, retiro y cierre cuadran', () => {
    const { id, a, b } = mesa()
    expect(S().retirarComensal(id, a)).toBe('deuda')
    expect(S().cerrarCuenta(id)).toMatch(/saldo/)
    expect(pagar(id, 9800, [a])).toBeUndefined()
    expect(S().retirarComensal(id, a)).toBeUndefined()
    S().agregarProducto(id, prod('papas_bravas'), { comensalId: null })
    expect(pagar(id, 100)).toMatch(/sin enviar/)
    S().enviarComanda(id)
    expect(saldos(cuenta(id))[a]).toBe(0)
    S().asignarPadrino(id, b, cuenta(id).comensales[2].id)
    const u = unidadesDePago(cuenta(id)).find((x) => x.saldo > 0)!
    expect(u.saldo).toBe(saldoCuenta(cuenta(id)))
    expect(pagar(id, u.saldo + 1, u.comensalIds)).toMatch(/supera/)
    expect(pagar(id, u.saldo, u.comensalIds)).toBeUndefined()
    expect(S().cerrarCuenta(id)).toBeUndefined()
    expect(cuentaDeMesa('m-3', S().cuentas)).toBeUndefined()
  })
  it('no se puede anular ni descontar lo que ya se pagó', () => {
    const { id, a } = mesa()
    pagar(id, 9800, [a])
    const l = cuenta(id).lineas[0]
    const au = aut('aut_anular')
    expect(S().anularLinea(id, l.id, 1, 'x', au)).toMatch(/ya fue pagado/)
    expect(S().autorizaciones.find((x) => x.id === au)!.usada).toBe(false)
  })
  it('partes iguales con descuento previo', () => {
    const { id } = mesa()
    S().aplicarDescuento(id, { tipo: 'monto', valor: 1000, motivo: 'x' }, aut('aut_descuento'))
    expect(totalCuenta(cuenta(id))).toBe(23300)
    for (let i = 0; i < 3; i++) expect(pagar(id, Math.ceil(saldoCuenta(cuenta(id)) / (3 - i)), undefined, { partes: 3 })).toBeUndefined()
    expect(saldoCuenta(cuenta(id))).toBe(0)
  })
  it('consumo de personal queda en $0 y se puede cerrar', () => {
    const { id } = mesa()
    expect(S().consumoPersonal(id, '#04', aut('aut_consumo_personal'))).toBeUndefined()
    expect(totalCuenta(cuenta(id))).toBe(0)
    expect(S().cerrarCuenta(id)).toBeUndefined()
  })
  it('mostrador comanda recién al pagar, y sin caja no se cobra', () => {
    const id = S().crearPedido('mostrador')
    S().agregarProducto(id, prod('espresso'), { comensalId: null })
    const n = S().comandas.length
    const caja = S().cajas[0].id
    const antes = efectivoEsperado(S(), caja)
    expect(pagar(id, 2000, undefined, { metodo: 'efectivo', propina: 204, recibido: 5000 })).toBeUndefined()
    expect([S().comandas.length, borradores(cuenta(id)).length]).toEqual([n + 1, 0])
    expect(efectivoEsperado(S(), caja) - antes).toBe(2200)
    S().cerrarCuenta(id)
    expect(S().cerrarCaja(1000)).toBeUndefined()
    expect(pagar(mesa().id, 1000)).toMatch(/caja está cerrada/)
  })
  it('la venta rápida divide la comanda por estación con su mensaje', () => {
    const id = S().crearPedido('mostrador', { nombre: 'Camila' })
    S().agregarProducto(id, prod('piscola'), { comensalId: null })
    S().notaEstacion(id, 'alcohol', 'Para llevar')
    S().notaEstacion(id, 'fria', 'no tiene productos')
    expect(pagar(id, 6500)).toBeUndefined()
    const ts = ticketsDe(S().comandas.at(-1)!, S().estaciones, S().usuarios)
    expect(ts.map((t) => [t.area, t.mensaje, t.platos.length])).toEqual([['BARRA ALCOHOL', 'Para llevar', 1], ['BARRA SIN ALCOHOL', undefined, 1]])
    expect(ts[0].cabecera).toEqual({ sector: 'Mostrador', clave: 'CLIENTE', valor: 'Camila' })
    expect(ts[0].comensales).toEqual([])
    expect(cuenta(id).notasEstacion).toBeUndefined()
  })
  it('retiro de efectivo exige autorización', () => {
    expect(S().moverEfectivo('retiro', 5000, 'gas')).toMatch(/autorización/)
    expect(S().moverEfectivo('retiro', 5000, 'gas', aut('aut_retiro'))).toBeUndefined()
    expect(S().cajas[0].movimientos[0]).toMatchObject({ usuarioId: '#04', apruebaId: '#02' })
  })
})

describe('plano', () => {
  it('unir mesas con cuentas abiertas junta consumos sin alterar lo de cada uno', () => {
    expect(S().unirMesas(['m-2', 'm-5'])).toMatch(/autoriza/)
    S().abrirEdicionPlano(aut('aut_editar_plano'))
    const previos = ['m-2', 'm-5'].map((m) => saldos(cuentaDeMesa(m, S().cuentas)!))
    expect(S().unirMesas(['m-2', 'm-5'])).toBeUndefined()
    expect(saldos(cuentaDeMesa('m-2', S().cuentas)!)).toEqual({ ...previos[0], ...previos[1] })
    expect(S().eliminarMesa('m-5')).toMatch(/Divide/)
    expect(S().dividirMesas('m-5')).toBeUndefined()
    expect(S().unirMesas(['m-1', 'm-11'])).toMatch(/misma zona/)
  })
})

describe('unir mesas al superar la capacidad', () => {
  const m = (id: string) => S().mesas.find((x) => x.id === id)!
  it('presta, no deja abrir la prestada completa y devuelve al cerrar', () => {
    const r = S().abrirMesa('m-8', ['a', 'b', 'c'], undefined, { 'm-4': 1 }) as { id: string }
    expect(cuenta(r.id).prestamos).toMatchObject([{ mesaId: 'm-4', mesas: 1, sillas: 2 }])
    expect(S().sumarMesas(r.id, { 'm-4': 1 })).toBeUndefined()
    expect(disponible(m('m-4'), S().cuentas).mesas).toBe(0)
    expect(S().abrirMesa('m-4', ['x'])).toHaveProperty('error')
    expect(S().sumarMesas(r.id, { 'm-4': 1 })).toMatch(/disponible/)
    expect(S().cerrarCuenta(r.id)).toBeUndefined()
    expect(disponible(m('m-4'), S().cuentas)).toEqual({ mesas: 2, sillas: 4 })
  })
  it('se puede devolver antes, y no se presta una ocupada', () => {
    const r = S().abrirMesa('m-8', ['a', 'b', 'c'], undefined, { 'm-4': 2 }) as { id: string }
    S().devolverMesa(r.id, 'm-4')
    expect(disponible(m('m-4'), S().cuentas).mesas).toBe(2)
    expect(S().sumarMesas(r.id, { 'm-2': 1 })).toMatch(/disponible/)
  })
})

it('separa el descuento de un producto del de toda la cuenta, también al anular una parte', () => {
  const id = abrir('m-1', 'a', 'b')
  S().agregarProducto(id, prod('corona'), { comensalId: null, cantidad: 2 })
  S().agregarProducto(id, prod('limonada'), { comensalId: null })
  S().enviarComanda(id)
  const [l] = cuenta(id).lineas
  const bruto = totalCuenta(cuenta(id))
  const deLinea = l.cantidad * l.precioUnit
  S().aplicarDescuento(id, { tipo: 'porcentaje', valor: 50, motivo: 'demora', lineaId: l.id }, aut('aut_descuento'))
  S().aplicarDescuento(id, { tipo: 'porcentaje', valor: 10, motivo: 'cumpleaños' }, aut('aut_descuento'))
  const c = cuenta(id)
  expect(c.lineas[0].motivoDescuento).toBe('Descuento 50%: demora')
  expect(desglose(c.lineas[0]).item).toBe(deLinea / 2)
  const [general, ...mas] = descuentosDeCuenta(c.lineas)
  expect(mas).toEqual([])
  expect(general).toEqual({ motivo: 'Descuento 10%: cumpleaños', monto: Math.round((bruto - deLinea / 2) * 0.1) })
  expect(totalCuenta(c)).toBe(bruto - deLinea / 2 - general.monto)
  expect(S().anularLinea(id, l.id, 1, 'x', aut('aut_anular'))).toBeUndefined()
  const vivas = cuenta(id).lineas.filter((x) => x.estado !== 'anulada').map(desglose)
  expect(vivas.reduce((a, d) => a + d.bruto - d.promo - d.item - d.cuenta, 0)).toBe(totalCuenta(cuenta(id)))
})

describe('mover solo algunas unidades', () => {
  const [A, B] = [0, 1]
  const tres = (enviar: boolean) => {
    const id = abrir('m-1', 'a', 'b')
    const g = cuenta(id).comensales.map((c) => c.id)
    S().agregarProducto(id, prod('corona'), { comensalId: g[A], cantidad: 3 })
    if (enviar) S().enviarComanda(id)
    return { id, g, l: cuenta(id).lineas[0] }
  }
  const reparto = (id: string) => cuenta(id).lineas.filter((l) => l.estado !== 'anulada').map((l) => [cuenta(id).comensales.findIndex((c) => c.id === l.comensalId), l.cantidad])
  it('por enviar: 1 de 3 pasa a la otra persona y se junta con lo que ya tenía', () => {
    const { id, g, l } = tres(false)
    S().agregarProducto(id, prod('corona'), { comensalId: g[B] })
    expect(S().moverLinea(id, l.id, g[B], 1)).toBeUndefined()
    expect(reparto(id)).toEqual([[A, 2], [B, 2]])
    expect(S().moverLinea(id, l.id, g[B], 3)).toMatch(/unidades/)
  })
  it('enviado: no cambia el total, el stock ni la comanda, y cada parte se anula por separado', () => {
    const { id, g, l } = tres(true)
    const total = totalCuenta(cuenta(id)); const bodega = JSON.stringify(S().insumos); const comanda = JSON.stringify(S().comandas)
    expect(S().moverLinea(id, l.id, g[B], 1)).toBeUndefined()
    expect(reparto(id)).toEqual([[A, 2], [B, 1]])
    expect([totalCuenta(cuenta(id)), JSON.stringify(S().insumos), JSON.stringify(S().comandas)]).toEqual([total, bodega, comanda])
    const movida = cuenta(id).lineas.find((x) => x.comensalId === g[B])!
    expect(S().anularLinea(id, movida.id, 1, 'x', aut('aut_anular'))).toBeUndefined()
    const items = () => S().comandas.at(-1)!.items.map((i) => [i.cantidad, i.estado])
    expect(items()).toEqual([[2, 'pendiente'], [1, 'anulado']])
    expect(S().anularLinea(id, l.id, 2, 'x', aut('aut_anular'))).toBeUndefined()
    expect(items()).toEqual([[2, 'anulado'], [1, 'anulado']])
    expect(totalCuenta(cuenta(id))).toBe(0)
  })
})

describe('compras', () => {
  const base = { documento: 'factura' as const, numero: '77', proveedor: 'Feria', emitida: '2026-01-10', origen: 'manual' as const, bodegaId: 'central', avisos: [] }
  const l = (x: object = {}) => ({ id: 'l1', descripcion: 'Palta', insumoId: 'palta', factor: 1000, unidad: 'kg', facturado: 10, recibido: 10, precio: 3500, revisada: true, ...x })
  const vaciar = () => S().ajustarStock('palta', 'central', -stock('palta').central, 'prueba')

  it('10 kg de palta entran como 6,5 kg limpios y el costo de las recetas sube', () => {
    vaciar()
    expect(S().confirmarCompra({ ...base, lineas: [l()] })).toBeUndefined()
    expect(stock('palta').central).toBe(6500)
    expect(Math.round(S().insumos.find((i) => i.id === 'palta')!.costo * 1000)).toBe(5385)
    expect(S().movimientosStock[0]).toMatchObject({ insumoId: 'palta', delta: 6500, motivo: 'Compra a Feria N° 77' })
  })
  it('no entra nada sin que alguien cuente cada línea, ni la misma factura dos veces', () => {
    const antes = stock('palta').central
    expect(S().confirmarCompra({ ...base, lineas: [l({ revisada: false })] })).toMatch(/cuentes/)
    expect(stock('palta').central).toBe(antes)
    expect(S().confirmarCompra({ ...base, lineas: [l()] })).toBeUndefined()
    expect(S().confirmarCompra({ ...base, numero: '0077', lineas: [l()] })).toMatch(/Ya se ingresó/)
    expect(stock('palta').central).toBe(antes + 6500)
  })
  it('facturan 8 y llegan 6: entran 6 y queda por reclamar hasta la nota de crédito', () => {
    const antes = stock('palta').central
    S().confirmarCompra({ ...base, lineas: [l({ facturado: 8, recibido: 6 }), l({ id: 'l2', insumoId: '', fuera: true, descripcion: 'Flete', facturado: 1, recibido: 1 })] })
    expect(stock('palta').central).toBe(antes + 3900)
    const c = S().compras[0]
    expect(c).toMatchObject({ incompleta: true, lineas: [{ facturado: 8, recibido: 6, rendimiento: 65 }, { insumoId: '' }] })
    S().resolverReclamo(c.id)
    expect(S().compras[0].reclamo).toBeTruthy()
  })
  it('botar un lote vencido lo descuenta una sola vez', () => {
    S().confirmarCompra({ ...base, lineas: [l({ vence: '2026-01-12' })] })
    const [c, antes] = [S().compras[0], stock('palta').central]
    S().cerrarLote(c.id, 'l1', 500)
    S().cerrarLote(c.id, 'l1', 500)
    expect(stock('palta').central).toBe(antes - 500)
  })
  it('un conteo fuera de tolerancia exige motivo y queda marcado', () => {
    const n = stock('palta').central
    expect(S().contarStock('palta', 'central', n * 0.97, '')).toBeUndefined()
    expect(S().movimientosStock[0].alerta).toBeUndefined()
    expect(S().contarStock('palta', 'central', n / 2, ' ')).toMatch(/motivo/)
    expect(S().contarStock('palta', 'central', n / 2, 'Se cayó una caja')).toBeUndefined()
    expect(S().movimientosStock[0]).toMatchObject({ alerta: true, motivo: expect.stringMatching(/Se cayó/) })
  })
  it('si cambia lo que pesa una cucharada, cambian las recetas que la usan', () => {
    S().cambiarPerfilPrueba('#01')
    const p = S().productos.find((x) => x.componentes.some((c) => c.receta.some((r) => r.insumoId === 'palta')))!
    S().guardarProducto({ ...p, componentes: [{ ...p.componentes[0], receta: [{ insumoId: 'palta', cantidad: 40, medida: { id: 'cucharada', veces: 2 } }] }] })
    const { stock: _s, ...palta } = S().insumos.find((i) => i.id === 'palta')!
    expect(S().guardarInsumo({ ...palta, medidas: [{ id: 'cucharada', nombre: 'cucharada', cantidad: 25 }] })).toBeUndefined()
    expect(prod(p.id).componentes[0].receta[0].cantidad).toBe(50)
    S().guardarInsumo({ ...palta, medidas: undefined })
    expect(prod(p.id).componentes[0].receta[0]).toEqual({ insumoId: 'palta', cantidad: 50 })
  })
})
